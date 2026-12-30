"""Memanggang atlas ranting 2048x2048 dari kartu ranting CC0 Poly Haven (fir_tree_01).

Pakai: python -I ranting.py DIR_UNDUH DIR_KELUAR
Keluaran: atlas_warna.png (rgb jarum + alfa) dan atlas_data.png (normal x, normal y, ambang salju, teduh).
Salju menutup teksel saat ambang > 1 - kadar, jadi kadar salju tetap bisa diatur di shader.
"""
import sys
import numpy as np
from numba import njit
from PIL import Image
from scipy import ndimage as nd

Image.MAX_IMAGE_PIXELS = None
LEBIH = 4                      # supersampling
MPX = 2.4 / 1024 / LEBIH       # meter per piksel panggang
SUMBER_PXM = 3400              # piksel per meter di atlas sumber
UKURAN = 2048

# kotak ranting di atlas sumber: x0, x1, y0, y1, pangkal x, pangkal y
POTONG = {
    'besar': (622, 1324, 815, 1592, 988, 1585),
    'garpu': (1295, 1965, 922, 1704, 1610, 1697),
    'tiga': (1332, 1925, 78, 759, 1655, 752),
    'silang': (383, 882, 91, 642, 627, 636),
    'ujung': (1099, 1210, 198, 472, 1143, 466),
    'kecil': (1006, 1296, 528, 823, 1105, 815),
}


@njit(cache=True)
def tempel(rgb, alfa, nrm, z, srgb, salfa, snrm, bx, by, px, py, sudut, skala, z0, angkat, terang, cermin):
    """Menempel satu potongan ranting (pangkal bx,by) di px,py; sudut 0 = arah +y kanvas (ke ujung)."""
    H, W = z.shape
    h, w = salfa.shape
    c, s = np.cos(sudut), np.sin(sudut)
    r = max(h, w) * 1.05 * skala
    for y in range(max(0, int(py - r)), min(H, int(py + r))):
        for x in range(max(0, int(px - r)), min(W, int(px + r))):
            dx, dy = (x - px) / skala, (y - py) / skala
            u = (c * dx - s * dy) * cermin
            v = s * dx + c * dy
            sx, sy = bx + u, by - v
            ix, iy = int(sx), int(sy)
            if ix < 0 or iy < 0 or ix >= w - 1 or iy >= h - 1 or salfa[iy, ix] < 0.5:
                continue
            zz = z0 + angkat * v + 0.0006 * (salfa[iy, ix])
            if zz <= z[y, x]:
                continue
            z[y, x] = zz
            alfa[y, x] = 1
            for k in range(3):
                rgb[y, x, k] = srgb[iy, ix, k] * terang
            nx, ny = snrm[iy, ix, 0] * cermin, snrm[iy, ix, 1]
            nrm[y, x, 0] = c * nx + s * ny
            nrm[y, x, 1] = -s * nx + c * ny


@njit(cache=True)
def garis(rgb, alfa, nrm, z, x0, y0, x1, y1, r0, r1, z0, z1, warna):
    H, W = z.shape
    dx, dy = x1 - x0, y1 - y0
    L2 = dx * dx + dy * dy + 1e-9
    R = max(r0, r1) + 1
    L = np.sqrt(L2)
    for y in range(max(0, int(min(y0, y1) - R)), min(H, int(max(y0, y1) + R) + 1)):
        for x in range(max(0, int(min(x0, x1) - R)), min(W, int(max(x0, x1) + R) + 1)):
            t = min(1.0, max(0.0, ((x - x0) * dx + (y - y0) * dy) / L2))
            ex, ey = x - x0 - t * dx, y - y0 - t * dy
            d = np.sqrt(ex * ex + ey * ey)
            r = r0 + (r1 - r0) * t
            if d > r:
                continue
            zz = z0 + (z1 - z0) * t + np.sqrt(r * r - d * d) * 0.0006
            if zz <= z[y, x]:
                continue
            z[y, x] = zz
            alfa[y, x] = 1
            serat = 0.75 + 0.5 * abs(np.sin(x * 12.9898 + (y // 7) * 78.233) * 43758.5453 % 1)
            for k in range(3):
                rgb[y, x, k] = warna[k] * serat
            nrm[y, x, 0], nrm[y, x, 1] = ex / r * 0.8, ey / r * 0.8


class Kanvas:
    def __init__(self, w, h, acak):
        self.W, self.H = w * LEBIH, h * LEBIH
        self.rgb = np.zeros((self.H, self.W, 3), np.float32)
        self.alfa = np.zeros((self.H, self.W), np.float32)
        self.nrm = np.zeros((self.H, self.W, 2), np.float32)
        self.z = np.full((self.H, self.W), -9, np.float32)
        self.acak = acak

    # koordinat meter: x dari tengah, y dari pangkal pelepah
    def px(self, x, y):
        return self.W / 2 + x / MPX, y / MPX + 6 * LEBIH

    def ranting(self, nama, x, y, sudut, skala, z0, angkat=0.0, terang=1.0):
        s, a, n, bx, by = SUMBER[nama]
        px, py = self.px(x, y)
        tempel(self.rgb, self.alfa, self.nrm, self.z, s, a, n, bx, by, px, py, sudut, skala / (SUMBER_PXM * MPX), z0,
               angkat / SUMBER_PXM, terang, 1.0 if self.acak.random() < .5 else -1.0)

    def batang(self, x0, y0, x1, y1, r0, r1, z0=0.0, z1=0.0, warna=(.20, .165, .13)):
        a, b = self.px(x0, y0), self.px(x1, y1)
        garis(self.rgb, self.alfa, self.nrm, self.z, *a, *b, max(r0 / MPX, .8), max(r1 / MPX, .8), z0, z1,
              np.array(warna, np.float32))


SUMBER = {}


def muat_sumber(dir_):
    d = f'{dir_}/fir_tree_01/fir_tree_01_twig_'
    rgb = np.asarray(Image.open(d + 'diff_2k.jpg').convert('RGB'), np.float32) / 255
    alfa = np.asarray(Image.open(d + 'alpha_2k.jpg').convert('L'), np.float32) / 255
    nrm = np.asarray(Image.open(d + 'nor_gl_2k.jpg').convert('RGB'), np.float32) / 127.5 - 1
    for nama, (x0, x1, y0, y1, bx, by) in POTONG.items():
        s = np.s_[y0:y1, x0:x1]
        SUMBER[nama] = (rgb[s].copy(), alfa[s].copy(), nrm[s][..., :2].copy(), bx - x0, by - y0)


def lengan(k, x, y, arah, panjang, z0, jarum, terang, rapat=1.0, lentur=0.0):
    """Ranting sekunder: batang tipis berjarum dengan ranting sumber yang saling menindih di dua sisi."""
    a = k.acak
    sisa, langkah = panjang, .055 / rapat
    while sisa > 0:
        d = min(langkah, sisa)
        nx, ny = x + np.sin(arah) * d, y + np.cos(arah) * d
        k.batang(x, y, nx, ny, .0032 * (.4 + sisa / panjang), .003 * (.3 + sisa / panjang), z0, z0)
        if jarum:
            t = terang * a.uniform(.8, 1.12)
            k.ranting('ujung', x, y, arah + a.normal(0, .12), a.uniform(.9, 1.2), z0 + .004, .0, t)
            s = min(1.0, .5 + sisa * 1.5)
            for sisi in (-1, 1):
                if a.random() < .8:
                    nama = a.choice(['tiga', 'silang', 'kecil', 'garpu'], p=[.3, .3, .2, .2])
                    k.ranting(nama, nx, ny, arah + sisi * a.uniform(.45, .85), s * a.uniform(.5, .85), z0 + a.uniform(-.014, .002), .02, t * .9)
        x, y = nx, ny
        sisa -= d
        arah += lentur * d + a.normal(0, .05)
    if jarum:
        k.ranting(a.choice(['besar', 'garpu', 'tiga']), x - np.sin(arah) * .05, y - np.cos(arah) * .05, arah,
                  a.uniform(.65, .9), z0 + .012, .0, terang * 1.06)


def pelepah(k, L, W, sudut, jarak, kosong=.05, bentuk=.42, jarum=True, rapat=1.0, lentur=-.5, pangkal=.12):
    """Satu dahan: batang tengah dengan ranting sekunder bergantian kiri-kanan."""
    a = k.acak
    x, y, arah, sisi = 0.0, 0.0, 0.0, 1
    while y < L - .12:
        d = jarak * a.uniform(.7, 1.3) * (.75 + .5 * (1 - y / L))
        arah = arah * .8 + a.normal(0, .035)
        nx, ny = x + np.sin(arah) * d, y + np.cos(arah) * d
        r = .0075 * (1 - y / L) + .002
        k.batang(x, y, nx, ny, r, r * .95, .01, .01)
        if jarum and y > L * .12:
            for _ in range(2):
                k.ranting('ujung', x, y, arah + a.normal(0, .4), a.uniform(.8, 1.2), .014, .02, a.uniform(.8, 1.1))
        x, y = nx, ny
        t = y / L
        lebar = np.interp(t, [0, pangkal, bentuk, 1], [.25, .55, 1, .42]) * W
        if a.random() > kosong:
            ar = arah + sisi * (sudut * np.interp(t, [0, 1], [1.12, .72]) + a.normal(0, .09))
            panjang = lebar / max(.45, np.sin(abs(ar - arah))) * a.uniform(.72, 1.06)
            terang = a.uniform(.82, 1.12) * np.interp(t, [0, .5, 1], [.8, 1, 1.12])
            lengan(k, x, y, ar, max(.05, panjang - .1), a.uniform(-.02, .02), jarum, terang, rapat, lentur * sisi)
        sisi = -sisi
    lengan(k, x, y, arah, .1, .02, jarum, 1.1, rapat)


def gundul(k, L, W, jarak, kuncup, tegak=.9, mati=False):
    """Dahan larch atau dahan mati: ranting telanjang bertunas pendek."""
    a = k.acak
    warna = (.36, .31, .27) if mati else (.45, .36, .25)

    def cabang(x, y, ar, pj, r, dalam):
        n = max(2, int(pj / (.032 if kuncup else .05)))
        for i in range(n):
            d = pj / n
            ar += a.normal(0, .07 if dalam else .03)
            nx, ny = x + np.sin(ar) * d, y + np.cos(ar) * d
            rr = r * (1 - .75 * i / n)
            k.batang(x, y, nx, ny, rr, rr * .93, .01 - dalam * .004, .01 - dalam * .004, warna)
            x, y = nx, ny
            t = (i + 1) / n
            if kuncup and dalam and a.random() < .8:
                s = a.choice([-1, 1])
                k.batang(x, y, x + s * .009, y + .004, .0035, .003, .012, .012, (.33, .24, .15))
            if dalam < 2 and a.random() < (min(1, d / jarak) if dalam == 0 else .5):
                s = a.choice([-1, 1])
                lb = W * np.interp(t, [0, .35, 1], [.6, 1, .2]) if dalam == 0 else pj * .4 * (1.1 - t)
                cabang(x, y, ar + s * a.uniform(tegak * .7, tegak * 1.2), lb * a.uniform(.4, 1.1), rr * .5, dalam + 1)
    cabang(0, 0, 0, L, .012, 0)


def semak(k, L, W):
    """Rumput mati dan ranting perdu yang menyembul dari salju."""
    a = k.acak
    for _ in range(70):
        x, y, ar = a.normal(0, W * .22), 0, a.normal(0, .22)
        pj, lk = L * a.uniform(.35, .95), a.normal(0, 1.6)
        w = np.array([.52, .42, .26]) * a.uniform(.6, 1.15)
        z = a.uniform(0, .02)
        for i in range(12):
            d = pj / 12
            nx, ny = x + np.sin(ar) * d, y + np.cos(ar) * d
            k.batang(x, y, nx, ny, .0022 * (1.1 - i / 12), .0022 * (1 - i / 12), z, z, tuple(w))
            x, y = nx, ny
            ar += lk * d
        if a.random() < .35:
            for i in range(8):
                k.batang(x, y - .008 * i, x + a.choice([-1, 1]) * .008, y - .008 * i + .012, .0022, .0015, z, z, tuple(w * .8))


def selesai(k, salju=1.0):
    """Ambang salju, teduh, dan normal; lalu turunkan ke resolusi atlas."""
    a = k.acak
    al = k.alfa
    z = np.where(al > 0, k.z, -.03)
    halus = lambda x, m: nd.gaussian_filter(x, m / MPX / 1.0, mode='constant')
    kecil = al[::2, ::2]
    zk = z[::2, ::2].copy()
    H2 = lambda x, m: nd.gaussian_filter(x, m / MPX / 2, mode='constant')
    rapat = H2(kecil, .011)
    rapat2 = H2(kecil, .035)
    der = a.standard_normal(kecil.shape).astype(np.float32)
    d1, d2 = H2(der, .014), H2(der, .11)
    d1 /= d1.std(); d2 /= d2.std()
    h = .02 + .58 * rapat + .14 * rapat2 + .035 * d1 + .15 * d2 + 7 * (H2(zk * kecil, .007) / np.maximum(rapat, .1) - H2(zk * kecil, .035) / np.maximum(rapat2, .1)) * rapat
    h = np.clip(h * salju, 0, 1) * np.clip((rapat - .12) * 8, 0, 1)
    teduh = np.clip(1 - (H2(zk * kecil, .02) / np.maximum(rapat2, .05) - zk) * 22, .25, 1) * (1 - .35 * rapat2)
    hh = H2(h, .006)
    gy, gx = np.gradient(hh)
    g = .0065 / MPX
    sn = np.stack([-gx * g, -gy * g], -1)
    besar = lambda x: np.repeat(np.repeat(x, 2, 0), 2, 1)[:k.H, :k.W]
    camp = besar(np.clip((h - .35) * 3, 0, 1))[..., None]
    n = k.nrm * (al[..., None] > 0) * (1 - camp * .8) + besar(np.clip(sn, -.8, .8)) * np.maximum(camp, 1 - al[..., None])

    def turun(x):
        s = x.shape
        return x.reshape(s[0] // LEBIH, LEBIH, s[1] // LEBIH, LEBIH, -1).mean((1, 3))
    A = turun(al)
    # rata-rata berbobot alfa supaya tepi tak memungut warna kosong
    C = turun(k.rgb * al[..., None]) / np.maximum(A, 1e-4)
    N = turun(n)
    Hh = turun(besar(h))
    T = turun(besar(teduh + (np.clip(.62 + .5 * H2(h, .012), 0, 1) - teduh) * np.clip((h - .3) * 3, 0, 1)))
    return C, A[..., 0], N, Hh[..., 0], T[..., 0]


def alir(C, A):
    """Mengisi warna teksel kosong dari tetangga berisi supaya mip tidak bertepi putih/hitam."""
    isi = A > .12
    if isi.all() or not isi.any():
        return C
    idx = nd.distance_transform_edt(~isi, return_distances=False, return_indices=True)
    keluar = C[idx[0], idx[1]]
    lembut = np.stack([nd.gaussian_filter(keluar[..., i], 3) for i in range(3)], -1)
    return np.where(isi[..., None], C, lembut)


def kulit(dir_):
    """Kulit pohon untuk lajur 256 px yang berulang ke arah v dan u."""
    c = Image.open(f'{dir_}/bark_brown_02/bark_brown_02_diff_1k.jpg').convert('RGB')
    n = Image.open(f'{dir_}/bark_brown_02/bark_brown_02_nor_gl_1k.jpg').convert('RGB')
    d = Image.open(f'{dir_}/bark_brown_02/bark_brown_02_ao_1k.jpg').convert('L')
    u = lambda im: np.tile(np.asarray(im.resize((256, 1024), Image.LANCZOS), np.float32) / 255, (2, 1) + (1,) * (im.mode == 'RGB'))
    c, n, d = u(c), u(n) * 2 - 1, u(d)
    abu = c.mean(-1, keepdims=True)
    c = (abu * .55 + c * .45) * np.array([1.04, 1.0, .97])
    return c, n[..., :2], d


def utama(dir_, keluar):
    muat_sumber(dir_)
    warna = np.zeros((UKURAN, UKURAN, 4), np.float32)
    data = np.zeros((UKURAN, UKURAN, 4), np.float32)
    data[..., :2] = .5
    data[..., 3] = 1
    c, n, d = kulit(dir_)
    warna[:, :256, :3], warna[:, :256, 3] = c, 1
    lum = c.mean(-1)
    data[:, :256, :2] = n * .5 + .5
    data[:, :256, 2] = np.clip(.35 + (lum - lum.mean()) * 1.5, 0, 1)
    data[:, :256, 3] = d
    R = lambda s: np.random.default_rng(s)
    tugas = [
        # x, y, w, h, benih, isi
        (256, 0, 448, 1024, 11, lambda k: pelepah(k, 2.14, .46, 1.0, .062)),
        (704, 0, 448, 1024, 12, lambda k: pelepah(k, 2.14, .47, 1.12, .075, kosong=.14, bentuk=.5, lentur=-.9)),
        (1152, 0, 448, 1024, 13, lambda k: pelepah(k, 2.14, .47, .82, .05, bentuk=.36, rapat=1.15, lentur=-.2)),
        (1600, 0, 448, 1024, 14, lambda k: gundul(k, 2.3, .55, .03, True)),
        (256, 1024, 448, 1024, 15, lambda k: pelepah(k, 2.14, .45, 1.3, .058, kosong=.1, bentuk=.45, lentur=.3)),
        (704, 1024, 448, 1024, 16, lambda k: gundul(k, 2.3, .5, .12, False, 1.0, True)),
        (1152, 1024, 224, 512, 17, lambda k: pelepah(k, 1.02, .21, .9, .06, pangkal=.05, bentuk=.35)),
        (1376, 1024, 224, 512, 18, lambda k: pelepah(k, 1.02, .2, 1.05, .07, kosong=.1, pangkal=.05, bentuk=.45)),
        (1152, 1536, 224, 512, 19, lambda k: pelepah(k, 1.02, .15, .8, .055, pangkal=.05, bentuk=.3)),
        (1376, 1536, 224, 512, 20, lambda k: pelepah(k, 1.02, .22, .95, .08, kosong=.15, pangkal=.05, bentuk=.55)),
        (1600, 1024, 448, 512, 21, lambda k: semak(k, 1.1, 1.0)),
        (1600, 1536, 224, 512, 22, lambda k: pelepah(k, 1.02, .17, .62, .07, pangkal=.05, bentuk=.2, lentur=-1.2)),
        (1824, 1536, 224, 512, 23, lambda k: gundul(k, 1.12, .3, .035, True, .6)),
    ]
    for x, y, w, h, benih, isi in tugas:
        k = Kanvas(w, h, R(benih))
        isi(k)
        C, A, N, S, T = selesai(k, .55 if benih in (14, 16, 21, 23) else 1.0)
        C = alir(C, A)
        s = np.s_[y:y + h, x:x + w]
        warna[s][..., :3], warna[s][..., 3] = C, A
        data[s][..., :2] = np.clip(N, -.95, .95) * .5 + .5
        data[s][..., 2], data[s][..., 3] = S, T
        print(benih, 'alfa', round(float(A.mean()), 3), flush=True)
    simpan = lambda a, n: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{keluar}/{n}.png')
    simpan(warna, 'atlas_warna')
    simpan(data, 'atlas_data')


if __name__ == '__main__':
    utama(*sys.argv[1:3])
