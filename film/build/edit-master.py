#!/usr/bin/env python3
"""Cuts the downloaded Mixkit clips into one graded master film (24 fps, 1920x1080)
with soft cross-dissolves, and prints the scene start times for js/config.js.
Usage: python3 -I build/edit-master.py <clips-dir> <out.mp4>
Clips are named <mixkit-id>.mp4 (the 1080p files listed in CREDITS.md)."""
import subprocess, sys, os

CLIPS, OUT = sys.argv[1], sys.argv[2]
T = 0.5          # cross-dissolve length (s)
FPS = 24

# scene, clip id, in-point (s), length (s), reverse?, extra grade for this clip
EDIT = [
    ('01', '41375', 2.0, 3.5, False, ''),                       # high above the city at dusk
    ('01', '42343', 13.0, 5.0, True,  ''),                      # drone moves in over the night skyline
    ('01', '49845', 12.5, 4.0, False, ''),                      # past the lit glass tower
    ('02', '49846', 10.0, 4.0, False, ''),                      # down into the lit street
    ('02', '4350', 3.0, 3.5, False, 'eq=brightness=-0.03'),     # a business open at night
    ('02', '4385', 2.0, 3.5, False, 'eq=brightness=-0.10:gamma=0.88'),  # inside
    ('03', '1730', 4.0, 3.5, False, 'eq=brightness=-0.06:gamma=0.92'),  # a website being built
    ('03', '41638', 1.0, 3.5, False, ''),                       # the app on the phone
    ('03', '41642', 1.0, 3.5, False, ''),                       # the developer at work
    ('04', '1732', 2.0, 3.0, False, ''),                        # code, close
    ('04', '50737', 3.0, 3.5, False, ''),                       # screens of code
    ('04', '4915', 3.0, 3.0, False, ''),                        # fingers on the touchscreen
    ('05', '247', 5.5, 4.5, False, ''),                         # the phone lights up: a customer calls
    ('05', '2850', 2.0, 3.5, False, ''),                        # the voice that answers
    ('05', '49846', 32.0, 5.0, False, 'fade=t=out:st=3.3:d=1.7'),  # the whole city, then dark
]

# One look for every clip: deeper blacks, cool shadows, warm highlights, slightly less colour.
GRADE = ("eq=contrast=1.07:saturation=0.86,"
         "colorbalance=rs=-0.05:gs=-0.01:bs=0.07:rm=-0.01:bm=0.02:rh=0.05:gh=0.01:bh=-0.05,"
         "curves=master='0/0.02 0.25/0.21 0.75/0.78 1/0.97'")

inputs, parts = [], []
for k, (sc, cid, a, d, rev, extra) in enumerate(EDIT):
    inputs += ['-i', os.path.join(CLIPS, cid + '.mp4')]
    f = f"[{k}:v]trim=start={a}:duration={d},setpts=PTS-STARTPTS,"
    f += "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,"
    f += f"fps={FPS},format=yuv420p,"
    if rev: f += "reverse,"
    if extra and not extra.startswith('fade'): f += extra + ","
    f += GRADE
    if extra.startswith('fade'): f += "," + extra
    f += f",setsar=1[c{k}]"
    parts.append(f)

chain, prev, total = [], 'c0', EDIT[0][3]
starts = {EDIT[0][0]: 0.0}
for k in range(1, len(EDIT)):
    off = total - T
    out = f"x{k}"
    chain.append(f"[{prev}][c{k}]xfade=transition=fade:duration={T}:offset={off:.3f}[{out}]")
    if EDIT[k][0] not in starts: starts[EDIT[k][0]] = round(off + T / 2, 2)
    total = off + EDIT[k][3]
    prev = out

fc = ";".join(parts + chain)
cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', *inputs, '-filter_complex', fc,
       '-map', f'[{prev}]', '-an', '-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-pix_fmt', 'yuv420p', OUT]
subprocess.run(cmd, check=True)
print(f"Master: {OUT}  length {total:.2f} s")
print("Scene starts for js/config.js:", starts)
