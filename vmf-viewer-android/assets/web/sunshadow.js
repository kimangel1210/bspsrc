// CS:GO: the sun's shadows, drawn as it goes, near the eye; farther off those baked into the map. The game does the same (cascaded shadow maps):
// the map tells for every point how much sun was baked in, that is taken out and what the sun really sees put in its place.
// How the baked share is written is not public: read off the maps, it is d * (1 + d) / 2 of 255 for a surface turned by d (cosine) to the sun, a third of it on props.
import * as THREE from 'three';
// two maps, as the game has several: a fine one close by, a coarse one for the rest
const NEAR = 320;
/** maxshadowdistance of env_cascade_light. Nearly no map has one; how far the game goes then is not public: its picture of Nuke's yard has sharp ones at over 1000 */
export const shadowReach = (entities) => { const e = entities.find((x) => x.cls === 'env_cascade_light'), n = e ? parseFloat(e.kv.maxshadowdistance) : NaN; return n > 0 ? n : 1200; };
export const sunUniforms = { sunMap: { value: null }, sunMat: { value: new THREE.Matrix4() }, sunMap2: { value: null }, sunMat2: { value: new THREE.Matrix4() }, sunTo: { value: new THREE.Vector3(0, 0, 1) }, sunCol: { value: new THREE.Vector3() }, sunDark: { value: new THREE.Vector3() }, sunFar: { value: new THREE.Vector2(0, 0) }, sunDot: { value: new THREE.Vector2() } };
export const SUN_VERTEX = 'varying vec3 vSunP; varying vec3 vSunN;';
export const SUN_VERTEX_MAIN = 'vSunP = (modelMatrix * vec4(position, 1.0)).xyz; vSunN = mat3(modelMatrix) * normal;';
export const SUN_FRAGMENT = `
  uniform highp sampler2DShadow sunMap; uniform highp sampler2DShadow sunMap2; uniform mat4 sunMat; uniform mat4 sunMat2; uniform vec3 sunTo; uniform vec3 sunCol; uniform vec3 sunDark; uniform vec2 sunFar; uniform vec2 sunDot; // sunFar: where the drawn shadows end, one over the stretch they fade in
  varying vec3 vSunP; varying vec3 vSunN;
  // The mean of nine places a dot apart, each the card's own blend of four dots: 4 x 4 dots weighing (1 - f, 1, 1, f) each way, which four such places
  // set between the right dots give too. textureLod: there are no smaller levels, and only it can be left out by a branch
  float nine(highp sampler2DShadow m, vec3 q, float dot1) {
    vec2 p = q.xy / dot1 - 0.5, i = floor(p), f = p - i, a = 2.0 - f, b = 1.0 + f; vec4 at = vec4(i - 0.5 + 1.0 / a, i + 1.5 + f / b) * dot1;
    return (a.x * a.y * textureLod(m, vec3(at.xy, q.z), 0.0) + b.x * a.y * textureLod(m, vec3(at.zy, q.z), 0.0) + a.x * b.y * textureLod(m, vec3(at.xw, q.z), 0.0) + b.x * b.y * textureLod(m, vec3(at.zw, q.z), 0.0)) / 9.0;
  }
  // light with the sun as baked -> as it falls now; share: the baked byte
  vec3 sunLight(vec3 light, float share) {
    float near = clamp((sunFar.x - distance(vSunP, cameraPosition)) * sunFar.y, 0.0, 1.0); vec3 n = normalize(vSunN); float d = dot(n, sunTo);
    if (near <= 0.0 || d <= 0.0 || share > 0.998) return light;
    float baked = clamp(share / max(d * (1.0 + d) * 0.5, 0.004), 0.0, 1.0);
    float s = 0.0, far = length(vSunP - cameraPosition); vec3 off = n * (1.0 - d);
    if (far < ${NEAR}.0) { vec3 q = (sunMat * vec4(vSunP + n * 0.4 + off, 1.0)).xyz; s = nine(sunMap, q, sunDot.x); }
    float t = clamp(far / ${NEAR}.0 * 5.0 - 4.0, 0.0, 1.0);
    if (t > 0.0) { vec3 q = (sunMat2 * vec4(vSunP + n * 1.0 + off * 3.0, 1.0)).xyz; float w = 0.0; for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) w += textureLod(sunMap2, vec3(q.xy + (vec2(float(x), float(y)) - 0.5) * sunDot.y, q.z), 0.0); s = mix(s, w * 0.25, t); }
    return max(light + sunCol * d * (s - baked) * near, min(light, sunDark)); // no darker than the map's own shade is
  }`;
// a model bent by the graphics card: its bones' matrices, three numbers' rows to a bone, in a picture
export const BENT_MAIN = `mat3x4 B = mat3x4(0.0); float all = bw.x + bw.y + bw.z; for (int j = 0; j < 3; j++) { float w = all > 0.0 ? bw[j] / all : 0.0; if (w > 0.0) { int b = int(bi[j] + 0.5); B += w * mat3x4(texelFetch(bones, ivec2(0, b), 0), texelFetch(bones, ivec2(1, b), 0), texelFetch(bones, ivec2(2, b), 0)); } }
    vec3 sP = all > 0.0 ? vec4(position, 1.0) * B : position, sN = all > 0.0 ? vec4(normal, 0.0) * B : normal;
    #define position sP
    #define normal sN`;
const depthMats = new Map();
function depthMat(src) { // cut-outs let the sun through where they are see-through
  const u = src.uniforms || {}, cut = !!(u.alphaTest && u.alphaTest.value && u.map && u.map.value), bones = u.bones, key = bones ? src : (cut ? u.map.value : null);
  let m = depthMats.get(key);
  if (!m) depthMats.set(key, m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { map: { value: cut ? u.map.value : null }, ...(bones && { bones }) }, vertexShader: `varying vec2 vUv; ${bones ? 'attribute vec3 bw; attribute vec3 bi; uniform highp sampler2D bones;' : ''} void main() { ${bones ? BENT_MAIN + '\n' : ''} vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: cut ? 'uniform sampler2D map; varying vec2 vUv; void main() { if (texture2D(map, vUv).a < 0.5) discard; gl_FragColor = vec4(1.0); }' : 'void main() { gl_FragColor = vec4(1.0); }', colorWrite: false }));
  return m;
}
// ropes: ribbons turned to the sun, never thinner than a dot of the map
const ropeMat = (dot) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, colorWrite: false, uniforms: { dot1: { value: dot } }, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
  vertexShader: `attribute vec3 along; attribute vec3 look; uniform float dot1; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 t = (modelViewMatrix * vec4(along, 0.0)).xyz; vec2 n = vec2(-t.y, t.x);
    if (length(n) > 1e-4) mv.xy += normalize(n) * look.x * max(look.y, dot1) * 0.5; gl_Position = projectionMatrix * mv; }` });
class Level {
  constructor(half, edge, size, dots, up) {
    Object.assign(this, { half, edge, dots, at: null, m: new THREE.Matrix4() });
    this.rt = new THREE.WebGLRenderTarget(dots, dots, { depthTexture: new THREE.DepthTexture(dots, dots, THREE.UnsignedIntType), generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RedFormat });
    const d = this.rt.depthTexture; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
    this.cam = new THREE.OrthographicCamera(-half, half, half, -half, 0, size * 2); this.cam.up.set(...up);
  }
}
export class SunShadow {
  /** to: towards the sun; col: its light on a surface facing it; reach: as far as shadows are drawn; size: the map across; dots: the side of the coarse map */
  constructor(to, col, dark, reach, size, dots) {
    this.to = new THREE.Vector3(...to); this.reach = reach; this.size = size; this.scene = new THREE.Scene(); this.twins = []; this.count = 0; this.v = new THREE.Vector3(); const up = Math.abs(to[2]) > 0.99 ? [0, 1, 0] : [0, 0, 1];
    this.levels = [new Level(NEAR + 96, 72, size, 2048, up), new Level(reach + 256, 200, size, dots, up)];
    sunUniforms.sunDot.value.set(1 / 2048, 1 / dots); sunUniforms.sunTo.value.copy(this.to); sunUniforms.sunCol.value.set(...col); sunUniforms.sunDark.value.set(...dark); sunUniforms.sunMap.value = this.levels[0].rt.depthTexture; sunUniforms.sunMap2.value = this.levels[1].rt.depthTexture;
  }
  add(mesh, runs, still) { // runs: the pvs record whose list of triangles the mesh draws from, once it is a mesh of runs
    const t = new THREE.Mesh(mesh.geometry, mesh.userData.ropes ? this.rope || (this.rope = ropeMat(1)) : depthMat(mesh.material)); t.matrixAutoUpdate = false; t.frustumCulled = !runs; t.userData = { from: mesh, runs, still };
    if (runs) { const n = runs.sig.length; Object.assign(t, { isBatchedMesh: true, _multiDrawStarts: new Int32Array(n), _multiDrawCounts: new Int32Array(n), _multiDrawCount: 0, _multiDrawInstances: null, _matricesTexture: null, _indirectTexture: null, _colorsTexture: null, colorTexture: null }); }
    this.scene.add(t); this.twins.push(t);
  }
  /** a map is drawn anew when the eye has gone far enough, or something that casts has moved; never both in one frame but the first time */
  update(renderer, eye, moved = false) {
    sunUniforms.sunFar.value.set(this.reach, 1 / (this.reach * 0.15)); if (moved) this.levels[0].old = true; // the coarse one shows a door's move the next time it is drawn anyway
    for (const l of this.levels) { const first = !l.at; if (!first && !l.old && l.at.distanceToSquared(eye) < l.edge ** 2) continue; this.draw(renderer, l, eye); l.old = false; if (!first) return; }
  }
  draw(renderer, l, eye) {
    l.at = (l.at || new THREE.Vector3()).copy(eye); this.count++; if (this.rope) this.rope.uniforms.dot1.value = 2 * l.half / l.dots * 1.5;
    const c = l.cam, h = l.half; c.position.copy(eye).addScaledVector(this.to, this.size); c.lookAt(eye); c.updateMatrixWorld();
    // steps of whole dots, or the edges would crawl
    const step = 2 * h / l.dots, v = new THREE.Vector3().copy(eye).applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(c.quaternion).invert()), dx = Math.round(v.x / step) * step - v.x, dy = Math.round(v.y / step) * step - v.y;
    c.translateX(dx); c.translateY(dy); c.updateMatrixWorld(); c.updateProjectionMatrix();
    const m = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), e = m.elements;
    for (const t of this.twins) {
      const { from, runs, still } = t.userData; { let on = !!from.parent; if (!still) for (let q = from; q && on; q = q.parent) on = q.visible; t.visible = on; } t.matrixWorld.copy(from.matrixWorld); t.matrix.copy(from.matrixWorld);
      if (!runs) continue;
      let n = 0, end = -1; const B = runs.box, S = t._multiDrawStarts, C = t._multiDrawCounts;
      for (let r = 0; r < runs.sig.length; r++) {
        if (runs.dark && runs.dark[r]) continue;
        const b = r * 6, mx = (B[b] + B[b + 3]) / 2, my = (B[b + 1] + B[b + 4]) / 2, mz = (B[b + 2] + B[b + 5]) / 2, hx = (B[b + 3] - B[b]) / 2, hy = (B[b + 4] - B[b + 1]) / 2, hz = (B[b + 5] - B[b + 2]) / 2;
        if (Math.abs(e[0] * mx + e[4] * my + e[8] * mz + e[12]) > 1 + Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz) continue;
        if (Math.abs(e[1] * mx + e[5] * my + e[9] * mz + e[13]) > 1 + Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz) continue;
        if (n && runs.start[r] === end) C[n - 1] += runs.count[r]; else { S[n] = runs.start[r] * runs.all.BYTES_PER_ELEMENT; C[n++] = runs.count[r]; }
        end = runs.start[r] + runs.count[r];
      }
      t._multiDrawCount = n; t.visible = n > 0;
    }
    const keep = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = true; renderer.setRenderTarget(l.rt); renderer.render(this.scene, c); renderer.setRenderTarget(keep); renderer.autoClear = auto;
    sunUniforms[l === this.levels[0] ? 'sunMat' : 'sunMat2'].value.makeTranslation(0.5, 0.5, 0.5).multiply(new THREE.Matrix4().makeScale(0.5, 0.5, 0.5)).multiply(m);
  }
  /** has one of the things that move done so since it was drawn? looked at ten times a second */
  moved(now) {
    if (now - (this.looked || 0) < 100) return false; this.looked = now; let yes = false;
    for (const t of this.twins) { if (t.userData.still) continue; const a = t.userData.from.matrixWorld.elements, b = t.matrixWorld.elements; for (let k = 0; k < 16; k++) if (Math.abs(a[k] - b[k]) > 0.01) { { const l = this.levels[0], c = t.userData.from.geometry.boundingSphere, q = c ? this.v.copy(c.center).applyMatrix4(t.userData.from.matrixWorld) : this.v.set(a[12], a[13], a[14]); yes = yes || !l.at || q.distanceTo(l.at) < NEAR; } break; } }
    return yes;
  }
  /** nothing is drawn into them (low quality), but the card must know them as shadow pictures, or it draws nothing that has them among its textures: all of the map */
  blank(renderer) {
    if (this.blanked === renderer) return; this.blanked = renderer; const was = renderer.getRenderTarget();
    for (const l of this.levels) { renderer.setRenderTarget(l.rt); renderer.clear(); l.at = null; } renderer.setRenderTarget(was);
  }
  dispose() { for (const l of this.levels) { l.rt.depthTexture.dispose(); l.rt.dispose(); } for (const m of depthMats.values()) m.dispose(); depthMats.clear(); if (this.rope) this.rope.dispose(); sunUniforms.sunMap.value = sunUniforms.sunMap2.value = null; sunUniforms.sunFar.value.set(0, 0); this.twins.length = 0; }
}
