#!/usr/bin/env node
/**
 * IB 听歌站 · 单端口服务（零依赖，Node 18+）
 * ---------------------------------------------------------------------------
 * 同一个端口做两件事：
 *   1) 静态托管 Internal Beyond（index.html / ib-sw.js / apps/ …）
 *   2) /ib-relay?u=<encodeURIComponent(目标URL)>  跨域中转（与 relay/worker.js 同一份核心，
 *      兼容 IB 的 X-IB-Cookie / X-IB-Referer / X-IB-Status / X-IB-Location / X-IB-Set-Cookie 协议）
 *
 * 因为页面与中转同源：没有 CORS、没有第三方域名、国内直连可用；
 * 部署后的 index.html 已把「跨域中转」默认值指向  本站 /ib-relay?u=  ，打开即用。
 *
 * 运行：  PORT=3000 node server.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

/* Node 的 fetch 对流式请求体要求 duplex:'half'（Cloudflare 运行时不需要）；worker 代码两端通用 */
const _nodeFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  if (init && init.body != null && typeof init.body === 'object' && typeof init.body.getReader === 'function' && init.duplex == null) {
    init = { ...init, duplex: 'half' };
  }
  return _nodeFetch(input, init);
};

const { default: worker } = await import('./relay-worker.js');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.dirname(fileURLToPath(import.meta.url));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.wasm': 'application/wasm',
};
const COMPRESSIBLE = /\.(html?|mjs|js|json|webmanifest|css|txt|md|svg)$/i;

/** 预压缩缓存：path|enc → Buffer（首次请求时压缩，之后直接命中） */
const zcache = new Map();
function compressed(abs, enc) {
  const key = abs + '|' + enc;
  let buf = zcache.get(key);
  if (buf) return buf;
  const raw = fs.readFileSync(abs);
  if (enc === 'br') {
    buf = zlib.brotliCompressSync(raw, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 5,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
      },
    });
  } else {
    buf = zlib.gzipSync(raw, { level: 6 });
  }
  if (zcache.size > 24) zcache.clear();
  zcache.set(key, buf);
  return buf;
}

function pickEncoding(req) {
  const ae = String(req.headers['accept-encoding'] || '').toLowerCase();
  const has = (name) => new RegExp('(^|[,\\s])' + name + '($|[;,\\s])').test(ae);
  if (has('br')) return 'br';
  if (has('gzip')) return 'gzip';
  return '';
}

function plain(res, status, body, extra) {
  const b = Buffer.from(body, 'utf-8');
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': b.length, 'Cache-Control': 'no-store', ...(extra || {}) });
  res.end(b);
}

function safeJoin(rel) {
  const clean = rel.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.indexOf('\0') >= 0) return null;
  if (clean.split('/').some((seg) => seg === '..')) return null;
  const abs = path.join(ROOT, clean);
  if (abs !== ROOT && !abs.startsWith(ROOT + path.sep)) return null;
  return abs;
}

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('method not allowed');
    return;
  }
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { plain(res, 400, 'bad path'); return; }
  if (rel === '/' || rel === '') rel = '/index.html';
  let abs = safeJoin(rel);
  if (!abs) { plain(res, 400, 'bad path'); return; }
  let st = null;
  try { st = fs.statSync(abs); } catch (e) {}
  if (st && st.isDirectory()) {
    abs = safeJoin(rel.replace(/\/?$/, '/') + 'index.html');
    try { st = abs ? fs.statSync(abs) : null; } catch (e) { st = null; }
  }
  if (!st || !st.isFile()) {
    plain(res, 404, 'not found');
    return;
  }

  const ext = path.extname(abs).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const etag = 'W/"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"';
  const isHtml = ext === '.html' || ext === '.htm';
  const baseHeaders = {
    'Content-Type': type,
    'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=600',
    ETag: etag,
    'Last-Modified': new Date(st.mtimeMs).toUTCString(),
    'X-Content-Type-Options': 'nosniff',
  };

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': baseHeaders['Cache-Control'] });
    res.end();
    return;
  }

  const enc = COMPRESSIBLE.test(ext) && st.size > 1024 ? pickEncoding(req) : '';
  if (enc) {
    let buf;
    try { buf = compressed(abs, enc); } catch (e) { buf = null; }
    if (buf) {
      res.writeHead(200, { ...baseHeaders, 'Content-Encoding': enc, 'Content-Length': buf.length, Vary: 'Accept-Encoding' });
      res.end(req.method === 'HEAD' ? undefined : buf);
      return;
    }
  }

  res.writeHead(200, { ...baseHeaders, 'Content-Length': st.size });
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = fs.createReadStream(abs);
  stream.on('error', () => { try { res.destroy(); } catch (e) {} });
  stream.pipe(res);
}

/** /ib-relay?u=… → 交给 relay worker（与 Cloudflare Worker 同一份核心） */
async function serveRelay(req, res, url) {
  try {
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v == null) continue;
      if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
      else headers.set(k, v);
    }
    const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    if (ip) headers.set('cf-connecting-ip', ip);

    const method = String(req.method || 'GET').toUpperCase();
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const r = new Request(url.toString(), {
      method,
      headers,
      body: hasBody ? Readable.toWeb(req) : undefined,
      duplex: hasBody ? 'half' : undefined,
    });

    const resp = await worker.fetch(r, {}, {});
    const outHeaders = {};
    resp.headers.forEach((v, k) => {
      if (k.toLowerCase() === 'set-cookie') return;
      outHeaders[k] = v;
    });
    outHeaders['x-ib-node'] = '1';
    delete outHeaders['content-encoding'];
    delete outHeaders['transfer-encoding'];
    const buf = resp.status === 204 || resp.status === 304 || !resp.body ? null : Buffer.from(await resp.arrayBuffer());
    if (buf) outHeaders['content-length'] = String(buf.length);
    res.writeHead(resp.status, outHeaders);
    res.end(buf);
  } catch (e) {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    res.end('relay node error: ' + String((e && e.message) || e));
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
    const url = new URL(req.url || '/', 'http://' + host);
    const pathname = url.pathname;

    /* 同域中转：/ib-relay 或带路径前缀的 …/ib-relay */
    if (pathname === '/ib-relay' || pathname.endsWith('/ib-relay')) {
      await serveRelay(req, res, url);
      return;
    }
    if (pathname === '/healthz' || pathname.endsWith('/healthz')) {
      const b = Buffer.from(JSON.stringify({ ok: true, service: 'ib-listen', relay: 'ib-relay/4.1', node: process.version }));
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': b.length, 'Cache-Control': 'no-store' });
      res.end(b);
      return;
    }
    serveStatic(req, res, pathname);
  } catch (e) {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('server error: ' + String((e && e.message) || e));
  }
});

server.requestTimeout = 120000;
server.headersTimeout = 65000;
server.keepAliveTimeout = 65000;

server.listen(PORT, HOST, () => {
  console.log('[ib-listen] http://' + HOST + ':' + PORT + '  →  IB 页面在 / ，同域中转在 /ib-relay?u=<encoded url>');
});
