// Counts, over what mapscan.mjs saved, the support.js warnings, and the classes and inputs whose names are nowhere in the
// code (a regex like /^prop_/ still covers some of those: check before believing it).
// usage: node mapstat.mjs <abs. assets/web> <out>
import fs from 'fs';const W=process.argv[2],S=process.argv[3];
globalThis.location={search:'?lang=ko'};globalThis.document={};
const {parseKeyValues,makeEntity}=await import(W+'/vmf.js'),{missingFeatures}=await import(W+'/support.js');
const src=['entities.js','app.js','bsp.js','vmf.js','movement.js'].map(f=>fs.readFileSync(W+'/'+f,'utf8')).join('\n').toLowerCase();
const feat={},cls={},inp={};let n=0;
for(const f of fs.readdirSync(S+'/ents')){n++;const ents=parseKeyValues(fs.readFileSync(`${S}/ents/${f}`,'latin1').replace(/\0+$/,'')).children.map((x,i)=>makeEntity(i,x.kv,x.pairs));const m=f.replace('.txt','');
 for(const x of missingFeatures({entities:ents}))(feat[x]??=[]).push(m);
 for(const c of new Set(ents.map(e=>e.cls)))if(!src.includes(c))(cls[c]??=[]).push(m);
 for(const i of new Set(ents.flatMap(e=>(e.outputs||[]).map(o=>o.input))))if(i&&!src.includes("'"+i+"'")&&!src.includes(i+':')&&!src.includes('"'+i+'"')&&!src.includes(i+'('))(inp[i]??=[]).push(m)}
const show=(t,o,k,ex)=>{console.log('\n##',t);for(const [a,b] of Object.entries(o).sort((x,y)=>y[1].length-x[1].length).slice(0,k))console.log(String(b.length).padStart(4),a,'—',b.slice(0,ex).join(', '))};
console.log('maps',n);show('경고 기능',feat,30,7);show('코드에 이름이 없는 클래스',cls,45,3);show('코드에 없는 입력',inp,40,3);
