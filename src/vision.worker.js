// 手势识别线程：MediaPipe HandLandmarker 跑在独立线程，主线程只管画面，投影保持 60fps。
// 锁定 tasks-vision 0.10.21：更新的版本会向 Google 上报使用日志，展位画面里有路人，不应联网。
let lm = null;
self.fetch = ((f) => (u, o) => new URL(u, location.href).origin === location.origin ? f(u, o) : Promise.reject(new Error('offline')))(self.fetch);

async function init({ base, delegate, numHands }) {
  const { HandLandmarker } = await import(base + 'vision_bundle.mjs');
  const files = { wasmLoaderPath: base + 'wasm/vision_wasm_internal.js', wasmBinaryPath: base + 'wasm/vision_wasm_internal.wasm' };
  lm = await HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: base + 'hand_landmarker.task', delegate },
    runningMode: 'VIDEO', numHands,
    minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') { await init(data); self.postMessage({ type: 'ready' }); return; }
    if (data.type === 'frame') {
      const t0 = performance.now(), r = lm.detectForVideo(data.bitmap, data.ts); data.bitmap.close();
      self.postMessage({ type: 'hands', id: data.id, roi: data.roi, ts: data.ts, ms: performance.now() - t0, hands: r.landmarks.map((p, i) => ({ side: r.handedness[i]?.[0]?.categoryName || '', score: r.handedness[i]?.[0]?.score || 0, pts: p.map((q) => [q.x, q.y, q.z]) })) });
    }
  } catch (e) { if (data.bitmap) data.bitmap.close(); self.postMessage({ type: data.type === 'init' ? 'fail' : 'skip', error: String(e && e.message || e) }); }
};
