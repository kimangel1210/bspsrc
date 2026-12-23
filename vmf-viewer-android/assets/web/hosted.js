// Official maps hosted on our own bucket (Cloudflare R2), laid out by export.html (export-core.js):
//   <base>index.json.gz   v2: files [[path, size, origW (0: not shrunk), origH, pack, offset]], packs, maps, steps
//   <base>maps/<name>.bsp.gz
//   <base>packs/pNNN.bin  the game files maps read, end to end (textures shrunk to 512 px; the index keeps the
//                         original size); read with HTTP range requests, neighbouring files in one
//   (v1 had each file at <base>c/<path>; still read the same way)
// Shared by the page (list, map download) and the map worker (content). No DOM here.
import { L } from './i18n.js';

// the bucket's public address; ?hosted=<url> on the page overrides it (for testing a copy elsewhere)
export const HOSTED_DEFAULT = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/'; // bucket spawnpoint (r2.dev: rate-limited, fine for a trial)

// one bundle per game, each with its own index, maps and packs: TF2 at the top of the bucket, the others under a folder.
// ns keeps their files apart in the browser's store (the same path can be a different file in another game)
export const HOSTED_GAMES = [{ id: 'tf', name: 'Team Fortress 2', dir: '', ns: '' }, { id: 'css', name: 'Counter-Strike: Source', dir: 'css/', ns: 'css/' }];

const isGzip = (u8) => u8.length > 2 && u8[0] === 0x1f && u8[1] === 0x8b;
// gzip bytes -> bytes (a host that already sent them decoded, with Content-Encoding, passes them through)
export async function gunzipBytes(u8) {
  if (!isGzip(u8)) return u8;
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function fetchIndex(base, signal) {
  const r = await fetch(base + 'index.json.gz', { signal });
  if (!r.ok) throw new Error(L('목록을 받지 못했습니다', 'Could not get the list') + ` (HTTP ${r.status})`);
  const j = JSON.parse(new TextDecoder().decode(await gunzipBytes(new Uint8Array(await r.arrayBuffer()))));
  if (j.v !== 1 && j.v !== 2) throw new Error(L('목록 형식이 맞지 않습니다', 'The list is in an unknown format'));
  return j;
}

/** the files a map reads, as [path, size, origW, origH, pack?, offset?] */
export const mapFiles = (ix, name) => (ix.maps[name] ? ix.maps[name].f.map((i) => ix.files[i]) : []);
export const stepFiles = (ix) => (ix.steps || []).map((i) => ix.files[i]);

const fileUrl = (base, path) => base + 'c/' + path.split('/').map(encodeURIComponent).join('/');

/** the map itself, with download progress (done, total bytes) */
export async function fetchMap(base, name, total, onProgress, signal) {
  const r = await fetch(base + 'maps/' + encodeURIComponent(name) + '.bsp.gz', { signal });
  if (!r.ok) throw new Error(L('맵을 받지 못했습니다', 'Could not download the map') + ` (HTTP ${r.status})`);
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
// store (optional, hostedStore()): files in `have` are read from it instead of the network, and what comes from the
// network is written to it when `save` is set. flush() waits for those writes.
export function hostedFs(base, list, packs, onNet, lanes = 6, store = null, have = [], save = false) {
  const meta = new Map(list.map(([p, s, w, h, k, at]) => [p, { s, orig: w ? [w, h] : undefined, k, at }]));
  const haveSet = new Set(store ? have : []);
  let n = 0, bytes = 0;
  const count = (files, b) => { n += files; bytes += b; if (onNet) onNet(n, bytes); };
  const got = new Map(); // path -> Promise<Uint8Array>
  const writes = [];
  const keep = (entries) => { if (store && save) writes.push(store.putFiles(entries).catch((err) => console.warn('hosted store', err))); };
  // a stored file: from the store; gone meanwhile (cleared, trimmed): from the network after all
  const fromStore = (p, net) => store.getFile(p, meta.get(p).s).then((u8) => u8 || net()).catch(() => net());
  let queue, fetchOne;
  if (packs && packs.length && list.some((f) => f[4] !== undefined)) {
    const ranges = planRanges(list.filter((f) => !haveSet.has(f[0]))), rangeOf = new Map();
    for (const r of ranges) for (const p of r.files) rangeOf.set(p, r);
    const load = (r) => {
      if (!r.pr) {
        r.pr = retry(packs[r.k], async () => {
          const res = await fetch(base + packs[r.k], { headers: { Range: `bytes=${r.start}-${r.end - 1}` } });
          if (res.status !== 206 && res.status !== 200) throw new Error(`HTTP ${res.status}`);
          let u8 = new Uint8Array(await res.arrayBuffer());
          if (res.status === 200) u8 = u8.subarray(r.start, r.end); // a host that ignored the range: whole pack
          count(r.files.length, u8.length);
          // slice, not subarray: IndexedDB stores a view's whole buffer, so every file would take the whole range
          // with it (a range of hundreds of small files then grew too big to write, and those files were never kept)
          keep(r.files.map((p) => { const m = meta.get(p); return [p, u8.slice(m.at - r.start, m.at - r.start + m.s)]; }));
          return u8;
        });
        for (const p of r.files) { const m = meta.get(p); got.set(p, r.pr.then((u8) => u8.slice(m.at - r.start, m.at - r.start + m.s))); }
      }
      return r.pr;
    };
    const rangeFor = (p) => { let r = rangeOf.get(p); if (!r) { const m = meta.get(p); r = { k: m.k, start: m.at, end: m.at + m.s, files: [p] }; rangeOf.set(p, r); } return r; };
    const net = (p) => { load(rangeFor(p)); return got.get(p); };
    fetchOne = (p) => {
      if (!got.has(p)) { if (haveSet.has(p)) got.set(p, fromStore(p, () => { got.delete(p); return net(p); })); else load(rangeFor(p)); }
      return got.get(p);
    };
    queue = ranges.slice();
    const lane = async () => { while (queue.length) { const r = queue.shift(); if (!r.pr) await load(r).catch(() => {}); } };
    for (let i = 0; i < lanes; i++) lane();
  } else {
    const net = (p) => retry(p, async () => {
      const res = await fetch(fileUrl(base, p));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const u8 = new Uint8Array(await res.arrayBuffer());
      count(1, u8.length); keep([[p, u8]]);
      return u8;
    });
    fetchOne = (p) => {
      if (!got.has(p)) got.set(p, haveSet.has(p) ? fromStore(p, () => net(p)) : net(p));
      return got.get(p);
    };
    queue = [...meta.keys()].filter((p) => !haveSet.has(p));
    const lane = async () => { while (queue.length) { const p = queue.shift(); if (!got.has(p)) await fetchOne(p).catch(() => {}); } };
    for (let i = 0; i < 16; i++) lane();
  }
  return {
    sets: 'hosted',
    flush: () => Promise.all(writes),
    get(path) {
      const p = path.toLowerCase().replace(/\\/g, '/');
      const m = meta.get(p);
      return m ? { size: m.s, orig: m.orig, read: () => fetchOne(p) } : null;
    },
  };
}

// ---------------------------------------------------------------- keeping downloaded maps (Android app)
// IndexedDB "hosted" (page and worker): data holds the bytes ('m:<map>' the map, 'f:<ns><path>' a game file,
// '#index<ns>' the list for offline use; ns: HOSTED_GAMES, '' for TF2), meta holds {s: size, t: last used, z: the map's download size} per key, small enough
// to read whole for the size total and trimming (least recently used first).
export const HOSTED_KEEP_MAX = 3 * 1024 ** 3;
export function hostedStore(ns = '') {
  const fk = (p) => 'f:' + ns + p;
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open('hosted', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('data'); r.result.createObjectStore('meta'); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
  const tx = async (names, mode, fn) => {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(names, mode), out = fn(...names.map((n) => t.objectStore(n)));
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  };
  const get = (store, k) => tx([store], 'readonly', (s) => s.get(k));
  return {
    async getMap(name, z) { const m = await get('meta', 'm:' + name); return m && m.z === z ? (await get('data', 'm:' + name)) || null : null; },
    // the bytes are copied when this is called, so the caller may hand the buffer on right after
    putMap: (name, z, u8) => tx(['data', 'meta'], 'readwrite', (d, m) => { d.put(u8, 'm:' + name); m.put({ s: u8.length, t: Date.now(), z }, 'm:' + name); }),
    async getFile(p, size) { const u8 = await get('data', fk(p)); return u8 && u8.length === size ? u8 : null; },
    putFiles: (entries) => tx(['data', 'meta'], 'readwrite', (d, m) => {
      const t = Date.now();
      for (const [p, u8] of entries) { d.put(u8, fk(p)); m.put({ s: u8.length, t }, fk(p)); }
    }),
    // which of a map's files are kept at the right size
    async have(files) {
      const all = await this.allMeta();
      return files.filter(([p, s]) => { const m = all.get(fk(p)); return m && m.s === s; }).map((f) => f[0]);
    },
    // read whole in two requests: a cursor takes an event per file, which a busy page (slow drawing) stretched to
    // half a minute for one map, holding up the footsteps
    async allMeta() {
      const [k, v] = await tx(['meta'], 'readonly', (m) => [m.getAllKeys(), m.getAll()]);
      return new Map(k.result.map((key, i) => [key, v.result[i]]));
    },
    fileKey: fk,
    // a map was opened: it and its files are the newest; then drop the oldest over max (never these)
    async touch(keys, max) {
      // files marked within the hour (all of them, when just downloaded) are left as they are: over a thousand small
      // writes took half a minute on a slow device, and everything reading the store waited for them
      const now = Date.now(), meta = await this.allMeta(), mine = new Set(keys);
      const old = keys.filter((k) => meta.has(k) && now - meta.get(k).t > 3600e3);
      if (old.length) await tx(['meta'], 'readwrite', (m) => { for (const k of old) { const v = meta.get(k); v.t = now; m.put(v, k); } });
      const all = [...meta].sort((a, b) => a[1].t - b[1].t);
      let total = all.reduce((a, [, v]) => a + v.s, 0);
      const drop = [];
      for (const [k, v] of all) { if (total <= max) break; if (mine.has(k)) continue; drop.push(k); total -= v.s; }
      if (drop.length) await tx(['data', 'meta'], 'readwrite', (d, m) => { for (const k of drop) { d.delete(k); m.delete(k); } });
    },
    async usage() {
      let bytes = 0; const maps = [];
      for (const [k, v] of await this.allMeta()) { bytes += v.s; if (k.startsWith('m:')) maps.push(k.slice(2)); }
      return { bytes, maps };
    },
    getIndex: () => get('data', '#index' + ns),
    putIndex: (ix) => tx(['data'], 'readwrite', (d) => { d.put(ix, '#index' + ns); }),
    // every game's maps and files; the lists stay
    clear: () => tx(['data', 'meta'], 'readwrite', (d, m) => {
      m.clear();
      const c = d.openKeyCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { if (!String(cur.key).startsWith('#')) d.delete(cur.key); cur.continue(); } };
    }),
  };
}
