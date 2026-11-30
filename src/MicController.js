// MicController：环境底噪校准 + 喊堂充能 + 拍木冲击检测 + 拍手检测。
// 采原始声（关闭降噪/回声消除/自动增益），否则拍木声会被当噪音抹掉、阈值也会漂。
export const MIC = {
  shoutMul: 2.2, shoutMin: 0.08, shoutCap: 0.45, // 升堂：RMS > max(底噪×2.2, 0.08)，极吵时封顶以免够不着
  slapMul: 2.5, slapMin: 0.12, slapCap: 0.4, //     拍木：ΔRMS > max(底噪×2.5, 0.12)
  fillSec: 0.6, calibSec: 1.5,
};
// 拍手：高频能量骤起骤落。比四样东西都响才算——绝对下限、现场底噪、刚才的说话声、从音响漏回来的自家声音
export const CLAP = {
  min: 0.02, floorMul: 4, talkMul: 1.8, echoMul: 2.2, // 想更灵敏就调小
  rise: 0.35, fall: 0.4, hf: 0.4, //                   起音前须低于峰值的 35%；约 0.1 秒后须落到 40% 以下；高频占比（敲桌、咳嗽低频多）
  gap: 600, //                                         两次拍手最小间隔（毫秒）
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class MicController {
  constructor(audio) { Object.assign(this, { audio, state: 'off', rms: 0, peak: 0, level: 0, jump: 0, base: 0.02, shoutThr: MIC.shoutMin, slapThr: MIC.slapMin, deafUntil: 0, calib: null, hist: new Float32Array(180), hi: 0, on: {}, armedAt: Infinity, calibrated: 0, ce: new Float32Array(512), cr: new Float32Array(512), cb: new Float32Array(512), ci: 0, floor: 0.004, talk: 0, couple: 0.4, lag: 0, lagN: 0, lagC: new Float64Array(72), tail: Float32Array.from({ length: 90 }, (_, k) => Math.exp(-Math.max(0, k - 8) / 26)), clapAt: 0, clapThr: CLAP.min, clapLv: 0 }); }
  get live() { return this.state === 'on'; }

  attach(stream) {
    const t = stream && stream.getAudioTracks()[0], c = this.audio.ctx; if (!t || !c) { this.state = t ? 'off' : 'denied'; return false; }
    if (this.src) this.src.disconnect(); this.track = t; t.addEventListener('ended', () => { this.state = 'lost'; });
    this.src = c.createMediaStreamSource(new MediaStream([t])); const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90; // 滤掉空调、脚步低频
    this.an = c.createAnalyser(); this.an.fftSize = 4096; this.an.smoothingTimeConstant = 0; this.src.connect(hp); hp.connect(this.an); this.buf = new Float32Array(4096); this.state = 'on'; this._tap(); return true;
  }
  async _tap() { // 拍手通道；浏览器不支持就只靠镜头看拍手
    const c = this.audio.ctx; try { if (!this.audio._clapMod) this.audio._clapMod = c.audioWorklet.addModule(new URL('./clap.worklet.js', import.meta.url)); await this.audio._clapMod; if (!this.tap) { this.tap = new AudioWorkletNode(c, 'clap-tap', { numberOfInputs: 2, numberOfOutputs: 1 }); this.tap.port.onmessage = ({ data }) => { for (let i = 0; i < data[0].length; i++) this.feedClap(data[0][i], data[1][i], data[2][i]); }; this.audio.post.connect(this.tap, 0, 1); const z = c.createGain(); z.gain.value = 0; this.tap.connect(z); z.connect(c.destination); } this.src.connect(this.tap, 0, 0); this.clapOk = true; } catch (e) { this.clapOk = false; }
  }
  // 自家音响正在出大动静时，别把它当成玩家
  deaf(sec) { this.deafUntil = Math.max(this.deafUntil, performance.now() + sec * 1000); }
  calibrate(sec = MIC.calibSec) { if (!this.live) return Promise.resolve(false); return new Promise((res) => { if (this.calib) this.calib.res(false); this.calib = { t: sec, total: sec, v: [], res }; }); }
  get calibP() { return this.calib ? 1 - this.calib.t / this.calib.total : 0; }
  setBase(b) { this.base = clamp(b, 0.002, 0.6); this.shoutThr = clamp(Math.max(this.base * MIC.shoutMul, MIC.shoutMin), 0, Math.max(MIC.shoutCap, this.base * 1.3)); this.slapThr = clamp(Math.max(this.base * MIC.slapMul, MIC.slapMin), 0, MIC.slapCap); }
  arm(delay = 0.8) { this.armedAt = performance.now() + delay * 1000; }
  disarm() { this.armedAt = Infinity; }

  update(dt) {
    if (!this.live) { this.rms = this.level = 0; return; }
    this.an.getFloatTimeDomainData(this.buf); this.feed(this.buf, dt);
  }
  // 4096 点切 8 段（约 11ms 一段）：掉帧到 15fps 也不漏拍；“突变”只比相邻一两段，说话声爬升慢，过不了线
  feed(buf, dt) {
    const n = 8, L = buf.length / n, seg = []; let pk = 0;
    for (let k = 0; k < n; k++) { let s = 0; for (let i = k * L; i < (k + 1) * L; i++) { const v = buf[i]; s += v * v; const a = v < 0 ? -v : v; if (a > pk) pk = a; } seg.push(Math.sqrt(s / L)); }
    const now = performance.now(), rms = Math.sqrt(seg.slice(-4).reduce((a, v) => a + v * v, 0) / 4); this.rms = rms; this.peak = pk; this.level += (rms - this.level) * (rms > this.level ? 0.6 : 0.14); this.hist[(this.hi = (this.hi + 1) % this.hist.length)] = rms;
    let j = 0; for (let k = 2; k < n; k++) j = Math.max(j, seg[k] - Math.min(seg[k - 1], seg[k - 2])); this.jump = Math.max(j, this.jump * Math.exp(-dt * 6));
    if (this.calib) { const c = this.calib; c.t -= dt; c.v.push(rms); if (c.t <= 0) { this.calib = null; const v = c.v.sort((a, b) => a - b); this.setBase(v[Math.floor(v.length * 0.6)] || 0.01); this.calibrated = now; c.res(true); } return; }
    if (now < this.deafUntil) return;
    if (now >= this.armedAt && j > this.slapThr && pk > this.slapThr * 1.6) { this.disarm(); if (this.on.slap) this.on.slap(j); }
  }
  // 每 5ms 一格。判定滞后约 0.14 秒：要等它“落下去”才知道是掌声而不是“嘶——”
  feedClap(m, r, w) {
    const N = 512, e = this.ce, f = this.cr, i = this.ci++, at = (a, k) => a[(i - k + N * 4) % N]; e[i % N] = m; f[i % N] = r; this.cb[i % N] = w; if (i < 200) return;
    // 自家声音从音响绕回麦克风有延迟（几十到三百多毫秒）：边放边学这个延迟和音量，就能算出“此刻该听到多少自己”
    const mA = (this.mA = (this.mA ?? m) + (m - (this.mA ?? m)) * 0.006), rA = (this.rA = (this.rA ?? 0) + (r - (this.rA ?? 0)) * 0.006); if (rA > 0.003) { const C = this.lagC; let b = 0; for (let k = 0; k < 72; k++) { C[k] = C[k] * 0.9992 + (m - mA) * (at(f, k) - rA); if (C[k] > C[b]) b = k; } this.lag = C[b] > 0 ? b : this.lag; this.lagN++; }
    const L = this.lagN > 250 ? this.lag : -1, own = (o) => { let v = 0; if (L < 0) { for (let k = 0; k < 72; k++) v = Math.max(v, at(f, o + k)); return v; } for (let k = -6; k < 90; k++) { const q = o + L + k; if (q >= 0) v = Math.max(v, at(f, q) * (k < 8 ? 1 : this.tail[k])); } return v; };
    const ref0 = own(0); if (ref0 > 0.006) { const q = Math.min(m / ref0, this.couple * 2 + 0.05); this.couple += (q - this.couple) * (q > this.couple ? 0.02 : 0.002); }
    this.floor += (m - this.floor) * (m > this.floor ? 0.0012 : 0.02); const old = Math.max(0, at(e, 40) - this.couple * own(40) * 1.2); this.talk = Math.max(this.talk * 0.9925, performance.now() - this.clapAt < 520 ? 0 : old);
    const pk = at(e, 26); if (pk < CLAP.min * 0.5) return; const thr = (this.clapThr = Math.max(CLAP.min, this.floor * CLAP.floorMul, this.talk * CLAP.talkMul, this.couple * own(26) * CLAP.echoMul)); this.clapLv = Math.max(this.clapLv * 0.99, m);
    if (pk < thr * 0.5) return; for (let k = 23; k <= 29; k++) if (at(e, k) > pk) return; // 26 格前是局部峰
    let lo = 9; for (let k = 28; k <= 32; k++) lo = Math.min(lo, at(e, k)); let af = 0; for (let k = 0; k < 9; k++) af += at(e, k) / 9; if (lo > pk * CLAP.rise || af > pk * CLAP.fall) return; let bp = 0; for (let k = 24; k <= 28; k++) bp = Math.max(bp, at(this.cb, k)); let mid = 0; for (let k = 16; k < 20; k++) mid += at(e, k) / 4; if (pk < bp * CLAP.hf || mid > pk * 0.5) return;
    const now = performance.now(); if (now < this.deafUntil || this.calib || now - this.clapAt < CLAP.gap) return; const ratio = pk / thr; if (this.on.clap && this.on.clap(ratio)) { this.clapAt = now; this.talk = 0; }
  }
  get hearing() { return this.live && !this.calib && performance.now() >= this.deafUntil; }
  get shouting() { return this.hearing && this.rms > this.shoutThr; }
}
