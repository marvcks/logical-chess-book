"""Check the published book offline with python-chess, without source scans or Stockfish."""

import json
import re
from pathlib import Path

import chess

DATA = Path(__file__).resolve().parent / "data"
INLINE = re.compile(r"\{\{(var|ply|sq):([^|]+)\|([^}]+)\}\}")


# A numbered move followed by another move is a line, even if it is
# hypothetical. Mask linked tokens with a separator before scanning prose.
SAN = r"(?:[KQRNB][a-h1-8]?x?[a-h][1-8]|(?:[a-h]x)?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?[!?]*"
UNLINKED_LINE = re.compile(rf"\d+\.+\s*{SAN}\s*(?:\d+\.+\s*)?{SAN}")


def step(board, record, pv=False):
    move = chess.Move.from_uci(record["uci"])
    assert move in board.legal_moves and board.san(move) == record["san"], record
    assert record["moveNumber"] == board.fullmove_number
    assert record["side"] == ("white" if board.turn else "black")
    if "prevFen" in record:
        assert board.fen() == record["prevFen"]
    board.push(move)
    if not pv:
        assert board.fen() == record["fen"]
        assert board.is_check() == record["check"]
        assert board.is_checkmate() == record["checkmate"]
        assert record["from"] + record["to"] == record["uci"][:4]
        assert record["turn"] == ("white" if board.turn else "black")


def verify(g, *, require_all_notes=True, min_depth=18):
    board = chess.Board()
    main = [board.fen()]
    assert g["initialFen"] == main[0]
    blocks = list(g["intro"])
    for ply, m in enumerate(g["moves"], 1):
        assert m["ply"] == ply and (m["blocks"] or not require_all_notes), ply
        step(board, m)
        main.append(board.fen())
        blocks.extend(m["blocks"])
    if board.is_game_over():
        assert board.result() == g["result"]
    fens = set(main)
    for vid, branch in g["variations"].items():
        assert branch["baseFen"] == main[branch["anchorPly"]], vid
        board = chess.Board(branch["baseFen"])
        for m in branch["steps"]:
            step(board, m)
            fens.add(board.fen())
    used = set()
    for block in blocks:
        text = block.get("text", "")
        assert not any(s in text for s in ("![", "<table", "```", "\\mathrm", "{{var:@"))
        if require_all_notes:
            plain_moves = INLINE.sub("•", text)
            assert not UNLINKED_LINE.search(plain_moves), text
            assert not re.search(r"【演示补着\s+[^•\s]", plain_moves), text
        plain = INLINE.sub("", text)
        assert "{{" not in plain and "}}" not in plain
        for kind, key, label in INLINE.findall(text):
            if kind == "sq":
                chess.parse_square(key)
                continue
            if kind == "var":
                vid, idx = key.split(":")
                m = g["variations"][vid]["steps"][int(idx)]
                used.add(vid)
            else:
                assert 1 <= int(key) <= len(g["moves"])
                m = g["moves"][int(key) - 1]
            if not require_all_notes or g["gameNumber"] >= 4:
                prefix = str(m["moveNumber"]) + ("." if m["side"] == "white" else "...")
                assert label.rstrip("!?") in (m["san"], prefix + m["san"]), (key, label)
    if not require_all_notes or g["gameNumber"] >= 4:
        assert set(g["variations"]) == used
    assert set(g["engineEvals"]) == fens
    for fen, ev in g["engineEvals"].items():
        board = chess.Board(fen)
        if not ev["lines"]:
            assert board.is_game_over()
            continue
        assert ev["depth"] >= min_depth
        for line in ev["lines"]:
            b = board.copy()
            for m in line["pv"]:
                step(b, m, pv=True)


def main():
    catalog = (DATA / "catalog.js").read_text()
    ids = re.findall(r'id: "(game\d+)"', catalog)
    assert ids == [f"game{i:02}" for i in range(1, 34)]
    totals = [0, 0, 0]
    for i, gid in enumerate(ids, 1):
        g = json.loads((DATA / f"{gid}.json").read_text())
        assert g["id"] == gid and g["gameNumber"] == i
        assert g["title"].split(" · ", 1)[1] in catalog
        source = (DATA / f"{gid}.js").read_text().split(f".{gid} = ", 1)[1]
        assert json.loads(source.strip().removesuffix(";")) == g
        if i in (16, 18, 19):
            demo = g["variations"]["queen_recapture"]
            assert demo["anchorPly"] == 3 and demo["demoStart"] == 1
            assert [m["uci"] for m in demo["steps"]] == ["c7c6", "c4d5", "d8d5", "b1c3", "d5a5", "e2e4"]
            assert all(m["note"] for m in demo["steps"])
            buttons = [key for b in g["moves"][2]["blocks"] for kind, key, _ in INLINE.findall(b["text"])
                       if kind == "var" and key.startswith("queen_recapture:")]
            assert buttons == [f"queen_recapture:{j}" for j in range(6)]
        try:
            verify(g)
        except Exception as err:
            raise ValueError(gid) from err
        for j, key in enumerate(("moves", "variations", "engineEvals")):
            totals[j] += len(g[key])
    print(f"{len(ids)} games, {totals[0]} plies, {totals[1]} variations, {totals[2]} evaluations")


if __name__ == "__main__":
    main()
