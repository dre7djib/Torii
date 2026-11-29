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

it('maps upstream status to a message', async () => {
  const m = mk(jest.fn().mockRejectedValue({ statusCode: 403 }));
  await proxyCall(m.context as any, m.response as any, m.logger as any, 'GET', '/_proxy/usage', {
    fallback: 'f',
    messages: { 403: 'admin only' },
  });
  expect(m.response.customError).toHaveBeenCalledWith({ statusCode: 403, body: { message: 'admin only' } });
});
