// CS:S official maps from the bucket, through the real UI: list -> open -> pick T -> walk (footsteps) -> reload with
// the bucket cut -> open again from the browser's store.
// usage: [BUCKET=<folder laid out like the bucket: index.json.gz, css/...>] node csshosted.cjs <map> <out.png>
// Without BUCKET it reads the real bucket: the page is served from local files under the site's address (R2's CORS
// allows only that), through HTTPS_PROXY when set.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../../assets/web'), bucket = process.env.BUCKET && path.resolve(process.env.BUCKET);
const map = process.argv[2] || 'de_dust2', out = process.argv[3];
const SITE = 'https://kimangel1210.github.io/bspsrc/', types = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2', '.webp': 'image/webp' };
const type = (f) => types[path.extname(f)] || 'application/octet-stream';
const local = (rel) => { const f = path.join(root, rel || 'index.html'); return f.startsWith(root) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };
const SMALL = !!process.env.SMALL; // a small window: heavy maps are slow without a GPU
let cut = false, reqs = 0;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]).slice(1);
  if (u.startsWith('r2/')) {
    if (cut) return r.destroy();
    const f = path.join(bucket, u.slice(3));
    if (!f.startsWith(bucket) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
    reqs++;
    const m = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range || ''), size = fs.statSync(f).size;
    if (m) { const z = Math.min(+m[2], size - 1); r.writeHead(206, { 'content-range': `bytes ${m[1]}-${z}/${size}` }); return fs.createReadStream(f, { start: +m[1], end: z }).pipe(r); }
    return fs.createReadStream(f).pipe(r);
  }
  const f = local(u); if (!f) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', type(f)); fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const here = `http://127.0.0.1:${srv.address().port}/`, proxy = !bucket && process.env.HTTPS_PROXY;
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'], ...(proxy ? { proxy: { server: proxy } } : {}) });
  const ctx = await b.newContext({ viewport: SMALL ? { width: 640, height: 360 } : { width: 1280, height: 720 }, locale: 'ko-KR', serviceWorkers: 'block' });
  if (!bucket) {
    await ctx.route(SITE + '**', (rt) => { const f = local(decodeURIComponent(new URL(rt.request().url()).pathname.replace('/bspsrc/', ''))); return f ? rt.fulfill({ path: f, contentType: type(f) }) : rt.fulfill({ status: 404 }); });
    await ctx.route('https://*.r2.dev/**', (rt) => { if (cut) return rt.abort(); reqs++; return rt.continue(); });
  }
  // a pause between frames, as a GPU leaves: without one, software drawing takes the whole main thread and IndexedDB
  // answers wait for half a minute on big maps (de_inferno)
  await ctx.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => setTimeout(() => raf(f), 60); });
  const pg = await ctx.newPage(), errors = [], res = {};
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 200)); });
  const open = async () => {
    await pg.goto(bucket ? `${here}index.html?hosted=${here}r2/` : SITE + 'index.html');
    await pg.waitForFunction(() => /\d+개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 60000 });
    const r = { line: await pg.textContent('#hostedLine') };
    await pg.click('#hostedItem'); await pg.waitForTimeout(400);
    r.headings = await pg.$$eval('#mapAll h3', (h) => h.map((x) => x.textContent));
    await pg.fill('#mapSearch', map); r.found = await pg.$$eval('#mapAll h3, #mapAll [data-map]', (h) => h.map((x) => x.textContent)); await pg.fill('#mapSearch', '');
    if (out && !cut) { await pg.$eval(`#mapAll [data-map="${map}"]`, (x) => x.scrollIntoView({ block: 'center' })); await pg.screenshot({ path: out.replace('.png', '_list.png') }); }
    const t = Date.now(), n = reqs;
    await pg.click(`#mapAll [data-map="${map}"]`); await pg.locator('#dlGo').click({ timeout: 2000 }).catch(() => {});
    await pg.waitForFunction('window.__viewer && window.__viewer.S.map', null, { timeout: 240000 });
    r.seconds = (Date.now() - t) / 1000; r.requests = reqs - n;
    await pg.waitForTimeout(800);
    await pg.evaluate(() => { const c = document.querySelector('#picker [data-team="2"]'); if (c) c.click(); });
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(1500);
    if (out && !cut) await pg.screenshot({ path: out });
    await pg.evaluate(() => { window.__viewer.S.stepLog = []; });
    await pg.keyboard.press('KeyX'); await pg.waitForTimeout(4000); // software drawing is slow: time to load the sounds
    for (const k of ['KeyW', 'KeyS']) { await pg.keyboard.down(k); await pg.waitForTimeout(2500); await pg.keyboard.up(k); }
    Object.assign(r, await pg.evaluate(() => { const S = window.__viewer.S, mi = S.map.missing; return { cs: (S.map.game === 'css'), missing: [mi.models, mi.materials, mi.textures].map((x) => [...x]), steps: S.stepLog.length, waves: [...new Set(S.stepLog.map((s) => s.wave))] }; }));
    return r;
  };
  res.first = await open();
  await pg.waitForTimeout(3000); // the store finishes writing
  res.errors = [...new Set(errors.splice(0))].filter((e) => !/GPU stall/.test(e)).slice(0, 10);
  res.keptSteps = await pg.evaluate(async () => { const h = await import('./hosted.js'), st = h.hostedStore('css/'), f = h.stepFiles(await st.getIndex()); return `${(await st.have(f)).length} / ${f.length}`; });
  cut = true;
  res.offline = await open();
  res.recent = await pg.evaluate(() => JSON.parse(localStorage.getItem('spawnpoint.recent')));
  console.log(JSON.stringify(res, null, 1));
  await b.close(); srv.close();
});
