// CS:GO bakes the sun on static props apart from the other light: the fourth byte of a .vhv colour says how much of it a vertex gets, and the
// colours are without it. slimmap.mjs leaves that byte out, so it goes into a small file of its own beside the map.
// They go into the list as game files, sun/<map>.bin, each only for its own map, in one new pack.
// usage: node sunpack.mjs <live index3.json.gz> <out> <stamp> <original map.bsp ...>     then ../r2upload.mjs <out> ... --prefix csgo/ (the list last)
// sun/<map>.bin: 'SUN1', u32 count, count times (u32 static prop, u32 vertices), then a byte a vertex (level 0, mesh after mesh), prop after prop
import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const [live, out, stamp, ...maps] = process.argv.slice(2), ix = JSON.parse(zlib.gunzipSync(fs.readFileSync(live))), pack = `packs/${stamp}/p000.bin`, body = []; let pos = 0;
if (ix.files.some((f) => f[0].startsWith('sun/'))) throw new Error('the list has them already'); fs.mkdirSync(path.join(out, 'packs', stamp), { recursive: true }); ix.packs.push(pack);
for (const f of maps) {
  const b = fs.readFileSync(f), o = b.readInt32LE(648), z = b.subarray(o, o + b.readInt32LE(652)), name = path.basename(f, '.bsp'); let e = z.length - 22; while (z.readUInt32LE(e) !== 0x06054b50) e--;
  const got = []; let p = z.readUInt32LE(e + 16), odd = 0;
  for (let k = z.readUInt16LE(e + 10); k > 0; k--) {
    const m = z.readUInt16LE(p + 10), cs = z.readUInt32LE(p + 20), nl = z.readUInt16LE(p + 28), lo = z.readUInt32LE(p + 42), n = /^sp_(hdr_)?(\d+)\.vhv$/i.exec(z.toString('latin1', p + 46, p + 46 + nl)); p += 46 + nl + z.readUInt16LE(p + 30) + z.readUInt16LE(p + 32);
    if (!n) continue; if (m) { odd++; continue; }
    const s = lo + 30 + z.readUInt16LE(lo + 26) + z.readUInt16LE(lo + 28), d = z.subarray(s, s + cs); if (d.readInt32LE(0) !== 2 || d.readUInt32LE(12) !== 12) { odd++; continue; }
    const parts = []; for (let i = 0; i < d.readInt32LE(20); i++) { const h = 40 + i * 28; if (d.readUInt32LE(h)) continue; const v = d.readUInt32LE(h + 4), at = d.readUInt32LE(h + 8), a = Buffer.alloc(v); for (let j = 0; j < v; j++) a[j] = d[at + j * 12 + 3]; parts.push(a); }
    const a = Buffer.concat(parts); if (a.some((x) => x)) got.push([Number(n[2]), a, !n[1]]);
  }
  got.sort((x, y) => x[0] - y[0] || y[2] - x[2]); const one = got.filter((g, i) => !i || got[i - 1][0] !== g[0]); // sp_N.vhv before sp_hdr_N.vhv, as bsp.js takes them
  if (!one.length) { console.log(name, 'no sun', odd || ''); continue; }
  const head = Buffer.alloc(8 + one.length * 8); head.write('SUN1', 0, 'latin1'); head.writeUInt32LE(one.length, 4); one.forEach(([i, a], k) => { head.writeUInt32LE(i, 8 + k * 8); head.writeUInt32LE(a.length, 12 + k * 8); });
  const raw = Buffer.concat([head, ...one.map((g) => g[1])]), r = zlib.deflateSync(raw, { level: 9 }); if (!ix.maps[name]) throw new Error('not in the list: ' + name);
  ix.maps[name].f.push(ix.files.length); ix.files.push([`sun/${name}.bin`, raw.length, 0, 0, ix.packs.length - 1, pos, r.length]); body.push(r); pos += r.length;
  console.log(name, one.length, 'props', (raw.length / 1e6).toFixed(1), '->', (r.length / 1e6).toFixed(2), 'MB', odd ? 'odd ' + odd : '');
}
fs.writeFileSync(path.join(out, pack), Buffer.concat(body)); fs.writeFileSync(path.join(out, 'index3.json.gz'), zlib.gzipSync(JSON.stringify({ ...ix, made: new Date().toISOString() }), { level: 9 })); console.log(body.length, 'maps', (pos / 1e6).toFixed(1), 'MB');
