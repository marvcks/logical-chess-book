"""Replay the published Fischer reader, including every linked variation and engine PV."""

import json
from collections import Counter

from verify_games import DATA, verify

ROOT = DATA / "fischer"


def main():
    catalog = json.loads((ROOT / "catalog.js").read_text().split("0, ", 1)[1].removesuffix(");\n"))
    entries = [g for section in catalog["chapters"] for g in section["games"]]
    assert len(entries) == catalog["readyCount"] == catalog["totalCount"] == 60
    pages = 13
    totals = Counter()
    for n, entry in enumerate(entries, 1):
        gid = f"game{n:02}"
        source = (ROOT / f"{gid}.js").read_text()
        g = json.loads(source.split(f".{gid} = ", 1)[1].strip().removesuffix(";"))
        assert g["bookId"] == catalog["id"] == "fischer"
        assert g["id"] == entry["id"] == gid and g["gameNumber"] == entry["num"] == n
        assert g["title"].endswith(entry["title"])
        assert g["pages"][0] == pages
        pages = g["pages"][1] + 1
        assert g["moves"][g["focus"] - 1]["blocks"][0]["text"].startswith("**")
        assert g["preDepth"] == 15 and g["variations"]
        for v in g["variations"].values():
            i = v["anchorPly"]
            assert i == len(g["moves"]) or v["steps"][0]["uci"] != g["moves"][i]["uci"]
            if "diagramStep" in v:
                assert v["steps"][v["diagramStep"]]["san"] == "h8=Q"
                assert n == 39 and v["diagramPage"] == 252
        for item in [*g["moves"], *g["variations"].values()]:
            if "diagramPage" in item:
                assert g["pages"][0] <= item["diagramPage"] < pages
                totals["diagrams"] += 1
        totals["plies"] += len(g["moves"])
        totals["lines"] += len(g["variations"])
        totals["evaluations"] += len(g["engineEvals"])
        totals["draw" if g["result"] == "1/2-1/2" else
               "win" if (g["white"] == "菲舍尔") == (g["result"] == "1-0") else "loss"] += 1
        try:
            verify(g, require_all_notes=False, min_depth=15)
        except Exception as exc:
            raise ValueError(gid) from exc
    assert pages == 381 and totals["diagrams"] == 251 and totals["plies"] == 4730
    assert (totals["win"], totals["draw"], totals["loss"]) == (48, 9, 3)
    print("60 games", dict(totals))


if __name__ == "__main__":
    main()
