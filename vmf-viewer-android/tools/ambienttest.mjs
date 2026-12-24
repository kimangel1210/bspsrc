// ambient.js on made-up entities and scripts. usage: node ambienttest.mjs
import assert from 'assert'; import { MapSounds, Soundscapes, parseSoundscapes, parseSounds, distGain, wavePath, readWav, ambientFiles, mixOf } from '../assets/web/ambient.js';
const near = (a, b, e = 1e-3) => assert(Math.abs(a - b) < e, `${a} != ${b}`);
const E = (cls, kv, origin = [0, 0, 0], name = '') => ({ cls, kv, origin, name, alive: true, body: -1, st: {}, outputs: [] });
const ES = (ents) => ({ ents, bodies: [], time: 0, byName: ents.reduce((m, e) => (e.name ? m.set(e.name, [...(m.get(e.name) || []), e]) : m), new Map()), whereIs: (e) => e.origin });
assert.equal(wavePath(')Ambient\\Wind//a.WAV'), 'sound/ambient/wind/a.wav');
// falloff: halves with every doubling and loses 4 dB more every 1200 units, full (almost) close by
near(distGain(0, 9999), 1); near(distGain(75, 1200), 0.1688 * 10 ** (-4 / 20), 0.002); near(distGain(85, 3218), 0.058, 0.002); assert(distGain(75, 10) > 0.97 && distGain(75, 10) <= 1); assert(distGain(75, 300) < distGain(75, 200));
{ // ambient_generic: started or silent, one-shots, fades, the map's volume against the script's
  const g = (fl, kv = {}, o) => E('ambient_generic', { message: 'x.wav', health: '5', pitch: '100', radius: '1250', spawnflags: String(fl), ...kv }, o);
  const a = g(0), b = g(16), c = g(48), d = g(0, { health: '0' }), f = g(16, { fadeinsecs: '1', fadeoutsecs: '2', health: '10' }), h = g(48, { message: 'Bell' }), M = new MapSounds([a, b, c, d, f, h]), es = ES([]);
  const on = (e) => M.live.has(M.of.get(e)), voice = (e, t) => { es.time = t; return [...M.list({ bell: { w: ['sound/b.wav'], v: [0.3, 0.3], pi: [90, 90], l: [80, 80] } }, es)].find((v) => v.key === M.of.get(e)); };
  assert(on(a) && !on(b) && !on(c) && !on(d)); near(voice(a, 0).vol, 0.5); assert.equal(voice(a, 0).level, 70);
  M.input(d, 'volume', '4', 1); near(voice(d, 1).vol, 0.4);
  M.input(c, 'playsound', '', 1); assert(on(c)); near(voice(c, 3).age, 2); M.input(c, 'playsound', '', 4); near(voice(c, 4).age, 0); M.input(c, 'stopsound', '', 5); assert(on(c)); // a one-shot is not stopped by StopSound
  M.input(f, 'playsound', '', 10); near(voice(f, 10).vol, 0); for (let t = 10; t < 10.6; t += 0.05) M.update(t); assert(voice(f, 10.6).vol > 0.3 && voice(f, 10.6).vol < 0.8); for (let t = 10.6; t < 12; t += 0.05) M.update(t); near(voice(f, 12).vol, 1);
  M.input(f, 'stopsound', '', 12); for (let t = 12; t < 13; t += 0.05) M.update(t); assert(voice(f, 13).vol < 0.7); for (let t = 13; t < 15; t += 0.05) M.update(t); assert(!on(f));
  M.input(h, 'playsound', '', 20); const v = voice(h, 20); near(v.vol, 0.3); assert.equal(v.pitch, 90); assert.equal(v.level, 80); assert.equal(v.wave, 'sound/b.wav');
  a.alive = false; M.update(20); assert(!on(a));
}
{ // zones: the nearest seen, kept until another; the same loop goes on across zones, others fade over 3 s
  const defs = parseSoundscapes(`"out" { "dsp" "1" "playlooping" { "volume" "0.6" "pitch" "100" "wave" ")wind.wav" } "playlooping" { "volume" "1" "wave" "far.wav" "position" "1" "attenuation" "0.8" } "playlooping" { "volume" "1" "wave" "none.wav" "position" "2" } }
   "in" { "playlooping" { "volume" "0.3" "pitch" "100" "wave" "wind.wav" } "playsoundscape" { "name" "hum" "volume" "0.5" } }
   "hum" { "playlooping" { "volume" "0.8" "wave" "hum.wav" [$WIN32]
    "wave" "box.wav" [$X360]
    } "playrandom" { "time" "1,2" "volume" "0.4,0.8" "pitch" "90,110" "position" "random" "soundlevel" "SNDLVL_80dB" "rndwave" { "wave" "b1.wav" "wave" "b2.wav" } } }`);
  const ents = [E('env_soundscape', { soundscape: 'Out', radius: '-1', position1: 'spot' }), E('env_soundscape', { soundscape: 'in', radius: '500' }, [1000, 0, 0]), E('info_target', {}, [50, 0, 0], 'spot')], Z = new Soundscapes(ES(ents), defs);
  let wall = true; const go = (x, s) => { for (let t = 0; t < s; t += 0.05) Z.update(0.05, [x, 0, 0], [0, -1, 0], [1, 0, 0], (a) => !(wall && a[0] === 1000), { c: [x, 0, 0], h: [1, 1, 1] }); }, get = (w) => [...Z.list()].find((l) => l.wave === 'sound/' + w);
  go(900, 4); near(get('wind.wav').vol, 0.6); assert.deepEqual(get('far.wav').pos, [50, 0, 0]); assert.equal(get('far.wav').level, 75); assert(!get('none.wav'));
  wall = false; const key = get('wind.wav').key; go(900, 0.6); assert(get('wind.wav').key === key); assert(get('wind.wav').vol < 0.6); assert(get('far.wav').vol > 0.7); go(900, 4); near(get('wind.wav').vol, 0.3); near(get('hum.wav').vol, 0.4); assert(!get('far.wav') && !get('box.wav')); assert(Z.shots.length >= 2); assert(Z.shots.every((s) => s.vol <= 0.4 && s.level === 80 && Math.abs(Math.hypot(s.pos[0] - 900, s.pos[1]) - 36) < 1));
  assert.deepEqual(ambientFiles(ents, defs, {}).sort(), ['b1', 'b2', 'far', 'hum', 'none', 'wind'].map((x) => `sound/${x}.wav`));
}
assert.deepEqual(parseSounds('"A.B" { "channel" "CHAN_STATIC" "volume" "VOL_NORM" "soundlevel" "SNDLVL_NORM" "rndwave" { "wave" "^c.wav" } }')['a.b'], { w: ['sound/c.wav'], v: [1, 1], pi: [100, 100], l: [75, 75] });
near(mixOf('sound/ambient/rain.wav', 0), 1); near(mixOf('sound/music/x.wav', 0), 1.125); near(mixOf('sound/items/cart_explode_trigger.wav', 150), 1.25); near(mixOf('sound/items/cart_explode_falling.wav', 110), 1); near(mixOf('sound/mvm/x.wav', 0), 1.389);
console.log('ambient rules ok');
