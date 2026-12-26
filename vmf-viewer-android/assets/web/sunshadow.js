// CS:GO: the sun's shadows, drawn as it goes, near the eye; farther off those baked into the map. The game does the same (cascaded shadow maps):
// the map tells for every point how much sun was baked in, that is taken out and what the sun really sees put in its place.
// How the baked share is written is not public: read off the maps, it is d * (1 + d) / 2 of 255 for a surface turned by d (cosine) to the sun, a third of it on props.
import * as THREE from 'three';
const SIZE = 2048, EDGE = 128; // the map's side in dots; how far the eye may go before it is drawn anew
/** maxshadowdistance of env_cascade_light; without one the 400 its editor entry starts with */
export const shadowReach = (entities) => { const e = entities.find((x) => x.cls === 'env_cascade_light'), n = e ? parseFloat(e.kv.maxshadowdistance) : NaN; return n > 0 ? n : 400; };
export const sunUniforms = { sunMap: { value: null }, sunMat: { value: new THREE.Matrix4() }, sunTo: { value: new THREE.Vector3(0, 0, 1) }, sunCol: { value: new THREE.Vector3() }, sunFar: { value: new THREE.Vector2(0, 0) } };
export const SUN_VERTEX = 'varying vec3 vSunP; varying vec3 vSunN;';
export const SUN_VERTEX_MAIN = 'vSunP = (modelMatrix * vec4(position, 1.0)).xyz; vSunN = mat3(modelMatrix) * normal;';
export const SUN_FRAGMENT = `
  uniform highp sampler2DShadow sunMap; uniform mat4 sunMat; uniform vec3 sunTo; uniform vec3 sunCol; uniform vec2 sunFar; // sunFar: where the drawn shadows end, one over the stretch they fade in
  varying vec3 vSunP; varying vec3 vSunN;
  // light with the sun as baked -> as it falls now; share: the baked byte
  vec3 sunLight(vec3 light, float share) {
    float near = clamp((sunFar.x - distance(vSunP, cameraPosition)) * sunFar.y, 0.0, 1.0); vec3 n = normalize(vSunN); float d = dot(n, sunTo);
    if (near <= 0.0 || d <= 0.0 || share > 0.998) return light;
    float baked = clamp(share / max(d * (1.0 + d) * 0.5, 0.004), 0.0, 1.0);
    vec3 q = (sunMat * vec4(vSunP + n * (0.6 + 1.6 * (1.0 - d)), 1.0)).xyz; float s = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(sunMap, vec3(q.xy + vec2(float(x), float(y)) / ${SIZE}.0, q.z));
    return max(light + sunCol * d * (s / 9.0 - baked) * near, vec3(0.0));
  }`;
const depthMats = new Map();
function depthMat(src) { // cut-outs let the sun through where they are see-through
  const u = src.uniforms || {}, cut = !!(u.alphaTest && u.alphaTest.value && u.map && u.map.value), key = cut ? u.map.value : null;
  let m = depthMats.get(key);
  if (!m) depthMats.set(key, m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { map: { value: key } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: cut ? 'uniform sampler2D map; varying vec2 vUv; void main() { if (texture2D(map, vUv).a < 0.5) discard; gl_FragColor = vec4(1.0); }' : 'void main() { gl_FragColor = vec4(1.0); }', colorWrite: false }));
  return m;
}
// ropes: ribbons turned to the sun, never thinner than a dot of the map
const ropeMat = (dot) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, colorWrite: false, uniforms: { dot1: { value: dot } }, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
  vertexShader: `attribute vec3 along; attribute vec3 look; uniform float dot1; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 t = (modelViewMatrix * vec4(along, 0.0)).xyz; vec2 n = vec2(-t.y, t.x);
    if (length(n) > 1e-4) mv.xy += normalize(n) * look.x * max(look.y, dot1) * 0.5; gl_Position = projectionMatrix * mv; }` });
export class SunShadow {
  /** to: towards the sun; col: its light on a surface facing it; casters: the meshes that stop it, each with userData.pvs or not */
  constructor(to, col, reach, size) {
    this.to = new THREE.Vector3(...to); this.reach = reach; this.half = reach + EDGE; this.scene = new THREE.Scene(); this.at = null; this.twins = []; this.count = 0;
    this.rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthTexture: new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType), generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const d = this.rt.depthTexture; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
    this.cam = new THREE.OrthographicCamera(-this.half, this.half, this.half, -this.half, 0, size * 2); this.size = size; this.cam.up.set(0, 0, 1); if (Math.abs(to[2]) > 0.99) this.cam.up.set(0, 1, 0);
    sunUniforms.sunTo.value.copy(this.to); sunUniforms.sunCol.value.set(...col); sunUniforms.sunMap.value = d;
  }
  add(mesh, runs, still) { // runs: the pvs record whose list of triangles the mesh draws from, once it is a mesh of runs
    const t = new THREE.Mesh(mesh.geometry, mesh.userData.ropes ? this.rope || (this.rope = ropeMat(2 * this.half / SIZE * 1.5)) : depthMat(mesh.material)); t.matrixAutoUpdate = false; t.frustumCulled = !runs; t.userData = { from: mesh, runs, still };
    if (runs) { const n = runs.sig.length; Object.assign(t, { isBatchedMesh: true, _multiDrawStarts: new Int32Array(n), _multiDrawCounts: new Int32Array(n), _multiDrawCount: 0, _multiDrawInstances: null, _matricesTexture: null, _indirectTexture: null, _colorsTexture: null, colorTexture: null }); }
    this.scene.add(t); this.twins.push(t);
  }
  /** drawn anew when the eye has gone far enough, or something that casts has moved; true when it was */
  update(renderer, eye, moved = false) {
    sunUniforms.sunFar.value.set(this.reach, 1 / (this.reach * 0.2));
    if (this.at && !moved && this.at.distanceToSquared(eye) < (EDGE * 0.75) ** 2) return false;
    this.at = (this.at || new THREE.Vector3()).copy(eye); this.count++;
    const c = this.cam, h = this.half; c.position.copy(eye).addScaledVector(this.to, this.size); c.lookAt(eye); c.updateMatrixWorld();
    // steps of whole dots, or the edges would crawl
    const step = 2 * h / SIZE, v = new THREE.Vector3().copy(eye).applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(c.quaternion).invert()), dx = Math.round(v.x / step) * step - v.x, dy = Math.round(v.y / step) * step - v.y;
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
    const keep = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = true; renderer.setRenderTarget(this.rt); renderer.render(this.scene, c); renderer.setRenderTarget(keep); renderer.autoClear = auto;
    sunUniforms.sunMat.value.makeTranslation(0.5, 0.5, 0.5).multiply(new THREE.Matrix4().makeScale(0.5, 0.5, 0.5)).multiply(m);
    return true;
  }
  /** has one of the things that move done so since it was drawn? looked at ten times a second */
  moved(now) {
    if (now - (this.looked || 0) < 100) return false; this.looked = now; let yes = false;
    for (const t of this.twins) { if (t.userData.still) continue; const a = t.userData.from.matrixWorld.elements, b = t.matrixWorld.elements; for (let k = 0; k < 16; k++) if (Math.abs(a[k] - b[k]) > 0.01) { yes = yes || !this.at || Math.hypot(a[12] - this.at.x, a[13] - this.at.y, a[14] - this.at.z) < this.half * 2; break; } }
    return yes;
  }
  dispose() { this.rt.depthTexture.dispose(); this.rt.dispose(); for (const m of depthMats.values()) m.dispose(); depthMats.clear(); if (this.rope) this.rope.dispose(); sunUniforms.sunMap.value = null; sunUniforms.sunFar.value.set(0, 0); this.twins.length = 0; }
}
