const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const [root, bsp, outDir] = process.argv.slice(2);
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
  await pg.setInputFiles('#file', bsp);
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map && window.__viewer.S.ents && window.__viewer.S.picking', null, { timeout: 300000 });
  await pg.evaluate(() => { document.getElementById('toast').style.display = 'none'; document.getElementById('hint').style.display = 'none'; });
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: outDir + '/picker.png' });
  await pg.click('#picker [data-team="3"]'); await pg.click('#picker [data-cls="scout"]');
  const info = await pg.evaluate(() => {
    const S = window.__viewer.S;
    const walls = S.ents.bodies.filter((b) => b.teamBlock).map((b) => ({ team: b.teamBlock, min: b.min.map(Math.round), max: b.max.map(Math.round), n: b.brushes.length }));
    return { cls: S.P.cls.id, team: S.team, pos: [S.pos.x, S.pos.y, S.pos.z].map(Math.round), water: S.map.water.length, w0: S.map.water[0] && [S.map.water[0].min, S.map.water[0].max].map((v) => v.map(Math.round)), walls };
  });
  console.log(JSON.stringify(info));
  // walk into each team wall from outside: blocked if enemy, passes if own team
  const wallRes = await pg.evaluate(async () => {
    const { S } = window.__viewer; const res = [];
    for (const b of S.ents.bodies.filter((x) => x.teamBlock).slice(0, 4)) {
      const c = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2), thinX = b.max[0] - b.min[0] < b.max[1] - b.min[1];
      for (const team of [2, 3]) {
        S.ents.playerTeam = team; S.team = team;
        let passed = false;
        for (const sg of [1, -1]) {
          S.mode = 'walk'; S.pos.set(c[0] - (thinX ? sg * 80 : 0), c[1] - (thinX ? 0 : sg * 80), b.min[2] + 1); S.prevPos.copy(S.pos); S.vel.set(0, 0, 0);
          S.yaw = thinX ? (sg > 0 ? 0 : 180) : (sg > 0 ? 90 : -90); S.pitch = 0;
          await new Promise((r) => setTimeout(r, 200));
          S.keys.add('KeyW'); await new Promise((r) => setTimeout(r, 1200)); S.keys.delete('KeyW');
          const along = thinX ? (S.pos.x - c[0]) * sg : (S.pos.y - c[1]) * sg;
          if (along > 30) passed = true;
        }
        res.push({ wallTeam: b.teamBlock, myTeam: team, passed });
      }
    }
    return res;
  });
  console.log(JSON.stringify(wallRes));
  const sw = await pg.evaluate(async () => {
    const { S } = window.__viewer; const out = [];
    let tried = 0;
    for (const w of S.map.water) {
      if (w.max[2] - w.min[2] < 100) continue;
      const m = window.__viewer.moveEnv; let p = null;
      for (let gx = 0.2; gx < 1 && !p; gx += 0.2) for (let gy = 0.2; gy < 1 && !p; gy += 0.2) for (let z = w.max[2] - 80; z > w.min[2]; z -= 8) {
        const q = [w.min[0] + (w.max[0] - w.min[0]) * gx, w.min[1] + (w.max[1] - w.min[1]) * gy, z];
        if (!m.trace(q, q, [24, 24, 41]).startSolid && m.inWater([q[0], q[1], q[2] + 70])) { p = q; break; }
      }
      if (!p) continue;
      S.mode = 'walk'; S.pos.set(...p); S.prevPos.copy(S.pos); S.vel.set(0, 0, 0);
      const z0 = S.pos.z; await new Promise((r) => setTimeout(r, 1500));
      const still = { z0: Math.round(z0), z1: Math.round(S.pos.z), water: S.P.water, vel: S.vel.toArray().map(Math.round), mode: S.mode, picking: S.picking, P: JSON.stringify({g:S.P.onGround,d:S.P.ducking,wj:S.P.waterJump}), acc: S.acc };
      S.keys.add('Space'); await new Promise((r) => setTimeout(r, 1500)); S.keys.delete('Space');
      still.zUp = Math.round(S.pos.z); still.waterAfter = S.P.water; out.push(still);
      if (++tried >= 3) break;
    }
    return out;
  });
  console.log('swim', JSON.stringify(sw));
  await b.close(); srv.close();
});
