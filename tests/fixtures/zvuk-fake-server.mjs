import http from 'node:http';

/**
 * Starts a fake Zvuk GraphQL endpoint on an ephemeral loopback port.
 *
 * @param {(body: any, req: import('node:http').IncomingMessage) => ({ status?: number, body?: any } | Promise<{ status?: number, body?: any }>)} [handler]
 * @returns {Promise<{ url: string, requests: any[], setHandler: (fn: any) => void, close: () => Promise<void> }>}
 */
export async function startFakeZvuk(handler = () => ({ body: { data: {} } })) {
  /** @type {any[]} */
  const requests = [];
  let current = handler;
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    let parsed = {};
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {}
    requests.push({ url: req.url, headers: req.headers, body: parsed });
    const result = await current(parsed, req);
    res.writeHead(result.status || 200, { 'content-type': 'application/json' });
    res.end(typeof result.body === 'string' ? result.body : JSON.stringify(result.body ?? {}));
  });
  await new Promise((resolve) => server.listen({ port: 0, host: '127.0.0.1' }, () => resolve(undefined)));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    setHandler(fn) {
      current = fn;
    },
    close: () => new Promise((resolve) => server.close(() => resolve(undefined))),
  };
}
