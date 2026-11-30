// AudioEngine：音效由 Web Audio 实时合成；口供人声是 voice/ 里预先配好的 mp3。
export class AudioEngine {
  constructor() { this.ctx = null; this.muted = false; this._rub = null; }

  // 必须在用户手势内调用（iPad Safari 音频策略）
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* iOS 静音键兜底，不支持则忽略 */ }
      const c = this.ctx = new AC();
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -9; comp.knee.value = 8; comp.ratio.value = 8; comp.attack.value = 0.002; comp.release.value = 0.18;
      const post = c.createGain(); post.gain.value = 1.35;
      this.master.connect(comp); comp.connect(post); post.connect(c.destination); this.post = post; // post 也供拍手检测做参照
      this._decodeVoices();
      this.noise = this._noiseBuffer(2);
      this.pink = this._pinkBuffer(3);
      // 公堂混响
      this.reverb = c.createConvolver();
      this.reverb.buffer = this._impulse(2.4, 2.6);
      const wet = c.createGain(); wet.gain.value = 0.55;
      this.reverb.connect(wet); wet.connect(this.master);
      this._initRub();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.resume(); });
    }
    this.resume();
  }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }
  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.02);
  }
  duck(sec) { if (this.ctx) { const t = this.ctx.currentTime, g = this.master.gain; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, 0.02); g.setTargetAtTime(this.muted ? 0 : 0.9, t + sec, 0.08); } }
  get ok() { return this.ctx && this.ctx.state === 'running'; }

  _noiseBuffer(sec) {
    const c = this.ctx, b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  _pinkBuffer(sec) {
    const c = this.ctx, b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.25;
    }
    return b;
  }
  _impulse(sec, decay) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n, k = 0.25 + 0.6 * t; // 尾音渐暗
        lp += (Math.random() * 2 - 1 - lp) * (1 - k);
        d[i] = lp * Math.pow(1 - t, decay) * 1.6;
      }
    }
    return b;
  }
  _out(node, dry = 1, wet = 0) {
    const g = this.ctx.createGain(); g.gain.value = dry; node.connect(g); g.connect(this.master);
    if (wet) { const w = this.ctx.createGain(); w.gain.value = wet; node.connect(w); w.connect(this.reverb); }
  }
  _osc(type, f, t, dur, vol, { f2, attack = 0.003, dry = 1, wet = 0, detune = 0 } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.detune.value = detune;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + Math.min(dur, 0.18));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); this._out(g, dry, wet);
    o.start(t); o.stop(t + dur + 0.05);
  }
  _burst(t, dur, vol, { type = 'lowpass', f = 800, q = 0.7, dry = 1, wet = 0 } = {}) {
    const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); this._out(g, dry, wet);
    s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }

  /* ---------- 口供人声 ---------- */
  // 开机就把文件取回来；音频解锁后解码
  loadVoices(ids, base) { this.vRaw = {}; this.vBuf = {}; return Promise.all(ids.map((id) => fetch(`${base}${id}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { if (b) { this.vRaw[id] = b; this._decodeVoices(); } }).catch(() => {}))); }
  _decodeVoices() { if (!this.ctx || !this.vRaw) return; for (const [id, b] of Object.entries(this.vRaw)) { delete this.vRaw[id]; this.ctx.decodeAudioData(b).then((v) => { this.vBuf[id] = v; }).catch(() => {}); } }
  voiceLen(id) { const b = this.vBuf && this.vBuf[id]; return b ? b.duration : 0; }
  // 念一句；返回时长（没有配音则 0）。新的一句会打断旧的
  say(id, { delay = 0.25, vol = 1, wet = 0.16 } = {}) {
    this.hush(); const b = this.vBuf && this.vBuf[id]; if (!this.ok || !b) return 0; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), w = c.createGain(), t = c.currentTime + delay; s.buffer = b; g.gain.value = vol; w.gain.value = wet; s.connect(g); g.connect(this.master); g.connect(w); w.connect(this.reverb); s.start(t); this.voice = { s, g, end: t + b.duration }; return delay + b.duration;
  }
  get speaking() { return !!(this.voice && this.ctx && this.ctx.currentTime < this.voice.end); }
  hush() { const v = this.voice; if (!v) return; this.voice = null; const t = this.ctx.currentTime; v.g.gain.setTargetAtTime(0, t, 0.03); try { v.s.stop(t + 0.2); } catch (e) { /* 已停 */ } }

  // 1 堂鼓
  drum(times = 1, gap = 0.36) {
    if (!this.ok) return;
    const t0 = this.ctx.currentTime + 0.01;
    for (let i = 0; i < times; i++) {
      const t = t0 + i * gap, v = 0.75 + 0.25 * (i / Math.max(1, times - 1) || 0);
      this._osc('sine', 110, t, 0.75, 1.25 * v, { f2: 55, wet: 0.35 });
      this._osc('triangle', 220, t, 0.16, 0.22 * v, { f2: 100 });
      this._burst(t, 0.07, 0.5 * v, { f: 700, wet: 0.2 });
    }
  }
  // 2 青铜风铃
  chime(n = 1, vol = 0.14) {
    if (!this.ok) return;
    const PENTA = [587.33, 659.25, 783.99, 880, 987.77, 1174.66]; // D5 E5 G5 A5 B5 D6
    let t = this.ctx.currentTime + 0.01;
    for (let i = 0; i < n; i++) {
      const f = PENTA[(Math.random() * PENTA.length) | 0], v = vol * 1.6 * (0.7 + Math.random() * 0.5);
      [[1, 1, 2.8], [2.76, 0.42, 1.7], [5.4, 0.18, 0.8]].forEach(([m, a, d]) =>
        this._osc('sine', f * m, t, d, v * a, { dry: 0.8, wet: 0.5, detune: (Math.random() - 0.5) * 6 }));
      t += 0.09 + Math.random() * 0.24;
    }
  }
  // 3 惊堂木
  gavel(power = 1) {
    if (!this.ok) return;
    const t = this.ctx.currentTime + 0.002;
    this._burst(t, 0.03, 1.6 * power, { type: 'highpass', f: 900, wet: 0.5 });
    this._burst(t, 0.08, 4.2 * power, { type: 'bandpass', f: 450, q: 5, wet: 0.6 });
    this._burst(t, 0.06, 3.6 * power, { type: 'bandpass', f: 1100, q: 6, wet: 0.5 });
    this._osc('square', 450, t, 0.055, 0.34 * power, { f2: 330, wet: 0.4 });
    this._osc('sine', 92, t, 0.45, 1.3 * power, { f2: 40, wet: 0.35 });
    this._burst(t + 0.014, 0.11, 0.4 * power, { f: 220, wet: 0.2 });
  }
  // 堂下“威——武——”低沉回声：锯齿波经共振峰滤波
  weiwu(delay = 0.25, vol = 0.5) {
    if (!this.ok) return;
    const c = this.ctx, t = c.currentTime + delay, D = 2.5;
    [86, 92, 97.5, 104, 110.5].forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain(), o2 = c.createGain();
      o.type = 'sawtooth'; o.detune.value = (i - 2) * 9;
      const st = t + Math.random() * 0.07;
      o.frequency.setValueAtTime(f * 0.97, st);
      o.frequency.linearRampToValueAtTime(f * 1.06, st + 0.5);
      o.frequency.linearRampToValueAtTime(f * 1.02, st + 1.1);
      o.frequency.linearRampToValueAtTime(f * 0.86, st + D);
      // 威 [0,1.05] —— 武 [1.15,2.5]
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.2, st + 0.12);
      g.gain.setValueAtTime(0.19, st + 0.85);
      g.gain.linearRampToValueAtTime(0.03, st + 1.1);
      g.gain.linearRampToValueAtTime(0.21, st + 1.28);
      g.gain.setValueAtTime(0.19, st + 1.7);
      g.gain.exponentialRampToValueAtTime(0.0005, st + D);
      const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter();
      f1.type = f2.type = 'bandpass'; f1.Q.value = 4.5; f2.Q.value = 8;
      [[f1, [300, 520, 460, 330, 320]], [f2, [760, 1750, 1900, 760, 700]]].forEach(([fl, v]) => {
        fl.frequency.setValueAtTime(v[0], st);
        fl.frequency.linearRampToValueAtTime(v[1], st + 0.32);
        fl.frequency.linearRampToValueAtTime(v[2], st + 0.95);
        fl.frequency.linearRampToValueAtTime(v[3], st + 1.25);
        fl.frequency.linearRampToValueAtTime(v[4], st + D);
      });
      o2.gain.value = 0.5;
      o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(o2); o2.connect(g);
      this._out(g, vol * 1.5, vol * 1.6);
      o.start(st); o.stop(st + D + 0.1);
    });
  }
  // 4 拭尘：带通粉噪，增益随速度
  _initRub() {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.pink; s.loop = true; f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.9; g.gain.value = 0;
    s.connect(f); f.connect(g); g.connect(this.master); s.start();
    this._rub = { f, g };
  }
  rub(speed) { // 0..1，停手传 0
    if (!this.ctx || !this._rub) return;
    const t = this.ctx.currentTime, v = Math.min(1, speed);
    this._rub.g.gain.setTargetAtTime(v * 0.36, t, v > 0 ? 0.02 : 0.035);
    this._rub.f.frequency.setTargetAtTime(1500 + v * 700, t, 0.04);
  }
  // 5 叩瓷
  knockClear() {
    if (!this.ok) return;
    const t = this.ctx.currentTime + 0.002, c = this.ctx;
    [[1480, 0.5, 1.1], [2910, 0.28, 0.85], [4360, 0.1, 0.4]].forEach(([f, v, d]) => {
      const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 60;
      g.gain.setValueAtTime(v * 4, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      s.connect(b); b.connect(g); this._out(g, 0.5, 0.3);
      s.start(t); s.stop(t + 0.08);
      this._osc('sine', f, t, d, v, { attack: 0.0015, dry: 0.8, wet: 0.45 });
    });
    this._burst(t, 0.012, 0.35, { type: 'highpass', f: 3000 });
  }
  knockDull() {
    if (!this.ok) return;
    const t = this.ctx.currentTime + 0.002;
    this._osc('triangle', 420, t, 0.22, 0.8, { f2: 380 });
    this._osc('triangle', 455, t, 0.22, 0.75, { f2: 400 });
    this._osc('sine', 140, t, 0.16, 0.5, { f2: 90 });
    this._burst(t, 0.12, 0.28, { type: 'bandpass', f: 3400, q: 0.8 });
    this._burst(t + 0.035, 0.09, 0.16, { type: 'bandpass', f: 2600, q: 1.2 });
  }
  // 6 得证 / 盖印
  stamp() {
    if (!this.ok) return;
    const t = this.ctx.currentTime + 0.002;
    this._osc('sine', 130, t, 0.3, 0.8, { f2: 58, wet: 0.2 });
    this._burst(t, 0.06, 0.55, { f: 520, wet: 0.2 });
  }
  evidence() {
    if (!this.ok) return;
    this.stamp();
    const t = this.ctx.currentTime + 0.16;
    this._pluck(293.66, t, 0.3); this._pluck(440, t + 0.11, 0.26); this._pluck(587.33, t + 0.22, 0.28);
  }
  // 古琴拨弦
  _pluck(f, t, vol) {
    [[1, 1, 1.9], [2, 0.5, 1.3], [3.01, 0.26, 0.8], [4.02, 0.12, 0.5]].forEach(([m, a, d]) =>
      this._osc(m === 1 ? 'triangle' : 'sine', f * m, t, d, vol * a, { attack: 0.004, dry: 0.8, wet: 0.5 }));
    this._burst(t, 0.015, vol * 0.5, { type: 'bandpass', f: f * 5, q: 1 });
  }
  pluck(f = 440, vol = 0.22) { if (this.ok) this._pluck(f, this.ctx.currentTime + 0.005, vol); }
  wrong() {
    if (!this.ok) return;
    const t = this.ctx.currentTime + 0.005;
    this._osc('sine', 196, t, 0.22, 0.35, { f2: 165 });
    this._osc('sine', 185, t + 0.1, 0.26, 0.3, { f2: 150 });
  }
  // 取放器具：铜烛台 / 湿帛 / 玉槌
  pick(id) { if (!this.ok) return; const t = this.ctx.currentTime + 0.002; if (id === 'candle') { this._osc('sine', 1180, t, 0.35, 0.16, { wet: 0.3 }); this._burst(t, 0.03, 0.2, { type: 'bandpass', f: 2400, q: 2 }); } else if (id === 'cloth') this._burst(t, 0.16, 0.22, { type: 'bandpass', f: 1500, q: 0.8 }); else { this._osc('triangle', 520, t, 0.09, 0.3, { f2: 380 }); this._burst(t, 0.03, 0.2, { type: 'bandpass', f: 1200, q: 2 }); } }
  put(id) { if (!this.ok) return; const t = this.ctx.currentTime + 0.002; if (id === 'cloth') return this._burst(t, 0.14, 0.3, { f: 600 }); this._osc('sine', id === 'candle' ? 190 : 260, t, 0.14, 0.5, { f2: 110, wet: 0.2 }); this._burst(t, 0.04, 0.4, { type: 'bandpass', f: id === 'candle' ? 900 : 1300, q: 2, wet: 0.15 }); if (id === 'candle') this._osc('sine', 980, t, 0.4, 0.1, { wet: 0.3 }); }
  tap() { if (this.ok) this._burst(this.ctx.currentTime, 0.03, 0.16, { type: 'bandpass', f: 1300, q: 3 }); }
  whoosh(vol = 0.2) {
    if (!this.ok) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.pink; f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(1100, t + 0.4); f.frequency.exponentialRampToValueAtTime(240, t + 0.95);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.34); g.gain.linearRampToValueAtTime(0.0001, t + 1);
    s.connect(f); f.connect(g); this._out(g, 1, 0.4);
    s.start(t, Math.random()); s.stop(t + 1.05);
  }
}
