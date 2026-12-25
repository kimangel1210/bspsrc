// Strafing against a wall by the viewer's own TF2 movement: speed gained by view angle and keys. usage: node wallstrafe.mjs
const M=await import(new URL('../../assets/web/movement.js',import.meta.url));
const box=(mn,mx)=>({min:mn,max:mx,planes:[0,1,2].flatMap(k=>{const a=[0,0,0],b=[0,0,0];a[k]=1;b[k]=-1;return[{n:a,d:mx[k]},{n:b,d:-mn[k]}]})});
const V=(x,y,z)=>({x,y,z,set(a,b,c){this.x=a;this.y=b;this.z=c;return this},copy(o){return this.set(o.x,o.y,o.z)},length(){return Math.hypot(this.x,this.y,this.z)}});
export function run({walls,yaw,keys,vel=[0,0,0],ticks=66,turn=0,every=11}){const env={trace(a,b,h){const s=[a[0],a[1],a[2]+h[2]],e=[b[0],b[1],b[2]+h[2]],tr={fraction:1,normal:[0,0,1],startSolid:false,allSolid:false};for(const br of walls)M.clipBoxToBrush(br,s,e,h,tr);return tr},inWater:()=>false,baseVel:null};
 const P={...M.newPlayer(),cls:M.CLASSES.find(c=>c.id==='soldier')};P.onGround=false;const pos=V(0,24.1,20000),v=V(...vel),out=[];
 for(let i=0;i<ticks;i++){M.playerTick(P,pos,v,{fwd:keys.includes('W')?1:0,side:(keys.includes('D')?1:0)-(keys.includes('A')?1:0),jump:false,duck:true,yaw:yaw+turn*i,pitch:0},env);if(i%every===every-1)out.push(`${v.x.toFixed(0)}`+(Math.abs(v.y)>1?`(y${v.y.toFixed(0)})`:''));}return out.join(' ');}
const wall=[box([-99999,-64,-99999],[99999,0,99999])]; // a wall at y=0, the player at its +y side; facing it is yaw -90, +x is to the left of that
// wall straight ahead = yaw -90; +x = left when facing it; a = degrees the view is turned left of the wall's straight
const r=(a,keys,o={})=>run({walls:wall,yaw:-90+a,keys,ticks:132,every:33,...o});
console.log('rest, at wall, every 0.5s (+ = left)');
for(const a of [35,40,43,45,47,50,55])console.log(' view',a,'left: W+D',r(a,'WD'),'| W+A',r(a,'WA'),'| W',r(a,'W'));
for(const a of [-40,-50])console.log(' view',-a,'right: W+A',r(a,'WA'));
console.log('going +200 left, view 50 left W+D -> view 40 left W+D:',r(40,'WD',{vel:[200,0,0],every:11}));
console.log('going +200 left, view 50 left, switch to W+A:',r(50,'WA',{vel:[200,0,0],every:11}));
console.log('no wall, going 600 along +x (yaw 0). fixed view, 0.5 s:');
for(const [y,k] of [[0,'WA'],[45,'WA'],[60,'WA'],[75,'WA'],[-45,'WD'],[-75,'WD']]){const s=run({walls:[],yaw:y,keys:k,vel:[600,0,0],ticks:33,every:11});console.log('  view',y,k,s)}
