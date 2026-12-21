#!/usr/bin/env node
/**
 * IB Relay · Cloudflare 一键部署脚本（零依赖，Node 18+）
 * ---------------------------------------------------------------------------
 * 用法：
 *   CLOUDFLARE_API_TOKEN=xxxx node deploy.mjs
 *   CLOUDFLARE_API_TOKEN=xxxx node deploy.mjs --domain music.381247.xyz --add-zone 381247.xyz --origin-ip 140.143.242.79
 *
 * 环境变量：
 *   CLOUDFLARE_API_TOKEN  必填。Cloudflare 控制台 → 右上头像 → API 令牌 → 创建令牌 → 模板「编辑 Cloudflare Workers」
 *   CF_ACCOUNT_ID         选填。账号 ID（不填会自动从令牌可见的账号里取；有多个时建议显式指定）
 *   CF_WORKER_NAME        选填。默认 ib（沿用你已经建好的那个 Worker；想新建别的名字就改这里）
 *   CF_COMPAT_DATE        选填。默认 2026-12-01
 *
 * 参数：
 *   --name <name>           同 CF_WORKER_NAME
 *   --account <id>          同 CF_ACCOUNT_ID
 *   --domain <host>         给 Worker 绑自定义域名（要求该域名所在 zone 已在 Cloudflare 且已激活）
 *   --add-zone <zone>       若该 zone 不在账号里，则添加它（之后按打印出的 NS 去注册商改域名服务器）
 *   --origin-ip <ip>        给 zone 的根域名 @ 建一条 A 记录（DNS only，保持原站可直接访问）
 *   --status                只看当前状态，不改动
 */

const API = 'https://api.cloudflare.com/client/v4';
const TOKEN = process.env.CLOUDFLARE_API_TOKEN || '';
const args = process.argv.slice(2);
function flag(name, def) {
  const i = args.indexOf('--' + name);
  if (i < 0) return def;
  const v = args[i + 1];
  return v && !v.startsWith('--') ? v : true;
}
const NAME = String(flag('name', process.env.CF_WORKER_NAME || 'ib'));
const COMPAT = String(process.env.CF_COMPAT_DATE || '2026-12-01');
const DOMAIN = flag('domain', '');
const ADD_ZONE = flag('add-zone', '');
const ORIGIN_IP = flag('origin-ip', '');
const STATUS_ONLY = !!flag('status', false);

if (!TOKEN) {
  console.error('缺少 CLOUDFLARE_API_TOKEN。用法：CLOUDFLARE_API_TOKEN=xxxx node deploy.mjs');
  process.exit(1);
}

async function cf(method, path, body, isForm) {
  const headers = { Authorization: 'Bearer ' + TOKEN };
  let payload;
  if (isForm) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(API + path, { method, headers, body: payload });
  const text = await res.text();
  let j;
  try { j = JSON.parse(text); } catch (e) { throw new Error(`${method} ${path} → HTTP ${res.status} 非 JSON 响应：${text.slice(0, 200)}`); }
  if (!j.success) {
    const msg = (j.errors || []).map((e) => `[${e.code}] ${e.message}`).join('; ') || text.slice(0, 300);
    const err = new Error(`${method} ${path} → ${msg}`);
    err.cf = j.errors;
    err.httpStatus = res.status;
    throw err;
  }
  return j.result;
}
const log = (...a) => console.log(...a);

async function main() {
  /* 1. 校验令牌 */
  const verify = await cf('GET', '/user/tokens/verify');
  log('① 令牌有效：' + verify.status);

  /* 2. 账号 */
  let accountId = String(flag('account', process.env.CF_ACCOUNT_ID || ''));
  let accounts = [];
  try { accounts = await cf('GET', '/accounts'); } catch (e) { if (!accountId) throw e; }
  if (!accountId) {
    if (!accounts.length) throw new Error('这个令牌看不到任何账号，请把 CF_ACCOUNT_ID 填上');
    if (accounts.length > 1) {
      log('   令牌可见多个账号：' + accounts.map((a) => `${a.name} (${a.id})`).join(' | '));
      accountId = accounts[0].id;
      log('   → 默认用第一个；不对的话用 --account 指定');
    } else accountId = accounts[0].id;
  }
  const acc = accounts.find((a) => a.id === accountId);
  log('② 账号：' + accountId + (acc ? ' (' + acc.name + ')' : ''));

  /* 3. 现有脚本 / 子域 */
  let scripts = [];
  try { scripts = await cf('GET', `/accounts/${accountId}/workers/scripts`); } catch (e) { log('   （读取脚本列表失败，忽略：' + e.message + '）'); }
  let sub = null;
  try { sub = await cf('GET', `/accounts/${accountId}/workers/subdomain`); } catch (e) {}
  log('③ 现有 Worker：' + (scripts.map((s) => s.id).join(', ') || '（无）') + '；workers.dev 子域：' + (sub && sub.subdomain ? sub.subdomain : '未开通'));

  if (STATUS_ONLY) {
    if (DOMAIN) {
      const zoneName = String(flag('zone', DOMAIN.split('.').slice(-2).join('.')));
      let zones = [];
      try { zones = await cf('GET', '/zones?name=' + encodeURIComponent(zoneName)); } catch (e) { log('   zone 查询失败（令牌可能没有 Zone:Read）：' + e.message); }
      const z = zones[0];
      log('   zone ' + zoneName + '：' + (z ? `${z.status}（id=${z.id}，NS=${(z.name_servers || []).join(', ')}）` : '不在本账号'));
      if (z) {
        try { const d = await cf('GET', `/accounts/${accountId}/workers/domains`); log('   Worker 域名：' + (d.map((x) => x.hostname + '→' + x.service).join(', ') || '（无）')); } catch (e) {}
      }
    }
    return;
  }

  /* 4. 上传 worker.js */
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const here = path.dirname(fileURLToPath(import.meta.url));
  const code = fs.readFileSync(path.join(here, 'worker.js'));
  const meta = { main_module: 'worker.js', compatibility_date: COMPAT };
  const fd = new FormData();
  fd.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }), 'metadata.json');
  fd.append('worker.js', new Blob([code], { type: 'application/javascript+module' }), 'worker.js');
  const up = await cf('PUT', `/accounts/${accountId}/workers/scripts/${encodeURIComponent(NAME)}`, fd, true);
  log('④ 已上传脚本 ' + NAME + '（' + (up.modified_on || up.created_on || 'ok') + '，' + code.length + ' 字节）');

  /* 5. 打开 workers.dev 路由 */
  try {
    await cf('POST', `/accounts/${accountId}/workers/scripts/${encodeURIComponent(NAME)}/subdomain`, { enabled: true, previews_enabled: true });
  } catch (e) { log('   （启用 workers.dev 子域失败：' + e.message + '）'); }
  if (!sub) { try { sub = await cf('GET', `/accounts/${accountId}/workers/subdomain`); } catch (e) {} }
  const workersDev = sub && sub.subdomain ? `https://${NAME}.${sub.subdomain}.workers.dev/?u=` : '';
  if (workersDev) log('⑤ workers.dev 地址：' + workersDev + '（中国大陆多数网络无法直连 workers.dev，建议绑定自己的域名）');

  /* 6. 自定义域名（zone 需已在 Cloudflare） */
  if (DOMAIN) {
    const zoneName = String(flag('zone', DOMAIN.split('.').slice(-2).join('.')));
    let zones = [];
    try {
      zones = await cf('GET', '/zones?name=' + encodeURIComponent(zoneName));
    } catch (e) {
      log('⑥ 读取 zone 失败：' + e.message);
      log('   → 说明这个令牌没有 Zone:Read 权限（或没有 Zone 级权限）。Worker 已经部署好了；' +
          '要自动绑域名，请到 API 令牌里给这条令牌加权限：Zone → Zone:Read、Zone → Workers Routes:Edit（或 Zone → Zone:Edit），' +
          '或者直接在 Cloudflare 控制台 → Workers → ' + NAME + ' → Settings → Domains & Routes 里手动 Add Custom Domain。');
      return;
    }
    let z = zones[0];
    if (!z && ADD_ZONE && String(ADD_ZONE) === zoneName) {
      try {
        z = await cf('POST', '/zones', { name: zoneName, account: { id: accountId }, type: 'full' });
        log('⑥ 已把 ' + zoneName + ' 加入 Cloudflare（状态 ' + z.status + '）');
      } catch (e) {
        log('⑥ 添加 zone 失败：' + e.message);
      }
    }
    if (!z) {
      log('⑥ 没有在账号里找到 ' + zoneName + ' —— 先在 Cloudflare 控制台「添加站点」把域名加进来并到注册商改 NS，再重跑本脚本。');
    } else {
      log('⑥ zone ' + zoneName + '：' + z.status + '；NS = ' + (z.name_servers || []).join(' , '));
      const active = z.status === 'active';
      if (!active) {
        log('   ⚠ 域名还没切到 Cloudflare：请到注册商（Spaceship）把域名服务器改成上面这两个，等状态变成 active 后再重跑本脚本。');
      }
      if (active && ORIGIN_IP) {
        try {
          const recs = await cf('GET', `/zones/${z.id}/dns_records?type=A&name=` + encodeURIComponent(zoneName));
          const cur = recs.find((r) => r.name === zoneName);
          if (!cur) {
            await cf('POST', `/zones/${z.id}/dns_records`, { type: 'A', name: '@', content: String(ORIGIN_IP), proxied: false, ttl: 1, comment: 'origin (kept as-is after NS move)' });
            log('   ✓ 已建 A 记录 @ → ' + ORIGIN_IP + '（仅 DNS，不经过 Cloudflare 代理）');
          } else if (cur.content !== String(ORIGIN_IP)) {
            await cf('PUT', `/zones/${z.id}/dns_records/${cur.id}`, { type: 'A', name: '@', content: String(ORIGIN_IP), proxied: false, ttl: 1 });
            log('   ✓ 已把 A 记录 @ 改成 ' + ORIGIN_IP);
          } else log('   ✓ A 记录 @ → ' + ORIGIN_IP + ' 已存在');
        } catch (e) { log('   （写 A 记录失败：' + e.message + '，如果原站不靠这条记录可忽略）'); }
      }
      if (active) {
        try {
          const attached = await cf('PUT', `/accounts/${accountId}/workers/domains`, { zone_id: z.id, hostname: String(DOMAIN), service: NAME, environment: 'production' });
          log('⑦ 已绑定自定义域名：https://' + DOMAIN + '/?u=');
        } catch (e) {
          log('⑦ 绑定自定义域名失败：' + e.message);
        }
      } else {
        log('   （等 zone 激活后重跑：node deploy.mjs --domain ' + DOMAIN + (ORIGIN_IP ? ' --origin-ip ' + ORIGIN_IP : '') + '）');
      }
    }
  }

  log('\n完成。IB 里填写（扩展服务 → MCP 卡「跨域中转」，或网易云 / QQ 音乐登录页里的「跨域中转」栏）：');
  if (DOMAIN) log('   https://' + DOMAIN + '/?u=');
  if (workersDev) log('   ' + workersDev + '   （备用，国内可能连不上）');
}

main().catch((e) => {
  console.error('\n失败：' + e.message);
  if (e.cf) console.error('Cloudflare 错误详情：' + JSON.stringify(e.cf));
  process.exit(1);
});
