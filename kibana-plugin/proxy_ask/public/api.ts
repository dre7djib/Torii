import type { HttpSetup } from '@kbn/core/public';
import { API } from '../common';
import type { Message, Query, ThreadHead, Usage } from './state/types';

export type StoredMessage = { role: Message['role']; content: string; steps?: Query[] };
export type QuestionBody = { question: string; conversation_id: string; edit_from?: number };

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
