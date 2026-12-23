const W = new URL('../../assets/web/', import.meta.url).href;
const { SteamSession, publicManifest } = await import(W + 'steam.js');
const { unzipFirst, parseManifest } = await import(W + 'steamproto.js');
import WS from 'ws'; import { HttpsProxyAgent } from 'https-proxy-agent'; import fs from 'fs';
const agent = new HttpsProxyAgent(process.env.HTTPS_PROXY);
class PWS extends WS { constructor(u) { super(u, { agent }); } }
const http = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return new Uint8Array(await r.arrayBuffer()); };
const net = { WebSocket: PWS, http, async cmList() { return ['cmp1-iad1.steamserver.net:443']; } };
const s = new SteamSession(net); await s.connect();
const app = 232330;
const info = await s.appInfo(app);
for (const depot of [232330, 232335, 232336]) {
  try {
    const gid = publicManifest(info, depot);
    const key = await s.depotKey(app, depot);
    const code = await s.manifestCode(app, depot, gid);
    const raw = await unzipFirst(await http(`https://cache1-lax2.steamcontent.com/depot/${depot}/manifest/${gid}/5/${code}`));
    fs.writeFileSync(`m${depot}.bin`, raw); fs.writeFileSync(`k${depot}.json`, JSON.stringify({ gid, key: Array.from(key) }));
    const m = parseManifest(raw, key);
    const files = [...m.files].map(([name, f]) => ({ name, ...f }));
    console.log('depot', depot, gid, 'files', files.length, (files.reduce((a,f)=>a+Number(f.size||0),0)/1e9).toFixed(2)+'GB');
    for (const f of files) if (/\.vpk$|maps\/[^/]+\.bsp$|gameinfo/i.test(f.name)) console.log('  ', f.name, f.size);
  } catch (e) { console.log('depot', depot, 'ERR', e.message); }
}
s.close(); process.exit(0);
