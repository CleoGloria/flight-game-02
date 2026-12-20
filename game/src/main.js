(function(){
// main.js — screens, game loop, objectives, banners, shot staging.
const {clamp}=window.FB.rng;
const {LAKE,RUNWAY,MISSIONS,fireCentroid,burningCells,groundH}=window.FB.world;
const {newGame,step,autopilot,agl}=window.FB.sim;
const {draw,makeParticles,burst}=window.FB.render;
const {makeAudio}=window.FB.audio;
const {makeInput}=window.FB.input;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '2026', 10) || 2026;
const shot = params.get('shot');
const audio = makeAudio();
let W = 1280, H = 720;
function resize() {
  const dpr = shot ? 1 : Math.min(devicePixelRatio || 1, 1.5);
  W = innerWidth; H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize); resize();

let screen = 'title';            // title|play|pause|help|over
let missionIdx = 0;
let g = newGame(0, seed);
let demo = newGame(0, seed);
let parts = makeParticles();
let banner = '', bannerUntil = 0, time = 0, last = performance.now();
let cardRects = [], stallBeep = 0;
const best = m => +(localStorage.getItem('firebreak-best-' + m) || 0);

function startMission(i) {
  missionIdx = i;
  g = newGame(i, seed);
  parts = makeParticles();
  screen = 'play';
  banner = `MISSION ${i + 1} — ${MISSIONS[i].name}`;
  bannerUntil = time + 3.2;
  audio.unlock(); audio.click();
}
const input = makeInput(canvas, {
  key(code) {
    audio.unlock();
    if (screen === 'title') {
      if (code === 'Digit1') startMission(0);
      if (code === 'Digit2') startMission(1);
      if (code === 'Digit3') startMission(2);
      if (code === 'Enter' || code === 'Space') startMission(missionIdx);
      if (code === 'KeyH') { helpFrom = 'title'; screen = 'help'; }
    } else if (screen === 'play') {
      if (code === 'KeyP' || code === 'Escape') screen = 'pause';
      if (code === 'KeyH') { helpFrom = 'play'; screen = 'help'; }
      if (code === 'KeyM') banner = audio.toggleMute() ? '🔇 MUTED' : '🔊 SOUND ON',
        bannerUntil = time + 1.6;
    } else if (screen === 'pause') {
      if (code === 'KeyP' || code === 'Escape' || code === 'Enter') screen = 'play';
      if (code === 'KeyQ') { screen = 'title'; demo = newGame(0, seed); }
    } else if (screen === 'help') {
      screen = helpFrom;
    } else if (screen === 'over') {
      if (code === 'KeyR' || code === 'Enter') startMission(missionIdx);
      if (code === 'KeyQ' || code === 'Escape') { screen = 'title'; demo = newGame(0, seed); }
      if (code === 'Digit1') startMission(0);
      if (code === 'Digit2') startMission(1);
      if (code === 'Digit3') startMission(2);
    }
  },
  pointer() { audio.unlock(); },
});
let helpFrom = 'title';
canvas.addEventListener('click', e => {
  if (screen !== 'title') return;
  const r = canvas.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  cardRects.forEach((c, i) => {
    if (x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h) startMission(i);
  });
});

function nearestFire() {
  const p = g.plane; let best = null, bd = 1e18;
  for (const c of g.world.cells) if (c.state === 1) {
    const d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
function objective() {
  const p = g.plane;
  if (g.phase === 'land') return { x: 1250, y: RUNWAY.y, label: '🛬 LAND', color: '#51d88a' };
  if (p.tank < 25) return { x: LAKE.x, y: LAKE.y, label: '💧 SCOOP THE LAKE', color: '#19b6d9' };
  const fc = nearestFire();
  return fc ? { x: fc.x, y: fc.y, label: '🔥 DROP ON FIRE', color: '#ff8c1a' } : null;
}
function prompt() {
  const p = g.plane;
  if (g.phase === 'land') return '🛬 Fires out! Land on the runway — slow, flat, gentle';
  if (p.scooping) return p.tank > 92 ? '💧 TANK FULL — CLIMB!' : '💧 SCOOPING… hold her low and steady';
  if (p.tank < 25) return agl(p) < 60 ? '💧 Skim the lake surface to scoop'
    : '💧 Tank empty — dive to the lake and skim to scoop';
  const fc = nearestFire();
  if (fc && Math.hypot(fc.x - p.x, fc.y - p.y) < 620)
    return '🔥 Lead the flames… SPACE to drop the curtain';
  return '🔥 Tank loaded — line up on a fire front';
}
function handleEvents(events) {
  for (const e of events) {
    if (e.type === 'scoopStart') audio.scoop();
    if (e.type === 'tankFull') { audio.tankFull();
      banner = '💧 TANK FULL — SHE\'S HEAVY NOW'; bannerUntil = time + 2; }
    if (e.type === 'drop') audio.drop();
    if (e.type === 'splash') {
      audio.splash(e.out > 4); if (e.out > 0) audio.steam();
      burst(parts, 'splash', e.x, e.y, e.z + 6, 42, e.radius * 0.8, 26);
      burst(parts, 'steam', e.x, e.y, e.z + 14, e.out > 0 ? 30 : 8, e.radius * 0.6, 20);
      if (e.out >= 6) { banner = `💦 DIRECT HIT — ${e.out} FIRES OUT!`; bannerUntil = time + 2.2; }
      else if (e.hit === 0) { banner = '💦 MISSED — lead the fire, drop lower'; bannerUntil = time + 2; }
    }
    if (e.type === 'damage') audio.damage();
    if (e.type === 'touchdown') { audio.touchdown();
      banner = e.where === 'runway' ? '🛬 Touchdown! Ground crew: fuel + repairs'
        : e.where === 'lake' ? '🌊 Ditched on the lake' : '🌾 Down in a field — throttle up to go again';
      bannerUntil = time + 2.6; }
    if (e.type === 'firesOut') { banner = '✅ ALL FIRES OUT — BRING HER HOME'; bannerUntil = time + 3.4; }
    if (e.type === 'fire' && e.what === 'ember') {
      audio.ember(); banner = '🔥 EMBERS SPOTTED A NEW FIRE!'; bannerUntil = time + 2.4; }
    if (e.type === 'edge') { banner = '🧭 Edge of the valley — turn back'; bannerUntil = time + 1.6; }
    if (e.type === 'crash') { audio.crash();
      burst(parts, 'smoke', g.plane.x, g.plane.y, g.plane.z + 8, 46, 40, 24); }
    if (e.type === 'done') {
      audio.win();
      if (g.finalScore > best(missionIdx))
        localStorage.setItem('firebreak-best-' + missionIdx, g.finalScore);
    }
    if (e.type === 'lose') audio.lose();
  }
  if ((g.phase === 'done' || g.phase === 'lost' || g.phase === 'crashed')
      && screen === 'play') {
    screen = 'over';
    if (g.phase === 'done' && g.finalScore > best(missionIdx))
      localStorage.setItem('firebreak-best-' + missionIdx, g.finalScore);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (shot) dt = 0;
  time += shot ? 0.016 : dt;
  const ui = { time, dt: shot ? 0.016 : dt, hud: screen !== 'title', objective: null,
    prompt: '', gustWarn: Math.sin(time * 0.7) > 0.55 };
  if (screen === 'title') {
    if (!shot) { // live autopilot demo behind the title
      step(demo, dt, autopilot(demo));
      if (['done', 'lost', 'crashed'].includes(demo.phase)) demo = newGame(0, seed + (time | 0));
    }
    draw(ctx, W, H, demo, parts, { ...ui, hud: false });
    drawTitle();
  } else {
    if (screen === 'play' && !shot) {
      const inp = input.poll();
      if (inp.throttleDelta) inp.throttleSet = clamp(g.plane.throttle + inp.throttleDelta, 0, 1);
      handleEvents(step(g, dt, inp));
      if (g.plane.scooping && Math.random() < 0.7)
        burst(parts, 'spray', g.plane.x, g.plane.y, 4, 3, 26, 17);
      if (g.plane.hull < 45 && Math.random() < 0.35)
        burst(parts, 'smoke', g.plane.x, g.plane.y, g.plane.z, 1, 6, 6);
      if (g.plane.stalled && time - stallBeep > 0.55) { audio.stall(); stallBeep = time; }
      audio.engine(g.plane.throttle, g.plane.speed, true);
    } else audio.engine(0, 0, false);
    ui.objective = screen === 'play' ? objective() : null;
    ui.prompt = screen === 'play' ? prompt() : '';
    draw(ctx, W, H, g, parts, ui);
    if (banner && time < bannerUntil && screen === 'play') drawBanner(banner);
    if (screen === 'pause') drawOverlay('⏸ PAUSED',
      ['P / Esc — resume', 'Q — quit to title', '', 'W/S throttle · A/D bank · ↑/↓ pitch',
       'SPACE drop · drag steer · wheel throttle · M mute']);
    if (screen === 'help') drawHelp();
    if (screen === 'over') drawOver();
  }
  if (shot) window.__shotReady = true;
}
function drawBanner(text) {
  ctx.save();
  ctx.font = '900 35px system-ui, sans-serif'; ctx.textAlign = 'center';
  const w = ctx.measureText(text).width + 64;
  ctx.fillStyle = 'rgba(8,26,44,0.78)';
  ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, H * 0.315, w, 60, 18); ctx.fill();
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.fillText(text, W / 2, H * 0.315 + 42);
  ctx.restore();
}
function drawTitle() {
  const s = H / 720;
  ctx.save(); ctx.scale(s, s);
  const w = W / s;
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,35,70,0.75)'; ctx.shadowBlur = 10;
  ctx.fillStyle = '#ffffff'; ctx.font = '900 104px system-ui, sans-serif';
  ctx.fillText('🔥 FIREBREAK 💧', w / 2, 122);
  ctx.fillStyle = '#ffd23e'; ctx.font = '900 46px system-ui, sans-serif';
  ctx.fillText('SCOOP. DROP. SAVE THE PINES.', w / 2, 182);
  ctx.fillStyle = '#ffffff'; ctx.font = '700 25px system-ui, sans-serif';
  ctx.fillText('Skim the lake to fill the tank. Lay the curtain on the flames. Land her home.', w / 2, 224);
  ctx.shadowBlur = 0;
  cardRects = [];
  MISSIONS.forEach((m, i) => {
    const cw = 360, ch = 168, x = w / 2 + (i - 1) * (cw + 26) - cw / 2, y = 470;
    cardRects.push({ x: x * s, y: y * s, w: cw * s, h: ch * s });
    ctx.fillStyle = 'rgba(8,26,44,0.82)';
    ctx.beginPath(); ctx.roundRect(x, y, cw, ch, 20); ctx.fill();
    ctx.strokeStyle = ['#51d88a', '#ffb703', '#ff8c1a'][i]; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#9fd4ff'; ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillText(`MISSION ${i + 1} · PRESS ${i + 1}`, x + cw / 2, y + 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${m.name.length > 13 ? 28 : 34}px system-ui, sans-serif`;
    ctx.fillText(m.name, x + cw / 2, y + 84);
    ctx.fillStyle = '#d7ecff'; ctx.font = '600 20px system-ui, sans-serif';
    wrapText(m.sub, x + cw / 2, y + 116, cw - 36, 25);
    if (best(i)) { ctx.fillStyle = '#ffd23e'; ctx.font = '800 20px system-ui, sans-serif';
      ctx.fillText('★ BEST ' + best(i), x + cw / 2, y + ch - 16); }
  });
  ctx.fillStyle = 'rgba(8,26,44,0.75)';
  ctx.beginPath(); ctx.roundRect(w / 2 - 470, 662, 940, 44, 14); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('W/S throttle · A/D bank · ↑/↓ pitch · SPACE drop · drag steer · wheel throttle · H help', w / 2, 691);
  ctx.restore();
}
function wrapText(text, x, y, maxW, lh) {
  const words = text.split(' '); let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW) { ctx.fillText(line, x, yy); line = ''; yy += lh; }
    line += word + ' ';
  }
  ctx.fillText(line, x, yy);
}
function drawOverlay(title, lines) {
  ctx.fillStyle = 'rgba(6,20,38,0.62)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillText(title, W / 2, H * 0.3);
  ctx.font = '700 27px system-ui, sans-serif';
  lines.forEach((l, i) => ctx.fillText(l, W / 2, H * 0.3 + 64 + i * 42));
}
function drawHelp() {
  drawOverlay('✈ HOW TO FLY THE BOMBER', [
    '💧 SCOOP — skim the lake low (under 19 m) at 140–320 km/h; tank fills, plane gets heavy',
    '🔥 DROP — SPACE releases the curtain; water keeps your speed, so lead the flames',
    '🌀 Smoke thermals lift you but buffet the hull; trees and hard water hurt',
    '⚠ Too slow = stall (full tank stalls faster). Banking turns, and costs lift',
    '⛽ Fuel burns always — land on the runway mid-mission for fuel + repairs',
    '🛬 All fires out? Land slow and flat on the runway (or ditch on the lake)',
    'W/S throttle · A/D bank · ↑/↓ pitch · drag steer · wheel throttle · M mute',
    'Press H to go back',
  ]);
}
function drawOver() {
  const won = g.phase === 'done';
  ctx.fillStyle = 'rgba(6,20,38,0.55)'; ctx.fillRect(0, 0, W, H);
  const s = H / 720;
  ctx.save(); ctx.scale(s, s);
  const w = W / s;
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,35,70,0.8)'; ctx.shadowBlur = 10;
  ctx.fillStyle = won ? '#51d88a' : '#ff5a3c';
  ctx.font = '900 72px system-ui, sans-serif';
  ctx.fillText(won ? '🏡 VILLAGE SAVED!' : g.phase === 'crashed' ? '💥 DOWN IN THE VALLEY' : '🔥 THE FIRE WINS', w / 2, 150);
  ctx.shadowBlur = 0;
  if (won) {
    ctx.fillStyle = '#ffd23e'; ctx.font = '900 130px system-ui, sans-serif';
    ctx.fillText(g.landGrade, w / 2, 300);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText(`SCORE ${g.finalScore} · BEST ${best(missionIdx)}`, w / 2, 352);
  } else {
    ctx.fillStyle = '#ffffff'; ctx.font = '700 30px system-ui, sans-serif';
    ctx.fillText(g.loseReason, w / 2, 226);
  }
  ctx.font = '700 26px system-ui, sans-serif'; ctx.fillStyle = '#d7ecff';
  const mins = Math.floor(g.t / 60), secs = String(Math.floor(g.t % 60)).padStart(2, '0');
  ctx.fillText(`💧 ${g.dropsMade} drops · 🔥 ${g.world.doused} fires doused · 🌲 ${g.world.burnt} burnt · ⏱ ${mins}:${secs}`, w / 2, 420);
  ctx.fillText(`🛡 Hull ${Math.round(g.plane.hull)}% · ⛽ Fuel ${Math.round(g.plane.fuel)}% · Mission ${missionIdx + 1} ${MISSIONS[missionIdx].name}`, w / 2, 462);
  ctx.fillStyle = 'rgba(8,26,44,0.85)';
  ctx.beginPath(); ctx.roundRect(w / 2 - 430, 540, 860, 62, 18); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '900 29px system-ui, sans-serif';
  ctx.fillText('R — fly again · 1/2/3 — other mission · Q — title', w / 2, 581);
  ctx.restore();
}

// --- screenshot staging (?shot=cover|title|scoop|results) ------------------
function stageShot() {
  if (shot === 'title') { screen = 'title';
    demo.plane.x = -700; demo.plane.y = -260; demo.plane.z = 210;
    demo.plane.hdg = 0.85; demo.plane.tank = 70; return; }
  screen = 'play';
  if (shot === 'cover') {
    g = newGame(0, seed);
    // stage a fire front on the lake's east shore, curtain mid-fall onto it
    for (const c of g.world.cells) {
      if (Math.hypot(c.x + 330, c.y + 130) < 210) { c.state = 1; c.heat = 1.05; }
    }
    Object.assign(g.plane, { x: -455, y: -560, z: 136, hdg: 0.18, speed: 76,
      bank: -0.16, tank: 34, throttle: 0.8 });
    g.drops.push({ x: -402, y: -372, z: 46, vx: 14, vy: 74, vz: -26, amount: 92 });
    g.score = 1450;
    banner = '🔥 FIREBREAK — SCOOP. DROP. SAVE THE PINES.';
    bannerUntil = 1e9;
  } else if (shot === 'scoop') {
    g = newGame(0, seed);
    Object.assign(g.plane, { x: LAKE.x - 120, y: LAKE.y, z: 11, hdg: Math.PI / 2,
      speed: 57, bank: 0.05, tank: 58, throttle: 0.55, scooping: true });
    g.score = 620;
  } else if (shot === 'results') {
    g = newGame(0, seed);
    for (const c of g.world.cells) if (c.state === 1) { c.state = 3; c.heat = 0; }
    g.world.doused = 41; g.dropsMade = 4; g.t = 214; g.phase = 'done';
    g.landGrade = 'A'; g.finalScore = 8645; g.score = 5200;
    Object.assign(g.plane, { x: 760, y: RUNWAY.y, z: 86, hdg: Math.PI / 2,
      speed: 49, tank: 0, fuel: 71, hull: 92, onGround: false });
    g.timeLeft = 386;
    localStorage.setItem('firebreak-best-0', 8645);
    screen = 'over';
  }
}
window.FIREBREAK = { get screen() { return screen; }, get game() { return g; },
  startMission };
if (shot) stageShot();
if (params.get('selftest')) runSelfTest();
requestAnimationFrame(frame);

function runSelfTest() {
  const out = [];
  const check = (name, cond) => out.push((cond ? 'PASS ' : 'FAIL ') + name);
  try {
    const t = newGame(0, 7);
    for (let i = 0; i < 600; i++) step(t, 0.1, autopilot(t));
    check('autopilot flies + scoops', t.scoops > 0);
    check('autopilot drops', t.dropsMade > 0);
    const t2 = newGame(0, 7);
    Object.assign(t2.plane, { x: LAKE.x, y: LAKE.y, z: 11, hdg: Math.PI / 2, speed: 57 });
    for (let i = 0; i < 40; i++) step(t2, 0.1, { throttleSet: 0.5 });
    check('scoop fills tank', t2.plane.tank > 90);
    step(t2, 0.1, { drop: true, throttleSet: 0.7 });
    check('drop releases tank', t2.plane.tank === 0 && t2.drops.length === 1);
    check('missions defined', MISSIONS.length === 3);
    check('hud numbers sane', agl(t.plane) > -50 && groundH(0, 0) > -10);
  } catch (err) { out.push('FAIL exception ' + err.message); }
  const el = document.createElement('div');
  el.id = 'selftest';
  el.textContent = out.join(' | ');
  document.body.appendChild(el);
  document.title = 'SELFTEST ' + out.filter(s => s.startsWith('PASS')).length + '/' + out.length;
}

})();
