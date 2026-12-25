// The memory of the page (its process) four times a second while an official map opens, and when its workers end and the map stands.
// usage: CACHE=<folder> node opentime.cjs <assets/web> <game:map> <any folder>     e.g. csgo:de_dust2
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
  const at = `http://127.0.0.1:${srv.address().port}/`, b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 720, height: 405 }, serviceWorkers: 'block', locale: 'ko-KR' })).newPage(), bad = [];
  p.on('pageerror', (e) => bad.push(e.stack || e.message)); p.on('console', (m) => { if (/warn|error/.test(m.type()) && !/GPU stall|AudioContext/.test(m.text())) bad.push(m.text().slice(0, 800)); });
  await p.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf((t) => (f.name === 'frame' ? setTimeout(() => f(performance.now()), 60) : f(t))); localStorage.setItem('vmfviewer.settings', JSON.stringify({ quality: 'mid', autoFull: false, askDl: false, ambient: 0, keys: false })); });
  await p.goto(at + 'index.html?hosted=' + at + 'r2/'); await p.waitForFunction(() => /개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 }); const {execSync}=require('child_process'),T0=Date.now(),tl=[];const iv=setInterval(()=>{try{tl.push([(Date.now()-T0)/1000,Math.max(...execSync('ps -eo rss,args').toString().split('\n').filter(l=>/type=renderer/.test(l)).map(l=>parseInt(l)))/1024])}catch{}},250);const ms=[];p.on('worker',w=>{ms.push(['worker starts',(Date.now()-T0)/1000]);w.on('close',()=>ms.push(['worker ends',(Date.now()-T0)/1000]))});await p.click('#hostedItem'); await p.evaluate((m) => document.querySelector(`#mapAll [data-map="${m.split(':')[1]||m}"]${m.includes(':')?`[data-game="${m.split(':')[0]}"]`:''}`).click(), map);
  await p.waitForFunction('window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 60000 }); await p.evaluate(() => (document.querySelector('#picker [data-cls="soldier"]') || document.querySelector('#picker [data-cls]')).click());
  await p.waitForFunction(() => { const v = window.__viewer; return Object.keys(v.MARKS.data).length && (v.KNIFE.state || v.ARMS.state); }, null, { timeout: 20000 }).catch(() => bad.push('no marks bundle or no hands'));
  ms.push(['map stands',(Date.now()-T0)/1000]);await p.waitForTimeout(5000);clearInterval(iv);const max=Math.max(...tl.map(x=>x[1]));console.log(map,'peak',Math.round(max),'MB at',tl.find(x=>x[1]===max)[0].toFixed(1),'s; milestones',ms.map(x=>x[0]+' '+x[1].toFixed(1)).join(', '));let last=-9;console.log(tl.filter(x=>x[0]-last>=0.9&&(last=x[0],1)).map(x=>x[0].toFixed(0)+'s:'+Math.round(x[1])).join(' '));await b.close();srv.close();process.exit(0);
});
