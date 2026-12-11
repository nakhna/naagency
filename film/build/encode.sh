#!/usr/bin/env bash
# Encodes ONE edited master video into the four files the site loads,
# tuned for frame-accurate scroll seeking (short keyframe gap, no B-frames,
# no audio, faststart), plus the two poster images shown while loading.
#
# Usage: build/encode.sh path/to/master.mp4 [site/assets]
#
# Output:
#   video/film-desktop.mp4   1920x1080 H.264  (Chrome, Edge, Safari, Firefox)
#   video/film-desktop.webm  1920x1080 VP9    (fallback)
#   video/film-mobile.mp4    720x1280 portrait H.264 (phones, centre crop)
#   video/film-mobile.webm   720x1280 portrait VP9
#   img/poster-desktop.jpg, img/poster-mobile.jpg  (first frame)
set -euo pipefail
IN="$1"; OUT="${2:-site/assets}"
mkdir -p "$OUT/video" "$OUT/img"
GOP=4   # a keyframe every 4 frames: seeking only ever decodes <= 3 extra frames

DESK="scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=24"
MOB="scale=-2:1280,crop=720:1280,fps=24"

x264() { # $1 filter  $2 crf  $3 out  $4 max bitrate
  ffmpeg -hide_banner -loglevel error -y -i "$IN" -an -vf "$1" \
    -c:v libx264 -preset slow -crf "$2" -maxrate "$4" -bufsize "$4" -pix_fmt yuv420p -profile:v high \
    -x264-params "keyint=$GOP:min-keyint=1:scenecut=0:bframes=0:ref=1" \
    -movflags +faststart "$3"
}
vp9() { # $1 filter  $2 out  $3 average bitrate (two-pass, so the size is predictable)
  local log; log="$(mktemp -d)/vp9"
  ffmpeg -hide_banner -loglevel error -y -i "$IN" -an -vf "$1" \
    -c:v libvpx-vp9 -b:v "$3" -g "$GOP" -row-mt 1 -deadline good -cpu-used 4 -pass 1 -passlogfile "$log" -f webm /dev/null
  ffmpeg -hide_banner -loglevel error -y -i "$IN" -an -vf "$1" \
    -c:v libvpx-vp9 -b:v "$3" -g "$GOP" -row-mt 1 -deadline good -cpu-used 2 -pass 2 -passlogfile "$log" "$2"
}

# Bitrate caps keep each file under Cloudflare Pages' 25 MiB per-file limit
# for a film of up to about 50 s.
x264 "$DESK" 22 "$OUT/video/film-desktop.mp4" 3600k
x264 "$MOB"  24 "$OUT/video/film-mobile.mp4"  1800k
vp9  "$DESK" "$OUT/video/film-desktop.webm" 3200k
vp9  "$MOB"  "$OUT/video/film-mobile.webm"  1800k

ffmpeg -hide_banner -loglevel error -y -i "$OUT/video/film-desktop.mp4" -frames:v 1 -q:v 3 "$OUT/img/poster-desktop.jpg"
ffmpeg -hide_banner -loglevel error -y -i "$OUT/video/film-mobile.mp4"  -frames:v 1 -q:v 3 "$OUT/img/poster-mobile.jpg"

ls -lh "$OUT/video" "$OUT/img"
for f in "$OUT"/video/*; do
  sz=$(stat -c %s "$f")
  [ "$sz" -gt 26214400 ] && echo "WARNING: $f is over 25 MiB, Cloudflare Pages will refuse it. Shorten the film or lower the max bitrate."
done
echo "Duration: $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT/video/film-desktop.mp4") s  -> put this in js/config.js (duration)"
