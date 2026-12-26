// GoatCounter's /count endpoint only needs a public site code. No API key here.
(() => {
  "use strict";

  const code = window.CHESS_SITE_CONFIG?.goatCounterCode;
  const root = "/logical-chess-book/";
  if (!code || !/^[a-z0-9-]+$/.test(code)) return;
  if (location.origin !== "https://marvcks.github.io" || !location.pathname.startsWith(root)) return;

  const offKey = "chessbook_stats_off";
  const dayKey = "chessbook_last_active_day";
  const privacySignal = navigator.globalPrivacyControl || navigator.doNotTrack === "1" || navigator.webdriver;
  const notice = document.getElementById("reading-stats");
  const toggle = notice.querySelector("button");

  function disabled() {
    try { return privacySignal || localStorage.getItem(offKey) === "1"; }
    catch { return true; }
  }

  function setDisabled(off) {
    try {
      if (off) {
        localStorage.setItem(offKey, "1");
        localStorage.removeItem(dayKey);
      } else {
        localStorage.removeItem(offKey);
      }
    } catch {}
    refreshToggle();
  }

  function refreshToggle() {
    toggle.textContent = disabled() ? "本机已关闭，点击恢复统计" : "在本机关闭统计";
  }

  function excludeThisBrowser() {
    if (location.hash !== "#stats-off") return;
    setDisabled(true);
    history.replaceState(null, "", location.pathname + location.search);
  }
  notice.hidden = false;
  window.addEventListener("hashchange", excludeThisBrowser);
  excludeThisBrowser();
  refreshToggle();
  if (privacySignal) {
    toggle.textContent = "已按浏览器设置停用统计";
    toggle.disabled = true;
    return;
  }
  toggle.onclick = () => {
    setDisabled(!disabled());
    if (!disabled()) {
      toggle.textContent = "已恢复，下次打开页面时生效";
      toggle.disabled = true;
    }
  };
  if (disabled()) return;

  // Only send fixed page paths and milestones. Never send the original URL,
  // referrer, chess positions, feedback text, or a persistent visitor ID.
  const sent = new Set();
  function count(path, title, event = false) {
    if (document.hidden || disabled() || sent.has(path)) return;
    sent.add(path);
    const params = new URLSearchParams({ p: path, t: title, rnd: String(Math.random()) });
    if (event) params.set("e", "1");
    fetch(`https://${code}.goatcounter.com/count?${params}`, {
      mode: "no-cors", credentials: "omit", referrerPolicy: "no-referrer",
      keepalive: true, cache: "no-store",
    }).catch(() => {});
  }

  function start(gameId, book) {
    const fischer = book === "fischer";
    const label = gameId ? (fischer ? "菲舍尔 · " : "") + `第 ${Number(gameId.slice(4))} 局` : "书架";
    const page = gameId ? root + (fischer ? "reader.html?book=fischer&game=" : "reader.html?game=") + gameId : root;
    const positions = new Set();
    let remaining = 60000;
    let visibleSince;
    let timer;

    function milestone(name) {
      const title = label + " · " + name;
      count(title, title, true);
    }

    // The previous day stays on the device. A return requires meaningful
    // activity on both days, not merely opening a tab.
    function activeDay() {
      if (disabled() || document.hidden) return;
      try {
        const today = new Date().toLocaleDateString("sv-SE");
        const last = localStorage.getItem(dayKey);
        if (last && last < today) count("跨日再读", "跨日再读", true);
        localStorage.setItem(dayKey, today);
      } catch {}
    }

    function foreground() {
      if (document.hidden) {
        if (timer) remaining = Math.max(1, remaining - (performance.now() - visibleSince));
        clearTimeout(timer);
        timer = null;
        return;
      }
      count(page, label);
      if (!gameId || timer || remaining <= 0) return;
      visibleSince = performance.now();
      timer = setTimeout(() => {
        timer = null;
        remaining = 0;
        milestone("前台阅读 60 秒");
        activeDay();
      }, remaining);
    }
    document.addEventListener("visibilitychange", foreground);
    foreground();

    if (gameId) {
      window.ChessReadingStats.position = (mode, ply) => {
        if (document.hidden || disabled()) return;
        if (mode !== "main") {
          milestone("探索变例或自由拆棋");
        } else if (ply > 0 && !positions.has(ply)) {
          positions.add(ply);
          if (positions.size === 5) {
            milestone("手动查看 5 个局面");
            activeDay();
          }
        }
      };
    }
  }

  if (document.getElementById("book-grid")) start();
  else window.ChessReadingStats = {
    startGame(id, book) {
      if (/^game\d{2}$/.test(id)) start(id, book);
    },
  };
})();
