/* =========================================================
   Browser Stockfish 18 Lite Single-Threaded WASM Controller
   Runs 100% client-side in a Web Worker (no COOP/COEP needed,
   works natively on GitHub Pages / Cloudflare Pages / Netlify).
   ========================================================= */

(function () {
  "use strict";

  const WORKER_URL = "vendor/stockfish/stockfish-18-lite-single.js";

  class BrowserStockfishEngine {
    constructor() {
      this.worker = null;
      this.ready = false;
      this.loading = false;
      this.failed = false;
      this.engineName = "Stockfish 18";
      this.statusListeners = new Set();

      this.initPromise = null;
      this.activeJob = null;   // { id, fen, depth, multipv, turn, linesMap, onUpdate, resolve, lastEmit }
      this.pendingJob = null;  // newest request waiting for the old search to finish
      this.jobSeq = 0;
    }

    onStatus(cb) {
      this.statusListeners.add(cb);
    }

    _emitStatus(status, detail) {
      for (const cb of this.statusListeners) {
        try {
          cb(status, detail);
        } catch (_) {}
      }
    }

    init() {
      if (this.ready) return Promise.resolve(true);
      if (this.failed) return Promise.resolve(false);
      if (this.initPromise) return this.initPromise;

      // Browsers block Web Workers over file:// protocol
      if (window.location.protocol === "file:" || typeof Worker === "undefined") {
        this.failed = true;
        this._emitStatus("unavailable", "file-protocol");
        return Promise.resolve(false);
      }

      this.loading = true;
      this._emitStatus("loading", this.engineName);

      this.initPromise = new Promise((resolve) => {
        try {
          const worker = new Worker(WORKER_URL);
          this.worker = worker;

          this.finishInit = resolve;
          let uciOk = false;

          worker.onerror = (err) => {
            if (worker !== this.worker) return;
            this.reset();
            this.failed = true;
            this._emitStatus("error", err && err.message ? err.message : "worker error");
          };

          worker.onmessage = (evt) => {
            if (worker !== this.worker) return;
            const line = typeof evt.data === "string" ? evt.data.trim() : "";
            if (!line) return;

            if (!this.ready) {
              if (line.startsWith("id name ")) {
                const rawName = line.slice(8).trim();
                this.engineName = rawName.includes("Stockfish") ? "Stockfish 18" : rawName;
              } else if (line === "uciok") {
                uciOk = true;
                worker.postMessage("setoption name MultiPV value 3");
                worker.postMessage("setoption name Hash value 32");
                worker.postMessage("isready");
              } else if (line === "readyok" && uciOk) {
                this.finishInit = null;
                this.ready = true;
                this.loading = false;
                this._emitStatus("ready", this.engineName);
                resolve(true);
              }
              return;
            }

            this._handleUciLine(line);
          };

          worker.postMessage("uci");
        } catch (err) {
          this.loading = false;
          this.failed = true;
          this._emitStatus("error", err && err.message ? err.message : "init failed");
          resolve(false);
        }
      });

      return this.initPromise;
    }

    // A failed or stalled WASM download can be retried without reloading the book.
    reset() {
      this.worker?.terminate();
      this.worker = null;
      this.stop();
      this.finishInit?.(false);
      this.finishInit = null;
      this.initPromise = null;
      this.activeJob = null;
      this.failed = this.ready = this.loading = false;
    }

    stop() {
      this.jobSeq++;
      // A UCI engine may reply readyok while still searching. Keep the old
      // job until its bestmove arrives, so it cannot finish the next search.
      if (this.activeJob && !this.activeJob.cancelled) {
        this.activeJob.cancelled = true;
        this.activeJob.resolve(null);
        this.worker?.postMessage("stop");
      }
      this.pendingJob?.resolve(null);
      this.pendingJob = null;
    }

    analyze(fen, depth = 16, multipv = 3, onUpdate = null) {
      const { Chess, parseFen } = window.ChessLib;
      const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();

      // Handle terminal positions synchronously without waking Stockfish
      if (pos.isEnd()) {
        const isMate = pos.isCheckmate();
        const ev = isMate
          ? {
              depth: 0,
              scoreCp: pos.turn === "white" ? -10000 : 10000,
              mate: 0,
              mateWinner: pos.turn === "white" ? "black" : "white",
              lines: [],
              source: this.engineName + " (浏览器)",
            }
          : {
              depth: 0,
              scoreCp: 0,
              mate: null,
              lines: [],
              source: this.engineName + " (浏览器)",
            };
        if (onUpdate) onUpdate(ev, true);
        return Promise.resolve(ev);
      }

      this.stop();
      const jobId = this.jobSeq;
      // Cap depth slightly for single-threaded browser responsiveness
      const targetDepth = Math.max(10, Math.min(20, Number(depth) || 16));
      const targetMultiPv = Math.max(1, Math.min(3, Number(multipv) || 3));

      return new Promise(async (resolve) => {
        const ok = await this.init();
        if (!ok || jobId !== this.jobSeq) {
          resolve(null);
          return;
        }

        const job = {
          id: jobId,
          fen,
          depth: targetDepth,
          multipv: targetMultiPv,
          turn: pos.turn,
          linesMap: new Map(),
          onUpdate,
          resolve,
          lastEmit: 0,
          cancelled: false,
        };

        this.pendingJob = job;
        if (!this.activeJob) this._startPendingJob();
      });
    }

    _startPendingJob() {
      const job = this.pendingJob;
      this.pendingJob = null;
      if (!job || job.id !== this.jobSeq) return;

      this.activeJob = job;
      this.worker.postMessage(`setoption name MultiPV value ${job.multipv}`);
      this.worker.postMessage(`position fen ${job.fen}`);
      this.worker.postMessage(`go depth ${job.depth}`);
    }

    _handleUciLine(line) {
      const job = this.activeJob;
      if (!job) return;
      if (job.cancelled) {
        if (line.startsWith("bestmove")) {
          this.activeJob = null;
          this._startPendingJob();
        }
        return;
      }

      if (line.startsWith("info ") && line.includes(" pv ")) {
        const parsed = this._parseInfoLine(line, job.fen, job.turn);
        if (!parsed) return;
        job.linesMap.set(parsed.multipv, parsed);

        const now = performance.now();
        if (parsed.depth >= 6 && now - job.lastEmit > 140) {
          job.lastEmit = now;
          const snapshot = this._buildResult(job);
          if (snapshot && job.onUpdate) {
            job.onUpdate(snapshot, false);
          }
        }
      } else if (line.startsWith("bestmove")) {
        const finalResult = this._buildResult(job);
        this.activeJob = null;
        if (finalResult && job.onUpdate) {
          job.onUpdate(finalResult, true);
        }
        job.resolve(finalResult);
      }
    }

    _parseInfoLine(line, fen, turn) {
      // Skip upperbound/lowerbound partial Aspiration Window updates
      if (line.includes("upperbound") || line.includes("lowerbound")) return null;

      const depthMatch = line.match(/\bdepth (\d+)/);
      const mpvMatch = line.match(/\bmultipv (\d+)/);
      const scoreMatch = line.match(/\bscore (cp|mate) (-?\d+)/);
      const pvMatch = line.match(/\bpv (.+)$/);

      if (!depthMatch || !scoreMatch || !pvMatch) return null;

      const depth = parseInt(depthMatch[1], 10);
      const multipv = mpvMatch ? parseInt(mpvMatch[1], 10) : 1;
      const scoreType = scoreMatch[1];
      const rawVal = parseInt(scoreMatch[2], 10);

      // UCI scores are side-to-move perspective -> convert to White perspective
      const sign = turn === "white" ? 1 : -1;
      let scoreCp = 0;
      let mate = null;

      if (scoreType === "cp") {
        scoreCp = rawVal * sign;
      } else {
        mate = rawVal * sign;
        scoreCp = mate > 0 ? 10000 : -10000;
      }

      const { Chess, parseFen, parseUci, makeSan } = window.ChessLib;
      const tmp = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
      const ucis = pvMatch[1].trim().split(/\s+/).slice(0, 8);
      const pvMoves = [];

      for (const u of ucis) {
        const mv = parseUci(u);
        if (!mv || !tmp.isLegal(mv)) break;
        pvMoves.push({
          san: makeSan(tmp, mv),
          uci: u,
          moveNumber: tmp.fullmoves,
          side: tmp.turn,
        });
        tmp.play(mv);
      }

      if (!pvMoves.length) return null;

      return {
        multipv,
        depth,
        scoreCp,
        mate,
        pv: pvMoves,
      };
    }

    _buildResult(job) {
      if (!job.linesMap.size) return null;
      const lines = Array.from(job.linesMap.values()).sort((a, b) => a.multipv - b.multipv);
      const top = lines[0];
      return {
        depth: top.depth,
        scoreCp: top.scoreCp,
        mate: top.mate,
        lines,
        source: this.engineName + " (浏览器)",
      };
    }
  }

  window.BrowserStockfish = new BrowserStockfishEngine();
})();
