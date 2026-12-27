/* =====================================================================
   GIRAPAROLA ENGINE (requires phrases.js loaded beforehand)
   1. Constants & utilities
   2. Web Audio synthesizer
   3. Global game state
   4. Board layout, puzzle picker & crossword generator
   5. Show progression & phase starters
   6. Letter guessing, turns, Jolly & Mystery wedge
   7. Solving, buzzers, toss-up, crossword & grand finale
   8. Unified 1-second clock
   9. Screen & component renderers
   10. Setup lobby, intro, options modal & ending screen
   11. Canvas wheel drawing, spin animation & confetti
   12. Phone controller sync (server.py)
   13. Keyboard shortcuts & boot
   ===================================================================== */

/* ---------- 1. Constants & utilities ---------- */
const COLS = 14, ROWS = 4;                  // Puzzle board dimensions
const VOW = "AEIOU";                        // Vowels (cost money during normal rounds)
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"; // Full keyboard alphabet
const FREE = [..."RSTLNE"];                 // Free letters gifted in the Grand Finale
const PC = ["#ff5d52", "#ffc83d", "#46d6a5", "#5ab4ff", "#d58bff", "#ff9f43"]; // Up to 6 player colors

// The 24 wedges on the wheel in clockwise order
const W = [
  500, 200, 700, "BANCAROTTA", 300, 600, "PASSA", 100,
  800, "EXPRESS", 400, 200, 1000, "JOLLY", 500, 300,
  "BANCAROTTA", 600, "MISTERO", 400, 700, "PASSA", "PREMIO", 500
];

const $ = s => document.querySelector(s);
const app = $("#app");

// Escape user-provided text before inserting into HTML template strings
const E = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const fmt = n => n.toLocaleString("it-IT") + " €";
const base = c => c.normalize("NFD")[0].toUpperCase();
const clean = s => [...String(s).normalize("NFD").toUpperCase()].filter(c => c >= "A" && c <= "Z").join("");
const rnd = a => a[Math.random() * a.length | 0];
const shuffle = a => [...a].sort(() => Math.random() - .5);
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

/* ---------- 2. Web Audio synthesizer ---------- */
let ac, mute = false;

function tone(f, d = .1, t = 0, type = "triangle", v = .15) {
  if (mute) return;
  try {
    ac = ac || new AudioContext();
    ac.resume();
    const o = ac.createOscillator(), g = ac.createGain();
    const s = ac.currentTime + t;
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(v, s);
    g.gain.exponentialRampToValueAtTime(.001, s + d);
    o.connect(g).connect(ac.destination);
    o.start(s);
    o.stop(s + d);
  } catch (e) {}
}

const snd = {
  tick: () => tone(900, .03, 0, "square", .05),
  ding: i => tone(880 + i * 40, .35, i * .25),
  bad: () => tone(130, .6, 0, "sawtooth", .2),
  buzz: () => tone(440, .25, 0, "square"),
  win: () => [392, 494, 587, 784, 659, 784, 988].forEach((f, i) => tone(f, .3, i * .13)),
  crac: () => [400, 300, 200, 100].forEach((f, i) => tone(f, .25, i * .18, "sawtooth"))
};

/* ---------- 3. Global game state ---------- */
let paused = false, G = null, R = null, names = [], angle = 0, net = null, hostGen = 0;

const VOWEL = () => (G && G.vow) || 500;
const preset = h => ({ hard: h, secs: h ? 30 : 0, fin: h ? 10 : 15, buzzs: h ? 20 : 30 });

/* ---------- 4. Board layout, puzzle picker & crossword generator ---------- */
function layout(text) {
  const L = [""];
  for (const w of text.split(" ")) {
    const l = L[L.length - 1];
    if (w.length > COLS) return null;
    if (!l) L[L.length - 1] = w;
    else if (l.length + 1 + w.length <= COLS) L[L.length - 1] = l + " " + w;
    else L.push(w);
  }
  return L.length <= ROWS ? L : null;
}

function pick(kind) {
  let used = load("gp_used") || [];
  const all = [];

  if (kind === "mondo") {
    MONDO.forEach(p => all.push(["In giro per il mondo", p]));
  } else {
    G.custom.forEach(c => all.push(c));
    for (const k in BANK) BANK[k].forEach(p => all.push([k, p]));
  }

  const ok = all.filter(x => layout(x[1].toUpperCase()));
  let free = ok.filter(x => !used.includes(x[1]));

  if (!free.length) {
    used = used.filter(u => !ok.some(x => x[1] === u));
    free = ok;
  }

  const own = free.filter(x => G.custom.some(c => c[1] === x[1]));
  let c = own.length && Math.random() < .6 ? own : free;

  if (G.hard && kind !== "mondo") {
    const h = c.filter(x => clean(x[1]).length >= 18);
    if (h.length) c = h;
  }

  const p = rnd(c);
  used.push(p[1]);
  save("gp_used", used);
  return { cat: p[0], text: p[1] };
}

const puzzle = k => ({
  ...pick(k),
  shown: new Set(),
  fresh: new Set(),
  called: new Set()
});

function crossword(list) {
  let best = null;
  for (let tries = 0; tries < 300; tries++) {
    const words = shuffle(list).slice(0, 6);
    const cells = {}, placed = [];

    const fits = (w, x, y, h) => {
      const dx = h ? 1 : 0, dy = h ? 0 : 1;
      if (cells[[x - dx, y - dy]] || cells[[x + dx * w.length, y + dy * w.length]]) return false;
      let cross = 0;
      for (let i = 0; i < w.length; i++) {
        const a = x + dx * i, b = y + dy * i, c = cells[[a, b]];
        if (c) {
          if (c !== w[i]) return false;
          cross++;
        } else if (cells[[a + dy, b + dx]] || cells[[a - dy, b - dx]]) {
          return false;
        }
      }
      if (placed.length && cross !== 1) return false;
      const xs = [], ys = [];
      for (const k in cells) {
        const [a, b] = k.split(",").map(Number);
        xs.push(a); ys.push(b);
      }
      xs.push(x, x + dx * (w.length - 1));
      ys.push(y, y + dy * (w.length - 1));
      return Math.max(...xs) - Math.min(...xs) < 14 && Math.max(...ys) - Math.min(...ys) < 10;
    };

    const put = (w, x, y, h) => {
      const keys = [...w].map((c, i) => {
        const k = [x + (h ? i : 0), y + (h ? 0 : i)] + "";
        cells[k] = c;
        return k;
      });
      placed.push({ w, h, keys, done: false });
    };

    put(words[0], 0, 0, true);
    for (const w of words.slice(1)) {
      const opts = [];
      for (const p of placed) {
        p.keys.forEach(k => {
          const [a, b] = k.split(",").map(Number);
          [...w].forEach((c, i) => {
            if (c !== cells[k]) return;
            const h = !p.h, x = h ? a - i : a, y = h ? b : b - i;
            if (fits(w, x, y, h)) opts.push([x, y, h]);
          });
        });
      }
      if (opts.length) put(w, ...rnd(opts));
    }

    if (!best || placed.length > best.words.length) best = { cells, words: placed };
    if (placed.length >= 5 || (tries > 250 && placed.length >= 3)) return { cells, words: placed };
  }
  return best;
}

/* ---------- 5. Show progression & phase starters ---------- */
function go(next) {
  G.first = G.first || 0;
  G.next = next;
  save("gp_game", G);
  const handlers = {
    toss: startToss,
    round: startRound,
    cross: startCross,
    speed: startSpeed,
    final: startFinal,
    end: ending
  };
  (handlers[next] || startToss)();
}

function after() {
  if (!G.crossDone && G.r >= (G.n ? Math.ceil(G.n / 2) : 2)) return "cross";
  return G.n && G.r >= G.n ? "speed" : "round";
}

function advance(next) {
  if (next === "round") G.r++;
  go(next);
}

function endBoard(msg, label, next, opts = {}) {
  R.over = true;
  R.all = true;
  R.solving = null;
  R.msg = msg;
  R.nextLabel = label;

  G.next = next;
  const keep = G.r;
  if (next === "round" && !opts.keepRound) G.r++;
  save("gp_game", G);
  G.r = keep;

  R.next = () => {
    if (next === "end") ending();
    else if (opts.keepRound) go(next);
    else advance(next);
  };
  render();
}

const LABEL = {
  round: "Prossima manche",
  cross: "Al cruciverba",
  speed: "All'ultimo giro",
  final: "Al gran finale"
};

function startToss() {
  G.p.forEach(p => p.pot = 0);
  R = {
    ...puzzle("mondo"),
    mode: "toss",
    turn: -1,
    locked: new Set(),
    solving: null,
    ticks: 0,
    msg: "Il giro del mondo: prenotati! In palio 500 € e il primo turno."
  };
  render();
}

function startRound() {
  G.p.forEach(p => p.pot = 0);
  const turn = (G.first + G.r - 1) % G.p.length;
  R = {
    ...puzzle(),
    mode: "round",
    turn,
    step: "choose",
    solving: null,
    express: false,
    msg: `Tocca a ${G.p[turn].n}: gira la ruota!`
  };
  render();
}

function startCross() {
  const cat = rnd(Object.keys(CRUCI));
  G.crossDone = true;
  G.p.forEach(p => p.pot = 0);
  R = {
    ...crossword(CRUCI[cat]),
    mode: "cross",
    cat: "Cruciverba: " + cat,
    text: "",
    shown: new Set(),
    fresh: new Set(),
    called: new Set(),
    turn: -1,
    locked: new Set(),
    solving: null,
    ticks: 0,
    msg: "Prenotati e scrivi una parola: ognuna vale 500 €."
  };
  render();
}

function startSpeed() {
  G.p.forEach(p => p.pot = 0);
  R = {
    ...puzzle(),
    mode: "speed",
    turn: (G.first + G.r) % G.p.length,
    step: "host",
    solving: null,
    msg: "Ultimo giro! La ruota la gira il conduttore."
  };
  render();
}

function startFinal() {
  G.p.forEach(p => p.pot = 0);
  const max = Math.max(...G.p.map(p => p.tot));
  const top = G.p.map((p, i) => i).filter(i => G.p[i].tot === max);
  const i = rnd(top);
  R = {
    ...puzzle(),
    mode: "final",
    phase: "env",
    turn: i,
    sel: [],
    env: shuffle([5000, 10000, 15000, 20000, 30000, 50000, 100000, 200000]),
    msg: `${G.p[i].n} è in finale${top.length > 1 ? " (spareggio a sorte)" : ""}! Scegli una busta.`
  };
  snd.win();
  render();
}

/* ---------- 6. Letter guessing, turns, Jolly & Mystery wedge ---------- */
const letters = () => [...R.text].map(base).filter(c => c >= "A" && c <= "Z");
const left = v => letters().some(c => VOW.includes(c) === v && !R.shown.has(c));

function reveal(l) {
  const n = R.shown.has(l) ? 0 : letters().filter(c => c === l).length;
  R.shown.add(l);
  R.fresh.add(l);
  for (let i = 0; i < Math.min(n, 6); i++) snd.ding(i);
  return n;
}

function nextTurn(why) {
  R.turn = (R.turn + 1) % G.p.length;
  R.step = R.mode === "speed" ? "letter" : "choose";
  R.express = false;
  R.solving = null;
  R.msg = `${why} Tocca a ${G.p[R.turn].n}.`;
  R.key = null;
  render();
}

function fail(why) {
  const p = G.p[R.turn];
  snd.bad();
  if (R.mode === "round" && p.jolly) {
    p.jolly--;
    R.step = "choose";
    R.express = false;
    R.solving = null;
    R.msg = `${why} Il Jolly ti salva: giochi ancora!`;
    R.key = null;
    render();
  } else {
    nextTurn(why);
  }
}

function canLetter(l) {
  if (!R || R.over || R.busy || R.solving != null) return false;
  const v = VOW.includes(l);

  if (R.mode === "final") {
    if (R.phase !== "pick" || FREE.includes(l)) return false;
    return R.sel.includes(l) || R.sel.filter(x => VOW.includes(x) === v).length < (v ? 1 : 3);
  }

  if (!G.hard && (R.mode === "round" || R.mode === "speed") && R.called.has(l)) return false;
  if (R.mode === "speed") return R.step === "letter" && (v ? !left(false) : true);
  if (R.mode !== "round") return false;

  const p = G.p[R.turn];
  return v
    ? (R.step === "choose" || R.express) && p.pot >= VOWEL()
    : R.step === "letter";
}

function guess(l) {
  if (!canLetter(l)) return;

  if (R.mode === "final") {
    const i = R.sel.indexOf(l);
    if (i >= 0) R.sel.splice(i, 1);
    else R.sel.push(l);
    render();
    return;
  }

  const p = G.p[R.turn];
  const v = VOW.includes(l);
  const again = R.called.has(l);
  R.called.add(l);

  if (R.mode === "speed") {
    const n = reveal(l);
    if (!n) { fail(again ? `La ${l} era già uscita!` : `Nessuna ${l}.`); return; }
    if (!v) p.pot += R.value * n;
    R.step = "window";
    R.left = 10;
    R.msg = `${n} ${l}! ${p.n}, hai 10 secondi per risolvere.`;
    render();
    return;
  }

  if (v) p.pot -= VOWEL();
  const n = reveal(l);
  if (!n) {
    const why = again ? `La ${l} era già uscita!` : `Nessuna ${l}.`;
    if (R.express) { p.pot = 0; why2(why); }
    else fail(why);
    return;
  }

  let extra = "";
  if (!v) {
    const t = R.value;
    if (R.express) p.pot += 1000 * n;
    else if (t === "EXPRESS") { p.pot += 1000 * n; R.express = true; }
    else if (t === "JOLLY") { p.jolly++; extra = " Jolly conquistato!"; }
    else if (t === "PREMIO") { p.pot += 1000; extra = " Premio: buono spesa da 1.000 €!"; }
    else if (t === "MISTERO") {
      p.pot += 500 * n;
      R.step = "mystery";
      R.msg = `${n} ${l}! Tieni i soldi o apri la busta mistero?`;
      render();
      return;
    } else {
      p.pot += t * n;
    }
  }

  R.step = R.express ? "letter" : "choose";
  R.msg = R.express
    ? "EXPRESS! Chiama consonanti a 1.000 €: al primo errore è bancarotta."
    : `${n} ${l} sul tabellone!${extra}`;
  R.key = null;
  render();
}

function why2(why) {
  snd.crac();
  nextTurn(why + " Express finito: bancarotta!");
}

function mystery(open) {
  if (!R || R.step !== "mystery") return;
  const p = G.p[R.turn];
  R.step = "choose";
  if (!open) { R.msg = "Soldi al sicuro. Continua!"; render(); return; }
  if (Math.random() < .5) {
    p.pot *= 2;
    snd.win();
    R.msg = "Busta mistero: montepremi raddoppiato!";
    render();
  } else {
    p.pot = 0;
    snd.crac();
    nextTurn("Busta mistero: bancarotta!");
  }
}

/* ---------- 7. Solving, buzzers, toss-up, crossword & grand finale ---------- */
function canSolve() {
  return !!R && !R.over && !R.busy && R.solving == null &&
    ((R.mode === "round" && R.step !== "mystery") || (R.mode === "speed" && R.step === "window"));
}

function startSolve() {
  if (!canSolve()) return;
  R.solving = R.turn;
  R.msg = `${G.p[R.turn].n}, qual è la frase?`;
  render();
}

function buzz(i) {
  if (!R || !["toss", "cross"].includes(R.mode) || R.over || R.solving != null || R.locked.has(i) || !G.p[i]) return;
  snd.buzz();
  R.solving = R.turn = i;
  R.ans = G.buzzs;
  R.msg = `${G.p[i].n}, rispondi!`;
  render();
}

function submit(text) {
  if (!R || R.over) return;
  const t = clean(text);

  if (R.mode === "final") {
    if (R.phase !== "guess") return;
    if (t === clean(R.text)) finalEnd(true);
    else {
      snd.bad();
      R.msg = "Non è questa, riprova!";
      if ($("#ans")) $("#ans").value = "";
      render();
    }
    return;
  }

  const i = R.solving;
  if (i == null) return;
  const p = G.p[i];
  if ($("#ans")) $("#ans").value = "";

  if (R.mode === "cross") {
    const w = R.words.find(w => !w.done && w.w === t);
    R.solving = null;
    R.turn = -1;
    if (!w) {
      snd.bad();
      R.locked.add(i);
      R.msg = `${p.n}, sbagliato! Aspetta la prossima lettera.`;
      render();
      return;
    }
    w.done = true;
    w.keys.forEach(k => R.shown.add(k));
    p.tot += 500;
    snd.win();
    R.msg = `${w.w}! ${p.n} +500 €`;
    if (R.words.every(w => w.done)) endCross();
    else render();
    return;
  }

  const ok = t === clean(R.text);
  if (R.mode === "toss") {
    if (ok) tossEnd(i);
    else {
      snd.bad();
      R.locked.add(i);
      R.solving = null;
      R.turn = -1;
      R.msg = `Sbagliato! ${p.n} è fuori da questa sfida.`;
      if (R.locked.size === G.p.length) tossEnd(null);
      else render();
    }
    return;
  }

  if (!ok) {
    if (G.hard && R.mode === "round") {
      p.pot = 0;
      snd.crac();
      nextTurn("Soluzione sbagliata! Bancarotta.");
    } else {
      fail("Soluzione sbagliata!");
    }
    return;
  }

  const win = Math.max(p.pot, 1000);
  p.pot = win;
  p.tot += win;
  G.hist.push({ r: R.mode === "speed" ? "Ultimo" : G.r, n: p.n, v: win, t: R.text });
  snd.win();
  confetti();
  const next = R.mode === "speed" ? "final" : after();
  endBoard(`ESATTO! ${p.n} incassa ${fmt(win)}`, LABEL[next], next);
}

function tossEnd(i) {
  const start = i != null ? i : rnd(G.p.map((_, idx) => idx));
  G.first = start;
  G.r = 1;
  if (i != null) { G.p[i].tot += 500; snd.win(); }
  R.turn = start;
  endBoard(
    i != null ? `Bravo ${G.p[i].n}! +500 €. Inizi tu.` : `Nessuno l'ha presa. Inizia ${G.p[start].n}.`,
    "Alla ruota!",
    "round",
    { keepRound: true }
  );
}

function endCross() {
  R.words.forEach(w => w.keys.forEach(k => R.shown.add(k)));
  const next = G.n && G.r >= G.n ? "speed" : "round";
  endBoard("Cruciverba completato!", LABEL[next], next);
}

function envelope(k) {
  if (!R || R.phase !== "env") return;
  R.prize = R.env[k];
  R.phase = "pick";
  FREE.forEach(reveal);
  R.msg = "R S T L N E sono in regalo. Scegli 3 consonanti e 1 vocale.";
  render();
}

function finalReveal() {
  if (!R || R.phase !== "pick" || R.sel.length !== 4) return;
  R.phase = "guess";
  R.sel.forEach(reveal);
  R.time = G.fin;
  R.msg = `Hai ${G.fin} secondi e tutti i tentativi che vuoi!`;
  render();
}

function finalEnd(won) {
  if (won) { G.p[R.turn].tot += R.prize; confetti(); snd.win(); }
  else snd.bad();
  endBoard(
    won ? `CE L'HAI FATTA! La busta vale ${fmt(R.prize)}` : `Tempo scaduto! La busta valeva ${fmt(R.prize)}`,
    "Classifica finale",
    "end"
  );
}

/* ---------- 8. Unified 1-second clock ---------- */
function clockOf() {
  if (!R || R.over || R.busy) return null;
  if (R.mode === "final") return R.phase === "guess" ? "time" : null;
  if (R.mode === "toss" || R.mode === "cross") return R.solving != null ? "ans" : null;
  if (R.mode === "speed") return R.step === "window" ? "left" : null;
  return G.secs ? "left" : null;
}

setInterval(() => {
  if (paused || !G || !R || R.over) return;
  const k = clockOf();

  if (k) {
    R[k]--;
    show(R[k]);
    if (R[k] <= 0) {
      if (k === "time") finalEnd(false);
      else if (k === "ans") submit("");
      else if (R.mode === "speed") nextTurn("Tempo scaduto.");
      else fail("Tempo scaduto!");
    }
    return;
  }

  if ((R.mode === "toss" || R.mode === "cross") && ++R.ticks % 2 === 0) {
    const all = R.mode === "toss" ? [...new Set(letters())] : Object.keys(R.cells);
    const rem = all.filter(x => !R.shown.has(x));
    if (!rem.length) {
      R.idle = (R.idle || 0) + 1;
      if (R.idle >= 4) R.mode === "toss" ? tossEnd(null) : endCross();
      return;
    }
    const x = rnd(rem);
    R.shown.add(x);
    R.fresh.add(x);
    if (R.mode === "cross") R.locked.clear();
    tone(660, .08);
    render();
  }
}, 1000);

function show(t) {
  const c = $("#clock");
  if (c) c.textContent = t;
  if (t <= 5 && t > 0) tone(1000, .08);
}

function more() {
  const k = clockOf();
  if (k) show(R[k] += 15);
}

/* ---------- 9. Screen & component renderers ---------- */
function boardHTML() {
  if (R.mode === "cross") {
    const ks = Object.keys(R.cells).map(k => k.split(",").map(Number));
    const x0 = Math.min(...ks.map(k => k[0])), y0 = Math.min(...ks.map(k => k[1]));
    const w = Math.max(...ks.map(k => k[0])) - x0 + 1, h = Math.max(...ks.map(k => k[1])) - y0 + 1;
    let out = "";
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k = [x + x0, y + y0] + "";
        out += R.cells[k]
          ? `<div class="tile on${R.fresh.has(k) ? " new" : ""}">${R.shown.has(k) ? R.cells[k] : ""}</div>`
          : "<div></div>";
      }
    }
    return `<div class="board cross" style="grid-template-columns:repeat(${w},calc(var(--u)*2.6))">${out}</div>`;
  }

  const L = layout(R.text.toUpperCase());
  const c = Array(COLS * ROWS).fill("");
  const top = Math.floor((ROWS - L.length) / 2);
  L.forEach((l, r) => {
    const s = Math.floor((COLS - l.length) / 2);
    [...l].forEach((ch, i) => c[(top + r) * COLS + s + i] = ch);
  });

  return '<div class="board" aria-label="Tabellone">' + c.map(ch => {
    if (!ch || ch === " ") return '<div class="tile"></div>';
    const b = base(ch), isL = b >= "A" && b <= "Z";
    return `<div class="tile on${isL && R.fresh.has(b) ? " new" : ""}">${!isL || R.shown.has(b) || R.all ? E(ch) : ""}</div>`;
  }).join("") + "</div>";
}

function keysHTML() {
  const showUsed = !G.hard && (R.mode === "round" || R.mode === "speed");
  const buttons = [...ALPHA].map(l => {
    const cls = [];
    if (VOW.includes(l)) cls.push("v");
    if (R.mode === "final" && R.sel.includes(l)) cls.push("sel");
    if (showUsed && R.called.has(l)) cls.push("used");
    return `<button data-l="${l}" class="${cls.join(" ")}" ${canLetter(l) ? "" : "disabled"}>${l}</button>`;
  }).join("");

  const usedLine = showUsed && R.called.size
    ? `<div class="usedline">Lettere già dette: <b>${[...R.called].sort().join("  ")}</b></div>`
    : "";
  return `<div class="keys">${buttons}</div>${usedLine}`;
}

const clockHTML = t => `<div class="clockrow"><span>Tempo: <b id="clock">${t}</b></span><button type="button" data-more>+15 secondi</button></div>`;
const answerHTML = extra => `<form class="row" id="af"><input id="ans" size="28" placeholder="Scrivi la soluzione" autocomplete="off" aria-label="Soluzione"><button class="go">Conferma</button>${extra || ""}</form>`;
const btn = (id, label, on = true, isGo) => `<button id="${id}" ${isGo ? 'class="go"' : ""} ${on ? "" : "disabled"}>${label}</button>`;

function controls() {
  if (R.over) {
    return `<div class="row">${btn("next", R.nextLabel, true, true)}${!G.n && R.mode === "round" ? btn("finish", "Chiudi: ultimo giro") : ""}</div>`;
  }
  if (R.mode === "toss" || R.mode === "cross") {
    return R.solving != null
      ? answerHTML()
      : '<div class="row">' + G.p.map((q, i) =>
          `<button data-buzz="${i}" style="border-color:${PC[i]}" ${R.locked.has(i) ? "disabled" : ""}>${i + 1} · ${E(q.n)}</button>`
        ).join("") + "</div>";
  }
  if (R.mode === "final") {
    if (R.phase === "env") {
      return '<div class="row">' + R.env.map((_, k) => `<button class="go" data-env="${k}">Busta ${k + 1}</button>`).join("") + "</div>";
    }
    if (R.phase === "pick") {
      return keysHTML() + btn("reveal", `Scopri le lettere (${R.sel.length}/4)`, R.sel.length === 4, true);
    }
    return answerHTML();
  }
  if (R.solving != null) {
    return answerHTML(R.mode === "round" ? '<button type="button" id="cancel">Annulla</button>' : "");
  }
  if (R.mode === "speed") {
    if (R.step === "host") return `<div class="row">${btn("spin", "Gira per tutti", !R.busy, true)}</div>`;
    if (R.step === "window") return `<div class="row">${btn("solve", "Risolvi", true, true)}</div>`;
    return keysHTML() + `<div>Ogni consonante vale ${fmt(R.value)}</div>`;
  }
  if (R.step === "mystery") {
    return `<div class="row">${btn("keep", "Tieni i soldi", true, true)}${btn("open", "Apri la busta mistero")}</div>`;
  }
  return `<div class="row">${btn("spin", "Gira la ruota", !R.busy && R.step === "choose" && left(false), true)}${btn("solve", "Risolvi", canSolve())}</div>` +
    keysHTML() + `<div>Vocali (verdi): ${VOWEL()} € l'una</div>`;
}

function title() {
  return {
    toss: "Il giro del mondo",
    round: `Manche ${G.r}${G.n ? " di " + G.n : ""}`,
    cross: "Cruciverba",
    speed: "Ultimo giro",
    final: "Gran finale"
  }[R.mode];
}

function header() {
  return `<header>
    <h1 class="logo">GIRAPAROLA</h1>
    <div class="disp">${title()}</div>
    <div class="row">
      ${!G.n && R.mode === "round" && !R.over ? btn("bfin", R.ending ? "Confermi?" : "Vai all'ultimo giro") : ""}
      ${btn("bopt", "Opzioni")}
      ${btn("bm", mute ? "Audio spento" : "Audio acceso")}
      ${btn("bf", "Schermo intero")}
      ${btn("bx", R.quit ? "Confermi l'uscita?" : "Esci")}
    </div>
  </header>`;
}

function pods() {
  return '<div class="players">' + G.p.map((p, i) =>
    `<div class="pod${R.turn === i ? " turn" : ""}" style="border-bottom:6px solid ${PC[i]}">
      <div class="n">${E(p.n)}${p.jolly ? " ★" : ""}</div>
      <div class="m">${fmt(p.pot)}</div>
      <small>Totale ${fmt(p.tot)}</small>
    </div>`
  ).join("") + "</div>";
}

function render() {
  if (!G || !R) return;
  const prev = $("#ans") ? $("#ans").value : "";

  const k = [R.turn, R.step, R.called && R.called.size, R.solving != null, R.busy, R.msg].join("|");
  if (R.mode === "round" && k !== R.key) { R.key = k; R.left = G.secs; }

  app.innerHTML = `<div class="screen">
    ${header()}
    <main>
      <div class="wheelbox">
        <canvas id="wheel" aria-label="Ruota"></canvas>
        <div class="pointer"></div>
      </div>
      <div class="right">
        <div class="cat">${E(R.cat)}</div>
        ${boardHTML()}
        <div class="msg" role="status">${E(R.msg)}</div>
        ${clockOf() ? clockHTML(R[clockOf()]) : ""}
        ${controls()}
      </div>
    </main>
    ${pods()}
  </div>`;

  R.fresh = new Set();
  sizeWheel();

  const on = (s, f) => { const e = $(s); if (e) e.onclick = f; };
  const all = (s, f) => app.querySelectorAll(s).forEach(e => e.onclick = () => f(e));

  on("#next", () => R.next());
  on("#finish", () => go("speed"));
  on("#spin", spin);
  on("#wheel", spin);
  on("#solve", startSolve);
  on("#cancel", () => { R.solving = null; render(); });
  on("#reveal", finalReveal);
  on("#keep", () => mystery(false));
  on("#open", () => mystery(true));
  on("#bopt", options);
  on("#bm", () => { mute = !mute; render(); });
  on("#bf", full);
  on("#bx", () => { if (R.quit) setup(); else { R.quit = true; render(); } });
  on("#bfin", () => { if (R.ending) go("speed"); else { R.ending = true; render(); } });

  all("[data-l]", e => guess(e.dataset.l));
  all("[data-buzz]", e => buzz(+e.dataset.buzz));
  all("[data-env]", e => envelope(+e.dataset.env));
  all("[data-more]", more);

  if ($("#af")) {
    $("#ans").value = prev;
    if (!net) $("#ans").focus();
    $("#af").onsubmit = e => { e.preventDefault(); submit($("#ans").value); };
  }
}

function full() {
  try {
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen().catch(() => {});
  } catch (e) {}
}

/* ---------- 10. Setup lobby, intro, options modal & ending screen ---------- */
function setup() {
  G = null; R = null; paused = false;
  const old = load("gp_game");

  app.innerHTML = `<div class="screen center">
    <h1 class="logo">GIRAPAROLA</h1>
    <div>Gira la ruota, chiama le lettere, indovina la frase!</div>
    <div class="box">
      <h2>Chi gioca?</h2>
      <div id="join"></div>
      <form id="f" class="row">
        <input id="name" maxlength="14" placeholder="Nome giocatore" autocomplete="off">
        <button>Aggiungi</button>
      </form>
      <div class="row" id="list"></div>
      <label class="row">Manche classiche
        <select id="nr">
          <option>2</option><option>3</option><option selected>4</option>
          <option>5</option><option value="0">Senza limite</option>
        </select>
      </label>
      <label class="row">Difficoltà
        <select id="diff">
          <option value="1" selected>Difficile</option>
          <option value="0">Normale</option>
        </select>
      </label>
      <details>
        <summary>Aggiungi le tue frasi</summary>
        <p>Una per riga, nel formato Tema: frase (parole di massimo 14 lettere).</p>
        <textarea id="own" rows="4" style="width:100%" placeholder="Famiglia: Il risotto della nonna"></textarea>
      </details>
      <button class="go" id="start">Inizia lo show</button>
      ${old ? '<button id="res">Riprendi l\'ultima partita</button>' : ""}
      <div id="err" role="alert"></div>
    </div>
  </div>`;

  $("#own").value = load("gp_own") || "";
  list();
  joinInfo();

  $("#f").onsubmit = e => {
    e.preventDefault();
    addName($("#name").value);
    $("#name").value = "";
    $("#name").focus();
  };

  $("#start").onclick = () => {
    addName($("#name").value);
    if (!names.length) { $("#err").textContent = "Aggiungi almeno un giocatore."; return; }
    save("gp_own", $("#own").value);
    const custom = $("#own").value.split("\n").map(l => {
      const i = l.indexOf(":");
      return [
        i < 0 ? "Le nostre frasi" : l.slice(0, i).trim(),
        (i < 0 ? l : l.slice(i + 1)).trim().replace(/\s+/g, " ")
      ];
    }).filter(x => clean(x[1]).length && layout(x[1].toUpperCase()));

    G = {
      p: names.map(n => ({ n, tot: 0, pot: 0, jolly: 0 })),
      n: +$("#nr").value,
      ...preset(+$("#diff").value),
      r: 1,
      first: 0,
      hist: [],
      custom
    };
    intro();
  };

  if (old) {
    $("#res").onclick = () => {
      G = old;
      names = G.p.map(p => p.n);
      go(G.next || "toss");
    };
  }
}

function addName(v) {
  v = String(v).trim().slice(0, 14);
  const exists = names.some(n => n.toLowerCase() === v.toLowerCase());
  if (v && names.length < 6 && !exists) {
    names.push(v);
    list();
  }
}

function list() {
  const el = $("#list");
  if (!el) return;
  el.innerHTML = names.map((n, i) =>
    `<span class="chip" style="border:3px solid ${PC[i]}">${E(n)}<button data-i="${i}" aria-label="Rimuovi ${E(n)}">×</button></span>`
  ).join("");
  el.querySelectorAll("button").forEach(b => {
    b.onclick = () => {
      const removed = names.splice(+b.dataset.i, 1)[0];
      list();
      if (removed) kickPlayer(removed);
    };
  });
}

function joinInfo() {
  const el = $("#join");
  if (!el) return;
  el.innerHTML = net
    ? `<div class="joinbox">Con il telefono (stesso Wi-Fi) apri<br><b>${E(net.url)}</b><br>PIN <b>${net.pin}</b></div>`
    : "";
}

function intro() {
  R = null;
  const letterRule = G.hard
    ? "Le lettere già dette non vengono mostrate: ricordatele!"
    : "Le lettere già chiamate restano segnate in rosso.";

  app.innerHTML = `<div class="screen center">
    <h1 class="logo title">GIRAPAROLA</h1>
    <div class="disp">Benvenuti ${G.p.map(p => E(p.n)).join(", ")}!</div>
    <ol class="steps">
      <li><h2>1. Il giro del mondo</h2>Prenotati e indovina: 500 € e il primo turno.</li>
      <li><h2>2. Le manche</h2>Gira e chiama consonanti. Vocali a ${VOWEL()} €. ${letterRule}</li>
      <li><h2>3. Cruciverba e ultimo giro</h2>Parole incrociate al pulsante, poi l'ultimo giro a ritmo veloce.</li>
      <li><h2>4. Gran finale</h2>Il primo in classifica sceglie una busta e risolve contro il tempo.</li>
    </ol>
    <button class="go" id="begin" style="font-size:1.5em">Si comincia!</button>
  </div>`;

  $("#begin").onclick = () => go("toss");
  $("#begin").focus({ preventScroll: true });
  snd.win();
}

function options() {
  paused = true;
  const d = document.createElement("div");
  d.className = "veil";
  const sel = (id, label, vals, cur, f) =>
    `<label class="row">${label} <select id="${id}">${vals.map(v =>
      `<option value="${v}" ${v === cur ? "selected" : ""}>${f(v)}</option>`
    ).join("")}</select></label>`;
  const s = v => v ? v + " secondi" : "Senza limite";

  const body = () => {
    d.innerHTML = `<div class="box" role="dialog" aria-label="Opzioni">
      <h2>Opzioni (gioco in pausa)</h2>
      ${sel("o-hard", "Difficoltà", [1, 0], G.hard, v => v ? "Difficile" : "Normale")}
      ${sel("o-secs", "Tempo per mossa", [0, 15, 30, 45, 60, 90, 120], G.secs, s)}
      ${sel("o-buzzs", "Risposta al pulsante", [10, 20, 30, 45, 60], G.buzzs, s)}
      ${sel("o-fin", "Gran finale", [10, 15, 20, 30, 45, 60], G.fin, s)}
      ${sel("o-vow", "Prezzo di una vocale", [200, 300, 500, 750, 1000], VOWEL(), v => v + " €")}
      <button class="go" id="o-ok">Torna al gioco</button>
    </div>`;

    d.querySelectorAll("select").forEach(e => {
      e.onchange = () => {
        const k = e.id.slice(2), v = +e.value;
        if (k === "hard") { Object.assign(G, preset(v)); body(); }
        else {
          G[k] = v;
          if (R) {
            if (k === "secs") R.key = null;
            if (k === "buzzs" && R.solving != null) R.ans = v;
            if (k === "fin" && R.phase === "guess") R.time = v;
          }
        }
      };
    });
    d.querySelector("#o-ok").onclick = () => { d.remove(); paused = false; render(); };
  };
  body();
  document.body.append(d);
}

function ending() {
  const rank = [...G.p].sort((a, b) => b.tot - a.tot);
  const hist = G.hist;
  R = null;
  save("gp_game", null);

  app.innerHTML = `<div class="screen center">
    <h1 class="logo">${E(rank[0].n)} vince!</h1>
    <div class="box">
      <h2>Classifica</h2>
      <div class="scroll"><table style="width:100%">
        ${rank.map((p, i) => `<tr><th>${i + 1}°</th><td>${E(p.n)}</td><td>${fmt(p.tot)}</td></tr>`).join("")}
      </table></div>
      <h2>Le manche</h2>
      <div class="scroll"><table style="width:100%">
        ${hist.map(h => `<tr><td>${h.r}</td><td>${E(h.n)}</td><td>${E(h.t)}</td><td>${fmt(h.v)}</td></tr>`).join("")}
      </table></div>
      <div class="row">${btn("again", "Rivincita", true, true)}${btn("new", "Nuovi giocatori")}</div>
    </div>
  </div>`;

  $("#again").onclick = () => {
    G = {
      ...G,
      p: G.p.map(p => ({ n: p.n, tot: 0, pot: 0, jolly: 0 })),
      r: 1,
      first: 0,
      next: "toss",
      hist: [],
      crossDone: false
    };
    intro();
  };
  $("#new").onclick = setup;
  snd.win();
  confetti();
}

/* ---------- 11. Canvas wheel drawing, spin animation & confetti ---------- */
let cv = null;

function sizeWheel() {
  cv = $("#wheel");
  if (!cv) return;
  const s = Math.round(cv.clientWidth * (devicePixelRatio || 1)) || 600;
  cv.width = cv.height = s;
  drawWheel();
}

function drawWheel() {
  if (!cv) return;
  const x = cv.getContext("2d");
  const s = cv.width, r = s / 2, seg = Math.PI * 2 / W.length;
  const cols = ["#ff5d52", "#46d6a5", "#ffc83d", "#5ab4ff", "#d58bff", "#ff9f43"];

  x.clearRect(0, 0, s, s);
  x.save();
  x.translate(r, r);

  x.fillStyle = "#fff8e7";
  x.beginPath();
  x.arc(0, 0, r * .99, 0, 7);
  x.fill();

  x.rotate(angle - Math.PI / 2);

  W.forEach((v, i) => {
    const c = {
      BANCAROTTA: ["#10201f", "#fff8e7"],
      PASSA: ["#fff8e7", "#10201f"],
      EXPRESS: ["#7b3fa0", "#fff8e7"],
      JOLLY: ["#0f6b52", "#ffc83d"],
      MISTERO: ["#3b2a7a", "#fff8e7"],
      PREMIO: ["#b0125b", "#fff8e7"]
    }[v] || [cols[i % 6], "#10201f"];

    x.fillStyle = c[0];
    x.beginPath();
    x.moveTo(0, 0);
    x.arc(0, 0, r * .95, i * seg, (i + 1) * seg);
    x.fill();
    x.strokeStyle = "#10201f";
    x.lineWidth = s * .003;
    x.stroke();

    x.save();
    x.rotate((i + .5) * seg);
    x.fillStyle = c[1];
    x.font = `400 ${s * (typeof v === "number" ? .043 : v.length > 8 ? .026 : .032)}px Bungee, Impact, sans-serif`;
    x.textAlign = "right";
    x.textBaseline = "middle";
    x.fillText(v, r * .92, 0);
    x.restore();
  });

  x.restore();

  x.fillStyle = "#072b2c";
  x.strokeStyle = "#ffc83d";
  x.lineWidth = s * .015;
  x.beginPath();
  x.arc(r, r, r * .2, 0, 7);
  x.fill();
  x.stroke();
  x.fillStyle = "#ffc83d";
  x.font = `400 ${s * .05}px Bungee, Impact, sans-serif`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("GIRA", r, r);
}

function spin() {
  if (!R || R.over || R.busy || R.solving != null ||
      !(R.mode === "round" && R.step === "choose" && left(false) || R.mode === "speed" && R.step === "host")) return;

  R.busy = true;
  R.quit = false;
  R.msg = "La ruota gira...";
  render();

  const from = angle;
  const delta = Math.PI * 2 * (4 + Math.random() * 2);
  const t0 = performance.now();
  const seg = Math.PI * 2 / W.length;
  const me = R;
  let last = -1;

  (function anim(now) {
    if (R !== me) return;
    const k = Math.min(1, Math.max(0, (now - t0) / 4500));
    angle = from + delta * (1 - Math.pow(1 - k, 3.2));
    drawWheel();

    const i = Math.floor((((-angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)) / seg) % W.length;
    if (i !== last) { last = i; snd.tick(); }

    if (k < 1) requestAnimationFrame(anim);
    else if (paused) { R.busy = false; R.msg = "Gira di nuovo."; render(); }
    else landed(W[i]);
  })(t0);
}

function landed(v) {
  R.busy = false;
  const p = G.p[R.turn];

  if (R.mode === "speed") {
    const n = typeof v === "number" ? v : 500;
    R.value = n + 1000;
    R.step = "letter";
    snd.ding(0);
    R.msg = `${fmt(n)} + 1.000 €! Una consonante a testa. Inizia ${p.n}.`;
    render();
    return;
  }

  if (v === "BANCAROTTA") {
    p.pot = 0;
    snd.crac();
    nextTurn("BANCAROTTA!");
  } else if (v === "PASSA") {
    fail("PASSA!");
  } else {
    R.step = "letter";
    R.value = v;
    R.msg = {
      JOLLY: "JOLLY! Indovina una consonante per conquistarlo.",
      EXPRESS: "EXPRESS! Indovina una consonante per partire.",
      MISTERO: "MISTERO! Indovina una consonante.",
      PREMIO: "PREMIO! Indovina una consonante per il buono spesa."
    }[v] || `${fmt(v)} per lettera. Chiama una consonante.`;
    snd.ding(0);
    render();
  }
}

function confetti() {
  for (let i = 0; i < 90; i++) {
    const d = document.createElement("i");
    d.className = "conf";
    d.style.cssText = `left:${Math.random() * 98}vw;background:${rnd(PC)};animation-duration:${2 + Math.random() * 2.5}s`;
    document.body.append(d);
    setTimeout(() => d.remove(), 4600);
  }
}

/* ---------- 12. Phone controller sync ---------- */
function view(i) {
  const p = G && G.p[i];
  if (!p) return { msg: "Attendi: si sta preparando la partita." };

  const v = {
    msg: R ? R.msg : "Guarda lo schermo!",
    cat: R ? R.cat : "",
    pot: p.pot,
    tot: p.tot,
    letters: "",
    used: "",
    showKeys: false
  };
  if (!R || R.over || paused) return v;

  const mine = R.turn === i, k = clockOf();
  if (k && (mine || R.solving === i)) v.time = R[k];

  if (R.mode === "toss" || R.mode === "cross") {
    if (R.solving === i) v.answer = true;
    else if (R.solving == null && !R.locked.has(i)) v.buzz = true;
    return v;
  }

  if (!mine) {
    v.msg = `Tocca a ${G.p[R.turn].n}`;
    return v;
  }

  v.mine = true;
  if (!G.hard && (R.mode === "round" || R.mode === "speed")) {
    v.used = [...R.called].join("");
  }

  if (R.mode === "final") {
    if (R.phase === "env") {
      v.env = R.env.length;
    } else if (R.phase === "pick") {
      v.showKeys = true;
      v.letters = [...ALPHA].filter(canLetter).join("");
      v.sel = R.sel.join("");
      v.reveal = R.sel.length === 4;
    } else {
      v.answer = true;
    }
    return v;
  }

  v.showKeys = R.mode === "round" ? (R.step !== "mystery" && R.solving == null) : R.step === "letter";
  v.letters = [...ALPHA].filter(canLetter).join("");
  v.spin = !R.busy && ((R.mode === "round" && R.step === "choose" && left(false)) || (R.mode === "speed" && R.step === "host"));
  v.answer = canSolve() || R.solving === i;
  v.mystery = R.step === "mystery";
  return v;
}

function act(a) {
  if (paused) return;
  const i = G ? G.p.findIndex(p => p.n.toLowerCase() === String(a.name).toLowerCase()) : -1;
  if (!R || i < 0) return;

  if (a.type === "buzz") return buzz(i);
  if (a.type === "solve") {
    if (R.mode === "final") { if (i === R.turn) submit(a.value); }
    else {
      if (R.solving == null && i === R.turn) startSolve();
      if (R.solving === i) submit(a.value);
    }
    return;
  }

  if (i !== R.turn || R.solving != null) return;
  if (a.type === "spin") spin();
  else if (a.type === "letter") guess(a.value);
  else if (a.type === "mystery") mystery(a.value);
  else if (a.type === "env") envelope(a.value);
  else if (a.type === "reveal") finalReveal();
}

async function kickPlayer(name) {
  if (!net) return;
  hostGen++;
  try {
    await fetch("/api/kick", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({ name })
    });
  } catch (e) {}
}

async function netStart() {
  if (!["http:", "https:"].includes(location.protocol)) return;

  try {
    const res = await fetch("/api/info", { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) return;
    net = await res.json();
  } catch (e) {
    return;
  }

  joinInfo();

  (async function loop() {
    const gen = hostGen;
    try {
      const views = {};
      if (G) G.p.forEach((p, i) => views[p.n] = view(i));
      const res = await fetch("/api/host", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ views })
      });
      if (res.ok) {
        const d = await res.json();
        if (!G && gen === hostGen) d.players.forEach(addName);
        d.actions.forEach(act);
      }
    } catch (e) {}
    setTimeout(loop, 120);
  })();
}

/* ---------- 13. Keyboard shortcuts & boot ---------- */
addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey || paused || e.target.matches("input,textarea,select") || !R || !G) return;
  const k = e.key.toUpperCase();
  if ((R.mode === "toss" || R.mode === "cross") && k >= "1" && k <= "6") { e.preventDefault(); buzz(+k - 1); }
  else if (e.key === " ") { e.preventDefault(); spin(); }
  else if (e.key === "Enter" && !e.target.matches("button")) { e.preventDefault(); R.over ? R.next() : startSolve(); }
  else if (k.length === 1 && ALPHA.includes(k)) guess(k);
});

addEventListener("resize", sizeWheel);
document.fonts && document.fonts.ready.then(drawWheel);

setup();
netStart();