/* 家空间：把 Home 的 Desk 分区从「图标网格」换成能走进去的玄关与客厅。
   房间是 DOM+CSS 画出来的建筑结构，家具即功能入口，照片读真实数据。 */
(function(){
var ID='ib-home-space-css';
var CSS=[
'#ib-home-space{display:none;position:relative;width:100%;height:calc(100vh - 158px);min-height:540px;max-height:900px;border-radius:24px;overflow:hidden;',
'  border:1px solid var(--hm-line,rgba(150,105,70,.26));box-shadow:0 14px 40px rgba(90,60,35,.18),inset 0 1px 0 rgba(255,255,255,.5);',
'  background:var(--hm-cream,#fff8ec);font-family:inherit;-webkit-tap-highlight-color:transparent}',
'body.on-desk.home-space-on #ib-home-space{display:block}',
'body.on-desk.home-space-on #sb-desk{display:none!important}',
'body:not(.theme-home) #ib-home-space{display:none!important}',
'#ib-home-space *{box-sizing:border-box}',
'#ib-home-space .hs-room{position:absolute;inset:0;display:none;overflow:hidden}',
'#ib-home-space .hs-room.on{display:block;animation:hsIn .42s cubic-bezier(.22,1,.36,1)}',
'@keyframes hsIn{from{opacity:.35;transform:scale(1.015)}to{opacity:1;transform:none}}',
/* ── 建筑骨架：墙 / 挂镜线 / 踢脚线 / 木地板 ── */
'#ib-home-space .hs-wall{position:absolute;left:0;right:0;top:0;height:71%;',
'  background:repeating-linear-gradient(90deg,rgba(169,121,79,.055) 0 1px,transparent 1px 26px),radial-gradient(circle at 22% 28%,rgba(255,255,255,.42) 0 2px,transparent 3px),linear-gradient(178deg,var(--hm-cream,#fff8ec) 0%,var(--hm-sand,#f1e0c5) 100%);',
'  background-size:auto,46px 46px,auto}',
'#ib-home-space .hs-rail{position:absolute;left:0;right:0;top:16%;height:2px;background:linear-gradient(90deg,transparent,var(--hm-line,rgba(150,105,70,.3)),transparent);opacity:.7}',
'#ib-home-space .hs-floor{position:absolute;left:0;right:0;top:71%;bottom:0;',
'  background:repeating-linear-gradient(90deg,rgba(120,75,42,.13) 0 1px,transparent 1px 58px),repeating-linear-gradient(0deg,rgba(255,255,255,.14) 0 2px,transparent 2px 34px),linear-gradient(180deg,var(--hm-wood,#a9794f),#8c5f3a);',
'  box-shadow:inset 0 8px 18px rgba(70,40,20,.22)}',
'#ib-home-space .hs-base{position:absolute;left:0;right:0;top:69.4%;height:2.2%;background:linear-gradient(180deg,#f6ead6,#e2cba9);box-shadow:0 2px 5px rgba(80,50,25,.2);z-index:2}',
'#ib-home-space .hs-sunbeam{position:absolute;inset:0;pointer-events:none;z-index:3;background:linear-gradient(104deg,rgba(255,226,170,.42) 0 18%,transparent 46%);mix-blend-mode:screen}',
'body.theme-infernal #ib-home-space .hs-sunbeam{background:linear-gradient(104deg,rgba(255,180,100,.16) 0 18%,transparent 46%)}',
'body.home-style-lamp #ib-home-space .hs-sunbeam{background:radial-gradient(60% 50% at 86% 20%,rgba(255,178,96,.3),transparent 72%)}',
/* ── 房间门牌与钟 ── */
'#ib-home-space .hs-top{position:absolute;left:0;right:0;top:0;z-index:9;display:flex;align-items:flex-start;justify-content:space-between;padding:12px 14px;pointer-events:none}',
'#ib-home-space .hs-sign{background:linear-gradient(160deg,#c69a6a,#a9794f);color:#fff8ec;border:1px solid rgba(255,255,255,.35);',
'  box-shadow:0 4px 12px rgba(90,60,35,.28),inset 0 1px 0 rgba(255,255,255,.35);border-radius:10px;padding:7px 13px 8px;',
'  font-size:1.02rem;font-weight:600;letter-spacing:.12em;line-height:1.1;transform:rotate(-1.2deg)}',
'#ib-home-space .hs-sign small{display:block;font-family:var(--serif);font-size:.54rem;letter-spacing:.22em;opacity:.8;margin-top:3px;font-weight:400}',
'#ib-home-space .hs-clock{background:var(--hm-paper,#fdf6e8);border:3px solid var(--hm-wood,#a9794f);border-radius:50%;width:52px;height:52px;',
'  display:flex;align-items:center;justify-content:center;font-family:var(--serif);font-size:.92rem;font-weight:600;color:var(--hm-ink,#5a4232);',
'  box-shadow:2px 4px 10px rgba(90,60,35,.22)}',
/* ── 可点的家具 ── */
'#ib-home-space .hs-obj{position:absolute;border:0;background:none;padding:0;margin:0;cursor:pointer;color:inherit;font:inherit;',
'  -webkit-tap-highlight-color:transparent;transition:transform .22s cubic-bezier(.22,1,.36,1),filter .22s}',
'#ib-home-space .hs-obj:hover{transform:translateY(-3px) scale(1.015);filter:brightness(1.04)}',
'#ib-home-space .hs-obj:active{transform:translateY(1px) scale(.985)}',
'#ib-home-space .hs-obj:focus-visible{outline:2px solid var(--hm-clay,#b5664a);outline-offset:3px;border-radius:8px}',
'#ib-home-space .hs-tag{position:absolute;left:50%;bottom:-17px;transform:translateX(-50%);white-space:nowrap;',
'  font-size:.58rem;letter-spacing:.06em;color:var(--hm-ink,#5a4232);background:rgba(255,248,236,.88);border:1px solid var(--hm-line,rgba(150,105,70,.26));',
'  border-radius:20px;padding:2px 8px;opacity:0;transition:opacity .2s;pointer-events:none}',
'#ib-home-space .hs-obj:hover .hs-tag,#ib-home-space .hs-obj:focus-visible .hs-tag{opacity:1}',
'@media (hover:none){#ib-home-space .hs-tag{opacity:.92}}',
/* ── 窗与窗帘 ── */
'#ib-home-space .hs-window{left:5%;top:12%;width:31%;height:35%;z-index:4;border:7px solid #f7ecd9;border-radius:5px;',
'  background:linear-gradient(170deg,#cfe3ea,#f6e6c4 70%,#e9cfa6);box-shadow:0 6px 16px rgba(90,60,35,.2),inset 0 0 0 2px rgba(150,105,70,.22)}',
'#ib-home-space .hs-window .w-gl{position:absolute;inset:0;background:linear-gradient(115deg,rgba(255,255,255,.55),transparent 55%)}',
'#ib-home-space .hs-window::before{content:"";position:absolute;left:50%;top:0;bottom:0;width:4px;background:#f7ecd9;transform:translateX(-50%);box-shadow:0 0 0 1px rgba(150,105,70,.15)}',
'#ib-home-space .hs-window::after{content:"";position:absolute;top:52%;left:0;right:0;height:4px;background:#f7ecd9;box-shadow:0 0 0 1px rgba(150,105,70,.15)}',
'#ib-home-space .w-cur{position:absolute;top:-9px;bottom:-9px;width:36%;background:linear-gradient(90deg,rgba(217,191,163,.96),rgba(240,220,192,.92));',
'  border-radius:0 0 10px 3px;box-shadow:2px 3px 9px rgba(90,60,35,.2);z-index:2}',
'#ib-home-space .w-cur.l{left:-9px;transform:skewY(2deg)}#ib-home-space .w-cur.r{right:-9px;transform:skewY(-2deg)}',
/* ── 相框墙 ── */
'#ib-home-space .hs-frames{position:absolute;right:5%;top:13%;width:43%;height:34%;z-index:4}',
'#ib-home-space .hs-fr{position:absolute;border:5px solid var(--hm-wood,#a9794f);border-radius:3px;background:var(--hm-paper,#fdf6e8);',
'  box-shadow:2px 5px 11px rgba(90,60,35,.26),inset 0 0 0 2px rgba(255,255,255,.5);overflow:hidden}',
'#ib-home-space .hs-fr .fr-img{position:absolute;inset:0;background:center/cover no-repeat;',
'  background-image:linear-gradient(150deg,rgba(181,102,74,.24),rgba(139,154,114,.3))}',
'#ib-home-space .hs-fr .fr-cap{position:absolute;left:0;right:0;bottom:0;font-size:.52rem;text-align:center;color:#6b4c36;background:rgba(255,248,236,.82);padding:2px 0}',
'#ib-home-space .hs-fr.f1{left:2%;top:6%;width:44%;height:62%;transform:rotate(-2.4deg)}',
'#ib-home-space .hs-fr.f2{right:3%;top:0;width:40%;height:52%;transform:rotate(2deg);border-color:var(--hm-brass,#b98a4e)}',
'#ib-home-space .hs-fr.f3{right:9%;bottom:2%;width:34%;height:40%;transform:rotate(-1deg)}',
'#ib-home-space .hs-fr.f1::after,#ib-home-space .hs-fr.f3::after{content:"";position:absolute;left:50%;top:-9px;width:7px;height:7px;border-radius:50%;',
'  background:var(--hm-red,#c2543f);transform:translateX(-50%);box-shadow:0 1px 3px rgba(90,60,35,.3)}',
/* ── 沙发 ── */
'#ib-home-space .hs-sofa{left:5%;top:51%;width:50%;height:25%;z-index:6}',
'#ib-home-space .s-back{position:absolute;left:4%;right:4%;top:0;height:58%;border-radius:18px 18px 8px 8px;',
'  background:linear-gradient(170deg,var(--hm-cloth,#d9bfa3),#c8a884);box-shadow:inset 0 2px 0 rgba(255,255,255,.4),0 6px 14px rgba(90,60,35,.22)}',
'#ib-home-space .s-seat{position:absolute;left:2%;right:2%;bottom:8%;height:44%;border-radius:12px;',
'  background:linear-gradient(180deg,#e6d0b2,#cdae89);box-shadow:inset 0 2px 3px rgba(255,255,255,.5),0 5px 10px rgba(90,60,35,.2)}',
'#ib-home-space .s-arm{position:absolute;bottom:6%;width:13%;height:56%;border-radius:12px;background:linear-gradient(160deg,#dcc2a2,#bfa078)}',
'#ib-home-space .s-arm.a1{left:0}#ib-home-space .s-arm.a2{right:0}',
'#ib-home-space .s-pill{position:absolute;top:24%;width:20%;height:32%;border-radius:9px;box-shadow:1px 2px 5px rgba(90,60,35,.2)}',
'#ib-home-space .s-pill.p1{left:20%;background:var(--hm-clay,#b5664a);transform:rotate(-8deg)}',
'#ib-home-space .s-pill.p2{right:20%;background:var(--hm-moss,#8b9a72);transform:rotate(7deg)}',
/* ── 茶几 / 地毯 / 灯 / 绿植 / 搁板 ── */
'#ib-home-space .hs-rug{position:absolute;left:16%;top:73%;width:62%;height:16%;border-radius:50%;z-index:5;',
'  background:radial-gradient(ellipse,rgba(217,191,163,.9),rgba(191,160,125,.55) 72%,transparent 76%);border:2px dashed rgba(150,105,70,.22)}',
'#ib-home-space .hs-table{left:58%;top:66%;width:24%;height:11%;z-index:7}',
'#ib-home-space .t-top{position:absolute;left:0;right:0;top:0;height:38%;border-radius:50%/60%;background:linear-gradient(180deg,#d8ac79,#a9794f);box-shadow:0 4px 9px rgba(90,60,35,.28)}',
'#ib-home-space .t-leg{position:absolute;left:44%;top:34%;width:12%;height:62%;background:#8c6039;border-radius:0 0 4px 4px}',
'#ib-home-space .hs-lamp{right:3%;top:45%;width:15%;height:38%;z-index:6}',
'#ib-home-space .l-shade{position:absolute;left:8%;top:0;width:84%;height:28%;border-radius:8px 8px 22px 22px;',
'  background:linear-gradient(170deg,#ffe6b0,#e0a95f);box-shadow:0 3px 10px rgba(255,190,100,.5)}',
'#ib-home-space .l-stem{position:absolute;left:48%;top:26%;width:5%;height:60%;background:var(--hm-brass,#b98a4e)}',
'#ib-home-space .l-glow{position:absolute;left:-60%;top:8%;width:220%;height:70%;border-radius:50%;pointer-events:none;',
'  background:radial-gradient(circle,rgba(255,196,110,.38),transparent 68%);animation:hsLamp 8s ease-in-out infinite}',
'@keyframes hsLamp{50%{opacity:.55}}',
'#ib-home-space .hs-plant{right:1%;bottom:6%;width:13%;height:24%;z-index:7}',
'#ib-home-space .pl-pot{position:absolute;left:18%;bottom:0;width:64%;height:38%;border-radius:4px 4px 14px 14px;background:linear-gradient(160deg,#c98863,#a2684a);box-shadow:0 4px 9px rgba(90,60,35,.24)}',
'#ib-home-space .pl-leaf{position:absolute;bottom:32%;left:48%;width:9%;height:52%;border-radius:50% 50% 50% 0;background:var(--hm-moss,#8b9a72);transform-origin:bottom center}',
'#ib-home-space .pl-leaf.l1{transform:rotate(-38deg)}#ib-home-space .pl-leaf.l2{transform:rotate(8deg);height:62%}#ib-home-space .pl-leaf.l3{transform:rotate(42deg)}',
'#ib-home-space .hs-shelf{left:40%;top:20%;width:22%;height:5%;z-index:5;background:linear-gradient(180deg,#c69a6a,#8c6039);border-radius:3px;box-shadow:0 4px 8px rgba(90,60,35,.3)}',
'#ib-home-space .hs-shelf::before{content:"";position:absolute;left:12%;bottom:100%;width:11%;height:150%;background:var(--hm-clay,#b5664a);border-radius:2px 2px 0 0;box-shadow:12px 0 0 var(--hm-moss,#8b9a72),24px 0 0 var(--hm-brass,#b98a4e)}',
'#ib-home-space .hs-shelf::after{content:"";position:absolute;right:16%;bottom:100%;width:16%;height:100%;border-radius:50% 50% 2px 2px;background:#b98a6e}',
/* ── 门（客厅 → 玄关） ── */
'#ib-home-space .hs-door{right:4%;top:38%;width:16%;height:33%;z-index:5;border-radius:6px 6px 0 0;',
'  border:5px solid #e8d3b3;border-bottom:0;background:linear-gradient(160deg,#b98a5e,#966b45);box-shadow:3px 5px 14px rgba(90,60,35,.3),inset 0 0 0 3px rgba(255,240,215,.22)}',
'#ib-home-space .hs-door::before{content:"";position:absolute;left:14%;right:14%;top:12%;height:34%;border:2px solid rgba(255,240,215,.35);border-radius:3px}',
'#ib-home-space .hs-door::after{content:"";position:absolute;left:14%;right:14%;bottom:12%;height:30%;border:2px solid rgba(255,240,215,.35);border-radius:3px}',
'#ib-home-space .d-knob{position:absolute;right:12%;top:52%;width:9px;height:9px;border-radius:50%;background:#f0c976;box-shadow:0 1px 3px rgba(60,35,15,.5)}',
/* ── 便笺（冰箱贴） ── */
'#ib-home-space .hs-note{position:absolute;left:39%;top:29%;width:23%;min-height:15%;z-index:7;padding:9px 8px 6px;',
'  background:var(--hm-paper,#fdf6e8);border:1px solid rgba(190,160,110,.4);border-radius:3px;transform:rotate(-2.6deg);',
'  box-shadow:2px 5px 12px rgba(90,60,35,.22);font-size:.6rem;line-height:1.5;color:var(--hm-ink,#5a4232);text-align:center}',
'#ib-home-space .hs-note b{position:absolute;top:-7px;left:50%;transform:translateX(-50%);width:11px;height:11px;border-radius:50%;',
'  background:var(--hm-red,#c2543f);box-shadow:0 2px 4px rgba(90,60,35,.3)}',
'#ib-home-space .hs-note em{display:block;font-style:normal;opacity:.62;margin-top:4px;font-size:.54rem}',
/* ── 玄关专属 ── */
'#ib-home-space .hs-entry{left:7%;top:16%;width:34%;height:55%;z-index:5;border:8px solid #e8d3b3;border-bottom:0;border-radius:5px 5px 0 0;',
'  background:linear-gradient(160deg,#b98a5e,#8c6039);box-shadow:4px 8px 20px rgba(90,60,35,.34),inset 0 0 0 4px rgba(255,240,215,.2)}',
'#ib-home-space .hs-entry::before{content:"";position:absolute;left:12%;right:12%;top:9%;height:36%;border:3px solid rgba(255,240,215,.32);border-radius:4px}',
'#ib-home-space .hs-entry::after{content:"";position:absolute;left:12%;right:12%;bottom:9%;height:36%;border:3px solid rgba(255,240,215,.32);border-radius:4px}',
'#ib-home-space .e-plate{position:absolute;left:50%;top:5%;transform:translateX(-50%);white-space:nowrap;background:linear-gradient(160deg,#d9b274,#b98a4e);',
'  color:#fff8ec;border:1px solid rgba(255,255,255,.4);border-radius:5px;padding:4px 10px;font-size:.66rem;letter-spacing:.1em;box-shadow:0 3px 7px rgba(90,60,35,.3)}',
'#ib-home-space .e-knob{position:absolute;right:11%;top:52%;width:11px;height:11px;border-radius:50%;background:#f0c976;box-shadow:0 1px 4px rgba(60,35,15,.5)}',
'#ib-home-space .e-eye{position:absolute;left:50%;top:22%;transform:translateX(-50%);width:8px;height:8px;border-radius:50%;background:#5a4232;border:2px solid #e8c98a}',
'#ib-home-space .hs-shoecab{right:6%;bottom:7%;width:30%;height:17%;z-index:6;border-radius:6px;background:linear-gradient(170deg,#d6ad7d,#a9794f);',
'  box-shadow:0 7px 16px rgba(90,60,35,.3),inset 0 2px 0 rgba(255,255,255,.3)}',
'#ib-home-space .hs-shoecab::before{content:"";position:absolute;left:0;right:0;top:48%;height:2px;background:rgba(90,60,35,.28)}',
'#ib-home-space .hs-shoecab::after{content:"";position:absolute;left:48%;top:22%;width:14px;height:3px;border-radius:2px;background:#f0d9b0;box-shadow:0 26px 0 #f0d9b0}',
'#ib-home-space .hs-hooks{right:8%;top:20%;width:31%;height:8%;z-index:6;background:linear-gradient(180deg,#c69a6a,#8c6039);border-radius:3px;box-shadow:0 3px 8px rgba(90,60,35,.3)}',
'#ib-home-space .hs-hooks::before{content:"";position:absolute;left:22%;top:100%;width:3px;height:18px;background:#b98a4e;border-radius:0 0 3px 3px;box-shadow:44px 0 0 #b98a4e}',
'#ib-home-space .hs-scarf{position:absolute;right:12%;top:27%;width:13%;height:19%;z-index:7;border-radius:4px 4px 12px 12px;',
'  background:linear-gradient(160deg,var(--hm-clay,#b5664a),#9c5540);transform:rotate(4deg);box-shadow:2px 4px 8px rgba(90,60,35,.24)}',
'#ib-home-space .hs-mat{left:12%;bottom:3%;width:40%;height:9%;z-index:6;border-radius:8px;',
'  background:repeating-linear-gradient(90deg,rgba(150,105,70,.16) 0 2px,transparent 2px 8px),linear-gradient(160deg,#e6cfae,#d3b28c);',
'  border:2px solid rgba(150,105,70,.3);display:flex;align-items:center;justify-content:center;',
'  font-family:var(--serif);font-size:.72rem;letter-spacing:.16em;color:#7b5538}',
'#ib-home-space .hs-pframe{left:46%;top:31%;width:20%;height:22%;z-index:6;border:6px solid var(--hm-brass,#b98a4e);border-radius:3px;',
'  background:var(--hm-paper,#fdf6e8);box-shadow:2px 6px 13px rgba(90,60,35,.28);overflow:hidden;transform:rotate(2deg)}',
'#ib-home-space .hs-pframe .fr-img{position:absolute;inset:0;background:center/cover no-repeat;background-image:linear-gradient(150deg,rgba(181,102,74,.25),rgba(139,154,114,.3))}',
'#ib-home-space .hs-umb{left:6%;bottom:5%;width:9%;height:16%;z-index:7;border-radius:3px 3px 9px 9px;background:linear-gradient(160deg,#8b9a72,#6b7a56);box-shadow:0 4px 9px rgba(90,60,35,.25)}',
'#ib-home-space .hs-umb::after{content:"";position:absolute;left:48%;top:-14px;width:3px;height:16px;background:#a9794f;border-radius:3px 3px 0 0}',
'#ib-home-space .hs-wlamp{left:44%;top:14%;width:8%;height:8%;z-index:6;border-radius:50%;background:radial-gradient(circle at 40% 35%,#fff1c8,#e0a95f);box-shadow:0 0 22px rgba(255,190,100,.55)}',
'#ib-home-space .hs-toliving{right:4%;top:40%;width:15%;height:32%;z-index:5;border:6px solid #e8d3b3;border-bottom:0;border-radius:40% 40% 0 0;',
'  background:linear-gradient(180deg,rgba(255,226,170,.55),rgba(181,102,74,.28));box-shadow:inset 0 0 0 3px rgba(255,255,255,.25)}',
/* ── 灯串（前景层） ── */
'#ib-home-space .hs-string{position:absolute;left:0;right:0;top:3%;height:12%;z-index:8;pointer-events:none;',
'  background-image:radial-gradient(circle,rgba(255,196,110,.95) 0 3px,transparent 4px);background-size:52px 34px;opacity:.62;',
'  animation:hsGlow 4.5s ease-in-out infinite}',
'@keyframes hsGlow{50%{opacity:.28}}',
'body:not(.home-l4) #ib-home-space .hs-string{display:none}',
'body.ib-reduce #ib-home-space .hs-string,body.ib-reduce #ib-home-space .l-glow{animation:none}',
'@media (prefers-reduced-motion:reduce){#ib-home-space .hs-string,#ib-home-space .l-glow,#ib-home-space .hs-room.on{animation:none}}',
/* ── 底部房间切换条 ── */
'#ib-home-space .hs-bar{position:absolute;left:10px;right:10px;bottom:9px;z-index:10;display:flex;gap:6px;align-items:center;',
'  background:rgba(255,248,236,.9);border:1px solid var(--hm-line,rgba(150,105,70,.26));border-radius:16px;padding:6px;',
'  box-shadow:0 5px 16px rgba(90,60,35,.18);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}',
'#ib-home-space .hs-bar button{flex:1;min-width:0;border:1px solid transparent;background:transparent;border-radius:11px;padding:7px 4px;',
'  font-size:.66rem;color:var(--hm-ink,#5a4232);cursor:pointer;white-space:nowrap;letter-spacing:.03em}',
'#ib-home-space .hs-bar button.on{background:linear-gradient(160deg,var(--hm-clay,#b5664a),#a05a42);color:#fff8ec;box-shadow:0 3px 8px rgba(150,80,55,.3)}',
'#ib-home-space .hs-bar button.hs-wider{flex:1.15;border-color:var(--hm-line,rgba(150,105,70,.3));font-size:.62rem}',
/* ── 抽屉门厅 ── */
'#drawer .dw-hall{padding:14px 16px 8px}',
'#drawer .dw-hall-t{font-family:var(--serif);font-size:1.05rem;letter-spacing:.1em;color:var(--tx);padding:0 6px 12px}',
'#drawer .dw-hall-t span{font-size:.68rem;opacity:.6;letter-spacing:.06em}',
'#drawer .dw-room{display:flex;align-items:center;gap:12px;padding:11px 13px;margin:7px 4px;border-radius:16px;cursor:pointer;',
'  border:1px solid rgba(150,105,70,.22);background:linear-gradient(160deg,rgba(255,248,236,.72),rgba(241,224,197,.5));',
'  box-shadow:0 3px 10px rgba(120,80,50,.08);transition:transform .22s cubic-bezier(.22,1,.36,1),box-shadow .22s}',
'#drawer .dw-room:hover{transform:translateX(3px)}',
'#drawer .dw-room.on{border-color:rgba(181,102,74,.55);box-shadow:0 4px 14px rgba(181,102,74,.22),inset 3px 0 0 var(--hm-clay,#b5664a);',
'  background:linear-gradient(160deg,rgba(255,250,240,.95),rgba(246,226,200,.75))}',
'#drawer .dr-ico{flex:none;width:36px;height:36px;border-radius:12px;display:flex;align-items:center;justify-content:center;',
'  background:rgba(255,255,255,.62);border:1px solid rgba(150,105,70,.2);color:var(--hm-clay,#b5664a)}',
'#drawer .dr-ico svg{width:19px;height:19px;stroke:currentColor;fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}',
'#drawer .dr-tx{min-width:0;display:flex;flex-direction:column;gap:3px}',
'#drawer .dr-tx b{font-size:.9rem;font-weight:600;color:var(--tx);letter-spacing:.04em}',
'#drawer .dr-tx i{font-style:normal;font-size:.62rem;color:var(--tx3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
'#drawer .dr-go{margin-left:auto;color:var(--hm-clay,#b5664a);font-size:1.1rem;opacity:.7}',
'#drawer .dw-hall-note{font-size:.6rem;color:var(--tx3);padding:9px 8px 2px;letter-spacing:.04em}',
'#drawer .dw-cab{display:flex;width:calc(100% - 24px);margin:10px 12px 4px;align-items:center;justify-content:space-between;',
'  border:1px solid var(--line);background:rgba(255,255,255,.36);border-radius:13px;padding:10px 14px;cursor:pointer;',
'  font-size:.76rem;color:var(--tx2)}',
'#drawer .dw-cab-x{font-size:.66rem;color:var(--tx3)}',
'#drawer .dw-deskbtn{display:block;width:calc(100% - 24px);margin:6px 12px 14px;border:1px dashed rgba(150,105,70,.4);',
'  background:transparent;border-radius:13px;padding:10px;cursor:pointer;font-size:.72rem;color:var(--tx2)}',
'#drawer .dw-cabbox[hidden]{display:none}',
/* ── 水水自定义形象 ── */
'#ib-helper-float.has-ava{background-size:cover!important;background-position:center!important;border-color:rgba(255,248,236,.8)!important}',
'#ib-helper-float.has-ava>svg,#ib-helper-float.has-ava .hf-dot{display:none}',
'@media (max-width:400px){#ib-home-space{height:calc(100vh - 146px);min-height:500px}#ib-home-space .hs-note{font-size:.54rem}#ib-home-space .hs-bar button{font-size:.6rem}}'
].join('\n');

function E(x){return String(x==null?'':x).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function cfg(){try{return (typeof _mp!=='undefined'&&_mp&&_mp.home)||{}}catch(e){return {}}}
function featureOn(){try{return typeof _mp==='undefined'||!_mp.ui||_mp.ui.homeWarm!==false}catch(e){return false}}
function on(){try{return !!(featureOn()&&cfg().space!==false)}catch(e){return false}}
function room(){var r=String(cfg().room||'living');return r==='porch'?'porch':'living'}
function escUrl(u){return String(u||'').replace(/["'()\\\n\r]/g,'')}
function injectCss(){var st=document.getElementById(ID);if(!st){st=document.createElement('style');st.id=ID;st.textContent=CSS;document.head.appendChild(st)}}

var HTML=[
'<div class="hs-top"><div class="hs-sign" id="hs-sign">客厅<small>LIVING ROOM</small></div><div class="hs-clock" id="hs-clock">--:--</div></div>',
'',
'<section class="hs-room hs-living on" data-room="living">',
'  <div class="hs-wall"></div><div class="hs-rail"></div><div class="hs-floor"></div><div class="hs-base"></div><div class="hs-sunbeam"></div>',
'  <button class="hs-obj hs-window" data-go="visual" aria-label="窗 · Visual 设置"><i class="w-cur l"></i><i class="w-cur r"></i><span class="w-gl"></span><span class="hs-tag">调家里的光</span></button>',
'  <button class="hs-obj hs-shelf" data-go="memory" aria-label="搁板 · 记忆"><span class="hs-tag">记忆</span></button>',
'  <div class="hs-frames">',
'    <button class="hs-obj hs-fr f1" data-pick="imgWall" aria-label="换相框墙主照片"><span class="fr-img" id="hs-fr1"></span><span class="fr-cap">我们</span></button>',
'    <button class="hs-obj hs-fr f2" data-pick="imgWall" aria-label="换相框墙主照片"><span class="fr-img" id="hs-fr2"></span><span class="fr-cap">那天</span></button>',
'    <button class="hs-obj hs-fr f3" data-pick="imgWall" aria-label="换相框墙主照片"><span class="fr-img" id="hs-fr3"></span><span class="fr-cap">留着</span></button>',
'  </div>',
'  <div class="hs-note" id="hs-note"><b></b><span id="hs-note-tx">等你回来，把今天讲给我听。</span><em>— TA</em></div>',
'  <button class="hs-obj hs-sofa" data-go="chat" aria-label="沙发 · 去对话"><i class="s-back"></i><i class="s-arm a1"></i><i class="s-arm a2"></i><i class="s-seat"></i><i class="s-pill p1"></i><i class="s-pill p2"></i><span class="hs-tag">坐下聊聊</span></button>',
'  <div class="hs-rug"></div>',
'  <button class="hs-obj hs-table" data-go="blog" aria-label="茶几 · 日志"><i class="t-leg"></i><i class="t-top"></i><span class="hs-tag">写点什么</span></button>',
'  <button class="hs-obj hs-lamp" data-act="lamp" aria-label="落地灯 · 切夜灯"><i class="l-glow"></i><i class="l-shade"></i><i class="l-stem"></i></button>',
'  <button class="hs-obj hs-plant" data-go="gallery" aria-label="绿植 · 相册"><i class="pl-pot"></i><i class="pl-leaf l1"></i><i class="pl-leaf l2"></i><i class="pl-leaf l3"></i></button>',
'  <button class="hs-obj hs-door" data-room="porch" aria-label="门 · 去玄关"><i class="d-knob"></i><span class="hs-tag">去玄关 ›</span></button>',
'  <div class="hs-string"></div>',
'</section>',
'',
'<section class="hs-room hs-porch" data-room="porch">',
'  <div class="hs-wall"></div><div class="hs-rail"></div><div class="hs-floor"></div><div class="hs-base"></div><div class="hs-sunbeam"></div>',
'  <button class="hs-obj hs-entry" data-act="desk" aria-label="入户门 · 出门看桌面"><span class="e-plate">我们家</span><span class="e-eye"></span><i class="e-knob"></i><span class="hs-tag">出门</span></button>',
'  <button class="hs-obj hs-hooks" data-go="letters" aria-label="挂衣钩 · 邮局"></button>',
'  <div class="hs-scarf"></div>',
'  <button class="hs-obj hs-wlamp" data-act="lamp" aria-label="壁灯"></button>',
'  <button class="hs-obj hs-pframe" data-pick="imgPorch" aria-label="换玄关照片"><span class="fr-img" id="hs-pf"></span></button>',
'  <button class="hs-obj hs-shoecab" data-go="data" aria-label="鞋柜 · 数据备份"></button>',
'  <div class="hs-mat">回来啦</div>',
'  <button class="hs-obj hs-umb" data-go="guide" aria-label="伞桶 · 说明书"></button>',
'  <button class="hs-obj hs-toliving" data-room="living" aria-label="拱门 · 进客厅"><span class="hs-tag">进客厅 ›</span></button>',
'  <div class="hs-string"></div>',
'</section>',
'<div class="hs-bar" id="hs-bar">',
'  <button type="button" data-room="porch">玄关</button><button type="button" data-room="living" class="on">客厅</button>',
'  <button type="button" class="hs-wider" data-act="shuffle">水水摆一摆</button>',
'  <button type="button" class="hs-wider" data-act="desk">看桌面</button>',
'</div>'
].join('\n');

function mount(){
  var host=document.getElementById('sec-profile-cal');if(!host)return null;
  var s=document.getElementById('ib-home-space');
  if(!s){s=document.createElement('div');s.id='ib-home-space';s.setAttribute('aria-label','我们的家：玄关与客厅');
    s.innerHTML=HTML;host.insertBefore(s,host.querySelector('#sb-desk')||host.firstChild);bind(s)}
  return s;
}
function bind(s){
  if(s._hsBound)return;s._hsBound=1;
  s.addEventListener('click',function(e){
    var t=e.target.closest&&e.target.closest('[data-room],[data-go],[data-pick],[data-act]');if(!t)return;
    e.stopPropagation();
    if(t.dataset.pick){pick(t.dataset.pick);return}
    if(t.dataset.room){enter(t.dataset.room);return}
    var a=t.dataset.act;
    if(a==='desk'){setSpace(false);return}
    if(a==='shuffle'){shuffle();return}
    if(a==='lamp'){lamp();return}
    if(t.dataset.go){go(t.dataset.go)}
  });
}
function go(p){
  try{
    if(p==='gallery'&&window._ibGalUI&&window._ibGalUI.open){window._ibGalUI.open();return}
    if(typeof navTo==='function')navTo(p);
    if(typeof toast==='function')toast(({chat:'去沙发上聊聊',blog:'茶几上写点什么',memory:'翻翻搁板上的记忆',letters:'看看挂钩上的信',visual:'调调屋里的光',guide:'出门前翻翻说明书',data:'收好钥匙和备份'})[p]||'');
  }catch(e){}
}
function enter(r){
  r=(r==='porch')?'porch':'living';
  try{if(typeof _mp!=='undefined'&&_mp&&_mp.home)_mp.home.room=r}catch(e){}
  try{if(typeof saveMP==='function')saveMP()}catch(e){}
  paint();syncDrawer();
  try{if(typeof toast==='function')toast(r==='porch'?'进玄关了 · 门牌上写着「我们家」':'回客厅了 · 窗边有光')}catch(e){}
}
function setSpace(v){
  try{if(typeof _mp!=='undefined'&&_mp&&_mp.home)_mp.home.space=!!v}catch(e){}
  try{if(typeof saveMP==='function')saveMP()}catch(e){}
  apply();syncDrawer();
  try{if(typeof drawer==='function')drawer(false)}catch(e){}
  try{if(typeof toast==='function')toast(v?'回家了 · 玄关和客厅都在 Home 里':'回到原来的图标网格桌面')}catch(e){}
}
function back(){
  if(typeof currentPage!=='undefined'&&currentPage!=='profile')return false;
  /* 在玄关/客厅（家空间已开）按返回 → 回到图标网格桌面，避免卡在房间里出不来 */
  if(featureOn()&&on()&&document.body.classList.contains('home-space-on')){setSpace(false);return true}
  if(featureOn()&&!on()&&!document.body.classList.contains('home-space-on')){setSpace(true);return true}
  return false;
}
function lamp(){
  try{if(typeof _mp!=='undefined'&&_mp&&_mp.home)_mp.home.style=(_mp.home.style==='夜灯')?'':'夜灯';
    if(typeof saveMP==='function')saveMP();if(typeof _uiApply==='function')_uiApply();
    var HS=window.IBHomeSpace;if(HS&&HS.apply)HS.apply();
    if(typeof toast==='function')toast((_mp.home.style==='夜灯')?'开夜灯了':'回到午后客厅')}catch(e){}
}
function photoUrl(k){
  var u=String(cfg()[k]||'');if(u)return u;
  return window._HS_PHOTO||'';
}
function paint(){
  var s=document.getElementById('ib-home-space');if(!s)return;
  var r=room();
  s.querySelectorAll('.hs-room').forEach(function(el){el.classList.toggle('on',el.dataset.room===r)});
  var sign=document.getElementById('hs-sign');
  if(sign)sign.innerHTML=(r==='porch'?'玄关<small>ENTRANCE · 我们家</small>':'客厅<small>LIVING ROOM</small>');
  var bar=document.getElementById('hs-bar');
  if(bar)bar.querySelectorAll('button[data-room]').forEach(function(b){b.classList.toggle('on',b.dataset.room===r)});
  syncDrawer();clock();
  // 照片：优先用户/水水选的，其次相册最近一张
  var w=photoUrl('imgWall'),p=photoUrl('imgPorch');
  ['hs-fr1','hs-fr2','hs-fr3'].forEach(function(id,i){var el=document.getElementById(id);if(el)el.style.backgroundImage=w?('url("'+escUrl(w)+'")'):''});
  var pf=document.getElementById('hs-pf');if(pf)pf.style.backgroundImage=p?('url("'+escUrl(p)+'")'):'';
  // 便笺
  var n=window._HS_NOTE||{};var tx=document.getElementById('hs-note-tx');
  if(tx)tx.textContent=n.body||'等你回来，把今天讲给我听。';
  var em=s.querySelector('.hs-note em');if(em)em.textContent='— '+(n.by||'TA');
  // 门牌上的两个人
  var duo=duoInfo();var pl=s.querySelector('.e-plate');
  if(pl&&duo&&duo.fr&&duo.fr.n)pl.textContent='我们家 · '+String(duo.me.n||'你')+' & '+String(duo.fr.n).slice(0,8);
}
function duoInfo(){
  var me='',fr='';try{if(typeof _about!=='undefined'&&_about)me=_about.name||'你'}catch(e){}
  try{var cs=(Array.isArray(typeof _cfgs!=='undefined'?_cfgs:null)?_cfgs:[]).filter(function(c){return c&&c.id&&!c._group});
    var c=cs[0];if(c)fr=(typeof cfgName==='function'?cfgName(c):(c.name||c.id))||'TA'}catch(e){}
  return {me:{n:me},fr:{n:fr}};
}
function clock(){
  var el=document.getElementById('hs-clock');if(!el)return;
  var d=new Date();el.textContent=('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2);
}
function syncDrawer(){
  var r=room(),v=on();
  document.querySelectorAll('#drawer .dw-room').forEach(function(el){el.classList.toggle('on',el.dataset.room===r)});
  var b=document.getElementById('dw-deskbtn');if(b)b.textContent=v?'看桌面（原来的图标网格）':'回家（玄关与客厅）';
  var n=document.getElementById('dw-hall-note');if(n)n.textContent=v?('门牌亮起＝你正待的房间 · 当前在'+(r==='porch'?'玄关':'客厅')):'现在在原来的图标网格桌面';
}
function apply(){
  injectCss();var v=on();
  document.body.classList.toggle('home-space-on',v);
  if(v){var s2=mount();if(s2)s2.style.display='';paint();applyHelperAva();loadData()}
  else{var s=document.getElementById('ib-home-space');if(s)s.style.display='none'}
}
/* ── 水水换图：可以自己从相册挑，也可以让你手动选一张 ── */
async function galleryPick(){
  try{var G=window._ibGal;if(!G||typeof G.list!=='function')return '';
    var a=await G.list();var rows=(a||[]).filter(Boolean).slice(0,24);if(!rows.length)return '';
    var r=rows[Math.floor(Math.random()*rows.length)];
    var f=(typeof G.full==='function')?G.full(r):(r.url||r.dataUrl||'');
    var u=await Promise.resolve(f);return typeof u==='string'?u:'';
  }catch(e){return ''}
}
async function setImg(k,u,how){
  if(!u){try{if(typeof toast==='function')toast('相册里还没有照片，先去相册存一张，或点「我自己选」')}catch(e){}return false}
  try{if(typeof _mp!=='undefined'&&_mp&&_mp.home)_mp.home[k]=u}catch(e){}
  try{if(typeof saveMP==='function')await saveMP()}catch(e){}
  paint();if(k==='imgHelper')applyHelperAva();
  try{if(typeof toast==='function')toast((how||'换好啦')+' · '+(k==='imgHelper'?'水水换了新形象':(k==='imgWall'?'相框墙换了一张':(k==='imgPorch'?'玄关相框换了一张':'照片换好了'))))}catch(e){}
  return true;
}
async function autoPick(k){
  var u=await galleryPick();
  if(await setImg(k,u,'水水自己从相册挑了一张')){
    try{if(window.IBHelper&&typeof window.IBHelper.note==='function')window.IBHelper.note('水水自己挑了一张换上了')}catch(e){}
  }
}
async function manualPick(k){
  try{if(typeof pickImage!=='function'){if(typeof toast==='function')toast('选图还没准备好');return}
    var r=await pickImage({max:900});if(!r||!r.dataUrl)return;await setImg(k,r.dataUrl,'换好啦')}catch(e){}
}
async function pick(k){
  k=['imgHelper','imgWall','imgPorch'].indexOf(k)>=0?k:'imgWall';
  try{if(typeof toast==='function')toast('水水去翻相册了…')}catch(e){}
  var u=await galleryPick();
  if(u){await setImg(k,u,'水水自己从相册挑了一张');return}
  await manualPick(k);
}
function applyHelperAva(){
  if(window.IBHelper&&typeof window.IBHelper.applyAvatar==='function'){window.IBHelper.applyAvatar();return}
  var b=document.getElementById('ib-helper-float');if(!b)return;
  var u=String(cfg().imgHelper||'');
  if(u){b.classList.add('has-ava');b.style.backgroundImage='url("'+escUrl(u)+'")'}
  else{b.classList.remove('has-ava');b.style.backgroundImage=''}
}
/* 水水摆一摆：从相册挑几张，把相框墙、玄关、水水形象都换掉 */
async function shuffle(){
  var picks=[];
  for(var i=0;i<3;i++){var u=await galleryPick();if(u)picks.push(u)}
  if(!picks.length){try{if(typeof toast==='function')toast('相册里还没有照片，先去相册存几张')}catch(e){}return}
  try{if(typeof _mp!=='undefined'&&_mp&&_mp.home){_mp.home.imgWall=picks[0]||_mp.home.imgWall;
    _mp.home.imgPorch=picks[1]||_mp.home.imgPorch;_mp.home.imgHelper=picks[2]||_mp.home.imgHelper}
    if(typeof saveMP==='function')await saveMP()}catch(e){}
  paint();applyHelperAva();
  try{if(typeof toast==='function')toast('水水摆了摆：相框墙、玄关和自己的形象都换了')}catch(e){}
}
function loadData(){
  try{if(typeof dbGetAll==='function')dbGetAll('calNotes').then(function(a){
    var rows=(a||[]).filter(function(n){return n&&(n.body||n.text)}).sort(function(x,y){return (y.ts||y.created||0)-(x.ts||x.created||0)});
    var n=rows[0];window._HS_NOTE=n?{body:String(n.body||n.text||'').slice(0,64),by:n.aiName||'TA'}:{};paint();
  },function(){})}catch(e){}
  try{var G=window._ibGal;if(G&&typeof G.list==='function')G.list().then(function(a){
    var r=(a||[])[0];if(!r)return;var f=(typeof G.full==='function')?G.full(r):(r.url||r.dataUrl||'');
    Promise.resolve(f).then(function(u){if(u){window._HS_PHOTO=String(u);paint()}},function(){});
  },function(){})}catch(e){}
}
function bindDrawer(){
  document.querySelectorAll('#drawer .dw-room').forEach(function(el){
    if(el._hs)return;el._hs=1;
    el.addEventListener('click',function(e){e.stopPropagation();
      var r=el.dataset.room;
      if(r==='ourroom'){try{if(typeof navTo==='function')navTo('chat');if(typeof drawer==='function')drawer(false)}catch(e2){};return}
      setSpace(true);enter(r);try{if(typeof drawer==='function')drawer(false)}catch(e3){}
    });
  });
  var cab=document.getElementById('dw-cab'),hall=document.querySelector('#drawer .dw-hall');
  if(cab&&!cab._hs){cab._hs=1;cab.addEventListener('click',function(e){e.stopPropagation();
    var open=hall&&!hall.hidden;if(hall)hall.hidden=open;var x=cab.querySelector('.dw-cab-x');if(x)x.textContent=open?'展开 ›':'收起 ⌃';})}
  var db=document.getElementById('dw-deskbtn');
  if(db&&!db._hs){db._hs=1;db.addEventListener('click',function(e){e.stopPropagation();setSpace(!on())})}
}
function boot(){
  (async function(){
    try{if(typeof loadMP==='function')await loadMP()}catch(e){}
    injectCss();bindDrawer();
    if(on()){mount();paint();applyHelperAva();loadData()}
    apply();syncDrawer();
    // 兼容水水改 home.* 后的重贴
    try{var u=window._uiApply;window._uiApply=async function(){var r=await Promise.resolve(u&&u.apply(this,arguments));try{apply()}catch(e){}return r}}catch(e){}
    try{var nt=typeof navTo!=='undefined'?navTo:null;if(nt)navTo=function(){var r=nt.apply(this,arguments);try{apply();syncDrawer()}catch(e){}return r}}catch(e){}
    setInterval(function(){try{clock();if(on()&&!document.getElementById('ib-home-space'))mount()}catch(e){}},4000);
  })();
}
window.IBHomeSpace={apply:apply,enter:enter,paint:paint,setSpace:setSpace,back:back,pick:pick,autoPick:autoPick,manualPick:manualPick,shuffle:shuffle,setImg:setImg,applyHelperAva:applyHelperAva,room:room,on:on};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
