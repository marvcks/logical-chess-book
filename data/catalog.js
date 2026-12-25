/* =========================================================
   多书目录配置：后续每新增一本书，只需在此数组追加一条即可
   ========================================================= */

window.CHESS_BOOK_CATALOG = [
  {
    id: "logical-chess",
    title: "国际象棋思考逻辑详解",
    englishTitle: "Logical Chess: Move by Move",
    author: "欧文·切尔涅夫 (Irving Chernev)",
    category: "开局与中局逻辑",
    level: "入门 → 进阶 · 1000–1800",
    status: "available", // 'available' | 'upcoming'
    readyCount: 3,
    totalCount: 33,
    coverTheme: "vermilion",
    coverGlyph: "♞",
    summary:
      "公认最适合业余棋手建立“每步棋背后逻辑”的经典神书。逐着拆解 33 盘名局，从出子、控心、王翼进攻到残局转化，带你用大师的思路下好每一步。",
    readerUrl: "reader.html?book=logical-chess&game=game01",
    chapters: [
      {
        title: "第一章 · 王翼进攻（对局 1–16）",
        games: [
          { id: "game01", num: 1, title: "冯·谢夫 － 泰克曼", meta: "柏林 1907 · 瑞高钢琴", ready: true },
          { id: "game02", num: 2, title: "柳巴斯基 － 苏尔坦贝夫", meta: "烈日 1928 · 瑞高钢琴", ready: true },
          { id: "game03", num: 3, title: "科里 － 德尔沃", meta: "甘德-泰尔讷曾 1929 · 科里方案", ready: true },
          { id: "game04", num: 4, title: "布莱克本 － 布兰查德", meta: "待上线", ready: false },
          { id: "game05", num: 5, title: "鲁格 － 格布哈德", meta: "待上线", ready: false },
        ],
      },
      {
        title: "第二章 · 后兵开局（对局 17–23）",
        games: [
          { id: "game17", num: 17, title: "对局 17–23 · 后兵开局 7 局", meta: "筹备中", ready: false },
        ],
      },
      {
        title: "第三章 · 国际象棋大师讲解思路（对局 24–33）",
        games: [
          { id: "game24", num: 24, title: "对局 24–33 · 大师全局思维 10 局", meta: "筹备中", ready: false },
        ],
      },
    ],
  },
  {
    id: "my-system",
    title: "我的体系",
    englishTitle: "My System",
    author: "阿伦·尼姆佐维奇 (Aron Nimzowitsch)",
    category: "局面战略与封锁",
    level: "进阶 · 1500–2100",
    status: "upcoming",
    readyCount: 0,
    totalCount: 50,
    coverTheme: "forest",
    coverGlyph: "♝",
    summary:
      "现代局面战略的奠基之作。系统讲解开放线、第七横线、通路兵、牵制、过度保护与封锁等核心概念，计划做成交互式例局与课后习题。",
  },
  {
    id: "endgames-100",
    title: "必须掌握的 100 个残局",
    englishTitle: "100 Endgames You Must Know",
    author: "赫苏斯·德拉维拉 (Jesús de la Villa)",
    category: "残局必修技巧",
    level: "全阶段 · 1200–2200",
    status: "upcoming",
    readyCount: 0,
    totalCount: 100,
    coverTheme: "slate",
    coverGlyph: "♚",
    summary:
      "精选实战最高频的 100 个理论残局。结合交互式棋盘与引擎陪练，可以直接在网页里与 Stockfish 演练卢塞纳、菲利多尔等经典胜和局面。",
  },
  {
    id: "tactics-notes",
    title: "拆棋手记 · 经典名局精讲",
    englishTitle: "Annotated Classics & Practical Reviews",
    author: "拆棋手记 整理",
    category: "实战名局与战术",
    level: "大众友好 · 全水平",
    status: "upcoming",
    readyCount: 0,
    totalCount: 12,
    coverTheme: "walnut",
    coverGlyph: "♛",
    summary:
      "精选歌剧院之局、不朽对局、常青对局及常见业余实战复盘，以通俗中文直白讲透每步战术陷阱与防线弱点。",
  },
];
