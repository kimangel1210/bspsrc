// colorcorrect.js on made-up entities. usage: node colortest.mjs
import assert from 'assert'; import { MapColors, ccPaths } from '../assets/web/colorcorrect.js';
const near = (a, b) => assert(Math.abs(a - b) < 1e-6, `${a} != ${b}`), E = (kv, origin = [0, 0, 0]) => ({ cls: 'color_correction', kv: { filename: 'scripts/a.raw', maxweight: '1', minfalloff: '-1', maxfalloff: '-1', ...kv }, origin, alive: true });
assert.deepEqual(ccPaths('Scripts\\2fort_global.raw'), ['scripts/2fort_global.raw']); assert.deepEqual(ccPaths('bleak')[1], 'scripts/bleak.raw'); assert.deepEqual(ccPaths(''), []);
{ const m = new MapColors([E({}), E({ filename: '' })]); assert.equal(m.of.size, 1); const a = m.at([9999, 0, 0], 0); near(a.own, 0); near(a.list[0][1], 1); }
{ const e = E({ minfalloff: '100', maxfalloff: '300' }), m = new MapColors([e]); near(m.at([200, 0, 0], 0).list[0][1], 0.5); near(m.at([200, 0, 0], 0).own, 0.5); assert.equal(m.at([400, 0, 0], 0), null); e.alive = false; assert.equal(m.at([0, 0, 0], 0), null); }
{ const e = E({ startdisabled: '1', maxweight: '0.6', fadeinduration: '2', fadeoutduration: '4' }), m = new MapColors([e]); assert.equal(m.at([0, 0, 0], 0), null); m.input(e, 'enable', '', 10); near(m.at([0, 0, 0], 11).list[0][1], 0.3); near(m.at([0, 0, 0], 13).list[0][1], 0.6);
  m.input(e, 'disable', '', 20); near(m.at([0, 0, 0], 22).list[0][1], 0.3); m.input(e, 'enable', '', 22); near(m.at([0, 0, 0], 22.5).list[0][1], 0.45); }
{ const m = new MapColors([E({}), E({ filename: 'scripts/b.raw' })]), a = m.at([0, 0, 0], 0); near(a.own, 0); near(a.list[1][1], 0.5); }
console.log('colour rules ok');
