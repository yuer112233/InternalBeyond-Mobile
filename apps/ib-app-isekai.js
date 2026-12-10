/* IB 桌面 APP · 异世界（番外小剧场）v3.4.0 —— 移植自外部平台插件 isekai.story（作者「粥」）。
   这个插件本体是一个完整的独立应用：小说 / 戏剧 / VN 视觉小说三种写法、自建主角、HTML 组件、
   逐篇美化（风格库 42 卡 + 版式库 12 套 + 动效库 22 种）、画布与挂件、逐段生图。
   主程序 1.4MB 在 apps/isekai/assets/main.js，入口 index.html 只是骨架 + 一段模块加载器。
   移植方式：整包原样放进 apps/isekai/，只改了它入口加载器里对宿主 SDK
   （AiPhone.app.getAssetUrl）的依赖，改成同源相对路径直连；其余代码一行未动。
   本壳只负责给这块「整页应用」一个容器：iframe 同源加载，位置与尺寸铺满面板，
   这样它内部的 position:fixed 全屏层、VN 播放器、画布都照原样工作。
   关于数据：它自己的存档走 localStorage（同源共享），不随 IB 的「备份」走；
   API Key 在它自己的设置页里填，不走 IB 的 API 配置（插件自带多家接口直连）。
   关于返回：面板顶部保留 IB 的标题栏与 ✕，插件内部的全屏层不会盖住它。 */
(function(){
  if(!window.IBApps)return;
  var frame=null;
  IBApps.register({
    id:'isekai',name:'异世界',version:'3.4.0',sdk:2,
    desc:'番外小剧场生成器：独立对话、严格人设、自建主角、小说/戏剧/VN 三种写法、HTML 组件、逐篇美化与生图',
    icon:'<path d="M6.2 21V8.6C6.2 5.5 8.8 3 12 3s5.8 2.5 5.8 5.6V21"/><path d="M3.6 21h16.8"/><circle cx="12" cy="12.6" r="1.9"/><path d="M9.2 21v-3.6h5.6V21"/>',
    mount:function(host,ctx){
      host.style.padding='0';host.style.overflow='hidden';host.style.display='flex';host.style.flexDirection='column';
      frame=document.createElement('iframe');
      frame.src='apps/isekai/index.html';
      frame.setAttribute('allow','clipboard-write; fullscreen');
      frame.style.cssText='flex:1;width:100%;min-height:0;border:0;display:block;background:#04070c';
      host.appendChild(frame);
    },
    unmount:function(){try{if(frame)frame.remove()}catch(e){}frame=null}
  });
})();
