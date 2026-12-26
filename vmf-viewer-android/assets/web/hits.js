// The sounds of loose props knocking against things. When, how loud and which one is the public SDK's: baseentity.cpp VPhysicsCollision,
// physics.cpp PhysCollisionSound, vphysics_sound.h. What a material sounds like is the game's own scripts (surfaceproperties*.txt,
// game_sounds_physics.txt), read by tools/css/hitpack.mjs into the bundle's hits.json. Pure JavaScript; app.js plays them.
export const HIT_FILE = 'hits.bin.gz'; // in the bucket's css/
const LEAST = 70, FULL = 320, AGAIN = 0.05; // inches a second to be heard at all, and at full volume; seconds between two knocks of a pair

export class Hits {
  /** go: CS:GO, whose own sums say how loud and how far (tools/css/hitpack.mjs) */
  /** table: { surf: { name: [hard, soft, hardness, softBelow, hardFrom, silent] }, snd: { name: { w: waves, v, pi, l } } } */
  constructor(table) { this.t = table; this.last = new Map(); }
  _surf(name) { return this.t.surf[(name || '').toLowerCase()] || this.t.surf.default; }
  /**
   * the knocks of one step: [{ pair, a, b, speed, at }] (materials of the two sides, inches a second along the surface's normal)
   * -> what is heard: [{ wave, volume, pitch, level, at }]. Both sides sound, each by its own material; of one material only one at a time.
   */
  step(knocks, now, rnd = Math.random) {
    const list = [];
    for (const { pair, a, b, speed, at } of knocks) {
      const since = now - (this.last.get(pair) ?? -9); this.last.set(pair, now);
      if (since < AGAIN || speed < LEAST) continue;
      const volume = Math.min(1, (speed / FULL) ** 2);
      for (const [own, hit] of [[a, b], [b, a]]) {
        const s = this._surf(own), h = this._surf(hit); if (s[5] || h[5]) continue; // nothing for invisible and sky materials
        const same = list.find((x) => x.s === s || list.length > 4);
        if (!same) list.push({ s, h, volume, speed, at });
        else { if (volume > same.volume) { same.at = at; same.h = h; } same.volume += volume; same.speed = Math.max(same.speed, speed); }
      }
    }
    return list.flatMap(({ s, h, volume, speed, at }) => {
      const [hard, soft, , softBelow, hardFrom] = s; if (!hard) return [];
      const d = this.t.snd[(soft && (h[2] < softBelow || (hardFrom > 0 && hardFrom > speed)) ? soft : hard).toLowerCase()]; if (!d) return [];
      const of = ([x, y]) => x + rnd() * (y - x);
      return [{ wave: d.w[Math.floor(rnd() * d.w.length) % d.w.length], volume: of(d.v) * Math.min(1, volume), pitch: of(d.pi), level: d.l[0], at, ...(this.t.go ? { go: this.t.go } : {}) }];
    });
  }
}
