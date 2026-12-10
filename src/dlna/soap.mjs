// SOAP envelope helpers and the tiny argument parser used by the PoC.

export function soapEnvelope(body) {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">` +
    `<s:Body>${body}</s:Body></s:Envelope>`
  );
}

// Very small parser for flat Browse/Search arguments. Enough for the PoC;
// replace with a real XML parser if nested arguments are ever needed.
export function parseSoapArgs(xml) {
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

export function stateVar(name, type, allowed, sendEvents = false) {
  const allowedXml = allowed
    ? `<allowedValueList>${allowed.map((v) => `<allowedValue>${v}</allowedValue>`).join('')}</allowedValueList>`
    : '';
  return `<stateVariable sendEvents="${sendEvents ? 'yes' : 'no'}"><name>${name}</name><dataType>${type}</dataType>${allowedXml}</stateVariable>`;
}
