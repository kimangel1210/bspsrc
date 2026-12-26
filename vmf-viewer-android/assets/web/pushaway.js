// Barrels, chairs and the like (prop_physics_multiplayer) are no walls in the game: a player who gets into one is pushed out of it by an
// amount added to the walking keys (public SDK obstacle_pushaway.cpp, AvoidPushawayProps). They are not pushed themselves here.
const FORCE = 200000, MOST = 10000, NEAR = 5, MIN_SIZE = 15; // sv_pushaway_player_force, _max_player_force, MaxPushawayDistance, _clientside_size
const SOLID = 1, LOOSE = 2, CLIENT = 3; // physicsmode
// scripts/propdata.txt: the physicsmode of a model's "base", where it has one
const BASES = { [SOLID]: 'cardboard.large cardboard.break cloth.large wooden.large wooden.huge wooden.sticks wooden.barrel wooden.small2 wooden.barrel2 stone.large stone.huge stone.gigantic glass.window glass.cswindow glass.picture glass.cswindow2 metal.medium metal.large metal.break metal.break2 plastic.large plastic.break plastic.small2 item.large pottery.large pottery.huge pottery.break2',
  [CLIENT]: 'cardboard.breakclient cloth.object wooden.tiny stone.small glass.small metal.mediumclient plasticsmall.break pottery.break pottery.plant pottery.plantbreak wooden.mediumnobreak plasticsmall.nobreak glass.windowstrong plastic.smallclient' };
const MODE = new Map(Object.entries(BASES).flatMap(([m, l]) => l.split(' ').map((n) => [n, Number(m)])));
/** the model's own "prop_data" and mass, the entity, and the size of its collision -> its mass and how it and players push each other:
  1 both ways, 2 only the player does, 0 not at all (debris, what only the client simulates, the plain prop_physics) */
export function propMode(data, mass, kv, size) {
  const m = mass * (Number(kv.massscale) > 0 ? Number(kv.massscale) : 1), mode = Number(kv.spawnflags) & 0x2000 && kv.classname === 'prop_physics_multiplayer' ? LOOSE : Number(data && data.physicsmode) || MODE.get(((data && data.base) || '').toLowerCase()) || Number(kv.physicsmode)
    || (size[0] * size[1] * size[2] < MIN_SIZE ** 3 ? CLIENT : m < 8 ? LOOSE : SOLID);
  // what a swing meets: all but the ones only the client simulates (props.cpp CPhysicsPropMultiplayer; 0x2000: made to be the server's). debris
  // (its flag, 4) lets players and other debris through (gamerules.cpp ShouldCollide)
  const loose = kv.classname === 'prop_physics_multiplayer', debris = !!(Number(kv.spawnflags) & 4);
  return { hit: !(loose && mode === CLIENT), debris, mass: m, push: Number(kv.spawnflags) & 4 || kv.classname !== 'prop_physics_multiplayer' ? 0 : mode === SOLID ? 1 : mode === LOOSE ? 2 : 0 };
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), len = (v) => Math.hypot(v[0], v[1], v[2]);
/** list: [{ R, o, min, max (in its own space), wmin, wmax, mass }]; c, h: the player's box. -> what is added to the wished move, or null */
export function pushAway(list, c, h) {
  let out = null;
  for (const p of list) {
    if ([0, 1, 2].some((k) => c[k] + h[k] <= p.wmin[k] || c[k] - h[k] >= p.wmax[k])) continue;
    const R = p.R, q = [0, 1, 2].map((k) => c[k] - p.o[k]), l = [0, 1, 2].map((k) => clamp(R[k] * q[0] + R[3 + k] * q[1] + R[6 + k] * q[2], p.min[k], p.max[k]));
    const at = [0, 1, 2].map((k) => R[k * 3] * l[0] + R[k * 3 + 1] * l[1] + R[k * 3 + 2] * l[2] + p.o[k]), me = [0, 1, 2].map((k) => clamp(at[k], c[k] - h[k], c[k] + h[k]));
    let v = me.map((x, k) => x - at[k]), d = len(v);
    if (d > NEAR) continue;
    if (!d) { v = c.map((x, k) => x - at[k]); d = len(v); }
    if (!d) { v = c.map((x, k) => x - (p.wmin[k] + p.wmax[k]) / 2); d = len(v); }
    if (!d) continue;
    const f = Math.min(MOST, FORCE / Math.max(1, d) * clamp(p.mass, 10, 30) / 30) / d;
    out = out || [0, 0, 0]; for (let k = 0; k < 3; k++) out[k] += v[k] * f;
  }
  return out;
}
