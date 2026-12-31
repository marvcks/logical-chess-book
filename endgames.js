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

  const themeKey = "chessbook.endgameTheme";
  const palettes = [...document.querySelectorAll(".themes button")];
  function theme(value) {
    const selected = palettes.some(b => b.dataset.theme === value) ? value : "walnut";
    document.body.dataset.boardTheme = selected;
    for (const b of palettes) b.setAttribute("aria-pressed", b.dataset.theme === selected);
  }
  function restoreTheme() {
    try { theme(localStorage.getItem(themeKey) || JSON.parse(localStorage.getItem("chessbook.readerDisplay"))?.theme); }
    catch { theme(); }
  }
  restoreTheme();
  window.addEventListener("storage", restoreTheme);
  for (const b of palettes) b.onclick = () => {
    theme(b.dataset.theme);
    try { localStorage.setItem(themeKey, b.dataset.theme); } catch {}
  };
  $("settings").onclick = () => { stop(); $("preferences").showModal(); };
  $("closePrefs").onclick = () => $("preferences").close();
  $("preferences").onclick = e => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) e.currentTarget.close();
  };

  const key = "endgames.2015.v1";
  let saved = {star: {}, done: {}, solved: {}, last: 1};
  try { Object.assign(saved, JSON.parse(localStorage.getItem(key))); } catch {}
  function save() {
    try { localStorage.setItem(key, JSON.stringify(saved)); }
    catch { text("status", "浏览器未允许存储，本次记录仅在当前页面有效。"); }
  }

  let id, item, fig, pos, orientation = "white", line, cursor, timer;
  const board = Chessground($("board"), {
    fen: "8/8/8/8/8/8/8/8", coordinates: true, coordinatesOnSquares: false, movable: {free: false, events: {after: move}},
    premovable: {enabled: false}, animation: {enabled: true, duration: 180},
    drawable: {enabled: true, visible: true}
  });
  const position = fen => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  function marks() {
    for (const k of ["done", "star"]) pressed(k, !!saved[k][id]);
    text("star", saved.star[id] ? "★" : "☆");
    $("star").title = saved.star[id] ? "取消收藏" : "收藏本课";
    text("done", saved.done[id] ? "✓ 已读" : "○ 标为已读");
  }
  for (const k of ["done", "star"]) $(k).onclick = () => {
    if (saved[k][id]) delete saved[k][id];
    else saved[k][id] = true;
    marks();
    save();
  };

  let index, lesson, commentary, paths, branch, revealed, practicing, free, feedback;
  let session, preview, answerFrom;
  const studies = window.ENDGAME_STUDY || books.map(b => b.figs.map((f,i) => ({
    topic: "示例 " + (i+1), question: "轮到你走，怎样完成目标？"
  })));
  const tag = mark => ({"!":"好着","!!":"妙着","?":"失误","??":"严重失误","?!":"值得商榷","!?":"有趣的尝试"})[mark];
  const mistake = mark => mark === "?" || mark === "??";
  const diagramName = f => f.caption?.replace(/^Position /,"图 ") || "对照图";
  function openBook(number, example = 0) {
    id = saved.last = Number.isInteger(number) && books[number - 1] ? number : 1;
    item = books[id - 1];
    text("chapter", "第 " + item.ch + " 章　" + chapters[item.ch] + "  ▾");
    text("number", "第 " + id + " 课");
    text("title", item.title);
    text("english", item.en);

    text("source", "全书 " + id + " / 100 课　·　PDF 第 " + item.page + " 页起");
    marks();
    selectFigure(Number.isInteger(example) && item.figs[example] ? example : 0);
  }
  function toggleList(open) {
    $("topics").hidden = !open;
    $("list").setAttribute("aria-expanded", open);
    $("list").title = open ? "收起示例" : "本课全部示例";
  }
  $("list").onclick = () => { stop(); toggleList($("topics").hidden); };
  function selectFigure(i) {
    index = saved.example = i;
    fig = {...item.figs[i]};
    lesson = studies[id-1][i];
    text("lead",window.ENDGAME_COMMENTARY?.ideas[id-1] || item.guide);
    save();
    document.title = lesson.topic + " · " + item.title + "｜必须掌握的 100 个残局";
    $("switch").hidden = !fig.switch;
    text("count", "示例 " + (i+1) + " / " + item.figs.length);
    $("list").hidden = item.figs.length < 2;
    $("topics").replaceChildren();
    toggleList(false);
    studies[id-1].forEach((entry, k) => {
      const style = k === i ? "active" : "";
      const choose = () => selectFigure(k);
      const row = button($("topics"),entry.topic,choose,style);
      row.prepend(Object.assign(document.createElement("span"),{textContent:String(k+1).padStart(2,"0")}));
      row.append(Object.assign(document.createElement("small"),{textContent:diagramName(item.figs[k])}));
      if (i === k) row.setAttribute("aria-current","step");
    });
    text("figure",diagramName(fig));
    text("topic",lesson.topic);
    text("hint",fig.hint || "");
    $("hint").hidden = !fig.hint;
    $("lessonNote").open = false;
    $("compare").open = false;
    $("back").disabled = i === 0 && id === 1;
    text("back",i ? "‹　上一示例" : "‹　上一课");
    const last = i === item.figs.length-1;
    text("forward",!last ? "下一示例　›" : id < books.length ? "下一课　›" : "回到目录");
    $("forward").title = studies[id-1][i+1]?.topic || books[id]?.title || "返回目录";
    board.set({animation:{enabled:false}});
    preparePaths();
    startPuzzle(true);
    board.set({animation:{enabled:true,duration:180}});
    window.scrollTo({top:0,behavior:"instant"});
  }
  function preparePaths() {
    const swapped = fig.fen !== item.figs[index].fen;
    commentary = window.ENDGAME_COMMENTARY?.figures[id + "." + (index+1) + (swapped ? "s" : "")];
    $("reveal").disabled = $("read").disabled = !commentary;
    if (!commentary) {
      paths = [];
      return;
    }
    fig.lines = commentary.demo ? [commentary.demo] : item.figs[index].lines;
    fig.marks = commentary.demo ? [] : item.figs[index].marks;
    paths = fig.lines.map((s,j) => {
      const moves = s.split(" ");
      const p = position(fig.fen);
      return moves.map((u,k) => {
        const m = parseUci(u);
        const san = makeSan(p,m);
        const mark = fig.marks?.[j]?.[k+1] || "";
        const prefix = p.fullmoves + (p.turn === "white" ? "." : "...");
        const note = commentary.steps[commentary.paths[j][k]];
        p.play(m);
        return {u, san, mark, note, label:prefix + san + mark};
      });
    });
    const box = $("branches");
    box.replaceChildren();
    text("alternatives","比较其他走法（" + Math.max(0,paths.length-1) + " 条）");
    paths.forEach((path,j) => {
      if (!j) return;
      const k = fork(j);
      const move = path[k];
      if (!move) return;
      const row = button(box,"",() => { choosePath(j,k+1); focusBoard(); });
      const base = parent(j);
      const before = paths[base][k];
      const prefix = base ? "接 " + paths[base][fork(base)].label + " · " : "";
      row.append(Object.assign(document.createElement("b"),{textContent:move.label}),
        Object.assign(document.createElement("span"),{textContent:
          prefix + (before ? "代替 " + before.label + "　" : "") + (move.note.label || move.note.score || tag(move.mark) || "变化")}));
    });
  }
  // Compare nested variations at the actual played divergence, not at the first
  // move where the whole family of variations differs from the main line.
  function parent(j) {
    let best = 0, shared = -1;
    for (let i=0; i<j; i++) {
      let k=0;
      while (paths[j][k] && paths[j][k].u === paths[i][k]?.u) k++;
      if (k < paths[j].length && k > shared) { best = i; shared = k; }
    }
    return best;
  }
  function fork(j) {
    if (!j) return 0;
    const base = paths[parent(j)];
    return Math.max(0,paths[j].findIndex((m,k) => m.u !== base[k]?.u));
  }
  function focusBoard() {
    const desk = document.querySelector(".desk");
    const box = $("board").getBoundingClientRect();
    if (revealed && !$("topics").hidden) toggleList(false);
    if (revealed && getComputedStyle(desk).position === "static") {
      // On a phone the one full note sits immediately below the board.
      if (box.top < 0 || $("explanation").getBoundingClientRect().bottom > innerHeight)
        desk.scrollIntoView({block:"start",behavior:"instant"});
    } else if (revealed && $("explanation").getBoundingClientRect().top < 0) {
      document.querySelector("main").scrollIntoView({block:"start",behavior:"instant"});
    } else if (box.top < 0 || box.bottom > innerHeight) {
      desk.scrollIntoView({block:"start",behavior:"instant"});
    }
  }
  // A node holds all accepted moves for one decision by the reader.
  // Each value is [fixed reply, next node], or null for the last move.
  let puzzle, node, phase, tone, pending, markerTimer, markedSquare, hintLevel;
  let turns = [];
  const puzzleKey = () => [id,index+1,Number(fig.fen !== item.figs[index].fen)].join("-");
  // Finish an automatic reply before switching modes or browsing the record.
  let queued;
  function schedule(fn, delay) {
    queued = fn;
    pending = setTimeout(settle, delay);
  }
  function settle() {
    clearTimeout(pending);
    const fn = queued;
    queued = null;
    fn?.();
  }
  const sideName = () => puzzle.side === "w" ? "白" : "黑";
  const objective = () => ({win:"保持胜势",draw:"守住和棋",line:"找出解法"})[puzzle.goal];

  function clearVerdict() {
    clearTimeout(markerTimer);
    markedSquare = null;
    $("verdict").hidden = true;
  }
  function placeVerdict() {
    if (!markedSquare) return;
    const mark = $("verdict");
    const file = "abcdefgh".indexOf(markedSquare[0]);
    const rank = Number(markedSquare[1]);
    const x = orientation === "white" ? file : 7-file;
    const y = orientation === "white" ? 8-rank : rank-1;
    mark.style.left = (x + (x === 7 ? .80 : .9))*12.5 + "%";
    mark.style.top = (y + (y === 0 ? .2 : .1))*12.5 + "%";
  }
  function verdict(u, good) {
    clearVerdict();
    markedSquare = u.slice(2,4);
    placeVerdict();
    $("verdict").classList.toggle("good",good);
    $("verdict").hidden = false;
    if (good) markerTimer = setTimeout(clearVerdict,540);
  }
  function cancelPuzzle() {
    clearTimeout(pending);
    queued = null;
    clearVerdict();
    hintLevel = 0;
    tone = feedback = "";
    phase = "";
  }
  function prompt(message,kind = "") {
    tone = kind;
    feedback = message;
  }
  function sayMove(u) { return makeSan(pos,parseUci(u)); }
  function lockBoard() {
    board.set({movable:{color:undefined,dests:new Map()}});
  }
  function startPuzzle(orientToPlayer = false) {
    cancelPuzzle();
    session = preview = null;
    puzzle = ENDGAME_PUZZLES[puzzleKey()];
    if (orientToPlayer) orientation = puzzle.side === "w" ? "white" : "black";
    node = 0;
    turns = [];
    practicing = true;
    revealed = free = false;
    branch = 0;
    $("compare").open = $("lessonNote").open = false;
    phase = puzzle.start ? "waiting" : "ready";
    if (puzzle.start) prompt("你执" + sideName() + "，系统先走。");
    loadLine([],0);
    if (puzzle.start) schedule(() => {
      const san = sayMove(puzzle.start);
      phase = "ready";
      prompt("对方走了 " + san + "，轮到你了。");
      loadLine([puzzle.start],1);
    },550);
  }
  function renderPuzzle() {
    const answer = phase === "answer";
    const reviewing = !answer && cursor < line.length;
    const solved = phase === "solved";
    const locked = reviewing || phase !== "ready";
    const player = "你执" + sideName();
    const objectiveText = player + " · " + objective();
    const defaultText = "在棋盘上走一步，对方会自动应手。";
    const question = fig.fen === item.figs[index].fen ? puzzle.question || lesson.question :
      "已换先。现在" + player + "，怎样才能" + objective() + "？";
    const note = feedback || defaultText;
    $("coach").dataset.tone = $("task").dataset.tone = tone;
    text("question",question);
    text("coach", feedback);
    $("tips").hidden = !feedback;
    text("taskTitle",solved ? "✓ 本题完成" : objectiveText);
    text("taskNote",note);
    text("myCount","你已走 " + turns.length + " 步");
    text("turn",solved ? "本题完成" : phase === "waiting" ? "对方走棋…" :
      player + (pos.isCheck() ? " · 被将军" : " · 轮到你"));
    $("turn").className = puzzle.side === "w" ? "white" : "black";
    $("undo").disabled = !turns.length || (locked && !solved);
    $("switch").disabled = turns.length > 0 || (locked && !solved);
    $("clue").disabled = locked;
    text("clue",hintLevel ? "看走法" : "提示");
    $("nextPuzzle").hidden = !solved || (id === books.length && index === item.figs.length-1);
    $("resume").hidden = !reviewing;
    $("undo").hidden = $("again").hidden = reviewing;
    $("clue").hidden = reviewing || solved || answer;
    $("solution").hidden = reviewing || solved;
    $("solution").disabled = locked && !answer;
    text("solution",answer ? "继续解题" : "看解法");
    if (answer) {
      $("undo").hidden = true;
      $("tips").hidden = true;
      $("turn").className = pos.turn;
      text("turn","解法 · " + cursor + " / " + line.length);
      text("route","参考解法");
      text("myCount","");
      text("taskTitle",cursor ? $("moves").querySelector(".active").textContent : "起始局面");
      const j = matching(line.slice(0,cursor))[0];
      const note = paths[j]?.[cursor-1]?.note;
      text("taskNote",note?.why || (cursor < line.length ? "点棋谱或按 → 查看下一着。" : "参考解法结束。点「继续解题」回到刚才的局面。"));
    }
    if (reviewing) {
      $("nextPuzzle").hidden = $("tips").hidden = true;
      $("task").dataset.tone = "";
      $("turn").className = pos.turn;
      text("turn","回看 · " + cursor + " / " + line.length);
      text("taskTitle","回看棋局");
      text("taskNote","解题进度已保留。按 ↓ 或点棋盘下方最右侧的按钮返回。");
    }
    if (locked) lockBoard();
  }
  function finishPuzzle() {
    phase = "solved";
    saved.solved[puzzleKey()] = true;
    save();
    const result = pos.isCheckmate() ? "将死！" : pos.isEnd() ? "和棋。" :
      puzzle.goal === "win" ? "你保持了胜势。" : puzzle.goal === "draw" ? "你守住了和棋。" : "这段练习已完成。";
    prompt(result + "可以看讲解复盘，或继续下一题。","right");
    renderPuzzle();
  }
  function tryMove(u) {
    if (phase !== "ready" || cursor !== line.length) return show(cursor);
    const decision = puzzle.nodes[node];
    const response = decision.moves[u];
    const san = sayMove(u);
    hintLevel = 0;
    board.setAutoShapes([]);
    lockBoard();
    if (response === undefined) {
      phase = "retry";
      // Leave the attempted move visible briefly. The committed position never changes.
      const attempted = pos.clone();
      attempted.play(parseUci(u));
      board.set({fen:makeFen(attempted.toSetup()),lastMove:[u.slice(0,2),u.slice(2,4)],check:false});
      verdict(u,false);
      let why = decision.partial || puzzle.goal === "line" ? "不符合本题预设解法" :
        puzzle.goal === "win" ? "这步会丢掉胜势" : "这步守不住和棋";
      const wrong = matching([...line,u]).map(j => paths[j][cursor].note).find(n => n.error);
      const alternative = matching(line).map(j => paths[j][cursor]?.note).find(n => n?.alt === "对比" && n.test?.[0] === u);
      if (wrong) why = wrong.why.replace(/。$/, "");
      else if (alternative?.test[1]) {
        const reply = makeSan(attempted,parseUci(alternative.test[1]));
        why += "。对方可走 " + reply + "，最佳应对下为" + alternative.result;
      }
      prompt(san + "　" + why + "。再试一次。","wrong");
      renderPuzzle();
      schedule(() => {
        clearVerdict();
        phase = "ready";
        show(cursor);
      },760);
      return;
    }
    turns.push({node,step:cursor,position:makeFen(pos.toSetup(),{epd:true})});
    const accepted = Object.keys(decision.moves)[0] === u ? "走对了" : "这步也可以";
    phase = "waiting";
    prompt(san + "　" + accepted + "，对方正在应手…","right");
    loadLine([...line,u],cursor+1);
    verdict(u,true);
    if (!response) return finishPuzzle();
    schedule(() => {
      const [reply,nextNode] = response;
      const replySan = sayMove(reply);
      node = nextNode;
      phase = "ready";
      prompt(accepted + "！对方走了 " + replySan + "，轮到你了。","right");
      loadLine([...line,reply],cursor+1);
      if (puzzle.goal === "win" && !pos.isEnd()) {
        const key = makeFen(pos.toSetup(),{epd:true});
        const previous = turns.find(turn => turn.position === key);
        if (previous) {
          node = previous.node;
          prompt("对方走了 " + replySan + "，局面重复了。你仍有胜势，换个走法推进吧。","hint");
          return renderPuzzle();
        }
      }
      if (node < 0 || pos.isEnd()) finishPuzzle();
    },580);
  }
  $("undo").onclick = () => {
    const last = turns.pop();
    if (!last) return;
    cancelPuzzle();
    node = last.node;
    phase = "ready";
    prompt("已回到你上一步之前，可以换一种走法。");
    loadLine(line.slice(0,last.step),last.step);
  };
  $("clue").onclick = () => {
    if (!practicing || phase !== "ready") return;
    const u = Object.keys(puzzle.nodes[node].moves)[0];
    const orig = u.slice(0,2), dest = u.slice(2,4);
    hintLevel++;
    board.setAutoShapes([hintLevel === 1 ? {orig,brush:"blue"} : {orig,dest,brush:"green"}]);
    prompt(hintLevel === 1 ? "想想 " + orig + " 上的棋子该往哪里走。" :
      "可以试试 " + sayMove(u) + "，从 " + orig + " 到 " + dest + "。","hint");
    renderPuzzle();
  };
  // Solve from the current decision, even when the book illustrates a mistake.
  // Previewing this continuation never counts as completing the exercise.
  $("solution").onclick = () => {
    if (phase === "answer") {
      phase = "ready";
      prompt("回到刚才的局面，轮到你了。");
      loadLine(line.slice(0,answerFrom),answerFrom);
    } else {
      if (phase !== "ready" || cursor !== line.length) return;
      answerFrom = cursor;
      const path = line.slice();
      let i = node;
      while (i >= 0) {
        const [move,reply] = Object.entries(puzzle.nodes[i].moves)[0];
        path.push(move);
        if (!reply) break;
        path.push(reply[0]);
        i = reply[1];
      }
      phase = "answer";
      hintLevel = 0;
      prompt("");
      loadLine(path,answerFrom+1);
    }
    focusBoard();
  };
  $("again").onclick = () => { startPuzzle(); focusBoard(); };
  $("resume").onclick = () => { go(line.length); focusBoard(); };
  $("nextPuzzle").onclick = () => $("forward").click();
  function pausePuzzle() {
    if (!practicing) return;
    settle();
    session = {line, cursor, phase, feedback:hintLevel ? "" : feedback, tone:hintLevel ? "" : tone};
    cancelPuzzle();
    practicing = false;
  }
  $("explore").onclick = () => {
    if (free) return;
    pausePuzzle();
    revealed = false;
    free = true;
    preview = null;
    branch = 0;
    feedback = "";
    $("compare").open = false;
    loadLine(line.slice(0,cursor),cursor);
    focusBoard();
  };
  function choosePath(j, step = 0) {
    pausePuzzle();
    preview = null;
    revealed = true;
    free = false;
    feedback = "";
    branch = j;
    $("compare").open = false;
    loadLine(paths[j].map(m => m.u), step);
  }
  $("switch").onclick = () => {
    fig.fen = fig.fen.replace(/ [wb] /, turn => turn === " w " ? " b " : " w ");
    preparePaths();
    startPuzzle(true);
  };
  $("reveal").onclick = () => {
    if (revealed || !paths.length) return;
    pausePuzzle();
    const matches = matching(line.slice(0,cursor));
    const j = matches[0] ?? 0;
    choosePath(j, matches.length ? cursor : 0);
    focusBoard();
  };
  $("read").onclick = () => $("reveal").click();
  $("practice").onclick = () => {
    if (practicing) return;
    if (!session) startPuzzle();
    else {
      practicing = true;
      revealed = free = false;
      branch = 0;
      preview = null;
      ({phase,feedback,tone} = session);
      loadLine(session.line,session.cursor);
    }
    focusBoard();
  };
  $("return").onclick = () => {
    if (preview) choosePath(branch,preview.origin);
    else choosePath(branch ? parent(branch) : 0, branch ? fork(branch) : 0);
    focusBoard();
  };
  $("advance").onclick = () => { go(cursor === line.length ? 0 : cursor + 1); focusBoard(); };
  $("back").onclick = () => index ? selectFigure(index-1) : openBook(id-1,books[id-2].figs.length-1);
  $("forward").onclick = () => {
    if (index+1 < item.figs.length) selectFigure(index+1);
    else if (id < books.length) openBook(id+1);
    else $("open").click();
  };
  function matching(prefix) {
    return paths.flatMap((path,j) => prefix.every((u,i) => path[i]?.u === u) ? [j] : []);
  }
  let addressFrame;
  function updateAddress() {
    const params = new URLSearchParams({n:id,fig:index+1});
    if (fig.fen !== item.figs[index].fen) params.set("swap","1");
    if (revealed && !preview) {
      if (branch) params.set("line",branch+1);
      params.set("step",cursor);
    }
    const local = location.protocol === "file:";
    const next = (local ? "#" : "?") + params;
    if ((local ? location.hash : location.search) !== next) history.replaceState(null,"",next);
  }
  function explain() {
    cancelAnimationFrame(addressFrame);
    addressFrame = requestAnimationFrame(updateAddress);
    $("study").classList.toggle("reading",revealed);
    for (const [mode,active] of [["practice",practicing],["reveal",revealed],["explore",free]]) pressed(mode,active);
    $("solveBar").hidden = !practicing;
    $("task").hidden = revealed;
    $("tips").hidden = true;
    $("question").hidden = !practicing || phase === "answer";
    $("topic").parentElement.hidden = !revealed;
    $("explanation").hidden = !revealed;
    $("history").hidden = !line.length;
    $("compare").hidden = !revealed || paths.length < 2;
    $("notation").hidden = !revealed;
    $("return").hidden = !preview && !branch;
    text("return",preview ? "返回原着" : "回到分歧前");
    text("route",practicing ? "解题记录" : free ? "试走记录" : preview ? "对照演示" : branch ? "对比走法" :
      commentary.demo ? "补充演示" : mistake(paths[0][0].mark) ? "反例演示" : "书中演示");
    text("step",cursor + " / " + line.length + " 着");
    $("latest").title = revealed || phase === "answer" ? "本线最后一着（↓）" : "最新局面（↓）";
    Array.from($("branches").children).forEach((el,i) => el.classList.toggle("active",i+1===branch));
    if (practicing) return renderPuzzle();
    if (free) {
      $("task").dataset.tone = "";
      text("taskTitle","自由试走");
      text("myCount","");
      text("taskNote",feedback || "双方都由你走，可从任意一步改走。切回解题可继续原来的练习。");
      return;
    }
    const path = preview?.path || paths[branch];
    text("advance",cursor === line.length ? "回到起点" : "下一着　" + path[cursor].label + "  ›");
    explainStep(path[cursor-1]);
  }

  function explainStep(current) {
    const note = current?.note;
    const switched = fig.fen !== item.figs[index].fen;
    const intro = commentary.demo ? "补充演示" : mistake(paths[branch][0].mark) ? "反例演示" : "解题思路";
    const overview = commentary.start || (!switched && lesson.reason) || $("lead").textContent;
    const mover = pos.turn === "white" ? "黑方" : "白方";
    text("reasonTitle",current ? mover + "　" + current.label : intro);
    text("guide",note?.why || overview);
    text("assessment",[note?.label,note?.score].filter(Boolean).join(" · "));
    $("assessment").title = note?.score ? "残局库判定，按双方最佳应对计算" : "";
    $("explanation").classList.toggle("error",!!note?.error);
    $("hint").hidden = !fig.hint || !!current || switched || fig.hint === overview;
    const proof = $("evidence");
    proof.replaceChildren();
    if (note?.test && !preview) {
      const continuation = note.alt === "续着";
      const offset = continuation ? cursor : cursor-1;
      const prefix = line.slice(0,offset);
      const start = position(fig.fen);
      for (const u of prefix) start.play(parseUci(u));
      const sample = note.test.map((u,i) => {
        const m = parseUci(u);
        const label = start.fullmoves + (start.turn === "white" ? "." : "...") + makeSan(start,m);
        const match = matching([...prefix,...note.test.slice(0,i+1)])[0];
        const known = paths[match]?.[offset+i]?.note;
        const captured = start.board.get(m.to);
        const piece = {pawn:"兵",bishop:"象",knight:"马",rook:"车",queen:"后"};
        const side = start.turn === "white" ? "白方" : "黑方";
        start.play(m);
        const reply = note.test[i+1];
        const details = [];
        if (captured) details.push(side + "吃掉了 " + u.slice(2,4) + " 上的" + piece[captured.role] + "。");
        if (start.isCheckmate()) details.push(side + "将死对方。");
        else if (start.isStalemate()) details.push("对方未被将军，却没有合法着法，形成逼和。");
        else if (reply) details.push("对方可以应 " + makeSan(start,parseUci(reply)) + "。");
        if (!details.length || !start.isEnd()) details.push("双方最佳应对下，结果是" + note.result + "。");
        return {u,label,note:known || {why:details.join(""),focus:[u.slice(2,4)]}};
      });
      const title = continuation ? "接下来" : note.error ? "更好的选择" : "换一种走法";
      const result = note.score && note.score !== note.result ? note.score + " → " + note.result : note.result;
      const heading = document.createElement("div");
      heading.className = "row";
      heading.append(Object.assign(document.createElement("strong"),{textContent:title}),
        Object.assign(document.createElement("small"),{textContent:result}));
      proof.append(heading);
      const choice = previewStep => {
        const path = [...paths[branch].slice(0,offset),...sample];
        preview = {path,origin:cursor};
        loadLine(path.map(m => m.u), offset + previewStep + 1);
        focusBoard();
      };
      sample.forEach((m,i) => button(proof,m.label,() => choice(i)));
      let reason = sample.find(m=>m.note.error)?.note.why;
      if (!reason && id === 1 && index === 0 && offset === 0 && note.test[0] === "a2a3") {
        reason = "只推一格，白兵还要走五步。黑王到 f7 后已经进入兵的正方形，来得及追上。";
        sample[0].note.why = reason;
      }
      if (reason && reason !== note.why) proof.append(Object.assign(document.createElement("p"),{textContent:reason}));
    }
    proof.hidden = !proof.textContent;
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    text("play", "▶");
    $("play").setAttribute("aria-label", "播放当前路线");
  }
  function loadLine(path, step) {
    stop();
    line = path;
    board.setShapes([]);
    show(step);
  }
  function show(step) {
    cursor = step;
    const tmp = position(fig.fen);
    $("moves").replaceChildren();
    button($("moves"), "起点", () => { go(0); focusBoard(); }, step === 0 ? "active" : "");
    pos = position(fig.fen);
    line.forEach((u, i) => {
      const m = parseUci(u);
      const prefix = tmp.turn === "white" ? tmp.fullmoves + "." : i === 0 ? tmp.fullmoves + "..." : "";
      const mark = revealed ? (preview?.path || paths[branch])[i].mark || "" : "";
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
    $("reset").disabled = $("prev").disabled = step === 0;
    $("latest").disabled = $("next").disabled = step === line.length;
    $("play").disabled = !line.length;
    $("switch").disabled = step !== 0;
    explain();
    const active = $("moves").querySelector(".active");
    if (active && !$("history").hidden) {
      const rect = active.getBoundingClientRect();
      const box = $("moves").getBoundingClientRect();
      if (rect.bottom > box.bottom || rect.top < box.top) $("moves").scrollTop += rect.top - box.top - 4;
    }
    const shapes = revealed && !step && lesson.squares ?
      lesson.squares.split(" ").map(orig => ({orig,brush:"green"})) : [];
    if (revealed && id === 1 && index <= 1) {
      for (let r=4; r<=7; r++) {
        if (pos.board.get((r-1)*8)?.role !== "pawn") continue;
        const file = "abcdefgh"[8-r];
        const corners = ["a"+r,"a8",file+"8",file+r];
        corners.forEach((orig,k) => shapes.push({orig,dest:corners[(k+1)%4],brush:"green"}));
      }
    }
    if (revealed && step && id !== 1) {
      const note = (preview?.path || paths[branch])[step-1].note;
      if (note.focus?.length) {
        shapes.length = 0;
        for (const orig of note.focus) shapes.push({orig,brush:note.error ? "red" : "green"});
      }
    }
    board.setAutoShapes(shapes);
  }
  function go(n) {
    stop();
    settle();
    clearVerdict();
    if (hintLevel || !practicing) feedback = tone = "";
    hintLevel = 0;
    show(Math.min(line.length,Math.max(0,n)));
  }
  function play(u) {
    if (!pos.isLegal(parseUci(u))) return show(cursor);
    const prefix = [...line.slice(0,cursor),u];
    const matches = matching(prefix);
    if (practicing) return tryMove(u);
    if (free) return loadLine(prefix,cursor+1);
    if (line[cursor] === u) return go(cursor+1);
    if (matches.length) return choosePath(matches[0],cursor+1);
    feedback = "已转入自由试走。点「逐步讲解」可回到书中路线。";
    revealed = false;
    preview = null;
    branch = 0;
    free = true;
    loadLine(prefix,cursor+1);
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
  window.setupBookBoard($("board"), board, direction => go(cursor + direction),
    () => !!document.querySelector("dialog[open]"));
  $("prev").onclick = () => { go(cursor - 1); focusBoard(); };
  $("next").onclick = () => { go(cursor + 1); focusBoard(); };
  $("reset").onclick = () => { go(0); focusBoard(); };
  $("latest").onclick = () => { go(Infinity); focusBoard(); };
  $("flip").onclick = () => {
    orientation = orientation === "white" ? "black" : "white";
    board.set({orientation});
    placeVerdict();
  };
  $("play").onclick = () => {
    focusBoard();
    if (timer) return stop();
    go(cursor === line.length ? 0 : cursor);
    text("play", "Ⅱ");
    $("play").setAttribute("aria-label", "暂停回放");
    timer = setInterval(() => {
      show(cursor + 1);
      if (cursor === line.length) stop();
    }, practicing || free ? 950 : 4800);
  };
  $("copy").onclick = async () => {
    const fen = makeFen(pos.toSetup());
    try { await navigator.clipboard.writeText(fen); text("copy", "已复制"); setTimeout(() => text("copy", "复制 FEN"), 1400); }
    catch { window.prompt("复制当前局面 FEN", fen); }
  };
  function contents() {
    const f = $("filter").value;
    const done = Object.keys(saved.done).length;
    document.querySelector("progress").value = done;
    text("progress", "已读 " + done + " / 100　·　收藏 " + Object.keys(saved.star).length + " 课　·　已解答 " + Object.keys(saved.solved).length + " 题");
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
    openBook(Number($("target").value));
    $("target").value = "";
  };
  document.addEventListener("keydown", e => {
    if (e.target.matches("input, select, textarea, [contenteditable]") || document.querySelector("dialog[open]") || e.metaKey || e.altKey || e.ctrlKey) return;
    const actions = {ArrowLeft:"prev", ArrowRight:"next", ArrowUp:"reset", ArrowDown:"latest", Home:"reset", End:"latest", f:"flip"};
    if (!Object.hasOwn(actions,e.key)) return;
    e.preventDefault();
    $(actions[e.key]).click();
  });
  const query = new URLSearchParams(location.protocol === "file:" ? location.hash.slice(1) : location.search);
  openBook(Number(query.get("n") || saved.last), query.has("n") ? Number(query.get("fig") || 1)-1 : saved.example);
  if (query.get("swap") === "1" && fig.switch) $("switch").onclick();
  if (query.has("step")) {
    const j = Number(query.get("line") || 1) - 1;
    const step = Number(query.get("step"));
    if (Number.isInteger(j) && paths[j] && Number.isInteger(step) && step >= 0 && step <= paths[j].length)
      choosePath(j,step);
  }
})();
