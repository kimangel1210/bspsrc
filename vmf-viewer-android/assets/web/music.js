// Title music: a low, slow drone synthesized on the spot (no audio file to ship, nothing to license).
// Detuned low saws through a breathing low-pass, a rumble of filtered noise, a deep swell every 7 to 11 s
// and now and then a far-off struck metal, all through a long generated reverb.
export function titleMusic() {
  let ctx = null, out = null, timer = 0, playing = false, level = 0.6;
  const rnd = Math.random;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination);
    const t0 = ctx.currentTime;
    const rv = ctx.createConvolver(), ir = ctx.createBuffer(2, ctx.sampleRate * 5, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
    rv.buffer = ir; const wet = ctx.createGain(); wet.gain.value = 0.9; rv.connect(wet).connect(out);
    const lfo = (freq, depth, param) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = freq; g.gain.value = depth; o.connect(g).connect(param); o.start(t0); };
    // drone
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; f.Q.value = 4; lfo(0.05, 130, f.frequency);
    const dg = ctx.createGain(); dg.gain.value = 0.09; lfo(0.07, 0.03, dg.gain); f.connect(dg); dg.connect(out); dg.connect(rv);
    for (const fr of [36.7, 55, 73.4]) for (const det of [-6, 6]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.detune.value = det; o.connect(f); o.start(t0);
    }
    // rumble
    const nb = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = nb.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; }
    const n = ctx.createBufferSource(); n.buffer = nb; n.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 180; nf.Q.value = 6; lfo(0.09, 90, nf.frequency);
    const ng = ctx.createGain(); ng.gain.value = 0.05; lfo(0.11, 0.03, ng.gain);
    n.connect(nf).connect(ng); ng.connect(out); ng.connect(rv); n.start(t0);
    const swell = (at) => {
      const fr = 41 + rnd() * 10, o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(fr, at); o.frequency.exponentialRampToValueAtTime(fr * 0.7, at + 7);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.35, at + 3); g.gain.linearRampToValueAtTime(0, at + 8);
      o.connect(g); g.connect(out); g.connect(rv); o.start(at); o.stop(at + 8.5);
    };
    const metal = (at) => {
      const pan = ctx.createStereoPanner(); pan.pan.value = rnd() * 1.6 - 0.8;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.05, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + 6);
      g.connect(pan); pan.connect(rv); const dry = ctx.createGain(); dry.gain.value = 0.25; pan.connect(dry).connect(out);
      const base = 80 + rnd() * 30;
      [1, 2.76, 5.40, 8.93, 13.34].forEach((r, i) => {
        const o = ctx.createOscillator(), pg = ctx.createGain(); o.frequency.value = base * r; pg.gain.value = 1 / (i + 1.5);
        o.connect(pg).connect(g); o.start(at); o.stop(at + 6.5);
      });
    };
    // events are scheduled a little ahead; a hidden tab throttles timers, so the gap is measured, not assumed
    let next = t0 + 2, nextMetal = t0 + 11;
    timer = setInterval(() => {
      const now = ctx.currentTime;
      if (next < now) next = now + 0.5;
      if (next < now + 3) { swell(next); next += 7 + rnd() * 4; }
      if (nextMetal < now) nextMetal = now + 4 + rnd() * 20;
      if (nextMetal < now + 3) { metal(nextMetal); nextMetal += 18 + rnd() * 20; }
    }, 1000);
  }

  function ramp(to, sec) {
    const g = out.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + sec);
  }
  return {
    // call from a user gesture (or where autoplay is allowed); returns false while the browser still blocks sound
    start(fade = 3) {
      if (!ctx) build();
      playing = true;
      if (ctx.state !== 'running') ctx.resume();
      ramp(level, fade);
      return ctx.state === 'running';
    },
    stop(fade = 2) {
      playing = false;
      if (!ctx) return;
      ramp(0, fade);
      // let the reverb tail out, then stop the clock (no CPU while a map is open)
      setTimeout(() => { if (!playing && ctx.state === 'running') ctx.suspend(); }, fade * 1000 + 300);
    },
    setLevel(v) { level = v; if (ctx && playing) ramp(level, 0.3); },
    get playing() { return playing; },
    get running() { return !!ctx && ctx.state === 'running'; },
  };
}
