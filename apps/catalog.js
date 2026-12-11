/* v201-p / v235-a：apps/catalog.json 的 JS 壳——直接双击打开 index（file://）时 fetch 读不到 json，底座退回用 <script> 读这一份；两份内容必须一致 */
window.IB_APP_CATALOG={
  "sdk": 2,
  "apps": [
    {
      "id": "coread",
      "name": "共读间",
      "version": "2.7.0",
      "file": "inline",
      "desc": "常驻在 Blog 里：一篇日志＝一本书，和 TA 一起读；聊天落在「共读 · 书名」频道，纸条区与 Chat 同款",
      "icon": "<path d=\"M12 6.6c-1.7-1.4-3.9-2.1-6.6-2.1v13c2.7 0 4.9.7 6.6 2.1 1.7-1.4 3.9-2.1 6.6-2.1v-13c-2.7 0-4.9.7-6.6 2.1z\"/><path d=\"M12 6.6v13\"/>",
      "builtin": true,
      "hidden": true
    },
    {
      "id": "cinema",
      "name": "观影室",
      "version": "1.12.0",
      "file": "ib-app-cinema.js",
      "desc": "选一段手机里的视频、配一份 .srt / .vtt 字幕，和 TA 一起看：通栏播放器 / 留影 / 看画面 / 弹幕 / 全屏；视频与字幕不入库",
      "icon": "<rect x=\"3.5\" y=\"6\" width=\"17\" height=\"12\" rx=\"2.5\"/><path d=\"M3.5 9.5h17M7.5 6v12M16.5 6v12\"/><path d=\"M10.8 11v4l3.4-2z\"/>"
    },
    {
      "id": "couple",
      "name": "恋人小屋",
      "version": "1.0.0",
      "file": "ib-app-couple.js",
      "desc": "与 TA 的私密小屋：结缘开局、贴贴充能 +52⚡、被窝剧情、索要礼物与展示栏、双向手账与相片墙、小猫养成与试探",
      "icon": "<path d=\"M12 20.4C8.7 18 3.6 14 3.6 9.7 3.6 7 5.7 5 8.1 5c1.6 0 3 .8 3.9 2.1C12.9 5.8 14.3 5 15.9 5c2.4 0 4.5 2 4.5 4.7 0 4.3-5.1 8.3-8.4 10.7z\"/>"
    },
    {
      "id": "isekai",
      "name": "异世界",
      "version": "3.4.0",
      "file": "ib-app-isekai.js",
      "desc": "番外小剧场生成器：独立对话、严格人设、自建主角、小说/戏剧/VN 三种写法、HTML 组件、逐篇美化与生图",
      "icon": "<path d=\"M6.2 21V8.6C6.2 5.5 8.8 3 12 3s5.8 2.5 5.8 5.6V21\"/><path d=\"M3.6 21h16.8\"/><circle cx=\"12\" cy=\"12.6\" r=\"1.9\"/><path d=\"M9.2 21v-3.6h5.6V21\"/>"
    },
    {
      "id": "palace",
      "name": "记忆宫殿",
      "version": "1.1.0",
      "file": "ib-app-palace.js",
      "desc": "按房间整理想法的记忆宫殿：直接读写 IB 记忆库，卡片浏览、搜索、增删改，还能一键把当天的聊天整理成记忆",
      "icon": "<path d=\"M3.6 20.4V10.2L12 3.6l8.4 6.6v10.2\"/><path d=\"M3.6 20.4h16.8\"/><path d=\"M9.6 20.4v-5.4h4.8v5.4\"/><circle cx=\"12\" cy=\"10.2\" r=\"1.5\"/>"
    }
  ]
};
