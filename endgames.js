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

  let id, item, fig, pos, orientation = "white", line, cursor, timer;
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

  let index, lesson, paths, branch, revealed, practicing, free, feedback;
  const pieceNames = {p:"兵", n:"马", b:"象", r:"车", q:"后", k:"王"};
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
    text("list", open ? "收起示例 ︿" : "本课全部示例 ﹀");
  }
  $("list").onclick = () => { stop(); toggleList($("topics").hidden); };
  function selectFigure(i) {
    index = saved.example = i;
    fig = {...item.figs[i]};
    lesson = ENDGAME_STUDY[id-1][i];
    text("leadLabel", id === 3 || !i ? "本课要点" : "回顾首图 · " + ENDGAME_STUDY[id-1][0].topic);
    text("lead", id === 3 ? "关键格是王占住后能确保兵升变的格子。普通兵还在第二到第四横线时，先向前数两排，找同列和相邻列的三个格子。兵走上第五横线时，要看紧邻它前方的三个格子。边兵另有规律，见第 4 课。" : item.lead);
    save();
    history.replaceState(null, "", (location.protocol === "file:" ? "#" : "?") + "n=" + id + "&fig=" + (i+1));
    document.title = lesson.topic + " · " + item.title + "｜必须掌握的 100 个残局";
    $("switch").hidden = !fig.switch;
    text("count", "示例 " + (i+1) + " / " + item.figs.length);
    $("list").hidden = item.figs.length < 2;
    $("topics").replaceChildren();
    $("track").replaceChildren();
    toggleList(false);
    ENDGAME_STUDY[id-1].forEach((entry, k) => {
      const style = k === i ? "active" : k < i ? "before" : "";
      const choose = () => selectFigure(k);
      const bar = button($("track"), "", choose, style);
      bar.title = "示例 " + (k+1) + " · " + entry.topic;
      bar.setAttribute("aria-label",bar.title);
      const row = button($("topics"),entry.topic,choose,style);
      row.prepend(Object.assign(document.createElement("span"),{textContent:String(k+1).padStart(2,"0")}));
      row.append(Object.assign(document.createElement("small"),{textContent:diagramName(item.figs[k])}));
      if (i === k) for (const el of [row,bar]) el.setAttribute("aria-current","step");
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
    $("forward").title = ENDGAME_STUDY[id-1][i+1]?.topic || books[id]?.title || "返回目录";
    board.set({animation:{enabled:false}});
    preparePaths();
    startPuzzle(true);
    board.set({animation:{enabled:true,duration:180}});
    window.scrollTo({top:0,behavior:"instant"});
  }
  function preparePaths() {
    paths = fig.lines.map((s,j) => {
      const moves = s.split(" ");
      const p = position(fig.fen);
      return moves.map((u,k) => {
        const m = parseUci(u);
        const san = makeSan(p,m);
        const mark = fig.marks?.[j]?.[k+1] || "";
        const prefix = p.fullmoves + (p.turn === "white" ? "." : "...");
        const side = p.turn === "white" ? "白" : "黑";
        const name = pieceNames[san[0].match(/[KQRBN]/) ? san[0].toLowerCase() : "p"];
        const verb = san.includes("x") ? "吃到" : "走到";
        const suffix = u[4] ? "，升变为" + pieceNames[u[4]] : "";
        const action = side + name + "从 " + u.slice(0,2) + " " + verb + " " + u.slice(2,4) + suffix;
        p.play(m);
        return {u, san, mark, action, label:prefix + san + mark};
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
      const badge = tag(move.mark);
      row.append(Object.assign(document.createElement("b"),{textContent:move.label}));
      const follow = path.slice(k+1,k+4).map(m=>m.san).join(" ");
      row.append(Object.assign(document.createElement("span"),{textContent:
        (badge ? badge + " · " : "") + (lesson.alternates?.[j] || move.action + (follow ? "　" + follow : ""))}));
    });
  }
  function fork(j) {
    return j ? paths[j].findIndex((m,k) => m.u !== paths[0][k]?.u) : 0;
  }
  function focusBoard() {
    const box = $("board").getBoundingClientRect();
    if (box.top < 0 || box.bottom > innerHeight) document.querySelector(".desk").scrollIntoView({block:"start",behavior:"instant"});
  }
  // A node holds all accepted moves for one decision by the reader.
  // Each value is [fixed reply, next node], or null for the last move.
  let puzzle, node, phase, tone, pending, markerTimer, markedSquare, hintLevel;
  let turns = [];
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
    const swapped = Number(fig.fen !== item.figs[index].fen);
    puzzle = ENDGAME_PUZZLES[[id,index+1,swapped].join("-")];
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
    if (puzzle.start) pending = setTimeout(() => {
      const san = sayMove(puzzle.start);
      phase = "ready";
      prompt("对方走了 " + san + "，轮到你了。");
      loadLine([puzzle.start],1);
    },550);
  }
  function renderPuzzle() {
    const solved = phase === "solved";
    const locked = phase !== "ready";
    const player = "你执" + sideName();
    const objectiveText = player + " · " + objective();
    const defaultText = "直接走棋。对方会自动应手，走错会自动退回。";
    const question = fig.fen === item.figs[index].fen ? puzzle.question || lesson.question :
      "已换先。现在" + player + "，怎样才能" + objective() + "？";
    const note = feedback || defaultText;
    $("coach").dataset.tone = $("task").dataset.tone = tone;
    text("objective", solved ? "✓ 本题完成" : objectiveText);
    text("question",question);
    text("coach", feedback || question);
    text("taskTitle",solved ? "✓ 解题成功" : objectiveText);
    text("taskNote",note);
    text("myCount","已走 " + turns.length + " 步");
    text("practice","重新解题");
    text("route","解题记录");
    text("step",solved ? "已完成" : player);
    text("turn",solved ? "本题完成" : phase === "waiting" ? "对方走棋…" :
      player + (pos.isCheck() ? " · 被将军" : " · 轮到你"));
    $("turn").className = puzzle.side === "w" ? "white" : "black";
    $("undo").disabled = !turns.length || (locked && !solved);
    $("switch").disabled = turns.length > 0 || (locked && !solved);
    $("clue").disabled = locked;
    text("clue",hintLevel ? "看走法" : "提示");
    $("nextPuzzle").hidden = !solved || (id === books.length && index === item.figs.length-1);
    if (locked) lockBoard();
  }
  function finishPuzzle() {
    phase = "solved";
    const result = pos.isCheckmate() ? "将死！" : pos.isEnd() ? "和棋。" :
      puzzle.goal === "win" ? "你保持了胜势。" : puzzle.goal === "draw" ? "你守住了和棋。" : "这段练习已完成。";
    prompt(result + "可以看讲解复盘，或继续下一题。","right");
    renderPuzzle();
  }
  function tryMove(u) {
    if (phase !== "ready") return;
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
      if (id === 3 && index === 0 && node === 0 && u === "f5f6") why = "黑王能走 Ke8 取得对王";
      if (id === 3 && index === 2 && node === 0 && u === "e4e5") why = "黑王能走 Ke7，挡住三个关键格";
      prompt(san + "　" + why + "。再试一次。","wrong");
      renderPuzzle();
      pending = setTimeout(() => {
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
    pending = setTimeout(() => {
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
  $("again").onclick = () => { startPuzzle(); focusBoard(); };
  $("nextPuzzle").onclick = () => $("forward").click();
  $("explore").onclick = () => {
    if (free && !revealed) return startPuzzle();
    cancelPuzzle();
    practicing = revealed = false;
    free = true;
    branch = 0;
    $("compare").open = false;
    loadLine([],0);
    focusBoard();
  };
  function choosePath(j, step = 0) {
    cancelPuzzle();
    revealed = true;
    practicing = free = false;
    feedback = "";
    branch = j;
    $("compare").open = false;
    loadLine(fig.lines[j]?.split(" ") || [], step);
  }
  $("switch").onclick = () => {
    fig.fen = fig.fen.replace(/ [wb] /, turn => turn === " w " ? " b " : " w ");
    const source = item.figs[index];
    fig.lines = fig.fen === source.fen ? source.lines : [];
    preparePaths();
    startPuzzle(true);
  };
  $("reveal").onclick = () => {
    if (revealed) return startPuzzle();
    const matches = matching(line.slice(0,cursor));
    const j = matches[0] ?? 0;
    choosePath(j, matches.length ? cursor : 0);
    if (innerWidth < 701) $("explanation").scrollIntoView({block:"nearest",behavior:"instant"});
  };
  $("read").onclick = () => {
    if (!revealed) $("reveal").click();
    $("study").scrollIntoView({block:"start", behavior:"instant"});
  };
  $("practice").onclick = () => { startPuzzle(); focusBoard(); };
  $("return").onclick = () => {
    choosePath(0, branch ? Math.max(0,fork(branch)) : 0);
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
  function explain() {
    $("controls").hidden = practicing;
    $("solveBar").hidden = $("task").hidden = !practicing;
    $("nextPuzzle").hidden = true;
    $("coach").dataset.tone = "";
    text("explore",free && !revealed ? "返回解题" : "自由试走 · 双方手动");
    if (!practicing) text("question",lesson.question);
    const main = paths[0]?.[0];
    const diff = branch ? fork(branch) : 0;
    const alternate = paths[branch]?.[diff];
    const inBranch = branch && cursor > diff;
    let heading = !main ? "读图提示" : mistake(main.mark) ? "书中反例 · " + main.label : "思路";
    let body = lesson.reason || item.guide;
    if (!main && item.figs[index].lines.length) {
      body = "本图书中演示由黑方先走。现在换成白方先走，试试先将军，再把王护送到兵前。点「换先」可回到书中演示。";
    }
    if (inBranch) {
      heading = "对比 " + (paths[0][diff]?.label || "原路线") + " 与 " + alternate.label;
      body = lesson.alternates?.[branch] || (alternate.action + "。" +
        (tag(alternate.mark) ? "书中将这一步标为「" + tag(alternate.mark) + "」。" : "") +
        (paths[branch][diff+1] ? "接下来是 " + paths[branch][diff+1].label + "。可以回到分歧前，对比两种走法。" : "回到分歧前，试试另一种走法。"));
    }
    text("reasonTitle",heading);
    text("guide",body);
    $("reveal").setAttribute("aria-expanded",revealed);
    text("reveal",revealed ? "收起讲解" : "看讲解");
    text("practice", "开始解题");
    $("explanation").hidden = !revealed;
    $("history").hidden = !line.length || (!revealed && !practicing && !free);
    $("compare").hidden = !revealed || paths.length < 2;
    $("playback").hidden = practicing || !revealed;
    $("notation").hidden = practicing;
    $("return").hidden = !free && !branch;
    text("return",branch && !free ? "回到分歧前" : "回到书中演示");
    text("advance",cursor === line.length ? "回到起点" : "下一步　›");
    text("route",practicing ? "我的走法" : free ? "自由试走" : branch ? "对比走法" : mistake(main?.mark) ? "反例演示" : "书中演示");
    text("step",practicing ? "已走 " + cursor + " 步" : cursor + " / " + line.length + " 步");
    Array.from($("branches").children).forEach((el,i) => el.classList.toggle("active",i+1===branch));
    text("read",revealed ? "读讲解 ↓" : "看讲解 ↓");
    const coach = $("coach");
    coach.replaceChildren();
    if (practicing) return renderPuzzle();
    const current = paths[branch]?.[cursor-1];
    if (feedback) coach.append(feedback);
    else if (free) coach.append(cursor ? "按自己的思路继续走，或退一步重试。" : "在棋盘上试走。想核对时，点「看讲解」。");
    else if (!revealed) coach.append(innerWidth <= 700 ? lesson.question :
      main ? "先在棋盘上试走，或点 ▶ 跟着书中走法一步步看。" : "这张图供你自由试走，点「看讲解」核对思路。");
    else if (!main) coach.append(fig.switch ? "这张图可以切换先手，比较先走与后走的区别。" : "这是对照图。试着在棋盘上验证讲解中的判断。");
    else if (!current) coach.append("点 ▶ 自动播放，或用 › 一步一步看。");
    else {
      const comment = (!inBranch && lesson.notes?.[cursor-1]) ||
        (inBranch && lesson.branchNotes?.[cursor-1]) ||
        (current.action + (current.san.endsWith("#") ? "，将死" : current.san.endsWith("+") ? "，将军" : "") + "。" +
          (tag(current.mark) ? "书中标为「" + tag(current.mark) + "」。" : ""));
      coach.append(Object.assign(document.createElement("b"),{textContent:current.label}),comment);
    }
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
    if (step && !practicing && !free) revealed = true;
    const tmp = position(fig.fen);
    $("moves").replaceChildren();
    if (!practicing) button($("moves"), "原图", () => { go(0); focusBoard(); }, step === 0 ? "active" : "");
    pos = position(fig.fen);
    line.forEach((u, i) => {
      const m = parseUci(u);
      const prefix = tmp.turn === "white" ? tmp.fullmoves + "." : i === 0 ? tmp.fullmoves + "..." : "";
      const mark = free || practicing ? "" : fig.marks?.[branch]?.[i+1] || "";
      if (practicing) $("moves").append(Object.assign(document.createElement("span"),{className:"record",textContent:prefix + makeSan(tmp,m)}));
      else button($("moves"), prefix + makeSan(tmp, m) + mark, () => { go(i + 1); focusBoard(); }, step === i + 1 ? "active" : "");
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
    $("switch").disabled = step !== 0;
    explain();
    const active = practicing ? $("moves").lastElementChild : $("moves").querySelector(".active");
    if (active && !$("history").hidden) {
      const rect = active.getBoundingClientRect();
      const box = $("moves").getBoundingClientRect();
      if (rect.bottom > box.bottom || rect.top < box.top) $("moves").scrollTop += rect.top - box.top - 4;
    }
    const shapes = revealed && !free && lesson.squares ?
      lesson.squares.split(" ").map(orig => ({orig,brush:"green"})) : [];
    if (revealed && id === 1 && index <= 1 && pos.board.get(24)?.role === "pawn") {
      shapes.push(...["a4a8","a8e8","e8e4","e4a4"].map(u => ({orig:u.slice(0,2),dest:u.slice(2),brush:"green"})));
    }
    board.setAutoShapes(shapes);
  }
  function go(n) { if (practicing) return; stop(); feedback = ""; show(Math.min(line.length, Math.max(0,n))); }
  function play(u) {
    if (!pos.isLegal(parseUci(u))) return show(cursor);
    const prefix = [...line.slice(0,cursor),u];
    const matches = matching(prefix);
    if (practicing) return tryMove(u);
    if (free && !revealed) return loadLine(prefix,cursor+1);
    if (line[cursor] === u) return go(cursor+1);
    if (matches.length) return choosePath(matches[0],cursor+1);
    feedback = "已转入自由试走。点「回到书中演示」可重新跟读。";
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
  $("prev").onclick = () => { go(cursor - 1); focusBoard(); };
  $("next").onclick = () => { go(cursor + 1); focusBoard(); };
  $("reset").onclick = () => revealed ? choosePath(branch) : loadLine([],0);
  $("flip").onclick = () => {
    orientation = orientation === "white" ? "black" : "white";
    board.set({orientation});
    placeVerdict();
  };
  $("play").onclick = () => {
    focusBoard();
    if (timer) return stop();
    feedback = "";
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
  function contents() {
    const f = $("filter").value;
    const done = Object.keys(saved.done).length;
    document.querySelector("progress").value = done;
    text("progress", "已读 " + done + " / 100　·　收藏 " + Object.keys(saved.star).length + " 课");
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
    if (practicing || e.target.matches("input, select") || document.querySelector("dialog[open]") || e.metaKey || e.altKey || e.ctrlKey) return;
    if (e.key === "ArrowRight") go(cursor + 1);
    if (e.key === "ArrowLeft") go(cursor - 1);
  });
  const query = new URLSearchParams(location.protocol === "file:" ? location.hash.slice(1) : location.search);
  openBook(Number(query.get("n") || saved.last), query.has("n") ? Number(query.get("fig") || 1)-1 : saved.example);
})();
