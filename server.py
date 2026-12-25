#!/usr/bin/env python3
"""
Local Interactive Chess Book Server with Live Stockfish 19 Engine Analysis.

Usage:
    python3 server.py [--port 8765]

Serves static files from interactive-book/ and provides:
  - GET  /api/health   -> Engine availability & version
  - POST /api/analyze  -> Live Stockfish MultiPV analysis for any FEN
"""

import argparse
import functools
import json
import os
import threading
from collections import OrderedDict
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import chess
import chess.engine

ROOT_DIR = Path(__file__).resolve().parent
STOCKFISH_PATH = os.environ.get("STOCKFISH_PATH", "/opt/homebrew/bin/stockfish")


class StockfishService:
    def __init__(self, path: str, max_cache: int = 512):
        self.path = path
        self.lock = threading.Lock()
        self.cache: OrderedDict[tuple, dict] = OrderedDict()
        self.max_cache = max_cache
        self.engine = chess.engine.SimpleEngine.popen_uci(path)
        self.engine.configure({"Threads": 2, "Hash": 128})
        self.engine_name = self.engine.id.get("name", "Stockfish")

    def analyze(self, fen: str, depth: int = 18, multipv: int = 3) -> dict:
        depth = max(8, min(24, int(depth)))
        multipv = max(1, min(5, int(multipv)))
        key = (fen, depth, multipv)

        with self.lock:
            if key in self.cache:
                self.cache.move_to_end(key)
                return self.cache[key]

            board = chess.Board(fen)
            if board.is_game_over():
                if board.is_checkmate():
                    result = {
                        "depth": 0,
                        "scoreCp": -10000 if board.turn == chess.WHITE else 10000,
                        "mate": 0,
                        "mateWinner": "black" if board.turn == chess.WHITE else "white",
                        "lines": [],
                        "source": self.engine_name,
                    }
                else:
                    result = {
                        "depth": 0,
                        "scoreCp": 0,
                        "mate": None,
                        "lines": [],
                        "source": self.engine_name,
                    }
            else:
                infos = self.engine.analyse(
                    board,
                    chess.engine.Limit(depth=depth, time=2.5),
                    multipv=multipv,
                )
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
                    for mv in pv[:10]:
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
                result = {
                    "depth": top["depth"],
                    "scoreCp": top["scoreCp"],
                    "mate": top["mate"],
                    "lines": lines,
                    "source": self.engine_name,
                }

            self.cache[key] = result
            if len(self.cache) > self.max_cache:
                self.cache.popitem(last=False)
            return result

    def close(self):
        with self.lock:
            try:
                self.engine.quit()
            except Exception:
                pass


class ChessBookHandler(SimpleHTTPRequestHandler):
    engine_service: StockfishService = None  # injected

    def log_message(self, format, *args):
        # Keep terminal clean except errors
        pass

    def _send_json(self, payload: dict, status: int = 200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/health":
            self._send_json(
                {
                    "ok": self.engine_service is not None,
                    "engine": self.engine_service.engine_name if self.engine_service else None,
                }
            )
            return
        super().do_GET()

    def do_POST(self):
        if self.path == "/api/analyze":
            if not self.engine_service:
                self._send_json({"error": "Stockfish engine unavailable"}, 503)
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length)
                req = json.loads(raw.decode("utf-8"))
                fen = req["fen"]
                depth = req.get("depth", 18)
                multipv = req.get("multipv", 3)
                result = self.engine_service.analyze(fen, depth=depth, multipv=multipv)
                self._send_json(result)
            except Exception as exc:
                self._send_json({"error": str(exc)}, 400)
            return
        self._send_json({"error": "Not found"}, 404)


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True


def main():
    parser = argparse.ArgumentParser(description="Interactive Chess Book Server")
    parser.add_argument("--port", type=int, default=8788)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()

    service = None
    if Path(STOCKFISH_PATH).exists():
        service = StockfishService(STOCKFISH_PATH)
        print(f"[Engine] Connected: {service.engine_name} ({STOCKFISH_PATH})")
    else:
        print(f"[Engine] Warning: Stockfish not found at {STOCKFISH_PATH}")

    ChessBookHandler.engine_service = service
    handler = functools.partial(ChessBookHandler, directory=str(ROOT_DIR))
    server = ReusableThreadingHTTPServer((args.host, args.port), handler)
    print(f"[Server] Interactive Chess Book running at http://{args.host}:{args.port}/")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
    finally:
        server.server_close()
        if service:
            service.close()


if __name__ == "__main__":
    main()
