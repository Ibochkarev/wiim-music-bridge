// Minimal UPnP/SOAP client helpers for the WiiM controller.
// Deliberately dependency-free: the device descriptions and SOAP responses
// are simple XML documents that we parse field by field.

/**
 * Escapes a value for XML text content.
 * @param {any} v
 * @returns {string}
 */
export function escapeXml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Unescapes the five XML entities.
 * @param {string} s
 * @returns {string}
 */
export function unescapeXml(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Calls a UPnP service action and returns its output arguments.
 *
 * @param {{ endpoint: string, serviceType: string, action: string, args?: Record<string, any>, timeoutMs?: number }} opts
 * @returns {Promise<Record<string, string>>}
 */
export async function soapCall({ endpoint, serviceType, action, args = {}, timeoutMs = 5000 }) {
  const argXml = Object.entries(args)
    .map(([k, v]) => `<${k}>${escapeXml(v)}</${k}>`)
    .join('');
  const body =
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">` +
    `<s:Body><u:${action} xmlns:u="${serviceType}">${argXml}</u:${action}></s:Body></s:Envelope>`;

  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPACTION: `"${serviceType}#${action}"` },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new Error(`UPnP ${action} failed: ${e.name === 'TimeoutError' ? 'timeout' : e.message}`);
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`UPnP ${action} failed: HTTP ${res.status}`);

  // Response arguments are flat elements inside the action response.
  /** @type {Record<string, string>} */
  const out = {};
  const re = /<([A-Za-z0-9_]+)>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = re.exec(text))) {
    if (!(m[1] in out)) out[m[1]] = unescapeXml(m[2]);
  }
  return out;
}

/**
 * Parses a UPnP device description into the fields the controller needs.
 *
 * @param {string} xml
 * @param {string} location absolute description URL
 * @returns {{ udn: string|null, friendlyName: string, modelName: string, location: string, ip: string, services: Record<string, { serviceType: string, controlURL: string, scpdURL: string }>, id?: string, avEndpoint?: string|null, rcEndpoint?: string|null, online?: boolean, lastSeenAt?: string }}
 */
export function parseDeviceDescription(xml, location) {
  const pick = (tag) => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
    return m ? unescapeXml(m[1]).trim() : '';
  };
  /** @type {Record<string, { serviceType: string, controlURL: string, scpdURL: string }>} */
  const services = {};
  const serviceRe = /<service>([\s\S]*?)<\/service>/g;
  let m;
  while ((m = serviceRe.exec(xml))) {
    const block = m[1];
    const type = (/<serviceType>([\s\S]*?)<\/serviceType>/.exec(block) || [])[1];
    if (!type) continue;
    const short = type.split(':')[3] || type; // AVTransport, RenderingControl, ConnectionManager
    services[short] = {
      serviceType: unescapeXml(type.trim()),
      controlURL: unescapeXml(((/<controlURL>([\s\S]*?)<\/controlURL>/.exec(block) || [])[1] || '').trim()),
      scpdURL: unescapeXml(((/<SCPDURL>([\s\S]*?)<\/SCPDURL>/.exec(block) || [])[1] || '').trim()),
    };
  }
  const u = new URL(location);
  return {
    udn: pick('UDN') || null,
    friendlyName: pick('friendlyName') || 'WiiM device',
    modelName: pick('modelName') || 'Unknown model',
    location,
    ip: u.hostname,
    services,
  };
}

/**
 * Resolves a device-relative service URL against its description location.
 * @param {string} location
 * @param {string} controlURL
 * @returns {string}
 */
export function resolveServiceUrl(location, controlURL) {
  return new URL(controlURL, location).href;
}
