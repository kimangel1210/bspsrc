// One more game file for one map of the list, at the end of the list's last pack (which must not be in the bucket yet).
// usage: node addfile.mjs <folder with index3.json.gz and packs/> <map> <path in the game> <file>
import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const [dir, map, name, file] = process.argv.slice(2), at = path.join(dir, 'index3.json.gz'), ix = JSON.parse(zlib.gunzipSync(fs.readFileSync(at))), raw = fs.readFileSync(file), shrunk = /\.vtf$/.test(name) ? Buffer.from((await import(new URL('../../assets/web/bsp.js', import.meta.url))).shrinkVtf(new Uint8Array(raw), 512)) : raw, b = shrunk, was = b.length < raw.length ? [raw.readUInt16LE(16), raw.readUInt16LE(18)] : [0, 0], z = zlib.deflateSync(b, { level: 9 }), k = ix.packs.length - 1, p = path.join(dir, ix.packs[k]);
if (!ix.maps[map]) throw new Error('no such map'); const old = ix.files.findIndex((f) => f[0] === name);
if (old >= 0) { if (!ix.maps[map].f.includes(old)) ix.maps[map].f.push(old); fs.writeFileSync(at, zlib.gzipSync(JSON.stringify(ix), { level: 9 })); console.log(name, '->', map, 'there already'); process.exit(0); }
ix.maps[map].f.push(ix.files.length); ix.files.push([name, b.length, ...was, k, fs.statSync(p).size, z.length]); fs.appendFileSync(p, z); fs.writeFileSync(at, zlib.gzipSync(JSON.stringify(ix), { level: 9 })); console.log(name, '->', map, z.length);
