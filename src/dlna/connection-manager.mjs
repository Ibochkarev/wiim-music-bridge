import { soapEnvelope } from './soap.mjs';
import { xmlEscape } from './didl.mjs';

/**
 * GetProtocolInfo response (source formats only).
 * @returns {string}
 */
export function cmProtocolInfoResponse() {
  const src =
    'http-get:*:audio/mpeg:*,http-get:*:audio/flac:*,http-get:*:audio/wav:*,http-get:*:audio/mp4:*,http-get:*:audio/aac:*';
  return soapEnvelope(
    `<u:GetProtocolInfoResponse xmlns:u="urn:schemas-upnp-org:service:ConnectionManager:1"><Source>${xmlEscape(src)}</Source><Sink></Sink></u:GetProtocolInfoResponse>`
  );
}

/**
 * GetCurrentConnectionIDs response.
 * @returns {string}
 */
export function cmCurrentIdsResponse() {
  return soapEnvelope(
    `<u:GetCurrentConnectionIDsResponse xmlns:u="urn:schemas-upnp-org:service:ConnectionManager:1"><ConnectionIDs>0</ConnectionIDs></u:GetCurrentConnectionIDsResponse>`
  );
}

/**
 * GetCurrentConnectionInfo response (no active connections).
 * @returns {string}
 */
export function cmCurrentConnResponse() {
  return soapEnvelope(
    `<u:GetCurrentConnectionInfoResponse xmlns:u="urn:schemas-upnp-org:service:ConnectionManager:1">` +
      `<RcsID>-1</RcsID><AVTransportID>-1</AVTransportID><ProtocolInfo></ProtocolInfo>` +
      `<PeerConnectionManager></PeerConnectionManager><PeerConnectionID>-1</PeerConnectionID>` +
      `<Direction>Output</Direction><Status>OK</Status>` +
      `</u:GetCurrentConnectionInfoResponse>`
  );
}
