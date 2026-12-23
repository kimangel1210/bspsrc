// A map opened from a file (and an example community map) with its missing game files from the bucket, through the real
// UI, then restart, checkpoints, automatic bunny hop, and the same with the bucket cut.
// usage: BUCKET=<folder laid out like the bucket> node filemap.cjs <map.bsp> <out.png> [community map name]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../../assets/web'), bucket = path.resolve(process.env.BUCKET);
const [file, out, comm] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2', '.webp': 'image/webp' };
let cut = false, reqs = 0, sent = 0;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]).slice(1), r2 = u.startsWith('r2/');
  if (r2 && cut) return r.destroy();
  const f = r2 ? path.join(bucket, u.slice(3)) : path.join(root, u || 'index.html');
  if (!fs.existsSync(f) || !fs.statSync(f).isFile()) { r.statusCode = 404; return r.end(); }
  const m = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range || ''), size = fs.statSync(f).size;
  if (r2) { reqs++; sent += m ? Math.min(+m[2], size - 1) - +m[1] + 1 : size; }
  if (m) { const z = Math.min(+m[2], size - 1); r.writeHead(206, { 'content-range': `bytes ${m[1]}-${z}/${size}` }); return fs.createReadStream(f, { start: +m[1], end: z }).pipe(r); }
  r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const here = `http://127.0.0.1:${srv.address().port}/`;
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 640, height: 360 }, locale: 'ko-KR', serviceWorkers: 'block' });
  await ctx.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => setTimeout(() => raf(f), 60); });
  const pg = await ctx.newPage(), errors = [], res = {};
  pg.on('pageerror', (e) => errors.push('page: ' + e.message));
  pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 160)); });
  const ready = async () => { await pg.goto(`${here}index.html?hosted=${here}r2/`); await pg.waitForFunction(() => /\d+개|받지 못/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 }); };
  const enter = async (go) => {
    const n = reqs, s = sent, t = Date.now(); await go();
    await pg.waitForFunction('window.__viewer && window.__viewer.S.map', null, { timeout: 100000 });
    const sec = (Date.now() - t) / 1000;
    await pg.waitForTimeout(500); await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
    return { sec, requests: reqs - n, MB: +((sent - s) / 1048576).toFixed(1), ...(await pg.evaluate(() => { const S = window.__viewer.S, m = S.map.missing, t = S.map.stats; return { name: S.mapName, textures: t.textures, models: t.models, missing: [m.models.length, m.materials.length, m.textures.length], names: [...m.models, ...m.materials, ...m.textures].slice(0, 12), autoHop: S.autoHop, sky: !!S.map.sky }; })) };
  };
  const steps = async () => { await pg.keyboard.press('KeyX'); await pg.waitForTimeout(3000); for (const k of ['KeyW', 'KeyS']) { await pg.keyboard.down(k); await pg.waitForTimeout(1500); await pg.keyboard.up(k); } return pg.evaluate(() => (window.__viewer.S.stepLog || []).length); };
  const at = () => pg.evaluate(() => { const S = window.__viewer.S; return { pos: [S.pos.x, S.pos.y, S.pos.z].map(Math.round), yaw: Math.round(S.yaw), cps: S.checkpoints.length, toast: document.getElementById('toast').textContent, ground: S.P.onGround, up: Math.round(S.vel.z) }; });
  const key = async (k) => { await pg.keyboard.press(k); await pg.waitForTimeout(250); return at(); };
  if (file) {
    await ready();
    res.file = await enter(() => pg.setInputFiles('#file', file));
    if (out) await pg.screenshot({ path: out });
    res.start = await at(); res.steps = await steps();
    res.save1 = await key('KeyQ'); await pg.keyboard.down('KeyW'); await pg.waitForTimeout(700); await pg.keyboard.up('KeyW'); await pg.waitForTimeout(500);
    res.save2 = await key('KeyQ'); await pg.keyboard.down('KeyA'); await pg.waitForTimeout(600); await pg.keyboard.up('KeyA');
    res.last = await key('KeyT'); res.before = await key('KeyG');
    await pg.keyboard.down('Space'); await pg.waitForTimeout(300); res.airSave = await key('KeyQ'); await pg.keyboard.up('Space'); await pg.waitForTimeout(900);
    res.restart = await key('KeyR'); res.none = await key('KeyT');
    await pg.waitForTimeout(2500);
    res.again = (await ready(), await enter(() => pg.setInputFiles('#file', file))); // kept: nothing to download
    res.errors = [...new Set(errors.splice(0))].filter((e) => !/GPU stall/.test(e)).slice(0, 8);
    // nothing kept and no server: the map still opens
    await pg.evaluate(async () => { const h = await import('./hosted.js'); await h.hostedStore().clear(); });
    await ready(); cut = true; res.cut = await enter(() => pg.setInputFiles('#file', file)); cut = false; errors.length = 0;
  }
  if (comm) {
    await ready(); res.menu = await pg.textContent('#communityItem');
    await pg.click('#communityItem'); await pg.waitForTimeout(300); if (out) await pg.screenshot({ path: out.replace('.png', '_list.png') });
    res.list = await pg.$$eval('#mapAll h3, #mapAll [data-map]', (h) => h.map((x) => x.textContent));
    res.community = await enter(async () => { await pg.click(`#mapAll [data-map="${comm}"]`); await pg.locator('#dlGo').click({ timeout: 2000 }).catch(() => {}); });
    if (out) await pg.screenshot({ path: out.replace('.png', '_comm.png') });
    const up = await (async () => { let n = 0, was = false; await pg.keyboard.down('Space'); for (let i = 0; i < 40; i++) { await pg.waitForTimeout(80); const a = await at(); const u = a.up > 50; if (u && !was) n++; was = u; } await pg.keyboard.up('Space'); return n; })();
    res.heldJumps = up; await pg.waitForTimeout(2000);
    res.recent = await pg.evaluate(() => JSON.parse(localStorage.getItem('spawnpoint.recent'))[0]);
    cut = true; await ready(); res.offline = await enter(() => pg.click('#tRecent .rc'));
    res.errors2 = [...new Set(errors)].filter((e) => !/GPU stall|ERR_|hosted|community/.test(e)).slice(0, 8);
  }
  console.log(JSON.stringify(res)); await b.close(); srv.close();
});
