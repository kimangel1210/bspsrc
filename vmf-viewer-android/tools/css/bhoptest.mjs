// usage: node bhoptest.mjs <map.bsp>   (block maps whose teleports filter on the player's name, e.g. bkz_goldbhop_v2)
// real movement ticks + entity system: hop across naming blocks at several frame rates, and land and stay
import fs from 'fs';const W=new URL('../../assets/web/', import.meta.url).href;const {loadBsp}=await import(W+'bsp.js');const {EntitySystem}=await import(W+'entities.js');const {playerTick,newPlayer,CS_CLASSES,clipBoxToBrush,hullOf}=await import(W+'movement.js');
const b=fs.readFileSync(process.argv[2]);const m=await loadBsp(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),()=>{},{});
const V=()=>({x:0,y:0,z:0,set(a,b,c){this.x=a;this.y=b;this.z=c},copy(o){this.set(o.x,o.y,o.z)}});
for(const fps of [30,60,240]){let tp=0;const es=new EntitySystem(m,new Proxy({teleport:()=>{tp++}},{get:(o,k)=>o[k]||(()=>{})}));
const N=es.ents.filter(e=>e.cls==='trigger_multiple'&&e.outputs.some(o=>/targetname/.test(o.param))),F=es.ents.filter(e=>e.cls==='trigger_teleport'&&e.kv.filtername);
const spots=[];for(const e of N){const q=es.bodies[e.body];const c=[(q.min[0]+q.max[0])/2,(q.min[1]+q.max[1])/2,q.min[2]];if(q.max[0]-q.min[0]<200&&F.some(f=>{const t=es.bodies[f.body];return c[0]>t.min[0]&&c[0]<t.max[0]&&c[1]>t.min[1]&&c[1]<t.max[1]&&Math.abs(t.max[2]-c[2])<2}))spots.push(c)}
const go=(c,mode)=>{es.touching=new Set();es.queue=[];es.player.name='';for(const q of N)q.st.nextTrigger=0;tp=0;const P=newPlayer();P.cls=CS_CLASSES[0];const p=V(),v=V();p.set(c[0]-(mode==='hop'?20:0),c[1],c[2]+24);if(mode==='hop')v.set(250,0,-50);
 const near=m.brushes.filter(x=>(!x.k||x.k==='clip')&&[0,1].every(k=>x.max[k]>c[k]-400&&x.min[k]<c[k]+400)&&x.max[2]>c[2]-300&&x.min[2]<c[2]+300);
 const env={free:true,airAccel:150,baseVel:[0,0,0],inWater:()=>false,trace(a,e0,h){const s=[a[0],a[1],a[2]+h[2]],e=[e0[0],e0[1],e0[2]+h[2]],t={fraction:1,normal:[0,0,1],startSolid:false,allSolid:false};for(const x of near)if(!t.allSolid)clipBoxToBrush(x,s,e,h,t);es.traceBodies(s,e,h,t,null);return t}};
 const pl={center:()=>[p.x,p.y,p.z+hullOf(P)[2]],half:()=>hullOf(P),onBody:()=>false,carry:()=>true};let acc=0,t=0,land=0;
 while(t<(mode==='hop'?.45:1.5)&&!tp){es.update(1/fps,pl);acc+=1/fps;while(acc>=.015){playerTick(P,p,v,{fwd:mode==='move'&&P.onGround?.3:0,side:0,jump:mode==='hop'&&P.onGround,duck:false,yaw:0,pitch:0},env);acc-=.015}t+=1/fps}return tp};
console.log(process.argv[2].split('/').pop(),fps,'fps, blocks',spots.length,'| land and move a little: taken',spots.filter(c=>go(c,'move')).length,'| land and stand dead still: taken',spots.filter(c=>go(c,'still')).length,'| hop off at once: taken',spots.filter(c=>go(c,'hop')).length)}
process.exit(0)
