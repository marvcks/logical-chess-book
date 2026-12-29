"""Build the remaining chapters from the local book transcription and checked PGNs."""

import hashlib
import json
import re

import chess
import chess.pgn

from build_games_02_03 import OUT_DIR, analyze_fen_batch, build_ply_meta, make_variation

ROOT = OUT_DIR.parent.parent
BOOK = ROOT / "mineru-output/合并后/games"
WORK = ROOT / "output"
CACHE = WORK / "book-cache"
CHAPTERS = ["第一章 · 王翼进攻", "第二章 · 后兵开局", "第三章 · 国际象棋大师讲解思路"]
SAN = r"(?:[KQRNB][a-h1-8]?x?[a-h][1-8]|(?:[a-h]x)?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?"
HEADING = re.compile(
    r"(\d+)(\.*)(" + SAN + r")([!?]*)(?:[（(]?(图\d+-\d+)[)）]?)?(?:[(（]?[01]-[01][）)]?)?"
)
# A few page breaks separated the move number, move or annotation from its paragraph.
REPAIRS = {
    4: [("如果黑方接受这个礼物", "如果黑方接受这个礼物（2...exf4）")],
    5: [("避免将杀，但接下来依然是将杀", "暂时挡住威胁，但白方仍能将杀")],
    6: [("如果白方把马垫到e2", "如果白方把马垫到e2（13.Ne2）")],
    9: [
        ("将杀威胁，将在e6得车。\n\n### 25.... Qc7", ""),
        (
            "28.Ng5黑方必须把握住有价值的e兵。",
            "28.Ng5，白方制造将杀威胁，将在e6得车。\n25...Qc7\n黑方必须保住有价值的e兵。",
        ),
    ],
    8: [("21.Nf6+Kh8（21....Kg7是一样的）22.Rxh7#", "21.Nf6+ Kh8 22.Rxh7#（若21...Kg7，同样有22.Rxh7#）")],
    12: [("Qxe5放弃后来阻止21....Rh5", "Qxe5弃后，阻止黑车转到h5")],
    19: [("23. b4!", ""), ("致命一击！黑后", "23.b4!\n致命一击！黑后")],
    21: [("### 22. Ncxe6+", "22.Ncxe6+\n白方用c5马吃象将军，把g5马留在王翼，继续支援白后。")],
    24: [("为黑格象清出f6格，准备后续在大斜线上对黑方施压。", "为白格象腾出f3格，准备在大斜线上对黑方施压。")],
    25: [
        ("fxg6 40.Qxh6#。  \n38.... Qf8\n\n再一次，黑后转向保护h兵。", ""),
        ("杀王威胁：39.hxg6+", "杀王威胁：39.hxg6+ fxg6 40.Qxh6#。\n38...Qf8\n再一次，黑后转向保护h兵。"),
    ],
    31: [
        ("8. Qxb3", "8.Qxc3"),
        ("23....Re1+", "23...Rc1+"),
        ("### 27. d5\n", ""),
        ("白方打开线路，以此", "27.d5\n白方打开线路，以此"),
    ],
    32: [("48.... Ra5\n", ""), ("在a2-g8的斜线上", "48...Ra5\n在a2-g8的斜线上")],
    10: [("放松了对黑方的束缚", "12.exf6\n放松了对黑方的束缚")],
    13: [("8.Bg5 Ngf6", "8.Bg5 Nf6")],
    14: [("Qg3+.Kh8", "Qg3+ Kh8")],
    15: [
        ("或者 17.Qc4+ d5", "在16...Ng8之后，白方也可以走17.Qc4+ d5"),
        ("### 28.Nb5（图15-9）", ""),
        ("准备转移到d6", "28.Nb5（图15-9）\n准备转移到d6"),
        ("致死！14.Nf6+", "致死！\n14.Nf6+"),
    ],
    16: [
        ("22.Qxh8+，即刻将杀。", "22.Qxh8+。接下来黑方只能走22...Be8，白方23.Qxe8#。"),
        ("此举有三个目的", "8.e4\n此举有三个目的"),
        (
            r"(3) 2 0 \dots Q c 8 2 1. Q x e 5 R x f 7 2 2. N e 6 \# _ {\circ}",
            "（3）20...Qc8 21.Qxe5 Rxf7 22.Ne6#。",
        ),
    ],
    20: [("先走5....Ne6", "先走5...Nc6")],
    33: [("这个象，在一个位置上停留了25回合", "这只象在g3停留了20回合")],
    17: [
        ("23. Re7（牵制黑马）", "23.Rc7（牵制黑马）"),
        ("白方的王也需要逃跑的格子", "28.g4\n白方的王也需要逃跑的格子"),
    ],
    22: [("——155一个", "——一个")],
    29: [
        ("9....Qa2", "9...Qxa2"),
        ("简单地将象走到d3格", "简单地将象走到d3格（7.Bd3）"),
        ("黑方防御马和d兵。", "白后保护f3马和d4兵。"),
        ("### Kf1（图29-8）", "20.Kf1（图29-8）"),
        ("白方希望在g2格", "29.g3（图29-11）\n白方希望在g2格"),
    ],
}


def load_source(n):
    source = next(BOOK.glob(f"对局{n:02}-*.md")).read_text()
    source = re.split(r"### 第[二三]章", source)[0]
    for before, after in REPAIRS.get(n, []):
        assert source.count(before) == 1, before
        source = source.replace(before, after)
    with (WORK / f"chernev-v1/{n:02}/game.pgn").open() as fp:
        pgn = chess.pgn.read_game(fp)
    assert not pgn.errors
    fens, moves = build_ply_meta([node.san() for node in pgn.mainline()])
    lines = []
    for raw in source.splitlines():
        s = raw.lstrip("# ").strip()
        if (
            not s
            or s.startswith(("![", "```"))
            or s in ("国际象棋思考逻辑详解", "$$", "1-0", "0-1")
            or re.fullmatch("图[0-9-]+", s)
        ):
            continue
        s = re.sub(r"\$.*?\$", lambda m: re.sub(r"\\mathrm|[$ {}\\]", "", m[0]), s)
        s = s.replace(r"\dots", "...").replace("…", "...").replace("．", ".")
        s = re.sub(r"[0O] *- *[0O](?: *- *[0O])?", lambda m: "O-O-O" if m[0].count("-") == 2 else "O-O", s)
        s = re.sub(r"\.{3,}", "...", s).replace("++", "+").replace("b1Q+", "b1=Q+")
        s = re.sub(r"([a-h][1-8])(?=\d+\.)", r"\1 ", s)
        if s.startswith("<table>"):
            s = "双方子力的可走格数对比（白方／黑方）如下。王 2／1，后 12／5，c1 车与 f8 车 8／1，c5 车与 d8 车 11／8，象 9／2。总计 42／17。"
        lines.append(s)
    ply = 0
    for s in lines[4:]:
        heading = HEADING.fullmatch(s.replace(" ", ""))
        if heading:
            num, dots, san, nag, diagram = heading.groups()
            target = 2 * int(num) - 1 + (len(dots) > 1)
            assert target == ply + 1, (n, ply, s)
            move = moves[ply]
            assert move["san"].rstrip("+#") == san.rstrip("+#"), (n, ply, s, move)
            move.update(nag=nag, diagram=diagram, shapes=[], blocks=[])
            ply += 1
        else:
            assert ply, (n, s)
            blocks = move["blocks"]
            if (
                blocks
                and re.search(r"(?:[\u4e00-\u9fff，、a-zA-Z0-9+]|\d\.)$", blocks[-1]["text"])
                and not re.match(r"[（(]\d", s)
            ):
                blocks[-1]["text"] += (
                    " " if re.search("[a-zA-Z0-9+]$", blocks[-1]["text"]) and s[0].isascii() else ""
                ) + s
            else:
                blocks.append({"type": "p", "text": s})
    assert ply == len(moves)
    h = pgn.headers
    return {
        "id": f"game{n:02}",
        "bookTitle": "国际象棋思考逻辑详解",
        "bookAuthor": "欧文·切尔涅夫 (Irving Chernev)",
        "chapter": CHAPTERS[(n >= 17) + (n >= 24)],
        "gameNumber": n,
        "title": f"对局 {n} · {h['White']} － {h['Black']}",
        "white": h["White"],
        "black": h["Black"],
        "event": f"{h['Site']} {h['Date'][:4]}",
        "opening": lines[3],
        "result": h["Result"],
        "initialFen": fens[0],
        "intro": [],
        "moves": moves,
        "variations": {},
    }


# Numbered moves and replies. Bare squares in prose are coordinates, not moves.
TOKEN = re.compile(r"(?:(?<!\d)(\d{1,2})\s*(\.+)\s*)?(" + SAN + r")([!?]*)")
SQUARE = re.compile(r"(?<![a-zA-Z0-9])([a-h][1-8])(?![0-9])")


def inline(kind, key, label):
    return "{{" + f"{kind}:{key}|{label}" + "}}"


def coords(s):
    return SQUARE.sub(
        lambda m: m[0] if re.search(r"\d\.{1,3}\s*$", s[: m.start()]) else inline("sq", m[0], m[0]), s
    )


def branch_links(game, report=None):
    """Resolve continuations from legal earlier positions in this annotation.

    A path is (mainline ply, SAN tuple). Keep full prefixes so a reader can
    step back through a nested alternative to the point of divergence.
    """
    moves = game["moves"]
    fens = [game["initialFen"]] + [m["fen"] for m in moves]
    boards = {(p, ()): chess.Board(fen) for p, fen in enumerate(fens)}
    paths = {}
    for move in moves:
        history = []
        list_base = None
        for block in move["blocks"]:
            text = block["text"]
            out, last, previous = [], 0, None
            list_item = re.match(r"[（(]\d+[a-z]?[）)]", text)
            if list_item and list_base:
                previous = list_base
            cursor = 0
            stack = []
            if not re.match(r"[（(]\d|\d+\.|或|如果|若|那么|再|接下来|另一", text):
                history = []
            for match in TOKEN.finditer(text):
                num, dots, san, nag = match.groups()
                gap = text[last : match.start()]
                # Returning from a parenthesis resumes the outer line.
                for char in text[cursor : match.start()]:
                    if char in "（(":
                        stack.append(previous)
                    elif char in "）)" and stack:
                        parent = stack.pop()
                        if parent:
                            previous = parent
                cursor = match.end()
                reply = previous and not gap.strip()
                if num:
                    p = int(num) * 2 - (1 if len(dots) > 1 else 2)
                elif reply:
                    p = boards[previous].ply()
                else:
                    continue
                candidates = []
                if previous and boards[previous].ply() == p:
                    candidates.append(previous)
                # Repeated alternatives at the same turn share the variation's
                # parent, even if the SAN is also legal on the mainline.
                if (
                    num
                    and previous
                    and previous[1]
                    and boards[previous].ply() == p + 1
                    and re.fullmatch(r"[，,、或和\s]*", gap)
                ):
                    base, path = previous
                    candidates.append((base, path[:-1]))
                if num and p <= move["ply"]:
                    candidates.append((p, ()))
                if num:
                    # A skipped reply denotes a threat. Do not complete it
                    # from an unrelated line evaluated earlier in this card.
                    if not previous or p <= boards[previous].ply() or (list_item and not last):
                        candidates.extend(reversed(history))
                    if p == move["ply"] + 1 and san.rstrip("+#") == (
                        moves[p]["san"].rstrip("+#") if p < len(moves) else ""
                    ):
                        candidates.append((p, ()))
                selected = None
                for key in dict.fromkeys(candidates):
                    b = boards.get(key)
                    if not b or b.ply() != p:
                        continue
                    try:
                        mv = b.parse_san(san)
                    except ValueError:
                        continue
                    actual = b.san(mv)
                    if actual.rstrip("+#") != san.rstrip("+#") or (
                        san.endswith(("+", "#")) and actual != san
                    ):
                        continue
                    selected = key
                    break
                if selected is None:
                    if report is not None:
                        report.write(
                            f"{game['gameNumber']} {move['ply']} {match[0]} {text[max(0, match.start() - 16) : match.end() + 18]}\n"
                        )
                    continue
                base, seq = selected
                out.append(coords(gap))
                label = (str(num) + ("..." if p % 2 else ".") if num else "") + actual + nag
                if not seq and p < len(moves) and moves[p]["san"] == actual:
                    previous = (p + 1, ())
                    out.append(inline("ply", p + 1, label))
                else:
                    previous = (base, seq + (actual,))
                    if previous not in boards:
                        nxt = b.copy(stack=False)
                        nxt.push(mv)
                        boards[previous] = nxt
                        paths[previous] = len(paths)
                    out.append(inline("var", f"@{paths[previous]}", label))
                history.append(previous)
                last = match.end()
            block["text"] = "".join(out) + coords(text[last:])
            if not list_item:
                for char in text[cursor:]:
                    if char in "）)" and stack:
                        previous = stack.pop() or previous
                list_base = previous if text.endswith(("：", ":")) else None

    links = {}
    for (base, seq), index in reversed(paths.items()):
        if index in links:
            continue
        vid = f"v{len(game['variations']) + 1}"
        label = boards[base, ()].variation_san(
            [boards[base, seq[:j]].parse_san(s) for j, s in enumerate(seq)]
        )
        variation = make_variation(fens[base], list(seq), label)
        game["variations"][vid] = dict(variation, id=vid, anchorPly=base)
        for j in range(len(seq)):
            links[paths[base, seq[: j + 1]]] = f"{vid}:{j}"
    # One prefix can introduce several lines in the same paragraph. Work
    # backwards so Play follows the continuation printed after this occurrence.
    path_by_index = list(paths)
    for move in moves:
        for block in move["blocks"]:
            text = block["text"]
            following = None
            for hit in reversed(list(re.finditer(r"(?<=\{\{var:)@(\d+)", text))):
                index = int(hit[1])
                base, seq = path_by_index[index]
                link = links[index]
                if following:
                    next_base, next_seq, next_link = following
                    if base == next_base and next_seq[:-1] == seq:
                        link = next_link.split(":")[0] + ":" + str(len(seq) - 1)
                text = text[:hit.start()] + link + text[hit.end():]
                following = base, seq, link
            block["text"] = text


# ECO from the last matching position in lichess-org/chess-openings.
# Each reading prompt is paired with a lesson at a particular mainline ply.
NOTES = {
    4: (
        "C30",
        "白方在第二回合就把 f 兵送到对手面前。等白王易位以后，留意这颗兵腾出的线路。到了第十六回合，白后和白车该由谁先动手？",
        31,
        "计算将杀时，试着把两步棋调换顺序。先用车吃掉 f7 兵，引开 e6 象，再让白后从 h7 转到 f7 将杀。",
    ),
    5: (
        "C54",
        "白马在 g5 遭到兵的攻击。鲁格却把远在中心的一个兵向前推进。沿着白后从 c2 出发的斜线看看，这两件事有什么联系？",
        27,
        "棋子遇袭时，先把自己的强制着法算完。d 兵向前一步，白后就能沿斜线参加攻王。",
    ),
    6: (
        "C63",
        "白方用 g 兵挡住了黑方的一次进攻。请在棋盘上找出这颗兵原来保护的两个白格，再看黑象和黑后如何利用它们。",
        26,
        "王前兵向前一步，身后的格子就需要别的棋子接管。黑象在 f3 站稳，白王身边的 g2 格便成了进攻目标。",
    ),
    7: (
        "C01",
        "白方在 e 线弃车换象，随后两匹马都能跳到 e4。试着分别走一遍，比较哪匹马更适合留下来接应。",
        27,
        "两匹马都能到达同一格时，还要看先走一匹以后，另一匹能否接替它继续进攻。",
    ),
    8: (
        "D05",
        "科里方案又出现了。这次请跟着白车走，从底线到 e4，再横移到 h4。白方怎样利用中心的交换，把车调到王翼？",
        29,
        "横调车需要一条畅通的横线。提前找好中转格，就能把中心换子变成调兵的机会。",
    ),
    9: (
        "C88",
        "白后几次进入 f6，又几次退开。每次退后时，比较白方其他棋子的位置，看看哪一步让最后的换后对黑方不利。",
        57,
        "换后变例要多算一步。回吃以后，带将军的马叉仍然可能决定物质得失。",
    ),
    10: (
        "C05",
        "黑方在法兰西防御里用兵反击中心。第十二回合有一次稍纵即逝的吃兵机会，抓住它以后，白后、象和双马怎样分工？",
        23,
        "吃过路兵的机会只保留一着。除了比较兵的得失，还要看两颗兵让出的线路由谁先利用。",
    ),
    11: (
        "A46",
        "白后撤到 b1，黑后却一路奔向白王。最后一着黑后甚至走到了白兵的攻击范围里。白方为什么不能吃？",
        34,
        "判断能否吃后，先看负责回吃的棋子原本守在哪里。g 兵一离开，h2 就会失守。",
    ),
    12: (
        "A29",
        "上一局的两位棋手交换了先后手。这次白车深入后翼吃兵，黑后却在另一侧接近白王。算一算白方回防需要几步。",
        38,
        "进攻时留意不将军的着法。马进到 e3，既威胁白车，又保护了黑后即将入侵的 g2 格。",
    ),
    13: (
        "C10",
        "白后、马和象在黑王身边集结。第十九回合，白车为什么敢停在黑兵可以吃到的 e6 格？",
        37,
        "判断对手能否吃车，要把兵离开原位后打开的线路也算进去。",
    ),
    14: (
        "C10",
        "白方先换掉 f6 马，再把车提上第三横线。攻势已在王翼展开，为什么最后决定胜负的是后翼的一步兵？",
        39,
        "赶后可以同时限制防守。逐个检查黑后的退路，看看它会丢掉哪个目标，或堵住王的哪个逃生格。",
    ),
    15: (
        "C67",
        "阿廖欣的后很早便进入黑方阵地。请留意 g5 象通往 e7 的斜线，挡在中间的白马怎样带着将军让开？",
        37,
        "找闪击时，先认出同一条线上的远程棋子和目标，再给中间的棋子挑一个带威胁的落点。",
    ),
    16: (
        "D20",
        "黑方接受后翼弃兵，随后同一只象连续移动。白方得到了多少时间？看看中心兵一直挺进 d6 时，哪只白象突然活跃起来。",
        23,
        "兵在前进时也会腾出格子。d 兵让开 d5，白象就能沿 c4 到 f7 的斜线进攻。",
    ),
    17: (
        "D53",
        "从这一局开始，把注意力放到 c 线上。皮尔斯别里如何让黑方的 c 兵难以前进，又怎样在换后以后把压力转成后翼通路兵？",
        37,
        "封锁一个兵以后，要继续增加对它的压力。对手若强行挺兵，就要检查它身后让出的格子。",
    ),
    18: (
        "D61",
        "白方用 b 兵和重子限制黑方后翼。等黑子都忙着守那里时，白方怎样把后与象的火力转向 h7？",
        53,
        "对手的子力被一翼拴住时，检查另一翼可以立刻利用的线路。后与象能沿长斜线迅速转向。",
    ),
    19: (
        "D11",
        "白方用 c5 阻断黑方的反击，再把后调到王翼。终局前请沿着黑后所在的斜线看回去，它还要守住哪辆车？",
        45,
        "攻击一个兼任防守的棋子，往往比直接进攻它保护的目标更有力。",
    ),
    20: (
        "D33",
        "试着记下先后占据 c5 格的白子。鲁宾斯坦怎样让象、马、车和后轮流接班，直到黑方的 c 兵终于倒下？",
        53,
        "评价换子要看换完以后谁能接管关键格。封锁持续得越久，守方调动其他棋子的余地就越小。",
    ),
    21: (
        "D05",
        "这一局由作者执白。先看他如何利用 d5 马的位置赢得时间，再比较第二十二回合两匹马吃到 e6 的不同结果。",
        43,
        "几条路都能取胜时，先验证最短、最强制的一条。少给对方一次应着，就少一次反击的机会。",
    ),
    22: (
        "D55",
        "皮尔斯别里用 f 兵支持 e5 马。等白后和象瞄准 h7，试着从这个目标往回数，哪一个防守子应该先被消灭？",
        35,
        "目标受到多重保护时，可以先攻击它的保护者。即使对手吃回，也可能把另一个守子引走。",
    ),
    23: (
        "D00",
        "黑方第二回合就挺起 c 兵。这次是黑车先侵入第二横线。换后之后，请观察黑王怎样沿后翼走到白兵面前。",
        54,
        "重子牵制住对手以后，王可以成为残局里的进攻子。先找一条安全的入侵路线，再决定从哪一侧突破。",
    ),
    24: (
        "E38",
        "卡帕布兰卡把两辆车分别摆在 b1 和 d1，黑后却独自在 a3。逐步比较双方能投入战斗的棋子，看看战术机会怎样出现。",
        37,
        "一个兵步也能调走防守子。把马从 b4 赶走之后，再检查它原来保护的格子。",
    ),
    25: (
        "D53",
        "白方在 d 线上换车，造出一个深入敌阵的通路兵。黑方被迫封锁它之后，白车怎样在 g 线和 h 线之间来回调动？",
        75,
        "守方的棋子被通路兵牵住时，进攻方可以转换目标，迫使剩余的守子来回奔波。",
    ),
    26: (
        "B45",
        "换后并没有让局面平静下来。跟随白王从 d2 走到 f6，找出黑兵再也无法保卫的黑格。",
        63,
        "残局里，连续的弱格可以连成王的入侵路线。车负责限制对方的活动，王便能靠近攻击目标。",
    ),
    27: (
        "D61",
        "黑方的 c 兵迟迟无法前进，重子也留在后翼。到了白后转向王翼时，回想一下白方先前对 c 线的控制。",
        69,
        "当对手必须同时守住两翼时，保留让他分心的那个威胁。h6 兵与 c 线上的白车可以互相配合。",
    ),
    28: (
        "B01",
        "白王早早失去易位权，却在换后以后主动进入中心。看塔拉什怎样把出子的先手转化为后翼通路兵。",
        59,
        "后翼兵数占优时，先看哪颗兵有机会走得最远。通路兵越接近底线，牵制的防守子就越多。",
    ),
    29: (
        "D51",
        "马歇尔频频寻找反击，塔拉什却一步步限制白棋。请跟踪黑马从 a5 到 b3，再到 a1 的路线。",
        50,
        "深入敌阵之前，先看对手的棋子能退到哪里。限制退路，才能把空间优势转成实际的子力收益。",
    ),
    30: (
        "D04",
        "卡帕布兰卡把后翼的多兵优势变成一颗 c 线通路兵。最后几步，白后如何把挡在升变路线上的黑子引开？",
        65,
        "算到弃后时，别停在子力账面上。再看通路兵何时能升变，以及升变后还剩下哪些棋子。",
    ),
    31: (
        "E34",
        "黑方先控制 c 线，再护送 b 兵前进。比较双方通路兵的速度，尤其注意哪一方能用将军或攻击重子抢到一拍。",
        56,
        "推进通路兵时，优先考虑兼有防守作用的兵步。黑兵走到 b4，既保护了马，也让黑后看住 e8。",
    ),
    32: (
        "E16",
        "白方一度以车换到两个轻子，黑方却有很远的 a 线通路兵。等两翼的通路兵相继消失，看看黑车如何限制白象。",
        94,
        "限制象的活动，可以从它所在的斜线入手。逐格检查象的落点，尤其要防车从侧面制造牵制。",
    ),
    33: (
        "D63",
        "最后一局请把目光放在 d5。鲁宾斯坦用马、象、车、后先后占领这个格子，每次换子都为下一枚棋子开路。",
        59,
        "一个据点可以反复利用。前一枚棋子被交换或调走时，先看后续棋子能否接管它，并带来新的威胁。",
    ),
}


# Explicitly identify illustrative replies where the author describes a threat
# without supplying the intervening move. Never insert these in the mainline.
EXAMPLES = {
    (4, 27): [("16.Rf3", "15...a6"), ("17.Rg3", "16...b5")],
    (6, 5): [("4. Bxc6", "3...a6")],
    (6, 9): [("6.Bxc6 dxc6", "5...Bc5")],
    (7, 9): [("6.Bxf6", "5...h6")],
    (8, 26): [("15.Bxf6", "14...a6")],
    (8, 39): [("21.Nf6+", "20...a6")],
    (9, 5): [("4.Bxc6", "3...a6")],
    (9, 11): [("7.Bxc6", "6...O-O")],
    (9, 22): [("12...exd4", "12.a3")],
    (9, 58): [("31.Nh6+", "30...a5")],
    (10, 14): [("8...cxd4", "8.O-O")],
    (10, 25): [("14.Bxh7+", "13...c4")],
    (10, 33): [("18.Qh8#", "17...c4")],
    (11, 6): [("4...cxd4", "4.a3")],
    (11, 26): [("14...Nxf3+", "14.Bb2")],
    (11, 30): [("17...Ne2+", "17.a4")],
    (12, 30): [("16...Nxe3", "16.Qc2"), ("17...Ng4", "17.a3"), ("18...Qh2#", "18.b3")],
    (12, 31): [("18...Ng4", "18.a3"), ("19...Qh2#", "19.b3")],
    (12, 32): [("17...f4", "17.a3")],
    (13, 21): [("12.Bxf6", "11...a6")],
    (13, 27): [("15.Rxe7", "14...a6")],
    (13, 29): [("16.Bxg6", "15...c5")],
    (14, 23): [("13.Nxe7+", "12...a6")],
    (14, 27): [("15.Qe4。", "14...c5"), ("16.Bxf6 Qxf6", "15...a6"), ("15.Qe4 g6", "14...c5")],
    (14, 35): [("19.Bxh7+", "18...Qxd4")],
    (15, 59): [("31.Nxc8", "30...b6")],
    (16, 17): [("10.d5", "9...O-O")],
    (16, 29): [("16.Nxf6", "15...a6")],
    (16, 37): [("20.Nxf6", "19...a6")],
    (16, 43): [("23.Qe8+", "22...h6")],
    (17, 7): [("5.cxd5", "4...a6")],
    (17, 35): [("19.Qb7", "18...h6")],
    (17, 40): [("23. Rc8", "22...h6")],
    (17, 42): [("22...Nxe5", "22.Rc3")],
    (17, 56): [("29. Ne7", "28...h5")],
    (18, 7): [("5.cxd5", "4...a6")],
    (18, 16): [("9...dxc4", "9.h3")],
    (18, 52): [("30.Qh7+", "29...h5")],
    (18, 53): [("28.Qh7+", "27...h5")],
    (18, 57): [("30.Qh8+", "29...h5")],
    (20, 50): [("27.a4", "26...h6"), ("28.b5", "27...g6")],
    (21, 46): [("25.fxe5+", "24...a6")],
    (22, 7): [("5.Bxf6", "4...a6")],
    (22, 25): [("14.Nxc4", "13...h6")],
    (22, 27): [("15.Nxd7", "14...b4")],
    (22, 28): [("18.Rg3+", "17...a5")],
    (23, 31): [("17.Nc3", "16...h6")],
    (23, 51): [("27.Rc1+", "26...a6")],
    (24, 22): [("14.Rb5", "13...h6")],
    (24, 31): [("17.Rxd5", "16...a6")],
    (25, 59): [("31.Qg3", "30...a5")],
    (25, 61): [("32.Bxg6", "31...a5")],
    (25, 69): [("36.hxg6+", "35...a5")],
    (25, 75): [("39.hxg6+", "38...a5")],
    (25, 77): [("40.g5", "39...a5"), ("41.hxg6+ fxg6", "40...b4")],
    (25, 78): [("40...g5", "40.a3")],
    (26, 26): [("14...Qxf2+", "14.a3")],
    (26, 29): [("16.Bxe4", "15...a6")],
    (26, 59): [("31.Kf6", "30...Rh8")],
    (26, 82): [("42.Kf6+", "41...d4")],
    (27, 35): [("19.Nxb7", "18...h6")],
    (27, 70): [("37.Rxd6", "36...g5")],
    (27, 71): [("37.Rxd6", "36...g5")],
    (28, 17): [("10.Nxc7+", "9...a6")],
    (28, 36): [("20.Re8+", "19...g6")],
    (29, 14): [("8...Nxc3", "8.a3")],
    (29, 16): [("9...Nxc3", "9.a3")],
    (29, 45): [("24.Qe4", "23...a6"), ("25.Qh7+", "24...b6")],
    (29, 56): [("29...Qc4+", "29.a4")],
    (29, 64): [("33...Rf5", "33.h3")],
    (30, 37): [("20.Bxf6", "19...a6")],
    (31, 55): [("29.Qxc3", "28...a6")],
    (32, 66): [("34...Re1+", "34.h3")],
    (32, 110): [("56...f4+", "56.Bc8")],
    (32, 112): [("57...Rc2+", "57.Bc8")],
    (33, 41): [("22.Nxf6+", "21...h6")],
    (33, 43): [("23.Bxf7+", "22...h6")],
    (33, 63): [("33.hxg7+", "32...a5")],
    (33, 65): [("34.hxg7+", "33...a5")],
    (33, 69): [("36. Bxf6+", "35...a5")],
}

# These short continuations are editorial aids, separate from the recorded game.
FINISHES = {
    6: "白王只有一个合法去处。18.Kf1 Qh1#，f3 象在远处保护黑后。",
    7: "黑后可以先交出自己，暂时化解杀王威胁。17...Qxf6 18.Nxf6+，白方得后。",
    8: "如果黑车吃象，24...Rxh6 25.Qxh6+ Kg8 26.Qh8#。注意 h4 车怎样在最后保护白后。",
    27: "黑王只能走 39...Ke7，白后随即 40.Qxc8，吃掉被引到 c8 的黑后。",
    30: "例如 34...f5 35.c8=Q，白方重新有了后，仍多一辆车。",
}


# Lines of attack or support on the position discussed in the lesson.
# An arrow must follow the actual movement of the piece on its origin.
FOCUS_ARROWS = {
    4: "e6f7 g5f7",
    5: "c2g6",
    6: "f3g2 f3h1",
    7: "e4f6 g3e4",
    8: "h4h7",
    9: "g4f6",
    10: "f6e7 f6g7",
    11: "g3h4 d6g3",
    12: "e3g2 e3f1",
    13: "e6f6 f7e6",
    14: "c3d4",
    15: "h7f8 g5e7",
    16: "c4f7 d6e7",
    17: "e5c6 c2c6",
    18: "c2h7 b1c2",
    19: "b4a5 a5d8",
    20: "c6b6 c6e6",
    21: "e6f8 g5h7",
    22: "d7f6 g5f6",
    23: "a4a3 a4b4",
    24: "a3b4 b4c6",
    25: "h4h5",
    26: "f6e6 f6g6",
    27: "h6g7",
    28: "a6b7",
    29: "b3a1",
    30: "c7d6 d6c6",
    31: "b4a3 a4e8",
    32: "b5b3 b5c5",
    33: "d5g8 d5d6",
}


def add_shapes(n, moves, focus):
    for move in moves:
        board = chess.Board(move["fen"])
        if move["ply"] == focus:
            for line in FOCUS_ARROWS[n].split():
                orig, dest = line[:2], line[2:]
                a, b = chess.parse_square(orig), chess.parse_square(dest)
                assert b in board.attacks(a), (n, line, board)
                brush = "blue" if board.color_at(a) == board.color_at(b) else "red"
                move["shapes"].append({"orig": orig, "dest": dest, "brush": brush})
        elif move["check"]:
            king = chess.square_name(board.king(board.turn))
            for checker in board.checkers():
                move["shapes"].append({"orig": chess.square_name(checker), "dest": king, "brush": "red"})
        elif move["diagram"]:
            # Point out pieces attacked by the last move, without cluttering quiet positions.
            origin = chess.parse_square(move["to"])
            for sq in board.attacks(origin):
                if board.color_at(sq) == board.turn and board.piece_type_at(sq) != chess.PAWN:
                    move["shapes"].append(
                        {"orig": move["to"], "dest": chess.square_name(sq), "brush": "red"}
                    )


def queen_recapture_demo(game):
    """Keep the queen line separate from 3...cxd5 in the next annotation."""
    move = game["moves"][2]
    move["shapes"] = [{"orig": "c4", "dest": "d5", "brush": "red"}]
    vid = "queen_recapture"
    line = make_variation(move["fen"], ["c6", "cxd5", "Qxd5", "Nc3", "Qa5", "e4"], "用后吃回会怎样？")
    game["variations"][vid] = dict(line, id=vid, anchorPly=3, demoStart=1)
    steps = line["steps"]
    notes = [
        "黑兵从 c7 走到 c6，保护 d5 兵。",
        "白兵从 c4 斜走到 d5，吃掉黑兵。",
        "黑后从 d8 走到 d5，吃回白兵。",
        "白马从 b1 跳到 c3，同时攻击 d5 的黑后。",
        "黑后退到 a5，躲开白马的攻击。",
        "白兵从 e2 走到 e4，和 d4 兵并肩占住中心。",
    ]
    for step, note in zip(steps, notes, strict=True):
        step["note"] = note
    steps[0]["shapes"] = [{"orig": "c4", "dest": "d5", "brush": "red"}]
    steps[3]["shapes"] = [{"orig": "c3", "dest": "d5", "brush": "red"}]
    steps[5]["shapes"] = [{"orig": sq, "brush": "green"} for sq in ("d4", "e4")]

    def link(i, label):
        return inline("var", f"{vid}:{i}", label)

    block = next(b for b in move["blocks"] if "3.cxd5 Qxd5 4.Nc3" in b["text"])
    tail = block["text"].partition("弃兵是因为")[2]
    setup = ("实战走了 " if game["gameNumber"] == 19 else "举例来说，假设黑方走 ") + link(0, "2...c6")
    demo = " ".join(link(i, san) for i, san in enumerate("3.cxd5 Qxd5 4.Nc3 Qa5 5.e4".split(), 1))
    lead = {
        16: "白方想用一个侧翼兵引走黑方的中心兵。如果黑方不吃呢？",
        18: "弃兵还藏着另一个打算。",
        19: "这是一次攻击，也是一步弃兵。",
    }[game["gameNumber"]]
    block["text"] = (
        lead + "白方的 c 兵正攻击 d5 兵。" + setup + "。如果白方吃掉 d5 兵，黑方用后吃回，会怎样？ "
        + demo + "。白马一出动就攻击黑后，白方因此抢到了先手。趁黑后退开，白方把 e 兵也推到中心，和 d 兵并肩站在一起。"
    )
    if tail:
        block["text"] += "说它是弃兵，是因为" + tail


def prepare(n, report=None):
    game = load_source(n)
    eco, intro, focus, lesson = NOTES[n]
    game["eco"] = eco
    game["intro"] = [{"type": "p", "text": coords(intro)}]
    for m in game["moves"]:
        for target, reply in EXAMPLES.get((n, m["ply"]), []):
            for block in m["blocks"]:
                if target in block["text"]:
                    block["text"] = block["text"].replace(target, f"【演示补着 {reply}】{target}", 1)
                    break
            else:
                raise ValueError((n, target))
    if n == 7:
        b = game["moves"][29]["blocks"][0]
        b["text"] = b["text"].replace("或者强制将杀：", "在15...Qxe4之后，白方也可直接威胁将杀：")
    if n == 22:
        b = game["moves"][-1]["blocks"][1]
        b["text"] = b["text"].replace("26.Qxd7之后再", "26.Qxd7，若黑方继续推兵【演示补着 26...c2】，则")
    if n == 25:
        b = game["moves"][76]["blocks"][0]
        b["text"] = b["text"].replace(
            "黑王被杀。",
            "，黑王虽能应将，仍躲不过将杀。**接着演示**　如果43...Kg8，白方走44.Qh7#。"
            "如果43...Qh6挡将，白方走44.Qxh6+ Kg8 45.Qg7#。",
        ).replace("Qh3+ ，", "Qh3+，")
    if n == 28:
        # Re-enter the Kc7 line after its parenthesis. The d6 knight is pinned,
        # so the only legal knight to c8 is the one on a7.
        b = game["moves"][73]["blocks"][0]
        b["text"] = b["text"].replace("白方则可以通过38. Re1", "白方则可以在37...Kc7之后走38.Re1")
        b = game["moves"][75]["blocks"][0]
        b["text"] = b["text"].replace("39...Nac8", "39...Nc8")
    if n == 31:
        # From a3 the knight attacks the e1 rook via c2.
        b = game["moves"][48]["blocks"][0]
        b["text"] = b["text"].replace("26...Ne2", "26...Nc2")
    if n in FINISHES:
        game["moves"][-1]["blocks"].append({"type": "p", "text": "**终局演练**　" + FINISHES[n]})
    add_shapes(n, game["moves"], focus)
    branch_links(game, report)
    if n in (16, 18, 19):
        queen_recapture_demo(game)
    game["moves"][focus - 1]["blocks"].append({"type": "principle", "text": lesson})
    return game


def positions(game):
    yield game["initialFen"]
    for move in game["moves"]:
        yield move["fen"]
    for branch in game["variations"].values():
        for step in branch["steps"]:
            yield step["fen"]


def evaluate(games):
    """Reuse previously computed depth-18 analysis, including shared openings."""
    todo = dict.fromkeys(fen for g in games for fen in positions(g))
    results = {}
    for path in sorted(OUT_DIR.glob("game??.json")):
        for fen, entry in json.loads(path.read_text())["engineEvals"].items():
            if fen in todo and (entry["depth"] >= 18 or entry.get("mateWinner")):
                results.setdefault(fen, entry)
    CACHE.mkdir(parents=True, exist_ok=True)
    missing = []
    for fen in todo:
        if fen in results:
            continue
        path = CACHE / hashlib.sha256(fen.encode()).hexdigest()
        if path.exists():
            results[fen] = json.loads(path.read_text())
        else:
            missing.append(fen)
    for i in range(0, len(missing), 48):
        batch = analyze_fen_batch(missing[i : i + 48], 18, 3)
        for fen, entry in batch.items():
            (CACHE / hashlib.sha256(fen.encode()).hexdigest()).write_text(json.dumps(entry))
        results.update(batch)
    return results


def save(game, evaluations):
    game["engineEvals"] = {fen: evaluations[fen] for fen in dict.fromkeys(positions(game))}
    gid = game["id"]
    payload = json.dumps(game, ensure_ascii=False, separators=(",", ":"))
    (OUT_DIR / f"{gid}.json").write_text(payload + "\n")
    header = (
        "// Generated by build_games_04_33.py\nwindow.CHESS_BOOK_GAMES = window.CHESS_BOOK_GAMES || {};\n"
    )
    (OUT_DIR / f"{gid}.js").write_text(header + f"window.CHESS_BOOK_GAMES.{gid} = {payload};\n")


def catalog(games):
    path = OUT_DIR / "catalog.js"
    source = path.read_text()
    chapters = []
    for name, lo, hi in zip(CHAPTERS, [1, 17, 24], [16, 23, 33]):
        entries = []
        for g in games[lo - 1 : hi]:
            title = g["title"].split(" · ", 1)[1]
            meta = g["event"] + " · " + g["opening"].split(" (")[0]
            entries.append(
                f'          {{ id: "{g["id"]}", num: {g["gameNumber"]}, title: "{title}", meta: "{meta}", ready: true }},'
            )
        chapters.append(
            f'      {{\n        title: "{name}（对局 {lo}–{hi}）",\n        games: [\n'
            + "\n".join(entries)
            + "\n        ],\n      },"
        )
    start = source.index("    chapters: [")
    end = source.index("\n    ],", start)
    source = source[:start] + "    chapters: [\n" + "\n".join(chapters) + source[end:]
    path.write_text(re.sub(r"readyCount: \d+", f"readyCount: {len(games)}", source, count=1))


if __name__ == "__main__":
    games = [prepare(n) for n in range(4, 34)]
    evaluations = evaluate(games)
    for game in games:
        save(game, evaluations)
    catalog([json.loads((OUT_DIR / f"game{n:02}.json").read_text()) for n in range(1, 4)] + games)
