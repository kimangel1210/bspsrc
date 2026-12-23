const W = new URL('../../assets/web/', import.meta.url).href;
const { SteamSession, publicManifest } = await import(W + 'steam.js');
const { unzipFirst, parseManifest } = await import(W + 'steamproto.js');
import WS from 'ws'; import { HttpsProxyAgent } from 'https-proxy-agent';
const agent = new HttpsProxyAgent(process.env.HTTPS_PROXY);
class PWS extends WS { constructor(u) { super(u, { agent }); } }
const http = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u.slice(0, 60) + ' ' + r.status); return new Uint8Array(await r.arrayBuffer()); };
const s = new SteamSession({ WebSocket: PWS, http, async cmList() { return ['cmp1-iad1.steamserver.net:443']; } }); await s.connect();
for (const app of process.argv.slice(2).map(Number)) {
  try {
    const info = await s.appInfo(app);
    const dep = info.children.find((c) => c.name.toLowerCase() === 'depots');
    const ids = (dep ? dep.children : []).map((c) => c.name).filter((n) => /^\d+$/.test(n));
    for (const d of ids) {
      try {
        const gid = publicManifest(info, +d); if (!gid) continue;
        const key = await s.depotKey(app, +d); const code = await s.manifestCode(app, +d, gid);
        const m = parseManifest(await unzipFirst(await http(`https://cache1-lax2.steamcontent.com/depot/${d}/manifest/${gid}/5/${code}`)), key);
        const hits = [...m.files.keys()].filter((p) => /hl2_textures_\d{3}\.vpk$/i.test(p));
        console.log(app, d, m.files.size, 'files', hits.slice(0, 3).join(' ') || 'no hl2_textures data');
      } catch (e) { console.log(app, d, 'ERR', e.message.slice(0, 80)); }
    }
  } catch (e) { console.log(app, 'ERR', e.message.slice(0, 80)); }
}
s.close(); process.exit(0);
