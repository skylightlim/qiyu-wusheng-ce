// UIController：大字号 HUD。只管显示与点击；流程在 GameFSM。
import { META, CAST, TITLE, SHOUT, CLAP_UI, EVIDENCE, INSPECT, PRESENT, CLIMAX, EPILOGUE, UI } from './script.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
export const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<em>$1</em>');
const reflow = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

const ICON = {
  clap: '<path d="M9 22 18 9.500a2 2 0 0 1 3.300 2.200L17 18m2.200-3 3.600-5.200a2 2 0 0 1 3.300 2.200L22 18.500m2.300-3 1.900-2.700a2 2 0 0 1 3.300 2.200l-6.300 11.500c-3 5.500-8.700 7.500-13.200 4.600-4-2.600-4.700-6-2.500-9.600"/><path d="M14 5 13 2M20 4.500 20.500 1.500M8.500 8.500 6 6.500M33 10l2.500-1.500M33.500 15.500l3 .3"/>',
  // 手势图标（40×40 线稿）
  open: '<path d="M13 23V10.5a2.2 2.2 0 0 1 4.4 0V19m0-1V7.2a2.2 2.2 0 0 1 4.4 0V18m0-.5V8.6a2.2 2.2 0 0 1 4.4 0V20m0-1v-6a2.2 2.2 0 0 1 4.4 0v11c0 6.500-4 11-9.500 11-4.500 0-7-2-9.500-6l-4.300-7c-1.400-2.500 1.700-4.300 3.500-2.300L13 23.500"/>',
  fist: '<path d="M10 20v-5a3 3 0 0 1 5.500-1.500A3 3 0 0 1 21 13a3 3 0 0 1 5.300.8A3 3 0 0 1 31 16v7c0 6.500-4 10.500-10 10.500S10 30 10 24z"/><path d="M15.500 14v5M21 13.500V19M26.300 14v5M10 22c4-1.500 8-1.500 11 0 1.600 1.200.6 3.600-1.600 3.200L15 24.500"/>',
  pinch: '<path d="M18 17c-1.500-4-.5-8 2.500-11 1.800-1.500 4 .3 3 2.300-1.600 3-1.800 5.700-.5 8.700"/><path d="M18 17c-2-2.500-4.500-4.500-7-4.800-2.300 0-2.700 2.800-.8 3.800 3 1.500 4 3.500 4.800 7 1 6 4.500 10.500 9.500 10.500 5.500 0 8.500-4 8.500-10v-9a2.100 2.100 0 0 0-4.200 0V20m0-3.500V11a2.100 2.100 0 0 0-4.200 0v7.500"/><circle cx="19.500" cy="16.800" r="1.600" fill="currentColor"/>',
  candle: '<path d="M20 4c4 5 5.500 8 5.500 11a5.500 5.500 0 0 1-11 0c0-3 1.500-6 5.500-11z"/><path d="M16 22h8v10h-8zM10 35h20"/>',
  cloth: '<path d="M8 15c5-5 10 3 15-1s6-4 10-1l-3 15c-5 3-8-1-12 1s-7 1-9-1z"/><path d="M14 21c4-2 7 3 11 0M13 26c4 0 7 2 11-1"/>',
  mallet: '<path d="M8 11 20 5l4 8-12 6z"/><path d="m18 14 12 19"/><path d="M28 9c4 2 5 5 5 8"/>',
  flip: '<path d="M10 13h20c-1 9-5 12-7 12h-6c-2 0-6-3-7-12z"/><path d="M6 31a15 6 0 0 0 28 0"/><path d="M34 26v5h-5"/>',
  bell: '<path d="M20 5v4M9 24c1-9 5-14 11-14s10 5 11 14zM6 24h28"/><path d="M13 24v5M20 24v8M27 24v5"/>',
  wave: '<path d="M9 14c-2 3-2 7 0 10M5 11c-3 5-3 11 0 16M31 14c2 3 2 7 0 10M35 11c3 5 3 11 0 16"/>',
};
export const icon = (n) => `<svg class="ico" viewBox="0 0 40 40" aria-hidden="true">${ICON[n] || ''}</svg>`;

export class UIController {
  constructor(tf) {
    this.h = {}; const root = (this.root = $('#ui')); document.documentElement.style.setProperty('--paper', `url(${tf.paperURL()})`);
    this.seal = {}; for (const e of EVIDENCE) this.seal[e.id] = tf.sealCanvas(e.seal, { size: 256 }).toDataURL(); this.bigSeal = tf.sealCanvas(EPILOGUE.seal, { size: 420, seed: 21 }).toDataURL();
    root.innerHTML = `
    <header id="top"><div class="case cal">${META.caseNo} · ${META.caseName}</div><ol id="acts">${UI.acts.map((a) => `<li><i></i><span>${a}</span></li>`).join('')}</ol></header>
    <section id="title"><div class="tt"><p class="kick">${META.subtitle}</p><h1 class="cal">${META.series}</h1><p class="sub"><b class="cal">${META.caseNo}</b><span class="cal">《${META.caseName}》</span></p><p class="motto">${META.motto.join('<br>')}</p></div>
      <button id="start" data-dwell><span class="hand">${icon('open')}${icon('wave')}</span><span class="tx"><small></small><b class="cal"></b></span></button></section>
    <section id="shout"><h2 class="cal">${SHOUT.big}</h2><p class="sub"></p></section>
    <section id="dialog"><div class="strip"><div class="who cal"></div><p class="line"></p><i class="snd"><b></b><b></b><b></b><b></b></i></div><p class="clap">${icon('clap')}<span></span></p></section>
    <section id="inspect"><div id="goal"><span class="gi"></span><p></p></div>
      <ul id="slots">${EVIDENCE.map((e) => `<li data-id="${e.id}"><div class="slot"><img alt="" src="${this.seal[e.id]}"></div><span>${e.label}</span></li>`).join('')}</ul>
      <div id="side"><button id="flip" class="dw" data-dwell>${icon('flip')}<span></span></button><button id="bell" class="dw" data-dwell>${icon('bell')}<span>${INSPECT.hint}</span></button></div>
      <div id="pick"><b></b><i></i></div>
      <p id="mode"><span class="mi"></span><b></b></p>
      <div id="banner"><img alt=""><p></p></div></section>
    <section id="verdict"><div id="claim"><div class="who cal">${CAST.liu}</div><p class="line"></p></div><div id="chips"><p class="lead">${PRESENT}</p><div class="row">${EVIDENCE.map((e) => `<button data-id="${e.id}" data-dwell><img alt="" src="${this.seal[e.id]}"><span class="cal">${e.label}</span></button>`).join('')}</div></div></section>
    <div id="bigshout"><p class="by cal">${CAST.bao}</p><p class="big cal"></p></div>
    <div id="strike"><p class="cal a"></p><p class="cal b"></p></div>
    <div id="slash"><p class="cal">${CLIMAX.line[0]}</p><p class="cal red">${CLIMAX.line[1]}</p></div>
    <section id="epi"><div class="conf"><p class="by cal">${EPILOGUE.by}</p><p class="tx">${EPILOGUE.confession}</p></div><p class="verse cal">${EPILOGUE.verse.join('<br>')}</p><img class="stamp" alt="${EPILOGUE.seal}" src="${this.bigSeal}"><figure class="poster"></figure><p class="next"><span>${EPILOGUE.next}</span><span>${EPILOGUE.again}</span><span class="cd"></span></p></section>
    <div id="wave"><canvas width="960" height="150"></canvas><b class="cal"></b></div>
    <div id="toast"><b class="cal"></b><span></span></div><div id="note"></div><div id="idle"><b></b><span>${UI.idle}</span></div><div id="edge"></div><div id="flash"></div>
    <div id="pip"><div class="vid"></div><canvas width="320" height="180"></canvas><p></p></div>
    <div id="staff"><i data-k="cam"></i><i data-k="mic"></i><i data-k="hand"></i></div>
    <div id="dbg"><canvas width="520" height="44"></canvas><pre></pre><label>${UI.st.cam}<select data-k="cam"></select></label><label>${UI.st.mic}<select data-k="mic"></select></label></div>
    <div id="boot"><div class="in"><p class="kick">${META.subtitle}</p><h1 class="cal">${META.series}</h1><button class="go cal">${UI.launch}</button><p class="tip">${UI.launchSub}</p><ul>${Object.entries(UI.st).map(([k, v]) => `<li data-k="${k}"><i></i><span>${v}</span><b>${UI.wait}</b></li>`).join('')}</ul><button class="skip">${UI.skipBoot}</button></div></div>`;
    this.el = {}; ['top', 'acts', 'title', 'start', 'shout', 'dialog', 'inspect', 'goal', 'slots', 'side', 'flip', 'bell', 'pick', 'mode', 'banner', 'verdict', 'claim', 'chips', 'bigshout', 'strike', 'slash', 'epi', 'wave', 'toast', 'note', 'idle', 'edge', 'flash', 'pip', 'staff', 'dbg', 'boot'].forEach((k) => (this.el[k] = $('#' + k)));
    const on = (el, fn) => el.addEventListener('click', (e) => { e.stopPropagation(); el.blur(); fn(e); }), call = (n, ...a) => this.h[n] && this.h[n](...a);
    on(this.el.start, () => call('start')); on(this.el.flip, () => call('flip')); on(this.el.bell, () => call('hint')); $('.strip', this.el.dialog).addEventListener('click', () => call('advance'));
    this._dragChips(call); this.el.strike.addEventListener('pointerdown', (e) => { e.preventDefault(); call('strike', 'mouse'); });
    $('.go', this.el.boot).addEventListener('click', () => call('launch')); $('.skip', this.el.boot).addEventListener('click', () => call('skipBoot')); this.el.dbg.querySelectorAll('select').forEach((s) => s.addEventListener('change', () => { call('device', s.dataset.k, s.value); s.blur(); }));
    this.flipLabel(false);
  }
  // 手悬停触发时派发的点击：detail=-1 以区别鼠标
  press(el) { el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: -1 })); }
  show(k, v = true) { this.el[k].classList.toggle('on', !!v); }
  state(name, act) { document.body.dataset.state = name; this.el.acts.querySelectorAll('li').forEach((l, i) => { l.classList.toggle('on', i === act); l.classList.toggle('done', i < act); }); }
  hideAll() { ['title', 'shout', 'dialog', 'inspect', 'banner', 'goal', 'pick', 'verdict', 'claim', 'chips', 'bigshout', 'strike', 'slash', 'epi', 'wave', 'toast', 'edge'].forEach((k) => this.show(k, false)); this.el.epi.className = ''; clearTimeout(this._tt); clearTimeout(this._wt); clearTimeout(this._bt); }

  /* ---------- 悬停 ---------- */
  dwellAt(x, y, pad = 16) {
    const sel = { title: '#start', inspect: '#side .dw', verdict: '#chips.on button:not(:disabled)' }[document.body.dataset.state]; if (!sel) return null;
    for (const el of document.querySelectorAll(sel)) { const r = el.getBoundingClientRect(); if (x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad) return el; } return null;
  }
  hover(set) { document.querySelectorAll('.hov').forEach((e) => { if (!set.has(e)) { e.classList.remove('hov'); e.style.removeProperty('--p'); } }); for (const [e, p] of set) { e.classList.add('hov'); e.style.setProperty('--p', p.toFixed(3)); } }

  /* ---------- 标题 / 升堂 / 口供 ---------- */
  startText(small, big) { const a = $('small', this.el.start), b = $('b', this.el.start); if (a.textContent !== small) a.textContent = small; if (b.textContent !== big) b.textContent = big; }
  shoutSub(t) { $('.sub', this.el.shout).textContent = t; }
  shoutBig(t) { $('h2', this.el.shout).textContent = t; }
  dialog(line) { const d = this.el.dialog; d.dataset.who = line.who; $('.who', d).textContent = CAST[line.who]; const p = $('.line', d); p.innerHTML = rich(line.text); reflow(p, 'in'); this.show('dialog', true); }
  // 拍手提示：念的时候淡着，念完就亮起来
  clapTip(text, ready, speaking) { const d = this.el.dialog, c = $('.clap span', d); if (c.textContent !== text) c.textContent = text; d.classList.toggle('ready', ready); d.classList.toggle('spk', speaking); }

  /* ---------- 鉴器 ---------- */
  goal(ev, sub, mouse) { const g = this.el.goal, ic = mouse ? { flip: 'flip', take: ev.prop, use: ev.prop, drop: 'open' }[sub] : { flip: 'pinch', take: 'fist', use: ev.prop, drop: 'open' }[sub]; $('.gi', g).innerHTML = icon(ic); $('p', g).innerHTML = rich((mouse ? ev.stepsM : ev.steps)[sub]); reflow(g, 'on'); }
  mode(m, text) { const b = $('b', this.el.mode); if (b.textContent !== text) { b.textContent = text; $('.mi', this.el.mode).innerHTML = icon({ candle: 'candle', cloth: 'cloth', mallet: 'mallet', grab: 'pinch', aim: 'fist' }[m]); } this.el.mode.dataset.m = m; }
  // 器具旁的名牌
  pick(p, name, near) { const e = this.el.pick; if (!p) return this.show('pick', false); const b = $('b', e); if (b.textContent !== name) b.textContent = name; e.style.transform = `translate(${p.x.toFixed(0)}px,${p.y.toFixed(0)}px)`; e.classList.toggle('near', near); this.show('pick', true); }
  flipLabel(f) { $('span', this.el.flip).textContent = f ? INSPECT.unflip : INSPECT.flip; this.el.flip.classList.toggle('sel', f); }
  slots(found) { this.el.slots.querySelectorAll('li').forEach((l) => l.classList.toggle('got', found.has(l.dataset.id))); }
  banner(ev, ms = 3400) { const b = this.el.banner; $('img', b).src = this.seal[ev.id]; $('p', b).innerHTML = rich(ev.proof); this.show('goal', false); this.show('banner', true); clearTimeout(this._bt); this._bt = setTimeout(() => this.show('banner', false), ms); this._fly(ev); }
  _fly(ev) { const a = $('img', this.el.banner).getBoundingClientRect(), slot = this.el.slots.querySelector(`[data-id="${ev.id}"] .slot`).getBoundingClientRect(); const f = document.createElement('img'); f.src = this.seal[ev.id]; f.className = 'fly'; const W = window.innerWidth, H = window.innerHeight, s = H * 0.3; f.style.cssText = `left:${W / 2 - s / 2}px;top:${H * 0.4 - s / 2}px;width:${s}px;height:${s}px`; document.body.append(f);
    f.animate([{ transform: 'scale(2.2) rotate(-12deg)', opacity: 0 }, { transform: 'scale(.94) rotate(-4deg)', opacity: 1, offset: 0.16 }, { transform: 'scale(1) rotate(-4deg)', opacity: 1, offset: 0.55 }, { transform: `translate(${slot.left + slot.width / 2 - W / 2}px,${slot.top + slot.height / 2 - H * 0.4}px) scale(${slot.width / s})`, opacity: 1 }], { duration: 1500, easing: 'cubic-bezier(.4,.1,.3,1)' }).onfinish = () => { f.remove(); this.h.collected && this.h.collected(ev); }; void a; }
  wave(dull) {
    const w = this.el.wave, c = $('canvas', w), x = c.getContext('2d'); $('b', w).textContent = dull ? INSPECT.dull : INSPECT.clear; w.classList.toggle('dull', dull); reflow(w, 'on'); clearTimeout(this._wt); this._wt = setTimeout(() => this.show('wave', false), dull ? 2600 : 1700); const t0 = performance.now(); cancelAnimationFrame(this._wr); const N = 170, rnd = Array.from({ length: N + 1 }, () => Math.random() * 2 - 1);
    const draw = () => { const t = (performance.now() - t0) / 1000; x.clearRect(0, 0, 960, 150); x.lineWidth = dull ? 7 : 5; x.lineJoin = dull ? 'miter' : 'round'; x.strokeStyle = dull ? '#ff5a45' : '#a6f4f6'; x.shadowColor = x.strokeStyle; x.shadowBlur = 14; x.beginPath(); for (let i = 0; i <= N; i++) { const u = i / N, px = 12 + u * 936, env = Math.sin(u * Math.PI); let y; if (dull) { const k = Math.max(0, 1 - t / 2.2); y = (i % 2 ? 1 : -1) * 64 * env * k * (0.35 + 0.65 * Math.abs(rnd[(i + Math.floor(t * 30)) % N])); } else y = Math.sin(u * 34 - t * 9) * 44 * env * Math.exp(-t * 1.5); i ? x.lineTo(px, 75 + y) : x.moveTo(px, 75 + y); } x.stroke(); if (t < 2.6) this._wr = requestAnimationFrame(draw); }; draw();
    if (dull) { reflow(this.el.edge, 'on'); }
  }

  /* ---------- 定谳 ---------- */
  claim(text) { const p = $('.line', this.el.claim); p.innerHTML = rich(text); reflow(p, 'in'); this.show('claim', true); }
  chips(used, on = true) { this.el.chips.querySelectorAll('button').forEach((b) => { const u = used.has(b.dataset.id); b.classList.toggle('used', u); b.disabled = u; b.style.transform = ''; }); this.show('chips', on); }
  chip(id) { return this.el.chips.querySelector(`[data-id="${id}"]`); }
  chipWrong(id) { reflow(this.chip(id), 'wrong'); }
  _dragChips(call) {
    this.el.chips.querySelectorAll('button').forEach((b) => {
      let st = null; b.addEventListener('pointerdown', (e) => { if (b.disabled) return; st = { x: e.clientX, y: e.clientY, id: e.pointerId, g: false }; b.setPointerCapture(e.pointerId); });
      b.addEventListener('pointermove', (e) => { if (!st || e.pointerId !== st.id) return; const dx = e.clientX - st.x, dy = e.clientY - st.y; if (!st.g && Math.hypot(dx, dy) > 14) { st.g = true; b.classList.add('drag'); } if (st.g) b.style.transform = `translate(${dx}px,${dy}px)`; });
      const end = (e, ok) => { if (!st || e.pointerId !== st.id) return; const s = st; st = null; b.classList.remove('drag'); b.style.transform = ''; if (ok && (!s.g || s.y - e.clientY > window.innerHeight * 0.1)) call('present', b.dataset.id); }; b.addEventListener('pointerup', (e) => end(e, true)); b.addEventListener('pointercancel', (e) => end(e, false));
      b.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail <= 0) call('present', b.dataset.id); b.blur(); });
    });
  }
  bigshout(t) { if (!t) return this.show('bigshout', false); $('.big', this.el.bigshout).textContent = t; this.el.bigshout.classList.toggle('long', t.length > 13); reflow(this.el.bigshout, 'on'); }
  strike(a, b) { $('.a', this.el.strike).textContent = a; $('.b', this.el.strike).textContent = b || ''; this.show('strike', true); }
  flash() { reflow(this.el.flash, 'go'); }
  quake(big) { const r = document.body, k = big ? 'quake2' : 'quake'; reflow(r, k); setTimeout(() => r.classList.remove(k), big ? 900 : 520); }

  /* ---------- 余音 ---------- */
  epi(step) { this.el.epi.className = 'on ' + ['s0', 's0 s1', 's1 s2', 's1 s2 s3'][step]; }
  poster(canvas) { const p = $('.poster', this.el.epi); p.replaceChildren(); if (canvas) p.append(canvas); }
  countdown(n) { const c = $('.cd', this.el.epi), t = n === null ? '' : `${n} ${EPILOGUE.auto}`; if (c.textContent !== t) c.textContent = t; }

  /* ---------- 通用 ---------- */
  toast(text, who = CAST.gongsun, ms = 3800) { const t = this.el.toast; $('b', t).textContent = who; $('span', t).textContent = text; reflow(t, 'on'); clearTimeout(this._tt); this._tt = setTimeout(() => this.show('toast', false), ms); }
  note(text, ms = 1800) { const n = this.el.note; n.textContent = text; reflow(n, 'on'); clearTimeout(this._nt); this._nt = setTimeout(() => this.show('note', false), ms); }
  pulse(el, ms = 3000) { if (!el) return; reflow(el, 'pulse'); setTimeout(() => el.classList.remove('pulse'), ms); }
  idle(n) { if (n === null) return this.show('idle', false); $('b', this.el.idle).textContent = n; this.show('idle', true); }
  bootRow(k, st, text) { const li = $(`#boot li[data-k="${k}"]`); li.className = st; $('b', li).textContent = text; }
  bootBusy() { const b = $('#boot .go'); b.textContent = UI.launching; b.disabled = true; this.el.boot.classList.add('busy'); }

  /* ---------- 站位预览与调试 ---------- */
  mountVideo(v) { const d = $('.vid', this.el.pip); if (v.parentNode !== d) d.replaceChildren(v); }
  pipMode(m) { this.el.pip.classList.toggle('on', m > 0); this.el.dbg.classList.toggle('on', m > 1); }
  pip(vision, txt) { // 预览窗内的手点与裁切框
    this.el.pip.classList.toggle('live', vision.camera === 'on' && vision.enabled);
    const c = $('canvas', this.el.pip), x = c.getContext('2d'), W = 320, H = 180; x.clearRect(0, 0, W, H); const r = vision.roi; x.strokeStyle = 'rgba(255,217,138,.75)'; x.lineWidth = 2; if (r.w < 0.99) x.strokeRect((1 - r.x - r.w) * W, r.y * H, r.w * W, r.h * H); x.fillStyle = '#ffd98a'; for (const h of vision.hands) if (h.raw) { x.beginPath(); x.arc((h.raw[0] / (vision.A || 1.78)) * W, h.raw[1] * H, 8, 0, 7); x.fill(); } const p = $('p', this.el.pip); if (p.textContent !== txt) p.textContent = txt;
  }
  debug(mic, vision, lines) { const c = $('canvas', this.el.dbg), x = c.getContext('2d'), W = 520, H = 44, f = (v) => Math.min(1, Math.sqrt(v / 0.6)) * W; x.clearRect(0, 0, W, H); x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(0, 0, W, H); x.fillStyle = mic.rms > mic.shoutThr ? '#ff6a48' : '#7fd7d0'; x.fillRect(0, 0, f(mic.rms), 26); x.fillStyle = '#ffd98a'; x.fillRect(0, 30, f(mic.jump), 14); for (const [v, col] of [[mic.base, '#9fb4d8'], [mic.shoutThr, '#ff5a45'], [mic.slapThr, '#ffd98a']]) { x.fillStyle = col; x.fillRect(f(v) - 1, 0, 3, H); } $('pre', this.el.dbg).textContent = lines; }
  devices(cams, mics, cur) { const fill = (k, list) => { const s = $(`#dbg select[data-k="${k}"]`); s.replaceChildren(...list.map((d, i) => { const o = document.createElement('option'); o.value = d.deviceId; o.textContent = d.label || `${k} ${i + 1}`; o.selected = d.deviceId === cur[k]; return o; })); }; fill('cam', cams); fill('mic', mics); }
  staff(o) { for (const i of this.el.staff.children) i.dataset.s = o[i.dataset.k]; }
}
