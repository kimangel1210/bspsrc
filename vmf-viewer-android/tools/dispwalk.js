const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const [root, bsp, shot] = process.argv.slice(2);
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  pg.on('pageerror', e => console.log('pageerror:', e.message));
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  const t0 = Date.now();
  await pg.setInputFiles('#file', bsp);
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 300000 }); await pg.evaluate(() => { const S = window.__viewer.S; if (S.pickDone) S.pickDone(); });
  console.log('load s', ((Date.now() - t0) / 1000).toFixed(1), 'brushes', await pg.evaluate(() => window.__viewer.S.map.brushes.length));
  // pick open-air terrain spots: up-facing triangles with 200u of free space above
  const spots = await pg.evaluate(() => {
    const { S } = window.__viewer, t = S.map.dispTris, out = [];
    for (let i = 0; i < t.length && out.length < 40; i += 9 * 37) {
      const a = [t[i], t[i+1], t[i+2]], b = [t[i+3], t[i+4], t[i+5]], c = [t[i+6], t[i+7], t[i+8]];
      const u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], v = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
      const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]], l = Math.hypot(...n);
      if (l < 1e-3 || n[2] / l < 0.8) continue;
      const p = [(a[0]+b[0]+c[0])/3, (a[1]+b[1]+c[1])/3, (a[2]+b[2]+c[2])/3];
      if (S.world.boxHits([p[0], p[1], p[2] + 130], [24, 24, 80])) continue;
      out.push(p);
    }
    return out;
  });
  let ok = 0; const bad = [];
  for (const p of spots) {
    await pg.evaluate((p) => { const S = window.__viewer.S; S.mode = 'walk'; S.pos.set(p[0], p[1], p[2] + 20); S.vel.set(0, 0, 0); }, p);
    await pg.waitForTimeout(1000);
    const z = await pg.evaluate(() => window.__viewer.S.pos.z);
    const d = z - p[2];
    if (d > -3 && d < 30) ok++; else bad.push([...p.map(Math.round), Math.round(d)]);
  }
  console.log('landed on terrain', ok, '/', spots.length, JSON.stringify(bad.slice(0, 6)));
  // walk forward for 4s from the first spot
  if (spots.length) {
    await pg.evaluate((p) => { const S = window.__viewer.S; S.pos.set(p[0], p[1], p[2] + 40); S.vel.set(0, 0, 0); S.pitch = 10; }, spots[0]);
    await pg.waitForTimeout(500);
    await pg.keyboard.down('KeyW'); await pg.waitForTimeout(4000); await pg.keyboard.up('KeyW');
    console.log('after walk z vs map min', await pg.evaluate(() => [Math.round(window.__viewer.S.pos.z), window.__viewer.S.map.bounds.min[2]]));
    await pg.screenshot({ path: shot });
  }
  await b.close(); srv.close();
});
