import { UI, VOICES } from './script.js';
import { AudioEngine } from './AudioEngine.js';
import { TextureFactory } from './TextureFactory.js';
import { Scene3D } from './Scene3D.js';
import { FX } from './FX.js';
import { SoundHUD } from './SoundHUD.js';
import { HandOverlay2D } from './HandOverlay2D.js';
import { UIController } from './UIController.js';
import { VisionController } from './VisionController.js';
import { MicController } from './MicController.js';
import { SnapshotMaker } from './SnapshotMaker.js';
import { GameFSM, S } from './GameFSM.js';
import { openMedia, listDevices, remember } from './media.js';

const $ = (id) => document.getElementById(id);
const race = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

async function boot() {
  const load = $('load');
  if (document.fonts && document.fonts.load) await race(Promise.all([document.fonts.load('40px "QY Title"', '明镜高悬开封府威'), document.fonts.load('700 40px "QY Kai"', '柳'), document.fonts.load('700 20px "QY Song"', '大人')]).catch(() => {}), 3000);
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
  const tf = new TextureFactory(), gl = $('gl'); let scene; try { scene = new Scene3D(gl, tf); } catch (e) { console.error(e); load.querySelector('p').textContent = UI.noGL; return; }
  const ui = new UIController(tf), audio = new AudioEngine(), fx = new FX($('fx')), hud = new SoundHUD($('drum')), hand = new HandOverlay2D($('hand')), vision = new VisionController(), mic = new MicController(audio), snap = new SnapshotMaker(tf);
  const game = new GameFSM({ scene, ui, audio, fx, hud, hand, vision, mic, snap }); ui.mountVideo(vision.video); audio.loadVoices(VOICES().map((v) => v.id), new URL('../voice/', import.meta.url).href);

  /* ---------- 启动面板：点一下 → 申请权限 → 校准底噪 → 标题屏 ---------- */
  let entered = false, launching = false; const enter = () => { if (entered) return; entered = true; ui.show('boot', false); game.enter(S.TITLE); };
  const row = (k, ok, t) => ui.bootRow(k, ok === null ? 'wait' : ok ? 'on' : 'off', t || (ok === null ? UI.wait : ok ? UI.ok : UI.no));
  const attach = async (m, want) => { if (want.video) { const ok = await vision.attach(m.video); row('cam', ok); } if (want.audio) { const ok = mic.attach(m.audio); row('mic', ok); } const { cams, mics } = await listDevices(); ui.devices(cams, mics, { cam: vision.track?.getSettings().deviceId, mic: mic.track?.getSettings().deviceId }); };
  const launch = async () => {
    if (launching) return; launching = true; ui.bootBusy(); audio.unlock(); try { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); } catch (e) { /* 不支持全屏 */ }
    row('cam', null); row('mic', null); row('model', null); const model = vision.loadModel().then(() => row('model', vision.model === 'on'));
    const m = await openMedia(); await attach(m, { video: true, audio: true });
    if (mic.live) { row('noise', null, UI.quiet); audio.duck(1.7); const ok = await race(mic.calibrate(), 4000); row('noise', !!ok, ok ? mic.base.toFixed(3) : UI.no); } else row('noise', false);
    await race(model, 9000); await new Promise((r) => setTimeout(r, 350)); enter();
  };
  ui.h.launch = launch; ui.h.skipBoot = () => { audio.unlock(); enter(); }; window.addEventListener('keydown', (e) => { if (!entered && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); launching ? enter() : launch(); } });
  // 换设备、掉线重连
  const stop = (st, kind) => st && st.getTracks().filter((t) => t.kind === kind).forEach((t) => t.stop());
  const reopen = async (k) => { const want = k === 'cam' ? { video: true, audio: false } : { video: false, audio: true }; if (k === 'cam') stop(vision.stream, 'video'); else if (mic.track) mic.track.stop(); const m = await openMedia(want); await attach(m, want); if (k === 'mic') mic.calibrate(); };
  ui.h.device = (k, id) => { remember({ [k]: id }); reopen(k); };
  setInterval(() => { if (!entered || !launching) return; if (vision.camera === 'lost') reopen('cam').catch(() => {}); if (mic.state === 'lost') reopen('mic').catch(() => {}); }, 4000);

  /* ---------- 预编译与主循环 ---------- */
  for (const n of ['inspect', 'court', 'title']) { scene.camName = n; Object.assign(scene.lightNow, { candle: 1, fig: 1, glow: 1 }); scene.gateOpen = n === 'title' ? 0 : 1; scene.camNow.p.z = n === 'title' ? 9.6 : 8.7; scene.sparks.visible = true; scene.update(0.001); } scene.sparks.visible = false; scene.camName = 'title'; scene.snap(); ui.state('boot', -1); ui.show('boot');
  let last = performance.now(), acc = 0, n = 0, slow = 0, low = 0, lost = false; const resize = () => { scene.resize(); fx.resize(); hud.resize(); hand.resize(); }; window.addEventListener('resize', resize); gl.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; }); gl.addEventListener('webglcontextrestored', () => location.reload());
  const frame = (now) => {
    requestAnimationFrame(frame); if (lost || document.hidden) { last = now; return; } const raw = (now - last) / 1000, dt = Math.max(0, Math.min(0.05, raw)); last = now; if (game.state) game.update(dt); scene.update(dt); fx.update(dt);
    acc += raw; n++; if (acc > 1.5) { const f = n / acc; acc = n = 0; slow = f < 45 && raw < 0.5 ? slow + 1 : 0; if (slow >= 2 && low < 4) { slow = 0; low++; scene.setPR(Math.max(0.6, scene.pr * 0.8)); } game.fps = f; }
  };
  requestAnimationFrame(frame); load.classList.add('off'); setTimeout(() => load.remove(), 900); window.__game = game;
}
boot();
