import { xmlEscape } from './didl.mjs';
import { actionDef, stateVar } from './soap.mjs';

/**
 * UPnP device description for the MediaServer.
 * @param {{ friendlyName: string, udn: string, version: string }} deps
 * @returns {string}
 */
export function deviceDescriptionXml({ friendlyName, udn, version }) {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<root xmlns="urn:schemas-upnp-org:device-1-0" xmlns:dlna="urn:schemas-dlna-org:device-1-0">` +
    `<specVersion><major>1</major><minor>0</minor></specVersion>` +
    `<device>` +
    `<deviceType>urn:schemas-upnp-org:device:MediaServer:1</deviceType>` +
    `<friendlyName>${xmlEscape(friendlyName)}</friendlyName>` +
    `<manufacturer>WiiM Music Bridge</manufacturer>` +
    `<manufacturerURL>https://github.com/</manufacturerURL>` +
    `<modelDescription>Local UPnP/DLNA bridge for music services</modelDescription>` +
    `<modelName>WiiM Music Bridge</modelName>` +
    `<modelNumber>${xmlEscape(version)}</modelNumber>` +
    `<UDN>${udn}</UDN>` +
    `<dlna:X_DLNADOC xmlns:dlna="urn:schemas-dlna-org:device-1-0">DMS-1.50</dlna:X_DLNADOC>` +
    `<serviceList>` +
    `<service>` +
    `<serviceType>urn:schemas-upnp-org:service:ContentDirectory:1</serviceType>` +
    `<serviceId>urn:upnp-org:serviceId:ContentDirectory</serviceId>` +
    `<SCPDURL>/contentdirectory.xml</SCPDURL>` +
    `<controlURL>/contentdirectory/control</controlURL>` +
    `<eventSubURL>/contentdirectory/event</eventSubURL>` +
    `</service>` +
    `<service>` +
    `<serviceType>urn:schemas-upnp-org:service:ConnectionManager:1</serviceType>` +
    `<serviceId>urn:upnp-org:serviceId:ConnectionManager</serviceId>` +
    `<SCPDURL>/connectionmanager.xml</SCPDURL>` +
    `<controlURL>/connectionmanager/control</controlURL>` +
    `<eventSubURL>/connectionmanager/event</eventSubURL>` +
    `</service>` +
    `</serviceList>` +
    `</device></root>`
  );
}

/**
 * ContentDirectory service description (SCPD).
 * @returns {string}
 */
export function contentDirectoryScpd() {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<scpd xmlns="urn:schemas-upnp-org:service-1-0">` +
    `<specVersion><major>1</major><minor>0</minor></specVersion>` +
    `<actionList>` +
    actionDef('Browse', [
      ['ObjectID', 'in', 'A_ARG_TYPE_ObjectID'],
      ['BrowseFlag', 'in', 'A_ARG_TYPE_BrowseFlag'],
      ['Filter', 'in', 'A_ARG_TYPE_Filter'],
      ['StartingIndex', 'in', 'A_ARG_TYPE_Index'],
      ['RequestedCount', 'in', 'A_ARG_TYPE_Count'],
      ['SortCriteria', 'in', 'A_ARG_TYPE_SortCriteria'],
      ['Result', 'out', 'A_ARG_TYPE_Result'],
      ['NumberReturned', 'out', 'A_ARG_TYPE_Count'],
      ['TotalMatches', 'out', 'A_ARG_TYPE_Count'],
      ['UpdateID', 'out', 'A_ARG_TYPE_UpdateID'],
    ]) +
    actionDef('Search', [
      ['ContainerID', 'in', 'A_ARG_TYPE_ObjectID'],
      ['SearchCriteria', 'in', 'A_ARG_TYPE_SearchCriteria'],
      ['Filter', 'in', 'A_ARG_TYPE_Filter'],
      ['StartingIndex', 'in', 'A_ARG_TYPE_Index'],
      ['RequestedCount', 'in', 'A_ARG_TYPE_Count'],
      ['SortCriteria', 'in', 'A_ARG_TYPE_SortCriteria'],
      ['Result', 'out', 'A_ARG_TYPE_Result'],
      ['NumberReturned', 'out', 'A_ARG_TYPE_Count'],
      ['TotalMatches', 'out', 'A_ARG_TYPE_Count'],
      ['UpdateID', 'out', 'A_ARG_TYPE_UpdateID'],
    ]) +
    actionDef('GetSearchCapabilities', [['SearchCaps', 'out', 'A_ARG_TYPE_SearchCaps']]) +
    actionDef('GetSortCapabilities', [['SortCaps', 'out', 'A_ARG_TYPE_SortCaps']]) +
    actionDef('GetSystemUpdateID', [['Id', 'out', 'A_ARG_TYPE_UpdateID']]) +
    `</actionList>` +
    `<serviceStateTable>` +
    stateVar('A_ARG_TYPE_ObjectID', 'string') +
    stateVar('A_ARG_TYPE_Result', 'string') +
    stateVar('A_ARG_TYPE_BrowseFlag', 'string', ['BrowseMetadata', 'BrowseDirectChildren']) +
    stateVar('A_ARG_TYPE_Filter', 'string') +
    stateVar('A_ARG_TYPE_SortCriteria', 'string') +
    stateVar('A_ARG_TYPE_SearchCriteria', 'string') +
    stateVar('A_ARG_TYPE_Index', 'ui4') +
    stateVar('A_ARG_TYPE_Count', 'ui4') +
    stateVar('A_ARG_TYPE_UpdateID', 'ui4') +
    stateVar('A_ARG_TYPE_SearchCaps', 'string') +
    stateVar('A_ARG_TYPE_SortCaps', 'string') +
    stateVar('SystemUpdateID', 'ui4', null, true) +
    `</serviceStateTable></scpd>`
  );
}

/**
 * ConnectionManager service description (SCPD).
 * @returns {string}
 */
export function connectionManagerScpd() {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<scpd xmlns="urn:schemas-upnp-org:service-1-0">` +
    `<specVersion><major>1</major><minor>0</minor></specVersion>` +
    `<actionList>` +
    actionDef('GetProtocolInfo', [
      ['Source', 'out', 'SourceProtocolInfo'],
      ['Sink', 'out', 'SinkProtocolInfo'],
    ]) +
    actionDef('GetCurrentConnectionIDs', [['ConnectionIDs', 'out', 'CurrentConnectionIDs']]) +
    actionDef('GetCurrentConnectionInfo', [
      ['ConnectionID', 'in', 'A_ARG_TYPE_ConnectionID'],
      ['RcsID', 'out', 'A_ARG_TYPE_RcsID'],
      ['AVTransportID', 'out', 'A_ARG_TYPE_AVTransportID'],
      ['ProtocolInfo', 'out', 'A_ARG_TYPE_ProtocolInfo'],
      ['PeerConnectionManager', 'out', 'A_ARG_TYPE_ConnectionManager'],
      ['PeerConnectionID', 'out', 'A_ARG_TYPE_ConnectionID'],
      ['Direction', 'out', 'A_ARG_TYPE_Direction'],
      ['Status', 'out', 'A_ARG_TYPE_ConnectionStatus'],
    ]) +
    `</actionList>` +
    `<serviceStateTable>` +
    stateVar('SourceProtocolInfo', 'string', null, true) +
    stateVar('SinkProtocolInfo', 'string', null, true) +
    stateVar('CurrentConnectionIDs', 'string', null, true) +
    stateVar('A_ARG_TYPE_ConnectionStatus', 'string', [
      'OK',
      'ContentFormatMismatch',
      'InsufficientBandwidth',
      'UnreliableChannel',
      'Unknown',
    ]) +
    stateVar('A_ARG_TYPE_ConnectionManager', 'string') +
    stateVar('A_ARG_TYPE_Direction', 'string', ['Input', 'Output']) +
    stateVar('A_ARG_TYPE_ProtocolInfo', 'string') +
    stateVar('A_ARG_TYPE_ConnectionID', 'i4') +
    stateVar('A_ARG_TYPE_AVTransportID', 'i4') +
    stateVar('A_ARG_TYPE_RcsID', 'i4') +
    `</serviceStateTable></scpd>`
  );
}
