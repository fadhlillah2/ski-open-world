"""Membuat mip buatan sendiri (tutupan alfa dipertahankan, warna tepi dialirkan) lalu mengemas KTX2 UASTC.

Pakai: python -I ktx.py atlas|impostor DIR_MASUK DIR_KELUAR TOKTX
"""
import os
import subprocess
import sys
import tempfile
import numpy as np
from PIL import Image
from scipy import ndimage as nd


def alir(C, A, batas=.1):
    isi = A > batas
    if isi.all() or not isi.any():
        return C
    d, i = nd.distance_transform_edt(~isi, return_indices=True)
    # jauh dari siluet cukup satu warna rata supaya kompresinya kecil
    return np.where((d > 7)[..., None], C[isi].mean(0), C[i[0], i[1]])


def separuh(x):
    h, w = x.shape[0] // 2 * 2 or 1, x.shape[1] // 2 * 2 or 1
    if x.shape[0] == 1 or x.shape[1] == 1:
        return x[:max(1, x.shape[0] // 2), :max(1, x.shape[1] // 2)]
    return x[:h, :w].reshape(h // 2, 2, w // 2, 2, -1).mean((1, 3))


def jaga_tutupan(A, target, ambang=.5):
    """Skala alfa supaya bagian teksel di atas ambang sama dengan tutupan aslinya."""
    if target <= 0 or target > .999 or A.max() <= 0:
        return A
    lo, hi = .2, 12.0
    for _ in range(24):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if (A * m > ambang).mean() < target else (lo, m)
    return np.clip(A * hi, 0, 1)


def rantai(warna, data, petak, jaga=True):
    """petak: daftar (x, y, w, h) piksel level 0; tutupan dijaga per petak bila jaga (alfa berambang),
    selain itu alfa = tutupan rata-rata yang dikuatkan supaya badan tajuk padat dan hanya tepinya tembus."""
    lin = lambda c: np.power(c, 2.2)
    C, A = lin(warna[..., :3]), warna[..., 3]
    kel = []
    target = {p: A[p[1]:p[1] + p[3], p[0]:p[0] + p[2]].mean() for p in petak}
    # ambang salju (kanal 2) dibiarkan apa adanya: di luar siluet nilainya memang harus rendah
    amb = data[..., 2:3]
    C = alir(C, A); D = alir(data, A)
    lv = 0
    while True:
        B = A.copy() if jaga else np.clip(A * 1.7, 0, 1)
        for p in petak if jaga else ():
            x, y, w, h = (q >> lv for q in p)
            if w >= 2 and h >= 2:
                s = np.s_[y:y + h, x:x + w]
                B[s] = jaga_tutupan(A[s], target[p])
        kel.append((np.concatenate([np.power(C, 1 / 2.2), B[..., None]], -1), np.concatenate([D[..., :2], amb, D[..., 3:]], -1)))
        if max(A.shape) == 1:
            return kel
        # rata-rata berbobot alfa
        bobot = A[..., None] + 1e-3
        Ab = separuh(bobot)
        C, D = separuh(C * bobot) / Ab, separuh(D * bobot) / Ab
        A, amb = separuh(A[..., None])[..., 0], separuh(amb)
        lv += 1


def tulis(lapisan, keluar, toktx, srgb, rdo=2):
    """lapisan: daftar rantai mip (daftar array RGBA 0..1)."""
    with tempfile.TemporaryDirectory(dir='/var/tmp') as t:
        nama = []
        for i, mip in enumerate(lapisan):
            for j, im in enumerate(mip):
                n = f'{t}/{i}_{j}.png'
                Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)).save(n)
                nama.append(n)
        # CEPAT=1: mutu rendah tanpa RDO untuk coba-coba
        mutu = ['--uastc_quality', '0', '--zcmp', '3'] if os.environ.get('CEPAT') else ['--uastc_quality', '2', '--uastc_rdo_l', str(rdo), '--zcmp', '19']
        perintah = [toktx, '--t2', '--mipmap', '--levels', str(len(lapisan[0])), '--encode', 'uastc', *mutu, '--threads', '6', '--assign_oetf', 'srgb' if srgb else 'linear', '--assign_primaries', 'bt709' if srgb else 'none']
        if len(lapisan) > 1:
            perintah += ['--layers', str(len(lapisan))]
        subprocess.run([*perintah, keluar, *nama], check=True)
    print(keluar, os.path.getsize(keluar))


if __name__ == '__main__':
    mode, masuk, keluar, toktx = sys.argv[1:5]
    keluar = os.path.abspath(keluar)
    if mode == 'atlas':
        w = np.asarray(Image.open(f'{masuk}/atlas_warna.png'), np.float32) / 255
        d = np.asarray(Image.open(f'{masuk}/atlas_data.png'), np.float32) / 255
        petak = [(0, 0, 256, 2048)] + [(x, y, 448, 1024) for x, y in ((256, 0), (704, 0), (1152, 0), (1600, 0), (256, 1024), (704, 1024))] + \
                [(x, y, 224, 512) for x, y in ((1152, 1024), (1376, 1024), (1152, 1536), (1376, 1536), (1600, 1536), (1824, 1536))] + [(1600, 1024, 448, 512)]
        d = d.copy()
        # ambang salju diratakan per petak: nilai kadar = bagian daun yang tertutup salju
        for x, y, pw, ph in petak:
            s = np.s_[y:y + ph, x:x + pw]
            h, isi = d[s][..., 2], w[s][..., 3] > .5
            q = np.quantile(h[isi], np.linspace(0, 1, 65)) + np.arange(65) * 1e-6
            d[s][..., 2] = np.interp(h, q, np.linspace(0, 1, 65)) * np.clip(h / max(q[1], 1e-3), 0, 1)
        r = rantai(w, d, petak)
        tulis([[a for a, _ in r]], f'{keluar}/atlas_warna.ktx2', toktx, True)
        tulis([[b for _, b in r]], f'{keluar}/atlas_data.ktx2', toktx, False)
    else:
        petak = [(k * 128, y, 128, h) for k in range(8) for y, h in ((0, 384), (384, 384), (768, 256))]
        W, D = [], []
        v = 0
        while os.path.exists(f'{masuk}/impostor_{v}_warna.raw'):
            baca = lambda n: np.fromfile(f'{masuk}/impostor_{v}_{n}.raw', np.uint8).reshape(1024, 1024, 4).astype(np.float32) / 255
            w, d = baca('warna'), baca('data')
            d = alir(d, w[..., 3])
            r = rantai(w, d, petak, False)
            W.append([a for a, _ in r]); D.append([b for _, b in r][1:])  # data separuh resolusi: normal dan teduh lebih halus dari siluet
            v += 1
        tulis(W, f'{keluar}/impostor_warna.ktx2', toktx, True, 5)
        tulis(D, f'{keluar}/impostor_data.ktx2', toktx, False, 6)
