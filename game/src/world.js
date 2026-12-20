(function(){
// world.js — the valley: terrain, lake, pine forest, village, runway,
// fire fronts and the three missions. Pure data + rules, no DOM.
const {makeRng,hash2,clamp}=typeof require!=='undefined'?require('./rng.js'):window.FB.rng;

const WORLD_R = 2600;                    // playable radius, metres
const LAKE = { x: -1050, y: -750, rx: 800, ry: 520 };
const VILLAGE = { x: 1400, y: 1050, r: 330 };
const RUNWAY = { x0: 820, x1: 1980, y: 560, w: 78, hdg: Math.PI / 2 }; // eastbound strip
const CELL = 70;                          // fire/forest grid step

const MISSIONS = [
  { id: 1, name: 'PINE RIDGE', sub: 'Three calm fronts. Learn the scoop.',
    fronts: [[-150, 350], [520, -250], [150, 980]], wind: 0, gust: 0,
    spread: 0.0005, ember: 0, fuel: 100, time: 600, dusk: 0 },
  { id: 2, name: 'CROSSWIND CANYON', sub: 'West wind shoves flames at the village.',
    fronts: [[-350, 150], [300, 550], [650, -450], [50, 1250]], wind: 1, gust: 1,
    spread: 0.000655, ember: 0, fuel: 100, time: 600, dusk: 0 },
  { id: 3, name: 'EMBER DUSK', sub: 'Embers spot new fires. Fuel is tight.',
    fronts: [[-250, 500], [450, 100], [700, 800], [-50, -350]], wind: 0.5, gust: 0.5,
    spread: 0.00065, ember: 0.016, fuel: 92, time: 660, dusk: 1 },
];

function lakeDist(x, y) { // <1 inside the lake ellipse
  const dx = (x - LAKE.x) / LAKE.rx, dy = (y - LAKE.y) / LAKE.ry;
  return Math.sqrt(dx * dx + dy * dy);
}
const overLake = (x, y) => lakeDist(x, y) < 0.96;
function onRunway(x, y) {
  return x > RUNWAY.x0 - 30 && x < RUNWAY.x1 + 30 && Math.abs(y - RUNWAY.y) < RUNWAY.w / 2;
}
function terrainH(x, y) {
  const r = Math.sqrt((x / 1.12) ** 2 + y ** 2);
  let h = 14 + 10 * Math.sin(x * 0.0016 + 2.1) * Math.cos(y * 0.0013 - 0.7)
        + 7 * Math.sin((x + y) * 0.0031);
  const rim = clamp((r - 1750) / 850, 0, 1.35);
  h += rim * rim * 780;                                   // alpine walls
  h += 260 * Math.exp(-(((x + 2100) / 620) ** 2 + ((y - 1500) / 620) ** 2)); // NW peak
  h += 300 * Math.exp(-(((x - 2250) / 660) ** 2 + ((y + 1400) / 660) ** 2)); // SE peak
  const ld = lakeDist(x, y);
  if (ld < 1.25) h = h * clamp((ld - 0.92) / 0.33, 0, 1) - 5 * clamp((1 - ld) / 0.2, 0, 1);
  const vd = Math.hypot(x - VILLAGE.x, y - VILLAGE.y);
  if (vd < 520) h = h * clamp((vd - 330) / 190, 0, 1) + 16 * clamp((520 - vd) / 190, 0, 1);
  if (x > RUNWAY.x0 - 260 && x < RUNWAY.x1 + 260 && Math.abs(y - RUNWAY.y) < 260)
    h = h * clamp((Math.abs(y - RUNWAY.y) - 90) / 170, 0, 1) + 15 * clamp((260 - Math.abs(y - RUNWAY.y)) / 170, 0, 1);
  return h;
}
const groundH = (x, y) => Math.max(terrainH(x, y), overLake(x, y) ? 0 : -999);

const ALL_FRONTS = MISSIONS.flatMap(m => m.fronts);
function isForest(x, y) {
  if (overLake(x, y) || onRunway(x, y)) return false;
  if (Math.hypot(x - VILLAGE.x, y - VILLAGE.y) < VILLAGE.r + 60) return false;
  const h = terrainH(x, y);
  if (h < 4 || h > 300) return false;
  for (const [fx, fy] of ALL_FRONTS) if (Math.hypot(x - fx, y - fy) < 560) return true;
  return hash2(Math.floor(x / 140), Math.floor(y / 140), 7) > 0.34;
}
function surfaceAt(x, y) { // render + rules classification
  if (overLake(x, y)) return 'lake';
  if (onRunway(x, y)) return 'runway';
  if (Math.hypot(x - VILLAGE.x, y - VILLAGE.y) < VILLAGE.r) return 'village';
  const h = terrainH(x, y);
  if (h > 470) return 'snow';
  if (h > 300) return 'rock';
  if (isForest(x, y)) return 'forest';
  return 'meadow';
}

// One valley instance: forest/fire grid built from the mission + seed.
function makeWorld(missionIdx, seed) {
  const mission = MISSIONS[missionIdx];
  const rng = makeRng(seed * 7919 + missionIdx * 104729 + 13);
  const cells = [], byKey = new Map();
  const key = (cx, cy) => cx + ',' + cy;
  for (let cy = -38; cy <= 38; cy++) for (let cx = -38; cx <= 38; cx++) {
    const x = cx * CELL, y = cy * CELL;
    if (Math.hypot(x, y) > WORLD_R + 200) continue;
    const cell = { cx, cy, x, y, forest: isForest(x, y), state: 0, heat: 0,
      village: Math.hypot(x - VILLAGE.x, y - VILLAGE.y) < VILLAGE.r };
    cells.push(cell); byKey.set(key(cx, cy), cell);
  }
  let lit = 0;
  for (const [fx, fy] of mission.fronts) {
    const jx = fx + (rng() - 0.5) * 160, jy = fy + (rng() - 0.5) * 160;
    for (const c of cells) {
      if (c.forest && c.state === 0 && Math.hypot(c.x - jx, c.y - jy) < 152) {
        c.state = 1; c.heat = 0.5 + rng() * 0.4; lit++;
      }
    }
  }
  return { mission, seed, rng, cells, byKey, key, lit0: lit,
    burnt: 0, doused: 0, villageHit: false, emberTimer: 8 };
}
const burningCells = w => w.cells.filter(c => c.state === 1);
function fireCentroid(w) {
  const b = burningCells(w);
  if (!b.length) return null;
  let x = 0, y = 0, heat = 0;
  for (const c of b) { x += c.x * c.heat; y += c.y * c.heat; heat += c.heat; }
  return { x: x / heat, y: y / heat, count: b.length, heat };
}

// Fire grows, spreads (wind-biased), spots embers, eventually burns out.
function stepFire(w, dt) {
  const m = w.mission, events = [];
  for (const c of w.cells) {
    if (c.state !== 1) continue;
    c.heat = Math.min(1.25, c.heat + dt * 0.006);
    c.age = (c.age || 0) + dt;
    if (c.age > 240 && c.heat < 0.9) { c.state = 2; w.burnt++; events.push('burnout'); continue; }
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of dirs) {
      const n = w.byKey.get(w.key(c.cx + dx, c.cy + dy));
      if (!n || n.state !== 0) continue;
      if (!n.forest && !n.village) continue;
      let p = m.spread * c.heat * dt;
      if (dx === 1) p *= 1 + m.wind * 2.2;        // wind pushes flames east
      if (dx === -1) p *= 1 - m.wind * 0.55;
      if (w.rng() < p) {
        n.state = 1; n.heat = 0.4; n.age = 0;
        if (n.village && Math.hypot(n.x - VILLAGE.x, n.y - VILLAGE.y) < 210) { w.villageHit = true; events.push('village'); }
        else events.push('spread');
      }
    }
  }
  if (m.ember > 0) {                                // embers leap ahead (east)
    w.emberTimer -= dt;
    if (w.emberTimer <= 0) {
      w.emberTimer = 6 + w.rng() * 8;
      const b = burningCells(w);
      if (b.length && w.rng() < m.ember * 10) {
        const src = b[Math.floor(w.rng() * b.length)];
        const tx = src.x + 260 + w.rng() * 320, ty = src.y + (w.rng() - 0.5) * 300;
        const n = w.byKey.get(w.key(Math.round(tx / CELL), Math.round(ty / CELL)));
        if (n && n.state === 0 && n.forest) {
          n.state = 1; n.heat = 0.45; n.age = 0; events.push('ember');
          if (n.village) w.villageHit = true;
        }
      }
    }
  }
  return events;
}

// A water curtain hits the ground: cool every burning cell in the splash.
function splash(w, x, y, radius, power) {
  let hit = 0, out = 0;
  for (const c of w.cells) {
    if (c.state !== 1) continue;
    const d = Math.hypot(c.x - x, c.y - y);
    if (d > radius + CELL * 0.6) continue;
    const fall = clamp(1.18 - d / (radius + CELL * 0.6), 0.2, 1);
    c.heat -= power * fall;
    hit++;
    if (c.heat <= 0.05) { c.state = 3; c.heat = 0; out++; w.doused++; }
  }
  return { hit, out };
}

// Deterministic pine positions for rendering (hash scatter, no storage).
function treeAt(gx, gy) { // grid step 46 m; null = no tree
  const h1 = hash2(gx, gy, 31);
  if (h1 < 0.42) return null;
  const x = gx * 46 + (hash2(gx, gy, 32) - 0.5) * 34;
  const y = gy * 46 + (hash2(gx, gy, 33) - 0.5) * 34;
  if (!isForest(x, y)) return null;
  return { x, y, s: 0.75 + hash2(gx, gy, 34) * 0.8, tone: hash2(gx, gy, 35) };
}
function houseAt(i) { // village houses, deterministic ring layout
  const a = hash2(i, 3, 41) * Math.PI * 2, r = 60 + hash2(i, 4, 41) * 240;
  return { x: VILLAGE.x + Math.cos(a) * r, y: VILLAGE.y + Math.sin(a) * r * 0.8,
    s: 0.8 + hash2(i, 5, 41) * 0.7, rot: hash2(i, 6, 41) * Math.PI, tone: hash2(i, 7, 41) };
}
const HOUSES = 46;

const api={WORLD_R,LAKE,VILLAGE,RUNWAY,CELL,MISSIONS,lakeDist,overLake,onRunway,terrainH,groundH,isForest,surfaceAt,makeWorld,burningCells,fireCentroid,stepFire,splash,treeAt,houseAt,HOUSES};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else (window.FB=window.FB||{}).world=api;
})();
