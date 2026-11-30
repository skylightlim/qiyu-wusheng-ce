// 摄像头 / 麦克风申请：先一次性申请两样；被拒或缺设备时各自再试，互不拖累。
const KEY = 'qiyu-ce-devices';
export const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
export const remember = (o) => { try { localStorage.setItem(KEY, JSON.stringify({ ...saved(), ...o })); } catch (e) { /* 隐私模式 */ } };
const V = (id) => ({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, ...(id ? { deviceId: { ideal: id } } : { facingMode: 'user' }) });
const A = (id) => ({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, ...(id ? { deviceId: { ideal: id } } : {}) });
const get = (c) => navigator.mediaDevices.getUserMedia(c);

export async function openMedia(want = { video: true, audio: true }) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { video: null, audio: null, error: 'insecure' };
  const s = saved(), out = { video: null, audio: null, error: '' };
  if (want.video && want.audio) { try { const st = await get({ video: V(s.cam), audio: A(s.mic) }); return { video: st, audio: st, error: '' }; } catch (e) { out.error = e.name; } }
  if (want.video) { try { out.video = await get({ video: V(s.cam) }); } catch (e) { try { out.video = await get({ video: true }); } catch (e2) { out.error = e2.name; } } }
  if (want.audio) { try { out.audio = await get({ audio: A(s.mic) }); } catch (e) { try { out.audio = await get({ audio: true }); } catch (e2) { out.error = e2.name; } } }
  return out;
}
export async function listDevices() { try { const d = await navigator.mediaDevices.enumerateDevices(); return { cams: d.filter((x) => x.kind === 'videoinput'), mics: d.filter((x) => x.kind === 'audioinput' && x.deviceId !== 'communications') }; } catch (e) { return { cams: [], mics: [] }; } }
