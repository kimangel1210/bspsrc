// What a map uses that changes how it plays and the viewer cannot do yet, read from the map's own entity list.
// Shown for 10 s on entering (app.js). When a feature gets built, take its line out here and every map stops warning.
import { L } from './i18n.js';

const low = (s) => String(s || '').toLowerCase();
const EFFECT = /^(info_particle_system|env_|prop_|logic_|math_|light|ambient_|point_|filter_|info_|mapobj_)/; // looks and logic only

/** names (in the page's language) of the unsupported features the map uses */
export function missingFeatures(map) {
  const ents = map.entities || [], out = [];
  const has = (re) => ents.some((e) => re.test(e.cls));
  const targets = (input) => new Set(ents.flatMap((e) => (e.outputs || []).filter((o) => o.input === input).map((o) => o.target)));
  const weapons = ents.filter((e) => /^weapon_/.test(e.cls));
  if (weapons.some((w) => (w.outputs || []).some((o) => o.event === 'onplayerpickup'))) out.push(L('집으면 효과가 생기는 총', 'guns that change you when picked up'));
  else if (weapons.length) out.push(L('맵에 놓인 무기 줍기', 'picking up weapons'));
  const speed = targets('modifyspeed');
  if (has(/^player_speedmod$/) && speed.size) out.push(L('이동 속도 바꾸기', 'speed changes'));
  if (map.csTeams && map.ladders) out.push(L('사다리', 'ladders'));
  // things made while playing: only what can be stood on, touched or run into
  const forced = targets('forcespawn');
  const made = ents.some((t) => t.cls === 'point_template' && forced.has(low(t.kv.targetname)) && Object.keys(t.kv).some((k) => {
    if (!/^template\d+$/.test(k)) return false;
    const n = low(t.kv[k]);
    return n && ents.some((e) => low(e.kv.targetname) === n && !EFFECT.test(e.cls) && !/^weapon_/.test(e.cls)
      && !(/^trigger_|^func_rotating$/.test(e.cls) && weapons.some((w) => low(w.kv.targetname) === low(e.kv.parentname))) // hangs on a gun
      && !(e.cls === 'func_tracktrain' && Number(e.kv.spawnflags) & 8)); // not solid
  }));
  if (made) out.push(L('도중에 새로 생기는 물체', 'things that appear while playing'));
  if (has(/^trigger_gravity$/)) out.push(L('중력 구역', 'gravity zones'));
  if (has(/^trigger_(catapult|apply_impulse)$/)) out.push(L('날려 보내는 구역', 'launch zones'));
  if (has(/^trigger_(add_tf_player_condition|add_or_remove_tf_player_attributes|stun)$/)) out.push(L('상태 효과를 주는 구역', 'zones that give you an effect'));
  if (has(/^func_conveyor$/)) out.push(L('컨베이어 벨트', 'conveyor belts'));
  if (has(/^(func_train|func_plat|func_platrot|func_tanktrain|func_trackchange|func_trackautochange)$/)) out.push(L('일부 움직이는 발판', 'some moving platforms'));
  if (has(/^momentary_rot_button$/)) out.push(L('돌리는 손잡이', 'turning wheels and levers'));
  if (has(/^func_pushable$/)) out.push(L('미는 상자', 'boxes you push'));
  if (has(/^prop_vehicle_(?!prisoner)/)) out.push(L('탈것', 'vehicles'));
  if (has(/^logic_script$/) || ents.some((e) => e.kv.vscripts)) out.push(L('맵 스크립트(VScript)', 'map scripts (VScript)'));
  return out;
}
