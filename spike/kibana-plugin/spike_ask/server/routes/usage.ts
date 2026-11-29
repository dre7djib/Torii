import type { IRouter, Logger } from '@kbn/core/server';

// /api/spike_ask/usage: relays to the proxy's /_proxy/usage as the current
// user. The proxy answers 403 (no figure) unless the caller is a team admin.
export function registerUsageRoute(router: IRouter, deps: { logger: Logger }): void {
  router.get({ path: '/api/spike_ask/usage', validate: false }, async (context, _req, response) => {
    const core = await context.core;
    try {
      const res = await core.elasticsearch.client.asCurrentUser.transport.request({
        method: 'GET',
        path: '/_proxy/usage',
      });
      return response.ok({ body: res as Record<string, unknown> });
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode ?? 502;
      deps.logger.error(`GET /_proxy/usage failed: ${err}`);
      return response.customError({
        statusCode,
        body: { message: statusCode === 403 ? 'admin only' : 'usage request failed' },
      });
    }
  });
}
