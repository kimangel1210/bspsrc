// More maps for csgo/ without packing anew what is there: the files the live list lacks go into packs of their own, and the list grows.
// usage: node addmaps.mjs <live index3.json.gz> <out of goexport.mjs with all maps> <folder with the .bsp.zst> <out> <stamp>
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { promisify } from 'util';
const deflate = promisify(zlib.deflate), [live, exp, zst, out, stamp] = process.argv.slice(2), MAX = 100 * 1048576, read = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f)));
const old = read(live), all = read(path.join(exp, 'index.json.gz')), at = new Map(old.files.map((f, i) => [f[0], i])), files = old.files.map((f) => f.slice()), packs = old.packs.slice();
let fd = -1, pos = 0, bytes = 0, added = 0, other = []; fs.mkdirSync(path.join(out, 'packs', stamp), { recursive: true });
const next = () => { if (fd >= 0) fs.closeSync(fd); const n = `packs/${stamp}/p${String(packs.length - old.packs.length).padStart(3, '0')}.bin`; packs.push(n); fd = fs.openSync(path.join(out, n), 'w'); pos = 0; };
const list = all.files.map((f, i) => i).filter((i) => { const k = at.get(all.files[i][0]); if (k === undefined) return true; if (old.files[k][1] !== all.files[i][1]) other.push(all.files[i][0]); return false; }).sort((a, b) => all.files[a][4] - all.files[b][4] || all.files[a][5] - all.files[b][5]);
if (other.length) throw new Error('not the same as in the bucket: ' + other.slice(0, 5).join(', '));
for (let i = 0; i < list.length; i += 64) {
  const part = list.slice(i, i + 64), done = await Promise.all(part.map(async (j) => { const b = fs.readFileSync(path.join(exp, 'work/c', all.files[j][0])); if (b.length !== all.files[j][1]) throw new Error('size: ' + all.files[j][0]); const z = await deflate(b, { level: 9 }); if (z.length > b.length * 0.95) return b; if (!zlib.inflateSync(z).equals(b)) throw new Error('does not come back: ' + all.files[j][0]); return z; }));
  part.forEach((j, n) => { const [p, s, w, h] = all.files[j], z = done[n]; if (fd < 0 || pos + z.length > MAX) next(); fs.writeSync(fd, z); at.set(p, files.length); files.push(z.length < s ? [p, s, w, h, packs.length - 1, pos, z.length] : [p, s, w, h, packs.length - 1, pos]); pos += z.length; bytes += z.length; added++; });
}
const maps = {}; for (const [n, m] of Object.entries(all.maps)) { const f = path.join(zst, n + '.bsp.zst'); if (!fs.existsSync(f)) { console.log('left out, no map file:', n); continue; } maps[n] = old.maps[n] || { b: m.b, z: m.z, f: m.f.map((i) => at.get(all.files[i][0])) }; maps[n].q = fs.statSync(f).size; }
const ix = { ...old, made: new Date().toISOString(), packs, files, maps }; fs.writeFileSync(path.join(out, 'index3.json.gz'), zlib.gzipSync(JSON.stringify(ix), { level: 9 }));
console.log('files', old.files.length, '+', added, '; new packs', packs.length - old.packs.length, (bytes / 1e6).toFixed(0) + ' MB; maps', Object.keys(old.maps).length, '->', Object.keys(maps).length);
