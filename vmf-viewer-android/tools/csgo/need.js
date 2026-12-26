// Which of CS:GO's files a map reads, followed through its materials and models. In the page csgofiles.html (pagemake.mjs puts it there) and in tests.
// get(path) -> bytes or null: a game file; has(path); map: a Blob
const lat = new TextDecoder('latin1'), norm = (s) => s.toLowerCase().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\//, '');
class Need {
  constructor(has, get, all = []) { this.all = all; this.has = has; this.get = get; this.want = new Set(); this.seen = new Set(); this.lost = new Set(); }
  add(p) { if (this.has(p)) { this.want.add(p); return true; } return false; }
  // everything a material names that is a picture or another material
  async text(t, pak) {
    for (const m of t.replace(/\/\/[^\n]*/g, '').matchAll(/"([^"\n]*)"|([^\s{}"]+)/g)) {
      const v = norm(m[1] ?? m[2]).replace(/^materials\//, '').replace(/\.(vtf|vmt)$/, ''); if (v.length < 3 || /^[\d.\s[\]-]+$/.test(v)) continue;
      this.add(`materials/${v}.vtf`); this.add(`materials/${v}.hdr.vtf`); if (this.has(`materials/${v}.vmt`) || (pak && pak.has(`materials/${v}.vmt`))) await this.material(v, pak);
    }
  }
  async material(name, pak) {
    const p = `materials/${norm(name).replace(/^materials\//, '').replace(/\.vmt$/, '')}.vmt`; if (this.seen.has(p)) return true; this.seen.add(p);
    const own = pak && pak.has(p) ? await pak.get(p) : null, b = own || (this.add(p) ? await this.get(p) : null); if (!b) return false;
    await this.text(lat.decode(b), pak); return true;
  }
  async model(name, pak) {
    const base = norm(name).replace(/\.mdl$/, ''), p = base + '.mdl'; if (this.seen.has(p)) return; this.seen.add(p);
    if (!(pak && pak.has(p))) for (const e of ['.mdl', '.vvd', '.dx90.vtx', '.phy', '.ani']) this.add(base + e);
    const b = pak && pak.has(p) ? await pak.get(p) : this.has(p) ? await this.get(p) : null; if (!b) { this.lost.add(p); return; } if (b.length < 408) return;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), i = (o) => v.getInt32(o, true), str = (o) => { let e = o; while (e < b.length && b[e]) e++; return norm(lat.decode(b.subarray(o, e))); };
    const cds = []; for (let k = 0; k < i(212); k++) cds.push(str(i(i(216) + k * 4)));
    for (let k = 0; k < i(204); k++) { const o = i(208) + k * 64, t = str(o + i(o)); let ok = false; for (const c of ['', ...cds]) ok = (await this.material(c + t, pak)) || ok; if (!ok) this.lost.add(`${p}: ${t}`); }
    for (let k = 0; k < i(336); k++) { const o = i(340) + k * 8; await this.model(str(o + i(o + 4)), pak); }
  }
  async map(blob) {
    const rd = async (o, n) => new Uint8Array(await blob.slice(o, o + n).arrayBuffer()), h = new DataView((await rd(0, 1036)).buffer), lump = (k) => rd(h.getInt32(8 + k * 16, true), h.getInt32(12 + k * 16, true));
    const pak = await this.pak(rd, h.getInt32(8 + 640, true), h.getInt32(12 + 640, true));
    for (const n of lat.decode(await lump(43)).split('\0')) if (n && !(await this.material(n, pak))) this.lost.add('material ' + n);
    for (const p of pak.names) if (p.endsWith('.vmt')) await this.material(p.slice(10), pak); else if (p.endsWith('.mdl')) await this.model(p, pak);
    const ents = lat.decode(await lump(0)); await this.sounds(ents);
    for (const m of ents.matchAll(/"([^"]*)"\s*"([^"]*)"/g)) {
      const k = m[1].toLowerCase(), v = norm(m[2]); if (!v || v.length < 4) continue;
      if (k === 'skyname') { for (const f of ['rt', 'bk', 'lf', 'ft', 'up', 'dn']) for (const e of ['', '_hdr']) await this.material(`skybox/${v}${e}${f}`, pak); continue; }
      if (/\.mdl$/.test(v)) await this.model(v, pak); else if (/\.(vmt|spr)$/.test(v)) await this.material(v.replace(/\.spr$/, ''), pak);
      else if (/\.(raw|wav|mp3|vbsp|nut|txt)$/.test(v)) { for (const d of ['', 'sound/', 'materials/correction/', 'materials/', 'scripts/vscripts/']) this.add(d + v); } else if (!/\s/.test(v)) await this.material(v, pak);
    }
    const g = await lump(35), gv = new DataView(g.buffer), n = g.length > 4 ? gv.getInt32(0, true) : 0;
    for (let k = 0; k < n; k++) {
      const o = 4 + k * 16, id = gv.getUint32(o, true), at = gv.getInt32(o + 8, true), len = gv.getInt32(o + 12, true); if (id !== 0x73707270 && id !== 0x64707270) continue; // static and detail props
      const b = await rd(at, Math.min(len, 4 + 128 * 8192)), c = new DataView(b.buffer).getInt32(0, true);
      for (let j = 0; j < c && 4 + j * 128 + 128 <= b.length; j++) { const s = lat.decode(b.subarray(4 + j * 128, 132 + j * 128)).split('\0')[0]; if (s) await this.model(s, pak); }
    }
  }
  // soundscapes and named sounds, where the scripts can be read as text (this.scripts: name -> its block)
  async sounds(ents) {
    if (!this.blocks) {
      this.blocks = new Map(); this.shut = [];
      for (const p of this.all || []) if (/^scripts\/(soundscapes[^/]*\.(txt|vsc)|game_sounds_(ambient|world|physics|music|ambient_generic)[^/]*\.txt)$/.test(p)) {
        const t = lat.decode(await this.get(p)); if ((t.match(/"/g) || []).length < 4) { this.shut.push(p); continue; }
        for (let d = 0, i = 0, name = '', from = 0; i < t.length; i++) { const c = t[i]; if (c === '/' && t[i + 1] === '/') { while (i < t.length && t[i] !== '\n') i++; } else if (c === '"') { const e = t.indexOf('"', i + 1); if (e < 0) break; if (!d) name = t.slice(i + 1, e).toLowerCase(); i = e; } else if (c === '{') { if (!d++) from = i; } else if (c === '}' && !--d) this.blocks.set(name, (this.blocks.get(name) || '') + t.slice(from, i)); } // two scripts may have the same name (de_nuke, old and new): all of them
      }
    }
    const done = new Set(), go = (n) => { n = n.toLowerCase(); if (done.has(n)) return; done.add(n); const b = this.blocks.get(n); if (!b) return;
      for (const m of b.matchAll(/"([^"]*)"\s+"([^"]*)"/g)) { const v = norm(m[2]).replace(/^[*#@<>^)}$!?&~`+(%]+/, ''); if (/\.(wav|mp3)$/.test(v)) this.add('sound/' + v); else if (/^(name|soundscape|wave|sound)$/i.test(m[1])) go(m[2]); } };
    for (const m of ents.matchAll(/"(soundscape|message|[^"]*sound[^"]*)"\s*"([^"]+)"/gi)) go(m[2]);
  }
  // the files packed in the map: an uncompressed zip
  async pak(rd, ofs, len) {
    const at = new Map(), end = Math.min(len, 70000), t = await rd(ofs + len - end, end); let e = t.length - 22; const tv = new DataView(t.buffer); while (e >= 0 && tv.getUint32(e, true) !== 0x06054b50) e--;
    if (e >= 0) { const size = tv.getUint32(e + 12, true), d = await rd(ofs + tv.getUint32(e + 16, true), size), v = new DataView(d.buffer);
      for (let o = 0; o + 46 <= d.length && v.getUint32(o, true) === 0x02014b50;) { const n = v.getUint16(o + 28, true); if (!v.getUint16(o + 10, true)) at.set(norm(lat.decode(d.subarray(o + 46, o + 46 + n))), [v.getUint32(o + 42, true), v.getUint32(o + 24, true)]); o += 46 + n + v.getUint16(o + 30, true) + v.getUint16(o + 32, true); } }
    return { names: [...at.keys()], has: (p) => at.has(p), get: async (p) => { const [o, n] = at.get(p), l = new DataView((await rd(ofs + o, 30)).buffer); return rd(ofs + o + 30 + l.getUint16(26, true) + l.getUint16(28, true), n); } };
  }
  /** the hands the knife is held in: gloves and sleeves are models of their own, and which player wears which is told by these scripts */
  async hands() {
    for (const p of this.all) if (/^models\/weapons\/v_models\/arms\/(?!.*_icon)[^.]*\.mdl$/.test(p) || /^models\/weapons\/(ct|t)_arms[a-z0-9_]*\.mdl$/.test(p) || /^models\/weapons\/v_knife_default_(ct|t)\.mdl$/.test(p)) await this.model(p);
    for (const p of this.all) if (/^scripts\/items\/|^scripts\/[^/]*(viewmodel|playermodel|arms)[^/]*$/.test(p)) this.want.add(p);
  }
  /** what every map shares: the scripts, footsteps, knocks, the knife and hands, marks, dust */
  async common() {
    const all = this.all;
    for (const p of all) if (/^scripts\/[^/]*\.(txt|vsc)$|^scripts\/vscripts\/|^sound\/(player\/(footsteps\/|land|jumpland)|weapons\/knife\/|physics\/)/.test(p)) this.want.add(p);
    for (const m of all) if (/^models\/weapons\/(v_knife_default_(ct|t)|ct_arms|t_arms)\.mdl$/.test(m)) await this.model(m);
    const d = this.has('scripts/decals_subrect.txt') && await this.get('scripts/decals_subrect.txt'); if (d) await this.text(lat.decode(d).replace(/"[^"]*(blood|flesh|paint)[^"]*"/gi, ''));
    for (const n of ['fleck_cement1', 'fleck_cement2', 'fleck_wood1', 'fleck_wood2', 'fleck_glass1', 'fleck_glass2', 'fleck_tile1', 'fleck_tile2', 'spark', 'yellowflare']) await this.material('effects/' + n);
    for (const n of ['particle/particle_smokegrenade', 'particle/particle_noisesphere', 'cable/cable', 'cable/rope', 'sprites/glow', 'sprites/light_glow02', 'sprites/glow_test02']) await this.material(n);
  }
}
