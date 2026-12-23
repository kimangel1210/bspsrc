// lights.js on made-up entities. usage: node lightstest.mjs
import assert from 'assert'; import { MapLights } from '../assets/web/lights.js';
const E = (cls, kv, origin = [0, 0, 0], angles = [0, 0, 0], name = '') => ({ cls, kv, origin, angles, name, alive: true, outputs: [] });
const see = (L, eye, fwd = [1, 0, 0], ray = () => 1, t = 0, dt = 0.016) => { const o = []; L.each(eye, fwd, t, dt, ray, (e, p) => p, (d) => o.push(d)); return o; };
const near = (a, b) => assert(Math.abs(a - b) < 1e-3, `${a} != ${b}`);
{ // a beam: twice its length when nothing stops it, a quarter as bright as its colour, the lamp seen from its front only
  const L = new MapLights([E('point_spotlight', { spawnflags: '3', spotlightlength: '100', spotlightwidth: '20', rendercolor: '255 255 255' }, [500, 0, 0], [0, 180, 0])]);
  const front = see(L, [0, 0, 100]); assert.deepEqual(front[0].beam[1].map(Math.round), [300, 0, 0]); near(front[0].color[0], 64 / 255); assert(front[1].over);
  assert.equal(see(L, [900, 0, 100], [-1, 0, 0]).length, 1);
  L.input(L.list[0].e, 'lightoff'); assert.equal(see(L, [0, 0, 100]).length, 0);
}
{ const L = new MapLights([E('point_spotlight', { spawnflags: '1', spotlightlength: '100', spotlightwidth: '10' }, [0, 0, 0], [90, 0, 0])]); near(see(L, [-300, 0, 0], [1, 0, 0], (a) => (a[0] === 0 ? 0.25 : 1))[0].beam[1][2], -50); } // cut by the floor
{ // a world glow: full to 1200, then with the square of the distance; hidden behind a wall, fading over 1/8 s
  const kv = { model: 'materials/sprites/light_glow03.vmt', rendermode: '9', renderamt: '255', scale: '.75' }, L = new MapLights([E('env_sprite', kv, [600, 0, 0])]);
  near(see(L, [0, 0, 0])[0].color[0], 1); near(see(L, [-1800, 0, 0], [1, 0, 0], () => 1, 0.01)[0].color[0], 0.25);
  assert.equal(see(new MapLights([E('env_sprite', kv, [600, 0, 0])]), [0, 0, 0], [1, 0, 0], () => 0.5).length, 0);
  const k = see(L, [0, 0, 0], [1, 0, 0], () => 0.5, 1, 0.0625)[0].color[0]; near(k, 0.5);
  assert.equal(see(new MapLights([E('env_sprite', kv, [600, 0, 0], [0, 0, 0], 'lamp')]), [0, 0, 0]).length, 0); // named, not started on
}
{ const L = new MapLights([E('env_lightglow', { horizontalglowsize: '30', verticalglowsize: '30', mindist: '0', maxdist: '200', outermaxdist: '400' }, [300, 0, 0])]); const d = see(L, [0, 0, 0])[0]; near(d.color[0], 0.5); near(d.half[0], 90); }
{ const L = new MapLights([E('env_sun', { use_angles: '1', pitch: '-30', angle: '180', size: '16', rendercolor: '100 80 50' }, [0, 0, 0])]); const d = see(L, [0, 0, 0], [Math.cos(Math.PI / 6), 0, 0.5]); assert.equal(d.length, 2); near(d[0].at[2], 50); near(d[0].at[0], 86.603); near(d[0].color[1], 0.8); near(d[1].half[0], 96); }
console.log('light rules ok');
