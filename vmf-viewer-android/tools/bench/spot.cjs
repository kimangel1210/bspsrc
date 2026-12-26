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
  const r=await p.evaluate(async()=>{const v=window.__viewer,{S,renderer}=v;S.mode='fly';window.__go=1;const spots=S.map.spawns.filter((_,i)=>i%4===0).slice(0,8).map(s=>[s.origin[0],s.origin[1],s.origin[2]+60]).concat(S.map.entities.filter(e=>e.cls==='env_soundscape').filter((_,i)=>i%4===0).slice(0,10).map(e=>e.origin));renderer.info.autoReset=false;const calls=[],tris=[],jump=[],F0=()=>window.__f;await new Promise(q=>setTimeout(q,1500));const steady=[];
   for(const q of spots){S.pos.set(q[0],q[1],q[2]-64);S.yaw+=70;let n=window.__f.length;await new Promise(q=>requestAnimationFrame(q));await new Promise(q=>requestAnimationFrame(q));jump.push(Math.max(...window.__f.slice(n)));for(let k=0;k<14;k++){S.yaw+=6;renderer.info.reset();n=window.__f.length;await new Promise(q=>requestAnimationFrame(q));if(window.__f.length>n){steady.push(window.__f.at(-1));calls.push(renderer.info.render.calls);tris.push(renderer.info.render.triangles)}}}
   const q=(a,x)=>a.slice().sort((u,w)=>u-w)[Math.floor((a.length-1)*x)];return {steadyMs:[q(steady,.5),q(steady,.95)].map(x=>+x.toFixed(1)),newPlaceMs:[q(jump,.5),q(jump,1)].map(x=>+x.toFixed(1)),calls:q(calls,.5),kTris:[q(tris,.5),q(tris,.95)].map(x=>Math.round(x/1000))}});
  console.log(map,JSON.stringify(r),JSON.stringify(bad).slice(0,200));await b.close();srv.close();process.exit(0);
});
