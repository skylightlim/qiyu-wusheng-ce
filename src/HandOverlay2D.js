// HandOverlay2D：赛博水墨手部骨骼、指尖拖墨、掌心状态图标、悬停蓄力环。全屏透明画布，不吃点击。
import { BONES } from './VisionController.js';
const TAU = Math.PI * 2, TIPS = [4, 8, 12, 16, 20];
const COL = { open: '#ffd98a', pinch: '#ffc04a', fist: '#8ff0e6', none: '#dfe9ee', point: '#ffe7b8', held: '#ffc04a' };
const HELD = new Set(['candle', 'cloth', 'mallet']);

export class HandOverlay2D {
  constructor(canvas) { this.c = canvas; this.x = canvas.getContext('2d'); this.trails = new Map(); this.rings = []; this.t = 0; this.dirty = false; this.resize(); }
  resize() { this.d = Math.min(1, 1920 / window.innerWidth) * Math.min(window.devicePixelRatio || 1, 1.25); this.w = window.innerWidth; this.h = window.innerHeight; this.c.width = Math.round(this.w * this.d); this.c.height = Math.round(this.h * this.d); }
  clear() { this.trails.clear(); this.rings.length = 0; this.dirty = true; }
  ring(x, y, col = '#ffd98a') { this.rings.push({ x, y, col, t: 0 }); }

  // hands: VisionController.hands；mode(h) → 'candle' | 'cloth' | 'mallet'（手里有器具） | 'grab'（捏着盏） | 'aim'；dwell(h) → 0..1
  draw(dt, hands, mode, dwell) {
    const c = this.x, W = this.w, H = this.h; this.t += dt; const any = hands.length || this.trails.size || this.rings.length; if (!any && !this.dirty) { if (this.c.style.display !== 'none') this.c.style.display = 'none'; return; } this.dirty = !!any; if (this.c.style.display) this.c.style.display = '';
    c.setTransform(this.d, 0, 0, this.d, 0, 0); c.clearRect(0, 0, W, H); c.lineCap = c.lineJoin = 'round';
    const live = new Set();
    for (const h of hands) {
      if (!h.pts) continue; live.add(h.id); const m = mode(h), col = HELD.has(m) ? COL.held : COL[h.gesture] || COL.none, cx = h.x * W, cy = h.y * H;
      // 骨骼统一缩放到约 0.13 屏高的掌长，远近一样清楚
      const k = (H * 0.115) / Math.max(0.02, h.palmW * W), P = h.pts.map((p) => [cx + p[0] * W * k, cy + p[1] * W * k]);
      this._trail(h, P, col); this._bones(P, col, H);
      this._icon(h, m, cx, cy, col, H, dwell(h));
    }
    for (const [id, tr] of this.trails) { if (!live.has(id)) { for (const q of tr) q.shift(); if (!tr.some((q) => q.length > 1)) this.trails.delete(id); else this._drawTrail(tr, '#ffd98a'); } }
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.t += dt / 0.5; if (r.t >= 1) { this.rings.splice(i, 1); continue; } c.globalAlpha = 1 - r.t; c.strokeStyle = r.col; c.lineWidth = 6 * (1 - r.t) + 1; c.beginPath(); c.arc(r.x, r.y, H * (0.05 + 0.07 * r.t), 0, TAU); c.stroke(); } c.globalAlpha = 1;
  }
  _trail(h, P, col) { let t = this.trails.get(h.id); if (!t) this.trails.set(h.id, (t = TIPS.map(() => []))); TIPS.forEach((i, n) => { t[n].push(P[i]); if (t[n].length > 13) t[n].shift(); }); this._drawTrail(t, col); }
  _drawTrail(t, col) { const c = this.x; c.strokeStyle = col; for (const q of t) for (let i = 1; i < q.length; i++) { const k = i / q.length; c.globalAlpha = 0.34 * k * k; c.lineWidth = 1 + 9 * k; c.beginPath(); c.moveTo(...q[i - 1]); c.lineTo(...q[i]); c.stroke(); } c.globalAlpha = 1; }
  _bones(P, col, H) {
    const c = this.x, u = H / 1080; c.strokeStyle = col;
    for (const [w, a] of [[15, 0.1], [8, 0.22]]) { c.globalAlpha = a; c.lineWidth = w * u; c.beginPath(); for (const [i, j] of BONES) { c.moveTo(...P[i]); c.lineTo(...P[j]); } c.stroke(); }
    // 笔锋：每根骨由粗到细
    c.globalAlpha = 0.95; c.fillStyle = col; for (const [i, j] of BONES) { const a = P[i], b = P[j], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, w0 = 3.1 * u, w1 = 1.3 * u; c.beginPath(); c.moveTo(a[0] + nx * w0, a[1] + ny * w0); c.lineTo(b[0] + nx * w1, b[1] + ny * w1); c.lineTo(b[0] - nx * w1, b[1] - ny * w1); c.lineTo(a[0] - nx * w0, a[1] - ny * w0); c.fill(); }
    P.forEach((p, i) => { const tip = TIPS.includes(i); c.globalAlpha = tip ? 0.25 : 0; if (tip) { c.beginPath(); c.arc(p[0], p[1], 15 * u, 0, TAU); c.fill(); } c.globalAlpha = 1; c.fillStyle = tip ? '#fffaf0' : col; c.beginPath(); c.arc(p[0], p[1], (tip ? 6 : 4.2) * u, 0, TAU); c.fill(); c.fillStyle = col; });
  }
  _icon(h, m, x, y, col, H, dw) {
    const c = this.x, u = H / 1080, t = this.t; c.save(); c.translate(x, y); c.scale(u, u); c.lineCap = 'round'; c.lineJoin = 'round';
    c.globalAlpha = HELD.has(m) ? 0.3 : 0.6; c.fillStyle = 'rgba(8,14,30,.62)'; c.beginPath(); c.arc(0, 0, 40, 0, TAU); c.fill(); c.globalAlpha = 1; c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 4;
    if (m === 'grab') { for (let i = 0; i < 4; i++) { const a = t * 2.4 + (i * TAU) / 4; c.beginPath(); c.arc(0, 0, 32, a, a + 1.05); c.stroke(); } c.beginPath(); c.arc(0, 0, 9, 0, TAU); c.fill(); }
    else if (HELD.has(m)) { c.lineWidth = 6; c.beginPath(); c.arc(0, 0, 30, 0, TAU); c.stroke(); c.beginPath(); c.arc(0, 0, 8, 0, TAU); c.fill(); }
    else { c.globalAlpha = 0.9; c.beginPath(); c.arc(0, 0, 13, 0, TAU); c.stroke(); c.beginPath(); c.arc(0, 0, 4, 0, TAU); c.fill(); }
    c.globalAlpha = 1; if (dw > 0.01) { c.lineWidth = 11; c.strokeStyle = 'rgba(8,14,30,.7)'; c.beginPath(); c.arc(0, 0, 58, 0, TAU); c.stroke(); c.strokeStyle = '#ffd98a'; c.lineWidth = 8; c.beginPath(); c.arc(0, 0, 58, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, dw)); c.stroke(); }
    c.restore();
  }
}
