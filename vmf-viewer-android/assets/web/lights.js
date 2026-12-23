// Light beams and glows (빛줄기, 빛 번짐): point_spotlight, env_sprite, env_lightglow, env_sun, by the rules of the public SDK
// (point_spotlight.cpp, view_beams.cpp DrawBeamWithHalo, c_sprite.cpp StandardGlowBlend, c_lightglow.cpp, c_sun.h),
// written anew. This works out what each shows from where the eye is; app.js draws it. No DOM, no three.js.
const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const remap = (x, a, b, c, d) => c + (d - c) * clamp((x - a) / (b - a || 1e-6));
const rgb = (v) => { const a = String(v ?? '255 255 255').trim().split(/\s+/).map(Number); return [0, 1, 2].map((i) => (Number.isFinite(a[i]) ? clamp(a[i] / 255) : 1)); };
const D = Math.PI / 180, dir = (a) => [Math.cos(a[0] * D) * Math.cos(a[1] * D), Math.cos(a[0] * D) * Math.sin(a[1] * D), -Math.sin(a[0] * D)];
const texName = (v) => String(v || '').toLowerCase().replace(/\\/g, '/').replace(/^\/+/, '').replace(/^materials\//, '').replace(/\.(vmt|spr)$/, '');
export const BEAM_TEX = 'sprites/glow_test02', HALO_TEX = 'sprites/light_glow03', GLOW_TEX = 'sprites/light_glow02_add_noz';
const FADE = 0.125; // s for a glow to come up or go when something passes before it (pixel visibility)

function light(e) {
  const kv = e.kv, named = !!e.name, at = { e, pos: e.origin, color: rgb(kv.rendercolor), vis: 0, seen: false, next: 0 };
  switch (e.cls) {
    case 'point_spotlight': {
      let len = num(kv.spotlightlength, 0), width = num(kv.spotlightwidth, 0);
      if (len <= 0) len = 500;
      if (width <= 0) width = 10;
      return { ...at, kind: 'beam', tex: BEAM_TEX, on: (num(kv.spawnflags, 0) & 1) !== 0, len, width: Math.min(102.3, width), dir: dir(e.angles || [0, 0, 0]), through: num(kv.ignoresolid, 0) !== 0, proxy: 2, end: null };
    }
    case 'env_sprite': case 'env_glow': {
      const mode = num(kv.rendermode, 0), tex = texName(kv.model);
      if (!tex) return null;
      return { ...at, kind: 'sprite', tex, mode, fx: num(kv.renderfx, 0), alpha: clamp(num(kv.renderamt, 255) / 255), scale: num(kv.scale, 1) || 1, roll: (e.angles || [0, 0, 0])[2] || 0, on: !named || (num(kv.spawnflags, 0) & 1) !== 0, proxy: num(kv.glowproxysize, 2) };
    }
    case 'env_lightglow':
      return { ...at, kind: 'glow', tex: GLOW_TEX, on: true, w: num(kv.horizontalglowsize, 0), h: num(kv.verticalglowsize, 0), min: num(kv.mindist, 0), max: num(kv.maxdist, 0), outer: num(kv.outermaxdist, 0), dir: (num(kv.spawnflags, 0) & 1) ? dir(e.angles || [0, 0, 0]) : null, proxy: num(kv.glowproxysize, 2) };
    case 'env_sun': {
      const top = Math.max(...at.color), main = kv.rendercolor && top > 0 ? at.color.map((x) => x / top) : [1, 1, 1], over = kv.overlaycolor ? rgb(kv.overlaycolor) : null, size = num(kv.size, 16);
      return { ...at, kind: 'sun', tex: texName(kv.material) || GLOW_TEX, tex2: texName(kv.overlaymaterial) || GLOW_TEX, on: true, color: main, over: over && Math.max(...over) > 0 ? over : main, size, overSize: num(kv.overlaysize, -1) < 0 ? size : num(kv.overlaysize, size), to: null };
    }
  }
  return null;
}
/** the materials a map's lights are drawn with */
export function lightTextures(ents) {
  const out = new Set();
  for (const e of ents) { const l = light(e); if (l) { out.add(l.tex); if (l.tex2) out.add(l.tex2); if (l.kind === 'beam') out.add(HALO_TEX); } }
  return [...out];
}

export class MapLights {
  constructor(ents) {
    const byName = new Map();
    for (const e of ents) if (e.name && !byName.has(e.name)) byName.set(e.name, e);
    this.list = []; this.of = new Map();
    for (const e of ents) {
      const l = light(e);
      if (!l) continue;
      if (l.kind === 'sun') { // where it stands: by its angles, or away from the entity it aims at
        const kv = e.kv, t = byName.get(String(kv.target || '').toLowerCase());
        if (num(kv.use_angles, 0)) { const yaw = num(kv.angle, 0) || (e.angles || [0, 0, 0])[1], pitch = num(kv.pitch, 0) || (e.angles || [0, 0, 0])[0]; l.to = [-Math.cos(yaw * D) * Math.cos(pitch * D), -Math.sin(yaw * D) * Math.cos(pitch * D), -Math.sin(pitch * D)]; }
        else if (t) { const v = [0, 1, 2].map((k) => e.origin[k] - t.origin[k]), n = Math.hypot(...v) || 1; l.to = v.map((x) => x / n); }
        else l.to = [0, 0, 1];
      }
      l.phase = (this.list.length * 7 % 16) / 160;
      this.list.push(l); this.of.set(e, l);
    }
  }
  input(e, input, param) {
    const l = this.of.get(e);
    if (!l) return;
    if (l.kind === 'beam') { if (input === 'lighton') l.on = true; else if (input === 'lightoff') l.on = false; }
    else if (l.kind === 'sprite') { if (input === 'showsprite') l.on = true; else if (input === 'hidesprite') l.on = false; else if (input === 'togglesprite') l.on = !l.on; }
    else if (l.kind === 'sun') { if (input === 'turnon') l.on = true; else if (input === 'turnoff') l.on = false; else if (input === 'setcolor') l.color = rgb(param); }
    else if (input === 'color') l.color = rgb(param);
  }
  /**
   * What to draw now. eye, fwd: the view; now, dt: seconds; ray(a, b, sky) -> how far of the way from a to b is clear (0..1;
   * sky: the sky counts as clear); move(e, p) -> p moved along with what e is attached to; draw(item): { tex, beam: [from, to, halfWidth] }
   * or { tex, at, half: [w, h] or scale (of the texture's own size), roll }, color, over (drawn over everything).
   */
  each(eye, fwd, now, dt, ray, move, draw, shown = () => true) {
    for (const l of this.list) {
      if (!shown(l)) continue;
      if (!l.on || !l.e.alive) { l.vis = 0; l.seen = false; l.next = 0; continue; }
      if (l.kind === 'sun') {
        const dot = l.to[0] * fwd[0] + l.to[1] * fwd[1] + l.to[2] * fwd[2];
        const vis = dot > 0.3 ? this._sight(l, now, dt, () => ray(eye, eye.map((x, k) => x + l.to[k] * 30000), true) >= 1) : 0;
        if (!(vis > 0)) continue;
        const at = eye.map((x, k) => x + l.to[k] * 100), k = 0.75 * clamp((dot - 0.9) / 0.1);
        draw({ tex: l.tex, at, half: [l.size, l.size], color: l.color.map((c) => c * vis), over: true });
        if (k > 0) draw({ tex: l.tex2, at, half: [l.overSize * 6, l.overSize * 6], color: l.over.map((c) => c * vis * k), over: true });
        continue;
      }
      const pos = move(l.e, l.pos), d = [0, 1, 2].map((k) => pos[k] - eye[k]), dist = Math.hypot(...d) || 1e-3, ahead = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
      const inView = ahead > dist * (dist < 300 ? 0 : 0.3); // off to the side of any screen: nothing to look for
      // clear up to the glow's own size: they sit inside the lamp they belong to
      const sight = () => this._sight(l, now, dt, () => { const near = Math.max(0, dist - Math.max(2, l.proxy) - 4) / dist; return ray(eye, d.map((x, k) => eye[k] + x * near), false, pos) >= 1; }, dist);
      if (l.kind === 'beam') {
        const attached = pos !== l.pos;
        if (!l.end || attached) {
          const to = attached ? move(l.e, l.pos.map((x, k) => x + l.dir[k] * l.len * 2)) : pos.map((x, k) => x + l.dir[k] * l.len * 2), f = l.through ? 1 : ray(pos, to, false, null);
          l.end = pos.map((x, k) => x + (to[k] - x) * f);
        }
        const v = l.end.map((x, k) => x - pos[k]), n = Math.hypot(...v);
        if (n < 0.1 || (ahead < -l.width && ahead + v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2] < -l.width)) { l.vis = 0; l.next = 0; continue; } // all of it behind the eye
        const u = v.map((x) => x / n), out = -(d[0] * u[0] + d[1] * u[1] + d[2] * u[2]), line = Math.sqrt(Math.max(0, dist * dist - out * out)), far = l.width * 4;
        const k = 64 / 255 * (line < far ? clamp((line - l.width) / (far - l.width)) : 1); // it thins out as one steps into it
        if (k > 0) draw({ tex: BEAM_TEX, beam: [pos, l.end, l.width], color: l.color.map((c) => c * k) });
        const face = Math.max(0, out / dist * 2); // the lamp itself: only from its front
        if (face > 0 && inView) {
          const vis = sight();
          if (vis > 0) { const s = 60 * remap(line, far, l.width * 0.5, 1, 2), f = Math.min(1, face * face) * vis; draw({ tex: HALO_TEX, at: pos, half: [s, s], color: l.color.map((c) => c * f), over: true }); }
        } else l.vis = 0;
        continue;
      }
      if (!inView) { l.vis = 0; l.next = 0; continue; }
      if (l.kind === 'glow') {
        let k = l.outer > l.max && dist > l.max ? remap(dist, l.max, l.outer, 1, 0) : remap(dist, l.min, l.max, 0, 1);
        if (l.dir && -(d[0] * l.dir[0] + d[1] * l.dir[1] + d[2] * l.dir[2]) < 0) k = 0;
        if (!(k > 0.004)) { l.vis = 0; l.next = 0; continue; }
        k *= sight();
        if (k > 0.004) draw({ tex: l.tex, at: pos, half: [l.w * dist / 100, l.h * dist / 100], color: l.color.map((c) => c * k), over: true }); // as big on the screen from anywhere
        continue;
      }
      // sprites. 3 glow and 9 world glow: seen whole or not at all, fainter past 1200; the rest stand in the world
      if (l.mode === 3 || l.mode === 9) {
        const far = l.fx === 14 ? l.alpha : Math.min(1, 1440000 / (dist * dist));
        if (!(far * l.alpha > 0.004)) { l.vis = 0; l.next = 0; continue; }
        const k = far * l.alpha * sight();
        if (k > 0.004) draw({ tex: l.tex, at: pos, scale: l.scale * (l.mode === 3 && l.fx !== 14 ? dist / 200 : 1), roll: l.roll, color: l.color.map((c) => c * k), over: true });
      } else if (l.mode === 5 || l.mode === 7 || l.mode === 8) draw({ tex: l.tex, at: pos, scale: l.scale, roll: l.roll, color: l.color.map((c) => c * l.alpha) });
      // modes 0, 1, 2, 4 are signs and pictures, not light: a few event maps, left out
    }
  }
  // looked at ten times a second (far ones four times), each in its own turn; the first look counts at once
  _sight(l, now, dt, look, far = 0) {
    if (now >= l.next) { const first = l.next === 0; l.seen = look(); l.next = now + (far > 1500 ? 0.25 : 0.1) + l.phase * (first ? 1 : 0); if (first) l.vis = l.seen ? 1 : 0; }
    l.vis = l.seen ? Math.min(1, l.vis + dt / FADE) : Math.max(0, l.vis - dt / FADE);
    return l.vis;
  }
}
