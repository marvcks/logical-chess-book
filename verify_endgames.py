"""Run with python-chess installed to check the workbook before publishing."""
import json
from pathlib import Path
import chess

source = Path(__file__).parent / "data" / "endgames.js"
data = json.loads(source.read_text(encoding="utf8").split("=", 1)[1].strip().removesuffix(";"))
chapters = data["chapters"]
items = data["exercises"]
assert len(chapters) == 13 and len(items) == 300
assert items[90]["fen"].split()[1] == "w"
assert chess.Board(items[262]["fen"]).piece_at(chess.H2).symbol() == "B"
total = moves = 0
for n, item in enumerate(items, 1):
    assert item["chapter"] == max(i for i, ch in enumerate(chapters) if n >= ch[0]), n
    assert item["question"] and 14 <= item["page"] <= 89 and 91 <= item["answer"] <= 282, n
    if n > 1:
        for k in ("page", "answer"):
            assert items[n - 2][k] <= item[k], (n, k)
    pos = chess.Board(item["fen"])
    assert pos.is_valid(), n
    paths = [line[1] for line in item["lines"]]
    roots = {path.split()[0] for path in paths}
    assert len(roots) == len(paths) > 0 and set(item["choices"]) <= roots, n
    total += len(paths)
    if item.get("sample"):
        paths.append(item["sample"])
    for path in paths:
        board = pos.copy()
        for uci in path.split():
            assert not board.is_game_over(), (n, path, uci)
            board.push_uci(uci)
            moves += 1
print(f"{len(items)} exercises, {total} analysis lines, {moves} legal plies including samples")
