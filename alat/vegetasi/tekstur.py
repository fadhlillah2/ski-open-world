"""Tekstur alam berulang: data (normal x, normal y OpenGL, tinggi, sifat) dan warna untuk batu serta tanah.

Pakai: python -I tekstur.py DIR_UNDUH DIR_KELUAR TOKTX
Sifat (alfa) = kehalusan untuk salju (0 kasar .. 1 licin mengilap) dan teduh celah untuk batu/tanah.
"""
import json
import os
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ktx import separuh, tulis

Image.MAX_IMAGE_PIXELS = None
N = 1024
FX, FY = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)


def derau(benih, pangkat, rendah=1, tinggi=N, rentang=(1, 1)):
    """Derau berulang berspektrum f^-pangkat pada pita frekuensi (siklus per petak); rentang (rx, ry): rx > ry memanjang ke u."""
    a = np.random.default_rng(benih)
    f = np.hypot(FX * rentang[0], FY * rentang[1])
    f[0, 0] = 1
    s = f ** -pangkat * (f >= rendah) * (f <= tinggi)
    s[0, 0] = 0
    x = np.fft.ifft2(np.fft.fft2(a.standard_normal((N, N))) * s).real
    return x / x.std()


halus = lambda x, s: nd.gaussian_filter(x, s, mode='wrap')
S = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def normal(h, petak):
    """Normal OpenGL dari tinggi (meter) pada petak berukuran `petak` meter; +y = atas gambar."""
    d = petak / N
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * d)
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * d)
    n = np.stack([-gx, gy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def segar():
    """Salju segar: gelombang lembut, butir halus, sedikit cekungan jatuhan."""
    p = 4.0
    h = derau(1, 2.2, 1, 14) * .012 + derau(2, 1.6, 8, 90) * .0022 + derau(3, .6, 90, 420) * .00055
    lub = derau(4, .3, 30, 60)
    h -= S(2.4, 3.4, lub) * .008
    return h, p, .15 + .06 * derau(5, 1, 2, 30)


def giling():
    """Corduroy: alur sisir tiller 2,5 cm sepanjang v, puncaknya rapuh dan sebagian rontok."""
    p = 2.0
    y, x = np.mgrid[0:N, 0:N] / N
    geser = derau(11, 2, 1, 6) * .0012 + derau(12, 1.4, 6, 40, (.4, 1)) * .0004
    f = (x + geser) * 80
    seg = np.abs((f % 1) * 2 - 1)
    nomor = np.floor(f).astype(int) % 80
    a = np.random.default_rng(13)
    tinggi = 1 + .16 * a.standard_normal(80)[nomor]
    rusak = S(.9, 2.2, derau(14, 1.2, 4, 60, (.35, 1)))
    alur = (.5 - .5 * np.cos(np.pi * np.clip(seg * 1.12, 0, 1))) * tinggi * (1 - .75 * rusak)
    h = alur * .0068 + derau(15, .7, 60, 480) * (.0007 + .0014 * rusak) + derau(16, 1.8, 1, 10) * .0035
    return h, p, .22 + .05 * derau(17, 1, 2, 30) - .12 * rusak + .1 * seg


def es():
    """Salju keras tergores: permukaan licin dengan goresan tepi ski searah v dan sisa butir di celahnya."""
    p = 4.0
    h = derau(21, 2.2, 1, 10) * .004 + derau(22, 1.2, 10, 80, (.3, 1)) * .0009
    a = np.random.default_rng(23)
    g = np.zeros((N, N), np.float32)
    for _ in range(150):
        x, y = a.uniform(0, N), a.uniform(0, N)
        ar, pj, lk = a.normal(0, .16), int(a.uniform(80, 620)), a.normal(0, .0009)
        w, k = a.choice([1, 1, 2, 4]), a.uniform(.3, 1)
        for i in range(pj):
            x += np.sin(ar); y += np.cos(ar); ar += lk
            ix, iy = int(x) % N, int(y) % N
            q = k * min(1, 6 * i / pj, 6 * (pj - i) / pj)
            for o in range(-w, w + 1):
                j = (ix + o) % N
                g[iy, j] = max(g[iy, j], q * (1 - abs(o) / (w + 1)))
    g = halus(g, .8)
    lapis = S(.3, 1.3, derau(24, 1.6, 2, 24, (.4, 1)))
    h += -g * .0045 + halus(g, 2.5) * .003 + lapis * (.004 + derau(25, .7, 50, 400) * .0009)
    return h, p, np.clip(.82 - lapis * .6 - g * .35 + .05 * derau(26, 1, 4, 60), 0, 1)


def angin():
    """Sastrugi: punggungan memanjang u yang curam di sisi hulu, dari derau yang dilengkungkan."""
    p = 8.0
    d = derau(31, 1.7, 2, 40, (1, .35)) + .5 * derau(32, 1.5, 6, 90, (1, .4))
    # tajamkan muka: geser fase menurut tinggi (melengkung ke hilir)
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    for _ in range(3):
        d = nd.map_coordinates(d, [y + 4 * np.clip(halus(d, 3), -1.5, 2), x], order=1, mode='wrap')
    t = np.tanh(d * .9)
    h = t * .022 + S(.1, .9, t) * .014 + derau(33, 1.1, 40, 300, (1, .5)) * .0009 + derau(34, 2.2, 1, 5) * .02
    return h, p, .38 + .2 * t * .5 + .04 * derau(35, 1, 4, 60)


def jejak():
    """Salju lintasan yang sudah dilewati banyak ski: pasangan alur bersilang, bibir salju, dan gumpal."""
    p = 8.0
    a = np.random.default_rng(41)
    d = p / N
    h = derau(42, 1.9, 2, 30) * .010
    y, x = np.mgrid[0:N, 0:N]
    d1 = derau(47, 1, 10, 90)

    def busur(ar, R, setengah):
        """Jarak bertanda ke busur lewat titik acak (membungkus petak) dan pudarnya ke ujung."""
        px, py = a.uniform(0, N), a.uniform(0, N)
        nx, ny = np.cos(ar), -np.sin(ar)
        r0, k0 = np.full((N, N), 1e9), np.zeros((N, N))
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                cx, cy = px + ox + nx * R / d, py + oy + ny * R / d
                r = np.hypot(x - cx, y - cy) * d - abs(R)
                k = 1 - S(setengah * .45, setengah, np.hypot(x - px - ox, y - py - oy) * d)
                dekat = (k > 0) & (np.abs(r) < np.abs(r0))
                r0, k0 = np.where(dekat, r, r0), np.where(dekat, k, k0)
        return r0 * np.sign(R), k0
    for i in range(64):
        ar = a.normal(0, .5)
        R = a.choice([-1, 1]) * a.uniform(6, 22)
        if i % 5 == 0:
            # belokan menyamping: pita terkikis dengan tumpukan salju di sisi luar
            r, k = busur(ar, R, a.uniform(1.6, 3.2))
            w = a.uniform(.22, .45)
            pita = (1 - S(w * .55, w, np.abs(r))) * k
            tumpuk = np.exp(-((r + w * 1.1) / .11) ** 2) * k * (1 + .5 * derau(400 + i, 1, 12, 60))
            h = h * (1 - .8 * pita) + pita * (-.010 + .0025 * np.sin(r * 2 * np.pi / .045 + 3 * r)) + tumpuk * a.uniform(.010, .028)
            continue
        dalam, jarak = a.uniform(.004, .017), a.uniform(.11, .32)
        r0, k = busur(ar, R, a.uniform(2.2, 3.9))
        segar_ = (i / 64) ** .5
        for o in (-jarak, jarak):
            r = r0 - o
            w = a.uniform(.035, .06)
            alur = (1 - S(w * .35, w * 1.25, np.abs(r))) * k
            bibir = np.exp(-((r + w * 1.5) / (w * .7)) ** 2) * k * (1 + .4 * d1)
            h = h * (1 - alur * .7) + (alur * -dalam + bibir * dalam * .8) * segar_
    gumpal = S(1.3, 2.6, derau(43, .5, 40, 130)) * S(-.3, .8, derau(44, 1.5, 3, 18))
    h = halus(h, 1.2) + gumpal * .014 + derau(45, .8, 60, 420) * .0011
    return h, p, .28 + .08 * derau(46, 1, 3, 40)


def dari_foto(dir_, nama, ukuran_px, res):
    n = np.asarray(Image.open(f'{dir_}/{nama}/{nama}_nor_gl_{res}.jpg').convert('RGB').resize((ukuran_px,) * 2, Image.LANCZOS), np.float32) / 127.5 - 1
    d = Image.open(f'{dir_}/{nama}/{nama}_disp_{res}.png')
    d = np.asarray(d, np.float32)
    d = d[..., 0] if d.ndim == 3 else d
    d = np.asarray(Image.fromarray(d).resize((ukuran_px,) * 2, Image.LANCZOS))
    d = (d - np.percentile(d, .5)) / (np.percentile(d, 99.5) - np.percentile(d, .5))
    c = np.asarray(Image.open(f'{dir_}/{nama}/{nama}_diff_{res}.jpg').convert('RGB').resize((ukuran_px,) * 2, Image.LANCZOS), np.float32) / 255
    ao = f'{dir_}/{nama}/{nama}_ao_{res}.jpg'
    ao = np.asarray(Image.open(ao).convert('L').resize((ukuran_px,) * 2, Image.LANCZOS), np.float32) / 255 if os.path.exists(ao) else np.ones_like(d)
    return n[..., :2], np.clip(d, 0, 1), c, ao


def mip(x):
    k = [x]
    while k[-1].shape[0] > 1:
        k.append(separuh(k[-1]))
    return k


def utama(dir_, keluar, toktx):
    meta = {}
    for nama, f in dict(salju_segar=segar, salju_giling=giling, salju_es=es, salju_angin=angin, salju_jejak=jejak).items():
        h, p, s = f()
        n = normal(h, p)
        lo, hi = np.percentile(h, .05), np.percentile(h, 99.95)
        data = np.stack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, np.clip((h - lo) / (hi - lo), 0, 1), np.clip(s, 0, 1)], -1).astype(np.float32)
        tulis([mip(data)], f'{keluar}/{nama}.ktx2', toktx, False, 4)
        meta[nama] = dict(meter=p, amplitudo=round(float(hi - lo), 4), data=f'{nama}.ktx2')
    for nama, asal, res, p, amp in (('batu_tebing', 'marble_cliff_05', '2k', 4.0, .35), ('tanah_rumput', 'withered_grass', '1k', 2.0, .04)):
        n, h, c, ao = dari_foto(dir_, asal, N if nama == 'batu_tebing' else N // 2, res)
        if nama == 'batu_tebing':
            abu = c.mean(-1, keepdims=True)
            c = (abu * .7 + c * .3) * .82
        data = np.stack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, h, ao], -1)
        tulis([mip(data)], f'{keluar}/{nama}_data.ktx2', toktx, False, 4)
        w = [np.concatenate([m ** (1 / 2.2), np.ones(m.shape[:2] + (1,))], -1) for m in mip(np.maximum(c, 0) ** 2.2)]
        tulis([w], f'{keluar}/{nama}_warna.ktx2', toktx, True, 4)
        meta[nama] = dict(meter=p, amplitudo=amp, data=f'{nama}_data.ktx2', warna=f'{nama}_warna.ktx2')
    # derau kerlip: arah muka kristal acak (rg), kekuatan (b), derau biru kasar (a); tak dikompres karena tiap teksel berdiri sendiri
    a = np.random.default_rng(77)
    n = 256
    ar, r = a.uniform(0, 2 * np.pi, (n, n)), np.sqrt(a.random((n, n)))
    biru = a.random((n, n))
    for _ in range(12):
        biru = biru - nd.gaussian_filter(biru, 1.3, mode='wrap')
        biru = biru.ravel().argsort().argsort().reshape(n, n) / (n * n)
    k = np.stack([np.cos(ar) * r * .5 + .5, np.sin(ar) * r * .5 + .5, a.random((n, n)) ** 3, biru], -1)
    Image.fromarray((k * 255 + .5).astype(np.uint8)).save(f'{keluar}/derau_kerlip.png', optimize=True)
    meta['derau_kerlip'] = dict(meter=.5, data='derau_kerlip.png')
    json.dump(meta, open(f'{keluar}/tekstur.json', 'w'), indent=1)


if __name__ == '__main__':
    utama(*sys.argv[1:4])
