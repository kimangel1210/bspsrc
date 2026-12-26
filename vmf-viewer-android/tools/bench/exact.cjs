// Strikes what is around the spawn (or a loose prop, by part of its model's name) with the melee weapon and prints the marks and sounds; pictures of each.
// OVER=<folder with marks.bin.gz, css/marks.bin.gz> uses bundles that are not in the bucket yet.
// usage: CACHE=<folder> node marktest.cjs <web folder> <map> <picture folder> [prop name part]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const [root, map, out, prop] = process.argv.slice(2), R2 = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/', C = (process.env.CACHE || '/tmp') + '/', types = { '.js': 'text/javascript', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0], cf = C + (u + '_' + (q.headers.range || 'all')).replace(/[^\w.-]/g, '_');
  if (u.startsWith('/r2/')) {
    const ov = process.env.OVER && path.join(process.env.OVER, u.slice(4)); if (ov && fs.existsSync(ov) && q.headers.range) { const [x, y] = q.headers.range.slice(6).split('-').map(Number), f = fs.openSync(ov), b = Buffer.alloc(y - x + 1); fs.readSync(f, b, 0, b.length, x); fs.closeSync(f); r.writeHead(206); return void r.end(b); } if (ov && !q.headers.range && fs.existsSync(ov)) { r.writeHead(200); return void r.end(fs.readFileSync(ov)); }
    const send = () => { r.writeHead(q.headers.range ? 206 : 200); r.end(fs.readFileSync(cf)); }; if (fs.existsSync(cf)) return send();
    return void execFile('curl', ['-sSf', ...(q.headers.range ? ['-r', q.headers.range.slice(6)] : []), R2 + u.slice(4)], { encoding: 'buffer', maxBuffer: 1 << 30 }, (e, o) => { if (!e) { fs.writeFileSync(cf, o); send(); } else { r.writeHead(404); r.end(); } });
  }
  fs.readFile(path.join(root, u), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(u)] || 'application/octet-stream' }); r.end(d); });
});
srv.listen(0, async () => {
  const at = `http://127.0.0.1:${srv.address().port}/`, b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 200, height: 112 }, serviceWorkers: 'block', locale: 'ko-KR' })).newPage(), bad = [];
  p.on('pageerror', (e) => bad.push(e.stack || e.message)); p.on('console', (m) => { if (/warn|error/.test(m.type()) && !/GPU stall|AudioContext/.test(m.text())) bad.push(m.text().slice(0, 800)); });
  await p.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.__f=[];window.requestAnimationFrame=(f)=>raf((t)=>{if(f.name==='frame'&&!window.__go)return setTimeout(()=>f(performance.now()),900);const a=performance.now();f(t);if(f.name==='frame')window.__f.push(performance.now()-a)}); localStorage.setItem('vmfviewer.settings', JSON.stringify({ quality: 'mid', autoFull: false, askDl: false, ambient: 0, keys: false })); });
  await p.goto(at + 'index.html?hosted=' + at + 'r2/'); await p.waitForFunction(() => /개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 }); await p.click('#hostedItem'); await p.evaluate((m) => document.querySelector(`#mapAll [data-map="${m.split(':')[1]||m}"]${m.includes(':')?`[data-game="${m.split(':')[0]}"]`:''}`).click(), map);
  await p.waitForFunction('window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 60000 }); await p.evaluate(() => (document.querySelector('#picker [data-cls="soldier"]') || document.querySelector('#picker [data-cls]')).click());
  await p.waitForFunction(() => { const v = window.__viewer; return Object.keys(v.MARKS.data).length && (v.KNIFE.state || v.ARMS.state); }, null, { timeout: 20000 }).catch(() => bad.push('no marks bundle or no hands'));
  await p.setViewportSize({width:200,height:112});await p.waitForTimeout(4000);
  const r=await p.evaluate(async()=>{const v=window.__viewer,{S,renderer,scene,camera}=v;S.mode='fly';window.__go=1;const spots=S.map.spawns.filter((_,i)=>i%4===0).slice(0,8).map(s=>[s.origin[0],s.origin[1],s.origin[2]+60]).concat(S.map.entities.filter(e=>e.cls==='env_soundscape').filter((_,i)=>i%4===0).slice(0,10).map(e=>e.origin));const W=320,H=180,gl=renderer.getContext();let shots=0,off=0,worst=0,ra=[0,0];const grab=()=>{renderer.setRenderTarget(null);renderer.render(scene,camera);const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,b=new Uint8Array(w*h*4);gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,b);return b};
   for(const q of spots)for(const yaw of [0,100,200,300]){S.pos.set(q[0],q[1],q[2]-64);S.yaw=yaw;S.pitch=yaw===200?35:0;for(let k=0;k<3;k++)await new Promise(q=>requestAnimationFrame(q));await new Promise(q=>setTimeout(q,30));const a=grab();const t0=renderer.info.render.triangles;const M=S.pvsMeshes.filter(m=>m.isBatchedMesh),keep=M.map(m=>[m._multiDrawStarts.slice(),m._multiDrawCounts.slice(),m._multiDrawCount,m.visible]);
    for(const m of M){const P=m.userData.pvs;let n=0;for(let r=0;r<P.sig.length;r++){if(P.sig[r]>=0&&S.pvsSeen&&!S.pvsSeen[P.sig[r]])continue;m._multiDrawStarts[n]=P.start[r]*P.bytes;m._multiDrawCounts[n++]=P.count[r]}m._multiDrawCount=n;m.visible=n>0}
    const b=grab(),t1=renderer.info.render.triangles;M.forEach((m,k)=>{m._multiDrawStarts.set(keep[k][0]);m._multiDrawCounts.set(keep[k][1]);m._multiDrawCount=keep[k][2];m.visible=keep[k][3]});let d=0;for(let k=0;k<a.length;k++){const x=Math.abs(a[k]-b[k]);if(x>2)d++;if(x>worst)worst=x}if(d)off++;shots++;ra[0]+=t0;ra[1]+=t1}
   return {lit:grab().filter(x=>x>20).length>1000,multi:S.pvsMeshes[0].isBatchedMesh===true,shots,different:off,worst,kTrisNow:Math.round(ra[0]/shots/1000),kTrisAll:Math.round(ra[1]/shots/1000)}});
  console.log(map,JSON.stringify(r),JSON.stringify(bad).slice(0,200));await b.close();srv.close();process.exit(0);
});
