import dgram from 'node:dgram';

// SSDP advertisement + M-SEARCH responder for the DLNA MediaServer.
/**
 * SSDP advertisement + M-SEARCH responder.
 * @param {{ host: string, port: number, serverName: string, udn: string, log: Function, warn: Function }} deps
 */
export function createSsdp({ host, port, serverName, udn, log, warn }) {
  const baseUrl = `http://${host}:${port}`;
  let socket;
  let sender;
  let aliveTimer;
  let lastNotifyAt = null;

  const types = [
    'upnp:rootdevice',
    udn,
    'urn:schemas-upnp-org:device:MediaServer:1',
    'urn:schemas-upnp-org:service:ContentDirectory:1',
    'urn:schemas-upnp-org:service:ConnectionManager:1',
  ];

  /**
   * Unique service name for an SSDP target.
   * @param {string} type
   * @returns {string}
   */
  function usnFor(type) {
    return type === udn ? udn : `${udn}::${type}`;
  }

  /**
   * Builds a NOTIFY datagram (alive/byebye).
   * @param {string} type
   * @param {string} [nts]
   * @returns {string}
   */
  function notifyHeaders(type, nts) {
    return [
      'NOTIFY * HTTP/1.1',
      'HOST: 239.255.255.250:1900',
      'CACHE-CONTROL: max-age=1800',
      `LOCATION: ${baseUrl}/device.xml`,
      nts ? `NT: ${type}` : `ST: ${type}`,
      `NTS: ${nts || 'ssdp:alive'}`,
      `SERVER: ${serverName}`,
      `USN: ${usnFor(type)}`,
      'BOOTID.UPNP.ORG: 1',
      'CONFIGID.UPNP.ORG: 1',
      '',
      '',
    ].join('\r\n');
  }

  /**
   * Builds an M-SEARCH response for a target.
   * @param {string} st
   * @returns {string}
   */
  function msearchResponse(st) {
    return [
      'HTTP/1.1 200 OK',
      'CACHE-CONTROL: max-age=1800',
      'EXT:',
      `LOCATION: ${baseUrl}/device.xml`,
      `SERVER: ${serverName}`,
      `ST: ${st}`,
      `USN: ${usnFor(st)}`,
      'BOOTID.UPNP.ORG: 1',
      'CONFIGID.UPNP.ORG: 1',
      `DATE: ${new Date().toUTCString()}`,
      '',
      '',
    ].join('\r\n');
  }

  /**
   * Sends a UDP datagram through the sender socket.
   * @param {string} msg
   * @param {string} [addr]
   * @param {number} [dport]
   */
  function send(msg, addr = '239.255.255.250', dport = 1900) {
    const buf = Buffer.from(msg, 'utf8');
    const s = sender || socket;
    if (!s) return;
    s.send(buf, 0, buf.length, dport, addr, (err) => {
      if (err) warn('SSDP send error', err.message);
    });
  }

  /**
   */
  function notifyAlive() {
    for (const type of types) send(notifyHeaders(type, 'ssdp:alive'));
    lastNotifyAt = new Date().toISOString();
    log('[SSDP] NOTIFY alive sent');
  }

  /**
   */
  function notifyByebye() {
    for (const type of types) send(notifyHeaders(type, 'ssdp:byebye'));
    log('[SSDP] NOTIFY byebye sent');
  }

  /**
   */
  function start() {
    socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    socket.on('error', (err) => warn('SSDP socket error', err.message));
    socket.on('message', (msg, rinfo) => {
      const text = msg.toString('utf8');
      if (!text.startsWith('M-SEARCH')) return;
      const m = /ST:\s*([^\r\n]+)/i.exec(text);
      const man = /MAN:\s*"([^"]+)"/i.exec(text);
      if (!man || man[1].toLowerCase() !== 'ssdp:discover') return;
      const st = m ? m[1].trim() : 'ssdp:all';
      log(`[SSDP] M-SEARCH from ${rinfo.address}:${rinfo.port} ST=${st}`);
      const targets = st === 'ssdp:all' ? types : types.filter((t) => t.toLowerCase() === st.toLowerCase());
      if (st !== 'ssdp:all' && targets.length === 0) return;
      for (const target of st === 'ssdp:all' ? types : targets) {
        const buf = Buffer.from(msearchResponse(target), 'utf8');
        socket.send(buf, 0, buf.length, rinfo.port, rinfo.address, (err) => {
          if (err) warn('SSDP response error', err.message);
        });
      }
    });
    socket.bind(1900, () => {
      try {
        socket.addMembership('239.255.255.250', host);
        try {
          socket.addMembership('239.255.255.250');
        } catch {}
        socket.setMulticastTTL(4);
        socket.setMulticastLoopback(true);
        log(`[SSDP] listening on 0.0.0.0:1900 multicast on ${host}`);
      } catch (e) {
        warn('SSDP membership error', e.message);
      }
    });

    // Separate sender socket: some systems behave better this way.
    sender = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sender.bind(0, host, () => {
      try {
        sender.setMulticastTTL(4);
      } catch {}
      log(`[SSDP] sender bound to ${host}`);
      notifyAlive();
      aliveTimer = setInterval(notifyAlive, 30000);
    });
  }

  /**
   */
  function stop() {
    if (aliveTimer) clearInterval(aliveTimer);
    try {
      notifyByebye();
    } catch {}
    for (const s of [sender, socket]) {
      if (!s) continue;
      try {
        s.close();
      } catch {}
    }
    sender = undefined;
    socket = undefined;
  }

  /** @returns {{ running: boolean, host: string, lastNotifyAt: string|null }} */
  function stats() {
    return { running: Boolean(socket), host, lastNotifyAt };
  }

  return { start, stop, notifyAlive, notifyByebye, stats, types };
}
