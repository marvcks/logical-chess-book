#!/usr/bin/env python3
"""
Build structured interactive chess book data for Games 02 and 03 of
《国际象棋思考逻辑详解》(Logical Chess: Move by Move by Irving Chernev).

- Validates every mainline move and inline variation strictly with python-chess.
- Runs local Stockfish 19 (depth 18, MultiPV=3) on every unique FEN.
- Outputs data/game02.js, data/game02.json, data/game03.js, data/game03.json.
"""

import json
import os
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import chess
import chess.engine

STOCKFISH_PATH = "/opt/homebrew/bin/stockfish"
OUT_DIR = Path(__file__).resolve().parent / "data"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def make_variation(base_fen: str, moves_san: list[str], label: str = ""):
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


def build_ply_meta(mainline_san: list[str]):
    board = chess.Board()
    fens = [board.fen()]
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
    return fens, ply_meta


def build_game02():
    mainline_san = [
        "e4", "e5",
        "Nf3", "Nc6",
        "Bc4", "Bc5",
        "c3", "Bb6",
        "d4", "Qe7",
        "O-O", "Nf6",
        "d5", "Nb8",
        "Bd3", "d6",
        "h3", "h6",
        "Qe2", "g5",
        "Nh2", "g4",
        "hxg4", "Rg8",
        "Bxh6", "Nxg4",
        "Be3", "Nxh2",
        "Kxh2", "Qh4+",
        "Kg1", "Qh3",
    ]
    fens, ply_meta = build_ply_meta(mainline_san)
    variations = {}

    def add_var(vid: str, anchor_ply: int, moves: list[str], label: str):
        v = make_variation(fens[anchor_ply], moves, label)
        v["id"] = vid
        v["anchorPly"] = anchor_ply
        variations[vid] = v
        return vid

    # Variations referenced in Game 02
    add_var("v_1_d4", 0, ["d4"], "1.d4（另一个一步释放两子的开局）")
    add_var("v_2_Nc3", 2, ["Nc3"], "2.Nc3（缺乏直接威胁的出子）")
    add_var("v_2_Bc4", 2, ["Bc4"], "2.Bc4（缺乏直接威胁的出子）")
    add_var("v_2_d6", 3, ["d6"], "2...d6（菲利道尔防御）")
    add_var("v_2_Nf6", 3, ["Nf6"], "2...Nf6（俄罗斯防御反击）")
    add_var("v_3_Nf6", 5, ["Nf6"], "3...Nf6（双马防御）")
    add_var("v_5_exd4_trap", 10, ["a3", "exd4", "cxd4", "Qxe4+"], "若白方不防：6...exd4 7.cxd4 Qxe4+（黑方得兵带将）")
    add_var("v_6_exd4_pin", 11, ["exd4", "cxd4", "Qxe4", "Re1"], "6...exd4 7.cxd4 Qxe4 8.Re1（白车牵制得后）")
    add_var("v_7_Na5", 13, ["Na5", "Bd3"], "7...Na5 8.Bd3（白方威胁 9.b4 捉马）")
    add_var("v_8_Nbd2", 14, ["Nbd2"], "8.Nbd2（护兵同时出新子）")
    add_var("v_8_Qe2", 14, ["Qe2"], "8.Qe2（护兵同时出后）")
    add_var("v_9_Bg4", 16, ["a4", "Bg4"], "黑方潜在牵制：...Bg4")
    add_var("v_12_gxh3", 22, ["a4", "gxh3"], "黑方威胁：12...gxh3 撕开王翼")
    add_var("v_12_g3", 22, ["a4", "g3"], "黑方威胁：12...g3 挤压白王")
    add_var("v_13_Be3", 24, ["Be3"], "13.Be3（出子并对抗 b6 强象）")
    add_var("v_14_Nxg4", 26, ["Nxg4", "Bxg4", "Qc2", "Bf3", "g3", "Qh4"], "14.Nxg4 Bxg4 15.Qc2 Bf3 16.g3 Qh4（利用牵制杀向 h1）")
    add_var("v_14_Nxg4_threat", 26, ["Nxg4", "Bxg4", "Qc2", "Bf3", "a3", "Rxg2+", "Kh1", "Qh4#"], "演示补着 16.a3 16...Rxg2+ 17.Kh1 Qh4#")
    add_var("v_15_Bxb6_mate", 28, ["Bxb6", "axb6", "Kxh2", "Qh4+", "Kg1", "Rxg2+", "Kxg2", "Bh3+", "Kg1", "Qg5+", "Kh2", "Qg2#"], "15.Bxb6 axb6 16.Kxh2 Qh4+ 17.Kg1 Rxg2+ 18.Kxg2 Bh3+ 19.Kg1 Qg5+ 20.Kh2 Qg2#")
    add_var("v_15_Bxb6_disc", 28, ["Bxb6", "axb6", "Kxh2", "Qh4+", "Kg1", "Rxg2+", "Kxg2", "Bh3+", "Kh2", "Bxf1+", "Kg1", "Bxe2"], "15.Bxb6 ... 19.Kh2 Bxf1+ 20.Kg1 Bxe2（闪将毁灭性得子）")
    add_var("v_17_g3_mate", 32, ["g3", "Rh8", "f3", "Bxe3+", "Qxe3", "Qxg3+"], "17.g3 Rh8 18.f3 Bxe3+ 19.Qxe3 Qxg3+（白王无解，紧接杀棋）")
    add_var("v_17_g3_rf2", 32, ["g3", "Rh8", "f3", "Bxe3+", "Rf2", "Qh1#"], "17.g3 Rh8 18.f3 Bxe3+ 19.Rf2 Qh1#（底线杀棋）")
    add_var("v_17_f3_mate", 32, ["f3", "Bxe3+", "Rf2", "Qxg2#"], "17.f3 Bxe3+ 18.Rf2 Qxg2#（将杀）")

    intro_blocks = [
        {"type": "p", "text": "这是一盘教科书级的王翼进攻名局。白方在开局中接连违反出子原则，又因害怕被牵制而贸然走出 9.h3，结果反被黑方用一连串充满逻辑的刺刀挺兵与开放线打击彻底摧毁。"},
    ]

    move_annotations = {
        1: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "e4", "dest": "d5", "brush": "green"},
                {"orig": "e4", "dest": "f5", "brush": "green"},
                {"orig": "f1", "dest": "c4", "brush": "blue"},
            ],
            "blocks": [
                {"type": "p", "text": "棋盘上最好的着法之一！一个兵占据中心，两个子被释放出来准备参与对战。"},
                {"type": "quote", "author": "菲利道尔", "text": "开局第一步没有比将 e 兵推进两格更好的着法了。"},
                {"type": "p", "text": "这个建议在今天仍然很好。白方第一步只有一个其他的着法，{{var:v_1_d4:0|1.d4}}，可以同时释放两个子。"},
            ],
        },
        2: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "e5", "dest": "d4", "brush": "green"}],
            "blocks": [
                {"type": "quote", "author": "卡帕布兰卡", "text": "这可能是最好的应着了。"},
                {"type": "p", "text": "黑方平衡了中心的压力并释放他的后和象。"},
            ],
        },
        3: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "f3", "dest": "e5", "brush": "red"},
                {"orig": "f3", "dest": "d4", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "这优于 {{var:v_2_Nc3:0|2.Nc3}} 或 {{var:v_2_Bc4:0|2.Bc4}} 这些缺乏活力的出子方式。g1 马具有攻击作用的出子，减少了黑方应着选择的可能性。"},
                {"type": "p", "text": "黑方必须通过 {{ply:4|2...Nc6}} 或 {{var:v_2_d6:0|2...d6}} 或 {{var:v_2_Nf6:0|2...Nf6}} 的反击来防御他的兵。无论答案是什么，他都不能拖拖拉拉、浪费时间，必须采取行动直面白方的威胁。"},
            ],
        },
        4: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "c6", "dest": "e5", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "合乎逻辑的着法。在不浪费时间的情况下，兵得到了保护，b8 马一步就走到了开局中最好的位置。"},
            ],
        },
        5: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "c4", "dest": "f7", "brush": "red"},
                {"orig": "f7", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "很好，象抢占了一条重要的斜线，瞄准了黑方最薄弱的点——{{sq:f7|f7}}。"},
                {"type": "p", "text": "象的最大作用是控制重要斜线或牵制对方的子，使其不能发挥作用。"},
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
                {"type": "p", "text": "{{var:v_3_Nf6:0|3...Nf6}} 也是一个不错的选择。这两种走法都符合大师们提倡和使用的格言："},
                {"type": "principle", "text": "· 快出子！\n· 每个子在开局只移动一次。\n· 出子以控制中心。\n· 只移动那些能够促进出子的兵。\n· 移动子，而不是兵！"},
            ],
        },
        7: {
            "nag": "",
            "diagram": "图2-1",
            "shapes": [
                {"orig": "c3", "dest": "d4", "brush": "green"},
                {"orig": "d2", "dest": "d4", "brush": "blue"},
            ],
            "blocks": [
                {"type": "p", "text": "白方的意图很明确：支持中心兵挺进。他的下一步要走 5.d4 进攻兵和象。为了保护 e 兵，黑方被迫只能走 5...exd4，白方 6.cxd4 吃回兵，在中心形成强大的兵形结构。"},
                {"type": "p", "text": "如果可以实施，白方的想法是有意义的。如果计划失败，{{sq:c3|c3}} 兵就占据了对于 b1 马最有用的格子。"},
            ],
        },
        8: {
            "nag": "!",
            "diagram": None,
            "shapes": [{"orig": "b6", "dest": "f2", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "国际象棋不是机械的、呆板的对弈游戏。通常情况，在开局阶段一个子被移动两次是一种浪费时间的行为，但是在继续出子之前要先规避威胁。"},
                {"type": "p", "text": "黑方撤退象是为了先发制人，应对白方下一步 5.d4 进攻兵和象的计划。"},
            ],
        },
        9: {
            "nag": "",
            "diagram": "图2-2",
            "shapes": [{"orig": "d4", "dest": "e5", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "希望诱导黑方接受换兵。注意，黑方 {{sq:e5|e 兵}}正在被攻击，此时被攻击的棋子没有黑象。"},
            ],
        },
        10: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "e7", "dest": "e5", "brush": "green"},
                {"orig": "e7", "dest": "e4", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "黑方没有交换兵（如果此时白兵同时攻击黑兵和黑象，黑方就只能接受交换）。黑方带入了另一个子来防御 e 兵。后仅前进了一格，但即使这样，也值得赞赏：离开底线的行动被视为出子。"},
                {"type": "p", "text": "除了出动一个子和防御兵，黑方这一步还威胁 {{var:v_5_exd4_trap:1|6...exd4}} {{var:v_5_exd4_trap:2|7.cxd4}} {{var:v_5_exd4_trap:3|Qxe4+}}，得兵。"},
            ],
        },
        11: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "f1", "dest": "e1", "brush": "blue"}],
            "blocks": [
                {"type": "p", "text": "除了从易位（保护王和调动车）中获得的好处外，白方的走法间接地保护了 e 兵。如果黑方尝试 {{var:v_6_exd4_pin:0|6...exd4}} {{var:v_6_exd4_pin:1|7.cxd4}} {{var:v_6_exd4_pin:2|Qxe4}}，则 {{var:v_6_exd4_pin:3|8.Re1}} 牵制，得后。"},
            ],
        },
        12: {
            "nag": "!",
            "diagram": "图2-3",
            "shapes": [{"orig": "f6", "dest": "e4", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "马出子并威胁白方 {{sq:e4|e4 兵}}。"},
            ],
        },
        13: {
            "nag": "?!",
            "diagram": None,
            "shapes": [
                {"orig": "d5", "dest": "c6", "brush": "yellow"},
                {"orig": "b6", "dest": "g1", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "诱人的走法，因为它将 c6 马从最强的位置上驱赶走。这着棋是很自然的，但是存在一些不利的方面："},
                {"type": "p", "text": "d 兵堵住了白方自己的 {{sq:c4|c4}} 格象，极大地限制了它的行动范围；黑方 {{sq:b6|b6}} 格象的行动范围扩大了，它的威胁现在直接指向白王；当后翼的子急须出动的时候，白方却走了一步兵。"},
                {"type": "principle", "text": "在开局中，只为了帮助出子才移动兵。"},
            ],
        },
        14: {
            "nag": "",
            "diagram": "图2-4",
            "shapes": [{"orig": "c6", "dest": "b8", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "撤退比让马走到棋盘边上更安全。若 {{var:v_7_Na5:0|7...Na5}} {{var:v_7_Na5:1|8.Bd3}}，白方威胁 9.b4 捉马。"},
            ],
        },
        15: {
            "nag": "?!",
            "diagram": None,
            "shapes": [{"orig": "d3", "dest": "e4", "brush": "yellow"}],
            "blocks": [
                {"type": "p", "text": "保护 e 兵，但是出动另一个子更符合开局策略。{{var:v_8_Nbd2:0|8.Nbd2}} 或 {{var:v_8_Qe2:0|8.Qe2}} 保护兵，同时带入更多的子进入到战斗中。"},
                {"type": "principle", "text": "在开局中，一个子不要移动两次。"},
                {"type": "p", "text": "有趣的是，黑方如何惩罚这些违反原则的行为。在棋盘上，正义必胜。"},
            ],
        },
        16: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "d6", "dest": "e5", "brush": "green"},
                {"orig": "c8", "dest": "g4", "brush": "blue"},
            ],
            "blocks": [
                {"type": "p", "text": "这个兵的走法也不例外：它加强了中心，为 {{sq:c8|c8}} 象打开了一条道路，并减轻了后看守 e 兵的负担。"},
            ],
        },
        17: {
            "nag": "?",
            "diagram": "图2-5",
            "shapes": [
                {"orig": "h3", "brush": "red"},
                {"orig": "g3", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "阻止黑方 {{var:v_9_Bg4:1|9...Bg4}} 牵制马，但正如普布利乌斯·西鲁斯很久以前观察到的那样：“有一些治疗方法比疾病更糟糕。”"},
                {"type": "p", "text": "打乱了用于保护王的兵形，白方从器质上削弱了短易位后形成的局面结构，使 {{sq:h3|h 兵}}不幸地成为对方攻击的直接目标。"},
                {"type": "quote", "author": "斯汤顿", "text": "一个没有经验的棋手才会挺进易位后王前的边兵。"},
                {"type": "quote", "author": "鲁本·弗恩", "text": "我们最要考虑的是不要让王遭受攻击。当三个兵在初始位置时，它是最安全的。"},
                {"type": "p", "text": "黑方如何利用白方的上一着棋获得优势呢？暴露其缺陷的最佳方法是什么？"},
            ],
        },
        18: {
            "nag": "!",
            "diagram": None,
            "shapes": [
                {"orig": "h6", "dest": "g5", "brush": "green"},
                {"orig": "g7", "dest": "g5", "brush": "yellow"},
                {"orig": "g5", "dest": "g4", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "走了一步与我严厉谴责的相似着法！黑方挺进 h 兵的理由是什么？"},
                {"type": "p", "text": "黑方并没有削弱他的防御局面，因为他的王没有向王翼进行短易位。挺进 h 兵是一种攻击姿态，而不是害怕被牵制。h 兵成为 g 兵的支撑，支持 g 兵挺进到 {{sq:g5|g5}}，然后是 {{sq:g4|g4}}。从那里它将向两个方向进攻，分别是白马和 {{sq:h3|h3}} 兵。要么白方被迫用 h 兵吃掉 g4 兵，要么让 g4 兵吃掉他自己的 h3 兵。无论发生哪种交换，都会导致 g 线的开放，黑方可以沿着这条竖线排布子力攻击白王。"},
            ],
        },
        19: {
            "nag": "",
            "diagram": None,
            "shapes": [],
            "blocks": [
                {"type": "p", "text": "出子，但是有可能为时已晚。"},
            ],
        },
        20: {
            "nag": "!",
            "diagram": None,
            "shapes": [
                {"orig": "g5", "dest": "g4", "brush": "red"},
                {"orig": "g4", "dest": "h3", "brush": "yellow"},
                {"orig": "g4", "dest": "f3", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "刺刀推进！下一步就是 {{sq:g4|g4}}，这个兵将打破白方的局面。"},
            ],
        },
        21: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "h2", "dest": "g4", "brush": "blue"}],
            "blocks": [
                {"type": "p", "text": "为了阻止进兵的计划。如果兵继续前进，它会被三个棋子攻击，而防御棋子只有两个。黑方的计划会无法执行吗？"},
            ],
        },
        22: {
            "nag": "!",
            "diagram": None,
            "shapes": [
                {"orig": "g4", "dest": "h3", "brush": "red"},
                {"orig": "g4", "dest": "g3", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "根本不会！如果有必要，为了撕开白王周围的掩护，黑方可以弃掉一个兵。"},
            ],
        },
        23: {
            "nag": "",
            "diagram": "图2-6",
            "shapes": [{"orig": "h8", "dest": "g8", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "真正的逼迫，因为黑方威胁 {{var:v_12_gxh3:1|12...gxh3}} 或 {{var:v_12_g3:1|12...g3}}。白方暂时没办法关闭这条竖线。"},
            ],
        },
        24: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "g8", "dest": "g4", "brush": "red"},
                {"orig": "f6", "dest": "g4", "brush": "red"},
                {"orig": "c8", "dest": "g4", "brush": "red"},
                {"orig": "b6", "dest": "g1", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "现在 {{sq:g4|g 兵}}遭到黑方的三个棋子进攻，而防御棋子只有两个！"},
                {"type": "p", "text": "显然，白方不能通过 13.f3 给兵提供更大的支持，因为 {{sq:f2|f2 兵}}被 b6 象绝对牵制，走 f3 是违反行棋规则的。"},
            ],
        },
        25: {
            "nag": "?",
            "diagram": None,
            "shapes": [{"orig": "c1", "dest": "h6", "brush": "yellow"}],
            "blocks": [
                {"type": "p", "text": "拼命地抢夺一个零散的兵。鉴于白方出子的迟缓和王的困境，这样吃子是冒险的策略。如果还有希望的话，要走 {{var:v_13_Be3:0|13.Be3}} 这样的着法，不仅会带来另一个子，还可以用同等力量对抗另一股力量，从而抵消黑象的压力。"},
                {"type": "principle", "text": "不要以牺牲出子或局面为代价去吃兵。"},
            ],
        },
        26: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "g4", "dest": "h6", "brush": "red"},
                {"orig": "g4", "dest": "h2", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "除了吃兵之外，还通过威胁象赢得时间。白方能如何挽救局势呢？"},
                {"type": "p", "text": "如果尝试 {{var:v_14_Nxg4:0|14.Nxg4}} {{var:v_14_Nxg4:1|Bxg4}}（攻击后）{{var:v_14_Nxg4:2|15.Qc2}} {{var:v_14_Nxg4:3|Bf3}}（威胁【演示补着 {{var:v_14_Nxg4_threat:4|16.a3}}】{{var:v_14_Nxg4_threat:5|16...Rxg2+}} {{var:v_14_Nxg4_threat:6|17.Kh1}} {{var:v_14_Nxg4_threat:7|Qh4#}}）{{var:v_14_Nxg4:4|16.g3}} {{var:v_14_Nxg4:5|Qh4!}}，将在 h1 将杀。黑方巧妙地利用了白方被牵制的兵的无奈。"},
            ],
        },
        27: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "g4", "dest": "h2", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "象逃跑并试图抵消其中的一个进攻棋子。"},
            ],
        },
        28: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "h2", "dest": "f1", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "这样吃子极大地限制了白方应对的选择。马吃了一个子后现在威胁吃车。"},
            ],
        },
        29: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "e7", "dest": "h4", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "对于白方 {{var:v_15_Bxb6_mate:0|15.Bxb6}}，黑方可以通过下面方式获胜：{{var:v_15_Bxb6_mate:1|15...axb6}} {{var:v_15_Bxb6_mate:2|16.Kxh2}} {{var:v_15_Bxb6_mate:3|Qh4+}} {{var:v_15_Bxb6_mate:4|17.Kg1}} {{var:v_15_Bxb6_mate:5|Rxg2+!}}（最快速）{{var:v_15_Bxb6_mate:6|18.Kxg2}} {{var:v_15_Bxb6_mate:7|Bh3+!}}。"},
                {"type": "p", "text": "白方两种走法都会崩溃：{{var:v_15_Bxb6_mate:8|19.Kg1}} {{var:v_15_Bxb6_mate:9|Qg5+}} {{var:v_15_Bxb6_mate:10|20.Kh2}} {{var:v_15_Bxb6_mate:11|Qg2#}} 将杀；或者 {{var:v_15_Bxb6_disc:8|19.Kh2}} {{var:v_15_Bxb6_disc:9|Bxf1+}} {{var:v_15_Bxb6_disc:10|20.Kg1}} {{var:v_15_Bxb6_disc:11|Bxe2}}，通过闪将造成毁灭性的子力损失。"},
            ],
        },
        30: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "h4", "dest": "h2", "brush": "red"},
                {"orig": "g8", "dest": "g2", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "黑方的两个重子在白王附近的两条开放线上全力作用。"},
            ],
        },
        31: {
            "nag": "",
            "diagram": "图2-7",
            "shapes": [{"orig": "h4", "dest": "h3", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "白方仅有的着法。"},
            ],
        },
        32: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "h3", "dest": "g2", "brush": "red"},
                {"orig": "g8", "dest": "g2", "brush": "red"},
                {"orig": "b6", "dest": "g1", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "威胁 {{sq:g2|g2}} 将杀。白方认负（0-1）。不需要太多步数就会被将杀，没有任何防御的方式："},
                {"type": "p", "text": "如果 {{var:v_17_g3_mate:0|17.g3}} {{var:v_17_g3_mate:1|Rh8}} {{var:v_17_g3_mate:2|18.f3}} {{var:v_17_g3_mate:3|Bxe3+}} {{var:v_17_g3_mate:4|19.Qxe3}} {{var:v_17_g3_mate:5|Qxg3+}}（或者 {{var:v_17_g3_rf2:4|19.Rf2}} {{var:v_17_g3_rf2:5|Qh1#}}）。"},
                {"type": "p", "text": "如果 {{var:v_17_f3_mate:0|17.f3}} 用后保卫 g 兵，{{var:v_17_f3_mate:1|17...Bxe3+}} {{var:v_17_f3_mate:2|18.Rf2}} {{var:v_17_f3_mate:3|Qxg2#}} 将杀。"},
                {"type": "principle", "text": "白方害怕牵制，却因为牵制而灭亡！"},
            ],
        },
    }

    moves = [{**m, **move_annotations[m["ply"]]} for m in ply_meta]
    return {
        "id": "game02",
        "bookTitle": "国际象棋思考逻辑详解",
        "bookAuthor": "欧文·切尔涅夫 (Irving Chernev)",
        "chapter": "第一章 · 王翼进攻",
        "gameNumber": 2,
        "title": "对局 2 · 柳巴斯基 － 苏尔坦贝夫",
        "white": "柳巴斯基 (Liubarski)",
        "black": "苏尔坦贝夫 (Soultanbeieff)",
        "event": "烈日 1928",
        "opening": "瑞高钢琴变例 (Giuoco Piano)",
        "eco": "C50",
        "result": "0-1",
        "initialFen": fens[0],
        "intro": intro_blocks,
        "moves": moves,
        "variations": variations,
    }


def build_game03():
    mainline_san = [
        "d4", "d5",
        "Nf3", "Nf6",
        "e3", "e6",
        "Bd3", "c5",
        "c3", "Nc6",
        "Nbd2", "Be7",
        "O-O", "c4",
        "Bc2", "b5",
        "e4", "dxe4",
        "Nxe4", "O-O",
        "Qe2", "Bb7",
        "Nfg5", "h6",
        "Nxf6+", "Bxf6",
        "Qe4", "g6",
        "Nxe6", "fxe6",
        "Qxg6+", "Bg7",
        "Qh7+", "Kf7",
        "Bg6+", "Kf6",
        "Bh5", "Ne7",
        "Bxh6", "Rg8",
        "h4", "Bxh6",
        "Qf7#",
    ]
    fens, ply_meta = build_ply_meta(mainline_san)
    variations = {}

    def add_var(vid: str, anchor_ply: int, moves: list[str], label: str):
        v = make_variation(fens[anchor_ply], moves, label)
        v["id"] = vid
        v["anchorPly"] = anchor_ply
        variations[vid] = v
        return vid

    # Variations referenced in Game 03
    add_var("v_1_Nf6", 1, ["Nf6"], "1...Nf6（另一种最常见的后兵应着）")
    add_var("v_3_c5", 5, ["c5"], "3...c5（主动攻击白方中心）")
    add_var("v_3_Bf5", 5, ["Bf5"], "3...Bf5（抢先出象对抗 d3 强象）")
    add_var("v_10_Qc7", 19, ["Qc7", "Qe2", "Bb7", "Re1", "Rd8"], "10...Qc7 推迟易位，紧接 ...Bb7、...Rd8 反击")
    add_var("v_11_threat", 21, ["Re8", "Nxf6+", "Bxf6", "Qe4"], "白方威胁：12.Nxf6+ Bxf6 13.Qe4（双打 h7 将杀与 c6 马）")
    add_var("v_12_threat", 23, ["Rc8", "Nxf6+", "Bxf6", "Bxh7+", "Kh8", "Qh5"], "白方威胁：13.Nxf6+ Bxf6 14.Bxh7+ Kh8 15.Qh5")
    add_var("v_12_Nxe4", 23, ["Nxe4", "Qxe4", "g6"], "12...Nxe4 13.Qxe4 g6（同样被迫打乱王前兵形）")
    add_var("v_13_gxf6_A", 25, ["gxf6", "Nxe6", "fxe6", "Qg4+", "Kh8", "Qg6", "f5", "Qxh6+", "Kg8", "Qxe6+"], "13...gxf6 14.Nxe6 fxe6 15.Qg4+ Kh8 16.Qg6 f5 17.Qxh6+ Kg8 18.Qxe6+")
    add_var("v_13_gxf6_A2", 25, ["gxf6", "Nxe6", "fxe6", "Qg4+", "Kf7", "Qg6#"], "若 15...Kf7：16.Qg6#（立即将杀）")
    add_var("v_13_gxf6_B", 25, ["gxf6", "Nh3", "Kg7", "Bxh6+", "Kxh6", "Qe3+", "Kg7", "Qg3+", "Kh8", "Qh4+", "Kg7", "Qh7#"], "13...gxf6 14.Nh3 Kg7 15.Bxh6+ Kxh6 16.Qe3+ Kg7 17.Qg3+ Kh8 18.Qh4+ Kg7 19.Qh7#")
    add_var("v_14_Re8", 27, ["Re8", "Qh7+", "Kf8", "Ne4"], "14...Re8 15.Qh7+ Kf8 16.Ne4（不走 g6，虽被动但略好）")
    add_var("v_15_Nxf7_K", 28, ["Nxf7", "Kxf7", "Qxg6+"], "15.Nxf7 Kxf7 16.Qxg6+（弃马吃两兵的想法）")
    add_var("v_15_Nxf7_R", 28, ["Nxf7", "Rxf7", "Qxg6+", "Rg7", "Qxh6", "Nxd4"], "15.Nxf7 Rxf7 16.Qxg6+ Rg7 17.Qxh6 Nxd4!（黑方反客为主，威胁 Ne2+ 与 Rxg2+）")
    add_var("v_15_Nxf7_R_threat", 28, ["Nxf7", "Rxf7", "Qxg6+", "Rg7", "Qxh6", "Nxd4", "a3", "Ne2+", "Kh1", "Bxg2#"], "演示补着 18.a3 18...Ne2+ 19.Kh1 Bxg2#")
    add_var("v_16_Kh8", 31, ["Kh8", "Qh7#"], "16...Kh8 17.Qh7#（立即将杀）")
    add_var("v_17_Bxh6", 32, ["Bxh6"], "17.Bxh6（另一种强攻选择）")
    add_var("v_17_Qxe6", 32, ["Qxe6+"], "17.Qxe6+（追击黑王的另一种选择）")
    add_var("v_18_Bxh6", 34, ["Bxh6", "Qf6"], "18.Bxh6 Qf6（黑方试图借 Rh8 逃逸）")
    add_var("v_18_Ke7", 35, ["Ke7", "Qxg7+"], "18...Ke7 19.Qxg7+（白方吃掉双象）")
    add_var("v_19_threat", 37, ["a6", "Qg6+", "Ke7", "Qxg7+"], "白方威胁：20.Qg6+ Ke7 21.Qxg7+ 吃双象")
    add_var("v_20_threat", 39, ["Rh8", "Qxg7+", "Kf5", "Qe5#"], "白方威胁：21.Qxg7+ Kf5 22.Qe5#")
    add_var("v_20_Bxh6", 39, ["Bxh6", "Qxh6+", "Kf5", "Rae1"], "20...Bxh6 21.Qxh6+ Kf5 22.Rae1（面对车与 g 兵的将杀威胁）")
    add_var("v_21_e5", 41, ["e5", "Bxg7+", "Rxg7", "dxe5+"], "21...e5 22.Bxg7+ Rxg7 23.dxe5+（黑王被迫丢车）")

    intro_blocks = [
        {"type": "p", "text": "科里方案（Colle System）是国际象棋中最清晰易学的后兵进攻体系之一。白方先在自己阵地稳扎稳打积蓄势能，等待时机通过关键的 e4 突破全面打开线路，随后上演精彩的引离弃马与追王绝杀。"},
    ]

    move_annotations = {
        1: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "d4", "dest": "c5", "brush": "green"},
                {"orig": "d4", "dest": "e5", "brush": "green"},
                {"orig": "c1", "dest": "f4", "brush": "blue"},
            ],
            "blocks": [
                {"type": "p", "text": "现代棋手认为这是最好的开局着法之一。它的作用与 1.e4 相同，两个子被释放出来参与战斗，一个兵占据中心格。不同之处在于 {{sq:d4|d 兵}}是有保护的，而 e 兵则容易受到早期攻击。"},
            ],
        },
        2: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "d5", "dest": "e4", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "这一步和 {{var:v_1_Nf6:0|1...Nf6}} 是迄今为止对 1.d4 最常见的应着。不允许白方走 2.e4，用他的兵控制重要的中心格。"},
            ],
        },
        3: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "f3", "dest": "e5", "brush": "green"},
                {"orig": "f3", "dest": "d4", "brush": "blue"},
            ],
            "blocks": [
                {"type": "quote", "author": "伊曼纽尔·拉斯克（保持 27 年的世界冠军）", "text": "在我的实践中，我发现通常将马放在“B3”是最强的，在那里它们有很大的影响力。"},
                {"type": "p", "text": "这里的“B3”指的是白方的 {{sq:c3|c3}} 和 {{sq:f3|f3}} 格，或者黑方的 c6 和 f6 格。"},
            ],
        },
        4: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "f6", "dest": "e4", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "黑方按照这个法宝，出动王翼的马到它最有用的格子上。"},
            ],
        },
        5: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "f1", "dest": "d3", "brush": "green"},
                {"orig": "b1", "dest": "d2", "brush": "blue"},
                {"orig": "e3", "dest": "e4", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "通常，释放一个象而封闭另一个象是值得怀疑的策略。在这个对局中，白方采用的方案要求在后方储存力量，适当的时候通过关键的 {{sq:e4|e4}} 格爆发、释放。"},
                {"type": "p", "text": "为此，白方出子，尽可能让他的子给 e4 格施加最大压力。因此，白方的象将占据 {{sq:d3|d3}}，而他的 b1 马将移至 {{sq:d2|d2}}。如果需要集中更多的力量，白后可以走到 e2，或者进行易位 O-O，接着走 Re1。然后，所有这些势能开始准备释放，e 兵挺进到 e4，打开局面并向黑方的王翼开火。"},
                {"type": "principle", "text": "科里方案的出子都在自己一方的阵地上，但目标是王翼进攻！"},
            ],
        },
        6: {
            "nag": "",
            "diagram": "图3-1",
            "shapes": [{"orig": "c8", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "这是一个常规的出子着法，用于保持对称性，但存在没有对抗白方计划的缺陷。显然，用 {{var:v_3_c5:0|3...c5}} 攻击白方的中心兵或用 {{var:v_3_Bf5:0|3...Bf5}} 反击是更好的策略。后者不仅是一个简单合理的出子着法，还准备对抗白方的象（白象计划移到 d3 增强力量），象的交换将剥夺白方在王翼进攻中最有价值的武器。"},
            ],
        },
        7: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "d3", "dest": "h7", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "注意区别！白方的象占据了漂亮的斜线（直指 {{sq:h7|h7}}），而黑方的 {{sq:c8|c8}} 象被自己的 e 兵包围在里面。"},
            ],
        },
        8: {
            "nag": "!",
            "diagram": None,
            "shapes": [{"orig": "c5", "dest": "d4", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "好棋！黑方进攻中心的兵阵并给后在后翼的进攻打开了线路。"},
                {"type": "principle", "text": "c 兵的释放在后兵开局中是最重要的。"},
            ],
        },
        9: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "c3", "dest": "d4", "brush": "green"},
                {"orig": "d3", "dest": "c2", "brush": "blue"},
            ],
            "blocks": [
                {"type": "p", "text": "“在开局中只会移动一两个兵！”所有的权威都这样说，但任何原则的遵循都不能教条和不知变通。"},
                {"type": "p", "text": "这着棋在黑方 ...c4 之后，让象走到 {{sq:c2|c2}}，保持对黑方王翼的威胁。如果在 d4 交换兵，白方可以用 e 兵吃回，同时释放他的 c1 象。"},
            ],
        },
        10: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "c6", "dest": "d4", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "另一步好棋。马朝着中心走，增加对 {{sq:d4|d 兵}}的压力。"},
            ],
        },
        11: {
            "nag": "",
            "diagram": "图3-2",
            "shapes": [{"orig": "d2", "dest": "e4", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "一步看起来很奇怪的出击。这个马不仅挡住了后和象的去路，而且马这个子本身似乎也没得到什么好处。然而，高手会毫不犹豫地走出这一步！一方面，马增加了对具有战略意义的 {{sq:e4|e4}} 格的压力，这是即将到来的攻击；另一方面，一旦它离开底线，它就被调动起来；最后，它可以在合适的时候从后和象的路上跳开。"},
            ],
        },
        12: {
            "nag": "",
            "diagram": None,
            "shapes": [],
            "blocks": [
                {"type": "p", "text": "黑方带入了另一个子进入战斗并准备通过易位让他的王安全（请记住，象一旦离开底线就肩负了一项战斗工作）。"},
            ],
        },
        13: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "f1", "dest": "e1", "brush": "blue"}],
            "blocks": [
                {"type": "p", "text": "王进入到暴露较少的区域，而车则从隐蔽的角落里出来。"},
            ],
        },
        14: {
            "nag": "?!",
            "diagram": None,
            "shapes": [{"orig": "c4", "dest": "d3", "brush": "yellow"}],
            "blocks": [
                {"type": "p", "text": "这是初学者本能走出的着法，目的是把令他讨厌的子从有利的位置上赶走。这着棋显得有些弱，因为它释放了对白方中心的压力。如果黑方要在这个重要区域拥有主动权，就必须绷紧压力。"},
                {"type": "principle", "text": "中心反击是对抗王翼进攻的最佳手段，为了确保反击，兵的位置应该是可变的。"},
            ],
        },
        15: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "c2", "dest": "h7", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "象自然地撤退，但仍停留在通往 {{sq:e4|e4}} 格和黑王翼的斜线上，那里将出现突破。"},
            ],
        },
        16: {
            "nag": "",
            "diagram": "图3-3",
            "shapes": [{"orig": "c8", "dest": "b7", "brush": "blue"}],
            "blocks": [
                {"type": "p", "text": "主要是为了白格象在 {{sq:b7|b7}} 腾出空间，另外也考虑给白方后翼兵的挺进制造麻烦。"},
            ],
        },
        17: {
            "nag": "!",
            "diagram": None,
            "shapes": [
                {"orig": "e4", "dest": "d5", "brush": "red"},
                {"orig": "e4", "dest": "e5", "brush": "yellow"},
                {"orig": "c1", "dest": "h6", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "开局阶段的关键着法！它将为白方被压抑的棋子开辟攻击路线。"},
            ],
        },
        18: {
            "nag": "",
            "diagram": None,
            "shapes": [],
            "blocks": [
                {"type": "p", "text": "这步交换对于黑方来说不是情愿的选择，但他不能让白方将兵挺进 {{sq:e5|e5}}，那会造成 f6 马被赶走而且严重限制了黑方的移动，e5 兵将长时间悬在黑方的头上。"},
            ],
        },
        19: {
            "nag": "",
            "diagram": "图3-4",
            "shapes": [
                {"orig": "e4", "dest": "f6", "brush": "green"},
                {"orig": "c2", "dest": "h7", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "随着马吃回，白方趴在后面的子开始发挥作用。白方有主动权，如果没有立即进攻的机会，可以悄悄地增加压力，通过走 Qe2、Re1、Bf4（或 Bg5）和 Rad1，等待重击黑方。"},
            ],
        },
        20: {
            "nag": "?!",
            "diagram": None,
            "shapes": [{"orig": "g8", "brush": "yellow"}],
            "blocks": [
                {"type": "p", "text": "此时推迟易位可能更明智（与通常的原则相反），因为白方已准备好向王翼方向进攻了。尽早易位的规律还取决于局面所处的环境，如果不利于易位，则应该重新考虑。"},
                {"type": "p", "text": "黑方最好尝试反击：{{var:v_10_Qc7:0|10...Qc7}}，接着 {{var:v_10_Qc7:2|11...Bb7}}、{{var:v_10_Qc7:4|12...Rd8}}。"},
            ],
        },
        21: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "e2", "dest": "e4", "brush": "green"},
                {"orig": "e4", "dest": "h7", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "出子，也威胁得子：{{var:v_11_threat:1|12.Nxf6+}} {{var:v_11_threat:2|Bxf6}} {{var:v_11_threat:3|13.Qe4}} 威胁王翼将杀和吃掉后翼暴露的 c6 马。"},
            ],
        },
        22: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "b7", "dest": "c6", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "黑方出动另一个子来保卫 {{sq:c6|c6 马}}。"},
            ],
        },
        23: {
            "nag": "!",
            "diagram": None,
            "shapes": [
                {"orig": "g5", "dest": "h7", "brush": "red"},
                {"orig": "e4", "dest": "f6", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "致命的威胁 {{var:v_12_threat:1|13.Nxf6+}} {{var:v_12_threat:2|Bxf6}} {{var:v_12_threat:3|14.Bxh7+}} {{var:v_12_threat:4|Kh8}} {{var:v_12_threat:5|15.Qh5}}。"},
                {"type": "p", "text": "为什么要为一个如此容易应对的简单威胁加上感叹号？既然黑方只需将 h 兵移动一格就能解救这个兵并赶走白马，为什么还要赞美这一步棋呢？"},
                {"type": "p", "text": "答案是：白方用马的移动达到迫使保卫黑王的兵向前移动的目的。"},
                {"type": "principle", "text": "成功进行王翼进攻的秘诀是在敌王周围的兵阵中制造突破口；诱导或迫使其中一个兵移动。兵形的变化成为永久性的防御弱点。"},
            ],
        },
        24: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "h6", "brush": "red"}],
            "blocks": [
                {"type": "quote", "author": "桑塔西尔", "text": "要万分谨慎地触碰王前的兵。"},
                {"type": "p", "text": "但是，唉，为时已晚——黑方只能扰乱兵的局面。如果尝试 {{var:v_12_Nxe4:0|12...Nxe4}}，那么通过 {{var:v_12_Nxe4:1|13.Qxe4}} 吃回，威胁将杀，黑方被迫走 {{var:v_12_Nxe4:2|13...g6}}，结果还是兵形被打乱了。"},
            ],
        },
        25: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "f6", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "摧毁 {{sq:f6|f6}} 的马，它是易位后局面的最佳防御者。"},
            ],
        },
        26: {
            "nag": "",
            "diagram": None,
            "shapes": [],
            "blocks": [
                {"type": "p", "text": "若 {{var:v_13_gxf6_A:0|13...gxf6}} 很快就会输棋。白方既可以通过 14.Nxe6 获胜，也可以通过 14.Nh3 获胜，具体变化如下："},
                {"type": "p", "text": "· {{var:v_13_gxf6_A:1|14.Nxe6}} {{var:v_13_gxf6_A:2|fxe6}} {{var:v_13_gxf6_A:3|15.Qg4+}} {{var:v_13_gxf6_A:4|Kh8}}（若 {{var:v_13_gxf6_A2:4|15...Kf7}} {{var:v_13_gxf6_A2:5|16.Qg6#}}）{{var:v_13_gxf6_A:5|16.Qg6}} {{var:v_13_gxf6_A:6|f5}} {{var:v_13_gxf6_A:7|17.Qxh6+}} {{var:v_13_gxf6_A:8|Kg8}} {{var:v_13_gxf6_A:9|18.Qxe6+}}，下一步 f 兵就会丢掉；"},
                {"type": "p", "text": "· {{var:v_13_gxf6_B:1|14.Nh3}}（威胁 15.Bxh6）{{var:v_13_gxf6_B:2|14...Kg7}} {{var:v_13_gxf6_B:3|15.Bxh6+}} {{var:v_13_gxf6_B:4|Kxh6}} {{var:v_13_gxf6_B:5|16.Qe3+}} {{var:v_13_gxf6_B:6|Kg7}} {{var:v_13_gxf6_B:7|17.Qg3+}} {{var:v_13_gxf6_B:8|Kh8}} {{var:v_13_gxf6_B:9|18.Qh4+}} {{var:v_13_gxf6_B:10|Kg7}} {{var:v_13_gxf6_B:11|19.Qh7#}}。"},
            ],
        },
        27: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "e4", "dest": "h7", "brush": "red"},
                {"orig": "c2", "dest": "h7", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "威胁立刻在 {{sq:h7|h7}} 将杀。"},
            ],
        },
        28: {
            "nag": "?",
            "diagram": "图3-5",
            "shapes": [
                {"orig": "f7", "dest": "e6", "brush": "yellow"},
                {"orig": "f7", "dest": "g6", "brush": "yellow"},
                {"orig": "g5", "dest": "e6", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "通过 {{var:v_14_Re8:0|14...Re8}} 想给王制造逃跑空间看起来不是很好（{{var:v_14_Re8:1|15.Qh7+}} {{var:v_14_Re8:2|Kf8}} {{var:v_14_Re8:3|16.Ne4}} 白方进攻很危险），但这仍比实战更好。走 {{sq:g6|g6}} 虽然阻止了后的靠近，却让黑方背负了一个致命的永久弱点。"},
                {"type": "p", "text": "这个局面下，看看白方如何推理出他的决定性一击：关键点一定是黑方的 {{sq:g6|g 兵}}，它由 {{sq:f7|f 兵}}保护。假如通过弃马毁掉 f 兵呢？{{var:v_15_Nxf7_K:0|15.Nxf7}} {{var:v_15_Nxf7_K:1|Kxf7}} {{var:v_15_Nxf7_K:2|16.Qxg6+}}，白方看似胜券在握。"},
                {"type": "p", "text": "但在实施之前，白方发现了其中的陷阱：若黑方用车吃回 {{var:v_15_Nxf7_R:1|15...Rxf7}} {{var:v_15_Nxf7_R:2|16.Qxg6+}} {{var:v_15_Nxf7_R:3|Rg7}} {{var:v_15_Nxf7_R:4|17.Qxh6}} {{var:v_15_Nxf7_R:5|Nxd4!}}，黑方突然成为进攻者，威胁【演示补着 {{var:v_15_Nxf7_R_threat:6|18.a3}}】{{var:v_15_Nxf7_R_threat:7|18...Ne2+}} {{var:v_15_Nxf7_R_threat:8|19.Kh1}} {{var:v_15_Nxf7_R_threat:9|Bxg2#}} 以及 18...Rxg2+！"},
                {"type": "p", "text": "有没有办法在不惊动黑车的情况下消除 f 兵？注意：f 兵同时保护着 g 兵和 {{sq:e6|e 兵}}，它正在为两个主人服务，显然是**过度劳累**了！我必须通过引诱让它离开重要岗位——因此："},
            ],
        },
        29: {
            "nag": "!",
            "diagram": None,
            "shapes": [
                {"orig": "e6", "dest": "d8", "brush": "red"},
                {"orig": "e6", "dest": "f8", "brush": "red"},
                {"orig": "f7", "dest": "e6", "brush": "yellow"},
            ],
            "blocks": [
                {"type": "p", "text": "马吃兵，同时攻击黑后和黑车！"},
            ],
        },
        30: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "e4", "dest": "g6", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "黑方被迫接受这个弃子，否则会丢子，只能将 {{sq:f7|f 兵}}走开。"},
            ],
        },
        31: {
            "nag": "",
            "diagram": "图3-6",
            "shapes": [{"orig": "g6", "dest": "g8", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "白后吃掉 g6 兵比吃掉 e6 兵要强，吃掉 e6 兵之后黑方有四种应将的方式。这些应着中每一个的结果都可能是输棋，但更实际的做法是用强制性着法攻击敌人，让敌人别无选择。"},
            ],
        },
        32: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "g6", "dest": "h7", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "这是仅有的着法，一旦黑方选择 {{var:v_16_Kh8:0|16...Kh8}}，{{var:v_16_Kh8:1|17.Qh7#}} 即将被将杀。"},
            ],
        },
        33: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "h7", "dest": "g8", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "白方还有其他的选择：{{var:v_17_Bxh6:0|17.Bxh6}} 或 {{var:v_17_Qxe6:0|17.Qxe6+}}，将王赶到白方其他子能够管控的位置。"},
            ],
        },
        34: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "c2", "dest": "g6", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "唯一的着法。"},
            ],
        },
        35: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "g6", "dest": "f7", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "比 {{var:v_18_Bxh6:0|18.Bxh6}} 要强，因为后者黑方可以走 {{var:v_18_Bxh6:1|18...Qf6}}，接下来走 ...Rh8 逃脱。"},
            ],
        },
        36: {
            "nag": "",
            "diagram": None,
            "shapes": [],
            "blocks": [
                {"type": "p", "text": "当然不能走 {{var:v_18_Ke7:0|18...Ke7}}，{{var:v_18_Ke7:1|19.Qxg7+}} 让白方吃掉了两个象。"},
            ],
        },
        37: {
            "nag": "",
            "diagram": "图3-7",
            "shapes": [{"orig": "h7", "dest": "g6", "brush": "green"}],
            "blocks": [
                {"type": "p", "text": "白方仍威胁通过 {{var:v_19_threat:1|20.Qg6+}} {{var:v_19_threat:2|Ke7}} {{var:v_19_threat:3|21.Qxg7+}} 吃掉两个黑象。"},
            ],
        },
        38: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "e7", "dest": "g6", "brush": "blue"}],
            "blocks": [
                {"type": "p", "text": "阻止白后在 {{sq:g6|g6}} 将军的唯一方式。"},
            ],
        },
        39: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "h6", "dest": "g7", "brush": "red"},
                {"orig": "h7", "dest": "g7", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "白方并不是为了吃掉这个兵，而是要把另一个子带入攻击任务中。兵只是总体攻击方案中附带的福利而已。"},
            ],
        },
        40: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "g8", "dest": "g7", "brush": "blue"}],
            "blocks": [
                {"type": "p", "text": "为了躲避威胁：{{var:v_20_threat:1|21.Qxg7+}} {{var:v_20_threat:2|Kf5}} {{var:v_20_threat:3|22.Qe5#}}。"},
                {"type": "p", "text": "若 {{var:v_20_Bxh6:0|20...Bxh6}} {{var:v_20_Bxh6:1|21.Qxh6+}} {{var:v_20_Bxh6:2|Kf5}} {{var:v_20_Bxh6:3|22.Rae1}}，黑方要面对来自车或 g 兵的将杀威胁。"},
            ],
        },
        41: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "h4", "dest": "g5", "brush": "green"},
                {"orig": "h6", "dest": "g5", "brush": "red"},
            ],
            "blocks": [
                {"type": "p", "text": "新的威胁是 22.Bg5#。"},
            ],
        },
        42: {
            "nag": "",
            "diagram": None,
            "shapes": [{"orig": "h7", "dest": "f7", "brush": "red"}],
            "blocks": [
                {"type": "p", "text": "败局已定，黑方没有防御方法了：如果 {{var:v_21_e5:0|21...e5}} {{var:v_21_e5:1|22.Bxg7+}} {{var:v_21_e5:2|Rxg7}} {{var:v_21_e5:3|23.dxe5+}}，黑王只能放弃车。"},
            ],
        },
        43: {
            "nag": "",
            "diagram": None,
            "shapes": [
                {"orig": "f7", "dest": "f6", "brush": "red"},
                {"orig": "h5", "dest": "f7", "brush": "green"},
            ],
            "blocks": [
                {"type": "p", "text": "绝杀！白后在 {{sq:h5|h5 象}}的支援下将死黑王（1-0）。"},
            ],
        },
    }

    moves = [{**m, **move_annotations[m["ply"]]} for m in ply_meta]
    return {
        "id": "game03",
        "bookTitle": "国际象棋思考逻辑详解",
        "bookAuthor": "欧文·切尔涅夫 (Irving Chernev)",
        "chapter": "第一章 · 王翼进攻",
        "gameNumber": 3,
        "title": "对局 3 · 科里 － 德尔沃",
        "white": "科里 (Colle)",
        "black": "德尔沃 (Delvaux)",
        "event": "甘德-泰尔讷曾 1929",
        "opening": "科里方案 (Colle System)",
        "eco": "D05",
        "result": "1-0",
        "initialFen": fens[0],
        "intro": intro_blocks,
        "moves": moves,
        "variations": variations,
    }


def analyze_fen_batch(fens: list[str], depth: int = 18, multipv: int = 3) -> dict:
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
                        out[fen] = {
                            "depth": 0,
                            "scoreCp": -10000 if board.turn == chess.WHITE else 10000,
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

    n_workers = min(4, max(1, os.cpu_count() or 2))
    chunks = [unique_fens[i::n_workers] for i in range(n_workers) if unique_fens[i::n_workers]]

    results = {}
    with ThreadPoolExecutor(max_workers=len(chunks)) as pool:
        futs = [pool.submit(worker, ch) for ch in chunks]
        for fut in as_completed(futs):
            results.update(fut.result())

    print(f"Completed Stockfish analysis for {len(results)} positions.")
    return results


def save_game(game: dict, all_evals: dict):
    game_fens = {game["initialFen"]}
    for mv in game["moves"]:
        game_fens.add(mv["fen"])
    for v in game["variations"].values():
        game_fens.add(v["baseFen"])
        for st in v["steps"]:
            game_fens.add(st["fen"])

    game["engineEvals"] = {fen: all_evals[fen] for fen in game_fens}

    gid = game["id"]
    json_path = OUT_DIR / f"{gid}.json"
    js_path = OUT_DIR / f"{gid}.js"

    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(game, f, ensure_ascii=False, indent=2)

    with open(js_path, "w", encoding="utf-8") as f:
        f.write(f"// Auto-generated by build_games_02_03.py — {game['title']}\n")
        f.write("window.CHESS_BOOK_GAMES = window.CHESS_BOOK_GAMES || {};\n")
        f.write(f"window.CHESS_BOOK_GAMES.{gid} = ")
        json.dump(game, f, ensure_ascii=False)
        f.write(";\n")

    print(f"Wrote {json_path} and {js_path} ({len(game['moves'])} plies, {len(game['variations'])} variations, {len(game['engineEvals'])} FENs)")


def main():
    g2 = build_game02()
    g3 = build_game03()

    all_fens = []
    for g in (g2, g3):
        all_fens.append(g["initialFen"])
        for mv in g["moves"]:
            all_fens.append(mv["fen"])
        for v in g["variations"].values():
            all_fens.append(v["baseFen"])
            for st in v["steps"]:
                all_fens.append(st["fen"])

    evals = analyze_fen_batch(all_fens, depth=18, multipv=3)
    save_game(g2, evals)
    save_game(g3, evals)


if __name__ == "__main__":
    main()
