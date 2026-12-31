// Game files that no official map reads but a community map does, into a pack of their own at the end of the live list (csgo/).
// usage: node addloose.mjs <live index3.json.gz> <folder of files as in the game> <out> <stamp>   then node ../r2upload.mjs <out> <account> <bucket> --prefix csgo/
import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const [live, dir, out, stamp] = process.argv.slice(2), ix = JSON.parse(zlib.gunzipSync(fs.readFileSync(live))), { shrinkVtf } = await import(new URL('../../assets/web/bsp.js', import.meta.url)), have = new Set(ix.files.map((f) => f[0]));
const all = fs.readdirSync(dir, { recursive: true }).map((p) => p.replace(/\\/g, '/')).filter((p) => /^(materials|models|sound)\//.test(p) && fs.statSync(path.join(dir, p)).isFile()).sort(), name = `packs/${stamp}/p000.bin`, parts = []; let at = 0, no = 0;
if (ix.packs.includes(name)) throw new Error('that stamp is taken');
for (const p of all) {
  if (have.has(p)) { no++; continue; } const raw = fs.readFileSync(path.join(dir, p)), small = /\.vtf$/.test(p) && shrinkVtf(new Uint8Array(raw), ix.maxTex || 512), b = small ? Buffer.from(small) : raw, was = b.length < raw.length ? [raw.readUInt16LE(16), raw.readUInt16LE(18)] : [0, 0], z = zlib.deflateSync(b, { level: 9 }), f = z.length < b.length * 0.95;
  ix.files.push([p, b.length, ...was, ix.packs.length, at, ...(f ? [z.length] : [])]); parts.push(f ? z : b); at += (f ? z : b).length;
}
ix.packs.push(name); ix.made = new Date().toISOString(); fs.mkdirSync(path.join(out, 'packs', stamp), { recursive: true }); fs.writeFileSync(path.join(out, name), Buffer.concat(parts)); fs.writeFileSync(path.join(out, 'index3.json.gz'), zlib.gzipSync(JSON.stringify(ix), { level: 9 }));
console.log('added', parts.length, 'there already', no, (at / 1e6).toFixed(2), 'MB; files', ix.files.length);
