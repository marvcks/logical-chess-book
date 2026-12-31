// Shared by the annotated games and the endgame reader.
window.setupBookBoard = function (board, ground, step, blocked) {
  const reader = board.id === "chessboard";
  const workspace = board.closest("main");
  const frame = board.parentElement;
  const mode = document.getElementById("toggle-coordinates");
  const slider = document.getElementById("board-size");
  const reset = document.getElementById("board-reset");
  const sizeKey = reader ? "chessbook.boardWidth" : "chessbook.endgameWidth";
  // Start existing readers on the outside layout too, ignoring legacy display flags.
  const coordKey = "chessbook.coordinateMode.v2";
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {}
  };

  function coordinates(value) {
    mode.value = value;
    document.body.dataset.coords = value;
    const squares = value === "squares";
    if (ground.state.coordinatesOnSquares !== squares) {
      ground.set({ coordinatesOnSquares: squares });
      // Let the pending draw finish before replacing the SVG that holds the arrows.
      requestAnimationFrame(() => ground.redrawAll());
    }
  }
  function restore() {
    const saved = read(coordKey);
    coordinates(saved === "squares" || saved === "off" ? saved : "outside");
  }
  restore();
  mode.onchange = () => {
    coordinates(mode.value);
    save(coordKey, mode.value);
    layout();
  };

  // Leave browser zoom, sideways scrolling and all events outside the board alone.
  let delta = 0, last = 0, stepped = 0;
  board.addEventListener("wheel", e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !e.deltaY ||
        Math.abs(e.deltaX) > Math.abs(e.deltaY) || blocked()) return;
    e.preventDefault();
    if (e.buttons || ground.state.draggable.current || ground.state.drawable.current) return;
    const now = performance.now();
    const dy = e.deltaY;
    if (now - last > 160 || delta * dy < 0) delta = 0;
    last = now;
    // A mouse notch normally arrives as a line event or one large pixel event.
    // Accumulate small trackpad deltas so a single gesture is controllable.
    if (e.deltaMode === 0 && Math.abs(dy) < 50) {
      delta += dy;
      if (Math.abs(delta) < 36 || now - stepped < 110) return;
    }
    delta = 0;
    stepped = now;
    step(Math.sign(dy));
  }, { passive: false });

  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "resize-board";
  handle.title = "拖动调整棋盘大小，双击恢复自动大小";
  handle.setAttribute("aria-label", "棋盘大小");
  handle.setAttribute("role", "slider");
  frame.append(handle);

  // Store the requested width separately from the current viewport's safe width.
  // Rotating a phone or narrowing a window never overwrites the larger preference.
  let preferred = Number(read(sizeKey)) || 0;
  let min, max, drag;
  const limit = width => Math.max(min, Math.min(max, Math.round(width)));
  function layout() {
    const css = getComputedStyle(workspace);
    const usable = workspace.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    const stacked = css.display === "flex" || css.gridTemplateColumns.split(" ").length === 1;
    const small = innerWidth <= 1024;
    const gap = parseFloat(css.columnGap);
    const room = stacked ? usable : usable - gap - Math.min(small ? 300 : 410, usable * .47);
    const side = mode.value === "outside" ? 18 : 0;
    const bar = reader && document.getElementById("eval-bar-wrap").offsetWidth ? 28 : 0;
    const border = reader ? (small && !stacked ? 20 : 26) + bar + side : 12 + side;
    // Short landscape screens put navigation directly below the board.
    const landscapeChrome = innerHeight <= 360 ? 123 : 176;
    const overhead = reader ? (small && !stacked ? landscapeChrome : 236) : (innerHeight < 560 ? 120 : 205);
    max = Math.floor(Math.min(room - border, Math.max(156, innerHeight - overhead)));
    min = Math.min(max, stacked ? 196 : small ? 158 : 268);
    const size = limit(preferred);
    workspace.classList.toggle("manual-board", !!preferred);
    workspace.classList.toggle("split-board", !stacked);
    workspace.style.setProperty("--board-size", size + "px");
    workspace.style.setProperty("--board-column", Math.max(size + border, Math.min(room, small ? 268 : 340)) + "px");
    const actual = Math.round(board.getBoundingClientRect().width);
    for (const control of [slider, handle]) {
      if (!control) continue;
      control.setAttribute("aria-valuemin", Math.min(min, actual));
      control.setAttribute("aria-valuemax", Math.max(max, actual));
      control.setAttribute("aria-valuenow", actual);
      control.setAttribute("aria-valuetext", actual + " 像素");
    }
    if (slider) {
      slider.min = Math.min(min, actual);
      slider.max = Math.max(max, actual);
      slider.value = actual;
      reset.textContent = preferred ? "恢复自动" : "自动";
      reset.disabled = !preferred;
    }
  }
  function resize(value) {
    preferred = value ? limit(value) : 0;
    layout();
  }
  function autoSize() {
    resize(0);
    save(sizeKey, 0);
  }
  if (slider) {
    slider.oninput = () => resize(Number(slider.value));
    slider.onchange = () => save(sizeKey, preferred);
    reset.onclick = autoSize;
  }
  handle.onpointerdown = e => {
    if (e.button || !e.isPrimary) return;
    handle.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, width: board.getBoundingClientRect().width };
  };
  handle.onpointermove = e => {
    if (!drag || !handle.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= 2)
      resize(drag.width + (Math.abs(dx) > Math.abs(dy) ? dx : dy));
  };
  handle.onlostpointercapture = () => { drag = null; save(sizeKey, preferred); };
  handle.ondblclick = autoSize;
  handle.onkeydown = e => {
    const keys = { ArrowRight: 16, ArrowUp: 16, ArrowDown: -16, ArrowLeft: -16 };
    if (!(e.key in keys) && !["Home", "End", "Enter", " "].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key in keys) resize(board.getBoundingClientRect().width + keys[e.key]);
    else if (e.key === "Home" || e.key === "End") resize(e.key === "Home" ? min : max);
    else autoSize();
    save(sizeKey, preferred);
  };
  function reload() {
    restore();
    preferred = Number(read(sizeKey)) || 0;
    layout();
  }
  window.addEventListener("storage", e => {
    if (!e.key || e.key === sizeKey || e.key === coordKey) reload();
  });
  window.addEventListener("pageshow", e => { if (e.persisted) reload(); });
  window.addEventListener("resize", layout);
  layout();
  return layout;
};
