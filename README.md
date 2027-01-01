# 国际象棋思考逻辑详解 · 互动拆棋书

[打开互动棋书](https://marvcks.github.io/logical-chess-book/) · 全书 33 局

| 章节 | 对局 |
| --- | --- |
| [王翼进攻](https://marvcks.github.io/logical-chess-book/reader.html?book=logical-chess&game=game01) | 1–16 |
| [后兵开局](https://marvcks.github.io/logical-chess-book/reader.html?book=logical-chess&game=game17) | 17–23 |
| [国际象棋大师讲解思路](https://marvcks.github.io/logical-chess-book/reader.html?book=logical-chess&game=game24) | 24–33 |

第 4–33 局按欧文·切尔涅夫著、刘瑶和施昭译的《国际象棋思考逻辑详解》整理。开局名称沿用书中分类，ECO 编码参考 [Lichess 开局库](https://github.com/lichess-org/chess-openings)匹配到的最后一个开局局面。导读、核心原则和终局演练由本站补充。书中有些威胁省略了对方的应着，标为「演示补着」的走法仅用于摆盘演示，不计入实战棋谱。其余未给出完整线路的构想保留为文字。

## 功能亮点
- **点击正文着法 / 变例即刻摆盘**：完整保留主线讲解、候选着法对比、大师名言与核心原则卡片。
- **内置浏览器端 Stockfish 18 引擎**：无需后端服务器，打开网页即可在浏览器本地实时拆解任意书外变例，支持点击引擎 Top 3 推荐着法直接演练。
- **本地开发增强**：运行 `python3 server.py` 可自动切换至本机原生 Stockfish 19 加速分析。

## 校验与构建

安装 Python 的 `chess` 包后，在站点目录运行 `python3 verify_games.py`，可离线检查 33 局的主线、变例、正文链接、引擎推荐着法，以及 JS 和 JSON 数据是否一致。

`python3 build_games_04_33.py` 用于从原始工作区重建第 4–33 局，需要上一级目录中的 `mineru-output/合并后/games` 分局书稿和 `output/chernev-v1/NN/game.pgn` 棋谱。脚本复用已有评估，缺失的局面交给本机 Stockfish 19 计算（深度 18，最多 3 条线路）。部署静态站点只需要现成的网页和数据文件。

## 阅读统计

在 `site-config.js` 的 `goatCounterCode` 中填入已注册的 GoatCounter 站点名，留空即停用。只在正式站点发送统计，后台保持私有，仓库里不要放 API 密钥。使用 [GoatCounter 的计数接口](https://www.goatcounter.com/help/pixel)，不加载外部脚本。

书架和每一局分别计数。下面的事件在同一次页面加载中各记一次。

| 事件 | 记录条件 |
| --- | --- |
| 前台阅读 60 秒 | 本局页面累计可见满一分钟，切到后台暂停。停留不代表读完 |
| 手动查看 5 个局面 | 手动查看 5 个不同的主线着法，跳到终局只算 1 个，自动播放不算 |
| 探索变例或自由拆棋 | 首次进入书中变例或自由拆棋 |
| 跨日再读 | 同一浏览器在不同日期都达到前台一分钟或手动查看 5 个局面。每天最多一次，切换浏览器或清除存储会中断记录 |

建议每周比较各局访问和手动查看 5 个局面的趋势，再看跨日再读。事件可能重叠，不能相加当作人数。[GoatCounter 的访问量](https://www.goatcounter.com/help/sessions)按会话估算，拦截统计或禁用存储的浏览器会漏计。

在自己的每个浏览器里打开一次[排除本机访问](https://marvcks.github.io/logical-chess-book/#stats-off)，避免调试时抬高数字。也可以在页尾「访问统计说明」中关闭或恢复。阅读统计只在本机保存偏好和最近有效阅读日期，不生成持久访客 ID。

## 必须掌握的 100 个残局

[打开正册](https://marvcks.github.io/logical-chess-book/endgames.html) · [第 3 课第三张图](https://marvcks.github.io/logical-chess-book/endgames.html?n=3&fig=3) · [第 53 课卢塞纳搭桥](https://marvcks.github.io/logical-chess-book/endgames.html?n=53)

按 Jesús de la Villa 的 *100 Endgames You Must Know* 增订版编排。全书有 100 课、239 个示例，章号沿用原书，跳过独立测试章。

1. 打开示例就能解题。对方自动应手，错着会标红并退回。「提示」先标出棋子，再显示走法。「看解法」从当前局面演示一条参考线路，点「继续解题」可回到原来的进度。查看答案不会自动记为解题成功。
2. ↑ 回到起始局面，↓ 回到最新局面，← → 或棋盘上的滚轮逐着回看，也可以直接点棋谱。回看保留已走的棋，只有「撤回」才会退到自己上一次走棋前。「自由试走」从眼前局面开始，双方手动走棋。
3. 「逐步讲解」显示书中路线和当前着法的用意。点对照走法可以摆出另一条线路，点「返回原着」继续阅读。演示可能包含反例，与解题用的参考答案不同。切回「解题」可以继续当前示例的练习。
4. 「棋盘设置」可选配色、坐标和大小。设置、收藏、已读课号、已解答的题目和最近打开的示例保存在本机。切换示例或刷新会重新开始当前练习。

网址中的 `n` 是课号，`fig` 是本课从 1 开始的示例序号。比如[第 35 课的 4.Bg4!](https://marvcks.github.io/logical-chess-book/endgames.html?n=35&fig=1&step=7) 和[同图另一条防线的 4.Be2](https://marvcks.github.io/logical-chess-book/endgames.html?n=35&fig=1&line=2&step=7)，白象封住的是不同的格子。

「本课要点」用中文归纳原书的教学思路。逐着讲解结合原书评注、走法前后的控制格、攻防关系及残局库结果编写，含程序生成的局面分析。原书没有逐着点评每一步。书中演示包括作者用于说明错误的反例。31 张没有连续棋谱的对照图，以及 26 个换先局面，使用标为「补充演示」的预计算示例。

「唯一胜着」或「唯一和着」只在能够核对所有合法着时显示。「由和转败」等标记以残局库胜和负为准。对照线是一个可能的走法示例。手动链接可加 `&line=2&step=7` 直接进入第 2 条线路第 7 个半回合，主线为 1，原图为第 0 步。

239 个示例中有 26 个可换先，共 265 个练习起点。有些局面由系统先走一步。练习考查一段关键走法，完成后可能仍需继续下才能将死。路线不同，练习长度也可能不同。

判题数据随页面加载。覆盖范围内的局面通过 Syzygy 胜和负残局库核对（含 Lichess 在线残局库补充的数据），可接受同样保胜或守和的其他走法。第 4 课示例 2、第 91 课示例 1 和 2、第 92 课示例 1 包含八子局面，按 Stockfish 预先分析的路线练习，可能未收录所有正确走法。解题时无需连接引擎或残局库。

着法按棋图和回合对齐，部分变化只收录可识别片段。原文、PDF、EPUB 和 MinerU 全书解析文件均保留在本地。

在安装了 python-chess 的环境中运行 `python3 verify_endgames.py` 校验逐图教学内容的索引、棋图、走法、原文跳转、逐着讲解与棋谱的对应关系，以及对照线、解题分支和应手的合法性。运行 `python3 -m http.server 8080` 后访问 `http://localhost:8080/endgames.html`。

## 我难忘的 60 局棋

[第一局 · 菲舍尔对谢尔温](https://marvcks.github.io/logical-chess-book/reader.html?book=fischer&game=game01) · [第 39 局 · 鲍特维尼克对菲舍尔](https://marvcks.github.io/logical-chess-book/reader.html?book=fischer&game=game39) · [第 60 局 · 菲舍尔对斯坦](https://marvcks.github.io/logical-chess-book/reader.html?book=fischer&game=game60)

中文评注据 Bobby Fischer 的 *My 60 Memorable Games*（Simon and Schuster，1969 年版）译编。第 1 局开头可展开菲舍尔的序言。每局先读拉里·埃文斯的导言，随后按实战进程阅读菲舍尔的评注。第一人称沿用原书。

全书 60 局共有 116 段导言和 1,979 段随局评注，评注对应 1,602 个实战位置。用「上一条评注」和「下一条评注」可跳转到有讲解的局面。原书没有单独点评的连续着法合并为一行，每一步仍可点按。

点正文里的着法可在棋盘上复盘，点「回主线」返回分歧处。共收录 2,385 条可回放的变化。原书记谱省略或有歧义的部分保留为文字。导言下方的着法按钮直达 250 张实战图和第 39 局的分析图。第 13 局的页边手写分析单独标注。

实战谱和 ECO 取自 [PGN Mentor 的菲舍尔对局集](https://www.pgnmentor.com/files.html)，按原书目录、对手、执色、赛事和棋图核对。实战 PGN 不含分析分支。预置 Stockfish 深度 15，可在分析栏选择其他深度重算。扫描件、MinerU 分页原稿和本地校对文件不随网站发布。

在安装 python-chess 的环境运行 `python3 verify_fischer.py` 可校验书架索引、页码、评注覆盖、主线、变化、正文链接及引擎线路。

## 每周选书

[打开投票页](https://marvcks.github.io/logical-chess-book/vote.html)。默认按累计票数排序。点击「本周新增」看当前趋势，周一可切到「上周结果」查看上一轮新增票数。并列第一同时标出，选书和排期由作者决定。

北京时间周一 00:00 开始新一周。每个浏览器每周最多投 3 本，每本 1 票，当周可以撤回。未使用的额度不结转，已投票数累积。浏览器本地保存随机凭据，后端用按周散列的凭据核对投票，每周首次变更时删除往期个人记录，保留每本书的每周汇总。免登录模式无法识别更换设备或清除存储后的同一个人。写入接口设有频率限制。

- 在 `poll/books.mjs` 维护候选书目。保留原书 ID，确定排期后可添加 `archived: true` 退出候选，建议在周一换周时操作。历史汇总不受影响。
- 前端由 GitHub Pages 发布，`site-config.js` 的 `pollUrl` 指向 Cloudflare Worker。排名通过 WebSocket 推送，连接中断时页面会每 30 秒自动重试同步。服务端使用 SQLite Durable Object 存储。
- 本地调试时，在站点目录运行 `python3 -m http.server 8819 --bind 127.0.0.1`。另开终端进入 `poll`，运行 `npx wrangler@4 dev --local --port 8799`。访问 http://127.0.0.1:8819/vote.html 会使用本地数据。
- 部署计票代码或改动候选书目时，在 `poll` 下运行 `npx wrangler@4 deploy`，同时更新网站。保持 Worker 名称、持久对象绑定和实例名不变。授权凭据仅由 Wrangler 管理。

## 我的体系

[打开中文互动译本](https://marvcks.github.io/logical-chess-book/system.html) · [无兵掩护的出子](https://marvcks.github.io/logical-chess-book/system.html?fig=3) · [尼姆佐维奇对阿拉平](https://marvcks.github.io/logical-chess-book/system.html?fig=89) · [过度保护](https://marvcks.github.io/logical-chess-book/system.html?p=247)

阿伦·尼姆佐维奇著，据 Quality Chess 英文扫描本用 MinerU 识别、机器翻译并局部校订。收录两部分共 14 章，以及前言、例局、后记、索引和两篇附文。原文件第 285–299 页为空白，目录保留了这篇未收录的生涯附录的说明。原 PDF 和英文解析稿保存在本地。

全书有 583 张图，包括 544 张可试走的局面和 39 张示意图。中文图题为编者补充。部分先后手、回合和易位权依据图文推定。点绿色着法复盘，点正文中的图号对照别处的局面。棋谱中辨认不清或省略应着的片段保留为文字。走法合法性检查无法排除误译和误识别。

网址参数 `p` 使用 PDF 页码，`fig` 使用包含罗马数字图和附图在内的全书连续序号。按印刷图号查找请在目录输入“图 89”。可直接拖子试走、点引擎推荐着法、用滚轮或方向键回看。阅读进度与收藏保存在当前浏览器。

绿色箭头显示 Stockfish 的首选着法，鼠标悬停在其他候选着法上可预览。点「引擎」切换箭头与候选着法，浏览器会记住选择。书中局面先显示预评估，浏览器引擎就绪后再更新。自由试走的新局面需要等待实时分析。

更新棋谱后运行 `node build_system_evals.cjs`，用站内的 Stockfish 18 Lite 生成 `data/system-evals.js`。运行 `node verify_system.cjs` 校验棋图、棋谱、正文着法链接及预评估着法。
