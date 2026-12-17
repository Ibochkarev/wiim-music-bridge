import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Reads the application version from package.json.
 * @returns {string}
 */
export function readAppVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'));
    return pkg.version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

// Load KEY=VALUE pairs from .env without overriding the real environment.
/**
 * Loads KEY=VALUE pairs from .env without overriding the real environment.
 * @param {string} [envPath]
 */
export function loadDotEnv(envPath = path.join(PROJECT_ROOT, '.env')) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line || line.trim().startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

function isVirtualInterface(name) {
  return /^(utun|tun|tap|ipsec|ppp|awdl|llw|bridge|gif|stf)/i.test(name);
}

// Pick a LAN IPv4 address, ignoring VPN/tunnel interfaces when possible.
/**
 * Picks a LAN IPv4 address, ignoring VPN/tunnel interfaces when possible.
 * @returns {string}
 */
export function detectLanIp() {
  const candidates = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      candidates.push({ name, address: a.address });
    }
  }
  const usable = candidates.filter((c) => !isVirtualInterface(c.name) && !c.address.startsWith('169.254.'));
  const privateIp = usable.find((c) => /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(c.address));
  return (privateIp || usable[0] || candidates[0] || { address: '127.0.0.1' }).address;
}

function defaultPythonBin() {
  const venvPython = path.join(PROJECT_ROOT, '.venv', 'bin', 'python');
  if (fs.existsSync(venvPython)) return venvPython;
  return 'python3';
}

/**
 * Resolves CLI arguments and environment into the runtime configuration.
 * @param {string[]} [argv]
 * @returns {any}
 */
export function loadConfig(argv = process.argv.slice(2)) {
  loadDotEnv();
  const getArg = (name, fallback) => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
  };

  const bindHost = getArg('--host', process.env.WMB_HOST || '0.0.0.0');
  const advertiseIp = getArg('--advertise-ip', process.env.WMB_ADVERTISE_IP || '');
  const host = advertiseIp || (bindHost === '0.0.0.0' ? detectLanIp() : bindHost);
  const port = Number(getArg('--port', process.env.WMB_PORT || '8899'));
  const webPort = Number(getArg('--web-port', process.env.WMB_WEB_PORT || '8443'));
  const tlsCertRaw = getArg('--tls-cert', process.env.WMB_TLS_CERT || '');
  const tlsKeyRaw = getArg('--tls-key', process.env.WMB_TLS_KEY || '');
  const tlsCert = tlsCertRaw ? path.resolve(PROJECT_ROOT, tlsCertRaw) : '';
  const tlsKey = tlsKeyRaw ? path.resolve(PROJECT_ROOT, tlsKeyRaw) : '';
  const tlsEnabled = Boolean(tlsCert && tlsKey);
  // Headless mode: DLNA + APIs only, the SPA is not served (WMB_DISABLE_UI=1 or --no-ui).
  const uiDisabled = argv.includes('--no-ui') || /^(1|true|yes)$/i.test(process.env.WMB_DISABLE_UI || '');
  const version = readAppVersion();

  return {
    version,
    argv,
    getArg,
    projectRoot: PROJECT_ROOT,
    bindHost,
    host,
    port,
    // DLNA and media URLs must stay HTTP for WiiM renderers.
    baseUrl: `http://${host}:${port}`,
    webPort,
    tlsCert,
    tlsKey,
    tlsEnabled,
    uiDisabled,
    // Browser UI is HTTPS when TLS is configured, otherwise the HTTP server.
    webUrl: tlsEnabled ? `https://${host}:${webPort}` : `http://${host}:${port}`,
    friendlyName: getArg('--name', process.env.WMB_NAME || 'WiiM Music Bridge'),
    mediaDir: path.resolve(getArg('--media-dir', process.env.WMB_MEDIA_DIR || './assets')),
    // User data (stations, favorites); runtime state stays in cacheDir.
    dataDir: path.resolve(getArg('--data-dir', process.env.WMB_DATA_DIR || './data')),
    cacheDir: path.resolve(getArg('--cache-dir', process.env.WMB_CACHE_DIR || './.cache')),
    serverName: `WiiM-Music-Bridge/${version} UPnP/1.0 DLNADOC/1.50`,
    yandexEnabled: Boolean(process.env.YANDEX_MUSIC_TOKEN),
    defaultSearchQuery: process.env.YANDEX_DEFAULT_QUERY ?? '',
    // Zvuk provider: token is the `auth` cookie value from zvuk.com.
    zvukToken: process.env.ZVUK_TOKEN || '',
    zvukEnabled: Boolean(process.env.ZVUK_TOKEN),
    // Normalized by the provider client: lossless (FLAC when available) by default.
    zvukQuality: process.env.ZVUK_QUALITY || 'lossless',
    // The Zvuk API does not expose the account name; this is a display label.
    zvukAccountName: process.env.ZVUK_ACCOUNT_NAME || '',
    pythonBin: getArg('--python', process.env.YANDEX_PYTHON || defaultPythonBin()),
    adapterPath: path.join(PROJECT_ROOT, 'scripts', 'yandex_adapter.py'),
    logLevel: process.env.WMB_LOG_LEVEL || 'info',
    // Language of catalog titles served to WiiM Home (en|ru).
    language: process.env.WMB_LANGUAGE || 'en',
    // Admin endpoints are unprotected only when no password is configured (LAN use).
    adminUser: process.env.WMB_ADMIN_USER || 'admin',
    adminPassword: process.env.WMB_ADMIN_PASSWORD || '',
    // WiiM renderer: IP/URL for a fixed device, empty = discovery/saved selection.
    wiimDevice: process.env.WMB_WIIM_DEVICE || '',
    pollIntervalMs: Number(process.env.WMB_POLL_INTERVAL_MS || 2000),
    // Requests per minute per client IP on protected endpoints.
    rateLimitPerMin: Number(process.env.WMB_RATE_LIMIT || 120),
    // Extra Host names the browser API answers to (DNS-rebinding defense);
    // loopback, the advertise IP and local interfaces are always allowed.
    allowedHosts: String(getArg('--allowed-hosts', process.env.WMB_ALLOWED_HOSTS || ''))
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
    // Advertised ContentDirectory search capabilities (empty string disables).
    searchCaps: process.env.WMB_SEARCH_CAPS ?? 'dc:title,upnp:artist,upnp:album',
  };
}

/**
 * Returns the persistent device UUID, creating it on first run.
 * @param {string} cacheDir
 * @returns {string}
 */
export function ensureDeviceUuid(cacheDir) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const uuidFile = path.join(cacheDir, 'device-uuid.txt');
  if (fs.existsSync(uuidFile)) return fs.readFileSync(uuidFile, 'utf8').trim();
  const uuid = randomUUID();
  fs.writeFileSync(uuidFile, uuid);
  return uuid;
}
