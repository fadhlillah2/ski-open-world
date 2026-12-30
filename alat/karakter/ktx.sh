#!/bin/sh
# Kemas tekstur karakter ke KTX2 UASTC (BC7/ASTC di GPU). Pakai: ktx.sh FOLDER_PNG FOLDER_KELUAR TOKTX
# Pose santai dan dalam hanya dicampurkan ke pose sikap, jadi cukup 1536 piksel.
set -e
for n in pakaian-sikap pakaian-santai pakaian-dalam topeng-a topeng-b; do
  case $n in pakaian-santai|pakaian-dalam) kecil='--resize 1536x1536';; *) kecil=;; esac
  "$3" --t2 --genmipmap $kecil --encode uastc --uastc_quality 2 --uastc_rdo_l 6 --zcmp 19 --threads 4 --assign_oetf linear --assign_primaries none "$2/$n.ktx2" "$1/$n.png"
done
