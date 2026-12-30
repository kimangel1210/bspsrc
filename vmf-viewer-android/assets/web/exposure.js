// The eye getting used to light and dark: the picture's brightness is measured and the whole of it made lighter or darker. The rules are the
// public SDK's (viewpostprocess.cpp, the "new algorithm": CLuminanceHistogramSystem, SetToneMapScale), the numbers CS:GO's own cvars. How fast the
// CS:S keeps the older way (UpdateLuminanceRanges names it): the whole picture's average, which in all but the dark ends at the least there is.
// engine moves to the new scale is not public (materialsystem): here it closes the gap by its rate, down as much faster as the cvar says.
// Pure JavaScript; app.js measures and draws.
const BINS = 16, EDGE = Array.from({ length: BINS + 1 }, (_, i) => Math.pow(i / BINS, 1.5)), DOWN = 40, KEPT = 10;
const OLD = 30, OLD_EDGE = Array.from({ length: OLD + 1 }, (_, i) => -0.01 + Math.exp(Math.log(0.01) + (Math.log(1.01) - Math.log(0.01)) * i / OLD));
export const EVERY = 0.1; // seconds between two measures
const num = (v, d) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : d);
export class Exposure {
  /** entities: the map's; what its logic_auto tells the env_tonemap_controller at the start is taken. game: css, tf or csgo */
  constructor(entities = [], game = 'csgo') {
    this.old = game === 'css'; this.down = game === 'csgo' ? DOWN : 3; this.part = game === 'csgo' ? [1, 1] : [0.9, 0.85]; // mat_accelerate_adjust_exposure_down; mat_exposure_center_region: how much of the picture is looked at
    this.min = 0.5; this.max = 2; this.target = 60; this.bright = 2; this.least = 3; this.rate = 1; this.scale = 1; this.goal = 1; this.bloom = 1; this.last = [];
    const names = new Set(entities.filter((e) => e.cls === 'env_tonemap_controller').map((e) => e.name));
    for (const e of entities) if (e.cls === 'logic_auto') for (const o of e.outputs) if (names.has((o.target || '').toLowerCase()) || /^env_tonemap_controller$/i.test(o.target || '')) this.input(o.input, o.param);
  }
  input(name, v) {
    const k = { setautoexposuremin: 'min', setautoexposuremax: 'max', settonemappercenttarget: 'target', settonemappercentbrightpixels: 'bright', settonemapminavglum: 'least', settonemaprate: 'rate', setbloomscale: 'bloom' }[(name || '').toLowerCase()];
    if (k) this[k] = num(v, this[k]); if (k === 'min' && !(this.min > 0)) this.min = 0.5; if (k === 'max' && !(this.max > 0)) this.max = 2; // GetExposureRange: nothing above 0 is no wish at all
    return !!k;
  }
  // where the brightest pct % of the picture begins, 0 to 1; snap: when that falls in the same bin as the target, it is the target
  _border(bins, n, pct, snap) {
    let range = 0, seen = 0;
    for (let i = BINS - 1; i >= 0; i--) {
      const need = pct / 100 - seen, here = bins[i] / n, wide = EDGE[i + 1] - EDGE[i];
      if (here >= need) {
        if (snap >= 0 && EDGE[i] <= snap && EDGE[i + 1] >= snap) return snap;
        return Math.max(EDGE[i], Math.min(EDGE[i + 1], 1 - (range + wide * need / here)));
      }
      seen += here; range += wide;
    }
    return -1;
  }
  /** lum: the brightness (linear, 0 to 1) of places all over the picture drawn at drawn (its scale then) */
  measure(lum, drawn = this.scale) {
    if (!lum.length) return;
    if (this.old) {
      let sum = 0; for (const l of lum) { let i = 0; while (i < OLD - 1 && l >= OLD_EDGE[i + 1]) i++; sum += (OLD_EDGE[i] + OLD_EDGE[i + 1]) / 2; }
      return this._aim(0.005 / Math.max(1e-4, sum / lum.length));
    }
    const bins = new Array(BINS).fill(0); for (const l of lum) { let i = 0; while (i < BINS - 1 && l >= EDGE[i + 1]) i++; bins[i]++; }
    const want = this.target / 100, at = this._border(bins, lum.length, this.bright, want), mid = this._border(bins, lum.length, 50, -1);
    let t = want / Math.max(1e-4, at < 0 ? want : at); if (mid > 0) t = Math.max(t, this.least / 100 / mid);
    this._aim(Math.max(0.001, t * drawn));
  }
  // the goal: what the last ten looks asked for
  _aim(x) { if (this.min > this.max) this.max = this.min;
    this.last.push(this.old ? Math.min(this.max, Math.max(this.min, x)) : x); if (this.last.length > KEPT) this.last.shift();
    let g = this.last.at(-1);
    if (this.last.length === KEPT) { let sum = 0, w = 0; this.last.forEach((x, i) => { const k = Math.abs(i - KEPT / 2) / (KEPT / 2); sum += k * x; w += k; }); g = sum / w; }
    this.goal = Math.min(this.max, Math.max(this.min, g));
  }
  step(dt) { const k = 1 - Math.exp(-dt * this.rate * (this.goal < this.scale ? this.down : 1)); return this.scale += (this.goal - this.scale) * k; }
}
