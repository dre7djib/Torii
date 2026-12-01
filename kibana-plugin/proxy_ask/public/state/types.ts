// state: filled by the `exec` events; a schema step has none.
export type Step = { esql?: string; index?: string; state?: 'running' | 'done' | 'failed' };
export type TimeRange = { from: string; to: string };
export type Query = {
  esql: string;
  columns?: Array<{ name: string; type?: string }>;
  values?: unknown[][];
  error?: string;
  // STATS query (set by the engine): may be charted.
  aggregates?: boolean;
  // Edited by hand and re-run through the proxy, not produced by the model.
  manual?: boolean;
};
export type Message = {
  role: 'user' | 'assistant';
  content: string;
  steps?: Step[];
  queries?: Query[];
  error?: string;
  // Stable cause of `error` (engine `code`), and the failing ES|QL for esql_error.
  errorCode?: string;
  errorQuery?: string;
  // Window sent with the question; absent: all data (or whatever the queries filter).
  range?: TimeRange;
};
export type ThreadHead = { id: string; title: string };
export type Thread = ThreadHead & { messages: Message[] };

export type Me = { teams: string[]; indices: string[] };

export type Usage = {
  questions: Array<{ question: string; count: number }>;
  queries: { ran: number; failed: number; rate: number };
  tokens_by_team: Array<{ team: string; tokens: number }>;
};
