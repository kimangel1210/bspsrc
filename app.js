import * as THREE from 'three';
import { CollisionWorld } from './vmf.js';
import { EntitySystem } from './entities.js';

const $ = (id) => document.getElementById(id);
// iOS: web pages get a tighter memory budget, and unknown extensions in accept= grey files out in the picker
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IN_ANDROID_APP = location.host === 'appassets.androidplatform.net';
if (IS_IOS) document.getElementById('file').removeAttribute('accept');
document.addEventListener('gesturestart', (e) => e.preventDefault()); // no pinch zoom on iOS Safari
// right-drag looks around on PC: keep the browser's context menu out of the way (except in text fields)
document.addEventListener('contextmenu', (e) => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault(); });
// offline support when served from the web (not inside the Android app, which serves files itself)
if ('serviceWorker' in navigator && !IN_ANDROID_APP && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
// hide the demo button when the sample map is not bundled
fetch('./sample.vmfz', { method: 'HEAD' }).then((r) => { if (!r.ok) $('demoBtn').style.display = 'none'; }).catch(() => { $('demoBtn').style.display = 'none'; });
const DEG = Math.PI / 180;

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // colors are already display-referred
document.body.prepend(renderer.domElement);
const SKY = new THREE.Color(0x9cbad6);
const scene = new THREE.Scene();
scene.background = SKY;
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 2, 80000);
camera.up.set(0, 0, 1);

function setFov() {
  // TF2 style: 90 degrees horizontal (4:3 reference) kept on any aspect ratio
  const hfov43 = 90 * DEG;
  const vfov = 2 * Math.atan(Math.tan(hfov43 / 2) * 3 / 4);
  camera.fov = vfov / DEG;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
setFov();
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); setFov(); });

const uniforms = {
  sunDir: { value: new THREE.Vector3(0.4, 0.3, -0.8).normalize() },
  sunColor: { value: new THREE.Vector3(1, 0.95, 0.88) },
  ambient: { value: new THREE.Vector3(0.75, 0.75, 0.82) },
  fogColor: { value: new THREE.Vector3(SKY.r, SKY.g, SKY.b) },
  fogDist: { value: 14000 },
  alpha: { value: 1 },
};
const vertexShader = `
  attribute vec3 color;
  varying vec3 vN; varying vec3 vC; varying vec2 vUv; varying float vDepth;
  void main() {
    vN = normal; vC = color; vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const fragmentShader = `
  uniform vec3 sunDir; uniform vec3 sunColor; uniform vec3 ambient; uniform vec3 fogColor; uniform float fogDist; uniform float alpha;
  varying vec3 vN; varying vec3 vC; varying vec2 vUv; varying float vDepth;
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
    float f = 1.0 - exp(-vDepth / fogDist);
    col = mix(col, fogColor, clamp(f * f, 0.0, 0.85));
    gl_FragColor = vec4(col, alpha);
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
const bspVertex = `
  attribute vec2 uv2;
  varying vec2 vUv; varying vec2 vUv2; varying float vDepth;
  void main() {
    vUv = uv; vUv2 = uv2;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const bspFragment = `
  uniform sampler2D map; uniform sampler2D lightmap; uniform bool hasMap; uniform vec3 color;
  uniform bool alphaTest; uniform float alpha; uniform vec3 fogColor; uniform float fogDist;
  varying vec2 vUv; varying vec2 vUv2; varying float vDepth;
  void main() {
    vec4 t = hasMap ? texture2D(map, vUv) : vec4(1.0);
    if (alphaTest && t.a < 0.5) discard;
    vec3 albedo = hasMap ? pow(t.rgb, vec3(2.2)) : color;          // texdata reflectivity is already linear
    vec3 light = pow(texture2D(lightmap, vUv2).rgb, vec3(2.2)) * 4.0;
    vec3 c = albedo * light * 1.6;
    c = c / (1.0 + c * 0.25);
    c = pow(c, vec3(1.0 / 2.2));
    float f = 1.0 - exp(-vDepth / fogDist);
    c = mix(c, fogColor, clamp(f * f, 0.0, 0.85));
    gl_FragColor = vec4(c, alpha * (hasMap ? t.a : 1.0));
  }`;

function bspTextures(map) {
  const lm = new THREE.DataTexture(map.lightmap.data, map.lightmap.w, map.lightmap.h, THREE.RGBAFormat);
  lm.minFilter = lm.magFilter = THREE.LinearFilter; lm.generateMipmaps = false; lm.needsUpdate = true;
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const texs = map.textures.map((t) => {
    const tex = new THREE.DataTexture(t.data, t.w, t.h, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true; tex.anisotropy = aniso; tex.needsUpdate = true;
    return tex;
  });
  return { lm, texs };
}
function makeBspMeshes(groups, T) {
  const meshes = [];
  for (const g of groups) {
    if (!g.positions.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(g.normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(g.uvs, 2));
    geo.setAttribute('uv2', new THREE.BufferAttribute(g.uv2s, 2));
    geo.computeBoundingSphere();
    const m = g.mat;
    const translucent = !!m.translucent;
    const mat = new THREE.ShaderMaterial({
      vertexShader: bspVertex, fragmentShader: bspFragment, side: THREE.DoubleSide,
      transparent: translucent, depthWrite: !translucent,
      uniforms: {
        map: { value: m.tex >= 0 ? T.texs[m.tex] : null }, hasMap: { value: m.tex >= 0 }, lightmap: { value: T.lm },
        color: { value: new THREE.Vector3(...m.color) }, alphaTest: { value: !!m.alphatest },
        alpha: { value: translucent && m.tex < 0 ? 0.6 : 1 }, fogColor: uniforms.fogColor, fogDist: uniforms.fogDist,
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    if (translucent) mesh.renderOrder = 1;
    meshes.push(mesh);
  }
  return meshes;
}

// props: studio models lit by the map's ambient cube at the prop
const propVertex = `
  varying vec3 vN; varying vec2 vUv; varying float vDepth;
  void main() {
    vN = normalize(mat3(modelMatrix) * normal); vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const propFragment = `
  uniform sampler2D map; uniform bool hasMap; uniform vec3 color; uniform vec3 tint; uniform bool alphaTest;
  uniform vec3 cube[6]; uniform vec3 fogColor; uniform float fogDist;
  varying vec3 vN; varying vec2 vUv; varying float vDepth;
  void main() {
    vec4 t = hasMap ? texture2D(map, vUv) : vec4(1.0);
    if (alphaTest && t.a < 0.5) discard;
    vec3 albedo = (hasMap ? pow(t.rgb, vec3(2.2)) : color) * tint;
    vec3 n = normalize(vN), n2 = n * n;
    vec3 light = n2.x * (n.x > 0.0 ? cube[0] : cube[1]) + n2.y * (n.y > 0.0 ? cube[2] : cube[3]) + n2.z * (n.z > 0.0 ? cube[4] : cube[5]);
    vec3 c = albedo * light * 1.6;
    c = c / (1.0 + c * 0.25);
    c = pow(c, vec3(1.0 / 2.2));
    float f = 1.0 - exp(-vDepth / fogDist);
    gl_FragColor = vec4(mix(c, fogColor, clamp(f * f, 0.0, 0.85)), 1.0);
  }`;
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

function makeProp(map, p, T, geoCache) {
  const obj = new THREE.Group();
  const m4 = angleMatrix4(p.angles);
  m4.setPosition(p.origin[0], p.origin[1], p.origin[2]);
  obj.matrixAutoUpdate = false; obj.matrix.copy(m4);
  const model = p.modelIndex >= 0 ? map.models[p.modelIndex] : null;
  if (!model) {
    obj.add(new THREE.Mesh(placeholderGeo, placeholderMat), new THREE.LineSegments(placeholderEdges, placeholderLine));
    obj.userData.placeholder = true;
    return obj;
  }
  const cube = p.light ? [0, 1, 2, 3, 4, 5].map((f) => new THREE.Vector3(p.light[f * 3], p.light[f * 3 + 1], p.light[f * 3 + 2]))
    : DEFAULT_CUBE.map((c) => new THREE.Vector3(...c));
  const skinRow = model.skins[Math.min(p.skin || 0, model.skins.length - 1)] || [];
  model.meshes.forEach((me, i) => {
    let geo = geoCache.get(me);
    if (!geo) {
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(me.positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(me.normals, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(me.uvs, 2));
      geo.setIndex(new THREE.BufferAttribute(me.index, 1));
      geo.computeBoundingSphere();
      geoCache.set(me, geo);
    }
    const mat = model.materials[skinRow[me.texture] ?? me.texture] || model.materials[me.texture] || { color: [0.35, 0.35, 0.35], tex: -1 };
    const tex = mat.tex >= 0 && T ? T.texs[mat.tex] : null;
    const sm = new THREE.ShaderMaterial({
      vertexShader: propVertex, fragmentShader: propFragment, side: THREE.DoubleSide,
      uniforms: { map: { value: tex }, hasMap: { value: !!tex }, color: { value: new THREE.Vector3(...(mat.color || [0.4, 0.4, 0.4])) },
        tint: { value: new THREE.Vector3(...(p.color || [255, 255, 255]).map((c) => c / 255)) }, alphaTest: { value: !!mat.alphatest },
        cube: { value: cube }, fogColor: uniforms.fogColor, fogDist: uniforms.fogDist },
    });
    obj.add(new THREE.Mesh(geo, sm));
  });
  return obj;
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
  mode: 'walk', ducking: false, onGround: false, viewOff: 0, gyro: false, spawnIdx: 0,
  move: { x: 0, y: 0 }, keys: new Set(), up: false, down: false, tpCooldown: 0,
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

function runWorker(msg, transfer, name) {
  status(`${name} 처리 중…`);
  progress(0);
  const worker = new Worker('./worker.js', { type: 'module' });
  worker.onmessage = (e) => {
    const d = e.data;
    if (d.type === 'progress') progress(d.p);
    else if (d.type === 'warn') console.warn(d.message);
    else if (d.type === 'error') { status('오류: ' + d.message.split('\n')[0]); progress(null); worker.terminate(); }
    else if (d.type === 'done') { worker.terminate(); progress(null); enterMap(d.map, name); }
  };
  worker.onerror = (e) => { status('오류: ' + e.message); progress(null); };
  worker.postMessage(msg, transfer);
}
function loadText(text, name) {
  if (!/\b(world|versioninfo)\s*\{/.test(text.slice(0, 20000))) {
    status('VMF/BSP 파일이 아닌 것 같습니다: ' + name);
    return;
  }
  runWorker({ text }, [], name);
}
async function loadBuffer(buf, name) {
  const u8 = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (u8[0] === 0x56 && u8[1] === 0x42 && u8[2] === 0x53 && u8[3] === 0x50) { // VBSP
    runWorker({ buffer: buf, maxTex: IS_IOS ? 512 : 1024, maxExtTex: IS_IOS ? 256 : 512, vpks: GAME.files }, [buf], name);
    return;
  }
  loadText(await bytesToText(buf, name), name);
}

$('openBtn').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0];
  if (!f) return;
  status(`${f.name} 읽는 중… (${(f.size / 1048576).toFixed(1)} MB)`);
  try { await loadBuffer(await f.arrayBuffer(), f.name); }
  catch (err) { status('파일을 읽지 못했습니다: ' + err.message); }
  $('file').value = '';
};
// ---------------------------------------------------------------- game content (VPK) the user links
// Nothing is uploaded: the browser hands us only the files/folder the user picks, and we read them locally.
const GAME = { files: [] };
const VPK_RE = /^(?:tf2|hl2)_(?:textures|misc)_(?:dir|\d{3})\.vpk$/i;
function setGame(files, label) {
  GAME.files = files.filter((f) => VPK_RE.test(f.name));
  const has = (re) => GAME.files.some((f) => re.test(f.name));
  const el = $('gameStatus');
  if (!GAME.files.length) {
    el.className = '';
    el.textContent = `${label ? label + ': ' : ''}TF2 VPK 파일을 찾지 못했습니다. "Team Fortress 2" 폴더나 그 안의 tf 폴더를 골라 주세요.`;
    return;
  }
  const missing = [];
  if (!has(/^tf2_textures_dir/i)) missing.push('tf2_textures');
  if (!has(/^hl2_textures_dir/i)) missing.push('hl2 텍스처');
  el.className = 'ok';
  el.textContent = `${label ? label + ' · ' : ''}VPK ${GAME.files.length}개 연결됨` + (missing.length ? ` (없음: ${missing.join(', ')})` : '');
  $('gameBtn').textContent = '다른 폴더 연결';
}
// Browsers cannot open a picker at an arbitrary path (and Chrome's folder-access API refuses
// Program Files, where Steam installs by default), so we use the plain folder picker and put the
// usual install path on the clipboard for the dialog's address bar.
const OS = /Windows/i.test(navigator.userAgent) ? 'win' : /Mac OS X/i.test(navigator.userAgent) && !IS_IOS ? 'mac' : /Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent) ? 'linux' : 'other';
const TF2_PATH = { win: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Team Fortress 2',
  mac: '~/Library/Application Support/Steam/steamapps/common/Team Fortress 2',
  linux: '~/.local/share/Steam/steamapps/common/Team Fortress 2' }[OS];
const PASTE_HINT = { win: '창 위쪽 주소창을 클릭하고 Ctrl+V → Enter', mac: 'Cmd+Shift+G를 누르고 Cmd+V → Enter', linux: 'Ctrl+L을 누르고 Ctrl+V → Enter' }[OS];
if (TF2_PATH) {
  $('gamePath').textContent = TF2_PATH;
  $('gamePathRow').style.display = '';
}
const copyPath = () => navigator.clipboard && navigator.clipboard.writeText(TF2_PATH).then(() => true, () => false);
$('copyPath').onclick = async () => { if (await copyPath()) toastStart('경로를 복사했습니다'); };
function toastStart(t) { $('gameStatus').className = ''; $('gameStatus').textContent = t; }
$('gameBtn').onclick = () => {
  const folderPicker = !IS_IOS && !IN_ANDROID_APP && 'webkitdirectory' in $('vpkDir');
  // start the copy and open the picker in the same click (the picker needs the click's user activation)
  if (folderPicker && TF2_PATH) {
    const note = ' 브라우저가 "업로드" 확인을 물어도 파일은 이 기기 밖으로 나가지 않습니다.';
    const copying = copyPath();
    (copying || Promise.resolve(false)).then((ok) => toastStart((ok ? `설치 경로를 복사했습니다. ${PASTE_HINT}.` : `위 경로를 열어 주세요.`) + note));
  }
  (folderPicker ? $('vpkDir') : $('vpkFiles')).click();
};
// phones and tablets have no TF2 install: the user picks the VPK files themselves
if (IN_ANDROID_APP || IS_IOS) $('gameBtn').textContent = 'TF2 VPK 파일 연결';
const pickedList = (input) => [...input.files].map((file) => ({ name: file.name, file }));
$('vpkDir').onchange = () => {
  const files = [...$('vpkDir').files];
  const top = files.length ? files[0].webkitRelativePath.split('/')[0] : '';
  setGame(pickedList($('vpkDir')), top);
  $('vpkDir').value = '';
};
$('vpkFiles').onchange = () => { setGame(pickedList($('vpkFiles')), ''); $('vpkFiles').value = ''; };

$('demoBtn').onclick = async () => {
  status('예제 맵 불러오는 중…');
  const r = await fetch('./sample.vmfz');
  loadText(await bytesToText(await r.arrayBuffer()), 'jump_sketchy2_rc1.vmf');
};

function enterMap(map, name) {
  if (S.group) {
    S.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        for (const u of Object.values(o.material.uniforms || {})) if (u.value && u.value.isTexture) u.value.dispose();
        o.material.dispose();
      }
    });
    scene.remove(S.group);
  }
  S.map = map;
  S.mapName = name;
  S.world = new CollisionWorld(map.brushes);
  S.group = new THREE.Group();
  const T = map.kind === 'bsp' ? bspTextures(map) : null;
  const vmfMeshes = (r) => [makeMesh(r.opaque, false), makeMesh(r.translucent, true)].filter(Boolean);
  for (const m of map.kind === 'bsp' ? makeBspMeshes(map.groups, T) : vmfMeshes(map)) S.group.add(m);
  // brush entities that move or toggle
  S.bodyObjs = map.bodies.map((b) => {
    if (b.kind === 'trigger') return null;
    const g = new THREE.Group();
    g.matrixAutoUpdate = false;
    for (const m of map.kind === 'bsp' ? makeBspMeshes(b.groups, T) : (b.render ? vmfMeshes(b.render) : [])) g.add(m);
    S.group.add(g);
    return g;
  });
  // props
  const geoCache = new Map();
  S.propObjs = map.props.map((p) => { const o = makeProp(map, p, T, geoCache); o.visible = !p.hidden; S.group.add(o); return o; });
  S.ents = new EntitySystem(map, {
    teleport: (o, yaw) => { S.pos.set(o[0], o[1], o[2]); S.vel.set(0, 0, 0); S.viewOff = 0; S.yaw = yaw; S.pitch = 0; S.gyroOffset = null; },
    push: (dir, speed) => {
      if (S.mode !== 'walk') return;
      const along = S.vel.x * dir[0] + S.vel.y * dir[1] + S.vel.z * dir[2];
      if (along < speed) { const k = speed - along; S.vel.x += dir[0] * k; S.vel.y += dir[1] * k; S.vel.z += dir[2] * k; }
      if (dir[2] > 0.1) S.onGround = false;
    },
    kill: () => { goSpawn(S.spawnIdx); toast('죽었어요! 스폰으로 돌아갑니다'); },
    message: (t) => toast(t, 4000),
    bodyChanged: (i, es) => {
      const o = S.bodyObjs[i]; if (!o) return;
      const b = es.bodies[i];
      o.visible = b.visible;
      const r = b.rot, pv = b.pivot, off = b.offset;
      const m = new THREE.Matrix4().set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1);
      const t1 = new THREE.Matrix4().makeTranslation(pv[0] + off[0], pv[1] + off[1], pv[2] + off[2]);
      const t0 = new THREE.Matrix4().makeTranslation(-pv[0], -pv[1], -pv[2]);
      o.matrix.copy(t1.multiply(m).multiply(t0));
      o.matrixWorldNeedsUpdate = true;
    },
    propChanged: (i, es) => { S.propObjs[i].visible = es.props[i].visible; },
  });
  S.ents.bodies.forEach((_, i) => S.ents.hooks.bodyChanged(i, S.ents));
  S.ents.start();
  for (const sp of map.spawns) {
    const mk = spawnMarker(sp.team);
    mk.position.set(...sp.origin);
    mk.userData.spawn = true;
    S.group.add(mk);
  }
  scene.add(S.group);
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
  uniforms.fogDist.value = Math.max(6000, size * 0.6);
  S.spawnIdx = 0;
  if (map.spawns.length) goSpawn(0);
  else {
    S.mode = 'fly';
    S.pos.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2] + 200);
    S.pitch = 45;
  }
  updateModeUi();
  $('start').style.display = 'none';
  $('hud').style.display = 'block';
  status('');
  const st = map.stats;
  const movers = map.bodies.filter((b) => b.kind === 'mover').length;
  const vpkInfo = st.vpk ? ` · 게임 텍스처 ${st.extTextures}` : '';
  const propInfo = map.props.length ? ` · 프롭 ${map.props.length}${st.missingModels ? ` (모델 없음 ${st.missingModels})` : map.kind === 'vmf' ? ' (모델 없음)' : ''}` : '';
  toast(map.kind === 'bsp'
    ? `${name} · 면 ${st.faces} · 텍스처 ${st.textures}${vpkInfo} · 움직이는 엔티티 ${movers}${propInfo}`
    : `${name} · 브러시 ${st.solids} · 면 ${st.faces} · 움직이는 엔티티 ${movers}${propInfo}`, 4000);
  setTimeout(() => { $('hint').style.opacity = 0; }, 6000);
}

function goSpawn(i) {
  const list = S.map.spawns;
  if (!list.length) return;
  S.spawnIdx = (i + list.length) % list.length;
  const sp = list[S.spawnIdx];
  S.pos.set(sp.origin[0], sp.origin[1], sp.origin[2] + 1); S.viewOff = 0;
  S.vel.set(0, 0, 0);
  S.yaw = sp.yaw; S.pitch = 0; S.ducking = false;
  if (S.gyro) S.gyroOffset = null;
  return sp;
}

// ---------------------------------------------------------------- HUD buttons
function toast(t, ms = 1600) {
  const el = $('toast');
  el.textContent = t; el.style.opacity = 1;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.style.opacity = 0; }, ms);
}
function updateModeUi() {
  $('modeBtn').textContent = S.mode === 'walk' ? '걷기' : '비행';
  $('modeBtn').classList.toggle('on', S.mode === 'fly');
  $('upBtn').textContent = S.mode === 'walk' ? '점프' : '위로';
  $('downBtn').textContent = S.mode === 'walk' ? '앉기' : '아래로';
  $('gyroBtn').classList.toggle('on', S.gyro);
}
$('menuBtn').onclick = () => { if (document.pointerLockElement) document.exitPointerLock(); $('start').style.display = 'flex'; $('hud').style.display = 'none'; };
$('modeBtn').onclick = () => {
  S.mode = S.mode === 'walk' ? 'fly' : 'walk';
  S.vel.set(0, 0, 0);
  if (S.mode === 'walk' && !free(S.pos.x, S.pos.y, S.pos.z)) { S.mode = 'fly'; updateModeUi(); toast('벽 안에서는 걷기 모드를 켤 수 없어요'); return; }
  updateModeUi();
  toast(S.mode === 'walk' ? '걷기 모드 (충돌·중력·트리거)' : '비행 모드 (벽 통과, 트리거 무시)');
};
$('spawnBtn').onclick = () => {
  if (!S.map.spawns.length) { toast('이 맵에는 스폰 지점이 없어요'); return; }
  const sp = goSpawn(S.spawnIdx + 1);
  toast(`${sp.team || '스폰'} ${S.spawnIdx + 1}/${S.map.spawns.length}`);
};
$('gyroBtn').onclick = async () => {
  if (!S.gyro && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
    try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return; } catch { return; }
  }
  S.gyro = !S.gyro;
  S.gyroOffset = null;
  if (!S.gyro) { S.pitch = 0; }
  updateModeUi();
  toast(S.gyro ? '자이로 켜짐: 폰을 돌려서 둘러보세요' : '자이로 꺼짐');
};
function holdButton(el, key) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); S[key] = true; el.setPointerCapture(e.pointerId); });
  const off = () => { S[key] = false; };
  el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off);
}
holdButton($('upBtn'), 'up');
holdButton($('downBtn'), 'down');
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
    const dead = 0.12;
    const k = m < dead ? 0 : (m - dead) / (1 - dead) / (m || 1);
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
    const sens = 0.22 * (camera.fov / 74);
    S.yaw -= dx * sens;
    if (!S.gyro) S.pitch = Math.max(-89, Math.min(89, S.pitch + dy * sens));
  });
  const end = (e) => pts.delete(e.pointerId);
  area.addEventListener('pointerup', end); area.addEventListener('pointercancel', end);
}
// desktop: click locks the mouse (FPS-style looking, Esc releases); right-drag still works unlocked
const FINE_POINTER = matchMedia('(pointer: fine)').matches && !IN_ANDROID_APP;
const lockTarget = document.body;
const locked = () => document.pointerLockElement === lockTarget;
document.addEventListener('pointerdown', (e) => {
  if (!FINE_POINTER || e.pointerType !== 'mouse' || e.button !== 0 || locked() || !S.map) return;
  if (!e.target.closest || !e.target.closest('#look, #stick')) return;
  e.stopPropagation(); e.preventDefault();
  const req = lockTarget.requestPointerLock({ unadjustedMovement: true });
  if (req && req.catch) req.catch(() => lockTarget.requestPointerLock()); // unadjustedMovement is not everywhere
}, true);
document.addEventListener('mousemove', (e) => {
  if (!locked()) return;
  const sens = 0.11 * (camera.fov / 74);
  S.yaw -= e.movementX * sens;
  if (!S.gyro) S.pitch = Math.max(-89, Math.min(89, S.pitch + e.movementY * sens));
});
document.addEventListener('pointerlockchange', () => {
  if (locked()) toast('마우스로 둘러보기 · Esc로 해제', 1800);
});
if (FINE_POINTER) $('hint').textContent = '클릭: 마우스로 둘러보기 (Esc 해제) · WASD 이동 · Space 점프 · C 앉기 · E 사용 · F 비행';
// desktop: keyboard
const inMap = () => S.map && $('hud').style.display !== 'none';
addEventListener('keydown', (e) => {
  S.keys.add(e.code);
  if (inMap() && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) {
    // Tab must not move focus between HUD buttons, Space/Enter must not press a focused one
    if (e.code === 'Tab' || e.code === 'Space' || e.code === 'Enter') e.preventDefault();
    if (e.code === 'Tab') showScore(true);
  }
  if (e.code === 'KeyF') $('modeBtn').click(); if (e.code === 'KeyR') $('spawnBtn').click(); if (e.code === 'KeyE') useAction();
});
addEventListener('keyup', (e) => { S.keys.delete(e.code); if (e.code === 'Tab') showScore(false); });
addEventListener('blur', () => { S.keys.clear(); showScore(false); });
// a clicked HUD button gives focus back, so keys keep driving the player
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('#hud button'); if (b) b.blur(); });

// ---------------------------------------------------------------- Tab: map info (like the scoreboard)
let scoreTimer = 0;
function showScore(on) {
  const el = $('score');
  if (!on || !S.map) { el.style.display = 'none'; clearInterval(scoreTimer); scoreTimer = 0; return; }
  if (scoreTimer) return;
  el.style.display = 'block';
  renderScore();
  scoreTimer = setInterval(renderScore, 200);
}
function renderScore() {
  const m = S.map, st = m.stats, es = S.ents;
  const ents = es ? es.ents : m.entities;
  const count = (f) => ents.filter(f).length;
  const cls = (c) => count((e) => e.cls === c);
  const teamName = { 2: '레드', 3: '블루' };
  const spawns = {};
  for (const sp of m.spawns) { const t = sp.team || '공용'; spawns[t] = (spawns[t] || 0) + 1; }
  let timer = '';
  if (es) for (const e of es.ents) {
    if (e.cls === 'team_round_timer' && e.st.setupAt !== undefined) {
      const left = Math.max(0, e.st.setupAt - es.time);
      timer = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    }
  }
  const p = S.pos, row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  const rows = [
    row('맵', esc(S.mapName || '')),
    row('형식', m.kind === 'bsp' ? 'BSP (컴파일된 맵)' : 'VMF (원본 맵)'),
    timer ? row('셋업 남은 시간', `<b>${timer}</b>`) : '',
    row('위치', `${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)} · ${S.mode === 'walk' ? '걷기' : '비행'}`),
    row('스폰 지점', Object.entries(spawns).map(([t, n]) => `${esc(teamName[t] || t)} ${n}`).join(' · ') || '없음'),
    row('거점 · 깃발 · 수레', `${cls('team_control_point')} · ${cls('item_teamflag')} · ${cls('func_tracktrain')}`),
    row('문 · 움직이는 것', `${m.bodies.filter((b) => b.kind === 'mover').length}`),
    row('엔티티', `${m.entities.length}`),
    row('면 · 텍스처', `${st.faces} · 맵 내장 ${st.textures || 0}${st.vpk ? ` · 게임 ${st.extTextures}` : ''}`),
    row('프롭', `${m.props.length}${st.missingModels ? ` (모델 없음 ${st.missingModels})` : ''}`),
  ];
  $('score').innerHTML = `<table>${rows.join('')}</table><div class="foot">Tab에서 손을 떼면 닫힙니다</div>`;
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
const hull = () => (S.ducking ? HULL.duck : HULL.stand);
const hullCenter = (p = S.pos) => [p.x, p.y, p.z + hull()[2]];
const free = (x, y, z, skip = -1) => {
  const c = [x, y, z + hull()[2]], h = hull();
  return !S.world.boxHits(c, h) && !S.ents.boxHits(c, h, skip);
};
const player = {
  center: () => hullCenter(), half: () => hull(),
  onBody: (i) => S.mode === 'walk' && S.ents.bodyHit(S.ents.bodies[i], [S.pos.x, S.pos.y, S.pos.z + hull()[2] - 2], hull()),
  // move the player with a platform (or out of a door's way); false if blocked
  carry: (d, skip) => {
    const nx = S.pos.x + d[0], ny = S.pos.y + d[1], nz = S.pos.z + d[2];
    if (!free(nx, ny, nz, skip)) return false;
    S.pos.set(nx, ny, nz);
    return true;
  },
};
function useAction() {
  const o = camera.position, d = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const e = S.ents.use([o.x, o.y, o.z], [d.x, d.y, d.z]);
  toast(e ? (e.cls.includes('button') ? '버튼을 눌렀어요' : '문을 작동했어요') : '가까이에 누를 수 있는 게 없어요', 1200);
}

// Lower the player onto the floor below, exactly (binary search). Returns the drop, or -1 if no floor within max.
function settle(max) {
  const p = S.pos;
  if (free(p.x, p.y, p.z - max)) return -1;
  let lo = 0, hi = max;
  for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (free(p.x, p.y, p.z - mid)) lo = mid; else hi = mid; }
  p.z -= lo;
  return lo;
}
const STEP = 18;
// A height change counts as a stair (and is smoothed for the eye) when it is much steeper than walkable slopes.
const isStair = (rise, run) => rise > 1.5 * run + 0.5;

function tryMove(dx, dy, dz, grounded) {
  const p = S.pos;
  // small sub-steps so slopes become many tiny step-ups instead of a few big ones
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2), Math.ceil(Math.abs(dz) / 6));
  const sx = dx / steps, sy = dy / steps, sz = dz / steps;
  let hitFloor = false;
  for (let i = 0; i < steps; i++) {
    for (const ax of ['x', 'y']) {
      const d = ax === 'x' ? sx : sy;
      if (!d) continue;
      const nx = ax === 'x' ? p.x + d : p.x, ny = ax === 'y' ? p.y + d : p.y;
      if (free(nx, ny, p.z)) { p[ax] += d; continue; }
      // step up stairs and slopes (18 units like Source), then land exactly on the new floor
      if ((grounded || hitFloor) && free(p.x, p.y, p.z + STEP) && free(nx, ny, p.z + STEP)) {
        const z0 = p.z;
        p[ax] += d; p.z += STEP;
        settle(STEP + 0.5);
        const rise = p.z - z0;
        if (isStair(rise, Math.abs(d))) S.viewOff -= rise;
        continue;
      }
      S.vel[ax] = 0;
    }
    if (sz) {
      if (free(p.x, p.y, p.z + sz)) p.z += sz;
      else {
        if (sz < 0) { hitFloor = true; settle(-sz + 0.5); }
        S.vel.z = 0;
      }
    }
  }
  return hitFloor;
}

function lookQuat() {
  if (S.gyro && gyroHave) {
    // S.yaw is the yaw the player wants; the phone's own heading is measured from the moment gyro was (re)aligned
    if (S.gyroOffset == null) S.gyroOffset = yawOfQuat(gyroQ);
    const off = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (S.yaw - S.gyroOffset) * DEG);
    return off.multiply(gyroQ.clone());
  }
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const y = S.yaw * DEG, p = S.pitch * DEG;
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
  const up = S.up || S.keys.has('Space'), down = S.down || S.keys.has('KeyC'); // no Ctrl: Ctrl+W/S/D are browser shortcuts

  const q = lookQuat();
  camera.quaternion.copy(q);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);

  S.ents.update(dt, S.mode === 'walk' ? player : null);
  if (S.mode === 'fly') {
    const speed = 900 * (S.keys.has('ShiftLeft') ? 2.5 : 1);
    const v = fwd.clone().multiplyScalar(my).add(right.clone().multiplyScalar(mx));
    if (up) v.z += 1; if (down) v.z -= 1;
    S.pos.addScaledVector(v, speed * dt);
    S.vel.set(0, 0, 0);
    camera.position.set(S.pos.x, S.pos.y, S.pos.z + EYE.stand);
    return;
  }

  // walk
  const fh = new THREE.Vector2(fwd.x, fwd.y); if (fh.lengthSq() < 1e-6) fh.set(Math.cos(S.yaw * DEG), Math.sin(S.yaw * DEG)); fh.normalize();
  const rh = new THREE.Vector2(fh.y, -fh.x);
  const wish = new THREE.Vector2().addScaledVector(fh, my).addScaledVector(rh, mx);
  if (wish.length() > 1) wish.normalize();
  // duck
  if (down && !S.ducking) { S.ducking = true; if (!S.onGround) S.pos.z += 20; }
  else if (!down && S.ducking) {
    S.ducking = false;
    if (!free(S.pos.x, S.pos.y, S.pos.z)) S.ducking = true;
  }
  const speed = S.ducking ? 100 : 300;
  const target = wish.multiplyScalar(speed);
  const k = S.onGround ? Math.min(1, 12 * dt) : Math.min(1, 2.5 * dt);
  S.vel.x += (target.x - S.vel.x) * k;
  S.vel.y += (target.y - S.vel.y) * k;
  S.vel.z -= 800 * dt;
  if (S.onGround && up && S.vel.z <= 0) { S.vel.z = 289; S.onGround = false; }
  S.vel.z = Math.max(S.vel.z, -3500);
  const jumped = S.vel.z > 0;
  const was = S.onGround && !jumped;
  const x0 = S.pos.x, y0 = S.pos.y;
  const landed = tryMove(S.vel.x * dt, S.vel.y * dt, S.vel.z * dt, was);
  // keep feet on the ground walking down stairs and slopes instead of falling off every step
  if (was && !landed && free(S.pos.x, S.pos.y, S.pos.z - 0.25)) {
    const d = settle(STEP);
    if (d >= 0) { if (isStair(d, Math.hypot(S.pos.x - x0, S.pos.y - y0))) S.viewOff += d; S.vel.z = 0; }
  }
  S.onGround = landed || !free(S.pos.x, S.pos.y, S.pos.z - 0.25);
  if (S.onGround && S.vel.z < 0) S.vel.z = 0;
  // the eye catches up with step-ups and step-downs over ~0.1 s (Source smooths the view the same way)
  S.viewOff = Math.max(-STEP, Math.min(STEP, S.viewOff)) * Math.exp(-dt / 0.045);
  if (Math.abs(S.viewOff) < 0.01) S.viewOff = 0;

  // fell out of the map
  if (S.pos.z < S.map.bounds.min[2] - 2000) { goSpawn(S.spawnIdx); toast('맵 밖으로 떨어져서 스폰으로 돌아왔어요'); }

  camera.position.set(S.pos.x, S.pos.y, S.pos.z + (S.ducking ? EYE.duck : EYE.stand) + S.viewOff);
}

// ---------------------------------------------------------------- loop
let last = performance.now(), fpsT = 0, frames = 0, fps = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!S.map || $('hud').style.display === 'none') return;
  step(dt);
  for (const o of S.group.children) if (o.userData.spawn) o.visible = o.position.distanceToSquared(S.pos) > 140 * 140;
  renderer.render(scene, camera);
  frames++; fpsT += dt;
  if (fpsT > 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0;
    $('info').textContent = `${fps} fps · ${S.pos.x.toFixed(0)} ${S.pos.y.toFixed(0)} ${S.pos.z.toFixed(0)}`; }
}
requestAnimationFrame(frame);

// for automated checks
window.__viewer = { S, loadText, loadBuffer, goSpawn, camera, renderer, scene, useAction, step };
