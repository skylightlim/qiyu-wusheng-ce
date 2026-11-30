// SoundHUD：第一幕「巨型朱金声浪鼓面」与标题屏声浪预览。
const TAU = Math.PI * 2;
export class SoundHUD {
  constructor(canvas) { this.c = canvas; this.x = canvas.getContext('2d'); this.mode = 'off'; this.hit = 0; this.t = 0; this.a = 0; this.resize(); }
  resize() { this.d = Math.min(1, 1920 / window.innerWidth); this.w = window.innerWidth; this.h = window.innerHeight; this.c.width = Math.round(this.w * this.d); this.c.height = Math.round(this.h * this.d); this.face = null; }
  geom() { return { x: this.w / 2, y: this.h * 0.455, r: this.h * 0.215 }; }
  inside(x, y) { const g = this.geom(); return Math.hypot(x - g.x, y - g.y) < g.r * 1.3; }
  beat() { this.hit = 1; }
  // 鼓面只画一次
  _face(R) {
    const S = Math.ceil(R * 2.5), c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), m = S / 2; x.translate(m, m);
    let g = x.createRadialGradient(-R * 0.3, -R * 0.4, R * 0.2, 0, 0, R * 1.13); g.addColorStop(0, '#ef5a3c'); g.addColorStop(0.75, '#c22f1c'); g.addColorStop(1, '#6e130b'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, R * 1.12, 0, TAU); x.fill();
    x.strokeStyle = '#ffcf6e'; x.lineWidth = R * 0.02; x.beginPath(); x.arc(0, 0, R * 1.11, 0, TAU); x.stroke();
    for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU, px = Math.cos(a) * R * 1.02, py = Math.sin(a) * R * 1.02, q = x.createRadialGradient(px - R * 0.01, py - R * 0.012, 0, px, py, R * 0.034); q.addColorStop(0, '#fff3c9'); q.addColorStop(0.5, '#edb64c'); q.addColorStop(1, '#8a5a14'); x.fillStyle = q; x.beginPath(); x.arc(px, py, R * 0.033, 0, TAU); x.fill(); }
    g = x.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.05, 0, 0, R * 0.93); g.addColorStop(0, '#fff6e2'); g.addColorStop(0.6, '#f0d9ad'); g.addColorStop(1, '#c7995a'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, R * 0.93, 0, TAU); x.fill();
    x.strokeStyle = 'rgba(150,50,20,.5)'; x.lineWidth = R * 0.012; for (const k of [0.86, 0.58]) { x.beginPath(); x.arc(0, 0, R * k, 0, TAU); x.stroke(); }
    x.strokeStyle = 'rgba(168,60,28,.6)'; x.lineWidth = R * 0.016; // 回云纹
    for (let i = 0; i < 12; i++) { x.save(); x.rotate((i / 12) * TAU); x.translate(0, -R * 0.72); x.beginPath(); for (let t = 0; t < 8; t += 0.25) { const q = R * 0.072 * (1 - t / 9); x.lineTo(Math.cos(t) * q, Math.sin(t) * q); } x.stroke(); x.restore(); }
    x.fillStyle = '#a8291a'; x.font = `${R * 0.62}px "QY Title","STKaiti","Kaiti SC",serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('威', 0, R * 0.03); return c;
  }
  draw(dt, mic, charge, thr) {
    this.t += dt; this.hit *= Math.exp(-dt * 7); const on = this.mode !== 'off'; this.a += ((on ? 1 : 0) - this.a) * (1 - Math.exp(-dt * (on ? 6 : 10))); const c = this.x;
    if (this.a < 0.01) { if (this.dirty) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.c.width, this.c.height); this.dirty = false; this.c.style.display = 'none'; } return; }
    this.c.style.display = '';
    this.dirty = true; c.setTransform(this.d, 0, 0, this.d, 0, 0); c.clearRect(0, 0, this.w, this.h); if (on) this.show = this.mode; this.show === 'shout' ? this._shout(mic, charge, thr) : this._title(mic);
  }
  _v(mic, i) { const n = mic.hist.length; return mic.hist[(mic.hi - i + n * 2) % n]; }
  _title(mic) { // 横贯底部的墨线声浪
    const c = this.x, W = this.w, H = this.h, y = H * 0.945, N = 90; c.globalAlpha = this.a; c.lineJoin = 'round'; c.strokeStyle = '#ffd98a'; c.lineWidth = H * 0.003; c.beginPath();
    for (let i = 0; i <= N * 2; i++) { const k = Math.abs(i - N) / N, v = mic.live ? Math.min(1, this._v(mic, Math.floor(k * 100)) / Math.max(0.06, mic.shoutThr)) : 0.04, px = (i / (N * 2)) * W, am = (v * (1 - k * 0.7) + 0.03) * H * 0.034, py = y + Math.sin(i * 0.9 + this.t * 7) * am; i ? c.lineTo(px, py) : c.moveTo(px, py); } c.stroke(); c.globalAlpha = 1;
  }
  _shout(mic, charge, thr) {
    const c = this.x, g = this.geom(), lv = mic.live ? Math.min(1.25, mic.level / Math.max(0.02, thr)) : 0, p = 1 + lv * 0.05 + this.hit * 0.07; c.save(); c.globalAlpha = this.a; c.translate(g.x, g.y); const R = g.r;
    let gl = c.createRadialGradient(0, 0, R, 0, 0, R * (1.9 + lv * 0.4)); gl.addColorStop(0, `rgba(255,150,60,${0.28 + 0.4 * Math.min(1, lv) + this.hit * 0.3})`); gl.addColorStop(1, 'rgba(255,120,40,0)'); c.fillStyle = gl; c.beginPath(); c.arc(0, 0, R * 2.3, 0, TAU); c.fill();
    // 放射声浪
    const N = 132; c.lineCap = 'round'; c.lineWidth = R * 0.026; for (let i = 0; i < N; i++) { const a = (i / N) * TAU - Math.PI / 2, k = Math.min(i, N - i) / (N / 2), v = mic.live ? Math.min(1.4, this._v(mic, Math.floor(k * 70)) / Math.max(0.03, thr)) : 0.1 + 0.08 * Math.sin(i * 0.6 + this.t * 5), len = R * (0.03 + 0.46 * v * (0.75 + 0.25 * Math.sin(i * 2.1 + this.t * 9)) + this.hit * 0.1), r0 = R * 1.34; c.strokeStyle = v > 1 ? '#ffe9ae' : v > 0.55 ? '#ffb04a' : '#e8553a'; c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * (r0 + len), Math.sin(a) * (r0 + len)); c.stroke(); }
    // 充能环
    c.lineWidth = R * 0.09; c.lineCap = 'butt'; c.strokeStyle = 'rgba(10,14,28,.72)'; c.beginPath(); c.arc(0, 0, R * 1.225, 0, TAU); c.stroke(); if (charge > 0.005) { c.lineCap = 'round'; c.strokeStyle = '#ffd468'; c.shadowColor = '#ffb030'; c.shadowBlur = 26; c.beginPath(); c.arc(0, 0, R * 1.225, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, charge)); c.stroke(); c.shadowBlur = 0; }
    if (!this.face || this.faceR !== R) { this.face = this._face(R); this.faceR = R; } const S = this.face.width * p; c.drawImage(this.face, -S / 2, -S / 2, S, S); c.restore();
  }
}
