#!/usr/bin/env python3
"""
Build structured interactive chess book data for Game 1 of
《国际象棋思考逻辑详解》(Logical Chess: Move by Move by Irving Chernev).

- Validates every mainline move and inline variation with python-chess.
- Runs local Stockfish (depth 18, MultiPV=3) on every mainline & variation FEN.
- Exports both JSON and JS bundle (works both via HTTP server and file://).
"""

import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import chess
import chess.engine

STOCKFISH_PATH = "/opt/homebrew/bin/stockfish"
OUT_DIR = Path("/Users/xhxu/Documents/chess/interactive-book/data")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def make_variation(base_fen: str, moves_san: list[str], label: str = ""):
    """Validate a variation starting from base_fen and return rich move steps."""
    board = chess.Board(base_fen)
    steps = []
    for san in moves_san:
        move = board.parse_san(san)
        move_num = board.fullmove_number
        is_white = board.turn == chess.WHITE
        uci = move.uci()
        clean_san = board.san(move)
        board.push(move)
        steps.append(
            {
                "san": clean_san,
                "uci": uci,
                "from": uci[:2],
                "to": uci[2:4],
                "fen": board.fen(),
                "turn": "white" if board.turn == chess.WHITE else "black",
                "moveNumber": move_num,
                "side": "white" if is_white else "black",
                "check": board.is_check(),
                "checkmate": board.is_checkmate(),
            }
        )
    return {
        "label": label,
        "baseFen": base_fen,
        "steps": steps,
    }


def build_game_structure():
    """Construct complete faithful Game 1 structure with validated FENs and variations."""
    mainline_san = [
        "e4", "e5",
        "Nf3", "Nc6",
        "Bc4", "Bc5",
        "c3", "Qe7",
        "O-O", "d6",
        "d4", "Bb6",
        "a4", "a6",
        "a5", "Ba7",
        "h3", "Nf6",
        "dxe5", "Nxe5",
        "Nxe5", "Qxe5",
        "Nd2", "Bxh3",
        "gxh3", "Qg3+",
        "Kh1", "Qxh3+",
        "Kg1", "Ng4",
        "Nf3", "Qg3+",
        "Kh1", "Bxf2",
    ]

    board = chess.Board()
    fens = [board.fen()]  # index 0 = initial position, index i = after ply i
    ply_meta = []

    for idx, san in enumerate(mainline_san, start=1):
        move = board.parse_san(san)
        move_num = board.fullmove_number
        side = "white" if board.turn == chess.WHITE else "black"
        clean_san = board.san(move)
        uci = move.uci()
        board.push(move)
        fens.append(board.fen())
        ply_meta.append(
            {
                "ply": idx,
                "moveNumber": move_num,
                "side": side,
                "san": clean_san,
                "uci": uci,
                "from": uci[:2],
                "to": uci[2:4],
                "fen": board.fen(),
                "prevFen": fens[idx - 1],
                "turn": "white" if board.turn == chess.WHITE else "black",
                "check": board.is_check(),
                "checkmate": board.is_checkmate(),
            }
        )

    # Helper to create variation anchored at ply `anchor_ply` (so base_fen = fens[anchor_ply])
    variations = {}

    def add_var(vid: str, anchor_ply: int, moves: list[str], label: str):
        v = make_variation(fens[anchor_ply], moves, label)
        v["id"] = vid
        v["anchorPly"] = anchor_ply
        variations[vid] = v
        return vid

    # Variations referenced directly in Chernev's Game 1 text:
    # After 1.e4 (ply 1)
    add_var("v_1_h6", 1, ["h6"], "1...h6（无意义的边兵着法）")
    add_var("v_1_a6", 1, ["a6"], "1...a6（无意义的边兵着法）")

    # After 2.Nf3 (ply 3) — 6 candidate ways for Black to defend e5
    add_var("v_2_f6", 3, ["f6"], "2...f6（占据马格、削弱斜线）")
    add_var("v_2_Qf6", 3, ["Qf6"], "2...Qf6（大子干小活、占f6格）")
    add_var("v_2_Qe7", 3, ["Qe7"], "2...Qe7（封闭f8象）")
    add_var("v_2_Bd6", 3, ["Bd6"], "2...Bd6（堵住d兵、活埋c8象）")
    add_var("v_2_d6", 3, ["d6"], "2...d6（尚可但限制f8象）")

    # After 3.Bc4 (ply 5) — candidate Bishop moves for Black
    add_var("v_3_Bb4", 5, ["Bb4"], "3...Bb4（未争夺中心、范围小）")
    add_var("v_3_Bd6", 5, ["Bd6"], "3...Bd6（封锁d兵）")
    add_var("v_3_Be7", 5, ["Be7"], "3...Be7（稳健但偏被动）")

    # After 4...Qe7 (ply 8) — why White cannot immediately play 5.d4
    add_var("v_5_d4_trap", 8, ["d4", "exd4", "cxd4", "Qxe4+"], "5.d4 exd4 6.cxd4 Qxe4+（黑方得兵带将）")

    # After 6.d4 (ply 11) — what if Black takes on d4
    add_var("v_6_exd4", 11, ["exd4", "cxd4", "Qxe4", "Re1"], "6...exd4 7.cxd4 Qxe4 8.Re1（白车牵制黑后）")

    # After 6...Bb6 (ply 12) — White's difficulties with 7.Qb3 or 7.Nbd2
    add_var("v_7_Qb3", 12, ["Qb3"], "7.Qb3（移除了后对d4兵的保护）")
    add_var("v_7_Nbd2", 12, ["Nbd2", "Bg4"], "7.Nbd2 Bg4（阻断后保护并遭遇牵制）")

    # After 7.a4 (ply 13) — demonstrating White's a5 trap if Black ignores it (e.g., 7...Nf6)
    add_var("v_7a4_Bxa5", 13, ["Nf6", "a5", "Bxa5", "d5", "Nd8", "Rxa5"], "若黑方不防：8.a5 Bxa5 9.d5 Nd8 10.Rxa5（白方得子）")
    add_var("v_7a4_Nxa5", 13, ["Nf6", "a5", "Nxa5", "Rxa5", "Bxa5", "Qa4+"], "若黑方8...Nxa5：9.Rxa5 Bxa5 10.Qa4+（一车换两轻子）")

    # After 8.a5 (ply 15) — if Black actually takes the bait directly on move 8
    add_var("v_8_Bxa5", 15, ["Bxa5", "d5", "Nd8", "Rxa5"], "8...Bxa5 9.d5 Nd8 10.Rxa5（上钩丢子）")
    add_var("v_8_Nxa5", 15, ["Nxa5", "Rxa5", "Bxa5", "Qa4+"], "8...Nxa5 9.Rxa5 Bxa5 10.Qa4+（白后将军抽象）")

    # After 10.dxe5 (ply 19) — comparison with pawn recapture 10...dxe5
    add_var("v_10_dxe5", 19, ["dxe5"], "10...dxe5（不如马吃e5活跃）")

    # After 12.Nd2 (ply 23) — White's hope that Black grabs e4
    add_var("v_12_Nxe4", 23, ["Nxe4", "Nxe4", "Qxe4", "Re1"], "12...Nxe4 13.Nxe4 Qxe4 14.Re1（牵制黑后）")

    # After 15...Ng4 (ply 30) — if White tries 16.Re1 to make flight square
    add_var("v_16_Re1", 30, ["Re1", "Bxf2#"], "16.Re1 Bxf2#（依然杀棋）")

    # After 17...Bxf2 (ply 34) — forced checkmate lines
    add_var("v_18_Rxf2", 34, ["Rxf2", "Nxf2#"], "18.Rxf2 Nxf2#（闷杀将死）")
    add_var("v_18_Rg1", 34, ["Rg1", "Qh3+", "Nh2", "Qxh2#"], "18.Rg1 Qh3+ 19.Nh2 Qxh2#（无法逃脱）")

    # Build rich commentary blocks for each ply (plus intro at ply 0).
    # Inline markup in text uses:
    #   {{var:VID:STEP_INDEX|DISPLAY_TEXT}}  -> clickable variation move pill
    #   {{ply:PLY_INDEX|DISPLAY_TEXT}}       -> clickable mainline move link
    #   {{sq:SQUARE|DISPLAY_TEXT}}           -> highlights a square on hover/click
    #
    # Each ply can also specify `shapes`: default tactical/positional arrows for Chessground
    # (format: {orig, dest?, brush: 'green'|'red'|'blue'|'yellow'})

    intro_blocks = [
        {"type": "p", "text": "开局策略的首要目标是快速地将子从后排走出来，积极地投入到对战中。"},
        {"type": "p", "text": "你不能只用一两个子组织进攻（更不用说试图去将杀对方），必须要尽可能出动所有的子，因为每个子都有工作要做。"},
        {"type": "p", "text": "好的开始方式是一次释放两个子，可以通过挺进一个中心兵来实现。"},
    ]

    move_annotations = {
        1: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "e4", "dest": "d5", "brush": "green"},
                {"orig": "e4", "dest": "f5", "brush": "green"},
                {"orig": "f1", "dest": "c4", "brush": "blue"},
                {"orig": "d1", "dest": "h5", "brush": "blue"},
            ],
            "blocks": [
                {"type": "p", "text": "这是一个极好的开局着法。白方在棋盘的中心锚定了一个兵，并为他的后和其中一个象开线。如果条件允许，他的下一步着法将是 2.d4。这两个兵会控制第五行的四个格子，{{sq:c5|c5}}、{{sq:d5|d5}}、{{sq:e5|e5}} 和 {{sq:f5|f5}}，并阻止黑方将价值更高的子放在这些重要的格子里。"},
                {"type": "p", "text": "黑方如何应对白方的第一步？他绝对不能浪费时间考虑没有意义的着法，例如 {{var:v_1_h6:0|1...h6}} 或 {{var:v_1_a6:0|1...a6}}。这些和其他漫无目的走法对出子没有任何作用，也不会干扰白方垄断中心的威胁。"},
                {"type": "p", "text": "对于好的格子，黑方要努力争取获得与白方均等的机会。黑方一定要争夺对中心的控制。"},
                {"type": "p", "text": "为什么所有这些压力都集中在中心？为什么中心如此重要？"},
                {"type": "p", "text": "处在中心的子享有最大的行动自由，并且具有最广泛的攻击范围。例如，位于中心的马向八个方向延伸，攻击八个格子。位于棋盘边上的马，它的攻击范围被限制在四个格子内，相当于只是半个马！"},
                {"type": "p", "text": "占据中心意味着控制最有价值的领地。尽可能缩小对方子的空间，制造防御难题，因为对方的子往往会彼此阻碍。"},
                {"type": "p", "text": "占领中心或从隔开一段距离的地方控制中心，设置一道屏障将对手的军队分开以阻止对方子力之间的协调配合。一支被分裂军队的抵抗通常不会很有效。"},
            ],
        },
        2: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "e5", "dest": "d4", "brush": "green"},
                {"orig": "e5", "dest": "f4", "brush": "green"},
                {"orig": "f8", "dest": "c5", "brush": "blue"},
            ],
            "blocks": [
                {"type": "p", "text": "非常好！黑方坚决要在中心获得平等的份额。他将兵牢牢地固定在中心，并且同样释放了自己的两个子。"},
            ],
        },
        3: {
            "nag": "!",
            "diagram": "图1-1",
            "shapes": [
                {"orig": "f3", "dest": "e5", "brush": "red"},
                {"orig": "f3", "dest": "d4", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "绝对是棋盘上最好的着法！"},
                {"type": "p", "text": "马带有威胁作用的出子，进攻黑兵。这样走赢得了时间，因为黑方不能随心所欲地出子。在做其他的任何事情之前，他必须先拯救这个兵，这减少了黑方的选择。"},
                {"type": "p", "text": "马向着中心出子，扩大了它的进攻范围。马对中心两个具有战略意义的格子 {{sq:e5|e5}} 和 {{sq:d4|d4}} 施加压力。"},
                {"type": "principle", "text": "先出马，再出象！"},
                {"type": "p", "text": "这一原则的一个理由是马比象的行进距离短，它需要更长的时间才能到达战斗区域。象可以一步从棋盘的一边扫到另一边（例如，f1 的象一步就能到达 a6）。马需要跳跃多步才能到达的地方，象往往可以一步到位。"},
                {"type": "p", "text": "先出马的另一个目的是我们非常确信开局中马应该在这样的位置，它们在这些格子里最有用。我们并不总是能够确定象的正确位置。我们希望象能控制较长的斜线，或者我们更喜欢用象去牵制对方的子力。所以，先出马，再出象！"},
                {"type": "p", "text": "此时，你会注意到黑方必须要首先保护 e 兵。有几种方式来保护这个兵。他必须对这些可以选择的方式进行评估，然后进行正确的选择：{{var:v_2_f6:0|2...f6}}、{{var:v_2_Qf6:0|2...Qf6}}、{{var:v_2_Qe7:0|2...Qe7}}、{{var:v_2_Bd6:0|2...Bd6}}、{{var:v_2_d6:0|2...d6}} 和 {{ply:4|2...Nc6}}。黑方正确的选择是哪个呢？他必须要分析无数种战术组合并试图想象接下来的十步或十五步的各种攻防吗？"},
                {"type": "p", "text": "让我赶紧向你保证，大师不会将宝贵的时间浪费在徒劳的猜测上。相反，他使用了一个强大的秘密武器——局面判断。剔除走向劣势的着法，对弈者无须花费太多的心思。明显违反原则的着法，可以一带而过。"},
                {"type": "p", "text": "他若选择正确的着法，需要进行如下思考（点击下方候选着法可在棋盘上直接试走并查看引擎评估）："},
                {
                    "type": "candidates",
                    "items": [
                        {"label": "2...f6", "varId": "v_2_f6", "step": 0, "verdict": "bad", "text": "“太糟糕了！我的 f 兵占据了一个应该为马保留的格子，它还挡住了后斜线的路径。而且当我本该出子时，我却移动了一个兵。”"},
                        {"label": "2...Qf6", "varId": "v_2_Qf6", "step": 0, "verdict": "bad", "text": "“坏着，应该让马在 f6 格，而不是后。用最强大的子去防御一个兵，我在浪费力量。”"},
                        {"label": "2...Qe7", "varId": "v_2_Qe7", "step": 0, "verdict": "dubious", "text": "“这样走封闭了 f8 的象，而我的后正在做一件其他轻子也能做的小事。”"},
                        {"label": "2...Bd6", "varId": "v_2_Bd6", "step": 0, "verdict": "bad", "text": "“我虽然出了一个子，但是 d 兵被堵住了，c8 象可能被活埋。”"},
                        {"label": "2...d6", "varId": "v_2_d6", "step": 0, "verdict": "ok", "text": "“不差，给了 c8 象一个出口。但是这样走限制了 f8 象的行动范围。问题依然是本在应该出子的时候，却移动了一个兵。”"},
                        {"label": "2...Nc6", "ply": 4, "verdict": "best", "text": "“找到了！这必须是最好的，我出动了一个子到最适合它的格子里，同时保护 e 兵。”"},
                    ],
                },
            ],
        },
        4: {
            "nag": "!",
            "diagram": None,
            "shapes": [
                {"orig": "c6", "dest": "e5", "brush": "green"},
                {"orig": "c6", "dest": "d4", "brush": "blue"},
            ],
            "blocks": [
                {"type": "p", "text": "无须进行烦琐的分析，黑方就选择了可能的最佳着法。他听从法国人的建议：“把子走出来！”他出动了一个子，并且保护 e 兵，没有任何时间损失。"},
                {"type": "p", "text": "我要提醒你，不要盲目地遵循某条原则。国际象棋如同生活一样，原则经常被抛到一边。不过，总的来说，遵循原则下棋效果确实令人惊奇。方向明确，尤其是在开局、中局和残局中！"},
            ],
        },
        5: {
            "nag": "",
            "diagram": "图1-2",
            "shapes": [
                {"orig": "c4", "dest": "f7", "brush": "red"},
                {"orig": "f7", "brush": "red"},
            ],
            "blocks": [
                {"type": "quote", "author": "塔拉什", "text": "最好的进攻子是王翼的象。"},
                {"type": "p", "text": "因此白方将这个子投入战斗，并为尽早易位清除道路。"},
                {"type": "p", "text": "象控制了中心的一条有价值的斜线并攻击黑方的 {{sq:f7|f7}} 兵。这个兵特别容易受到攻击，因为它只有一个保护棋子——王。即使在对局的早期，为了这个兵弃掉一个子也是很正常的，因为王吃子后就会暴露自己，遭到猛烈的攻击。"},
            ],
        },
        6: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "c5", "dest": "f2", "brush": "red"},
                {"orig": "c5", "dest": "d4", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "对黑棋来说，这是最适合它的格子吗？让我们来看看所有的选项："},
                {
                    "type": "candidates",
                    "items": [
                        {"label": "3...Bb4", "varId": "v_3_Bb4", "step": 0, "verdict": "bad", "text": "劣着，因为黑方的象没有参与对中心的争夺，而且在这里它的活动范围很小。"},
                        {"label": "3...Bd6", "varId": "v_3_Bd6", "step": 0, "verdict": "bad", "text": "坏着，一旦 d 兵被封锁，另一个象的问题就会出现。"},
                        {"label": "3...Be7", "varId": "v_3_Be7", "step": 0, "verdict": "ok", "text": "不算太坏，因为象辐射两条斜线，并且处于防御状态。在 e7，象仅向前迈出了一步，但是一旦离开底线，它就已经出子了。要记住的重要一点是，每个子都必须要出动。"},
                        {"label": "3...Bc5", "ply": 6, "verdict": "best", "text": "最强的出子走法！在这个极好的格子里，象控制一条重要的斜线，对中心施加压力并且攻击一个弱兵。"},
                    ],
                },
                {"type": "principle", "text": "尽快将每个子放在最有效的格子上。\n在开局中，每个子仅移动一次。"},
            ],
        },
        7: {
            "nag": "",
            "diagram": "图1-3",
            "shapes": [
                {"orig": "c3", "dest": "d4", "brush": "green"},
                {"orig": "d2", "dest": "d4", "brush": "blue"},
                {"orig": "d1", "dest": "b3", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "白方的首要目标是在中心建立两个兵，通过这一着可以支持 d 兵的挺进：5.d4 攻击象和兵，黑方必须 5...exd4 应对，白方 6.cxd4 吃回后，就有了两个兵控制中心。"},
                {"type": "p", "text": "他的第二个目标是把后带到 {{sq:b3|b3}}，增加对 {{sq:f7|f7}} 兵的压力。"},
                {"type": "p", "text": "这些是它的优点，但是 4.c3 也有缺点：在开局中，要移动子而不是兵。挺进 c3，兵占据了原该为 b1 马保留的格子。"},
            ],
        },
        8: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "e7", "dest": "e5", "brush": "green"},
                {"orig": "e7", "dest": "e4", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "非常好！黑方出子而且阻挡了威胁。如果白方执意走 {{var:v_5_d4_trap:0|5.d4}}，那么 {{var:v_5_d4_trap:1|5...exd4}} {{var:v_5_d4_trap:2|6.cxd4}} {{var:v_5_d4_trap:3|Qxe4+}} 黑方会多获得一个兵。带有将军的吃子让白方没有时间找回他的兵。当其他都是平衡的，多出来的一个兵足够让他获胜。"},
            ],
        },
        9: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "g1", "brush": "green"},
                {"orig": "f1", "dest": "e1", "brush": "blue"},
            ],
            "blocks": [
                {"type": "p", "text": "白方延缓挺进 d 兵，把王移动到更安全的地方。"},
                {"type": "principle", "text": "尽早易位，最好是向王翼进行的短易位。"},
            ],
        },
        10: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "d6", "dest": "e5", "brush": "green"},
                {"orig": "c8", "dest": "g4", "brush": "blue"},
            ],
            "blocks": [
                {"type": "p", "text": "加强中心并且支撑 e 兵和象。现在 {{sq:c8|c8}} 象可以准备进入战斗了。"},
            ],
        },
        11: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "d4", "dest": "c5", "brush": "red"},
                {"orig": "d4", "dest": "e5", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "希望黑方交换兵。白方在中心列队，c3 格留给马。如果 {{var:v_6_exd4:0|6...exd4}} {{var:v_6_exd4:1|7.cxd4}} {{var:v_6_exd4:2|Qxe4}} {{var:v_6_exd4:3|8.Re1}}，白方用车牵制后。"},
            ],
        },
        12: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "b6", "dest": "d4", "brush": "red"},
                {"orig": "c6", "dest": "d4", "brush": "red"},
                {"orig": "e5", "dest": "d4", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "但是，黑方不需要吃子！现在 e 兵是安全的，象简单撤退，对白方的中心施压直到形成新的局面。"},
                {"type": "p", "text": "尽管看起来气势汹汹，但是白方的中心兵却摇摇欲坠。{{sq:d4|d 兵}}被三个棋子攻击，白方在完成出子的同时必须保持对 d 兵的三重防守。{{var:v_7_Qb3:0|7.Qb3}}（之前的计划）如果这样走，那么后对兵的保护被移除；{{var:v_7_Nbd2:0|7.Nbd2}} 保护被切断。与此同时，白方面临着 {{var:v_7_Nbd2:1|7...Bg4}} 牵制的威胁，从而使马作为兵的支持者变得无用。"},
                {"type": "p", "text": "在进行明确行动之前，白方设置了一个小陷阱："},
            ],
        },
        13: {
            "nag": "?!",
            "diagram": "图1-4",
            "shapes": [
                {"orig": "a4", "dest": "a5", "brush": "yellow"},
                {"orig": "a5", "dest": "b6", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "欺骗性的一着，但是不合逻辑。白方威胁 8.a5 攻击象。如果黑方不防（例如走 {{var:v_7a4_Bxa5:0|7...Nf6}} {{var:v_7a4_Bxa5:1|8.a5}}）：若 {{var:v_7a4_Bxa5:2|8...Bxa5}}，{{var:v_7a4_Bxa5:3|9.d5}} 袭击保护象的马，{{var:v_7a4_Bxa5:4|9...Nd8}}，{{var:v_7a4_Bxa5:5|10.Rxa5}}，白方得子。黑方若在 8.a5 之后走 {{var:v_7a4_Nxa5:2|8...Nxa5}}，{{var:v_7a4_Nxa5:3|9.Rxa5}} {{var:v_7a4_Nxa5:4|Bxa5}} {{var:v_7a4_Nxa5:5|10.Qa4+}}，白方以一个车换得黑方两个轻子。"},
                {"type": "p", "text": "但是，白方的出子如此落后，还有什么权力玩战术组合呢？这样的进攻为时过早，应该不会成功。"},
                {"type": "principle", "text": "战术组合之前先完成你的所有出子！"},
            ],
        },
        14: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "b6", "dest": "a7", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "黑方为象的撤退做准备。这并不违反开局中非必要不走兵的原则。出子不是无目的的行动，首先必须要应对威胁。如果需要更多的理由，那就考虑到黑方的时间损失被白方徒劳的 7.a4 所补偿。"},
            ],
        },
        15: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "a5", "dest": "b6", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "存在一个极小的机会，黑方将贪吃这个兵（若 {{var:v_8_Bxa5:0|8...Bxa5}} {{var:v_8_Bxa5:1|9.d5}} {{var:v_8_Bxa5:2|Nd8}} {{var:v_8_Bxa5:3|10.Rxa5}}，或 {{var:v_8_Nxa5:0|8...Nxa5}} {{var:v_8_Nxa5:1|9.Rxa5}} {{var:v_8_Nxa5:2|Bxa5}} {{var:v_8_Nxa5:3|10.Qa4+}}）。"},
            ],
        },
        16: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "a7", "dest": "f2", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "但是黑方并没有上钩！象稳稳退到 {{sq:a7|a7}}，继续暗中瞄准白王翼的 {{sq:f2|f2}} 软肋。"},
            ],
        },
        17: {
            "nag": "?",
            "diagram": "图1-5",
            "shapes": [
                {"orig": "h3", "brush": "red"},
                {"orig": "g3", "brush": "red"},
                {"orig": "c8", "dest": "h3", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "低水平棋手本能地走出这一步，因为害怕被牵制。"},
                {"type": "p", "text": "不走 h3，形成牵制，会造成临时不便，而走这一步会让防御王的兵形松散，结构被永久地削弱。两者相比，不走会更好。易位之后走 g3 或 h3 能造成无法弥补的弱点。兵一旦前进就无法后退，局面一旦改变就无法恢复。挺进的兵会成为对方攻击的直接目标，而之前它所保护的格子（这里是 {{sq:g3|g3}} 格）会成为敌军的登陆场。"},
                {"type": "quote", "author": "塔拉什", "text": "除非有必要或为了获得优势，否则你永远不应该移动易位的王前兵，因为每一步兵的移动都会使局面松动。"},
                {"type": "quote", "author": "阿廖欣", "text": "让易位后的王前的三个兵尽可能长时间地留在原来的格子上。"},
                {"type": "p", "text": "黑方现在可以通过移除 {{sq:h3|h3}} 兵来打破白方的王翼，通过弃子撕开 g 线，暴露白王，使其遭到攻击，这个计划需要黑方有更多的子进入攻击任务中才能实施。"},
            ],
        },
        18: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "f6", "dest": "e4", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "马通过攻击 {{sq:e4|e 兵}}进入战斗。此举非常出色，符合一个有用的一般原则："},
                {"type": "principle", "text": "尽可能带有威胁地出子！"},
                {"type": "p", "text": "请记住，为了应对威胁，对手必须放弃他正在做的其他事情。"},
            ],
        },
        19: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "d4", "dest": "e5", "brush": "yellow"},
                {"orig": "a7", "dest": "g1", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "白方交换并为他的子打开线路。不幸的是，在这些情况下根据原则，对黑方有利："},
                {"type": "principle", "text": "开线对出子领先的一方更有利。"},
            ],
        },
        20: {
            "nag": "",
            "diagram": "图1-6",
            "shapes": [
                {"orig": "e5", "dest": "c4", "brush": "red"},
                {"orig": "f6", "dest": "e4", "brush": "red"},
                {"orig": "a7", "dest": "g1", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "比用兵吃（{{var:v_10_dxe5:0|10...dxe5}}）强太多了。马处在 {{sq:e5|e5}}，向各个方向辐射力量（这是处在 e5 格的兵无法做到的）。"},
                {"type": "p", "text": "白方 d 兵消失，对隐藏在 {{sq:a7|a7}} 的黑象有利，它的行动范围扩大，现在可以控制大斜线，直接作用到 {{sq:f2|f2}} 兵上，白王就处在 f2 兵的后面！"},
                {"type": "p", "text": "白方现在该怎么办呢？他没有采取任何措施来缓解他的 e 兵的困境——仍然受到黑方马的攻击，而白方的象也正在被另一个马威胁。"},
            ],
        },
        21: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "f3", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "这看起来是合理的，因为白方消除了黑方一个强大的子，但在进行交换时，白方的 f3 马（对于易位局面最好的防御者）也从棋盘上消失了。"},
                {"type": "quote", "author": "斯坦尼茨", "text": "王翼上的三个不动的兵与一个轻子一起形成了一个强大的堡垒，可以抵御对这一翼的攻击。"},
                {"type": "quote", "author": "塔拉什", "text": "白方 f3 的马（对于黑方是 f6）是王翼易位局面中的最佳防御者。"},
            ],
        },
        22: {
            "nag": "",
            "diagram": "图1-7",
            "shapes": [
                {"orig": "e5", "dest": "e4", "brush": "red"},
                {"orig": "a7", "dest": "g1", "brush": "red"},
                {"orig": "c8", "dest": "h3", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "观察到白方的马已经完全从棋盘上消失了，但黑方的马已经被他的另一个子取代了。"},
                {"type": "p", "text": "这个新的子——后，华丽地站在了 {{sq:e5|e5}} 格上。它控制中心，压制倒霉的 e 兵，并准备在棋盘的任何部分快速行动。"},
                {"type": "p", "text": "白方如何解决来势汹汹的后造成的局面和对 e 兵攻击所带来的问题？白方很想通过 12.f4 赶走后，但不幸的是，此举是违反行棋规则的（{{sq:f2|f2}} 兵被 a7 黑象绝对牵制！）。他能拯救这个兵吗？"},
            ],
        },
        23: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "a7", "dest": "g1", "brush": "red"},
                {"orig": "c8", "dest": "h3", "brush": "red"},
                {"orig": "e5", "dest": "g3", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "迫切希望黑方 {{var:v_12_Nxe4:0|12...Nxe4}} 吃掉兵，接下来 {{var:v_12_Nxe4:1|13.Nxe4}} {{var:v_12_Nxe4:2|Qxe4}}，{{var:v_12_Nxe4:3|14.Re1}}，白方就可以牵制后。"},
                {"type": "p", "text": "但是黑方对夺兵并不感兴趣。局面优势足以证明寻找能够最终推动胜利的战术组合是合理的。黑方的象在它所在的斜线上给白方施加了极大的压力（甚至一个象还没有出动！）。它们各自都在攻击一个保护王的兵。黑方的后准备向王翼运动，如果需要更多帮助，马可以跳进去。黑方控制中心，卡帕布兰卡说，这是成功攻击王的必要条件。简而言之，黑方获得可以制胜的战术组合，作为他有条不紊的局面性弈法的奖励。"},
                {"type": "p", "text": "问题是：有没有一个引爆点可以让这种被压抑的力量爆发出来呢？"},
            ],
        },
        24: {
            "nag": "!",
            "diagram": None,
            "shapes": [
                {"orig": "c8", "dest": "h3", "brush": "red"},
                {"orig": "e5", "dest": "g3", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "的确有的！h 兵，为了阻止被牵制而走到 {{sq:h3|h3}} 的兵！"},
                {"type": "p", "text": "黑方吃掉了削弱白方局面并使王暴露的兵，作为对白方的惩罚。"},
            ],
        },
        25: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "e5", "dest": "g3", "brush": "red"},
                {"orig": "a7", "dest": "g1", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "白方必须吃掉象，否则兵就白白地被吃掉了。"},
            ],
        },
        26: {
            "nag": "!",
            "diagram": None,
            "shapes": [
                {"orig": "g3", "dest": "g1", "brush": "red"},
                {"orig": "a7", "dest": "g1", "brush": "red"},
                {"orig": "g3", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "一个崩塌的入口！注意黑方如何利用 {{ply:17|9.h3}} 的两个主要缺陷的：吃掉了 {{sq:h3|h3}} 的兵；把 {{sq:g3|g3}} 格作为侵入点，g3 正是由于 h2 兵挺进到 h3 削弱局面造成的。"},
            ],
        },
        27: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "a7", "dest": "f2", "brush": "red"},
                {"orig": "g3", "dest": "h3", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "白方不可能吃掉黑后，因为 {{sq:f2|f2}} 兵被牵制。"},
            ],
        },
        28: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "h3", "dest": "h1", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "黑方破坏另一个防御的兵，更加暴露白王。"},
            ],
        },
        29: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "f6", "dest": "g4", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "白方仅有的一步棋。黑方弃象，换得了白方的两个兵和进攻的机会。"},
            ],
        },
        30: {
            "nag": "",
            "diagram": "图1-8",
            "shapes": [
                {"orig": "h3", "dest": "h2", "brush": "red"},
                {"orig": "g4", "dest": "h2", "brush": "red"},
                {"orig": "g4", "dest": "f2", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "这一步威胁将杀。白方必须针对 {{sq:h2|h2}} 的威胁进行保护或者给他的王一个逃跑格。如果他试图通过走车给王制造空间，{{var:v_16_Re1:0|16.Re1}} {{var:v_16_Re1:1|Bxf2#}} 依然还是将杀。"},
            ],
        },
        31: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "g4", "dest": "f2", "brush": "red"},
                {"orig": "a7", "dest": "f2", "brush": "red"},
                {"orig": "h3", "dest": "g3", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "保护 {{sq:h2|h2}}，阻止被后将杀。"},
                {"type": "p", "text": "黑方如何总结这一场进攻？他是这样推理的：我吃掉了王旁边的两个兵。如果我能移除掉第三个兵，将剥夺王的最后一丝保护，他将束手无策。最后的防御棋子，{{sq:f2|f 兵}}被我的马和象攻击，这个兵被白王和白车保护。我要么击退一名守军，要么加入第三个攻击棋子。也许我可以兼而有之！"},
            ],
        },
        32: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "g3", "dest": "g1", "brush": "red"},
                {"orig": "g3", "dest": "f2", "brush": "red"},
                {"orig": "a7", "dest": "g1", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "再次利用 {{sq:f2|f 兵}}被牵制的情况，黑方用第三个子——后来攻击它。"},
            ],
        },
        33: {
            "nag": "",
            "diagram": "图1-9",
            "shapes": [
                {"orig": "a7", "dest": "f2", "brush": "red"},
                {"orig": "g4", "dest": "f2", "brush": "red"},
                {"orig": "g3", "dest": "f2", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "王必须移动到角落，舍弃兵。现在只有车在保护它，抵抗后、马和象的三重攻击。兵必须丢掉，对局也随之结束。"},
            ],
        },
        34: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "f2", "dest": "g1", "brush": "red"},
                {"orig": "g4", "dest": "f2", "brush": "yellow"},
                {"orig": "g3", "dest": "h2", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "覆盖王的逃生格 {{sq:g1|g1}}，并阻止他应将时返回。白方认负（0-1）。"},
                {"type": "p", "text": "黑方的威胁是：{{var:v_18_Rxf2:0|18.Rxf2}} {{var:v_18_Rxf2:1|Nxf2#}}（或者 {{var:v_18_Rg1:0|18.Rg1}} {{var:v_18_Rg1:1|Qh3+}} {{var:v_18_Rg1:2|19.Nh2}} {{var:v_18_Rg1:3|Qxh2#}}），无法逃脱，被将杀。"},
            ],
        },
    }

    moves = []
    for meta in ply_meta:
        ann = move_annotations[meta["ply"]]
        moves.append({**meta, **ann})

    return {
        "id": "game01",
        "bookTitle": "国际象棋思考逻辑详解",
        "bookAuthor": "欧文·切尔涅夫 (Irving Chernev)",
        "chapter": "第一章 · 王翼进攻",
        "gameNumber": 1,
        "title": "对局 1 · 冯·谢夫 － 泰克曼",
        "white": "冯·谢夫 (Von Scheve)",
        "black": "泰克曼 (Teichmann)",
        "event": "柏林 1907",
        "opening": "瑞高钢琴变例 (Giuoco Piano)",
        "eco": "C50",
        "result": "0-1",
        "initialFen": fens[0],
        "intro": intro_blocks,
        "moves": moves,
        "variations": variations,
    }


def analyze_fen_batch(fens: list[str], depth: int = 18, multipv: int = 3) -> dict:
    """Analyze a deduplicated list of FENs with local Stockfish using worker threads."""
    unique_fens = list(dict.fromkeys(fens))
    print(f"Analyzing {len(unique_fens)} unique positions with Stockfish (depth={depth}, multipv={multipv})...")

    def worker(fen_chunk: list[str]) -> dict:
        out = {}
        engine = chess.engine.SimpleEngine.popen_uci(STOCKFISH_PATH)
        engine.configure({"Threads": 1, "Hash": 64})
        try:
            for fen in fen_chunk:
                board = chess.Board(fen)
                if board.is_game_over():
                    if board.is_checkmate():
                        # Side to move is checkmated
                        mate_val = -0 if board.turn == chess.WHITE else 0
                        score_white = -10000 if board.turn == chess.WHITE else 10000
                        out[fen] = {
                            "depth": 0,
                            "scoreCp": score_white,
                            "mate": 0,
                            "mateWinner": "black" if board.turn == chess.WHITE else "white",
                            "lines": [],
                        }
                    else:
                        out[fen] = {"depth": 0, "scoreCp": 0, "mate": None, "lines": []}
                    continue

                infos = engine.analyse(board, chess.engine.Limit(depth=depth), multipv=multipv)
                if not isinstance(infos, list):
                    infos = [infos]

                lines = []
                for info in infos:
                    pv = info.get("pv", [])
                    if not pv:
                        continue
                    score_obj = info["score"].white()
                    mate = score_obj.mate()
                    cp = score_obj.score(mate_score=10000)

                    # Convert PV to SAN + UCI (up to 8 plies)
                    tmp = board.copy()
                    pv_moves = []
                    for mv in pv[:8]:
                        if mv not in tmp.legal_moves:
                            break
                        pv_moves.append(
                            {
                                "san": tmp.san(mv),
                                "uci": mv.uci(),
                                "moveNumber": tmp.fullmove_number,
                                "side": "white" if tmp.turn == chess.WHITE else "black",
                            }
                        )
                        tmp.push(mv)

                    lines.append(
                        {
                            "multipv": info.get("multipv", len(lines) + 1),
                            "depth": info.get("depth", depth),
                            "scoreCp": cp,
                            "mate": mate,
                            "pv": pv_moves,
                        }
                    )

                top = lines[0] if lines else {"depth": depth, "scoreCp": 0, "mate": None}
                out[fen] = {
                    "depth": top["depth"],
                    "scoreCp": top["scoreCp"],
                    "mate": top["mate"],
                    "lines": lines,
                }
        finally:
            engine.quit()
        return out

    # Split into 4 chunks across threads for fast execution
    n_workers = min(4, max(1, os.cpu_count() or 2))
    chunks = [unique_fens[i::n_workers] for i in range(n_workers) if unique_fens[i::n_workers]]

    results = {}
    with ThreadPoolExecutor(max_workers=len(chunks)) as pool:
        futs = [pool.submit(worker, ch) for ch in chunks]
        for fut in as_completed(futs):
            results.update(fut.result())

    print(f"Completed Stockfish analysis for {len(results)} positions.")
    return results


def main():
    game = build_game_structure()

    # Gather all FENs to pre-analyze
    all_fens = [game["initialFen"]]
    for mv in game["moves"]:
        all_fens.append(mv["fen"])
    for var in game["variations"].values():
        all_fens.append(var["baseFen"])
        for st in var["steps"]:
            all_fens.append(st["fen"])

    evals = analyze_fen_batch(all_fens, depth=18, multipv=3)
    game["engineEvals"] = evals

    # Quick summary printout of mainline evals
    print("\nMainline evaluation summary:")
    for mv in game["moves"]:
        ev = evals[mv["fen"]]
        s = f"M{ev['mate']}" if ev.get("mate") is not None else f"{ev['scoreCp']/100:+.2f}"
        prefix = f"{mv['moveNumber']}." if mv["side"] == "white" else f"{mv['moveNumber']}..."
        print(f"  {prefix:5s} {mv['san']:7s} -> {s}")

    json_path = OUT_DIR / "game01.json"
    js_path = OUT_DIR / "game01.js"

    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(game, f, ensure_ascii=False, indent=2)

    with open(js_path, "w", encoding="utf-8") as f:
        f.write("// Auto-generated by build_game01.py — 《国际象棋思考逻辑详解》对局 1\n")
        f.write("window.CHESS_BOOK_GAMES = window.CHESS_BOOK_GAMES || {};\n")
        f.write("window.CHESS_BOOK_GAMES.game01 = ")
        json.dump(game, f, ensure_ascii=False)
        f.write(";\n")

    print(f"\nWrote {json_path} and {js_path}")


if __name__ == "__main__":
    main()
