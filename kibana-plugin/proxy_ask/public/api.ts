import type { HttpSetup } from '@kbn/core/public';
import { API } from '../common';
import type { Me, Message, Query, ThreadHead, TimeRange, Usage } from './state/types';

export type StoredMessage = { role: Message['role']; content: string; steps?: Query[] };
export type QuestionBody = {
  question: string;
  conversation_id: string;
  edit_from?: number;
  from?: string;
  to?: string;
};

// The only place that talks to the network.
export function createApi(http: HttpSetup) {
  const json = (body: unknown) => JSON.stringify(body);
  return {
    list: () => http.get<{ conversations: ThreadHead[] }>(API.conversations),
    create: (title: string) => http.post<ThreadHead>(API.conversations, { body: json({ title }) }),
    read: (id: string) => http.get<{ messages: StoredMessage[] }>(API.conversation(id)),
    rename: (id: string, title: string) =>
      http.patch(API.conversation(id), { body: json({ title }) }),
    remove: (id: string) => http.delete(API.conversation(id)),
    me: () => http.get<Me>(API.me),
    // Hand-edited ES|QL, run by the proxy under the caller's ACL (never from the browser to Elasticsearch).
    runQuery: (esql: string, range?: TimeRange) =>
      http.post<Query>(API.query, { body: json({ esql, from: range?.from, to: range?.to }) }),
    usage: () => http.get<Usage>(API.usage),
    // Raw SSE response; abort through `signal`.
    ask: (body: QuestionBody, signal: AbortSignal) =>
      http.fetch(API.question, {
        method: 'POST',
        body: json(body),
        headers: { 'Content-Type': 'application/json' },
        asResponse: true,
        rawResponse: true,
        signal,
      }),
  };
}

export type Api = ReturnType<typeof createApi>;
