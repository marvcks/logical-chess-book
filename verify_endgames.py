"""Validate every starting position, variation and in-text replay target."""
import json
from pathlib import Path
import chess

source = Path(__file__).with_name("data").joinpath("endgames.js").read_text()
data = json.loads(source.split(" = ", 1)[1].rstrip(";\n"))
books = data["books"]
assert [b["n"] for b in books] == list(range(1, 101))
figures = paths = plies = links = 0
for book in books:
    n = book["n"]
    assert 1 <= book["page"] <= 494 and book["title"] and book["guide"] and book["lead"]
    assert any(f["lines"] for f in book["figs"]), n
    for fig in book["figs"]:
        figures += 1
        start = chess.Board(fig["fen"])
        assert start.is_valid(), (n, fig["fen"])
        for line in fig["lines"]:
            paths += 1
            board = start.copy()
            for move in line.split():
                board.push_uci(move)
                plies += 1
    for kind, key, *annotations in book["rows"]:
        if kind == "img":
            assert 0 <= key < len(book["figs"])
            continue
        assert 0 <= key < data["files"][str(book["ch"])][3]
        end = 0
        for a, b, i, j, step in annotations[0] if annotations else []:
            assert end <= a < b
            end = b
            assert 0 < step <= len(book["figs"][i]["lines"][j].split()), n
            links += 1
assert figures == 239
print(f"{len(books)} lessons, {figures} positions, {paths} paths, {plies} plies, {links} replay links")
