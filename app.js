/* Klondike: the page. The rules and the advice are in klondike.js. */
(() => {
  "use strict";
  const K = window.Klondike;
  const { WASTE, HOME, DECK } = K;
  const STORAGE_KEY = "klondike";
  const THINK = 260; // milliseconds to think about a move
  const $ = (id) => document.getElementById(id);
  const boardEl = $("board");
  const rate = () => window.AnimationSpeed?.rate() ?? 1;
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  const newGame = (number, draw) => ({ number, now: K.deal(number, draw), moves: 0 });

  /** A deal number: any, or one that's known to have a way to win. */
  function randomNumber(draw) {
    for (let k = 0; ; k++) {
      const number = 1 + Math.floor(Math.random() * 1000000);
      if (!fair || k > 40 || K.winnable(K.deal(number, draw), 120)) return number;
    }
  }

  /** A saved game made safe, or null. */
  function normalize(s) {
    if (!s || typeof s !== "object" || !K.isState(s.now) || !(Number.isInteger(s.number) && s.number > 0)) return null;
    return { number: s.number, now: s.now, moves: Number.isInteger(s.moves) && s.moves >= 0 ? s.moves : 0 };
  }

  const saved = Playset.store.read(STORAGE_KEY) || {};
  let fair = saved.fair !== false;   // only deals that can be won
  let again = saved.again === true;  // Auto deals another when this one's over
  let hints = saved.hints !== false; // show the best move
  let game = normalize(saved.game) || newGame(randomNumber(1), 1);
  let history = Playset.store.history(400, saved.history, normalize);
  let picked = null;                 // { from, n }
  let plan = null;                   // the single moves to make next, or null while it's thinking
  let odds = null;                   // { wins, tries } for the plan
  let goal = -1;                     // the card in the stock the plan is on its way to
  let been = new Set();              // where this game has been, so the advice doesn't go around in circles
  let tally = { won: 0, played: 0 }; // Auto's games since the page opened

  function save() {
    Playset.store.write(STORAGE_KEY, { game, history: history.list, fair, again, hints }, { shrink: () => history.halve() });
  }

  /* ---------- the advice ---------- */

  let thinking = 0;
  function think() {
    clearTimeout(thinking);
    plan = odds = null;
    goal = -1;
    if (K.won(game.now)) { plan = []; return; }
    const mind = K.advisor(game.now, { avoid: been });
    let left = THINK;
    const go = () => {
      const start = performance.now();
      mind.think(14);
      left -= performance.now() - start;
      if (left > 0 && mind.choices.length > 1 && mind.rounds < 1200) { thinking = setTimeout(go, 0); return; }
      thinking = 0;
      const c = mind.choices[0];
      plan = (c && K.spell(game.now, c.step)) || [];
      if (c && c.step.at >= 0 && plan.length > 1) goal = game.now.deck[c.step.at];
      odds = c && c.tries > 20 ? { wins: c.wins, tries: c.tries } : null;
      render();
    };
    thinking = setTimeout(go, 0);
  }
  const over = () => K.won(game.now) || (plan !== null && !plan.length);

  /* ---------- moving ---------- */

  /** Make some moves, one after another. `rest` is what's left of the plan after them, if they're on it. */
  function play(list, rest = null, origin = null) {
    if (!list.length) return 0;
    history.push(game);
    picked = null;
    been.add(K.keyOf(game.now));
    let now = game.now;
    const flights = []; // [{ cards, at }]: what moves, and in which turn
    list.forEach((move, k) => {
      let cards;
      if (move.from === DECK) cards = now.waste === now.deck.length ? [] : now.deck.slice(now.waste, now.waste + now.draw);
      else cards = move.from < WASTE ? now.up[move.from].slice(-move.n) : [K.top(now, move.from)];
      flights.push({ cards, at: k });
      now = K.apply(now, move);
    });
    game = { ...game, now, moves: game.moves + list.length };
    save();
    if (rest && rest.length) plan = rest; else think();
    const time = render({ flights, origin });
    if (K.won(now)) celebrate(time);
    return time;
  }

  /** What follows by itself: cards that can go home for nothing, and once everything's face up, all the rest. */
  function follow(state) {
    const list = [];
    let now = state;
    for (;;) {
      let m = K.homeMove(now);
      if (!m && !now.deck.length && now.down.every((c) => !c.length)) m = K.moves(now).find((x) => x.from < WASTE && x.to >= HOME);
      if (!m) return list;
      list.push(m);
      now = K.apply(now, m);
    }
  }

  function make(move, origin) {
    if (!K.legal(game.now, move)) return false;
    play([move, ...(move.from === DECK ? [] : follow(K.apply(game.now, move)))], null, origin);
    return true;
  }

  function best() {
    if (!plan || !plan.length) return 0;
    const [move, ...rest] = plan;
    return play([move, ...(rest.length || move.from === DECK ? [] : follow(K.apply(game.now, move)))], rest);
  }

  let ready = 0; // when the cards have settled, and Auto may go on
  let counted = false;
  const nextDeal = () => { ready = performance.now() + deal(newGame(randomNumber(game.now.draw), game.now.draw)) + 250; };
  const auto = Playset.autoplay($("auto"), {
    rate,
    step() {
      const left = ready - performance.now();
      if (left > 0) return left * rate();
      if (over()) { count(); return undefined; }
      if (!plan) return 40;
      const time = best() * rate() + 60; // (the time it takes comes back at the speed it plays)
      if (over()) count();
      return time;
    },
    again: () => again && over(),
    restart: nextDeal,
    pause: 3000,
    onChange(on) {
      if (on && over()) {
        if (performance.now() >= ready) nextDeal();
        return;
      }
      picked = null;
      render();
    },
  });
  function count() {
    if (counted) return;
    counted = true;
    tally.played++;
    if (K.won(game.now)) tally.won++;
    renderText();
  }

  function deal(next, keep = false) {
    picked = null;
    if (keep) history.push(game); else history = Playset.store.history(400);
    game = next;
    counted = false;
    been = new Set();
    save();
    think();
    return render({ dealt: true });
  }
  /** A deal of the player's choosing. */
  function start(next, keep) {
    auto.stop();
    return deal(next, keep);
  }

  /* ---------- drawing ---------- */

  const PLACES = [];
  for (let k = 0; k <= DECK; k++) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "place" + (k === DECK ? " stock" : k >= HOME ? " home" : k === WASTE ? " waste" : "");
    el.style.setProperty("--x", k < WASTE ? k : k === WASTE ? 1 : k === DECK ? 0 : k - HOME + 3);
    el.style.setProperty("--y", k < WASTE ? 1 : 0);
    if (k >= HOME && k < DECK) el.textContent = K.SUITS[k - HOME];
    if (k === DECK) el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12a7 7 0 1 0 2.2-5.1" /><path d="M7.5 2.8v4.4h4.4" /></svg>';
    el.dataset.place = k;
    boardEl.append(el);
    PLACES.push(el);
  }
  const CARDS = Array.from({ length: 52 }, (_, c) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "card" + (K.red(c) ? " red" : "");
    el.innerHTML = `<span class="corner">${K.RANKS[K.rank(c)]}<i>${K.SUITS[K.suit(c)]}</i></span><span class="big" aria-hidden="true">${K.SUITS[K.suit(c)]}</span>`;
    el.dataset.card = c;
    boardEl.append(el);
    return el;
  });

  let where = []; // for each card: { place, i, n }: where it is, how far up, and how many come with it
  let moving = [];
  const stopMoving = () => { moving.forEach((a) => a.cancel()); moving = []; };
  const ROOM = 9.5; // strips a column can show before its cards close up
  const HIDDEN = 0.42; // a face-down card's strip, next to a face-up one's

  function layout(s) {
    where = Array(52).fill(null);
    for (let place = 0; place < 7; place++) {
      const d = s.down[place], u = s.up[place], long = d.length * HIDDEN + Math.max(0, u.length - 1), squeeze = Math.min(1, ROOM / Math.max(1, long));
      d.forEach((c, i) => { where[c] = { place, i, x: place, y: i * HIDDEN * squeeze, top: 1, n: 0, back: true }; });
      u.forEach((c, i) => { where[c] = { place, i: d.length + i, x: place, y: (d.length * HIDDEN + i) * squeeze, top: 1, n: u.length - i, last: i === u.length - 1 }; });
    }
    // The waste shows its last three, spread out. The stock shows one card's back for all of them.
    const fan = Math.min(3, s.waste);
    s.deck.forEach((c, i) => {
      if (i < s.waste) { const k = Math.max(0, i - (s.waste - fan)); where[c] = { place: WASTE, i, x: 1 + k * 0.34, y: 0, top: 0, n: i === s.waste - 1 ? 1 : 0, last: i === s.waste - 1 }; }
      else where[c] = { place: DECK, i: s.deck.length - i, x: 0, y: 0, top: 0, n: 0, back: true, buried: i > s.waste, last: i === s.waste };
    });
    s.home.forEach((n, k) => { for (let r = 0; r < n; r++) where[r * 4 + k] = { place: HOME + k, i: r, x: 3 + k, y: 0, top: 0, n: r === n - 1 ? 1 : 0, last: r === n - 1 }; });
  }

  /** Draw it all; returns how long the moves take to show, in milliseconds. */
  function render({ flights = null, origin = null, dealt = false } = {}) {
    const state = game.now, animate = (flights || dealt) && !still() && !document.hidden;
    const stock = PLACES[DECK].getBoundingClientRect();
    const before = animate ? CARDS.map((el, c) => (origin && origin[c].width ? origin[c] : el.hidden ? stock : el.getBoundingClientRect())) : null;
    const wasBack = CARDS.map((el) => el.classList.contains("back"));
    if (flights || dealt) stopMoving();
    layout(state);
    const showing = hints && plan && plan.length && !picked && !auto?.on ? plan[0] : null;
    CARDS.forEach((el, c) => {
      const w = where[c];
      el.hidden = !!w.buried;
      el.classList.toggle("deep", w.place >= WASTE && !w.last); // (one shadow for the pile, not one for each card)
      el.style.setProperty("--x", w.x);
      el.style.setProperty("--y", w.top);
      el.style.setProperty("--strip", w.y);
      el.style.zIndex = w.i + 1;
      const on = picked && w.place === picked.from && w.n && w.n <= picked.n;
      el.classList.toggle("back", !!w.back);
      el.classList.toggle("picked", !!on);
      el.classList.toggle("free", w.n > 0);
      el.disabled = (!!w.back && w.place !== DECK) || (w.place >= WASTE && w.place < DECK && !w.last);
      el.setAttribute("aria-label", w.place === DECK ? `Stock, ${state.deck.length - state.waste} left. Turn ${state.draw === 1 ? "one" : "three"}` : w.back ? "Face-down card" : `${K.nameOf(c)}, ${placeName(w.place)}${on ? ", picked up" : ""}`);
      el.classList.remove("can", "goal");
      el.classList.toggle("best", !!showing && (showing.from === DECK ? w.place === DECK && w.last : w.place === showing.from && w.n > 0 && w.n <= showing.n));
    });
    PLACES.forEach((el, k) => {
      const card = CARDS.find((_, c) => where[c].place === k && where[c].last), empty = !card;
      const can = !!picked && k !== WASTE && k !== DECK && K.legal(state, { from: picked.from, to: k, n: picked.n }), goalHere = !!showing && showing.to === k;
      (card || el).classList.toggle("can", can);
      (card || el).classList.toggle("goal", goalHere);
      if (card) el.classList.remove("can", "goal");
      el.classList.toggle("best", k === DECK && empty && showing?.from === DECK);
      el.disabled = !empty || k === WASTE || (k === DECK && !K.legal(state, { from: DECK }));
      el.setAttribute("aria-label", k === DECK ? (state.deck.length ? "Stock, empty. Turn the waste back over" : "Stock, empty") : `${placeName(k)}, empty${can ? ", move here" : ""}`);
    });
    renderText();
    if (!animate) return 0;

    const zoom = boardEl.offsetWidth ? boardEl.getBoundingClientRect().width / boardEl.offsetWidth : 1;
    const time = 240 / rate(), gap = 85 / rate();
    if (dealt) {
      state.up.forEach((_, col) => [...state.down[col], ...state.up[col]].forEach((c, i) => {
        const b = CARDS[c].getBoundingClientRect();
        moving.push(CARDS[c].animate([{ transform: `translate(${(stock.left - b.left) / zoom}px, ${(stock.top - b.top) / zoom}px)` }, { transform: "none" }], { duration: time, delay: ((i * 7 + col) * 14) / rate(), easing: "ease-out", fill: "backwards" }));
      }));
      return time + (49 * 14) / rate();
    }
    const start = (at) => (at ? time * 0.6 + (at - 1) * gap : 0);
    const flown = new Set();
    flights.forEach(({ cards, at }) => cards.forEach((c, k) => {
      if (flown.has(c)) return;
      flown.add(c);
      const el = CARDS[c], a = before[c], b = el.getBoundingClientRect();
      const x = (a.left - b.left) / zoom, y = (a.top - b.top) / zoom;
      if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) return;
      moving.push(el.animate([{ transform: `translate(${x}px, ${y}px)`, zIndex: 100 + at * 13 + k }, { transform: "none", zIndex: 100 + at * 13 + k }], { duration: time, delay: start(at), easing: "ease-in-out", fill: "backwards" }));
    }));
    const last = start(flights.length - 1);
    // The cards that turned over where they lie, and the waste closing up or spreading out.
    CARDS.forEach((el, c) => {
      if (flown.has(c) || el.hidden || el.classList.contains("back")) return;
      if (wasBack[c]) moving.push(el.animate([{ transform: "scaleX(0)" }, { transform: "none" }], { duration: time * 0.7, delay: time * 0.6, easing: "ease-out", fill: "backwards" }));
      else if (where[c].place === WASTE) {
        const x = (before[c].left - el.getBoundingClientRect().left) / zoom;
        if (Math.abs(x) > 0.5) moving.push(el.animate([{ transform: `translate(${x}px, 0)` }, { transform: "none" }], { duration: time * 0.7, easing: "ease-out" }));
      }
    });
    return time * 1.3 + last;
  }

  /** Won: every card leaps off its pile and comes back. */
  function celebrate(after) {
    if (still() || document.hidden) return;
    const w = boardEl.offsetWidth, h = boardEl.offsetHeight;
    CARDS.forEach((el, c) => {
      const order = (12 - K.rank(c)) * 4 + K.suit(c), x = (Math.random() - 0.65) * w * 0.9, spin = (Math.random() - 0.5) * 300;
      moving.push(el.animate([
        { transform: "none", zIndex: 60 + order, easing: "cubic-bezier(.2,.6,.4,1)" },
        { transform: `translate(${x * 0.5}px, ${h * 0.12}px) rotate(${spin * 0.4}deg)`, zIndex: 60 + order, offset: 0.25, easing: "cubic-bezier(.6,0,.9,.6)" },
        { transform: `translate(${x}px, ${h * 0.72}px) rotate(${spin}deg)`, zIndex: 60 + order, offset: 0.6, easing: "ease-in-out" },
        { transform: "none", zIndex: 60 + order },
      ], { duration: 1500, delay: after + order * 28 }));
    });
  }

  const placeName = (k) => (k === WASTE ? "waste" : k >= HOME ? `home for ${["clubs", "diamonds", "hearts", "spades"][k - HOME]}` : `column ${k + 1}`);

  function moveText(s, { from, to, n }) {
    if (from === DECK) return s.waste === s.deck.length ? "Turn the waste over" : s.draw === 1 ? "Turn a card" : "Turn three cards";
    const card = from < WASTE ? s.up[from].at(-n) : K.top(s, from), under = to < WASTE ? K.top(s, to) : -1;
    const what = K.face(card) + (n > 1 ? ` and ${n - 1} more` : "");
    return to >= HOME ? `${what} home` : under >= 0 ? `${what} onto ${K.face(under)}` : `${what} to the empty column`;
  }

  function renderText() {
    const s = game.now, done = K.won(s), move = plan && plan[0], stuck = !done && plan && !plan.length, quiet = !hints && !auto?.on;
    $("status").setAttribute("aria-live", auto?.on ? "off" : "polite");
    $("status").textContent = done ? `Won in ${game.moves} moves!` : `Deal ${game.number}${auto?.on && tally.played ? ` · Auto won ${tally.won} of ${tally.played}` : ""}`;
    const chance = odds && `It won ${odds.wins ? `${Math.max(1, Math.round((odds.wins / odds.tries) * 100))}%` : "none"} of its quick tries from here.`;
    $("hint").textContent = done ? (tally.played > 1 ? `Every card is home. Auto has won ${tally.won} of ${tally.played}.` : "Every card is home.")
      : quiet ? (game.moves ? `${game.moves} ${game.moves === 1 ? "move" : "moves"} so far.` : "Every suit goes home, from the ace up to the king.")
      : stuck ? "I can't see a move that gets anywhere. Undo, or try another deal."
        : goal >= 0 && move?.from === DECK ? `Heading for the ${K.face(goal)} in the stock.`
          : chance || (plan ? "This one's free." : "Thinking…");
    $("best").hidden = !hints;
    $("best").disabled = !move || !!auto?.on;
    $("best").textContent = done ? "Done" : move ? moveText(s, move) : stuck ? "No good move" : "Thinking…";
    $("undo").disabled = !history.canUndo();
    $("restart").disabled = !game.moves;
    if (document.activeElement !== $("number")) $("number").value = game.number;
    $("draw").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.draw === s.draw)));
    $("again").checked = again;
    $("fair").checked = fair;
    $("hints").checked = hints;
  }

  /* ---------- playing by hand ---------- */

  function turn() {
    auto.stop();
    const next = plan && plan[0]?.from === DECK ? plan.slice(1) : null; // still on the way to where the advice was going
    if (!K.legal(game.now, { from: DECK })) return;
    play([{ from: DECK }], next);
  }

  /** Pick up a card, with the ones on it; the same one again sends it where it's most use. */
  function tapCard(c) {
    const w = where[c];
    if (w.place === DECK) return turn();
    auto.stop();
    if (picked) {
      if (w.place === picked.from && w.n === picked.n) return sendAway();
      if (w.place !== WASTE && make({ from: picked.from, to: w.place, n: picked.n })) return;
    }
    picked = w.n ? { from: w.place, n: w.n } : null;
    render();
  }

  function tapPlace(k) {
    if (k === DECK) return turn();
    if (!picked) return;
    if (!make({ from: picked.from, to: k, n: picked.n })) { picked = null; render(); }
  }

  function sendAway() {
    const { from, n } = picked, s = game.now, tries = [];
    if (hints && plan && plan[0] && plan[0].from === from && plan[0].n === n) tries.push(plan[0].to);
    const card = from < WASTE ? s.up[from].at(-n) : K.top(s, from);
    tries.push(HOME + K.suit(card));
    for (let k = 0; k < 7; k++) if (s.up[k].length) tries.push(k);
    if (from >= WASTE || s.down[from].length || n < s.up[from].length) for (let k = 0; k < 7; k++) if (!s.up[k].length) tries.push(k);
    for (const to of tries) if (make({ from, to, n })) return;
    picked = null;
    render();
  }

  // Dragging: the cards follow the finger, and land on the nearest place that will have them.
  let drag = null, dragged = false;
  boardEl.addEventListener("pointerdown", (e) => {
    dragged = false;
    const el = e.target.closest(".card"), w = el && where[+el.dataset.card];
    if (!w || !w.n || e.button) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: w.place, n: w.n, cards: null };
  });
  boardEl.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.cards) {
      if (Math.hypot(dx, dy) < 6) return;
      const from = drag.from, wasOn = auto.on;
      auto.stop();
      if (wasOn && !CARDS.some((_, c) => where[c].place === from && where[c].n === drag.n)) { drag = null; return; } // (Auto moved it meanwhile)
      picked = { from: drag.from, n: drag.n };
      stopMoving();
      render();
      drag.cards = CARDS.filter((_, c) => where[c].place === drag.from && where[c].n && where[c].n <= drag.n);
      drag.zoom = boardEl.getBoundingClientRect().width / boardEl.offsetWidth;
      boardEl.setPointerCapture(e.pointerId);
      dragged = true;
    }
    drag.cards.forEach((el) => { el.style.transform = `translate(${dx / drag.zoom}px, ${dy / drag.zoom}px)`; el.classList.add("held"); });
  });
  function drop(e, land) {
    if (!drag || e.pointerId !== drag.id) return;
    const { cards, from, n } = drag;
    drag = null;
    if (!cards) return;
    const origin = CARDS.map((el) => el.getBoundingClientRect()), first = cards.reduce((a, b) => (where[+a.dataset.card].i < where[+b.dataset.card].i ? a : b)).getBoundingClientRect();
    cards.forEach((el) => { el.style.transform = ""; el.classList.remove("held"); });
    picked = null;
    if (land) {
      const x = first.left + first.width / 2, y = first.top + first.height / 2;
      const spots = PLACES.map((el, k) => ({ k, r: el.getBoundingClientRect() }))
        .filter(({ k }) => k !== from && K.legal(game.now, { from, to: k, n }))
        .map(({ k, r }) => ({ k, d: Math.abs(x - r.left - r.width / 2) / r.width + (k >= HOME ? Math.max(0, y - r.bottom) : Math.max(0, r.top - y)) / r.height }))
        .sort((a, b) => a.d - b.d);
      if (spots.length && spots[0].d < 0.9 && make({ from, to: spots[0].k, n }, origin)) return;
    }
    render({ flights: [{ cards: cards.map((el) => +el.dataset.card), at: 0 }], origin }); // back where it was
  }
  boardEl.addEventListener("pointerup", (e) => drop(e, true));
  boardEl.addEventListener("pointercancel", (e) => drop(e, false));

  boardEl.addEventListener("click", (e) => {
    if (dragged) { dragged = false; return; }
    const card = e.target.closest(".card"), place = e.target.closest(".place");
    if (card) tapCard(+card.dataset.card);
    else if (place) tapPlace(+place.dataset.place);
  });

  /** Arrow keys go to the nearest card or place that way. */
  const DIRS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  boardEl.addEventListener("keydown", (e) => {
    const dir = DIRS[e.key], from = e.target.closest("button");
    if (!dir || !from || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top]; };
    const [x, y] = mid(from);
    let to = null, least = Infinity;
    for (const el of [...CARDS, ...PLACES]) {
      if (el === from || el.hidden || el.disabled) continue;
      const [a, b] = mid(el), along = (a - x) * dir[0] + (b - y) * dir[1], aside = Math.abs(dir[0] ? b - y : a - x);
      if (along > 2 && along + aside * 3 < least) { to = el; least = along + aside * 3; }
    }
    if (to) to.focus();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.querySelector("dialog[open]") && picked) { picked = null; render(); }
  });

  /* ---------- the rest of the page ---------- */

  $("best").addEventListener("click", best);
  $("undo").addEventListener("click", () => {
    if (!history.canUndo()) return;
    auto.stop();
    game = history.undo();
    picked = null;
    been = new Set();
    counted = false;
    stopMoving();
    save();
    think();
    render();
  });
  $("restart").addEventListener("click", () => start(newGame(game.number, game.now.draw), true));
  $("new").addEventListener("click", () => { const on = auto.on; auto.stop(); nextDeal(); if (on) auto.start(); });
  $("draw").addEventListener("click", (e) => {
    const b = e.target.closest("[data-draw]");
    if (b && +b.dataset.draw !== game.now.draw) start(newGame(game.moves || fair ? randomNumber(+b.dataset.draw) : game.number, +b.dataset.draw), true);
  });
  const goTo = () => {
    const n = Math.floor(+$("number").value);
    if (n >= 1 && n <= 9999999 && n !== game.number) start(newGame(n, game.now.draw));
    else renderText();
  };
  $("number").addEventListener("change", goTo);
  $("number").addEventListener("keydown", (e) => { if (e.key === "Enter") $("number").blur(); });
  $("again").addEventListener("change", (e) => { again = e.target.checked; save(); });
  $("fair").addEventListener("change", (e) => { fair = e.target.checked; save(); });
  $("hints").addEventListener("change", (e) => { hints = e.target.checked; save(); render(); });

  window.KlondikeApp = { get game() { return game; }, get plan() { return plan; }, get where() { return where; }, get tally() { return tally; }, start, newGame, best, auto, make };
  think();
  render();
})();
