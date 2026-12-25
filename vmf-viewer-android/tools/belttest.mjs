// walks onto tr_walkway's launch pad (func_conveyor on a swinging func_door_rotating) with real movement ticks. usage: node belttest.mjs tr_walkway_rc2.bsp
import fs from 'fs';const W=new URL('../assets/web/', import.meta.url).href;const {loadBsp}=await import(W+'bsp.js'),{EntitySystem}=await import(W+'entities.js');const M=await import(W+'movement.js'),{allBrushes}=await import(W+'terrain.js');
const b=fs.readFileSync(process.argv[2]),m=await loadBsp(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),()=>{},{});
const P=M.newPlayer();P.cls=M.CLASSES.find?.(c=>c.id==='soldier')||M.CLASSES[1]||Object.values(M.CLASSES)[1];
const p={x:0,y:0,z:0},v={x:0,y:0,z:0};
const es=new EntitySystem(m,new Proxy({},{get:(t,k)=>k==='push'?(d,s)=>{v.x+=d[0]*s;v.y+=d[1]*s;v.z+=d[2]*s}:()=>{}}));es.start&&es.start();
const near=[...allBrushes(m)].filter(x=>x.max[0]>-1200&&x.min[0]<1200&&x.max[1]>-3500&&x.min[1]<2700);
const env={inWater:()=>false,airAccel:10,trace(a,e0,H,skip,nc){const s=[a[0],a[1],a[2]+H[2]],e=[e0[0],e0[1],e0[2]+H[2]],t={fraction:1,normal:[0,0,1],startSolid:false,allSolid:false};for(const x of near)if(!t.allSolid&&!(nc&&x.k==='clip'))M.clipBoxToBrush(x,s,e,H,t);if(!t.allSolid)es.traceBodies(s,e,H,t,skip);return t}};
const player={center:()=>[p.x,p.y,p.z+M.hullOf(P)[2]],half:()=>M.hullOf(P),onBody:(i)=>es.bodyHit(es.bodies[i],[p.x,p.y,p.z+M.hullOf(P)[2]-2],M.hullOf(P)),setFeet:(q)=>{p.x=q[0];p.y=q[1];p.z=q[2]},sweep:(a,c,skip)=>env.trace(a,c,M.hullOf(P),skip),valid:()=>!env.trace(player.feet(),player.feet(),M.hullOf(P)).startSolid,carry:()=>true,feet:()=>[p.x,p.y,p.z]};
for(let i=0;i<240;i++)es.update(.05,null);
const go=(label,x,y,z,yaw,fwd,n=260)=>{Object.assign(P,M.newPlayer(),{cls:P.cls});Object.assign(p,{x,y,z});v.x=v.y=v.z=0;let top=-1e9,sp=0,air=0,log=[];
 for(let k=0;k<n;k++){es.update(M.TICK,player);if(P.onGround&&M.rideBelt)M.rideBelt(P,es.belt(P.ground));M.baseVelocityTick(P,v);env.baseVel=P.base;M.playerTick(P,p,v,{fwd,side:0,jump:false,duck:false,yaw,pitch:0},env);M.setPush(P,p,es.pushes(player));top=Math.max(top,p.z);sp=Math.max(sp,Math.hypot(v.x,v.y,v.z));if(!P.onGround)air++;if(k%20===0)log.push(`${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}${P.onGround?'g'+P.ground:''}`)}
 console.log(label,'top',(top-z).toFixed(0),'max speed',sp.toFixed(0),'air',(air*M.TICK).toFixed(1)+'s','moved',Math.hypot(p.x-x,p.y-y).toFixed(0),'\n   ',log.slice(0,14).join(' '))};
const st=n=>{const e=es.ents.find(x=>x.name===n);return n+' pos '+e.st.pos.toFixed(2)+' speed '+e.st.speed};
console.log(st('launchpad_mover'),st('launchpad_rot'),es.ents.filter(e=>e.cls==='func_conveyor').map(e=>e.body+':'+e.kv.speed+' '+es.bodies[e.body].kind+' '+es.bodies[e.body].wmin.map(Math.round)+'/'+es.bodies[e.body].wmax.map(Math.round)).join(' | '));
go('off, walk over',0,2100,-440,-90,1);
const T=es.ents.find(x=>x.id===416);es.hurt(T.body,65,'melee',null);for(let i=0;i<80;i++)es.update(.05,null);
console.log(st('launchpad_mover'),es.ents.filter(e=>e.cls==='func_conveyor').map(e=>e.body+':'+e.kv.speed+' '+es.bodies[e.body].wmin.map(Math.round)+'/'+es.bodies[e.body].wmax.map(Math.round)).join(' | '));
for(let i=0;i<3;i++)go('on, walk over',0,2100,-440,-90,1);go('on, dropped on it',0,1890,-420,-90,0);
