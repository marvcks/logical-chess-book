import { DurableObject } from "cloudflare:workers";
import { books } from "./books.mjs";

const ids = new Set(books.filter(b => !b.archived).map(b => b.id));
const WEEK = 7 * 86400000;
const local = host => ["localhost", "127.0.0.1"].includes(host);
const json = (body, status = 200) => Response.json(body, { status });

function monday(now) {
  const date = new Date(now + 8 * 3600000);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const dev = local(url.hostname) && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
    if (origin && origin !== "https://marvcks.github.io" && !dev) return json({}, 403);
    const poll = env.POLL.getByName("books");
    if (url.pathname === "/live" && request.headers.get("Upgrade") === "websocket") {
      return poll.fetch(request);
    }
    const headers = {
      "Access-Control-Allow-Origin": origin || "https://marvcks.github.io",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Ballot",
      "Access-Control-Max-Age": "86400", "Cache-Control": "no-store", "Vary": "Origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (url.pathname !== "/poll") return json({}, 404);
    const token = request.headers.get("X-Ballot") || "";
    let response;
    if (!["POST", "GET"].includes(request.method)) response = json({}, 405);
    else if (token && !/^[a-f0-9]{48}$/.test(token)) response = json({}, 400);
    else if (request.method === "POST" && (!origin || !token ||
      request.headers.get("Content-Type") !== "application/json" || !request.body ||
      Number(request.headers.get("Content-Length")) > 512)) response = json({}, 400);
    else if (request.method === "POST" && !(await env.WRITES.limit({
      key: request.headers.get("CF-Connecting-IP") || "local",
    })).success) response = json({}, 429);
    else response = await poll.fetch(request);
    const result = new Response(response.body, response);
    for (const [key, value] of Object.entries(headers)) result.headers.set(key, value);
    return result;
  },
};

// Some clients send a streamed request with no Content-Length.
async function readChoice(request) {
  let size = 0;
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > 512) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  return JSON.parse(text + decoder.decode());
}

export class BookPoll extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS votes (week TEXT, voter TEXT, book TEXT, PRIMARY KEY (week,voter,book))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS totals (week TEXT, book TEXT, n INTEGER, PRIMARY KEY (week,book))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS revision (id INTEGER PRIMARY KEY, n INTEGER)");
    this.sql.exec("INSERT OR IGNORE INTO revision VALUES (1,0)");
  }

  standings(now) {
    const week = monday(now);
    const rows = this.sql.exec(`SELECT book, sum(n) AS total,
      sum(iif(week = ?, n, 0)) AS week, sum(iif(week = ?, n, 0)) AS last
      FROM totals GROUP BY book`, week, monday(now - WEEK)).toArray();
    const revision = this.sql.exec("SELECT n FROM revision").one().n;
    return { week, revision, rows };
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") === "websocket") {
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify(this.standings(Date.now())));
      return new Response(null, { status: 101, webSocket: client });
    }
    const post = request.method === "POST";
    const choice = post ? await readChoice(request).catch(() => null) : null;
    const token = request.headers.get("X-Ballot");
    const week = monday(Date.now());
    const voter = token && Array.from(new Uint8Array(await crypto.subtle.digest(
      "SHA-256", new TextEncoder().encode(week + token)
    )), b => b.toString(16).padStart(2, "0")).join("");
    const now = Date.now();
    if (week !== monday(now)) return json({}, 409);
    const mine = () => voter ? this.sql.exec("SELECT book FROM votes WHERE week=? AND voter=?", week, voter)
      .toArray().map(r => r.book) : [];

    if (post) {
      if (!ids.has(choice?.book) || typeof choice.selected !== "boolean") return json({}, 400);
      if (choice.week !== week) return json({ error: "week" }, 409);
      const selected = mine();
      if (selected.includes(choice.book) !== choice.selected) {
        if (choice.selected && selected.length >= 3) return json({ error: "limit" }, 409);
        this.ctx.storage.transactionSync(() => {
          // Only weekly aggregates survive the first vote of the next week.
          this.sql.exec("DELETE FROM votes WHERE week < ?", week);
          this.sql.exec(choice.selected ? "INSERT INTO votes VALUES (?,?,?)" :
            "DELETE FROM votes WHERE week=? AND voter=? AND book=?", week, voter, choice.book);
          this.sql.exec(`INSERT INTO totals VALUES (?,?,?) ON CONFLICT(week,book)
            DO UPDATE SET n=n+excluded.n`, week, choice.book, choice.selected ? 1 : -1);
          this.sql.exec("UPDATE revision SET n=n+1 WHERE id=1");
        });
        const update = JSON.stringify(this.standings(now));
        for (const socket of this.ctx.getWebSockets()) {
          try { socket.send(update); } catch { /* peer disconnected */ }
        }
      }
    }
    return json({ ...this.standings(now), mine: mine() });
  }

  webSocketMessage(socket) { socket.close(1008, "Read only"); }
  webSocketClose(socket) { socket.close(); }
}
