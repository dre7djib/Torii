import type { Message, Thread, ThreadHead } from './types';

// Threads live in Elasticsearch behind the proxy. The page keeps only what it shows:
// the list, and the messages of the thread that is open.
export type Action =
  | { type: 'replace'; threads: ThreadHead[] }
  | { type: 'add'; thread: ThreadHead }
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
      return threads.map((t) =>
        t.id === a.id ? { ...t, messages: t.messages.slice(0, a.keep) } : t
      );
    case 'patchLast':
      return threads.map((t) => {
        if (t.id !== a.id || t.messages.length === 0) return t;
        const last = t.messages[t.messages.length - 1];
        const patch = typeof a.patch === 'function' ? a.patch(last) : a.patch;
        return { ...t, messages: [...t.messages.slice(0, -1), { ...last, ...patch }] };
      });
  }
}
