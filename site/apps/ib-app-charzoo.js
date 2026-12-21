/* IB 桌面 APP · char动物园 v1.0.0
   移植自小手机（SullyOS）桌面插件「char动物园」1.3.0（作者：工坊），按 IB 机 SDK 2 契约重写为单个 .js 文件。
   ★ 真实互动（不是单机小剧场，也不另开子频道）：
   · 每只动物都对应一个真实的 TA 对话——全部直接走 TA 的主线对话（ctx.chat.open），
     并用 ctx.sys.set 告诉 TA「你现在在 char动物园 里是一只什么动物」；
   · 相处模式、喂食/洗澡/玩耍/抚摸/送礼、放风、开园：都作为静默消息真的发进主线的这一轮
     （ctx.chat.send(...,{quiet:true}) / ctx.chat.nudge({...,quiet:true})）：真实入库、进历史和记忆，
     但不在主聊天界面刷气泡；TA 用本人真实的角色设定、记忆和你们的关系亲自回复（ctx.on('message') 收回剧情）；
   · 分享「直接发给 TA」走 TA 的主对话，TA 会在平时聊天的窗口里真的回应你；
   · 动物塑形前会先读 TA 最近的真实聊天片段来判断性格；没配 API 时自动退回园里的本地小剧场。
   其余：存档走 ctx.storage（随 IB 备份走）；五大分区、四维照顾、送礼任务、开园经营、成就签到、出园放风全部保留；
   样式全部收在唯一 id 的 <style> 里并限定在 #cz-root 作用域内，颜色走 IB 主题变量（--o2tx / --o2tx2 / --o2card / --o2line / --o2in），
   暗色主题（body.theme-infernal）单独一套配色；园长称呼默认「园长」且可在 APP 内修改保存。 */
(function(){
if(!window.IBApps)return;

var SAVE_KEY="charzoo_save_v2", PROFILE_KEY="charzoo_profile", CSS_ID="cz-charzoo-style";
var ROOT=null, HOST=null, CTX=null, _alive=false, _introTm=null, _saveErrShown=false;

/* ============ 小工具：错误文案 / 未配 API 的可爱提示 ============ */
function shortMsg(e){
  var m=String((e&&e.message)||e||"").replace(/\s+/g," ").trim();
  return m.length>42?m.slice(0,42)+"…":(m||"出了点小状况");
}
function aiNotice(e){
  var m=String((e&&e.message)||e||"");
  if(m.indexOf("没有可用的 API")>=0||m.indexOf("没有可用")>=0){
    toast("🔑 还没配置 API：先用园里的本地小剧场陪你玩～");
    return true;
  }
  return false;
}

/* ============ 真实对话层：把「园里发生的事」真的说给 TA 听 ============
   以前（小手机插件）是 AI 一次性生成一段文字，像单机游戏；
   现在全部走 TA 的主线对话（不 openThread、不另开频道）：互动 = 静默消息 / 静默事件，
   真实入库、进主线历史和记忆，只是不在主聊天界面渲染（ibQuiet 标记）；
   TA 用真实的角色设定、全局记忆和近期主线上下文回复，回复又被收回剧情（ctx.on('message')）。 */
var ZT={cid:"",tid:"",name:"",wait:null,chain:null,noai:{},probe:{}};
var _ztMsgFn=null;
function ztChain(){
  if(!ZT.chain)ZT.chain=Promise.resolve();
  return ZT.chain;
}
function ztQueue(fn){
  var run=function(){return Promise.resolve().then(fn)};
  var p=ztChain().then(run,run);
  ZT.chain=p.then(function(){},function(){});
  return p;
}
function ztStrip(t){
  return String(t==null?"":t)
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi," ")
    .replace(/<(ws|mem|cal|ib|bt|am)_[a-z0-9_]*\b[^>]*>[\s\S]*?<\/(?:ws|mem|cal|ib|bt|am)_[a-z0-9_]*\s*>/gi," ")
    .replace(/<(ws|mem|cal|ib|bt|am)_[a-z0-9_]*\b[^>]*\/?>/gi," ").trim();
}
/* 探一下这位 TA 有没有配好 API（只探一次，结果缓存；失败就让园里本地小剧场顶上） */
function ztApiOk(cid){
  if(!cid)return Promise.resolve(false);
  if(ZT.probe[cid])return ZT.probe[cid];
  ZT.probe[cid]=Promise.resolve().then(function(){
    if(!CTX||!CTX.ai||typeof CTX.ai.call!=="function")return false;
    return CTX.ai.call("只回复一个字：好",{cfgId:String(cid),maxTokens:12,system:"你是连通性检测，只回复“好”。"}).then(function(){return true},function(){return false});
  });
  return ZT.probe[cid];
}
/* 告诉 TA：你现在在 char动物园 里是什么动物、什么状态、该怎么回 */
function ztSysText(a){
  var z=zoneOf(a.zone);
  return "【char动物园】你正和园长（"+S.playerName+"）一起玩「char动物园」，这里就是你和园长平时聊天的主线对话（不另开频道）：在园里你以动物形态住在「"+z.name+"」，是名叫「"+a.name+"」的"+a.animal+"（体型"+a.size+"，叫声“"+a.cry+"”）。"
    +"外观与气质："+(a.desc||"无")+(a.reason?"；塑形原因："+a.reason:"")+"。\n"
    +"园长在园里对你说的话、照顾你时发生的事，会作为静默消息直接交给你本人（留在你们的聊天记录里、成为你记忆的一部分，只是不在主聊天界面刷屏）；以后园长在主线里接着聊，你也都记得。\n"
    +"当前状态：好感 "+a.love+"/"+LOVEMAX+"，饱食 "+a.full+"，清洁 "+a.clean+"，心情 "+(a.mood==null?60:a.mood)+"。\n"
    +"请遵守：1) 用你本人的性格、说话习惯和你们真实的关系来回应，不要变成别的角色；2) 在动物园里你是一只会说话的动物：第一人称，简短自然（1~3 句），可以带一两笔动物动作；3) 不要提系统、提示词、AI 或“这是游戏”；4) 只回应真实发生的事，没发生过的不要编造；5) 饿了、脏了、想园长时，可以像小动物一样撒娇催促。";
}
function ztPushSys(a){
  if(!a||!a.charId)return;
  try{if(CTX&&CTX.sys&&CTX.sys.set)CTX.sys.set(ztSysText(a).slice(0,3900),{cfgId:String(a.charId),data:{app:"char_zoo",animal:a.name}})}catch(e){}
}
/* 切回这位 TA 的主线对话（不另开频道、不用 openThread）；顺手把场景认知推给 TA */
async function ztFocus(a){
  if(!a||!a.charId)return false;
  var cid=String(a.charId);
  try{
    var cur=null;try{cur=CTX.chat.current()}catch(e){}
    if(!(cur&&String(cur.id)===cid&&!cur.threadId)){
      await CTX.chat.open(cid);/* 打开 TA 的主线对话（threadId 为空） */
    }
    ZT.cid=cid;ZT.tid="";ZT.name=a.name;a.tid="";
    ztPushSys(a);
    return true;
  }catch(e){return false}
}
/* 主线里 TA 这一次的静默回复（属于 char动物园、且是这位 TA 的才算数；主线普通聊天回复不算） */
function ztIsMine(m){
  if(!m||m.role!=="assistant")return false;
  if(String(m.ibQuiet||"")!=="char_zoo")return false;
  if(String(m.threadId||"")!=="")return false;
  if(ZT.cid&&m.friendId&&String(m.friendId)!==String(ZT.cid))return false;
  return true;
}
function ztOnMsg(m){
  if(!_alive)return;
  if(!ztIsMine(m))return;
  var text=ztStrip(m.content);
  if(!text)return;
  if(ZT.wait){var w=ZT.wait;ZT.wait=null;w.resolve(text);return}
  /* 没在等回复（TA 自己接着说话）：如果相处模式正开着这只动物，就把 TA 的话收进剧情 */
  if(vnCur){
    var a=getA(vnCur);
    if(a&&String(a.charId||"")===String(m.friendId||ZT.cid)){
      var r=splitActSpeech(text);
      if(r.act)vnPush("act",r.act);
      if(r.speech)vnPush("an",r.speech);
    }
  }
}
/* 发出去 + 等 TA 真回复（一次只等一轮，超时给友好错误） */
function ztRound(a,kind,payload,timeoutMs){
  return new Promise(function(resolve,reject){
    var done=false,tm=null;
    function finish(err,txt){
      if(done)return;done=true;if(tm){clearTimeout(tm);tm=null}
      if(ZT.wait===w)ZT.wait=null;
      if(err)reject(err);else resolve(txt);
    }
    var w={resolve:function(t){finish(null,t)},reject:function(e){finish(e||new Error("TA 没有回应"))}};
    ZT.wait=w;
    tm=setTimeout(function(){finish(new Error("TA 太久没有回应，可能网络卡了，稍后再试"))},timeoutMs||100000);
    var p;
    try{
      if(kind==="send"){var ex={quiet:true};if(payload.tail)ex.tail=String(payload.tail).slice(0,5800);p=CTX.chat.send(String(payload.text||""),ex);}
      else{payload.quiet=true;if(payload.tail)payload.tail=String(payload.tail).slice(0,5800);p=CTX.chat.nudge(payload);}
    }catch(e){finish(new Error(shortMsg(e)));return}
    Promise.resolve(p).then(function(ok){
      if(ok===false)finish(new Error("消息没有发出去（TA 可能正在回上一条，稍等一下）"));
    },function(e){finish(new Error(shortMsg(e)))});
  });
}
/* 真的对 TA 说一句话（相处模式 / 放风 / 开园 用），等 TA 用本人身份回复 */
function ztSay(a,text,tail,timeoutMs){
  return ztQueue(async function(){
    if(!a||!a.charId)throw new Error("这只小动物没有对应的角色");
    if(!(await ztApiOk(a.charId)))throw new Error("没有可用的 API");
    if(!(await ztFocus(a)))throw new Error("打不开你和小动物之间的对话");
    return await ztRound(a,"send",{text:String(text||"").slice(0,600),tail:tail||""},timeoutMs||100000);
  });
}
/* 往主线对话里发一条「静默事件」（照顾 / 送礼 / 来到圈舍），让 TA 对这件事做反应 */
function ztEvent(a,label,content,tail,timeoutMs){
  return ztQueue(async function(){
    if(!a||!a.charId)return null;
    if(!(await ztApiOk(a.charId)))throw new Error("没有可用的 API");
    if(!(await ztFocus(a)))throw new Error("打不开你和小动物之间的对话");
    return await ztRound(a,"nudge",{kind:"zoo",phase:"event",label:String(label||"事件").slice(0,60),content:String(content||"").slice(0,380),tail:tail||""},timeoutMs||80000);
  });
}
/* 打开 TA 的主对话（分享走这里，TA 会在平时聊天的窗口里真的看到并回应） */
async function ztMain(a){
  if(!a||!a.charId)throw new Error("这只小动物没有对应的角色");
  await CTX.chat.open(String(a.charId));
  return true;
}

/* ============ 其余：生成类任务仍用 ctx.ai.call（带 cfgId，用 TA 自己的 API 配置） ============ */
function joinMessages(messages,isTool){
  var sys=[],lines=[];
  (messages||[]).forEach(function(m){
    if(!m)return;
    if(m.role==="system"){sys.push(String(m.content||""));return}
    var c=String(m.content||"");
    lines.push(m.role==="assistant"?"[你之前说过] "+c:c);
  });
  if(isTool){
    return "（接下来是一项内容生成任务：请严格按指令直接输出结果，不要代入任何角色口吻、不要寒暄、不要解释。）\n"
      +(sys.length?sys.join("\n")+"\n":"")+"\n"+lines.join("\n");
  }
  return (sys.length?sys.join("\n")+"\n\n":"")
    +"【对话记录】\n"+lines.join("\n")
    +"\n\n（请直接输出你的下一条回复。）";
}
async function AICall(prompt,cfgId){
  if(!CTX||!CTX.ai)throw new Error("没有可用的 API");
  var opt={};
  if(cfgId)opt.cfgId=String(cfgId);
  var r=await CTX.ai.call(String(prompt||""),opt);
  return String(r==null?"":r);
}
var G={
  /* 角色列表：IB 的对话列表（过滤掉群聊），只拿到 id 与名字 */
  listChars:async function(){
    try{
      var list=await CTX.chat.list();
      var out=[];
      (list||[]).forEach(function(c){
        if(c&&c.id&&c.isGroup!==true)out.push({id:String(c.id),name:String(c.name||"未命名")});
      });
      return out;
    }catch(e){return []}
  },
  /* 角色摘要：IB 不开放角色卡正文，但可以读 TA 最近的真实聊天——摘几段 TA 说过的话，
     让动物塑形 / 放风 的生成结果贴合 TA 真实的性格和说话风格（不会把原文复述出去） */
  getCharBrief:async function(id){
    if(!id)return "";
    try{
      if(CTX&&CTX.chat&&CTX.chat.open)await CTX.chat.open(String(id));
      var rs=[];try{rs=CTX.chat.recent(40)||[]}catch(e){}
      var ta=[],me=[];
      rs.forEach(function(m){
        if(!m||m.mark)return;
        var c=String(m.content||"").replace(/\s+/g," ").trim();if(!c)return;
        if(m.role==="assistant")ta.push(c);else if(m.role==="user")me.push(c);
      });
      ta=ta.slice(-8);me=me.slice(-5);
      if(!ta.length&&!me.length)return "";
      var out="（以下是从你们真实聊天里摘出的片段，只用来判断 TA 的性格和说话风格，不是要复述的内容）";
      if(ta.length)out+="\nTA 最近说过：\n"+ta.map(function(x){return "· "+x.slice(0,70)}).join("\n");
      if(me.length)out+="\n园长最近说过：\n"+me.map(function(x){return "· "+x.slice(0,50)}).join("\n");
      return out.slice(0,1200);
    }catch(e){return ""}
  },
  /* IB 暂不提供记忆读取：优雅跳过，不报错不阻塞 */
  getCharMemories:async function(){return ""},
  /* 读档 / 存档：整份状态存 ctx.storage，随 IB 备份走 */
  load:async function(){
    try{
      var sv=await CTX.storage.get(SAVE_KEY);
      return (sv&&sv.animals)?sv:null;
    }catch(e){return null}
  },
  save:function(data){
    try{
      var p=CTX.storage.set(SAVE_KEY,data);
      if(p&&p.catch)p.catch(function(){
        if(!_saveErrShown){_saveErrShown=true;toast("⚠️ 存档没写进去，留意一下本机存储空间")}
      });
    }catch(e){
      if(!_saveErrShown){_saveErrShown=true;toast("⚠️ 存档没写进去，留意一下本机存储空间")}
    }
  },
  /* 生成类任务（动物塑形 / 新物种 / 游客见闻 / 放风互动）：指定那位 TA 的 cfgId，用 TA 自己的 API */
  callGlobal:async function(opt){
    var txt=await AICall(joinMessages(opt&&opt.messages,true),(opt&&opt.cfgId)||"");
    return {content:txt};
  },
  /* 兼容保留：隐藏生成（不再用于相处模式——相处模式已经改成真实对话 ztSay） */
  callChar:async function(opt){
    var txt=await AICall(joinMessages(opt&&opt.messages,false),(opt&&opt.characterId)||"");
    return {content:txt};
  }
};

/* ============ 样式（唯一 id 的 <style>，全部选择器限定在 #cz-root 内） ============ */
var CSS_TEXT="#cz-root,#cz-root *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}\n#cz-root{\n  --green:#5a8f5a;--green-d:#446f47;--green-l:#eef3e3;\n  --ink:var(--o2tx,#6d5944);--muted:var(--o2tx2,#7d6a54);\n  --gold:#b3822e;--pink:#bd8585;--blue:#7fa896;\n  --card:var(--o2card,#fdfbf7);--line:var(--o2line,#e3d3c0);\n  --cz-in:var(--o2in,#ffffff);\n  --cz-paper:#faf6f0;--cz-bar:#fdfbf7;--cz-soft:#f4ecdf;--cz-on:#fff;\n  --cz-card84:rgba(253,251,247,.82);--cz-card93:rgba(250,246,240,.93);\n  --cz-cloud:#ffffff;--cz-track:#efe6d3;\n  --cz-goldbg:#fdf3e0;--cz-goldbd:#d4a03a;--cz-goldtx:#8a6a2f;--cz-goldtx2:#a06a10;--cz-goldline:#c9a86a;\n  --cz-green88:rgba(238,243,227,.88);--cz-biz88:rgba(247,236,212,.88);\n  --cz-guestbd:#e3c4b4;--cz-guestbg:#faf0e8;--cz-chipbd:rgba(189,133,133,.4);\n  --cz-plaid1:rgba(90,143,90,.055);--cz-plaid2:rgba(212,160,160,.05);\n  --cz-shadow:rgba(139,115,85,.08);--cz-btn-on:#ffffff;\n  --zz-grass:linear-gradient(180deg,#f4f8dd,#e4eecd);\n  --zz-forest:linear-gradient(180deg,#eaf4e0,#d6e8c8);\n  --zz-water:linear-gradient(180deg,#e0f1f9,#c9e5f3);\n  --zz-bird:linear-gradient(180deg,#f4eef9,#e8def5);\n  --zz-mystic:linear-gradient(180deg,#faeaf3,#f1ddf0);\n  position:absolute;inset:0;overflow:hidden;\n  font-family:Georgia,\"Times New Roman\",\"Songti SC\",\"STSong\",\"SimSun\",serif;color:var(--ink);\n  background-color:var(--cz-paper);\n  background-image:linear-gradient(var(--cz-plaid1) 1px,transparent 1px),linear-gradient(90deg,var(--cz-plaid1) 1px,transparent 1px),linear-gradient(var(--cz-plaid2) 1px,transparent 1px),linear-gradient(90deg,var(--cz-plaid2) 1px,transparent 1px);\n  background-size:18px 18px,18px 18px,18px 18px,18px 18px;background-position:0 0,0 0,9px 9px,9px 9px;\n}\nbody.theme-infernal #cz-root{\n  --green:#7fb37f;--green-d:#b4d9ae;--green-l:rgba(127,179,127,.18);\n  --gold:#e0b56a;--pink:#d99a9a;--blue:#8fc2b0;\n  --cz-in:#211e19;--cz-paper:#1a1815;--cz-bar:#201d18;--cz-soft:#2a251f;\n  --cz-card84:rgba(38,34,28,.86);--cz-card93:rgba(30,27,23,.94);\n  --cz-cloud:#26221c;--cz-track:#332d25;\n  --cz-goldbg:#33291a;--cz-goldbd:#a9854a;--cz-goldtx:#e6c17c;--cz-goldtx2:#eccb8a;--cz-goldline:#8f7340;\n  --cz-green88:rgba(46,66,46,.6);--cz-biz88:rgba(70,58,36,.65);\n  --cz-guestbd:#6b4f42;--cz-guestbg:#2b211b;--cz-chipbd:rgba(217,154,154,.32);\n  --cz-plaid1:rgba(160,200,150,.045);--cz-plaid2:rgba(220,170,170,.035);\n  --cz-shadow:rgba(0,0,0,.3);\n  --zz-grass:linear-gradient(180deg,#242a1a,#1e2416);\n  --zz-forest:linear-gradient(180deg,#1f2819,#182114);\n  --zz-water:linear-gradient(180deg,#15242d,#101c24);\n  --zz-bird:linear-gradient(180deg,#221a2a,#1a1420);\n  --zz-mystic:linear-gradient(180deg,#281a27,#1f1420);\n}\n#cz-root #cz-app{position:absolute;inset:0;display:flex;flex-direction:column}\n#cz-root #hud{flex:0 0 auto;display:flex;gap:6px;align-items:center;padding:10px 14px 4px;flex-wrap:wrap}\n#cz-root #hud.hide{display:none}\n#cz-root .pill{background:var(--card);border:1px solid var(--line);border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;display:flex;gap:3px;align-items:center;box-shadow:0 2px 5px var(--cz-shadow)}\n#cz-root #screen{flex:1 1 auto;overflow-y:auto;overflow-x:hidden;padding:8px 14px 96px;-webkit-overflow-scrolling:touch}\n#cz-root #tabs{position:absolute;left:0;right:0;bottom:0;display:flex;background:var(--cz-bar);border-top:1px solid var(--line);padding:8px 10px;z-index:30}\n#cz-root #tabs.hide{display:none}\n#cz-root #tabs button{flex:1;border:0;background:none;font-size:12px;color:var(--muted);display:flex;flex-direction:column;gap:2px;align-items:center;padding:6px 0;border-radius:12px;font-family:inherit;cursor:pointer}\n#cz-root #tabs button .ico{font-size:22px;line-height:1}\n#cz-root #tabs button.on{color:var(--green-d);background:var(--green-l);font-weight:700}\n#cz-root .title{font-size:24px;font-weight:800;color:var(--green-d);margin:14px 0 6px}\n#cz-root .title.bigtitle{font-size:34px;letter-spacing:3px;margin:6px 0 0}\n#cz-root .ent{font-size:10px;font-style:italic;letter-spacing:2.5px;color:var(--muted);margin:3px 0 2px}\n#cz-root .vine{display:block;width:215px;height:18px;margin:8px auto 2px;background:url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 210 18'><path d='M3 9 C 40 2 75 15 105 9 C 135 3 170 15 207 9' fill='none' stroke='%235a8f5a' stroke-width='1.2' stroke-linecap='round' opacity='.65'/><ellipse cx='35' cy='6' rx='4' ry='1.8' fill='%235a8f5a' transform='rotate(-25 35 6)' opacity='.75'/><ellipse cx='70' cy='12' rx='4' ry='1.8' fill='%235a8f5a' transform='rotate(25 70 12)' opacity='.75'/><ellipse cx='140' cy='6' rx='4' ry='1.8' fill='%235a8f5a' transform='rotate(-25 140 6)' opacity='.75'/><ellipse cx='175' cy='12' rx='4' ry='1.8' fill='%235a8f5a' transform='rotate(25 175 12)' opacity='.75'/><circle cx='105' cy='9' r='2.2' fill='%23d4a0a0'/><circle cx='102.6' cy='6.4' r='1.3' fill='%23d4a0a0'/><circle cx='107.4' cy='6.4' r='1.3' fill='%23d4a0a0'/><circle cx='102.6' cy='11.6' r='1.3' fill='%23d4a0a0'/><circle cx='107.4' cy='11.6' r='1.3' fill='%23d4a0a0'/></svg>\") center/contain no-repeat}\n#cz-root .sub{color:var(--muted);font-size:13px;line-height:1.7;margin-bottom:14px}\n#cz-root .btn{display:block;width:-moz-fit-content;width:-webkit-fit-content;width:fit-content;border:0;border-radius:999px;background:var(--green);color:var(--cz-btn-on);font-size:14px;font-weight:700;padding:10px 28px;margin:10px auto;font-family:inherit;box-shadow:0 4px 14px rgba(90,143,90,.3);cursor:pointer}\n#cz-root .btn:active{transform:scale(.97)}\n#cz-root .btn.ghost{background:var(--card);color:var(--green-d);border:1.5px solid var(--green);box-shadow:0 2px 8px var(--cz-shadow)}\n#cz-root .btn:disabled{opacity:.45}\n#cz-root .btn.small{width:auto;display:inline-block;padding:7px 14px;font-size:13px;margin:0}\n#cz-root .card{position:relative;background:var(--cz-card84);border:0;border-radius:20px;padding:12px;margin-bottom:10px}\n#cz-root .card::before{content:\"\";position:absolute;inset:-7px;background:linear-gradient(135deg,rgba(90,143,90,.15),rgba(212,160,160,.14) 45%,rgba(245,215,95,.14));filter:blur(9px);border-radius:26px;z-index:-1}\n#cz-root .acard{display:flex;gap:12px;align-items:center;cursor:pointer}\n#cz-root .acard:active{background:var(--cz-soft)}\n#cz-root .avt{flex:0 0 auto;width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:34px;overflow:hidden}\n#cz-root .avt.big{width:100px;height:100px;font-size:56px;margin:0 auto}\n#cz-root .avt img{width:100%;height:100%;object-fit:cover}\n#cz-root .acard .info{flex:1;min-width:0}\n#cz-root .aname{font-weight:800;font-size:16px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}\n#cz-root .atag{font-size:11px;background:var(--green-l);color:var(--green-d);border-radius:999px;padding:2px 8px;font-weight:600}\n#cz-root .stats{margin-top:7px;display:flex;flex-direction:column;gap:5px}\n#cz-root .stline{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--muted)}\n#cz-root .stline .lb{width:44px;flex:0 0 auto;white-space:nowrap}\n#cz-root .stline b{width:30px;text-align:right;font-size:11px;color:var(--ink)}\n#cz-root .bar{flex:1;height:8px;background:var(--cz-track);border-radius:99px;overflow:hidden}\n#cz-root .bar i{display:block;height:100%;border-radius:99px;transition:width .3s}\n#cz-root .b-love i{background:#d46a6a}\n#cz-root .b-mood i{background:#bd9ec9}\n#cz-root .b-clean i{background:var(--blue)}\n#cz-root .b-full i{background:#d9a441}\n#cz-root .mood{font-size:12px;margin-top:6px;color:var(--muted)}\n#cz-root .sel-card{display:flex;gap:10px;align-items:center;cursor:pointer;border:2px solid var(--line)}\n#cz-root .sel-card.picked{border-color:var(--green);background:var(--green-l)}\n#cz-root .sel-card .avt{width:48px;height:48px;font-size:26px}\n#cz-root .sel-card img{width:48px;height:48px;border-radius:50%;object-fit:cover}\n#cz-root .mark{margin-left:auto;font-size:20px;width:28px;height:28px;border-radius:50%;background:var(--cz-track);display:flex;align-items:center;justify-content:center;flex:0 0 auto}\n#cz-root .sel-card.picked .mark{background:var(--green);color:#fff}\n#cz-root .sec{font-weight:800;font-size:15px;margin:16px 0 8px;display:flex;align-items:center;gap:6px}\n#cz-root .chips{display:flex;gap:8px;flex-wrap:wrap}\n#cz-root .chip{border:1.5px solid var(--cz-chipbd);background:var(--card);color:var(--ink);border-radius:999px;padding:8px 12px;font-size:13px;font-weight:600;display:flex;gap:5px;align-items:center;font-family:inherit;cursor:pointer}\n#cz-root .chip:disabled{opacity:.4}\n#cz-root .chip:active{background:var(--green-l)}\n#cz-root .chip.lockchip{opacity:.55}\n#cz-root .row{display:flex;align-items:center;gap:10px}\n#cz-root .row .ico{font-size:30px;width:44px;text-align:center;flex:0 0 auto}\n#cz-root .row .mid{flex:1;min-width:0}\n#cz-root .nm{font-weight:700;font-size:14px}\n#cz-root .ds{font-size:11px;color:var(--muted);line-height:1.5}\n#cz-root .own{font-size:11px;color:var(--green-d)}\n#cz-root .stars{color:var(--gold);font-size:13px;letter-spacing:2px}\n#cz-root .log-item{border:1px solid var(--cz-chipbd);padding:8px 12px;margin-bottom:8px;background:var(--card);border-radius:14px}\n#cz-root .log-item .t{font-size:12px;font-weight:700}\n#cz-root .log-item .d{font-size:12px;color:var(--muted);line-height:1.6}\n#cz-root .guest{background:var(--cz-cloud);border:1px solid transparent;border-radius:12px;padding:9px 11px;margin-bottom:8px;font-size:13px;line-height:1.6}\n#cz-root .guest .who{font-weight:700;color:var(--green-d)}\n#cz-root .guest.bad{border-color:var(--cz-guestbd);background:var(--cz-guestbg)}\n#cz-root .zonecard{position:relative;display:flex;gap:12px;align-items:center;background:var(--cz-card84);border:0;border-radius:20px;padding:14px;margin-bottom:10px;cursor:pointer}\n#cz-root .zonecard::before{content:\"\";position:absolute;inset:-7px;background:linear-gradient(135deg,rgba(212,160,160,.16),rgba(245,215,95,.13) 55%,rgba(90,143,90,.13));filter:blur(9px);border-radius:26px;z-index:-1}\n#cz-root .zonecard:active{background:var(--cz-soft)}\n#cz-root .zonecard .zemoji{font-size:38px;width:56px;height:56px;border-radius:18px;border:1px solid var(--cz-chipbd);display:flex;align-items:center;justify-content:center;flex:0 0 auto}\n#cz-root .zres{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px}\n#cz-root .zres span{font-size:11px;background:var(--green-l);color:var(--green-d);border-radius:8px;padding:2px 8px}\n#cz-root .qitem{display:flex;gap:8px;background:var(--cz-cloud);border-radius:10px;padding:9px 11px;margin-bottom:8px;font-size:12px;line-height:1.6}\n#cz-root .qitem.done{opacity:.55}\n#cz-root #modalWrap{position:absolute;inset:0;background:rgba(20,16,10,.55);display:none;align-items:center;justify-content:center;z-index:80;padding:20px}\n#cz-root #modalWrap.show{display:flex}\n#cz-root #modalBox{position:relative;background:var(--cz-card93);color:var(--ink);border:0;border-radius:22px;max-height:86%;width:100%;max-width:400px;overflow-y:auto;padding:16px 18px 18px}\n#cz-root #modalBox::after{content:\"\";position:absolute;inset:-7px;background:linear-gradient(135deg,rgba(90,143,90,.14),rgba(212,160,160,.15) 50%,rgba(245,215,95,.13));filter:blur(10px);border-radius:28px;z-index:-1}\n#cz-root .vn{position:absolute;inset:0;background:linear-gradient(180deg,#33452f 0%,#243422 55%,#1a2718 100%);z-index:70;display:none;flex-direction:column;padding:10px 14px 12px;color:#fff}\n#cz-root .vn.show{display:flex}\n#cz-root .vnhead{display:flex;gap:10px;align-items:center;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.15);border-radius:14px;padding:8px 12px;color:#fff}\n#cz-root .vnhead .vavt{width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:24px;overflow:hidden;flex:0 0 auto}\n#cz-root .vnhead .vavt img{width:100%;height:100%;object-fit:cover}\n#cz-root .vnhead .nm{font-weight:800;font-size:15px}\n#cz-root .vnhead .st{font-size:11px;opacity:.85;margin-top:2px}\n#cz-root .vnback{margin-left:auto;background:rgba(255,255,255,.18);border:0;color:#fff;border-radius:10px;padding:6px 12px;font-family:inherit;font-size:12px;cursor:pointer}\n#cz-root .vnscene{flex:1;overflow-y:auto;display:flex;flex-direction:column;justify-content:flex-end;padding:14px 2px;-webkit-overflow-scrolling:touch}\n#cz-root .actline{text-align:center;color:#e8e2cf;font-size:13px;font-style:italic;line-height:1.8;margin:9px 4px;text-shadow:0 1px 2px rgba(0,0,0,.45)}\n#cz-root .vnbub{max-width:82%;padding:9px 13px;border-radius:15px;font-size:14px;line-height:1.7;margin-bottom:10px;background:rgba(255,255,255,.95);color:#4d4030;box-shadow:0 2px 8px rgba(0,0,0,.25);white-space:pre-wrap;word-break:break-word}\n#cz-root .vnbub .who{font-size:10px;color:#8a7a66;margin-bottom:2px}\n#cz-root .vnbub.me{margin-left:auto;background:#5a8f5a;color:#fff}\n#cz-root .vnfoot{flex:0 0 auto}\n#cz-root .vnacts{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}\n#cz-root .vnacts button{border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;border-radius:12px;padding:9px 12px;font-size:13px;font-family:inherit;cursor:pointer}\n#cz-root .vnacts button:active{background:rgba(255,255,255,.28)}\n#cz-root .vnrow{display:flex;gap:8px}\n#cz-root .vnrow input{flex:1;min-width:0;border-radius:12px;border:0;padding:11px 13px;font-size:14px;font-family:inherit;background:#fff;color:#4d4030}\n#cz-root #toast{position:absolute;left:50%;transform:translateX(-50%);bottom:104px;background:rgba(60,48,36,.94);color:#fff;font-size:13px;padding:9px 16px;border-radius:99px;z-index:99;opacity:0;transition:opacity .25s;pointer-events:none;max-width:86%;text-align:center;line-height:1.5}\n#cz-root #toast.show{opacity:1}\n#cz-root #loading{position:absolute;inset:0;background:var(--cz-card93);z-index:90;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:30px;text-align:center;color:var(--ink)}\n#cz-root #loading.show{display:flex}\n#cz-root #loading .lemo{font-size:54px;animation:czbob 1.2s ease-in-out infinite}\n#cz-root #loading .ltxt{font-size:14px;color:var(--muted);line-height:1.7;max-width:280px}\n@keyframes czbob{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}\n#cz-root .empty{text-align:center;color:var(--muted);padding:40px 10px;font-size:14px;line-height:1.8}\n#cz-root .note{font-size:11px;color:var(--muted);line-height:1.6;margin-top:6px}\n#cz-root .zdeco{display:block;width:86%;height:26px;margin:10px auto 14px;background:center/contain no-repeat}\n#cz-root .zd-grass{background-image:url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 210 22'><g fill='none' stroke='%235a8f5a' stroke-width='1.3' stroke-linecap='round' opacity='.65'><path d='M22 20 C24 12 23 8 21 4'/><path d='M24 20 C29 14 34 11 40 9'/><path d='M22 20 C17 15 12 13 6 12'/><path d='M92 20 C94 13 93 9 91 5'/><path d='M94 20 C99 15 104 12 110 10'/><path d='M92 20 C87 15 82 13 76 12'/><path d='M162 20 C164 13 163 9 161 5'/><path d='M164 20 C169 15 174 12 180 10'/><path d='M162 20 C157 15 152 13 146 12'/></g><circle cx='60' cy='13.5' r='2.4' fill='%23d4a0a0'/><circle cx='57.6' cy='11' r='1.4' fill='%23d4a0a0'/><circle cx='62.4' cy='11' r='1.4' fill='%23d4a0a0'/><circle cx='57.6' cy='16' r='1.4' fill='%23d4a0a0'/><circle cx='62.4' cy='16' r='1.4' fill='%23d4a0a0'/><circle cx='128' cy='13' r='2.1' fill='%23f5d75f'/><circle cx='125.8' cy='10.7' r='1.25' fill='%23f5d75f'/><circle cx='130.2' cy='10.7' r='1.25' fill='%23f5d75f'/><circle cx='125.8' cy='15.3' r='1.25' fill='%23f5d75f'/><circle cx='130.2' cy='15.3' r='1.25' fill='%23f5d75f'/></svg>\")}\n#cz-root .zd-forest{background-image:url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 210 22'><path d='M26 20 L35 4 L44 20 Z' fill='%237ea77e' opacity='.5'/><path d='M29.5 20 L35 9.5 L40.5 20 Z' fill='%235a8f5a' opacity='.45'/><path d='M168 20 L176 6 L184 20 Z' fill='%237ea77e' opacity='.45'/><path d='M170.5 20 L176 10.5 L181.5 20 Z' fill='%235a8f5a' opacity='.4'/><path d='M118 19 a6.5 6.5 0 0 1 13 0 Z' fill='%23bd8585' opacity='.7'/><rect x='122.5' y='19' width='4' height='3' rx='1.5' fill='%23ede0cf'/><circle cx='121' cy='15.5' r='.9' fill='%23faf6f0'/><circle cx='125' cy='14.5' r='.9' fill='%23faf6f0'/><circle cx='128' cy='16.5' r='.9' fill='%23faf6f0'/><g fill='none' stroke='%235a8f5a' stroke-width='1.1' stroke-linecap='round' opacity='.5'><path d='M62 20 C66 14 72 12 78 11'/><path d='M62 20 C67 16 73 15 78 15'/><path d='M96 20 C100 15 105 13 110 12'/></g></svg>\")}\n#cz-root .zd-water{background-image:url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 210 22'><path d='M6 12 q7 -6 14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0' fill='none' stroke='%237fa896' stroke-width='1.3' stroke-linecap='round' opacity='.6'/><path d='M26 18 q7 -5 14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0' fill='none' stroke='%237fa896' stroke-width='1.1' stroke-linecap='round' opacity='.35'/><circle cx='46' cy='6' r='2' fill='none' stroke='%237fa896' stroke-width='1' opacity='.55'/><circle cx='106' cy='4.5' r='2.6' fill='none' stroke='%237fa896' stroke-width='1' opacity='.45'/><circle cx='166' cy='7' r='1.7' fill='none' stroke='%237fa896' stroke-width='1' opacity='.55'/></svg>\")}\n#cz-root .zd-bird{background-image:url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 210 22'><g fill='none' stroke='%238b7355' stroke-linecap='round'><path d='M28 11 q6 -7 12 0 q6 -7 12 0' stroke-width='1.3' opacity='.65'/><path d='M96 7 q5 -6 10 0 q5 -6 10 0' stroke-width='1.1' opacity='.5'/><path d='M152 12 q5 -6 10 0 q5 -6 10 0' stroke-width='1.2' opacity='.55'/><path d='M62 19 q7 4 14 0 q7 -4 14 0' stroke-width='1' opacity='.28'/></g><ellipse cx='182' cy='5.5' rx='4.5' ry='2' fill='%23d4a0a0' opacity='.5' transform='rotate(-28 182 5.5)'/><path d='M182 4.5 L182 8.5' stroke='%23faf6f0' stroke-width='.7' opacity='.8'/></svg>\")}\n#cz-root .zd-mystic{background-image:url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 210 22'><path d='M62 2 A9.5 9.5 0 1 0 71.5 14.5 A7.6 7.6 0 1 1 62 2 Z' fill='%23bd9ec9' opacity='.5'/><path d='M104 4 L105.7 8.3 L110 10 L105.7 11.7 L104 16 L102.3 11.7 L98 10 L102.3 8.3 Z' fill='%23b3822e' opacity='.6'/><path d='M140 6.5 L141 8.5 L143 9.5 L141 10.5 L140 12.5 L139 10.5 L137 9.5 L139 8.5 Z' fill='%235a8f5a' opacity='.6'/><path d='M168 11 L168.8 12.8 L170.6 13.6 L168.8 14.4 L168 16.2 L167.2 14.4 L165.4 13.6 L167.2 12.8 Z' fill='%23bd8585' opacity='.6'/><circle cx='90' cy='16' r='1' fill='%23b3822e' opacity='.5'/><circle cx='130' cy='5' r='.9' fill='%235a8f5a' opacity='.5'/><circle cx='158' cy='17' r='.9' fill='%23bd9ec9' opacity='.5'/></svg>\")}\n#cz-root .kao{font-size:13px;color:var(--muted);letter-spacing:2px;margin-top:2px}\n#cz-root .vmtop{position:relative;background:var(--cz-green88);border:0;border-radius:20px;padding:12px 12px 10px;color:var(--green-d);text-align:center;margin-bottom:8px}\n#cz-root .vmtop::before{content:\"\";position:absolute;inset:-7px;background:linear-gradient(135deg,rgba(90,143,90,.2),rgba(212,160,160,.12));filter:blur(9px);border-radius:26px;z-index:-1}\n#cz-root .vwrap{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}\n#cz-root .slot{background:var(--card);border:1.5px solid var(--line);border-radius:16px;padding:10px 4px;text-align:center;position:relative;cursor:pointer;font-family:inherit;color:var(--ink)}\n#cz-root .slot:active{transform:scale(.96)}\n#cz-root .slot.selq{border-color:var(--green);background:var(--green-l)}\n#cz-root .slot.off{opacity:.4;pointer-events:none}\n#cz-root .slot .se{font-size:28px}\n#cz-root .slot .sn{font-size:12px;font-weight:700;margin-top:4px}\n#cz-root .slot .sp{font-size:11px;color:var(--gold);font-weight:800;margin-top:2px}\n#cz-root .slot .sk{font-size:10px;color:var(--muted);margin-top:1px;line-height:1.4}\n#cz-root .cartn{position:absolute;top:-7px;right:-7px;background:var(--pink);color:#fff;border-radius:99px;min-width:20px;height:20px;font-size:11px;display:flex;align-items:center;justify-content:center;font-weight:800;box-shadow:0 2px 6px rgba(0,0,0,.2)}\n#cz-root #cartbar{position:absolute;left:12px;right:12px;bottom:78px;background:#446f47;color:#fff;border-radius:16px;padding:9px 12px;display:flex;align-items:center;gap:8px;z-index:40;box-shadow:0 8px 20px rgba(31,87,48,.4);font-size:14px;font-weight:700}\n#cz-root .welwrap{position:relative;text-align:center;padding-top:16px}\n#cz-root .welf{position:absolute;font-size:24px;opacity:.5;animation:czfl 3.6s ease-in-out infinite}\n@keyframes czfl{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}\n#cz-root .sechd{display:flex;align-items:center;gap:8px;width:100%;background:var(--cz-cloud);border:1.5px solid var(--line);border-radius:14px;padding:13px 14px;font-family:inherit;font-size:15px;font-weight:800;color:var(--ink);margin:12px 0 0;cursor:pointer;text-align:left}\n#cz-root .sechd .hint{font-size:11px;color:var(--muted);font-weight:400;margin-left:auto}\n#cz-root .sechd .arw{transition:transform .2s;font-size:12px;color:var(--muted)}\n#cz-root .sechd.opensec{border-color:var(--green);background:var(--green-l)}\n#cz-root .sechd.opensec .arw{transform:rotate(180deg)}\n#cz-root .secbody{display:none;margin:8px 0 0}\n#cz-root .secbody.opensec{display:block}\n#cz-root .cartdec{position:absolute;top:-7px;left:-7px;background:var(--cz-cloud);color:var(--pink);border:2px solid var(--pink);border-radius:99px;width:22px;height:22px;font-size:14px;line-height:1;display:flex;align-items:center;justify-content:center;font-weight:800;font-family:inherit;padding:0;cursor:pointer}\n#cz-root .biztop{position:relative;background:var(--cz-biz88);border:0;border-radius:20px;padding:12px 12px 10px;color:var(--cz-goldtx);text-align:center;margin-bottom:8px}\n#cz-root .biztop::before{content:\"\";position:absolute;inset:-7px;background:linear-gradient(135deg,rgba(245,215,95,.22),rgba(212,160,160,.14));filter:blur(9px);border-radius:26px;z-index:-1}\n#cz-root .tkcard{flex:1;border:2px solid var(--line);border-radius:14px;padding:10px 4px;text-align:center;background:var(--cz-cloud);cursor:pointer;font-family:inherit;color:var(--ink)}\n#cz-root input[type=range]{-webkit-appearance:none;appearance:none;height:26px;background:transparent;margin:6px 0}\n#cz-root input[type=range]::-webkit-slider-runnable-track{height:8px;border-radius:99px;background:linear-gradient(90deg,var(--green-l),var(--cz-goldbg));border:1px solid var(--cz-chipbd)}\n#cz-root input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:var(--green);border:2px solid var(--cz-paper);box-shadow:0 2px 6px rgba(90,143,90,.4);margin-top:-7px}\n#cz-root input[type=range]::-moz-range-track{height:8px;border-radius:99px;background:linear-gradient(90deg,var(--green-l),var(--cz-goldbg));border:1px solid var(--cz-chipbd)}\n#cz-root input[type=range]::-moz-range-thumb{width:20px;height:20px;border-radius:50%;background:var(--green);border:2px solid var(--cz-paper);box-shadow:0 2px 6px rgba(90,143,90,.4)}\n#cz-root .halfstar{font-style:normal;background:linear-gradient(90deg,var(--gold) 50%,var(--cz-track) 50%);-webkit-background-clip:text;background-clip:text;color:transparent}\n#cz-root .tkcard.on{border-color:var(--gold);background:var(--cz-goldbg);box-shadow:0 4px 10px rgba(232,161,58,.25)}\n#cz-root .rptop{position:relative;background:var(--cz-green88);border:0;border-radius:20px;padding:14px 14px 12px;color:var(--green-d);text-align:center;margin-bottom:8px}\n#cz-root .rptop::before{content:\"\";position:absolute;inset:-7px;background:linear-gradient(135deg,rgba(90,143,90,.2),rgba(245,215,95,.14));filter:blur(9px);border-radius:26px;z-index:-1}\n#cz-root .rpnum{font-size:26px;font-weight:800;margin-top:2px}\n#cz-root .rpline{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);padding:7px 2px;border-bottom:1px dashed var(--line)}\n#cz-root .rpline:last-child{border-bottom:0}\n#cz-root .vnart{flex:0 0 auto;text-align:center;padding:8px 0 0}\n#cz-root .vnart img{max-height:32vh;max-width:84%;filter:drop-shadow(0 10px 24px rgba(0,0,0,.5));border-radius:12px}\n#cz-root .ckc{border:1.5px solid var(--cz-chipbd);border-radius:14px;padding:8px 2px;text-align:center;background:var(--card);font-size:11px;color:var(--ink)}\n#cz-root .ckc .ce{font-size:22px}\n#cz-root .ckc.done{opacity:.5}\n#cz-root .ckc.today{border-color:var(--gold);background:var(--cz-goldbg);box-shadow:0 4px 12px rgba(232,161,58,.3);animation:czckp 1.6s ease-in-out infinite}\n@keyframes czckp{0%,100%{transform:scale(1)}50%{transform:scale(1.04)}}\n#cz-root .ckgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}\n#cz-root .orbbar{display:flex;justify-content:space-around;margin:14px 0 2px}\n#cz-root .orb{display:flex;flex-direction:column;align-items:center;gap:4px;font-family:inherit;border:0;background:none;padding:0;cursor:pointer}\n#cz-root .orb .ob{width:58px;height:58px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:26px;border:2px solid var(--cz-chipbd);background:var(--card);box-shadow:0 3px 10px var(--cz-shadow)}\n#cz-root .orb:active .ob{transform:scale(.94)}\n#cz-root .orb.on .ob{border-color:var(--green);background:var(--green-l)}\n#cz-root .orb .ot{font-size:11px;font-weight:700;color:var(--muted)}\n#cz-root .orb.on .ot{color:var(--green-d)}\n#cz-root .orbbody{display:none;margin:10px 0 0}\n#cz-root .orbbody.open{display:block}\n#cz-root .vnthink{display:flex;align-items:center;gap:7px;color:#ffd98a;font-size:12px;padding:2px 2px 8px}\n#cz-root .vnthink i{width:10px;height:10px;border:2px solid rgba(255,255,255,.35);border-top-color:#ffd98a;border-radius:50%;animation:czspin 1s linear infinite;flex:0 0 auto}\n@keyframes czspin{to{transform:rotate(360deg)}}\n#cz-root .vnacts button:disabled{opacity:.35}\n#cz-root .vnrow input:disabled{opacity:.55}\n#cz-root .vnselbar{display:flex;gap:6px;align-items:center;background:rgba(255,255,255,.14);border:1px dashed rgba(255,217,138,.55);border-radius:12px;padding:6px 10px;margin-bottom:8px;color:#ffd98a;font-size:12px}\n#cz-root .vnselbar .vnmini{border:0;background:rgba(255,255,255,.16);color:#fff;border-radius:8px;padding:5px 9px;font-family:inherit;font-size:11px;margin-left:auto;cursor:pointer}\n#cz-root .vnselbar .vnmini:first-of-type{margin-left:auto}\n#cz-root .vnselbar .vnmini+.vnmini{margin-left:6px}\n#cz-root .vnselrow{display:flex;gap:7px;align-items:flex-start;padding:2px 0;border-radius:10px;cursor:pointer}\n#cz-root .vnselrow .vnseldot{flex:0 0 auto;width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,255,255,.45);background:rgba(0,0,0,.18);color:#fff;font-size:12px;display:flex;align-items:center;justify-content:center;margin-top:6px}\n#cz-root .vnselrow.on .vnseldot{background:#5a8f5a;border-color:#fff}\n#cz-root .vnselrow .actline{flex:1}\n#cz-root .vnselrow .vnbub{max-width:76%}\n#cz-root .cz-in{width:100%;border:1.5px solid var(--line);background:var(--cz-in);color:var(--ink);border-radius:12px;padding:10px 12px;font-family:inherit;font-size:14px;margin:8px 0;outline:none}\n#cz-root .cz-in:focus{border-color:var(--green)}\n#cz-root .cz-tools{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}\n#cz-root .cz-seg{display:block}\n\n#cz-root .care-say{margin:10px 0 0;padding:10px 12px;border-radius:14px 14px 14px 4px;background:var(--card);border:1px solid var(--line);font-size:13px;line-height:1.8;color:var(--ink);box-shadow:0 2px 8px rgba(0,0,0,.05);text-align:left}\n#cz-root .care-say[hidden]{display:none}\n#cz-root .care-say b{display:block;font-size:12px;color:var(--muted);margin-bottom:2px}";

/* ============ 基础数据 ============ */
var ZONES=[
  {key:"grass", name:"草原区", emoji:"🌾", desc:"风吹草低，适合喜欢开阔地的毛孩子", bg:"#e9edc6"},
  {key:"forest",name:"森林区", emoji:"🌲", desc:"树影婆娑，安静的林间住客在这里安家", bg:"#d8e8cf"},
  {key:"water", name:"海洋馆", emoji:"🌊", desc:"水波荡漾，鳞光闪闪的蓝色世界", bg:"#d3e7f2"},
  {key:"bird",  name:"飞鸟馆", emoji:"🕊️", desc:"高高的巢台与横木，翅膀的主人住在这里", bg:"#eee7f4"},
  {key:"mystic",name:"奇幻谷", emoji:"✨", desc:"传说生物的专属领地，普通动物园可没有", bg:"#f6e3ec"}
];
var ANIMALS={
  "猫":{e:"🐱",zone:"forest",size:"小",cry:"喵"},"狗":{e:"🐶",zone:"grass",size:"中",cry:"汪"},
  "狼":{e:"🐺",zone:"forest",size:"大",cry:"嗷呜"},"狐狸":{e:"🦊",zone:"forest",size:"中",cry:"咕嘤"},
  "兔子":{e:"🐰",zone:"forest",size:"小",cry:"咕"},"棕熊":{e:"🐻",zone:"forest",size:"大",cry:"吼"},
  "熊猫":{e:"🐼",zone:"forest",size:"大",cry:"咩"},"老虎":{e:"🐯",zone:"grass",size:"大",cry:"嗷"},
  "狮子":{e:"🦁",zone:"grass",size:"大",cry:"吼嗷"},"企鹅":{e:"🐧",zone:"water",size:"小",cry:"嘎"},
  "水獭":{e:"🦦",zone:"water",size:"小",cry:"啾啾"},"海豹":{e:"🦭",zone:"water",size:"中",cry:"嗷哦"},
  "小鹿":{e:"🦌",zone:"forest",size:"中",cry:"呦"},"绵羊":{e:"🐑",zone:"grass",size:"中",cry:"咩"},
  "仓鼠":{e:"🐹",zone:"forest",size:"小",cry:"吱"},"松鼠":{e:"🐿️",zone:"forest",size:"小",cry:"咕"},
  "考拉":{e:"🐨",zone:"forest",size:"小",cry:"嗬"},"鹦鹉":{e:"🦜",zone:"bird",size:"小",cry:"啾"},
  "猫头鹰":{e:"🦉",zone:"bird",size:"小",cry:"咕"},"乌龟":{e:"🐢",zone:"water",size:"小",cry:"呜"},
  "小丑鱼":{e:"🐠",zone:"water",size:"小",cry:"啵"},
  "鲨鱼":{e:"🦈",zone:"water",size:"大",cry:"……"},"章鱼":{e:"🐙",zone:"water",size:"中",cry:"噗噜"},
  "独角兽":{e:"🦄",zone:"mystic",size:"大",cry:"叮铃"},
  "斑马":{e:"🦓",zone:"grass",size:"中",cry:"嘶"},"大象":{e:"🐘",zone:"grass",size:"大",cry:"哞"},
  "犀牛":{e:"🦏",zone:"grass",size:"大",cry:"哼"},"袋鼠":{e:"🦘",zone:"grass",size:"中",cry:"咕噜"},
  "田鼠":{e:"🐭",zone:"grass",size:"小",cry:"吱吱"},
  "刺猬":{e:"🦔",zone:"forest",size:"小",cry:"唧"},"浣熊":{e:"🦝",zone:"forest",size:"中",cry:"噜"},
  "河狸":{e:"🦫",zone:"forest",size:"中",cry:"咔"},"树懒":{e:"🦥",zone:"forest",size:"小",cry:"吖"},
  "小熊猫":{e:"🐼",zone:"forest",size:"小",cry:"唧唧"},
  "海豚":{e:"🐬",zone:"water",size:"中",cry:"咻"},"鲸鱼":{e:"🐳",zone:"water",size:"大",cry:"嗡"},
  "鳄鱼":{e:"🐊",zone:"water",size:"大",cry:"嘶"},
  "孔雀":{e:"🦚",zone:"bird",size:"大",cry:"啊哦"},"天鹅":{e:"🦢",zone:"bird",size:"大",cry:"欧"},
  "鸭子":{e:"🦆",zone:"bird",size:"中",cry:"嘎嘎"},"老鹰":{e:"🦅",zone:"bird",size:"大",cry:"啸"},
  "丹顶鹤":{e:"🕊️",zone:"bird",size:"大",cry:"喽"},"火烈鸟":{e:"🦩",zone:"bird",size:"中",cry:"嘎嗯"},
  "鹈鹕":{e:"🕊️",zone:"bird",size:"大",cry:"吼嗷"},"白鹭":{e:"🦢",zone:"bird",size:"中",cry:"呱"},
  "夜鹭":{e:"🐦",zone:"bird",size:"中",cry:"呱"},
  "长颈鹿":{e:"🦒",zone:"grass",size:"大",cry:"哞"},"北极熊":{e:"🐻‍❄️",zone:"water",size:"大",cry:"嗷呜"},
  "猞猁":{e:"🐈‍⬛",zone:"forest",size:"中",cry:"喵嗷"},"斑羚":{e:"🐐",zone:"grass",size:"中",cry:"咩"},
  "龙":{e:"🐉",zone:"mystic",size:"大",cry:"隆"},"霸王龙":{e:"🦖",zone:"mystic",size:"大",cry:"嗷"},
  "雷龙":{e:"🦕",zone:"mystic",size:"大",cry:"昂"},"火蜥蜴":{e:"🦎",zone:"mystic",size:"中",cry:"咝"},
  "应龙":{e:"🐉",zone:"mystic",size:"大",cry:"隆"},"貔貅":{e:"🦁",zone:"mystic",size:"中",cry:"吼噜"},
  "凤凰":{e:"🔥",zone:"mystic",size:"大",cry:"清鸣"},"麒麟":{e:"🦌",zone:"mystic",size:"大",cry:"呦鸣"},
  "青龙":{e:"🐉",zone:"mystic",size:"大",cry:"吟"},"朱雀":{e:"🔥",zone:"mystic",size:"大",cry:"清啸"},
  "白虎":{e:"🐯",zone:"mystic",size:"大",cry:"啸"},"玄武":{e:"🐢",zone:"mystic",size:"大",cry:"低鸣"},
  "天狗":{e:"👺",zone:"mystic",size:"中",cry:"吠"},"九尾狐":{e:"🦊",zone:"mystic",size:"中",cry:"铃音"},
  "月兔":{e:"🐰",zone:"mystic",size:"小",cry:"铃"},"狮鹫":{e:"🦅",zone:"mystic",size:"大",cry:"唳"},
  "羽蛇":{e:"🐍",zone:"mystic",size:"中",cry:"嘶鸣"},"天马":{e:"🐴",zone:"mystic",size:"大",cry:"嘶"},
  "地狱犬":{e:"🐕",zone:"mystic",size:"大",cry:"嗥"},"座狼":{e:"🐺",zone:"mystic",size:"大",cry:"嗥"},
  "翼龙":{e:"🦅",zone:"mystic",size:"大",cry:"唳鸣"}
};
var KAO={
  "猫":"(=^･ω･^=)","狗":"(ฅ´ω`ฅ)","狼":"(˘ω˘)","狐狸":"(¬‿¬)","兔子":"(´・ω・`)","棕熊":"ʕ•ᴥ•ʔ",
  "熊猫":"(=•ᴥ•=)","老虎":"(=`ω´=)","狮子":"(ง`ω´)ง","企鹅":"<<˙ω˙>>","水獭":"(˶ᵕᵕ˶)","海豹":"(´ω`)",
  "小鹿":"(•ᴗ•)","绵羊":"(´◡`)","仓鼠":"(∪◡∪)zzz","松鼠":"(•˙‿˙•)","考拉":"(˘◡˘)",
  "鹦鹉":"ヾ(•ω•`)o","猫头鹰":"(⌒‿⌒)","乌龟":"(•‿•)",
  "章鱼":"(・∀・)","独角兽":"✧(◕‿◕)✧",
  "田鼠":"(っ˘ω˘ς)","斑马":"ζ(≡ω≡)","大象":"(´・(ェ)・`)","犀牛":"(⌐■_■)","袋鼠":"(c˘ω˘)c",
  "刺猬":"(●ᴥ●)","浣熊":"(◐ω◐)","河狸":"(*ΦωΦ*)","树懒":"(´-ω-`)","小熊猫":"(=⌒‿‿⌒=)",
  "海豚":"(≧▽≦)","鲸鱼":"(´▽`)","鳄鱼":"(￢_￢)",
  "孔雀":"(✧ω✧)","天鹅":"(´∀`)♡","鸭子":"(・ｪ・)","老鹰":"( ￣ω￣ )y─┛",
  "丹顶鹤":"(＾ω＾)","火烈鸟":"(≫ω≪)","鹈鹕":"(◉ᴥ◉)","白鹭":"( ˘ω˘ )","夜鹭":"(￣o￣)",
  "长颈鹿":"(´꒳`)","北极熊":"(￣(エ)￣)","猞猁":"(=ↀωↀ=)","斑羚":"(•ᴗ•)",
  "龙":"ψ(｀∇´)ψ","霸王龙":"( ｀ω´ )","雷龙":"( ´ ▽ ` )","火蜥蜴":"( ˘︶˘ )",
  "应龙":"ψ(｀∇´)ψ","貔貅":"(=ↀωↀ=)","凤凰":"(✧ω✧)","麒麟":"( ´ ▽ ` )",
  "青龙":"(=ↀωↀ=)","朱雀":"(✧ω✧)","白虎":"(=`ω´=)","玄武":"( ´_ゝ`)",
  "天狗":"(￣ー￣)","九尾狐":"(ˊᗜˋ)","月兔":"(=^･ω･^=)","狮鹫":"( ￣ω￣ )y─┛",
  "羽蛇":"( ˘︶˘ )","天马":"(≧▽≦)","地狱犬":"( ` ω ´ )","座狼":"( ˘ω˘ )","翼龙":"( ￣ω￣ )y─┛"
};
/* 分区底色改用主题变量（明暗主题各自一套） */
var ZBG={
  grass:"var(--zz-grass)",
  forest:"var(--zz-forest)",
  water:"var(--zz-water)",
  bird:"var(--zz-bird)",
  mystic:"var(--zz-mystic)"
};

var ZSCENE={
  grass:"🌾 ☀️ 🦋 🌻 🌾 🐑",
  forest:"🌲 🍄 🌿 🦉 🌲 🐿️",
  water:"🌊 🐚 🫧 🐟 🪸 🐧",
  bird:"☁️ 🪶 🕊️ 🌸 ☁️ 🦜",
  mystic:"✨ 🔮 🌙 ୨୧ ✨ 🌟"
};
var SHOP=[
  {key:"apple",   name:"苹果",     emoji:"🍎", price:15, type:"food", gain:18, desc:"基础口粮，饱食 +18"},
  {key:"oatcookie",name:"燕麦饼干",emoji:"🍪", price:20, type:"food", gain:20, desc:"酥脆手作风，饱食 +20"},
  {key:"fish",    name:"鲜鱼",     emoji:"🐟", price:25, type:"food", gain:24, desc:"海味荤腥，饱食 +24"},
  {key:"bamboo",  name:"竹笋",     emoji:"🎋", price:30, type:"food", gain:20, desc:"清爽素食，饱食 +20"},
  {key:"pumpkin", name:"南瓜浓汤", emoji:"🎃", price:35, type:"food", gain:26, desc:"暖呼呼一碗，饱食 +26"},
  {key:"honey",   name:"蜂蜜",     emoji:"🍯", price:35, type:"food", gain:22, desc:"甜蜜特调，饱食 +22"},
  {key:"meat",    name:"肉排",     emoji:"🥩", price:40, type:"food", gain:32, desc:"豪华大餐，饱食 +32"},
  {key:"berrypie",name:"莓果派",   emoji:"🥧", price:45, type:"food", gain:28, desc:"刚出炉的甜香，饱食 +28"},
  {key:"jelly",   name:"彩虹果冻", emoji:"🌈", price:45, type:"food", gain:24, desc:"Q弹七色，饱食 +24"},
  {key:"berry",   name:"发光浆果", emoji:"🫐", price:50, type:"food", gain:26, desc:"夜光小点心，饱食+26"},
  {key:"cbread",  name:"云朵面包", emoji:"🍥", price:55, type:"food", gain:30, desc:"入口即化，饱食+30"},
  {key:"spud",    name:"星尘布丁", emoji:"🍮", price:65, type:"food", gain:34, desc:"一勺银河，饱食+34"},
  {key:"chew",    name:"磨牙棒",   emoji:"🦴", price:40, type:"toy", gain:22, desc:"磨牙又解闷，心情 +22"},
  {key:"wand",    name:"逗猫棒",   emoji:"🪶", price:45, type:"toy", gain:24, desc:"羽毛轻晃，心情 +24"},
  {key:"pinecone",name:"松果陀螺", emoji:"🌰", price:50, type:"toy", gain:23, desc:"转起来的秋天，心情 +23"},
  {key:"basketwheel",name:"草编滚轮",emoji:"🧺",price:55, type:"toy", gain:25, desc:"沙沙作响，心情 +25"},
  {key:"ball",    name:"皮球",     emoji:"⚽", price:60, type:"toy", gain:26, desc:"玩耍道具，心情 +26"},
  {key:"yarn",    name:"毛线球",   emoji:"🧶", price:60, type:"toy", gain:26, desc:"玩耍道具，心情 +26"},
  {key:"windmill",name:"纸风车",   emoji:"🌀", price:65, type:"toy", gain:27, desc:"迎风转不停，心情 +27"},
  {key:"rope",    name:"拔河绳",   emoji:"🪢", price:80, type:"toy", gain:34, desc:"互动神器，心情 +34"},
  {key:"bell",    name:"时光铃铛", emoji:"🔔", price:85, type:"toy", gain:35, desc:"幻想玩具，心情 +35"},
  {key:"bubble",  name:"泡泡龙卷", emoji:"🫧", price:90, type:"toy", gain:36, desc:"幻想玩具，心情 +36"},
  {key:"mpuzzle", name:"镜面拼图", emoji:"🪩", price:95, type:"toy", gain:38, desc:"幻想玩具，心情 +38"},
  {key:"lego",    name:"无重力积木",emoji:"🧱", price:100,type:"toy", gain:40, desc:"幻想玩具，心情 +40"},
  {key:"soap",    name:"肥皂",     emoji:"🧼", price:15, type:"clean", gain:28, desc:"基础洗护，清洁 +28"},
  {key:"shampoo", name:"香波",     emoji:"🧴", price:30, type:"clean", gain:38, desc:"香喷喷，清洁 +38"},
  {key:"oatscrub",name:"燕麦磨砂", emoji:"🥣", price:38, type:"clean", gain:46, desc:"温和去角质，清洁 +46"},
  {key:"sponge",  name:"海绵刷",   emoji:"🧽", price:45, type:"clean", gain:50, desc:"深层搓洗，清洁 +50"},
  {key:"bathsalt",name:"花瓣浴盐", emoji:"🌸", price:60, type:"clean", gain:58, desc:"满池花香，清洁 +58"},
  {key:"bubbles", name:"神奇泡泡浴",emoji:"🫧", price:80, type:"clean", gain:65, desc:"幻想洗护，清洁 +65"},
  {key:"brush",   type:"upgrade", stages:[
    {name:"木梳",       emoji:"🪮", price:600, desc:"抚摸好感 +4（8→12）"},
    {name:"按摩刷",     emoji:"🪥", price:1200,desc:"抚摸好感 +8（8→16）"},
    {name:"鎏金梳毛台", emoji:"💆", price:2400,desc:"抚摸好感 +12（8→20）"}]},
  {key:"shower",  type:"upgrade", stages:[
    {name:"花洒头",     emoji:"🚿", price:500, desc:"洗护用品清洁 +4"},
    {name:"淋浴花洒",   emoji:"🚿", price:1000,desc:"洗护用品清洁 +7"},
    {name:"温泉水疗系统",emoji:"♨️", price:2000,desc:"洗护用品清洁 +10"}]},
  {key:"feeder",  type:"upgrade", stages:[
    {name:"饲料盆",     emoji:"🥣", price:550, desc:"喂食额外饱食 +3"},
    {name:"自动饲料槽", emoji:"🍱", price:1100,desc:"喂食额外饱食 +5"},
    {name:"中央厨房",   emoji:"🍽️", price:2200,desc:"喂食额外饱食 +8"}]},
  {key:"gate",    type:"upgrade", stages:[
    {name:"迎宾花环",   emoji:"🌿", price:150, desc:"每位游客多付 ¥1"},
    {name:"装饰拱门",   emoji:"🎪", price:300, desc:"每位游客多付 ¥3"},
    {name:"华丽大门",   emoji:"🏯", price:600, desc:"每位游客多付 ¥5"}]},
  {key:"flowerbed",type:"upgrade", stages:[
    {name:"小花箱",     emoji:"🪴", price:60,  desc:"园所评分 +0.2"},
    {name:"花坛",       emoji:"🌺", price:120, desc:"园所评分 +0.3"},
    {name:"四季花园",   emoji:"🌸", price:240, desc:"园所评分 +0.5"}]},
  {key:"icecream",type:"upgrade", stages:[
    {name:"冰淇淋小摊", emoji:"🍧", price:100, desc:"每位游客多付 ¥3"},
    {name:"冰淇淋店",   emoji:"🍦", price:200, desc:"每位游客多付 ¥5"},
    {name:"移动冰淇淋车",emoji:"🚚",price:400, desc:"每位游客多付 ¥8"}]},
  {key:"tourbus", type:"upgrade", stages:[
    {name:"三轮观光车", emoji:"🛺", price:150, desc:"每日游客 +8%"},
    {name:"观光车",     emoji:"🚙", price:300, desc:"每日游客 +15%"},
    {name:"观光小火车", emoji:"🚂", price:600, desc:"每日游客 +25%"}]},
  {key:"guide",   type:"upgrade", stages:[
    {name:"手绘告示牌", emoji:"🪧", price:130, desc:"园所评分 +0.25"},
    {name:"讲解员",     emoji:"🎙️", price:260, desc:"园所评分 +0.4"},
    {name:"明星讲解团", emoji:"🎤", price:520, desc:"园所评分 +0.6"}]},
  {key:"restaurant",type:"upgrade", stages:[
    {name:"小吃亭",     emoji:"🍢", price:175, desc:"每位游客多付 ¥5"},
    {name:"观光餐厅",   emoji:"🍽️", price:350, desc:"每位游客多付 ¥8"},
    {name:"湖畔宴会厅", emoji:"🏰", price:700, desc:"每位游客多付 ¥12"}]},
  {key:"reroll",  name:"塑形重剂", emoji:"🧬", price:2000,type:"reroll",desc:"选定一只动物塑重新塑形（物种、外观、喜好全部重造）"},
  {key:"bouquet", name:"花束",     emoji:"🌷", price:100,type:"gift", gain:5, desc:"大众礼物 · 好感 +5"},
  {key:"pillow",  name:"软抱枕",   emoji:"🛋️", price:120,type:"gift", gain:7, desc:"大众礼物 · 好感 +7"},
  {key:"scarf",   name:"手织围巾", emoji:"🧣", price:150,type:"gift", gain:9, desc:"大众礼物 · 好感 +9"},
  {key:"honeyjar",name:"蜂蜜罐",   emoji:"🍯", price:130,type:"gift", gain:7, desc:"大众礼物 · 好感 +7"},
  {key:"lamp",    name:"小夜灯",   emoji:"🌙", price:160,type:"gift", gain:8, desc:"大众礼物 · 好感 +8"},
  {key:"ribbon",  name:"缎带礼盒", emoji:"🎀", price:220,type:"gift", gain:10,desc:"奇幻礼物 · 好感 +10"},
  {key:"cloud",   name:"云朵坐垫", emoji:"☁️", price:280,type:"gift", gain:11,desc:"奇幻礼物 · 好感 +11"},
  {key:"musicbox",name:"魔法八音盒",emoji:"🎵",price:330,type:"gift", gain:12,desc:"奇幻礼物 · 好感 +12"},
  {key:"crystal2",name:"彩虹水晶", emoji:"🪩", price:420,type:"gift", gain:13,desc:"奇幻礼物 · 好感 +13"},
  {key:"starbit", name:"碎星瓶",   emoji:"✨", price:500,type:"gift", gain:15,desc:"奇幻礼物 · 好感 +15"},
  {key:"starf",   name:"星之果实", emoji:"🌟", price:600,type:"gift", gain:15,desc:"传说中的果实 · 所有动物都无法拒绝（视作最爱 · 好感 x2）"}
];
var UPEFF={
  brush:[4,8,12],
  shower:[4,7,10],
  feeder:[3,5,8],
  gate:[1,3,5],
  flowerbed:[0.2,0.3,0.5],
  icecream:[3,5,8],
  tourbus:[0.08,0.15,0.25],
  guide:[0.25,0.4,0.6],
  restaurant:[5,8,12]
};
var GIFTS=["花束","软抱枕","手织围巾","蜂蜜罐","小夜灯","缎带礼盒","云朵坐垫","魔法八音盒","彩虹水晶","碎星瓶","星之果实"];
var FOODS=["苹果","燕麦饼干","鲜鱼","竹笋","南瓜浓汤","蜂蜜","肉排","莓果派","彩虹果冻","发光浆果","云朵面包","星尘布丁"];
var CLEANS=["肥皂","香波","燕麦磨砂","海绵刷","花瓣浴盐","神奇泡泡浴"];
var TOYS=["磨牙棒","逗猫棒","松果陀螺","草编滚轮","皮球","毛线球","纸风车","拔河绳","时光铃铛","泡泡龙卷","镜面拼图","无重力积木"];
var FURN_POOL=[
  {key:"hat",     emoji:"🥳", name:"派对帽",     price:80},
  {key:"cake",    emoji:"🎂", name:"巨型蛋糕",   price:140},
  {key:"balloon", emoji:"🎈", name:"气球束",     price:60},
  {key:"catTree", emoji:"🐈", name:"猫爬架",     price:120},
  {key:"cushion", emoji:"🛏️", name:"云端软垫",   price:90},
  {key:"fyarn",   emoji:"🧶", name:"毛线墙",     price:70},
  {key:"rock",    emoji:"🪨", name:"假山石",     price:80},
  {key:"pool",    emoji:"💧", name:"观景池",     price:110},
  {key:"icebed",  emoji:"🧊", name:"冰镇凉床",   price:130},
  {key:"nest",    emoji:"🪺", name:"豪华鸟巢",   price:100},
  {key:"swing",   emoji:"🎠", name:"秋千架",     price:120},
  {key:"mirror",  emoji:"🪩", name:"镜面球",     price:90},
  {key:"crystal", emoji:"🔮", name:"水晶洞",     price:150},
  {key:"starlamp",emoji:"💡", name:"星光灯",     price:80},
  {key:"mushroom",emoji:"🍄", name:"蘑菇小屋",   price:130},
  {key:"seesaw",  emoji:"🛝", name:"彩虹滑梯",   price:150},
  {key:"hamwheel",emoji:"🎡", name:"仓鼠摩天轮", price:170},
  {key:"igloo",   emoji:"🛖", name:"爱斯基摩屋", price:120},
  {key:"tunnel",  emoji:"🕳️", name:"钻钻隧道",   price:90},
  {key:"pond",    emoji:"🏞️", name:"锦鲤小池",   price:160},
  {key:"hammock", emoji:"🪢", name:"吊床",       price:100},
  {key:"perch",   emoji:"🪵", name:"雕花栖木",   price:110},
  {key:"windbell",emoji:"🎐", name:"风铃串",     price:70},
  {key:"hoop",    emoji:"⭕", name:"穿越圆环",   price:95},
  {key:"moonbed", emoji:"🌙", name:"月牙摇床",   price:180},
  {key:"cauldron",emoji:"⚗️", name:"炼金小锅",   price:160},
  {key:"orb",     emoji:"🔮", name:"占卜水晶球", price:140},
  {key:"garden",  emoji:"🌷", name:"微光花圃",   price:170},
  {key:"haystack",emoji:"🌾", name:"干草垛",     price:90},
  {key:"logbench",emoji:"🪵", name:"原木矮凳",   price:85},
  {key:"fence",   emoji:"🏁", name:"迷你跳栏",   price:110},
  {key:"scratch", emoji:"🗿", name:"蹭痒石柱",   price:110},
  {key:"sunspot", emoji:"☀️", name:"向阳晒台",   price:85},
  {key:"mudspa",  emoji:"🪣", name:"泥浆浴池",   price:130},
  {key:"climbing",emoji:"🧗", name:"多级攀爬塔", price:125},
  {key:"birdbath",emoji:"⛲", name:"鸟浴盆",     price:115},
  {key:"coral",   emoji:"🪸", name:"珊瑚礁堡",   price:150},
  {key:"nutstore",emoji:"🌰", name:"坚果储藏柜", price:80},
  {key:"nightden",emoji:"🌑", name:"暗夜软窝",   price:100},
  {key:"astrolabe",emoji:"🧭",name:"星象罗盘",   price:160}
];
var ACTS={
  "小":["轻轻跳到你身上，窝成小小一团","顺着你的袖子悄悄钻进口袋里","用小爪子扒着你的手指不肯放","在你摊开的掌心里留下一小下舔舐"],
  "中":["亲昵地蹭了蹭你的手背","把脑袋整个埋进你怀里蹭个不停","叼来一枚亮晶晶的小石子，郑重地放在你脚边","绕着你转了两圈，尾巴摇成螺旋桨"],
  "大":["把大脑袋轻轻搁在你的膝盖上","用身子蹭了蹭你的肩膀，差点把你顶个趔趄","叼来一根它最宝贝的旧树枝，放在你面前","安安静静地卧在你脚边，呼出的气都是热的"],
  "鸟":["扑棱棱飞到你的头顶，轻轻啄了啄你的头发","稳稳落在你的肩膀上慢条斯理地梳理羽毛","衔来一片颜色很好看的叶子递给你","歪着脑袋，用喙尖轻轻碰了碰你的脸颊"],
  "水":["溅了你一身水花，然后得意地吐了个泡泡","贴着大玻璃游过来，对你摆了摆尾巴","浮出水面，朝你喷了一小股水柱","把私藏的小贝壳一枚枚推到你面前"]
};
var ACT_BIG_WATER=[
  "庞大的身躯从头顶缓缓游过，影子把你整个罩住，TA 还惬意地翻了个身",
  "喷出一柱高高的水花，精准地落在你脚边，像在打招呼",
  "用尾鳍轻轻拍了一下水面，震得整个池子嗡嗡响"
];
var ACT_BIG_LAND=[
  "用鼻子把你轻轻拱了个趔趄，然后装作无事发生",
  "把下巴搁在栏杆上，呼出的热气吹乱了你的头发",
  "迈着地动山摇的步子走过来，只为在你身边趴下"
];
var SILENT_ANIMALS=["鲨鱼"];
var MIND_ACTS={
  "鲨鱼":["用鼻尖轻轻顶了顶你的掌心，一个声音直接浮现在你脑海里","庞大的身影贴着玻璃缓缓游过，TA 的声音在你心里响起","尾巴在水面拍了一下，溅起的水珠还没落下，你已经听见了 TA 的话"]
};
function isSilent(a){return SILENT_ANIMALS.indexOf(a.animal)>=0}
function mindAct(a){return rnd(MIND_ACTS[a.animal]||actPool(a))}
var SPECIES_NOTES={
  "章鱼":"章鱼是软体动物，没有外壳、不会缩进壳里；有八条腕足，会变色、喷墨，聪明爱解谜",
  "乌龟":"有壳，害羞或打盹时会把头脚缩进壳里",
  "企鹅":"是不会飞的鸟，走路摇摇摆摆，是游泳高手",
  "鲨鱼":"是软骨鱼，没有鱼鳔需要一直游动；用体侧感受震动",
  "小丑鱼":"住在海葵里，和海葵共生",
  "海豹":"是哺乳动物不是鱼，喜欢上岸晒太阳，没有外耳廓",
  "水獭":"会仰漂在水面吃饭睡觉，小石头是宝贝",
  "考拉":"一天要睡 20 小时，主食桉树叶",
  "猫头鹰":"脖子能转 270 度，夜行性",
  "独角兽":"额前有螺旋角，蹄声像风铃",
  "大象":"陆地最大动物，长鼻子可以拿东西、喷水，耳朵扇风降温，记忆力极好",
  "斑马":"黑白条纹每只都独一无二，跑得快，警惕性高",
  "犀牛":"视力很差但嗅觉听觉灵敏，头上有角，皮厚",
  "袋鼠":"有育儿袋，用强壮的尾巴保持平衡，跳跃移动",
  "刺猬":"受惊或睡觉时缩成刺球，肚皮没有刺",
  "浣熊":"灵活的前爪像小手，爱洗东西，是夜行小偷",
  "河狸":"天生建筑师，会啃树筑坝，门牙终生生长",
  "树懒":"动作极慢，一天睡很久，挂在树上生活",
  "海豚":"高智商，用回声定位，爱跃出水面，哨声交流",
  "鲸鱼":"海洋最大动物，喷水柱是呼吸，歌声能传很远",
  "鳄鱼":"趴着晒太阳，咬合力强，眼泪是排盐不是伤心",
  "孔雀":"开屏的是雄性，用来求偶和示威",
  "天鹅":"脖子长，忠贞的象征，水上优雅水下划水忙",
  "鸭子":"扁嘴，走路摇摆，梳理羽毛涂防水油",
  "老鹰":"视力是人类的数倍，高空盘旋觅食",
  "龙":"传说中的巨兽，有鳞片翅膀，会喷火，收藏亮晶晶的宝物",
  "霸王龙":"小小前爪是标志，咬合力恐怖，跑起来地会震",
  "雷龙":"脖子极长的温和巨兽，吃植物",
  "火蜥蜴":"传说中居于火焰的蜥蜴，皮肤微温，喜欢暖和的地方",
  "田鼠":"圆滚滚的小型啮齿，脸颊有颊囊能塞食物，爱打洞囤粮",
  "小熊猫":"红棕色毛、蓬松大尾巴带环纹，会站起来张手示威（其实很怂），爱吃苹果和竹叶",
  "丹顶鹤":"头顶一点红，姿态优雅的仙禽，行走从容，是长寿的象征",
  "火烈鸟":"粉红色羽毛，单腿站立睡觉，成群结队优雅觅食",
  "鹈鹕":"有个能撑开很大的大喉囊，喜欢晒太阳，走起路来憨憨的",
  "白鹭":"一身雪白，脖子弯成优雅的S形，在浅水处踱步觅食",
  "夜鹭":"夜行性鹭鸟，白天缩着脖子站着打盹，眼睛红红的很有神",
  "长颈鹿":"世界上最高的动物，长睫毛大眼睛，用长脖子够高处的树叶，走路同手同脚",
  "北极熊":"雪白的巨熊，嗅觉极灵敏，会捂鼻子偷袭猎物，是游泳健将",
  "猞猁":"耳尖有黑色簇毛，脸两侧有颊毛，眼神高冷，脚掌大有雪靴之称",
  "斑羚":"四肢健壮的羚羊，能在几乎垂直的岩壁上跳跃奔走，机警敏捷",
  "应龙":"中国神话中的有翼之龙，助黄帝战蚩尤，通体覆鳞而有双翼，能兴云布雨",
  "貔貅":"招财神兽，只进不出，喜欢叼金银财宝，圆滚滚的很护食",
  "凤凰":"百鸟之王，浴火重生，羽色绚烂如霞，鸣声清越高雅",
  "麒麟":"仁兽，行走不践踏生草，有角而不伤人，性情温和祥瑞",
  "青龙":"四象之首，东方之灵，蜿蜒的龙身伴着云气，庄重威严",
  "朱雀":"南方之神，浴火的火之精魂，羽翼如燃，性格热烈",
  "白虎":"西方之灵，雪白的猛虎，威猛而重义气",
  "玄武":"北方之灵，龟蛇合体的稳重神兽，背着甲壳，慢条斯理但极可靠",
  "天狗":"日本传说中的神使，红脸长鼻，穿着修行服，神气活现爱管事",
  "九尾狐":"九条尾巴的灵狐，每条尾巴都有灵力，聪慧妩媚，爱撒娇",
  "月兔":"月宫捣药的玉兔，毛白如雪，安静温柔，喜欢药草的清香",
  "狮鹫":"鹰首狮身的西方神兽，前爪如铁钩，威严骄傲，极重忠诚",
  "羽蛇":"羽毛装饰的巨蛇，中美洲的智慧之神，通晓风雨",
  "天马":"踏云而行的神驹，鬃毛在风中飞扬，自由不羁",
  "地狱犬":"守卫冥界的三头犬，看着凶其实憨，三个头会自己吵架",
  "座狼":"北境巨狼，体型如小山，驮得起人，忠诚而有野性",
  "翼龙":"翱翔白垩纪的飞行爬行动物，头冠醒目，落地走路摇摇摆摆"
};
function speciesNote(a){return SPECIES_NOTES[a.animal]?"物种设定（必须遵守）："+SPECIES_NOTES[a.animal]+"。":""}
var S=null, player={name:"园长"}, picking=[], curTab="park", curZone=null;
var _newGame=false, _ckShown=false, _lastWalkShare=null, _pendingShare=null, _lastFeedBack=null, _lastDaySay=null;
var _seq=0;
function S_seq(){_seq++;if(S)S.seq=_seq;return _seq}
/* 所有查询限定在 APP 自己的根节点里，绝不碰宿主页面其它节点 */
function $(id){return ROOT?ROOT.querySelector("#"+id):null}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
var LOVEMAX=200;
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function rnd(arr){return arr[Math.floor(Math.random()*arr.length)]}
function toast(msg){var t=$("toast");if(!t)return;t.textContent=String(msg==null?"":msg);t.classList.add("show");clearTimeout(t._tm);t._tm=setTimeout(function(){try{t.classList.remove("show")}catch(e){}},2300)}
function showLoad(txt,emo){var lt=$("loadTxt"),l=$("loading");if(!lt||!l)return;lt.innerHTML=txt;var em=l.querySelector(".lemo");if(em)em.textContent=emo||"🦁";l.classList.add("show")}
function hideLoad(){var l=$("loading");if(l)l.classList.remove("show")}
function showModal(html){var b=$("modalBox"),w=$("modalWrap");if(!b||!w)return;b.innerHTML=html;b.scrollTop=0;w.classList.add("show")}
function closeModal(){var w=$("modalWrap");if(w)w.classList.remove("show")}
function getA(id){return S.animals.find(function(a){return a.id===id})}
function shopByKey(k){return SHOP.find(function(s){return s.key===k})}
function upLv(k){var v=S.up[k];return typeof v==="number"?v:(v?2:0)}
function upEff(k){var e=UPEFF[k];return e?(e[upLv(k)-1]||0):0}
function foodBy(name){return SHOP.find(function(s){return s.name===name})}
function zoneOf(k){return ZONES.find(function(z){return z.key===k})}
function avgState(a){return Math.round((Math.min(a.love,100)+a.clean+a.full+(a.mood==null?60:a.mood))/4)}
function starOf(){
  if(!S||!S.animals.length)return 1.5;
  var avg=S.animals.reduce(function(s,a){return s+avgState(a)},0)/S.animals.length;
  var st=1.5+Math.min(2,Math.max(0,(avg-60)/20));
  st+=upEff("flowerbed");
  st+=upEff("guide");
  if(S.statue)st+=0.3;
  st+=Math.min(1,(S.day-1)/30);
  return Math.min(5,st);
}
function starStr(n){
  n=Math.round((n||0)*2)/2;
  var full=Math.floor(n),half=n-full>0,s="";
  for(var i=0;i<full;i++)s+="★";
  if(half)s+='<i class="halfstar">★</i>';
  return s+"☆☆☆☆☆".slice(0,Math.max(0,5-Math.ceil(n)));
}
function moodFace(a){var m=avgState(a);return m>=80?"😄":m>=60?"🙂":m>=40?"😐":"😣"}
function actPool(a){
  if(a.zone==="bird")return ACTS["鸟"];
  if(a.zone==="water")return a.size==="大"?ACT_BIG_WATER:ACTS["水"];
  if(a.size==="大")return ACT_BIG_LAND.concat(ACTS["大"]);
  return ACTS[a.size]||ACTS["中"];
}
var MOOD_OK={
  "小":["在垫子上滚来滚去，把自己滚成了一个小毛球","抱着私藏的小零食啃得咔嚓咔嚓响","精神十足地跑了两圈，又窝回原位装乖","顺着玩具爬上爬下，忙得不可开交"],
  "中":["趴在向阳的地方打盹，耳朵偶尔动一下","慢悠悠地伸了个大懒腰，尾巴晃了晃","守在食盆边，一副岁月静好的样子","追着自己的尾巴转了半圈，假装什么都没发生"],
  "大":["占着最舒服的阴凉地，呼噜声两米外都听得见","慢吞吞地踱步巡视自己的领地","吃饱喝足趴着，尾巴尖心情很好地一晃一晃","打了个大大的哈欠，露出粉红的舌头"],
  "鸟":["站在最高的横木上慢条斯理地梳理羽毛","对着天光扇了扇翅膀，哼小曲似的小声叫着","歪着头打量路过的工作人员，眼神充满好奇","用喙把小物件一件件排成自己喜欢的样子"],
  "水":["贴着玻璃慢悠悠地游了一圈又一圈","在水草间穿梭，气泡一串串往上冒","浮在水面晒太阳，尾巴偶尔啪地拍一下水","对着自己的倒影端详了半天"]
};
function moodLine(a){
  var md=a.mood==null?60:a.mood;
  if(md<25)return "无精打采的，需要人陪玩…";
  if(a.full<25)return "肚子饿得咕咕叫…";
  if(a.clean<25)return "身上痒痒的想洗澡…";
  if(md<50)return "有点无聊，想要新玩具…";
  if(a.zone==="bird")return rnd(MOOD_OK["鸟"]);
  if(a.zone==="water")return rnd(MOOD_OK["水"]);
  return rnd(MOOD_OK[a.size]||MOOD_OK["中"]);
}
function extractJSON(txt){
  if(!txt)return null;
  txt=String(txt).replace(/```json|```/g,"").trim();
  var m=txt.match(/\[[\s\S]*\]/);if(m){try{return JSON.parse(m[0])}catch(e){}}
  m=txt.match(/\{[\s\S]*\}/);if(m){try{return JSON.parse(m[0])}catch(e){}}
  try{return JSON.parse(txt)}catch(e){return null}
}
function save(){
  if(!S)return;
  S.seq=_seq;
  try{ G.save(JSON.parse(JSON.stringify(S))); }catch(e){}
}

var PLAID="linear-gradient(var(--cz-plaid1) 1px,transparent 1px) 0 0/18px 18px,linear-gradient(90deg,var(--cz-plaid1) 1px,transparent 1px) 0 0/18px 18px,linear-gradient(var(--cz-plaid2) 1px,transparent 1px) 9px 9px/18px 18px,linear-gradient(90deg,var(--cz-plaid2) 1px,transparent 1px) 9px 9px/18px 18px,";
function setBg(css){var s=$("screen");if(s)s.style.background=css?PLAID+css:""}
function freshState(){
  return {v:2,seq:0,day:1,money:500,ticket:20,playerName:player.name,
    inv:{apple:3,fish:2,meat:0,bamboo:0,honey:0,ball:1,yarn:0,rope:0},
    up:{brush:false,shower:false,feeder:false,gate:false},
    furn:{},furnUnlock:{},animals:[],logs:[]};
}
function renderHud(){
  var h=$("hud");if(!h)return;
  if(!S){h.className="hide";return}
  h.className="";
  h.innerHTML='<div class="pill" style="cursor:pointer" onclick="__IBZOO__.editName()">👤 '+esc((S&&S.playerName)||player.name)+'</div>'
    +'<div class="pill">💰 '+S.money+'</div>'
    +'<div class="pill">📅 第 '+S.day+' 天</div>'
    +'<div class="pill"><span class="stars">'+starStr(starOf())+'</span></div>'
    +'<div class="pill">🐾 ×'+S.animals.length+'</div>'
    +'<div class="pill" style="cursor:pointer" onclick="__IBZOO__.showCheckin()">🎁'+(isTodayChecked()?"✓":"!")+'</div>';
}
function go(tab){
  curTab=tab;curZone=null;
  if(typeof hideCartBar==="function")hideCartBar();
  if(S&&!isTodayChecked()&&!_ckShown){_ckShown=true;setTimeout(showCheckin,350)}
  if(tab==="park")renderMap();
  else if(tab==="shop")renderShop();
  else if(tab==="ach")renderAchievements();
  else renderBusiness();
  renderTabs();
}
function renderTabs(){
  var t=$("tabs");t.className="";
  var hasNew=typeof ACHS!=="undefined"&&S&&ACHS.some(function(x){return achUnlocked(x)&&!achClaimed(x)});
  t.innerHTML=[["park","🗺️","园区"],["shop","🛒","商店"],["biz","🎪","营业"],["ach","🏆","成就"]]
    .map(function(x){
      var dot=(x[0]==="ach"&&hasNew)?'<span style="position:absolute;top:4px;right:calc(50% - 16px);width:8px;height:8px;background:var(--pink);border-radius:99px"></span>':"";
      return '<button class="'+(curTab===x[0]?"on":"")+'" style="position:relative" onclick="__IBZOO__.go(\''+x[0]+'\')"><span class="ico">'+x[1]+'</span>'+x[2]+dot+'</button>'}).join("");
}
function renderWelcome(){
  $("hud").className="hide";$("tabs").className="hide";
  setBg("");
  var kas=[KAO["猫"],KAO["兔子"],KAO["熊猫"],KAO["狐狸"],KAO["水獭"],KAO["独角兽"]];
  var ems=["🐱","🐰","🐼","🦊","🦦","🦄"];
  var strip=kas.map(function(k,i){return '<span style="display:inline-block;margin:0 3px;animation:czfl '+(2.8+i*0.4)+'s ease-in-out '+(i*0.3)+'s infinite">'+k+'</span>'}).join("");
  var emsRow=ems.map(function(e,i){return '<span style="display:inline-block;margin:0 4px;animation:czfl '+(3+i*0.35)+'s ease-in-out '+(i*0.25)+'s infinite">'+e+'</span>'}).join("");
  $("screen").innerHTML='<div class="welwrap">'
    +'<div style="font-size:56px;margin-top:18px">'+emsRow+'</div>'
    +'<div style="font-size:22px;margin:14px 0 2px;letter-spacing:1px">'+strip+'</div>'
    +'<div class="title bigtitle">Char动物园</div>'
    +'<div class="ent">The Char Cottage Zoo</div>'
    +'<div class="vine"></div>'
    +'<div class="sub">把对话里的 TA 变成专属「动物塑」接进园中！<br>你是园长 <b>'+esc(player.name)+'</b>：走遍五个分区照顾 TA 们，<br>摸索 TA 们的喜好，攒钱扩张，开园迎客。<br><span style="font-size:12px">（TA 们说的话，全世界只有你听得懂 ₍˄·͈༝·͈˄₎）</span></div>'
    +'<div class="cz-tools"><button class="btn small ghost" style="margin:0" onclick="__IBZOO__.editName()">👤 改个称呼</button></div>'
    +(S?'<button class="btn" onclick="__IBZOO__.go(\'park\')">▶ 继续经营（第 '+S.day+' 天）</button>':"")
    +'<button class="btn '+(S?"ghost":"")+'" onclick="__IBZOO__.startNew(true)">🚪 '+(S?"重新开张（清空旧档）":"开张营业")+'</button>'
    +'<div class="note">提示：重新开张会清空当前存档（会先确认一次）</div>'
    +'</div>';
}
async function startNew(forceNew){
  if(forceNew&&S){
    var ok=false;
    try{ok=await CTX.ui.confirm("重新开张会清空当前的动物园存档（动物、金币、成就全部重来），确定吗？","重新开张");}catch(e){ok=false}
    if(!ok)return;
  }
  _newGame=!!forceNew||!S;
  picking=[];
  showLoad("正在读取对话列表…","📇");
  try{
    var list=await G.listChars();
    hideLoad();
    if(!_alive)return;
    var back='<button class="btn small ghost" style="margin-bottom:8px" onclick="__IBZOO__.backWelcome()">← 返回</button>';
    if(!list.length){
      $("screen").innerHTML=back+'<div class="title">选择入住角色</div><div class="ent">New Residents</div>'
        +'<div class="empty">还没有找到可以入住的 TA。<br>先在 IB 里建一个角色对话，再来开园吧～</div>'
        +'<button class="btn ghost" onclick="__IBZOO__.useSystemAnimals()">🎲 没有角色？用两只系统小动物试玩</button>';
      return;
    }
    var cur=null;try{cur=CTX.chat.current()}catch(e){}
    var html=back+'<div class="title">选择入住角色</div><div class="ent">New Residents</div><div class="sub" style="margin-top:0">挑 1~5 位角色，TA 们会被「塑形」成动物，按习性分配进对应的分区（可随时再来接新角色）。带「当前对话」标记的是你此刻正在聊的那位。</div>';
    html+=list.map(function(c){
      return '<div class="card sel-card" onclick="__IBZOO__.togglePick(this,\''+esc(c.id)+'\')">'
        +'<div class="avt">👤</div>'
        +'<div class="info"><div class="nm">'+esc(c.name)+(cur&&String(cur.id)===String(c.id)?' <span class="atag">当前对话</span>':"")+'</div><div class="ds">来自 IB 的角色对话</div></div>'
        +'<div class="mark">✓</div></div>';
    }).join("");
    html+='<button class="btn" id="okBtn" disabled onclick="__IBZOO__.confirmPick()">🌱 为选中的角色塑形入园</button>'
      +'<button class="btn ghost" onclick="__IBZOO__.useSystemAnimals()">🎲 用系统小动物试玩（不接角色）</button>';
    $("screen").innerHTML=html;
  }catch(e){hideLoad();toast("读取角色失败："+shortMsg(e))}
}
function backWelcome(){var wasNew=_newGame;_newGame=false;picking=[];if(S&&!wasNew)renderMap();else renderWelcome()}
function togglePick(el,id){
  if(!el)return;
  var i=picking.indexOf(id);
  if(i>=0){picking.splice(i,1);el.classList.remove("picked")}
  else{if(picking.length>=5){toast("最多同时接 5 位，先照顾好现有的吧 🐾");return}picking.push(id);el.classList.add("picked")}
  var b=$("okBtn");if(b)b.disabled=picking.length===0;
}
async function confirmPick(){
  if(!picking.length){toast("先选 1~5 位角色吧");return}
  showLoad("正在读取角色信息…","📇");
  try{
    var list=await G.listChars();
    var chosen=list.filter(function(c){return picking.indexOf(c.id)>=0});
    if(!chosen.length){hideLoad();toast("选中的角色不在列表里了，返回重选吧");return}
    var fresh=_newGame?freshState():(S||freshState());
    S=fresh;
    for(var i=0;i<chosen.length;i++){
      if(!_alive)return;
      showLoad("正在为 <b>"+esc(chosen[i].name)+"</b> 塑造动物形态…<br>（"+(i+1)+"/"+chosen.length+"）","🧬");
      var brief=await G.getCharBrief(chosen[i].id);
      var a=await makeAnimal({name:chosen[i].name,subtitle:brief,id:chosen[i].id});
      fresh.animals.push(a);
    }
    _newGame=false;
    S=fresh;hideLoad();save();
    toast("入住完成！TA 们已被送进对应的分区 🎉");
    go("park");
    maybeShowIntro();
  }catch(e){hideLoad();if(!aiNotice(e))toast("生成失败："+shortMsg(e)+"，再试一次吧");picking=[]}
}
function maybeShowIntro(){
  if(S&&!S.introShown)setTimeout(function(){if(_alive)showIntroModal()},400);
}
function useSystemAnimals(){
  var fresh=_newGame?freshState():(S||freshState());
  fresh.animals.push(systemAnimal("面团","仓鼠","一只圆滚滚的奶白色仓鼠，总把颊囊塞得鼓鼓的，喜欢开派对。","#f5d9b8"));
  fresh.animals.push(systemAnimal("阿波","小鹿","一只斑点还没褪去的害羞小鹿，喜欢躲在树后偷看人。","#cfe3c2"));
  _newGame=false;picking=[];S=fresh;save();go("park");
  maybeShowIntro();
}
function defaultFurns(zone){
  var m={grass:["haystack","fence","sunspot"],forest:["logbench","cushion","haystack"],water:["rock","pool","coral"],bird:["nest","perch","birdbath"],mystic:["crystal","starlamp","astrolabe"]};
  return m[zone]||["cushion","nest","starlamp"];
}
function systemAnimal(name,animal,desc,color){
  var meta=ANIMALS[animal]||{e:"🐾",zone:"forest",size:"小",cry:"咕"};
  var furns=defaultFurns(meta.zone);
  var giftPool=GIFTS.filter(function(g){return g!=="星之果实"});
  return {id:"an"+S_seq(),charId:null,name:name,animal:animal,emoji:meta.e,zone:meta.zone,size:meta.size,cry:meta.cry,
    desc:desc,color:color,furnHint:"",favFood:"苹果",favToy:"毛线球",reason:"",art:null,furns:furns,
    favGift:rnd(giftPool),likeGifts:[rnd(giftPool),rnd(giftPool)],dislikeGift:rnd(giftPool),triedGifts:[],
    love:Math.floor(Math.random()*21),clean:80,full:80,mood:60+Math.floor(Math.random()*21),petToday:0,triedFood:[],triedToy:[],chat:[],quests:genQuests(name,furns)};
}


/* ============ 动物塑生成 ============ */
function furnByKey(k){var r=null;FURN_POOL.forEach(function(f){if(f.key===k)r=f});return r}
function genQuests(name,furns){
  var f=furns||[];
  return [
    {id:"q1",title:"「"+name+"」的本命食物",desc:"给 TA 试喂不同的食物，找到那个让 TA 眼睛发亮的。",furn:f[0]||null,done:false},
    {id:"q2",title:"「"+name+"」的本命玩具",desc:"用不同的玩具陪 TA 玩，找出让 TA 最疯的那一个。",furn:f[1]||null,done:false},
    {id:"q3",title:"与「"+name+"」心意相通",desc:"第一次把 TA 的好感度养到 100。",furn:f[2]||null,done:false}
  ];
}
function buildOneAnimalPrompt(name,sub,excludeId){
  var used=[];
  if(S&&S.animals)S.animals.forEach(function(x){
    if(x.id!==excludeId&&used.indexOf(x.animal)<0)used.push(x.animal);
  });
  var fk=FURN_POOL.map(function(f){return f.name+"("+f.key+")"}).join("、");
  var usedTxt=used.length?used.join("/"):"（无，可以自由选）";
  return ("动物园拟兽化设定生成器。把角色「"+name+"」转化为住在动物园里的拟人化动物。「"+name+"」的完整资料如下：\n"+(sub||"无")+"\n\n"
  +"请先仔细理解这个角色的核心性格、身份背景、说话风格和萌点，再挑选最能体现 TA 气质的物种——选物种时优先考虑：性格气质的贴合 > 身份特征的映射 > 外形特征的呼应。只输出 JSON 数组（1 个元素），字段：\n"
  +"name(称呼：如果「"+name+"」是中文，用原名或常用昵称；如果是英文或其他外文名，必须原样保留原文，严禁翻译成中文、严禁音译、严禁缩写)\n"
  +"animal(物种，严格从这些里选："+Object.keys(ANIMALS).join("/")+"。已被占用的物种：__USED__，不能再选)\n"
  +"desc(外观描述 25~50 字，必须体现原角色的发色瞳色、穿衣风格映射到动物身上的毛色花纹特征，以及性格萌点)\n"
  +"color(六位十六进制主题色，取自角色的代表色)\n"
  +"favFood(本命食物，从这些里选，要符合角色性格：苹果/燕麦饼干/鲜鱼/竹笋/南瓜浓汤/蜂蜜/肉排/莓果派/彩虹果冻/发光浆果/云朵面包/星尘布丁)\n"
  +"favToy(本命玩具，从这些里选，要符合角色性格：磨牙棒/逗猫棒/松果陀螺/草编滚轮/皮球/毛线球/纸风车/拔河绳/时光铃铛/泡泡龙卷/镜面拼图/无重力积木)\n"
  +"reason(20~40 字，重点说明这个物种的哪些特质与角色的哪些性格特征对应)\n"
  +"furnHint(20字内，这个角色的小性格关键词，暗示 TA 的圈舍适合摆什么风格的东西)\n"
  +"favGift(最爱的礼物，要符合角色性格，从这些里选：花束/软抱枕/手织围巾/蜂蜜罐/小夜灯/缎带礼盒/云朵坐垫/魔法八音盒/彩虹水晶/碎星瓶，不能选星之果实)\n"
  +"likeGifts(较喜欢的礼物，从同样的列表里选 2 个，不能和 favGift 重复，输出数组)\n"
  +"dislikeGift(最不喜欢的礼物，从同样的列表里选 1 个，不能和前两个重复)\n"
  +"furns(从下面列表里挑 3 件最贴合 TA 性格与物种习性的专属家具——必须匹配动物的体型和栖息方式，比如鹿配干草垛而非猫爬架、仓鼠配坚果储藏柜、犀牛配蹭痒石柱；按契合度排序输出家具的英文key数组)：\n"+fk+"\n"
  +"不要输出 JSON 以外的任何内容。").replace("__USED__",usedTxt);
}
async function genNewSpecies(animalName,roleName,roleId){
  try{
    var out=await G.callGlobal({cfgId:String(roleId||""),messages:[
      {role:"system",content:"你是动物园新物种设定生成器，只输出严格 JSON。"},
      {role:"user",content:"为动物园创造新物种「"+animalName+"」（为角色"+roleName+"量身定制）。只输出 JSON：{zone:从 grass/forest/water/bird/mystic 里选一个,size:小/中/大,cry:1~3字叫声,kao:一个可爱的颜文字如 (=^･ω･^=),e:一个最贴切的emoji}"}
    ]});
    var j=extractJSON(out.content)||{};
    var zones=["grass","forest","water","bird","mystic"];
    var meta={e:j.e||"🐾",zone:zones.indexOf(j.zone)>=0?j.zone:"forest",size:["小","中","大"].indexOf(j.size)>=0?j.size:"中",cry:j.cry||"咕"};
    ANIMALS[animalName]=meta;
    KAO[animalName]=j.kao||"(・ω・)";
    return meta;
  }catch(e){
    var meta2={e:"🐾",zone:"forest",size:"中",cry:"咕"};
    ANIMALS[animalName]=meta2;KAO[animalName]="(・ω・)";
    return meta2;
  }
}
async function makeAnimal(ch,excludeId){
  var meta0={e:"🐾",zone:"forest",size:"中",cry:"咕"};
  var fallback={name:ch.name,animal:"猫",desc:ch.name+"变成了动物园里的一员，气质与从前如出一辙。",color:"#d4a373",favFood:"苹果",favToy:"毛线球",reason:"与 TA 的气质十分相配。",furnHint:"温柔安静"};
  try{
    var out=await G.callGlobal({cfgId:String(ch.id||""),messages:[
      {role:"system",content:"你是动物园设定生成器，只输出严格 JSON。"},
      {role:"user",content:buildOneAnimalPrompt(ch.name,ch.subtitle,excludeId)}
    ]});
    var arr=extractJSON(out.content)||[];
    var d=arr[0]||fallback;
    var usedNow=[];
    if(S&&S.animals)S.animals.forEach(function(x){if(x.id!==excludeId&&usedNow.indexOf(x.animal)<0)usedNow.push(x.animal)});
    var meta=ANIMALS[d.animal];
    if(meta&&usedNow.indexOf(d.animal)>=0){
      var free=Object.keys(ANIMALS).filter(function(k){return usedNow.indexOf(k)<0});
      if(free.length){d.animal=rnd(free);meta=ANIMALS[d.animal]}
    }
    if(!meta){
      meta=await genNewSpecies(String(d.animal||ch.name+"兽"),ch.name,ch.id);
      d.reason=(d.reason||"")+"（新发现的物种！）";
    }
    if(!ANIMALS[d.animal])d.animal=Object.keys(ANIMALS)[0];
    if(!/^#[0-9a-fA-F]{6}$/.test(d.color||""))d.color="#d4a373";
    if(FOODS.indexOf(d.favFood)<0)d.favFood="苹果";
    if(TOYS.indexOf(d.favToy)<0)d.favToy="毛线球";

    d.name=String(d.name||ch.name).slice(0,20);
    var orig=String(ch.name||"");
    if(/^[A-Za-z0-9 _.'-]+$/.test(orig)&&d.name!==orig)d.name=orig;
    meta=ANIMALS[d.animal]||meta0;
    var furns=(d.furns||[]).filter(function(k){return furnByKey(k)}).slice(0,3);
    if(furns.length<3){defaultFurns(meta.zone).forEach(function(k){if(furns.indexOf(k)<0&&furns.length<3)furns.push(k)})}
    var giftPool=GIFTS.filter(function(g){return g!=="星之果实"});
    if(giftPool.indexOf(d.favGift)<0)d.favGift=rnd(giftPool);
    var likes=(d.likeGifts||[]).filter(function(g){return giftPool.indexOf(g)>=0&&g!==d.favGift}).slice(0,2);
    while(likes.length<2){
      var g2=rnd(giftPool);
      if(g2!==d.favGift&&likes.indexOf(g2)<0)likes.push(g2);
    }
    if(giftPool.indexOf(d.dislikeGift)<0||d.dislikeGift===d.favGift||likes.indexOf(d.dislikeGift)>=0)d.dislikeGift=rnd(giftPool.filter(function(g){return g!==d.favGift&&likes.indexOf(g)<0}));
    return {id:"an"+S_seq(),charId:ch.id,name:d.name,animal:d.animal,emoji:meta.e,zone:meta.zone,size:meta.size,cry:meta.cry||"咕",
      desc:String(d.desc||"").slice(0,60),color:d.color,furnHint:String(d.furnHint||"").slice(0,20),
      favFood:d.favFood,favToy:d.favToy,reason:String(d.reason||""),art:null,furns:furns,
      favGift:d.favGift,likeGifts:likes,dislikeGift:d.dislikeGift,triedGifts:[],
      love:Math.floor(Math.random()*21),clean:80,full:80,mood:60+Math.floor(Math.random()*21),petToday:0,triedFood:[],triedToy:[],chat:[],quests:genQuests(d.name,furns)};
  }catch(e){
    var sa=systemAnimal(ch.name,"猫",fallback.desc,"#d4a373");
    sa.charId=ch.id;sa.desc=fallback.desc;sa.reason=fallback.reason;sa.furnHint=fallback.furnHint;
    return sa;
  }
}
function makeCry(a,text){
  var c=a.cry||"咕";
  var cn=String(text||"").replace(/[，。！？、,.!?~～\s]/g,"");
  if(!cn)return c;
  var c2=cn.slice(0,2);
  if(/[，。！？,.!?~]/.test(String(text||"").charAt(c2.length))||cn.length<=2)c2=cn;
  return c+"……"+c2+"？";
}

/* ============ 地图 / 分区 / 照顾页 ============ */
function renderMap(){
  renderHud();curZone=null;
  setBg("");
  var html='<div class="title">动物园地图</div><div class="ent">The Woodland Map</div><div class="sub" style="margin-top:0">点击分区前往照顾住在那里的动物塑</div>';
  html+=ZONES.map(function(z){
    var list=S.animals.filter(function(a){return a.zone===z.key});
    return '<div class="zonecard" onclick="__IBZOO__.openZone(\''+z.key+'\')">'
      +'<div class="zemoji" style="background:'+ZBG[z.key]+'">'+z.emoji+'</div>'
      +'<div style="flex:1;min-width:0"><div class="nm">'+z.name+' <span style="font-size:11px;color:var(--muted);font-weight:400">('+list.length+')</span></div>'
      +'<div class="ds">'+z.desc+'</div>'
      +(list.length?'<div class="zres">'+list.map(function(a){return '<span>'+a.emoji+' '+esc(a.name)+'</span>'}).join("")+'</div>':'<div class="ds" style="opacity:.7">空置中…</div>')
      +'</div></div>';
  }).join("");
  html+='<button class="btn ghost" onclick="__IBZOO__.startWalk()">🌳 出园放风（¥325）</button>'
    +'<button class="btn ghost" onclick="__IBZOO__.startNew()">➕ 接新角色入园</button>'
    +'<div class="note">森林区是默认安置区；动物会按物种自动分配分区（绵羊→草原区、小丑鱼→海洋馆…）</div>';
  $("screen").innerHTML=html;
}
function openZone(key){
  curZone=key;
  var z=zoneOf(key);
  setBg(ZBG[key]);
  var list=S.animals.filter(function(a){return a.zone===key});
  var html='<button class="btn small ghost" style="margin-bottom:8px" onclick="__IBZOO__.renderMap()">← 返回地图</button>'
    +'<div style="display:flex;gap:10px;align-items:center;margin:8px 0 4px"><div style="font-size:34px">'+z.emoji+'</div><div><div class="title" style="margin:0">'+z.name+'</div><div class="ds">'+z.desc+'</div></div></div>'
    +'<div class="zdeco zd-'+key+'"></div>';
  if(!list.length){
    html+='<div class="empty">这个分区还空空的～<br>等新的动物塑入住吧</div>';
  }else{
    html+=list.map(function(a){
      return '<div class="card acard" onclick="__IBZOO__.renderCare(\''+a.id+'\')">'
        +'<div class="avt" style="background:linear-gradient(135deg,'+a.color+'33,'+a.color+'88)">'+(a.art?'<img src="'+esc(a.art)+'" style="object-fit:contain">':a.emoji)+'</div>'
        +'<div class="info"><div class="aname">'+moodFace(a)+' '+esc(a.name)+'<span class="atag">'+a.emoji+' '+esc(a.animal)+'</span></div><div class="kao">'+(KAO[a.animal]||"₍ᐢ. ̫.ᐢ₎")+'</div>'
        +'<div class="stats">'
        +'<div class="stline"><span class="lb">❤️好感</span><span class="bar b-love"><i style="width:'+Math.min(a.love,100)+'%"></i></span></div>'
        +'<div class="stline"><span class="lb">🍖饱食</span><span class="bar b-full"><i style="width:'+a.full+'%"></i></span></div>'
        +'<div class="stline"><span class="lb">🫧清洁</span><span class="bar b-clean"><i style="width:'+a.clean+'%"></i></span></div>'
        +'<div class="stline"><span class="lb">💜心情</span><span class="bar b-mood"><i style="width:'+(a.mood==null?60:a.mood)+'%"></i></span></div>'
        +'</div><div class="mood">'+moodLine(a)+'</div></div></div>';
    }).join("");
  }
  html+='<div class="note">点卡片进入照顾页面</div>';
  $("screen").innerHTML=html;
}
function renderCare(id){
  var a=getA(id);if(!a){renderMap();return}
  var z=zoneOf(a.zone);
  var svTop=$("screen").scrollTop||0;
  setBg(ZBG[a.zone]);
  var kao=KAO[a.animal]||"₍ᐢ. ̫.ᐢ₎";
  var html='<button class="btn small ghost" style="margin-bottom:6px" onclick="__IBZOO__.openZone(\''+a.zone+'\')">← 返回'+z.name+'</button>'
    +'<div style="text-align:center;margin:8px 0 12px">'
    +'<div class="avt big" style="margin:0 auto 8px;background:linear-gradient(135deg,'+a.color+'33,'+a.color+'88);'+(a.art?'border-radius:22px;':'')+'">'+(a.art?'<img src="'+esc(a.art)+'" style="object-fit:contain">':a.emoji)+'</div>'
    +'<div class="aname" style="justify-content:center;font-size:19px">'+esc(a.name)+'<span class="atag">'+a.emoji+' '+esc(a.animal)+' · '+z.name+'</span></div>'
    +'<div class="kao" style="font-size:16px;text-align:center">'+kao+'</div>'
    +'<div style="font-size:12px;color:var(--muted);margin:5px 0">'+esc(a.desc)+'</div>'
    +(a.reason?'<div class="note" style="margin:0">🧬 塑形理由：'+esc(a.reason)+'</div>':"")
    +'<div style="margin-top:6px">'
    +'<label class="btn small ghost" style="display:inline-block;margin:2px">🖼 上传立绘<input type="file" accept="image/png,image/*" style="display:none" onchange="__IBZOO__.artPicked(this,\''+a.id+'\')"></label>'
    +(a.art?'<button class="btn small ghost" style="display:inline-block;margin:2px" onclick="__IBZOO__.removeArt(\''+a.id+'\')">↩ 换回emoji</button>':"")
    +'<div class="note" style="margin-top:4px">建议透明底 PNG · 自动压缩存储</div>'
    +'</div>'
    +'</div>'
    +'<div class="card"><div class="stats">'
    +'<div class="stline"><span class="lb">❤️好感</span><span class="bar b-love"><i style="width:'+Math.min(a.love,100)+'%"></i></span><b>'+a.love+'</b></div>'
    +'<div class="stline"><span class="lb">🍖饱食</span><span class="bar b-full"><i style="width:'+a.full+'%"></i></span><b>'+a.full+'</b></div>'
    +'<div class="stline"><span class="lb">🫧清洁</span><span class="bar b-clean"><i style="width:'+a.clean+'%"></i></span><b>'+a.clean+'</b></div>'
    +'<div class="stline"><span class="lb">💜心情</span><span class="bar b-mood"><i style="width:'+(a.mood==null?60:a.mood)+'%"></i></span><b>'+(a.mood==null?60:a.mood)+'</b></div>'
    +'</div><div class="mood">'+(a.charId?"🧬 来自角色卡":"🧬 系统小动物")+' · 喜好要自己摸索 🤫（'+a.triedFood.length+'/12 食物 · '+a.triedToy.length+'/12 玩具）</div></div>'
    +'<div id="careSay" class="care-say"'+(a.lastSay?'':' hidden')+'>'+(a.lastSay?('<b>'+esc(a.emoji+' '+a.name)+'</b> '+esc(a.lastSay.x)):'')+'</div>'
    +'<div class="orbbar">'
    +'<button class="orb'+(careTab==="food"?" on":"")+'" id="orb_food" onclick="__IBZOO__.toggleOrb(\'food\')"><span class="ob">🍗</span><span class="ot">喂食</span></button>'
    +'<button class="orb'+(careTab==="clean"?" on":"")+'" id="orb_clean" onclick="__IBZOO__.toggleOrb(\'clean\')"><span class="ob">🛁</span><span class="ot">洗澡</span></button>'
    +'<button class="orb'+(careTab==="play"?" on":"")+'" id="orb_play" onclick="__IBZOO__.toggleOrb(\'play\')"><span class="ob">🎮</span><span class="ot">玩耍</span></button>'
    +'<button class="orb'+(careTab==="furn"?" on":"")+'" id="orb_furn" onclick="__IBZOO__.toggleOrb(\'furn\')"><span class="ob">🏡</span><span class="ot">家具</span></button>'
    +'</div>'
    +'<div class="orbbody'+(careTab==="food"?" open":"")+'" id="ob_food"><div class="vwrap" id="foodChips"></div></div>'
    +'<div class="orbbody'+(careTab==="clean"?" open":"")+'" id="ob_clean"><div class="vwrap" id="cleanChips"></div></div>'
    +'<div class="orbbody'+(careTab==="play"?" open":"")+'" id="ob_play"><div class="vwrap" id="toyChips"></div><div class="note" style="text-align:center">抚摸与'+cleanExtraName(a)+'按现实日期每天一次</div></div>'
    +'<div class="orbbody'+(careTab==="furn"?" open":"")+'" id="ob_furn">'
    +'<div class="chips" style="margin-bottom:2px">'
    +a.quests.map(function(q){
      var fq=q.furn?furnByKey(q.furn):null;if(!fq)return "";
      var owned=(a.furnOwned||[]).indexOf(fq.key)>=0;
      if(owned)return '<span class="chip" style="opacity:.9">'+fq.emoji+' '+fq.name+' ✓</span>';
      if(q.done)return '<button class="chip" onclick="__IBZOO__.buyFurn(\''+a.id+'\',\''+fq.key+'\')">'+fq.emoji+' '+fq.name+' · 💰'+fq.price+'</button>';
      var cond=q.id==="q1"?"试出本命食物":q.id==="q2"?"试出本命玩具":"好感 100";
      return '<button class="chip lockchip" onclick="__IBZOO__.toast(\'🔒 '+cond+'后解锁\')">？？？ 🔒'+cond+'</button>';
    }).join("")
    +'</div>'
    +'<div class="note">🔒 试出本命食物/玩具、把好感养到 100，逐件解锁 · 每件开园心情 +5，集齐三件开园不掉心情</div>'
    +'</div>'
    +'<button class="btn" style="margin-top:18px" onclick="__IBZOO__.vnOpen(\''+a.id+'\')">💬 进入相处模式</button>'
    +'<button class="btn ghost" style="margin:8px auto" onclick="__IBZOO__.shareAnimalCard(\''+a.id+'\')">📮 分享近况卡片</button>'
    +'<div class="note" style="text-align:center">TA 会主动来蹭你、叼东西给你、跟你撒娇</div>';
  $("screen").innerHTML=html;
  $("screen").scrollTop=svTop;
  renderFoodChips(a);renderToyChips(a);renderCleanChips(a);
}
function renderCleanChips(a){
  var brushSlot='<button class="slot'+(brushUsed(a)?" off":"")+'" '+(brushUsed(a)?"disabled":"")+' onclick="__IBZOO__.brushClean(\''+a.id+'\')">'
    +'<div class="se">'+cleanExtraIcon(a)+'</div><div class="sn">'+cleanExtraName(a)+(brushUsed(a)?" ✓":"")+'</div>'
    +'<div class="sk">'+(brushUsed(a)?"明天再来":"清洁+8 · 好感+3 · 每日一次")+'</div></button>';
  $("cleanChips").innerHTML=brushSlot+CLEANS.map(function(n){
    var f=foodBy(n);var cnt=S.inv[f.key]||0;
    var foot="清洁 +"+f.gain+(f.love?" · 好感+"+f.love:"")+" · "+(cnt>0?"库存 ×"+cnt:"缺货");
    return '<button class="slot" '+(cnt<=0?"disabled style=\"opacity:.4\"":"")+' onclick="__IBZOO__.useCleanItem(\''+a.id+'\',\''+n+'\')">'
      +'<div class="se">'+f.emoji+'</div><div class="sn">'+n+'</div><div class="sk">'+foot+'</div></button>';
  }).join("");
}
function artPicked(input,id){
  var f=input.files&&input.files[0];if(!f)return;
  if(!/^image\//.test(f.type)){toast("请选择图片文件");return}
  var rd=new FileReader();
  rd.onload=function(){
    var img=new Image();
    img.onload=function(){
      try{
        var max=320,w=img.width,h=img.height,sc=Math.min(1,max/Math.max(w,h));
        var cv=document.createElement("canvas");
        cv.width=Math.max(1,Math.round(w*sc));cv.height=Math.max(1,Math.round(h*sc));
        cv.getContext("2d").drawImage(img,0,0,cv.width,cv.height);
        var a=getA(id);if(!a)return;
        a.art=cv.toDataURL("image/png");
        save();toast("🖼 立绘已更新！"+a.name+"看起来精神多了");renderCare(id);
      }catch(e){toast("图片处理失败："+(e&&e.message||e))}
    };
    img.onerror=function(){toast("这张图片读不出来，换一张试试")};
    img.src=rd.result;
  };
  rd.onerror=function(){toast("文件读取失败")};
  rd.readAsDataURL(f);
  input.value="";
}
function removeArt(id){var a=getA(id);if(!a)return;a.art=null;save();renderCare(id);toast("已换回 emoji")}
var careTab=null;
function toggleOrb(k){
  careTab=(careTab===k)?null:k;
  ["food","clean","play","furn"].forEach(function(x){
    var b=$("orb_"+x),d=$("ob_"+x);
    if(b)b.className="orb"+(careTab===x?" on":"");
    if(d)d.className="orbbody"+(careTab===x?" open":"");
  });
}
function renderFoodChips(a){
  $("foodChips").innerHTML=FOODS.map(function(n){
    var f=foodBy(n);var cnt=S.inv[f.key]||0;
    var tried=a.triedFood.indexOf(n)>=0;
    var foot=tried?(cnt>0?"库存 ×"+cnt:"缺货"):(cnt>0?"🆕 未试 · ×"+cnt:"缺货");
    return '<button class="slot" '+(cnt<=0?"disabled style=\"opacity:.4\"":"")+' onclick="__IBZOO__.feed(\''+a.id+'\',\''+n+'\')">'
      +'<div class="se">'+f.emoji+'</div><div class="sn">'+n+(tried?" ✓":"")+'</div><div class="sk">'+foot+'</div></button>';
  }).join("");
}
function cleanExtraName(a){
  if(a.zone==="water")return "搓背";
  if(a.zone==="bird")return "理羽";
  return "梳毛";
}
function cleanExtraIcon(a){
  if(a.zone==="water")return "🐠";
  if(a.zone==="bird")return "🪶";
  return "🧹";
}
function useCleanItem(id, itemName){
  var a=getA(id);if(!a)return;
  var f=foodBy(itemName);if(!f)return;
  if((S.inv[f.key]||0)<=0){toast("库存不足，去商店补货 🛒");return}
  S.inv[f.key]--;
  var g=f.gain+upEff("shower");
  a.clean=clamp(a.clean+g,0,100);
  S.cleanUsed=(S.cleanUsed||0)+1;
  save();
  toast(f.emoji+" "+a.name+"洗得干干净净！清洁 +"+g);
  afterAction(a);
  careReact(a,"洗护","园长用"+f.emoji+itemName+"给"+a.name+"洗得干干净净，清洁 +"+g+"。");
}
function renderToyChips(a){
  var petSlot='<button class="slot'+(petUsed(a)?" off":"")+'" '+(petUsed(a)?"disabled":"")+' onclick="__IBZOO__.pet(\''+a.id+'\')">'
    +'<div class="se">🤚</div><div class="sn">抚摸'+(petUsed(a)?" ✓":"")+'</div>'
    +'<div class="sk">'+(petUsed(a)?"明天再来":"好感+"+(8+upEff("brush"))+" · 每日一次")+'</div></button>';
  $("toyChips").innerHTML=petSlot+TOYS.map(function(n){
    var f=foodBy(n);var cnt=S.inv[f.key]||0;
    var tried=a.triedToy.indexOf(n)>=0;
    var foot=tried?(cnt>0?"库存 ×"+cnt:"缺货"):(cnt>0?"🆕 未试 · ×"+cnt:"缺货");
    return '<button class="slot" '+(cnt<=0?"disabled style=\"opacity:.4\"":"")+' onclick="__IBZOO__.playToy(\''+a.id+'\',\''+n+'\')">'
      +'<div class="se">'+f.emoji+'</div><div class="sn">'+n+(tried?" ✓":"")+'</div><div class="sk">'+foot+'</div></button>';
  }).join("");
}
function afterAction(a){checkQuests(a);renderCare(a.id)}
function feed(id,foodName){
  var a=getA(id);if(!a)return;
  var f=foodBy(foodName);
  if((S.inv[f.key]||0)<=0){toast("库存不足，去商店补货 🛒");return}
  S.inv[f.key]--;
  if(a.triedFood.indexOf(foodName)<0)a.triedFood.push(foodName);
  var g=f.gain+upEff("feeder");
  var fav=a.favFood===foodName;
  if(fav){g+=8;toast("✨ "+a.name+" 眼睛一下子亮了——这味道 TA 等好久了！");discover(a,"food",foodName)}
  a.full=clamp(a.full+g,0,100);
  if(fav)a.love=clamp(a.love+3+Math.floor(Math.random()*3),0,LOVEMAX);
  save();
  if(!fav)toast(a.emoji+" "+a.name+(a.triedFood.length<=1?" 吃得很香～":" 吃完了，好像也就还行？")+" 饱食 +"+g);
  afterAction(a);
  careReact(a,"投喂","园长给"+a.name+"喂了"+f.emoji+foodName+(fav?"——这是TA的本命食物！":"")+"，饱食 +"+g+"。");
}
function todayStr(){var d=new Date();return d.getFullYear()+"-"+(d.getMonth()+1)+"-"+d.getDate()}
function yestStr(){var d=new Date();d.setDate(d.getDate()-1);return d.getFullYear()+"-"+(d.getMonth()+1)+"-"+d.getDate()}
function isTodayChecked(){return !!S&&S.lastCheckDate===todayStr()}
function brushUsed(a){return a.lastBrushDate===todayStr()}
function petUsed(a){return a.lastPetDate===todayStr()}
function brushClean(id){
  var a=getA(id);if(!a)return;
  if(brushUsed(a)){toast("今天已经"+cleanExtraName(a)+"过啦，明天再来～");return}
  a.lastBrushDate=todayStr();
  a.clean=clamp(a.clean+8,0,100);a.love=clamp(a.love+3+Math.floor(Math.random()*3),0,LOVEMAX);
  var msg=a.zone==="water"?"🐠 搓得舒舒服服，吐了一串泡泡～":a.zone==="bird"?"🪶 羽毛理得顺顺滑滑～":"🧹 毛顺得发亮～";
  save();toast(msg+"清洁 +8");afterAction(a);
  careReact(a,"梳洗","园长为"+a.name+""+cleanExtraName(a)+"了一次，清洁 +8、好感 +3。");
}
function pet(id){
  var a=getA(id);if(!a)return;
  var g=8+upEff("brush");
  if(petUsed(a)){toast(a.emoji+" 今天已经摸过啦，TA 想留点念想到明天 🙃");return}
  a.lastPetDate=todayStr();
  a.love=clamp(a.love+g,0,LOVEMAX);
  S.petTotal=(S.petTotal||0)+1;
  save();toast("🤚 "+a.name+" 享受地眯起了眼～好感 +"+g+"（今天的份摸完啦）");afterAction(a);
  careReact(a,"摸摸","园长摸了摸"+a.name+"的小脑袋，好感 +"+g+"（今天的份摸完啦）。");
}
function playToy(id,toyName){
  var a=getA(id);if(!a)return;
  var f=foodBy(toyName);if(!f)return;
  if((S.inv[f.key]||0)<=0){toast("库存不足，去商店补货 🛒");return}
  S.inv[f.key]--;
  if(a.triedToy.indexOf(toyName)<0)a.triedToy.push(toyName);
  var fav=a.favToy===toyName;
  var g=f.gain+(fav?10:0);
  if(fav){toast("✨ "+a.name+" 疯了！抱着"+toyName+"满地打滚，这就是 TA 的本命玩具！");discover(a,"toy",toyName)}
  a.full=clamp(a.full-5,0,100);a.clean=clamp(a.clean-5,0,100);
  a.mood=clamp((a.mood==null?60:a.mood)+g,0,100);
  if(fav)a.love=clamp(a.love+3+Math.floor(Math.random()*3),0,LOVEMAX);
  save();
  if(!fav)toast(a.emoji+" 玩了一会"+toyName+"，玩得挺开心～心情 +"+g);
  else toast(a.emoji+" 玩得满地打滚！心情 +"+g+" · 好感 +3");
  afterAction(a);
  careReact(a,"玩耍","园长陪"+a.name+"玩了"+f.emoji+toyName+"，心情 +"+g+(fav?"（这是TA的本命玩具！）":"")+"。");
}
function discover(a,kind,name){
  var zh=kind==="food"?"本命食物":"本命玩具";
  var q=a.quests.find(function(x){return x.id===(kind==="food"?"q1":"q2")});
  if(q&&q.done){toast("💖 "+a.name+"又吃到心爱的"+name+"，幸福地眯起了眼～好感 +3");return}
  toast("🎉 首次发现："+a.name+" 的"+zh+"是「"+name+"」！奖励 ¥80");
  S.money+=80;
  if(q&&!q.done){q.done=true;revealFurn(a,q)}
}
function checkQuests(a){
  trackLove100();
  var q3=a.quests.find(function(q){return q.id==="q3"});
  if(q3&&!q3.done&&a.love>=100){
    q3.done=true;S.money+=80;
    toast("🎉 任务完成："+a.name+" 的好感度到达 100！奖励 ¥80");
    revealFurn(a,q3);
  }
}
function revealFurn(a,q){
  if(!q.furn)return;
  var f=furnByKey(q.furn);
  toast("🏡 解锁了"+esc(a.name)+"的专属家具「"+f.emoji+" "+f.name+"」，去 TA 的照顾页购买摆放吧");
}
function buyFurn(id,key){
  var a=getA(id);if(!a)return;
  var f=furnByKey(key);if(!f)return;
  var q=a.quests.find(function(x){return x.furn===key});
  if(!q||!q.done){toast("🔒 这件家具还没解锁");return}
  if((a.furnOwned||[]).indexOf(key)>=0){toast("已经有了");return}
  if(S.money<f.price){toast("钱不够 💸 先去营业赚点吧");return}
  S.money-=f.price;a.furnOwned=a.furnOwned||[];a.furnOwned.push(key);
  save();toast(f.emoji+" "+f.name+" 摆进了"+esc(a.name)+"的圈舍！TA 蹭了蹭你的手");
  renderCare(a.id);
}


/* ============ 相处模式（视觉小说） ============ */
var vnCur=null;
var vnBusy=false;
function vnOpen(id){
  var a=getA(id);if(!a)return;
  vnCur=id;
  $("vn").classList.add("show");
  if(!a.scene||!a.scene.length){
    a.scene=[];
    vnRender();
    vnGreet(a);
  }else{vnRender()}
}
function vnClose(){vnCur=null;$("vn").classList.remove("show")}
function vnRender(){
  var a=getA(vnCur);if(!a)return;
  var vn=$("vn");
  var z=zoneOf(a.zone);
  vn.innerHTML='<div class="vnhead" style="background:linear-gradient(135deg,'+a.color+'99,'+a.color+'55)">'
    +'<div class="vavt" style="background:rgba(255,255,255,.5)">'+(a.art?'<img src="'+esc(a.art)+'">':a.emoji)+'</div>'
    +'<div><div class="nm">'+esc(a.name)+' <span style="font-size:10px;opacity:.8">'+z.emoji+' '+z.name+'</span></div>'
    +'<div class="st">❤️'+a.love+' 🍖'+a.full+' 🫧'+a.clean+' 💜'+(a.mood==null?60:a.mood)+'</div></div>'
    +(a.charId&&!vnSel?'<button class="vnback" style="margin-right:6px" onclick="__IBZOO__.vnSelStart(\''+a.id+'\')">📤</button>':"")
    +'<button class="vnback" onclick="__IBZOO__.vnClose()">收起 ✕</button></div>'
    +(a.art?'<div class="vnart"><img src="'+esc(a.art)+'"></div>':"")
    +'<div class="vnscene" id="vnscene"></div>'
    +'<div class="vnfoot">'
    +(vnSel!==null?'<div class="vnselbar">📮 已选 '+vnSel.length+' 条（最多 10）<button class="vnmini" onclick="__IBZOO__.vnSelCancel()">取消</button><button class="vnmini" style="background:var(--green)" onclick="__IBZOO__.vnSelSend(\''+a.id+'\')" '+(vnSel.length?"":"disabled")+'>发送 ➤</button></div>':"")
    +(vnBusy?'<div class="vnthink"><i></i>'+esc(a.name)+' 正在酝酿反应…</div>':"")
    +'<div class="vnacts"><button '+(vnBusy?"disabled ":"")+'onclick="__IBZOO__.vnQuick(\'过来让我摸摸\')">🤚 摸摸</button><button '+(vnBusy?"disabled ":"")+'onclick="__IBZOO__.vnQuick(\'你今天过得怎么样？\')">💬 问问近况</button><button '+(vnBusy?"disabled ":"")+'onclick="__IBZOO__.vnQuick(\'想吃点什么吗？\')">🍖 问想吃什么</button><button '+(vnBusy?"disabled ":"")+'onclick="__IBZOO__.vnQuick(\'自己在园里玩会儿吧\')">🍃 让TA自己玩</button><button '+(vnBusy?"disabled ":"")+'onclick="__IBZOO__.vnGiftBag()">🎁 送礼</button></div>'
    +'<div class="vnrow"><input id="vnin" placeholder="'+(vnBusy?esc(a.name)+"正在酝酿反应…":"和 "+esc(a.name)+" 说点什么…")+'" maxlength="90" '+(vnBusy?"disabled ":"")+'onkeydown="__IBZOO__.vnEnter(event)"><button class="btn small" style="flex:0 0 auto" '+(vnBusy?"disabled ":"")+'onclick="__IBZOO__.vnSendBtn()">发送</button></div>'
    +'</div>';
  var sc=$("vnscene");
  sc.innerHTML=a.scene.slice(-40).map(function(l,i){
    var idx=a.scene.length-a.scene.slice(-40).length+i;
    if(vnSel){
      var on=vnSel.indexOf(idx)>=0;
      var rowOpen='<div class="vnselrow'+(on?" on":"")+'" onclick="__IBZOO__.vnSelToggle('+idx+')">';
      if(l.t==="act")return rowOpen+'<div class="vnseldot">'+(on?"✓":"")+'</div><div class="actline">'+esc(l.x)+'</div></div>';
      if(l.t==="me")return rowOpen+'<div class="vnseldot">'+(on?"✓":"")+'</div><div class="vnbub me">'+esc(l.x)+'</div></div>';
      return rowOpen+'<div class="vnseldot">'+(on?"✓":"")+'</div><div class="vnbub"><div class="who">'+esc(a.emoji+" "+a.name)+'</div>'+esc(l.x)+'</div></div>';
    }
    if(l.t==="act")return '<div class="actline">'+esc(l.x)+'</div>';
    if(l.t==="me")return '<div class="vnbub me">'+esc(l.x)+'</div>';
    return '<div class="vnbub"><div class="who">'+esc(a.emoji+" "+a.name)+'</div>'+esc(l.x)+'</div>';
  }).join("");
  sc.scrollTop=sc.scrollHeight;
}
var vnSel=null;
function vnSelStart(id){
  var a=getA(id);if(!a)return;
  if(!a.scene||!a.scene.length){toast("还没有对话可以转发");return}
  vnSel=[];vnRender();
}
function vnSelCancel(){vnSel=null;vnRender()}
function vnSelToggle(idx){
  if(vnSel===null)return;
  var i=vnSel.indexOf(idx);
  if(i>=0)vnSel.splice(i,1);
  else{
    if(vnSel.length>=10){toast("一次最多选 10 条");return}
    vnSel.push(idx);
  }
  vnRender();
}
function vnPush(t,x){
  var a=getA(vnCur);if(!a)return;
  a.scene.push({t:t,x:x});
  if(a.scene.length>80)a.scene=a.scene.slice(-60);
  if(t==="me"){S.chatCount=(S.chatCount||0)+1}
  save();vnRender();
}
function vnQuick(txt){if(vnSel!==null)return;vnSendTxt(txt)}
function vnGiftBag(){
  var a=getA(vnCur);if(!a)return;
  if(vnSel!==null)return;
  var html='<div style="text-align:center"><div style="font-size:36px">🎁</div><div class="title" style="margin:4px 0 2px">背包里的礼物</div>'
    +'<div class="ds">送最爱好感 ×2 · 较喜欢 ×1.5 · 不喜欢不涨好感</div></div>';
  var any=false;
  html+=GIFTS.map(function(n){
    var f=foodBy(n);var cnt=S.inv[f.key]||0;
    if(cnt>0)any=true;
    return '<div class="card row" style="opacity:'+(cnt>0?"1":".45")+'"><div class="ico">'+f.emoji+'</div>'
      +'<div class="mid"><div class="nm">'+n+' <span style="font-size:11px;color:var(--muted)">×'+cnt+'</span></div>'
      +'<div class="ds">'+f.desc+'</div></div>'
      +(cnt>0?'<button class="chip" onclick="__IBZOO__.giveGift(\''+a.id+'\',\''+n+'\')">送出</button>':"")
      +'</div>';
  }).join("");
  if(!any)html+='<div class="empty">背包里还没有礼物<br>去商店的「礼物柜台」看看吧</div>';
  html+='<button class="btn ghost" onclick="__IBZOO__.closeModal()">先不送</button>';
  showModal(html);
}
function giveGift(id,giftName){
  var a=getA(id);if(!a)return;
  var f=foodBy(giftName);if(!f)return;
  if((S.inv[f.key]||0)<=0){toast("没有这件礼物了");return}
  S.inv[f.key]--;
  S.giftTotal=(S.giftTotal||0)+1;
  if(giftName==="星之果实"||a.favGift===giftName)S.favGiftHit=(S.favGiftHit||0)+1;
  a.triedGifts=a.triedGifts||[];
  if(a.triedGifts.indexOf(giftName)<0)a.triedGifts.push(giftName);
  var g=f.gain;
  if(giftName==="星之果实"){
    g=f.gain*2;toast("🌟 "+a.name+"捧着星之果实，眼睛里像落进了整片星空——这是所有生灵都无法拒绝的礼物！（好感 +"+g+"）");
  }else if(a.favGift===giftName){
    g=f.gain*2;toast("💖 "+a.name+"立刻把"+giftName+"抱进怀里，尾巴都摇出残影了——这就是 TA 最想要的礼物！（好感 +"+g+"）");
  }else if((a.likeGifts||[]).indexOf(giftName)>=0){
    g=Math.round(f.gain*1.5);toast("😊 "+a.name+"开心地收下了"+giftName+"，看起来很喜欢～（好感 +"+g+"）");
  }else if(a.dislikeGift===giftName){
    g=0;toast("😅 "+a.name+"犹豫了一下，还是勉强收下了"+giftName+"……TA 其实不太喜欢这个（好感不涨）");
  }else{
    toast("🎁 "+a.name+"收下了"+giftName+"，礼轻情意重～（好感 +"+g+"）");
  }
  a.love=clamp(a.love+g,0,LOVEMAX);
  save();
  closeModal();
  vnPush("act",rnd(actPool(a)));
  vnRender();
  careReact(a,"收到礼物","园长送给"+a.name+"一份礼物："+f.emoji+giftName+"。"+(giftName==="星之果实"?"这是星之果实！":a.favGift===giftName?"这正是TA最想要的礼物！":(a.likeGifts||[]).indexOf(giftName)>=0?"TA 看起来挺喜欢。":a.dislikeGift===giftName?"TA 其实不太喜欢这个。":"")+"好感 +"+g+"。");
}
function vnSendBtn(){var inp=$("vnin");var txt=(inp.value||"").trim();if(!txt)return;inp.value="";vnSendTxt(txt)}
function vnSendTxt(txt){
  var a=getA(vnCur);if(!a||vnBusy)return;
  vnPush("me",txt);
  if(!a.charId){localSysChat(a);return}
  replyAsChar(a,txt);
}
function localSysChat(a){
  vnBusy=true;vnRender();
  setTimeout(function(){
    vnBusy=false;
    if(isSilent(a)){
      vnPush("act",mindAct(a));
      var t;
      if(a.full<30)t="饿……想吃饭。";
      else if(a.clean<30)t="痒痒的……想洗澡。";
      else t=rnd(["摸摸我～","最喜欢你啦","再陪我玩一会儿嘛"]);
      vnPush("an",t);
      return;
    }
    vnPush("act",rnd(actPool(a)));
    var t;
    if(a.full<30)t=makeCry(a,"饿了，饭呢")+ "（饿……想吃饭）";
    else if(a.clean<30)t=makeCry(a,"痒痒的，想洗澡")+"（痒痒的……想洗澡）";
    else t=makeCry(a,rnd(["摸摸我","最喜欢你了","再陪我玩一会儿"]))+"（"+rnd(["摸摸我～","最喜欢你啦","再陪我玩一会儿嘛"])+"）";
    vnPush("an",t);
  },450);
}
function charSysPrompt(a){
  var z=zoneOf(a.zone);
  var favFoodKnown=a.triedFood.indexOf(a.favFood)>=0;
  var favToyKnown=a.triedToy.indexOf(a.favToy)>=0;
  return "【场景】这是一座动物园。你是一只因「塑形」住进「"+z.name+"」的"+a.animal+"，名叫"+a.name+"（体型："+a.size+"型，叫声："+a.cry+"）。照料你的是饲养员"+S.playerName+"——在这座动物园里，TA 是你唯一信任、也唯一听得懂你的人。\n"
  +speciesNote(a)
  +"【你是动物，不是人】你的身体是一只"+a.animal+"：不会说话、不会写字、不会使用手机；表达感情只能用叫声和身体——蹭、舔、轻咬、尾巴、爪子、翅膀、翻肚皮。思考可以像人一样聪明，但行为必须始终是动物。每条回复里都要有至少一个具体的动物身体动作或叫声，绝不能只输出纯人类式的对话。\n"
  +"【当前状态】好感度"+a.love+"，清洁"+a.clean+"，饱食"+a.full+"，心情"+(a.mood==null?60:a.mood)+"。低于30时：用动物的方式向饲养员催促（蹭+叫、叼空食盆、往TA身上蹭脏东西）。\n"
  +"【喜好保密】你的本命食物是"+(favFoodKnown?a.favFood:"？（连饲养员都还没试出来，绝不主动说出名字，只在吃到时表现出明显的喜爱）")
  +"；本命玩具是"+(favToyKnown?a.favToy:"？（同样保密，只在玩到时表现出兴奋）")+"。\n"
  +"【世界观】你的话只有饲养员听得懂——在游客耳中你只是发出叫声。"
  +(isSilent(a)
    ?"你不会发出叫声，你的话以「心声」的形式直接出现在"+S.playerName+"的脑海里。第一行可以是简短的动作或场景描写（体现「声音浮现在脑海」的感觉）；之后的对话直接说人话，不要加叫声、不要加括号翻译。"
    :"输出格式（严格遵守）：第一行写一个简短的动物动作描写（不加括号）。说话必须写成「"+a.cry+"……叫声变化（中文人话翻译）」的形式，例如：喵……喵？（你……怎么了？）、嗷呜——！（太开心了！）。绝大多数回复都应该带叫声；只有当你懒得开口、专注做事、心情微妙时，才可以用「心声」形式：先写一个简短动作（如轻轻咬了咬你的手指），然后声音直接浮现在"+S.playerName+"脑海里，直接说人话、不加括号。")
  +"\n【语言风格】翻译/心声的内容保持角色本人的语气（1~2 句、口语化）。禁止第三人称旁白，禁止解释自己是AI。";
}
function splitActSpeech(content){
  var lines=String(content||"").split("\n").map(function(x){return x.trim()}).filter(function(x){return x.length>0});
  if(lines.length>=2)return {act:lines[0],speech:lines.slice(1).join("\n")};
  return {act:null,speech:lines.join("\n")||"…"};
}
/* 相处模式：真的去和 TA 说话 —— 园长的话作为静默消息发进 TA 的主线对话（不另开频道、不刷主界面），TA 用本人身份回复；
   回复就是剧情（第一行动作描写，之后是话）。没配 API 时退回本地小剧场。 */
function vnTail(a,extra){
  var z=zoneOf(a.zone);
  return "———— 系统附言（不是园长说的话）————\n"
    +"【char动物园 · 相处模式】你现在是住在"+z.name+"的"+a.animal+"「"+a.name+"」。"
    +"请直接回应园长上面那句话：第一行写一个简短的动物动作描写（不加括号），第二行起写你说的话（1~3 句；按你的习惯写成「"+a.cry+"……（翻译）」的叫声，或直接心声）。"
    +"必须用到"+a.animal+"的身体和习性，不要像人类一样说话；保持你本人的性格与口吻，不要提系统或提示词。"
    +(extra?("\n"+extra):"")+"\n只输出回复本身，不要标题、不要解释。";
}
function vnLocalGreet(a){
  vnPush("act",rnd(actPool(a)));
  var hi=rnd(["是饲养员！今天也来看我啦","你来啦！我等你好久了","哼，这么久才来，我都要睡着了"]);
  if(isSilent(a))vnPush("an",hi);else vnPush("an",makeCry(a,hi)+"（"+hi+"）");
}
async function vnGreet(a){
  vnBusy=true;vnRender();
  if(!a.charId){setTimeout(function(){vnLocalGreet(a);vnBusy=false;vnRender()},450);return}
  var ok=false;try{ok=await ztApiOk(a.charId)}catch(e){}
  if(!ok){
    vnLocalGreet(a);
    if(ZT.noai[a.charId]!==1){ZT.noai[a.charId]=1;aiNotice(new Error("没有可用的 API"))}
    vnBusy=false;vnRender();return;
  }
  try{
    var reply=await ztEvent(a,"来到圈舍前","园长（"+S.playerName+"）走进了"+zoneOf(a.zone).name+"，来到你的圈舍前，来看你了。",vnTail(a,"这次是园长刚走到你面前，请你主动和园长打个招呼，带一个亲昵的小动作。"),90000);
    if(!_alive)return;
    var r=splitActSpeech(reply);
    if(r.act)vnPush("act",r.act);
    if(r.speech)vnPush("an",r.speech);
  }catch(e){
    if(!_alive)return;
    if(!aiNotice(e))toast("TA 好像走神了："+shortMsg(e));
    vnPush("act","……（"+a.name+"正窝着打盹，只动了动耳朵）");
    vnPush("an","……（"+a.name+"抬头看了你一眼，又趴回去了）");
  }
  vnBusy=false;vnRender();
}
async function replyAsChar(a,txt){
  vnBusy=true;vnRender();
  vnPush("act","……（"+a.name+"看向你）");
  var phIdx=a.scene.length-1;
  try{
    var reply=await ztSay(a,txt,vnTail(a,""),100000);
    if(!_alive)return;
    var r=splitActSpeech(reply);
    a.scene[phIdx]={t:"act",x:r.act||rnd(actPool(a))};
    if(r.speech)a.scene.push({t:"an",x:r.speech});
    save();
  }catch(e){
    if(!_alive)return;
    a.scene[phIdx]={t:"act",x:"（"+a.name+"打了个哈欠，没理你）"};
    if(!aiNotice(e))toast("回复失败："+shortMsg(e));
  }
  checkQuests(a);
  vnBusy=false;
  vnRender();
}
/* 照顾 / 送礼后的真实回应：把事件作为静默事件发进 TA 的主线对话，TA 用本人身份回应；
   相处模式开着就接进剧情，否则显示在照顾页的「TA 刚刚说」里。 */
function careTail(a,extra){
  return "———— 系统附言（不是园长说的话）————\n"
    +"【char动物园 · 圈舍日常】刚才发生的事只写在上面这条事件里。请以住在"+zoneOf(a.zone).name+"的"+a.animal+"「"+a.name+"」的身份，用你本人的性格，对这件事做一个简短真实的反应：一个动物小动作 + 一句话（总共不超过50字，不要写成长段）。"
    +(extra?("\n"+extra):"")+"\n只输出反应本身，不要提系统或提示词。";
}
function careReact(a,label,evt,extra){
  if(!a||!a.charId)return;
  ztEvent(a,label,evt,careTail(a,extra),70000).then(function(reply){
    if(!reply||!_alive)return;
    var txt=ztStrip(reply).slice(0,240);if(!txt)return;
    a.lastSay={x:txt,at:Date.now()};save();
    if(vnCur===a.id&&$("vn")&&$("vn").classList.contains("show")){
      var r=splitActSpeech(txt);
      if(r.act)vnPush("act",r.act);
      if(r.speech)vnPush("an",r.speech);
    }else{
      var el=$("careSay");
      if(el){el.hidden=false;el.innerHTML='<b>'+esc(a.emoji+" "+a.name)+'</b> '+esc(txt);}
      else toast("💬 "+txt);
    }
  }).catch(function(e){
    if(_alive&&ZT.noai[a.charId]!==1){ZT.noai[a.charId]=1;aiNotice(e)}
  });
}

/* ============ 商店 ============ */
var cart={};
function renderShop(){
  renderHud();
  setBg("");
  cart={};
  renderShopBody();
  updateCartBar();
}
var shopTab=null;
function toggleShopOrb(k){
  shopTab=(shopTab===k)?null:k;
  ["food","clean","toy","gift","up"].forEach(function(x){
    var b=$("sorb_"+x),d=$("sob_"+x);
    if(b)b.className="orb"+(shopTab===x?" on":"");
    if(d)d.className="orbbody"+(shopTab===x?" open":"");
  });
}
function renderShopBody(){
  var html='<div class="vmtop"><div style="font-size:20px">🛒 自动贩卖机</div><div class="ent">The Village Vendor</div><div style="font-size:12px;margin-top:3px;opacity:.8">点分类展开货架 · 点商品加入购物篮 🧺</div></div>'
    +'<div class="orbbar">'
    +'<button class="orb'+(shopTab==="food"?" on":"")+'" id="sorb_food" onclick="__IBZOO__.toggleShopOrb(\'food\')"><span class="ob">🍞</span><span class="ot">食物</span></button>'
    +'<button class="orb'+(shopTab==="clean"?" on":"")+'" id="sorb_clean" onclick="__IBZOO__.toggleShopOrb(\'clean\')"><span class="ob">🧼</span><span class="ot">洗护</span></button>'
    +'<button class="orb'+(shopTab==="toy"?" on":"")+'" id="sorb_toy" onclick="__IBZOO__.toggleShopOrb(\'toy\')"><span class="ob">🪀</span><span class="ot">玩具</span></button>'
    +'<button class="orb'+(shopTab==="gift"?" on":"")+'" id="sorb_gift" onclick="__IBZOO__.toggleShopOrb(\'gift\')"><span class="ob">🎁</span><span class="ot">礼物</span></button>'
    +'<button class="orb'+(shopTab==="up"?" on":"")+'" id="sorb_up" onclick="__IBZOO__.toggleShopOrb(\'up\')"><span class="ob">🔧</span><span class="ot">设施</span></button>'
    +'</div>'
    +'<div class="orbbody'+(shopTab==="food"?" open":"")+'" id="sob_food"><div class="vwrap">'+SHOP.filter(function(s){return s.type==="food"}).map(function(s){return shopSlot(s)}).join("")+'</div></div>'
    +'<div class="orbbody'+(shopTab==="clean"?" open":"")+'" id="sob_clean"><div class="vwrap">'+SHOP.filter(function(s){return s.type==="clean"}).map(function(s){return shopSlot(s)}).join("")+'</div></div>'
    +'<div class="orbbody'+(shopTab==="toy"?" open":"")+'" id="sob_toy"><div class="vwrap">'+SHOP.filter(function(s){return s.type==="toy"}).map(function(s){return shopSlot(s)}).join("")+'</div></div>'
    +'<div class="orbbody'+(shopTab==="gift"?" open":"")+'" id="sob_gift"><div class="vwrap">'+SHOP.filter(function(s){return s.type==="gift"}).map(function(s){return shopSlot(s)}).join("")+'</div></div>'
    +'<div class="orbbody'+(shopTab==="up"?" open":"")+'" id="sob_up">'
    +SHOP.filter(function(s){return s.type==="upgrade"}).map(function(s){
      var lv=upLv(s.key);
      if(lv>=3)return '<div class="card row" style="opacity:.75"><div class="ico">'+s.stages[2].emoji+'</div><div class="mid"><div class="nm">'+s.stages[2].name+' ✅✅✅</div><div class="ds">'+s.stages[2].desc+' · 已满级</div></div></div>';
      var st=s.stages[lv];
      return '<div class="card row"><div class="ico">'+st.emoji+'</div><div class="mid"><div class="nm">'+(lv>0?s.stages[lv-1].name+' ✅ → ':'')+st.name+'（第 '+(lv+1)+'/3 级）</div><div class="ds">'+st.desc+'</div></div><button class="chip" onclick="__IBZOO__.buyUpgrade(\''+s.key+'\')">'+(lv>0?"升级 💰":"💰 ")+st.price+'</button></div>';
    }).join("")
    +'<div class="card row"><div class="ico">🗿</div><div class="mid"><div class="nm">动物雕像</div><div class="ds">为园内一只动物塑立雕像：园所评分 +0.3，营业时游客更关注 TA</div></div><button class="chip" onclick="__IBZOO__.startStatue()">'+(S.statue?"更换":"💰 600")+'</button></div>'
    +'<div class="card row"><div class="ico">🧬</div><div class="mid"><div class="nm">塑形重剂</div><div class="ds">选定一只动物塑重新塑形：物种、外观、喜好、专属家具全部重造（好感/清洁/饱食/立绘/对话记录保留）· 每个物种全园唯一</div></div><button class="chip" onclick="__IBZOO__.startReroll()">💰 2000</button></div>'
    +'<div class="card row" style="opacity:.92"><div class="ico">🚚</div><div class="mid"><div class="nm">送出园外</div><div class="ds">免费 · 把一位动物塑转送到别的动物园安家（重复入住的、想告别的都可以送走 · 档案随之移除）</div></div><button class="chip" onclick="__IBZOO__.startRelease()">免费</button></div>'
    +'</div>'
    +'<div class="note" style="text-align:center">💡 小抄：食物/玩具有「本命」加成，喂对玩对才最大加成；幻想系道具更强也更贵</div>';
  $("screen").innerHTML=html;
}
function shopSlot(s){
  var cnt=S.inv[s.key]||0;
  var qc=cart[s.key]||0;
  return '<div class="slot'+(qc>0?" selq":"")+'" data-slot="'+s.key+'" onclick="__IBZOO__.toggleCart(\''+s.key+'\')">'
    +(qc>0?'<button class="cartdec" onclick="event.stopPropagation();__IBZOO__.decCart(\''+s.key+'\')">−</button><div class="cartn">'+qc+'</div>':"")
    +'<div class="se">'+s.emoji+'</div><div class="sn">'+s.name+'</div>'
    +'<div class="sp">💰'+s.price+'</div>'
    +'<div class="sk">'+(qc>0?'+'+qc+' → '+(cnt+qc):'已有 '+cnt)+'</div>'
    +'</div>';
}
function buyUpgrade(key){
  var s=shopByKey(key);if(!s)return;
  var lv=upLv(key);
  if(lv>=3){toast("已经是最高级啦");return}
  var st=s.stages[lv];
  if(S.money<st.price){toast("钱不够 💸 需要 ¥"+st.price+"，先去营业赚点吧");return}
  S.money-=st.price;S.up[key]=lv+1;save();
  toast("🛠 "+st.name+" 建成！"+st.desc);
  renderShop();
}
function toggleCart(key){
  var s=shopByKey(key);if(!s)return;
  if(s.type==="upgrade"){buyUpgrade(key);return}
  cart[key]=(cart[key]||0)+1;
  refreshShopView();
}
function decCart(key){
  if(!cart[key])return;
  cart[key]--;
  if(cart[key]<=0)delete cart[key];
  refreshShopView();
}
function refreshShopView(){
  var sv=$("screen").scrollTop;
  renderShopBody();
  $("screen").scrollTop=sv;
  updateCartBar();
}
function updateCartBar(){
  var total=0,n=0;
  for(var k in cart){var s=shopByKey(k);if(!s)continue;total+=s.price*cart[k];n+=cart[k]}
  var bar=$("cartbar");
  if(!n){if(bar)bar.remove();return}
  if(!bar){bar=document.createElement("div");bar.id="cartbar";if(ROOT)ROOT.appendChild(bar)}
  bar.innerHTML='🧺 共 '+n+' 件 · 💰'+total+' <button class="chip" style="margin-left:auto;border:0;background:#fff;color:var(--green-d)" onclick="__IBZOO__.checkout()">结账</button> <button class="chip" style="border:0;background:rgba(255,255,255,.2);color:#fff" onclick="__IBZOO__.clearCart()">清空</button>';
}
function hideCartBar(){var bar=$("cartbar");if(bar)bar.remove()}
function clearCart(){cart={};hideCartBar();renderShop()}
function checkout(){
  var total=0;
  for(var k in cart){var s=shopByKey(k);if(!s)continue;total+=s.price*cart[k]}
  if(!total){toast("购物篮是空的");return}
  if(S.money<total){toast("钱不够 💸 一共 ¥"+total+",先去营业赚点吧");return}
  for(var k in cart){
    var s=shopByKey(k);if(!s)continue;
    S.money-=s.price*cart[k];S.inv[k]=(S.inv[k]||0)+cart[k];
  }
  var n=0;for(var k in cart)n+=cart[k];
  S.bigCart=Math.max(S.bigCart||0,n);
  save();hideCartBar();
  toast("🛒 买入了 "+n+" 件商品，共 ¥"+total+"！欢迎再来 ₍ᐢ. ̫.ᐢ₎");
  renderShop();
}
/* ============ 送出园外 ============ */
function startRelease(){
  if(!S.animals.length){toast("园里还没有动物塑");return}
  var html='<div style="text-align:center"><div style="font-size:40px">🚚</div><div class="title" style="margin:4px 0 2px">送出园外</div>'
    +'<div class="ds">选择要转送的动物 · 转出后档案移除，无法找回</div></div>';
  html+=S.animals.map(function(a){
    return '<div class="card acard" onclick="__IBZOO__.confirmRelease(\''+a.id+'\')">'
      +'<div class="avt" style="background:linear-gradient(135deg,'+a.color+'33,'+a.color+'88)">'+(a.art?'<img src="'+esc(a.art)+'" style="object-fit:contain">':a.emoji)+'</div>'
      +'<div class="info"><div class="aname">'+esc(a.name)+'<span class="atag">'+a.emoji+' '+esc(a.animal)+'</span></div>'
      +'<div class="ds">'+esc(a.desc)+'</div></div></div>';
  }).join("");
  html+='<button class="btn ghost" onclick="__IBZOO__.closeModal()">先不送</button>';
  showModal(html);
}
function confirmRelease(id){
  var a=getA(id);if(!a)return;
  showModal('<div style="text-align:center"><div style="font-size:44px">🚚</div><div class="title" style="margin:4px 0 2px">确认转送？</div>'
    +'<div class="ds">'+esc(a.name)+'（'+a.emoji+' '+esc(a.animal)+'）将前往别的动物园安家。<br>TA 的档案、好感与回忆会一起离开，<b>无法找回</b>。</div></div>'
    +'<button class="btn" onclick="__IBZOO__.doRelease(\''+a.id+'\')">确认送出</button>'
    +'<button class="btn ghost" onclick="__IBZOO__.startRelease()">再想想</button>');
}
function doRelease(id){
  var a=getA(id);if(!a)return;
  var idx=S.animals.indexOf(a);
  if(idx>=0)S.animals.splice(idx,1);
  if(S.statue&&S.statue.id===a.id)S.statue=null;
  save();closeModal();
  toast("🚚 "+esc(a.name)+" 已踏上前往新动物园的旅程，一路平安…");
  renderShop();
}
/* ============ 动物雕像 & 塑形重剂 ============ */
function startStatue(){
  if(!S.animals.length){toast("园里还没有动物塑");return}
  var html='<div style="text-align:center"><div style="font-size:40px">🗿</div><div class="title" style="margin:4px 0 2px">选择雕像主角</div>'
    +'<div class="ds">'+(S.statue?"当前雕像："+esc(S.statue.name)+" · 换一座 ¥600（原雕像移除）":"花费 ¥600，让全园游客都记住 TA")+'</div></div>';
  html+=S.animals.map(function(a){
    var cur=S.statue&&S.statue.id===a.id;
    return '<div class="card acard" onclick="__IBZOO__.doStatue(\''+a.id+'\')">'
      +'<div class="avt" style="background:linear-gradient(135deg,'+a.color+'33,'+a.color+'88)">'+(a.art?'<img src="'+esc(a.art)+'" style="object-fit:contain">':a.emoji)+'</div>'
      +'<div class="info"><div class="aname">'+esc(a.name)+'<span class="atag">'+a.emoji+' '+esc(a.animal)+'</span>'+(cur?'<span class="atag" style="background:var(--cz-goldbg);color:var(--cz-goldtx2)">当前雕像</span>':"")+'</div>'
      +'<div class="ds">'+esc(a.desc)+'</div></div></div>';
  }).join("");
  html+='<button class="btn ghost" onclick="__IBZOO__.closeModal()">先不立</button>';
  showModal(html);
}
function doStatue(id){
  var a=getA(id);if(!a)return;
  if(S.money<600){toast("钱不够 💸 雕像需要 ¥600");return}
  S.money-=600;
  S.statue={id:a.id,name:a.name,animal:a.animal,emoji:a.emoji};
  save();closeModal();
  toast("🗿 "+esc(a.name)+"的雕像落成了！以后游客一进园就会先去看 TA");
  renderShop();
}
function startReroll(){
  if(!S.animals.length){toast("园里还没有动物塑");return}
  var r=shopByKey("reroll");
  if(S.money<r.price){toast("钱不够 💸 塑形重剂需要 ¥"+r.price);return}
  var html='<div style="text-align:center"><div style="font-size:40px">🧬</div><div class="title" style="margin:4px 0 2px">选择重塑对象</div>'
    +'<div class="ds">花费 ¥2000，让 TA 换一种活法<br>物种/外观/喜好/专属家具重造 · 好感、立绘和回忆保留</div></div>';
  html+=S.animals.map(function(a){
    return '<div class="card acard" onclick="__IBZOO__.rerollPick(\''+a.id+'\')">'
      +'<div class="avt" style="background:linear-gradient(135deg,'+a.color+'33,'+a.color+'88)">'+(a.art?'<img src="'+esc(a.art)+'" style="object-fit:contain">':a.emoji)+'</div>'
      +'<div class="info"><div class="aname">'+esc(a.name)+'<span class="atag">'+a.emoji+' '+esc(a.animal)+'</span></div>'
      +'<div class="ds">'+esc(a.desc)+'</div></div></div>';
  }).join("");
  html+='<button class="btn ghost" onclick="__IBZOO__.closeModal()">算了，不重塑</button>';
  showModal(html);
}
var rerollTarget=null;
function rerollPick(id){
  rerollTarget=id;
  var html='<div style="text-align:center"><div style="font-size:40px">🧬</div><div class="title" style="margin:4px 0 2px">选择塑形方式</div>'
    +'<div class="ds">TA 将以新的形态回到园中</div></div>'
    +'<button class="btn" onclick="__IBZOO__.doReroll(\'random\')">🎲 完全随机</button>'
    +'<button class="btn ghost" onclick="__IBZOO__.rerollList()">📋 从现有动物中指定</button>'
    +'<div class="card" style="margin-top:10px"><div class="nm" style="margin-bottom:6px">✍️ 让 AI 为 TA 定制新物种</div>'
    +'<div class="vnrow"><input id="customAnimal" class="cz-in" style="margin:0;flex:1;min-width:0" placeholder="输入想要的动物，如：雪豹、锦鲤…" maxlength="12"><button class="btn small" onclick="__IBZOO__.doReroll(\'custom\')">生成</button></div>'
    +'<div class="note">AI 会为你的角色适配生成这个物种的外观与设定</div></div>'
    +'<button class="btn ghost" onclick="__IBZOO__.closeModal()">取消</button>';
  showModal(html);
}
function rerollList(){
  var used=[];
  S.animals.forEach(function(x){if(x.id!==rerollTarget)used.push(x.animal)});
  var html='<div style="text-align:center"><div style="font-size:40px">📋</div><div class="title" style="margin:4px 0 2px">指定动物</div>'
    +'<div class="ds">已被其他动物占用的物种不可选</div></div><div class="vwrap">';
  html+=Object.keys(ANIMALS).map(function(k){
    var m=ANIMALS[k];
    var isUsed=used.indexOf(k)>=0;
    return '<button class="slot" '+(isUsed?"disabled style=\"opacity:.35\"":"")+' onclick="__IBZOO__.doReroll(\'fixed\',\''+k+'\')">'
      +'<div class="se">'+m.e+'</div><div class="sn">'+k+'</div>'
      +'<div class="sk">'+(isUsed?"已被占用":zoneOf(m.zone).name+" · "+m.size)+"</div></button>";
  }).join("");
  html+='</div><button class="btn ghost" onclick="__IBZOO__.rerollPick(\''+rerollTarget+'\')">← 返回</button>';
  showModal(html);
}
async function doReroll(mode,fixAnimal){
  var a=getA(rerollTarget);if(!a)return;
  var r=shopByKey("reroll");
  if(!a.charId){toast("系统小动物不需要重塑，重新开张即可拥有新的开始");return}
  if(S.money<r.price){toast("钱不够 💸");return}
  var custom="";
  if(mode==="custom"){
    custom=($("customAnimal").value||"").trim();
    if(!custom){toast("先输入想要的动物～");return}
  }
  closeModal();
  showLoad("正在为 <b>"+esc(a.name)+"</b> 重新塑形…<br>TA 正在雾里换个形状 🌫","🧬");
  try{
    var brief=await G.getCharBrief(a.charId);
    var chObj={name:a.name,subtitle:brief,id:a.charId};
    var na;
    if(mode==="fixed"){
      na=await makeAnimalFixed(chObj,a.id,fixAnimal);
    }else if(mode==="custom"){
      na=await makeAnimalCustom(chObj,a.id,custom);
    }else{
      na=await makeAnimal(chObj,a.id);
    }
    S.money-=r.price;
    na.id=a.id;na.charId=a.charId;
    na.love=a.love;na.clean=a.clean;na.full=a.full;na.art=a.art;na.mood=a.mood==null?60:a.mood;
    na.lastPetDate=a.lastPetDate;na.lastBrushDate=a.lastBrushDate;
    na.scene=a.scene||[];na.loveMax=a.loveMax||0;
    var idx=S.animals.indexOf(a);
    S.animals[idx]=na;
    save();hideLoad();
    toast("🧬 重塑完成！TA 现在是"+na.emoji+" "+na.animal+"，「"+esc(na.name)+"」");
    go("park");
  }catch(e){hideLoad();if(!aiNotice(e))toast("重塑失败："+shortMsg(e)+"，TA 还是原来的样子")}
}
async function makeAnimalFixed(ch,excludeId,animalName){
  var meta=ANIMALS[animalName];if(!meta)return await makeAnimal(ch,excludeId);
  var out=await G.callGlobal({cfgId:String(ch.id||""),messages:[
    {role:"system",content:"你是动物园设定生成器，只输出严格 JSON。"},
    {role:"user",content:"把角色「"+ch.name+"」塑形为一只"+animalName+"。「"+ch.name+"」的完整资料如下：\n"+(ch.subtitle||"无")+"\n\n请结合角色性格生成设定。只输出 JSON：{name(称呼，外文名必须原样保留),desc(外观描述25~50字，体现角色发色瞳色与气质),color(#d4a373格式),favFood(从 苹果/燕麦饼干/鲜鱼/竹笋/南瓜浓汤/蜂蜜/肉排/莓果派/彩虹果冻/发光浆果/云朵面包/星尘布丁 选),favToy(从 磨牙棒/逗猫棒/松果陀螺/草编滚轮/皮球/毛线球/纸风车/拔河绳/时光铃铛/泡泡龙卷/镜面拼图/无重力积木 选),reason(20~40字，说明物种特质与角色性格的对应),furnHint(20字内性格关键词),favGift(从 花束/软抱枕/手织围巾/蜂蜜罐/小夜灯/缎带礼盒/云朵坐垫/魔法八音盒/彩虹水晶/碎星瓶 选),likeGifts(2个,同列表,不与favGift重复,数组),dislikeGift(1个,同列表,不重复),furns(从 hat/cake/balloon/catTree/cushion/fyarn/rock/pool/icebed/nest/swing/mirror/crystal/starlamp/mushroom/seesaw/hamwheel/igloo/tunnel/pond/hammock/perch/windbell/hoop/moonbed/cauldron/orb/garden/haystack/logbench/fence/scratch/sunspot/mudspa/climbing/birdbath/coral/nutstore/nightden/astrolabe 里挑3个最贴合物种体型与习性的key,数组)}"}
  ]});
  var d=extractJSON(out.content)||{};
  var furns=(d.furns||[]).filter(function(k){return furnByKey(k)}).slice(0,3);
  if(furns.length<3){defaultFurns(meta.zone).forEach(function(k){if(furns.indexOf(k)<0&&furns.length<3)furns.push(k)})}
  var giftPool=GIFTS.filter(function(g){return g!=="星之果实"});
  if(giftPool.indexOf(d.favGift)<0)d.favGift=rnd(giftPool);
  var likes=(d.likeGifts||[]).filter(function(g){return giftPool.indexOf(g)>=0&&g!==d.favGift}).slice(0,2);
  while(likes.length<2){var g2=rnd(giftPool);if(g2!==d.favGift&&likes.indexOf(g2)<0)likes.push(g2)}
  if(giftPool.indexOf(d.dislikeGift)<0||d.dislikeGift===d.favGift||likes.indexOf(d.dislikeGift)>=0)d.dislikeGift=rnd(giftPool.filter(function(g){return g!==d.favGift&&likes.indexOf(g)<0}));
  return {id:"an"+S_seq(),charId:ch.id,name:String(d.name||ch.name).slice(0,20),animal:animalName,emoji:meta.e,zone:meta.zone,size:meta.size,cry:meta.cry||"咕",
    desc:String(d.desc||"").slice(0,60),color:/^#[0-9a-fA-F]{6}$/.test(d.color||"")?d.color:"#d4a373",furnHint:String(d.furnHint||"").slice(0,20),
    favFood:d.favFood,favToy:d.favToy,reason:String(d.reason||""),art:null,furns:furns,
    favGift:d.favGift,likeGifts:likes,dislikeGift:d.dislikeGift,triedGifts:[],
    love:Math.floor(Math.random()*21),clean:80,full:80,mood:60+Math.floor(Math.random()*21),petToday:0,triedFood:[],triedToy:[],chat:[],quests:genQuests(d.name||ch.name,furns)};
}
async function makeAnimalCustom(ch,excludeId,wantName){
  var sp=await genNewSpecies(wantName,ch.name,ch.id);
  var meta=sp;
  var sub2=(ch.subtitle||"")+"。玩家希望这只动物是「"+wantName+"」，请以该物种为基准塑形";
  var base=await makeAnimalFixed({name:ch.name,subtitle:sub2,id:ch.id},excludeId,wantName);
  ANIMALS[wantName]=meta;
  KAO[wantName]=meta.kao||"(・ω・)";
  base.animal=wantName;base.emoji=meta.e;base.zone=meta.zone;base.size=meta.size;base.cry=meta.cry;
  return base;
}



/* ============ 开园随机事件（大富翁式） ============ */
var OPEN_EVENTS=[
 {emoji:"🏆",title:"省动物园大赛",fn:function(S,g){
   var st=starOf();
   var r=st>=4.5?["冠军 🥇",1500]:st>=4?["亚军 🥈",1000]:st>=3.5?["季军 🥉",700]:st>=3?["优秀奖",400]:st>=2.5?["入围奖",150]:["鼓励奖",50];
   S.money+=r[1];
   return "园区代表队参加了省动物园大赛，凭 "+st.toFixed(1)+" 星口碑拿下<b>"+r[0]+"</b>！奖金 ¥"+r[1]+"。星数越高名次越好，把口碑养起来吧"}},
 {emoji:"📺",title:"电视台采访",fn:function(S,g){var m=150+Math.round(starOf()*80);S.money+=m;return "午间新闻来园区做了专题报道，播出后好评如潮，收到观众打赏 ¥"+m}},
 {emoji:"🎁",title:"匿名捐赠",fn:function(S,g){var m=200+Math.floor(Math.random()*300);S.money+=m;return "一位不愿透露姓名的动物爱好者托人送来一箱善款：¥"+m}},
 {emoji:"🔧",title:"水管爆裂",fn:function(S,g){var m=Math.min(S.money,150+Math.floor(Math.random()*150));S.money-=m;return "海洋馆后厨的水管半夜爆了，紧急维修花掉 ¥"+m+"……还好动物们都没受惊"}},
 {emoji:"🕵️",title:"食品安全检查",fn:function(S,g){
   var worst=S.animals.slice().sort(function(a,b){return avgState(a)-avgState(b)})[0];
   if(avgState(worst)>=60){S.money+=250;return "检查组突击抽查，圈舍干净得能照镜子，获评『卫生标兵园区』，奖励 ¥250"}
   var f=Math.min(S.money,120);S.money-=f;return "检查组发现个别圈舍有待打扫，罚款 ¥"+f+"——去关照一下状态最差的 TA 吧"}},
 {emoji:"📱",title:"网红打卡",fn:function(S,g){var m=g*4;S.money+=m;return "一位网红在圈舍前拍了条视频全网转发，粉丝们的小额打赏合计 ¥"+m}},
 {emoji:"🐝",title:"蜜蜂惊魂",fn:function(S,g){S.animals.forEach(function(a){a.mood=clamp((a.mood==null?60:a.mood)-6,0,100)});return "一窝野蜜蜂误入园区，动物们躲了一下午，心情 -6……下次蜂蜜罐先给 TA 们闻闻好了"}},
 {emoji:"🧺",title:"失物招领",fn:function(S,g){var m=80+Math.floor(Math.random()*120);S.money+=m;return "饲养员捡到游客的钱包完璧归赵，失主硬塞了 ¥"+m+" 感谢费"}},
 {emoji:"🎪",title:"流动商贩",fn:function(S,g){S.money+=150;return "冰淇淋车想借园区门口的位置摆摊，一天租金入账 ¥150"}},
 {emoji:"🌦️",title:"突降阵雨",fn:function(S,g){var m=Math.min(S.money,g*3);S.money-=m;return "午后一场急雨，不少游客提前离场，退掉的部分门票损失 ¥"+m+"——好在动物们淋不着"}},
 {emoji:"🚚",title:"新补给到货",fn:function(S,g){
   var pool=SHOP.filter(function(s){return s.type==="food"});
   var got=[];
   for(var i=0;i<4;i++){var f=rnd(pool);S.inv[f.key]=(S.inv[f.key]||0)+1;if(got.indexOf(f.emoji)<0)got.push(f.emoji)}
   return "食品厂的新补给卡车开到了后门，卸下一批试销装："+got.join(" ")+"（随机食物 4 件已入库）"}},
 {emoji:"🎡",title:"玩具厂商赠品",fn:function(S,g){
   var pool=SHOP.filter(function(s){return s.type==="toy"});
   var got=[];
   for(var i=0;i<3;i++){var f=rnd(pool);S.inv[f.key]=(S.inv[f.key]||0)+1;if(got.indexOf(f.emoji)<0)got.push(f.emoji)}
   return "玩具厂商寄来一箱新品试用装："+got.join(" ")+"（随机玩具 3 件已入库）"}},
 {emoji:"🧴",title:"洗护品牌推广",fn:function(S,g){
   var pool=SHOP.filter(function(s){return s.type==="clean"});
   var got=[];
   for(var i=0;i<3;i++){var f=rnd(pool);S.inv[f.key]=(S.inv[f.key]||0)+1;if(got.indexOf(f.emoji)<0)got.push(f.emoji)}
   return "洗护品牌来园区做推广，留下了满满一袋试用装："+got.join(" ")+"（随机洗护 3 件已入库）"}},
 {emoji:"🎀",title:"神秘快递",fn:function(S,g){
   var pool=SHOP.filter(function(s){return s.type==="gift"&&s.key!=="starf"});
   var f=rnd(pool);S.inv[f.key]=(S.inv[f.key]||0)+2;
   return "门口出现一个没有署名的礼盒，拆开是「"+f.name+"」×2——也许是有心人托人捎给动物们的"}}
];

/* ============ 分享到聊天（IB：ctx.chat.mark 落标记 / ctx.chat.send 直接说） ============ */
function loveWord(v){return v>=180?"心意相通，形影不离":v>=140?"深深信赖着园长":v>=100?"把园长当成了家人":v>=60?"渐渐熟悉了这里的日常":v>=30?"还有些认生，但愿意靠近":"初来乍到，正小心观察着"}

/* 记一条「char动物园」标记在 TA 的主对话里（不打断 TA，只是留个记录） */
async function pushMark(label,content,a){
  try{
    if(a&&a.charId)await ztMain(a);
    await CTX.chat.mark({kind:"zoo",label:"char动物园",content:("【"+label+"】"+String(content||"")).slice(0,390)});
    toast("📮 已记进你和"+((a&&a.name)||"TA")+"的主对话（不打断 TA）～");
    return true;
  }catch(e){
    toast("没能记进对话："+shortMsg(e)+"（先在 IB 里打开一个对话再试）");
    return false;
  }
}
/* 用户确认后直接发给 TA：作为你说的话发进 TA 的主对话，TA 会真的回应你 */
async function pushSend(sayText,a){
  var ok=false;
  try{ok=await CTX.ui.confirm("这条会作为你说的话发给"+((a&&a.name)||"TA")+"，TA 会在平时聊天的对话里回应你。确定发送？","发给 TA");}catch(e){ok=false}
  if(!ok)return false;
  try{
    if(a&&a.charId)await ztMain(a);
    var r=await CTX.chat.send(String(sayText||"").slice(0,600));
    if(r===false){toast("发送失败：消息没有发出去");return false}
    toast("📮 已经发给 TA 啦，去聊天里看 TA 怎么回你～");
    return true;
  }catch(e){toast("发送失败："+shortMsg(e));return false}
}

function shareAnimalCard(id){
  var a=getA(id);if(!a)return;
  var z=zoneOf(a.zone);
  var html='<div style="text-align:center"><div style="font-size:40px">📮</div><div class="title" style="margin:4px 0 2px">分享近况</div>'
    +'<div class="ds">记一条标记在你们的主对话里（不打断 TA）<br>或者直接发给 TA，TA 会在聊天里真的回应你</div></div>'
    +'<div class="card" style="margin:12px 0"><div class="nm">'+a.emoji+' '+esc(a.name)+' · '+esc(z.name)+'</div>'
    +'<div class="ds" style="margin-top:4px">❤️好感 '+a.love+' / 200 · 🍖饱食 '+a.full+' · 🫧清洁 '+a.clean+' · 💜心情 '+(a.mood==null?60:a.mood)+'</div>'
    +'<div class="ds" style="margin-top:4px">'+esc(a.desc)+'</div></div>'
    +'<button class="btn" onclick="__IBZOO__.doShareAnimal(\''+a.id+'\',0)">📮 记进当前对话（标记）</button>'
    +'<button class="btn ghost" onclick="__IBZOO__.doShareAnimal(\''+a.id+'\',1)">💬 直接发给 TA</button>'
    +'<button class="btn ghost" onclick="__IBZOO__.closeModal()">先不分享</button>';
  showModal(html);
}
async function doShareAnimal(id,sendNow){
  var a=getA(id);if(!a)return;
  var z=zoneOf(a.zone),mood=a.mood==null?60:a.mood;
  var content="「"+a.name+"」（"+a.emoji+a.animal+" · "+z.name+"）近况：好感 "+a.love+"/200、饱食 "+a.full+"、清洁 "+a.clean+"、心情 "+mood+"，"+loveWord(a.love)+"。外观："+a.desc;
  var ok=sendNow?await pushSend("（Char动物园）"+content,a):await pushMark("近况卡片",content,a);
  if(ok)closeModal();
}
function shareStoryCard(kind){
  var label,content,say;
  if(kind==="walk"&&_lastWalkShare){
    var w=_lastWalkShare;
    var plain=w.acts.map(function(x){return x.text}).join("；");
    if(w.say)plain+="。TA 说："+w.say;
    label="放风趣事";
    content="园长带 "+w.names.join("、")+" 出园放风："+plain;
    say="今天带 "+w.names.join("、")+" 出园放风啦。"+plain;
  }else{
    var l=S&&S.logs&&S.logs[0];
    if(!l){toast("今天还没有营业记录");return}
    var fbs=(_lastFeedBack&&_lastFeedBack.length?_lastFeedBack:[]).map(function(f){return f.who+"："+f.text});
    label="开园日报";
    content=l.title+"。"+(fbs.length?"游客见闻："+fbs.join("；"):l.detail)+(_lastDaySay&&_lastDaySay.x?("。"+_lastDaySay.who+"说："+_lastDaySay.x):"");
    say="（Char动物园 · 开园日报）"+content;
  }
  content=String(content).slice(0,360);
  var pfa=null;if(kind==="walk"&&_lastWalkShare&&_lastWalkShare.aid)pfa=getA(_lastWalkShare.aid);else if(kind!=="walk"&&_lastDaySay&&_lastDaySay.aid)pfa=getA(_lastDaySay.aid);
  _pendingShare={kind:kind,label:label,content:content,say:say.slice(0,520),aid:pfa?pfa.id:""};
  showModal('<div style="text-align:center"><div style="font-size:40px">📮</div><div class="title" style="margin:4px 0 2px">分享「'+esc(label)+'」</div>'
    +'<div class="ds">记进你们的主对话，或者直接发给 TA、等 TA 真的回应</div></div>'
    +'<div class="card" style="margin:12px 0;font-size:12.5px;line-height:1.8">'+esc(content)+'</div>'
    +'<button class="btn" onclick="__IBZOO__.doShareStory(0)">📮 记进当前对话（标记）</button>'
    +'<button class="btn ghost" onclick="__IBZOO__.doShareStory(1)">💬 直接发给 TA</button>'
    +'<button class="btn ghost" onclick="__IBZOO__.closeModal()">先不分享</button>');
}
async function doShareStory(sendNow){
  var d=_pendingShare;if(!d)return;
  var da=(d.aid?getA(d.aid):null);
  var ok=sendNow?await pushSend(d.say,da):await pushMark(d.label,d.content,da);
  if(ok)closeModal();
}
async function vnSelSend(id){
  var a=getA(id);if(!a)return;
  if(!vnSel||!vnSel.length){toast("先勾选要转发的对话");return}
  var z=zoneOf(a.zone);
  var idxs=vnSel.slice().sort(function(x,y){return x-y});
  var plain=[];
  idxs.forEach(function(i){
    var l=a.scene[i];if(!l)return;
    if(l.t==="me")plain.push((S.playerName||player.name)+"："+l.x);
    else if(l.t==="an")plain.push(a.name+"："+l.x);
    else plain.push("（"+l.x+"）");
  });
  if(!plain.length){toast("先勾选要转发的对话");return}
  var content="与「"+a.name+"」（"+a.animal+" · "+z.name+"）在相处模式里的悄悄话："+plain.join(" / ");
  var ok=await pushMark("相处对话",content,a);
  if(ok){vnSel=null;vnRender()}
}


var walkPicking=[];
function startWalk(){
  if(S.animals.length<3){toast("至少要有 3 只动物才能一起放风 🌳");return}
  if(S.money<325){toast("钱不够 💸 放风需要 ¥325");return}
  walkPicking=[];
  var html='<div style="text-align:center"><div style="font-size:40px">🌳</div><div class="title" style="margin:4px 0 2px">出园放风</div><div class="ent">A Walk in the Meadow</div>'
    +'<div class="ds">选 3~5 只动物一起出园撒欢 · ¥325<br>TA 们会互相追逐玩耍，状态随互动起落</div></div>';
  html+=S.animals.map(function(a){
    return '<div class="card acard" id="wp_'+a.id+'" onclick="__IBZOO__.toggleWalkPick(this,\''+a.id+'\')">'
      +'<div class="avt" style="background:linear-gradient(135deg,'+a.color+'33,'+a.color+'88)">'+(a.art?'<img src="'+esc(a.art)+'" style="object-fit:contain">':a.emoji)+'</div>'
      +'<div class="info"><div class="aname">'+esc(a.name)+'<span class="atag">'+a.emoji+' '+esc(a.animal)+'</span></div>'
      +'<div class="ds">'+esc(a.desc)+'</div></div></div>';
  }).join("");
  html+='<button class="btn" id="walkOkBtn" disabled onclick="__IBZOO__.doWalk()">🌳 出发（¥325）</button>'
    +'<button class="btn ghost" onclick="__IBZOO__.closeModal()">先不放</button>';
  showModal(html);
}
function toggleWalkPick(el,id){
  var i=walkPicking.indexOf(id);
  if(i>=0){walkPicking.splice(i,1);el.style.border="";el.style.background=""}
  else{
    if(walkPicking.length>=5){toast("最多 5 只一起放风，草地会被踩秃的 🌱");return}
    walkPicking.push(id);el.style.border="2px solid var(--green)";el.style.background="var(--green-l)";
  }
  var ok=$("walkOkBtn");if(ok)ok.disabled=walkPicking.length<3;
}
async function doWalk(){
  var chosen=S.animals.filter(function(a){return walkPicking.indexOf(a.id)>=0});
  if(chosen.length<3){toast("至少选 3 只哦");return}
  if(S.money<325){toast("钱不够 💸");return}
  S.money-=325;S.walkTotal=(S.walkTotal||0)+1;save();
  closeModal();
  showLoad("动物们正在草地上撒欢…<br>互动采集中，请稍候不要走开～","🌳");
  var lines=[];
  for(var i=0;i<chosen.length;i++){
    var c=chosen[i];
    var line=c.name+"（"+c.animal+"，住在"+zoneOf(c.zone).name+"，性格："+(c.desc||"未知")+"）";
    if(c.charId){
      try{
        var brief=await G.getCharBrief(c.charId);
        if(brief)line+="｜角色背景："+brief.slice(0,300);
      }catch(e){}
    }
    lines.push(line);
  }
  var primary=null;chosen.forEach(function(c){if(c&&c.charId&&!primary)primary=c});
  var acts=null;
  try{
    var out=await G.callGlobal({cfgId:primary?String(primary.charId):"",messages:[
      {role:"system",content:"你是动物园放风互动生成器，只输出严格 JSON。"},
      {role:"user",content:"以下动物今天一起出园放风：\n"+lines.join("\n")+"\n\n生成 3~5 条 TA 们之间发生的互动事件，只输出 JSON 数组，每条：{text:互动描述 30~60 字，要体现各自物种习性与性格反差，写具体的动作和画面,who:这条互动涉及的动物名字数组,mood:心情变化整数(-8~18),full:饱食变化整数(-12~8),clean:清洁变化整数(-12~8)}。互动有好有坏：追逐打闹会弄脏毛、翻到零食摊会加饱食、抢玩具闹别扭会掉心情，合理搭配正负效果。"}
    ]});
    var arr=extractJSON(out.content)||[];
    acts=arr.filter(function(x){return x&&x.text}).slice(0,5).map(function(x){
      function num(v,a,b){return clamp(parseInt(v)||0,a,b)}
      return {text:String(x.text).slice(0,150),who:(x.who||[]).map(String),mood:num(x.mood,-8,18),full:num(x.full,-12,8),clean:num(x.clean,-12,8)};
    });
  }catch(e){}
  if(!acts||!acts.length){
    acts=[
      {text:"TA 们在草坡上追逐了一圈又一圈，扬起细碎的草屑。",who:chosen.slice(0,2).map(function(a){return a.name}),mood:12,full:-4,clean:-8},
      {text:"有人翻到了饲养员藏在树洞旁的小零食，被当场瓜分一空。",who:chosen.map(function(a){return a.name}),mood:6,full:8,clean:-3},
      {text:"玩累的几位瘫在树荫下晒肚皮，尾巴有一搭没一搭地摇。",who:chosen.slice(1).map(function(a){return a.name}),mood:10,full:-6,clean:2}
    ];
  }
  var walkSay="";
  if(primary){
    try{
      walkSay=ztStrip(await ztSay(primary,"今天带你们一起出园放风啦～","———— 系统附言（不是园长说的话）————\n【char动物园 · 放风时间】园长带"+chosen.map(function(x){return x.name}).join("、")+"一起出园放风，草地上刚才发生了这些事：\n"+acts.map(function(x){return "· "+x.text}).join("\n")+"\n请以住在"+zoneOf(primary.zone).name+"的"+primary.animal+"「"+primary.name+"」的身份，用你本人的性格说一句放风感言（30~70字，带一个动物小动作）。只输出这句话。",90000));
      if(!_alive)return;
    }catch(e){if(!_alive)return;if(!aiNotice(e))toast("TA 没能跟来放风："+shortMsg(e))}
  }
  var logsHtml="";
  acts.forEach(function(x){
    var hit=chosen.filter(function(a){return x.who.indexOf(a.name)>=0});
    if(!hit.length)hit=[rnd(chosen)];
    hit.forEach(function(a){
      a.mood=clamp((a.mood==null?60:a.mood)+x.mood,0,100);
      a.full=clamp(a.full+x.full,0,100);
      a.clean=clamp(a.clean+x.clean,0,100);
    });
    var eff="";
    if(x.mood)eff+="💜"+(x.mood>0?"+":"")+x.mood+" ";
    if(x.full)eff+="🍖"+(x.full>0?"+":"")+x.full+" ";
    if(x.clean)eff+="🫧"+(x.clean>0?"+":"")+x.clean;
    logsHtml+='<div class="log-item"><div class="t">'+esc(x.text)+'</div><div class="d">'+hit.map(function(a){return a.emoji+" "+esc(a.name)}).join("、")+'：'+eff+'</div></div>';
  });
  save();hideLoad();renderHud();
  _lastWalkShare={acts:acts,names:chosen.map(function(a){return a.name+"（"+a.animal+"）"}),aid:primary?primary.id:"",who:primary?primary.name:"",say:walkSay};
  showModal('<div style="text-align:center"><div style="font-size:40px">🌳</div><div class="title" style="margin:4px 0 2px">放风归来</div><div class="ent">Back from the Meadow</div><div class="ds">消耗 ¥325 · TA 们玩得很尽兴</div></div>'
    +logsHtml
    +(walkSay?'<div class="card" style="border-color:var(--green)"><div class="nm">💬 '+esc(primary.name)+' 说</div><div class="ds" style="margin-top:3px">'+esc(walkSay)+'</div></div>':"")
    +'<button class="btn" onclick="__IBZOO__.shareStoryCard(\'walk\')">📮 分享放风趣事</button>'
    +'<button class="btn ghost" onclick="__IBZOO__.closeAndMap()">送回圈舍</button>');
}

var FESTIVALS=[
  {test:function(d){return d.getMonth()===0&&d.getDate()===1},name:"元旦",emoji:"🎊",guest:1.5,income:1,note:"新年第一天，游客们揣着祝福涌进园区"},
  {test:function(d){return d.getMonth()===1&&d.getDate()===14},name:"情人节",emoji:"💝",guest:1.4,income:1.2,note:"空气里都是甜甜的，成双成对的游客特别多"},
  {test:function(d){return d.getMonth()===4&&d.getDate()===1},name:"劳动节",emoji:"🔨",guest:1.35,income:1,note:"假期出行高峰，全家出动的小长假"},
  {test:function(d){return d.getMonth()===5&&d.getDate()===1},name:"儿童节",emoji:"🎈",guest:1.6,income:1,note:"孩子们包场的一天，吵吵闹闹也格外可爱"},
  {test:function(d){return d.getMonth()===9&&d.getDate()===1},name:"国庆节",emoji:"🇨🇳",guest:1.5,income:1,note:"黄金周开幕，园区挂起了彩旗"},
  {test:function(d){return d.getMonth()===9&&d.getDate()===31},name:"万圣节",emoji:"🎃",guest:1.3,income:1.1,note:"动物们被装扮成了各种可爱的怪样子，南瓜灯摆上了各个分区"},
  {test:function(d){return d.getMonth()===11&&d.getDate()===25},name:"圣诞节",emoji:"🎄",guest:1.4,income:1.1,note:"园区飘着人造雪，每个圈舍都挂着小铃铛"}
];
function todayFestival(){
  var d=new Date();
  for(var i=0;i<FESTIVALS.length;i++){if(FESTIVALS[i].test(d))return FESTIVALS[i]}
  return null;
}
var WEATHERS=[
  {name:"晴",emoji:"☀️",guest:1.1,income:1,note:"阳光正好，是逛动物园的好天气"},
  {name:"多云",emoji:"⛅",guest:1,income:1,note:"云层挡住了烈日，体感舒适"},
  {name:"阴",emoji:"☁️",guest:.9,income:1,note:"天色有些阴沉"},
  {name:"小雨",emoji:"🌦️",guest:.75,income:1,note:"淅淅沥沥的小雨，游客打起了伞"},
  {name:"大雨",emoji:"🌧️",guest:.55,income:1,note:"大雨滂沱，园区的游客少了很多"},
  {name:"雪",emoji:"🌨️",guest:.85,income:1,note:"雪花落在动物们的毛皮上，别有一番景致"}
];
function todayWeather(){
  var d=new Date();
  var seed=d.getFullYear()*372+d.getMonth()*31+d.getDate();
  var w=Math.abs(Math.sin(seed)*10000)%100;
  var season=(d.getMonth()+1);
  var idx;
  if(w<28)idx=0;
  else if(w<56)idx=1;
  else if(w<76)idx=2;
  else if(w<90)idx=3;
  else idx=(season>=11||season<=2)?5:4;
  return WEATHERS[idx];
}

/* ============ 营业页 ============ */
function ticketDemand(v){
  var stars=starOf();
  var base=12+stars*6;
  var factor=Math.max(0.12,1.5-v/40);
  var n=Math.max(2,Math.round((base+Math.random()*8)*factor));
  n=Math.round(n*(1+upEff("tourbus")));
  return n;
}
function renderBusiness(){
  renderHud();
  setBg("");
  var total=S.totalGuests||0;
  var html='<div class="biztop">'
    +'<div style="font-size:20px">🎪 营业部</div><div class="ent" style="color:var(--cz-goldtx)">The Ticket Office</div>'
    +'<div style="display:flex;justify-content:space-around;margin-top:12px;text-align:center">'
    +'<div><div style="font-size:22px;font-weight:800">'+S.day+'</div><div style="font-size:11px;opacity:.9">经营天数</div></div>'
    +'<div><div style="font-size:22px;font-weight:800">'+starStr(starOf())+'</div><div style="font-size:11px;opacity:.9">当前口碑</div></div>'
    +'<div><div style="font-size:22px;font-weight:800">'+total+'</div><div style="font-size:11px;opacity:.9">累计游客</div></div>'
    +'</div>'
    +'<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:10px">'
    +(todayFestival()?'<span class="chip" style="background:var(--cz-goldbg);border-color:var(--cz-goldbd);color:var(--cz-goldtx)">'+todayFestival().emoji+' '+todayFestival().name+' · 客流×'+todayFestival().guest+(todayFestival().income>1?' 收入×'+todayFestival().income:'')+'</span>':"")
    +'<span class="chip" style="background:transparent;border:1.5px dashed var(--cz-goldbd);color:var(--cz-goldtx)">'+todayWeather().emoji+' '+todayWeather().name+' · 客流×'+todayWeather().guest+'</span>'
    +'</div></div>'
    +'<div class="card"><div class="nm" style="margin-bottom:4px">🎫 门票定价</div>'
    +'<div style="text-align:center;margin:6px 0 2px"><span style="font-size:30px;font-weight:800;color:var(--green-d)">¥'+S.ticket+'</span></div>'
    +'<input type="range" min="5" max="60" step="1" value="'+S.ticket+'" style="width:100%;margin:6px 0" oninput="__IBZOO__.ticketSlide(this.value)">'
    +'<div style="display:flex;justify-content:space-between;font-size:10px;color:var(--muted)"><span>¥5 薄利多销</span><span>¥30</span><span>¥60 豪华路线</span></div>'
    +'<div class="note" id="ticketHint" style="text-align:center">'+ticketHint(S.ticket)+'</div></div>'
    +'<button class="btn" onclick="__IBZOO__.startOpenDay()">🎪 '+(todayFestival()?todayFestival().emoji+" "+todayFestival().name+todayWeather().emoji:"开园迎客")+'！</button>'
    +'<div class="sec">📖 经营日志</div>';
  html+=(S.logs.slice(0,8).map(function(l){return '<div class="log-item"><div class="t">'+esc(l.title)+'</div><div class="d">'+esc(l.detail)+'</div></div>'}).join("")||'<div class="empty">还没有营业记录</div>');
  $("screen").innerHTML=html;
}
function ticketHint(v){
  var stars=starOf();
  var est=Math.round((12+stars*6)*Math.max(0.12,1.5-v/40));
  if(S.up.tourbus)est=Math.round(est*1.15);
  if(v<=10)return "👐 超亲民价：预计每日约 "+est+" 位游客，薄利多销";
  if(v<=20)return "🙂 平价：预计每日约 "+est+" 位游客，稳健之选";
  if(v<=35)return "🤔 偏贵：预计每日约 "+est+" 位游客，靠口碑撑客源";
  if(v<=50)return "💸 高价：预计每日约 "+est+" 位游客，只有铁粉会来";
  return "👑 天价：预计每日约 "+est+" 位游客，看运气了";
}
function ticketSlide(v){
  S.ticket=parseInt(v,10)||20;
  var hint=$("ticketHint");
  if(hint)hint.textContent=ticketHint(S.ticket);
  var big=(ROOT?ROOT.querySelector('.biztop + .card span[style*="font-size:30px"]'):null);
  if(big)big.textContent="¥"+S.ticket;
  save();
}
/* ============ 新手介绍弹窗 ============ */
function showIntroModal(){
  var n=Object.keys(ANIMALS).length;
  var html='<div style="text-align:center"><div style="font-size:40px">🎊</div><div class="title" style="margin:4px 0 2px">欢迎来到 Char动物园 ✨</div>'
    +'<div class="ds">把对话里的 TA 变成「动物塑」接进园中 🐾</div></div>'
    +'<div style="text-align:center;margin:10px 0;font-size:22px">🦁🐼🦊🐧🦄</div>'
    +'<div class="card" style="font-size:12px;line-height:1.9">'
    +'<div class="nm" style="text-align:center;margin-bottom:6px">💖 想要动物塑的 TA 吗？想要照顾你的 TA 吗？</div>'
    +'<b>🧬 动物塑生成</b><br>选角色后 AI 按 TA 的性格塑形成专属动物，目前 <b>'+n+' 种</b>，各有叫声、颜文字和小脾气。可上传透明底 PNG 立绘。物种全园唯一！<br><br>'
    +'<b>🗺️ 五大分区</b><br>🌾草原 · 🌲森林 · 🌊海洋 · 🕊️飞鸟 · ✨奇幻谷，动物按习性自动入住。<br><br>'
    +'<b>🍖 照顾四维</b><br>❤️好感（抚摸/送礼）· 🫧清洁（洗护）· 🍖饱食（喂食）· 💜心情（玩具）。TA 们最爱什么都是保密的，要靠你试出来 🤫<br><br>'
    +'<b>💬 相处模式</b><br>TA 会主动蹭你、叼宝物给你。TA 说的话全世界只有你听得懂——喵……喵？（你……怎么了？）<br><br>'
    +'<b>📋 任务家具 · 🎁 送礼</b><br>完成任务解锁 TA 的专属家具（集齐三件开园不掉心情）；11 种礼物从 🌷 到 🌟星之果实，最爱 ×2、较喜欢 ×1.5、不喜欢不涨好感。<br><br>'
    +'<b>🎪 开园营业 · 🏆 成就 · 🎁 七日签到</b><br>门票自由定价，口碑一星起步慢慢养成；成就墙 + 现实时间签到。缺钱了？去「成就」页最下面翻一翻哦 🩹<br>'
    +'</div>'
    +'<button class="btn" id="introOkBtn" disabled style="opacity:.45">读完再点我（10）</button>';
  showModal(html);
  var left=10;
  var btn=$("introOkBtn");
  if(_introTm){clearInterval(_introTm);_introTm=null}
  if(!btn)return;
  _introTm=setInterval(function(){
    left--;
    if(!_introTm||!btn||!btn.isConnected){if(_introTm)clearInterval(_introTm);_introTm=null;return}
    if(left<=0){
      clearInterval(_introTm);_introTm=null;
      btn.disabled=false;btn.style.opacity=1;btn.textContent="开始我的动物园！🎉";
    }else{
      btn.textContent="读完再点我（"+left+"）";
    }
  },1000);
  btn.onclick=function(){
    if(btn.disabled)return;
    if(_introTm){clearInterval(_introTm);_introTm=null}
    if(S){S.introShown=true;save()}
    closeModal();
  };
}
/* ============ 每日签到 ============ */
var CHECKINS=[
  {d:1,money:100,icon:"🌱",txt:"开园启动资金"},
  {d:2,money:150,item:["apple",3],icon:"🍎",txt:"水果补给"},
  {d:3,money:200,item:["ball",2],icon:"⚽",txt:"玩具补给"},
  {d:4,money:300,item:["soap",3],icon:"🧼",txt:"洗护补给"},
  {d:5,money:400,item:["chew",3],icon:"🦴",txt:"磨牙补给"},
  {d:6,money:600,item:["shampoo",3],icon:"🧴",txt:"香波补给"},
  {d:7,money:1200,item:["starf",1],icon:"👑",txt:"豪华大奖"}
];
function showCheckin(){
  if(!S)return;
  var ck=S.ckDay||1;
  var signed=isTodayChecked();
  var done=signed?ck:ck-1;
  var html='<div style="text-align:center"><div style="font-size:40px">🎁</div><div class="title" style="margin:4px 0 2px">每日签到</div>'
    +'<div class="ds">按现实时间每天一签 · 连续签到拿大奖 · 断签从头再来</div>'
    +'<div class="ds" style="margin-top:2px">本轮进度：'+done+' / 7'+(signed?' · 今天已签 ✓':' · 今天可签第 '+ck+' 天')+'</div></div>'
    +'<div class="ckgrid" style="margin:12px 0">';
  html+=CHECKINS.map(function(c,i){
    var day=i+1;
    var claimed=day<=done;
    var isToday=!signed&&day===ck;
    var cls="ckc"+(claimed?" done":"")+(isToday?" today":"");
    var rew="💰"+c.money+(c.item?" +"+shopByKey(c.item[0]).emoji+"×"+c.item[1]:"");
    if(c.d===7){
      return '<div class="'+cls+'" style="grid-column:1/-1;display:flex;align-items:center;gap:10px;padding:10px">'
        +'<div class="ce" style="font-size:26px">'+(claimed?"✅":"👑")+'</div>'
        +'<div style="text-align:left;flex:1"><div style="font-weight:800">第 7 天 · 大奖</div><div class="ds">'+rew+" · "+c.txt+'</div></div>'
        +(isToday?'<button class="chip" style="border-color:var(--gold);background:var(--cz-goldbg);color:var(--cz-goldtx2)" onclick="__IBZOO__.claimCheckin()">领取</button>':"")
        +'</div>';
    }
    return '<div class="'+cls+'"><div class="ce">'+(claimed?"✅":c.icon)+'</div>'
      +'<div style="font-weight:700;margin-top:2px">第'+c.d+'天</div><div class="ds">'+rew+'</div></div>';
  }).join("");
  html+='</div>';
  if(signed)html+='<div class="note" style="text-align:center">今天已经签到过啦，明天再来～</div>';
  else html+='<button class="btn" onclick="__IBZOO__.claimCheckin()">🎁 领取第 '+ck+' 天签到奖励</button>';
  html+='<button class="btn ghost" onclick="__IBZOO__.closeModal()">先逛逛</button>';
  showModal(html);
}
function claimCheckin(){
  if(!S)return;
  if(isTodayChecked()){toast("今天已经签过啦");showCheckin();return}
  if(S.lastCheckDate===yestStr()&&(S.ckDay||1)<7)S.ckDay=(S.ckDay||1)+1;
  else S.ckDay=1;
  S.ckTotal=(S.ckTotal||0)+1;
  S.ckBest=Math.max(S.ckBest||0,S.ckDay);
  var c=CHECKINS[S.ckDay-1];
  S.lastCheckDate=todayStr();
  if(c.money)S.money+=c.money;
  if(c.item)S.inv[c.item[0]]=(S.inv[c.item[0]]||0)+c.item[1];
  save();renderHud();
  toast("🎁 签到成功（第 "+S.ckDay+"/7 天）！获得 💰"+c.money+(c.item?" +"+shopByKey(c.item[0]).emoji+shopByKey(c.item[0]).name+"×"+c.item[1]:""));
  showCheckin();
}
/* ============ 成就系统 ============ */
var ACHS=[
  /* 经营天数 */
  {id:"a1",icon:"🌅",name:"初来乍到",desc:"累计开园营业 3 天",reward:100,goal:3,stat:"days"},
  {id:"a2",icon:"🎪",name:"常客盈门",desc:"累计开园营业 10 天",reward:300,goal:10,stat:"days"},
  {id:"a3",icon:"👑",name:"百年老店",desc:"累计开园营业 30 天",reward:1000,goal:30,stat:"days"},
  {id:"a30",icon:"🌳",name:"动物园传说",desc:"累计开园营业 60 天",reward:3000,goal:60,stat:"days"},
  /* 游客 */
  {id:"a4",icon:"🧑‍🤝‍🧑",name:"门庭若市",desc:"累计接待 100 位游客",reward:150,goal:100,stat:"guests"},
  {id:"a5",icon:"🚍",name:"游客如织",desc:"累计接待 500 位游客",reward:500,goal:500,stat:"guests"},
  {id:"a18",icon:"🌉",name:"桥梁建筑师",desc:"累计接待 1000 位游客",reward:800,goal:1000,stat:"guests"},
  {id:"a19",icon:"🌍",name:"世界遗产",desc:"累计接待 3000 位游客",reward:2500,goal:3000,stat:"guests"},
  /* 收入 */
  {id:"a12",icon:"💰",name:"小有积蓄",desc:"持有 2000 元",reward:100,goal:2000,stat:"rich"},
  {id:"a13",icon:"🏆",name:"动物园大亨",desc:"持有 5000 元",reward:300,goal:5000,stat:"rich"},
  {id:"a13b",icon:"💎",name:"富可敌国",desc:"持有 10000 元",reward:800,goal:10000,stat:"rich"},
  {id:"a20",icon:"💵",name:"滚滚财源",desc:"累计营业总收入 10000 元",reward:1500,goal:10000,stat:"income"},
  {id:"a20b",icon:"🏦",name:"日进斗金",desc:"累计营业总收入 30000 元",reward:3000,goal:30000,stat:"income"},
  {id:"a21",icon:"🗿",name:"黄金周",desc:"单日营业收入达到 600 元",reward:600,goal:600,stat:"bestDay"},
  {id:"a21b",icon:"🎆",name:"鼎盛之日",desc:"单日营业收入达到 1200 元",reward:1500,goal:1200,stat:"bestDay"},
  /* 好感 */
  {id:"a6",icon:"💗",name:"心意相通",desc:"1 只动物好感度达到过 100",reward:120,goal:1,stat:"love100"},
  {id:"a7",icon:"💞",name:"万人迷",desc:"3 只动物好感度达到过 100",reward:400,goal:3,stat:"love100"},
  {id:"a7b",icon:"💎",name:"命定饲养员",desc:"5 只动物好感度达到过 100",reward:1200,goal:5,stat:"love100"},
  {id:"a28",icon:"💖",name:"全员热恋",desc:"3 只以上动物好感同时达到 200",reward:3000,goal:1,stat:"allLove"},
  /* 收留动物 */
  {id:"a14",icon:"🐾",name:"小小饲养员",desc:"园内住进 2 只动物塑",reward:80,goal:2,stat:"animals"},
  {id:"a15",icon:"🦁",name:"百兽之王",desc:"园内住进 5 只动物塑",reward:300,goal:5,stat:"animals"},
  /* 喂食收集 */
  {id:"a8",icon:"🍽️",name:"试吃大会",desc:"让 1 只动物尝遍全部 12 种食物",reward:150,goal:1,stat:"foodAll"},
  {id:"a25",icon:"🍽",name:"满汉全席",desc:"3 只动物尝遍全部 12 种食物",reward:800,goal:3,stat:"foodAll"},
  {id:"a25b",icon:"👑",name:"御膳房总管",desc:"5 只动物尝遍全部 12 种食物",reward:2000,goal:5,stat:"foodAll"},
  /* 玩具收集 */
  {id:"a9",icon:"🧩",name:"玩具鉴赏家",desc:"让 1 只动物玩遍全部 12 种玩具",reward:150,goal:1,stat:"toyAll"},
  {id:"a26",icon:"🧱",name:"玩具博物馆",desc:"3 只动物玩遍全部 12 种玩具",reward:800,goal:3,stat:"toyAll"},
  {id:"a26b",icon:"🎠",name:"游乐场之王",desc:"5 只动物玩遍全部 12 种玩具",reward:2000,goal:5,stat:"toyAll"},
  /* 家具收集 */
  {id:"a10",icon:"🏡",name:"安居工程",desc:"为 1 只动物集齐全部 3 件专属家具",reward:200,goal:1,stat:"furnAll"},
  {id:"a11",icon:"🏰",name:"梦想庄园",desc:"为 3 只动物集齐全部专属家具",reward:600,goal:3,stat:"furnAll"},
  {id:"a27",icon:"🏰",name:"顶配人生",desc:"5 只动物集齐全部专属家具",reward:2000,goal:5,stat:"furnAll"},
  /* 签到 */
  {id:"a16",icon:"🗓",name:"坚持是美德",desc:"连续签到 7 天（一轮不断）",reward:300,goal:7,stat:"ckStreak"},
  {id:"a16b",icon:"🔁",name:"月复一月",desc:"连续签到 21 天（三轮不断）",reward:1000,goal:21,stat:"ckStreak"},
  {id:"a17",icon:"📅",name:"风雨无阻",desc:"累计签到 30 天",reward:1000,goal:30,stat:"ckTotal"},
  /* 照顾互动 */
  {id:"a22",icon:"💬",name:"话痨饲养员",desc:"累计和动物塑对话 100 句",reward:400,goal:100,stat:"chat"},
  {id:"a22b",icon:"🗣",name:"知心密友",desc:"累计和动物塑对话 300 句",reward:1200,goal:300,stat:"chat"},
  {id:"a23",icon:"🫧",name:"泡泡大师",desc:"累计使用洗护用品 30 次",reward:300,goal:30,stat:"cleanUsed"},
  {id:"a23b",icon:"🛁",name:"浴室主管",desc:"累计使用洗护用品 100 次",reward:1000,goal:100,stat:"cleanUsed"},
  {id:"a24",icon:"🤚",name:"摸头杀",desc:"累计抚摸 30 次（每天限一次）",reward:400,goal:30,stat:"petTotal"},
  {id:"a24b",icon:"💆",name:"摸摸之神",desc:"累计抚摸 100 次",reward:1200,goal:100,stat:"petTotal"},
  /* 送礼 */
  {id:"a34",icon:"🎀",name:"初次心意",desc:"累计送礼 10 次",reward:300,goal:10,stat:"giftTotal"},
  {id:"a35",icon:"💌",name:"投其所好",desc:"送中动物最爱的礼物 10 次",reward:800,goal:10,stat:"favGiftHit"},
  {id:"a36",icon:"🎁",name:"千里送鹅毛",desc:"累计送礼 50 次",reward:2000,goal:50,stat:"giftTotal"},
  /* 杂项 */
  {id:"a29",icon:"🛍",name:"大买家",desc:"单次购物篮一次结账 10 件",reward:200,goal:10,stat:"bigCart"},
  {id:"a29b",icon:"🧺",name:"批发大王",desc:"单次购物篮一次结账 20 件",reward:800,goal:20,stat:"bigCart"},
  /* 放风 */
  {id:"a31",icon:"🌿",name:"草地初体验",desc:"累计带动物出园放风 5 次",reward:300,goal:5,stat:"walkTotal"},
  {id:"a32",icon:"🍃",name:"郊游常客",desc:"累计带动物出园放风 10 次",reward:800,goal:10,stat:"walkTotal"},
  {id:"a33",icon:"🌳",name:"牧野自由行",desc:"累计带动物出园放风 20 次",reward:2000,goal:20,stat:"walkTotal"}
];
function achStat(stat){
  switch(stat){
    case "days":return S.day-1;
    case "guests":return S.totalGuests||0;
    case "love100":return S.animals.filter(function(a){return (a.loveMax||0)>=100}).length;
    case "foodAll":return S.animals.filter(function(a){return a.triedFood.length>=12}).length;
    case "toyAll":return S.animals.filter(function(a){return a.triedToy.length>=12}).length;
    case "furnAll":return S.animals.filter(function(a){return (a.furnOwned||[]).length>=3}).length;
    case "rich":return S.money;
    case "animals":return S.animals.length;
    case "ckStreak":return S.ckBest||0;
    case "ckTotal":return S.ckTotal||0;
    case "income":return S.totalIncome||0;
    case "bestDay":return S.bestDay||0;
    case "chat":return S.chatCount||0;
    case "cleanUsed":return S.cleanUsed||0;
    case "petTotal":return S.petTotal||0;
    case "bigCart":return S.bigCart||0;
    case "walkTotal":return S.walkTotal||0;
    case "giftTotal":return S.giftTotal||0;
    case "favGiftHit":return S.favGiftHit||0;
    case "allLove":return (S.animals.length>=3&&S.animals.every(function(a){return a.love>=200}))?1:0;
  }
  return 0;
}
function achUnlocked(a){return achStat(a.stat)>=a.goal}
function achClaimed(a){return S.achClaimed&&S.achClaimed[a.id]}
function renderAchievements(){
  renderHud();setBg("");
  var got=ACHS.filter(achUnlocked).length;
  var html='<div class="biztop">'
    +'<div style="font-size:20px">🏆 饲养员成就墙</div><div class="ent">The Scrapbook of Deeds</div>'
    +'<div style="font-size:12px;margin-top:3px;opacity:.8">达成 '+got+' / '+ACHS.length+' · 奖励领取后不再重复发放</div></div>'
    +'<div class="sub" style="margin:8px 0 12px">开园天数、游客人数、好感度、收集进度…经营与陪伴的每一步都算数。</div>';
  html+=ACHS.map(function(a){
    var done=achUnlocked(a),claimed=achClaimed(a);
    var cur=achStat(a.stat);
    var pct=Math.min(100,Math.round(cur/a.goal*100));
    return '<div class="card" style="opacity:'+(claimed?".55":done?"1":".85")+'">'
      +'<div class="row" style="align-items:flex-start">'
      +'<div style="font-size:30px;flex:0 0 auto">'+(claimed?"✅":a.icon)+'</div>'
      +'<div style="flex:1;min-width:0">'
      +'<div class="nm">'+a.name+(done&&!claimed?' <span style="color:var(--gold);font-size:11px">可领取</span>':claimed?' <span style="color:var(--muted);font-size:11px">已领取</span>':"")+'</div>'
      +'<div class="ds">'+a.desc+'</div>'
      +'<div class="ds" style="margin-top:3px">进度：'+Math.min(cur,a.goal)+' / '+a.goal+'（'+pct+'%）</div>'
      +'</div>'
      +(done&&!claimed?'<button class="chip" style="flex:0 0 auto;border-color:var(--gold);background:var(--cz-goldbg);color:var(--cz-goldtx2)" onclick="__IBZOO__.claimAch(\''+a.id+'\')">💰'+a.reward+'</button>':"")
      +'</div></div>';
  }).join("");
  html+='<div class="card" style="border-style:dashed;border-color:var(--cz-goldline);background:var(--cz-goldbg)">'
    +'<div class="row">'
    +'<div style="font-size:30px;flex:0 0 auto">🩹</div>'
    +'<div style="flex:1;min-width:0">'
    +'<div class="nm">紧急援助金</div>'
    +'<div class="ds" style="color:var(--cz-goldtx2)">这是作弊按钮，只有万不得已的时候才使用！</div>'
    +'</div>'
    +'<button class="chip" style="flex:0 0 auto;border-color:var(--cz-goldline);background:var(--cz-cloud);color:var(--cz-goldtx2)" onclick="__IBZOO__.cheatMoney()">💰+200</button>'
    +'</div></div>';
  $("screen").innerHTML=html;
}
function cheatMoney(){
  S.money+=200;
  S.cheatCount=(S.cheatCount||0)+1;
  save();renderHud();
  toast("🩹 塞给你 ¥200…（第 "+S.cheatCount+" 次使用，问心有愧吗？）");
}
function claimAch(id){
  var a=ACHS.find(function(x){return x.id===id});if(!a)return;
  if(!achUnlocked(a)){toast("还没达成哦");return}
  if(achClaimed(a)){toast("已经领过啦");return}
  S.achClaimed=S.achClaimed||{};S.achClaimed[id]=true;S.money+=a.reward;
  save();toast("🏆 成就达成「"+a.name+"」！奖励 ¥"+a.reward);
  renderAchievements();
}
function trackLove100(){S.animals.forEach(function(a){if(a.love>=100)a.loveMax=100})}

var bizBusy=false;
async function startOpenDay(){
  if(!S.animals.length){toast("先去园区接角色入园吧");return}
  if(bizBusy)return;
  bizBusy=true;
  closeModal();
  var stars=starOf();
  var fest=todayFestival(),wth=todayWeather();
  var star=null;
  if(S.statue)S.animals.forEach(function(a){if(a.name===S.statue.name&&a.charId)star=a});
  if(!star)S.animals.forEach(function(a){if(a.charId&&(!star||a.love>star.love))star=a});
  var guests=Math.round(ticketDemand(S.ticket)*(fest?fest.guest:1)*wth.guest);
  var evtHtml="";
  if(Math.random()<0.3){
    var ev=rnd(OPEN_EVENTS);
    var t=ev.fn(S,guests);
    evtHtml='<div class="card" style="border-color:var(--gold);background:var(--cz-goldbg)"><div class="nm">'+ev.emoji+' 今日事件 · '+ev.title+'</div><div class="ds" style="margin-top:3px">'+t+'</div></div>';
  }
  showLoad("🎪 游客们陆陆续续进场了…<br>生成完成前请稍候～","🎪");
  await sleep(900);
  showLoad("🚶 游客们正在游览，TA 也在写今天的感言…<br>请稍候，不要离开～","🎡");
  var furnCount=S.animals.reduce(function(s,a){return s+(a.furnOwned||[]).length},0);
  var statueTxt=S.statue?"。园中央立着一座"+S.statue.name+"（"+S.statue.animal+"）的雕像，是本园的招牌明星，游客们对 TA 的关注度最高":"";
  var zooDesc=S.animals.map(function(a){return a.name+"（"+a.animal+"）："+a.desc+(SPECIES_NOTES[a.animal]?"（"+SPECIES_NOTES[a.animal]+"）":"")}).join("\n")+statueTxt;
  var feedBack=[];
  try{
    var res=await G.callGlobal({cfgId:star?String(star.charId):"",messages:[
      {role:"system",content:"你是动物园的游客氛围生成器，只输出严格 JSON。你的文风：像真实的游客随手记录的见闻，具体、生动、有细节，每条内容都要不同。"},
      {role:"user",content:"动物园今日有 "+guests+" 位游客，门票 "+S.ticket+" 元，口碑 "+stars.toFixed(1)+" 星，园内装饰家具 "+furnCount+" 件。\n动物塑：\n"+zooDesc+"\n\n今日环境："+wth.note+"（"+wth.name+"）"+(fest?"。今天是"+fest.name+"："+fest.note:"")+"\n\n生成 3 条游客见闻，只输出 JSON 数组，每条 {who:游客身份（要有具体感，如『带孙子的爷爷』『写生的大学生』，避免笼统的『一位游客』）,text:游客的话 25~45 字}。\n硬性要求：\n1. 每条必须围绕一只具体的动物，写出 TA 此刻的具体行为/神态/与游客的小互动，不要泛泛的『好可爱』\n2. 3 条见闻分别覆盖 3 只不同的动物，至少一条与状态最差的动物有关（若状态都好则自由发挥）\n3. 结合今日环境写：天气和节日要体现在见闻里（如万圣节提到动物的装扮、下雪天提到动物在雪里的样子）\n4. 用词和句式不要重复，上一条出现过的表达不许再用"}
    ]});
    feedBack=extractJSON(res.content)||[];
  }catch(e){}
  if(!feedBack.length){
    feedBack=[{who:"戴草帽的小学生",text:"这些小家伙毛茸茸的，好想抱回家一只！"},
              {who:"举相机的年轻人",text:"快门按个不停，每一只都太上镜了。"}];
  }
  var starSay="";
  if(star){
    try{
      starSay=ztStrip(await ztSay(star,"今天开园啦，来了 "+guests+" 位游客，大家都来看你们了～","———— 系统附言（不是园长说的话）————\n【char动物园 · 开园日】今天动物园开园，来了 "+guests+" 位游客，门票 "+S.ticket+" 元，口碑 "+stars.toFixed(1)+" 星；今日环境："+(wth?wth.name:"")+(fest?"，今天是"+fest.name:"")+"。请以住在"+zoneOf(star.zone).name+"的"+star.animal+"「"+star.name+"」的身份，用你本人的性格说一句开园感受或看到的趣事（30~70字，带一个动物小动作）。只输出这句话。",90000));
      if(!_alive)return;
    }catch(e){if(!_alive)return;if(!aiNotice(e))toast("TA 的今日感言没拿到："+shortMsg(e))}
  }
  _lastDaySay={aid:star?star.id:"",who:star?star.name:"",x:starSay};
  var perGuest=S.ticket+upEff("gate")+upEff("icecream")+upEff("restaurant")+Math.floor(furnCount/2);
  var income=Math.round(guests*perGuest*(fest?fest.income:1));
  S.money+=income;
  S.totalIncome=(S.totalIncome||0)+income;
  S.bestDay=Math.max(S.bestDay||0,income);
  S.animals.forEach(function(a){
    var before=a.clean;
    var bFull=a.full;
    var bMood=a.mood==null?60:a.mood;
    a.clean=clamp(a.clean-12,0,100);
    a.full=clamp(a.full-8,0,100);
    a.mood=clamp(bMood-15+(a.furnOwned||[]).length*5,0,100);
    if(before>=50&&a.clean<50){
      var drop=3+Math.floor(Math.random()*3);
      a.love=clamp(a.love-drop,0,LOVEMAX);
      toast("💔 "+a.name+" 觉得被冷落了…好感 -"+drop+"（清洁跌破 50）");
    }
    if(bFull>=50&&a.full<50){
      var drop2=3+Math.floor(Math.random()*3);
      a.love=clamp(a.love-drop2,0,LOVEMAX);
      toast("💔 "+a.name+" 饿坏了，看你的眼神有点委屈…好感 -"+drop2+"（饱食跌破 50）");
    }
    if(bMood>=50&&a.mood<50){
      var drop3=3+Math.floor(Math.random()*3);
      a.love=clamp(a.love-drop3,0,LOVEMAX);
      toast("💔 "+a.name+" 被游客看得蔫蔫的，提不起劲…好感 -"+drop3+"（心情跌破 50）");
    }
    if(a.love>=100&&!a.loveMax){a.loveMax=1;toast("💗 "+a.name+" 的好感度到达 100！TA 们的心已经完全属于你了（好感上限已提升至 200，可继续加深羁绊）")}
  });
  var worst=S.animals.slice().sort(function(a,b){return avgState(a)-avgState(b)})[0];
  var rep=avgState(worst)>=60?"游客们走时都在夸这家小动物园！":avgState(worst)>=40?"有人嘀咕「有些小家伙蔫蔫的」，得加把劲照顾了。":"有游客抱怨动物没精神，先好好照顾 TA 们吧！";
  S.day++;S.totalGuests=(S.totalGuests||0)+guests;
  _ckShown=false;
  trackLove100();
  var dayTag=(fest?fest.emoji+fest.name+" · ":"")+wth.emoji+wth.name;
  S.logs.unshift({title:"第 "+(S.day-1)+" 天 · "+dayTag+" · "+guests+" 位游客 · ¥"+income,detail:"门票 ¥"+perGuest+"/人（家具 +"+Math.floor(furnCount/2)+"）"+(S.up.gate?"（含拱门）":"")+"。"+rep});
  save();
  var newAch=ACHS.filter(function(x){return achUnlocked(x)&&!achClaimed(x)});
  _lastFeedBack=feedBack.slice(0,3);
  var html='<div class="rptop">'
    +'<div style="font-size:44px">🎉</div><div style="font-size:20px;font-weight:800;margin-top:2px">营业结束</div><div class="ent" style="color:var(--green-d)">A Day Well Spent</div>'
    +'<div class="rpnum">+'+income+'<span style="font-size:16px"> 元</span></div>'
    +'<div style="font-size:12px;opacity:.9">今日 '+guests+' 位游客 · 累计 '+(S.totalGuests)+' 位</div></div>'
    +'<div class="card">'
    +'<div class="rpline"><span>👤 游客</span><span>'+guests+' 位</span></div>'
    +'<div class="rpline"><span>🎫 门票单价</span><span>¥'+perGuest+'（含设施加成）</span></div>'
    +'<div class="rpline"><span>💰 今日收入</span><span><b style="color:var(--gold)">¥'+income+'</b></span></div>'
    +'<div class="rpline"><span>🏦 当前余额</span><span>¥'+S.money+'</span></div>'
    +'</div>'
    +'<div class="sec">🗣 游客见闻</div>'
    +feedBack.slice(0,3).map(function(f){var bad=f.text&&(f.text.indexOf("投诉")>=0||f.text.indexOf("脏")>=0);return '<div class="guest'+(bad?' bad':'')+'"><span class="who">'+esc(f.who||"游客")+'：</span>'+esc(f.text||"")+'</div>'}).join("")
    +'<div class="card" style="font-size:13px">'+esc(rep)+'</div>'
    +(starSay?'<div class="card" style="border-color:var(--green)"><div class="nm">🎤 '+esc(star.name)+' 的今日感言</div><div class="ds" style="margin-top:3px">'+esc(starSay)+'</div></div>':"")
    +evtHtml
    +(newAch.length?'<div class="card" style="border-color:var(--gold);background:var(--cz-goldbg)">🏆 有 <b>'+newAch.length+'</b> 个新成就可以领取啦！去「成就」页看看 👉</div>':"")
    +'<div class="note">⚠️ 开园：清洁 -12、饱食 -8、心情 -15（家具可减免）</div>'
    +'<button class="btn" onclick="__IBZOO__.shareStoryCard(\'day\')">📮 分享开园趣事</button>'
    +'<button class="btn ghost" onclick="__IBZOO__.closeAndMap()">继续照顾</button>';
  hideLoad();
  showModal(html);
  renderHud();
  bizBusy=false;
}
function sleep(ms){return new Promise(function(r){setTimeout(r,ms)})}
/* ============ 日常小事件 ============ */
var EVT_COMMON=[
  {txt:"清晨的阳光晒进园区，",fn:function(a){a.love=clamp(a.love+1,0,LOVEMAX)}},
  {txt:"广播里放起了轻快的音乐，",fn:function(a){a.love=clamp(a.love+2,0,LOVEMAX)}},
  {txt:"新来的志愿者打扫了所有通道，",fn:function(a){a.clean=clamp(a.clean+3,0,100)}},
  {txt:"清晨投喂的时间比平时晚了一点，",fn:function(a){a.full=clamp(a.full-4,0,100)}},
  {txt:"隔壁动物园送来一箱新鲜补给，",fn:function(a){a.full=clamp(a.full+3,0,100)}},
  {txt:"夜里降温了，",fn:function(a){a.clean=clamp(a.clean-3,0,100)}},
  {txt:"检查口新装了一台风扇，",fn:function(a){a.love=clamp(a.love+1,0,LOVEMAX)}}
];
var EVT_ZONE={
  grass:["草地上开出一小片野花，","草坪刚修剪过，满口青草香，","蝴蝶群路过草原区，"],
  forest:["林间的松果落了一地，","枝头来了几只野雀，隔着栏杆social了一早上，","树影下凉快得很，"],
  water:["水循环系统换了新滤芯，池水清澈见底，","饲养缸里多了几株新的水草，","水温刚好调到TA最喜欢的度数，"],
  bird:["高杆上新装了栖木，","飞鸟馆开了天窗，晨光洒进来，","巢箱里垫上了新的软草，"],
  mystic:["奇幻谷清晨起了薄雾，流光在石头间打转，","夜里下了场流星雨，谷里的石头都微微发光，","领地边缘悄悄开出一朵会发光的花，"]
};
var EVT_ACT={
  "小":["把自己塞进新到的纸箱里打滚。","顺着饲养员的裤脚爬了半截，累了挂在那。","发现一颗比自己脑袋还大的坚果，抱着一通啃。"],
  "中":["叼来一根最漂亮的树枝，郑重地摆在你门口。","在属于自己的地盘上刨了个新坑，很满意。","对着玻璃里的倒影臭美了半天。"],
  "大":["把大石头挪了个位置，重新划定了床的范围。","伸展着身板晒了整整一上午太阳。","喉咙里发出满足的咕噜声，半条街都听得见。"],
  "鸟":["衔来一根颜色最顺眼的羽毛，插在你门口的缝里。","清晨练了一段谁也没听过的旋律。","把最爱的小摆件又藏到了新地方。"],
  "水":["把私藏的贝壳一枚枚摆在玻璃前，像在办展览。","对着气泡柱钻来钻去练了一圈新路线。","把最圆润的小石子顶在鼻尖上，献宝似的转圈。"]
};
function dailyEvent(){
  if(!S||!S.animals.length)return;
  var a=rnd(S.animals);
  var g=rnd(EVT_COMMON);
  var z=rnd(EVT_ZONE[a.zone]||EVT_ZONE.forest);
  var act=rnd(EVT_ACT[a.zone==="bird"?"鸟":a.zone==="water"?"水":a.size]||EVT_ACT["中"]);
  var txt=g.txt+z+a.name+act;
  g.fn(a);save();
  showModal('<div style="text-align:center"><div style="font-size:44px">🌅</div><div class="title" style="margin:4px 0 6px">新的一天</div></div>'
    +'<div class="card" style="font-size:14px;line-height:1.9">'+esc(txt)+'</div>'
    +'<button class="btn" onclick="__IBZOO__.closeModal()">开始今天的工作</button>');
}
/* ============ 入口：读档 → 迁移旧档字段 → 每日小事件 → 欢迎页 ============ */
async function boot(){
  S=null;
  try{
    var sv=await G.load();
    if(sv&&sv.animals&&sv.v===2){
      S=sv;
      _seq=S.seq||0;
      if(S.playerName)player.name=S.playerName;else S.playerName=player.name;
      for(var uk in S.up){if(S.up[uk]===true)S.up[uk]=2}
      S.animals.forEach(function(a){
        if(!a.scene)a.scene=[];
        if(!a.cry)a.cry=(ANIMALS[a.animal]||{}).cry||"咕";
        if(!a.furns||a.furns.length<3)a.furns=defaultFurns(a.zone);
        if(!a.furnOwned)a.furnOwned=[];
        if(!a.quests||!a.quests.length||!a.quests[0].furn){
          var oldDone=a.quests?a.quests.map(function(q){return !!q.done}):[];
          a.quests=genQuests(a.name,a.furns);
          a.quests.forEach(function(q,i){q.done=!!oldDone[i]});
        }
        if(a.mood==null)a.mood=60;
        if(!a.triedFood)a.triedFood=[];
        if(!a.triedToy)a.triedToy=[];
        if(!a.triedGifts)a.triedGifts=[];
        if(!a.favGift){
          var gp=GIFTS.filter(function(g){return g!=="星之果实"});
          a.favGift=rnd(gp);
          a.likeGifts=[rnd(gp),rnd(gp)];
          a.dislikeGift=rnd(gp.filter(function(g){return g!==a.favGift}));
        }
      });
      dailyEvent();
    }else{S=null}
  }catch(e){S=null}
  renderWelcome();
}

/*__REAL_PATCHED__*/

/* ============ 园长称呼：IB 不提供账号昵称，默认「园长」，可在 APP 内修改并存入本机 ============ */
function editName(){
  var cur=(S&&S.playerName)||player.name||"园长";
  showModal('<div style="text-align:center"><div style="font-size:40px">👤</div><div class="title" style="margin:4px 0 2px">园长称呼</div>'
    +'<div class="ds">IB 暂不提供账号昵称，这里默认叫你「园长」<br>可以改成喜欢的称呼，保存在本机存档里</div></div>'
    +'<input id="czNameIn" class="cz-in" maxlength="12" placeholder="园长" value="'+esc(cur)+'">'
    +'<button class="btn" onclick="__IBZOO__.saveName()">保存称呼</button>'
    +'<button class="btn ghost" onclick="__IBZOO__.closeModal()">不改了</button>');
  setTimeout(function(){var inp=$("czNameIn");if(inp){try{inp.focus()}catch(e){}}},80);
}
function saveName(){
  var inp=$("czNameIn");
  var v=String((inp&&inp.value)||"").replace(/\s+/g," ").trim().slice(0,12)||"园长";
  player.name=v;
  if(S)S.playerName=v;
  save();
  try{var p=CTX.storage.set(PROFILE_KEY,{name:v});if(p&&p.catch)p.catch(function(){})}catch(e){}
  closeModal();
  if(S)renderHud();else renderWelcome();
  toast("👤 好，以后就叫你「"+v+"」啦～");
}

/* ============ 行内事件桥：模板里的 onclick/onchange/oninput 全部走这里，不向全局散落函数 ============ */
function vnEnter(ev){
  if(ev&&ev.key==="Enter"){ev.preventDefault();vnSendBtn()}
}
var API={
  artPicked:artPicked, backWelcome:backWelcome, brushClean:brushClean, buyFurn:buyFurn, buyUpgrade:buyUpgrade,
  cheatMoney:cheatMoney, checkout:checkout, claimAch:claimAch, claimCheckin:claimCheckin, clearCart:clearCart,
  closeModal:closeModal, closeAndMap:function(){closeModal();renderMap()},
  confirmPick:confirmPick, confirmRelease:confirmRelease, decCart:decCart, doRelease:doRelease, doReroll:doReroll,
  doShareAnimal:doShareAnimal, doShareStory:doShareStory, doStatue:doStatue, doWalk:doWalk, editName:editName,
  feed:feed, giveGift:giveGift, go:go, openZone:openZone, pet:pet, playToy:playToy, removeArt:removeArt,
  renderCare:renderCare, renderMap:renderMap, rerollList:rerollList, rerollPick:rerollPick, saveName:saveName,
  shareAnimalCard:shareAnimalCard, shareStoryCard:shareStoryCard, showCheckin:showCheckin, startNew:startNew,
  startOpenDay:startOpenDay, startRelease:startRelease, startReroll:startReroll, startStatue:startStatue,
  startWalk:startWalk, ticketSlide:ticketSlide, toast:toast, toggleCart:toggleCart, toggleOrb:toggleOrb,
  togglePick:togglePick, toggleShopOrb:toggleShopOrb, toggleWalkPick:toggleWalkPick, useCleanItem:useCleanItem,
  useSystemAnimals:useSystemAnimals, vnClose:vnClose, vnEnter:vnEnter, vnGiftBag:vnGiftBag, vnOpen:vnOpen,
  vnQuick:vnQuick, vnSelCancel:vnSelCancel, vnSelSend:vnSelSend, vnSelStart:vnSelStart, vnSelToggle:vnSelToggle,
  vnSendBtn:vnSendBtn
};

/* ============ 挂载：注入样式 → 搭骨架 → 读称呼与存档 → 进入欢迎页 ============ */
function injectCss(){
  if(document.getElementById(CSS_ID))return;
  var st=document.createElement("style");
  st.id=CSS_ID;
  st.textContent=CSS_TEXT;
  document.head.appendChild(st);
}
function buildDom(){
  HOST.innerHTML='<div id="cz-root">'
    +'<div id="cz-app">'
      +'<header id="hud" class="hide"></header>'
      +'<main id="screen"></main>'
      +'<nav id="tabs" class="hide"></nav>'
    +'</div>'
    +'<div id="vn" class="vn"></div>'
    +'<div id="modalWrap"><div id="modalBox"></div></div>'
    +'<div id="toast"></div>'
    +'<div id="loading"><div class="lemo">🦁</div><div class="ltxt" id="loadTxt">加载中…</div></div>'
    +'</div>';
  ROOT=HOST.querySelector("#cz-root");
}
async function mountApp(host,ctx){
  HOST=host;CTX=ctx;_alive=true;
  try{host.style.padding="0";host.style.overflow="hidden";host.style.display="block";host.style.position="relative"}catch(e){}
  injectCss();
  /* 每次打开都把会话内的临时状态清干净，存档只认 ctx.storage */
  S=null;player={name:"园长"};picking=[];curTab="park";curZone=null;_seq=0;_newGame=false;
  careTab=null;shopTab=null;cart={};vnCur=null;vnBusy=false;vnSel=null;walkPicking=[];rerollTarget=null;bizBusy=false;
  _ckShown=false;_lastWalkShare=null;_pendingShare=null;_lastFeedBack=null;_lastDaySay=null;_saveErrShown=false;
  try{if(_introTm){clearInterval(_introTm);_introTm=null}}catch(e){}
  /* 真实对话层：每次打开重置会话状态，监听 TA 在主线对话里的静默回复 */
  ZT.cid="";ZT.tid="";ZT.name="";ZT.wait=null;ZT.chain=Promise.resolve();ZT.noai={};ZT.probe={};
  buildDom();
  if(!ROOT)return;
  window.__IBZOO__=API;
  _ztMsgFn=ztOnMsg;
  try{if(CTX&&CTX.on)CTX.on("message",_ztMsgFn)}catch(e){}
  showLoad("正在打开动物园…","🦁");
  try{
    var pf=await CTX.storage.get(PROFILE_KEY);
    if(pf&&pf.name)player.name=String(pf.name).slice(0,12);
  }catch(e){}
  try{await boot()}catch(e){if(!aiNotice(e))toast("打开动物园时出了点小状况："+shortMsg(e))}
  hideLoad();
}
function unmountApp(){
  _alive=false;
  try{if(_introTm){clearInterval(_introTm);_introTm=null}}catch(e){}
  try{if(_ztMsgFn&&CTX&&CTX.off)CTX.off("message",_ztMsgFn)}catch(e){}
  try{if(CTX&&CTX.sys&&CTX.sys.clear)CTX.sys.clear()}catch(e){}
  ZT.cid="";ZT.tid="";ZT.name="";ZT.wait=null;ZT.chain=null;_ztMsgFn=null;
  try{var t=ROOT?ROOT.querySelector("#toast"):null;if(t&&t._tm){clearTimeout(t._tm);t._tm=null}}catch(e){}
  try{if(window.__IBZOO__===API)delete window.__IBZOO__}catch(e){try{window.__IBZOO__=null}catch(e2){}}
  S=null;vnCur=null;vnBusy=false;vnSel=null;picking=[];cart={};_pendingShare=null;_lastWalkShare=null;
  ROOT=null;HOST=null;CTX=null;
}

IBApps.register({
  id:"char_zoo",
  name:"char动物园",
  version:"1.0.0",
  sdk:2,
  desc:"把对话里的 TA 变成会说话的动物住进动物园：相处、喂食、梳洗、放风、开园都作为静默消息发进你和 TA 的主线对话、由 TA 本人亲自回应；五大分区、四维照顾、送礼任务、开园经营、成就签到",
  icon:'<circle cx="6.5" cy="9.5" r="1.9"/><circle cx="10.2" cy="6.4" r="1.9"/><circle cx="13.8" cy="6.4" r="1.9"/><circle cx="17.5" cy="9.5" r="1.9"/><path d="M12 11.3c-2.8 0-5 2.1-5 4.5 0 1.6 1.2 2.7 2.8 2.7.9 0 1.4-.4 2.2-.4s1.3.4 2.2.4c1.6 0 2.8-1.1 2.8-2.7 0-2.4-2.2-4.5-5-4.5z"/>',
  mount:function(host,ctx){return mountApp(host,ctx)},
  unmount:function(){unmountApp()}
});
})();
