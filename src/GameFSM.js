// GameFSM：TITLE → SHOUT_COURT → INSPECT → VERDICT → EPILOGUE。体感、麦克风、鼠标键盘三路输入并行生效。
import { TITLE, SHOUT, TESTIMONY, CLAP_UI, EVIDENCE, PROPS, INSPECT, VERDICT, CLIMAX, EPILOGUE, UI } from './script.js';

export const S = { TITLE: 'TITLE', SHOUT: 'SHOUT_COURT', INSPECT: 'INSPECT', VERDICT: 'VERDICT', EPILOGUE: 'EPILOGUE' };
export const CFG = {
  idle: 35, idleCount: 5, //       无操作复位（秒）
  dwell: 0.6, //                   悬停确认
  lock: 0.7, lockAt: 0.15, //      毒膏：持续照亮秒数 / 判定宽松度（越小越易）
  clean: 0.58, //                  擦净比例
  wipeR: 70, wipeV: 0.25, wipeHaze: 0.22, //        手擦：刷子半径、起擦速度（屏高/秒）、挥偏时整面变净的快慢
  knockStill: 0.2, knockGap: 0.65, // 握拳停顿多久算一叩 / 两叩间隔
  hintAfter: 15, //                鉴器多久没进展自动提示
  clapAfter: 900, clapBurst: 1100, // 一句出来多久后才收拍手 / 连拍间隔小于此只算一下（毫秒）
  reach: 0.085, grab: 0.06, //     抓取：离器具多近（屏高）、握住多久
  release: 0.16, orphan: 0.9, //   放下：张手多久 / 手丢了多久算松手（秒）
};
const byId = Object.fromEntries(EVIDENCE.map((e) => [e.id, e]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class GameFSM {
  constructor({ scene, ui, audio, fx, hud, hand, vision, mic, snap }) {
    Object.assign(this, { scene, ui, audio, fx, hud, hand, vision, mic, snap }); this.state = null; this.epoch = 0; this.timers = new Set(); this.found = new Set(); this.ptr = new Map(); this.held = null; this.lastInput = performance.now(); this.pipM = 1; this.motion = true; this.charge = 0;
    Object.assign(ui.h, { start: () => this.start(), advance: () => this.advance(), hint: () => this.hint(), flip: () => this.flip(), present: (id) => this.present(id), strike: (by) => this.strike(by), collected: () => ui.slots(this.found) });
    vision.on = { wave: (h) => this.onWave(h), clap: () => this.onClap('hand'), chop: (h) => this.onChop(h), drop: (h) => this.onDrop(h), lost: () => ui.note(UI.toast.lost, 3000) }; mic.on.slap = () => this.strike('slap'); mic.on.clap = (r) => this.onClapSound(r); scene.props.onLand = (id) => audio.put(id);
    this._input(); ui.pipMode(1);
  }
  /* ---------- 流程工具 ---------- */
  wait(sec) { const e = this.epoch; return new Promise((res) => { const t = setTimeout(() => { this.timers.delete(t); if (e === this.epoch) res(true); }, sec * 1000); this.timers.add(t); }); }
  skippable(sec) { const e = this.epoch; return new Promise((res) => { const done = () => { clearTimeout(t); this.timers.delete(t); if (this._skip === done) this._skip = null; if (e === this.epoch) res(true); }; const t = setTimeout(done, sec * 1000); this.timers.add(t); this._skip = done; }); }
  enter(st) {
    this.epoch++; for (const t of this.timers) clearTimeout(t); this.timers.clear(); this._skip = null; const { scene, ui, audio, fx, mic, hud } = this;
    audio.hush(); this._clapped = null; this.held = this.orphan = null; scene.props.release(); scene.props.active = null; scene.cancelTweens(); fx.clear(); ui.hideAll(); audio.rub(0); this.ptr.clear(); this.hold = 0; this.busy = false; scene.endRotate(); scene.gavelGlow = 0; scene.evidence = null; scene.flashReset && scene.flashReset(); mic.disarm(); hud.mode = 'off'; ui.idle(null); this.state = st; this.stateAt = performance.now(); this.lastInput = performance.now(); for (const h of this.vision.hands) this._release(h);
    ({ [S.TITLE]: () => this.eTitle(), [S.SHOUT]: () => this.eShout(), [S.INSPECT]: () => this.eInspect(), [S.VERDICT]: () => this.eVerdict(), [S.EPILOGUE]: () => this.eEpilogue() })[st]();
  }
  get since() { return (performance.now() - this.stateAt) / 1000; }
  _fresh() { this.found.clear(); this.used = new Set(); this.round = 0; this.hintN = {}; this.charge = 0; const s = this.scene; s.resetBowl(); s.resetGavel(); s.resetFigs(); s.flashReset(); this.ui.slots(this.found); this.ui.flipLabel(false); this.ui.poster(null); this.snap.reset(); }

  /* ---------- 标题待机 ---------- */
  eTitle() { this._fresh(); const s = this.scene; s.goTo('title', { speed: 1.9 }); s.setRig('title'); s.focus(null); this.phase = 'idle'; this.ui.state('title', -1); this.ui.show('title'); this.hud.mode = 'title'; this._chime(); this._quietCalib(); }
  async _chime() { while (this.state === S.TITLE && (await this.wait(6 + Math.random() * 6))) { this.scene.ringChime(0.6); this.audio.chime(2, 0.04); } }
  async _quietCalib() { if (await this.wait(1.2)) if (this.state === S.TITLE && performance.now() - this.mic.calibrated > 20000) this.mic.calibrate(); } // 每次回标题自动重新校准
  start() { if (this.state !== S.TITLE || this.since < 0.5) return; this.audio.unlock(); this.audio.drum(1); this.mic.deaf(1.1); this.enter(S.SHOUT); }

  /* ---------- 一 · 声控升堂与听供 ---------- */
  async eShout() {
    const s = this.scene; this._fresh(); this.phase = 'shout'; this.charge = 0; this.full = false; s.goTo('gate', { speed: 1.9 }); s.setRig('gate'); s.focus(null); this.ui.state('shout', -1); this.ui.show('shout'); this.hud.mode = 'shout';
    this.ui.shoutBig(this.mic.live ? SHOUT.big : this.vision.live ? SHOUT.nomic : SHOUT.nothing); this.ui.shoutSub(this.mic.live ? SHOUT.sub : ''); this.mic.deaf(1.0);
    if (await this.wait(9)) if (this.phase === 'shout' && this.mic.live) this.ui.shoutSub(SHOUT.more);
  }
  get shoutThr() { // 喊不动也不卡关：10 秒后门槛缓缓降低，但不低于底噪的 1.5 倍
    const m = this.mic, k = this.state === S.SHOUT ? clamp(1 - Math.max(0, this.since - 10) * 0.03, 0.6, 1) : 1; return Math.max(m.shoutThr * k, m.base * 1.5);
  }
  pump(v) { if (this.state !== S.SHOUT || this.phase !== 'shout') return; this.charge = Math.min(1, this.charge + v); this.hud.beat(); this.audio.drum(1); this.mic.deaf(0.45); this.scene.gateShake = 1; if (this.charge >= 0.995) this.openCourt(); }
  async openCourt() {
    if (this.state !== S.SHOUT || this.phase !== 'shout') return; this.phase = 'open'; this.charge = 1; this.hud.beat(); this.audio.unlock(); this.mic.deaf(3); this.audio.gavel(0.9); this.audio.drum(3, 0.28); this.audio.weiwu(0.5, 0.5); this.ui.flash(); this.ui.quake(true); this.ui.show('shout', false); this.hud.mode = 'off'; this.fx.gateDust(); this.scene.openGate();
    if (!(await this.wait(0.3))) return; const s = this.scene; s.goTo('court', { speed: 1.75 }); this.ui.state('court', 0); s.focus(null);
    if (await this.wait(1.9)) this.talk();
  }
  // 口供：一句一拍手，不计时
  async talk() {
    this.phase = 'talk'; for (this.li = 0; this.li < TESTIMONY.length; this.li++) {
      const l = TESTIMONY[this.li]; this.scene.focus(l.who); if (l.who === 'liu' && this.li > 2) this.scene.kick('liu'); this.ui.dialog(l); this.audio.pluck({ gongsun: 293.66, liu: 440, chuntao: 392, bao: 220 }[l.who], 0.2); if (l.who === 'bao') this.audio.drum(1);
      this.audio.say(l.v, { delay: this.li ? 0.25 : 1.0 }); this.lineAt = this.lastInput = performance.now(); if (!(await this.clapped())) return;
    }
    this.audio.hush(); this.audio.whoosh(0.2); this.enter(S.INSPECT);
  }
  clapped() { const e = this.epoch; return new Promise((res) => { this._clapped = () => { this._clapped = null; if (e === this.epoch) res(true); }; }); }
  // 拍手：麦克风听到，或镜头看到两掌相击
  onClap(by) {
    const now = performance.now(); if (by === 'mic' || by === 'hand') { const burst = now - (this.clapSeen || 0) < CFG.clapBurst; this.clapSeen = now; if (burst) return false; } // 连拍一串只算一下，停手片刻再拍才算下一下
    if (!this._clapped || now - this.lineAt < CFG.clapAfter) return false; this.clapBy = by; this.lastInput = performance.now(); this.audio.tap(); const d = this.ui.el.dialog; d.classList.remove('hit'); void d.offsetWidth; d.classList.add('hit'); this._clapped(); return true;
  }
  onClapSound(r) { // r=响度/门槛。刚看到两手在合拢，就放宽一半；镜头开着却没看到手，就收紧些（旁人拍手）
    this.clapR = r; if (!this.motion) return false; const v = this.vision, now = performance.now(), need = v.live ? (now - (v.closing || 0) < 450 ? 0.5 : now - v.lastHand < 1500 ? 1 : 1.25) : 1; return r >= need ? this.onClap('mic') : false;
  }
  advance() {
    this.audio.unlock(); if (this.state === S.TITLE) return this.start(); if (this.state === S.SHOUT && this.phase === 'shout') return this.openCourt();
    if (this.state === S.VERDICT && this.phase === 'strike') return this.strike('key'); if (this.state === S.INSPECT) { if (this.found.size === 3 && !this.busy) this.toCourt(); else if (this.held && this.busy) this.dropHeld(); return; }
    if (this.state === S.EPILOGUE && this.phase === 'end') return this.enter(S.TITLE);
    if (this._clapped) return void this.onClap('key'); if (this._skip) this._skip();
  }

  /* ---------- 二 · 隔空鉴器 ---------- */
  eInspect() { const s = this.scene; s.goTo('inspect', { speed: 1.9 }); s.setRig('tray'); s.focus(null); this.ui.state('inspect', 1); this.ui.show('inspect'); this.ui.slots(this.found); this.ui.flipLabel(false); this.held = null; this.hold = 0; this.progressAt = performance.now(); this.touched = {}; this.goalKey = ''; this.busy = true; this.wait(0.9).then(() => { this.busy = false; }); }
  get goal() { return EVIDENCE.find((e) => !this.found.has(e.id)); }
  get useMouse() { return !this.motion || !this.vision.live; }
  // 眼前这一步：flip 翻底 / take 拿起 / use 使用
  get sub() { const g = this.goal; return !g ? '' : g.id === 'liu' && !this.scene.flipped ? 'flip' : this.held ? 'use' : 'take'; }
  _goal() { const g = this.goal; if (!g || this.busy || this.state !== S.INSPECT) return; const k = g.id + this.sub + this.useMouse; if (k === this.goalKey) return; this.goalKey = k; this.ui.goal(g, this.sub, this.useMouse); }
  flip(on) { if (this.state !== S.INSPECT) return; this.scene.toggleFlip(on); this.audio.whoosh(0.12); this.ui.flipLabel(this.scene.flipped); }
  /* ---------- 取放器具 ---------- */
  // 只有当前这一证的器具拿得起来；用过的、没轮到的都拿不动
  canTake(id) { const g = this.goal; return this.state === S.INSPECT && !this.busy && !this.held && g && g.prop === id && ['home'].includes(this.scene.props.items[id].state); }
  take(id, ref, x, y) { if (!this.canTake(id)) return false; this.held = { id, ref }; this.scene.props.take(id, x, y); this.audio.pick(id); this.progressAt = this.lastInput = performance.now(); this.touched = {}; this.hold = 0; this.ui.pick(null); this._goal(); return true; }
  dropHeld() { const h = this.held; if (!h) return; this.held = this.orphan = null; const ev = EVIDENCE.find((e) => e.prop === h.id); this.scene.props.drop(h.id, this.found.has(ev.id)); this.audio.rub(0); this.fx.focus = null; this.hold = 0; if (this._dropped) this._dropped(); }
  deny(id) { const now = performance.now(), it = this.scene.props.items[id]; if (this.busy || it.state !== 'home' || now - (this.denyAt || 0) < 1600) return; this.denyAt = now; this.scene.props.jiggle(id); this.audio.wrong(); const ev = EVIDENCE.find((e) => e.prop === id); this.ui.toast(`${PROPS[id]}：${this.found.has(ev.id) ? INSPECT.used : INSPECT.later}`, undefined, 2200); }
  discover(id) {
    if (this.found.has(id) || this.state !== S.INSPECT || this.busy) return; this.found.add(id); const ev = byId[id], s = this.scene, e = this.epoch; this.audio.rub(0); this.fx.focus = null; this.hold = 0; for (const p of this.ptr.values()) p.uv = null; s.endRotate(); this.busy = true; this.progressAt = performance.now() + 3000; if (id === 'paste') s.revealPaste(); if (id === 'liu') s.finishWipe(); if (id === 'crack') s.revealCrack();
    this.wait(id === 'crack' ? 1.3 : 0.9).then(() => { this.audio.evidence(); this.mic.deaf(1.2); const p = s.bowlScreen(); this.fx.sparkle(p.x, p.y); this.ui.banner(ev); return this.wait(2.4); })
      .then(() => { // 得证之后：请放下器具，放下了才进下一步
        if (!this.held) return; this.ui.goal(ev, 'drop', this.useMouse); return new Promise((res) => { this._dropped = () => { this._dropped = null; if (e === this.epoch) res(); }; });
      }).then(() => { this.ui.show('goal', false); s.props.goHome(ev.prop); if (id === 'liu') { s.toggleFlip(false); this.ui.flipLabel(false); } if (id === 'crack') { s.yawGoal = s._near(0); s.pitchGoal = 0; } return this.wait(1.0); })
      .then(() => { this.progressAt = performance.now(); this.goalKey = ''; if (this.found.size === 3) { this.busy = false; this.ui.toast(INSPECT.all); this.audio.chime(3, 0.1); this.wait(1.8).then(() => this.toCourt()); } else this.busy = false; });
  }
  toCourt() { if (this.state !== S.INSPECT || this.found.size < 3) return; this.audio.drum(2, 0.28); this.enter(S.VERDICT); }
  hint() {
    this.audio.unlock(); this.audio.chime(2, 0.14); this.scene.ringChime(0.9); const n = (k) => (this.hintN[k] = (this.hintN[k] || 0) + 1);
    if (this.state === S.INSPECT) { const ev = this.goal; this.progressAt = performance.now(); if (!ev) return this.ui.toast(INSPECT.all); const up = ev.id !== 'liu' && this.scene.flipped; this.ui.toast(up ? ev.hints.up : ev.hints[this.sub]); if ((ev.id === 'liu') !== this.scene.flipped) this.ui.pulse(this.ui.el.flip); this.hintMark = { id: ev.id, until: performance.now() + 5000 }; }
    else if (this.state === S.VERDICT && this.phase === 'ask') { const r = VERDICT[this.round]; this.ui.toast(r.wrong); if (n('v' + this.round) > 1) this.ui.pulse(this.ui.chip(r.answer)); }
    else if (this.state === S.TITLE) this.ui.pulse(this.ui.el.start);
    else if (this.state === S.SHOUT && this.phase === 'shout') this.ui.shoutSub(SHOUT.more);
  }

  /* ---------- 三 · 呈器定谳 ---------- */
  async eVerdict() { const s = this.scene; s.endEvidence(); s.goTo('court', { speed: 2.2 }); s.setRig('tray'); this.used = new Set(); this.round = 0; this.phase = 'arrive'; this.ui.state('verdict', 2); this.ui.show('verdict'); s.focus('liu'); if (await this.wait(1.0)) this.ask(); }
  ask() { const r = VERDICT[this.round]; this.phase = 'ask'; this.askAt = performance.now(); this.scene.focus('liu'); this.scene.kick('liu'); this.ui.bigshout(null); this.ui.claim(r.claim); this.ui.chips(this.used, true); this.audio.pluck(440, 0.2); this.audio.say(r.v); }
  async present(id) {
    if (this.state !== S.VERDICT || this.phase !== 'ask' || this.used.has(id)) return; const r = VERDICT[this.round], s = this.scene;
    if (id !== r.answer) { if (performance.now() - (this.wrongAt || 0) < 500) return; this.wrongAt = performance.now(); this.audio.wrong(); this.ui.chipWrong(id); s.shake = 0.2; this.ui.toast(r.wrong); return; }
    this.phase = 'proof'; this.used.add(id); this.audio.hush(); this.audio.stamp(); this.audio.whoosh(0.22); this.ui.show('toast', false); this.ui.show('claim', false); this.ui.show('chips', false); s.showEvidence(id); if (!(await this.wait(0.7))) return;
    if (id === 'liu') s.tween(1.8, (t) => { s.baseMat.emissiveIntensity = Math.sin(t * Math.PI) * 1.1; });
    if (id === 'paste') s.tween(1.8, (t) => { s.pasteMat.uniforms.uGlow.value = Math.sin(t * Math.PI) * 0.8; });
    if (id === 'crack') { const nn = s.vec(0.1, -0.15, 1).normalize(), a = s.rig.position.clone().addScaledVector(nn, 0.285); if (!(await new Promise((res) => { const e = this.epoch; s.props.proofKnock(a, nn, () => res(e === this.epoch)); }))) return; this.audio.knockDull(); const p = s.project(a); this.fx.rippleDull(p.x, p.y); s.flashBowl('#ff2a12', 0.12); s.tween(2.4, (t) => { s.crackMat.uniforms.uG.value = (1 - t) * 1.2; }); }
    this.ui.bigshout(r.shout); this.audio.drum(1); s.shake = 0.3; if (!(await this.skippable(Math.max(2.3, this.audio.say(r.sv, { delay: 0.35, vol: 1.15 }) + 0.5)))) return; this.audio.hush(); s.endEvidence(); s.goTo('court', { speed: 3 }); s.focus('bao'); s.kick('liu'); if (!(await this.skippable(0.9))) return; this.round++; this.round < VERDICT.length ? this.ask() : this.climax();
  }
  async climax() {
    const s = this.scene; this.phase = 'fall'; this.ui.bigshout(null); s.focus('liu'); s.liuCollapse(); this.audio.pluck(196, 0.26); if (!(await this.wait(1.0))) return; s.focus('bao'); this.audio.whoosh(0.16); this.mic.deaf(0.9); if (!(await s.gavelRise())) return;
    this.phase = 'strike'; this.strikeAt = performance.now(); s.gavelGlow = 1; const m = this.mic.live, v = this.vision.live; this.ui.strike(m && v ? CLIMAX.slap : v ? CLIMAX.nomic : m ? CLIMAX.nocam : CLIMAX.none, m && v ? CLIMAX.chop : ''); this.mic.arm(0.6);
  }
  onChop(h) { if (this.state === S.VERDICT && this.phase === 'strike' && performance.now() - this.strikeAt > 500) this.strike('chop'); else if (this.state === S.SHOUT && !this.mic.live) this.pump(0.22); void h; }
  async strike(by) {
    if (this.state !== S.VERDICT || this.phase !== 'strike') return; this.phase = 'struck'; this.struckBy = by; this.audio.unlock(); this.mic.disarm(); const s = this.scene; s.gavelGlow = 0; this.ui.show('strike', false);
    setTimeout(() => { if (this.phase === 'struck') this.snap.grab(this.vision.video, this.vision.camera === 'on' ? this._center() : 0.5); }, 150); // 抓拍表情与动作的巅峰
    if (!(await s.gavelStrike())) return; this.mic.deaf(4); this.audio.gavel(1.4); this.audio.drum(1); this.audio.weiwu(0.45, 0.65); const p = s.project(s.gavel.position); this.fx.impact(p.x, p.y); this.ui.flash(); this.ui.quake(true); s.focus('liu'); if (!(await this.wait(0.42))) return; this.ui.show('slash'); if (await this.wait(1.2)) if (await this.skippable(2.0)) this.enter(S.EPILOGUE);
  }
  _center() { const b = this.vision.bounds, r = this.vision.roi; const c = b && performance.now() - this.vision.lastHand < 4000 ? (b.x0 + b.x1) / 2 : r.x + r.w / 2; return clamp(c * 0.6 + 0.2, 0.3, 0.7); }

  /* ---------- 四 · 余音收束 ---------- */
  async eEpilogue() {
    const s = this.scene; this.phase = 'epi'; s.chimeUp = false; this.ui.state('epilogue', 3); s.dissolve(true); this.audio.chime(3, 0.08); if (!(await this.wait(1.0))) return; s.goTo('epilogue', { speed: 1.7 }); s.setRig('epilogue'); s.resetGavel(); s.ringChime(1.2);
    if (!(await this.wait(0.9))) return; this.ui.epi(0); this.audio.pluck(293.66, 0.18); this._epiChime(); if (!(await this.skippable(Math.max(4.4, this.audio.say(EPILOGUE.v, { delay: 0.5, vol: 0.9, wet: 0.35 }) + 0.8)))) return; this.audio.hush(); s.shift(0.23, 0.06); s.chimeUp = true; this.ui.epi(1); this.audio.chime(2, 0.07);
    if (!(await this.skippable(3.6))) return; this._poster(); this.ui.epi(2); this.audio.chime(1, 0.07); if (!(await this.wait(1.0))) return; this.ui.epi(3); this.audio.stamp(); this.phase = 'end'; this.endAt = performance.now();
  }
  _poster() { const bowl = this.scene.captureBowl(); this.posterCanvas = this.snap.compose(bowl); this.ui.poster(this.posterCanvas); }
  async _epiChime() { while (this.state === S.EPILOGUE && (await this.wait(6 + Math.random() * 5))) { this.audio.chime(1, 0.05); this.scene.ringChime(0.5); } }

  /* ---------- 手势事件 ---------- */
  onWave(h) {
    if (!this.motion) return; this.lastInput = performance.now();
    if (this.state === S.TITLE && this.since > 1.2) return this.start();
    if (this.state === S.SHOUT) { if (this.phase === 'shout' && !this.mic.live) this.pump(0.36); return; }
    if (this.state === S.EPILOGUE && this.phase === 'end' && performance.now() - this.endAt > 3500) { this.audio.drum(1); this.enter(S.SHOUT); } void h;
  }
  onDrop(h) { if (this.held && this.held.ref === h) this.orphan = { x: h.x, y: h.y, until: performance.now() + CFG.orphan * 1000 }; this._release(h); if (h.dw) h.dw = 0; }
  _release(h) { if (h.grab) { h.grab = false; this.scene.endRotate(); this._magnet(); } if (h.chip) { h.chip.style.transform = ''; h.chip.classList.remove('drag'); h.chip = null; } h.uv = null; }
  _magnet() { // 松手时靠近底足/正立就吸附，路人不必转得很准
    const s = this.scene; if (this.state !== S.INSPECT) return; const d = (s.pitch * 180) / Math.PI; if (d < -62) { s.yawV = s.pitchV = 0; s.toggleFlip(true); } else if (d > -48 && d < -6) { s.yawV = s.pitchV = 0; s.pitchGoal = 0; s.yawGoal = s.yaw; } this.ui.flipLabel(s.flipped);
  }
  // 当前手在做什么
  modeOf(h) { if (this.held && this.held.ref === h) return this.held.id; if (this.state === S.INSPECT && h.grab) return 'grab'; if (this.state === S.VERDICT && h.gesture === 'pinch') return 'grab'; return 'aim'; }
  _hands(dt) {
    const W = this.scene.w, H = this.scene.h, now = performance.now(), hov = new Map(); let top = null;
    for (const h of this.vision.hands) {
      const X = h.x * W, Y = h.y * H; if (h.speed > 0.3) this.lastInput = now;
      /* 悬停蓄力 */
      const mine = this.held && this.held.ref === h, el = h.grab || h.chip || mine ? null : this.ui.dwellAt(X, Y); if (el !== h.el) { h.el = el; h.dw = 0; h.fired = false; }
      if (el && !h.fired && this.since > 0.6 && !(this.state === S.VERDICT && now - (this.askAt || 0) < 500)) { if (h.speed < 0.75) h.dw = (h.dw || 0) + dt / CFG.dwell; else h.dw = Math.max(0, (h.dw || 0) - dt * 2); hov.set(el, Math.max(hov.get(el) || 0, Math.min(1, h.dw))); if (h.dw >= 1) { h.fired = true; h.dw = 0; this.hand.ring(X, Y); this.ui.press(el); } } else if (el) hov.set(el, hov.get(el) || 0);
      const closed = h.gesture === 'pinch' || h.gesture === 'fist', P = this.scene.props;
      /* 捏证签抓扔 */
      if (this.state === S.VERDICT) { if (this.phase === 'ask' && h.gesture === 'pinch') { if (!h.chip && el && !el.disabled) { h.chip = el; h.cx = X; h.cy = Y; el.classList.add('drag'); } if (h.chip) h.chip.style.transform = `translate(${X - h.cx}px,${Y - h.cy}px) scale(1.05)`; } else if (h.chip) { const c = h.chip, up = h.cy - Y; this._release(h); if (up > H * 0.12) this.present(c.dataset.id); } continue; }
      if (this.state !== S.INSPECT) { if (h.grab) this._release(h); continue; }
      /* 手里有器具：跟手、使用、张手放下 */
      if (mine) { P.hold(this.held.id, X, Y); h.openT = h.gesture === 'open' ? (h.openT || 0) + dt : 0; top = this.held.id; if (h.openT > CFG.release) { this.dropHeld(); h.openT = 0; h.closeT = -0.3; continue; } if (!this.busy) this._use(h, X, Y, dt, h.speed, h.dx * W, h.dy * H); continue; }
      /* 手丢了又回来：接着拿 */
      if (this.orphan && this.held && Math.hypot((h.x - this.orphan.x) * W, (h.y - this.orphan.y) * H) < H * 0.24 && h.gesture !== 'open') { this.held.ref = h; this.orphan = null; h.grab = false; continue; }
      if (this.busy) { if (h.grab) this._release(h); continue; }
      /* 握住案上器具 */
      const nr = P.nearest(X, Y), inReach = nr.d < H * CFG.reach; h.nearProp = inReach ? nr.id : null;
      if (closed && !h.grab && inReach) { h.closeT = (h.closeT || 0) + dt; if (h.closeT > CFG.grab) { h.closeT = 0; if (this.canTake(nr.id)) { if (this.take(nr.id, h, X, Y)) this.hand.ring(X, Y); continue; } if (!this.held && !h.denied) { h.denied = true; this.deny(nr.id); } } continue; } if (!closed) h.denied = false; if (!closed) h.closeT = Math.min(0, (h.closeT || 0) + dt); else if (!inReach) h.closeT = 0;
      /* 捏合抓转 */
      if (h.gesture === 'pinch') { if (!h.grab) { h.grab = true; this.scene.yawGoal = this.scene.pitchGoal = null; this.audio.tap(); } else { this.scene.rotateBy(h.dx * W * 0.82, h.dy * H * 0.9); this.ui.flipLabel(this.scene.flipped); } top = top || 'grab'; } else if (h.grab) this._release(h);
    }
    if (this.orphan && now > this.orphan.until) this.dropHeld();
    if (this.state === S.INSPECT) for (const p of this.ptr.values()) if (this.held && this.held.ref === p) { this.scene.props.hold(this.held.id, p.x, p.y); const dx = p.x - (p.lx ?? p.x), dy = p.y - (p.ly ?? p.y); p.lx = p.x; p.ly = p.y; p.sp = (p.sp || 0) * 0.6 + (Math.hypot(dx, dy) / H / Math.max(dt, 0.004)) * 0.4; if (!this.busy) this._use(p, p.x, p.y, dt, p.sp, dx, dy); top = this.held.id; }
    this.ui.hover(hov); if (this.state === S.INSPECT) { const mm = top || (this.ptr.size && !this.held ? 'grab' : 'aim'); this.ui.mode(mm, (this.useMouse ? INSPECT.modesM : INSPECT.modes)[mm]); }
  }
  // 用器具。o：手或鼠标
  _use(o, X, Y, dt, speed, dx, dy) {
    const s = this.scene, H = s.h, now = performance.now(), id = this.held.id; if (id === 'candle') this.touched.candle = now;
    /* 湿帛拭尘：盏底附近按轨迹擦；挥偏了只要在用力来回，整面也会慢慢变净 */
    if (id === 'cloth' && !s.wiped) { const uv = s.wipeAt(X, Y, 2.8), on = speed > CFG.wipeV; if (s.baseVisible() && on && (uv || speed > CFG.wipeV * 2)) this._wipe(uv, o.uv, CFG.wipeR, clamp(0.45 + speed * 0.4, 0.5, 1.3), clamp(speed * 0.5, 0.2, 1), X, Y, CFG.wipeHaze * dt); o.uv = uv; if (!s.baseVisible() && now - (this.flipTip || 0) > 6000 && Math.hypot(X - s.bowlScreen().x, Y - s.bowlScreen().y) < H * 0.22) { this.flipTip = now; this.ui.toast(byId.liu.hints.flip); this.ui.pulse(this.ui.el.flip); } }
    /* 玉槌叩击：槌头碰上盏壁即一叩；贴着移动，停一停再一叩 */
    if (id === 'mallet') { const t = s.props.malletTip(X, Y), c = s.bowlScreen(), near = Math.hypot(t.x - c.x, t.y - c.y) < H * 0.42, inside = !!s.props.items.mallet.hit; o.km = (o.km || 0) + Math.hypot(dx, dy) / H; o.kt = near && speed < 0.42 ? (o.kt || 0) + dt : 0; const ok = now - (o.kAt || 0) > CFG.knockGap * 1000, hit = inside && !o.wasIn && speed > 0.2, rest = o.kt > CFG.knockStill && o.km > 0.045 && near; o.wasIn = inside; if (ok && (hit || rest) && this.knock(t.x, t.y, H * 0.06)) { o.kAt = now; o.km = 0; o.kt = 0; this.hand.ring(t.x, t.y, '#9fe9ea'); } }
  }
  knock(x, y, tol = 0) {
    const k = this.scene.knockAt(x, y, tol); if (!k) return false; this.touched.knock = performance.now(); const p = this.scene.project(k.point);
    this.wait(0.07).then(() => { if (k.dull) { this.audio.knockDull(); this.fx.rippleDull(p.x, p.y); this.scene.flashBowl('#ff2a12', 0.12); this.scene.shake = 0.5; this.ui.quake(); } else { this.audio.knockClear(); this.fx.rippleClear(p.x, p.y); this.scene.flashBowl('#4fd6e6', 0.06); } this.ui.wave(k.dull); if (k.dull && !this.found.has('crack')) this.discover('crack'); }); return true;
  }
  _wipe(uv, from, R, k, loud, x, y, haze = 0) { const now = performance.now(); this.scene.wipe(uv, from, R, k, haze); this.touched.wipe = now; this.progressAt = now; this.audio.rub(loud); this._rubAt = now; if (Math.random() < 0.6) this.fx.dust(x, y, 3); if (now - (this._cov || 0) > 110) { this._cov = now; if (this.scene.wipeCoverage() >= CFG.clean) this.discover('liu'); } }

  /* ---------- 鼠标 / 触屏 / 热键 ---------- */
  _input() {
    const c = this.scene.canvas, touch = () => { this.lastInput = performance.now(); this.audio.resume(); }; ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach((n) => window.addEventListener(n, touch, { passive: true, capture: true }));
    c.addEventListener('pointerdown', (e) => this.down(e)); c.addEventListener('pointermove', (e) => this.move(e)); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => c.addEventListener(n, (e) => this.up(e))); c.addEventListener('wheel', (e) => { e.preventDefault(); if (this.state === S.INSPECT) this.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
    document.addEventListener('scroll', (e) => { const t = e.target === document ? document.documentElement : e.target; t.scrollLeft = 0; t.scrollTop = 0; }, true); c.addEventListener('contextmenu', (e) => e.preventDefault()); ['gesturestart', 'selectstart', 'dragstart'].forEach((n) => document.addEventListener(n, (e) => e.preventDefault(), { passive: false })); document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    let spaceT = 0; window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !this.state) return; if (document.activeElement && document.activeElement.tagName === 'SELECT') return; const k = e.key.toLowerCase(); if (k === ' ' || k === 'enter') e.preventDefault(); if (e.repeat) return;
      if (k === ' ' || k === 'enter') { clearTimeout(spaceT); spaceT = setTimeout(() => this.rescue(), 1100); return this.advance(); }
      const f = { c: () => this.recalibrate(), m: () => this.toggleMotion(), v: () => { this.pipM = (this.pipM + 2) % 3; this.ui.pipMode(this.pipM); }, f: () => this.flip(), h: () => this.hint(), k: () => { this.snap.enabled = !this.snap.enabled; this.ui.note(this.snap.enabled ? UI.toast.k1 : UI.toast.k0); if (this.state === S.EPILOGUE && this.phase === 'end') this._poster(); }, r: () => this.enter(S.TITLE), z: () => this.ui.note(`${UI.toast.z} ${this.vision.cycleZoom()}`) }[k]; if (f) return f();
      if ('123'.includes(k) && k) { const i = +k - 1; if (this.state === S.VERDICT) this.present(EVIDENCE[i].id); }
    }); window.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') clearTimeout(spaceT); });
  }
  // 长按空格：工作人员代劳当前一步
  rescue() { if (this.state === S.INSPECT && this.goal && !this.busy) { const g = this.goal.id; if (g === 'liu' && !this.scene.flipped) { this.flip(true); this.wait(0.9).then(() => this.discover(g)); } else this.discover(g); } else if (this.state === S.VERDICT && this.phase === 'ask') this.present(VERDICT[this.round].answer); }
  async recalibrate() { if (!this.mic.live) return this.ui.note(UI.toast.cx); this.ui.note(UI.toast.c, 1600); this.audio.duck(1.6); if (await this.mic.calibrate()) this.ui.note(`${UI.toast.c2}（${this.mic.base.toFixed(3)}）`); }
  toggleMotion() { this.motion = !this.motion; this.vision.setEnabled(this.motion); this.hand.clear(); this.ui.note(this.motion ? UI.toast.m1 : UI.toast.m0); if (!this.motion && this.held && this.vision.hands.indexOf(this.held.ref) < 0 && ![...this.ptr.values()].includes(this.held.ref)) this.dropHeld(); }
  zoom(f) { this.scene.zoomGoal = clamp(this.scene.zoomGoal * f, 0.62, 1.35); }
  down(e) {
    e.preventDefault(); const x = e.clientX, y = e.clientY; if (this.state === S.TITLE) return; if (this.state === S.SHOUT) { if (this.phase === 'shout') { if (this.hud.inside(x, y)) this.pump(0.26); return; } if (this.phase === 'talk') this.onClap('mouse'); return; }
    if (this.state === S.VERDICT) { if (this.phase === 'strike') return this.strike('mouse'); if (this._skip && this.phase !== 'ask') this._skip(); return; } if (this.state === S.EPILOGUE) { if (this._skip) this._skip(); return; }
    if (this.state !== S.INSPECT) return; try { this.scene.canvas.setPointerCapture(e.pointerId); } catch (_) { /* 合成事件 */ } this.ptr.set(e.pointerId, { x, y, uv: null, t: performance.now() }); if (this.ptr.size === 2) { const [a, b] = [...this.ptr.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); this.scene.endRotate(); return; } if (this.busy) return;
    const q = this.ptr.get(e.pointerId), nr = this.scene.props.nearest(x, y); if (nr.d < this.scene.h * 0.055) { if (this.canTake(nr.id)) this.take(nr.id, q, x, y); else if (!this.held) this.deny(nr.id); q.prop = true; }
  }
  move(e) {
    const p = this.ptr.get(e.pointerId); if (!p || this.state !== S.INSPECT) return; const x = e.clientX, y = e.clientY, dx = x - p.x, dy = y - p.y; if (this.ptr.size >= 2) { p.x = x; p.y = y; const [a, b] = [...this.ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (this.pinch > 10 && d > 10) this.zoom(this.pinch / d); this.pinch = d; return; }
    if (!this.busy && !p.prop) { const k = 900 / this.scene.h; this.scene.rotateBy(dx * k, dy * k); this.ui.flipLabel(this.scene.flipped); } p.x = x; p.y = y;
  }
  up(e) { const p0 = this.ptr.get(e.pointerId); if (!p0) return; this.ptr.delete(e.pointerId); if (this.held && this.held.ref === p0) this.dropHeld(); this.scene.endRotate(); this.audio.rub(0); for (const p of this.ptr.values()) p.uv = null; }

  /* ---------- 每帧 ---------- */
  update(dt) {
    const { scene: s, vision, mic, hud, ui } = this, now = performance.now(), spots = [], H = s.h, u = H / 1080; mic.update(dt); if (this.motion) vision.update(dt); this._hands(dt);
    if (this.state === S.TITLE) ui.startText(...(!this.motion || !vision.live ? TITLE.nocam : vision.hands.length ? TITLE.seen : TITLE.stand));
    if (this.state === S.SHOUT && this.phase === 'talk') { const sp = this.audio.speaking, can = this.motion && (vision.live || (mic.live && mic.clapOk)); ui.clapTip(!can ? CLAP_UI.none : sp ? CLAP_UI.soon : this.li === TESTIMONY.length - 1 ? CLAP_UI.last : CLAP_UI.go, !sp, sp); }
    if (this.state === S.SHOUT && this.phase === 'shout') {
      const t = this.shoutThr; if (mic.hearing && mic.rms > t) { this.charge = Math.min(1, this.charge + dt / 0.6); this.lastInput = now; s.gateShake = Math.max(s.gateShake, 0.6 + this.charge * 0.6); } else this.charge = Math.max(0, this.charge - dt * (mic.live ? 0.4 : 0.12)); if (mic.hearing) s.gateShake = Math.max(s.gateShake, Math.min(0.5, mic.level / t * 0.4)); if (this.charge >= 1) this.openCourt();
    }
    hud.draw(dt, mic, this.charge, this.shoutThr);
    if (this.state === S.INSPECT) {
      if (this._rubAt && now - this._rubAt > 110) { this._rubAt = 0; this.audio.rub(0); }
      this._goal(); const pg = this.goal, can = !this.busy && pg && !this.held && this.sub !== 'flip'; s.props.active = can ? pg.prop : null; if (can && s.props.items[pg.prop].state === 'home' && s.camNow.p.distanceTo(s.camGoal.p) < 0.5) { const t = s.props.top(pg.prop); ui.pick({ x: t.x, y: t.y - H * 0.012 }, `${INSPECT.take}${PROPS[pg.prop]}`, vision.hands.some((h) => h.nearProp === pg.prop)); } else ui.pick(null);
      if (!this.busy) {
        const g = this.goal, mark = this.hintMark && now < this.hintMark.until && this.hintMark.id;
        if (this.held && this.held.id === 'candle' && !s.flipped) { const p = s.pasteTarget(); spots.push({ x: p.x, y: p.y, r: 62 * u }); }
        if (this.held && this.held.id === 'cloth' && s.baseVisible() && !s.wiped && now - (this.touched.wipe || 0) > 1500) { const c = s.baseScreen(); spots.push({ x: c.x, y: c.y, r: Math.max(60 * u, c.r * 0.8) }); }
        if (this.held && this.held.id === 'mallet' && (mark === 'crack' || now - this.progressAt > 8000)) { const p = s.crackTarget(); spots.push({ x: p.x, y: p.y, r: 54 * u, col: '#ff8a6a' }); }
        if (this.held && this.held.id === 'candle' && s.props.items.candle.t > 0.4) { const r = s.pasteReveal(), lit = r.value > CFG.lockAt; this.hold = clamp(this.hold + (lit ? dt : -dt * 0.9), 0, CFG.lock); if (lit) this.progressAt = now; this.fx.focus = this.hold > 0.02 && r.screen ? { ...r.screen, p: this.hold / CFG.lock } : null; if (this.hold >= CFG.lock) this.discover('paste'); } else this.fx.focus = null;
        if (g && now - this.progressAt > CFG.hintAfter * 1000 && now - this.lastInput < 8000) this.hint();
      }
    }
    if (this.state === S.EPILOGUE && this.phase === 'end') { const left = CFG.idle - (now - this.endAt) / 1000; ui.countdown(Math.max(0, Math.ceil(left))); if (left <= 0) this.enter(S.TITLE); } else if (this.state === S.EPILOGUE) ui.countdown(null);
    this.fx.spots = spots;
    if (this.state !== S.TITLE && this.state !== S.EPILOGUE && this.state) { const idle = (now - this.lastInput) / 1000; if (idle > CFG.idle - CFG.idleCount) { const left = Math.ceil(CFG.idle - idle); if (left <= 0) this.enter(S.TITLE); else ui.idle(left); this._idling = true; } else if (this._idling) { this._idling = false; ui.idle(null); } }
    this.hand.draw(dt, this.motion && this.state !== S.EPILOGUE ? vision.hands : [], (h) => this.modeOf(h), (h) => (h.fired ? 0 : h.dw || 0));
    if (this.pipM) ui.pip(vision, this.state === S.TITLE && vision.live && !vision.hands.length ? TITLE.stand[0] : '');
    if (this.pipM > 1 && now - (this._dbg || 0) > 120) { this._dbg = now; ui.debug(mic, vision, `${this.state} ${this.phase || ''}\nfps ${(this.fps || 0).toFixed(0)}  hand ${vision.fps.toFixed(0)}/s ${vision.ms.toFixed(0)}ms ${vision.delegate || ''} zoom ${vision.trackers.map((t) => (1 / t.roi.w).toFixed(1)).join('/')} (${vision.zoomMode})\n${vision.hands.map((h) => `#${h.id} ${h.gesture} v${h.speed.toFixed(1)} d48 ${h.f ? h.f.d48.toFixed(2) : ''} palm ${(vision.palmN || 0).toFixed(3)}`).join('\n') || 'no hand'}\nrms ${mic.rms.toFixed(3)} base ${mic.base.toFixed(3)} shout ${mic.shoutThr.toFixed(3)} slap ${mic.slapThr.toFixed(3)} Δ ${mic.jump.toFixed(3)}\nclap thr ${mic.clapThr.toFixed(3)} last ×${(this.clapR || 0).toFixed(2)} by ${this.clapBy || '-'} echo ${mic.couple.toFixed(2)}@${Math.round(mic.lag * 5.4)}ms`); }
    if (now - (this._st || 0) > 500) { this._st = now; ui.staff({ cam: vision.camera === 'on' ? 'on' : 'off', mic: mic.live ? (mic.calib ? 'wait' : 'on') : 'off', hand: vision.model === 'on' ? (vision.hands.length ? 'on' : 'wait') : vision.model === 'loading' ? 'wait' : 'off' }); }
  }
}
