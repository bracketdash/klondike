/*
 * Klondike: the rules, and the advice. No page access, so it works in Node too.
 *
 * A card is a number, rank * 4 + suit: ranks 0 (ace) to 12 (king), suits clubs, diamonds, hearts and spades.
 * A state is:
 *   down   7 lists: the face-down cards of each column, bottom first
 *   up     7 lists: the face-up cards on top of them
 *   deck   the stock and the waste as one list, in the order the cards come: the first `waste` of them are
 *          face up in the waste, and the next one to turn comes right after
 *   waste  how many are in the waste
 *   home   how many of each suit are home
 *   draw   1 or 3 cards at a time
 *   seen   how many of the deck, from its start, have been face up at some time (the rest are still unknown)
 *
 * The advice only ever uses what a player could know: face-down cards, and the part of the deck nobody has seen
 * yet, are dealt out again at random before it looks.
 */
(function (root) {
  "use strict";

  const SUITS = ["♣", "♦", "♥", "♠"].map((s) => s + "\uFE0E"), // (as text: some phones would draw an emoji)
    SUIT_NAMES = ["clubs", "diamonds", "hearts", "spades"];
  const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const RANK_NAMES = ["ace", "2", "3", "4", "5", "6", "7", "8", "9", "10", "jack", "queen", "king"];
  const rank = (card) => card >> 2, suit = (card) => card & 3;
  const red = (card) => suit(card) === 1 || suit(card) === 2;
  const face = (card) => RANKS[rank(card)] + SUITS[suit(card)];
  const nameOf = (card) => `${RANK_NAMES[rank(card)]} of ${SUIT_NAMES[suit(card)]}`;
  /** May `a` go on `b` in a column? */
  const fits = (a, b) => rank(a) + 1 === rank(b) && red(a) !== red(b);

  // Places: 0 to 6 are the columns, WASTE the waste, and HOME + suit each suit's home. DECK is the stock.
  const WASTE = 7, HOME = 8, DECK = 12;

  /** Random numbers from a seed, the same every time. */
  function randoms(seed) {
    let s = seed | 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(list, rng) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1)), x = list[i];
      list[i] = list[j];
      list[j] = x;
    }
    return list;
  }

  /** Deal number n: the same number always gives the same cards. */
  function deal(number, draw = 1) {
    const cards = shuffle(Array.from({ length: 52 }, (_, i) => i), randoms(Math.imul(number, 2654435761)));
    const down = [], up = [];
    for (let c = 0; c < 7; c++) { down.push(cards.splice(0, c)); up.push(cards.splice(0, 1)); }
    return { down, up, deck: cards, waste: 0, home: [0, 0, 0, 0], draw, seen: 0 };
  }

  const copy = (s) => ({ ...s, down: s.down.map((c) => c.slice()), up: s.up.map((c) => c.slice()), deck: s.deck.slice(), home: s.home.slice() });
  const won = (s) => s.home[0] + s.home[1] + s.home[2] + s.home[3] === 52;

  /** The last card in a place, or -1. */
  function top(s, place) {
    if (place < WASTE) return s.up[place].length ? s.up[place].at(-1) : -1;
    if (place === WASTE) return s.waste ? s.deck[s.waste - 1] : -1;
    const n = s.home[place - HOME];
    return n ? (n - 1) * 4 + place - HOME : -1;
  }

  /* A move is { from, to, n }, or { from: DECK } to turn cards from the stock (or turn the waste back over). */
  function legal(s, { from, to, n = 1 }) {
    if (from === DECK) return s.deck.length > 0 && !(s.waste === s.deck.length && s.deck.length <= s.draw);
    if (from === to || n < 1 || to === WASTE || to === DECK) return false;
    if (from >= WASTE ? n !== 1 : s.up[from].length < n) return false;
    const card = from < WASTE ? s.up[from].at(-n) : top(s, from);
    if (card < 0) return false;
    if (to >= HOME) return n === 1 && from < HOME && to === HOME + suit(card) && s.home[suit(card)] === rank(card);
    const under = top(s, to);
    return under < 0 ? rank(card) === 12 && !s.down[to].length : fits(card, under);
  }

  function apply(state, move) {
    const s = copy(state);
    act(s, move);
    return s;
  }
  /** The same, on the state itself. */
  function act(s, { from, to, n = 1 }) {
    if (from === DECK) {
      s.waste = s.waste === s.deck.length ? 0 : Math.min(s.deck.length, s.waste + s.draw);
      if (s.waste > s.seen) s.seen = s.waste;
      return;
    }
    let cards;
    if (from < WASTE) {
      cards = s.up[from].splice(-n);
      if (!s.up[from].length && s.down[from].length) s.up[from].push(s.down[from].pop());
    } else if (from === WASTE) {
      cards = s.deck.splice(--s.waste, 1);
      s.seen--;
    } else cards = [--s.home[from - HOME] * 4 + from - HOME];
    if (to >= HOME) s.home[to - HOME]++;
    else for (const c of cards) s.up[to].push(c);
  }

  /** Every legal move, for the page and the tests. */
  function moves(s) {
    const out = [];
    for (let from = 0; from < DECK; from++) {
      const most = from < WASTE ? s.up[from].length : 1;
      for (let n = 1; n <= most; n++) for (let to = 0; to < DECK; to++) if (legal(s, { from, to, n })) out.push({ from, to, n });
    }
    if (legal(s, { from: DECK })) out.push({ from: DECK });
    return out;
  }

  /** Could another card still want this one to land on? If not, it may as well go home. */
  function safeHome(s, card) {
    const r = rank(card), h = s.home;
    if (h[suit(card)] !== r) return false;
    if (r <= 1) return true;
    return red(card) ? h[0] >= r && h[3] >= r : h[1] >= r && h[2] >= r;
  }

  /** The next column card that can go home at no cost, as a move, or null. (Not the waste's: taking one changes which cards come next.) */
  function homeMove(s) {
    for (let from = 0; from < WASTE; from++) {
      const card = top(s, from);
      if (card >= 0 && safeHome(s, card)) return { from, to: HOME + suit(card), n: 1 };
    }
    return null;
  }

  /* ---------- playing out a deal, quickly ---------- */

  /** Where in the deck you can get to by turning cards: each place's index, in the order they come. */
  function reach(s) {
    const out = [], N = s.deck.length;
    if (!N) return out;
    if (s.waste) out.push(s.waste - 1);
    for (let i = s.waste; i < N;) { i = Math.min(N, i + s.draw); out.push(i - 1); }
    for (let i = 0; i < N;) { i = Math.min(N, i + s.draw); if (!out.includes(i - 1)) out.push(i - 1); }
    return out;
  }

  /*
   * Steps that get somewhere: { from, to, n, at }. From the deck, `at` is the card's place in it, and getting there
   * (turning cards, maybe right around) is part of the step. Moves that only shuffle cards about are left out.
   */
  function steps(s, within = null) {
    const out = [], { up, down, home, deck } = s;
    let empty = -1, kings = 0; // a free column, and kings that could use one
    for (let c = 0; c < 7; c++) {
      if (!up[c].length) empty = c;
      else if (down[c].length && rank(up[c][0]) === 12) kings++;
    }
    const spots = within || reach(s);
    for (const at of spots) if (rank(deck[at]) === 12) kings++;
    for (let from = 0; from < 7; from++) {
      const u = up[from], len = u.length;
      if (!len) continue;
      const last = u[len - 1];
      if (home[suit(last)] === rank(last)) out.push({ from, to: HOME + suit(last), n: 1, at: -1 });
      const head = u[0], hidden = down[from].length;
      if (rank(head) === 12) { if (hidden && empty >= 0) out.push({ from, to: empty, n: len, at: -1 }); }
      for (let to = 0; to < 7; to++) {
        if (to === from || !up[to].length) continue;
        const under = up[to][up[to].length - 1], n = rank(under) - rank(last);
        if (n < 1 || n > len || !fits(u[len - n], under)) continue;
        // All of it: turns a card over, or empties the column when a king could use it.
        if (n === len) { if (hidden || kings) out.push({ from, to, n, at: -1 }); }
        // Part of it: only to send home the card it was on.
        else if (home[suit(u[len - n - 1])] === rank(u[len - n - 1])) out.push({ from, to, n, at: -1 });
      }
    }
    for (const at of spots) {
      const card = deck[at];
      if (home[suit(card)] === rank(card)) out.push({ from: WASTE, to: HOME + suit(card), n: 1, at });
      if (rank(card) === 12) { if (empty >= 0) out.push({ from: WASTE, to: empty, n: 1, at }); continue; }
      for (let to = 0; to < 7; to++) if (up[to].length && fits(card, up[to][up[to].length - 1])) out.push({ from: WASTE, to, n: 1, at });
    }
    return out;
  }

  /** Take a step, with any turning of cards it needs. */
  function take(s, step) {
    if (step.at >= 0) {
      if (step.at !== s.waste - 1) {
        // Anywhere behind means going right around, which shows every card.
        const around = step.at < s.waste || !forward(s, step.at);
        s.waste = step.at + 1;
        s.seen = Math.max(s.seen, around ? s.deck.length : s.waste);
      }
    }
    act(s, step);
  }
  const forward = (s, at) => at === s.deck.length - 1 || (at + 1 - s.waste) % s.draw === 0;

  /** How good a step looks, for playing a deal out quickly. */
  function rate(s, step) {
    const { from, to, n, at } = step;
    const hidden = from < WASTE ? s.down[from].length : 0;
    const turns = from < WASTE && n === s.up[from].length && hidden > 0;
    if (to >= HOME) {
      const card = from < WASTE ? s.up[from].at(-1) : s.deck[at];
      if (safeHome(s, card)) return 100;
      return from < WASTE ? (turns ? 34 + hidden : 7) : 11;
    }
    if (from < WASTE) return turns ? 30 + hidden * 2 : n === s.up[from].length ? 9 : 14;
    // From the deck: best when it gives a covered column somewhere to go.
    const card = s.deck[at];
    let v = rank(card) === 12 ? 14 : 10 - (s.draw === 3 ? 0 : 1);
    for (let c = 0; c < 7; c++) if (s.up[c].length && s.down[c].length && fits(s.up[c][0], card)) v += 9 + s.down[c].length;
    return v;
  }

  /** Play a state to its end, quickly and a little at random, knowing every card. Returns how many got home. */
  function playOut(s, rng, noise = 7) {
    for (let k = 0; k < 400; k++) {
      if (won(s)) return 52;
      const list = steps(s);
      if (!list.length) break;
      let best = null, most = -Infinity;
      for (const step of list) {
        const v = rate(s, step) + rng() * noise;
        if (v > most) { most = v; best = step; }
      }
      take(s, best);
    }
    return s.home[0] + s.home[1] + s.home[2] + s.home[3];
  }

  /** The state with every card nobody has seen dealt out again at random. */
  function imagine(state, rng) {
    const s = copy(state), unknown = [];
    for (const c of s.down) unknown.push(...c);
    unknown.push(...s.deck.slice(s.seen));
    shuffle(unknown, rng);
    for (const c of s.down) for (let i = 0; i < c.length; i++) c[i] = unknown.pop();
    for (let i = s.seen; i < s.deck.length; i++) s.deck[i] = unknown.pop();
    return s;
  }

  /** The same for any two states a player couldn't tell apart in a way that matters. */
  const keyOf = (s) => s.up.map((u, c) => s.down[c].length + ":" + u.join()).join("|") + "#" + s.deck.length + "#" + s.home.join() + (s.draw === 3 ? "#" + s.waste : "");

  /**
   * What to do next. Call think(ms) as long as you like: it deals the unseen cards at random, over and over, and plays
   * each choice out. Then `choices` has them best first: { step, tries, wins, home }, where the step { from: DECK } means
   * turning cards to see what comes. `avoid` is a set of keyOf()s not to go back to.
   */
  function advisor(state, { rng = Math.random, avoid = null } = {}) {
    // In the part of the deck nobody has seen, only the waste's top card can be aimed for.
    const known = reach(state).filter((at) => at < state.seen), all = state.seen >= state.deck.length;
    const list = steps(state, all ? null : known.filter((at) => at === state.waste - 1));
    let choices = list.map((step) => ({ step }));
    if (!all) choices.push({ step: { from: DECK } });
    if (avoid) choices = choices.filter(({ step }) => { if (step.from === DECK) return true; const s = copy(state); take(s, step); return !avoid.has(keyOf(s)); });
    // A card that can go home for nothing does.
    const free = choices.find(({ step }) => step.from < WASTE && step.to >= HOME && safeHome(state, top(state, step.from)));
    if (free) choices = [free];
    for (const c of choices) Object.assign(c, { tries: 0, wins: 0, home: 0 });
    const worth = (c) => (c.tries ? (c.wins + 0.25 * (c.home / 52)) / c.tries : 0);
    let rounds = 0;
    return {
      choices,
      get rounds() { return rounds; },
      think(ms) {
        const until = performance.now() + ms;
        do {
          if (!choices.length) return;
          rounds++;
          const world = imagine(state, rng);
          // After a few rounds, only the ones still in the running get more tries.
          const best = Math.max(...choices.map(worth));
          for (const c of choices) {
            if (c.tries > 11 && worth(c) < best - 1.1 / Math.sqrt(c.tries) && rounds & 3) continue;
            const s = copy(world);
            if (c.step.from === DECK) act(s, c.step); else take(s, c.step);
            const home = playOut(s, rng);
            c.tries++;
            c.home += home;
            if (home === 52) c.wins++;
          }
        } while (performance.now() < until);
        choices.sort((a, b) => worth(b) - worth(a) || rate2(b) - rate2(a));
      },
    };
    function rate2(c) { return c.step.from === DECK ? 0 : rate(state, c.step); }
  }

  /** A way to win this deal, found by playing it out knowing every card: true, or false if none turned up. */
  function winnable(state, tries = 300, rng = randoms(7)) {
    for (let k = 0; k < tries; k++) if (playOut(copy(state), rng, 5 + (k % 5) * 4) === 52) return true;
    return false;
  }

  /** The single moves a step is made of: turning cards until its card is up, then moving it. */
  function spell(state, step) {
    if (step.from === DECK) return [{ from: DECK }];
    const out = [], s = copy(state);
    if (step.at >= 0) while (s.waste - 1 !== step.at) {
      if (out.length > 60) return null;
      out.push({ from: DECK });
      act(s, { from: DECK });
    }
    out.push({ from: step.from, to: step.to, n: step.n });
    return out;
  }

  /** Is this all 52 cards, each once, in a shape the game allows? */
  function isState(s) {
    const cards = (x) => Array.isArray(x) && x.every((c) => Number.isInteger(c) && c >= 0 && c < 52);
    if (!s || typeof s !== "object" || !Array.isArray(s.down) || s.down.length !== 7 || !s.down.every(cards) || !Array.isArray(s.up) || s.up.length !== 7 || !s.up.every(cards) || !cards(s.deck)) return false;
    if (![1, 3].includes(s.draw) || !Number.isInteger(s.waste) || s.waste < 0 || s.waste > s.deck.length || !Number.isInteger(s.seen) || s.seen < s.waste || s.seen > s.deck.length) return false;
    if (!Array.isArray(s.home) || s.home.length !== 4 || !s.home.every((n) => Number.isInteger(n) && n >= 0 && n < 14)) return false;
    if (s.up.some((u, c) => (!u.length && s.down[c].length) || u.some((card, i) => i && !fits(card, u[i - 1])))) return false;
    const all = [...s.down.flat(), ...s.up.flat(), ...s.deck];
    s.home.forEach((n, k) => { for (let r = 0; r < n; r++) all.push(r * 4 + k); });
    return all.length === 52 && new Set(all).size === 52;
  }

  const Klondike = { SUITS, RANKS, WASTE, HOME, DECK, deal, copy, rank, suit, red, face, nameOf, fits, top, legal, apply, act, moves, won, safeHome, homeMove, reach, steps, take, playOut, imagine, keyOf, advisor, winnable, spell, isState, randoms, shuffle };
  if (typeof module !== "undefined" && module.exports) module.exports = Klondike;
  else root.Klondike = Klondike;
})(typeof window !== "undefined" ? window : globalThis);
