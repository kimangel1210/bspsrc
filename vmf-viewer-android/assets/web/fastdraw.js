// The parts of a map that stay where they are, drawn without three.js in between. It asks some twenty things of the card for every mesh, most of them
// as they were; here only what differs from the mesh before is sent, which is what most of a frame's time went into. The shaders, the pictures and the
// order are three's own: a mesh is drawn by three once, and what it made for it (the program, the vertex arrays) is kept and used from then on.
// It happens in the middle of three's own drawing: meshes with nothing in them (gates), sorted before everything but the sky and among what is see-through, call it.
import * as THREE from 'three';
export const FAST_LAYER = 6, FAST_SKY = 7; // of a mesh that is drawn here: three does not draw it. The other: those of the 3D sky room
const SAMPLER = { 0x8b5e: 0x0de1, 0x8b60: 0x8513, 0x8b62: 0x0de1, 0x8dc1: 0x8c1a, 0x8b5f: 0x806f }; // 2D, cube, 2D shadow, 2D array, 3D
export class FastDraw {
  /** live: the uniforms that change while the map is open (the others are taken to stay as they are) */
  constructor(renderer, live, layerOf, skyLayer) {
    this.r = renderer; this.gl = renderer.getContext(); this.ext = this.gl.getExtension('WEBGL_multi_draw'); this.live = live; this.layerOf = layerOf;
    this.units = new Map(); this.progs = new Map(); this.values = new Map(); this.list = []; this.order = []; this.stale = true; this.mv = new THREE.Matrix4(); this.nm = new THREE.Matrix3(); this.ids = 0; this.draws = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    // one gate for what is solid, one for what lies on the walls (overlays and decals: see-through, order 2)
    this.gates = [[0, false], [1, false], ...[0, 1, 2, 3, 4].flatMap((level) => [[0, true, level], [1, true, level]])].map(([sky, late, level = 0]) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: late, depthTest: false, depthWrite: false, colorWrite: false, vertexShader: 'void main() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }' }));
      m.frustumCulled = false; m.renderOrder = late ? 2 + level * 0.1 : -9; if (late) { m.visible = false; m.userData.gate = level * 2 + sky; } // of what lies on the walls: a gate for each level (app.js decalOrder), open once there is something
      m.matrixAutoUpdate = false; m.onAfterRender = (r, s, camera) => this.draw(camera, late, sky, level); if (sky) m.layers.set(skyLayer); return m;
    });
    this.late = []; this.sky = []; this.skyLate = []; this.pv = new THREE.Matrix4(); this.v = new THREE.Vector4();
  }
  /** may a mesh be drawn here? then as soon as three has drawn it once */
  add(mesh) {
    const m = mesh.material; if (!this.ext || mesh.userData.bent || !(mesh.isBatchedMesh || mesh.userData.sky3d) || !m.isShaderMaterial || m.blending !== THREE.NormalBlending || (m.transparent ? !(mesh.renderOrder >= 2 && mesh.renderOrder < 2.5) : mesh.renderOrder !== 0) || !mesh.matrixWorld.equals(this.mv.identity())) return;
    mesh.onAfterRender = () => { mesh.onAfterRender = THREE.Object3D.prototype.onAfterRender; this.take(mesh, m); };
  }
  take(mesh, material) {
    const gl = this.gl, wrap = this.r.properties.get(material).currentProgram, vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING); if (!wrap || !vao || mesh.userData.fast) return;
    let P = this.progs.get(wrap); if (!P) this.progs.set(wrap, P = this.program(wrap, material)); if (!P) return;
    const vals = new Int32Array(P.own.length); let k = 0;
    for (const u of P.own) { const c = material.uniforms[u.u.id]; if (!c || this.live.has(c)) return; vals[k++] = this.value(u, c.value); }
    mesh.userData.fast = { mesh, material, vao, P, vals, type: !mesh.geometry.index ? 0 : mesh.geometry.index.array.BYTES_PER_ELEMENT === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, side: material.side + (material.polygonOffset ? 8 : 0) + (material.depthWrite ? 0 : 16) + (material.transparent ? 32 : 0), key: 0 };
    this.list.push(mesh.userData.fast); this.stale = true; this.layerOf(mesh); if (material.transparent) { const at = (mesh.userData.over >> 16) * 2, g = this.gates.filter((x) => x.userData.gate === at || x.userData.gate === at + 1); for (const x of g) x.visible = true; }
  }
  program(wrap, material) {
    const own = [], live = [], built = [];
    for (const u of wrap.getUniforms().seq) {
      const c = material.uniforms[u.id], target = SAMPLER[u.type], e = { u, target, unit: -1, was: 0 };
      if (target) { if (!this.units.has(u.id)) { if (this.units.size >= this.gl.getParameter(this.gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS)) return null; this.units.set(u.id, this.units.size); } e.unit = this.units.get(u.id); }
      if (!c) built.push(e); else (this.live.has(c) ? live : own).push(Object.assign(e, { c }));
    }
    return { wrap, own, live, built, id: this.progs.size + 1, frame: -1 };
  }
  // the same values have the same number, whoever's they are
  value(e, v) {
    const key = e.target ? 't' + (v ? v.id + (v.isCubeTexture ? 'c' : '') : '-') : v === null || v === undefined ? '-' : typeof v === 'object' ? (v.toArray ? v.toArray() : [...v]).join() : String(+v) ;
    let x = this.values.get(key); if (x === undefined) { x = this.values.size + 1; this.values.set(key, x); this.values.set(x, v); } return x;
  }
  put(e, v) {
    if (e.target) {
      const gl = this.gl, S = this.r.state, u = e.u; if (u.cache[0] !== e.unit) { gl.uniform1i(u.addr, e.unit); u.cache[0] = e.unit; }
      const t = v && this.r.properties.get(v).__webglTexture; if (t) S.bindTexture(e.target, t, gl.TEXTURE0 + e.unit); else S.bindTexture(e.target, null, gl.TEXTURE0 + e.unit); // null: three's own empty one
    } else e.u.setValue(this.gl, v);
  }
  begin(P, camera) {
    for (const e of P.own) e.was = 0;
    for (const e of P.live) this.put(e, e.c.value);
    for (const { u } of P.built) switch (u.id) {
      case 'projectionMatrix': u.setValue(this.gl, camera.projectionMatrix); break;
      case 'viewMatrix': case 'modelViewMatrix': u.setValue(this.gl, camera.matrixWorldInverse); break;
      case 'modelMatrix': u.setValue(this.gl, this.mv.identity()); break;
      case 'normalMatrix': u.setValue(this.gl, this.nm.getNormalMatrix(camera.matrixWorldInverse)); break;
      case 'cameraPosition': u.setValue(this.gl, this.eye.setFromMatrixPosition(camera.matrixWorld)); break;
      default: // isOrthographic, batching: as three left them
    }
  }
  eye = new THREE.Vector3();
  draw(camera, late, sky, level = 0) {
    const gl = this.gl, S = this.r.state, info = this.r.info.render, on = sky ? (late ? this.skyLate : this.sky) : late ? this.late : this.order; if (!late && !sky) this.draws = 0; if (!this.list.length) return;
    if (sky && !late) { // few, and drawn whole; three's order
      this.sky.length = this.skyLate.length = 0; this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      for (const f of this.list) if (f.mesh.visible && f.mesh.layers.mask === 1 << FAST_SKY) { f.key = f.side & 32 ? f.mesh.userData.over || 0 : f.P.id * 65536 + (f.material.id & 65535); (f.side & 32 ? this.skyLate : this.sky).push(f); }
      this.sky.sort((a, b) => a.key - b.key); this.skyLate.sort((a, b) => a.key - b.key || a.mesh.id - b.mesh.id);
    }
    if (!sky && this.stale) { // the choice of meshes and their distances are of this view until the next one
      const no = this.skip; this.order.length = this.late.length = 0; this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      for (const f of this.list) if (f.mesh.visible && f.mesh.layers.mask === 1 << FAST_LAYER) {
        if (no && (no === 'late' ? f.side & 32 : no === 'env' ? 'ENVMAP' in f.material.defines : (no === 'props') === !!f.mesh.geometry.attributes.vlight)) continue; // ?gpu's test
        if (f.side & 32) { f.key = f.mesh.userData.over || 0; this.late.push(f); continue; } // by the map's order: by distance, what lay over what changed with the way one looked
        f.key = Math.floor(2 * Math.log2(Math.max(64, f.mesh.userData.near ?? 64))) * 16777216 + f.P.id * 65536 + (f.material.id & 65535); this.order.push(f);
      }
      this.order.sort((a, b) => a.key - b.key); this.late.sort((a, b) => a.key - b.key || a.mesh.id - b.mesh.id); this.stale = false;
    }
    const before = gl.getParameter(gl.VERTEX_ARRAY_BINDING); this.frame = (this.frame || 0) + 1; let P = null, side = -1, tris = 0;
    for (const f of on) {
      if (late && f.key >> 16 !== level) continue; info.calls++;
      if (f.P !== P) { P = f.P; S.useProgram(P.wrap.program); if (P.frame !== this.frame) { P.frame = this.frame; this.begin(P, camera); } side = -1; for (const e of P.own) if (e.target) e.was = 0; }
      if (f.side !== side) { side = f.side; S.setMaterial(f.material, false); }
      const O = P.own, V = f.vals; for (let k = 0; k < O.length; k++) if (O[k].was !== V[k]) { O[k].was = V[k]; this.put(O[k], this.values.get(V[k])); }
      gl.bindVertexArray(f.vao); const m = f.mesh;
      if (m.isBatchedMesh) { this.ext.multiDrawElementsWEBGL(gl.TRIANGLES, m._multiDrawCounts, 0, f.type, m._multiDrawStarts, 0, m._multiDrawCount); tris += m.userData.tris; }
      else { const g = m.geometry, n = (g.index || g.attributes.position).count; if (g.index) gl.drawElements(gl.TRIANGLES, n, f.type, 0); else gl.drawArrays(gl.TRIANGLES, 0, n); tris += n / 3; }
      this.draws++;
    }
    gl.bindVertexArray(before); info.triangles += tris;
  }
  dispose() { for (const m of this.gates) { m.geometry.dispose(); m.material.dispose(); } this.list.length = this.order.length = this.late.length = 0; this.progs.clear(); this.values.clear(); }
}
