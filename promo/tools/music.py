"""Royalty-free background music synthesized from scratch (numpy) for the CajaMaster ad.
A: «son moderno» (piano montuno, tumbao bass, 3-2 clave, shaker, soft kick)
B: «moderno» (pads, pluck arpeggio, four-on-the-floor, offbeat hats, sub bass)
Both start sparse during the hook and «drop» when the brand appears.
"""
import json, numpy as np, soundfile as sf
from scipy.signal import fftconvolve, butter, lfilter

SR = 44100
tl = json.load(open("timeline.json"))
TOTAL = tl["total"] + 1.0
DROP = tl["scenes"][1]["start"]  # brand reveal
rng = np.random.default_rng(7)

def midi(n): return 440.0 * 2 ** ((n - 69) / 12)
def env_exp(n, tau): return np.exp(-np.arange(n) / (tau * SR))
def place(buf, sig, t, gain=1.0, pan=0.0):
    i = int(t * SR)
    if i >= len(buf): return
    sig = sig[: len(buf) - i] * gain
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[i : i + len(sig), 0] += sig * l
    buf[i : i + len(sig), 1] += sig * r

def piano(f, dur=1.2):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.zeros(n)
    for h, a in [(1, 1), (2, 0.45), (3, 0.25), (4, 0.12), (5, 0.06), (6, 0.03)]:
        fh = f * h * (1 + 0.0004 * h * h)
        s += a * np.sin(2 * np.pi * fh * t) * env_exp(n, 0.55 / h ** 0.6)
    att = np.minimum(1, t / 0.004)
    return s * att * 0.35

def bass(f, dur=0.45):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) + 0.12 * np.sin(6 * np.pi * f * t)
    return s * env_exp(n, 0.22) * np.minimum(1, t / 0.006) * 0.55

def kick(gain=1.0):
    n = int(0.35 * SR); t = np.arange(n) / SR
    f = 45 + 80 * np.exp(-t / 0.035)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env_exp(n, 0.12) * gain

def block(f=1700):
    n = int(0.09 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 1.48 * t)) * env_exp(n, 0.018) * 0.35

def noise_burst(dur, tau, lo, hi, g):
    n = int(dur * SR)
    b, a = butter(2, [lo / (SR / 2), hi / (SR / 2)], btype="band")
    return lfilter(b, a, rng.standard_normal(n)) * env_exp(n, tau) * g

def saw(f, n):
    t = np.arange(n) / SR
    return 2 * ((f * t) % 1) - 1

def pad(freqs, dur):
    n = int(dur * SR); t = np.arange(n) / SR
    s = sum(saw(f * d, n) for f in freqs for d in (0.997, 1.003))
    b, a = butter(2, 1400 / (SR / 2))
    s = lfilter(b, a, s)
    envl = np.minimum(1, t / 0.6) * np.minimum(1, (dur - t) / 0.5)
    return s * envl * 0.06

def pluck(f, dur=0.5):
    n = int(dur * SR); p = max(2, int(SR / f))
    buf = rng.uniform(-1, 1, p); out = np.zeros(n)
    for i in range(n):
        out[i] = buf[i % p]
        buf[i % p] = 0.5 * (buf[i % p] + buf[(i + 1) % p]) * 0.996
    return out * 0.3

def reverb(x, secs=1.6, mix=0.22):
    n = int(secs * SR)
    ir = rng.standard_normal((n, 2)) * env_exp(n, secs / 5)[:, None]
    wet = np.stack([fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], 1)
    wet *= np.max(np.abs(x)) / (np.max(np.abs(wet)) + 1e-9)
    return x * (1 - mix) + wet * mix

CHORDS = {  # root midi, chord tones
    "C": (48, [60, 64, 67, 72]), "Am": (45, [57, 60, 64, 69]), "F": (41, [57, 60, 65, 69]), "G": (43, [55, 59, 62, 67]),
    "Dm": (50, [57, 62, 65, 69]), "E": (40, [56, 59, 64, 68]),
}

def track_son():
    bpm = 104; beat = 60 / bpm; bar = 4 * beat
    out = np.zeros((int(TOTAL * SR) + SR, 2))
    prog = ["C", "Am", "F", "G"]
    nbars = int(TOTAL / bar) + 1
    clave = [0, 1.5, 3, 4 + 1, 4 + 2]  # 3-2 son clave over 2 bars (in beats)
    for b in range(nbars):
        t0 = b * bar
        ch = prog[b % 4]; root, tones = CHORDS[ch]
        full = t0 >= DROP - 0.01
        # piano montuno: syncopated chord stabs
        for off in ([0, 1.5, 2.5, 3.5] if full else [0, 2]):
            for k, n in enumerate(tones):
                place(out, piano(midi(n)), t0 + off * beat + k * 0.004, 0.55 if full else 0.4, -0.25 + 0.15 * k)
        if full:
            # tumbao bass: beat 2-and and 4 (anticipations)
            for off, nn in [(1.5, root + 12 if root < 45 else root), (3.0, root + 7), (3.5, root)]:
                place(out, bass(midi(nn)), t0 + off * beat, 0.9)
            for k in (0, 2):
                place(out, kick(0.7), t0 + k * beat, 1.0)
            for e in range(8):
                place(out, noise_burst(0.06, 0.012, 4000, 9000, 0.10 if e % 2 else 0.06), t0 + e * beat / 2, 1.0, 0.4)
            for c in clave:
                bb = b % 2
                if 4 * bb <= c < 4 * bb + 4:
                    place(out, block(), t0 + (c - 4 * bb) * beat, 0.8, -0.4)
    # final chord
    end = TOTAL - 2.2
    for k, n in enumerate(CHORDS["C"][1] + [76]):
        place(out, piano(midi(n), 2.5), end + k * 0.03, 0.6)
    return reverb(out[: int(TOTAL * SR)], 1.4, 0.18)

def track_moderno():
    bpm = 92; beat = 60 / bpm; bar = 4 * beat
    out = np.zeros((int(TOTAL * SR) + SR, 2))
    prog = ["Am", "F", "C", "G"]
    nbars = int(TOTAL / bar) + 1
    for b in range(nbars):
        t0 = b * bar
        ch = prog[b % 4]; root, tones = CHORDS[ch]
        full = t0 >= DROP - 0.01
        place(out, pad([midi(n) for n in tones[:3]], bar + 0.4), t0, 1.0)
        arp = tones + [tones[1] + 12]
        for s16 in range(8 if not full else 16):
            step = s16 * (2 if not full else 1)
            place(out, pluck(midi(arp[s16 % len(arp)] + 12), 0.35), t0 + step * beat / 4, 0.35 if full else 0.25, 0.3 * np.sin(s16))
        if full:
            for k in range(4):
                place(out, kick(0.8), t0 + k * beat)
                place(out, noise_burst(0.05, 0.01, 6000, 12000, 0.12), t0 + (k + 0.5) * beat, 1.0, 0.3)
            n = int(bar * SR); t = np.arange(n) / SR
            sub = np.sin(2 * np.pi * midi(root - 12 if root > 44 else root) * t) * np.minimum(1, t / 0.02) * np.minimum(1, (bar - t) / 0.05) * 0.35
            place(out, sub, t0)
    end = TOTAL - 2.2
    place(out, pad([midi(n) for n in CHORDS["C"][1]], 2.4), end, 1.4)
    return reverb(out[: int(TOTAL * SR)], 2.2, 0.3)

def norm(x, peak=0.8):
    return x / (np.max(np.abs(x)) + 1e-9) * peak

for name, fn in [("son", track_son), ("moderno", track_moderno)]:
    x = norm(fn())
    fade = int(1.2 * SR); x[-fade:] *= np.linspace(1, 0, fade)[:, None]
    sf.write(f"music_{name}.wav", x, SR)
    print(name, len(x) / SR)
