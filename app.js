/* =========================================================
   Interactive Chess Book App (Chessground + chessops + Stockfish)
   ========================================================= */

(function () {
  "use strict";

  const {
    Chessground,
    Chess,
    parseFen,
    makeFen,
    parseSan,
    makeSan,
    chessgroundDests,
    parseUci,
    makeUci,
    parseSquare,
    makeSquare,
  } = window.ChessLib;

  const game = window.CHESS_BOOK_GAMES && window.CHESS_BOOK_GAMES.game01;
  if (!game) {
    document.body.innerHTML = "<p style='padding:32px'>未能加载对局数据 (data/game01.js)。</p>";
    return;
  }

  // ==================== State ====================
  const state = {
    mode: "main", // 'main' | 'variation' | 'free'
    mainPly: 0,   // 0..game.moves.length
    // Book variation state
    varId: null,
    varStep: 0,   // 0..variation.steps.length - 1
    // Free analysis state (user moves or clicked engine PV lines)
    freeOriginLabel: "",
    freeOriginFen: null,
    freeSteps: [], // [{ san, uci, from, to, fen, moveNumber, side, check }]
    freeIndex: -1, // -1 means at freeOriginFen; >=0 means after freeSteps[freeIndex]
    // Display preferences
    orientation: "white",
    showBookArrows: true,
    showEngineArrow: true,
    showEvalBar: true,
    engineEnabled: true,
    engineDepth: 18,
    soundEnabled: true,
    autoPlayTimer: null,
    // Engine runtime
    localEngineAvailable: false,
    evalCache: new Map(), // key: `${fen}|${depth}` or `pre:${fen}` -> evalObj
    currentEval: null,
    analyzeAbort: null,
    hoverShapes: [],
  };

  // Seed eval cache with precomputed Stockfish 19 depth-18 evaluations
  if (game.engineEvals) {
    for (const [fen, ev] of Object.entries(game.engineEvals)) {
      state.evalCache.set(`pre:${fen}`, ev);
    }
  }

  // ==================== DOM References ====================
  const el = {
    board: document.getElementById("chessboard"),
    evalBarWrap: document.getElementById("eval-bar-wrap"),
    evalBar: document.getElementById("eval-bar"),
    evalBarWhite: document.getElementById("eval-bar-white"),
    evalLabelTop: document.getElementById("eval-label-top"),
    evalLabelBottom: document.getElementById("eval-label-bottom"),
    topName: document.getElementById("top-name"),
    bottomName: document.getElementById("bottom-name"),
    topDot: document.getElementById("top-dot"),
    bottomDot: document.getElementById("bottom-dot"),
    topTurn: document.getElementById("top-turn"),
    bottomTurn: document.getElementById("bottom-turn"),
    topMaterial: document.getElementById("top-material"),
    bottomMaterial: document.getElementById("bottom-material"),
    branchBanner: document.getElementById("branch-banner"),
    branchTag: document.getElementById("branch-tag"),
    branchDesc: document.getElementById("branch-desc"),
    branchMoves: document.getElementById("branch-moves"),
    btnBranchBack: document.getElementById("btn-branch-back"),
    btnReturnMain: document.getElementById("btn-return-main"),
    btnFirst: document.getElementById("btn-first"),
    btnPrev: document.getElementById("btn-prev"),
    btnPlay: document.getElementById("btn-play"),
    btnNext: document.getElementById("btn-next"),
    btnLast: document.getElementById("btn-last"),
    btnFlip: document.getElementById("btn-flip"),
    btnSound: document.getElementById("btn-sound"),
    toggleBookArrows: document.getElementById("toggle-book-arrows"),
    toggleEngineArrow: document.getElementById("toggle-engine-arrow"),
    toggleEvalBar: document.getElementById("toggle-eval-bar"),
    toggleInlineEval: document.getElementById("toggle-inline-eval"),
    engineEnabled: document.getElementById("engine-enabled"),
    engineDepthSelect: document.getElementById("engine-depth-select"),
    engineScoreBig: document.getElementById("engine-score-big"),
    engineDepthBadge: document.getElementById("engine-depth-badge"),
    engineSpinner: document.getElementById("engine-spinner"),
    engineLines: document.getElementById("engine-lines"),
    engineOfflineTip: document.getElementById("engine-offline-tip"),
    engineStatusPill: document.getElementById("engine-status-pill"),
    engineStatusText: document.getElementById("engine-status-text"),
    btnReanalyze: document.getElementById("btn-reanalyze"),
    evalChartWrap: document.getElementById("eval-chart-wrap"),
    chartPlyLabel: document.getElementById("chart-ply-label"),
    bookContent: document.getElementById("book-content"),
    pgnGrid: document.getElementById("pgn-grid"),
    currentFenCode: document.getElementById("current-fen-code"),
    btnCopyFen: document.getElementById("btn-copy-fen"),
    btnCopyPgn: document.getElementById("btn-copy-pgn"),
    btnLichessOpen: document.getElementById("btn-lichess-open"),
    promoOverlay: document.getElementById("promo-overlay"),
    promoChoices: document.getElementById("promo-choices"),
    tocToggle: document.getElementById("toc-toggle"),
    tocClose: document.getElementById("toc-close"),
    tocDrawer: document.getElementById("toc-drawer"),
    tocBackdrop: document.getElementById("toc-backdrop"),
    tocList: document.getElementById("toc-list"),
    btnHelp: document.getElementById("btn-help"),
    helpModal: document.getElementById("help-modal"),
    helpClose: document.getElementById("help-close"),
    toast: document.getElementById("toast"),
  };

  // ==================== Sound Synthesizer (Web Audio) ====================
  let audioCtx = null;
  function playMoveSound(kind = "move") {
    if (!state.soundEnabled) return;
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx.state === "suspended") audioCtx.resume();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      if (kind === "capture") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(95, now + 0.065);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      } else if (kind === "check") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.11);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(175, now);
        osc.frequency.exponentialRampToValueAtTime(82, now + 0.055);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      }

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } catch (_) {}
  }

  // ==================== Helpers ====================
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.toast.hidden = true;
    }, 2000);
  }

  function posFromFen(fen) {
    const setup = parseFen(fen).unwrap();
    return Chess.fromSetup(setup).unwrap();
  }

  function formatEval(ev) {
    if (!ev) return "—";
    if (ev.mate !== null && ev.mate !== undefined) {
      if (ev.mate === 0) {
        return ev.mateWinner === "white" ? "1-0" : "0-1";
      }
      return (ev.mate > 0 ? "+M" : "-M") + Math.abs(ev.mate);
    }
    const val = (ev.scoreCp || 0) / 100;
    return (val > 0 ? "+" : "") + val.toFixed(1);
  }

  function evalToWhitePct(ev) {
    if (!ev) return 50;
    if (ev.mate !== null && ev.mate !== undefined) {
      if (ev.mate === 0) return ev.mateWinner === "white" ? 100 : 0;
      return ev.mate > 0 ? 98 : 2;
    }
    const cp = ev.scoreCp || 0;
    const pct = 50 + 50 * (2 / (1 + Math.exp(-0.0038 * cp)) - 1);
    return Math.max(4, Math.min(96, pct));
  }

  function currentPositionInfo() {
    if (state.mode === "main") {
      if (state.mainPly === 0) {
        return {
          fen: game.initialFen,
          lastMove: undefined,
          bookShapes: [],
          turn: "white",
          check: false,
        };
      }
      const mv = game.moves[state.mainPly - 1];
      return {
        fen: mv.fen,
        lastMove: [mv.from, mv.to],
        bookShapes: mv.shapes || [],
        turn: mv.turn,
        check: mv.check,
      };
    }

    if (state.mode === "variation") {
      const v = game.variations[state.varId];
      const st = v.steps[state.varStep];
      return {
        fen: st.fen,
        lastMove: [st.from, st.to],
        bookShapes: [],
        turn: st.turn,
        check: st.check,
      };
    }

    // Free exploration mode
    if (state.freeIndex < 0) {
      const pos = posFromFen(state.freeOriginFen);
      return {
        fen: state.freeOriginFen,
        lastMove: undefined,
        bookShapes: [],
        turn: pos.turn,
        check: pos.isCheck(),
      };
    }
    const st = state.freeSteps[state.freeIndex];
    return {
      fen: st.fen,
      lastMove: [st.from, st.to],
      bookShapes: [],
      turn: st.turn,
      check: st.check,
    };
  }

  function computeMaterial(fen) {
    const piecePart = fen.split(" ")[0];
    const start = { P: 8, N: 2, B: 2, R: 2, Q: 1, p: 8, n: 2, b: 2, r: 2, q: 1 };
    const counts = { P: 0, N: 0, B: 0, R: 0, Q: 0, p: 0, n: 0, b: 0, r: 0, q: 0 };
    for (const ch of piecePart) {
      if (ch in counts) counts[ch]++;
    }
    const val = { q: 9, r: 5, b: 3, n: 3, p: 1 };
    const wScore = counts.Q * 9 + counts.R * 5 + counts.B * 3 + counts.N * 3 + counts.P;
    const bScore = counts.q * 9 + counts.r * 5 + counts.b * 3 + counts.n * 3 + counts.p;

    const glyphsW = { q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
    const glyphsB = { Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙" };

    // Captured by White = missing Black pieces
    let capByWhite = "";
    for (const k of ["q", "r", "b", "n", "p"]) {
      const diff = Math.max(0, start[k] - counts[k]);
      capByWhite += glyphsW[k].repeat(diff);
    }
    // Captured by Black = missing White pieces
    let capByBlack = "";
    for (const k of ["Q", "R", "B", "N", "P"]) {
      const diff = Math.max(0, start[k] - counts[k]);
      capByBlack += glyphsB[k].repeat(diff);
    }

    return {
      whiteCaptured: capByWhite,
      blackCaptured: capByBlack,
      whiteAdv: wScore - bScore,
      blackAdv: bScore - wScore,
    };
  }

  // ==================== Chessground Setup ====================
  const cg = Chessground(el.board, {
    fen: game.initialFen,
    orientation: "white",
    coordinates: true,
    animation: { enabled: true, duration: 220 },
    highlight: { lastMove: true, check: true },
    movable: {
      free: false,
      color: "both",
      showDests: true,
      events: {
        after: handleBoardMove,
      },
    },
    drawable: {
      enabled: true,
      visible: true,
    },
  });

  // Tune brush colors for warm editorial readability
  const brushPalette = {
    green: { color: "#1d8a52", opacity: 0.78, lineWidth: 9 },
    red: { color: "#cf3529", opacity: 0.82, lineWidth: 9 },
    blue: { color: "#2167ad", opacity: 0.76, lineWidth: 9 },
    yellow: { color: "#d98218", opacity: 0.82, lineWidth: 9 },
    paleGreen: { color: "#1f9d63", opacity: 0.52, lineWidth: 11 },
  };
  for (const [k, cfg] of Object.entries(brushPalette)) {
    cg.state.drawable.brushes[k] = { key: k, ...cfg };
  }

  // ==================== Promotion & User Move Handling ====================
  function askPromotion(color) {
    return new Promise((resolve) => {
      const roles = [
        { role: "queen", glyph: color === "white" ? "♕" : "♛" },
        { role: "rook", glyph: color === "white" ? "♖" : "♜" },
        { role: "bishop", glyph: color === "white" ? "♗" : "♝" },
        { role: "knight", glyph: color === "white" ? "♘" : "♞" },
      ];
      el.promoChoices.innerHTML = "";
      roles.forEach((r) => {
        const btn = document.createElement("button");
        btn.className = "promo-btn";
        btn.textContent = r.glyph;
        btn.onclick = () => {
          el.promoOverlay.hidden = true;
          resolve(r.role);
        };
        el.promoChoices.appendChild(btn);
      });
      el.promoOverlay.hidden = false;
    });
  }

  async function handleBoardMove(orig, dest) {
    stopAutoPlay();
    const info = currentPositionInfo();
    const pos = posFromFen(info.fen);
    const fromSq = parseSquare(orig);
    const toSq = parseSquare(dest);
    const piece = pos.board.get(fromSq);

    let promotion = undefined;
    if (piece && piece.role === "pawn") {
      const destRank = dest[1];
      if ((piece.color === "white" && destRank === "8") || (piece.color === "black" && destRank === "1")) {
        promotion = await askPromotion(piece.color);
      }
    }

    const move = { from: fromSq, to: toSq, promotion };
    if (!pos.isLegal(move)) {
      renderBoard();
      return;
    }

    const isCapture = Boolean(pos.board.get(toSq)) || (piece && piece.role === "pawn" && orig[0] !== dest[0]);
    const san = makeSan(pos, move);
    const uci = makeUci(move);
    const moveNumber = pos.fullmoves;
    const side = pos.turn;

    pos.play(move);
    const newFen = makeFen(pos.toSetup());
    const isCheck = pos.isCheck();

    playMoveSound(isCheck ? "check" : isCapture ? "capture" : "move");

    // Check if the user happened to play the exact next mainline move!
    if (state.mode === "main" && state.mainPly < game.moves.length) {
      const nextMain = game.moves[state.mainPly];
      if (nextMain.uci === uci) {
        goToMainPly(state.mainPly + 1, { scroll: true, silent: true });
        return;
      }
    }

    // Check if user played the next step of current book variation!
    if (state.mode === "variation") {
      const v = game.variations[state.varId];
      if (state.varStep + 1 < v.steps.length && v.steps[state.varStep + 1].uci === uci) {
        state.varStep += 1;
        syncUI({ scrollBook: false });
        return;
      }
    }

    // Otherwise enter or continue Free Analysis branch
    const stepObj = {
      san,
      uci,
      from: orig,
      to: dest,
      fen: newFen,
      turn: pos.turn,
      moveNumber,
      side,
      check: isCheck,
    };

    if (state.mode !== "free") {
      let originLabel = "开局局面";
      if (state.mode === "main" && state.mainPly > 0) {
        const m = game.moves[state.mainPly - 1];
        originLabel = `从 ${m.moveNumber}${m.side === "white" ? "." : "..."}${m.san} 分支`;
      } else if (state.mode === "variation") {
        originLabel = `从变例继续拆解`;
      }
      state.mode = "free";
      state.freeOriginLabel = originLabel;
      state.freeOriginFen = info.fen;
      state.freeSteps = [stepObj];
      state.freeIndex = 0;
    } else {
      // Truncate forward history if branching from an earlier step in free mode
      state.freeSteps = state.freeSteps.slice(0, state.freeIndex + 1);
      state.freeSteps.push(stepObj);
      state.freeIndex = state.freeSteps.length - 1;
    }

    syncUI({ scrollBook: false });
  }

  // Play an engine PV line up to `clickIdx` from current position
  function playEngineLine(pvMoves, clickIdx) {
    stopAutoPlay();
    const info = currentPositionInfo();
    const pos = posFromFen(info.fen);

    const newSteps = [];
    for (let i = 0; i <= clickIdx && i < pvMoves.length; i++) {
      const uciMove = parseUci(pvMoves[i].uci);
      if (!uciMove || !pos.isLegal(uciMove)) break;
      const san = makeSan(pos, uciMove);
      const moveNumber = pos.fullmoves;
      const side = pos.turn;
      pos.play(uciMove);
      newSteps.push({
        san,
        uci: pvMoves[i].uci,
        from: pvMoves[i].uci.slice(0, 2),
        to: pvMoves[i].uci.slice(2, 4),
        fen: makeFen(pos.toSetup()),
        turn: pos.turn,
        moveNumber,
        side,
        check: pos.isCheck(),
      });
    }

    if (!newSteps.length) return;
    playMoveSound(newSteps[newSteps.length - 1].check ? "check" : "move");

    if (state.mode !== "free") {
      let originLabel = "引擎推演";
      if (state.mode === "main" && state.mainPly > 0) {
        const m = game.moves[state.mainPly - 1];
        originLabel = `引擎演练 · 从 ${m.moveNumber}${m.side === "white" ? "." : "..."}${m.san}`;
      }
      state.mode = "free";
      state.freeOriginLabel = originLabel;
      state.freeOriginFen = info.fen;
      state.freeSteps = newSteps;
      state.freeIndex = newSteps.length - 1;
    } else {
      state.freeSteps = state.freeSteps.slice(0, state.freeIndex + 1).concat(newSteps);
      state.freeIndex = state.freeSteps.length - 1;
    }

    syncUI({ scrollBook: false });
  }

  // ==================== Navigation Actions ====================
  function goToMainPly(ply, opts = {}) {
    const clamped = Math.max(0, Math.min(game.moves.length, ply));
    const prevPly = state.mainPly;
    state.mode = "main";
    state.mainPly = clamped;
    state.varId = null;
    state.freeSteps = [];
    state.freeIndex = -1;

    if (!opts.silent && clamped !== prevPly && clamped > 0) {
      const m = game.moves[clamped - 1];
      playMoveSound(m.check ? "check" : m.san.includes("x") ? "capture" : "move");
    }

    syncUI({ scrollBook: opts.scroll !== false });
  }

  function goToVariation(varId, stepIdx = 0) {
    stopAutoPlay();
    const v = game.variations[varId];
    if (!v || !v.steps.length) return;
    state.mode = "variation";
    state.mainPly = v.anchorPly;
    state.varId = varId;
    state.varStep = Math.max(0, Math.min(v.steps.length - 1, stepIdx));
    const st = v.steps[state.varStep];
    playMoveSound(st.check ? "check" : st.san.includes("x") ? "capture" : "move");
    syncUI({ scrollBook: false });
  }

  function stepBackward() {
    stopAutoPlay();
    if (state.mode === "variation") {
      if (state.varStep > 0) {
        state.varStep--;
        syncUI({ scrollBook: false });
      } else {
        goToMainPly(state.mainPly, { scroll: false });
      }
      return;
    }
    if (state.mode === "free") {
      if (state.freeIndex > 0) {
        state.freeIndex--;
        syncUI({ scrollBook: false });
      } else {
        goToMainPly(state.mainPly, { scroll: false });
      }
      return;
    }
    goToMainPly(state.mainPly - 1);
  }

  function stepForward() {
    if (state.mode === "variation") {
      const v = game.variations[state.varId];
      if (state.varStep < v.steps.length - 1) {
        state.varStep++;
        const st = v.steps[state.varStep];
        playMoveSound(st.check ? "check" : st.san.includes("x") ? "capture" : "move");
        syncUI({ scrollBook: false });
      }
      return;
    }
    if (state.mode === "free") {
      if (state.freeIndex < state.freeSteps.length - 1) {
        state.freeIndex++;
        const st = state.freeSteps[state.freeIndex];
        playMoveSound(st.check ? "check" : st.san.includes("x") ? "capture" : "move");
        syncUI({ scrollBook: false });
      }
      return;
    }
    if (state.mainPly < game.moves.length) {
      goToMainPly(state.mainPly + 1);
    } else {
      stopAutoPlay();
    }
  }

  function toggleAutoPlay() {
    if (state.autoPlayTimer) {
      stopAutoPlay();
      return;
    }
    if (state.mode !== "main") {
      goToMainPly(state.mainPly, { scroll: true, silent: true });
    }
    if (state.mainPly >= game.moves.length) {
      goToMainPly(0, { scroll: true, silent: true });
    }
    el.btnPlay.textContent = "⏸";
    el.btnPlay.classList.add("playing");
    state.autoPlayTimer = setInterval(() => {
      if (state.mainPly >= game.moves.length) {
        stopAutoPlay();
      } else {
        goToMainPly(state.mainPly + 1);
      }
    }, 1150);
  }

  function stopAutoPlay() {
    if (state.autoPlayTimer) {
      clearInterval(state.autoPlayTimer);
      state.autoPlayTimer = null;
    }
    el.btnPlay.textContent = "▶";
    el.btnPlay.classList.remove("playing");
  }

  // ==================== Board & Shapes Rendering ====================
  function renderBoard() {
    const info = currentPositionInfo();
    const pos = posFromFen(info.fen);
    const dests = chessgroundDests(pos);

    cg.set({
      fen: info.fen,
      orientation: state.orientation,
      turnColor: pos.turn,
      lastMove: info.lastMove,
      check: pos.isCheck() ? pos.turn : false,
      movable: {
        color: pos.turn,
        dests,
      },
    });

    renderShapes();
    renderPlayers(info.fen, pos.turn);
    renderBranchBanner();
    renderPgnActive(info.fen);
  }

  function renderShapes() {
    const info = currentPositionInfo();
    const shapes = [];

    if (state.showBookArrows && info.bookShapes && info.bookShapes.length) {
      for (const s of info.bookShapes) {
        shapes.push({ orig: s.orig, dest: s.dest, brush: s.brush || "green" });
      }
    }

    if (
      state.engineEnabled &&
      state.showEngineArrow &&
      state.currentEval &&
      state.currentEval.lines &&
      state.currentEval.lines.length &&
      state.currentEval.lines[0].pv &&
      state.currentEval.lines[0].pv.length
    ) {
      const bestUci = state.currentEval.lines[0].pv[0].uci;
      if (bestUci && bestUci.length >= 4) {
        shapes.push({
          orig: bestUci.slice(0, 2),
          dest: bestUci.slice(2, 4),
          brush: "paleGreen",
        });
      }
    }

    if (state.hoverShapes.length) {
      shapes.push(...state.hoverShapes);
    }

    cg.setAutoShapes(shapes);
  }

  function renderPlayers(fen, turn) {
    const mat = computeMaterial(fen);
    const topIsBlack = state.orientation === "white";

    el.topName.textContent = topIsBlack ? game.black : game.white;
    el.bottomName.textContent = topIsBlack ? game.white : game.black;

    el.topDot.className = "piece-dot " + (topIsBlack ? "black-dot" : "white-dot");
    el.bottomDot.className = "piece-dot " + (topIsBlack ? "white-dot" : "black-dot");

    el.topTurn.hidden = topIsBlack ? turn !== "black" : turn !== "white";
    el.bottomTurn.hidden = topIsBlack ? turn !== "white" : turn !== "black";

    const topCap = topIsBlack ? mat.blackCaptured : mat.whiteCaptured;
    const topAdv = topIsBlack ? mat.blackAdv : mat.whiteAdv;
    const botCap = topIsBlack ? mat.whiteCaptured : mat.blackCaptured;
    const botAdv = topIsBlack ? mat.whiteAdv : mat.blackAdv;

    el.topMaterial.innerHTML = `${topCap}${topAdv > 0 ? `<span class="material-adv">+${topAdv}</span>` : ""}`;
    el.bottomMaterial.innerHTML = `${botCap}${botAdv > 0 ? `<span class="material-adv">+${botAdv}</span>` : ""}`;
  }

  function renderBranchBanner() {
    if (state.mode === "main") {
      el.branchBanner.hidden = true;
      return;
    }

    el.branchBanner.hidden = false;
    el.branchMoves.innerHTML = "";

    if (state.mode === "variation") {
      const v = game.variations[state.varId];
      el.branchBanner.className = "branch-banner mode-variation";
      el.branchTag.textContent = "书本变例";
      el.branchDesc.textContent = v.label;

      v.steps.forEach((st, idx) => {
        const btn = document.createElement("button");
        btn.className = "branch-move-pill" + (idx === state.varStep ? " active" : "");
        const num = st.side === "white" ? `${st.moveNumber}.` : idx === 0 ? `${st.moveNumber}...` : "";
        btn.textContent = `${num}${st.san}`;
        btn.onclick = () => {
          state.varStep = idx;
          syncUI({ scrollBook: false });
        };
        el.branchMoves.appendChild(btn);
      });
    } else {
      el.branchBanner.className = "branch-banner mode-free";
      el.branchTag.textContent = "自由拆棋";
      el.branchDesc.textContent = state.freeOriginLabel;

      state.freeSteps.forEach((st, idx) => {
        const btn = document.createElement("button");
        btn.className = "branch-move-pill" + (idx === state.freeIndex ? " active" : "");
        const num = st.side === "white" ? `${st.moveNumber}.` : idx === 0 ? `${st.moveNumber}...` : "";
        btn.textContent = `${num}${st.san}`;
        btn.onclick = () => {
          state.freeIndex = idx;
          syncUI({ scrollBook: false });
        };
        el.branchMoves.appendChild(btn);
      });
    }
  }

  // ==================== Stockfish Engine Integration ====================
  const browserEngine = window.BrowserStockfish || null;

  if (browserEngine) {
    browserEngine.onStatus((status, detail) => {
      if (state.localEngineAvailable) return;
      if (status === "loading") {
        el.engineStatusPill.className = "status-pill status-cached";
        el.engineStatusText.textContent = "Stockfish 18 浏览器引擎加载中…";
      } else if (status === "ready") {
        el.engineStatusPill.className = "status-pill status-live";
        el.engineStatusText.textContent = `${detail || "Stockfish 18"} 浏览器引擎 · 实时拆棋`;
      } else {
        updateEngineStatusPill(false);
      }
    });
  }

  async function checkLocalEngine() {
    if (window.location.protocol === "file:") {
      updateEngineStatusPill(false);
      return;
    }

    const isLocalHost =
      window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost";

    if (isLocalHost) {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data.ok) {
            state.localEngineAvailable = true;
            updateEngineStatusPill(true, data.engine || "Stockfish 19");
            return;
          }
        }
      } catch (_) {}
    }

    // Static hosting (GitHub Pages / Cloudflare / etc.) -> boot Stockfish 18 WASM worker immediately!
    updateEngineStatusPill(false);
    if (browserEngine) {
      setTimeout(() => {
        if (!state.localEngineAvailable) {
          browserEngine.init();
        }
      }, isLocalHost ? 300 : 100);
    }
  }

  function updateEngineStatusPill(isLive, engineName = "Stockfish 19") {
    if (isLive) {
      el.engineStatusPill.className = "status-pill status-live";
      el.engineStatusText.textContent = `${engineName} 本地引擎 · 实时拆棋`;
    } else if (browserEngine && browserEngine.ready) {
      el.engineStatusPill.className = "status-pill status-live";
      el.engineStatusText.textContent = `${browserEngine.engineName} 浏览器引擎 · 实时拆棋`;
    } else {
      el.engineStatusPill.className = "status-pill status-cached";
      el.engineStatusText.textContent = "深度 18 预置引擎（支持自由摆棋）";
    }
  }

  async function requestEngineAnalysis(forceLive = false) {
    if (!state.engineEnabled) {
      if (browserEngine) browserEngine.stop();
      state.currentEval = null;
      renderEnginePanel(null);
      renderShapes();
      return;
    }

    const info = currentPositionInfo();
    const fen = info.fen;
    const depth = state.engineDepth;

    // Abort previous in-flight request
    if (state.analyzeAbort) {
      state.analyzeAbort.abort();
      state.analyzeAbort = null;
    }
    if (browserEngine) {
      browserEngine.stop();
    }

    // 1. Check live cache for exact depth
    const liveKey = `${fen}|${depth}`;
    if (!forceLive && state.evalCache.has(liveKey)) {
      state.currentEval = state.evalCache.get(liveKey);
      renderEnginePanel(state.currentEval, false);
      renderShapes();
      return;
    }

    // 2. Check precomputed book depth-18 cache (instant 0ms!)
    const preKey = `pre:${fen}`;
    if (!forceLive && depth <= 18 && state.evalCache.has(preKey)) {
      state.currentEval = state.evalCache.get(preKey);
      renderEnginePanel(state.currentEval, false);
      renderShapes();
      return;
    }

    // Show precomputed eval immediately while deeper analysis runs if available
    if (state.evalCache.has(preKey)) {
      state.currentEval = state.evalCache.get(preKey);
      renderEnginePanel(state.currentEval, true);
      renderShapes();
    } else {
      renderEnginePanel(null, true);
    }

    // 3. Query local Stockfish 19 server if connected
    if (state.localEngineAvailable) {
      const controller = new AbortController();
      state.analyzeAbort = controller;
      try {
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fen, depth, multipv: 3 }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Engine API error");
        const ev = await res.json();
        state.evalCache.set(liveKey, ev);
        if (currentPositionInfo().fen === fen) {
          state.currentEval = ev;
          renderEnginePanel(ev, false);
          renderShapes();
        }
        return;
      } catch (err) {
        if (err.name === "AbortError") return;
      }
    }

    // 4. Built-in Browser Stockfish 18 WASM Web Worker (works 100% on GitHub Pages!)
    if (browserEngine && !browserEngine.failed && window.location.protocol !== "file:") {
      const browserDepth = Math.min(depth, 18);
      const finalEv = await browserEngine.analyze(fen, browserDepth, 3, (ev, isFinal) => {
        if (currentPositionInfo().fen !== fen) return;
        state.currentEval = ev;
        renderEnginePanel(ev, !isFinal);
        renderShapes();
      });
      if (finalEv) {
        state.evalCache.set(liveKey, finalEv);
        if (currentPositionInfo().fen === fen) {
          state.currentEval = finalEv;
          renderEnginePanel(finalEv, false);
          renderShapes();
        }
        return;
      }
    }

    // 5. Fallback: Lichess Cloud Eval API when opened via file:// or worker unavailable
    try {
      const controller = new AbortController();
      state.analyzeAbort = controller;
      const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=3`;
      const res = await fetch(url, { signal: controller.signal });
      if (res.ok) {
        const cloud = await res.json();
        if (cloud.pvs && cloud.pvs.length) {
          const pos = posFromFen(fen);
          const lines = cloud.pvs.map((pvObj, idx) => {
            const tmp = pos.clone();
            const pvMoves = [];
            const ucis = (pvObj.moves || "").split(" ").filter(Boolean).slice(0, 8);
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
            return {
              multipv: idx + 1,
              depth: cloud.depth || 20,
              scoreCp: pvObj.cp ?? (pvObj.mate > 0 ? 10000 : -10000),
              mate: pvObj.mate ?? null,
              pv: pvMoves,
            };
          });
          const ev = {
            depth: cloud.depth || 20,
            scoreCp: lines[0].scoreCp,
            mate: lines[0].mate,
            lines,
            source: "Lichess Cloud",
          };
          state.evalCache.set(liveKey, ev);
          if (currentPositionInfo().fen === fen) {
            state.currentEval = ev;
            renderEnginePanel(ev, false);
            renderShapes();
          }
          return;
        }
      }
    } catch (_) {}

    // Offline & custom off-book position
    if (currentPositionInfo().fen === fen) {
      state.currentEval = null;
      renderEnginePanel(null, false, true);
      renderShapes();
    }
  }

  function renderEnginePanel(ev, isLoading = false, showOfflineHint = false) {
    el.engineSpinner.hidden = !isLoading;
    el.engineOfflineTip.hidden = true;

    // Eval Bar
    el.evalBarWrap.classList.toggle("hidden-bar", !state.showEvalBar);
    el.evalBar.classList.toggle("flipped", state.orientation === "black");

    if (!state.engineEnabled) {
      el.engineScoreBig.textContent = "已关闭";
      el.engineScoreBig.className = "engine-score-big";
      el.engineDepthBadge.textContent = "";
      el.engineLines.innerHTML = `<div class="engine-muted-msg">引擎分析已暂停，开启左上角开关可随时拆棋。</div>`;
      return;
    }

    if (!ev) {
      el.engineScoreBig.textContent = isLoading ? "计算中" : "—";
      el.engineScoreBig.className = "engine-score-big";
      el.engineDepthBadge.textContent = isLoading ? `目标深度 ${state.engineDepth}` : "";
      el.engineLines.innerHTML = isLoading
        ? `<div class="engine-muted-msg">正在调用 Stockfish 分析当前局面…</div>`
        : `<div class="engine-muted-msg">当前为书外自定义局面。</div>`;
      if (showOfflineHint) {
        el.engineOfflineTip.hidden = false;
        el.engineOfflineTip.innerHTML =
          `💡 要对任意自定义局面启用本地 <strong>Stockfish 19</strong> 实时拆棋，请在终端运行 <code>python3 server.py</code> 后访问 <code>http://127.0.0.1:8788</code>。`;
      }
      return;
    }

    const scoreStr = formatEval(ev);
    const whitePct = evalToWhitePct(ev);
    const isWhiteAdv = (ev.mate !== null && ev.mate !== undefined) ? (ev.mate > 0 || ev.mateWinner === "white") : (ev.scoreCp >= 0);

    el.evalBarWhite.style.height = `${whitePct}%`;
    if (state.orientation === "white") {
      el.evalLabelBottom.textContent = isWhiteAdv ? scoreStr : "";
      el.evalLabelTop.textContent = isWhiteAdv ? "" : scoreStr;
    } else {
      el.evalLabelTop.textContent = isWhiteAdv ? scoreStr : "";
      el.evalLabelBottom.textContent = isWhiteAdv ? "" : scoreStr;
    }

    el.engineScoreBig.textContent = scoreStr;
    el.engineScoreBig.className = "engine-score-big " + (isWhiteAdv ? "white-adv" : "black-adv");
    el.engineDepthBadge.textContent = ev.mate === 0
      ? "将杀终局"
      : `${ev.source ? ev.source + " · " : ""}深度 ${ev.depth || state.engineDepth}`;

    el.engineLines.innerHTML = "";
    if (!ev.lines || !ev.lines.length) {
      el.engineLines.innerHTML = `<div class="engine-muted-msg">当前局面已结束（无合法着法）。</div>`;
      return;
    }

    ev.lines.forEach((line) => {
      const row = document.createElement("div");
      row.className = "engine-line";

      const scoreBadge = document.createElement("span");
      const neg = (line.mate !== null && line.mate !== undefined) ? line.mate < 0 : (line.scoreCp || 0) < 0;
      scoreBadge.className = "pv-score" + (neg ? " neg" : "");
      scoreBadge.textContent = formatEval(line);
      row.appendChild(scoreBadge);

      const movesWrap = document.createElement("div");
      movesWrap.className = "pv-moves";

      line.pv.forEach((mv, idx) => {
        const btn = document.createElement("button");
        btn.className = "pv-move-btn";
        const prefix =
          mv.side === "white" ? `${mv.moveNumber}.` : idx === 0 ? `${mv.moveNumber}...` : "";
        btn.textContent = `${prefix}${mv.san}`;
        btn.title = "点击直接在棋盘上摆出引擎推演到这一步";
        btn.onclick = () => playEngineLine(line.pv, idx);
        movesWrap.appendChild(btn);
      });

      row.appendChild(movesWrap);
      el.engineLines.appendChild(row);
    });
  }

  // ==================== Advantage Sparkline Chart ====================
  function renderEvalChart() {
    const total = game.moves.length;
    const pts = [];
    for (let i = 0; i <= total; i++) {
      const fen = i === 0 ? game.initialFen : game.moves[i - 1].fen;
      const ev = state.evalCache.get(`pre:${fen}`);
      const pct = evalToWhitePct(ev);
      pts.push({ ply: i, pct, ev });
    }

    const W = 500;
    const H = 62;
    const coords = pts.map((p, idx) => {
      const x = (idx / total) * W;
      const y = ((100 - p.pct) / 100) * H;
      return [x, y];
    });

    const lineD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(" ");
    const areaD = `${lineD} L${W},${H} L0,${H} Z`;
    const curX = ((state.mainPly / total) * W).toFixed(1);

    el.evalChartWrap.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <path d="${areaD}" fill="#f6f0e4" />
        <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="rgba(184,59,42,0.35)" stroke-dasharray="3,3" stroke-width="1" />
        <path d="${lineD}" fill="none" stroke="#8a7a64" stroke-width="1.4" />
        <line x1="${curX}" y1="0" x2="${curX}" y2="${H}" stroke="#b83b2a" stroke-width="2.2" />
      </svg>
    `;

    if (state.mainPly === 0) {
      el.chartPlyLabel.textContent = `起始局面 · 第 0 / ${total} 步`;
    } else {
      const m = game.moves[state.mainPly - 1];
      const prefix = m.side === "white" ? `${m.moveNumber}.` : `${m.moveNumber}...`;
      el.chartPlyLabel.textContent = `${prefix}${m.san} · 第 ${state.mainPly} / ${total} 步`;
    }

    el.evalChartWrap.onclick = (evt) => {
      const rect = el.evalChartWrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (evt.clientX - rect.left) / rect.width));
      const targetPly = Math.round(ratio * total);
      goToMainPly(targetPly, { scroll: true });
    };
  }

  // ==================== Book Text Renderer ====================
  function renderRichParagraph(text) {
    const p = document.createElement("p");
    // Parse tokens: {{var:VID:STEP|LABEL}}, {{ply:PLY|LABEL}}, {{sq:SQ|LABEL}}
    const regex = /\{\{(var|ply|sq):([^}|]+)\|([^}]+)\}\}/g;
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        p.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const [, kind, payload, label] = match;

      if (kind === "var") {
        const [vid, stepStr] = payload.split(":");
        const stepIdx = Number(stepStr || 0);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "inline-var";
        btn.dataset.varId = vid;
        btn.dataset.varStep = String(stepIdx);
        btn.textContent = label;
        btn.title = "点击在棋盘上演练此书本变例";
        btn.onclick = (e) => {
          e.stopPropagation();
          goToVariation(vid, stepIdx);
        };
        p.appendChild(btn);
      } else if (kind === "ply") {
        const targetPly = Number(payload);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "inline-ply";
        btn.textContent = label;
        btn.title = "点击跳转到主线这一步";
        btn.onclick = (e) => {
          e.stopPropagation();
          goToMainPly(targetPly, { scroll: true });
        };
        p.appendChild(btn);
      } else if (kind === "sq") {
        const span = document.createElement("span");
        span.className = "inline-sq";
        span.textContent = label;
        span.title = `高亮棋盘上的 ${payload} 格`;
        span.onmouseenter = () => {
          state.hoverShapes = [{ orig: payload, brush: "green" }];
          renderShapes();
        };
        span.onmouseleave = () => {
          state.hoverShapes = [];
          renderShapes();
        };
        p.appendChild(span);
      }

      lastIndex = regex.lastIndex;
    }

    if (lastIndex < text.length) {
      p.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
    return p;
  }

  function buildBookContent() {
    el.bookContent.innerHTML = "";

    // Intro card (ply 0)
    const introCard = document.createElement("div");
    introCard.className = "move-card";
    introCard.dataset.ply = "0";
    introCard.innerHTML = `
      <div class="move-card-head">
        <div class="move-head-left">
          <button type="button" class="move-san-btn">开局导言</button>
          <span class="move-side-tag">初始局面</span>
        </div>
      </div>
    `;
    const introBody = document.createElement("div");
    introBody.className = "move-body";
    game.intro.forEach((b) => introBody.appendChild(renderRichParagraph(b.text)));
    introCard.appendChild(introBody);
    introCard.querySelector(".move-card-head").onclick = () => goToMainPly(0, { scroll: false });
    el.bookContent.appendChild(introCard);

    // Move cards (ply 1..34)
    const verdictLabel = {
      bad: "劣着",
      dubious: "偏弱",
      ok: "尚可",
      best: "最佳",
    };

    game.moves.forEach((mv) => {
      const card = document.createElement("div");
      card.className = "move-card";
      card.dataset.ply = String(mv.ply);

      const prefix = mv.side === "white" ? `${mv.moveNumber}.` : `${mv.moveNumber}...`;
      const ev = state.evalCache.get(`pre:${mv.fen}`);
      const evStr = formatEval(ev);
      const evNeg = ev && ((ev.mate !== null && ev.mate !== undefined) ? ev.mate < 0 : (ev.scoreCp || 0) < 0);

      const head = document.createElement("div");
      head.className = "move-card-head";
      head.innerHTML = `
        <div class="move-head-left">
          <button type="button" class="move-san-btn">${prefix} ${mv.san}${mv.nag || ""}</button>
          <span class="move-side-tag">${mv.side === "white" ? "白方" : "黑方"}</span>
          ${mv.diagram ? `<span class="diagram-tag">原书 ${mv.diagram}</span>` : ""}
        </div>
        <span class="move-eval-pill ${evNeg ? "neg" : ""}" title="Stockfish 深度 18 评估">${evStr}</span>
      `;
      head.onclick = () => goToMainPly(mv.ply, { scroll: false });
      card.appendChild(head);

      const body = document.createElement("div");
      body.className = "move-body";

      mv.blocks.forEach((blk) => {
        if (blk.type === "p") {
          body.appendChild(renderRichParagraph(blk.text));
        } else if (blk.type === "principle") {
          const box = document.createElement("div");
          box.className = "principle-box";
          box.innerHTML = `
            <div class="principle-label">核心原则</div>
            <div class="principle-text">${blk.text}</div>
          `;
          body.appendChild(box);
        } else if (blk.type === "quote") {
          const q = document.createElement("blockquote");
          q.className = "quote-box";
          q.innerHTML = `
            <div class="quote-text">“${blk.text}”</div>
            <div class="quote-author">—— ${blk.author}</div>
          `;
          body.appendChild(q);
        } else if (blk.type === "candidates") {
          const list = document.createElement("div");
          list.className = "candidates-list";

          blk.items.forEach((item) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "candidate-item";
            let candFen = null;
            if (item.varId) {
              btn.dataset.varId = item.varId;
              btn.dataset.varStep = String(item.step || 0);
              candFen = game.variations[item.varId].steps[item.step || 0].fen;
            } else if (item.ply) {
              candFen = game.moves[item.ply - 1].fen;
            }
            const candEv = candFen ? formatEval(state.evalCache.get(`pre:${candFen}`)) : "";

            btn.innerHTML = `
              <div class="candidate-head">
                <span class="candidate-move">${item.label}</span>
                <span class="verdict-badge verdict-${item.verdict}">${verdictLabel[item.verdict] || ""}</span>
              </div>
              <div class="candidate-body">${item.text}</div>
              <span class="candidate-eval move-eval-pill">${candEv}</span>
            `;

            btn.onclick = (e) => {
              e.stopPropagation();
              if (item.varId) {
                goToVariation(item.varId, item.step || 0);
              } else if (item.ply) {
                goToMainPly(item.ply, { scroll: true });
              }
            };
            list.appendChild(btn);
          });
          body.appendChild(list);
        }
      });

      card.appendChild(body);
      el.bookContent.appendChild(card);
    });
  }

  function highlightActiveBookCard(scrollIntoView = true) {
    document.querySelectorAll(".move-card.active").forEach((c) => c.classList.remove("active"));
    const target = document.querySelector(`.move-card[data-ply="${state.mainPly}"]`);
    if (target) {
      target.classList.add("active");
      if (scrollIntoView) {
        target.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }

    // Highlight active variation chip if in variation mode
    document.querySelectorAll(".active-var").forEach((x) => x.classList.remove("active-var"));
    if (state.mode === "variation" && state.varId) {
      document
        .querySelectorAll(`[data-var-id="${state.varId}"][data-var-step="${state.varStep}"]`)
        .forEach((x) => x.classList.add("active-var"));
    }
  }

  // ==================== PGN Grid ====================
  function buildPgnGrid() {
    el.pgnGrid.innerHTML = "";
    for (let i = 0; i < game.moves.length; i += 2) {
      const w = game.moves[i];
      const b = game.moves[i + 1];

      const num = document.createElement("div");
      num.className = "pgn-row-num";
      num.textContent = `${w.moveNumber}.`;
      el.pgnGrid.appendChild(num);

      const wCell = document.createElement("div");
      wCell.className = "pgn-cell";
      wCell.dataset.ply = String(w.ply);
      wCell.innerHTML = `<span>${w.san}${w.nag || ""}</span><span class="pgn-ev">${formatEval(state.evalCache.get(`pre:${w.fen}`))}</span>`;
      wCell.onclick = () => goToMainPly(w.ply, { scroll: false });
      el.pgnGrid.appendChild(wCell);

      const bCell = document.createElement("div");
      if (b) {
        bCell.className = "pgn-cell";
        bCell.dataset.ply = String(b.ply);
        bCell.innerHTML = `<span>${b.san}${b.nag || ""}</span><span class="pgn-ev">${formatEval(state.evalCache.get(`pre:${b.fen}`))}</span>`;
        bCell.onclick = () => goToMainPly(b.ply, { scroll: false });
      } else {
        bCell.className = "pgn-cell";
      }
      el.pgnGrid.appendChild(bCell);
    }
  }

  function renderPgnActive(fen) {
    document.querySelectorAll(".pgn-cell.active").forEach((c) => c.classList.remove("active"));
    if (state.mode === "main" && state.mainPly > 0) {
      const cell = document.querySelector(`.pgn-cell[data-ply="${state.mainPly}"]`);
      if (cell) cell.classList.add("active");
    }
    el.currentFenCode.textContent = fen;
    el.btnLichessOpen.href = `https://lichess.org/analysis/${fen.replace(/ /g, "_")}`;
  }

  function buildPgnString() {
    const headers = [
      `[Event "${game.event}"]`,
      `[White "${game.white}"]`,
      `[Black "${game.black}"]`,
      `[Result "${game.result}"]`,
      `[ECO "${game.eco}"]`,
      `[Opening "${game.opening}"]`,
    ];
    const parts = [];
    for (let i = 0; i < game.moves.length; i += 2) {
      const w = game.moves[i];
      const b = game.moves[i + 1];
      parts.push(b ? `${w.moveNumber}. ${w.san} ${b.san}` : `${w.moveNumber}. ${w.san}`);
    }
    parts.push(game.result);
    return headers.join("\n") + "\n\n" + parts.join(" ");
  }

  // ==================== TOC Preview (Full Book Structure) ====================
  function buildTocDrawer() {
    const tocData = [
      {
        chapter: "第一章 · 王翼进攻（对局 1–16）",
        items: [
          { num: 1, title: "对局 1 · 冯·谢夫 － 泰克曼 (1907)", ready: true },
          { num: 2, title: "对局 2 · 柳巴斯基 － 苏尔坦贝夫", ready: false },
          { num: 3, title: "对局 3 · 科里 － 德尔沃", ready: false },
          { num: 4, title: "对局 4 · 布莱克本 － 布兰查德", ready: false },
          { num: 5, title: "对局 5 · 鲁格 － 格布哈德", ready: false },
          { num: 6, title: "对局 6–16 · 更多王翼进攻名局", ready: false },
        ],
      },
      {
        chapter: "第二章 · 后兵开局（对局 17–23）",
        items: [{ num: 17, title: "对局 17–23 · 7 局后兵开局精讲", ready: false }],
      },
      {
        chapter: "第三章 · 国际象棋大师讲解思路（对局 24–33）",
        items: [{ num: 24, title: "对局 24–33 · 10 局大师全局思维", ready: false }],
      },
    ];

    el.tocList.innerHTML = "";
    tocData.forEach((sec) => {
      const h = document.createElement("div");
      h.className = "toc-chapter-title";
      h.textContent = sec.chapter;
      el.tocList.appendChild(h);

      sec.items.forEach((it) => {
        const div = document.createElement("div");
        div.className = "toc-item " + (it.ready ? "available" : "upcoming");
        div.innerHTML = `<span>${it.title}</span><span class="toc-badge">${it.ready ? "当前阅读" : "待录入"}</span>`;
        if (it.ready) {
          div.onclick = closeToc;
        }
        el.tocList.appendChild(div);
      });
    });
  }

  function openToc() {
    el.tocBackdrop.hidden = false;
    el.tocDrawer.classList.add("open");
    el.tocDrawer.setAttribute("aria-hidden", "false");
  }

  function closeToc() {
    el.tocBackdrop.hidden = true;
    el.tocDrawer.classList.remove("open");
    el.tocDrawer.setAttribute("aria-hidden", "true");
  }

  // ==================== Master Sync ====================
  function syncUI(opts = {}) {
    renderBoard();
    highlightActiveBookCard(opts.scrollBook !== false);
    renderEvalChart();
    requestEngineAnalysis(false);
  }

  // ==================== Event Wiring ====================
  el.btnFirst.onclick = () => { stopAutoPlay(); goToMainPly(0); };
  el.btnPrev.onclick = stepBackward;
  el.btnPlay.onclick = toggleAutoPlay;
  el.btnNext.onclick = () => { stopAutoPlay(); stepForward(); };
  el.btnLast.onclick = () => { stopAutoPlay(); goToMainPly(game.moves.length); };

  el.btnFlip.onclick = () => {
    state.orientation = state.orientation === "white" ? "black" : "white";
    renderBoard();
    renderEnginePanel(state.currentEval, false);
  };

  el.btnBranchBack.onclick = stepBackward;
  el.btnReturnMain.onclick = () => goToMainPly(state.mainPly, { scroll: true });

  el.toggleBookArrows.onclick = () => {
    state.showBookArrows = !state.showBookArrows;
    el.toggleBookArrows.classList.toggle("active", state.showBookArrows);
    renderShapes();
  };

  el.toggleEngineArrow.onclick = () => {
    state.showEngineArrow = !state.showEngineArrow;
    el.toggleEngineArrow.classList.toggle("active", state.showEngineArrow);
    renderShapes();
  };

  el.toggleEvalBar.onclick = () => {
    state.showEvalBar = !state.showEvalBar;
    el.toggleEvalBar.classList.toggle("active", state.showEvalBar);
    el.evalBarWrap.classList.toggle("hidden-bar", !state.showEvalBar);
  };

  el.toggleInlineEval.onchange = () => {
    document.body.classList.toggle("hide-inline-eval", !el.toggleInlineEval.checked);
  };

  el.btnSound.onclick = () => {
    state.soundEnabled = !state.soundEnabled;
    el.btnSound.classList.toggle("active", state.soundEnabled);
    showToast(state.soundEnabled ? "已开启落子音效" : "已静音");
  };

  el.engineEnabled.onchange = () => {
    state.engineEnabled = el.engineEnabled.checked;
    requestEngineAnalysis(false);
  };

  el.engineDepthSelect.onchange = () => {
    state.engineDepth = Number(el.engineDepthSelect.value);
    requestEngineAnalysis(false);
  };

  el.btnReanalyze.onclick = () => {
    if (!state.localEngineAvailable && !(browserEngine && !browserEngine.failed)) {
      showToast("未连接实时引擎，当前展示预置深度 18 分析");
    }
    requestEngineAnalysis(true);
  };

  // Board themes
  document.querySelectorAll(".theme-chip").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll(".theme-chip").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.body.setAttribute("data-board-theme", btn.dataset.theme);
    };
  });

  // Tabs
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll(".tab-btn").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      const tab = btn.dataset.tab;
      document.getElementById("tab-read").hidden = tab !== "read";
      document.getElementById("tab-pgn").hidden = tab !== "pgn";
    };
  });

  // Export buttons
  el.btnCopyFen.onclick = async () => {
    const fen = currentPositionInfo().fen;
    try {
      await navigator.clipboard.writeText(fen);
      showToast("已复制当前 FEN");
    } catch (_) {
      showToast("复制失败，请手动选中复制");
    }
  };

  el.btnCopyPgn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(buildPgnString());
      showToast("已复制整局 PGN");
    } catch (_) {
      showToast("复制失败");
    }
  };

  // TOC & Help
  el.tocToggle.onclick = openToc;
  el.tocClose.onclick = closeToc;
  el.tocBackdrop.onclick = closeToc;

  el.btnHelp.onclick = () => { el.helpModal.hidden = false; };
  el.helpClose.onclick = () => { el.helpModal.hidden = true; };
  el.helpModal.onclick = (e) => {
    if (e.target === el.helpModal) el.helpModal.hidden = true;
  };

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA") {
      return;
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepBackward();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stopAutoPlay();
      stepForward();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      stopAutoPlay();
      goToMainPly(0);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      stopAutoPlay();
      goToMainPly(game.moves.length);
    } else if (e.key === " ") {
      e.preventDefault();
      toggleAutoPlay();
    } else if (e.key.toLowerCase() === "f") {
      e.preventDefault();
      el.btnFlip.click();
    } else if (e.key === "Escape") {
      if (!el.helpModal.hidden) {
        el.helpModal.hidden = true;
      } else if (el.tocDrawer.classList.contains("open")) {
        closeToc();
      } else if (state.mode !== "main") {
        goToMainPly(state.mainPly, { scroll: true });
      }
    }
  });

  // ==================== Initialize ====================
  buildBookContent();
  buildPgnGrid();
  buildTocDrawer();
  syncUI({ scrollBook: false });
  checkLocalEngine();
})();
