// Reads only the entity lump of every hosted map (stops each download there; about 40 s for all 264) into <out>/ents/.
// First: for d in "" css/: curl <bucket>${d}index.json.gz | gzip -dc > <out>/ix_${d%/}.json (ix_.json, ix_css.json), mkdir <out>/ents
// usage: NODE_USE_ENV_PROXY=1 node mapscan.mjs <abs. assets/web> <out> [lanes 8] [max seconds 80] [only the first n]
import fs from 'fs'; import zlib from 'zlib';
const W=process.argv[2],S=process.argv[3],LIM=+process.argv[4]||8, MAXS=+process.argv[5]||80;
const {isValveLzma,decodeValveLzma}=await import(W+'/lzma.js');const B='https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/';
const list=[];for(const [f,d] of [['ix_','' ],['ix_css','css/']])for(const [n,v] of Object.entries(JSON.parse(fs.readFileSync(`${S}/${f}.json`)).maps))list.push([d,n,v.z]);
for(const n of ['surf_utopia_v3','bhop_arcane_v1','bkz_goldbhop_v2'])list.push(['community/',n,0]);
const todo=list.filter(([d,n])=>!fs.existsSync(`${S}/ents/${d.replace('/','_')}${n}.txt`)).slice(0,+process.argv[6]||1e9);const t0=Date.now();let used=0,ok=0,bad=[];
async function one([d,n]){const ac=new AbortController();const r=await fetch(`${B}${d}maps/${n}.bsp.gz`,{signal:ac.signal});if(!r.ok)throw new Error('HTTP '+r.status);
 const gz=zlib.createGunzip();let parts=[],len=0,need=16,ofs=0,L=0;const done=new Promise((res,rej)=>{gz.on('error',rej);gz.on('end',()=>rej(new Error('short')));gz.on('data',c=>{parts.push(c);len+=c.length;if(len<need)return;if(!L){const h=Buffer.concat(parts);parts=[h];ofs=h.readInt32LE(8);L=h.readInt32LE(12);need=ofs+L;}if(len>=need){res(Buffer.concat(parts).subarray(ofs,ofs+L));}})});done.catch(()=>{});
 const rd=r.body.getReader();let got=0,stop=false;done.then(()=>{stop=true},()=>{stop=true});
 while(!stop){const {done:e,value}=await rd.read();if(e){gz.end();break}got+=value.length;if(!gz.write(value))await Promise.race([new Promise(z=>gz.once('drain',z)),done.catch(()=>{})])}
 let lump=await done;ac.abort();used+=got;if(isValveLzma(lump,0))lump=Buffer.from(decodeValveLzma(new Uint8Array(lump),0));
 fs.writeFileSync(`${S}/ents/${d.replace('/','_')}${n}.txt`,Buffer.from(lump).toString('latin1'));ok++;return[n,(got/2**20).toFixed(1),(ofs/2**20).toFixed(1)]}
await Promise.all(Array.from({length:LIM},async()=>{while(todo.length&&Date.now()-t0<MAXS*1000){const j=todo.shift();try{const r=await one(j);if(process.argv[6])console.log(...r)}catch(e){bad.push(j[1]+': '+e.message)}}}));
console.log('ok',ok,'left',todo.length,'MB',(used/2**20).toFixed(0),'s',((Date.now()-t0)/1000).toFixed(0),bad.slice(0,5));process.exit(0);
