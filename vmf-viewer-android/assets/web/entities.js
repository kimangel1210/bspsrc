// Source-style entity I/O and the behaviour of the common map entities:
// doors, buttons, movelinear, rotating, toggleable brushes, triggers (multiple/once/teleport/push/hurt),
// logic_relay/auto/timer/case/compare/branch, math_counter, game_text and prop visibility.
// Pure JavaScript; the app passes callbacks for anything that touches rendering or the player.
import { boxInBrush } from './vmf.js';
import { MapSounds } from './ambient.js';
import { MapColors } from './colorcorrect.js';

const DEG = Math.PI / 180;
const sf = (e) => Number(e.kv.spawnflags) || 0;
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const vec = (s) => String(s || '0 0 0').trim().split(/\s+/).map(Number);
function angleDir(a) { // Source angles (pitch yaw roll) -> forward vector
  const p = (a[0] || 0) * DEG, y = (a[1] || 0) * DEG;
  return [Math.cos(p) * Math.cos(y), Math.cos(p) * Math.sin(y), -Math.sin(p)];
}
function axisAngleMatrix(ax, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c, [x, y, z] = ax;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y,
    t * x * y + s * z, t * y * y + c, t * y * z - s * x,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}
import { clipBoxToBrush, boxReach } from './movement.js';
import { findSeq, seqDuration } from './anim.js';
import { L } from './i18n.js';
import { MapFog } from './fog.js';
import { MapLights } from './lights.js';
const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const ARENA_PREROUND = 10; // seconds, TF2 tf_arena_preround_time
const mul3 = (a, b) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]));

// by the "material" key: glass, wood, metal, flesh, cinder block, ceiling tile, computer, unbreakable glass, rocks, web, none
const BREAK_SOUND = ['glass', 'crate', 'metal', 'flesh', 'concrete', 'ceiling', 'computer', '', 'concrete', 'flesh', ''].map((x) => x && 'breakable.' + x);
const HIT_SOUND = ['matglass', 'matwood', 'matmetal', '', 'matconcrete', '', 'computer', 'matglass', 'matconcrete', '', ''].map((x) => x && 'breakable.' + x);
export class EntitySystem {
  /**
   * @param map    loader output (entities, bodies, props, destinations)
   * @param hooks  { teleport(origin, yaw), push(vec, speed), kill(reason), message(text), bodyChanged(i), propChanged(i) }
   */
  constructor(map, hooks) {
    this.map = map;
    this.hooks = hooks;
    this.time = 0;
    this.queue = [];
    this.ents = map.entities.map((e) => ({ ...e, alive: true, outputs: e.outputs.map((o) => ({ ...o })), st: {} }));
    this.fog = new MapFog(this.ents, !!map.officialTf);
    this.lights = new MapLights(this.ents);
    this.sounds = new MapSounds(this.ents);
    this.colors = new MapColors(this.ents);
    for (const e of this.ents) if (/^env_soundscape/.test(e.cls)) e.st.scapeOff = e.kv.startdisabled === '1';
    this.byName = new Map();
    for (const e of this.ents) if (e.name) { if (!this.byName.has(e.name)) this.byName.set(e.name, []); this.byName.get(e.name).push(e); }
    this.bodies = map.bodies.map((b) => ({
      ...b, active: true, visible: true, offset: [0, 0, 0], rot: IDENT, pivot: map.entities[b.ent].origin,
      wmin: b.min, wmax: b.max, moved: false,
    }));
    // spawn room doorways: solid only for the other team (team from the linked func_respawnroom)
    this.playerTeam = 0;
    for (const e of this.ents) {
      if (e.cls !== 'func_respawnroomvisualizer' || e.body < 0 || e.kv.solid_to_enemies === '0') continue;
      const room = (this.byName.get((e.kv.respawnroomname || '').toLowerCase()) || []).find((r) => r.cls === 'func_respawnroom');
      const team = Number((room && room.kv.teamnum) || e.kv.teamnum || 0);
      if (team === 2 || team === 3) this.bodies[e.body].teamBlock = team;
    }
    this.props = map.props.map((p) => ({ ...p, visible: !p.hidden }));
    // animated models play their default sequence (DefaultAnim, else the first) from the start
    for (const p of this.props) {
      const a = this._anim(p);
      if (!a) continue;
      const si = p.anim ? findSeq(a, p.anim) : -1;
      p.seq = { index: si >= 0 ? si : 0, t0: 0, rate: p.isStatic ? 0 : 1, done: true }; // a static prop stands in its first frame
      p.defaultSeq = si; p.seq.done = !this._replays(p, a);
    }
    this.items = this.ents.filter((e) => e.prop >= 0 && this.props[e.prop].item);
    for (const e of this.items) e.st.enabled = e.kv.startdisabled !== '1';
    this.touching = new Set();
    // what I/O sees as the player (!activator): bhop maps name them to pick who a teleport takes
    this.player = { cls: 'player', name: '', body: -1, prop: -1, alive: true, kv: {}, outputs: [], st: {} };
    // parenting (parentname "name" or "name,attachment"): children follow their parent's movement and go with it
    this.children = new Map();
    for (const e of this.ents) {
      const pn = (e.kv.parentname || '').toLowerCase().split(',')[0];
      const par = pn && (this.byName.get(pn) || [])[0];
      if (!par || par === e) continue;
      e.parent = par;
      if (!this.children.has(par)) this.children.set(par, []);
      this.children.get(par).push(e);
    }
    // the payload cart prop is held to its train by a phys_constraint, not parented: it rides the train all the same
    for (const c of this.ents) {
      if (!/^phys_(constraint|lengthconstraint|ballsocket)$/.test(c.cls)) continue;
      const a1 = (this.byName.get((c.kv.attach1 || '').toLowerCase()) || [])[0], a2 = (this.byName.get((c.kv.attach2 || '').toLowerCase()) || [])[0];
      const [tr, o] = a1 && a1.cls === 'func_tracktrain' ? [a1, a2] : a2 && a2.cls === 'func_tracktrain' ? [a2, a1] : [];
      if (!tr || !o || o.parent || o === tr) continue;
      o.parent = tr;
      if (!this.children.has(tr)) this.children.set(tr, []);
      this.children.get(tr).push(o);
    }
    for (const e of this.ents) this._spawn(e);
    this._spawned = true;
    for (const e of this.ents) if (e.cls === 'team_train_watcher') this._spawn(e);
    // payload: team_train_watcher drives its train from the number of players in the cart's capture area
    this.watchers = this.ents.filter((w) => w.cls === 'team_train_watcher' && w.st.train);
    for (const w of this.watchers) w.st.train.st.watcher = w;
  }

  // ------------------------------------------------------------ setup
  _spawn(e) {
    const st = e.st, kv = e.kv;
    const body = e.body >= 0 ? this.bodies[e.body] : null;
    switch (e.cls) {
      case 'func_door': case 'func_button': case 'func_water_analog': {
        const dir = kv.movedir ? angleDir(vec(kv.movedir)) : [0, 0, 1];
        const size = body ? [body.max[0] - body.min[0], body.max[1] - body.min[1], body.max[2] - body.min[2]] : [0, 0, 0];
        const lip = num(kv.lip, 0);
        st.dir = dir;
        st.dist = e.cls === 'func_button' && (sf(e) & 1) ? 0
          : Math.max(0, Math.abs(dir[0]) * size[0] + Math.abs(dir[1]) * size[1] + Math.abs(dir[2]) * size[2] - lip);
        st.speed = num(kv.speed, e.cls === 'func_button' ? 5 : 100) || 100;
        st.wait = num(kv.wait, e.cls === 'func_button' ? 3 : 4);
        st.pos = 0; st.target = 0; st.kind = 'linear';
        st.locked = (sf(e) & 2048) !== 0 || kv.locked === '1';
        if (e.cls === 'func_door' && (sf(e) & 1)) { st.pos = st.target = 1; } // starts open
        break;
      }
      case 'func_door_rotating': case 'func_rot_button': {
        const f = sf(e);
        st.axis = f & 64 ? [1, 0, 0] : f & 128 ? [0, 1, 0] : [0, 0, 1];
        st.sign = f & 2 ? -1 : 1;
        st.dist = num(kv.distance, 90);
        st.speed = num(kv.speed, 100) || 100;
        st.wait = num(kv.wait, 4);
        st.pos = 0; st.target = 0; st.kind = 'rotate';
        st.locked = (f & 2048) !== 0;
        break;
      }
      case 'prop_door_rotating': { // props.cpp CBasePropDoor, CPropDoorRotating
        const f = sf(e), b = this.bodies[e.body], at = num(kv.spawnpos, 0), y = e.angles[1] * DEG;
        if (!b) break;
        st.axis = [0, 0, 1]; st.dist = Math.abs(num(kv.distance, 90)) || 90; st.speed = num(kv.speed, 100) || 100; st.wait = num(kv.returndelay, -1); st.kind = 'rotate';
        st.locked = (f & 2048) !== 0;
        // IsHingeOnLeft: the corner farthest from the hinge lies to the door's right. "Forward" is a turn to the right, then to the left
        const lo = [b.min[0] - e.origin[0], b.min[1] - e.origin[1]], hi = [b.max[0] - e.origin[0], b.max[1] - e.origin[1]], far = Math.hypot(...lo) > Math.hypot(...hi) ? lo : hi;
        st.forward = far[0] * Math.sin(y) - far[1] * Math.cos(y) > 0 ? 1 : -1; st.sign = st.forward; st.pos = st.target = 0;
        if (f & 1 || at === 1) st.pos = st.target = 1; else if (at === 2) { st.pos = st.target = 1; st.sign = -st.forward; }
        else if (at === 3 && kv.ajarangles) { const d = ((vec(kv.ajarangles)[1] - e.angles[1] + 540) % 360) - 180; st.sign = d < 0 ? -1 : 1; st.pos = st.target = Math.min(1, Math.abs(d) / st.dist); }
        break;
      }
      case 'func_movelinear': {
        st.dir = angleDir(vec(kv.movedir));
        st.dist = num(kv.movedistance, 100);
        st.speed = num(kv.speed, 100) || 100;
        st.pos = st.target = Math.min(1, Math.max(0, num(kv.startposition, 0)));
        st.kind = 'linear';
        break;
      }
      case 'func_rotating': {
        const f = sf(e);
        st.axis = f & 4 ? [1, 0, 0] : f & 8 ? [0, 1, 0] : [0, 0, 1];
        st.max = num(kv.maxspeed, 100) * (f & 2 ? -1 : 1);
        st.on = (f & 1) !== 0; st.angle = 0; st.kind = 'spin';
        break;
      }
      case 'func_tracktrain': {
        // rides its path_track chain at "height" above the nodes; "speed" is the starting speed, "startspeed" the most
        const f = sf(e), a = this._pathNamed(kv.target);
        if (!a) break;
        st.kind = 'track';
        st.max = Math.abs(num(kv.startspeed, 100)) || 100;
        st.speed = Math.max(-st.max, Math.min(st.max, num(kv.speed, 0)));
        st.dir = st.speed < 0 ? -1 : 1; st.last = Math.abs(st.speed) || st.max; st.goal = null;
        st.accel = num(kv.manualaccelspeed, 0); st.decel = num(kv.manualdecelspeed, 0);
        st.height = num(kv.height, 0);
        st.noPitch = (f & 1) !== 0; st.fixed = (f & 16) !== 0 || kv.orientationtype === '0';
        st.dmg = num(kv.dmg, 0); st.unblockable = (f & 512) !== 0;
        if (body && (f & 8)) body.solid = false; // passable
        st.a = a; st.b = this._nextPath(a, 1); st.s = 0;
        this._trackPose(e);
        break;
      }
      case 'team_train_watcher': {
        if (!this._spawned) break; // after the trains (see the constructor)
        const t = (this.byName.get((kv.train || '').toLowerCase()) || []).find((x) => x.cls === 'func_tracktrain');
        if (!t || t.st.kind !== 'track') break;
        st.train = t; st.cappers = 0; st.idle = 0; st.receding = false; st.applied = null;
        st.recedeTime = num(kv.train_recede_time, 0) || 30; // tf_escort_recede_time
        st.canRecede = kv.train_can_recede !== '0';
        st.modifier = num(kv.speed_forward_modifier, 1) || 1;
        st.links = [];
        for (let i = 1; i <= 8; i++) {
          const p = this._pathNamed(kv['linked_pathtrack_' + i]), cp = (this.byName.get((kv['linked_cp_' + i] || '').toLowerCase()) || [])[0];
          if (p) st.links.push({ path: p, cp: cp || null, done: false });
        }
        st.goalNode = this._pathNamed(kv.goal_node);
        t.st.recedeStop = this._pathNamed(kv.start_node) || t.st.a;
        break;
      }
      case 'trigger_capture_area':
        st.enabled = kv.startdisabled !== '1'; st.count = 0;
        break;
      case 'path_track':
        st.disabled = (sf(e) & 1) !== 0; st.alt = false;
        break;
      case 'func_brush': case 'func_illusionary': case 'func_breakable': case 'func_wall': case 'func_physbox':
      case 'func_reflective_glass': case 'func_lod':
        if (body && kv.startdisabled === '1') this._setBody(body, false);
        break;
      case 'func_wall_toggle':
        if (body && (sf(e) & 1)) this._setBody(body, false);
        break;
      case 'func_conveyor':
        if (!num(kv.speed, 0)) kv.speed = '100';
        break;
      case 'logic_timer':
        st.enabled = kv.startdisabled !== '1';
        st.next = this._timerDelay(e);
        break;
      case 'math_counter':
        st.min = num(kv.min, 0); st.max = num(kv.max, 0); st.value = num(kv.startvalue, 0);
        st.enabled = kv.startdisabled !== '1';
        break;
      case 'logic_compare':
        st.value = num(kv.initialvalue, 0); st.compare = num(kv.comparevalue, 0);
        break;
      case 'logic_branch':
        st.value = num(kv.initialvalue, 0) !== 0;
        break;
      default:
        if (/^trigger_|^func_(regenerate|nogrenades)$/.test(e.cls)) st.enabled = kv.startdisabled !== '1';
        if (e.cls === 'logic_relay') st.enabled = kv.startdisabled !== '1';
    }
    if (st.kind === 'linear' || st.kind === 'rotate') this._applyMover(e);
  }

  start() {
    for (const e of this.ents) {
      if (e.cls === 'logic_auto') {
        for (const ev of ['onmapspawn', 'onnewgame', 'onmultinewmap', 'onmultinewround']) this.fire(e, ev, null);
      }
    }
    // TF2: the round starts right away; a round timer with a setup phase opens the gates when it ends
    let setup = 0;
    for (const e of this.ents) {
      if (e.cls === 'tf_gamerules' || e.cls === 'team_control_point_master') this.fire(e, 'onroundstart', null);
      if (e.cls !== 'team_round_timer' || !e.alive || e.kv.startdisabled === '1') continue;
      this.fire(e, 'onroundstart', null);
      const len = num(e.kv.setup_length, 0);
      if (len > 0) { this.fire(e, 'onsetupstart', null); e.st.setupAt = this.time + len; setup = Math.max(setup, len); }
    }
    if (setup) this.hooks.message(L(`셋업 시간 ${Math.round(setup)}초 — 끝나면 셋업 문이 열립니다`, `Setup time ${Math.round(setup)}s — the setup doors open when it ends`));
    // arena: the round starts after the wait (tf_arena_preround_time, 10 s), then the spawn doors open
    this.arena = this.ents.find((e) => e.cls === 'tf_logic_arena' && e.alive) || null;
    if (this.arena) { this.arena.st.startAt = this.time + ARENA_PREROUND; this.hooks.message(L(`라운드 시작까지 ${ARENA_PREROUND}초`, `Round starts in ${ARENA_PREROUND}s`)); }
  }

  // ------------------------------------------------------------ I/O
  fire(e, event, activator, value) {
    for (const o of e.outputs) {
      if (o.event !== event || o.times === 0) continue;
      if (o.times > 0) o.times--;
      const param = o.param !== '' ? o.param : (value !== undefined ? String(value) : '');
      this.queue.push({ at: this.time + o.delay, target: o.target, input: o.input, param, caller: e, activator });
    }
  }

  _targets(name, caller, activator) {
    if (name === '!self' || name === '!caller') return caller ? [caller] : [];
    if (name === '!activator') return activator && activator.cls ? [activator] : []; // the player, or the train passing a path_track
    if (name === '!player' || name === '!pvsplayer' || name === 'player') return [this.player];
    if (name.endsWith('*')) {
      const pre = name.slice(0, -1);
      return this.ents.filter((e) => e.alive && (e.name.startsWith(pre) || e.cls.startsWith(pre)));
    }
    const list = this.byName.get(name);
    if (this.player.name && name === this.player.name) return [this.player, ...(list || []).filter((e) => e.alive)];
    if (list) return list.filter((e) => e.alive);
    return this.ents.filter((e) => e.alive && e.cls === name);
  }

  input(e, input, param, caller, activator) {
    if (e === this.player) return this._playerInput(input, param);
    const st = e.st, body = e.body >= 0 ? this.bodies[e.body] : null;
    switch (input) {
      case 'kill': case 'killhierarchy': case 'break':
        // a broken constraint lets go of what it held to a train (the payload cart drops off at the end)
        if (/^phys_(constraint|lengthconstraint|ballsocket)$/.test(e.cls)) { for (const n of [e.kv.attach1, e.kv.attach2]) for (const o of this.byName.get((n || '').toLowerCase()) || []) if (o.parent && o.parent.cls === 'func_tracktrain') this._unparent(o); }
        this._kill(e);
        if (input === 'break') this.fire(e, 'onbreak', activator);
        return;
      case 'fireuser1': case 'fireuser2': case 'fireuser3': case 'fireuser4':
        this.fire(e, 'onuser' + input.slice(-1), activator); return;
      case 'addoutput': this._addOutput(e, param); return;
      case 'clearparent': this._unparent(e); return;
      case 'alpha': e.kv.renderamt = String(Math.max(0, Math.min(255, Math.trunc(num(param, 0))))); if (body) this.hooks.bodyChanged(e.body, this); if (body) return; break;
    }
    if (e.prop >= 0 && this.props[e.prop].item) { if (/^(enable|disable|toggle)$/.test(input)) this._itemEnable(e, input === 'toggle' ? !st.enabled : input === 'enable'); return; }
    if (this.lights.of.has(e)) { this.lights.input(e, input, param); return; }
    if (this.colors.of.has(e)) { this.colors.input(e, input, param, this.time); return; }
    if (this.sounds.of.has(e)) { this.sounds.input(e, input, param, this.time); return; }
    if (/^env_soundscape/.test(e.cls)) { if (/^(enable|disable|toggleenabled)$/.test(input)) st.scapeOff = input === 'toggleenabled' ? !st.scapeOff : input === 'disable'; return; }
    if (e.cls === 'env_fog_controller') { this.fog.input(e, input, param, this.time); return; }
    if (e.cls === 'trigger_capture_area') {
      if (input === 'setcontrolpoint') { e.kv.area_cap_point = param; return; }
      if (input === 'capturecurrentcp') { this._capture(e); return; }
    }
    if (st.kind === 'linear' || st.kind === 'rotate') return this._moverInput(e, input, param, activator);
    if (st.kind === 'track') return this._trainInput(e, input, param);
    if (e.cls === 'team_train_watcher') {
      if (input === 'setnumtraincappers') st.cappers = Math.max(0, num(param, 0));
      else if (input === 'setspeedforwardmodifier') st.modifier = num(param, 1);
      return;
    }
    if (e.cls === 'path_track') {
      if (input === 'enablepath') st.disabled = false;
      else if (input === 'disablepath') st.disabled = true;
      else if (input === 'togglepath') st.disabled = !st.disabled;
      else if (input === 'enablealternatepath') st.alt = true;
      else if (input === 'disablealternatepath') st.alt = false;
      else if (input === 'togglealternatepath') st.alt = !st.alt;
      return;
    }
    if (st.kind === 'spin') {
      if (input === 'start') st.on = true;
      else if (input === 'stop') st.on = false;
      else if (input === 'toggle') st.on = !st.on;
      else if (input === 'reverse') st.max = -st.max;
      else if (input === 'setspeed') { st.on = num(param, 1) !== 0; st.scale = num(param, 1); }
      return;
    }
    if (/^trigger_|^func_(regenerate|nogrenades)$/.test(e.cls)) {
      if (input === 'enable') st.enabled = true;
      else if (input === 'disable') st.enabled = false;
      else if (input === 'toggle') st.enabled = !st.enabled;
      if (!st.enabled) this.touching.delete(e.id);
      return;
    }
    if (e.cls === 'func_conveyor') { // CFuncConveyor
      if (input === 'toggledirection') e.kv.speed = String(-num(e.kv.speed, 0));
      else if (input === 'setspeed') e.kv.speed = String(num(param, 0));
      return;
    }
    if (body && body.kind === 'toggle') {
      if (input === 'enable' || input === 'turnon') this._setBody(body, true);
      else if (input === 'disable' || input === 'turnoff') this._setBody(body, false);
      else if (input === 'toggle') this._setBody(body, !body.active);
      return;
    }
    if (e.prop >= 0) {
      const p = this.props[e.prop], a = this._anim(p);
      if (a && input === 'setanimation') { this._play(e, p, findSeq(a, param), activator); return; }
      if (a && input === 'setdefaultanimation') { p.defaultSeq = findSeq(a, param); return; }
      if (a && input === 'setplaybackrate') { const t = this.time - p.seq.t0; p.seq.rate = num(param, 1); p.seq.t0 = this.time - t * (p.seq.rate ? 1 : 0); return; }
      if (input === 'enable' || input === 'turnon' || input === 'enablecollision') this._setProp(e.prop, true);
      else if (input === 'disable' || input === 'turnoff') this._setProp(e.prop, false);
      return;
    }
    switch (e.cls) {
      case 'logic_relay':
        if (input === 'trigger' && st.enabled) {
          this.fire(e, 'ontrigger', activator);
          if (sf(e) & 1) st.enabled = false;
        } else if (input === 'enable') st.enabled = true;
        else if (input === 'disable') st.enabled = false;
        else if (input === 'toggle') st.enabled = !st.enabled;
        else if (input === 'enablerefire') st.enabled = true;
        else if (input === 'cancelpending') this.queue = this.queue.filter((q) => q.caller !== e);
        break;
      case 'logic_timer':
        if (input === 'enable') { st.enabled = true; st.next = this._timerDelay(e); }
        else if (input === 'disable') st.enabled = false;
        else if (input === 'toggle') { st.enabled = !st.enabled; st.next = this._timerDelay(e); }
        else if (input === 'refiretime') { e.kv.refiretime = param; st.next = this._timerDelay(e); }
        else if (input === 'resettimer') st.next = this._timerDelay(e);
        else if (input === 'firetimer') this.fire(e, 'ontimer', activator);
        break;
      case 'logic_case': {
        if (input === 'invalue') {
          for (let i = 1; i <= 16; i++) {
            const k = 'case' + String(i).padStart(2, '0');
            if (e.kv[k] !== undefined && e.kv[k] === param) { this.fire(e, 'on' + k, activator, param); return; }
          }
          this.fire(e, 'ondefault', activator, param);
        } else if (input === 'pickrandom' || input === 'pickrandomshuffle') {
          // Source: a random OnCase output that has at least one connection (the CaseNN values do not matter)
          const cases = [...new Set(e.outputs.map((o) => o.event).filter((ev) => /^oncase(0[1-9]|1[0-6])$/.test(ev)))];
          if (cases.length) this.fire(e, cases[Math.floor(Math.random() * cases.length)], activator);
        }
        break;
      }
      case 'math_counter': {
        if (!st.enabled && input !== 'enable') break;
        const v = num(param, 0), old = st.value;
        if (input === 'add') st.value += v;
        else if (input === 'subtract') st.value -= v;
        else if (input === 'multiply') st.value *= v;
        else if (input === 'divide') st.value = v ? st.value / v : st.value;
        else if (input === 'setvalue' || input === 'setvaluenofire') st.value = v;
        else if (input === 'getvalue') { this.fire(e, 'ongetvalue', activator, st.value); break; }
        else if (input === 'sethitmax' || input === 'setmaxvalue') { st.max = v; break; }
        else if (input === 'sethitmin' || input === 'setminvalue') { st.min = v; break; }
        else if (input === 'enable') { st.enabled = true; break; }
        else if (input === 'disable') { st.enabled = false; break; }
        else break;
        if (st.min !== st.max) st.value = Math.min(st.max, Math.max(st.min, st.value));
        if (input !== 'setvaluenofire') {
          this.fire(e, 'outvalue', activator, st.value);
          if (st.min !== st.max) {
            if (st.value >= st.max && old < st.max) this.fire(e, 'onhitmax', activator);
            if (st.value <= st.min && old > st.min) this.fire(e, 'onhitmin', activator);
          }
        }
        break;
      }
      case 'math_remap': {
        // InValue maps in1..in2 onto out1..out2 (flag 1: ignore values outside, 2: clamp)
        if (input === 'enable') { st.off = false; break; }
        if (input === 'disable') { st.off = true; break; }
        if (input !== 'invalue' || st.off) break;
        const v = num(param, 0), i1 = num(e.kv.in1, 0), i2 = num(e.kv.in2, 1), o1 = num(e.kv.out1, 0), o2 = num(e.kv.out2, 1);
        const lo = Math.min(i1, i2), hi = Math.max(i1, i2);
        if ((sf(e) & 1) && (v < lo || v > hi)) break;
        const x = (sf(e) & 2) ? Math.min(hi, Math.max(lo, v)) : v;
        this.fire(e, 'outvalue', activator, i2 === i1 ? o1 : o1 + (x - i1) * (o2 - o1) / (i2 - i1));
        break;
      }
      case 'logic_compare': {
        if (input === 'setvalue') st.value = num(param, 0);
        else if (input === 'setvaluecompare') { st.value = num(param, 0); this._compare(e, activator); }
        else if (input === 'setcomparevalue') st.compare = num(param, 0);
        else if (input === 'compare') this._compare(e, activator);
        break;
      }
      case 'logic_branch': {
        if (input === 'setvalue') st.value = num(param, 0) !== 0;
        else if (input === 'setvaluetest') { st.value = num(param, 0) !== 0; this.fire(e, st.value ? 'ontrue' : 'onfalse', activator); }
        else if (input === 'toggle') st.value = !st.value;
        else if (input === 'toggletest') { st.value = !st.value; this.fire(e, st.value ? 'ontrue' : 'onfalse', activator); }
        else if (input === 'test') this.fire(e, st.value ? 'ontrue' : 'onfalse', activator);
        break;
      }
      case 'game_text': case 'env_message': case 'game_text_tf':
        if (input === 'display' || input === 'showmessage') {
          const msg = e.kv.message || e.kv.text || '';
          if (msg) this.hooks.message(msg.replace(/\\n/g, '\n'));
        }
        if (input === 'settext') e.kv.message = param;
        break;
    }
  }

  /** the few things maps do to the player: a name, their gravity, a boost (Source: base velocity, which stays as speed) */
  _playerInput(input, param) {
    if (input === 'setfogcontroller') { const c = (this.byName.get(param.trim().toLowerCase()) || [])[0]; if (c) this.fog.setPlayer(c, this.time); return; }
    if (input === 'sethealth') { if (num(param, 1) <= 0) this.hooks.kill('sethealth'); return; }
    const m = input === 'addoutput' && param.trim().match(/^(\S+)\s+(.*)$/);
    if (!m) return;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'targetname') {
      // bhop blocks give the name that lets the teleport take you 0.09 s after landing and take it back 0.01 s later:
      // both can fall in one frame, so look what is touched under each name before it goes
      if (this._newName && this._toucher) this._touch(this._toucher);
      this.player.name = val.toLowerCase(); this._newName = true;
    } else if (key === 'gravity' && this.hooks.gravity) this.hooks.gravity(num(val, 1) || 1);
    else if (key === 'basevelocity') {
      const v = vec(val), l = Math.hypot(v[0], v[1], v[2]);
      if (l) this.hooks.push(v.map((x) => x / l), l, true);
    }
  }

  _compare(e, activator) {
    const { value, compare } = e.st;
    this.fire(e, value === compare ? 'onequalto' : 'onnotequalto', activator, value);
    if (value < compare) this.fire(e, 'onlessthan', activator, value);
    if (value > compare) this.fire(e, 'ongreaterthan', activator, value);
  }

  _timerDelay(e) {
    if (e.kv.userandomtime === '1') {
      const lo = num(e.kv.lowerrandombound, 1), hi = num(e.kv.upperrandombound, 2);
      return lo + Math.random() * (hi - lo);
    }
    return Math.max(0.01, num(e.kv.refiretime, 1));
  }

  _addOutput(e, param) {
    const p = param.trim();
    const m = p.match(/^(\S+)\s+(.*)$/);
    if (!m) return;
    const key = m[1].toLowerCase(), val = m[2];
    if (/^(on|out)/.test(key) && val.includes(':')) {
      const parts = val.split(':');
      e.outputs.push({ event: key, target: (parts[0] || '').toLowerCase(), input: (parts[1] || '').toLowerCase(),
        param: parts[2] || '', delay: num(parts[3], 0), times: parts[4] === undefined ? -1 : num(parts[4], -1) });
    } else {
      e.kv[key] = val;
      if (key === 'targetname') {
        e.name = val.toLowerCase();
        if (!this.byName.has(e.name)) this.byName.set(e.name, []);
        this.byName.get(e.name).push(e);
      }
    }
  }

  // ------------------------------------------------------------ movers
  _moverInput(e, input, param, activator) {
    const st = e.st;
    const isButton = e.cls === 'func_button' || e.cls === 'func_rot_button';
    if (input === 'lock') { st.locked = true; return; }
    if (input === 'unlock') { st.locked = false; return; }
    if (input === 'setspeed') { st.speed = num(param, st.speed); return; }
    if (e.cls === 'prop_door_rotating') {
      const open = input === 'open' || input === 'openawayfrom' || (input === 'toggle' && st.target === 0), from = input === 'openawayfrom' && this._targets(param, null, activator)[0];
      if (open ? !st.locked : input === 'close' || input === 'toggle') this._propDoor(e, open, activator, from ? (from.cls === 'player' ? this._toucher && this._toucher.center() : from.origin) : null);
      return;
    }
    if (e.cls === 'func_movelinear') {
      if (input === 'open') this._moveTo(e, 1, activator);
      else if (input === 'close') this._moveTo(e, 0, activator);
      else if (input === 'setposition') this._moveTo(e, Math.min(1, Math.max(0, num(param, 0))), activator);
      return;
    }
    if (isButton) {
      if (input === 'press' || input === 'pressin') this.press(e, activator, true);
      else if (input === 'pressout') this._moveTo(e, 0, activator);
      return;
    }
    if (input === 'open') this._moveTo(e, 1, activator);
    else if (input === 'close') this._moveTo(e, 0, activator);
    else if (input === 'toggle') this._moveTo(e, st.target > 0.5 ? 0 : 1, activator);
  }

  // ------------------------------------------------------------ trains (func_tracktrain on path_track)
  _pathNamed(name) { return name ? (this.byName.get(name.toLowerCase()) || []).find((p) => p.cls === 'path_track' && p.alive) || null : null; }
  /** the node after p (dir 1: its target, or altpath when switched) or before it (dir -1: the node whose next is p) */
  _nextPath(p, dir) {
    if (!p) return null;
    if (dir > 0) return this._pathNamed(p.st.alt && p.kv.altpath ? p.kv.altpath : p.kv.target);
    if (!this.paths) this.paths = this.ents.filter((q) => q.cls === 'path_track');
    return this.paths.find((q) => q.alive && q !== p && this._nextPath(q, 1) === p) || null;
  }
  _nodePos(p, e) { return [p.origin[0], p.origin[1], p.origin[2] + e.st.height]; }
  _trainInput(e, input, param) {
    const st = e.st, v = num(param, 0);
    const go = (speed) => { const was = st.speed; st.goal = null; st.speed = Math.max(-st.max, Math.min(st.max, speed)); if (st.speed) { st.dir = Math.sign(st.speed); st.last = Math.abs(st.speed); } if (!was && st.speed) this.fire(e, 'onstart', null); };
    if (input === 'startforward') go(st.max);
    else if (input === 'startbackward') go(-st.max);
    else if (input === 'stop') go(0);
    else if (input === 'resume') go(st.dir * st.last);
    else if (input === 'reverse') { st.dir = -st.dir; go(-st.speed); }
    else if (input === 'toggle') go(st.speed ? 0 : st.dir * st.last);
    else if (input === 'setspeed') go(st.dir * Math.abs(v) * st.max);
    else if (input === 'setspeedreal') go(st.dir * Math.abs(v));
    else if (input === 'setspeeddir') go(v * st.max);
    else if (input === 'setspeeddiraccel') {
      const sp = v * st.max * (v > 0 ? st.fwdMod ?? 1 : 1);
      if (!st.accel && !st.decel) go(sp); else st.goal = Math.max(-st.max, Math.min(st.max, sp));
    }
    else if (input === 'setmaxspeed') st.max = Math.abs(v) || st.max;
    else if (input === 'setspeedforwardmodifier') st.fwdMod = Math.max(0, num(param, 1));
    else if (input === 'teleporttopathtrack') {
      const p = this._pathNamed(param);
      if (p) { st.a = p; st.b = this._nextPath(p, 1); st.s = 0; this._trackPose(e); }
    }
  }
  /** place the train at distance s along a -> b, facing along the path (blended around the corners) */
  _trackPose(e) {
    const st = e.st, b = this.bodies[e.body];
    if (!b) return;
    const pa = this._nodePos(st.a, e), pb = st.b ? this._nodePos(st.b, e) : pa;
    const seg = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], len = Math.hypot(...seg);
    const t = len ? st.s / len : 0;
    const pos = [pa[0] + seg[0] * t, pa[1] + seg[1] * t, pa[2] + seg[2] * t];
    b.ownOff = [pos[0] - b.pivot[0], pos[1] - b.pivot[1], pos[2] - b.pivot[2]];
    if (!st.fixed && len) {
      const unit = (p, q) => { const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d); return l ? d.map((x) => x / l) : null; };
      const cur = seg.map((x) => x / len);
      const pp = this._nextPath(st.a, -1), np = st.b && this._nextPath(st.b, 1);
      const prev = pp && unit(this._nodePos(pp, e), pa), next = np && unit(pb, this._nodePos(np, e));
      const B = Math.min(len / 2, 48);
      let d = cur;
      const mix = (x, y, w) => { const m = [x[0] + (y[0] - x[0]) * w, x[1] + (y[1] - x[1]) * w, x[2] + (y[2] - x[2]) * w], l = Math.hypot(...m); return l > 1e-3 ? m.map((k) => k / l) : y; };
      if (prev && st.s < B) d = mix(prev, cur, 0.5 + 0.5 * st.s / B);
      else if (next && st.s > len - B) d = mix(cur, next, 0.5 * (st.s - (len - B)) / B);
      const yaw = Math.atan2(d[1], d[0]), pitch = st.noPitch ? 0 : -Math.asin(Math.max(-1, Math.min(1, d[2])));
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      // columns: forward, left, up (Source angles with no roll; the train's +X faces the way it goes)
      b.ownRot = [cp * cy, -sy, sp * cy, cp * sy, cy, sp * sy, -sp, 0, cp];
    } else b.ownRot = IDENT;
    this._place(e);
  }
  /** the train and the brushes riding on it (parented), as body indices: they push together */
  _hierarchy(e) {
    if (e.st.hier) return e.st.hier;
    const out = [], walk = (x) => { if (x.body >= 0) out.push(x.body); for (const c of this.children.get(x) || []) walk(c); };
    walk(e);
    return (e.st.hier = out);
  }
  _hierHit(hier, c, h) { return hier.some((k) => this.blocks(this.bodies[k]) && this.bodyHit(this.bodies[k], c, h)); }
  /** where a point ends up when the body b takes it along from where b was (old) */
  _movedWith(b, old, f) {
    const r = old.rot, q = [0, 1, 2].map((k) => f[k] - old.pivot[k] - old.offset[k]);
    return this.toWorld(b, [0, 1, 2].map((k) => r[k] * q[0] + r[3 + k] * q[1] + r[6 + k] * q[2] + old.pivot[k]));
  }
  /**
   * CPhysicsPushedEntities for doors and lifts: who stands on one of the bodies that move together, or is inside one after
   * the move, goes where it takes them. False when there is no room: the mover is blocked
   */
  _pushAside(b, old, hier, player, riding) {
    if (!riding && !this._hierHit(hier, player.center(), player.half())) return true;
    const f = player.feet(), dest = this._movedWith(b, old, f), tr = player.sweep(f, dest, new Set(hier));
    if (!tr.startSolid && tr.fraction > 0) player.setFeet(f.map((x, k) => x + (dest[k] - x) * tr.fraction));
    if (player.valid()) return true;
    player.setFeet(f);
    return false;
  }
  /**
   * Move the player out of a train's way, as Source does after a pusher moves (physics_main.cpp
   * CPhysicsPushedEntities, and on payload maps TF2's tf_pushentity.cpp). Rotation first, then the linear move.
   * Payload maps (a team_train_watcher): the player never stops the train and is never hurt by it; a rider is moved
   * with the train (and lifted as it tilts), anyone else is shoved away from it, sliding along walls.
   * Other maps: the player is moved the way the train's motion carries the point they stand on; a train marked
   * unblockable (spawnflag 512) always goes on and never hurts the player; any other train is blocked (it goes back)
   * and deals its "dmg" (100+ kills).
   */
  _trainPush(e, b, old, hier, player, riding) {
    const st = e.st, skip = new Set(hier), h = player.half();
    const O0 = [old.pivot[0] + old.offset[0], old.pivot[1] + old.offset[1], old.pivot[2] + old.offset[2]];
    const O1 = [b.pivot[0] + b.offset[0], b.pivot[1] + b.offset[1], b.pivot[2] + b.offset[2]];
    const lin = [O1[0] - O0[0], O1[1] - O0[1], O1[2] - O0[2]];
    const pitchOf = (r) => Math.asin(Math.max(-1, Math.min(1, -r[6])));
    const turned = old.rot !== b.rot && old.rot.some((x, k) => Math.abs(x - b.rot[k]) > 1e-6);
    const hit = () => this._hierHit(hier, player.center(), h);
    // TF2 CTFPhysicsPushEntities::MovePlayer: sweep up to 4 times, sliding along what it hits
    const movePlayer = (dir, dist) => {
      let v = dir.slice();
      for (let i = 0; i < 4 && dist > 0; i++) {
        const f = player.feet(), a = [f[0], f[1], f[2] + 4], to = [f[0] + v[0] * dist, f[1] + v[1] * dist, f[2] + v[2] * dist];
        const tr = player.sweep(a, to, skip);
        if (tr.allSolid || tr.startSolid) return;
        if (tr.fraction > 0) player.setFeet([a[0] + (to[0] - a[0]) * tr.fraction, a[1] + (to[1] - a[1]) * tr.fraction, a[2] + (to[2] - a[2]) * tr.fraction]);
        if (tr.fraction >= 1) return;
        const n = tr.normal, dn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
        dist = (1 - tr.fraction) * dist * (1 + (1 - Math.abs(dn)));
        v = [v[0] - n[0] * dn, v[1] - n[1] * dn, v[2] - n[2] * dn];
        const adj = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
        if (adj < 0) v = [v[0] - n[0] * adj, v[1] - n[1] * adj, v[2] - n[2] * adj];
      }
    };
    const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l ? v.map((x) => x / l) : [0, 0, 0]; };
    if (this.watchers.length) {
      // ---- payload (escort) push logic
      if (turned) {
        if (riding) {
          const dp = Math.abs(pitchOf(b.rot) - pitchOf(old.rot));
          if (dp) { const rp = Math.hypot(...[0, 1, 2].map((k) => (b.max[k] - b.min[k]) / 2)); movePlayer([0, 0, 1], Math.abs(Math.tan(dp)) * rp * 1.1); }
        } else if (hit()) {
          const f = player.feet(), d = [f[0] - O1[0], f[1] - O1[1], f[2] - O1[2]];
          const rp = Math.hypot(...[0, 1, 2].map((k) => (b.max[k] - b.min[k]) / 2)), rpl = Math.hypot(h[0], h[1], h[2]);
          const dir = norm(d), dist = Math.abs(rp + rpl - Math.hypot(...d)) * 1.1;
          for (let i = 0; i < 3 && hit(); i++) movePlayer(dir, dist * 0.35);
          if (hit()) movePlayer(dir, dist);
        }
      }
      const len = Math.hypot(...lin);
      if (len && (riding || hit())) {
        if (riding) movePlayer(norm(lin), len);
        else {
          const dir = norm([lin[0], lin[1], 0]);
          movePlayer(dir, len);
          if (!player.valid()) movePlayer(dir, len);
        }
      }
      return;
    }
    // ---- everything else (Source's CPhysicsPushedEntities): the point the player stands on goes where the train takes it
    const f = player.feet(), dest = this._movedWith(b, old, f);
    if (st.unblockable) {
      // never blocked by the player: put them there, nudge half a unit along the train's axes if that is inside
      // something, and otherwise leave them there even inside a wall (the movement code's CheckStuck nudges them out)
      player.setFeet(dest);
      if (player.valid()) return;
      const ax = [[b.rot[0], b.rot[3], b.rot[6]], [b.rot[1], b.rot[4], b.rot[7]]];
      for (let k = 0; k < 4; k++) {
        const a = ax[k >> 1], fac = k & 1 ? -0.5 : 0.5;
        player.setFeet([dest[0] + a[0] * fac, dest[1] + a[1] * fac, dest[2] + a[2] * fac]);
        if (player.valid()) return;
      }
      player.setFeet(dest);
      return;
    }
    const tr = player.sweep(f, dest, skip);
    if (!tr.startSolid && tr.fraction > 0) player.setFeet([f[0] + (dest[0] - f[0]) * tr.fraction, f[1] + (dest[1] - f[1]) * tr.fraction, f[2] + (dest[2] - f[2]) * tr.fraction]);
    if (player.valid()) return;
    // blocked: the train goes back where it was, and CFuncTrackTrain::Blocked hurts whoever is in the way
    player.setFeet(f);
    b.ownRot = old.rot; // _trackPose will redo it from the path; put it back for now
    st.blockedAt = this.time;
    this._trackUndo(e);
    if (st.dmg >= 100) this.hooks.kill('train');
  }
  /** run the train along its path for dt; passing a node fires its OnPass and may change the speed or stop the train */
  _trackUndo(e) { const st = e.st, u = st.undo; if (!u) return; st.a = u.a; st.b = u.b; st.s = u.s; st.speed = u.speed; this._trackPose(e); }
  _trackStep(e, dt) {
    const st = e.st;
    st.undo = { a: st.a, b: st.b, s: st.s, speed: st.speed };
    if (st.goal !== null) {
      const rate = Math.abs(st.goal) > Math.abs(st.speed) || Math.sign(st.goal) !== Math.sign(st.speed) ? st.accel : st.decel;
      const was = st.speed;
      st.speed = rate ? (st.speed < st.goal ? Math.min(st.goal, st.speed + rate * dt) : Math.max(st.goal, st.speed - rate * dt)) : st.goal;
      if (st.speed === st.goal) st.goal = null;
      if (st.speed) { st.dir = Math.sign(st.speed); st.last = Math.abs(st.speed); }
      if (!was && st.speed) this.fire(e, 'onstart', null);
    }
    if (!st.speed || !st.b) return false;
    let move = st.speed * dt;
    const halt = () => { st.speed = 0; st.goal = null; move = 0; };
    const pass = (p) => {
      this.fire(p, 'onpass', e);
      if (st.watcher && st.speed > 0) this._watcherPass(st.watcher, p);
      if (st.speed < 0 && p === st.recedeStop) { halt(); return; } // a payload cart rolls back only to its last checkpoint
      const ps = num(p.kv.speed, 0);
      if (ps > 0) { st.speed = Math.sign(st.speed) * Math.min(ps, st.max); st.last = Math.abs(st.speed); move = Math.sign(move) * Math.min(Math.abs(move), Math.abs(st.speed) * dt); }
      if (sf(p) & 8) halt(); // "disable train": stop here
    };
    for (let guard = 0; guard < 64 && move; guard++) {
      const pa = this._nodePos(st.a, e), pb = this._nodePos(st.b, e);
      const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
      if (move > 0) {
        if (st.s + move < len) { st.s += move; break; }
        move -= len - st.s; st.s = len;
        const n = this._nextPath(st.b, 1);
        pass(st.b);
        if (!move) break;
        if (!n || n.st.disabled) { halt(); break; }
        st.a = st.b; st.b = n; st.s = 0;
      } else {
        if (st.s + move > 0) { st.s += move; break; }
        move += st.s; st.s = 0;
        const n = this._nextPath(st.a, -1);
        pass(st.a);
        if (!move) break;
        if (!n || n.st.disabled) { halt(); break; }
        st.b = st.a; st.a = n;
        const q = this._nodePos(n, e); st.s = Math.hypot(pa[0] - q[0], pa[1] - q[1], pa[2] - q[2]);
      }
    }
    this._trackPose(e);
    return true;
  }

  /** the cart reached a checkpoint: its control point is captured; the goal node wins the round */
  _watcherPass(w, p) {
    const t = w.st.train, team = this._attackers(w);
    for (const l of w.st.links) {
      if (l.done || l.path !== p) continue;
      l.done = true; t.st.recedeStop = p;
      if (l.cp && !l.cp.st.captured) { l.cp.st.captured = true; this.fire(l.cp, 'oncapteam' + (team - 1), null); this.fire(l.cp, 'onownerchangedtoteam' + (team - 1), null); }
    }
    if (p === w.st.goalNode && !w.st.won) {
      w.st.won = true;
      for (const m of this.ents) if (m.cls === 'team_control_point_master') this.fire(m, 'onwonbyteam' + (team - 1), null);
    }
  }
  /** stop following the parent, staying where it is now */
  _unparent(e) {
    const par = e.parent;
    if (!par) return;
    const list = this.children.get(par);
    if (list) list.splice(list.indexOf(e), 1);
    e.parent = null;
    if (e.body >= 0) { const b = this.bodies[e.body]; b.ownRot = b.rot; b.ownOff = b.offset; }
  }
  /** a capture area's CaptureCurrentCP: its point goes to the attackers; the payload's last point wins the round */
  _capture(area) {
    const cp = (this.byName.get((area.kv.area_cap_point || '').toLowerCase()) || [])[0];
    const w = this.watchers.find((x) => area.parent === x.st.train || x.st.links.some((l) => l.cp === cp));
    const team = w ? this._attackers(w) : 3;
    if (!cp || cp.st.captured) return;
    cp.st.captured = true;
    this.fire(cp, 'oncapteam' + (team - 1), null); this.fire(cp, 'onownerchangedtoteam' + (team - 1), null);
    if (!w) return;
    for (const l of w.st.links) if (l.cp === cp) l.done = true;
    if (!w.st.won && w.st.links.length && w.st.links.every((l) => l.done)) {
      w.st.won = true;
      for (const m of this.ents) if (m.cls === 'team_control_point_master') this.fire(m, 'onwonbyteam' + (team - 1), null);
    }
  }
  /** the team pushing the cart (BLU unless the capture areas only let RED capture) */
  _attackers(w) {
    const area = this.ents.find((a) => a.cls === 'trigger_capture_area' && a.parent === w.st.train);
    return area && area.kv.team_cancap_3 === '0' && area.kv.team_cancap_2 !== '0' ? 2 : 3;
  }
  /** team_train_watcher think: 1/2/3+ pushers move the cart at 55/77/100% of its top speed; left alone, it rolls back */
  _watch(w, dt) {
    const st = w.st, t = st.train;
    let want;
    const setup = this._inSetup(); // the cart is locked during setup
    if (setup) st.idle = 0;
    // hills (path_track flags 32 uphill, 64 downhill on both ends of the stretch): the cart rolls down by itself
    const a = t.st.a, b = t.st.b, hill = b && (sf(a) & 32) && (sf(b) & 32) ? 1 : b && (sf(a) & 64) && (sf(b) & 64) ? 2 : 0;
    if (hill === 2 && !setup) { want = 1; st.idle = 0; st.receding = false; }
    else if (st.cappers > 0 && !setup) { want = [0, 0.55, 0.77, 1][Math.min(3, st.cappers)] * st.modifier; st.idle = 0; st.receding = false; }
    else if (hill === 1) { want = -1; st.idle = 0; st.receding = false; }
    else {
      st.idle += dt;
      if (st.receding) { if (!t.st.speed && t.st.goal === null) st.receding = false; want = null; }
      else want = 0;
      const home = t.st.a === t.st.recedeStop && t.st.s === 0;
      if (st.canRecede && !st.receding && !st.won && st.idle >= st.recedeTime && !home) {
        st.receding = true; want = null; st.idle = 0;
        this.fire(w, 'ontrainstartrecede', null);
        if (w.kv.handle_train_movement === '1') this._trainInput(t, 'setspeeddiraccel', '-0.1'); // the watcher rolls it back itself
      }
    }
    // older payload maps move the cart with their own logic (math_remap -> logic_case -> SetSpeedDirAccel); the
    // watcher only times the roll back. With handle_train_movement it drives the cart itself, hills included.
    if (w.kv.handle_train_movement !== '1') return;
    if (want !== null && want !== st.applied) { st.applied = want; this._trainInput(t, 'setspeeddiraccel', String(want)); }
    if (want === null) st.applied = null;
  }

  _moveTo(e, target, activator) {
    const st = e.st;
    if (st.target === target && st.pos === target) return;
    if (e.cls === 'func_door' || e.cls === 'func_door_rotating') {
      // SetSpeed counts from the next order on (CBaseDoor): closing again takes the new speed, opening while it opens does not
      if (target === 0 || st.target !== 1) st.rate = st.speed;
      if (target === 1 && st.target !== 1) this.fire(e, 'onopen', activator);
      if (target === 0 && st.target !== 0) this.fire(e, 'onclose', activator);
    }
    st.target = target; st.activator = activator; st.returnAt = null;
  }

  /** a prop door and those of its name (or its slavename) go together. away: a place to open away from; without one it opens forward */
  _propDoor(e, open, activator, away = null) {
    const name = (e.kv.slavename || e.name || '').toLowerCase(), all = new Set([e, ...(name ? this.byName.get(name) || [] : [])]);
    for (const d of all) {
      const st = d.st; if (d.cls !== 'prop_door_rotating' || !d.alive || st.kind !== 'rotate' || (open ? st.target === 1 : st.target === 0)) continue;
      if (open && st.pos === 0) {
        const way = num(d.kv.opendir, 0), y = d.angles[1] * DEG, front = away && Math.cos(y) * (away[0] - d.origin[0]) + Math.sin(y) * (away[1] - d.origin[1]) > 0;
        st.sign = way === 2 || (way === 0 && front) ? -st.forward : st.forward;
      }
      this.fire(d, open ? 'onopen' : 'onclose', activator); st.rate = st.speed; this._moveTo(d, open ? 1 : 0, activator);
    }
  }

  /** player pressed a button or door ("use" / shot it / touched it) */
  press(e, activator, forced = false) {
    const st = e.st;
    if (e.cls === 'func_button' || e.cls === 'func_rot_button') {
      if (st.locked && !forced) { this.fire(e, 'onuselocked', activator); return; }
      if (st.target === 1 && !(sf(e) & 32)) return; // already pressed
      if (sf(e) & 32 && st.target === 1) { this._moveTo(e, 0, activator); this.fire(e, 'onpressed', activator); return; }
      this.fire(e, 'onpressed', activator);
      this.fire(e, 'ondamaged', activator);
      this._moveTo(e, 1, activator);
      return;
    }
    if (e.cls === 'prop_door_rotating') { // CBasePropDoor::OnUse
      const shut = st.pos === 0 && st.target === 0, open = st.pos === 1 && st.target === 1, closes = sf(e) & 8192, away = this._toucher ? this._toucher.center() : null;
      if (sf(e) & 32768) return;
      if (shut || (open && closes)) { if (st.locked) this.fire(e, 'onlockeduse', activator); else this._propDoor(e, shut, activator, away); }
      else if (st.target === 1 && st.pos < 1) { if (closes) this._propDoor(e, false, activator); } else if (!open) this._propDoor(e, true, activator, away);
      return;
    }
    if (e.cls === 'func_door' || e.cls === 'func_door_rotating') {
      if (st.locked) { this.fire(e, 'onlockeduse', activator); return; }
      if (sf(e) & 32 || (st.wait === -1 && st.target === 1)) this._moveTo(e, st.target > 0.5 ? 0 : 1, activator);
      else this._moveTo(e, 1, activator);
    }
  }

  /**
   * A melee hit on a brush entity (CBreakable, CBreakableSurface and CBaseButton of the public SDK).
   * body: its index; type: 'club' (TF2's melee weapons) or 'bullet' (CS:S's knife); at: where; Returns whether it took it.
   */
  hurt(body, damage, type, at) {
    const e = this.ents.find((x) => x.alive && x.body === body), st = e && e.st;
    if (!e) return false;
    if (e.cls === 'func_button') {
      this.fire(e, 'ondamaged', this.player);
      if ((sf(e) & 512 || num(e.kv.health, 0)) && !st.locked) this.press(e, this.player);
      return true;
    }
    if (e.cls === 'func_breakable_surf') { if (type === 'blast') this._blowPanes(e, at); else this._hitPane(e, at); return true; }
    if (!/^func_(breakable|physbox)$/.test(e.cls)) return false;
    const max = num(e.kv.health, 0);
    if (!(max > 0) || sf(e) & 1 || damage < num(e.kv.minhealthdmg, 0)) return false;
    if (e.kv.damagefilter && !this._playerPasses(e.kv.damagefilter, 0, true)) return true;
    if (st.health === undefined) st.health = max;
    st.health = Math.trunc(st.health - damage * (type === 'bullet' ? 0.5 : type === 'blast' ? 1.25 : 1.5)); // func_breakdmg_bullet, _explosive, _club
    this.fire(e, 'onhealthchanged', this.player, Math.max(0, st.health / max));
    const mat = Math.min(10, Math.max(0, num(e.kv.material, 0)));
    if (st.health <= 0) { this.input(e, 'break', '', null, this.player); this._sound(BREAK_SOUND[mat]); } else this._sound(HIT_SOUND[mat]);
    return true;
  }
  /** an explosion (CTFGameRules::RadiusDamage): whatever breaks within reach and in its sight takes less the further it is, half at the edge. sees(from, to) -> the body met, null: nothing between */
  blast(at, damage, radius, sees, falls = (d) => damage * (1 - 0.5 * Math.min(1, d / radius))) {
    for (const e of this.ents.filter((x) => x.alive && x.body >= 0 && /^func_(breakable|breakable_surf|physbox|button)$/.test(x.cls))) {
      const b = this.bodies[e.body]; if (!b || !b.active || !b.wmin) continue; const near = at.map((x, k) => Math.max(b.wmin[k], Math.min(b.wmax[k], x))); if (Math.hypot(...near.map((x, k) => x - at[k])) > radius) continue;
      const mid = at.map((x, k) => (b.wmin[k] + b.wmax[k]) / 2), met = sees(at, mid); if (met && met.body !== e.body) continue;
      const end = met ? met.at : mid, d = Math.hypot(...end.map((x, k) => x - at[k])); this.hurt(e.body, falls(d), 'blast', near);
    }
  }
  _sound(name) { if (name && this.hooks.sound) this.hooks.sound(name); }

  // ---- glass that breaks in panes of about 12 units (func_breakable_surf)
  _crack(e) {
    const st = e.st, v = (k) => vec(e.kv[k]), sub = (a, b) => a.map((x, i) => x - b[i]), len = (a) => Math.hypot(...a);
    const ll = v('lowerleft'); let w = sub(v('lowerright'), ll), h = sub(v('upperleft'), ll), o = ll;
    if (Math.abs(w[2]) > Math.abs(h[2])) [w, h] = [h, w]; // h: the direction that goes up
    if (h[2] < 0) { o = o.map((x, i) => x + h[i]); h = h.map((x) => -x); }
    const W = len(w) || 1, H = len(h) || 1, nw = Math.max(1, Math.min(16, Math.floor(W / 12))), nh = Math.max(1, Math.min(16, Math.floor(H / 12)));
    st.glass = { o, w: w.map((x) => x / W), h: h.map((x) => x / H), pw: W / nw, ph: H / nh, nw, nh, s: new Float32Array(nw * nh).fill(1), weak: 0.2 * num(e.kv.fragility, 100) / 100 };
    this.bodies[e.body].solid = false; // one walks through, breaking what is left
    this.fire(e, 'onbreak', this.player);
  }
  _paneAt(g, p) { const d = p.map((x, i) => x - g.o[i]), dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]; return [dot(g.w) / g.pw, dot(g.h) / g.ph]; }
  _shatter(e, x, y) {
    const g = e.st.glass;
    if (x < 0 || y < 0 || x >= g.nw || y >= g.nh || g.s[y * g.nw + x] === -1) return;
    g.s[y * g.nw + x] = -1; g.dirty = g.think = true;
  }
  _hitPane(e, at) {
    if (!e.st.glass) this._crack(e);
    const g = e.st.glass, [fx, fy] = this._paneAt(g, at), x = Math.trunc(fx), y = Math.trunc(fy), rx = fx - x, ry = fy - y, coin = () => Math.random() < 0.5;
    this._shatter(e, x, y);
    if (e.kv.surfacetype !== '1') { // glass, not tile: the panes next to it when it was hit near an edge, now and then those above
      if (rx > 0.8) this._shatter(e, x + 1, y); else if (rx < 0.2) this._shatter(e, x - 1, y);
      if (ry > 0.8) this._shatter(e, x, y + 1); else if (ry < 0.2) this._shatter(e, x, y - 1);
      if (coin()) { this._shatter(e, x, y + 1); if (coin()) this._shatter(e, x, y + 2); }
    }
  }
  // an explosion takes the whole window; of tiles a rough patch (CBreakableSurface::TraceAttack)
  _blowPanes(e, at) {
    if (!e.st.glass) this._crack(e); const g = e.st.glass;
    if (e.kv.surfacetype !== '1') { for (let y = 0; y < g.nh; y++) for (let x = 0; x < g.nw; x++) this._shatter(e, x, y); return; }
    const [cx, cy] = this._paneAt(g, at).map(Math.trunc);
    for (let x = cx - 4; x < cx + 4; x++) for (let y = cy - 4; y < cy + 4; y++) if (Math.abs(cx - x) + Math.abs(cy - y) < 2 + Math.floor(Math.random() * 4)) this._shatter(e, x, y);
  }
  // each engine tick: panes the rest no longer holds up fall, and the player breaks those they touch
  _glass(player) {
    this._panes = this._panes || this.ents.filter((e) => e.cls === 'func_breakable_surf' && e.body >= 0);
    for (const e of this._panes) {
      const g = e.st.glass; if (!g || !e.alive) continue;
      if (player && this.bodyHit(this.bodies[e.body], player.center(), player.half())) {
        const c = player.center(), h = player.half(), a = this._paneAt(g, c.map((x, k) => x - h[k])), b = this._paneAt(g, c.map((x, k) => x + h[k]));
        const [x0, x1] = [Math.floor(Math.max(0, Math.min(a[0], b[0]))), Math.ceil(Math.min(g.nw, Math.max(a[0], b[0])))], [y0, y1] = [Math.floor(Math.max(0, Math.min(a[1], b[1]))), Math.ceil(Math.min(g.nh, Math.max(a[1], b[1])))];
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this._shatter(e, x, y);
      }
      if (g.think && e.kv.surfacetype !== '1') {
        g.think = false;
        const S = (x, y) => Math.max(0, g.s[y * g.nw + x]), at = g.s.slice(), R = g.nw - 1, T = g.nh - 1;
        for (let y = 0; y < g.nh; y++) for (let x = 0; x < g.nw; x++) if (g.s[y * g.nw + x] !== -1) {
          at[y * g.nw + x] = (0.01 + (y === T ? 1 : S(x, y + 1)) + 1.25 * (y ? S(x, y - 1) : 1) + (x ? S(x - 1, y) : 1) + (x === R ? 1 : S(x + 1, y)) + (y && x ? S(x - 1, y - 1) : 1)
            + (y && x < R ? S(x + 1, y - 1) : 1) + 0.25 * (y === T || x === R ? 1 : S(x + 1, y + 1)) + 0.25 * (y === T || !x ? 1 : S(x - 1, y + 1))) / 6.75;
        }
        g.s = at;
        for (let y = 0; y < g.nh; y++) for (let x = 0; x < g.nw; x++) if (g.s[y * g.nw + x] !== -1 && g.s[y * g.nw + x] < g.weak) this._shatter(e, x, y);
      }
      if (g.dirty) { g.dirty = false; this._sound('breakable.matglass'); if (this.hooks.panes) this.hooks.panes(e.body, g); }
    }
  }

  _applyMover(e) {
    const st = e.st, b = this.bodies[e.body];
    if (!b) return;
    if (st.kind === 'linear') { b.ownOff = [st.dir[0] * st.dist * st.pos, st.dir[1] * st.dist * st.pos, st.dir[2] * st.dist * st.pos]; b.ownRot = IDENT; }
    else if (st.kind === 'rotate') { b.ownRot = axisAngleMatrix(st.axis, st.sign * st.dist * st.pos * DEG); }
    else if (st.kind === 'spin') { b.ownRot = axisAngleMatrix(st.axis, st.angle * DEG); }
    this._place(e);
  }

  /** how e has moved from where the map placed it: x -> rot (x - pivot) + pivot + offset (null: never moved) */
  _frame(e) {
    const b = e.body >= 0 ? this.bodies[e.body] : null;
    if (b) return { rot: b.rot, pivot: b.pivot, offset: b.offset };
    return e.frame || null;
  }
  /** a point of the map as placed, where e's parent has taken it (the same array when nothing moved) */
  carried(e, p) {
    const f = e.frame;
    if (!f) return p;
    const d = [0, 1, 2].map((k) => p[k] - f.pivot[k]), R = f.rot;
    return [0, 1, 2].map((k) => R[k * 3] * d[0] + R[k * 3 + 1] * d[1] + R[k * 3 + 2] * d[2] + f.pivot[k] + f.offset[k]);
  }
  /** where e is heard from: a brush entity's middle, else its origin, wherever it has moved to */
  whereIs(e) { const b = e.body >= 0 ? this.bodies[e.body] : null; return b ? b.wmin.map((x, k) => (x + b.wmax[k]) / 2) : this.carried(e, e.origin); }
  /** e's own movement composed with its parent's, then the same for everything attached to e */
  _place(e) {
    const pf = e.parent ? this._frame(e.parent) : null;
    const b = e.body >= 0 ? this.bodies[e.body] : null;
    if (b) {
      const R = b.ownRot || IDENT, off = b.ownOff || [0, 0, 0];
      if (pf) {
        // parent: y -> Rp (y - pp) + pp + op, applied to the child's own x -> R (x - pv) + pv + off
        const Rp = pf.rot, pv = b.pivot, pp = pf.pivot, op = pf.offset;
        const d = [pv[0] + off[0] - pp[0], pv[1] + off[1] - pp[1], pv[2] + off[2] - pp[2]];
        b.rot = mul3(Rp, R);
        b.offset = [0, 1, 2].map((k) => Rp[k * 3] * d[0] + Rp[k * 3 + 1] * d[1] + Rp[k * 3 + 2] * d[2] + pp[k] + op[k] - pv[k]);
      } else { b.rot = R; b.offset = off; }
      this._updateBounds(b);
      this.hooks.bodyChanged(e.body, this);
    } else if (pf) e.frame = pf;
    if (e.prop >= 0 && b && e.cls === 'prop_door_rotating') { this.props[e.prop].frame = this._frame(e); this.hooks.propChanged(e.prop, this); }
    else if (e.prop >= 0 && pf) { this.props[e.prop].frame = pf; this.hooks.propChanged(e.prop, this); }
    for (const c of this.children.get(e) || []) this._place(c);
  }
  _anim(p) { const m = p.modelIndex >= 0 && this.map.models ? this.map.models[p.modelIndex] : null; return m && m.anim && m.anim.seqs.length ? m.anim : null; }
  /** prop_dynamic SetAnimation: play once (or loop if the sequence loops), then OnAnimationDone */
  _play(e, p, si, activator) {
    if (si < 0) return;
    p.seq = { index: si, t0: this.time, rate: 1, done: false };
    this.fire(e, 'onanimationbegun', activator);
    this.hooks.propChanged(e.prop, this);
  }
  /** where a prop's animation is: sequence index and seconds into it (the renderer poses the model from this) */
  // a default motion that is not made to go round starts over when it ends (CDynamicProp::AnimThink): crow flocks
  _replays(p, a) { const s = p.defaultSeq >= 0 && a.seqs[p.defaultSeq]; return !!s && !p.isStatic && !p.hold && !s.loop && seqDuration(a, p.defaultSeq) > 0; }
  animTime(p) { return p.seq ? (this.time - p.seq.t0) * p.seq.rate : 0; }
  _kill(e) {
    if (!e.alive) return;
    e.alive = false;
    if (e.body >= 0) this._setBody(this.bodies[e.body], false);
    if (e.prop >= 0) this._setProp(e.prop, false);
    for (const c of this.children.get(e) || []) this._kill(c);
  }

  _updateBounds(b) {
    const corners = [];
    for (let i = 0; i < 8; i++) corners.push(this.toWorld(b, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]));
    b.wmin = [0, 1, 2].map((k) => Math.min(...corners.map((c) => c[k])));
    b.wmax = [0, 1, 2].map((k) => Math.max(...corners.map((c) => c[k])));
  }

  toWorld(b, p) {
    const r = b.rot, q = [p[0] - b.pivot[0], p[1] - b.pivot[1], p[2] - b.pivot[2]];
    return [r[0] * q[0] + r[1] * q[1] + r[2] * q[2] + b.pivot[0] + b.offset[0],
      r[3] * q[0] + r[4] * q[1] + r[5] * q[2] + b.pivot[1] + b.offset[1],
      r[6] * q[0] + r[7] * q[1] + r[8] * q[2] + b.pivot[2] + b.offset[2]];
  }
  toLocal(b, p) {
    const r = b.rot, q = [p[0] - b.pivot[0] - b.offset[0], p[1] - b.pivot[1] - b.offset[1], p[2] - b.pivot[2] - b.offset[2]];
    return [r[0] * q[0] + r[3] * q[1] + r[6] * q[2] + b.pivot[0],
      r[1] * q[0] + r[4] * q[1] + r[7] * q[2] + b.pivot[1],
      r[2] * q[0] + r[5] * q[1] + r[8] * q[2] + b.pivot[2]];
  }
  dirToLocal(b, d) {
    const r = b.rot;
    return [r[0] * d[0] + r[3] * d[1] + r[6] * d[2], r[1] * d[0] + r[4] * d[1] + r[7] * d[2], r[2] * d[0] + r[5] * d[1] + r[8] * d[2]];
  }

  /** does the box overlap body b (in its current pose)? */
  bodyHit(b, c, h, eps) {
    if (c[0] + h[0] <= b.wmin[0] || c[0] - h[0] >= b.wmax[0] || c[1] + h[1] <= b.wmin[1] || c[1] - h[1] >= b.wmax[1]
      || c[2] + h[2] <= b.wmin[2] || c[2] - h[2] >= b.wmax[2]) return false;
    let lc = c, lh = h;
    if (b.rot !== IDENT) {
      lc = this.toLocal(b, c);
      const r = b.rot;
      lh = [Math.abs(r[0]) * h[0] + Math.abs(r[3]) * h[1] + Math.abs(r[6]) * h[2],
        Math.abs(r[1]) * h[0] + Math.abs(r[4]) * h[1] + Math.abs(r[7]) * h[2],
        Math.abs(r[2]) * h[0] + Math.abs(r[5]) * h[1] + Math.abs(r[8]) * h[2]];
    } else if (b.offset[0] || b.offset[1] || b.offset[2]) {
      lc = [c[0] - b.offset[0], c[1] - b.offset[1], c[2] - b.offset[2]];
    }
    const reach = b.rot !== IDENT ? (n) => boxReach(n, h, b.rot) : null;
    for (const br of b.brushes) if (boxInBrush(br, lc, lh, eps, reach)) return true;
    return false;
  }

  /** does body b block the player? (solid, or a spawn doorway of the other team) */
  blocks(b) {
    return b.active && (b.solid || (b.teamBlock && this.playerTeam && b.teamBlock !== this.playerTeam));
  }
  /** collision against moving/toggleable solid bodies */
  boxHits(c, h, skip = -1) {
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if (i === skip || !this.blocks(b)) continue;
      if (this.bodyHit(b, c, h)) return true;
    }
    return false;
  }
  /** sweep a box (centers s -> e, half extents h) through the blocking bodies; updates tr */
  traceBodies(s, e, h, tr, skip = null) {
    const mn = [0, 1, 2].map((k) => Math.min(s[k], e[k]) - h[k]), mx = [0, 1, 2].map((k) => Math.max(s[k], e[k]) + h[k]);
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if (!this.blocks(b) || (skip && skip.has(i))) continue;
      if (mx[0] <= b.wmin[0] || mn[0] >= b.wmax[0] || mx[1] <= b.wmin[1] || mn[1] >= b.wmax[1] || mx[2] <= b.wmin[2] || mn[2] >= b.wmax[2]) continue;
      const r = b.rot;
      const ls = this.toLocal(b, s), le = this.toLocal(b, e);
      const before = tr.normal;
      for (const br of b.brushes) clipBoxToBrush(br, ls, le, h, tr, r === IDENT ? null : r);
      if (tr.normal !== before) tr.body = i;
      if (tr.normal !== before && r !== IDENT) {
        const n = tr.normal;
        tr.normal = [r[0] * n[0] + r[1] * n[1] + r[2] * n[2], r[3] * n[0] + r[4] * n[1] + r[5] * n[2], r[6] * n[0] + r[7] * n[1] + r[8] * n[2]];
      }
      if (tr.allSolid) return;
    }
  }

  // ------------------------------------------------------------ health kits and ammo boxes (tf_powerup.cpp)
  // The viewer has no health, so a kit is always taken; an ammo box if something is missing (hooks.wants); it is back 10 s later. player: null while flying
  _items(player) {
    for (const e of this.items) {
      const st = e.st;
      if (!e.alive) continue;
      if (st.back !== undefined && this.time >= st.back && (e.kv.automaterialize !== '0' || st.woken)) { // AutoMaterialize 0: an Enable has to call it back
        st.back = undefined; st.woken = false;
        if (st.enabled) { this._setProp(e.prop, true); if (this.hooks.item) this.hooks.item('back', this.props[e.prop]); }
      }
      if (!player || !st.enabled || st.back !== undefined) continue;
      const team = num(e.kv.teamnum, 0);
      if (team && team !== this.playerTeam) continue;
      const p = this.props[e.prop], m = this.map.models && this.map.models[p.modelIndex], lo = (m && m.hullMin) || [-12, -12, 0], hi = (m && m.hullMax) || [12, 12, 20], c = player.center(), h = player.half();
      // the model's box, 24 wider all round and higher (ITEM_PICKUP_BOX_BLOAT), as it stands in the map
      if ([0, 1, 2].some((k) => c[k] + h[k] < p.origin[k] + lo[k] - (k < 2 ? 24 : 0) || c[k] - h[k] > p.origin[k] + hi[k] + 24)) continue;
      if (this.hooks.wants && !this.hooks.wants(p)) continue;
      st.back = this.time + 10;
      this._setProp(e.prop, false);
      if (this.hooks.item) this.hooks.item('take', p);
      this.fire(e, 'onplayertouch', this.player);
    }
  }
  _itemEnable(e, on) {
    const st = e.st;
    st.enabled = on;
    if (on && st.back !== undefined) { if (e.kv.automaterialize === '0') { st.woken = true; st.back = this.time; } return; }
    if (st.back === undefined) this._setProp(e.prop, on);
  }

  _setBody(b, on) {
    b.active = on; b.visible = on;
    this.hooks.bodyChanged(this.bodies.indexOf(b), this);
  }
  _setProp(i, on) {
    this.props[i].visible = on;
    this.hooks.propChanged(i, this);
  }

  // ------------------------------------------------------------ use / ray picking
  /** first usable entity (button/door) hit by the ray within maxDist, ignoring world geometry in between */
  pick(origin, dir, maxDist = 160) {
    let best = null, bestT = maxDist;
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if (!b.active || b.kind !== 'mover') continue;
      const e = this.ents[b.ent];
      if (!/^(func_(button|rot_button|door|door_rotating)|prop_door_rotating)$/.test(e.cls)) continue;
      const lo = this.toLocal(b, origin), ld = this.dirToLocal(b, dir);
      for (const br of b.brushes) {
        const t = rayBrush(br, lo, ld, bestT);
        if (t !== null && t < bestT) { bestT = t; best = e; }
      }
    }
    return best;
  }
  use(origin, dir) {
    const e = this.pick(origin, dir);
    if (!e) return null;
    this.press(e, this.player);
    return e;
  }

  // ------------------------------------------------------------ simulation
  /**
   * Advance the world. player = { center, half, move(dx,dy,dz) -> bool, onBody(i) -> bool }
   */
  update(dt, player) {
    this.time += dt; this._toucher = player;
    // event queue (allow chains with zero delay to resolve within one update)
    for (let guard = 0; guard < 8 && this.queue.length; guard++) {
      const due = this.queue.filter((q) => q.at <= this.time + 1e-6);
      if (!due.length) break;
      due.sort((a, b) => a.at - b.at);
      this.queue = this.queue.filter((q) => q.at > this.time + 1e-6);
      for (const q of due) for (const t of this._targets(q.target, q.caller, q.activator)) this.input(t, q.input, q.param, q.caller, q.activator);
    }
    this.sounds.update(this.time);
    // animations that finish: OnAnimationDone, then the default animation (unless the prop holds its last frame)
    for (const e of this.ents) {
      if (e.prop < 0 || !e.alive) continue;
      const p = this.props[e.prop];
      if (!p.seq || p.seq.done) continue;
      const a = this._anim(p), s = a.seqs[p.seq.index];
      if (s.loop || this.animTime(p) < seqDuration(a, p.seq.index)) continue;
      p.seq.done = true;
      this.fire(e, 'onanimationdone', null);
      if (p.defaultSeq >= 0 && !p.hold && (p.defaultSeq !== p.seq.index || this._replays(p, a))) { p.seq = { index: p.defaultSeq, t0: this.time, rate: 1, done: !this._replays(p, a) }; this.hooks.propChanged(e.prop, this); }
    }
    // timers
    if (this.arena && this.arena.st.startAt !== undefined && this.time >= this.arena.st.startAt) {
      this.arena.st.startAt = undefined;
      this.fire(this.arena, 'onarenaroundstart', null);
      this.hooks.message(L('라운드 시작 — 문이 열립니다', 'Round start — the doors open'));
    }
    for (const e of this.ents) {
      if (e.cls === 'team_round_timer' && e.st.setupAt !== undefined && this.time >= e.st.setupAt) {
        e.st.setupAt = undefined;
        this.fire(e, 'onsetupfinished', null);
        this.hooks.message(L('셋업 종료 — 문이 열립니다', 'Setup over — the doors open'));
      }
      if (e.cls === 'logic_timer' && e.alive && e.st.enabled) {
        e.st.next -= dt;
        if (e.st.next <= 0) { this.fire(e, 'ontimer', null); e.st.next = this._timerDelay(e); }
      }
    }
    for (const w of this.watchers) this._watch(w, dt);
    // movers
    for (const e of this.ents) {
      const st = e.st;
      if (!e.alive || e.body < 0) continue;
      const b = this.bodies[e.body];
      if (st.kind === 'spin') {
        if (!st.on) continue;
        const prev = st.angle;
        st.angle = (st.angle + st.max * (st.scale ?? 1) * dt) % 360;
        this._applyMover(e);
        if (player && b.solid && this.bodyHit(b, player.center(), player.half())) { st.angle = prev; this._applyMover(e); }
        continue;
      }
      if (st.kind === 'track') {
        const saved = { rot: b.rot, offset: b.offset, pivot: b.pivot };
        const hier = this._hierarchy(e);
        // riding: standing on it (touching it just below the feet, not in it from the side as when pushing)
        const riding = player && hier.some((k) => this.blocks(this.bodies[k]) && player.onBody(k)) && !this._hierHit(hier, player.center(), player.half());
        if (!this._trackStep(e, dt) || !player || !hier.some((k) => this.blocks(this.bodies[k]))) continue;
        if (!riding && !this._hierHit(hier, player.center(), player.half())) continue;
        this._trainPush(e, b, saved, hier, player, riding);
        continue;
      }
      if (st.kind !== 'linear' && st.kind !== 'rotate') continue;
      if (st.returnAt !== null && st.returnAt !== undefined && this.time >= st.returnAt) {
        st.returnAt = null;
        this._moveTo(e, 0, st.activator);
      }
      if (st.pos === st.target) continue;
      const span = st.kind === 'rotate' ? st.dist : st.dist;
      const step = span > 0 ? ((st.rate ?? st.speed) * dt) / span : 1;
      const prevPos = st.pos, prevOff = b.offset.slice();
      // it moves with all that is attached to it
      const hier = player && (st.kind === 'rotate' || this.children.get(e)) ? this._hierarchy(e) : null, old = hier && { rot: b.rot, offset: b.offset, pivot: b.pivot };
      const riding = player && (hier ? hier.some((k) => this.blocks(this.bodies[k]) && player.onBody(k)) : this.blocks(b) && player.onBody(e.body));
      st.pos = st.pos < st.target ? Math.min(st.target, st.pos + step) : Math.max(st.target, st.pos - step);
      this._applyMover(e);
      if (hier) { if (!this._pushAside(b, old, hier, player, riding)) { st.pos = prevPos; this._applyMover(e); } }
      else if (player && this.blocks(b)) {
        const d = [b.offset[0] - prevOff[0], b.offset[1] - prevOff[1], b.offset[2] - prevOff[2]];
        const hits = this.bodyHit(b, player.center(), player.half());
        if (riding || hits) {
          // carry or push the player; if the player can't move, the mover is blocked
          if (!player.carry(d, e.body)) { st.pos = prevPos; this._applyMover(e); }
        }
      }
      if (st.pos === st.target) this._arrived(e);
    }
    this._glass(player);
    this._items(player);
    // triggers and touch-activated movers
    if (player) this._touch(player);
    else this._capturers(new Set());
  }

  _arrived(e) {
    const st = e.st, a = st.activator;
    const isButton = e.cls === 'func_button' || e.cls === 'func_rot_button';
    if (st.target === 1) {
      if (isButton) this.fire(e, 'onin', a);
      else if (e.cls === 'func_movelinear') this.fire(e, 'onfullyopen', a);
      else this.fire(e, 'onfullyopen', a);
      const wait = st.wait;
      if (e.cls !== 'func_movelinear' && wait !== undefined && wait >= 0 && !(sf(e) & 32)) st.returnAt = this.time + wait;
    } else if (st.target === 0) {
      if (isButton) this.fire(e, 'onout', a);
      else this.fire(e, 'onfullyclosed', a);
    }
  }

  // does the trigger take the player at all (enabled, clients, filter)?
  _takes(e, b) {
    if (e.cls === 'func_regenerate') return e.st.enabled && b.active;
    return e.st.enabled && b.active && (!!(sf(e) & (1 | 4096 | 64)) || sf(e) === 0)
      && !(e.kv.filtername && !this._playerPasses(e.kv.filtername)); // e.g. the cart's "filter_noplayers" hurt
  }
  // the base velocity of every trigger_push the player stands in after a movement tick, or null
  /** func_conveyor: what the belt that is this body gives those who stand on it. Its direction does not turn with a parent */
  belt(i) {
    const b = i >= 0 ? this.bodies[i] : null, e = b && this.ents[b.ent];
    if (!e || e.cls !== 'func_conveyor' || !e.alive || (sf(e) & 1)) return null;
    const d = angleDir(vec(e.kv.movedir)), s = num(e.kv.speed, 0);
    return d.map((x) => x * s);
  }
  /** CTFPlayer::PickWelcomeObserverPoint: what the player sees while choosing a team and class, or null */
  welcomeView() {
    // a map played in rounds: a camera that belongs to a point of a later round does not count
    const rounds = this.ents.filter((e) => e.cls === 'team_control_point_round'), first = Math.max(...rounds.map((r) => num(r.kv.cpr_priority, 0)));
    const now = rounds.length ? new Set(rounds.filter((r) => num(r.kv.cpr_priority, 0) === first).flatMap((r) => (r.kv.cpr_cp_names || '').toLowerCase().split(/\s+/))) : null;
    const later = (e) => { const n = (e.kv.associated_team_entity || '').toLowerCase(), p = now && n && (this.byName.get(n) || [])[0]; return !!p && p.cls === 'team_control_point' && !now.has(n); };
    let at = null;
    for (const e of this.ents) {
      if (e.cls !== 'info_observer_point') continue;
      if (e.kv.startdisabled !== '1' && e.kv.match_summary !== '1' && !later(e)) at = e;
      if (e.kv.defaultwelcome === '1') break;
    }
    if (!at) return null;
    const a = vec(at.kv.angles);
    return { pos: at.origin, pitch: a[0] || 0, yaw: a[1] || 0, fov: num(at.kv.fov, 0) };
  }
  /** InNoGrenadeZone: is a point in a func_nogrenades that holds for this team? */
  noGrenades(p, team) {
    this._noGren = this._noGren || this.ents.filter((e) => e.cls === 'func_nogrenades' && e.body >= 0);
    return this._noGren.some((e) => e.alive && e.st.enabled && (!num(e.kv.teamnum, 0) || num(e.kv.teamnum, 0) === team) && this.bodyHit(this.bodies[e.body], p, [0, 0, 0], 0));
  }
  pushes(player) {
    this._push = this._push || this.ents.filter((e) => e.cls === 'trigger_push' && e.body >= 0 && !(sf(e) & 128));
    let v = null;
    for (const e of this._push) {
      const b = this.bodies[e.body];
      if (!e.alive || b.kind !== 'trigger' || !this._takes(e, b) || !this.bodyHit(b, player.center(), player.half(), -1)) continue;
      const d = angleDir(vec(e.kv.pushdir)), s = num(e.kv.speed, 40);
      v = v || [0, 0, 0];
      for (let k = 0; k < 3; k++) v[k] += d[k] * s;
    }
    return v;
  }

  _touch(player) {
    this._newName = false;
    const c = player.center(), h = player.half();
    const now = new Set();
    for (const e of this.ents) {
      if (!e.alive || e.body < 0) continue;
      const b = this.bodies[e.body];
      const isTrigger = b.kind === 'trigger';
      const touchMover = (e.cls === 'func_door' && (sf(e) & 1024)) || (e.cls === 'func_button' && (sf(e) & 256));
      if (!isTrigger && !touchMover) continue;
      if (isTrigger && !this._takes(e, b)) continue;
      if (!this.bodyHit(b, c, isTrigger ? h : [h[0] + 2, h[1] + 2, h[2] + 2], isTrigger ? -1 : 0.03)) continue;
      now.add(e.id);
      if (touchMover) { if (!this.touching.has(e.id)) this.press(e, this.player); continue; }
      const first = !this.touching.has(e.id);
      if (first) { this.fire(e, 'onstarttouch', this.player); this.fire(e, 'onstarttouchall', this.player); }
      switch (e.cls) {
        case 'trigger_teleport': {
          // like Source, every tick of touching, not only the first: maps often give the destination by I/O when
          // the player steps in (OnStartTouch -> logic_case PickRandom -> AddOutput "target X"), a tick later
          const d = this.map.destinations[(e.kv.target || '').toLowerCase()];
          // CTriggerTeleport::Touch: the speed stays as it is. With a landmark the place relative to it is kept, and the view too
          const mark = d && e.kv.landmark ? (this.byName.get(e.kv.landmark.toLowerCase()) || [])[0] : null;
          if (d) { const f = mark ? player.feet() : null, m = mark && this.carried(mark, mark.origin); this.hooks.teleport(mark ? d.origin.map((x, k) => x + f[k] - m[k]) : d.origin, mark || sf(e) & 32 ? null : d.yaw, d.pitch || 0); this.fire(e, 'ontrigger', this.player); now.delete(e.id); }
          break;
        }
        case 'trigger_push': {
          // spawnflag 128 "once": a single velocity kick, then the trigger is gone; the others push every tick: pushes()
          if (sf(e) & 128 && first) { this.hooks.push(angleDir(vec(e.kv.pushdir)), num(e.kv.speed, 40)); e.st.enabled = false; }
          break;
        }
        case 'func_regenerate': // a resupply locker (func_regenerate.cpp): once in 3 s, for its own team
          if (now.regen || this.time < (this._regen || 0) || (num(e.kv.teamnum, 0) && num(e.kv.teamnum, 0) !== this.playerTeam)) break;
          now.regen = true; this._regen = this.time + 3; if (this.hooks.regen) this.hooks.regen();
          if (e.kv.associatedmodel) { this.queue.push({ at: this.time, target: e.kv.associatedmodel, input: 'SetAnimation', param: 'open', caller: e, activator: this.player }, { at: this.time + 2, target: e.kv.associatedmodel, input: 'SetAnimation', param: 'close', caller: e, activator: this.player }); }
          break;
        case 'trigger_hurt':
          if (num(e.kv.damage, 10) >= 100 && first) this.hooks.kill('trigger_hurt');
          break;
        case 'trigger_capture_area':
          now.cap = now.cap || new Set(); now.cap.add(e);
          break;
        case 'trigger_once':
          if (first) { this.fire(e, 'ontrigger', this.player); e.st.enabled = false; }
          break;
        case 'trigger_multiple': {
          const wait = parseFloat(e.kv.wait) || 0.2; // like the engine: "0,01" reads as 0, and 0 means 0.2
          if (first || (wait >= 0 && this.time >= (e.st.nextTrigger || 0))) {
            if (this.time >= (e.st.nextTrigger || 0)) {
              this.fire(e, 'ontrigger', this.player);
              e.st.nextTrigger = wait < 0 ? Infinity : this.time + wait;
            }
          }
          break;
        }
      }
    }
    for (const id of this.touching) if (!now.has(id)) {
      const e = this.ents[id];
      if (this.bodies[e.body] && this.bodies[e.body].kind === 'trigger') { this.fire(e, 'onendtouch', this.player); this.fire(e, 'onendtouchall', this.player); }
    }
    this._capturers(now.cap || new Set());
    this.touching = now;
  }
  /** the player counts as one capper in any cart's capture area, whatever their team: alone in the viewer, a RED
   *  player could otherwise never see the cart move. Other capture areas (control points) keep the team rule. */
  /** does the player pass the named filter entity? (class "player", no name, their team; unknown filters pass) */
  _playerPasses(name, depth = 0, damage = false) {
    const f = (this.byName.get(String(name).toLowerCase()) || [])[0];
    if (!f || depth > 8) return true;
    const neg = f.kv.negated === '1' || /out|disallow/i.test(f.kv.negated || '');
    let match;
    switch (f.cls) {
      case 'filter_activator_class': match = (f.kv.filterclass || '').toLowerCase() === 'player'; break;
      case 'filter_activator_name': { const n = (f.kv.filtername || '').toLowerCase(), p = this.player.name; match = n === '!player' || !!p && (n.endsWith('*') ? p.startsWith(n.slice(0, -1)) : p === n); break; }
      case 'filter_activator_tfteam': case 'filter_activator_team': match = !!this.playerTeam && num(f.kv.teamnum ?? f.kv.filterteam, -1) === this.playerTeam; break;
      case 'filter_multi': {
        const subs = [];
        for (let i = 1; i <= 10; i++) { const n = f.kv['filter' + String(i).padStart(2, '0')]; if (n) subs.push(this._playerPasses(n, depth + 1, damage)); }
        match = f.kv.filtertype === '1' ? subs.some(Boolean) : subs.every(Boolean);
        break;
      }
      case 'filter_damage_type': if (damage) { match = false; break; } // one exact type: a melee hit carries several
        return true;
      default: return true;
    }
    return neg ? !match : match;
  }
  _inSetup() { return this.ents.some((r) => r.cls === 'team_round_timer' && r.st.setupAt !== undefined); }
  _capturers(inside) {
    const setup = this._inSetup(); // nobody captures (or pushes) during setup
    for (const e of this.ents) {
      if (e.cls !== 'trigger_capture_area') continue;
      const t = this.playerTeam, cart = e.parent && e.parent.cls === 'func_tracktrain';
      const may = cart || !t || e.kv['team_cancap_' + t] !== '0';
      const n = inside.has(e) && e.st.enabled && may && !setup ? 1 : 0;
      if (n === e.st.count) continue;
      e.st.count = n; this.fire(e, 'onnumcapperschanged', null, n);
      // the watcher counts the pushers in its cart's own area itself (maps need not wire SetNumTrainCappers)
      for (const w of this.watchers || []) if (e.parent === w.st.train) w.st.cappers = n;
    }
  }
}

/** ray vs convex brush: returns entry distance or null */
function rayBrush(br, o, d, maxT) {
  let t0 = 0, t1 = maxT;
  for (const p of br.planes) {
    const dn = p.n[0] * d[0] + p.n[1] * d[1] + p.n[2] * d[2];
    const dist = p.n[0] * o[0] + p.n[1] * o[1] + p.n[2] * o[2] - p.d;
    if (Math.abs(dn) < 1e-9) { if (dist > 0) return null; continue; }
    const t = -dist / dn;
    if (dn < 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
    if (t0 > t1) return null;
  }
  return t0;
}
