#!/usr/bin/env python3
"""HabitPaw UI sound effects - fully synthesized, no samples, no licences.

Run (numpy is enough; matplotlib is only needed for the waveform image):

    python3 art/sfx/synth.py                                   # wav + m4a + preview + levels + README
    uv run --no-project --with numpy --with matplotlib art/sfx/synth.py   # ... plus waveforms.png

Output goes to art/sfx/out/:
    <name>_<A|B|C>.wav / .m4a   44.1 kHz mono 16-bit (m4a = AAC 80 kbps, needs ffmpeg)
    _preview_all.wav            every variant in order, 0.6 s apart
    levels.txt                  duration / peak / RMS / loudness / sanity checks
    README.md                   one-line recipe per variant
    waveforms.png               waveform + spectrogram of every variant

Tonal centre: C major pentatonic (C D E G A), everything stays in C.
Sound family: glassy/wooden mallet timbres + a shared small "airy room" reverb.
"""
from __future__ import annotations

import math
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

SR = 44100
HERE = Path(__file__).resolve().parent
OUT = HERE / "out"

CEILING_DB = -1.0          # sample-peak ceiling of every wav
PREVIEW_GAP = 0.6          # seconds of silence between variants in _preview_all.wav
AAC_KBPS = 80

# ------------------------------------------------------------------ helpers


def midi(n: float) -> float:
    return 440.0 * 2.0 ** ((n - 69.0) / 12.0)


# C major pentatonic note numbers used below (MIDI): C5=72 D5=74 E5=76 G5=79 A5=81
# C6=84 D6=86 E6=88 G6=91 A6=93 C7=96 D7=98 E7=100 G7=103 A7=105 C8=108


def tvec(dur: float) -> np.ndarray:
    return np.arange(int(round(dur * SR))) / SR


class Mix:
    """A mono buffer that voices get added to at a time offset."""

    def __init__(self, dur: float):
        self.buf = np.zeros(int(round(dur * SR)))

    def add(self, sig: np.ndarray, t0: float = 0.0, gain: float = 1.0) -> "Mix":
        i = int(round(t0 * SR))
        end = i + len(sig)
        if end > len(self.buf):
            self.buf = np.pad(self.buf, (0, end - len(self.buf)))
        self.buf[i:end] += gain * sig
        return self


def edge(sig: np.ndarray, attack: float = 0.002, release: float = 0.004) -> np.ndarray:
    """Raised-cosine attack and release so no voice ever clicks."""
    n = len(sig)
    a = min(int(attack * SR), n // 2)
    r = min(int(release * SR), n // 2)
    out = sig.copy()
    if a > 0:
        out[:a] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    if r > 0:
        out[n - r:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(r) / r)
    return out


def fft_filter(x: np.ndarray, lo: float | None = None, hi: float | None = None, order: int = 2) -> np.ndarray:
    """Smooth zero-phase high/low-pass (use only on noise / static material)."""
    n = len(x)
    spec = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1.0 / SR)
    mag = np.ones_like(f)
    if hi:
        mag = mag / np.sqrt(1.0 + (f / hi) ** (2 * order))
    if lo:
        r = (f / lo) ** (2 * order)
        mag = mag * np.sqrt(r / (1.0 + r))
    return np.fft.irfft(spec * mag, n)


def svf(x: np.ndarray, fc: np.ndarray | float, q: float, mode: str = "bp") -> np.ndarray:
    """Chamberlin state-variable filter with a per-sample cutoff (keep fc < 6 kHz)."""
    fc = np.broadcast_to(np.asarray(fc, dtype=float), x.shape)
    f = (2.0 * np.sin(np.pi * np.minimum(fc, 6000.0) / SR)).tolist()
    q1 = 1.0 / q
    low = band = 0.0
    out = [0.0] * len(x)
    for i, (xi, fi) in enumerate(zip(x.tolist(), f)):
        low += fi * band
        high = xi - low - q1 * band
        band += fi * high
        out[i] = band if mode == "bp" else (low if mode == "lp" else high)
    return np.asarray(out)


def onepole_hp(x: np.ndarray, fc: float = 25.0) -> np.ndarray:
    a = math.exp(-2.0 * math.pi * fc / SR)
    out = [0.0] * len(x)
    y = 0.0
    xp = 0.0
    for i, xi in enumerate(x.tolist()):
        y = a * (y + xi - xp)
        xp = xi
        out[i] = y
    return np.asarray(out)


# ------------------------------------------------------------------ voices


def modal(f: float, partials, dur: float, attack: float = 0.002, ring: float = 1.0,
          shimmer: float = 0.0, release: float = 0.01) -> np.ndarray:
    """Sum of decaying sine partials: [(freq ratio, amplitude, decay tau seconds), ...].

    `shimmer` adds a slightly detuned twin of every partial (slow beating, 'glassy' feel).
    """
    t = tvec(dur)
    out = np.zeros_like(t)
    for ratio, amp, tau in partials:
        fr = f * ratio
        if fr > 10500.0:
            continue
        env = np.exp(-t / (tau * ring))
        out += amp * env * np.sin(2 * np.pi * fr * t)
        if shimmer:
            out += 0.7 * amp * env * np.sin(2 * np.pi * fr * (1.0 + shimmer) * t + 1.1)
    return edge(out, attack, release)


# Timbre recipes (ratio, amplitude, decay seconds)
CHIME = [(1.0, 1.0, 0.50), (2.0, 0.42, 0.30), (3.0, 0.22, 0.20), (4.2, 0.12, 0.12), (5.9, 0.06, 0.07)]
GLOCK = [(1.0, 1.0, 0.60), (2.756, 0.45, 0.30), (5.404, 0.25, 0.15), (8.933, 0.12, 0.08)]
MARIMBA = [(1.0, 1.0, 0.30), (3.99, 0.30, 0.07), (9.9, 0.10, 0.025)]
COIN = [(1.0, 1.0, 0.24), (2.32, 0.45, 0.16), (3.87, 0.30, 0.10), (5.43, 0.18, 0.06), (7.31, 0.10, 0.04)]
SOFTBELL = [(1.0, 1.0, 0.45), (2.0, 0.30, 0.22), (2.99, 0.10, 0.12)]   # low-brightness bell for chords


def marimba(f: float, dur: float, ring: float = 1.0, rng=None) -> np.ndarray:
    """Mallet bar: 1 : 4 : 10 partials + a soft felt thump."""
    # higher bars die faster
    r = ring * (523.25 / f) ** 0.45
    out = modal(f, MARIMBA, dur, attack=0.0015, ring=r)
    rng = rng or np.random.default_rng(3)
    thump = fft_filter(rng.standard_normal(len(out)), lo=250, hi=2200)
    thump *= np.exp(-tvec(dur) / 0.004)
    return out + 0.10 * thump / (np.abs(thump).max() + 1e-9)


def harp(f: float, dur: float, ring: float = 1.0, rng=None) -> np.ndarray:
    """Plucked string: harmonic series, upper harmonics fade fast, tiny pluck click."""
    t = tvec(dur)
    out = np.zeros_like(t)
    pitch = (523.25 / f) ** 0.35
    for n in range(1, 10):
        fr = f * n * math.sqrt(1.0 + 0.00012 * n * n)       # slight string stiffness
        if fr > 14000:
            break
        out += (1.0 / n ** 1.05) * np.exp(-t / (0.55 * ring * pitch / n ** 0.6)) * np.sin(2 * np.pi * fr * t)
    rng = rng or np.random.default_rng(5)
    click = fft_filter(rng.standard_normal(len(t)), lo=1800, hi=7000) * np.exp(-t / 0.0015)
    out = edge(out, 0.001, 0.01)
    return out + 0.05 * click / (np.abs(click).max() + 1e-9)


def glide(f0: float, f1: float, dur: float, tau_g: float, tau_a: float, h2: float = 0.0,
          attack: float = 0.003) -> np.ndarray:
    """Sine that glides exponentially from f0 to f1 (water-drop 'bloop')."""
    t = tvec(dur)
    f = f1 + (f0 - f1) * np.exp(-t / tau_g)
    ph = 2 * np.pi * np.cumsum(f) / SR
    sig = np.sin(ph) + h2 * np.sin(2 * ph)
    return edge(sig * np.exp(-t / tau_a), attack, 0.008)


def tick(dur: float, lo: float, hi: float, tau: float, rng) -> np.ndarray:
    """Band-limited noise transient, peak-normalized."""
    t = tvec(dur)
    x = fft_filter(rng.standard_normal(len(t)), lo=lo, hi=hi) * np.exp(-t / tau)
    return edge(x / (np.abs(x).max() + 1e-9), 0.0004, 0.002)


def whoosh(dur: float, f0: float, f1: float, q: float, rise: float, rng, lp: float | None = None) -> np.ndarray:
    """Band-passed noise whose centre sweeps f0 -> f1; swell up for `rise` fraction, then fall."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    p = np.clip(t / dur, 0, 1)
    fc = f0 * (f1 / f0) ** (p * p * (3 - 2 * p))
    y = svf(rng.standard_normal(n), fc, q, "bp")
    if lp:
        y = fft_filter(y, hi=lp)
    r = np.clip(p / rise, 0, 1)
    f = np.clip((1 - p) / (1 - rise), 0, 1)
    env = np.where(p < rise, np.sin(0.5 * np.pi * r) ** 2, np.cos(0.5 * np.pi * (1 - f)) ** 2)
    y = y * env
    return y / (np.abs(y).max() + 1e-9)


def crackle(dur: float, rate0: float, rate1: float, rng, hp: float = 1800.0, tau: float = 0.0016) -> np.ndarray:
    """Sparse little noise grains (embers / confetti rustle), density falling rate0 -> rate1 per second."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    rate = rate1 + (rate0 - rate1) * np.exp(-t / (dur * 0.35))
    imp = (rng.random(n) < rate / SR) * rng.uniform(0.25, 1.0, n)
    kern = np.exp(-np.arange(int(0.012 * SR)) / (tau * SR))
    env = np.convolve(imp, kern)[:n]
    x = fft_filter(rng.standard_normal(n), lo=hp, hi=6500) * env
    x *= np.exp(-t / (dur * 0.6))
    return edge(x / (np.abs(x).max() + 1e-9), 0.001, 0.02)


def brass(f: float, dur: float, attack: float = 0.02, release: float = 0.12, vib: float = 0.0,
          bright: float = 1.0, cents: float = 7.0) -> np.ndarray:
    """Soft toy-brass: detuned saw pair through a lowpass that opens during the attack."""
    t = tvec(dur)
    out = np.zeros_like(t)
    vib_env = np.clip((t - 0.12) / 0.15, 0, 1)
    for det in (-cents, cents):
        fd = f * 2 ** (det / 1200.0)
        inst = fd * (1.0 + vib * vib_env * np.sin(2 * np.pi * 5.6 * t))
        ph = 2 * np.pi * np.cumsum(inst) / SR
        fc = (1.2 * f + 700.0) * (1.0 + 2.2 * bright * (1.0 - np.exp(-t / 0.06)))
        for n in range(1, 40):
            if n * fd > 12000:
                break
            amp = (1.0 / n) / np.sqrt(1.0 + (n * fd / fc) ** 4)
            out += amp * np.sin(n * ph)
    env = np.minimum(1.0, t / attack) ** 1.5
    r = int(release * SR)
    if r > 0:
        env[len(env) - r:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(r) / r)
    return out * env / (np.abs(out * env).max() + 1e-9)


def sparkles(rng, t0: float, t1: float, count: int, notes, tau: float = 0.05, dur: float = 0.2):
    """Yield (time, signal) of tiny sine pings on pentatonic notes (twinkle dust)."""
    times = np.sort(rng.uniform(t0, t1, count))
    for ti in times:
        f = midi(int(rng.choice(notes)))
        t = tvec(dur)
        s = np.sin(2 * np.pi * f * t) * np.exp(-t / (tau * rng.uniform(0.7, 1.3)))
        s += 0.25 * np.sin(2 * np.pi * f * 2.0 * t) * np.exp(-t / (tau * 0.5))
        yield float(ti), edge(s, 0.0008, 0.01) * rng.uniform(0.5, 1.0)


def pad(freqs, dur: float, attack: float = 0.03, tau: float = 0.4) -> np.ndarray:
    t = tvec(dur)
    s = sum(np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * 2 * f * t) for f in freqs)
    return edge(s * np.exp(-t / tau), attack, 0.02) / len(freqs)


# ------------------------------------------------------------------ reverb / master


def make_ir(rt60: float, predelay: float = 0.007, damp: float = 5200.0, seed: int = 11) -> np.ndarray:
    """Small airy room: few early reflections + damped exponential noise tail, unit energy."""
    rng = np.random.default_rng(seed)
    n = int((rt60 * 1.1 + predelay + 0.05) * SR)
    t = np.arange(n) / SR
    tail = rng.standard_normal(n) * np.exp(-6.91 * t / rt60)
    tail = fft_filter(tail, lo=250, hi=damp)
    tail *= np.minimum(1.0, t / 0.006)
    ir = np.zeros(n)
    pd = int(predelay * SR)
    ir[pd:] += tail[: n - pd] * 0.55
    for dt, a in ((0.0, 1.0), (0.0083, 0.42), (0.0141, -0.34), (0.0197, 0.27), (0.0269, -0.2), (0.0353, 0.14)):
        ir[pd + int(dt * SR)] += a
    return ir / math.sqrt(float(np.sum(ir ** 2)))


def reverb(x: np.ndarray, rt60: float, mix: float, damp: float = 5200.0) -> np.ndarray:
    ir = make_ir(rt60, damp=damp)
    n = len(x) + len(ir)
    size = 1 << (n - 1).bit_length()
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)]
    return x + mix * wet


def k_weighting(x: np.ndarray) -> np.ndarray:
    """ITU-R BS.1770 K-weighting (coefficients derived for 44.1 kHz)."""
    # stage 1: high shelf
    f0, g, q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    k = math.tan(math.pi * f0 / SR)
    vh = 10 ** (g / 20.0)
    vb = vh ** 0.4996667741545416
    a0 = 1.0 + k / q + k * k
    b = ((vh + vb * k / q + k * k) / a0, 2.0 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0)
    a = (2.0 * (k * k - 1.0) / a0, (1.0 - k / q + k * k) / a0)
    y = _biquad(x, b, a)
    # stage 2: RLB high-pass
    f0, q = 38.13547087602444, 0.5003270373238773
    k = math.tan(math.pi * f0 / SR)
    a0 = 1.0 + k / q + k * k
    return _biquad(y, (1.0, -2.0, 1.0), (2.0 * (k * k - 1.0) / a0, (1.0 - k / q + k * k) / a0))


def _biquad(x, b, a):
    b0, b1, b2 = b
    a1, a2 = a
    x1 = x2 = y1 = y2 = 0.0
    out = [0.0] * len(x)
    for i, xi in enumerate(x.tolist()):
        yi = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1 = x1, xi
        y2, y1 = y1, yi
        out[i] = yi
    return np.asarray(out)


def lufs(x: np.ndarray) -> float:
    """Ungated whole-file K-weighted loudness (the files are shorter than a gating block)."""
    y = k_weighting(x)
    return -0.691 + 10 * math.log10(float(np.mean(y ** 2)) + 1e-20)


def loudness(x: np.ndarray) -> float:
    """Matching metric: mean of whole-file RMS (dBFS) and K-weighted LUFS, so both columns in
    levels.txt end up close (RMS ignores that bright sounds feel louder, LUFS over-rewards them)."""
    return 0.5 * (lufs(x) + 20 * math.log10(float(np.sqrt(np.mean(x ** 2))) + 1e-12))


def limiter(x: np.ndarray, ceiling: float, look: float = 0.003, release: float = 0.05):
    """Look-ahead peak limiter (windowed-min gain, release curve, same-length moving average).

    The moving average of a window-min can never exceed the instantaneous gain need, so the
    output never goes above the ceiling. Returns (limited signal, max gain reduction in dB).
    """
    n = int(look * SR)
    g = np.minimum(1.0, ceiling / np.maximum(np.abs(x), 1e-12))
    if g.min() >= 1.0:
        return x, 0.0
    w = 2 * n + 1
    mins = np.min(np.lib.stride_tricks.sliding_window_view(np.pad(g, (n, n), constant_values=1.0), w), axis=1)
    rel = 1.0 - math.exp(-1.0 / (release * SR))
    out = np.empty_like(mins)
    cur = 1.0
    for i, m in enumerate(mins.tolist()):
        cur = m if m < cur + (1.0 - cur) * rel else cur + (1.0 - cur) * rel
        out[i] = cur
    smooth = np.convolve(np.pad(out, (n, n), constant_values=1.0), np.ones(w) / w, mode="valid")
    return x * smooth, -db(float(smooth.min()))


def db(v: float) -> float:
    return 20 * math.log10(max(v, 1e-12))


def master(x: np.ndarray, target_lufs: float, ceiling_db: float = CEILING_DB):
    """Scale `x` to the target loudness; the limiter holds the sample peak at the ceiling.

    Returns (signal, info) where info has the natural loudness (peak-normalized, no limiting)
    and the maximum gain reduction the limiter needed.
    """
    ceil = 10 ** (ceiling_db / 20.0)
    g0 = ceil / (np.abs(x).max() + 1e-12)
    natural = loudness(x * g0)
    g = g0 * 10 ** ((target_lufs - natural) / 20.0)
    y, gr = limiter(x * g, ceil)
    for _ in range(8):
        err = target_lufs - loudness(y)
        if abs(err) < 0.08:
            break
        g *= 10 ** (err / 20.0)
        y, gr = limiter(x * g, ceil)
    return y, dict(natural=natural, gr=gr, gain_db=db(g / g0))


# ------------------------------------------------------------------ the sounds
# Each builder returns (dry mix, spec). spec: dur (final length), rt60, wet (reverb mix),
# fade (fade-out seconds), lufs offset (dB relative to the global target), text (README line).

TARGET_LUFS = -13.6   # matching loudness (mean of RMS dB and LUFS) every variant is brought to


def complete_A():
    m = Mix(0.5)
    m.add(modal(midi(79), CHIME, 0.30, ring=0.28, shimmer=0.002), 0.0, 0.75)     # G5
    m.add(modal(midi(84), CHIME, 0.30, ring=0.42, shimmer=0.002), 0.07, 1.0)     # C6
    return m.buf, dict(dur=0.28, rt60=0.30, wet=0.28, fade=0.06, off=-2.0,
                       text="Glass-bell ding-ding: G5 then C6 (up a fourth) 70 ms apart, soft chime partials, short tail.")


def complete_B():
    rng = np.random.default_rng(21)
    m = Mix(0.5)
    m.add(marimba(midi(74), 0.30, ring=0.5, rng=rng), 0.0, 0.8)                  # D5
    m.add(marimba(midi(81), 0.30, ring=0.65, rng=rng), 0.06, 1.0)                 # A5
    return m.buf, dict(dur=0.26, rt60=0.28, wet=0.25, fade=0.05, off=-2.0,
                       text="Wooden marimba tap-tap: D5 then A5 (up a fifth) 60 ms apart, felt-mallet thump, dry and warm.")


def complete_C():
    rng = np.random.default_rng(22)
    m = Mix(0.4)
    m.add(glide(midi(72), midi(84), 0.2, tau_g=0.022, tau_a=0.05, h2=0.12), 0.0, 1.0)   # C5 -> C6 bloop
    m.add(modal(midi(88), GLOCK, 0.15, ring=0.25), 0.045, 0.22)                          # E6 sparkle on top
    m.add(tick(0.01, 600, 3500, 0.002, rng), 0.0, 0.05)
    return m.buf, dict(dur=0.20, rt60=0.25, wet=0.22, fade=0.05, off=-2.0,
                       text="Bubble pop: sine blooping up an octave (C5 to C6) in 30 ms with a faint E6 twinkle, the shortest and cutest.")


def coin_A():
    rng = np.random.default_rng(31)
    m = Mix(0.7)
    m.add(tick(0.02, 3500, 11000, 0.004, rng), 0.0, 0.30)                        # 'ka' transient
    m.add(modal(midi(91), COIN, 0.20, ring=0.35, shimmer=0.0015), 0.0, 0.55)    # G6
    m.add(modal(midi(96), COIN, 0.45, ring=1.15, shimmer=0.0018), 0.075, 1.0)   # C7 'ching'
    m.add(modal(midi(103), [(1.0, 1.0, 0.20)], 0.35, ring=1.0), 0.075, 0.12)    # G7 sheen
    return m.buf, dict(dur=0.46, rt60=0.40, wet=0.30, fade=0.10, off=0.0,
                       text="Classic ka-ching: metallic click, G6 then ringing C7 with inharmonic coin partials and a faint G7 sheen.")


def coin_B():
    m = Mix(0.7)
    for i, (note, g, ring) in enumerate(((91, 0.7, 0.45), (96, 0.85, 0.55), (100, 1.0, 0.9))):   # G6 C7 E7 grace run
        m.add(modal(midi(note), GLOCK, 0.40, ring=ring, shimmer=0.004), 0.058 * i, g)
    m.add(modal(midi(84), GLOCK, 0.4, ring=0.7, shimmer=0.003), 0.0, 0.2)                       # C6 body underneath
    return m.buf, dict(dur=0.46, rt60=0.45, wet=0.40, fade=0.12, off=0.0,
                       text="Glass twinkle coin: three-note upward flick G6-C7-E7 on glockenspiel partials, detuned twins for sparkle.")


def coin_C():
    rng = np.random.default_rng(33)
    m = Mix(0.7)
    m.add(tick(0.015, 2500, 10000, 0.003, rng), 0.0, 0.35)
    m.add(modal(midi(91) * 0.985, COIN, 0.20, ring=0.28), 0.0, 0.7)                 # first clink (a hair flat of G6)
    m.add(tick(0.015, 2500, 10000, 0.003, rng), 0.085, 0.35)
    m.add(modal(midi(96), COIN, 0.30, ring=0.6), 0.085, 1.0)                        # second clink C7
    m.add(modal(midi(96), [(1.0, 1.0, 0.30), (1.5, 0.45, 0.25)], 0.40, ring=1.0, shimmer=0.002), 0.085, 0.28)  # coin 'ring'
    return m.buf, dict(dur=0.40, rt60=0.30, wet=0.22, fade=0.09, off=0.0,
                       text="Coin clink: two metal-on-metal hits (G6, C7) made of short inharmonic partials, then a quick C7+G7 ring.")


def streak_A():
    rng = np.random.default_rng(41)
    m = Mix(1.0)
    m.add(whoosh(0.40, 220, 1900, 1.1, 0.55, rng, lp=3500), 0.0, 1.5)              # warm upward whoosh
    for i, (note, g, ring) in enumerate(((79, 0.65, 0.8), (84, 0.75, 0.9), (88, 0.85, 2.1))):  # G5 C6 E6 rising chime
        m.add(modal(midi(note), CHIME, 0.55, ring=ring, shimmer=0.002), 0.17 + 0.105 * i, g)
    return m.buf, dict(dur=0.66, rt60=0.40, wet=0.30, fade=0.14, off=0.0,
                       text="Warm whoosh sweeping 220 Hz up to 1.9 kHz, then a rising G5-C6-E6 chime that rings out.")


def streak_B():
    rng = np.random.default_rng(42)
    m = Mix(1.0)
    m.add(whoosh(0.36, 300, 2600, 0.8, 0.5, rng, lp=3000), 0.0, 0.8)               # fire breath
    m.add(crackle(0.55, 160, 30, rng, hp=2200), 0.04, 0.35)                         # embers
    sweep = glide(midi(67), midi(79), 0.34, tau_g=0.16, tau_a=0.26, h2=0.35, attack=0.02)   # G4 -> G5 rising flame tone
    m.add(sweep, 0.0, 0.40)
    m.add(modal(midi(84), CHIME, 0.5, ring=1.6, shimmer=0.002), 0.30, 0.9)          # C6 warm bell lands
    m.add(modal(midi(91), SOFTBELL, 0.4, ring=1.3, shimmer=0.002), 0.34, 0.35)      # G6 sparkle
    return m.buf, dict(dur=0.64, rt60=0.40, wet=0.28, fade=0.14, off=0.0,
                       text="Flame: breathy noise swell with ember crackle and a rising G4-to-G5 glide that ignites into a C6 bell.")


def streak_C():
    rng = np.random.default_rng(43)
    m = Mix(1.0)
    m.add(whoosh(0.30, 400, 2200, 0.7, 0.6, rng, lp=2600), 0.0, 0.55)              # airy breath underneath
    for i, (note, g) in enumerate(((72, 0.7), (76, 0.8), (79, 0.9), (84, 1.0))):    # C5 E5 G5 C6 marimba run
        m.add(marimba(midi(note), 0.5, ring=1.0 if i < 3 else 3.2, rng=rng), 0.065 * i, g)
    m.add(modal(midi(91), SOFTBELL, 0.4, ring=1.5, shimmer=0.002), 0.2, 0.28)       # G6 shine on the last note
    return m.buf, dict(dur=0.62, rt60=0.33, wet=0.26, fade=0.13, off=0.0,
                       text="Marimba run C5-E5-G5-C6 (65 ms steps) on a soft airy breath, last note sustains - woody and hopeful.")


def badge_A():
    m = Mix(1.2)
    for i, note in enumerate((84, 88, 91, 96, 100)):                                # C6 E6 G6 C7 E7 glock arpeggio
        m.add(modal(midi(note), GLOCK, 0.7, ring=0.65 if i < 4 else 1.6, shimmer=0.003), 0.075 * i, 0.8 + 0.05 * i)
    return m.buf, dict(dur=0.78, rt60=0.55, wet=0.42, fade=0.18, off=0.0,
                       text="Glockenspiel arpeggio C6-E6-G6-C7-E7 (75 ms steps), glassy detuned twins and a roomy shimmering tail.")


def badge_B():
    rng = np.random.default_rng(52)
    m = Mix(1.2)
    for i, note in enumerate((72, 79, 84, 88, 91)):                                  # C5 G5 C6 E6 G6 harp strum
        m.add(harp(midi(note), 0.7, ring=1.0 + 0.15 * i, rng=rng), 0.05 * i, 0.9)
    m.add(pad([midi(84), midi(88), midi(91)], 0.7, attack=0.04, tau=0.35), 0.2, 0.30)     # soft C major bloom under the last notes
    m.add(modal(midi(96), GLOCK, 0.4, ring=1.0, shimmer=0.003), 0.25, 0.22)                # C7 twinkle
    return m.buf, dict(dur=0.78, rt60=0.55, wet=0.40, fade=0.18, off=0.0,
                       text="Harp strum C5-G5-C6-E6-G6 (50 ms steps) with a soft C-major pad bloom and a C7 twinkle - warm and gentle.")


def badge_C():
    rng = np.random.default_rng(53)
    m = Mix(1.2)
    for i, (note, g) in enumerate(((79, 0.85), (84, 0.95), (88, 1.0))):              # G5 C6 E6 bell triad, quick stagger
        m.add(modal(midi(note), CHIME, 0.75, ring=1.5, shimmer=0.0025), 0.03 * i, g)
    m.add(modal(midi(72), SOFTBELL, 0.75, ring=1.8), 0.0, 0.45)                       # C5 foundation
    for ti, s in sparkles(rng, 0.08, 0.5, 9, (96, 98, 100, 103, 105), tau=0.06):      # twinkle dust
        m.add(s, ti, 0.30)
    return m.buf, dict(dur=0.78, rt60=0.55, wet=0.38, fade=0.18, off=0.0,
                       text="Bell triad G5-C6-E6 struck almost together over a C5 base, sprinkled with random pentatonic twinkles above C7.")


def celebrate_A():
    rng = np.random.default_rng(61)
    m = Mix(2.2)
    # da-da-da-DAAA : C5 E5 G5 then C6 held with a C major chord under it
    for i, note in enumerate((72, 76, 79)):
        m.add(brass(midi(note), 0.16, attack=0.012, release=0.05, bright=1.0), 0.14 * i, 0.55)
    t_hit = 0.42
    m.add(brass(midi(84), 1.0, attack=0.015, release=0.45, vib=0.006, bright=1.2), t_hit, 0.65)
    for note in (72, 76, 79):                                                          # chord body
        m.add(brass(midi(note), 0.95, attack=0.02, release=0.45, vib=0.004, bright=0.8), t_hit, 0.30)
    m.add(modal(midi(96), GLOCK, 0.9, ring=1.6, shimmer=0.003), t_hit, 0.35)           # C7 glock on the hit
    for ti, s in sparkles(rng, t_hit + 0.05, 1.05, 12, (96, 98, 100, 103, 105), tau=0.07):
        m.add(s, ti, 0.22)
    return m.buf, dict(dur=1.6, rt60=0.65, wet=0.38, fade=0.30, off=0.0,
                       text="Toy-brass fanfare: da-da-da C5-E5-G5 then a held C6 with a C-major chord, a glock C7 and sparkle dust.")


def celebrate_B():
    rng = np.random.default_rng(62)
    m = Mix(2.2)
    run = (72, 76, 79, 84, 88, 91, 96)                                                  # C5 E5 G5 C6 E6 G6 C7
    for i, note in enumerate(run):
        t0 = 0.065 * i
        m.add(marimba(midi(note), 0.45, ring=0.9, rng=rng), t0, 0.7)
        m.add(modal(midi(note + 12) if note < 96 else midi(note), GLOCK, 0.35, ring=0.5, shimmer=0.003), t0, 0.35)
    t_chord = 0.065 * 7 + 0.02
    for note, g in ((72, 0.6), (79, 0.6), (84, 0.8), (88, 0.8), (91, 0.8), (96, 0.9)):   # full C chord bloom
        m.add(modal(midi(note), CHIME, 1.2, ring=2.8, shimmer=0.003), t_chord, g)
    m.add(pad([midi(72), midi(76), midi(79), midi(84)], 1.0, attack=0.05, tau=0.5), t_chord, 0.35)
    for ti, s in sparkles(rng, t_chord + 0.02, 1.15, 14, (96, 98, 100, 103, 105, 108), tau=0.07):
        m.add(s, ti, 0.2)
    return m.buf, dict(dur=1.6, rt60=0.70, wet=0.40, fade=0.30, off=0.0,
                       text="Cascade: 7-note C-major marimba+glock run up to C7 (65 ms steps) blooming into a full bell chord and sparkles.")


def celebrate_C():
    rng = np.random.default_rng(63)
    m = Mix(2.2)
    pop = fft_filter(rng.standard_normal(int(0.06 * SR)), lo=700, hi=6500) * np.exp(-tvec(0.06) / 0.008)
    m.add(edge(pop / np.abs(pop).max(), 0.0004, 0.01), 0.0, 2.0)                       # party-popper bang
    m.add(glide(midi(55), midi(43), 0.15, tau_g=0.03, tau_a=0.035), 0.0, 1.1)          # body thump G3 -> G2
    m.add(crackle(0.95, 600, 40, rng, hp=3000, tau=0.0012), 0.012, 0.75)              # confetti rustle
    for i, (note, g) in enumerate(((79, 0.7), (84, 0.8), (88, 0.9))):                  # G5 C6 E6 motif
        m.add(marimba(midi(note), 0.5, ring=0.9, rng=rng), 0.14 + 0.115 * i, g)
    t_chord = 0.14 + 0.115 * 3
    for note, g in ((72, 0.5), (84, 0.8), (88, 0.8), (91, 0.8), (96, 0.7)):             # C chord shine
        m.add(modal(midi(note), SOFTBELL if note < 90 else GLOCK, 1.1, ring=2.4, shimmer=0.003), t_chord, g)
    for ti, s in sparkles(rng, t_chord, 1.2, 10, (96, 98, 100, 103, 105), tau=0.06):
        m.add(s, ti, 0.18)
    return m.buf, dict(dur=1.5, rt60=0.60, wet=0.36, fade=0.30, off=0.0,
                       text="Party popper: bang + confetti rustle, a G5-C6-E6 marimba motif and a shining C-major chord with twinkles.")


SOUNDS = {
    "complete": (complete_A, complete_B, complete_C),
    "coin": (coin_A, coin_B, coin_C),
    "streak": (streak_A, streak_B, streak_C),
    "badge": (badge_A, badge_B, badge_C),
    "celebrate": (celebrate_A, celebrate_B, celebrate_C),
}


# ------------------------------------------------------------------ render + export


def render(builder) -> tuple[np.ndarray, dict]:
    dry, spec = builder()
    n = int(spec["dur"] * SR)
    # room reverb on the full-length dry buffer, then trim: tail beyond `dur` is faded out
    wet = reverb(np.pad(dry, (0, max(0, n - len(dry)))), spec["rt60"], spec["wet"])
    x = wet[:n].copy()
    x = onepole_hp(x, 28.0)
    x = edge(x, 0.003, spec["fade"])
    target = TARGET_LUFS + spec.get("off", 0.0)
    y, info = master(x, target)
    spec["master"] = info
    return y, spec


def to_int16(y: np.ndarray) -> np.ndarray:
    return np.clip(np.round(y * 32767.0), -32767, 32767).astype(np.int16)


def write_wav(path: Path, pcm: np.ndarray) -> None:
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.astype("<i2").tobytes())


def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as wf:
        return np.frombuffer(wf.readframes(wf.getnframes()), dtype="<i2")


def measure(pcm: np.ndarray) -> dict:
    x = pcm.astype(np.float64) / 32768.0
    peak = float(np.abs(x).max())
    rms = float(np.sqrt(np.mean(x ** 2)))
    n = len(x)
    # tail check: level of the last 10 ms and first 10 ms (should be ~silent) + biggest jump between samples
    k = int(0.01 * SR)
    return dict(
        dur=n / SR,
        peak_db=db(peak),
        rms_db=db(rms),
        lufs=lufs(x),
        crest_db=db(peak) - db(rms),
        dc=float(np.mean(x)),
        clips=int(np.sum(np.abs(pcm) >= 32767)),
        first=int(pcm[0]),
        last=int(pcm[-1]),
        head_db=db(float(np.sqrt(np.mean(x[:k] ** 2)))),
        tail_db=db(float(np.sqrt(np.mean(x[-k:] ** 2)))),
        max_step=float(np.abs(np.diff(x)).max()),
    )


def encode_m4a(wav: Path, m4a: Path) -> bool:
    if not shutil.which("ffmpeg"):
        return False
    r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-c:a", "aac", "-b:a", f"{AAC_KBPS}k",
                        "-movflags", "+faststart", str(m4a)], capture_output=True)
    return r.returncode == 0 and m4a.exists()


def decoded_peak_db(m4a: Path) -> float | None:
    """Decode the m4a again and report its sample peak (AAC can overshoot the wav peak)."""
    tmp = m4a.with_suffix(".dec.wav")
    r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(m4a), "-ac", "1", "-ar", str(SR),
                        "-c:a", "pcm_s16le", str(tmp)], capture_output=True)
    if r.returncode != 0:
        return None
    pcm = read_wav(tmp)
    tmp.unlink()
    return db(float(np.abs(pcm.astype(np.float64)).max() / 32768.0))


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    results = []    # (name, variant, pcm, spec, metrics)
    for name, builders in SOUNDS.items():
        for letter, builder in zip("ABC", builders):
            y, spec = render(builder)
            pcm = to_int16(y)
            write_wav(OUT / f"{name}_{letter}.wav", pcm)
            results.append((name, letter, pcm, spec, measure(pcm)))
            mi = spec['master']
            print(f"  {name}_{letter}: {len(pcm) / SR:.3f}s natural {mi['natural']:.1f} dB, limiter GR {mi['gr']:.1f} dB, gain {mi['gain_db']:+.1f} dB")

    # preview file
    gap = np.zeros(int(PREVIEW_GAP * SR), dtype=np.int16)
    parts = []
    for i, (_, _, pcm, _, _) in enumerate(results):
        if i:
            parts.append(gap)
        parts.append(pcm)
    write_wav(OUT / "_preview_all.wav", np.concatenate(parts))

    # m4a
    m4a_info = {}
    for name, letter, pcm, _, _ in results:
        wav = OUT / f"{name}_{letter}.wav"
        m4a = OUT / f"{name}_{letter}.m4a"
        if encode_m4a(wav, m4a):
            m4a_info[(name, letter)] = (m4a.stat().st_size, decoded_peak_db(m4a))

    write_levels(results, m4a_info)
    write_readme(results, m4a_info)
    try:
        plot(results)
    except ImportError:
        print("matplotlib not available: skipped waveforms.png (run with `uv run --no-project --with numpy --with matplotlib`)")
    return 0


def write_levels(results, m4a_info) -> None:
    lines = [
        "HabitPaw SFX levels  (44.1 kHz mono 16-bit; sample-peak ceiling -1.0 dBFS)",
        "LUFS = ungated whole-file K-weighted loudness (BS.1770 filter). RMS = whole-file RMS. crest = peak - RMS.",
        "",
        f"{'file':<16}{'dur s':>7}{'peak dBFS':>11}{'RMS dBFS':>10}{'LUFS':>8}{'crest dB':>10}{'DC':>10}{'clips':>6}"
        f"{'first':>6}{'last':>6}{'head dB':>9}{'tail dB':>9}{'GR dB':>7}",
    ]
    for name, letter, pcm, spec, m in results:
        lines.append(
            f"{name + '_' + letter:<16}{m['dur']:>7.3f}{m['peak_db']:>11.2f}{m['rms_db']:>10.2f}{m['lufs']:>8.2f}"
            f"{m['crest_db']:>10.2f}{m['dc']:>10.6f}{m['clips']:>6d}{m['first']:>6d}{m['last']:>6d}"
            f"{m['head_db']:>9.1f}{m['tail_db']:>9.1f}{spec['master']['gr']:>7.1f}")
    rest = [r for r in results if r[0] != "complete"]
    rms = [m["rms_db"] for *_, m in rest]
    lf = [m["lufs"] for *_, m in rest]
    pk = [m["peak_db"] for *_, m in rest]
    lines += ["",
              "Loudness matching metric = mean of RMS dBFS and K-weighted LUFS (both columns are kept close).",
              f"Without 'complete': RMS {min(rms):.2f} .. {max(rms):.2f} dBFS ({max(rms) - min(rms):.2f} dB spread), "
              f"LUFS {min(lf):.2f} .. {max(lf):.2f} ({max(lf) - min(lf):.2f} dB), peaks {min(pk):.2f} .. {max(pk):.2f} dBFS.",
              "The 3 'complete' variants are 2 dB quieter on purpose (most frequently played), so their peaks sit at -3 .. -5 dBFS.",
              "GR dB = maximum limiter gain reduction used to reach the matched loudness at the -1 dBFS ceiling.",
              "head/tail dB = RMS of the first/last 10 ms (tail should be near silence: no clicks).",
              "first/last = first and last int16 sample (0 or +-1 expected)."]
    if m4a_info:
        lines += ["", f"AAC .m4a (ffmpeg native aac, {AAC_KBPS} kbps, mono)",
                  f"{'file':<16}{'wav bytes':>11}{'m4a bytes':>11}{'ratio':>8}{'m4a decoded peak dBFS':>24}"]
        tw = tm = 0
        for name, letter, *_ in results:
            wav = OUT / f"{name}_{letter}.wav"
            size, dpk = m4a_info.get((name, letter), (0, None))
            tw += wav.stat().st_size
            tm += size
            lines.append(f"{name + '_' + letter:<16}{wav.stat().st_size:>11d}{size:>11d}{wav.stat().st_size / max(size, 1):>8.1f}"
                         f"{(f'{dpk:.2f}' if dpk is not None else 'n/a'):>24}")
        lines.append(f"{'TOTAL':<16}{tw:>11d}{tm:>11d}{tw / max(tm, 1):>8.1f}")
        lines.append("Note: AAC adds ~1024 samples of encoder priming (handled by the mp4 edit list in most players)"
                     " and can overshoot the wav peak by a few tenths of a dB.")
    (OUT / "levels.txt").write_text("\n".join(lines) + "\n")


def write_readme(results, m4a_info) -> None:
    lines = [
        "# HabitPaw UI sounds (task 50)",
        "",
        "Fully synthesized by `art/sfx/synth.py` (numpy only, no samples, no downloads). Tonal centre C major pentatonic,",
        "one shared small-room reverb for the whole family. 44.1 kHz mono 16-bit WAV, sample peak at most -1 dBFS",
        "(the 12 non-`complete` files sit at -1.0 .. -2.4 dBFS), loudness matched within ~1.3 dB;",
        "`complete` is 2 dB quieter on purpose (most frequently played, peaks -3 .. -5 dBFS). Details: `levels.txt`.",
        "Regenerate: `python3 art/sfx/synth.py` (numpy; add matplotlib via `uv run --no-project --with numpy --with matplotlib` for the PNG).",
        "",
        "| file | length | recipe |",
        "| --- | --- | --- |",
    ]
    for name, letter, pcm, spec, m in results:
        lines.append(f"| `{name}_{letter}.wav` | {m['dur']:.2f} s | {spec['text']} |")
    lines += ["", "Also: `<name>_<A|B|C>.m4a` (AAC), `_preview_all.wav` (all variants, 0.6 s apart), `levels.txt`, `waveforms.png`."]
    (OUT / "README.md").write_text("\n".join(lines) + "\n")


def plot(results) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    names = list(SOUNDS)
    fig, axes = plt.subplots(len(names) * 2, 3, figsize=(18, 22))
    by_key = {(n, l): (p, m) for n, l, p, _, m in results}
    for r, name in enumerate(names):
        for c, letter in enumerate("ABC"):
            pcm, m = by_key[(name, letter)]
            x = pcm.astype(np.float64) / 32768.0
            t = np.arange(len(x)) / SR
            ax = axes[2 * r][c]
            ax.plot(t, x, lw=0.5, color="#6d28d9")
            ax.axhline(10 ** (CEILING_DB / 20), color="#dc2626", lw=0.5, ls="--")
            ax.axhline(-(10 ** (CEILING_DB / 20)), color="#dc2626", lw=0.5, ls="--")
            ax.set_ylim(-1.05, 1.05)
            ax.set_xlim(0, t[-1])
            ax.set_title(f"{name}_{letter}   {m['dur']:.2f}s  peak {m['peak_db']:.1f}  rms {m['rms_db']:.1f}  LUFS {m['lufs']:.1f}", fontsize=9)
            ax2 = axes[2 * r + 1][c]
            ax2.specgram(x + 1e-7 * np.random.default_rng(0).standard_normal(len(x)), NFFT=512, Fs=SR, noverlap=448, cmap="magma", vmin=-110, vmax=-20)
            ax2.set_ylim(0, 12000)
            ax2.set_xlim(0, t[-1])
            if c == 0:
                ax.set_ylabel("amp")
                ax2.set_ylabel("Hz")
    fig.tight_layout()
    fig.savefig(OUT / "waveforms.png", dpi=70)
    plt.close(fig)


if __name__ == "__main__":
    sys.exit(main())
