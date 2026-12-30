#!/bin/bash
# Menjalankan job berat sesudah memorinya muat: alat/berat.sh <MB puncak> -- perintah [argumen ...]
# Beberapa job boleh bersamaan (aturan di alat/pesanan.py). Jangan dibungkus flock: akan menunggu selamanya.
exec python3 -I "$(dirname "$(readlink -f "$0")")/pesanan.py" "$@"
