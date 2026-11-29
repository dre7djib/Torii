import type { IRouter, Logger } from '@kbn/core/server';
import { proxyCall } from './proxy_call';

// /api/proxy_ask/usage -> /_proxy/usage. The proxy answers 403 (no figure) to non-admins.
export function registerUsageRoute(router: IRouter, deps: { logger: Logger }): void {
  router.get({ path: '/api/proxy_ask/usage', validate: false }, (ctx, _req, res) =>
    proxyCall(ctx, res, deps.logger, 'GET', '/_proxy/usage', {
      fallback: 'usage request failed',
      messages: { 403: 'admin only' },
    })
  );
}
