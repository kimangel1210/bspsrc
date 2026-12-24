// Colour correction (색 보정): the color_correction entities, by the public SDK (colorcorrection.cpp, c_colorcorrection.cpp), written
// anew. How much of which table applies now; app.js looks the finished picture up in them. No DOM here.
const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const clamp = (x) => Math.max(0, Math.min(1, x));
/** where a table named so may be: as it is, and with what mappers leave out */
export const ccPaths = (name) => { const n = String(name || '').trim().toLowerCase().replace(/\\/g, '/').replace(/^\/+/, ''); if (!n) return []; const f = /\.raw$/.test(n) ? n : n + '.raw'; return f.includes('/') ? [f] : [f, 'scripts/' + f, 'materials/correction/' + f]; };
export class MapColors {
  constructor(ents) {
    this.of = new Map();
    for (const e of ents) {
      if (e.cls !== 'color_correction' || !ccPaths(e.kv.filename).length) continue;
      const kv = e.kv, on = kv.startdisabled !== '1';
      this.of.set(e, { file: kv.filename.trim().toLowerCase(), on, now: on ? 1 : 0, max: num(kv.maxweight, 1), near: num(kv.minfalloff, -1), far: num(kv.maxfalloff, -1), in: num(kv.fadeinduration, 0), out: num(kv.fadeoutduration, 0), fade: null });
    }
  }
  input(e, name, param, time) {
    const c = this.of.get(e);
    if (name === 'enable') { c.on = true; if (c.in > 0) c.fade = { at: time, from: c.now, to: c.max }; else { c.now = c.max; c.fade = null; } }
    else if (name === 'disable') { c.on = false; if (c.out > 0) c.fade = { at: time, from: c.now, to: 0 }; else { c.now = 0; c.fade = null; } }
    else if (name === 'setfadeinduration') c.in = num(param, 0);
    else if (name === 'setfadeoutduration') c.out = num(param, 0);
  }
  /** what applies at `pos` (the player's feet): { own: the share of the picture as it is, list: [[file, share]] }, at most four, or null */
  at(pos, time) {
    let sum = 0; const list = [];
    for (const [e, c] of this.of) {
      if (c.fade) { // cut short when it starts part of the way
        const f = c.fade, up = f.to > 0, r = c.max > 0 ? f.from / c.max : 0, len = up ? c.in * (1 - Math.min(0.99, Math.max(0, r))) : c.out * (f.from < c.max ? Math.max(0.01, Math.min(1, r)) : 1), k = clamp((time - f.at) / len);
        c.now = f.from + (f.to - f.from) * k; if (k >= 1) c.fade = null;
      }
      if (!e.alive || !(c.now > 0)) continue;
      let w = c.now;
      if (c.near !== -1 && c.far !== -1 && c.near !== c.far) w *= 1 - clamp((Math.hypot(pos[0] - e.origin[0], pos[1] - e.origin[1], pos[2] - e.origin[2]) - c.near) / (c.far - c.near));
      if (w > 0 && list.length < 4) { list.push([c.file, w]); sum += w; }
    }
    if (!list.length) return null;
    if (sum > 1) for (const l of list) l[1] /= sum;
    return { own: Math.max(0, 1 - sum), list };
  }
}
