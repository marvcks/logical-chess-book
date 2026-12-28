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
    lesson = ENDGAME_STUDY[id-1][i];
    text("lead",ENDGAME_COMMENTARY.ideas[id-1]);
    save();
    document.title = lesson.topic + " · " + item.title + "｜必须掌握的 100 个残局";
    $("switch").hidden = !fig.switch;
    text("count", "示例 " + (i+1) + " / " + item.figs.length);
    $("list").hidden = item.figs.length < 2;
    $("topics").replaceChildren();
    toggleList(false);
    ENDGAME_STUDY[id-1].forEach((entry, k) => {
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
    $("forward").title = ENDGAME_STUDY[id-1][i+1]?.topic || books[id]?.title || "返回目录";
    board.set({animation:{enabled:false}});
    preparePaths();
    startPuzzle(true);
    board.set({animation:{enabled:true,duration:180}});
    window.scrollTo({top:0,behavior:"instant"});
  }
  function preparePaths() {
    const swapped = fig.fen !== item.figs[index].fen;
    commentary = ENDGAME_COMMENTARY.figures[id + "." + (index+1) + (swapped ? "s" : "")];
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
    preparePaths();
    startPuzzle(true);
  };
  $("reveal").onclick = () => {
    if (revealed) return;
    const matches = matching(line.slice(0,cursor));
    const j = matches[0] ?? 0;
    choosePath(j, matches.length ? cursor : 0);
    focusBoard();
  };
  $("read").onclick = () => $("reveal").click();
  $("practice").onclick = () => { startPuzzle(); focusBoard(); };
  $("return").onclick = () => {
    choosePath(branch ? parent(branch) : 0, branch ? fork(branch) : 0);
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
    if (revealed && !free) {
      if (branch) params.set("line",branch+1);
      params.set("step",cursor);
    }
    const local = location.protocol === "file:";
    const next = (local ? "#" : "?") + params;
    if ((local ? location.hash : location.search) !== next) history.replaceState(null,"",next);
  }
  function setReadingLayout(reading) {
    const study = $("study");
    if (study.classList.contains("reading") === reading) return;
    study.classList.toggle("reading", reading);
    // Keep tab order in sync with the visible order in each mode.
    if (reading) {
      $("lead").before($("prompt"));
      $("compare").after($("modes"));
    } else {
      study.prepend($("prompt"));
      $("task").after($("modes"));
    }
  }
  function explain() {
    cancelAnimationFrame(addressFrame);
    addressFrame = requestAnimationFrame(updateAddress);
    $("controls").hidden = practicing;
    $("solveBar").hidden = $("task").hidden = !practicing;
    $("nextPuzzle").hidden = true;
    $("coach").dataset.tone = "";
    $("explore").hidden = free;
    if (!practicing) text("question",fig.fen === item.figs[index].fen ? lesson.question : "换一方先走，会改变局面的胜负吗？");
    const main = paths[0]?.[0];
    const current = revealed && !free && paths[branch]?.[cursor-1];
    if (revealed) explainStep(current);
    $("reveal").hidden = revealed;
    text("practice", "开始解题");
    $("explanation").hidden = !revealed;
    setReadingLayout(revealed);
    $("history").hidden = !line.length || (!revealed && !practicing && !free);
    $("compare").hidden = !revealed || paths.length < 2;
    $("playback").hidden = practicing || !revealed;
    $("notation").hidden = practicing;
    $("return").hidden = !free && !branch;
    text("return",branch && !free ? "回到分歧前" : "回到演示");
    text("advance",cursor === line.length ? "回到起点" : "下一步　›");
    text("route",practicing ? "我的走法" : free ? "自由试走" : branch ? "对比走法" : commentary.demo ? "补充演示" : mistake(main?.mark) ? "反例演示" : "书中演示");
    text("step",practicing ? "已走 " + cursor + " 步" : cursor + " / " + line.length + " 步");
    Array.from($("branches").children).forEach((el,i) => el.classList.toggle("active",i+1===branch));
    const coach = $("coach");
    coach.replaceChildren();
    if (practicing) return renderPuzzle();
    if (feedback) coach.append(feedback);
    else if (free) coach.append("自由试走中，双方手动。返回演示后可继续逐步读解。");
    else if (!current) coach.append("点选棋谱或用左右箭头，逐步查看每着的用意。");
    else {
      const key = document.createElement("b");
      key.textContent = "原书要点";
      coach.append(key,ENDGAME_COMMENTARY.ideas[id-1]);
    }
  }
  function explainStep(current) {
    const note = current?.note;
    const switched = fig.fen !== item.figs[index].fen;
    const first = paths[0][0];
    const overview = switched ? "换先后，" + (fig.fen.includes(" w ") ? "白" : "黑") +
      "方先走。比较改变行棋顺序以后，双方还能否实现原来的计划。" :
      commentary.start || lesson.reason || item.guide;
    const intro = (commentary.demo ? "补充演示" : mistake(first.mark) ? "原书反例" : "原书要点");
    text("reasonTitle",free ? "自由试走" : current ? current.label + "　这步的用意" : intro);
    text("guide",free ? "这里可以自行推演。返回演示后，讲解会继续跟随棋谱。" :
      note ? note.why : ENDGAME_COMMENTARY.ideas[id-1]);
    const assessment = $("assessment");
    assessment.textContent = note?.error ? note.label : [note?.label,note?.score].filter(Boolean).join(" · ");
    assessment.title = note?.score ? "残局库判定，按双方最佳应对计算" : "";
    $("explanation").classList.toggle("error",!!note?.error);
    $("hint").hidden = !fig.hint || !!current || free || switched;
    const proof = $("evidence");
    proof.replaceChildren();
    if (note?.test) {
      const continuation = note.alt === "续着";
      const start = continuation ? pos.clone() : position(fig.fen);
      if (!continuation) for (const u of line.slice(0,cursor-1)) start.play(parseUci(u));
      const sample = note.test.map((u,i) => {
        const m = parseUci(u);
        const num = start.turn === "white" ? start.fullmoves + "." : i ? "" : start.fullmoves + "...";
        const label = num + makeSan(start,m);
        start.play(m);
        return label;
      });
      const title = continuation ? "残局库续例" : note.error ? "可以改走" : "若改走";
      proof.append(title + " ",Object.assign(document.createElement("b"),{textContent:sample.join(" ")}),
        "，残局库判定" + note.result + "。");
      if (!continuation) {
        const route = matching([...line.slice(0,cursor-1),...note.test])[0];
        if (route !== undefined) button(proof,"看这条变化",() => {
          choosePath(route,cursor);
          focusBoard();
        });
      }
    } else if (!current && !free) {
      proof.append(overview);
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
    const shapes = revealed && !free && !step && lesson.squares ?
      lesson.squares.split(" ").map(orig => ({orig,brush:"green"})) : [];
    if (revealed && !free && id === 1 && index <= 1) {
      for (let r=4; r<=7; r++) {
        if (pos.board.get((r-1)*8)?.role !== "pawn") continue;
        const file = "abcdefgh"[8-r];
        const corners = ["a"+r,"a8",file+"8",file+r];
        corners.forEach((orig,k) => shapes.push({orig,dest:corners[(k+1)%4],brush:"green"}));
      }
    }
    if (revealed && !free && step && id !== 1) {
      const note = paths[branch][step-1].note;
      if (note.focus?.length) {
        shapes.length = 0;
        for (const orig of note.focus) shapes.push({orig,brush:note.error ? "red" : "green"});
      }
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
    feedback = "已转入自由试走。点「回到演示」可重新跟读。";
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
    () => practicing || !!document.querySelector("dialog[open]"));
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
    }, 5400);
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
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      go(cursor + (e.key === "ArrowRight" ? 1 : -1));
      focusBoard();
    }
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
