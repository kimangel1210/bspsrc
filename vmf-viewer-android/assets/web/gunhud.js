// What TF2 draws of a gun on the screen: the ammo count at the lower right and the sniper's scope. Places and sizes after the game's own files
// (hudlayout.res, hudammoweapons.res, hudanimations_tf.txt, ammo_*_bg.vmt), in its units: the screen is 480 high. Shapes and glass after the public
// SDK's shaders (distance alpha, Refract, UnlitTwoTexture) and tf_hud_ammostatus.cpp, tf_hud_scope.cpp.
import { decodeVtf } from './bsp.js';
const H = 'materials/hud/', T = 'tf/resource/';
export const HUD_FILES = [...['ammo_area_mask', 'gradient_red', 'gradient_blue', 'scope_sniper_ul', 'scope_normal_ul', 'sniperscope_numbers', 'sniperscope_numbers2'].map((n) => H + n + '.vtf'), T + 'tf2build.ttf', T + 'tf2.ttf'];
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** a picture at u, v (0..1), between its dots */
function at(t, u, v, k) {
  const x = Math.max(0, Math.min(t.w - 1, u * t.w - 0.5)), y = Math.max(0, Math.min(t.h - 1, v * t.h - 0.5)), i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, p = (a, b) => t.data[(Math.min(t.h - 1, b) * t.w + Math.min(t.w - 1, a)) * 4 + k];
  return (p(i, j) * (1 - f) + p(i + 1, j) * f) * (1 - g) + (p(i, j + 1) * (1 - f) + p(i + 1, j + 1) * f) * g;
}
/** the ground of the count, w x h dots: a colour in the shape of the mask, whose alpha says how far its edge is; an outline, a shadow */
export function ground(mask, colour, w, h) {
  const out = new Uint8ClampedArray(w * h * 4), line = [0.9 * 255, 0.9 * 255, 0.8 * 255];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w, v = (y + 0.5) / h, d = at(mask, u, v, 3) / 255, o = (y * w + x) * 4; let c = [0, 1, 2].map((k) => at(colour, u, v, k)), a = smooth(0.3, 0.45, d);
    if (d >= 0.4 && d <= 0.65) { const f = d <= 0.525 ? smooth(0.4, 0.525, d) : smooth(0.65, 0.525, d); c = c.map((q, k) => q + (line[k] - q) * f); }
    const s = 0.45 * smooth(0.03, 0.5, at(mask, u - 0.001, v - 0.001, 3) / 255); // the shadow, black
    out[o] = c[0] * a; out[o + 1] = c[1] * a; out[o + 2] = c[2] * a; const A = s + (1 - s) * a; if (A > 0) for (let k = 0; k < 3; k++) out[o + k] /= A; out[o + 3] = A * 255;
  }
  return out;
}
export class GunHud {
  /** files: the bundle's (path -> bytes) */
  constructor(files) {
    const pic = (n) => decodeVtf(files.get(H + n + '.vtf'), 1024); this.pics = Object.fromEntries(['ammo_area_mask', 'gradient_red', 'gradient_blue', 'scope_sniper_ul', 'scope_normal_ul', 'sniperscope_numbers', 'sniperscope_numbers2'].map((n) => [n, pic(n)]));
    const c = this.canvas = document.createElement('canvas'); c.id = 'ammoHud'; Object.assign(c.style, { position: 'fixed', pointerEvents: 'none', display: 'none' });
    this.ready = Promise.all([['TF2 Build', 'tf2build'], ['TF2', 'tf2']].map(async ([n, f]) => { const x = new FontFace(n, files.get(T + f + '.ttf')); await x.load(); document.fonts.add(x); })).then(() => { this.fonts = true; this.now = ''; });
    this.now = ''; this.grounds = new Map();
  }
  hide() { if (this.now !== 'off') { this.now = 'off'; this.canvas.style.display = 'none'; } }
  _ground(red, w, h) {
    const k = `${red} ${w} ${h}`; if (!this.grounds.has(k)) { if (this.grounds.size > 8) this.grounds.clear(); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(ground(this.pics.ammo_area_mask, this.pics[red ? 'gradient_red' : 'gradient_blue'], w, h), w, h), 0, 0); this.grounds.set(k, c); }
    return this.grounds.get(k);
  }
  // a label: at the bottom right or left of its box, as tall as the game's letters of that height are (ascent and descent together)
  _text(g, s, font, tall, right, x, y, w, h, colour) {
    g.font = `100px "${font}"`; const m = g.measureText('0'), all = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent, size = tall * 100 / all; g.font = `${size}px "${font}"`; g.fillStyle = colour; g.textAlign = right ? 'right' : 'left'; g.textBaseline = 'alphabetic';
    g.fillText(s, right ? x + w : x, y + h - m.fontBoundingBoxDescent * size / 100);
  }
  /** clip: -1 when the gun has none; most: all one can have, clip and carried; t: seconds; high, dpr: the window's */
  draw({ clip, left, most, red, t, high, dpr }) {
    if (!this.fonts) return; const total = left + Math.max(0, clip), warn = most * 0.4, low = total < Math.round(warn), adj = low ? Math.round((warn - total) / warn * 5) : 0;
    const p = t % 0.25, glow = !low ? 0 : p < 0.075 ? p / 0.075 : p < 0.125 ? 1 : p < 0.2 ? 1 - (p - 0.125) / 0.075 : 0, now = `${clip} ${left} ${red} ${high} ${dpr} ${adj} ${glow.toFixed(1)}`;
    if (now === this.now) return; this.now = now;
    const u = high / 480, k = u * dpr, pad = 6, c = this.canvas, g = c.getContext('2d'), W = Math.round((94 + pad * 2) * k), Hh = Math.round((45 + pad * 2) * k); if (c.width !== W || c.height !== Hh) { c.width = W; c.height = Hh; }
    Object.assign(c.style, { display: 'block', left: 'auto', top: 'auto', width: `${W / dpr}px`, height: `${Hh / dpr}px`, right: `${(95 - 94 - pad) * u}px`, bottom: `${(55 - 45 - pad) * u}px` });
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, Hh); g.setTransform(k, 0, 0, k, pad * k, pad * k); const w = Math.round(90 * k), h = Math.round(45 * k);
    if (glow > 0) { g.globalAlpha = glow; g.drawImage(this._ground(true, w, h), 4 - adj, -adj, 90 + 2 * adj, 45 + 2 * adj); g.globalAlpha = 1; }
    g.drawImage(this._ground(red, w, h), 4, 0, 90, 45); const tan = 'rgb(235,226,202)';
    if (clip >= 0) {
      this._text(g, String(clip), 'TF2 Build', 44, true, 5, 1, 55, 40, 'rgb(0,0,0)'); this._text(g, String(clip), 'TF2 Build', 44, true, 4, 0, 55, 40, tan);
      this._text(g, String(left), 'TF2', 18, false, 60, 9, 40, 27, 'rgba(0,0,0,0.77)'); this._text(g, String(left), 'TF2', 18, false, 59, 8, 40, 27, tan);
    } else { this._text(g, String(left), 'TF2 Build', 44, true, 1, 3, 84, 40, 'rgb(0,0,0)'); this._text(g, String(left), 'TF2 Build', 44, true, 0, 2, 84, 40, tan); }
  }
}
/** the scope, laid over the finished picture: `see(uv)` is that picture. A quarter of it is drawn, the others are its mirror images */
export const SCOPE_GLSL = `
  uniform sampler2D scopeTint; uniform sampler2D scopeBend; uniform sampler2D scopeBar; uniform sampler2D scopeBars; uniform float scopeWide; uniform float scopeCharge;
  vec3 scoped(vec2 uv) {
    vec2 p = vec2((uv.x - 0.5) * scopeWide * 0.75 + 0.5, 1.0 - uv.y); if (p.x < 0.0 || p.x > 1.0) return vec3(0.0); // 4 to 3; black beside it
    vec2 q = 1.0 - abs(p * 2.0 - 1.0); vec4 n = texture2D(scopeBend, q); vec3 tint = 2.0 * pow(texture2D(scopeTint, q).rgb, vec3(2.2)); vec2 b = (n.xy * 2.0 - 1.0) * n.a * 0.1; b.y = -b.y; const float h = 1.0 / 1024.0;
    vec3 c = 0.4444 * see(uv + b + vec2(-h, h)) + 0.2222 * see(uv + b + vec2(2.0 * h, h)) + 0.2222 * see(uv + b + vec2(-h, -2.0 * h)) + 0.1111 * see(uv + b + vec2(2.0 * h, -2.0 * h));
    vec3 o = mix(see(uv), pow(min(pow(c, vec3(2.2)) * tint, 1.0), vec3(1.0 / 2.2)), n.a);
    vec2 m = vec2((uv.x - 0.5) * scopeWide * 480.0 / 64.0 - 1.0, ((0.5 - uv.y) * 480.0 + 64.0) / 128.0); // the charge, 64 to the right of the middle
    if (m.x > 0.0 && m.x < 1.0 && m.y > 0.0 && m.y < 1.0) o += texture2D(scopeBar, vec2(m.x, (m.y - 0.5) * 0.25 + 0.5 + (1.0 - scopeCharge) * 0.8 + 0.6)).rgb * texture2D(scopeBars, m).rgb;
    return o;
  }`;
