import * as THREE from 'three';

export const FONT_TITLE = '"QY Title","STKaiti","Kaiti SC","KaiTi","Songti SC",serif';
export const FONT_KAI = '"QY Kai","STKaiti","Kaiti SC","KaiTi",serif';

export function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

// Safari 不支持 ctx.filter：用逐级缩放代替模糊
function soften(src, px) {
  let w = src.width, h = src.height, cur = src; const steps = Math.max(1, Math.round(Math.log2(Math.max(2, px))));
  for (let i = 0; i < steps; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); const c = cv(w, h), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, w, h); cur = c; }
  const o = cv(src.width, src.height), x = o.getContext('2d'); x.imageSmoothingQuality = 'high';
  // 逐级放大以免出现方格
  for (let i = steps - 1; i >= 0; i--) { const c = cv(src.width >> i, src.height >> i), y = c.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(cur, 0, 0, c.width, c.height); cur = c; }
  x.drawImage(cur, 0, 0); return o;
}
// 可平铺值噪声
function noiseField(n, seed) {
  const R = rng(seed), g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = R();
  return (x, y) => {
    x = ((x % n) + n) % n; y = ((y % n) + n) % n;
    const x0 = x | 0, y0 = y | 0, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n; let fx = x - x0, fy = y - y0;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(g[y0 * n + x0], g[y0 * n + x1], fx), lerp(g[y1 * n + x0], g[y1 * n + x1], fx), fy);
  };
}
export function fbmCanvas(size, { cells = 8, oct = 4, seed = 1, lo = 0, hi = 255, pow = 1 } = {}) {
  const c = cv(size, size), x = c.getContext('2d'), id = x.createImageData(size, size), d = id.data;
  const fs = []; for (let o = 0; o < oct; o++) fs.push(noiseField(cells << o, seed + o * 17));
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let v = 0, a = 0.5, s = 0; for (let o = 0; o < oct; o++) { const n = cells << o; v += a * fs[o](i / size * n, j / size * n); s += a; a *= 0.5; }
    v = Math.pow(v / s, pow); const k = (j * size + i) * 4; d[k] = d[k + 1] = d[k + 2] = lo + v * (hi - lo); d[k + 3] = 255;
  }
  x.putImageData(id, 0, 0); return c;
}
function heightToNormal(hc, strength, wrapX = true) {
  const w = hc.width, h = hc.height, s = hc.getContext('2d').getImageData(0, 0, w, h).data, out = cv(w, h), o = out.getContext('2d'), id = o.createImageData(w, h), d = id.data;
  const H = (x, y) => { x = wrapX ? (x + w) % w : Math.max(0, Math.min(w - 1, x)); y = Math.max(0, Math.min(h - 1, y)); return s[(y * w + x) * 4] / 255; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength, l = 1 / Math.hypot(dx, dy, 1), k = (y * w + x) * 4;
    d[k] = (dx * l * 0.5 + 0.5) * 255; d[k + 1] = (dy * l * 0.5 + 0.5) * 255; d[k + 2] = (l * 0.5 + 0.5) * 255; d[k + 3] = 255;
  }
  o.putImageData(id, 0, 0); return out;
}
export function tex(c, { srgb = true, repeat = false, aniso = 8, mip = true } = {}) {
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = aniso;
  if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  return t;
}

// 外壁垂釉线（v：0 足 → 1 口），几何与贴图共用
export const dripV = (u) => 0.215 + 0.032 * Math.sin(TAU * 3 * u + 0.6) + 0.02 * Math.sin(TAU * 7 * u + 2) + 0.012 * Math.sin(TAU * 13 * u + 1);
export const TEA_V = 0.6; // 内壁茶水线

export class TextureFactory {
  constructor() { this.grain = fbmCanvas(256, { cells: 16, oct: 4, seed: 5 }); }

  /* ---------- 建窑黑釉兔毫 ---------- */
  glaze(inner) {
    const W = 2048, H = 1024, c = cv(W, H), x = c.getContext('2d'), R = rng(inner ? 77 : 33);
    const bg = x.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#6b4524'); bg.addColorStop(0.025, '#45290f'); bg.addColorStop(0.08, '#24170d'); bg.addColorStop(0.36, '#17110e'); bg.addColorStop(1, '#110e10');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    const dens = noiseField(24, inner ? 4 : 9);
    x.globalCompositeOperation = 'lighter'; x.lineCap = 'round';
    const N = inner ? 4600 : 4200;
    for (let i = 0; i < N; i++) {
      const u = R(), dn = dens(u * 24, 3.3), y0 = (0.012 + R() * R() * 0.16) * H, len = (0.06 + Math.pow(R(), 2.1) * (inner ? 0.62 : 0.5)) * H * (0.55 + dn * 0.8);
      const k = R(), px = u * W;
      const col = k < 0.5 ? [186, 132, 66] : k < 0.7 ? [132, 84, 36] : k < 0.92 ? [128, 142, 162] : [228, 196, 134];
      const al = (0.07 + R() * 0.28) * (0.4 + dn * 0.75), w = 0.7 + R() * R() * 3.2, wob = (R() - 0.5) * 8;
      for (const ox of [-W, 0, W]) {
        if (px + ox < -20 || px + ox > W + 20) continue;
        const g = x.createLinearGradient(0, y0, 0, y0 + len);
        g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.12, `rgba(${col},${al})`); g.addColorStop(0.5, `rgba(${col},${al * 0.6})`); g.addColorStop(1, `rgba(${col},0)`);
        x.strokeStyle = g; x.lineWidth = w; x.beginPath(); x.moveTo(px + ox, y0); x.bezierCurveTo(px + ox + wob, y0 + len * 0.35, px + ox - wob * 0.6, y0 + len * 0.7, px + ox + wob * 0.4, y0 + len); x.stroke();
      }
    }
    // 毫尖银点
    for (let i = 0; i < 900; i++) { const px = R() * W, py = (0.1 + R() * 0.5) * H; x.fillStyle = `rgba(150,165,190,${0.05 + R() * 0.2})`; x.beginPath(); x.ellipse(px, py, 0.8 + R(), 2 + R() * 6, 0, 0, 7); x.fill(); }
    x.globalCompositeOperation = 'source-over';
    // 口沿缩釉
    const rim = x.createLinearGradient(0, 0, 0, H * 0.05); rim.addColorStop(0, 'rgba(126,74,34,.95)'); rim.addColorStop(0.4, 'rgba(96,52,22,.55)'); rim.addColorStop(1, 'rgba(60,30,12,0)');
    x.fillStyle = rim; x.fillRect(0, 0, W, H * 0.05);

    // 粗糙度（G）
    const rc = cv(1024, 512), r = rc.getContext('2d'); r.fillStyle = 'rgb(46,46,46)'; r.fillRect(0, 0, 1024, 512);
    r.globalAlpha = 0.16; r.drawImage(this.grain, 0, 0, 1024, 512); r.globalAlpha = 1;
    const rr = r.createLinearGradient(0, 0, 0, 30); rr.addColorStop(0, 'rgba(120,120,120,.9)'); rr.addColorStop(1, 'rgba(60,60,60,0)'); r.fillStyle = rr; r.fillRect(0, 0, 1024, 30);
    // 高度
    const hc = cv(1024, 512), hh = hc.getContext('2d'); hh.fillStyle = '#808080'; hh.fillRect(0, 0, 1024, 512);
    hh.globalAlpha = 0.2; hh.drawImage(fbmCanvas(512, { cells: 32, oct: 3, seed: 8 }), 0, 0, 1024, 512); hh.globalAlpha = 1;
    for (let i = 0; i < 40; i++) { hh.fillStyle = `rgba(${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},.028)`; hh.fillRect(0, i * 12.8 + R() * 4, 1024, 5 + R() * 4); }

    if (inner) {
      const ty = (1 - TEA_V) * H;
      // 茶渍：水线一圈 + 以下微染
      const tg = x.createLinearGradient(0, ty, 0, H); tg.addColorStop(0, 'rgba(92,60,26,.22)'); tg.addColorStop(1, 'rgba(70,42,16,.4)'); x.fillStyle = tg; x.fillRect(0, ty, W, H - ty);
      x.strokeStyle = 'rgba(176,132,74,.55)'; x.lineWidth = 3.4; x.beginPath();
      for (let i = 0; i <= 64; i++) { const u = i / 64, yy = ty + Math.sin(u * TAU * 2) * 2 + Math.sin(u * TAU * 5 + 1) * 1.3; i ? x.lineTo(u * W, yy) : x.moveTo(u * W, yy); } x.stroke();
      x.strokeStyle = 'rgba(150,108,58,.22)'; x.lineWidth = 12; x.stroke();
      for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(160,116,62,${R() * 0.28})`; x.beginPath(); x.ellipse(R() * W, ty + R() * R() * 120, 2 + R() * 10, 1 + R() * 2.4, 0, 0, 7); x.fill(); }
    } else {
      // 露胎区
      const step = 4, clay = new Path2D(), clayS = new Path2D();
      clay.moveTo(0, H); clayS.moveTo(0, 512);
      for (let px = 0; px <= W; px += step) { const yy = (1 - dripV(px / W)) * H; clay.lineTo(px, yy); clayS.lineTo(px / 2, yy / 2); }
      clay.lineTo(W, H); clay.closePath(); clayS.lineTo(1024, 512); clayS.closePath();
      x.save(); x.clip(clay); x.fillStyle = '#66534a'; x.fillRect(0, 0, W, H);
      x.globalAlpha = 0.4; x.fillStyle = x.createPattern(this.grain, 'repeat'); x.globalCompositeOperation = 'multiply'; x.fillRect(0, 0, W, H);
      x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
      for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(${i % 2 ? '20,14,12' : '130,104,90'},.12)`; x.fillRect(0, H * (0.76 + R() * 0.24), W, 1 + R() * 4); }
      for (let i = 0; i < 1500; i++) { x.fillStyle = R() < 0.6 ? 'rgba(18,10,8,.5)' : 'rgba(150,110,80,.35)'; x.beginPath(); x.arc(R() * W, H * (0.72 + R() * 0.28), 0.6 + R() * 2, 0, 7); x.fill(); }
      x.restore();
      r.save(); r.clip(clayS); r.fillStyle = 'rgb(228,228,228)'; r.fillRect(0, 0, 1024, 512); r.restore();
      hh.save(); hh.clip(clayS); hh.globalAlpha = 0.5; hh.drawImage(fbmCanvas(512, { cells: 40, oct: 3, seed: 21 }), 0, 0, 1024, 512); hh.restore();
      // 垂釉积边：一线深亮
      x.strokeStyle = 'rgba(8,5,6,.9)'; x.lineWidth = 12; x.beginPath();
      for (let px = 0; px <= W; px += step) { const yy = (1 - dripV(px / W)) * H - 7; px ? x.lineTo(px, yy) : x.moveTo(px, yy); } x.stroke();
    }
    return {
      map: tex(c, { repeat: true, aniso: 16 }), roughnessMap: tex(rc, { srgb: false, repeat: true }),
      normalMap: tex(heightToNormal(hc, 1.1), { srgb: false, repeat: true }),
    };
  }

  clay() {
    const c = cv(512, 256), x = c.getContext('2d'), R = rng(3); x.fillStyle = '#66534a'; x.fillRect(0, 0, 512, 256);
    x.globalAlpha = 0.45; x.globalCompositeOperation = 'multiply'; x.fillStyle = x.createPattern(this.grain, 'repeat'); x.fillRect(0, 0, 512, 256); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 500; i++) { x.fillStyle = R() < 0.6 ? 'rgba(18,10,8,.5)' : 'rgba(160,120,90,.3)'; x.fillRect(R() * 512, R() * 256, 1 + R() * 2, 1 + R() * 2); }
    return tex(c, { repeat: true });
  }

  /* ---------- 底足：铁胎 + 阴刻「柳」 ---------- */
  base(ch) {
    const S = 1024, c = cv(S, S), x = c.getContext('2d'), R = rng(11);
    x.fillStyle = '#8a7566'; x.fillRect(0, 0, S, S);
    x.globalAlpha = 0.5; x.globalCompositeOperation = 'multiply'; x.fillStyle = x.createPattern(this.grain, 'repeat'); x.fillRect(0, 0, S, S); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    const h = cv(S, S), y = h.getContext('2d'); y.fillStyle = '#9a9a9a'; y.fillRect(0, 0, S, S);
    y.globalAlpha = 0.28; y.drawImage(fbmCanvas(512, { cells: 32, oct: 4, seed: 14 }), 0, 0, S, S); y.globalAlpha = 1;
    // 旋坯同心纹
    for (let r = 20; r < S * 0.52; r += 7 + R() * 9) { const a = 0.04 + R() * 0.09, d = R() < 0.5; x.strokeStyle = `rgba(${d ? '18,12,10' : '160,132,112'},${a})`; x.lineWidth = 1 + R() * 4; x.beginPath(); x.arc(S / 2, S / 2, r, 0, 7); x.stroke(); y.strokeStyle = `rgba(${d ? '0,0,0' : '255,255,255'},${a * 0.8})`; y.lineWidth = 2 + R() * 4; y.beginPath(); y.arc(S / 2, S / 2, r, 0, 7); y.stroke(); }
    for (let i = 0; i < 900; i++) { x.fillStyle = R() < 0.65 ? 'rgba(20,12,9,.55)' : 'rgba(168,128,96,.35)'; x.beginPath(); x.arc(R() * S, R() * S, 0.7 + R() * 2.4, 0, 7); x.fill(); }
    const fs = S * 0.6; x.textAlign = y.textAlign = 'center'; x.textBaseline = y.textBaseline = 'middle';
    const font = `700 ${fs}px ${FONT_KAI}`;
    // 刻痕：下陷、边缘崩口
    const tc = cv(S, S), t = tc.getContext('2d'); t.font = font; t.textAlign = 'center'; t.textBaseline = 'middle'; t.fillStyle = '#1c1c1c'; t.fillText(ch, S / 2, S / 2 + fs * 0.03);
    y.drawImage(soften(tc, 4), 0, 0); y.font = font;
    y.globalAlpha = 0.55; y.fillStyle = '#000'; y.fillText(ch, S / 2, S / 2 + fs * 0.03); y.globalAlpha = 1;
    x.font = font; x.fillStyle = 'rgba(14,8,7,.82)'; x.fillText(ch, S / 2, S / 2 + fs * 0.03);
    x.strokeStyle = 'rgba(178,146,118,.34)'; x.lineWidth = 3; x.strokeText(ch, S / 2, S / 2 + fs * 0.03);
    const gold = cv(512, 512), g = gold.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${fs / 2}px ${FONT_KAI}`; g.fillStyle = '#ffc870'; g.fillText(ch, 256, 256 + fs * 0.015);
    return { map: tex(c), normalMap: tex(heightToNormal(h, 3.2, false), { srgb: false }), emissiveMap: tex(gold) };
  }
  grime() {
    const S = 512, c = cv(S, S), x = c.getContext('2d'), R = rng(52);
    x.fillStyle = '#191513'; x.fillRect(0, 0, S, S);
    x.globalAlpha = 0.75; x.drawImage(fbmCanvas(256, { cells: 10, oct: 5, seed: 31, lo: 8, hi: 64 }), 0, 0, S, S); x.globalAlpha = 1;
    for (let i = 0; i < 420; i++) { const r = 2 + R() * R() * 22; x.fillStyle = R() < 0.6 ? 'rgba(8,6,6,.34)' : 'rgba(92,82,74,.16)'; x.beginPath(); x.ellipse(R() * S, R() * S, r, r * (0.5 + R() * 0.5), R() * 3, 0, 7); x.fill(); }
    const h = fbmCanvas(512, { cells: 14, oct: 5, seed: 33 });
    return { map: tex(c), normalMap: tex(heightToNormal(h, 2, false), { srgb: false }), noise: tex(fbmCanvas(256, { cells: 20, oct: 4, seed: 91 }), { srgb: false, repeat: true }) };
  }

  /* ---------- 毒膏：R=厚薄 G=油面起伏 ---------- */
  paste() {
    const W = 1024, H = 160, c = cv(W, H), x = c.getContext('2d'), R = rng(64); x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 260; i++) { // 指抹拖痕
      const t = i / 260, yy = H * (0.28 + R() * 0.42), x0 = W * (0.03 + R() * 0.3), x1 = W * (0.62 + R() * 0.35), th = 2 + R() * 9, v = 16 + R() * 34;
      x.strokeStyle = `rgba(${v},0,0,1)`; x.lineWidth = th; x.lineCap = 'round'; x.beginPath(); x.moveTo(x0, yy + (R() - 0.5) * 26); x.bezierCurveTo(W * 0.35, yy + Math.sin(t * 9) * 16, W * 0.66, yy - Math.sin(t * 7) * 14, x1, yy + (R() - 0.5) * 34); x.stroke();
    }
    for (let i = 0; i < 46; i++) { const px = W * (0.08 + R() * 0.84), py = H * (0.3 + R() * 0.45), r = 8 + R() * 26, g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(120,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px - r, py - r, 2 * r, 2 * r); }
    x.globalCompositeOperation = 'multiply'; // 两端、上下收淡
    let g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#000'); g.addColorStop(0.1, '#fff'); g.addColorStop(0.9, '#fff'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#000'); g.addColorStop(0.2, '#fff'); g.addColorStop(0.72, '#fff'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    const n = fbmCanvas(512, { cells: 20, oct: 4, seed: 71 }), id = x.getImageData(0, 0, W, H), nd = n.getContext('2d').getImageData(0, 0, 512, 512).data;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 4; id.data[k + 1] = nd[(((j * 2) % 512) * 512 + ((i >> 1) % 512)) * 4]; id.data[k + 2] = 0; }
    x.putImageData(id, 0, 0);
    return tex(c, { srgb: false });
  }
  /* ---------- 冲线：R=裂纹 G=渗毒 ---------- */
  crack() {
    const S = 512, mk = (blur) => { const c = cv(S, S), x = c.getContext('2d'), R = rng(8); x.fillStyle = '#000'; x.fillRect(0, 0, S, S); x.strokeStyle = '#fff'; x.lineCap = 'round'; x.lineJoin = 'round';       const branch = (px, py, ang, len, w) => { let a = ang; x.beginPath(); x.moveTo(px, py); const n = Math.max(4, len / 16 | 0);
        for (let i = 0; i < n; i++) { a += (R() - 0.5) * 0.85; a = lerp(a, ang, 0.3); px += Math.cos(a) * 16; py += Math.sin(a) * 16; x.lineTo(px, py); if (w > 1.4 && R() < 0.16 && i > 2) { const sx = px, sy = py; x.lineWidth = w; x.stroke(); branch(sx, sy, a + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.5), len * 0.3, w * 0.55); x.beginPath(); x.moveTo(sx, sy); } }
        x.lineWidth = w; x.stroke(); };
      branch(236, -6, 1.5, 500, blur ? 26 : 6); return blur ? soften(c, blur) : c; };
    const l = mk(0), s = mk(13), a = l.getContext('2d').getImageData(0, 0, S, S), b = s.getContext('2d').getImageData(0, 0, S, S).data;
    for (let i = 0; i < b.length; i += 4) { a.data[i + 1] = Math.min(255, b[i] * 1.5); a.data[i + 2] = 0; }
    l.getContext('2d').putImageData(a, 0, 0); return tex(l, { srgb: false });
  }

  /* ---------- 公堂 ---------- */
  plaque(text, W = 1400) {
    const H = 400, c = cv(W, H), x = c.getContext('2d');
    const f = x.createLinearGradient(0, 0, 0, H); f.addColorStop(0, '#8a6a34'); f.addColorStop(0.5, '#5b4320'); f.addColorStop(1, '#3a2912'); x.fillStyle = f; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(255,220,150,.45)'; x.lineWidth = 5; x.strokeRect(10, 10, W - 20, H - 20);
    x.fillStyle = 'rgba(20,10,4,.5)';
    for (let i = 0; i < 56; i++) { const px = 24 + i * (W - 48) / 55; x.beginPath(); x.arc(px, 26, 8, 0, 7); x.arc(px, H - 26, 8, 0, 7); x.fill(); }
    const b = x.createLinearGradient(0, 44, 0, H - 44); b.addColorStop(0, '#16223c'); b.addColorStop(0.5, '#1d2c4e'); b.addColorStop(1, '#111a30'); x.fillStyle = b; x.fillRect(46, 46, W - 92, H - 92);
    x.globalAlpha = 0.16; x.fillStyle = x.createPattern(this.grain, 'repeat'); x.globalCompositeOperation = 'overlay'; x.fillRect(46, 46, W - 92, H - 92); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    x.strokeStyle = 'rgba(243,198,119,.6)'; x.lineWidth = 3; x.strokeRect(60, 60, W - 120, H - 120);
    x.font = `248px ${FONT_TITLE}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    const g = x.createLinearGradient(0, 90, 0, H - 90); g.addColorStop(0, '#fff0c4'); g.addColorStop(0.45, '#eec26c'); g.addColorStop(1, '#a8742c');
    [...text].reverse().forEach((ch, i) => { const px = W / 2 + (i - (text.length - 1) / 2) * 290; x.fillStyle = 'rgba(0,0,0,.6)'; x.fillText(ch, px + 5, H / 2 + 13); x.fillStyle = g; x.fillText(ch, px, H / 2 + 6); });
    return tex(c);
  }
  // 府门门板：朱漆木纹
  doorLeaf() {
    const W = 512, H = 1024, c = cv(W, H), x = c.getContext('2d'), R = rng(77); const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#b8372a'); g.addColorStop(0.5, '#a32c20'); g.addColorStop(1, '#7d1f18'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 130; i++) { const px = R() * W; x.strokeStyle = R() < 0.6 ? 'rgba(40,6,4,.16)' : 'rgba(255,140,100,.07)'; x.lineWidth = 0.6 + R() * 3; x.beginPath(); x.moveTo(px, 0); for (let k = 1; k <= 12; k++) x.lineTo(px + Math.sin(k * 0.7 + i) * 4, (k * H) / 12); x.stroke(); }
    for (let i = 1; i < 4; i++) { x.fillStyle = 'rgba(30,4,2,.5)'; x.fillRect((i * W) / 4 - 2, 0, 4, H); x.fillStyle = 'rgba(255,150,110,.12)'; x.fillRect((i * W) / 4 + 2, 0, 3, H); }
    x.globalAlpha = 0.3; x.globalCompositeOperation = 'multiply'; x.fillStyle = x.createPattern(this.grain, 'repeat'); x.fillRect(0, 0, W, H); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.strokeStyle = 'rgba(30,4,2,.6)'; x.lineWidth = 10; x.strokeRect(0, 0, W, H);
    return tex(c);
  }
  // 府墙：青砖
  gateWall() {
    const W = 1024, H = 1024, c = cv(W, H), x = c.getContext('2d'), R = rng(31); x.fillStyle = '#31456a'; x.fillRect(0, 0, W, H); const bh = 40, bw = 148;
    for (let r = 0; r * bh < H; r++) for (let i = -1; i * bw < W; i++) { const l = 36 + R() * 26, px = i * bw + (r % 2 ? bw / 2 : 0); x.fillStyle = `rgb(${l | 0},${(l * 1.36) | 0},${(l * 2) | 0})`; x.fillRect(px + 2, r * bh + 2, bw - 4, bh - 4); x.fillStyle = 'rgba(190,215,255,.06)'; x.fillRect(px + 2, r * bh + 2, bw - 4, 4); }
    x.globalAlpha = 0.4; x.globalCompositeOperation = 'multiply'; x.fillStyle = x.createPattern(this.grain, 'repeat'); x.fillRect(0, 0, W, H); return tex(c);
  }
  // 海水朝日屏
  screen() {
    const W = 1600, H = 1000, c = cv(W, H), x = c.getContext('2d'), R = rng(19);
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1c2c4c'); g.addColorStop(0.5, '#2b426a'); g.addColorStop(0.74, '#2a4a66'); g.addColorStop(1, '#16273f'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    // 日
    const sx = W / 2, sy = 330, sr = 178, hg = x.createRadialGradient(sx, sy, sr * 0.8, sx, sy, sr * 2.5); hg.addColorStop(0, 'rgba(226,132,78,.42)'); hg.addColorStop(1, 'rgba(226,132,78,0)'); x.fillStyle = hg; x.fillRect(0, 0, W, H);
    const s = x.createRadialGradient(sx - 40, sy - 50, 10, sx, sy, sr); s.addColorStop(0, '#d9664a'); s.addColorStop(1, '#a03426'); x.fillStyle = s; x.beginPath(); x.arc(sx, sy, sr, 0, 7); x.fill();
    // 云
    const cloud = (cx, cy, k, a) => { x.save(); x.translate(cx, cy); x.scale(k, k); x.globalAlpha = a; x.fillStyle = '#c9c3b0'; x.strokeStyle = '#e8ddc2'; x.lineWidth = 2.4;
      x.beginPath(); x.moveTo(-170, 22); x.bezierCurveTo(-190, -4, -150, -22, -120, -10); x.bezierCurveTo(-118, -48, -60, -56, -42, -24); x.bezierCurveTo(-24, -62, 44, -58, 48, -18); x.bezierCurveTo(78, -42, 124, -26, 118, 2); x.bezierCurveTo(160, -6, 186, 14, 168, 26); x.bezierCurveTo(60, 34, -60, 34, -170, 22); x.closePath(); x.fill(); x.globalAlpha = Math.min(1, a * 1.8); x.stroke();
      [[-92, 2, 18], [-8, -6, 22], [78, 4, 16]].forEach(([a1, b1, r]) => { x.beginPath(); for (let t = 0; t < 10; t += 0.2) { const rr = r * (1 - t / 11); x.lineTo(a1 + Math.cos(t) * rr, b1 + Math.sin(t) * rr * 0.8); } x.stroke(); }); x.restore(); };
    [[230, 190, 1.15, 0.34], [1370, 170, 1.2, 0.34], [470, 360, 0.9, 0.3], [1130, 380, 0.95, 0.3], [120, 420, 0.8, 0.24], [1490, 430, 0.8, 0.24], [800, 130, 0.8, 0.2]].forEach((a) => cloud(...a));
    // 海水：层叠鳞波
    for (let row = 0; row < 13; row++) {
      const y = 590 + row * 34, r = 56 + row * 2.4, n = Math.ceil(W / r) + 2, off = (row % 2) * r;
      for (let i = -1; i < n; i++) { const cx = i * r * 2 + off; for (let q = 0; q < 5; q++) { const rr = r * (1 - q * 0.19); if (rr < 6) break; x.beginPath(); x.arc(cx, y + r, rr, Math.PI, 0); x.closePath(); x.fillStyle = ['#2b5674', '#20486a', '#346883', '#1b3d5c', '#2a5673'][q]; x.globalAlpha = 0.92; x.fill(); x.globalAlpha = q === 0 ? 0.75 : 0.35; x.strokeStyle = '#d7d2b4'; x.lineWidth = q === 0 ? 2.4 : 1.4; x.stroke(); } }
    }
    x.globalAlpha = 1;
    // 立水浪头与江崖
    const crest = (cx, cy, k, f) => { x.save(); x.translate(cx, cy); x.scale(k * f, k); x.fillStyle = '#e6dfc6'; x.globalAlpha = 0.85; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(-60 + i * 24, 40); x.bezierCurveTo(-60 + i * 24, -6 - i * 12, -24 + i * 26, -34 - i * 10, 6 + i * 22, -18 - i * 10); x.bezierCurveTo(-10 + i * 22, -10 - i * 6, -22 + i * 24, 10, -24 + i * 24, 40); x.fill(); } x.restore(); };
    [[270, 590, 1.1, 1], [520, 620, 0.9, -1], [1060, 615, 0.95, 1], [1320, 590, 1.1, -1]].forEach((a) => crest(...a));
    const rock = (cx, k) => { x.save(); x.translate(cx, 640); x.scale(k, k); [['#16304a', -90, 0, 150], ['#1d3d58', -30, -60, 130], ['#254a66', 40, -10, 120]].forEach(([col, dx, dy, w]) => { x.fillStyle = col; x.beginPath(); x.moveTo(dx - w / 2, 120); x.lineTo(dx - w * 0.28, dy); x.lineTo(dx - w * 0.05, dy + 30); x.lineTo(dx + w * 0.1, dy - 40); x.lineTo(dx + w / 2, 120); x.fill(); x.strokeStyle = 'rgba(220,205,160,.5)'; x.lineWidth = 2; x.stroke(); }); x.restore(); };
    rock(800, 1.25); rock(90, 1.2); rock(1510, 1.2);
    // 边框
    x.lineWidth = 40; x.strokeStyle = '#2a1a12'; x.strokeRect(20, 20, W - 40, H - 40); x.lineWidth = 4; x.strokeStyle = 'rgba(226,180,100,.65)'; x.strokeRect(44, 44, W - 88, H - 88);
    // 做旧
    x.globalAlpha = 0.28; x.globalCompositeOperation = 'multiply'; x.fillStyle = x.createPattern(this.grain, 'repeat'); x.fillRect(0, 0, W, H); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(10,16,30,${R() * 0.08})`; x.fillRect(R() * W, 0, 1 + R() * 14, H); }
    return tex(c);
  }
  drape() {
    const W = 1400, H = 512, c = cv(W, H), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#8c2a20'); g.addColorStop(0.4, '#741f19'); g.addColorStop(1, '#3a0f12'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 30; i++) { const px = i / 30 * W, f = x.createLinearGradient(px, 0, px + W / 30, 0); f.addColorStop(0, 'rgba(0,0,0,.22)'); f.addColorStop(0.4, 'rgba(255,140,90,.06)'); f.addColorStop(1, 'rgba(0,0,0,.2)'); x.fillStyle = f; x.fillRect(px, 0, W / 30, H); }
    x.strokeStyle = 'rgba(232,186,104,.42)'; x.fillStyle = 'rgba(232,186,104,.42)'; x.lineWidth = 3;
    const ring = (cx, cy, r) => { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); x.beginPath(); x.arc(cx, cy, r * 0.9, 0, 7); x.stroke(); for (let i = 0; i < 10; i++) { x.save(); x.translate(cx, cy); x.rotate(i * TAU / 10); x.beginPath(); x.moveTo(0, -r * 0.2); x.bezierCurveTo(r * 0.24, -r * 0.3, r * 0.22, -r * 0.74, 0, -r * 0.8); x.bezierCurveTo(-r * 0.22, -r * 0.74, -r * 0.24, -r * 0.3, 0, -r * 0.2); x.stroke(); x.restore(); } x.beginPath(); x.arc(cx, cy, r * 0.12, 0, 7); x.fill(); };
    ring(W / 2, 250, 130); ring(W * 0.2, 250, 84); ring(W * 0.8, 250, 84);
    x.fillStyle = '#c9963f'; x.fillRect(0, 0, W, 16); x.fillStyle = 'rgba(40,10,10,.6)'; x.fillRect(0, 16, W, 5);
    x.fillStyle = 'rgba(214,160,74,.7)'; x.fillRect(0, 62, W, 4); x.fillRect(0, H - 60, W, 5);
    for (let i = 0; i < 44; i++) { x.beginPath(); x.arc((i + 0.5) * W / 44, 42, 8, 0, 7); x.fillStyle = 'rgba(214,160,74,.5)'; x.fill(); }
    for (let i = 0; i < 160; i++) { x.fillStyle = i % 2 ? '#b98636' : '#8f6324'; x.fillRect(i * W / 160, H - 42, W / 160 - 2, 42); }
    return tex(c);
  }
  wood(dark = '#2c1a11', light = '#5c3a22', seed = 4) {
    const W = 1024, H = 512, c = cv(W, H), x = c.getContext('2d'), R = rng(seed); x.fillStyle = dark; x.fillRect(0, 0, W, H); x.strokeStyle = light;
    for (let i = 0; i < 190; i++) { const y = R() * H; x.globalAlpha = 0.05 + R() * 0.2; x.lineWidth = 0.6 + R() * 2.6; x.beginPath(); x.moveTo(0, y); for (let k = 0; k <= 16; k++) x.lineTo(k * W / 16, y + Math.sin(k * 0.6 + i) * (2 + R() * 5)); x.stroke(); }
    x.globalAlpha = 0.25; x.globalCompositeOperation = 'multiply'; x.fillStyle = x.createPattern(this.grain, 'repeat'); x.fillRect(0, 0, W, H);
    return tex(c, { repeat: true });
  }
  floor() {
    const S = 512, c = cv(S, S), x = c.getContext('2d'); x.fillStyle = '#1a2338'; x.fillRect(0, 0, S, S); x.globalAlpha = 0.35; x.globalCompositeOperation = 'overlay'; x.fillStyle = x.createPattern(this.grain, 'repeat'); x.fillRect(0, 0, S, S); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    x.strokeStyle = 'rgba(6,10,20,.9)'; x.lineWidth = 5; x.strokeRect(0, 0, S, S); x.strokeStyle = 'rgba(130,150,190,.14)'; x.lineWidth = 2; x.strokeRect(6, 6, S - 12, S - 12);
    return tex(c, { repeat: true });
  }
  board(text) { // 肃静 / 回避
    const W = 200, H = 520, c = cv(W, H), x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#7d241b'); g.addColorStop(1, '#4a1412'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.strokeStyle = '#c9963f'; x.lineWidth = 8; x.strokeRect(8, 8, W - 16, H - 16); x.fillStyle = '#f0d69a'; x.font = `150px ${FONT_TITLE}`; x.textAlign = 'center'; x.textBaseline = 'middle'; [...text].forEach((ch, i) => x.fillText(ch, W / 2, 156 + i * 210)); return tex(c);
  }
  glow(inner = 'rgba(255,214,140,1)', mid = 'rgba(255,150,60,.35)') {
    const c = cv(256, 256), x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, inner); g.addColorStop(0.25, mid); g.addColorStop(1, 'rgba(255,120,40,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); return tex(c, { mip: false });
  }
  blob() { const c = cv(128, 128), x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 6, 64, 64, 62); g.addColorStop(0, 'rgba(0,0,0,.8)'); g.addColorStop(0.55, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return tex(c, { mip: false }); }
  noise() { return tex(fbmCanvas(256, { cells: 8, oct: 5, seed: 40 }), { srgb: false, repeat: true }); }

  /* ---------- DOM 用：宣纸底纹、印章 ---------- */
  paperCanvas() { return this._paper || (this.paperURL(), this._paper); }
  paperURL() {
    const c = cv(256, 256), x = c.getContext('2d'), R = rng(2); x.fillStyle = '#ead9bf'; x.fillRect(0, 0, 256, 256); x.globalAlpha = 0.1; x.globalCompositeOperation = 'multiply'; x.drawImage(this.grain, 0, 0); x.globalAlpha = 1;
    for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(${R() < 0.5 ? '137,115,92' : '255,248,232'},${0.08 + R() * 0.14})`; x.lineWidth = 0.6; const a = R() * 256, b = R() * 256, t = R() * 6; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + Math.cos(t) * 9, b + Math.sin(t) * 9, a + Math.cos(t + 0.6) * 20, b + Math.sin(t + 0.6) * 20); x.stroke(); }
    this._paper = c; return c.toDataURL('image/png');
  }
  // 朱砂印：右起竖读，2×2
  sealCanvas(text, { size = 256, color = '#b83b2b', paper = '#f4e6cd', seed = 7, invert = false } = {}) {
    const S = size, c = cv(S, S), x = c.getContext('2d'), R = rng(seed + text.charCodeAt(0)); const fg = invert ? color : paper;
    const rr = (a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
    if (invert) { x.strokeStyle = color; x.lineWidth = S * 0.045; rr(S * 0.06, S * 0.06, S * 0.88, S * 0.88, S * 0.05); x.stroke(); x.lineWidth = S * 0.012; rr(S * 0.115, S * 0.115, S * 0.77, S * 0.77, S * 0.03); x.stroke(); } else { x.fillStyle = color; rr(S * 0.04, S * 0.04, S * 0.92, S * 0.92, S * 0.07); x.fill(); x.strokeStyle = paper; x.lineWidth = S * 0.014; rr(S * 0.09, S * 0.09, S * 0.82, S * 0.82, S * 0.05); x.stroke(); }
    x.fillStyle = fg; x.font = `${S * 0.4}px ${FONT_TITLE}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    const pos = [[0.69, 0.31], [0.69, 0.7], [0.31, 0.31], [0.31, 0.7]]; [...text].forEach((ch, i) => x.fillText(ch, S * pos[i][0], S * pos[i][1]));
    x.globalCompositeOperation = 'destination-out'; // 崩残
    for (let i = 0; i < 150; i++) { x.globalAlpha = 0.25 + R() * 0.6; x.beginPath(); x.arc(R() * S, R() * S, R() * R() * S * 0.013, 0, 7); x.fill(); }
    for (let i = 0; i < 40; i++) { const e = R() * 4 | 0, t = R() * S, r = R() * S * 0.02; x.globalAlpha = 0.9; x.beginPath(); x.arc(e === 0 ? S * 0.04 : e === 1 ? S * 0.96 : t, e === 2 ? S * 0.04 : e === 3 ? S * 0.96 : t, r, 0, 7); x.fill(); }
    return c;
  }
}
