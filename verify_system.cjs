// Exercise the same chessops bundle and the exact text offsets used by the reader.
const assert = require("node:assert/strict");
global.window = global;
require("./vendor/chess-bundle.js");
require("./data/system.js");
require("./data/system-evals.js");
const {Chess,parseFen,parseUci,makeSan,makeFen} = ChessLib;
const {pages,chapters,figs,lines} = SYSTEM_BOOK;
assert.equal(figs.length,583);
assert.equal(figs.filter(f=>!f.static).length,544);
const position = fen => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const evaluated = new Set();
function verifyEvaluation(board) {
  if (board.isEnd()) return;
  const fen = makeFen(board.toSetup());
  if (evaluated.has(fen)) return;
  const [uci,score,depth] = SYSTEM_EVALS[fen] || [];
  assert(uci && board.isLegal(parseUci(uci)),fen+" "+uci);
  assert(Number.isInteger(score) || /^M-?[1-9]\d*$/.test(score));
  assert(depth > 0);
  evaluated.add(fen);
}
const moves = lines.map(({fen,m,fig}) => {
  if (fig) assert.equal(figs[fig-1].fen,fen);
  const board = position(fen);
  verifyEvaluation(board);
  return m.map(u => {
    const move = parseUci(u);
    assert.ok(board.isLegal(move),fen+" "+u);
    const san=makeSan(board,move);
    board.play(move);
    verifyEvaluation(board);
    return {san, u, from:u[0], number:board.fullmoves - (board.turn==="white" ? 1 : 0), black:board.turn==="white"};
  });
});
assert.equal(evaluated.size,Object.keys(SYSTEM_EVALS).length);
const seen = new Set();
let links = 0, previous = 0;
const normalize = s => s.replace(/^[0-9]+\.+\s*/,"").replace(/[+#!?]/g,"");
const issues = [];
for (const {p,ch,blocks} of pages) {
  assert.ok(p>previous && chapters[ch] && blocks.length);
  previous=p;
  for (const {t,fig,links:refs} of blocks) {
    if (fig) {
      const f=figs[fig-1];
      assert.equal(f.id,fig);
      assert.equal(f.p,p);
      assert.ok(!seen.has(fig));
      seen.add(fig);
      if (!f.static) assert.equal(lines[f.line].fig,fig);
      continue;
    }
    assert.ok(!t.includes("@@"));
    let end=0;
    for (const [a,z,i,j] of refs || []) {
      assert.ok(a>=end && z>a && z<=t.length);
      end=z;
      const raw=t.slice(a,z),{san,u,from,number,black}=moves[i][j-1];
      const n = raw.match(/^(\d+)(\.+)/);
      if (n) assert.ok(+n[1]===number && (n[2]==="...")===black,raw);
      // Some printed moves specify the starting file even when SAN can omit it.
      const explicitFile=normalize(san).replace(/^([KQRBN])/, "$1"+from);
      if (normalize(raw)!==normalize(san) && normalize(raw)!==explicitFile) issues.push([p,raw,san]);
      links++;
    }
  }
}
assert.equal(seen.size,figs.length);
console.log({evaluations:evaluated.size,pages:pages.length,figures:seen.size,lines:lines.length,links,issues:issues.length},issues.slice(0,45));
assert.equal(issues.length,0);
