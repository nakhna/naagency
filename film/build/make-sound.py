#!/usr/bin/env python3
"""Synthesises the three sound files the film uses (original, no third-party audio):
  score.mp3    64 s seamless loop: dark cinematic pad (D minor), sub drone, soft digital shimmer
  ambience.mp3 30 s seamless loop: low air / room tone
  whoosh.mp3   1.4 s transition sweep
Usage: python3 -I build/make-sound.py site/assets/audio
Needs numpy and ffmpeg. Replace the files with a licensed score any time (same names)."""
import sys, os, subprocess, wave
import numpy as np

SR = 44100
OUT = sys.argv[1] if len(sys.argv) > 1 else 'site/assets/audio'
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

def hz(midi): return 440.0 * 2 ** ((midi - 69) / 12)

def reverb(x, secs=3.0, mix=0.45):
    n = int(SR * secs)
    t = np.arange(n) / SR
    ir = rng.standard_normal((2, n)) * np.exp(-t * 3.2 / secs * 2.2)
    ir[:, :int(SR * 0.012)] = 0
    ir /= np.sqrt((ir ** 2).sum(axis=1, keepdims=True))
    L = x.shape[1] + n
    N = 1 << (L - 1).bit_length()
    X = np.fft.rfft(x, N); H = np.fft.rfft(ir, N)
    wet = np.fft.irfft(X * H, N)[:, :L]
    dry = np.pad(x, ((0, 0), (0, n)))
    return dry * (1 - mix) + wet * mix * 2.2

def wrap(y, length):  # fold the reverb tail back to the start = seamless loop
    out = y[:, :length].copy(); tail = y[:, length:]
    out[:, :tail.shape[1]] += tail[:, :length]
    return out

def write(name, y):
    y = y / (np.abs(y).max() + 1e-9) * 0.7
    wav = os.path.join(OUT, name + '.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((y.T * 32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', wav,
                    '-c:a', 'libmp3lame', '-b:a', '160k', os.path.join(OUT, name + '.mp3')], check=True)
    os.remove(wav)

# ---------- score ----------
# Render 72 s (nine 8 s chords), then cross-fade the last 8 s over the first 8 s:
# the loop end flows straight into the loop start with no click or jump.
loop_len = 64.0; extra = 8.0
dur = loop_len + extra; n = int(SR * dur); t = np.arange(n) / SR
chords = [[50, 53, 57, 62], [46, 50, 53, 58], [53, 57, 60, 65], [48, 52, 55, 60]]  # Dm Bb F C
seg = 8.0
pad = np.zeros((2, n))
for ci in range(9):
    notes = chords[ci % 4]
    a = ci * seg
    env = np.clip((t - (a - 2.5)) / 2.5, 0, 1) * np.clip(((a + seg + 2.5) - t) / 2.5, 0, 1)
    env = np.sin(env * np.pi / 2) ** 2
    m = env > 0
    tt = t[m]
    for k, note in enumerate(notes):
        for ch, det in ((0, -0.06), (1, 0.06)):
            f = hz(note) * 2 ** (det / 12)
            v = np.zeros(m.sum())
            for h in range(1, 7):
                v += np.sin(2 * np.pi * f * h * tt + h * k) / (h ** 1.6)
            pad[ch, m] += v * env[m] * (0.55 if k == 0 else 0.35)
pad += np.sin(2 * np.pi * hz(38) * t) * 0.5 * (0.8 + 0.2 * np.sin(2 * np.pi * t / 16))  # sub drone
pad *= 0.75 + 0.25 * np.sin(2 * np.pi * t / 32 - np.pi / 2)                            # slow swell
shim = np.zeros((2, n))  # digital shimmer: sparse high plucks from the current chord
step = 0.5
for i in range(int(dur / step)):
    if rng.random() < 0.42:
        st = i * step; notes = chords[int(st // seg) % 4]
        f = hz(rng.choice(notes) + 24 + 12 * (rng.random() < 0.3))
        s0 = int(st * SR); e0 = min(n, s0 + int(SR * 1.8))
        tt = np.arange(e0 - s0) / SR
        v = np.sin(2 * np.pi * f * tt) * np.exp(-tt * 3.0) * 0.12
        p = rng.random()
        shim[0, s0:e0] += v * (1 - p); shim[1, s0:e0] += v * p
y = reverb(pad * 0.5 + shim, 3.5, 0.5)
L = int(SR * loop_len); X = int(SR * extra)
y = wrap(y[:, :L + X + int(SR * 3.5)], L + X)     # fold reverb tail
f = np.sin(np.linspace(0, np.pi / 2, X)) ** 2
score = y[:, :L].copy()
score[:, :X] = y[:, :X] * f + y[:, L:L + X] * (1 - f)
write('score', score)

# ---------- ambience ----------
dur = 30.0; n = int(SR * dur); t = np.arange(n) / SR
w = rng.standard_normal((2, n + SR * 2))
b = np.zeros_like(w); acc = np.zeros(2)
for i in range(w.shape[1]):  # leaky brown noise
    acc = acc * 0.996 + w[:, i] * 0.02; b[:, i] = acc
b = b[:, SR * 2:]
xf = int(SR * 3)  # crossfade end into start
fade = np.linspace(0, 1, xf)
b[:, :xf] = b[:, :xf] * fade + b[:, -xf:] * (1 - fade)
amb = b * (0.8 + 0.2 * np.sin(2 * np.pi * t[:b.shape[1]] / 15))
write('ambience', amb[:, :n - xf])

# ---------- whoosh ----------
dur = 1.4; n = int(SR * dur); t = np.arange(n) / SR
w = rng.standard_normal((2, n))
cut = 0.02 + 0.25 * np.sin(np.pi * t / dur) ** 2      # one-pole low-pass sweeps up and down
y = np.zeros_like(w); acc = np.zeros(2)
for i in range(n):
    acc += cut[i] * (w[:, i] - acc); y[:, i] = acc
env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2.5
pan = t / dur
y[0] *= env * (1 - 0.6 * pan); y[1] *= env * (0.4 + 0.6 * pan)
write('whoosh', reverb(y, 1.2, 0.3))
print('Sound files written to', OUT)
