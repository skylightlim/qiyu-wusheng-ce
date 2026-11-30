// Props：案上三件器具——烛台（左，圆凳上）、湿帛与玉槌（右，漆盘上）。
// 一直摆在盏旁；被抓住才离案，松手就落回案面，不会凭空出现或消失。
// 坐标用“盏台坐标”：原点在盏台中心，盏口半径为 1，y=0 是案面。
import * as THREE from 'three';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), DOWN = new V3(0, -1, 0), Z = new V3(0, 0, 1);

const STEM = 0.7; //      手握烛台处：火焰下方多少
const HANDLE = 0.86; //   玉槌柄长
export const HOME = { candle: new V3(-2.08, 1.2, 0.02), cloth: new V3(2.4, 0.11, -0.34), mallet: new V3(2.28, 0.17, 0.36) };
const LIE = new Q4().setFromAxisAngle(Y, 0.16).multiply(new Q4().setFromAxisAngle(X, -Math.PI / 2)); // 玉槌平放：柄朝玩家

export class Props {
  constructor(S, { K, KIT, RIM }) {
    Object.assign(this, { S, K, KIT, RIM, items: {}, onLand: null, active: null, hot: 0 });
    this._stand(); this._candle(); this._cloth(); this._mallet();
    for (const [id, it] of Object.entries(this.items)) { Object.assign(it, { id, p: HOME[id].clone(), q: it.q0.clone(), state: 'home', t: 0, sx: 0, sy: 0, spot: HOME[id].clone(), jig: 0 }); it.blob = S._blob(0, 0, it.blobS, 0); it.blob.renderOrder = 1; S.kit.add(it.blob); }
    // 可取器具脚下的金环
    const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 64), new THREE.MeshBasicMaterial({ color: '#ffcf6a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.renderOrder = 3; S.kit.add(m); this.ring = m;
    this.reset();
  }
  kit(p) { return new V3((p.x - this.KIT.x) / this.K, (p.y - this.KIT.y) / this.K, (p.z - this.KIT.z) / this.K); }
  world(p) { return new V3(this.KIT.x + p.x * this.K, this.KIT.y + p.y * this.K, this.KIT.z + p.z * this.K); }

  /* ---------- 造型 ---------- */
  _stand() {
    const S = this.S, lac = new THREE.MeshStandardMaterial({ color: '#4a1410', roughness: 0.38, envMapIntensity: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: '#191313', roughness: 0.4 });
    // 烛凳
    const st = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.34, 0], [0.36, 0.03], [0.29, 0.07], [0.25, 0.17], [0.29, 0.27], [0.35, 0.3], [0.35, 0.335], [0, 0.335]].map(([a, b]) => new THREE.Vector2(a, b)), 48), lac); st.position.set(HOME.candle.x, 0.004, HOME.candle.z); S.kit.add(st);
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.011, 8, 64), S.brass); r.rotation.x = Math.PI / 2; r.position.set(HOME.candle.x, 0.335, HOME.candle.z); S.kit.add(r);
    const b0 = S._blob(HOME.candle.x, HOME.candle.z, 1.15, 0.8); S.kit.add(b0);
    // 漆盘
    const W = 0.84, D = 1.78, cx = 2.42, cz = 0.32, g = new THREE.Group(); g.position.set(cx, 0, cz); S.kit.add(g);
    const base = new THREE.Mesh(new THREE.BoxGeometry(W, 0.05, D), dark); base.position.y = 0.03; g.add(base);
    for (const [w, d, x, z] of [[W + 0.07, 0.05, 0, D / 2], [W + 0.07, 0.05, 0, -D / 2], [0.05, D, W / 2, 0], [0.05, D, -W / 2, 0]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), lac); e.position.set(x, 0.06, z); g.add(e); const t = new THREE.Mesh(new THREE.BoxGeometry(w, 0.014, d * (d > 1 ? 1 : 0.5)), S.brass); t.position.set(x, 0.124, z); t.scale.x = w > 0.1 ? 1 : 0.5; g.add(t); }
    const b1 = S._blob(0, 0, 1, 0.8); b1.scale.set(1.7, 2.7, 1); g.add(b1);
  }
  _candle() { this.items.candle = { g: this.S.candle, q0: new Q4(), blobS: 0.8, name: 'candle' }; }
  _cloth() {
    const S = this.S, c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#dfe9e2'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 256; i += 3) { x.fillStyle = `rgba(90,130,130,${0.05 + 0.05 * Math.random()})`; x.fillRect(i, 0, 1, 256); x.fillRect(0, i, 256, 1); } x.strokeStyle = '#3f7f88'; x.lineWidth = 9; x.strokeRect(15, 15, 226, 226); x.lineWidth = 2.5; x.strokeRect(27, 27, 202, 202); x.fillStyle = 'rgba(70,120,130,.16)'; for (let i = 0; i < 16; i++) { x.beginPath(); x.ellipse(40 + Math.random() * 176, 40 + Math.random() * 176, 12 + Math.random() * 26, 8 + Math.random() * 18, Math.random() * 3, 0, 7); x.fill(); }
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; const mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, emissive: '#2b3a3a', emissiveIntensity: 0.6 });
    const g = new THREE.Group(); g.scale.setScalar(this.K); S.scene.add(g);
    // 叠好的样子
    const fold = new THREE.Group(); g.add(fold); for (let i = 0; i < 3; i++) { const geo = new THREE.BoxGeometry(0.6 - i * 0.025, 0.04, 0.48 - i * 0.03, 14, 1, 10), p = geo.attributes.position; for (let k = 0; k < p.count; k++) p.setY(k, p.getY(k) + Math.sin(p.getX(k) * 8 + i * 2) * 0.008 + Math.cos(p.getZ(k) * 9 + i) * 0.007); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, mat); m.position.set((i % 2 ? 1 : -1) * 0.012, -0.03 + i * 0.038, 0); m.rotation.y = (i - 1) * 0.03; fold.add(m); }
    // 展开的样子
    const og = new THREE.PlaneGeometry(0.66, 0.54, 18, 14), open = new THREE.Mesh(og, mat); open.visible = false; open.userData.p0 = og.attributes.position.array.slice(); g.add(open);
    this.items.cloth = { g, fold, open, q0: new Q4(), blobS: 1.0, k: 0 };
  }
  _mallet() {
    const S = this.S, g = new THREE.Group(); g.scale.setScalar(this.K); S.scene.add(g); const jade = new THREE.MeshStandardMaterial({ color: '#b9dcc2', roughness: 0.2, envMapIntensity: 1.3, emissive: '#2f5a45', emissiveIntensity: 0.25 });
    const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.2, 6, 22), jade); head.rotation.z = Math.PI / 2; g.add(head); for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.012, 8, 32), S.brass); r.rotation.y = Math.PI / 2; r.position.x = s * 0.075; g.add(r); }
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.033, HANDLE, 14), new THREE.MeshStandardMaterial({ color: '#7a4c2c', roughness: 0.5 })); h.position.y = -HANDLE / 2 - 0.06; g.add(h); const kn = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 10), S.brass); kn.position.y = -HANDLE - 0.07; g.add(kn);
    this.items.mallet = { g, q0: LIE.clone(), blobS: 0.9, hit: null };
  }

  /* ---------- 状态 ---------- */
  reset() { for (const it of Object.values(this.items)) { it.p.copy(HOME[it.id]); it.q.copy(it.q0); it.spot.copy(HOME[it.id]); it.state = 'home'; it.strike = null; it.jig = 0; if (it.open) this._unfold(it, 0); } this.active = null; }
  get held() { return Object.values(this.items).find((i) => i.state === 'held') || null; }
  take(id, x, y) { const it = this.items[id]; it.state = 'held'; it.sx = x; it.sy = y; it.t = 0; it.lag = new V3(); }
  hold(id, x, y) { const it = this.items[id]; it.sx = x; it.sy = y; }
  // 松手：就近落下（烛台落在盏台上、盏的两侧；帛与槌落回漆盘或左侧案面）；home=true 则回原位
  drop(id, home = false) {
    const it = this.items[id]; if (it.state !== 'held') return; const to = HOME[id].clone();
    if (!home) { if (id === 'candle') { if (Math.hypot(it.p.x - to.x, it.p.z - to.z) > 0.6) { const s = it.p.x < 0 ? -1 : 1, z = clamp(it.p.z, -1.1, 0.5); to.set(s * Math.sqrt(1.42 * 1.42 - z * z), 0.97, z); } } else if (it.p.x < -0.5) to.set(-1.98, id === 'cloth' ? 0.06 : 0.11, id === 'cloth' ? 0.9 : 0.66); }
    this._fly(it, to);
  }
  _fly(it, to, slow = false) { Object.assign(it, { state: 'fall', t: 0, from: it.p.clone(), fq: it.q.clone(), landed: false, slow, strike: null }); it.spot.copy(to); }
  jiggle(id) { this.items[id].jig = 1; }
  release() { for (const it of Object.values(this.items)) it.state === 'held' ? this.drop(it.id, true) : this.goHome(it.id); }
  goHome(id) { const it = this.items[id]; if (it.state === 'home' && it.spot.distanceTo(HOME[id]) > 0.05) this._fly(it, HOME[id], true); }

  /* ---------- 屏幕位置 ---------- */
  // 器具在屏上的一条“可抓线段”
  seg(id) { const it = this.items[id], S = this.S, P = (v) => S.project(this.world(v)); if (id === 'candle') return [P(new V3(it.p.x, it.p.y - 0.84, it.p.z)), P(new V3(it.p.x, it.p.y, it.p.z))]; if (id === 'mallet') { const d = DOWN.clone().applyQuaternion(it.q); return [P(it.p), P(it.p.clone().addScaledVector(d, HANDLE))]; } return [P(it.p.clone().addScaledVector(X, -0.2)), P(it.p.clone().addScaledVector(X, 0.2))]; }
  screen(id) { const [a, b] = this.seg(id); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  top(id) { const [a, b] = this.seg(id), y = Math.min(a.y, b.y); return { x: (a.x + b.x) / 2, y }; }
  near(id, x, y) { const [a, b] = this.seg(id), dx = b.x - a.x, dy = b.y - a.y, t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(x - a.x - dx * t, y - a.y - dy * t); }
  nearest(x, y) { let best = null; for (const id of Object.keys(this.items)) { const d = this.near(id, x, y); if (!best || d < best.d) best = { id, d }; } return best; }
  // 槌头在手的斜上方、朝着盏
  malletTip(x, y) { const S = this.S, b = S.bowlScreen(), s = clamp((x - b.x) / (S.h * 0.16), -1, 1); return { x: x - s * S.h * 0.085, y: y - S.h * 0.115 }; }

  /* ---------- 持握姿态 ---------- */
  _ray(x, y) { this.S.ray.setFromCamera(this.S.ndc(x, y), this.S.camera); return this.S.ray.ray; }
  _planeAt(x, y, worldPt) { const n = this.S.camera.getWorldDirection(new V3()), r = this._ray(x, y), t = worldPt.clone().sub(r.origin).dot(n) / r.direction.dot(n); return r.at(t, new V3()); }
  _poseCandle(it) {
    const r = this._ray(it.sx, it.sy), py = this.KIT.y + (this.cy - STEM) * this.K, t = (py - r.origin.y) / (Math.abs(r.direction.y) < 1e-3 ? -1e-3 : r.direction.y), q = this.kit(t > 0 ? r.at(t, new V3()) : it.g.position); q.x = clamp(q.x, -3, 3); q.z = clamp(q.z, -1.7, 1.9);
    const l = Math.hypot(q.x, q.z), lift = Math.max(0, (this.S.rig.position.y - this.KIT.y) / this.K - this.S.MIDY); it.want = new V3(q.x, this.RIM + 0.34 + 1.05 * (1 - sstep(0.35, 1.5, l)) + lift * 0.75, q.z); it.wq = it.q0;
  }
  _poseCloth(it, dt) {
    const S = this.S, cam = S.camera; let pt, n, sx = it.sx, sy = it.sy; if (S.wiped) { const c = S.baseScreen(), dx = sx - c.x || 1, dy = sy - c.y, l = Math.hypot(dx, dy) || 1, m = c.r * 1.9; if (l < m) { const k = dx < 0 ? -1 : 1; sx = c.x + k * m; sy = c.y + Math.max(dy, c.r * 0.5); } } // 擦净后帛让到一旁，别挡着“柳”字
    if (S.baseVisible() && !S.wiped) { const d = S.dirt; d.updateWorldMatrix(true, false); n = Z.clone().transformDirection(d.matrixWorld); if (n.dot(cam.getWorldDirection(new V3())) > 0) n.negate(); const c = d.getWorldPosition(new V3()), r = this._ray(it.sx, it.sy), t = c.clone().addScaledVector(n, 0.05 * this.K).sub(r.origin).dot(n) / r.direction.dot(n), q = r.at(t, new V3()); if (t > 0 && q.distanceTo(c) < 1.0 * this.K) { pt = q; it.on = true; } } if (!pt) { it.on = false; n = cam.getWorldDirection(new V3()).negate(); pt = this._planeAt(sx, sy, S.rig.position.clone().addScaledVector(n, 1.05 * this.K)); }
    it.want = this.kit(pt); it.wq = new Q4().setFromUnitVectors(Z, n); void dt;
  }
  _poseMallet(it) {
    const S = this.S, m = this.malletTip(it.sx, it.sy), h = S.cast(m.x, m.y, S.knockMeshes), cd = S.camera.getWorldDirection(new V3()); let w; it.hit = h;
    if (h) { const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.dot(cd) > 0) n.negate(); w = h.point.clone().addScaledVector(n, 0.3 * this.K); } else w = this._planeAt(m.x, m.y, S.rig.position.clone().addScaledVector(cd, -0.55 * this.K));
    const hw = this._planeAt(it.sx, it.sy, w), dir = hw.sub(w).addScaledVector(cd, -0.16 * this.K).normalize(); it.want = this.kit(w); it.wq = new Q4().setFromUnitVectors(DOWN, dir); it.tip = m;
  }
  // 叩：槌头击向 point（世界坐标）再弹回
  strike(point, n) { const it = this.items.mallet; it.strike = { t: 0, a: this.kit(point.clone().addScaledVector(n, 0.2 * this.K)), n: n.clone() }; }
  // 定谳亮证：玉槌自己从漆盘飞起，叩一下再回去
  proofKnock(point, n, onHit) { const it = this.items.mallet; it.state = 'proof'; it.t = 0; it.from = it.p.clone(); it.fq = it.q.clone(); it.pa = this.kit(point.clone().addScaledVector(n, 0.2 * this.K)); it.pn = n.clone(); it.onHit = onHit; it.hitDone = false; const x = new V3(1, 0, 0); it.pq = new Q4().setFromUnitVectors(x, n); const dn = DOWN.clone().applyQuaternion(it.pq), want = new V3(0.35, -0.8, 0.5).projectOnPlane(n).normalize(); dn.projectOnPlane(n).normalize(); it.pq.premultiply(new Q4().setFromAxisAngle(n, Math.atan2(n.dot(dn.clone().cross(want)), dn.dot(want)))); }
  _unfold(it, k) { it.k = k; it.open.visible = k > 0.02; it.fold.visible = k < 0.6; it.open.scale.setScalar(0.35 + 0.65 * k); it.fold.scale.setScalar(Math.max(0.01, 1 - k)); }

  update(dt, T) {
    const S = this.S, c = this.items.candle; this.cy = c.p.y;
    for (const it of Object.values(this.items)) {
      if (it.state === 'held') {
        it.t += dt; const op = it.p.clone(); it.id === 'candle' ? this._poseCandle(it) : it.id === 'cloth' ? this._poseCloth(it, dt) : this._poseMallet(it);
        const k = 1 - Math.exp(-(it.t < 0.25 ? 11 : it.id === 'candle' ? 15 : 20) * dt); if (it.strike) { const s = it.strike; s.t += dt; const a = s.t < 0.07 ? s.t / 0.07 : 1 - sstep(0.07, 0.3, s.t); it.p.lerp(it.want.clone().lerp(s.a, a), 1 - Math.exp(-45 * dt)); if (s.t > 0.3) it.strike = null; } else it.p.lerp(it.want, k);
        it.q.slerp(it.wq, 1 - Math.exp(-14 * dt)); it.vel = it.p.clone().sub(op).divideScalar(Math.max(dt, 1e-3));
        if (it.id === 'candle') { const tilt = new Q4().setFromUnitVectors(Y, new V3(clamp(it.vel.x * 0.035, -0.16, 0.16), 1, clamp(it.vel.z * 0.035, -0.12, 0.12)).normalize()); it.q.slerp(tilt, 1 - Math.exp(-8 * dt)); }
      } else if (it.state === 'fall') {
        const D = it.slow ? 0.9 : 0.5; it.t += dt; const u = Math.min(1, it.t / D), e = sstep(0, 1, u), far = Math.hypot(it.from.x - it.spot.x, it.from.z - it.spot.z); it.p.lerpVectors(it.from, it.spot, e); it.p.y = lerp(it.from.y, it.spot.y, u * u) + Math.sin(u * Math.PI) * Math.min(0.5, far * 0.22); it.q.slerpQuaternions(it.fq, it.q0, sstep(0, 0.85, u));
        if (u >= 1) { if (!it.landed) { it.landed = true; it.bt = 0; if (this.onLand) this.onLand(it.id); } it.bt += dt; const b = it.bt; it.p.y = it.spot.y + (it.id === 'cloth' ? 0 : Math.abs(Math.sin(b * 19)) * 0.06 * Math.exp(-b * 9)); if (b > 0.45) { it.p.y = it.spot.y; it.state = 'home'; it.slow = false; } }
      } else if (it.state === 'proof') {
        it.t += dt; const t = it.t, wind = it.pa.clone().addScaledVector(it.pn, 0.5); if (t < 0.7) { const e = sstep(0, 1, t / 0.7); it.p.lerpVectors(it.from, wind, e); it.p.y += Math.sin(e * Math.PI) * 0.35; it.q.slerpQuaternions(it.fq, it.pq, e); } else if (t < 0.8) it.p.lerpVectors(wind, it.pa, (t - 0.7) / 0.1); else { if (!it.hitDone) { it.hitDone = true; if (it.onHit) it.onHit(); } const e = sstep(0.8, 1.25, t); it.p.lerpVectors(it.pa, wind, e); if (t > 1.5) this._fly(it, HOME.mallet, true); }
      } else { it.p.copy(it.spot); it.q.copy(it.q0); it.vel = null; }
      it.jig = Math.max(0, it.jig - dt * 2.2); it.g.position.copy(this.world(it.p)); it.g.quaternion.copy(it.q); if (it.jig > 0) it.g.position.x += Math.sin(T * 60) * 0.012 * it.jig;
      const gy = it.state === 'home' && it.spot.distanceTo(HOME[it.id]) < 0.05 ? -1 : 0, low = it.id === 'candle' ? it.p.y - 0.86 : it.p.y, bl = it.blob; bl.position.x = it.p.x; bl.position.z = it.p.z; bl.position.y = 0.014; bl.material.opacity = gy < 0 ? 0 : 0.75 * Math.exp(-Math.max(0, low) * 1.7); bl.visible = bl.material.opacity > 0.02;
    }
    const cl = this.items.cloth, want = cl.state === 'held' ? 1 : 0; if (Math.abs(cl.k - want) > 0.002) this._unfold(cl, lerp(cl.k, want, 1 - Math.exp(-14 * dt)));
    if (cl.open.visible) { const p = cl.open.geometry.attributes.position, p0 = cl.open.userData.p0, vx = cl.vel ? clamp(cl.vel.x * 0.02, -0.14, 0.14) : 0, vy = cl.vel ? clamp(cl.vel.y * 0.02, -0.12, 0.12) : 0, f = cl.on ? 0.35 : 1; for (let i = 0; i < p.count; i++) { const x = p0[i * 3], y = p0[i * 3 + 1], r2 = x * x * 3 + y * y * 4; p.setXYZ(i, x * (1 - r2 * 0.12 * f) - vx * r2, y - (cl.on ? 0 : r2 * 0.12) - vy * r2, (Math.sin(x * 11 + T * 3 + y * 4) * 0.024 + Math.cos(y * 13 - T * 2) * 0.018) * (0.5 + f) - r2 * 0.2 * f + 0.03); } p.needsUpdate = true; cl.open.geometry.computeVertexNormals(); }
    const a = this.active && this.items[this.active], show = a && a.state === 'home' ? 1 : 0; this.hot = lerp(this.hot, show, 1 - Math.exp(-7 * dt)); if (a && show) { this.ring.position.set(a.spot.x, a.id === 'candle' && a.spot.y > 1 ? 0.36 : 0.14, a.spot.z + (a.id === 'mallet' ? 0.36 : 0)); this.rs = a.id === 'mallet' ? 0.62 : a.id === 'cloth' ? 0.52 : 0.42; } const pu = 0.5 + 0.5 * Math.sin(T * 4.2); this.ring.scale.setScalar((this.rs || 0.5) * (1 + pu * 0.12)); this.ring.material.opacity = this.hot * (0.55 + 0.45 * pu); this.ring.visible = this.hot > 0.02;
  }
}
