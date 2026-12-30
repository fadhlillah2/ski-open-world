#!/bin/sh
# Membuat ulang public/aset/langit/ dari bahan mentah. Pakai: semua.sh GLO30 ALTI HDRI DASAR_AKHIR OLAH KELUAR TOKTX
#   GLO30        15 ubin Copernicus DEM GLO-30 N45-N47 E006-E010, https://copernicus-dem-30m.s3.amazonaws.com (Copernicus_DSM_COG_10_N45_00_E006_00_DEM.tif dst.)
#   ALTI         swissALTI3D 2 m: python alat/medan/unduh.py ch.swisstopo.swissalti3d 2 ALTI 2756 1170 2783 1197 (aset sekarang: rekaman 2023)
#   HDRI         <nama>/s.hdr untuk autumn_field, rocky_ridge, kloofendal_overcast, kloofendal_misty_morning: https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/<nama>_puresky_4k.hdr
#   DASAR_AKHIR  olah/dasar_akhir.npy dari alat/medan (dasar.py, rute.py, bentuk.py). panorama.bin sekarang dibuat dari versi commit 8877114;
#                medan sesudahnya mengubah 56 dari 319488 penanda sel terlihat, tingginya tetap
#   OLAH         folder hasil antara; KELUAR folder aset jadi
# ESA WorldCover dibaca langsung dari jaringan. PY_GEO = python ber-rasterio, PY_CV = python ber-opencv (bawaan python3); keduanya perlu numpy, PY_GEO juga scipy.
# toktx dari KTX-Software 4.4.2, setel LD_LIBRARY_PATH ke folder lib-nya. Puncak memori 740 MB: jalankan lewat alat/berat.sh 800 -- alat/langit/semua.sh ...
set -e
D=$(dirname "$(readlink -f "$0")")
OLAH=$5 KELUAR=$6 TOKTX=$7
mkdir -p "$OLAH" "$KELUAR"
"${PY_GEO:-python3}" -I "$D/mosaik.py" "$1" "$2" "$OLAH"
"${PY_GEO:-python3}" -I "$D/jala.py" "$OLAH" "$4" "$KELUAR"
"${PY_CV:-python3}" -I "$D/tekstur.py" dekat "$OLAH"
"${PY_CV:-python3}" -I "$D/tekstur.py" jauh "$OLAH"
"${PY_CV:-python3}" -I "$D/langit.py" "$3" "$OLAH" "$KELUAR"

# jumlah thread ikut menentukan hasil byte demi byte; 4 dan 3 di bawah adalah nilai saat aset sekarang dikemas
kemas() {  # nama rdo thread [opsi]
  "$TOKTX" --t2 $4 --encode uastc --uastc_quality 2 --uastc_rdo_l "$2" --zcmp 19 --threads "$3" --assign_oetf linear --assign_primaries none "$KELUAR/$1.ktx2" "$OLAH/$1.png"
}
for n in pano_normal pano_bahan; do kemas $n 1.5 4 --genmipmap; done
kemas pano_bayang 1.5 3 --genmipmap
for n in pagi senja mendung salju; do kemas $n 0.5 3; done
