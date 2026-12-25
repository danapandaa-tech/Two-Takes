"""Voice the example debate with Kokoro (Apache 2.0) and write clip timings.

usage: speak.py MODEL_DIR LINES_JSON OUT_DIR
needs: pip install sherpa-onnx==1.12.40 soundfile numpy
"""
import json, re, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, sherpa_onnx, soundfile as sf

model, lines_path, out = sys.argv[1:4]
VOICES = {"you": 7, "contrarian": 9}  # bf_emma, bm_george
FPS = 30

def engine():
    return sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(
        kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(model=f"{model}/model.onnx", voices=f"{model}/voices.bin",
            tokens=f"{model}/tokens.txt", data_dir=f"{model}/espeak-ng-data"), num_threads=2)))

def trim(a, rate):
    loud = np.flatnonzero(np.abs(a) > 0.012)
    pad = int(rate * 0.04)
    return a[max(0, loud[0] - pad): loud[-1] + pad]

def turn(job):
    i, line = job
    tts = engine(); parts = []; spans = []; t = 0.12; rate = None
    for s in re.findall(r"[^.!?]+[.!?]+[\"”]?", line["text"]):
        spoken = s.strip().replace("METR", "Meter")
        r = tts.generate(spoken, sid=VOICES[line["speaker"]], speed=1.06)
        rate = r.sample_rate
        a = trim(np.array(r.samples, dtype=np.float32), rate)
        d = len(a) / rate
        spans.append({"text": s.strip(), "start": round(t * 1000), "end": round((t + d) * 1000)})
        parts += [a, np.zeros(int(rate * 0.24), np.float32)]
        t += d + 0.24
    audio = np.concatenate([np.zeros(int(rate * 0.12), np.float32), *parts])
    audio *= 0.89 / np.max(np.abs(audio))
    sf.write(f"{out}/turn-{i+1}.wav", audio, rate)
    hop = rate / FPS; n = int(np.ceil(len(audio) / hop)); level = []; bright = []
    for k in range(n):
        w = audio[int(k * hop): int(k * hop + hop * 1.4)]
        level.append(float(np.sqrt(np.mean(w ** 2))) if len(w) else 0.0)
        sp = np.abs(np.fft.rfft(w * np.hanning(len(w)))) if len(w) > 64 else np.zeros(2)
        f = np.linspace(0, rate / 2, len(sp))
        bright.append(float((sp * f).sum() / (sp.sum() + 1e-6)))
    peak = np.percentile(level, 95)
    return {"ms": round(len(audio) / rate * 1000), "spans": spans,
            "open": [round(min(1, (l / peak) ** 0.75), 3) if l > peak * 0.07 else 0 for l in level],
            "wide": [round(float(np.clip((b - 1500) / 1500, -1, 1)), 3) for b in bright]}

lines = json.load(open(lines_path))
with ThreadPoolExecutor(2) as pool:
    json.dump(list(pool.map(turn, enumerate(lines))), open(f"{out}/timing.json", "w"))
