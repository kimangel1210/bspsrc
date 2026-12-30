// VMF (Hammer map source) parser, brush/displacement mesh builder and collision world.
// Pure JavaScript with no dependencies, so it also runs in Node for tests.

import { Terrain } from './terrain.js';

// ---------------------------------------------------------------- KeyValues
export function parseKeyValues(text) {
  const root = { name: 'root', kv: {}, pairs: [], children: [] };
  const stack = [root];
  let i = 0, pending = null;
  const n = text.length;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c <= 32) { i++; continue; }
    if (c === 47 && text.charCodeAt(i + 1) === 47) { // comment
      while (i < n && text.charCodeAt(i) !== 10) i++;
      continue;
    }
    if (c === 123) { // {
      const node = { name: (pending || '').toLowerCase(), kv: {}, pairs: [], children: [] };
      stack[stack.length - 1].children.push(node);
      stack.push(node);
      pending = null; i++; continue;
    }
    if (c === 125) { // }
      if (stack.length > 1) stack.pop();
      pending = null; i++; continue;
    }
    let tok;
    if (c === 34) { // quoted
      const end = text.indexOf('"', i + 1);
      tok = text.slice(i + 1, end < 0 ? n : end);
      i = end < 0 ? n : end + 1;
    } else {
      const s = i;
      while (i < n) {
        const d = text.charCodeAt(i);
        if (d <= 32 || d === 123 || d === 125 || d === 34) break;
        i++;
      }
      tok = text.slice(s, i);
    }
    if (pending === null) pending = tok;
    else {
      const top = stack[stack.length - 1];
      const k = pending.toLowerCase();
      if (!(k in top.kv)) top.kv[k] = tok;
      top.pairs.push([pending, tok]);
      pending = null;
    }
  }
  return root;
}

const nums = (s) => (s.match(/-?[\d.]+(?:e[-+]?\d+)?/gi) || []).map(Number);

// ---------------------------------------------------------------- vector helpers
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Hammer plane: three points, normal points out of the brush (same as VBSP's PlaneFromPoints).
function planeFromPoints(p0, p1, p2) {
  const n = norm(cross(sub(p0, p1), sub(p2, p1)));
  return { n, d: dot(n, p0) };
}

const BIG = 65536;
function baseWinding(pl) {
  const { n, d } = pl;
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  let up = az >= ax && az >= ay ? [1, 0, 0] : [0, 0, 1];
  up = norm(sub(up, mul(n, dot(up, n))));
  const right = cross(up, n);
  const org = mul(n, d);
  const u = mul(up, BIG), r = mul(right, BIG);
  // Clockwise when seen from the front (Quake/Source convention)
  return [add(sub(org, r), u), add(add(org, r), u), sub(add(org, r), u), sub(sub(org, r), u)];
}

// Keep the part of the winding behind the plane (n.p <= d)
function clipWinding(w, pl, eps = 0.01) {
  const out = [];
  const dists = w.map((p) => dot(p, pl.n) - pl.d);
  for (let i = 0; i < w.length; i++) {
    const p = w[i], q = w[(i + 1) % w.length];
    const dp = dists[i], dq = dists[(i + 1) % w.length];
    if (dp <= eps) out.push(p);
    if ((dp < -eps && dq > eps) || (dp > eps && dq < -eps)) {
      const t = dp / (dp - dq);
      out.push(lerp(p, q, t));
    }
  }
  return out;
}

// ---------------------------------------------------------------- materials
const TOOL_VISIBLE = new Set(['tools/toolsblack', 'tools/toolsblack_noportal', 'tools/toolswhite']);
export function isToolHidden(mat) {
  return mat.startsWith('tools/') && !TOOL_VISIBLE.has(mat);
}
const NONSOLID_TOOLS = /tools\/tools(trigger|hint|skip|areaportal|occluder|fog|light|invisibleladder|nodraw_trigger|cubemap)/;

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function hsl(h, s, l) {
  const k = (n) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}
const KEYWORD_COLORS = [
  [/toolsblack|black/, [0.04, 0.04, 0.04]],
  [/water|slime/, [0.18, 0.42, 0.55]],
  [/glass|window/, [0.6, 0.78, 0.85]],
  [/grass|foliage|leaf|hedge/, [0.36, 0.5, 0.24]],
  [/dirt|mud|ground|sand/, [0.52, 0.42, 0.3]],
  [/rock|cliff|stone|blendrock/, [0.5, 0.47, 0.42]],
  [/brick/, [0.62, 0.42, 0.34]],
  [/wood|plank|crate|barn/, [0.58, 0.43, 0.28]],
  [/concrete|cement/, [0.62, 0.62, 0.6]],
  [/metal|steel|grate|pipe|vent/, [0.5, 0.54, 0.58]],
  [/roof|shingle/, [0.45, 0.32, 0.28]],
  [/tile/, [0.75, 0.75, 0.72]],
  [/snow|ice/, [0.88, 0.9, 0.95]],
  [/red/, [0.62, 0.28, 0.24]],
  [/blu/, [0.3, 0.42, 0.6]],
  [/orange/, [0.85, 0.5, 0.2]],
  [/dev/, [0.62, 0.6, 0.56]],
];
export function materialStyle(mat) {
  const h = hash(mat);
  let base = null;
  for (const [re, c] of KEYWORD_COLORS) if (re.test(mat)) { base = c; break; }
  if (!base) base = hsl((h % 360) / 360, 0.22 + ((h >> 9) % 20) / 100, 0.5 + ((h >> 17) % 18) / 100);
  else { // small per-material variation so different materials stay distinguishable
    const v = (((h >> 5) % 21) - 10) / 100;
    base = base.map((x) => Math.min(1, Math.max(0, x + v)));
  }
  const translucent = /water|slime|glass|window/.test(mat);
  return { color: base, translucent };
}

// ---------------------------------------------------------------- entities (shared with bsp.js)
// zones the game never draws (InitTrigger, EF_NODRAW in the public SDK), whatever texture they were left with
const RENDER_SKIP_CLASS = /^(fog_volume$|func_precipitation|func_clip_vphysics$|func_detail_blocker$|func_fish_pool$|func_no_defuse$|func_survival_|trigger_|dispenser_touch_trigger$|func_nav_|func_tfbot_hint$|func_passtime_|func_powerupvolume$|func_proprespawnzone$|func_respawnflag$|func_flag_alert$|func_achievement$|func_buyzone|func_hostage_rescue|func_escapezone|func_vip_safetyzone|func_footstep_control|func_dustcloud|func_areaportal|func_occluder|func_viscluster|func_respawnroom$|func_regenerate|func_nobuild|func_clip_vphysics|func_capturezone|func_flagdetectionzone|func_upgradestation|func_bomb_target|func_ladder|func_nogrenades|func_forcefield|func_croc|func_suggested_build|func_dustmotes|func_smokevolume|func_precipitation|env_)/;
const NONSOLID_CLASS = /^(fog_volume$|func_precipitation|func_clip_vphysics$|func_detail_blocker$|func_fish_pool$|func_no_defuse$|func_survival_|trigger_|func_flag_alert$|func_achievement$|dispenser_touch_trigger$|func_croc$|func_passtime_|func_powerupvolume$|func_nav_|func_tfbot_hint$|func_proprespawnzone$|func_respawnflag$|func_illusionary|func_areaportal|func_occluder|func_viscluster|func_respawnroom$|func_regenerate|func_nobuild|func_capturezone|func_flagdetectionzone|func_upgradestation|func_ladder|func_nogrenades|func_dustmotes|func_smokevolume|func_precipitation|func_respawnroomvisualizer|func_suggested_build|env_|func_bomb_target|func_buyzone|func_hostage_rescue|func_escapezone|func_vip_safetyzone|func_footstep_control|func_dustcloud)/;
// brush entities that move, toggle or detect the player get their own body
const MOVER_CLASS = /^(func_door|func_door_rotating|func_button|func_rot_button|func_movelinear|func_rotating|func_water_analog|func_tracktrain)$/;
const TOGGLE_CLASS = /^(func_brush|func_wall_toggle|func_illusionary|func_breakable|func_wall|func_physbox|func_reflective_glass|func_lod)$/;
const TRIGGER_BODY = /^(trigger_teleport|trigger_multiple|trigger_once|trigger_push|trigger_hurt|trigger_capture_area|trigger_soundscape|func_regenerate|func_nogrenades)$/;
export { RENDER_SKIP_CLASS, NONSOLID_CLASS };
const NONSOLID_ONLY = /^(func_areaportal|func_occluder|func_viscluster|func_nav_|func_ladder)/;

/** C_BaseEntity::ComputeFxBlend: how much of a brush entity is seen, 0 to 1. renderamt counts in every render mode but the normal one */
export const fadeOf = (kv) => { const m = Number(kv.rendermode) || 0, a = Number(kv.renderamt); return m === 0 || !Number.isFinite(a) ? 1 : Math.max(0, Math.min(255, a)) / 255; };
export function bodyKind(cls, kv) {
  if (TRIGGER_BODY.test(cls)) return 'trigger';
  if (cls === 'func_respawnroomvisualizer') return 'teamwall'; // solid only for the other team
  if (MOVER_CLASS.test(cls)) return 'mover';
  if (cls === 'func_conveyor') return 'toggle'; // who stands on it must know it
  if (kv.parentname && !NONSOLID_ONLY.test(cls)) return 'toggle'; // follows its parent (a train's walls, a door's handle)
  if (cls === 'func_breakable_surf' || (cls === 'func_breakable' && Number(kv.health) > 0 && !(Number(kv.spawnflags) & 1))) return 'toggle'; // a hit breaks it
  if (TOGGLE_CLASS.test(cls) && (kv.targetname || kv.startdisabled === '1' || (cls === 'func_wall_toggle' && (Number(kv.spawnflags) & 1)))) return 'toggle';
  if (fadeOf(kv) < 1) return 'toggle'; // drawn on its own, partly or not at all
  return null;
}
export function isSolidEntity(cls, kv) {
  return !NONSOLID_CLASS.test(cls) && !(cls === 'func_brush' && kv.solidity === '1') && !(cls === 'func_conveyor' && (Number(kv.spawnflags) & 2));
}
// Outputs: "target,input,param,delay,times" (comma or ESC separated)
export function parseOutput(event, value) {
  const parts = value.includes('\x1b') ? value.split('\x1b') : value.split(',');
  if (parts.length < 2) return null;
  return { event: event.toLowerCase(), target: (parts[0] || '').trim().toLowerCase(), input: (parts[1] || '').trim().toLowerCase(),
    param: parts[2] || '', delay: Number(parts[3]) || 0, times: parts[4] === undefined ? -1 : Number(parts[4]) };
}
export function makeEntity(id, kv, pairs, extraOutputs = []) {
  const cls = (kv.classname || '').toLowerCase();
  const outputs = [];
  for (const [k, v] of pairs) if (/^(on|out)/i.test(k) && /[,\x1b]/.test(v)) { const o = parseOutput(k, v); if (o) outputs.push(o); }
  for (const [k, v] of extraOutputs) { const o = parseOutput(k, v); if (o) outputs.push(o); }
  return { id, cls, name: (kv.targetname || '').toLowerCase(), kv, outputs,
    origin: nums(kv.origin || '0 0 0'), angles: nums(kv.angles || '0 0 0'), body: -1, prop: -1 };
}
// health kits and ammo boxes (구급상자, 탄약 상자): the model by the size, or the one the map names when it is there
const ITEM = /^item_(healthkit|ammopack)_(small|medium|full)$/;
function itemProp(e, m) {
  const std = `models/items/${m[1] === 'healthkit' ? 'medkit' : 'ammopack'}_${m[2] === 'full' ? 'large' : m[2]}.mdl`, own = (e.kv.powerup_model || '').toLowerCase().replace(/\\/g, '/');
  return { model: own || std, fallback: std, item: m[1], origin: e.origin, angles: e.angles, skin: 0, solid: 0, ent: e.id, hidden: e.kv.startdisabled === '1',
    color: [255, 255, 255], anim: 'idle', hold: false, fade: null };
}
export function propFromEntity(e) {
  const item = ITEM.exec(e.cls);
  if (item) return itemProp(e, item);
  const model = (e.kv.model || '').toLowerCase().replace(/\\/g, '/');
  if (!/^prop_/.test(e.cls) || !model.endsWith('.mdl')) return null;
  if (e.kv.rendermode === '10') return null;
  return { model, origin: e.origin, angles: e.angles, skin: Number(e.kv.skin) || 0, solid: Number(e.kv.solid ?? 6),
    ent: e.cls === 'prop_static' ? -1 : e.id, hidden: e.kv.startdisabled === '1', color: nums(e.kv.rendercolor || '255 255 255'),
    anim: (e.kv.defaultanim || '').toLowerCase(), hold: e.kv.holdanimation === '1',
    fade: fadeRange(Number(e.kv.fademindist ?? -1), Number(e.kv.fademaxdist ?? 0)) };
}
/** A prop's fade distances [start, end] in units (null: never fades). Start defaults a little before the end. */
export function fadeRange(min, max) {
  if (!(max > 0)) return null;
  return [min > 0 && min < max ? min : max * 0.85, max];
}

// ---------------------------------------------------------------- build
function newBuf() { return { positions: [], normals: [], colors: [], uvs: [] }; }
function finishBuf(b) { for (const a of ['positions', 'normals', 'colors', 'uvs']) b[a] = new Float32Array(b[a]); return b; }
function bboxOf(pts) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let k = 0; k < 3; k++) { if (p[k] < mn[k]) mn[k] = p[k]; if (p[k] > mx[k]) mx[k] = p[k]; }
  return [mn, mx];
}

/**
 * Build geometry, collision data and entities from VMF text.
 * Static geometry is merged into opaque/translucent buffers; brush entities that move, toggle or detect the
 * player get a "body" with their own render buffers and brushes so the entity system can drive them.
 */
export function buildMap(text, onProgress) {
  const root = parseKeyValues(text);
  const out = {
    kind: 'vmf',
    opaque: newBuf(), translucent: newBuf(),
    brushes: [], bodies: [], entities: [], props: [], models: [], spawns: [], destinations: {}, sun: null,
    stats: { solids: 0, faces: 0, displacements: 0, entities: 0, failed: 0, props: 0 },
  };
  const bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity];
  const styleCache = new Map();
  const style = (m) => { let s = styleCache.get(m); if (!s) { s = materialStyle(m); styleCache.set(m, s); } return s; };

  const solidJobs = []; // [solidNode, entity]
  const collectSolids = (node, ent) => {
    for (const ch of node.children) {
      if (ch.name === 'solid') solidJobs.push([ch, ent]);
      if (ch.name === 'hidden') collectSolids(ch, ent);
    }
  };
  for (const top of root.children) {
    if (top.name === 'world') collectSolids(top, null);
    else if (top.name === 'entity') {
      const conn = top.children.find((c) => c.name === 'connections');
      const e = makeEntity(out.entities.length, top.kv, top.pairs, conn ? conn.pairs : []);
      out.entities.push(e);
      registerPointEntity(out, e);
      const prop = propFromEntity(e);
      if (prop) { e.prop = out.props.length; out.props.push({ ...prop, modelIndex: -1 }); }
      const kind = bodyKind(e.cls, e.kv);
      if (kind) {
        e.body = out.bodies.length;
        out.bodies.push({ ent: e.id, kind, solid: isSolidEntity(e.cls, e.kv) && kind !== 'trigger', render: kind === 'trigger' ? null : { opaque: newBuf(), translucent: newBuf() }, brushes: [] });
      }
      collectSolids(top, e);
    }
  }
  out.stats.entities = out.entities.length;
  out.stats.props = out.props.length;

  const total = solidJobs.length;
  for (let si = 0; si < total; si++) {
    const [solid, ent] = solidJobs[si];
    if (onProgress && si % 500 === 0) onProgress(si / total);
    const cls = ent ? ent.cls : 'worldspawn';
    const body = ent && ent.body >= 0 ? out.bodies[ent.body] : null;
    const sides = solid.children.filter((c) => c.name === 'side');
    const planes = [];
    let ok = true;
    for (const s of sides) {
      const m = (s.kv.plane || '').match(/\(([^)]*)\)\s*\(([^)]*)\)\s*\(([^)]*)\)/);
      if (!m) { ok = false; break; }
      planes.push(planeFromPoints(nums(m[1]), nums(m[2]), nums(m[3])));
    }
    if (!ok || planes.length < 4) { out.stats.failed++; continue; }
    out.stats.solids++;
    const windings = planes.map((pl, i) => {
      let w = baseWinding(pl);
      for (let j = 0; j < planes.length && w.length >= 3; j++) {
        if (j === i) continue;
        if (dot(planes[j].n, pl.n) > 0.99999 && Math.abs(planes[j].d - pl.d) < 0.01) { if (j < i) { w = []; break; } continue; }
        w = clipWinding(w, planes[j]);
      }
      return w;
    });
    const mats = sides.map((s) => (s.kv.material || '').toLowerCase().replace(/\\/g, '/'));
    const hasDisp = sides.some((s) => s.children.some((c) => c.name === 'dispinfo'));
    const pts = windings.flat();
    if (pts.length) {
      const [mn, mx] = bboxOf(pts);
      const allNonSolid = mats.every((m) => NONSOLID_TOOLS.test(m) || /water|slime/.test(m));
      if (body) {
        if (body.kind === 'trigger' || body.kind === 'teamwall' || (!allNonSolid && !hasDisp)) body.brushes.push({ planes, min: mn, max: mx });
      } else if (isSolidEntity(cls, ent ? ent.kv : {}) && !allNonSolid && !hasDisp) {
        out.brushes.push({ planes, min: mn, max: mx });
      }
    }
    if (RENDER_SKIP_CLASS.test(cls) || (ent && ent.kv.rendermode === '10')) continue;
    const sink = body ? body.render : out;

    for (let i = 0; i < sides.length; i++) {
      const w = windings[i];
      const mat = mats[i];
      const disp = sides[i].children.find((c) => c.name === 'dispinfo');
      if (hasDisp && !disp) continue; // brushes with displacements only draw the displacement faces
      if (!disp && (w.length < 3 || isToolHidden(mat))) continue;
      if (disp && w.length !== 4) continue;
      const st = style(mat);
      const tgt = st.translucent ? sink.translucent : sink.opaque;
      const un = nums(sides[i].kv.uaxis || '[1 0 0 0] 0.25'), vn = nums(sides[i].kv.vaxis || '[0 -1 0 0] 0.25');
      const uaxis = un.slice(0, 3), ushift = un[3] || 0, uscale = un[4] || 0.25;
      const vaxis = vn.slice(0, 3), vshift = vn[3] || 0, vscale = vn[4] || 0.25;
      const uvOf = (p) => [dot(p, uaxis) / uscale + ushift, dot(p, vaxis) / vscale + vshift];
      const tri = (a, b, c) => {
        const n = norm(cross(sub(b, a), sub(c, a)));
        if (!isFinite(n[0])) return;
        for (const p of [a, b, c]) {
          tgt.positions.push(p[0], p[1], p[2]);
          tgt.normals.push(n[0], n[1], n[2]);
          tgt.colors.push(st.color[0], st.color[1], st.color[2]);
          const uv = uvOf(p); tgt.uvs.push(uv[0], uv[1]);
          for (let k = 0; k < 3; k++) { if (p[k] < bmin[k]) bmin[k] = p[k]; if (p[k] > bmax[k]) bmax[k] = p[k]; }
        }
      };
      if (!disp) {
        out.stats.faces++;
        for (let k = 1; k < w.length - 1; k++) tri(w[0], w[k + 1], w[k]);
      } else {
        out.stats.displacements++;
        for (const t of buildDisplacement(w, planes[i], disp)) tri(t[0], t[1], t[2]);
      }
    }
  }
  out.bounds = { min: bmin, max: bmax };
  finishBuf(out.opaque); finishBuf(out.translucent);
  for (const b of out.bodies) {
    if (b.render) { finishBuf(b.render.opaque); finishBuf(b.render.translucent); }
    const all = b.brushes.flatMap((br) => [br.min, br.max]);
    [b.min, b.max] = all.length ? bboxOf(all) : [[0, 0, 0], [0, 0, 0]];
  }
  if (onProgress) onProgress(1);
  return out;
}

export function registerPointEntity(out, e) {
  const cls = e.cls, kv = e.kv;
  if (/^info_player_(teamspawn|start|deathmatch|terrorist|counterterrorist)$/.test(cls)) {
    // CS:S spawns have no teamnum: the class says the team, and its number is the same slot (2 T, 3 CT) as RED and BLU
    const tn = cls === 'info_player_terrorist' ? '2' : cls === 'info_player_counterterrorist' ? '3' : kv.teamnum;
    if (tn && cls.endsWith('terrorist')) out.game = out.version === 21 ? 'csgo' : 'css'; // played as it unless told otherwise (games.js)
    out.spawns.push({ origin: e.origin, yaw: e.angles[1] || 0, team: tn === '2' ? 'RED' : tn === '3' ? 'BLU' : '', name: kv.targetname || '',
      off: kv.startdisabled === '1', rounds: { RED: (kv.round_redspawn || '').toLowerCase(), BLU: (kv.round_bluespawn || '').toLowerCase() } }); // the round each team spawns here in
  } else if ((cls === 'info_teleport_destination' || cls === 'info_target' || cls === 'info_landmark') && kv.targetname) {
    out.destinations[kv.targetname.toLowerCase()] = { origin: e.origin, yaw: e.angles[1] || 0, pitch: e.angles[0] || 0 };
  } else if (cls === 'light_environment' && !out.sun) {
    const hdr = String(kv._lightHDR ?? '').trim().split(/\s+/).map(Number);
    out.sun = { colorHDR: hdr.length > 3 && hdr.every(Number.isFinite) ? hdr : null, scaleHDR: Number(kv._lightscaleHDR ?? 1) || 1, pitch: kv.pitch !== undefined ? Number(kv.pitch) : e.angles[0], yaw: e.angles[1] || 0,
      color: nums(kv._light || '255 255 255 200'), ambient: nums(kv._ambient || '150 150 180 80') };
  }
}

function buildDisplacement(w, plane, disp) {
  const kv = disp.kv;
  const power = Number(kv.power || 2);
  const size = (1 << power) + 1;
  const start = nums(kv.startposition || '0 0 0');
  const elevation = Number(kv.elevation || 0);
  // rotate the winding so that it starts at the corner closest to startposition
  let best = 0, bd = Infinity;
  w.forEach((p, i) => { const d = Math.hypot(...sub(p, start)); if (d < bd) { bd = d; best = i; } });
  const c = [0, 1, 2, 3].map((k) => w[(best + k) % 4]);
  const grid = (name) => {
    const node = disp.children.find((ch) => ch.name === name);
    return node ? Array.from({ length: size }, (_, r) => nums(node.kv['row' + r] || '')) : null;
  };
  const normals = grid('normals'), dists = grid('distances'), offsets = grid('offsets');
  const pts = [];
  for (let r = 0; r < size; r++) {
    const t = r / (size - 1);
    const left = lerp(c[0], c[1], t), right = lerp(c[3], c[2], t);
    for (let col = 0; col < size; col++) {
      let p = lerp(left, right, col / (size - 1));
      if (offsets && offsets[r].length >= col * 3 + 3) p = add(p, offsets[r].slice(col * 3, col * 3 + 3));
      if (normals && dists && normals[r].length >= col * 3 + 3) p = add(p, mul(normals[r].slice(col * 3, col * 3 + 3), dists[r][col] || 0));
      p = add(p, mul(plane.n, elevation));
      pts.push(p);
    }
  }
  const tris = [];
  const at = (r, col) => pts[r * size + col];
  for (let r = 0; r < size - 1; r++) {
    for (let col = 0; col < size - 1; col++) {
      const a = at(r, col), b = at(r + 1, col), cc = at(r + 1, col + 1), d = at(r, col + 1);
      // alternate the diagonal like Source does, emit both windings consistently
      if ((r + col) % 2 === 0) { tris.push([a, cc, b], [a, d, cc]); } else { tris.push([a, d, b], [b, d, cc]); }
    }
  }
  // make triangles face the same way as the brush face
  const fix = [];
  for (const t of tris) {
    const n = cross(sub(t[1], t[0]), sub(t[2], t[0]));
    fix.push(dot(n, plane.n) >= 0 ? t : [t[0], t[2], t[1]]);
  }
  return fix;
}

// ---------------------------------------------------------------- collision
export class CollisionWorld {
  /** terrain: a bsp's map.terrain; its slabs are counted in between the brushes, where bsp.js puts them */
  constructor(brushes, terrain = null, cell = 256) {
    this.brushes = brushes;
    this.cell = cell;
    this.grid = new Map();
    const g = this.ground = terrain ? new Terrain(terrain) : null; this.g0 = g ? g.at : Infinity; this.g1 = g ? g.at + g.count : Infinity;
    // everything's box, a hair larger, in one row: most of what is near is turned away by these alone
    const R = this.rough = new Float32Array((brushes.length + (g ? g.count : 0)) * 6), box = (b, i) => { for (let k = 0; k < 3; k++) { R[i * 6 + k] = b.min[k] - 0.02; R[i * 6 + 3 + k] = b.max[k] + 0.02; } this._insert(b, i); };
    brushes.forEach((b, i) => { if (i < this.g0) box(b, i); });
    if (g) {
      for (let i = 0; i < g.count; i++) if (g.box(i)) box(g, g.at + i);
      for (let i = g.at; i < brushes.length; i++) box(brushes[i], i + g.count); }
    this.stamp = new Uint32Array(brushes.length + (g ? g.count : 0));
    this.tick = 0;
  }
  _key(x, y) { return x * 73856093 ^ y * 19349663; }
  _insert(b, idx) {
    const c = this.cell;
    for (let x = Math.floor(b.min[0] / c); x <= Math.floor(b.max[0] / c); x++)
      for (let y = Math.floor(b.min[1] / c); y <= Math.floor(b.max[1] / c); y++) {
        const k = this._key(x, y);
        let a = this.grid.get(k); if (!a) { a = []; this.grid.set(k, a); }
        a.push(idx);
      }
  }
  // brushes whose grid cells touch the box min..max (each once)
  query(mn, mx, fn) {
    const cs = this.cell, R = this.rough, stamp = this.stamp, tick = ++this.tick, ax = mn[0], ay = mn[1], az = mn[2], bx = mx[0], by = mx[1], bz = mx[2];
    for (let x = Math.floor(ax / cs); x <= Math.floor(bx / cs); x++) for (let y = Math.floor(ay / cs); y <= Math.floor(by / cs); y++) {
      const a = this.grid.get(this._key(x, y));
      if (!a) continue;
      for (let q = 0; q < a.length; q++) {
        const i = a[q], o = i * 6;
        if (R[o + 5] < az || R[o + 2] > bz || R[o + 3] < ax || R[o] > bx || R[o + 4] < ay || R[o + 1] > by || stamp[i] === tick) continue;
        stamp[i] = tick;
        const land = i >= this.g0 && i < this.g1; if (land) this.ground.box(i - this.g0); // of the ground first only the box: the slab itself is made if it is met
        const b = land ? this.ground : this.brushes[i < this.g0 ? i : i - this.ground.count];
        if (b.max[2] < az || b.min[2] > bz || b.max[0] < ax || b.min[0] > bx || b.max[1] < ay || b.min[1] > by) continue;
        fn(land ? this.ground.get(i - this.g0) : b);
      }
    }
  }
  // does an axis-aligned box (center c, half extents h) overlap any solid brush?
  boxHits(c, h) {
    const cs = this.cell;
    this.tick++;
    const x0 = Math.floor((c[0] - h[0]) / cs), x1 = Math.floor((c[0] + h[0]) / cs);
    const y0 = Math.floor((c[1] - h[1]) / cs), y1 = Math.floor((c[1] + h[1]) / cs);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const a = this.grid.get(this._key(x, y));
      if (!a) continue;
      for (const i of a) {
        if (this.stamp[i] === this.tick) continue;
        this.stamp[i] = this.tick;
        const land = i >= this.g0 && i < this.g1; { const o = i * 6, R = this.rough; if (c[0] + h[0] <= R[o] || c[0] - h[0] >= R[o + 3] || c[1] + h[1] <= R[o + 1] || c[1] - h[1] >= R[o + 4] || c[2] + h[2] <= R[o + 2] || c[2] - h[2] >= R[o + 5]) continue; }
        let b = land ? this.ground.get(i - this.g0) : this.brushes[i < this.g0 ? i : i - this.ground.count]; if (land && b.flags & 4) continue;
        if (boxInBrush(land ? b.sheet : b, c, h)) return true;
      }
    }
    return false;
  }
}

/** reach: for a turned brush, how far the box goes along a plane's normal (movement.js boxReach); h is then what the box spans in the brush's space */
export function boxInBrush(b, c, h, eps = 0.03, reach = null) {
  if (c[0] + h[0] <= b.min[0] + eps || c[0] - h[0] >= b.max[0] - eps) return false;
  if (c[1] + h[1] <= b.min[1] + eps || c[1] - h[1] >= b.max[1] - eps) return false;
  if (c[2] + h[2] <= b.min[2] + eps || c[2] - h[2] >= b.max[2] - eps) return false;
  for (const p of b.planes) {
    const n = p.n;
    const r = reach ? reach(n) : Math.abs(n[0]) * h[0] + Math.abs(n[1]) * h[1] + Math.abs(n[2]) * h[2];
    if (dot(n, c) - r >= p.d - eps) return false;
  }
  return true;
}

/** the faces of a brush, out of its planes: [{ poly, n }] */
export function brushPolys(br, onlyFirst) {
  const polys = [];
  const size = Math.max(64, ...[0, 1, 2].map((k) => br.max[k] - br.min[k])) * 4;
  const c = [0, 1, 2].map((k) => (br.min[k] + br.max[k]) / 2);
  const planes = br.planes;
  for (let i = 0; i < (onlyFirst ? 1 : planes.length); i++) {
    const { n, d } = planes[i];
    const a = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let u = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
    const ul = Math.hypot(...u); u = u.map((x) => x / ul);
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const dc = n[0] * c[0] + n[1] * c[1] + n[2] * c[2] - d;
    const o = c.map((x, k) => x - n[k] * dc);
    let poly = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => o.map((x, k) => x + (u[k] * s + v[k] * t) * size));
    for (let j = 0; j < planes.length && poly.length >= 3; j++) {
      if (j === i) continue;
      const q = planes[j];
      if (q.n[0] * n[0] + q.n[1] * n[1] + q.n[2] * n[2] > 0.9999) continue;
      const next = [];
      for (let k = 0; k < poly.length; k++) {
        const P = poly[k], Q = poly[(k + 1) % poly.length];
        const dp = q.n[0] * P[0] + q.n[1] * P[1] + q.n[2] * P[2] - q.d, dq = q.n[0] * Q[0] + q.n[1] * Q[1] + q.n[2] * Q[2] - q.d;
        if (dp <= 0.01) next.push(P);
        if ((dp < -0.01 && dq > 0.01) || (dp > 0.01 && dq < -0.01)) { const t = dp / (dp - dq); next.push(P.map((x, m) => x + (Q[m] - x) * t)); }
      }
      poly = next;
    }
    if (poly.length < 3) continue;
    let area = 0;
    for (let k = 1; k < poly.length - 1; k++) {
      const e1 = poly[k].map((x, m) => x - poly[0][m]), e2 = poly[k + 1].map((x, m) => x - poly[0][m]);
      area += Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2;
    }
    if (area > 0.5) polys.push({ poly, n });
  }
  return polys;
}
