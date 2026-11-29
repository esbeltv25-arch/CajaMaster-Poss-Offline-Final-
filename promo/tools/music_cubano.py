"""Cuban son montuno synthesized from scratch (royalty-free) for the CajaMaster ad.
tres (doubled courses, Karplus-Strong) playing a guajeo, bongó martillo, 2-3 son clave,
maracas, güiro and a tumbao bass. Sparse intro during the hook, full band at the brand reveal.
  python music_cubano.py  ->  music_son_clasico.wav (100 BPM, C)  and  music_guaracha.wav (116 BPM, G)
"""
import json, numpy as np, soundfile as sf
from scipy.signal import lfilter, butter, fftconvolve

SR = 44100
tl = json.load(open("timeline.json"))
TOTAL = tl["total"] + 1.0
DROP = tl["scenes"][1]["start"]
rng = np.random.default_rng(11)

def midi(n): return 440.0 * 2 ** ((n - 69) / 12)
def env(n, tau): return np.exp(-np.arange(n) / (tau * SR))

def place(buf, sig, t, gain=1.0, pan=0.0):
    i = int(round(t * SR))
    if i < 0 or i >= len(buf): return
    sig = sig[: len(buf) - i] * gain
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[i:i + len(sig), 0] += sig * l
    buf[i:i + len(sig), 1] += sig * r

def ks(f, dur, decay=0.996, bright=0.6):
    """Karplus-Strong plucked string (vectorised with lfilter)."""
    n = int(dur * SR); N = int(SR / f)
    exc = rng.uniform(-1, 1, N)
    b1, a1 = butter(1, min(0.99, bright), btype="low"); exc = lfilter(b1, a1, exc)
    x = np.zeros(n); x[:N] = exc
    a = np.zeros(N + 2); a[0] = 1; a[N] = -0.5 * decay; a[N + 1] = -0.5 * decay
    y = lfilter([1.0], a, x)
    att = np.minimum(1, np.arange(n) / (0.002 * SR))
    return y * att / (np.max(np.abs(y)) + 1e-9)

def tres(note, dur=0.55):
    # tres courses are doubled: the note plus its octave, slightly apart in time
    s = ks(midi(note), dur, 0.993, 0.75)
    lo = ks(midi(note - 12), dur, 0.994, 0.6)
    out = s * 0.65
    d = int(0.006 * SR)
    out[d:] += lo[: len(out) - d] * 0.45
    return out * 0.5

def bass(note, dur=0.6):
    n = int(dur * SR); t = np.arange(n) / SR; f = midi(note)
    s = np.sin(2 * np.pi * f * t) + 0.45 * np.sin(4 * np.pi * f * t) + 0.15 * np.sin(6 * np.pi * f * t)
    thump = np.sin(2 * np.pi * f * 0.5 * t) * env(n, 0.03) * 0.4
    return (s * env(n, 0.35) + thump) * np.minimum(1, t / 0.008) * 0.55

def bongo(high=True, accent=1.0):
    n = int(0.22 * SR); t = np.arange(n) / SR
    f0 = 420 if high else 260
    f = f0 * (1 + 0.25 * np.exp(-t / 0.012))
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.07 if high else 0.1)
    b, a = butter(2, [1800 / (SR / 2), 6000 / (SR / 2)], btype="band")
    slap = lfilter(b, a, rng.standard_normal(n)) * env(n, 0.006) * 0.6
    return (body + slap) * 0.42 * accent

def clave():
    n = int(0.08 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * 2500 * t) + 0.4 * np.sin(2 * np.pi * 3720 * t)) * env(n, 0.016) * 0.32

def maraca(accent=1.0):
    n = int(0.07 * SR)
    b, a = butter(2, [3500 / (SR / 2), 11000 / (SR / 2)], btype="band")
    s = lfilter(b, a, rng.standard_normal(n))
    e = np.minimum(1, np.arange(n) / (0.012 * SR)) * env(n, 0.02)
    return s * e * 0.12 * accent

def guiro(dur):
    n = int(dur * SR); t = np.arange(n) / SR
    b, a = butter(2, [1500 / (SR / 2), 7000 / (SR / 2)], btype="band")
    s = lfilter(b, a, rng.standard_normal(n))
    teeth = 0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 38 * t))
    return s * teeth * np.minimum(1, t / 0.02) * np.minimum(1, (dur - t) / 0.03) * 0.06

def reverb(x, secs=1.2, mix=0.2):
    n = int(secs * SR)
    ir = rng.standard_normal((n, 2)) * env(n, secs / 6)[:, None]
    b, a = butter(1, 5000 / (SR / 2)); ir = lfilter(b, a, ir, axis=0)
    wet = np.stack([fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], 1)
    wet *= np.max(np.abs(x)) / (np.max(np.abs(wet)) + 1e-9)
    return x * (1 - mix) + wet * mix

# chord tones (midi) used by the guajeo: 3 voices around the 4th-5th octave
CH = {
    "C": [64, 67, 72], "F": [65, 69, 72], "G": [62, 67, 71], "D": [62, 66, 69], "Am": [64, 69, 72], "Em": [64, 67, 71],
}
ROOT = {"C": 36, "F": 41, "G": 43, "D": 38, "Am": 45, "Em": 40}

def son(bpm, key_shift, prog, name):
    beat = 60 / bpm; bar = 4 * beat
    out = np.zeros((int(TOTAL * SR) + 2 * SR, 2))
    nbars = int(TOTAL / bar) + 2
    # guajeo rhythm in eighths over one bar, with chord-tone index per hit (anticipations on the «and»)
    guajeo = [(0, 2), (1, 1), (1.5, 2), (2.5, 0), (3, 1), (3.5, 2)]
    for b in range(nbars):
        t0 = b * bar
        if t0 > TOTAL: break
        c1, c2 = prog[(2 * b) % len(prog)], prog[(2 * b + 1) % len(prog)]
        full = t0 >= DROP - 0.05
        # tres guajeo: first half of the bar on c1, second half on c2 (anticipated by an eighth)
        for pos, idx in guajeo:
            ch = c1 if pos < 1.5 else c2
            note = CH[ch][idx] + key_shift
            if pos in (1.5, 3.5): note += 0  # anticipations keep the line moving
            place(out, tres(note), t0 + pos * beat, 0.9 if full else 0.75, 0.25)
        # second tres line a third below on the downbeats (thicker texture once the band enters)
        if full:
            for pos, idx in [(0, 0), (2, 0)]:
                ch = c1 if pos < 2 else c2
                place(out, tres(CH[ch][idx] + key_shift - 12), t0 + pos * beat, 0.45, -0.15)
        # 2-3 son clave over two bars
        cl = [1.0, 2.0] if b % 2 == 0 else [0.0, 1.5, 3.0]
        if full or b % 2 == 1:
            for p in cl:
                place(out, clave(), t0 + p * beat, 0.9, -0.35)
        if not full:
            continue
        # tumbao bass: «and» of 2 and beat 4, anticipating the next chord
        place(out, bass(ROOT[c1] + key_shift + 12), t0 + 1.5 * beat, 0.95)
        place(out, bass(ROOT[c2] + key_shift + 7 + 12 if False else ROOT[c2] + key_shift + 12), t0 + 3.0 * beat, 0.95)
        # bongó martillo: 8 eighths, macho (high) with accents, hembra (low) on beat 4
        for e in range(8):
            hi = e not in (6,)
            acc = 1.0 if e in (0, 4) else 0.7 if e % 2 == 0 else 0.55
            place(out, bongo(hi, acc), t0 + e * beat / 2 + rng.uniform(-0.004, 0.004), 1.0, 0.45 if hi else 0.3)
        # maracas: eighths, accent on the offbeats
        for e in range(8):
            place(out, maraca(1.0 if e % 2 else 0.6), t0 + e * beat / 2, 1.0, -0.5)
        # güiro: long-short-short on each half bar
        for half in (0, 2):
            place(out, guiro(beat * 0.9), t0 + half * beat, 1.0, 0.55)
            place(out, guiro(beat * 0.25), t0 + (half + 1) * beat, 1.0, 0.55)
            place(out, guiro(beat * 0.25), t0 + (half + 1.5) * beat, 1.0, 0.55)
    # ending: strummed chord + bongó roll
    end = TOTAL - 2.4
    for k, n in enumerate([CH[prog[0]][0] - 12, CH[prog[0]][1] - 12, CH[prog[0]][2] - 12] + CH[prog[0]]):
        place(out, tres(n + key_shift, 2.2), end + k * 0.025, 0.8)
    for k in range(10):
        place(out, bongo(True, 0.5 + k * 0.05), end - 0.6 + k * 0.06)
    place(out, bass(ROOT[prog[0]] + key_shift + 12, 1.5), end, 1.0)
    x = reverb(out[: int(TOTAL * SR)], 1.1, 0.18)
    x = x / (np.max(np.abs(x)) + 1e-9) * 0.85
    fade = int(1.0 * SR); x[-fade:] *= np.linspace(1, 0, fade)[:, None]
    sf.write(name, x, SR)
    print(name, round(len(x) / SR, 2))

son(100, 0, ["C", "F", "G", "F"], "music_son_clasico.wav")
son(116, -5, ["C", "F", "G", "F"], "music_guaracha.wav")  # same progression in G
