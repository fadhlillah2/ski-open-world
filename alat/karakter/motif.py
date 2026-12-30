"""Pola potong pakaian: tinggi jahitan/saku/ritsleting (meter) dan topeng zona warna, dari posisi istirahat."""
import numpy as np
from inti import *

# zona: 0 dasar, 1..3 warna, 4 gelap lunak, 5 logam/khusus, 6 karet/tali
def garis(d, lebar): return np.exp(-(d / lebar) ** 2)
def lembut(d, t=.0012): return np.clip(.5 - d / (2 * t), 0, 1)      # 1 di dalam (d<0)


def derau(p, f, benih=0):
    """Derau halus murah: jumlah sinus berarah acak."""
    r = np.random.default_rng(benih); s = 0
    for _ in range(7):
        k = r.normal(size=3) * f; s = s + np.sin(p @ k + r.uniform(0, 6.28))
    return s / 7


def kusut(p, s, tajam=.10, benih=0):
    """Kusut bersegi: campuran bidang miring acak per sel berukuran s; hasil berlereng ~1."""
    from scipy.spatial import cKDTree
    r = np.random.default_rng(benih); lo = p.min(0) - s; n = np.ceil((p.max(0) + s - lo) / s).astype(int) + 1
    c = lo + (np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing='ij'), -1).reshape(-1, 3) + r.random((n.prod(), 3))) * s
    g = r.normal(size=c.shape); g /= np.linalg.norm(g, axis=1, keepdims=True); d, i = cKDTree(c).query(p, k=6, workers=4)
    w = np.exp(-(d ** 2 - d[:, :1] ** 2) / (tajam * s * s * 2)); w /= w.sum(1, keepdims=True)
    return (w * np.einsum('nkj,nkj->nk', p[:, None] - c[i], g[i])).sum(1)


def kusutKain(p, w): return w * (.21 * kusut(p * [.55, 1.15, .8], .046, benih=11) + .12 * kusut(p * [.7, 1.1, .9], .022, benih=12))      # sel memanjang mendatar seperti lipatan


# Pengali lipatan besar per pose santai, sikap, dalam: badan menekuk menarik kain di ketiak, siku, dan lutut, meratakan pinggang belakang.
POSE_LIPAT = dict(tarik=(.7, 1, 1.35), pinggang=(1.15, 1, .75), siku=(.55, 1, 1.3), lutut=(.5, 1, 1.35), sepatu=(1, 1, .9))


def lipat(p, fase, lebar, bobot, benih, liuk=.55, lunak=True, menerus=0):
    """Lipatan besar searah: rusuk sempit yang tertarik di atas kain yang rata, tiap rusuk beda kuat, berawal dan berakhir sendiri. lunak: gelombang lebar berlereng landai, selain di siku, ketiak, dan lutut."""
    f = fase + 1.5 * liuk * derau(p, 9, benih) + .4 * liuk * derau(p, 26, benih + 1); n = np.round(f); u = f - n
    kuat = np.modf(np.abs(np.sin(n * 12.9898 + benih * 78.233)) * 43758.5453)[0]; ada = np.clip(.42 + 1.9 * derau(p * [1, 1.6, 1], 12, benih + 2) + .5 * (kuat - .5), 0, 1); ada = ada * ada * (3 - 2 * ada); ada = ada + menerus * (1 - ada)      # menerus: lipatan tak terputus jadi bercak
    return np.exp(-(u / ((.32 if lunak else .20) + .09 * kuat)) ** 2) * lebar * (.15 if lunak else .17) * (.35 + .65 * kuat) * ada * bobot


def rusukBesar(p, fase, benih, geser=0., liuk=.35, lebar=.30):
    """Lipatan lebar 0..1 yang ikut membentuk jala: punggung bulat, lembah landai, tiap rusuk beda tinggi dan berliuk. geser: pergeseran fase per pose supaya lipatan berpindah, bukan hanya menebal."""
    f = fase + geser + liuk * derau(p, 7, benih) * 1.6; n = np.round(f); u = f - n; kuat = np.modf(np.abs(np.sin(n * 12.9898 + benih * 78.233)) * 43758.5453)[0]
    return np.exp(-(u / lebar) ** 2) * (.45 + .55 * kuat) * np.clip(.75 + 1.1 * derau(p * [1, .7, 1], 8, benih + 3), .15, 1)


# geseran fase dan kuat lipatan besar per pose santai, sikap, dalam
GESER = (-.30, 0, .34); KUAT_BADAN = (1.05, 1, .85); KUAT_SENDI = (.6, 1, 1.35)


def besarJaket(p, J, lg, k):
    """Tinggi (m) lipatan besar jaket di pose ke-k: menjari dari ketiak, menumpuk di pinggang, berpipa di ujung, melingkari lengan."""
    x, y, z = p.T; badan = halus(.62, .38, lg); th = np.arctan2(x, z); h = np.zeros(len(p)); g = GESER[k]
    for s, m in (('ka', 1), ('ki', -1)):
        rx, ry = x * m - .175, y - 1.40; r = np.hypot(rx, ry); a = np.arctan2(-ry, -rx)
        h += (.021 if m > 0 else .017) * KUAT_SENDI[k] ** .5 * rusukBesar(p, a * (1.35 if m > 0 else 1.8) + .3 * m + r, 140 + m, g * m, .5, .33) * halus(.05, .14, r) * halus(*((.44, .24) if m > 0 else (.34, .16)), r) * halus(-.05, .06, x * m) * badan
        t, L, rad, dr = lengkungAx(p, J, f'lengan_{s}', f'hasta_{s}'); sisi = (x * m > .1) * halus(.40, .62, lg); an = np.arctan2(rad[:, 2], rad @ np.cross(dr, Z)) / 6.283
        h += (.011 * garis(t - .13, .09) + .018 * KUAT_SENDI[k] * garis(t - L, .07) + .010 * garis(t - L - .16, .08)) * rusukBesar(p, t / .078 + 1.0 * m * an + .5 * np.sin(6.283 * an + 1), 150 + m, g, .6) * sisi
    pin = garis(y - 1.055, .085) * badan; h += .021 * KUAT_BADAN[k] * rusukBesar(p, y / .080 + .9 * np.sin(th + .7) + .5 * np.sin(2 * th), 160, g, .4) * pin
    h += .015 * KUAT_BADAN[k] * rusukBesar(p, th * 1.3 + 2.2 * (y - .9), 170, g, .5, .30) * halus(1.0, .88, y) * badan
    return h * (1 - .8 * halus(1.16, 1.07, y) * halus(.06, -.03, z) * badan)      # lipat paha depan dibiarkan rata: di sana celana mudah menembus


def ujungJaket(p, lg):
    """Geseran tegak ujung jaket: buntut lebih panjang, sisi terangkat, tepinya tak rata."""
    th = np.arctan2(p[:, 0], p[:, 2]); return (.013 * np.sin(2 * th + 1.9) + .010 * np.sin(3 * th + .6) + .006 * np.sin(7 * th + 2.0) - .010 * np.cos(th)) * halus(1.02, .85, p[:, 1]) * (lg < .5)


def besarCelana(p, J, k):
    x, y, z = p.T; h = np.zeros(len(p)); g = GESER[k]
    for s, m in (('ka', 1), ('ki', -1)):
        t, L, rad, dr = lengkungAx(p, J, f'paha_{s}', f'betis_{s}'); t2, L2, _, _ = lengkungAx(p, J, f'betis_{s}', f'kaki_{s}'); an = np.arctan2(rad[:, 2], rad[:, 0] * m); lk = .5 + .5 * np.sin(an); luar = halus(-.05, .03, rad[:, 0] * m)
        h += (.015 * garis(t - .20, .11) * rusukBesar(p, t / .095 + .55 * np.cos(an) * m, 180 + m, g, .4) + .018 * KUAT_SENDI[k] * garis(t - L, .075) * (.35 + .65 * lk) * rusukBesar(p, t / .060 + .35 * np.sin(an), 184 + m, g, .25)
              + .014 * garis(t2 - .16, .10) * rusukBesar(p, t2 / .10 + .6 * np.sin(an + .8 * m), 188 + m, g, .4) + .013 * garis(t2 - L2 + .085, .06) * rusukBesar(p, t2 / .062 + .3 * np.cos(an), 192 + m, g, .25)) * luar * (x * m > 0)
    return h


def besarTudung(p, k):
    x, y, z = p.T; return .012 * rusukBesar(p, (y - .55 * z) / .085 + 5 * x * x + 3 * x, 200, GESER[k], .4)


def jumlahLipat(d):
    """{keluarga: tinggi} -> (n,3) tinggi per pose."""
    return np.stack([sum(h * POSE_LIPAT[q.split('_')[0]][k] for q, h in d.items()) for k in range(3)], 1)


def lipatJaket(p, J, lg):
    x, y, z = p.T; badan = np.clip((.62 - lg) / .24, 0, 1); d = dict(pinggang=0, tarik=0, siku=0)
    d['pinggang'] = lipat(p, y / .062 + 22 * x * x, .062, .8 * garis(y - 1.045, .075) * (.3 + .7 * halus(.05, .15, np.abs(x))) * badan, 31, .3, False, .7)      # tumpukan mendatar, paling dalam di sisi
    for s, m in (('ka', 1), ('ki', -1)):
        # menjari dari ketiak ke pinggang seberang
        rx, ry = x * m - .165, y - 1.37; r = np.hypot(rx, ry); a = np.arctan2(-ry, -rx)
        d[f'tarik_{s}'] = lipat(p, a * 2.0 + m * .3, np.clip(r * .5, .02, .085), .9 * halus(.02, .06, r) * halus(.36, .14, r) * np.clip(1.4 - lg, 0, 1), 40 + m, .22, False, .75)
        t, L, rad, dr = lengkungAx(p, J, f'lengan_{s}', f'hasta_{s}'); sisi = (x * m > .1) * np.clip((lg - .4) / .2, 0, 1); an = np.arctan2(rad[:, 2], rad @ np.cross(dr, Z))
        d[f'siku_{s}'] = lipat(p, (t - L) / .050 + .55 * np.cos(an) + an / 6.283, .050, 1.5 * garis(t - L, .10) * sisi, 45 + m, .35, False, .6) + lipat(p, t / .046 + an / 6.283, .046, .9 * garis(t - L - .19, .07) * sisi, 50 + m, .5)
        d[f'tarik_l{s}'] = lipat(p, t / .080 + an / 6.283, .080, .8 * garis(t - .10, .10) * sisi, 55 + m, .6)
    return jumlahLipat(d)


def lipatCelana(p, J):
    x, y, z = p.T; d = {}
    for s, m in (('ka', 1), ('ki', -1)):
        t, L, rad, dr = lengkungAx(p, J, f'paha_{s}', f'betis_{s}'); t2, L2, rad2, d2 = lengkungAx(p, J, f'betis_{s}', f'kaki_{s}'); sisi = halus(-.004, .012, x * m)
        an = np.arctan2(rad[:, 2], rad[:, 0] * m)
        d[f'lutut_{s}'] = lipat(p, (t - L) / .055 + .6 * np.sin(an) + an / 6.283, .055, 1.5 * garis(t - L, .085) * halus(-.35, .4, np.sin(an)) * sisi, 60 + m, .4, False, .5)
        d[f'sepatu_{s}'] = lipat(p, t2 / .055 + .35 * np.cos(an) + an / 6.283, .055, 1.5 * garis(t2 - L2 + .075, .065) * sisi, 70 + m, .4, False, .6)
    return jumlahLipat(d)


def jahit(h, d, kerut_p, dalam=.0011):
    """Alur jahitan + jahitan tepi sejajar + kerut kecil di sekitarnya."""
    h = h - dalam * garis(d, .0022) + .00035 * garis(np.abs(d) - .0065, .0016)
    return h + .0007 * garis(d, .016) * derau(kerut_p, 190, 5)


def tempat(z, i, w):
    """Timpa topeng z (n,7) dengan zona i berbobot w."""
    z *= (1 - w)[:, None]; z[:, i] += w


def lengkungAx(p, J, a, b):
    A, B = J[IDX[a]], J[IDX[b]]; L = np.linalg.norm(B - A); d = (B - A) / L; t = (p - A) @ d
    return t, L, p - A - t[:, None] * d, d


def jaket(p, W, J):
    n = len(p); z = np.zeros((n, 7)); z[:, 0] = 1; h = .00022 * derau(p, 260, 1) + .0003 * derau(p, 110, 2)
    x, y, zz = p.T; ax = np.abs(x); belakang = zz > .010
    lg = np.zeros(n)
    for s in ('ka', 'ki'): lg += W[:, [IDX[f'{q}_{s}'] for q in ('ketiak', 'lengan', 'siku', 'hasta', 'gelang', 'tangan')]].sum(1)
    badan = lg < .5
    # potongan bahu (yoke): belakang datar, depan turun ke ketiak
    yk = np.where(belakang, y - (1.395 + .10 * ax), y - (1.375 + .22 * ax)); h = np.where(badan | (ax < .24), jahit(h, yk, p), h)
    tempat(z, 1, lembut(-yk) * (lg < .97))
    # lubang lengan
    dl = (lg - .5) * .09; h = jahit(h, dl, p)
    # lengan: warna 2 mulai dari siku ke bawah + panel luar; jahitan bawah lengan
    for s, m in (('ka', 1), ('ki', -1)):
        t, L, rad, d = lengkungAx(p, J, f'lengan_{s}', f'hasta_{s}'); t2, L2, rad2, d2 = lengkungAx(p, J, f'hasta_{s}', f'tangan_{s}')
        sisi = (x * m > .1) & (lg > .5); g = np.full(n, 1.0); g[sisi] = (.05 - t2)[sisi]
        tempat(z, 2, lembut(g) * sisi); h = np.where(sisi, jahit(h, g, p), h)
        # penguat siku
        # manset: pita velcro
        g = np.where(sisi, np.abs(t2 - (L2 - .030)) - .012, 1); h += .0012 * lembut(g, .002); tempat(z, 4, lembut(g) * .85 * sisi)
        # jahitan belakang lengan
        bl = np.cross(d, Z); u = np.where(t > L, rad2 @ np.array([0, 0, 1.0]), rad @ np.array([0, 0, 1.0])); v = np.where(t > L, rad2 @ bl, rad @ bl)
        h = np.where(sisi & (u > 0), jahit(h, v * m - .008, p), h)
        # emblem lengan kecil
        g = np.where(sisi, np.maximum(np.abs(t - .13) - .014, np.abs(u + .0) - .014), 1) if s == 'ki' else np.ones(n)
        tempat(z, 6, lembut(g) * (v * m < 0)); h += .0008 * lembut(g, .002) * (v * m < 0)
    # panel samping
    g = np.abs(zz - .008) - (.030 + .035 * halus(1.30, .85, y)); sm = badan & (y < 1.36)
    h = np.where(sm, jahit(h, g, p), h); tempat(z, 3, lembut(g) * sm)
    # tepi bawah: kelim + serut
    g = y - (.838 - .12 * zz + .030); h = np.where(badan, jahit(h, g, p), h); h += np.where(badan, .0009 * lembut(g, .004), 0)
    # belakang: jahitan tengah pinggang melengkung + logo kecil di bawah kerah
    g = np.where(belakang & badan, y - (1.075 - .35 * x ** 2 / .2), 1); h = jahit(h, g, p)
    logo = np.where(belakang & badan, np.maximum(np.abs(x) - .036, np.abs(y - 1.452) - .0065), 1); huruf = (np.sin(x * 420) > -.35)
    tempat(z, 6, lembut(logo) * huruf); h += .0004 * lembut(logo) * huruf
    # depan: ritsleting utama, saku dada dan saku tangan
    dp = ~belakang & badan
    g = np.where(dp | ((zz < .0) & (y > 1.5)), np.abs(x) - .0055, 1); tempat(z, 6, lembut(g)); h += .0016 * lembut(g, .002) + .0008 * lembut(np.where(dp, np.abs(x) - .018, 1), .003)
    for g in (np.maximum(np.abs(x + .075 - .10 * (y - 1.33)) - .0035, np.abs(y - 1.33) - .075), np.maximum(np.abs(ax - .118 - .28 * (y - 1.0)) - .0035, np.abs(y - 1.0) - .085)):
        g = np.where(dp, g, 1); tempat(z, 6, lembut(g)); h -= .0016 * lembut(g, .0025); h += .0008 * lembut(g - .008, .003)
    # kerah: garis jahitan pangkal
    g = np.where(ax < .12, y - (1.535 - .10 * zz), 1); h = jahit(h, g, p); tempat(z, 0, lembut(-g) * (ax < .12))
    k = .05 + .30 * garis(dl, .035) * (y < 1.42) + .12 * garis(y - 1.05, .10) * badan
    for s, m in (('ka', 1), ('ki', -1)):
        t, L, _, _ = lengkungAx(p, J, f'lengan_{s}', f'hasta_{s}'); k += (.55 * garis(t - L, .075) + .15 * garis(t - L - .20, .07)) * ((x * m > .1) & (lg > .5))
    return h, z, kusutKain(p, np.minimum(k, 1)), lipatJaket(p, J, lg)


def celana(p, W, J):
    n = len(p); z = np.zeros((n, 7)); z[:, 0] = 1; h = .00022 * derau(p, 260, 3) + .0003 * derau(p, 100, 4); k = np.full(n, .08)
    x, y, zz = p.T; ax = np.abs(x)
    for s, m in (('ka', 1), ('ki', -1)):
        t, L, rad, d = lengkungAx(p, J, f'paha_{s}', f'betis_{s}'); t2, L2, rad2, d2 = lengkungAx(p, J, f'betis_{s}', f'kaki_{s}')
        sisi = x * m > 0; bw = t > L; r = np.where(bw[:, None], rad2, rad); luar = np.cross(d, [0, 0, 1.0]) * -1; luar *= np.sign(luar[0]) * m
        u, v = r @ luar, r[:, 2]; ang = np.arctan2(v, u)             # 0 = sisi luar, +90 = belakang
        rr = np.hypot(u, v)
        # panel luar (warna 1) sepanjang tungkai
        g = np.where(sisi, np.abs(ang - .12) * rr - (.020 + .012 * np.clip(t / L, 0, 1)), 1); h = np.where(sisi & (t > .05), jahit(h, g, p), h); tempat(z, 1, lembut(g) * (t > .05))
        # ritsleting ventilasi di paha luar
        g = np.where(sisi, np.maximum(np.abs(ang - .12) * rr - .0035, np.abs(t - .22) - .13), 1); tempat(z, 6, lembut(g)); h -= .0015 * lembut(g, .0025); h += .0009 * lembut(g - .009, .003)
        # jahitan dalam
        h = np.where(sisi, jahit(h, (np.pi - np.abs(ang)) * rr, p), h)
        k += (.5 * garis(t - L, .07) * (v > 0) + .15 * garis(t2 - L2 + .07, .07) * bw) * sisi      # belakang lutut, atas sepatu, lipat paha
        # potongan lutut depan; belakangnya polos
        for q in (L - .085, L + .095):
            g = np.where(sisi & (ang < -.4), t - q - .02 * np.cos(ang), 1); h = jahit(h, g, p, .0009)
        # penguat bawah: sisi dalam dan keliling hem
        g = np.where(sisi, np.maximum(L2 - .115 + .10 * halus(1.2, 2.6, np.abs(ang)) * -1 - t2, 0 * t2 - 1), 1); tempat(z, 2, lembut(g) * sisi * (t > L)); h = np.where(t > L, jahit(h, np.where(sisi, g, 1), p), h)
        # saku belakang berpenutup
        cx, cy = m * .082, .925; g = np.where(zz > .02, np.maximum(np.abs(x - cx) - .058, np.abs(y - cy - .02) - .024), 1)
        h += .0018 * lembut(g, .002); g2 = np.where(zz > .02, np.maximum(np.abs(x - cx) - .056, np.abs(y - cy + .045) - .075), 1); h += .0010 * lembut(g2, .003); h = jahit(h, np.abs(g2) + .001, p, .0005)
        # saku paha
        g = np.where(sisi & (v < 0), np.maximum(np.abs(t - .27) - .07, np.abs(ang + .75) * rr - .045), 1); h += .0010 * lembut(g, .003); h += .0010 * lembut(np.maximum(g, t - .235), .002)
    h = jahit(h, np.where(zz > 0, x, 1) + 0 * x, p)
    return h, z, kusutKain(p, np.minimum(k, 1)), lipatCelana(p, J)


def tudung(p):
    n = len(p); z = np.zeros((n, 7)); z[:, 0] = 1
    h = .0004 * derau(p, 150, 7); h = jahit(h, np.abs(p[:, 0]) - .045, p); tempat(z, 1, lembut(np.abs(p[:, 0]) - .045) * .0)
    b = lipat(p, (p[:, 1] - .5 * p[:, 2]) / .055 + 8 * p[:, 0] ** 2, .055, .8, 75, .6)
    return h, z, kusutKain(p, .2), np.stack([b] * 3, 1)
