// Footsteps on official maps with no TF2 content linked: the sounds come from the bucket (index.steps), read from its
// pack. A fake bucket is made here (test map + dirt1..4.wav in one pack), no game data or R2 needed.
// Web (PC): open the map from 공식 맵, walk, count steps. App (APP=1, appassets over https on 8443, needs TLS=<dir with
// key.pem/cert.pem>): the same. Both then cut the bucket (reload: kept map and kept sounds) and walk again.
// usage: [APP=1 TLS=dir] node hostedsteptest.cjs <assets/web> <test.bsp>
const { chromium, devices } = require('playwright');
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const root = path.resolve(process.argv[2]), bsp = fs.readFileSync(process.argv[3]), APP = !!process.env.APP;
function wav(freq) { // 0.15 s of a tone, 16-bit mono 44.1 kHz
  const n = 6615, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i * freq * 2 * Math.PI / 44100) * 8000 * (1 - i / n)), 44 + i * 2);
  return b;
}
const steps = [1, 2, 3, 4].map((i) => [`sound/player/footsteps/dirt${i}.wav`, wav(200 + i * 40)]);
const pad = Buffer.alloc(5000); // something before them, as in a real pack
const pack = Buffer.concat([pad, ...steps.map((s) => s[1])]);
let at = pad.length; const files = steps.map(([p, b]) => { const f = [p, b.length, 0, 0, 0, at]; at += b.length; return f; });
const gz = zlib.gzipSync(bsp);
const index = zlib.gzipSync(JSON.stringify({ v: 2, packs: ['packs/t/p000.bin'], files, maps: { test_map: { b: bsp.length, z: gz.length, f: [] } }, steps: [0, 1, 2, 3] }));
const bucket = { '/r2/index.json.gz': index, '/r2/maps/test_map.bsp.gz': gz, '/r2/packs/t/p000.bin': pack };
let r2 = 0, cut = false;
const types = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.woff2': 'font/woff2', '.m4a': 'audio/mp4' };
const handler = (q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u.startsWith('/r2/')) {
    if (cut) { r.destroy(); return; }
    r2++; const body = bucket[u];
    if (!body) { r.writeHead(404); return r.end(); }
    const m = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range || '');
    if (m) { const a = +m[1], z = Math.min(+m[2], body.length - 1); r.writeHead(206, { 'content-range': `bytes ${a}-${z}/${body.length}` }); return r.end(body.subarray(a, z + 1)); }
    r.writeHead(200); return r.end(body);
  }
  const f = path.join(root, u);
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); } });
};
const T = process.env.TLS || 'tls';
const srv = APP ? https.createServer({ key: fs.readFileSync(T + '/key.pem'), cert: fs.readFileSync(T + '/cert.pem') }, handler) : http.createServer(handler);
srv.listen(APP ? 8443 : 0, async () => {
  const origin = APP ? 'https://appassets.androidplatform.net' : `http://127.0.0.1:${srv.address().port}`;
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'];
  if (APP) args.push('--host-resolver-rules=MAP appassets.androidplatform.net 127.0.0.1:8443');
  const b = await chromium.launch({ args, ...(APP ? { proxy: { server: 'http://127.0.0.1:9', bypass: 'appassets.androidplatform.net' } } : {}) });
  const ctx = await b.newContext({ ...(APP ? devices['Pixel 7 landscape'] : { viewport: { width: 1280, height: 720 } }), ignoreHTTPSErrors: true, locale: 'ko-KR', serviceWorkers: 'block' });
  const pg = await ctx.newPage(); const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  const url = `${origin}/index.html?hosted=${origin}/r2/`;
  const ready = () => pg.waitForFunction(() => /개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 });
  const walk = async () => {
    await pg.click('#hostedItem'); await pg.waitForTimeout(300);
    await pg.click('#mapAll [data-map="test_map"]'); await pg.locator('#dlGo').click({ timeout: 2000 }).catch(() => {});
    await pg.waitForFunction('window.__viewer && window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 120000 });
    await pg.waitForTimeout(800);
    if (await pg.evaluate(() => window.__viewer.S.picking)) await pg.click('#picker [data-cls="soldier"]');
    await pg.waitForTimeout(500);
    await pg.evaluate(() => { window.__viewer.S.mode = 'walk'; window.__viewer.S.stepLog = []; });
    if (APP) await pg.mouse.click(5, 700); else await pg.keyboard.press('KeyX'); // unlock audio
    await pg.waitForTimeout(1500);
    const n0 = r2;
    await pg.keyboard.down('KeyW'); await pg.waitForTimeout(3500); await pg.keyboard.up('KeyW');
    return { steps: await pg.evaluate(() => (window.__viewer.S.stepLog || []).length), waves: await pg.evaluate(() => [...new Set((window.__viewer.S.stepLog || []).map((s) => s.wave))]), r2DuringWalk: r2 - n0 };
  };
  await pg.goto(url); await ready();
  const res = { first: await walk() };
  { // kept (app and browsers): with the bucket cut, the map and its sounds open from storage
    await pg.waitForTimeout(1500);
    res.keptSteps = await pg.evaluate(async () => { const mod = await import('./hosted.js'); const st = mod.hostedStore(); const ix = await st.getIndex(); return (await st.have(mod.stepFiles(ix))).length; });
    cut = true; await pg.goto(url); await pg.waitForFunction(() => /저장된 맵/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 });
    res.offline = await walk();
    res.storeUse = await pg.evaluate(async () => { document.querySelector('#tMenu [data-act="settings"]').click(); await new Promise((r) => setTimeout(r, 300)); document.getElementById('tabStore').click(); await new Promise((r) => setTimeout(r, 800)); return document.getElementById('storeUse').textContent; }).catch((e) => String(e));
  }
  res.errors = errors.filter((e) => !/ERR_|Failed to fetch|hosted index|net::|404/.test(e));
  console.log(JSON.stringify(res, null, 1)); await b.close(); srv.close();
});
