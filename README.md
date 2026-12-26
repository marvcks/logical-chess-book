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

## 必须掌握的 100 个残局 · 练习册

[进入练习册](https://marvcks.github.io/logical-chess-book/endgames.html) · [第 91 题](https://marvcks.github.io/logical-chess-book/endgames.html?n=91)

对应 Jesús de la Villa 的 *The 100 Endgames You Must Know Workbook*（New In Chess，2019）。按书中 12 个主题章和堡垒附录编排 300 题。练习目录支持按题号跳转、收藏、完成筛选，进度保存在本机。选择“对照本地原书”可关联自己的 288 页版本，使用浏览器的 PDF 阅读器打开对应页。

题图经棋格识别后用解答图交叉核对。第 91 题按解答校为白先，第 225 题采用题图中的 b7 白车，第 232 题修正为 Rxf3。中文问题为改编练习，预置路线由 Stockfish 19 分析，实时分析使用浏览器端 Stockfish 18。分值统一以白方为正，有限搜索可能漏掉长程防守或其他等价走法。

在安装了 python-chess 的环境中运行 `python3 verify_endgames.py` 可检验题号、页码、局面、候选与完整路线。运行 `python3 -m http.server 8080` 后访问 `http://localhost:8080/endgames.html` 进行本地练习。
