import type { IRouter, Logger } from '@kbn/core/server';
import { schema } from '@kbn/config-schema';

// /api/spike_ask/conversations[/{id}]: relays to the proxy's /_proxy/conversations
// as the current user (never asInternalUser). The proxy filters on that user.
export function registerConversationsRoutes(router: IRouter, deps: { logger: Logger }): void {
  const call = async (
    context: Parameters<Parameters<IRouter['get']>[1]>[0],
    response: Parameters<Parameters<IRouter['get']>[1]>[2],
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    body?: Record<string, unknown>
  ) => {
    const core = await context.core;
    try {
      const res = await core.elasticsearch.client.asCurrentUser.transport.request({
        method,
        path,
        body,
      });
      return response.ok({ body: res as Record<string, unknown> });
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode ?? 502;
      deps.logger.error(`${method} ${path} failed: ${err}`);
      return response.customError({
        statusCode,
        body: { message: statusCode === 404 ? 'conversation not found' : 'conversation request failed' },
      });
    }
  };

  const title = schema.object({ title: schema.maybe(schema.string({ maxLength: 200 })) });
  const idParams = schema.object({ id: schema.string({ maxLength: 64 }) });

  router.get(
    { path: '/api/spike_ask/conversations', validate: false },
    (context, _req, response) => call(context, response, 'GET', '/_proxy/conversations')
  );
  router.post(
    { path: '/api/spike_ask/conversations', validate: { body: title } },
    (context, request, response) =>
      call(context, response, 'POST', '/_proxy/conversations', request.body)
  );
  router.get(
    { path: '/api/spike_ask/conversations/{id}', validate: { params: idParams } },
    (context, request, response) =>
      call(context, response, 'GET', `/_proxy/conversations/${encodeURIComponent(request.params.id)}`)
  );
  router.delete(
    { path: '/api/spike_ask/conversations/{id}', validate: { params: idParams } },
    (context, request, response) =>
      call(context, response, 'DELETE', `/_proxy/conversations/${encodeURIComponent(request.params.id)}`)
  );
  router.patch(
    { path: '/api/spike_ask/conversations/{id}', validate: { params: idParams, body: title } },
    (context, request, response) =>
      call(
        context,
        response,
        'PATCH',
        `/_proxy/conversations/${encodeURIComponent(request.params.id)}`,
        request.body
      )
  );
}
