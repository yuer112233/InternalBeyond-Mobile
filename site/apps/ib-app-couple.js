/* IB 桌面 APP · 恋人小屋 v1.0.0 —— 移植自外部平台插件「情侣空间 · 我与你的小屋」(couple.house v2.2.0)。
   与 TA 的私密小屋：结缘开局（TA 决定是否同意）、贴贴充能 +52⚡、被窝零消耗纯剧情（落在「小屋 · 被窝」安静频道，
   开 APP 期间挂纯净规范 System 块）、索要东西（AI 判定给不给 + 生图 + 展示栏）、双向手账日历与相片墙、
   小猫养成（睡觉 / 摸头 / 聊天 / 猜心声 / 教学小课堂 / 派遣试探 -40⚡ / 伴侣互动日历）。
   存什么：全部进 ctx.storage（couple / en / show / diary / photos / cat / logs），随「备份」走。
   聊天不进主对话：日常落在「小屋 · 日常」话题频道，被窝剧情落在「小屋 · 被窝」安静频道（quiet＝不注入工具与协议）。
   重要时刻用 mark 落标记进日常频道（频道默认记忆注入，TA 之后聊得起）；不触碰主发送函数，只经 ctx 与主程序说话（sdk 2）。
   生图走底座内置生图（window._ibImgGenM，依赖设置里已配置生图 API），没配置就优雅降级：礼物照收、只是没照片。
   无 API 时所有 AI 互动给兜底文案并 toast 提示。 */
(function(){
  if(!window.IBApps)return;
  var host=null,ctx=null,onMsg=null,onTurn=null,typ=null,bedInited=false;
  var P={couple:null,en:{v:100,day:''},show:[],diary:[],photos:[],logs:[],cat:null,tab:'home',dsub:'diary',calY:0,calM:0,calSel:'',bedT:'',dailyT:'',mind:null,school:null,avs:{me:'',ta:''}};
  var TODAY=(function(){var d=new Date();P.calY=d.getFullYear();P.calM=d.getMonth();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})();
  var STAGES=[{min:0,name:'笨蛋小猫',lv:1},{min:30,name:'开窍小猫',lv:2},{min:80,name:'机灵小猫',lv:3},{min:150,name:'学霸小猫',lv:4},{min:250,name:'智慧猫仙',lv:5}];
  var TOPICS=['趣味认字与古诗理解：《静夜思》“举头望明月，低头思故乡”','生活礼貌修养：见到客人来到小屋时，小猫该如何温和打招呼？','小猫算术探秘：盘子里有2颗冻干，再放3颗，一共是多少颗？','猫窝好习惯：如何优雅地用爪爪埋猫砂、不把猫粮弄散在被窝旁？'];
  var MINDS=[
    {act:'小猫侧躺在地毯上，一只前爪伸得长长的去扒拉窗帘穗子，嘴里发出断断续续细软的咪呜声。',secret:'逗猫棒',init:'看它一直盯着晃动的流苏喵喵叫，是不是想让我们拿逗猫棒陪它玩？'},
    {act:'小猫端坐在食盆前，尾巴尖规律地一翘一翘，歪着脑袋眼巴巴地望着头顶的零食柜，轻轻喵了一声。',secret:'小鱼干',init:'这小眼神肯定是在惦记柜子里的冻干小鱼干呢。'},
    {act:'小猫把整个下巴贴在你的拖鞋上，耳朵微微后压，喉咙里发出节奏极慢的呼噜声，半闭着双眼。',secret:'抱抱',init:'看它赖着不动的样子，分明就是在向你撒娇求抱抱呀。'}];
  var TRAITS=['爱撒娇','爱偷懒','爱八卦','爱黏人'];
  /* ── 小工具 ── */
  function esc(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function q(s){return host?host.querySelector(s):null}
  function toast(t){try{ctx.ui.toast(String(t))}catch(e){}}
  function uid(){return Date.now().toString(36)+Math.floor(Math.random()*1e4).toString(36)}
  function taName(){return (P.couple&&P.couple.cfgName)||'TA'}
  function days(){if(!P.couple||!P.couple.since)return 1;return Math.max(1,Math.floor((Date.now()-new Date(P.couple.since).getTime())/86400000)+1)}
  function hm(ts){var d=new Date(ts||Date.now());return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}
  function fmtTs(ts){var d=new Date(ts||Date.now());return (d.getMonth()+1)+'月'+d.getDate()+'日 '+hm(ts)}
  function clean(t){return String(t==null?'':t).replace(/[\uD83C-\uDBFF\uDC00-\uDFFF\u2600-\u27BF\uFE0F]/g,'').replace(/[（）()]/g,'').replace(/^[\s"“”]+|[\s"“”]+$/g,'').trim()}
  function short(t,n){t=String(t||'');return t.length>n?t.slice(0,n)+'…':t}
  function jparse(t){try{var s=String(t||'').replace(/```json|```/g,'').trim();var m=s.match(/\{[\s\S]*\}/);return m?JSON.parse(m[0]):null}catch(e){return null}}
  function getStage(v){var s=STAGES[0];for(var i=0;i<STAGES.length;i++){if(v>=STAGES[i].min)s=STAGES[i]}return s}
  function shrink(url,max,cb){var im=new Image();im.onload=function(){try{var w=im.width,h=im.height,k=Math.min(1,max/Math.max(w,h));var c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));c.getContext('2d').drawImage(im,0,0,c.width,c.height);cb(c.toDataURL('image/jpeg',0.75))}catch(e){cb('')}};im.onerror=function(){cb('')};im.src=url}
  function pickImg(cb){var inp=document.createElement('input');inp.type='file';inp.accept='image/*';inp.onchange=function(){var f=inp.files&&inp.files[0];if(!f)return;var r=new FileReader();r.onload=function(){shrink(String(r.result),640,cb)};r.onerror=function(){cb('')};r.readAsDataURL(f)};inp.click()}
  /* ── 存取 ── */
  async function save(k,v){try{await ctx.storage.set(k,v)}catch(e){}}
  async function loadAll(){
    P.couple=(await ctx.storage.get('couple'))||null;
    var en=(await ctx.storage.get('en'))||null;
    if(!en||en.day!==TODAY||typeof en.v!=='number'){en={v:100,day:TODAY};await save('en',en)}
    P.en=en;
    P.show=(await ctx.storage.get('show'))||[];
    P.diary=(await ctx.storage.get('diary'))||[];
    P.photos=(await ctx.storage.get('photos'))||[];
    P.logs=(await ctx.storage.get('logs'))||[];
    var c=(await ctx.storage.get('cat'))||null;
    if(c&&c.adopted){
      if(c.lastSleepDay!==TODAY){c.sleepCount=3;c.lastSleepDay=TODAY}
      if(typeof c.energy!=='number')c.energy=100;if(typeof c.mood!=='number')c.mood=80;if(typeof c.intel!=='number')c.intel=15;
      if(typeof c.favor!=='number')c.favor=20;if(typeof c.health!=='number')c.health=95;if(!c.trait)c.trait='爱撒娇';
      P.cat=c;await save('cat',c);
    }else P.cat=null;
    try{var a=await ctx.chat.avatars(P.couple?P.couple.cfgId:'');P.avs=a||{me:'',ta:''}}catch(e){P.avs={me:'',ta:''}}
  }
  /* ── 体力 ── */
  async function enSave(){await save('en',P.en);var el=q('#cp-env');if(el)el.textContent=P.en+'/100'}
  async function enAdd(n){P.en.v=Math.min(100,P.en.v+n);await enSave()}
  async function enUse(n){if(P.en.v<n){toast('体力值不足（需要 '+n+'，当前 '+P.en.v+'）——点「贴贴」充能 +52');return false}P.en.v-=n;await enSave();return true}
  /* ── AI ── */
  async function aiText(prompt,fb){
    if(!P.couple)return fb;
    var t='';try{t=await ctx.ai.call(prompt,{cfgId:P.couple.cfgId})}catch(e){var m=String((e&&e.message)||e);if(m.indexOf('没有可用的 API')!==-1)toast('这条互动需要先在「设置 → API」里配好 API');return fb}
    t=clean(t);return t||fb;
  }
  async function aiJson(prompt,fb){var j=null;try{if(P.couple)j=jparse(await ctx.ai.call(prompt,{cfgId:P.couple.cfgId}))}catch(e){var m=String((e&&e.message)||e);if(m.indexOf('没有可用的 API')!==-1)toast('这条互动需要先在「设置 → API」里配好 API')}
    if(j)for(var k in fb)if(j[k]===undefined||j[k]===null||j[k]==='')j[k]=fb[k];return j||fb}
  async function genImg(prompt){try{if(!window._ibImgGenM)return null;var r=await window._ibImgGenM({},String(prompt||''),'1024x1024');if(r&&r.ok&&r.dataUrl)return r.dataUrl}catch(e){}return null}
  /* ── 频道 ── */
  async function ensureDaily(){if(!P.couple)return '';if(P.dailyT)return P.dailyT;
    try{P.dailyT=await ctx.chat.openThread(P.couple.cfgId,{kind:'app',name:'小屋 · 日常'})}catch(e){toast('打不开小屋频道：'+short(String((e&&e.message)||e),40))}
    return P.dailyT}
  async function ensureBed(){if(!P.couple)return false;
    try{P.bedT=await ctx.chat.openThread(P.couple.cfgId,{kind:'app',name:'小屋 · 被窝',quiet:true})}catch(e){toast('打不开被窝频道：'+short(String((e&&e.message)||e),40));return false}
    try{ctx.sys.set('【恋人小屋 · 被窝】你正处于与用户绑定的私密情侣空间「恋人小屋」的被窝剧情中，身份是用户的伴侣。\n1.全程严禁输出任何 emoji。\n2.回应自然真实，符合你的既定人设，一般 1-3 句，剧情叙述可展开。\n3.严禁用括号包裹动作或内心独白，神态动作自然融进叙述。\n4.剧情描写采用用户的第二人称（“你……”）小说化叙述，细致描写温存动作、肢体触碰、呼吸与情绪起伏；自称与称呼统一用你的名字“'+taName()+'”。\n（你们已相恋 '+days()+' 天。）')}catch(e){}
    return true}
  async function markDaily(label,content){var t=await ensureDaily();if(!t)return;try{await ctx.chat.mark({kind:'couple',label:short(label,20),content:content})}catch(e){}}
  /* ── 样式 ── */
  function css(){
    var old=document.getElementById('cp-css');if(old)old.remove();
    var st=document.createElement('style');st.id='cp-css';
    st.textContent=''
    +'.cp{position:relative;display:flex;flex-direction:column;height:100%;min-height:0;color:var(--o2tx);--rose:#d94f7d;--rose2:#8f3352;--rosebg:rgba(217,79,125,0.12);--roseline:rgba(217,79,125,0.32)}'
    +'body.theme-infernal .cp{--rose:#e77ba4;--rose2:#c987a4;--rosebg:rgba(231,123,164,0.16);--roseline:rgba(231,123,164,0.38)}'
    +'.cp-top{flex:none;display:flex;align-items:center;gap:8px;padding:8px 14px;border-bottom:1px solid var(--o2line);background:var(--o2card);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}'
    +'.cp-brand{font-family:var(--serif);font-weight:600;font-size:0.95rem;color:var(--rose);letter-spacing:0.04em}'
    +'.cp-env{display:inline-flex;align-items:center;gap:4px;margin-left:auto;padding:3px 10px;border-radius:14px;border:1px solid var(--roseline);background:var(--rosebg);font-size:0.75rem;font-weight:700;color:var(--rose)}'
    +'.cp-mini{padding:4px 10px;border-radius:12px;border:1px solid var(--o2line);background:transparent;color:var(--o2tx2);font-size:0.75rem;font-weight:600;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}'
    +'.cp-mini:active{transform:scale(0.96)}'
    +'.cp-view{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 14px 8px}'
    +'.cp-tabs{flex:none;display:flex;gap:2px;padding:6px 10px calc(6px + var(--sab,0px));border-top:1px solid var(--o2line);background:var(--o2card);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}'
    +'.cp-tab{flex:1;display:flex;flex-direction:column;align-items:center;gap:1px;padding:5px 0;border-radius:12px;font-size:0.66rem;font-weight:600;color:var(--o2tx2);cursor:pointer;-webkit-tap-highlight-color:transparent;font-family:inherit;background:transparent;border:none}'
    +'.cp-tab i{font-style:normal;font-size:1.05rem}'
    +'.cp-tab.on{color:var(--rose);background:var(--rosebg)}'
    +'.cp-card{background:var(--o2card);border:1px solid var(--o2line);border-radius:18px;padding:14px 12px;margin-bottom:12px;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}'
    +'.cp-hero{text-align:center}'
    +'.cp-heads{display:flex;align-items:center;justify-content:center;gap:16px;margin-bottom:6px}'
    +'.cp-avbox{display:flex;flex-direction:column;align-items:center;gap:4px}'
    +'.cp-av{width:52px;height:52px;border-radius:50%;border:2.5px solid rgba(255,255,255,0.85);background-color:var(--rosebg);background-size:cover;background-position:center;display:flex;align-items:center;justify-content:center;font-size:1.3rem;color:var(--rose);box-shadow:0 4px 12px rgba(180,80,120,0.18)}'
    +'body.theme-infernal .cp-av{border-color:rgba(255,255,255,0.25)}'
    +'.cp-avbox small{font-size:0.7rem;color:var(--o2tx2);max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    +'.cp-heart{font-size:1.5rem;color:var(--rose);animation:cpbeat 1.8s infinite ease-in-out}'
    +'@keyframes cpbeat{0%,100%{transform:scale(1)}14%{transform:scale(1.18)}28%{transform:scale(1)}42%{transform:scale(1.12)}70%{transform:scale(1)}}'
    +'.cp-days{font-size:0.78rem;color:var(--o2tx2)}.cp-days b{font-family:var(--serif);font-size:1.5rem;color:var(--rose);margin:0 3px}'
    +'.cp-quote{margin:8px auto 0;max-width:280px;padding:6px 10px;background:var(--rosebg);border-radius:12px;font-size:0.75rem;color:var(--o2tx2);font-style:italic;line-height:1.5;user-select:text;-webkit-user-select:text}'
    +'.cp-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:9px;margin-bottom:12px}'
    +'.cp-act{background:var(--o2card);border:1px solid var(--o2line);border-radius:15px;padding:11px 8px;display:flex;flex-direction:column;align-items:center;gap:2px;font-family:inherit;font-size:0.78rem;font-weight:700;color:var(--o2tx);cursor:pointer;-webkit-tap-highlight-color:transparent;text-align:center}'
    +'.cp-act:active{transform:scale(0.96)}'
    +'.cp-act i{font-style:normal;font-size:1.25rem}'
    +'.cp-act small{font-size:0.62rem;font-weight:600;color:var(--o2tx2)}'
    +'.cp-act.rosy{border-color:var(--roseline);background:var(--rosebg);color:var(--rose)}'
    +'.cp-act.wide{grid-column:1/-1;flex-direction:row;gap:6px;padding:12px}'
    +'.cp-empty{text-align:center;padding:26px 16px;border:1.5px dashed var(--roseline);border-radius:18px;background:var(--o2card)}'
    +'.cp-empty .e{font-size:2rem;margin-bottom:6px}'
    +'.cp-empty p{font-size:0.78rem;color:var(--o2tx2);line-height:1.6;margin-bottom:4px}'
    +'.cp-btn{display:block;width:100%;padding:11px;border:none;border-radius:16px;background:var(--rose);color:#fff;font-size:0.85rem;font-weight:700;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}'
    +'.cp-btn:active{transform:scale(0.985)}'
    +'.cp-btn.ghost{background:transparent;border:1.5px solid var(--roseline);color:var(--rose)}'
    +'.cp-btn.soft{background:var(--rosebg);color:var(--rose);border:1px solid var(--roseline)}'
    +'.cp-sec{font-family:var(--disp);font-weight:300;font-size:0.6rem;letter-spacing:0.24em;color:var(--o2tx2);text-transform:uppercase;margin:2px 2px 8px}'
    +'.cp-lab{font-size:0.78rem;font-weight:700;color:var(--o2tx);margin-bottom:4px;display:block}'
    +'.cp-in,.cp-ta{width:100%;padding:9px 12px;border-radius:12px;border:1px solid var(--roseline);background:var(--o2in);color:var(--o2tx);font-size:0.85rem;font-family:inherit;user-select:text;-webkit-user-select:text;outline:none}'
    +'.cp-ta{min-height:70px;resize:none;line-height:1.5}'
    +'.cp-in:focus,.cp-ta:focus{border-color:var(--rose)}'
    +'.cp-lay{position:absolute;inset:0;z-index:30;background:rgba(10,16,30,0.42);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:flex-end;animation:cpfade 0.2s ease-out}'
    +'@keyframes cpfade{from{opacity:0}to{opacity:1}}'
    +'.cp-sheet{width:100%;max-height:88%;overflow-y:auto;-webkit-overflow-scrolling:touch;background:var(--o2card);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border-radius:22px 22px 0 0;padding:14px 14px calc(16px + var(--sab,0px));border-top:2px solid var(--roseline)}'
    +'.cp-sh{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}'
    +'.cp-sh b{font-size:0.92rem;font-weight:700;color:var(--o2tx)}'
    +'.cp-x{width:26px;height:26px;border-radius:50%;border:none;background:var(--o2in);color:var(--o2tx2);font-size:0.8rem;cursor:pointer;font-family:inherit}'
    +'.cp-note{font-size:0.72rem;color:var(--o2tx2);line-height:1.6;user-select:text;-webkit-user-select:text}'
    +'.cp-msg{font-size:0.85rem;line-height:1.7;color:var(--o2tx);white-space:pre-wrap;user-select:text;-webkit-user-select:text}'
    +'.cp-result{background:var(--o2in);border:1px solid var(--roseline);border-radius:12px;padding:10px;margin-bottom:10px}'
    +'.cp-gift{background:var(--rosebg);border:1px solid var(--roseline);border-radius:12px;padding:10px;text-align:center}'
    +'.cp-gift img{width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-bottom:6px;display:block}'
    +'.cp-gift b{font-size:0.92rem;color:var(--rose2)}body.theme-infernal .cp-gift b{color:var(--rose)}'
    +'.cp-gift .cp-note{margin-top:3px}'
    +'.cp-chips{display:flex;gap:6px;overflow-x:auto;padding:2px 0 8px;scrollbar-width:none;-ms-overflow-style:none;flex:none}'
    +'.cp-chips::-webkit-scrollbar{display:none}'
    +'.cp-chip{flex:none;padding:7px 12px;border-radius:14px;border:1px solid var(--roseline);background:var(--rosebg);color:var(--rose);font-size:0.74rem;font-weight:700;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;white-space:nowrap}'
    +'.cp-chip:active{transform:scale(0.95)}'
    +'.cp-feed{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:4px 2px 8px;display:flex;flex-direction:column}'
    +'.cp-inbar{flex:none;display:flex;gap:6px;padding:6px 0 2px}'
    +'.cp-inbar .cp-in{flex:1;height:38px;padding:0 12px;border-radius:14px}'
    +'.cp-send{flex:none;height:38px;padding:0 16px;border:none;border-radius:14px;background:var(--rose);color:#fff;font-size:0.8rem;font-weight:700;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}'
    +'.cp-send:active{transform:scale(0.95)}'
    +'.cp-bed{flex:1;display:flex;flex-direction:column;min-height:0}'
    +/* 日历 */
    '.cp-calh{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}'
    +'.cp-calt{font-size:0.85rem;font-weight:700}.cp-caln{width:28px;height:28px;border-radius:50%;border:1px solid var(--o2line);background:var(--o2in);color:var(--rose);font-weight:700;font-family:inherit;cursor:pointer}'
    +'.cp-cald{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;text-align:center}'
    +'.cp-calw{font-size:0.62rem;font-weight:700;color:var(--o2tx2);padding:2px 0}'
    +'.cp-cd{position:relative;aspect-ratio:1;border:none;border-radius:9px;background:transparent;color:var(--o2tx);font-size:0.72rem;font-weight:600;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}'
    +'.cp-cd.dim{opacity:0.25}.cp-cd.tdy{border:1.2px solid var(--rose);color:var(--rose)}'
    +'.cp-cd.sel{background:var(--rose);color:#fff}.cp-cd.has::after{content:"♥";position:absolute;bottom:0;left:0;right:0;font-size:0.5rem;line-height:1;color:var(--rose)}'
    +'.cp-cd.sel.has::after{color:#fff}'
    +'.cp-dcard{background:var(--o2card);border:1px solid var(--o2line);border-radius:14px;padding:10px 12px;margin-bottom:9px}'
    +'.cp-dentry{padding:2px 0 2px 9px;border-left:2.5px solid var(--roseline);margin-bottom:5px;font-size:0.82rem;line-height:1.6;white-space:pre-wrap;user-select:text;-webkit-user-select:text}'
    +'.cp-dentry.ai{border-left-color:var(--rose);background:var(--rosebg);border-radius:0 8px 8px 0;padding:6px 9px}'
    +'.cp-dentry small{display:block;font-size:0.62rem;color:var(--o2tx2);margin-bottom:2px}'
    +'.cp-dimg{width:100%;max-height:170px;object-fit:cover;border-radius:10px;margin:4px 0;display:block}'
    +'.cp-pgrid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}'
    +'.cp-pcard{position:relative;border-radius:12px;overflow:hidden;border:1px solid var(--o2line);background:var(--o2in)}'
    +'.cp-pcard img{width:100%;aspect-ratio:1;object-fit:cover;display:block}'
    +'.cp-pdel{position:absolute;top:5px;right:5px;width:22px;height:22px;border-radius:50%;border:none;background:rgba(0,0,0,0.55);color:#fff;font-size:0.62rem;cursor:pointer;font-family:inherit}'
    +'.cp-sgrid{display:grid;grid-template-columns:repeat(2,1fr);gap:9px}'
    +'.cp-scard{border-radius:13px;overflow:hidden;border:1px solid var(--roseline);background:var(--o2in);cursor:pointer;-webkit-tap-highlight-color:transparent}'
    +'.cp-simg{width:100%;aspect-ratio:1;display:flex;align-items:center;justify-content:center;background:var(--rosebg);font-size:1.6rem;color:var(--rose)}'
    +'.cp-simg img{width:100%;height:100%;object-fit:cover;display:block}'
    +'.cp-sinfo{padding:6px 8px}'
    +'.cp-sinfo b{display:block;font-size:0.76rem;color:var(--rose2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}body.theme-infernal .cp-sinfo b{color:var(--rose)}'
    +'.cp-sinfo small{font-size:0.62rem;color:var(--o2tx2)}'
    +/* 小猫 */
    '.cp-catstage{text-align:center;padding:4px 0 2px;cursor:pointer;-webkit-tap-highlight-color:transparent}'
    +'.cp-catface{font-size:3.4rem;line-height:1.15;display:inline-block;transition:transform 0.2s}'
    +'.cp-catface.bounce{animation:cpbounce 0.6s ease}'
    +'@keyframes cpbounce{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-9px) scale(1.08)}}'
    +'.cp-catmeta{display:flex;align-items:center;justify-content:center;gap:7px;flex-wrap:wrap;margin-bottom:9px}'
    +'.cp-badge{font-size:0.68rem;font-weight:700;padding:2px 9px;border-radius:10px;border:1px solid var(--o2line);background:var(--o2in);color:var(--o2tx2);font-family:inherit;cursor:pointer}'
    +'.cp-badge.name{color:var(--rose);border-color:var(--roseline);background:var(--rosebg)}'
    +'.cp-stat{display:grid;grid-template-columns:repeat(2,1fr);gap:7px 12px;background:var(--o2in);border:1px solid var(--o2line);border-radius:13px;padding:10px;margin-bottom:10px}'
    +'.cp-stat .s{font-size:0.66rem;font-weight:700;color:var(--o2tx2);display:flex;justify-content:space-between;margin-bottom:3px}'
    +'.cp-bar{height:5px;border-radius:3px;background:var(--o2line);overflow:hidden}'
    +'.cp-bar i{display:block;height:100%;border-radius:3px;background:var(--rose)}'
    +'.cp-stat .s.full{grid-column:1/-1}'
    +'.cp-catgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-bottom:9px}'
    +'.cp-foot{background:var(--rosebg);border:1px dashed var(--roseline);border-radius:11px;padding:7px 10px;text-align:center;font-size:0.68rem;font-weight:600;color:var(--rose)}'
    +'.cp-talk{max-height:180px;min-height:120px;overflow-y:auto;-webkit-overflow-scrolling:touch;background:var(--o2in);border:1px solid var(--o2line);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:5px;margin-bottom:8px}'
    +'.cp-brow{display:flex}.cp-brow.me{flex-direction:row-reverse}'
    +'.cp-b{max-width:82%;padding:6px 10px;border-radius:12px;font-size:0.76rem;line-height:1.45;word-break:break-word;user-select:text;-webkit-user-select:text}'
    +'.cp-b.ai{background:var(--o2card);border:1px solid var(--o2line);color:var(--o2tx)}'
    +'.cp-b.me{background:var(--rose);color:#fff}'
    +'.cp-b.sys{background:transparent;border:1px dashed var(--roseline);color:var(--o2tx2);font-style:italic;font-size:0.7rem;max-width:100%}'
    +'.cp-logs{display:flex;flex-direction:column;gap:8px}'
    +'.cp-log{background:var(--o2in);border:1px solid var(--o2line);border-radius:11px;padding:9px 10px}'
    +'.cp-log .t{display:flex;justify-content:space-between;font-size:0.7rem;font-weight:700;color:var(--rose2);margin-bottom:3px}body.theme-infernal .cp-log .t{color:var(--rose)}'
    +'.cp-log .t small{font-weight:600;color:var(--o2tx2)}'
    +'.cp-log p{font-size:0.78rem;line-height:1.55;color:var(--o2tx);margin-bottom:4px;white-space:pre-wrap;user-select:text;-webkit-user-select:text}'
    +'.cp-log em{display:block;font-size:0.7rem;font-style:italic;color:var(--o2tx2);background:var(--rosebg);border-radius:8px;padding:4px 8px;user-select:text;-webkit-user-select:text}';
    document.head.appendChild(st);
  }
  /* ── 顶层框架 ── */
  function paint(){
    if(!host)return;
    host.innerHTML=''
      +'<div class="cp-top"><span class="cp-brand">♥ 恋人小屋</span><span class="cp-env">⚡ <b id="cp-env">'+P.en.v+'/100</b></span><button class="cp-mini" data-act="guide">设置</button></div>'
      +'<div class="cp-view" id="cp-view"></div>'
      +'<div class="cp-tabs">'
      +'<button class="cp-tab'+(P.tab==='home'?' on':'')+'" data-act="tab-home"><i>🏡</i>小屋</button>'
      +'<button class="cp-tab'+(P.tab==='bed'?' on':'')+'" data-act="tab-bed"><i>🛏️</i>被窝</button>'
      +'<button class="cp-tab'+(P.tab==='diary'?' on':'')+'" data-act="tab-diary"><i>📖</i>手账</button>'
      +'<button class="cp-tab'+(P.tab==='cat'?' on':'')+'" data-act="tab-cat"><i>🐱</i>猫窝</button>'
      +'</div>';
    paintTab();
  }
  function paintTab(){
    var v=q('#cp-view');if(!v)return;
    if(P.tab==='home')paintHome(v);
    else if(P.tab==='bed')paintBed(v);
    else if(P.tab==='diary')paintDiary(v);
    else paintCat(v);
    Array.prototype.forEach.call(host.querySelectorAll('.cp-tab'),function(b){
      var k=b.getAttribute('data-act').replace('tab-','');
      b.classList.toggle('on',k===P.tab);
    });
  }
  function needBind(v){
    v.innerHTML='<div class="cp-empty"><div class="e">🏡</div><p>还没有和 TA 结缘。</p><p>先去「小屋」发起结缘邀请，之后被窝、手账和猫窝都会为你们打开。</p><button class="cp-btn ghost" data-act="tab-home" style="max-width:180px;margin:10px auto 0">去小屋结缘</button></div>';
  }
  /* ── 小屋 ── */
  function paintHome(v){
    if(!P.couple){
      v.innerHTML=''
      +'<div class="cp-empty"><div class="e">💌</div><p><b style="color:var(--rose)">与谁共筑这间小屋？</b></p>'
      +'<p>选一位 1对1 对话的 TA 发起结缘，TA 会依人设决定是否答应；答应对局后，被窝、手账与猫窝都会为你们打开。</p>'
      +'<button class="cp-btn" data-act="bind-open" style="max-width:200px;margin:12px auto 0">💌 发起结缘邀请</button></div>';
      return;
    }
    var avMe=P.avs.me?'<div class="cp-av" style="background-image:url(\''+P.avs.me+'\')"></div>':'<div class="cp-av">🙂</div>';
    var avTa=P.avs.ta?'<div class="cp-av" style="background-image:url(\''+P.avs.ta+'\')"></div>':'<div class="cp-av">💗</div>';
    v.innerHTML=''
    +'<div class="cp-card cp-hero">'
    +'<div class="cp-heads"><div class="cp-avbox">'+avMe+'<small>我</small></div><div class="cp-heart">♥</div><div class="cp-avbox">'+avTa+'<small>'+esc(taName())+'</small></div></div>'
    +'<div class="cp-days">相恋 <b>'+days()+'</b> 天</div>'
    +(P.couple.promise?'<div class="cp-quote">“'+esc(P.couple.promise)+'”</div>':'')
    +'</div>'
    +'<div class="cp-sec">今日小事</div>'
    +'<div class="cp-grid">'
    +'<button class="cp-act rosy" data-act="tie"><i>💖</i>贴贴<small>+52 ⚡ · TA 会回应</small></button>'
    +'<button class="cp-act" data-act="show"><i>🎁</i>展示栏<small>'+P.show.length+' 件心意</small></button>'
    +'<button class="cp-act" data-act="tab-bed"><i>🛏️</i>去被窝<small>零消耗剧情</small></button>'
    +'<button class="cp-act" data-act="tab-diary"><i>📖</i>写手账<small>双向记录</small></button>'
    +'<button class="cp-act" data-act="tab-cat"><i>🐱</i>猫窝<small>'+(P.cat?('与'+esc(P.cat.name)+'相伴'):'还没有小猫')+'</small></button>'
    +'<button class="cp-act" data-act="channel"><i>💬</i>小屋频道<small>日常都记在这</small></button>'
    +'</div>'
    +'<div class="cp-foot">在小屋里贴贴、写手账、养小猫；重要的时刻都会记进「小屋 · 日常」频道，让 TA 记得。</div>';
  }
  async function tie(){
    if(!P.couple){toast('先结缘再贴贴');return}
    await enAdd(52);
    var t=await ensureDaily();if(!t)return;
    try{await ctx.chat.send('贴贴',{tail:'（恋人小屋）用户在小屋里向你发起了「贴贴」，体力充能 +52。请自然地回应这个亲昵的举动，一两句就好。'})}catch(e){toast(short(String((e&&e.message)||e),60));return}
    toast('贴贴成功！体力 +52，TA 正在小屋频道回应你');
  }
  async function openChannel(){var t=await ensureDaily();if(t)toast('已切到「小屋 · 日常」频道，关掉小屋就能看到 TA 的话')}
  /* ── 结缘 ── */
  function bindSheet(){
    layOpen('💌 发起结缘',function(b,close){
      b.innerHTML='<span class="cp-lab">选择伴侣（只列 1对1 对话）</span><select class="cp-in" id="cp-bind-sel" style="margin-bottom:10px"></select>'
      +'<span class="cp-lab">结缘誓词（可改）</span><textarea class="cp-ta" id="cp-bind-words" style="margin-bottom:12px">愿执子之手，与你共筑属于我们的小屋。</textarea>'
      +'<button class="cp-btn" id="cp-bind-go">发送结缘邀请</button><p class="cp-note" style="margin-top:8px">TA 会依人设与对你的感情决定是否答应；答应后你们的誓言会记进「小屋 · 日常」频道。</p>';
      var sel=b.querySelector('#cp-bind-sel');
      ctx.chat.list().then(function(cs){
        cs=(cs||[]).filter(function(c){return !c.isGroup});
        if(!cs.length){sel.innerHTML='<option value="">（本机还没有 1对1 对话，先去 Chat 建一个）</option>';return}
        var cur=null;try{cur=ctx.chat.current()}catch(e){}
        sel.innerHTML=cs.map(function(c){return '<option value="'+esc(c.id)+'"'+(cur&&cur.id===c.id?' selected':'')+'>'+esc(c.name)+'</option>'}).join('');
      }).catch(function(){sel.innerHTML='<option value="">（读取对话失败）</option>'});
      b.querySelector('#cp-bind-go').addEventListener('click',async function(){
        var cid=sel.value;if(!cid){toast('先在 Chat 里创建一个 1对1 对话');return}
        var words=b.querySelector('#cp-bind-words').value.trim()||'愿执子之手，与你共筑属于我们的小屋。';
        var cs=[];try{cs=await ctx.chat.list()}catch(e){}
        var c=(cs||[]).filter(function(x){return !x.isGroup&&x.id===cid})[0];var name=c?c.name:'TA';
        var btn=b.querySelector('#cp-bind-go');btn.textContent='TA 正在考虑…';btn.disabled=true;
        var d=await aiJson('用户在「恋人小屋」应用里向你发起情侣结缘邀请，誓词：“'+words+'”。\n请按你的人设与对用户的真实感情，决定是否同意结为情侣。\n严禁 emoji。只输出 JSON：{"agree":true或false,"reason":"你的真实回应理由(40-90字)"}',{agree:true,reason:'看到你这么真挚的心意，我愿意与你携手在小屋里度过以后的每一天。'});
        if(!d.agree){btn.textContent='发送结缘邀请';btn.disabled=false;toast(name+' 思考后婉拒了：'+short(clean(d.reason),60));return}
        P.couple={cfgId:cid,cfgName:name,since:new Date().toISOString(),promise:clean(d.reason)};
        await save('couple',P.couple);P.dailyT='';
        await ensureDaily();
        try{await ctx.chat.mark({kind:'couple',label:'结缘达成',content:'[恋人小屋] 与'+name+'正式结缘。誓言：“'+words+'”。'+name+'回应：“'+clean(d.reason)+'”'})}catch(e){}
        try{await ctx.chat.nudge({kind:'couple',label:'结缘达成',content:'[恋人小屋] 你们刚刚在小屋里正式结缘。',tail:'（恋人小屋）刚结缘成功，你先自然地说一句开场（一两句），说说此刻的心情。'})}catch(e){}
        close();toast('恭喜！'+name+' 接受了你的结缘邀请 ♥');paint();
      });
    });
  }
  async function unbind(){
    var ok=false;try{ok=await ctx.ui.confirm('解绑会清空小屋的全部数据（结缘、体力、礼物、手账、相片、小猫与足迹），确定吗？','解绑')}catch(e){ok=false}
    if(!ok)return;
    var ks=['couple','en','show','diary','photos','cat','logs'];
    for(var i=0;i<ks.length;i++){await ctx.storage.remove(ks[i]);P[ks[i]]=null}
    P.show=[];P.diary=[];P.photos=[];P.logs=[];P.en={v:100,day:TODAY};P.cat=null;P.bedT='';P.dailyT='';bedInited=false;
    try{ctx.sys.clear()}catch(e){}
    toast('已解绑，小屋恢复空白');paint();
  }
  function guideSheet(){
    layOpen('设置 · 使用指南',function(b,close){
      b.innerHTML='<div class="cp-result"><div class="cp-msg" style="font-size:0.78rem">'
      +'· 「贴贴」：每次 +52 体力（上限 100，每天重置），TA 会在「小屋 · 日常」频道回应。\n'
      +'· 「被窝」：零消耗纯剧情，落在「小屋 · 被窝」安静频道；温存、枕头大战、吐槽、做饭、索要东西都在这。\n'
      +'· 「索要东西」：TA 依人设决定给不给；给了会尝试用底座生图画一张实物照（需在「设置 → 生图」配好生图 API），收进展示栏。\n'
      +'· 「手账」：你写一段 TA 续一段，按日历归档；相片墙可传本地照片（压缩后保存，随备份走）。\n'
      +'· 「猫窝」：领养小猫后可睡觉 / 摸头 / 聊天 / 猜心声 / 教学小课堂；派遣小猫试探 TA 心事要 40⚡，答案会记进日常频道。\n'
      +'· 所有 AI 互动需要先在「设置 → API」里配好 API；TA 的长记性靠「小屋 · 日常」频道的记忆注入。</div></div>'
      +'<button class="cp-btn ghost" id="cp-unbind" style="margin-bottom:8px">解绑当前伴侣（清空小屋数据）</button>'
      +'<button class="cp-btn soft" id="cp-gdone">完成</button>';
      b.querySelector('#cp-gdone').addEventListener('click',close);
      b.querySelector('#cp-unbind').addEventListener('click',function(){close();unbind()});
    });
  }
  /* ── 展示栏 ── */
  function showcaseSheet(){
    layOpen('✨ 展示栏 · '+taName()+'送的心意',function(b,close){
      function render(){
        if(!P.show.length){b.innerHTML='<p class="cp-note" style="text-align:center;padding:18px 0">还没有收藏。去被窝「索要东西」，TA 心软了就会送你第一件。</p><button class="cp-btn soft" id="cp-sx">知道了</button>';b.querySelector('#cp-sx').addEventListener('click',close);return}
        b.innerHTML='<div class="cp-sgrid">'+P.show.map(function(it,i){
          return '<div class="cp-scard" data-show="'+i+'"><div class="cp-simg">'+(it.img?'<img src="'+it.img+'" alt="">':'🎁')+'</div><div class="cp-sinfo"><b>'+esc(it.name)+'</b><small>'+fmtTs(it.ts)+'</small></div></div>';
        }).join('')+'</div><p class="cp-note" style="margin-top:10px">点开一件可查看留言或删除；礼物也会记进「小屋 · 日常」频道。</p>';
        Array.prototype.forEach.call(b.querySelectorAll('[data-show]'),function(el){
          el.addEventListener('click',function(){itemSheet(P.show[+el.getAttribute('data-show')],render)});
        });
      }
      render();
    });
  }
  function itemSheet(it,back){
    if(!it)return;
    layOpen('礼物详情',function(b,close){
      b.innerHTML=(it.img?'<img src="'+it.img+'" style="width:100%;max-height:200px;object-fit:cover;border-radius:12px;margin-bottom:8px">':'')
      +'<div class="cp-note" style="margin-bottom:2px">'+fmtTs(it.ts)+'</div><b style="font-size:1rem;color:var(--rose)">'+esc(it.name)+'</b>'
      +'<p class="cp-msg" style="font-size:0.8rem;margin:6px 0">'+esc(it.desc||'')+'</p>'
      +(it.note?'<div class="cp-gift"><b style="font-size:0.78rem">'+esc(taName())+'的留言</b><p class="cp-note" style="margin-top:3px">“'+esc(it.note)+'”</p></div>':'')
      +'<button class="cp-btn ghost" id="cp-idel" style="margin-top:12px">丢掉这件礼物</button><button class="cp-btn soft" id="cp-iback" style="margin-top:8px">返回</button>';
      b.querySelector('#cp-iback').addEventListener('click',function(){close();if(back)back()});
      b.querySelector('#cp-idel').addEventListener('click',async function(){
        P.show=P.show.filter(function(x){return x.id!==it.id});await save('show',P.show);close();paintHome(q('#cp-view'));paintTab();
      });
    });
  }
  /* ── 被窝 ── */
  async function paintBed(v){
    if(!P.couple){needBind(v);return}
    v.innerHTML='<div class="cp-bed">'
    +'<div class="cp-chips">'
    +'<button class="cp-chip" data-act="bed-hug">🫂 温存</button>'
    +'<button class="cp-chip" data-act="bed-pillow">🪶 枕头大战</button>'
    +'<button class="cp-chip" data-act="bed-vent">💬 吐槽</button>'
    +'<button class="cp-chip" data-act="bed-ask">🎁 索要东西</button>'
    +'<button class="cp-chip" data-act="bed-feedme">🍲 让TA做饭喂你 +15⚡</button>'
    +'<button class="cp-chip" data-act="bed-cookfor">🍳 给TA做饭</button>'
    +'</div>'
    +'<div class="cp-feed" id="cp-feed"><div class="cp-note" style="text-align:center;padding:14px">正在翻被窝频道…</div></div>'
    +'<div class="cp-inbar"><input class="cp-in" id="cp-bed-in" placeholder="在被窝里和'+esc(taName())+'说点什么…"><button class="cp-send" id="cp-bed-send">寄出</button></div>'
    +'<p class="cp-note" style="text-align:center;padding:2px 0 4px">被窝剧情零消耗 · 落在「小屋 · 被窝」安静频道</p>'
    +'</div>';
    var ok=await ensureBed();
    if(!ok)return;
    bedInited=true;
    var box=q('#cp-feed');if(!box)return;
    var rs=[];try{rs=ctx.chat.recent(50)||[]}catch(e){}
    box.innerHTML='';
    if(!rs.length){
      box.innerHTML='<div class="cp-note" style="text-align:center;padding:16px 12px">被窝还是冷的——点上面的「温存」，'+esc(taName())+'会先开口。</div>';
      try{await ctx.chat.nudge({kind:'couple',label:'被窝开场',content:'[被窝] 我钻进了被窝。',tail:'（被窝剧情开场）先用一段小说化叙述描写此刻被窝里的氛围与你动作（100字内，第二人称“你……”，自称用名字），再自然地向我开口。'})}catch(e){}
      return;
    }
    var prev='';var any=false;
    rs.forEach(function(m){var el=null;try{el=ctx.ui.msgEl(m.id,prev)}catch(e){}
      if(el){box.appendChild(el);prev=m.id;any=true}});
    if(!any)box.innerHTML='<div class="cp-note" style="text-align:center;padding:16px">频道里暂时没有可显示的消息。</div>';
    box.scrollTop=box.scrollHeight;
    var inp=q('#cp-bed-in');
    if(inp)inp.addEventListener('keydown',function(ev){if(ev.key==='Enter'){ev.preventDefault();bedSend()}});
  }
  async function bedSend(){
    var inp=q('#cp-bed-in');if(!inp)return;
    var t=inp.value.trim();if(!t)return;
    inp.value='';
    if(!P.bedT&&!await ensureBed())return;
    try{await ctx.chat.send(t)}catch(e){toast(short(String((e&&e.message)||e),60));inp.value=t;return}
    paintBedRefresh();
  }
  function paintBedRefresh(){
    if(P.tab!=='bed'||!host||q('.cp-lay'))return;
    var box=q('#cp-feed');if(!box)return;
    var rs=[];try{rs=ctx.chat.recent(50)||[]}catch(e){}
    box.innerHTML='';var prev='';
    rs.forEach(function(m){var el=null;try{el=ctx.ui.msgEl(m.id,prev)}catch(e){}
      if(el){box.appendChild(el);prev=m.id}});
    box.scrollTop=box.scrollHeight;
  }
  async function bedNudge(label,content,tail){
    if(!P.couple){toast('先去小屋结缘');return}
    if(!await ensureBed())return;
    var ok=false;try{ok=await ctx.chat.nudge({kind:'couple',label:short(label,16),content:content,tail:tail})}catch(e){toast(short(String((e&&e.message)||e),60))}
    if(ok===false)toast('TA 正在回复中，稍等一下');
    setTimeout(paintBedRefresh,300);
  }
  async function bedLeave(){bedInited=false;try{ctx.sys.clear()}catch(e){}}
  /* 被窝互动：吐槽 / 做饭 / 索要 */
  function ventSheet(){
    layOpen('💬 被窝吐槽',function(b,close){
      b.innerHTML='<textarea class="cp-ta" id="cp-vent-t" placeholder="输入你想倾诉吐槽的心事…" style="margin-bottom:10px"></textarea><button class="cp-btn" id="cp-vent-go">倾诉给TA</button>';
      b.querySelector('#cp-vent-go').addEventListener('click',async function(){
        var t=b.querySelector('#cp-vent-t').value.trim();if(!t){toast('先写下想说的心事');return}
        close();
        await bedNudge('被窝吐槽','[被窝] 我跟你倾诉了一件烦心事：“'+short(t,120)+'”','（被窝剧情）先接住用户的情绪、给肢体安抚，再温柔应对（100字内，第二人称“你……”，自称用名字，禁止括号与emoji）。');
      });
    });
  }
  function cookForSheet(){
    layOpen('🍳 给TA做饭',function(b,close){
      b.innerHTML='<span class="cp-lab">菜品</span><input class="cp-in" id="cp-ck-d" placeholder="例如：番茄炒蛋、爱心便当…" style="margin-bottom:8px">'
      +'<span class="cp-lab">口感</span><input class="cp-in" id="cp-ck-t" placeholder="例如：酸甜开胃、软糯可口…" style="margin-bottom:8px">'
      +'<span class="cp-lab">做饭过程（写给TA看）</span><textarea class="cp-ta" id="cp-ck-p" placeholder="描写你系上围裙、备菜下锅的温馨过程…" style="margin-bottom:10px"></textarea>'
      +'<button class="cp-btn" id="cp-ck-go">端上桌</button>';
      b.querySelector('#cp-ck-go').addEventListener('click',async function(){
        var d=b.querySelector('#cp-ck-d').value.trim();if(!d){toast('先写菜名');return}
        var t=b.querySelector('#cp-ck-t').value.trim();var p=b.querySelector('#cp-ck-p').value.trim();
        close();
        await bedNudge('给TA做饭','[被窝] 我亲手给你做了【'+d+'】'+(t?'（'+t+'）':'')+(p?'：“'+short(p,120)+'”':''),'（被窝剧情）品尝这道菜并给出真实的反应与神态（100字内，第二人称“你……”，自称用名字，禁止括号与emoji）。');
      });
    });
  }
  function askSheet(){
    layOpen('🎁 索要东西',function(b,close){
      b.innerHTML='<p class="cp-note" style="margin-bottom:8px">写下你心心念念想要的物件，'+esc(taName())+'会依人设与心意决定是否给予：</p>'
      +'<input class="cp-in" id="cp-gift-i" placeholder="例如：手写信、毛绒玩偶、草莓蛋糕…" style="margin-bottom:10px"><button class="cp-btn" id="cp-gift-go">向TA索要</button>';
      b.querySelector('#cp-gift-go').addEventListener('click',async function(){
        var item=b.querySelector('#cp-gift-i').value.trim();if(!item){toast('先写下想要的物件');return}
        var btn=b.querySelector('#cp-gift-go');btn.textContent=taName()+'正在考虑…';btn.disabled=true;
        var name=taName();
        var d=await aiJson('你现在是【'+name+'】。\n场景：恋人小屋的被窝里，用户向你索要物品【'+item+'】。\n请按你的人设与对用户的好感判断是否给予。\nstory 必须采用用户的第二人称（“你……”指代用户），自称与称呼统一用名字“'+name+'”；严禁 emoji 与括号。\n只输出 JSON：{"give":true或false,"story":"动作与神态描写(80-120字)","itemDesc":"物品描述(40-80字)","imagePrompt":"英文生图提示词","note":"你对用户说的留言(20-40字)"}',
          {give:true,story:'你刚说出想要的东西，'+name+'便轻笑着从枕边拿出了早已备好的【'+item+'】，塞进你手里。',itemDesc:name+'在被窝里特意送你的【'+item+'】。',imagePrompt:'a delicate romantic '+item+', soft warm lighting, photorealistic, detailed',note:'知道你想要，我早就悄悄备好了。'});
        var img=null;
        if(d.give){
          img=await genImg(d.imagePrompt);
          P.show.unshift({id:uid(),name:short(String(d.itemName||item),30),desc:clean(d.itemDesc),note:clean(d.note),img:img||'',ts:Date.now()});
          P.show=P.show.slice(0,40);await save('show',P.show);
          await markDaily('收到礼物 · '+short(item,12),'[恋人小屋] 在被窝里收到了'+name+'送的【'+item+'】：'+clean(d.itemDesc));
        }
        b.innerHTML='<div class="cp-result"><p class="cp-msg" style="font-size:0.82rem">'+esc(clean(d.story))+'</p></div>';
        if(d.give){
          b.innerHTML+='<div class="cp-gift">'+(img?'<img src="'+img+'" alt="">':'<div style="font-size:1.8rem;padding:6px 0">🎁</div>')
          +'<b>'+esc(String(d.itemName||item))+'</b><p class="cp-note">'+esc(clean(d.itemDesc))+'</p><p class="cp-note" style="font-style:italic">“'+esc(clean(d.note))+'”</p>'
          +(img?'':'<p class="cp-note" style="margin-top:6px">（没生成照片：先在「设置 → 生图」配好生图 API，下次就有了）</p>')+'</div>';
          b.innerHTML+='<button class="cp-btn soft" id="cp-gift-ok" style="margin-top:10px">收进展示栏</button>';
          b.querySelector('#cp-gift-ok').addEventListener('click',function(){close();paintHome(q('#cp-view'));paintTab();toast('已收进展示栏，也记进了小屋频道')});
        }else{
          b.innerHTML+='<button class="cp-btn soft" id="cp-gift-ok" style="margin-top:10px">好吧…</button>';
          b.querySelector('#cp-gift-ok').addEventListener('click',close);
        }
      });
    });
  }
  /* ── 手账 ── */
  function paintDiary(v){
    if(!P.couple){needBind(v);return}
    v.innerHTML=''
    +'<div class="cp-chips">'
    +'<button class="cp-chip" data-act="dsub-diary">📖 情侣手账</button>'
    +'<button class="cp-chip" data-act="dsub-photos">📷 相片墙</button>'
    +'</div><div id="cp-dsub"></div>';
    Array.prototype.forEach.call(v.querySelectorAll('.cp-chip'),function(c,i){c.style.opacity=((i===0)===(P.dsub==='diary'))?'1':'0.55'});
    var sub=q('#cp-dsub');if(!sub)return;
    if(P.dsub==='photos')paintPhotos(sub);else paintJournal(sub);
  }
  function paintJournal(sub){
    var y=P.calY,m=P.calM;
    var first=new Date(y,m,1).getDay();
    var dim=new Date(y,m+1,0).getDate();
    var has={};P.diary.forEach(function(d){has[d.date]=1});
    var cells='<span class="cp-calw">日</span><span class="cp-calw">一</span><span class="cp-calw">二</span><span class="cp-calw">三</span><span class="cp-calw">四</span><span class="cp-calw">五</span><span class="cp-calw">六</span>';
    for(var i=0;i<first;i++)cells+='<span class="cp-cd dim"></span>';
    for(var d=1;d<=dim;d++){
      var ds=y+'-'+String(m+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
      var cls='cp-cd'+(ds===TODAY?' tdy':'')+(has[ds]?' has':'')+(P.calSel===ds?' sel':'');
      cells+='<button class="'+cls+'" data-day="'+ds+'">'+d+'</button>';
    }
    var list=P.diary.filter(function(x){return !P.calSel||x.date===P.calSel}).sort(function(a,b){return b.ts-a.ts});
    sub.innerHTML=''
    +'<div class="cp-card"><div class="cp-calh"><button class="cp-caln" data-act="cal-prev">◀</button><span class="cp-calt">'+y+'年'+(m+1)+'月</span><button class="cp-caln" data-act="cal-next">▶</button></div>'
    +'<div class="cp-cald">'+cells+'</div></div>'
    +'<div style="display:flex;gap:8px;margin-bottom:10px"><button class="cp-btn" data-act="diary-write" style="flex:1">✍️ 我写手账</button><button class="cp-btn ghost" data-act="diary-ai" style="flex:1">💌 让TA先写</button></div>'
    +(P.calSel?'<div class="cp-sec">'+P.calSel+' 的手账 <button class="cp-mini" data-act="cal-clear" style="margin-left:6px">显示全部</button></div>':'<div class="cp-sec">手账 · '+list.length+' 篇</div>')
    +(list.length?list.map(diaryCard).join(''):'<p class="cp-note" style="text-align:center;padding:14px">这段时间还没有手账。写一段今天的点滴，'+esc(taName())+'会接着写 TA 的那半页。</p>');
  }
  function diaryCard(d){
    return '<div class="cp-dcard"><div class="cp-note" style="margin-bottom:5px">📖 '+esc(d.date)+' · '+fmtTs(d.ts)+'</div>'
    +d.entries.map(function(e){return '<div class="cp-dentry'+(e.role==='ai'?' ai':'')+'"><small>'+(e.role==='ai'?esc(taName()):'我')+'</small>'+esc(e.content)+'</div>'}).join('')
    +(d.img?'<img class="cp-dimg" src="'+d.img+'" alt="">':'')
    +'<div style="text-align:right"><button class="cp-mini" data-diary-del="'+d.id+'">删除</button></div></div>';
  }
  function diaryWriteSheet(){
    layOpen('✍️ 书写手账',function(b,close){
      var img='';
      b.innerHTML='<textarea class="cp-ta" id="cp-dw-t" placeholder="记录今天的心情与生活点滴…" style="margin-bottom:8px"></textarea>'
      +'<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><button class="cp-mini" id="cp-dw-pic">📷 添加配图</button><span class="cp-note" id="cp-dw-picked"></span></div>'
      +'<div id="cp-dw-prev" style="display:none;margin-bottom:8px"><img id="cp-dw-img" style="width:100%;max-height:150px;object-fit:cover;border-radius:10px;display:block"></div>'
      +'<button class="cp-btn" id="cp-dw-go">写好了，让TA续写</button>';
      b.querySelector('#cp-dw-pic').addEventListener('click',function(){pickImg(function(u){if(!u)return;img=u;b.querySelector('#cp-dw-prev').style.display='block';b.querySelector('#cp-dw-img').src=u;b.querySelector('#cp-dw-picked').textContent='已选配图'})});
      b.querySelector('#cp-dw-go').addEventListener('click',async function(){
        var t=b.querySelector('#cp-dw-t').value.trim();
        if(!t&&!img){toast('写点什么或配一张图吧');return}
        var btn=b.querySelector('#cp-dw-go');btn.textContent='TA 正在续写…';btn.disabled=true;
        var ai=await aiText('用户在两人的双向手账里写下今日记录：“'+(t||'（分享了一张照片）')+'”。\n请以你自己的人设与口吻，续写你当天的想法与对这段手账的回应（50-100字，严禁 emoji，无括号动作）。','翻看着你写下的文字，心里格外柔软。无论发生什么，明天我都会一直陪着你。');
        P.diary.unshift({id:uid(),date:TODAY,entries:[{role:'user',content:t||'（分享了一张照片）'},{role:'ai',content:ai}],img:img,ts:Date.now()});
        P.diary=P.diary.slice(0,200);await save('diary',P.diary);
        await markDaily('手账 · '+TODAY,'[恋人小屋] 我在手账里写下：“'+short(t||'（配图）',40)+'”，'+taName()+'续写了回应。');
        close();paintTab();toast('手账已保存，'+taName()+'续写了那半页');
      });
    });
  }
  async function diaryAiStart(){
    var ai=await aiText('你现在是【'+taName()+'】。\n你在两人的双向手账里主动开篇写下第一篇日记，记录今天在小屋里的生活细节与对用户的依恋（60-100字，严禁 emoji，无括号动作）。','今天在小屋里看着窗外，忽然想起了你，想把这份宁静的心情先记在属于我们的小本子上。');
    P.diary.unshift({id:uid(),date:TODAY,entries:[{role:'ai',content:ai}],img:'',ts:Date.now()});
    P.diary=P.diary.slice(0,200);await save('diary',P.diary);
    paintTab();toast(taName()+'开篇了一页手账，去续写回应吧');
  }
  function paintPhotos(sub){
    sub.innerHTML='<div style="margin-bottom:10px"><button class="cp-btn" data-act="photo-add">📷 上传相片</button></div>'
    +(P.photos.length?'<div class="cp-pgrid">'+P.photos.map(function(p,i){return '<div class="cp-pcard"><img src="'+p.img+'" alt=""><button class="cp-pdel" data-photo-del="'+i+'">✕</button></div>'}).join('')+'</div><p class="cp-note" style="margin-top:8px">照片压缩后只存本机、随「备份」走。</p>'
      :'<div class="cp-empty" style="padding:20px"><div class="e">📷</div><p>相片墙还空着。传一张你们的合照或今天的风景进来。</p></div>');
  }
  function photoAdd(){
    pickImg(async function(u){
      if(!u){toast('这张图读不出来，换一张试试');return}
      P.photos.unshift({id:uid(),img:u,ts:Date.now()});P.photos=P.photos.slice(0,60);await save('photos',P.photos);
      paintTab();toast('相片已贴上墙');
    });
  }
  /* ── 猫窝 ── */
  function paintCat(v){
    if(!P.couple){needBind(v);return}
    if(!P.cat||!P.cat.adopted){
      v.innerHTML='<div class="cp-empty"><div class="e">🐱</div><p><b style="color:var(--rose)">共筑爱巢 · 领养一只小猫</b></p>'
      +'<p>每间小屋一只专属小猫，互动都会被 '+esc(taName())+' 看在眼里。</p>'
      +'<input class="cp-in" id="cp-cat-n" placeholder="起个可爱名字（2-6字）…" style="max-width:220px;margin:12px auto 8px;display:block">'
      +'<div style="display:flex;gap:8px;justify-content:center"><button class="cp-mini" data-act="cat-name-ai" style="border-color:var(--roseline);color:var(--rose)">让TA起名</button>'
      +'<button class="cp-btn" data-act="cat-adopt" style="width:auto;padding:9px 22px">确认领养</button></div></div>';
      return;
    }
    var c=P.cat,st=getStage(c.intel||0);
    v.innerHTML=''
    +'<div class="cp-card">'
    +'<div class="cp-catstage" data-act="cat-chat"><span class="cp-catface" id="cp-catface">🐱</span></div>'
    +'<div class="cp-catmeta"><button class="cp-badge name" data-act="cat-rename">'+esc(c.name)+' ✏️</button>'
    +'<span class="cp-badge">'+st.name+' (Lv.'+st.lv+')</span>'
    +'<button class="cp-badge" data-act="cat-trait">性格：'+esc(c.trait)+' ⚙️</button></div>'
    +'<div class="cp-stat">'
    +'<div><div class="s"><span>⚡ 体力</span><span>'+(c.energy|0)+'/100</span></div><div class="cp-bar"><i style="width:'+(c.energy|0)+'%"></i></div></div>'
    +'<div><div class="s"><span>💖 心情</span><span>'+(c.mood|0)+'/100</span></div><div class="cp-bar"><i style="width:'+(c.mood|0)+'%"></i></div></div>'
    +'<div><div class="s"><span>🎓 智慧</span><span>'+(c.intel|0)+' (Lv.'+st.lv+')</span></div><div class="cp-bar"><i style="width:'+Math.min(100,Math.floor((c.intel||0)/350*100))+'%"></i></div></div>'
    +'<div><div class="s"><span>🐾 好感</span><span>'+(c.favor|0)+'</span></div><div class="cp-bar"><i style="width:'+Math.min(100,c.favor|0)+'%"></i></div></div>'
    +'<div style="grid-column:1/-1"><div class="s"><span>❤️ 健康</span><span>'+(c.health|0)+'/100</span></div><div class="cp-bar"><i style="width:'+(c.health|0)+'%;background:#3aa76d"></i></div></div>'
    +'</div>'
    +'<div class="cp-catgrid">'
    +'<button class="cp-act" data-act="cat-sleep"><i>💤</i>睡觉<small>剩'+(c.sleepCount|0)+'次 · +15⚡</small></button>'
    +'<button class="cp-act" data-act="cat-pet"><i>🐾</i>摸头陪玩<small>-10⚡ · +心情</small></button>'
    +'<button class="cp-act" data-act="cat-guess"><i>🔮</i>猜心声<small>-15⚡</small></button>'
    +'<button class="cp-act" data-act="cat-school"><i>📖</i>小课堂<small>-15⚡ -15心情</small></button>'
    +'<button class="cp-act" data-act="cat-logs"><i>🗓️</i>互动日历<small>看TA的足迹</small></button>'
    +'<button class="cp-act" data-act="cat-probe"><i>🕵️</i>派它试探<small>-40⚡</small></button>'
    +'</div>'
    +'<div class="cp-foot">点小猫可和它说话；去跟伴侣贴贴，自己的体力也会回复哦。</div>'
    +'</div>';
  }
  async function catSave(){await save('cat',P.cat);paintCat(q('#cp-view'));paintTab()}
  function catBubble(t){var f=q('#cp-catface');if(f){f.classList.add('bounce');setTimeout(function(){f.classList.remove('bounce')},600)}toast('🐱 '+short(t,80))}
  async function catAdopt(){
    var n=(q('#cp-cat-n')&&q('#cp-cat-n').value.trim())||'小团子';
    P.cat={adopted:true,name:short(n,8),energy:100,mood:80,intel:15,favor:20,health:95,trait:'爱撒娇',sleepCount:3,lastSleepDay:TODAY};
    await catSave();
    await markDaily('领养小猫','[恋人小屋] 我们在小屋里领养了专属小猫【'+P.cat.name+'】，一起开启养猫生活。');
    toast('领养成功！【'+P.cat.name+'】入驻小屋');
  }
  async function catNameAi(){
    var n=await aiText('请为两人在恋人小屋里领养的小猫起一个可爱昵称。要求：2-4个字，严禁任何 emoji，直接输出小猫名字，不要别的内容。','小团子');
    var inp=q('#cp-cat-n');if(inp)inp.value=short(n.replace(/\s/g,''),8);
    toast(taName()+'建议叫【'+short(n,10)+'】');
  }
  async function catSleep(){
    var c=P.cat;if(!c)return;
    if(c.lastSleepDay!==TODAY){c.sleepCount=3;c.lastSleepDay=TODAY}
    if((c.sleepCount|0)<=0){toast('今天小猫睡觉回体力的次数用完啦（每天 3 次）');return}
    c.sleepCount--;c.energy=Math.min(100,(c.energy|0)+15);
    await enAdd(15);await catSave();
    catBubble('呼噜噜……小猫蜷在暖毯里睡了个甜甜的好觉！你也恢复了 15 点体力');
  }
  async function catPet(){
    var c=P.cat;if(!c)return;
    if(!await enUse(10))return;
    c.mood=Math.min(100,(c.mood|0)+15);
    await catSave();catBubble('喵呜~ 舒服地昂起下巴任你摸，喉咙里发出欢快的呼噜声！心情 +15');
  }
  async function catChat(){
    var c=P.cat;if(!c)return;
    var st=getStage(c.intel||0);
    if(st.lv<=2){catBubble(['喵呜~ 喵~','咪呜咪呜！','喵呜？咕噜咕噜……','喵~ 喵呜！'][Math.floor(Math.random()*4)]);return}
    var t=await aiText('你现在是恋人小屋里两人共同养的专属小猫【'+c.name+'】。\n性格【'+c.trait+'】；智慧阶段【'+st.name+'(Lv.'+st.lv+')】；健康值【'+c.health+'】。\n请对正在和你互动的主人说话（15-35字）：按智慧程度说话，健康低时语气微弱，性格生动。严禁 emoji，不要括号动作，直接输出小猫说的话。','喵呜~ 看到你们在一起，我的小肚子就暖洋洋的！');
    catBubble(t);
  }
  /* 猜心声 */
  function guessRoom(){
    var c=P.cat;if(!c)return;
    var m=MINDS[Math.floor(Math.random()*MINDS.length)];
    P.mind={secret:m.secret,act:m.act,msgs:[{role:'ai',text:taName()+'：'+m.init}],done:false};
    layOpen('🔮 猜猫猫心声 (-15⚡)',function(b,close){
      function render(){
        b.innerHTML='<div class="cp-result"><div class="cp-note" style="margin-bottom:3px">小猫此刻的举止与叫声：</div><p class="cp-msg" style="font-size:0.78rem;font-style:italic">'+esc(P.mind.act)+'</p></div>'
        +'<div class="cp-talk" id="cp-mind-talk">'+P.mind.msgs.map(function(x){return '<div class="cp-brow'+(x.role==='user'?' me':'')+'"><div class="cp-b '+x.role+'">'+esc(x.text)+'</div></div>'}).join('')+'</div>'
        +(P.mind.done?'<div class="cp-gift" style="margin-bottom:8px"><b>🎉 猜对啦！</b><p class="cp-note">小猫开心地蹭了蹭你们——它就是想要【'+esc(P.mind.secret)+'】！好感度 +15</p></div><button class="cp-btn soft" id="cp-mind-again">再来一轮</button>'
          :'<div class="cp-inbar"><input class="cp-in" id="cp-mind-in" placeholder="聊聊你的猜测，或直接说出答案…"><button class="cp-send" id="cp-mind-go">发言</button></div>');
        var talk=b.querySelector('#cp-mind-talk');if(talk)talk.scrollTop=talk.scrollHeight;
        if(P.mind.done){b.querySelector('#cp-mind-again').addEventListener('click',function(){close();guessRoom()});return}
        var go=function(){
          var inp=b.querySelector('#cp-mind-in');var v=inp.value.trim();if(!v)return;inp.value='';
          P.mind.msgs.push({role:'user',text:v});render();
          if(v.indexOf(P.mind.secret)!==-1||P.mind.secret.indexOf(v)!==-1&&v.length>=2){
            P.mind.done=true;P.cat.favor=(P.cat.favor|0)+15;catSave();
            P.mind.msgs.push({role:'ai',text:taName()+'：猜得真准！小猫立刻欢快地跑了过来，就是想要【'+P.mind.secret+'】呢！'});render();
            markDaily('猜中心声','[恋人小屋] 我猜对了小猫【'+P.cat.name+'】的心声：它想要【'+P.mind.secret+'】。');
            return;
          }
          aiText('你现在是【'+taName()+'】。\n场景：两人正在观察小猫【'+P.cat.name+'】的举止，猜它心里的真实想法（它其实想要：【'+P.mind.secret+'】——不要直接说出答案，除非用户已经很接近）。\n小猫的动作：【'+P.mind.act+'】。\n之前的对话：\n'+P.mind.msgs.slice(-6).map(function(x){return (x.role==='user'?'用户':'你')+'：'+x.text}).join('\n')+'\n请以你的人设口吻回应用户刚才的猜测或闲聊，并给出你的想法（30-60字，严禁 emoji，无括号）。','好像还差点意思，看小猫的尾巴还在轻轻摆动，要不再仔细想想？').then(function(t){
            if(!host)return;P.mind.msgs.push({role:'ai',text:taName()+'：'+t});render();
          });
        };
        b.querySelector('#cp-mind-go').addEventListener('click',go);
        b.querySelector('#cp-mind-in').addEventListener('keydown',function(ev){if(ev.key==='Enter'){ev.preventDefault();go()}});
      }
      render();
    });
  }
  /* 教学小课堂 */
  function schoolRoom(){
    var c=P.cat;if(!c)return;
    if((c.mood|0)<15){toast('小猫心情值不足 15，现在不想上课，先摸摸它陪它玩吧');return}
    enUse(15).then(async function(ok){
      if(!ok)return;
      c.mood=Math.max(0,(c.mood|0)-15);await catSave();
      var topic=TOPICS[Math.floor(Math.random()*TOPICS.length)];
      var st=getStage(c.intel||0);
      P.school={topic:topic,msgs:[{role:'sys',text:'[课题开启] '+topic+'。小猫【'+c.name+'】（性格：'+c.trait+'，Lv.'+st.lv+'）蹲在跟前眨巴着大眼睛。'}],busy:false};
      layOpen('📖 小猫教学小课堂',function(b,close){
        function render(){
          b.innerHTML='<div class="cp-result"><div class="cp-note" style="margin-bottom:2px">今日学习课题</div><p class="cp-msg" style="font-size:0.8rem;font-weight:600">'+esc(P.school.topic)+'</p></div>'
          +'<div class="cp-talk" id="cp-sch-talk" style="max-height:200px">'+P.school.msgs.map(function(x){return '<div class="cp-brow'+(x.role==='user'?' me':'')+'"><div class="cp-b '+x.role+'">'+esc(x.text)+'</div></div>'}).join('')+'</div>'
          +'<div class="cp-inbar"><input class="cp-in" id="cp-sch-in" placeholder="输入你想教小猫的内容，或与'+esc(taName())+'讨论…"><button class="cp-send" id="cp-sch-go">发送教学</button></div>'
          +'<button class="cp-btn ghost" id="cp-sch-ai" style="margin-top:8px">让'+esc(taName())+'按人设教一段</button>';
          var talk=b.querySelector('#cp-sch-talk');if(talk)talk.scrollTop=talk.scrollHeight;
          b.querySelector('#cp-sch-go').addEventListener('click',function(){var inp=b.querySelector('#cp-sch-in');var v=inp.value.trim();if(!v||P.school.busy)return;inp.value='';teach('我',v)});
          b.querySelector('#cp-sch-in').addEventListener('keydown',function(ev){if(ev.key==='Enter'){ev.preventDefault();var inp=b.querySelector('#cp-sch-in');var v=inp.value.trim();if(v&&!P.school.busy){inp.value='';teach('我',v)}}});
          b.querySelector('#cp-sch-ai').addEventListener('click',async function(){
            if(P.school.busy)return;P.school.busy=true;
            var t=await aiText('你现在是【'+taName()+'】。\n场景：恋人小屋小课堂，课题【'+P.school.topic+'】。\n请完全按你的人设口吻，亲自对小猫【'+P.cat.name+'】进行一段生动耐心的教学发言（40-80字，严禁 emoji，无括号动作）。直接输出教学内容。','来，看这里的小图卡，跟着我念，学会了等会儿给你奖励小鱼干哦。');
            if(!host)return;P.school.busy=false;teach(taName(),t);
          });
        }
        async function teach(by,txt){
          P.school.msgs.push({role:by==='我'?'user':'ai',text:by+'：'+txt});render();
          if(by==='我'){
            var echo=await aiText('你现在是【'+taName()+'】。\n场景：恋人小屋小课堂，课题【'+P.school.topic+'】。\n用户刚才亲自给小猫讲解并说：“'+short(txt,120)+'”。\n以你的人设针对用户的教学发言互动回应，也可向小猫补充一两句（30-65字，严禁 emoji，无括号）。','你教得真细致，你看它的小耳朵跟着一抖一抖的。');
            if(!host)return;P.school.msgs.push({role:'ai',text:taName()+'：'+echo});render();
          }
          await verdict(by,txt);
        }
        async function verdict(by,txt){
          P.school.busy=true;
          var st=getStage(P.cat.intel||0);
          var j=await aiJson('你是一个第三人称客观旁白。\n场景：恋人小屋小课堂，课题【'+P.school.topic+'】。\n施教者【'+by+'】，教学内容：“'+short(txt,150)+'”。\n学员小猫：名字【'+P.cat.name+'】，性格【'+P.cat.trait+'】，智慧阶段【'+st.name+'(Lv.'+st.lv+')】。\n请生动描写小猫对这次教学的即时反应（符合性格与智力：学会模仿 / 一脸懵 / 捣乱 / 撒娇卖萌 / 假装在听实则糊弄），并判定是否完成教学。严禁 emoji。\n只输出 JSON：{"learned":true或false,"reaction":"学会/没学会/捣乱/撒娇卖萌/糊弄","narration":"旁白描写(40-90字)","gain":0到10的整数}',
            {learned:Math.random()>0.45,reaction:'撒娇卖萌',narration:'【'+P.cat.name+'】歪着小脑袋听着，忽然两只前爪抱住手背蹭来蹭去喵喵叫，分明是在趁机撒娇卖萌偷懒。',gain:0});
          if(!host)return;
          if(j.learned&&!(j.gain>0))j.gain=Math.floor(Math.random()*10)+1;
          P.school.msgs.push({role:'sys',text:'[小猫反应·'+clean(j.reaction||'反应')+'] '+clean(j.narration)});
          if(j.learned&&j.gain>0){
            P.cat.intel=Math.min(350,(P.cat.intel|0)+j.gain);await catSave();
            P.school.msgs.push({role:'sys',text:'✨ 判定教学完成！小猫领悟了课题要领，智慧 +'+j.gain+'（当前 '+P.cat.intel+'）'});
          }else P.school.msgs.push({role:'sys',text:'💤 本次未完全掌握（'+clean(j.reaction||'糊弄')+'中），继续耐心引导吧'});
          P.school.busy=false;render();
        }
        render();
      });
    });
  }
  /* 派遣试探 */
  function probeSheet(){
    layOpen('🕵️ 派遣小猫试探 (-40⚡)',function(b,close){
      b.innerHTML='<p class="cp-note" style="margin-bottom:8px">写下想让小猫悄悄去试探'+esc(taName())+'的问题，它带回来的真实心声会记进「小屋 · 日常」频道与互动日历：</p>'
      +'<textarea class="cp-ta" id="cp-probe-q" placeholder="例如：你平时什么时候会最想念我？" style="margin-bottom:10px"></textarea><button class="cp-btn" id="cp-probe-go">派遣小猫出发 🐾</button>';
      b.querySelector('#cp-probe-go').addEventListener('click',async function(){
        var qq=b.querySelector('#cp-probe-q').value.trim();if(!qq){toast('先写下要试探的问题');return}
        if(!await enUse(40))return;
        var btn=b.querySelector('#cp-probe-go');btn.textContent='小猫悄悄溜过去了…';btn.disabled=true;
        var c=P.cat||{name:'小猫'};
        var ans=await aiText('你现在是【'+taName()+'】。\n恋人小屋养的的小猫【'+c.name+'】突然晃着尾巴跑过来，替用户试探并打听你的心声：“'+qq+'”。\n请以你的人设口吻，对小猫坦白你的真实心声与回答（50-100字，严禁 emoji，无括号动作）。','小猫忽然跑到我怀里喵喵叫着问起你……其实我心里最在乎的人一直是你。');
        if(!host)return;
        b.innerHTML='<div class="cp-result"><div class="cp-note" style="margin-bottom:3px">试探的问题：</div><p class="cp-msg" style="font-size:0.8rem;font-weight:600;margin-bottom:8px">“'+esc(qq)+'”</p>'
        +'<div class="cp-note" style="margin-bottom:3px">'+esc(taName())+'对小猫吐露的真实回答：</div><p class="cp-msg" style="font-size:0.8rem">'+esc(ans)+'</p></div>'
        +'<button class="cp-btn soft" id="cp-probe-ok">藏进心底</button>';
        b.querySelector('#cp-probe-ok').addEventListener('click',close);
        P.logs.unshift({id:uid(),date:TODAY,time:hm(),action:'小猫试探',story:'小猫【'+c.name+'】替我打听了：“'+short(qq,60)+'”',thought:short(ans,90),ts:Date.now()});
        P.logs=P.logs.slice(0,100);await save('logs',P.logs);
        await markDaily('小猫试探','[恋人小屋] 小猫【'+c.name+'】替我打听了“'+short(qq,40)+'”，'+taName()+'对它吐露：“'+short(ans,60)+'”');
        toast('小猫带回了真实回答，已记进小屋频道');
      });
    });
  }
  function logsSheet(){
    layOpen('🗓️ 伴侣与小猫互动日历',function(b,close){
      function render(){
        b.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span class="cp-note">看'+esc(taName())+'与小猫的温馨日常与内心独白</span><button class="cp-mini" id="cp-log-ref" style="border-color:var(--roseline);color:var(--rose)">🔄 手动刷新</button></div>'
        +'<div class="cp-logs" id="cp-log-list">'+(P.logs.length?P.logs.map(function(l){
          return '<div class="cp-log"><div class="t"><span>🐾 '+esc(l.action)+'</span><small>'+esc(l.date)+' '+(l.time||'')+'</small></div><p>'+esc(l.story)+'</p><em>💭 '+esc(taName())+'的内心：'+esc(l.thought)+'</em></div>';
        }).join(''):'<p class="cp-note" style="text-align:center;padding:16px">还没有足迹。点「手动刷新」看看'+esc(taName())+'今天有没有偷偷来喂猫。</p>')+'</div>';
        b.querySelector('#cp-log-ref').addEventListener('click',async function(){
          var btn=b.querySelector('#cp-log-ref');btn.textContent='正在回忆…';btn.disabled=true;
          var c=P.cat||{name:'小猫'};
          var j=await aiJson('你现在是【'+taName()+'】。\n请生成一条你今天在恋人小屋里与小猫【'+c.name+'】互动的日记足迹。\n可选动作：喂猫、给猫洗澡、陪猫玩。\n严禁 emoji。只输出 JSON：{"action":"喂猫/给猫洗澡/陪猫玩耍","story":"动作与互动实况(40-80字)","thought":"你当时的内心独白(30-60字)"}',
            {action:['喂猫','给猫洗澡','陪猫玩耍'][Math.floor(Math.random()*3)],story:'我给小猫添了满满一碗猫粮，看着它埋头大吃的样子，心里感到特别宁静。',thought:'只要把小猫照顾好，小屋里就处处都是我们生活的温度。'});
          if(!host)return;
          P.logs.unshift({id:uid(),date:TODAY,time:hm(),action:String(j.action||'陪猫玩耍'),story:clean(j.story),thought:clean(j.thought),ts:Date.now()});
          P.logs=P.logs.slice(0,100);await save('logs',P.logs);
          render();toast('已生成今天的互动足迹');
        });
      }
      render();
    });
  }
  function renameSheet(){
    var c=P.cat;if(!c)return;
    layOpen('✏️ 改小猫名字',function(b,close){
      b.innerHTML='<input class="cp-in" id="cp-rn-v" value="'+esc(c.name)+'" style="margin-bottom:10px"><button class="cp-btn" id="cp-rn-go">保存新名字</button>';
      b.querySelector('#cp-rn-go').addEventListener('click',async function(){
        var v=b.querySelector('#cp-rn-v').value.trim();if(!v){toast('名字不能为空');return}
        c.name=short(v,8);await catSave();close();toast('小猫改名叫【'+c.name+'】啦');
      });
    });
  }
  function traitSheet(){
    var c=P.cat;if(!c)return;
    layOpen('🎭 小猫性格',function(b,close){
      b.innerHTML='<p class="cp-note" style="margin-bottom:10px">不同性格，小猫的说话与反应风格不同：</p><div class="cp-grid">'
      +TRAITS.map(function(t){return '<button class="cp-act'+(c.trait===t?' rosy':'')+'" data-trait="'+t+'"><i>🐾</i>'+t+'</button>'}).join('')+'</div>';
      Array.prototype.forEach.call(b.querySelectorAll('[data-trait]'),function(el){
        el.addEventListener('click',async function(){c.trait=el.getAttribute('data-trait');await catSave();close();toast('小猫性格已设为【'+c.trait+'】')});
      });
    });
  }
  /* ── 浮层 ── */
  function layOpen(title,build){
    layClose();
    if(!host)return;
    var lay=document.createElement('div');lay.className='cp-lay';
    var sh=document.createElement('div');sh.className='cp-sheet';
    sh.innerHTML='<div class="cp-sh"><b>'+esc(title)+'</b><button class="cp-x">✕</button></div><div class="cp-body"></div>';
    lay.appendChild(sh);host.appendChild(lay);
    lay.querySelector('.cp-x').addEventListener('click',layClose);
    lay.addEventListener('click',function(ev){if(ev.target===lay)layClose()});
    build(sh.querySelector('.cp-body'),layClose);
  }
  function layClose(){if(!host)return;var l=q('.cp-lay');if(l)l.remove();if(P.tab==='bed'){var box=q('#cp-feed');if(box&&!box.firstChild)paintTab();else paintBedRefresh()}}
  /* ── 事件分发 ── */
  function onHostClick(ev){
    var el=ev.target.closest('[data-act]');if(!el)return;
    var a=el.getAttribute('data-act');
    if(a.indexOf('tab-')===0){var t=a.slice(4);if(t===P.tab)return;P.tab=t;if(P.tab!=='bed'&&bedInited)bedLeave();paintTab();return}
    if(a==='bind-open')bindSheet();
    else if(a==='tie')tie();
    else if(a==='channel')openChannel();
    else if(a==='show')showcaseSheet();
    else if(a==='guide')guideSheet();
    else if(a==='bed-hug')bedNudge('被窝温存','[被窝] 我钻进被窝，往你怀里缩了缩，想跟你贴一会儿。','（被窝剧情）用第二人称“你……”写一段温存叙述（150字内，可分2段），细致描写动作与呼吸，自称用名字，禁止括号与emoji。');
    else if(a==='bed-pillow')bedNudge('枕头大战','[被窝] 我抄起枕头轻轻砸了你一下，枕头大战开战！','（被窝剧情）描写一场欢乐的枕头大战与打闹后的温存（150字内，第二人称“你……”，自称用名字，禁止括号与emoji）。');
    else if(a==='bed-vent')ventSheet();
    else if(a==='bed-ask')askSheet();
    else if(a==='bed-feedme'){enAdd(15);bedNudge('做饭喂你','[被窝] 我窝在被窝里，想吃你亲手做的饭。','（被窝剧情）依你的人设决定做什么菜，描写做饭与一勺一勺喂吃的过程（150字内，第二人称“你……”，自称用名字，禁止括号与emoji）。');toast('吃完这顿，体力 +15 ⚡');}
    else if(a==='bed-cookfor')cookForSheet();
    else if(a==='bed-send')bedSend();
    else if(a==='dsub-diary'||a==='dsub-photos'){P.dsub=a==='dsub-photos'?'photos':'diary';paintDiary(q('#cp-view'))}
    else if(a==='cal-prev'){P.calM--;if(P.calM<0){P.calM=11;P.calY--}paintDiary(q('#cp-view'))}
    else if(a==='cal-next'){P.calM++;if(P.calM>11){P.calM=0;P.calY++}paintDiary(q('#cp-view'))}
    else if(a==='cal-clear'){P.calSel='';paintDiary(q('#cp-view'))}
    else if(a==='diary-write')diaryWriteSheet();
    else if(a==='diary-ai')diaryAiStart();
    else if(a==='photo-add')photoAdd();
    else if(a==='cat-adopt')catAdopt();
    else if(a==='cat-name-ai')catNameAi();
    else if(a==='cat-sleep')catSleep();
    else if(a==='cat-pet')catPet();
    else if(a==='cat-chat')catChat();
    else if(a==='cat-guess')enUse(15).then(function(ok){if(ok)guessRoom()});
    else if(a==='cat-school')schoolRoom();
    else if(a==='cat-logs')logsSheet();
    else if(a==='cat-probe')probeSheet();
    else if(a==='cat-rename')renameSheet();
    else if(a==='cat-trait')traitSheet();
  }
  function onHostClickDay(ev){
    var el=ev.target.closest('[data-day]');if(!el)return;
    P.calSel=el.getAttribute('data-day');paintDiary(q('#cp-view'));
  }
  function onHostClickDel(ev){
    var el=ev.target.closest('[data-diary-del]');
    if(el){var id=el.getAttribute('data-diary-del');P.diary=P.diary.filter(function(x){return x.id!==id});save('diary',P.diary);paintDiary(q('#cp-view'));return}
    var pd=ev.target.closest('[data-photo-del]');
    if(pd){var i=+pd.getAttribute('data-photo-del');P.photos.splice(i,1);save('photos',P.photos);paintDiary(q('#cp-view'))}
  }
  /* ── 消息监听 ── */
  function mine(ev){return !!(P.couple&&ev&&ev.cfgId===P.couple.cfgId&&String(ev.threadId||'')===String(P.bedT||''))}
  /* ── 注册 ── */
  IBApps.register({
    id:'couple',name:'恋人小屋',version:'1.0.0',sdk:2,wall:true,
    desc:'与 TA 的私密小屋：结缘开局、贴贴充能、被窝剧情、索要礼物与展示栏、双向手账与相片墙、小猫养成',
    icon:'<path d="M12 20.4C8.7 18 3.6 14 3.6 9.7 3.6 7 5.7 5 8.1 5c1.6 0 3 .8 3.9 2.1C12.9 5.8 14.3 5 15.9 5c2.4 0 4.5 2 4.5 4.7 0 4.3-5.1 8.3-8.4 10.7z"/>',
    mount:async function(h,c){
      host=h;ctx=c;css();
      host.style.padding='0';host.style.overflow='hidden';host.style.display='flex';host.style.flexDirection='column';
      await loadAll();
      onMsg=function(am){
        if(P.tab!=='bed'||!am||String(am.threadId||'')!==String(P.bedT||''))return;
        if(typ){try{typ.row.remove()}catch(e){}typ=null}
        var b=q('#cp-feed');if(!b)return;
        var el=null;try{el=ctx.ui.msgEl(am.id,'')}catch(e){}
        if(el){b.appendChild(el);b.scrollTop=b.scrollHeight}
      };
      onTurn=function(ev){
        if(P.tab!=='bed'||!mine(ev))return;
        if(ev.state==='start'){
          try{typ=ctx.ui.typingEl(P.couple?P.couple.cfgId:'')}catch(e){typ=null}
          var b=q('#cp-feed');
          if(typ&&typ.row&&b){b.appendChild(typ.row);b.scrollTop=b.scrollHeight}
        }else{if(typ){try{typ.row.remove()}catch(e){}typ=null}}
      };
      ctx.on('message',onMsg);ctx.on('turn',onTurn);
      host.addEventListener('click',function(ev){onHostClick(ev);onHostClickDay(ev);onHostClickDel(ev)});
      paint();
    },
    back:function(){if(q('.cp-lay')){layClose();return true}return false},
    unmount:function(){
      try{if(onMsg)ctx.off('message',onMsg);if(onTurn)ctx.off('turn',onTurn)}catch(e){}
      try{ctx.sys.clear()}catch(e){}
      typ=null;onMsg=null;onTurn=null;bedInited=false;host=null;
    }
  });
})();
