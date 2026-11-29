"""Extend the user's music tracks to the ad length with a seamless musical loop, then mix the voice-over.
The loop point is where the music after the end of the track sounds most like an earlier passage
(2 s windows of spectral features), refined with waveform cross-correlation and a 60 ms crossfade."""
import json, numpy as np, soundfile as sf
from scipy.signal import stft, resample_poly, butter, lfilter

SR = 44100

def features(m):
    f, t, Z = stft(m, SR, nperseg=4096, noverlap=4096 - 1024)
    mag = np.abs(Z)
    edges = np.geomspace(60, 12000, 41)
    bands = np.stack([mag[(f >= lo) & (f < hi)].mean(0) for lo, hi in zip(edges[:-1], edges[1:])], 1)
    F = np.log1p(bands * 100)
    F -= F.mean(1, keepdims=True)
    F /= np.linalg.norm(F, axis=1, keepdims=True) + 1e-9
    return F  # frames x 40, hop 1024

def find_jump(x):
    """Best loop (a -> b): a in the last 9 s of the track, music after a ~ music after b."""
    m = x.mean(1); F = features(m); n = len(F); hop = 1024; L = len(m) / SR
    W = int(2.0 * SR / hop)
    S = F @ F.T
    best = (-1, 0, 0)
    for i in range(max(0, n - int(9 * SR / hop)), n - W):
        for j in range(int(1 * SR / hop), i - int(5 * SR / hop)):
            v = float(np.mean(np.diagonal(S[i:i + W, j:j + W])))
            if v > best[0]: best = (v, i, j)
    sim, i, j = best
    a, b = i * hop, j * hop
    seg = m[a:a + 2048]
    best_off, best_c = 0, -1e9
    for off in range(-hop, hop):
        c = np.dot(seg, m[b + off:b + off + 2048])
        if c > best_c: best_c, best_off = c, off
    return a, b + best_off, sim

def join(p, q, xf):
    r = np.linspace(0, np.pi / 2, xf)[:, None]
    mid = p[-xf:] * np.cos(r) + q[:xf] * np.sin(r)
    return np.concatenate([p[:-xf], mid, q[xf:]])

def extend(x, target):
    """intro + k loops + the track's own ending; the start is trimmed so it ends with the real ending."""
    a, b, sim = find_jump(x)
    L = len(x); T = int(target * SR); xf = int(0.06 * SR)
    loop = a - b
    k = max(0, int(np.ceil((T - L) / loop)))
    out = x[:a]
    for _ in range(k):
        out = join(out, x[b - xf:a], xf)
    out = join(out, x[a - xf:], xf) if k else x.copy()
    off = max(0, len(out) - T)
    out = out[off: off + T].copy()
    if len(out) < T: out = np.concatenate([out, np.zeros((T - len(out), 2))])
    fi = int(0.4 * SR); out[:fi] *= np.linspace(0, 1, fi)[:, None]
    fo = int(0.8 * SR); out[-fo:] *= np.linspace(1, 0, fo)[:, None] ** 0.5
    return out, a / SR, b / SR, sim, off / SR, k

def load_voice(path):
    v, sr = sf.read(path)
    if v.ndim > 1: v = v.mean(1)
    if sr != SR: v = resample_poly(v, SR, sr)
    bb, aa = butter(2, 90 / (SR / 2), btype="high"); v = lfilter(bb, aa, v)
    return v / (np.max(np.abs(v)) + 1e-9) * 0.9

COMBOS = [
    ("1-M1", "timeline.json", "vo", "ef_dora", "track1.wav"),
    ("1-M2", "timeline.json", "vo", "em_alex", "track2.wav"),
    ("2-M1", "timeline2.json", "vo2", "em_alex", "track1.wav"),
    ("2-M2", "timeline2.json", "vo2", "ef_dora", "track2.wav"),
]
for name, tlf, vop, voice, track in COMBOS:
    tl = json.load(open(tlf))
    target = tl["total"] + 1.0
    x, sr = sf.read(track)
    music, a, b, sim, off, kk = extend(x, target)
    n = len(music)
    vo = np.zeros(n)
    for s in tl["scenes"]:
        v = load_voice(f"{vop}_{voice}_{s['key']}.wav")
        i = int((s["start"] + 0.25) * SR)
        vo[i:i + len(v)] += v[: max(0, n - i)][: n - i]
    act = np.convolve((np.abs(vo) > 0.02).astype(float), np.ones(int(0.25 * SR)) / int(0.25 * SR), "same") > 0.01
    env = np.where(act, 0.3, 0.8)
    k = int(0.15 * SR); env = np.convolve(env, np.ones(k) / k, "same")
    music = music / (np.max(np.abs(music)) + 1e-9) * 0.9
    mix = music * env[:, None] + vo[:, None] * 0.95
    mix /= max(1.0, np.max(np.abs(mix)) / 0.95)
    sf.write(f"mix_{name}.wav", mix, SR)
    print(f"{name}: {voice} + {track}  bucle {b:.2f}s-{a:.2f}s x{kk} (similitud {sim:.3f}), empieza en {off:.2f}s, duración {n / SR:.2f}s")
