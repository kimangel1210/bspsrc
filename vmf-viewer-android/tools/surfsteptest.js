// footsteps by floor material: link a TF2 folder, open a map, stand on floors of different materials and list the sounds played
// usage: node surfsteptest.js <assets/web> <map.bsp> <folder with tf/ and hl2/ VPKs>
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2]), map = path.resolve(process.argv[3]), dir = path.resolve(process.argv[4]);
const vpks = []; for (const d of ['tf', 'hl2']) for (const n of fs.readdirSync(path.join(dir, d))) vpks.push(path.join(dir, d, n));
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r); }).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const pg = await b.newPage({ viewport: { width: 1000, height: 560 } });
  const errors = []; pg.on('pageerror', (e) => errors.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 200)); });
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.setInputFiles('#vpkFiles', vpks);
  await pg.setInputFiles('#file', map);
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 300000 });
  await pg.waitForTimeout(800);
  if (await pg.evaluate(() => window.__viewer.S.picking)) { if (await pg.isVisible('#picker [data-team="3"]')) await pg.click('#picker [data-team="3"]'); await pg.click('#picker [data-cls="soldier"]'); }
  await pg.keyboard.press('KeyX'); await pg.waitForTimeout(3000);
  // one floor per material: the top of a brush whose upward side has that material
  const spots = await pg.evaluate(async () => {
    const { allBrushes } = await import(new URL('./terrain.js', location.href).href);
    const S = window.__viewer.S, seen = new Map();
    const all = [...allBrushes(S.map)].concat(...S.map.bodies.map((x) => x.brushes));
    for (const b of all) {
      let s = null;
      if (b.surfs) { const i = b.planes.findIndex((p) => p.n[2] > 0.99); if (i >= 0) s = b.surfs[i]; } else if (b.surf && !b.k) s = 'prop:' + b.surf; else if (b.surf) s = 'disp:' + b.surf;
      if (!s || seen.has(s)) continue;
      if (b.max[0] - b.min[0] < 128 || b.max[1] - b.min[1] < 128) continue;
      const c = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2] + 2];
      if (window.__viewer.moveEnv.trace(c, c, [24, 24, 41]).startSolid) continue;
      seen.set(s, [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2] + 2]);
    }
    return [...seen];
  });
  const res = [];
  for (const [surf, p] of spots) {
    await pg.evaluate((p) => { const V = window.__viewer, S = V.S; S.mode = 'walk'; S.pos.set(p[0], p[1], p[2]); S.prevPos.copy(S.pos); S.vel.set(0, 0, 0); S.stepLog = []; }, p);
    await pg.waitForTimeout(400);
    const under = await pg.evaluate(() => window.__viewer.S.P.surf);
    await pg.keyboard.down('KeyW'); await pg.waitForTimeout(500); await pg.keyboard.up('KeyW');
    await pg.keyboard.press('Space'); await pg.waitForTimeout(900);
    res.push([surf + ' @' + under, await pg.evaluate(() => (window.__viewer.S.stepLog || []).map((e) => `${e.type}:${e.surf}:${e.wave}`))]);
  }
  for (const [s, l] of res) console.log(s.padEnd(26), l.slice(0, 5).join(' '));
  console.log('errors', errors);
  await b.close(); srv.close();
});
