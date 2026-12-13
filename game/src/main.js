// Moonlit Reel — one fisher, one dock, one long day that rolls into night.
// Hold & release to cast, tap on the bite, then keep the fish inside the
// green zone to reel it in. Sell the catch, upgrade your gear, fill the log.
import { SPECIES, RARITY, RARITY_COLOR, pickSpecies, rollWeight } from './fish.js';
import { ensureAudio, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx2d = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 720, WATER_Y = 430;
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let seed = Number(params.get('seed') || 7);
function rng() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
const rand = SHOT ? rng : Math.random;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const UPGRADES = [
  { id: 'rod',  name: 'Bamboo Rod → Carbon Rod', desc: 'Wider green zone, gentler fights', costs: [60, 160, 380] },
  { id: 'lure', name: 'Shiny Lure',              desc: 'Rare fish bite far more often',   costs: [50, 140, 320] },
  { id: 'line', name: 'Braided Line',            desc: 'Tension builds slower, snaps less', costs: [45, 120, 300] },
];

const G = {
  state: 'idle', // idle | charging | flying | waiting | bite | reeling | caught | escaped
  t: 0, dayMinutes: 6 * 60 + 40, weather: 'clear', weatherTimer: 50,
  power: 0, powerDir: 1, bobber: null, castDist: 0,
  waitTimer: 0, biteTimer: 0, fish: null, fishKg: 0,
  zoneY: 0.5, zoneVel: 0, fishY: 0.5, fishTarget: 0.5, fishTimer: 0,
  progress: 0, tension: 0, holding: false,
  coins: 25, caughtToday: 0, earnedToday: 0, bestKg: 0,
  levels: { rod: 0, lure: 0, line: 0 },
  log: {}, history: [], panel: null, // null | 'log' | 'shop'
  message: 'Hold SPACE (or mouse) to charge your cast — release to throw!',
  msgTimer: 6, ripples: [], particles: [], shadows: [], rain: [],
  result: null, resultTimer: 0, shake: 0,
};
for (let i = 0; i < 7; i++) G.shadows.push(newShadow(true));
for (let i = 0; i < 130; i++) G.rain.push({ x: rand() * W, y: rand() * H, v: 620 + rand() * 260 });

function newShadow(anywhere = false) {
  return {
    x: anywhere ? 320 + rand() * 900 : (rand() < 0.5 ? 300 : 1260),
    y: WATER_Y + 50 + rand() * 210,
    dir: rand() < 0.5 ? 1 : -1, speed: 14 + rand() * 30,
    size: 0.5 + rand() * 1.1, phase: rand() * 6.28,
    species: SPECIES[Math.floor(rand() * 8)],
  };
}
function phase() {
  const h = G.dayMinutes / 60;
  if (h < 5 || h >= 20.5) return 'night';
  if (h < 7.5) return 'dawn';
  if (h >= 17.5) return 'dusk';
  return 'day';
}
function say(text, secs = 4) { G.message = text; G.msgTimer = secs; statusEl.textContent = text; }
function clockText() {
  const m = Math.floor(G.dayMinutes) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

// ---------- game flow ----------
function startCharge() {
  if (G.panel) return;
  if (G.state === 'idle') { G.state = 'charging'; G.power = 0; G.powerDir = 1; }
  else if (G.state === 'bite') hookFish();
  else if (G.state === 'waiting') { /* a hopeful jiggle */ ripple(G.bobber.x, WATER_Y, 12); }
}
function releaseCast() {
  if (G.state !== 'charging') return;
  const power = G.power;
  G.castDist = clamp(power, 0.08, 1);
  const targetX = 430 + G.castDist * 760;
  G.bobber = { x: 318, y: 300, sx: 318, sy: 300, tx: targetX, t: 0, dur: 0.65 + power * 0.45 };
  G.state = 'flying';
  sfx.cast();
  say(power > 0.85 ? 'A mighty cast — deep water, big dreams.' : 'Nice cast. Now we wait…', 3);
}
function landBobber() {
  G.state = 'waiting';
  G.bobber.y = WATER_Y;
  ripple(G.bobber.x, WATER_Y, 26); splash(G.bobber.x, WATER_Y, 10);
  sfx.splash();
  const weatherBoost = G.weather === 'rain' ? 0.55 : 1;
  G.waitTimer = (2.2 + rand() * 4.5) * weatherBoost;
}
function startBite() {
  G.fish = pickSpecies(rand, {
    phase: phase() === 'dawn' ? 'day' : phase(),
    weather: G.weather, distance: G.castDist, lure: G.levels.lure,
  });
  G.fishKg = rollWeight(rand, G.fish);
  G.state = 'bite';
  G.biteTimer = 0.95;
  ripple(G.bobber.x, WATER_Y, 44); splash(G.bobber.x, WATER_Y, 16);
  sfx.bite(); sfx.splash(true);
  say('‼ A bite! Press SPACE / click NOW!', 1.2);
}
function hookFish() {
  G.state = 'reeling';
  G.progress = 0.12; G.tension = 0;
  G.zoneY = 0.5; G.zoneVel = 0; G.fishY = 0.5; G.fishTarget = 0.5; G.fishTimer = 0;
  G.shake = 6;
  say(`Hooked something ${G.fish.rarity >= 2 ? 'special' : 'lively'}! Hold to lift the green zone — keep the fish inside it!`, 4);
}
function finishCatch() {
  const s = G.fish;
  const price = Math.max(2, Math.round(s.value * Math.pow(G.fishKg, 0.75)));
  G.coins += price; G.caughtToday++; G.earnedToday += price;
  G.bestKg = Math.max(G.bestKg, G.fishKg);
  const entry = G.log[s.id] || { count: 0, best: 0 };
  entry.count++; entry.best = Math.max(entry.best, G.fishKg);
  G.log[s.id] = entry;
  G.history.unshift({ name: s.name, kg: G.fishKg, price, rarity: s.rarity, time: clockText() });
  G.result = { species: s, kg: G.fishKg, price, isNew: entry.count === 1 };
  G.resultTimer = 4.2;
  G.state = 'caught';
  splash(360, WATER_Y, 30); sfx.catchFish(s.rarity); sfx.coin();
  say(`Caught a ${s.name}! ${G.fishKg.toFixed(2)} kg — sold for ${price} coins.`, 4.2);
  save();
}
function escapeFish(reason) {
  G.state = 'escaped'; G.resultTimer = 2.2; G.result = null;
  sfx.snap();
  say(reason, 3);
}
function backToIdle() { G.state = 'idle'; G.bobber = null; G.fish = null; G.power = 0; }
function buyUpgrade(u) {
  const lvl = G.levels[u.id];
  if (lvl >= u.costs.length) { say('Already the finest gear on the lake.', 2.5); return; }
  const cost = u.costs[lvl];
  if (G.coins < cost) { say(`You need ${cost} coins — the lake provides, eventually.`, 2.5); return; }
  G.coins -= cost; G.levels[u.id]++;
  sfx.upgrade();
  say(`${u.name.split('→').pop().trim()} upgraded to Lv.${G.levels[u.id]}!`, 3);
  save();
}
function save() {
  try {
    localStorage.setItem('moonlit-reel', JSON.stringify({
      coins: G.coins, levels: G.levels, log: G.log, bestKg: G.bestKg,
    }));
  } catch { /* private mode: play on without saving */ }
}
function load() {
  if (SHOT) return;
  try {
    const d = JSON.parse(localStorage.getItem('moonlit-reel') || 'null');
    if (d) { G.coins = d.coins ?? G.coins; G.levels = d.levels ?? G.levels; G.log = d.log ?? {}; G.bestKg = d.bestKg ?? 0; }
  } catch { /* fresh start */ }
}
function ripple(x, y, r) { G.ripples.push({ x, y, r: 4, max: r, a: 0.7 }); }
function splash(x, y, n) {
  for (let i = 0; i < n; i++) G.particles.push({
    x, y, vx: (rand() - 0.5) * 190, vy: -60 - rand() * 190, life: 0.55 + rand() * 0.4,
  });
}

// ---------- update ----------
function update(dt) {
  G.t += dt;
  G.dayMinutes += dt * 1.6; // a full day in about fifteen minutes
  if (G.dayMinutes >= 24 * 60) {
    G.dayMinutes -= 24 * 60;
    say(`A new day dawns. Yesterday: ${G.caughtToday} fish, ${G.earnedToday} coins.`, 5);
    G.caughtToday = 0; G.earnedToday = 0;
  }
  G.weatherTimer -= dt;
  if (G.weatherTimer <= 0) {
    G.weatherTimer = 45 + rand() * 60;
    const next = ['clear', 'clear', 'rain', 'fog'][Math.floor(rand() * 4)];
    if (next !== G.weather) {
      G.weather = next;
      say(next === 'rain' ? 'Rain! Trout and storm eels love this.' :
          next === 'fog' ? 'Fog rolls over the lake…' : 'The sky clears.', 3.5);
    }
  }
  if (G.msgTimer > 0) G.msgTimer -= dt;
  G.shake = Math.max(0, G.shake - dt * 14);

  for (const s of G.shadows) {
    s.x += s.dir * s.speed * dt;
    s.phase += dt * 4;
    if (s.x < 290 || s.x > 1280) Object.assign(s, newShadow());
  }
  G.ripples = G.ripples.filter((r) => (r.r += dt * 46) < r.max);
  G.particles = G.particles.filter((p) => {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 620 * dt; p.life -= dt;
    return p.life > 0;
  });
  if (G.weather === 'rain') for (const d of G.rain) {
    d.y += d.v * dt; d.x += 90 * dt;
    if (d.y > H) { d.y = -12; d.x = rand() * (W - 120); }
  }

  switch (G.state) {
    case 'charging':
      G.power += G.powerDir * dt * 1.15;
      if (G.power >= 1) { G.power = 1; G.powerDir = -1; }
      if (G.power <= 0) { G.power = 0; G.powerDir = 1; }
      break;
    case 'flying': {
      const b = G.bobber;
      b.t += dt / b.dur;
      const t = Math.min(1, b.t);
      b.x = lerp(b.sx, b.tx, t);
      b.y = lerp(b.sy, WATER_Y, t) - Math.sin(t * Math.PI) * (120 + G.castDist * 130);
      if (b.t >= 1) landBobber();
      break;
    }
    case 'waiting':
      G.waitTimer -= dt;
      if (rand() < dt * 0.8) ripple(G.bobber.x + (rand() - 0.5) * 30, WATER_Y, 16);
      if (G.waitTimer <= 0) startBite();
      break;
    case 'bite':
      G.biteTimer -= dt;
      if (G.biteTimer <= 0) escapeFish('Too slow — it stole the bait and slipped away…');
      break;
    case 'reeling': updateReel(dt); break;
    case 'caught':
    case 'escaped':
      G.resultTimer -= dt;
      if (G.resultTimer <= 0) backToIdle();
      break;
  }
}
function updateReel(dt) {
  const fight = G.fish.fight * (0.75 + Math.min(1.4, G.fishKg / 6));
  // The fish darts to a new depth every so often; rarer fish dart harder.
  G.fishTimer -= dt;
  if (G.fishTimer <= 0) {
    G.fishTimer = Math.max(0.35, 1.15 - fight * 0.45) * (0.7 + rand() * 0.7);
    G.fishTarget = clamp(G.fishY + (rand() - 0.5) * (0.55 + fight * 0.5), 0.04, 0.96);
  }
  G.fishY += (G.fishTarget - G.fishY) * Math.min(1, dt * (2.2 + fight * 1.6));
  // Holding lifts the zone against gravity, like the classic reel bar.
  const lift = G.holding ? -2.6 : 1.9;
  G.zoneVel += lift * dt;
  G.zoneVel *= Math.pow(0.12, dt);
  G.zoneY = clamp(G.zoneY + G.zoneVel * dt, 0.02, 0.98);
  if (G.zoneY <= 0.02 || G.zoneY >= 0.98) G.zoneVel = 0;

  const zoneHalf = 0.13 + G.levels.rod * 0.025;
  const inside = Math.abs(G.fishY - G.zoneY) < zoneHalf;
  if (inside) {
    G.progress += dt * (0.16 - fight * 0.035 + G.levels.rod * 0.012);
    G.tension = Math.max(0, G.tension - dt * 0.55);
    if (rand() < dt * 9) sfx.reelTick();
  } else {
    G.progress -= dt * 0.075;
    G.tension += dt * (0.16 + fight * 0.13) / (1 + G.levels.line * 0.45);
  }
  if (G.progress >= 1) finishCatch();
  else if (G.progress <= 0) escapeFish('It shook the hook and vanished into the deep…');
  else if (G.tension >= 1) escapeFish('SNAP! The line gave out — a braided line would help.');
}

// ---------- drawing ----------
const SKY = {
  dawn:  ['#2e4a7a', '#e8907a', '#ffd9a0'],
  day:   ['#3a7bd5', '#7ec3ee', '#dff4ff'],
  dusk:  ['#3a3568', '#c65d7b', '#ffb36b'],
  night: ['#060d24', '#12264d', '#1d3a5f'],
};
function roundRect(x, y, w, h, r) {
  ctx2d.beginPath();
  ctx2d.moveTo(x + r, y);
  ctx2d.arcTo(x + w, y, x + w, y + h, r); ctx2d.arcTo(x + w, y + h, x, y + h, r);
  ctx2d.arcTo(x, y + h, x, y, r); ctx2d.arcTo(x, y, x + w, y, r);
  ctx2d.closePath();
}
function text(str, x, y, size = 18, color = '#fff', align = 'left', weight = 600) {
  ctx2d.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx2d.textAlign = align; ctx2d.textBaseline = 'middle';
  ctx2d.fillStyle = color;
  ctx2d.fillText(str, x, y);
}
function drawFishShape(x, y, len, species, flip = 1, alpha = 1, wiggle = 0) {
  const h = len * 0.34;
  ctx2d.save();
  ctx2d.translate(x, y); ctx2d.scale(flip, 1); ctx2d.globalAlpha = alpha;
  ctx2d.rotate(Math.sin(wiggle) * 0.08);
  // tail
  ctx2d.fillStyle = species.fin;
  ctx2d.beginPath();
  const wag = Math.sin(wiggle * 2.2) * len * 0.06;
  ctx2d.moveTo(-len * 0.42, 0);
  ctx2d.lineTo(-len * 0.68, -h * 0.75 + wag);
  ctx2d.lineTo(-len * 0.62, wag);
  ctx2d.lineTo(-len * 0.68, h * 0.75 + wag);
  ctx2d.closePath(); ctx2d.fill();
  // body
  const grad = ctx2d.createLinearGradient(0, -h / 2, 0, h / 2);
  grad.addColorStop(0, species.body); grad.addColorStop(1, species.belly);
  ctx2d.fillStyle = grad;
  ctx2d.beginPath();
  ctx2d.moveTo(-len * 0.45, 0);
  ctx2d.quadraticCurveTo(-len * 0.1, -h * 0.62, len * 0.28, -h * 0.34);
  ctx2d.quadraticCurveTo(len * 0.52, 0, len * 0.28, h * 0.34);
  ctx2d.quadraticCurveTo(-len * 0.1, h * 0.62, -len * 0.45, 0);
  ctx2d.fill();
  // dorsal + side fin
  ctx2d.fillStyle = species.fin;
  ctx2d.beginPath();
  ctx2d.moveTo(-len * 0.12, -h * 0.42);
  ctx2d.quadraticCurveTo(len * 0.02, -h * 0.85, len * 0.16, -h * 0.4);
  ctx2d.closePath(); ctx2d.fill();
  ctx2d.globalAlpha = alpha * 0.85;
  ctx2d.beginPath();
  ctx2d.ellipse(len * 0.02, h * 0.16, len * 0.13, h * 0.2, 0.6, 0, 6.29);
  ctx2d.fill();
  ctx2d.globalAlpha = alpha;
  // gill + eye + mouth
  ctx2d.strokeStyle = 'rgba(0,0,0,0.25)'; ctx2d.lineWidth = Math.max(1.5, len * 0.016);
  ctx2d.beginPath(); ctx2d.arc(len * 0.2, 0, h * 0.34, -1.1, 1.1); ctx2d.stroke();
  ctx2d.fillStyle = '#fff';
  ctx2d.beginPath(); ctx2d.arc(len * 0.34, -h * 0.1, len * 0.045, 0, 6.29); ctx2d.fill();
  ctx2d.fillStyle = '#14202e';
  ctx2d.beginPath(); ctx2d.arc(len * 0.355, -h * 0.1, len * 0.026, 0, 6.29); ctx2d.fill();
  ctx2d.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx2d.beginPath(); ctx2d.arc(len * 0.46, h * 0.08, len * 0.05, 2.6, 4.2); ctx2d.stroke();
  if (species.id === 'perch') {
    ctx2d.fillStyle = 'rgba(30,80,40,0.45)';
    for (let i = 0; i < 4; i++) ctx2d.fillRect(-len * 0.3 + i * len * 0.16, -h * 0.4, len * 0.06, h * 0.8);
  }
  if (species.id === 'koi' || species.id === 'trout') {
    ctx2d.fillStyle = species.fin; ctx2d.globalAlpha = alpha * 0.75;
    ctx2d.beginPath(); ctx2d.ellipse(-len * 0.05, -h * 0.1, len * 0.16, h * 0.3, 0.3, 0, 6.29); ctx2d.fill();
    ctx2d.beginPath(); ctx2d.ellipse(len * 0.22, h * 0.12, len * 0.1, h * 0.22, -0.4, 0, 6.29); ctx2d.fill();
    ctx2d.globalAlpha = alpha;
  }
  ctx2d.restore();
}
function drawScene() {
  const ph = phase();
  const sky = ctx2d.createLinearGradient(0, 0, 0, WATER_Y);
  SKY[ph].forEach((c, i) => sky.addColorStop(i / 2, c));
  ctx2d.fillStyle = sky; ctx2d.fillRect(0, 0, W, WATER_Y);

  if (ph === 'night') {
    ctx2d.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 90; i++) {
      const sx = (i * 173) % W, sy = (i * 97) % 300;
      ctx2d.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(G.t * 0.7 + i));
      ctx2d.fillRect(sx, sy, 2, 2);
    }
    ctx2d.globalAlpha = 1;
  }
  // sun / moon travelling the sky
  const dayT = clamp((G.dayMinutes / 60 - 5.5) / 15, 0, 1);
  const nightT = ((G.dayMinutes / 60 + 24 - 20) % 24) / 9.5;
  const orbT = ph === 'night' ? clamp(nightT, 0, 1) : dayT;
  const orbX = 140 + orbT * 1000, orbY = 330 - Math.sin(orbT * Math.PI) * 240;
  const glow = ctx2d.createRadialGradient(orbX, orbY, 8, orbX, orbY, 130);
  glow.addColorStop(0, ph === 'night' ? 'rgba(220,232,255,0.55)' : 'rgba(255,230,160,0.75)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx2d.fillStyle = glow; ctx2d.fillRect(orbX - 140, orbY - 140, 280, 280);
  ctx2d.fillStyle = ph === 'night' ? '#eef3ff' : '#ffe9a8';
  ctx2d.beginPath(); ctx2d.arc(orbX, orbY, ph === 'night' ? 30 : 38, 0, 6.29); ctx2d.fill();
  if (ph === 'night') {
    ctx2d.fillStyle = SKY.night[1];
    ctx2d.beginPath(); ctx2d.arc(orbX + 14, orbY - 8, 26, 0, 6.29); ctx2d.fill();
  }
  // clouds
  ctx2d.fillStyle = ph === 'night' ? 'rgba(30,48,86,0.8)' : 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 331 + G.t * (6 + i * 2)) % (W + 260)) - 130;
    const cy = 56 + (i % 3) * 52;
    for (const [dx, dy, r] of [[0, 0, 34], [36, 6, 26], [-38, 8, 24], [8, -14, 24]]) {
      ctx2d.beginPath(); ctx2d.arc(cx + dx, cy + dy, r, 0, 6.29); ctx2d.fill();
    }
  }
  // far hills + pine shore
  ctx2d.fillStyle = ph === 'night' ? '#10233f' : ph === 'day' ? '#5d9c7a' : '#4a5d7d';
  ctx2d.beginPath(); ctx2d.moveTo(0, WATER_Y);
  for (let x = 0; x <= W; x += 64) ctx2d.lineTo(x, WATER_Y - 46 - Math.sin(x * 0.006 + 2) * 42 - Math.sin(x * 0.017) * 16);
  ctx2d.lineTo(W, WATER_Y); ctx2d.closePath(); ctx2d.fill();
  ctx2d.fillStyle = ph === 'night' ? '#0a1a30' : '#2f6b4a';
  for (let i = 0; i < 26; i++) {
    const tx = 380 + i * 36 + (i % 3) * 7, th = 34 + (i % 4) * 9;
    ctx2d.beginPath();
    ctx2d.moveTo(tx, WATER_Y - 8); ctx2d.lineTo(tx + 11, WATER_Y - 8 - th); ctx2d.lineTo(tx + 22, WATER_Y - 8);
    ctx2d.closePath(); ctx2d.fill();
  }
  // water: surface band + underwater cutaway
  const water = ctx2d.createLinearGradient(0, WATER_Y, 0, H);
  if (ph === 'night') { water.addColorStop(0, '#16406e'); water.addColorStop(1, '#071a33'); }
  else if (ph === 'day') { water.addColorStop(0, '#2e8fc7'); water.addColorStop(1, '#0d4a73'); }
  else { water.addColorStop(0, '#7a6a9e'); water.addColorStop(1, '#1d3358'); }
  ctx2d.fillStyle = water; ctx2d.fillRect(0, WATER_Y, W, H - WATER_Y);
  // light rays underwater
  ctx2d.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 6; i++) {
    const rx = 420 + i * 150 + Math.sin(G.t * 0.4 + i) * 18;
    ctx2d.beginPath();
    ctx2d.moveTo(rx, WATER_Y); ctx2d.lineTo(rx + 44, WATER_Y);
    ctx2d.lineTo(rx + 110, H); ctx2d.lineTo(rx + 20, H);
    ctx2d.closePath(); ctx2d.fill();
  }
  // lake bed, weeds, rocks
  ctx2d.fillStyle = ph === 'night' ? '#0a2038' : '#14506e';
  ctx2d.beginPath(); ctx2d.moveTo(0, H);
  for (let x = 0; x <= W; x += 80) ctx2d.lineTo(x, H - 26 - Math.sin(x * 0.01) * 12);
  ctx2d.lineTo(W, H); ctx2d.closePath(); ctx2d.fill();
  ctx2d.strokeStyle = 'rgba(64,190,140,0.55)'; ctx2d.lineWidth = 4; ctx2d.lineCap = 'round';
  for (let i = 0; i < 18; i++) {
    const wx = 360 + i * 52, sway = Math.sin(G.t * 1.3 + i * 1.7) * 9;
    ctx2d.beginPath(); ctx2d.moveTo(wx, H - 18);
    ctx2d.quadraticCurveTo(wx + sway, H - 66, wx + sway * 1.6, H - 96 - (i % 3) * 22);
    ctx2d.stroke();
  }
  // wandering fish shadows
  for (const s of G.shadows) {
    drawFishShape(s.x, s.y + Math.sin(s.phase) * 4, 64 * s.size, s.species, s.dir, 0.4, s.phase);
  }
  // surface sparkle + waves
  ctx2d.strokeStyle = 'rgba(255,255,255,0.5)'; ctx2d.lineWidth = 2;
  ctx2d.beginPath();
  for (let x = 0; x <= W; x += 16) {
    const y = WATER_Y + Math.sin(x * 0.045 + G.t * 2.4) * 2.4;
    x === 0 ? ctx2d.moveTo(x, y) : ctx2d.lineTo(x, y);
  }
  ctx2d.stroke();
  for (const r of G.ripples) {
    ctx2d.strokeStyle = `rgba(255,255,255,${0.65 * (1 - r.r / r.max)})`;
    ctx2d.lineWidth = 2;
    ctx2d.beginPath(); ctx2d.ellipse(r.x, r.y, r.r, r.r * 0.24, 0, 0, 6.29); ctx2d.stroke();
  }
  drawDockAndFisher();
  if (G.weather === 'rain') drawRain();
  if (G.weather === 'fog') {
    const fog = ctx2d.createLinearGradient(0, 240, 0, WATER_Y + 60);
    fog.addColorStop(0, 'rgba(220,230,240,0)');
    fog.addColorStop(1, 'rgba(220,230,240,0.55)');
    ctx2d.fillStyle = fog; ctx2d.fillRect(0, 240, W, WATER_Y - 180);
  }
  ctx2d.fillStyle = 'rgba(220,245,255,0.9)';
  for (const p of G.particles) { ctx2d.beginPath(); ctx2d.arc(p.x, p.y, 2.6, 0, 6.29); ctx2d.fill(); }
}
function drawRain() {
  ctx2d.strokeStyle = 'rgba(190,220,255,0.55)'; ctx2d.lineWidth = 1.6;
  ctx2d.beginPath();
  for (const d of G.rain) { ctx2d.moveTo(d.x, d.y); ctx2d.lineTo(d.x - 3, d.y + 15); }
  ctx2d.stroke();
}
function rodTip() {
  const bend = G.state === 'reeling' ? 26 + G.tension * 44 :
               G.state === 'charging' ? -G.power * 34 :
               G.state === 'bite' ? 30 : 8;
  return { x: 318 + bend * 0.35, y: 238 + bend };
}
function drawDockAndFisher() {
  // grassy bank + dock planks
  ctx2d.fillStyle = phase() === 'night' ? '#14301f' : '#3d8a55';
  ctx2d.beginPath();
  ctx2d.moveTo(0, WATER_Y + 8); ctx2d.quadraticCurveTo(150, WATER_Y - 34, 300, WATER_Y - 6);
  ctx2d.lineTo(300, H); ctx2d.lineTo(0, H); ctx2d.closePath(); ctx2d.fill();
  ctx2d.fillStyle = '#8a6238';
  ctx2d.fillRect(120, WATER_Y - 16, 250, 14);
  ctx2d.fillStyle = '#75512c';
  for (let i = 0; i < 7; i++) ctx2d.fillRect(126 + i * 35, WATER_Y - 16, 4, 14);
  ctx2d.fillRect(150, WATER_Y - 2, 12, 74); ctx2d.fillRect(336, WATER_Y - 2, 12, 84);
  // bucket + lantern
  ctx2d.fillStyle = '#c65d3e';
  ctx2d.beginPath(); ctx2d.moveTo(150, WATER_Y - 44); ctx2d.lineTo(188, WATER_Y - 44);
  ctx2d.lineTo(182, WATER_Y - 16); ctx2d.lineTo(156, WATER_Y - 16); ctx2d.closePath(); ctx2d.fill();
  const lampGlow = ctx2d.createRadialGradient(96, WATER_Y - 66, 4, 96, WATER_Y - 66, 90);
  lampGlow.addColorStop(0, 'rgba(255,205,110,0.8)'); lampGlow.addColorStop(1, 'rgba(255,205,110,0)');
  ctx2d.fillStyle = lampGlow; ctx2d.fillRect(0, WATER_Y - 160, 200, 180);
  ctx2d.fillStyle = '#3a2c1c'; ctx2d.fillRect(92, WATER_Y - 60, 5, 46);
  ctx2d.fillStyle = '#ffcf7a'; roundRect(84, WATER_Y - 84, 22, 28, 5); ctx2d.fill();
  ctx2d.strokeStyle = '#3a2c1c'; ctx2d.lineWidth = 2.5; roundRect(84, WATER_Y - 84, 22, 28, 5); ctx2d.stroke();

  // fisher: a small determined figure in a yellow raincoat
  const fx = 262, fy = WATER_Y - 16;
  const bob = Math.sin(G.t * 2) * 1.6;
  ctx2d.strokeStyle = '#274b63'; ctx2d.lineWidth = 11; ctx2d.lineCap = 'round';
  ctx2d.beginPath(); ctx2d.moveTo(fx - 4, fy - 52); ctx2d.lineTo(fx - 12, fy - 4); ctx2d.stroke();
  ctx2d.beginPath(); ctx2d.moveTo(fx + 8, fy - 52); ctx2d.lineTo(fx + 20, fy - 4); ctx2d.stroke();
  ctx2d.fillStyle = '#f2b63c';
  ctx2d.beginPath();
  ctx2d.moveTo(fx - 22, fy - 48 + bob); ctx2d.quadraticCurveTo(fx - 26, fy - 104 + bob, fx, fy - 110 + bob);
  ctx2d.quadraticCurveTo(fx + 26, fy - 104 + bob, fx + 22, fy - 48 + bob);
  ctx2d.closePath(); ctx2d.fill();
  ctx2d.fillStyle = '#f6cfa8';
  ctx2d.beginPath(); ctx2d.arc(fx + 2, fy - 124 + bob, 17, 0, 6.29); ctx2d.fill();
  ctx2d.fillStyle = '#e2543e'; // hat
  ctx2d.beginPath(); ctx2d.ellipse(fx + 2, fy - 136 + bob, 26, 7, 0, 0, 6.29); ctx2d.fill();
  ctx2d.beginPath(); ctx2d.arc(fx + 2, fy - 136 + bob, 15, Math.PI, 0); ctx2d.fill();
  ctx2d.fillStyle = '#22303e';
  ctx2d.beginPath(); ctx2d.arc(fx + 10, fy - 124 + bob, 2.4, 0, 6.29); ctx2d.fill();
  // arms to the rod handle
  ctx2d.strokeStyle = '#f2b63c'; ctx2d.lineWidth = 10;
  ctx2d.beginPath(); ctx2d.moveTo(fx + 14, fy - 92 + bob); ctx2d.lineTo(fx + 44, fy - 74 + bob); ctx2d.stroke();
  // rod
  const tip = rodTip();
  ctx2d.strokeStyle = '#5a4028'; ctx2d.lineWidth = 4.5;
  ctx2d.beginPath(); ctx2d.moveTo(fx + 34, fy - 66 + bob);
  ctx2d.quadraticCurveTo(318, 262, tip.x, tip.y); ctx2d.stroke();
  // line + bobber / hooked fish
  if (G.bobber && G.state !== 'caught') {
    const b = G.bobber;
    const by = G.state === 'waiting' || G.state === 'bite'
      ? WATER_Y + Math.sin(G.t * 3.2) * 3 + (G.state === 'bite' ? 7 : 0) : b.y;
    ctx2d.strokeStyle = 'rgba(255,255,255,0.85)'; ctx2d.lineWidth = 1.6;
    ctx2d.beginPath(); ctx2d.moveTo(tip.x, tip.y);
    ctx2d.quadraticCurveTo((tip.x + b.x) / 2, Math.max(tip.y, by) + 26, b.x, by);
    ctx2d.stroke();
    ctx2d.fillStyle = '#e2543e';
    ctx2d.beginPath(); ctx2d.arc(b.x, by - 3, 7, Math.PI, 0); ctx2d.fill();
    ctx2d.fillStyle = '#fff';
    ctx2d.beginPath(); ctx2d.arc(b.x, by - 3, 7, 0, Math.PI); ctx2d.fill();
    if (G.state === 'bite') {
      text('!', b.x, by - 44 + Math.sin(G.t * 14) * 4, 44, '#ffd76a', 'center', 900);
    }
    if (G.state === 'reeling' && G.fish) {
      const fx2 = lerp(430, b.x, 0.35) + Math.sin(G.t * 5) * 16;
      const fy2 = WATER_Y + 46 + G.fishY * 190;
      ctx2d.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx2d.beginPath(); ctx2d.moveTo(b.x, by); ctx2d.lineTo(fx2 + 40, fy2); ctx2d.stroke();
      drawFishShape(fx2, fy2, 92 + Math.min(70, G.fishKg * 7), G.fish, -1, 1, G.t * 7);
    }
  }
  if (G.state === 'caught' && G.result) {
    const s = G.result.species;
    const lift = Math.sin(Math.min(1, (4.2 - G.resultTimer) / 0.5) * Math.PI * 0.5);
    drawFishShape(430, WATER_Y - 92 * lift, 130 + Math.min(90, G.result.kg * 8), s, 1, 1, G.t * 9);
  }
}
function drawHUD() {
  // top bar
  ctx2d.fillStyle = 'rgba(8,20,38,0.72)';
  roundRect(16, 14, 560, 54, 14); ctx2d.fill();
  text('🎣 Moonlit Reel', 34, 42, 24, '#fff', 'left', 800);
  const weatherIcon = { clear: '☀', rain: '🌧', fog: '🌫' }[G.weather];
  text(`${phase() === 'night' ? '🌙' : '🕐'} ${clockText()}  ${weatherIcon} ${G.weather}`, 300, 42, 19, '#cfe6ff');
  ctx2d.fillStyle = 'rgba(8,20,38,0.72)';
  roundRect(880, 14, 384, 54, 14); ctx2d.fill();
  text(`🪙 ${G.coins}`, 900, 42, 22, '#ffd76a', 'left', 800);
  text(`🐟 today ${G.caughtToday} · earned ${G.earnedToday}`, 1010, 42, 18, '#cfe6ff');
  // buttons
  drawButton(880, 80, 182, 42, '📖 Fish Log  [L]', G.panel === 'log');
  drawButton(1082, 80, 182, 42, '🛠 Tackle Shop  [B]', G.panel === 'shop');

  if (G.state === 'charging') {
    const x = 440, y = 640, w = 400;
    ctx2d.fillStyle = 'rgba(8,20,38,0.75)'; roundRect(x - 14, y - 34, w + 28, 66, 14); ctx2d.fill();
    text('CAST POWER — release to throw!', x + w / 2, y - 14, 16, '#cfe6ff', 'center', 700);
    const grad = ctx2d.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, '#57d977'); grad.addColorStop(0.7, '#ffd76a'); grad.addColorStop(1, '#ff7a5c');
    ctx2d.fillStyle = 'rgba(255,255,255,0.18)'; roundRect(x, y, w, 18, 9); ctx2d.fill();
    ctx2d.fillStyle = grad; roundRect(x, y, Math.max(18, w * G.power), 18, 9); ctx2d.fill();
  }
  if (G.state === 'reeling') drawReelBar();
  if (G.state === 'caught' && G.result) drawCatchCard();
  if (G.msgTimer > 0 && G.message) {
    ctx2d.font = '600 20px system-ui, sans-serif';
    const w = ctx2d.measureText(G.message).width + 44;
    ctx2d.fillStyle = 'rgba(8,20,38,0.78)';
    roundRect((W - w) / 2, 84, w, 44, 22); ctx2d.fill();
    text(G.message, W / 2, 107, 20, '#fff', 'center');
  }
  text('SPACE / mouse: cast · hook · reel    L: log    B: shop    M: mute', 24, H - 22, 15, 'rgba(255,255,255,0.75)');
}
function drawButton(x, y, w, h, label, active) {
  ctx2d.fillStyle = active ? 'rgba(46,120,180,0.92)' : 'rgba(8,20,38,0.72)';
  roundRect(x, y, w, h, 12); ctx2d.fill();
  ctx2d.strokeStyle = 'rgba(255,255,255,0.35)'; ctx2d.lineWidth = 1.5;
  roundRect(x, y, w, h, 12); ctx2d.stroke();
  text(label, x + w / 2, y + h / 2 + 1, 17, '#fff', 'center', 700);
}
function drawReelBar() {
  const x = 1156, y = 170, w = 46, h = 400;
  ctx2d.fillStyle = 'rgba(8,20,38,0.78)'; roundRect(x - 16, y - 52, w + 32, h + 108, 16); ctx2d.fill();
  text('REEL!', x + w / 2, y - 30, 19, '#ffd76a', 'center', 900);
  ctx2d.fillStyle = 'rgba(20,70,110,0.9)'; roundRect(x, y, w, h, 10); ctx2d.fill();
  const zoneHalf = 0.13 + G.levels.rod * 0.025;
  ctx2d.fillStyle = 'rgba(87,217,119,0.85)';
  roundRect(x + 3, y + (G.zoneY - zoneHalf) * h, w - 6, zoneHalf * 2 * h, 8); ctx2d.fill();
  // the fish marker
  drawFishShape(x + w / 2, y + G.fishY * h, 40, G.fish, 1, 1, G.t * 8);
  // progress + tension
  text('catch', x + w / 2, y + h + 18, 13, '#cfe6ff', 'center');
  ctx2d.fillStyle = 'rgba(255,255,255,0.18)'; roundRect(x - 6, y + h + 28, w + 12, 10, 5); ctx2d.fill();
  ctx2d.fillStyle = '#57d977'; roundRect(x - 6, y + h + 28, (w + 12) * clamp(G.progress, 0, 1), 10, 5); ctx2d.fill();
  ctx2d.fillStyle = G.tension > 0.7 ? '#ff5c5c' : '#ffb36b';
  roundRect(x - 6, y + h + 42, (w + 12) * clamp(G.tension, 0, 1), 6, 3); ctx2d.fill();
  text('hold = lift zone', x + w / 2, y + h + 66, 12.5, 'rgba(255,255,255,0.8)', 'center');
}
function drawCatchCard() {
  const r = G.result, s = r.species;
  const x = 430, y = 150, w = 420, h = 196;
  ctx2d.fillStyle = 'rgba(8,24,44,0.92)'; roundRect(x, y, w, h, 20); ctx2d.fill();
  ctx2d.strokeStyle = RARITY_COLOR[s.rarity]; ctx2d.lineWidth = 3;
  roundRect(x, y, w, h, 20); ctx2d.stroke();
  text(r.isNew ? '✨ NEW SPECIES! ✨' : '🎉 Caught!', x + w / 2, y + 32, 22, RARITY_COLOR[s.rarity], 'center', 900);
  drawFishShape(x + w / 2, y + 92, 170, s, 1, 1, G.t * 6);
  text(`${s.name} · ${RARITY[s.rarity]}`, x + w / 2, y + 142, 23, '#fff', 'center', 800);
  text(`${r.kg.toFixed(2)} kg  →  🪙 ${r.price} coins`, x + w / 2, y + 170, 19, '#ffd76a', 'center', 700);
}
function drawLogPanel() {
  const x = 240, y = 92, w = 800, h = 540;
  ctx2d.fillStyle = 'rgba(7,20,38,0.95)'; roundRect(x, y, w, h, 22); ctx2d.fill();
  ctx2d.strokeStyle = 'rgba(140,200,255,0.5)'; ctx2d.lineWidth = 2; roundRect(x, y, w, h, 22); ctx2d.stroke();
  const found = SPECIES.filter((s) => G.log[s.id]).length;
  text(`📖 Fish Log — ${found}/${SPECIES.length} species discovered`, x + 36, y + 42, 27, '#fff', 'left', 800);
  text(`Today: ${G.caughtToday} fish · ${G.earnedToday} coins · best ever ${G.bestKg.toFixed(2)} kg`, x + 36, y + 76, 18, '#9fd0ff');
  SPECIES.forEach((s, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const cx = x + 36 + col * 256, cy = y + 108 + row * 104;
    const entry = G.log[s.id];
    ctx2d.fillStyle = entry ? 'rgba(30,70,110,0.85)' : 'rgba(255,255,255,0.06)';
    roundRect(cx, cy, 238, 92, 14); ctx2d.fill();
    if (entry) {
      drawFishShape(cx + 58, cy + 40, 92, s, 1, 1, G.t * 3 + i);
      text(s.name, cx + 116, cy + 28, 16.5, '#fff', 'left', 700);
      text(RARITY[s.rarity], cx + 116, cy + 50, 14, RARITY_COLOR[s.rarity]);
      text(`×${entry.count} · best ${entry.best.toFixed(2)}kg`, cx + 116, cy + 70, 13.5, '#cfe6ff');
    } else {
      text('? ? ?', cx + 58, cy + 40, 30, 'rgba(255,255,255,0.35)', 'center', 900);
      text('Undiscovered', cx + 116, cy + 34, 16, 'rgba(255,255,255,0.55)', 'left', 700);
      text(s.when === 'any' ? 'any time' : `best: ${s.when}`, cx + 116, cy + 58, 14, 'rgba(255,255,255,0.45)');
    }
  });
  text('Press L or click the button to close', x + w / 2, y + h - 24, 15, 'rgba(255,255,255,0.6)', 'center');
}
function drawShopPanel() {
  const x = 340, y = 110, w = 600, h = 470;
  ctx2d.fillStyle = 'rgba(7,20,38,0.95)'; roundRect(x, y, w, h, 22); ctx2d.fill();
  ctx2d.strokeStyle = 'rgba(255,215,106,0.55)'; ctx2d.lineWidth = 2; roundRect(x, y, w, h, 22); ctx2d.stroke();
  text('🛠 Tackle Shop', x + 36, y + 44, 29, '#fff', 'left', 800);
  text(`🪙 ${G.coins} coins`, x + w - 36, y + 44, 22, '#ffd76a', 'right', 800);
  text('Better gear = rarer fish, gentler fights, fewer snapped lines.', x + 36, y + 80, 16.5, '#9fd0ff');
  UPGRADES.forEach((u, i) => {
    const cy = y + 112 + i * 104, lvl = G.levels[u.id];
    ctx2d.fillStyle = 'rgba(30,70,110,0.85)'; roundRect(x + 32, cy, w - 64, 90, 16); ctx2d.fill();
    text(u.name, x + 56, cy + 30, 20, '#fff', 'left', 750);
    text(u.desc, x + 56, cy + 58, 15.5, '#cfe6ff');
    for (let p = 0; p < 3; p++) {
      ctx2d.fillStyle = p < lvl ? '#ffd76a' : 'rgba(255,255,255,0.22)';
      ctx2d.beginPath(); ctx2d.arc(x + 420 + p * 26, cy + 32, 9, 0, 6.29); ctx2d.fill();
    }
    if (lvl >= 3) text('MAX', x + 500, cy + 62, 18, '#57d977', 'center', 900);
    else {
      const afford = G.coins >= u.costs[lvl];
      ctx2d.fillStyle = afford ? '#2e9e57' : 'rgba(255,255,255,0.14)';
      roundRect(x + 442, cy + 44, 118, 36, 10); ctx2d.fill();
      text(`Buy 🪙${u.costs[lvl]}`, x + 501, cy + 63, 16.5, afford ? '#fff' : 'rgba(255,255,255,0.55)', 'center', 800);
    }
    text(`[${i + 1}]`, x + 56, cy + 80, 13, 'rgba(255,255,255,0.55)');
  });
  text('Click Buy or press 1 / 2 / 3 · B to close', x + w / 2, y + h - 26, 15, 'rgba(255,255,255,0.6)', 'center');
}
function draw() {
  const scale = Math.min(canvas.width / W, canvas.height / H);
  ctx2d.setTransform(1, 0, 0, 1, 0, 0);
  ctx2d.fillStyle = '#0b1626'; ctx2d.fillRect(0, 0, canvas.width, canvas.height);
  const ox = (canvas.width - W * scale) / 2, oy = (canvas.height - H * scale) / 2;
  const shx = (rand() - 0.5) * G.shake, shy = (rand() - 0.5) * G.shake;
  ctx2d.setTransform(scale, 0, 0, scale, ox + shx * scale, oy + shy * scale);
  drawScene();
  drawHUD();
  if (G.panel === 'log') drawLogPanel();
  if (G.panel === 'shop') drawShopPanel();
}
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

// ---------- input ----------
function press() {
  ensureAudio();
  if (G.panel) return;
  G.holding = true;
  startCharge();
}
function release() {
  G.holding = false;
  releaseCast();
}
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Space') { e.preventDefault(); press(); }
  else if (e.code === 'KeyL') G.panel = G.panel === 'log' ? null : 'log';
  else if (e.code === 'KeyB') G.panel = G.panel === 'shop' ? null : 'shop';
  else if (e.code === 'Escape') G.panel = null;
  else if (G.panel === 'shop' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
    buyUpgrade(UPGRADES[Number(e.code.slice(-1)) - 1]);
  }
});
addEventListener('keyup', (e) => { if (e.code === 'Space') release(); });
function toGameCoords(e) {
  const scale = Math.min(canvas.width / W, canvas.height / H);
  const rect = canvas.getBoundingClientRect();
  const px = (e.clientX - rect.left) * (canvas.width / rect.width);
  const py = (e.clientY - rect.top) * (canvas.height / rect.height);
  return { x: (px - (canvas.width - W * scale) / 2) / scale, y: (py - (canvas.height - H * scale) / 2) / scale };
}
canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  const p = toGameCoords(e);
  if (p.x > 880 && p.x < 1062 && p.y > 80 && p.y < 122) { G.panel = G.panel === 'log' ? null : 'log'; return; }
  if (p.x > 1082 && p.x < 1264 && p.y > 80 && p.y < 122) { G.panel = G.panel === 'shop' ? null : 'shop'; return; }
  if (G.panel === 'shop') {
    UPGRADES.forEach((u, i) => {
      const cy = 110 + 112 + i * 104;
      if (p.x > 782 && p.x < 900 && p.y > cy + 44 && p.y < cy + 80) buyUpgrade(u);
    });
    return;
  }
  if (G.panel) return;
  G.holding = true;
  startCharge();
});
addEventListener('pointerup', release);

// ---------- screenshot staging (?shot=…) & main loop ----------
function stageShot(name) {
  G.msgTimer = 0;
  if (name === 'cast') {
    G.dayMinutes = 18 * 60 + 50; G.weather = 'clear';
    G.state = 'waiting'; G.castDist = 0.72;
    G.bobber = { x: 980, y: WATER_Y };
    G.coins = 148; G.caughtToday = 6; G.earnedToday = 212;
    G.message = 'Golden hour — hold, release, wait for the bite…';
    G.msgTimer = 99;
    ripple(980, WATER_Y, 30); ripple(940, WATER_Y, 18);
  } else if (name === 'reel') {
    G.dayMinutes = 10 * 60 + 20; G.weather = 'rain';
    G.state = 'reeling'; G.fish = SPECIES[6]; G.fishKg = 2.31;
    G.bobber = { x: 900, y: WATER_Y }; G.castDist = 0.6;
    G.zoneY = 0.42; G.fishY = 0.45; G.progress = 0.62; G.tension = 0.3;
    G.coins = 96; G.caughtToday = 4; G.earnedToday = 131;
    G.message = 'A Lantern Koi! Keep it inside the green zone!';
    G.msgTimer = 99;
  } else if (name === 'log') {
    G.dayMinutes = 13 * 60 + 5; G.weather = 'clear';
    G.panel = 'log'; G.coins = 264; G.caughtToday = 11; G.earnedToday = 486; G.bestKg = 7.42;
    G.log = {
      minnow: { count: 9, best: 0.24 }, perch: { count: 7, best: 1.02 },
      carp: { count: 5, best: 2.87 }, trout: { count: 3, best: 1.64 },
      catfish: { count: 2, best: 4.91 }, pike: { count: 2, best: 3.38 },
      koi: { count: 1, best: 2.31 }, sturgeon: { count: 1, best: 7.42 },
    };
  } else if (name === 'night') {
    G.dayMinutes = 22 * 60 + 40; G.weather = 'clear';
    G.state = 'caught';
    G.result = { species: SPECIES[9], kg: 1.18, price: 205, isNew: true };
    G.resultTimer = 99;
    G.coins = 431; G.caughtToday = 14; G.earnedToday = 742;
    G.message = 'Under the moon, the Moonfish glows…';
    G.msgTimer = 99;
  }
}
load();
if (SHOT) stageShot(SHOT);
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!SHOT) update(dt); else G.t += dt;
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
