// APK: kept official maps (open, reopen without download, open offline, settings)
const { chromium, devices } = require('playwright'); const https = require('https'), fs = require('fs'), path = require('path');
const root = process.env.ROOT || '/home/user/bspsrc/vmf-viewer-android/assets/web', T = process.env.TLS || 'tls';
const BASE = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/';
const map = process.argv[2] || 'cp_dustbowl';
const types = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.woff2': 'font/woff2', '.m4a': 'audio/mp4' };
const srv = https.createServer({ key: fs.readFileSync(T + '/key.pem'), cert: fs.readFileSync(T + '/cert.pem') }, (q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); } });
}).listen(443, async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch({ args: ['--host-resolver-rules=MAP appassets.androidplatform.net 127.0.0.1:443', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], proxy: { server: proxy, bypass: 'appassets.androidplatform.net' } });
  const ctx = await b.newContext({ ...devices['Pixel 7 landscape'], ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const pg = await ctx.newPage(); const errors = []; let r2 = 0, offline = false;
  pg.on('pageerror', (e) => errors.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await ctx.route(BASE + '**', (rt) => { if (offline) return rt.abort('internetdisconnected'); r2++; if (globalThis.LOG) console.log('R2', rt.request().url().slice(60), rt.request().headers().range || ''); return rt.continue(); });
  const ready = () => pg.waitForFunction(() => /개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 60000 });
  const open = async () => {
    await pg.click('#hostedItem'); await pg.waitForTimeout(300);
    const label = await pg.textContent(`#mapAll [data-map="${map}"] .size`);
    const t0 = Date.now(), n0 = r2;
    await pg.click(`#mapAll [data-map="${map}"]`); await pg.locator('#dlGo').click({ timeout: 2000 }).catch(() => {});
    await pg.waitForFunction('window.__viewer && window.__viewer.S.map', null, { timeout: 600000 });
    await pg.waitForTimeout(3000);
    const st = await pg.evaluate(() => { const mi = window.__viewer.S.map.missing; return { textures: window.__viewer.S.map.stats.textures, missingTextures: mi.textures.length, missingMaterials: mi.materials.length, missingModels: mi.models.length }; });
    return { label, seconds: ((Date.now() - t0) / 1000).toFixed(1), r2: r2 - n0, ...st };
  };
  await pg.goto('https://appassets.androidplatform.net/index.html'); await ready();
  const res = { title: await pg.evaluate(() => getComputedStyle(document.querySelector('#tLogo .cmd'), '::before').content) };
  res.first = await open();
  await pg.waitForTimeout(2000);
  res.missingAfterFirst = await pg.evaluate(async (map) => {
    const mod = await import('./hosted.js'); const st = mod.hostedStore();
    const ix = await st.getIndex(); const files = mod.mapFiles(ix, map); const have = new Set(await st.have(files));
    const all = await st.allMeta();
    return files.filter((f) => !have.has(f[0])).slice(0, 12).map((f) => [f[0], f[1], f[4], (all.get('f:' + f[0]) || {}).s]);
  }, map);
  await pg.reload(); await ready(); await pg.waitForTimeout(1000);
  globalThis.LOG = 1; res.second = await open(); globalThis.LOG = 0;
  offline = true;
  await pg.reload(); await ready(); await pg.waitForTimeout(1000);
  res.offlineLine = await pg.textContent('#hostedLine');
  res.offline = await open();
  await pg.evaluate(() => { document.querySelector('#pauseBtn, #menuBtn').click(); });
  await pg.reload(); await ready(); await pg.waitForTimeout(800);
  await pg.click('#tMenu [data-act="settings"]'); await pg.waitForTimeout(400); await pg.click('#tabStore'); await pg.waitForTimeout(800);
  res.settings = await pg.evaluate(() => ({ keepOn: document.getElementById('keepOn').checked, keepVisible: !!document.getElementById('keepOn').offsetParent, use: document.getElementById('storeUse').textContent }));
  await pg.screenshot({ path: './app_keep_settings.png' });
  res.errors = errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|hosted index/.test(e));
  console.log(JSON.stringify(res, null, 1));
  await b.close(); srv.close();
});
