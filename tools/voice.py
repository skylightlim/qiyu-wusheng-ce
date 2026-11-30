#!/usr/bin/env python3
"""给口供配音：读 src/script.js 的 VOICES()，用本机的 Qwen3-TTS（Apache 2.0）生成 voice/*.mp3。全程离线，台词不外传。

  准备（一次）：  uv venv --python 3.12 ~/.cache/qiyu-voice/venv
                  uv pip install --python ~/.cache/qiyu-voice/venv/bin/python torch torchaudio --index-url https://download.pytorch.org/whl/cpu
                  uv pip install --python ~/.cache/qiyu-voice/venv/bin/python qwen-tts
                  ~/.cache/qiyu-voice/venv/bin/hf download Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice --local-dir ~/.cache/qiyu-voice/model
  生成全部：      npm run voice
  只重配几句：    npm run voice -- t2 c1
"""
import gc, json, os, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'voice'
TAKES = Path(os.environ.get('TAKES', Path.home() / '.cache/qiyu-voice/takes'))
MODEL = os.environ.get('QWEN_TTS', str(Path.home() / '.cache/qiyu-voice/model'))

# 角色 → 音色、语气底子
WHO = {
    'bao': ('Uncle_Fu', '中年男子，公堂主审官，用低沉浑厚的胸腔音说话，音调低，威严有力，字字铿锵，不要尖声喊叫。'),
    'gongsun': ('Dylan', '儒雅的师爷，标准普通话，声音沉稳清晰，语速平缓，郑重陈述案情。'),
    'liu': ('Vivian', '古代富家姨娘，成熟女子，声音尖利傲慢，'),
    'chuntao': ('Serena', '十几岁的小丫鬟，声音细弱，害怕得快要哭出来，急急辩解。'),
}
# 单句的情绪
MOOD = {
    't2': '理直气壮，故作镇定。', 't4': '厉声指责别人，咄咄逼人。', 'c1': '强作镇定，一口咬定。', 'c2': '有些急了，提高声调狡辩。', 'c3': '慌乱心虚，声音发颤，却还在大声嫁祸。',
    'e1': '此刻已经认罪，低声叹息，疲惫凄凉，语速很慢。', 't5': '庄严宣告，一锤定音。', 's1': '沉声喝破，斩钉截铁。', 's2': '沉声质问，步步紧逼。', 's3': '放慢语速，字正腔圆，每个字都念清楚，沉声怒斥，不怒自威。',
}


def lines():
    js = "import('%s').then(m=>console.log(JSON.stringify(m.VOICES())))" % (ROOT / 'src/script.js').as_uri()
    return json.loads(subprocess.check_output(['node', '-e', js], text=True))


def load():
    import torch
    from torch import nn
    from qwen_tts import Qwen3TTSModel
    torch.set_num_threads(int(os.environ.get('THREADS', '6')))
    m = Qwen3TTSModel.from_pretrained(MODEL, device_map='cpu', dtype=torch.bfloat16)
    # 线性层权重存 fp16、按 fp32 计算：内存约 6GB，普通笔记本 CPU 也跑得动。别换成 int8，念出来会含混不清
    import warnings; warnings.filterwarnings('ignore')
    from torch.ao.quantization import quantize_dynamic
    n = 0
    for mod in list(m.model.talker.modules()):
        if isinstance(mod, nn.ModuleList):
            for i, layer in enumerate(mod):
                if any(isinstance(x, nn.Linear) for x in layer.modules()) and not isinstance(layer, nn.Linear):
                    mod[i] = quantize_dynamic(layer.float(), {nn.Linear}, dtype=torch.float16); n += 1; gc.collect()
    m.model.float(); gc.collect()
    print('quantized layers', n, flush=True)
    return m


PITCH = {'bao': 0.86}  # 包公压低嗓音（连音色一起变厚）
TEMPO = {'e1': 1.12}  # 太慢的句子稍微提速


def encode(wav, mp3, who=''):
    # 去首尾静音、句中停顿最多 0.45 秒、统一响度
    trim = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03'
    k, v = PITCH.get(who), TEMPO.get(Path(mp3).stem, 1)
    low = f'asetrate=24000*{k},aresample=44100,atempo={v / k:.3f},' if k else f'atempo={v},' if v != 1 else ''
    af = f'{low}{trim},areverse,{trim},areverse,silenceremove=stop_periods=-1:stop_duration=0.45:stop_threshold=-42dB,loudnorm=I=-15:TP=-1.5:LRA=7,apad=pad_dur=0.12'
    subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), '-af', af, '-ar', '44100', '-ac', '1', '-b:a', '96k', str(mp3)])


def main():
    import soundfile as sf, torch
    want = set(a for a in sys.argv[1:] if not a.startswith('-'))
    takes = int(os.environ.get('N', '1'))
    OUT.mkdir(exist_ok=True); TAKES.mkdir(parents=True, exist_ok=True)
    todo = [l for l in lines() if not want or l['id'] in want]
    if '--encode' in sys.argv:  # 只用已有的录音重新压制
        for l in todo: encode(TAKES / f"{l['id']}-{os.environ.get('TAKE', '0')}.wav", OUT / f"{l['id']}.mp3", l['who'])
        return
    m = load()
    for l in todo:
        sp, base = WHO[l['who']]
        for k in range(takes):
            t0 = time.time(); torch.manual_seed(int(os.environ.get('SEED', '7')) + k * 13)
            w, sr = m.generate_custom_voice(text=l['text'], language='Chinese', speaker=sp, instruct=base + MOOD.get(l['id'], ''))
            p = TAKES / f"{l['id']}-{k}.wav"; sf.write(p, w[0], sr)
            print(f"{l['id']}-{k} {sp} {len(w[0]) / sr:.2f}s 用时 {time.time() - t0:.0f}s {l['text']}", flush=True)
            if k == 0: encode(p, OUT / f"{l['id']}.mp3", l['who'])


if __name__ == '__main__':
    main()
