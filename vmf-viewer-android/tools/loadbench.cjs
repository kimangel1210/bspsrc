// What opening an official map costs: megabytes of game files, seconds in the worker and on the page, texture bytes, and the memory
// the browser's page and graphics processes really hold (the graphics are drawn by the processor here, so textures count as memory).
// usage: CACHE=<folder kept between runs> node loadbench.cjs <assets/web> <map,map,...> [quality: high]    S3TC=0: as on a phone without it    BUCKET=<folder>: read first
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { execFile, execSync } = require('child_process');
const [root, maps, quality = 'high'] = process.argv.slice(2), C = (process.env.CACHE || '/tmp') + '/', R2 = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/', types = { '.js': 'text/javascript', '.html': 'text/html' };
let net = 0;
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0], cf = C + (u + '_' + (q.headers.range || 'all')).replace(/[^\w.-]/g, '_');
  if (u.startsWith('/r2/')) {
    const own = process.env.BUCKET && path.join(process.env.BUCKET, u.slice(4)); // files not uploaded yet
    if (own && fs.existsSync(own)) { const m = /(\d+)-(\d+)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, n = m ? +m[2] - a + 1 : fs.statSync(own).size, d = Buffer.alloc(n), h = fs.openSync(own, 'r'); fs.readSync(h, d, 0, n, a); fs.closeSync(h); net += n; r.writeHead(m ? 206 : 200); return void r.end(d); }
    const send = () => { const d = fs.readFileSync(cf); net += d.length; r.writeHead(q.headers.range ? 206 : 200); r.end(d); };
    if (fs.existsSync(cf)) return send();
    return void execFile('curl', ['-sS', '-w', '%{stderr}%{http_code}', ...(q.headers.range ? ['-r', q.headers.range.slice(6)] : []), R2 + u.slice(4)], { encoding: 'buffer', maxBuffer: 1 << 30 }, (e, o, x) => { const c = +String(x).slice(-3) || 502; if (c < 300) { fs.writeFileSync(cf, o); send(); } else { r.writeHead(c); r.end(); } });
  }
  fs.readFile(path.join(root, u), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(u)] || 'application/octet-stream' }); r.end(d); });
});
// memory of the browser's processes by kind, MB
const mem = () => { const o = {}; for (const l of execSync('ps -eo pid,ppid,rss,args').toString().split('\n')) { const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(l); if (!m || !/chrom|headless/.test(m[4])) continue; const k = (/--type=([\w-]+)/.exec(m[4]) || [, 'browser'])[1]; if (/renderer|gpu/.test(k)) o[k] = Math.round((o[k] || 0) + m[3] / 1024); } return o; };
srv.listen(0, async () => {
  for (const map of maps.split(',')) {
    net = 0; const at = `http://127.0.0.1:${srv.address().port}/`, b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 640, height: 360 }, serviceWorkers: 'block', locale: 'ko-KR' })).newPage(), bad = [];
    p.on('pageerror', (e) => bad.push(e.message)); p.on('console', (m) => { if (/warn|error/.test(m.type()) && !/GPU stall|AudioContext/.test(m.text())) bad.push(m.text().slice(0, 300)); });
    await p.addInitScript(([quality, s3tc]) => {
      if (!s3tc) { const g = WebGL2RenderingContext.prototype, x = g.getExtension, l = g.getSupportedExtensions; g.getExtension = function (n) { return /s3tc/.test(n) ? null : x.call(this, n); }; g.getSupportedExtensions = function () { return l.call(this).filter((n) => !/s3tc/.test(n)); }; }
      const W = window.Worker; window.Worker = class extends W { constructor(...a) { super(...a); this.addEventListener('message', (e) => { if (e.data && e.data.type === 'done') window.__t = { ...window.__t, worker: performance.now() - window.__t.start }; }); } postMessage(m, t) { if (m && m.buffer) window.__t = { start: performance.now() }; super.postMessage(m, t); } };
      const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf((t) => (f.name === 'frame' ? setTimeout(() => f(performance.now()), 60) : f(t)));
      localStorage.setItem('vmfviewer.settings', JSON.stringify({ quality, autoFull: false, askDl: false, ambient: 0, keys: false, music: 0 }));
    }, [quality, process.env.S3TC !== '0']);
    await p.goto(at + 'index.html?hosted=' + at + 'r2/'); await p.waitForFunction(() => /개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 }); const before = mem();
    await p.click('#hostedItem'); await p.evaluate((m) => document.querySelector(`#mapAll [data-map="${m}"]`).click(), map); await p.waitForTimeout(300); await p.evaluate(() => { const x = [...document.querySelectorAll('#dlPop button')].find((y) => /받|열/.test(y.textContent)); if (x && x.offsetParent) x.click(); });
    await p.waitForFunction('window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 110000 });
    const page = await p.evaluate(async () => { const r = window.__viewer.renderer, t0 = performance.now(), scene = window.__viewer.scene; // every texture up now, whatever is in view
      const seen = new Set(); scene.traverse((o) => { const ms = o.material ? [].concat(o.material) : []; for (const m of ms) for (const u of Object.values(m.uniforms || {})) if (u.value && u.value.isTexture && u.value.image && !u.value.isRenderTargetTexture && !seen.has(u.value)) { seen.add(u.value); if (!u.value.isCubeTexture) r.initTexture(u.value); } }); r.getContext().finish(); return { upload: performance.now() - t0, seen: seen.size, after: window.__t.worker }; });
    await p.waitForTimeout(2500); await p.evaluate(() => window.gc && window.gc()); const m = mem();
    const tex = await p.evaluate(() => { const T = window.__viewer.S.map.textures; const size = (t) => (t.mips ? t.mips.reduce((a, x) => a + x.data.length, 0) : Math.round(t.w * t.h * 4 * 4 / 3)); return { n: T.length, packed: T.filter((t) => t.mips).length, MB: +(T.reduce((a, t) => a + size(t), 0) / 1e6).toFixed(0) }; });
    console.log(JSON.stringify({ map, netMB: +(net / 1e6).toFixed(1), workerS: +(page.after / 1000).toFixed(2), uploadS: +(page.upload / 1000).toFixed(2), textures: tex, pageMB: m.renderer - (before.renderer || 0), gpuMB: (m['gpu-process'] || 0) - (before['gpu-process'] || 0), errors: bad }));
    await b.close();
  }
  srv.close(); process.exit(0);
});
