// Official maps from Steam (Android app): the depot manifest, a chunk cache, and files read chunk by chunk.
// Runs on the page (map list, map download) and in the map worker (VPK reads while a map loads).
// Storage is IndexedDB (idbStore); tools/ tests pass a store with the same methods.

import { steamDecrypt, decompressChunk, parseManifest, unzipFirst } from './steamproto.js';
import { SteamSession, publicManifest, TF2_SERVER_APP, TF2_SERVER_DEPOT } from './steam.js';

export const STEAM_MAX = 2 * 1024 ** 3; // chunks kept for downloaded maps (bytes, decompressed)
// VPK sets read from the depot: directory files are kept for good, archives are read chunk by chunk
export const STEAM_VPKS = ['tf/tf2_misc', 'hl2/hl2_misc'];
const MAP_RE = /^tf\/maps\/([^/]+)\.bsp$/;

// ---------------------------------------------------------------- storage
/** IndexedDB store "steam" (works on the page and in workers, on every WebView): chunks and small state files. */
export function idbStore() {
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open('steam', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('chunks'); r.result.createObjectStore('meta'); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
  const op = async (name, mode, fn) => {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(name, mode), req = fn(tx.objectStore(name));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };
  return {
    getChunk: async (k) => (await op('chunks', 'readonly', (s) => s.get(k))) || null,
    putChunk: (k, u8) => op('chunks', 'readwrite', (s) => s.put(u8, k)),
    deleteChunk: (k) => op('chunks', 'readwrite', (s) => s.delete(k)),
    getMeta: async (k) => (await op('meta', 'readonly', (s) => s.get(k))) ?? null,
    putMeta: (k, v) => op('meta', 'readwrite', (s) => s.put(v, k)),
    getBytes: async (k) => (await op('meta', 'readonly', (s) => s.get(k))) || null,
    putBytes: (k, u8) => op('meta', 'readwrite', (s) => s.put(u8, k)),
    clearChunks: () => op('chunks', 'readwrite', (s) => s.clear()),
  };
}

// ---------------------------------------------------------------- network (Android app)
// The CDN and the Steam web API send no CORS headers, so the app's Java side fetches them for the page:
// GET /relay?u=<url> (Steam hosts only). The CMs refuse a WebSocket handshake that carries a web page's Origin
// (403), so the CM socket also goes through the app: GET /relay-ws gives a ws://127.0.0.1 address whose server
// drops the Origin header and passes the stream on to wss://<cm>/cmsocket/.
export function appNet() {
  let wsBase = null;
  const http = async (url) => {
    const r = await fetch('/relay?u=' + encodeURIComponent(url));
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  };
  return {
    WebSocket: globalThis.WebSocket,
    http,
    async cmUrl(addr) {
      if (!wsBase) wsBase = new TextDecoder().decode(await (async () => { const r = await fetch('/relay-ws'); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })()).trim();
      return wsBase + addr;
    },
    async cmList() {
      const u8 = await http('https://api.steampowered.com/ISteamDirectory/GetCMListForConnect/v1/?cellid=0&cmtype=websockets');
      const list = JSON.parse(new TextDecoder().decode(u8)).response.serverlist || [];
      return list.filter((s) => s.type === 'websockets' && s.realm === 'steamglobal').sort((a, b) => a.wtd_load - b.wtd_load).map((s) => s.endpoint);
    },
  };
}

/** The page posts this to the map worker; the worker rebuilds VPK sources that read through the chunk cache. */
export async function workerVpks(desc, net, store, touched) {
  const list = desc.dirs.map((d) => ({ name: d.name, file: new Blob([d.bytes]) }));
  for (const [name, f] of Object.entries(desc.files)) list.push({ name, file: steamBlob(net, store, desc.src, f, touched) });
  return list;
}

// ---------------------------------------------------------------- chunks
const inflight = new Map();
/**
 * One chunk's plain bytes: from the cache, else downloaded, decrypted and unpacked (then cached).
 * src = {key (Uint8Array), servers: [{host}], depot}; net.http(url) -> Uint8Array.
 */
export function getChunk(net, store, src, sha, touched) {
  if (touched) touched.add(sha);
  if (inflight.has(sha)) return inflight.get(sha);
  const job = (async () => {
    const hit = await store.getChunk(sha);
    if (hit) return hit;
    let lastErr;
    for (let i = 0; i < Math.min(3, src.servers.length); i++) {
      const s = src.servers[(i + (sha.charCodeAt(0) % src.servers.length)) % src.servers.length];
      try {
        const raw = await net.http(`https://${s.host}/depot/${src.depot}/chunk/${sha}`);
        const plain = await decompressChunk(steamDecrypt(raw, src.key));
        await store.putChunk(sha, plain);
        return plain;
      } catch (err) { lastErr = err; }
    }
    throw lastErr;
  })();
  inflight.set(sha, job);
  job.finally(() => inflight.delete(sha));
  return job;
}

/** Bytes [start, end) of a depot file {size, chunks}, from its chunks (cached whole: used for map files). */
export async function readRange(net, store, src, file, start, end, touched) {
  end = Math.min(end, file.size);
  const out = new Uint8Array(Math.max(0, end - start));
  const need = file.chunks.filter((c) => c.offset < end && c.offset + c.size > start);
  await Promise.all(need.map(async (c) => {
    const data = await getChunk(net, store, src, c.sha, touched);
    const a = Math.max(start, c.offset), b = Math.min(end, c.offset + c.size);
    out.set(data.subarray(a - c.offset, b - c.offset), a - start);
  }));
  return out;
}

// VPK archives: a map reads small pieces (one model) out of 1 MB chunks, so only the bytes read are kept,
// as "range" entries named after the chunk they start in; whole chunks live in memory during a load.
const memChunks = new Map();
const MEM_CHUNKS = 48;
const noStore = { getChunk: async (sha) => memChunks.get(sha) || null,
  putChunk: async (sha, u8) => { memChunks.set(sha, u8); if (memChunks.size > MEM_CHUNKS) memChunks.delete(memChunks.keys().next().value); } };
export const rangeKey = (sha, off, len) => `r-${sha}-${off}-${len}`;
export async function readVpkRange(net, store, src, file, start, end, touched) {
  end = Math.min(end, file.size);
  const first = file.chunks.find((c) => c.offset <= start && c.offset + c.size > start);
  if (!first) return new Uint8Array(0);
  const key = rangeKey(first.sha, start - first.offset, end - start);
  if (touched) touched.add(key);
  const hit = await store.getChunk(key);
  if (hit) return hit;
  const out = await readRange(net, noStore, src, file, start, end, null);
  await store.putChunk(key, out);
  return out;
}

/** A Blob-like view of a depot file, for openVpks (slice + arrayBuffer). */
export function steamBlob(net, store, src, file, touched, start = 0, end = file.size) {
  return {
    size: end - start,
    slice(a = 0, b = end - start) { return steamBlob(net, store, src, file, touched, start + a, start + Math.min(b, end - start)); },
    async arrayBuffer() { const u8 = await readVpkRange(net, store, src, file, start, end, touched); return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length); },
  };
}

// ---------------------------------------------------------------- the depot as a whole (page side)
export class SteamContent {
  /** net: {WebSocket, http, cmList}; store: see idbStore */
  constructor(net, store) {
    this.net = net; this.store = store;
    this.manifest = null; this.key = null; this.servers = []; this.gid = null;
    this.index = { maps: {}, pinned: [] }; // maps: name -> {t, chunks: [sha], bytes}
    this.session = null; this.idle = null;
  }

  async load() {
    const meta = JSON.parse((await this.store.getMeta('state.json')) || 'null');
    this.index = JSON.parse((await this.store.getMeta('index.json')) || '{"maps":{},"pinned":[]}');
    if (meta) {
      this.gid = meta.gid; this.servers = meta.servers; this.key = Uint8Array.from(meta.key);
      const raw = await this.store.getBytes('manifest.bin');
      if (raw) this.manifest = parseManifest(raw, this.key);
    }
    return !!this.manifest;
  }

  async _session() {
    clearTimeout(this.idle);
    if (!this.session || this.session.closed) {
      this.session = new SteamSession(this.net);
      try { await this.session.connect(); } catch (err) { this.session = null; throw err; }
    }
    return this.session;
  }
  _release() { // disconnect after a quiet minute
    clearTimeout(this.idle);
    this.idle = setTimeout(() => { if (this.session) this.session.close(); this.session = null; }, 60000);
  }

  /** Check Steam for a newer manifest and fetch it if so. Returns true when the list changed. */
  async refresh() {
    const s = await this._session();
    try {
      const info = await s.appInfo(TF2_SERVER_APP);
      const gid = publicManifest(info, TF2_SERVER_DEPOT);
      if (!gid) throw new Error('맵 목록 정보를 찾지 못했습니다');
      this.servers = (await s.contentServers()).slice(0, 8);
      if (this.net.preferHosts) this.servers = this.net.preferHosts(this.servers);
      if (gid === this.gid && this.manifest) { await this._saveState(); return false; }
      const key = this.key && this.gid ? this.key : await s.depotKey(TF2_SERVER_APP, TF2_SERVER_DEPOT);
      const code = await s.manifestCode(TF2_SERVER_APP, TF2_SERVER_DEPOT, gid);
      let raw = null, lastErr;
      for (const sv of this.servers.slice(0, 4)) {
        try { raw = await unzipFirst(await this.net.http(`https://${sv.host}/depot/${TF2_SERVER_DEPOT}/manifest/${gid}/5/${code}`)); break; } catch (err) { lastErr = err; }
      }
      if (!raw) throw lastErr || new Error('맵 목록을 받지 못했습니다');
      this.manifest = parseManifest(raw, key);
      this.key = key; this.gid = gid;
      await this.store.putBytes('manifest.bin', raw);
      await this._saveState();
      return true;
    } finally { this._release(); }
  }
  _saveState() {
    return this.store.putMeta('state.json', JSON.stringify({ gid: this.gid, servers: this.servers, key: Array.from(this.key || []) }));
  }
  _saveIndex() { return this.store.putMeta('index.json', JSON.stringify(this.index)); }

  src() { return { key: this.key, servers: this.servers, depot: TF2_SERVER_DEPOT }; }

  /** [{name, size, have}] sorted by name. `have`: the map's file is fully downloaded for this manifest. */
  maps() {
    if (!this.manifest) return [];
    const out = [];
    for (const [path, f] of this.manifest.files) {
      const m = MAP_RE.exec(path);
      if (!m) continue;
      const rec = this.index.maps[m[1]];
      out.push({ name: m[1], size: f.size, have: !!rec && f.chunks.every((c) => rec.chunks.includes(c.sha)) });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The VPK files (dir bytes + archive chunk lists) a map load needs, as plain data for the worker. */
  async vpkSource(onProgress, touched) {
    const files = {}, dirs = [];
    for (const set of STEAM_VPKS) {
      const dirPath = set + '_dir.vpk', dirFile = this.manifest.files.get(dirPath);
      if (!dirFile) continue;
      dirs.push({ name: dirPath.split('/').pop(), bytes: await readRange(this.net, this.store, this.src(), dirFile, 0, dirFile.size, touched) });
      for (const [path, f] of this.manifest.files) if (path.startsWith(set + '_') && /_\d{3}\.vpk$/.test(path)) files[path.split('/').pop()] = f;
      for (const c of dirFile.chunks) if (!this.index.pinned.includes(c.sha)) this.index.pinned.push(c.sha);
    }
    if (onProgress) onProgress(1);
    return { src: this.src(), dirs, files };
  }

  /**
   * Download a map's .bsp (resuming from cached chunks). onProgress(doneBytes, totalBytes). signal: AbortSignal.
   * Returns the bytes. Steam is only contacted when something is missing.
   */
  async mapBytes(name, onProgress, signal, touched) {
    const f = this.manifest && this.manifest.files.get(`tf/maps/${name}.bsp`);
    if (!f) throw new Error('목록에 없는 맵입니다');
    let done = 0;
    const out = new Uint8Array(f.size);
    const queue = f.chunks.slice();
    const worker = async () => {
      for (let c; (c = queue.shift());) {
        if (signal && signal.aborted) throw new DOMException('취소했습니다', 'AbortError');
        const data = await getChunk(this.net, this.store, this.src(), c.sha, touched);
        out.set(data.subarray(0, Math.min(c.size, f.size - c.offset)), c.offset);
        done += c.size;
        if (onProgress) onProgress(done, f.size);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    return out;
  }

  /** Remember which chunks a map used (its .bsp and the content it read), then trim to STEAM_MAX. */
  async noteMap(name, chunks) {
    const rec = this.index.maps[name] || { chunks: [] };
    rec.t = Date.now();
    rec.chunks = [...new Set([...rec.chunks, ...chunks])].filter((s) => !this.index.pinned.includes(s));
    this.index.maps[name] = rec;
    await this._trim(name);
    await this._saveIndex();
  }

  sizes() { // stored entry -> bytes: chunks from the manifest; range entries carry their length in the name
    const m = new Map();
    if (this.manifest) for (const f of this.manifest.files.values()) for (const c of f.chunks) m.set(c.sha, c.size);
    return { get: (k) => (k.startsWith('r-') ? Number(k.split('-')[3]) : m.get(k)) };
  }

  usage() {
    const size = this.sizes(), seen = new Set();
    let bytes = 0;
    for (const sha of [...this.index.pinned, ...Object.values(this.index.maps).flatMap((r) => r.chunks)]) {
      if (seen.has(sha)) continue; seen.add(sha); bytes += size.get(sha) || 0;
    }
    return { maps: Object.keys(this.index.maps).length, bytes };
  }

  async _trim(keep) {
    while (this.usage().bytes > STEAM_MAX) {
      const victims = Object.entries(this.index.maps).filter(([n]) => n !== keep).sort((a, b) => a[1].t - b[1].t);
      if (!victims.length) break;
      const [name, rec] = victims[0];
      delete this.index.maps[name];
      const still = new Set([...this.index.pinned, ...Object.values(this.index.maps).flatMap((r) => r.chunks)]);
      for (const sha of rec.chunks) if (!still.has(sha)) await this.store.deleteChunk(sha);
    }
  }

  /** Forget every downloaded map and its content. The map list (manifest) stays. */
  async clear() {
    await this.store.clearChunks();
    this.index = { maps: {}, pinned: [] };
    await this._saveIndex();
  }
}

