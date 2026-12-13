// Title music: a 64-second loop (title/music.m4a) baked from the drone synth that was picked. Its last seconds
// were crossfaded over its first ones, so it repeats without a seam. A file instead of live synthesis: no CPU
// while it plays, so it does not crackle when a phone gives the page less time.
const LOOP_SEC = 64;
export function titleMusic(url = 'title/music.m4a') {
  let ctx = null, out = null, src = null, buf = null, loading = null, playing = false, level = 0.6;

  async function load() {
    const data = await (await fetch(url)).arrayBuffer();
    buf = await new Promise((ok, fail) => ctx.decodeAudioData(data, ok, fail));
  }
  function play() {
    if (src || !buf) return;
    src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    // AAC decoders may keep the encoder's priming silence at the start: loop from the first sound, 64 s long
    const d = buf.getChannelData(0);
    let first = 0;
    while (first < d.length && Math.abs(d[first]) < 1e-4) first++;
    src.loopStart = first / buf.sampleRate;
    src.loopEnd = Math.min(buf.duration, src.loopStart + LOOP_SEC);
    src.connect(out);
    src.start(0, src.loopStart);
  }
  function ramp(to, sec) {
    const g = out.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + sec);
  }
  return {
    // call from a user gesture (or where autoplay is allowed); returns false while the browser still blocks sound
    start(fade = 3) {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination);
      }
      playing = true;
      if (ctx.state !== 'running') ctx.resume();
      if (!loading) loading = load().catch((err) => console.warn('title music', err));
      loading.then(() => { if (playing) { play(); ramp(level, fade); } });
      if (buf) ramp(level, fade);
      return ctx.state === 'running';
    },
    stop(fade = 2) {
      playing = false;
      if (!ctx) return;
      ramp(0, fade);
      // then stop the clock: nothing runs while a map is open or the page is away
      setTimeout(() => { if (!playing && ctx.state === 'running') ctx.suspend(); }, fade * 1000 + 300);
    },
    setLevel(v) { level = v; if (ctx && playing && buf) ramp(level, 0.3); },
    get playing() { return playing; },
    get running() { return !!ctx && ctx.state === 'running'; },
  };
}
