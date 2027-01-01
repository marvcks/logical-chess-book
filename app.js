/* =========================================================
   Interactive Chess Book Reader App (v2)
   ========================================================= */

window.initChessBookReader = function (requestedGameId) {
  "use strict";

  const {
    Chessground,
    Chess,
    parseFen,
    makeFen,
    makeSan,
    chessgroundDests,
    parseUci,
    makeUci,
    parseSquare,
  } = window.ChessLib;

  const params = new URLSearchParams(window.location.search);
  const gameId = requestedGameId || params.get("game") || "game01";
  const game =
    (window.CHESS_BOOK_GAMES && window.CHESS_BOOK_GAMES[gameId]) ||
    (window.CHESS_BOOK_GAMES && Object.values(window.CHESS_BOOK_GAMES)[0]);

  if (!game) {
    document.body.innerHTML = "<p style='padding:32px'>未能加载对局数据。</p>";
    return;
  }

  const bookId = game.bookId || "logical-chess";
  const preDepth = game.preDepth || 18;
  document.querySelector(".drawer-title").textContent = game.bookTitle;
  if (bookId === "fischer") {
    document.body.classList.add("fischer");
    document.querySelector(".colophon-desc").textContent =
      "《My 60 Memorable Games》· 据 1969 年版译编。拉里·埃文斯撰写导言，鲍比·菲舍尔评注。第一人称沿用原书。实战谱参考 PGN Mentor，引擎评估由本站补充。";
  }

  // Populate dynamic page metadata & headers from loaded game
  document.title = `${game.title} · ${game.bookTitle} · 拆棋书房`;
  const setText = (id, txt) => {
    const node = document.getElementById(id);
    if (node) node.textContent = txt;
  };
  setText("crumb-book", `《${game.bookTitle}》`);
  setText("crumb-game", `对局 ${game.gameNumber}`);
  setText("book-chapter-pill", game.chapter);
  setText("book-eco-pill", `${game.opening} (${game.eco})`);
  setText("book-result-pill", game.result);
  setText("book-game-title", game.title);
  setText("book-game-sub", `${game.event} · ${game.bookAuthor} 著`);
  setText("colophon-title", `— 对局 ${game.gameNumber} 完 —`);

  const showToast = (msg) =>
    window.ChessSiteUI ? window.ChessSiteUI.showToast(msg) : undefined;

  // ==================== State ====================
  const state = {
    mode: "main", // 'main' | 'variation' | 'free'
    mainPly: 0,
    varId: null,
    varStep: 0,
    variationSource: null,
    freeOriginLabel: "",
    freeOriginFen: null,
    freeSteps: [],
    freeIndex: -1,
    orientation: "white",
    engineDepth: preDepth,
    autoPlayTimer: null,
    localEngineAvailable: false,
    evalCache: new Map(),
    currentEval: null,
    analyzeAbort: null,
    hoverShapes: [],
  };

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
    btnReplayStart: document.getElementById("btn-replay-start"),
    btnPrefs: document.getElementById("btn-prefs"),
    prefsPopover: document.getElementById("prefs-popover"),
    toggleBookArrows: document.getElementById("toggle-book-arrows"),
    toggleEngineArrow: document.getElementById("toggle-engine-arrow"),
    toggleEvalBar: document.getElementById("toggle-eval-bar"),
    toggleInlineEval: document.getElementById("toggle-inline-eval"),
    toggleSound: document.getElementById("toggle-sound"),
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
    note: document.getElementById("position-note"),
  };

  // Restore display preferences before the board measures the evaluation bar.
  const displayKey = "chessbook.readerDisplay";
  const displayToggles = [
    el.engineEnabled, el.toggleBookArrows, el.toggleEngineArrow,
    el.toggleEvalBar, el.toggleInlineEval, el.toggleSound,
  ];
  const themes = Array.from(el.prefsPopover.querySelectorAll(".theme-chip"));
  const defaultTheme = document.body.dataset.boardTheme;

  function setTheme(theme) {
    document.body.dataset.boardTheme = theme;
    for (const button of themes) {
      button.classList.toggle("active", button.dataset.theme === theme);
    }
  }

  function applyVisibility() {
    el.evalBarWrap.classList.toggle("hidden-bar", !el.toggleEvalBar.checked);
    document.body.classList.toggle("hide-inline-eval", !el.toggleInlineEval.checked);
  }

  function restoreDisplay() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(displayKey)); } catch {}
    for (const toggle of displayToggles) {
      const value = saved?.[toggle.id];
      toggle.checked = typeof value === "boolean" ? value : toggle.defaultChecked;
    }
    setTheme(themes.some(button => button.dataset.theme === saved?.theme) ? saved.theme : defaultTheme);
    applyVisibility();
  }

  function saveDisplay() {
    const prefs = { theme: document.body.dataset.boardTheme };
    for (const toggle of displayToggles) prefs[toggle.id] = toggle.checked;
    try { localStorage.setItem(displayKey, JSON.stringify(prefs)); } catch {}
  }
  restoreDisplay();

  // ==================== Sound Synthesizer ====================
  let audioCtx = null;
  function playMoveSound(kind = "move") {
    if (!el.toggleSound.checked) return;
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
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      } else if (kind === "check") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.11);
        gain.gain.setValueAtTime(0.13, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(175, now);
        osc.frequency.exponentialRampToValueAtTime(82, now + 0.055);
        gain.gain.setValueAtTime(0.13, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      }

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } catch (_) {}
  }

  // ==================== Helpers ====================
  function posFromFen(fen) {
    const setup = parseFen(fen).unwrap();
    return Chess.fromSetup(setup).unwrap();
  }

  function formatEval(ev) {
    if (!ev) return "—";
    if (ev.mate !== null && ev.mate !== undefined) {
      if (ev.mate === 0) return ev.mateWinner === "white" ? "1-0" : "0-1";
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
        return { fen: game.initialFen, lastMove: undefined, bookShapes: [], turn: "white", check: false };
      }
      const mv = game.moves[state.mainPly - 1];
      return { fen: mv.fen, lastMove: [mv.from, mv.to], bookShapes: mv.shapes || [], turn: mv.turn, check: mv.check };
    }
    if (state.mode === "variation") {
      const v = game.variations[state.varId];
      const st = v.steps[state.varStep];
      const bookShapes = bookId === "logical-chess"
        ? [{ orig: st.from, dest: st.to, brush: "blue" }, ...(st.shapes || [])]
        : [];
      return { fen: st.fen, lastMove: [st.from, st.to], bookShapes, turn: st.turn, check: st.check };
    }
    if (state.freeIndex < 0) {
      const pos = posFromFen(state.freeOriginFen);
      return { fen: state.freeOriginFen, lastMove: undefined, bookShapes: [], turn: pos.turn, check: pos.isCheck() };
    }
    const st = state.freeSteps[state.freeIndex];
    return { fen: st.fen, lastMove: [st.from, st.to], bookShapes: [], turn: st.turn, check: st.check };
  }

  // Expose live reading position for the Feedback Modal
  window.getChessBookFeedbackContext = function () {
    const info = currentPositionInfo();
    let stepDesc = "起始局面";
    if (state.mode === "main" && state.mainPly > 0) {
      const m = game.moves[state.mainPly - 1];
      stepDesc = `主线第 ${state.mainPly} 步 (${m.moveNumber}${m.side === "white" ? "." : "..."}${m.san})`;
    } else if (state.mode === "variation") {
      const v = game.variations[state.varId];
      stepDesc = `书本变例：${v.label}`;
    } else if (state.mode === "free") {
      stepDesc = `自由拆棋：${state.freeOriginLabel}`;
    }
    return {
      summary: `《${game.bookTitle}》· ${game.title} · ${stepDesc}`,
      fen: info.fen,
    };
  };

  function computeMaterial(fen) {
    const piecePart = fen.split(" ")[0];
    const start = { P: 8, N: 2, B: 2, R: 2, Q: 1, p: 8, n: 2, b: 2, r: 2, q: 1 };
    const counts = { P: 0, N: 0, B: 0, R: 0, Q: 0, p: 0, n: 0, b: 0, r: 0, q: 0 };
    for (const ch of piecePart) {
      if (ch in counts) counts[ch]++;
    }
    const wScore = counts.Q * 9 + counts.R * 5 + counts.B * 3 + counts.N * 3 + counts.P;
    const bScore = counts.q * 9 + counts.r * 5 + counts.b * 3 + counts.n * 3 + counts.p;

    const glyphsW = { q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
    const glyphsB = { Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙" };

    let capByWhite = "";
    for (const k of ["q", "r", "b", "n", "p"]) capByWhite += glyphsW[k].repeat(Math.max(0, start[k] - counts[k]));
    let capByBlack = "";
    for (const k of ["Q", "R", "B", "N", "P"]) capByBlack += glyphsB[k].repeat(Math.max(0, start[k] - counts[k]));

    return { whiteCaptured: capByWhite, blackCaptured: capByBlack, whiteAdv: wScore - bScore, blackAdv: bScore - wScore };
  }

  // ==================== Chessground Setup ====================
  const cg = Chessground(el.board, {
    fen: game.initialFen,
    orientation: "white",
    coordinates: true, coordinatesOnSquares: false,
    animation: { enabled: true, duration: 220 },
    highlight: { lastMove: true, check: true },
    movable: {
      free: false,
      color: "both",
      showDests: true,
      events: { after: handleBoardMove },
    },
    drawable: { enabled: true, visible: true },
  });

  const layoutBoard = window.setupBookBoard(el.board, cg, direction => {
    stopAutoPlay();
    if (direction > 0) stepForward();
    else stepBackward();
  }, () => !el.promoOverlay.hidden);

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

  // ==================== Promotion & Board Move ====================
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

    if (state.mode === "main" && state.mainPly < game.moves.length) {
      if (game.moves[state.mainPly].uci === uci) {
        goToMainPly(state.mainPly + 1, { scroll: true, silent: true });
        return;
      }
    }

    if (state.mode === "variation") {
      const v = game.variations[state.varId];
      if (state.varStep + 1 < v.steps.length && v.steps[state.varStep + 1].uci === uci) {
        state.varStep += 1;
        syncUI({ scrollBook: false });
        return;
      }
    }

    const stepObj = { san, uci, from: orig, to: dest, fen: newFen, turn: pos.turn, moveNumber, side, check: isCheck };

    if (state.mode !== "free") {
      let originLabel = "开局局面";
      if (state.mode === "main" && state.mainPly > 0) {
        const m = game.moves[state.mainPly - 1];
        originLabel = `从 ${m.moveNumber}${m.side === "white" ? "." : "..."}${m.san} 分支`;
      } else if (state.mode === "variation") {
        originLabel = "从变例继续拆解";
      }
      state.mode = "free";
      state.freeOriginLabel = originLabel;
      state.freeOriginFen = info.fen;
      state.freeSteps = [stepObj];
      state.freeIndex = 0;
    } else {
      state.freeSteps = state.freeSteps.slice(0, state.freeIndex + 1);
      state.freeSteps.push(stepObj);
      state.freeIndex = state.freeSteps.length - 1;
    }

    syncUI({ scrollBook: false });
  }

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

  // ==================== Navigation ====================
  function goToMainPly(ply, opts = {}) {
    const clamped = Math.max(0, Math.min(game.moves.length, ply));
    if (!opts.autoplay) stopAutoPlay();
    state.variationSource = null;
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

  function returnToText() {
    const source = state.mode === "variation" && state.variationSource;
    goToMainPly(state.mainPly, { scroll: !source });
    if (source) {
      source.focus({ preventScroll: true });
      const rect = source.getBoundingClientRect();
      if (rect.top < 70 || rect.bottom > innerHeight) {
        source.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
  }

  function goToVariation(varId, stepIdx = 0, source = null) {
    stopAutoPlay();
    const v = game.variations[varId];
    if (!v || !v.steps.length) return;
    state.mode = "variation";
    state.mainPly = v.anchorPly;
    state.varId = varId;
    state.variationSource = source;
    state.varStep = Math.max(0, Math.min(v.steps.length - 1, stepIdx));
    const st = v.steps[state.varStep];
    playMoveSound(st.check ? "check" : st.san.includes("x") ? "capture" : "move");
    syncUI({ scrollBook: false });
    if (source && el.bookContent.getBoundingClientRect().left < el.board.getBoundingClientRect().right) {
      document.querySelector(".stage-panel").scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  function stepBackward() {
    stopAutoPlay();
    if (state.mode === "variation") {
      if (state.varStep > 0) {
        state.varStep--;
        syncUI({ scrollBook: false });
      } else {
        returnToText();
      }
      return;
    }
    if (state.mode === "free") {
      if (state.freeIndex >= 0) {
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
    if (state.mode === "variation") {
      const v = game.variations[state.varId];
      if (state.varStep === v.steps.length - 1) {
        goToVariation(state.varId, 0, state.variationSource);
      }
      if (v.steps.length === 1) return;
      el.btnPlay.textContent = "⏸";
      el.btnPlay.title = "暂停演示 (Space)";
      el.btnPlay.classList.add("playing");
      state.autoPlayTimer = setInterval(() => {
        stepForward();
        if (state.varStep === v.steps.length - 1) stopAutoPlay();
      }, 1900);
      return;
    }
    if (state.mode !== "main") goToMainPly(state.mainPly, { scroll: true, silent: true });
    if (state.mainPly >= game.moves.length) goToMainPly(0, { scroll: true, silent: true });
    el.btnPlay.textContent = "⏸";
    el.btnPlay.title = "暂停播放 (Space)";
    el.btnPlay.classList.add("playing");
    state.autoPlayTimer = setInterval(() => {
      if (state.mainPly >= game.moves.length) stopAutoPlay();
      else goToMainPly(state.mainPly + 1, { autoplay: true });
    }, 1150);
  }

  function stopAutoPlay() {
    if (state.autoPlayTimer) {
      clearInterval(state.autoPlayTimer);
      state.autoPlayTimer = null;
    }
    el.btnPlay.textContent = "▶";
    el.btnPlay.title = state.mode === "variation" ? "播放变例 (Space)" : "自动播放 (Space)";
    el.btnPlay.classList.remove("playing");
  }

  // ==================== Board Rendering ====================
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
      movable: { color: pos.turn, dests },
    });

    renderShapes();
    renderPlayers(info.fen, pos.turn);
    renderBranchBanner();
    renderPgnActive(info.fen);
  }

  function renderShapes() {
    const info = currentPositionInfo();
    const shapes = [];

    if (el.toggleBookArrows.checked && info.bookShapes && info.bookShapes.length) {
      for (const s of info.bookShapes) shapes.push({ orig: s.orig, dest: s.dest, brush: s.brush || "green" });
    }

    if (
      el.engineEnabled.checked &&
      el.toggleEngineArrow.checked &&
      !(state.mode === "variation" && el.toggleBookArrows.checked && info.bookShapes.length) &&
      state.currentEval &&
      state.currentEval.lines &&
      state.currentEval.lines.length &&
      state.currentEval.lines[0].pv &&
      state.currentEval.lines[0].pv.length
    ) {
      const bestUci = state.currentEval.lines[0].pv[0].uci;
      if (bestUci && bestUci.length >= 4) {
        shapes.push({ orig: bestUci.slice(0, 2), dest: bestUci.slice(2, 4), brush: "paleGreen" });
      }
    }

    if (state.hoverShapes.length) shapes.push(...state.hoverShapes);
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

  function describeMove(st) {
    if (st.note) return st.note;
    const color = st.side === "white" ? "白" : "黑";
    const pieces = { K: "王", Q: "后", R: "车", B: "象", N: "马" };
    const suffix = st.checkmate ? "，将杀" : st.check ? "，将军" : "";
    if (st.san.startsWith("O-O")) {
      return color + (st.san.startsWith("O-O-O") ? "方长易位" : "方短易位") + suffix;
    }
    const piece = pieces[st.san[0]] || "兵";
    const promotion = st.san.includes("=") ? "，升变为" + pieces[st.san.split("=")[1][0]] : "";
    const capture = st.san.includes("x") ? "，吃子" : "";
    return color + piece + "从 " + st.from + " 走到 " + st.to + capture + promotion + suffix;
  }

  function renderBranchBanner() {
    const inVariation = state.mode === "variation";
    el.btnPlay.disabled = inVariation && game.variations[state.varId].steps.length === 1;
    el.btnPlay.title = inVariation ? "播放变例 (Space)" : "自动播放 (Space)";
    if (state.autoPlayTimer) el.btnPlay.title = "暂停播放 (Space)";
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
      el.branchDesc.textContent = bookId === "logical-chess" ? describeMove(v.steps[state.varStep]) : v.label;
      el.branchDesc.title = v.label;

      v.steps.forEach((st, idx) => {
        const btn = document.createElement("button");
        btn.className = "branch-move-pill" + (idx === state.varStep ? " active" : "");
        const num = st.side === "white" ? `${st.moveNumber}.` : idx === 0 ? `${st.moveNumber}...` : "";
        btn.textContent = `${num}${st.san}`;
        btn.onclick = () => {
          stopAutoPlay();
          state.varStep = idx;
          syncUI({ scrollBook: false });
        };
        el.branchMoves.appendChild(btn);
      });
    } else {
      el.branchBanner.className = "branch-banner mode-free";
      el.branchTag.textContent = "自由拆棋";
      el.branchDesc.textContent = state.freeOriginLabel;
      el.branchDesc.title = state.freeOriginLabel;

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
    const active = el.branchMoves.querySelector(".active");
    if (active) {
      el.branchMoves.scrollLeft = active.offsetLeft - (el.branchMoves.clientWidth - active.offsetWidth) / 2;
    }
  }

  // ==================== Stockfish Engine Integration ====================
  const browserEngine = window.BrowserStockfish || null;

  if (browserEngine) {
    browserEngine.onStatus((status) => {
      if (state.localEngineAvailable || !el.engineEnabled.checked) return;
      if (status === "loading") {
        el.engineStatusPill.className = "status-pill status-cached";
        el.engineStatusText.textContent = "Stockfish 加载中…";
      } else {
        updateEngineStatusPill(status === "ready");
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
            updateEngineStatusPill(true);
            return;
          }
        }
      } catch (_) {}
    }

    updateEngineStatusPill(false);
    if (browserEngine) {
      setTimeout(() => {
        if (el.engineEnabled.checked && !state.localEngineAvailable) browserEngine.init();
      }, isLocalHost ? 250 : 80);
    }
  }

  function updateEngineStatusPill(isLive) {
    if (!el.engineEnabled.checked) {
      el.engineStatusPill.className = "status-pill status-cached";
      el.engineStatusText.textContent = "引擎已关闭";
    } else if (isLive || browserEngine?.ready) {
      el.engineStatusPill.className = "status-pill status-live";
      el.engineStatusText.textContent = "Stockfish";
    } else {
      el.engineStatusPill.className = "status-pill status-cached";
      el.engineStatusText.textContent = `预置深度 ${preDepth}`;
    }
  }

  async function requestEngineAnalysis(forceLive = false) {
    state.analyzeAbort?.abort();
    state.analyzeAbort = null;
    browserEngine?.stop();

    if (!el.engineEnabled.checked) {
      state.currentEval = null;
      renderEnginePanel(null);
      renderShapes();
      return;
    }

    const info = currentPositionInfo();
    const fen = info.fen;
    const depth = state.engineDepth;

    const liveKey = `${fen}|${depth}`;
    if (!forceLive && state.evalCache.has(liveKey)) {
      state.currentEval = state.evalCache.get(liveKey);
      renderEnginePanel(state.currentEval, false);
      renderShapes();
      return;
    }

    const preKey = `pre:${fen}`;
    if (!forceLive && depth <= preDepth && state.evalCache.has(preKey)) {
      state.currentEval = state.evalCache.get(preKey);
      renderEnginePanel(state.currentEval, false);
      renderShapes();
      return;
    }

    if (state.evalCache.has(preKey)) {
      state.currentEval = state.evalCache.get(preKey);
      renderEnginePanel(state.currentEval, true);
      renderShapes();
    } else {
      renderEnginePanel(null, true);
    }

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

    if (browserEngine && !browserEngine.failed && window.location.protocol !== "file:") {
      const browserDepth = Math.min(depth, 18);
      const finalEv = await browserEngine.analyze(fen, browserDepth, 3, (ev, isFinal) => {
        if (currentPositionInfo().fen !== fen) return;
        state.currentEval = ev;
        renderEnginePanel(ev, !isFinal);
        renderShapes();
      });
      if (!el.engineEnabled.checked || currentPositionInfo().fen !== fen || state.engineDepth !== depth) return;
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

    try {
      const controller = new AbortController();
      state.analyzeAbort = controller;
      const res = await fetch(`https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=3`, {
        signal: controller.signal,
      });
      if (res.ok) {
        const cloud = await res.json();
        if (cloud.pvs && cloud.pvs.length) {
          const pos = posFromFen(fen);
          const lines = cloud.pvs.map((pvObj, idx) => {
            const tmp = pos.clone();
            const pvMoves = [];
            for (const u of (pvObj.moves || "").split(" ").filter(Boolean).slice(0, 8)) {
              const mv = parseUci(u);
              if (!mv || !tmp.isLegal(mv)) break;
              pvMoves.push({ san: makeSan(tmp, mv), uci: u, moveNumber: tmp.fullmoves, side: tmp.turn });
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
          const ev = { depth: cloud.depth || 20, scoreCp: lines[0].scoreCp, mate: lines[0].mate, lines, source: "Lichess Cloud" };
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

    if (currentPositionInfo().fen === fen) {
      state.currentEval = null;
      renderEnginePanel(null, false, true);
      renderShapes();
    }
  }

  function renderEnginePanel(ev, isLoading = false, showOfflineHint = false) {
    el.engineSpinner.hidden = !isLoading;
    el.engineOfflineTip.hidden = true;
    el.evalBar.classList.toggle("flipped", state.orientation === "black");

    if (!el.engineEnabled.checked) {
      el.engineScoreBig.textContent = "关闭";
      el.engineScoreBig.className = "engine-score-big";
      el.engineDepthBadge.textContent = "";
      el.engineLines.innerHTML = `<div class="engine-muted-msg">引擎分析已暂停，开启开关即可随时拆棋。</div>`;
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
        el.engineOfflineTip.textContent = "提示：直接双击本地 HTML 文件时浏览器限制 Web Worker，请通过网址或 python3 server.py 打开以启用实时算棋。";
      }
      return;
    }

    const scoreStr = formatEval(ev);
    const whitePct = evalToWhitePct(ev);
    const isWhiteAdv =
      ev.mate !== null && ev.mate !== undefined ? ev.mate > 0 || ev.mateWinner === "white" : ev.scoreCp >= 0;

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
    el.engineDepthBadge.textContent =
      ev.mate === 0 ? "将杀终局" : `${ev.source ? ev.source + " · " : ""}深度 ${ev.depth || state.engineDepth}`;

    el.engineLines.innerHTML = "";
    if (!ev.lines || !ev.lines.length) {
      el.engineLines.innerHTML = `<div class="engine-muted-msg">当前局面已结束。</div>`;
      return;
    }

    ev.lines.forEach((line) => {
      const row = document.createElement("div");
      row.className = "engine-line";

      const scoreBadge = document.createElement("span");
      const neg = line.mate !== null && line.mate !== undefined ? line.mate < 0 : (line.scoreCp || 0) < 0;
      scoreBadge.className = "pv-score" + (neg ? " neg" : "");
      scoreBadge.textContent = formatEval(line);
      row.appendChild(scoreBadge);

      const movesWrap = document.createElement("div");
      movesWrap.className = "pv-moves";

      line.pv.forEach((mv, idx) => {
        const btn = document.createElement("button");
        btn.className = "pv-move-btn";
        const prefix = mv.side === "white" ? `${mv.moveNumber}.` : idx === 0 ? `${mv.moveNumber}...` : "";
        btn.textContent = `${prefix}${mv.san}`;
        btn.title = "点击在棋盘上摆出引擎推演到这一步";
        btn.onclick = () => playEngineLine(line.pv, idx);
        movesWrap.appendChild(btn);
      });

      row.appendChild(movesWrap);
      el.engineLines.appendChild(row);
    });
  }

  // ==================== Advantage Chart ====================
  function renderEvalChart() {
    const total = game.moves.length;
    const pts = [];
    for (let i = 0; i <= total; i++) {
      const fen = i === 0 ? game.initialFen : game.moves[i - 1].fen;
      const ev = state.evalCache.get(`pre:${fen}`);
      pts.push({ ply: i, pct: evalToWhitePct(ev) });
    }

    const W = 460;
    const H = 44;
    const coords = pts.map((p, idx) => [(idx / total) * W, ((100 - p.pct) / 100) * H]);
    const lineD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(" ");
    const areaD = `${lineD} L${W},${H} L0,${H} Z`;
    const curX = ((state.mainPly / total) * W).toFixed(1);

    el.evalChartWrap.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <path d="${areaD}" fill="#f6f0e4" />
        <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="rgba(181,56,39,0.35)" stroke-dasharray="3,3" stroke-width="1" />
        <path d="${lineD}" fill="none" stroke="#8a7a64" stroke-width="1.3" />
        <line x1="${curX}" y1="0" x2="${curX}" y2="${H}" stroke="#b53827" stroke-width="2.2" />
      </svg>
    `;

    if (state.mode === "variation") {
      const v = game.variations[state.varId];
      const start = v.demoStart || 0;
      el.chartPlyLabel.textContent = state.varStep < start ? "起始局面"
        : `变例 ${state.varStep + 1 - start} / ${v.steps.length - start}`;
    } else {
      el.chartPlyLabel.textContent = `${state.mainPly} / ${total}`;
    }

    el.evalChartWrap.onclick = (evt) => {
      const rect = el.evalChartWrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (evt.clientX - rect.left) / rect.width));
      goToMainPly(Math.round(ratio * total), { scroll: true });
    };
  }

  // ==================== Book Prose Renderer ====================
  function appendStyledText(parent, str) {
    const boldRe = /\*\*([^*]+)\*\*/g;
    let last = 0;
    let m;
    while ((m = boldRe.exec(str)) !== null) {
      if (m.index > last) parent.appendChild(document.createTextNode(str.slice(last, m.index)));
      const strong = document.createElement("strong");
      strong.textContent = m[1];
      parent.appendChild(strong);
      last = boldRe.lastIndex;
    }
    if (last < str.length) parent.appendChild(document.createTextNode(str.slice(last)));
  }

  function renderRichParagraph(text) {
    const p = document.createElement("p");
    const regex = /\{\{(var|ply|sq):([^}|]+)\|([^}]+)\}\}/g;
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) appendStyledText(p, text.slice(lastIndex, match.index));
      const [, kind, payload, label] = match;

      if (kind === "var") {
        const [vid, stepStr] = payload.split(":");
        const stepIdx = Number(stepStr || 0);
        const v = game.variations[vid];
        if (v.demoStart === stepIdx) {
          const play = document.createElement("button");
          play.type = "button";
          play.className = "inline-demo";
          play.textContent = "▶ 连看 " + (v.steps.length - stepIdx) + " 步";
          play.onclick = (e) => {
            e.stopPropagation();
            goToVariation(vid, stepIdx - 1, play);
            toggleAutoPlay();
          };
          p.appendChild(play);
        }
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "inline-var";
        btn.dataset.varId = vid;
        btn.dataset.varStep = String(stepIdx);
        btn.textContent = label;
        btn.title = "点击在棋盘上演练此书本变例";
        btn.onclick = (e) => {
          e.stopPropagation();
          goToVariation(vid, stepIdx, btn);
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

    if (lastIndex < text.length) appendStyledText(p, text.slice(lastIndex));
    return p;
  }

  function buildBookContent() {
    el.bookContent.innerHTML = "";

    if (game.preface) {
      const panel = document.createElement("details");
      panel.className = "author-preface";
      panel.innerHTML = "<summary>作者序言 · 鲍比·菲舍尔</summary>";
      game.preface.forEach(t => panel.appendChild(renderRichParagraph(t)));
      el.bookContent.appendChild(panel);
    }
    const introCard = document.createElement("section");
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
    if (game.focus) {
      introCard.querySelector(".move-san-btn").textContent = game.subtitle || "本局导读";
      introCard.querySelector(".move-side-tag").textContent = "埃文斯导言";
    }
    game.intro.forEach((b) => introBody.appendChild(renderRichParagraph(b.text)));
    if (game.focus) {
      const links = document.createElement("div");
      links.className = "diagram-links";
      function jump(text, run) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = text;
        button.onclick = () => {
          stopAutoPlay();
          run();
        };
        links.appendChild(button);
      }
      jump("看关键着法", () => goToMainPly(game.focus));
      const notation = m => m.moveNumber + (m.side === "white" ? "." : "...") + m.san;
      const diagrams = game.moves.filter(m => m.diagramPage).map(m => ({
        page: m.diagramPage, text: notation(m), run: () => goToMainPly(m.ply)
      }));
      for (const [vid, branch] of Object.entries(game.variations)) {
        if (branch.diagramStep !== undefined) diagrams.push({
          page: branch.diagramPage, text: branch.label + " · " + notation(branch.steps[branch.diagramStep]),
          run: () => goToVariation(vid, branch.diagramStep)
        });
      }
      diagrams.sort((a, b) => a.page - b.page);
      for (const d of diagrams) jump(d.text, d.run);
      introBody.appendChild(links);
    }
    introCard.appendChild(introBody);
    introCard.querySelector(".move-card-head").onclick = () => goToMainPly(0, { scroll: false });
    el.bookContent.appendChild(introCard);

    const verdictLabel = { bad: "劣着", dubious: "偏弱", ok: "尚可", best: "最佳" };

    let scoreRun = null;
    game.moves.forEach((mv) => {
      // In continuous reading mode keep unannotated moves together, as in print.
      if (bookId === "fischer" && !mv.blocks.length && !mv.diagramPage && mv.ply !== game.focus) {
        if (!scoreRun) {
          scoreRun = document.createElement("div");
          scoreRun.className = "score-run";
          el.bookContent.appendChild(scoreRun);
        }
        const move = document.createElement("button");
        move.type = "button";
        move.className = "move-card run-move";
        move.dataset.ply = mv.ply;
        move.textContent = mv.moveNumber + (mv.side === "white" ? "." : "...") + mv.san;
        move.title = "Stockfish " + formatEval(state.evalCache.get(`pre:${mv.fen}`));
        move.onclick = () => goToMainPly(mv.ply, { scroll: false });
        scoreRun.appendChild(move);
        return;
      }
      scoreRun = null;
      const card = document.createElement("section");
      card.className = "move-card";
      card.dataset.ply = String(mv.ply);
      if (!mv.blocks.length) card.classList.add("compact-move");
      if (mv.ply === game.focus) card.classList.add("focus-move");

      const prefix = mv.side === "white" ? `${mv.moveNumber}.` : `${mv.moveNumber}...`;
      const ev = state.evalCache.get(`pre:${mv.fen}`);
      const evStr = formatEval(ev);
      const evNeg = ev && (ev.mate !== null && ev.mate !== undefined ? ev.mate < 0 : (ev.scoreCp || 0) < 0);

      const head = document.createElement("div");
      head.className = "move-card-head";
      head.innerHTML = `
        <div class="move-head-left">
          <button type="button" class="move-san-btn">${prefix} ${mv.san}${mv.nag || ""}</button>
          <span class="move-side-tag">${mv.side === "white" ? "白方" : "黑方"}</span>
          ${mv.diagramPage ? '<span class="diagram-tag">棋图</span>' : ""}
        </div>
        <span class="move-eval-pill ${evNeg ? "neg" : ""}" title="Stockfish 深度 ${preDepth} 评估">${evStr}</span>
      `;
      head.onclick = () => goToMainPly(mv.ply, { scroll: false });
      card.appendChild(head);

      const body = document.createElement("div");
      body.className = "move-body";

      mv.blocks.forEach((blk) => {
        if (blk.type === "p") {
          const p = renderRichParagraph(blk.text);
          if (blk.source) p.classList.add("note-" + blk.source);
          body.appendChild(p);
        } else if (blk.type === "principle") {
          const box = document.createElement("div");
          box.className = "principle-box";
          box.innerHTML = `<div class="principle-label">核心原则</div><div class="principle-text">${blk.text}</div>`;
          body.appendChild(box);
        } else if (blk.type === "quote") {
          const q = document.createElement("blockquote");
          q.className = "quote-box";
          q.innerHTML = `<div class="quote-text">“${blk.text}”</div><div class="quote-author">—— ${blk.author}</div>`;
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
              if (item.varId) goToVariation(item.varId, item.step || 0);
              else if (item.ply) goToMainPly(item.ply, { scroll: true });
            };
            list.appendChild(btn);
          });
          body.appendChild(list);
        }
      });

      card.appendChild(body);
      el.bookContent.appendChild(card);
    });

    if (game.focus) {
      // Keep the move and its explanation together when the reader is stacked.
      el.bookContent.addEventListener("click", event => {
        if (!event.target.closest("button, .move-card-head")) return;
        stopAutoPlay();
        requestAnimationFrame(() => {
          if (el.note.offsetWidth && el.board.getBoundingClientRect().top < 50) {
            el.board.scrollIntoView({ block: "center" });
          }
        });
      }, true);
      el.note.querySelector("button").onclick = () => {
        stopAutoPlay();
        (el.bookContent.querySelector(".active-var") || el.bookContent.querySelector(".move-card.active"))?.scrollIntoView({ block: "center" });
      };
    }
  }

  function highlightActiveBookCard(scrollIntoView = true) {
    document.querySelectorAll(".move-card.active").forEach((c) => c.classList.remove("active"));
    const target = document.querySelector(`.move-card[data-ply="${state.mainPly}"]`);
    if (target) {
      target.classList.add("active");
      // In the stacked layout, following the text would scroll the board off screen.
      if (scrollIntoView && target.getBoundingClientRect().left >= el.board.getBoundingClientRect().right) {
        target.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }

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
      bCell.className = "pgn-cell";
      if (b) {
        bCell.dataset.ply = String(b.ply);
        bCell.innerHTML = `<span>${b.san}${b.nag || ""}</span><span class="pgn-ev">${formatEval(state.evalCache.get(`pre:${b.fen}`))}</span>`;
        bCell.onclick = () => goToMainPly(b.ply, { scroll: false });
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

  // ==================== TOC Drawer & Prev/Next Game Nav ====================
  function buildTocDrawer() {
    const bookMeta = (window.CHESS_BOOK_CATALOG || []).find((b) => b.id === bookId) ||
      (window.CHESS_BOOK_CATALOG || [])[0];
    const chapters = bookMeta ? bookMeta.chapters : [];

    el.tocList.innerHTML = "";
    const flatReady = [];

    chapters.forEach((sec) => {
      const h = document.createElement("div");
      h.className = "toc-chapter-title";
      h.textContent = sec.title;
      el.tocList.appendChild(h);

      sec.games.forEach((g) => {
        if (g.ready) flatReady.push(g);
        const isCurrent = g.id === game.id;
        const item = document.createElement(g.ready && !isCurrent ? "a" : "div");
        item.className =
          "toc-item " +
          (isCurrent ? "available" : g.ready ? "ready-link" : "upcoming");
        if (g.ready && !isCurrent) {
          item.href = `reader.html?book=${bookId}&game=${g.id}`;
          item.style.textDecoration = "none";
          item.style.cursor = "pointer";
        }
        item.innerHTML = `<span>对局 ${g.num} · ${g.title}</span><span class="toc-badge">${
          isCurrent ? "当前" : g.ready ? "可阅读" : g.meta
        }</span>`;
        if (isCurrent) {
          item.setAttribute("aria-current", "page");
          item.onclick = closeToc;
        }
        el.tocList.appendChild(item);
      });
    });

    // Populate prev/next game buttons in colophon
    const navWrap = document.getElementById("colophon-game-nav");
    if (navWrap) {
      navWrap.innerHTML = "";
      const curIdx = flatReady.findIndex((g) => g.id === game.id);
      if (curIdx > 0) {
        const prev = flatReady[curIdx - 1];
        const a = document.createElement("a");
        a.className = "ui-btn";
        a.href = `reader.html?book=${bookId}&game=${prev.id}`;
        a.textContent = `← 上一局：对局 ${prev.num} · ${prev.title}`;
        navWrap.appendChild(a);
      }
      if (curIdx >= 0 && curIdx < flatReady.length - 1) {
        const next = flatReady[curIdx + 1];
        const a = document.createElement("a");
        a.className = "ui-btn ui-btn-primary";
        a.href = `reader.html?book=${bookId}&game=${next.id}`;
        a.textContent = `下一局：对局 ${next.num} · ${next.title} →`;
        navWrap.appendChild(a);
      }
    }
  }

  function openToc() {
    el.tocBackdrop.hidden = false;
    el.tocDrawer.classList.add("open");
    el.tocDrawer.setAttribute("aria-hidden", "false");
    const current = el.tocList.querySelector(".available");
    if (current) {
      const row = current.getBoundingClientRect();
      const list = el.tocList.getBoundingClientRect();
      el.tocList.scrollTop += row.top - list.top - (list.height - row.height) / 2;
    }
  }

  function closeToc() {
    el.tocBackdrop.hidden = true;
    el.tocDrawer.classList.remove("open");
    el.tocDrawer.setAttribute("aria-hidden", "true");
  }

  // ==================== Master Sync ====================
  const notePlies = game.moves.filter(m => m.blocks.some(b => b.source === "fischer")).map(m => m.ply);
  const noteNav = document.getElementById("note-nav");
  if (notePlies.length) {
    noteNav.hidden = false;
    noteNav.onclick = event => {
      const button = event.target.closest("button");
      if (!button) return;
      stopAutoPlay();
      goToMainPly(Number(button.dataset.target));
    };
  }

  function syncUI(opts = {}) {
    renderBoard();
    highlightActiveBookCard(opts.scrollBook !== false);
    if (game.focus) {
      const active = el.bookContent.querySelector(".move-card.active");
      const m = game.moves[state.mainPly - 1];
      el.note.hidden = !m && state.mode === "main";
      const caption = el.note.querySelector("p");
      caption.textContent = "";
      if (state.mode === "main" && m) {
        caption.textContent = m.moveNumber + (m.side === "white" ? "." : "...") + m.san;
        for (const note of active.querySelectorAll(".note-fischer")) {
          const text = document.createElement("span");
          text.className = "mobile-note";
          text.textContent = note.textContent;
          caption.appendChild(text);
        }
      }
      if (notePlies.length) {
        const prev = notePlies.findLast(ply => ply < state.mainPly);
        const next = notePlies.find(ply => ply > state.mainPly);
        const [back, forward] = noteNav.querySelectorAll("button");
        back.disabled = state.mainPly === 0;
        back.dataset.target = prev || 0;
        back.textContent = prev ? "‹ 上一条评注" : "‹ 导言";
        forward.disabled = next === undefined;
        forward.dataset.target = next || state.mainPly;
        noteNav.querySelector("span").textContent =
          `${notePlies.filter(ply => ply <= state.mainPly).length} / ${notePlies.length} 处评注`;
      }
    }
    renderEvalChart();
    requestEngineAnalysis(false);
    if (!state.autoPlayTimer) window.ChessReadingStats?.position?.(state.mode, state.mainPly);
  }

  // ==================== Event Wiring ====================
  el.btnFirst.onclick = () => { stopAutoPlay(); goToMainPly(0); };
  el.btnPrev.onclick = stepBackward;
  el.btnPlay.onclick = toggleAutoPlay;
  el.btnNext.onclick = () => { stopAutoPlay(); stepForward(); };
  el.btnLast.onclick = () => { stopAutoPlay(); goToMainPly(game.moves.length); };
  el.btnReplayStart.onclick = () => { stopAutoPlay(); goToMainPly(0, { scroll: true }); window.scrollTo({ top: 0, behavior: "smooth" }); };

  el.btnFlip.onclick = () => {
    state.orientation = state.orientation === "white" ? "black" : "white";
    renderBoard();
    renderEnginePanel(state.currentEval, false);
  };

  el.btnBranchBack.onclick = stepBackward;
  el.btnReturnMain.onclick = returnToText;

  // Preferences Popover
  el.btnPrefs.onclick = (e) => {
    e.stopPropagation();
    const opening = el.prefsPopover.hidden;
    el.prefsPopover.hidden = !opening;
    el.btnPrefs.setAttribute("aria-expanded", String(opening));
    el.btnPrefs.classList.toggle("active", opening);
  };

  document.addEventListener("click", (e) => {
    if (!el.prefsPopover.hidden && !el.prefsPopover.contains(e.target) && !el.btnPrefs.contains(e.target)) {
      el.prefsPopover.hidden = true;
      el.btnPrefs.setAttribute("aria-expanded", "false");
      el.btnPrefs.classList.remove("active");
    }
  });

  function refreshEngine() {
    updateEngineStatusPill(state.localEngineAvailable);
    if (el.engineEnabled.checked && !state.localEngineAvailable) browserEngine?.init();
    requestEngineAnalysis(false);
  }

  for (const toggle of displayToggles) {
    toggle.onchange = () => {
      saveDisplay();
      if (toggle === el.engineEnabled) return refreshEngine();
      applyVisibility();
      if (toggle === el.toggleEvalBar) layoutBoard();
      if (toggle === el.toggleBookArrows || toggle === el.toggleEngineArrow) renderShapes();
    };
  }
  for (const button of themes) {
    button.onclick = () => {
      setTheme(button.dataset.theme);
      saveDisplay();
    };
  }

  function refreshDisplay() {
    const engineWasEnabled = el.engineEnabled.checked;
    restoreDisplay();
    layoutBoard();
    if (engineWasEnabled !== el.engineEnabled.checked) refreshEngine();
    else renderShapes();
  }
  window.addEventListener("storage", event => {
    if (event.key === displayKey || event.key === null) refreshDisplay();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) refreshDisplay();
  });

  el.engineDepthSelect.onchange = () => { state.engineDepth = Number(el.engineDepthSelect.value); requestEngineAnalysis(false); };
  el.btnReanalyze.onclick = () => {
    if (!state.localEngineAvailable && !(browserEngine && !browserEngine.failed)) {
      showToast(`未连接实时引擎，当前展示预置深度 ${preDepth} 分析`);
    }
    requestEngineAnalysis(true);
  };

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

  el.btnCopyFen.onclick = async () => {
    try {
      await navigator.clipboard.writeText(currentPositionInfo().fen);
      showToast("已复制当前 FEN");
    } catch (_) {
      showToast("复制失败");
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

  el.tocToggle.onclick = openToc;
  el.tocClose.onclick = closeToc;
  el.tocBackdrop.onclick = closeToc;

  // Portrait mobile rotate hint dismiss (persists for current session)
  const rotateHint = document.getElementById("rotate-hint");
  const rotateClose = document.getElementById("rotate-hint-close");
  if (rotateHint && rotateClose) {
    try {
      if (sessionStorage.getItem("chessbook_hide_rotate_hint") === "1") {
        rotateHint.classList.add("dismissed");
      }
    } catch (_) {}
    rotateClose.onclick = () => {
      rotateHint.classList.add("dismissed");
      try { sessionStorage.setItem("chessbook_hide_rotate_hint", "1"); } catch (_) {}
    };
  }

  // Trigger Chessground redraw smoothly when device rotates between portrait and landscape
  window.addEventListener("orientationchange", () => setTimeout(() => cg.redrawAll(), 120));
  window.addEventListener("resize", () => cg.redrawAll());

  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA") return;
    if (e.key === "ArrowLeft") { e.preventDefault(); stepBackward(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); stopAutoPlay(); stepForward(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); stopAutoPlay(); goToMainPly(0); }
    else if (e.key === "ArrowDown") { e.preventDefault(); stopAutoPlay(); goToMainPly(game.moves.length); }
    else if (e.key === " ") { e.preventDefault(); toggleAutoPlay(); }
    else if (e.key.toLowerCase() === "f") { e.preventDefault(); el.btnFlip.click(); }
    else if (e.key === "Escape") {
      if (!el.prefsPopover.hidden) {
        el.prefsPopover.hidden = true;
        el.btnPrefs.classList.remove("active");
      } else if (el.tocDrawer.classList.contains("open")) {
        closeToc();
      } else if (state.mode !== "main") {
        returnToText();
      }
    }
  });

  // ==================== Init ====================
  if (game.preDepth) {
    el.engineDepthSelect.add(new Option("深度 " + preDepth, preDepth, true, true), 0);
    el.engineDepthSelect.value = String(preDepth);
  }
  buildBookContent();
  buildPgnGrid();
  buildTocDrawer();
  const requestedPly = Number(params.get("ply"));
  if (Number.isInteger(requestedPly) && requestedPly > 0 && requestedPly <= game.moves.length) {
    state.mainPly = requestedPly;
  }
  syncUI({ scrollBook: false });
  if (state.mainPly) {
    el.bookContent.querySelector(".move-card.active")?.scrollIntoView({ block: "center" });
  }
  window.ChessReadingStats?.startGame(game.id, bookId);
  checkLocalEngine();
};
