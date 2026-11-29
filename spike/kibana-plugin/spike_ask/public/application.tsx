import React, { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import type { AppMountParameters, CoreSetup } from '@kbn/core/public';

type Step = { esql?: string; index?: string };
type Query = {
  esql: string;
  columns?: Array<{ name: string }>;
  values?: unknown[][];
  error?: string;
};
type Message = {
  role: 'user' | 'assistant';
  content: string;
  steps?: Step[];
  queries?: Query[];
  error?: string;
};
type Thread = { id: string; title: string; messages: Message[] };

const DEFAULT_TITLE = 'New chat';

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  // Strings only: a negative number must stay a number. Apostrophe stops Excel running a formula.
  if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns: Array<{ name: string }>, rows: unknown[][]): string {
  return [columns.map((c) => c.name), ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

function downloadCsv(q: Query) {
  const blob = new Blob(['﻿', toCsv(q.columns ?? [], q.values ?? [])], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ask.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// Threads live in Elasticsearch behind the proxy (J2-14). The page keeps only
// what it shows: the list, and the messages of the thread that is open.
type Action =
  | { type: 'replace'; threads: Array<{ id: string; title: string }> }
  | { type: 'add'; thread: { id: string; title: string } }
  | { type: 'rename'; id: string; title: string }
  | { type: 'delete'; id: string }
  | { type: 'setMessages'; id: string; messages: Message[] }
  | { type: 'append'; id: string; message: Message }
  | { type: 'truncate'; id: string; keep: number }
  | { type: 'patchLast'; id: string; patch: Partial<Message> | ((m: Message) => Partial<Message>) };

export function threadsReducer(threads: Thread[], a: Action): Thread[] {
  switch (a.type) {
    case 'replace':
      return a.threads.map((t) => threads.find((x) => x.id === t.id) ?? { ...t, messages: [] });
    case 'add':
      return [{ ...a.thread, messages: [] }, ...threads];
    case 'rename':
      return threads.map((t) => (t.id === a.id ? { ...t, title: a.title } : t));
    case 'delete':
      return threads.filter((t) => t.id !== a.id);
    case 'setMessages':
      return threads.map((t) => (t.id === a.id ? { ...t, messages: a.messages } : t));
    case 'append':
      return threads.map((t) =>
        t.id === a.id ? { ...t, messages: [...t.messages, a.message] } : t
      );
    case 'truncate':
      return threads.map((t) => (t.id === a.id ? { ...t, messages: t.messages.slice(0, a.keep) } : t));
    case 'patchLast':
      return threads.map((t) => {
        if (t.id !== a.id || t.messages.length === 0) return t;
        const last = t.messages[t.messages.length - 1];
        const patch = typeof a.patch === 'function' ? a.patch(last) : a.patch;
        return { ...t, messages: [...t.messages.slice(0, -1), { ...last, ...patch }] };
      });
  }
}

type Usage = {
  questions: Array<{ question: string; count: number }>;
  queries: { ran: number; failed: number; rate: number };
  tokens_by_team: Array<{ team: string; tokens: number }>;
};

// Admin usage (J2-17): frequent questions, failed-query rate, tokens per team.
// The proxy answers 403 without any figure to a non-admin.
const UsagePanel: React.FC<{ http: CoreSetup['http'] }> = ({ http }) => {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    http
      .get<Usage>('/api/spike_ask/usage')
      .then(setUsage)
      .catch((err: { response?: { status?: number } }) =>
        setError(err.response?.status === 403 ? 'Réservé aux admins' : 'Usage indisponible')
      );
  }, [http]);

  if (error) return <p>{error}</p>;
  if (!usage) return <p>Chargement…</p>;
  return (
    <div>
      <h2>Questions fréquentes</h2>
      <ol>
        {usage.questions.map((q) => (
          <li key={q.question}>
            {q.question} — {q.count}
          </li>
        ))}
      </ol>
      <h2>Requêtes générées</h2>
      <p>
        {usage.queries.ran} exécutées, {usage.queries.failed} en échec (
        {(usage.queries.rate * 100).toFixed(1)} %)
      </p>
      <h2>Tokens par équipe</h2>
      <ul>
        {usage.tokens_by_team.map((t) => (
          <li key={t.team}>
            {t.team} — {t.tokens}
          </li>
        ))}
      </ul>
    </div>
  );
};

// Ask page: threads in a sidebar, answers streamed from POST /api/spike_ask/question (SSE).
const SpikeAskApp: React.FC<{ http: CoreSetup['http'] }> = ({ http }) => {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [pageError, setPageError] = useState('');
  const [view, setView] = useState<'chat' | 'usage'>('chat');
  const abortRef = useRef<AbortController | null>(null);

  const dispatch = (a: Action) => setThreads((ts) => threadsReducer(ts, a));
  const fail = (err: unknown) => setPageError(err instanceof Error ? err.message : String(err));

  // Opening a thread reads it back: the proxy re-runs its queries with today's rights.
  const open = async (id: string) => {
    setActiveId(id);
    setPageError('');
    try {
      const res = await http.get<{
        messages: Array<{
          role: 'user' | 'assistant';
          content: string;
          steps?: Query[];
        }>;
      }>(`/api/spike_ask/conversations/${encodeURIComponent(id)}`);
      dispatch({
        type: 'setMessages',
        id,
        messages: res.messages.map((m) => ({ role: m.role, content: m.content, queries: m.steps })),
      });
    } catch (err) {
      fail(err);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const res = await http.get<{ conversations: Array<{ id: string; title: string }> }>(
          '/api/spike_ask/conversations'
        );
        dispatch({ type: 'replace', threads: res.conversations });
        if (res.conversations[0]) await open(res.conversations[0].id);
      } catch (err) {
        fail(err);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const active = threads.find((t) => t.id === activeId);

  const create = async (): Promise<string> => {
    const c = await http.post<{ id: string; title: string }>('/api/spike_ask/conversations', {
      body: JSON.stringify({ title: DEFAULT_TITLE }),
    });
    dispatch({ type: 'add', thread: c });
    setActiveId(c.id);
    return c.id;
  };

  const remove = async (id: string) => {
    if (asking && id === activeId) abortRef.current?.abort();
    try {
      await http.delete(`/api/spike_ask/conversations/${encodeURIComponent(id)}`);
    } catch {
      return; // not deleted server-side: keep the thread on screen
    }
    const rest = threads.filter((t) => t.id !== id);
    dispatch({ type: 'delete', id });
    if (id === activeId) setActiveId(rest[0]?.id ?? '');
  };

  const rename = async (t: Thread) => {
    // shortcut: window.prompt, swap for an inline input when the UI is polished.
    const title = window.prompt('Rename chat', t.title)?.trim();
    if (!title) return;
    try {
      await http.patch(`/api/spike_ask/conversations/${encodeURIComponent(t.id)}`, {
        body: JSON.stringify({ title }),
      });
      dispatch({ type: 'rename', id: t.id, title });
    } catch (err) {
      fail(err);
    }
  };

  const stop = () => abortRef.current?.abort();

  // Editing the n-th question (0 = first): the proxy drops it and what follows once the new answer is ready.
  const edit = async (t: Thread, at: number) => {
    // shortcut: window.prompt, same as rename.
    const text = window.prompt('Edit question', t.messages[at].content)?.trim();
    if (!text) return;
    const rank = t.messages.slice(0, at).filter((m) => m.role === 'user').length;
    await send({ text, rank, at, thread: t });
  };

  const send = async (ed?: { text: string; rank: number; at: number; thread: Thread }) => {
    const text = ed ? ed.text : question.trim();
    if (!text || asking) return;
    setAsking(true);
    setPageError('');
    let id = activeId;
    try {
      if (!id) id = await create();
    } catch (err) {
      fail(err);
      setAsking(false);
      return;
    }
    if (ed) {
      // The title follows the first question unless it was renamed by hand.
      if (ed.rank === 0 && ed.thread.title === ed.thread.messages[0].content.slice(0, 40)) {
        const title = text.slice(0, 40);
        http
          .patch(`/api/spike_ask/conversations/${encodeURIComponent(id)}`, {
            body: JSON.stringify({ title }),
          })
          .then(() => dispatch({ type: 'rename', id, title }))
          .catch(fail);
      }
      dispatch({ type: 'truncate', id, keep: ed.at });
    } else if ((threads.find((t) => t.id === id)?.messages.length ?? 0) === 0) {
      // The first question names the thread.
      const title = text.slice(0, 40);
      http
        .patch(`/api/spike_ask/conversations/${encodeURIComponent(id)}`, {
          body: JSON.stringify({ title }),
        })
        .then(() => dispatch({ type: 'rename', id, title }))
        .catch(fail);
    }
    dispatch({ type: 'append', id, message: { role: 'user', content: text } });
    dispatch({ type: 'append', id, message: { role: 'assistant', content: '', steps: [] } });
    if (!ed) setQuestion('');
    let ok = false;
    let failure = '';
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const res = await http.fetch('/api/spike_ask/question', {
        method: 'POST',
        body: JSON.stringify({ question: text, conversation_id: id, edit_from: ed?.rank }),
        headers: { 'Content-Type': 'application/json' },
        asResponse: true,
        rawResponse: true,
        signal: ac.signal,
      });
      const reader = res.response?.body?.getReader();
      if (!reader) throw new Error('no response stream');
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const blocks = buf.split('\n\n');
        buf = blocks.pop() ?? '';
        for (const blk of blocks) {
          const name = /^event: (.*)$/m.exec(blk)?.[1];
          const data = /^data: (.*)$/m.exec(blk)?.[1];
          if (!name || !data) continue;
          const ev = JSON.parse(data);
          if (name === 'token') {
            dispatch({ type: 'patchLast', id, patch: (m) => ({ content: m.content + ev.text }) });
          } else if (name === 'step') {
            dispatch({ type: 'patchLast', id, patch: (m) => ({ steps: [...(m.steps ?? []), ev] }) });
          } else if (name === 'done') {
            ok = !ev.error;
            dispatch({
              type: 'patchLast',
              id,
              patch: (m) => ({
                content: ev.answer ?? m.content,
                error: ev.error,
                steps: [],
                queries: ev.steps,
              }),
            });
          } else if (name === 'error') {
            failure = ev.error;
            dispatch({ type: 'patchLast', id, patch: { error: ev.error } });
          }
        }
      }
    } catch (err: unknown) {
      // Stop keeps the text already shown; only real failures show an error.
      if (!ac.signal.aborted) {
        failure = err instanceof Error ? err.message : String(err);
        dispatch({
          type: 'patchLast',
          id,
          patch: { error: err instanceof Error ? err.message : String(err) },
        });
      }
    } finally {
      setAsking(false);
      abortRef.current = null;
      // Failed or stopped edit: the stored thread is unchanged, so show it again.
      if (ed && !ok) {
        await open(id);
        if (failure) setPageError(failure);
      }
    }
  };

  const [result, setResult] = useState<string>('(not called yet)');
  const [loading, setLoading] = useState(false);

  const callEngine = async () => {
    setLoading(true);
    try {
      const body = await http.post('/api/spike_ask/ask', { body: JSON.stringify({}) });
      setResult(JSON.stringify(body, null, 2));
    } catch (err: unknown) {
      setResult(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ padding: 16 }}>
      <h1>Ask</h1>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <button onClick={() => setView('chat')} disabled={view === 'chat'}>
          Chat
        </button>
        <button onClick={() => setView('usage')} disabled={view === 'usage'}>
          Usage
        </button>
      </div>
      {view === 'usage' && <UsagePanel http={http} />}
      <div style={{ display: view === 'chat' ? 'flex' : 'none', gap: 16 }}>
        <aside style={{ width: 220, flexShrink: 0 }}>
          <button onClick={() => create().catch(fail)} disabled={asking} style={{ width: '100%' }}>
            + New chat
          </button>
          {threads.map((t) => (
            <div
              key={t.id}
              style={{
                display: 'flex',
                gap: 4,
                padding: '4px 0',
                fontWeight: t.id === activeId ? 'bold' : 'normal',
              }}
            >
              <button
                onClick={() => open(t.id)}
                disabled={asking}
                style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }}
              >
                {t.title}
              </button>
              <button onClick={() => rename(t)} disabled={asking} title="Rename">
                ✎
              </button>
              <button onClick={() => remove(t.id)} title="Delete">
                ✕
              </button>
            </div>
          ))}
        </aside>
        <main style={{ flex: 1, minWidth: 0 }}>
          {pageError && <pre style={{ color: 'crimson', whiteSpace: 'pre-wrap' }}>{pageError}</pre>}
          {(active?.messages ?? []).map((m, i) => (
            <div key={i} style={{ margin: '8px 0' }}>
              <strong>{m.role === 'user' ? 'You' : 'Assistant'}</strong>
              {m.role === 'user' && active && !asking && (
                <button onClick={() => edit(active, i)} title="Edit">
                  Edit
                </button>
              )}
              <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{m.content}</p>
              {(m.steps ?? []).map((s, j) => (
                <div key={j} style={{ fontSize: 12, color: '#69707d' }}>
                  {s.esql ? `ES|QL: ${s.esql}` : `schema: ${s.index}`}
                </div>
              ))}
              {(m.queries ?? []).map((q, j) => (
                <details key={j}>
                  <summary>Query {j + 1}</summary>
                  <pre style={{ whiteSpace: 'pre-wrap' }}>{q.esql}</pre>
                  {q.error && <pre style={{ color: 'crimson', whiteSpace: 'pre-wrap' }}>{q.error}</pre>}
                  {q.columns && q.columns.length > 0 && (
                    <>
                    <button onClick={() => downloadCsv(q)}>Download CSV</button>
                    <table border={1} cellPadding={4} style={{ borderCollapse: 'collapse' }}>
                      <thead>
                        <tr>
                          {q.columns.map((c) => (
                            <th key={c.name}>{c.name}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(q.values ?? []).map((row, ri) => (
                          <tr key={ri}>
                            {row.map((v, k) => (
                              <td key={k}>{v === null ? '' : String(v)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </>
                  )}
                </details>
              ))}
              {m.error && <pre style={{ color: 'crimson', whiteSpace: 'pre-wrap' }}>{m.error}</pre>}
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && send()}
              placeholder="Ask a question"
              style={{ flex: 1 }}
            />
            {asking ? (
              <button onClick={stop}>Stop</button>
            ) : (
              <button onClick={() => send()} disabled={!question.trim()}>
                Ask
              </button>
            )}
          </div>
        </main>
      </div>
      <p>
        Calls the dummy engine via the short-lived token issued by the proxy (variant: token requested
        through Elasticsearch, with the current user&apos;s session).
      </p>
      <button onClick={callEngine} disabled={loading}>
        {loading ? 'Calling…' : 'Call the engine'}
      </button>
      <pre style={{ marginTop: 16, background: '#f5f5f5', padding: 12 }}>{result}</pre>
    </div>
  );
};

export function renderApp(core: CoreSetup, { element }: AppMountParameters) {
  ReactDOM.render(<SpikeAskApp http={core.http} />, element);
  return () => ReactDOM.unmountComponentAtNode(element);
}
