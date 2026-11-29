import type { IRouter, Logger } from '@kbn/core/server';
import { schema } from '@kbn/config-schema';
import { proxyCall } from './proxy_call';

// /api/proxy_ask/conversations[/{id}] -> /_proxy/conversations[/{id}]
export function registerConversationsRoutes(router: IRouter, deps: { logger: Logger }): void {
  const opts = {
    fallback: 'conversation request failed',
    messages: { 404: 'conversation not found' },
  };
  const title = schema.object({ title: schema.maybe(schema.string({ maxLength: 200 })) });
  const idParams = schema.object({ id: schema.string({ maxLength: 64 }) });
  const enc = (id: string) => `/_proxy/conversations/${encodeURIComponent(id)}`;

  router.get({ path: '/api/proxy_ask/conversations', validate: false }, (ctx, _req, res) =>
    proxyCall(ctx, res, deps.logger, 'GET', '/_proxy/conversations', opts)
  );
  router.post(
    { path: '/api/proxy_ask/conversations', validate: { body: title } },
    (ctx, req, res) =>
      proxyCall(ctx, res, deps.logger, 'POST', '/_proxy/conversations', { ...opts, body: req.body })
  );
  router.get(
    { path: '/api/proxy_ask/conversations/{id}', validate: { params: idParams } },
    (ctx, req, res) => proxyCall(ctx, res, deps.logger, 'GET', enc(req.params.id), opts)
  );
  router.delete(
    { path: '/api/proxy_ask/conversations/{id}', validate: { params: idParams } },
    (ctx, req, res) => proxyCall(ctx, res, deps.logger, 'DELETE', enc(req.params.id), opts)
  );
  router.patch(
    { path: '/api/proxy_ask/conversations/{id}', validate: { params: idParams, body: title } },
    (ctx, req, res) =>
      proxyCall(ctx, res, deps.logger, 'PATCH', enc(req.params.id), { ...opts, body: req.body })
  );
}
