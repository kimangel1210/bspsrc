// presses every button of a map file and lists what moves because of it. usage: node buttontest.mjs <map.bsp>
import fs from 'fs';const W=new URL('../assets/web/', import.meta.url).href;const {loadBsp}=await import(W+'bsp.js'),{EntitySystem}=await import(W+'entities.js');
const b=fs.readFileSync(process.argv[2]),m=await loadBsp(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),()=>{},{});
const mk=()=>{const es=new EntitySystem(m,new Proxy({},{get:()=>()=>{}}));es.start&&es.start();return es};
const P={feet:[-212,3336,-158],half:[24,24,41],vel:[0,0,0],center:[-212,3336,-117],pos:[-212,3336,-158]};
const step=(es,n)=>{for(let i=0;i<n;i++)es.update(1/20,null)};

const seed=(n)=>{Math.random=()=>{n=(n*1103515245+12345)&0x7fffffff;return n/0x7fffffff}};
const val=(es)=>es.ents.map(e=>{const b=e.body>=0?es.bodies[e.body]:null;return [e.alive,b&&(b.active??1)?1:0,b&&e.st&&e.st.target!==undefined?+(+e.st.target).toFixed(2):0,b&&e.st&&e.st.speed].join()});
const run=(id,sd,how)=>{seed(sd);const es=mk();step(es,200);const e=id==null?null:es.ents.find(x=>x.id===id);if(e){if(how==='use')es.press(e,es.player);else es.hurt(e.body,65,'melee',null)}const v=[];for(let i=0;i<8;i++){step(es,20);v.push(val(es))}return [es,v]};
const cyc=new Set();const base=[];for(const sd of [1,7,99]){const [es,v]=run(null,sd);v.forEach(x=>base.push(x))}
const n=base[0].length,seen=Array.from({length:n},(_,i)=>new Set(base.map(b=>b[i])));
const [es0]=run(null,1);console.log('moves by itself:',es0.ents.filter((e,i)=>seen[i].size>1&&e.body>=0).map(e=>e.name||e.cls).join(' '));
let hit=0,no=[];const by={};
for(const q of es0.ents.filter(e=>e.cls==='func_button')){const ch=new Set();for(const how of ['hit','use']){const [es,v]=run(q.id,1,how);es.ents.forEach((e,i)=>{if(e.id!==q.id&&e.body>=0&&!/^func_button|^trigger|conveyor/.test(e.cls)&&v.some(x=>!seen[i].has(x[i])))ch.add(e.cls.replace('func_','')+':'+(e.name||e.id))});if(ch.size)break}
 if(ch.size){hit++;(by[[...ch].slice(0,8).join(' ')]??=[]).push(q.name||q.id)}else no.push(q.name||q.id)}
console.log('buttons that change the map',hit);for(const k in by)console.log(by[k].length,'x',k,'   <=',by[k].slice(0,4).join(','));
