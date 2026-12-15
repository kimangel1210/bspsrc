// Hosted content export (export.html): from an installed TF2, the official maps and exactly the game files the viewer
// reads for them, laid out for a static file host (Cloudflare R2):
//   maps/<name>.bsp.gz   the map, gzipped
//   c/<path>             a content file (vmt, vtf shrunk to EXPORT_MAX_TEX, mdl, vvd, vtx, phy, footstep scripts and sounds)
//   index.json.gz        what is there: files [[path, size, origW?, origH?]], maps {name: {b, z, f: [file numbers]}}, steps
// No DOM here: the page, its workers and the node test share this file.
import { loadBsp, shrinkVtf } from './bsp.js';
import { loadStepTable } from './footsteps.js';

export const EXPORT_MAX_TEX = 512; // the viewer decodes game textures at 512 px at most (maxExtTex)
export const INDEX_NAME = 'index.json.gz';

/** The game content files a map reads (sorted paths), found by loading it the way the viewer does. */
export async function mapContent(buffer, fs) {
  const used = new Set();
  const rec = {
    get(p) {
      const e = fs.get(p);
      if (!e) return e;
      return { size: e.size, read() { used.add(p); return e.read(); } };
    },
  };
  const map = await loadBsp(buffer, () => {}, { maxTex: EXPORT_MAX_TEX, maxExtTex: EXPORT_MAX_TEX, fs: rec });
  const miss = map.missing || {};
  const missing = ['models', 'materials', 'textures'].reduce((n, k) => n + (miss[k] ? (miss[k].length ?? miss[k].size ?? 0) : 0), 0);
  return { used: [...used].sort(), missing };
}

/** The footstep scripts and sounds (the same for every map). */
export async function stepContent(fs) {
  const text = async (p) => { const e = fs.get(p); return e ? new TextDecoder('latin1').decode(await e.read()) : null; };
  const table = await loadStepTable(text);
  return [...new Set(table.files)].filter((p) => fs.get(p)).sort();
}

/** The bytes to host for a content file, and the original size of a texture that was shrunk. */
export function hostedFile(path, bytes) {
  if (!/\.vtf$/.test(path)) return { bytes };
  const small = shrinkVtf(bytes, EXPORT_MAX_TEX);
  if (small === bytes) return { bytes };
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { bytes: small, orig: [dv.getUint16(16, true), dv.getUint16(18, true)] };
}

export async function gzip(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
export async function gunzip(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/**
 * index.json.gz bytes.
 * @param {Map<string, {s: number, o?: number[]}>} files  path -> hosted size, original texture size
 * @param {Map<string, {b: number, z: number, used: string[]}>} maps
 * @param {string[]} steps
 */
export async function makeIndex(files, maps, steps) {
  const paths = [...files.keys()].sort();
  const num = new Map(paths.map((p, i) => [p, i]));
  const ids = (list) => list.filter((p) => num.has(p)).map((p) => num.get(p));
  const index = {
    v: 1, made: new Date().toISOString(), maxTex: EXPORT_MAX_TEX,
    files: paths.map((p) => { const f = files.get(p); return f.o ? [p, f.s, f.o[0], f.o[1]] : [p, f.s]; }),
    maps: Object.fromEntries([...maps.keys()].sort().map((n) => { const m = maps.get(n); return [n, { b: m.b, z: m.z, f: ids(m.used) }]; })),
    steps: ids(steps),
  };
  return gzip(new TextEncoder().encode(JSON.stringify(index)));
}

/** index.json.gz bytes -> { files: Map(path -> {s, o?}), maps: Map(name -> {b, z, f: paths}), steps: paths } */
export async function readIndex(bytes) {
  const j = JSON.parse(new TextDecoder().decode(await gunzip(bytes)));
  const files = new Map(), byNum = [];
  for (const [p, s, w, h] of j.files) { files.set(p, w ? { s, o: [w, h] } : { s }); byNum.push(p); }
  const maps = new Map(Object.entries(j.maps).map(([n, m]) => [n, { b: m.b, z: m.z, f: m.f.map((i) => byNum[i]) }]));
  return { v: j.v, made: j.made, files, maps, steps: j.steps.map((i) => byNum[i]) };
}
