import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { deviceDescriptionXml, contentDirectoryScpd, connectionManagerScpd } from './dlna/device.mjs';
import {
  cmProtocolInfoResponse,
  cmCurrentIdsResponse,
  cmCurrentConnResponse,
} from './dlna/connection-manager.mjs';
import { createContentDirectory } from './dlna/content-directory.mjs';
import { parseSoapArgs } from './dlna/soap.mjs';
import { serveMedia } from './streaming/media.mjs';
import { serveYandexStream } from './streaming/yandex-proxy.mjs';
import { log, warn } from './utils/log.mjs';

/**
 * Builds the HTTP server with DLNA, streaming and admin routes.
 * @param {{ config: any, udn: string, localCatalog: any, yandexClient: any, yandexCatalog: any, admin: any }} deps
 * @returns {import('node:http').Server}
 */
export function createHttpServer({ config, udn, localCatalog, yandexClient, yandexCatalog, admin }) {
  const contentDirectory = createContentDirectory({
    localCatalog,
    yandexCatalog,
    friendlyName: config.friendlyName,
  });

  function sendXml(res, status, body) {
    res.writeHead(status, {
      'Content-Type': 'text/xml; charset="utf-8"',
      'Content-Length': Buffer.byteLength(body),
      Ext: '',
      Server: config.serverName,
      'Cache-Control': 'no-cache',
    });
    res.end(body);
  }

  function sendText(res, status, text) {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', Server: config.serverName });
    res.end(text);
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let data = '';
      req.setEncoding('utf8');
      req.on('data', (c) => {
        data += c;
        if (data.length > 2_000_000) {
          reject(new Error('body too large'));
          req.destroy();
        }
      });
      req.on('end', () => resolve(data));
      req.on('error', reject);
    });
  }

  async function handleSoapControl(kind, body) {
    const args = parseSoapArgs(body);
    if (kind === 'cd') {
      if (body.includes('Browse')) return await contentDirectory.browse(args, config.baseUrl);
      if (body.includes('Search')) return await contentDirectory.search(args);
      if (body.includes('GetSearchCapabilities')) return contentDirectory.searchCaps();
      if (body.includes('GetSortCapabilities')) return contentDirectory.sortCaps();
      if (body.includes('GetSystemUpdateID')) return contentDirectory.systemUpdateId();
    }
    if (kind === 'cm') {
      if (body.includes('GetProtocolInfo')) return cmProtocolInfoResponse();
      if (body.includes('GetCurrentConnectionIDs')) return cmCurrentIdsResponse();
      if (body.includes('GetCurrentConnectionInfo')) return cmCurrentConnResponse();
    }
    warn('Unknown SOAP action, returning fault-safe response');
    return (
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">` +
      `<s:Body><u:Error xmlns:u="urn:schemas-upnp-org:control-1-0"><errorCode>401</errorCode><errorDescription>Invalid Action</errorDescription></u:Error></s:Body></s:Envelope>`
    );
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', config.baseUrl);
    log(`[HTTP] ${req.method} ${url.pathname} from=${req.socket.remoteAddress} ua=${JSON.stringify(req.headers['user-agent'] || '')}`);
    try {
      if (req.method === 'GET' && url.pathname === '/device.xml') {
        return sendXml(res, 200, deviceDescriptionXml({ friendlyName: config.friendlyName, udn, version: config.version }));
      }
      if (req.method === 'GET' && url.pathname === '/contentdirectory.xml') {
        return sendXml(res, 200, contentDirectoryScpd());
      }
      if (req.method === 'GET' && url.pathname === '/connectionmanager.xml') {
        return sendXml(res, 200, connectionManagerScpd());
      }
      if (req.method === 'POST' && url.pathname === '/contentdirectory/control') {
        const body = await readBody(req);
        log(`[SOAP] action=${req.headers['soapaction'] || ''}`);
        return sendXml(res, 200, await handleSoapControl('cd', body));
      }
      if (req.method === 'POST' && url.pathname === '/connectionmanager/control') {
        const body = await readBody(req);
        log(`[SOAP] action=${req.headers['soapaction'] || ''}`);
        return sendXml(res, 200, await handleSoapControl('cm', body));
      }
      if ((req.method === 'SUBSCRIBE' || req.method === 'UNSUBSCRIBE') && url.pathname.endsWith('/event')) {
        res.writeHead(200, { SID: `uuid:${randomUUID()}`, TIMEOUT: 'Second-1800', Server: config.serverName });
        return res.end();
      }
      if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/media/')) {
        return serveMedia(req, res, url.pathname, { localCatalog, serverName: config.serverName });
      }
      if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/yandex/stream/')) {
        return await serveYandexStream(req, res, url.pathname, { client: yandexClient, serverName: config.serverName });
      }
      if (await admin.handle(req, res, url)) return;
      sendText(res, 404, 'not found');
    } catch (e) {
      warn('HTTP error', e.message);
      if (!res.headersSent) sendText(res, 500, 'internal error');
      else {
        try {
          res.destroy();
        } catch {}
      }
    }
  });

  return server;
}
