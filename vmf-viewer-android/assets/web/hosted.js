// Official maps hosted on our own bucket (Cloudflare R2), laid out by export.html (export-core.js):
//   <base>index.json.gz   v2: files [[path, size, origW (0: not shrunk), origH, pack, offset]], packs, maps, steps
//   <base>maps/<name>.bsp.gz
//   <base>packs/pNNN.bin  the game files maps read, end to end (textures shrunk to 512 px; the index keeps the
//                         original size); read with HTTP range requests, neighbouring files in one
//   (v1 had each file at <base>c/<path>; still read the same way)
// Shared by the page (list, map download) and the map worker (content). No DOM here.

// the bucket's public address; ?hosted=<url> on the page overrides it (for testing a copy elsewhere)
export const HOSTED_DEFAULT = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/'; // bucket spawnpoint (r2.dev: rate-limited, fine for a trial)

const isGzip = (u8) => u8.length > 2 && u8[0] === 0x1f && u8[1] === 0x8b;
// gzip bytes -> bytes (a host that already sent them decoded, with Content-Encoding, passes them through)
export async function gunzipBytes(u8) {
  if (!isGzip(u8)) return u8;
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function fetchIndex(base, signal) {
  const r = await fetch(base + 'index.json.gz', { signal });
  if (!r.ok) throw new Error(`목록을 받지 못했습니다 (HTTP ${r.status})`);
  const j = JSON.parse(new TextDecoder().decode(await gunzipBytes(new Uint8Array(await r.arrayBuffer()))));
  if (j.v !== 1 && j.v !== 2) throw new Error('목록 형식이 맞지 않습니다');
  return j;
}

/** the files a map reads, as [path, size, origW, origH, pack?, offset?] */
export const mapFiles = (ix, name) => (ix.maps[name] ? ix.maps[name].f.map((i) => ix.files[i]) : []);
export const stepFiles = (ix) => (ix.steps || []).map((i) => ix.files[i]);

const fileUrl = (base, path) => base + 'c/' + path.split('/').map(encodeURIComponent).join('/');

/** the map itself, with download progress (done, total bytes) */
export async function fetchMap(base, name, total, onProgress, signal) {
  const r = await fetch(base + 'maps/' + encodeURIComponent(name) + '.bsp.gz', { signal });
  if (!r.ok) throw new Error(`맵을 받지 못했습니다 (HTTP ${r.status})`);
  const parts = [];
  let done = 0;
  if (r.body) {
    const rd = r.body.getReader();
    for (;;) {
      const { done: end, value } = await rd.read();
      if (end) break;
      parts.push(value); done += value.length;
      if (onProgress) onProgress(done, total || done);
    }
  } else { const u8 = new Uint8Array(await r.arrayBuffer()); parts.push(u8); done = u8.length; }
  const all = new Uint8Array(done);
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  return gunzipBytes(all);
}

/**
 * The game files of one map as the loader's file system ({ get(path) -> {size, orig, read()} }). All of them start
 * downloading at once, a few requests at a time, since the loader asks for them one after another: waiting for each
 * in turn would take minutes. With packs (index v2), files that sit close together in a pack come in one range
 * request. onNet(n files, bytes) as they arrive.
 */
export const RANGE_GAP = 64 * 1024, RANGE_MAX = 8 * 1048576;
export function planRanges(list) {
  const ranges = [];
  const sorted = list.filter((f) => f[4] !== undefined).slice().sort((a, b) => a[4] - b[4] || a[5] - b[5]);
  let r = null;
  for (const f of sorted) {
    const [p, s, , , k, at] = f;
    if (!r || r.k !== k || at - r.end > RANGE_GAP || at + s - r.start > RANGE_MAX) { r = { k, start: at, end: at + s, files: [] }; ranges.push(r); }
    r.files.push(p); r.end = Math.max(r.end, at + s);
  }
  return ranges;
}
async function retry(what, fn) {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (err) {
      if (attempt >= 2) throw new Error(`${what}: ${err.message}`);
      await new Promise((res) => setTimeout(res, 500 * (attempt + 1)));
    }
  }
}
export function hostedFs(base, list, packs, onNet, lanes = 6) {
  const meta = new Map(list.map(([p, s, w, h, k, at]) => [p, { s, orig: w ? [w, h] : undefined, k, at }]));
  let n = 0, bytes = 0;
  const count = (files, b) => { n += files; bytes += b; if (onNet) onNet(n, bytes); };
  const got = new Map(); // path -> Promise<Uint8Array>
  let queue, fetchOne;
  if (packs && packs.length && list.some((f) => f[4] !== undefined)) {
    const ranges = planRanges(list), rangeOf = new Map();
    for (const r of ranges) for (const p of r.files) rangeOf.set(p, r);
    const load = (r) => {
      if (!r.pr) {
        r.pr = retry(packs[r.k], async () => {
          const res = await fetch(base + packs[r.k], { headers: { Range: `bytes=${r.start}-${r.end - 1}` } });
          if (res.status !== 206 && res.status !== 200) throw new Error(`HTTP ${res.status}`);
          let u8 = new Uint8Array(await res.arrayBuffer());
          if (res.status === 200) u8 = u8.subarray(r.start, r.end); // a host that ignored the range: whole pack
          count(r.files.length, u8.length);
          return u8;
        });
        for (const p of r.files) { const m = meta.get(p); got.set(p, r.pr.then((u8) => u8.slice(m.at - r.start, m.at - r.start + m.s))); }
      }
      return r.pr;
    };
    fetchOne = (p) => { if (!got.has(p)) load(rangeOf.get(p)); return got.get(p); };
    queue = ranges.slice();
    const lane = async () => { while (queue.length) { const r = queue.shift(); if (!r.pr) await load(r).catch(() => {}); } };
    for (let i = 0; i < lanes; i++) lane();
  } else {
    fetchOne = (p) => {
      if (!got.has(p)) got.set(p, retry(p, async () => {
        const res = await fetch(fileUrl(base, p));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const u8 = new Uint8Array(await res.arrayBuffer());
        count(1, u8.length);
        return u8;
      }));
      return got.get(p);
    };
    queue = [...meta.keys()];
    const lane = async () => { while (queue.length) { const p = queue.shift(); if (!got.has(p)) await fetchOne(p).catch(() => {}); } };
    for (let i = 0; i < 16; i++) lane();
  }
  return {
    sets: 'hosted',
    get(path) {
      const p = path.toLowerCase().replace(/\\/g, '/');
      const m = meta.get(p);
      return m ? { size: m.s, orig: m.orig, read: () => fetchOne(p) } : null;
    },
  };
}
