// ?gpu: where the time of a frame goes, on this computer: the page's own (js) and the graphics card's, part by part. Only for looking into slowness.
export class GpuTime {
  constructor() {
    this.box = document.createElement('div'); this.box.style.cssText = 'position:fixed;left:8px;top:60px;z-index:99;background:rgba(0,0,0,.7);color:#fff;font:13px/1.45 monospace;padding:8px 10px;white-space:pre;pointer-events:none'; document.body.append(this.box);
    this.sum = {}; this.js = 0; this.most = 0; this.n = 0; this.t = performance.now(); this.wait = []; this.on = null; this.calls = 0; this.tris = 0;
  }
  start(r) {
    if (this.r !== r) { this.r = r; this.gl = r.getContext(); this.x = this.gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.wait = []; r.info.autoReset = false; }
    r.info.reset(); this.t0 = performance.now(); this.read();
  }
  /** what is drawn from here on counts as name; null: nothing more this frame */
  part(name) {
    if (!this.x) return; const { gl, x } = this;
    if (this.on) { gl.endQuery(x.TIME_ELAPSED_EXT); this.on = null; }
    if (name && this.wait.length < 90) { const q = gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, q); this.wait.push([name, q]); this.on = q; }
  }
  read() {
    const { gl, x } = this; if (!x) return; const off = gl.getParameter(x.GPU_DISJOINT_EXT);
    while (this.wait.length && gl.getQueryParameter(this.wait[0][1], gl.QUERY_RESULT_AVAILABLE)) { const [name, q] = this.wait.shift(); if (!off) this.sum[name] = (this.sum[name] || 0) + gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); }
  }
  end() {
    this.part(null); const js = performance.now() - this.t0; this.js += js; this.most = Math.max(this.most, js); this.n++; this.calls = this.r.info.render.calls; this.tris = this.r.info.render.triangles; const now = performance.now();
    if (now - this.t < 1000) return; const f = (v) => (v / this.n).toFixed(2).padStart(6), all = Object.values(this.sum).reduce((a, b) => a + b, 0), g = this.gl, d = g.getExtension('WEBGL_debug_renderer_info');
    this.box.textContent = `${(this.n / (now - this.t) * 1000).toFixed(0)} fps   ${g.drawingBufferWidth}x${g.drawingBufferHeight}\njs   ${f(this.js)} ms (most ${this.most.toFixed(1)})\ngpu  ${this.x ? f(all) + ' ms' : 'not told here'}\n${Object.entries(this.sum).map(([k, v]) => `  ${k.padEnd(8)}${f(v)}`).join('\n')}\n${this.calls} draws  ${(this.tris / 1000).toFixed(0)}k triangles\n${d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL).slice(0, 60) : ''}`;
    this.sum = {}; this.js = this.most = this.n = 0; this.t = now;
  }
}
