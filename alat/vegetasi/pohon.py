"""Menumbuhkan pohon prosedural (LOD dekat dan menengah) memakai kartu dari atlas ranting.

Pakai: python -I pohon.py DIR_KELUAR   ->  pohon.bin + pohon.json
Verteks 36 bait: posisi f32x3, uv f32x2, normal i8x4, singgung i8x4 (arah +v atlas), lengkung i8x4 (arah langit terbuka),
sifat u8x4 (teduh, paparan salju, ayun, fase). lengkung.w = bantal salju (paparan tambahan). Pangkal batang di y=0; batang diteruskan ke bawah tanah.
"""
import json
import sys
import numpy as np
from numba import njit

UK = 2048
# petak atlas: x, y, w, h (piksel), panjang nyata (m), profil setengah lebar (v, lebar 0..1)
DAUN = [(0, .22), (.12, .5), (.33, .95), (.45, 1), (.62, .86), (.82, .7), (1, .5)]
PETAK = {
    'A': (256, 0, 448, 1024, 2.4, DAUN), 'B': (704, 0, 448, 1024, 2.4, DAUN), 'C': (1152, 0, 448, 1024, 2.4, DAUN),
    'D': (256, 1024, 448, 1024, 2.4, DAUN),
    'larch': (1600, 0, 448, 1024, 2.4, [(0, .5), (.3, 1), (.6, .8), (1, .4)]),
    'mati': (704, 1024, 448, 1024, 2.4, [(0, .7), (.4, .9), (.7, .6), (1, .4)]),
    's1': (1152, 1024, 224, 512, 1.2, DAUN), 's2': (1376, 1024, 224, 512, 1.2, DAUN),
    's3': (1152, 1536, 224, 512, 1.2, DAUN), 's4': (1376, 1536, 224, 512, 1.2, DAUN),
    'semak': (1600, 1024, 448, 512, 1.15, [(0, 1), (1, 1)]),
    'pucuk': (1600, 1536, 224, 512, 1.2, DAUN),
    'larchkecil': (1824, 1536, 224, 512, 1.2, [(0, .5), (.3, 1), (1, .5)]),
}


def satuan(v):
    return v / max(np.linalg.norm(v), 1e-9)


class Jala:
    def __init__(self):
        self.p, self.uv, self.n, self.t, self.a, self.i = [], [], [], [], [], []

    def titik(self, p, uv, n, t, ayun, fase, salju, bantal=0):
        self.p.append(p); self.uv.append(uv); self.n.append(n); self.t.append(t); self.a.append((ayun, fase, salju, bantal))
        return len(self.p) - 1

    def segi(self, *idx):
        for k in range(1, len(idx) - 1):
            self.i.append((idx[0], idx[k], idx[k + 1]))


def uv_petak(nama, u, v):
    x, y, w, h, *_ = PETAK[nama]
    return ((x + 2 + (w - 4) * u) / UK, (y + 3 + (h - 5) * v) / UK)


def lengkung(p0, az, elev, L, lentur, naik, n, geser=0.0):
    """Garis tengah dahan: turun oleh beban lalu ujungnya naik lagi."""
    titik, arah = [p0], []
    m = 12
    p = p0.copy()
    for k in range(m):
        t = (k + .5) / m
        e = elev - lentur * np.sin(np.pi * min(1, t * 1.25)) + naik * t ** 3
        a = az + geser * t
        d = np.array([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])
        p = p + d * L / m
        titik.append(p.copy()); arah.append(d)
    titik = np.array(titik); arah = np.array(arah + [arah[-1]])
    s = np.linspace(0, m, n + 1)
    amb = lambda q: np.stack([np.interp(s, np.arange(m + 1), q[:, j]) for j in range(3)], 1)
    return amb(titik), amb(arah)


def pelepah(J, nama, pts, arah, lipat, guling, skala_lebar, ayun, fase, salju, v0=.07, belah=True):
    """Jalur kartu mengikuti garis tengah; belah = penampang atap (tiga titik)."""
    _, _, w, h, Lnyata, profil = PETAK[nama]
    n = len(pts) - 1
    L = np.linalg.norm(np.diff(pts, axis=0), axis=1).sum()
    setengah = .5 * w / h * L * skala_lebar
    baris = []
    for k in range(n + 1):
        v = v0 + (1 - v0) * k / n
        lb = np.interp(v, *zip(*profil))
        d = satuan(arah[k])
        sisi = satuan(np.cross(d, [0, 1, 0]) + 1e-6)
        atas = np.cross(sisi, d)
        c, s = np.cos(guling), np.sin(guling)
        sisi, atas = c * sisi + s * atas, c * atas - s * sisi
        ay = ayun * (.15 + .85 * (k / n) ** 1.5)
        li = lipat * (.55 + .45 * np.sin(np.pi * min(1, k / n * 1.2)))
        b = []
        for q in ((-1, 0, 1) if belah else (-1, 1)):
            pp = pts[k] + sisi * q * lb * setengah * np.cos(li) - atas * abs(q) * lb * setengah * np.sin(li)
            nn = satuan(atas * np.cos(li) + sisi * q * np.sin(li)) if belah else atas
            b.append(J.titik(pp, uv_petak(nama, .5 + .5 * q * lb, v), nn, d, ay, fase, salju))
        baris.append(b)
    for k in range(n):
        a, b = baris[k], baris[k + 1]
        for q in range(len(a) - 1):
            J.segi(a[q], a[q + 1], b[q + 1], b[q])


def bantal(J, nama, pts, arah, skala_lebar, tebal, ayun, fase, ruas=7):
    """Salju bertumpuk di atas dahan: beberapa gumpal yang terjepit di selanya, tepinya melorot dan tidak sama kiri-kanan."""
    _, _, w, h, _, profil = PETAK[nama]
    L = np.linalg.norm(np.diff(pts, axis=0), axis=1).sum()
    setengah = .5 * w / h * L * skala_lebar
    a = np.random.default_rng(int(fase * 1e6))
    amb = lambda q, t: np.array([np.interp(t * (len(pts) - 1), np.arange(len(pts)), q[:, j]) for j in range(3)])
    baris = []
    for k in range(ruas + 1):
        t = np.clip((k + (a.uniform(-.3, .3) if 0 < k < ruas else 0)) / ruas, 0, 1)
        v = .1 + .86 * t
        d = satuan(amb(arah, t))
        sisi = satuan(np.cross(d, [0, 1, 0]) + 1e-6)
        atas = np.cross(sisi, d)
        gumpal = a.uniform(.7, 1.1) if k % 2 else a.uniform(.12, .5)
        lb = min(np.interp(v, *zip(*profil)) * setengah, .3 + .12 * a.random())
        tb = 1.5 * tebal * np.interp(t, [0, .15, .85, 1], [.4, 1, .9, .3]) * (.35 + 1.1 * gumpal)
        b = []
        for q in (-1, 0, 1):
            l = lb * (.35 + .55 * gumpal) * a.uniform(.75, 1.2)
            pp = amb(pts, t) + sisi * (q * l + (a.normal(0, .12) * lb if q == 0 else 0)) + atas * (tb if q == 0 else -.5 * l)
            # tepi: paparan rendah, jadi saljunya compang mengikuti ranting; normalnya rebah supaya sisi bawahnya teduh
            b.append(J.titik(pp, uv_petak(nama, .5 + .5 * q * np.interp(v, *zip(*profil)), v), satuan(atas + sisi * q * 2.2), d, ayun * (.15 + .85 * t ** 1.5), fase, 1, 1 if q == 0 else -.25))
        baris.append(b)
    for a_, b_ in zip(baris, baris[1:]):
        for q in (0, 1):
            J.segi(a_[q], a_[q + 1], b_[q + 1], b_[q])


def intan(J, nama, pts, arah, lipat, guling, skala_lebar, ayun, fase, salju):
    """Dahan versi LOD menengah: enam segitiga yang tetap melengkung dan terlipat, dengan ujung tumpul."""
    _, _, w, h, Lnyata, _ = PETAK[nama]
    L = np.linalg.norm(np.diff(pts, axis=0), axis=1).sum()
    vm = .42
    k = len(pts) // 2
    tengah = pts[k]
    d = satuan(pts[-1] - pts[0])
    sisi = satuan(np.cross(d, [0, 1, 0]) + 1e-6)
    atas = np.cross(sisi, d)
    c, s = np.cos(guling), np.sin(guling)
    sisi, atas = c * sisi + s * atas, c * atas - s * sisi
    lb = .5 * w / h * L * skala_lebar * 1.1
    a = J.titik(pts[0], uv_petak(nama, .5, 0), atas, d, ayun * .15, fase, salju)
    m = J.titik(tengah, uv_petak(nama, .5, vm), atas, d, ayun * .5, fase, salju)
    z = [J.titik(pts[-1] + sisi * q * lb * .5, uv_petak(nama, .5 + q * .27, 1), atas, d, ayun, fase, salju) for q in (-1, 1)]
    r = []
    for q in (-1, 1):
        pp = tengah + sisi * q * lb * np.cos(lipat) - atas * lb * np.sin(lipat)
        r.append(J.titik(pp, uv_petak(nama, .5 + q * .5, vm), satuan(atas * np.cos(lipat) + sisi * q * np.sin(lipat)), d, ayun * .5, fase, salju))
    J.segi(a, m, r[0]); J.segi(a, r[1], m); J.segi(m, z[0], r[0]); J.segi(m, r[1], z[1]); J.segi(m, z[1], z[0])


def batang(J, sumbu, jari, sisi, cincin, angin, tajuk):
    """Tabung batang; uv memakai lajur kulit yang berulang ke arah v."""
    H = sumbu[-1][1]
    ys = np.concatenate([[-1.6, 0, .35], np.linspace(1.2, H, cincin - 2)])
    baris = []
    for y in ys:
        p = np.array([np.interp(max(y, 0), sumbu[:, 1], sumbu[:, 0]), y, np.interp(max(y, 0), sumbu[:, 1], sumbu[:, 2])])
        r = jari(max(y, 0)) * (1 + .55 * np.exp(-max(y, 0) / .28))
        b = []
        for k in range(sisi + 1):
            a = k / sisi * 2 * np.pi
            n = np.array([np.cos(a), .02, np.sin(a)])
            sal = .62 * max(0, np.dot(n, angin)) ** .7 * np.interp(y, [tajuk, tajuk + 3], [1, .3])
            b.append(J.titik(p + n * r, (.006 + k / sisi * .113, y / 2.6), n, np.array([0, 1, 0]), 0, 0, sal))
        baris.append(b)
    for a, b in zip(baris, baris[1:]):
        for k in range(sisi):
            J.segi(a[k], b[k], b[k + 1], a[k + 1])


@njit(cache=True)
def _lorong(titik, arah, kis, asal, ukuran):
    """Transmitansi tiap titik ke tiap arah lewat kisi kepadatan daun."""
    N, D = len(titik), len(arah)
    keluar = np.ones((N, D), np.float32)
    nx, ny, nz = kis.shape
    for i in range(N):
        for d in range(D):
            s = 0.0
            for k in range(1, 26):
                j = (k - .3) * ukuran
                x = int((titik[i, 0] + arah[d, 0] * j - asal[0]) / ukuran)
                y = int((titik[i, 1] + arah[d, 1] * j - asal[1]) / ukuran)
                z = int((titik[i, 2] + arah[d, 2] * j - asal[2]) / ukuran)
                if x < 0 or y < 0 or z < 0 or x >= nx or y >= ny or z >= nz:
                    break
                s += kis[x, y, z]
            keluar[i, d] = np.exp(-s * ukuran)
    return keluar


def bola(n):
    k = np.arange(n) + .5
    y = 1 - 2 * k / n
    a = np.pi * (1 + 5 ** .5) * k
    r = np.sqrt(1 - y * y)
    return np.stack([np.cos(a) * r, y, np.sin(a) * r], 1)


def cahaya(J, kis, asal, ukuran, isi):
    """Teduh, arah terbuka, dan paparan salju per verteks."""
    P = np.array(J.p, np.float64)
    D = bola(64)
    T = _lorong(P, D, kis * isi, asal, ukuran)
    atas = np.clip(D[:, 1] + .15, 0, None)
    langit = (T * atas).sum(1) / atas.sum()
    buka = (T[:, :, None] * D[None]).sum(1) / T.sum(1, keepdims=True)
    lurus = np.clip(D[:, 1] - .55, 0, None)
    salju = (T * lurus).sum(1) / lurus.sum()
    return langit, buka, salju


def bangun(par, benih, halus):
    """Rangka yang sama untuk semua LOD: daftar dahan lalu dipasang sebagai kartu sesuai LOD."""
    a = np.random.default_rng(benih)
    H = par['H']
    # batang sedikit melengkung
    y = np.linspace(0, H, 9)
    g = np.cumsum(a.normal(0, par.get('bengkok', .012), (9, 2)) * H / 9, 0)
    g -= g[0]
    sumbu = np.stack([g[:, 0], y, g[:, 1]], 1)
    di = lambda yy: np.array([np.interp(yy, y, sumbu[:, 0]), yy, np.interp(yy, y, sumbu[:, 2])])
    R0 = par['R0']
    jari = lambda yy: max(.04 if H > 4 else .012, R0 * (1 - yy / (H * 1.02)) ** 1.05)
    angin = satuan(np.array([a.normal(), 0, a.normal()]))
    dahan = []
    tj = par['tajuk'] * H
    yy, putar = tj, a.uniform(0, 6.28)
    lobus = a.uniform(0, 6.28, 3)
    # Karang dahan berjenjang: yang panjang memikul salju, di antaranya karang pendek yang teduh; tiap karang beda panjangnya.
    karang = 0
    while yy < H - .25:
        utama, karang = karang % 2 == 0, karang + 1
        ragam = np.clip(a.normal(1.06, .11), .82, 1.3) if utama else a.uniform(.5, .78)
        t = (yy - tj) / (H - tj)
        n = max(3, int(round(par['cabang'] * np.interp(t, [0, .8, 1], [1, 1, .8]))))
        putar += a.uniform(.5, 1.1)
        for k in range(n):
            az = putar + k / n * 2 * np.pi + a.normal(0, .22)
            tepi = par['radius'] * ragam * np.interp(t, *par['profil'])
            tepi *= 1 + .13 * np.sin(az + lobus[0]) + .09 * np.sin(2 * az + lobus[1]) + par['kasar'] * a.normal(0, 1) * .5
            tepi = min(tepi, (1.45 if par['nama'] == 'compang' else 1.22) * par['radius'] * np.interp(t, *par['profil']))  # satu dahan panjang memboroskan resolusi impostor
            if a.random() < par['hilang'] * (1 - t):
                continue
            e = np.interp(t, [0, .35, .8, 1], par['elev']) + a.normal(0, .09)
            L = max(.35 if H < 10 else .55, tepi / max(.5, np.cos(e)))
            yb = yy + a.uniform(-.22, .22) * par['jarak']
            dahan.append(dict(p=di(min(max(yb, .15), H - .1)), az=az, e=e, L=L, t=t, f=a.random(),
                              lentur=par['lentur'] * a.uniform(.7, 1.3) * (1 - t * .85), naik=par['naik'] * a.uniform(.6, 1.3),
                              guling=a.normal(0, .16), lipat=par['lipat'] * a.uniform(.75, 1.2), geser=a.normal(0, .18),
                              jenis=a.choice(par['petak'], p=par.get('bobot')), utama=utama, sub=a.random((8, 5))))
        yy += par['jarak'] * a.uniform(.75, 1.25) * np.interp(t, [0, .7, 1], [1.1, .95, .6])
    # dahan mati di bawah tajuk
    if par.get('mati'):
        yy = .1 * H
        while yy < tj + .12 * H:
            az = a.uniform(0, 6.28)
            dahan.append(dict(p=di(yy), az=az, e=a.normal(-.15, .15), L=par['radius'] * a.uniform(.35, .8), t=0, f=a.random(), lentur=.1,
                              naik=0, guling=a.normal(0, .8), lipat=.05, geser=0, jenis='mati', utama=True, sub=a.random((8, 5))))
            yy += par['mati'] * a.uniform(.5, 1.5)

    J = Jala()
    batang(J, sumbu, jari, 9 if halus else 5, 13 if halus else 5, angin, tj)
    for d in dahan:
        nama = d['jenis']
        ayun = .25 + .75 * min(1, d['L'] / 3)
        # sebagian dahan memikul bantal salju tebal, sebagian sudah rontok
        sal = np.interp(d['sub'][7][2], [0, .1, .2, 1], [.3, .5, 1, 1]) * (1 if d['utama'] else .35)
        pendek = d['L'] < 1.1 and nama in 'ABCD'
        if pendek:
            nama = ['s1', 's2', 's3', 's4'][int(d['f'] * 4)]
        kayu = nama in ('mati', 'larch', 'larchkecil')
        lebar = par['lebar'] * (1.0 if kayu else (1.3 if pendek else 1.0) * np.clip(1.7 / d['L'], .85, 1.15))
        if halus:
            pts, ar = lengkung(d['p'], d['az'], d['e'], d['L'], d['lentur'], d['naik'], 3 if pendek or kayu else 4, d['geser'])
            pelepah(J, nama, pts, ar, d['lipat'], d['guling'], lebar, ayun, d['f'], sal)
            berat = not kayu and sal > .9 and d['L'] > .9
            if berat:
                bantal(J, nama, pts, ar, lebar, min(d['L'], 3) * (.08 + .07 * d['sub'][7][3]), ayun, d['f'])
            if not kayu and d['L'] > 1.0 and not (berat and d['sub'][7][4] < .5):
                # tirai: kartu tegak menggantung di bawah dahan, menutup badan pohon dari samping
                g = (1.25 + .5 * d['f']) * (1 if d['sub'][7][0] < .5 else -1)
                tr = pts[:-1] * [1, 1, 1] - np.linspace(.04, .14, len(pts) - 1)[:, None] * [0, 1, 0] * d['L'] * par['gantung']
                pelepah(J, 'ABD'[int(d['sub'][7][1] * 3)] if not pendek else nama, tr, ar[:-1], 0, g, lebar * .95, ayun, d['f'], .4 * sal, v0=.1, belah=False)
            ns = 0 if pendek or nama == 'mati' else max(0, par['anak'] - (d['L'] < 2.2) - berat)
            for s in range(ns):
                q = d['sub'][s]
                tt = .22 + .7 * (s + q[0]) / ns
                p = np.array([np.interp(tt, np.linspace(0, 1, len(pts)), pts[:, j]) for j in range(3)])
                sisi = 1 if (s + int(d['f'] * 9)) % 2 else -1
                az = d['az'] + sisi * (.35 + .75 * q[1])
                Ls = d['L'] * np.interp(tt, [0, .4, 1], [.36, .46, .24]) * (.75 + .5 * q[2])
                Ls = np.clip(Ls, .35, 1.3)
                ns_ = 'larchkecil' if nama == 'larch' else ['s1', 's2', 's3', 's4'][int(q[3] * 4)]
                turun = par['gantung'] * (.4 + .9 * q[4])
                sp, sa = lengkung(p, az, -.1 - turun * .5, Ls, turun * .7, .25, 2)
                pelepah(J, ns_, sp, sa, .3, (q[3] - .5) * 1.7, 1.6, ayun, d['f'], .75 * sal, belah=False)
        else:
            pts, ar = lengkung(d['p'], d['az'], d['e'], d['L'], d['lentur'], d['naik'], 4, d['geser'])
            if d['L'] > .8 and nama not in ('mati', 'larch') and d['sub'][6][0] < (.22 if d['utama'] else .68):
                continue
            if not kayu and sal > .9 and d['L'] > .9:
                bantal(J, nama, pts, ar, lebar * 1.35, min(d['L'], 3) * (.1 + .07 * d['sub'][7][3]), ayun, d['f'], 3)
            else:
                intan(J, nama, pts, ar, d['lipat'], d['guling'], lebar * (1.5 if nama in 'ABCD' else 1), ayun, d['f'], sal)
            if not kayu and d['L'] > .8:
                # kartu gantung melintang supaya dahan yang menghadap kamera tetap punya badan
                a_ = d['az'] + (d['sub'][5][0] - .5) * .9
                sm = np.array([np.cos(a_), 0, np.sin(a_)])
                pj, lb = d['L'] * (.28 + .12 * d['sub'][5][1]) * max(.8, par['gantung']), d['L'] * .25 * lebar
                pusat = pts[2] + [0, pj * .22, 0]
                luar = satuan(np.array([np.sin(d['az']), .45, -np.cos(d['az'])]))
                nm = ['s1', 's2', 's3', 's4'][int(d['sub'][5][2] * 4)]
                q = [J.titik(pusat + sm * s * lb - np.array([0, v * pj, 0]) + ar[2] * v * pj * .25, uv_petak(nm, .5 + .5 * s, .12 + .88 * v), luar, np.array([0, -1., 0]),
                             ayun * .6, d['f'], .5 * sal) for v in (0, 1) for s in (-1, 1)]
                J.segi(q[0], q[1], q[3], q[2])
    # inti: kartu tegak di sekeliling batang supaya badan tajuk pekat dan batangnya tidak terlihat menembus
    if par['petak'][0] == 'A' and H > 4:
        y0, langkah = tj + .06 * (H - tj), 1.15 if halus else 1.05
        for k in range(int((.93 * H - y0) / langkah)):
            yb = y0 + k * langkah
            tepi = par['radius'] * np.interp((yb - tj) / (H - tj), *par['profil'])
            for m in range(3):
                az = k * 1.9 + m * 2.094 + a.normal(0, .2)
                luar, sm = np.array([np.sin(az), 0, -np.cos(az)]), np.array([np.cos(az), 0, np.sin(az)])
                lb, tg = max(.22, tepi * (.42 if halus else .5)), langkah * (1.5 if halus else 1.9)
                pusat, nm, f = di(yb + langkah) + luar * (jari(yb) + .16 * tepi), ['s1', 's2', 's3', 's4'][(k + m) % 4], a.random()
                q = [J.titik(pusat + sm * s * lb + luar * v * .12 * tepi - np.array([0, v * tg, 0]), uv_petak(nm, .5 + .5 * s, .1 + .9 * v), satuan(luar + [0, .35, 0]),
                             np.array([0, -1., 0]), .2, f, .35) for v in (0, 1) for s in (-1, 1)]
                J.segi(q[0], q[1], q[3], q[2])
    # pucuk
    atas = di(H - (.9 if H > 4 else .45))
    if not par.get('patah'):
        nm = 'larchkecil' if 'larch' in par['petak'] else 'pucuk'
        L = 1.5 if H > 4 else .7
        for k in range(3 if halus else 2):
            az = k * np.pi / (3 if halus else 2) + .4
            c = np.array([np.cos(az), 0, np.sin(az)])
            q = [J.titik(atas + c * s * (.24 if H > 4 else .13) * lb + np.array([0, v * L, 0]), uv_petak(nm, .5 + s * .5 * lb, v), np.cross(c, [0, 1, 0]),
                         np.array([0, 1, 0]), .3 + .5 * v, .3, .5) for v, lb in ((0, 1), (1, .5)) for s in (-1, 1)]
            J.segi(q[0], q[1], q[3], q[2])

    # kisi kepadatan daun dari rangka (sama untuk semua LOD)
    uk = max(.12, min(.32, H / 60))
    rr = par['radius'] * 1.5 + .6
    asal = np.array([-rr, -.4, -rr])
    kis = np.zeros((int(2 * rr / uk) + 1, int((H + 2) / uk) + 1, int(2 * rr / uk) + 1), np.float32)
    for d in dahan:
        pts, _ = lengkung(d['p'], d['az'], d['e'], d['L'], d['lentur'], d['naik'], 12, d['geser'])
        kay = .15 if d['jenis'] in ('mati', 'larch') else 1.0
        sisi = np.array([np.cos(d['az']), 0, np.sin(d['az'])])
        for m, p in enumerate(pts):
            lb = np.interp(m / 12, *zip(*DAUN)) * .24 * d['L'] * par['lebar']
            for o in (-.75, -.25, .25, .75):
                q = ((p + sisi * o * lb - np.array([0, abs(o) * lb * .5, 0]) - asal) / uk).astype(int)
                if (q >= 0).all() and (q < kis.shape).all():
                    kis[tuple(q)] += kay * d['L'] / 13 * lb * 2 / 4 / uk ** 3
    langit, buka, salju = cahaya(J, kis, asal, uk, par.get('rapat', .38))
    nb = (14 if halus else 6) * ((9 if halus else 5) + 1)
    yb = np.array(J.p)[:nb, 1]
    langit[:nb] *= np.interp(yb, [tj, tj + 2.5], [1, .4 if par['petak'][0] not in ('larch', 'mati') else .8])
    return J, langit, buka, salju


def ruas(J, pts, r0, r1, sisi, angin, salju):
    """Tabung dahan telanjang; punggungnya memikul salju."""
    n, baris = len(pts) - 1, []
    for k, p in enumerate(pts):
        d = satuan(pts[min(k + 1, n)] - pts[max(k - 1, 0)])
        a = satuan(np.cross(d, [.31, .1, .95])); b = np.cross(d, a)
        r = r0 + (r1 - r0) * k / n
        baris.append([])
        for q in range(sisi + 1):
            w = q / sisi * 2 * np.pi
            nn = a * np.cos(w) + b * np.sin(w)
            baris[-1].append(J.titik(p + nn * r, (.006 + q / sisi * min(.113, .5 * r + .03), .35 * r0 * 40 + p[1] / 2.6), nn, d, .25 * (1 - min(1, r * 12)), .4,
                                     np.clip(salju * max(0, nn[1]) ** .6 + .3 * max(0, nn @ angin), 0, 1)))
    for a, b in zip(baris, baris[1:]):
        for q in range(sisi):
            J.segi(a[q], b[q], b[q + 1], a[q + 1])


def bangun_gundul(par, benih, halus):
    """Pohon berdaun lebar yang gundul: batang bengkok bercabang dua atau tiga, dahan menanjak tak beraturan, ujungnya kartu ranting halus."""
    a = np.random.default_rng(benih)
    J, H, angin = Jala(), par['H'], satuan(np.array([a.normal(), 0, a.normal()]))

    def jalan(p, d, L, n, goyah, naik):
        pts = [p]
        for _ in range(n):
            d = satuan(d + a.normal(0, goyah, 3) + [0, naik, 0])
            pts.append(pts[-1] + d * L / n)
        return np.array(pts), d

    ujung_ranting = []  # (pangkal, arah, panjang): rangkanya sama untuk semua LOD, LOD menengah memasang separuhnya yang lebih lebar

    def ranting(p, d, L, f, guling, lentur, naik, geser):
        az, el = np.arctan2(d[0], -d[2]), np.arcsin(np.clip(d[1], -1, 1))
        pts, ar = lengkung(p, az, el, L, lentur, naik, 3 if halus else 1, geser)
        for k in range(2 if halus and f < .35 else 1):
            pelepah(J, 'larch' if f * 7 % 1 < .33 else 'mati', pts, ar, 0, guling + k * 1.5, 1.25 if halus else 2.0, .5, f, .8, belah=False)

    def cabang(p, d, L, r, dalam):
        pts, ujung = jalan(p, d, L, 12, [.13, .2, .22][dalam], [.045, .05, .03][dalam])
        ruas(J, pts[::[2, 3, 4][dalam] if halus else [4, 6, 12][dalam]], r, r * .45, ([7, 5, 3] if halus else [4, 3, 3])[dalam], angin, .9)
        anak = [par['dahan'], 5, 0][dalam]
        for k in range(anak):
            t = np.clip((.18 if dalam == 0 else .25) + .78 * (k + a.random()) / anak, 0, .98)
            q = np.array([np.interp(t * (len(pts) - 1), np.arange(len(pts)), pts[:, c]) for c in range(3)])
            dd = satuan(pts[min(len(pts) - 1, int(t * (len(pts) - 1)) + 1)] - pts[int(t * (len(pts) - 1))])
            az = a.uniform(0, 2 * np.pi)
            sm = satuan(np.cross(dd, [np.cos(az), .2, np.sin(az)]))
            buka = a.uniform(.55, 1.1)
            cabang(q, dd * np.cos(buka) + sm * np.sin(buka), L * a.uniform(.28, .52) * (1.15 - .55 * t), r * (1 - .5 * t) * a.uniform(.34, .6), dalam + 1)
        m = [2, 2, 3][dalam]
        for k in range(m):
            t = 1 if k == 0 else a.uniform(.35, 1)
            q = np.array([np.interp(t * (len(pts) - 1), np.arange(len(pts)), pts[:, c]) for c in range(3)])
            ujung_ranting.append((q, satuan(ujung + (0 if k == 0 else 1) * a.normal(0, .55, 3) + [0, .15, 0]), a.uniform(.9, 2.3) * par['H'] / 14, a.random(), a.uniform(0, np.pi), a.uniform(-.25, .25), a.uniform(0, .4), a.normal(0, .3)))

    # batang bawah satu, pecah di 0,2-0,35 tinggi: yang ditabrak pemain tetap satu lingkaran
    kaki = a.uniform(*par['kaki']) * H
    pts, d = jalan(np.zeros(3), np.array([0, 1., 0]), kaki, 6, .02, .1)
    R0 = par['R0']
    dasar = np.concatenate([[pts[0] - [0, 1.6, 0]], pts])
    J2 = [R0 * (1 + .45 * np.exp(-max(p[1], 0) / .25)) * np.interp(p[1] / kaki, [.4, 1], [1, .8]) for p in dasar]
    for k in range(len(dasar) - 1):
        ruas(J, dasar[k:k + 2], J2[k], J2[k + 1], 9 if halus else 5, angin, .5)
    for k in range(par['pecah']):
        az = k / par['pecah'] * 2 * np.pi + a.normal(0, .4)
        c = a.uniform(*par['buka']) * (1 if k else .5)
        cabang(pts[-1], satuan(d + np.array([np.cos(az) * c, 0, np.sin(az) * c])), (H - kaki) * (.88 if k == 0 else a.uniform(.5, .82)), R0 * (.8 if k == 0 else a.uniform(.45, .68)), 0)
    for r in ujung_ranting[::1 if halus else 2]:
        ranting(*r)
    P = np.array(J.p)
    y = np.clip(P[:, 1] / H, 0, 1)
    return J, .55 + .4 * y, np.stack([P[:, 0] * .3, .7 + 0 * y, P[:, 2] * .3], 1), np.ones(len(P))


def semak(benih, halus):
    """Pucuk ranting perdu dan anak pohon gundul yang menembus salju."""
    a = np.random.default_rng(benih)
    J = Jala()
    for k in range(8):
        az, el, L = a.uniform(0, 2 * np.pi), a.uniform(.95, 1.5), a.uniform(.6, 1.75) if k else 1.7
        p = np.array([a.normal(0, .28), -.15, a.normal(0, .28)])
        pts, ar = lengkung(p, az, el, L, a.uniform(-.2, .3), a.uniform(-.2, .2), 3 if halus else 1, a.normal(0, .4))
        nama, guling, f = ['mati', 'larchkecil', 'larch'][k % 3], a.uniform(0, np.pi), a.random()
        for q in range(2 if halus else 1):
            pelepah(J, nama, pts, ar, 0, guling + 1.57 * q, 1.5 if halus else 2, .7, f, .7, belah=False)
    P = np.array(J.p)
    return J, np.clip(.55 + P[:, 1] * .5, 0, 1), np.stack([P[:, 0], P[:, 1] + .6, P[:, 2]], 1), np.ones(len(P))


TUA = ([0, .05, .12, .25, .5, .75, .9, 1], [.62, .86, 1, .88, .66, .4, .2, .05])
MUDA = ([0, .05, .14, .5, .8, 1], [.55, .8, 1, .64, .3, .06])
VARIAN = [
    dict(nama='tua', H=26, R0=.36, tajuk=.03, radius=5.8, profil=TUA, jarak=.48, cabang=6, hilang=.2, kasar=.62, elev=[-.66, -.42, -.02, .7],
         lentur=.55, naik=.45, lipat=.95, petak=['A', 'B', 'D'], bobot=[.45, .2, .35], lebar=1.12, anak=3, gantung=1.45),
    dict(nama='ramping', H=22, R0=.27, tajuk=.02, radius=4.8, profil=([0, .1, .32, .55, .74, .88, 1], [.68, 1, .86, .66, .46, .24, .05]), jarak=.5, cabang=6, hilang=.26, kasar=.95, elev=[-.62, -.45, -.1, .5],
         lentur=.55, naik=.4, lipat=.85, petak=['A', 'C', 'D'], bobot=[.4, .3, .3], lebar=1.15, anak=3, gantung=1.45, bengkok=.03),
    dict(nama='sedang', H=15.5, R0=.21, tajuk=.02, radius=3.8, profil=TUA, jarak=.36, cabang=6, hilang=.16, kasar=.46, elev=[-.6, -.34, .06, .75],
         lentur=.5, naik=.45, lipat=.7, petak=['A', 'B', 'C'], bobot=[.45, .2, .35], lebar=1.12, anak=4, gantung=1.15),
    dict(nama='muda', H=7.2, R0=.09, tajuk=.01, radius=1.6, profil=MUDA, jarak=.23, cabang=5, hilang=.06, kasar=.22, elev=[-.2, -.05, .3, .85],
         lentur=.4, naik=.4, lipat=.5, petak=['A', 'C'], bobot=[.4, .6], lebar=1.2, anak=3, gantung=.5),
    # rumpun: tiga batang dari satu tapak, siluetnya bukan satu kerucut
    dict(nama='hutan', rumpun=[
        (0, 0, dict(H=23, R0=.26, tajuk=.03, radius=4.1, profil=TUA, jarak=.5, cabang=6, hilang=.14, kasar=.7, elev=[-.6, -.4, 0, .7], bengkok=.022)),
        (1.7, .7, dict(H=16.5, R0=.2, tajuk=.03, radius=3.3, profil=TUA, jarak=.5, cabang=5, hilang=.22, kasar=.7, elev=[-.6, -.4, 0, .7], bengkok=.03)),
        (-1.2, -1.9, dict(H=10.5, R0=.14, tajuk=.02, radius=2.2, profil=MUDA, jarak=.45, cabang=5, hilang=.2, kasar=.6, elev=[-.5, -.3, .1, .75], bengkok=.03))],
         lentur=.52, naik=.45, lipat=.85, petak=['A', 'B', 'D'], bobot=[.35, .3, .35], lebar=1.15, anak=3, gantung=1.4, R0=.26),
    # dua berdaun lebar yang gundul: tegak dan jarang di dalam hutan, melebar di tepinya
    dict(nama='jangkung', H=17.5, R0=.17, dahan=7, pecah=2, kaki=(.22, .34), buka=(.12, .3), benih=305),
    dict(nama='larch', H=20, R0=.24, tajuk=.18, radius=3.0, profil=TUA, jarak=.30, cabang=6, hilang=.12, kasar=.35, elev=[-.15, .05, .35, .85],
         lentur=.3, naik=.6, lipat=.3, petak=['larch'], lebar=1.5, anak=4, gantung=.7, rapat=.25, bengkok=.022),
    dict(nama='anakan', H=2.3, R0=.035, tajuk=.02, radius=.72, profil=MUDA, jarak=.15, cabang=5, hilang=.08, kasar=.25, elev=[-.05, .1, .5, .9],
         lentur=.25, naik=.4, lipat=.45, petak=['A', 'C'], lebar=1.2, anak=0, gantung=.4),
    dict(nama='semak'),
    dict(nama='mati', H=15, R0=.25, tajuk=.12, radius=2.5, profil=([0, .15, .5, .8, 1], [.7, 1, .8, .55, .3]), jarak=.34, cabang=5, hilang=.25, kasar=.9,
         elev=[-.4, -.15, .1, .6], lentur=.35, naik=.5, lipat=.5, petak=['mati'], lebar=2.6, anak=0, gantung=0, mati=.6, patah=True, bengkok=.04, rapat=.2),
    dict(nama='compang', H=25, R0=.34, tajuk=.05, radius=3.7, profil=([0, .07, .2, .3, .45, .55, .72, .85, 1], [.7, 1, .72, .95, .62, .78, .42, .3, .05]), jarak=.62, cabang=5,
         hilang=.34, kasar=.95, elev=[-.55, -.4, -.05, .6], lentur=.6, naik=.5, lipat=.95, petak=['A', 'B', 'D'], bobot=[.4, .25, .35], lebar=1.25, anak=4, gantung=1.6, bengkok=.02),
    dict(nama='rampak', H=13.5, R0=.18, dahan=8, pecah=3, kaki=(.13, .2), buka=(.2, .5), benih=211),
]


def bangun_rumpun(par, benih, halus):
    J, hasil = Jala(), []
    for k, (x, z, beda) in enumerate(par['rumpun']):
        j, *c = bangun({**par, **beda}, benih + 50 * k, halus)
        n = len(J.p)
        J.p += [p + [x, 0, z] for p in j.p]
        for a in ('uv', 'n', 't', 'a'):
            getattr(J, a).extend(getattr(j, a))
        J.i += [tuple(n + q for q in s) for s in j.i]
        hasil.append(c)
    return J, *(np.concatenate(q) for q in zip(*hasil))


def kemas(J, langit, buka, salju):
    P = np.array(J.p, np.float32)
    A = np.array(J.a)
    i8 = lambda v: np.concatenate([np.clip(np.round(v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9) * 127), -127, 127),
                                   np.zeros((len(v), 1))], 1).astype(np.int8)
    B = np.array(buka)
    # arah terbuka dicampur arah keluar dari sumbu supaya volumenya membulat
    keluar = P * [1, 0, 1]
    keluar = keluar / np.maximum(np.linalg.norm(keluar, axis=1, keepdims=True), .3)
    B = B / np.maximum(np.linalg.norm(B, axis=1, keepdims=True), 1e-6) + keluar * .5 + [0, .12, 0]
    paparan = np.clip(.45 + salju * .8, 0, 1) * A[:, 2]
    sifat = np.stack([langit, paparan, A[:, 0], A[:, 1]], 1)
    v = np.zeros(len(P), dtype=[('p', 'f4', 3), ('uv', 'f4', 2), ('n', 'i1', 4), ('t', 'i1', 4), ('b', 'i1', 4), ('s', 'u1', 4)])
    v['p'], v['uv'] = P, np.array(J.uv)
    v['n'], v['t'], v['b'] = i8(np.array(J.n, np.float64)), i8(np.array(J.t, np.float64)), i8(B)
    v['b'][:, 3] = np.round(A[:, 3] * 127)
    v['s'] = np.clip(np.round(sifat * 255), 0, 255)
    return v.tobytes() + b'', np.array(J.i, np.uint16).tobytes(), len(P), len(J.i)


def siluet(P, tinggi, radius):
    """Setengah lebar tajuk nisbi di sembilan ketinggian, dan trapesium tersempit (bawah, atas) yang memuatnya."""
    r, h = np.hypot(P[:, 0], P[:, 2]) / radius, P[:, 1] / tinggi
    simpul = np.linspace(0, 1, 9)
    pr = [float(np.percentile(r[d], 97)) if (d := abs(h - q) < .07).sum() > 3 else 1.0 for q in simpul]
    calon = []
    for atas in np.linspace(.1, 1, 19):
        bawah = max(max((p - atas * q) / (1 - q) for p, q in zip(pr[:-1], simpul)), .15)
        calon.append((bawah + max(atas, pr[-1]), bawah, max(atas, pr[-1])))
    _, bawah, atas = min(calon)
    return [round(min(1, p), 3) for p in pr], [round(min(1, bawah * 1.04), 3), round(min(1, atas * 1.04), 3)]


def utama(keluar):
    isi, meta = bytearray(), []
    for k, par in enumerate(VARIAN):
        m = dict(nama=par['nama'], lod=[])
        for halus in (True, False):
            J, l, b, s = semak(900, halus) if par['nama'] == 'semak' else (bangun_rumpun if 'rumpun' in par else bangun_gundul if 'pecah' in par else bangun)(par, par.get('benih', 100 + k), halus)
            v, i, nv, ni = kemas(J, l, b, s)
            assert nv < 65536
            m['lod'].append(dict(verteks=[len(isi), nv], indeks=[len(isi) + len(v), ni * 3]))
            isi += v + i + b'\0' * (-(len(v) + len(i)) % 4)
            if halus:
                P = np.array(J.p); P = P[P[:, 1] >= 0]
                m['tinggi'] = round(float(P[:, 1].max()), 3)
                m['radius'] = round(float(np.percentile(np.hypot(P[:, 0], P[:, 2]), 99.7)), 3)
                m['batang'] = par.get('R0', 0)
                m['profil'], m['kuad'] = siluet(P, m['tinggi'], m['radius'])
        meta.append(m)
        print(par['nama'], 'segitiga', [x['indeks'][1] // 3 for x in m['lod']], 'verteks', [x['verteks'][1] for x in m['lod']], m['tinggi'], m['radius'], m['kuad'], m['profil'])
    open(f'{keluar}/pohon.bin', 'wb').write(isi)
    json.dump(dict(langkah=36, varian=meta), open(f'{keluar}/pohon.json', 'w'), separators=(',', ':'))
    print('bait', len(isi))


if __name__ == '__main__':
    utama(sys.argv[1])
