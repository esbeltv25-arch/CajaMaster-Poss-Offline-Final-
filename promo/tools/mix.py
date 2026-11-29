import json, numpy as np, soundfile as sf
from scipy.signal import resample_poly, butter, lfilter
SR = 44100
tl = json.load(open("timeline.json"))
def load_voice(path):
    v, sr = sf.read(path)
    if v.ndim > 1: v = v.mean(1)
    if sr != SR: v = resample_poly(v, SR, sr)
    # gentle presence: high-pass 90 Hz
    b, a = butter(2, 90 / (SR / 2), btype="high"); v = lfilter(b, a, v)
    return v / (np.max(np.abs(v)) + 1e-9) * 0.9
for name, voice, music in [("A", "ef_dora", "son_clasico"), ("B", "em_alex", "guaracha")]:
    m, _ = sf.read(f"music_{music}.wav")
    n = len(m)
    vo = np.zeros(n)
    for s in tl["scenes"]:
        v = load_voice(f"vo_{voice}_{s['key']}.wav")
        i = int((s["start"] + 0.25) * SR)
        vo[i:i + len(v)] += v[: n - i]
    # ducking envelope from voice activity
    act = np.convolve((np.abs(vo) > 0.02).astype(float), np.ones(int(0.25 * SR)) / int(0.25 * SR), "same") > 0.01
    env = np.where(act, 0.32, 0.75).astype(float)
    k = int(0.12 * SR); env = np.convolve(env, np.ones(k) / k, "same")
    mix = m * env[:, None] * 0.85 + vo[:, None] * 0.95
    mix = mix / max(1.0, np.max(np.abs(mix)) / 0.95)
    sf.write(f"mix_{name}.wav", mix, SR)
    rms = [float(np.sqrt(np.mean(mix[i*SR:(i+1)*SR]**2))) for i in range(0, int(n/SR), 5)]
    print(name, round(n / SR, 2), "rms cada 5s:", [round(r, 3) for r in rms], "pico", round(float(np.max(np.abs(mix))), 3))
