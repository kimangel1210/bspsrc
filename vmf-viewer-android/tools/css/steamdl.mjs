// usage: node dl.mjs <depot> <outdir> <path>...   (whole files from the CS:S server depot, saved manifest + key)
const W = new URL('../../assets/web/', import.meta.url).href;
const { parseManifest } = await import(W + 'steamproto.js');
const { readRange } = await import(W + 'steamfs.js');
import fs from 'fs'; import path from 'path';
const [depot, out, ...want] = process.argv.slice(2);
const { key } = JSON.parse(fs.readFileSync(`k${depot}.json`)); const K = Uint8Array.from(key);
const m = parseManifest(fs.readFileSync(`m${depot}.bin`), K);
const http = async (u) => { for (let i = 0; i < 4; i++) { try { const r = await fetch(u); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch {} await new Promise(r=>setTimeout(r,500*(i+1))); } throw new Error('fail ' + u); };
const store = { getChunk: async () => null, putChunk: async () => {} };
const src = { key: K, servers: [{ host: 'cache1-lax2.steamcontent.com' }], depot: +depot };
for (const p of want) {
  const f = m.files.get(p); if (!f) { console.log('no', p); continue; }
  const t = Date.now();
  // parallel chunk fetch through readRange in 32 MB slices
  const parts = []; const step = 32 << 20;
  for (let s = 0; s < f.size; s += step) parts.push(readRange({ http }, store, src, f, s, Math.min(f.size, s + step)));
  const bufs = await Promise.all(parts);
  const dst = path.join(out, p); fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, Buffer.concat(bufs.map((b) => Buffer.from(b))));
  console.log(p, f.size, Date.now() - t, 'ms');
}
process.exit(0);
