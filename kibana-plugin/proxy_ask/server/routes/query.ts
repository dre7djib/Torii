import type { IRouter, Logger } from '@kbn/core/server';
import { schema } from '@kbn/config-schema';
import { proxyCall } from './proxy_call';

// /api/proxy_ask/query -> /_proxy/query: runs a hand-edited ES|QL through the proxy's ACL and audit.
// The browser never talks to Elasticsearch directly.
export function registerQueryRoute(router: IRouter, deps: { logger: Logger }): void {
  router.post(
    {
      path: '/api/proxy_ask/query',
      validate: {
        body: schema.object({
          esql: schema.string({ minLength: 1, maxLength: 8192 }),
          from: schema.maybe(schema.string({ maxLength: 64 })),
          to: schema.maybe(schema.string({ maxLength: 64 })),
        }),
      },
    },
    (ctx, req, res) =>
      proxyCall(ctx, res, deps.logger, 'POST', '/_proxy/query', {
        body: req.body,
        fallback: 'query failed',
        relayError: true,
      })
  );
}
