#!/usr/bin/env node
/**
 * IB Relay · 自建 Node 版（零依赖，Node 18+）
 * ---------------------------------------------------------------------------
 * 和 worker.js 同一份核心逻辑，适合放在自己的服务器 / 云主机上，
 * 由 nginx 挂在 https://<你的域名>/ib-relay?u=... 或独立子域名。
 *
 * 运行：   node server.mjs                 （默认 127.0.0.1:8787）
 *          PORT=9000 HOST=0.0.0.0 node server.mjs
 * 自检：   curl "http://127.0.0.1:8787/?u=https%3A%2F%2Fmusic.163.com%2Fapi%2Flogin%2Fstatus"
 *
 * nginx 示例（放在 381247.xyz 的 server {} 里）：
 *   location = /ib-relay {
 *       proxy_pass http://127.0.0.1:8787;
 *       proxy_set_header Host $host;
 *       proxy_set_header X-Real-IP $remote_addr;
 *       proxy_http_version 1.1;
 *       client_max_body_size 4m;
 *   }
 * 之后 IB 里填：https://381247.xyz/ib-relay?u=
 */

import http from 'node:http';
import { Readable } from 'node:stream';

/* Node 的 fetch 对流式请求体要求 duplex:'half'（Cloudflare 运行时不需要）；这里补上，worker.js 保持一份代码两端通用 */
const _nodeFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  if (init && init.body != null && typeof init.body === 'object' && typeof init.body.getReader === 'function' && init.duplex == null) {
    init = { ...init, duplex: 'half' };
  }
  return _nodeFetch(input, init);
};

const { default: worker } = await import('./worker.js');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
    const url = new URL(req.url || '/', 'http://' + host);

    /* 组装标准 Request 交给 worker.fetch */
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
    const buf = resp.status === 204 || resp.status === 304 || !resp.body ? null : Buffer.from(await resp.arrayBuffer());
    res.writeHead(resp.status, outHeaders);
    res.end(buf);
  } catch (e) {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    res.end('relay node error: ' + String((e && e.message) || e));
  }
});

server.listen(PORT, HOST, () => {
  console.log('[ib-relay] listening on http://' + HOST + ':' + PORT + '  →  用法: /?u=<encodeURIComponent(url)>');
});
