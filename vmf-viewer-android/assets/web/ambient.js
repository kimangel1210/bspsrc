// Ambient sounds (환경음) of TF2 maps, by the rules of the public SDK (c_soundscape.cpp, server/soundscape.cpp, sound.cpp), written
// anew: zone ambience (구역 배경음: env_soundscape and its scripts) and map sounds (맵 소리: ambient_generic). No DOM here except
// AmbientMixer, which plays what the other two say is sounding.
import { parseKeyValues } from './vmf.js';

const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; }; // as C's atoi
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** a wave as a script or a map names it -> its path under the game folder */
export const wavePath = (w) => 'sound/' + String(w).toLowerCase().replace(/\\/g, '/').replace(/^[^a-z0-9_/.]+/, '').replace(/\/{2,}/g, '/').replace(/^\//, '');
const isWave = (s) => /\.(wav|mp3)/i.test(s);

// ---------------------------------------------------------------- scripts
const NAMED = { sndlvl_none: 0, sndlvl_idle: 60, sndlvl_static: 66, sndlvl_norm: 75, sndlvl_talking: 80, sndlvl_gunfire: 140, vol_norm: 1, pitch_norm: 100, pitch_low: 95, pitch_high: 120, attn_none: 0, attn_norm: 0.8, attn_idle: 2, attn_static: 1.25, attn_ricochet: 1.5, attn_gunfire: 0.27 };
const value = (s) => { const k = String(s).trim().toLowerCase(); return k in NAMED ? NAMED[k] : /^sndlvl_\d+/.test(k) ? int(k.slice(7)) : num(k, 0); };
/** "0.2,0.5" -> [0.2, 0.5]; one number -> the same twice */
const interval = (s) => { const [a, b] = String(s).split(','); const x = value(a); return [x, b === undefined ? x : value(b)]; };
const rnd = ([a, b]) => a + Math.random() * (b - a);
const attnLevel = (a) => (a ? Math.trunc(50 + 20 / a) : 0);
const levels = (n) => { const l = n.kv.soundlevel; if (l !== undefined) return interval(l); const a = n.kv.attenuation; return a === undefined ? null : interval(a).map(attnLevel); };
const wavesOf = (n) => n.pairs.filter(([k]) => k.toLowerCase() === 'wave').map(([, v]) => wavePath(v)).concat(...n.children.filter((c) => c.name === 'rndwave').map(wavesOf));
// lines for the console versions only go, the marks on the others too
const clean = (t) => t.split('\n').filter((l) => !/\[\$(X360|PS3|GAMECONSOLE)\]/i.test(l)).join('\n').replace(/\[!?\$\w+\]/g, '');

/** soundscape script text -> { name: [command] }: l looping, r random, s another soundscape inside this one, f how long it takes to come in
 *  (CS:GO's fadetime). o: a place on the map (CS:GO's origin) */
export function parseSoundscapes(text) {
  const out = {};
  for (const n of parseKeyValues(clean(text)).children) {
    out[n.name] = n.children.map((c) => {
      const pos = c.kv.position === undefined ? undefined : /^random$/i.test(c.kv.position) ? 'random' : int(c.kv.position), v = c.kv.volume, o = { t: c.name === 'playlooping' ? 'l' : c.name === 'playrandom' ? 'r' : c.name === 'playsoundscape' ? 's' : '' };
      if (!o.t) return null;
      if (v !== undefined) o.v = interval(v);
      if (pos !== undefined) o.p = pos;
      if (o.t === 's') {
        o.n = (c.kv.name || '').toLowerCase();
        if (c.kv.positionoverride !== undefined) o.po = int(c.kv.positionoverride);
        if (c.kv.ambientpositionoverride !== undefined) o.apo = int(c.kv.ambientpositionoverride);
        return o;
      }
      o.w = wavesOf(c); if (c.kv.pitch !== undefined) o.pi = interval(c.kv.pitch);
      const l = levels(c); if (l) o.l = l;
      if (c.kv.origin !== undefined) { const at = String(c.kv.origin).split(/[\s,;]+/).filter(Boolean).map(Number); if (at.length > 2 && at.every(Number.isFinite)) o.o = at.slice(0, 3); }
      if (o.t === 'r') o.ti = interval(c.kv.time || '0');
      return o;
    }).filter(Boolean);
    if (n.kv.fadetime !== undefined) out[n.name].push({ t: 'f', v: num(n.kv.fadetime, FADE) });
  }
  return out;
}
/** game_sounds script text -> { name: { w: waves, v, pi, l } } */
export function parseSounds(text) {
  const out = {};
  for (const n of parseKeyValues(clean(text)).children) {
    const w = wavesOf(n); if (!w.length || out[n.name]) continue;
    out[n.name] = { w, v: interval(n.kv.volume ?? '1'), pi: interval(n.kv.pitch ?? '100'), l: levels(n) || [75, 75] };
  }
  return out;
}
/** what a map brings itself: its scripts, and the sound files they and its entities name. pak: path -> { read() } */
export async function mapAmbient(pak, ents, name) {
  const scapes = {}, sounds = {}, files = {}, text = async (p) => { const b = await pak.get(p).read(); return new TextDecoder(b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : 'latin1').decode(b); };
  const own = (p) => (p.includes(name) ? 1 : 0); // the script of the map's own name has the last word
  for (const p of [...pak.keys()].sort((a, b) => own(a) - own(b))) {
    if (/^scripts\/soundscapes.*\.(txt|vsc)$/.test(p) && !/manifest/.test(p)) Object.assign(scapes, parseSoundscapes(await text(p)));
    else if (/^(maps\/.*level_sounds|scripts\/(game_sounds|level_sounds)).*\.txt$/.test(p) && !/manifest/.test(p)) Object.assign(sounds, parseSounds(await text(p)));
  }
  const want = new Set([...Object.values(scapes).flatMap((c) => c.flatMap((x) => x.w || [])), ...Object.values(sounds).flatMap((s) => s.w)]);
  for (const e of ents) if (e.cls === 'ambient_generic' && isWave(e.kv.message || '')) want.add(wavePath(e.kv.message));
  for (const p of want) if (pak.get(p)) try { files[p] = await pak.get(p).read(); } catch (err) { console.warn('map sound', p, err); }
  return { scapes, sounds, files };
}

// ---------------------------------------------------------------- how loud: the engine's distance falloff
// 60 dB at 36 units (snd_refdb, snd_refdist) and 4 dB more lost every 1200 units (snd_foliage_db_loss, for every sound whatever its name
// says); close by, the curve is bent so that it never passes full volume
export function distGain(level, dist) {
  if (!level) return 1;
  const rel = dist * 10 ** ((60 - level + 4 * dist / 1200) / 20) / 36;
  let g = rel > 0.1 ? 1 / rel : 10;
  if (g > 0.5) { const p = level > 90 ? 2.5 + (0.8 - 2.5) * clamp((level - 90) / 50, 0, 1) : 2.5; g = 1 - 1 / (-1 / (0.5 ** p * (0.5 - 1)) * g ** p); }
  if (g < 0.01) g = Math.max(0.001, 0.01 * (2 - rel * 0.01));
  return g;
}

// ---------------------------------------------------------------- the game's mixer (scripts/soundmixers.txt, Default_Mix)
// Every sound here is in "All" (0.72) but these; as multiples of it, so what is not named stays at 1.
const has = (p, x) => p.includes(x);
export const mixOf = (p, level) => (has(p, '/mvm/') ? 1 : has(p, 'explo') && level >= 120 ? 0.9 : has(p, 'weapon') && level >= 120 ? 0.79 : has(p, 'impact_bullet') ? 0.67 : has(p, 'music/') ? 0.81 : 0.72) / 0.72;
// while something louder in rank plays, these sink to a share of their volume: [rank, share]
const DUCKED = [[/ambient\/(alarms|atmos|wind|water|fire|gas|levels|creatures)/, 20, 0.6], [/vehicles\//, 20, 0.68], [/music\//, 25, 0.75]];
const duckOf = (p) => { const d = DUCKED.find((x) => x[0].test(p)); return d ? [d[1], d[2]] : null; };
const ducks = (p, level) => (has(p, 'explo') && level >= 120 ? 50 : has(p, 'music/') ? 25 : 0); // the rank it sinks others with
// CS:GO's own table, on the same scale: the first group a sound falls in. Nothing is ducked there (snd_ducking_off 1)
export const goMix = (p) => (has(p, 'ambient/') ? 0.25 : has(p, 'vo/') ? 0.1 : has(p, 'radio') ? 0.2 : 1) / 0.72;
const DUCK_AT = 0.15, DUCK_IN = 0.5, DUCK_OUT = 2.5; // snd_duckerthreshold, attacktime, releasetime

// ---------------------------------------------------------------- map sounds
// ambient_generic's presets: pitch, pitchstart, spinup, spindown, volume, volstart, fadein, fadeout, lfotype, lforate, lfomodpitch, lfomodvol
const PRESETS = [[255, 75, 95, 95, 10, 1, 50, 95, 0, 0, 0, 0], [255, 85, 70, 88, 10, 1, 20, 88, 0, 0, 0, 0], [255, 100, 50, 75, 10, 1, 10, 75, 0, 0, 0, 0], [100, 100, 0, 0, 10, 1, 90, 90, 0, 0, 0, 0], [100, 100, 0, 0, 10, 1, 80, 80, 0, 0, 0, 0], [100, 100, 0, 0, 10, 1, 50, 70, 0, 0, 0, 0], [100, 100, 0, 0, 5, 1, 40, 50, 1, 50, 0, 10], [100, 100, 0, 0, 5, 1, 40, 50, 1, 150, 0, 10], [100, 100, 0, 0, 5, 1, 40, 50, 1, 750, 0, 10], [128, 100, 50, 75, 10, 1, 30, 40, 2, 8, 20, 0], [128, 100, 50, 75, 10, 1, 30, 40, 2, 25, 20, 0], [128, 100, 50, 75, 10, 1, 30, 40, 2, 70, 20, 0]];
const ramp = (n) => (n > 0 ? (101 - Math.min(100, n)) * 64 : 0), secs = (v) => { const n = clamp(int(v), 0, 100); return n > 0 ? Math.trunc(25600 / (n * 5)) : 0; }; // a step each 0.2 s, in 1/256

export class MapSounds {
  constructor(ents) {
    this.of = new Map(); this.live = new Set(); // live: what has been started and not stopped
    const byName = new Map();
    for (const e of ents) if (e.name && !byName.has(e.name)) byName.set(e.name, e);
    for (const e of ents) {
      const kv = e.kv, msg = (kv.message || '').trim();
      if (e.cls !== 'ambient_generic' || !msg) continue;
      const fl = int(kv.spawnflags), radius = num(kv.radius, 0), pre = PRESETS[int(kv.preset) - 1];
      const s = { e, src: byName.get((kv.sourceentityname || '').toLowerCase()) || e, msg: msg.toLowerCase(), wave: isWave(msg), loops: !(fl & 32), active: false, sound: null,
        level: radius > 0 && !(fl & 1) ? Math.trunc(40 + 20 * Math.log10(radius / 36)) : 0 };
      s.set = pre ? { pitch: pre[0], pitch0: pre[1], up: ramp(pre[2]), down: ramp(pre[3]), vol: pre[4] * 10, vol0: pre[5] * 10, fin: ramp(pre[6]), fout: ramp(pre[7]), lfo: pre[8], rate: pre[9] * 256, lp: pre[10], lv: pre[11] }
        : { pitch: clamp(int(kv.pitch ?? 100), 0, 255), pitch0: clamp(int(kv.pitchstart), 0, 255), up: ramp(int(kv.spinup)), down: ramp(int(kv.spindown)), vol: clamp(int(kv.health) * 10, 0, 100), vol0: clamp(int(kv.volstart), 0, 10) * 10,
          fin: kv.fadeinsecs !== undefined ? secs(kv.fadeinsecs) : ramp(int(kv.fadein)), fout: kv.fadeoutsecs !== undefined ? secs(kv.fadeoutsecs) : ramp(int(kv.fadeout)), lfo: int(kv.lfotype), rate: clamp(int(kv.lforate), 0, 1000) * 256, lp: clamp(int(kv.lfomodpitch), 0, 100), lv: clamp(int(kv.lfomodvol), 0, 100) };
      this.of.set(e, s); this._reset(s);
      if (!(fl & 16) && s.loops) { s.active = true; if (s.vol > 0) this._send(s, 0, true); s.next = 0.1; }
    }
  }
  _reset(s) {
    const d = s.set;
    s.fin = d.fin; s.fout = 0; s.vol = d.fin ? d.vol0 : d.vol; s.up = d.up; s.down = 0; s.pitch = (d.up ? d.pitch0 : d.pitch) || 100;
    s.pf = s.pitch * 256; s.vf = s.vol * 256; s.lf = 0; s.lr = d.rate; s.lm = 0; s.next = Infinity;
  }
  // mapped: the map's volume and pitch count; a plain PlaySound of a scripted sound takes the script's own
  _send(s, time, mapped) { this._stop(s); s.sound = { key: s, msg: s.msg, wave: s.wave, t0: time, vol: s.vol / 100, pitch: s.pitch, mapped: mapped || s.wave, mappedPitch: mapped || s.wave, level: s.level, pick: Math.random(), at: null }; this.live.add(s); }
  _stop(s) { s.sound = null; this.live.delete(s); }
  _change(s, vol, pitch, time) { if (!s.sound) { if (s.active) this._send(s, time, true); else return; } const o = s.sound; if (vol !== null) { o.vol = vol / 100; o.mapped = true; } if (pitch !== null) { o.pitch = pitch; o.mappedPitch = true; } }
  _toggle(s, time) {
    if (!s.active) { if (s.loops) s.active = true; this._reset(s); this._send(s, time, false); s.next = time + 0.1; return; }
    s.active = false;
    if (s.set.down || s.set.fout) { s.down = s.set.down; s.up = 0; s.fout = s.set.fout; s.fin = 0; s.next = time + 0.1; } else this._stop(s);
  }
  input(e, name, param, time) {
    const s = this.of.get(e);
    switch (name) {
      case 'playsound': if (!s.active) this._toggle(s, time); return;
      case 'stopsound': if (s.active) this._toggle(s, time); return;
      case 'togglesound': this._toggle(s, time); return;
      case 'pitch': s.pitch = clamp(Math.trunc(num(param, 0)), 0, 255); this._change(s, null, s.pitch, time); return;
      case 'volume': s.vol = clamp(Math.round(num(param, 0) * 10), 0, 100); s.vf = s.vol * 256; this._change(s, s.vol, null, time); return;
      case 'fadein': case 'fadeout': {
        const n = Math.trunc(clamp(num(param, 0), 0, 100)), r = n > 0 ? Math.trunc(25600 / (n * 5)) : 0;
        s.fin = name === 'fadein' ? r : 0; s.fout = name === 'fadeout' ? r : 0; s.next = time + 0.1;
      }
    }
  }
  /** what is sounding now, for the mixer. sounds: the game_sounds scripts; es: EntitySystem */
  *list(sounds, es) {
    for (const s of this.live) {
      const o = s.sound;
      if (!o.at) o.at = es.whereIs(s.src); // the entity itself stays where it was heard first: the game never sends it to the player
      else if (s.src !== s.e && s.src.alive) o.at = es.whereIs(s.src);
      if (!o.file) {
        const d = o.wave ? null : sounds[o.msg];
        if (!o.wave && !d) continue;
        o.file = d ? d.w[Math.floor(o.pick * d.w.length)] : wavePath(o.msg); o.own = d && [rnd(d.v), Math.trunc(rnd(d.pi)), Math.trunc(rnd(d.l))];
      }
      if (/^sound\/vo\//.test(o.file)) continue; // voices: later
      yield { key: s, wave: o.file, vol: o.mapped ? o.vol : o.own[0], pitch: (o.mappedPitch ? o.pitch : o.own[1]) || 100, pos: o.at, level: o.own ? o.own[2] : o.level, age: es.time - o.t0 };
    }
  }
  /** ramps, five times a second as in the game */
  update(time) {
    for (const [e, s] of this.of) {
      if (!e.alive) { if (s.active) { s.active = false; this._stop(s); } s.next = Infinity; continue; } // a one-shot already playing goes on
      while (time >= s.next) if (!this._ramp(s, time)) { s.next = Infinity; break; } else s.next += 0.2;
    }
  }
  _ramp(s, time) {
    const d = s.set; let vol = s.vol, pitch = s.pitch, dv = false, dp = false;
    if (!s.up && !s.down && !s.fin && !s.fout && !d.lfo) return false;
    if (s.up || s.down) {
      s.pf += s.up > 0 ? s.up : -s.down; pitch = Math.floor(s.pf / 256);
      if (pitch > d.pitch) { pitch = d.pitch; s.up = 0; }
      if (pitch < d.pitch0) { s.down = 0; this._stop(s); return false; }
      s.pitch = pitch = clamp(pitch, 1, 255); dp = true;
    }
    if (s.fin || s.fout) {
      s.vf += s.fin > 0 ? s.fin : -s.fout; vol = Math.floor(s.vf / 256);
      if (vol > d.vol) { vol = d.vol; s.vf = vol * 256; s.fin = 0; }
      if (vol < d.vol0) { s.vol = d.vol0; s.vf = s.vol * 256; s.fout = 0; this._stop(s); return false; }
      if (vol > 100 || vol < 1) { vol = clamp(vol, 1, 100); s.vf = vol * 256; }
      s.vol = vol; dv = true;
    }
    if (d.lfo) {
      s.lf += s.lr; let pos = Math.floor(s.lf / 256);
      if (s.lf < 0) { s.lf = 0; s.lr = Math.abs(s.lr); pos = 0; } else if (pos > 255) { pos = 255; s.lf = 255 * 256; s.lr = -Math.abs(s.lr); }
      if (d.lfo === 1) s.lm = pos < 128 ? 255 : 0; else if (d.lfo === 3) { if (pos === 255) s.lm = Math.floor(Math.random() * 256); } else s.lm = pos;
      if (d.lp) { pitch = clamp(pitch + Math.trunc((s.lm - 128) * d.lp / 100), 1, 255); dp = true; }
      if (d.lv) { vol = clamp(vol + Math.trunc((s.lm - 128) * d.lv / 100), 0, 100); dv = true; }
    }
    if (s.sound) this._change(s, dv ? vol : null, dp ? pitch : null, time);
    return true;
  }
}

// ---------------------------------------------------------------- zone ambience
const FADE = 3; // s from one soundscape to the next (soundscape_fadetime)
export class Soundscapes {
  /** @param es EntitySystem  @param defs { name: commands } */
  constructor(es, defs, go = false) { // go: CS:GO, where a script may say where a sound is and how long the change takes
    this.go = go; this.fade = FADE;
    this.es = es; this.defs = defs; this.loops = []; this.randoms = []; this.shots = []; this.current = null; this.time = 0; this.next = 0; this.id = 0; this.inside = [];
    const first = (n, cls) => (es.byName.get((n || '').toLowerCase()) || []).find((e) => !cls || cls.test(e.cls));
    const zone = (e, main) => ({ e, pos: e.origin, radius: num(e.kv.radius, 0), name: (main.kv.soundscape || '').toLowerCase(), spots: Array.from({ length: 8 }, (_, i) => { const t = main.kv['position' + i]; return t ? first(t) || null : null; }) });
    this.zones = []; this.triggers = [];
    const own = new Map(); // a triggerable one is a zone like the others too (its radius is usually 0)
    for (const e of es.ents) if (e.cls === 'env_soundscape_triggerable') { own.set(e, zone(e, e)); this.zones.push(own.get(e)); }
    for (const e of es.ents) {
      if (e.cls === 'env_soundscape') this.zones.push(zone(e, e));
      else if (e.cls === 'env_soundscape_proxy') { const m = first(e.kv.mainsoundscapename, /^env_soundscape/); if (m) this.zones.push(zone(e, m)); }
      else if (e.cls === 'trigger_soundscape') { const t = first(e.kv.soundscape, /^env_soundscape_triggerable$/); if (t && e.body >= 0) this.triggers.push({ e, zone: own.get(t) }); }
    }
  }
  get any() { return this.zones.length + this.triggers.length > 0; }
  /** where the ear is decides the zone: the nearest one in range that it can see; none: the last one goes on */
  _pick(ear, sees, box) {
    const now = [];
    for (const t of this.triggers) { const b = this.es.bodies[t.e.body]; if (t.e.alive && b.active && t.e.st.enabled !== false && this.es.bodyHit(b, box.c, box.h)) now.push(t); }
    const gone = this.inside.filter((t) => !now.includes(t)), came = now.filter((t) => !this.inside.includes(t));
    if (gone.length || came.length) {
      this.inside = [...came.reverse(), ...this.inside.filter((t) => now.includes(t))];
      if (came.length || this.inside.length) this._start(this.inside[0].zone);
      else this.current = null; // it keeps sounding until another zone takes over
    }
    const reach = [];
    for (const z of this.zones) {
      if (!z.e.alive || z.e.st.scapeOff) { if (this.current === z) this.current = null; continue; }
      const d = Math.hypot(ear[0] - z.pos[0], ear[1] - z.pos[1], ear[2] - z.pos[2]);
      if (z.radius > d || z.radius === -1) reach.push([d, z]);
    }
    reach.sort((a, b) => a[0] - b[0] || (a[1] === this.current ? -1 : b[1] === this.current ? 1 : 0));
    // a triggered zone counts as the one in range, at its own place; a nearer one that is seen still takes over
    for (const [, z] of reach) if (sees(z.pos, ear)) { if (z !== this.current) this._start(z); return; }
  }
  _start(z) {
    if (this.current === z) return;
    this.current = z;
    const def = this.defs[z.name];
    if (!def) return; // a name no script has: the last one goes on
    for (const l of this.loops) l.target = 0;
    this.id++; this.randoms = []; this.playing = z.name;
    const f = this.go && def.find((c) => c.t === 'f'); this.fade = f ? Math.max(0.01, f.v) : FADE;
    const spot = (i) => { const t = i >= 0 && i < 8 ? z.spots[i] : null; return t ? this.es.whereIs(t) : null; };
    const run = (cmds, m, start, over, ambOver, depth) => {
      for (const c of cmds) {
        if (c.t === 's') {
          const sub = this.defs[c.n];
          if (!sub || depth > 7) continue;
          const po = c.po !== undefined && over < 0 ? start + c.po : over, apo = c.po !== undefined && over < 0 ? start + c.po : c.apo !== undefined && ambOver < 0 ? start + c.apo : ambOver;
          run(sub, c.v ? m * rnd(c.v) : m, c.p !== undefined ? start + c.p : start, po, apo, depth + 1);
          continue;
        }
        if (c.t === 'f') continue;
        const random = c.p === 'random', set = this.go && !random && c.o, i = typeof c.p !== 'number' ? ambOver : over >= 0 ? over : start + c.p;
        const pos = set ? c.o : i >= 0 && !random ? spot(i) : null;
        if (i >= 0 && !random && !pos) continue; // its place is not on this map
        if (!c.w.length) continue;
        if (c.t === 'l') { const v = c.v ? m * rnd(c.v) : 0; if (v) this._loop(c.w[c.w.length - 1], v, Math.trunc(rnd(c.pi || [100, 100])), pos, pos ? Math.trunc(rnd(c.l || [75, 75])) : 0); }
        else this.randoms.push({ c, m, pos, random, at: this.time + 0.5 * rnd(c.ti) });
      }
    };
    run(def, 1, 0, -1, -1, 0);
  }
  _loop(wave, target, pitch, pos, level) {
    let l = this.loops.find((x) => x.id !== this.id && x.pitch === pitch && x.wave === wave && !x.pos === !pos);
    if (l && pos && pos.some((v, k) => Math.abs(v - l.pos[k]) > 0.1)) { this.loops.splice(this.loops.indexOf(l), 1); l = { vol: l.vol }; this.loops.push(l); } // moved: starts over there
    else if (!l) { l = { vol: pos ? 0.05 : 0 }; this.loops.push(l); }
    if (l.t0 === undefined) l.t0 = this.time;
    Object.assign(l, { key: l, wave, target, pitch, pos, level, id: this.id });
  }
  /** ear, right, fwd: the camera; sees(a, b): nothing solid and no water between; box { c, h }: the player's body */
  update(dt, ear, right, fwd, sees, box) {
    this.time += dt;
    for (const l of this.loops) { const d = l.target - l.vol; l.vol = Math.abs(d) <= dt / this.fade ? l.target : l.vol + Math.sign(d) * dt / this.fade; }
    this.loops = this.loops.filter((l) => l.target > 0 || l.vol > 0);
    if (this.time >= this.next) { this.next = this.time + 0.1; this._pick(ear, sees, box); }
    this.shots = this.shots.filter((s) => !s.done);
    for (const r of this.randoms) {
      if (this.time < r.at) continue;
      const a = Math.random() * Math.PI * 2, c = r.c, pos = r.random ? ear.map((x, k) => x + 36 * (Math.cos(a) * right[k] + Math.sin(a) * fwd[k])) : r.pos;
      const s = { wave: c.w[Math.floor(Math.random() * c.w.length)], vol: r.m * rnd(c.v || [0, 0]), pitch: Math.trunc(rnd(c.pi || [0, 0])) || 100, pos, level: pos ? Math.trunc(rnd(c.l || [0, 0])) : 0, t0: this.time };
      s.key = s; this.shots.push(s);
      r.at = this.time + Math.max(0.25, rnd(c.ti));
    }
  }
}

// what the zone's sounds are now, for the mixer
Soundscapes.prototype.list = function* list() {
  for (const l of this.loops) yield { key: l, wave: l.wave, vol: l.vol, pitch: l.pitch, pos: l.pos, level: l.level, age: this.time - l.t0 };
  for (const s of this.shots) yield { key: s, wave: s.wave, vol: s.vol, pitch: s.pitch, pos: s.pos, level: s.level, age: this.time - s.t0, shot: true };
};
/** every sound file a map may play, to fetch ahead */
export function ambientFiles(ents, scapes, sounds) {
  const out = new Set(), done = new Set(), scape = (n) => { n = (n || '').toLowerCase(); if (done.has(n) || !scapes[n]) return; done.add(n); for (const c of scapes[n]) if (c.t === 's') scape(c.n); else for (const w of c.w || []) out.add(w); };
  for (const e of ents) {
    if (/^env_soundscape(_triggerable)?$/.test(e.cls)) scape(e.kv.soundscape);
    if (e.cls === 'ambient_generic' && e.kv.message) { const m = e.kv.message.trim().toLowerCase(); if (isWave(m)) out.add(wavePath(m)); else if (sounds[m]) for (const w of sounds[m].w) out.add(w); }
  }
  return [...out].filter((p) => !p.startsWith('sound/vo/'));
}

// ---------------------------------------------------------------- playing
/** WAV bytes -> { rate, ch: [Float32Array], start: where its loop begins or null }: PCM and MS ADPCM (browsers do not take the latter) */
export function readWav(u) {
  const v = new DataView(u.buffer, u.byteOffset, u.byteLength), id = (o) => String.fromCharCode(...u.subarray(o, o + 4));
  if (id(0) !== 'RIFF' || id(8) !== 'WAVE') throw new Error('not a WAV');
  let f = null, data = null, fact = 0, cue = null, smpl = null;
  for (let o = 12; o + 8 <= u.length;) {
    const t = id(o), n = v.getUint32(o + 4, true), b = o + 8;
    if (t === 'fmt ') f = { tag: v.getUint16(b, true), ch: v.getUint16(b + 2, true), rate: v.getUint32(b + 4, true), align: v.getUint16(b + 12, true), bits: v.getUint16(b + 14, true), at: b, n };
    else if (t === 'data') data = data || u.subarray(b, Math.min(u.length, b + n));
    else if (t === 'fact' && n >= 4) fact = v.getUint32(b, true);
    else if (t === 'cue ' && n >= 28 && b + 28 <= u.length && v.getUint32(b, true)) cue = v.getUint32(b + 24, true);
    else if (t === 'smpl' && n >= 60 && b + 48 <= u.length && v.getUint32(b + 28, true)) smpl = v.getUint32(b + 44, true);
    o = b + n + (n & 1);
  }
  if (!f || !data) throw new Error('no sound in it');
  if (f.tag === 0xfffe && f.n >= 26) f.tag = v.getUint16(f.at + 24, true);
  let ch;
  if (f.tag === 2) { ch = adpcm(data, f, v); if (fact && fact < ch[0].length) ch = ch.map((a) => a.slice(0, fact)); } else {
    const by = f.bits >> 3, d = new DataView(data.buffer, data.byteOffset, data.byteLength), n = Math.floor(data.length / (by * f.ch));
    const get = f.tag === 3 && by === 4 ? (o) => d.getFloat32(o, true) : f.tag !== 1 ? null : by === 1 ? (o) => (data[o] - 128) / 128 : by === 2 ? (o) => d.getInt16(o, true) / 32768 : by === 3 ? (o) => ((data[o] | data[o + 1] << 8 | data[o + 2] << 16) << 8 >> 8) / 8388608 : null;
    if (!get) throw new Error(`format ${f.tag}/${f.bits}`);
    ch = Array.from({ length: f.ch }, (_, c) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = get((i * f.ch + c) * by); return a; });
  }
  const start = cue ?? smpl;
  return { rate: f.rate, ch, start: start !== null && start < ch[0].length - 1 ? start : null };
}
function adpcm(data, f, v) {
  const per = v.getUint16(f.at + 18, true), nc = v.getUint16(f.at + 20, true), co = Array.from({ length: nc }, (_, i) => [v.getInt16(f.at + 22 + i * 4, true), v.getInt16(f.at + 24 + i * 4, true)]);
  const AD = [230, 230, 230, 230, 307, 409, 512, 614, 768, 614, 512, 409, 307, 230, 230, 230], C = f.ch, out = Array.from({ length: C }, () => new Float32Array(Math.ceil(data.length / f.align) * per));
  let at = 0;
  for (let o = 0; o + 7 * C <= data.length; o += f.align) {
    const d = new DataView(data.buffer, data.byteOffset + o, Math.min(f.align, data.length - o)), st = [];
    for (let c = 0; c < C; c++) { const s = { k: co[d.getUint8(c)] || co[0], de: d.getInt16(C + c * 2, true), a: d.getInt16(3 * C + c * 2, true), b: d.getInt16(5 * C + c * 2, true) }; st.push(s); out[c][at] = s.b / 32768; out[c][at + 1] = s.a / 32768; }
    const max = Math.min((d.byteLength - 7 * C) * 2, (per - 2) * C);
    for (let i = 0; i < max; i++) {
      const by = d.getUint8(7 * C + (i >> 1)), nib = i & 1 ? by & 15 : by >> 4, s = st[i % C];
      const x = clamp(Math.trunc((s.a * s.k[0] + s.b * s.k[1]) / 256) + (nib > 7 ? nib - 16 : nib) * s.de, -32768, 32767);
      s.b = s.a; s.a = x; s.de = Math.max(16, (AD[nib] * s.de) >> 8); out[i % C][at + 2 + Math.floor(i / C)] = x / 32768;
    }
    at += 2 + Math.floor(max / C);
  }
  return out.map((a) => a.slice(0, at));
}

const HIDDEN = 10 ** (-2.7 / 20); // a sound with a wall before it (snd_obscured_gain_dB)
const QUIET = 0.003; // below this nothing is played (its place in time is kept)
export class AmbientMixer {
  /** @param read path -> Promise<{ u8, info } | null> (info: the loop of a packed mp3)  @param keep decoded bytes to hold on to */
  constructor(ctx, read, keep, go = false) {
    this.go = go; this.ctx = ctx; this.read = read; this.keep = keep; this.bufs = new Map(); this.voices = new Map(); this.size = 0;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    // many at once must not clip: a limiter (its built-in make-up gain is taken back off after it)
    const lim = ctx.createDynamicsCompressor(), after = ctx.createGain();
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.003; lim.release.value = 0.25; after.gain.value = 0.82;
    this.out.connect(lim).connect(after).connect(ctx.bus || ctx.destination); this.after = after;
  }
  /** a sound outside this mixer that sinks the ones under its rank for so many seconds (a weapon: 50) */
  duck(rank, sec) { this.other = { rank, until: this.ctx.currentTime + sec }; }
  level(v) { this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); }
  _buffer(p) {
    let b = this.bufs.get(p);
    if (!b) {
      b = { buf: undefined, used: 0, bytes: 0 }; this.bufs.set(p, b);
      (async () => {
        const f = await this.read(p); if (!f) return null;
        if (/^RIFF/.test(String.fromCharCode(...f.u8.subarray(0, 4)))) {
          const w = readWav(f.u8), buf = this.ctx.createBuffer(w.ch.length, w.ch[0].length, w.rate); w.ch.forEach((a, i) => buf.copyToChannel(a, i));
          return { buf, loop: w.start === null ? null : [w.start / w.rate, w.ch[0].length / w.rate] };
        }
        const buf = await this.ctx.decodeAudioData(f.u8.slice().buffer), i = f.info; // [rate, samples, loop start, lap]: see tools/tf/ambsounds.src.html
        return { buf, loop: i && i[3] ? [(i[2] + i[3] / 2) / i[0], (i[1] + i[3] / 2) / i[0]] : null };
      })().catch((err) => { console.warn('ambient sound', p, err); return null; }).then((r) => { b.buf = r ? r.buf : null; b.loop = r && r.loop; if (r) { b.bytes = r.buf.length * r.buf.numberOfChannels * 4; this.size += b.bytes; } });
    }
    return b;
  }
  /** list: [{ key, wave, vol, pitch, pos, level, age, scale }]; a voice missing from it stops */
  update(list, ear, right) {
    const t = this.ctx.currentTime, seen = new Set(), dt = Math.min(0.25, t - (this.last ?? t)); this.last = t;
    let rank = this.other && t < this.other.until ? this.other.rank : 0;
    for (const v of this.voices.values()) if (v.node && v.g >= DUCK_AT) rank = Math.max(rank, v.rank);
    for (const s of list) {
      seen.add(s.key);
      let v = this.voices.get(s.key);
      if (v && (v.wave !== s.wave || s.age < v.age - 0.05)) { this._end(v); v = null; } // started over
      if (!v) { v = { wave: s.wave, node: null, done: false, fresh: true, rank: ducks(s.wave, s.level), under: this.go ? null : duckOf(s.wave), down: 0 }; this.voices.set(s.key, v); }
      v.age = s.age;
      if (v.done) { s.key.done = true; continue; }
      let g = s.vol, pan = 0;
      if (s.pos && s.level) {
        const d = [0, 1, 2].map((k) => s.pos[k] - ear[k]), n = Math.hypot(...d);
        if (this.hidden && g * distGain(s.level, n) >= QUIET && !(t < v.look)) { v.look = t + 0.25 + Math.random() * 0.1; v.wall = this.hidden(ear, s.pos); }
        g *= distGain(s.level, n) * (v.wall ? HIDDEN : 1); pan = n > 1 ? (d[0] * right[0] + d[1] * right[1] + d[2] * right[2]) / n : 0;
      }
      g *= (s.mul ?? 1) * (this.go ? goMix(s.wave) : mixOf(s.wave, s.level));
      if (v.under) { v.down = v.under[0] < rank ? Math.min(1, v.down + dt / DUCK_IN) : Math.max(0, v.down - dt / DUCK_OUT); g *= 1 - (1 - v.under[1]) * v.down; }
      if (g < QUIET && !v.node) { const b = this.bufs.get(s.wave); if (b && b.buf && !b.loop && s.age * s.pitch / 100 > b.buf.duration) v.done = true; if (!b && s.age > 120) v.done = v.done || !!s.shot; continue; }
      const b = this._buffer(s.wave); b.used = t;
      if (b.buf === null) { v.done = true; continue; }
      if (!b.buf) continue;
      const rate = Math.max(0.01, s.pitch / 100);
      if (!v.node) {
        // one that has just begun plays from its start even if the file came late; else where it would be by now
        let at = s.age < 1.5 && v.fresh ? 0 : s.age * rate;
        if (b.loop) { if (at > b.loop[1]) at = b.loop[0] + (at - b.loop[0]) % (b.loop[1] - b.loop[0]); } else if (at >= b.buf.duration) { v.done = true; continue; }
        const src = this.ctx.createBufferSource(), gain = this.ctx.createGain(), p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
        src.buffer = b.buf; src.playbackRate.value = rate; if (b.loop) { src.loop = true; src.loopStart = b.loop[0]; src.loopEnd = b.loop[1]; }
        gain.gain.value = at > 0 ? 0 : g; if (p) { p.pan.value = pan; src.connect(gain).connect(p).connect(this.out); } else src.connect(gain).connect(this.out);
        src.start(0, at); src.onended = () => { v.done = !v.stopped; if (v.node && v.node.src === src) v.node = null; gain.disconnect(); if (p) p.disconnect(); };
        v.node = { src, gain, p }; v.g = v.pan = v.rate = -9;
      }
      v.fresh = false;
      if (g < QUIET / 2) { this._end(v); v.stopped = false; v.node = null; continue; }
      if (Math.abs(g - v.g) > 0.002) { v.node.gain.gain.setTargetAtTime(g, t, 0.05); v.g = g; }
      if (v.node.p && Math.abs(pan - v.pan) > 0.01) { v.node.p.pan.setTargetAtTime(pan, t, 0.05); v.pan = pan; }
      if (rate !== v.rate) { v.node.src.playbackRate.setTargetAtTime(rate, t, 0.05); v.rate = rate; }
    }
    for (const [k, v] of this.voices) if (!seen.has(k)) { this._end(v); this.voices.delete(k); }
    if (this.size > this.keep) { // let go of what has not sounded for longest
      const on = new Set([...this.voices.values()].filter((v) => v.node).map((v) => v.wave));
      for (const [p, b] of [...this.bufs].filter(([p, x]) => x.buf && !on.has(p) && t - x.used > 5).sort((a, c) => a[1].used - c[1].used)) { if (this.size <= this.keep) break; this.size -= b.bytes; this.bufs.delete(p); }
    }
  }
  _end(v) { const n = v.node; if (!n) return; v.stopped = true; v.node = null; const t = this.ctx.currentTime; n.src.onended = () => { n.gain.disconnect(); if (n.p) n.p.disconnect(); }; n.gain.gain.cancelScheduledValues(t); n.gain.gain.setTargetAtTime(0, t, 0.02); try { n.src.stop(t + 0.12); } catch {} }
  silence() { for (const v of this.voices.values()) this._end(v); this.voices.clear(); this.out.gain.cancelScheduledValues(this.ctx.currentTime); this.out.gain.value = 0; }
  close() { this.silence(); setTimeout(() => this.after.disconnect(), 300); this.bufs.clear(); }
}
