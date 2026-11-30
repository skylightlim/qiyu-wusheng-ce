// 拍手检测的前端：每 256 点（约 5ms）输出三个能量——麦克风高频、自家声音高频、麦克风全频（200Hz 以上）。
// 输入 0=麦克风，输入 1=游戏自己正在放的声音。高频取 1.8kHz 以上：人声多在下面，掌声铺满上面。
class ClapTap extends AudioWorkletProcessor {
  constructor() {
    super(); const w = (2 * Math.PI * 1800) / sampleRate, c = Math.cos(w), a = Math.sin(w) / (2 * 0.707), n = 1 + a; // 二阶高通
    this.k = [(1 + c) / 2 / n, -(1 + c) / n, (1 + c) / 2 / n, (-2 * c) / n, (1 - a) / n]; this.s = [[0, 0, 0, 0], [0, 0, 0, 0]]; this.e = [0, 0, 0]; this.n = 0; this.out = [[], [], []]; this.a = Math.exp((-2 * Math.PI * 200) / sampleRate); this.x = this.y = 0;
  }
  process(inputs) {
    const [b0, b1, b2, a1, a2] = this.k;
    for (let q = 0; q < 2; q++) { const x = inputs[q] && inputs[q][0], s = this.s[q]; if (!x) continue; let e = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * s[0] + b2 * s[1] - a1 * s[2] - a2 * s[3]; s[1] = s[0]; s[0] = v; s[3] = s[2]; s[2] = y; e += y * y; } this.e[q] += e; }
    const m = inputs[0] && inputs[0][0]; if (m) for (let i = 0; i < m.length; i++) { this.y = this.a * (this.y + m[i] - this.x); this.x = m[i]; this.e[2] += this.y * this.y; }
    this.n += 128; if (this.n >= 256) { for (let q = 0; q < 3; q++) { this.out[q].push(Math.sqrt(this.e[q] / this.n)); this.e[q] = 0; } this.n = 0; if (this.out[0].length >= 4) { this.port.postMessage(this.out); this.out = [[], [], []]; } }
    return true;
  }
}
registerProcessor('clap-tap', ClapTap);
