(() => {
  "use strict";
  const {Chess, Chessground, parseFen, makeFen, parseUci, makeSan, chessgroundDests} = ChessLib;
  const {books, chapters} = ENDGAME_BOOK;
  const $ = id => document.getElementById(id);
  const text = (id, value) => $(id).textContent = value;
  const pressed = (id, value) => $(id).setAttribute("aria-pressed", String(value));
  function button(parent, label, fn, style = "") {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = fn;
    b.className = style;
    parent.append(b);
    return b;
  }

  const key = "endgames.2015.v1";
  let saved = {star: {}, done: {}, last: 1};
  try { Object.assign(saved, JSON.parse(localStorage.getItem(key))); } catch {}
  function save() {
    try { localStorage.setItem(key, JSON.stringify(saved)); }
    catch { text("status", "浏览器未允许存储，本次记录仅在当前页面有效。"); }
  }

  let id, item, fig, pos, orientation = "white", line, cursor, title, timer;
  const board = Chessground($("board"), {
    fen: "8/8/8/8/8/8/8/8", coordinates: true, movable: {free: false, events: {after: move}},
    premovable: {enabled: false}, animation: {enabled: true, duration: 180},
    drawable: {enabled: true, visible: true}
  });
  const position = fen => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  function marks() {
    for (const k of ["done", "star"]) pressed(k, !!saved[k][id]);
    text("star", saved.star[id] ? "★ 已收藏" : "☆ 收藏");
    text("done", saved.done[id] ? "✓ 已读" : "○ 标为已读");
  }
  for (const k of ["done", "star"]) $(k).onclick = () => {
    if (saved[k][id]) delete saved[k][id];
    else saved[k][id] = true;
    marks();
    save();
  };

  function openBook(number) {
    id = saved.last = Number.isInteger(number) && books[number - 1] ? number : 1;
    item = books[id - 1];
    history.replaceState(null, "", (location.protocol === "file:" ? "#" : "?") + "n=" + id);
    document.title = item.title + "｜必须掌握的 100 个残局";
    text("chapter", "第 " + item.ch + " 章　" + chapters[item.ch] + "  ▾");
    text("number", "ENDGAME  " + String(id).padStart(2, "0") + " / 100");
    text("title", item.title);
    text("lead", item.lead);
    text("guide", item.guide);
    text("english", item.en);
    text("source", "增订版 PDF · 第 " + item.page + " 页");
    $("back").disabled = id === 1;
    $("forward").disabled = id === books.length;
    $("figure").replaceChildren();
    item.figs.forEach((f, i) => {
      const name = f.caption?.match(/^Position [0-9.]+( · [bh]2)?/)?.[0].replace("Position ", "") || String(i+1);
      $("figure").add(new Option("图 " + name + (f.lines.length ? "" : " · 对照"), i));
    });
    $("figure").disabled = item.figs.length === 1;
    selectFigure(0);
    marks();
    save();
    window.scrollTo({top: 0, behavior: "instant"});
  }
  function selectFigure(i, variation = 0, step = 0) {
    $("figure").value = i;
    fig = {...item.figs[i]};
    $("switch").hidden = !fig.switch;
    $("hint").hidden = !fig.hint;
    text("hint", fig.hint || "");
    const select = $("variation");
    select.replaceChildren();
    fig.lines.forEach((path, j) => {
      const moves = path.split(" ");
      const mainLine = fig.lines[0].split(" ");
      const first = moves.findIndex((m,k) => m !== mainLine[k]);
      const p = position(fig.fen);
      for (const u of moves.slice(0, Math.max(0, first))) p.play(parseUci(u));
      const san = p.fullmoves + (p.turn === "white" ? "." : "...") + makeSan(p, parseUci(moves[Math.max(0, first)]));
      select.add(new Option((j ? "变化 " + j : "演示") + " · " + san + (fig.marks?.[j]?.[Math.max(0, first)+1] || ""), j));
    });
    if (!fig.lines.length) select.add(new Option("自由试走", 0));
    select.disabled = fig.lines.length < 2;
    select.value = variation;
    loadSelected(step);
  }
  function loadSelected(step = 0) {
    const j = Number($("variation").value);
    loadLine(fig.lines[j]?.split(" ") || [], step, fig.lines.length ? (j ? "书中变化 " + j : "书中走法") : "对照图");
  }
  function focusBoard() {
    if ($("board").getBoundingClientRect().top < 0) document.querySelector(".desk").scrollIntoView({block:"start", behavior:"instant"});
  }
  $("switch").onclick = () => {
    fig.fen = fig.fen.replace(/ [wb] /, turn => turn === " w " ? " b " : " w ");
    loadLine([], 0, "对照图");
  };
  $("figure").onchange = e => { selectFigure(Number(e.target.value)); focusBoard(); };
  $("variation").onchange = () => { loadSelected(); focusBoard(); };
  function stop() {
    clearInterval(timer);
    timer = null;
    text("play", "▶");
    $("play").setAttribute("aria-label", "播放当前路线");
  }
  function loadLine(path, step, name) {
    stop();
    line = path;
    title = name;
    board.setShapes([]);
    show(step);
  }
  function show(step) {
    cursor = step;
    const tmp = position(fig.fen);
    $("moves").replaceChildren();
    button($("moves"), "原图", () => { go(0); focusBoard(); }, step === 0 ? "active" : "");
    pos = position(fig.fen);
    line.forEach((u, i) => {
      const m = parseUci(u);
      const prefix = tmp.turn === "white" ? tmp.fullmoves + "." : i === 0 ? tmp.fullmoves + "..." : "";
      const mark = title === "自由试走" ? "" : fig.marks?.[$("variation").value]?.[i+1] || "";
      button($("moves"), prefix + makeSan(tmp, m) + mark, () => { go(i + 1); focusBoard(); }, step === i + 1 ? "active" : "");
      tmp.play(m);
      if (i < step) pos.play(m);
    });
    const color = pos.turn === "white" ? "白" : "黑";
    const terminal = pos.isEnd();
    const end = pos.isCheckmate() ? color + "方被将死" : "和棋";
    text("turn", terminal ? end : color + "方" + (step ? "走棋" : "先走") + (pos.isCheck() ? " · 被将军" : ""));
    $("turn").className = pos.turn;
    const last = line[step - 1];
    const fen = makeFen(pos.toSetup());
    board.set({fen, orientation, turnColor: pos.turn, check: pos.isCheck() ? pos.turn : false,
      lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : undefined,
      movable: {color: terminal ? undefined : pos.turn, dests: terminal ? new Map() : chessgroundDests(pos)}});
    $("prev").disabled = step === 0;
    $("next").disabled = step === line.length;
    $("play").disabled = !line.length;
    text("route", title);
    $("switch").disabled = step !== 0;
    text("step", step + " / " + line.length + " 步");
    text("status", title === "自由试走" ? "已转入自由试走，重置可回到书中走法。" :
      line.length ? "点选着法或按左右键回放。! 表示好着，? 表示失误。" : "这是一张对照图，可在棋盘上自由试走。");
    board.setAutoShapes(id === 1 && Number($("figure").value) <= 1 && pos.board.get(24)?.role === "pawn"
      ? ["a4a8", "a8e8", "e8e4", "e4a4"].map(u => ({orig:u.slice(0,2), dest:u.slice(2), brush:"green"})) : []);
  }
  function go(n) { stop(); show(Math.min(line.length, Math.max(0, n))); }
  function play(u) {
    if (!pos.isLegal(parseUci(u))) return show(cursor);
    if (line[cursor] === u) return go(cursor + 1);
    loadLine([...line.slice(0, cursor), u], cursor + 1, "自由试走");
  }
  const promotion = $("promote");
  function alignPromotion() {
    if (!promotion.open) return;
    const {left, top, width, height} = $("board").getBoundingClientRect();
    Object.assign(promotion.style, {
      left: left + "px", top: top + "px", width: width + "px", height: height + "px"
    });
  }
  window.addEventListener("scroll", alignPromotion, {passive: true});
  window.addEventListener("resize", alignPromotion);
  new ResizeObserver(alignPromotion).observe($("board"));
  promotion.onclick = e => promotion.close(e.target.closest("button")?.value || "");
  promotion.onkeydown = e => {
    if (!e.metaKey && !e.altKey && !e.ctrlKey && /^[qnrb]$/i.test(e.key)) {
      e.preventDefault();
      promotion.close(e.key.toLowerCase());
    }
  };
  function move(from, to) {
    stop();
    const u = from + to;
    if (!pos.isLegal(parseUci(u + "q"))) return play(u);

    const file = "abcdefgh".indexOf(to[0]);
    const column = orientation === "white" ? file : 7 - file;
    promotion.style.setProperty("--file", column);
    promotion.classList.toggle("from-bottom", pos.turn !== orientation);
    for (const piece of promotion.querySelectorAll("piece")) {
      piece.classList.toggle("white", pos.turn === "white");
      piece.classList.toggle("black", pos.turn === "black");
    }
    promotion.returnValue = "";
    promotion.onclose = () => promotion.returnValue ? play(u + promotion.returnValue) : show(cursor);
    promotion.showModal();
    alignPromotion();
  }
  $("prev").onclick = () => go(cursor - 1);
  $("next").onclick = () => go(cursor + 1);
  $("reset").onclick = () => loadSelected();
  $("flip").onclick = () => {
    orientation = orientation === "white" ? "black" : "white";
    board.set({orientation});
  };
  $("play").onclick = () => {
    if (timer) return stop();
    if (cursor === line.length) show(0);
    text("play", "Ⅱ");
    $("play").setAttribute("aria-label", "暂停回放");
    timer = setInterval(() => {
      show(cursor + 1);
      if (cursor === line.length) stop();
    }, 1100);
  };
  $("copy").onclick = async () => {
    const fen = makeFen(pos.toSetup());
    try { await navigator.clipboard.writeText(fen); text("copy", "已复制"); setTimeout(() => text("copy", "复制 FEN"), 1400); }
    catch { window.prompt("复制当前局面 FEN", fen); }
  };
  $("back").onclick = () => openBook(id - 1);
  $("forward").onclick = () => openBook(id + 1);
  function contents() {
    const f = $("filter").value;
    const done = Object.keys(saved.done).length;
    document.querySelector("progress").value = done;
    text("progress", "已读 " + done + " / 100　·　收藏 " + Object.keys(saved.star).length + " 例");
    const box = $("contents");
    box.replaceChildren();
    for (const [ch, name] of Object.entries(chapters)) {
      const group = document.createElement("details");
      const heading = document.createElement("summary");
      const grid = document.createElement("div");
      grid.className = "wrap";
      const lessons = books.filter(b => b.ch === Number(ch));
      for (const {n, title} of lessons) {
        if (f === "todo" ? saved.done[n] : f !== "all" && !saved[f][n]) continue;
        const b = button(grid, String(n).padStart(2,"0") + "　" + title, () => { $("index").close(); openBook(n); });
        b.classList.toggle("done", !!saved.done[n]);
        b.classList.toggle("star", !!saved.star[n]);
        b.classList.toggle("active", n === id);
      }
      if (!grid.children.length) continue;
      heading.textContent = ch + "　" + name;
      heading.append(Object.assign(document.createElement("small"), {textContent: lessons.filter(b => saved.done[b.n]).length + " / " + lessons.length}));
      group.open = Number(ch) === item.ch || f !== "all";
      group.append(heading, grid);
      box.append(group);
    }
    if (!box.children.length) box.textContent = "这个分类下暂无残局。";
  }
  $("toc").onclick = $("chapter").onclick = $("open").onclick = () => {
    stop();
    $("filter").value = "all";
    contents();
    $("index").showModal();
    $("contents").querySelector(".active")?.scrollIntoView({block:"nearest"});
  };
  $("filter").onchange = contents;
  $("close").onclick = () => $("index").close();
  $("jump").onsubmit = e => {
    e.preventDefault();
    $("index").close();
    openBook(Number($("target").value));
    $("target").value = "";
  };
  document.addEventListener("keydown", e => {
    if (e.target.matches("input, select") || document.querySelector("dialog[open]") || e.metaKey || e.altKey || e.ctrlKey) return;
    if (e.key === "ArrowRight") go(cursor + 1);
    if (e.key === "ArrowLeft") go(cursor - 1);
  });
  openBook(Number(new URLSearchParams(location.hash.slice(1)).get("n") || new URLSearchParams(location.search).get("n") || saved.last));
})();
