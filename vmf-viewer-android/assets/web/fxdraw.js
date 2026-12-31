// Draws particle systems (particles.js) as the game's SpriteCard shader and its sprites and trails do (public spritecard_vsxx.fxc, spritecard_ps2x.fxc,
// common_ps_fxc.h DepthFeathering). The game blends in linear light, the picture here is kept in gamma: so they go into a layer of their own
// first, light and how much of the background is left, which is then laid over the picture. Needs the picture's depth (app.js settle).
import * as THREE from 'three';
import { decodeVtf } from './bsp.js';
import { readMaterial } from './weapons.js';
import { parseSheet, sheetAt } from './pcf.js';
const MOST = 6000, SLOTS = 14, SEQ = { frames: [{ time: 1, uv: [0, 0, 1, 1] }], total: 1, clamp: true };
const slash = (p) => String(p).toLowerCase().replace(/\\/g, '/').replace(/\.vtf$/, '');
const VERTEX = 'attribute vec2 uv2; attribute vec4 tint; attribute vec3 how; attribute vec3 pick; varying vec2 vA; varying vec2 vB; varying vec4 vT; varying vec3 vH; varying float vZ; flat varying vec3 vP; void main() { vA = uv; vB = uv2; vT = vec4(pow(tint.rgb, vec3(2.2)), tint.a); vH = how; vP = pick; vec4 e = viewMatrix * vec4(position, 1.0); vZ = -e.z; gl_Position = projectionMatrix * e; }';
// feathered where it nears what is behind, but not beyond the 192 units the game keeps depth for. many: how many pictures there are to choose from, 0: one of its own
const fragment = (many) => `${many ? `uniform sampler2D maps[${many}];` : 'uniform sampler2D map;'} uniform float bend; uniform sampler2D depth; uniform vec2 size; uniform float near; uniform float far; uniform vec3 expo; varying vec2 vA; varying vec2 vB; varying vec4 vT; varying vec3 vH; varying float vZ; flat varying vec3 vP;
              vec4 pic(vec2 q) { ${many ? `int k = int(vP.x + 0.5); ${Array.from({ length: many }, (_, i) => `if (k == ${i}) return texture2D(maps[${i}], q);`).join(' ')} return vec4(0.0);` : 'return texture2D(map, q);'} }
              void main() { float d = texelFetch(depth, ivec2(gl_FragCoord.xy), 0).r, z = near * far / (far - d * (far - near)); if (vZ > z) discard;
                vec2 over = vP.yz; vec4 t = pic(vA); if (vH.x > 0.0) t = mix(t, pic(vB), vH.x); vec4 c = t * vT; float a = vT.a; if (vH.z > 0.0) a *= clamp(max(smoothstep(0.75, 1.0, z / 192.0), (z - vZ) / vH.z), 0.0, 1.0); c.a = t.a * a;
                if (bend != 0.0) { gl_FragColor = vec4((t.xy * 2.0 - 1.0) * vec2(bend, -bend) * c.a, 0.0, 0.0); return; } // Refract: how far off the picture behind is taken
                if (c.a <= 0.01 && over.y == 0.0) discard; vec3 l = c.rgb * over.x; // $addself: part of it is light on top, however thin it is
                gl_FragColor = vec4((l * c.a + over.x * over.y * a * l * c.a) * expo.x, vH.y > 0.5 ? 0.0 : c.a); }`;
const CORNERS = [0, 1, 2, 3].map(() => [0, 0, 0]);
export class FxDraw {
  /** files: the bundle's Map; expo: the uniform of app.js (x: how bright all is drawn) */
  constructor(files, expo) {
    this.files = files; this.mats = new Map(); this.expo = expo; this.scene = new THREE.Scene(); this.rt = null;
    const g = this.geo = new THREE.BufferGeometry(), at = (n, s) => { const a = new THREE.BufferAttribute(new Float32Array(MOST * 4 * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a.array; };
    this.p = at('position', 3); this.uv = at('uv', 2); this.uv2 = at('uv2', 2); this.tint = at('tint', 4); this.how = at('how', 3); this.pick = at('pick', 3); this.many = []; // pick: which of its shader's pictures, how bright, how much on top; many: those draws. how: how: next picture's part, additive, feathered over
    const ix = new Uint16Array(MOST * 6); for (let i = 0; i < MOST; i++) ix.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6); g.setIndex(new THREE.BufferAttribute(ix, 1));
    this.mesh = new THREE.Mesh(g, []); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
    this.shared = { depth: { value: null }, size: { value: new THREE.Vector2() }, near: { value: 1 }, far: { value: 1 }, expo };
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { layer: { value: null }, pic: { value: null }, warp: { value: null }, warps: { value: false } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D layer; uniform sampler2D pic; uniform sampler2D warp; uniform bool warps; void main() { ivec2 q = ivec2(gl_FragCoord.xy), s = textureSize(pic, 0); vec2 b = warps ? texelFetch(warp, q, 0).xy : vec2(0.0); vec4 l = texelFetch(layer, q, 0); if (l.a <= 0.0 && max(l.r, max(l.g, l.b)) <= 0.0 && b == vec2(0.0)) discard;
        q = clamp(q + ivec2(b * vec2(s)), ivec2(0), s - 1);
        gl_FragColor = vec4(pow(pow(texelFetch(pic, q, 0).rgb, vec3(2.2)) * (1.0 - min(l.a, 1.0)) + l.rgb, vec3(1.0 / 2.2)), 1.0); }` })); this.quad.frustumCulled = false;
    this.over = new THREE.Scene(); this.over.add(this.quad); this.cam = new THREE.Camera();
  }
  _material(name) {
    if (this.mats.has(name)) return this.mats.get(name); let m = null; const v = this.files.get('materials/' + name);
    if (v) {
      const kv = readMaterial(v), bends = !!kv.$refractamount, b = this.files.get(`materials/${slash(bends ? kv.$normalmap : kv.$basetexture)}.vtf`), t = b && decodeVtf(b, 1024), card = /spritecard/i.test(new TextDecoder('latin1').decode(v).slice(0, 40)), num = (k, d) => (kv[k] === undefined ? d : Number(kv[k]));
      if (t) {
        const tex = new THREE.DataTexture(t.data, t.w, t.h, THREE.RGBAFormat); tex.colorSpace = bends ? THREE.NoColorSpace : THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
        m = { card, wide: t.w, sheet: card ? parseSheet(b) : null, add: num('$additive', 0) ? 1 : 0, soft: card && num('$depthblend', 1) ? num('$depthblendscale', 50) : 0, max: num('$maxsize', 20), fade: num('$startfadesize', 10), gone: num('$endfadesize', 20), min: num('$minsize', 0), blend: num('$blendframes', 1), bends, over: [num('srgb?$overbrightfactor', num('$overbrightfactor', 1)), num('$addself', 0)], slot: 0,
          mat: new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { map: { value: tex }, bend: { value: bends ? num('$refractamount', 0) : 0 }, ...this.shared },
            vertexShader: VERTEX, fragmentShader: fragment(0) }) };
      }
    }
    if (m) { m.tex = m.mat.uniforms.map.value; if (!m.bends) m.mat.dispose(), m.mat = null; }
    if (!m) console.warn('particle material', name); this.mats.set(name, m); return m;
  }
  // up to 14 pictures to a draw: what is drawn one after another goes in one go, in the same order (each on its own, a gun held down asked for 180 draws a frame). i: which draw
  _many(i, tex) {
    return (this.many[i] = this.many[i] || { on: new Map(), mat: new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { maps: { value: Array(SLOTS).fill(tex) }, bend: { value: 0 }, ...this.shared }, vertexShader: VERTEX, fragmentShader: fragment(SLOTS) }) });
  }
  /** how many pictures a sequence of a material's sheet has */
  frames(name, seq) { const m = this._material(name), q = m && m.sheet && (m.sheet[seq] || m.sheet[0]); return q ? q.total : 0; }
  /** made ready ahead of the first shot: the shaders and textures of these materials */
  warm(renderer, camera, names) {
    const l = names.map((n) => this._material(n)).filter(Boolean); for (const m of l) renderer.initTexture(m.tex);
    if (!l.length) return; this.mesh.material = [this._many(0, l[0].tex).mat, ...l.filter((m) => m.bends).map((m) => m.mat)]; renderer.compile(this.scene, camera); renderer.compile(this.over, this.cam);
  }
  /** systems: in the order they are drawn; camera: three's. -> how many sprites there are to draw */
  fill(systems, camera) {
    const e = camera.matrixWorld.elements, R = [e[0], e[1], e[2]], U = [e[4], e[5], e[6]], F = [-e[8], -e[9], -e[10]], C = [e[12], e[13], e[14]], g = this.geo, mats = this.mesh.material = []; let n = 0, some = -1, now = null; g.clearGroups();
    const put = (corners, uv, uv2, next, color, alpha, m) => {
      for (let c = 0; c < 4; c++) { const i = n * 4 + c, x = c === 1 || c === 2 ? 2 : 0, y = c > 1 ? 3 : 1; const v = corners[c]; this.p[i * 3] = v[0]; this.p[i * 3 + 1] = v[1]; this.p[i * 3 + 2] = v[2]; this.uv[i * 2] = uv[x]; this.uv[i * 2 + 1] = uv[y]; this.uv2[i * 2] = uv2[x]; this.uv2[i * 2 + 1] = uv2[y]; this.tint[i * 4] = color[0]; this.tint[i * 4 + 1] = color[1]; this.tint[i * 4 + 2] = color[2]; this.tint[i * 4 + 3] = alpha; this.how[i * 3] = next; this.how[i * 3 + 1] = m.add; this.how[i * 3 + 2] = m.soft; this.pick[i * 3] = m.slot; this.pick[i * 3 + 1] = m.over[0]; this.pick[i * 3 + 2] = m.over[1]; }
      n++;
    };
    for (const s of systems) {
      if (!s.list.length) continue; const m = this._material(s.def.material); if (!m) continue; const from = n;
      if (!m.bends) { if (!now || (!now.on.has(m.tex) && now.on.size >= SLOTS)) { now = this._many(++some, m.tex); now.on.clear(); } let k = now.on.get(m.tex); if (k === undefined) { now.on.set(m.tex, k = now.on.size); now.mat.uniforms.maps.value[k] = m.tex; } m.slot = k; }
      const far = (p) => (p.pos[0] - C[0]) * F[0] + (p.pos[1] - C[1]) * F[1] + (p.pos[2] - C[2]) * F[2], list = m.add || s.list.length < 2 ? s.list : s.list.map((p) => [far(p), p]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
      for (const r of s.def.renderers) for (const p of list) {
        if (n >= MOST) break; let a = p.alpha, rad = p.radius; if (a <= (m.over[1] ? 0.004 : 0.01) || rad <= 0) continue; // the shader leaves out what is this thin
        const D = [p.pos[0] - C[0], p.pos[1] - C[1], p.pos[2] - C[2]], l = Math.hypot(D[0], D[1], D[2]), q = (m.sheet && (m.sheet[p.seq] || m.sheet[0])) || SEQ;
        const secs = r.fn === 'render_animated_sprites' && r.animation_fit_lifetime ? p.age / p.life * q.total : r['use animation rate as FPS'] ? p.age * r['animation rate'] : p.age * r['animation rate'] * q.total, [A, B, k] = sheetAt(q, Math.max(0, secs)), next = m.blend ? k : 0;
        if (r.fn === 'render_sprite_trail') {
          // from where it is back along the way it came, as long as it flies in so many seconds
          const v = p.vel, sp = Math.hypot(...v); let len = sp * p.trail; const f = r['length fade in time']; if (f > 0 && p.age < f) len *= p.age / f; if (len <= 0) continue; len = Math.min(r['max length'], Math.max(r['min length'], len));
          const w = v.map((x) => -x / sp), t = [D[1] * w[2] - D[2] * w[1], D[2] * w[0] - D[0] * w[2], D[0] * w[1] - D[1] * w[0]], tl = Math.hypot(...t); if (tl < 1e-6) continue; const h = Math.min(rad, len) / 2 / tl; // the radius is its whole width: as wide as on pictures of the game (a minigun's flash)
          // the picture's lower end is at the front: a tracer is bright there and dies away behind
          put([[-1, 1], [1, 1], [1, 0], [-1, 0]].map(([x, y]) => [0, 1, 2].map((j) => p.pos[j] + t[j] * h * x + w[j] * len * y)), A, B, next, p.color, a, m); continue;
        }
        if (p.near && (a *= Math.max(0, Math.min(1, (far(p) - 16) / 48))) <= 0.004) continue; // a wall's dust (impacts.js): not in one's face
        if (r.fn === 'streak') { // Tracer_Draw: ahead along the way it flies, as wide as it says but no wider than it is long
          const w = p.vel.map((x) => x * p.trail), len = Math.hypot(...w), t = [D[1] * w[2] - D[2] * w[1], D[2] * w[0] - D[0] * w[2], D[0] * w[1] - D[1] * w[0]], tl = Math.hypot(...t); if (tl < 0.03) continue; const h = Math.min(rad, len) / 2 / tl;
          put([[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([x, y]) => [0, 1, 2].map((j) => p.pos[j] + t[j] * h * x + w[j] * y)), A, B, next, p.color, a, m); continue;
        }
        if (r.fn === 'quad') { // flat on the wall (FX_AddQuad)
          const n = p.n, b = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], x0 = [b[1] * n[2] - b[2] * n[1], b[2] * n[0] - b[0] * n[2], b[0] * n[1] - b[1] * n[0]], xl = Math.hypot(...x0), X = x0.map((v) => v / xl), Y = [n[1] * X[2] - n[2] * X[1], n[2] * X[0] - n[0] * X[2], n[0] * X[1] - n[1] * X[0]], o = p.rot * Math.PI / 180, c = Math.cos(o) * rad, y = Math.sin(o) * rad;
          put([[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([i, j]) => [0, 1, 2].map((z) => p.pos[z] + X[z] * (i * c - j * y) + Y[z] * (i * y + j * c))), A, B, next, p.color, a, m); continue;
        }
        if (r.fn === 'glow') { // as large on the screen from anywhere (StandardGlowBlend); a little nearer, so that the wall it is on does not cut it
          const near = Math.max(0.1, (l - 24) / l), k = m.wide / 2 * l * near / 200; a *= Math.min(1, 1440000 / (l * l)); put([[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([i, j]) => [0, 1, 2].map((z) => C[z] + D[z] * near + (R[z] * i + U[z] * j) * k)), A, B, next, p.color, a, { ...m, add: 1, soft: 0 }); continue;
        }
        if (r.fn !== 'render_animated_sprites') continue;
        if (m.bends) { /* no sprite card */ } else if (m.card) { rad = Math.max(rad, m.min * l); if (rad > m.fade * l) { if (rad > m.gone * l) continue; a *= 1 - (rad - m.fade * l) / ((m.gone - m.fade) * l); } rad = Math.min(rad, m.max * l); }
        const o = p.rot * Math.PI / 180, c = Math.cos(o) * rad, y = Math.sin(o) * rad, X = r.orientation_type === 2 ? [1, 0, 0] : p.flip ? R.map((x) => -x) : R, Y = r.orientation_type === 2 ? [0, 1, 0] : U;
        for (let v = 0; v < 4; v++) { const i = v === 1 || v === 2 ? 1 : -1, j = v < 2 ? 1 : -1, x = i * c - j * y, h = i * y + j * c, k = CORNERS[v]; k[0] = p.pos[0] + X[0] * x + Y[0] * h; k[1] = p.pos[1] + X[1] * x + Y[1] * h; k[2] = p.pos[2] + X[2] * x + Y[2] * h; }
        put(CORNERS, A, B, next, p.color, a, m);
      }
      if (n > from) { const mat = m.bends ? m.mat : now.mat; if (mats.length && mats[mats.length - 1] === mat) g.groups[g.groups.length - 1].count += (n - from) * 6; else { g.addGroup(from * 6, (n - from) * 6, mats.length); mats.push(mat); if (m.bends) now = null; } }
    }
    this.part = n ? this._part(n, camera, mats.some((m) => m.uniforms.bend.value)) : null;
    if (n) for (const k of ['position', 'uv', 'uv2', 'tint', 'how', 'pick']) { const a = g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, n * 4 * a.itemSize); a.needsUpdate = true; }
    return n;
  }
  // the part of the picture that the sprites are in, from 0 to 1: [left, bottom, right, top]; all of it when something is right at the eye or bends what is behind
  _part(n, camera, whole) {
    if (whole) return [0, 0, 1, 1]; const m = (this.pv = this.pv || new THREE.Matrix4()).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements, p = this.p; let x0 = 1, y0 = 1, x1 = -1, y1 = -1;
    for (let i = 0; i < n * 12; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2], w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (!(w > 0.5)) { if (w <= 0.5) return [0, 0, 1, 1]; continue; } const a = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, b = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; }
    const r = [x0, y0, x1, y1].map((v) => Math.min(1, Math.max(0, v / 2 + 0.5))); return r[2] > r[0] && r[3] > r[1] ? r : null;
  }
  /** only this part of a target is touched from now on (null: all of it) */
  only(target) {
    const r = this.part, w = target.width, h = target.height; if (!r) { target.scissorTest = false; target.scissor.set(0, 0, w, h); return; }
    const x = Math.floor(r[0] * w) - 1, y = Math.floor(r[1] * h) - 1; target.scissor.set(Math.max(0, x), Math.max(0, y), Math.ceil(r[2] * w) + 1 - Math.max(0, x), Math.ceil(r[3] * h) + 1 - Math.max(0, y)); target.scissorTest = true;
  }
  /** what fill() gathered, over the picture in target (whose texture and depth are there to be read) */
  draw(renderer, camera, target) {
    const w = target.width, h = target.height; if (!this.rt || this.rt.width !== w || this.rt.height !== h) { if (this.rt) this.rt.dispose(); this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }); }
    this.only(this.rt); if (this.wrt) this.wrt.scissorTest = false; const u = this.shared; u.depth.value = target.depthTexture; u.near.value = camera.near; u.far.value = camera.far;
    const auto = renderer.autoClear, back = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(); renderer.autoClear = false;
    const q = this.quad.material.uniforms, mats = this.mesh.material, bends = new Set([...this.mats.values()].filter((m) => m && m.bends).map((m) => m.mat)), warps = q.warps.value = mats.some((m) => bends.has(m));
    const pass = (rt, which) => { for (const m of mats) m.visible = bends.has(m) === which; renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(true, false, false); renderer.render(this.scene, camera); for (const m of mats) m.visible = true; };
    pass(this.rt, false); if (warps) { if (!this.wrt || this.wrt.width !== w || this.wrt.height !== h) { if (this.wrt) this.wrt.dispose(); this.wrt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }); } pass(this.wrt, true); q.warp.value = this.wrt.texture; }
    // the antialiased side of it, as app.js ccBegin takes it
    target.samples = 4; renderer.setRenderTarget(target); target.samples = 0; renderer.setClearColor(back, alpha); q.layer.value = this.rt.texture; q.pic.value = target.texture; renderer.render(this.over, this.cam); renderer.autoClear = auto;
  }
  dispose() { for (const m of this.mats.values()) if (m) { m.tex.dispose(); if (m.mat) m.mat.dispose(); } for (const q of this.many) q.mat.dispose(); this.geo.dispose(); this.quad.geometry.dispose(); this.quad.material.dispose(); if (this.rt) this.rt.dispose(); if (this.wrt) this.wrt.dispose(); }
}
