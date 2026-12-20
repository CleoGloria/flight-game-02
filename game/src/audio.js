(function(){
// audio.js — WebAudio synth: engine drone, scoop hiss, drop whoosh,
// steam, alarms and little jingles. No audio files, works offline.
function makeAudio() {
  let ctx = null, master = null, engine = null, engineGain = null, muted = false;
  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      engine = ctx.createOscillator(); engine.type = 'sawtooth';
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engine.connect(lp); lp.connect(engineGain); engineGain.connect(master);
      engine.start();
    } catch { return false; }
    return true;
  }
  function tone(freq, dur, type = 'sine', vol = 0.25, slide = 0, delay = 0) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), gn = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    gn.gain.setValueAtTime(vol, t0);
    gn.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(gn); gn.connect(master); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol, freq, delay = 0) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(vol, t0);
    gn.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(bp); bp.connect(gn); gn.connect(master); src.start(t0);
  }
  return {
    unlock: ensure,
    get muted() { return muted; },
    toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5;
      return muted; },
    engine(throttle, speed, flying) {
      if (!ctx || !engine) return;
      engine.frequency.value = 52 + throttle * 74 + speed * 0.35;
      engineGain.gain.value = flying ? 0.045 + throttle * 0.05 : 0;
    },
    scoop() { noise(0.7, 0.22, 900); },
    tankFull() { tone(880, 0.16, 'sine', 0.22); tone(1318, 0.22, 'sine', 0.2, 0, 0.12); },
    drop() { noise(0.9, 0.3, 520); tone(300, 0.7, 'sine', 0.12, -190); },
    splash(big) { noise(1.1, big ? 0.4 : 0.25, 380); tone(160, 0.5, 'sine', 0.18, -70); },
    steam() { noise(1.4, 0.2, 2400); },
    damage() { noise(0.25, 0.3, 240); tone(90, 0.3, 'square', 0.16, -40); },
    stall() { tone(660, 0.14, 'square', 0.1); },
    touchdown() { noise(0.35, 0.25, 300); tone(120, 0.3, 'sine', 0.2, -50); },
    crash() { noise(1.6, 0.5, 160); tone(70, 1.4, 'sawtooth', 0.25, -45); },
    ember() { tone(1180, 0.18, 'triangle', 0.16, 420); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.24, 0, i * 0.14)); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.4, 'triangle', 0.22, 0, i * 0.2)); },
    click() { tone(740, 0.07, 'sine', 0.14); },
  };
}

const api={makeAudio};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else (window.FB=window.FB||{}).audio=api;
})();
