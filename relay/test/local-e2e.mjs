/**
 * IB Relay 本地端到端测试
 * 直接调用 worker.js 的 fetch 处理器，按 IB 客户端真实的请求方式（X-IB-* 协议）
 * 打通 music.163.com / ssl.ptlogin2.qq.com / open.weixin.qq.com 等真实上游。
 * 运行： node test/local-e2e.mjs
 */
import worker from '../worker.js';

/* Node 的 fetch 对流式请求体要求 duplex:'half' —— 与 server.mjs 同款垫片 */
const _nodeFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  if (init && init.body != null && typeof init.body === 'object' && typeof init.body.getReader === 'function' && init.duplex == null) {
    init = { ...init, duplex: 'half' };
  }
  return _nodeFetch(input, init);
};

const BASE = 'http://relay.local';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const px = (u) => '/?u=' + encodeURIComponent(u);
const form = (o) => Object.keys(o).map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(o[k] == null ? '' : o[k])).join('&');
function hash33(t, h) { h = h | 0; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return h & 2147483647; }

let pass = 0, fail = 0;
const rows = [];
function check(name, cond, detail) {
  if (cond) { pass++; rows.push('  ✓ ' + name + (detail ? '  — ' + detail : '')); }
  else { fail++; rows.push('  ✗ ' + name + (detail ? '  — ' + detail : '')); }
}
async function call(path, init) {
  const req = new Request(BASE + path, init);
  return worker.fetch(req, {}, {});
}
const hasCors = (r) => r.headers.get('access-control-allow-origin') === '*';

async function main() {
  /* 1. 状态页（不带 u） */
  {
    const r = await call('/');
    const j = await r.json().catch(() => null);
    check('健康检查 GET / 返回状态 JSON', r.status === 200 && j && j.ok === true && j.version === '4.1' && hasCors(r), 'version=' + (j && j.version));
  }

  /* 2. OPTIONS 预检 */
  {
    const r = await call('/?u=https%3A%2F%2Fmusic.163.com%2F', { method: 'OPTIONS', headers: { 'Access-Control-Request-Headers': 'x-ib-cookie,x-ib-referer,x-ib-ua,content-type' } });
    check('OPTIONS 预检 204 + 回显允许头', r.status === 204 && hasCors(r) && String(r.headers.get('access-control-allow-headers')).includes('x-ib-cookie'), 'allow-headers=' + r.headers.get('access-control-allow-headers'));
  }

  /* 3. 错误参数 */
  {
    const r1 = await call(px('not a url'));
    const r2 = await call(px('ftp://example.com/x'));
    check('非法 u 返回 400 且带 CORS', r1.status === 400 && hasCors(r1) && r2.status === 400 && hasCors(r2), 'bad=' + r1.status + ' proto=' + r2.status);
  }

  /* 4. 头部改写回显（httpbingo /headers） */
  {
    const r = await call(px('https://httpbingo.org/headers'), {
      headers: { 'X-IB-Cookie': 'MUSIC_U=abc123; os=pc', 'X-IB-Referer': 'https://music.163.com/', 'X-IB-UA': UA, 'X-IB-Redirect': 'manual', 'X-Other': 'x' },
    });
    const j = await r.json();
    const h = (j && j.headers) || {};
    const hk = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join('; ') : String(v)]));
    check('X-IB-Cookie → Cookie', hk['cookie'] === 'MUSIC_U=abc123; os=pc', hk['cookie']);
    check('X-IB-Referer → Referer', hk['referer'] === 'https://music.163.com/', hk['referer']);
    check('X-IB-UA → User-Agent', hk['user-agent'] === UA, String(hk['user-agent']).slice(0, 40));
    check('Host 改成上游主机', hk['host'] === 'httpbingo.org', hk['host']);
    check('X-IB-* 不泄漏给上游', !Object.keys(hk).some((k) => k.startsWith('x-ib-')) && hk['x-other'] === 'x', 'x-other=' + hk['x-other']);
    check('上游要 identity 编码', hk['accept-encoding'] === 'identity', hk['accept-encoding']);
    check('响应带 X-IB-Worker / X-IB-Status', r.headers.get('x-ib-worker') === 'ib-relay/4.1' && r.headers.get('x-ib-status') === '200', 'worker=' + r.headers.get('x-ib-worker'));
  }

  /* 5. manual 重定向：3xx 包成 200，X-IB-Status + X-IB-Location */
  {
    const r = await call(px('https://httpbingo.org/redirect-to?url=https%3A%2F%2Fexample.com%2F&status_code=302'), { headers: { 'X-IB-Redirect': 'manual' } });
    check('manual 重定向：外层 200 / X-IB-Status=302 / X-IB-Location', r.status === 200 && r.headers.get('x-ib-status') === '302' && String(r.headers.get('x-ib-location')).startsWith('https://example.com'), 'loc=' + r.headers.get('x-ib-location'));
  }

  /* 6. 普通请求自动跟随重定向 */
  {
    const r = await call(px('https://httpbingo.org/redirect-to?url=https%3A%2F%2Fexample.com%2F&status_code=302'));
    const t = await r.text();
    check('默认自动跟随 302 到 example.com', r.status === 200 && /Example Domain/i.test(t), 'status=' + r.status + ' len=' + t.length);
  }

  /* 7. 网易云：搜索（IB 的 POST 表单方式） */
  {
    const r = await call(px('https://music.163.com/api/search/get'), {
      method: 'POST',
      headers: { 'X-IB-Cookie': 'os=pc; __remember_me=true', 'X-IB-Referer': 'https://music.163.com/', 'X-IB-UA': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ s: '晴天', type: 1, offset: 0, limit: 3 }),
    });
    const j = await r.json().catch(() => null);
    const songs = j && j.result && j.result.songs;
    check('网易云搜索（POST 表单）', r.status === 200 && j && j.code === 200 && Array.isArray(songs) && songs.length === 3 && hasCors(r), '第一首=' + (songs && songs[0] && songs[0].name + ' - ' + songs[0].artists.map((a) => a.name).join('/')));
  }

  /* 8. 网易云：歌词 */
  {
    const r = await call(px('https://music.163.com/api/song/lyric?id=186016&lv=-1&tv=-1'), { headers: { 'X-IB-Cookie': 'os=pc', 'X-IB-Referer': 'https://music.163.com/', 'X-IB-UA': UA } });
    const j = await r.json().catch(() => null);
    const lrc = j && j.lrc && j.lrc.lyric;
    check('网易云歌词接口', r.status === 200 && j && j.code === 200 && typeof lrc === 'string' && lrc.length > 20, 'lyric 行数=' + (lrc ? lrc.split('\n').length : 0));
  }

  /* 9. 网易云：登录态（未登录也应返回结构化 JSON） */
  {
    const r = await call(px('https://music.163.com/api/login/status'), { headers: { 'X-IB-Cookie': 'os=pc', 'X-IB-Referer': 'https://music.163.com/', 'X-IB-UA': UA } });
    const j = await r.json().catch(() => null);
    check('网易云 login/status 返回 JSON', r.status === 200 && j && typeof j.code !== 'undefined', 'code=' + (j && j.code) + ' account=' + (j && j.account ? 'yes' : 'null'));
  }

  /* 10. QQ 扫码：ptqrshow 取二维码图 + qrsig Cookie */
  let qrsig = '';
  {
    const r = await call(px('https://ssl.ptlogin2.qq.com/ptqrshow?' + form({ appid: '716027609', e: '2', l: 'M', s: '3', d: '72', v: '4', t: String(Math.random()), daid: '383', pt_3rd_aid: '100497308' })), {
      headers: { 'X-IB-Referer': 'https://xui.ptlogin2.qq.com/', 'X-IB-UA': UA },
    });
    const buf = Buffer.from(await r.arrayBuffer());
    const sc = r.headers.get('x-ib-set-cookie') || '';
    const m = /(?:^|,\s*)qrsig=([^;,\s]+)/.exec(sc);
    qrsig = m ? m[1] : '';
    const isPng = buf.length > 100 && buf[0] === 0x89 && buf[1] === 0x50;
    check('QQ ptqrshow：PNG 图片透传', r.status === 200 && isPng && /image\/png/i.test(r.headers.get('content-type') || ''), 'bytes=' + buf.length + ' type=' + r.headers.get('content-type'));
    check('QQ ptqrshow：Set-Cookie → X-IB-Set-Cookie 带 qrsig', !!qrsig, 'qrsig=' + qrsig.slice(0, 6) + '…');
  }

  /* 11. QQ 扫码：ptqrlogin 轮询（带 qrsig，期望 ptuiCB('66' 未扫码）） */
  if (qrsig) {
    const tok = hash33(qrsig);
    const r = await call(px('https://ssl.ptlogin2.qq.com/ptqrlogin?' + form({ u1: 'https://graph.qq.com/oauth2.0/login_jump', ptqrtoken: String(tok), ptredirect: '0', h: '1', t: '1', g: '1', from_ui: '1', ptlang: '2052', action: '0-0-' + Date.now(), js_ver: '20102616', js_type: '1', pt_uistyle: '40', aid: '716027609', daid: '383', pt_3rd_aid: '100497308', has_onekey: '1' })), {
      headers: { 'X-IB-Referer': 'https://xui.ptlogin2.qq.com/', 'X-IB-Cookie': 'qrsig=' + qrsig, 'X-IB-UA': UA },
    });
    const t = await r.text();
    const m = /ptuiCB\('(\d+)'/.exec(t);
    check('QQ ptqrlogin 轮询：带回 ptuiCB 且未扫码码=66', r.status === 200 && !!m && m[1] === '66', 'code=' + (m && m[1]) + ' text=' + t.slice(0, 30));
  }

  /* 12. 微信扫码：qrconnect 页面（含二维码 uuid 链接） */
  {
    const r = await call(px('https://open.weixin.qq.com/connect/qrconnect?' + form({ appid: 'wx48db31d50e334801', redirect_uri: 'https://y.qq.com/portal/wx_redirect.html?login_type=2&surl=https://y.qq.com/', response_type: 'code', scope: 'snsapi_login', state: 'STATE', href: 'https://y.qq.com/mediastyle/music_v17/src/css/popup_wechat.css#wechat_redirect' })), {
      headers: { 'X-IB-Referer': 'https://y.qq.com/', 'X-IB-UA': UA },
    });
    const t = await r.text();
    const m = /\/connect\/qrcode\/([A-Za-z0-9_\-]+)/.exec(t) || /uuid=([A-Za-z0-9_\-]+)"/.exec(t);
    check('微信 qrconnect 页面：拿到二维码 uuid', r.status === 200 && !!m, 'uuid=' + (m ? m[1].slice(0, 8) + '…' : 'none') + ' len=' + t.length);
  }

  /* 13. 上游不可达：带 CORS 的 502 文本 */
  {
    const r = await call(px('https://no-such-host.invalid/x'));
    const t = await r.text();
    check('上游失败返回 502 + CORS 文本', r.status === 502 && hasCors(r) && /relay upstream error/.test(t), t.slice(0, 60));
  }

  console.log(rows.join('\n'));
  console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('测试崩溃：', e); process.exit(2); });
