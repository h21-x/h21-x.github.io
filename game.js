/* Overheat, a small game for the H21x homepage. Rules first (no DOM, so they can be tested), then the window. */
(() => {
'use strict';
const SIZE = 8, START = 40, LIMIT = 100, HEAT = 4, WRONG = 6, FAN = 3, FANCOOL = 1.2;   // HEAT: degrees a second from a bug at the CPU
const TUNE = {recharge: 0.12, zap: 2.4, heat: 12, near: 5, cool: 2.5};
const CPU = [[3, 3], [4, 3], [3, 4], [4, 4]];
const PARTS = {
  wall: {name: 'Firewall',  cost: 2, from: 1, tip: 'On a track: slows everything crossing it'},
  av:   {name: 'Antivirus', cost: 3, from: 1, tip: 'Beside a track: zaps a bug in reach'},
  sink: {name: 'Heatsink',  cost: 1, from: 2, tip: 'Beside a track: bugs on it heat the CPU half as fast'},
  fan:  {name: 'Fan',       cost: 3, from: 3, tip: 'Off the track: cools the CPU, and speeds up an Antivirus beside it'}
};
// bursts x [ordinary, tough (2 hits), fast, good processes], seconds between bursts, seconds between arrivals
// bursts x [ordinary, armoured (2 hits), fast, good processes, trojans, worms]
const WAVES = [
  {tracks: 1, income: 5, bursts: 1, mix: [6, 0, 0, 0, 0, 0], rest: 0, gap: 2.2},
  {tracks: 2, income: 2, bursts: 1, mix: [14, 2, 0, 3, 0, 0], rest: 0, gap: 1.5},
  {tracks: 2, income: 3, bursts: 2, mix: [8, 2, 2, 2, 3, 0], rest: 5, gap: 0.8},
  {tracks: 3, income: 4, bursts: 3, mix: [6, 3, 3, 2, 2, 2], rest: 8, gap: 0.7},
  {tracks: 3, income: 3, bursts: 3, mix: [16, 13, 6, 2, 5, 8], rest: 6, gap: 0.14, boss: true}
];
// one click kills any bug but the boss; `heat` is how hot a bug makes the CPU compared with an ordinary one
const KINDS = {bug: {hp: 1, speed: 1, heat: 1}, tough: {hp: 1, speed: 0.8, heat: 1.6}, fast: {hp: 1, speed: 1.6, heat: 1}, good: {hp: 1, speed: 1, heat: 0},
  trojan: {hp: 1, speed: 1, heat: 1.3}, worm: {hp: 1, speed: 0.9, heat: 2}, boss: {hp: 12, speed: 0.22, heat: 2.5}};
const LOCK = {every: 4.5, hold: 3.5};   // the ransomware locks one of your parts
// past wave five every wave bends a rule
const TWISTS = [{name: 'OVERCLOCKED: faster bugs', speed: 1.25}, {name: 'HEATWAVE: hits burn hotter', heat: 1.5}, {name: 'NO SIGNAL: far bugs show only as dots', dark: true}];
const twist = i => i < WAVES.length ? {} : TWISTS[(i - WAVES.length) % TWISTS.length];
const ORDER = ['bug', 'tough', 'fast', 'good', 'trojan', 'worm'], PROBE = 2, SLOW = 3, COMBO = 0.6;
const key = (x, y) => y * SIZE + x;
// one of three after every wave; `max` is how often it can be taken
const PERKS = {
  swat:   {name: 'Big cursor',      text: 'Swat reach +25%', max: 2},
  splash: {name: 'Shockwave',       text: 'A swat also hits bugs beside it', max: 1},
  chain:  {name: 'Chain zap',       text: 'Each zap jumps to a second bug', max: 1},
  zap:    {name: 'New signatures',  text: 'Antivirus zaps 20% faster', max: 2},
  wall:   {name: 'Hard firewall',   text: 'Firewalls slow far harder', max: 1},
  charge: {name: 'Second wind',     text: 'One more throttle each wave', max: 2},
  cash:   {name: 'Overtime',        text: '+3 budget now', max: 9},
  chill:  {name: 'Cold plate',      text: 'Bugs heat the CPU 15% slower', max: 3}
};
const has = (s, id) => s.perks[id] || 0;
// past wave five the last wave keeps growing
function waveDef(i) {
  if (i < WAVES.length) return WAVES[i];
  const last = WAVES[WAVES.length - 1], grow = 1 + 0.16 * (i - WAVES.length + 1);
  return {...last, mix: last.mix.map(n => Math.round(n * grow)), income: 3, gap: Math.max(0.1, last.gap / grow), boss: i % 5 === 4};
}

function random(seed) {
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const turn = ([x, y], k) => k ? turn([SIZE - 1 - y, x], k - 1) : [x, y];

/* A track comes in from one side, bends once or twice and ends on the CPU. */
function makeTracks(rng) {
  const pick = n => Math.floor(rng() * n);
  for (;;) {
    const sides = [0, 1, 2, 3].sort(() => rng() - 0.5).slice(0, 3), used = new Set();
    const tracks = [];
    for (const side of sides) {
      const y0 = pick(SIZE), y1 = 3 + pick(2), bend = pick(2);
      const path = [[0, y0]];
      const to = (x, y) => { let [a, b] = path[path.length - 1];
        while (a !== x || b !== y) { if (a !== x) a += Math.sign(x - a); else b += Math.sign(y - b); path.push([a, b]); } };
      to(1 + bend, y0); to(1 + bend, y1); to(3, y1);
      tracks.push(path.map(p => turn(p, side)));
    }
    const cells = tracks.flatMap(t => t.slice(0, -1)).map(p => key(...p));
    if (tracks.every(t => t.length >= 6) && cells.every(c => !used.has(c) && used.add(c))) return tracks;
  }
}

function create(seed) {
  const rng = random(seed);
  const s = {rng, wave: 0, temp: START, budget: WAVES[0].income, parts: new Map(), tracks: makeTracks(rng),
    bugs: [], queue: [], phase: 'plan', time: 0, ready: 0, total: 0, result: null, perks: {}, offer: [], streak: 0, bonus: 0, charges: 0, slow: 0};
  return s;
}
const liveTracks = s => s.tracks.slice(0, waveDef(s.wave).tracks);
const onTrack = (s, x, y) => s.tracks.some(t => t.slice(0, -1).some(p => p[0] === x && p[1] === y));
const beside = (track, x, y) => track.some(p => Math.abs(p[0] - x) + Math.abs(p[1] - y) === 1);

/* Why a part cannot go on a square, or '' when it can. */
function refusal(s, type, x, y) {
  const part = PARTS[type];
  if (s.phase !== 'plan') return 'Wait for the wave to end';
  if (s.wave + 1 < part.from) return part.name + ' arrives in wave ' + part.from;
  if (s.parts.has(key(x, y))) return 'That square is taken';
  if (CPU.some(c => c[0] === x && c[1] === y)) return 'That is the CPU';
  const track = onTrack(s, x, y);
  if (type === 'wall' && !liveTracks(s).some(t => t.slice(0, -1).some(p => p[0] === x && p[1] === y))) return 'A firewall goes on a track';
  if (type !== 'wall' && track) return 'Keep the track clear for bugs';
  if ((type === 'av' || type === 'sink') && !liveTracks(s).some(t => beside(t, x, y))) return 'Put it beside a track';
  if (s.budget < part.cost) return 'Not enough budget';
  return '';
}
function place(s, type, x, y) {
  const why = refusal(s, type, x, y);
  if (!why) { s.parts.set(key(x, y), {type, x, y, wait: 0}); s.budget -= PARTS[type].cost; }
  return why;
}
function remove(s, x, y) {
  const part = s.phase === 'plan' && s.parts.get(key(x, y));
  if (part) { s.parts.delete(key(x, y)); s.budget += PARTS[part.type].cost; }
  return !!part;
}

function coming(s) {
  const w = waveDef(s.wave), names = ['bugs', 'heavy', 'fast', 'good', 'trojans', 'worms'];
  return w.mix.map((n, i) => n ? `${n * w.bursts} ${names[i]}` : '').filter(Boolean).join(', ') +
    (w.bursts > 1 ? ` in ${w.bursts} bursts` : '') + (w.boss ? ' and RANSOMWARE' : '') + (twist(s.wave).name ? '. ' + twist(s.wave).name : s.wave >= PROBE ? '. They probe your weakest track' : '');
}
const reaches = (p, x, y) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= 1.2;
function cover(s, track) {
  let n = 0;
  for (const p of s.parts.values()) {
    if (p.type === 'av') n += track.filter(c => reaches(p, c[0], c[1])).length;
    if (p.type === 'wall' && track.some(c => c[0] === p.x && c[1] === p.y)) n += 2;
  }
  return n;
}
function route(s, n) {   // from the third wave the weakest track draws the most attackers
  const weights = s.tracks.slice(0, n).map(t => s.wave >= PROBE ? 1 / (1 + cover(s, t)) ** 1.5 : 1);
  let r = s.rng() * weights.reduce((a, b) => a + b, 0);
  return Math.max(0, weights.findIndex(w => (r -= w) <= 0));
}
function throttle(s) {   // once a wave: everything crawls for a moment
  if (s.phase !== 'run' || !s.charges) return false;
  s.charges--; s.slow = SLOW; return true;
}

function run(s) {
  if (s.phase !== 'plan') return;
  const w = waveDef(s.wave), n = w.tracks;
  s.queue = [];
  for (let b = 0, at = 0.6; b < w.bursts; b++, at += w.rest) {
    const list = ORDER.flatMap((kind, i) => Array(w.mix[i] || 0).fill(kind));
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(s.rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    for (const kind of list) { s.queue.push({at, kind, track: route(s, n)}); at += w.gap; }
  }
  const enemies = s.queue.filter(q => q.kind !== 'good');
  s.tally = {bugs: enemies.length, hits: enemies.reduce((sum, q) => sum + KINDS[q.kind].hp, 0), saved: 0, heat: 0, byParts: 0, byTap: 0, wrong: 0};
  if (w.boss) { s.queue.push({at: s.queue[s.queue.length - 1].at * 0.6, kind: 'boss', track: route(s, n)}); s.queue.sort((a, b) => a.at - b.at); }
  s.bugs = []; s.time = 0; s.ready = 0; s.phase = 'run'; s.rate = 0; s.slow = 0; for (const p of s.parts.values()) p.locked = 0; s.charges = s.wave >= 1 ? 1 + has(s, 'charge') : 0; s.bonus = 0;
  for (const p of s.parts.values()) p.wait = p.type === 'fan' ? FAN : 0;
}

const at = (s, bug) => {
  const t = s.tracks[bug.track], i = Math.min(Math.floor(bug.d), t.length - 2), f = Math.min(bug.d - i, 1);
  return [t[i][0] + (t[i + 1][0] - t[i][0]) * f, t[i][1] + (t[i + 1][1] - t[i][1]) * f];
};

function step(s, dt, events) {
  if (s.phase !== 'run') return;
  s.time += dt; s.ready = Math.max(0, s.ready - dt);
  const pace = s.slow > 0 ? 0.3 : 1; s.slow = Math.max(0, s.slow - dt);
  let load = 0;
  while (s.queue.length && s.queue[0].at <= s.time) {
    const q = s.queue.shift();
    s.bugs.push({kind: q.kind, track: q.track, d: 0, hp: KINDS[q.kind].hp + (q.kind === 'boss' ? 4 * Math.max(0, Math.floor(s.wave / 5)) : 0), age: 0, masked: q.kind === 'trojan', lockIn: 2});
    if (q.kind === 'boss' && events) events.push({type: 'boss'});
  }
  for (const b of s.bugs) {
    const [x, y] = at(s, b), wall = s.parts.get(key(Math.round(x), Math.round(y)));
    b.age += dt;
    if (b.kind === 'boss' && (b.lockIn -= dt) <= 0) {
      const free = [...s.parts.values()].filter(p => p.type !== 'sink' && !(p.locked > 0));
      b.lockIn = LOCK.every;
      if (free.length) { const p = free[Math.floor(s.rng() * free.length)]; p.locked = LOCK.hold; if (events) events.push({type: 'lock', at: [p.x, p.y]}); }
    }
    const last = s.tracks[b.track].length - 1;
    if (!b.latched) b.d += dt * pace * (twist(s.wave).speed || 1) * KINDS[b.kind].speed * (wall && wall.type === 'wall' && !(wall.locked > 0) ? (has(s, 'wall') ? 0.18 : 0.35) : 1);
    // a trojan shows itself near an Antivirus, or once it is most of the way in
    if (b.masked && (b.d > last * 0.65 || [...s.parts.values()].some(p => p.type === 'av' && reaches(p, x, y)))) b.masked = false;
    if (b.d >= last) {
      if (b.kind === 'good') b.gone = true;   // a good process just passes through
      else if (!b.latched) { b.latched = true; b.d = last; s.streak = 0; if (events) events.push({type: 'latch'}); }
    }
    // a bug heats the CPU more the closer it is, and keeps heating it for as long as it lives
    if (b.kind !== 'good' && !b.gone) {
      const cooled = [...s.parts.values()].some(p => p.type === 'sink' && beside(s.tracks[b.track], p.x, p.y)),
        close = Math.max(0, Math.min(1, 1 - (last - b.d) / TUNE.near));
      load += TUNE.heat * KINDS[b.kind].heat * close * (cooled ? 0.5 : 1) * (twist(s.wave).heat || 1) * 0.85 ** has(s, 'chill');
    }
  }
  const fans = [...s.parts.values()].filter(p => p.type === 'fan' && !(p.locked > 0)).length * FANCOOL;
  s.rate = load > 0 ? load - fans : -(TUNE.cool + fans);
  s.tally.heat += Math.max(0, s.rate) * dt;
  s.temp = Math.max(START, Math.min(LIMIT, s.temp + s.rate * dt));
  for (const p of s.parts.values()) {
    if (p.locked > 0) { p.locked -= dt; continue; }
    p.wait -= dt;
    if (p.wait > 0) continue;
    if (p.type === 'fan') continue;
    if (p.type === 'av') {
      let best = null;
      for (const b of s.bugs) {
        if (b.gone || b.kind === 'good') continue;
        const [x, y] = at(s, b);
        if (reaches(p, x, y) && (!best || b.d > best.d)) best = b;
      }
      if (best) {
        const fanned = [...s.parts.values()].some(f => f.type === 'fan' && reaches(p, f.x, f.y));
        p.wait = TUNE.zap * (fanned ? COMBO : 1) * 0.8 ** has(s, 'zap'); s.tally.byParts++;
        if (--best.hp <= 0) best.gone = true;
        if (events) events.push({type: 'zap', from: [p.x, p.y], to: at(s, best)});
        if (has(s, 'chain')) {
          const [bx, by] = at(s, best), other = s.bugs.find(b => b !== best && !b.gone && b.kind !== 'good' && Math.hypot(at(s, b)[0] - bx, at(s, b)[1] - by) <= 1.6);
          if (other) { s.tally.byParts++; if (--other.hp <= 0) other.gone = true; if (events) events.push({type: 'zap', from: [bx, by], to: at(s, other)}); }
        }
      } else p.wait = 0;
    }
  }
  s.bugs = s.bugs.filter(b => !b.gone);
  if (s.temp >= LIMIT) { s.temp = LIMIT; finish(s, false); }
  else if (!s.queue.length && !s.bugs.length) finish(s, true);
}

/* A tap swats the nearest bug within reach; a good process only when no bug is under the finger. */
function swat(s, x, y) {
  if (s.phase !== 'run' || s.ready > 0) return null;
  const reach = 0.9 * (1 + 0.25 * has(s, 'swat'));
  let best = null, score = reach;
  for (const b of s.bugs) {   // a bug under the finger always wins over a good process beside it
    if (b.kind === 'good') continue;
    const [bx, by] = at(s, b), d = Math.hypot(bx - x, by - y);
    if (d < score) { best = b; score = d; }
  }
  if (!best) for (const b of s.bugs) {   // a good process is hit only when it is clearly the one tapped
    if (b.kind !== 'good') continue;
    const [bx, by] = at(s, b), d = Math.hypot(bx - x, by - y);
    if (d < 0.5 && d < score) { best = b; score = d; }
  }
  if (!best) return null;
  s.ready = TUNE.recharge;
  if (best.kind === 'good') { best.gone = true; s.temp = Math.min(LIMIT, s.temp + WRONG); s.tally.wrong++; s.streak = 0; }
  else {
    s.bonus += Math.min(++s.streak, 10); s.total += Math.min(s.streak, 10);   // a clean run of hits is worth more and more
    if (has(s, 'splash')) {
      const [bx, by] = at(s, best);
      for (const b of s.bugs) if (b !== best && b.kind !== 'good' && !b.masked && Math.hypot(at(s, b)[0] - bx, at(s, b)[1] - by) <= 1) { s.tally.byTap++; if (--b.hp <= 0) b.gone = true; }
    }
    s.tally.byTap++; if (--best.hp <= 0) best.gone = true;
  }
  s.bugs = s.bugs.filter(b => !b.gone);
  if (s.temp >= LIMIT) finish(s, false);
  else if (!s.queue.length && !s.bugs.length) finish(s, true);
  return best.kind;
}

function finish(s, survived) {
  const t = s.tally, left = t.hits - t.byParts;
  const planning = Math.round(40 * Math.max(0, Math.min(1, 1 - t.heat / 90)));   // the less heat the CPU took, the better the plan
  const tapping = left > 0 ? Math.round(30 * Math.min(1, t.byTap / left)) : 30;
  const spotting = Math.max(0, 30 - 10 * t.wrong);
  s.result = {survived, planning, tapping, spotting, points: planning + tapping + spotting};
  s.total += s.result.points;
  s.phase = !survived ? 'lost' : s.wave === WAVES.length - 1 ? 'won' : 'done';
  const open = Object.keys(PERKS).filter(id => has(s, id) < PERKS[id].max);
  for (let i = open.length - 1; i > 0; i--) { const j = Math.floor(s.rng() * (i + 1)); [open[i], open[j]] = [open[j], open[i]]; }
  s.offer = survived ? open.slice(0, 3) : [];
}
function next(s, perk) {   // on to the next wave, with the chosen upgrade; also carries on past a win
  if (s.phase !== 'done' && s.phase !== 'won') return;
  if (PERKS[perk] && s.offer.includes(perk)) {
    s.perks[perk] = has(s, perk) + 1;
    if (perk === 'cash') s.budget += 3;
  }
  s.temp = START; s.budget += waveDef(s.wave + 1).income; s.wave++;   // the CPU cools down between waves
  s.phase = 'plan'; s.result = null; s.offer = [];
}

const core = {SIZE, START, LIMIT, PARTS, WAVES, CPU, create, refusal, place, remove, run, step, swat, next, at, onTrack, beside, liveTracks, key, coming, cover, throttle, waveDef, twist, PERKS, KINDS, TUNE};
if (typeof module !== 'undefined' && module.exports) { module.exports = core; return; }

/* ---------- the window: a CRT monitor, everything drawn on its curved screen ---------- */
const host = document.querySelector('#overheat .body');
if (!host) return;
const win = host.closest('.win');
const style = document.createElement('style');
style.textContent = `
 #overheat .bar h2{cursor:help}
 .oh-guide{position:absolute;left:6px;top:28px;z-index:5;width:310px;max-width:calc(100% - 12px);background:#ffffe1;border:1px solid #000;box-shadow:3px 3px 0 #0006;padding:8px 12px;font-size:12px;line-height:17px;color:#111;pointer-events:none}
 .oh-guide b{display:block;font-size:13px}.oh-guide ol{margin:6px 0;padding-left:18px}.oh-guide p{margin:6px 0 0}
 #overheat .body{display:flex;justify-content:center;padding:10px}
 .oh{position:relative;width:100%;max-width:max(560px,calc((100vh - 140px)*1.294));aspect-ratio:1100/850}
 .oh>svg{position:absolute;inset:0;width:100%;height:100%}
 .oh canvas{position:absolute;left:21.27%;top:5.65%;width:72.73%;height:70.59%;display:block;touch-action:none;user-select:none;cursor:crosshair;outline:0}
 .oh .ctl{cursor:pointer;outline:0;pointer-events:all}
 .oh .ctl:hover circle,.oh .ctl:hover rect{fill:#e6e1d0}
 .oh .ctl:focus-visible circle,.oh .ctl:focus-visible rect{stroke:#0a246a;stroke-width:4}
 .oh .ctl[data-ctl=power]:active,.oh .ctl[data-ctl=power][aria-pressed=true]{transform:translateY(1px)}
 .oh .pwr{display:none}
 .oh .tip{position:absolute;z-index:6;width:max-content;max-width:200px;background:#ffffe1;color:#111;border:1px solid #000;box-shadow:2px 2px 0 #0006;padding:3px 8px;font-size:12px;line-height:16px;pointer-events:none}
 .oh .keys{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 @media (max-width:700px){#overheat .body{padding:6px 2px}.oh{max-width:460px;aspect-ratio:auto;background:#bdb8a8;border:3px solid;border-color:#e8e4d8 #6d6a60 #6d6a60 #e8e4d8;border-radius:14px;padding:10px 8px 22px}
   .oh>svg{display:none}.oh canvas{position:static;width:100%;height:auto;aspect-ratio:720/1000;box-shadow:0 0 0 5px #23231f}
   .oh .pwr{display:block;position:absolute;right:12px;bottom:2px;width:30px;height:18px;padding:0;font:bold 12px/1 Tahoma}
   .oh::after{content:'H21x  OVERHEAT';position:absolute;left:14px;bottom:4px;font:bold 10px Tahoma;letter-spacing:1px;color:#55524a}}`;
document.head.appendChild(style);

// The glass is bent: a point on it shows the picture from a little further out. The same formula draws the picture,
// places taps and cuts the hole in the front of the case, so all three agree.
const BEND = [0.024, 0.032];
function glassPoint(x, y) {   // where on the glass (-1..1) the picture point x, y appears
  let px = x, py = y;
  for (let i = 0; i < 12; i++) { px = x / (1 + BEND[0] * py * py); py = y / (1 + BEND[1] * px * px); }
  return [px, py];
}
function rim(grow) {   // the outline of the picture in drawing units, pushed out by `grow`
  const pts = [];
  for (let side = 0; side < 4; side++) for (let i = 0; i < 16; i++) {
    const t = i / 8 - 1, [x, y] = [[t, -1], [1, t], [-t, 1], [-1, -t]][side], [px, py] = glassPoint(x, y);
    pts.push(`${(634 + px * (400 + grow)).toFixed(1)} ${(348 + py * (300 + grow)).toFixed(1)}`);
  }
  return 'M' + pts.join('L') + 'Z';
}
// the monitor, seen slightly from its left: front, top and side of the case, the hump of the tube, a swivel base
const slots = (x1, y1, x2, y2, n, dx, dy1, dy2) => Array.from({length: n}, (_, i) => `M${x1} ${y1 + i * dy1}L${x2} ${y2 + i * dy2}`).join('');
const vents = slots(96, 226, 160, 209, 14, 0, 24, 25.6), rear = slots(24, 250, 60, 232, 11, 0, 27, 29);
const knobFace = x => `<circle cx="${x}" cy="706" r="18" fill="url(#ohK)"/><circle cx="${x}" cy="706" r="14" fill="none" stroke="#8a8474" stroke-width="3" stroke-dasharray="3 4.3"/><circle cx="${x}" cy="706" r="10" fill="url(#ohF)"/><path class="mark" d="M${x} 706V691" stroke="#3f3c35" stroke-width="4" stroke-linecap="round"/>`;
host.innerHTML = `<div class="oh"><svg viewBox="0 0 1100 850" aria-hidden="false">
  <defs><linearGradient id="ohF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ebe6d5"/><stop offset=".55" stop-color="#d3ccb8"/><stop offset="1" stop-color="#b4ad99"/></linearGradient>
   <linearGradient id="ohS" x1="0" x2="1"><stop offset="0" stop-color="#77725f"/><stop offset=".75" stop-color="#a29b87"/><stop offset="1" stop-color="#bdb6a1"/></linearGradient>
   <linearGradient id="ohB" x1="0" x2="1"><stop offset="0" stop-color="#403d34"/><stop offset="1" stop-color="#736e60"/></linearGradient>
   <linearGradient id="ohW" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7d7768"/><stop offset=".5" stop-color="#9c9584"/><stop offset="1" stop-color="#d9d3c0"/></linearGradient>
   <linearGradient id="ohK" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f0e2"/><stop offset="1" stop-color="#8f897a"/></linearGradient>
   <radialGradient id="ohG"><stop offset=".55" stop-color="#0000"/><stop offset="1" stop-color="#0000"/></radialGradient></defs>
  <ellipse cx="590" cy="830" rx="420" ry="17" fill="#0000002e"/>
  <ellipse cx="600" cy="826" rx="330" ry="12" fill="#00000040"/>
  <path d="M500 738H772L752 778Q636 796 520 778Z" fill="url(#ohS)"/><ellipse cx="636" cy="779" rx="132" ry="17" fill="url(#ohB)"/><ellipse cx="636" cy="774" rx="118" ry="13" fill="url(#ohS)"/>
  <path d="M418 786Q636 768 854 786L914 814Q636 834 358 814Z" fill="url(#ohF)" stroke="#f3efe2" stroke-width="2"/>
  <path d="M358 814Q636 834 914 814V824Q636 848 358 824Z" fill="#8f897a"/>
  <path d="M76 140L14 196Q8 202 8 212V536Q8 546 16 552L76 608Z" fill="url(#ohB)"/><path d="${rear}" stroke="#24221e" stroke-width="7" stroke-linecap="round"/>
  <path d="M188 9L84 62Q74 68 74 80V672Q74 684 84 690L188 743Z" fill="url(#ohS)"/>
  <path d="M188 9L84 62Q80 65 77 69L188 22Z" fill="#cbc4af"/>
  <path d="M168 34V720" stroke="#6b6657" stroke-width="3"/><path d="M172 32V722" stroke="#c9c2ad" stroke-width="1.5"/>
  <path d="${vents}" stroke="#3f3c34" stroke-width="9" stroke-linecap="round"/><path d="${vents}" stroke="#c6bfaa" stroke-width="2" stroke-linecap="round" transform="translate(0 6)"/>
  <rect x="178" y="8" width="912" height="736" rx="34" fill="url(#ohF)" stroke="#f6f2e6" stroke-width="3"/>
  <rect x="188" y="18" width="892" height="716" rx="27" fill="none" stroke="#a7a08d" stroke-width="1.5"/>
  <path d="${rim(27)}" fill="url(#ohW)" stroke="url(#ohW)" stroke-width="20" stroke-linejoin="round"/>
  <path d="${rim(10)}" fill="#1c1d18" stroke="#1c1d18" stroke-width="18" stroke-linejoin="round"/>
  <path d="${rim(1)}" fill="#0a0d0b" stroke="#0a0d0b" stroke-width="10" stroke-linejoin="round"/>
  <path d="M192 672H1076" stroke="#9b9482" stroke-width="2"/><path d="M192 675H1076" stroke="#efeadb" stroke-width="1.5"/>
  <rect x="228" y="688" width="232" height="38" rx="7" fill="#c3bca8" stroke="#8a8474" stroke-width="1.5"/>
  <text x="242" y="716" style="font:bold 28px Tahoma,sans-serif" fill="#4a473f" letter-spacing="3">H21x</text>
  <text x="336" y="713" style="font:bold 15px Tahoma,sans-serif" fill="#6d6a60" letter-spacing="4">OVERHEAT</text>
  <path d="${slots(560, 692, 710, 692, 5, 0, 8, 8)}" stroke="#8a8474" stroke-width="3.5" stroke-linecap="round"/>
  <g stroke="#6d6a60" stroke-width="2">
   <g class="ctl" data-ctl="bright" role="button" tabindex="0" aria-label="Brightness knob">${knobFace(820)}</g>
   <g class="ctl" data-ctl="contrast" role="button" tabindex="0" aria-label="Contrast knob">${knobFace(878)}</g>
   <rect x="934" y="686" width="76" height="42" rx="10" fill="#8f897a"/>
   <g class="ctl" data-ctl="power" role="button" tabindex="0" aria-label="Power" aria-pressed="true"><rect x="939" y="689" width="66" height="34" rx="8" fill="url(#ohF)"/><path d="M972 697v10M964 701a11 11 0 1 0 16 0" fill="none" stroke="#4a473f" stroke-width="3" stroke-linecap="round"/></g></g>
  <g style="font:bold 10px Tahoma,sans-serif" fill="#6d6a60" text-anchor="middle"><text x="820" y="738">BRIGHT</text><text x="878" y="738">CONTRAST</text><text x="972" y="740">POWER</text></g>
  <circle cx="1042" cy="706" r="11" fill="#8f897a"/><circle class="led" cx="1042" cy="706" r="7" fill="#4bd46a"/><circle cx="1040" cy="704" r="2" fill="#ffffffa0"/>
 </svg>
 <button class="pwr" aria-label="Power" aria-pressed="true"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#333" stroke-width="3" stroke-linecap="round" aria-hidden="true" style="display:block;margin:auto"><path d="M12 2v9M7 6a8 8 0 1 0 10 0"/></svg></button>
 <canvas tabindex="0" role="application" aria-label="Overheat. Keys 1 to 4 choose a part, R runs the wave, P pauses."></canvas>
 <div class="keys">${Object.entries(PARTS).map(([id, p]) => `<button data-part="${id}">${p.name}, costs ${p.cost}</button>`).join('')}<button class="run">Run the wave</button><span role="status"></span></div></div>`;
const canvas = host.querySelector('canvas'), says = host.querySelector('[role=status]');
const src = document.createElement('canvas'), g = src.getContext('2d');
const narrow = matchMedia('(max-width:700px)');
const BEST = 'h21x-overheat';
const best = () => { try { return +localStorage.getItem(BEST) || 0; } catch (e) { return 0; } };
// the five best runs, kept in this browser
const SCORES = 'h21x-overheat-scores';
function board() {
  try {
    const list = JSON.parse(localStorage.getItem(SCORES));
    if (Array.isArray(list)) return list.filter(e => e && e.p > 0).slice(0, 5);
  } catch (e) {}
  return best() ? [{p: best(), w: 0, id: 0}] : [];
}
function keep(id, points, wave) {   // one line per run, updated as the run goes on
  if (!points) return;
  const list = board().filter(e => e.id !== id).concat({p: points, w: wave, id}).sort((a, b) => b.p - a.p).slice(0, 5);
  try { localStorage.setItem(SCORES, JSON.stringify(list)); localStorage.setItem(BEST, list[0].p); } catch (e) {}
}
const row = (e, i, id) => `${e.id === id ? '\u25b6' : ' '}${i + 1}. ${String(e.p).padStart(6)}  ${e.w ? 'wave ' + String(e.w).padEnd(2) : '       '}`;
let s, menu = null, drag = null, chosen = null, paused = false, frame = 0, last = 0, zaps = [], shake = 0, note = '', dirty = true, card = null, hits = [];

// ---------- the tube: curved glass, scan lines, and a fault now and then. It draws only when something changes.
let gl = canvas.getContext('webgl', {antialias: false, alpha: false, depth: false, powerPreference: 'low-power'}), uni = {}, flat = !gl;
if (gl) {
  const shader = (type, code) => { const h = gl.createShader(type); gl.shaderSource(h, code); gl.compileShader(h); return h; };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, 'attribute vec2 a;varying vec2 p;void main(){p=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `precision mediump float;varying vec2 p;uniform sampler2D t;uniform vec2 res;
    uniform float seed,band,tear,dots,line,roll,open,wide,flash,dim,bri,con;
    float rnd(vec2 v){return fract(sin(dot(v,vec2(12.9898,78.233)))*43758.5453);}
    void main(){
      vec2 c=p*2.-1.; vec2 q=c*c; c*=vec2(1.+${BEND[0]}*q.y, 1.+${BEND[1]}*q.x); vec2 u=c*.5+.5;
      vec2 e=(1.-abs(c))*res*.5; float r=res.y*.035; float edge=clamp(r-length(max(r-e,0.))+.5,0.,1.);   // rounded, smooth edge
      vec3 glass=vec3(.039,.051,.043)+.028*(1.-smoothstep(0.,.55,length((p-vec2(.3,.18))*vec2(1.,1.7))));
      vec2 k=vec2(u.x-.5,u.y-.5-(rnd(vec2(seed,1.))-.5)*.006*flash);
      float inside=(1.-smoothstep(wide*.5-.004,wide*.5,abs(k.x)))*(1.-smoothstep(open*.5-.002,open*.5+.002,abs(k.y)));
      float halo=flash*exp(-abs(k.y)*90./max(.15,wide))*(1.-smoothstep(wide*.5,wide*.5+.04,abs(k.x)));
      u=k/vec2(1.,max(open,.004))+.5;
      float near=1.-smoothstep(0.,.045,abs(u.y-band));
      u.x+=tear*near*(sin(u.y*240.+seed)*.005+.005);
      float o=.0005+tear*near*.004;
      vec3 col=vec3(texture2D(t,u+vec2(o,0.)).r, texture2D(t,u).g, texture2D(t,u-vec2(o,0.)).b);
      col*=1.06*(.89+.11*step(1.,mod(gl_FragCoord.y,3.)));                 // scan lines follow screen pixels, so they never shimmer
      col*=1.05-.12*dot(q,q)-.06*(q.x+q.y);
      col+=roll*.05*(1.-smoothstep(0.,.1,abs(u.y-band)));
      col+=line*(1.-smoothstep(0.,.004,abs(u.y-band)))*.55;
      col+=dots*step(.9965,rnd(floor(u*vec2(260.,200.))+seed))*.9;
      col=(col-.3)*con+.3; col*=bri;
      col=mix(col,vec3(.85,1.,.9),flash*.85)*(1.-.25*flash*step(.5,rnd(vec2(seed,2.))));
      vec3 lit=mix(glass,col+glass*.4,inside*dim*edge)+vec3(.55,.8,.65)*halo*.7*dim*edge;
      gl_FragColor=vec4(lit,1.);
    }`));
  gl.linkProgram(prog);
  if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    for (const n of ['res', 'seed', 'band', 'tear', 'dots', 'line', 'roll', 'open', 'wide', 'flash', 'dim', 'bri', 'con']) uni[n] = gl.getUniformLocation(prog, n);
  } else flat = true;
}
const g2 = flat ? (gl ? null : canvas.getContext('2d')) : null;
// where a point of the glass comes from on the flat picture: the shader's own bend, so taps land where they look
function bend(x, y) {
  if (flat) return [x, y];
  const cx = x * 2 - 1, cy = y * 2 - 1;
  return [(cx * (1 + BEND[0] * cy * cy) + 1) / 2, (cy * (1 + BEND[1] * cx * cx) + 1) / 2];
}
let fault = {kind: '', left: 0, band: 0.5}, seed = 1;
function glitch(kind, left, band) { fault = {kind: kind || ['tear', 'line', 'dots', 'roll'][Math.floor(Math.random() * 4)], left: left || 0.12 + Math.random() * 0.3, band: band ?? Math.random()}; if (fault.kind === 'roll' && !left) { fault.left = 1.1; fault.band = -0.1; } }

// switching on and off, as an old set does: [seconds, height, width, glow, light]
const OFF = [[0, 1, 1, 0, 1], [0.16, 0.006, 1, 1, 1], [0.22, 0.012, 0.92, 1, 1], [0.3, 0.005, 0.55, 1, 1], [0.34, 0.009, 0.68, 1, 0.8], [0.48, 0.005, 0.03, 1, 1], [0.62, 0.012, 0.014, 1, 0.8], [1, 0.004, 0.004, 1, 0]];
const ON = [[0, 0.004, 0.004, 1, 0], [0.1, 0.012, 0.015, 1, 1], [0.24, 0.005, 0.42, 1, 1], [0.3, 0.008, 0.28, 1, 0.7], [0.45, 0.006, 1, 1, 1], [0.55, 0.014, 0.96, 1, 0.8], [0.62, 0.006, 1, 1, 1], [0.82, 1, 1, 0.55, 1], [1.15, 1, 1, 0, 1]];
let power = true, since = 9;
const switching = () => since < (power ? ON : OFF).at(-1)[0];
function picture() {
  const keys = power ? ON : OFF;
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] < since) i++;
  const a = keys[i - 1], b = keys[i], f = Math.max(0, Math.min(1, (since - a[0]) / (b[0] - a[0])));
  return a.map((v, j) => v + (b[j] - v) * f);
}
const LEVELS = [0.55, 0.75, 1, 1.2, 1.4];
const KEEP = 'h21x-overheat-tube';
let bright = 2, contrast = 2;
try { [bright, contrast] = (localStorage.getItem(KEEP) || '2,2').split(',').map(n => LEVELS[+n] ? +n : 2); } catch (e) {}
let osd = 0, osdText = '';
function turnKnobs() {
  host.querySelector('[data-ctl=bright] .mark').setAttribute('transform', `rotate(${(bright - 2) * 55} 820 706)`);
  host.querySelector('[data-ctl=contrast] .mark').setAttribute('transform', `rotate(${(contrast - 2) * 55} 878 706)`);
}
function knob(which, by) {
  if (!power) return;
  const turned = v => by ? Math.max(0, Math.min(4, v + by)) : (v + 1) % 5;
  if (which === 'bright') bright = turned(bright); else contrast = turned(contrast);
  const v = which === 'bright' ? bright : contrast;
  osdText = (which === 'bright' ? 'BRIGHT ' : 'CONTRAST ') + '\u25ae'.repeat(v + 1) + '\u25af'.repeat(4 - v); osd = 1.6; dirty = true;
  try { localStorage.setItem(KEEP, bright + ',' + contrast); } catch (e) {}
  turnKnobs(); beep(700, 700, 0.03);
}
function togglePower() {
  power = !power; since = 0; drag = null; menu = null; hover = null; dirty = true;
  if (!power && s.phase === 'run') pause(true);
  host.querySelector('.led').setAttribute('fill', power ? '#4bd46a' : '#8a5a20');
  for (const b of host.querySelectorAll('[data-ctl=power],.pwr')) b.setAttribute('aria-pressed', power);
  says.textContent = power ? 'Monitor on.' : 'Monitor off.';
  if (power) beep(90, 1400, 0.35, 'sawtooth', 0.03); else beep(1400, 60, 0.3, 'sawtooth', 0.04);
}

// the flat picture is drawn at the size it is shown, so text stays sharp
let LW = 960, LH = 720, texW = 0, texH = 0;
function resize() {
  const ratio = Math.min(devicePixelRatio || 1, 1.5);
  const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
  if (!w || !h) return false;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; dirty = true; }
  return true;
}
function show() {   // one frame: repaint the picture only if it changed, then put it on the glass
  if (!resize()) return;
  const w = canvas.width, h = canvas.height;
  if (dirty) {
    paint();
    if (!flat) {
      if (texW !== src.width || texH !== src.height) { texW = src.width; texH = src.height; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src); }
      else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGB, gl.UNSIGNED_BYTE, src);
    }
    dirty = false;
  }
  const [, tallness, across, glow, light] = picture(), on = kind => fault.left > 0 && fault.kind === kind ? 1 : 0;
  if (!flat) {
    gl.viewport(0, 0, w, h); gl.uniform2f(uni.res, w, h); gl.uniform1f(uni.seed, seed = (seed + 1.37) % 97);
    gl.uniform1f(uni.band, fault.band); for (const k of ['tear', 'line', 'dots', 'roll']) gl.uniform1f(uni[k], on(k));
    gl.uniform1f(uni.open, tallness); gl.uniform1f(uni.wide, across); gl.uniform1f(uni.flash, glow); gl.uniform1f(uni.dim, light);
    gl.uniform1f(uni.bri, LEVELS[bright]); gl.uniform1f(uni.con, LEVELS[contrast]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  } else if (g2) {   // no WebGL: the same switching, drawn flat
    const pw = w * across, ph = Math.max(2, h * tallness);
    g2.filter = `brightness(${LEVELS[bright]}) contrast(${LEVELS[contrast]})`;
    g2.fillStyle = '#090b0a'; g2.fillRect(0, 0, w, h); g2.globalAlpha = light;
    g2.drawImage(src, (w - pw) / 2, (h - ph) / 2, pw, ph);
    if (glow > 0) { g2.globalAlpha = light * glow; g2.fillStyle = '#d9ffe6'; g2.fillRect((w - pw) / 2, (h - ph) / 2, pw, ph); }
    g2.globalAlpha = 1;
  }
}

// sounds are made on the spot; off until the visitor turns them on
const SOUND = 'h21x-overheat-sound';
let loud = false, audio = null;
try { loud = localStorage.getItem(SOUND) === '1'; } catch (e) {}
function beep(from, to, length, type = 'square', level = 0.04) {
  if (!loud) return;
  try {
    audio = audio || new AudioContext();
    const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime;
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length);
    v.gain.setValueAtTime(level, t); v.gain.exponentialRampToValueAtTime(0.001, t + length);
    o.connect(v).connect(audio.destination); o.start(t); o.stop(t + length);
  } catch (e) {}
}
let bits = [], notes = [], rings = [], hover = null;
function splat(x, y, colour) {
  for (let i = 0; i < 9; i++) { const a = Math.random() * 6.28, v = 90 + Math.random() * 170;
    bits.push({x: mid(x), y: mid(y), dx: Math.cos(a) * v, dy: Math.sin(a) * v, left: 0.32, colour}); }
}
const say = (text, x, y, colour) => notes.push({text, x, y, colour, left: 0.9});
function age(dt) {
  for (const p of bits) { p.x += p.dx * dt; p.y += p.dy * dt; p.left -= dt; }
  for (const n of notes) { n.y -= 40 * dt; n.left -= dt; }
  for (const r of rings) r.left -= dt;
  bits = bits.filter(p => p.left > 0); notes = notes.filter(n => n.left > 0); rings = rings.filter(r => r.left > 0);
  zaps = zaps.filter(z => (z.left -= dt) > 0); shake = Math.max(0, shake - dt);
}
const busy = () => bits.length || notes.length || rings.length || zaps.length || shake > 0;

// pixel art: each letter is a colour, a dot is clear
const INK = {r: '#d5302a', p: '#e56bb0', q: '#9c3a75', k: '#1a1a1a', r: '#e0433b', d: '#8f1f1a', g: '#59c46a', G: '#2c7a3b', y: '#f2c230', o: '#d9772a', s: '#c9c5bb', S: '#85827a', b: '#4a7ac8', w: '#fff'};
const ART = {
  bug:  ['k...kk...k', '.k.rrrr.k.', '..rwrrwr..', 'kkrrrrrrkk', '..rrrrrr..', 'kkrrrrrrkk', '..drrrrd..', '.k.dddd.k.', 'k........k'],
  tough:['k..kkkk..k', '.kkddddkk.', '.dwddddwd.', 'kdddssdddk', 'kddsSSsddk', 'kdddssdddk', '.dddddddd.', '.kkddddkk.', 'k..k..k..k'],
  fast: ['....kk....', '...ryyr...', '..rwyywr..', 'kk.yyyy.kk', '...yyyy...', 'kk.oyyo.kk', '...oooo...', '....oo....'],
  good: ['...GGGG...', '..GggggG..', '.GgwggwgG.', '.GggggggG.', '.GgGggGgG.', '.GggGGggG.', '..GggggG..', '...GGGG...'],
  worm: ['..pppp....', '.pwkpwkp..', '.pppppppp.', '..qqqqppp.', '......pppp', '...ppppqq.', '..pppqq...', '..pp......', '...pppp...'],
  mite: ['.k....k.', '..pppp..', '.pwppwp.', 'kppppppk', '.qppppq.', 'k.qqqq.k'],
  boss: ['...kkkkkk...', '..kk....kk..', '..kk....kk..', 'rrrrrrrrrrrr', 'rwkrrrrrrkwr', 'rrwkrrrrkwrr', 'rrrrrrrrrrrr', 'rrkwkwkwkwrr', 'rrrkkkkkkrrr', 'rrrrrrrrrrrr', '.r.r....r.r.'],
  wall: ['oooooooooo', 'oookoooook', 'kkkkkkkkkk', 'okoooookoo', 'kkkkkkkkkk', 'oooookoooo', 'kkkkkkkkkk', 'ookoooooko', 'oooooooooo'],
  av:   ['bbbbbbbbbb', 'bwwwwwwwwb', 'bwbbyybbwb', 'bwbyyybbwb', 'bwbyyyybwb', '.bwbyybwb.', '..bwybwb..', '...bwwb...', '....bb....'],
  sink: ['s.s.s.s.s.', 'S.S.S.S.S.', 'S.S.S.S.S.', 'S.S.S.S.S.', 'S.S.S.S.S.', 'ssssssssss', 'SSSSSSSSSS', '.k..k..k..'],
  fan:  ['..ssssss..', '.sSwwSSSs.', 'sSSwwwSwws', 'sSSSwwwwws', 'sSwwkkwwSs', 'swwwwwSSSs', 'swwSwwwSSs', '.sSSSwwSs.', '..ssssss..']
};
function sprite(name, cx, cy, scale) {
  const rows = ART[name], w = rows[0].length * scale, h = rows.length * scale;
  rows.forEach((row, j) => [...row].forEach((c, i) => { if (INK[c]) { g.fillStyle = INK[c]; g.fillRect(Math.round(cx - w / 2) + i * scale, Math.round(cy - h / 2) + j * scale, scale, scale); } }));
}

function face(x, y, t) {
  const mood = t >= 80 ? 2 : t >= 60 ? 1 : 0, px = (i, j, w, h, c) => { g.fillStyle = c; g.fillRect(x + i * 6, y + j * 6, w * 6, h * 6); };
  for (const side of [-7, 4]) {
    if (mood === 2) { px(side, -4, 3, 4, '#fff'); px(side + 1, -3, 1, 2, '#1a1a1a'); }
    else { px(side, -3, 3, mood ? 2 : 3, '#fff'); px(side + 1, mood ? -3 : -2, 1, 2, '#1a1a1a'); }
  }
  if (mood === 0) { px(-4, 2, 1, 1, '#fff'); px(-3, 3, 6, 1, '#fff'); px(3, 2, 1, 1, '#fff'); }
  else if (mood === 1) px(-3, 3, 6, 1, '#fff');
  else { px(-3, 2, 6, 4, '#1a1a1a'); px(-2, 4, 4, 2, '#e0433b'); }
  if (mood) { px(9, -5, 1, 1, '#8fd0ff'); px(8, -4, 3, 2, '#8fd0ff'); }
  if (mood === 2) { px(-11, -2, 1, 1, '#8fd0ff'); px(-12, -1, 3, 2, '#8fd0ff'); }
}

const trend = () => s.phase !== 'run' ? '' : s.rate > 0.3 ? ' \u25b2' : s.rate < -0.3 ? ' \u25bc' : '';
const C = 80, mid = v => v * C + C / 2;   // one square is 80 canvas dots
function drawBoard() {
  g.save(); g.beginPath(); g.rect(0, 0, 640, 640); g.clip(); g.fillStyle = '#1f4a35'; g.fillRect(0, 0, 640, 640);
  if (shake > 0) g.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
  g.strokeStyle = '#2b5e45'; g.lineWidth = 2;
  for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(i * C, 0); g.lineTo(i * C, 640); g.moveTo(0, i * C); g.lineTo(640, i * C); g.stroke(); }
  for (const t of liveTracks(s)) {
    g.lineJoin = 'miter'; g.lineCap = 'butt';
    for (const [width, colour] of [[34, '#163628'], [6, '#b59a45']]) {
      g.strokeStyle = colour; g.lineWidth = width; g.beginPath();
      t.forEach((p, i) => i ? g.lineTo(mid(p[0]), mid(p[1])) : g.moveTo(mid(p[0]), mid(p[1])));
      g.stroke();
    }
    if ([...s.parts.values()].some(p => p.type === 'sink' && beside(t, p.x, p.y))) {   // a cooled track glows blue
      g.strokeStyle = '#8fd0ff'; g.lineWidth = 2; g.beginPath(); t.forEach((p, i) => i ? g.lineTo(mid(p[0]), mid(p[1]) + 12) : g.moveTo(mid(p[0]), mid(p[1]) + 12)); g.stroke();
    }
    const ax = mid(t[0][0]), ay = mid(t[0][1]), dx = t[1][0] - t[0][0], dy = t[1][1] - t[0][1];
    g.fillStyle = '#e0433b'; g.beginPath();                                          // where they come in, and which way
    g.moveTo(ax + dx * 18, ay + dy * 18); g.lineTo(ax - dx * 14 - dy * 18, ay - dy * 14 + dx * 18); g.lineTo(ax - dx * 14 + dy * 18, ay - dy * 14 - dx * 18); g.fill();
  }
  const hot = (s.temp - START) / (LIMIT - START);
  g.fillStyle = '#c9c5bb'; for (let i = 0; i < 6; i++) for (const [x, y, w, h] of [[252 + i * 26, 228, 10, 12], [252 + i * 26, 400, 10, 12], [228, 252 + i * 26, 12, 10], [400, 252 + i * 26, 12, 10]]) g.fillRect(x, y, w, h);
  g.fillStyle = '#23231f'; g.fillRect(240, 240, 160, 160);
  g.fillStyle = `rgb(${Math.round(70 + 170 * hot)},${Math.round(130 - 80 * hot)},${Math.round(90 - 50 * hot)})`; g.fillRect(256, 256, 128, 128);
  face(320, 300, s.temp);
  g.fillStyle = '#fff'; g.font = 'bold 30px Tahoma,sans-serif'; g.textAlign = 'center'; g.fillText(Math.round(s.temp) + '\u00b0C', 320, 374);
  if (flash && flash.left > 0) { g.fillStyle = '#ff5a4a99'; g.fillRect(flash.x * C + 4, flash.y * C + 4, C - 8, C - 8); }
  const showing = s.phase === 'plan' ? (drag && drag.moved ? drag.type : chosen) : null;
  if (showing) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++)
    if (!refusal(s, showing, x, y)) {
      g.fillStyle = '#f2c23030'; g.fillRect(x * C + 6, y * C + 6, C - 12, C - 12);
      g.strokeStyle = '#ffe682d0'; g.lineWidth = 3; g.strokeRect(x * C + 7, y * C + 7, C - 14, C - 14); }
  for (const p of s.parts.values()) if (p.type === 'fan') for (const a of s.parts.values()) if (a.type === 'av' && Math.max(Math.abs(a.x - p.x), Math.abs(a.y - p.y)) <= 1) {
    g.strokeStyle = '#8fd0ffaa'; g.lineWidth = 6; g.beginPath(); g.moveTo(mid(p.x), mid(p.y)); g.lineTo(mid(a.x), mid(a.y)); g.stroke(); }
  for (const p of s.parts.values()) {
    sprite(p.type, mid(p.x), mid(p.y), 6);
    if (p.locked > 0) { g.fillStyle = '#d5302acc'; g.fillRect(mid(p.x) - 34, mid(p.y) - 34, 68, 68); sprite('boss', mid(p.x), mid(p.y), 4); }
    if (p.type === 'av' && s.phase === 'plan') { g.strokeStyle = '#4a7ac866'; g.lineWidth = 4; g.strokeRect((p.x - 1) * C + 2, (p.y - 1) * C + 2, 3 * C - 4, 3 * C - 4); }
  }
  if (showing && hover && !refusal(s, showing, hover[0], hover[1])) {   // the part under the pointer, and its reach
    const [hx, hy] = hover;
    g.globalAlpha = 0.6; sprite(showing, mid(hx), mid(hy), 6); g.globalAlpha = 1;
    if (showing === 'av') { g.fillStyle = '#4a7ac83a'; g.fillRect((hx - 1) * C, (hy - 1) * C, 3 * C, 3 * C); }
  }
  for (const b of s.bugs) {
    const [x, y] = at(s, b);
    // NO SIGNAL: a bug far from the CPU and from every Antivirus shows only as a dot
    if (twist(s.wave).dark && b.kind !== 'boss' && b.d < s.tracks[b.track].length - 4.5 && ![...s.parts.values()].some(p => p.type === 'av' && reaches(p, x, y))) {
      g.fillStyle = '#4f9a62'; g.fillRect(mid(x) - 5, mid(y) - 5, 10, 10); continue;
    }
    g.save(); g.translate(mid(x), mid(y)); g.rotate(Math.sin(b.age * (b.kind === 'fast' ? 26 : 14)) * (b.kind === 'good' || b.masked ? 0.04 : 0.16));
    sprite(b.kind === 'trojan' ? (b.masked ? 'good' : 'bug') : b.kind, 0, 0, b.kind === 'boss' ? 8 : b.kind === 'tough' ? 6 : 5);
    g.restore();
    if (b.kind === 'boss') { const full = KINDS.boss.hp + 4 * Math.floor(s.wave / 5);
      g.fillStyle = '#000'; g.fillRect(mid(x) - 46, mid(y) - 62, 92, 12); g.fillStyle = '#ff5a48'; g.fillRect(mid(x) - 44, mid(y) - 60, 88 * b.hp / full, 8); }
    if (b.masked && b.age % 1.2 < 0.22) { g.fillStyle = '#ff2a1a'; g.fillRect(mid(x) - 10, mid(y) - 7, 6, 6); g.fillRect(mid(x) + 5, mid(y) - 7, 6, 6); }   // the tell
    if (b.kind === 'trojan' && !b.masked) { g.strokeStyle = '#59c46a'; g.lineWidth = 3; g.strokeRect(mid(x) - 22, mid(y) - 20, 44, 40); }
    if (b.latched) { g.strokeStyle = Math.floor(b.age * 6) % 2 ? '#ff5a48' : '#ffb0a0'; g.lineWidth = 3; g.strokeRect(mid(x) - 28, mid(y) - 28, 56, 56); }
  }
  g.strokeStyle = '#8fd0ff'; g.lineWidth = 5;
  for (const z of zaps) { g.beginPath(); g.moveTo(mid(z.from[0]), mid(z.from[1])); g.lineTo(mid(z.to[0]), mid(z.to[1])); g.stroke(); }
  for (const p of bits) { g.fillStyle = p.colour; g.fillRect(p.x - 4, p.y - 4, 8, 8); }
  g.lineWidth = 3;
  for (const r of rings) { g.strokeStyle = `rgba(255,255,255,${r.left * 3})`; g.beginPath(); g.arc(r.x, r.y, 34 - r.left * 90, 0, 6.29); g.stroke(); }
  g.font = 'bold 34px Tahoma,sans-serif';
  for (const n of notes) { g.fillStyle = '#000'; g.fillText(n.text, n.x + 2, n.y + 2); g.fillStyle = n.colour; g.fillText(n.text, n.x, n.y); }
  if (s.phase === 'run') { g.fillStyle = '#000a'; g.fillRect(8, 620, 120, 12); g.fillStyle = s.ready > 0 ? '#f2c230' : '#59c46a'; g.fillRect(10, 622, 116 * (1 - s.ready / TUNE.recharge), 8); }
  g.restore();
}

const HINTS = [
  'Heat rises while bugs are near the CPU and falls when they are dead. One click kills a bug.',
  'Green processes are good: let them through. THROTTLE slows everything, once a wave.',
  'Trojans pose as green ones: watch for red eyes. Bugs now pick your weakest track.',
  'Worms burn twice as hot. Click them first.',
  'Everything at once. A Fan beside an Antivirus makes it zap faster.'
];
let flash = null, intro = true, banner = null, introTime = 0;
// block letters drawn by hand, 5 squares wide and 7 high
const GLYPHS = {O: '.###.#...##...##...##...##...#.###.', V: '#...##...##...##...##...#.#.#...#..', E: '######....#....####.#....#....#####', R: '####.#...##...#####.#.#..#..#.#...#',
  H: '#...##...##...#######...##...##...#', A: '.###.#...##...#######...##...##...#', T: '#####..#....#....#....#....#....#..'};
const TEASE = ['', 'Something green is coming. Don\u2019t hit it.', 'Some of the green ones are lying.', 'It burns twice as hot.', 'Something big wants your files.'];
const NEW = ['', 'GREEN PROCESSES + THROTTLE', 'TROJANS: WATCH THE EYES', 'WORMS: TWICE THE HEAT', 'EVERYTHING AT ONCE'];
const RANKS = [[0, 'INTERN'], [2, 'HELPDESK'], [3, 'TECHNICIAN'], [4, 'SYSADMIN'], [5, 'ROOT'], [8, 'KERNEL LEGEND']];
const rank = cleared => RANKS.filter(r => cleared >= r[0]).at(-1)[1];
function logo(x, y, unit) {
  [...'OVERHEAT'].forEach((ch, n) => {
    const bob = Math.round(Math.sin(introTime * 3 - n * 0.6) * 4);
    [...GLYPHS[ch]].forEach((bit, i) => {
      if (bit !== '#') return;
      const bx = x + n * unit * 6 + (i % 5) * unit, by = y + Math.floor(i / 5) * unit + bob;
      g.fillStyle = '#5a1710'; g.fillRect(bx + 5, by + 5, unit, unit);
      g.fillStyle = ['#ffe682', '#ffd04a', '#ffb33a', '#ff9530', '#ff7428', '#f25522', '#e0433b'][Math.floor(i / 5)]; g.fillRect(bx, by, unit, unit);
    });
  });
}
function title(W, H) {
  const cx = W / 2, unit = Math.floor((W - 90) / 48), tall = H > W;
  logo(cx - unit * 23.5, tall ? 200 : 120, unit);
  const y = (tall ? 200 : 120) + unit * 7 + 56;
  text('Keep the CPU alive. Stop the bugs.', cx, y, 24, '#cfe8d4', 'center');
  g.save(); g.translate(0, y + 70);                       // a little parade
  ['bug', 'fast', 'worm', 'tough', 'good', 'bug', 'mite'].forEach((kind, i) => {
    const px = ((introTime * 90 + i * (W + 80) / 7) % (W + 80)) - 40;
    g.save(); g.translate(px, 0); g.rotate(Math.sin(introTime * 12 + i) * 0.16); sprite(kind, 0, 0, 7); g.restore();
  });
  g.restore();
  if (Math.floor(introTime * 2) % 2 === 0) text('\u25b6  CLICK TO START', cx, y + 170, 32, '#fff', 'center');
  const list = board();
  if (!list.length) text('Five waves. One CPU. Then endless.', cx, y + 224, 20, '#ffe682', 'center');
  else { text('HIGH SCORES', cx, y + 222, 22, '#ffe682', 'center'); list.forEach((e, i) => text(row(e, i), cx, y + 250 + i * 25, 19, i ? '#cfe8d4' : '#fff', 'center')); }
  hits = [{x: 0, y: 0, w: W, h: H, id: 'start', action: () => { intro = false; dirty = true; beep(500, 1000, 0.2, 'triangle', 0.06); }}];
}
const locked = id => s.wave + 1 < PARTS[id].from;
const hintText = () => HINTS[s.wave] || 'Endless: how long can you keep it cool?';
function say2(text) { note = text; says.textContent = text; dirty = true; }
const free = id => !locked(id) && s.budget >= PARTS[id].cost;
function why(id) {
  const p = PARTS[id];
  return locked(id) ? `${p.name} arrives in wave ${p.from}.` : `${p.name} costs ${p.cost} and you have ${s.budget}. Drag a placed part off the board to get its cost back.`;
}
function pickPart(id) {
  if (s.phase !== 'plan') return say2('Parts are placed between waves.');
  menu = null;
  if (chosen === id) { chosen = null; return say2('Closed.'); }
  chosen = id; say2(free(id) ? `Tap a lit square, or drag the ${PARTS[id].name} there.` : why(id));
  beep(500, 700, 0.05);
}
function put(id, x, y) {   // place a new part and say what happened
  if (!free(id)) { beep(150, 100, 0.1); say2(why(id)); return false; }
  const no = place(s, id, x, y);
  if (no) { flash = {x, y, left: 0.3}; beep(150, 100, 0.1); say2(no + '.'); return false; }
  beep(300, 600, 0.07); say2(`${PARTS[id].name} placed.`); return true;
}
function takeBack(x, y) {
  const p = s.parts.get(key(x, y));
  if (!p || !remove(s, x, y)) return;
  menu = null; beep(400, 250, 0.08); say2(`${PARTS[p.type].name} removed, ${PARTS[p.type].cost} back.`);
}
function tile(x, y) {   // a tap on the board while planning
  const old = s.parts.get(key(x, y));
  if (old) { chosen = null; menu = {x, y}; return say2(`${PARTS[old.type].name}: move it or remove it. You can also just drag it.`); }
  if (menu) { menu = null; return say2(''); }
  if (!chosen) return say2('Tap a part to see where it fits, or drag one here.');
  if (put(chosen, x, y) && !free(chosen)) chosen = null;   // never leave a part selected that can no longer be bought
}
function lift(x, y) {   // the menu's Move: the part comes off the board and stays selected
  const p = s.parts.get(key(x, y));
  if (!p) return;
  const id = p.type;
  takeBack(x, y); chosen = id; say2(`Tap a lit square, or drag the ${PARTS[id].name} there.`);
}
// let go of a dragged part: onto a square, back where it was, or off the board for a refund
function drop(d, px, py) {
  const [fx, fy] = square(px, py), on = fx >= 0 && fy >= 0 && fx < 8 && fy < 8, x = Math.floor(fx), y = Math.floor(fy);
  chosen = null;
  if (on && put(d.type, x, y)) return;
  if (!d.from) { if (!on) say2('Drop it on a lit square.'); return; }
  if (!on) { beep(400, 250, 0.08); return say2(`${PARTS[d.type].name} removed, ${PARTS[d.type].cost} back.`); }
  place(s, d.type, d.from.x, d.from.y);
}

function start() {
  if (s.phase !== 'plan') return;
  run(s); card = null; chosen = null; menu = null; drag = null;
  banner = {title: `WAVE ${s.wave + 1}`, sub: NEW[s.wave] || (s.wave >= 5 ? twist(s.wave).name || 'ENDLESS' : ''), left: 1.8}; say2('Tap the bugs.'); beep(300, 900, 0.18);
}
function chill() {
  if (paused || !throttle(s)) return;
  beep(1200, 200, 0.5, 'sine', 0.06); glitch('roll', 0.9, 0); say2('Throttled: everything crawls.'); says.textContent = 'Throttled.';
}
function pause(on) {
  if (s.phase !== 'run') return;
  drag = null;
  paused = on; card = on ? {title: 'Paused', lines: [], label: 'Resume'} : null; dirty = true;
}
function sound() { loud = !loud; try { localStorage.setItem(SOUND, loud ? '1' : '0'); } catch (e) {} beep(600, 900, 0.1); dirty = true; }
function ended() {
  const r = s.result, lines = [`Planning ${r.planning}/40`, `Tapping ${r.tapping}/30`, `Spotting ${r.spotting}/30`];
  const old = best(), record = s.total > old;
  keep(runId, s.total, s.wave + 1);
  const score = `Score ${s.total}` + (record ? ': a new best' : `, best ${old}`);
  if (s.phase === 'done') card = {title: `Wave ${s.wave + 1} clear`, lines: [`+${r.points} points, +${s.bonus} streak`, 'NEXT: ' + (TEASE[s.wave + 1] || twist(s.wave + 1).name || '???'), 'Pick one upgrade:'], perks: s.offer};
  else if (s.phase === 'won') card = {title: 'You kept it cool!', lines: [`Rank: ${rank(5)}`, ...lines, score, 'Keep going? Pick an upgrade:'], perks: s.offer, again: true};
  else card = {title: 'Overheated!', lines: [`Rank: ${rank(s.wave)}`, `You fell in wave ${s.wave + 1}`, score, ...(board().length ? ['HIGH SCORES', ...board().map((e, i) => row(e, i, runId))] : [])], label: 'One more go'};
  dirty = true;
  if (s.phase === 'lost') beep(300, 40, 0.7, 'sawtooth', 0.06);
  else { beep(520, 780, 0.12); setTimeout(() => beep(780, 1180, 0.16), 130); }
}
function proceed() {
  if (paused) return pause(false);
  fresh();
}
function choose(perk) {
  next(s, perk); card = null; note = ''; chosen = null; menu = null; dirty = true; beep(600, 1200, 0.15, 'triangle', 0.05);
}
let runId = Date.now();
function fresh() { runId = Date.now(); s = create(Date.now() % 2147483647); chosen = null; menu = null; drag = null; paused = false; card = null; note = ''; bits = []; notes = []; rings = []; zaps = []; dirty = true; }

// ---------- what is on the screen
const FONT = (size, bold = true) => `${bold ? 'bold ' : ''}${size}px "Lucida Console",Consolas,monospace`;
function text(str, x, y, size, colour = '#cfe8d4', align = 'left', bold = true) {
  g.font = FONT(size, bold); g.fillStyle = colour; g.textAlign = align; g.fillText(str, x, y);
}
function wrap(str, x, y, width, size, colour, lines = 6) {
  g.font = FONT(size, false);
  let row = '', n = 0;
  for (const word of str.split(' ')) {
    if (row && g.measureText(row + ' ' + word).width > width) { text(row, x, y + n * (size + 5), size, colour, 'left', false); row = word; if (++n >= lines) return; }
    else row = row ? row + ' ' + word : word;
  }
  if (row) text(row, x, y + n * (size + 5), size, colour, 'left', false);
}
function button(x, y, w, h, action, id, fill, edge) {
  hits.push({x, y, w, h, action, id});
  g.fillStyle = fill; g.fillRect(x, y, w, h);
  g.strokeStyle = edge; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
}
function partButton(id, x, y, w, h, tall) {
  const p = PARTS[id], off = locked(id), poor = !off && s.budget < p.cost, on = chosen === id && s.phase === 'plan';
  button(x, y, w, h, () => pickPart(id), id, on ? '#f2c230' : '#12291f', on ? '#fff6c8' : off || poor || s.phase !== 'plan' ? '#2f4a3c' : '#6fbf8a');
  const ink = on ? '#14140f' : off || poor || s.phase !== 'plan' ? '#5d7d6b' : '#e6f6ea';
  const state = off ? `wave ${p.from}` : `cost ${p.cost}`;
  if (tall) { sprite(id, x + w / 2, y + 24, 3); text(p.name, x + w / 2, y + 58, 19, ink, 'center'); text(state, x + w / 2, y + 80, 17, ink, 'center', false); }
  else { g.globalAlpha = off ? 0.35 : 1; sprite(id, x + 30, y + h / 2, 4); g.globalAlpha = 1; text(p.name, x + 58, y + 27, 21, ink); text(state, x + 58, y + 51, 18, poor && !on ? '#d98a5a' : ink, 'left', false); }
}
function paint() {
  const tall = narrow.matches, W = LW = tall ? 720 : 960, H = LH = tall ? 1000 : 720;
  const sw = Math.min(1440, canvas.width), sh = Math.round(sw * H / W);
  if (src.width !== sw || src.height !== sh) { src.width = sw; src.height = sh; }
  g.setTransform(sw / W, 0, 0, sh / H, 0, 0);
  hits = [];
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#0c1a13'; g.fillRect(0, 0, W, H);
  if (intro) return title(W, H);
  g.save(); g.translate(16, 16); g.scale(688 / 640, 688 / 640); drawBoard(); g.restore();
  g.strokeStyle = '#6fbf8a'; g.lineWidth = 2; g.strokeRect(15, 15, 690, 690);
  const hot = s.temp > 80 ? '#ff6a5a' : s.temp > 60 ? '#f2c230' : '#59d47a';
  const left = s.phase === 'run' ? s.queue.filter(q => q.kind !== 'good').length + s.bugs.filter(b => b.kind !== 'good' && !b.masked).length : 0;
  const info = s.phase === 'plan' ? 'Coming: ' + coming(s) : s.phase === 'run' ? `${left} bugs left` : '';
  const bar = (x, y, w) => { g.fillStyle = '#08100b'; g.fillRect(x, y, w, 18); g.fillStyle = hot; g.fillRect(x + 2, y + 2, (w - 4) * s.temp / LIMIT, 14); };
  const ids = Object.keys(PARTS), can = s.phase === 'plan';
  const runAt = (x, y, w, h) => {
    const cool = s.phase === 'run' && s.charges > 0, lit = can || cool;
    button(x, y, w, h, cool ? chill : start, cool ? 'throttle' : 'run', cool ? '#1f6f9a' : can ? '#2f8f4e' : '#12291f', cool ? '#bfe9ff' : can ? '#b9f5c8' : '#2f4a3c');
    text(can ? 'RUN \u25b6' : s.slow > 0 ? 'SLOWED' : cool || s.wave ? 'THROTTLE' : 'RUN \u25b6', x + w / 2, y + h / 2 + 10, 27, lit ? '#fff' : '#5d7d6b', 'center');
  };
  const small = (x, y, w, h, label, action, id, on) => { button(x, y, w, h, action, id, on ? '#2f8f4e' : '#12291f', '#6fbf8a'); text(label, x + w / 2, y + h / 2 + 7, 19, '#e6f6ea', 'center'); };
  if (tall) {
    text(`TEMP ${Math.round(s.temp)}\u00b0${trend()}`, 16, 744, 22, hot); bar(176, 726, 236); text(s.wave < 5 ? `Wave ${s.wave + 1}/5` : `Wave ${s.wave + 1}`, 430, 744, 22); text(`Budget ${s.budget}`, 704, 744, 22, '#f2c230', 'right');
    wrap(info, 16, 767, 500, 15, '#9fd8b0', 2);
    text(`Score ${s.total}`, 704, 767, 17, '#ffe682', 'right'); text(`Best ${Math.max(best(), s.total)}`, 704, 784, 15, '#cfe8d4', 'right');
    ids.forEach((id, i) => partButton(id, 16 + i * 174, 788, 166, 90, true));
    runAt(16, 890, 340, 54); small(372, 890, 156, 54, loud ? 'Sound on' : 'Sound off', sound, 'snd', loud); small(548, 890, 156, 54, paused ? 'Resume' : 'Pause', () => pause(!paused), 'pause', paused);
    wrap(note || hintText(), 16, 966, 688, 18, '#cfe8d4', 2);
  } else {
    const x = 720, w = 224;
    text(`TEMP ${Math.round(s.temp)}\u00b0${trend()}`, x, 38, 25, hot); bar(x, 48, w);
    text(s.wave < 5 ? `Wave ${s.wave + 1}/5` : `Wave ${s.wave + 1}`, x, 96, 21); text(`Budget ${s.budget}`, x + w, 96, 21, '#f2c230', 'right');
    wrap(info, x, 124, w, 17, '#9fd8b0', 2);
    text(`Score ${s.total}`, x, 540, 17, '#ffe682'); text(`Best ${Math.max(best(), s.total)}`, x + w, 540, 17, '#cfe8d4', 'right');
    ids.forEach((id, i) => partButton(id, x, 166 + i * 72, w, 64));
    runAt(x, 458, w, 62);
    wrap(note || hintText(), x, 568, w, 18, '#cfe8d4', 4);
    small(x, 662, 108, 42, loud ? '\u266a on' : '\u266a off', sound, 'snd', loud); small(x + 116, 662, 108, 42, paused ? '\u25b6' : 'Pause', () => pause(!paused), 'pause', paused);
  }
  if (menu && !card && s.phase === 'plan') {
    const p = s.parts.get(key(menu.x, menu.y));
    if (p) {
      const w = 250, h = 112, cx = 16 + (menu.x + 0.5) * 86, x = Math.max(20, Math.min(702 - w, cx - w / 2)), y = menu.y > 1 ? 16 + menu.y * 86 - h - 4 : 16 + (menu.y + 1) * 86 + 4;
      g.fillStyle = '#0f2318'; g.fillRect(x, y, w, h); g.strokeStyle = '#ffe682'; g.lineWidth = 3; g.strokeRect(x, y, w, h);
      hits.unshift({x, y, w, h, action: () => {}, id: 'menu-back'});
      text(PARTS[p.type].name, x + w / 2, y + 30, 22, '#fff', 'center');
      for (const [i, label, action, id] of [[0, 'Move', () => lift(menu.x, menu.y), 'move'], [1, 'Remove', () => takeBack(menu.x, menu.y), 'remove']]) {
        const bx = x + 10 + i * 118;
        hits.unshift({x: bx, y: y + 46, w: 112, h: 54, action, id});
        g.fillStyle = i ? '#5a2a22' : '#2f8f4e'; g.fillRect(bx, y + 46, 112, 54);
        text(label, bx + 56, y + 80, 21, '#fff', 'center');
      }
    }
  }
  if (drag && drag.moved) {
    g.globalAlpha = 0.9; sprite(drag.type, drag.px, drag.py - (drag.touch ? 50 : 0), 7); g.globalAlpha = 1;
  }
  if (osd > 0) {
    g.fillStyle = '#000c'; g.fillRect(140, tall ? 620 : 620, 440, 56);
    text(osdText, 360, 657, 26, '#8fff9f', 'center');
  }
  if (banner && banner.left > 0 && !card) {   // slides in, holds, slides out
    const slide = Math.min(1, (1.8 - banner.left) * 5, banner.left * 5), y = 90;
    g.globalAlpha = slide; g.fillStyle = '#000d'; g.fillRect(16, y - (1 - slide) * 60, 688, 92);
    g.fillStyle = '#e0433b'; g.fillRect(16, y - (1 - slide) * 60, 688, 4);
    text(banner.title, 360, y + 42 - (1 - slide) * 60, 36, '#ffe682', 'center'); text(banner.sub, 360, y + 76 - (1 - slide) * 60, 20, '#fff', 'center'); g.globalAlpha = 1;
  }
  if (card) {
    hits = [];
    g.fillStyle = '#000b'; g.fillRect(0, 0, W, H);
    const perks = card.perks || [], w = 520, h = 76 + card.lines.length * 32 + (perks.length ? perks.length * 74 + (card.again ? 58 : 6) : 74), x = (tall ? W : 720) / 2 - w / 2, y = (tall ? 720 : H) / 2 - h / 2;
    g.fillStyle = '#0f2318'; g.fillRect(x, y, w, h); g.strokeStyle = '#8fe0a8'; g.lineWidth = 4; g.strokeRect(x, y, w, h);
    text(card.title, x + w / 2, y + 48, 29, '#fff', 'center');
    card.lines.forEach((l, i) => text(l, x + w / 2, y + 90 + i * 32, 22, '#cfe8d4', 'center', false));
    const top = y + 70 + card.lines.length * 32;
    perks.forEach((id, i) => {
      const py = top + i * 74;
      button(x + 20, py, w - 40, 66, () => choose(id), 'perk' + i, '#163b29', '#8fe0a8');
      text(PERKS[id].name, x + w / 2, py + 28, 23, '#ffe682', 'center'); text(PERKS[id].text, x + w / 2, py + 54, 18, '#e6f6ea', 'center', false);
    });
    if (!perks.length) { button(x + w / 2 - 130, y + h - 72, 260, 54, proceed, 'card', '#2f8f4e', '#b9f5c8'); text(card.label, x + w / 2, y + h - 36, 24, '#fff', 'center'); }
    else if (card.again) { button(x + w / 2 - 130, y + h - 52, 260, 40, fresh, 'card', '#12291f', '#6fbf8a'); text('Play again', x + w / 2, y + h - 25, 19, '#e6f6ea', 'center'); }
  }
}

// ---------- time: frames are asked for only while something moves; a still screen costs nothing
let onScreen = true, timer = 0, painted = 0, moving = false;
const visible = () => !win.hidden && !document.hidden && onScreen;
function loop(stamp) {
  frame = 0;
  if (!visible()) return;
  const dt = last ? Math.min((stamp - last) / 1000, 0.05) : 0; last = stamp;
  if (s.phase === 'run' && !paused) {
    const events = [];
    step(s, dt, events);
    for (const e of events) {
      if (e.type === 'zap') { zaps.push({...e, left: 0.12}); splat(e.to[0], e.to[1], '#8fd0ff'); beep(900, 300, 0.07, 'sawtooth', 0.02); }
      else if (e.type === 'boss') { shake = 0.5; glitch('tear', 0.8, 0.4); banner = {title: 'RANSOMWARE', sub: 'IT LOCKS YOUR PARTS. HIT IT!', left: 2.2}; beep(70, 50, 0.8, 'sawtooth', 0.08); }
      else if (e.type === 'lock') { glitch('tear', 0.3, 0.6); say('LOCKED', mid(e.at[0]), mid(e.at[1]) - 30, '#ff8a80'); beep(220, 90, 0.3, 'square', 0.04); }
      else if (e.type === 'latch') { shake = Math.max(shake, 0.12); beep(160, 60, 0.12); }
    }
    if (s.phase !== 'run') ended();
    dirty = true;
  }
  if (!paused && (busy() || (flash && flash.left > 0))) { age(dt); if (flash) flash.left -= dt; dirty = true; }
  if (osd > 0 && (osd -= dt) <= 0) dirty = true;
  since += dt;
  if (intro && power) { introTime += dt; if (stamp - painted >= 80) dirty = true; }
  if (banner && banner.left > 0 && !paused) { banner.left -= dt; dirty = true; }
  if (fault.left > 0) { fault.left -= dt; if (fault.kind === 'tear') fault.band += dt * 0.35; if (fault.kind === 'roll') fault.band += dt; }
  const playing = s.phase === 'run' && !paused, effects = fault.left > 0 || switching();
  const live = (intro && power) || (banner && banner.left > 0 && !paused) || playing || busy() || (flash && flash.left > 0) || osd > 0 || effects;
  // thirty pictures a second are enough for this game
  if ((dirty || effects || moving) && stamp - painted >= 30) { painted = stamp; moving = effects; show(); }
  if (live || dirty || moving) frame = requestAnimationFrame(loop);
  else rest();
}
function rest() {   // nothing moving: sleep until the next fault is due
  last = 0;
  if (timer || !power) return;
  timer = setTimeout(() => { timer = 0; if (visible()) { glitch(); wake(); } }, 3000 + Math.random() * 6000);
}
function wake() { if (!frame && visible()) { last = 0; frame = requestAnimationFrame(loop); } }
// a hidden tab or a minimised window pauses the wave; it never runs unseen
function seen() {
  if (!visible()) { clearTimeout(timer); timer = 0; if (s.phase === 'run' && !paused) pause(true); return; }
  dirty = true; wake();
}
document.addEventListener('visibilitychange', seen);
new MutationObserver(seen).observe(win, {attributes: true, attributeFilter: ['hidden']});
new IntersectionObserver(e => { onScreen = e[0].isIntersecting; seen(); }).observe(canvas);
new ResizeObserver(() => { dirty = true; wake(); }).observe(canvas);
narrow.addEventListener('change', () => { dirty = true; wake(); });
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerout', 'click', 'keydown', 'wheel']) host.addEventListener(type, wake, {passive: true});

// ---------- input
function point(e) {
  const r = canvas.getBoundingClientRect(), [u, v] = bend((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  return [u * LW, v * LH];
}
const inside = (h, x, y) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h;
const square = (x, y) => [(x - 16) / 86, (y - 16) / 86];
const dropAt = (d, px, py) => [px, py - (d.touch ? 50 : 0)];   // above the finger, so it can be seen
canvas.addEventListener('pointerdown', e => {
  if (e.button || !power) return;
  e.preventDefault(); canvas.focus({preventScroll: true});
  const [px, py] = point(e), hit = hits.find(h => inside(h, px, py));
  const [fx, fy] = square(px, py), on = fx >= 0 && fy >= 0 && fx < 8 && fy < 8;
  if (!card && s.phase === 'plan') {   // a press on a part may become a drag
    const held = !hit && on && s.parts.get(key(Math.floor(fx), Math.floor(fy)));
    if ((hit && PARTS[hit.id]) || held) {
      drag = {type: held ? held.type : hit.id, from: held ? {x: held.x, y: held.y} : null, sx: e.clientX, sy: e.clientY, px, py, moved: false, touch: e.pointerType === 'touch'};
      try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
      return;
    }
  }
  if (hit) { hit.action(); dirty = true; return; }
  if (card || !on) return;
  if (s.phase === 'plan') { tile(Math.floor(fx), Math.floor(fy)); dirty = true; return; }
  if (s.phase !== 'run' || paused) return;
  const x = fx - 0.5, y = fy - 0.5, waiting = s.ready > 0, got = swat(s, x, y);
  if (got === 'good') { say(`+${WRONG}\u00b0`, mid(x), mid(y), '#ff8a80'); splat(x, y, '#59c46a'); beep(220, 110, 0.25); }
  else if (got) {
    splat(x, y, '#e0433b'); beep(420 + 60 * Math.min(s.streak, 12), 140, 0.08);
    if (s.streak >= 3) say('x' + s.streak, mid(x), mid(y) - 20, '#ffe682');
  }
  else if (!waiting) rings.push({x: mid(x), y: mid(y), left: 0.25});
  if (got && s.phase !== 'run') ended();
  dirty = true;
});
canvas.addEventListener('pointermove', e => {
  const [px, py] = point(e);
  if (drag) {
    drag.px = px; drag.py = py; dirty = true;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 7) {
      drag.moved = true; menu = null; chosen = null;
      if (drag.from) remove(s, drag.from.x, drag.from.y);
      if (!free(drag.type)) say2(why(drag.type)); else say2('Drop it on a lit square.');
    }
    if (drag.moved) { const [fx, fy] = square(...dropAt(drag, px, py)); hover = fx >= 0 && fy >= 0 && fx < 8 && fy < 8 ? [Math.floor(fx), Math.floor(fy)] : null; }
    canvas.style.cursor = drag.moved ? 'grabbing' : 'pointer';
    return;
  }
  if (e.pointerType !== 'mouse') return;
  const [fx, fy] = square(px, py), over = s.phase === 'plan' && !card && fx >= 0 && fy >= 0 && fx < 8 && fy < 8;
  const now = over ? [Math.floor(fx), Math.floor(fy)] : null;
  if (String(now) !== String(hover)) { hover = now; dirty = true; }
  const hit = hits.find(h => inside(h, px, py));
  canvas.style.cursor = over && s.parts.has(key(...now)) ? 'grab' : hit && PARTS[hit.id] ? 'grab' : over || hit ? 'pointer' : 'crosshair';
});
canvas.addEventListener('pointerup', e => {
  if (!drag) return;
  const d = drag, [px, py] = point(e);
  drag = null; hover = null; dirty = true;
  if (s.phase !== 'plan') return;
  if (d.moved) drop(d, ...dropAt(d, px, py));
  else if (d.from) tile(d.from.x, d.from.y);
  else pickPart(d.type);
});
canvas.addEventListener('pointercancel', () => {   // the system took the pointer: put a lifted part back
  if (drag && drag.moved && drag.from) place(s, drag.type, drag.from.x, drag.from.y);
  drag = null; hover = null; dirty = true;
});
canvas.addEventListener('pointerleave', () => { if (!drag) { hover = null; dirty = true; } });
host.addEventListener('keydown', e => {
  const k = e.key.toLowerCase(), id = Object.keys(PARTS)[+k - 1], ctl = e.target.closest && e.target.closest('.ctl');
  if (ctl && (k === 'enter' || k === ' ')) { e.preventDefault(); return press(ctl.dataset.ctl); }
  if (!power) return;
  if (intro) { if (k === 'enter' || k === ' ') { e.preventDefault(); intro = false; dirty = true; } return; }
  if (id) pickPart(id);
  else if (k === 'r') start();
  else if (k === 't') chill();
  else if (k === 'p') pause(!paused);
  else if (k === 'escape') { chosen = null; menu = null; dirty = true; }
  else if (k === 'enter' && card) { e.preventDefault(); proceed(); }
});
function press(name) { if (name === 'power') togglePower(); else knob(name); }
for (const c of host.querySelectorAll('.ctl')) {
  c.addEventListener('click', () => press(c.dataset.ctl));
  if (c.dataset.ctl !== 'power') c.addEventListener('wheel', e => { e.preventDefault(); knob(c.dataset.ctl, e.deltaY < 0 ? 1 : -1); }, {passive: false});
}
host.querySelector('.pwr').onclick = togglePower;
turnKnobs();
for (const b of host.querySelectorAll('[data-part]')) b.onclick = () => pickPart(b.dataset.part);
host.querySelector('.keys .run').onclick = start;
// hovering the title bar explains the game; on a touch screen, tap the name
const bar = win.querySelector('.bar'), name = bar.querySelector('h2'), guide = document.createElement('div');
guide.className = 'oh-guide'; guide.hidden = true; guide.setAttribute('role', 'tooltip');
guide.innerHTML = `<b>Keep the CPU under 100\u00b0C for 5 waves.</b>
  <ol><li>Drag parts onto the lit squares (or tap a part, then a square).</li><li>Press <strong>RUN</strong>.</li><li>Click the bugs: one click kills one. Let the green ones through.</li><li>Use <strong>THROTTLE</strong> when they bunch up.</li></ol>
  <p><strong>Trojans</strong> look green but flash red eyes.<br><strong>Worms</strong> burn twice as hot: click them first.<br>Bugs attack your weakest track.</p>
  <p><strong>Firewall</strong> slows bugs (on a track)<br><strong>Antivirus</strong> zaps them (beside a track)<br><strong>Heatsink</strong> halves their heat (beside a track)<br><strong>Fan</strong> cools, and speeds up an Antivirus beside it</p>
  <p>Drag a part off the board to get its cost back.<br>The monitor's power button and knobs work too.</p>`;
win.appendChild(guide);
const explain = on => { guide.hidden = !on; };
bar.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') explain(true); });
bar.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') explain(false); });
bar.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return explain(false);   // a press starts a drag of the window
  if (!e.target.closest('button')) explain(guide.hidden);
});
canvas.addEventListener('pointerdown', () => explain(false));
since = 0;   // the set warms up as the window opens
// a few words about whatever the pointer is over: the buttons on the screen and the ones on the case
const TIPS = {wall: 'Slows bugs. Goes on a track.', av: 'Zaps bugs. Goes beside a track.', sink: 'Halves bug heat. Goes beside a track.', fan: 'Cools the CPU. Goes off the track.',
  run: 'Start the wave (R)', throttle: 'Slow every bug for 3 seconds. Once a wave (T)', snd: 'Sound on or off', pause: 'Pause or resume (P)', move: 'Pick it up and put it elsewhere', remove: 'Take it off and get its cost back', card: 'Carry on',
  power: 'Switch the monitor off or on', bright: 'Brightness: click or scroll', contrast: 'Contrast: click or scroll'};
const set = host.querySelector('.oh'), tip = set.appendChild(Object.assign(document.createElement('div'), {className: 'tip', hidden: true}));
tip.setAttribute('role', 'tooltip');
function hint(id, x, y) {   // x, y are on the page; no id hides it
  tip.hidden = !TIPS[id];
  if (tip.hidden) return;
  tip.textContent = TIPS[id];
  const box = set.getBoundingClientRect(), left = x - box.left + 14, top = y - box.top + 18;
  tip.style.left = Math.max(0, Math.min(left, box.width - tip.offsetWidth)) + 'px';
  tip.style.top = (top + tip.offsetHeight > box.height ? top - tip.offsetHeight - 28 : top) + 'px';
}
canvas.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || drag || !power) return hint();
  const [px, py] = point(e), hit = hits.find(h => inside(h, px, py));
  hint(hit && hit.id, e.clientX, e.clientY);
});
for (const type of ['pointerleave', 'pointerdown']) canvas.addEventListener(type, () => hint());
for (const c of host.querySelectorAll('.ctl')) {
  const at = () => { const r = c.getBoundingClientRect(); hint(c.dataset.ctl, r.left, r.bottom - 8); };
  c.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') at(); });
  c.addEventListener('focus', () => { if (c.matches(':focus-visible')) at(); });
  for (const type of ['pointerleave', 'blur', 'click']) c.addEventListener(type, () => hint());
}
fresh();
wake();
})();
