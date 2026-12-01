import { proxyCall } from './proxy_call';

const mk = (request: jest.Mock) => {
  const asCurrentUser = { transport: { request } };
  const asInternalUser = { transport: { request: jest.fn() } };
  const context = { core: Promise.resolve({ elasticsearch: { client: { asCurrentUser, asInternalUser } } }) };
  const response = { ok: jest.fn((x) => x), customError: jest.fn((x) => x) };
  const logger = { error: jest.fn() };
  return { context, response, logger, asInternalUser };
};

it('relays as the current user, never the internal user', async () => {
  const m = mk(jest.fn().mockResolvedValue({ a: 1 }));
  await proxyCall(m.context as any, m.response as any, m.logger as any, 'GET', '/_proxy/usage', { fallback: 'f' });
  expect(m.asInternalUser.transport.request).not.toHaveBeenCalled();
  expect(m.response.ok).toHaveBeenCalledWith({ body: { a: 1 } });
});

it('relays the proxy error text and code only on request', async () => {
  const err = { statusCode: 403, body: { error: 'access denied', code: 'acl_denied' } };
  const m = mk(jest.fn().mockRejectedValue(err));
  await proxyCall(m.context as any, m.response as any, m.logger as any, 'POST', '/_proxy/query', {
    fallback: 'f',
    relayError: true,
  });
  expect(m.response.customError).toHaveBeenCalledWith({
    statusCode: 403,
    body: { message: 'access denied', attributes: { code: 'acl_denied' } },
  });
  const m2 = mk(jest.fn().mockRejectedValue(err));
  await proxyCall(m2.context as any, m2.response as any, m2.logger as any, 'POST', '/_proxy/query', { fallback: 'f' });
  expect(m2.response.customError).toHaveBeenCalledWith({ statusCode: 403, body: { message: 'f' } });
});

it('maps upstream status to a message', async () => {
  const m = mk(jest.fn().mockRejectedValue({ statusCode: 403 }));
  await proxyCall(m.context as any, m.response as any, m.logger as any, 'GET', '/_proxy/usage', {
    fallback: 'f',
    messages: { 403: 'admin only' },
  });
  expect(m.response.customError).toHaveBeenCalledWith({ statusCode: 403, body: { message: 'admin only' } });
});
