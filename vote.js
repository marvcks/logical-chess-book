import { books } from "./poll/books.mjs";

const local = ["localhost", "127.0.0.1"].includes(location.hostname);
const base = local ? "http://127.0.0.1:8799" : window.CHESS_SITE_CONFIG.pollUrl;
const $ = selector => document.querySelector(selector);
const list = $("#ranking");
const status = $("#status");
const warning = $("#warning");
const sorts = document.querySelectorAll("[data-sort]");
const day = 86400000;
const storageKey = "chessbook_poll_key";
let sort = "total", results, mine = [], pending = "", socket, token;
let syncing = false, timer, latestChoice = -1;
try {
  token = localStorage.getItem(storageKey);
  if (!/^[a-f0-9]{48}$/.test(token)) {
    const value = Array.from(crypto.getRandomValues(new Uint8Array(24)),
      n => n.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(storageKey, value);
    token = localStorage.getItem(storageKey);
  }
} catch { token = null; }

const items = books.map(book => {
  const li = document.createElement("li");
  li.innerHTML = `
    <span class="rank"></span>
    <span aria-hidden="true" class="mini" style="background:${book.color}">${book.piece}</span>
    <div class="info">
      <h2>${book.title}</h2>
      <p class="meta">${[book.author, book.original].filter(Boolean).join(" · ")}</p>
      <p class="topic">${book.topic}</p>
    </div>
    <div class="meter">
      <div class="numbers"><b></b><span></span></div>
      <div class="track" aria-hidden="true"><div></div></div>
    </div>
    <button class="ui-btn vote" disabled>投一票</button>`;
  const button = li.querySelector("button");
  button.onclick = () => cast(book);
  return { book, li, button };
});

function dates(week, offset) {
  const label = n => new Date(Date.parse(week) + (n + offset) * day)
    .toISOString().slice(5, 10).replace("-", ".");
  return label(0) + " – " + label(6);
}

function render() {
  const history = sort === "last";
  const ranking = items.filter(({ book }) => !book.archived || history).map(item => {
    const scores = results?.rows.find(r => r.book === item.book.id);
    return { ...item, score: scores?.[sort] || 0, week: scores?.week || 0, total: scores?.total || 0 };
  }).sort((a, b) => b.score - a.score);
  const high = ranking[0]?.score;
  const sum = ranking.reduce((n, row) => n + row.score, 0);
  const focus = document.activeElement;
  let place = 0;
  ranking.forEach(({ li, book, button, score, week, total }, i) => {
    if (!i || ranking[i - 1].score !== score) place = i + 1;
    const voted = mine.includes(book.id);
    li.classList.toggle("first", !!score && place === 1);
    li.classList.toggle("mine", voted && !history);
    li.classList.toggle("history", history);
    li.querySelector(".rank").textContent = score ? place : "–";
    li.querySelector(".numbers b").textContent = results ? score + " 票" : "—";
    li.querySelector(".numbers span").textContent = !results || history ? "" :
      sort === "total" ? "本周 +" + week : "累计 " + total;
    li.querySelector(".track div").style.width = (high ? score * 100 / high : 0) + "%";
    button.textContent = pending === book.id ? "提交中…" : voted ? "撤回" :
      mine.length >= 3 ? "已投满" : "投一票";
    button.setAttribute("aria-pressed", voted);
    button.setAttribute("aria-label", (voted ? "撤回对" : "投票给") + "《" + book.title + "》" + (voted ? "的投票" : ""));
    button.disabled = !token || !results || !!pending || history || (!voted && mine.length >= 3);
    if (list.children[i] !== li) list.insertBefore(li, list.children[i] || null);
  });
  if (focus?.matches(".vote") && !focus.disabled) focus.focus({ preventScroll: true });
  if (!results) return;
  $("#balance").textContent = token ? "本周还可投 " + (3 - mine.length) + " 票" : "仅浏览";
  document.querySelectorAll(".tickets i").forEach((el, i) => el.classList.toggle("spent", i >= 3 - mine.length));
  const period = sort === "total" ? ranking.length + " 本候选" : dates(results.week, history ? -7 : 0);
  const tied = ranking.filter(r => r.score === high).length;
  const hint = sum ? (tied > 1 ? tied + " 本并列第一" : "第一名《" + ranking[0].book.title + "》") :
    history ? "上周暂无投票" : "投出第一票吧";
  $("#summary").textContent = period + " · 共 " + sum + " 票 · " + hint;
}

function announce(text, live = false) {
  status.textContent = text;
  status.classList.toggle("live", live);
}

function message(text = "", retry = true) {
  warning.hidden = !text;
  warning.querySelector("span").textContent = text;
  $("#retry").hidden = !retry;
}

function update(data) {
  if (results && data.week < results.week) return;
  if (data.week !== results?.week) mine = [];
  // A live update may arrive before the receipt for our own vote.
  if (data.mine && data.revision >= latestChoice) {
    mine = data.mine;
    latestChoice = data.revision;
  }
  if (!results || data.revision >= results.revision) results = data;
  render();
  clearTimeout(timer);
  const reset = Date.parse(results.week + "T00:00:00+08:00") + 7 * day;
  timer = setTimeout(sync, Math.max(30000, reset - Date.now() + 300));
}

async function request(choice) {
  const headers = token ? { "X-Ballot": token } : {};
  if (choice) headers["Content-Type"] = "application/json";
  const response = await fetch(base + "/poll", {
    method: choice ? "POST" : "GET", headers, body: JSON.stringify(choice),
    referrerPolicy: "no-referrer", cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

async function cast(book) {
  if (pending || !results) return;
  const selected = !mine.includes(book.id);
  pending = book.id;
  render();
  try {
    const data = await request({ book: book.id, selected, week: results.week });
    update(data);
    message();
    window.ChessSiteUI.showToast((selected ? "已投给" : "已撤回") + "《" + book.title + "》");
    try { localStorage.setItem("chessbook_poll_change", String(Date.now())); } catch {}
  } catch (error) {
    message(error.message === "409" ? "投票名额已变化，请重新同步本周选择。" :
      error.message === "429" ? "操作太频繁，请稍后再试。" : "未能确认提交结果，请重新连接后核对本周选择。");
    announce("等待同步");
  } finally {
    pending = "";
    render();
  }
}

function connect() {
  if (socket && socket.readyState <= WebSocket.OPEN) return;
  const ws = socket = new WebSocket(base.replace(/^http/, "ws") + "/live");
  ws.onmessage = event => {
    if (socket !== ws) return;
    const data = JSON.parse(event.data);
    update(data);
    announce("实时更新", true);
  };
  ws.onclose = () => {
    if (socket === ws) announce("定时同步");
  };
}

async function sync() {
  if (syncing || pending) return;
  syncing = true;
  try {
    update(await request());
    message(token ? "" : "请允许本站使用本地存储后重新打开页面，即可免登录投票。", false);
    if (socket?.readyState === WebSocket.OPEN) announce("实时更新", true);
    else {
      announce("已同步");
      try { connect(); } catch { announce("定时同步"); }
    }
  } catch {
    message(results ? "同步失败，当前展示上次获取的票数。" : "暂时无法获取票数，请检查网络后重试。");
    announce("连接中断");
  } finally { syncing = false; }
}

for (const button of sorts) {
  button.onclick = () => {
    sort = button.dataset.sort;
    for (const other of sorts) other.setAttribute("aria-pressed", button === other);
    render();
  };
}
$("#retry").onclick = sync;
window.addEventListener("storage", e => {
  if (e.key === "chessbook_poll_change") sync();
});
window.addEventListener("online", sync);
window.addEventListener("pageshow", e => { if (e.persisted) sync(); });
window.addEventListener("pagehide", () => socket?.close());
document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(); });
setInterval(() => {
  if (!document.hidden && (socket?.readyState !== WebSocket.OPEN || !warning.hidden)) sync();
}, 30000);
render();
sync();
