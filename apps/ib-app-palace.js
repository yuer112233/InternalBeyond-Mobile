/* IB 桌面 APP · 记忆宫殿 v1.0.0
   把 SullyOS「记忆宫殿」的用法搬到 IB：按房间整理想法、卡片式浏览、随时增删改。
   数据不另存一份——直接读写 IB 自己的记忆库（IndexedDB · InternalBeyondDB · memories 表），
   所以：① 你现在已有的记忆进来就能看到，不用搬；② 这里新存的记忆 IB 聊天时照样想得起来。
   写入后会通知主程序的向量索引（IBVec）与字面索引（IBMem）刷新，并清掉它的记忆缓存，
   避免 IB 记忆页还显示旧数据。
   每条记忆的房间＝IB 记忆里的 domain 字段；新建时默认归属「当前打开的那位 TA」。 */
(function(){
  if(!window.IBApps)return;
  var HOST=null,CTX=null,DB=null;
  var MEMS=[],ROOM='',Q='',CUR=null,CURFID='',CURNAME='';
  var DBN='InternalBeyondDB';
  var ROOMS_DEF=['日常','情感','约定','人物','地点','事件'];
  var _loadT=null;

  function esc(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function $i(id){return HOST?HOST.querySelector('#'+id):null}
  function toast(t){try{CTX.ui.toast(t)}catch(e){}}
  function uid(){return 'mem_'+Date.now()+'_'+Math.floor(Math.random()*10000)}
  function fmtT(ts){
    if(!ts)return '';
    var d=new Date(ts),n=new Date();
    var s=new Date(d.getFullYear(),d.getMonth(),d.getDate()),t0=new Date(n.getFullYear(),n.getMonth(),n.getDate());
    var gap=Math.round((t0-s)/86400000);
    var hm=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
    if(gap===0)return '今天 '+hm;
    if(gap===1)return '昨天 '+hm;
    if(gap>1&&gap<7)return gap+' 天前';
    if(d.getFullYear()===n.getFullYear())return (d.getMonth()+1)+'/'+d.getDate();
    return d.getFullYear()+'/'+(d.getMonth()+1)+'/'+d.getDate();
  }

  /* ── 数据库：直接用 IB 主库，不另建 ── */
  function openDB(){
    if(DB)return Promise.resolve(DB);
    return new Promise(function(res,rej){
      var q;
      try{q=indexedDB.open(DBN)}catch(e){rej(new Error('打不开数据库'));return}
      q.onsuccess=function(){
        var d=q.result;
        if(!d.objectStoreNames.contains('memories')){try{d.close()}catch(e){}rej(new Error('NO_STORE'));return}
        DB=d;res(d);
      };
      q.onerror=function(){rej(q.error||new Error('打开数据库失败'))};
      q.onblocked=function(){rej(new Error('数据库被占用，请稍后再试'))};
    });
  }
  function getAll(){
    return openDB().then(function(d){
      return new Promise(function(res,rej){
        var tx=d.transaction('memories','readonly'),rq=tx.objectStore('memories').getAll();
        rq.onsuccess=function(){res(rq.result||[])};
        rq.onerror=function(){rej(rq.error)};
      });
    });
  }
  function putMem(m){
    return openDB().then(function(d){
      return new Promise(function(res,rej){
        var tx=d.transaction('memories','readwrite');
        tx.objectStore('memories').put(m);
        tx.oncomplete=function(){res()};
        tx.onerror=function(){rej(tx.error)};
      });
    });
  }
  function delMem(id){
    return openDB().then(function(d){
      return new Promise(function(res,rej){
        var tx=d.transaction('memories','readwrite');
        tx.objectStore('memories').delete(id);
        tx.oncomplete=function(){res()};
        tx.onerror=function(){rej(tx.error)};
      });
    });
  }
  function notifyIB(){
    try{window._memAllC=null}catch(e){}
    try{window.IBVec&&window.IBVec.touch&&window.IBVec.touch()}catch(e){}
    try{window.IBMem&&window.IBMem.dirty&&window.IBMem.dirty()}catch(e){}
  }

  /* ── 样式 ── */
  function css(){
    var old=document.getElementById('pala-css');if(old)old.remove();
    var st=document.createElement('style');st.id='pala-css';
    st.textContent=''
    +'.pala{position:relative;display:flex;flex-direction:column;height:100%;min-height:0;color:var(--tx);font-family:inherit}'
    +'.pala-top{flex:none;padding:calc(4px + var(--sat,0px)) 14px 8px}'
    +'.pala-hd{display:flex;align-items:baseline;gap:8px;margin:2px 2px 10px}'
    +'.pala-hd b{font-family:var(--serif);font-weight:600;font-size:1.22rem;letter-spacing:0.04em}'
    +'.pala-hd small{font-family:var(--disp);font-weight:300;font-size:0.56rem;letter-spacing:0.22em;color:var(--tx3);text-transform:uppercase}'
    +'.pala-hd .grow{flex:1}'
    +'.pala-add{flex:none;height:32px;padding:0 13px;border-radius:11px;border:1px solid var(--panel-line);background:var(--acc);color:#fff;font-size:0.72rem;letter-spacing:0.06em;cursor:pointer;-webkit-tap-highlight-color:transparent}'
    +'.pala-sr{display:flex;align-items:center;gap:8px;height:38px;padding:0 12px;border-radius:13px;background:var(--panel);border:1px solid var(--panel-line)}'
    +'.pala-sr input{flex:1;min-width:0;border:0;background:transparent;outline:none;color:var(--tx);font-family:inherit;font-size:0.84rem}'
    +'.pala-sr input::placeholder{color:var(--tx3)}'
    +'.pala-dig{flex:none;height:26px;padding:0 10px;border-radius:9px;border:1px solid var(--panel-line);background:var(--soft);color:var(--acc);font-size:0.66rem;font-family:inherit;letter-spacing:0.04em;cursor:pointer;white-space:nowrap;-webkit-tap-highlight-color:transparent}'
    +'.pala-dig:disabled{opacity:0.45}'
    +'.pala-rooms{flex:none;display:flex;gap:7px;overflow-x:auto;padding:9px 14px 10px;scrollbar-width:none}'
    +'.pala-rooms::-webkit-scrollbar{display:none}'
    +'.pala-chip{flex:none;height:29px;padding:0 12px;border-radius:15px;border:1px solid var(--panel-line);background:var(--panel);color:var(--tx2);font-size:0.72rem;cursor:pointer;white-space:nowrap;-webkit-tap-highlight-color:transparent}'
    +'.pala-chip.on{background:var(--acc);border-color:var(--acc);color:#fff}'
    +'.pala-chip i{font-style:normal;opacity:0.62;margin-left:4px;font-size:0.64rem}'
    +'.pala-list{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:0 14px calc(22px + var(--sab,0px))}'
    +'.pala-c{position:relative;background:var(--panel);border:1px solid var(--panel-line);border-radius:17px;padding:13px 15px 12px;margin-bottom:10px;cursor:pointer;-webkit-tap-highlight-color:transparent;box-shadow:0 4px 18px rgba(90,120,170,0.08)}'
    +'.pala-c:active{transform:scale(0.995)}'
    +'body.theme-infernal .pala-c{box-shadow:0 4px 18px rgba(0,0,0,0.22)}'
    +'.pala-ct{display:flex;align-items:flex-start;gap:6px}'
    +'.pala-ct b{flex:1;min-width:0;font-family:var(--serif);font-weight:600;font-size:0.97rem;line-height:1.35;color:var(--tx);word-break:break-word}'
    +'.pala-pin{flex:none;font-size:0.62rem;color:var(--acc);letter-spacing:0.06em}'
    +'.pala-cs{margin-top:5px;font-size:0.78rem;line-height:1.6;color:var(--tx2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}'
    +'.pala-cf{display:flex;align-items:center;gap:7px;margin-top:9px;flex-wrap:wrap}'
    +'.pala-tag{font-size:0.6rem;padding:2px 7px;border-radius:7px;background:var(--soft);color:var(--tx2);border:1px solid var(--panel-line)}'
    +'.pala-tag.dom{color:var(--acc);border-color:rgba(114,168,216,0.4)}'
    +'.pala-tm{font-family:var(--disp);font-weight:300;font-size:0.6rem;letter-spacing:0.06em;color:var(--tx3);margin-left:auto}'
    +'.pala-imp{display:flex;gap:2px}.pala-imp i{width:4px;height:4px;border-radius:50%;background:var(--acc);opacity:0.3}'
    +'.pala-imp i.on{opacity:1}'
    +'.pala-empty{padding:54px 20px;text-align:center;color:var(--tx3);font-size:0.82rem;line-height:1.9}'
    +'.pala-empty b{display:block;font-family:var(--serif);font-size:1rem;color:var(--tx2);margin-bottom:6px}'
    /* 覆盖层 */
    +'.pala-ov{position:absolute;inset:0;z-index:9;background:var(--sheet);display:flex;flex-direction:column;transform:translateY(102%);transition:transform 0.3s cubic-bezier(0.32,0.72,0.28,1);visibility:hidden}'
    +'.pala-ov.on{transform:none;visibility:visible}'
    +'body.theme-infernal .pala-ov{background:#12182c}'
    +'.pala-ovh{flex:none;display:flex;align-items:center;gap:10px;padding:calc(10px + var(--sat,0px)) 16px 10px;border-bottom:1px solid var(--line)}'
    +'.pala-ovh b{flex:1;min-width:0;font-family:var(--serif);font-weight:600;font-size:1rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    +'.pala-x{flex:none;width:30px;height:30px;border-radius:50%;border:1px solid var(--panel-line);background:var(--panel);color:var(--tx2);font-size:0.9rem;cursor:pointer}'
    +'.pala-ovb{flex:1;min-height:0;overflow-y:auto;padding:16px 16px calc(24px + var(--sab,0px))}'
    +'.pala-lb{display:block;font-family:var(--disp);font-weight:300;font-size:0.56rem;letter-spacing:0.2em;color:var(--tx3);text-transform:uppercase;margin:16px 2px 6px}'
    +'.pala-lb:first-child{margin-top:0}'
    +'.pala-in,.pala-ta{width:100%;box-sizing:border-box;border:1px solid var(--panel-line);border-radius:12px;background:var(--soft);color:var(--tx);font-family:inherit;font-size:0.86rem;padding:10px 12px;outline:none}'
    +'.pala-ta{min-height:150px;line-height:1.7;resize:vertical}'
    +'.pala-body{font-size:0.88rem;line-height:1.85;color:var(--tx);white-space:pre-wrap;word-break:break-word}'
    +'.pala-meta{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}'
    +'.pala-meta span{font-size:0.64rem;color:var(--tx3);padding:3px 8px;border-radius:8px;background:var(--soft);border:1px solid var(--panel-line)}'
    +'.pala-acts{display:flex;gap:8px;margin-top:20px;flex-wrap:wrap}'
    +'.pala-btn{flex:1;min-width:84px;height:40px;border-radius:12px;border:1px solid var(--panel-line);background:var(--panel);color:var(--tx2);font-size:0.78rem;cursor:pointer;font-family:inherit}'
    +'.pala-btn.pri{background:var(--acc);border-color:var(--acc);color:#fff}'
    +'.pala-btn.dan{color:#c2504e;border-color:rgba(194,80,78,0.35)}'
    +'.pala-row{display:flex;gap:8px}.pala-row>*{flex:1;min-width:0}'
    +'.pala-sel{width:100%;box-sizing:border-box;height:40px;border:1px solid var(--panel-line);border-radius:12px;background:var(--soft);color:var(--tx);font-family:inherit;font-size:0.84rem;padding:0 10px;outline:none}'
    +'.pala-hint{font-size:0.68rem;color:var(--tx3);line-height:1.7;margin-top:6px}';
    document.head.appendChild(st);
  }

  /* ── 渲染 ── */
  function domains(){
    var m={},arr=[];
    MEMS.forEach(function(x){var d=String(x.domain||'日常');m[d]=(m[d]||0)+1});
    ROOMS_DEF.forEach(function(d){if(m[d]){arr.push([d,m[d]]);delete m[d]}});
    Object.keys(m).sort().forEach(function(d){arr.push([d,m[d]])});
    return arr;
  }
  function visible(){
    var q=Q.trim().toLowerCase();
    return MEMS.filter(function(x){
      if(ROOM&&String(x.domain||'日常')!==ROOM)return false;
      if(!q)return true;
      var s=(String(x.title||'')+' '+String(x.content||'')+' '+(x.tags||[]).join(' ')).toLowerCase();
      return s.indexOf(q)>=0;
    }).sort(function(a,b){
      if(!!b.pinned!==!!a.pinned)return (b.pinned?1:0)-(a.pinned?1:0);
      return (Number(b.eventTime||b.created)||0)-(Number(a.eventTime||a.created)||0);
    });
  }
  function cardHTML(m){
    var imp=Math.max(1,Math.min(10,Number(m.importance)||5));
    var dots='';for(var i=0;i<10;i++)dots+='<i class="'+(i<imp?'on':'')+'"></i>';
    var tags=(m.tags||[]).slice(0,3).map(function(t){return '<span class="pala-tag">'+esc(t)+'</span>'}).join('');
    return '<div class="pala-c" data-id="'+esc(m.id)+'">'
      +'<div class="pala-ct"><b>'+esc(m.title||'（未命名）')+'</b>'
      +(m.pinned?'<span class="pala-pin">置顶</span>':'')+'</div>'
      +(m.summary||m.content?'<div class="pala-cs">'+esc(String(m.summary||m.content).slice(0,120))+'</div>':'')
      +'<div class="pala-cf"><span class="pala-tag dom">'+esc(m.domain||'日常')+'</span>'+tags
      +'<span class="pala-imp">'+dots+'</span>'
      +'<span class="pala-tm">'+esc(fmtT(m.eventTime||m.created))+'</span></div></div>';
  }
  function paint(){
    var list=$i('pala-list');if(!list)return;
    var arr=visible();
    var rooms=domains();
    var chips='<button class="pala-chip'+(ROOM?'':' on')+'" data-room="">全部<i>'+MEMS.length+'</i></button>';
    rooms.forEach(function(r){
      chips+='<button class="pala-chip'+(ROOM===r[0]?' on':'')+'" data-room="'+esc(r[0])+'">'+esc(r[0])+'<i>'+r[1]+'</i></button>';
    });
    var rb=$i('pala-rooms');if(rb)rb.innerHTML=chips;
    if(!arr.length){
      list.innerHTML='<div class="pala-empty"><b>'+(MEMS.length?'这个房间还空着':'宫殿还没有记忆')+'</b>'
        +(MEMS.length?'换个房间看看，或点右上「＋」放一条进来。':'点右上「＋」放进第一条记忆；IB 里已有的记忆会自动出现在这里。')+'</div>';
    }else{
      list.innerHTML=arr.map(cardHTML).join('');
    }
    var cnt=$i('pala-cnt');if(cnt)cnt.textContent=arr.length+' 条';
  }

  function detailHTML(m){
    var imp=Math.max(1,Math.min(10,Number(m.importance)||5));
    var tags=(m.tags||[]).map(function(t){return '<span class="pala-tag">'+esc(t)+'</span>'}).join('');
    return '<div class="pala-ovb">'
      +'<div class="pala-lb">房间</div><div><span class="pala-tag dom">'+esc(m.domain||'日常')+'</span> '+tags+'</div>'
      +'<div class="pala-lb">记忆</div><div class="pala-body">'+esc(m.content||'（没有正文）')+'</div>'
      +'<div class="pala-meta">'
      +(m.createdByName?'<span>记于 '+esc(m.createdByName)+'</span>':'')
      +(m.eventTime?'<span>发生 '+esc(fmtT(m.eventTime))+'</span>':'')
      +'<span>写入 '+esc(fmtT(m.created))+'</span>'
      +'<span>重要度 '+imp+'/10</span>'
      +(m.dormant?'<span>已休眠</span>':'')
      +'</div>'
      +'<div class="pala-acts">'
      +'<button class="pala-btn" data-act="pin">'+(m.pinned?'取消置顶':'置顶')+'</button>'
      +'<button class="pala-btn" data-act="edit">编辑</button>'
      +'<button class="pala-btn dan" data-act="del">删除</button>'
      +'</div></div>';
  }

  function openSheet(title,bodyHTML){
    var ov=$i('pala-ov');if(!ov)return;
    ov.innerHTML='<div class="pala-ovh"><b>'+esc(title)+'</b><button class="pala-x" data-close="1">✕</button></div>'+bodyHTML;
    ov.classList.add('on');
    var x=ov.querySelector('[data-close]');if(x)x.onclick=closeSheet;
    return ov;
  }
  function closeSheet(){var ov=$i('pala-ov');if(ov)ov.classList.remove('on')}

  function showDetail(m){
    var ov=openSheet('记忆',detailHTML(m));
    var memo=m;
    ov.querySelectorAll('[data-act]').forEach(function(b){
      b.onclick=async function(){
        var a=b.getAttribute('data-act');
        if(a==='pin'){
          memo=Object.assign({},memo,{pinned:!memo.pinned});
          try{await putMem(memo);notifyIB();await reload();toast(memo.pinned?'已置顶':'已取消置顶');closeSheet()}catch(e){toast('保存失败')}
        }else if(a==='edit'){
          showEdit(memo);
        }else if(a==='del'){
          var ok=false;try{ok=await CTX.ui.confirm('删除这条记忆？删掉就找不回来了。','删除')}catch(e){ok=false}
          if(!ok)return;
          try{await delMem(memo.id);notifyIB();await reload();toast('已删除');closeSheet()}catch(e){toast('删除失败')}
        }
      };
    });
  }

  function showEdit(m){
    var isNew=!m;
    var d=m||{};
    var rooms=domains().map(function(r){return r[0]});
    var curDom=String(d.domain||'日常');
    if(rooms.indexOf(curDom)<0)rooms.unshift(curDom);
    var opts=rooms.map(function(r){return '<option'+(r===curDom?' selected':'')+'>'+esc(r)+'</option>'}).join('');
    var body='<div class="pala-ovb">'
      +'<div class="pala-lb">房间</div>'
      +'<div class="pala-row"><select class="pala-sel" id="pe-dom">'+opts+'</select>'
      +'<input class="pala-in" id="pe-domNew" placeholder="或新房间名" style="max-width:130px"></div>'
      +'<div class="pala-lb">标题</div><input class="pala-in" id="pe-t" placeholder="一句话说清这条" value="'+esc(d.title||'')+'">'
      +'<div class="pala-lb">内容</div><textarea class="pala-ta" id="pe-c" placeholder="发生了什么、你记得的细节…">'+esc(d.content||'')+'</textarea>'
      +'<div class="pala-lb">标签（逗号分隔）</div><input class="pala-in" id="pe-tags" placeholder="如：生日, 第一次" value="'+esc((d.tags||[]).join(', '))+'">'
      +'<div class="pala-lb">重要度</div>'
      +'<input type="range" min="1" max="10" value="'+Math.max(1,Math.min(10,Number(d.importance)||5))+'" id="pe-imp" style="width:100%">'
      +'<div class="pala-hint">'+(isNew
          ?(CURFID?'会记给当前打开的这位 TA（'+esc(CURNAME||'')+'），IB 聊天时想得起来。':'没打开对话——先回 Chat 打开一位 TA，这条会先存成不归属任何人的记忆。')
          :'改完立刻写回 IB 的记忆库，检索索引会同步刷新。')+'</div>'
      +'<div class="pala-acts"><button class="pala-btn pri" id="pe-save">保存</button>'
      +'<button class="pala-btn" id="pe-cancel">取消</button></div></div>';
    var ov=openSheet(isNew?'新记忆':'编辑记忆',body);
    $i('pe-cancel').onclick=closeSheet;
    $i('pe-save').onclick=async function(){
      var dom=String($i('pe-domNew').value||'').trim()||String($i('pe-dom').value||'日常');
      var title=String($i('pe-t').value||'').trim();
      var content=String($i('pe-c').value||'').trim();
      if(!title&&!content){toast('标题和内容至少写一样');return}
      var tags=String($i('pe-tags').value||'').split(/[,，]/).map(function(s){return s.trim()}).filter(Boolean);
      var imp=Number($i('pe-imp').value)||5;
      var now=Date.now();
      var mem=isNew?{
        id:uid(),title:title||content.slice(0,20),content:content||title,summary:content.slice(0,80),oneLine:'',
        domain:dom,tags:tags,importance:imp,valence:0.5,arousal:0.3,pinned:false,resolved:true,
        visibility:'only',visibleTo:CURFID?[CURFID]:[],excludeFrom:[],
        rawSource:'manual',sourceId:'',kind:'manual',eventTime:now,eventTo:0,links:[],merged:[],supersededBy:'',
        dormant:false,activationCount:0,created:now,lastActivated:0,
        createdBy:CURFID||'',createdByName:CURNAME||'你',editedByUser:true
      }:Object.assign({},d,{title:title||d.title,content:content,summary:content.slice(0,80),domain:dom,tags:tags,importance:imp});
      try{await putMem(mem);notifyIB();await reload();closeSheet();toast(isNew?'已放进记忆宫殿':'已保存')}
      catch(e){toast('保存失败：'+String((e&&e.message)||e))}
    };
  }

  /* ── 整理今天：把当天聊天交给 TA 提炼成记忆 ── */
  function parseArr(raw){
    var s=String(raw||'').replace(/```json/gi,'').replace(/```/g,'').trim();
    var a=s.indexOf('['),b=s.lastIndexOf(']');
    if(a>=0&&b>a)s=s.slice(a,b+1);
    try{var v=JSON.parse(s);return Array.isArray(v)?v:[]}catch(e){return []}
  }
  async function digestToday(){
    var btn=$i('pala-dig');if(!btn||btn.disabled)return;
    btn.disabled=true;var old=btn.textContent;btn.textContent='整理中…';
    try{
      var t0=new Date();t0.setHours(0,0,0,0);
      var msgs=[];
      try{msgs=(CTX.chat&&CTX.chat.recent)?((await CTX.chat.recent(120))||[]):[]}catch(e){msgs=[]}
      var todays=msgs.filter(function(m){return m&&Number(m.timestamp||0)>=t0.getTime()&&String(m.content||'').trim()});
      if(todays.length<4){toast('今天还聊得少，攒几句再来整理');return}
      var txt=todays.slice(-90).map(function(m){
        return (m.role==='user'?'我':'TA')+'：'+String(m.content||'').replace(/\s+/g,' ').slice(0,280);
      }).join('\n');
      var sys='你是记忆整理助手。只输出 JSON 数组，不要任何解释或代码块标记。';
      var pr='下面是我和 TA 今天的聊天记录。请提炼出值得长期记住的事，每条独立成一条记忆。\n'
        +'规则：只记有长期价值的内容（发生的事、约定、情绪转折、重要信息），忽略寒暄与重复；'
        +'room 从「日常/情感/约定/人物/地点/事件」里选一个；title 不超过 20 字；'
        +'content 一到三句写清发生了什么；tags 2-4 个短词；importance 为 1-10 的整数；'
        +'最多 6 条，没有值得记的就输出 []。\n\n'
        +'格式：[{"room":"日常","title":"…","content":"…","tags":["…"],"importance":6}]\n\n聊天记录：\n'+txt;
      var raw='';
      try{raw=await CTX.ai.call({prompt:pr,system:sys,maxTokens:1400})}
      catch(e){toast('整理失败：'+String((e&&e.message)||e));return}
      var arr=parseArr(raw);
      if(!arr.length){toast('今天没整理出值得记的事');return}
      var now=Date.now(),added=0,skip=0;
      for(var i=0;i<arr.length&&i<6;i++){
        var o=arr[i]||{};
        var title=String(o.title||'').trim().slice(0,40);
        var content=String(o.content||'').trim();
        if(!title&&!content)continue;
        var dup=MEMS.some(function(x){
          return String(x.title||'')===title&&(now-Number(x.created||0))<86400000;
        });
        if(dup){skip++;continue}
        var mem={
          id:uid(),title:title||content.slice(0,20),content:content||title,summary:content.slice(0,80),oneLine:'',
          domain:String(o.room||o.domain||'日常').slice(0,12),
          tags:Array.isArray(o.tags)?o.tags.map(function(t){return String(t).slice(0,12)}).slice(0,4):[],
          importance:Math.max(1,Math.min(10,Number(o.importance)||5)),valence:0.5,arousal:0.3,
          pinned:false,resolved:true,visibility:'only',visibleTo:CURFID?[CURFID]:[],excludeFrom:[],
          rawSource:'digest',sourceId:'',kind:'digest',eventTime:now,eventTo:0,links:[],merged:[],supersededBy:'',
          dormant:false,activationCount:0,created:now,lastActivated:0,
          createdBy:CURFID||'',createdByName:CURNAME||'你',editedByUser:false
        };
        try{await putMem(mem);added++}catch(e){}
      }
      notifyIB();await reload();
      toast(added?('整理出 '+added+' 条记忆'+(skip?('，跳过重复 '+skip+' 条'):'')):'这些都已经记过了');
    }finally{
      btn.disabled=false;btn.textContent=old;
    }
  }

  async function reload(){
    try{
      var arr=await getAll();
      MEMS=arr.filter(function(x){return x&&x.id&&String(x.id).indexOf('ln_')!==0});
      paint();
    }catch(e){
      var list=$i('pala-list');
      if(list)list.innerHTML='<div class="pala-empty"><b>读不到记忆库</b>'
        +(e&&e.message==='NO_STORE'?'IB 还没建立过记忆库，先去 Chat 聊几句、让 TA 记一条，再回来。':'请稍后重试（'+esc(String((e&&e.message)||e))+'）。')+'</div>';
    }
  }

  /* ── 注册 ── */
  IBApps.register({
    id:'palace',name:'记忆宫殿',version:'1.1.0',sdk:2,
    desc:'按房间整理想法的记忆宫殿：直接读写 IB 记忆库，卡片浏览、搜索、增删改，写进去的记忆 IB 聊天时照样想得起来',
    icon:'<path d="M3.6 20.4V10.2L12 3.6l8.4 6.6v10.2"/><path d="M3.6 20.4h16.8"/><path d="M9.6 20.4v-5.4h4.8v5.4"/><circle cx="12" cy="10.2" r="1.5"/>',
    mount:function(host,ctx){
      HOST=host;CTX=ctx;DB=null;MEMS=[];ROOM='';Q='';
      try{CUR=ctx.chat&&ctx.chat.current?ctx.chat.current():null}catch(e){CUR=null}
      CURFID=(CUR&&CUR.id)?String(CUR.id):'';
      CURNAME=(CUR&&CUR.name)?String(CUR.name):'';
      host.style.padding='0';host.style.overflow='hidden';host.style.display='flex';host.style.flexDirection='column';
      css();
      host.innerHTML=''
        +'<div class="pala">'
        +'<div class="pala-top"><div class="pala-hd"><b>记忆宫殿</b><small>Memory Palace</small>'
        +'<span class="grow"></span><span id="pala-cnt" style="font-size:0.66rem;color:var(--tx3)"></span>'
        +'<button class="pala-add" id="pala-new">＋ 新记忆</button></div>'
        +'<div class="pala-sr"><input id="pala-q" placeholder="搜标题、内容、标签…"><button class="pala-dig" id="pala-dig">整理今天</button></div></div>'
        +'<div class="pala-rooms" id="pala-rooms"></div>'
        +'<div class="pala-list" id="pala-list"></div>'
        +'<div class="pala-ov" id="pala-ov"></div>'
        +'</div>';
      var qEl=$i('pala-q');var qt=null;
      qEl.oninput=function(){clearTimeout(qt);qt=setTimeout(function(){Q=qEl.value||'';paint()},140)};
      $i('pala-new').onclick=function(){showEdit(null)};
      $i('pala-dig').onclick=function(){digestToday()};
      $i('pala-rooms').onclick=function(e){
        var b=e.target.closest?e.target.closest('[data-room]'):null;
        if(!b)return;
        ROOM=b.getAttribute('data-room')||'';
        paint();
      };
      $i('pala-list').onclick=function(e){
        var c=e.target.closest?e.target.closest('.pala-c'):null;
        if(!c)return;
        var id=c.getAttribute('data-id');
        var m=null;for(var i=0;i<MEMS.length;i++)if(String(MEMS[i].id)===String(id)){m=MEMS[i];break}
        if(m)showDetail(m);
      };
      reload();
    },
    unmount:function(){HOST=null;CTX=null;DB=null;MEMS=[]}
  });
})();
