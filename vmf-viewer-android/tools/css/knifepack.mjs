// The first-person knife's files from CS:S's cstrike_pak into the one bundle the viewer downloads (assets/web/viewmodel.js).
// usage: node knifepack.mjs <cstrike folder> <out folder>   then node ../r2upload.mjs <out folder> <account> <bucket> --prefix css/
import fs from 'fs'; import path from 'path'; import { gzipSync } from 'zlib';
const W = new URL('../../assets/web/', import.meta.url), at = (n) => import(new URL(n, W));
const { KNIFE_PATHS, KNIFE_FILE, packBundle, readBundle, buildKnife } = await at('viewmodel.js'), { shrinkVtf } = await at('bsp.js'), { parseVpkDir } = await at('vpk.js');
const [src, out] = process.argv.slice(2), dir = fs.readFileSync(path.join(src, 'cstrike_pak_dir.vpk'));
const tree = parseVpkDir(dir.buffer.slice(dir.byteOffset, dir.byteOffset + dir.length));
const read = (p) => {
  const e = tree.get(p); if (!e) throw new Error('not in the VPK: ' + p);
  const h = fs.openSync(path.join(src, `cstrike_pak_${String(e.archive).padStart(3, '0')}.vpk`)), u8 = new Uint8Array(e.length);
  fs.readSync(h, u8, 0, e.length, e.offset); fs.closeSync(h);
  return e.preload ? new Uint8Array(Buffer.concat([e.preload, u8])) : u8;
};
const pack = packBundle(KNIFE_PATHS.map((p) => { const b = read(p); return [p, /\.vtf$/.test(p) ? shrinkVtf(b, 512) || b : b]; }));
const k = buildKnife(readBundle(pack)); // must read back
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, KNIFE_FILE), gzipSync(pack, { level: 9 }));
console.log(KNIFE_FILE, fs.statSync(path.join(out, KNIFE_FILE)).size, 'bytes,', k.model.anim.seqs.map((s) => s.name).join(' '), k.textures.map((t) => `${t.w}x${t.h}`).join(' '));
for (const [p, u8] of k.files) if (/wav$/.test(p)) console.log(p, 'format', new DataView(u8.buffer).getUint16(20, true), 'rate', new DataView(u8.buffer).getUint32(24, true));
