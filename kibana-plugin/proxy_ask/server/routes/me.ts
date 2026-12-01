import type { IRouter, Logger } from '@kbn/core/server';
import { proxyCall } from './proxy_call';

// /api/proxy_ask/me -> /_proxy/me: the caller's teams and index patterns, as the proxy sees them.
export function registerMeRoute(router: IRouter, deps: { logger: Logger }): void {
  router.get({ path: '/api/proxy_ask/me', validate: false }, (ctx, _req, res) =>
    proxyCall(ctx, res, deps.logger, 'GET', '/_proxy/me', { fallback: 'scope request failed' })
  );
}
