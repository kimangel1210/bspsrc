// The solid pieces of a map and what one meets among them, by an older copy of the page and by this one: every number and the order must be the same.
// usage: node terraintest.mjs <older assets/web (before terrain.js)> <map .bsp/.gz/.zst> [folder with the game files] [traces: 20000]
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { pathToFileURL } from 'url';
const [old, f, dir, count = '20000'] = process.argv.slice(2), A = pathToFileURL(path.resolve(old) + '/').href, B = new URL('../assets/web/', import.meta.url).href;
const raw = fs.readFileSync(f), u = f.endsWith('.zst') ? zlib.zstdDecompressSync(raw, { params: { [zlib.constants.ZSTD_d_windowLogMax]: 27 } }) : f.endsWith('.gz') ? zlib.gunzipSync(raw) : raw;
const fsx = dir ? { get(p) { const q = path.join(dir, p); return fs.existsSync(q) ? { size: fs.statSync(q).size, read: async () => new Uint8Array(fs.readFileSync(q)) } : undefined; } } : null;
const open = async (w) => { const { loadBsp } = await import(w + 'bsp.js'), { CollisionWorld } = await import(w + 'vmf.js'), { clipBoxToBrush } = await import(w + 'movement.js'), t = performance.now(), m = await loadBsp(u.buffer.slice(u.byteOffset, u.byteOffset + u.length), () => {}, { maxTex: 512, maxExtTex: 512, packed: true, fs: fsx, name: 'x' }), t1 = performance.now(); return { m, world: m.terrain ? new CollisionWorld(m.brushes, m.terrain) : new CollisionWorld(m.brushes), clipBoxToBrush, ms: [t1 - t, performance.now() - t1] }; };
const a = await open(A), b = await open(B), { allBrushes } = await import(B + 'terrain.js'); let bad = 0; const say = (n, ok, x = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', n, x); };
const key = (x) => JSON.stringify([x.k, x.surf ?? null, x.surfs, x.clear, x.sky, x.ladder, x.prop, x.min, x.max, x.planes.map((p) => [p.n, p.d])]);
let i = 0, off = 0; for (const x of allBrushes(b.m)) { const y = a.m.brushes[i++]; if (!y || key(x) !== key(y)) off++; }
say('the same pieces in the same order', !off && i === a.m.brushes.length, `${i} of ${a.m.brushes.length}, ${off} differ; ground ${b.m.terrain ? b.m.terrain.surf.length : 0}`);
say('loose things lie where they lay', JSON.stringify(a.m.props.map((p) => p.origin)) === JSON.stringify(b.m.props.map((p) => p.origin)));
// boxes swept through the map, near the ground and the spawns
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, { min, max } = a.m.bounds, disp = a.m.brushes.filter((x) => x.k === 'disp'), H = [[16, 16, 36], [24, 24, 41], [0, 0, 0], [2, 2, 2]];
// a ray (no size) is met by a few planes more when a box has met the piece before (movement.js brushPlanes): that history is wiped, so that both start alike
const trace = (w, s, e, h, wipe = true) => { const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false }, met = []; w.world.query([0, 1, 2].map((k) => Math.min(s[k], e[k]) - h[k] - 1), [0, 1, 2].map((k) => Math.max(s[k], e[k]) + h[k] + 1), (x) => { met.push(x.min[0], x.max[1], x.planes.length); if (wipe) delete x._tp, delete x._rp; if (!tr.allSolid) w.clipBoxToBrush(x, s, e, h, tr); }); if (tr.brush) tr.brush = key(tr.brush); return [tr, met, w.world.boxHits(s, h)]; }; // the piece itself, without what movement.js notes on it
let wrong = 0, hits = 0, inside = 0; const N = Number(count), T = [0, 0];
for (let n = 0; n < N; n++) {
  const at = disp.length && n % 4 ? disp[Math.floor(rnd() * disp.length)] : null, s = [0, 1, 2].map((k) => (at ? (at.min[k] + at.max[k]) / 2 + (rnd() - 0.5) * 200 + (k === 2 ? 60 : 0) : min[k] + rnd() * (max[k] - min[k]))), e = s.map((x, k) => x + (rnd() - 0.5) * (k === 2 ? 400 : 120)), h = H[n % 4];
  let t = performance.now(); const x = trace(a, s, e, h); T[0] += performance.now() - t; t = performance.now(); const y = trace(b, s, e, h); T[1] += performance.now() - t; if (JSON.stringify(x) !== JSON.stringify(y)) wrong++; if (x[0].fraction < 1) hits++; if (x[2]) inside++;
}
{ // the older page against itself, with and without that history
  let k = 0; seed = 7; for (let n = 0; n < 6000; n++) { const at = disp.length ? disp[Math.floor(rnd() * disp.length)] : a.m.brushes[Math.floor(rnd() * a.m.brushes.length)], s = [0, 1, 2].map((q) => (at.min[q] + at.max[q]) / 2 + (rnd() - 0.5) * 200 + (q === 2 ? 60 : 0)), e = s.map((x, q) => x + (rnd() - 0.5) * (q === 2 ? 400 : 120));
    trace(a, s, e, H[0]); const kept = JSON.stringify(trace(a, s, e, H[2], false)[0]), fresh = JSON.stringify(trace(a, s, e, H[2])[0]); if (kept !== fresh) k++; } console.log('     the older page by itself: rays that differ by what a box met before:', k, 'of 6000'); }
say('the same thing met by every sweep', !wrong, `${N} sweeps, ${hits} hit, ${inside} start in something, ${wrong} differ; ${(T[0] / N).toFixed(3)} -> ${(T[1] / N).toFixed(3)} ms each`);
console.log(path.basename(f), 'read in', a.ms.map((x) => (x / 1000).toFixed(1)).join(' + '), 's ->', b.ms.map((x) => (x / 1000).toFixed(1)).join(' + '), 's'); process.exit(bad ? 1 : 0);
