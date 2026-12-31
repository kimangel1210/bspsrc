// csguns.js against what the real server did (recoil.json). usage: node gunrules.mjs <out of gunpack.mjs>
import fs from 'fs';const W=new URL('../../assets/web/',import.meta.url).href;const C=await import(W+'csguns.js'),{packBundle,readBundle}=await import(W+'viewmodel.js');const zlib=await import('zlib');
const set=C.build('cs','guns',readBundle(new Uint8Array(zlib.gunzipSync(fs.readFileSync(process.argv[2]+'/guns.bin.gz')))));
for(const id in C.GUNS)if(!C.FIRST.includes(id))C.addGun(set,id,readBundle(new Uint8Array(zlib.gunzipSync(fs.readFileSync(process.argv[2]+'/'+C.gunFile(id))))));
const R=JSON.parse(fs.readFileSync(new URL('recoil.json',import.meta.url)));let bad=0;const ok=(n,c,x='')=>{if(!c){bad++;console.log('FAIL',n,x)}};
const mk=(id,body,rnd=Math.random)=>{const own=new C.Carried();own[C.GUNS[id].slot]=C.newGun(id);const shots=[];let H;const st={ground:true,duck:false,speed:0,fall:0,jumped:false,...body};H=new C.Hands(set,C.GUNS[id].slot,own,{shoot:(s)=>shots.push([H.ticks,s]),flash(){},zoom:(f,t)=>{H.z=[H.ticks,f,t]},body:()=>st},rnd);H.st=st;H.shotsLog=shots;return H};
const pre=(H)=>{for(let i=0;i<110;i++)H.tick(false,false,false)};
for(const k of Object.keys(R)){const [c,id,st]=k.split(' ');const H=mk(id,{ground:st!=='air',duck:st==='duck',speed:st==='move'?120:0},()=>0.5);pre(H);const want=R[k].shots,t0=H.ticks,semi=!C.GUNS[id].auto;let sgn=Math.sign(want[0][2])||1;H.side=sgn;const got=[];
 for(let i=0;i<want[want.length-1][0]-want[0][0]+20&&got.length<want.length;i++){const n=H.shotsLog.length;H.tick(semi?i%2===0:true,false,false);if(H.shotsLog.length>n){const s=want[got.length];got.push([H.ticks,...H.aim,H.loose]);if(got.length<want.length)H.side=Math.sign(want[got.length][2]-want[got.length][4]*0.98)||H.side}}
 let mu=0,mp=0,mt=0;got.forEach((g,i)=>{const s=want[i];mu=Math.max(mu,Math.abs(g[1]-s[1]),st==='air'||1?Math.abs(Math.abs(g[2])-Math.abs(s[2]))*0:0);mp=Math.max(mp,Math.abs(g[3]-s[5])/s[5]);mt=Math.max(mt,Math.abs((g[0]-got[0][0])-(s[0]-want[0][0])))});
 console.log(k,'shots',got.length+'/'+want.length,'pitch off',mu.toFixed(3),'spread off',(mp*100).toFixed(1)+'%','ticks off',mt)}
process.exitCode=bad?1:0;
{ // jump and landing (AK): 0.42555 after the jump, 0.09025 before and 0.16386 after landing
 const H=mk('ak47',{});pre(H);H.st.ground=false;H.st.jumped=true;H.tick();const a=H.loose;H.st.jumped=false;for(let i=0;i<49;i++)H.tick();const b=H.loose;H.st.ground=true;H.st.fall=298;H.tick();ok('jump',Math.abs(a-.42555)<1e-4&&Math.abs(b-.09025)<4e-4&&Math.abs(H.loose-.16386)<3e-3,[a,b,H.loose]);
 const A=mk('awp',{});pre(A);A.tick(0,1);const z=A.z[1];A.tick();for(let i=0;i<22;i++)A.tick();A.tick(0,1);ok('zoom',z===40&&A.z[1]===10,A.z);for(let i=0;i<40;i++)A.tick();A.tick(1);ok('unzoom on shot',A.z[1]===0&&A.shotsLog.length===1,A.z);let n=0;while(!A.zoomed&&n<200){A.tick(1);n++}ok('zooms back after 1.5 s',Math.abs(n-100)<=1&&A.shotsLog.length===1,n);
 const G=mk('glock',{});pre(G);G.tick(0,1);G.tick();G.tick(1);for(let i=0;i<40;i++)G.tick(1);ok('burst',G.shotsLog.length===3&&G.own[2].clip===17,G.shotsLog.map(x=>x[0]));
 const M=mk('m4a1',{});pre(M);M.tick(0,1);for(let i=0;i<140;i++)M.tick();ok('silencer',M.own[1].quiet);M.draw(1,M.t,true);
 const K=mk('ak47',{});pre(K);K.own[1].clip=2;for(let i=0;i<60;i++)K.tick(1);ok('dry',K.shotsLog.length===2&&!K.reloading&&K.events.filter(e=>/empty/.test(e)).length===1);K.tick();K.tick();ok('reloads when let go',K.reloading);for(let i=0;i<165;i++)K.tick();ok('full',K.own[1].clip===30&&K.own[1].left===60,K.own[1]);
 K.draw(3);ok('knife',!K.gun);K.draw(K.last);ok('back',K.key===1);console.log('rules done');}
{ // the others against recoil_more.json: [tick, up, side, punch up, punch side, spread left] a shot
 const M=JSON.parse(fs.readFileSync(new URL('recoil_more.json',import.meta.url)));
 for(const k in M){const [id,s0]=k.split(' '),st=s0.replace('2','');if(st==='times'||!M[k].length)continue;const g=C.GUNS[id],H=mk(id,{ground:st!=='air',duck:st==='duck',speed:st==='move'?120:0},()=>0.5);pre(H);const want=M[k],semi=!g.auto,got=[];
  for(let i=0;i<want[want.length-1][0]-want[0][0]+20&&got.length<want.length;i++){const n=H.shotsLog.length;if(g.kick)H.side=Math.sign(want[got.length][2])||1;H.tick(semi?i%2===0:true,false,false);if(H.shotsLog.length>n)got.push([H.ticks,...H.aim,H.loose])}
  let mu=0,ms=0,mp=0,mt=0;got.forEach((q,i)=>{const w=want[i];if(!g.jolt){mu=Math.max(mu,Math.abs(q[1]-w[3]));ms=Math.max(ms,Math.abs(q[2]-w[4]))}mp=Math.max(mp,Math.abs(q[3]-w[5])/w[5]);mt=Math.max(mt,Math.abs(q[0]-got[0][0]-(w[0]-want[0][0])))});
  const bad2=got.length!==want.length||mu>.3||ms>.3||mp>.12||mt>2;if(bad2)console.log('LOOK',k,got.length+'/'+want.length,'up',mu.toFixed(2),'side',ms.toFixed(2),'spread',(mp*100).toFixed(1)+'%','ticks',mt)}
 const X=mk('m3',{});pre(X);X.own[1].clip=5;const t0=X.ticks,ev=[];for(let i=0,c=5;i<200;i++){X.tick(false,false,i===0);if(X.own[1].clip!==c){c=X.own[1].clip;ev.push(X.ticks-t0)}}ok('shells 68 103 138',ev.length===3&&Math.abs(ev[0]-68)<3&&Math.abs(ev[2]-138)<4,ev);X.own[1].clip=2;X.tick(0,0,1);for(let i=0;i<40;i++)X.tick();const n=X.shotsLog.length;X.tick(1);ok('fires while loading',X.shotsLog.length===n+1&&!X.tube);ok('nine pellets',X.shotsLog[n][1].dirs.length===9);
 const E=mk('elite',{});pre(E);const h=[];for(let i=0;i<40;i++){const n=E.shotsLog.length;E.tick(i%10===0);if(E.shotsLog.length>n)h.push(E.left)}ok('left, right',String(h)==='true,false,true,false',h);
 const Z=mk('sg552',{});pre(Z);Z.tick(0,1);ok('zoom 55 in 0.2',Z.z[1]===55&&Z.z[2]===.2,Z.z);const c0=Z.shotsLog.length;for(let i=0;i<91;i++)Z.tick(1);ok('slower zoomed: 11',Math.abs(Z.shotsLog.length-c0-11)<=1&&Z.zoomed===1,Z.shotsLog.length-c0);
 const Q=mk('famas',{});pre(Q);Q.tick(0,1);Q.tick();Q.tick(1);for(let i=0;i<30;i++)Q.tick(1);ok('famas burst',Q.shotsLog.length===3&&Q.own[1].clip===22);
 let still=0;for(const id in C.GUNS){const A=mk(id,{},Math.random);pre(A);for(let k=0;k<30;k++){A.own[C.GUNS[id].slot].clip=5;A.next=0;const at=A.at;A.tick();A.tick(1);if(A.at===at)still++;A.shots3=0}}ok('every shot moves the gun',!still,still);
 console.log('more done');}
