// Source's particle systems, moved on: what a .pcf (pcf.js) says about where particles start, how they fly, change and die. The names and numbers are the
// game's own files; what each named part does with them follows the public particles.h and what the parts are named for, as their code is not public.
// Only the parts that the used systems have are here; UNKNOWN gathers any other by name. Lengths in units, angles in degrees. Pure JavaScript.
export const UNKNOWN = new Set();
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, spline = (t) => t * t * (3 - 2 * t), bias = (t, b) => (b === 0.5 ? t : b >= 1 ? 1 : t / ((1 / b - 2) * (1 - t) + 1));
const span = (t, a, b) => (b <= a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));
const NONE = [0, 0, 0], ONES = [1, 1, 1], unitOf = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const PLACES = new Set(['Position Along Path Sequential', 'Position Within Sphere Random', 'Position Within Box Random', 'Position Modify Offset Random', 'move particles between 2 control points']);
// one that the game would not draw from here: further than its "maximum draw distance", or a film of dust on the glass ("screen space effect", of impacts within some 95 units:
// how it lies on the screen is not public, so it is left out). CS:GO's impacts have one each, as large as a room; made for every bullet they were most of the work
const seen = (d, cp, env) => { if (!d || d['screen space effect']) return false; const far = d['maximum draw distance']; if (!(far > 0) || !env.eye) return true; const e = env.eye(); return Math.hypot(cp.pos[0] - e[0], cp.pos[1] - e[1], cp.pos[2] - e[2]) <= far; };
/** cp: { pos, f, l, u }: where it is and its axes ahead, left, up; end: control point 1, for what flies from one to the other */
export class System {
  /** defs: Map of pcf.js; env: { ray(a, b) -> { fraction, normal } or null } for those that meet walls */
  constructor(defs, name, cp, env = {}, random = Math.random, delay = 0) {
    const d = this.def = defs.get(name.toLowerCase()); if (!d) throw new Error('no particle system ' + name);
    Object.assign(this, { env, rnd: random, cp, was: cp.pos.slice(), delay, time: 0, dt: 0, list: [], stopped: false, out: d.emitters.map(() => 0), kids: d.children.filter((c) => seen(defs.get(c.name.toLowerCase()), cp, env)).map((c) => new System(defs, c.name, cp, env, random, delay + c.delay)) });
    for (const k of ['operators', 'initializers', 'emitters', 'forces', 'constraints']) for (const o of d[k]) if (!KNOWN.has(o.fn)) { const as = NAMES.get(o.fn.toLowerCase()); if (as) o.fn = as; else UNKNOWN.add(o.fn); } // some are written another way
    this.ahead = d.operators.find((o) => o.fn === 'Set Control Point Positions'); if (this.ahead) this.move(cp);
    this.started = false; this.flat = [this]; for (const k of this.kids) this.flat.push(...k.flat);
  }
  stop() { this.stopped = true; for (const k of this.kids) k.stop(); }
  move(cp) { if (this.ahead) { const v = this.ahead['First Control Point Location']; cp = { ...cp, end: cp.pos.map((x, k) => x + cp.f[k] * v[0] + cp.l[k] * v[1] + cp.u[k] * v[2]) }; } this.cp = cp; for (const k of this.kids) k.move(cp); }
  get done() { return !this.list.length && (this.stopped || (this.started && this.def.emitters.every((e, i) => this._over(e, i)))) && this.kids.every((k) => k.done); }
  _over(e, i) { return e.fn === 'emit_instantaneously' ? this.out[i] >= this._count(e) : e.emission_duration > 0 && this.time > e.emission_start_time + e.emission_duration; }
  _count(e) { return e.num_to_emit; }
  /** every system in it, in the order they are drawn */
  all() { return this.flat; }
  _between(a, b, e = 1) { return mix(a, b, e === 1 ? this.rnd() : this.rnd() ** e); }
  // how far a part is in force now: it may come and go, over and over
  _force(e) {
    const c = e['operator fade oscillate'] || 0, t = c > 0 ? (this.time / c) % 1 : this.time, a = e['operator start fadein'] || 0, b = e['operator end fadein'] || 0, x = e['operator start fadeout'] || 0, y = e['operator end fadeout'] || 0;
    if (b > 0 && t < b) return span(t, a, b); return y > 0 && t >= x ? 1 - span(t, x, y) : 1;
  }
  step(dt) {
    dt = Math.min(dt, this.def['maximum time step'] || 0.1); for (const k of this.kids) k.step(dt);
    if (this.delay > 0) { this.delay -= dt; return; }
    if (this.ended || (this.ended = this.started && !this.list.length && (this.stopped || this.def.emitters.every((e, i) => this._over(e, i))))) return; // nothing left of it, nor to come
    const at = this.cp.pos.slice(), was = this.started ? this.was : at, d = this.def; this.now = [was, at];
    if (!this.started) { this.started = true; for (let i = 0; i < (d.initial_particles || 0); i++) this._born(0, 1); }
    this.time += dt; if (dt > 0) { this._fly(dt, at.map((x, k) => x - was[k])); if (!this.stopped) this._emit(dt); }
    this.was = at; this.held = this.cp;
    // then what they look like now
    for (const p of this.list) { p.radius = p.r0; p.alpha = p.a0; p.color = p.c0; const t = clamp(p.age / p.life); for (const [f, o] of planOf(d).looks) f(o, p, t, dt, this); }
  }
  _emit(dt) {
    this.def.emitters.forEach((e, i) => {
      const t = this.time - e.emission_start_time; if (t < 0) return;
      if (e.fn === 'emit_instantaneously') { const most = e['maximum emission per frame'], left = this._count(e) - this.out[i], n = most > 0 ? Math.min(most, left) : left; for (let k = 0; k < n; k++) this._born(0, 1); this.out[i] += Math.max(0, n); return; }
      if (e.fn !== 'emit_continuously') return;
      const from = Math.max(0, t - dt), to = e.emission_duration > 0 ? Math.min(t, e.emission_duration) : t; if (to <= from) return;
      const grow = this._force(e); if (grow <= 0) return;
      const was = this.out[i], now = this.out[i] = was + (to - from) * e.emission_rate * grow, n = Math.floor(now) - Math.floor(was);
      for (let k = 1; k <= n; k++) { const w = (Math.floor(was) + k - was) / (now - was), late = (t - mix(from, to, w)); this._born(clamp(late, 0, dt), clamp(1 - late / dt)); }
    });
  }
  /** one more: ago seconds back, where the control point was then (w of the way from its last place to here) */
  _born(ago, w) {
    const d = this.def; if (this.list.length >= (d.max_particles ?? 1000)) return;
    const c = this.cp, born = this.time - ago, from = this.now[0].map((x, k) => mix(x, this.now[1][k], w)), o = from, p = { pos: o.slice(), vel: [0, 0, 0], r0: d.radius ?? 5, c0: (d.color || [255, 255, 255]).slice(0, 3).map((x) => x / 255), a0: (d.color ? d.color[3] : 255) / 255, rot: d.rotation || 0, spin: d.rotation_speed || 0, life: 1, age: ago, seq: d.sequence_number || 0, trail: 0.1 };
    const turn = (v) => [0, 1, 2].map((k) => c.f[k] * v[0] + c.l[k] * v[1] + c.u[k] * v[2]), any = (a, b) => a.map((x, k) => mix(x, b[k], this.rnd()));
    if (!d.initializers.some((i) => PLACES.has(i.fn))) p.pos = o;
    for (const i of d.initializers) switch (i.fn) {
      case 'Position Within Sphere Random': {
        const o = i.control_point_number === 1 && c.end ? c.end : from;
        let v; do v = [0, 1, 2].map(() => this.rnd() * 2 - 1); while (Math.hypot(...v) > 1 || Math.hypot(...v) < 1e-3); const l = Math.hypot(...v), g = i.distance_bias || [1, 1, 1], r0 = v.map((x, k) => x / l * g[k]), r = i['bias in local system'] ? turn(r0) : r0, dist = this._between(i.distance_min, i.distance_max), s = this._between(i.speed_min, i.speed_max, i.speed_random_exponent), own = turn(any(i.speed_in_local_coordinate_system_min, i.speed_in_local_coordinate_system_max));
        p.pos = o.map((x, k) => x + r[k] * dist); p.vel = r.map((x, k) => x * s + own[k]); break; }
      case 'Position Within Box Random': { const v = any(i.min, i.max); p.pos = o.map((x, k) => x + v[k]); break; }
      case 'Position Modify Offset Random': { let v = any(i['offset min'], i['offset max']); if (i['offset proportional to radius 0/1']) v = v.map((x) => x * p.r0); if (i['offset in local space 0/1']) v = turn(v); p.pos = p.pos.map((x, k) => x + v[k]); break; }
      // the points of the flamethrower (flame.js), one control point each: a particle takes the newest and lives as long as that does
      case 'Assign target CP': p.lead = c.newest || null; p.led = p.lead && p.lead.at.slice(); break;
      case 'Lifetime From Control Point Life Time': p.life = p.lead ? p.lead.life : 1e-3; break;
      case 'Lifetime Random': p.life = this._between(i.lifetime_min, i.lifetime_max, i.lifetime_random_exponent); break;
      case 'Radius Random': p.r0 = this._between(i.radius_min, i.radius_max, i.radius_random_exponent); break;
      case 'Alpha Random': p.a0 = this._between(i.alpha_min, i.alpha_max, i.alpha_random_exponent) / 255; break;
      case 'Color Random': { const t = this.rnd(); p.c0 = [0, 1, 2].map((k) => mix(i.color1[k], i.color2[k], t) / 255); break; }
      case 'Rotation Random': p.rot = i.rotation_initial + this._between(i.rotation_offset_min, i.rotation_offset_max, i.rotation_random_exponent); break;
      case 'Rotation Speed Random': p.spin = i.rotation_speed_constant + this._between(i.rotation_speed_random_min, i.rotation_speed_random_max, i.rotation_speed_random_exponent); if (i.randomly_flip_direction && this.rnd() < 0.5) p.spin = -p.spin; break;
      case 'Sequence Random': p.seq = Math.floor(mix(i.sequence_min, i.sequence_max + 1, this.rnd() * 0.9999)); break;
      case 'move particles between 2 control points': { const way = (c.end || o).map((x, k) => x - p.pos[k]), far = Math.hypot(...way) || 1, s = this._between(i['minimum speed'], i['maximum speed']); p.vel = way.map((x) => x / far * s); p.life = far / s; break; }
      case 'remap initial scalar': case 'remap scalar to vector': { // here only of when it was born, field 8
        const a = i['emitter lifetime start time (seconds)'], b = i['emitter lifetime end time (seconds)'], of = i['output is scalar of initial random range']; if (i['input field'] === 3) { const v = mix(i['output minimum'], i['output maximum'], span(p.r0, i['input minimum'], i['input maximum'])); if (i['output field'] === 7) p.a0 = of ? p.a0 * v : v; break; } if (i['input field'] !== 8 || (a >= 0 && b >= 0 && a !== b && (born < a || born > b))) break;
        const t = span(born, i['input minimum'], i['input maximum']), lo = i['output minimum'], hi = i['output maximum'], f = i['output field'];
        if (i.fn === 'remap scalar to vector') { if (f === 0) { const v = lo.map((x, k) => mix(x, hi[k], t)), w = i['use local system'] ? turn(v) : v; p.pos = o.map((x, k) => x + w[k]); } break; }
        const v = mix(lo, hi, t); if (f === 1) p.life = v; else if (f === 3) p.r0 = of ? p.r0 * v : v; else if (f === 7) p.a0 = of ? p.a0 * v : v; else if (f === 10) p.trail = v; break; }
      case 'lifetime from sequence': p.fromSeq = i['Frames Per Second']; break;
      case 'Position Along Path Sequential': { const n = i['particles to map from start to end'], t = ((this.path = (this.path || 0) + 1) - 1) % n / Math.max(1, n - 1), e = c.end || o; p.pos = o.map((x, k) => mix(x, e[k], t)); break; }
      case 'Remap Initial Distance to Control Point to Scalar': { const v = mix(i['output minimum'], i['output maximum'], span(Math.hypot(...p.pos.map((x, k) => x - o[k])), i['distance minimum'], i['distance maximum'])); if (i['output field'] === 3) p.r0 = v; else if (i['output field'] === 7) p.a0 = v; break; }
      case 'Remap Noise to Scalar': { const v = this._between(i['output minimum'], i['output maximum']); if (i['output field'] === 3) p.r0 = v; else if (i['output field'] === 4) p.rot = v * 180 / Math.PI; else if (i['output field'] === 7) p.a0 = v; break; } // the noise itself is not told: any value between
      case 'Position Modify Warp Random': { const w = any(i['warp min'], i['warp max']), v = p.pos.map((x, k) => x - o[k]), a = [c.f, c.l, c.u].map((x, k) => (x[0] * v[0] + x[1] * v[1] + x[2] * v[2]) * w[k]); p.pos = turn(a).map((x, k) => x + o[k]); break; }
      case 'Velocity Noise': { const v = any(i['output minimum'], i['output maximum']); p.vel = (i['Apply Velocity in Local Space (0/1)'] ? turn(v) : v).map((x, k) => x + p.vel[k]); break; }
      case 'Velocity Random': { const s = this._between(i.speed_min || 0, i.speed_max || 0), v = turn(any(i.speed_in_local_coordinate_system_min || [0, 0, 0], i.speed_in_local_coordinate_system_max || [0, 0, 0])), w = unitOf(any([-1, -1, -1], [1, 1, 1])); p.vel = p.vel.map((x, k) => x + v[k] + w[k] * s); break; }
      case 'Lifetime Pre-Age Noise': p.age0 = this._between(i['start age minimum'] || 0, i['start age maximum'] ?? 1); break;
      case 'Rotation Yaw Flip Random': p.flip = this.rnd() < i['Flip Percentage']; break;
      case 'Trail Length Random': p.trail = this._between(i.length_min, i.length_max, i.length_random_exponent); break;
    }
    if (p.fromSeq && this.env.frames) p.life = this.env.frames(d.material, p.seq) / p.fromSeq || p.life;
    if (p.age0) p.age += p.age0 * p.life;
    if (ago > 0) p.pos = p.pos.map((x, k) => x + p.vel[k] * ago);
    this.list.push(p);
  }
  _fly(dt, moved) {
    const d = this.def, { move, stuck, basic, follow, near, slow, wall: solid } = planOf(d), c = this.cp, old = this.held || c, swung = stuck && stuck['lock rotation'] && old !== c, wall = this.env.ray && solid, keep = move ? (1 - move.drag) ** (dt * 30) : 1; // drag: how much is lost in a thirtieth of a second
    this.list = this.list.filter((p) => (p.age += dt) < p.life);
    for (const p of this.list) {
      if (basic) p.rot += p.spin * dt;
      if (stuck) { // goes along with what it hangs on, for so much of its life
        if (p.hold === undefined) p.hold = [this._between(stuck.start_fadeout_min, stuck.start_fadeout_max), this._between(stuck.end_fadeout_min, stuck.end_fadeout_max)];
        const t = p.age / p.life, h = t < p.hold[0] ? 1 : 1 - span(t, p.hold[0], p.hold[1]); for (let k = 0; k < 3; k++) p.pos[k] += moved[k] * h;
        if (swung) { const turn = (v) => { const a = [old.f, old.l, old.u].map((x) => x[0] * v[0] + x[1] * v[1] + x[2] * v[2]); return [0, 1, 2].map((k) => c.f[k] * a[0] + c.l[k] * a[1] + c.u[k] * a[2]); }, r = turn(p.pos.map((x, k) => x - c.pos[k])); p.pos = r.map((x, k) => x + c.pos[k]); p.vel = turn(p.vel); }
      }
      if (follow && p.lead) { // with its point, and nearer to it at so many units a second. How the game does it is not public: after the names of the parts
        const q = p.lead.at, w = q.map((x, k) => x - p.led[k]); p.led = q.slice(); for (let k = 0; k < 3; k++) p.pos[k] += w[k];
        const v = q.map((x, k) => x - p.pos[k]), l = Math.hypot(...v), n = Math.min(l, (follow['catch up speed'] || 0) * dt); if (l > 1e-3 && n > 0) p.pos = p.pos.map((x, k) => x + v[k] / l * n);
      }
      if (slow && Math.hypot(...p.vel) < (slow['minimum velocity'] ?? 1)) p.age = p.life;
      if (near) { const m = c.pos, v = p.pos.map((x, k) => x - m[k]), l = Math.hypot(...v), to = Math.max(near['minimum distance'] || 0, Math.min(near['maximum distance'] ?? 100, l)); if (l > 1e-3 && to !== l) p.pos = v.map((x, k) => m[k] + x / l * to); }
      if (!move) continue;
      const v = p.vel;
      for (let k = 0; k < 3; k++) { let a = move.gravity[k]; for (const f of d.forces) if (f.fn === 'random force') a += this._between(f['min force'][k], f['max force'][k]); else if (f.fn === 'time varying force') a += mix((f['starting force'] || NONE)[k], (f['ending force'] || NONE)[k], span(this.time, f['time to start transition'] || 0, f['time to end transition'] || 10)); v[k] = v[k] * keep + a * dt; }
      if (!wall) { p.pos[0] += v[0] * dt; p.pos[1] += v[1] * dt; p.pos[2] += v[2] * dt; continue; }
      const to = p.pos.map((x, k) => x + v[k] * dt), t = Math.hypot(v[0], v[1], v[2]) > 1 ? this.env.ray(p.pos, to) : null;
      if (t && t.fraction < 1 && !t.startSolid) { const n = t.normal, c = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; for (let k = 0; k < 3; k++) { p.pos[k] += (to[k] - p.pos[k]) * t.fraction + n[k] * 0.05; v[k] = (v[k] - n[k] * c) * (wall['amount of slide'] ?? 0) - n[k] * c * (wall['amount of bounce'] ?? 0); } }
      else p.pos = to;
    }
  }
}
// what changes with age (t: 0 when born, 1 at the end)
const LOOKS = {
  'Radius Scale': (o, p, t) => { let k = span(t, o.start_time, o.end_time); if (o.end_time > 1) k = clamp((t - o.start_time) / (o.end_time - o.start_time)); if (o.ease_in_and_out) k = spline(k); p.radius *= mix(o.radius_start_scale, o.radius_end_scale, bias(k, o.scale_bias)); },
  'Alpha Fade and Decay': (o, p, t) => { if (t < o.end_fade_in_time) p.alpha *= mix(o.start_alpha, 1, spline(span(t, o.start_fade_in_time, o.end_fade_in_time))); else if (t > o.start_fade_out_time) p.alpha *= mix(1, o.end_alpha, spline(span(t, o.start_fade_out_time, o.end_fade_out_time))); },
  'Alpha Fade and Decay for Tracers': (o, p, t) => LOOKS['Alpha Fade and Decay'](o, p, t),
  'Alpha Fade Out Simple': (o, p, t) => { const k = o['proportional fade out time'] ?? 0.25; if (1 - t < k) p.alpha *= spline((1 - t) / k); },
  'Oscillate Vector': (o, p, t, dt, s) => { // of the place
    p.sway ??= [0, 1, 2].map((k) => [s._between((o['oscillation rate min'] || NONE)[k], (o['oscillation rate max'] || NONE)[k]), s._between((o['oscillation frequency min'] || ONES)[k], (o['oscillation frequency max'] || ONES)[k])]);
    p.pos = p.pos.map((x, k) => x + Math.sin(Math.PI * ((o['oscillation multiplier'] ?? 2) * p.sway[k][1] * ((o['proportional 0/1'] ?? true) ? t : p.age) + (o['oscillation start phase'] ?? 0.5))) * p.sway[k][0] * dt);
  },
  'Color Fade': (o, p, t) => { let k = span(t, o.fade_start_time, o.fade_end_time); if (o.ease_in_and_out) k = spline(k); p.color = p.color.map((x, j) => mix(x, o.color_fade[j] / 255, k)); },
  'Alpha Fade In Random': (o, p, t, dt, s) => { p.grow ??= s._between(o['fade in time min'], o['fade in time max']); p.alpha *= spline(span(o['proportional 0/1'] ? t : p.age, 0, p.grow)); },
  'Alpha Fade Out Random': (o, p, t, dt, s) => { p.wane ??= s._between(o['fade out time min'], o['fade out time max']); const k = o['proportional 0/1'] ? 1 - t : p.life - p.age; if (k < p.wane) p.alpha *= spline(clamp(k / p.wane)); },
  'Remap Scalar': (o, p) => { if (o['input field'] === 3 && o['output field'] === 10) p.trail = mix(o['output minimum'], o['output maximum'], span(p.radius, o['input minimum'], o['input maximum'])); },
  'Remap Distance to Control Point to Scalar': (o, p, t, dt, s) => { // here only of the size (field 3)
    if (o['output field'] !== 3) return; const v = mix(o['output minimum'], o['output maximum'], span(Math.hypot(...p.pos.map((x, k) => x - s.cp.pos[k])), o['distance minimum'], o['distance maximum'])); p.radius = p.r0 * v; },
  'Remap Distance to Control Point to Vector': (o, p, t, dt, s) => { // here only of the colour (field 6)
    if (o['output field'] !== 6) return; const v = span(Math.hypot(...p.pos.map((x, k) => x - s.cp.pos[k])), o['distance minimum'], o['distance maximum']); p.color = o['output minimum'].map((x, k) => mix(x, o['output maximum'][k], v)); },
  'Rotation Spin Roll': (o, p, t, dt) => { p.rot += o.spin_rate_degrees * dt; },
  'Oscillate Scalar': (o, p, t, dt, s) => { // here only of the rotation (field 4), in radians
    if (o['oscillation field'] !== 4) return; if (p.osc === undefined) p.osc = [s._between(o['oscillation rate min'], o['oscillation rate max']), s._between(o['oscillation frequency min'], o['oscillation frequency max'])];
    p.rot += Math.sin(Math.PI * (o['oscillation multiplier'] * p.osc[1] * (o['proportional 0/1'] ? t : p.age) + o['oscillation start phase'])) * p.osc[0] * dt * 180 / Math.PI; },
};
// what the file leaves out of these
const FADE = { start_alpha: 1, end_alpha: 0, start_fade_in_time: 0, end_fade_in_time: 0.5, start_fade_out_time: 0.5, end_fade_out_time: 1 }, USUAL = { 'Alpha Fade and Decay': FADE, 'Alpha Fade and Decay for Tracers': FADE,
  'Oscillate Scalar': { 'oscillation field': 7, 'oscillation rate min': 0, 'oscillation rate max': 0, 'oscillation frequency min': 1, 'oscillation frequency max': 1, 'oscillation multiplier': 2, 'oscillation start phase': 0.5, 'proportional 0/1': true } };
// a definition's parts, looked up once: a gun held down has hundreds of systems about, each moved every frame
const PLANS = new WeakMap();
function planOf(d) {
  let q = PLANS.get(d); if (q) return q; const op = (n) => d.operators.find((o) => o.fn === n), con = (n) => d.constraints.find((o) => o.fn === n);
  q = { move: op('Movement Basic'), stuck: op('Movement Lock to Control Point'), basic: !!op('Rotation Basic'), follow: op('Movement Follow CP'), slow: op('Lifespan Minimum Velocity Decay'), wall: con('Collision via traces'), near: con('Constrain distance to control point'),
    looks: d.operators.filter((o) => LOOKS[o.fn]).map((o) => [LOOKS[o.fn], USUAL[o.fn] ? { ...USUAL[o.fn], ...o } : o]) };
  PLANS.set(d, q); return q;
}
const KNOWN = new Set([...Object.keys(LOOKS), ...PLACES, 'Assign target CP', 'Lifetime From Control Point Life Time', 'Movement Follow CP', 'Set Control Point Positions', 'Remap Initial Distance to Control Point to Scalar', 'Remap Noise to Scalar', 'Position Modify Warp Random', 'Velocity Noise', 'Velocity Random', 'Lifetime Pre-Age Noise', 'Lifespan Minimum Velocity Decay', 'Constrain distance to control point', 'time varying force', 'Rotation Yaw Random', 'Sequence Two Random', "Set Control Point To Particles' Center", 'lifetime from sequence', 'Rotation Yaw Flip Random', 'remap initial scalar', 'remap scalar to vector', 'Lifespan Decay', 'Movement Basic', 'Movement Lock to Control Point', 'Rotation Basic', 'Rotation Random', 'Rotation Speed Random', 'Lifetime Random', 'Radius Random', 'Alpha Random', 'Color Random', 'Sequence Random', 'Trail Length Random', 'emit_instantaneously', 'emit_continuously', 'random force', 'Collision via traces']);
const NAMES = new Map([...KNOWN].map((n) => [n.toLowerCase(), n]));
/** a control point that looks along f (VectorAngles, AngleVectors) */
export function lookingAt(pos, f) { const h = Math.hypot(f[0], f[1]), l = h < 1e-4 ? [0, 1, 0] : [-f[1] / h, f[0] / h, 0]; return { pos, f, l, u: [f[1] * l[2] - f[2] * l[1], f[2] * l[0] - f[0] * l[2], f[0] * l[1] - f[1] * l[0]] }; }
