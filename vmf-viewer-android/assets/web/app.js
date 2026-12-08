import * as THREE from 'three';
import { CollisionWorld, boxInBrush } from './vmf.js';

const $ = (id) => document.getElementById(id);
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

function makeBspMeshes(map) {
  const meshes = [];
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
  for (const g of map.groups) {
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
        map: { value: m.tex >= 0 ? texs[m.tex] : null }, hasMap: { value: m.tex >= 0 }, lightmap: { value: lm },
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
  mode: 'walk', ducking: false, onGround: false, gyro: false, spawnIdx: 0,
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
    runWorker({ buffer: buf }, [buf], name);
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
  S.world = new CollisionWorld(map.brushes);
  S.group = new THREE.Group();
  if (map.kind === 'bsp') for (const m of makeBspMeshes(map)) S.group.add(m);
  else for (const [buf, tr] of [[map.opaque, false], [map.translucent, true]]) {
    const m = makeMesh(buf, tr);
    if (m) S.group.add(m);
  }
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
  toast(map.kind === 'bsp'
    ? `${name} · 면 ${st.faces} · 텍스처 ${st.textures}${st.displacements ? ' · 지형 ' + st.displacements : ''}`
    : `${name} · 브러시 ${st.solids} · 면 ${st.faces}${st.displacements ? ' · 지형 ' + st.displacements : ''}`, 3500);
  setTimeout(() => { $('hint').style.opacity = 0; }, 6000);
}

function goSpawn(i) {
  const list = S.map.spawns;
  if (!list.length) return;
  S.spawnIdx = (i + list.length) % list.length;
  const sp = list[S.spawnIdx];
  S.pos.set(sp.origin[0], sp.origin[1], sp.origin[2] + 1);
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
$('menuBtn').onclick = () => { $('start').style.display = 'flex'; $('hud').style.display = 'none'; };
$('modeBtn').onclick = () => {
  S.mode = S.mode === 'walk' ? 'fly' : 'walk';
  S.vel.set(0, 0, 0);
  if (S.mode === 'walk' && S.world.boxHits(hullCenter(), hull())) toast('벽 안에서는 걷기 모드를 켤 수 없어요');
  if (S.mode === 'walk' && S.world.boxHits(hullCenter(), hull())) S.mode = 'fly';
  updateModeUi();
  toast(S.mode === 'walk' ? '걷기 모드 (충돌·중력·텔레포트)' : '비행 모드 (벽 통과)');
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
// desktop: keyboard + mouse drag
addEventListener('keydown', (e) => { S.keys.add(e.code); if (e.code === 'KeyF') $('modeBtn').click(); if (e.code === 'KeyR') $('spawnBtn').click(); });
addEventListener('keyup', (e) => S.keys.delete(e.code));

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
const free = (x, y, z) => !S.world.boxHits([x, y, z + hull()[2]], hull());

function tryMove(dx, dy, dz) {
  const p = S.pos;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / 6));
  const sx = dx / steps, sy = dy / steps, sz = dz / steps;
  let hitFloor = false;
  for (let i = 0; i < steps; i++) {
    for (const ax of ['x', 'y']) {
      const d = ax === 'x' ? sx : sy;
      if (!d) continue;
      const nx = ax === 'x' ? p.x + d : p.x, ny = ax === 'y' ? p.y + d : p.y;
      if (free(nx, ny, p.z)) { p[ax] += d; continue; }
      // step up stairs (18 units like Source)
      if ((S.onGround || hitFloor) && free(p.x, p.y, p.z + 18) && free(nx, ny, p.z + 18)) {
        p[ax] += d; p.z += 18;
        let drop = 0;
        while (drop < 18 && free(p.x, p.y, p.z - 1)) { p.z -= 1; drop++; }
        continue;
      }
      S.vel[ax] = 0;
    }
    if (sz) {
      if (free(p.x, p.y, p.z + sz)) p.z += sz;
      else {
        if (sz < 0) { hitFloor = true; let k = 0; while (k < 8 && free(p.x, p.y, p.z - 0.25)) { p.z -= 0.25; k++; } }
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
  const up = S.up || S.keys.has('Space'), down = S.down || S.keys.has('ControlLeft') || S.keys.has('KeyC');

  const q = lookQuat();
  camera.quaternion.copy(q);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);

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
  const landed = tryMove(S.vel.x * dt, S.vel.y * dt, S.vel.z * dt);
  S.onGround = landed || !free(S.pos.x, S.pos.y, S.pos.z - 0.5);
  if (S.onGround && S.vel.z < 0) S.vel.z = 0;

  // teleports
  S.tpCooldown -= dt;
  if (S.tpCooldown <= 0) {
    const c = hullCenter(), h = hull();
    for (const t of S.map.teleports) {
      if (!boxInBrush(t, c, h, -1)) continue; // triggers fire on touch
      const d = S.map.destinations[t.target];
      if (!d) continue;
      S.pos.set(d.origin[0], d.origin[1], d.origin[2]);
      S.vel.set(0, 0, 0); S.yaw = d.yaw; S.pitch = 0; S.gyroOffset = null; S.tpCooldown = 0.25;
      break;
    }
  }
  // fell out of the map
  if (S.pos.z < S.map.bounds.min[2] - 2000) { goSpawn(S.spawnIdx); toast('맵 밖으로 떨어져서 스폰으로 돌아왔어요'); }

  camera.position.set(S.pos.x, S.pos.y, S.pos.z + (S.ducking ? EYE.duck : EYE.stand));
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
window.__viewer = { S, loadText, loadBuffer, goSpawn, camera, renderer, scene };
