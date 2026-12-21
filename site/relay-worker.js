/**
 * IB Relay v4.1 — Internal Beyond 跨域中转（CORS 代理）
 * ---------------------------------------------------------------------------
 * 同一份核心同时用于：
 *   1) Cloudflare Worker（本文件直接部署）
 *   2) 自建 Node 服务（server.mjs 引入本文件的 default.fetch）
 *
 * 用法：
 *   https://<你的中转>/?u=<encodeURIComponent(目标地址)>
 *   设置了 KEY 时：https://<你的中转>/?k=<口令>&u=<encodeURIComponent(目标地址)>
 *   地址里也可以写成含 {url} 的形式（由 IB 端替换），中转端只认 ?u=。
 *   浏览器直接打开（不带 u）会看到一份运行状态 JSON，方便自检。
 *
 * 与 GUIDE → 扩展服务「跨域中转」v4 协议完全兼容：
 *   请求头  X-IB-Cookie          → 转发为 Cookie（网易云 MUSIC_U、QQ 扫码 qrsig 等）
 *           X-IB-Referer         → 转发为 Referer
 *           X-IB-UA              → 转发为 User-Agent
 *           X-IB-Redirect: manual→ 不自动跟随 3xx；真实状态码放 X-IB-Status，Location 放 X-IB-Location
 *   响应头  X-IB-Set-Cookie      ← 上游 Set-Cookie（多条用 ", " 合并）
 *           X-IB-Status          ← 上游真实状态码
 *           X-IB-Location        ← 上游 Location
 *           X-IB-Worker          ← 中转版本号（便于排查）
 *   客户端 IP 以 X-Real-IP / X-Forwarded-For 交给上游（网易云部分接口按 IP 判断地区）。
 *   OPTIONS 预检直接 204；所有响应都带 Access-Control-Allow-*: *。
 *
 * 相比 GUIDE 里的 v4 多了这些稳妥处理：
 *   - 转发前清掉逐跳头与浏览器自带的 Cookie / Origin / Referer，避免串 Cookie 或压缩编码不一致；
 *   - 向上游明确要 identity 编码，杜绝「响应已压缩却又被解压」导致的 JSON 解析失败；
 *   - 上游超时（30s）或连不上时返回带 CORS 头的 502 文本，浏览器能拿到明确报错而不是 Failed to fetch；
 *   - 不带 u 访问时返回状态页；Host 白名单 / 口令逻辑与 v4 保持一致。
 */

const ALLOW = []; /* 目标主机白名单：留空＝不限制。想收紧可填，如 ["music.163.com","open.weixin.qq.com","ssl.ptlogin2.qq.com","ssl.ptlogin2.graph.qq.com","graph.qq.com"] */
const KEY = ''; /* 可选口令：留空＝不需要。填了之后地址要写成 https://<你的中转>/?k=<口令>&u= */
const VERSION = '4.1';
const UPSTREAM_TIMEOUT_MS = 30000;

/** 允许跨域的响应头（预检时回显浏览器请求的头，避免漏掉自定义头） */
function corsHeaders(req) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': (req && req.headers.get('access-control-request-headers')) || '*',
    'Access-Control-Expose-Headers': '*',
    'Access-Control-Max-Age': '86400',
  };
}

/** 只属于「浏览器 ↔ 中转」这一跳、不该转给上游的头 */
const DROP_EXACT = new Set([
  'origin', 'referer', 'host', 'cookie',
  'connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer',
  'accept-encoding', 'content-length',
  'cf-connecting-ip', 'cf-connecting-ipv6', 'cf-ray', 'cf-visitor', 'cf-ipcountry', 'cf-worker',
  'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip',
]);
const DROP_PREFIX = /^(cf-|x-ib-|x-forwarded-|proxy-|sec-|x-worker-)/;

function text(body, status, req, extra) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...corsHeaders(req), ...(extra || {}) },
  });
}

function helpJson() {
  return JSON.stringify({
    ok: true,
    name: 'ib-relay',
    version: VERSION,
    usage: '在本地址后拼 ?u=<encodeURIComponent(目标URL)>；IB 里填 https://<本域名>/?u= （如需口令：https://<本域名>/?k=口令&u=）',
    allow: ALLOW.length ? ALLOW : '*',
    key: KEY ? 'on' : 'off',
  });
}

async function handle(req) {
  const cors = corsHeaders(req);

  /* 1. 预检 */
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  /* 2. 参数校验 */
  const q = new URL(req.url).searchParams;
  const u = q.get('u');
  if (!u) {
    if (req.method === 'HEAD') return new Response(null, { status: 200, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
    return new Response(helpJson(), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors },
    });
  }
  if (KEY && q.get('k') !== KEY) return text('forbidden: bad or missing k', 403, req);

  let target;
  try {
    target = new URL(u);
  } catch (e) {
    return text('bad u: ?u= 需要是完整 URL（含 https://）', 400, req);
  }
  if (target.protocol !== 'https:' && target.protocol !== 'http:') return text('bad u: 只支持 http/https', 400, req);
  if (ALLOW.length && !ALLOW.includes(target.hostname)) return text('host not allowed: ' + target.hostname, 403, req);

  /* 3. 组上游请求头 */
  const h = new Headers(req.headers);
  for (const k of [...h.keys()]) {
    const lk = k.toLowerCase();
    if (DROP_EXACT.has(lk) || DROP_PREFIX.test(lk)) h.delete(k);
  }
  h.set('accept-encoding', 'identity'); /* 防止上游压缩 + 运行时解压口径不一致导致响应损坏 */

  /* 客户端 IP → 上游 */
  const ip = req.headers.get('cf-connecting-ip');
  if (ip) {
    h.set('x-real-ip', ip);
    h.set('x-forwarded-for', ip);
  }

  /* X-IB-* → 真实请求头（从原始 req.headers 读，上面已把副本里的 x-ib-* 删掉） */
  const ibCookie = req.headers.get('x-ib-cookie');
  if (ibCookie != null) h.set('cookie', ibCookie);
  const ibReferer = req.headers.get('x-ib-referer');
  if (ibReferer != null) h.set('referer', ibReferer);
  const ibUa = req.headers.get('x-ib-ua');
  if (ibUa != null) h.set('user-agent', ibUa);
  const manual = String(req.headers.get('x-ib-redirect') || '').toLowerCase() === 'manual';

  /* 4. 转发 */
  const method = String(req.method || 'GET').toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const ac = new AbortController();
  const timer = setTimeout(() => { try { ac.abort(); } catch (e) {} }, UPSTREAM_TIMEOUT_MS);
  let p;
  try {
    p = await fetch(target.toString(), {
      method,
      headers: h,
      body: hasBody ? req.body : undefined,
      redirect: manual ? 'manual' : 'follow',
      signal: ac.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    const msg = e && e.name === 'AbortError' ? 'upstream timeout after ' + UPSTREAM_TIMEOUT_MS + 'ms' : String((e && e.message) || e);
    return text('relay upstream error: ' + msg, 502, req);
  }
  clearTimeout(timer);

  /* 5. 回传：保留上游响应头（去掉逐跳头），Set-Cookie 合并进 X-IB-Set-Cookie */
  const out = new Headers();
  p.headers.forEach((v, k) => {
    const lk = k.toLowerCase();
    if (lk === 'set-cookie' || lk === 'content-encoding' || lk === 'content-length' || lk === 'transfer-encoding' || lk === 'connection') return;
    out.append(k, v);
  });
  let sc = [];
  try {
    sc = typeof p.headers.getSetCookie === 'function' ? p.headers.getSetCookie() : [];
  } catch (e) {}
  if (!sc.length && p.headers.get('set-cookie')) sc = [p.headers.get('set-cookie')];
  if (sc.length) out.set('x-ib-set-cookie', sc.join(', '));
  out.set('x-ib-status', String(p.status));
  out.set('x-ib-worker', 'ib-relay/' + VERSION);
  const loc = p.headers.get('location');
  if (loc) out.set('x-ib-location', loc);
  /* QQ 扫码的 ptqrshow 返回 PNG 但不带 Content-Type，这里补上，<img> 与 blob 都能正常显示 */
  if (!out.has('content-type') && /\/ptqrshow$/i.test(target.pathname)) out.set('content-type', 'image/png');
  for (const [k, v] of Object.entries(cors)) out.set(k, v);

  /* manual 模式下把 3xx 包成 200 交回浏览器，真实状态码仍在 X-IB-Status；其余状态原样透传 */
  const status = manual && p.status >= 300 && p.status < 400 ? 200 : p.status;
  const noBody = method === 'HEAD' || status === 204 || status === 304;
  return new Response(noBody ? null : p.body, { status, headers: out });
}

export default {
  async fetch(r) {
    try {
      return await handle(r);
    } catch (e) {
      /* 兜底：任何未预料异常也带上 CORS 头，别让浏览器只看到 Failed to fetch */
      let cors = {};
      try { cors = corsHeaders(r); } catch (x) {}
      return new Response('relay internal error: ' + String((e && e.message) || e), {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', ...cors },
      });
    }
  },
};
