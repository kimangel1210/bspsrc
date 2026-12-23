// usage: node breaktest.mjs <css map name | file.bsp>...   hits every breakable brush once per swing until it is gone, and
// checks that a swing's trace finds it, that it stops blocking, and that glass goes pane by pane
import fs from 'fs'; const W = new URL('../../assets/web/', import.meta.url).href;
const h = await import(W + 'hosted.js'), { loadBsp } = await import(W + 'bsp.js'), { EntitySystem } = await import(W + 'entities.js');
await Promise.all(process.argv.slice(2).map(async (name) => {
  const b = name.endsWith('.bsp') ? fs.readFileSync(name) : await h.fetchMap(h.HOSTED_DEFAULT + 'css/', name, 0), m = await loadBsp(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), () => {}, {});
  const heard = {}, es = new EntitySystem(m, new Proxy({ sound: (n) => { heard[n] = (heard[n] || 0) + 1; } }, { get: (o, k) => o[k] || (() => {}) }));
  const res = {};
  for (const e of es.ents.filter((x) => /^func_breakable/.test(x.cls) && x.body >= 0)) {
    const q = es.bodies[e.body], c = q.wmin.map((x, k) => (x + q.wmax[k]) / 2), size = q.wmin.map((x, k) => q.wmax[k] - x), thin = size.indexOf(Math.min(...size));
    const s = c.slice(), t = c.slice(); s[thin] = q.wmin[thin] - 20; t[thin] = q.wmax[thin] + 5;
    const swing = () => { const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false }; es.traceBodies(s, t, [0, 0, 0], tr); return tr; };
    const tr = swing(); let n = 0, k = 'trace misses it';
    if (tr.body === e.body) {
      while (e.alive && !(e.st.glass) && n < 50) { es.hurt(e.body, 20, 'bullet', s.map((x, i) => x + (t[i] - x) * tr.fraction)); n++; }
      const g = e.st.glass, broken = () => [...g.s].filter((x) => x === -1).length; let a = 0;
      if (g) { a = broken(); for (let i = 0; i < 30; i++) es.update(1 / 60, null); }
      k = `${e.cls} hp ${e.kv.health} material ${e.kv.material ?? '-'}: ${n} hit(s)${g ? `, panes ${g.nw}x${g.nh}: ${a} at once, ${broken()} later` : ''}, ${swing().body === e.body ? 'STILL BLOCKS' : 'open'}`;
    }
    res[k] = (res[k] || 0) + 1;
  }
  console.log('==', name.split('/').pop(), JSON.stringify(heard)); for (const k in res) console.log('  ', res[k], 'x', k);
}));
process.exit(0);
