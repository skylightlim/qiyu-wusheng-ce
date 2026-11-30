// VisionController：摄像头 + MediaPipe HandLandmarker → 稳定的“屏幕手”。
// 三个关键处理（展位实测所需）：
//   1. 数码变焦：整幅 720p 画面要手高约 200px 才检得出，1.5~2.2m 处的手只有 80~110px，
//      所以先裁切放大再识别；看不到手时自动换裁切区搜寻，找到后缓慢跟随。
//   2. 手势阈值按“掌长”归一（掌长=腕到中指根），远近一致；不用画面绝对比例。
//   3. 两只手各用一个识别线程（CPU）：GPU 识别会和 3D 抢显卡，实测只剩 5~9 次/秒；
//      单手 CPU 线程约 26~30 次/秒，两线程并行互不拖累。搜寻时遮掉另一只手，免得两线程认到同一只。
//   4. 可达框：把玩家身前约 90cm 宽的范围映射到整屏，手到边缘时框随手走，四角都够得着。

export const VISION = {
  alpha: 0.35, alphaFast: 0.8, //  EMA：静止时 0.35，快动时自动升高以免拖影
  pinchOn: 0.36, pinchOff: 0.54, // 拇指尖-食指尖 / 掌长（相当于原稿 0.055 / 0.08 在近处的比例）
  fistCurl: 80, openCurl: 60, //    指节弯曲角（度）
  chopV: 1.8, chopD: 0.22, //       凌空下劈：速度（屏高/秒）、位移（屏高）
  chopLost: 0.9, //                 真劈太快会拍糊、丢手：丢手前一帧向下超过此速度也算劈
  waveAmp: 0.1, waveN: 3, waveMs: 1500, // 挥手：单程幅度（屏宽）、折返次数、时间窗
  clapNear: 1.8, clapClose: 1.0, clapV: 3.2, // 拍手：两掌相距（掌长）小于此 / 先前至少远出多少 / 丢手时的合拢速度
  boxPalms: 9.5, //                  可达框宽 = 9.5 个掌长 ≈ 90cm
  hold: 260, //                      丢手后保留毫秒数
  zooms: [1, 1.7, 2.6], searchMs: 420,
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const TIPS = [8, 12, 16, 20], PALM = [0, 5, 9, 13, 17];
export const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

function curl(p, mcp) { // MCP→PIP 与 PIP→TIP 的夹角，0=伸直
  const a = p[mcp], b = p[mcp + 1], c = p[mcp + 3];
  const u = [b[0] - a[0], b[1] - a[1], (b[2] - a[2])], v = [c[0] - b[0], c[1] - b[1], (c[2] - b[2])];
  const d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / ((Math.hypot(...u) * Math.hypot(...v)) || 1);
  return Math.acos(clamp(d, -1, 1)) * 57.2958;
}
// 输入：已按画面高归一、镜像后的 21 点
export function classify(p, prev) {
  const s = Math.max(dist(p[0], p[9]), dist(p[5], p[17]) * 1.25) || 1e-4;
  const c = [5, 9, 13, 17].map((m) => curl(p, m)), bent = c.filter((x) => x > VISION.fistCurl).length, open = c.filter((x) => x < VISION.openCurl).length;
  const d48 = dist(p[4], p[8]) / s, reach = dist(p[8], p[5]) / s, d80 = dist(p[8], p[0]) / s;
  const others = [12, 16, 20].filter((t, i) => dist(p[t], p[[9, 13, 17][i]]) / s < 0.62).length;
  const fist = bent >= 3 && c[0] > 68 && others >= 2 && reach < 0.72 && d80 < 1.12;
  const pinch = !fist && d48 < (prev === 'pinch' ? VISION.pinchOff : VISION.pinchOn) && d80 > 0.78;
  const g = fist ? 'fist' : pinch ? 'pinch' : open >= 3 ? 'open' : c[0] < VISION.openCurl && bent >= 2 ? 'point' : 'none';
  return { g, s, d48, c, reach, d80, others };
}

class Hand {
  constructor(id, side) { Object.assign(this, { id, side, x: 0.5, y: 0.5, gesture: 'none', cand: 'none', candN: 0, pts: null, tx: 0.5, ty: 0.5, tpts: null, vx: 0, vy: 0, speed: 0, born: performance.now(), seen: 0, raw: null, hist: [], waves: [], waveDir: 0, waveX: 0, trail: [] }); }
}

// 一个识别线程只管一只手：自己的裁切框、自己的搜寻与跟随
class Tracker {
  constructor(vc, i) { Object.assign(this, { vc, i, worker: null, busy: false, busyAt: 0, sentAt: 0, frame: -1, roi: { x: 0, y: 0, w: 1, h: 1 }, hand: null, c: null, s: 0, seen: 0, switched: 0, si: -1, follow: false, n: 0 }); }
  get has() { return this.c && performance.now() - this.seen < 320; }
  get other() { return this.vc.trackers[1 - this.i]; }

  slots() { // 搜寻序列
    const L = [], [z0, z1, z2] = VISION.zooms, m = this.vc.zoomMode, add = (z, cx, cy) => { const w = 1 / z; L.push({ x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - w / 2, 0, 1 - w), w, h: w }); };
    if (m !== 'auto') { add(m, 0.5, 0.5); if (m > 1.2) { add(m, 0.3, 0.5); add(m, 0.7, 0.5); } return L; }
    const o = this.other; if (o && o.has) { const r = o.roi, cx = r.x + r.w / 2, cy = r.y + r.h / 2; add(1 / r.w, cx, cy); add(1 / r.w, cx + r.w * 0.6, cy); add(1 / r.w, cx - r.w * 0.6, cy); add(Math.max(1, 0.62 / r.w), cx, cy); return L; } // 找第二只手：先在第一只手附近
    add(z1, 0.5, 0.5); add(z2, 0.5, 0.42); add(z2, 0.34, 0.5); add(z0, 0.5, 0.5); add(z2, 0.66, 0.5); add(z2, 0.5, 0.64); add(z1, 0.35, 0.5); add(z1, 0.65, 0.5); return L;
  }
  aim(now) {
    const since = now - this.seen; if (since > 450 || !this.c) { if (since > 1400 || !this.follow) { if (now - this.switched > VISION.searchMs) { const L = this.slots(); this.switched = now; this.si = (this.si + 1) % L.length; Object.assign(this.roi, L[this.si]); this.follow = false; } } return; }
    // 跟随：单步不超过手长的 6%，识别器内部追踪不会断
    this.follow = true; const r = this.roi, A = this.vc.A, cx = 1 - this.c[0] / A, cy = this.c[1], step = Math.max(0.0015, this.s * 0.14), m = 0.17, half = r.w * m, hh = r.h * m;
    const ex = cx - (r.x + r.w / 2), ey = cy - (r.y + r.h / 2); r.x = clamp(r.x + clamp(ex - clamp(ex, -half, half), -step, step), 0, 1 - r.w); r.y = clamp(r.y + clamp(ey - clamp(ey, -hh, hh), -step, step), 0, 1 - r.h);
    const k = this.vc.zoomMode !== 'auto' ? 0 : this.s < r.h * 0.1 && r.w > 1 / 2.7 && now - this.switched > 1200 ? 0.66 : this.s > r.h * 0.36 && r.w < 1 && now - this.switched > 900 ? 1.5 : 0; // 站远再拉近 / 走近就退
    if (k) { const w = clamp(r.w * k, 1 / 2.7, 1); this.switched = now; Object.assign(r, { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - w / 2, 0, 1 - w), w, h: w }); }
  }
  async send(now) {
    const vc = this.vc, v = vc.video; if (!this.worker || !v.videoWidth || document.hidden || !vc.enabled) return; if (this.busy) { if (now - this.busyAt > 3000) this.busy = false; return; } if (this.frame === vc.frameNo) return;
    const idle = !this.c || now - this.seen > 450; if (idle && this.i === 1 && !this.other.has) return; if (idle && this.other.has && now - this.sentAt < 170) return; // 已有一手时，找第二手每秒约 6 次即可
    this.busy = true; this.busyAt = this.sentAt = now; this.frame = vc.frameNo; this.aim(now); const r = this.roi, W = v.videoWidth, H = v.videoHeight, roi = { x: r.x, y: r.y, w: r.w, h: r.h }, box = [Math.round(r.x * W), Math.round(r.y * H), Math.max(2, Math.round(r.w * W)), Math.max(2, Math.round(r.h * H))];
    let bmp; const o = this.other; if (idle && o.has) { const c = vc.maskC || (vc.maskC = new OffscreenCanvas(640, 360)), g = c.getContext('2d'); g.drawImage(v, ...box, 0, 0, 640, 360); const ox = (1 - o.c[0] / vc.A - r.x) / r.w * 640, oy = (o.c[1] - r.y) / r.h * 360, q = o.s / r.h * 360 * 1.75; g.fillStyle = '#777'; g.beginPath(); g.ellipse(ox, oy, q, q, 0, 0, 7); g.fill(); bmp = c.transferToImageBitmap(); }
    else bmp = await createImageBitmap(v, ...box, { resizeWidth: 640, resizeHeight: 360, resizeQuality: 'low' });
    this.ts = Math.max((this.ts || 0) + 1, performance.now()); this.worker.postMessage({ type: 'frame', bitmap: bmp, ts: this.ts, roi }, [bmp]);
  }
}

export class VisionController {
  constructor() {
    this.hands = []; this.enabled = true; this.camera = 'off'; this.model = 'off'; this.fps = 0; this.ms = 0; this.error = ''; this.zoomMode = 'auto'; this.trackers = [new Tracker(this, 0), new Tracker(this, 1)]; this.lastHand = 0; this.frameNo = 0; this.A = 16 / 9;
    this.palm = 0; this.box = null; this.nid = 1; this.on = {}; this.video = document.createElement('video'); Object.assign(this.video, { muted: true, playsInline: true, autoplay: true }); this._n = 0; this._nt = performance.now();
  }
  get live() { return this.enabled && this.camera === 'on' && this.model === 'on'; }
  get roi() { const t = this.trackers.find((q) => q.has) || this.trackers[0]; return t.roi; }
  emit(n, ...a) { if (this.on[n]) this.on[n](...a); }

  /* ---------- 启动 ---------- */
  async attach(stream) {
    const t = stream && stream.getVideoTracks()[0]; if (!t) { this.camera = 'denied'; return false; }
    this.stream = stream; this.track = t; this.video.srcObject = new MediaStream([t]); t.addEventListener('ended', () => { if (this.track !== t) return; this.camera = 'lost'; this._clear(); this.emit('lost'); });
    try { await this.video.play(); } catch (e) { /* 自动播放受限时由首帧补上 */ }
    this.camera = 'on'; this._pump(); return true;
  }
  _spawn(delegate) {
    return new Promise((res) => {
      const w = new Worker(new URL('./vision.worker.js', import.meta.url)), to = setTimeout(() => { w.terminate(); res(null); }, 25000);
      w.onmessage = ({ data }) => { if (data.type === 'ready') { clearTimeout(to); res(w); } else if (data.type === 'fail') { clearTimeout(to); this.error = data.error; w.terminate(); res(null); } }; w.onerror = (e) => { clearTimeout(to); this.error = e.message || 'worker'; w.terminate(); res(null); };
      w.postMessage({ type: 'init', base: new URL('../vendor/mediapipe/', import.meta.url).href, delegate, numHands: 1 });
    });
  }
  async loadModel() {
    if (this.model === 'on' || this.model === 'loading') return this.model === 'on'; this.model = 'loading'; const want = new URLSearchParams(location.search).get('delegate') === 'gpu' ? ['GPU', 'CPU'] : ['CPU', 'GPU'];
    for (const d of want) {
      const w = await this._spawn(d); if (!w) continue; this.delegate = d; this._bind(this.trackers[0], w); this.model = 'on'; this._pump(); this._spawn(d).then((w2) => w2 && this._bind(this.trackers[1], w2)); return true;
    }
    this.model = 'fail'; return false;
  }
  _bind(t, w) { t.worker = w; w.onmessage = ({ data }) => { t.busy = false; if (data.type === 'hands') { this.ms = lerp(this.ms || data.ms, data.ms, 0.1); if (t.i === 0 || !this.trackers[0].has) this._count(); this._result(t, data.hands[0], data.roi, performance.now()); } t.send(performance.now()).catch(() => { t.busy = false; }); }; w.onerror = () => { t.busy = false; }; }
  _count() { const now = performance.now(); this._n++; if (now - this._nt > 1000) { this.fps = this._n * 1000 / (now - this._nt); this._n = 0; this._nt = now; } }
  // 摄像头每来一帧就派给空闲线程；线程算完若已有新帧，立刻接着算
  _pump() {
    if (this._pumping || this.camera !== 'on' || this.model !== 'on') return; this._pumping = true; const v = this.video;
    const tick = () => { if (this.camera !== 'on' || this.model !== 'on') { this._pumping = false; return; } this.frameNo++; const now = performance.now(); for (const t of this.trackers) t.send(now).catch(() => { t.busy = false; }); v.requestVideoFrameCallback ? v.requestVideoFrameCallback(tick) : setTimeout(tick, 33); }; tick();
  }
  // 自动测试直接注入：list=[{side,pts}]，坐标 0..1 未镜像
  ingest(list, roi = { x: 0, y: 0, w: 1, h: 1 }, now = performance.now()) { this._count(); for (const t of this.trackers) this._result(t, list[t.i], roi, now); }

  /* ---------- 识别结果 ---------- */
  _result(t, hand, roi, now) {
    if (!this.enabled) return; if (!hand) { this._expire(now); return; }
    const A = (this.A = this.video.videoWidth ? this.video.videoWidth / this.video.videoHeight : 16 / 9), p = hand.pts.map(([x, y, z]) => [(1 - (roi.x + x * roi.w)) * A, roi.y + y * roi.h, (z || 0) * roi.w * A]);
    const s = Math.max(dist(p[0], p[9]), dist(p[5], p[17]) * 1.25), c = PALM.reduce((a, i) => [a[0] + p[i][0] / 5, a[1] + p[i][1] / 5], [0, 0]), o = this.trackers[1 - t.i];
    if (o.has && Math.hypot(o.c[0] - c[0], o.c[1] - c[1]) < Math.max(s, o.s) * 1.15) { if (!t.hand || (o.hand && o.hand.born <= t.hand.born)) { t.c = null; t.seen = 0; this._lose(t); return; } } // 两线程认到同一只：后来者让位
    t.c = c; t.s = s; t.seen = now; this.lastHand = now; this.palmN = s; this.bounds = { x0: 1 - c[0] / A, x1: 1 - c[0] / A, y0: c[1], y1: c[1] };
    if (!this.hands.length && (!this.box || now - this.boxAt > 1500)) { // 新玩家：右手初始落在屏右、左手在屏左
      this.palm = s; const W = this._bw(), u = hand.side === 'Left' ? 0.64 : hand.side === 'Right' ? 0.36 : 0.5; this.box = { x: c[0] - (u - 0.5) * W, y: c[1] - 0.06 * W * 9 / 16 };
    }
    this.palm = lerp(this.palm || s, s, 0.025); this.boxAt = now; const W = this._bw(), H = W * 9 / 16, r = { p, s, c, side: hand.side };
    if (t.hand && t.hand.raw && Math.hypot(t.hand.raw[0] - c[0], t.hand.raw[1] - c[1]) > W * 0.6) this._lose(t);
    if (!t.hand) { t.hand = new Hand(this.nid++, hand.side); t.hand.fresh = true; t.hand.tr = t; this.hands.push(t.hand); } this._hand(t.hand, r, W, H, now); this._clap(now); this._expire(now);
  }
  _lose(t) { const h = t.hand; if (!h) return; t.hand = null; const i = this.hands.indexOf(h); if (i >= 0) this.hands.splice(i, 1); this.emit('drop', h); }
  _clear() { for (const t of this.trackers) { this._lose(t); t.c = null; t.seen = 0; } }
  _bw() { return clamp(this.palm * VISION.boxPalms, 0.22, 0.95 * (this.A || 1.78)); }
  _hand(h, r, W, H, now) {
    const b = this.box, dt = h.seen ? clamp((now - h.seen) / 1000, 0.008, 0.2) : 0; let u = (r.c[0] - b.x) / W + 0.5, v = (r.c[1] - b.y) / H + 0.5; const m = 0.015;
    const qx = r.c[0] / W, qy = r.c[1] / H; // 未夹取的“屏幕单位”，用于速度
    if (u < m) b.x = r.c[0] - (m - 0.5) * W; if (u > 1 - m) b.x = r.c[0] - (0.5 - m) * W; if (v < m) b.y = r.c[1] - (m - 0.5) * H; if (v > 1 - m) b.y = r.c[1] - (0.5 - m) * H;
    u = clamp(u, m, 1 - m); v = clamp(v, m, 1 - m);
    if (dt) { const vx = (qx - h.qx) / dt, vy = (qy - h.qy) / dt; h.vx = lerp(h.vx, vx, 0.6); h.vy = lerp(h.vy, vy, 0.6); h.rvx = vx * 16 / 9; h.rvy = vy; } h.qx = qx; h.qy = qy; h.speed = Math.hypot(h.vx * 16 / 9, h.vy); h.raw = r.c; h.seen = now; h.side = r.side || h.side;
    // EMA：α 随速度 0.35→0.8
    const a = h.fresh ? 1 : lerp(VISION.alpha, VISION.alphaFast, clamp((h.speed - 0.25) / 1.6, 0, 1)); h.fresh = false; h.tx = lerp(h.tx, u, a); h.ty = lerp(h.ty, v, a);
    const k = 1 / W, rel = r.p.map((q) => [(q[0] - r.c[0]) * k, (q[1] - r.c[1]) * k, q[2] * k]); h.tpts = h.tpts ? h.tpts.map((o, i) => [lerp(o[0], rel[i][0], Math.max(a, 0.5)), lerp(o[1], rel[i][1], Math.max(a, 0.5)), rel[i][2]]) : rel; h.palmW = r.s * k;
    if (!h.pts) { h.x = h.tx; h.y = h.ty; h.pts = h.tpts; }
    // 手势（防闪：捏合/张掌 2 帧，握拳 3 帧确认）
    const f = classify(r.p, h.gesture); h.f = f; if (f.g === h.gesture) { h.candN = 0; h.cand = f.g; } else if (f.g === h.cand) { if (++h.candN >= (f.g === 'fist' || h.gesture === 'pinch' ? 3 : f.g === 'none' ? 4 : 2)) { h.gesture = f.g; h.gAt = now; h.candN = 0; } } else { h.cand = f.g; h.candN = 1; }
    // 下劈
    h.hist.push([now, qy, qx]); while (h.hist.length && now - h.hist[0][0] > 320) h.hist.shift();
    this._chop(h, now);
    // 挥手：水平折返
    const dir = Math.sign(h.vx); if (Math.abs(h.vx) > 0.35 && dir) { if (dir !== h.waveDir) { if (h.waveDir && Math.abs(qx - h.waveX) > VISION.waveAmp) { h.waves.push(now); } h.waveDir = dir; h.waveX = qx; } } while (h.waves.length && now - h.waves[0] > VISION.waveMs) h.waves.shift();
    if (h.waves.length >= VISION.waveN && h.gesture !== 'fist') { h.waves.length = 0; this.emit('wave', h); }
  }
  _chop(h, now) {
    if (h.hist.length < 2 || now - (h.chopAt || 0) < 700) return; const [, y1] = h.hist[h.hist.length - 1]; let best = 0, vel = 0; for (const [t, y] of h.hist) { best = Math.max(best, y1 - y); if (now - t > 30) vel = Math.max(vel, (y1 - y) / Math.max(0.03, (now - t) / 1000)); }
    if (best > VISION.chopD && vel > VISION.chopV && h.vy > VISION.chopV * 0.5) { h.chopAt = now; this.emit('chop', h); }
  }
  // 拍手：两只手先分开、再迅速并拢。合掌那一刻两手常糊成一只甚至都丢，所以认三种样子：
  // touch 看到并拢；gone 快速合拢途中丢了一只；dip 没看清合拢，但看到“远→近→又弹开”
  _clap(now) {
    const [a, b] = this.trackers, P = this.pair || (this.pair = []), ok = (t) => t.hand && now - t.seen < 110 && now - t.hand.born > 260; while (P.length && now - P[0][0] > 900) P.shift(); const both = ok(a) && ok(b);
    if (both || (P.length && a.hand && b.hand && now - a.seen < 60 && now - b.seen < 60)) { const k = (a.s + b.s) / 2 || 1, d = Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) / k, q = [now, d, (a.c[0] + b.c[0]) / 2 / k, (a.c[1] + b.c[1]) / 2 / k], l = P[P.length - 1]; if (!l || now - l[0] > 25) P.push(q); else if (both) P[P.length - 1] = [l[0], ...q.slice(1)]; }
    if (P.length < 3 || now - (this.clapAt || 0) < 700) return; const [t1, d1] = P[P.length - 1]; let mx = 0, mi = 0; P.forEach(([, d], i) => { mx = Math.max(mx, d); if (d <= P[mi][1]) mi = i; }); const back = P.find(([t]) => t1 - t < 190) || P[0], v = (back[1] - d1) / Math.max(0.03, (t1 - back[0]) / 1000); if (mx - d1 > 0.7 && v > 1) this.closing = now;
    const [tm, dm] = P[mi]; let pre = 0, sway = 0; for (let i = 0; i < mi; i++) if (tm - P[i][0] < 480) pre = Math.max(pre, P[i][1]); for (const q of P) if (Math.abs(q[0] - tm) < 260) sway = Math.max(sway, Math.hypot(q[2] - P[mi][2], q[3] - P[mi][3])); const still = sway < 0.55 * (mx - dm); // 两手一起晃不算：拍手时中点几乎不动
    const touch = both && d1 < VISION.clapNear && mx - d1 > VISION.clapClose && v > 1.2, gone = !both && now - t1 < 320 && d1 < 3.8 && v > VISION.clapV && d1 - v * 0.16 < 1.4, dip = dm < 3 && pre - dm > 1.3 && d1 - dm > 0.35 && now - tm < 420;
    if (still && (touch || gone || dip)) { this.clapAt = now; this.clapHow = touch ? 'touch' : gone ? 'gone' : 'dip'; P.length = 0; this.emit('clap'); }
  }
  _expire(now) { // 丢手：短暂保留；若是在下落中突然丢失（劈得太快、画面拍糊），按下劈处理
    for (const h of [...this.hands]) { const gone = now - h.seen; if (gone > 90 && !h.lostChk) { h.lostChk = true; if (h.rvy > VISION.chopLost && h.rvy > Math.abs(h.rvx) * 1.2 && h.seen - h.born > 300 && now - (h.chopAt || 0) > 700) { h.chopAt = now; this.emit('chop', h); } } else if (gone < 90) h.lostChk = false; if (gone > VISION.hold) this._lose(h.tr); }
  }

  /* ---------- 每帧插值 ---------- */
  update(dt) {
    const now = performance.now(); this._expire(now); this._clap(now); const k = 1 - Math.exp(-26 * dt);
    for (const h of this.hands) { const ox = h.x, oy = h.y; h.x = lerp(h.x, h.tx, k); h.y = lerp(h.y, h.ty, k); h.dx = h.x - ox; h.dy = h.y - oy; if (h.pts && h.tpts) h.pts = h.pts.map((p, i) => [lerp(p[0], h.tpts[i][0], k), lerp(p[1], h.tpts[i][1], k), h.tpts[i][2]]); }
  }
  setEnabled(v) { this.enabled = v; if (!v) this._clear(); }
  cycleZoom() { const L = ['auto', 1, 1.7, 2.6]; this.zoomMode = L[(L.indexOf(this.zoomMode) + 1) % L.length]; for (const t of this.trackers) { t.si = -1; t.switched = 0; t.seen = 0; t.follow = false; } return this.zoomMode; }
}
