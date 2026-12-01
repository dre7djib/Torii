import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { i18n } from '@kbn/i18n';
import type { Api } from '../api';
import { threadsReducer } from './threads';
import { readSse } from './sse';
import type { Step, Thread, TimeRange } from './types';

const TITLE_LEN = 40;

// `step` (esql) arrives after the run, `exec` before and after it: merge them into one entry.
export function addStep(steps: Step[], ev: Step): Step[] {
  if (ev.esql && steps.some((s) => s.esql === ev.esql)) return steps;
  return [...steps, ev.esql ? { ...ev, state: 'done' } : ev];
}

export function applyExec(
  steps: Step[],
  ev: { phase: 'start' | 'end'; esql?: string; ok?: boolean }
): Step[] {
  if (ev.phase === 'start') return [...steps, { esql: ev.esql, state: 'running' }];
  const at = steps.map((s) => s.state).lastIndexOf('running');
  if (at < 0) return steps;
  return steps.map((s, i) => (i === at ? { ...s, state: ev.ok ? 'done' : 'failed' } : s));
}

// Chat behaviour: first message names the thread, an edit truncates after the new answer,
// a failure reloads the thread, Stop keeps the text already received.
export function useChat(api: Api) {
  const [threads, dispatch] = useReducer(threadsReducer, [] as Thread[]);
  const [activeId, setActiveId] = useState('');
  const [asking, setAsking] = useState(false);
  const [pageError, setPageError] = useState('');
  // null: no window, every query reads all data. Applied by the proxy as a _query filter.
  const [range, setRange] = useState<TimeRange | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fail = (err: unknown) => setPageError(err instanceof Error ? err.message : String(err));

  const open = useCallback(
    async (id: string) => {
      setActiveId(id);
      setPageError('');
      try {
        const res = await api.read(id);
        dispatch({
          type: 'setMessages',
          id,
          messages: res.messages.map((m) => ({ role: m.role, content: m.content, queries: m.steps })),
        });
      } catch (err) {
        fail(err);
      }
    },
    [api]
  );

  useEffect(() => {
    (async () => {
      try {
        const res = await api.list();
        dispatch({ type: 'replace', threads: res.conversations });
        if (res.conversations[0]) await open(res.conversations[0].id);
      } catch (err) {
        fail(err);
      }
    })();
  }, [api, open]);

  const create = async (): Promise<string> => {
    const c = await api.create(
      i18n.translate('proxyAsk.chat.defaultTitle', { defaultMessage: 'New chat' })
    );
    dispatch({ type: 'add', thread: c });
    setActiveId(c.id);
    return c.id;
  };

  const newChat = () => create().catch(fail);

  const remove = async (id: string) => {
    if (asking && id === activeId) abortRef.current?.abort();
    try {
      await api.remove(id);
    } catch (err) {
      fail(err); // not deleted server-side: keep the thread on screen
      return;
    }
    dispatch({ type: 'delete', id });
    if (id === activeId) setActiveId(threads.find((t) => t.id !== id)?.id ?? '');
  };

  const rename = async (id: string, title: string) => {
    try {
      await api.rename(id, title);
      dispatch({ type: 'rename', id, title });
    } catch (err) {
      fail(err);
    }
  };

  const stop = () => abortRef.current?.abort();

  const nameThread = (id: string, text: string) => {
    const title = text.slice(0, TITLE_LEN);
    api
      .rename(id, title)
      .then(() => dispatch({ type: 'rename', id, title }))
      .catch(fail);
  };

  // `edit`: rank = index among user questions, at = index in messages.
  const send = async (text: string, edit?: { rank: number; at: number; thread: Thread }) => {
    text = text.trim();
    if (!text || asking) return false;
    setAsking(true);
    setPageError('');
    let id = activeId;
    try {
      if (!id) id = await create();
    } catch (err) {
      fail(err);
      setAsking(false);
      return false;
    }
    if (edit) {
      // The title follows the first question unless it was renamed by hand.
      if (edit.rank === 0 && edit.thread.title === edit.thread.messages[0].content.slice(0, TITLE_LEN)) {
        nameThread(id, text);
      }
      dispatch({ type: 'truncate', id, keep: edit.at });
    } else if ((threads.find((t) => t.id === id)?.messages.length ?? 0) === 0) {
      nameThread(id, text);
    }
    dispatch({ type: 'append', id, message: { role: 'user', content: text } });
    dispatch({
      type: 'append',
      id,
      message: { role: 'assistant', content: '', steps: [], ...(range && { range }) },
    });

    let ok = false;
    let failure = '';
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const res = await api.ask(
        { question: text, conversation_id: id, edit_from: edit?.rank, from: range?.from, to: range?.to },
        ac.signal
      );
      const body = res.response?.body;
      if (!body) throw new Error('no response stream');
      for await (const { name, data: ev } of readSse(body)) {
        if (name === 'token') {
          dispatch({ type: 'patchLast', id, patch: (m) => ({ content: m.content + ev.text }) });
        } else if (name === 'step') {
          // An esql step already announced by `exec` is not added twice.
          dispatch({ type: 'patchLast', id, patch: (m) => ({ steps: addStep(m.steps ?? [], ev) }) });
        } else if (name === 'exec') {
          dispatch({ type: 'patchLast', id, patch: (m) => ({ steps: applyExec(m.steps ?? [], ev) }) });
        } else if (name === 'done') {
          ok = !ev.error;
          dispatch({
            type: 'patchLast',
            id,
            patch: (m) => ({
              content: ev.answer ?? m.content,
              error: ev.error,
              errorCode: ev.code,
              errorQuery: ev.query,
              queries: ev.steps,
            }),
          });
        } else if (name === 'error') {
          failure = ev.error;
          dispatch({ type: 'patchLast', id, patch: { error: ev.error, errorCode: ev.code } });
        }
      }
    } catch (err) {
      // Stop keeps the text already shown; only real failures show an error.
      if (!ac.signal.aborted) {
        failure = err instanceof Error ? err.message : String(err);
        dispatch({ type: 'patchLast', id, patch: { error: failure } });
      }
    } finally {
      setAsking(false);
      abortRef.current = null;
      // Failed or stopped edit: the stored thread is unchanged, so show it again.
      if (edit && !ok) {
        await open(id);
        if (failure) setPageError(failure);
      }
    }
    return true;
  };

  return { threads, activeId, asking, pageError, range, setRange, open, newChat, remove, rename, send, stop };
}
