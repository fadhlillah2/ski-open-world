#!/bin/sh
# ffmpeg dari devDependency ffmpeg-static. Pakai langsung seperti ffmpeg, mis.
#   alat/ffmpeg.sh -framerate 30 -i FOLDER/f%05d.jpg -c:v libx264 -crf 18 -pix_fmt yuv420p hasil.mp4
#   alat/ffmpeg.sh -i video.mp4 -vf fps=2 FOLDER/v%05d.png
exec "$(dirname "$(readlink -f "$0")")/../node_modules/ffmpeg-static/ffmpeg" -hide_banner "$@"
