/* Overheat, a small game for the H21x homepage. Rules first (no DOM, so they can be tested), then the window. */
(() => {
'use strict';
const SIZE = 8, START = 40, LIMIT = 100, HEAT = 8, WRONG = 6, FAN = 3;
const TUNE = {recharge: 0.55, zap: 2.8};
const CPU = [[3, 3], [4, 3], [3, 4], [4, 4]];
const PARTS = {
  wall: {name: 'Firewall',  cost: 2, from: 1, tip: 'On a track: slows everything crossing it'},
  av:   {name: 'Antivirus', cost: 3, from: 1, tip: 'Beside a track: zaps a bug in reach'},
  sink: {name: 'Heatsink',  cost: 1, from: 2, tip: 'Beside a track: bugs on it add half the heat'},
  fan:  {name: 'Fan',       cost: 3, from: 3, tip: 'Any free square: cools while a wave runs'}
};
// bursts x [ordinary, tough (2 hits), fast, good processes], seconds between bursts, seconds between arrivals
const WAVES = [
  {tracks: 1, income: 4, bursts: 1, mix: [6, 0, 0, 0],  rest: 0,   gap: 2.2},
  {tracks: 2, income: 2, bursts: 1, mix: [10, 0, 0, 3], rest: 0,   gap: 1.6},
  {tracks: 2, income: 3, bursts: 2, mix: [6, 1, 2, 2],  rest: 5,   gap: 0.8},
  {tracks: 3, income: 3, bursts: 3, mix: [6, 5, 2, 2],  rest: 6,   gap: 0.2},
  {tracks: 3, income: 3, bursts: 3, mix: [9, 7, 3, 2],  rest: 6,   gap: 0.12}
];
const KINDS = {bug: {hp: 1, speed: 1}, tough: {hp: 2, speed: 0.8}, fast: {hp: 1, speed: 1.6}, good: {hp: 1, speed: 1}};
const key = (x, y) => y * SIZE + x;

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
    bugs: [], queue: [], phase: 'plan', time: 0, ready: 0, total: 0, result: null};
  return s;
}
const liveTracks = s => s.tracks.slice(0, WAVES[s.wave].tracks);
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
  const w = WAVES[s.wave], [bug, tough, fast, good] = w.mix.map(n => n * w.bursts);
  return [[bug, 'bugs'], [tough, 'armoured'], [fast, 'fast'], [good, 'good']].filter(n => n[0]).map(n => n.join(' ')).join(', ') +
    (w.bursts > 1 ? ` in ${w.bursts} bursts` : '');
}

function run(s) {
  if (s.phase !== 'plan') return;
  const w = WAVES[s.wave], n = w.tracks;
  s.queue = [];
  for (let b = 0, at = 0.6; b < w.bursts; b++, at += w.rest) {
    const list = ['bug', 'tough', 'fast', 'good'].flatMap((kind, i) => Array(w.mix[i]).fill(kind));
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(s.rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    for (const kind of list) { s.queue.push({at, kind, track: Math.floor(s.rng() * n)}); at += w.gap; }
  }
  const enemies = s.queue.filter(q => q.kind !== 'good');
  s.tally = {bugs: enemies.length, hits: enemies.reduce((sum, q) => sum + KINDS[q.kind].hp, 0), saved: 0, byParts: 0, byTap: 0, wrong: 0};
  s.bugs = []; s.time = 0; s.ready = 0; s.phase = 'run';
  for (const p of s.parts.values()) p.wait = p.type === 'fan' ? FAN : 0;
}

const at = (s, bug) => {
  const t = s.tracks[bug.track], i = Math.min(Math.floor(bug.d), t.length - 2), f = Math.min(bug.d - i, 1);
  return [t[i][0] + (t[i + 1][0] - t[i][0]) * f, t[i][1] + (t[i + 1][1] - t[i][1]) * f];
};

function step(s, dt, events) {
  if (s.phase !== 'run') return;
  s.time += dt; s.ready = Math.max(0, s.ready - dt);
  while (s.queue.length && s.queue[0].at <= s.time) {
    const q = s.queue.shift();
    s.bugs.push({kind: q.kind, track: q.track, d: 0, hp: KINDS[q.kind].hp, age: 0});
  }
  for (const b of s.bugs) {
    const [x, y] = at(s, b), wall = s.parts.get(key(Math.round(x), Math.round(y)));
    b.age += dt; b.d += dt * KINDS[b.kind].speed * (wall && wall.type === 'wall' ? 0.35 : 1);
    if (b.d >= s.tracks[b.track].length - 1) {
      b.gone = true;
      if (b.kind !== 'good') {
        const cooled = [...s.parts.values()].some(p => p.type === 'sink' && beside(s.tracks[b.track], p.x, p.y));
        const heat = cooled ? HEAT / 2 : HEAT;
        s.temp += heat; if (cooled) s.tally.saved += HEAT / 2;
        if (events) events.push({type: 'heat', heat});
      }
    }
  }
  for (const p of s.parts.values()) {
    p.wait -= dt;
    if (p.wait > 0) continue;
    if (p.type === 'fan') { p.wait = FAN; s.temp = Math.max(START, s.temp - 1); }
    if (p.type === 'av') {
      let best = null;
      for (const b of s.bugs) {
        if (b.gone || b.kind === 'good') continue;
        const [x, y] = at(s, b);
        if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= 1.2 && (!best || b.d > best.d)) best = b;
      }
      if (best) {
        p.wait = TUNE.zap; s.tally.byParts++; s.tally.saved += HEAT / KINDS[best.kind].hp;
        if (--best.hp <= 0) best.gone = true;
        if (events) events.push({type: 'zap', from: [p.x, p.y], to: at(s, best)});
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
  let best = null, score = 0.7;
  for (const b of s.bugs) {
    const [bx, by] = at(s, b), d = Math.hypot(bx - x, by - y) + (b.kind === 'good' ? 0.3 : 0);
    if (d < score) { best = b; score = d; }
  }
  if (!best) return null;
  s.ready = TUNE.recharge;
  if (best.kind === 'good') { best.gone = true; s.temp = Math.min(LIMIT, s.temp + WRONG); s.tally.wrong++; }
  else { s.tally.byTap++; if (--best.hp <= 0) best.gone = true; }
  s.bugs = s.bugs.filter(b => !b.gone);
  if (s.temp >= LIMIT) finish(s, false);
  else if (!s.queue.length && !s.bugs.length) finish(s, true);
  return best.kind;
}

function finish(s, survived) {
  const t = s.tally, left = t.hits - t.byParts;
  const planning = Math.round(40 * Math.min(1, t.saved / (HEAT * t.bugs)));
  const tapping = left > 0 ? Math.round(30 * Math.min(1, t.byTap / left)) : 30;
  const spotting = Math.max(0, 30 - 10 * t.wrong);
  s.result = {survived, planning, tapping, spotting, points: planning + tapping + spotting};
  s.total += s.result.points;
  s.phase = !survived ? 'lost' : s.wave === WAVES.length - 1 ? 'won' : 'done';
}
function next(s) {
  if (s.phase !== 'done') return;
  s.wave++; s.budget += WAVES[s.wave].income; s.phase = 'plan'; s.result = null;
}

const core = {SIZE, START, LIMIT, PARTS, WAVES, CPU, create, refusal, place, remove, run, step, swat, next, at, onTrack, beside, liveTracks, key, coming, TUNE};
if (typeof module !== 'undefined' && module.exports) { module.exports = core; return; }

/* ---------- the window ---------- */
const host = document.querySelector('#overheat .body');
if (!host) return;
const win = host.closest('.win');
const style = document.createElement('style');
style.textContent = `
 #overheat{width:470px;max-width:100%;align-self:flex-start;scroll-margin-bottom:48px}
 #overheat.max{width:100%}
 #overheat .body{display:flex;justify-content:center;padding:12px 8px 14px}
 .oh{position:relative;width:100%;max-width:min(428px,max(330px,calc(100vh - 190px)));background:#bdb8a8;border:3px solid;border-color:#e8e4d8 #6d6a60 #6d6a60 #e8e4d8;border-radius:12px;padding:12px 12px 6px;margin-left:30px;box-shadow:0 10px 16px #0006}
 .oh::before{content:'';position:absolute;right:100%;top:8px;bottom:-3px;width:28px;background:repeating-linear-gradient(#0000 0 5px,#4d4a42 5px 7px) 6px 30%/15px 90px no-repeat,linear-gradient(90deg,#6f6b60,#9a958a);clip-path:polygon(0 12%,100% 0,100% 100%,0 88%)}
 .oh .scr{background:#d4d0c8;border:5px solid #23231f;border-radius:8px;padding:6px;box-shadow:inset 0 0 0 1px #000}
 .oh .hud{display:flex;align-items:center;gap:8px;font-size:12px;font-variant-numeric:tabular-nums}
 .oh .temp{flex:1;height:12px;background:#222;border:1px solid #555;position:relative}
 .oh .temp i{position:absolute;left:0;top:0;bottom:0;background:#3c9a5f}
 .oh .hud button{width:26px;height:20px;padding:0;font:bold 10px/1 Tahoma}
 .oh .hud .snd{font-size:13px}
 #overheat.max .oh{max-width:max(330px,calc(100vh - 230px))}
 .oh .next{font-size:11px;line-height:16px;color:#4a473f;font-weight:bold;min-height:16px}
 .oh .field{position:relative;margin:6px 0}
 .oh canvas{display:block;width:100%;aspect-ratio:1;touch-action:manipulation;cursor:crosshair;background:#1f4a35}
 .oh .card{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:#0008}
 .oh .card div{background:#d4d0c8;border:2px solid;border-color:#fff #404040 #404040 #fff;padding:12px 18px;text-align:center;min-width:220px}
 .oh .card b{display:block;font-size:16px;margin-bottom:4px}
 .oh .card p{margin:4px 0 10px;font-size:13px;line-height:19px;white-space:pre-line;font-variant-numeric:tabular-nums}
 .oh .card button{padding:4px 16px}
 .oh .msg{font-size:12px;min-height:36px;line-height:18px;color:#222}
 .oh .bar2{display:grid;grid-template-columns:repeat(5,1fr);gap:4px}
 .oh .bar2 button{font-size:11px;line-height:14px;padding:3px 0;min-height:36px}
 .oh .bar2 button:disabled{color:#777;cursor:default}
 .oh .bar2 button.run{font-weight:bold;font-size:13px}
 .oh .chin{display:flex;justify-content:space-between;align-items:center;font:bold 10px Tahoma;color:#55524a;padding:5px 6px 0;letter-spacing:1px}
 .oh .chin i{width:7px;height:7px;border-radius:50%;background:#4bd46a;box-shadow:0 0 4px #4bd46a}
 @media (max-width:700px){#overheat .body{padding:8px 2px}.oh{margin-left:0;padding:6px 4px 4px}.oh::before{display:none}.oh .scr{border-width:3px;padding:3px}}`;
document.head.appendChild(style);

host.innerHTML = `<div class="oh"><div class="scr">
  <div class="hud"><span>Temp</span><span class="temp"><i></i></span><span class="deg"></span><span class="wv"></span><span class="bud"></span><button class="snd" aria-label="Sound" aria-pressed="false">\u266a</button><button class="pause" aria-label="Pause">II</button></div>
  <div class="field"><canvas width="640" height="640" role="img" aria-label="Circuit board with the CPU in the middle"></canvas><div class="card" hidden><div><b></b><p></p><button></button></div></div></div>
  <div class="next"></div>
  <div class="msg" role="status"></div>
  <div class="bar2">${Object.entries(PARTS).map(([id, p], i) => `<button data-part="${id}" title="${p.tip} (key ${i + 1})">${p.name}<br>${p.cost}</button>`).join('')}<button class="run">Run</button></div>
 </div><div class="chin"><span>H21x OVERHEAT</span><i></i></div></div>`;
const q = sel => host.querySelector(sel);
const canvas = q('canvas'), g = canvas.getContext('2d'), card = q('.card'), msg = q('.msg'), runButton = q('.run');
const BEST = 'h21x-overheat';
const best = () => { try { return +localStorage.getItem(BEST) || 0; } catch (e) { return 0; } };
let s, chosen = 'wall', paused = false, frame = 0, last = 0, zaps = [], shake = 0, note = '';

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
const INK = {k: '#1a1a1a', r: '#e0433b', d: '#8f1f1a', g: '#59c46a', G: '#2c7a3b', y: '#f2c230', o: '#d9772a', s: '#c9c5bb', S: '#85827a', b: '#4a7ac8', w: '#fff'};
const ART = {
  bug:  ['k...kk...k', '.k.rrrr.k.', '..rwrrwr..', 'kkrrrrrrkk', '..rrrrrr..', 'kkrrrrrrkk', '..drrrrd..', '.k.dddd.k.', 'k........k'],
  tough:['k..kkkk..k', '.kkddddkk.', '.dwddddwd.', 'kdddssdddk', 'kddsSSsddk', 'kdddssdddk', '.dddddddd.', '.kkddddkk.', 'k..k..k..k'],
  fast: ['....kk....', '...ryyr...', '..rwyywr..', 'kk.yyyy.kk', '...yyyy...', 'kk.oyyo.kk', '...oooo...', '....oo....'],
  good: ['...GGGG...', '..GggggG..', '.GgwggwgG.', '.GggggggG.', '.GgGggGgG.', '.GggGGggG.', '..GggggG..', '...GGGG...'],
  wall: ['oooooooooo', 'oookoooook', 'kkkkkkkkkk', 'okoooookoo', 'kkkkkkkkkk', 'oooookoooo', 'kkkkkkkkkk', 'ookoooooko', 'oooooooooo'],
  av:   ['bbbbbbbbbb', 'bwwwwwwwwb', 'bwbbyybbwb', 'bwbyyybbwb', 'bwbyyyybwb', '.bwbyybwb.', '..bwybwb..', '...bwwb...', '....bb....'],
  sink: ['s.s.s.s.s.', 'S.S.S.S.S.', 'S.S.S.S.S.', 'S.S.S.S.S.', 'S.S.S.S.S.', 'ssssssssss', 'SSSSSSSSSS', '.k..k..k..'],
  fan:  ['..ssssss..', '.sSwwSSSs.', 'sSSwwwSwws', 'sSSSwwwwws', 'sSwwkkwwSs', 'swwwwwSSSs', 'swwSwwwSSs', '.sSSSwwSs.', '..ssssss..']
};
function sprite(name, cx, cy, scale) {
  const rows = ART[name], w = rows[0].length * scale, h = rows.length * scale;
  rows.forEach((row, j) => [...row].forEach((c, i) => { if (INK[c]) { g.fillStyle = INK[c]; g.fillRect(Math.round(cx - w / 2) + i * scale, Math.round(cy - h / 2) + j * scale, scale, scale); } }));
}

const C = 80, mid = v => v * C + C / 2;   // one square is 80 canvas dots
function draw() {
  g.save(); g.fillStyle = '#1f4a35'; g.fillRect(0, 0, 640, 640);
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
  g.fillStyle = '#fff'; g.font = 'bold 32px Tahoma,sans-serif'; g.textAlign = 'center'; g.fillText('CPU', 320, 318); g.fillText(Math.round(s.temp) + '°C', 320, 358);
  if (s.phase === 'plan' && chosen) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++)
    if (!refusal(s, chosen, x, y)) { g.fillStyle = '#ffffff24'; g.fillRect(x * C + 6, y * C + 6, C - 12, C - 12); }
  for (const p of s.parts.values()) {
    sprite(p.type, mid(p.x), mid(p.y), 6);
    if (p.type === 'av' && s.phase === 'plan') { g.strokeStyle = '#4a7ac866'; g.lineWidth = 4; g.strokeRect((p.x - 1) * C + 2, (p.y - 1) * C + 2, 3 * C - 4, 3 * C - 4); }
  }
  if (s.phase === 'plan' && hover && chosen && !refusal(s, chosen, hover[0], hover[1])) {   // the part under the pointer, and its reach
    const [hx, hy] = hover;
    g.globalAlpha = 0.6; sprite(chosen, mid(hx), mid(hy), 6); g.globalAlpha = 1;
    if (chosen === 'av') { g.fillStyle = '#4a7ac83a'; g.fillRect((hx - 1) * C, (hy - 1) * C, 3 * C, 3 * C); }
  }
  for (const b of s.bugs) {
    const [x, y] = at(s, b);
    sprite(b.kind, mid(x), mid(y) + (Math.floor(b.age * 8) % 2) * 2, b.kind === 'tough' ? 6 : 5);
    if (b.kind === 'tough' && b.hp === 1) { g.fillStyle = '#fff'; g.fillRect(mid(x) - 3, mid(y) - 24, 6, 14); }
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
  'Put a Firewall on the track and an Antivirus beside it, then press Run. Tap bugs that get through.',
  'Green round processes are good: let them reach the CPU. Heatsinks are in.',
  'Fast yellow bugs. Fans are in.',
  'Bursts. Armoured bugs take two hits, and your swatter needs a moment to recharge.',
  'Last wave. Move your parts if you need to: they cost nothing to take back.'
];
function refresh() {
  const temp = q('.temp i'), share = s.temp / LIMIT;
  temp.style.width = share * 100 + '%'; temp.style.background = s.temp > 80 ? '#e0433b' : s.temp > 60 ? '#d9a02a' : '#3c9a5f';
  q('.deg').textContent = Math.round(s.temp) + '°C';
  q('.wv').textContent = `Wave ${s.wave + 1}/${WAVES.length}`;
  q('.bud').textContent = `Budget ${s.budget}`;
  msg.textContent = note || HINTS[s.wave];
  q('.next').textContent = s.phase === 'plan' ? 'Coming: ' + coming(s) : s.phase === 'run' ? `${s.queue.filter(x => x.kind !== 'good').length + s.bugs.filter(b => b.kind !== 'good').length} bugs left` : '';
  q('.snd').classList.toggle('down', loud); q('.snd').setAttribute('aria-pressed', loud);
  for (const b of host.querySelectorAll('[data-part]')) {
    const part = PARTS[b.dataset.part];
    b.disabled = s.phase !== 'plan' || s.wave + 1 < part.from;
    b.classList.toggle('down', !b.disabled && chosen === b.dataset.part);
  }
  runButton.disabled = s.phase !== 'plan';
  q('.pause').textContent = paused ? '▶' : 'II';
  draw();
}
function showCard() {
  let title, text, label;
  const r = s.result;
  if (paused && s.phase === 'run') { title = 'Paused'; text = ''; label = 'Resume'; }
  else if (r) {
    const parts = `Planning ${r.planning}/40\nTapping ${r.tapping}/30\nSpotting ${r.spotting}/30`;
    if (s.phase === 'done') { title = `Wave ${s.wave + 1} clear: ${r.points} points`; text = parts; label = 'Next wave'; }
    else {
      const old = best(), record = s.total > old;
      if (record) try { localStorage.setItem(BEST, s.total); } catch (e) {}
      title = s.phase === 'won' ? 'You kept it cool!' : 'Overheated!';
      text = `${parts}\n\nScore ${s.total}` + (record ? ': a new best' : `\nBest ${old}`); label = 'Play again';
    }
  } else { card.hidden = true; return; }
  card.querySelector('b').textContent = title; card.querySelector('p').textContent = text; card.querySelector('button').textContent = label;
  card.hidden = false;
}

const visible = () => !win.hidden && !document.hidden;
function loop(stamp) {
  frame = 0;
  if (paused || !visible() || (s.phase !== 'run' && !busy())) return;
  const dt = last ? Math.min((stamp - last) / 1000, 0.05) : 0; last = stamp;
  if (s.phase === 'run') {
    const events = [];
    step(s, dt, events);
    for (const e of events) {
      if (e.type === 'zap') { zaps.push({...e, left: 0.12}); splat(e.to[0], e.to[1], '#8fd0ff'); beep(900, 300, 0.07, 'sawtooth', 0.02); }
      else { shake = 0.25; say(`+${e.heat}\u00b0`, 320, 236, '#ff8a80'); beep(160, 60, 0.22); }
    }
    if (s.phase !== 'run') ended();
  }
  age(dt);
  refresh();
  if (s.phase === 'run' || busy()) frame = requestAnimationFrame(loop);
}
function ended() {
  showCard();
  if (s.phase === 'lost') beep(300, 40, 0.7, 'sawtooth', 0.06);
  else { beep(520, 780, 0.12); setTimeout(() => beep(780, 1180, 0.16), 130); }
}
function go() { if (!frame && !paused && (s.phase === 'run' || busy())) { last = 0; frame = requestAnimationFrame(loop); } }
function pause(on) { if (s.phase !== 'run') return; paused = on; refresh(); showCard(); if (!on) go(); }
function fresh() { s = create(Date.now() % 2147483647); chosen = 'wall'; paused = false; note = ''; bits = []; notes = []; rings = []; zaps = []; card.hidden = true; refresh(); }

canvas.addEventListener('pointerdown', e => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width * 8, fy = (e.clientY - r.top) / r.height * 8;
  if (s.phase === 'run') {
    if (paused) return;
    const x = fx - 0.5, y = fy - 0.5, waiting = s.ready > 0, hit = swat(s, x, y);
    if (hit === 'good') { say(`+${WRONG}\u00b0`, mid(x), mid(y), '#ff8a80'); splat(x, y, '#59c46a'); beep(220, 110, 0.25); }
    else if (hit) { splat(x, y, '#e0433b'); beep(520, 140, 0.08); }
    else if (!waiting) rings.push({x: mid(x), y: mid(y), left: 0.25});
    if (hit && s.phase !== 'run') ended();
    refresh(); go(); return;
  }
  if (s.phase !== 'plan') return;
  const x = Math.floor(fx), y = Math.floor(fy);
  if (remove(s, x, y)) note = 'Taken back.';
  else note = chosen ? place(s, chosen, x, y) : 'Choose a part first.';
  refresh();
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || s.phase !== 'plan') return;
  const r = canvas.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8);
  if (!hover || hover[0] !== x || hover[1] !== y) { hover = [x, y]; draw(); }
});
canvas.addEventListener('pointerleave', () => { hover = null; draw(); });
q('.snd').onclick = () => { loud = !loud; try { localStorage.setItem(SOUND, loud ? '1' : '0'); } catch (e) {} beep(600, 900, 0.1); refresh(); };
for (const b of host.querySelectorAll('[data-part]')) b.onclick = () => { chosen = b.dataset.part; note = PARTS[chosen].tip + '.'; refresh(); };
runButton.onclick = () => { note = 'Tap the bugs.'; run(s); refresh(); go(); };
q('.pause').onclick = () => pause(!paused);
card.querySelector('button').onclick = () => {
  if (paused) return pause(false);
  if (s.phase === 'done') { next(s); note = ''; card.hidden = true; refresh(); } else fresh();
};
host.addEventListener('keydown', e => {
  if (e.key === 'r' && s.phase === 'plan') return runButton.click();
  const id = Object.keys(PARTS)[+e.key - 1];
  if (id && s.phase === 'plan' && s.wave + 1 >= PARTS[id].from) { chosen = id; note = PARTS[id].tip + '.'; refresh(); }
});
// a hidden tab or a minimised window pauses the wave; it never runs unseen
const away = () => { if (!visible() && s.phase === 'run' && !paused) pause(true); };
document.addEventListener('visibilitychange', away);
new MutationObserver(away).observe(win, {attributes: true, attributeFilter: ['hidden']});
fresh();
})();
