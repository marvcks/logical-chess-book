(() => {
  "use strict";
  const {Chess, Chessground, parseFen, makeFen, parseUci, makeSan, chessgroundDests} = ChessLib;
  const {exercises, chapters} = ENDGAME_BOOK;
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

  const key = "workbook.2019.v1";
  let saved = {star: {}, done: {}, last: 1};
  try { Object.assign(saved, JSON.parse(localStorage.getItem(key))); } catch {}
  function save() {
    try { localStorage.setItem(key, JSON.stringify(saved)); }
    catch { text("status", "浏览器未允许存储，本次记录仅在当前页面有效。"); }
  }

  let id, item, pos, orientation = "white", line, cursor, title, timer, analyzing, request = 0;
  const board = Chessground($("board"), {
    coordinates: true, movable: {free: false, events: {after: move}},
    premovable: {enabled: false}, animation: {enabled: true, duration: 180},
    drawable: {enabled: true, visible: true}
  });
  const position = fen => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const format = cp => Math.abs(cp) >= 9900 ? (cp > 0 ? "白杀 " : "黑杀 ") + (10000 - Math.abs(cp)) :
    (cp > 0 ? "+" : "") + (cp / 100).toFixed(2);
  function marks() {
    for (const k of ["done", "star"]) pressed(k, !!saved[k][id]);
    text("star", saved.star[id] ? "★ 已收藏" : "☆ 收藏");
    text("done", saved.done[id] ? "✓ 已完成" : "○ 标记完成");
  }
  for (const k of ["done", "star"]) $(k).onclick = () => {
    if (saved[k][id]) delete saved[k][id];
    else saved[k][id] = true;
    marks();
    save();
  };

  let localBook;
  function pageLinks() {
    if (!localBook) return;
    $("links").hidden = false;
    for (const [link, page, label] of [["questionPage", item.page, "题图"], ["answerPage", item.answer, "解答"]]) {
      $(link).href = localBook + "#page=" + page;
      text(link, label + " · 第 " + page + " 页 ↗");
    }
  }
  $("pdf").onchange = () => {
    const pdf = $("pdf").files[0];
    if (localBook) URL.revokeObjectURL(localBook);
    localBook = null;
    $("links").hidden = true;
    if (!pdf || !/\.pdf$/i.test(pdf.name)) return;
    localBook = URL.createObjectURL(pdf);
    pageLinks();
  };

  function openExercise(number) {
    if (!Number.isInteger(number) || !exercises[number - 1]) number = 1;
    id = saved.last = number;
    item = exercises[id - 1];
    pageLinks();
    history.replaceState(null, "", "?n=" + id);
    document.title = "第 " + id + " 题 · " + chapters[item.chapter][1] + "｜必须掌握的 100 个残局";
    text("chapter", "第 " + (item.chapter + 1) + " 章　" + chapters[item.chapter][1] + "  ▾");
    text("guide", chapters[item.chapter][2]);
    text("number", "练习 " + String(id).padStart(3, "0") + " / " + exercises.length);
    text("prompt", item.question);
    text("note", item.note);
    text("source", "题图 p. " + item.page + "　解答 p. " + item.answer);
    $("lesson").open = false;
    $("back").disabled = id === 1;
    $("forward").disabled = id === exercises.length;
    $("options").replaceChildren();
    const initial = position(item.fen);
    if (item.sample) button($("options"), "载入题中着法", () => {
      loadLine(item.sample.split(" "), 0, "题中着法");
      text("status", "用棋盘下方的箭头逐步回放，找出走错的几步。");
    });
    for (const u of item.sample ? [] : item.choices) {
      const b = button($("options"), makeSan(initial, parseUci(u)), () => {
        loadLine([u], 1, "试走");
      });
      b.title = "从题图试走";
    }
    $("lines").replaceChildren();
    item.lines.forEach(([cp, moves, depth], i) => {
      const path = moves.split(" ");
      const b = button($("lines"), makeSan(initial, parseUci(path[0])) + " ", () =>
        loadLine(path, 1, "参考线"));
      b.append(Object.assign(document.createElement("span"), {textContent: format(cp)}));
      b.title = "分析深度 " + depth + " · 点击回放";
    });
    analyzing = false;
    pressed("engine", false);
    reveal(false);
    loadLine([], 0, "试走");
    marks();
    save();
    window.scrollTo({top: 0, behavior: "instant"});
  }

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
    const tmp = position(item.fen);
    $("moves").replaceChildren();
    button($("moves"), "题图", () => go(0), step === 0 ? "active" : "");
    pos = position(item.fen);
    line.forEach((u, i) => {
      const m = parseUci(u);
      const prefix = tmp.turn === "white" ? tmp.fullmoves + "." : i === 0 ? "1..." : "";
      button($("moves"), prefix + makeSan(tmp, m), () => go(i + 1), step === i + 1 ? "active" : "");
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
    $("history").hidden = !line.length;
    text("route", title);
    text("step", step + " / " + line.length + " 步");
    for (const [i, el] of Array.from($("lines").children).entries()) {
      el.classList.toggle("active", item.lines[i][1].split(" ")[0] === line[0]);
    }
    let tip = "点击或拖动棋子试走。";
    if (item.choices.length && !item.sample) tip = "在棋盘上试走，或点选上方的候选着法。";
    if (title === "参考线" && !step) tip = "点下方播放键回放参考线，或在首着对比中换一条路线。";
    if (step) {
      const match = item.lines.find(([, path]) => path.split(" ")[0] === line[0]);
      if (terminal) tip = end + "。可回退一步，试试另一条路线。";
      else if (title !== "试走") tip = step === line.length ? "参考线已结束。可以继续走棋，或回到任意一步。" : "用棋盘下方的箭头逐步回放，也可以随时改走。";
      else if (match) tip = "首着在参考线中。可继续试走，或展开参考线对比后续。";
      else tip = "这是参考线以外的走法。开启引擎可以检查当前局面。";
    }
    text("status", tip);
    analyze(fen);
  }
  function go(n) { stop(); show(Math.min(line.length, Math.max(0, n))); }
  function play(u) {
    if (!pos.isLegal(parseUci(u))) return show(cursor);
    loadLine([...line.slice(0, cursor), u], cursor + 1, "试走");
  }
  function move(from, to) {
    stop();
    const u = from + to;
    if (pos.isLegal(parseUci(u + "q"))) {
      const dialog = $("promote");
      dialog.returnValue = "";
      dialog.onclose = () => dialog.returnValue ? play(u + dialog.returnValue) : show(cursor);
      dialog.showModal();
    } else play(u);
  }
  $("promote").querySelectorAll("button").forEach(b => b.onclick = () => $("promote").close(b.value));
  $("prev").onclick = () => go(cursor - 1);
  $("next").onclick = () => go(cursor + 1);
  $("reset").onclick = () => loadLine([], 0, "试走");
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
  function reveal(on) {
    $("solution").hidden = !on;
    $("answer").setAttribute("aria-expanded", String(on));
    text("answer", on ? "收起参考线" : "查看参考线");
  }
  $("answer").onclick = () => {
    const on = $("solution").hidden;
    reveal(on);
    if (on && title === "试走") {
      const match = item.lines.find(([, path]) => path.split(" ").slice(0, cursor).join(" ") === line.slice(0, cursor).join(" "));
      if (match) loadLine(match[1].split(" "), cursor, "参考线");
    }
    if (!on && title === "参考线") loadLine([], 0, "试走");
  };

  function analyze(fen) {
    const token = ++request;
    const box = $("live");
    box.hidden = !analyzing;
    BrowserStockfish.stop();
    if (!analyzing) return;
    if (pos.isEnd()) { text("live", "对局已结束"); return; }
    text("live", "Stockfish 18 正在分析…");
    const fail = () => { if (token === request) text("live", "引擎加载失败，请检查网络。仍可使用内置参考线。"); };
    BrowserStockfish.analyze(fen, 18, 3, result => {
      if (token !== request || !result) return;
      box.replaceChildren();
      box.append(Object.assign(document.createElement("small"), {textContent: "Stockfish 18 · 深度 " + result.depth + " · 白方视角 · 点击走第一步"}));
      for (const l of result.lines) {
        const label = l.mate == null ? format(l.scoreCp) : (l.mate > 0 ? "白杀 " : "黑杀 ") + Math.abs(l.mate);
        button(box, label + "　" + l.pv.slice(0, 5).map(m => m.san).join(" "), () => play(l.pv[0].uci));
      }
    }).then(r => { if (!r) fail(); }).catch(fail);
  }
  $("engine").onclick = () => {
    analyzing = !analyzing;
    pressed("engine", analyzing);
    analyze(makeFen(pos.toSetup()));
  };
  $("back").onclick = () => openExercise(id - 1);
  $("forward").onclick = () => openExercise(id + 1);
  $("random").onclick = () => openExercise(1 + (id + Math.floor(Math.random() * (exercises.length - 1))) % exercises.length);
  function contents() {
    const f = $("filter").value;
    const done = Object.keys(saved.done).length;
    $("progress").value = done;
    text("progress", "本机已完成 " + done + " / 300　·　收藏 " + Object.keys(saved.star).length + " 题");
    const box = $("contents");
    box.replaceChildren();
    chapters.forEach(([start, name], i) => {
      const end = (chapters[i + 1]?.[0] || exercises.length + 1) - 1;
      const group = document.createElement("details");
      const heading = document.createElement("summary");
      const grid = document.createElement("div");
      grid.className = "wrap";
      let count = 0;
      for (let n = start; n <= end; n++) {
        if (saved.done[n]) count++;
        if (f === "todo" ? saved.done[n] : f !== "all" && !saved[f][n]) continue;
        const b = button(grid, n, () => { $("index").close(); openExercise(n); });
        b.classList.toggle("done", !!saved.done[n]);
        b.classList.toggle("star", !!saved.star[n]);
        b.classList.toggle("active", n === id);
        b.title = exercises[n - 1].question;
      }
      if (!grid.children.length) return;
      heading.textContent = (i + 1) + "　" + name;
      heading.append(Object.assign(document.createElement("small"), {textContent: count + " / " + (end - start + 1)}));
      group.open = i === item.chapter || f !== "all";
      group.append(heading, grid);
      box.append(group);
    });
    if (!box.children.length) box.textContent = "这个分类下暂无练习。";
  }
  $("chapter").onclick = $("open").onclick = () => {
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
    openExercise(Number($("target").value));
    $("target").value = "";
  };
  document.addEventListener("keydown", e => {
    if (document.querySelector("dialog[open]") || e.metaKey || e.altKey || e.ctrlKey) return;
    if (e.key === "ArrowRight") go(cursor + 1);
    if (e.key === "ArrowLeft") go(cursor - 1);
  });
  openExercise(Number(new URLSearchParams(location.search).get("n") || saved.last));
})();
