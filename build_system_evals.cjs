// Run with Node from the site directory. Use the same Stockfish as the browser.
const {spawn} = require("node:child_process");
const {createInterface} = require("node:readline");
const {writeFileSync} = require("node:fs");
const assert = require("node:assert/strict");
global.window = global;
require("./vendor/chess-bundle.js");
require("./data/system.js");
const {Chess, parseFen, parseUci, makeFen} = ChessLib;
const depth = 10;
const positions = new Set();
for (const {fen,m} of SYSTEM_BOOK.lines) {
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  for (let i=0; i<=m.length; i++) {
    if (!pos.isEnd()) positions.add(makeFen(pos.toSetup()));
    if (i<m.length) pos.play(parseUci(m[i]));
  }
}

async function evaluate(fens) {
  const child = spawn(process.execPath, ["vendor/stockfish/stockfish-18-lite-single.js"], {
    stdio:["pipe","pipe","inherit"]
  });
  const send = command => child.stdin.write(command+"\n");
  const output = createInterface({input:child.stdout})[Symbol.asyncIterator]();
  const rows = [];
  try {
    send("uci");
    send("isready");
    while (true) {
      const {value,done} = await output.next();
      assert(!done,"Stockfish exited before readyok");
      if (value==="readyok") break;
    }
    for (const fen of fens) {
      const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
      send("position fen "+fen);
      send("go depth "+depth);
      let score;
      while (true) {
        const {value,done} = await output.next();
        assert(!done,"Stockfish exited before bestmove");
        const match = value.match(/^info depth (\d+) .*?score (cp|mate) (-?\d+) nodes .*? pv (\w+)/);
        if (match) score = match;
        if (!value.startsWith("bestmove ")) continue;
        const move = value.split(" ")[1];
        assert.equal(move,score[4]);
        assert(pos.isLegal(parseUci(move)),fen+" "+move);
        const signed = Number(score[3]) * (pos.turn==="white" ? 1 : -1);
        rows.push([fen,[move,score[2]==="mate" ? "M"+signed : signed,Number(score[1])]]);
        if (++count%1000===0) console.log(count,"/",positions.size);
        break;
      }
    }
  } finally {
    child.stdin.end("quit\n");
  }
  return rows;
}

let count = 0;
const list = [...positions];
console.log("Positions:",list.length);
Promise.all([0,1].map(n=>evaluate(list.filter((_,i)=>i%2===n)))).then(groups=>{
  const map = new Map(groups.flat());
  const rows = list.map(fen=>JSON.stringify(fen)+":"+JSON.stringify(map.get(fen)));
  writeFileSync("data/system-evals.js","// Stockfish 18 Lite · build_system_evals.cjs\nwindow.SYSTEM_EVALS={\n"+rows.join(",\n")+"\n};\n");
  console.log("Saved",map.size,"positions");
});
