(function(){
// render.js — chase-camera 3D-ish canvas renderer: terrain mesh, pines,
// village, fire + smoke, the water bomber, particles and the big HUD.
const {clamp,hash2,angDiff}=window.FB.rng;
const {LAKE,RUNWAY,VILLAGE,terrainH,surfaceAt,treeAt,houseAt,HOUSES,burningCells}=window.FB.world;
const {agl,stallSpeed}=window.FB.sim;

const PAL = [
  { sky0: '#2e7fd9', sky1: '#bfe6ff', fog: '190,225,250', sun: '#fff3b0',
    lake: '#12b5c9', lake2: '#0e93b8', forest: '#1e6b34', forest2: '#277a3c',
    meadow: '#79c25e', meadow2: '#86c964', rock: '#8d8fa3', snow: '#ffffff',
    village: '#d9c08a', runway: '#4a4f5a' },
  { sky0: '#2e7fd9', sky1: '#bfe6ff', fog: '190,225,250', sun: '#fff3b0',
    lake: '#12b5c9', lake2: '#0e93b8', forest: '#1e6b34', forest2: '#277a3c',
    meadow: '#79c25e', meadow2: '#86c964', rock: '#8d8fa3', snow: '#ffffff',
    village: '#d9c08a', runway: '#4a4f5a' },
  { sky0: '#3a4a8f', sky1: '#ffb37a', fog: '240,180,140', sun: '#ffd9a0',
    lake: '#1a7fa8', lake2: '#146a94', forest: '#17502e', forest2: '#1f6b3a',
    meadow: '#5da354', meadow2: '#74b862', rock: '#7a7d96', snow: '#ffe9dd',
    village: '#cdb083', runway: '#434854' },
];
const vertCache = new Map();
function vert(gx, gy, pal) {
  const k = gx + ',' + gy + ',' + pal;
  let v = vertCache.get(k);
  if (!v) {
    const x = gx * 110, y = gy * 110, h = terrainH(x, y), s = surfaceAt(x, y);
    const P = PAL[pal], vary = hash2(gx, gy, 9);
    let col = s === 'lake' ? (vary > 0.5 ? P.lake : P.lake2)
      : s === 'forest' ? (vary > 0.5 ? P.forest : P.forest2)
      : s === 'meadow' ? (vary > 0.5 ? P.meadow : P.meadow2)
      : P[s] || P.meadow;
    v = { x, y, z: s === 'lake' ? 0 : h, col, s };
    if (vertCache.size > 9000) vertCache.clear();
    vertCache.set(k, v);
  }
  return v;
}

function makeParticles() { return []; }
function burst(parts, kind, x, y, z, n, spread, up) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
    parts.push({ kind, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, z,
      vx: Math.cos(a) * r * 0.35, vy: Math.sin(a) * r * 0.35,
      vz: up * (0.5 + Math.random()), life: 0, ttl: 0.9 + Math.random() * 1.4,
      s: 6 + Math.random() * 14 });
  }
  if (parts.length > 900) parts.splice(0, parts.length - 900);
}

function draw(ctx, W, H, g, parts, ui) {
  const p = g.plane, pal = g.world.mission.dusk ? 2 : 0, P = PAL[pal];
  const t = ui.time;
  // camera: behind + above, looking past the plane; bank rolls the world a
  // little less than the plane so the horizon stays readable.
  const pitchVis = clamp(p.vs / Math.max(p.speed, 30), -0.4, 0.4);
  const fx = Math.sin(p.hdg), fy = Math.cos(p.hdg);
  const rx = fy, ry = -fx;
  const shake = g.shake * 7;
  const cam = { x: p.x - fx * 52, y: p.y - fy * 52, z: p.z + 19 - pitchVis * 30 };
  const look = { x: p.x + fx * 230, y: p.y + fy * 230, z: p.z - 26 + pitchVis * 120 };
  let fwd = norm3(look.x - cam.x, look.y - cam.y, look.z - cam.z);
  let right = norm3(fwd.y, -fwd.x, 0);
  let up = cross(right, fwd);
  const roll = -p.bank * 0.55;
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right2 = add3(scale3(right, cr), scale3(up, sr));
  const up2 = add3(scale3(up, cr), scale3(right, -sr));
  right = right2; up = up2;
  const focal = H * 0.92, cx = W / 2 + (Math.random() - 0.5) * shake;
  const cy = H * 0.46 + (Math.random() - 0.5) * shake;
  const proj = (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const cz = dx * fwd.x + dy * fwd.y + dz * fwd.z;
    if (cz < 8) return null;
    const px = dx * right.x + dy * right.y + dz * right.z;
    const py = dx * up.x + dy * up.y + dz * up.z;
    return { x: cx + (px / cz) * focal, y: cy - (py / cz) * focal, z: cz,
      s: focal / cz };
  };

  // sky + sun + clouds
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  sky.addColorStop(0, P.sky0); sky.addColorStop(1, P.sky1);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  const sunDir = { x: -0.45, y: 0.75, z: 0.62 };
  const sunP = proj(cam.x + sunDir.x * 4000, cam.y + sunDir.y * 4000, cam.z + sunDir.z * 4000);
  if (sunP) {
    const grd = ctx.createRadialGradient(sunP.x, sunP.y, 4, sunP.x, sunP.y, 150);
    grd.addColorStop(0, 'rgba(255,246,190,0.95)'); grd.addColorStop(1, 'rgba(255,246,190,0)');
    ctx.fillStyle = grd; ctx.fillRect(sunP.x - 150, sunP.y - 150, 300, 300);
    ctx.fillStyle = P.sun; circle(ctx, sunP.x, sunP.y, 30);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  for (let i = 0; i < 26; i++) {
    const wx = (hash2(i, 1, 51) - 0.5) * 5600, wy = (hash2(i, 2, 51) - 0.5) * 5600;
    const q = proj(wx, wy, 620 + hash2(i, 3, 51) * 260);
    if (!q || q.z > 5200) continue;
    const s = clamp(q.s * 130, 6, 190);
    ellipse(ctx, q.x, q.y, s, s * 0.32);
    ellipse(ctx, q.x + s * 0.5, q.y + s * 0.08, s * 0.7, s * 0.26);
  }

  // terrain mesh, far to near
  const gx0 = Math.floor((p.x - 2500) / 110), gx1 = Math.ceil((p.x + 2500) / 110);
  const gy0 = Math.floor((p.y - 2500) / 110), gy1 = Math.ceil((p.y + 2500) / 110);
  const quads = [];
  for (let gy = gy0; gy < gy1; gy++) for (let gx = gx0; gx < gx1; gx++) {
    const mx = gx * 110 + 55, my = gy * 110 + 55;
    const relx = mx - cam.x, rely = my - cam.y;
    const cz = relx * fwd.x + rely * fwd.y;
    if (cz < -160 || cz > 3400) continue;
    if (Math.abs(relx * right.x + rely * right.y) > cz * 1.35 + 500) continue;
    quads.push({ gx, gy, cz });
  }
  quads.sort((a, b) => b.cz - a.cz);
  for (const q of quads) {
    const a = vert(q.gx, q.gy, pal), b = vert(q.gx + 1, q.gy, pal);
    const c = vert(q.gx + 1, q.gy + 1, pal), d = vert(q.gx, q.gy + 1, pal);
    const pa = proj(a.x, a.y, a.z), pb = proj(b.x, b.y, b.z);
    const pc = proj(c.x, c.y, c.z), pd = proj(d.x, d.y, d.z);
    if (!pa || !pb || !pc || !pd) continue;
    ctx.fillStyle = shade(a.col, clamp(1.06 - q.cz / 5200, 0.72, 1.06));
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y);
    ctx.lineTo(pc.x, pc.y); ctx.lineTo(pd.x, pd.y);
    ctx.closePath(); ctx.fill();
    if (a.s === 'lake' && hash2(q.gx, q.gy, Math.floor(t * 2)) > 0.93) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      circle(ctx, (pa.x + pc.x) / 2, (pa.y + pc.y) / 2, Math.max(1.5, pa.s * 7));
    }
  }
  drawRunway(ctx, proj, t);
  drawVillage(ctx, proj, pal);
  drawFireGround(ctx, proj, g, t);
  drawTrees(ctx, proj, p, pal);
  drawFireFlames(ctx, proj, g, t);
  drawDrops(ctx, proj, g, t);
  stepParticles(ctx, proj, parts, ui.dt);
  drawPlane(ctx, W, H, g, t, ui);
  if (ui.hud) drawHud(ctx, W, H, g, ui);
}
function norm3(x, y, z) { const l = Math.hypot(x, y, z) || 1;
  return { x: x / l, y: y / l, z: z / l }; }
function cross(a, b) { return { x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
const scale3 = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const add3 = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
function ellipse(ctx, x, y, rx, ry) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill(); }
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * f, 0, 255) | 0;
  const gg = clamp(((n >> 8) & 255) * f, 0, 255) | 0;
  const b = clamp((n & 255) * f, 0, 255) | 0;
  return `rgb(${r},${gg},${b})`;
}
function poly(ctx, pts, fill) {
  ctx.fillStyle = fill; ctx.beginPath();
  pts.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y));
  ctx.closePath(); ctx.fill();
}
function drawRunway(ctx, proj, t) {
  const z = 16, y0 = RUNWAY.y - RUNWAY.w / 2, y1 = RUNWAY.y + RUNWAY.w / 2;
  const corners = [[RUNWAY.x0, y0], [RUNWAY.x1, y0], [RUNWAY.x1, y1], [RUNWAY.x0, y1]]
    .map(([x, y]) => proj(x, y, z));
  if (corners.some(c => !c)) return;
  poly(ctx, corners, '#454b56');
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3;
  ctx.beginPath();
  corners.forEach((c, i) => i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y));
  ctx.closePath(); ctx.stroke();
  for (let x = RUNWAY.x0 + 70; x < RUNWAY.x1 - 40; x += 130) {
    const a = proj(x, RUNWAY.y, z + 0.4), b = proj(x + 62, RUNWAY.y, z + 0.4);
    if (!a || !b) continue;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = clamp(a.s * 4, 1.5, 9);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (let i = 0; i < 9; i++) { // threshold bars + edge lights
    const x = RUNWAY.x0 + i * (RUNWAY.x1 - RUNWAY.x0) / 8;
    for (const y of [y0, y1]) {
      const q = proj(x, y, z + 2);
      if (q) { ctx.fillStyle = Math.floor(t * 2 + i) % 2 ? '#ffe27a' : '#ffb703';
        circle(ctx, q.x, q.y, clamp(q.s * 3.4, 1.4, 7)); }
    }
  }
}
function drawVillage(ctx, proj, pal) {
  const houses = [];
  for (let i = 0; i < HOUSES; i++) {
    const h = houseAt(i), base = terrainH(h.x, h.y);
    const q = proj(h.x, h.y, base);
    if (q && q.z < 2600) houses.push({ h, base, q });
  }
  houses.sort((a, b) => b.q.z - a.q.z);
  for (const { h, base, q } of houses) {
    const w = 26 * h.s, d = 20 * h.s, hh = 15 * h.s;
    const cos = Math.cos(h.rot), sin = Math.sin(h.rot);
    const corner = (lx, ly, lz) => proj(h.x + lx * cos - ly * sin,
      h.y + lx * sin + ly * cos, base + lz);
    const c = [corner(-w / 2, -d / 2, 0), corner(w / 2, -d / 2, 0),
      corner(w / 2, d / 2, 0), corner(-w / 2, d / 2, 0)];
    const top = [corner(-w / 2, -d / 2, hh), corner(w / 2, -d / 2, hh),
      corner(w / 2, d / 2, hh), corner(-w / 2, d / 2, hh)];
    const ridgeL = corner(-w / 2, 0, hh + 8 * h.s), ridgeR = corner(w / 2, 0, hh + 8 * h.s);
    if ([...c, ...top, ridgeL, ridgeR].some(v => !v)) continue;
    const wall = h.tone > 0.5 ? '#fff4e0' : '#f6dfba';
    poly(ctx, [c[0], c[1], top[1], top[0]], shade(wall, 0.82));
    poly(ctx, [c[1], c[2], top[2], top[1]], wall);
    poly(ctx, [top[0], top[1], ridgeR, ridgeL], '#b23a2e');
    poly(ctx, [top[3], top[2], ridgeR, ridgeL], '#8f2d23');
    if (pal === 2 && q.s > 0.14) { ctx.fillStyle = '#ffd97a';
      circle(ctx, q.x, q.y - q.s * 8, clamp(q.s * 3, 1.2, 5)); }
  }
  const tower = proj(VILLAGE.x, VILLAGE.y + 60, terrainH(VILLAGE.x, VILLAGE.y) + 74);
  const towerB = proj(VILLAGE.x, VILLAGE.y + 60, terrainH(VILLAGE.x, VILLAGE.y));
  if (tower && towerB) {
    ctx.strokeStyle = '#7a4a2b'; ctx.lineWidth = clamp(tower.s * 9, 2, 14);
    ctx.beginPath(); ctx.moveTo(towerB.x, towerB.y); ctx.lineTo(tower.x, tower.y); ctx.stroke();
    ctx.fillStyle = '#b23a2e';
    ctx.beginPath(); ctx.moveTo(tower.x - tower.s * 15, tower.y);
    ctx.lineTo(tower.x + tower.s * 15, tower.y);
    ctx.lineTo(tower.x, tower.y - tower.s * 24); ctx.closePath(); ctx.fill();
  }
}
function drawFireGround(ctx, proj, g, t) {
  for (const c of g.world.cells) {
    if (c.state === 0) continue;
    const q = proj(c.x, c.y, terrainH(c.x, c.y) + 1.5);
    if (!q || q.z > 3000) continue;
    const r = clamp(q.s * 46, 2, 130);
    if (c.state === 1) {
      const flick = 0.75 + 0.25 * Math.sin(t * 9 + c.cx * 3.1 + c.cy * 1.7);
      ctx.fillStyle = `rgba(255,${90 + flick * 60 | 0},10,${0.5 * c.heat})`;
      ellipse(ctx, q.x, q.y, r, r * 0.42);
    } else if (c.state === 2) {
      ctx.fillStyle = 'rgba(38,34,32,0.78)'; ellipse(ctx, q.x, q.y, r, r * 0.42);
    } else {
      ctx.fillStyle = 'rgba(70,90,80,0.55)'; ellipse(ctx, q.x, q.y, r, r * 0.42);
    }
  }
}
function drawTrees(ctx, proj, p, pal) {
  const trees = [];
  const gx0 = Math.floor((p.x - 950) / 46), gx1 = Math.ceil((p.x + 950) / 46);
  const gy0 = Math.floor((p.y - 950) / 46), gy1 = Math.ceil((p.y + 950) / 46);
  for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
    const tr = treeAt(gx, gy);
    if (!tr) continue;
    const q = proj(tr.x, tr.y, terrainH(tr.x, tr.y));
    if (q && q.z < 1500) trees.push({ tr, q });
  }
  trees.sort((a, b) => b.q.z - a.q.z);
  for (const { tr, q } of trees) {
    const hgt = q.s * 30 * tr.s, wid = hgt * 0.34;
    if (hgt < 3) continue;
    const dark = pal === 2 ? '#123d22' : '#14532a';
    const lite = pal === 2 ? '#1d6b38' : '#237a3d';
    ctx.fillStyle = '#5d3d24';
    ctx.fillRect(q.x - wid * 0.08, q.y - hgt * 0.16, wid * 0.16, hgt * 0.16);
    poly(ctx, [{ x: q.x - wid, y: q.y - hgt * 0.1 }, { x: q.x + wid, y: q.y - hgt * 0.1 },
      { x: q.x, y: q.y - hgt * 0.72 }], tr.tone > 0.5 ? dark : lite);
    poly(ctx, [{ x: q.x - wid * 0.68, y: q.y - hgt * 0.5 },
      { x: q.x + wid * 0.68, y: q.y - hgt * 0.5 },
      { x: q.x, y: q.y - hgt }], tr.tone > 0.5 ? lite : dark);
  }
}
function drawFireFlames(ctx, proj, g, t) {
  const cells = burningCells(g.world)
    .map(c => ({ c, q: proj(c.x, c.y, terrainH(c.x, c.y)) }))
    .filter(v => v.q && v.q.z < 2600)
    .sort((a, b) => b.q.z - a.q.z);
  for (const { c, q } of cells) {
    const base = clamp(q.s * 34 * c.heat, 2, 95);
    for (let i = 0; i < 3; i++) {
      const ph = t * (6 + i) + hash2(c.cx, c.cy, i) * 9;
      const fh = base * (1.5 + 0.45 * Math.sin(ph)) * (1 - i * 0.22);
      const fw = base * (0.62 - i * 0.15);
      const lean = Math.sin(ph * 0.7) * fw * 0.35 + g.world.mission.wind * fw * 0.5;
      ctx.fillStyle = ['rgba(232,72,8,0.92)', 'rgba(255,140,10,0.94)',
        'rgba(255,205,60,0.96)'][i];
      ctx.beginPath();
      ctx.moveTo(q.x - fw, q.y);
      ctx.quadraticCurveTo(q.x - fw * 0.4, q.y - fh * 0.62, q.x + lean, q.y - fh);
      ctx.quadraticCurveTo(q.x + fw * 0.4, q.y - fh * 0.62, q.x + fw, q.y);
      ctx.closePath(); ctx.fill();
    }
    // smoke column: puffs climbing and drifting east with the wind
    if (q.z < 1900 && hash2(c.cx, c.cy, 77) < 0.45) for (let i = 0; i < 4; i++) {
      const life = (t * 0.14 + hash2(c.cx, c.cy, 20 + i)) % 1;
      const sx = q.x + (g.world.mission.wind * 130 + 26) * life * q.s * 2.2;
      const sy = q.y - base * 1.6 - life * q.s * 330;
      const sr = clamp(q.s * (22 + life * 72), 3, 88);
      ctx.fillStyle = `rgba(70,66,72,${0.2 * (1 - life) * c.heat})`;
      ellipse(ctx, sx, sy, sr, sr * 0.72);
    }
  }
}
function drawDrops(ctx, proj, g, t) {
  for (const d of g.drops) {
    // the falling curtain: a sheet of streaks under the release point
    for (let i = 0; i < 26; i++) {
      const ox = (hash2(i, 3, 61) - 0.5) * (60 + d.amount);
      const oy = (hash2(i, 4, 61) - 0.5) * (60 + d.amount);
      const top = proj(d.x + ox, d.y + oy, d.z + 13 + hash2(i, 5, 61) * 17);
      const bot = proj(d.x + ox, d.y + oy, d.z - 6);
      if (!top || !bot) continue;
      ctx.strokeStyle = 'rgba(190,235,255,0.85)';
      ctx.lineWidth = clamp(top.s * 8, 1.8, 13);
      ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bot.x, bot.y); ctx.stroke();
    }
    const q = proj(d.x, d.y, d.z);
    if (q) { ctx.fillStyle = 'rgba(160,225,255,0.35)';
      ellipse(ctx, q.x, q.y, clamp(q.s * (46 + d.amount * 0.7), 6, 190),
        clamp(q.s * 30, 4, 90)); }
  }
}
function stepParticles(ctx, proj, parts, dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const pt = parts[i];
    pt.life += dt;
    if (pt.life > pt.ttl) { parts.splice(i, 1); continue; }
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vz -= (pt.kind === 'steam' || pt.kind === 'smoke' ? -7 : 15) * dt;
    const q = proj(pt.x, pt.y, pt.z);
    if (!q) continue;
    const fade = 1 - pt.life / pt.ttl;
    const r = clamp(q.s * pt.s * (pt.kind === 'steam' ? 1 + pt.life : 1), 1.2, 90);
    ctx.fillStyle = pt.kind === 'steam' ? `rgba(245,250,255,${0.55 * fade})`
      : pt.kind === 'smoke' ? `rgba(60,58,64,${0.5 * fade})`
      : pt.kind === 'spray' ? `rgba(220,245,255,${0.8 * fade})`
      : `rgba(170,228,255,${0.75 * fade})`;
    ellipse(ctx, q.x, q.y, r, r * 0.75);
  }
}

// The hero: a big red/white twin-prop water bomber, rear three-quarter.
function drawPlane(ctx, W, H, g, t, ui) {
  const p = g.plane;
  const scale = H / 720;
  const x = W / 2, y = H * 0.63 + clamp(-p.vs, -16, 16) * 1.1 * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(p.bank * 0.82);
  ctx.scale(scale, scale);
  const bob = Math.sin(t * 7) * 1.6;
  ctx.translate(0, bob);
  // shadow of effort: exhaust + spray handled by particles in main
  // tail fin + tailplane
  poly(ctx, [{ x: -8, y: -58 }, { x: 10, y: -58 }, { x: 16, y: -118 },
    { x: -2, y: -126 }], '#d92b20');
  poly(ctx, [{ x: -2, y: -126 }, { x: 16, y: -118 }, { x: 13, y: -96 },
    { x: 0, y: -100 }], '#ffffff');
  poly(ctx, [{ x: -96, y: -52 }, { x: 96, y: -52 }, { x: 78, y: -34 },
    { x: -78, y: -34 }], '#e8edf2');
  poly(ctx, [{ x: -96, y: -52 }, { x: -58, y: -52 }, { x: -52, y: -34 },
    { x: -78, y: -34 }], '#d92b20');
  poly(ctx, [{ x: 96, y: -52 }, { x: 58, y: -52 }, { x: 52, y: -34 },
    { x: 78, y: -34 }], '#d92b20');
  // main wing (high, slight dihedral), red tips
  poly(ctx, [{ x: -268, y: -66 }, { x: 268, y: -66 }, { x: 238, y: -26 },
    { x: -238, y: -26 }], '#f2f5f8');
  poly(ctx, [{ x: -268, y: -66 }, { x: -196, y: -66 }, { x: -186, y: -26 },
    { x: -238, y: -26 }], '#d92b20');
  poly(ctx, [{ x: 268, y: -66 }, { x: 196, y: -66 }, { x: 186, y: -26 },
    { x: 238, y: -26 }], '#d92b20');
  poly(ctx, [{ x: -196, y: -66 }, { x: 196, y: -66 }, { x: 186, y: -52 },
    { x: -186, y: -52 }], '#ffd23e');
  // engine nacelles + prop blur discs
  for (const ex of [-128, 128]) {
    ellipse(ctx, ex, -44, 27, 21);
    ctx.fillStyle = '#39424e'; ellipse(ctx, ex, -44, 27, 21);
    ctx.fillStyle = '#d92b20'; ellipse(ctx, ex, -50, 27, 12);
    const spin = t * 46 + ex;
    ctx.save(); ctx.translate(ex, -46);
    ctx.fillStyle = 'rgba(30,34,42,0.20)'; ellipse(ctx, 0, 0, 17, 58);
    ctx.strokeStyle = 'rgba(30,34,42,0.55)'; ctx.lineWidth = 7;
    for (let i = 0; i < 3; i++) {
      const a = spin + i * Math.PI * 2 / 3;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 15, Math.sin(a) * 56); ctx.stroke();
    }
    ctx.fillStyle = '#ffd23e'; circle(ctx, 0, 0, 7);
    ctx.restore();
  }
  // fuselage: boat hull, white top, red belly band
  ctx.beginPath();
  ctx.moveTo(-46, -78);
  ctx.quadraticCurveTo(-52, -6, -34, 44);
  ctx.quadraticCurveTo(-16, 78, 0, 80);
  ctx.quadraticCurveTo(16, 78, 34, 44);
  ctx.quadraticCurveTo(52, -6, 46, -78);
  ctx.quadraticCurveTo(0, -96, -46, -78);
  ctx.closePath();
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = '#d92b20'; ctx.fillRect(-56, 18, 112, 70);
  ctx.fillStyle = '#ffd23e'; ctx.fillRect(-56, 8, 112, 11);
  ctx.fillStyle = 'rgba(20,40,70,0.16)'; ctx.fillRect(-56, -96, 30, 190);
  ctx.restore();
  ctx.strokeStyle = 'rgba(30,40,60,0.35)'; ctx.lineWidth = 2.5; ctx.stroke();
  // cockpit glass + windows
  ctx.fillStyle = '#173a5e';
  ctx.beginPath();
  ctx.moveTo(-30, -70); ctx.quadraticCurveTo(0, -88, 30, -70);
  ctx.quadraticCurveTo(26, -46, 0, -44); ctx.quadraticCurveTo(-26, -46, -30, -70);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(170,225,255,0.85)';
  ellipse(ctx, -13, -64, 10, 6); ellipse(ctx, 14, -64, 10, 6);
  ctx.fillStyle = '#173a5e';
  for (const wx of [-30, -15, 15, 30]) circle(ctx, wx, -22, 5.5);
  // tank doors + water gauge stripe on the belly
  ctx.fillStyle = '#8f1d15'; ctx.fillRect(-24, 46, 48, 9);
  if (p.tank > 1) {
    ctx.fillStyle = '#19b6d9';
    ctx.fillRect(-24, 58, 48 * p.tank / 100, 7);
  }
  // wing floats
  for (const fx2 of [-196, 196]) {
    ctx.strokeStyle = '#39424e'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(fx2, -34); ctx.lineTo(fx2, 6); ctx.stroke();
    ctx.fillStyle = '#d92b20'; ellipse(ctx, fx2, 14, 13, 22);
    ctx.fillStyle = '#ffffff'; ellipse(ctx, fx2, 4, 13, 9);
  }
  ctx.restore();
  if (p.scooping) { // rooster-tail spray either side of the hull
    ctx.fillStyle = 'rgba(225,248,255,0.75)';
    for (let i = 0; i < 22; i++) {
      const side = i % 2 ? 1 : -1, ph = (t * 3 + hash2(i, 8, 71)) % 1;
      ellipse(ctx, x + side * (60 + ph * 230) * scale,
        y + (66 - ph * 74 + hash2(i, 9, 71) * 26) * scale,
        (10 + ph * 30) * scale, (6 + ph * 15) * scale);
    }
  }
}

function panel(ctx, x, y, w, h, r = 14) {
  ctx.fillStyle = 'rgba(8,26,44,0.72)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
}
function gauge(ctx, x, y, w, label, frac, color, text) {
  ctx.fillStyle = '#ffffff'; ctx.font = '800 19px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.fillText(label, x, y);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath(); ctx.roundRect(x, y + 7, w, 17, 8); ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0.01) { ctx.beginPath();
    ctx.roundRect(x, y + 7, Math.max(14, w * clamp(frac, 0, 1)), 17, 8); ctx.fill(); }
  ctx.fillStyle = '#ffffff'; ctx.font = '800 17px system-ui, sans-serif';
  ctx.textAlign = 'right'; ctx.fillText(text, x + w, y);
}
function drawHud(ctx, W, H, g, ui) {
  const p = g.plane, s = H / 720;
  ctx.save(); ctx.scale(s, s);
  const w = W / s, h = 720;
  // compass tape
  panel(ctx, w / 2 - 215, 14, 430, 54);
  const hdgDeg = ((p.hdg * 180 / Math.PI) % 360 + 360) % 360;
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(hdgDeg / 15) * 15 + d) % 360 + 360) % 360;
    const off = angDiff(p.hdg, deg * Math.PI / 180) * 180 / Math.PI;
    const x = w / 2 + off * 3.4;
    if (x < w / 2 - 200 || x > w / 2 + 200) continue;
    const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S',
      225: 'SW', 270: 'W', 315: 'NW' }[deg] || (deg % 30 === 0 ? String(deg / 10) : '·');
    ctx.fillStyle = deg % 90 === 0 ? '#ffd23e' : '#cfe8ff';
    ctx.font = `800 ${deg % 90 === 0 ? 25 : 18}px system-ui, sans-serif`;
    ctx.fillText(label, x, 52);
  }
  ctx.fillStyle = '#ff5a3c';
  ctx.beginPath(); ctx.moveTo(w / 2 - 9, 16); ctx.lineTo(w / 2 + 9, 16);
  ctx.lineTo(w / 2, 30); ctx.closePath(); ctx.fill();
  // left: ALT / SPD / HDG big numerals
  panel(ctx, 16, 14, 238, 176);
  ctx.textAlign = 'left';
  const rows = [['ALT', Math.round(agl(p)) + ' m', '#7ee2ff'],
    ['SPD', Math.round(p.speed * 3.6) + ' km/h', p.stalled ? '#ff5a3c' : '#ffffff'],
    ['HDG', String(Math.round(hdgDeg)).padStart(3, '0') + '°', '#ffd23e']];
  rows.forEach(([label, val, col], i) => {
    ctx.fillStyle = '#9fd4ff'; ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillText(label, 34, 56 + i * 56);
    ctx.fillStyle = col; ctx.font = '900 40px system-ui, sans-serif';
    ctx.fillText(val, 104, 60 + i * 56);
  });
  // right: tank / fuel / hull / fires
  panel(ctx, w - 290, 14, 274, 216);
  gauge(ctx, w - 268, 48, 230, '💧 WATER', p.tank / 100, '#19b6d9',
    Math.round(p.tank) + '%');
  gauge(ctx, w - 268, 104, 230, '⛽ FUEL', p.fuel / 100,
    p.fuel < 18 ? '#ff5a3c' : '#ffb703', Math.round(p.fuel) + '%');
  gauge(ctx, w - 268, 160, 230, '🛡 HULL', p.hull / 100,
    p.hull < 32 ? '#ff5a3c' : '#51d88a', Math.round(p.hull) + '%');
  const burning = burningCells(g.world).length;
  ctx.textAlign = 'left'; ctx.fillStyle = burning ? '#ffb703' : '#51d88a';
  ctx.font = '900 27px system-ui, sans-serif';
  ctx.fillText(burning ? `🔥 FIRES LEFT ${burning}` : '✅ FIRES OUT!',
    w - 268, 218);
  // objective arrow + distance, above the plane
  if (ui.objective) {
    const o = ui.objective;
    const rel = angDiff(p.hdg, Math.atan2(o.x - p.x, o.y - p.y));
    const ax = w / 2 + Math.sin(rel) * 250, ay = 118 - Math.cos(rel) * 26;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(rel);
    ctx.fillStyle = o.color;
    ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(17, 14); ctx.lineTo(0, 5);
    ctx.lineTo(-17, 14); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0,30,60,0.8)'; ctx.shadowBlur = 6;
    ctx.fillText(`${o.label} ${Math.round(Math.hypot(o.x - p.x, o.y - p.y))} m`,
      ax, ay + 44);
    ctx.shadowBlur = 0;
  }
  // warnings + context prompt
  const warn = p.stalled ? '⚠ STALL — NOSE DOWN, ADD POWER'
    : p.fuel <= 0 ? '⚠ FUEL EMPTY — GLIDE TO THE LAKE'
    : p.hull < 32 ? '⚠ HULL CRITICAL'
    : g.world.mission.wind && ui.gustWarn ? '💨 GUST — WIND PUSHES FLAMES EAST' : '';
  if (warn && Math.floor(ui.time * 2.4) % 2 === 0) {
    ctx.fillStyle = '#ff5a3c'; ctx.textAlign = 'center';
    ctx.font = '900 33px system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 8;
    ctx.fillText(warn, w / 2, 168); ctx.shadowBlur = 0;
  }
  if (ui.prompt) {
    panel(ctx, w / 2 - 330, h - 86, 660, 58, 16);
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
    ctx.font = '900 27px system-ui, sans-serif';
    ctx.fillText(ui.prompt, w / 2, h - 48);
  }
  // timer + score, bottom corners
  panel(ctx, 16, h - 72, 210, 56);
  ctx.fillStyle = g.timeLeft < 60 ? '#ff5a3c' : '#ffffff';
  ctx.textAlign = 'left'; ctx.font = '900 30px system-ui, sans-serif';
  const mm = Math.floor(Math.max(0, g.timeLeft) / 60);
  const ss = String(Math.floor(Math.max(0, g.timeLeft) % 60)).padStart(2, '0');
  ctx.fillText(`⏱ ${mm}:${ss}`, 34, h - 34);
  panel(ctx, w - 246, h - 72, 230, 56);
  ctx.fillStyle = '#ffd23e'; ctx.textAlign = 'right';
  ctx.fillText(`SCORE ${g.score}`, w - 34, h - 34);
  ctx.restore();
}

const api={makeParticles,burst,draw,drawHud};
(window.FB=window.FB||{}).render=api;
})();
