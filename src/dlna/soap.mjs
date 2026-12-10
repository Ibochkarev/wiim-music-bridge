// SOAP envelope helpers and the tiny argument parser used by the PoC.

/**
 * Wraps a SOAP action response body in an Envelope.
 * @param {string} body
 * @returns {string}
 */
export function soapEnvelope(body) {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">` +
    `<s:Body>${body}</s:Body></s:Envelope>`
  );
}

// Very small parser for flat Browse/Search arguments. Enough for the PoC;
// replace with a real XML parser if nested arguments are ever needed.
/**
 * Extracts flat action arguments from a SOAP request body.
 * @param {string} xml
 * @returns {Record<string, string>}
 */
export function parseSoapArgs(xml) {
  /** @type {Record<string, string>} */
  const args = {};
  const tagRe = /<([A-Za-z0-9_]+)>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = tagRe.exec(xml))) {
    const k = m[1];
    const v = m[2]
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
    if (
      ![
        'Envelope',
        'Body',
        'Browse',
        'Search',
        'GetSearchCapabilities',
        'GetSortCapabilities',
        'GetSystemUpdateID',
        'GetProtocolInfo',
        'GetCurrentConnectionIDs',
        'GetCurrentConnectionInfo',
      ].includes(k)
    ) {
      if (!(k in args)) args[k] = v;
    }
  }
  return args;
}

/**
 * SCPD action definition.
 * @param {string} name
 * @param {Array<[string, string, string]>} args [name, direction, relatedStateVariable]
 * @returns {string}
 */
export function actionDef(name, args) {
  return (
    `<action><name>${name}</name><argumentList>` +
    args
      .map(
        ([n, dir, related]) =>
          `<argument><name>${n}</name><direction>${dir}</direction><relatedStateVariable>${related}</relatedStateVariable></argument>`
      )
      .join('') +
    `</argumentList></action>`
  );
}

/**
 * SCPD state variable definition.
 * @param {string} name
 * @param {string} type
 * @param {string[]|null} allowed
 * @param {boolean} [sendEvents]
 * @returns {string}
 */
export function stateVar(name, type, allowed = null, sendEvents = false) {
  const allowedXml = allowed
    ? `<allowedValueList>${allowed.map((v) => `<allowedValue>${v}</allowedValue>`).join('')}</allowedValueList>`
    : '';
  return `<stateVariable sendEvents="${sendEvents ? 'yes' : 'no'}"><name>${name}</name><dataType>${type}</dataType>${allowedXml}</stateVariable>`;
}
