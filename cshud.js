// What Counter-Strike: Source draws of a gun on the screen: the rounds at the lower right (hudlayout.res HudAmmo, clientscheme.res) and the
// scope: a lens over a square as high as the screen, its corners cut by an arc, black beside it, two thin lines. Units: the screen is 480 high.
import { decodeVtf } from './bsp.js';
const INK = 'rgb(255,176,0)';
export class CsHud {
  constructor(files, cs) {
    this.files = files; this.cs = cs; this.now = ''; this.seen = '';
    [this.count, this.glass] = ['ammoHud', 'csScope'].map((id) => { const c = document.createElement('canvas'); c.id = id; Object.assign(c.style, { position: 'fixed', pointerEvents: 'none', display: 'none' }); return c; });
    if (!cs.FONT) { this.ready = true; return; } // CS:GO's own is not among its files as a font
    const f = new FontFace('Counter-Strike', files.get(cs.FONT)); f.load().then(() => { document.fonts.add(f); this.ready = true; this.now = ''; }).catch((err) => console.warn('font', err));
  }
  remove() { this.count.remove(); this.glass.remove(); }
  draw(g, scoped, w, h, dpr) {
    const now = g ? `${g.id} ${g.clip} ${g.left} ${g.burst ? 1 : 0} ${h} ${dpr}` : 'off'; if (now !== this.now && (this.ready || !g)) { this.now = now; this._count(g, h, dpr); }
    const seen = scoped ? `${w} ${h} ${dpr}` : 'off'; if (seen !== this.seen) { this.seen = seen; if (scoped) this._scope(w, h, dpr); this.glass.style.display = scoped ? 'block' : 'none'; }
  }
  _count(g, h, dpr) {
    const c = this.count, u = h / 480; c.style.display = g ? 'block' : 'none'; if (!g) return;
    c.width = Math.round(142 * u * dpr); c.height = Math.round(25 * u * dpr); Object.assign(c.style, { width: 142 * u + 'px', height: 25 * u + 'px', left: 'auto', bottom: 'auto', right: 15 * u + 'px', top: 446 * u + 'px' });
    const x = c.getContext('2d'); x.scale(u * dpr, u * dpr); x.fillStyle = 'rgba(0,0,0,0.376)'; x.beginPath(); x.roundRect(0, 0, 142, 25, 4); x.fill();
    x.fillStyle = INK; x.textBaseline = 'alphabetic'; x.font = '100px "Counter-Strike", sans-serif'; const m = x.measureText('0'), size = 28 * 100 / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent), up = m.fontBoundingBoxAscent * size / 100; x.font = `${size}px "Counter-Strike", sans-serif`;
    if (g.clip === undefined) { x.fillText(String(g.left), 8, -4 + up); return; } x.fillText(String(g.clip), 8, -4 + up); x.fillText(String(g.left), 63, -4 + up); x.fillRect(53, 3, 2, 20);
  }
  _scope(w, h, dpr) {
    const c = this.glass, W = c.width = Math.round(w * dpr), H = c.height = Math.round(h * dpr), x = c.getContext('2d'); Object.assign(c.style, { left: 0, top: 0, width: w + 'px', height: h + 'px' });
    const [lens, arc] = this.pics = this.pics || this.cs.SCOPE.map((p) => { const t = decodeVtf(this.files.get(p), 1024), k = document.createElement('canvas'); k.width = t.w; k.height = t.h; k.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(t.data), t.w, t.h), 0, 0); return k; });
    const r = H / 2, l = W / 2 - r; x.drawImage(lens, l, 0, H, H);
    for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { x.setTransform(a, 0, 0, b, W / 2, r); x.drawImage(arc, 0, 0, r, r); } x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = '#000'; if (l > 0) { x.fillRect(0, 0, Math.ceil(l), H); x.fillRect(Math.floor(W - l), 0, Math.ceil(l), H); }
    const t = Math.max(1, Math.round(dpr)); x.fillRect(0, Math.round(r - t / 2), W, t); x.fillRect(Math.round(W / 2 - t / 2), 0, t, H);
  }
}
