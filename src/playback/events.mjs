// Server-Sent Events hub for the web UI.

/**
 * @param {{ heartbeatMs?: number }} [opts]
 */
export function createEventHub({ heartbeatMs = 15000 } = {}) {
  /** @type {Set<import('node:http').ServerResponse>} */
  const clients = new Set();
  /** @type {NodeJS.Timeout|null} */
  let heartbeat = null;

  function ensureHeartbeat() {
    if (heartbeat) return;
    heartbeat = setInterval(() => {
      for (const c of clients) {
        try {
          c.write(': ping\n\n');
        } catch {}
      }
    }, heartbeatMs);
    heartbeat.unref?.();
  }

  /**
   * Attaches an SSE response.
   * @param {import('node:http').ServerResponse} res
   * @returns {() => void} unsubscribe
   */
  function add(res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(': connected\n\n');
    clients.add(res);
    ensureHeartbeat();
    const remove = () => clients.delete(res);
    res.on('close', remove);
    return remove;
  }

  /**
   * @param {string} event
   * @param {any} data
   */
  function broadcast(event, data) {
    if (!clients.size) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of clients) {
      try {
        c.write(payload);
      } catch {}
    }
  }

  function count() {
    return clients.size;
  }

  function close() {
    for (const c of clients) {
      try {
        c.end();
      } catch {}
    }
    clients.clear();
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
  }

  return { add, broadcast, count, close };
}
