/* InternalBeyond Mobile — ib-sw.js（Service Worker 模板 · 真·联网优先，离线回退）
   与手机端 HTML 放在同一目录，经 HTTPS 访问时页面会自动注册本文件。
   只接管本站的 GET 请求；发往 AI 服务商 / 中转站的请求原样放行、绝不缓存。
   v4：文档请求不再「快速回退缓存」——以前 3.5 秒没下完 7MB 的 index.html 就直接返回旧缓存，
       导致服务端已更新、手机上却永远跑旧代码（生图补丁失效即由此而来）。
   v5：文档窗口 20s → 45s（手机网络下 7.7MB 常来不及），并升缓存版本号，activate 时清掉旧缓存，
       这样即使超时也不会再静默回退到上一版 HTML（会明确显示「暂时加载不上」而不是跑旧代码）。 */
const IB_CACHE='ib-cache-v6';
const NAV_TIMEOUT=45000,ASSET_TIMEOUT=9000;
self.addEventListener('install',function(){self.skipWaiting()});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(ks){return Promise.all(ks.filter(function(k){return k!==IB_CACHE}).map(function(k){return caches.delete(k)}))}).then(function(){return self.clients.claim()}))});
self.addEventListener('message',function(e){
  var d=e.data||{};
  if(d.type==='IB_SKIP_WAITING'){self.skipWaiting();return}
  if(d.type==='IB_CLEAR_CACHE'){e.waitUntil(caches.keys().then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k)}))}).then(function(){return self.clients.claim()}).then(function(){if(e.source&&e.source.postMessage)e.source.postMessage({type:'IB_CACHE_CLEARED'})}))}
});
function withTimeout(p,ms){return new Promise(function(res,rej){var t=setTimeout(function(){rej(new Error('timeout'))},ms);Promise.resolve(p).then(function(v){clearTimeout(t);res(v)},function(e){clearTimeout(t);rej(e)})})}
function putCache(req,r){try{if(r&&r.ok){var cp=r.clone();caches.open(IB_CACHE).then(function(c){return c.put(req,cp)}).catch(function(){})}}catch(e){}return r}
function offlinePage(){return new Response('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Internal Beyond</title><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,\'PingFang SC\',\'Noto Sans SC\',sans-serif;background:#eef2f8;color:#132a52"><div style="text-align:center;padding:24px"><div style="font-size:1.05rem;margin-bottom:10px">暂时加载不上</div><div style="font-size:0.84rem;color:#3b5686;line-height:1.7">本机还没有离线副本，网络也没回应。<br>检查网络后点下面重试。</div><button onclick="location.reload()" style="margin-top:18px;height:40px;padding:0 22px;border-radius:999px;border:1px solid rgba(120,168,222,.6);background:#fff;color:#3f74ad;font-size:0.9rem">重试</button></div></body>',{status:200,headers:{'Content-Type':'text/html; charset=utf-8'}})}
self.addEventListener('fetch',function(e){
  if(e.request.method!=='GET')return;
  var u=new URL(e.request.url);
  if(u.origin!==self.location.origin)return;
  var isNav=e.request.mode==='navigate'||e.request.destination==='document';
  if(isNav){
    /* 文档：先等网络，成功即用新文件并刷新缓存；只有网络失败/超时才回退离线副本 */
    var nav=fetch(e.request).then(function(r){return putCache(e.request,r)});
    e.respondWith(withTimeout(nav,NAV_TIMEOUT).catch(function(){return withTimeout(caches.match(e.request,{ignoreSearch:true}),3000).then(function(m){return m||offlinePage()})}));
    return;
  }
  var net=fetch(e.request).then(function(r){return putCache(e.request,r)});
  e.respondWith(withTimeout(net,ASSET_TIMEOUT).catch(function(){return caches.match(e.request,{ignoreSearch:true}).then(function(m){if(m)return m;throw new Error('offline')})}));
});
