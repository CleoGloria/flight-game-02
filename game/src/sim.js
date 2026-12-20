(function(){
// sim.js — flight model + mission rules. Pure logic: the browser game and
// the Node test-suite drive exactly the same step() function.
const {clamp,angDiff}=typeof require!=='undefined'?require('./rng.js'):window.FB.rng;
const {LAKE,RUNWAY,VILLAGE,groundH,terrainH,overLake,onRunway,isForest,makeWorld,stepFire,splash,fireCentroid,burningCells}=typeof require!=='undefined'?require('./world.js'):window.FB.world;

function newGame(missionIdx, seed) {
  const world = makeWorld(missionIdx, seed);
  return {
    world, missionIdx, seed, t: 0, phase: 'fly', // fly|land|done|lost|crashed
    timeLeft: world.mission.time,
    plane: { x: -1650, y: 420, z: 330, hdg: 2.0, speed: 62, vs: 0,
      bank: 0, throttle: 0.72, tank: 0, fuel: world.mission.fuel, hull: 100,
      onGround: false, scooping: false, stalled: false, thermal: 0 },
    drops: [], events: [], score: 0, dropsMade: 0, scoops: 0,
    landGrade: null, loseReason: '', botMode: 'lake', shake: 0,
  };
}
const stallSpeed = p => 34 + p.tank * 0.09;      // water is heavy
const agl = p => p.z - groundH(p.x, p.y);

function gradeFor(g) {
  const s = g.score + g.plane.hull * 4 + g.plane.fuel * 6
    + Math.max(0, g.timeLeft) * 1.2 - g.world.burnt * 45;
  g.finalScore = Math.round(s);
  const par = [9200, 12900, 12900][g.missionIdx];
  const r = s / par;
  return r > 1.02 ? 'S' : r > 0.86 ? 'A' : r > 0.7 ? 'B' : r > 0.52 ? 'C' : 'D';
}

function step(g, dt, input) {
  const p = g.plane, w = g.world, m = w.mission;
  g.events.length = 0;
  if (g.phase === 'done' || g.phase === 'lost' || g.phase === 'crashed') return g.events;
  g.t += dt; g.timeLeft -= dt;

  // --- controls -----------------------------------------------------------
  if (input.throttleSet != null) p.throttle = clamp(input.throttleSet, 0, 1);
  p.throttle = clamp(p.throttle + (input.throttleIn || 0) * dt * 0.55, 0, 1);
  const power = p.fuel > 0 ? p.throttle : 0;
  p.fuel = Math.max(0, p.fuel - dt * (0.055 + power * 0.115));
  const bankTarget = clamp(input.bankIn || 0, -1, 1) * 0.92;
  p.bank += clamp(bankTarget - p.bank, -dt * 2.6, dt * 2.6);

  // --- speed, stall, weight ------------------------------------------------
  const heavy = p.tank / 100;
  let targetSpeed = (p.onGround && power < 0.25) ? 0 : 28 + power * 84 - heavy * 9;
  if (p.scooping) targetSpeed = Math.min(targetSpeed, 58);   // scoop drag
  p.speed += clamp(targetSpeed - p.speed, -dt * 11, dt * 7.5);
  p.speed -= (input.pitchIn || 0) * dt * 5.5;                // climb bleeds speed
  p.speed = clamp(p.speed, p.onGround ? 0 : 12, 112);
  p.stalled = p.speed < stallSpeed(p) && !p.onGround;

  // --- turn: bank is the rudder, and it costs lift -------------------------
  const turnRate = p.onGround ? 0
    : clamp(Math.tan(p.bank) * 23 / Math.max(p.speed, 26), -0.78, 0.78)
      * (p.stalled ? 0.45 : 1) * (1 - heavy * 0.22);
  p.hdg = (p.hdg + turnRate * dt) % (Math.PI * 2);

  // --- vertical: pitch, lift loss in bank, stall sink, thermals -----------
  const lift = Math.cos(p.bank) ** 1.6 * (1 - heavy * 0.3);
  let vsTarget = (input.pitchIn || 0) * (9 + p.speed * 0.24) * lift
    + (power - 0.45) * 7 * lift;
  if (p.stalled) vsTarget = -13 - (stallSpeed(p) - p.speed) * 0.5;
  p.thermal = 0;
  if (!p.onGround) {
    for (const c of w.cells) {
      if (c.state !== 1) continue;
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < 230 && p.z - terrainH(c.x, c.y) < 460) {
        p.thermal = Math.max(p.thermal, c.heat * (1 - d / 230));
      }
    }
    if (p.thermal > 0.05) {
      vsTarget += p.thermal * 11;                            // free lift…
      g.shake = Math.max(g.shake, p.thermal * 0.7);         // …paid in buffet
      if (agl(p) < 85) hurt(g, dt * p.thermal * 1.3, 'heat');
    }
  }
  p.vs += clamp(vsTarget - p.vs, -dt * 26, dt * 26);

  // --- move (plus wind drift + gusts) --------------------------------------
  const gust = m.gust ? Math.sin(g.t * 0.7) * 3.2 * m.gust : 0;
  const vx = Math.sin(p.hdg) * p.speed + m.wind * 5 + gust;
  const vy = Math.cos(p.hdg) * p.speed + gust * 0.4;
  if (!p.onGround) { p.x += vx * dt; p.y += vy * dt; p.z += p.vs * dt; }
  else { p.x += Math.sin(p.hdg) * p.speed * dt; p.y += Math.cos(p.hdg) * p.speed * dt;
    p.z = groundH(p.x, p.y) + 3; p.vs = 0; }
  const rr = Math.hypot(p.x, p.y);
  if (rr > 2450) { p.x *= 2450 / rr; p.y *= 2450 / rr; g.events.push({ type: 'edge' }); }
  p.z = Math.min(p.z, 980);

  // --- scoop: low over the lake, inside the speed window -------------------
  const wasScooping = p.scooping;
  p.scooping = !p.onGround && overLake(p.x, p.y) && p.z > 3.5 && p.z < 19
    && p.speed > 38 && p.speed < 90 && p.tank < 100;
  if (p.scooping) {
    if (!wasScooping) { g.scoops++; g.events.push({ type: 'scoopStart' }); }
    p.tank = Math.min(100, p.tank + dt * 44);
    g.shake = Math.max(g.shake, 0.35);
    if (p.tank >= 100 && wasScooping) g.events.push({ type: 'tankFull' });
  }

  // --- drop the tank: water keeps your speed, then falls -------------------
  if (input.drop && p.tank > 4 && !p.onGround) {
    g.drops.push({ x: p.x, y: p.y, z: p.z - 4, vx, vy, vz: p.vs - 2, amount: p.tank });
    g.dropsMade++; g.events.push({ type: 'drop', amount: p.tank });
    p.tank = 0;
  }
  for (let i = g.drops.length - 1; i >= 0; i--) {
    const d = g.drops[i];
    d.vz -= 23 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
    if (d.z <= groundH(d.x, d.y) + 2) {
      const radius = 95 + d.amount * 1.35;
      const res = splash(w, d.x, d.y, radius, 0.7 + (d.amount / 100) * 1.7);
      g.score += res.out * 120 + res.hit * 18;
      g.events.push({ type: 'splash', x: d.x, y: d.y, z: groundH(d.x, d.y),
        radius, hit: res.hit, out: res.out });
      g.drops.splice(i, 1);
    }
  }

  // --- ground contact: landing, ditching, scraping, crashing --------------
  const gnd = groundH(p.x, p.y), height = p.z - gnd;
  if (!p.onGround && height <= 3.2) {
    const aligned = Math.abs(angDiff(p.hdg, RUNWAY.hdg)) < 0.42
      || Math.abs(angDiff(p.hdg, RUNWAY.hdg + Math.PI)) < 0.42;
    const gentle = p.vs > -6.5 && Math.abs(p.bank) < 0.4;
    if (onRunway(p.x, p.y) && aligned && gentle && p.speed < 66) touchDown(g, 'runway');
    else if (overLake(p.x, p.y) && p.vs > -5 && p.speed < 60 && p.tank < 60) touchDown(g, 'lake');
    else if (p.vs > -4 && p.speed < 48 && !isForest(p.x, p.y) && terrainH(p.x, p.y) < 120)
      touchDown(g, 'field');
    else crash(g, overLake(p.x, p.y) ? 'You pancaked into the lake.'
      : isForest(p.x, p.y) ? 'You went down in the pines.' : 'You hit the valley floor.');
  } else if (!p.onGround && height < 17 && isForest(p.x, p.y) && !overLake(p.x, p.y)) {
    hurt(g, dt * 6, 'trees'); p.speed = Math.max(24, p.speed - dt * 9);
    g.shake = Math.max(g.shake, 0.8);
  }
  if (p.onGround) {
    p.bank *= 1 - dt * 4;
    if (onRunway(p.x, p.y)) { p.fuel = Math.min(100, p.fuel + dt * 7);
      p.hull = Math.min(100, p.hull + dt * 4); }             // ground crew!
    if (power > 0.62 && p.speed > stallSpeed(p) + 5 && (input.pitchIn || 0) > 0.15) {
      p.onGround = false; p.vs = 4; g.events.push({ type: 'takeoff' });
    } else if (power < 0.25) p.speed = Math.max(0, p.speed - dt * 13);
    if (g.phase === 'land' && p.speed < 9 && onRunway(p.x, p.y)) finishLanding(g);
    if (g.phase === 'land' && p.speed < 9 && overLake(p.x, p.y)) finishLanding(g);
  }

  // --- fire, win/lose --------------------------------------------------------
  for (const e of stepFire(w, dt)) g.events.push({ type: 'fire', what: e });
  const burning = burningCells(w).length;
  if (w.villageHit && g.phase === 'fly') lose(g, 'The fire reached the village.');
  else if (g.timeLeft <= 0) lose(g, 'Out of daylight — the fronts burn on.');
  else if (burning === 0 && g.phase === 'fly') {
    g.phase = 'land'; g.score += 600;
    g.events.push({ type: 'firesOut' });
    if (p.onGround) finishLanding(g);
  }
  g.shake = Math.max(0, g.shake - dt * 1.6);
  return g.events;
}
function hurt(g, amount, why) {
  const p = g.plane;
  p.hull = Math.max(0, p.hull - amount);
  if (amount > 0.4) g.events.push({ type: 'damage', why, hull: p.hull });
  if (p.hull <= 0 && g.phase !== 'crashed') crash(g, 'The airframe gave up (' + why + ').');
}
function crash(g, reason) {
  g.phase = 'crashed'; g.loseReason = reason; g.plane.hull = 0;
  g.events.push({ type: 'crash', reason });
}
function lose(g, reason) {
  if (g.phase === 'done' || g.phase === 'crashed') return;
  g.phase = 'lost'; g.loseReason = reason;
  g.events.push({ type: 'lose', reason });
}
function touchDown(g, where) {
  const p = g.plane;
  p.onGround = true; p.z = groundH(p.x, p.y) + 3;
  const firm = p.vs < -4.2;
  if (firm) hurt(g, 9, 'hard landing');
  g.touchWhere = where; g.touchFirm = firm;
  g.events.push({ type: 'touchdown', where, firm });
}
function finishLanding(g) {
  if (g.phase === 'done') return;
  g.phase = 'done';
  g.landGrade = gradeFor(g);
  if (g.touchWhere === 'lake') g.landGrade = 'C' < g.landGrade ? g.landGrade : 'C';
  if (g.touchWhere === 'field') g.landGrade = 'D';
  g.events.push({ type: 'done', grade: g.landGrade });
}

// --- autopilot: title-screen demo + the test-suite's proof pilot ----------
function autopilot(g) {
  const p = g.plane, w = g.world;
  const input = { bankIn: 0, pitchIn: 0, throttleIn: 0, drop: false };
  // aim at the nearest front, not the average of every front on the map
  let fc = null;
  const burning = burningCells(w);
  if (burning.length) {
    let near = burning[0], nd = 1e18;
    for (const c of burning) { const d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
      if (d < nd) { nd = d; near = c; } }
    if (!g.botTarget || !burning.some(c => Math.hypot(c.x - g.botTarget.x, c.y - g.botTarget.y) < 340))
      g.botTarget = { x: near.x, y: near.y };
    let x = 0, y = 0, heat = 0;
    for (const c of burning) if (Math.hypot(c.x - g.botTarget.x, c.y - g.botTarget.y) < 340) {
      x += c.x * c.heat; y += c.y * c.heat; heat += c.heat; }
    fc = { x: x / heat, y: y / heat, count: burning.length, heat };
  }
  if (g.phase === 'land' || !fc) g.botMode = 'land';
  else if (p.tank >= 78) g.botMode = 'fire'; // partial tank still fights
  else if (p.tank <= 4 && g.botMode !== 'land') g.botMode = 'lake';
  let tx, ty, alt, spd;
  if (g.botMode === 'lake') {
    const dLake = Math.hypot(p.x - LAKE.x, p.y - LAKE.y);
    if (overLake(p.x, p.y)) { tx = LAKE.x + 950; ty = LAKE.y; alt = 11; }
    else { tx = LAKE.x - 420; ty = LAKE.y; alt = clamp((dLake - 480) * 0.24, 11, 210); }
    spd = alt < 45 ? 58 : 90;
  } else if (g.botMode === 'fire') {
    tx = fc.x; ty = fc.y; alt = groundH(fc.x, fc.y) + 100; spd = 84;
    const fall = Math.sqrt(Math.max(0, 2 * (p.z - groundH(fc.x, fc.y))) / 23);
    const distF = Math.hypot(fc.x - p.x, fc.y - p.y);
    const errF = Math.abs(angDiff(p.hdg, Math.atan2(fc.x - p.x, fc.y - p.y)));
    if (p.tank > 40 && errF < 0.42 && distF < p.speed * fall + 55 && distF > 55)
      input.drop = true;
  } else { // land: gate west of the strip, then a latched long final
    if (p.onGround) {
      if (onRunway(p.x, p.y) || overLake(p.x, p.y)) { input.throttleSet = 0; return input; }
      input.throttleSet = 1; input.pitchIn = 1; return input; // wrong field: go again
    }
    const eastbound = Math.abs(angDiff(p.hdg, Math.PI / 2)) < 0.6;
    if (!g.botFinal && ((eastbound && Math.abs(p.y - RUNWAY.y) < 230
        && p.x < RUNWAY.x0 && p.x > -950)
        || Math.hypot(p.x + 900, p.y - RUNWAY.y) < 430))
      g.botFinal = true;
    if (g.botFinal && p.x > 1720) g.botFinal = false; // went around
    if (g.botFinal) {
      tx = Math.max(p.x + 430, 1150); ty = RUNWAY.y;   // pure pursuit of centreline
      alt = 19 + Math.max(0, 1180 - p.x) * 0.075; spd = 48;
    } else { tx = -900; ty = RUNWAY.y; alt = 205; spd = 68; }
  }
  const want = Math.atan2(tx - p.x, ty - p.y);
  input.bankIn = clamp(angDiff(p.hdg, want) * 1.5, -1, 1);
  const altErr = alt - p.z;
  input.pitchIn = clamp(altErr / 55, -1, 1);
  if (p.speed < stallSpeed(p) + 7 && !p.onGround) input.pitchIn = Math.min(input.pitchIn, -0.25);
  input.throttleSet = clamp((spd - 19) / 84 + clamp((spd - p.speed) / 45, -0.3, 0.35) + clamp(altErr, 0, 200) / 700, 0.08, 1);
  if (g.botMode === 'lake' && alt < 40) input.throttleSet = clamp(input.throttleSet, 0.3, 0.62);
  return input;
}


const api={newGame,stallSpeed,agl,step,autopilot,LAKE,RUNWAY,VILLAGE};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else (window.FB=window.FB||{}).sim=api;
})();
