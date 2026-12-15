// A fake "Team Fortress 2" folder for exporttest.js, made from scratch (no game data):
//   tf/maps/test.bsp           a map from the bspsrc test resources (asks for dev/ and tools/ materials)
//   tf/tf2_misc_dir.vpk + _000  vmt files, in the dir file and in an archive
//   tf/tf2_textures_dir.vpk + _000  vtf: 1024 px DXT1 v7.2, 2048x1024 DXT5 v7.5 with resources, 256 px (not shrunk)
//   tf/tf2_sound_misc_dir.vpk   sound/player/footsteps/dirt1.wav
// Also checks shrinkVtf against decodeVtf. usage: node exportfixture.mjs <bsp> <out folder>
import fs from 'fs';
import path from 'path';
import { decodeVtf, shrinkVtf } from '../assets/web/bsp.js';

// ---- VTF: every mip level a solid colour of its own, so a wrong level shows
function dxtBlock(level, fmt) {
  const c = ((level * 3) & 31) << 11 | ((level * 7) & 63) << 5 | ((31 - level) & 31);
  const b = new Uint8Array(fmt === 13 ? 8 : 16);
  const o = fmt === 13 ? 0 : 8;
  if (fmt !== 13) b.fill(0xff, 0, 2); // DXT5 alpha 255
  b[o] = c & 255; b[o + 1] = c >> 8; b[o + 2] = c & 255; b[o + 3] = c >> 8;
  return b;
}
function vtf({ w, h, fmt = 13, minor = 2, frames = 1, low = true }) {
  const mips = Math.log2(Math.max(w, h)) + 1;
  const bs = fmt === 13 ? 8 : 16;
  const levels = [];
  for (let m = mips - 1; m >= 0; m--) {
    const bw = Math.max(1, (Math.max(1, w >> m) + 3) >> 2), bh = Math.max(1, (Math.max(1, h >> m) + 3) >> 2);
    const one = dxtBlock(m, fmt), img = new Uint8Array(bw * bh * bs * frames);
    for (let i = 0; i < img.length; i += bs) img.set(one, i);
    levels.push(img);
  }
  const lowImg = low ? new Uint8Array(16 * 16 / 2) : new Uint8Array(0);
  const nRes = minor >= 3 ? 2 : 0;
  const headerSize = minor >= 3 ? 80 + nRes * 8 + 8 : 80; // 16-aligned
  const dataStart = headerSize + lowImg.length;
  const total = dataStart + levels.reduce((s, l) => s + l.length, 0);
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  out.set([0x56, 0x54, 0x46, 0]); dv.setUint32(4, 7, true); dv.setUint32(8, minor, true); dv.setUint32(12, headerSize, true);
  dv.setUint16(16, w, true); dv.setUint16(18, h, true); dv.setUint32(20, 0x2000, true); dv.setUint16(24, frames, true);
  dv.setFloat32(32, 0.5, true); dv.setFloat32(36, 0.5, true); dv.setFloat32(40, 0.5, true); dv.setFloat32(48, 1, true);
  dv.setInt32(52, fmt, true); out[56] = mips; dv.setInt32(57, low ? 13 : -1, true); out[61] = low ? 16 : 0; out[62] = low ? 16 : 0;
  dv.setUint16(63, 1, true);
  if (minor >= 3) {
    dv.setUint32(68, nRes, true);
    out.set([0x01, 0, 0, 0], 80); dv.setUint32(84, headerSize, true);
    out.set([0x30, 0, 0, 0], 88); dv.setUint32(92, dataStart, true);
  }
  let o = dataStart;
  for (const l of levels) { out.set(l, o); o += l.length; }
  return out;
}

// ---- VPK v1: files listed in `inDir` are stored in the dir file, the rest in archive _000
function vpk(files, inDir = new Set()) {
  const byExt = new Map();
  for (const p of Object.keys(files)) {
    const slash = p.lastIndexOf('/'), dot = p.lastIndexOf('.');
    const ext = p.slice(dot + 1), dir = p.slice(0, slash), name = p.slice(slash + 1, dot);
    if (!byExt.has(ext)) byExt.set(ext, new Map());
    const d = byExt.get(ext);
    if (!d.has(dir)) d.set(dir, []);
    d.get(dir).push([name, p]);
  }
  const tree = [], archive = [], dirData = [];
  let aOff = 0, dOff = 0;
  const str = (s) => tree.push(...Buffer.from(s + '\0', 'latin1'));
  const u = (n, bytes) => { for (let i = 0; i < bytes; i++) tree.push((n >>> (8 * i)) & 255); };
  for (const [ext, dirs] of byExt) {
    str(ext);
    for (const [dir, names] of dirs) {
      str(dir);
      for (const [name, p] of names) {
        str(name);
        const data = files[p], here = inDir.has(p);
        u(0, 4); u(0, 2); u(here ? 0x7fff : 0, 2); u(here ? dOff : aOff, 4); u(data.length, 4); u(0xffff, 2);
        if (here) { dirData.push(data); dOff += data.length; } else { archive.push(data); aOff += data.length; }
      }
      str('');
    }
    str('');
  }
  str('');
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x55aa1234, 0); head.writeUInt32LE(1, 4); head.writeUInt32LE(tree.length, 8);
  return { dir: Buffer.concat([head, Buffer.from(tree), ...dirData]), archive: archive.length ? Buffer.concat(archive) : null };
}

const [bsp, outDir] = process.argv.slice(2);
const tf = path.join(outDir, 'tf');
fs.mkdirSync(path.join(tf, 'maps'), { recursive: true });
fs.mkdirSync(path.join(outDir, 'hl2'), { recursive: true });
fs.copyFileSync(bsp, path.join(tf, 'maps', 'test.bsp'));

const tex = {
  'materials/dev/dev_measurewall01a.vtf': vtf({ w: 1024, h: 1024 }),
  'materials/dev/dev_measuregeneric01b.vtf': vtf({ w: 2048, h: 1024, fmt: 15, minor: 5 }),
  'materials/tools/toolsclip.vtf': vtf({ w: 256, h: 256, low: false }),
  'materials/unused/never.vtf': vtf({ w: 64, h: 64 }),
};
const vmt = (t) => Buffer.from(`"LightmappedGeneric"\n{\n\t"$basetexture" "${t}"\n}\n`);
const misc = {
  'materials/dev/dev_measurewall01a.vmt': vmt('dev/dev_measurewall01a'),
  'materials/dev/dev_measuregeneric01b.vmt': vmt('dev/dev_measuregeneric01b'),
  'materials/tools/toolsclip.vmt': vmt('tools/toolsclip'),
  'materials/unused/never.vmt': vmt('unused/never'),
};
const sound = { 'sound/player/footsteps/dirt1.wav': Buffer.from('RIFF\x24\0\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x44\xac\0\0\x88\x58\x01\0\x02\0\x10\0data\0\0\0\0', 'latin1') };
const write = (name, files, inDir) => {
  const v = vpk(files, inDir);
  fs.writeFileSync(path.join(tf, `${name}_dir.vpk`), v.dir);
  if (v.archive) fs.writeFileSync(path.join(tf, `${name}_000.vpk`), v.archive);
};
write('tf2_textures', tex, new Set(['materials/tools/toolsclip.vtf']));
write('tf2_misc', misc, new Set(['materials/dev/dev_measurewall01a.vmt']));
write('tf2_sound_misc', sound, new Set(Object.keys(sound)));

// ---- shrinkVtf: same picture at 512 and below, smaller file, unchanged when already small
let bad = 0;
for (const [p, b] of Object.entries(tex)) {
  const s = shrinkVtf(b, 512);
  for (const size of [512, 256, 64]) {
    const a = decodeVtf(b, size), c = decodeVtf(s, size);
    const same = a && c && a.w === c.w && a.h === c.h && Buffer.compare(Buffer.from(a.data), Buffer.from(c.data)) === 0;
    if (!same) { bad++; console.log('DIFF', p, size, a && [a.w, a.h], c && [c.w, c.h]); }
  }
  console.log(p, b.length, '->', s.length, s === b ? '(unchanged)' : '');
}
console.log(bad ? `shrink: ${bad} mismatches` : 'shrink: ok');
process.exit(bad ? 1 : 0);
