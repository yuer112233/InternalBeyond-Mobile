# IB Relay · 跨域中转（v4.1）

Internal Beyond（IB-Mobile）音乐模式的**自建跨域中转**：网易云音乐模式的全部请求、QQ 音乐模式的扫码登录都要经过它。
和 GUIDE → 扩展服务「跨域中转」里的 v4 代码**协议完全兼容**，可直接替换；`index.html` 不用改。

```
relay/
  worker.js           核心：Cloudflare Worker（ES Module），也可被 Node 直接引入
  server.mjs          自建 Node 版（零依赖，Node 18+），和 worker.js 同一份逻辑
  deploy.mjs          Cloudflare API 一键部署脚本（上传脚本 / 开 workers.dev / 绑自定义域名）
  wrangler.toml       wrangler 部署用（可选）
  test/local-e2e.mjs  本地端到端测试：按 IB 真实请求方式打通网易云 / QQ 扫码 / 微信扫码
```

## 为什么之前"部署了但不太能用"

1. **`*.workers.dev` 在中国大陆基本连不上**（DNS 被污染 / 被阻断）。Worker 部署成功也没用，IB 里的请求只会超时。
   要在国内可用，必须把中转挂到自己的域名上——例如 `https://music.381247.xyz/?u=`。
2. Cloudflare Worker 要绑自定义域名，**该域名必须托管在 Cloudflare**（NS 指向 Cloudflare）。
   你的 `381247.xyz` 目前 NS 在 Spaceship，所以要么把 NS 迁到 Cloudflare，要么把中转放到你自己的服务器上（见方案 C）。
3. 如果之前部署的是 v2/v3 旧代码：旧版不会把 `X-IB-Cookie` 换成 `Cookie`、不回传 `X-IB-Set-Cookie`、不认 `X-IB-Redirect`，网易云和 QQ 扫码都会失败。本目录的 `worker.js` 是完整的 v4 协议 + 若干稳妥修正。

## 部署（三选一）

### 方案 A：Cloudflare API 一键部署（推荐）

1. 打开 <https://dash.cloudflare.com/profile/api-tokens> → **创建令牌** → 模板选 **「编辑 Cloudflare Workers」**（Edit Cloudflare Workers）→ 继续 → 创建 → 复制令牌。
2. 在本目录执行：

```bash
# 只部署到 workers.dev（国内连不上，仅作验证）
CLOUDFLARE_API_TOKEN=粘贴你的令牌 node deploy.mjs

# 部署 + 把 music.381247.xyz 绑到 Worker（域名需已在 Cloudflare 且已激活）
CLOUDFLARE_API_TOKEN=粘贴你的令牌 node deploy.mjs --domain music.381247.xyz --origin-ip 140.143.242.79

# 域名还没加进 Cloudflare：先加 zone，脚本会打印要填到 Spaceship 的两个 NS
CLOUDFLARE_API_TOKEN=粘贴你的令牌 node deploy.mjs --add-zone 381247.xyz --domain music.381247.xyz --origin-ip 140.143.242.79
```

- 默认更新你账号里已有的 Worker **`ib`**（`--name 其他名字` 可新建）。`--account <id>` 可显式指定账号。
- `--add-zone` 之后：去 Spaceship → 域名 `381247.xyz` → Nameservers 改成脚本打印的两个 Cloudflare NS；
  等 zone 状态变成 `active`（几分钟到几小时），重跑同一条命令即可自动：
  建根域名 A 记录 `@ → 140.143.242.79`（**仅 DNS / 灰云**，原站 Ombre Brain 照常走自己的服务器），
  再把 `music.381247.xyz` 作为 Custom Domain 绑到 Worker（Cloudflare 自动签发证书）。
- 随时 `node deploy.mjs --status --domain music.381247.xyz` 看当前状态。

### 方案 B：Cloudflare 控制台粘贴

Cloudflare 控制台 → Workers 和 Pages → 打开 `ib`（或新建）→ 编辑代码 → 全选删掉，粘贴本目录 `worker.js` 全文 → 部署。
然后同上的自定义域名绑定（需要域名在 Cloudflare）。

### 方案 C：放在你自己的服务器上（不动 DNS）

`381247.xyz` 的服务器（nginx/Ubuntu）上：

```bash
# 把 relay/ 拷到服务器，例如 /opt/ib-relay
cd /opt/ib-relay && PORT=8787 HOST=127.0.0.1 node server.mjs   # 建议用 systemd / pm2 常驻
```

在 `381247.xyz` 的 nginx `server {}` 里加：

```nginx
location = /ib-relay {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_http_version 1.1;
    client_max_body_size 4m;
}
```

`nginx -t && systemctl reload nginx` 后地址就是：`https://381247.xyz/ib-relay?u=`（不用改 DNS、不用 Cloudflare）。

## 在 IB 里填写

- 扩展服务 → MCP 卡 →「跨域中转」：填 `https://music.381247.xyz/?u=`（或方案 C 的 `https://381247.xyz/ib-relay?u=`）
- 也可以在 网易云音乐登录页 / QQ 音乐登录页 里的「跨域中转」栏单独填（优先于 MCP 卡那条）。
- 地址必须以 `?u=` 结尾（或含 `{url}` 占位符）；IB 会把编码后的目标地址拼在后面。
- 填完先自检（把域名换成你的）：

```bash
curl "https://music.381247.xyz/?u=https%3A%2F%2Fmusic.163.com%2Fapi%2Flogin%2Fstatus"
# 期望：{"account":null,...,"code":200,...}（或 404 之类的网易云 JSON，只要不是 HTML / 超时）
```

## 安全 / 自定义

`worker.js` 顶部两个常量：

- `ALLOW`：目标主机白名单，默认 `[]` 不限制（MCP 工具的任意端点都能走）。只想给音乐用就填
  `["music.163.com","open.weixin.qq.com","lp.open.weixin.qq.com","ssl.ptlogin2.qq.com","ssl.ptlogin2.graph.qq.com","graph.qq.com","u.y.qq.com"]`。
- `KEY`：可选口令。填了以后地址要写成 `https://<域名>/?k=<口令>&u=`。

中转看得到经过它的 Cookie（网易云 `MUSIC_U`、QQ 扫码 `qrsig` 等），**务必只用自己部署的**，不要用公共代理。

## 本地验证

```bash
node test/local-e2e.mjs     # 20 项：状态页 / 预检 / 头部改写 / manual 重定向 / 网易云搜索·歌词 / QQ 二维码·轮询 / 微信 qrconnect / 502 兜底
node server.mjs             # 本地起 Node 版：http://127.0.0.1:8787/?u=...
```
