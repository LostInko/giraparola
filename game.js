/* =====================================================================
   GIRAPAROLA ENGINE (requires phrases.js loaded beforehand)
   Game structure:
     Round 1: Fast toss-up -> N classic manches (1 conductor per manche)
     Round 2: Fast toss-up -> N classic manches (1 conductor per manche)
     Cruciverba (numbered clues + solver badges)
     Choice: Gran Finale (3 games -> green envelopes) OR Kahoot leaderboard
   ===================================================================== */

/* ---------- 1. Constants & utilities ---------- */
const COLS = 14, ROWS = 4;
const VOW = "AEIOU";
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const FREE = [..."RSTLNE"];
const PC = ["#ff5d52", "#ffc83d", "#46d6a5", "#5ab4ff", "#d58bff", "#ff9f43"];

const W = [
  500, 200, 700, "BANCAROTTA", 300, 600, "PASSA", 100,
  800, "MISTERO", 400, 200, 1000, 600, 500, 300,
  "BANCAROTTA", 600, "MISTERO", 400, 700, "PASSA", 800, 500
];

const DEFAULT_CFG = { toss: true, round: true, blocks: 2, cross: true, final: true };
const isMysteryStep = () => !!R && ["mystery", "mysteryCards", "mysteryReveal"].includes(R.step);
const canBuyVowel = () =>
  !!R && R.mode === "round" && !R.over && !R.busy && !R.revealing &&
  R.solving == null && R.step === "choose" && left(true) && G.p[R.turn].pot >= VOWEL();

const $ = s => document.querySelector(s);
const app = $("#app");
const E = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const fmt = n => n.toLocaleString("it-IT") + " €";
const base = c => (c ? String(c).normalize("NFD").charAt(0).toUpperCase() : "");
const clean = s => [...String(s).normalize("NFD").toUpperCase()].filter(c => c >= "A" && c <= "Z").join("");
const rnd = a => a[Math.random() * a.length | 0];
const shuffle = a => [...a].sort(() => Math.random() - .5);
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const midi = m => 440 * Math.pow(2, (m - 69) / 12);

/* ---------- 2. Web Audio synthesizer (SFX + TV-show background music) ---------- */
let ac = null, sfxGain = null, musicGain = null, noiseBuf = null;
let mute = false;
let musicVol = typeof load("gp_music_vol") === "number" ? load("gp_music_vol") : 0.28;
let lastMusicVol = musicVol > 0 ? musicVol : 0.28;
let musicOn = load("gp_music_on") !== false && musicVol > 0;
let bgmStep = 0, nextNoteTime = 0, bgmModeKey = "";

function ensureAC() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      sfxGain = ac.createGain();
      sfxGain.gain.value = 1;
      sfxGain.connect(ac.destination);

      musicGain = ac.createGain();
      musicGain.gain.value = 0;
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2600;
      musicGain.connect(lp).connect(ac.destination);

      // Reusable short noise buffer for soft brushed hi-hats
      const len = Math.floor(ac.sampleRate * 0.08);
      noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ac.state === "suspended") ac.resume().catch(() => {});
    return ac;
  } catch (e) {
    return null;
  }
}

function tone(f, d = .1, t = 0, type = "triangle", v = .15) {
  if (mute) return;
  const ctx = ensureAC();
  if (!ctx) return;
  try {
    const o = ctx.createOscillator(), g = ctx.createGain();
    const s = ctx.currentTime + t;
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(v, s);
    g.gain.exponentialRampToValueAtTime(.001, s + d);
    o.connect(g).connect(sfxGain || ctx.destination);
    o.start(s);
    o.stop(s + d + .02);
  } catch (e) {}
}

const snd = {
  tick: () => tone(900, .03, 0, "square", .05),
  ding: i => tone(880 + i * 45, .35, i * .02),
  hit: () => tone(660, .18, 0, "triangle", .18),
  bad: () => tone(130, .6, 0, "sawtooth", .2),
  buzz: () => tone(440, .25, 0, "square"),
  drum: () => tone(110, .12, 0, "triangle", .22),
  podium: rank => {
    if (rank === 3) [330, 392, 494].forEach((f, i) => tone(f, .25, i * .1));
    else if (rank === 2) [392, 494, 587, 659].forEach((f, i) => tone(f, .28, i * .1));
    else [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, .35, i * .12));
  },
  win: () => [392, 494, 587, 784, 659, 784, 988].forEach((f, i) => tone(f, .3, i * .13)),
  crac: () => [400, 300, 200, 100].forEach((f, i) => tone(f, .25, i * .18, "sawtooth"))
};

/* ---------- Background TV-show music engine (8-bar loop, 64 eighth-note steps) ---------- */
const BGM_SHOW = [
  { bass: [36, 43, 43], walk: 45, chord: [64, 67, 71], lead: { 0: 76, 2: 79, 4: 76, 6: 74 } }, // Cmaj7
  { bass: [33, 40, 40], walk: 36, chord: [67, 72, 76], lead: { 0: 72, 2: 76, 4: 69, 6: 72 } }, // Am7
  { bass: [38, 45, 45], walk: 41, chord: [65, 69, 72], lead: { 0: 74, 2: 77, 4: 69, 6: 72 } }, // Dm7
  { bass: [31, 38, 38], walk: 40, chord: [65, 67, 71], lead: { 0: 71, 2: 74, 4: 79, 6: 74 } }, // G7
  { bass: [40, 47, 47], walk: 43, chord: [67, 71, 74], lead: { 0: 76, 2: 79, 4: 71, 6: 74 } }, // Em7
  { bass: [33, 40, 40], walk: 45, chord: [67, 73, 76], lead: { 0: 73, 2: 76, 4: 69, 6: 76 } }, // A7
  { bass: [38, 45, 45], walk: 43, chord: [65, 69, 72], lead: { 0: 77, 2: 74, 4: 77, 6: 81 } }, // Dm7
  { bass: [31, 38, 38], walk: 35, chord: [65, 69, 71], lead: { 0: 79, 2: 74, 4: 71, 6: 74, 7: 77 } } // G9
];

const BGM_FINAL = [
  { root: 45, chord: [57, 60, 64] }, // Am
  { root: 41, chord: [57, 60, 65] }, // F
  { root: 38, chord: [57, 62, 65] }, // Dm
  { root: 40, chord: [56, 59, 64] }  // E
];

function bgmTone(ctx, freq, t, dur, type, peak) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(musicGain);
  o.start(t);
  o.stop(t + dur + 0.03);
}

function bgmKick(ctx, t, peak = 0.34) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(125, t);
  o.frequency.exponentialRampToValueAtTime(44, t + 0.09);
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(musicGain);
  o.start(t);
  o.stop(t + 0.14);
}

function bgmHat(ctx, t, peak = 0.065) {
  if (!noiseBuf) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 5200;
  const g = ctx.createGain();
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  src.connect(hp).connect(g).connect(musicGain);
  src.start(t);
  src.stop(t + 0.055);
}

function musicMode() {
  if (R && R.mode === "final" && R.phase === "guess") return "final";
  if (R && (R.mode === "toss" || R.mode === "cross")) return "fast";
  return "show";
}

function targetMusicGain() {
  if (!musicOn || mute || paused || musicVol <= 0) return 0;
  if (!R) return musicVol * 0.72; // Lobby / intro
  if (R.mode === "end") return musicVol * 1.1;
  if (R.mode === "choice") return musicVol * 0.75;
  if (R.revealing || R.solving != null || R.busy) return musicVol * 0.42; // Duck under splash/solving
  return musicVol;
}

function updateMusicGain() {
  if (!ac || !musicGain) return;
  musicGain.gain.setTargetAtTime(targetMusicGain(), ac.currentTime, 0.08);
}

function scheduleBgmStep(ctx, t, mode, step) {
  if (mode === "final") {
    const bar = BGM_FINAL[Math.floor(step / 8) % BGM_FINAL.length];
    const b = step % 8;
    // Suspenseful ticking pulse + rising minor arpeggio
    bgmTone(ctx, midi(bar.root + (b % 2 ? 12 : 0)), t, 0.16, "triangle", b % 2 ? 0.14 : 0.28);
    if (b === 0 || b === 4) bgmKick(ctx, t, 0.36);
    bgmHat(ctx, t, b % 2 === 0 ? 0.055 : 0.085);
    const arpNote = bar.chord[b % bar.chord.length] + 12;
    bgmTone(ctx, midi(arpNote), t, 0.18, "sine", 0.085);
    return;
  }

  const bar = BGM_SHOW[Math.floor(step / 8) % BGM_SHOW.length];
  const b = step % 8;

  // Soft studio kick on beats 1 and 3
  if (b === 0 || b === 4) bgmKick(ctx, t, mode === "fast" ? 0.36 : 0.3);

  // Crisp brushed hi-hat on off-beats (plus subtle pulse in fast rounds)
  if (b === 2 || b === 6) bgmHat(ctx, t, mode === "fast" ? 0.085 : 0.065);
  else if (mode === "fast" && b % 2 === 1) bgmHat(ctx, t, 0.032);

  // Bouncy walking bassline
  if (b === 0) bgmTone(ctx, midi(bar.bass[0]), t, 0.34, "triangle", 0.26);
  else if (b === 3) bgmTone(ctx, midi(bar.bass[1]), t, 0.18, "triangle", 0.18);
  else if (b === 4) bgmTone(ctx, midi(bar.bass[2]), t, 0.26, "triangle", 0.24);
  else if (b === 6) bgmTone(ctx, midi(bar.walk), t, 0.24, "triangle", 0.2);

  // Warm electric-piano chord stabs on off-beats
  if (b === 2 || b === 6) {
    bar.chord.forEach(n => bgmTone(ctx, midi(n), t, 0.26, "sine", 0.06));
  }

  // Cheerful vibraphone-like theme melody (drops out softly every other loop during rounds?)
  const lead = bar.lead[b];
  if (lead != null) {
    bgmTone(ctx, midi(lead), t, b === 7 ? 0.22 : 0.36, "triangle", 0.12);
    bgmTone(ctx, midi(lead + 12), t, 0.14, "sine", 0.025);
  }
}

function bgmTick() {
  if (!ac || ac.state !== "running") return;
  updateMusicGain();
  if (!musicOn || mute || paused || musicVol <= 0) {
    nextNoteTime = ac.currentTime + 0.06;
    return;
  }

  const mode = musicMode();
  if (mode !== bgmModeKey) {
    bgmModeKey = mode;
    bgmStep = 0;
  }
  const bpm = mode === "final" ? 130 : mode === "fast" ? 124 : 116;
  const eighth = 60 / bpm / 2;

  if (nextNoteTime < ac.currentTime || ac.currentTime - nextNoteTime > 0.35 || nextNoteTime - ac.currentTime > 1) {
    nextNoteTime = ac.currentTime + 0.05;
  }

  while (nextNoteTime < ac.currentTime + 0.14) {
    scheduleBgmStep(ac, nextNoteTime, mode, bgmStep);
    bgmStep = (bgmStep + 1) % (mode === "final" ? 32 : 64);
    nextNoteTime += eighth;
  }
}

setInterval(bgmTick, 35);

function toggleMusic(el) {
  musicOn = !musicOn;
  if (musicOn && musicVol <= 0) musicVol = lastMusicVol || 0.28;
  save("gp_music_on", musicOn);
  save("gp_music_vol", musicVol);
  ensureAC();
  updateMusicGain();
  if (el) el.textContent = musicOn ? "Musica accesa" : "Musica spenta";
}

// Unlock audio on the very first user gesture so background music starts smoothly
addEventListener("pointerdown", () => { ensureAC(); bgmTick(); }, { passive: true });

/* ---------- 3. Global game state ---------- */
let paused = false, G = null, R = null, names = [], angle = 0, net = null, hostGen = 0, leadToken = 0;

const VOWEL = () => (G && G.vow) || 500;
const DIFF_META = [
  { label: "Bimbi", sub: "Frasi semplici · senza limite" },
  { label: "Medio", sub: "Frasi classiche · senza limite" },
  { label: "Difficile", sub: "Medie + ultra difficili · 15s / 30s" }
];

const preset = d => {
  const diff = [0, 1, 2].includes(+d) ? +d : 2;
  if (diff === 0) return { diff, hard: 0, secs: 0, letterSecs: 0, fin: 45, buzzs: 60, vow: 300 };
  if (diff === 1) return { diff, hard: 0, secs: 0, letterSecs: 0, fin: 35, buzzs: 45, vow: 500 };
  return { diff, hard: 1, secs: 15, letterSecs: 30, fin: 25, buzzs: 30, vow: 500 };
};

const moveLimit = () => (R && R.step === "letter" ? G.letterSecs : G.secs);
/* Helper: return next non-conductor player index (stays on sole contestant when N === 2) */
function nextContestant(cur, cond) {
  const n = G.p.length;
  if (n <= 1) return 0;
  let idx = (cur + 1) % n;
  if (idx === cond) idx = (idx + 1) % n;
  return idx;
}

/* Helper: compute the starting contestant for a manche without landing on its conductor */
function firstContestant(cond, baseIdx) {
  const n = G.p.length;
  if (n <= 1) return 0;
  const idx = ((baseIdx % n) + n) % n;
  return idx === cond ? (idx + 1) % n : idx;
}

/* Helper: pick starting conductor offset strictly different from the toss-up winner */
function conductorOffsetForBlock(firstIdx, block, n) {
  if (n < 2) return -1;
  const step = n === 2 ? 1 : (block % 2 === 1 ? 1 : 2);
  return (((firstIdx || 0) + step) % n + n) % n;
}

/* Helper: compute the conductor index for the current round block & manche (everyone conducts once per round) */
function conductorFor(block, m) {
  const n = G.p.length;
  if (n < 2) return -1;
  const firstIdx = ((G.first || 0) % n + n) % n;
  const validOffset = typeof G.condOffset === "number" && G.condOffset >= 0 && G.condOffset < n && G.condOffset !== firstIdx
    ? G.condOffset
    : conductorOffsetForBlock(firstIdx, block, n);
  return (validOffset + m - 1) % n;
}

/* ---------- 4. Board layout, puzzle picker & crossword generator ---------- */
function layoutFor(text, cols, rows) {
  const L = [""];
  for (const w of text.split(" ")) {
    const l = L[L.length - 1];
    if (w.length > cols) return null;
    if (!l) L[L.length - 1] = w;
    else if (l.length + 1 + w.length <= cols) L[L.length - 1] = l + " " + w;
    else L.push(w);
  }
  return L.length <= rows ? L : null;
}

function boardSpec(text) {
  const up = String(text || "").toUpperCase();
  for (const [cols, rows] of [[14, 4], [16, 4], [18, 4], [20, 4], [20, 5]]) {
    const L = layoutFor(up, cols, rows);
    if (L) return { cols, rows, L };
  }
  return null;
}

function layout(text) {
  const spec = boardSpec(text);
  return spec ? spec.L : null;
}

/** Build the flat board array, auto-expanding beyond 14x4 only for ultra-long hard phrases. */
function boardCells(text) {
  const spec = boardSpec(text);
  if (!spec) return { cols: COLS, rows: ROWS, cells: Array(COLS * ROWS).fill("") };
  const { cols, rows, L } = spec;
  const c = Array(cols * rows).fill("");
  const top = Math.floor((rows - L.length) / 2);
  L.forEach((l, r) => {
    const s = Math.floor((cols - l.length) / 2);
    [...l].forEach((ch, i) => c[(top + r) * cols + s + i] = ch);
  });
  return { cols, rows, cells: c };
}

function pick(kind) {
  let used = load("gp_used") || [];
  const all = [];
  const diff = typeof G.diff === "number" ? G.diff : (G.hard ? 2 : 1);
  const hasKids = typeof KIDS_BANK !== "undefined";
  const hasHard = typeof HARD_BANK !== "undefined";

  if (kind === "mondo") {
    if (diff === 0 && hasKids && typeof KIDS_MONDO !== "undefined") {
      KIDS_MONDO.forEach(p => all.push(["In giro per il mondo", p]));
    } else {
      MONDO.forEach(p => all.push(["In giro per il mondo", p]));
      if (diff === 2 && hasHard) {
        ["Geografia e luoghi", "Viaggi, tradizioni e cultura"].forEach(cat => {
          (HARD_BANK[cat] || []).forEach(p => all.push([cat, p]));
        });
      }
    }
  } else {
    G.custom.forEach(c => all.push(c));
    if (diff === 0 && hasKids) {
      // Bimbi: kids phrases only
      for (const k in KIDS_BANK) KIDS_BANK[k].forEach(p => all.push([k, p]));
    } else if (diff === 1) {
      // Medio: standard BANK only (excludes KIDS_BANK)
      for (const k in BANK) BANK[k].forEach(p => all.push([k, p]));
    } else {
      // Difficile: includes Medium (BANK) + all 370 ultra-hard (HARD_BANK)
      for (const k in BANK) BANK[k].forEach(p => all.push([k, p]));
      if (hasHard) {
        for (const k in HARD_BANK) HARD_BANK[k].forEach(p => all.push([k, p]));
      }
    }
  }

  const ok = all.filter(x => layout(x[1].toUpperCase()));
  let free = ok.filter(x => !used.includes(x[1]));
  if (!free.length) {
    used = used.filter(u => !ok.some(x => x[1] === u));
    free = ok;
  }

  const own = free.filter(x => G.custom.some(c => c[1] === x[1]));
  const c = own.length && Math.random() < .6 ? own : free;

  const p = rnd(c);
  used.push(p[1]);
  save("gp_used", used);
  return { cat: p[0], text: p[1] };
}

const puzzle = k => ({
  ...pick(k),
  shown: new Set(),
  shownPos: new Set(),
  fresh: new Set(),
  called: new Set()
});

/** Generate an intersecting crossword and assign standard clue numbers and intersection metadata. */
function crossword(list) {
  let best = null;
  for (let tries = 0; tries < 350; tries++) {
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
      return Math.max(...xs) - Math.min(...xs) < 13 && Math.max(...ys) - Math.min(...ys) < 9;
    };

    const put = (w, x, y, h) => {
      const keys = [...w].map((c, i) => {
        const k = [x + (h ? i : 0), y + (h ? 0 : i)] + "";
        cells[k] = c;
        return k;
      });
      placed.push({ w, x, y, h, keys, done: false, solvedBy: null });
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
    if (placed.length >= 5 || (tries > 250 && placed.length >= 3)) break;
  }

  // Sort placed words top-to-bottom, left-to-right, and assign shared starting clue numbers
  const { cells, words } = best;
  words.sort((a, b) => (a.y - b.y) || (a.x - b.x) || (a.h === b.h ? 0 : a.h ? -1 : 1));
  const cellNums = {}, cellCount = {};
  let nextNum = 1;
  words.forEach(w => {
    const startKey = `${w.x},${w.y}`;
    if (!cellNums[startKey]) cellNums[startKey] = nextNum++;
    w.num = cellNums[startKey];
    w.keys.forEach(k => cellCount[k] = (cellCount[k] || 0) + 1);
  });
  return { cells, words, cellNums, cellCount, solvedCells: new Set() };
}

/* ---------- 5. Show progression & phase starters ---------- */
function go(next) {
  stopTutorial();
  G.first = G.first || 0;
  G.block = G.block || 1;
  G.m = G.m || 1;
  G.next = next;
  save("gp_game", G);

  const handlers = {
    toss: startToss,
    round: startRound,
    cross: startCross,
    choice: startChoice,
    final: startFinal,
    end: ending
  };
  (handlers[next] || startToss)();
}

/** Decide the next stage after finishing classic manche (G.block, G.m). */

/** Persist the exact next state snapshot without mutating live G until the host clicks Next. */
function endBoard(msg, label, nextState) {
  R.over = true;
  R.all = true;
  R.solving = null;
  R.revealing = null;
  R.msg = msg;
  R.nextLabel = label;

  const snap = { ...G, ...nextState };
  save("gp_game", snap);

  R.next = () => {
    Object.assign(G, nextState);
    if (nextState.next === "end") ending();
    else go(nextState.next);
  };
  render();
}

function startToss() {
  G.p.forEach(p => p.pot = 0);
  R = {
    ...puzzle("mondo"),
    mode: "toss",
    turn: -1,
    conductor: -1,
    locked: new Set(),
    solving: null,
    ticks: 0,
    msg: `Round ${G.block} · Il giro del mondo! Prenotati: in palio 500 € e il primo turno alla ruota.`
  };
  render();
}

function startRound() {
  G.p.forEach(p => p.pot = 0);
  const conductor = conductorFor(G.block, G.m);
  // Toss-up winner (G.first) ALWAYS spins the wheel first on Manche 1
  const turn = G.m === 1
    ? (((G.first || 0) % G.p.length) + G.p.length) % G.p.length
    : firstContestant(conductor, (G.first || 0) + G.m - 1);
  const condNote = conductor >= 0 ? ` Conduce ${G.p[conductor].n}.` : "";
  R = {
    ...puzzle(),
    mode: "round",
    turn,
    conductor,
    pcKeys: !net, 
    step: "choose",
    solving: null,
    revealing: null,
    express: false,
    msg: `Tocca a ${G.p[turn].n}: gira la ruota!${condNote}`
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
    shownPos: new Set(),
    fresh: new Set(),
    called: new Set(),
    turn: -1,
    conductor: -1,
    locked: new Set(),
    solving: null,
    ticks: 0,
    msg: "Prenotati e scrivi una parola: ognuna vale 500 €!"
  };
  render();
}

function startChoice() {
  G.p.forEach(p => p.pot = 0);
  G.next = "choice";
  save("gp_game", G);
  const max = Math.max(...G.p.map(p => p.tot));
  const top = G.p.map((p, i) => i).filter(i => G.p[i].tot === max);
  R = {
    mode: "choice",
    cat: "Fine manche",
    text: "",
    turn: -1,
    conductor: -1,
    top,
    max,
    msg: "Scegliete come concludere lo show!"
  };
  render();
}

function startFinal() {
  G.p.forEach(p => p.pot = 0);
  const max = Math.max(...G.p.map(p => p.tot));
  const top = G.p.map((p, i) => i).filter(i => G.p[i].tot === max);
  const finalist = rnd(top);

  // Guaranteed exciting spread: 1 low/mid, 1 high, 1 huge — shuffled across the 3 envelopes
  const envelopes = shuffle([
    rnd([10000, 15000, 20000, 30000]),
    rnd([50000, 75000]),
    rnd([100000, 200000])
  ]);

  R = {
    mode: "final",
    turn: finalist,
    conductor: -1,
    tieBreak: top.length > 1,
    envelopes,
    results: ["pending", "pending", "pending"],
    gameIdx: 0,
    pickedEnv: -1,
    finalUsed: new Set()
  };
  loadFinalGame(0);
}

function loadFinalGame(idx) {
  R.gameIdx = idx;
  const p = pick();
  // Avoid repeating a puzzle within the 3 finale games if possible
  if (R.finalUsed.has(p.text)) {
    const retry = pick();
    if (!R.finalUsed.has(retry.text)) Object.assign(p, retry);
  }
  R.finalUsed.add(p.text);

  R.cat = p.cat;
  R.text = p.text;
  R.shown = new Set();
  R.shownPos = new Set();
  R.fresh = new Set();
  R.called = new Set();
  R.sel = [];
  R.all = false;
  R.over = false;
  R.phase = "pick";
  R.time = G.fin;

  FREE.forEach(l => reveal(l));
  R.msg = `Gioco ${idx + 1} di 3 · ${G.p[R.turn].n}${idx === 0 && R.tieBreak ? " (spareggio a sorte)" : ""}: R S T L N E regalate! Scegli 3 consonanti e 1 vocale.`;
  snd.win();
  render();
}

/* ---------- 6. Letter guessing, big reveal animation, turns & wedges ---------- */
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
  R.turn = nextContestant(R.turn, R.conductor);
  R.step = "choose";
  R.express = false;
  R.solving = null;
  R.msg = `${why} Tocca a ${G.p[R.turn].n}.`;
  R.key = null;
  render();
}
function fail(why) {
  snd.bad();
  nextTurn(why);
}

function canLetter(l) {
  if (!R || R.over || R.busy || R.revealing || R.solving != null || isMysteryStep()) return false;
  const v = VOW.includes(l);

  if (R.mode === "final") {
    if (R.phase !== "pick" || FREE.includes(l)) return false;
    return R.sel.includes(l) || R.sel.filter(x => VOW.includes(x) === v).length < (v ? 1 : 3);
  }

  if (R.mode !== "round") return false;
  if (!G.hard && R.called.has(l)) return false;

  const p = G.p[R.turn];
  return v
    ? R.step === "choose" && p.pot >= VOWEL()
    : R.step === "letter";
}

/**
 * Call a letter.
 * In classic rounds, plays a comfortably paced giant screen splash and writes matching tiles sequentially onto the board.
 */
/**
 * Call a letter.
 * In classic rounds, plays a comfortably paced giant screen splash and writes matching tiles sequentially onto the board.
 */
function guess(l, fromPhone = false) {
  l = String(l || "").trim().toUpperCase();
  if (l.length !== 1 || !ALPHA.includes(l)) return;
  if (!canLetter(l)) return;

  if (R.mode === "final") {
    const i = R.sel.indexOf(l);
    if (i >= 0) R.sel.splice(i, 1);
    else R.sel.push(l);
    render();
    return;
  }

  // Enforce strict conductor-only keyboard rule during phone multiplayer (unless PC override is active)
  if (R.mode === "round" && R.conductor >= 0 && net && !R.pcKeys && !fromPhone) return;

  const p = G.p[R.turn];
  const v = VOW.includes(l);
  const again = R.called.has(l);
  R.called.add(l);

  const { cells } = boardCells(R.text);
  const hits = [];
  cells.forEach((ch, pos) => {
    if (!ch || ch === " ") return;
    const b = base(ch);
    if (b >= "A" && b <= "Z" && b === l) hits.push(pos);
  });

  const alreadyPresent = R.shown.has(l) && hits.length > 0;
  if (v && !alreadyPresent) p.pot -= VOWEL();

  const n = alreadyPresent ? 0 : hits.length;
  const me = R;
  const byName = R.conductor >= 0 ? G.p[R.conductor].n : p.n;
  const rm = reducedMotion();

  R.revealing = { letter: l, phase: "show", count: n, again, isVow: v, by: byName, active: p.n };
  render();

  setTimeout(() => {
    if (R !== me || !R.revealing) return;

    if (alreadyPresent) {
      R.revealing.phase = "repeat";
      tone(440, .1, 0, "triangle", .12);
      tone(520, .14, .1, "triangle", .12);
      render();
      setTimeout(() => {
        if (R !== me) return;
        R.revealing = null;
        const promptAgain = !v
          ? "scegli un'altra consonante!"
          : "continua il turno (nessun addebito).";
        R.msg = `La ${l} è già sul tabellone: ${p.n}, ${promptAgain}`;
        render();
      }, rm ? 550 : 1650);
      return;
    }

    if (!n) {
      R.revealing.phase = "miss";
      snd.bad();
      render();
      setTimeout(() => {
        if (R !== me) return;
        R.revealing = null;
        const why = again ? `La ${l} era già uscita!` : `Nessuna ${l}.`;
        fail(why);
      }, rm ? 600 : 1850);
      return;
    }

    R.revealing.phase = "hit";
    snd.hit();
    render();

    setTimeout(() => {
      if (R !== me) return;
      R.revealing = null;
      render();

      const stepMs = rm ? 80 : Math.min(420, Math.max(230, Math.round(1800 / hits.length)));
      hits.forEach((pos, idx) => {
        setTimeout(() => {
          if (R !== me) return;
          R.shownPos.add(pos);
          const tile = app.querySelector(`.tile[data-pos="${pos}"]`);
          if (tile) {
            tile.textContent = cells[pos];
            tile.classList.remove("new");
            void tile.offsetWidth;
            tile.classList.add("new");
          }
          snd.ding(Math.min(idx, 6));
        }, idx * stepMs);
      });

      setTimeout(() => {
        if (R !== me) return;
        R.shown.add(l);
        if (!v) p.pot += R.value * n;
        R.step = "choose";
        R.msg = `${n} ${l} sul tabellone!`;
        R.key = null;
        render();
      }, hits.length * stepMs + (rm ? 180 : 600));
    }, rm ? 450 : 1200);
  }, rm ? 450 : 1200);
}

function mysteryDecision(accept) {
  if (!R || R.step !== "mystery" || R.revealing) return;
  const p = G.p[R.turn];
  if (!accept) {
    R.value = 500;
    R.step = "letter";
    R.msg = `${p.n} va sul sicuro: chiama una consonante (500 € / lett.)`;
    R.key = null;
    snd.ding(0);
    render();
    return;
  }
  R.step = "mysteryCards";
  R.msg = `${p.n}, scegli 1 carta!`;
  tone(520, .14, 0, "triangle", .18);
  render();
}

function pickMysteryCard(idx) {
  if (!R || R.step !== "mysteryCards" || (idx !== 0 && idx !== 1)) return;
  const me = R;
  const p = G.p[R.turn];
  R.mysteryPick = idx;
  R.step = "mysteryReveal";
  const outcome = R.mysteryCards[idx];

  if (outcome === "bonus") {
    p.pot = R.mysteryWin;
    R.msg = `BONUS! ${fmt(R.mysteryWin)}!`;
    snd.win();
    confetti(65);
  } else {
    R.msg = "BANCAROTTA! 0 €.";
    snd.crac();
  }
  render();

  setTimeout(() => {
    if (R !== me) return;
    if (outcome === "bonus") {
      R.step = "choose";
      R.msg = `${p.n} continua con ${fmt(p.pot)}!`;
      R.key = null;
      render();
    } else {
      p.pot = 0;
      nextTurn("Carta mistero: bancarotta!");
    }
  }, reducedMotion() ? 900 : 2300);
}

/* ---------- 7. Solving, buzzers, toss-up, crossword & 3-game finale ---------- */
function canSolve() {
  return !!R && !R.over && !R.busy && !R.revealing && R.solving == null &&
    R.mode === "round" && !isMysteryStep();
}

function clockOf() {
  if (!R || R.over || R.busy || R.revealing || R.mode === "choice" || isMysteryStep()) return null;
  if (R.mode === "final") return R.phase === "guess" ? "time" : null;
  if (R.mode === "toss" || R.mode === "cross") return R.solving != null ? "ans" : null;
  return moveLimit() ? "left" : null;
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
  if (!R || R.over || R.revealing) return;
  const t = clean(text);

  if (R.mode === "final") {
    if (R.phase !== "guess") return;
    if (t === clean(R.text)) finishFinalGame(true);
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
    w.solvedBy = { n: p.n, c: PC[i] };
    w.keys.forEach(k => { R.shown.add(k); R.solvedCells.add(k); R.fresh.add(k); });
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
  p.wins = (p.wins || 0) + 1;
  G.hist.push({ r: `R${G.block}·M${G.m}`, n: p.n, v: win, t: R.text });
  snd.win();
  confetti(65);
  const nxt = nextAfterRound();
  endBoard(`ESATTO! ${p.n} incassa ${fmt(win)}`, nxt.label, nxt);
}

function startFirstPhase() {
  const cfg = G.cfg || DEFAULT_CFG;
  G.block = 1;
  G.m = 1;
  G.first = 0;
  G.condOffset = null;
  if (cfg.toss) go("toss");
  else if (cfg.round) go("round");
  else if (cfg.cross) go("cross");
  else if (cfg.final) go("choice");
  else ending();
}

function nextAfterBlock(block, m, labelFallback) {
  const cfg = G.cfg || DEFAULT_CFG;
  if (cfg.cross) return { next: "cross", block, m, label: "Al cruciverba!" };
  if (cfg.final) return { next: "choice", block, m, label: labelFallback || "Alla scelta finale!" };
  return { next: "end", block, m, label: "Classifica finale!" };
}

function nextAfterRound() {
  const cfg = G.cfg || DEFAULT_CFG;
  const n = G.p.length;
  if (G.m < n) return { next: "round", block: G.block, m: G.m + 1, label: `Manche ${G.m + 1} di ${n}` };
  if (G.block < cfg.blocks) {
    return cfg.toss
      ? { next: "toss", block: G.block + 1, m: 1, condOffset: null, label: `Al Round ${G.block + 1}!` }
      : { next: "round", block: G.block + 1, m: 1, first: G.block % n, condOffset: null, label: `Al Round ${G.block + 1}!` };
  }
  return nextAfterBlock(G.block, n);
}

function tossEnd(i) {
  const cfg = G.cfg || DEFAULT_CFG;
  const start = i != null ? i : rnd(G.p.map((_, idx) => idx));
  const condOffset = conductorOffsetForBlock(start, G.block, G.p.length);
  G.first = start;
  G.condOffset = condOffset;
  G.m = 1;
  if (i != null) { G.p[i].tot += 500; snd.win(); confetti(40); }
  R.turn = start;

  let nextState;
  if (cfg.round) {
    nextState = { next: "round", block: G.block, m: 1, first: start, condOffset };
    endBoard(
      i != null
        ? `Bravo ${G.p[i].n}! +500 €. È il primo a girare la ruota!`
        : `Nessuno l'ha presa. Parte ${G.p[start].n} alla ruota (Round ${G.block})!`,
      `Inizia Round ${G.block}`,
      nextState
    );
    return;
  }
  if (G.block < cfg.blocks) {
    nextState = { next: "toss", block: G.block + 1, m: 1, first: start, condOffset: null };
    endBoard(i != null ? `Bravo ${G.p[i].n}! +500 €.` : "Nessuno l'ha presa.", `Giro del mondo ${G.block + 1}`, nextState);
    return;
  }
  nextState = nextAfterBlock(G.block, 1);
  endBoard(i != null ? `Bravo ${G.p[i].n}! +500 €.` : "Nessuno l'ha presa.", nextState.label, nextState);
}

function endCross() {
  const cfg = G.cfg || DEFAULT_CFG;
  R.words.forEach(w => w.keys.forEach(k => R.shown.add(k)));
  if (cfg.final) endBoard("Cruciverba completato!", "Avanti", { next: "choice", block: G.block, m: G.m });
  else endBoard("Cruciverba completato!", "Classifica finale", { next: "end", block: G.block, m: G.m });
}

function finalReveal() {
  if (!R || R.mode !== "final" || R.phase !== "pick" || R.sel.length !== 4) return;
  R.phase = "guess";
  R.sel.forEach(reveal);
  R.time = G.fin;
  R.msg = `Hai ${G.fin} secondi e tutti i tentativi che vuoi!`;
  render();
}

function finishFinalGame(won) {
  R.results[R.gameIdx] = won ? "won" : "lost";
  R.all = true;
  if (won) {
    snd.win();
    confetti(55);
    G.hist.push({ r: `Fin ${R.gameIdx + 1}/3`, n: G.p[R.turn].n, v: 0, t: R.text + " (Busta vinta)" });
  } else {
    snd.bad();
  }
  R.phase = "between";
  R.msg = won
    ? `PRESO! Hai acceso di verde la Busta ${R.gameIdx + 1}!`
    : `Tempo scaduto! La Busta ${R.gameIdx + 1} diventa rossa.`;
  render();
}

function nextFinalStep() {
  if (!R || R.mode !== "final") return;
  if (R.phase === "between") {
    if (R.gameIdx < 2) {
      loadFinalGame(R.gameIdx + 1);
      return;
    }
    const wonCount = R.results.filter(s => s === "won").length;
    if (wonCount > 0) {
      R.phase = "chooseEnv";
      R.msg = `${G.p[R.turn].n}, hai vinto ${wonCount} bust${wonCount === 1 ? "a" : "e"} verde! Scegline una da aprire.`;
    } else {
      R.phase = "envReveal";
      R.pickedEnv = -1;
      R.msg = "Nessuna busta vinta. Ecco cosa nascondevano!";
    }
    render();
  } else if (R.phase === "envReveal") {
    ending();
  }
}

function pickFinalEnvelope(k) {
  if (!R || R.mode !== "final" || R.phase !== "chooseEnv") return;
  if (R.results[k] !== "won") return; // Only green won envelopes can be picked
  R.pickedEnv = k;
  const prize = R.envelopes[k];
  G.p[R.turn].tot += prize;
  G.hist.push({ r: `Busta ${k + 1}`, n: G.p[R.turn].n, v: prize, t: "Premio Gran Finale" });
  R.phase = "envReveal";
  R.msg = `INCREDIBILE! Hai scelto la Busta ${k + 1}: +${fmt(prize)}!`;
  snd.win();
  confetti(110);
  render();
}

/* ---------- 8. Unified 1-second clock ---------- */
setInterval(() => {
  if (paused || !G || !R || R.over || R.revealing) return;
  const k = clockOf();

  if (k) {
    R[k]--;
    show(R[k]);
    if (R[k] <= 0) {
      if (k === "time") finishFinalGame(false);
      else if (k === "ans") submit("");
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
    const w = Math.max(...ks.map(k => k[0])) - x0 + 1;
    const h = Math.max(...ks.map(k => k[1])) - y0 + 1;
    const cs = `min(calc(var(--u) * 4.5), calc(var(--u) * 44 / ${w}), calc(var(--u) * 31 / ${h}))`;

    let grid = "";
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k = `${x + x0},${y + y0}`;
        if (!R.cells[k]) {
          grid += '<div class="void"></div>';
        } else {
          const solved = R.solvedCells.has(k);
          const inter = (R.cellCount[k] || 0) > 1;
          const num = R.cellNums[k];
          const ch = (R.shown.has(k) || R.all) ? E(R.cells[k]) : "";
          grid += `<div class="tile on${inter ? " x" : ""}${solved ? " solved" : ""}${R.fresh.has(k) ? " new" : ""}">${num ? `<span class="cell-num">${num}</span>` : ""}${ch}</div>`;
        }
      }
    }

    const clueHTML = (title, items) => items.length ? `<div class="clue-group"><h3>${title}</h3><div class="clue-list">` +
      items.map(item => {
        const pat = [...item.w].map((ch, idx) => (item.done || R.all || R.shown.has(item.keys[idx])) ? ch : "•").join(" ");
        const meta = item.done && item.solvedBy
          ? `<span class="meta" style="color:${item.solvedBy.c}">✓ ${E(item.solvedBy.n)}</span>`
          : `<span class="meta">${item.w.length} lett.</span>`;
        return `<div class="clue-chip${item.done ? " done" : ""}"><span class="badge">${item.num}</span><span class="pat">${pat}</span>${meta}</div>`;
      }).join("") + `</div></div>` : "";

    const horiz = R.words.filter(word => word.h);
    const vert = R.words.filter(word => !word.h);

    return `<div class="cross-wrap">
      <div class="cross-stage">
        <div class="board cross" style="--cw:${w};--cs:${cs}">${grid}</div>
      </div>
      <div class="cross-clues">
        ${clueHTML("→ Orizzontali", horiz)}
        ${clueHTML("↓ Verticali", vert)}
      </div>
    </div>`;
  }

  const { cols, rows, cells } = boardCells(R.text);
  return `<div class="board${cols > 14 ? " wide" : ""}" style="--bc:${cols};--br:${rows}" aria-label="Tabellone">` + cells.map((ch, pos) => {
    if (!ch || ch === " ") return '<div class="tile"></div>';
    const b = base(ch), isL = b >= "A" && b <= "Z";
    const visible = !isL || R.all || R.shown.has(b) || (R.shownPos && R.shownPos.has(pos));
    return `<div class="tile on${isL && R.fresh.has(b) ? " new" : ""}" data-pos="${pos}">${visible ? E(ch) : ""}</div>`;
  }).join("") + "</div>";
}

function keysHTML() {
  const showUsed = !G.hard && R.mode === "round";
  const hasNetCond = R.mode === "round" && R.conductor >= 0 && !!net;
  const tvLocked = hasNetCond && !R.pcKeys;

  const buttons = [...ALPHA].map(l => {
    const cls = [];
    if (VOW.includes(l)) {
      cls.push("v");
      if (canBuyVowel() && !tvLocked && canLetter(l)) cls.push("ready");
    }
    if (R.mode === "final" && R.sel.includes(l)) cls.push("sel");
    if (showUsed && R.called.has(l)) cls.push("used");
    const dis = tvLocked || !canLetter(l);
    return `<button data-l="${l}" class="${cls.join(" ")}" ${dis ? "disabled" : ""}>${l}</button>`;
  }).join("");

  if (tvLocked) {
    return `<div class="keys-wrap compact">
      <div class="keys-note">
        <span>Tastiera sul telefono di <b style="color:var(--gold)">${E(G.p[R.conductor].n)}</b></span>
        <button type="button" class="ghost" id="toggle-pc">Mostra tastiera PC</button>
      </div>
      ${showUsed && R.called.size ? `<div class="usedline">Uscite: <b>${[...R.called].sort().join(" ")}</b></div>` : ""}
    </div>`;
  }

  let note = "";
  if (hasNetCond) {
    note = `<div class="keys-note">
      <span>Tastiera PC attiva · conduttore: <b style="color:var(--gold)">${E(G.p[R.conductor].n)}</b></span>
      <button type="button" class="ghost" id="toggle-pc">Nascondi tastiera PC</button>
    </div>`;
  }

  const usedLine = showUsed && R.called.size
    ? `<div class="usedline">Uscite: <b>${[...R.called].sort().join(" ")}</b></div>`
    : "";
  return `<div class="keys-wrap">${note}<div class="keys">${buttons}</div>${usedLine}</div>`;
  
}

function splashHTML() {
  if (!R.revealing) return "";
  const { letter, phase, count, again, isVow, by } = R.revealing;
  const sub = isVow && phase !== "repeat" ? `<div class="splash-sub">VOCALE · -${fmt(VOWEL())}</div>` : "";
  const resText = phase === "hit"
    ? (count === 1 ? "Presente 1 volta!" : `Presente ${count} volte!`)
    : phase === "repeat"
      ? (!isVow
          ? "Già sul tabellone! Scegli un'altra consonante."
          : "Già sul tabellone! Nessun addebito, continua.")
      : phase === "miss"
        ? (again ? `La ${letter} era già uscita!` : `Nessuna ${letter}!`)
        : "";
  return `<div class="letter-splash ${phase}${isVow ? " vowel" : ""}" aria-live="assertive">
    <div class="splash-who">${E(by)} ha premuto</div>
    ${sub}
    <div class="splash-tile">${E(letter)}</div>
    <div class="splash-res">${E(resText)}</div>
  </div>`;
}

function envelopesHTML(large = false) {
  return '<div class="envelopes">' + R.envelopes.map((val, i) => {
    const st = R.results[i];
    const isActive = R.mode === "final" && ["pick", "guess", "between"].includes(R.phase) && R.gameIdx === i;
    const isPickable = R.phase === "chooseEnv" && st === "won";
    const isFlipped = R.phase === "envReveal";
    const isPicked = R.pickedEnv === i;

    const cls = ["env-card"];
    if (large) cls.push("large");
    if (st === "won") cls.push("won");
    if (st === "lost") cls.push("lost");
    if (isActive) cls.push("active");
    if (isPicked) cls.push("picked");
    if (isFlipped) cls.push("flipped");

    const stateLabel = isFlipped
      ? (isPicked ? "★ VINTA!" : st === "won" ? "Non scelta" : "Persa")
      : st === "won" ? "✓ VERDE (vinta)" : st === "lost" ? "✗ ROSSA (persa)" : isActive ? "In gioco" : "In attesa";
    const valHTML = isFlipped ? `<div class="env-val">${fmt(val)}</div>` : (large ? `<div class="env-val">?</div>` : "");

    if (isPickable) {
      return `<button class="${cls.join(" ")}" data-env="${i}"><div class="env-num">Busta ${i + 1}</div>${valHTML}<div class="env-state">Tocca per aprire</div></button>`;
    }
    return `<div class="${cls.join(" ")}"><div class="env-num">Busta ${i + 1}</div>${valHTML}<div class="env-state">${stateLabel}</div></div>`;
  }).join("") + "</div>";
}

const clockHTML = t => `<div class="clockrow"><span>Tempo: <b id="clock">${t}</b></span><button type="button" data-more>+15 secondi</button></div>`;
const answerHTML = extra => `<form class="row" id="af"><input id="ans" size="28" placeholder="Scrivi la soluzione" autocomplete="off" aria-label="Soluzione"><button class="go">Conferma</button>${extra || ""}</form>`;
const btn = (id, label, on = true, isGo) => `<button id="${id}" ${isGo ? 'class="go"' : ""} ${on ? "" : "disabled"}>${label}</button>`;

function vowelPanelHTML() {
  if (R.mode !== "round" || R.over || R.solving != null || isMysteryStep()) return "";
  const tvLocked = R.conductor >= 0 && !!net && !R.pcKeys;
  const p = G.p[R.turn];
  if (!left(true)) return `<div class="vowel-banner empty">Tutte le vocali uscite</div>`;
  if (!canBuyVowel()) {
    return R.step === "choose" && p.pot < VOWEL()
      ? `<div class="vowel-banner locked">Vocali da ${fmt(VOWEL())}</div>`
      : "";
  }
  const pills = [...VOW].map(l => {
    const used = !G.hard && R.called.has(l);
    return `<button type="button" data-l="${l}" class="v-pill${used ? " used" : ""}" ${tvLocked || !canLetter(l) ? "disabled" : ""}>${l}</button>`;
  }).join("");
  return `<div class="vowel-banner ready"><span class="v-title">VOCALI · ${fmt(VOWEL())}</span><div class="v-pills">${pills}</div></div>`;
}

function mysteryPanelHTML() {
  const p = G.p[R.turn];
  const condName = R.conductor >= 0 ? G.p[R.conductor].n : p.n;

  if (R.step === "mystery") {
    return `<div class="mystery-overlay" role="dialog" aria-modal="true" aria-label="Mistero">
      <div class="mystery-modal">
        <div class="m-badge">MISTERO</div>
        <div class="m-sub"><b>${E(p.n)}</b> · Segna <b>${E(condName)}</b></div>
        <div class="m-choice-row">
          <button type="button" class="m-choice safe" id="keep">
            <span class="mc-ico">🛡️</span>
            <span class="mc-title">SICURO</span>
            <span class="mc-val">+500 € / lett.</span>
          </button>
          <button type="button" class="m-choice risk" id="open">
            <span class="mc-ico">🎴</span>
            <span class="mc-title">RISCHIA</span>
            <span class="mc-val">BONUS ${fmt(R.mysteryWin)} o 0 €</span>
          </button>
        </div>
      </div>
    </div>`;
  }

  const revealed = R.step === "mysteryReveal";
  const cards = [0, 1].map(idx => {
    const type = R.mysteryCards[idx];
    const picked = R.mysteryPick === idx;
    if (!revealed) {
      return `<button type="button" class="mcard" data-mcard="${idx}">
        <span class="mc-q">?</span>
        <span class="mc-label">Carta ${idx + 1}</span>
      </button>`;
    }
    const isBonus = type === "bonus";
    return `<div class="mcard open ${type}${picked ? " picked" : ""}">
      <span class="mc-ico">${isBonus ? "💰" : "💀"}</span>
      <span class="mc-res">${isBonus ? `BONUS<br>${fmt(R.mysteryWin)}` : "BANCAROTTA<br>0 €"}</span>
      <span class="mc-label">${picked ? "SCELTA" : "Altra"}</span>
    </div>`;
  }).join("");

  return `<div class="mystery-overlay" role="dialog" aria-modal="true" aria-label="Carte Mistero">
    <div class="mystery-modal">
      <div class="m-badge">${revealed ? "RISULTATO" : "SCEGLI 1 CARTA"}</div>
      <div class="m-sub"><b>${E(p.n)}</b></div>
      <div class="m-cards">${cards}</div>
    </div>
  </div>`;
}

function controls() {
  if (R.over) return `<div class="row">${btn("next", R.nextLabel, true, true)}</div>`;

  if (R.mode === "toss" || R.mode === "cross") {
    return R.solving != null
      ? answerHTML()
      : '<div class="row">' + G.p.map((q, i) =>
          `<button data-buzz="${i}" style="border-color:${PC[i]}" ${R.locked.has(i) ? "disabled" : ""}>${i + 1} · ${E(q.n)}</button>`
        ).join("") + "</div>";
  }

  if (R.mode === "final") {
    if (R.phase === "pick") return keysHTML() + btn("reveal", `Scopri le lettere (${R.sel.length}/4)`, R.sel.length === 4, true);
    if (R.phase === "guess") return answerHTML();
    if (R.phase === "between") return `<div class="row">${btn("next-final", R.gameIdx < 2 ? `Gioco ${R.gameIdx + 2} di 3` : "Vai alle buste!", true, true)}</div>`;
    if (R.phase === "chooseEnv") return envelopesHTML(true);
    return envelopesHTML(true) + `<div class="row">${btn("next-final", "Classifica finale", true, true)}</div>`;
  }

  if (R.solving != null) {
    return answerHTML('<button type="button" id="cancel">Annulla</button>');
  }

  if (isMysteryStep()) return "";

  return `<div class="row">${btn("spin", "Gira la ruota", !R.busy && !R.revealing && R.step === "choose" && left(false), true)}${btn("solve", "Risolvi", canSolve())}</div>` +
    vowelPanelHTML() + keysHTML();
}

function title() {
  if (R.mode === "toss") return `Round ${G.block} · Giro del mondo`;
  if (R.mode === "round") return `Round ${G.block} · Manche ${G.m}/${G.p.length}`;
  if (R.mode === "cross") return "Cruciverba";
  if (R.mode === "choice") return "Scelta finale";
  return `Gran finale · ${R.phase === "chooseEnv" || R.phase === "envReveal" ? "Le buste" : `Gioco ${R.gameIdx + 1}/3`}`;
}

function header() {
  return `<header>
    <h1 class="logo">GIRAPAROLA</h1>
    <div class="disp">${title()}</div>
    <div class="row">
      ${btn("bopt", "Opzioni")}
      ${btn("bmus", musicOn ? "Musica accesa" : "Musica spenta")}
      ${btn("bm", mute ? "Audio spento" : "Audio acceso")}
      ${btn("bf", "Schermo intero")}
      ${btn("bx", R.quit ? "Confermi l'uscita?" : "Esci")}
    </div>
  </header>`;
}

function pods() {
  return '<div class="players">' + G.p.map((p, i) => {
    const isCond = R.mode === "round" && R.conductor === i;
    const isTurn = R.turn === i;
    const cls = ["pod"];
    if (isCond) cls.push("conductor");
    else if (isTurn) cls.push("turn");

    const tag = isCond ? '<div class="role-tag">CONDUTTORE</div>' : (isTurn && R.mode === "final" ? '<div class="role-tag">FINALISTA</div>' : "");
    return `<div class="${cls.join(" ")}" style="border-bottom:6px solid ${PC[i]}">
      ${tag}
      <div class="n">${E(p.n)}</div>
      <div class="m">${fmt(p.pot)}</div>
      <small>Totale ${fmt(p.tot)}</small>
    </div>`;
  }).join("") + "</div>";
}

function renderChoice() {
  const namesTop = R.top.map(i => E(G.p[i].n)).join(", ");
  const leadLine = R.top.length > 1
    ? `Parità al primo posto tra <b>${namesTop}</b> (${fmt(R.max)}): spareggio a sorte se giocate il Gran Finale!`
    : `Finalista: <b>${namesTop}</b> con <b>${fmt(R.max)}</b>!`;

  app.innerHTML = `<div class="screen">
    ${header()}
    <div class="screen center" style="flex:1;min-height:auto">
      <h2 class="logo" style="font-size:calc(var(--u)*3.6)">Fine manche!</h2>
      <div class="msg" style="min-height:auto">${leadLine}</div>
      <div class="choice-grid">
        <button type="button" class="choice-card primary" id="go-final">
          <div class="big-ico">✉️</div>
          <h2>Gran Finale</h2>
          <p>Il finalista affronta 3 giochi contro il tempo per accendere le buste verdi e portarsi a casa il premio!</p>
        </button>
        <button type="button" class="choice-card" id="go-lead">
          <div class="big-ico">🏆</div>
          <h2>Classifica Finale</h2>
          <p>Salta il finale e passa subito al podio per scoprire chi vince la serata!</p>
        </button>
      </div>
    </div>
    ${pods()}
  </div>`;

  $("#go-final").onclick = () => go("final");
  $("#go-lead").onclick = () => ending();
  bindHeader();
}

function bindHeader() {
  const on = (s, f) => { const e = $(s); if (e) e.onclick = f; };
  on("#bopt", options);
  const bmus = $("#bmus");
  if (bmus) bmus.onclick = () => toggleMusic(bmus);
  on("#bm", () => { mute = !mute; updateMusicGain(); render(); });
  on("#bf", full);
  on("#bx", () => { if (R.quit) setup(); else { R.quit = true; render(); } });
}

function render() {
  if (!G || !R) return;
  if (R.mode === "choice") { renderChoice(); return; }

  const prev = $("#ans") ? $("#ans").value : "";
  const k = [R.turn, R.step, R.called && R.called.size, R.solving != null, R.busy, R.msg].join("|");
  if (R.mode === "round" && k !== R.key) { R.key = k; R.left = moveLimit(); }

  const useWheel = R.mode === "round";
  const condBadge = R.mode === "round" && R.conductor >= 0
    ? `<div class="cond-badge">🎙️ Conduttore: <b>${E(G.p[R.conductor].n)}</b></div>`
    : "";
  const envStrip = R.mode === "final" && ["pick", "guess", "between"].includes(R.phase)
    ? envelopesHTML(false)
    : "";
  const mainBoard = (R.mode === "final" && ["chooseEnv", "envReveal"].includes(R.phase))
    ? ""
    : boardHTML();

  const ck = clockOf();
  const clockChip = ck ? `<div class="clockchip"><b id="clock">${R[ck]}</b>s <button type="button" data-more>+15s</button></div>` : "";

  app.innerHTML = `<div class="screen game">
    ${header()}
    <main class="${useWheel ? "" : "nowheel"}">
      ${useWheel ? `<div class="wheelbox"><canvas id="wheel" aria-label="Ruota"></canvas><div class="pointer"></div></div>` : ""}
      <div class="right">
        ${envStrip}
        <div class="cat-row"><div class="cat">${E(R.cat)}</div>${condBadge}${clockChip}</div>
        ${mainBoard}
        <div class="msg" role="status">${E(R.msg)}</div>
        ${controls()}
      </div>
    </main>
    ${pods()}
    ${splashHTML()}
    ${isMysteryStep() ? mysteryPanelHTML() : ""}
  </div>`;

  R.fresh = new Set();
  if (useWheel) sizeWheel();
  bindHeader();

  const on = (s, f) => { const e = $(s); if (e) e.onclick = f; };
  const all = (s, f) => app.querySelectorAll(s).forEach(e => e.onclick = () => f(e));

  on("#next", () => R.next());
  on("#next-final", nextFinalStep);
  on("#spin", spin);
  on("#wheel", spin);
  on("#solve", startSolve);
  on("#cancel", () => { R.solving = null; render(); });
  on("#reveal", finalReveal);
  on("#keep", () => mysteryDecision(false));
  on("#open", () => mysteryDecision(true));
  all("[data-mcard]", e => pickMysteryCard(+e.dataset.mcard));
  on("#toggle-pc", () => { R.pcKeys = !R.pcKeys; render(); });

  all("[data-l]", e => guess(e.dataset.l, false));
  all("[data-buzz]", e => buzz(+e.dataset.buzz));
  all("[data-env]", e => pickFinalEnvelope(+e.dataset.env));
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

/* ---------- 10. Setup lobby, intro, options modal & Kahoot leaderboard ---------- */
function readCfg() {
  const tossEl = $("#c-toss");
  if (!tossEl) return G && G.cfg ? G.cfg : DEFAULT_CFG;
  return {
    toss: tossEl.checked,
    round: $("#c-round").checked,
    blocks: +$("#c-blocks").value || 2,
    cross: $("#c-cross").checked,
    final: $("#c-final").checked
  };
}

function planText(cfg = readCfg()) {
  const n = names.length;
  const parts = [];
  if (cfg.toss || cfg.round) {
    const sub = [];
    if (cfg.toss) sub.push("Giro del mondo");
    if (cfg.round) sub.push(n <= 1 ? "1 manche" : `${n} manche`);
    parts.push(`${cfg.blocks} round (${sub.join(" + ")})`);
  }
  if (cfg.cross) parts.push("Cruciverba");
  if (cfg.final) parts.push("Gran Finale (3 giochi)");
  if (!parts.length) return "Seleziona almeno un tipo di round.";
  return "Scaletta: " + parts.join(" → ");
}

function setup() {
  stopTutorial();
  leadToken++;
  G = null; R = null; paused = false;
  const old = load("gp_game");
  let selDiff = 2;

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
      <div class="plan-note" id="plan">${planText()}</div>
      <div class="diff-pick" role="radiogroup" aria-label="Difficoltà frasi">
        ${DIFF_META.map((d, idx) => `
          <button type="button" class="diff-card${idx === 2 ? " active" : ""}" data-diff="${idx}">
            <b>${d.label}</b>
            <small>${d.sub}</small>
          </button>`).join("")}
      </div>
      <details>
        <summary>Personalizza i round (impostazione standard attiva)</summary>
        <div class="cfg-grid">
          <label><input type="checkbox" id="c-toss" checked> Giro del mondo (sfida veloce)</label>
          <label><input type="checkbox" id="c-round" checked> Manche classiche con la ruota</label>
          <label class="row">Numero di round
            <select id="c-blocks">
              <option value="1">1</option>
              <option value="2" selected>2</option>
              <option value="3">3</option>
              <option value="4">4</option>
            </select>
          </label>
          <label><input type="checkbox" id="c-cross" checked> Cruciverba</label>
          <label><input type="checkbox" id="c-final" checked> Gran Finale (buste verdi)</label>
        </div>
      </details>
      <details>
        <summary>Aggiungi le tue frasi</summary>
        <p>Una per riga, nel formato Tema: frase (parole di massimo 20 lettere).</p>
        <textarea id="own" rows="4" style="width:100%" placeholder="Famiglia: Il risotto della nonna"></textarea>
      </details>
      <button class="go" id="start">Inizia lo show</button>
      ${old ? '<button id="res">Riprendi l\'ultima partita</button>' : ""}
      <div class="row">
        <button type="button" class="ghost" id="btut">Tutorial rapido</button>
        <button type="button" class="ghost" id="bmus-setup">${musicOn ? "Musica accesa" : "Musica spenta"}</button>
      </div>
      <div id="err" role="alert"></div>
    </div>
  </div>`;

  $("#own").value = load("gp_own") || "";
  list();
  joinInfo();

  app.querySelectorAll("[data-diff]").forEach(b => {
    b.onclick = () => {
      selDiff = +b.dataset.diff;
      app.querySelectorAll("[data-diff]").forEach(x => x.classList.toggle("active", +x.dataset.diff === selDiff));
    };
  });
  $("#btut").onclick = () => intro(true);

  ["#c-toss", "#c-round", "#c-blocks", "#c-cross", "#c-final"].forEach(s => {
    $(s).onchange = () => { $("#plan").textContent = planText(); };
  });
  $("#bmus-setup").onclick = () => toggleMusic($("#bmus-setup"));

  $("#f").onsubmit = e => {
    e.preventDefault();
    addName($("#name").value);
    $("#name").value = "";
    $("#name").focus();
  };

  $("#start").onclick = () => {
    addName($("#name").value);
    if (!names.length) { $("#err").textContent = "Aggiungi almeno un giocatore."; return; }
    const cfg = readCfg();
    if (!cfg.toss && !cfg.round && !cfg.cross && !cfg.final) {
      $("#err").textContent = "Seleziona almeno un tipo di round.";
      return;
    }
    save("gp_own", $("#own").value);
    const custom = $("#own").value.split("\n").map(l => {
      const i = l.indexOf(":");
      return [
        i < 0 ? "Le nostre frasi" : l.slice(0, i).trim(),
        (i < 0 ? l : l.slice(i + 1)).trim().replace(/\s+/g, " ")
      ];
    }).filter(x => clean(x[1]).length && layout(x[1].toUpperCase()));

    G = {
      p: names.map(n => ({ n, tot: 0, pot: 0, wins: 0 })),
      ...preset(selDiff),
      cfg,
      block: 1,
      m: 1,
      first: 0,
      condOffset: null,
      hist: [],
      custom
    };
    intro(false);
  };

  if (old) {
    $("#res").onclick = () => {
      G = old;
      G.block = G.block || 1;
      G.m = G.m || 1;
      G.cfg = { ...DEFAULT_CFG, ...(G.cfg || {}) };
      if (typeof G.diff !== "number") G.diff = G.hard ? 2 : 1;
      if (typeof G.letterSecs !== "number") G.letterSecs = G.secs;
      if (typeof G.condOffset !== "number") G.condOffset = null;
      G.p.forEach(p => { p.wins = p.wins || 0; });
      if (G.next === "speed") G.next = "choice";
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
  const plan = $("#plan");
  if (plan) plan.textContent = planText();
}

function joinInfo() {
  const el = $("#join");
  if (!el) return;
  if (!net) { el.innerHTML = ""; return; }
  const target = net.qrUrl || `${net.url}?pin=${encodeURIComponent(net.pin)}`;
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=6&data=${encodeURIComponent(target)}`;
  el.innerHTML = `<div class="joinbox">
    <div class="join-text">Con il telefono (stesso Wi-Fi) apri<br><b>${E(net.url)}</b><br>PIN <b>${E(net.pin)}</b></div>
    <img class="qr" src="${qrSrc}" alt="QR per collegare il telefono" onerror="this.hidden=true">
  </div>`;
}

let tutTimer = null;

function stopTutorial() {
  if (tutTimer) {
    clearInterval(tutTimer);
    tutTimer = null;
  }
}

const TUT_SLIDES = [
  {
    tag: "1 · GIRO DEL MONDO",
    title: "Prenotati per primo",
    demo: `<div class="tut-mini"><div class="tut-tiles"><span>M</span><span>A</span><span>_</span><span>E</span></div><div class="tut-pill pulse">PRENOTA → +500 €</div></div>`,
    cap: "Indovina la frase veloce: +500 € e giri per primo la ruota."
  },
  {
    tag: "2 · RUOTA & CONDUTTORE",
    title: "Uno conduce, gli altri giocano",
    demo: `<div class="tut-mini"><div class="tut-wheel-dot">600 €</div><span class="tut-arrow">→</span><div class="tut-phone">R</div><span class="tut-arrow">→</span><div class="tut-splash">R!</div></div>`,
    cap: "Il giocatore chiama a voce la consonante, il Conduttore la preme dal telefono."
  },
  {
    tag: "3 · VOCALI & TEMPO",
    title: "Occhio al cronometro",
    demo: `<div class="tut-mini"><div class="tut-pill mint">VOCALI · 500 €</div><div class="tut-pill">Scelta 15s · Lettera 30s</div></div>`,
    cap: "In Difficile: 15s per scegliere, 30s per chiamare la lettera."
  },
  {
    tag: "4 · MISTERO",
    title: "Prima della consonante!",
    demo: `<div class="tut-mini"><div class="tut-card safe">SICURO<br>500 €/l.</div><span class="tut-arrow">o</span><div class="tut-card">?</div><div class="tut-card">?</div></div>`,
    cap: "Scegli sicuro (500 €/lett.) oppure rischia 1 di 2 carte: Bonus o 0 €."
  },
  {
    tag: "5 · CRUCIVERBA & FINALE",
    title: "Buste verdi e podio",
    demo: `<div class="tut-mini"><div class="tut-env won">✓</div><div class="tut-env lost">✗</div><div class="tut-env won">✓</div><span class="tut-arrow">→</span><div class="tut-crown">👑</div></div>`,
    cap: "Chiude il Cruciverba (500 €/parola) e il Gran Finale o la classifica!"
  }
];

function intro(previewOnly = false) {
  stopTutorial();
  R = null;
  let step = 0;
  let playing = true;

  const paint = () => {
    const s = TUT_SLIDES[step];
    app.innerHTML = `<div class="screen center tut-screen">
      <h1 class="logo" style="font-size:calc(var(--u)*3.4)">GIRAPAROLA</h1>
      <div class="tut-box">
        <div class="tut-tag">${s.tag}</div>
        <h2>${s.title}</h2>
        ${s.demo}
        <p class="tut-cap">${s.cap}</p>
        <div class="tut-bar"><i class="${playing ? "run" : ""}" id="tut-prog"></i></div>
        <div class="tut-dots">${TUT_SLIDES.map((_, i) => `<button type="button" data-ts="${i}" class="${i === step ? "on" : ""}" aria-label="Slide ${i + 1}"></button>`).join("")}</div>
        <div class="row">
          <button type="button" id="t-prev">‹ Indietro</button>
          <button type="button" id="t-play">${playing ? "Pausa" : "Riprendi"}</button>
          <button type="button" id="t-next">Avanti ›</button>
          <button type="button" class="go" id="begin">${previewOnly ? "Torna alla lobby" : "Salta e inizia!"}</button>
        </div>
      </div>
    </div>`;

    const restart = () => {
      stopTutorial();
      if (playing) {
        tutTimer = setInterval(() => {
          if (!$("#tut-prog")) {
            stopTutorial();
            return;
          }
          step = (step + 1) % TUT_SLIDES.length;
          paint();
        }, 4200);
      }
    };

    $("#t-prev").onclick = () => {
      step = (step + TUT_SLIDES.length - 1) % TUT_SLIDES.length;
      paint();
    };
    $("#t-next").onclick = () => {
      step = (step + 1) % TUT_SLIDES.length;
      paint();
    };
    $("#t-play").onclick = () => {
      playing = !playing;
      paint();
    };
    app.querySelectorAll("[data-ts]").forEach(b => {
      b.onclick = () => {
        step = +b.dataset.ts;
        paint();
      };
    });
    $("#begin").onclick = () => {
      stopTutorial();
      if (previewOnly) setup();
      else startFirstPhase();
    };

    restart();
  };

  paint();
  if (!previewOnly) snd.win();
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
  const mv = v => ({ 0: "Spenta", 0.14: "Bassa", 0.28: "Media", 0.45: "Alta" }[v] || "Media");

  const body = () => {
    d.innerHTML = `<div class="box" role="dialog" aria-label="Opzioni">
      <h2>Opzioni (gioco in pausa)</h2>
      ${sel("o-diff", "Difficoltà", [0, 1, 2], typeof G.diff === "number" ? G.diff : (G.hard ? 2 : 1), v => DIFF_META[v].label)}
      ${sel("o-mus", "Musica di sottofondo", [0, 0.14, 0.28, 0.45], musicOn ? musicVol : 0, mv)}
      ${sel("o-secs", "Tempo scelta azione", [0, 10, 15, 20, 30, 45, 60], G.secs, s)}
      ${sel("o-letterSecs", "Tempo per lettera", [0, 15, 20, 30, 45, 60], G.letterSecs || 0, s)}
      ${sel("o-buzzs", "Risposta al pulsante", [15, 20, 30, 45, 60, 75, 90], G.buzzs, s)}
      ${sel("o-fin", "Tempo per gioco finale", [10, 15, 20, 30, 45, 60], G.fin, s)}
      ${sel("o-vow", "Prezzo di una vocale", [200, 300, 500, 750, 1000], VOWEL(), v => v + " €")}
      <button class="go" id="o-ok">Torna al gioco</button>
    </div>`;

    d.querySelectorAll("select").forEach(e => {
      e.onchange = () => {
        const k = e.id.slice(2), v = +e.value;
        if (k === "mus") {
          musicVol = v;
          musicOn = v > 0;
          if (v > 0) lastMusicVol = v;
          save("gp_music_on", musicOn);
          save("gp_music_vol", musicVol);
          ensureAC();
          updateMusicGain();
        } else if (k === "diff") {
          Object.assign(G, preset(v));
          body();
        } else {
          G[k] = v;
          if (R) {
            if (k === "secs" || k === "letterSecs") R.key = null;
            if (k === "buzzs" && R.solving != null) R.ans = v;
            if (k === "fin" && R.mode === "final" && R.phase === "guess") R.time = v;
          }
        }
      };
    });
    d.querySelector("#o-ok").onclick = () => { d.remove(); paused = false; updateMusicGain(); render(); };
  };
  body();
  document.body.append(d);
}

/** Animate integer score counting up on a Kahoot podium column. */
function countUp(el, target, myToken, ms = 750) {
  if (!el) return;
  if (reducedMotion() || target <= 0) { el.textContent = fmt(target); return; }
  const t0 = performance.now();
  (function tick(now) {
    if (leadToken !== myToken) return;
    const k = Math.min(1, (now - t0) / ms);
    const eased = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(Math.round(target * eased));
    if (k < 1) requestAnimationFrame(tick);
  })(t0);
}

function ending() {
  const myToken = ++leadToken;
  const origIdx = new Map(G.p.map((p, i) => [p, i]));
  const rank = [...G.p].sort((a, b) => (b.tot - a.tot) || ((b.wins || 0) - (a.wins || 0)));
  let curRank = 1;
  rank.forEach((p, idx) => {
    if (idx > 0 && p.tot < rank[idx - 1].tot) curRank = idx + 1;
    p.rank = curRank;
    p.color = PC[origIdx.get(p) % PC.length];
  });

  const hist = G.hist;
  // Save final ranks so phones can display each player's placement on their screen
  R = { mode: "end", over: true, rank };
  save("gp_game", null);

  // Kahoot podium order: 2nd left, 1st center (tallest), 3rd right
  const slotMap = [
    { pos: 2, p: rank[1] },
    { pos: 1, p: rank[0] },
    { pos: 3, p: rank[2] }
  ].filter(s => s.p);

  const podiumHTML = slotMap.map(({ pos, p }) => {
    const initial = E([...p.n][0] ? [...p.n][0].toUpperCase() : "?");
    const winsLabel = `${p.wins || 0} manch${(p.wins || 0) === 1 ? "e" : "e"} vint${(p.wins || 0) === 1 ? "a" : "e"}`;
    return `<div class="podium-col p${pos}" id="pod-${pos}" data-tot="${p.tot}">
      ${pos === 1 ? '<div class="podium-crown" aria-hidden="true">👑</div>' : ""}
      <div class="podium-avatar" style="background:${p.color}">${initial}</div>
      <div class="podium-name">${E(p.n)}</div>
      <div class="podium-score" id="score-${pos}">${fmt(0)}</div>
      <div class="podium-wins">${winsLabel}</div>
      <div class="podium-step"><span class="rank-num">${p.rank}°</span></div>
    </div>`;
  }).join("");

  const runnersHTML = rank.slice(3).map(p =>
    `<div class="runner-row" style="border-left-color:${p.color}">
      <span class="r-rank">${p.rank}°</span>
      <span class="r-name">${E(p.n)}</span>
      <span class="r-wins">${p.wins || 0} vinte</span>
      <span class="r-score">${fmt(p.tot)}</span>
    </div>`
  ).join("");

  app.innerHTML = `<div class="kahoot-wrap">
    <h1 class="kahoot-title">CLASSIFICA FINALE</h1>
    <div class="podium">${podiumHTML}</div>
    ${runnersHTML ? `<div class="runners" id="runners">${runnersHTML}</div>` : ""}
    <button type="button" class="ghost" id="skip-pod">Salta animazione</button>
    <div class="kahoot-actions" id="k-actions">
      <div class="row">${btn("again", "Rivincita", true, true)}${btn("new", "Nuovi giocatori")}${btn("bmus-end", musicOn ? "Musica accesa" : "Musica spenta")}</div>
      <details>
        <summary>Mostra dettaglio manche (${hist.length})</summary>
        <div class="scroll"><table style="width:100%">
          ${hist.length ? hist.map(h => `<tr><td>${E(h.r)}</td><td>${E(h.n)}</td><td>${E(h.t)}</td><td>${fmt(h.v)}</td></tr>`).join("") : '<tr><td colspan="4">Nessuna manche completata</td></tr>'}
        </table></div>
      </details>
    </div>
  </div>`;

  const showAll = (withFanfare = false) => {
    if (leadToken !== myToken) return;
    [3, 2, 1].forEach(pos => {
      const col = $(`#pod-${pos}`);
      if (col && !col.classList.contains("show")) {
        col.classList.add("show");
        const sc = $(`#score-${pos}`);
        if (sc) sc.textContent = fmt(+col.dataset.tot);
      }
    });
    if ($("#runners")) $("#runners").classList.add("show");
    if ($("#k-actions")) $("#k-actions").classList.add("show");
    if ($("#skip-pod")) $("#skip-pod").hidden = true;
    if (withFanfare) { snd.podium(1); confetti(120); }
  };

  $("#skip-pod").onclick = () => showAll(false);
  $("#bmus-end").onclick = () => toggleMusic($("#bmus-end"));
  $("#again").onclick = () => {
    leadToken++;
    G = {
      ...G,
      p: G.p.map(p => ({ n: p.n, tot: 0, pot: 0, jolly: 0, wins: 0 })),
      block: 1,
      m: 1,
      first: 0,
      condOffset: null,
      next: "toss",
      hist: [],
      crossDone: false
    };
    intro();
  };
  $("#new").onclick = setup;

  if (reducedMotion()) { showAll(true); return; }

  const revealSlot = (pos, delay, soundRank) => {
    setTimeout(() => {
      if (leadToken !== myToken) return;
      const col = $(`#pod-${pos}`);
      if (!col || col.classList.contains("show")) return;
      col.classList.add("show");
      countUp($(`#score-${pos}`), +col.dataset.tot, myToken, pos === 1 ? 950 : 650);
      snd.podium(soundRank);
      if (pos === 1) confetti(130);
      else confetti(pos === 2 ? 40 : 20);
    }, delay);
  };

  let t = 400;
  if ($("#pod-3")) { revealSlot(3, t, 3); t += 1150; }
  if ($("#pod-2")) { revealSlot(2, t, 2); t += 1100; }
  if ($("#pod-1")) {
    [t, t + 260, t + 500].forEach(d => setTimeout(() => { if (leadToken === myToken && !$("#pod-1").classList.contains("show")) snd.drum(); }, d));
    revealSlot(1, t + 750, 1);
    t += 1650;
  }
  setTimeout(() => {
    if (leadToken !== myToken) return;
    if ($("#runners")) $("#runners").classList.add("show");
    if ($("#k-actions")) $("#k-actions").classList.add("show");
    if ($("#skip-pod")) $("#skip-pod").hidden = true;
  }, t);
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
  if (!R || R.over || R.busy || R.revealing || R.solving != null ||
      !(R.mode === "round" && R.step === "choose" && left(false))) return;

  R.busy = true;
  R.quit = false;
  R.msg = "La ruota gira...";
  render();

  const from = angle;
  const delta = Math.PI * 2 * (4 + Math.random() * 2);
  const t0 = performance.now();
  const seg = Math.PI * 2 / W.length;
  const me = R;
  let last = -1, done = false;

  const finish = () => {
    if (done || R !== me) return;
    done = true;
    angle = from + delta;
    drawWheel();
    const i = Math.floor((((-angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)) / seg) % W.length;
    if (paused) { R.busy = false; R.msg = "Gira di nuovo."; render(); }
    else landed(W[i]);
  };

  const fallback = setTimeout(finish, 4800);

  (function anim(now) {
    if (done || R !== me) { clearTimeout(fallback); return; }
    const k = Math.min(1, Math.max(0, (now - t0) / 4500));
    angle = from + delta * (1 - Math.pow(1 - k, 3.2));
    drawWheel();

    const i = Math.floor((((-angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)) / seg) % W.length;
    if (i !== last) { last = i; snd.tick(); }

    if (k < 1) requestAnimationFrame(anim);
    else { clearTimeout(fallback); finish(); }
  })(t0);
}

function landed(v) {
  R.busy = false;
  const p = G.p[R.turn];

  if (v === "BANCAROTTA") {
    p.pot = 0;
    snd.crac();
    nextTurn("BANCAROTTA!");
  } else if (v === "PASSA") {
    fail("PASSA!");
  } else if (v === "MISTERO") {
    R.step = "mystery";
    R.value = 500;
    R.mysterySafe = 500;
    R.mysteryWin = (p.pot + 500) * 2;
    R.mysteryCards = shuffle(["bonus", "bankrupt"]);
    R.mysteryPick = -1;
    R.msg = `MISTERO! ${p.n}, decidi prima di chiamare la consonante.`;
    R.key = null;
    snd.ding(0);
    render();
  } else {
    R.step = "letter";
    R.value = v;
    const condSuffix = R.conductor >= 0 ? ` (${G.p[R.conductor].n})` : "";
    R.msg = `${fmt(v)} per lettera. Chiama una consonante!${condSuffix}`;
    R.key = null;
    snd.ding(0);
    render();
  }
}

function confetti(count = 80) {
  for (let i = 0; i < count; i++) {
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
    cat: R && R.cat ? R.cat : "",
    pot: p.pot,
    tot: p.tot,
    role: "wait",
    hint: "",
    letters: "",
    used: "",
    showKeys: false
  };
  if (!R || paused) return v;

  if (R.mode === "end") {
    const ranked = R.rank.find(r => r.n === p.n);
    v.msg = ranked
      ? (ranked.rank === 1 ? `HAI VINTO! 1° posto · ${fmt(p.tot)}` : `Classifica: ${ranked.rank}° posto · ${fmt(p.tot)}`)
      : "Partita finita!";
    return v;
  }

  if (R.mode === "choice") {
    v.msg = "Fine manche! Decidete sulla TV: Gran Finale o Classifica.";
    return v;
  }

  if (R.over) return v;

  const mine = R.turn === i;
  const isCond = R.mode === "round" && R.conductor === i;
  const k = clockOf();
  if (k && (mine || R.solving === i)) v.time = R[k];

  if (R.mode === "toss" || R.mode === "cross") {
    if (R.solving === i) { v.role = "active"; v.answer = true; }
    else if (R.solving == null && !R.locked.has(i)) v.buzz = true;
    return v;
  }

  if (R.mode === "final") {
    if (!mine) {
      v.msg = `Gran Finale: gioca ${G.p[R.turn].n}!`;
      return v;
    }
    v.role = "finalist";
    if (R.phase === "pick") {
      v.showKeys = true;
      v.letters = [...ALPHA].filter(canLetter).join("");
      v.sel = R.sel.join("");
      v.reveal = R.sel.length === 4;
      v.hint = "Scegli 3 consonanti e 1 vocale (RSTLNE già regalate).";
    } else if (R.phase === "guess") {
      v.answer = true;
      v.hint = "Indovina la frase prima che scada il tempo!";
    } else if (R.phase === "between") {
      v.nextFinal = R.gameIdx < 2 ? `Gioco ${R.gameIdx + 2} di 3` : "Vai alle buste!";
    } else if (R.phase === "chooseEnv") {
      v.envChoices = R.results.map((st, idx) => st === "won" ? idx : -1).filter(idx => idx >= 0);
      v.hint = "Scegli una delle buste verdi vinte!";
    } else if (R.phase === "envReveal") {
      v.nextFinal = "Classifica finale";
    }
    return v;
  }

  if (R.revealing) {
    v.role = isCond ? "conductor" : (mine ? "active" : "wait");
    v.msg = R.revealing.phase === "repeat"
      ? `La ${R.revealing.letter} è già sul tabellone: scegli di nuovo.`
      : `Lettera ${R.revealing.letter} sul tabellone...`;
    return v;
  }

  if (isCond) {
    v.role = "conductor";
    const activeName = G.p[R.turn].n;
    const activePot = G.p[R.turn].pot;
    v.msg = `Tocca a ${activeName}`;
    v.used = !G.hard ? [...R.called].join("") : "";
    v.showKeys = !isMysteryStep() && R.solving == null;
    v.letters = [...ALPHA].filter(canLetter).join("");
    v.vowelReady = canBuyVowel();
    v.vowelPrice = VOWEL();
    v.answer = canSolve() || R.solving != null;
    v.answerLabel = `Soluzione detta da ${activeName}`;

    if (R.busy) v.hint = `La ruota sta girando per ${activeName}...`;
    else if (R.step === "mystery") {
      v.mysteryDecide = { safe: R.mysterySafe, win: R.mysteryWin };
      v.hint = "Chiedi: Sicuro o Rischia?";
    } else if (R.step === "mysteryCards") {
      v.hint = `${activeName} sta scegliendo 1 carta...`;
    } else if (R.step === "mysteryReveal") {
      v.hint = "Apertura carta mistero...";
    } else if (R.solving != null) v.hint = `Scrivi la soluzione detta da ${activeName} e premi Invia.`;
    else if (R.step === "letter") v.hint = `Premi la consonante chiamata a voce da ${activeName}!`;
    else if (activePot >= VOWEL()) v.hint = `Attendi il giro, premi la vocale (${VOWEL()} €) o scrivi la soluzione detta da ${activeName}.`;
    else v.hint = `Attendi che ${activeName} giri la ruota (oppure scrivi la soluzione qui sotto).`;
    return v;
  }

  if (!mine) {
    v.msg = `Tocca a ${G.p[R.turn].n}`;
    v.hint = R.conductor >= 0 ? `Conduce ${G.p[R.conductor].n}` : "";
    return v;
  }

  v.role = "active";
  v.spin = !R.busy && !R.revealing && R.step === "choose" && left(false);

  if (R.step === "mystery") {
    if (R.conductor < 0) {
      v.mysteryDecide = { safe: R.mysterySafe, win: R.mysteryWin };
      v.hint = "Scegli: Sicuro o Rischia?";
    } else {
      v.hint = "Dì al conduttore: Sicuro o Rischia?";
    }
  } else if (R.step === "mysteryCards") {
    v.mysteryPick = true;
    v.hint = "Scegli 1 carta!";
  } else if (R.step === "mysteryReveal") {
    v.hint = "Apertura carta mistero...";
  }

  if (R.conductor < 0) {
    v.answer = canSolve() || R.solving === i;
    v.showKeys = !isMysteryStep() && R.solving == null;
    v.letters = [...ALPHA].filter(canLetter).join("");
    v.used = !G.hard ? [...R.called].join("") : "";
    v.vowelReady = canBuyVowel();
    v.vowelPrice = VOWEL();
  } else if (!isMysteryStep()) {
    v.answer = false;
    if (R.busy) v.hint = "La ruota sta girando...";
    else if (R.step === "letter") v.hint = `Chiama la consonante a voce! La preme ${G.p[R.conductor].n}.`;
    else if (R.step === "choose" && p.pot >= VOWEL()) v.hint = `Gira la ruota, oppure dì a voce una vocale (${VOWEL()} €) o la soluzione.`;
    else if (R.step === "choose") v.hint = `Gira la ruota (oppure dì la soluzione a voce a ${G.p[R.conductor].n}).`;
  }
  return v;
}

function act(a) {
  if (paused) return;
  const sender = String(a && a.name || "").trim().toLowerCase();
  const i = G ? G.p.findIndex(p => p.n.trim().toLowerCase() === sender) : -1;
  if (!R || i < 0 || R.revealing) return;

  if (a.type === "buzz") return buzz(i);

  // During conducted classic rounds, ONLY the conductor may press letters
  if (a.type === "letter") {
    const l = String(a.value || "").trim().toUpperCase();
    if (R.mode === "round" && R.conductor >= 0) {
      if (i === R.conductor) guess(l, true);
      return;
    }
    if (i === R.turn) guess(l, true);
    return;
  }

  // During conducted classic rounds, ONLY the conductor may submit the full solution
  // (sets R.solving to R.turn so points/penalties apply to the contestant, NOT the conductor)
  if (a.type === "solve") {
    if (R.mode === "final") {
      if (i === R.turn) submit(a.value);
    } else if (R.mode === "round" && R.conductor >= 0) {
      if (i !== R.conductor || R.over || R.busy || isMysteryStep()) return;
      if (!clean(a.value)) return;
      if (R.solving == null) R.solving = R.turn;
      submit(a.value);
    } else {
      if (R.solving == null && i === R.turn) startSolve();
      if (R.solving === i) submit(a.value);
    }
    return;
  }

  // Mystery accept/reject is tapped by the conductor (or solo player)
  if (a.type === "mystery") {
    const allowed = R.conductor >= 0 ? i === R.conductor : i === R.turn;
    if (allowed && R.step === "mystery") mysteryDecision(!!a.value);
    return;
  }

  // Covered card pick is tapped by the active player
  if (a.type === "mysteryCard") {
    if (i === R.turn && R.step === "mysteryCards") pickMysteryCard(+a.value);
    return;
  }

  if (i !== R.turn || R.solving != null) return;
  if (a.type === "spin") spin();
  else if (a.type === "env") pickFinalEnvelope(a.value);
  else if (a.type === "reveal") finalReveal();
  else if (a.type === "nextFinal") nextFinalStep();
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

// Single-host tab lock prevents duplicate TV tabs from wiping /api/host views or stealing actions
const TAB_ID = Math.random().toString(36).slice(2);
const HOST_LOCK_KEY = "gp_active_host";

function claimHostLock() {
  const now = Date.now();
  let cur = null;
  try { cur = JSON.parse(localStorage.getItem(HOST_LOCK_KEY)); } catch (e) {}
  const inGame = !!(G && R);

  if (cur && cur.id !== TAB_ID && now - cur.t < 1500) {
    if (cur.inGame && !inGame) return false;
    if (!cur.inGame && !inGame) return false;
  }
  try {
    localStorage.setItem(HOST_LOCK_KEY, JSON.stringify({ id: TAB_ID, t: now, inGame }));
  } catch (e) {}
  return true;
}

addEventListener("pagehide", () => {
  try {
    const cur = JSON.parse(localStorage.getItem(HOST_LOCK_KEY));
    if (cur && cur.id === TAB_ID) localStorage.removeItem(HOST_LOCK_KEY);
  } catch (e) {}
});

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
    if (!claimHostLock()) {
      setTimeout(loop, 250);
      return;
    }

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
  if (e.ctrlKey || e.metaKey || e.altKey || paused || e.target.matches("input,textarea,select") || !R || !G || R.revealing) return;
  if (R.mode === "choice" || R.mode === "end") return;
  const k = e.key.toUpperCase();
  if ((R.mode === "toss" || R.mode === "cross") && k >= "1" && k <= "6") { e.preventDefault(); buzz(+k - 1); }
  else if (e.key === " ") { e.preventDefault(); spin(); }
  else if (e.key === "Enter" && !e.target.matches("button")) {
    e.preventDefault();
    if (R.over) R.next();
    else if (R.mode === "final" && ["between", "envReveal"].includes(R.phase)) nextFinalStep();
    else startSolve();
  } else if (k.length === 1 && ALPHA.includes(k)) {
    guess(k, false);
  }
});

addEventListener("resize", sizeWheel);
document.fonts && document.fonts.ready.then(drawWheel);

setup();
netStart();