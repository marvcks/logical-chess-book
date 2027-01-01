(() => {
  "use strict";
  const {Chess, Chessground, parseFen, makeFen, parseUci, makeSan, chessgroundDests} = ChessLib;
  const {pages, chapters, figs, lines} = SYSTEM_BOOK;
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
  const key = "my-system.v1";
  const saved = {last:17, star:{}, done:{}};
  try { Object.assign(saved, JSON.parse(localStorage.getItem(key))); } catch {}
  function save() {
    try { localStorage.setItem(key,JSON.stringify(saved)); } catch {}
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
  $("settings").onclick = () => $("preferences").showModal();
  $("closePrefs").onclick = () => $("preferences").close();
  $("preferences").onclick = e => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) e.currentTarget.close();
  };

  const board = Chessground($("board"), {
    fen: "8/8/8/8/8/8/8/8", coordinates: true, coordinatesOnSquares: false, movable: {free: false, events: {after: move}},
    premovable: {enabled: false}, animation: {enabled: true, duration: 180},
    drawable: {enabled: true, visible: true}
  });
  const position = fen => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  let page, fig, index, startFen, line, cursor, pos, trial, showLines = true;
  const engineKey = "my-system.engine";
  try { showLines = localStorage.getItem(engineKey) !== "off"; } catch {}
  pressed("switch",showLines);
  board.state.drawable.brushes.engine = {key:"engine",color:"#008450",opacity:.9,lineWidth:13};
  let orientation = "white", generation = 0;
  const nearest = p => pages.findLast(a => a.p <= p) || pages[0];
  const figure = n => figs[n - 1];
  const initial = makeFen(Chess.default().toSetup());
  function marks() {
    pressed("star", !!saved.star[page.p]);
    text("star", saved.star[page.p] ? "★" : "☆");
    pressed("done", !!saved.done[page.p]);
    text("done", saved.done[page.p] ? "✓ 已读" : "标为已读");
  }
  for (const id of ["star","done"]) $(id).onclick = () => {
    if (saved[id][page.p]) delete saved[id][page.p];
    else saved[id][page.p] = true;
    marks();
    save();
  };
  const bar = $("eval-bar");
  function setBar(description, score = "", percent = null) {
    bar.title = description;
    bar.setAttribute("aria-label", description);
    bar.classList.toggle("pending", percent === null);
    bar.classList.toggle("black-ahead", percent !== null && percent < 50);
    if (percent !== null) $("eval-white").style.height = percent + "%";
    text("eval-score",score);
  }
  function updateBar({scoreCp, mate, mateWinner, depth}) {
    // BrowserStockfish reports centipawns and mate distances from White's perspective.
    const side = scoreCp < 0 ? "黑方" : "白方";
    if (mate === 0) {
      const white = mateWinner === "white";
      return setBar(white ? "白方胜" : "黑方胜","胜",white ? 100 : 0);
    }
    if (mate !== null) {
      return setBar(side + "可在 " + Math.abs(mate) + " 步内将死对手","M" + Math.abs(mate),mate > 0 ? 98 : 2);
    }
    const pct = Math.max(4,Math.min(96,100 / (1 + Math.exp(-.0038 * scoreCp))));
    const value = Math.abs(scoreCp) / 100;
    const label = value < 10 ? value.toFixed(1) : String(Math.round(value));
    const info = scoreCp ? side + "占优 " + value.toFixed(2) : "均势";
    setBar(depth ? "Stockfish 18 · " + info + " · 深度 " + depth : "和棋",label,pct);
  }
  const target = $("evaluation");
  const evaluations = new Map();
  let lastFen, lastShowLines, timeout, currentEval;

  function bookEvaluation(fen) {
    const entry = window.SYSTEM_EVALS?.[fen];
    if (!entry || !pos) return;
    const [uci,score,depth] = entry, move = parseUci(uci);
    if (!move || !pos.isLegal(move)) return;
    const mate = typeof score === "string" ? Number(score.slice(1)) : null;
    const scoreCp = mate === null ? score : Math.sign(mate)*10000;
    return {depth,scoreCp,mate,book:true,
      lines:[{scoreCp,mate,pv:[{uci,san:makeSan(pos,move)}]}]};
  }
  function arrow(uci) {
    board.setAutoShapes(uci ? [{orig:uci.slice(0,2),dest:uci.slice(2,4),brush:"engine"}] : []);
  }
  function display(result) {
    currentEval = result;
    const best = result.lines[0]?.pv[0].uci;
    updateBar(result);
    target.replaceChildren();
    arrow(showLines && best);
    if (!showLines) return;
    target.textContent = best ? (result.book ? "预评估 " : "") + "深度 " + result.depth + " " : "已终局";
    for (const row of result.lines) {
      const {uci,san} = row.pv[0];
      const score = row.mate === null ? (row.scoreCp/100).toFixed(2) : "#" + row.mate;
      const b = button(target,score + " " + san,() => play(uci),uci === best ? "best" : "");
      b.onmousemove = b.onfocus = () => arrow(uci);
      b.onmouseleave = b.onblur = () => arrow(best);
    }
  }
  // The book data can arrive before or after the live worker starts.
  $("book-evals").addEventListener("load", () => {
    const result = bookEvaluation(lastFen);
    if (!result || (currentEval && currentEval.depth >= result.depth)) return;
    const retry = target.querySelector(".retry");
    display(result);
    if (retry) target.append(retry);
  });
  function engine(fen) {
    bar.classList.toggle("flipped", orientation === "black");
    if (fen === lastFen && showLines === lastShowLines) return;
    lastFen = fen;
    lastShowLines = showLines;
    const token = ++generation;
    clearTimeout(timeout);
    BrowserStockfish.stop();
    currentEval = null;
    target.hidden = !showLines || !pos;
    target.replaceChildren();
    arrow(null);
    if (!pos) return setBar("示意图无法评估");

    const cached = evaluations.get(fen) || bookEvaluation(fen);
    if (cached) {
      display(cached);
      if (cached.complete && (!showLines || cached.multi)) return;
    } else {
      setBar("Stockfish 18 正在评估…");
      if (showLines) target.textContent = "正在分析…";
    }
    function unavailable() {
      if (generation !== token || target.querySelector(".retry")) return;
      clearTimeout(timeout);
      if (!currentEval) {
        setBar("实时引擎不可用","—");
        target.replaceChildren();
      }
      const notice = document.createElement("small");
      notice.className = "retry";
      notice.textContent = "实时引擎未连接 ";
      target.append(notice);
      button(notice,"重试",() => {
        BrowserStockfish.reset();
        lastFen = null;
        engine(fen);
      });
    }
    // Leave a slow download running. A late update replaces the retry prompt.
    timeout = setTimeout(unavailable,15000);
    BrowserStockfish.analyze(fen,14,showLines ? 3 : 1,(result,complete) => {
      if (generation !== token) return;
      if (!complete && currentEval && result.depth < currentEval.depth) return;
      clearTimeout(timeout);
      evaluations.set(fen,{...result,complete,multi:showLines});
      display(result);
    }).then(result => {
      if (!result) unavailable();
    },unavailable);
  }
  $("switch").onclick = () => {
    showLines = !showLines;
    pressed("switch",showLines);
    try { localStorage.setItem(engineKey,showLines ? "on" : "off"); } catch {}
    engine(lastFen);
  };
  function show(step) {
    cursor = Math.min(Math.max(step,0),line.length);
    const staticDiagram = fig?.static;
    const tmp = staticDiagram ? null : position(startFen);
    pos = tmp?.clone();
    const moves = $("moves");
    moves.replaceChildren();
    let label = "";
    line.forEach((u,i) => {
      const m = parseUci(u);
      const prefix = tmp.turn === "white" ? tmp.fullmoves + "." : i === 0 ? tmp.fullmoves + "..." : "";
      const name = prefix + makeSan(tmp,m);
      button(moves,name,() => show(i+1),i+1===cursor ? "active":"");
      if (i+1===cursor) label = name;
      tmp.play(m);
      if (i<cursor) pos.play(m);
    });
    const active = moves.querySelector(".active");
    if (active) moves.scrollTop = active.offsetTop - moves.offsetTop - 25;
    $("manual").hidden = !trial;
    $("switch").disabled = !!staticDiagram;
    const terminal = !pos || pos.isEnd();
    text("turn", !pos ? "示意图" : (pos.turn==="white"?"白":"黑") + "方" +
      (pos.isCheckmate() ? "被将死" : terminal ? " · 和棋" : pos.isCheck() ? "被将军" : "走棋") + (label ? " · " + label : ""));
    $("turn").className = pos?.turn || "diagram";
    const last = line[cursor-1], fen = pos ? makeFen(pos.toSetup()) : startFen;
    board.setShapes([]);
    board.set({fen, orientation, turnColor:pos?.turn || "white", check:pos?.isCheck() ? pos.turn : false,
      lastMove:last ? [last.slice(0,2),last.slice(2,4)] : undefined,
      movable:{color:terminal ? undefined : pos.turn, dests:terminal ? new Map() : chessgroundDests(pos)}});
    const mark = $("mark");
    mark.replaceChildren();
    mark.className = fig?.id===1 ? "borderline" : fig?.id===2 ? "center" : "";
    if (fig?.id===451) [1,2,1].forEach((v,i) => {
      const b = document.createElement("b");
      b.textContent = v;
      b.style.gridArea = orientation==="white" ? "4 / "+(3+i) : "5 / "+(6-i);
      mark.append(b);
    });
    $("prior").disabled = fig ? fig.id===1 : page.p<=17;
    $("following").disabled = fig ? fig.id===figs.length : page.p>=315;
    text("caption",trial ? "自由试走" : fig ? "图 " + fig.no + " · " + fig.title : "起始局面");
    for (const b of document.querySelectorAll("#prose button")) {
      const selected = b.dataset.fig ? +b.dataset.fig===fig?.id : !trial && +b.dataset.line===index && +b.dataset.step===cursor;
      b.classList.toggle("active",selected);
    }
    engine(fen);
  }
  function select(id, step=0, diagram=null) {
    const data = lines[id];
    trial = null;
    index = id;
    fig = diagram || figure(data?.fig);
    startFen = data?.fen || fig?.fen || initial;
    line = data?.m || [];
    show(step);
  }
  function play(u) {
    if (!pos || !pos.isLegal(parseUci(u))) return show(cursor);
    if (line[cursor]===u) return show(cursor+1);
    if (!trial) trial={line,cursor};
    line=line.slice(0,cursor).concat(u);
    show(cursor+1);
  }
  $("return").onclick = () => {
    const restore = trial;
    trial = null;
    line = restore.line;
    show(restore.cursor);
  };
  $("board").tabIndex=0;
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
  window.setupBookBoard($("board"), board, direction => show(cursor + direction),
    () => !!document.querySelector("dialog[open]"));
  $("flip").onclick = () => {
    orientation = orientation==="white" ? "black":"white";
    show(cursor);
  };
  function choose(f) {
    select(f.line,0,f);
    history.replaceState(null,"","?fig="+f.id);
  }
  // Keep the reader on the current page while comparing a referenced diagram.
  const numbered = new Map(figs.filter(f=>/^\d+$/.test(f.no)).map(f=>[f.no,f]));
  function proseText(parent, value) {
    let offset=0;
    for (const m of value.matchAll(/图\s*(\d{1,3})(?!\d)/g)) {
      const f=numbered.get(m[1]);
      if (!f) continue;
      parent.append(value.slice(offset,m.index));
      const b=button(parent,m[0],()=>select(f.line,0,f),"reference");
      b.title=f.title;
      offset=m.index+m[0].length;
    }
    parent.append(value.slice(offset));
  }
  function render(p, id, push=true) {
    $("index").close();
    page = nearest(p);
    const pageIndex = pages.indexOf(page);
    const prose = $("prose");
    prose.replaceChildren();
    saved.last=page.p;
    save();
    marks();
    text("chapter",chapters[page.ch]+"　▾");
    text("page","第 "+page.p+" 页");
    $("back").disabled=!pageIndex;
    $("forward").disabled=pageIndex===pages.length-1;
    text("more",$("forward").disabled ? "返回目录" : "下一页 · "+pages[pageIndex+1].p+" →");
    document.title=chapters[page.ch]+" · 第 "+page.p+" 页｜我的体系";
    if (page.p===17) {
      const shortcuts = document.createElement("div");
      shortcuts.className="row welcome";
      button(shortcuts,"阅读作者前言",()=>render(6));
      button(shortcuts,"第一组走棋示例 →",()=>render(18,3));
      prose.append(shortcuts);
    }
    for (const o of page.blocks) {
      if (o.fig) {
        const f=figure(o.fig);
        const b=button(prose,f.title,()=>choose(f),"figure");
        const tag=document.createElement("b");
        tag.textContent="图 "+f.no;
        b.prepend(tag);
        b.dataset.fig=f.id;
        continue;
      }
      const paragraph=document.createElement(o.t.startsWith("#")?"h2":"p");
      let prev=0;
      for (const [a,z,li,n] of o.links || []) {
        proseText(paragraph,o.t.slice(prev,a).replace(/^#+\s*/,""));
        const b=button(paragraph,o.t.slice(a,z),()=>select(li,n),"san");
        b.dataset.line=li;
        b.dataset.step=n;
        prev=z;
      }
      proseText(paragraph,o.t.slice(prev).replace(/^#+\s*/,""));
      prose.append(paragraph);
    }
    const f=figure(id) || figs.find(x=>x.p===page.p);
    const first=page.blocks.find(o=>o.links)?.links[0];
    if (f) select(f.line,0,f);
    else if (first) select(first[2],first[3]-1);
    else select(null);
    if (push) history.pushState(null,"",id ? "?fig="+id : "?p="+page.p);
    window.scrollTo(0,0);
    if (id) requestAnimationFrame(() => {
      const el=prose.querySelector(".active");
      if (!el) return;
      const desk=document.querySelector(".desk");
      const offset=getComputedStyle($("board").closest("main")).display==="flex" ? desk.offsetHeight+24 : 130;
      if (el.getBoundingClientRect().bottom>innerHeight-20) window.scrollBy(0,el.getBoundingClientRect().top-offset);
    });
  }
  function route() {
    const params=new URLSearchParams(location.search);
    const f=figure(+params.get("fig"));
    render(f?.p || +params.get("p") || saved.last,f?.id,false);
  }
  function shift(delta) {
    const p=pages[pages.indexOf(page)+delta];
    if (p) render(p.p);
  }
  $("back").onclick=()=>shift(-1);
  $("forward").onclick=()=>shift(1);
  $("more").onclick=()=>$("forward").disabled ? contents() : shift(1);
  function adjacent(delta) {
    const f=fig ? figure(fig.id+delta) : delta>0 ? figs.find(x=>x.p>page.p) : figs.findLast(x=>x.p<page.p);
    if (f) render(f.p,f.id);
  }
  $("prior").onclick=()=>adjacent(-1);
  $("following").onclick=()=>adjacent(1);
  const list=$("contents");
  function entry(p,name,id) {
    const b=button(list,name,()=>render(p,id),page.p===p?"active":"");
    const small=document.createElement("small");
    small.textContent="P. "+p;
    b.append(small);
  }
  function contents() {
    $("target").value="";
    text("progress","已读 "+Object.keys(saved.done).length+" 页");
    list.replaceChildren();
    for (const [k,title] of Object.entries(chapters)) {
      if ([5,13,175,269].includes(+k)) {
        const h=document.createElement("h3");
        h.textContent=({5:"卷首",13:"第一部分 · 基本要素",175:"第二部分 · 局面战",269:"后记与附录"})[k];
        list.append(h);
      }
      entry(+k,({13:"扉页与引言",175:"第二部分扉页"})[k] || title);
    }
    if (!$("index").open) $("index").showModal();
    $("index").scrollTop=0;
  }
  $("toc").onclick=$("chapter").onclick=$("page").onclick=$("open").onclick=contents;
  $("close").onclick=()=>$("index").close();
  $("favorites").onclick=()=>{
    list.replaceChildren();
    for (const p of pages) if (saved.star[p.p]) entry(p.p,chapters[p.ch]);
    if (!list.children.length) list.textContent="点正文右上角的 ☆ 收藏本页。";
  };
  $("jump").onsubmit=e=>{
    e.preventDefault();
    const q=$("target").value.trim();
    if (!q) return contents();
    if (/^\d+$/.test(q) && +q>=5 && +q<=316) return render(+q);
    list.replaceChildren();
    const tag=q.match(/^图\s*(附?\d+|[IV]+)$/);
    if (tag) {
      for (const f of figs) if (f.no===tag[1]) entry(f.p,"图 "+f.no+" · "+f.title,f.id);
    } else {
      for (const p of pages) {
        const t=p.blocks.map(o=>o.fig?figure(o.fig).title:o.t).join(" ");
        const i=t.toLowerCase().indexOf(q.toLowerCase());
        if (i>=0) entry(p.p,t.slice(Math.max(0,i-9),i+q.length+16)+"…");
      }
    }
    if (!list.children.length) list.textContent="没有找到对应内容。页码范围为 5–316。";
  };
  window.onpopstate=route;
  document.addEventListener("keydown",e=>{
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || document.querySelector("dialog[open]")) return;
    const step = ({ArrowLeft:cursor-1, ArrowRight:cursor+1, ArrowUp:0, ArrowDown:line.length})[e.key];
    if (step !== undefined) {
      e.preventDefault();
      show(step);
      $("board").focus({preventScroll:true});
      return;
    }
    const id=({f:"flip",PageDown:"forward",PageUp:"back"})[e.key];
    if (id) { e.preventDefault(); $(id).click(); }
  });
  route();
})();
