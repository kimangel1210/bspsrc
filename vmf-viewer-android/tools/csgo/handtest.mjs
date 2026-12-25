// CS:GO's knife without a page: every side's bundles build, and the swings play the right motion at the right time.
// usage: node handtest.mjs <the csgo folder handpack.mjs wrote>
import fs from 'fs'; import { gunzipSync } from 'zlib';
const at = (n) => import(new URL('../../assets/web/' + n, import.meta.url)); const G = await at('goweapons.js'), { readBundle } = await at('viewmodel.js'); const dir = process.argv[2];
let bad = 0; const ok = (n, c, m = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, m); };
const load = (who) => { let set; for (const p of G.PARTS) set = G.build(who, p, readBundle(new Uint8Array(gunzipSync(fs.readFileSync(dir + '/' + G.bundleFile(who, p))))), set); return set; };
const CT = ['gign', 'sas', 'fbi', 'swat', 'gsg9', 'st6', 'idf']; let swingSet;
for (const w of Object.keys(G.WEAR)) {
  const set = load((CT.includes(w) ? 'ct:' : 't:') + w), models = [set.slots[0].model, ...set.wear]; if (w === 'gign') swingSet = set;
  const plain = models.flatMap((m) => m.meshes.map((x) => m.materials[(m.skins[0] || [])[x.texture] ?? x.texture])).filter((m) => !m || !(m.tex >= 0));
  const lost = models.flatMap((m) => m.bones.filter((b, i) => !set.boneAt.has(b.name) && m.meshes.some((x) => x.bones && x.bones.some((k, j) => k === i && x.weights[j] > 0.01))).map((b) => b.name));
  const h = new G.Hands(set), fin = h.pose().parts.every(([, p]) => p.every(Number.isFinite));
  ok(w, !plain.length && !lost.length && fin, `untextured ${plain.length}, bones that follow nothing: ${[...new Set(lost)].join(' ') || 'none'}`);
}
const run = (btn, met, sec) => { const h = new G.Hands(swingSet), out = []; let t = h.next + 0.001, last = -1; const t0 = t; h.events = [];
  for (; t < t0 + sec; t += 1 / 64) { h.update(t, btn === 1, btn === 2, () => met); if (h.events.length) { out.push([+(t - t0).toFixed(2), h.set.anims.seqs[h.seq].name, h.events.splice(0).join()]); } } return out; };
const wall = { hit: true };
for (const [n, b, m, gap, re] of [['slash in the air', 1, null, 0.4, /^light_miss/], ['slash at a wall', 1, wall, 0.5, /^light_hit/], ['stab in the air', 2, null, 1, /^heavy_miss/], ['stab at a wall', 2, wall, 1.1, /^heavy_hit/]]) {
  const r = run(b, m, 3), gaps = r.slice(1).map((x, i) => x[0] - r[i][0]);
  ok(n, r.length > 1 && r.every((x) => re.test(x[1]) && x[2] === (m ? 'wall' : 'slash')) && gaps.every((g) => Math.abs(g - gap) < 0.035), JSON.stringify(r.slice(0, 3)));
}
for (const [b, m, lo, hi] of [[1, null, 25, 26], [2, null, 10, 11], [1, wall, 20, 21], [2, wall, 10, 10]]) { const n = run(b, m, 10.05).length; ok(`button ${b} held 10 s ${m ? 'at a wall' : 'in the air'} (counted in the game: ${m ? (b === 1 ? '20-21' : '10') : b === 1 ? '25' : 'about 11'})`, n >= lo && n <= hi, n); }
process.exit(bad ? 1 : 0);
