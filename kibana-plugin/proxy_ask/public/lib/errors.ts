// An HttpFetchError from the plugin's server routes: the proxy's text and stable code travel in body.
export function errorInfo(err: unknown): { message: string; code?: string } {
  const e = err as { body?: { message?: string; attributes?: { code?: string } }; message?: string };
  return { message: e?.body?.message ?? e?.message ?? String(err), code: e?.body?.attributes?.code };
}
