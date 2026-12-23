// Map fog (맵 안개): env_fog_controller as the public SDK describes it (fogcontroller.cpp, player.cpp InitFogController,
// c_baseplayer.cpp UpdateFogBlend, viewrender.cpp GetFogColor), written anew. No DOM, no three.js.
// A map without a controller, or with it turned off, has no fog at all.
const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const rgb = (v) => { const a = String(v || '').trim().split(/\s+/).map(Number); return [0, 1, 2].map((i) => (Number.isFinite(a[i]) ? a[i] : 0) / 255); };
const mix = (a, b, k) => (Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * k) : a + (b - a) * k);
const D = Math.PI / 180;
// where the primary colour is: opposite to the entity's own angles when it goes by those
const away = (angles) => { const [p, y] = angles; return [-Math.cos(p * D) * Math.cos(y * D), -Math.cos(p * D) * Math.sin(y * D), Math.sin(p * D)]; };
const unit = (v) => { const l = Math.hypot(...v); return l ? v.map((x) => x / l) : v; };

function controller(e, radial) {
  const kv = e.kv, fogdir = String(kv.fogdir || '').trim().split(/\s+/).map(Number);
  return {
    on: num(kv.fogenable, 0) !== 0, color: rgb(kv.fogcolor), color2: rgb(kv.fogcolor2), blend: num(kv.fogblend, 0) !== 0,
    dir: num(kv.use_angles, 0) ? away(e.angles || [0, 0, 0]) : unit([0, 1, 2].map((i) => fogdir[i] || 0)),
    start: num(kv.fogstart, 0), end: num(kv.fogend, 0), max: num(kv.fogmaxdensity, 1), time: num(kv.foglerptime, 0), radial: radial || num(kv.fogradial, 0) !== 0,
    next: {}, until: null, // values a transition goes to, and when it is over
  };
}

export class MapFog {
  /** ents: the map's entities; radial: distance measured from the eye all round (TF2 does that on its own maps) */
  constructor(ents, radial = false) {
    this.of = new Map();
    let master = null;
    for (const e of ents) {
      if (e.cls !== 'env_fog_controller') continue;
      this.of.set(e, controller(e, radial));
      if (!master || num(e.kv.spawnflags, 0) & 1) master = e;
    }
    this.master = master; this.use = master; this.from = null;
  }
  /** the player spawns: back to the map's main fog, at once */
  reset() { this.use = this.master; this.from = null; }
  /** the player's SetFogController: over to another one in that one's lerp time */
  setPlayer(e, now) {
    if (!this.of.has(e) || e === this.use) return;
    const was = this.at(now, [1, 0, 0], false);
    this.use = e; this.from = was ? { at: now, color: was.color, start: was.start, end: was.end } : null;
  }
  input(e, input, param, now) {
    const c = this.of.get(e);
    if (!c) return;
    this._settle(c, now);
    switch (input) {
      case 'turnon': c.on = true; break;
      case 'turnoff': c.on = false; break;
      case 'setcolor': c.color = rgb(param); break;
      case 'setcolorsecondary': c.color2 = rgb(param); break;
      case 'setstartdist': c.start = num(param, 0); break;
      case 'setenddist': c.end = num(param, 0); break;
      case 'setmaxdensity': c.max = num(param, 0); break;
      case 'setradial': c.radial = num(param, 0) !== 0; break;
      case 'setangles': c.dir = away(String(param).trim().split(/\s+/).map(Number)); break;
      case 'setcolorlerpto': c.next.color = rgb(param); break;
      case 'setcolorsecondarylerpto': c.next.color2 = rgb(param); break;
      case 'setstartdistlerpto': c.next.start = num(param, 0); break;
      case 'setenddistlerpto': c.next.end = num(param, 0); break;
      case 'startfogtransition': c.until = now + c.time; break;
    }
  }
  _settle(c, now) { if (c.until !== null && now >= c.until) { Object.assign(c, c.next); c.next = {}; c.until = null; } }
  /** the fog seen now, looking along `forward`: { color (gamma, 0..1), start, end, max, radial }, or null for none */
  at(now, forward, blend = true) {
    const c = this.use && this.of.get(this.use);
    if (!c) return null;
    this._settle(c, now);
    let { color, color2, start, end } = c;
    if (c.until !== null) { // a controller's own transition
      const k = Math.min(1, Math.max(0, 1 - (c.until - now) / c.time));
      if (c.next.color) color = mix(color, c.next.color, k);
      if (c.next.color2) color2 = mix(color2, c.next.color2, k);
      if (c.next.start !== undefined) start = mix(start, c.next.start, k);
      if (c.next.end !== undefined) end = mix(end, c.next.end, k);
    }
    if (this.from) {
      const k = c.time > 0 ? (now - this.from.at) / c.time : 1;
      if (k >= 1) this.from = null;
      else { color = mix(this.from.color, color, k); start = mix(this.from.start, start, k); end = mix(this.from.end, end, k); }
    }
    if (!c.on) return null;
    if (blend && c.blend) color = mix(color2, color, 0.5 * (forward[0] * c.dir[0] + forward[1] * c.dir[1] + forward[2] * c.dir[2]) + 0.5);
    return { color, start, end, max: c.max, radial: c.radial };
  }
}
