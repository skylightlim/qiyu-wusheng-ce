// SnapshotMaker：拍案瞬间抓拍 → 宋风判词留念图。照片只存在内存里，复位即丢，不落盘、不上传。
import { SNAP } from './script.js';

export class SnapshotMaker {
  constructor(tf) { this.tf = tf; this.enabled = true; this.frame = null; this.paper = tf.paperCanvas(); this.seal = tf.sealCanvas(SNAP.seal, { size: 360, seed: 21 }); }
  reset() { this.frame = null; }
  // 取摄像头当前帧（镜像，3:2 居中裁切）。center：玩家在画面中的大致位置 0..1（未镜像）
  grab(video, center = 0.5) {
    if (!this.enabled || !video || !video.videoWidth) return false; const W = video.videoWidth, H = video.videoHeight, h = Math.round(H * 0.94), w = Math.round(Math.min(W, h * 1.36)), x = Math.round(Math.max(0, Math.min(W - w, center * W - w / 2))), y = Math.round((H - h) * 0.35);
    const c = document.createElement('canvas'); c.width = 1020; c.height = 750; const g = c.getContext('2d'); g.translate(c.width, 0); g.scale(-1, 1); g.imageSmoothingQuality = 'high'; g.drawImage(video, x, y, w, h, 0, 0, c.width, c.height); this.frame = c; return true;
  }
  // 竖幅留念图；没有照片时以建盏剪影代替
  compose(bowlCanvas) {
    const W = 1200, H = 1500, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), cal = '"QY Title","STKaiti","Kaiti SC",serif', song = '"QY Song","Songti SC","STSong",serif';
    g.fillStyle = '#ead9bf'; g.fillRect(0, 0, W, H); g.globalAlpha = 0.9; g.drawImage(this.paper, 0, 0, W, H); g.globalAlpha = 1;
    const vg = g.createRadialGradient(W / 2, H / 2, W * 0.35, W / 2, H / 2, W * 0.95); vg.addColorStop(0, 'rgba(120,90,50,0)'); vg.addColorStop(1, 'rgba(120,84,44,.34)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#8b271e'; g.lineWidth = 10; g.strokeRect(34, 34, W - 68, H - 68); g.lineWidth = 2.5; g.strokeRect(52, 52, W - 104, H - 104);
    g.fillStyle = '#25385a'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = `112px ${cal}`; g.fillText(SNAP.title, W / 2, 182);
    // 相框
    const px = 90, py = 228, pw = W - 180, ph = 750; g.fillStyle = '#2a1712'; g.fillRect(px - 14, py - 14, pw + 28, ph + 28); g.strokeStyle = '#c79a4e'; g.lineWidth = 4; g.strokeRect(px - 7, py - 7, pw + 14, ph + 14);
    if (this.frame && this.enabled) { g.drawImage(this.frame, px, py, pw, ph); g.globalCompositeOperation = 'soft-light'; g.fillStyle = 'rgba(255,190,110,.3)'; g.fillRect(px, py, pw, ph); g.globalCompositeOperation = 'source-over'; const v = g.createRadialGradient(W / 2, py + ph / 2, ph * 0.45, W / 2, py + ph / 2, ph * 0.95); v.addColorStop(0, 'rgba(20,12,6,0)'); v.addColorStop(1, 'rgba(20,12,6,.55)'); g.fillStyle = v; g.fillRect(px, py, pw, ph); }
    else { const bg = g.createRadialGradient(W / 2, py + ph * 0.5, 60, W / 2, py + ph * 0.5, 620); bg.addColorStop(0, '#3c5a8c'); bg.addColorStop(1, '#16223a'); g.fillStyle = bg; g.fillRect(px, py, pw, ph); if (bowlCanvas) { const k = Math.min(pw / bowlCanvas.width, ph / bowlCanvas.height); g.drawImage(bowlCanvas, W / 2 - (bowlCanvas.width * k) / 2, py + ph / 2 - (bowlCanvas.height * k) / 2, bowlCanvas.width * k, bowlCanvas.height * k); } }
    // 题字
    g.fillStyle = '#b8321f'; g.font = `96px ${cal}`; g.fillText(SNAP.rank, W / 2, 1120); g.fillStyle = '#2a2019'; g.font = `56px ${song}`; g.fillText(SNAP.deed, W / 2, 1212);
    g.fillStyle = '#5b4631'; g.font = `46px ${cal}`; SNAP.verse.forEach((v, i) => g.fillText(v, W / 2, 1312 + i * 68));
    g.save(); g.globalCompositeOperation = 'multiply'; g.translate(W - 190, 1092); g.rotate(-0.12); g.drawImage(this.seal, -115, -115, 230, 230); g.restore();
    return c;
  }
}
