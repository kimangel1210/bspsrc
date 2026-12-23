// The rules of fog.js on made-up controllers. usage: node fogtest.mjs
import assert from 'assert'; import { MapFog } from '../assets/web/fog.js';
const E = (kv, angles) => ({ cls: 'env_fog_controller', kv: { fogenable: '1', fogcolor: '255 0 0', fogstart: '100', fogend: '500', ...kv }, angles });
const near = (a, b) => a.forEach((x, i) => assert(Math.abs(x - b[i]) < 1e-6, `${a} != ${b}`)), F = [1, 0, 0];
assert.equal(new MapFog([]).at(0, F), null);
assert.equal(new MapFog([E({ fogenable: '0' })]).at(0, F), null);
{ const a = E({}), b = E({ spawnflags: '1', fogend: '900' }), c = E({}); assert.equal(new MapFog([a, b, c]).at(0, F).end, 900); assert.equal(new MapFog([a, c]).use, a); } // the master, else the first
{ const f = new MapFog([E({ fogblend: '1', fogcolor2: '0 0 255', use_angles: '1' }, [0, 180, 0])]); near(f.at(0, [1, 0, 0]).color, [1, 0, 0]); near(f.at(0, [-1, 0, 0]).color, [0, 0, 1]); near(f.at(0, [0, 1, 0]).color, [0.5, 0, 0.5]); }
{ const a = E({}), b = E({ fogcolor: '0 255 0', fogend: '700', foglerptime: '2' }), f = new MapFog([a, b]); f.setPlayer(b, 10); near(f.at(11, F).color, [0.5, 0.5, 0]); assert.equal(f.at(11, F).end, 600); assert.equal(f.at(13, F).end, 700); f.reset(); assert.equal(f.at(13, F).end, 500); }
{ const a = E({ foglerptime: '4' }), f = new MapFog([a]); f.input(a, 'setenddistlerpto', '900', 0); f.input(a, 'startfogtransition', '', 0); assert.equal(f.at(2, F).end, 700); assert.equal(f.at(5, F).end, 900); f.input(a, 'turnoff', '', 5); assert.equal(f.at(5, F), null); }
console.log('fog rules ok');
