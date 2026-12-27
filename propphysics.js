// Loose props (barrels, chairs, boxes) that move: a running player shoves them, they fall over, roll and come to rest.
// The shove is the public SDK's (obstacle_pushaway.cpp PerformObstaclePushaway, 20 times a second as sdk_shareddefs.h has it), the weights
// and shapes are the models' own .phy. The game's physics engine is not public: cannon-es stands in for it, so how one rolls is close, not the same.
import * as C from './cannon.min.js';
import { brushPolys } from './vmf.js';

const U = 0.0254, STEP = 1 / 66.67, EVERY = 1 / 20; // the solver works in metres
const FORCE = 30000, MOST = 1000, MIN_SPEED = 75, REACH = 3; // sv_pushaway_force, _max_force, _min_player_speed; how far past the player's box
const FRICTION = 0.8 * 0.8, BOUNCE = 0.1 * 0.2; // surfaceproperties.txt: nearly everything has 0.8; both sides multiply
const FLOATS = /wood|plastic|cardboard|paper|rubber_?tire|foam/; // lighter than water by their density there
const mulT = (R, v) => [0, 1, 2].map((k) => R[k * 3] * v[0] + R[k * 3 + 1] * v[1] + R[k * 3 + 2] * v[2]);
const quatOf = (R) => { const q = new C.Quaternion(), t = R[0] + R[4] + R[8]; // row-major matrix
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q.set((R[7] - R[5]) / s, (R[2] - R[6]) / s, (R[3] - R[1]) / s, s / 4); }
  else if (R[0] > R[4] && R[0] > R[8]) { const s = Math.sqrt(1 + R[0] - R[4] - R[8]) * 2; q.set(s / 4, (R[1] + R[3]) / s, (R[2] + R[6]) / s, (R[7] - R[5]) / s); }
  else if (R[4] > R[8]) { const s = Math.sqrt(1 + R[4] - R[0] - R[8]) * 2; q.set((R[1] + R[3]) / s, s / 4, (R[5] + R[7]) / s, (R[2] - R[6]) / s); }
  else { const s = Math.sqrt(1 + R[8] - R[0] - R[4]) * 2; q.set((R[2] + R[6]) / s, (R[5] + R[7]) / s, s / 4, (R[3] - R[1]) / s); }
  q.normalize(); return q; };
const matOf = ({ x, y, z, w }) => [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
/** polygons ({ poly: [points], n }) around a convex solid -> a shape, its corners moved by -at and scaled to metres */
function shapeOf(polys, at) {
  const verts = [], faces = [], normals = [];
  const id = (p) => { let i = verts.findIndex((q) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) < 0.05); if (i < 0) i = verts.push(p) - 1; return i; };
  for (const { poly, n } of polys) {
    const f = poly.map(id).filter((x, i, a) => x !== a[(i + 1) % a.length]); if (new Set(f).size < 3 || new Set(f).size !== f.length) continue;
    let a = [0, 0, 0]; const p0 = verts[f[0]];
    for (let i = 1; i < f.length - 1; i++) { const u = verts[f[i]].map((x, k) => x - p0[k]), v = verts[f[i + 1]].map((x, k) => x - p0[k]); a = [a[0] + u[1] * v[2] - u[2] * v[1], a[1] + u[2] * v[0] - u[0] * v[2], a[2] + u[0] * v[1] - u[1] * v[0]]; }
    if (Math.hypot(...a) < 1e-3) continue;
    if (a[0] * n[0] + a[1] * n[1] + a[2] * n[2] < 0) f.reverse();
    faces.push(f); normals.push(new C.Vec3(...n));
  }
  return faces.length < 4 ? null : new C.ConvexPolyhedron({ vertices: verts.map((v) => new C.Vec3(...v.map((x, k) => (x - at[k]) * U))), faces, normals });
}
/** the corners of a hull on each of its planes, in order round it */
function hullPolys({ points, planes }) {
  return planes.map(({ n, d }) => {
    const on = points.filter((p) => Math.abs(p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - d) < 0.12), c = [0, 1, 2].map((k) => on.reduce((s, p) => s + p[k], 0) / on.length);
    const a = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], u = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]], v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const ang = (p) => Math.atan2([0, 1, 2].reduce((s, k) => s + (p[k] - c[k]) * v[k], 0), [0, 1, 2].reduce((s, k) => s + (p[k] - c[k]) * u[k], 0));
    return { n, poly: on.sort((x, y) => ang(x) - ang(y)) };
  }).filter((f) => f.poly.length > 2);
}
/** the middle of the matter in some hulls */
function middle(hulls) {
  let V = 0; const m = [0, 0, 0];
  for (const h of hulls) for (const { poly, n } of hullPolys(h)) for (let i = 1; i < poly.length - 1; i++) {
    let [a, b, c] = [poly[0], poly[i], poly[i + 1]];
    let v = (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]); if ((u[1] * w[2] - u[2] * w[1]) * n[0] + (u[2] * w[0] - u[0] * w[2]) * n[1] + (u[0] * w[1] - u[1] * w[0]) * n[2] < 0) v = -v;
    V += v; for (let k = 0; k < 3; k++) m[k] += v * (a[k] + b[k] + c[k]) / 4;
  }
  const pts = hulls.flatMap((h) => h.points);
  return V > 1 ? m.map((x) => x / V) : [0, 1, 2].map((k) => (Math.min(...pts.map((p) => p[k])) + Math.max(...pts.map((p) => p[k]))) / 2);
}

export class PropPhysics {
  /** loose: bsp.js looseProps; world: CollisionWorld of the map; bodies(): brush entities; wet(point); shown(prop index) */
  constructor(loose, { world, bodies = () => [], wet = () => false, shown = () => true, gravity = 800, knock = null, tight = false }) { // knock(list, seconds): what hit what (hits.js)
    Object.assign(this, { tight, world, bodies, wet, shown, gravity, knock, time: 0, acc: 0, next: 0, moved: new Set(), statics: new Map(), brushes: new Map() });
    const w = this.w = new C.World({ gravity: new C.Vec3(0, 0, -gravity * U), allowSleep: true });
    // which pairs touched: by name. Cannon's usual table has a place for every pair of bodies and is wiped each step, which with the fine ground
    // of CS:GO's Inferno took seconds
    w.collisionMatrix = new C.ObjectCollisionMatrix(); w.collisionMatrixPrevious = new C.ObjectCollisionMatrix();
    w.solver.iterations = 14; w.defaultContactMaterial.friction = FRICTION; w.defaultContactMaterial.restitution = BOUNCE;
    w.defaultContactMaterial.contactEquationStiffness = 5e7; w.defaultContactMaterial.contactEquationRelaxation = 4;
    this.items = loose.map((l) => { const it = { ...l, R: l.R.slice(), o: l.o.slice(), body: null }; this._box(it); return it; });
  }
  _box(it) { // where its box is now
    const R = it.R; it.wmin = []; it.wmax = []; it.c = [];
    for (let k = 0; k < 3; k++) { let c = it.o[k], h = 0; for (let j = 0; j < 3; j++) { c += R[k * 3 + j] * (it.min[j] + it.max[j]) / 2; h += Math.abs(R[k * 3 + j]) * (it.max[j] - it.min[j]) / 2; } it.c.push(c); it.wmin.push(c - h); it.wmax.push(c + h); }
  }
  _wakeable(it) { // its body, asleep where it stands
    if (it.body) return it.body;
    it.com = it.com || middle(it.hulls);
    const b = new C.Body({ mass: it.fixed ? 0 : it.mass, type: it.fixed ? C.Body.STATIC : C.Body.DYNAMIC, linearDamping: 0.01, angularDamping: 0.05, sleepSpeedLimit: 0.12, sleepTimeLimit: 0.5,
      collisionFilterGroup: it.debris ? 2 : 1, collisionFilterMask: it.debris ? 1 : 3 }); // debris falls through other debris
    for (const h of it.hulls) { const s = shapeOf(hullPolys(h), it.com); if (s) b.addShape(s); }
    if (!b.shapes.length) { it.dead = true; return null; }
    const p = mulT(it.R, it.com).map((x, k) => (x + it.o[k]) * U); b.position.set(...p); b.quaternion.copy(quatOf(it.R));
    // as heavy to turn as a box of its size
    const s = [0, 1, 2].map((k) => ((it.max[k] - it.min[k]) * U) ** 2), I = [s[1] + s[2], s[0] + s[2], s[0] + s[1]].map((x) => Math.max(1e-4, x * it.mass / 12));
    if (!it.fixed) { b.updateMassProperties = () => { b.invMass = 1 / b.mass; b.inertia.set(...I); b.invInertia.set(1 / I[0], 1 / I[1], 1 / I[2]); }; b.updateMassProperties(); b.updateInertiaWorld(true); }
    b.item = it; it.body = b; this.w.addBody(b); if (!it.fixed) b.sleep();
    return b;
  }
  /** the player's box (centre, half size) and speed over the ground: what it touches is shoved away from it */
  push(c, h, speed) {
    for (const it of this.items) {
      if (!it.push || it.dead || it.fixed || [0, 1, 2].some((k) => c[k] + h[k] + REACH <= it.wmin[k] || c[k] - h[k] - REACH >= it.wmax[k])) continue;
      if ((it.push === 1 && speed < MIN_SPEED) || !this.shown(it.prop)) continue; // a slow player only bounces off, to duck behind it
      const b = this._wakeable(it); if (!b) continue;
      const dx = it.c[0] - c[0], dy = it.c[1] - c[1], d = Math.hypot(dx, dy) || 1, f = Math.min(MOST, FORCE / Math.max(1, d)) * U;
      b.wakeUp(); it.now = null;
      b.applyImpulse(new C.Vec3(dx / d * f, dy / d * f, 0), new C.Vec3(...c.map((x) => x * U)).vsub(b.position));
    }
  }
  /** struck at a point: an impulse in kg inches a second */
  hit(it, at, force) {
    if (it.dead || it.fixed) return; const b = this._wakeable(it); if (!b) return;
    b.wakeUp(); it.now = null; b.applyImpulse(new C.Vec3(...force.map((x) => x * U)), new C.Vec3(...at.map((x) => x * U)).vsub(b.position));
  }
  get awake() { return this.w.bodies.filter((b) => b.item && !b.item.fixed && b.sleepState !== C.Body.SLEEPING); }
  _around(list) { // what the moving ones may touch: the map, brush entities, other props
    const need = new Set();
    for (const b of list) {
      const it = b.item, v = b.velocity.length() / U * 0.1, mn = it.wmin.map((x) => x - 12 - v), mx = it.wmax.map((x) => x + 12 + v), far = v * (1 - STEP * 2 / 0.1); // far: past what it can reach in two steps
      this.world.query(mn, mx, (br) => {
        if (br.flags & 2) return; // ground the mapper let loose things through
        if (br.k === 'clip') return;
        // the ground comes in thousands of small pieces: only the ones it can reach by the next time this is asked
        // (tight: the walls too. CS:S goes on as it was, since the order things are taken in changes how they tumble)
        if ((this.tight || br.k === 'disp') && far > 0 && [0, 1, 2].some((k) => br.max[k] < mn[k] + far || br.min[k] > mx[k] - far)) return;
        need.add(br);
        if (!this.statics.has(br)) this.statics.set(br, this._solid(brushPolys(br), [0, 1, 2].map((k) => (br.min[k] + br.max[k]) / 2), br));
      });
      for (const e of this.bodies()) {
        if (!e.solid || !e.active || e.kind === 'trigger') continue;
        for (const br of e.brushes) {
          const at = [0, 1, 2].map((k) => e.pivot[k] + e.offset[k]), c = mulT(e.rot, [0, 1, 2].map((k) => (br.min[k] + br.max[k]) / 2 - e.pivot[k])).map((x, k) => x + at[k]), r = Math.hypot(...[0, 1, 2].map((k) => br.max[k] - br.min[k])) / 2;
          if (br.k === 'clip' || [0, 1, 2].some((k) => c[k] + r < mn[k] || c[k] - r > mx[k])) continue;
          need.add(br); if (!this.statics.has(br)) this.statics.set(br, this._solid(brushPolys(br), e.pivot, br));
          const s = this.statics.get(br); if (s) { s.position.set(...at.map((x) => x * U)); s.quaternion.copy(quatOf(e.rot)); s.aabbNeedsUpdate = true; }
        }
      }
      for (const o of this.items) if (o !== it && !o.body && !o.dead && this.shown(o.prop) && [0, 1, 2].every((k) => o.wmin[k] < mx[k] && o.wmax[k] > mn[k])) this._wakeable(o);
    }
    for (const [br, s] of this.statics) if (!need.has(br)) { if (s) this.w.removeBody(s); this.statics.delete(br); }
  }
  /** how fast things came together where they touch: from their speeds before the solver stopped them */
  _knocks(before) {
    const found = new Map(), va = new C.Vec3(), vb = new C.Vec3(), none = [C.Vec3.ZERO, C.Vec3.ZERO];
    for (const c of this.w.contacts) {
      const [v1, w1] = before.get(c.bi) || none, [v2, w2] = before.get(c.bj) || none; if (v1 === C.Vec3.ZERO && v2 === C.Vec3.ZERO) continue;
      w1.cross(c.ri, va); va.vadd(v1, va); w2.cross(c.rj, vb); vb.vadd(v2, vb); va.vsub(vb, va);
      const speed = va.dot(c.ni) / U; if (speed < 20) continue; // ni points from the first to the second
      const id = (b) => (b.item ? b.item.prop : 'world'), pair = [id(c.bi), id(c.bj)].sort().join(), was = found.get(pair); if (was && was.speed >= speed) continue;
      const n = [c.ni.x, c.ni.y, c.ni.z], at = [c.bi.position.x + c.ri.x, c.bi.position.y + c.ri.y, c.bi.position.z + c.ri.z].map((x) => x / U);
      found.set(pair, { pair, speed, at, a: this._matter(c.bi, n), b: this._matter(c.bj, n.map((x) => -x)) });
    }
    if (found.size) this.knock([...found.values()], this.time);
  }
  /** what a body is made of on the side that faces n */
  _matter(b, n) {
    if (b.item) return b.item.surf; const br = b.brush; if (!br) return null; if (!br.surfs) return br.surf || null;
    let best = -2, k = 0; br.planes.forEach((p, i) => { const d = p.n[0] * n[0] + p.n[1] * n[1] + p.n[2] * n[2]; if (d > best) { best = d; k = i; } }); return br.surfs[k];
  }
  _solid(polys, at, brush) { const s = shapeOf(polys, at); if (!s) return null; const b = new C.Body({ type: C.Body.STATIC, mass: 0, collisionFilterGroup: 1, collisionFilterMask: 3 }); b.addShape(s); b.brush = brush; b.position.set(...at.map((x) => x * U)); this.w.addBody(b); return b; }
  /** player: { c, h, speed } when there is one to do the shoving. -> true when something moved */
  update(dt, player) {
    this.acc = Math.min(this.acc + dt, 0.1); let any = false;
    while (this.acc >= STEP) {
      this.acc -= STEP; this.next -= STEP;
      if (this.next <= 0) { this.next = EVERY; if (player) this.push(player.c, player.h, player.speed); }
      const list = this.awake; if (!list.length) continue;
      any = true; this._around(list);
      for (const b of list) {
        const it = b.item, z = b.position.z / U;
        if (this.wet(it.c)) { b.force.z += this.gravity * U * b.mass * (FLOATS.test(it.surf) ? 1.6 : 0.37); b.linearDamping = b.angularDamping = 0.8; } else { b.linearDamping = 0.01; b.angularDamping = 0.05; }
        if (z < this.world.bottom - 512) { b.sleep(); it.dead = true; }
        const v = b.velocity.length(), w = b.angularVelocity.length(); if (v > 50) b.velocity.scale(50 / v, b.velocity); if (w > 30) b.angularVelocity.scale(30 / w, b.angularVelocity);
      }
      const before = this.knock && new Map(list.map((b) => [b, [b.velocity.clone(), b.angularVelocity.clone()]]));
      this.w.step(STEP); this.time += STEP;
      if (before) this._knocks(before);
      for (const b of list) {
        const it = b.item, q = b.quaternion;
        it.was = { m: it.m || [b.position.x / U, b.position.y / U, b.position.z / U], q: it.q || q.clone() }; it.m = [b.position.x / U, b.position.y / U, b.position.z / U]; it.q = q.clone(); it.R = matOf(q);
        const m = mulT(it.R, it.com); it.o = [b.position.x / U - m[0], b.position.y / U - m[1], b.position.z / U - m[2]]; this._box(it); this.moved.add(it);
        // hardly moved in half a second: it lies still, however the solver trembles
        const n = it.now = it.now || { c: it.c, q: it.q, t: 0 }; n.t += STEP;
        if (Math.hypot(...it.c.map((x, k) => x - n.c[k])) > 0.5 || Math.abs(n.q.x * q.x + n.q.y * q.y + n.q.z * q.z + n.q.w * q.w) < 0.99994) it.now = null; else if (n.t > 0.5) { it.now = null; b.sleep(); }
      }
    }
    return any;
  }
}
