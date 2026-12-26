// What is bright glows a little over what is round it, with the high range light (TF2, CS:S). As the game's own shaders do it (read off the compiled
// ones of its public server files: downsample_nohdr, blurfilter, engine_post): the picture at a quarter of its size, every colour to the power 2.2 times
// its brightness, so that only the bright is left; blurred across, then down; added to the picture before its colours are corrected.
import * as THREE from 'three';
const OFF = [1.3366, 3.4295, 5.4264, 7.4359, 9.4436, 11.4401], WEIGHT = [0.2185, 0.0821, 0.0461, 0.0262, 0.0162, 0.0102]; // the places read two dots at once; the offsets are not in the shaders (public SDK, from memory)
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const down = (cs) => `uniform sampler2D pic; uniform vec2 texel; varying vec2 vUv;
  vec3 only(vec2 o) { vec3 c = texture2D(pic, vUv + o * texel).rgb, p = pow(c, vec3(2.2)); return p * dot(${cs ? 'p' : 'c'}, vec3(0.3, 0.59, 0.11)); }
  void main() { gl_FragColor = vec4(0.25 * (only(vec2(-1.0, -1.0)) + only(vec2(1.0, -1.0)) + only(vec2(-1.0, 1.0)) + only(vec2(1.0, 1.0))), 1.0); }`;
const BLUR = `uniform sampler2D pic; uniform vec2 texel; varying vec2 vUv;
  void main() { vec3 c = texture2D(pic, vUv).rgb * 0.2013; ${OFF.map((o, i) => `c += (texture2D(pic, vUv + texel * ${o.toFixed(4)}).rgb + texture2D(pic, vUv - texel * ${o.toFixed(4)}).rgb) * ${WEIGHT[i].toFixed(4)};`).join(' ')} gl_FragColor = vec4(c, 1.0); }`;
export class Bloom {
  constructor(renderer, cs = false) {
    this.r = renderer; this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const mat = (f) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { pic: { value: null }, texel: { value: new THREE.Vector2() } }, vertexShader: VERT, fragmentShader: f });
    this.down = mat(down(cs)); this.blur = mat(BLUR); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.down); this.quad.frustumCulled = false; this.scene.add(this.quad); this.a = this.b = null;
  }
  _pass(m, from, to, x, y) { m.uniforms.pic.value = from; m.uniforms.texel.value.set(x, y); this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  /** the glow of a picture w x h, as a texture */
  of(renderer, pic, w, h) {
    if (renderer !== this.r) { this.free(); this.r = renderer; } // another one after the quality was changed
    const W = Math.max(1, w >> 2), H = Math.max(1, h >> 2);
    if (!this.a || this.a.width !== W || this.a.height !== H) { this.free(); [this.a, this.b] = [0, 1].map(() => new THREE.WebGLRenderTarget(W, H, { depthBuffer: false })); }
    this._pass(this.down, pic, this.a, 1 / w, 1 / h); this._pass(this.blur, this.a.texture, this.b, 1 / W, 0); this._pass(this.blur, this.b.texture, this.a, 0, 1 / H);
    return this.a.texture;
  }
  free() { if (this.a) { this.a.dispose(); this.b.dispose(); this.a = this.b = null; } }
  dispose() { this.free(); this.down.dispose(); this.blur.dispose(); this.quad.geometry.dispose(); }
}
