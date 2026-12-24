// The sound scripts packed inside the official maps, out of the dedicated server depot, reading only those parts of each map.
// usage: node ambpak.mjs <out folder, one json a map> <folder of entity texts, map.txt>; environment as for ../tf/tfserver.mjs
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const W = new URL('../../assets/web/', new URL('../tf/tfserver.mjs', import.meta.url)), at = (n) => import(new URL(n, W)), need = createRequire(process.env.NODE_PATH ? path.join(process.env.NODE_PATH.split(':')[0], 'x.js') : new URL('../tf/tfserver.mjs', import.meta.url));
const { SteamSession, publicManifest } = await at('steam.js'), { unzipFirst, parseManifest } = await at('steamproto.js'), { readRange } = await at('steamfs.js'), { parseVpkDir } = await at('vpk.js');
const WS = need('ws'), { HttpsProxyAgent } = need('https-proxy-agent');
const [out, pattern] = process.argv.slice(2), re = new RegExp(pattern), APP = 232250, HOST = 'cache1-lax2.steamcontent.com';
const http = async (u) => { for (let i = 0; i < 5; i++) { try { const r = await fetch(u); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch {} await new Promise((r) => setTimeout(r, 400 * (i + 1))); } throw new Error('cannot get ' + u.slice(0, 80)); };
class ProxyWS extends WS { constructor(u) { super(u, { agent: new HttpsProxyAgent(process.env.HTTPS_PROXY) }); } }
const s = new SteamSession({ WebSocket: ProxyWS, http, async cmList() { return ['cmp1-iad1.steamserver.net:443']; } }); await s.connect();
const gid = publicManifest(await s.appInfo(APP), APP), key = await s.depotKey(APP, APP), code = await s.manifestCode(APP, APP, gid);
const m = parseManifest(await unzipFirst(await http(`https://${HOST}/depot/${APP}/manifest/${gid}/5/${code}`)), key);
const chunks = new Map(), store = { getChunk: async (h) => chunks.get(h) || null, putChunk: async (h, d) => { chunks.set(h, d); } }, src = { key, servers: [{ host: HOST }], depot: APP };
const read = (f, a, b) => readRange({ http }, store, src, m.files.get(f), a, b);

const zlib=await import('zlib');const maps=[...m.files.keys()].filter(f=>/^tf\/maps\/[^/]+\.bsp$/.test(f));console.log('maps in depot',maps.length);
const names=fs.readdirSync(pattern).map(f=>f.slice(0,-4)),have=new Set(maps.map(f=>path.basename(f,'.bsp')));console.log('not in depot',names.filter(n=>!have.has(n)).join(' '));
let i=0,done=0;const list=names.filter(n=>have.has(n)&&!fs.existsSync(`${out}/${n}.json`));
const work=async()=>{while(i<list.length){const n=list[i++],f=`tf/maps/${n}.bsp`;try{
 const h=Buffer.from(await read(f,0,1036)),o=h.readInt32LE(8+640),l=h.readInt32LE(12+640),tail=Math.min(l,1<<17);let t=Buffer.from(await read(f,o+l-tail,o+l)),e=t.lastIndexOf(Buffer.from('PK\x05\x06','latin1'));
 const cs=t.readUInt32LE(e+12),co=t.readUInt32LE(e+16),cd=Buffer.from(await read(f,o+co,o+co+cs));const all=[],txt={};
 for(let p=0;p+46<=cd.length&&cd.readUInt32LE(p)===0x02014b50;){const me=cd.readUInt16LE(p+10),z=cd.readUInt32LE(p+20),u=cd.readUInt32LE(p+24),nl=cd.readUInt16LE(p+28),xl=cd.readUInt16LE(p+30),cl=cd.readUInt16LE(p+32),lo=cd.readUInt32LE(p+42),nm=cd.toString('latin1',p+46,p+46+nl).toLowerCase().replace(/\\/g,'/');p+=46+nl+xl+cl;
  if(/^sound\//.test(nm))all.push([nm,u]);
  if(/soundscape.*\.txt$|level_sounds.*\.txt$|game_sounds.*\.txt$/.test(nm)){const d=Buffer.from(await read(f,o+lo,o+lo+30)),s0=o+lo+30+d.readUInt16LE(26)+d.readUInt16LE(28);txt[nm]=[me,u,Buffer.from(await read(f,s0,s0+z)).toString('base64')]}}
 fs.writeFileSync(`${out}/${n}.json`,JSON.stringify({all,txt}));done++;chunks.size>400&&chunks.clear();
}catch(e){console.log('FAIL',n,e.message.slice(0,120))}}};
await Promise.race([Promise.all(Array.from({length:12},work)),new Promise(r=>setTimeout(r,85000))]);console.log('done',done,'left',list.length-done);process.exit(0);
