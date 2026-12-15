// Decals: open maps from an export.html result folder (maps/<name>.bsp.gz, c/, index.json.gz) with the content in it
// and check that every infodecal found a surface, and every decal/overlay triangle faces its normal (brush faces
// draw one side only, so a backwards decal is invisible).
// usage: node tools/decaltest.mjs <export folder> [map ...]   (default: every map in the folder)
import fs from 'fs'; import zlib from 'zlib'; import path from 'path';
const { loadBsp } = await import(new URL('../assets/web/bsp.js', import.meta.url));
const D = path.resolve(process.argv[2]);
const idx = JSON.parse(zlib.gunzipSync(fs.readFileSync(D + '/index.json.gz')));
const files = new Map(idx.files.map(([p, s, w, h]) => [p, { size: s, orig: w ? [w, h] : undefined }]));
const vfs = { get(p) { p = p.toLowerCase(); const f = files.get(p); return f ? { size: f.size, orig: f.orig, async read() { return new Uint8Array(fs.readFileSync(D + '/c/' + p)); } } : null; } };
const maps = process.argv.length > 3 ? process.argv.slice(3) : fs.readdirSync(D + '/maps').map((f) => f.replace(/\.bsp\.gz$/, ''));
let bad = 0;
for (const name of maps) {
  const buf = zlib.gunzipSync(fs.readFileSync(`${D}/maps/${name}.bsp.gz`));
  const m = await loadBsp(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), () => {}, { fs: vfs, maxTex: 512, maxExtTex: 512 });
  const ents = m.entities.filter((e) => e.cls === 'infodecal').length;
  let back = 0, tris = 0;
  for (const g of m.groups.filter((g) => g.decal)) {
    const p = g.positions, n = g.normals;
    for (let v = 0; v < p.length / 3; v += 3) {
      const e1 = [0, 1, 2].map((k) => p[(v + 1) * 3 + k] - p[v * 3 + k]), e2 = [0, 1, 2].map((k) => p[(v + 2) * 3 + k] - p[v * 3 + k]);
      const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const d = c[0] * n[v * 3] + c[1] * n[v * 3 + 1] + c[2] * n[v * 3 + 2];
      tris++; if (d < -1e-3 * Math.hypot(...c) && Math.hypot(...c) > 0.01) back++; // slivers with no area do not count
    }
  }
  const warn = m.stats.warnings.filter((w) => /infodecal|overlays/.test(w));
  const ok = m.stats.decals === ents && back === 0 && !warn.length;
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}: overlays ${m.stats.overlays}, infodecal ${m.stats.decals}/${ents}, decal triangles ${tris} (backwards ${back})${warn.length ? ' ' + warn.join('; ') : ''}`);
}
process.exit(bad ? 1 : 0);
