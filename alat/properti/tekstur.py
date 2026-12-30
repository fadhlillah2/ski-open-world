# Menyusun lapisan tekstur properti menjadi dua larik KTX2 UASTC (512 x 512 x N).
# Pakai: python -I tekstur.py <folder unduhan> <folder keluar> <toktx>
# warna.ktx2: albedo linear dibagi rata-ratanya x 0,4 (disimpan sRGB), jadi warna vertex = warna rata-rata bahan.
# rinci.ktx2: normal x, normal y, kekasaran.
import pathlib
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image
from scipy import ndimage

SISI = 512
SKALA = 0.4
masuk, keluar = map(pathlib.Path, sys.argv[1:3])
toktx = sys.argv[3]

# (nama, kroma dipertahankan, kontras, kekuatan AO, kekuatan normal, kekasaran: (rata, kontras) atau None = asli)
LAPISAN = [
    ('blue_metal_plate', 0.15, 0.55, 0.5, 0.5, (0.42, 1.0)),
    ('baja', 0, 1, 0, 1, None),
    ('weathered_brown_planks', 0.75, 1, 0.8, 1, None),
    ('rough_wood', 0.6, 0.8, 0.8, 1, None),
    ('rustic_stone_wall_02', 0.6, 1, 1, 1, None),
    ('concrete_wall_008', 0.5, 1, 1, 1, None),
    ('fabric_leather_01', 0.2, 0.8, 0.8, 0.8, None),
    ('roof_slates_02', 0.6, 1, 1, 1, None),
    ('metal_plate', 0.15, 0.6, 0.8, 1, (0.5, 1.0)),
    ('box_profile_metal_sheet', 0.1, 0.7, 1, 1, (0.45, 0.8)),
    ('snow_02', 0.3, 1, 0.6, 1, (0.85, 0.3)),
]


def ke_linear(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def ke_srgb(a):
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - 0.055)


def kecil(a):
    return a.reshape(SISI, a.shape[0] // SISI, SISI, a.shape[1] // SISI, -1).mean((1, 3))


def baca(nama, peta):
    return np.asarray(Image.open(masuk / nama / f'{peta}.jpg').convert('RGB'), np.float32) / 255


def baja():
    # Seng celup panas: kristal samar, noda mengalir ke bawah.
    r = np.random.default_rng(4)
    p = r.random((420, 2)) * SISI
    y, x = np.mgrid[:SISI, :SISI]
    d = np.full((SISI, SISI), 1e9)
    id_ = np.zeros((SISI, SISI), int)
    for i, (a, b) in enumerate(p):
        dx = np.abs(x - a)
        dy = np.abs(y - b)
        e = np.minimum(dx, SISI - dx) ** 2 + np.minimum(dy, SISI - dy) ** 2
        m = e < d
        d[m] = e[m]
        id_[m] = i
    kristal = r.normal(0, 0.05, len(p))[id_]
    noda = ndimage.gaussian_filter(r.normal(0, 1, (SISI, SISI)), (40, 3), mode='wrap')
    awan = ndimage.gaussian_filter(r.normal(0, 1, (SISI, SISI)), 30, mode='wrap')
    noda, awan = noda / noda.std(), awan / awan.std()
    v = 1 + ndimage.gaussian_filter(kristal, 1, mode='wrap') + 0.05 * noda + 0.06 * awan
    kasar = np.clip(0.46 + 0.05 * awan + 0.6 * kristal, 0.2, 0.8)
    h = ndimage.gaussian_filter(r.normal(0, 1, (SISI, SISI)), 1.5, mode='wrap')
    gx, gy = np.gradient(h, axis=1), np.gradient(h, axis=0)
    return np.repeat(v[..., None], 3, 2), np.stack([0.5 - gx * 0.25, 0.5 + gy * 0.25, kasar], -1)


warna, rinci = [], []
for nama, kroma, kontras, ao, kuat, kasar in LAPISAN:
    if nama == 'baja':
        a, d = baja()
    else:
        w = ke_linear(baca(nama, 'warna'))
        arm = baca(nama, 'arm')
        w = kecil(w * (1 - ao + ao * arm[..., :1]))
        abu = w.mean(-1, keepdims=True)
        w = abu + (w - abu) * kroma
        a = w / w.mean((0, 1))
        a = np.clip(1 + (a - 1) * kontras, 0.02, None)
        n = kecil(baca(nama, 'normal'))[..., :2]
        n = 0.5 + (n - 0.5) * kuat
        k = kecil(arm)[..., 1]
        if kasar:
            k = kasar[0] + (k - k.mean()) * kasar[1]
        d = np.concatenate([n, np.clip(k, 0.05, 1)[..., None]], -1)
    warna.append(ke_srgb(np.clip(a * SKALA, 0, 1)))
    rinci.append(d)
    print(nama, 'jepit', float((a * SKALA > 1).mean()), 'kasar', float(d[..., 2].mean()))
for nama, isi, oetf in (('warna', warna, 'srgb'), ('rinci', rinci, 'linear')):
    with tempfile.TemporaryDirectory(dir='/var/tmp') as t:
        png = []
        for i, a in enumerate(isi):
            # Mip dirata-rata sendiri: penyaring toktx menjepit tepi, padahal ubinnya berulang.
            a = ke_linear(a) if oetf == 'srgb' else a
            while True:
                png.append(f'{t}/{i}_{a.shape[0]}.png')
                Image.fromarray((np.clip(ke_srgb(a) if oetf == 'srgb' else a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(png[-1])
                if a.shape[0] == 1:
                    break
                a = a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, -1).mean((1, 3))
        subprocess.run([toktx, '--t2', '--mipmap', '--levels', str(len(png) // len(isi)), '--layers', str(len(isi)), '--encode', 'uastc', '--uastc_quality', '2', '--uastc_rdo_l', '1.5', '--zcmp', '19', '--threads', '4', '--assign_oetf', oetf, '--assign_primaries', 'bt709' if oetf == 'srgb' else 'none', str(keluar / f'{nama}.ktx2'), *png], check=True)
