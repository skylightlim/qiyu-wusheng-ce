// FX：覆盖在 3D 之上的 2D 画布（水墨波纹、飞尘、聚焦圈、拍案墨溅）。仅在有效果时重绘。
function puff() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d'),
    g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(214,190,156,.55)');
  g.addColorStop(1, 'rgba(214,190,156,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return c;
}
export class FX {
  constructor(canvas) {
    this.c = canvas;
    this.x = canvas.getContext('2d');
    this.list = [];
    this.focus = null;
    this.spots = [];
    this.dirty = false;
    this.puff = puff();
    this.resize();
  }
  resize() {
    this.d = Math.min(window.devicePixelRatio || 1, 1920 / window.innerWidth, 1.25);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.c.width = this.w * this.d;
    this.c.height = this.h * this.d;
  }
  add(dur, draw) {
    this.list.push({ t: 0, dur, draw });
  }
  clear() {
    this.list.length = 0;
    this.focus = null;
    this.spots = [];
    this.dirty = true;
  }

  _inkRing(x, y, r, w, col, a, seed) {
    // 笔触环：粗细随方位起伏，似墨线一笔圈成
    const c = this.x,
      n = 72;
    c.save();
    c.translate(x, y);
    c.strokeStyle = col;
    c.lineCap = 'butt';
    const pt = (i) => {
      const t = (i / n) * Math.PI * 2 + seed,
        q = r * (1 + 0.013 * Math.sin(t * 3 + seed) + 0.007 * Math.sin(t * 5 + seed * 2.3));
      return [Math.cos(t) * q, Math.sin(t) * q * 0.95];
    };
    for (let i = 0; i < n; i++) {
      const t = i / n,
        k = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(t * Math.PI + seed * 0.7)), 0.8) * (0.75 + 0.25 * Math.sin(t * 19 + seed));
      const [x0, y0] = pt(i),
        [x1, y1] = pt(i + 1);
      c.globalAlpha = a * (0.45 + 0.55 * k);
      c.lineWidth = Math.max(0.4, w * k * 1.35);
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
    }
    c.globalAlpha = a * 0.16;
    c.lineWidth = w * 3;
    c.beginPath();
    for (let i = 0; i <= n; i++) {
      const [px, py] = pt(i);
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.stroke();
    c.restore();
  }
  // 完好：青白平滑水墨光环
  rippleClear(x, y) {
    const s = Math.random() * 9,
      u = this.h / 1080;
    for (let i = 0; i < 4; i++)
      this.add(1.15 + i * 0.12, (t) => {
        const q = Math.max(0, t - i * 0.1);
        if (q <= 0) return;
        const e = 1 - Math.pow(1 - q, 2.4);
        this._inkRing(x, y, (24 + e * (250 + i * 62)) * u, (9 * (1 - q) + 1.5) * u, i % 2 ? '#f2ffff' : '#8fe9f0', 0.95 * (1 - q) * (1 - i * 0.16), s + i);
      });
    this.add(0.35, (t) => {
      const c = this.x,
        r = 150 * u * (0.4 + t),
        g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(190,250,255,${0.7 * (1 - t)})`);
      g.addColorStop(1, 'rgba(150,240,250,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
    });
  }
  // 暗裂：朱红锯齿破碎冲击波
  rippleDull(x, y) {
    const u = this.h / 1080,
      R = Math.random,
      N = 46,
      jag = Array.from({ length: N }, () => 0.72 + R() * 0.56);
    for (let k = 0; k < 4; k++)
      this.add(0.85 + k * 0.12, (t) => {
        const q = Math.max(0, t * 1.12 - k * 0.11);
        if (q <= 0 || q > 1) return;
        const c = this.x,
          r = (30 + (1 - Math.pow(1 - q, 2.2)) * (330 + k * 70)) * u;
        c.save();
        c.translate(x, y);
        c.lineJoin = 'miter';
        c.globalAlpha = 1 - q;
        c.strokeStyle = k % 2 ? '#ffb199' : '#ff3b22';
        c.lineWidth = (13 * (1 - q) + 2) * u;
        c.beginPath();
        for (let i = 0; i <= N; i++) {
          const a = (i / N) * Math.PI * 2,
            rr = r * (i % 2 ? jag[i % N] * 1.06 : jag[i % N] * 0.86);
          i ? c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        c.closePath();
        c.stroke();
        c.restore();
      });
    for (let i = 0; i < 34; i++) {
      // 碎片
      const a = R() * 6.28,
        v = (180 + R() * 520) * u,
        z = (5 + R() * 15) * u,
        w = (R() - 0.5) * 14;
      this.add(0.7 + R() * 0.4, (t, T) => {
        const c = this.x,
          e = 1 - Math.pow(1 - t, 2);
        c.save();
        c.translate(x + Math.cos(a) * v * e, y + Math.sin(a) * v * e + 260 * u * T * T);
        c.rotate(w * T);
        c.globalAlpha = 1 - t;
        c.fillStyle = i % 3 ? '#ff4a2e' : '#ffd0a8';
        c.beginPath();
        c.moveTo(-z, -z * 0.5);
        c.lineTo(z, 0);
        c.lineTo(-z * 0.3, z * 0.8);
        c.fill();
        c.restore();
      });
    }
    this.add(0.4, (t) => {
      const c = this.x,
        r = 260 * u * (0.4 + t),
        g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,120,80,${0.85 * (1 - t)})`);
      g.addColorStop(1, 'rgba(255,40,20,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
    });
  }
  // 府门震开的扬尘
  gateDust() {
    const R = Math.random,
      W = this.w,
      H = this.h;
    for (let i = 0; i < 46; i++) {
      const sd = i % 2 ? 1 : -1,
        x0 = W / 2 + sd * R() * W * 0.1,
        y0 = H * (0.45 + R() * 0.5),
        vx = sd * (0.1 + R() * 0.5) * W,
        r0 = (30 + R() * 90) * (H / 1080);
      this.add(1 + R() * 0.7, (t, T) => {
        const c = this.x,
          r = r0 * (1 + t * 2.6),
          e = 1 - Math.exp(-2.6 * T);
        c.globalAlpha = 0.5 * (1 - t);
        c.drawImage(this.puff, x0 + vx * e - r, y0 - 60 * T - r, r * 2, r * 2);
      });
    }
  }
  dust(x, y, n = 3) {
    for (let i = 0; i < n; i++) {
      const vx = (Math.random() - 0.5) * 70,
        vy = -20 - Math.random() * 40,
        r = 1 + Math.random() * 2.6,
        g = 60 + Math.random() * 60,
        col = Math.random() < 0.7 ? '24,20,18' : '140,126,110';
      this.add(0.7 + Math.random() * 0.4, (t, T) => {
        const c = this.x;
        c.fillStyle = `rgba(${col},${0.8 * (1 - t)})`;
        c.beginPath();
        c.arc(x + vx * T, y + vy * T + g * T * T * 1.6, r, 0, 7);
        c.fill();
      });
    }
  }
  sparkle(x, y) {
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * 6.28,
        v = 40 + Math.random() * 120,
        r = 1 + Math.random() * 2;
      this.add(0.9, (t) => {
        const c = this.x,
          e = 1 - (1 - t) * (1 - t);
        c.fillStyle = `rgba(243,198,119,${1 - t})`;
        c.beginPath();
        c.arc(x + Math.cos(a) * v * e, y + Math.sin(a) * v * e + 30 * t * t, r * (1 - t * 0.6), 0, 7);
        c.fill();
      });
    }
    this.add(0.9, (t) => this._inkRing(x, y, 20 + t * 130, 3 * (1 - t) + 0.5, '#f3c677', 0.8 * (1 - t), 3));
  }
  // 拍案：朱金墨浪炸开
  impact(x, y) {
    const R = Math.random,
      u = this.h / 1080;
    for (let i = 0; i < 30; i++) {
      // 墨团
      const a = R() * 6.28,
        d = (120 + R() * 620) * u,
        r = (24 + R() * 120) * u,
        gold = R() < 0.35,
        red = !gold && R() < 0.4,
        n = 9,
        blob = Array.from({ length: n }, () => 0.62 + R() * 0.6);
      this.add(0.9 + R() * 0.7, (t) => {
        const c = this.x,
          e = 1 - Math.pow(1 - Math.min(1, t * 1.8), 3),
          k = r * (0.35 + 0.65 * e);
        c.save();
        c.translate(x + Math.cos(a) * d * e, y + Math.sin(a) * d * 0.72 * e);
        c.globalAlpha = (gold ? 0.8 : 0.62) * (1 - t) * (1 - t);
        c.fillStyle = gold ? '#f6c25c' : red ? '#c4321f' : '#0b0f1c';
        c.beginPath();
        for (let j = 0; j <= n; j++) {
          const b0 = (j / n) * 6.2832,
            b1 = ((j + 0.5) / n) * 6.2832,
            q = blob[j % n];
          if (!j) c.moveTo(Math.cos(b0) * k * q, Math.sin(b0) * k * q);
          else c.quadraticCurveTo(Math.cos(b1 - 0.7) * k * 1.12, Math.sin(b1 - 0.7) * k * 1.12, Math.cos(b0) * k * q, Math.sin(b0) * k * q);
        }
        c.fill();
        c.restore();
      });
    }
    for (let i = 0; i < 70; i++) {
      const a = R() * 6.28,
        v = (240 + R() * 1000) * u,
        len = (40 + R() * 190) * u,
        w = (2 + R() * 9) * u,
        col = R() < 0.6 ? '255,214,130' : R() < 0.5 ? '255,96,60' : '255,246,220';
      this.add(0.5 + R() * 0.4, (t) => {
        const c = this.x,
          e = 1 - Math.pow(1 - t, 3),
          r = 60 * u + v * e;
        c.strokeStyle = `rgba(${col},${0.95 * (1 - t)})`;
        c.lineWidth = w * (1 - t);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.66);
        c.lineTo(x + Math.cos(a) * (r + len * (1 - t)), y + Math.sin(a) * (r + len * (1 - t)) * 0.66);
        c.stroke();
      });
    }
    for (let i = 0; i < 4; i++)
      this.add(0.95, (t) =>
        this._inkRing(x, y, (50 + (1 - Math.pow(1 - t, 3)) * (560 + i * 170)) * u, 18 * u * (1 - t), i % 2 ? '#ff6a48' : '#ffd27a', 0.9 * (1 - t), i),
      );
  }
  update(dt) {
    const c = this.x,
      on = this.list.length || this.focus || this.spots.length;
    if (!on && !this.dirty) {
      if (this.c.style.display !== 'none') this.c.style.display = 'none';
      return;
    }
    if (this.c.style.display) this.c.style.display = '';
    this.dirty = !!on;
    c.setTransform(this.d, 0, 0, this.d, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    this.time = (this.time || 0) + dt;
    for (const s of this.spots) {
      const k = (this.time * 0.8 + (s.ph || 0)) % 1,
        r = s.r * (0.82 + 0.36 * k);
      c.globalAlpha = (1 - k) * 0.9 * (s.a ?? 1);
      c.strokeStyle = s.col || '#f3c677';
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(s.x, s.y, r, 0, 7);
      c.stroke();
      c.globalAlpha = 0.5 * (s.a ?? 1);
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(s.x, s.y, s.r * 0.82, 0, 7);
      c.stroke();
      c.globalAlpha = 1;
    }
    if (this.focus) {
      const f = this.focus,
        r = 62 * (this.h / 1080);
      c.strokeStyle = 'rgba(243,198,119,.28)';
      c.lineWidth = 7;
      c.beginPath();
      c.arc(f.x, f.y, r, 0, 7);
      c.stroke();
      c.strokeStyle = '#f9d58e';
      c.lineCap = 'round';
      c.lineWidth = 5;
      c.beginPath();
      c.arc(f.x, f.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, f.p));
      c.stroke();
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      e.t += dt;
      const k = e.t / e.dur;
      if (k >= 1) {
        this.list.splice(i, 1);
        continue;
      }
      c.globalAlpha = 1;
      e.draw(k, e.t);
    }
    c.globalAlpha = 1;
  }
}
