// The bucket's game files again, each one deflated: new packs and index3.json.gz (v3) beside the old index.json.gz (v2), which older
// apps go on reading. Every file is unpacked again and compared before anything is written down as done. Nothing is uploaded here.
// Run it again, with a new stamp, whenever a tool has written a new index.json.gz (glowpack, texpack, itempack, export).
// usage: node repack.mjs <bucket url ending in / (with css/ or css/more/)> <out folder> <stamp>   then: node r2upload.mjs <out folder> <account> <bucket> [--prefix css/]
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { promisify } from 'util'; import { execFileSync } from 'child_process';
const deflate = promisify(zlib.deflate), inflate = promisify(zlib.inflate), [base, out, stamp] = process.argv.slice(2), MAX = 100 * 1048576;
const get = (u, f) => { execFileSync('curl', ['-sSf', '--retry', '4', '-o', f, u]); return fs.readFileSync(f); };
fs.mkdirSync(path.join(out, 'packs', stamp), { recursive: true }); const tmp = path.join(out, '..', 'repack-' + process.pid), t0 = Date.now();
const ix = JSON.parse(zlib.gunzipSync(get(base + 'index.json.gz', tmp))), files = ix.files.map((f) => f.slice()), packs = []; let fd = -1, at = 0, before = 0, after = 0, raw = 0;
const open = () => { if (fd >= 0) fs.closeSync(fd); const n = `packs/${stamp}/p${String(packs.length).padStart(3, '0')}.bin`; packs.push(n); fd = fs.openSync(path.join(out, n), 'w'); at = 0; };
for (let k = 0; k < ix.packs.length; k++) { // the old order is kept: files read together lie together
  const u = get(base + ix.packs[k], tmp), list = ix.files.map((f, i) => i).filter((i) => ix.files[i][4] === k).sort((a, b) => ix.files[a][5] - ix.files[b][5]);
  for (let i = 0; i < list.length; i += 64) {
    const part = list.slice(i, i + 64), done = await Promise.all(part.map(async (j) => {
      const [p, s, , , , o] = ix.files[j], b = u.subarray(o, o + s); if (b.length !== s) throw new Error('short: ' + p);
      const z = await deflate(b, { level: 9 }); if (z.length > s * 0.95) return b; // not worth unpacking
      if (!(await inflate(z)).equals(b)) throw new Error('does not come back the same: ' + p);
      return z;
    }));
    for (const [n, j] of part.entries()) {
      const z = done[n], f = files[j]; if (fd < 0 || at + z.length > MAX) open();
      fs.writeSync(fd, z); f[4] = packs.length - 1; f[5] = at; if (z.length < f[1]) f[6] = z.length; else raw++; // [6]: its deflated size; without it, as it is
      at += z.length; before += f[1]; after += z.length;
    }
  }
  console.log(`${ix.packs[k]} ${list.length} files, ${(before / 1e6).toFixed(0)} -> ${(after / 1e6).toFixed(0)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
fs.closeSync(fd); fs.rmSync(tmp); fs.writeFileSync(path.join(out, 'index3.json.gz'), zlib.gzipSync(JSON.stringify({ ...ix, v: 3, packs, files }), { level: 9 }));
console.log(`${files.length} files, left as they are ${raw}, ${(before / 1e6).toFixed(0)} -> ${(after / 1e6).toFixed(0)} MB (${(after / before * 100).toFixed(0)}%), packs ${packs.length}`);
