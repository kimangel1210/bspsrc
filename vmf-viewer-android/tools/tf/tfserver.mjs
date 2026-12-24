// Game files out of Valve's public TF2 dedicated server depot (app 232250, anonymous): models, materials, scripts, maps.
// Textures and sounds are not in it (tf2_textures, tf2_sound_misc hold only a directory).
// usage: node tfserver.mjs <out folder> '<regex on the path>'   e.g. '^models/weapons/c_models/c_bat\.'
// Another game's server: app id and VPKs after it, e.g. 232330 cstrike/cstrike_pak (Counter-Strike: Source: textures and sounds are in it too).
// Loose files come under their depot path (tf/...), files in the VPKs under their game path. Needs ws and
// https-proxy-agent (NODE_PATH), and NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt.
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const W = new URL('../../assets/web/', import.meta.url), at = (n) => import(new URL(n, W)), need = createRequire(process.env.NODE_PATH ? path.join(process.env.NODE_PATH.split(':')[0], 'x.js') : import.meta.url);
const { SteamSession, publicManifest } = await at('steam.js'), { unzipFirst, parseManifest } = await at('steamproto.js'), { readRange } = await at('steamfs.js'), { parseVpkDir } = await at('vpk.js');
const WS = need('ws'), { HttpsProxyAgent } = need('https-proxy-agent');
const [out, pattern, app = '232250', vpks = 'tf/tf2_misc,hl2/hl2_misc'] = process.argv.slice(2), re = new RegExp(pattern), APP = +app, HOST = 'cache1-lax2.steamcontent.com';
const http = async (u) => { for (let i = 0; i < 5; i++) { try { const r = await fetch(u); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch {} await new Promise((r) => setTimeout(r, 400 * (i + 1))); } throw new Error('cannot get ' + u.slice(0, 80)); };
class ProxyWS extends WS { constructor(u) { super(u, { agent: new HttpsProxyAgent(process.env.HTTPS_PROXY) }); } }
const s = new SteamSession({ WebSocket: ProxyWS, http, async cmList() { return ['cmp1-iad1.steamserver.net:443']; } }); await s.connect();
const gid = publicManifest(await s.appInfo(APP), APP), key = await s.depotKey(APP, APP), code = await s.manifestCode(APP, APP, gid);
const m = parseManifest(await unzipFirst(await http(`https://${HOST}/depot/${APP}/manifest/${gid}/5/${code}`)), key);
const chunks = new Map(), store = { getChunk: async (h) => chunks.get(h) || null, putChunk: async (h, d) => { chunks.set(h, d); } }, src = { key, servers: [{ host: HOST }], depot: APP };
const read = (f, a, b) => readRange({ http }, store, src, m.files.get(f), a, b);
const put = (p, b) => { const f = path.join(out, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); };
let loose = 0;
for (const f of m.files.keys()) if (re.test(f) && !/\.vpk$/.test(f)) { put(f, await read(f, 0, m.files.get(f).size)); loose++; }
console.log('loose', loose);
const seen = new Set(); // TF2's own file wins over the hl2 one of the same path
for (const v of vpks.split(',')) {
  const d = await read(v + '_dir.vpk', 0, m.files.get(v + '_dir.vpk').size), tree = parseVpkDir(d.buffer.slice(d.byteOffset, d.byteOffset + d.length));
  const list = [...tree].filter(([p]) => re.test(p) && !seen.has(p)).sort((a, b) => a[1].archive - b[1].archive || a[1].offset - b[1].offset); let i = 0;
  const work = async () => { while (i < list.length) { const [p, e] = list[i++], b = e.length ? await read(`${v}_${String(e.archive).padStart(3, '0')}.vpk`, e.offset, e.offset + e.length) : new Uint8Array(0); put(p, e.preload ? Buffer.concat([Buffer.from(e.preload), Buffer.from(b)]) : b); seen.add(p); } };
  await Promise.all(Array.from({ length: 12 }, work)); console.log(v, list.length);
}
s.close(); process.exit(0);
