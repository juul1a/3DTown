// Procedural ambience: wind, birdsong by day, crickets at night, little UI sounds.
export function createAudio() {
  let ctx = null, master, windGain, birdGain, crickGain, muted = false, nextBird = 0;
  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    // wind: looped brown noise through a lowpass, slowly breathing
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0.22;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.12;
    lfo.connect(lfoG); lfoG.connect(windGain.gain);
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11; const lfo2G = ctx.createGain(); lfo2G.gain.value = 180; lfo2.connect(lfo2G); lfo2G.connect(lp.frequency);
    src.connect(lp); lp.connect(windGain); windGain.connect(master);
    src.start(); lfo.start(); lfo2.start();
    birdGain = ctx.createGain(); birdGain.gain.value = 0.0; birdGain.connect(master);
    // crickets: high tone gated by a fast pulse
    crickGain = ctx.createGain(); crickGain.gain.value = 0; crickGain.connect(master);
    const co = ctx.createOscillator(); co.frequency.value = 4300; co.type = 'sine';
    const gate = ctx.createGain(); gate.gain.value = 0;
    const pulse = ctx.createOscillator(); pulse.type = 'square'; pulse.frequency.value = 22;
    const pulseG = ctx.createGain(); pulseG.gain.value = 0.5;
    const chirp = ctx.createOscillator(); chirp.type = 'square'; chirp.frequency.value = 1.4;
    const chirpG = ctx.createGain(); chirpG.gain.value = 0.5;
    pulse.connect(pulseG); pulseG.connect(gate.gain); chirp.connect(chirpG); chirpG.connect(gate.gain);
    co.connect(gate); gate.connect(crickGain);
    co.start(); pulse.start(); chirp.start();
  }
  function bird() {
    const t = ctx.currentTime;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const notes = 2 + Math.floor(Math.random() * 4), base = 2400 + Math.random() * 1800;
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const st = t + i * (0.09 + Math.random() * 0.06);
      o.frequency.setValueAtTime(base * (0.9 + Math.random() * 0.3), st);
      o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.5), st + 0.07);
      g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(0.06, st + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, st + 0.09);
      o.connect(g);
      if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; g.connect(pan); } else g.connect(birdGain);
      o.start(st); o.stop(st + 0.12);
    }
    if (pan) pan.connect(birdGain);
  }
  function update(day) {
    if (!ctx || muted) return;
    birdGain.gain.value = 0.9 * day;
    crickGain.gain.value = 0.012 * (1 - day);
    if (ctx.currentTime > nextBird) { if (day > 0.3) bird(); nextBird = ctx.currentTime + 1.2 + Math.random() * 4; }
  }
  function sfx(kind) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const tone = (f1, f2, dur, type = 'sine', vol = 0.12, delay = 0) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
      o.frequency.setValueAtTime(f1, t + delay); o.frequency.exponentialRampToValueAtTime(f2, t + delay + dur);
      g.gain.setValueAtTime(0, t + delay); g.gain.linearRampToValueAtTime(vol, t + delay + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      o.connect(g); g.connect(master); o.start(t + delay); o.stop(t + delay + dur + 0.02);
    };
    if (kind === 'coin') { tone(1320, 1320, 0.08, 'triangle', 0.1); tone(1760, 1760, 0.18, 'triangle', 0.1, 0.07); }
    else if (kind === 'pop') { tone(520, 980, 0.12, 'sine', 0.14); }
    else if (kind === 'plant') { tone(300, 180, 0.12, 'triangle', 0.12); }
    else if (kind === 'start') { tone(440, 660, 0.15, 'sine', 0.09); }
    else if (kind === 'cluck') { tone(700, 420, 0.08, 'square', 0.04); tone(760, 480, 0.08, 'square', 0.04, 0.12); }
    else if (kind === 'level') { [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.25, 'triangle', 0.1, i * 0.1)); }
    else if (kind === 'open') { tone(660, 880, 0.06, 'sine', 0.06); }
    else if (kind === 'build') { tone(200, 140, 0.1, 'square', 0.06); tone(220, 160, 0.1, 'square', 0.06, 0.15); }
  }
  return {
    start, update, sfx,
    toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.9; return muted; },
    get muted() { return muted; },
  };
}
