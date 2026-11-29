import type { IKibanaResponse, KibanaResponseFactory, Logger, RequestHandlerContext } from '@kbn/core/server';

export type ProxyMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

// Calls a proxy route as the CURRENT user (never asInternalUser: the proxy decides per user).
export async function proxyCall(
  context: RequestHandlerContext,
  response: KibanaResponseFactory,
  logger: Logger,
  method: ProxyMethod,
  path: string,
  opts: { body?: Record<string, unknown>; messages?: Record<number, string>; fallback: string }
): Promise<IKibanaResponse> {
  const core = await context.core;
  try {
    const res = await core.elasticsearch.client.asCurrentUser.transport.request({
      method,
      path,
      body: opts.body,
    });
    return response.ok({ body: res as Record<string, unknown> });
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode ?? 502;
    logger.error(`${method} ${path} failed: ${err}`);
    return response.customError({
      statusCode,
      body: { message: opts.messages?.[statusCode] ?? opts.fallback },
    });
  }
}
