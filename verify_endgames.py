"""Validate every starting position, variation and in-text replay target."""
import json
from pathlib import Path
import chess

source = Path(__file__).with_name("data").joinpath("endgames.js").read_text()
data = json.loads(source.split(" = ", 1)[1].rstrip(";\n"))
books = data["books"]
study = Path(__file__).with_name("data").joinpath("endgames-study.js").read_text()
lessons = json.loads(study.split(" = ", 1)[1].rstrip(";\n"))
assert len(lessons) == len(books)
assert [b["n"] for b in books] == list(range(1, 101))
figures = paths = plies = links = 0
for book in books:
    n = book["n"]
    assert 1 <= book["page"] <= 494 and book["title"] and book["guide"] and book["lead"]
    assert any(f["lines"] for f in book["figs"]), n
    examples = lessons[n - 1]
    assert len(examples) == len(book["figs"]), n
    for i, fig in enumerate(book["figs"]):
        entry = examples[i]
        assert entry["topic"] and "？" in entry["question"], (n, i)
        assert not i or entry.get("reason"), (n, i)
        if "alternates" in entry:
            assert len(entry["alternates"]) == len(fig["lines"]), (n, i)
        if "notes" in entry:
            assert len(entry["notes"]) == len(fig["lines"][0].split()), (n, i)
        for square in entry.get("squares", "").split():
            chess.parse_square(square)
        for path in fig["lines"][1:]:
            assert not (fig["lines"][0] + " ").startswith(path + " "), (n, i)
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

# Walk every accepted choice and fixed opponent reply, including switched turns.
puzzle_file = Path(__file__).with_name("data").joinpath("endgames-puzzles.js")
puzzles = json.loads(puzzle_file.read_text().split(" = ", 1)[1].rstrip(";\n"))
checked = set()
decisions = answers = replies = 0
for book in books:
    for i, fig in enumerate(book["figs"], 1):
        for swapped in range(2 if fig.get("switch") else 1):
            key = f"{book['n']}-{i}-{swapped}"
            puzzle = puzzles[key]
            checked.add(key)
            start = chess.Board(fig["fen"])
            if swapped:
                start.turn = not start.turn
            assert start.is_valid()
            if "start" in puzzle:
                start.push_uci(puzzle["start"])
            assert puzzle["goal"] in {"win", "draw", "line"}
            assert puzzle["side"] == ("w" if start.turn else "b")
            if "question" in puzzle:
                assert "start" in puzzle and puzzle["question"].endswith("？"), key
            states = [(0, start)]
            seen = set()
            while states:
                j, board = states.pop()
                assert 0 <= j < len(puzzle["nodes"]) and j not in seen, key
                seen.add(j)
                assert board.turn == start.turn and not board.is_game_over(), key
                decisions += 1
                options = puzzle["nodes"][j]["moves"]
                assert options, (key, j)
                for move, continuation in options.items():
                    answers += 1
                    after = board.copy(stack=False)
                    after.push_uci(move)
                    if continuation is not None:
                        reply, target = continuation
                        replies += 1
                        after.push_uci(reply)
                        if target != -1:
                            states.append((target, after))
            assert len(seen) == len(puzzle["nodes"]), key
            # The first accepted move is also the hint. Following hints must
            # never cycle back to an earlier decision in a winning exercise.
            if puzzle["goal"] == "win":
                board, j = start.copy(), 0
                visited = {board.epd()}
                while j >= 0:
                    move, continuation = next(iter(puzzle["nodes"][j]["moves"].items()))
                    board.push_uci(move)
                    if continuation is None:
                        break
                    reply, j = continuation
                    board.push_uci(reply)
                    assert board.epd() not in visited, key
                    visited.add(board.epd())
assert checked == set(puzzles)
print(f"{len(checked)} starts, {decisions} decisions, {answers} answers, {replies} replies")

# Exercise all rendered paths, including supplementary examples without a book line.
commentary_source = Path(__file__).with_name("data").joinpath("endgames-commentary.js").read_text()
commentary = json.loads(commentary_source.split(" = ", 1)[1].rstrip(";\n"))
assert len(commentary["ideas"]) == len(books) and all(commentary["ideas"])
annotated = examples_added = contrasts = 0
figure_keys = set()
for book in books:
    for i, fig in enumerate(book["figs"], 1):
        for swapped in range(2 if fig.get("switch") else 1):
            key = f"{book['n']}.{i}" + ("s" if swapped else "")
            figure_keys.add(key)
            chapter = commentary["figures"][key]
            paths = [] if swapped else fig["lines"]
            assert ("demo" in chapter) == (not paths), key
            if not paths:
                examples_added += 1
                paths = [chapter["demo"]]
            assert len(chapter["paths"]) == len(paths)
            prefixes = {}
            for line, mapping in zip(paths, chapter["paths"]):
                board = chess.Board(fig["fen"])
                if swapped:
                    board.turn = not board.turn
                moves = line.split()
                assert moves and len(moves) == len(mapping), key
                for ply, (uci, index) in enumerate(zip(moves, mapping)):
                    assert 0 <= index < len(chapter["steps"])
                    prefix = (tuple(moves[:ply + 1]), tuple(moves[ply + 1:ply + 3]))
                    assert prefixes.setdefault(prefix, index) == index
                    note = chapter["steps"][index]
                    assert note["why"].strip() and note["san"] == board.san(board.parse_uci(uci)), (key, ply)
                    for square in note.get("focus", []):
                        chess.parse_square(square)
                    if "test" in note:
                        test = board.copy(stack=False)
                        if note["alt"] == "续着":
                            test.push_uci(uci)
                        else:
                            assert note["test"][0] != uci and note["result"] != note["score"]
                        assert note["test"]
                        for variation_move in note["test"]:
                            test.push_uci(variation_move)
                        contrasts += 1
                    board.push_uci(uci)
                    annotated += 1
            assert len(prefixes) == len(chapter["steps"]) == len(set(prefixes.values()))
assert figure_keys == set(commentary["figures"])
print(f"{annotated} annotated plies, {examples_added} supplemental lines, {contrasts} analysis samples")
