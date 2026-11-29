export type Step = { esql?: string; index?: string };
export type Query = {
  esql: string;
  columns?: Array<{ name: string }>;
  values?: unknown[][];
  error?: string;
};
export type Message = {
  role: 'user' | 'assistant';
  content: string;
  steps?: Step[];
  queries?: Query[];
  error?: string;
};
export type ThreadHead = { id: string; title: string };
export type Thread = ThreadHead & { messages: Message[] };

export type Usage = {
  questions: Array<{ question: string; count: number }>;
  queries: { ran: number; failed: number; rate: number };
  tokens_by_team: Array<{ team: string; tokens: number }>;
};
