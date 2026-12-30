#!/bin/sh
# Menyusun situs statis dari public/ (tanpa halaman uji) dan three. Pakai: alat/situs.sh <folder keluaran, belum ada atau kosong>
set -e
[ $# -eq 1 ] || { echo 'Pakai: alat/situs.sh <folder keluaran>' >&2; exit 2; }
mkdir -p "$1"
[ -z "$(ls -A "$1")" ] || { echo "$1 tidak kosong" >&2; exit 1; }
KELUAR=$(cd "$1" && pwd)
cd "$(dirname "$(readlink -f "$0")")/.."
T=node_modules/three
mkdir -p "$KELUAR/three/build" "$KELUAR/three/examples"
for f in public/*; do
  [ "$f" = public/uji ] || cp -R "$f" "$KELUAR/"
done
cp "$T/build/three.module.js" "$T/build/three.core.js" "$KELUAR/three/build/"
cp -R "$T/examples/jsm" "$KELUAR/three/examples/"
cp "$T/LICENSE" "$KELUAR/three/"
