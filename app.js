import * as THREE from 'three';
import { CsHud } from './cshud.js';
import { GoHud, drawWheel } from './goui.js';
import { GunHud, SCOPE_GLSL } from './gunhud.js';
import { FastDraw, FAST_LAYER, FAST_SKY } from './fastdraw.js';
import { SunShadow, shadowReach, sunUniforms, SUN_VERTEX, SUN_VERTEX_MAIN, SUN_FRAGMENT, BENT_MAIN } from './sunshadow.js';
import { CollisionWorld, fadeOf, brushPolys } from './vmf.js';
import { allBrushes } from './terrain.js';
import { EntitySystem } from './entities.js';
import { loosePath, openVpks, VPK_NAME, vpkGame, isMiscVpk } from './vpk.js';
import { GAMES, GAME_LIST, DEFAULT_GAME } from './games.js';
import { poseAt, skinMesh, seqDuration, boneBalls, ballsBox } from './anim.js';
import { pointArea, pointLeaf, pvsRow } from './bsp.js';
import { loadStepTable } from './footsteps.js';
import { ccPaths } from './colorcorrect.js';
import { Soundscapes, AmbientMixer, ambientFiles, distGain } from './ambient.js';
import { TICK, CLASSES, CS_CLASSES, newPlayer, playerTick, baseVelocityTick, rideBelt, setPush, clipBoxToBrush, clipBoxToGround, readyBrush, hullOf, INPUT_SPEED, surfaceOf } from './movement.js';
import { pushAway } from './pushaway.js';
import { ENV_VERTEX, ENV_VERTEX_MAIN, ENV_FRAGMENT, nearestCube } from './envmap.js';
import { titleMusic } from './music.js';
import { CHANGELOG } from './changelog.js';
import { CHANGELOG_EN } from './changelog-en.js';
import { missingFeatures } from './support.js';
import { MapFog } from './fog.js';
import { mapRopes } from './rope.js';
import { BEAM_TEX, HALO_TEX } from './lights.js';
import { L, EN, LANG, applyStatic, setLang, saveLang } from './i18n.js';

const $ = (id) => document.getElementById(id);
applyStatic();
// class names as the English game has them
if (EN) for (const c of CLASSES) c.name = c.id === 'heavy' ? 'Heavy' : c.id[0].toUpperCase() + c.id.slice(1);
if (EN) CS_CLASSES[0].name = 'Knife';
$('langBtn').lang = EN ? 'ko' : 'en';
$('langBtn').onclick = () => setLang(EN ? 'ko' : 'en');
// settings → 정보: on the title the page reloads in the new language; in a map it is kept for next time
for (const b of document.querySelectorAll('#setLang [data-l]')) {
  b.classList.toggle('on', b.dataset.l === LANG);
  b.onclick = () => {
    if (titleShown()) { setLang(b.dataset.l); return; }
    saveLang(b.dataset.l);
    for (const o of document.querySelectorAll('#setLang [data-l]')) o.classList.toggle('on', o === b);
    $('langNote').style.display = b.dataset.l === LANG ? 'none' : '';
  };
}

// Unofficial-project notice (title, map list, settings → 정보). The address is put together here so it is not plain text in the page.
{
  const mail = ['wiwwow1210', 'gmail.com'].join('@');
  for (const el of document.querySelectorAll('.legalText')) {
    el.textContent = L('비공식 팬 프로젝트이며 Valve와 관련이 없습니다. Team Fortress 2, Counter-Strike: Source와 그 게임 콘텐츠의 권리는 Valve에 있습니다. 삭제 요청: ',
      'Unofficial fan project, not affiliated with Valve. Team Fortress 2, Counter-Strike: Source and their game content belong to Valve. Takedown requests: ');
    const a = document.createElement('a');
    a.href = 'mailto:' + mail; a.textContent = mail;
    el.appendChild(a);
  }
}
// iOS: web pages get a tighter memory budget, and unknown extensions in accept= grey files out in the picker
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IN_ANDROID_APP = location.host === 'appassets.androidplatform.net';
// Android browser (not the app): official maps need the app (Steam's servers refuse web pages), so point to it
if (!IN_ANDROID_APP && /Android/i.test(navigator.userAgent)) document.getElementById('appPromo').style.display = '';
if (IS_IOS) document.getElementById('file').removeAttribute('accept');
document.addEventListener('gesturestart', (e) => e.preventDefault()); // no pinch zoom on iOS Safari
// right-drag looks around on PC: keep the browser's context menu out of the way (except in text fields)
document.addEventListener('contextmenu', (e) => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault(); });
// offline support when served from the web (not inside the Android app, which serves files itself)
if ('serviceWorker' in navigator && !IN_ANDROID_APP && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
const DEG = Math.PI / 180;

// ---------------------------------------------------------------- settings (saved in this browser)
const SETTINGS_KEY = 'vmfviewer.settings';
const SETTINGS_DEFAULT = { sens: 5, zoomTf: 1, zoomCs: 1, touch: 1, fov: 90, speedo: false, volume: 0.5, music: 0.6, ambient: 0.5, mixSteps: 1, mixShots: 1, mixDraw: 1, mixHit: 1, mixThings: 1, mixRegen: 1, mixZone: 1, mixMap: 1, mixMusic: 1, showFps: false, showPos: false, markers: false, quality: '', airAuto: true, airAccel: 10, knife: true, vmFov: 70, cross: 'game', crossOf: {}, keys: true, autoFull: true, cc: true, flySpeed: 900, titleMotion: true, fill: true, askDl: true }; // quality '': the device's default
// The sound settings are kept for each game: TF2's under their plain names, the others' with the game in front ("css.volume").
// A new one (games.js) starts with what is set for TF2.
const MIX_KEYS = ['mixSteps', 'mixShots', 'mixDraw', 'mixHit', 'mixThings', 'mixRegen', 'mixZone', 'mixMap', 'mixMusic'], SOUND_KEYS = ['volume', 'ambient', ...MIX_KEYS];
const soundKey = (k, game) => (game === DEFAULT_GAME ? k : `${game}.${k}`);
for (const { id } of GAME_LIST) for (const k of SOUND_KEYS) SETTINGS_DEFAULT[soundKey(k, id)] = SETTINGS_DEFAULT[k];
const SET = (() => {
  let v = {};
  try { v = JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch {}
  // markers used to be on by default and every save stored that: turn them off once for everyone
  if (v.markers && !v.markersV2) v.markers = false;
  if (v.markers && !matchMedia('(pointer: fine)').matches) v.markers = false; // only the M key turns them on and off now
  // the weapon size's default was the game's 54 until 1.16.8, and every save stored it: 70 for everyone who had not picked another
  if (v.vmFov === 54 && !v.vmFovV2) v.vmFov = 70;
  for (const { id } of GAME_LIST) for (const k of SOUND_KEYS) v[soundKey(k, id)] ??= v[k] ?? SETTINGS_DEFAULT[k];
  return { ...SETTINGS_DEFAULT, ...v, markersV2: true, vmFovV2: true };
})();
// Every sound is at the game's own volume times this one (the ambient ones: ambientVolume, the same scale).
// the effects setting as heard: 30% under the number shown, which was too loud even at its 0.5 (the user's ears)
// kind: one of the sound details (소리 세부 설정), 1 being the game's own balance
// The game the open map is played as (games.js): its rules, weapon, crosshair, names and sound settings
const playing = () => GAMES[(S.map && S.map.game) || DEFAULT_GAME];
const snd = (k) => SET[soundKey(k, playing().id)];
const fxVolume = (kind) => snd('volume') * 0.7 * snd('mix' + kind);
function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(SET)); } catch {} }


// ---------------------------------------------------------------- quality levels (화질 단계)
// high on PCs, mid on phones and tablets. Only low visibly gives up looks. ratio: most device pixels per CSS pixel;
// auto: automatic resolution; fade: scale on prop fade distances; tex/extTex: texture caps;
// dlights: per-pixel world lights on unbaked models. msaa and the texture caps apply when a map is opened.
// Quality levels are for the Android app only (user's decision): elsewhere the viewer draws at full quality, without
// prop fading or automatic resolution. Drawing less of what cannot be seen (prop batches, PVS, merged untextured
// faces) changes nothing on screen and is on everywhere (v1.10.3: badwater fell to 130 fps looking across the map).
const OPTIMIZE = IN_ANDROID_APP, CULL = true;
const FULL = { name: '최고', ratio: 2, msaa: true, auto: false, fade: 0, tex: 1024, extTex: 512, dlights: true };
const QUALITY = {
  high: { name: '높음', ratio: 2, msaa: true, auto: false, fade: 1, tex: 1024, extTex: 512, dlights: true },
  mid: { name: '보통', ratio: 1.5, msaa: true, auto: true, fade: 1, tex: 1024, extTex: 512, dlights: true },
  low: { name: '낮음', ratio: 1, msaa: false, auto: true, fade: 0.7, tex: 512, extTex: 256, dlights: false },
};
const qualityKey = () => (QUALITY[SET.quality] ? SET.quality : 'mid');
const Q = () => (OPTIMIZE ? QUALITY[qualityKey()] : FULL);
const HDR = !/[?&]nohdr\b/.test(location.search); // TF2 and CS:S: the high range light and the eye's own scale, as the game draws them, where the map has it. Without: for comparing
const texLimits = () => ({ maxTex: Math.min(IS_IOS ? 512 : 1024, Q().tex), maxExtTex: Math.min(IS_IOS ? 256 : 512, Q().extTex), old: OLD_LOAD, hdr: HDR, packed: !NO_PACKED && renderer.extensions.has('WEBGL_compressed_texture_s3tc') });
const OLD_LOAD = /[?&]old\b/.test(location.search), SHOW_TIME = OLD_LOAD || /[?&]time\b/.test(location.search); // ?old: maps open as up to v1.16.10-2, to compare; ?time: only says how long it took
const NO_PACKED = OLD_LOAD || /[?&]nopacked\b/.test(location.search); // for comparing pictures in tests

// ---------------------------------------------------------------- renderer
// low-latency canvas where the browser offers it: frames go to the screen without waiting for the page compositor
function makeRenderer(msaa) {
  const canvas = document.createElement('canvas');
  const attrs = { antialias: false, // the picture is antialiased where it is drawn (ccBegin), not once more on its way to the screen
    // not desynchronized: with that and no antialiasing the browser may show the canvas while it is being drawn, and it flickered black (v1.17.8)
    powerPreference: 'high-performance', alpha: false };
  const gl = canvas.getContext('webgl2', attrs);
  let r = null;
  if (gl) { try { r = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false }); } catch {} }
  r = r || new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  r.outputColorSpace = THREE.LinearSRGBColorSpace; // colors are already display-referred
  r.userData = { msaa };
  // Solid things: the nearest first, so that the card can skip what they cover; but changing the shader is dear, so not strictly
  const kind = (m) => { const p = r.properties.get(m).currentProgram; return p ? p.id : 0; };
  // by how far it is, in steps of 1.4 times; in a step a shader at a time, then a material, then by distance again
  const far = (o) => o.object.userData.near ?? o.z, step = (o) => Math.floor(2 * Math.log2(Math.max(64, far(o))));
  r.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || step(a) - step(b) || kind(a.material) - kind(b.material) || a.material.id - b.material.id || far(a) - far(b) || a.id - b.id);
  return r;
}
// automatic resolution: scale (0.6..1) on the level's pixel ratio, from the frame rate of the last second
const RES = { scale: 1, good: 0, t: 0, n: 0 };
const pixelRatio = () => Math.min(devicePixelRatio, Q().ratio) * (Q().auto ? RES.scale : 1);
function applyResolution() { renderer.setPixelRatio(pixelRatio()); renderer.setSize(innerWidth, innerHeight); }
let renderer = makeRenderer(Q().msaa);
applyResolution();
document.body.prepend(renderer.domElement);
// MSAA is fixed when the WebGL context is made: a new renderer when a map opens after the level changed it
function ensureRenderer() {
  if (renderer.userData.msaa === Q().msaa) return;
  const old = renderer;
  renderer = makeRenderer(Q().msaa);
  old.domElement.replaceWith(renderer.domElement);
  old.dispose();
  applyResolution();
}
function autoResolution(realDt) {
  if (!Q().auto || realDt > 0.5) { RES.t = 0; RES.n = 0; return; }
  RES.t += realDt; RES.n++;
  if (RES.t < 1) return;
  const f = RES.n / RES.t; RES.t = 0; RES.n = 0;
  let s = RES.scale;
  if (f < 50) { RES.good = 0; s = Math.max(0.6, s - 0.1); }
  else if (f >= 58) { if (++RES.good >= 3) { RES.good = 0; s = Math.min(1, s + 0.1); } }
  else RES.good = 0;
  s = Math.round(s * 10) / 10;
  if (s !== RES.scale) { RES.scale = s; applyResolution(); }
}
const SKY = new THREE.Color(0x9cbad6);
const scene = new THREE.Scene();
scene.background = SKY;
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 2, 80000);
camera.up.set(0, 0, 1);

var ZOOM = { on: false, k: 0, at: 0 }; // at: Counter-Strike's own field of view of the moment, 0 when none // a sniper's scope: on, and how far the view has gone in (0..1, a tenth of a second)
const zoomSens = () => (ZOOM.at ? (ZOOM.at < SET.fov ? ZOOM.at / SET.fov * SET.zoomCs : 1) : ZOOM.k > 0 ? (1 + (20 / SET.fov - 1) * ZOOM.k) * (1 + (SET.zoomTf - 1) * ZOOM.k) : 1); // the mouse is as much slower as the view is narrower, times what one sets (zoom_sensitivity_ratio, CS:GO's zoom_sensitivity_ratio_mouse)
var welcomeFov = 0; // while the welcome camera shows the map (showWelcome): its own field of view, if it has one
function setFov() {
  // TF2 fov_desired: horizontal degrees on a 4:3 reference, kept on any aspect ratio (wider screens see more)
  const hfov43 = (welcomeFov > 0 ? welcomeFov : ZOOM.at || SET.fov + (20 - SET.fov) * ZOOM.k) * DEG; // a sniper's scope: 20
  const vfov = 2 * Math.atan(Math.tan(hfov43 / 2) * 3 / 4);
  camera.fov = vfov / DEG;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
setFov();
addEventListener('resize', () => { applyResolution(); setFov(); });

const uniforms = {
  sunDir: { value: new THREE.Vector3(0.4, 0.3, -0.8).normalize() },
  sunColor: { value: new THREE.Vector3(1, 0.95, 0.88) },
  ambient: { value: new THREE.Vector3(0.75, 0.75, 0.82) },
  fogColor: { value: new THREE.Vector3() },
  expo: { value: new THREE.Vector3(1, 0.25, 1.6) }, // how bright all is drawn (exposure.js), how much bright light is squeezed (0: as the game, cut off at white), and what light counts for (1 with the eye's own scale, as the game; 1.6 with the squeeze)
  fogRange: { value: new THREE.Vector4(0, 0, 0, 0) }, // start, 1 / (end - start), most density (0: no fog), 1 = measured all round the eye
  alpha: { value: 1 },
  fadeScale: { value: 1 }, // quality level scale on prop fade distances
  useDl: { value: true },   // quality level: world lights on unbaked models
};
// a prop fading out near its fade distance drops pixels in a fixed noise pattern (no blending, no sorting)
const FADE_DITHER = `
  float fadeKeep(float fade) {
    if (fade >= 1.0) return 1.0;
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    return fade > n ? 1.0 : 0.0;
  }`;
function applyQuality() {
  applyResolution();
  uniforms.fadeScale.value = Q().fade || 1e9; // 0: props never fade
  uniforms.useDl.value = Q().dlights;
}
// fog in every shader: the share of the way from start to end, squared, mixed in linear light (the game's BlendPixelFog)
// what a shiny material mirrors, on top of its own light and squeezed by the same curve as that
const envAdd = (blend, light = 'vec3(1.0)') => `vec3 shine = vec3(0.0);
    #ifdef ENVMAP
    { vec3 m = mirrored(vUv, t.a, ${blend}, ${light}) * expo.z * expo.x; shine = unlit ? m : (c + m) / (1.0 + (c + m) * expo.y) - c / (1.0 + c * expo.y); }
    #endif`;
// the uniforms of a material's reflection, or null; near: the cube map nearest to the model
function envUniforms(m, T, near = -1) {
  const e = m.env, i = e ? (e.near ? near : e.cube) : -1, cube = i >= 0 && T && T.cubes ? T.cubes[i] : null;
  return NO_ENV || !cube ? null : { envCube: { value: cube }, envNormal: { value: e.bump ? T.texs[e.normal] : null }, envBump: { value: e.bump }, envNormal2: { value: e.normal2 >= 0 ? T.texs[e.normal2] : null }, envBump2: { value: e.normal2 >= 0 ? (e.mixes ? 2 : 1) : 0 }, envMask: { value: e.mask }, envPicture: { value: e.picture >= 0 ? T.texs[e.picture] : null },
    envTint: { value: new THREE.Vector3(...e.tint) }, envContrast: { value: e.contrast }, envSaturation: { value: e.saturation }, envFresnel: { value: e.fresnel }, envRanges: { value: new THREE.Vector4(...(e.ranges || [0, 0, 0, 0])) }, envEdge: { value: new THREE.Vector3(...(e.edge || [0, 0, 0])) }, envCurve: { value: new THREE.Vector3(...(e.curve || [1, 0, 1])) }, envLight: { value: new THREE.Vector3(...(e.light || [0, 0, 1])) } };
}
const NO_ENV = /[?&]noenvmap\b/.test(location.search); // for comparing pictures in tests
const FOG_GLSL = `
  uniform vec3 fogColor; uniform vec4 fogRange; uniform vec3 expo; varying vec3 vView;
  float fogAmount() { if (fogRange.z <= 0.0) return 0.0; float f = clamp(min(fogRange.z, ((fogRange.w > 0.5 ? length(vView) : -vView.z) - fogRange.x) * fogRange.y), 0.0, 1.0); return f * f; }
  vec3 withFog(vec3 c) {
    if (fogRange.z <= 0.0) return c;
    float f = clamp(min(fogRange.z, ((fogRange.w > 0.5 ? length(vView) : -vView.z) - fogRange.x) * fogRange.y), 0.0, 1.0);
    return f > 0.0 ? pow(mix(pow(max(c, vec3(0.0)), vec3(2.2)), pow(fogColor, vec3(2.2)), f * f), vec3(1.0 / 2.2)) : c;
  }`;
const NO_FOG = { value: new THREE.Vector4(0, 0, 0, 0) }; // for $nofog materials
function setFog(f) { // { color, start, end, max, radial } or null
  if (!f || !(f.max > 0)) { uniforms.fogRange.value.set(0, 0, 0, 0); return; }
  uniforms.fogColor.value.set(...f.color);
  uniforms.fogRange.value.set(f.start, f.end !== f.start ? 1 / (f.end - f.start) : 1, Math.min(1, f.max), f.radial ? 1 : 0);
}
const fogNow = () => [uniforms.fogColor.value.clone(), uniforms.fogRange.value.clone()];
const fogBack = ([c, v]) => { uniforms.fogColor.value.copy(c); uniforms.fogRange.value.copy(v); };
const vertexShader = `
  attribute vec3 color;
  varying vec3 vN; varying vec3 vC; varying vec2 vUv; varying vec3 vView;
  void main() {
    vN = normal; vC = color; vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const fragmentShader = `
  uniform vec3 sunDir; uniform vec3 sunColor; uniform vec3 ambient; ${FOG_GLSL} uniform float alpha;
  varying vec3 vN; varying vec3 vC; varying vec2 vUv;
  float grid(vec2 uv, float size, float width) {
    vec2 g = uv / size;
    vec2 d = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), 1e-4);
    return 1.0 - clamp(min(d.x, d.y) - width + 1.0, 0.0, 1.0);
  }
  void main() {
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    float hemi = mix(0.55, 0.95, n.z * 0.5 + 0.5);
    float side = 0.9 + 0.1 * abs(n.x);         // separate walls facing different ways
    float sun = max(dot(n, -sunDir), 0.0);
    vec3 light = ambient * hemi * side + sunColor * sun * 0.45;
    // texture alignment grid in texel space: thin every 128 texels, stronger at 512
    float g1 = grid(vUv, 128.0, 1.0), g2 = grid(vUv, 512.0, 1.5);
    vec3 col = vC * (1.0 - 0.10 * g1 - 0.14 * g2) * light;
    gl_FragColor = vec4(withFog(col), alpha);
  }`;

function makeMesh(buf, translucent) {
  if (!buf.positions.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(buf.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(buf.normals, 3));
  g.setAttribute('color', new THREE.BufferAttribute(buf.colors, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(buf.uvs, 2));
  g.computeBoundingSphere();
  const m = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, side: THREE.DoubleSide,
    uniforms: translucent ? { ...uniforms, alpha: { value: 0.55 } } : uniforms,
    transparent: translucent, depthWrite: !translucent,
  });
  const mesh = new THREE.Mesh(g, m);
  if (translucent) mesh.renderOrder = 1;
  return mesh;
}

// BSP: real textures + baked lightmaps
// Many textures of one size as the layers of one: what differs only in its texture is then drawn at once (layerArrays)
const LAYER_VERTEX = `
  #ifdef LAYERS
  attribute float layer; flat varying float vLayer;
  #endif`, LAYER_VERTEX_MAIN = `
    #ifdef LAYERS
    vLayer = layer;
    #endif`, LAYER_FRAGMENT = `
  #ifdef LAYERS
  uniform highp sampler2DArray maps; flat varying float vLayer;
  #ifdef TABLE
  uniform highp sampler2D table; // a row for each material (tableRow)
  #define picture(at) texture(maps, vec3(at, texelFetch(table, ivec2(0, int(vLayer + 0.5)), 0).x))
  #else
  #define picture(at) texture(maps, vec3(at, vLayer))
  #endif
  #else
  #define picture(at) texture2D(map, at)
  #endif`;
const NO_LAYERS = /[?&]nolayers\b/.test(location.search); // for comparing pictures in tests
const arrayKey = (t) => (t && t.mips && t.mips.length > 1 && !NO_LAYERS ? `${t.fmt}:${t.w}x${t.h}:${t.mips.length}` : null);
/** textures (their numbers in the map) of one arrayKey -> one texture, a layer each */
function layerArray(map, list) {
  const src = list.map((i) => map.textures[i]), a = src[0], mips = a.mips.map((m, l) => { const n = m.data.length, d = new Uint8Array(n * src.length); src.forEach((t, k) => d.set(t.mips[l].data, k * n)); return { data: d, width: m.width, height: m.height, depth: src.length }; });
  const t = new THREE.CompressedArrayTexture(mips, a.w, a.h, src.length, { dxt1: THREE.RGBA_S3TC_DXT1_Format, dxt3: THREE.RGBA_S3TC_DXT3_Format, dxt5: THREE.RGBA_S3TC_DXT5_Format }[a.fmt], THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = false; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
  t.onUpdate = () => { for (const m of mips) m.data = null; }; // on the card now
  if (S.mapTex) S.mapTex.push(t); return t;
}
const sameMips = (a, b) => a.mips.every((m, l) => m.data.length === b.mips[l].data.length);
const bspVertex = `
  attribute vec2 uv2; attribute float blend;
  #ifdef VCOLOR
  attribute vec3 wcol; attribute float pkind; varying vec3 vCol; varying float vKind;
  #endif
  varying vec2 vUv; varying vec2 vUv2; varying vec3 vView; varying float vBlend; ${ENV_VERTEX} ${LAYER_VERTEX}
  #ifdef SUN
  ${SUN_VERTEX}
  #endif
  void main() {
    vUv = uv; vUv2 = uv2; vBlend = blend; ${ENV_VERTEX_MAIN} ${LAYER_VERTEX_MAIN}
    #ifdef SUN
    ${SUN_VERTEX_MAIN}
    #endif
    #ifdef VCOLOR
    vCol = wcol; vKind = pkind;
    #endif
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
// Surfaces and models without a texture (official maps from Steam, no TF2 linked) get a drawn pattern and, for models,
// a colour by what they are made of (?nopattern for test pictures)
const patternOn = () => !/[?&]nopattern\b/.test(location.search);
// drawn patterns for untextured surfaces: brightness and colour by material kind (bsp.js surfaceKind)
const PATTERN_GLSL = `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
  float edge(float x, float w) { float d = min(fract(x), 1.0 - fract(x)); return 1.0 - smoothstep(0.0, w, d); }
  // brightness multiplier (about 1) of a drawn pattern, in texture tiles (uv 0..1 is one tile of the real texture)
  vec3 pattern(int k, vec2 uv, vec3 base) {
    float m = 1.0; vec3 col = base;
    if (k == 1) {            // wood: planks along u, grain, dark seams
      float row = floor(uv.y * 4.0);
      float g = vnoise(vec2(uv.x * 3.0 + h21(vec2(row, 1.0)) * 9.0, uv.y * 60.0)) * 0.6 + vnoise(vec2(uv.x * 1.2, uv.y * 14.0 + row)) * 0.4;
      m = 0.86 + 0.2 * g + (h21(vec2(row, 7.0)) - 0.5) * 0.16;
      m *= 1.0 - 0.45 * edge(uv.y * 4.0, 0.035);
      m *= 1.0 - 0.3 * edge(uv.x * 1.0 + h21(vec2(row, 3.0)), 0.01);
    } else if (k == 2) {     // brick: running bond, light mortar
      float row = floor(uv.y * 8.0);
      vec2 b = vec2(uv.x * 4.0 + mod(row, 2.0) * 0.5, uv.y * 8.0);
      float mortar = max(edge(b.x, 0.05), edge(b.y, 0.09));
      m = 0.88 + (h21(floor(b)) - 0.5) * 0.22 + (fbm(uv * 24.0) - 0.5) * 0.18;
      col = mix(base * m, mix(vec3(dot(base, vec3(0.33))), vec3(0.75), 0.4) * 1.0, mortar);
      return col;
    } else if (k == 3) {     // metal: brushed along u, panel seams, rust blotches
      m = 0.94 + 0.08 * vnoise(vec2(uv.x * 4.0, uv.y * 120.0)) + (fbm(uv * 3.0) - 0.5) * 0.2;
      m *= 1.0 - 0.35 * max(edge(uv.x * 2.0, 0.012), edge(uv.y * 2.0, 0.012));
    } else if (k == 4) {     // concrete, plaster: soft stains and speckle
      m = 0.9 + (fbm(uv * 3.0) - 0.5) * 0.28 + (h21(floor(uv * 256.0)) - 0.5) * 0.06;
    } else if (k == 5) {     // rock: strong, ridged
      float r = abs(fbm(uv * 4.0) - 0.5) * 2.0;
      m = 0.72 + 0.45 * fbm(uv * 6.0 + 3.0) - 0.25 * (1.0 - smoothstep(0.0, 0.12, r));
    } else if (k == 6) {     // dirt, sand, gravel
      m = 0.85 + (fbm(uv * 5.0) - 0.5) * 0.35 + (h21(floor(uv * 180.0)) - 0.5) * 0.18;
    } else if (k == 7) {     // grass: green speckle
      float n = fbm(uv * 10.0); m = 0.8 + 0.4 * n;
      col = mix(base, base * vec3(0.85, 1.12, 0.8), h21(floor(uv * 220.0)) * 0.6);
    } else if (k == 8) {     // tile: grout grid
      m = 0.96 + (h21(floor(uv * 4.0)) - 0.5) * 0.1;
      m *= 1.0 - 0.4 * max(edge(uv.x * 4.0, 0.03), edge(uv.y * 4.0, 0.03));
    }
    return col * m;
  }
`;
// colour of an untextured model part by kind (a model texture's own average colour is not in any file we have)
const KIND_COLOR = [null, [0.42, 0.28, 0.17], [0.48, 0.24, 0.17], [0.42, 0.43, 0.45], [0.52, 0.5, 0.47], [0.43, 0.41, 0.38], [0.44, 0.35, 0.24], [0.3, 0.4, 0.2], [0.66, 0.66, 0.63]];
function modelKind(model, mat) {
  if (!patternOn() || mat.tex >= 0 || !mat.kind) return 0;
  return mat.kindGuess && model.surfKind ? model.surfKind : mat.kind;
}
// CS:GO: $detail as the public shaders mix it (common_ps_fxc.h TextureCombine), in linear light: 0 the texture times twice this one as it is, 1 added, 2 laid over by its alpha
const DETAIL_GLSL = `
  #ifdef TABLE
  uniform highp sampler2DArray details; int detailMode; vec2 detailScale; float detailFactor, detailLayer, secondLayer; // secondLayer: of $basetexture2, or under 0
  void detailRow() { int r = int(vLayer + 0.5); vec4 a = texelFetch(table, ivec2(7, r), 0), b = texelFetch(table, ivec2(8, r), 0); detailLayer = a.x; detailMode = int(floor(a.y + 0.5)); detailScale = a.zw; detailFactor = b.x; secondLayer = b.y; }
  #define detailAt(at) texture(details, vec3(at, detailLayer))
  #else
  uniform sampler2D detail; uniform int detailMode; uniform vec2 detailScale; uniform float detailFactor;
  #define detailAt(at) texture2D(detail, at)
  #endif
  vec3 detailed(vec3 c, vec2 uv) {
    vec4 d = detailAt(uv * detailScale);
    if (detailMode == 0) return c * mix(vec3(1.0), d.rgb * 2.0, detailFactor);
    d.rgb = pow(d.rgb, vec3(2.2));
    return detailMode == 1 ? c + d.rgb * detailFactor : mix(c, d.rgb, d.a * detailFactor);
  }`;
// CS:GO: $decaltexture, on the second texture coordinates: $decalblendmode 0 laid over by its alpha (labels), 1 multiplied (dirt and shade). Not in public code; Nuke's tank, dome and crates come out as in the game
const OVER_GLSL = `
  uniform sampler2D overMap; uniform int overMode; varying vec2 vOver;
  vec3 overlaid(vec3 c) { vec4 q = texture2D(overMap, vOver); q.rgb = pow(q.rgb, vec3(2.2)); return overMode == 1 ? c * q.rgb : mix(c, q.rgb, q.a); }`;
const hasOver = (m, me, T) => !!(m.over >= 0 && me.uv2s && T && T.texs[m.over]), overUniforms = (m, T) => ({ overMap: { value: T.texs[m.over] }, overMode: { value: m.overMode } });
const detailScaleOf = (m) => new THREE.Vector2(...(Array.isArray(m.detailScale) ? m.detailScale : [m.detailScale || 4, m.detailScale || 4]));
const detailUniforms = (m, T) => ({ detail: { value: T.texs[m.detail] }, detailMode: { value: m.detailMode }, detailScale: { value: detailScaleOf(m) }, detailFactor: { value: m.detailFactor ?? 1 } });
const hasDetail = (m, T) => !!(m.detailLinear && m.detail >= 0 && T && T.texs[m.detail]); // on models; the other games' are not drawn yet
const bspFragment = `
  uniform sampler2D map; uniform sampler2D lightmap; uniform bool hasMap; uniform vec3 color; uniform vec2 scroll; uniform float time;
  uniform bool alphaTest; uniform float alpha; uniform bool solid; ${FOG_GLSL} ${LAYER_FRAGMENT}
  #ifdef TABLE
  uniform highp sampler2DArray maps2;
  #else
  uniform sampler2D map2; uniform bool hasMap2;
  #endif
  // WorldVertexTransition: second texture, mixed by vertex alpha
  ${DETAIL_GLSL} uniform bool detailLinear;
  uniform int kind; uniform vec3 tint; uniform bool unlit;
  uniform int glow; uniform vec3 glowTint; uniform sampler2D glowMask; // $selfillum: 0 none, 1 by the texture's alpha, 2 by its own picture
  varying vec2 vUv; varying vec2 vUv2; varying float vBlend;
  #ifdef VCOLOR
  varying vec3 vCol; varying float vKind;
  #endif
  ${PATTERN_GLSL}
  uniform bool opaque; ${ENV_FRAGMENT}
  #ifdef SUN
  ${SUN_FRAGMENT}
  #endif
  void main() {
    #ifdef TABLE
    detailRow();
    #endif
    vec4 t = hasMap ? picture(vUv + fract(scroll * time)) : vec4(1.0);
    #ifdef TABLE
    if (secondLayer >= 0.0) t.rgb = mix(t.rgb, texture(maps2, vec3(vUv, secondLayer)).rgb, clamp(vBlend, 0.0, 1.0));
    #else
    if (hasMap2) t.rgb = mix(t.rgb, texture2D(map2, vUv).rgb, clamp(vBlend, 0.0, 1.0));
    #endif
    if (alphaTest && t.a < 0.5) discard;
    // $detail on the gamma-space colour: 0 = mod2x (128 is neutral), 1 = added, 2 = laid over by its alpha
    if (detailMode >= 0 && !detailLinear) {
      vec4 d = detailAt(vUv * detailScale);
      if (detailMode == 0) t.rgb *= mix(vec3(1.0), d.rgb * 2.0, detailFactor);
      else if (detailMode == 1) t.rgb += d.rgb * detailFactor;
      else t.rgb = mix(t.rgb, d.rgb, d.a * detailFactor);
      t.rgb = min(t.rgb, vec3(1.0));
    }
    #ifdef VCOLOR
    vec3 albedo = vCol;                                             // merged untextured surfaces: colour per vertex
    int k = int(vKind + 0.5);
    if (k > 0) { vec2 fw = fwidth(vUv); albedo = mix(albedo, pattern(k, vUv, albedo), 1.0 - smoothstep(0.004, 0.02, max(fw.x, fw.y))); }
    #else
    vec3 albedo = hasMap ? pow(t.rgb, vec3(2.2)) : color;          // texdata reflectivity is already linear
    if (!hasMap && kind > 0) {
      vec2 fw = fwidth(vUv);                                         // fade the pattern out where it would shimmer
      float near = 1.0 - smoothstep(0.004, 0.02, max(fw.x, fw.y));
      albedo = mix(albedo, pattern(kind, vUv, albedo), near);
    }
    #endif
    if (detailMode >= 0 && detailLinear && hasMap) albedo = detailed(albedo, vUv);
    if (hasMap) albedo *= tint;
    vec4 lm = texture2D(lightmap, vUv2); vec3 light = pow(lm.rgb, vec3(2.2)) * 4.0;
    #ifdef SUN
    light = sunLight(light, lm.a);
    #endif
    vec3 c = albedo * light * expo.z * expo.x;
    ${envAdd('clamp(vBlend, 0.0, 1.0)', 'light')}
    c = c / (1.0 + c * expo.y);
    if (unlit) c = albedo * expo.x; // UnlitGeneric: the texture as it is
    if (glow > 0) c = mix(c, glowTint * albedo * expo.x, glow == 2 ? texture2D(glowMask, vUv).rgb : vec3(t.a));
    c = pow(c + shine, vec3(1.0 / 2.2));
    c = withFog(c);
    gl_FragColor = vec4(c, alpha * (hasMap && glow == 0 && !solid && !opaque ? t.a : 1.0));
  }`;

// a baked cube map (bsp.js cubeLevels) as a texture
function cubeTexture(c) {
  const full = c.at(-1).size === 1, faces = c.map((l) => l.faces.map((d) => new THREE.DataTexture(d, l.size, l.size, THREE.RGBAFormat, THREE.HalfFloatType)));
  const t = new THREE.CubeTexture(faces[0], THREE.CubeReflectionMapping, undefined, undefined, THREE.LinearFilter, full && c.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, THREE.RGBAFormat, THREE.HalfFloatType);
  t.generateMipmaps = false; if (full) t.mipmaps = faces.slice(1).map((image) => ({ image })); t.needsUpdate = true;
  return t;
}
function bspTextures(map) {
  const lm = new THREE.DataTexture(map.lightmap.data, map.lightmap.w, map.lightmap.h, THREE.RGBAFormat);
  lm.minFilter = lm.magFilter = THREE.LinearFilter; lm.generateMipmaps = false; lm.needsUpdate = true;
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const texs = map.textures.map((t) => {
    // compressed as in the game's file where the card takes that (bsp.js packedVtf), with the file's own smaller levels
    const tex = t.mips ? new THREE.CompressedTexture(t.mips, t.w, t.h, { dxt1: THREE.RGBA_S3TC_DXT1_Format, dxt3: THREE.RGBA_S3TC_DXT3_Format, dxt5: THREE.RGBA_S3TC_DXT5_Format }[t.fmt]) : new THREE.DataTexture(t.data, t.w, t.h, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = !t.mips; tex.anisotropy = aniso; tex.needsUpdate = true;
    return tex;
  });
  // water: normal map frames as an array texture; a baked cube map only as its six average colours (they are tiny
  // and blurry anyway: 16-32 px)
  const water = (map.waterTex || []).map((w) => {
    if (w.kind === 'cube') return { env: w.faces.map((d) => { const c = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { c[0] += d[i]; c[1] += d[i + 1]; c[2] += d[i + 2]; } const n = d.length / 4 * 255; return new THREE.Vector3(c[0] / n, c[1] / n, c[2] / n); }) };
    const t = new THREE.DataArrayTexture(w.data, w.w, w.h, w.n);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
    return { tex: t, n: w.n };
  });
  const cubes = (map.cubes || []).map(cubeTexture);
  return { lm, texs, water, cubes, sunny: !!(map.sunny && map.sunCol && !NO_SUN) };
}
// Untextured opaque surfaces (no texture found, as with official maps from Steam) differ only by their colour:
// one mesh per area for all of them, the colour per vertex. Same picture, far fewer draw calls.
const glowOf = (m, T) => ({ glow: { value: m.glow ? (m.glow.mask >= 0 ? 2 : 1) : 0 }, glowTint: { value: new THREE.Vector3(...(m.glow ? m.glow.tint : [1, 1, 1])) }, glowMask: { value: m.glow && m.glow.mask >= 0 ? T.texs[m.glow.mask] : null } });
// overlays and decals: a level after another (2, 2.1 ... 2.4), in a level as the map lists them (bsp.js decalGroup)
const decalOrder = (over) => 2 + (over >> 16) * 0.1 + (over & 65535) / 65536 * 0.03;
const plainGroup = (g) => { const m = g.mat; return m.tex < 0 && !m.unlit && !m.nofog && !m.refract && !m.additive && !m.translucent && !m.alphatest && !g.blends && !g.decal && !(m.detail >= 0) && g.positions.length; };
function mergePlain(list, T) {
  let n = 0;
  for (const g of list) n += g.positions.length / 3;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), uv2 = new Float32Array(n * 2), col = new Float32Array(n * 3), kind = new Float32Array(n);
  const sigs = list.some((g) => g.sigs) ? new Int32Array(n / 3).fill(-1) : null;
  let v = 0;
  for (const g of list) {
    const c = g.positions.length / 3;
    if (sigs && g.sigs) sigs.set(g.sigs, v / 3);
    pos.set(g.positions, v * 3); nrm.set(g.normals, v * 3); uv.set(g.uvs, v * 2); uv2.set(g.uv2s, v * 2);
    for (let i = 0; i < c; i++) col.set(g.mat.color, (v + i) * 3);
    if (patternOn() && g.mat.kind) kind.fill(g.mat.kind, v, v + c); // drawn pattern per vertex (all the same in a face)
    v += c;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('uv2', new THREE.BufferAttribute(uv2, 2));
  geo.setAttribute('wcol', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('pkind', new THREE.BufferAttribute(kind, 1));
  geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    vertexShader: bspVertex, fragmentShader: bspFragment, side: THREE.DoubleSide, defines: { VCOLOR: '', ...(T.sunny ? { SUN: '' } : {}) },
    uniforms: {
      ...(T.sunny ? sunUniforms : {}),
      map: { value: null }, hasMap: { value: false }, lightmap: { value: T.lm }, color: { value: new THREE.Vector3() }, alphaTest: { value: false },
      alpha: { value: 1 }, fogColor: uniforms.fogColor, expo: uniforms.expo, fogRange: uniforms.fogRange, map2: { value: null }, hasMap2: { value: false },
      detail: { value: null }, detailMode: { value: -1 }, detailScale: { value: new THREE.Vector2(4, 4) }, detailLinear: { value: false }, detailFactor: { value: 1 }, scroll: { value: new THREE.Vector2() }, time: WATER.time, tint: { value: new THREE.Vector3(1, 1, 1) }, unlit: { value: false }, ...glowOf({}, T),
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.area = list[0].area || 0;
  if (sigs) mesh.userData.pvs = pvsIndex(geo, sigs);
  return mesh;
}
// Textures, by their numbers in the map, gathered by size and kind into layers; the texture itself is made when all are in
class Layers {
  constructor(map) { this.map = map; this.sets = new Map(); }
  /** -> [the set's key, the layer] or null: not a texture that can be put with others */
  add(i) {
    const t = this.map.textures[i], k = arrayKey(t); if (!k) return null; let n = 0, s;
    for (;; n++) { const key = k + '#' + n; s = this.sets.get(key); if (!s) this.sets.set(key, s = { key, list: [], of: new Map(), tex: null }); if (s.of.has(i)) break; if (s.list.length < 256 && (!s.list.length || sameMips(t, this.map.textures[s.list[0]]))) { s.of.set(i, s.list.length); s.list.push(i); break; } }
    return [s.key, s.of.get(i)];
  }
  tex(key) { const s = this.sets.get(key); return s && (s.tex || (s.tex = layerArray(this.map, s.list))); }
  /** the cube maps of the surroundings, by their size -> [the set's key, the first of its six layers] */
  cube(i) {
    const c = this.map.cubes[i], k = `cube${c[0].size}:${c.at(-1).size === 1 ? c.length : 1}`, most = Math.floor(Math.min(2048, renderer.getContext().getParameter(0x88ff)) / 6); let n = 0, s; // MAX_ARRAY_TEXTURE_LAYERS
    for (;; n++) { const key = k + '#' + n; s = this.sets.get(key); if (!s) this.sets.set(key, s = { key, list: [], of: new Map(), tex: null }); if (s.of.has(i)) break; if (s.list.length < most) { s.of.set(i, s.list.length); s.list.push(i); break; } }
    return [s.key, s.of.get(i) * 6];
  }
  cubes(key) {
    const s = this.sets.get(key); if (s.tex) return s.tex; const gl = renderer.getContext(), first = this.map.cubes[s.list[0]], levels = first.at(-1).size === 1 ? first.length : 1;
    const t = s.tex = new THREE.DataArrayTexture(null, 1, 1, 1), g = gl.createTexture(); renderer.properties.get(t).__webglTexture = g; t.levels = levels - 1; t.addEventListener('dispose', () => gl.deleteTexture(g)); if (S.mapTex) S.mapTex.push(t);
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, g); for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, 4]]) gl.pixelStorei(k, v);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA16F, first[0].size, first[0].size, s.list.length * 6);
    s.list.forEach((i, k) => { for (let l = 0; l < levels; l++) this.map.cubes[i][l].faces.forEach((d, f) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, k * 6 + f, first[l].size, first[l].size, 1, gl.RGBA, gl.HALF_FLOAT, d)); });
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    return t;
  }
}
/** a material's place in a table with others of its kind: how it mirrors (u: its envUniforms, or null), its $detail, its second texture
 *  -> { key: what they must have in common, sets, row: its numbers } or null: it cannot be with others */
function tableRow(L, m, u, T, detail, two) {
  const e = u && m.env; if (e && e.normal2 >= 0) return null;
  const none = ['', 0], a = L.add(m.tex), n = e && e.bump ? L.add(e.normal) : none, p = e && e.picture >= 0 ? L.add(e.picture) : none, d = detail ? L.add(m.detail) : none, b = two ? L.add(m.tex2) : none; if (!a || !n || !p || !d || !b) return null;
  const v = (k) => u[k].value.toArray(), c = e ? L.cube(T.cubes.indexOf(u.envCube.value)) : none, z = detailScaleOf(m), sets = [a[0], n[0], p[0], c[0], d[0], b[0]];
  const mirror = e ? [e.mask, e.contrast, e.saturation, e.fresnel, ...v('envTint'), c[1], ...v('envRanges'), ...v('envEdge'), 0, ...v('envCurve'), 0, ...v('envLight'), 0] : new Array(24).fill(0);
  return { key: 'table' + sets.join('|'), sets, row: [a[1], n[1], p[1], e ? e.bump : 0, ...mirror, d[1], detail ? m.detailMode : -1, z.x, z.y, m.detailFactor ?? 1, two ? b[1] : -1, 0, 0] };
}
/** rows -> the uniforms of all of them together */
function tableUniforms(L, sets, rows) {
  const d = new Float32Array(rows.length * 36); rows.forEach((r, k) => d.set(r, k * 36)); const t = new THREE.DataTexture(d, 9, rows.length, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; if (S.mapTex) S.mapTex.push(t);
  const [a, n, p, , q, b] = sets.map((k, i) => k && i !== 3 && L.tex(k)), c = sets[3] ? L.cubes(sets[3]) : null; // what a kind does not have is never read, but must be a picture of layers
  return { maps: { value: a }, envNormals: { value: n || a }, envPictures: { value: p || a }, ...(c ? { envCubes: { value: c }, envLevels: { value: c.levels } } : {}), details: { value: q || a }, maps2: { value: b || a }, table: { value: t } };
}
// a list of rows without doubles, and the place of one in it
const rowOf = (rows, row) => { const k = row.join(); let i = rows.findIndex((r) => r.join() === k); if (i < 0) { i = rows.length; rows.push(row); } return i; };
/** may what is in different areas be drawn at once? then its runs know their area (updateRuns) */
const canMerge = (map) => !!(map.vis && CULL && !NO_PVS && MULTI() && !NO_LAYERS);
/** world groups that differ only in their texture, or in how they mirror the same surroundings, as one each; the others as they are */
function layerGroups(map, groups, T) {
  const same = new Map(), out = [], L = new Layers(map), sky = skyAreas(map);
  for (const g of groups) {
    const m = g.mat; let k = null, row = null;
    if (!g.decal && g.positions.length && m.tex >= 0 && !(m.water || m.refract || m.additive || m.mod2x || m.translucent || m.alphatest || m.glow || m.alpha < 1)) {
      const u = envUniforms(m, T), detail = m.detail >= 0, two = !!(g.blends && m.tex2 >= 0); // as makeBspMeshes has them
      if (u || detail || two) { row = tableRow(L, m, u, T, detail, two); k = row && row.key + (detail ? !!m.detailLinear : ''); } else { const a = L.add(m.tex); if (a) { row = { layer: a[1], sets: [a[0]] }; k = a[0]; } }
    }
    if (!k) { out.push(g); continue; }
    const a = g.area || 0, key = [k, sky && sky.has(a) ? 'sky' + a : '', m.unlit, m.nofog, m.opaque, m.nocull, m.tint, m.scroll].join('|'); if (!same.has(key)) same.set(key, []); same.get(key).push([g, row]);
  }
  for (const list of same.values()) {
    if (list.length < 2) { out.push(...list.map((x) => x[0])); continue; }
    const n = list.reduce((s, [g]) => s + g.positions.length / 3, 0), [g0, r0] = list[0], rows = [], skyArea = sky && sky.has(g0.area || 0) ? g0.area : 0;
    const r = { ...g0, name: 'layers', area: skyArea, positions: new Float32Array(n * 3), normals: new Float32Array(n * 3), uvs: new Float32Array(n * 2), uv2s: new Float32Array(n * 2), sigs: list.some(([g]) => g.sigs) ? new Int32Array(n / 3).fill(-1) : null, layers: new Uint16Array(n), blends: list.some(([g]) => g.blends) ? new Float32Array(n) : null, areas: skyArea ? null : new Uint16Array(n / 3) }; let v = 0;
    for (const [g, w] of list) {
      const c = g.positions.length / 3; r.positions.set(g.positions, v * 3); r.normals.set(g.normals, v * 3); r.uvs.set(g.uvs, v * 2); r.uv2s.set(g.uv2s, v * 2); if (g.sigs) r.sigs.set(g.sigs, v / 3); if (g.blends) r.blends.set(g.blends, v); if (r.areas) r.areas.fill(g.area || 0, v / 3, (v + c) / 3);
      r.layers.fill(w.row ? rowOf(rows, w.row) : w.layer, v, v + c); v += c;
    }
    r.with = r0.row ? tableUniforms(L, r0.sets, rows) : { maps: { value: L.tex(r0.sets[0]) } }; r.table = !!r0.row; r.mirrors = !!(r0.row && r0.sets[3]); out.push(r);
  }
  return out;
}
function makeBspMeshes(groups, T, fades = false, map = null) { // fades: an entity that can be seen through (fadeOf); map: the world's, whose groups may be put together
  const meshes = [], plain = new Map(); if (map && canMerge(map)) groups = layerGroups(map, groups, T);
  for (const g of groups) if (plainGroup(g)) { const a = g.area || 0; if (!plain.has(a)) plain.set(a, []); plain.get(a).push(g); }
  if (!CULL || fades) plain.clear();
  for (const list of plain.values()) if (list.length > 1) meshes.push(mergePlain(list, T));
  for (const g of groups) {
    if (!g.positions.length) continue;
    if (CULL && !fades && plainGroup(g) && plain.get(g.area || 0).length > 1) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(g.normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(g.uvs, 2));
    geo.setAttribute('uv2', new THREE.BufferAttribute(g.uv2s, 2));
    if (g.blends) geo.setAttribute('blend', new THREE.BufferAttribute(g.blends, 1));
    if (g.layers) geo.setAttribute('layer', new THREE.BufferAttribute(g.layers, 1));
    geo.computeBoundingSphere();
    const m = g.mat;
    if (m.water) { meshes.push(makeWaterMesh(geo, g, T)); continue; }
    if (m.refract) { const r = makeRefractMesh(geo, g, T); if (r) meshes.push(r); continue; }
    if (m.additive) {
      if (m.tex >= 0) { const am = new THREE.Mesh(geo, m.glare ? glareMaterial(T.texs[m.tex], m, T) : additiveMaterial(T.texs[m.tex])); am.renderOrder = 3; am.userData.area = g.area || 0; meshes.push(am); }
      continue;
    }
    if (m.mod2x && m.tex >= 0) { const am = new THREE.Mesh(geo, mod2xMaterial(T.texs[m.tex], m.nofog)); am.renderOrder = g.decal ? decalOrder(g.over) + 0.04 : 2; am.userData.area = g.area || 0; if (g.sigs && CULL) am.userData.pvs = pvsIndex(geo, g.sigs); meshes.push(am); continue; }
    const translucent = !!m.translucent, env = g.layers ? (g.mirrors ? {} : null) : envUniforms(m, T);
    // Brush faces have one side, like in the game: drawing the back too made glass flush against a wall
    // flicker through it (its back face lies exactly on the wall). Fences and grates ($alphatest, often $nocull)
    // keep both sides.
    const mat = new THREE.ShaderMaterial({
      vertexShader: bspVertex, fragmentShader: bspFragment, side: m.alphatest ? THREE.DoubleSide : THREE.FrontSide,
      transparent: translucent || fades, depthWrite: !translucent && !fades, defines: { ...(T.sunny && !m.unlit ? { SUN: '' } : {}), ...(env ? { ENVMAP: '' } : {}), ...(g.layers ? { LAYERS: '' } : {}), ...(g.table ? { TABLE: '' } : {}) },
      uniforms: {
        ...env, ...g.with, opaque: { value: !!m.opaque },
        ...(T.sunny && !m.unlit ? sunUniforms : {}), solid: { value: fades && !translucent && !m.alphatest }, map: { value: m.tex >= 0 && !g.layers ? T.texs[m.tex] : null }, hasMap: { value: m.tex >= 0 }, lightmap: { value: T.lm },
        color: { value: new THREE.Vector3(...m.color) }, alphaTest: { value: !!m.alphatest }, kind: { value: patternOn() ? m.kind || 0 : 0 },
        alpha: { value: m.tex < 0 ? (translucent ? 0.6 : 1) : m.alpha ?? 1 }, fogColor: uniforms.fogColor, expo: uniforms.expo, fogRange: m.nofog ? NO_FOG : uniforms.fogRange,
        tint: { value: new THREE.Vector3(...(m.tint || [1, 1, 1])) }, unlit: { value: !!m.unlit }, ...glowOf(m, T),
        map2: { value: g.blends && m.tex2 >= 0 ? T.texs[m.tex2] : null }, hasMap2: { value: !!(g.blends && m.tex2 >= 0) },
        detail: { value: m.detail >= 0 ? T.texs[m.detail] : null }, detailMode: { value: m.detail >= 0 ? m.detailMode : -1 },
        detailScale: { value: detailScaleOf(m) }, detailLinear: { value: !!m.detailLinear }, detailFactor: { value: m.detailFactor ?? 1 },
        scroll: { value: new THREE.Vector2(...(m.scroll || [0, 0])) }, time: WATER.time,
      },
    });
    if (g.decal) { mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -4; }
    const mesh = new THREE.Mesh(geo, mat);
    if (g.sigs && CULL) { const P = mesh.userData.pvs = pvsIndex(geo, g.sigs, null, g.areas); if (g.areas) P.area = Uint16Array.from(P.part); }
    if (translucent || fades) mesh.renderOrder = g.decal ? decalOrder(g.over) : 1; mesh.userData.over = g.over;
    if (fades) mesh.userData.alpha = mat.uniforms.alpha.value;
    mesh.userData.area = g.area || 0;
    meshes.push(mesh);
  }
  return meshes;
}

// ---------------------------------------------------------------- water
// Source's Water shader, as 2fort uses it: an animated normal map ($normalmap frames at 30 fps, moved about by the
// Sine proxies of $bumptransform), the view below the surface bent by it ($refractamount), murk that thickens with
// the depth of water looked through ($fogcolor from $fogstart to $fogend), and the map's cube map reflected more the
// flatter the view (Fresnel). Seen from below, the settings of its $bottommaterial.
// Refraction needs the picture and depth behind the water: when water is on screen the frame is drawn without it
// into WATER.rt, copied to the screen with its depth, and the water drawn over it (WATER_LAYER;
// layer 1 is what closed area portals hide). The low quality level
// skips that and draws see-through water.
const WATER_LAYER = 2;
const WATER = { rt: null, size: new THREE.Vector2(), blit: null, time: { value: 0 }, meshes: [] };
const waterShared = {
  time: WATER.time, sceneTex: { value: null }, sceneDepth: { value: null }, screenSize: { value: new THREE.Vector2(1, 1) },
  cNear: { value: 2 }, cFar: { value: 80000 }, refractOn: { value: false },
};
const waterVertex = `
  varying vec2 vUv; varying vec3 vWorld; varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz;
    vec4 mv = viewMatrix * w; vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const waterFragment = `
  precision highp sampler2DArray;
  uniform sampler2DArray nFrames; uniform float nCount; uniform bool hasN;
  uniform float time; uniform sampler2D sceneTex; uniform sampler2D sceneDepth; uniform vec2 screenSize;
  uniform float cNear; uniform float cFar; uniform bool refractOn;
  uniform vec3 wFog; uniform vec2 wFogRange; uniform vec3 uFog; uniform vec2 uFogRange; uniform vec3 uTint;
  uniform float refractAmt; uniform vec3 refrTint; uniform vec3 reflTint; uniform vec3 env[6];
  ${FOG_GLSL}
  varying vec2 vUv; varying vec3 vWorld;
  float linDepth(float d) { float z = d * 2.0 - 1.0; return 2.0 * cNear * cFar / (cFar + cNear - z * (cFar - cNear)); }
  vec3 waveNormal(vec2 uv) {
    if (hasN) {
      float t = time * 15.0;   // every second frame of the 30 fps animation, blended
      float f0 = mod(floor(t), nCount), f1 = mod(f0 + 1.0, nCount);
      vec3 a = texture(nFrames, vec3(uv, f0)).xyz, b = texture(nFrames, vec3(uv, f1)).xyz;
      return mix(a, b, fract(t)) * 2.0 - 1.0; // a cheap copy keeps no strength of its own (alpha): it is 1 in the game's
    }
    vec2 p = vWorld.xy;        // no texture: a few moving waves instead
    float x = sin(p.x * 0.09 + time * 1.3) * 0.07 + sin((p.x + p.y) * 0.062 - time * 0.9) * 0.06 + sin(p.y * 0.22 + p.x * 0.14 + time * 2.1) * 0.04;
    float y = cos(p.y * 0.082 + time * 1.1) * 0.07 + cos((p.x - p.y) * 0.054 + time * 0.8) * 0.06 + cos(p.x * 0.24 - p.y * 0.1 - time * 1.9) * 0.04;
    return vec3(x, y, 1.0);
  }
  void main() {
    float vDepth = -vView.z;
    vec2 drift = vec2(-0.5 * sin(6.2832 * time / 16.0), 0.5 * sin(6.2832 * time / 24.0));
    vec3 n = waveNormal(vUv + drift);
    n = normalize(vec3(n.xy, max(n.z, 0.25)));
    bool below = cameraPosition.z < vWorld.z;
    vec3 N = below ? vec3(n.xy, -n.z) : n;
    vec3 toEye = cameraPosition - vWorld;
    vec3 V = normalize(toEye);
    float F = pow(1.0 - clamp(dot(V, N), 0.0, 1.0), 5.0);
    vec3 R = reflect(-V, N), rp = max(R, 0.0), rn = max(-R, 0.0);
    vec3 envC = env[0] * rp.x * rp.x + env[1] * rn.x * rn.x + env[2] * rp.y * rp.y + env[3] * rn.y * rn.y + env[4] * rp.z * rp.z + env[5] * rn.z * rn.z;
    vec3 fogC = below ? uFog : wFog;
    vec2 range = below ? uFogRange : wFogRange;
    vec3 c; float alpha = 1.0;
    if (refractOn) {
      vec2 suv = gl_FragCoord.xy / screenSize;
      // as the game (water_ps2x_helper.h): the screen position moved by normal.xy × $refractamount × how deep the water is there, against $fogend
      float reach = max(range.y - range.x, 1.0), slant = length(toEye) / max(vDepth, 1.0);
      float deep = below ? 1.0 : clamp(max(linDepth(texture(sceneDepth, suv).r) - vDepth, 0.0) * slant / reach, 0.0, 1.0);
      vec2 uv2 = suv + n.xy * refractAmt * deep;
      float sd = linDepth(texture(sceneDepth, uv2).r);
      if (sd < vDepth) { uv2 = suv; sd = linDepth(texture(sceneDepth, suv).r); } // that spot is in front of the water
      float thick = max(sd - vDepth, 0.0) * length(toEye) / max(vDepth, 1.0);       // water looked through
      float murk = below ? clamp((thick - range.x) / reach, 0.0, 1.0) : clamp(clamp(thick / reach, 0.0, 1.0) - 0.05, 0.0, 1.0);
      if (!below) F *= clamp((clamp(thick / reach, 0.0, 1.0) - 0.05) * 20.0, 0.0, 1.0); // no mirror at the very edge
      vec3 refr = mix(texture(sceneTex, uv2).rgb * (below ? uTint : refrTint), fogC, murk);
      c = below ? refr : mix(refr, envC * reflTint, F);
    } else {
      c = mix(fogC, envC * reflTint, F);
      alpha = below ? 0.6 : mix(0.82, 1.0, F);
    }
    c = withFog(c);
    gl_FragColor = vec4(c, alpha);
  }`;
function makeWaterMesh(geo, g, T) {
  const w = g.mat.water, nt = w.normalTex >= 0 ? T.water[w.normalTex] : null, cube = w.envTex >= 0 ? T.water[w.envTex] : null;
  const v3 = (a) => new THREE.Vector3(...a);
  // no cube map: sky above, murk below
  const env = cube ? cube.env : [0, 1, 2, 3, 4, 5].map((i) => i === 4 ? new THREE.Vector3(SKY.r, SKY.g, SKY.b) : i === 5 ? v3(w.fogColor) : new THREE.Vector3(SKY.r, SKY.g, SKY.b).lerp(v3(w.fogColor), 0.5));
  const u = w.under || w;
  const mat = new THREE.ShaderMaterial({
    vertexShader: waterVertex, fragmentShader: waterFragment, side: THREE.FrontSide, transparent: true, depthWrite: false, // the top is seen from above, the $bottommaterial face below it from under water
    uniforms: {
      ...waterShared, nFrames: { value: nt ? nt.tex : WATER.noFrames || (WATER.noFrames = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1)) },
      nCount: { value: nt ? nt.n : 1 }, hasN: { value: !!nt },
      wFog: { value: v3(w.fogColor) }, wFogRange: { value: new THREE.Vector2(w.fogStart, w.fogEnd) },
      uFog: { value: v3(u.fogColor) }, uFogRange: { value: new THREE.Vector2(u.fogStart, u.fogEnd) }, uTint: { value: v3(u.refractTint || [1, 1, 1]) },
      refractAmt: { value: w.refract }, refrTint: { value: v3(w.refractTint) }, reflTint: { value: v3(w.reflectTint) }, env: { value: env },
      fogColor: uniforms.fogColor, expo: uniforms.expo, fogRange: uniforms.fogRange,
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.layers.set(WATER_LAYER);
  mesh.renderOrder = 1;
  if (g.sigs && CULL) mesh.userData.pvs = pvsIndex(geo, g.sigs);
  mesh.userData.area = g.area || 0;
  mesh.userData.water = w;
  WATER.meshes.push(mesh);
  return mesh;
}
// the frame without water → WATER.rt, then onto the screen with its depth, then the water
// Refract materials: drawn in the water's pass, from the same copy of the scene. Before the water (renderOrder), so water
// seen through a waterfall stays water. Where nothing is bent or tinted the sharp picture already there shows.
const refractFragment = `
  uniform sampler2D normalMap; uniform bool hasN; uniform sampler2D tintMap; uniform bool hasT; uniform vec3 tint; uniform float amount; uniform float blur; uniform bool fade;
  uniform float time; uniform vec2 scroll; uniform sampler2D sceneTex; uniform sampler2D sceneDepth; uniform vec2 screenSize; uniform float cNear; uniform float cFar; uniform bool refractOn;
  varying vec2 vUv; varying vec3 vWorld; varying vec3 vView;
  float linDepth(float d) { float z = d * 2.0 - 1.0; return 2.0 * cNear * cFar / (cFar + cNear - z * (cFar - cNear)); }
  void main() {
    vec2 at = vUv + fract(scroll * time);
    vec3 col = tint * (hasT ? 2.0 * texture(tintMap, at).rgb : vec3(1.0));
    if (!refractOn) { // low quality has no copy of the scene: only the tint, thinly
      gl_FragColor = vec4(min(col * 0.5, vec3(1.0)), hasT ? 0.5 : 0.0);
      return;
    }
    vec4 n = hasN ? texture(normalMap, at) : vec4(0.5, 0.5, 1.0, 1.0);
    vec3 face = normalize(cross(dFdx(vView), dFdy(vView)));
    float k = fade ? pow(abs(dot(face, normalize(vView))), 3.0) : 1.0; // $fadeoutonsilhouette: nothing when seen edge on
    vec2 uv = gl_FragCoord.xy / screenSize, off = (n.xy * 2.0 - 1.0) * n.a * amount, uv2 = uv + off;
    if (linDepth(texture(sceneDepth, uv2).r) < -vView.z) uv2 = uv; // that spot is in front of it
    vec3 c = texture(sceneTex, uv2).rgb;
    if (blur > 0.5) { vec2 b = vec2(1.0 / 512.0); c = (c * 4.0 + texture(sceneTex, uv2 + b * vec2(1.0, 0.0)).rgb + texture(sceneTex, uv2 - b * vec2(1.0, 0.0)).rgb + texture(sceneTex, uv2 + b * vec2(0.0, 1.0)).rgb + texture(sceneTex, uv2 - b * vec2(0.0, 1.0)).rgb) / 8.0; }
    float bent = smoothstep(0.3, 1.5, length(off * screenSize)), tinted = clamp(length(col - 1.0) * 20.0, 0.0, 1.0);
    gl_FragColor = vec4(pow(pow(c, vec3(2.2)) * col, vec3(1.0 / 2.2)), k * max(bent, tinted));
  }`;
function makeRefractMesh(geo, g, T) {
  const r = g.mat.refract, none = WATER.none || (WATER.none = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1));
  if (r.normalTex < 0 && r.tintTex < 0 && r.tint.every((x) => x === 1)) return null; // nothing it would change
  none.needsUpdate = true;
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: waterVertex, fragmentShader: refractFragment, side: g.mat.nocull ? THREE.DoubleSide : THREE.FrontSide, transparent: true, depthWrite: false,
    uniforms: { ...waterShared, normalMap: { value: r.normalTex >= 0 ? T.texs[r.normalTex] : none }, hasN: { value: r.normalTex >= 0 }, tintMap: { value: r.tintTex >= 0 ? T.texs[r.tintTex] : none }, hasT: { value: r.tintTex >= 0 },
      tint: { value: new THREE.Vector3(...r.tint) }, amount: { value: r.amount }, blur: { value: r.blur }, fade: { value: r.fade }, scroll: { value: new THREE.Vector2(...(g.mat.scroll || [0, 0])) } } }));
  mesh.layers.set(WATER_LAYER); mesh.renderOrder = 0;
  if (g.sigs && CULL) mesh.userData.pvs = pvsIndex(geo, g.sigs);
  mesh.userData.area = g.area || 0; mesh.userData.water = true; mesh.userData.refract = true;
  WATER.meshes.push(mesh);
  return mesh;
}
// Colour correction (colorcorrect.js): the finished picture, weapon included, looked up in the map's 32 x 32 x 32 colour tables, as the
// game's last step (Engine_Post). It is drawn into a texture first then; with nothing to correct it goes straight to the screen.
const CC = { screen: null, rt: null, quad: null, tables: new Map(), map: null };
const ccOn = () => SET.cc !== false && Q().name !== QUALITY.low.name; // not at the low quality (the user's choice): a whole screen more to draw
async function colorTable(file) {
  const g = HOSTED.games.find((x) => x.id === 'tf'), n = ccPaths(file)[0].split('/').pop(), key = 'cc/' + n, st = HOSTED.store;
  try { const r = await fetch(g.base + key); if (r.ok) { const u = new Uint8Array(await r.arrayBuffer()); if (st && hostedKeep()) st.putKept(key, u).catch(() => {}); return u; } if (r.status === 404) return null; } catch {}
  return st ? await st.getKept(key).catch(() => null) : null;
}
function ccTable(file) {
  if (CC.map !== S.map) { for (const t of CC.tables.values()) if (t.tex) t.tex.dispose(); CC.tables.clear(); CC.map = S.map; }
  let t = CC.tables.get(file);
  if (!t) {
    CC.tables.set(file, t = { tex: null });
    Promise.resolve((S.map.cc && S.map.cc[file]) || colorTable(file)).then((u) => {
      if (!u || u.length !== 98304) { console.warn('no colour table', file); return; }
      const d = new Uint8Array(131072).fill(255); for (let i = 0; i < 32768; i++) { d[i * 4] = u[i * 3]; d[i * 4 + 1] = u[i * 3 + 1]; d[i * 4 + 2] = u[i * 3 + 2]; }
      const x = new THREE.Data3DTexture(d, 32, 32, 32); x.minFilter = x.magFilter = THREE.LinearFilter; x.unpackAlignment = 1; x.needsUpdate = true; t.tex = x;
    }).catch((err) => console.warn('colour table', file, err));
  }
  return t.tex;
}
// CS:GO: the picture is measured before its colours are corrected, a few places of it ten times a second (exposure.js)
const NO_PLAIN = /[?&]oldlight\b/.test(location.search); // as before v1.18.4, for comparing: 1.6 times as bright, and squeezed
var EXPO = { on: false, eye: null, rt: null, quad: null, buf: new Uint8Array(64 * 36 * 4), next: 0, busy: false };
function setupExposure(map) {
  EXPO.on = !!playing().exposure || !!map.hdr; EXPO.eye = null; if (EXPO.bloom) { EXPO.bloom.dispose(); EXPO.bloom = null; } const plain = EXPO.on || (map.kind === 'bsp' && !NO_PLAIN);
  uniforms.expo.value.set(1, plain ? 0 : 0.25, plain ? 1 : 1.6); // a map whose light has no high range is drawn by the game with nothing done to it, and cut off at white
  if (EXPO.on) import('./exposure.js').then((M) => { if (S.map === map) { EXPO.eye = new M.Exposure(map.entities, playing().id); EXPO.every = M.EVERY; } }).catch((err) => console.warn('exposure', err));
  if (map.hdr && !/[?&]nobloom\b/.test(location.search)) import('./bloom.js').then((M) => { if (S.map === map) EXPO.bloom = new M.Bloom(renderer, playing().id === 'css'); }).catch((err) => console.warn('bloom', err));
}
function applyExposure(dt) {
  if (!EXPO.eye) return;
  const k = uniforms.expo.value.x = EXPO.eye.step(dt);
  if (S.sky) S.sky.traverse((o) => { if (o.material) o.material.color.setScalar(Math.pow(k, 1 / 2.2)); });
}
function measureExposure(pic) {
  const now = performance.now() / 1000; if (!EXPO.eye || EXPO.busy || now < EXPO.next) return; EXPO.next = now + EXPO.every;
  if (!EXPO.quad) {
    EXPO.rt = new THREE.WebGLRenderTarget(64, 36, { depthBuffer: false });
    const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { pic: { value: null } }, vertexShader: 'varying vec2 vUv; void main() { vUv = 0.5 + position.xy * vec2(0.45, 0.425); gl_Position = vec4(position.xy, 0.0, 1.0); }', // the middle 0.9 x 0.85 of it
      fragmentShader: 'uniform sampler2D pic; varying vec2 vUv; void main() { gl_FragColor = texture2D(pic, vUv); }' });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; EXPO.quad = { scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), m }; EXPO.quad.scene.add(q);
  }
  EXPO.quad.m.uniforms.pic.value = pic; renderer.setRenderTarget(EXPO.rt); renderer.render(EXPO.quad.scene, EXPO.quad.cam);
  const eye = EXPO.eye, drawn = eye.scale; EXPO.busy = true;
  renderer.readRenderTargetPixelsAsync(EXPO.rt, 0, 0, 64, 36, EXPO.buf).then(() => {
    const b = EXPO.buf, l = [], mx = Math.round(32 * (1 - eye.part[0])), my = Math.round(18 * (1 - eye.part[1]));
    for (let y = my; y < 36 - my; y++) for (let x = mx; x < 64 - mx; x++) { const i = (y * 64 + x) * 4; l.push(0.2125 * Math.pow(b[i] / 255, 2.2) + 0.7154 * Math.pow(b[i + 1] / 255, 2.2) + 0.0721 * Math.pow(b[i + 2] / 255, 2.2)); }
    eye.measure(l, drawn);
  }).catch(() => {}).finally(() => { EXPO.busy = false; });
}
function ccBegin() {
  CC.screen = null;
  const plain = EXPO.eye || renderer.userData.msaa || ZOOM.on ? { own: 1, use: [] } : null; // measured, or antialiased: drawn into the texture also when nothing is corrected
  const c = ccOn() ? ccWhat() || plain : plain; if (!c) return null;
  const z = renderer.getDrawingBufferSize(new THREE.Vector2()), n = renderer.userData.msaa && !(GPUT && GPUT.now.plain) ? 4 : 0;
  if (!CC.rt || CC.rt.width !== z.x || CC.rt.height !== z.y || CC.rt.samples !== n || CC.of !== renderer) { if (CC.rt) { if (CC.rt.depthTexture) CC.rt.depthTexture.dispose(); CC.rt.dispose(); } CC.rt = new THREE.WebGLRenderTarget(z.x, z.y, { samples: n, depthBuffer: true, resolveDepthBuffer: false, depthTexture: n && depthBack() ? new THREE.DepthTexture(z.x, z.y, THREE.UnsignedIntType) : null }); CC.of = renderer; }
  CC.screen = CC.rt; renderer.setRenderTarget(CC.rt);
  if ((CC.hold = n > 0 && depthBack())) CC.rt.samples = 0;
  return c;
}
function ccWhat() {
  const a = S.ents.colors.at([S.pos.x, S.pos.y, S.pos.z], S.ents.time);
  if (!a) return null;
  let own = a.own; const use = [];
  for (const [f, w] of a.list) { const t = ccTable(f); if (t) use.push([t, w]); else own += w; } // not here (yet): the picture as it is
  if (!use.length) return null;
  return { own, use };
}
// three.js settles an antialiased picture into its texture after every render, five times a frame here. It does so by the target's own number of samples:
// that says none while the frame is drawn, and the settling is asked for when the picture is to be read
function settle(depth) {
  if (!CC.hold) return;
  const E = CC.empty || (CC.empty = { scene: new THREE.Scene(), cam: new THREE.Camera() }), auto = renderer.autoClear;
  CC.rt.samples = 4; CC.rt.resolveDepthBuffer = depth; renderer.autoClear = false; renderer.render(E.scene, E.cam); renderer.autoClear = auto; CC.rt.resolveDepthBuffer = false; CC.rt.samples = 0;
}
function ccEnd(c) {
  if (!c) return;
  if (CC.hold) { settle(false); CC.rt.samples = 4; CC.hold = false; }
  if (!CC.quad) {
    const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false,
      uniforms: { pic: { value: null }, glow: { value: null }, glows: { value: 0 }, scope: { value: false }, scopeTint: { value: null }, scopeBend: { value: null }, scopeBar: { value: null }, scopeBars: { value: null }, scopeWide: { value: 1 }, scopeCharge: { value: 0 }, own: { value: 1 }, w: { value: new THREE.Vector4() }, t0: { value: null }, t1: { value: null }, t2: { value: null }, t3: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `precision highp sampler3D; uniform sampler2D pic; uniform sampler2D glow; uniform float glows; uniform bool scope; uniform float own; uniform vec4 w; uniform sampler3D t0; uniform sampler3D t1; uniform sampler3D t2; uniform sampler3D t3; varying vec2 vUv;
        vec3 see(vec2 uv) { vec3 c = texture2D(pic, uv).rgb; if (glows > 0.0) c = min(c + texture2D(glow, uv).rgb * glows, 1.0); vec3 a = c * (31.0 / 32.0) + 0.5 / 32.0, o = c * own; if (w.x > 0.0) o += texture(t0, a).rgb * w.x;
          if (w.y > 0.0) o += texture(t1, a).rgb * w.y; if (w.z > 0.0) o += texture(t2, a).rgb * w.z; if (w.w > 0.0) o += texture(t3, a).rgb * w.w; return o; }
        ${SCOPE_GLSL}
        void main() { gl_FragColor = vec4(scope ? scoped(vUv) : see(vUv), 1.0); }` });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; CC.quad = { scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), m }; CC.quad.scene.add(q);
  }
  const u = CC.quad.m.uniforms; u.pic.value = CC.rt.texture; u.own.value = c.own; u.w.value.set(...[0, 1, 2, 3].map((i) => (c.use[i] ? c.use[i][1] : 0))); for (let i = 0; i < 4; i++) u['t' + i].value = (c.use[i] || c.use[0] || [null])[0];
  measureExposure(CC.rt.texture);
  u.glows.value = EXPO.bloom && EXPO.eye ? EXPO.eye.bloom : 0; u.glow.value = u.glows.value > 0 ? EXPO.bloom.of(renderer, CC.rt.texture, CC.rt.width, CC.rt.height) : null;
  const G = ARMS.hud, gun = ZOOM.on && !csHands() && ARMS.state && ARMS.state.gun; u.scope.value = !!(gun && G);
  if (u.scope.value) { // a sniper looks through the scope
    if (!G.scope) G.scope = Object.fromEntries([['scopeTint', 'scope_sniper_ul'], ['scopeBend', 'scope_normal_ul'], ['scopeBar', 'sniperscope_numbers'], ['scopeBars', 'sniperscope_numbers2']].map(([k, n]) => { const q = G.pics[n], t = new THREE.DataTexture(q.data, q.w, q.h, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; if (k === 'scopeBar') t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return [k, t]; }));
    for (const k in G.scope) u[k].value = G.scope[k]; u.scopeWide.value = innerWidth / innerHeight; u.scopeCharge.value = gun.charge / 150;
  }
  CC.screen = null; renderer.setRenderTarget(null); renderer.render(CC.quad.scene, CC.quad.cam);
}
// is any water in the picture? (its box: what hides it is not asked)
const waterView = { m: new THREE.Matrix4(), f: new THREE.Frustum(), b: new THREE.Box3() };
function waterSeen() {
  if (!WATER.meshes.length) return false;
  const W = waterView; camera.updateMatrixWorld(); W.f.setFromProjectionMatrix(W.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  return WATER.meshes.some((m) => { if (!m.visible || !m.parent || m.parent.visible === false || !(m.layers.mask & (1 << WATER_LAYER))) return false; const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); return W.f.intersectsBox(W.b.copy(g.boundingBox).applyMatrix4(m.matrixWorld)); });
}
// The depth of an antialiased picture can be read once it is done (not with EXT_multisampled_render_to_texture, on phones, which keeps none)
const depthBack = () => (renderer.userData.depthBack ??= !!renderer.userData.msaa && !renderer.extensions.has('WEBGL_multisampled_render_to_texture'));
function renderWithWater() {
  const refract = WATER.seen && Q().name !== QUALITY.low.name;
  waterShared.refractOn.value = refract;
  if (!refract) {
    camera.layers.enable(WATER_LAYER); renderView(); camera.layers.disable(WATER_LAYER);
    return;
  }
  if (CC.hold) { // the picture so far is there to be read: the map is drawn once
    renderer.getDrawingBufferSize(waterShared.screenSize.value); waterShared.cNear.value = camera.near; waterShared.cFar.value = camera.far;
    renderView(); settle(true);
    waterShared.sceneTex.value = CC.rt.texture; waterShared.sceneDepth.value = CC.rt.depthTexture; waterPass(); return;
  }
  // Depth from a multisampled target does not come back on every GPU (EXT_multisampled_render_to_texture keeps
  // none), so the copy behind the water is never multisampled. With antialiasing on, the screen is drawn as usual
  // and the copy separately at half size; without, the copy is drawn once and put on the screen with its depth.
  const msaa = !!renderer.userData.msaa;
  renderer.getDrawingBufferSize(WATER.size);
  if (msaa) WATER.size.multiplyScalar(0.5).floor();
  if (!WATER.rt || WATER.rt.width !== WATER.size.x || WATER.rt.height !== WATER.size.y) {
    if (WATER.rt) { WATER.rt.depthTexture.dispose(); WATER.rt.dispose(); }
    WATER.rt = new THREE.WebGLRenderTarget(WATER.size.x, WATER.size.y, { depthTexture: new THREE.DepthTexture(WATER.size.x, WATER.size.y) });
  }
  waterShared.sceneTex.value = WATER.rt.texture; waterShared.sceneDepth.value = WATER.rt.depthTexture;
  renderer.getDrawingBufferSize(waterShared.screenSize.value);
  if (!WATER.blit) {
    const m = new THREE.ShaderMaterial({
      uniforms: { tColor: waterShared.sceneTex, tDepth: waterShared.sceneDepth },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D tColor; uniform sampler2D tDepth; varying vec2 vUv; void main() { gl_FragColor = texture2D(tColor, vUv); gl_FragDepth = texture2D(tDepth, vUv).r; }',
      depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false;
    WATER.blit = { scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
    WATER.blit.scene.add(q);
  }
  waterShared.cNear.value = camera.near; waterShared.cFar.value = camera.far;
  renderer.setRenderTarget(WATER.rt);
  renderView();
  renderer.setRenderTarget(CC.screen);
  if (msaa) renderView();
  else renderer.render(WATER.blit.scene, WATER.blit.cam);
  waterPass();
}
function waterPass() {
  if (GPUT) GPUT.part('water');
  const bg = scene.background; scene.background = null;
  renderer.autoClear = false;
  camera.layers.set(WATER_LAYER);
  renderer.render(scene, camera);
  camera.layers.set(0);
  renderer.autoClear = true; scene.background = bg;
}
// under water: the whole view takes the murk of the water's underside
function waterFog() {
  const under = S.waterWorld && S.waterWorld.boxHits([camera.position.x, camera.position.y, camera.position.z], [0.05, 0.05, 0.05]);
  const first = under && WATER.meshes.find((m) => !m.userData.refract), w = first ? first.userData.water.under || first.userData.water : null;
  if (!w) return null;
  const keep = { fog: fogNow(), bg: scene.background };
  setFog({ color: w.fogColor, start: 0, end: Math.max(220, w.fogEnd * 0.415), max: 0.922 }); // 85% murk at most
  scene.background = new THREE.Color(...w.fogColor);
  return keep;
}

// 2D skybox: six faces in Source's order (rt bk lf ft up dn), each given as
// [direction, image-right axis, image-up axis]. rt +X, bk +Y, lf -X, ft -Y (the engine's skytexorder swaps bk and lf
// against the axis order): the side images join rt -> ft -> lf -> bk -> rt
const SKY_FACES = [
  [[1, 0, 0], [0, -1, 0], [0, 0, 1]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[0, -1, 0], [-1, 0, 0], [0, 0, 1]], [[0, 0, 1], [0, -1, 0], [-1, 0, 0]], [[0, 0, -1], [0, -1, 0], [1, 0, 0]]];
function makeSky(map, T) {
  const R = 30000, g = new THREE.Group();
  map.sky.faces.forEach((ti, i) => {
    const tex = T.texs[ti];
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true;
    const [d, u, v] = SKY_FACES[i];
    // TF2 side faces are often half height: the image covers the upper half, its bottom row continues below
    const img = map.textures[ti], half = i < 4 && img && img.h * 2 <= img.w;
    const pos = [], uv = [];
    const corner = (s, t) => { pos.push(...[0, 1, 2].map((k) => (d[k] + u[k] * s + v[k] * t) * R)); uv.push((s + 1) / 2, half ? 1 - t : (1 - t) / 2); };
    const ts = half ? [-1, 0, 1] : [-1, 1];
    for (let r = 0; r < ts.length - 1; r++) for (const [s, t] of [[-1, ts[r]], [1, ts[r]], [1, ts[r + 1]], [-1, ts[r]], [1, ts[r + 1]], [-1, ts[r + 1]]]) corner(s, t);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
    m.renderOrder = -10; m.frustumCulled = false;
    g.add(m);
  });
  return g;
}

// collision view: every convex piece the player collides with, coloured by kind
const COLL_COLORS = { world: [0.29, 0.64, 1], clip: [1, 0.55, 0.19], disp: [0.25, 0.82, 0.75], prop: [0.49, 0.86, 0.29], body: [0.75, 0.45, 1],
  teleport: [1, 0.3, 0.7], hurt: [1, 0.18, 0.18], push: [1, 0.88, 0.2], trigger: [0.88, 0.9, 0.95] };
const triggerKind = (cls) => (/^trigger_teleport/.test(cls) ? 'teleport' : cls === 'trigger_hurt' ? 'hurt' : /push$|catapult/.test(cls) ? 'push' : 'trigger');
function collisionMesh(brushes, kindOf, trigger = false) {
  const pos = [], col = [], lines = [];
  for (const br of brushes) {
    const kind = kindOf(br), base = COLL_COLORS[kind] || COLL_COLORS.world;
    for (const { poly, n } of brushPolys(br, kind === 'disp')) {
      const shade = 0.55 + 0.45 * Math.abs(n[2]) * (n[2] > 0 ? 1 : 0.6) + 0.15 * Math.abs(n[0]);
      const cc = base.map((x) => Math.min(1, x * shade));
      for (let k = 1; k < poly.length - 1; k++) for (const P of [poly[0], poly[k], poly[k + 1]]) { pos.push(...P); col.push(...cc); }
      if (kind !== 'disp') for (let k = 0; k < poly.length; k++) lines.push(...poly[k], ...poly[(k + 1) % poly.length]);
    }
  }
  const g = new THREE.Group();
  if (!pos.length) return g;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: trigger ? 0.36 : 0.42, depthWrite: false,
    side: trigger ? THREE.FrontSide : THREE.DoubleSide, // a trigger you stand in must not tint the whole view
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  mesh.renderOrder = 5;
  g.add(mesh);
  if (lines.length) {
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    const l = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: trigger ? new THREE.Color(...(COLL_COLORS[kindOf()])) : 0x10161c, transparent: true, opacity: trigger ? 0.9 : 0.55 }));
    l.renderOrder = 6;
    g.add(l);
  }
  return g;
}
// loose props that push the player away (CS:S): their boxes, in the colour of moving things, drawn anew when one has moved
function drawPushBoxes() {
  const at = S.collObjs.indexOf(S.pushBoxes);
  if (at >= 0) { S.collObjs.splice(at, 1); S.group.remove(S.pushBoxes); S.pushBoxes.traverse((o) => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } }); }
  S.pushBoxes = null;
  const l = pushingProps(); if (!l.length) return;
  S.pushBoxes = collisionMesh(l.map((p) => { const R = p.R, pl = []; for (let k = 0; k < 3; k++) { const n = [R[k], R[3 + k], R[6 + k]], d = n[0] * p.o[0] + n[1] * p.o[1] + n[2] * p.o[2]; pl.push({ n, d: d + p.max[k] }, { n: n.map((x) => -x), d: -(d + p.min[k]) }); } return { min: p.wmin, max: p.wmax, planes: pl }; }), () => 'body');
  S.group.add(S.pushBoxes); S.collObjs.push(S.pushBoxes); S.pushBoxes.visible = S.collView;
}
function setCollisionView(on) {
  S.collView = on;
  if (on && !S.collObjs) {
    S.collObjs = [];
    const world = collisionMesh([...allBrushes(S.map)].filter((br) => !(br.flags & 4)), (br) => br.k || (br.prop ? 'prop' : 'world'));
    S.group.add(world); S.collObjs.push(world);
    drawPushBoxes();
    S.map.bodies.forEach((b, i) => {
      if (!b.solid || !S.bodyObjs[i]) return;
      const m = collisionMesh(b.brushes, () => 'body');
      S.bodyObjs[i].add(m); S.collObjs.push(m);
    });
    // triggers have no drawn body to hang on: their own objects, which follow the entity (showTriggers)
    S.trigObjs = [];
    for (const e of S.ents.ents) {
      const b = S.ents.bodies[e.body];
      if (!b || b.kind !== 'trigger') continue;
      const o = collisionMesh(b.brushes, () => triggerKind(e.cls), true);
      o.matrixAutoUpdate = false; S.group.add(o); S.trigObjs.push({ o, e, b });
    }
  }
  showTriggers();
  for (const o of S.collObjs || []) o.visible = on;
  if (on) toast(L('충돌 판정 보기 — 파랑: 벽·바닥 · 주황: 플레이어 클립 · 청록: 지형 · 초록: 모델 · 보라: 움직이는 것 · 트리거는 분홍: 텔레포트 · 빨강: 피해 · 노랑: 밀기 · 흰색: 그 밖', 'Collision view — blue: walls and floors · orange: player clips · cyan: terrain · green: models · purple: moving things · triggers in pink: teleport · red: hurt · yellow: push · white: other'), 7000);
}

// only what would act now: maps turn triggers on and off, and some ride on doors and trains
function showTriggers() {
  for (const { o, e, b } of S.trigObjs || []) {
    o.visible = S.collView && e.alive && b.active && e.st.enabled !== false;
    if (o.visible) { o.matrix.copy(moverMatrix(b)); o.matrixWorldNeedsUpdate = true; }
  }
}

// props: studio models lit by the map's ambient cube at the prop
const propVertex = `
  #ifdef BENT
  attribute vec3 bw; attribute vec3 bi; uniform highp sampler2D bones;
  #endif
  attribute vec3 vlight;
  uniform vec2 fadeR; uniform float fadeScale;  // fade start and end distance (end 0: never fades)
  varying vec3 vN; varying vec2 vUv; varying vec3 vView; varying vec3 vL; varying float vFade; ${ENV_VERTEX}
  #ifdef SUN
  ${SUN_VERTEX}
  #endif
  #ifdef SUN
  attribute float vsun; varying float vSun;
  #endif
  #ifdef OVER
  attribute vec2 uvb; varying vec2 vOver;
  #endif
  void main() {
    #ifdef BENT
    ${BENT_MAIN}
    #endif
    #ifdef OVER
    vOver = uvb;
    #endif
    ${ENV_VERTEX_MAIN}
    #ifdef SUN
    ${SUN_VERTEX_MAIN}
    #endif
    #ifdef SUN
    vSun = vsun;
    #endif
    vN = normalize(mat3(modelMatrix) * normal); vUv = uv; vL = vlight; vFade = 1.0;
    if (fadeR.y > 0.0) {
      float d = distance(cameraPosition, modelMatrix[3].xyz), e = fadeR.y * fadeScale, b = fadeR.x * fadeScale;
      if (d > e) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } // past the fade end: not drawn
      vFade = clamp((e - d) / max(e - b, 1.0), 0.0, 1.0);
    }
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const propFragment = `
  uniform sampler2D map; uniform bool hasMap; uniform vec3 color; uniform vec3 tint; uniform float tintMask; uniform bool unlit; uniform bool alphaTest;
  uniform int glow; uniform vec3 glowTint; uniform sampler2D glowMask; // $selfillum: 0 none, 1 by the texture's alpha, 2 by its own picture
  uniform vec3 cube[6]; ${FOG_GLSL} uniform bool translucent; uniform bool baked;
  uniform vec3 dlDir[4]; uniform vec3 dlCol[4];  // world lights the model sees (direction toward the light, colour)
  uniform bool useDl; uniform int kind; uniform bool opaque; ${ENV_FRAGMENT}
  #ifdef SUN
  ${SUN_FRAGMENT}
  #endif
  #ifdef SUN
  varying float vSun;
  #endif
  varying vec3 vN; varying vec2 vUv; varying vec3 vL; varying float vFade;
  ${FADE_DITHER}
  ${PATTERN_GLSL}
  #ifdef DETAIL
  ${DETAIL_GLSL}
  #endif
  #ifdef OVER
  ${OVER_GLSL}
  #endif
  void main() {
    if (fadeKeep(vFade) < 0.5) discard;
    vec4 t = hasMap ? texture2D(map, vUv) : vec4(1.0);
    if (alphaTest && t.a < 0.5) discard;
    vec3 albedo = hasMap ? pow(t.rgb, vec3(2.2)) : color;
    #ifdef DETAIL
    #ifdef TABLE
    detailRow();
    #endif
    albedo = detailed(albedo, vUv);
    #endif
    // painted by the texture's alpha: tintMask (0-1) is how far the paint replaces the texture instead of tinting it
    albedo = tintMask < 0.0 || !hasMap ? albedo * tint : mix(albedo, mix(albedo * tint, tint, tintMask), t.a);
    #ifdef OVER
    albedo = overlaid(albedo);
    #endif
    if (!hasMap && kind > 0) { vec2 fw = fwidth(vUv); albedo = mix(albedo, pattern(kind, vUv, albedo), 1.0 - smoothstep(0.004, 0.02, max(fw.x, fw.y))); }
    vec3 n = normalize(vN), n2 = n * n;
    vec3 light = n2.x * (n.x > 0.0 ? cube[0] : cube[1]) + n2.y * (n.y > 0.0 ? cube[2] : cube[3]) + n2.z * (n.z > 0.0 ? cube[4] : cube[5]);
    if (useDl) for (int i = 0; i < 4; i++) light += dlCol[i] * max(dot(n, dlDir[i]), 0.0);
    // baked vertex light (static props): gamma-space bytes at half scale (overbright 2), like the game's shader
    if (baked) light = pow(vL * 2.0, vec3(2.2));
    #ifdef SUN
    light = sunLight(light, vSun);
    #endif
    vec3 c = albedo * light * expo.z * expo.x;
    ${envAdd('0.0', 'light')}
    c = c / (1.0 + c * expo.y);
    if (unlit) c = albedo * expo.x;
    if (glow > 0) c = mix(c, glowTint * albedo * expo.x, glow == 2 ? texture2D(glowMask, vUv).rgb : vec3(t.a));
    c = pow(c + shine, vec3(1.0 / 2.2));
    gl_FragColor = vec4(withFog(c), translucent && !opaque ? t.a : 1.0);
  }`;
// ---------------------------------------------------------------- ropes (rope.js): ribbons that face the eye, one mesh an area.
// Their textures are not among the files we have, so they are plain colours; round by shading alone.
const ROPE_LOOKS = [[/cable_red/, [0.3, 0.09, 0.07]], [/cable_blu/, [0.1, 0.17, 0.3]], [/cable_grey/, [0.3, 0.3, 0.3]], [/white/, [0.75, 0.75, 0.73]], [/hazard/, [0.5, 0.4, 0.12]], [/vine/, [0.17, 0.2, 0.09]],
  [/rope/, [0.36, 0.28, 0.19]], [/xmas|christmas|bulb/, [0.06, 0.13, 0.07], 1.5]]; // [name, colour, widest: strings of lights are as wide as their bulbs, which are not drawn]
const ropeVertex = `
  attribute vec3 along; attribute vec3 look; // side (-1, 1), width
  attribute vec3 tint; uniform float screenH;
  varying vec3 vView; varying float vSide; varying float vShow; varying vec3 vTint;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 t = (modelViewMatrix * vec4(along, 0.0)).xyz, n = cross(t, mv.xyz);
    float l = length(n), px = max(-mv.z, 0.1) * 2.0 / (projectionMatrix[1][1] * screenH); // size of a pixel out there
    float w = max(look.y, px * 1.2);     // thinner than that it would come and go; it turns fainter instead
    vShow = clamp(look.y / w, 0.2, 1.0);
    if (l > 1e-4) mv.xyz += n / l * look.x * w * 0.5;
    vView = mv.xyz; vSide = look.x; vTint = tint;
    gl_Position = projectionMatrix * mv;
  }`;
const ropeFragment = `
  ${FOG_GLSL}
  varying float vSide; varying float vShow; varying vec3 vTint;
  void main() { gl_FragColor = vec4(withFog(vTint * (1.25 - 0.6 * vSide * vSide)), vShow); }`;
function ropeMeshes(map) {
  if (map.kind !== 'bsp') return [];
  const areas = new Map();
  for (const rope of mapRopes(map.entities)) {
    const P = rope.points, n = P.length;
    // the area it hangs in: its middle, or an end when that is inside something
    const area = map.areas ? pointArea(map.areas, P[n >> 1]) || pointArea(map.areas, P[0]) || pointArea(map.areas, P[n - 1]) : 0;
    if (!areas.has(area)) areas.set(area, { pos: [], along: [], look: [], tint: [], index: [] });
    const g = areas.get(area), [, tint, widest] = ROPE_LOOKS.find(([re]) => re.test(rope.material.replace(/^.*\//, ''))) || [0, [0.07, 0.07, 0.075]];
    const width = widest ? Math.min(rope.width, widest) : rope.width, first = g.pos.length / 3;
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
      for (const side of [-1, 1]) { g.pos.push(...P[i]); g.along.push(b[0] - a[0], b[1] - a[1], b[2] - a[2]); g.look.push(side, width, 0); g.tint.push(...tint); }
      if (i) { const q = first + i * 2; g.index.push(q - 2, q - 1, q, q, q - 1, q + 1); }
    }
  }
  return [...areas].map(([area, g]) => {
    const geo = new THREE.BufferGeometry();
    for (const [name, list] of [['position', g.pos], ['along', g.along], ['look', g.look], ['tint', g.tint]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
    geo.setIndex(g.index); geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: ropeVertex, fragmentShader: ropeFragment, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      uniforms: { fogColor: uniforms.fogColor, expo: uniforms.expo, fogRange: uniforms.fogRange, screenH: { value: 720 } } }));
    m.onBeforeRender = (r) => { const t = r.getRenderTarget(); m.material.uniforms.screenH.value = t ? t.height : r.domElement.height; m.material.uniformsNeedUpdate = true; };
    m.userData.area = area; m.userData.ropes = true; m.renderOrder = 1;
    return m;
  });
}
// ---------------------------------------------------------------- light beams and glows (lights.js says what shows, here it is drawn).
// One instanced quad mesh for each texture, refilled every frame. Not on the app's low quality (the user's decision).
// The game's Sprite shader adds straight onto the screen's own (gamma) colours; the others (linear) add light, which on
// a gamma-space screen 1 - (1 - a)(1 - b) comes close to.
const lightVertex = `
  attribute vec3 aAt; attribute vec3 aTo; attribute vec4 aSize; attribute vec3 aColor; // aSize: half width, half height, roll, 1 for a beam
  varying vec3 vView; varying vec2 vUv; varying vec3 vCol;
  void main() {
    vec4 a = modelViewMatrix * vec4(aAt, 1.0);
    vUv = uv; vCol = aColor;
    if (aSize.w > 0.5) {
      vec4 b = modelViewMatrix * vec4(aTo, 1.0);
      vec3 p = mix(a.xyz, b.xyz, uv.y), n = cross(b.xyz - a.xyz, p);
      float l = length(n);
      if (l > 1e-4) p += n / l * position.x * aSize.x;
      vCol *= 1.0 - uv.y;
      vView = p;
    } else {
      float c = cos(aSize.z), s = sin(aSize.z);
      vec2 q = position.xy * aSize.xy;
      vView = a.xyz + vec3(q.x * c - q.y * s, q.x * s + q.y * c, 0.0);
    }
    gl_Position = projectionMatrix * vec4(vView, 1.0);
  }`;
const lightFragment = `
  ${FOG_GLSL}
  uniform sampler2D map; uniform bool linear; varying vec2 vUv; varying vec3 vCol;
  void main() {
    vec4 t = texture2D(map, vUv);
    vec3 c = clamp(t.rgb * t.a * vCol, 0.0, 1.0);
    if (fogRange.z > 0.0) { // into fog light only gets weaker
      float f = clamp(min(fogRange.z, ((fogRange.w > 0.5 ? length(vView) : -vView.z) - fogRange.x) * fogRange.y), 0.0, 1.0);
      c *= linear ? pow(1.0 - f * f, 1.0 / 2.2) : 1.0 - f * f;
    }
    gl_FragColor = vec4(c, 0.0);
  }`;
let plainGlows = null; // for a texture that is not there: a round glow, a cone of light
function plainGlow(beam) {
  if (!plainGlows) plainGlows = [false, true].map((cone) => {
    const n = 64, data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n, r = cone ? Math.abs(u) / (0.15 + 0.85 * v) : Math.hypot(u, v * 2 - 1), k = Math.max(0, 1 - r), i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255 * (cone ? k * (1 - v) : k * k); data[i + 3] = 255;
    }
    const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  });
  return { tex: plainGlows[beam ? 1 : 0], w: 64, h: 64 };
}
function setupLights(map, T) {
  S.lights = null;
  const L = S.ents.lights;
  if (map.kind !== 'bsp' || !L.list.length) return;
  for (const l of L.list) l.area = map.areas && l.kind !== 'sun' ? pointArea(map.areas, l.pos) : 0;
  const texs = new Map();
  for (const [name, t] of Object.entries(map.lightTex || {})) { const tex = T.texs[t.tex]; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true; texs.set(name, { tex, w: t.w, h: t.h, linear: t.linear }); }
  const most = new Map(), more = (t) => most.set(t, (most.get(t) || 0) + 1); // room for every light of a texture
  for (const l of L.list) { more(l.tex); if (l.tex2) more(l.tex2); if (l.kind === 'beam') more(HALO_TEX); }
  S.lights = { texs, batches: new Map(), most };
}
function lightBatch(name, over, sky) {
  const K = S.lights, key = `${name}|${over ? 1 : 0}|${sky ? 1 : 0}`;
  let b = K.batches.get(key);
  if (b) return b;
  const t = K.texs.get(name) || plainGlow(name === BEAM_TEX), most = K.most.get(name) || 1, geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 1, 0, 1, 1, 0, 1, -1, 0, -1, -1, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); // the first row of an image is its top
  geo.setIndex([0, 2, 1, 0, 3, 2]);
  const attr = (n, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(most * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); return a; };
  b = { t, n: 0, most, at: attr('aAt', 3), to: attr('aTo', 3), size: attr('aSize', 4), color: attr('aColor', 3) };
  b.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: lightVertex, fragmentShader: lightFragment, side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: !over,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: t.linear ? THREE.OneMinusSrcColorFactor : THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { map: { value: t.tex }, linear: { value: !!t.linear }, fogColor: uniforms.fogColor, expo: uniforms.expo, fogRange: uniforms.fogRange } }));
  b.mesh.frustumCulled = false; b.mesh.renderOrder = over ? 7 : 6; b.mesh.userData.lights = true;
  if (sky) b.mesh.layers.set(SKY_LAYER);
  S.group.add(b.mesh); K.batches.set(key, b);
  return b;
}
// how far of the way from a to b nothing stands (0..1): the world, doors and, for a glow at `target`, big props, but not
// the lamp it sits in. Glass and grates do not hide a light. target null: only the map's own walls (a beam's reach).
const LIGHT_WALL = new WeakMap(); // by the glow's place: the brush that hid it
function lightRay(a, b, sky, target) {
  const door = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
  S.ents.traceBodies(a, b, [0, 0, 0], door);
  const doors = door.startSolid ? 1 : door.fraction;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.ceil(len / 256)), h = [0, 0, 0], p = (t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
  if (target) { // a glow only asks whether it is seen: what stood before it last time most often still does
    const br = LIGHT_WALL.get(target);
    if (br) for (let i = 0; i < n; i++) { const tr = { fraction: 1, normal: null, startSolid: false, allSolid: false }; clipBoxToBrush(br, p(i / n), p((i + 1) / n), h, tr); if (!tr.startSolid && tr.fraction < 1) return Math.min(doors, (i + tr.fraction) / n); }
  }
  let wall = null;
  const own = (br) => target && [0, 1, 2].every((k) => target[k] > br.min[k] - 8 && target[k] < br.max[k] + 8);
  for (let i = 0; i < n; i++) {
    const s = p(i / n), e = p((i + 1) / n);
    let best = 1, open = false;
    S.world.query([0, 1, 2].map((k) => Math.min(s[k], e[k])), [0, 1, 2].map((k) => Math.max(s[k], e[k])), (br) => {
      if (br.k === 'clip' || br.clear || br.flags & 8 || (br.prop && (!target && !sky || own(br)))) return;
      const tr = { fraction: 1, normal: null, startSolid: false, allSolid: false };
      clipBoxToBrush(br, s, e, h, tr);
      if (!tr.startSolid && tr.fraction < best) { best = tr.fraction; open = !!br.sky; wall = br; }
    });
    if (best < 1 && target) LIGHT_WALL.set(target, wall);
    if (best < 1) return sky && open ? doors : Math.min(doors, (i + best) / n); // the sky itself: nothing stands before the sun
  }
  return doors;
}
function updateLights(dt) {
  const K = S.lights;
  if (!K) return;
  for (const b of K.batches.values()) b.n = 0;
  if (Q().name !== QUALITY.low.name) {
    const L = S.ents.lights, k3 = S.sky3d && S.sky3d.on ? S.sky3d : null, inSky = (l) => !!k3 && l.area > 0 && k3.areas.has(l.area);
    const fwd = viewForward(), c = camera.position, move = (e, p) => S.ents.carried(e, p);
    for (const sky of k3 ? [false, true] : [false]) {
      const eye = sky ? [k3.origin[0] + c.x / k3.scale, k3.origin[1] + c.y / k3.scale, k3.origin[2] + c.z / k3.scale] : [c.x, c.y, c.z];
      const mine = (l) => inSky(l) === sky && (sky || !S.areaReach || !(l.area > 0) || S.areaReach.has(l.area));
      L.each(eye, fwd, S.ents.time, dt, lightRay, move, (d) => {
        const b = lightBatch(d.tex, !!d.over, sky), i = b.n++;
        if (i >= b.most) { b.n = b.most; return; }
        b.color.setXYZ(i, ...d.color);
        if (d.beam) { b.at.setXYZ(i, ...d.beam[0]); b.to.setXYZ(i, ...d.beam[1]); b.size.setXYZW(i, d.beam[2], 0, 0, 1); return; }
        const [w, h] = d.half || [b.t.w / 2 * d.scale, b.t.h / 2 * d.scale];
        b.at.setXYZ(i, ...d.at); b.size.setXYZW(i, w, h, (d.roll || 0) * DEG, 0);
      }, mine);
    }
  }
  for (const b of K.batches.values()) {
    b.mesh.visible = b.n > 0; b.mesh.geometry.instanceCount = b.n;
    if (b.n) for (const a of [b.at, b.to, b.size, b.color]) a.needsUpdate = true;
  }
}
// DecalModulate (decalmodulate_ps2x.fxc): what lies below times twice the picture, so that middle grey leaves it as it is; fog fades it to that
function mod2xMaterial(tex, nofog) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    uniforms: { map: { value: tex }, fogColor: uniforms.fogColor, expo: uniforms.expo, fogRange: nofog ? NO_FOG : uniforms.fogRange },
    vertexShader: 'varying vec2 vUv; varying vec3 vView; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; ${FOG_GLSL} void main() { gl_FragColor = vec4(mix(texture2D(map, vUv).rgb, vec3(0.5), pow(clamp(fogAmount(), 0.0, 1.0), 0.4)), 1.0); }` });
}
// CS:GO: a light shaft or a glow as unlittwotexture_ps2x.fxc has it (public): the texture times a second one, times how the prop is painted and how
// clear it is, by the eye's scale. The game adds in linear light; here the picture is already curved, where 1 - (1 - a)(1 - b) comes nearest.
function glareMaterial(tex, m, T, tint = [1, 1, 1], clear = 1) {
  const g = m.glare, two = g.tex2 >= 0 ? T.texs[g.tex2] : null;
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, defines: two ? { TWO: '' } : {},
    uniforms: { map: { value: tex }, map2: { value: two }, tint: { value: new THREE.Vector4(...tint, clear) }, scroll: { value: new THREE.Vector4(...(g.scroll || [0, 0]), ...(g.scroll2 || [0, 0])) }, time: WATER.time, expo: uniforms.expo },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map, map2; uniform vec4 tint, scroll; uniform float time; uniform vec3 expo; varying vec2 vUv;
      void main() {
        vec4 t = texture2D(map, vUv + fract(scroll.xy * time)); vec3 c = pow(t.rgb, vec3(2.2)) * tint.rgb * tint.a * t.a;
        #ifdef TWO
        vec4 u = texture2D(map2, vUv + fract(scroll.zw * time)); c *= pow(u.rgb, vec3(2.2)) * u.a;
        #endif
        gl_FragColor = vec4(pow(clamp(c * expo.x, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
      }` });
}
function additiveMaterial(tex) {
  return new THREE.MeshBasicMaterial({ map: tex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide });
}
const DEFAULT_CUBE = [[0.55, 0.55, 0.55], [0.5, 0.5, 0.5], [0.55, 0.55, 0.55], [0.5, 0.5, 0.5], [0.85, 0.83, 0.8], [0.3, 0.3, 0.3]];
const placeholderGeo = (() => { const g = new THREE.BoxGeometry(24, 24, 24); g.translate(0, 0, 12); return g; })();
const placeholderEdges = new THREE.EdgesGeometry(placeholderGeo);
const placeholderMat = new THREE.MeshBasicMaterial({ color: 0x9aa3ad, transparent: true, opacity: 0.18, depthWrite: false });
const placeholderLine = new THREE.LineBasicMaterial({ color: 0xb8c0c8 });

function angleMatrix4(a) {
  const D = DEG, sp = Math.sin(a[0] * D), cp = Math.cos(a[0] * D), sy = Math.sin(a[1] * D), cy = Math.cos(a[1] * D);
  const sr = Math.sin((a[2] || 0) * D), cr = Math.cos((a[2] || 0) * D);
  return new THREE.Matrix4().set(
    cp * cy, sr * sp * cy - cr * sy, cr * sp * cy + sr * sy, 0,
    cp * sy, sr * sp * sy + cr * cy, cr * sp * sy - sr * cy, 0,
    -sp, sr * cp, cr * cp, 0, 0, 0, 0, 1);
}

// a mover's (or its child's) displacement: x -> rot (x - pivot) + pivot + offset
function moverMatrix({ rot: r, pivot: pv, offset: off }) {
  const m = new THREE.Matrix4().set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1);
  const t1 = new THREE.Matrix4().makeTranslation(pv[0] + off[0], pv[1] + off[1], pv[2] + off[2]);
  const t0 = new THREE.Matrix4().makeTranslation(-pv[0], -pv[1], -pv[2]);
  return t1.multiply(m).multiply(t0);
}
const meshMaterial = (model, skinRow, me) => model.materials[skinRow[me.texture] ?? me.texture] || model.materials[me.texture] || { color: [0.35, 0.35, 0.35], tex: -1 };
// render colour times $color2, as the shaders take it: gamma to linear, except where it brightens
const modelTint = (p, mat) => [0, 1, 2].map((k) => { const x = (p.color && !mat.notint ? p.color[k] / 255 : 1) * (mat.color2 ? mat.color2[k] : 1); return x > 1 ? x : Math.max(0, x) ** 2.2; });
// a moving prop of many dots is bent by the graphics card: Vertigo's helicopter alone has eight thousand, worked out and sent anew every frame before, in sight or not
const BEND_FROM = 500;
function bendProp(o, pose) {
  const B = o.userData.bones; if (!B.value) B.value = new THREE.DataTexture(new Float32Array(pose.length), 3, pose.length / 12, THREE.RGBAFormat, THREE.FloatType);
  B.value.image.data.set(pose); B.value.needsUpdate = true; o.userData.pose = pose;
}
// where its dots are now, for marks: worked out only when something hits it
function bentDots(o) {
  const b = o.userData.bent, key = b.obj.userData.animKey; if (b.pos && b.key === key) return b.pos; b.key = key; b.pos = b.pos || new Float32Array(b.me.positions.length); b.nrm = b.nrm || new Float32Array(b.pos.length); skinMesh(b.me, b.obj.userData.pose, b.pos, b.nrm); return b.pos;
}
function makeProp(map, p, T, geoCache) {
  const obj = new THREE.Group();
  const m4 = angleMatrix4(p.angles);
  if (p.scale) m4.scale(new THREE.Vector3(p.scale, p.scale, p.scale));
  m4.setPosition(p.origin[0], p.origin[1], p.origin[2]);
  obj.matrixAutoUpdate = false; obj.matrix.copy(m4);
  obj.userData.base = m4.clone(); if (p.noShadow) obj.userData.noShadow = true;
  const model = p.modelIndex >= 0 ? map.models[p.modelIndex] : null;
  if (!model) {
    const box = new THREE.Mesh(placeholderGeo, placeholderMat), edges = new THREE.LineSegments(placeholderEdges, placeholderLine);
    box.visible = edges.visible = SET.markers;
    box.userData.marker = edges.userData.marker = true; // shown or hidden with the markers setting (setMarkers)
    obj.add(box, edges);
    obj.userData.placeholder = true;
    return obj;
  }
  const cube = p.light ? [0, 1, 2, 3, 4, 5].map((f) => new THREE.Vector3(p.light[f * 3], p.light[f * 3 + 1], p.light[f * 3 + 2]))
    : DEFAULT_CUBE.map((c) => new THREE.Vector3(...c));
  const dlDir = [0, 1, 2, 3].map(() => new THREE.Vector3()), dlCol = [0, 1, 2, 3].map(() => new THREE.Vector3());
  if (p.dlights) for (let k = 0; k * 6 < p.dlights.length && k < 4; k++) {
    dlDir[k].fromArray(p.dlights, k * 6); dlCol[k].fromArray(p.dlights, k * 6 + 3);
  }
  const skinRow = model.skins[Math.min(p.skin || 0, model.skins.length - 1)] || [], card = model.anim && !p.item && model.meshes.reduce((n, me) => n + me.positions.length / 3, 0) > BEND_FROM; if (card) obj.userData.bones = { value: null };
  model.meshes.forEach((me, i) => { const bent = card && !!me.weights && !meshMaterial(model, skinRow, me).additive;
    let geo = model.anim && !p.item ? null : geoCache.get(me); // boxes of a kind turn together: one copy for all
    if (geo && model.anim) (obj.userData.skin = obj.userData.skin || []).push({ me, geo });
    else if (model.anim) {
      // animated: this prop's own copy of the vertices, posed by updateAnims()
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(me.positions.slice(), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(me.normals.slice(), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(me.uvs, 2)); if (me.uv2s) geo.setAttribute('uvb', new THREE.BufferAttribute(me.uv2s, 2));
      geo.setIndex(new THREE.BufferAttribute(me.index, 1));
      if (p.item) geoCache.set(me, geo);
      if (bent) { geo.setAttribute('bw', new THREE.BufferAttribute(me.weights, 3)); geo.setAttribute('bi', new THREE.BufferAttribute(me.bones, 3)); geo.computeBoundingSphere(); }
      (obj.userData.skin = obj.userData.skin || []).push({ me, geo, bent });
    } else if (!geo) {
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(me.positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(me.normals, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(me.uvs, 2)); if (me.uv2s) geo.setAttribute('uvb', new THREE.BufferAttribute(me.uv2s, 2));
      geo.setIndex(new THREE.BufferAttribute(me.index, 1));
      geo.computeBoundingSphere();
      geoCache.set(me, geo);
    }
    const vl = p.vlight && p.vlight[i];
    if (vl) {
      // this prop's own baked light on the shared vertices
      const shared = geo;
      geo = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv', 'uvb', 'bw', 'bi']) if (shared.attributes[k]) geo.setAttribute(k, shared.attributes[k]);
      geo.setIndex(shared.index);
      geo.setAttribute('vlight', new THREE.BufferAttribute(vl, 3, true));
      if (p.vsun) geo.setAttribute('vsun', new THREE.BufferAttribute(p.vsun[i], 1, true));
      geo.boundingSphere = shared.boundingSphere;
    }
    const mat = meshMaterial(model, skinRow, me);
    const tex = mat.tex >= 0 && T ? T.texs[mat.tex] : null;
    if (mat.additive) {
      // light shafts and glows add light; without their texture they would only be a dark blob
      if (tex) { const m = new THREE.Mesh(geo, mat.glare ? glareMaterial(tex, mat, T, modelTint(p, mat.glare.notint ? { notint: true } : mat), p.clear ?? 1) : additiveMaterial(tex)); m.renderOrder = 3; obj.add(m); }
      return;
    }
    const kind = tex ? 0 : modelKind(model, mat), env = tex ? envUniforms(mat, T, p.cube ?? -1) : null;
    const sm = new THREE.ShaderMaterial({
      defines: { ...(bent ? { BENT: '' } : {}), ...(tex && hasOver(mat, me, T) ? { OVER: '' } : {}), ...(vl && p.vsun && map.sunCol ? { SUN: '' } : {}), ...(env ? { ENVMAP: '' } : {}), ...(tex && hasDetail(mat, T) ? { DETAIL: '' } : {}) },
      // the game draws a model's back faces only for $nocull materials: two-sided sheets (awnings, flags) are two layers
      // back to back, and drawing both sides of both lets them fight
      vertexShader: propVertex, fragmentShader: propFragment, side: mat.nocull ? THREE.DoubleSide : THREE.FrontSide,
      uniforms: { ...env, ...(bent && { bones: obj.userData.bones }), opaque: { value: !!mat.opaque }, map: { value: tex }, hasMap: { value: !!tex }, kind: { value: kind }, color: { value: new THREE.Vector3(...(kind ? KIND_COLOR[kind] : mat.color || [0.4, 0.4, 0.4])) },
        ...(tex && hasOver(mat, me, T) ? overUniforms(mat, T) : {}), ...(vl && p.vsun && map.sunCol ? sunUniforms : {}), ...(tex && hasDetail(mat, T) ? detailUniforms(mat, T) : {}), tint: { value: new THREE.Vector3(...modelTint(p, mat)) }, tintMask: { value: mat.tintMask ?? -1 }, unlit: { value: !!mat.unlit }, ...glowOf(tex ? mat : {}, T), alphaTest: { value: !!mat.alphatest },
        cube: { value: cube }, baked: { value: !!vl }, dlDir: { value: dlDir }, dlCol: { value: dlCol }, fogColor: uniforms.fogColor, expo: uniforms.expo, fogRange: mat.nofog ? NO_FOG : uniforms.fogRange, translucent: { value: !!(mat.translucent && tex) },
        fadeR: { value: new THREE.Vector2(...(p.fade || [0, 0])) }, fadeScale: uniforms.fadeScale, useDl: uniforms.useDl },
      transparent: !!(mat.translucent && tex), depthWrite: !(mat.translucent && tex),
    });
    const mesh = new THREE.Mesh(geo, sm); if (bent) mesh.userData.bent = { me, obj, key: null, pos: null, nrm: null }; obj.add(mesh);
  });
  if (card) bendProp(obj, Float32Array.from({ length: model.anim.bones.length * 12 }, (_, k) => (k % 12 % 5 ? 0 : 1))); // as it was made, until it moves
  return obj;
}



// ---------------------------------------------------------------- PVS (what may be seen from where)
// Each world triangle carries a signature: the list of BSP clusters it lies in (bsp.js). A mesh's triangles are
// sorted by signature once; when the camera moves into another cluster, the ranges whose clusters its PVS row
// includes are copied into the drawn index buffer. Draw calls stay as they are; walls hide the rest anyway, so the
// picture does not change, but enclosed places send far fewer triangles.
// triPart (props drawn together): which prop each triangle is of; partFade(part) -> [x, y, z, distance] past which it is gone, or null
function pvsIndex(geo, triSigs, idx, triPart = null, partFade = null) {
  const nt = triSigs.length, order = new Uint32Array(nt);
  for (let i = 0; i < nt; i++) order[i] = i;
  order.sort((a, b) => triSigs[a] - triSigs[b] || (triPart ? triPart[a] - triPart[b] : 0) || a - b);
  const pos = geo.attributes.position.array, IA = geo.attributes.position.count > 65535 ? Uint32Array : Uint16Array;
  const all = new IA(nt * 3), sig = [], start = [], count = [], box = [], fade = [], parts = []; let part = -1;
  for (let k = 0; k < nt; k++) {
    const t = order[k], sg = triSigs[t], pt = triPart ? triPart[t] : 0;
    if (!sig.length || sig[sig.length - 1] !== sg || part !== pt) { part = pt; parts.push(pt); sig.push(sg); start.push(k * 3); count.push(0); box.push(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity); if (partFade) fade.push(...(partFade(pt) || [0, 0, 0, Infinity])); }
    count[count.length - 1] += 3; const b = box.length - 6;
    for (let c = 0; c < 3; c++) {
      const v = all[k * 3 + c] = idx ? idx[t * 3 + c] : t * 3 + c;
      for (let x = 0; x < 3; x++) { const q = pos[v * 3 + x]; if (q < box[b + x]) box[b + x] = q; if (q > box[b + 3 + x]) box[b + 3 + x] = q; }
    }
  }
  geo.setIndex(new THREE.BufferAttribute(all, 1));
  return { all, attr: null, sig: Int32Array.from(sig), start: Uint32Array.from(start), count: Uint32Array.from(count), box: Float32Array.from(box), part: triPart ? parts : null, fade: partFade ? Float32Array.from(fade) : null };
}
// Which runs of its triangles a mesh draws, chosen anew each frame without sending anything to the card: runs in view of this cluster (PVS), then
// those in the picture. Many runs in one call need WEBGL_multi_draw; three draws a mesh that way when it says it is a BatchedMesh and has the lists.
const MULTI = () => (MULTI.on ??= !NO_MULTI && !!renderer.extensions.get('WEBGL_multi_draw'));
const NO_MULTI = /[?&]nomulti\b/.test(location.search); // for comparing pictures in tests
const NO_FAST = /[?&]nofast\b/.test(location.search); // likewise, everything by three.js
const GAP = 768; // so few indices that are only out of the picture are drawn along rather than start a run of their own
function multiMesh(m) {
  if (m.parent === S.group) { m.matrixAutoUpdate = false; m.frustumCulled = false; } // stays where it is, and updateRuns knows better what is in the picture
  const P = m.userData.pvs, n = P.sig.length; P.bytes = P.all.BYTES_PER_ELEMENT;
  Object.assign(m, { isBatchedMesh: true, _multiDrawStarts: new Int32Array(n), _multiDrawCounts: new Int32Array(n), _multiDrawCount: 0, _multiDrawInstances: null, _matricesTexture: null, _indirectTexture: null, _colorsTexture: null, colorTexture: null });
}
const runView = { planes: new Float64Array(24), m: new THREE.Matrix4(), f: new THREE.Frustum(), last: new Float64Array(17), key: null };
function updateRuns(seen, changed) {
  const R = runView, c = camera.position, scale = uniforms.fadeScale.value; camera.updateMatrixWorld();
  R.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); let same = !changed && R.last[16] === scale;
  for (let k = 0; k < 16; k++) if (R.last[k] !== R.m.elements[k]) { R.last[k] = R.m.elements[k]; same = false; } R.last[16] = scale;
  if (same && S.pvsNear) return;
  R.f.setFromProjectionMatrix(R.m); R.f.planes.forEach((p, k) => { R.planes[k * 4] = p.normal.x; R.planes[k * 4 + 1] = p.normal.y; R.planes[k * 4 + 2] = p.normal.z; R.planes[k * 4 + 3] = p.constant; });
  const F = R.planes; let tris = 0;
  if (changed || !S.pvsNear) { // the runs of this cluster, mesh by mesh; one with none is not drawn
    S.pvsNear = [];
    for (const m of S.pvsMeshes) {
      const P = m.userData.pvs, l = [], bx = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let r = 0; r < P.sig.length; r++) { const sg = P.sig[r]; if ((sg >= 0 && seen && !seen[sg]) || (P.area && P.area[r] && S.areaReach && !S.areaReach.has(P.area[r]))) continue; l.push(r); for (let k = 0; k < 3; k++) { bx[k] = Math.min(bx[k], P.box[r * 6 + k]); bx[k + 3] = Math.max(bx[k + 3], P.box[r * 6 + 3 + k]); } }
      if (l.length) S.pvsNear.push({ m, l: Uint32Array.from(l), bx }); else { m._multiDrawCount = 0; m.visible = false; m.userData.tris = 0; }
    }
  }
  for (const { m, l, bx } of S.pvsNear) {
    const P = m.userData.pvs, { start, count, box, fade } = P, starts = m._multiDrawStarts, counts = m._multiDrawCounts, still = m.parent === S.group; let near = Infinity, n = 0, end = -1, last = -1, lastQ = -1, sum = 0, part = 0;
    if (still) { // what moves is only sorted by the PVS
      for (let k = 0; k < 24 && part >= 0; k += 4) {
        const a = F[k], b = F[k + 1], c1 = F[k + 2], d = F[k + 3];
        if (a * bx[a > 0 ? 3 : 0] + b * bx[b > 0 ? 4 : 1] + c1 * bx[c1 > 0 ? 5 : 2] + d < -0.5) part = -1; // all of it out of the picture
        else if (a * bx[a > 0 ? 0 : 3] + b * bx[b > 0 ? 1 : 4] + c1 * bx[c1 > 0 ? 2 : 5] + d < -0.5) part = 1; // some of it may be
      }
      if (part < 0) { m._multiDrawCount = 0; m.visible = false; m.userData.tris = 0; continue; }
    }
    for (let q = 0; q < l.length; q++) {
      const r = l[q], b = r * 6;
      if (still) {
        let out = false;
        if (fade) { const f = r * 4, dx = c.x - fade[f], dy = c.y - fade[f + 1], dz = c.z - fade[f + 2], far = fade[f + 3] * scale; out = dx * dx + dy * dy + dz * dz > far * far * 1.0001 + 1; }
        if (part) for (let k = 0; !out && k < 24; k += 4) out = F[k] * box[F[k] > 0 ? b + 3 : b] + F[k + 1] * box[F[k + 1] > 0 ? b + 4 : b + 1] + F[k + 2] * box[F[k + 2] > 0 ? b + 5 : b + 2] + F[k + 3] < -0.5;
        if (out) continue;
      }
      if (n && (start[r] === end || (r - last === q - lastQ && start[r] - end < GAP))) counts[n - 1] = start[r] + count[r] - starts[n - 1] / P.bytes; // nothing the PVS hides lies between them
      else { starts[n] = start[r] * P.bytes; counts[n++] = count[r]; }
      end = start[r] + count[r]; last = r; lastQ = q;
      const x = Math.max(box[b] - c.x, 0, c.x - box[b + 3]), y = Math.max(box[b + 1] - c.y, 0, c.y - box[b + 4]), z = Math.max(box[b + 2] - c.z, 0, c.z - box[b + 5]), d = x * x + y * y + z * z; if (d < near) near = d;
    }
    m.userData.near = Math.sqrt(near);
    for (let k = 0; k < n; k++) sum += counts[k];
    m._multiDrawCount = n; m.visible = n > 0; tris += m.userData.tris = sum / 3;
  }
  if (S.fast) S.fast.stale = true;
  S.pvsTris = tris;
}
const NO_PVS = /[?&]nopvs\b/.test(location.search); // for comparing pictures in tests
const NO_SKY3D = /[?&]nosky3d\b/.test(location.search); // likewise, without the 3D skybox
// props and brush entities, culled whole like the engine culls entities: by the clusters their box touches, worked out
// again whenever they move
const pvsBox = new THREE.Box3();
function pvsObjects(V, all) {
  if (!S.pvsObjs) {
    S.pvsObjs = [];
    for (const o of [...(S.propObjs || []), ...(S.bodyObjs || [])]) if (o && !o.userData.sky3d && (o.isMesh || o.children.length)) S.pvsObjs.push(o);
  }
  const row = S.pvsRow, nLeaf = V.leafCluster.length, B = V.leafBox;
  for (const o of S.pvsObjs) {
    const u = o.userData;
    o.updateWorldMatrix(true, false);
    const e = o.matrixWorld.elements;
    let moved = !u.pvsM;
    if (!moved) for (let k = 0; k < 16; k++) if (u.pvsM[k] !== e[k]) { moved = true; break; }
    if (moved) {
      (u.pvsM || (u.pvsM = new Float64Array(16))).set(e);
      pvsBox.setFromObject(o);
      const cl = [];
      if (!pvsBox.isEmpty()) {
        const mn = pvsBox.min, mx = pvsBox.max;
        for (let i = 0; i < nLeaf; i++) {
          const x = V.leafCluster[i], b = i * 6;
          if (x < 0 || B[b] > mx.x + 1 || B[b + 3] < mn.x - 1 || B[b + 1] > mx.y + 1 || B[b + 4] < mn.y - 1 || B[b + 2] > mx.z + 1 || B[b + 5] < mn.z - 1) continue;
          cl.push(x);
        }
      }
      u.pvsCl = cl;
    } else if (!all) continue;
    // no clusters (outside the map): always drawn
    const off = !!row && u.pvsCl.length > 0 && !u.pvsCl.some((x) => row[x >> 3] & (1 << (x & 7)));
    if (off !== !!u.pvsOff) { u.pvsOff = off; cullLayer(o); }
  }
}
// hidden by area or PVS culling: layer 1, which the camera does not draw
function cullLayer(o) {
  const u = o.userData;
  const layer = u.sky3d && S.sky3d && S.sky3d.on ? (u.water ? 1 : SKY_LAYER)
    : u.areaOff || u.pvsOff ? 1 : u.water ? WATER_LAYER : 0;
  o.traverse((c) => { const fast = c.userData.fast && !(S.fast && S.fast.off); c.layers.set(!fast ? layer : layer === SKY_LAYER ? FAST_SKY : layer || (c.isBatchedMesh ? FAST_LAYER : 0)); });
  if (S.fast) S.fast.stale = true;
}

// ---------------------------------------------------------------- 3D skybox
// The room around sky_camera holds the far scenery at 1/scale. Like the engine, it is drawn first from the matching
// place in that room (camera position / scale), the 2D sky behind it, then the depth is cleared and the map drawn
// over it. Its meshes live on SKY_LAYER, which only skyCam sees. Inside the room itself (noclip) it is drawn as is.
const SKY_LAYER = 3, skyCam = new THREE.PerspectiveCamera(70, 1, 0.5, 80000);
skyCam.layers.set(SKY_LAYER);
/** the areas of the sky room, or null */
function skyAreas(map) {
  const sc = map.skyCamera, A = map.areas;
  if (!sc || !A || NO_SKY3D) return null;
  const reach = new Set([sc.area]), q = [sc.area];
  while (q.length) for (const b of A.links[q.pop()] || []) if (!reach.has(b)) { reach.add(b); q.push(b); }
  // a sky room joined to where the players are is no sky room
  return map.spawns.some((sp) => reach.has(pointArea(A, [sp.origin[0], sp.origin[1], sp.origin[2] + 40]))) ? null : reach;
}
function setupSky3d(map) {
  S.sky3d = null;
  const sc = map.skyCamera, reach = skyAreas(map); if (!reach) return;
  // sky_camera carries its own fog, under the same keys as the map's
  S.sky3d = { origin: sc.origin, scale: sc.scale, areas: reach, on: true,
    fog: new MapFog(map.entities.filter((e) => e.cls === 'sky_camera').slice(0, 1).map((e) => ({ ...e, cls: 'env_fog_controller' }))) };
  S.group.traverse((o) => { if (o !== S.group && o.userData.area && reach.has(o.userData.area)) o.userData.sky3d = true; });
  if (S.sky) S.sky.traverse((c) => c.layers.set(SKY_LAYER));
}
// the camera went into or out of the sky room
function skyRoomCheck(area) {
  const k = S.sky3d;
  if (!k) return;
  const on = !(area > 0 && k.areas.has(area));
  if (on === k.on) return;
  k.on = on;
  if (S.sky) S.sky.traverse((c) => c.layers.set(on ? SKY_LAYER : 0));
}
const viewForward = () => { const v = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); return [v.x, v.y, v.z]; };
function skyPass() {
  const k = S.sky3d;
  skyCam.fov = camera.fov; skyCam.aspect = camera.aspect; skyCam.updateProjectionMatrix();
  skyCam.position.set(k.origin[0] + camera.position.x / k.scale, k.origin[1] + camera.position.y / k.scale, k.origin[2] + camera.position.z / k.scale);
  skyCam.quaternion.copy(camera.quaternion);
  if (S.sky) { S.sky.position.copy(skyCam.position); S.sky.updateMatrix(); S.sky.updateMatrixWorld(true); }
  const keep = fogNow(), f = k.fog.at(0, viewForward());
  setFog(f && { ...f, start: f.start / k.scale, end: f.end / k.scale }); // in map units, the sky room is 1 / scale
  if (GPUT) GPUT.part('sky'); renderer.render(scene, skyCam); if (GPUT) GPUT.part('map');
  fogBack(keep);
}
// the view: the 3D skybox (when there is one and we are not in it), then the map over it
function renderView() {
  if (GPUT) GPUT.part('map');
  if (!S.sky3d || !S.sky3d.on) { renderer.render(scene, camera); return; }
  skyPass();
  // a colour background clears the screen even without autoClear: none while the map goes over the sky
  const bg = scene.background; scene.background = null;
  renderer.autoClear = false;
  renderer.clearDepth();
  renderer.render(scene, camera);
  renderer.autoClear = true; scene.background = bg;
}
function updatePvs() {
  const V = CULL && !NO_PVS && S.map && S.map.vis;
  if (!V) return;
  const p = camera.position, leaf = pointLeaf(V.tree, [p.x, p.y, p.z]);
  const c = leaf >= 0 ? V.leafCluster[leaf] : -1; // -1: in solid or outside the map, draw everything
  const changed = c !== S.pvsCluster;
  if (changed) { S.pvsCluster = c; S.pvsRow = c >= 0 ? pvsRow(V, c) : null; }
  pvsObjects(V, changed);
  if (!S.pvsMeshes || !S.pvsMeshes.length || (!changed && !MULTI())) return;
  if (changed) {
    S.pvsSeen = null;
    if (c >= 0) {
      const row = S.pvsRow, seen = S.pvsSeen = new Uint8Array(V.sigs.length);
      V.sigs.forEach((cl, s) => { for (const x of cl) if (row[x >> 3] & (1 << (x & 7))) { seen[s] = 1; break; } });
    }
  }
  const seen = S.pvsSeen;
  if (MULTI()) { updateRuns(seen, changed); return; }
  // without it: the runs in view are written together, for the meshes where they are not the same as before
  let tris = 0;
  for (const m of S.pvsMeshes) {
    const P = m.userData.pvs, on = P.on || (P.on = new Int8Array(P.sig.length).fill(-1)); let n = 0, diff = false;
    for (let r = 0; r < P.sig.length; r++) { const sg = P.sig[r], x = sg >= 0 && seen && !seen[sg] ? 0 : 1; if (on[r] !== x) { on[r] = x; diff = true; } if (x) n += P.count[r]; }
    tris += n / 3; if (!diff) continue;
    if (!P.attr) { P.attr = new THREE.BufferAttribute(P.all.slice(), 1); P.attr.setUsage(THREE.DynamicDrawUsage); m.geometry.setIndex(P.attr); }
    const dst = P.attr.array; n = 0;
    for (let r = 0; r < on.length; r++) if (on[r]) { dst.set(P.all.subarray(P.start[r], P.start[r] + P.count[r]), n); n += P.count[r]; }
    m.geometry.setDrawRange(0, n);
    P.attr.clearUpdateRanges(); P.attr.addUpdateRange(0, n); P.attr.needsUpdate = true;
    m.visible = n > 0;
  }
  S.pvsTris = tris;
}

// ---------------------------------------------------------------- static prop batches
// Static props never move or change, so their triangles go into a few large meshes: one per texture, area and map
// cell, with each vertex's light worked out here (the same ambient cube + world lights, or the baked light the prop
// shader would use). A map's ~1000 props then cost a few hundred draw calls instead of thousands; the picture is
// the same. Props that fade get their centre and fade distances on every vertex, for the same dithered fade.
const BATCH_CELL = 4096;
const batchVertex = `
  attribute vec3 vlight;
  #ifdef PAINT
  attribute vec3 coat; varying vec3 vCoat;
  #endif
  #ifdef FADE
  attribute float fadeId; uniform highp sampler2D fadeTex; // the prop's two dots there: centre + fade end, fade start
  uniform float fadeScale;
  #endif
  varying vec2 vUv; varying vec3 vView; varying vec3 vL; varying float vFade; ${ENV_VERTEX} ${LAYER_VERTEX}
  #ifdef SUN
  ${SUN_VERTEX}
  #endif
  #ifdef SUN
  attribute float vsun; varying float vSun;
  #endif
  #ifdef OVER
  attribute vec2 uvb; varying vec2 vOver;
  #endif
  void main() {
    #ifdef OVER
    vOver = uvb;
    #endif
    vUv = uv; vL = vlight; vFade = 1.0; ${ENV_VERTEX_MAIN} ${LAYER_VERTEX_MAIN}
    #ifdef SUN
    ${SUN_VERTEX_MAIN}
    #endif
    #ifdef SUN
    vSun = vsun;
    #endif
    #ifdef PAINT
    vCoat = pow(coat, vec3(2.2));
    #endif
    #ifdef FADE
    int fi = int(fadeId + 0.5) * 2; vec4 fadeC = texelFetch(fadeTex, ivec2(fi % 1024, fi / 1024), 0); float fadeB = texelFetch(fadeTex, ivec2(fi % 1024 + 1, fi / 1024), 0).x;
    float d = distance(cameraPosition, fadeC.xyz), e = fadeC.w * fadeScale, b = fadeB * fadeScale;
    if (d > e) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vFade = clamp((e - d) / max(e - b, 1.0), 0.0, 1.0);
    #endif
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const batchFragment = `
  uniform sampler2D map; uniform bool hasMap; uniform bool alphaTest; ${FOG_GLSL} ${LAYER_FRAGMENT}
  uniform int kind; uniform bool unlit; uniform vec3 tint;
  uniform int glow; uniform vec3 glowTint; uniform sampler2D glowMask; // $selfillum: 0 none, 1 by the texture's alpha, 2 by its own picture
  varying vec2 vUv; varying vec3 vL; varying float vFade;
  #ifdef PAINT
  varying vec3 vCoat; uniform float paint;
  #endif
  #ifdef DETAIL
  ${DETAIL_GLSL}
  #endif
  ${FADE_DITHER}
  ${PATTERN_GLSL}
  ${ENV_FRAGMENT}
  #ifdef SUN
  ${SUN_FRAGMENT}
  #endif
  #ifdef SUN
  varying float vSun;
  #endif
  #ifdef OVER
  ${OVER_GLSL}
  #endif
  void main() {
    if (fadeKeep(vFade) < 0.5) discard;
    vec4 t = hasMap ? picture(vUv) : vec4(1.0);
    if (alphaTest && t.a < 0.5) discard;
    vec3 albedo = hasMap ? pow(t.rgb, vec3(2.2)) : vec3(1.0);
    #ifdef DETAIL
    #ifdef TABLE
    detailRow();
    #endif
    albedo = detailed(albedo, vUv);
    #endif
    if (!hasMap && kind > 0) { vec2 fw = fwidth(vUv); albedo = mix(albedo, pattern(kind, vUv, albedo), 1.0 - smoothstep(0.004, 0.02, max(fw.x, fw.y))); }
    #ifdef PAINT
    albedo = paint < 0.0 ? albedo * vCoat : mix(albedo, mix(albedo * vCoat, vCoat, paint), t.a); // as the prop shader's tintMask
    #endif
    #ifdef OVER
    albedo = overlaid(albedo);
    #endif
    vec3 light = pow(vL * 2.0, vec3(2.2));
    #ifdef SUN
    light = sunLight(light, vSun);
    #endif
    vec3 c = albedo * light * expo.z * expo.x; // light (tint and untextured colour included), as the prop shader
    ${envAdd('0.0', 'light')}
    c = unlit ? c / expo.z : c / (1.0 + c * expo.y);
    if (glow > 0) c = mix(c, glowTint * albedo * tint * expo.x, glow == 2 ? texture2D(glowMask, vUv).rgb : vec3(t.a));
    c = pow(c + shine, vec3(1.0 / 2.2));
    gl_FragColor = vec4(withFog(c), 1.0);
  }`;
const NO_BATCH = /[?&]nobatch\b/.test(location.search); // for comparing pictures in tests
function canBatch(map, p) {
  if (NO_BATCH || !CULL) return false;
  if (!p.isStatic || p.hidden || p.modelIndex < 0) return false;
  const model = map.models[p.modelIndex];
  if (!model || model.anim) return false;
  const skinRow = model.skins[Math.min(p.skin || 0, model.skins.length - 1)] || [];
  return model.meshes.every((me) => { const m = meshMaterial(model, skinRow, me); return !m.additive && !m.translucent && (m.tintMask === undefined || (map.version === 21 && !(m.color2 && Math.max(...m.color2) > 1))); });
}
function buildStaticBatches(map, T, list) {
  const batches = new Map(), mats = new Map(), L = new Layers(map), merge = canMerge(map), sky = skyAreas(map);
  const enc = (x) => Math.min(255, Math.round(Math.pow(Math.max(x, 0), 1 / 2.2) * 127.5)); // linear light -> vlight byte
  for (const i of list) {
    const p = map.props[i], model = map.models[p.modelIndex];
    const skinRow = model.skins[Math.min(p.skin || 0, model.skins.length - 1)] || [];
    const fade = p.fade ? 1 : 0;
    const cell = `${Math.floor(p.origin[0] / BATCH_CELL)},${Math.floor(p.origin[1] / BATCH_CELL)}`;
    model.meshes.forEach((me, k) => {
      const mat = meshMaterial(model, skinRow, me), tex = mat.tex >= 0 && T ? T.texs[mat.tex] : null;
      const kind = tex ? 0 : modelKind(model, mat), env = tex && mat.env ? (mat.env.near ? p.cube ?? -1 : mat.env.cube) : -1;
      const sunlit = !!(map.sunCol && p.vsun && !mat.unlit), paint = mat.tintMask !== undefined && tex ? mat.tintMask : -1;
      const det = tex && hasDetail(mat, T) ? mat : null, over = tex && hasOver(mat, me, T) ? mat : null;
      let A = null, layer = 0, row = null, envU = null; // A: the set of layers its texture is in, or what a table's materials have in common
      if (merge && tex && !over && !mat.glow && !mat.alphatest) {
        if (env < 0 && !det) { const a = L.add(mat.tex); if (a) { A = a[0]; layer = a[1]; } }
        else { envU = env < 0 ? null : envUniforms(mat, T, env); row = env >= 0 && !envU ? null : tableRow(L, mat, envU, T, !!det, false); if (row) A = row.key; }
      }
      const mkey = `${over ? `over${mat.over},${mat.overMode}|` : ''}${sunlit ? 'sun|' : ''}${paint < 0 ? '' : 'paint' + paint + '|'}${det && row ? 'detail|' : det ? `detail${mat.detail},${mat.detailScale},${mat.detailMode},${mat.detailFactor}|` : ''}${env < 0 || row ? '' : env + ':' + model.materials.indexOf(mat) + ':' + p.modelIndex}|${A ? A : tex ? tex.id : '-' + kind}|${mat.alphatest ? 1 : 0}|${mat.nocull ? 1 : 0}|${fade}|${mat.unlit ? 1 : 0}|${mat.nofog ? 1 : 0}|${tex && mat.glow ? [mat.glow.mask, mat.glow.tint, modelTint(p, mat)].join() : ''}`;
      const key = merge ? `${mkey}|${sky && sky.has(p.area || 0) ? 'sky' + p.area : ''}` : `${mkey}|${p.area || 0}|${cell}`;
      let b = batches.get(key);
      if (!b) batches.set(key, b = { mkey, layers: A, sets: row ? row.sets : [A], rows: row ? [] : null, over, sunlit, paint, det, tex, kind, alphaTest: !!mat.alphatest, nocull: !!mat.nocull, unlit: !!mat.unlit, nofog: !!mat.nofog, glow: tex && mat.glow ? mat : null, env: env < 0 || row ? null : envUniforms(mat, T, env), tint: modelTint(p, mat), fade, area: merge && !(sky && sky.has(p.area || 0)) ? 0 : p.area || 0, areas: merge && !(sky && sky.has(p.area || 0)), parts: [], nv: 0, ni: 0 });
      if (row) layer = rowOf(b.rows, row.row);
      b.parts.push({ p, i, me, k, mat, tex, kind, layer });
      b.nv += me.positions.length / 3; b.ni += me.index.length;
    });
  }
  const out = [], n = new THREE.Vector3();
  // where each prop fades with the distance, once a prop and not at every vertex (that took 117 MB in CS:GO's Dust 2)
  const fadeData = new Float32Array(1024 * 4 * Math.max(1, Math.ceil(map.props.length / 512))), fadeTex = new THREE.DataTexture(fadeData, 1024, fadeData.length / 4096, THREE.RGBAFormat, THREE.FloatType);
  map.props.forEach((p, i) => { if (p.fade) fadeData.set([p.origin[0], p.origin[1], p.origin[2], p.fade[1], p.fade[0]], i * 8); }); fadeTex.needsUpdate = true; if (S.mapTex) S.mapTex.push(fadeTex);
  for (const b of batches.values()) {
    const pos = new Float32Array(b.nv * 3), uv = new Float32Array(b.nv * 2), lit = new Uint8Array(b.nv * 3);
    const idx = b.nv > 65535 ? new Uint32Array(b.ni) : new Uint16Array(b.ni), tsig = new Int32Array(b.ni / 3), tpart = new Uint32Array(b.ni / 3);
    const nrm = b.env || b.rows || b.sunlit ? new Float32Array(b.nv * 3) : null, coat = b.paint < 0 && !b.sunlit ? null : new Uint8Array(b.nv * 3), vsun = b.sunlit ? new Uint8Array(b.nv) : null, uvb = b.over ? new Float32Array(b.nv * 2) : null, lay = b.layers ? new Uint16Array(b.nv) : null;
    const fid = b.fade ? new (map.props.length > 65535 ? Uint32Array : Uint16Array)(b.nv) : null;
    let v0 = 0, i0 = 0;
    for (const { p, i: pi, me, k, mat, tex, kind, layer } of b.parts) {
      const m4 = angleMatrix4(p.angles), e = m4.elements, o = p.origin, big = p.scale || 1;
      const P = me.positions, N = me.normals, nv = P.length / 3;
      const tint = modelTint(p, mat);
      const col = tex ? [1, 1, 1] : kind ? KIND_COLOR[kind] : mat.color || [0.4, 0.4, 0.4];
      const g = coat ? col : [0, 1, 2].map((c) => tint[c] * col[c]); // folded into the light: albedo is the texture alone
      const vl = p.vlight && p.vlight[k];
      const cube = p.light ? [0, 1, 2, 3, 4, 5].map((f) => [p.light[f * 3], p.light[f * 3 + 1], p.light[f * 3 + 2]]) : DEFAULT_CUBE;
      const dls = [];
      if (p.dlights) for (let d = 0; d * 6 < p.dlights.length && d < 4; d++) dls.push(p.dlights.slice(d * 6, d * 6 + 6));
      const plain = vl && !b.unlit && g[0] === 1 && g[1] === 1 && g[2] === 1; if (plain) lit.set(vl, v0 * 3);
      for (let v = 0; v < nv; v++) {
        const x = P[v * 3] * big, y = P[v * 3 + 1] * big, z = P[v * 3 + 2] * big, w = v0 + v;
        pos[w * 3] = e[0] * x + e[4] * y + e[8] * z + o[0];
        pos[w * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + o[1];
        pos[w * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + o[2];
        uv[w * 2] = me.uvs[v * 2]; uv[w * 2 + 1] = me.uvs[v * 2 + 1];
        if (nrm) { const a = N[v * 3], bb = N[v * 3 + 1], cc = N[v * 3 + 2], q = w * 3; nrm[q] = e[0] * a + e[4] * bb + e[8] * cc; nrm[q + 1] = e[1] * a + e[5] * bb + e[9] * cc; nrm[q + 2] = e[2] * a + e[6] * bb + e[10] * cc; }
        if (!plain) for (let c = 0; c < 3; c++) {
          let L;
          if (b.unlit) L = 1;
          else if (vl) L = Math.pow(vl[v * 3 + c] / 127.5, 2.2);
          else {
            if (c === 0) {
              const a = N[v * 3], bb = N[v * 3 + 1], cc = N[v * 3 + 2];
              n.set(e[0] * a + e[4] * bb + e[8] * cc, e[1] * a + e[5] * bb + e[9] * cc, e[2] * a + e[6] * bb + e[10] * cc).normalize();
            }
            const x2 = n.x * n.x, y2 = n.y * n.y, z2 = n.z * n.z;
            L = x2 * cube[n.x > 0 ? 0 : 1][c] + y2 * cube[n.y > 0 ? 2 : 3][c] + z2 * cube[n.z > 0 ? 4 : 5][c];
            for (const d of dls) L += d[3 + c] * Math.max(n.x * d[0] + n.y * d[1] + n.z * d[2], 0);
          }
          lit[w * 3 + c] = enc(L * g[c]);
        }
      }
      if (fid) fid.fill(pi, v0, v0 + nv);
      if (lay) lay.fill(layer, v0, v0 + nv);
      if (vsun) vsun.set(p.vsun[k], v0);
      if (uvb) uvb.set(me.uv2s, v0 * 2);
      if (coat) { const q = tint.map((x) => Math.round(Math.min(1, x) ** (1 / 2.2) * 255)); for (let v = v0; v < v0 + nv; v++) coat.set(q, v * 3); }
      const I = me.index;
      for (let t = 0; t < I.length; t++) idx[i0 + t] = I[t] + v0;
      tsig.fill(p.sig ?? -1, i0 / 3, (i0 + I.length) / 3); tpart.fill(pi, i0 / 3, (i0 + I.length) / 3);
      v0 += nv; i0 += I.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('vlight', new THREE.BufferAttribute(lit, 3, true));
    if (nrm) geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    if (vsun) geo.setAttribute('vsun', new THREE.BufferAttribute(vsun, 1, true));
    if (uvb) geo.setAttribute('uvb', new THREE.BufferAttribute(uvb, 2));
    if (coat) geo.setAttribute('coat', new THREE.BufferAttribute(coat, 3, true));
    if (fid) geo.setAttribute('fadeId', new THREE.BufferAttribute(fid, 1));
    if (lay) geo.setAttribute('layer', new THREE.BufferAttribute(lay, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    let sm = mats.get(b.rows ? b : b.mkey);
    if (!sm) {
      sm = new THREE.ShaderMaterial({
        vertexShader: batchVertex, fragmentShader: batchFragment, side: b.nocull ? THREE.DoubleSide : THREE.FrontSide, defines: { ...(uvb ? { OVER: '' } : {}), ...(vsun ? { SUN: '' } : {}), ...(b.det ? { DETAIL: '' } : {}), ...(coat ? { PAINT: '' } : {}), ...(b.fade ? { FADE: '' } : {}), ...(b.env || (b.rows && b.sets[3]) ? { ENVMAP: '' } : {}), ...(lay ? { LAYERS: '' } : {}), ...(b.rows ? { TABLE: '' } : {}) },
        uniforms: { ...b.env, ...(b.rows ? tableUniforms(L, b.sets, b.rows) : lay ? { maps: { value: L.tex(b.layers) } } : {}), ...(coat ? { paint: { value: b.paint } } : {}), ...(uvb ? overUniforms(b.over, T) : {}), ...(vsun ? sunUniforms : {}), ...(b.det ? detailUniforms(b.det, T) : {}), map: { value: lay ? null : b.tex }, hasMap: { value: !!b.tex }, kind: { value: b.kind || 0 }, alphaTest: { value: b.alphaTest }, unlit: { value: b.unlit }, ...glowOf(b.glow || {}, T), tint: { value: new THREE.Vector3(...b.tint) },
          fogColor: uniforms.fogColor, expo: uniforms.expo, fogRange: b.nofog ? NO_FOG : uniforms.fogRange, fadeScale: uniforms.fadeScale, ...(b.fade ? { fadeTex: { value: fadeTex } } : {}) },
      });
      mats.set(b.rows ? b : b.mkey, sm);
    }
    const mesh = new THREE.Mesh(geo, sm);
    mesh.userData.area = b.area;
    if (map.vis && tsig.some((x) => x >= 0)) mesh.userData.pvs = pvsIndex(geo, tsig, idx, tpart, b.fade ? (i) => { const q = map.props[i]; return q.fade && [...q.origin, q.fade[1]]; } : null);
    if (b.areas && mesh.userData.pvs) mesh.userData.pvs.area = Uint16Array.from(mesh.userData.pvs.part, (i) => map.props[i].area || 0);
    out.push(mesh);
  }
  return out;
}

// spawn markers
function spawnMarker(team) {
  const col = team === 'RED' ? 0xd04a3a : team === 'BLU' ? 0x3f6fb0 : 0xe8a23a;
  const g = new THREE.BoxGeometry(48, 48, 82);
  g.translate(0, 0, 41);
  const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, depthWrite: false });
  const mesh = new THREE.Mesh(g, m);
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: col })));
  return mesh;
}

// ---------------------------------------------------------------- state
const HULL = { stand: [24, 24, 41], duck: [24, 24, 31] };
const EYE = { stand: 68, duck: 45 };
const S = {
  map: null, world: null, group: null,
  pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0,
  tapped: new Set(), mode: 'walk', ducking: false, onGround: false, eyeZ: null, eyeOfs: 0, gyro: false, spawnIdx: 0,
  move: { x: 0, y: 0 }, keys: new Set(), up: false, down: false, tpCooldown: 0,
  P: newPlayer(), prevPos: new THREE.Vector3(), acc: 0, team: 0, picking: false,
};

// ---------------------------------------------------------------- loading
const status = (t) => { $('status').textContent = t; };
const progress = (p) => { $('bar').style.visibility = p === null ? 'hidden' : 'visible'; $('bar').firstElementChild.style.width = `${(p || 0) * 100}%`; };

async function bytesToText(buf, name) {
  const u8 = new Uint8Array(buf);
  if (u8[0] === 0x1f && u8[1] === 0x8b) {
    const ds = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(ds).text();
  }
  return new TextDecoder('utf-8').decode(u8);
}

// opts (official maps): onNet({n, bytes}) while the worker downloads content, onDone(d) when the map is in,
// onEnd(ok) when the worker stops (ok: the map loaded)
// ?old and ?time: how long the map took, from having its file to standing in it, and what came down for it; stays until the next
function showLoadTime(t0, bytes) {
  let el = document.getElementById('loadTime');
  if (!el) { el = document.createElement('div'); el.id = 'loadTime'; el.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:60;padding:5px 12px;background:rgba(0,0,0,.75);color:#fff;font:14px sans-serif;pointer-events:none;white-space:nowrap'; document.body.append(el); }
  el.textContent = `${OLD_LOAD ? L('옛 방식', 'Old way') : L('지금 방식', 'New way')} · ${L('여는 시간', 'opened in')} ${((performance.now() - t0) / 1000).toFixed(1)}${L('초', ' s')} · ${bytes ? L(`받은 게임 파일 ${mbStr(bytes)}`, `${mbStr(bytes)} of game files`) : L('게임 파일은 받아 둔 것', 'game files already here')}`;
}
function runWorker(msg, transfer, name, opts = {}) {
  const t0 = performance.now(); let netBytes = 0;
  status(L(`${name} 처리 중…`, `Processing ${name}…`));
  progress(0);
  warmAmbient(opts.game || (hostedGame(mapBase(name)) || { id: 'tf' }).id);
  const worker = new Worker('./worker.js', { type: 'module' });
  const end = (ok) => { worker.terminate(); if (opts.onEnd) opts.onEnd(ok); };
  worker.onmessage = (e) => {
    const d = e.data;
    if (d.type === 'progress') progress(d.p);
    else if (d.type === 'net') { netBytes = d.bytes; if (opts.onNet) opts.onNet(d); }
    else if (d.type === 'warn') console.warn(d.message);
    else if (d.type === 'error') { status(L('오류: ', 'Error: ') + d.message.split('\n')[0]); progress(null); end(); }
    else if (d.type === 'done') {
      end(true); progress(null); d.map.game = opts.game || d.map.game || DEFAULT_GAME; enterMap(d.map, name); if (SHOW_TIME) showLoadTime(t0, netBytes);
      if (opts.onDone) opts.onDone(d); else if (d.used) keepMapContent(name, d.used);
    }
  };
  worker.onerror = (e) => { status(L('오류: ', 'Error: ') + e.message); progress(null); end(); };
  worker.postMessage({ ...msg, name }, transfer);
  return worker;
}
function loadText(text, name) {
  if (!/\b(world|versioninfo)\s*\{/.test(text.slice(0, 20000))) {
    status(L('VMF/BSP 파일이 아닌 것 같습니다: ', 'This does not look like a VMF/BSP file: ') + name);
    return;
  }
  runWorker({ text }, [], name);
}
async function loadBuffer(buf, name, game = null) {
  const u8 = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (u8[0] === 0x56 && u8[1] === 0x42 && u8[2] === 0x53 && u8[3] === 0x50) { // VBSP
    await openBsp(buf, name, true, game);
    return;
  }
  loadText(await bytesToText(buf, name), name);
}
// a .bsp not in the official list: its game files come from the linked folder, and what that has not from our bucket
// (hosted.js), unless turned off. keep: remember the map and what it read from the folder (not for example maps)
// game: walk it by this game's rules instead of its spawns' (an example map listed under both games)
async function openBsp(buf, name, keep = true, game = null) {
  if (!keep) FILE_MAP.next = null;
  const fill = await fillFor(buf).catch((err) => { console.warn('fill', err); return null; });
  let worker = null;
  const end = () => { worker = null; $('dlCancel').style.display = 'none'; };
  worker = runWorker({ buffer: buf, ...texLimits(), vpks: gameList(), fill }, [buf], name, {
    game,
    onNet: (d) => { if (!d.n) return; status(L(`${name}: 게임 파일 받는 중… ${d.n} / ${d.total}개`, `${name}: downloading game files… ${d.n} / ${d.total}`) + ` · ${mbStr(d.bytes)}`); },
    onDone: (d) => {
      if (keep) keepMapContent(name, d.used);
      const own = fill && HOSTED.games.find((g) => g.ns === fill.ns);
      if (fill && fill.save && own && own.store) touchHosted([...(keep ? [] : ['m:' + COMMUNITY + mapBase(name)]), ...d.filled.map((p) => own.store.fileKey(p))], HOSTED.mod.HOSTED_KEEP_MAX);
    },
    onEnd: end,
  });
  if (fill) { $('dlCancel').style.display = ''; $('dlCancel').onclick = () => { if (worker) worker.terminate(); end(); progress(null); status(L('취소했습니다', 'Cancelled')); }; }
}
// where a map file's missing game files come from, or null (turned off, or no list to be had)
async function fillFor(buf) {
  if (SET.fill === false) return null;
  await Promise.race([HOSTED.ready, new Promise((r) => setTimeout(r, 5000))]); // the lists are still on their way
  const mod = HOSTED.mod, g = mod && HOSTED.games.find((x) => x.id === mod.gameOfBsp(buf));
  if (!g) return null;
  if (g.more && !g.moreIx) {
    const st = g.store ? mod.hostedStore(g.ns + g.more) : null;
    try { g.moreIx = await mod.fetchIndex(g.base + g.more, undefined, OLD_LOAD); if (st) st.putIndex(g.moreIx).catch(() => {}); }
    catch (err) { console.warn('hosted more', err); g.moreIx = st ? await st.getIndex().catch(() => null) : null; }
  }
  return { base: g.base, ns: g.ns, ...mod.allFiles(g.ix, g.moreIx, g.more), save: !!(g.store && hostedKeep()), folderLast: otherGame(g.id) };
}
// the linked folder is another game's than this map's (kept content can be of either)
const otherGame = (id) => !!GAME.game && !GAME.stored && GAME.game !== id;

// PC browser with no game folder linked and nothing to fill in for it: say first that textures and footsteps will be
// missing (1.12.3)
$('openBtn').onclick = () => {
  if (!IN_ANDROID_APP && !MOBILE_WEB && !gameList().length && !GAME.stored && (SET.fill === false || HOSTED.offline || !HOSTED.games.length)) {
    $('ngHosted').style.display = $('hostedItem').classList.contains('gone') ? 'none' : '';
    openPop('noGamePop'); $('ngGo').focus(); return; }
  $('file').click();
};
$('ngGo').onclick = () => { closePops(); $('file').click(); };
$('ngCancel').onclick = () => closePops();
$('ngFolder').onclick = () => openPop('folderPop');
$('ngHosted').onclick = () => ACTIONS.hosted();
$('file').onchange = async () => {
  const f = $('file').files[0];
  if (!f) return;
  $('file').value = '';
  await openMapFile(f, f.name);
};
// Which game a map opened from a file is played as. Its spawns say so; when they cannot (surf, bhop and kz maps are played in both
// games, or it has spawns of both) a window asks, with the last choice for this map picked, and the pause menu can change it.
// next: the file being opened; now: the one that is open (null: an official or community map, whose game is known)
var FILE_MAP = { next: null, now: null };
const GAMES_KEY = 'spawnpoint.games';
$('gameSeg').innerHTML = GAME_LIST.map((g) => `<button data-g="${g.id}">${g.label}</button>`).join('');
const readGames = () => { try { return JSON.parse(localStorage.getItem(GAMES_KEY)) || {}; } catch { return {}; } };
function rememberGame(name, game) {
  const all = readGames(), key = mapBase(name); delete all[key]; all[key] = game;
  try { localStorage.setItem(GAMES_KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-200)))); } catch {}
}
/** the game to play it as, or null when the window was closed */
async function gameForFile(buf, name) {
  const mod = HOSTED.mod || await import('./hosted.js'), { game, both } = mod.gamesOfBsp(buf), last = readGames()[mapBase(name)];
  if (!both && !/^(surf|bhop|b?kz)_/.test(mapBase(name))) return last || game;
  return askGame(name, last || game);
}
// asked on the title, or over the pause menu (with more than two games to change to)
const GAME_HOME = $('gamePop').parentElement;
function askGame(name, pick) {
  const over = S.paused ? $('pause') : GAME_HOME; if ($('gamePop').parentElement !== over) over.append($('gamePop'));
  if (GAME_LIST.length > 2) $('gamePop').querySelector('.dl-msg').textContent = S.paused ? L('어느 게임으로 다시 열까요?', 'Which game should it open again as?') : L('여러 게임에서 쓰이는 맵 같습니다. 어느 게임으로 열까요?', 'This map seems to be played in more than one game. Which one should it open as?');
  $('gameName').textContent = mapBase(name);
  const seg = [...document.querySelectorAll('#gameSeg [data-g]')], show = () => { for (const b of seg) b.classList.toggle('on', b.dataset.g === pick); };
  show();
  openPop('gamePop'); $('gameGo').focus();
  return new Promise((done) => {
    const go = () => { rememberGame(name, pick); GAME_ASK = null; closePops(); done(pick); };
    GAME_ASK = () => done(null); // any other way the window closes
    for (const b of seg) { b.onclick = () => { pick = b.dataset.g; show(); $('gameGo').focus(); }; b.ondblclick = go; }
    $('gameGo').onclick = go;
  });
}
/** the open file again as another game: the only other one, or the one asked for */
async function switchGame() {
  const f = FILE_MAP.now, others = GAME_LIST.filter((g) => g !== playing());
  if (!f) return;
  const game = others.length === 1 ? others[0].id : await askGame(f.name, others[0].id);
  if (!game) return;
  rememberGame(f.name, game);
  closePause(false); showTitle(); openMapFile(f.blob, f.name, f.fromCache, game);
}
async function openMapFile(blob, name, fromCache = false, game = null) {
  status(L(`${name} 읽는 중…`, `Reading ${name}…`) + ` (${(blob.size / 1048576).toFixed(1)} MB)`);
  CONTENT.mapBlob = /\.bsp$/i.test(name) && !fromCache ? blob : null;
  try {
    const buf = await blob.arrayBuffer(), bsp = buf.byteLength > 1036 && new DataView(buf).getUint32(0, true) === 0x50534256; // "VBSP"
    if (bsp && !game && !(game = await gameForFile(buf, name))) { status(L('취소했습니다', 'Cancelled')); return; }
    if (/\.bsp$/i.test(name)) touchRecent(name);
    FILE_MAP.next = bsp && !hostedGame(mapBase(name)) ? { blob, name, fromCache } : null;
    await loadBuffer(buf, name, game);
  }
  catch (err) { status(L('파일을 읽지 못했습니다: ', 'Could not read the file: ') + err.message); }
}
// ---------------------------------------------------------------- game content (VPK) the user links
// Nothing is uploaded: the browser hands us only the files/folder the user picks, and we read them locally.
// sound VPKs are kept apart (GAME.sound): the map loader does not need them, and they are not copied when remembering
const GAME = { files: [], extra: [], sound: [], stored: false, game: null }; // game: one of games.js, from the VPK names
const VPK_RE = VPK_NAME;
const SOUND_VPK = /_sound_misc_/i;
// picked files → VPKs plus loose models/materials (tf/custom, tf/download, loose tf, or an added content folder)
function gameEntries(files, forcePrio) {
  const out = [];
  for (const f of files) {
    if (VPK_RE.test(f.name)) { if (!forcePrio) out.push({ name: f.name, file: f }); continue; }
    const lp = f.webkitRelativePath ? loosePath(f.webkitRelativePath) : null;
    if (lp) out.push({ name: f.name, file: f, path: lp.path, prio: forcePrio || lp.prio });
  }
  return out;
}
function setGame(entries, label, extra) {
  const snd = entries.filter((f) => !f.path && SOUND_VPK.test(f.name));
  entries = entries.filter((f) => !snd.includes(f));
  if (extra) GAME.extra = GAME.extra.concat(entries); else { GAME.files = entries; GAME.sound = snd; GAME.stored = false; }
  resetSteps();
  const all = GAME.files.concat(GAME.extra, GAME.sound);
  const vpks = all.filter((f) => !f.path), loose = all.length - vpks.length;
  const has = (re) => vpks.some((f) => re.test(f.name));
  const el = $('gameStatus');
  CONTENT.fs = null; CONTENT.gen++;
  if (!all.length) {
    el.className = '';
    el.textContent = `${label ? label + ': ' : ''}` + L('게임 VPK 파일을 찾지 못했습니다. "Team Fortress 2"나 "Counter-Strike Source" 폴더를 골라 주세요.', 'No game VPK files found. Pick the "Team Fortress 2" or "Counter-Strike Source" folder.');
    gameLine(L('VPK를 찾지 못했습니다', 'No VPK files found'), 'warn');
    return;
  }
  GAME.game = vpkGame(vpks.map((f) => f.name)) || GAME.game;
  const G = GAMES[GAME.game || DEFAULT_GAME];
  const missing = [];
  if (vpks.length && !has(new RegExp(`^${G.need}_dir`, 'i'))) missing.push(G.need);
  if (vpks.length && !has(/^hl2_textures_dir/i)) missing.push(L('hl2 텍스처', 'hl2 textures'));
  // tf picked instead of its parent: hl2 is next to it, not inside
  const noHl2 = vpks.length && !has(/^hl2_/i) && !GAME.stored;
  el.className = noHl2 ? 'warn' : 'ok';
  el.textContent = `${label ? label + ' · ' : ''}` + L(`VPK ${vpks.length}개` + (loose ? ` · 낱개 파일 ${loose}개` : '') + ' 연결됨', `${vpks.length} VPKs` + (loose ? ` · ${loose} loose files` : '') + ' linked') +
    (missing.length ? L(` (없음: ${missing.join(', ')})`, ` (missing: ${missing.join(', ')})`) : '') +
    (noHl2 ? L(` — hl2 폴더가 빠졌습니다. ${G.dir} 폴더 말고 그 위의 "${G.title}" 폴더를 다시 연결해 주세요.`, ` — the hl2 folder is missing. Link the "${G.title}" folder above ${G.dir}, not ${G.dir} itself.`) : '');
  $('gameBtn').textContent = L('다른 폴더 고르기', 'Pick another folder');
  gameLine(noHl2 ? L('hl2 폴더가 빠졌습니다 · 다시 연결해 주세요', 'The hl2 folder is missing · link again') : `✓ ${label && !extra ? label : G.title} ${L('연결됨', 'linked')}`, noHl2 ? 'warn' : 'ok');
}
// the short line under '게임 폴더 연결' on the title (the full text is in the folder window)
function gameLine(t, cls = '') { const l = $('gameLine'); l.textContent = t; l.className = 'tl ' + cls; }
const gameList = () => GAME.files.concat(GAME.extra);

// ---- keeping what opened maps used, for the next visit without the folder (OPFS, the browser's private storage).
// The linked folder is never copied whole (that was 15 GB): only the maps that were opened (maps-cache/, see the
// map list section) and the content files they read (content/). Both share STORE_MAX, least recently used go first.
// not in the Android app: the content is already on the phone
const OPFS_OK = !IN_ANDROID_APP && !!(navigator.storage && navigator.storage.getDirectory) && typeof FileSystemFileHandle !== 'undefined' &&
  'createWritable' in FileSystemFileHandle.prototype;
const STORE_MAX = 4 * 1073741824;
const STORE_KEY = 'vmfviewer.store'; // 'off' turns keeping off (settings → 저장); anything else, unset included, keeps
const gb = (n) => n < 1073741824 ? Math.max(n ? 1 : 0, Math.round(n / 1048576)) + ' MB' : (n / 1073741824).toFixed(n > 1073741824 * 10 ? 0 : 1) + ' GB';
const storePref = () => { try { return localStorage.getItem(STORE_KEY); } catch { return null; } };
const storeOn = () => OPFS_OK && storePref() !== 'off'; // on unless turned off (user decision, v1.11.13)
function setStorePref(on) {
  try { localStorage.setItem(STORE_KEY, on ? 'on' : 'off'); } catch {}
  if (on && navigator.storage.persist) navigator.storage.persist().catch(() => false);
  updateStoreUi();
}
// content/index.json: path -> { f: file name in content/, s: size, t: last used }
const CONTENT = { index: {}, next: 0, fs: null, gen: 0, queue: Promise.resolve(), last: null, mapBlob: null };
async function contentDir() { const root = await navigator.storage.getDirectory(); return root.getDirectoryHandle('content', { create: true }); }
async function saveContentIndex() {
  try {
    const w = await (await (await contentDir()).getFileHandle('index.json', { create: true })).createWritable();
    await w.write(JSON.stringify({ next: CONTENT.next, files: CONTENT.index })); await w.close();
  } catch (err) { console.warn('content index', err); }
}
const storedBytes = () => Object.values(CONTENT.index).reduce((a, c) => a + c.s, 0) +
  Object.values(MAPS.index.cache).reduce((a, c) => a + c.s, 0);
// a map was opened: remember it and the content it read (in the background, one map at a time)
function keepMapContent(name, used, blob = CONTENT.mapBlob) {
  CONTENT.last = { name, used, blob };
  CONTENT.queue = CONTENT.queue.then(() => storeContent(name, used, blob)).catch((err) => console.warn('store', err));
}
async function storeContent(name, used, blob) {
  if (!storeOn()) return;
  // ask the browser not to clear what is kept when space runs low (it may decline; harmless)
  if (!CONTENT.persistAsked && navigator.storage.persist) { CONTENT.persistAsked = true; navigator.storage.persist().catch(() => false); }
  const now = Date.now(); // everything this map uses gets t >= now and survives the trim below
  if (blob) await cacheMap(name, blob);
  const mc = MAPS.index.cache[mapKey(name)];
  if (mc) mc.t = now;
  const dir = await contentDir();
  // with the map: the footstep scripts and sounds, so footsteps work without the folder too
  let stepFiles = [];
  if (!GAME.stored) { const fs = await contentFs(); if (fs) stepFiles = (await loadStepTable(fsText(fs))).files.filter((p) => fs.get(p)); }
  else stepFiles = Object.keys(CONTENT.index).filter((p) => /^(scripts|sound)\//.test(p)); // keep what was copied before
  const want = [...new Set(used.concat(stepFiles))];
  let added = 0;
  for (const p of want) {
    const have = CONTENT.index[p];
    if (have) { have.t = now; continue; }
    if (GAME.stored) continue; // without the folder there is nothing new to copy
    const cfs = await contentFs();
    const e = cfs && cfs.get(p);
    if (!e) continue;
    const f = 'c' + (CONTENT.next++).toString(36);
    const w = await (await dir.getFileHandle(f, { create: true })).createWritable();
    try { await w.write(await e.read()); await w.close(); }
    catch (err) { await w.abort().catch(() => {}); await dir.removeEntry(f).catch(() => {}); throw err; }
    CONTENT.index[p] = { f, s: e.size, t: now };
    if (++added % 200 === 0) await saveContentIndex(); // a closed tab loses at most a few files' bookkeeping
  }
  await trimStore(now);
  await saveContentIndex();
  updateStoreUi();
}
// over STORE_MAX: drop maps and content files used longest ago (never what the current map just used)
async function trimStore(keepSince) {
  const items = [
    ...Object.entries(CONTENT.index).map(([k, c]) => ({ k, c, map: false })),
    ...Object.entries(MAPS.index.cache).map(([k, c]) => ({ k, c, map: true })),
  ].sort((a, b) => a.c.t - b.c.t);
  let total = items.reduce((a, it) => a + it.c.s, 0);
  if (total <= STORE_MAX) return;
  const cdir = await contentDir(), mdir = await mapsDir();
  for (const it of items) {
    if (total <= STORE_MAX) break;
    if (it.c.t >= keepSince) continue;
    if (it.map) { await mdir.removeEntry('m_' + it.k).catch(() => {}); delete MAPS.index.cache[it.k]; }
    else { await cdir.removeEntry(it.c.f).catch(() => {}); delete CONTENT.index[it.k]; }
    total -= it.c.s;
  }
  await saveMapsIndex(); renderMapList();
}
// everything kept goes, whatever state it is in (folders removed whole, not file by file)
async function clearStore() {
  await CONTENT.queue;
  const root = await navigator.storage.getDirectory();
  for (const d of ['content', 'maps-cache', 'tf2-content']) await root.removeEntry(d, { recursive: true }).catch(() => {});
  CONTENT.index = {}; CONTENT.next = 0;
  MAPS.index.cache = {};
  await saveMapsIndex(); // the names list and recent maps are tiny and stay
  if (GAME.stored) { GAME.files = []; GAME.extra = []; GAME.stored = false; $('gameBtn').textContent = L('폴더 고르기', 'Pick folder'); gameLine(''); }
  renderMapList(); updateStoreUi();
}
async function updateStoreUi() {
  if (IN_ANDROID_APP) {
    $('keepOn').checked = hostedKeep();
    const u = HOSTED.store ? await HOSTED.store.usage().catch(() => null) : null;
    const st = OFFICIAL.sc ? OFFICIAL.sc.usage() : { bytes: 0 };
    let t = L(`받아서 저장한 맵 ${u ? u.maps.length : 0}개`, `${u ? u.maps.length : 0} downloaded maps kept`) + ` · ${gb(u ? u.bytes : 0)} / ${gb(HOSTED.mod ? HOSTED.mod.HOSTED_KEEP_MAX : 3 * 1024 ** 3)}`;
    if (st.bytes) t += L(` · 예전 Steam 공식 맵 ${gb(st.bytes)}`, ` · older Steam official maps ${gb(st.bytes)}`);
    $('storeUse').textContent = t;
    return;
  }
  $('storeOn').checked = storeOn() || hostedKeep();
  let t = L('사용 중: ', 'In use: ') + `${gb(storedBytes())} / ${gb(STORE_MAX)}`;
  const u = HOSTED.store ? await HOSTED.store.usage().catch(() => null) : null;
  if (u && u.bytes) t += L(` · 받은 맵 ${u.maps.length}개 `, ` · ${u.maps.length} downloaded maps `) + `${gb(u.bytes)} / ${gb(HOSTED.mod.HOSTED_KEEP_MAX)}`;
  $('storeUse').textContent = t;
}
// official maps downloaded from the bucket are kept (hosted.js hostedStore, IndexedDB), on unless turned off: in the
// app (setting 받은 공식 맵을 앱에 저장) and in browsers (the same switch as the linked content, 이 브라우저에 저장)
const hostedKeep = () => !!HOSTED.store && storePref() !== 'off';
$('keepOn').onchange = (e) => { try { localStorage.setItem(STORE_KEY, e.target.checked ? 'on' : 'off'); } catch {} updateStoreUi(); };
$('storeOn').onchange = (e) => {
  setStorePref(e.target.checked);
  if (e.target.checked && CONTENT.last) keepMapContent(CONTENT.last.name, CONTENT.last.used, CONTENT.last.blob);
};
$('storeClear').onclick = async () => {
  $('storeClear').disabled = true;
  try {
    if (IN_ANDROID_APP) {
      if (OFFICIAL.sc) await OFFICIAL.sc.clear();
      if (HOSTED.store) { await HOSTED.store.clear(); HOSTED.kept = new Set(); }
      await updateStoreUi(); if (OFFICIAL.sc) renderOfficial(); renderHosted();
    }
    else {
      if (OPFS_OK) await clearStore();
      if (HOSTED.store) { await HOSTED.store.clear(); HOSTED.kept = new Set(); renderHosted(); }
      await updateStoreUi();
    }
    $('storeUse').textContent += L(' · 지웠습니다', ' · cleared');
  }
  finally { $('storeClear').disabled = false; }
};
// next visit without the folder: the kept content files stand in for it, as loose files
async function loadStoredGame() {
  if (!OPFS_OK) return;
  const root = await navigator.storage.getDirectory();
  // v1.6.5 and before copied whole VPKs (15 GB) into tf2-content/: gone for good, even a copy cut off halfway
  let old = null;
  try { old = await root.getDirectoryHandle('tf2-content'); } catch {}
  if (old) {
    await root.removeEntry('tf2-content', { recursive: true }).catch(() => {});
    if (!gameList().length) { $('gameStatus').className = ''; $('gameStatus').textContent = L('예전 방식으로 브라우저에 복사해 둔 TF2 VPK를 지웠습니다. 이제는 연 맵과 그 맵에 쓰인 파일만 저장합니다(최대 4GB, 설정 → 저장).', 'Removed the TF2 VPKs an older version copied into the browser. Now only opened maps and the files they use are kept (up to 4GB, Settings → Storage).'); }
  }
  try {
    const dir = await contentDir();
    const ix = JSON.parse(await (await (await dir.getFileHandle('index.json')).getFile()).text());
    CONTENT.index = ix.files || {}; CONTENT.next = ix.next || 0;
  } catch { /* nothing kept yet */ }
  updateStoreUi();
  const paths = Object.keys(CONTENT.index);
  if (!paths.length || gameList().length) return; // a folder linked meanwhile wins
  const dir = await contentDir();
  const entries = (await Promise.all(paths.map(async (p) => {
    try { return { name: p.split('/').pop(), file: await (await dir.getFileHandle(CONTENT.index[p].f)).getFile(), path: p, prio: 'tf' }; }
    catch { delete CONTENT.index[p]; return null; }
  }))).filter(Boolean);
  if (gameList().length) return;
  setGame(entries, L('저장된 콘텐츠', 'Saved content'));
  GAME.stored = true;
  $('gameStatus').textContent = L(`저장된 콘텐츠 ${entries.length}개 (${gb(storedBytes())}) 사용 중 · 처음 여는 맵은 게임 폴더를 연결해야 텍스처가 나옵니다`, `Using ${entries.length} saved files (${gb(storedBytes())}) · maps opened for the first time need the game folder for textures`);
  gameLine(L(`저장된 콘텐츠 ${gb(storedBytes())} 사용 중`, `Using saved content (${gb(storedBytes())})`), '');
}
// Browsers cannot open a picker at an arbitrary path (and Chrome's folder-access API refuses
// Program Files, where Steam installs by default), so we use the plain folder picker and put the
// usual install path on the clipboard for the dialog's address bar.
const OS = /Windows/i.test(navigator.userAgent) ? 'win' : /Mac OS X/i.test(navigator.userAgent) && !IS_IOS ? 'mac' : /Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent) ? 'linux' : 'other';
const TF2_PATH = { win: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Team Fortress 2',
  mac: '~/Library/Application Support/Steam/steamapps/common/Team Fortress 2',
  linux: '~/.local/share/Steam/steamapps/common/Team Fortress 2' }[OS];
const PASTE_HINT = EN ? { win: 'click the address bar at the top of the window, Ctrl+V → Enter', mac: 'press Cmd+Shift+G, Cmd+V → Enter', linux: 'press Ctrl+L, Ctrl+V → Enter' }[OS]
  : { win: '창 위쪽 주소창을 클릭하고 Ctrl+V → Enter', mac: 'Cmd+Shift+G를 누르고 Cmd+V → Enter', linux: 'Ctrl+L을 누르고 Ctrl+V → Enter' }[OS];
if (TF2_PATH) {
  $('gamePath').textContent = TF2_PATH;
  $('gamePathRow').style.display = '';
}
const copyPath = () => navigator.clipboard && navigator.clipboard.writeText(TF2_PATH).then(() => true, () => false);
$('copyPath').onclick = async () => { if (await copyPath()) toastStart(L('경로를 복사했습니다', 'Path copied')); };
function toastStart(t) { $('gameStatus').className = ''; $('gameStatus').textContent = t; }
$('gameBtn').onclick = () => {
  const folderPicker = !IS_IOS && !IN_ANDROID_APP && 'webkitdirectory' in $('vpkDir');
  // start the copy and open the picker in the same click (the picker needs the click's user activation)
  if (folderPicker && TF2_PATH) {
    const note = L(' 브라우저가 "업로드" 확인을 물어도 파일은 이 기기 밖으로 나가지 않습니다.', ' If the browser asks to confirm an "upload", the files still never leave this device.');
    const copying = copyPath();
    (copying || Promise.resolve(false)).then((ok) => toastStart((ok ? L(`설치 경로를 복사했습니다. ${PASTE_HINT}.`, `Install path copied: ${PASTE_HINT}.`) : L('위 경로를 열어 주세요.', 'Open the path above.')) + note));
  }
  (folderPicker ? $('vpkDir') : $('vpkFiles')).click();
};
// phones and tablets have no TF2 install: the user picks the VPK files themselves (iOS);
// the Android app does not ask for game files at all
if (IS_IOS) $('gameBtn').textContent = L('게임 VPK 파일 연결', 'Link game VPK files');
$('vpkDir').onchange = () => {
  const files = [...$('vpkDir').files];
  const top = files.length ? files[0].webkitRelativePath.split('/')[0] : '';
  GAME.extra = [];
  setGame(gameEntries(files), top);
  setFolderMaps(files);
  $('vpkDir').value = '';
  if (gameList().length) closePops();
};
$('vpkFiles').onchange = () => { GAME.extra = []; setGame(gameEntries([...$('vpkFiles').files]), ''); $('vpkFiles').value = ''; };
// extra loose content (a server's content pack, a custom folder elsewhere): searched first, like tf/custom
const ADD_DIR_OK = !IS_IOS && !IN_ANDROID_APP && 'webkitdirectory' in $('addDir');
$('addDirBtn').onclick = () => $('addDir').click();
$('addDir').onchange = () => {
  const files = [...$('addDir').files];
  const entries = gameEntries(files, 'custom');
  const top = files.length ? files[0].webkitRelativePath.split('/')[0] : '';
  if (!entries.length) $('addDirStatus').textContent = `${top}: ` + L('models나 materials 폴더 안의 파일을 찾지 못했습니다.', 'found no files in a models or materials folder.');
  else { GAME.stored = false; setGame(entries, `+ ${top}`, true); $('addDirStatus').textContent = `${top}: ` + L(`파일 ${entries.length}개를 더 연결했습니다.`, `linked ${entries.length} more files.`); }
  $('addDir').value = '';
};

// all of S.toReady in a worker (four seconds' worth in CS:GO's Inferno); without one the page does it a little each frame, as before
function readyBeside(map) {
  const list = S.toReady; if (!list.length || typeof Worker === 'undefined') return;
  if (S.readier) S.readier.terminate(); let w; try { w = S.readier = new Worker('./worker.js', { type: 'module' }); } catch { return; }
  const end = () => { w.terminate(); if (S.readier === w) S.readier = null; };
  S.toReady = [];
  w.onmessage = (e) => {
    if (S.map !== map || !e.data.sides) { end(); return; }
    e.data.sides.forEach((q, k) => { const b = list[e.data.from + k]; if (!b._tp) b._tp = Array.from({ length: q.length / 4 }, (_, i) => [q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3]]); });
  };
  w.onerror = (e) => { console.warn('ready brushes', e.message); end(); if (S.map === map) S.toReady = list.filter((b) => !b._tp); };
  w.postMessage({ ready: list.map((b) => ({ planes: b.planes, min: b.min, max: b.max })) });
}
function enterMap(map, name) {
  if (S.group) {
    S.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        for (const u of Object.values(o.material.uniforms || {})) if (u.value && u.value.isTexture && u !== waterShared.sceneTex && u !== waterShared.sceneDepth) u.value.dispose();
        o.material.dispose();
      }
    });
    scene.remove(S.group);
  }
  ensureRenderer();
  S.map = map;
  S.mapName = name;
  FILE_MAP.now = FILE_MAP.next && FILE_MAP.next.name === name ? FILE_MAP.next : null; FILE_MAP.next = null;
  applyAir();
  S.autoHop = hopAuto(); S.checkpoints = [];
  applyRules();
  KNIFE.state = null; ARMS.state = null; ARMS.key = 0; clearStands(); clearFlyers(); loadKnife(); loadMarks(); loadPhysics(map); S.marks = []; S.markBatches = null; S.boxed = 0;
  setTimeout(prepareSteps, 0); // the floor materials of this map: decode their footsteps ahead
  S.world = new CollisionWorld(map.brushes, map.terrain);
  S.waterWorld = map.water && map.water.length ? new CollisionWorld(map.water) : null;
  // hulls with many sides take a while to get ready: the slowest first, while the class is being picked, the rest between frames
  S.toReady = map.brushes.concat(...map.bodies.map((b) => b.brushes)).filter((b) => b.planes.length > 12).sort((a, b) => a.planes.length - b.planes.length);
  readyBeside(map);
  S.group = new THREE.Group();
  WATER.meshes = [];
  const T = map.kind === 'bsp' ? bspTextures(map) : null;
  // the last map's: the sky, a detail or the hands may be the only ones to use some, and not every use is found above
  for (const t of (S.mapTex || []).concat(S.cubeTex || [])) t.dispose();
  S.mapTex = T ? [T.lm, ...T.texs, ...T.water.filter((w) => w.tex).map((w) => w.tex)] : [];
  S.cubeTex = T ? T.cubes : [];
  const vmfMeshes = (r) => [makeMesh(r.opaque, false), makeMesh(r.translucent, true)].filter(Boolean);
  for (const m of map.kind === 'bsp' ? makeBspMeshes(map.groups, T, false, T && map) : vmfMeshes(map)) S.group.add(m);
  // brush entities that move or toggle
  S.bodyObjs = map.bodies.map((b) => {
    if (b.kind === 'trigger') return null;
    const g = new THREE.Group();
    g.matrixAutoUpdate = false;
    for (const m of map.kind === 'bsp' ? makeBspMeshes(b.groups, T, Number(map.entities[b.ent].kv.rendermode) > 0) : (b.render ? vmfMeshes(b.render) : [])) g.add(m);
    S.group.add(g);
    return g;
  });
  // sky (game folder or the map's own files), otherwise the plain colour
  setupExposure(map);
  S.sky = map.sky && T ? makeSky(map, T) : null;
  if (S.sky) S.group.add(S.sky);
  // sky faces are not drawn: as in the game, the sky is only the background. What lies past them stays hidden by
  // area and PVS culling, as in the engine (a mask here hid real parts of the map behind thin sky brushes)
  S.collObjs = null; S.trigObjs = null; S.collView = false;
  // props
  const geoCache = new Map(), batched = new Set();
  map.props.forEach((p, i) => { if (canBatch(map, p)) batched.add(i); });
  asked.clear(); askShaders([...S.group.children]);
  const batchMeshes = buildStaticBatches(map, T, batched);
  for (const m of batchMeshes) S.group.add(m);
  S.batchCount = batchMeshes.length;
  // batched props keep a stand-in so prop indices still line up with the entity system's list
  S.propObjs = map.props.map((p, i) => {
    if (batched.has(i)) return new THREE.Object3D();
    const o = makeProp(map, p, T, geoCache); o.visible = !p.hidden; o.userData.area = p.area || 0; S.group.add(o); return o;
  });
  S.camArea = -1; S.areaObjs = null; S.areaReach = null;
  for (const m of ropeMeshes(map)) S.group.add(m);
  setupSky3d(map);
  S.pvsMeshes = []; S.pvsNear = null; S.pvsCluster = -2; S.pvsRow = null; S.pvsObjs = null;
  S.group.traverse((o) => { if (o.userData.pvs && !o.userData.sky3d) S.pvsMeshes.push(o); }); // the sky room is drawn whole
  if (S.fast) { scene.remove(...S.fast.gates); S.fast.dispose(); S.fast = null; }
  if (map.vis && CULL && !NO_PVS && MULTI()) {
    S.pvsMeshes.forEach(multiMesh); // before warmUp: it is another shader to three
    if (!NO_FAST) { S.fast = new FastDraw(renderer, new Set([...Object.values(uniforms), ...Object.values(sunUniforms), WATER.time]), cullLayer, SKY_LAYER); scene.add(...S.fast.gates); for (const m of S.pvsMeshes) if (m.parent === S.group && !WATER.meshes.includes(m)) S.fast.add(m); for (const m of S.group.children) if (m.isMesh && m.userData.sky3d && !m.userData.lights && !WATER.meshes.includes(m)) { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); S.fast.add(m); } }
  }
  // it walks by the rules of the game it is played as
  const classes = classList();
  S.P = { ...newPlayer(), cls: classes.includes(S.P.cls) ? S.P.cls : classes[playing().firstClass] }; S.acc = 0;
  map.officialTf = !HOSTED.opening && !!HOSTED.games.some((g) => g.id === 'tf' && g.ix.maps[mapBase(name)]); // TF2 measures the fog of its own maps all round the eye
  S.ents = new EntitySystem(map, {
    // the speed is kept, as in the game (triggers.cpp). yaw null: the view stays too
    teleport: (o, yaw, pitch) => { S.pos.set(o[0], o[1], o[2]); S.prevPos.copy(S.pos); S.P.onGround = false; S.eyeZ = null; if (yaw !== null) { S.yaw = yaw; S.pitch = pitch; S.gyroOffset = null; } },
    // a trigger_push that kicks once; the others push in step()
    push: (dir, speed) => {
      if (S.mode !== 'walk') return;
      S.vel.x += dir[0] * speed; S.vel.y += dir[1] * speed; S.vel.z += dir[2] * speed;
      if (dir[2] > 0) S.P.onGround = false;
    },
    gravity: (g) => { S.P.gravity = g; },
    sound: (name) => breakSound(name),
    item: (what, p) => itemSound(what, p), wants: (p) => wantsItem(p),
    regen: () => { const own = ownAmmo(); if (own) { own.fill(); armSound('regenerate.touch'); } },
    panes: (i, g) => { for (const m of (S.marks || []).filter((x) => x.userData.mark.body === i)) dropMark(m); cutPanes(S.bodyObjs[i], g); },
    kill: () => { goSpawn(S.spawnIdx); toast(L('죽었어요! 스폰으로 돌아갑니다', 'You died! Back to spawn')); },
    message: (t) => toast(t, 4000),
    bodyChanged: (i, es) => {
      const o = S.bodyObjs[i]; if (!o) return;
      const b = es.bodies[i];
      const fade = fadeOf(es.ents[b.ent].kv);
      o.visible = b.visible && fade > 0;
      for (const m of o.children) if (m.userData.alpha !== undefined) m.material.uniforms.alpha.value = m.userData.alpha * fade;
      o.matrix.copy(moverMatrix(b));
      o.matrixWorldNeedsUpdate = true;
    },
    propChanged: (i, es) => {
      const o = S.propObjs[i], p = es.props[i];
      o.visible = p.visible;
      if (p.frame) { o.matrix.copy(moverMatrix(p.frame).multiply(o.userData.base)); o.matrixWorldNeedsUpdate = true; }
    },
  });
  S.ents.bodies.forEach((_, i) => S.ents.hooks.bodyChanged(i, S.ents));
  S.ents.start();
  resetAmbient();
  findPortalWindows();
  setupLights(map, T);
  for (const sp of map.spawns) {
    const mk = spawnMarker(sp.team);
    mk.position.set(...sp.origin);
    mk.userData.spawn = true;
    S.group.add(mk);
  }
  scene.add(S.group); S.group.updateMatrixWorld(true);
  S.group.traverse((o) => { if (o.matrixAutoUpdate) { o.updateMatrix(); o.matrixAutoUpdate = false; o.matrixWorldNeedsUpdate = true; } }); // what moves has its matrix set, and says so
  S.toWarm = S.group.children.filter((o) => !o.userData.spawn && (o.isMesh || o.children.length)).reverse();
  askShaders(S.toWarm); setupSun(map);
  { const first = firstOfKinds(S.toWarm), was = S.toWarm, on = new Set(first); S.toWarm = was.filter((o) => !on.has(o)).concat(first); warmUp(0, first.length); }
  if (map.sun) {
    const p = map.sun.pitch * DEG, y = map.sun.yaw * DEG;
    // light_environment pitch is negative when the sun points downwards
    uniforms.sunDir.value.set(Math.cos(y) * Math.cos(p), Math.sin(y) * Math.cos(p), Math.sin(p)).normalize();
    const c = map.sun.color, a = map.sun.ambient;
    uniforms.sunColor.value.set(c[0] / 255, c[1] / 255, c[2] / 255);
    uniforms.ambient.value.set(0.55 + 0.25 * a[0] / 255, 0.55 + 0.25 * a[1] / 255, 0.55 + 0.25 * a[2] / 255);
  }
  const b = map.bounds;
  const size = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], 2000);
  S.texCap = Q().tex; // texture cap this map was loaded with
  applyQuality();
  S.spawnIdx = 0;
  S.spawnGroups = spawnGroups(map);
  if (map.spawns.length) goSpawn(0);
  else {
    S.mode = 'fly';
    S.pos.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2] + 200);
    S.pitch = 45;
  }
  updateModeUi();
  leaveTitle(name);
  $('hud').style.display = 'block';
  status('');
  openPicker(true);
  const st = map.stats;
  const movers = map.bodies.filter((b) => b.kind === 'mover').length;
  const vpkInfo = st.vpk ? L(` · 게임 텍스처 ${st.extTextures}`, ` · game textures ${st.extTextures}`) : '';
  const propInfo = map.props.length ? L(` · 프롭 ${map.props.length}`, ` · props ${map.props.length}`) + (st.missingModels ? L(` (모델 없음 ${st.missingModels})`, ` (${st.missingModels} missing models)`) : map.kind === 'vmf' ? L(' (모델 없음)', ' (no models)') : '') : '';
  toast(map.kind === 'bsp'
    ? L(`${name} · 면 ${st.faces} · 텍스처 ${st.textures}${vpkInfo} · 움직이는 엔티티 ${movers}${propInfo}`, `${name} · faces ${st.faces} · textures ${st.textures}${vpkInfo} · moving entities ${movers}${propInfo}`)
    : L(`${name} · 브러시 ${st.solids} · 면 ${st.faces} · 움직이는 엔티티 ${movers}${propInfo}`, `${name} · brushes ${st.solids} · faces ${st.faces} · moving entities ${movers}${propInfo}`), 4000);
  $('missNote').classList.remove('on'); clearTimeout(enterMap.noteT); S.note = missingFeatures(map);
  showKeys(false); KEYS.due = FINE_POINTER && SET.keys !== false; // once the team and class are picked
  $('hint').style.opacity = 1;
  clearTimeout(enterMap.hintT); enterMap.hintT = setTimeout(() => { $('hint').style.opacity = 0; }, 4000);
}

// spawn groups: a team's spawn points that stand together (one spawn room) count as one place to pick.
// Same team, same BSP area (doors with areaportals split areas) and chained within 1024 units of each other.
function spawnGroups(map) {
  const sp = map.spawns, parent = sp.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const area = sp.map((p) => (map.areas ? pointArea(map.areas, [p.origin[0], p.origin[1], p.origin[2] + 16]) : 0));
  for (let i = 0; i < sp.length; i++) for (let j = i + 1; j < sp.length; j++) {
    if (sp[i].team !== sp[j].team || area[i] !== area[j]) continue;
    const a = sp[i].origin, b = sp[j].origin;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1024 && Math.abs(a[2] - b[2]) < 256) parent[find(i)] = find(j);
  }
  const byRoot = new Map();
  sp.forEach((_, i) => { const r = find(i); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(i); });
  const groups = [...byRoot.values()].sort((x, y) => x[0] - y[0]).map((idx) => ({ team: sp[idx[0]].team, idx }));
  const nth = {};
  for (const g of groups) { nth[g.team] = (nth[g.team] || 0) + 1; g.label = `${g.team || L('공용', 'Neutral')} ${L('스폰', 'spawn')} ${nth[g.team]}`; g.shown = `${g.team ? teamLabel(g.team) : L('공용', 'Neutral')} ${L('스폰', 'spawn')} ${nth[g.team]}`; }
  return groups;
}
const spawnGroupOf = (i) => (S.spawnGroups || []).find((g) => g.idx.includes(i));
function goSpawn(i) {
  const list = S.map.spawns;
  if (!list.length) return;
  S.spawnIdx = (i + list.length) % list.length;
  const sp = list[S.spawnIdx];
  S.pos.set(sp.origin[0], sp.origin[1], sp.origin[2] + 1); S.eyeZ = null;
  S.vel.set(0, 0, 0);
  S.yaw = sp.yaw; S.pitch = 0; S.P = { ...newPlayer(), cls: S.P.cls, placed: true }; S.P.eye = S.P.cls.eye; if (ARMS.own) ARMS.own.fill(); clearFlyers('sticky'); // placed: a spawn in a floor or a wall gets the wide unstick once (movement.js)
  if (S.ents) { S.ents.player.name = ''; S.ents.fog.reset(); } S.prevPos.copy(S.pos); S.acc = 0;
  if (S.gyro) S.gyroOffset = null;
  return sp;
}

// ---------------------------------------------------------------- team and class picker
// Asked every time a map opens; the last choice is highlighted so Enter (or one tap) starts right away.
const PICK_KEY = 'tfviewer.pick';
const savedPick = () => { try { return JSON.parse(localStorage.getItem(PICK_KEY)) || {}; } catch { return {}; } };
const teamOf = (n) => (n === 2 ? 'RED' : n === 3 ? 'BLU' : '');
const classList = () => playing().classes;
// what a team is called on screen
const teamLabel = (t) => playing().teams[t] || t;
// TF2: the map is seen from its welcome camera until a team and class are chosen
function showWelcome() {
  const w = playing().welcome ? S.ents.welcomeView() : null;
  welcomeFov = w ? w.fov : 0; setFov();
  if (!w) return;
  camera.position.set(...w.pos); camera.quaternion.copy(anglesQuat(w.yaw, w.pitch));
}
function openPicker(onOpen) {
  const el = $('picker'), last = savedPick();
  const hasTeams = S.map.spawns.some((sp) => sp.team);
  let team = hasTeams ? (S.team || last.team || 2) : 0;
  const classes = classList();
  let cls = (classes.find((c) => c.id === (onOpen ? last.cls : S.P.cls.id)) || classes[Math.min(1, classes.length - 1)]).id;
  el.querySelector('.teams').style.display = hasTeams ? '' : 'none';
  for (const b of el.querySelectorAll('[data-team]')) b.textContent = teamLabel(teamOf(Number(b.dataset.team)));
  $('pickMap').textContent = (S.mapName || '').replace(/\.(bsp|vmf)$/i, '');
  $('pickFoot').innerHTML = FINE_POINTER ? L('<b>1–9</b> 병과 · <b>Enter</b> 시작 · 맵 안에서는 메뉴 → 병과 변경', '<b>1–9</b> class · <b>Enter</b> start · in the map: menu → Change class')
    : L('병과를 누르면 시작 · 맵 안에서는 ☰ → 병과 변경', 'Tap a class to start · in the map: ☰ → Change class');
  const box = el.querySelector('.classes');
  box.classList.toggle('one', classes.length === 1);
  box.innerHTML = classes.map((c, i) => `<button data-cls="${c.id}"><span class="n">${i + 1}</span>${c.name}<small>${L('속도', 'speed')} ${c.speed}${c.doubleJump ? L(' · 2단', '<br>double jump') : ''}</small></button>`).join('');
  const mark = () => {
    for (const b of el.querySelectorAll('[data-team]')) b.classList.toggle('on', Number(b.dataset.team) === team);
    for (const b of box.querySelectorAll('[data-cls]')) b.classList.toggle('on', b.dataset.cls === cls);
  };
  const done = () => {
    el.style.display = 'none'; S.picking = false; S.pickDone = null;
    if (welcomeFov) { welcomeFov = 0; setFov(); }
    autoFullscreen();
    const c = classes.find((x) => x.id === cls);
    const teamChanged = team !== S.team;
    if (c !== S.P.cls) { ARMS.state = null; ARMS.key = 0; }
    S.P.cls = c; S.team = team; S.ents.playerTeam = team; loadArms();
    localStorage.setItem(PICK_KEY, JSON.stringify({ team: team || last.team, cls }));
    if ((onOpen || teamChanged) && S.map.spawns.length) {
      goSpawn(firstSpawn(team));
    }
    S.P.eye = S.P.ducking ? S.P.eye : c.eye;
    toast(`${teamOf(team) ? teamLabel(teamOf(team)) + ' ' : ''}${c.name} (${L('속도', 'speed')} ${c.speed})`);
  };
  for (const b of el.querySelectorAll('[data-team]')) b.onclick = () => { team = Number(b.dataset.team); mark(); };
  for (const b of box.querySelectorAll('[data-cls]')) b.onclick = () => { cls = b.dataset.cls; mark(); done(); };
  S.pickDone = done;
  if (onOpen) loadArms(goMap() ? armsWho() : cls); // the last class picked is likely picked again: its weapons come meanwhile
  S.pickNum = (n) => { const c = classes[n - 1]; if (c) { cls = c.id; mark(); done(); } };
  mark();
  if (document.pointerLockElement) document.exitPointerLock();
  S.keys.clear(); S.picking = true;
  if (onOpen) showWelcome();
  el.style.display = 'flex';
}

// ---------------------------------------------------------------- HUD buttons
function toast(t, ms = 1600) {
  const el = $('toast');
  el.textContent = t; el.style.opacity = 1;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.style.opacity = 0; }, ms);
}
// for 10 s once the team and class are picked: what this map has that does not work here yet (support.js)
function showMapNote() {
  const list = S.note.join(', '); S.note = null;
  $('missNote').textContent = L(`이 맵에는 아직 지원하지 않는 기능이 있습니다: ${list}`, `This map uses features that do not work here yet: ${list}`);
  $('missNote').classList.add('on');
  clearTimeout(enterMap.noteT); enterMap.noteT = setTimeout(() => $('missNote').classList.remove('on'), 10000);
}
function updateModeUi() {
  $('upBtn').textContent = S.mode === 'walk' ? L('점프', 'Jump') : L('위로', 'Up');
  $('downBtn').textContent = S.mode === 'walk' ? L('앉기', 'Crouch') : L('아래로', 'Down');
  updatePauseUi();
}
const toggleColl = () => { if (S.map) { setCollisionView(!S.collView); updatePauseUi(); } };
// markers: the spawn boxes and the boxes standing in for props whose model is missing
function setMarkers(on) {
  SET.markers = on; saveSettings();
  if (S.group) S.group.traverse((o) => { if (o.userData.marker) o.visible = on; });
  updatePauseUi();
  toast(on ? L('마커 표시: 스폰 위치와 모델 없는 프롭', 'Markers on: spawn points and props with missing models') : L('마커 숨김', 'Markers off'));
}
function toggleMode() {
  if (!S.map) return;
  S.mode = S.mode === 'walk' ? 'fly' : 'walk';
  S.vel.set(0, 0, 0); S.eyeZ = null; S.P.ladder = null; S.P.base = [0, 0, 0]; S.P.pushed = false;
  if (S.mode === 'walk' && !free(S.pos.x, S.pos.y, S.pos.z)) { S.mode = 'fly'; updateModeUi(); toast(L('벽 안에서는 노클립을 끌 수 없어요', 'Cannot turn noclip off inside a wall')); return; }
  updateModeUi();
  toast(S.mode === 'walk' ? L('노클립 끔 (충돌·중력·트리거)', 'Noclip off (collision, gravity, triggers)') : L('노클립 켬 (벽 통과, 트리거 무시)', 'Noclip on (through walls, triggers ignored)'));
}
// the spawn a team starts the map at: in use from the start (not StartDisabled) and, on maps of several rounds, the
// first round's (the round a spawn is RED's or BLU's in counts over its own team: pl_goldrush, plr_hightower);
// else the team's first, else the map's first
function firstSpawn(team) {
  const sp = S.map.spawns, t = teamOf(team), mine = (p) => !t || p.team === t;
  const rounds = S.map.entities.filter((e) => e.cls === 'team_control_point_round' && e.kv.startdisabled !== '1')
    .sort((a, b) => (Number(b.kv.cpr_priority) || 0) - (Number(a.kv.cpr_priority) || 0));
  const round = rounds.length ? (rounds[0].kv.targetname || '').toLowerCase() : '';
  const find = (f) => sp.findIndex(f), inRound = (p) => (t ? p.rounds[t] : p.rounds.RED || p.rounds.BLU);
  const i = [find((p) => !p.off && round && inRound(p) === round), find((p) => mine(p) && !p.off && !inRound(p)), find((p) => mine(p) && !p.off), find(mine)].find((k) => k >= 0);
  return i === undefined ? 0 : i;
}
// back to the start of the map: only the player, whatever its doors and moving parts are doing
function restart() {
  if (!S.map) return;
  if (!S.map.spawns.length) { toast(L('이 맵에는 스폰 지점이 없어요', 'This map has no spawn points')); return; }
  goSpawn(firstSpawn(S.team)); S.checkpoints = [];
  toast(L('다시 시작', 'Restarted')); updatePauseUi();
}
// checkpoints (PC): saved standing on the ground, so a hard jump cannot be skipped in mid-air; gone with the map
function saveCheckpoint() {
  if (S.mode !== 'walk' || !S.P.onGround) { toast(L('땅에 서 있을 때만 저장할 수 있어요', 'Checkpoints can only be saved on the ground')); return; }
  S.checkpoints = [{ pos: S.pos.clone(), yaw: S.yaw, pitch: S.pitch, duck: S.P.ducking }]; // the latest alone
  toast(L('체크포인트 저장', 'Checkpoint saved'));
}
function gotoCheckpoint() {
  const c = S.checkpoints[0];
  if (!c) { toast(L('저장한 체크포인트가 없어요 (Z로 저장)', 'No checkpoint saved yet (Z saves one)')); return; }
  S.pos.copy(c.pos); S.prevPos.copy(c.pos); S.vel.set(0, 0, 0); S.eyeZ = null; S.acc = 0;
  S.yaw = c.yaw; S.pitch = c.pitch;
  S.P = { ...newPlayer(), cls: S.P.cls, gravity: S.P.gravity, ducking: c.duck, duckFrac: c.duck ? 1 : 0, oldDuck: c.duck, oldJump: S.P.oldJump };
  toast(L('체크포인트', 'Checkpoint'));
}
// go to a spawn group (picking the other team's spawn switches the team too, so its doors and walls let you out)
function useSpawnGroup(g) {
  goSpawn(g.idx[0]);
  const t = g.team === 'RED' ? 2 : g.team === 'BLU' ? 3 : 0;
  if (t && t !== S.team) { S.team = t; S.ents.playerTeam = t; }
  toast(`${g.shown}${g.idx.length > 1 ? L(` (${g.idx.length}곳)`, ` (${g.idx.length} spots)`) : ''}`);
  updatePauseUi();
}
async function toggleGyro() {
  if (!S.gyro && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
    try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return; } catch { return; }
  }
  S.gyro = !S.gyro;
  S.gyroOffset = null;
  if (!S.gyro) { S.pitch = 0; }
  updateModeUi();
  toast(S.gyro ? L('자이로 켜짐: 폰을 돌려서 둘러보세요', 'Gyro on: turn your phone to look around') : L('자이로 꺼짐', 'Gyro off'));
}
function holdButton(el, key) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); S[key] = true; el.setPointerCapture(e.pointerId); el.classList.add('down'); });
  const off = () => { S[key] = false; el.classList.remove('down'); };
  el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off);
}
holdButton($('upBtn'), 'up');
holdButton($('downBtn'), 'down');
// attack: the left mouse button's swing. tap: a touch shorter than a frame still counts
$('hitBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); KNIFE.btn |= 1; KNIFE.tap = true; $('hitBtn').setPointerCapture(e.pointerId); $('hitBtn').classList.add('down'); });
for (const t of ['pointerup', 'pointercancel']) $('hitBtn').addEventListener(t, () => { KNIFE.btn &= ~1; $('hitBtn').classList.remove('down'); });
// after the hands of a frame are drawn: the button shows while there is something to swing
function attackUi() {
  KNIFE.tap = false;
  if (FINE_POINTER) return;
  const on = S.mode === 'walk' && !S.picking && (knifeOn() ? !!KNIFE.data : armsOn() && !!ARMS.set);
  if (on === KNIFE.button) return;
  KNIFE.button = on; $('hitBtn').style.display = on ? 'block' : '';
  if (!on) { KNIFE.btn = 0; $('hitBtn').classList.remove('down'); }
}
$('useBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); useAction(); });

// ---------------------------------------------------------------- touch: joystick + look
{
  const area = $('stick'), ring = area.querySelector('.ring'), knob = ring.querySelector('.knob');
  let id = null, ox = 0, oy = 0;
  const R = 55;
  area.addEventListener('pointerdown', (e) => {
    if (id !== null) return;
    id = e.pointerId; area.setPointerCapture(id);
    ox = e.clientX; oy = e.clientY;
    ring.style.display = 'block'; ring.style.left = ox + 'px'; ring.style.top = (oy - area.getBoundingClientRect().top) + 'px';
    knob.style.transform = '';
  });
  area.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const l = Math.hypot(dx, dy);
    if (l > R) { dx *= R / l; dy *= R / l; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const m = Math.min(l / R, 1);
    // like keys: past the dead zone it ramps up fast, half way out is already full speed
    const dead = 0.12, full = 0.5;
    const k = m < dead ? 0 : Math.min(1, (m - dead) / (full - dead)) / (m || 1);
    S.move.x = dx / R * k; S.move.y = -dy / R * k;
  });
  const end = (e) => { if (e.pointerId !== id) return; id = null; ring.style.display = 'none'; S.move.x = S.move.y = 0; };
  area.addEventListener('pointerup', end); area.addEventListener('pointercancel', end);
}
{
  const area = $('look');
  const pts = new Map();
  area.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); area.setPointerCapture(e.pointerId); });
  area.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1];
    p[0] = e.clientX; p[1] = e.clientY;
    const sens = 0.22 * SET.touch * zoomSens();
    S.yaw -= dx * sens;
    if (!S.gyro) S.pitch = Math.max(-89, Math.min(89, S.pitch + dy * sens));
  });
  const end = (e) => pts.delete(e.pointerId);
  area.addEventListener('pointerup', end); area.addEventListener('pointercancel', end);
}
// desktop: click locks the mouse (FPS-style looking, Esc releases); right-drag still works unlocked
const FINE_POINTER = matchMedia('(pointer: fine)').matches && !IN_ANDROID_APP;
// phones and tablets in a browser: official maps come from our bucket (공식 맵), so linking a TF2 install there (VPK
// files copied onto a phone) is gone from the title; the map list only shows when maps were kept from before
const MOBILE_WEB = !IN_ANDROID_APP && !FINE_POINTER;
const lockTarget = document.body;
const locked = () => document.pointerLockElement === lockTarget;
document.addEventListener('pointerdown', (e) => {
  if (!FINE_POINTER || e.pointerType !== 'mouse' || e.button !== 0 || locked() || !S.map) return;
  if (!e.target.closest || !e.target.closest('#look, #stick')) return;
  e.stopPropagation(); e.preventDefault();
  lockMouse();
}, true);
// raw mouse counts (no OS acceleration) where the browser allows it, like Source's raw input
let rawMouse = null;
function lockMouse() {
  let req;
  try { req = lockTarget.requestPointerLock({ unadjustedMovement: true }); } catch { req = null; }
  // only Chromium honours unadjustedMovement; other browsers ignore the option and still resolve
  if (req && req.then) req.then(() => { rawMouse = 'userAgentData' in navigator; }, () => { rawMouse = false; try { const r = lockTarget.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {} });
  else rawMouse = false; // unadjustedMovement is not everywhere
}
// pointerrawupdate delivers mouse motion as soon as it arrives instead of once per frame (Chromium)
document.addEventListener('onpointerrawupdate' in window ? 'pointerrawupdate' : 'mousemove', (e) => {
  if (!locked()) return;
  const sens = 0.022 * SET.sens * zoomSens(); // Source: m_yaw = m_pitch = 0.022 degrees per count x sensitivity
  S.yaw -= e.movementX * sens;
  if (!S.gyro) S.pitch = Math.max(-89, Math.min(89, S.pitch + e.movementY * sens));
});
document.addEventListener('pointerlockchange', () => {
  if (locked()) { $('hint').style.opacity = 0; return; }
  KNIFE.btn = 0;
  // the browser takes the first Esc to release the mouse: treat that as "open the menu", like TF2's Esc
  // (not right after resuming: a lock the browser drops at once must not reopen the menu)
  if (inMap() && !S.picking && !buying() && !S.settingsOpen && !S.paused && !S.scorePinned && document.hasFocus() &&
    !(performance.now() - (S.resumedAt || -1e9) < 800)) openPause();
});
addEventListener('keyup', (e) => {
  if (e.code !== 'Escape' || !S.relockOnEscUp) return;
  S.relockOnEscUp = false;
  if (inMap() && !S.paused && !S.picking && !S.settingsOpen) lockMouse();
});
if (FINE_POINTER) { $('hint').innerHTML = L('클릭: 마우스로 둘러보기 · <b>Esc</b>: 메뉴', 'Click: look around with the mouse · <b>Esc</b>: menu'); document.body.classList.add('fine'); }
// desktop: keyboard
const inMap = () => S.map && $('hud').style.display !== 'none';
addEventListener('keydown', (e) => {
  if (S.picking) {
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { e.preventDefault(); if (S.pickDone) S.pickDone(); }
    else if (/^(Digit|Numpad)[1-9]$/.test(e.code) && S.pickNum) S.pickNum(Number(e.code.slice(-1)));
    else if (e.code === 'Escape' && S.pickDone) S.pickDone();
    return;
  }
  if (S.settingsOpen) {
    if (e.code === 'Escape') { e.preventDefault(); if (mixTipOn()) mixTip(false); else if ($('mixPop').classList.contains('on')) mixOpen(false); else closeSettings(false, true); }
    return;
  }
  if (S.paused) { pauseKey(e); return; }
  if (buying()) { if (/^(Digit|Numpad)\d$/.test(e.code)) buyKey(Number(e.code.slice(-1))); else if (e.code === 'Escape' || e.code === 'KeyB') closeBuy(); if (e.code !== 'F12' && e.code !== 'F5') e.preventDefault(); return; }
  if (e.code === 'Escape' && S.scorePinned) { showScore(false, false, true); return; }
  if (e.code === 'Escape' && inMap()) { openPause(); return; }
  if (e.code === 'Comma' && inMap()) { openPicker(false); return; }
  if (e.code === 'KeyP' && inMap() && !e.repeat) { setSpeedo(!SET.speedo); return; }
  S.keys.add(e.code); if (!e.repeat) S.tapped.add(e.code);
  if (inMap() && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) {
    if (e.ctrlKey && !e.metaKey) e.preventDefault(); // Ctrl is crouch here: Ctrl+S, Ctrl+D, Ctrl+F... do nothing
    // Tab must not move focus between HUD buttons, Space/Enter must not press a focused one
    if (e.code === 'Tab' || e.code === 'Space' || e.code === 'Enter') e.preventDefault();
    if (e.code === 'Tab') showScore(true);
  }
  if (!inMap()) return;
  if (e.code === 'BracketLeft') changeFlySpeed(-1); if (e.code === 'BracketRight') changeFlySpeed(1);
  if (e.code === 'KeyF') toggleMode(); if (e.code === 'KeyY' && !e.repeat && !e.ctrlKey && !e.metaKey) restart(); if (e.code === 'KeyE') useAction();
  if (e.code === 'KeyV' && !e.repeat) toggleColl();
  if (e.code === 'Digit3' && !e.repeat) drawKnifeAgain();
  if (e.code === 'KeyB' && !e.repeat && !e.metaKey) openBuy(); // with Ctrl too, here and below: it is crouch
  if (e.code === 'KeyG' && !e.repeat && !e.metaKey && csHands() && armsReady()) throwGun(ARMS.state.drop(ARMS.t));
  if (e.code === 'KeyQ' && !e.repeat && csHands() && armsReady()) ARMS.state.draw(ARMS.state.last, ARMS.t); // the one before
  if (/^Digit[1-5]$/.test(e.code) && !e.repeat) pickWeapon(Number(e.code.slice(-1)));
  if (e.code === 'KeyH' && !e.repeat && FINE_POINTER) { KEYS.due = false; showKeys(!KEYS.on); }
  if (e.code === 'KeyM' && !e.repeat) setMarkers(!SET.markers);
  if (FINE_POINTER && !e.repeat && !e.metaKey) {
    if (e.code === 'KeyZ') saveCheckpoint();
    if (e.code === 'KeyX') gotoCheckpoint();
    if (e.code === 'KeyT') standKey(true);
  }
});
addEventListener('keyup', (e) => { S.keys.delete(e.code); if (e.code === 'Tab') showScore(false); if (e.code === 'KeyT') standKey(false); });
addEventListener('blur', () => { clearTimeout(STAND.key); STAND.key = 0; STAND.held = false; S.keys.clear(); S.tapped.clear(); KNIFE.btn = KNIFE.hit = 0; showScore(false); });
// a clicked HUD button gives focus back, so keys keep driving the player
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('#hud button'); if (b) b.blur(); });

// ---------------------------------------------------------------- Tab: map info (like the scoreboard)
let scoreTimer = 0;
function showScore(on, pin = false, force = false) {
  const el = $('score');
  if (!pin && S.scorePinned && !force) return; // letting go of Tab does not close the pinned panel
  if (!on || !S.map) { el.style.display = 'none'; clearInterval(scoreTimer); scoreTimer = 0; S.scorePinned = false; return; }
  S.scorePinned = pin;
  el.classList.toggle('pinned', pin);
  el.innerHTML = '<div id="scoreTop"></div>' + missingHtml(pin);
  if (pin) for (const b of el.querySelectorAll("[data-copy]")) b.onclick = (ev) => { ev.preventDefault(); copyMissing(b.dataset.copy); };
  if (pin) for (const b of el.querySelectorAll('[data-close-score]')) b.onclick = () => showScore(false, false, true);
  el.style.display = 'block';
  renderScore();
  clearInterval(scoreTimer);
  scoreTimer = setInterval(renderScore, 200);
}
const MISSING_KINDS = [['models', L('모델', 'Models')], ['materials', L('머티리얼(.vmt)', 'Materials (.vmt)')], ['textures', L('텍스처(.vtf)', 'Textures (.vtf)')]];
function missingHtml(full) {
  const ms = S.map.missing;
  const CLOSE = `<button data-close-score>${L('닫기', 'Close')}</button>`, RELEASE = L('Tab에서 손을 떼면 닫힙니다', 'Closes when you let go of Tab');
  if (!ms) return `<div class="foot">${full ? CLOSE : RELEASE}</div>`;
  const total = MISSING_KINDS.reduce((n, [k]) => n + ms[k].length, 0);
  if (!full) return `<div class="foot">${total ? L(`빠진 콘텐츠 ${total}개 · `, `${total} missing · `) : ''}${RELEASE} · ${L('고정해서 보려면 메뉴 → 맵 정보', 'to keep it open: menu → Map info')}</div>`;
  if (!total) return `<div class="miss"><b>${L('빠진 콘텐츠 없음', 'Nothing missing')}</b></div><div class="foot">${CLOSE}</div>`;
  const vpkNote = S.map.stats.vpk ? '' : L(' (게임 폴더를 연결하지 않아서 게임 기본 콘텐츠도 빠진 것으로 나옵니다)', " (no game folder is linked, so the game's own content shows as missing too)");
  return `<div class="miss"><b>${L(`빠진 콘텐츠 ${total}개`, `${total} missing`)}</b>${vpkNote} <button data-copy="all">${L('전체 복사', 'Copy all')}</button>` +
    MISSING_KINDS.filter(([k]) => ms[k].length).map(([k, label]) =>
      `<details><summary>${label} ${ms[k].length} <button data-copy="${k}">${L('복사', 'Copy')}</button></summary><pre>${ms[k].map(esc).join('\n')}</pre></details>`).join('') +
    `</div><div class="foot">${CLOSE}</div>`;
}
function copyMissing(kind) {
  const ms = S.map.missing;
  const text = kind === 'all' ? MISSING_KINDS.filter(([k]) => ms[k].length).map(([k, label]) => `# ${label}\n${ms[k].join('\n')}`).join('\n\n') : ms[kind].join('\n');
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast(L('목록을 복사했습니다', 'List copied')), () => toast(L('복사하지 못했습니다', 'Could not copy')));
}
function renderScore() {
  const m = S.map, st = m.stats, es = S.ents;
  const ents = es ? es.ents : m.entities;
  const count = (f) => ents.filter(f).length;
  const cls = (c) => count((e) => e.cls === c);
  const teamName = { RED: teamLabel('RED'), BLU: teamLabel('BLU') };
  const spawns = {};
  for (const sp of m.spawns) { const t = sp.team || L('공용', 'Neutral'); spawns[t] = (spawns[t] || 0) + 1; }
  let timer = '';
  if (es) for (const e of es.ents) {
    if (e.cls === 'team_round_timer' && e.st.setupAt !== undefined) {
      const left = Math.max(0, e.st.setupAt - es.time);
      timer = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    }
  }
  const p = S.pos, row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  const rows = [
    row(L('맵', 'Map'), esc(S.mapName || '')),
    row(L('형식', 'Format'), m.kind === 'bsp' ? L('BSP (컴파일된 맵)', 'BSP (compiled map)') : L('VMF (원본 맵)', 'VMF (source map)')),
    timer ? row(L('셋업 남은 시간', 'Setup time left'), `<b>${timer}</b>`) : '',
    row(L('위치', 'Position'), `${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)} · ${S.mode === 'walk' ? L('걷기', 'walking') : L('노클립', 'noclip')}`),
    row(L('스폰 지점', 'Spawn points'), Object.entries(spawns).map(([t, n]) => `${esc(teamName[t] || t)} ${n}`).join(' · ') || L('없음', 'none')),
    row(L('거점 · 깃발 · 수레', 'Points · flags · carts'), `${cls('team_control_point')} · ${cls('item_teamflag')} · ${cls('func_tracktrain')}`),
    row(L('문 · 움직이는 것', 'Doors · moving things'), `${m.bodies.filter((b) => b.kind === 'mover').length}`),
    row(L('엔티티', 'Entities'), `${m.entities.length}`),
    row(L('면 · 텍스처', 'Faces · textures'), `${st.faces} · ${L('맵 내장', 'in map')} ${st.textures || 0}${st.vpk ? ` · ${L('게임', 'game')} ${st.extTextures}` : ''}`),
    row(L('프롭', 'Props'), `${m.props.length}${st.missingModels ? L(` (모델 없음 ${st.missingModels})`, ` (${st.missingModels} missing models)`) : ''}`),
    m.kind === 'bsp' ? row(L('오버레이 · 데칼', 'Overlays · decals'), `${st.overlays || 0} · ${st.decals || 0}`) : '',
    st.nodrawFaces ? row(`<span style="color:#ffd84a">${L('NODRAW 노출 면', 'Exposed NODRAW faces')}</span>`, `<b style="color:#ffd84a">${st.nodrawFaces}</b> ${L('(노란색으로 표시)', '(shown in yellow)')}`) : '',
    m.kind === 'bsp' ? row(L('하늘', 'Sky'), m.sky ? esc(m.sky.name) : L('없음 (게임 폴더 연결 필요)', 'none (needs the game folder)')) : '',
  ];
  const top = $('scoreTop');
  if (top) top.innerHTML = `<table>${rows.join('')}</table>`;
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------------------------------------------------------------- gyro
const gyroQ = new THREE.Quaternion();
let gyroHave = false;
addEventListener('deviceorientation', (e) => {
  if (e.alpha === null) return;
  const euler = new THREE.Euler(e.beta * DEG, e.alpha * DEG, -e.gamma * DEG, 'YXZ');
  const orient = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * DEG;
  gyroQ.setFromEuler(euler);
  gyroQ.multiply(new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)));              // camera looks out of the back of the phone
  gyroQ.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -orient)); // screen rotation
  gyroQ.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)); // Y-up -> Z-up world
  gyroHave = true;
});
function yawOfQuat(q) {
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  return Math.atan2(f.y, f.x) / DEG;
}

// ---------------------------------------------------------------- movement / physics
const hull = () => hullOf(S.P);
const hullCenter = (p = S.pos) => [p.x, p.y, p.z + hull()[2]];
const free = (x, y, z, skip = -1) => {
  const c = [x, y, z + hull()[2]], h = hull();
  return !S.world.boxHits(c, h) && !S.ents.boxHits(c, h, skip);
};
const player = {
  center: () => hullCenter(), half: () => hull(),
  onBody: (i) => S.mode === 'walk' && S.ents.bodyHit(S.ents.bodies[i], [S.pos.x, S.pos.y, S.pos.z + hull()[2] - 2], hull()),
  // move the player with a platform (or out of a door's way); false if blocked
  // for trains (entities.js _trainPush, after Source's pushers): feet position, sweeps that ignore the pushing train
  feet: () => [S.pos.x, S.pos.y, S.pos.z],
  setFeet: (p) => S.pos.set(p[0], p[1], p[2]),
  sweep: (a, b, skip) => moveEnv.trace(a, b, hull(), skip),
  valid: () => free(S.pos.x, S.pos.y, S.pos.z),
  carry: (d, skip) => {
    const nx = S.pos.x + d[0], ny = S.pos.y + d[1], nz = S.pos.z + d[2];
    if (!free(nx, ny, nz, skip)) return false;
    S.pos.set(nx, ny, nz);
    return true;
  },
};
// sweep the player box (feet origins a -> b) through the world and the blocking bodies
const moveEnv = {
  trace(a, b, h, skip = null, noClip = false) {
    const s = [a[0], a[1], a[2] + h[2]], e = [b[0], b[1], b[2] + h[2]];
    const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
    const mn = [0, 1, 2].map((k) => Math.min(s[k], e[k]) - h[k] - 1), mx = [0, 1, 2].map((k) => Math.max(s[k], e[k]) + h[k] + 1);
    S.world.query(mn, mx, (br) => { if (!tr.allSolid && !(noClip && br.k === 'clip')) (br.sheet && h[2] > 0 ? clipBoxToGround : clipBoxToBrush)(br, s, e, h, tr); });
    if (!tr.allSolid) S.ents.traceBodies(s, e, h, tr, skip);
    return tr;
  },
  inWater(p) { return !!S.waterWorld && S.waterWorld.boxHits(p, [0.05, 0.05, 0.05]); },
  baseVel: null,
};
function useAction() {
  const o = camera.position, d = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const e = S.ents.use([o.x, o.y, o.z], [d.x, d.y, d.z]);
  toast(e ? (e.cls.includes('button') ? L('버튼을 눌렀어요', 'Button pressed') : L('문을 작동했어요', 'Door used')) : L('가까이에 누를 수 있는 게 없어요', 'Nothing to use nearby'), 1200);
}

const STEP = 18, EYE_CHASE = 150; // Source smooths the view over steps: it follows at 150 units/s, never more than a step behind

function lookQuat() {
  if (S.gyro && gyroHave) {
    // S.yaw is the yaw the player wants; the phone's own heading is measured from the moment gyro was (re)aligned
    if (S.gyroOffset == null) S.gyroOffset = yawOfQuat(gyroQ);
    const off = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (S.yaw - S.gyroOffset) * DEG);
    return off.multiply(gyroQ.clone());
  }
  return anglesQuat(S.yaw, S.pitch);
}
// a camera turned to Source's angles
// Loose props (propphysics.js). Counter-Strike: Source has players and barrels push each other; nothing in TF2's public code does, so
// there one walks through them.
const pushingProps = () => (S.phys ? S.phys.items.filter((p) => p.push === 1 && !p.dead && S.ents.props[p.prop].visible !== false) : []);
function loadPhysics(map) {
  S.phys = null; S.pushBoxes = null;
  if (!playing().push || !(map.loose || []).some((l) => l.push || (l.hit && !l.fixed))) return;
  Promise.all([import('./propphysics.js'), import('./viewmodel.js')]).then(([M, V]) => {
    if (S.map !== map) return;
    S.world.bottom = map.bounds.min[2];
    S.phys = new M.PropPhysics(map.loose, { tight: playing().id === 'csgo', world: S.world, bodies: () => S.ents.bodies, shown: (i) => S.ents.props[i].visible !== false, wet: (p) => !!S.waterWorld && S.waterWorld.boxHits(p, [0.05, 0.05, 0.05]), knock: knockSounds });
    loadHits();
    S.phys.V = V;
  }).catch((err) => console.warn('prop physics', err));
}
const physM = new THREE.Matrix4();
function movePropsBy(dt, walking) {
  const P = S.phys; if (!P) return;
  const c = walking ? hullCenter() : null;
  P.update(dt, walking ? { c, h: hull(), speed: Math.hypot(S.vel.x, S.vel.y) } : null);
  if (!P.moved.size) return;
  const part = P.acc / (1 / 66.67), now = performance.now(); let still = true;
  for (const it of P.moved) {
    const o = S.propObjs[it.prop], rest = !it.body || it.body.sleepState === 2;
    // drawn between the last two steps
    const t = rest ? 1 : Math.min(1, part), q = new THREE.Quaternion(it.was.q.x, it.was.q.y, it.was.q.z, it.was.q.w).slerp(new THREE.Quaternion(it.q.x, it.q.y, it.q.z, it.q.w), t);
    const m = new THREE.Vector3(...it.com).applyQuaternion(q), a = it.was.m, b = [0, 1, 2].map((k) => it.o[k] + it.R[k * 3] * it.com[0] + it.R[k * 3 + 1] * it.com[1] + it.R[k * 3 + 2] * it.com[2]);
    physM.makeRotationFromQuaternion(q).setPosition(...[0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t - m.getComponent(k)));
    o.matrix.copy(physM); o.userData.base = physM.clone(); o.matrixWorldNeedsUpdate = true;
    if (it.dead) o.visible = false;
    if (rest || !(now - it.litAt < 100)) { it.litAt = now; relightProp(o, it.c, P.V); }
    if (rest) P.moved.delete(it); else still = false;
  }
  if (S.collView && (still || !(now - P.boxAt < 200))) { P.boxAt = now; drawPushBoxes(); }
}
// a model that moved takes the light of where it is now
function relightProp(o, at, V) {
  const l = V.eyeLight(S.map, S.map.vis ? S.map.vis.tree : S.map.areas, at, lightTrace); if (!l) return;
  o.traverse((x) => {
    const u = x.material && x.material.uniforms; if (!u || !u.cube) return;
    u.cube.value.forEach((v, f) => v.set(l.cube[f * 3], l.cube[f * 3 + 1], l.cube[f * 3 + 2]));
    for (let k = 0; k < 4; k++) { const d = l.dl[k]; if (d) { u.dlDir.value[k].fromArray(d.dir); u.dlCol.value[k].fromArray(d.col); } else u.dlCol.value[k].set(0, 0, 0); }
  });
}
// the walking keys with what barrels and other loose props add to them (AvoidPushawayProps)
function awayFromProps(inp) {
  if (!S.phys || S.P.ladder) return inp;
  const v = pushAway(pushingProps(), hullCenter(), hull()); if (!v) return inp;
  const y = inp.yaw * DEG, p = inp.pitch * DEG, c = Math.cos(p);
  return { ...inp, fwd: inp.fwd + (v[0] * Math.cos(y) * c + v[1] * Math.sin(y) * c - v[2] * Math.sin(p)) / INPUT_SPEED, side: inp.side + (v[0] * Math.sin(y) - v[1] * Math.cos(y)) / INPUT_SPEED };
}
function anglesQuat(yaw, pitch) {
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const y = yaw * DEG, p = pitch * DEG;
  const fwd = new THREE.Vector3(Math.cos(y) * Math.cos(p), Math.sin(y) * Math.cos(p), -Math.sin(p));
  m.lookAt(new THREE.Vector3(), fwd, new THREE.Vector3(0, 0, 1));
  return q.setFromRotationMatrix(m);
}

function step(dt) {
  // input
  let mx = S.move.x, my = S.move.y;
  if (S.keys.has('KeyW')) my += 1; if (S.keys.has('KeyS')) my -= 1;
  if (S.keys.has('KeyD')) mx += 1; if (S.keys.has('KeyA')) mx -= 1;
  if (S.keys.has('ArrowLeft')) S.yaw += 120 * dt; if (S.keys.has('ArrowRight')) S.yaw -= 120 * dt;
  if (S.keys.has('ArrowUp')) S.pitch = Math.max(-89, S.pitch - 90 * dt); if (S.keys.has('ArrowDown')) S.pitch = Math.min(89, S.pitch + 90 * dt);
  // Ctrl crouches too: in full screen the keyboard is the page's (Keyboard Lock below), so Ctrl+W no longer closes the tab
  const key = (k) => S.keys.has(k) || S.tapped.has(k), up = S.up || key('Space'), down = S.down || key('KeyC') || key('ControlLeft') || key('ControlRight'); // tapped: pressed since the last tick, if only for a moment

  const q = lookQuat();
  camera.quaternion.copy(q);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);

  S.ents.update(dt, S.mode === 'walk' ? player : null);
  movePropsBy(dt, S.mode === 'walk');
  if (S.mode === 'fly') {
    const speed = SET.flySpeed * (S.keys.has('ShiftLeft') ? 2.5 : 1);
    const v = fwd.clone().multiplyScalar(my).add(right.clone().multiplyScalar(mx));
    if (up) v.z += 1; if (down) v.z -= 1;
    S.pos.addScaledVector(v, speed * dt);
    S.vel.set(0, 0, 0); S.prevPos.copy(S.pos); S.acc = 0;
    camera.position.set(S.pos.x, S.pos.y, S.pos.z + EYE.stand);
    return;
  }

  // walk: TF2 movement at a fixed 66.67 Hz tick; the camera is drawn between the last two ticks
  const fl = Math.hypot(fwd.x, fwd.y);
  const inp = { fwd: Math.max(-1, Math.min(1, my)), side: Math.max(-1, Math.min(1, mx)), jump: up && !(ARMS.state && ARMS.state.gun && ARMS.state.gun.heavy), duck: down, walk: S.keys.has('ShiftLeft') || S.keys.has('ShiftRight'),
    yaw: fl > 1e-4 ? Math.atan2(fwd.y, fwd.x) / DEG : S.yaw, pitch: -Math.asin(Math.max(-1, Math.min(1, fwd.z))) / DEG };
  S.acc += dt;
  let ticks = 0;
  while (S.acc >= TICK && ticks < 10) {
    S.prevPos.copy(S.pos);
    if (S.P.onGround) rideBelt(S.P, S.ents.belt(S.P.ground));
    baseVelocityTick(S.P, S.vel);
    moveEnv.baseVel = S.P.base;
    playerTick(S.P, S.pos, S.vel, awayFromProps(inp), moveEnv);
    setPush(S.P, S.pos, S.ents.pushes(player));
    gunTick(); // the player has moved: then the gun, then what flies, all in one tick as the game has it
    S.acc -= TICK; ticks++;
  }
  if (ticks) { S.tapped.clear(); KNIFE.hit = 0; }
  if (ticks === 10) S.acc = 0;
  const riding = S.P.pushed;
  S.onGround = S.P.onGround; S.ducking = S.P.ducking;

  // fell out of the map
  if (S.pos.z < S.map.bounds.min[2] - 2000) { goSpawn(S.spawnIdx); toast(L('맵 밖으로 떨어져서 스폰으로 돌아왔어요', 'Fell out of the map, back to spawn')); }

  // landing jolt: Source view punch (roll), positive rolls the right side down
  if (S.P.punchUp) camera.rotateX(-S.P.punchUp * DEG); // a shotgun's kick
  if (csGunUp()) { camera.rotateX(-ARMS.state.aim[0] * DEG); camera.rotateY(ARMS.state.aim[1] * DEG); } // the rifles' kick
  if (S.P.punch) camera.rotateZ(-S.P.punch * DEG);
  // footsteps and landing sounds
  for (const ev of S.P.events) playStep(ev);
  S.P.events.length = 0;
  const rp = S.prevPos.clone().lerp(S.pos, Math.min(1, S.acc / TICK));
  // on the ground the eye chases the feet at a steady speed (stairs and ramps glide instead of jumping); in the air,
  // on a moving platform or while the eye height changes (ducking) it follows exactly, like Source
  if (S.P.onGround && !riding && S.eyeZ !== null && S.eyeOfs === S.P.eye && S.eyeZ !== rp.z) {
    const up = rp.z > S.eyeZ;
    S.eyeZ += (up ? 1 : -1) * EYE_CHASE * dt;
    S.eyeZ = up ? Math.max(rp.z - STEP, Math.min(rp.z, S.eyeZ)) : Math.min(rp.z + STEP, Math.max(rp.z, S.eyeZ));
  } else S.eyeZ = rp.z;
  S.eyeOfs = S.P.eye;
  camera.position.set(rp.x, rp.y, S.eyeZ + S.P.eye);
}

// area culling like the engine: draw only the camera's area and the areas joined to it by areaportals
// (all portals count as open). Outside the map or inside a wall (area 0) everything is drawn.
function updateAreas() {
  const A = S.map.areas;
  if (!A) return;
  const a = pointArea(A, [camera.position.x, camera.position.y, camera.position.z]);
  if (a === S.camArea) return;
  S.camArea = a;
  let reach = null;
  if (a > 0) {
    reach = new Set([a]);
    const q = [a];
    while (q.length) for (const b of A.links[q.pop()] || []) if (!reach.has(b)) { reach.add(b); q.push(b); }
  }
  S.areaReach = reach; S.pvsNear = null;
  skyRoomCheck(a);
  if (!S.areaObjs) { S.areaObjs = []; S.group.traverse((o) => { if (o.userData.area) S.areaObjs.push(o); }); }
  for (const o of S.areaObjs) { o.userData.areaOff = !!reach && !reach.has(o.userData.area); cullLayer(o); }
}

// func_areaportalwindow: the brush it names (often a black sheet over a doorway) is solid far away and fades out as one
// comes near; the public SDK's C_FuncAreaPortalWindow::GetDistanceBlend
function findPortalWindows() {
  S.portalWindows = [];
  for (const e of S.ents.ents) {
    if (e.cls !== 'func_areaportalwindow') continue;
    const n = (v, d) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : d), name = (e.kv.target || '').toLowerCase();
    const t = S.ents.ents.find((x) => x.body >= 0 && x.name && x.name === name), o = t && S.bodyObjs[t.body];
    if (!o) continue;
    const meshes = [];
    o.traverse((m) => { if (m.isMesh && m.material.uniforms && m.material.uniforms.alpha) { const x = m.material; m.material = new THREE.ShaderMaterial({ vertexShader: x.vertexShader, fragmentShader: x.fragmentShader, side: x.side, defines: x.defines, uniforms: { ...x.uniforms, alpha: { value: 1 } } }); m.renderOrder = 1; meshes.push(m); } });
    S.portalWindows.push({ o, meshes, b: S.ents.bodies[t.body], start: n(e.kv.fadestartdist, 128), end: n(e.kv.fadedist, 512), least: n(e.kv.translucencylimit, 0) });
  }
}
function updatePortalWindows() {
  const p = camera.position, c = [p.x, p.y, p.z];
  for (const w of S.portalWindows || []) {
    const d = Math.hypot(...c.map((x, k) => Math.max(w.b.wmin[k] - x, 0, x - w.b.wmax[k])));
    const f = w.end > w.start ? Math.max(0, Math.min(1, (d - w.start) / (w.end - w.start))) : d >= w.end ? 1 : 0, a = w.least + (1 - w.least) * f;
    w.o.visible = a > 0.004;
    for (const m of w.meshes) { m.material.uniforms.alpha.value = a; if (m.material.transparent !== a < 1) { m.material.transparent = a < 1; m.material.depthWrite = a >= 1; } }
  }
}

// ---------------------------------------------------------------- map list and recent maps
// The linked game folder hands us every file in it, maps included: list tf/maps and tf/download/maps on the title
// screen. With storing on, maps that were opened are copied into the browser (sharing STORE_MAX with their content),
// and the list of names is kept, so after a reload they open without linking the folder again.
const RECENT_MAX = 5;
const MAPS = { folder: new Map(), index: { list: [], cache: {}, recent: [] }, mode: 'folder' }; // mode: what the map list shows ('folder' | 'hosted')
const mapKey = (name) => name.toLowerCase().split(/[\\/]/).pop();
async function mapsDir() { const root = await navigator.storage.getDirectory(); return root.getDirectoryHandle('maps-cache', { create: true }); }
async function saveMapsIndex() {
  if (!OPFS_OK) return;
  try { const w = await (await (await mapsDir()).getFileHandle('index.json', { create: true })).createWritable(); await w.write(JSON.stringify(MAPS.index)); await w.close(); } catch {}
}
async function loadMapsIndex() {
  if (!OPFS_OK) return renderMapList();
  try {
    const f = await (await (await mapsDir()).getFileHandle('index.json')).getFile();
    const ix = JSON.parse(await f.text());
    MAPS.index = { list: ix.list || [], cache: ix.cache || {}, recent: ix.recent || [] };
  } catch {}
  renderMapList();
}
const GAME_MAPS = new RegExp(`(?:^|/)(?:${GAME_LIST.map((g) => g.dir).join('|')})/(download/)?maps/([^/]+\\.bsp)$`, 'i');
function setFolderMaps(files) {
  const found = new Map();
  for (const f of files) {
    const m = GAME_MAPS.exec(f.webkitRelativePath || '');
    if (!m) continue;
    const key = m[2].toLowerCase(), dl = !!m[1];
    if (!found.has(key) || (found.get(key).dl && !dl)) found.set(key, { file: f, dl }); // tf/maps wins, like the game
  }
  MAPS.folder = found;
  if (found.size) {
    MAPS.index.list = [...found].map(([n, v]) => ({ n, d: v.dl ? 1 : 0, s: v.file.size }));
    saveMapsIndex();
  }
  renderMapList();
}
function touchRecent(name) {
  const n = mapKey(name);
  MAPS.index.recent = [n, ...MAPS.index.recent.filter((x) => x !== n)].slice(0, RECENT_MAX);
  if (MAPS.index.cache[n]) MAPS.index.cache[n].t = Date.now();
  saveMapsIndex(); renderMapList();
}
async function cacheMap(name, blob) {
  const n = mapKey(name);
  if (!storeOn() || blob.size > STORE_MAX / 4 || MAPS.index.cache[n]) return;
  try {
    const dir = await mapsDir();
    const w = await (await dir.getFileHandle('m_' + n, { create: true })).createWritable();
    await blob.stream().pipeTo(w);
    MAPS.index.cache[n] = { s: blob.size, t: Date.now() };
    await saveMapsIndex(); renderMapList(); updateStoreUi();
  } catch (err) { console.warn('map cache', err); }
}
async function openMapByName(n) {
  const inFolder = MAPS.folder.get(n);
  if (inFolder) return openMapFile(inFolder.file, n);
  if (MAPS.index.cache[n]) {
    try { const f = await (await (await mapsDir()).getFileHandle('m_' + n)).getFile(); return openMapFile(f, n, true); }
    catch { delete MAPS.index.cache[n]; saveMapsIndex(); }
  }
  status(`${n.replace(/\.bsp$/, '')}: ` + L('이 맵은 브라우저에 저장돼 있지 않습니다. 게임 폴더를 다시 연결하면 열 수 있습니다.', 'this map is not saved in the browser. Link the game folder again to open it.'));
}
function renderMapList() {
  if (MAPS.mode === 'hosted') return renderHosted();
  if (MAPS.mode === 'community') return renderCommunity();
  if (IN_ANDROID_APP) return renderOfficial();
  const ix = MAPS.index;
  const cached = Object.keys(ix.cache).length;
  if (MOBILE_WEB) $('mapsItem').classList.toggle('gone', !ix.list.length && !MAPS.folder.size);
  $('mapsLine').textContent = MAPS.folder.size ? L(`${MAPS.folder.size}개`, `${MAPS.folder.size} maps`) : ix.list.length ? L(`${ix.list.length}개 · 저장된 맵 ${cached}개만 열 수 있음`, `${ix.list.length} maps · only the ${cached} saved can open`) : '';
  renderRecent();
  if (!ix.list.length && !ix.recent.length) {
    $('mapRecent').innerHTML = ''; $('mapAll').innerHTML = '';
    $('mapNote').textContent = L('게임 폴더를 연결하면 그 안의 맵(tf/maps, cstrike/maps, download/maps)이 여기에 나옵니다.', 'Link the game folder and its maps (tf/maps, cstrike/maps, download/maps) show up here.');
    return;
  }
  const avail = (n) => MAPS.folder.has(n) || !!ix.cache[n];
  const q = $('mapSearch').value.trim().toLowerCase();
  const item = (n, d) => `<button data-map="${esc(n)}" class="${avail(n) ? '' : 'off'}" title="${avail(n) ? '' : L('게임 폴더를 다시 연결하면 열 수 있습니다', 'Link the game folder again to open it')}">` +
    `${esc(n.replace(/\.bsp$/, ''))}${d ? `<small>${L('다운로드', 'download')}</small>` : ''}${!MAPS.folder.has(n) && ix.cache[n] ? `<small>${L('저장됨', 'saved')}</small>` : ''}</button>`;
  const dl = new Map(ix.list.map((m) => [m.n, m.d]));
  const recent = ix.recent.filter((n) => !q || n.includes(q));
  const all = ix.list.map((m) => m.n).filter((n) => !q || n.includes(q)).sort();
  $('mapRecent').innerHTML = recent.length ? `<h3>${L('최근 맵', 'Recent')}</h3>` + recent.map((n) => item(n, dl.get(n))).join('') : '';
  $('mapAll').innerHTML = ix.list.length ? `<h3>${L(`맵 ${all.length}${q ? ` / ${ix.list.length}` : ''}개`, `${all.length}${q ? ` / ${ix.list.length}` : ''} maps`)}</h3>` + all.map((n) => item(n, dl.get(n))).join('') : '';
  $('mapNote').textContent = ix.list.length && !MAPS.folder.size ? L('게임 폴더를 다시 연결하면 모든 맵을 열 수 있습니다. 흐린 맵은 브라우저에 저장돼 있지 않은 맵입니다.', 'Link the game folder again to open every map. Dimmed maps are not saved in the browser.') : '';
}
$('mapSearch').oninput = renderMapList;
$('maps').addEventListener('click', (e) => {
  const b = e.target.closest('[data-map]');
  if (!b) return;
  closePops();
  const { map, game } = b.dataset;
  if (MAPS.mode === 'hosted') askDownload(map, keptName(hostedGame(map, game), map), () => openHosted(map, game), true);
  else if (MAPS.mode === 'community') askDownload(map, COMMUNITY + map, () => openCommunity(map, game), true);
  else if (IN_ANDROID_APP) askDownload(map, null, () => openOfficial(map), true);
  else openMapByName(map);
});
if (!IN_ANDROID_APP) loadMapsIndex().then(loadStoredGame);

// ---------------------------------------------------------------- official maps (Android app only)
// The app downloads TF2's official maps from Valve's Steam servers (the dedicated-server depot, anonymous login):
// each .bsp whole, and the models and material files a map uses chunk by chunk from tf2_misc / hl2_misc.
// No textures (the server depot has none). Everything is kept in IndexedDB up to STEAM_MAX, least recently opened
// map evicted first. Steam is contacted only when something is missing (steamfs.js, steam.js).
const OFFICIAL = { sc: null, mod: null, err: '', job: null };
const mbStr = (b) => (b >= 1048576 * 100 ? Math.round(b / 1048576) : (b / 1048576).toFixed(1)) + 'MB';
async function initOfficial() {
  const mod = OFFICIAL.mod = await import('./steamfs.js');
  const sc = OFFICIAL.sc = new mod.SteamContent(mod.appNet(), mod.idbStore());
  try { await sc.load(); } catch (err) { console.warn('steam load', err); }
  renderOfficial();
  refreshOfficial();
  addEventListener('online', () => { renderOfficial(); refreshOfficial(); });
  addEventListener('offline', renderOfficial);
}
async function refreshOfficial() {
  if (!navigator.onLine || OFFICIAL.refreshing) return;
  OFFICIAL.refreshing = true; OFFICIAL.err = '';
  if (!OFFICIAL.sc.manifest) renderOfficial();
  try { await OFFICIAL.sc.refresh(); }
  catch (err) { console.warn('steam refresh', err); OFFICIAL.err = err.message || String(err); }
  OFFICIAL.refreshing = false;
  renderOfficial();
}
function renderOfficial() {
  const sc = OFFICIAL.sc;
  const list = sc ? sc.maps() : [], online = navigator.onLine;
  renderRecent();
  const q = $('mapSearch').value.trim().toLowerCase();
  const shown = list.filter((m) => !q || m.name.includes(q));
  const haveN = list.filter((m) => m.have).length;
  $('mapRecent').innerHTML = '';
  $('mapAll').innerHTML = list.length
    ? `<h3>${L(`공식 맵 ${shown.length}${q ? ` / ${list.length}` : ''}개${haveN ? ` · 받은 맵 ${haveN}개` : ''}`, `${shown.length}${q ? ` / ${list.length}` : ''} official maps${haveN ? ` · ${haveN} downloaded` : ''}`)}</h3>` + shown.map((m) => {
      const ok = m.have || online;
      return `<button data-map="${esc(m.name)}" class="${ok ? '' : 'off'}" title="${ok ? '' : L('인터넷 연결이 필요합니다', 'Needs an internet connection')}">${esc(m.name)}` +
        (m.have ? `<small class="have">${L('받음', 'downloaded')}</small>` : `<small class="size">${mbStr(m.size)}</small>`) + '</button>';
    }).join('')
    : `<h3>${!online ? L('인터넷에 연결하면 공식 맵 목록을 받아 옵니다', 'Connect to the internet to get the official map list') : OFFICIAL.err ? L('공식 맵 목록을 받지 못했습니다: ', 'Could not get the official map list: ') + esc(OFFICIAL.err) : L('공식 맵 목록을 받는 중…', 'Getting the official map list…')}</h3>`;
  $('mapNote').textContent = L('맵과 모델은 Valve의 Steam 서버(TF2 전용 서버 콘텐츠)에서 받습니다. 텍스처는 포함되지 않습니다.', "Maps and models come from Valve's Steam servers (TF2 dedicated server content). Textures are not included.");
  const ol = $('officialLine');
  ol.textContent = list.length ? L(`${list.length}개${haveN ? ` · 받은 맵 ${haveN}개` : ''}`, `${list.length} maps${haveN ? ` · ${haveN} downloaded` : ''}`)
    : !online ? L('인터넷 연결이 필요합니다', 'Needs an internet connection') : OFFICIAL.err ? L('목록을 받지 못했습니다', 'Could not get the list') : L('목록 받는 중…', 'Getting the list…');
  ol.className = 'tl' + (OFFICIAL.err && !list.length ? ' warn' : '');
}
function officialBusy(job) {
  OFFICIAL.job = job;
  $('dlCancel').style.display = job ? '' : 'none';
}
$('dlCancel').onclick = () => { const j = OFFICIAL.job; if (j) j.cancel(); };
async function openOfficial(name) {
  const sc = OFFICIAL.sc;
  if (!sc || OFFICIAL.job) return;
  const m = sc.maps().find((x) => x.name === name);
  if (!m) return;
  if (!m.have && !navigator.onLine) { status(L('인터넷 연결이 필요합니다', 'Needs an internet connection')); return; }
  const ac = new AbortController(), touched = new Set();
  let worker = null;
  // what an unfinished download got is kept (counted against STEAM_MAX, evictable); the next try resumes from it
  const keepPartial = () => sc.noteMap(name, [...touched]).then(updateStoreUi, () => {});
  const job = {
    cancel() {
      ac.abort(); officialBusy(null); progress(null); status(L('취소했습니다', 'Cancelled'));
      keepPartial();
      if (worker) { worker.terminate(); worker = null; }
    },
  };
  officialBusy(job);
  try {
    if (!m.have) status(L(`${name} 받는 중…`, `Downloading ${name}…`) + ` 0 / ${mbStr(m.size)}`);
    progress(0);
    const bytes = await sc.mapBytes(name, (done, total) => {
      if (ac.signal.aborted) return;
      progress(done / total);
      if (!m.have) status(L(`${name} 받는 중…`, `Downloading ${name}…`) + ` ${mbStr(done)} / ${mbStr(total)}`);
    }, ac.signal, touched);
    status(L(`${name}: 모델·재질 목록 준비 중…`, `${name}: preparing the model and material list…`));
    const desc = await sc.vpkSource(null, touched);
    if (ac.signal.aborted) throw new DOMException(L('취소했습니다', 'Cancelled'), 'AbortError');
    const buf = bytes.buffer;
    worker = runWorker({ buffer: buf, steam: desc, ...texLimits(), vpks: [] }, [buf], name + '.bsp', {
      onNet: (d) => status(L(`${name}: 모델·재질 받는 중… ${d.n}개`, `${name}: downloading models and materials… ${d.n}`) + ` · ${mbStr(d.bytes)}`),
      onDone: async (d) => {
        try { await sc.noteMap(name, [...touched, ...(d.steamChunks || [])]); } catch (err) { console.warn('steam note', err); }
        renderOfficial();
      },
      onEnd: (ok) => { worker = null; officialBusy(null); if (!ok) keepPartial(); },
    });
  } catch (err) {
    if (ac.signal.aborted) return; // job.cancel already reset the screen
    officialBusy(null); progress(null); keepPartial();
    status(L(`${name}: 받지 못했습니다`, `${name}: download failed`) + ` (${err.message || err})${navigator.onLine ? '' : L(' · 인터넷 연결이 필요합니다', ' · needs an internet connection')}`);
  }
}
if (!OPTIMIZE) for (const id of ['setQuality', 'qualityNote', 'qualityLater']) $(id).closest('.vg-row, p').style.display = 'none';
if (IN_ANDROID_APP) {
  document.body.classList.add('app');
  $('storeClear').textContent = L('모두 지우기', 'Clear all');
}

// ---------------------------------------------------------------- official maps from our bucket (web)
// Maps and exactly the game files they read, put on Cloudflare R2 from a TF2 install (export.html), so a browser
// with no TF2 (an iPhone, a PC without the game) opens official maps with their textures. Listed under 공식 맵;
// a linked game folder is not needed and not used for these.
// HOSTED.games: one bundle per game that could be listed, { id, name, ns, base, ix, store } (hosted.js HOSTED_GAMES).
const HOSTED = { games: [], err: '', job: null, mod: null, store: null, kept: new Set(), ready: null, community: [] };
var COMMUNITY = 'community/'; // where the example maps are in the bucket, and their prefix in the store
const mapBase = (name) => mapKey(name).replace(/\.(bsp|vmf)$/, '');
// the bundle a map is in. Two games can have a map of the same name (de_dust2): game says which one
const hostedGame = (map, game = null) => HOSTED.games.find((g) => (!game || g.id === game) && g.ix.maps[map]);
// a map's name in the browser's store and on the recent cards: TF2's and CS:S's plain, as they have always been
const keptName = (g, map) => (['tf', 'css'].includes(g.id) ? map : g.ns + map);
async function initHosted() {
  const mod = HOSTED.mod = await import('./hosted.js');
  let base = new URLSearchParams(location.search).get('hosted') || mod.HOSTED_DEFAULT;
  if (!base) { if (IN_ANDROID_APP) initOfficial(); return; }
  if (!base.endsWith('/')) base += '/';
  $('hostedItem').classList.remove('gone');
  $('hostedLine').textContent = L('목록 받는 중…', 'Getting the list…');
  // kept maps (app and browsers): the lists are kept too, so they open with no internet
  const canStore = typeof indexedDB !== 'undefined';
  if (canStore) { HOSTED.store = mod.hostedStore(); refreshKept(); }
  const community = loadCommunity(base, mod, canStore);
  const got = await Promise.all(mod.HOSTED_GAMES.map(async (def) => {
    const g = { ...def, base: base + def.dir, ix: null, store: canStore ? mod.hostedStore(def.ns) : null };
    try {
      g.ix = await mod.fetchIndex(g.base, undefined, OLD_LOAD);
      if (g.store) g.store.putIndex(g.ix).catch((err) => console.warn('hosted index keep', err));
    } catch (err) {
      g.err = err.message || String(err); console.warn('hosted index', def.id, err);
      if (g.store) { g.ix = await g.store.getIndex().catch(() => null); g.offline = !!g.ix; }
    }
    return g;
  }));
  HOSTED.games = got.filter((g) => g.ix);
  await community;
  HOSTED.offline = HOSTED.games.length > 0 && HOSTED.games.every((g) => g.offline);
  HOSTED.err = HOSTED.games.length ? '' : got[0].err;
  if (IN_ANDROID_APP) {
    // the app: official maps from the bucket, with textures, in place of Steam's (none); Steam only when the bucket
    // cannot be reached
    if (HOSTED.games.length) { $('hostedItem').classList.remove('web-only'); $('officialItem').classList.add('gone'); }
    else { $('hostedItem').classList.add('gone'); initOfficial(); }
  }
  renderHosted(); renderCommunity(); renderRecent();
}
// example community maps: community/index.json {maps: [{game, name, by, b, z}]}, each at community/maps/<name>.bsp.gz.
// They open like a map file: their game files come from the bucket as needed (openBsp)
async function loadCommunity(base, mod, canStore) {
  const st = canStore ? mod.hostedStore(COMMUNITY) : null;
  HOSTED.communityBase = base + COMMUNITY;
  try {
    const r = await fetch(HOSTED.communityBase + 'index.json');
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    HOSTED.community = (await r.json()).maps || [];
    if (st) st.putIndex(HOSTED.community).catch(() => {});
  } catch (err) { console.warn('community', err); HOSTED.community = (st && await st.getIndex().catch(() => null)) || []; }
}
// one file can be listed under two games
const communityMap = (name, game) => HOSTED.community.find((m) => m.name === name && (!game || m.game === game));
function renderCommunity() {
  const list = HOSTED.community, count = new Set(list.map((m) => m.name)).size;
  $('communityItem').classList.toggle('gone', !list.length || !HOSTED.games.length);
  $('communityLine').textContent = L(`${count}개 · 이용자들이 만든 유명한 맵`, `${count} well-known maps made by players`);
  if (MAPS.mode !== 'community') return;
  const q = $('mapSearch').value.trim().toLowerCase(), games = HOSTED.mod ? HOSTED.mod.HOSTED_GAMES : [];
  const shown = list.filter((m) => !q || m.name.includes(q) || m.by.toLowerCase().includes(q));
  $('mapRecent').innerHTML = '';
  $('mapAll').innerHTML = games.map((g) => {
    const ms = shown.filter((m) => m.game === g.id);
    return ms.length ? `<h3>${esc(g.name)}</h3>` + ms.map((m) => `<button data-map="${esc(m.name)}" data-game="${esc(m.game)}">${esc(m.name)}<small class="size">${esc(m.by)}</small></button>`).join('') : '';
  }).join('') || `<h3>${L('찾는 맵이 없습니다', 'No maps found')}</h3>`;
  $('mapNote').textContent = '';
}
// Before a map comes down from the network: ask first (a tap on a name used to start it at once, which surprised
// people). Not for a map already kept on this device, nor after "don't show this again". key: the map's name in the
// store (null: an app map from Steam); fromList: cancel goes back to the map list
async function askDownload(name, key, go, fromList = false) {
  if (HOSTED.job) return; // one is coming down already
  if (SET.askDl === false) return go();
  const kept = key === null ? !!OFFICIAL.sc && OFFICIAL.sc.maps().some((m) => m.name === name && m.have)
    : !!HOSTED.store && await HOSTED.store.usage().then((u) => u.maps.includes(key), () => false);
  if (kept) return go();
  $('dlName').textContent = name;
  $('dlSkip').checked = false;
  $('dlGo').onclick = () => {
    if ($('dlSkip').checked) { SET.askDl = false; saveSettings(); }
    closePops(); go();
  };
  $('dlNo').onclick = () => (fromList ? openPop('mapsPop') : closePops());
  openPop('dlPop'); $('dlGo').focus();
}
async function openCommunity(name, game) {
  const m = communityMap(name, game) || communityMap(name), mod = HOSTED.mod;
  if (!m || HOSTED.job) return;
  const ac = new AbortController(), st = HOSTED.store, save = hostedKeep(), key = COMMUNITY + name;
  HOSTED.job = { cancel: () => ac.abort() };
  $('dlCancel').style.display = ''; $('dlCancel').onclick = () => ac.abort();
  try {
    let bytes = st ? await st.getMap(key, m.z).catch(() => null) : null;
    if (!bytes) {
      progress(0);
      bytes = await mod.fetchMap(HOSTED.communityBase, name, m.z, (d, t) => { progress(d / t); status(L(`${name} 받는 중…`, `Downloading ${name}…`) + ` ${mbStr(d)} / ${mbStr(t)}`); }, ac.signal, (gz) => { if (st && save) st.putMap(key, m.z, gz).catch((err) => console.warn('community keep map', err)); });
    }
    if (ac.signal.aborted) throw new Error('aborted');
    CONTENT.mapBlob = null;
    HOSTED.opening = m;
    await openBsp(bytes.buffer, name + '.bsp', false, m.game);
  } catch (err) {
    $('dlCancel').style.display = 'none'; progress(null);
    status(ac.signal.aborted ? L('취소했습니다', 'Cancelled') : L(`${name}: 받지 못했습니다`, `${name}: download failed`) + ` (${err.message || err})`);
  } finally { HOSTED.job = null; }
}
const hostedNames = () => HOSTED.games.flatMap((g) => Object.keys(g.ix.maps));
async function refreshKept() {
  if (!HOSTED.store) return;
  try { HOSTED.kept = new Set((await HOSTED.store.usage()).maps); } catch (err) { console.warn('hosted kept', err); }
  renderHosted(); updateStoreUi();
}
function renderHosted() {
  const names = hostedNames();
  $('hostedLine').textContent = HOSTED.offline ? L(`인터넷 없음 · 저장된 맵 ${HOSTED.kept.size}개만 열 수 있습니다`, `No internet · only the ${HOSTED.kept.size} saved maps can open`)
    : names.length ? L(`${names.length}개 · 게임 없이 텍스처까지`, `${names.length} maps · with textures, no game needed`)
    : HOSTED.err ? L('목록을 받지 못했습니다', 'Could not get the list') : L('목록 받는 중…', 'Getting the list…');
  $('hostedLine').className = 'tl' + (HOSTED.err && !names.length ? ' warn' : '');
  if (MAPS.mode !== 'hosted') return;
  const q = $('mapSearch').value.trim().toLowerCase();
  $('mapRecent').innerHTML = '';
  // a heading for each game, its maps under it
  const section = (g) => {
    const all = Object.keys(g.ix.maps).sort(), shown = all.filter((n) => !q || n.includes(q));
    if (q && !shown.length) return '';
    return `<h3>${esc(g.name)} · ${L(`공식 맵 ${shown.length}${q ? ` / ${all.length}` : ''}개`, `${shown.length}${q ? ` / ${all.length}` : ''} official maps`)}</h3>` +
      shown.map((n) => `<button data-map="${esc(n)}" data-game="${esc(g.id)}">${esc(n)}<small class="size">${HOSTED.kept.has(keptName(g, n)) ? L('저장됨', 'saved') : mbStr(g.ix.maps[n].z)}</small></button>`).join('');
  };
  $('mapAll').innerHTML = names.length
    ? HOSTED.games.map(section).join('') || `<h3>${L('찾는 맵이 없습니다', 'No maps found')}</h3>`
    : `<h3>${HOSTED.err ? L('공식 맵 목록을 받지 못했습니다: ', 'Could not get the official map list: ') + esc(HOSTED.err) : L('공식 맵 목록을 받는 중…', 'Getting the official map list…')}</h3>`;
  $('mapNote').textContent = L('게임을 설치하지 않아도 텍스처·모델까지 받아서 엽니다. 텍스처는 512px로 줄인 것입니다.', 'Opens with textures and models, no game install needed. Textures are scaled down to 512px.');
}
// in a worker: over a thousand small writes, which on the page wait for its drawing and hold up everything else that
// reads the store (footsteps, the next map) for minutes on a slow device
function touchHosted(touch, max) {
  const w = new Worker('./worker.js', { type: 'module' });
  const end = (warn) => { w.terminate(); if (warn) console.warn(warn); refreshKept(); };
  w.onmessage = (e) => end(e.data.message);
  w.onerror = (e) => end('hosted trim: ' + e.message);
  w.postMessage({ touch, max });
}
async function openHosted(name, game = null) {
  const g = hostedGame(name, game), ix = g && g.ix, m = ix && ix.maps[name], mod = HOSTED.mod;
  if (!m || HOSTED.job) return;
  const ac = new AbortController();
  let worker = null;
  const job = HOSTED.job = { cancel() { ac.abort(); if (worker) { worker.terminate(); worker = null; } done(); progress(null); status(L('취소했습니다', 'Cancelled')); } };
  const done = () => { HOSTED.job = null; $('dlCancel').style.display = 'none'; };
  $('dlCancel').style.display = '';
  $('dlCancel').onclick = () => job.cancel();
  try {
    const st = g.store, save = hostedKeep();
    // ask once that the browser not clear kept maps when space runs low (it may decline; harmless)
    if (save && !IN_ANDROID_APP && !HOSTED.persistAsked && navigator.storage && navigator.storage.persist) { HOSTED.persistAsked = true; navigator.storage.persist().catch(() => false); }
    let bytes = st ? await st.getMap(keptName(g, name), m.z, m.was).catch(() => null) : null;
    if (!bytes) {
      status(L(`${name} 받는 중…`, `Downloading ${name}…`) + ` 0 / ${mbStr(m.z)}`); progress(0);
      bytes = await mod.fetchMap(g.base, name, m.z, (d, t) => { progress(d / t); status(L(`${name} 받는 중…`, `Downloading ${name}…`) + ` ${mbStr(d)} / ${mbStr(t)}`); }, ac.signal, (gz) => { if (st && save) st.putMap(keptName(g, name), m.z, gz).catch((err) => console.warn('hosted keep map', err)); }, m.zst);
      if (ac.signal.aborted) return;
    }
    const files = mod.mapFiles(ix, name);
    const have = st ? await st.have(files).catch(() => []) : [];
    const haveSet = new Set(have), total = files.reduce((a, f) => a + (haveSet.has(f[0]) ? 0 : mod.netSize(f)), 0);
    worker = runWorker({ buffer: bytes.buffer, hosted: { base: g.base, ns: g.ns, files, packs: ix.packs || [], have, save: !!(st && save) }, ...texLimits(), vpks: [] }, [bytes.buffer], name + '.bsp', {
      game: g.id,
      onNet: (d) => status(L(`${name}: 텍스처·모델 받는 중… ${d.n} / ${d.total}개`, `${name}: downloading textures and models… ${d.n} / ${d.total}`) + ` · ${mbStr(d.bytes)} / ${mbStr(total)}`),
      onDone: () => {
        if (!st || !save) return;
        touchHosted(['m:' + keptName(g, name), ...files.concat(mod.stepFiles(ix)).map((f) => st.fileKey(f[0]))], mod.HOSTED_KEEP_MAX);
      },
      onEnd: () => { worker = null; done(); },
    });
  } catch (err) {
    if (ac.signal.aborted) return;
    done(); progress(null);
    status(L(`${name}: 받지 못했습니다`, `${name}: download failed`) + ` (${err.message || err})${navigator.onLine ? '' : L(' · 인터넷 연결이 필요합니다', ' · needs an internet connection')}`);
  }
}
HOSTED.ready = initHosted().catch((err) => console.warn('hosted', err));

// ---------------------------------------------------------------- footsteps: the floor material's own sounds (footsteps.js)
// read from the linked TF2 content (VPKs or loose files); without it the viewer stays silent
var audioCtx = null, steps = null; // var: setGame may run before this line
function resetSteps() { steps = null; }
const fsText = (fs) => async (p) => { const e = fs.get(p); return e ? new TextDecoder('latin1').decode(await e.read()) : null; };
async function contentFs() {
  if (!CONTENT.fs) {
    const list = gameList().concat(GAME.sound), gen = CONTENT.gen;
    if (!list.length) return null;
    const fs = await openVpks(list).catch((err) => { console.warn('content', err); return null; });
    if (gen !== CONTENT.gen) return null; // the linked content changed meanwhile: this one is stale
    CONTENT.fs = fs;
  }
  return CONTENT.fs;
}
// footsteps read only what they need (sound and misc VPKs, loose sounds and scripts), like before v1.10:
// opening every texture VPK as well is slower and one more thing that can fail
async function stepFs() {
  const list = GAME.sound.concat(gameList().filter((f) => (f.path ? /^(sound|scripts)\//.test(f.path) : isMiscVpk(f.name))));
  const g = stepGame();
  return list.length && !(g && SET.fill !== false && otherGame(g.id)) ? openVpks(list) : hostedStepFs();
}
// no TF2 content linked: the footstep scripts and sounds from the official map bucket (index.steps), read when a step
// needs them; the app keeps them with its maps, so they play offline too
const stepGame = () => { // the bundle of the open map's game (by its spawns, so maps opened from a file too)
  const has = HOSTED.games.filter((g) => g.ix.steps && g.ix.steps.length);
  return has.find((g) => g.id === playing().id) || has[0] || null;
};
async function hostedStepFs() {
  const g = stepGame(), mod = HOSTED.mod;
  if (!g) return null;
  const ix = g.ix, files = mod.stepFiles(ix), st = g.store;
  const have = st ? await st.have(files).catch(() => []) : [];
  return mod.hostedFs(g.base, files, ix.packs || [], null, 0, st, have, !!(st && hostedKeep()));
}
// the footstep table and decoded sounds, built once per linked content (tried again on the next step if it failed)
function stepState() {
  if (!S.map) return { table: null, fs: null, bufs: new Map() }; // which game's sounds: known once a map is open
  const game = stepGame();
  if (steps && steps.game !== game) steps = null; // a map of another game was opened, even while the last one's load
  if (steps) return steps;
  const st = steps = { table: null, fs: null, bufs: new Map(), game };
  (async () => {
    const fs = await stepFs();
    if (steps !== st) return;
    if (!fs) { steps = null; return; }
    const table = await loadStepTable(fsText(fs));
    if (steps !== st) return;
    st.fs = fs; st.table = table;
    prepareSteps();
  })().catch((err) => { console.warn('footsteps', err); if (steps === st) steps = null; });
  return st;
}
// decode a wav once; the map holds the promise, then the buffer (null when missing or unreadable)
function stepBuffer(st, p) {
  if (!st.bufs.has(p)) {
    st.bufs.set(p, (async () => {
      const e = st.fs.get(p);
      return e ? audioCtx.decodeAudioData((await e.read()).slice().buffer) : null;
    })().catch((err) => { console.warn('footstep', p, err); return null; }).then((b) => { st.bufs.set(p, b); return b; }));
  }
  return st.bufs.get(p);
}
async function playWater(st, ev) {
  if (!st.fs) return;
  let s = WATER_SOUNDS[ev.type];
  if (!s.waves.some((w) => st.fs.get(w))) s = WATER_SOUNDS.swim; // no splash files here: the wading ones stand in
  const w = s.waves[Math.floor(Math.random() * s.waves.length)], buf = await stepBuffer(st, w);
  if (!buf) return;
  const src = audioCtx.createBufferSource(), gain = audioCtx.createGain();
  src.buffer = buf; src.playbackRate.value = (s.pitch[0] + Math.random() * (s.pitch[1] - s.pitch[0])) / 100;
  gain.gain.value = ev.vol * fxVolume('Steps');
  src.connect(gain).connect(audioCtx.bus); src.start();
  (S.stepLog || (S.stepLog = [])).push({ type: ev.type, wave: w.split('/').pop() }); // for tests
}
// a health kit or ammo box taken (heard at full level) or back in its place (a quarter of it, fading with the distance)
const ITEM_SOUNDS = { healthkit: 'sound/items/smallmedkit1.wav', ammopack: 'sound/items/gunpickup2.wav', back: 'sound/items/spawn_item.wav' };
function itemSound(what, p) {
  (S.itemLog || (S.itemLog = [])).push(`${what} ${p.item}`); // for tests
  if (!audioCtx || snd('volume') <= 0) return;
  const st = stepState(), file = ITEM_SOUNDS[what === 'back' ? 'back' : p.item];
  if (!st.fs) return;
  // SNDLVL_75dB
  const d = Math.hypot(p.origin[0] - S.pos.x, p.origin[1] - S.pos.y, p.origin[2] - S.pos.z), level = what === 'back' ? 0.25 * distGain(75, d) : 1;
  if (level * snd('volume') < 0.004) return;
  Promise.resolve(stepBuffer(st, file)).then((buf) => {
    if (!buf) return;
    const src = audioCtx.createBufferSource(), gain = audioCtx.createGain();
    src.buffer = buf; gain.gain.value = level * fxVolume('Things');
    src.connect(gain).connect(audioCtx.bus); src.start();
  });
}
const stepWho = (type) => (type === 'land' ? 'land_' : S.team === 3 ? 'ct_' : 't_'); // whose footsteps, in CS:GO
// decode ahead the sounds of every floor material in this map (and water), so the first step is not silent
function prepareSteps() {
  const st = steps;
  if (!audioCtx || !st || !st.table || !S.map) return;
  const surfs = new Set([null, 'water', 'wade']);
  for (const b of S.map.brushes.concat(...(S.map.bodies || []).map((x) => x.brushes))) {
    if (b.surf) surfs.add(b.surf);
    if (b.surfs) for (const x of b.surfs) if (x) surfs.add(x);
  }
  if (S.map.terrain) for (const x of S.map.terrain.names) if (x) surfs.add(x);
  for (const who of st.table.sided ? [stepWho('step'), 'land_'] : ['']) for (const surf of surfs) for (const side of [0, 1]) {
    const e = st.table.sound(surf, side, who);
    if (e) for (const w of e.waves) stepBuffer(st, w);
  }
  for (const side of [0, 1]) for (const w of st.table.last(side).waves) stepBuffer(st, w);
  if (S.map.props.some((p) => p.item)) for (const f of Object.values(ITEM_SOUNDS)) stepBuffer(st, f);
}
// browsers start audio only after a user gesture: the first key or click in the map unlocks it
function unlockAudio() {
  if (!audioCtx) { try { audioCtx = new AudioContext(); } catch { return; } audioCtx.bus = audioCtx.createGain(); audioCtx.bus.connect(audioCtx.destination); /* all one hears of the map, for a flashbang to hush */ }
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  stepState();
  prepareSteps();
}
addEventListener('keydown', unlockAudio, true);
addEventListener('pointerdown', unlockAudio, true);
// a step, jump or landing: one of the material's sounds for that foot, at the game's volume and a random pitch
// in the water (movement.js): scripts/game_sounds_footsteps.txt Player.Swim, game_sounds_physics.txt Physics.WaterSplash
const WATER_SOUNDS = { swim: { waves: [1, 2, 3, 4].map((i) => `sound/player/footsteps/wade${i}.wav`), pitch: [95, 105] },
  splash: { waves: [1, 2, 3].map((i) => `sound/ambient_mp3/water/water_splash${i}.mp3`), pitch: [85, 115] } };
function playStep(ev) {
  if (!audioCtx || snd('volume') <= 0) return;
  const st = stepState();
  if (WATER_SOUNDS[ev.type]) { playWater(st, ev); return; }
  if (!st.table) return;
  // a sound whose wav files are all missing (hl2 not linked, a partly kept copy) falls back to the default floor's, then to dirt
  let e = null;
  for (const surf of [ev.surf, null, 'last']) {
    const c = surf === 'last' ? st.table.last(ev.side) : st.table.sound(surf, ev.side, stepWho(ev.type));
    if (c && c.waves.some((w) => st.bufs.get(w) !== null)) { e = c; break; }
  }
  if (!e) return;
  const ready = e.waves.filter((w) => st.bufs.get(w) instanceof AudioBuffer);
  for (const w of e.waves) if (!st.bufs.has(w)) stepBuffer(st, w);
  if (!ready.length) return;
  const w = ready[Math.floor(Math.random() * ready.length)];
  const buf = st.bufs.get(w);
  const src = audioCtx.createBufferSource(), gain = audioCtx.createGain();
  src.buffer = buf;
  src.playbackRate.value = (e.pitch[0] + Math.random() * (e.pitch[1] - e.pitch[0])) / 100;
  gain.gain.value = (e.gain ? e.gain[0] + Math.random() * (e.gain[1] - e.gain[0]) : ev.vol) * fxVolume('Steps');
  src.connect(gain).connect(audioCtx.bus);
  src.start();
  (S.stepLog || (S.stepLog = [])).push({ surf: ev.surf, type: ev.type, wave: w.split('/').pop() }); // for tests
  if (S.stepLog.length > 50) S.stepLog.shift();
}

// ---------------------------------------------------------------- ambient sounds (ambient.js)
// Their files come down once the map is open (bucket ambient/ and css/ambient/: tools/tf/ambpack.mjs), none of them with the volume at 0.
var AMB = { data: null, game: null, map: null, scapes: null, mixer: null, fs: null, trace: null }; // var: the title may run before this line
const ambientOn = () => !!S.map && snd('ambient') > 0;
const ambientVolume = () => 0.7 * snd('ambient'); // the game's level, on the same scale as fxVolume
async function ambientData(game) {
  await HOSTED.ready;
  const g = HOSTED.games.find((x) => x.id === game), mod = HOSTED.mod;
  if (!g) return null;
  const st = HOSTED.store ? mod.hostedStore(g.ns + 'ambient/') : null;
  let ix;
  try { ix = await mod.fetchIndex(g.base + 'ambient/', undefined, true); if (st && hostedKeep()) st.putIndex(ix).catch(() => {}); } catch (err) { ix = st ? await st.getIndex().catch(() => null) : null; if (!ix) throw err; }
  const have = st ? await st.have(ix.files).catch(() => []) : [];
  return { ...ix, fs: mod.hostedFs(g.base, ix.files, ix.packs, null, 3, st, have, !!(st && hostedKeep()), true) };
}
// Got while the map is still being loaded: once it is drawn, a slow device leaves the network and the store so little time
// that this alone took half a minute.
function warmAmbient(game) {
  if (AMB.data && AMB.game === game || !(SET[soundKey('ambient', game)] > 0)) return;
  AMB.game = game;
  const p = AMB.data = ambientData(game).catch((err) => { console.warn('ambient sounds', err); return null; });
  p.then((d) => { if (!d && AMB.data === p) AMB.data = null; });
}
function resetAmbient() {
  if (AMB.mixer) AMB.mixer.close();
  AMB.mixer = AMB.scapes = AMB.map = null;
  if (ambientOn()) openAmbient();
}
function openAmbient() {
  const map = S.map, own = map.ambient || { scapes: {}, sounds: {}, files: {} };
  AMB.map = map; warmAmbient(playing().id);
  AMB.data.then((d) => {
    if (S.map !== map) return;
    d = d || { scapes: {}, sounds: {}, loop: {}, fs: null };
    AMB.sounds = { ...d.sounds, ...own.sounds };
    const scapes = { ...d.scapes, ...own.scapes };
    AMB.read = async (p) => {
      if (own.files[p]) return { u8: own.files[p] };
      const e = d.fs && d.fs.get(p);
      return e ? { u8: await e.read(), info: d.loop[p] } : null;
    };
    if (d.fs) d.fs.prefetch(ambientFiles(S.ents.ents, scapes, AMB.sounds).filter((p) => !own.files[p]));
    AMB.scapes = new Soundscapes(S.ents, scapes, playing().id === 'csgo');
  });
}
function ambientLevel() { if (AMB.mixer) { if (ambientOn()) AMB.mixer.level(ambientVolume()); else AMB.mixer.silence(); } }
// another tab or app in front: everything stops where it is
function ambientAway() { if (audioCtx) { if (pageAway()) audioCtx.suspend().catch(() => {}); else if (S.map) audioCtx.resume().catch(() => {}); } }
// whether a zone's middle can be seen from the ear: solid brushes, glass, grates, models and water are in the way, clips are not
function ambientSees(a, b) {
  const door = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false }, h = [0, 0, 0];
  S.ents.traceBodies(a, b, h, door);
  if (door.startSolid || door.fraction < 1) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 256)), p = (t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
  for (let i = 0; i < n; i++) {
    const s = p(i / n), e = p((i + 1) / n), mn = [0, 1, 2].map((k) => Math.min(s[k], e[k])), mx = [0, 1, 2].map((k) => Math.max(s[k], e[k]));
    let hit = false;
    for (const w of [S.world, S.waterWorld]) if (w && !hit) w.query(mn, mx, (br) => {
      if (hit || br.k === 'clip') return;
      const tr = { fraction: 1, normal: null, startSolid: false, allSolid: false };
      clipBoxToBrush(br, s, e, h, tr); hit = tr.startSolid || tr.fraction < 1;
    });
    if (hit) return false;
  }
  return true;
}
// whether the map itself (not its props or doors) stands between the ear and a sound: the engine then plays it 2.7 dB lower
function ambientHidden(ear, at) {
  const n = Math.max(1, Math.ceil(Math.hypot(at[0] - ear[0], at[1] - ear[1], at[2] - ear[2]) / 256)), h = [0, 0, 0], p = (t) => [0, 1, 2].map((k) => ear[k] + (at[k] - ear[k]) * t * 0.99);
  for (let i = 0; i < n; i++) {
    const s = p(i / n), e = p((i + 1) / n); let hit = false;
    S.world.query([0, 1, 2].map((k) => Math.min(s[k], e[k])), [0, 1, 2].map((k) => Math.max(s[k], e[k])), (br) => {
      if (hit || br.k === 'clip' || br.prop) return;
      const tr = { fraction: 1, normal: null, startSolid: false, allSolid: false };
      clipBoxToBrush(br, s, e, h, tr); hit = tr.startSolid || tr.fraction < 1;
    });
    if (hit) return true;
  }
  return false;
}
function updateAmbient(dt) {
  if (!audioCtx || audioCtx.state !== 'running' || !ambientOn()) return;
  if (AMB.map !== S.map) openAmbient();
  const Z = AMB.scapes;
  if (!Z) return;
  if (!AMB.mixer) AMB.mixer = new AmbientMixer(audioCtx, AMB.read, (FINE_POINTER ? 160 : 64) * 1048576, playing().id === 'csgo');
  const M = AMB.mixer;
  if (M.voices.size === 0) ambientLevel(); // back from the title
  const c = camera.position, q = camera.quaternion, ear = [c.x, c.y, c.z], r = new THREE.Vector3(1, 0, 0).applyQuaternion(q).toArray(), f = new THREE.Vector3(0, 0, -1).applyQuaternion(q).toArray();
  Z.update(Math.min(dt, 0.25), ear, r, f, ambientSees, S.mode === 'walk' ? { c: hullCenter(), h: hull() } : { c: ear, h: [1, 1, 1] });
  M.hidden = ambientHidden;
  const list = [];
  for (const s of Z.list()) { s.mul = snd('mixZone'); list.push(s); }
  for (const s of S.ents.sounds.list(AMB.sounds, S.ents)) { s.mul = snd(/\/music\//.test(s.wave) ? 'mixMusic' : 'mixMap'); list.push(s); }
  M.update(list, ear, r);
}

// ---------------------------------------------------------------- speedometer and settings window
function setSpeedo(on, save = true) {
  SET.speedo = on; if (save) saveSettings();
  $('speedo').style.display = on ? 'block' : 'none';
  $('setSpeedo').checked = on;
}
let speedoShown = -1;
function updateSpeedo() {
  const v = S.mode === 'walk' ? Math.round(Math.hypot(S.vel.x, S.vel.y)) : -2;
  if (v === speedoShown) return;
  speedoShown = v;
  $('speedo').textContent = v >= 0 ? String(v) : L('노클립', 'noclip');
}
setSpeedo(SET.speedo);
// Changes preview at once; 적용 saves, 확인 saves and closes, 취소 / X / Esc put back what was saved.
let setSaved = { ...SET }, hopSaved = false;
function applySettingEffects() { applyMusic(); ambientLevel(); setFov(); setSpeedo(SET.speedo, false); applyQuality(); showQuality(); for (const f of settingShows) f(); showAir(); }
// sv_airaccelerate: surf, bhop and kz servers run about 150, the games themselves 10
// what servers for these maps run (the user's choice); anything else: the game's own (10, CS:GO 12)
const airAccelAuto = () => ({ surf: 150, bhop: 1000, kz: 100, bkz: 100 })[modeOf()] || (S.map && classList()[0].rules && classList()[0].rules.airAccel) || 10;
const hopAuto = () => FINE_POINTER && /^(surf|bhop|bkz)$/.test(modeOf());
function applyAir() { moveEnv.airAccel = SET.airAuto ? airAccelAuto() : SET.airAccel; }
// how this map is played, by its name: bhop_ maps hop while jump is held (PC only), and CS:S's jump limits are off on
// surf, bhop and kz maps, as on the servers that run them
const modeOf = () => (/^(surf|bhop|b?kz)_/.exec(mapBase(S.mapName || '')) || [])[1] || '';
function applyRules() { moveEnv.autoHop = S.autoHop; moveEnv.free = !!modeOf(); moveEnv.uncapped = /^(surf|bhop|bkz)$/.test(modeOf()); }
function showAir() {
  applyAir();
  for (const b of document.querySelectorAll('#setAirMode [data-a]')) b.classList.toggle('on', (b.dataset.a === 'auto') === SET.airAuto);
  for (const id of ['set_airAccelR', 'set_airAccelN']) { $(id).disabled = SET.airAuto; if (SET.airAuto) $(id).value = moveEnv.airAccel; }
}
$('setAirMode').onclick = (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  if (SET.airAuto && b.dataset.a === 'manual') SET.airAccel = airAccelAuto(); // start from what was in use
  SET.airAuto = b.dataset.a === 'auto';
  airShow(); showAir();
};
// quality buttons; MSAA and texture size wait for the next map, the rest changes now
function showQuality() {
  const k = qualityKey();
  for (const b of document.querySelectorAll('#setQuality [data-q]')) b.classList.toggle('on', b.dataset.q === k);
  const q = Q(), r = renderer.userData;
  const later = S.map && (r.msaa !== q.msaa || (S.texCap && S.texCap !== q.tex));
  $('qualityLater').style.display = later ? '' : 'none';
}
$('setQuality').onclick = (e) => {
  const b = e.target.closest('[data-q]'); if (!b) return;
  SET.quality = b.dataset.q; RES.scale = 1; RES.good = 0;
  applyQuality(); showQuality();
};
var soundEdit = DEFAULT_GAME; // the game whose sound settings the window shows
function settingRow(name, min, max, step, onChange) {
  const id = () => (SOUND_KEYS.includes(name) ? soundKey(name, soundEdit) : name);
  const range = $('set_' + name + 'R'), numIn = $('set_' + name + 'N');
  const show = () => { range.value = SET[id()]; numIn.value = SET[id()]; };
  const apply = (raw) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return show();
    SET[id()] = Number(Math.min(max, Math.max(min, Math.round(n / step) * step)).toFixed(4));
    onChange && onChange(); show();
  };
  range.min = numIn.min = min; range.max = numIn.max = max; range.step = numIn.step = step;
  range.oninput = () => apply(range.value);
  numIn.onchange = () => apply(numIn.value);
  show();
  return show;
}
const FLY_SPEED = [100, 5000, 100]; // noclip, units a second: least, most, step ([ and ] change it by one step)
function changeFlySpeed(dir) {
  const [min, max, step] = FLY_SPEED;
  SET.flySpeed = Math.min(max, Math.max(min, SET.flySpeed + dir * step)); saveSettings();
  toast(L(`노클립 속도 ${SET.flySpeed}`, `Noclip speed ${SET.flySpeed}`) + (SET.flySpeed === min ? L(' (최소)', ' (lowest)') : SET.flySpeed === max ? L(' (최대)', ' (highest)') : ''));
}
const settingShows = [
  settingRow('sens', 0.1, 10, 0.01),
  settingRow('zoomTf', 0.1, 3, 0.01),
  settingRow('zoomCs', 0.1, 3, 0.01),
  settingRow('touch', 0.2, 3, 0.05),
  settingRow('fov', 20, 90, 1, setFov),
  settingRow('vmFov', 54, 90, 1),
  settingRow('flySpeed', ...FLY_SPEED),
  settingRow('volume', 0, 1, 0.05),
  settingRow('music', 0, 1, 0.05, () => applyMusic()),
  settingRow('ambient', 0, 1, 0.05, () => ambientLevel()),
  ...MIX_KEYS.map((k) => settingRow(k, 0, 2, 0.05)),
];
const airShow = settingRow('airAccel', 1, 1000, 1, applyAir);
settingShows.push(airShow);
showAir();
$('setSpeedo').onchange = (e) => setSpeedo(e.target.checked, false);
$('setFps').onchange = (e) => { SET.showFps = e.target.checked; };
$('setPos').onchange = (e) => { SET.showPos = e.target.checked; };
$('setAutoFull').onchange = (e) => { SET.autoFull = e.target.checked; };
if (!(FINE_POINTER && navigator.keyboard && navigator.keyboard.lock)) for (const id of ['setAutoFullRow', 'setAutoFullNote']) $(id).remove();
settingShows.push(() => { if ($('setAutoFull')) $('setAutoFull').checked = SET.autoFull !== false; });
$('setFill').onchange = (e) => { SET.fill = e.target.checked; };
$('setKnife').onchange = (e) => { SET.knife = e.target.checked; };
$('setKeys').onchange = (e) => { SET.keys = e.target.checked; };
settingShows.push(() => { if ($('setKeys')) $('setKeys').checked = SET.keys !== false; });
if (!FINE_POINTER) for (const el of document.querySelectorAll('.keysOnly')) el.remove();
settingShows.push(() => { $('setKnife').checked = SET.knife !== false; });
settingShows.push(() => { $('setFill').checked = SET.fill !== false; });
// automatic bunny hop belongs to the open map (S.autoHop, set by its name), so it is not among the saved settings
$('setHop').onchange = (e) => { S.autoHop = e.target.checked; applyRules(); };
settingShows.push(() => { if ($('setHop')) { $('setHop').checked = S.autoHop; $('setHop').disabled = !S.map; } }); // the row is gone on phones
if (!FINE_POINTER) for (const el of document.querySelectorAll('.hopOnly')) el.remove();
for (const b of document.querySelectorAll('#setCross [data-x]')) b.onclick = () => { SET.cross = b.dataset.x; CROSS.now = ''; showCross(); };
var crossEdit = null, CROSSED = {}; // CROSSED: the game's own pictures of TF2's crosshairs
function showCross() { showCrossTab(); for (const b of document.querySelectorAll('#setCross [data-x]')) b.classList.toggle('on', b.dataset.x === (SET.cross === 'off' ? 'off' : 'game')); }
settingShows.push(showCross);
$('setEndless').onchange = (e) => { SET.endless = e.target.checked; };
$('setStandHits').onchange = (e) => { SET.standHits = e.target.checked; }; $('setStandArmor').onchange = (e) => { SET.standArmor = e.target.checked; for (const c of STAND.list) freshStand(c); };
settingShows.push(() => { $('setStandHits').checked = SET.standHits !== false; $('setStandArmor').checked = SET.standArmor !== false; });
settingShows.push(() => { $('setEndless').checked = !!SET.endless; });
if (!FINE_POINTER) { $('rowLauncher').remove(); for (const k of ['setStandHits', 'setStandArmor']) $(k).closest('.vg-row').style.display = 'none'; } // no guns on phones
else { const show = () => { for (const b of document.querySelectorAll('#setLauncher [data-x]')) b.classList.toggle('on', (b.dataset.x === 'original') === (SET.launcher === 'original')); }; for (const b of document.querySelectorAll('#setLauncher [data-x]')) b.onclick = () => { SET.launcher = b.dataset.x; show(); if (S.map) loadArms(); }; settingShows.push(show); }
$('setCc').onchange = (e) => { SET.cc = e.target.checked; };
settingShows.push(() => { $('setCc').checked = SET.cc !== false; });
$('setTitleMotion').onchange = (e) => { SET.titleMotion = e.target.checked; applyTitleMotion(); };
settingShows.push(() => { $('setTitleMotion').checked = titleMotionOn(); });
settingShows.push(() => { $('setFps').checked = SET.showFps; $('setPos').checked = SET.showPos; });
$('setReset').onclick = () => { Object.assign(SET, SETTINGS_DEFAULT); S.autoHop = hopAuto(); applyRules(); applySettingEffects(); applyTitleMotion(); };
$('setApply').onclick = () => { saveSettings(); setSaved = { ...SET }; hopSaved = S.autoHop; };
$('setOk').onclick = () => closeSettings(true, true);
$('setCancel').onclick = () => closeSettings(true, false);
$('setX').onclick = () => closeSettings(true, true);
// the sound details, a small window over the settings: its changes are kept or dropped with theirs
const mixOpen = (on) => { mixTip(false); $('mixPop').classList.toggle('on', on); (on ? $('mixOk') : $('mixBtn')).focus(); };
$('mixBtn').onclick = () => mixOpen(true);
$('setCrossGame').innerHTML = GAME_LIST.map((g) => `<button data-g="${g.id}">${esc(g.label)}</button>`).join(''); for (const b of document.querySelectorAll('#setCrossGame [data-g]')) b.onclick = () => { crossEdit = b.dataset.g; $('crossNote').textContent = ''; showCrossTab(); };
$('crossReset').onclick = () => { SET.crossOf = { ...SET.crossOf, [crossEdit]: undefined }; CROSS.now = ''; $('crossNote').textContent = ''; showCrossTab(); };
$('setSndGame').innerHTML = GAME_LIST.map((g) => `<button data-g="${g.id}">${esc(g.label)}</button>`).join('');
function showSoundGame() {
  for (const b of document.querySelectorAll('#setSndGame [data-g]')) b.classList.toggle('on', b.dataset.g === soundEdit);
  $('mixGame').textContent = GAMES[soundEdit].label; $('rowRegen').style.display = soundEdit === 'tf' ? '' : 'none'; // only TF2 has resupply lockers
}
for (const b of document.querySelectorAll('#setSndGame [data-g]')) b.onclick = () => { soundEdit = b.dataset.g; settingShows.forEach((f) => f()); };
settingShows.push(showSoundGame);
// how the two volumes go together: the ⓘ shows it while the mouse is on it; a finger taps it open, and anywhere shuts it
const mixTip = (on) => {
  const b = $('mixTipBtn'), t = $('mixTip');
  t.classList.toggle('on', on); b.classList.toggle('on', on);
  if (!on) return;
  const win = b.closest('.vg').getBoundingClientRect(); // inside the window it belongs to
  t.style.maxWidth = `${win.width - 16}px`;
  const r = b.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight, under = r.bottom + 7;
  t.style.left = `${Math.max(win.left + 8, Math.min(r.left - 46, win.right - w - 8))}px`;
  t.style.top = `${under + h <= innerHeight - 8 ? under : Math.max(8, r.top - h - 7)}px`;
};
const mixTipOn = () => $('mixTip').classList.contains('on');
$('mixTipBtn').onpointerenter = (e) => { if (e.pointerType === 'mouse') mixTip(true); };
$('mixTipBtn').onpointerleave = (e) => { if (e.pointerType === 'mouse') mixTip(false); };
$('mixTipBtn').onblur = () => mixTip(false);
$('mixTipBtn').onclick = (e) => { if (e.pointerType !== 'mouse') mixTip(!mixTipOn()); }; // a finger, or Enter
addEventListener('pointerdown', (e) => { if (mixTipOn() && !e.target.closest('#mixTipBtn')) mixTip(false); }, true);
document.querySelector('#mixPop .vg-page').addEventListener('scroll', () => mixTip(false));
$('mixOk').onclick = $('mixX').onclick = () => mixOpen(false);
$('mixPop').onclick = (e) => { if (e.target === $('mixPop')) mixOpen(false); };
$('mixReset').onclick = () => { for (const k of MIX_KEYS) SET[soundKey(k, soundEdit)] = 1; settingShows.forEach((f) => f()); };
// tabs, like the old Valve options dialog: 마우스 (PC) or 터치, 화면 (with the HUD), 소리, 저장, 기타 (이동 · 콘텐츠 · 정보)
let setTab = FINE_POINTER ? 'mouse' : 'video';
function showTab(t) {
  setTab = t;
  for (const b of document.querySelectorAll('#settings [data-tab]')) b.classList.toggle('on', b.dataset.tab === t);
  for (const pg of document.querySelectorAll('#settings [data-page]')) pg.classList.toggle('on', pg.dataset.page === t);
  if (t === 'cross') showCross();
}
for (const b of document.querySelectorAll('#settings [data-tab]')) b.onclick = () => showTab(b.dataset.tab);
function openSettings() {
  if (S.settingsOpen) return;
  if (document.pointerLockElement) document.exitPointerLock();
  S.keys.clear(); S.settingsOpen = true;
  setSaved = { ...SET }; hopSaved = S.autoHop;
  if (S.map) soundEdit = crossEdit = playing().id; // the game being played comes first
  $('crossNote').textContent = '';
  applySettingEffects();
  $('rawNote').style.display = FINE_POINTER && rawMouse === false ? '' : 'none';
  $('tabMouse').style.display = FINE_POINTER ? '' : 'none';
  if (!FINE_POINTER && setTab === 'mouse') setTab = 'video';
  // touch on phones and tablets (and the app), mouse on PC: never both
  $('tabTouch').style.display = FINE_POINTER ? 'none' : '';
  if (FINE_POINTER && setTab === 'touch') setTab = 'mouse';
  $('contentSec').style.display = ADD_DIR_OK ? '' : 'none';
  const storeTab = OPFS_OK || IN_ANDROID_APP;
  $('tabStore').style.display = storeTab ? '' : 'none';
  if (!storeTab && setTab === 'store') setTab = 'video';
  if (storeTab) updateStoreUi();
  showTab(setTab);
  $('settings').style.display = 'flex';
}
// closing without 확인 / 적용 drops the unsaved changes
// 확인, ✕ and Esc keep the changes (saved in this browser, so they survive a restart); only 취소 puts them back
function closeSettings(relock = false, keep = true) {
  if (!S.settingsOpen) return;
  S.settingsOpen = false; $('mixPop').classList.remove('on'); mixTip(false);
  if (!keep) { Object.assign(SET, setSaved); CROSS.now = ''; S.autoHop = hopSaved; applyRules(); }
  saveSettings();
  applySettingEffects();
  $('settings').style.display = 'none';
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  // back to the game straight away (the browser may refuse right after Esc: then a click locks it again)
  if (relock && FINE_POINTER && inMap() && !S.paused) lockMouse();
  if (!inMap()) applyMusic();
}

// like TF2's cl_showpos: the eye (camera) position, view angles (pitch + is down) and speed
const showPosV = new THREE.Vector3();
function showPos() {
  if (!SET.showFps && !SET.showPos) { if ($('info').textContent) $('info').textContent = ''; return; }
  const c = camera.position, f = showPosV.set(0, 0, -1).applyQuaternion(camera.quaternion);
  const yaw = Math.hypot(f.x, f.y) > 1e-4 ? Math.atan2(f.y, f.x) / DEG : ((S.yaw + 180) % 360 + 360) % 360 - 180;
  const pitch = -Math.asin(Math.max(-1, Math.min(1, f.z))) / DEG;
  const n = (x) => (Math.abs(x) < 0.005 ? 0 : x).toFixed(2);
  const res = Q().auto ? ` ×${renderer.getPixelRatio().toFixed(1)}` : '';
  const pos = `pos:  ${n(c.x)} ${n(c.y)} ${n(c.z)}\nang:  ${n(pitch)} ${n(yaw)} 0.00\nvel:  ${n(S.mode === 'walk' ? S.vel.length() : 0)}`;
  $('info').textContent = (SET.showFps ? `${fps} fps${res}` : '') + (SET.showFps && SET.showPos ? '\n' : '') + (SET.showPos ? pos : '');
}

// ---------------------------------------------------------------- model animation
// pose every animated prop whose sequence or frame changed since it was last drawn
function updateAnims() {
  const es = S.ents;
  if (!es || !S.propObjs) return;
  if (!S.skinned || S.skinned.of !== S.propObjs) { S.skinned = S.propObjs.map((o, i) => (o.userData.skin ? i : -1)).filter((i) => i >= 0); S.skinned.of = S.propObjs; }
  for (const i of S.skinned) {
    const o = S.propObjs[i], p = es.props[i];
    if (!p.seq || !o.visible) continue;
    const a = S.map.models[p.modelIndex].anim, s = a.seqs[p.seq.index];
    let t = es.animTime(p);
    if (!s.loop) t = Math.min(t, seqDuration(a, p.seq.index));
    const key = p.seq.index + ':' + (s.frames > 1 ? t.toFixed(3) : 0);
    if (o.userData.animKey === key) continue;
    o.userData.animKey = key;
    for (const m of (S.marks || []).filter((x) => x.parent && x.parent.parent === o && x.parent !== S.group)) dropMark(m); // marks do not bend with a model that starts to move
    const pose = poseAt(a, p.seq.index, t, o.userData.pose);
    o.userData.pose = pose; if (o.userData.bones) bendProp(o, pose);
    for (const { me, geo, bent } of o.userData.skin) {
      if (bent) { const q = ballsBox(me.balls = me.balls || boneBalls(me), pose), s = geo.boundingSphere; s.center.set((q[0] + q[3]) / 2, (q[1] + q[4]) / 2, (q[2] + q[5]) / 2); s.radius = Math.hypot(q[3] - q[0], q[4] - q[1], q[5] - q[2]) / 2; continue; }
      if (geo.userData.posed === key) continue; // shared with another box, done
      geo.userData.posed = key;
      const pos = geo.attributes.position, nrm = geo.attributes.normal;
      if (me.weights) skinMesh(me, pose, pos.array, nrm.array);
      pos.needsUpdate = true; nrm.needsUpdate = true;
      geo.computeBoundingSphere();
    }
  }
}

// ---------------------------------------------------------------- the knife in hand (CS:S maps, viewmodel.js)
// Drawn over the finished picture with its own field of view, placed at the camera and lit by the light there.
// The mouse swings it only while the mouse is locked (PC); phones just see it.
var KNIFE = { data: null, job: null, obj: null, state: null, sway: null, btn: 0, t: 0, light: null, lightAt: null, log: [] };
const handsShown = () => SET.knife !== false; // off is the game's r_drawviewmodel 0: out of sight, but it still shoots and swings
const knifeOn = () => !!S.map && playing().hands === 'knife';
// a bundle from the bucket (gzipped there), kept in the browser's store for offline if maps are
// The crosshair of the game the map is played as (crosshair.js): TF2's follows the weapon in hand, and stays that of the last one in noclip.
// Without the picture (offline, not there): the plain cross
var CROSS = { mod: null, pic: undefined, now: '' };
const crossOwn = (g = playing().id) => CROSS.mod.usual(g, (SET.crossOf || {})[g]);
const crossMod = () => (CROSS.job = CROSS.job || import('./crosshair.js').then((m) => { CROSS.mod = m; }).catch((err) => { CROSS.job = null; console.warn('crosshair', err); }));
/** TF2's crosshairs to pick from (materials/vgui/crosshairs), once */
function crossPresets() {
  return (CROSS.presets = CROSS.presets || (async () => {
    await HOSTED.ready; const g = SET.fill !== false && HOSTED.mod && HOSTED.games.find((x) => x.id === 'tf'); if (!g) return; const [V, { decodeVtf }] = await Promise.all([import('./viewmodel.js'), import('./bsp.js')]);
    for (const [p, b] of V.readBundle(await fetchKept(g, 'cross/presets.bin.gz'))) CROSSED[p.split('/').pop().replace('.vtf', '')] = decodeVtf(b, 256); CROSS.now = ''; showCrossTab();
  })().catch((err) => { CROSS.presets = null; console.warn('crosshairs', err); }));
}
/** one crosshair on a canvas, as it is now or (still) at rest. -> false: its picture is not there yet */
function drawCross(c, g, o, env) {
  const M = CROSS.mod; if (g !== 'tf') { M.drawCs(c, g, o, env); return true; }
  if (o.shape) { const p = CROSSED[o.shape]; if (!p) { crossPresets(); return false; } M.drawPicture(c, p, [0, 0, p.w], 64 * o.scale / 32, [o.r, o.g, o.b], env.dpr); return true; } // 32 pixels to each side at 32 (CHudTFCrosshair::Paint)
  if (!CROSS.pic) { if (CROSS.pic === undefined) { CROSS.pic = null; loadCross().then(() => { CROSS.now = ''; showCrossTab(); }).catch((err) => console.warn('crosshair', err)); } return false; } M.drawTf(c, CROSS.pic, M.crossOf(env.cls, env.key), o, env.dpr); return true;
}
// the crosshair tab: rows made from crosshair.js FIELDS for the game picked
function setCrossOf(more) { const g = crossEdit; SET.crossOf = { ...SET.crossOf, [g]: { ...crossOwn(g), ...more } }; CROSS.now = ''; showCrossTab(); }
function showCrossTab() {
  if (!S.settingsOpen || setTab !== 'cross') return; if (!CROSS.mod) { crossMod().then(() => CROSS.mod && showCrossTab()); return; }
  crossEdit = crossEdit || playing().id; const g = crossEdit, M = CROSS.mod, o = crossOwn(g), box = $('crossRows'), dpr = window.devicePixelRatio || 1; for (const b of document.querySelectorAll('#setCrossGame [data-g]')) b.classList.toggle('on', b.dataset.g === g);
  const list = M.FIELDS[g].filter((f) => (FINE_POINTER || !f.gun)), up = list.filter((f) => !f.when || f.when(o)), key = g + up.map((f) => f.k).join() + Object.keys(CROSSED).length;
  if (box.dataset.key !== key) { // other rows than before
    const more = box.querySelector('details'), open = more && more.open; box.dataset.key = key; box.innerHTML = ''; let to = box;
    for (const f of up) {
      if (f.more && to === box) { to = document.createElement('details'); to.open = !!open; to.innerHTML = `<summary class="vg-note">${L('고급 (간격)', 'Advanced (gap)')}</summary>`; box.append(to); }
      const row = document.createElement('div'), name = L(f.ko, f.en); row.className = 'vg-row'; row.dataset.k = f.k; to.append(row);
      if (f.kind === 'check') { row.innerHTML = `<label class="vg-check"><input type="checkbox"><b></b><span>${name}</span></label>`; row.querySelector('input').onchange = (e) => setCrossOf({ [f.k]: e.target.checked }); }
      else if (f.kind === 'range') { row.innerHTML = `<label>${name}</label><div class="vg-slide"><input type="range" aria-label="${name}"><i class="ticks"></i></div><input type="number" aria-label="${name}">`; for (const i of row.querySelectorAll('input')) { i.min = f.min; i.max = f.max; i.step = f.step; i[i.type === 'range' ? 'oninput' : 'onchange'] = () => { const n = Number(i.value); if (Number.isFinite(n) && i.value !== '') setCrossOf({ [f.k]: Number(Math.min(f.max, Math.max(f.min, Math.round(n / f.step) * f.step)).toFixed(2)) }); else showCrossTab(); }; } }
      else if (f.pics) { row.innerHTML = `<label>${name}</label><div class="cross-pics"></div>`; for (const v of f.of) { const b = document.createElement('button'); b.dataset.v = v; b.title = v || L('무기마다 다른 원작 모양', 'The game\'s own, by weapon'); if (v && CROSSED[v]) { const c = document.createElement('canvas'), p = CROSSED[v]; M.drawPicture(c, p, [0, 0, p.w], 40, [230, 230, 230], dpr); b.append(c); } else b.textContent = v ? v.replace('crosshair', '') : L('무기별', 'By weapon'); b.onclick = () => setCrossOf({ [f.k]: v }); row.lastElementChild.append(b); } if (!Object.keys(CROSSED).length) crossPresets(); }
      else { row.innerHTML = `<label>${name}</label><div class="vg-seg">${f.of.map(([v, ko, en]) => `<button data-v="${v}">${L(ko, en)}</button>`).join('')}</div>`; for (const b of row.querySelectorAll('button')) b.onclick = () => setCrossOf({ [f.k]: Number(b.dataset.v) }); }
    }
    if (g === 'csgo') { const row = document.createElement('div'); row.className = 'vg-row'; row.innerHTML = `<label>${L('공유 코드', 'Share code')}</label><div class="cross-code"><input type="text" id="crossCode" placeholder="CSGO-xxxxx-xxxxx-xxxxx-xxxxx-xxxxx" autocomplete="off" spellcheck="false"><button id="crossUse">${L('적용', 'Apply')}</button><button id="crossCopy">${L('복사', 'Copy')}</button></div>`; box.append(row);
      $('crossUse').onclick = () => { const got = M.fromCode($('crossCode').value); if (got) { setCrossOf(got); $('crossNote').textContent = L('코드의 조준선을 적용했습니다.', 'Applied.'); } else $('crossNote').textContent = L('글옵의 조준선 코드가 아닙니다. 요즘 CS2에서 만든 코드는 형식이 달라 쓸 수 없습니다.', 'Not a CS:GO crosshair code. Codes made in today\'s CS2 are of another kind.'); };
      $('crossCopy').onclick = async () => { const c = M.toCode(crossOwn('csgo')); $('crossCode').value = c; try { await navigator.clipboard.writeText(c); $('crossNote').textContent = L('코드를 복사했습니다.', 'Copied.'); } catch { $('crossCode').select(); } }; }
  }
  for (const row of box.querySelectorAll('[data-k]')) { const v = o[row.dataset.k]; for (const i of row.querySelectorAll('input')) if (i.type === 'checkbox') i.checked = !!v; else i.value = v; for (const b of row.querySelectorAll('[data-v]')) b.classList.toggle('on', b.dataset.v === String(v)); }
  const env = { w: innerWidth, h: innerHeight, dpr, cls: (S.P && S.P.cls.id) || 'scout', key: 1 }; for (const c of document.querySelectorAll('#crossShow canvas')) c.style.visibility = SET.cross !== 'off' && drawCross(c, g, o, env) ? '' : 'hidden'; // at its real size
}
function updateCross() {
  const el = $('cross'), gun = csGunUp(), off = SET.cross === 'off' || (ZOOM.on && (!!ARMS.hud || csHands())) || (!!gun && !ARMS.state.spec.cross), /* the scope has its own lines */ cs = playing().cross !== 'weapon', key = ARMS.state ? ARMS.state.key : ARMS.key || (FINE_POINTER ? 1 : 3), dpr = window.devicePixelRatio || 1;
  const id = playing().id, o = CROSS.mod && crossOwn(id), strays = gun && !off ? ARMS.state.stray * innerHeight / 2 / Math.tan(camera.fov * DEG / 2) : 0; // as far as the shots stray
  const gap = gun && !off ? Math.max(1, Math.round(Math.max(ARMS.state.spec.cross * innerHeight / 1200, o && o.dynamic === false ? 0 : strays))) : 0, spread = Math.round(strays * dpr);
  const want = off ? 'off' : cs ? `${gap} ${spread} ${id} ${innerWidth} ${innerHeight} ${dpr}` : `tf ${S.P.cls.id} ${key} ${dpr} ${CROSS.pic ? 1 : 0}`;
  if (want === CROSS.now) return;
  if (!CROSS.mod) { crossMod(); return; }
  CROSS.now = want; el.style.display = off ? 'none' : '';
  if (off) return;
  el.classList.toggle('plain', !drawCross(el.firstElementChild, id, o || crossOwn(id), { w: innerWidth, h: innerHeight, dpr, wide: gap, spread, own: (gun && ARMS.state.spec.cross) || 4, cls: S.P.cls.id, key }));
}
async function loadCross() {
  const file = CROSS.mod.CROSS_FILE; let u = null;
  await HOSTED.ready;
  if (SET.fill !== false && HOSTED.mod) {
    const g = HOSTED.games.find((x) => x.id === 'tf'), st = HOSTED.store, key = 'cross/crosshairs.vtf';
    if (g) {
      try { const r = await fetch(g.base + key); if (r.ok) { u = new Uint8Array(await r.arrayBuffer()); if (st && hostedKeep()) st.putKept(key, u).catch(() => {}); } } catch {}
      if (!u && st) u = await st.getKept(key).catch(() => null);
    }
  }
  if (!u && GAME.game === 'tf' && gameList().length) { const e = (await openVpks(gameList())).get(file); if (e) u = await e.read(); }
  if (u) CROSS.pic = (await import('./bsp.js')).decodeVtf(u, 256);
}
async function fetchKept(g, file) {
  const st = g.store, key = '#' + file; let gz = null;
  try { const r = await fetch(g.base + file, { cache: 'no-cache' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); gz = new Uint8Array(await r.arrayBuffer()); if (st && hostedKeep()) st.putKept(key, gz).catch(() => {}); }
  catch (err) { gz = st ? await st.getKept(key).catch(() => null) : null; if (!gz) throw err; }
  return HOSTED.mod.gunzipBytes(gz);
}
async function loadKnife() {
  if (!knifeOn() || KNIFE.data || KNIFE.job) return;
  KNIFE.job = (async () => {
    const V = await import('./viewmodel.js');
    let files = null;
    await HOSTED.ready;
    if (SET.fill !== false && HOSTED.mod) {
      const g = HOSTED.games.find((x) => x.id === 'css');
      if (g) try {
        files = V.readBundle(await fetchKept(g, V.KNIFE_FILE));
      } catch (err) { console.warn('knife', err); }
    }
    if (!files && GAME.game === 'css' && gameList().length) {
      const fs = await openVpks(gameList()); files = new Map();
      for (const p of V.KNIFE_PATHS) { const e = fs.get(p); if (e) files.set(p, await e.read()); }
      if (!files.has(V.KNIFE_PATHS[0])) files = null;
    }
    if (files) KNIFE.data = { V, ...V.buildKnife(files), bufs: new Map() };
  })().catch((err) => console.warn('knife', err)).finally(() => { KNIFE.job = null; });
}
const knifeScene = new THREE.Scene(), knifeCam = new THREE.PerspectiveCamera(50, 1, 0.5, 200);
function knifeObject() {
  const K = KNIFE.data;
  const texs = K.textures.map((t) => {
    const tex = new THREE.DataTexture(t.data, t.w, t.h, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true; tex.needsUpdate = true;
    return tex;
  });
  const obj = makeProp({ models: [K.model] }, { modelIndex: 0, cube: 0, origin: [0, 0, 0], angles: [0, 0, 0], light: new Array(18).fill(0.4), dlights: new Array(24).fill(0) }, { texs, cubes: [new THREE.CubeTexture()] }, new Map());
  obj.traverse((o) => { o.frustumCulled = false; });
  knifeScene.add(obj);
  return obj;
}
const lightTrace = (a, b) => { // how far light gets from a to b through the world's brushes
  const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
  S.world.query([0, 1, 2].map((k) => Math.min(a[k], b[k])), [0, 1, 2].map((k) => Math.max(a[k], b[k])), (br) => { if (br.k !== 'clip' && !(br.flags & 8)) clipBoxToBrush(br, a, b, [0, 0, 0], tr); });
  return tr.fraction;
};
// H: KNIFE or ARMS; u: the uniforms its materials share
function handLight(H, V, u, dt) {
  const p = camera.position;
  if (!H.lightAt || (H.t - H.lightT > 0.1 && p.distanceToSquared(H.lightAt) > 64)) {
    const first = !H.lightAt;
    H.lightAt = p.clone(); H.lightT = H.t;
    const vis = S.map.vis ? S.map.vis.tree : S.map.areas, l = S.map.kind === 'bsp' && V.eyeLight(S.map, vis, [p.x, p.y, p.z], lightTrace);
    if (l || first) H.light = l || { cube: DEFAULT_CUBE.flat(), dl: [] };
    if (first) H.snap = true;
    const spots = S.map.cubeSpots || [], c = spots[nearestCube(spots, [p.x, p.y, p.z])];
    H.near = c; if (!c || first) H.mirror = null;
    if (c && c.cube >= 0) H.mirror = S.cubeTex[c.cube];
    else if (c && c.raw) {
      const raw = c.raw, into = S.cubeTex; c.raw = null; // the one seen last stays until this is unpacked
      import('./bsp.js').then(async (B) => { const l = B.cubeLevels(await B.unpackZip(raw)); if (l.length && into === S.cubeTex) { c.cube = into.push(cubeTexture(l)) - 1; if (H.near === c) H.mirror = into[c.cube]; } }).catch((err) => console.warn('cube map', err));
    }
  }
  // it fades over about a tenth of a second instead of jumping
  const L = H.light, a = H.snap ? 1 : 1 - Math.exp(-dt * 12); H.snap = false;
  u.cube.value.forEach((v, f) => v.lerp(new THREE.Vector3(L.cube[f * 3], L.cube[f * 3 + 1], L.cube[f * 3 + 2]), a));
  for (let k = 0; k < 4; k++) {
    const d = L.dl[k];
    if (d) u.dlDir.value[k].fromArray(d.dir);
    u.dlCol.value[k].lerp(d ? new THREE.Vector3(...d.col) : new THREE.Vector3(), a);
  }
}
// shiny weapons mirror the cube map nearest to the player, and nothing on a map without any
function handMirror(H, scene) {
  scene.traverse((o) => {
    const u = o.material && o.material.uniforms; if (!u || !u.envCube) return;
    u.envTint.own = u.envTint.own || u.envTint.value.clone();
    u.envCube.value = H.mirror || null;
    if (H.mirror) u.envTint.value.copy(u.envTint.own); else u.envTint.value.set(0, 0, 0);
  });
}
// does a swing from the eye along f meet something solid within reach? (MASK_SOLID: player clips do not count, loose props do)
// the other team's spawn walls stop only players (func_respawnroom.cpp ShouldCollide)
const swingPast = () => new Set(S.ents.bodies.flatMap((b, i) => (b.teamBlock && !b.solid ? [i] : [])));
function swingTrace(from, to, h) {
  const tr = moveEnv.trace([from[0], from[1], from[2] - h[2]], [to[0], to[1], to[2] - h[2]], h, swingPast(), true);
  const mn = [0, 1, 2].map((k) => Math.min(from[k], to[k]) - h[k]), mx = [0, 1, 2].map((k) => Math.max(from[k], to[k]) + h[k]);
  for (const it of S.phys ? S.phys.items : S.map.loose || []) { // these are no walls (moveEnv does not know them)
    if (!it.hit || it.dead || S.ents.props[it.prop].visible === false) continue;
    const R = it.R, local = (p) => { const d = p.map((x, k) => x - it.o[k]); return [0, 1, 2].map((k) => R[k] * d[0] + R[3 + k] * d[1] + R[6 + k] * d[2]); };
    it.solid = it.solid || it.hulls.map((q) => ({ planes: q.planes, min: [0, 1, 2].map((k) => Math.min(...q.points.map((x) => x[k]))), max: [0, 1, 2].map((k) => Math.max(...q.points.map((x) => x[k]))), surf: it.surf }));
    if (it.wmin && [0, 1, 2].some((k) => mx[k] < it.wmin[k] || mn[k] > it.wmax[k])) continue;
    const was = tr.normal, a = local(from), b = local(to);
    for (const br of it.solid) clipBoxToBrush(br, a, b, h, tr, R);
    if (tr.normal !== was) { const n = tr.normal; tr.normal = [0, 1, 2].map((k) => R[k * 3] * n[0] + R[k * 3 + 1] * n[1] + R[k * 3 + 2] * n[2]); tr.item = it; tr.body = undefined; }
  }
  return tr;
}
// a bullet from the eye (CTFPlayer::FireBullet, MASK_SOLID): a piece at a time, as most stop soon -> what it met, as swingHits has it, or null
function bulletHit(p, d, range) {
  const none = [0, 0, 0], on = (l) => p.map((x, k) => x + d[k] * l);
  for (let a = 0; a < range; a += 512) {
    const b = Math.min(range, a + 512), from = on(a), to = on(b), tr = swingTrace(from, to, none); if (tr.fraction >= 1) continue;
    const at = from.map((x, k) => x + (to[k] - x) * tr.fraction); if (tr.brush && tr.brush.sky) return null;
    return { body: tr.body, item: tr.item, dir: d, at, surf: surfaceOf(tr), mark: tr.brush ? { at, n: tr.normal, surf: surfaceOf(tr), model: !!tr.item || tr.brush.k === 'prop' } : null };
  }
  return null;
}
// what the guns in hand (guns.js) do to the world
const GUN_DOES = {
  shoot({ dirs, damage, range }) {
    const p = [S.pos.x, S.pos.y, S.pos.z + S.P.eye], v = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(camera.quaternion).toArray(), f = v(0, 0, -1), r = v(1, 0, 0), u = v(0, 1, 0);
    for (const [x, y] of dirs) {
      const d = f.map((c, k) => c + r[k] * x + u[k] * y), l = Math.hypot(...d), hit = bulletHit(p, d.map((c) => c / l), range);
      tracer(hit ? hit.at : p.map((c, k) => c + d[k] / l * range)); if (!hit) continue;
      if (!moveEnv.inWater(p) && moveEnv.inWater(hit.at)) { splash(p, hit.at); if (hit.body !== undefined) S.ents.hurt(hit.body, damage, 'bullet', hit.at); continue; } // into water: a splash, and no mark on what is under it (FireBullet)
      impact(hit, 'bullet'); if (hit.body !== undefined) S.ents.hurt(hit.body, damage, 'bullet', hit.at);
    }
    ARMS.shots = (ARMS.shots || 0) + 1; // for tests
  },
  launch(kind, damage, speed, middle) {
    const F = flyers(); if (!F) return; const v = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(camera.quaternion).toArray();
    F.fire(kind, { eye: [S.pos.x, S.pos.y, S.pos.z + S.P.eye], f: v(0, 0, -1), r: v(1, 0, 0), u: v(0, 1, 0), ducked: S.P.ducking, middle }, damage, speed); ARMS.shots = (ARMS.shots || 0) + 1;
  },
  has: (kind) => kind === 'flame' ? !!(FIRE.mod && FX.defs && FX.defs.has('new_flame') && ARMS.more && ARMS.more.has(ARMS.A.FLAME_PCF)) : !!(ARMS.more && ARMS.A && ARMS.more.has(ARMS.A.FLYERS[kind] + '.mdl')), // until its files are in the bucket it is only held
  detonate: () => (FLY.list ? FLY.list.detonate() : null),
  punch(deg) { S.P.punchUp = (S.P.punchUp || 0) + deg; },
  zoom(on) { ZOOM.on = on; },
  jumping: () => !!S.P.jumping,
  // the flamethrower (flame.js)
  flame: (what) => flameLight(what),
  burn() { if (!FIRE.list) FIRE.list = new FIRE.mod.Flames({ trace: swingTrace, water: moveEnv.inWater }); FIRE.list.add(eyeLook(), S.vel.toArray()); ARMS.shots = (ARMS.shots || 0) + 1; },
  blast() { FIRE.blast = true; },
  blocked() { const l = eyeLook(), t = swingTrace(l.eye, FIRE.mod.flameFrom(l), [0, 0, 0]), b = t.body !== undefined && S.ents.bodies[t.body]; return t.fraction < 1 && !(b && (S.ents.ents[b.ent] || {}).cls === 'func_breakable'); },
  under: () => S.P.water >= 3,
  fired() { FX.fired = true; }, // a shot: what is seen of it, once it is known where the muzzle is (gunFx)
};
// the flamethrower: its points (flame.js), the fire on them, its sounds. what: 'fire', 'pilot' (the small flame that is always on) or null
var FIRE = { mod: null, list: null, on: null, all: [], what: null, blast: false, wet: false, src: [] };
const eyeLook = () => { const v = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(camera.quaternion).toArray(); return { eye: [S.pos.x, S.pos.y, S.pos.z + S.P.eye], f: v(0, 0, -1), r: v(1, 0, 0), u: v(0, 1, 0) }; };
async function loadFlame(A, g) { // its files go in with those of the other guns
  if (!ARMS.more || !g || !A.FLAME_FILE) return; const M = ARMS.more;
  if (!M.has(A.FLAME_PCF)) { const f = await fetchKept(g, A.FLAME_FILE).then((u8) => ARMS.V0.readBundle(u8)).catch(() => null); if (!f) return; for (const [k, v] of f) if (!M.has(k)) M.set(k, v); }
  FIRE.mod = FIRE.mod || await import('./flame.js');
  if (FX.defs && FX.files === M && !FX.defs.has('new_flame')) { for (const [k, v] of (await import('./pcf.js')).parsePcf(M.get(A.FLAME_PCF))) if (!FX.defs.has(k)) FX.defs.set(k, v); FX.of = null; }
}
function flameLight(what) {
  if (what === FIRE.what) return; const was = FIRE.what; FIRE.what = what; for (const x of FIRE.src) try { x.stop(); } catch {} FIRE.src = [];
  if (was === 'fire' && ARMS.A) armSound('weapon_flamethrower.winddown');
  const play = (name, loop, from, to, secs) => { // CSoundEnvelopeController: the start fades out while the loop comes in, over 3.5 s
    const s = ARMS.A && ARMS.A.SOUNDS[name], w = s && s.waves[0], u8 = w && ARMS.more && ARMS.more.get(w); ARMS.log.push(name); if (!u8 || !audioCtx || snd('volume') <= 0) return;
    if (!ARMS.bufs.has(w)) ARMS.bufs.set(w, audioCtx.decodeAudioData(u8.slice().buffer).catch((err) => { console.warn('weapon sound', w, err); return null; }));
    ARMS.bufs.get(w).then((buf) => {
      if (!buf || FIRE.what !== what) return; const src = audioCtx.createBufferSource(), gain = audioCtx.createGain(), v = fxVolume('Shots') * s.vol, t = audioCtx.currentTime; src.buffer = buf; src.loop = loop;
      gain.gain.setValueAtTime(from * v, t); if (secs) gain.gain.linearRampToValueAtTime(to * v, t + secs); src.connect(gain).connect(audioCtx.bus); src.start(); FIRE.src.push(src);
    });
  };
  if (what === 'fire') { play('weapon_flamethrower.fire', false, 1, 0, 3.5); play('weapon_flamethrower.fireloop', true, 0, 1, 3.5); } else if (what === 'pilot') play('weapon_flamethrower.pilotloop', true, 1, 1, 0);
}
// the fire comes out of the muzzle as it is seen (or where the flames start, with the hands hidden) and follows the points
function flameFx() {
  if (!FIRE.mod || !FX.defs) return; const L = FIRE.list, wet = S.P.water >= 3, on = FIRE.what === 'fire'; if (L) L.place(Math.min(1, S.acc / TICK));
  if (FIRE.on && (!on || FIRE.wet !== wet)) { FIRE.on.stop(); FIRE.on = null; } if (!on && !FIRE.all.length) return;
  let cp = spotAt('muzzle'); if (!cp) { const l = eyeLook(); cp = FX.P.lookingAt(FIRE.mod.flameFrom(l), l.f); } cp.newest = L && L.newest && !L.newest.dead ? L.newest : null;
  if (on && !FIRE.on && (wet || cp.newest)) { FIRE.wet = wet; FIRE.on = new FX.P.System(FX.defs, wet ? ARMS.A.FLAME_FX.wet : ARMS.A.FLAME_FX.fire, cp, fxEnv); FIRE.all.push(FIRE.on); FX.list.push(FIRE.on); }
  FIRE.all = FIRE.all.filter((s) => !s.done); for (const s of FIRE.all) s.move(cp);
}
// rockets, grenades, stickies and syringes on their way (projectiles.js)
var FLY = { list: null, objs: new Map(), models: {}, geos: new Map(), n: 0, mod: null, log: [] };
function flyers() {
  if (FLY.list || !FLY.mod) return FLY.list;
  const trace = (a, b, h) => { const t = swingTrace(a, b, h); t.sky = !!(t.brush && t.brush.sky); return t; };
  const met = (t, at) => ({ body: t.body, item: t.item, dir: [0, 0, -1], at, surf: surfaceOf(t), mark: t.brush ? { at, n: t.normal, surf: surfaceOf(t), model: !!t.item || t.brush.k === 'prop' } : null });
  return (FLY.list = new FLY.mod.Projectiles({ trace, near: flyNear, surf: surfaceOf,
    sound: (name, at, volume) => flySound(name, at, 74, volume),
    barred: (at) => S.ents.noGrenades(at, S.team), blink: (at) => { if (FX.I && FX.files.has('materials/' + FX.I.BLINK)) FX.list.push(FX.I.blink(at, fxEnv)); },
    explode: (x) => {
      FLY.log.push([x.kind, x.at.map(Math.round), x.damage]); if (x.original) flySound('weapon_quakerpg.explode', x.at, 95); else flySound(x.kind === 'rocket' ? 'baseexplosioneffect.sound' : 'weapon_grenade_pipebomb.explode', x.at, 95, 1, true); // The Original's is on CHAN_STATIC: nothing cuts it
      if (x.hit && !x.trace.sky) impact(met(x.trace, x.hit), 'scorch');
      const B = ARMS.A.BOOMS, up = Math.max(...x.n.map(Math.abs)) >= 0.05, wet = moveEnv.inWater(x.at); fxPlay(B[wet ? up ? 'wetWall' : 'wet' : up ? 'wall' : 'air'], x.at, up ? x.n : [1, 0, 0]); // TFExplosionCallback
      S.ents.blast(x.at, x.damage, x.radius, (a, b) => { const t = trace(a, b, [0, 0, 0]); return t.fraction < 1 ? { body: t.body, at: a.map((c, k) => c + (b[k] - c) * t.fraction) } : null; });
      selfBlast(x);
    },
    ready: (p) => { const fx = fxPlay(ARMS.A.READY[S.team === 3 ? 1 : 0], p.pos, [1, 0, 0]); if (fx) fx.on = p; },
    stick: (p, t) => { const h = met(t, p.pos.slice()); impact(h, 'bullet'); if (t.body !== undefined) S.ents.hurt(t.body, p.damage, 'bullet', p.pos); },
    gone: (p) => { const fx = FX.on.get(p.id); if (fx) { fx.stop(); FX.on.delete(p.id); } const o = FLY.objs.get(p.id); if (o) { o.removeFromParent(); for (const m of o.children) m.material.dispose(); FLY.objs.delete(p.id); } } }));
}
// what a point can meet in a box, for the many short looks a tumbling grenade takes (tumble.js): as swingTrace has it, gathered once
function flyNear(mn, mx) {
  const walls = [], out = (b) => [0, 1, 2].some((k) => mx[k] <= b.wmin[k] || mn[k] >= b.wmax[k]), none = [0, 0, 0];
  S.world.query(mn, mx, (br) => { if (br.k !== 'clip' && !(br.flags & 2)) walls.push(br); }); // 2: ground the mapper let loose things through
  const past = swingPast(); let moving = false; S.ents.bodies.forEach((b, i) => { if (!S.ents.blocks(b) || past.has(i) || out(b)) past.add(i); else moving = true; });
  if ((S.phys ? S.phys.items : S.map.loose || []).some((it) => it.hit && !it.dead && !(it.wmin && out(it)))) return (a, b) => swingTrace(a, b, none);
  if (!walls.length && !moving) return null;
  return (a, b) => { const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false }; for (const br of walls) clipBoxToBrush(br, a, b, none, tr); if (moving) S.ents.traceBodies(a, b, none, tr, past); return tr; };
}
// one: every explosion sounds from the world on CHAN_WEAPON (TFExplosionCallback, game_sounds_weapons.txt), a single channel: the next one there
// cuts the last, so eight stickies at once are as loud as one
function flySound(name, at, level, volume = 1, one = false) {
  const s = ARMS.A && ARMS.A.SOUNDS[name]; if (!s || (!ARMS.more && !csHands())) return; const p = s.pitch || [100, 100], from = ARMS.more && s.waves.some((x) => ARMS.more.has(x)) ? ARMS.more : ARMS.set && ARMS.set.files, w = from ? s.waves.filter((x) => from.has(x)) : []; if (!w.length) return;
  playMaterial({ wave: w[Math.floor(Math.random() * w.length)], volume: s.vol * volume, pitch: p[0] + Math.random() * (p[1] - p[0]), level, at }, from, ARMS.moreBufs || (ARMS.moreBufs = new Map()), 'Shots', FLY.log, one ? FLY.channel || (FLY.channel = { turn: 0, src: null }) : null);
}
function clearFlyers(kind) { if (FLY.list) FLY.list.clear(kind); if (!kind) { if (ARMS.nades) ARMS.nades.clear(); ARMS.nades = null; if (CSF.blind || CSF.ring) unblind(); FLY.list = null; FLY.n = 0; FX.list = []; FX.wait = []; FX.shots = []; FX.on.clear(); FX.vm = []; if (FIRE.list) FIRE.list.clear(); FIRE.on = null; FIRE.all = []; FX.steady = FX.stream = null; clearShells(); } }
// particle systems (particles.js moves them, fxdraw.js draws them): the trails of what flies, explosions. list: those alive; on: the trail of each thing
var FX = { I: null, wait: [], shots: [], streaks: [], fired: false, brass: false, shells: [], count: 0, vm: [], muzzle: null, steady: null, stream: null, dt: 0, P: null, defs: null, draw: null, list: [], on: new Map(), n: 0, of: null };
async function loadFx(A, files) {
  if (!files || (FX.defs && FX.files === files) || !(A.FX_FILES || []).every((f) => files.has(f))) return;
  try {
    const [M, P, D] = await Promise.all([import('./pcf.js'), import('./particles.js'), import('./fxdraw.js')]), defs = new Map();
    for (const f of A.FX_FILES || []) for (const [k, v] of M.parsePcf(files.get(f))) defs.set(k, v);
    if (A.FX_MORE && files.has(A.FX_MORE)) for (const [k, v] of M.parsePcf(files.get(A.FX_MORE))) if (/^water_(bullet)?splash01/.test(k)) defs.set(k, v);
    if (files.has('materials/effects/blood.vmt')) FX.I = await import('./impacts.js'); // dust and sparks
    if (FX.draw) { FX.draw.dispose(); FX.draw = null; } FX.of = null; Object.assign(FX, { P, D, defs, files });
  } catch (err) { console.warn('particles', err); }
}
// debris against the map's walls
const fxEnv = { ray(a, b) {
  const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false }, none = [0, 0, 0];
  S.world.query([0, 1, 2].map((k) => Math.min(a[k], b[k])), [0, 1, 2].map((k) => Math.max(a[k], b[k])), (br) => { if (br.k !== 'clip') clipBoxToBrush(br, a, b, none, tr); }); return tr;
}, frames: (m, q) => (FX.draw ? FX.draw.frames(m, q) : 0), eye: () => camera.position.toArray() };
function fxPlay(name, pos, f) {
  if (!FX.defs) return null; const s = new FX.P.System(FX.defs, name, FX.P.lookingAt(pos, f), fxEnv); FX.list.push(s); return s;
}
function moveFx(dt) {
  FX.dt = dt;
  if (!FX.defs || S.paused) return; moveShells(dt); flameFx(); for (const s of FX.list) if (s.on) s.move(FX.P.lookingAt(s.on.pos, [1, 0, 0])); for (const s of FX.list) s.step(dt); if (FX.list.length) FX.list = FX.list.filter((s) => !s.done);
}
// dust, flecks and sparks off what is hit (impacts.js). Sparks fly at once; dust waits for the color of the wall there, which is read out of the next picture
// before any effect is drawn on it (the game asks its map for the texture's color and the light: GetColorForSurface)
function fly(hit, letter) {
  const n = hit.mark.n, o = { letter, at: hit.at, n, dir: hit.dir };
  if (FX.I.sparks(letter)) FX.list.push(...FX.I.burst(letter, o.at, n, o.dir, null, fxEnv)); else if (FX.I.takesColor(letter) && FX.wait.length < 64) FX.wait.push(o);
}
function dustColors() {
  const l = FX.wait; if (!l.length) return; FX.wait = []; const w = CC.rt.width, h = CC.rt.height, v = new THREE.Vector3(), B = Math.max(8, Math.round(h / 24));
  const px = l.map((o) => { v.set(...o.at).project(camera); return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 ? [(v.x + 1) / 2 * w, (v.y + 1) / 2 * h] : null; }), on = px.filter(Boolean); if (!on.length) return; // out of sight
  const c = on[0], x0 = Math.max(0, Math.floor(Math.max(c[0] - 160, Math.min(...on.map((p) => p[0])) - B))), y0 = Math.max(0, Math.floor(Math.max(c[1] - 160, Math.min(...on.map((p) => p[1])) - B)));
  const W = Math.min(w - x0, Math.ceil(Math.min(c[0] + 160, Math.max(...on.map((p) => p[0])) + B)) - x0), H = Math.min(h - y0, Math.ceil(Math.min(c[1] + 160, Math.max(...on.map((p) => p[1])) + B)) - y0), buf = new Uint8Array(W * H * 4), S0 = S.map, e = uniforms.expo.value.x || 1;
  renderer.readRenderTargetPixelsAsync(CC.rt, x0, y0, W, H, buf).then(() => {
    if (S.map !== S0 || !FX.I) return;
    l.forEach((o, i) => {
      if (!px[i]) return; const cx = Math.round(px[i][0] - x0), cy = Math.round(px[i][1] - y0), seen = [];
      for (let y = Math.max(0, cy - B); y <= Math.min(H - 1, cy + B); y += 2) for (let x = Math.max(0, cx - B); x <= Math.min(W - 1, cx + B); x += 2) { const a = (y * W + x) * 4; seen.push([buf[a] + buf[a + 1] + buf[a + 2], a]); }
      // the brighter part of what is there: the bullet holes just made are in the picture too, and dark
      seen.sort((a, b) => b[0] - a[0]); const top = seen.slice(seen.length >> 4, Math.max(1 + (seen.length >> 4), seen.length >> 2)); if (!top.length) return;
      FX.list.push(...FX.I.burst(o.letter, o.at, o.n, o.dir, [0, 1, 2].map((c) => Math.min(1, top.reduce((n, [, a]) => n + buf[a + c], 0) / top.length / 255 / e ** (1 / 2.2))), fxEnv)); // how bright the picture is comes on top again as it is drawn
    });
  }).catch((err) => console.warn('dust', err));
}
// where a bullet goes into water (ImpactWaterTrace, TFSplashCallbackHelper)
function splash(from, to) {
  const n = ARMS.A.SPLASH[S.P.cls.id === 'heavy' && ARMS.state.key === 1 ? 1 : 0]; if (!FX.defs || !FX.defs.has(n)) return;
  let a = 0, b = 1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (moveEnv.inWater(from.map((x, k) => x + (to[k] - x) * m))) b = m; else a = m; }
  FX.list.push(new FX.P.System(FX.defs, n, { pos: from.map((x, k) => x + (to[k] - x) * b), f: [1, 0, 0], l: [0, 1, 0], u: [0, 0, 1] }, fxEnv));
}
const gunFlash = () => (FX.defs && ARMS.state && ARMS.state.gun && ARMS.A.FLASH && ARMS.A.FLASH[ARMS.set.cls] ? ARMS.A.FLASH[ARMS.set.cls][ARMS.state.key] : null);
// what a bullet leaves in the air. The bullet itself goes from the eye; what is seen starts at the muzzle, four to the right and half a unit down
// (CTFPlayer::FireBullet puts the muzzle in vecStart, ParticleTracerCallback the rest). It waits for the hands of this frame
function tracer(to) { const g = gunFlash(); if (g && g.tracer && FX.count++ % g.every === 0) FX.shots.push(to); }
function sendTracers(muzzle) {
  const l = FX.shots, g = gunFlash(); if (!l.length) return; FX.shots = []; if (!g || !g.tracer) return;
  const r = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).toArray(), at = muzzle || [S.pos.x, S.pos.y, S.pos.z + S.P.eye], from = at.map((x, k) => x + r[k] * 4 - (k === 2 ? 0.5 : 0));
  for (const to of l) { const d = to.map((x, i) => x - from[i]), n = Math.hypot(...d) || 1; FX.list.push(new FX.P.System(FX.defs, g.tracer[S.team === 3 ? 1 : 0], { ...FX.P.lookingAt(from, d.map((x) => x / n)), end: to }, fxEnv)); }
}
// flashes and shells of the gun in hand. spots: the matrices in the world of its muzzle and of where shells come out, or null when no gun is seen. What
// hangs on them is kept as the eye sees it, so that it stays there as one turns. The hands are drawn with another field of view than the map: moved so
// that it is at the same place of the picture (FormatViewModelAttachment)
function gunFx(spots) {
  const cs = csGunUp() ? ARMS.state.spec : null, g = spots && (cs ? {} : gunFlash()), fired = FX.fired, brass = FX.brass; FX.fired = FX.brass = false;
  if (!g) { FX.spots = null; for (const k of ['steady', 'stream']) if (FX[k]) { FX[k].stop(); FX[k] = null; } return; }
  const k = Math.tan(camera.fov * DEG / 2) / Math.tan(knifeCam.fov * DEG / 2), back = new THREE.Matrix4().compose(camera.position, camera.quaternion, FX_ONE).invert(), on = g.constant && ARMS.state.gun.state === 'fire';
  FX.spots = Object.fromEntries(Object.entries(spots).map(([n, m]) => { if (!m) return [n, null]; const e = m.clone().premultiply(back); e.elements[12] *= k; e.elements[13] *= k; return [n, e]; }));
  const play = (n, spot) => { const cp = spotAt(spot); if (!cp) return null; const s = new FX.P.System(FX.defs, n, cp, fxEnv); s.spot = spot; FX.vm.push(s); return s; };
  for (const [key, name, spot] of [['steady', g.constant && g.muzzle, 'muzzle'], ['stream', g.stream, 'brass']]) if (on && name && !FX[key]) FX[key] = play(name, spot); else if (!on && FX[key]) { FX[key].stop(); FX[key] = null; }
  if (cs) {
    if (goMap()) { const st = ARMS.state, from = FX.defs && (spotAt('muzzle') || { pos: [S.pos.x, S.pos.y, S.pos.z + S.P.eye] }); for (const [n, to] of FX.streaks.splice(0)) if (from) { const d = to.map((x, i) => x - from.pos[i]), l = Math.hypot(...d) || 1; FX.list.push(new FX.P.System(FX.defs, n, { ...FX.P.lookingAt(from.pos, d.map((x) => x / l)), end: to }, fxEnv)); } if (fired && FX.defs) play(cs.flash[st.gun.quiet && cs.flash[1] ? 1 : 0], 'muzzle'); if (brass) { const at = spotAt('brass'); if (at) throwShell('cs_' + ARMS.A.casingOf(cs).replace('shell_', ''), at, 100); } return; }
    if (fired && FX.defs && spotAt('muzzle')) for (const b of ARMS.A.flash(cs, fxEnv, () => new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).toArray())) { b.move(spotAt('muzzle')); b.spot = 'muzzle'; FX.vm.push(b); }
    if (brass) { const at = spotAt('brass'); if (at) throwShell('cs_' + cs.shell[0], at, cs.shell[1]); } return;
  }
  if (FIRE.blast) { FIRE.blast = false; if (g.flame) play(ARMS.A.FLAME_FX.blast, 'muzzle'); }
  if (!g.constant && fired && g.muzzle) play(g.muzzle, 'muzzle');
  if (brass && g.brass) { const at = spotAt('brass'); if (at) throwShell(g.brass, at); }
}
const FX_ONE = new THREE.Vector3(1, 1, 1);
function spotAt(n) { const m = FX.spots && FX.spots[n]; if (!m) return null; const e = new THREE.Matrix4().compose(camera.position, camera.quaternion, FX_ONE).multiply(m).elements; return { pos: [e[12], e[13], e[14]], f: [e[0], e[1], e[2]], l: [e[4], e[5], e[6]], u: [e[8], e[9], e[10]] }; }
// a spent shell (TF_EjectBrassCallback, C_LocalTempEntity::Frame): thrown out, falls, loses half its speed at every knock, lies for ten seconds, fades in two
function throwShell(kind, at, cs = 0) { // cs: how fast Counter-Strike's is thrown (CTempEnts::CSEjectBrass)
  const r = (a, b) => a + Math.random() * (b - a), v = [r(130, 180), r(-30, 30), r(-30, 30)], d = at.u.map((x) => -x);
  const s = { kind, pos: at.pos, vel: [0, 1, 2].map((k) => at.f[k] * v[0] + at.l[k] * v[1] + at.u[k] * v[2]), ang: [-Math.asin(Math.max(-1, Math.min(1, d[2]))) / DEG, Math.atan2(d[1], d[0]) / DEG, 0], turn: [r(-512, 511), r(-255, 255), r(-255, 255)], age: 0, still: false };
  if (cs) { const q = cs * r(1.2, 2.8), up = r(-10, 10), side = r(-20, 20), f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); s.vel = [0, 1, 2].map((k) => at.f[k] * q + at.u[k] * up + at.l[k] * side + S.vel.getComponent(k)); s.ang = [-Math.asin(Math.max(-1, Math.min(1, f.z))) / DEG, Math.atan2(f.y, f.x) / DEG, 0]; s.turn = [r(-256, 256), r(-256, 256), 0]; s.light = 0.4; s.sound = 'bounce.shell'; }
  const K = s.of = crowdOf(FX.kinds = FX.kinds || new Map(), s, 256); if (!K) return;
  s.row = K.next++ % K.rows; s.m = new THREE.Matrix4(); s.gone = 0; lightRow(K, s.row, s.pos); FX.shells.push(s);
}
// Things of one kind (spent shells, stand-ins and their guns) are drawn in one go: each on its own, a gun held down had over a hundred draws lying about, ten stand-ins seventy.
// Where each is and how faded comes with it (own: its row, how far gone); the light it stands in and its bones are rows of two pictures
const rowed = (v) => v.replace('void main() {', 'attribute vec2 own; flat varying int vRow; varying float vGone; void main() { vRow = int(own.x + 0.5); vGone = own.y; mat4 at = modelMatrix * instanceMatrix;').replace(/mat3\(modelMatrix\) \* /g, 'mat3(at) * ').replace(/(?<!at = )modelMatrix \* (?!instanceMatrix)/g, 'at * ').replace(/ivec2\((\d), b\)/g, 'ivec2(b * 3 + $1, vRow)');
const rowedFragment = () => armFragment.replace(/uniform float gone;[^\n]*/, 'flat varying int vRow; varying float vGone; uniform highp sampler2D lit; float gone;').replace('uniform vec3 cube[6]; uniform vec3 dlDir[4]; uniform vec3 dlCol[4];', 'vec3 cube[6]; vec3 dlDir[4]; vec3 dlCol[4];').replace('void main() {', 'void main() { gone = vGone; for (int i = 0; i < 6; i++) cube[i] = texelFetch(lit, ivec2(i, vRow), 0).xyz; for (int i = 0; i < 4; i++) { dlDir[i] = texelFetch(lit, ivec2(6 + i, vRow), 0).xyz; dlCol[i] = texelFetch(lit, ivec2(10 + i, vRow), 0).xyz; }');
const rowPicture = (w, h) => new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType);
/** all: a Map of these; s: { kind, pos }, as for flyer; rows: how many at once; bones: how many bones the model has */
function crowdOf(all, s, rows, bones = 0) {
  const key = s.kind + S.team; if (all.has(key)) return all.get(key);
  const K = { rows, next: 0, lit: rowPicture(14, rows), bones: bones ? rowPicture(bones * 3, rows) : null, sets: [] }, o = flyer({ kind: s.kind, pos: s.pos, bones: K.bones }); if (!o) return null; o.removeFromParent();
  for (const fading of bones ? [false] : [false, true]) for (const m of o.children) { // those that lie there, and those that fade away
    const g = new THREE.BufferGeometry(), G = m.geometry; for (const k of ['position', 'normal', 'uv', ...(bones ? ['bw', 'bi'] : [])]) g.setAttribute(k, new THREE.BufferAttribute(G.attributes[k].array, G.attributes[k].itemSize)); g.setIndex(new THREE.BufferAttribute(G.index.array, 1));
    const own = new THREE.InstancedBufferAttribute(new Float32Array(rows * 2).fill(-1), 2); own.setUsage(THREE.DynamicDrawUsage); g.setAttribute('own', own);
    const u = { ...m.material.uniforms, lit: { value: K.lit } }; for (const k of ['gone', 'cube', 'dlDir', 'dlCol']) delete u[k];
    const mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ vertexShader: rowed(bones ? boneVertex : armVertex), fragmentShader: rowedFragment(), side: m.material.side, transparent: fading || m.material.transparent, uniforms: u }), rows);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.boundingSphere = new THREE.Sphere(); scene.add(mesh); K.sets.push({ mesh, own, fading });
  }
  for (const m of o.children) m.material.dispose(); all.set(key, K); return K;
}
function lightRow(K, row, pos) {
  const V = ARMS.V, L = (S.map.kind === 'bsp' && V.eyeLight(S.map, S.map.vis ? S.map.vis.tree : S.map.areas, pos, lightTrace)) || { cube: DEFAULT_CUBE.flat(), dl: [] }, put = (i, v) => K.lit.image.data.set(v, (row * 14 + i) * 4);
  for (let f = 0; f < 6; f++) put(f, L.cube.slice(f * 3, f * 3 + 3)); for (let k = 0; k < 4; k++) { put(6 + k, L.dl[k] ? L.dl[k].dir : [0, 0, 1]); put(10 + k, L.dl[k] ? L.dl[k].col : [0, 0, 0]); } K.lit.needsUpdate = true;
}
// where they are now, for the card: only what moved, fades or took another's place. list: each { of, row, m, gone, shown: nothing of it has changed since }
function showCrowds(all, list) {
  for (const K of all ? all.values() : []) for (const { mesh, own, fading } of K.sets) {
    let n = 0, moved = false; const A = mesh.instanceMatrix.array, B = own.array;
    for (const s of list) { if (s.of !== K || s.gone > 0 !== fading || n >= K.rows) continue; if (!s.shown || fading || B[n * 2] !== s.row) { moved = true; A.set(s.m.elements, n * 16); B[n * 2] = s.row; B[n * 2 + 1] = s.gone; } n++; }
    mesh.count = n; mesh.visible = n > 0; if (!moved) continue;
    for (const [a, k] of [[mesh.instanceMatrix, 16], [own, 2]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; }
  }
}
function dropCrowds(all) { for (const K of all ? all.values() : []) { K.lit.dispose(); if (K.bones) K.bones.dispose(); for (const { mesh } of K.sets) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); } } if (all) all.clear(); }
function clearShells() { FX.shells = []; dropCrowds(FX.kinds); }
function moveShells(dt) {
  if (!FX.shells.length) return;
  for (const s of FX.shells) {
    const g = -dt * 800 * (s.light || 1);
    s.age += dt;
    if (!s.still) {
      const to = s.pos.map((x, k) => x + s.vel[k] * dt), t = fxEnv.ray(s.pos, to); s.ang = s.ang.map((x, k) => x + s.turn[k] * dt);
      if (t.fraction < 1) {
        if (s.sound && (Math.abs(s.vel[2]) >= 200 || Math.random() < 0.25)) flySound(s.sound, s.pos, 75, Math.min(1, Math.abs(s.vel[2]) / 350)); // the first knock, then one in four (CTempEnts::PlaySound)
        const n = t.normal, c = s.vel[0] * n[0] + s.vel[1] * n[1] + s.vel[2] * n[2]; s.pos = s.pos.map((x, k) => x + (to[k] - x) * t.fraction + n[k] * 0.03);
        if (n[2] > 0.9 && s.vel[2] <= 0 && s.vel[2] >= g * 3) { s.still = true; s.ang = [0, s.ang[1] * 0.9, 0]; } else { s.vel = s.vel.map((x, k) => (x - 2 * c * n[k]) * 0.5); s.ang = [s.ang[0] * 0.9, -s.ang[1] * 0.9, s.ang[2] * 0.9]; }
      } else { s.pos = to; s.vel[2] += g; }
      s.m.copy(angleMatrix4(s.ang)); s.m.setPosition(...s.pos);
    }
    if (s.age > 10) s.gone = Math.min(1, (s.age - 10) * 0.5);
  }
  FX.shells = FX.shells.filter((s) => s.age < 12); showCrowds(FX.kinds, FX.shells); for (const s of FX.shells) s.shown = s.still;
}
// one's own explosion throws one (projectiles.js blastPush). Nobody has any health here, so it does not hurt
function selfBlast(x) {
  if (S.mode !== 'walk') return; const o = [S.pos.x, S.pos.y, S.pos.z], b = FLY.mod.blastPush(x.kind, x.at, { pos: o, half: hullOf(S.P), ducking: S.P.ducking, onGround: S.P.onGround, wet: S.P.water > 0, soldier: S.P.cls.id === 'soldier' }); if (!b) return;
  if (moveEnv.trace(x.at, [o[0], o[1], o[2] + S.P.eye], [0, 0, 0], swingPast(), true).fraction < 1) return; // the explosion has to see the eyes
  S.vel.x += b.push[0]; S.vel.y += b.push[1]; S.vel.z += b.push[2]; S.P.airDucks = 0; S.P.punchUp = b.punch; FX.pushed = { force: Math.round(b.force), damage: Math.round(b.damage), vel: S.vel.toArray().map(Math.round) }; // for tests
}
// over the map and its water, under the hands. Only with a picture whose depth can be read, as every PC's is
function drawFx() {
  FX.n = 0; if (!FX.defs || !ARMS.A || !CC.hold || !CC.rt.depthTexture) return;
  if (FX.of !== renderer) { // ahead of the first shot
    if (FX.draw) FX.draw.dispose(); FX.draw = new FX.D.FxDraw(FX.files, uniforms.expo); FX.of = renderer; const names = new Set(), add = (n) => { const d = FX.defs.get(n.toLowerCase()); if (d.renderers.length) names.add(d.material); d.children.forEach((c) => add(c.name)); };
    ARMS.A.FX_USED.forEach(add); if (ARMS.A.FLAME_FX) for (const n of Object.values(ARMS.A.FLAME_FX)) if (FX.defs.has(n)) add(n); if (FX.I) { FX.I.IMPACT_MATS.forEach((m) => names.add(m)); for (const n of ARMS.A.SPLASH) if (FX.defs.has(n)) add(n); } FX.draw.warm(renderer, camera, [...names]);
  }
  if (FX.vm.length && !S.paused) { for (const s of FX.vm) { const cp = spotAt(s.spot); if (cp) s.move(cp); s.step(FX.dt); } FX.vm = FX.vm.filter((s) => !s.done); }
  if (FX.wait.length) { settle(false); dustColors(); }
  if (!FX.list.length && !FX.vm.length) return;
  // the furthest effect first
  const c = camera.position, far = (s) => (s.cp.pos[0] - c.x) ** 2 + (s.cp.pos[1] - c.y) ** 2 + (s.cp.pos[2] - c.z) ** 2, l = FX.list.concat(FX.vm).sort((a, b) => far(b) - far(a));
  if ((FX.n = FX.draw.fill(l.flatMap((s) => [...s.all()]), camera)) && FX.draw.part) { FX.draw.only(CC.rt); settle(true); FX.draw.draw(renderer, camera, CC.rt); CC.rt.scissorTest = false; CC.rt.scissor.set(0, 0, CC.rt.width, CC.rt.height); CC.rt.samples = 4; renderer.setRenderTarget(CC.rt); CC.rt.samples = 0; } // only where the effects are: the whole of it at 1440p, every frame, was dear
}
// their models, out of the guns' bundle, lit as the thing in one's hands is, by the light where they are
function flyFiles(files) { if (FLY.of === files) return; clearShells(); dropCrowds(STAND.crowds); FLY.of = files; FLY.models = {}; FLY.set = { files, textures: [], texAt: new Map() }; for (const t of FLY.texs || []) t && t.dispose(); FLY.texs = []; for (const g of FLY.geos.values()) g.dispose(); FLY.geos = new Map(); }
function flyTex(i, clamp) { const T = FLY.texs = FLY.texs || [];  if (!(i >= 0)) return null; if (!T[i]) { const t = FLY.set.textures[i], x = T[i] = new THREE.DataTexture(t.data, t.w, t.h, THREE.RGBAFormat); x.wrapS = x.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; x.magFilter = THREE.LinearFilter; x.minFilter = clamp ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; x.generateMipmaps = !clamp; x.needsUpdate = true; } return T[i]; }
/** p.bones: a picture of bones that bend it (crowdOf) */
function flyer(p) {
  const A = ARMS.A, V = ARMS.V, files = csHands() ? ARMS.set && ARMS.set.files : ARMS.more; if (!A || !files || !A.FLYERS) return null;
  flyFiles(files);
  if (!(p.kind in FLY.models)) { const set = FLY.set; try { FLY.models[p.kind] = files.has(A.FLYERS[p.kind] + '.mdl') ? A.buildModel(A.FLYERS[p.kind], files, A.texturePath(set), false) : null; } catch (err) { console.warn('flyer', p.kind, err); FLY.models[p.kind] = null; } }
  const M = FLY.models[p.kind]; if (!M) return null;
  const tex = flyTex;
  const o = new THREE.Group(), vis = S.map.vis ? S.map.vis.tree : S.map.areas, L = (S.map.kind === 'bsp' && V.eyeLight(S.map, vis, p.pos, lightTrace)) || { cube: DEFAULT_CUBE.flat(), dl: [] }, row = S.team === 3 && M.skins.length > 1 ? 1 : 0; o.matrixAutoUpdate = false;
  for (const me of M.meshes) {
    const m = M.materials[(M.skins[row] || [])[me.texture] ?? me.texture] || { tex: -1 }; let geo = FLY.geos.get(me);
    if (!geo) { geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(me.positions, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(me.normals, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(me.uvs, 2)); geo.setIndex(new THREE.BufferAttribute(me.index, 1)); FLY.geos.set(me, geo); }
    if (p.bones && !geo.attributes.bw) { geo.setAttribute('bw', new THREE.BufferAttribute(me.weights, 3)); geo.setAttribute('bi', new THREE.BufferAttribute(me.bones, 3)); }
    const v = { map: tex(m.tex), bumpMap: tex(m.bump), expMap: tex(m.exponentTex), warpMap: tex(m.warp, true), pwarpMap: tex(m.phongWarp, true) };
    const q = { ...v, hasMap: !!v.map, hasBump: !!v.bumpMap, hasExp: !!v.expMap, hasWarp: !!v.warpMap, hasPwarp: !!v.pwarpMap, phong: !!m.phong, halfLambert: !!m.halflambert, maskInBase: !!m.maskInBase, invertMask: !!m.invertMask, albedoTint: !!m.albedoTint, rim: !!m.rim, rimMask: !!m.rimMask, translucent: !!m.translucent, additive: !!m.additive, alphaTest: !!m.alphatest,
      exponent: m.exponent ?? 5, exponentFactor: m.exponentFactor || 0, boost: m.boost ?? 1, albedoBoost: m.albedoBoost ?? 1, phongTint: new THREE.Vector3(...(m.phongTint || [1, 1, 1])), rimExponent: m.rimExponent ?? 4, rimBoost: m.rimBoost ?? 1, fresnel: new THREE.Vector3(...(m.fresnel || [0, 0.5, 1])),
      cube: [0, 1, 2, 3, 4, 5].map((f) => new THREE.Vector3(...L.cube.slice(f * 3, f * 3 + 3))), dlDir: [0, 1, 2, 3].map((k) => new THREE.Vector3(...(L.dl[k] ? L.dl[k].dir : [0, 0, 1]))), dlCol: [0, 1, 2, 3].map((k) => new THREE.Vector3(...(L.dl[k] ? L.dl[k].col : [0, 0, 0]))) };
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: p.bones ? boneVertex : armVertex, fragmentShader: armFragment, side: m.nocull ? THREE.DoubleSide : THREE.FrontSide, transparent: !!m.translucent, uniforms: { ...Object.fromEntries(Object.entries(q).map(([k, x]) => [k, { value: x }])), expo: uniforms.expo, gone: { value: 0 }, ...(p.bones && { bones: { value: p.bones } }) } })); mesh.frustumCulled = false; mesh.boundingSphere = new THREE.Sphere(); o.add(mesh);
  }
  scene.add(o); return o;
}
const FLY_Q = new THREE.Quaternion(), FLY_R = new THREE.Quaternion(), FLY_X = new THREE.Vector3(), FLY_Y = new THREE.Vector3(), FLY_Z = new THREE.Vector3();
function moveFlyers(dt) {
  moveFx(Math.min(0.1, dt)); const L = FLY.list; if (!L || S.paused) return; const T = TICK;
  if (S.mode !== 'walk') { FLY.acc = Math.min(0.1, (FLY.acc || 0) + dt); while (FLY.acc >= T) { FLY.acc -= T; L.tick(++FLY.n * T); } } // walking: gunTick has done it
  const part = S.mode === 'walk' ? S.acc : FLY.acc, a = Math.min(1, part / T), seen = L.time + part; // drawn between the last two ticks, as the eye is
  for (const p of L.list) {
    let o = FLY.objs.get(p.id); if (o === undefined) FLY.objs.set(p.id, (o = flyer(p))); if (!o) continue;
    o.visible = seen - p.born >= (p.kind === 'rocket' ? 0.2 : p.kind === 'syringe' ? 0 : 0.1); // not seen right after they left (CTFBaseRocket::DrawModel, CTFGrenadePipebombProjectile::DrawModel): a rocket's smoke is. A syringe is: what one sees there is the client's own (ClientsideProjectileCallback)
    FLY_X.fromArray(p.dir); FLY_Z.set(0, 0, 1); if (Math.abs(p.dir[2]) > 0.999) FLY_Z.set(1, 0, 0); FLY_Y.crossVectors(FLY_Z, FLY_X).normalize(); FLY_Z.crossVectors(FLY_X, FLY_Y);
    if (p.turn) o.matrix.makeRotationFromQuaternion(FLY_Q.fromArray(p.turnWas).slerp(FLY_R.fromArray(p.turn), a)); else o.matrix.makeBasis(FLY_X, FLY_Y, FLY_Z);
    // a rocket is drawn on its way from the moment it leaves: the tick it is held in (projectiles.js) is the server's and is not seen. So it is a tick ahead of the rules, up to what it will hit
    let at; if (p.kind === 'rocket') { if (p.aheadOf !== p.pos) { p.aheadOf = p.pos; const to = p.pos.map((x, k) => x + p.vel[k] * T); p.free = L.env.trace(p.pos, to, [0, 0, 0]).fraction; } at = p.pos.map((x, k) => x + p.vel[k] * T * Math.min(a, p.free)); }
    else at = p.pos.map((x, k) => p.prev[k] + (x - p.prev[k]) * a);
    o.matrix.setPosition(...at); o.matrixWorldNeedsUpdate = true;
    // its trail: a rocket's from the model's "trail", 9.64 behind its middle and looking back; the others' from the middle
    if (!FX.defs) continue; const back = p.kind === 'rocket', cp = FX.P.lookingAt(back ? at.map((x, k) => x - p.dir[k] * 9.64) : at, back ? p.dir.map((x) => -x) : p.dir); let fx = FX.on.get(p.id);
    if (!fx) FX.on.set(p.id, (fx = fxPlay(back && moveEnv.inWater(p.pos) ? ARMS.A.TRAIL_WET : ARMS.A.TRAILS[p.kind][S.team === 3 ? 1 : 0], cp.pos, cp.f))); else fx.move(cp);
  }
}
// the sniper's dot where the scope points (CSniperDot): 4 off what is hit but never seen further than 384, 2 across; a bright middle that grows with the charge
function sniperDot() {
  const gun = ZOOM.on && !csHands() && ARMS.state && ARMS.state.gun, file = ARMS.A && ARMS.A.DOT_FILES && ARMS.A.DOT_FILES[S.team === 3 ? 1 : 0]; let D = FLY.dot;
  if (!gun || gun.spec.kind !== 'rifle' || !ARMS.more || !ARMS.more.has(file)) { if (D) D.visible = false; return; }
  if (!D) {
    const one = new THREE.PlaneGeometry(1, 1);
    D = FLY.dot = new THREE.Mesh(one, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { map: { value: null }, off: { value: 1 }, strong: { value: 0.1 }, expo: uniforms.expo },
      vertexShader: 'uniform float off; varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * vec4(position.xy * 2.0, -off, 1.0); }', // always straight ahead
      fragmentShader: `uniform sampler2D map; uniform float strong; uniform vec3 expo; varying vec2 vQ;
        vec3 at(vec2 q) { vec4 t = texture2D(map, q + 0.5); return max(abs(q.x), abs(q.y)) > 0.5 ? vec3(0.0) : pow(t.rgb, vec3(2.2)) * t.a; }
        void main() { gl_FragColor = vec4(pow((at(vQ) * 0.5 + at(vQ / strong)) * expo.x, vec3(1.0 / 2.2)), 1.0); }` }));
    D.frustumCulled = false; D.renderOrder = 4; D.userData.mark = true;
  }
  if (D.parent !== scene) scene.add(D);
  if (FLY.dotFile !== file) { FLY.dotFile = file; const t = ARMS.A.texturePath({ files: ARMS.more, textures: (FLY.dotT = []), texAt: new Map() })(file) >= 0 && FLY.dotT[0]; if (!t) return; const x = new THREE.DataTexture(t.data, t.w, t.h, THREE.RGBAFormat); x.magFilter = x.minFilter = THREE.LinearFilter; x.needsUpdate = true; if (D.material.uniforms.map.value) D.material.uniforms.map.value.dispose(); D.material.uniforms.map.value = x; }
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), p = [S.pos.x, S.pos.y, S.pos.z + S.P.eye], t = swingTrace(p, [p[0] + f.x * 384, p[1] + f.y * 384, p[2] + f.z * 384], [0, 0, 0]);
  D.material.uniforms.off.value = Math.max(2, 384 * t.fraction - 4); D.material.uniforms.strong.value = Math.max(0.1, Math.min(1, gun.charge / 150)); D.visible = true;
}
/** what is carried (guns.js Ammo), for the class played; null: no guns here */
function ownAmmo() {
  if (!ARMS.guns || !armsOn() || goHands() || csHands()) return null;
  if (!ARMS.own || ARMS.own.cls !== S.P.cls.id) ARMS.own = new ARMS.guns.Ammo(S.P.cls.id, () => !!SET.endless);
  return ARMS.own;
}
// an ammo box within reach: taken only if something is missing. Without guns in hand (a phone, noclip): always, as it was
function wantsItem(p) { const own = p.item === 'ammopack' && FINE_POINTER ? ownAmmo() : null, e = own && S.ents.ents.find((x) => x.id === p.ent); return !e || own.take(/_(small|medium|full)$/.exec(e.cls)[1]); }
const swingHits = (f) => (reach, box) => {
  // from the eye itself: the camera may still be gliding up a stair
  const p = [S.pos.x, S.pos.y, S.pos.z + S.P.eye], d = [f.x, f.y, f.z], on = (l) => p.map((x, i) => x + d[i] * l), none = [0, 0, 0], end = (tr, to) => p.map((x, i) => x + (to[i] - x) * tr.fraction);
  let tr = swingTrace(p, on(reach), box || none); const st = STAND.list.length && nearStand(p, d, reach * tr.fraction, box); if (st) return { stand: st.c, group: st.group, at: on(st.near), dir: d }; if (tr.fraction >= 1) return null;
  let at = on(reach * tr.fraction), met = box ? null : tr;
  if (box && !tr.item && !(tr.brush && tr.brush.k === 'prop')) {
    // only the box touched the map: the nearest point of it, sought straight on and towards the corners of a crouching player's box
    // (tf_weaponbase.cpp FindHullIntersection). Counter-Strike: Source's own is not public; taken to be the same
    const far = on(reach * tr.fraction * 2), h = hullOf({ ...S.P, ducking: true }); let best = 1e6;
    for (const c of [null, ...[-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [0, 2].map((z) => [x * h[0], y * h[1], z * h[2]])))]) {
      const to = c ? far.map((x, k) => x + c[k]) : far, t = swingTrace(p, to, none); if (t.fraction >= 1) continue;
      const q = end(t, to), away = Math.hypot(...q.map((x, k) => x - p[k])); if (away < best) { best = away; met = tr = t; at = q; }
      if (!c) break;
    }
  } else if (box) {
    // a model: its mark is where the line of sight meets it a little further on (fx_impact.cpp Impact: 8 units, a tenth more)
    const to = on((reach * tr.fraction + 8) * 1.1), t = swingTrace(p, to, none); if (t.fraction < 1 && t.item === tr.item && t.body === tr.body) { met = t; at = end(t, to); }
  }
  return { body: tr.body, item: tr.item, dir: d, at, surf: surfaceOf(tr), mark: met && met.brush ? { at, n: met.normal, surf: surfaceOf(met), model: !!met.item || met.brush.k === 'prop' } : null };
};
// what a swing met takes its damage: glass, crates and walls made to break do, buttons made to be hit are pressed
function strike(hands) {
  const s = hands.struck; hands.struck = null; if (!s) return;
  if (s.hit.stand) { const c = s.hit.stand, y = c.yaw * DEG, l = Math.hypot(s.hit.dir[0], s.hit.dir[1]) || 1, K = STAND.kit, behind = (s.hit.dir[0] * Math.cos(y) + s.hit.dir[1] * Math.sin(y)) / l > K.back; hurtStand(c, 'knife', s.hit.group, s.stab ? K.stab[behind ? 1 : 0] : K.slash[behind ? 2 : s.quick ? 1 : 0], s.hit.at, s.hit.dir, s.stab ? 'stab' : 'slash'); return; }
  impact(s.hit, s.type === 'club' ? 'club' : 'slash');
  if (s.hit.body !== undefined) S.ents.hurt(s.hit.body, s.damage, s.type, s.hit.at);
  // Counter-Strike's knife: not public. As the public Half-Life 2: Deathmatch has it (takedamageinfo.cpp CalculateMeleeDamageForce): 75 kg pushed
  // 4 inches a second for each point of damage. Nothing moves in TF2 maps here (loadPhysics)
  if (s.hit.item && S.phys) S.phys.hit(s.hit.item, s.hit.at, s.hit.dir.map((x) => x * s.damage * 75 * 4));
}

// ---------------------------------------------------------------- the marks hits leave (marks.js)
var MARKS = { mod: null, data: {}, job: null, bufs: new Map(), log: [] };
function loadMarks() {
  const id = playing().id; if (MARKS.data[id] || MARKS.job || !['weapons', 'knife', 'go'].includes(playing().hands)) return;
  MARKS.job = (async () => {
    const [M, V] = await Promise.all([import('./marks.js'), import('./viewmodel.js')]); await HOSTED.ready;
    const g = SET.fill !== false && HOSTED.mod && HOSTED.games.find((x) => x.id === id); if (!g) return;
    const files = V.readBundle(await fetchKept(g, M.MARK_FILE)); MARKS.mod = M; MARKS.data[id] = { files, texs: new Map(), table: new M.MarkTable(JSON.parse(new TextDecoder().decode(files.get('marks.json')))) };
  })().catch((err) => console.warn('marks', err)).finally(() => { MARKS.job = null; });
}
const scorchFiles = () => [ARMS.more, ARMS.set && ARMS.set.files].find((f) => f && f.has('scorch.json')); // with TF2's guns or CS:S's grenades
function impact(hit, type) {
  const D = MARKS.data[playing().id]; if (!D) return;
  const e = hit.body !== undefined ? S.map.entities[S.map.bodies[hit.body].ent] : null;
  if (type === 'club' || type === 'bullet') {
    if (type === 'club' && e && Number(e.kv.teamnum) >= 2 && Number(e.kv.teamnum) === S.team) return; // nothing on one's own team's things (tf_weaponbase_melee.cpp)
    const s = D.table.sound(hit.surf), far = type === 'bullet' && Math.hypot(...hit.at.map((x, k) => x - camera.position.getComponent(k))) > 1024; // bullets further off are not heard (tf_fx_impacts.cpp)
    if (s && !far) playMaterial({ ...s, volume: s.volume * (type === 'bullet' ? 0.67 / 0.72 : 1), at: hit.at }, D.files, MARKS.bufs, 'Hit', MARKS.log);
    if (type === 'bullet' && !far && hit.mark && D.table.surf(hit.surf)[0] !== '-' && Math.random() < 0.3) flySound('bounce.shrapnel', hit.at, 75); // a ricochet now and then (ImpactCallback)
  }
  if (type !== 'scorch' && type !== 'slash' && hit.mark && FX.I && (playing().hands === 'weapons' || (csHands() && !goMap()))) fly(hit, D.table.surf(hit.surf)[0]);
  if (type === 'bullet' && goMap() && FX.defs && hit.mark && ARMS.A.impactOf) { const n = ARMS.A.impactOf(D.table.surf(hit.surf)[0]); if (n && FX.defs.has(n)) { const q = FX.P.lookingAt(hit.at, hit.mark.n); FX.list.push(new FX.P.System(FX.defs, n, { pos: q.pos, f: q.u.map((x) => -x), l: q.l, u: q.f }, fxEnv)); } } // these are made with their up away from the wall
  MARKS.last = { surf: hit.surf, mark: hit.mark && hit.mark.surf, body: hit.body, item: hit.item && hit.item.prop }; // for tests
  const t = performance.now(); if (hit.mark) addMark(hit.mark, type, e ? Number(e.kv.rendermode) || 0 : 0, hit, D); MARKS.ms = +(performance.now() - t).toFixed(1);
}
const markVertex = `
  attribute vec3 lit; varying vec2 vUv; varying vec3 vLit; varying vec3 vView; varying float vGone; attribute vec4 fade; uniform float fadeScale;
  void main() { vUv = uv; vLit = lit; vec4 w = modelMatrix * vec4(position, 1.0), mv = viewMatrix * w; vView = mv.xyz; vGone = fade.w > 0.0 && distance(cameraPosition, fade.xyz) > fade.w * fadeScale ? 1.0 : 0.0; gl_Position = projectionMatrix * mv; }`;
// DecalModulate: the picture times two over what is there, in fog towards the grey that changes nothing (decalmodulate_ps2x.fxc). The others are
// lit like the surface they are on: by the lightmap (lit.xy) or by the model's light
const markFragment = `
  uniform sampler2D map; uniform sampler2D lightmap; uniform int how; ${FOG_GLSL} varying vec2 vUv; varying vec3 vLit; varying float vGone;
  void main() {
    if (vGone > 0.5) discard;
    vec4 t = texture2D(map, vUv);
    if (how == 0) {
      float f = fogRange.z <= 0.0 ? 0.0 : clamp(min(fogRange.z, ((fogRange.w > 0.5 ? length(vView) : -vView.z) - fogRange.x) * fogRange.y), 0.0, 1.0);
      gl_FragColor = vec4(mix(t.rgb, vec3(0.5), pow(f, 0.8)), 1.0); return;
    }
    vec3 light = how == 1 ? pow(texture2D(lightmap, vLit.xy).rgb, vec3(2.2)) * 4.0 : pow(vLit * 2.0, vec3(2.2)), c = pow(t.rgb, vec3(2.2)) * light * expo.z * expo.x;
    gl_FragColor = vec4(withFog(pow(c / (1.0 + c * expo.y), vec3(1.0 / 2.2))), t.a);
  }`;
const markM = new THREE.Matrix4(), markV = new THREE.Vector3();
// is a thing of the map (a prop, a door) further from p than r? its ball is measured once, and moves with it
function farFrom(o, p, r) {
  let b = o.userData.ball; const M = o.matrixWorld; if (o.userData.bones) return false; // its own balls tell, as they are now
  if (!b) {
    const box = new THREE.Box3(), inv = new THREE.Matrix4().copy(M).invert(); let any = false;
    o.traverse((c) => { const g = c.geometry; if (!g || !g.attributes.position) return; if (c.isInstancedMesh || c.isBatchedMesh) { any = null; return; } if (!g.boundingBox) g.computeBoundingBox(); box.union(new THREE.Box3().copy(g.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld))); if (any === false) any = true; });
    b = o.userData.ball = any ? box.getBoundingSphere(new THREE.Sphere()) : { none: true }; if (o.userData.skin) b.radius *= 2; // it may stretch as it moves
  }
  if (b.none) return false; const c = markV.copy(b.center).applyMatrix4(M); return Math.hypot(c.x - p[0], c.y - p[1], c.z - p[2]) > b.radius * M.getMaxScaleOnAxis() + r;
}
function addMark(m, type, see, hit, D) {
  const M = MARKS.mod, R = type === 'scorch' ? 84 : type === 'blood' ? 23 : 13; // the largest picture's reach
  if (type === 'scorch' && !D.table.t.marks.Scorch && scorchFiles()) { const F = scorchFiles(); D.table.t.marks.Scorch = JSON.parse(new TextDecoder().decode(F.get('scorch.json'))); for (const [k, b] of F) if (k.startsWith('scorch/')) D.files.set(k, b); }
  // what is drawn there: the closest surface facing the same way
  const own = hit.item ? [S.propObjs[hit.item.prop]] : S.group.children; let best = null, of = m.model ? 16 : 1.5; // a model's collision is only roughly its shape: the mark goes on what is drawn behind it
  const parts = []; // [owner (what it stays on), mesh, kind, its triangles near]
  for (const top of own) {
    if (!top.visible || top.userData.spawn || top.userData.mark || top === S.sky) continue;
    if (!top.isMesh && farFrom(top, m.at, R)) continue;
    if (hit.body !== undefined && S.bodyObjs[hit.body] !== top && S.bodyObjs.includes(top)) continue;
    top.traverse((o) => {
      const u = o.isMesh && o.visible && !o.userData.mark && o.material.uniforms, G = o.geometry; if (!u || o.userData.sky3d || !G.attributes.position || o.material.polygonOffset) return;
      const kind = u.lightmap && G.attributes.uv2 ? 'world' : u.cube && G.attributes.normal ? 'prop' : G.attributes.vlight ? 'batch' : null; if (!kind || (m.model && kind === 'world')) return;
      markM.copy(o.matrixWorld).invert(); const p = markV.set(...m.at).applyMatrix4(markM).toArray(), n = markV.set(...m.n).transformDirection(markM).toArray(), b = G.boundingSphere;
      if (b && Math.hypot(p[0] - b.center.x, p[1] - b.center.y, p[2] - b.center.z) > b.radius + R) return;
      const part = { top: top.isMesh ? kind : top, holder: top.isMesh ? S.group : o, o, kind, p, n, tris: [] };
      M.near(o.userData.bent ? bentDots(o) : G.attributes.position.array, o.userData.pvs ? o.userData.pvs.all : G.index && G.index.array, p, R, (ix, tn, at) => {
        const face = tn[0] * n[0] + tn[1] * n[1] + tn[2] * n[2]; if (face < 0.3) return;
        part.tris.push([ix, tn, at]); const off = m.model ? M.through(p, n, tn, at) : face > 0.7 ? M.offBy(p, tn, at) : Infinity; if (off < of) { of = off; best = { part, n: tn, p: m.model ? p.map((x, k) => x - n[k] * off) : p }; }
      }, !!o.userData.pvs);
      if (part.tris.length) parts.push(part);
    });
  }
  if (!best) return;
  const { part, n, p } = best, world = part.kind === 'world', pic = D.table.pick(type, m.surf, see, !world); if (!pic) return;
  if (!D.texs.has(pic.file)) {
    const t = new THREE.DataTexture(D.files.get(pic.file), pic.pw, pic.ph, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; D.texs.set(pic.file, t);
  }
  const lights = [], fade = new THREE.Vector4();
  for (const q of parts) {
    if (q.top !== part.top || q.kind !== part.kind) continue;
    const A = q.o.geometry.attributes, u = q.o.material.uniforms;
    if (q === part && u.fadeR && u.fadeR.value.y > 0) fade.set(...new THREE.Vector3().setFromMatrixPosition(q.o.matrixWorld).toArray(), u.fadeR.value.y);
    if (q === part && A.fadeId) fade.fromArray(u.fadeTex.value.image.data, A.fadeId.array[q.tris[0][0][0]] * 8);
    for (const [ix, tn, at] of q.tris) lights.push(at.map((x, k) => [...x, ...(world ? [A.uv2.array[ix[k] * 2], A.uv2.array[ix[k] * 2 + 1], 0] : A.vlight ? [0, 1, 2].map((c) => A.vlight.array[ix[k] * 3 + c] / 255) : lightAlong(u, tn, q.o))]));
  }
  const { v, uv } = M.lay(lights, p, n, pic.w, pic.h); if (!v.length) return;
  const map = part.holder === S.group, lightmap = world ? part.o.material.uniforms.lightmap.value : null, how = !pic.lit ? 0 : world ? 1 : 2, mask = part.o.layers.mask === 1 << FAST_LAYER ? 1 : part.o.layers.mask === 1 << FAST_SKY ? 1 << SKY_LAYER : part.o.layers.mask;
  const mark = { file: pic.file, holder: part.holder, p, n, r: Math.max(pic.w, pic.h) / 2, body: hit.body }, key = [pic.file, how, lightmap ? lightmap.uuid : '', map ? 'map' + mask : part.holder.uuid].join('|');
  const list = S.marks = (S.marks || []).filter((x) => x.parent);
  // one over another: past the fourth the oldest goes, as the engine's r_decal_overlap_count has it (how it measures that is not public)
  const over = list.filter(({ userData: { mark: x } }) => x.holder === part.holder && Math.hypot(...x.p.map((c, k) => c - p[k])) < Math.min(x.r, mark.r) * 0.6);
  if (over.length > 3) dropMark(over[0]); else if (list.length >= M.MOST) dropMark(list[0]);
  const B = markBatch(key, part.holder, D.texs.get(pic.file), lightmap, how, mask), m1 = { userData: { mark }, parent: part.holder, batch: B, n: v.length, data: new Float32Array(v.length * 12) };
  v.forEach((c, i) => { m1.data.set(c.slice(0, 6), i * 12); m1.data[i * 12 + 6] = uv[i * 2]; m1.data[i * 12 + 7] = uv[i * 2 + 1]; m1.data[i * 12 + 8] = fade.x; m1.data[i * 12 + 9] = fade.y; m1.data[i * 12 + 10] = fade.z; m1.data[i * 12 + 11] = fade.w; });
  B.marks.push(m1); fillMarks(B, B.marks.length - 1); S.marks.push(m1);
}
// Marks of one picture on one thing are one mesh: two hundred of them drawn one by one took as long as the map itself
function markBatch(key, holder, map, lightmap, how, mask) {
  const all = S.markBatches = S.markBatches || new Map(); let B = all.get(key); if (B && B.mesh.parent) return B;
  const mat = new THREE.ShaderMaterial({ vertexShader: markVertex, fragmentShader: markFragment, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
    uniforms: { map: { value: map }, lightmap: { value: lightmap }, how: { value: how }, fogColor: uniforms.fogColor, expo: uniforms.expo, fogRange: uniforms.fogRange, fadeScale: uniforms.fadeScale } });
  if (!how) Object.assign(mat, { blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.renderOrder = 2.5; mesh.frustumCulled = false; mesh.userData.mark = true; mesh.layers.mask = mask; holder.add(mesh);
  B = { key, mesh, marks: [], room: 0, buf: null }; all.set(key, B); return B;
}
// the marks from this one on into the mesh; only what is new goes to the card
function fillMarks(B, from) {
  const G = B.mesh.geometry, total = B.marks.reduce((s, m) => s + m.n, 0);
  if (total > B.room) {
    B.room = Math.max(384, total * 2); B.buf = new THREE.InterleavedBuffer(new Float32Array(B.room * 12), 12); B.buf.setUsage(THREE.DynamicDrawUsage); G.dispose(); from = 0;
    for (const [k, size, at] of [['position', 3, 0], ['lit', 3, 3], ['uv', 2, 6], ['fade', 4, 8]]) G.setAttribute(k, new THREE.InterleavedBufferAttribute(B.buf, size, at));
  }
  let at = 0; B.marks.forEach((m, i) => { if (i >= from) B.buf.array.set(m.data, at * 12); at += m.n; }); const first = B.marks.slice(0, from).reduce((s, m) => s + m.n, 0);
  if (at > first) { B.buf.addUpdateRange(first * 12, (at - first) * 12); B.buf.needsUpdate = true; }
  G.setDrawRange(0, total); B.mesh.visible = total > 0;
}
function dropMark(m) {
  const B = m.batch, i = B.marks.indexOf(m); m.parent = null; if (i >= 0) { B.marks.splice(i, 1); fillMarks(B, i); }
  if (!B.marks.length) { B.mesh.removeFromParent(); B.mesh.geometry.dispose(); B.mesh.material.dispose(); if (S.markBatches) S.markBatches.delete(B.key); }
  const j = S.marks ? S.marks.indexOf(m) : -1; if (j >= 0) S.marks.splice(j, 1);
}
// a model's light on a side facing n (its own space), as the prop shader has it, kept as its square-root-like byte value
function lightAlong(u, n, o) {
  const w = markV.set(...n).transformDirection(o.matrixWorld).toArray(), q = w.map((x) => x * x), C = u.cube.value, l = ['x', 'y', 'z'].map((c) => q[0] * C[w[0] > 0 ? 0 : 1][c] + q[1] * C[w[1] > 0 ? 2 : 3][c] + q[2] * C[w[2] > 0 ? 4 : 5][c]);
  if (u.useDl.value) u.dlCol.value.forEach((c, i) => { const d = u.dlDir.value[i], k = Math.max(0, d.x * w[0] + d.y * w[1] + d.z * w[2]); l[0] += c.x * k; l[1] += c.y * k; l[2] += c.z * k; });
  return l.map((x) => Math.pow(Math.max(0, x), 1 / 2.2) / 2);
}
// glass broken pane by pane (entities.js _crack): the window's own triangles, cut to the panes still there
function cutPanes(obj, g) {
  if (!obj) return;
  obj.traverse((m) => {
    if (!m.isMesh) return;
    const whole = m.userData.whole = m.userData.whole || m.geometry, names = Object.keys(whole.attributes), at = names.map((n) => whole.attributes[n]), P = whole.attributes.position;
    const ix = whole.index ? whole.index.array : Array.from({ length: P.count }, (_, i) => i), out = names.map(() => []), pi = names.indexOf('position');
    const corner = (i) => at.map((a) => Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k]));
    const along = (v, d, size) => (d[0] * (v[pi][0] - g.o[0]) + d[1] * (v[pi][1] - g.o[1]) + d[2] * (v[pi][2] - g.o[2])) / size;
    const clip = (poly, f) => poly.flatMap((a, i) => { // keeps f >= 0
      const b = poly[(i + 1) % poly.length], x = f(a), y = f(b), r = x >= 0 ? [a] : [];
      if ((x >= 0) !== (y >= 0)) { const t = x / (x - y); r.push(a.map((c, n) => c.map((q, k) => q + (b[n][k] - q) * t))); }
      return r;
    });
    for (let t = 0; t + 2 < ix.length; t += 3) {
      const tri = [corner(ix[t]), corner(ix[t + 1]), corner(ix[t + 2])];
      for (let y = 0; y < g.nh; y++) for (let x = 0; x < g.nw; x++) {
        if (g.s[y * g.nw + x] === -1) continue;
        // the outermost panes keep what lies past the glass's stated corners
        let p = tri;
        if (x) p = clip(p, (v) => along(v, g.w, g.pw) - x); if (x < g.nw - 1) p = clip(p, (v) => x + 1 - along(v, g.w, g.pw));
        if (y) p = clip(p, (v) => along(v, g.h, g.ph) - y); if (y < g.nh - 1) p = clip(p, (v) => y + 1 - along(v, g.h, g.ph));
        for (let k = 1; k + 1 < p.length; k++) for (const v of [p[0], p[k], p[k + 1]]) v.forEach((c, n) => out[n].push(...c));
      }
    }
    if (m.geometry !== whole) m.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    names.forEach((n, i) => geo.setAttribute(n, new THREE.BufferAttribute(new at[i].array.constructor(out[i]), at[i].itemSize, at[i].normalized)));
    geo.computeBoundingSphere(); m.geometry = geo; m.visible = out[pi].length > 0;
  });
}
// the sounds of things breaking (game_sounds_physics.txt), one small bundle for both games
var BREAKS = { job: null, bufs: new Map(), log: [] };
const loadBreaks = () => BREAKS.job = BREAKS.job || (async () => {
  const [A, V] = await Promise.all([import('./weapons.js'), import('./viewmodel.js')]); await HOSTED.ready;
  const g = HOSTED.mod && HOSTED.games.find((x) => x.id === 'tf');
  return { A, files: g ? V.readBundle(await fetchKept(g, A.BREAK_FILE)) : new Map() };
})().catch((err) => { console.warn('break sounds', err); BREAKS.job = null; return null; });
async function breakSound(name) {
  BREAKS.log.push(name); if (BREAKS.log.length > 50) BREAKS.log.shift(); // for tests
  if (!audioCtx || snd('volume') <= 0) return;
  const b = await loadBreaks(), l = b && b.A.BREAKS[name]; if (!l) return;
  const w = l[Math.floor(Math.random() * l.length)], u8 = b.files.get(w), bufs = BREAKS.bufs;
  if (!bufs.has(w)) bufs.set(w, u8 ? audioCtx.decodeAudioData(u8.slice().buffer).catch(() => null) : Promise.resolve(null));
  const buf = await bufs.get(w); if (!buf) return;
  const src = audioCtx.createBufferSource(), gain = audioCtx.createGain();
  src.buffer = buf; src.playbackRate.value = Math.random() < 1 / 3 ? 1 : 0.95 + Math.random() * 0.34; const low = /[.](mat|computer)/.test(name) ? 0.75 : 0.85; gain.gain.value = fxVolume('Things') * (low + Math.random() * (1 - low)); // hit 0.75 to 1, broken 0.85 to 1 (func_break.cpp)
  src.connect(gain).connect(audioCtx.bus); src.start();
}
// loose props knocking against things (hits.js): the game's own sounds, out of one bundle fetched when a map has such props
var HITS = { data: null, game: null, job: null, bufs: new Map(), log: [] };
function loadHits() {
  const game = playing().id === 'csgo' ? 'csgo' : 'css'; // the same names are other sounds in CS:GO
  if (HITS.game !== game) Object.assign(HITS, { game, data: null, job: null, bufs: new Map() });
  if (HITS.data || HITS.job || snd('volume') <= 0) return;
  const job = HITS.job = (async () => {
    const [M, V] = await Promise.all([import('./hits.js'), import('./viewmodel.js')]); await HOSTED.ready;
    const g = SET.fill !== false && HOSTED.mod && HOSTED.games.find((x) => x.id === game); if (!g) return;
    const files = V.readBundle(await fetchKept(g, M.HIT_FILE)); if (HITS.game !== game) return; HITS.data = { files, hits: new M.Hits(JSON.parse(new TextDecoder().decode(files.get('hits.json')))) };
  })().catch((err) => console.warn('knock sounds', err)).finally(() => { if (HITS.job === job) HITS.job = null; });
}
function knockSounds(list, now) {
  if (!HITS.data) return;
  for (const s of HITS.data.hits.step(list, now)) {
    playMaterial(s, HITS.data.files, HITS.bufs, 'Things', HITS.log);
  }
}
// a material's sound { wave, volume, pitch, level, at } where it is made
function playMaterial(s, files, bufs, kind, log, channel = null) { // channel { turn, src }: only the newest sound there goes on
  log.push(`${s.wave.split('/').pop()} ${s.volume.toFixed(2)}`); if (log.length > 80) log.shift(); // for tests
  const d = s.at.map((x, k) => x - camera.position.getComponent(k)), far = Math.hypot(...d), g = s.volume * (s.go ? s.go * Math.max(0, Math.min(1, (600 - far) / 480)) : distGain(s.level, far)); // CS:GO: CS_update_physics, from 120 to 600 units
  if (!audioCtx || g * snd('volume') < 0.004) return;
  const u8 = files.get(s.wave), turn = channel ? ++channel.turn : 0;
  if (!bufs.has(s.wave)) bufs.set(s.wave, u8 ? audioCtx.decodeAudioData(u8.slice().buffer).catch(() => null) : Promise.resolve(null));
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), pan = far > 1 ? (d[0] * right.x + d[1] * right.y + d[2] * right.z) / far : 0;
  bufs.get(s.wave).then((buf) => {
    if (!buf || (channel && turn !== channel.turn)) return;
    if (channel && channel.src) try { channel.src.stop(); } catch {}
    const src = audioCtx.createBufferSource(), gain = audioCtx.createGain(), p = audioCtx.createStereoPanner ? audioCtx.createStereoPanner() : null;
    src.buffer = buf; src.playbackRate.value = Math.max(0.1, s.pitch / 100); gain.gain.value = g * fxVolume(kind);
    if (p) { p.pan.value = pan * 0.8; src.connect(gain).connect(p).connect(audioCtx.bus); } else src.connect(gain).connect(audioCtx.bus);
    src.start(); if (channel) channel.src = src;
  });
}
function drawKnife(dt) {
  if (csGunUp()) { KNIFE.state = null; return; }
  if (!KNIFE.data || !knifeOn() || S.mode !== 'walk' || S.picking) { if (KNIFE.state && S.mode !== 'walk') KNIFE.state = null; return; }
  const V = KNIFE.data.V, anim = KNIFE.data.model.anim;
  if (!KNIFE.obj) KNIFE.obj = knifeObject();
  KNIFE.t += dt;
  if (!KNIFE.state) { KNIFE.t = 0; KNIFE.state = new V.Knife(anim); KNIFE.sway = new V.Sway(); KNIFE.lightAt = null; }
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const play = !S.paused && !S.settingsOpen;
  KNIFE.state.update(KNIFE.t, play && !!(KNIFE.btn & 1 || KNIFE.tap), play && !!(KNIFE.btn & 2), swingHits(f)); strike(KNIFE.state);
  for (const e of KNIFE.state.events.splice(0)) knifeSound(e);
  if (!handsShown()) return;
  // pose
  const st = KNIFE.state, pose = KNIFE.pose = poseAt(anim, st.seq, KNIFE.t - st.at, KNIFE.pose);
  for (const { me, geo } of KNIFE.obj.userData.skin) {
    skinMesh(me, pose, geo.attributes.position.array, geo.attributes.normal.array);
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
  }
  // place: the camera's axes, then the bob's own turn and shift
  const b = KNIFE.sway.update(dt, Math.hypot(S.vel.x, S.vel.y), [f.x, f.y, f.z]);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), upv = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const m = new THREE.Matrix4().makeBasis(f, right.clone().negate(), upv).multiply(angleMatrix4([-b.v * 0.4, -b.l * 0.3, b.v * 0.5]));
  const at = camera.position.clone().addScaledVector(f, b.v * 0.1).addScaledVector(right, b.l * 0.8).add(new THREE.Vector3(...b.drag)); at.z += b.v * 0.1;
  KNIFE.obj.matrix.copy(m).setPosition(at); KNIFE.obj.matrixWorldNeedsUpdate = true;
  handLight(KNIFE, V, KNIFE.obj.children[0].material.uniforms, dt); handMirror(KNIFE, knifeScene);
  renderHands(knifeScene, V.KNIFE_FOV);
}
// over the finished picture, with its own field of view (fov: horizontal on a 4:3 screen)
function renderHands(scene, fov) {
  knifeCam.fov = 2 * Math.atan(Math.tan(fov * DEG / 2) * 3 / 4) / DEG; knifeCam.aspect = camera.aspect; knifeCam.updateProjectionMatrix();
  knifeCam.position.copy(camera.position); knifeCam.quaternion.copy(camera.quaternion);
  renderer.autoClear = false;
  renderer.clearDepth();
  renderer.render(scene, knifeCam);
  renderer.autoClear = true;
}
// 3, the game's knife slot: drawn anew, whatever it was doing
function drawKnifeAgain() { if (KNIFE.state && knifeOn() && S.mode === 'walk' && !S.picking) KNIFE.state.deploy(KNIFE.t); }
// the keys this viewer has beyond the usual moving ones, at the right of the screen. till: when they go (null: with H)
var KEYS = { on: false, till: null, due: false };
function showKeys(on, till = null) {
  KEYS.on = on; KEYS.till = on ? till : null;
  if (on) {
    const rows = [...(knifeOn() && !(csHands() && ARMS.set) ? [[L('클릭', 'Click'), L('베기 · 찌르기', 'Slash · stab')], ['3', L('칼 꺼내기', 'Draw the knife')]] : []),
      ...(!armsOn() ? [] : [[L('클릭', 'Click'), L('쏘기, 근접 무기 휘두르기', 'Shoot, swing the melee weapon')], [`1–${Math.max(3, ...(ARMS.set ? ARMS.set.slots.map((x) => x.key) : []))} · ${L('휠', 'wheel')}`, L('무기 바꾸기', 'Switch weapons')], ...((ARMS.guns || csHands()) && !goHands() ? [['R', L('재장전', 'Reload')]] : []), ...(csHands() ? [[L('우클릭', 'Right click'), L('조준경, 소음기, 점사', 'Scope, silencer, burst')], ['B', L('총 고르기 · 탄약', 'Guns and ammo')], ['4', L('수류탄', 'Grenades')], ['G', L('총 버리기', 'Drop the gun')], ['Q', L('바로 전 무기', 'Last weapon')], ['T', L('분신 세우기 · 길게: 지우기', 'Stand-in · hold: remove')]] : [])]),
      ...(S.P.cls.rules && S.P.cls.rules.walk ? [['Shift', L('조용히 걷기', 'Walk quietly')]] : []),
      ...(classList().length < 2 ? [] : [[',', L('병과 변경', 'Change class')]]),
      ['F', L('노클립', 'Noclip')], ['[ / ]', L('노클립 속도 -100 / +100', 'Noclip speed -100 / +100')], ['Y', L('다시 시작', 'Restart')], ['Z', L('체크포인트 저장', 'Save a checkpoint')], ['X', L('체크포인트로 가기', 'Back to the checkpoint')],
      ['E', L('사용', 'Use')], ['Tab', L('맵 정보', 'Map info')], ['Esc', L('메뉴', 'Menu')], ['H', L('이 안내 켜기 · 끄기', 'Show / hide this')]];
    $('keyHelp').innerHTML = rows.map(([k, v]) => `<b>${esc(k)}</b><span>${esc(v)}</span>`).join('');
  }
  $('keyHelp').classList.toggle('on', on);
}
function knifeSound(name) {
  KNIFE.log.push(name); if (KNIFE.log.length > 50) KNIFE.log.shift(); // for tests
  if (!audioCtx || snd('volume') <= 0) return;
  const { V, files, bufs } = KNIFE.data, s = V.KNIFE_SOUNDS[name], w = s.waves[Math.floor(Math.random() * s.waves.length)];
  if (!bufs.has(w)) bufs.set(w, files.has(w) ? audioCtx.decodeAudioData(files.get(w).slice().buffer).catch((err) => { console.warn('knife', w, err); return null; }) : Promise.resolve(null));
  const turn = KNIFE.turn = (KNIFE.turn || 0) + 1;
  bufs.get(w).then((buf) => {
    if (!buf || turn !== KNIFE.turn) return;
    if (KNIFE.src) try { KNIFE.src.stop(); } catch {} // one weapon sound at a time, like the game's channel
    const src = audioCtx.createBufferSource(), gain = audioCtx.createGain();
    src.buffer = buf; src.playbackRate.value = (s.pitch[0] + Math.random() * (s.pitch[1] - s.pitch[0])) / 100;
    gain.gain.value = fxVolume(name === 'deploy' ? 'Draw' : 'Hit') * 0.7;
    src.connect(gain).connect(audioCtx.bus); src.start(); KNIFE.src = src;
  });
}
if (FINE_POINTER) {
  addEventListener('wheel', (e) => { if (locked() && e.deltaY && armsReady()) ARMS.state.step(e.deltaY > 0 ? 1 : -1, ARMS.t); }, { passive: true });
  addEventListener('mousedown', (e) => { if (locked() && (e.button === 0 || e.button === 2)) { KNIFE.btn |= e.button ? 2 : 1; KNIFE.hit |= e.button ? 2 : 1; } });
  addEventListener('mouseup', (e) => { KNIFE.btn &= e.button === 2 ? ~2 : e.button === 0 ? ~1 : ~0; });
}

// ---------------------------------------------------------------- TF2's weapons in hand (weapons.js)
// Lit like the game's phong materials (public SDK, skin_ps20b): half-Lambert through the material's light warp, highlights
// and rim light. No cube-map reflections.
var ARMS = { set: null, job: null, state: null, sway: null, t: 0, key: 0, objs: new Map(), bufs: new Map(), log: [], u: null };
const armsOn = () => !!S.map && (['weapons', 'go'].includes(playing().hands) || csHands()) && !!S.P.cls.id;
// Counter-Strike: Source's guns (csguns.js), on a PC; its knife is KNIFE's
const csHands = () => FINE_POINTER && !!S.map && ['knife', 'go'].includes(playing().hands); // either Counter-Strike's guns
const goMap = () => playing().hands === 'go', csSet = () => !!ARMS.set && !!ARMS.set.cs;
const csGunUp = () => csHands() && !!ARMS.state && !!ARMS.state.gun && csSet();
const goHands = () => goMap() && !FINE_POINTER; // a phone: CS:GO's knife alone
const goMod = () => (goHands() ? ARMS.go : ARMS.cs && ARMS.cs.whoOf ? ARMS.cs : null);
const armsWho = () => (goMap() ? goMod() ? goMod().whoOf(mapBase(S.mapName || ''), S.team) : '' : S.P.cls.id); // a class, or a side's soldier
const armsReady = () => !!ARMS.state && armsOn() && S.mode === 'walk' && !S.picking && !S.paused && !S.settingsOpen;
const armsScene = new THREE.Scene();
const armVertex = `
  varying vec3 vN; varying vec2 vUv; varying vec3 vP; ${ENV_VERTEX}
  void main() { ${ENV_VERTEX_MAIN}
    vN = normalize(mat3(modelMatrix) * normal); vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
// a body whose bones come in a picture (three numbers' rows to a bone): the graphics card bends it, so that all of a kind share one model
const boneVertex = armVertex.replace('void main() {', `attribute vec3 bw; attribute vec3 bi; uniform highp sampler2D bones;
  void main() { mat3x4 B = mat3x4(0.0); float all = bw.x + bw.y + bw.z; for (int j = 0; j < 3; j++) { float w = all > 0.0 ? bw[j] / all : 0.0; if (w > 0.0) { int b = int(bi[j] + 0.5); B += w * mat3x4(texelFetch(bones, ivec2(0, b), 0), texelFetch(bones, ivec2(1, b), 0), texelFetch(bones, ivec2(2, b), 0)); } }
    vec3 sP = all > 0.0 ? vec4(position, 1.0) * B : position, sN = all > 0.0 ? vec4(normal, 0.0) * B : normal;`).replace(/(vec3 sP[^\n]*\n)([^]*)$/, (_, a, b) => a + b.replace(/\bposition\b/g, 'sP').replace(/\bnormal\b/g, 'sN'));
const armFragment = `
  uniform float gone; // 1: faded away (a spent shell)
  uniform sampler2D map, bumpMap, expMap, warpMap, pwarpMap; uniform bool hasMap, hasBump, hasExp, hasWarp, hasPwarp;
  uniform vec3 cube[6]; uniform vec3 dlDir[4]; uniform vec3 dlCol[4];
  uniform bool phong, halfLambert, maskInBase, invertMask, albedoTint, rim, rimMask, translucent, additive, alphaTest;
  uniform float exponent, exponentFactor, boost, rimExponent, rimBoost, albedoBoost; uniform vec3 fresnel, phongTint; uniform vec3 expo; ${ENV_FRAGMENT}
  varying vec3 vN; varying vec2 vUv; varying vec3 vP;
  vec3 amb(vec3 n) { vec3 q = n * n; return q.x * (n.x > 0.0 ? cube[0] : cube[1]) + q.y * (n.y > 0.0 ? cube[2] : cube[3]) + q.z * (n.z > 0.0 ? cube[4] : cube[5]); }
  void main() {
    vec4 t = hasMap ? texture2D(map, vUv) : vec4(0.45, 0.45, 0.45, 1.0);
    if (alphaTest && t.a < 0.5) discard;
    vec3 albedo = pow(t.rgb, vec3(2.2)), n = normalize(vN), eye = normalize(cameraPosition - vP);
    float mask = maskInBase ? t.a : 1.0;
    if (hasBump) {
      vec4 b = texture2D(bumpMap, vUv); vec3 d = b.xyz * 2.0 - 1.0; if (!maskInBase) mask = b.a;
      vec3 px = dFdx(vP), py = dFdy(vP); vec2 ux = dFdx(vUv), uy = dFdy(vUv);
      vec3 c1 = cross(py, n), c2 = cross(n, px), T = c1 * ux.x + c2 * uy.x, B = c1 * ux.y + c2 * uy.y;
      float k = max(dot(T, T), dot(B, B)); if (k > 0.0) n = normalize((T * d.x + B * d.y) / sqrt(k) + n * d.z);
    }
    if (invertMask) mask = 1.0 - mask;
    vec4 ex = hasExp ? texture2D(expMap, vUv) : vec4(1.0);
    float power = exponent >= 0.0 ? exponent : 1.0 + (exponentFactor > 0.0 ? exponentFactor : 149.0) * ex.r;
    float nv = clamp(dot(n, eye), 0.0, 1.0), f = (1.0 - nv) * (1.0 - nv);
    float fres = f > 0.5 ? mix(fresnel.y, fresnel.z, 2.0 * f - 1.0) : mix(fresnel.x, fresnel.y, 2.0 * f);
    vec3 r = reflect(-eye, n), light = amb(n), spec = vec3(0.0), rimL = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      if (dot(dlCol[i], vec3(1.0)) <= 0.0) continue;
      float nl = dot(n, dlDir[i]), h = halfLambert ? clamp(nl * 0.5 + 0.5, 0.0, 1.0) : clamp(nl, 0.0, 1.0);
      vec3 w = hasWarp ? 2.0 * pow(texture2D(warpMap, vec2(h, 0.5)).rgb, vec3(2.2)) : vec3(halfLambert ? h * h : h);
      light += dlCol[i] * w;
      if (phong) {
        float lr = clamp(dot(r, dlDir[i]), 0.0, 1.0), face = clamp(nl, 0.0, 1.0);
        vec3 s = vec3(pow(lr, power));
        if (hasPwarp) s *= pow(texture2D(pwarpMap, vec2(s.x, fres)).rgb, vec3(2.2));
        spec += s * face * dlCol[i]; rimL += pow(lr, rimExponent) * face * dlCol[i];
      }
    }
    vec3 c = albedo * light;
    if (phong) {
      vec3 tint = albedoTint ? mix(vec3(boost), (albedoBoost > 0.0 ? albedoBoost : boost) * albedo, ex.g) : vec3(boost) * phongTint;
      spec *= mask * tint * (hasPwarp ? 1.0 : fres);
      if (rim) {
        float m = (rimMask ? ex.a : 1.0) * f * f;
        spec = max(spec, rimL * m) + amb(eye) * rimBoost * clamp(m * n.z, 0.0, 1.0);
      }
      c += spec;
    }
    #ifdef ENVMAP
    c += mirrored(vUv, t.a, 0.0, vec3(1.0));
    #endif
    c *= expo.z * expo.x; c = pow(c / (1.0 + c * expo.y), vec3(1.0 / 2.2));
    gl_FragColor = vec4(c, (translucent ? t.a : 1.0) * (1.0 - gone));
  }`;
function loadArms(cls = armsWho()) {
  if (armsOn() && goHands() && !ARMS.go) { import('./goweapons.js').then((A) => { ARMS.go = A; loadArms(); }).catch((err) => console.warn('weapons', err)); return; }
  if (csHands() && (!ARMS.cs || !!ARMS.cs.whoOf !== goMap())) { const go = goMap(); Promise.all([import(go ? './goguns.js' : './csguns.js'), import('./csfloor.js'), import('./csgrenades.js')]).then(([A, F, N]) => { if (go !== goMap()) return; ARMS.cs = A; ARMS.csOwn = null; CSF.mod = F; CSF.nade = N; loadArms(); }).catch((err) => console.warn('weapons', err)); return; }
  const original = cls === 'soldier' && FINE_POINTER && SET.launcher === 'original' && !goHands() && !csHands(); // The Original in place of the soldier's usual launcher
  if (!armsOn() || (ARMS.set && ARMS.set.cls === cls && !!ARMS.set.original === original) || (ARMS.job && ARMS.job.cls === cls && ARMS.job.original === original)) return;
  const job = ARMS.job = { cls, original }; // another class picked meanwhile: this one is dropped
  (async () => {
    const [A, V] = await Promise.all([goHands() ? ARMS.go : csHands() ? ARMS.cs : import('./weapons.js'), import('./viewmodel.js')]), game = playing().id;
    if (!A.HANDS[cls]) return;
    await HOSTED.ready;
    const g = SET.fill !== false && HOSTED.mod && HOSTED.games.find((x) => x.id === game);
    let vpk = null;
    const files = await Promise.all((A.PARTS || (FINE_POINTER ? ['melee', 'guns', ...(original ? ['original'] : [])] : ['melee'])).map(async (part) => {
      if (g) try { return [part, V.readBundle(await fetchKept(g, A.bundleFile(cls, part)))]; } catch (err) { console.warn('weapons', err); }
      if (GAME.game !== game || !gameList().length) return null;
      const fs = await (vpk = vpk || openVpks(gameList()));
      return [part, await A.collect(cls, part, async (p) => { const e = fs.get(p); return e ? e.read() : null; })];
    }));
    if (ARMS.job !== job || files.some((x) => !x)) return;
    let set = null;
    for (const [part, f] of files) set = A.build(cls, part, f, set);
    if (!goHands() && !csHands() && FINE_POINTER) {
      ARMS.guns = await import('./guns.js'); FLY.mod = await import('./projectiles.js');
      if (g && !ARMS.more) ARMS.more = await fetchKept(g, A.SHOTS_FILE).then((u8) => V.readBundle(u8)).catch((err) => { console.warn('gun sounds', err); return null; });
      if (ARMS.more && !ARMS.hud) { ARMS.hud = new GunHud(ARMS.more); $('hud').appendChild(ARMS.hud.canvas); }
      await loadFx(A, ARMS.more); if (cls === 'pyro') { ARMS.V0 = V; await loadFlame(A, g).catch((err) => console.warn('flamethrower', err)); if (ARMS.more && ARMS.more.has(A.PILOT + '.mdl')) set.pilot = A.buildModel(A.PILOT, ARMS.more, A.texturePath({ files: ARMS.more, textures: set.textures, texAt: set.texAt })); }
      if (ARMS.job !== job) return;
    }
    if (csHands()) { await loadFx(A, set.files); if (ARMS.job !== job) return; }
    clearArms(); Object.assign(ARMS, { set, A, V });
    if (KEYS.on) showKeys(true, KEYS.till);
  })().catch((err) => console.warn('weapons', err)).finally(() => { if (ARMS.job === job) ARMS.job = null; });
}
function clearArms() {
  for (const o of ARMS.objs.values()) for (const m of o.children) { m.geometry.dispose(); m.material.dispose(); }
  for (const t of ARMS.texs || []) t && t.dispose();
  armsScene.clear(); ARMS.objs.clear(); ARMS.texs = []; ARMS.bufs.clear(); ARMS.set = ARMS.state = null; ZOOM.on = false; armLoop(null); flameLight(null);
}
function armTexture(i, clamp) {
  if (!(i >= 0)) return null;
  if (!ARMS.texs[i]) {
    const t = ARMS.set.textures[i], tex = ARMS.texs[i] = new THREE.DataTexture(t.data, t.w, t.h, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter;
    tex.minFilter = clamp ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; tex.generateMipmaps = !clamp; tex.anisotropy = 4; tex.needsUpdate = true;
  }
  return ARMS.texs[i];
}
// a model in the player's team colours, made the first time it is needed
function armObject(model) {
  const row = model.skins.length > 1 && teamOf(S.team) === 'BLU' && model.skins[1].some((i) => model.materials[i] && /blu/.test(model.materials[i].name)) ? 1 : 0, key = model.name + row;
  let o = ARMS.objs.get(key); if (o) return o;
  o = new THREE.Group(); o.matrixAutoUpdate = false; o.userData.skin = [];
  const u = ARMS.u = ARMS.u || { cube: { value: DEFAULT_CUBE.map((c) => new THREE.Vector3(...c)) }, dlDir: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, 0, 1)) }, dlCol: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) } };
  for (const me of model.meshes) {
    const m = model.materials[(model.skins[row] || [])[me.texture] ?? me.texture] || { tex: -1 }, geo = new THREE.BufferGeometry(), card = !(m.tex2 >= 0) && !!me.weights; // bent by the graphics card, as the stand-ins are
    geo.setAttribute('position', new THREE.BufferAttribute(card ? me.positions : me.positions.slice(), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(card ? me.normals : me.normals.slice(), 3));
    if (card) { geo.setAttribute('bw', new THREE.BufferAttribute(me.weights, 3)); geo.setAttribute('bi', new THREE.BufferAttribute(me.bones, 3)); o.userData.bones = o.userData.bones || { value: null }; }
    geo.setAttribute('uv', new THREE.BufferAttribute(me.uvs, 2)); geo.setIndex(new THREE.BufferAttribute(me.index, 1));
    if (m.tex2 >= 0) { // the flamethrower's small flame (UnlitTwoTexture, pilotlight.vmt): one picture times another that runs over it
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { a: { value: armTexture(m.tex) }, b: { value: armTexture(m.tex2) }, t: { value: 0 }, expo: uniforms.expo },
        vertexShader: 'uniform float t; varying vec2 A; varying vec2 B; void main() { A = uv + vec2(-0.005 * sin(t * 0.8976), 0.02 * sin(t * 62.83)); B = uv + fract(3.0 * t * vec2(0.05234, 0.99863)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D a; uniform sampler2D b; uniform vec3 expo; varying vec2 A; varying vec2 B; void main() { vec3 c = pow(texture2D(a, A).rgb * texture2D(b, B).rgb, vec3(2.2)) * expo.x; gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0); }' }));
      mesh.onBeforeRender = () => { mesh.material.uniforms.t.value = ARMS.t % 700; }; mesh.frustumCulled = false; o.add(mesh); o.userData.skin.push({ me, geo }); continue;
    }
    const T = { map: armTexture(m.tex), bumpMap: armTexture(m.bump), expMap: armTexture(m.exponentTex), warpMap: armTexture(m.warp, true), pwarpMap: armTexture(m.phongWarp, true) };
    const v = { ...T, hasMap: !!T.map, hasBump: !!T.bumpMap, hasExp: !!T.expMap, hasWarp: !!T.warpMap, hasPwarp: !!T.pwarpMap, phong: !!m.phong, halfLambert: !!m.halflambert, maskInBase: !!m.maskInBase, invertMask: !!m.invertMask,
      albedoTint: !!m.albedoTint, rim: !!m.rim, rimMask: !!m.rimMask, translucent: !!m.translucent, additive: !!m.additive, alphaTest: !!m.alphatest, exponent: m.exponent ?? 5, exponentFactor: m.exponentFactor || 0, boost: m.boost ?? 1, albedoBoost: m.albedoBoost ?? 1, phongTint: new THREE.Vector3(...(m.phongTint || [1, 1, 1])),
      rimExponent: m.rimExponent ?? 4, rimBoost: m.rimBoost ?? 1, fresnel: new THREE.Vector3(...(m.fresnel || [0, 0.5, 1])) };
    const clear = !!(m.translucent || m.additive), E = m.env && T.map ? envUniforms({ env: { ...m.env, near: true, cube: -1, bump: T.bumpMap ? 1 : 0, normal: m.bump, normal2: -1, picture: -1 } }, { texs: ARMS.texs, cubes: [new THREE.CubeTexture()] }, 0) : null;
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ defines: E ? { ENVMAP: '' } : {}, vertexShader: card ? boneVertex : armVertex, fragmentShader: armFragment, side: m.nocull ? THREE.DoubleSide : THREE.FrontSide,
      transparent: clear, depthWrite: !clear, blending: m.additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, { value: x }])), ...E, ...u, expo: uniforms.expo, ...(card && { bones: o.userData.bones }) } }));
    mesh.frustumCulled = false; mesh.userData.part = me.part; o.add(mesh); if (!card) o.userData.skin.push({ me, geo });
  }
  armsScene.add(o); ARMS.objs.set(key, o);
  return o;
}
function pickWeapon(key) { if (armsReady() && csHands()) { if (key < 5) ARMS.state.draw(key, ARMS.t); return; } if (armsReady() && ARMS.set.slots.some((x) => x.key === key)) ARMS.state.draw(key, ARMS.t); }
// one tick of the gun in hand and of what flies (in step, right after the player's own move)
function gunTick() {
  const st = ARMS.state, T = TICK; if (FLY.list) FLY.list.time = (FLY.n + 1) * T;
  if (csHands()) csTick();
  else if (st && st.tick && !goHands() && ARMS.set && armsOn() && !S.picking && ARMS.set.cls === armsWho()) {
    const play = !S.paused && !S.settingsOpen, b = KNIFE.btn | (KNIFE.hit || 0), q = camera.quaternion.clone(); if (S.P.punchUp) camera.rotateX(-S.P.punchUp * DEG); // shots go where the kick turned the view
    st.tick(play && !!(b & 1 || KNIFE.tap), play && !!(b & 2), play && S.keys.has('KeyR')); camera.quaternion.copy(q);
  }
  if (FIRE.list && !S.paused) FIRE.list.tick(T);
  if (!S.paused) for (const c of STAND.list) if (c.corpse && !c.corpse.rag.done) c.corpse.rag.tick(T);
  if (FLY.list && !S.paused) FLY.list.tick(++FLY.n * T);
}
// ---- Counter-Strike: Source
const CS_MIRROR = new THREE.Vector3(1, -1, 1);
/** what is carried on this map: the side's own pistol to start with */
function csOwn() {
  if (!ARMS.csOwn || ARMS.csOwn.map !== S.map || ARMS.csOwn.team !== S.team) { ARMS.csOwn = new ARMS.cs.Carried(ARMS.cs.firstPistol(S.team), () => !!SET.endless); ARMS.csOwn.map = S.map; ARMS.csOwn.team = S.team; }
  return ARMS.csOwn;
}
const CS_DOES = {
  body() { return ARMS.body; },
  zoom(fov, time, glass) { ZOOM.on = glass; ZOOM.want = fov > 0; ZOOM.from = ZOOM.at || SET.fov; ZOOM.to = fov || SET.fov; ZOOM.time = time; ZOOM.t = 0; },
  flash() { FX.fired = true; },
  toss(id) { const N = csNades(); if (N) N.throw(id, lookOf()); },
  shoot({ dirs, aim, damage, range, falloff, pen, power, tracer: streak }) {
    const c = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), pitch = (-Math.asin(Math.max(-1, Math.min(1, c.z))) / DEG + aim[0]) * DEG, yaw = Math.atan2(c.y, c.x) + aim[1] * DEG, sp = Math.sin(pitch), cp = Math.cos(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
    const f = [cp * cy, cp * sy, -sp], r = [sy, -cy, 0], u = [sp * cy, sp * sy, cp], p = [S.pos.x, S.pos.y, S.pos.z + S.P.eye];
    for (const [x, y] of dirs) {
      const v = f.map((c, k) => c + r[k] * x + u[k] * y), l = Math.hypot(...v), d = v.map((c) => c / l); let from = p, far = 0, left = power, walls = pen, force = damage; const met = [];
      for (;;) { // through walls (measured: tools/css/pierce.nut)
        const hit = bulletHit(from, d, range - far); if (streak && from === p) FX.streaks.push([streak, hit ? hit.at : p.map((c, k) => c + d[k] * range)]);
        const st = STAND.list.length && nearStand(from, d, hit ? Math.hypot(...hit.at.map((c, k) => c - from[k])) : range - far, null, met);
        if (st) { // through a body as through any soft thing
          far += st.near; force *= falloff ** (st.near / 500); met.push(st.c); hurtStand(st.c, ARMS.state.gun.id, st.group, force, from.map((c, k) => c + d[k] * st.near), d); const thick = st.far - st.near;
          if (ARMS.A.through) { if (walls-- <= 0 || far > 3000) break; force = ARMS.A.through('F', 'F', 0.9, 0.9, thick, force, power); if (!force) break; far += thick; if (range - far < 1) break; from = from.map((c, i) => c + d[i] * (st.far + 0.1)); continue; } // flesh: 0.9 (surfaceproperties)
          const k = ARMS.A.pierce('F', 'F');
          if (walls-- <= 0 || thick > left * k) break; left -= thick / k; far += thick; force /= 2; if (range - far < 1) break; from = from.map((c, i) => c + d[i] * (st.far + 0.1)); continue;
        }
        if (!hit) break; const way = Math.hypot(...hit.at.map((c, k) => c - from[k])); far += way; force *= falloff ** (way / 500); // weaker the further it goes
        impact(hit, 'bullet'); if (hit.body !== undefined) S.ents.hurt(hit.body, force, 'bullet', hit.at); if (hit.item && S.phys) S.phys.hit(hit.item, hit.at, d.map((c) => c * force * 75 * 4));
        const D = MARKS.data[playing().id]; if (walls-- <= 0 || !D || (ARMS.A.through && far > 3000)) break; const out = ARMS.A.through ? farSide(hit.at, d, 4, 92) : farSide(hit.at, d); if (!out) break;
        if (ARMS.A.through) {
          const a = D.table.surf(hit.surf), b = D.table.surf(out.surf), wide = Math.hypot(...out.at.map((c, i) => c - hit.at[i])); force = ARMS.A.through(a[0], b[0], a[2] ?? 1, b[2] ?? 1, wide, force, power); if (!force) break;
          far += wide; if (range - far < 1) break; impact(out, 'bullet'); from = out.at.map((c, i) => c + d[i] * 0.1); ARMS.through = (ARMS.through || 0) + 1; continue;
        }
        const k = ARMS.A.pierce(D.table.surf(hit.surf)[0], D.table.surf(out.surf)[0]), thick = Math.hypot(...out.at.map((c, i) => c - hit.at[i])); if (thick > left * k) break;
        left -= thick / k; far += thick; force /= 2; if (range - far < 1) break; impact(out, 'bullet'); from = out.at.map((c, i) => c + d[i] * 0.1); ARMS.through = (ARMS.through || 0) + 1;
      }
    }
    ARMS.shots = (ARMS.shots || 0) + 1;
  },
};
// the other side of a wall a bullet went into: the first free spot 24, 48 ... 120 units on (CS:GO: every 4, up to 92), and back from there
function farSide(at, d, by = 24, most = 120) {
  const none = [0, 0, 0], on = (n) => at.map((c, k) => c + d[k] * n);
  for (let n = by; n <= most; n += by) {
    const q = on(n), t = swingTrace(q, on(n + 0.1), none); if (t.startSolid || t.fraction < 1) continue; const b = swingTrace(q, at, none); if (b.startSolid || b.fraction >= 1 || (b.brush && b.brush.sky)) return null;
    const o = q.map((c, k) => c + (at[k] - c) * b.fraction); return { body: b.body, item: b.item, dir: d.map((c) => -c), at: o, surf: surfaceOf(b), mark: b.brush ? { at: o, n: b.normal, surf: surfaceOf(b), model: !!b.item || b.brush.k === 'prop' } : null };
  }
  return null;
}
// the guns on the floor (csfloor.js)
function csFloor() {
  if (ARMS.floor && ARMS.floor.map === S.map) return ARMS.floor; if (!CSF.mod || !ARMS.set || !ARMS.set.bodies) return null; if (ARMS.floor) ARMS.floor.clear();
  const f = ARMS.floor = new CSF.mod.Floor(ARMS.set.bodies, { trace: (a, b, h) => swingTrace(a, b, h), near: flyNear, surf: surfaceOf }, (g) => { const o = CSF.objs.get(g.id); if (o) { o.removeFromParent(); for (const m of o.children) m.material.dispose(); } CSF.objs.delete(g.id); }); f.map = S.map; return f;
}
var CSF = { mod: null, nade: null, objs: new Map(), nades: new Map(), grey: null, pic(m) { const t = new TextDecoder('latin1').decode(FX.files.get('materials/' + m)).match(/\$basetexture"?\s+"?([^"\s]+)/i); return t ? t[1].toLowerCase().replace(/\\/g, '/').replace(/\.vtf$/, '') : m; } };
const lookOf = () => { const c = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); return { eye: [S.pos.x, S.pos.y, S.pos.z + S.P.eye], yaw: Math.atan2(c.y, c.x) / DEG, pitch: -Math.asin(Math.max(-1, Math.min(1, c.z))) / DEG, vel: S.vel.toArray() }; };
function throwGun(gun) { const f = gun && csFloor(); if (f) f.drop(gun, goMap() ? { ...lookOf(), toss: ARMS.A.tossOf(gun.id) } : lookOf()); }
// the grenades on their way (csgrenades.js)
function csNades() {
  if (ARMS.nades || !CSF.nade) return ARMS.nades; const N = CSF.nade, line = (a, b) => swingTrace(a, b, [0, 0, 0]);
  const breakable = (t) => t.body !== undefined && t.body !== null && t.body >= 0 && /^func_breakable/.test((S.map.entities[S.map.bodies[t.body].ent] || { kv: {} }).kv.classname || '');
  const lit = (p) => { const L = S.map.kind === 'bsp' && ARMS.V.eyeLight(S.map, S.map.vis ? S.map.vis.tree : S.map.areas, p, lightTrace); return L ? [0, 1, 2].map((c) => Math.min(1, Math.max(0, [0, 1, 2, 3, 4, 5].reduce((n, f) => n + L.cube[f * 3 + c], 0) / 6) ** (1 / 2.2))) : [0.6, 0.6, 0.6]; };
  return (ARMS.nades = new N.Grenades({ trace: swingTrace, sound: (name, at) => flySound(name, at, 75),
    breaks: (t) => { if (!breakable(t)) return false; const b = S.ents.bodies[t.body]; S.ents.hurt(t.body, 10, 'club', t.at || t.end); return !S.ents.blocks(b); },
    gone: (g) => { const o = CSF.nades.get(g.id); if (o) { o.removeFromParent(); for (const m of o.children) m.material.dispose(); } CSF.nades.delete(g.id); },
    off: (g) => {
      FLY.log.push([g.kind, g.pos.map(Math.round)]);
      if (g.kind === 'smokegrenade') { flySound('basesmokeeffect.sound', g.pos, 85); if (FX.defs) FX.list.push(new N.Smoke(g.pos, lit)); return; }
      if (g.kind === 'flashbang') { flySound('flashbang.explode', g.pos, 85); blind(N.flashed(g.pos, [S.pos.x, S.pos.y, S.pos.z + S.P.eye], new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).toArray(), line(g.pos, [S.pos.x, S.pos.y, S.pos.z + S.P.eye]).fraction >= 1)); return; }
      const from = g.pos.map((x, k) => x + (k === 2 ? 8 : 0)), to = [from[0], from[1], from[2] - 40], t = line(from, to), hit = t.fraction < 1 ? from.map((x, k) => x + (to[k] - x) * t.fraction) : null, at = hit ? hit.map((x, k) => x + t.normal[k] * 0.6) : g.pos;
      const wet = moveEnv.inWater(at); let top = at, deep = 0; if (wet) { deep = 512; for (let h = 0; h <= 512; h += 2) if (!moveEnv.inWater([at[0], at[1], at[2] + h])) { deep = h; top = [at[0], at[1], at[2] + h]; break; } }
      flySound('basegrenade.explode', at, 100); if (deep <= 128) flySound('cs.explosiondebris', at, 85);
      if (hit && !(t.brush && t.brush.sky)) impact({ body: t.body, item: t.item, dir: [0, 0, -1], at: hit, surf: surfaceOf(t), mark: t.brush ? { at: hit, n: t.normal, surf: surfaceOf(t), model: !!t.item || t.brush.k === 'prop' } : null }, 'scorch');
      const env = { ...fxEnv, has: (m) => FX.files.has('materials/' + m) && FX.files.has(`materials/${CSF.pic(m)}.vtf`), eye: () => camera.position.toArray() };
      if (FX.defs) FX.list.push(...(wet ? N.waterBlast(at, top, deep, lit([top[0], top[1], top[2] + 8]), env) : N.explosion(at, lit(at), env)));
      S.ents.blast(at, N.DAMAGE, N.RADIUS, (a, b) => { const q = line(a, b); return q.fraction < 1 ? { body: q.body, at: a.map((c, k) => c + (b[k] - c) * q.fraction) } : null; }, N.falls);
      for (const c of STAND.list) if (c.died === null) { const eye = [c.pos[0], c.pos[1], c.pos[2] + (c.duck ? 47 : 64)], v = eye.map((x, k) => x - at[k]), l = Math.hypot(...v), hurt = N.falls(l); if (hurt >= 1 && line(at, eye).fraction >= 1) hurtStand(c, 'hegrenade', 0, hurt, eye.map((x, k) => (k === 2 ? x - 16 : x)), v.map((x) => x / (l || 1))); }
      for (const it of S.phys ? S.phys.items : []) { if (it.dead || !it.c) continue; const d = it.c.map((x, k) => x - at[k]), l = Math.hypot(...d) || 1, f = N.falls(l) * 75 * 4; if (!f) continue; const q = line(at, it.c); if (q.fraction < 1 && q.item !== it) continue; S.phys.hit(it, it.c, d.map((x) => x / l * f)); } // CalculateExplosiveDamageForce
    } }));
}
// blinded and deaf by a flashbang (csgrenades.js flashed, goes, DEAF)
function blind(f) {
  const B = CSF.blind, left = B ? B.time - B.t : 0; if (f.time > 0) { CSF.blind = { t: 0, time: Math.max(f.time, left), most: Math.max(f.most, B ? B.most : 0) }; CSF.snap = true; }
  if (f.deaf === null || !audioCtx || !audioCtx.bus || snd('volume') <= 0) return; const D = CSF.nade.DEAF, c = audioCtx, t = c.currentTime, end = t + D.long[f.deaf], g = c.bus.gain;
  if (CSF.ring) try { CSF.ring.stop(); } catch {} const o = CSF.ring = c.createOscillator(), v = c.createGain(), loud = 0.039 * distGain(85, 400) * fxVolume('Shots'); o.frequency.value = D.tone;
  v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(loud, t + D.down); v.gain.setValueAtTime(loud, end); v.gain.linearRampToValueAtTime(0, end + D.back); o.connect(v).connect(c.destination); o.start(t); o.stop(end + D.back);
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(D.quiet, t + D.down); g.setValueAtTime(D.quiet, end); g.linearRampToValueAtTime(1, end + D.back);
}
function unblind() { CSF.blind = null; CSF.snap = false; for (const e of CSF.over || []) e.style.display = 'none'; if (CSF.ring) try { CSF.ring.stop(); } catch {} CSF.ring = null; if (audioCtx && audioCtx.bus) { audioCtx.bus.gain.cancelScheduledValues(0); audioCtx.bus.gain.value = 1; } }
function drawBlind(dt) { // two layers over everything of the game: the picture of the moment, and white
  const B = CSF.blind; if (!B) return; if (!S.paused) B.t += dt; if (B.t >= B.time || S.picking) { unblind(); return; }
  if (!CSF.over) CSF.over = ['canvas', 'div'].map((n) => { const e = document.createElement(n); Object.assign(e.style, { position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: 6, pointerEvents: 'none', mixBlendMode: 'plus-lighter' }); if (n === 'div') e.style.background = '#fff'; document.body.appendChild(e); return e; });
  const [w, g] = CSF.nade.goes(B.t, B.time), c = CSF.over[0], d = renderer.domElement; if (CSF.snap) { CSF.snap = false; c.width = d.width; c.height = d.height; c.getContext('2d').drawImage(d, 0, 0); }
  c.style.opacity = (g * B.most).toFixed(3); CSF.over[1].style.opacity = (w * B.most).toFixed(3); for (const e of CSF.over) e.style.display = S.paused || S.settingsOpen || buying() ? 'none' : 'block'; // menus are over it
}
function drawNades() {
  const N = ARMS.nades; if (!N) return; const a = Math.min(1, S.acc / TICK), eye = camera.position.toArray(); let grey = 0;
  for (const g of N.list) { let o = CSF.nades.get(g.id); const { at, A } = N.place(g, a); if (o === undefined) CSF.nades.set(g.id, (o = flyer({ kind: 'cs_' + g.kind, pos: g.pos }))); if (o) { o.matrix.makeBasis(...A.map((x) => new THREE.Vector3(...x))).setPosition(...at); o.matrixWorldNeedsUpdate = true; } }
  for (const s of FX.list) if (s.over) grey += s.over(eye); // inside the smoke (DrawSmokeFogOverlay): a grey over all of the picture
  grey = Math.min(1, grey); let el = CSF.grey; if (!grey && !el) return; if (!el) { el = CSF.grey = document.createElement('div'); el.id = 'csSmoke'; Object.assign(el.style, { position: 'fixed', inset: 0, background: 'rgb(77,77,77)', pointerEvents: 'none' }); $('hud').prepend(el); }
  el.style.opacity = grey.toFixed(3); el.style.display = grey > 0 ? 'block' : 'none';
}
function floorTick() {
  if (ARMS.nades && !S.paused) ARMS.nades.tick(); const f = csFloor(); if (!f || S.paused) return; f.tick(TICK); const st = ARMS.state; if (!f.list.length || !st || !st.own || S.mode !== 'walk' || S.picking) return;
  const h = hullOf(S.P), got = f.touch([S.pos.x - h[0], S.pos.y - h[1], S.pos.z], [S.pos.x + h[0], S.pos.y + h[1], S.pos.z + h[2] * 2], [S.pos.x, S.pos.y, S.pos.z + S.P.eye], (g) => !st.own[ARMS.A.GUNS[g.id].slot]);
  if (got) { st.take(got); armSound('player.pickupweapon'); }
}
function drawFloor() {
  drawNades(); drawStands();
  const f = ARMS.floor; if (!f || f.map !== S.map) return; const a = Math.min(1, S.acc / TICK);
  for (const g of f.list) {
    let o = CSF.objs.get(g.id); const { at, A } = f.place(g, a); if (o === undefined) CSF.objs.set(g.id, (o = flyer({ kind: 'cs_' + g.gun.id + (g.gun.quiet ? '_quiet' : ''), pos: g.body.c }))); if (!o) continue;
    if (goMap()) o.matrix.makeBasis(...A.map((x) => new THREE.Vector3(...x))); else o.matrix.makeBasis(new THREE.Vector3(...A[1]), new THREE.Vector3(...A[0]).negate(), new THREE.Vector3(...A[2])); o.matrix.setPosition(...at); o.matrixWorldNeedsUpdate = true; // CS:S's pictures are made a quarter turn off their bodies (the root bone turns them), CS:GO's are not
  }
}
// ---- stand-ins (분신): the player as they stand, set up to be shot at (standin.js). T: one here; T held at one: that one goes; held elsewhere: all go
const STANDS_MOST = 10;
var STAND = { list: [], mod: null, kit: null, game: '', files: null, have: new Set(), rigs: {}, n: 0, key: 0 }; // kit: standin.js CS or GO; what is here is of one game at a time
const standsOn = () => csHands() && !!csSet() && S.mode === 'walk' && !S.picking && (!goMap() || !!goMod()); // the two Counter-Strikes for now
const standWho = () => (goMap() ? armsWho() : S.team === 3 ? 3 : 2); // whose model: a side in CS:S, in CS:GO a side and the map's own unit
async function loadStands(who) {
  const id = playing().id; if (STAND.game !== id) { clearStands(); Object.assign(STAND, { game: id, kit: null, files: new Map(), have: new Set(), jobs: new Map(), rigs: {}, bodies: {}, grips: {}, into: null, of: 0, bled: false, bufs: new Map(), defs: null }); } const jobs = STAND.jobs;
  try {
    const [M, A, V, R] = await Promise.all([import('./standin.js'), import('./anim.js'), import('./viewmodel.js'), import('./ragdoll.js')]), kit = id === 'csgo' ? M.GO : M.CS; await HOSTED.ready; const g = SET.fill !== false && HOSTED.mod && HOSTED.games.find((x) => x.id === id); if (!g) throw new Error('no host');
    const files = STAND.files; await Promise.all(kit.need(who).map((f) => { if (!jobs.has(f)) jobs.set(f, fetchKept(g, f).then((b) => { for (const [p, x] of V.readBundle(b)) files.set(p, x); })); return jobs.get(f).catch((err) => { jobs.delete(f); throw err; }); }));
    if (STAND.game !== id || STAND.files !== files) return false; if (!STAND.defs) STAND.defs = (await import('./pcf.js')).parsePcf(files.get(kit.pcf)); Object.assign(STAND, { mod: M, kit, A, R }); return true;
  } catch (err) { console.warn('stand-in', err); toast(L('분신을 받지 못했어요. 인터넷 연결을 확인해 주세요', 'Could not fetch the stand-in. Check the connection')); return false; }
}
function standRig(who) { const K = STAND.kit, f = STAND.files; return (STAND.rigs[who] = STAND.rigs[who] || new STAND.mod.Rig(f.get(K.modelOf(who) + '.mdl'), K.motionsOf(who).map((p) => f.get(p)))); }
const standGrip = (id, who) => { if (STAND.kit !== STAND.mod.GO || id === 'knife') return null; if (!(id in STAND.grips)) { const b = STAND.files.get(STAND.kit.heldOf(id, who) + '.mdl'); STAND.grips[id] = b ? STAND.mod.gripOf(b) : null; } return STAND.grips[id]; };
async function placeStand() {
  const st = ARMS.state, look = lookOf(), gun = st.gun, c = { map: S.map, who: standWho(), team: S.team === 3 ? 3 : 2, pos: [S.pos.x, S.pos.y, S.pos.z], yaw: look.yaw, pitch: look.pitch, duck: S.P.ducking, air: S.P.onGround ? null : Math.max(0, (302 - S.vel.z) / 800), gun: gun ? gun.id : 'knife', quiet: !!(gun && gun.quiet), id: ++STAND.n, objs: null }; freshStand(c);
  if (!await loadStands(c.who) || S.map !== c.map) return; await warmStand(c.who, c.gun, c.quiet); if (S.map !== c.map || !csSet()) return; c.bones = STAND.kit.pose(standRig(c.who), c.gun, c, standGrip(c.gun, c.who)); STAND.list.push(c); while (STAND.list.length > STANDS_MOST) dropStand(STAND.list[0]);
}
const freshStand = (c) => { c.hp = 100; c.armor = SET.standArmor === false ? 0 : 100; c.helmet = SET.standArmor !== false; c.died = null; };
/** the nearest that a line meets, but not those of skip -> { c, near, far, group } or null. box: a swing's, which counts against the body as a whole */
function nearStand(from, dir, reach, box, skip = []) {
  let best = null; for (const c of STAND.list) {
    if (c.died !== null || skip.includes(c) || standInside(c, from)) continue; let h = STAND.mod.hitStand(standRig(c.who), c, from, dir, best ? best.near : reach);
    if (!h && box) { const mid = [c.pos[0], c.pos[1], Math.max(c.pos[2] + 10, Math.min(c.pos[2] + (c.duck ? 44 : 62), from[2] + dir[2] * reach))], v = mid.map((x, k) => x - from[k]), l = Math.hypot(...v); if (l - 16 - box[0] <= reach && v.reduce((n, x, k) => n + x * dir[k], 0) > 0) { const q = STAND.mod.hitStand(standRig(c.who), c, from, v.map((x) => x / l)); if (q) h = q; } }
    if (h && (!best || h.near < best.near)) best = { ...h, c };
  }
  return best;
}
const standInside = (c, e) => Math.hypot(e[0] - c.pos[0], e[1] - c.pos[1]) < 26 && e[2] > c.pos[2] - 8 && e[2] < c.pos[2] + 80;
function standSound(name, at) { const [vol, ...l] = STAND.kit.sounds[name]; playMaterial({ wave: l[Math.floor(Math.random() * l.length)], volume: vol, pitch: 100, level: (STAND.kit.levels || {})[name] || 70, at }, STAND.files, STAND.bufs = STAND.bufs || new Map(), 'Hit', MARKS.log); }
function hurtStand(c, id, group, damage, at, dir, own = null) {
  const M = STAND.mod, K = STAND.kit, r = K.hurt(c, id, group, damage), helmet = group === 1 && r.armored; if (own) standSound(own, at); if (!own || r.dead) standSound(M.cryOf(group, r.armored, r.dead), at);
  if (FX.defs && FX.I && helmet && !goMap()) FX.list.push(...FX.I.burst('M', at, dir.map((x) => -x), dir, null, fxEnv)); // a helmet throws sparks
  else if (FX.defs) { for (const [k, v] of STAND.defs) if (!FX.defs.has(k)) FX.defs.set(k, v); const name = K.blood(group, r.armored, damage); if (FX.defs.has(name)) fxPlay(name, at, dir.map((x) => -x)); }
  bleed(at, dir, damage); STAND.log = { group, lost: r.lost, hp: c.hp, armor: Math.round(c.armor) }; // for tests
  if (r.dead) { c.died = S.ents.time; fall(c, at, dir.map((x) => x * damage * 75 * 4)); } tellHit(c, group, r);
}
// it falls where it stood and lets go of its gun; its last body goes. The blow: 75 kg pushed 4 inches a second for each point of damage, as with loose things
function fall(c, at, push) {
  dropCorpse(c); const K = STAND.kit, rig = standRig(c.who), y = c.yaw * DEG, cy = Math.cos(y), sy = Math.sin(y), W = Float32Array.from(c.bones);
  for (let i = 0; i < W.length; i += 12) for (let k = 0; k < 4; k++) { const a = c.bones[i + k], b = c.bones[i + 4 + k]; W[i + k] = a * cy - b * sy + (k === 3 ? c.pos[0] : 0); W[i + 4 + k] = a * sy + b * cy + (k === 3 ? c.pos[1] : 0); W[i + 8 + k] = c.bones[i + 8 + k] + (k === 3 ? c.pos[2] : 0); }
  const bodies = STAND.bodies = STAND.bodies || {}, body = bodies[c.who] = bodies[c.who] || STAND.R.readBody(STAND.files.get(K.modelOf(c.who) + '.phy')); c.corpse = { rag: new STAND.R.Ragdoll(body, rig.bones, W, flyNear), id: ++STAND.n, obj: null }; c.corpse.rag.hit(at, push);
  const f = csFloor(); if (f && c.gun in ARMS.A.GUNS && f.bodies[c.gun]) c.fell = f.drop({ ...ARMS.A.newGun(c.gun), quiet: c.quiet }, { eye: [c.pos[0], c.pos[1], c.pos[2] + (c.duck ? 47 : 64)], yaw: c.yaw, pitch: 40, vel: [0, 0, 0] });
}
function dropCorpse(c) {
  const f = ARMS.floor; if (c.fell && f && f.list.includes(c.fell)) f._out(c.fell); c.fell = null; const k = c.corpse; c.corpse = null; if (!k || !k.obj) return;
  dropBody(k.obj);
}
function drawCorpse(c) {
  const k = c.corpse; if (k.obj && k.shown) { k.obj.visible = standSeen(k.areas); return; }
  if (!k.obj) k.obj = bodyOf(STAND.kit.modelOf(c.who), [c.pos[0], c.pos[1], c.pos[2] + 40]); if (!k.obj) return;
  const W = k.rag.world(), o = k.obj; bendBody(o, standRig(c.who), W); o.visible = true;
  if ((k.shown = k.rag.done)) k.areas = standAreas(k.rag.parts.map((p) => p.c)); // lying still: nothing more to do
}
// blood on what is behind (CBaseEntity::TraceBleed)
function bleed(at, dir, damage) {
  const D = MARKS.data[playing().id]; if (!D || !MARKS.mod) return; if (!D.table.t.marks.Blood) { D.table.t.marks.Blood = JSON.parse(new TextDecoder().decode(STAND.files.get('blood.json'))); for (const [k, b] of STAND.files) if (k.startsWith('blood/')) D.files.set(k, b); }
  const [wide, times] = damage < 10 ? [0.1, 1] : damage < 25 ? [0.2, 2] : [0.3, 4]; for (let i = 0; i < times; i++) {
    const v = dir.map((x) => x + (Math.random() * 2 - 1) * wide), t = bulletHit(at, v, 172); if (t && t.mark) addMark(t.mark, 'blood', t.body !== undefined ? Number(S.map.entities[S.map.bodies[t.body].ent].kv.rendermode) || 0 : 0, t, D);
  }
}
// the part hit and what it took, for a moment under the crosshair. All of one shot together (the pellets of a shotgun)
function tellHit(c, group, r) {
  if (SET.standHits === false) return; const T = STAND.tell = STAND.tell || Object.assign(document.createElement('div'), { id: 'standHit' }), now = S.ents.time; if (!T.isConnected) { T.style.cssText = 'position:absolute;left:50%;top:calc(50% + 34px);transform:translateX(-50%);font:600 15px/1.3 sans-serif;color:#fff;text-shadow:0 0 3px #000,0 1px 2px #000;pointer-events:none;white-space:nowrap'; $('hud').append(T); }
  const L = STAND.last = STAND.last && STAND.last.c === c && STAND.last.at === now ? STAND.last : { c, at: now, sum: 0, groups: new Set() }; L.sum += r.lost; L.groups.add(group); L.dead = L.dead || r.dead;
  const names = { 0: L_('폭발', 'Blast'), 1: L_('머리', 'Head'), 2: L_('가슴', 'Chest'), 3: L_('배', 'Stomach'), 4: L_('팔', 'Arm'), 5: L_('팔', 'Arm'), 6: L_('다리', 'Leg'), 7: L_('다리', 'Leg'), 8: L_('목', 'Neck') };
  T.textContent = `${[...new Set([...L.groups].sort().map((g) => names[g]))].join(' · ')} ${L.sum}${L.dead ? ' · ' + L_('처치', 'Kill') : ''}`; T.style.color = L.dead ? '#ff6a4d' : '#fff'; T.style.opacity = 1; clearTimeout(STAND.hush); STAND.hush = setTimeout(() => { T.style.opacity = 0; }, 1500);
}
const L_ = L; // tellHit has an L of its own
function dropStand(c) { STAND.list.splice(STAND.list.indexOf(c), 1); undrawStand(c); dropCorpse(c); }
function undrawStand(c) { for (const o of c.objs || []) if (o) dropBody(o); c.objs = null; }
function dropBody(o) { o.of.free.push(o.row); }
/** a model of the stand-ins', shared by all who look like it, with bones of its own (bendBody) */
function bodyOf(path, at) {
  const A = ARMS.A, files = ARMS.set.files; if (!files.has(path + '.mdl')) return null; flyFiles(files); const M = FLY.models[path] = FLY.models[path] || A.buildModel(path, files, A.texturePath(FLY.set)), rows = STANDS_MOST * 2 + 4; // each may stand and lie
  const K = crowdOf(STAND.crowds = STAND.crowds || new Map(), { kind: path, pos: at }, rows, M.bones.length); if (!K) return null; K.free = K.free || Array.from({ length: rows }, (_, i) => i); if (!K.free.length) return null;
  const row = K.free.shift(); lightRow(K, row, at); return { of: K, row, M, m: new THREE.Matrix4(), gone: 0, shown: false, visible: true };
}
/** W: the matrices of rig's bones; the model's others hang on them as it was made */
function bendBody(o, rig, W) {
  const { M, of: K } = o, n = M.bones.length * 12; if (!M.rest) { M.rest = new Float32Array(M.bones.length * 7); M.bones.forEach((b, i) => { M.rest.set(b.pos, i * 7); M.rest.set(b.quat, i * 7 + 3); }); }
  STAND.A.skinPose(M.bones, STAND.A.worldPose(M.bones, M.rest, (b) => { const i = rig.at.get(b.name.toLowerCase()); return i === undefined ? null : [W, i * 12]; }), K.bones.image.data.subarray(o.row * n, (o.row + 1) * n)); K.bones.needsUpdate = true;
}
// which parts of the map (PVS clusters) points are in, and whether any of them can be seen from where the eye is
function standAreas(points) { const V = S.map && S.map.vis; if (!V) return null; const l = new Set(); for (const p of points) { const f = pointLeaf(V.tree, p), k = f >= 0 ? V.leafCluster[f] : -1; if (k >= 0) l.add(k); } return l.size ? [...l] : null; }
const standSeen = (l) => !l || !S.pvsRow || l.some((x) => S.pvsRow[x >> 3] & (1 << (x & 7)));
const clearStands = () => { for (const c of STAND.list.slice()) dropStand(c); showCrowds(STAND.crowds, []); };
/** its body and what it holds, bent into its pose */
function drawnStand(c) {
  const K = STAND.kit, rig = standRig(c.who), at = [c.pos[0], c.pos[1], c.pos[2] + 40], w = K.heldOf(c.gun, c.who) || ARMS.A.FLYERS['cs_' + c.gun + (c.quiet ? '_quiet' : '')]; standFiles();
  c.areas = standAreas([4, 36, 64].flatMap((z) => [[0, 0], [20, 20], [-20, 20], [20, -20], [-20, -20]].map(([x, y]) => [c.pos[0] + x, c.pos[1] + y, c.pos[2] + (c.duck ? z * 0.7 : z)])));
  return [K.modelOf(c.who), w].map((path) => { const o = path && bodyOf(path, at); if (o) bendBody(o, rig, c.bones); return o; }); // the gun hangs on the hand's bone of the same name
}
const standFiles = () => { const to = ARMS.set.files; if (STAND.into === to && STAND.of === STAND.files.size) return; for (const [p, b] of STAND.files) if (!to.has(p)) to.set(p, b); STAND.into = to; STAND.of = STAND.files.size; };
/** made ready a little at a time before the first one stands: its pictures unpacked and sent to the graphics card, the blood's too. Else all of it at once held the game up for a tenth of a second */
async function warmStand(who, gun, quiet) {
  const [{ modelMaterials }, { readMaterial, texturesOf }] = await Promise.all([import('./mdl.js'), import('./weapons.js')]), A = ARMS.A, K = STAND.kit, breath = () => new Promise((q) => setTimeout(q, 0)); if (!csSet()) return; standFiles(); const files = ARMS.set.files; flyFiles(files); const set = FLY.set, tex = A.texturePath(set);
  for (const path of [K.modelOf(who), K.heldOf(gun, who) || A.FLYERS['cs_' + gun + (quiet ? '_quiet' : '')]]) {
    if (!path || !files.has(path + '.mdl') || FLY.models[path]) continue;
    for (const n of modelMaterials(files.get(path + '.mdl'))) { const v = files.get(`materials/${n}.vmt`); if (v) for (const p of texturesOf(readMaterial(v))) if (!set.texAt.has(p)) { await breath(); if (FLY.set !== set) return; const i = tex(p); if (i >= 0) renderer.initTexture(flyTex(i, /warp/.test(p))); } }
    await breath(); if (FLY.set !== set) return; FLY.models[path] = A.buildModel(path, files, tex);
  }
  if (FX.draw && !STAND.bled) { STAND.bled = true; await breath(); for (const [k, v] of STAND.defs) if (!FX.defs.has(k)) FX.defs.set(k, v); const l = new Set(), add = (n) => { const d = FX.defs.get(n); if (!d) return; if (d.renderers.length) l.add(d.material); d.children.forEach((q) => add(q.name)); }; for (const n of K.bloods || [K.blood()]) add(n); if (goMap()) add('impact_helmet_headshot'); for (const n of l) { FX.draw.warm(renderer, camera, [n]); await breath(); } }
  await breath(); if (csHands()) standRig(who);
}
function drawStands() {
  if (!STAND.list.length || !csSet()) { showCrowds(STAND.crowds, []); return; } const files = ARMS.set.files; if (FLY.of && FLY.of !== files) for (const c of STAND.list) { undrawStand(c); if (c.corpse) { if (c.corpse.obj) dropBody(c.corpse.obj); c.corpse.obj = null; c.corpse.shown = false; } }
  for (const c of STAND.list) {
    if (!c.objs) { c.objs = drawnStand(c); for (const o of c.objs) if (o) o.m.makeRotationZ(c.yaw * DEG).setPosition(...c.pos); }
    if (c.died !== null && (S.ents.time - c.died >= 3 || S.ents.time < c.died)) freshStand(c); // up again after 3 s (the user's wish: in the game, next round)
    if (c.corpse) drawCorpse(c);
    const gone = c.died !== null || standInside(c, camera.position.toArray()) || !standSeen(c.areas); for (const o of c.objs) if (o) o.visible = !gone; // still standing in it
  }
  const seen = STAND.list.flatMap((c) => [...c.objs, c.corpse && c.corpse.obj]).filter((o) => o && o.visible); showCrowds(STAND.crowds, seen); for (const o of seen) o.shown = true;
}
/** the one looked at, or null */
function aimedStand() {
  const e = [S.pos.x, S.pos.y, S.pos.z + S.P.eye], f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).toArray(), wall = bulletHit(e, f, 8192), far = wall ? Math.hypot(...wall.at.map((x, k) => x - e[k])) : 8192; let best = null, near = far;
  for (const c of STAND.list) {
    if (Math.hypot(e[0] - c.pos[0], e[1] - c.pos[1]) < 26) continue; const mn = [c.pos[0] - 16, c.pos[1] - 16, c.pos[2]], mx = [c.pos[0] + 16, c.pos[1] + 16, c.pos[2] + (c.duck ? 54 : 72)]; let a = 0, b = near;
    for (let k = 0; k < 3; k++) { const d = Math.abs(f[k]) < 1e-9 ? 1e-9 : f[k], t = (mn[k] - e[k]) / d, u = (mx[k] - e[k]) / d; a = Math.max(a, Math.min(t, u)); b = Math.min(b, Math.max(t, u)); } if (a <= b) { near = a; best = c; }
  }
  return best;
}
// a tap always sets one up, whatever is under the crosshair (user, 2026-12-31); held for a second (user) it takes away the one aimed at, or with none there all of them.
// In full screen a held key's repeats can come as fresh presses: only the first press until it is let go counts
function standKey(down) {
  if (!down) { const tap = STAND.key; clearTimeout(STAND.key); STAND.key = 0; STAND.held = false; if (tap && standsOn()) placeStand(); return; }
  if (STAND.held || !standsOn()) return; STAND.held = true;
  STAND.key = setTimeout(() => { STAND.key = 0; if (!standsOn() || !STAND.list.length) return; const c = aimedStand(); if (c) dropStand(c); else { clearStands(); toast(L('분신을 모두 지웠습니다', 'All stand-ins removed')); } }, 1000);
}
// the buy menu (B): anywhere and for nothing (the user's wish), otherwise laid out as the game's (resource/ui/buymenu_*.res)
function openBuy() {
  if (!csHands() || !armsReady() || !ARMS.A.GUNS) return; S.buying = ''; S.keys.clear(); KNIFE.btn = 0; if (document.pointerLockElement) document.exitPointerLock(); drawBuy();
}
function closeBuy() { if (S.buying === undefined || S.buying === null) return; S.buying = null; $('buyMenu').classList.remove('on'); if (inMap() && !S.paused) { S.resumedAt = performance.now(); lockMouse(); } }
const buying = () => S.buying !== undefined && S.buying !== null;
const BUY_MENUS = { pistols: [1, L('권총', 'Pistols'), L('권총 구매(보조 무기)', 'Buy pistols (secondary weapon)')], shotguns: [2, L('산탄총', 'Shotguns'), L('산탄총 구매(주 무기)', 'Buy shotguns (primary weapon)')], smgs: [3, L('기관단총', 'SMG'), L('기관단총(주 무기)', 'Buy submachine guns (primary weapon)')],
  rifles: [4, L('소총', 'Rifles'), L('소총 구매(주 무기)', 'Buy rifles (primary weapon)')], machineguns: [5, L('기관총', 'Machine guns'), L('기관총 구매(주 무기)', 'Buy machine guns (primary weapon)')], equipment: [6, L('장비', 'Equipment'), L('장비 구매', 'Buy equipment')] };
const csSpec = (id) => ARMS.A.GUNS[id] || ARMS.A.NADES[id];
const buyList = () => {
  const t = S.team === 3 ? 3 : 2; if (S.buying === 'equipment') return Object.entries(ARMS.A.NADES).map(([id, g]) => [g.key, g.shown[EN ? 1 : 0], id]); if (S.buying) return Object.entries(ARMS.A.GUNS).filter(([, g]) => g.menu === S.buying && g.key[t]).map(([id, g]) => [g.key[t], g.shown[EN ? 1 : 0], id]);
  const some = (k) => (k === 'equipment' ? Object.keys(ARMS.A.NADES).length : Object.values(ARMS.A.GUNS).some((g) => g.menu === k));
  return [...Object.entries(BUY_MENUS).filter(([k]) => some(k)).map(([k, m]) => [m[0], m[1], '>' + k]), [7, L('주 무기 탄약', 'Primary ammo'), '+1'], [8, L('보조 무기 탄약', 'Secondary ammo'), '+2']];
};
// CS:GO's: six wedges, first of kinds and then of guns
const GO_MENUS = [['pistols', L('권총', 'Pistols')], ['heavy', L('중화기', 'Heavy')], ['smgs', L('기관단총', 'SMGs')], ['rifles', L('소총', 'Rifles')], ['gear', L('장비', 'Gear')], ['grenades', L('수류탄', 'Grenades')]];
function goWedges() {
  const t = S.team === 3 ? 3 : 2, G = Object.entries(ARMS.A.GUNS).filter(([, g]) => g.key[t]); if (!S.buying) return GO_MENUS.map(([k, name]) => ({ name, id: G.some(([, g]) => g.menu === k) ? '>' + k : null })).map((w) => (w.id ? w : { ...w, off: true }));
  const l = Array(6).fill(null); for (const [id, g] of G) if (g.menu === S.buying) l[g.key[t] - 1] = { name: g.shown[EN ? 1 : 0], id, gun: id }; return l;
}
function drawGoBuy() {
  const el = $('buyMenu'), G = ARMS.A.GUNS; el.classList.add('on');
  drawWheel(el, ARMS.set.files, { wedges: goWedges(), team: S.team, pick: buy, back: () => { if (!S.buying) return closeBuy(); S.buying = ''; drawBuy(); }, backText: S.buying ? L('뒤로', 'Back') : L('닫기', 'Close'),
    stats: (id) => { const g = G[id]; return [g.shown[EN ? 1 : 0], [[L('탄약:', 'Ammo:'), `${g.clip}/${g.carry}`], [L('피해량', 'Damage'), g.pellets > 1 ? `${g.damage} × ${g.pellets}` : g.damage], [L('연사력(분당)', 'Rounds a minute'), Math.round(60 / g.every)], [L('이동 속도', 'Move speed'), g.speed]]]; } });
}
function drawBuy(at = null) {
  if (goMap()) return drawGoBuy(); $('buyMenu').classList.remove('go');
  const el = $('buyMenu'), l = buyList().sort((a, b) => a[0] - b[0]), G = { ...ARMS.A.GUNS, ...ARMS.A.NADES }; el.classList.add('on');
  el.innerHTML = `<h2>${S.buying ? BUY_MENUS[S.buying][2] : L('구매 메뉴', 'BUY MENU')}</h2><div class="l">${l.map(([n, t, id]) => `<button data-buy="${esc(id)}"><b>${n}</b> ${esc(t)}${G[id] && G[id].name !== t ? `<small>${esc(G[id].name)}</small>` : ''}</button>`).join('')}<button data-buy="0" class="x"><b>0</b> ${L('취소', 'Cancel')}</button></div><div class="i"></div>`;
  const show = (id) => {
    const q = G[id], box = el.querySelector('.i'); if (!q) { box.innerHTML = ''; return; } box.innerHTML = `<div class="p"></div><p>${(q.nade ? [[L('가진 수', 'Carried'), `${ARMS.state.own.has(id)} / ${q.most}`], [L('이동 속도', 'Move speed'), q.speed]] : [[L('탄창', 'Clip'), q.clip], [L('여분 탄약', 'Reserve'), q.carry], [L('피해량', 'Damage'), q.pellets ? `${q.damage} × ${q.pellets}` : q.damage], [L('이동 속도', 'Move speed'), q.speed]]).map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('')}</p>`; const c = buyPic(id); if (c) box.firstChild.appendChild(c);
  };
  show(at); for (const b of el.querySelectorAll('[data-buy]')) { b.onmouseenter = () => show(b.dataset.buy); b.onclick = () => buy(b.dataset.buy); }
}
function buyPic(id) {
  const P = ARMS.set.pics = ARMS.set.pics || {}; if (P[id] === undefined) { const u = ARMS.set.files.get(ARMS.A.PICS(id)), t = u && BUY.vtf && BUY.vtf(u, 512); if (!t) return null; const c = P[id] = document.createElement('canvas'); c.width = t.w; c.height = t.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(t.data), t.w, t.h), 0, 0); } return P[id];
}
var BUY = { vtf: null }; import('./bsp.js').then((B) => { BUY.vtf = B.decodeVtf; });
function buyKey(n) { if (goMap()) { const w = n ? goWedges()[n - 1] : null; if (w && w.id) buy(w.id); else if (!n) { if (S.buying) { S.buying = ''; drawBuy(); } else closeBuy(); } return; } if (!n) return buy('0'); const x = buyList().find((q) => q[0] === n); if (x) buy(x[2]); }
function buy(id) {
  const st = ARMS.state, G = ARMS.A.GUNS; if (id === '0' || !st) return closeBuy(); if (id[0] === '>') { S.buying = id.slice(1); return drawBuy(); }
  if (id[0] === '+') { const g = st.own[id[1]]; if (g && g.left < G[g.id].carry) { g.left = G[g.id].carry; armSound('basecombatcharacter.itempickup2'); } return; }
  if (id in ARMS.A.NADES) {
    if (st.own.has(id) >= ARMS.A.NADES[id].most) return; closeBuy(); const give = () => { const now = ARMS.state; if (now && now.own && csHands() && now.gain(id)) armSound('player.pickupweapon'); };
    if (ARMS.set.nades) give(); else getGun(ARMS.A.EXTRA).then((ok) => { if (ok) give(); }); return;
  }
  const has = st.own[G[id].slot]; closeBuy(); if (has && has.id === id) return;
  const give = () => { const now = ARMS.state; if (!now || !now.own || !csHands()) return; const had = now.own[G[id].slot]; if (had && had.id === id) return; throwGun(now.take(ARMS.A.newGun(id))); armSound('player.pickupweapon'); };
  if (ARMS.set.models[id]) give(); else getGun(id).then((ok) => { if (ok) give(); });
}
// a gun that did not come with the first ones: fetched when it is bought the first time
function getGun(id) {
  const set = ARMS.set, A = ARMS.A, jobs = set.jobs = set.jobs || {};
  return (jobs[id] = jobs[id] || (async () => {
    await HOSTED.ready; const g = SET.fill !== false && HOSTED.mod && HOSTED.games.find((x) => x.id === playing().id); let files = null;
    if (g) try { files = ARMS.V.readBundle(await fetchKept(g, A.gunFile(id))); } catch (err) { console.warn('gun', id, err); }
    if (!files && GAME.game === 'css' && gameList().length) { const fs = await openVpks(gameList()); files = await A.collect('cs', id, async (p) => { const e = fs.get(p); return e ? e.read() : null; }); }
    if (!files) throw new Error('no files'); if (ARMS.set === set) { if (id === A.EXTRA) A.addNades(set, files); else A.addGun(set, id, files); } return ARMS.set === set;
  })().catch((err) => { console.warn('gun', id, err); delete jobs[id]; toast(L('총을 받지 못했어요. 인터넷 연결을 확인해 주세요', 'Could not fetch the gun. Check the connection')); return false; }));
}
function csTick() {
  const P = S.P, was = ARMS.vz || 0, vz = S.vel.z, st = ARMS.state; ARMS.vz = P.onGround ? 0 : vz;
  ARMS.body = { rise: vz, walk: S.keys.has('ShiftLeft') && !!(P.cls.rules && P.cls.rules.walk), ground: P.onGround, duck: P.ducking, speed: Math.hypot(S.vel.x, S.vel.y), fall: Math.max(0, -was), jumped: !P.onGround && P.oldJump && vz > 200 && was < 100 };
  if (!st || !st.own || !csSet() || S.picking || (goMap() && ARMS.set.cls !== armsWho())) return;
  if (st.own !== csOwn()) { ARMS.state = null; ARMS.key = 0; ZOOM.on = false; ZOOM.at = 0; setFov(); return; } // the other side now: its own pistol
  const play = !S.paused && !S.settingsOpen && !buying(), b = KNIFE.btn | (KNIFE.hit || 0); floorTick(); st.tick(play && !!(b & 1 || KNIFE.tap), play && !!(b & 2), play && S.keys.has('KeyR'));
  if (st.said) { toast(st.said.burst ? L('점사 모드로 변경했습니다.', 'Switched to burst-fire mode') : L('단발 모드로 변경했습니다.', 'Switched to semi-automatic')); st.said = null; }
}
// the count of rounds and the scope's glass
function csHud() {
  const g = csGunUp() && S.mode === 'walk' && !S.picking && !S.paused ? ARMS.state.gun : null; if (!g && !ARMS.csHud) return;
  if (!ARMS.csHud || !ARMS.set || ARMS.csHud.files !== ARMS.set.files) { if (!csSet()) return; if (ARMS.csHud) ARMS.csHud.remove(); ARMS.csHud = new (goMap() ? GoHud : CsHud)(ARMS.set.files, ARMS.cs); $('hud').prepend(ARMS.csHud.glass, ARMS.csHud.count); }
  ARMS.csHud.draw(g && g.id in ARMS.cs.NADES ? { id: g.id, left: ARMS.state.own.has(g.id) } : g, !!g && ZOOM.on, innerWidth, innerHeight, window.devicePixelRatio || 1);
}
function csZoom(dt) {
  if (ZOOM.t === undefined || (ZOOM.t >= ZOOM.time && (ZOOM.want || !ZOOM.at))) return; ZOOM.t = Math.min(ZOOM.time, ZOOM.t + dt);
  ZOOM.at = ZOOM.from + (ZOOM.to - ZOOM.from) * (ZOOM.t / ZOOM.time); if (!ZOOM.want && ZOOM.t >= ZOOM.time) ZOOM.at = 0; setFov();
}
function drawArms(dt) {
  if (csHands()) { csZoom(dt); csHud(); drawFloor(); } else { if (ZOOM.at) { ZOOM.at = 0; setFov(); } if (ARMS.csHud) { ARMS.csHud.remove(); ARMS.csHud = null; } }
  const zk = Math.max(0, Math.min(1, ZOOM.k + (ZOOM.on && !csHands() && S.mode === 'walk' ? dt : -dt) / 0.1)); if (zk !== ZOOM.k) { ZOOM.k = zk; setFov(); }
  ammoHud(); moveFlyers(dt);
  if (MARKS.mod && S.pvsMeshes && (S.boxed || 0) < S.pvsMeshes.length) { const m = S.pvsMeshes[S.boxed = (S.boxed || 0) + 1, S.boxed - 1]; MARKS.mod.boxes(m.geometry.attributes.position.array, m.userData.pvs.all); } // ahead of the first shot, a mesh a frame
  S.P.aimMax = ARMS.state && ARMS.state.gun && S.mode === 'walk' ? csHands() ? ARMS.state.speed : ARMS.state.gun.slow : 0;
  if (!ARMS.set || !armsOn() || S.mode !== 'walk' || S.picking || ARMS.set.cls !== armsWho()) { ZOOM.on = false; sniperDot(); armLoop(null); flameLight(null); gunFx(null); if (ARMS.state && S.mode !== 'walk') { ARMS.key = ARMS.state.key; ARMS.state = null; } return; }
  const { A, V } = ARMS;
  if (ARMS.state && ARMS.state.tick && !goHands()) ARMS.t = Math.max(ARMS.t, ARMS.state.ticks * TICK + S.acc); else ARMS.t += dt;
  if (!ARMS.state) { ARMS.t = 0; ZOOM.on = false; ARMS.state = new A.Hands(ARMS.set, ARMS.key || (csHands() ? modeOf() ? 3 : 2 : FINE_POINTER ? 1 : 3), csHands() ? csOwn() : ownAmmo(), csHands() ? CS_DOES : GUN_DOES); ARMS.sway = new V.Sway(); ARMS.lightAt = null; }
  const st = ARMS.state, f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), play = !S.paused && !S.settingsOpen;
  st.update(ARMS.t, play && !!(KNIFE.btn & 1 || KNIFE.tap), play && !!(KNIFE.btn & 2), swingHits(f)); strike(st);
  for (const e of st.events.splice(0)) if (e.loop !== undefined) armLoop(e.loop); else if (e === '#brass') FX.brass = true; else armSound(e);
  if (csHands() && !st.gun && !goMap()) { sniperDot(); gunFx(null); return; } // the knife: drawKnife
  const hidden = ZOOM.on || !handsShown(); sniperDot(); if (hidden && !FX.shots.length) { gunFx(null); return; } // the scope alone; nor a flash or a shell from hidden hands (CreateMuzzleFlashEffects)
  // the bob of the game's hands; TF2's do not trail behind a turning view
  const b = ARMS.sway.update(dt, Math.hypot(S.vel.x, S.vel.y), [f.x, f.y, f.z]);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), upv = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const m = new THREE.Matrix4().makeBasis(f, right.clone().negate(), upv).multiply(angleMatrix4([-b.v * 0.4, -b.l * 0.3, b.v * 0.5]));
  const at = camera.position.clone().addScaledVector(f, b.v * 0.4).addScaledVector(right, b.l * 0.2); at.z += b.v * 0.1;
  if (csHands() && !goMap()) { at.copy(camera.position).addScaledVector(f, b.v * 0.1).addScaledVector(right, b.l * 0.8).add(new THREE.Vector3(...b.drag)); at.z += b.v * 0.1; if (!st.spec.right) m.scale(CS_MIRROR); } // these are made for the left hand and turned round (cl_righthand 1, BuiltRightHanded 0)
  m.setPosition(at);
  const row = (a, o = 0) => new THREE.Matrix4().set(a[o], a[o + 1], a[o + 2], a[o + 3], a[o + 4], a[o + 5], a[o + 6], a[o + 7], a[o + 8], a[o + 9], a[o + 10], a[o + 11], 0, 0, 0, 1);
  const spot = (a, pose, w) => { const b = a && w.bones[a.bone]; return b ? m.clone().multiply(row(pose.weapon, a.bone * 12)).multiply(row(b.poseToBone).invert()).multiply(row(a.m)) : null; };
  if (FX.shots.length) { // from where the muzzle is in the motion of the shot alone: while the game predicts a shot it does not blend in the motion before (MaintainSequenceTransitions), so a gun turned aside to reload still sends them from its usual place
    const W = !goHands() && st.weapon.model, was = st.fades; st.fades = []; const e = W && W.muzzle && spot(W.muzzle, st.pose(), W); st.fades = was; let at = null;
    if (e) { knifeCam.fov = 2 * Math.atan(Math.tan(SET.vmFov * DEG / 2) * 3 / 4) / DEG; const v = new THREE.Vector3().setFromMatrixPosition(e.premultiply(new THREE.Matrix4().compose(camera.position, camera.quaternion, FX_ONE).invert())), k = Math.tan(camera.fov * DEG / 2) / Math.tan(knifeCam.fov * DEG / 2); v.x *= k; v.y *= k; at = v.applyQuaternion(camera.quaternion).add(camera.position).toArray(); }
    sendTracers(FX.muzzleAt = at);
  }
  if (hidden) { gunFx(null); return; }
  const pose = st.pose(), show = (pose.parts || [[ARMS.set.arms, pose.arms], [st.weapon.model, pose.weapon]]).concat(ARMS.set.pilot && st.gun && st.gun.spec.kind === 'flame' ? [[ARMS.set.pilot, pose.weapon]] : []).filter(([x, p]) => x && p).map(([x, p]) => [armObject(x), p]);
  if (goMap()) for (const [o] of show) for (const m of o.children) if (m.userData.part === 'silencer') m.visible = st.without !== 'silencer';
  for (const o of armsScene.children) o.visible = false;
  for (const [o, p] of show) {
    const B = o.userData.bones; if (B) { if (!B.value || B.value.image.data.length !== p.length) { if (B.value) B.value.dispose(); B.value = new THREE.DataTexture(new Float32Array(p.length), 3, p.length / 12, THREE.RGBAFormat, THREE.FloatType); } B.value.image.data.set(p); B.value.needsUpdate = true; }
    for (const { me, geo } of o.userData.skin) {
      skinMesh(me, p, geo.attributes.position.array, geo.attributes.normal.array);
      geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    }
    o.visible = true; o.matrix.copy(m); o.matrixWorldNeedsUpdate = true;
  }
  handLight(ARMS, V, ARMS.u, dt); handMirror(ARMS, armsScene);
  renderHands(armsScene, goMap() ? 54 : csHands() ? V.KNIFE_FOV : SET.vmFov); // viewmodel_fov
  const w = st.gun && !goHands() && pose.weapon && st.weapon.model;
  const from = w && (st.spots || w); gunFx(w ? { muzzle: spot(from.muzzle, pose, w), brass: spot(from.brass, pose, w) } : null);
}
// how many shots are left, as the game shows it, while a gun is in hand
function ammoHud() {
  const G = ARMS.hud; if (!G) return; if (csHands()) { G.hide(); return; } const st = ARMS.state, g = st && st.gun, own = ARMS.own;
  if (!g || !own || S.mode !== 'walk' || S.picking || S.paused || !armsOn()) { G.hide(); return; }
  G.draw({ clip: g.clip, left: g.left, most: own.max[g.spec.pool] + Math.max(0, g.spec.clip), red: S.team !== 3, t: ARMS.t, high: innerHeight, dpr: window.devicePixelRatio || 1 });
}
// the minigun's sound of the moment, round and round until another takes its place (CTFMinigun::WeaponSoundUpdate)
function armLoop(name) {
  if (name === (ARMS.loop || null)) return; ARMS.loop = name; if (ARMS.loopSrc) { try { ARMS.loopSrc.stop(); } catch {} ARMS.loopSrc = null; }
  if (name) armSound(name, true);
}
function armSound(name, loop = false) {
  ARMS.log.push(name); if (ARMS.log.length > 50) ARMS.log.shift(); // for tests
  const s = ARMS.A.SOUNDS[name]; if (!s || !audioCtx || snd('volume') <= 0) return;
  const w = s.waves[Math.floor(Math.random() * s.waves.length)], u8 = ARMS.set.files.get(w) || (ARMS.more && ARMS.more.get(w)), bufs = ARMS.bufs;
  if (!bufs.has(w)) bufs.set(w, u8 ? audioCtx.decodeAudioData(u8.slice().buffer).catch((err) => { console.warn('weapon sound', w, err); return null; }) : Promise.resolve(null));
  const turn = s.channel ? ARMS.turn = (ARMS.turn || 0) + 1 : 0;
  bufs.get(w).then((buf) => {
    if (!buf || (s.channel && turn !== ARMS.turn) || (loop && ARMS.loop !== name)) return;
    if (s.channel && ARMS.src) try { ARMS.src.stop(); } catch {}
    const src = audioCtx.createBufferSource(), gain = audioCtx.createGain(), p = s.pitch || [100, 100], vol = (Array.isArray(s.vol) ? s.vol[0] + Math.random() * (s.vol[1] - s.vol[0]) : s.vol) * (goMap() ? 1 / 0.72 : 1); // CS:GO: weapons at 1 in its table (ambient.js goMix)
    src.buffer = buf; src.playbackRate.value = (p[0] + Math.random() * (p[1] - p[0])) / 100; gain.gain.value = fxVolume(name === 'regenerate.touch' ? 'Regen' : /[.](miss|hitworld)$|^(slash|wall)$/.test(name) ? 'Hit' : /[.](single|fire|spin|wind(up|down)|airburstattack|chargeup|modeswitch|explode)$|^weapon_minigun.clipempty$/.test(name) ? 'Shots' : 'Draw') * vol;
    if (AMB.mixer && vol >= 0.15) AMB.mixer.duck(50, buf.duration / src.playbackRate.value);
    src.connect(gain).connect(audioCtx.bus); src.start(); if (s.channel) ARMS.src = src;
    if (loop) { src.loop = !/wind(up|down)$/.test(name); ARMS.loopSrc = src; }
  });
}

// ---------------------------------------------------------------- loop
let last = performance.now(), fpsT = 0, frames = 0, fps = 0;
// Everything of the map goes to the graphics card ahead of being seen, a little each frame: sent when it first comes into view, it
// made every new room stutter. Drawn once into a few pixels nobody sees.
const WARM = { cam: new THREE.PerspectiveCamera(90, 1, 1, 10), rt: null };
WARM.cam.layers.enableAll();
// CS:GO's drawn sun shadows (sunshadow.js): everything solid that is drawn stops the sun, except what the map says throws none
function setupSun(map) {
  if (S.sunShadow) { S.sunShadow.dispose(); S.sunShadow = null; }
  if (!map.sunny || !map.sunCol || NO_SUN) return;
  const b = map.bounds, size = b ? Math.hypot(...[0, 1, 2].map((k) => b.max[k] - b.min[k])) : 20000, X = S.sunShadow = new SunShadow(map.sunTo, map.sunCol, map.sunDark, shadowReach(map.entities), size, Math.min(renderer.capabilities.maxTextureSize, IS_IOS || !FINE_POINTER ? 2048 : 4096));
  const walk = (o, dark) => {
    const u = o.userData; if (u.sky3d || u.spawn || u.water) return; dark = dark || !!u.noShadow;
    const m = o.material; if (u.ropes) { X.add(o, null, true); return; }
    if (o.isMesh && !dark && m && m.isShaderMaterial && m.uniforms && (m.uniforms.lightmap || m.uniforms.cube || o.geometry.attributes.vlight) && !m.transparent && !m.polygonOffset && !(m.uniforms.unlit && m.uniforms.unlit.value && !m.uniforms.lightmap)) {
      const P = o.isBatchedMesh ? u.pvs : null; if (P && P.part && !P.dark) P.dark = P.part.map((i) => (map.props[i] && map.props[i].noShadow ? 1 : 0));
      X.add(o, P, !!P || (o.parent === S.group && !u.moves));
    }
    for (const c of o.children) walk(c, dark);
  };
  for (const o of S.group.children) walk(o, false);
  updateSun();
}
const NO_SUN = /[?&]nosun\b/.test(location.search); // for comparing pictures in tests
function updateSun() {
  const X = S.sunShadow; if (!X) return;
  if (Q().name === QUALITY.low.name || (GPUT && GPUT.now.nosun)) { sunUniforms.sunFar.value.set(0, 0); X.blank(renderer); return; } // those of the map alone
  X.update(renderer, camera.position, X.moved(performance.now()));
}
// one mesh of every kind of shader: these are sent before the map is shown, as making a shader is the longest stop of all
function firstOfKinds(list, had = new Set()) {
  const first = [];
  for (const o of list) {
    let fresh = false;
    o.traverse((x) => { for (const m of x.material ? [x.material].flat() : []) {
      const k = [m.type, m.vertexShader, m.fragmentShader, m.side, m.transparent, m.alphaTest > 0, !!m.map, !!m.alphaMap, !!m.vertexColors, m.fog, !!x.isBatchedMesh, !!x.isInstancedMesh, !!x.isSprite, JSON.stringify(m.defines || 0), Object.keys((x.geometry && x.geometry.attributes) || {}).join()].join('|');
      if (!had.has(k)) { had.add(k); fresh = true; }
    } });
    if (fresh) first.push(o);
  }
  return first;
}
// Asks for the shaders of these without waiting: the browser makes several at a time while the page goes on
const asked = new Set();
function askShaders(list) {
  const rt = WARM.rt || (WARM.rt = new THREE.WebGLRenderTarget(4, 4)), keep = renderer.getRenderTarget(); renderer.setRenderTarget(rt);
  for (const o of firstOfKinds(list, asked)) { const p = o.parent; try { renderer.compile(o, WARM.cam); } catch (err) { console.warn('shaders', err); } if (p && o.parent !== p) p.add(o); }
  renderer.setRenderTarget(keep);
}
function warmUp(ms, least = 0) {
  const list = S.toWarm;
  if (!list || !list.length) return;
  const t = performance.now(), rt = WARM.rt || (WARM.rt = new THREE.WebGLRenderTarget(4, 4)), keep = renderer.getRenderTarget(), info = renderer.autoClear;
  renderer.setRenderTarget(rt); renderer.autoClear = false;
  do {
    const o = list.pop(), hid = [];
    if (!o.parent) continue;
    // one triangle of each: its vertices, textures and shader are sent all the same, and a slow card has nothing to draw
    o.traverse((x) => { const d = x.geometry && x.geometry.drawRange; hid.push([x, x.visible, x.frustumCulled, d && d.start, d && d.count, x._multiDrawCount, x.isBatchedMesh && x._multiDrawCounts[0], x.isBatchedMesh && x._multiDrawStarts[0]]); x.visible = true; x.frustumCulled = false; if (d) x.geometry.setDrawRange(0, 3); if (x.isBatchedMesh) { x._multiDrawCount = 1; x._multiDrawCounts[0] = 3; x._multiDrawStarts[0] = 0; } });
    renderer.render(o, WARM.cam);
    for (const [x, v, f, from, n, runs, c0, s0] of hid.reverse()) { x.visible = v; x.frustumCulled = f; if (n !== undefined) x.geometry.setDrawRange(from, n); if (x.isBatchedMesh) { x._multiDrawCount = runs; x._multiDrawCounts[0] = c0; x._multiDrawStarts[0] = s0; } }
  } while (list.length && (--least > 0 || performance.now() - t < ms));
  renderer.setRenderTarget(keep); renderer.autoClear = info;
}
let GPUT = null; if (/[?&]gpu\b/.test(location.search)) import('./gputime.js').then((M) => {
  GPUT = new M.GpuTime();
  GPUT.set = (o) => {
    renderer.setPixelRatio(pixelRatio() * (o.small ? 0.5 : 1)); if (!S.fast) return; S.fast.skip = o.skip; S.fast.off = !!o.three; S.fast.stale = true;
    for (const f of S.fast.list) cullLayer(f.mesh);
  };
}).catch(() => {});
const LOOSE = [];
function looseObjects() { // anew every frame: marks come and go
  const all = S.group.children, F = S.fast; if (!F || F.off) return all;
  LOOSE.length = 0; for (const o of all) if (!(o.userData.fast && o.isBatchedMesh)) LOOSE.push(o); // the sky room's others are drawn by three when one is in that room
  return LOOSE;
}
function frame(now) {
  requestAnimationFrame(frame);
  const realDt = (now - last) / 1000, dt = Math.min(0.05, realDt); last = now;
  if (!S.map || $('hud').style.display === 'none') return;
  if (GPUT) { GPUT.start(renderer); GPUT.part('warm'); }
  autoResolution(realDt);
  if (!S.picking) step(dt);
  warmUp(S.picking ? 12 : 2);
  if (S.toReady && S.toReady.length) { const t = performance.now(), most = S.picking ? 12 : 1.5; do readyBrush(S.toReady.pop()); while (S.toReady.length && performance.now() - t < most); }
  if (SET.speedo) updateSpeedo();
  updateCross();
  for (const o of S.group.children) if (o.userData.spawn) o.visible = SET.markers && o.position.distanceToSquared(S.pos) > 140 * 140;
  if (S.sky) { S.sky.position.copy(camera.position); S.sky.updateMatrix(); S.sky.matrixWorldNeedsUpdate = true; }
  updateAreas();
  updatePortalWindows();
  updatePvs();
  updateAnims(); if (GPUT) GPUT.part('shadows'); updateSun(); if (GPUT) GPUT.part(null);
  WATER.time.value = now / 1000;
  setFog(S.ents.fog.at(S.ents.time, viewForward()));
  updateLights(dt); updateAmbient(realDt);
  applyExposure(dt); WATER.seen = waterSeen(); const fogKeep = waterFog(), colors = ccBegin();
  // three goes over every object in every pass: those drawn by fastdraw.js, which never move, are not there for it meanwhile
  const all = S.group.children; S.group.children = looseObjects();
  try {
    scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false; // once, not before every pass
    if (WATER.meshes.length) renderWithWater(); else renderView();
  } finally { scene.matrixWorldAutoUpdate = true; S.group.children = all; }
  if (S.collView) showTriggers();
  drawFx();
  if (GPUT) GPUT.part('hands'); drawKnife(dt); drawArms(dt); if (GPUT) GPUT.part('finish'); ccEnd(colors); if (GPUT) GPUT.end(); drawBlind(dt); attackUi();
  if (S.note && S.note.length && !S.picking) showMapNote();
  if (KEYS.due && !S.picking) { KEYS.due = false; showKeys(true, now + 10000); }
  if (KEYS.till && now > KEYS.till) showKeys(false);
  if (fogKeep) { fogBack(fogKeep.fog); scene.background = fogKeep.bg; }
  // the recent card's picture: reading the screen back stops everything for a moment, so while in the map it is taken once only, the first time
  // nothing moves; after that when the menu opens and when the map is left (the user's choice)
  if (THUMB.due) { THUMB.due = false; grabThumb(now); }
  if (!THUMB.first) { const c = camera.position, q = camera.quaternion, v = THUMB.view || (THUMB.view = { p: c.clone(), q: q.clone(), at: now });
    if (v.p.distanceToSquared(c) > 0.01 || Math.abs(v.q.dot(q)) < 0.999999) { v.p.copy(c); v.q.copy(q); v.at = now; }
    if (now - THUMB.t > 8000 && now - v.at > 1500) { THUMB.first = true; grabThumb(now); } }
  frames++; fpsT += realDt; // real time: dt is capped, which would hide frame rates under 20
  if (fpsT > 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }
  showPos();
}
requestAnimationFrame(frame);

// for automated checks

// ---------------------------------------------------------------- pause menu (Esc / ☰)
// The title's menu over the dimmed game. The world keeps going (doors, trains); only the player stops.
function updatePauseUi() {
  if (!S.map) return;
  const team = teamOf(S.team);
  $('pClass').textContent = `${team ? teamLabel(team) + ' · ' : ''}${S.P.cls.name}${FINE_POINTER ? ' · ,' : ''}`;
  const n = S.map.spawns.length;
  const g = spawnGroupOf(S.spawnIdx);
  $('pSpawn').textContent = n ? `${L('지금', 'Now')}: ${g ? g.shown : L('스폰', 'spawn')}${FINE_POINTER ? L(' · Y: 처음부터', ' · Y: restart') : ''}` : L('스폰 지점 없음', 'No spawn points');
  const ONOFF = (on) => (on ? L('켬', 'on') : L('끔', 'off'));
  $('pGameItem').style.display = FILE_MAP.now ? '' : 'none';
  $('pGame').textContent = playing().label;
  { const o = GAME_LIST.filter((g) => g !== playing()); $('pGameTl').textContent = o.length === 1 ? L(`${o[0].label}로 다시 열기`, `Open again as ${o[0].label}`) : L('다른 게임으로 다시 열기', 'Open again as another game'); }
  $('pMode').textContent = ONOFF(S.mode !== 'walk');
  $('pModeTl').textContent = `${L('벽 통과, 중력 없이 날기', 'Fly through walls, no gravity')}${FINE_POINTER ? ' · F' : ''}`;
  $('qNoclip').classList.toggle('on', S.mode !== 'walk');
  $('pColl').textContent = ONOFF(S.collView);
  $('pGyro').textContent = ONOFF(S.gyro);
  if ($('pFull')) $('pFull').textContent = ONOFF(isFullscreen()); // no full screen item in the app
  // PC: whether Ctrl+W is safe right now
  if ($('pFullTl') && KB_LOCK) $('pFullTl').textContent = !isFullscreen() ? L('켜면 Ctrl 앉기 가능 · Esc 길게 누르면 해제', 'Turn on to crouch with Ctrl · hold Esc to leave')
    : kbLocked ? L('키보드 잠금: 켬 · Ctrl 앉기 가능 · Esc 길게 누르면 해제', 'Keyboard lock: on · crouch with Ctrl · hold Esc to leave')
    : L(`키보드 잠금 실패 (${kbError || '대기 중'}) · C로 앉으세요`, `Keyboard lock failed (${kbError || 'waiting'}) · crouch with C`);
  $('pMap').textContent = (S.mapName || '').replace(/\.(bsp|vmf)$/i, '');
}
function openPause() {
  if (!inMap() || S.paused || S.picking) return;
  if (document.pointerLockElement) document.exitPointerLock();
  S.keys.clear(); S.move.x = S.move.y = 0; S.up = S.down = false;
  showScore(false, false, true);
  S.paused = THUMB.due = true;
  updatePauseUi();
  $('pause').classList.add('on');
  selectPause(0);
}
function closePause(relock) {
  if (!S.paused) return;
  S.paused = false; S.resumedAt = performance.now();
  $('pause').classList.remove('on', 'quick');
  closePops();
  if (relock && FINE_POINTER) lockMouse();
}
const pauseItems = () => [...document.querySelectorAll('#pMenu .ti')].filter((el) => el.offsetParent !== null);
function selectPause(i) {
  const items = pauseItems();
  items.forEach((el, k) => el.classList.toggle('sel', k === Math.max(0, Math.min(items.length - 1, i))));
}
const CONTROLS_PC = EN ? [['W A S D', 'Move'], ['Space', 'Jump'], ['C or Ctrl', 'Crouch'], ['Shift', 'Faster in noclip · walk quietly (Counter-Strike)'], ['E', 'Use (the button or door you aim at)'], ['Mouse', 'Look around (click the screen to lock the mouse)'], ['Left / right click', 'Shoot, swing the melee weapon · Counter-Strike: slash / stab'], ['1–5, wheel', 'Switch weapons'],
  ['F', 'Noclip on/off'], ['[ / ]', 'Noclip speed down / up by 100'], ['R', 'Reload'], ['Y', 'Restart from your team\'s first spawn'], ['Z', 'Save a checkpoint (on the ground)'], ['X', 'Back to the checkpoint'], ['T', 'Set up a stand-in to shoot at; hold to remove the one you aim at, or all if you aim at none (Counter-Strike)'], [',', 'Change class'], ['V', 'Collision view'], ['M', 'Markers (spawn points, boxes for props with missing models)'], ['Tab', 'Map info (while held)'], ['P', 'Speedometer'], ['H', 'Show or hide the key list'], ['Esc', 'Menu'], ...(navigator.keyboard && navigator.keyboard.lock ? [['Hold Esc', 'Leave full screen']] : [])]
  : [['W A S D', '이동'], ['Space', '점프'], ['C 또는 Ctrl', '앉기'], ['Shift', '노클립 중 빠르게 · 조용히 걷기 (카운터 스트라이크)'], ['E', '사용 (조준점의 버튼·문)'], ['마우스', '둘러보기 (화면을 클릭하면 마우스 고정)'], ['왼쪽 · 오른쪽 클릭', '쏘기, 근접 무기 휘두르기 · 카운터 스트라이크는 베기 · 찌르기'], ['1~5 · 휠', '무기 바꾸기'],
  ['F', '노클립 켜기·끄기'], ['[ / ]', '노클립 속도 100씩 줄이기 / 늘리기'], ['R', '재장전'], ['Y', '다시 시작 (팀의 첫 스폰으로)'], ['Z', '체크포인트 저장 (땅에서만)'], ['X', '체크포인트로 가기'], ['T', '분신 세우기 · 길게 누르면 조준한 분신, 조준한 것이 없으면 모두 지우기 (카운터 스트라이크)'], [',', '병과 변경'], ['V', '충돌 보기'], ['M', '마커 (스폰 위치·모델 없는 프롭 상자)'], ['Tab', '맵 정보 (누르는 동안)'], ['P', '속도계'], ['H', '키 안내 켜기·끄기'], ['Esc', '메뉴'], ...(navigator.keyboard && navigator.keyboard.lock ? [['Esc 길게', '전체 화면 나가기']] : [])];
const CONTROLS_TOUCH = EN ? [['Left half', 'Where you press is the joystick center: drag to move'], ['Right half', 'Drag to look around'], ['Jump / Crouch', 'Up / down in noclip'], ['Noclip · Spawn · Settings', 'Top left, next to the menu button'],
  ['Use', 'Use the button or door you aim at'], ['Attack', 'Swing the melee weapon in hand'], ['☰', 'Menu'], ['Gyro', 'Turn it on in the menu to look around by tilting the phone']]
  : [['왼쪽 절반', '누른 자리가 조이스틱 중심: 끌어서 이동'], ['오른쪽 절반', '끌어서 둘러보기'], ['점프 / 앉기', '노클립 중에는 위로 / 아래로'], ['노클립 · 스폰 · 설정', '왼쪽 위, 메뉴 버튼 옆'],
  ['사용', '조준점의 버튼·문 작동'], ['공격', '손에 든 근접 무기 휘두르기'], ['☰', '메뉴'], ['자이로', '메뉴에서 켜면 폰을 기울여 둘러보기']];
const PAUSE_ACTIONS = {
  resume: () => closePause(true),
  class: () => { closePause(false); openPicker(false); },
  spawn: () => {
    const gs = S.spawnGroups || [];
    if (!gs.length) { toast(L('이 맵에는 스폰 지점이 없어요', 'This map has no spawn points')); return; }
    const cur = spawnGroupOf(S.spawnIdx);
    const teams = [...new Set(gs.map((g) => g.team))];
    let pick = cur;
    $('spawnList').innerHTML = teams.map((t) => `<div class="sgroup"><h4 class="${t === 'RED' ? 'red' : t === 'BLU' ? 'blu' : ''}">${t ? teamLabel(t) : L('공용', 'Neutral')}</h4><div class="opts">` +
      gs.filter((g) => g.team === t).map((g) => `<button data-sg="${gs.indexOf(g)}" class="${g === cur ? 'on' : ''}">${esc(g.label.replace(/^(RED|BLU|공용|Neutral) /, ''))}<small>${L(`${g.idx.length}곳`, `${g.idx.length} spots`)}</small></button>`).join('') + '</div></div>').join('');
    const go = () => { if (pick) { useSpawnGroup(pick); closePause(true); } };
    // like the old options dialogs: click selects, 이동 (or a double click) applies
    for (const b of $('spawnList').querySelectorAll('[data-sg]')) {
      b.onclick = () => { pick = gs[Number(b.dataset.sg)]; for (const o of $('spawnList').querySelectorAll('[data-sg]')) o.classList.toggle('on', o === b); };
      b.ondblclick = go;
    }
    $('spawnGo').onclick = go;
    openPop('spawnPop');
  },
  game: () => switchGame(),
  mode: () => toggleMode(),
  coll: () => toggleColl(),
  gyro: () => toggleGyro().then(updatePauseUi),
  info: () => { closePause(false); showScore(true, true); },
  controls: () => {
    $('ctrlTable').innerHTML = (FINE_POINTER ? CONTROLS_PC : CONTROLS_TOUCH).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('');
    openPop('ctrlPop');
  },
  settings: () => openSettings(),
  title: () => { closePause(false); showTitle(); },
};
// Full screen hides the browser's own bars on a phone. iPhone Safari cannot do it for a page: there the item tells
// how to put the site on the home screen, which opens it full screen (manifest display: fullscreen).
const FS_ROOT = document.documentElement;
const STANDALONE = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
const CAN_FS = !!(FS_ROOT.requestFullscreen || FS_ROOT.webkitRequestFullscreen) && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
function isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
if (IN_ANDROID_APP || STANDALONE) $('pFullItem').remove();
// PC: the same item toggles full screen; there it is about the keyboard, and the iPhone info button is not needed
else if (FINE_POINTER) {
  const lock = !!(navigator.keyboard && navigator.keyboard.lock);
  $('pFullTl').textContent = lock ? L('Ctrl 앉기 가능 · Esc 길게 누르면 해제', 'Crouch with Ctrl · hold Esc to leave') : L('Esc 길게 누르면 해제', 'Hold Esc to leave');
  // the ⓘ explains on hover why full screen matters for Ctrl (the phone's info pop-up is about Safari)
  const tip = document.createElement('span');
  tip.className = 'ptip';
  tip.textContent = lock
    ? EN ? 'Without full screen, Ctrl is awkward: in a window Ctrl+W is the browser\'s "close tab", so a leave-page prompt pops up every time you crouch-walk forward. In full screen the game gets the whole keyboard and Ctrl+W crouch-walks freely.' : '전체 화면을 켜지 않으면 Ctrl을 쓰는 조작이 불편합니다. 창 모드에서 Ctrl+W는 브라우저의 "탭 닫기"라서, 앉아서 앞으로 갈 때마다 나가기 확인 창이 뜹니다. 전체 화면에서는 키보드 전체를 게임이 받아서 Ctrl+W로 마음껏 앉아 걸을 수 있습니다.'
    : EN ? 'This browser cannot block Ctrl+W (close tab) even in full screen. Crouch with C. In Chrome or Edge you can crouch with Ctrl in full screen.' : '이 브라우저는 전체 화면에서도 Ctrl+W(탭 닫기)를 막지 못합니다. 앉기는 C 키를 쓰세요. 크롬이나 엣지에서는 전체 화면일 때 Ctrl로 앉을 수 있습니다.';
  $('pFullInfo').append(tip);
  $('pFullInfo').setAttribute('aria-label', tip.textContent);
}
PAUSE_ACTIONS.full = () => {
  if (!CAN_FS) { openPop('fullPop'); return; }
  let r;
  try {
    if (isFullscreen()) r = (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else { lockKeys(); r = (FS_ROOT.requestFullscreen || FS_ROOT.webkitRequestFullscreen).call(FS_ROOT, { navigationUI: 'hide' }); }
  } catch {}
  if (r && r.catch) r.catch(() => toast(L('이 브라우저는 전체 화면을 막았어요', 'This browser blocked full screen')));
};
// PC (Chrome, Edge): in full screen the page takes the whole keyboard (Keyboard Lock), so Ctrl+W crouches and walks
// instead of closing the tab, like in TF2. A short Esc still reaches the page (menu); holding Esc leaves full screen.
const KB_LOCK = FINE_POINTER && !!(navigator.keyboard && navigator.keyboard.lock);
let kbLocked = false, kbError = ''; // kbError: why the last lock failed (shown in the menu)
// asked in the click that enters full screen and again once it is on: the lock only works in a page-requested full
// screen (not F11), and some setups refuse it when it comes after the fact
function lockKeys() {
  if (!KB_LOCK) return;
  navigator.keyboard.lock().then(() => { kbLocked = isFullscreen(); kbError = ''; if (S.paused) updatePauseUi(); },
    (err) => { kbLocked = false; kbError = (err && (err.name || err.message)) || L('알 수 없음', 'unknown'); if (isFullscreen()) toast(L('키보드 잠금 실패: Ctrl+W가 탭을 닫을 수 있어요 (C로 앉기)', 'Keyboard lock failed: Ctrl+W may close the tab (crouch with C)'), 3500); if (S.paused) updatePauseUi(); });
}
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => {
  if (!KB_LOCK) return;
  if (isFullscreen()) lockKeys();
  else { navigator.keyboard.unlock(); kbLocked = false; }
});
// entering a map on PC: full screen right away (setting "맵에 들어갈 때 전체 화면")
function autoFullscreen() {
  if (!KB_LOCK || !CAN_FS || SET.autoFull === false || isFullscreen()) return;
  lockKeys();
  try { const r = FS_ROOT.requestFullscreen({ navigationUI: 'hide' }); if (r && r.catch) r.catch(() => {}); } catch {}
}
// holding Esc (to leave full screen) sends Esc many times a second: only the first counts, or the pause menu
// flickers. Under keyboard lock the repeats need not be marked e.repeat (they can come as fresh presses), so any Esc
// within 250 ms of the previous one is dropped too; a held key keeps that window open until it is let go.
let escAt = -1e9;
// under keyboard lock a short Esc goes to the game: a small line drops in at the top saying how to leave full screen,
// gone 5 s after the last Esc (held Esc keeps it) or when full screen ends
let escHintTimer = 0;
function escHint(on) {
  clearTimeout(escHintTimer);
  $('escHint').classList.toggle('on', on);
  if (on) escHintTimer = setTimeout(() => escHint(false), 5000);
}
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { if (!isFullscreen()) escHint(false); });
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  if (KB_LOCK && isFullscreen()) escHint(true);
  const now = performance.now(), burst = now - escAt < 250;
  escAt = now;
  if (e.repeat || burst) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
// in full screen the page gets Ctrl+W, Ctrl+T...: nothing of the browser's may run, in a menu or the class picker too
addEventListener('keydown', (e) => { if (KB_LOCK && isFullscreen() && e.ctrlKey && !e.metaKey) e.preventDefault(); }, true);
// should Ctrl+W still reach the browser (no lock: window mode, F11, Firefox), leaving from a map asks first
addEventListener('beforeunload', (e) => { if (FINE_POINTER && inMap()) { e.preventDefault(); e.returnValue = ''; } });
// the title has the same full screen switch (full screen stays on when leaving a map: this is the way out there too)
if (!CAN_FS || IN_ANDROID_APP || STANDALONE) $('tFullBtn').remove();
else {
  const tf = () => { $('tFullBtn').classList.toggle('on', isFullscreen()); $('tFullBtn').title = isFullscreen() ? L('전체 화면 끄기', 'Exit full screen') : L('전체 화면', 'Full screen'); };
  $('tFullBtn').onclick = () => { PAUSE_ACTIONS.full(); $('tFullBtn').blur(); };
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, tf);
  tf();
}
// the app and a home-screen web app have no full screen item (removed above), so no info button either
if ($('pFullInfo')) $('pFullInfo').addEventListener('click', (e) => { e.stopPropagation(); if (!FINE_POINTER) openPop('fullPop'); }); // PC: hover shows it
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { if (S.paused) updatePauseUi(); });
for (const el of document.querySelectorAll('#pMenu [data-p]')) el.addEventListener('click', () => PAUSE_ACTIONS[el.dataset.p]());
$('pause').addEventListener('pointerover', (e) => {
  const el = e.target.closest && e.target.closest('#pMenu .ti');
  if (el && e.pointerType === 'mouse') selectPause(pauseItems().indexOf(el));
});
$('pauseBtn').onclick = () => openPause();
// phones: the things used most sit next to the menu button instead of inside the pause menu
$('qNoclip').onclick = () => toggleMode();
$('qSpawn').onclick = () => { openPause(); $('pause').classList.add('quick'); PAUSE_ACTIONS.spawn(); if (!$('spawnPop').classList.contains('on')) closePause(false); };
$('qSettings').onclick = () => openSettings();
function pauseKey(e) {
  if (document.querySelector('#pause .tpop.on')) { if (e.code === 'Escape') { e.preventDefault(); closePops(); } return; }
  const items = pauseItems(), cur = items.findIndex((el) => el.classList.contains('sel'));
  // Esc again resumes. Take the mouse back when the key comes up: asked for on keydown, the browser's own Esc
  // handling released it again at once and the menu came straight back
  if (e.code === 'Escape') { e.preventDefault(); closePause(false); S.relockOnEscUp = FINE_POINTER; }
  else if (e.code === 'ArrowDown') { e.preventDefault(); selectPause(cur + 1); }
  else if (e.code === 'ArrowUp') { e.preventDefault(); selectPause(cur - 1); }
  else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && cur >= 0) { e.preventDefault(); items[cur].click(); }
  else if (e.code === 'KeyF') toggleMode();
  else if (e.code === 'KeyV' && !e.repeat) toggleColl();
  else if (e.code === 'KeyM' && !e.repeat) setMarkers(!SET.markers);
}

// ---------------------------------------------------------------- title screen
// Menu on the left (arrow keys / Enter or the mouse), recent maps as cards along the bottom with a picture of
// where the user last stood, the background art pushing in slowly, and the title music (music.js).
var TITLE = null; // var: applySettingEffects may call applyMusic before this runs
const THUMB = { t: 0, key: '' };
const RECENT_KEY = 'spawnpoint.recent', THUMB_KEY = 'spawnpoint.thumb:';
// the bundled sample map is gone (1.12.3): its old cards are dropped
const readRecent = () => { try { return (JSON.parse(localStorage.getItem(RECENT_KEY)) || []).filter((r) => r.src !== 'demo'); } catch { return []; } };
function noteRecent(name) {
  const file = mapKey(name), base = file.replace(/\.(bsp|vmf)$/, ''), from = hostedGame(base, S.map.game), hosted = from && !MAPS.folder.has(file);
  const key = hosted ? keptName(from, file) : file;
  const official = IN_ANDROID_APP && OFFICIAL.sc && OFFICIAL.sc.maps().some((m) => m.name === base);
  const community = HOSTED.opening && HOSTED.opening.name === base && HOSTED.opening;
  HOSTED.opening = null;
  const src = community ? 'community' : hosted ? 'hosted' : official ? 'official' : 'file';
  const list = [{ key, label: base, src, ...(community ? { game: community.game } : hosted ? { game: from.id } : {}) }, ...readRecent().filter((r) => r.key !== key)];
  for (const r of list.slice(6)) localStorage.removeItem(THUMB_KEY + r.key);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6))); } catch {}
  THUMB.key = key;
}
// a small picture of the current view for the recent card; must run right after renderer.render
const thumbCanvas = document.createElement('canvas');
function grabThumb(now) {
  THUMB.t = now;
  if (!THUMB.key || S.picking) return;
  const src = renderer.domElement, w = thumbCanvas.width = 320, h = thumbCanvas.height = 180;
  const k = Math.max(w / src.width, h / src.height), sw = w / k, sh = h / k;
  try {
    thumbCanvas.getContext('2d').drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, w, h);
    localStorage.setItem(THUMB_KEY + THUMB.key, thumbCanvas.toDataURL('image/jpeg', 0.72));
  } catch { /* storage full: the card keeps its old picture */ }
}
function renderRecent() {
  if (!TITLE) return; // called from the map list before this section ran
  const list = readRecent();
  const avail = (r) => r.src === 'community' ? !!communityMap(r.label) : r.src === 'official' ? !!(OFFICIAL.sc || hostedGame(r.label)) : r.src === 'hosted' ? !!hostedGame(r.label, r.game) || MAPS.folder.has(r.key) : IN_ANDROID_APP ? false : MAPS.folder.has(r.key) || !!MAPS.index.cache[r.key];
  $('tRecent').innerHTML = list.length ? '<span class="rl">Recent</span>' + list.map((r) => {
    const th = localStorage.getItem(THUMB_KEY + r.key);
    return `<div class="rc${avail(r) ? '' : ' off'}" data-key="${esc(r.key)}" title="${avail(r) ? '' : esc(IN_ANDROID_APP ? L('파일로 연 맵은 맵 파일 열기로 다시 고르세요', 'Maps opened from a file: pick it again with Open map file') : L('게임 폴더를 다시 연결하면 열 수 있습니다', 'Link the game folder again to open it'))}">` +
      `<div class="th"${th ? ` style="background-image:url(${th})"` : ''}></div><div class="nm">${esc(r.label)}</div></div>`;
  }).join('') : '';
}
$('tRecent').addEventListener('click', (e) => {
  const c = e.target.closest('.rc'); if (!c) return;
  const r = readRecent().find((x) => x.key === c.dataset.key); if (!r) return;
  if (r.src === 'community') askDownload(r.label, COMMUNITY + r.label, () => openCommunity(r.label, r.game));
  else if ((r.src === 'official' || r.src === 'hosted') && hostedGame(r.label, r.game) && !MAPS.folder.has(r.key)) askDownload(r.label, keptName(hostedGame(r.label, r.game), r.label), () => openHosted(r.label, r.game));
  else if (r.src === 'official') askDownload(r.label, null, () => openOfficial(r.label));
  else if (IN_ANDROID_APP) status(L(`${r.label}: 파일로 연 맵입니다. 맵 파일 열기로 다시 골라 주세요.`, `${r.label} was opened from a file. Pick it again with Open map file.`));
  else openMapByName(r.key);
});

// title backgrounds: well-known maps shown with a sense of space, each used with its author's permission.
// One is picked at random per visit; focus is the vanishing point the picture pushes in towards (and the
// part a phone held upright keeps).
const TITLE_BGS = [
  { src: 'title/bg_jump_destination_v2.webp', map: 'jump_destination_v2', by: 'TF2RJweekly', focus: '68% 38%' },
  { src: 'title/bg_sp_a1_intro1.webp', map: 'sp_a1_intro1', by: 'SploxLabs', focus: '52% 45%' },
  { src: 'title/bg_c1a0.webp', map: 'c1a0', by: 'heyimgoingtoplaygames', focus: '45% 50%' },
  { src: 'title/bg_jump_inimica.webp', map: 'jump_inimica', by: 'mmarc', focus: '55% 45%' },
  { src: 'title/bg_pl_badwater.webp', map: 'pl_badwater', by: 'Spawnpoint', focus: '55% 50%', motion: 'out' },
  // two shots, the camera stepping back between them: the nearer one pulls back, then fades into the wider one
  { src: 'title/bg_cs_office.webp', map: 'cs_office', by: 'Spawnpoint', focus: '45% 50%', from: 'title/bg_cs_office_near.webp' },
].filter((bg, _, all) => {
  // ?bg=<map> keeps only that map's picture (for checking one)
  const want = new URLSearchParams(location.search).get('bg');
  return !want || !all.some((b) => b.map === want) || bg.map === want;
});
// motion: 'in' (default) pushes in toward focus, 'out' starts pushed in and pulls back to the whole picture;
// zoom is how far (1.16); from is a nearer shot laid on top that pulls back for 8 s and then fades into src (which stays still).
// slideshow: push in for 12 s, hold 8 s, then fade to the next map (with one picture it just stays).
const BG = { i: -1, timer: 0, queue: [] };
function showBg(fresh) {
  clearTimeout(BG.timer);
  // a random first picture, then every other one in turn; after a full round, a new random start
  // (not the picture just shown). Coming back from a map carries on with the round.
  if (!BG.queue.length) {
    const n = TITLE_BGS.length;
    let start = Math.floor(Math.random() * n);
    if (n > 1 && start === BG.i) start = (start + 1 + Math.floor(Math.random() * (n - 1))) % n;
    BG.queue = Array.from({ length: n }, (_, k) => (start + k) % n);
  }
  const i = BG.queue.shift();
  const box = $('tBg'), old = [...box.children];
  if (fresh || i !== BG.i) {
    BG.i = i;
    const bg = TITLE_BGS[i], el = document.createElement('div');
    el.className = 'tbgl' + (fresh ? ' in' : '') + (bg.from ? ' still' : bg.motion === 'out' ? ' out' : '');
    el.style.backgroundImage = `url(${bg.src})`;
    el.style.backgroundPosition = el.style.transformOrigin = bg.focus;
    if (bg.zoom) el.style.setProperty('--z', bg.zoom);
    if (bg.from) {
      const f = document.createElement('div');
      f.className = 'tbgf';
      f.style.backgroundImage = `url(${bg.from})`;
      f.style.backgroundPosition = f.style.transformOrigin = bg.focus;
      el.appendChild(f);
    }
    if (titleMotionOn()) el.classList.add('go');
    box.appendChild(el);
    if (fresh) old.forEach((o) => o.remove());
    else { void el.offsetWidth; el.classList.add('in'); setTimeout(() => old.forEach((o) => o.remove()), 2600); }
    $('tCredit').innerHTML = `<b>${esc(bg.map)}</b> · ${L('스크린샷', 'screenshot by')} ${esc(bg.by)}`;
  }
  if (TITLE_BGS.length > 1) BG.timer = setTimeout(() => { if (titleShown()) showBg(false); }, 12000 + 8000);
}
const pushIn = () => showBg(true);
// the slow push into the title picture: on unless turned off in the settings, whatever the device's "reduce motion" says
// (a saved null from before this default still means on)
function titleMotionOn() { return SET.titleMotion !== false; }
function applyTitleMotion() { for (const el of $('tBg').children) el.classList.toggle('go', titleMotionOn()); }
const titleShown = () => $('start').style.display !== 'none';
function leaveTitle(name) {
  noteRecent(name);
  THUMB.t = performance.now() - 5000; THUMB.first = THUMB.due = false; THUMB.view = null; // first picture about 3 s in
  closePops();
  $('start').style.display = 'none';
  clearTimeout(BG.timer);
  document.body.classList.add('inmap');
  applyMusic();
}
function showTitle() {
  if (S.paused) closePause(false);
  showScore(false, false, true);
  if (S.map) { renderView(); grabThumb(performance.now()); } // the view as it was left
  if (AMB.mixer) AMB.mixer.silence();
  $('hud').style.display = 'none';
  $('start').style.display = '';
  document.body.classList.remove('inmap');
  renderRecent(); pushIn(); selectTitle(0);
  applyMusic();
}

// popups (map list, game folder)
var GAME_ASK = null; // the game window is open: what to do if it closes without an answer
function openPop(id) { closePops(); $(id).classList.add('on'); }
function closePops() { if (GAME_ASK) { const f = GAME_ASK; GAME_ASK = null; f(); } for (const p of document.querySelectorAll('.tpop.on')) p.classList.remove('on'); }
for (const p of document.querySelectorAll('.tpop')) p.addEventListener('click', (e) => { if (e.target === p || e.target.closest('[data-close]')) { closePops(); if ($('pause').classList.contains('quick')) closePause(false); } });

const ACTIONS = {
  official: () => { MAPS.mode = 'folder'; $('mapsTitle').textContent = L('공식 맵', 'Official maps'); renderOfficial(); openPop('mapsPop'); },
  maps: () => { MAPS.mode = 'folder'; $('mapsTitle').textContent = L('맵 목록', 'Map list'); renderMapList(); openPop('mapsPop'); if (FINE_POINTER) $('mapSearch').focus(); },
  hosted: () => { MAPS.mode = 'hosted'; $('mapsTitle').textContent = L('공식 맵', 'Official maps'); renderHosted(); openPop('mapsPop'); if (FINE_POINTER) $('mapSearch').focus(); },
  community: () => { MAPS.mode = 'community'; $('mapsTitle').textContent = L('커뮤니티 맵', 'Community maps'); $('mapSearch').value = ''; renderCommunity(); openPop('mapsPop'); if (FINE_POINTER) $('mapSearch').focus(); },
  folder: () => openPop('folderPop'),
  settings: () => openSettings(),
};
for (const el of document.querySelectorAll('#tMenu [data-act]')) if (ACTIONS[el.dataset.act]) el.addEventListener('click', ACTIONS[el.dataset.act]);
if (IS_IOS) $('folderLabel').textContent = L('게임 VPK 파일 연결', 'Link game VPK files');
if (MOBILE_WEB) $('folderItem').classList.add('gone');

// keyboard: up/down through the menu, down again into the recent cards, left/right along them, Enter
const titleItems = () => [...document.querySelectorAll('#tMenu .ti, #tRecent .rc')].filter((el) => el.offsetParent !== null);
function selectTitle(i) {
  const items = titleItems();
  for (const el of items) el.classList.remove('sel');
  if (!items.length) return;
  const el = items[Math.max(0, Math.min(items.length - 1, i))];
  el.classList.add('sel');
  if (el.classList.contains('rc')) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
$('start').addEventListener('pointerover', (e) => {
  const el = e.target.closest && e.target.closest('#tMenu .ti, #tRecent .rc');
  if (el && e.pointerType === 'mouse') selectTitle(titleItems().indexOf(el));
});
addEventListener('keydown', (e) => {
  if (!titleShown() || S.settingsOpen || S.picking) return;
  if (document.querySelector('.tpop.on')) { if (e.code === 'Escape') { e.preventDefault(); closePops(); } return; }
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  const items = titleItems(), cur = items.findIndex((el) => el.classList.contains('sel'));
  const menuN = items.filter((el) => el.classList.contains('ti')).length;
  const inCards = cur >= menuN;
  let to = null;
  if (e.code === 'ArrowDown') to = cur < 0 ? 0 : inCards ? cur : cur + 1;
  else if (e.code === 'ArrowUp') to = cur < 0 ? 0 : inCards ? menuN - 1 : cur - 1;
  else if (e.code === 'ArrowRight' && inCards) to = cur + 1;
  else if (e.code === 'ArrowLeft' && inCards) to = cur - 1;
  else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && cur >= 0) { e.preventDefault(); items[cur].click(); return; }
  if (to === null) return;
  e.preventDefault();
  selectTitle(to);
}, true);

// title music: plays while the title is up and its volume is above zero; browsers start it on the first tap or key
// While the page is in the background the music is stopped: Android pauses the app's WebView when the file
// picker opens, and the starved audio thread crackles (and nobody hears the title from another app anyway)
const pageAway = () => document.hidden || (IN_ANDROID_APP && !document.hasFocus());
function applyMusic() {
  if (!TITLE) return;
  $('musicBtn').classList.toggle('off', !(SET.music > 0));
  TITLE.music.setLevel(SET.music * 0.8);
  if (pageAway()) { if (TITLE.music.playing) TITLE.music.stop(0.15); return; }
  if (SET.music > 0 && titleShown()) TITLE.music.start(TITLE.music.playing ? 0.3 : 3);
  else if (TITLE.music.playing) TITLE.music.stop(titleShown() ? 0.5 : 2);
}
TITLE = { music: titleMusic(), lastMusic: SET.music || SETTINGS_DEFAULT.music };
$('musicBtn').onclick = () => {
  if (SET.music > 0) { TITLE.lastMusic = SET.music; SET.music = 0; } else SET.music = TITLE.lastMusic;
  saveSettings(); settingShows.forEach((f) => f()); applyMusic();
};
const wakeMusic = () => {
  if (TITLE.music.running) { removeEventListener('pointerdown', wakeMusic, true); removeEventListener('keydown', wakeMusic, true); return; }
  applyMusic();
};
addEventListener('pointerdown', wakeMusic, true);
document.addEventListener('visibilitychange', () => { applyMusic(); ambientAway(); });
addEventListener('blur', () => { applyMusic(); ambientAway(); }); addEventListener('focus', () => { applyMusic(); ambientAway(); });
// the app's file picker covers the page: fade out before it opens
$('openBtn').addEventListener('click', () => { if (IN_ANDROID_APP && TITLE.music.playing) TITLE.music.stop(0.15); });
$('file').addEventListener('cancel', applyMusic);
addEventListener('keydown', wakeMusic, true);
applyMusic();
// patch notes: '패치 내역' under the version; an orange dot until the notes of this version were opened
const SEEN_KEY = 'spawnpoint.seenVersion';
// patch notes: items are for everyone or for some of pc / mobile (phone and tablet browsers) / app (changelog.js);
// by default only what concerns this device, with a tag saying who an item is for
const DEVICE = IN_ANDROID_APP ? 'app' : FINE_POINTER ? 'pc' : 'mobile';
const noteWho = (it) => (Array.isArray(it) ? it.slice(1) : null);
const WHO_NAME = { pc: 'PC', mobile: L('모바일 웹', 'Mobile web'), app: L('앱', 'App') };
const WHO_TAG = (w) => (w.length === 3 ? '' : w.includes('pc') && w.includes('mobile') && !w.includes('app') ? L('웹', 'Web')
  : !w.includes('pc') && w.includes('mobile') && w.includes('app') ? L('폰', 'Phone') : w.map((x) => WHO_NAME[x]).join(' · '));
// English: the text of changelog-en.js, item for item (an item it lacks stays Korean)
const noteText = (r, i) => { const it = r.items[i]; const en = EN && CHANGELOG_EN[r.v]; return (en && en[i]) || (Array.isArray(it) ? it[0] : it); };
function notesFor(all) {
  return CHANGELOG.map((r) => ({ ...r, items: r.items.map((it, i) => ({ it, text: noteText(r, i) })).filter(({ it }) => all || !noteWho(it) || noteWho(it).includes(DEVICE)) })).filter((r) => r.items.length);
}
function renderNotes(all) {
  for (const b of $('notesPop').querySelectorAll('[data-notes]')) b.classList.toggle('on', (b.dataset.notes === 'all') === all);
  $('notesList').innerHTML = notesFor(all).map((r) => `<section><h4>v${esc(r.v)} <small>${esc(r.date)}</small></h4><ul>${r.items.map(({ it, text }) => {
    const w = noteWho(it), tag = w ? WHO_TAG(w) : '';
    return `<li>${tag ? `<span class="who">${esc(tag)}</span>` : ''}${esc(text)}</li>`;
  }).join('')}</ul></section>`).join('');
  $('notesList').scrollTop = 0;
}
for (const b of $('notesPop').querySelectorAll('[data-notes]')) b.onclick = () => renderNotes(b.dataset.notes === 'all');
$('notesDevice').textContent = WHO_NAME[DEVICE];
renderNotes(false);
// the dot: a release with something for this device not seen yet
const LATEST_NOTE = (notesFor(false)[0] || CHANGELOG[0]).v;
$('notesBtn').classList.toggle('new', localStorage.getItem(SEEN_KEY) !== LATEST_NOTE && localStorage.getItem(SEEN_KEY) !== CHANGELOG[0].v);
$('notesBtn').onclick = (e) => {
  e.preventDefault();
  renderNotes(false); openPop('notesPop');
  try { localStorage.setItem(SEEN_KEY, CHANGELOG[0].v); } catch {}
  $('notesBtn').classList.remove('new');
};

renderRecent(); pushIn(); selectTitle(0);

// The Android app keeps these files up to date by itself (Updater.java): it is told here that they came up, or it goes
// back to the ones before. Its back button asks __appBack: 1 when something was closed or opened, 0 on the bare title.
if (IN_ANDROID_APP) {
  window.__appBack = () => {
    if (mixTipOn()) { mixTip(false); return 1; }
    if ($('mixPop').classList.contains('on')) { mixOpen(false); return 1; }
    if (S.settingsOpen) { closeSettings(false, false); return 1; }
    if (document.querySelector('.tpop.on')) { closePops(); if ($('pause').classList.contains('quick')) closePause(false); return 1; }
    if (S.paused) { closePause(false); return 1; }
    if (S.picking && S.pickDone) { S.pickDone(); return 1; }
    if (inMap()) { openPause(); return 1; }
    return 0;
  };
  const ask = async (p) => { const r = await fetch(p); return r.ok ? (await r.text()).split(' ') : []; };
  const say = (t, ms) => { $('appUpd').textContent = t; $('appUpd').classList.add('on'); if (ms) setTimeout(() => $('appUpd').classList.remove('on'), ms); };
  const RAN_KEY = 'spawnpoint.appFiles'; // the number of the files that ran last time
  setTimeout(() => ask('/app/ok').then(([n]) => {
    if (!(Number(n) > 0)) return;
    const was = Number(localStorage.getItem(RAN_KEY));
    if (was && Number(n) > was) say(L('업데이트됨', 'Updated'), 8000);
    localStorage.setItem(RAN_KEY, n);
  }).catch(() => {}), 500);
  // newer files come down in the background from a few seconds after the start (Updater.java): say when they are ready,
  // or that they need a newer app than this one
  const look = (waits) => setTimeout(() => ask('/app/info').then((x) => {
    if (x[3] === 'ready' && Number(x[2]) >= 2) { // this shell can start again by itself (MainActivity /app/apply)
      say(''); const b = document.createElement('button'); b.textContent = L('업데이트 준비됨 · 지금 적용', 'Update ready · apply now');
      b.onclick = () => { b.disabled = true; fetch('/app/apply').catch(() => {}); }; $('appUpd').append(b);
    } else if (x[3] === 'ready') say(L('업데이트 준비됨 · 앱을 껐다 켜면 적용돼요', 'Update ready · restart the app to apply it'));
    else if (x[3] === 'shell') {
      const a = $('appPromo'); a.classList.remove('web-only'); a.style.display = ''; a.removeAttribute('download'); a.href = 'https://kimangel1210.github.io/bspsrc/VmfViewer.apk';
      a.querySelector('.k').textContent = L('새 앱 받기', 'Get the new app'); a.querySelector('.tl').textContent = L('이번 업데이트는 앱을 새로 설치해야 합니다', 'This update needs the app installed again');
    } else if (waits.length > 1) look(waits.slice(1));
  }).catch(() => {}), waits[0] * 1000);
  look([6, 3, 4, 6, 10, 15, 30, 60, 120]);
}

window.__viewer = { S, get STAND() { return STAND; }, CSF: { get all() { return CSF; }, blind, csNades, getGun, buy, buyKey, openBuy, throwGun, csFloor, bulletHit, farSide }, get FX() { return FX; }, get HITS() { return HITS; }, get MARKS() { return MARKS; }, get EXPO() { return EXPO; }, get title() { return TITLE; }, loadText, loadBuffer, goSpawn, camera, get renderer() { return renderer; }, scene, useAction, step, moveEnv, KNIFE, ARMS, FLY, BREAKS, KEYS, RES, updatePvs, AMB, SET, get actx() { return audioCtx; } };
