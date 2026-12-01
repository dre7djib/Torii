// @kbn/optimizer requires a `<plugin>/common` module for any plugin with `ui: true`,
// even if empty: without it the public bundle silently fails to compile.
export const PLUGIN_ID = 'proxyAsk';
export const PLUGIN_NAME = 'Ask';

const BASE = '/api/proxy_ask';
export const API = {
  conversations: `${BASE}/conversations`,
  conversation: (id: string) => `${BASE}/conversations/${encodeURIComponent(id)}`,
  question: `${BASE}/question`,
  usage: `${BASE}/usage`,
  me: `${BASE}/me`,
  query: `${BASE}/query`,
};
