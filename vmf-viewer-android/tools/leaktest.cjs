// What stays on the graphics card when one map after another is opened in the same page: every texture made for an earlier map
// that is still there, by size and by the function that made it. Things made once and shared show up too, but do not grow.
// usage: CACHE=<folder kept between runs> node leaktest.cjs <assets/web> <map,map,...>    e.g. koth_viaduct,cp_badlands,koth_viaduct
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const [root, maps] = process.argv.slice(2), C = (process.env.CACHE || '/tmp') + '/', R2 = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/', types = { '.js': 'text/javascript', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0], cf = C + (u + '_' + (q.headers.range || 'all')).replace(/[^\w.-]/g, '_');
  if (u.startsWith('/r2/')) {
    const send = () => { r.writeHead(q.headers.range ? 206 : 200); r.end(fs.readFileSync(cf)); };
    if (fs.existsSync(cf)) return send();
    return void execFile('curl', ['-sS', '-w', '%{stderr}%{http_code}', ...(q.headers.range ? ['-r', q.headers.range.slice(6)] : []), R2 + u.slice(4)], { encoding: 'buffer', maxBuffer: 1 << 30 }, (e, o, x) => { const c = +String(x).slice(-3) || 502; if (c < 300) { fs.writeFileSync(cf, o); send(); } else { r.writeHead(c); r.end(); } });
  }
  fs.readFile(path.join(root, u), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(u)] || 'application/octet-stream' }); r.end(d); });
});
srv.listen(0, async () => {
  const at = `http://127.0.0.1:${srv.address().port}/`, b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 640, height: 360 }, serviceWorkers: 'block', locale: 'ko-KR' })).newPage(), bad = [];
  p.on('pageerror', (e) => bad.push(e.message));
  await p.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf((t) => (f.name === 'frame' ? setTimeout(() => f(performance.now()), 60) : f(t)));
    localStorage.setItem('vmfviewer.settings', JSON.stringify({ quality: 'high', autoFull: false, askDl: false, ambient: 0, keys: false, music: 0 }));
  });
  await p.goto(at + 'index.html?hosted=' + at + 'r2/'); await p.waitForFunction(() => /개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 });
  await p.evaluate(async () => { // note every texture as it is filled
    const T = (await import('three')).Texture.prototype, d = Object.getOwnPropertyDescriptor(T, 'needsUpdate'); window.__made = new Map(); window.__round = 0;
    Object.defineProperty(T, 'needsUpdate', { configurable: true, set(v) { if (!window.__made.has(this)) window.__made.set(this, { round: window.__round, by: new Error().stack.split('\n').slice(2, 5).map((l) => (/at (\S+)/.exec(l) || [])[1]).join(' < ') }); d.set.call(this, v); } });
  });
  for (const map of maps.split(',')) {
    await p.evaluate((m) => { window.__round++; window.__was = window.__viewer.S.map; document.getElementById('hostedItem').click(); document.querySelector(`#mapAll [data-map="${m}"]`).click(); }, map);
    await p.waitForFunction('window.__viewer.S.map && window.__viewer.S.map !== window.__was && window.__viewer.S.ents', null, { timeout: 110000 }); await p.waitForTimeout(2000);
    const r = await p.evaluate(() => {
      const R = window.__viewer.renderer, old = {}; let n = 0;
      const up = (t) => R.properties.has(t) && R.properties.get(t).__webglTexture;
      for (const [t, m] of window.__made) if (m.round < window.__round && up(t)) { const i = t.image || {}, k = `${i.width || '?'}x${i.height || '?'} ${m.by}`; old[k] = (old[k] || 0) + 1; n++; }
      // everything of this map goes to the card, also what is out of view, so that leaving it is a full test
      window.__viewer.scene.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) for (const t of [m.map, ...Object.values(m.uniforms || {}).map((u) => u.value)]) if (t && t.isTexture && t.image && !t.isRenderTargetTexture && !t.isCubeTexture) R.initTexture(t); });
      return { fromEarlierMaps: n, old, onCard: R.info.memory.textures, geometries: R.info.memory.geometries };
    });
    console.log(map, JSON.stringify(r, null, 1));
  }
  console.log('errors', JSON.stringify(bad)); await b.close(); srv.close(); process.exit(bad.length ? 1 : 0);
});
