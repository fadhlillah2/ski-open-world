# Mengunduh tekstur CC0 Poly Haven (1k) untuk properti. Pakai: python3 -I unduh.py <folder-keluar>
import json
import pathlib
import sys
import urllib.request

NAMA = ['blue_metal_plate', 'weathered_brown_planks', 'rough_wood', 'rustic_stone_wall_02', 'concrete_wall_008',
        'fabric_leather_01', 'roof_slates_02', 'metal_plate', 'box_profile_metal_sheet', 'snow_02']
PETA = {'warna': 'Diffuse', 'normal': 'nor_gl', 'arm': 'arm'}


def ambil(url):
    minta = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    return urllib.request.urlopen(minta, timeout=60).read()


keluar = pathlib.Path(sys.argv[1])
for nama in NAMA:
    folder = keluar / nama
    folder.mkdir(parents=True, exist_ok=True)
    berkas = json.loads(ambil(f'https://api.polyhaven.com/files/{nama}'))
    info = json.loads(ambil(f'https://api.polyhaven.com/info/{nama}'))
    for tujuan, kunci in PETA.items():
        if kunci not in berkas:
            print(nama, 'tanpa', kunci, list(berkas))
            continue
        (folder / f'{tujuan}.jpg').write_bytes(ambil(berkas[kunci]['1k']['jpg']['url']))
    print(nama, info.get('dimensions'), info.get('authors'))
