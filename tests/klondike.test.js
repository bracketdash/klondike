// Klondike: the rules, and advice that never peeks. Run from the app's folder: npm test
"use strict";
const K = require("../klondike.js");
const { check, eq, section, done } = require("./check.js").suite();
const { WASTE, HOME, DECK } = K;
const range = (n) => Array.from({ length: n }, (_, i) => i);
const card = (name) => K.RANKS.indexOf(name.slice(0, -1)) * 4 + "CDHS".indexOf(name.at(-1));

section("Deals", () => {
  check("every deal is all 52 cards", range(400).every((n) => K.isState(K.deal(n * 977 + 1)) && K.isState(K.deal(n + 1, 3))));
  eq("the same number gives the same cards", K.deal(42), K.deal(42));
  check("and other numbers don't", new Set(range(500).map((n) => JSON.stringify(K.deal(n + 1)))).size === 500);
  const d = K.deal(7);
  eq("1 to 7 cards in the columns, one face up", d.down.map((c, i) => c.length + d.up[i].length), [1, 2, 3, 4, 5, 6, 7]);
  check("nonsense isn't a deal", [null, {}, { ...d, draw: 2 }, { ...d, home: [1, 0, 0, 0] }, { ...d, waste: 30 }, { ...d, deck: d.deck.slice(1) }].every((s) => !K.isState(s)));
});

/** Is this move allowed? Written plainly, apart from the game's own check. */
function allowed(s, { from, to, n }) {
  if (from === to || to === WASTE) return false;
  let cards;
  if (from < WASTE) cards = s.up[from].slice(s.up[from].length - n);
  else if (from === WASTE) cards = s.waste ? [s.deck[s.waste - 1]] : [];
  else cards = s.home[from - HOME] ? [(s.home[from - HOME] - 1) * 4 + from - HOME] : [];
  if (!cards.length || cards.length !== n) return false;
  const [c] = cards, r = Math.floor(c / 4), isRed = (x) => [1, 2].includes(x % 4);
  if (to >= HOME) return n === 1 && from < HOME && c % 4 === to - HOME && s.home[to - HOME] === r;
  if (!s.up[to].length) return r === 12;
  const u = s.up[to].at(-1);
  return Math.floor(u / 4) === r + 1 && isRed(u) !== isRed(c);
}

section("Moves", () => {
  const rng = K.randoms(3), bad = [];
  let looked = 0;
  for (let g = 0; g < 120; g++) {
    let s = K.deal(g * 31 + 5, g % 2 ? 3 : 1);
    for (let t = 0; t < 120; t++) {
      const want = [];
      for (let from = 0; from < DECK; from++) for (let to = 0; to < DECK; to++) for (let n = 1; n <= (from < WASTE ? s.up[from].length : 1); n++) if (allowed(s, { from, to, n })) want.push([from, to, n].join());
      const list = K.moves(s), got = list.filter((m) => m.from !== DECK).map((m) => [m.from, m.to, m.n].join());
      looked += want.length;
      if (want.sort().join(" ") !== got.sort().join(" ")) bad.push("moves differ");
      // Every step the advice considers comes down to legal moves, and ends where it says.
      for (const step of K.steps(s)) {
        let now = s;
        for (const m of K.spell(s, step) || [null]) { if (!m || !K.legal(now, m)) { bad.push("a step that isn't legal"); break; } now = K.apply(now, m); }
        const quick = K.copy(s);
        K.take(quick, step);
        if (K.keyOf(now) !== K.keyOf(quick) || JSON.stringify(now.deck) !== JSON.stringify(quick.deck) || now.waste !== quick.waste) bad.push("a step that ends somewhere else");
      }
      if (!list.length) break;
      s = K.apply(s, list[Math.floor(rng() * list.length)]);
      if (!K.isState(s)) { bad.push("a card was lost"); break; }
    }
  }
  eq("the moves are the ones the rules allow, and no card is ever lost", [...new Set(bad)], []);
  check("(and that was tried enough)", looked > 20000, looked);
  let s = K.deal(1, 3);
  for (let i = 0; i < 8; i++) s = K.apply(s, { from: DECK });
  eq("eight turns of three see the whole stock", [s.waste, s.seen], [24, 24]);
  eq("and then it turns back over", K.apply(s, { from: DECK }).waste, 0);
});

section("Going home by itself", () => {
  const s = { ...K.deal(1), down: range(7).map(() => []), up: [[card("3D")], [], [], [], [], [], []], home: [1, 2, 1, 1] };
  eq("a red 3 waits for the black 2s", K.homeMove(s), null);
  eq("and goes once they're home", K.homeMove({ ...s, home: [2, 2, 1, 2] }), { from: 0, to: HOME + 1, n: 1 });
});

section("The advice", () => {
  // Swap the cards nobody has seen: with the same luck, the advice can't change.
  const mix = K.randoms(8);
  let same = 0, tried = 0;
  for (let g = 0; g < 40; g++) {
    let s = K.deal(g + 900, g % 2 ? 3 : 1);
    for (let t = 0; t < g % 12; t++) { const l = K.moves(s); s = K.apply(s, l[Math.floor(mix() * l.length)]); }
    const other = K.imagine(s, mix), ask = (x) => { const a = K.advisor(x, { rng: K.randoms(4) }); for (let k = 0; k < 6; k++) a.think(0); return JSON.stringify(a.choices); };
    // imagine() starts from the cards it can't see in their own order, so give both the same order to start from.
    const plain = (x) => { const y = K.copy(x), hidden = [...y.down.flat(), ...y.deck.slice(y.seen)].sort((a, b) => a - b); y.down = y.down.map((c) => c.map(() => hidden.pop())); y.deck = y.deck.map((c, i) => (i < y.seen ? c : hidden.pop())); return y; };
    tried++;
    if (ask(plain(s)) === ask(plain(other))) same++;
    const world = K.imagine(s, mix);
    if (JSON.stringify([world.up, world.deck.slice(0, s.seen), world.home]) !== JSON.stringify([s.up, s.deck.slice(0, s.seen), s.home]) || !K.isState(world)) same = -1e9;
  }
  eq("it never looks at a card you haven't seen", same, tried);

  for (const [draw, least] of [[1, 12], [3, 7]]) {
    let wins = 0;
    for (let g = 0; g < 30; g++) {
      let s = K.deal(g + 1, draw);
      const been = new Set(), rng = K.randoms(g);
      for (let m = 0; m < 400 && !K.won(s); m++) {
        const a = K.advisor(s, { rng, avoid: been });
        if (!a.choices.length) break;
        if (a.choices.length > 1) for (let k = 0; k < 25; k++) a.think(0);
        been.add(K.keyOf(s));
        for (const move of K.spell(s, a.choices[0].step)) s = K.apply(s, move);
      }
      if (K.won(s)) wins++;
    }
    check(`it wins its share, turning ${draw}`, wins >= least, `${wins} of 30`);
  }
});

section("Deals that can be won", () => {
  const some = range(60).filter((n) => K.winnable(K.deal(n + 1), 120));
  check("most can", some.length > 40, some.length);
  // It's sure because it found a way: every step in it is legal.
  const rng = K.randoms(7), s = K.deal(some[0] + 1);
  let proof = false;
  for (let k = 0; k < 120 && !proof; k++) proof = K.playOut(K.copy(s), rng, 5 + (k % 5) * 4) === 52;
  check("there's a way to show for it", proof);
});

done();
