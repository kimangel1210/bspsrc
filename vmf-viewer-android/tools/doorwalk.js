const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const [root, bsp, vpkdir, shot] = process.argv.slice(2);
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
  await pg.setInputFiles('#vpkFiles', fs.readdirSync(vpkdir).map((n) => path.join(vpkdir, n)));
  await pg.waitForTimeout(1500);
  console.log('status:', await pg.evaluate(() => document.getElementById('gameStatus').textContent));
  await pg.setInputFiles('#file', bsp);
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 300000 }); await pg.evaluate(() => { const S = window.__viewer.S; if (S.pickDone) S.pickDone(); });
  console.log('phyHulls', await pg.evaluate(() => window.__viewer.S.map.stats.phyHulls));
  const res = await pg.evaluate(async () => {
    const { S, step } = window.__viewer; const out = [];
    for (const p of S.map.props.filter((p) => /doorframe00[12][abc]|blast_door_frame/.test(p.model) && p.solid === 6 && p.modelIndex >= 0)) {
      const y = p.angles[1] * Math.PI / 180, dx = Math.cos(y), dy = Math.sin(y);   // model x axis = through the frame
      let ok = false;
      for (const sgn of [1, -1]) {
        S.mode = 'walk'; S.pos.set(p.origin[0] - sgn * dx * 70, p.origin[1] - sgn * dy * 70, p.origin[2] + 2); S.vel.set(0, 0, 0);
        S.yaw = Math.atan2(sgn * dy, sgn * dx) * 180 / Math.PI; S.pitch = 0;
        out.length; 
        await new Promise((r) => setTimeout(r, 300));
        S.keys.add('KeyW'); await new Promise((r) => setTimeout(r, 3000)); S.keys.delete('KeyW');
        const along = ((S.pos.x - p.origin[0]) * dx + (S.pos.y - p.origin[1]) * dy) * sgn;
        if (along > 30) { ok = true; break; }
      }
      out.push([p.model.split("/").pop(), p.origin.map(Math.round), ok, Math.round(((S.pos.x - p.origin[0]) * dx + (S.pos.y - p.origin[1]) * dy)), Math.round(S.pos.z - p.origin[2]), S.P.onGround]);
    }
    return out;
  });
  for (const r of res) console.log(JSON.stringify(r));
  console.log('passed', res.filter((r) => r[2]).length, '/', res.length);
  await b.close(); srv.close();
});
