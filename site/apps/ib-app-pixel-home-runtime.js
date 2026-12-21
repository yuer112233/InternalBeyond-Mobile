/* IB 桌面 APP · 像素小家 v1.0.0
   共同游玩示例：用户与 TA 共享同一份房间状态，TA 的真实回复会改写状态并留在主聊记忆里。 */
(function(){
if(!window.IBApps)return;
var APP_ID='pixel_home',APP_NAME='像素小家',CSS_ID='ib-pixel-home-style';
var HOST=null,CTX=null,STATE=null,SAY='',BUSY=false,MO=null,WHO='';
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function clone(v){try{return JSON.parse(JSON.stringify(v))}catch(e){return v}}
function def(){return{room:'客厅',day:1,warmth:36,energy:78,garden:0,items:['旧沙发','暖灯'],lastAction:'我们刚把小屋收拾好'}}
var CSS='.pix-home{height:100%;overflow:auto;padding:14px;color:var(--tx);background:linear-gradient(180deg,rgba(255,247,235,.32),rgba(255,255,255,0));font-family:var(--sans,"Noto Sans SC",sans-serif)}.pix-home *{box-sizing:border-box}.pix-hd{display:flex;align-items:center;gap:10px;margin-bottom:12px}.pix-title{flex:1;min-width:0}.pix-title b{display:block;font-size:16px;font-weight:600;letter-spacing:.04em}.pix-title small{display:block;margin-top:2px;font-size:11px;color:var(--tx3)}.pix-day{flex:none;padding:5px 10px;border:1px solid var(--line);border-radius:999px;background:var(--soft);color:var(--tx2);font-size:11px}.pix-scene{border:1px solid var(--line);border-radius:16px;overflow:hidden;background:#f3d9b6;box-shadow:0 8px 22px rgba(80,55,30,.1)}.pix-scene svg{display:block;width:100%;height:auto;image-rendering:pixelated;shape-rendering:crispEdges}.pix-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}.pix-stat{padding:9px 10px;border:1px solid var(--line);border-radius:12px;background:var(--soft)}.pix-stat span{display:block;font-size:10px;color:var(--tx3)}.pix-stat b{display:block;margin-top:3px;font-size:14px;font-weight:500;color:var(--tx)}.pix-say{position:relative;margin:10px 0;padding:11px 12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);font-size:13px;line-height:1.7;color:var(--tx2)}.pix-say b{color:var(--tx);font-weight:500}.pix-actions{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}.pix-actions button{min-height:42px;border:1px solid var(--line);border-radius:12px;background:var(--glass);color:var(--tx);font:inherit;font-size:13px}.pix-actions button:active{transform:translateY(1px)}.pix-actions button:disabled{opacity:.5}.pix-note{margin:10px 0 0;font-size:11px;line-height:1.65;color:var(--tx3)}.pix-empty{height:100%;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;font-size:13px;line-height:1.8;color:var(--tx2)}';
function inject(){if(document.getElementById(CSS_ID))return;var st=document.createElement('style');st.id=CSS_ID;st.textContent=CSS;document.head.appendChild(st)}
function scene(){
  var warm=Math.max(0,Math.min(100,STATE.warmth||0)),day=STATE.day||1,room=STATE.room||'客厅',garden=STATE.garden||0;
  var floor='#c98f5e',wall='#f6e3c4',sofa='#8fa88b',lamp=warm>55?'#ffd77a':'#c9b28b';
  if(room==='卧室'){floor='#a97858';sofa='#9a7f9d'}if(room==='花园'){floor='#7fa46c';wall='#dce8c8'}
  return '<svg viewBox="0 0 320 210" role="img" aria-label="你和 TA 的像素小家"><rect width="320" height="210" fill="'+wall+'"/><rect y="142" width="320" height="68" fill="'+floor+'"/><path d="M0 150H320M0 170H320M0 190H320M40 142V210M100 142V210M160 142V210M220 142V210M280 142V210" stroke="rgba(80,50,30,.14)" stroke-width="2"/><rect x="24" y="28" width="70" height="62" fill="#9fc7d8" stroke="#7a5a3c" stroke-width="5"/><path d="M59 28V90M24 59H94" stroke="#7a5a3c" stroke-width="4"/><rect x="18" y="90" width="82" height="8" fill="#7a5a3c"/><rect x="196" y="34" width="76" height="48" fill="#d8b58a" stroke="#7a5a3c" stroke-width="5"/><circle cx="234" cy="58" r="13" fill="#f4cf78"/><rect x="110" y="112" width="104" height="40" rx="3" fill="'+sofa+'" stroke="#5e4938" stroke-width="5"/><rect x="102" y="126" width="120" height="30" fill="'+sofa+'" stroke="#5e4938" stroke-width="5"/><rect x="116" y="104" width="36" height="28" fill="#c8d3b4" stroke="#5e4938" stroke-width="4"/><rect x="172" y="104" width="36" height="28" fill="#d9b6a6" stroke="#5e4938" stroke-width="4"/><rect x="270" y="92" width="6" height="58" fill="#6e5138"/><path d="M257 92h32l-8-24h-16z" fill="'+lamp+'" stroke="#6e5138" stroke-width="4"/><rect x="44" y="146" width="34" height="26" fill="#a66f4f" stroke="#6e5138" stroke-width="4"/><path d="M61 146v-26m0 12c-18-2-20-18-20-18 16-2 20 10 20 18zm0-6c16-2 18-18 18-18-14-2-18 10-18 18z" fill="#6f9b62" stroke="#4f7448" stroke-width="3"/><g transform="translate(126 92)"><rect x="0" y="0" width="18" height="18" fill="#e8b98f"/><rect x="2" y="-5" width="14" height="8" fill="#5d4638"/><rect x="3" y="18" width="12" height="24" fill="#6f8fb8"/><rect x="3" y="42" width="5" height="12" fill="#4d4650"/><rect x="10" y="42" width="5" height="12" fill="#4d4650"/></g><g transform="translate(174 94)"><rect x="0" y="0" width="18" height="18" fill="#f0c9a4"/><rect x="0" y="-6" width="18" height="10" fill="#7a5545"/><rect x="2" y="18" width="14" height="24" fill="#c98282"/><rect x="2" y="42" width="5" height="12" fill="#59434a"/><rect x="11" y="42" width="5" height="12" fill="#59434a"/></g><g transform="translate(286 158)"><rect x="0" y="0" width="18" height="16" fill="#d9b38a"/><path d="M2 0 0-8l8 5 8-5-2 8" fill="#d9b38a"/><rect x="4" y="5" width="2" height="2" fill="#4b3b32"/><rect x="12" y="5" width="2" height="2" fill="#4b3b32"/></g><text x="12" y="204" fill="rgba(70,45,30,.65)" font-size="10" font-family="monospace">DAY '+day+' · '+esc(room)+' · GARDEN '+garden+'</text></svg>'}
function paint(){
  if(!HOST)return;var cur=STATE||def();
  HOST.innerHTML='<div class="pix-home"><div class="pix-hd"><div class="pix-title"><b>像素小家</b><small>'+(WHO?('你和 '+esc(WHO)+' 一起住在这里'):'你和 TA 一起住在这里')+'</small></div><span class="pix-day">第 '+cur.day+' 天</span></div><div class="pix-scene">'+scene()+'</div><div class="pix-stats"><div class="pix-stat"><span>温暖</span><b>'+Math.max(0,Math.min(100,cur.warmth||0))+'</b></div><div class="pix-stat"><span>精力</span><b>'+Math.max(0,Math.min(100,cur.energy||0))+'</b></div><div class="pix-stat"><span>花园</span><b>'+(cur.garden||0)+'</b></div></div><div class="pix-say"><b>TA：</b>'+esc(SAY||'回来啦。今天想一起做点什么？')+'</div><div class="pix-actions"><button data-a="cook">一起做饭</button><button data-a="decorate">布置小屋</button><button data-a="garden">照顾花园</button><button data-a="rest">一起休息</button></div><p class="pix-note">这些动作会真实写进你们的主聊记忆。回到 Chat 问 TA“我们的小家现在怎样”，TA 会记得。</p></div>';
  HOST.querySelectorAll('.pix-actions button').forEach(function(b){b.disabled=BUSY;b.addEventListener('click',function(){act(b.getAttribute('data-a'))})});
}
async function act(kind){
  if(BUSY||!CTX||!CTX.play)return;BUSY=true;paint();
  try{
    STATE=STATE||def();var event='',patch={};
    if(kind==='cook'){patch={energy:Math.max(0,STATE.energy-6),warmth:Math.min(100,STATE.warmth+7),lastAction:'一起做了晚饭'};event='用户邀请你一起做饭，锅里正冒着热气。'}
    if(kind==='decorate'){var items=Array.isArray(STATE.items)?STATE.items.slice():[];var pool=['地毯','花瓶','书架','小毯子','相框'];var pick=pool.find(function(x){return items.indexOf(x)<0});if(pick)items.push(pick);patch={items:items,warmth:Math.min(100,STATE.warmth+4),lastAction:'一起布置了小屋'};event='用户和你一起布置小屋，刚添置了'+(pick||'一件新东西')+'。';}
    if(kind==='garden'){patch={garden:(STATE.garden||0)+1,energy:Math.max(0,STATE.energy-3),lastAction:'一起照顾了花园'};event='用户和你一起给花园浇水，植物长高了一点。';}
    if(kind==='rest'){patch={energy:Math.min(100,STATE.energy+14),warmth:Math.min(100,STATE.warmth+2),lastAction:'一起窝在沙发上休息'};event='用户和你一起窝在沙发上休息，屋里很安静。';}
    Object.assign(STATE,patch);await CTX.play.save(STATE,STATE.lastAction);
    var r=await CTX.play.ask(event,{fields:['room','day','warmth','energy','garden','items','lastAction']});
    if(r&&r.state)STATE=r.state;SAY=(r&&r.say)||SAY;await CTX.play.save(STATE,(r&&r.summary)||STATE.lastAction);
  }catch(e){SAY='这次没接上：'+((e&&e.message)||e)}
  finally{BUSY=false;paint()}
}
async function mount(host,ctx){
  HOST=host;CTX=ctx;inject();
  var cur=null;try{cur=ctx.chat.current()}catch(e){}
  if(cur&&cur.name)WHO=String(cur.name);
  try{STATE=await ctx.play.load();if(!STATE||!Object.keys(STATE).length){STATE=def();await ctx.play.save(STATE,'我们刚把小屋收拾好')}SAY='回来啦。今天想一起做点什么？';paint()}catch(e){HOST.innerHTML='<div class="pix-empty">小家暂时没准备好：'+esc((e&&e.message)||e)+(WHO?'':'<br><br>先在「好友」里添加一位 TA 并配好 API，再回来一起玩。')+'</div>'}
}
IBApps.register({id:APP_ID,name:APP_NAME,version:'1.0.0',sdk:2,builtin:true,icon:'<path d="M3.5 11.3 12 4l8.5 7.3"/><path d="M5.8 10.2v9.6h12.4v-9.6"/><path d="M10 19.8v-4.6h4v4.6"/><path d="M9.2 8.2h5.6v4.2H9.2z"/>',mount:mount,unmount:function(){if(MO)MO.disconnect();HOST=null}});
})();

