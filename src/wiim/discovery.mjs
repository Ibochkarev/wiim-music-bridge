import dgram from 'node:dgram';

const MULTICAST_ADDRESS = '239.255.255.250';
const SSDP_PORT = 1900;

/**
 * Sends an SSDP M-SEARCH for MediaRenderer devices and collects responding
 * locations. Uses its own ephemeral UDP socket and does not touch the DLNA
 * server socket bound to port 1900.
 *
 * @param {{ host: string, timeoutMs?: number }} opts
 * @returns {Promise<Array<{ location: string, ip: string, st: string }>>}
 */
export function discoverRenderers({ host, timeoutMs = 2000 }) {
  return new Promise((resolve) => {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    /** @type {Map<string, { location: string, ip: string, st: string }>} */
    const found = new Map();
    let finished = false;

    const done = () => {
      if (finished) return;
      finished = true;
      try {
        socket.close();
      } catch {}
      resolve([...found.values()]);
    };

    socket.on('message', (msg, rinfo) => {
      const text = msg.toString('utf8');
      if (!text.startsWith('HTTP/1.1 200')) return;
      const st = (/^ST:\s*(.+)$/im.exec(text) || [])[1]?.trim() || '';
      const location = (/^LOCATION:\s*(.+)$/im.exec(text) || [])[1]?.trim();
      if (!location) return;
      found.set(location, { location, ip: rinfo.address, st });
    });
    socket.on('error', () => done());

    socket.bind(0, host, () => {
      try {
        socket.setMulticastInterface(host);
      } catch {}
      const message = [
        'M-SEARCH * HTTP/1.1',
        `HOST: ${MULTICAST_ADDRESS}:${SSDP_PORT}`,
        'MAN: "ssdp:discover"',
        'MX: 2',
        'ST: urn:schemas-upnp-org:device:MediaRenderer:1',
        '',
        '',
      ].join('\r\n');
      socket.send(message, SSDP_PORT, MULTICAST_ADDRESS);
      setTimeout(done, timeoutMs);
    });
  });
}
