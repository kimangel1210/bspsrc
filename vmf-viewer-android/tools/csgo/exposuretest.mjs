// The rules of exposure.js on made-up pictures. usage: node exposuretest.mjs
const { Exposure } = await import(new URL('../../assets/web/exposure.js', import.meta.url)); let bad = 0; const ok = (n, c, v) => { console.log(c ? 'ok  ' : 'FAIL', n, v); if (!c) bad++; };
const out = (input, param) => ({ event: 'onmapspawn', target: 'tm', input, param }), ents = (...o) => [{ cls: 'env_tonemap_controller', name: 'tm', outputs: [] }, { cls: 'logic_auto', name: '', outputs: o }];
// a scene of these brightnesses, drawn at the eye's scale, until it settles
const settle = (E, scene, secs = 60) => { for (let t = 0; t < secs; t += 0.1) { E.measure(scene.map((x) => Math.min(1, x * E.scale))); E.step(0.1); } return E.scale; };
const flat = (x) => Array(2304).fill(x);
ok('a dark room: up to the most', Math.abs(settle(new Exposure(), flat(0.02)) - 2) < 0.02, settle(new Exposure(), flat(0.02)).toFixed(2));
ok('the sun: down to the least', Math.abs(settle(new Exposure(), flat(4)) - 0.5) < 0.02, settle(new Exposure(), flat(4)).toFixed(2));
const m = settle(new Exposure(), flat(0.45)); ok('in between: the bright part near 60 %', m * 0.45 > 0.5 && m * 0.45 < 0.72, (m * 0.45).toFixed(2));
const E = new Exposure(ents(out('setautoexposuremax', '5'), out('settonemaprate', '.1'), out('settonemappercentbrightpixels', '8'))); ok('the map sets its own', E.max === 5 && E.rate === 0.1 && E.bright === 8 && E.min === 0.5, [E.max, E.rate, E.bright]);
const s = settle(E, flat(0.02), 3); ok('a slow map is still on its way after 3 s', s > 1.1 && s < 3, s.toFixed(2));
const c = settle(new Exposure([], 'css'), flat(0.3)), d = settle(new Exposure([], 'css'), flat(0.004)); ok('CS:S: the least by day, more only in the dark', Math.abs(c - 0.5) < 0.01 && d > 0.9, c.toFixed(2) + ' ' + d.toFixed(2));
process.exit(bad ? 1 : 0);
