"""Bagian kaku (sepatu, helm, kacamata, ransel, pengikat, tongkat) sebagai SDF. Koordinat = pose kanonik, sisi kanan."""
import numpy as np
from sdf import *
from inti import halus

# id bahan (dipakai topeng warna): lihat BAHAN di susun.py
PLASTIK, PLASTIK2, KARET, LOGAM, TALI, KULIT, LENSA, BINGKAI, KAINR, KAINR2, BUSA = range(11)

XS = 0.105; ALAS = 0.030


def lengkung(z, ti):
    return np.interp(z, [t[0] for t in ti], [t[1] for t in ti])


def sepatu(P):
    """Sepatu ski kanan; tumit z=+.095, ujung z=-.222."""
    p = P - np.array([XS, ALAS, 0]); q = p.copy(); r = Rakit()
    # cangkang bawah: penampang per z, lebar dan tinggi berubah
    zt = [-.230, -.215, -.19, -.15, -.10, -.05, 0, .05, .085, .10]
    w = lengkung(q[:, 2], list(zip(zt, [.012, .031, .041, .0475, .0495, .0465, .0425, .041, .035, .020])))
    hh = lengkung(q[:, 2], list(zip(zt, [.030, .050, .062, .073, .088, .112, .150, .150, .150, .140])))
    ge = .003 * np.sin(np.clip((-q[:, 2] - .02) / .2, 0, 1) * np.pi)      # bengkok ke dalam di depan
    x = q[:, 0] + ge
    yy = q[:, 1]; k = 3.2
    tengahY = np.minimum(.030, hh * .5)
    naik = np.where(yy > tengahY, (yy - tengahY) / np.maximum(hh - tengahY, .01), (tengahY - yy) / np.maximum(tengahY - .010, .004))
    g = (np.abs(x / w) ** k + np.abs(naik) ** k) ** (1 / k)
    bawah = (g - 1) * np.minimum(w, .045)
    bawah = smaks(bawah, np.maximum(-.224 - q[:, 2], q[:, 2] - .092), .012)
    r.tambah(bawah, PLASTIK)
    # pergelangan + manset (condong 0 di pose kanonik)
    c = np.array([0, 0, .028])
    def tabung(y0, y1, rx0, rx1, rz0, rz1, dz0=0, dz1=0):
        t = np.clip((yy - y0) / (y1 - y0), 0, 1)
        rx = rx0 + (rx1 - rx0) * t; rz = rz0 + (rz1 - rz0) * t; cz = c[2] + dz0 + (dz1 - dz0) * t
        e = ((np.abs(x / rx)) ** 2.5 + (np.abs((q[:, 2] - cz) / rz)) ** 2.5) ** (1 / 2.5)
        return np.maximum((e - 1) * np.minimum(rx, rz), np.maximum(y0 - yy, yy - y1)), e
    leher_, _ = tabung(.06, .16, .044, .047, .062, .060)
    r.tambah(leher_, PLASTIK, .02)
    man, _ = tabung(.118, .300, .0535, .0660, .068, .070, .0, -.004)
    dalam, _ = tabung(.10, .34, .044, .0560, .058, .060, .0, -.004)
    man = smaks(man, -(dalam + .0), .004)
    # tepi manset depan lebih rendah, spoiler belakang lebih tinggi
    man = smaks(man, yy - (.268 + .030 * halus(-.02, .06, q[:, 2])), .006)
    r.tambah(man, PLASTIK2)
    lid, _ = tabung(.10, .325, .046, .058, .060, .062, .0, -.004)
    r.tambah(smaks(lid, yy - (.300 + .022 * halus(-.02, .06, q[:, 2])), .008), BUSA)
    lidah = kapsul(p, [0, .14, -.036], [0, .335, -.045], .030, .036)
    r.tambah(smaks(lidah, yy - .345, .01), BUSA, .006)
    r.ukir(kapsul(p, [0, .29, .02], [0, .5, .015], .044))
    # celah tumpang-tindih cangkang depan
    r.ukir(np.maximum(np.abs(x + .012 - .02 * (q[:, 2] + .1)) - .0011, np.maximum(-.185 - q[:, 2], q[:, 2] + .035)) - .0004, .002)
    # sol karet: ujung dan tumit bertapak
    sol = np.maximum(np.abs(x) - np.minimum(w * .90, .036), np.abs(yy - .008) - .0095)
    tapak = np.where((q[:, 2] > .012) | (q[:, 2] < -.105), 0, .004)
    sol = np.maximum(sol, np.maximum(-.2275 - q[:, 2], q[:, 2] - .0965)) - .001
    alur = np.maximum(np.abs(((q[:, 2] + .5) % .022) - .011) - .004, yy - .004)
    sol = np.maximum(np.maximum(sol, -alur), (tapak - yy))
    r.tambah(sol, KARET)
    # gesper: 2 di kaki, 2 di manset; tuas di sisi luar (+x)
    for z, y, miring, ma in ((-.128, .072, .30, 0), (-.050, .118, .55, 0), (None, .175, .10, 1), (None, .245, .06, 1)):
        if ma:
            tt = (y - .118) / .182; rx = .0535 + .0125 * tt; pu = np.array([rx + .0045, y, -.012]); aw = np.array([rx * .30, y + .006, -.0455])
            R = rot(Y, -.18)
            r.tambah(kotak(p, pu, [.0042, .0085, .030], .003, R), LOGAM)
            r.tambah(kapsul(p, pu + [0, 0, -.026], aw, .0032), LOGAM)
            r.tambah(kotak(p, [-rx * .25, y + .004, -.0475], [.017, .0075, .0035], .002, rot(X, .05)), LOGAM)
        else:
            wz = np.interp(z, zt, [.012, .031, .041, .0475, .0495, .0465, .0425, .041, .035, .020])
            R = rot(X, -miring)
            r.tambah(kotak(p, [wz + .001, y * .72, z + .010], [.0042, .0080, .025], .003, R), LOGAM)
            r.tambah(kapsul(p, [wz + .001, y * .78, z - .008], [.004, y + .009, z - .006], .003), LOGAM)
            r.tambah(kotak(p, [-.012, y + .006, z - .004], [.015, .004, .008], .002, rot(X, .35)), LOGAM)
    # tali kekang atas (velcro)
    t_, e_ = tabung(.292, .328, .0625, .0635, .0690, .0690, 0, -.004)
    r.tambah(np.maximum(t_, -(e_ - .93) * .06), TALI)
    # baut engsel
    for s in (1, -1):
        r.tambah(elips(p, [s * .0525, .135, .030], [.006, .013, .013]), LOGAM)
    return r.d, r.id


# ---- kepala ----
def cangkangHelm(p, t=0.0):
    """Bentuk luar helm; t = tebal tambahan. Belakang sedikit menonjol, samping agak rata."""
    q = p - np.array([0, 1.742, .004]); r = np.array([.1085, .124, .134]) + t
    a = np.abs(q / r); a[:, 1] = np.where(q[:, 1] < 0, a[:, 1] * .62, a[:, 1])      # sisi bawah hampir tegak
    e = (a[:, 0] ** 2.35 + a[:, 1] ** 2.35 + a[:, 2] ** 2.35) ** (1 / 2.35)
    return (e - 1) * .115


def helm(P):
    p = P; x, y, z = p.T; ax = np.abs(x); r = Rakit()
    luar = cangkangHelm(p)
    # tepi bawah: dahi tinggi, turun di pelipis ke bawah telinga, tengkuk sedang
    tepi = np.interp(z, [-.14, -.085, -.045, -.02, .03, .075, .14], [1.772, 1.768, 1.742, 1.690, 1.678, 1.668, 1.676])
    bibir = smaks(luar, (tepi - y) * .8, .012)
    rongga = cangkangHelm(p, -.017)
    r.tambah(smaks(bibir, -rongga, .003), PLASTIK)
    # cangkang atas berundak (dua warna) + garis lipat
    atas = np.maximum(cangkangHelm(p, .0035), -(y - (1.748 + .20 * np.maximum(z, 0) * .5 + .012 * (ax / .1) ** 2)))
    r.tambah(smaks(atas, -rongga, .003), PLASTIK2, .0015)
    # ventilasi kecil: 2 baris atas + 1 pasang belakang
    for xx, z0, z1, w in ((.028, -.066, -.034, .0045), (.028, .012, .048, .0045), (.060, -.040, -.012, .0042)):
        d = np.maximum(np.hypot(ax - xx, np.maximum(np.maximum(z0 - z, z - z1), 0)) - w, -(y - 1.76))
        r.ukir(np.maximum(d, -(cangkangHelm(p) + .010)), .003, BUSA)
    for xx in (.036,):
        d = np.maximum(np.hypot(ax - xx - (y - 1.74) * .12, np.maximum(np.abs(y - 1.785) - .008, 0)) - .0042, .04 - z)
        r.ukir(np.maximum(d, -(cangkangHelm(p) + .009)), .003, BUSA)
    # pelindung telinga lunak
    tl = elips(np.c_[ax, y, z], [.080, 1.672, .004], [.020, .046, .042]); r.tambah(tl, KAINR, .004)
    # pengatur tengkuk
    r.tambah(kotak(p, [0, 1.668, .110], [.030, .016, .010], .008, rot(X, -.25)), BUSA, .003)
    r.tambah(elips(p, [0, 1.668, .121], [.017, .017, .008]), KARET)
    # klip tali kacamata di belakang
    r.tambah(kotak(p, [0, 1.722, .1375], [.013, .016, .0045], .003, rot(X, -.12)), KARET)
    # tali dagu
    for s in (1, -1):
        r.tambah(np.maximum(polisegmen(p, [[s * .083, 1.655, -.004], [s * .064, 1.622, -.045], [s * .022, 1.600, -.080], [0, 1.597, -.086]], .0085), np.abs(cangkangHelm(p, -.03)) * 0 - 1), TALI)
    return r.d, r.id


def kacamata(P):
    """Bingkai + lensa bola lebar."""
    p = P; x, y, z = p.T; ax = np.abs(x); r = Rakit()
    c = np.array([0, 1.727, .002])
    q = p - c; e = np.sqrt((x / .104) ** 2 + (q[:, 1] / .150) ** 2 + (q[:, 2] / .128) ** 2); kulitL = (e - 1) * .118
    # garis bentuk muka: persegi membulat dengan lekuk hidung
    ty = q[:, 1] + .004; hd = halus(.030, .0, ax) * halus(.0, -.045, ty) * .022
    b = (np.abs(ax / .094) ** 4 + np.abs(ty / (.049 - hd)) ** 4) ** .25
    muka = (b - 1) * .046; depan = z + .028
    lensa = smaks(np.maximum(np.abs(kulitL) - .003, depan), muka + .007, .004)
    bing = smaks(np.maximum(np.abs(kulitL + .013) - .0125, depan), muka, .006)
    bing = smaks(bing, -np.maximum(muka + .014, -(kulitL + .001)), .003)
    r.tambah(bing, BINGKAI); r.tambah(lensa, LENSA)
    busa = smaks(np.maximum(np.abs(kulitL + .030) - .010, depan - .010), np.abs(muka + .006) - .010, .004); r.tambah(busa, BUSA)
    return r.d, r.id


def taliKacamata(P, luar):
    """Pita melingkar di atas permukaan 'luar' (fungsi jarak)."""
    x, y, z = P.T; yt = 1.728 + .02 * np.clip(-z, -.05, .1) - .004
    d = smaks(np.abs(luar(P) - .0025) - .0022, np.abs(y - yt) - .0195, .002)
    return np.maximum(d, -.062 - z), np.full(len(P), TALI)


def kupluk(P, dKepala):
    x, y, z = P.T; r = Rakit()
    miring = 1.722 + np.interp(z, [-.12, 0, .11], [.038, .0, -.018])
    dk = dKepala(P); r.tambah(smaks(np.maximum(dk - .0125 - .010 * halus(1.80, 1.86, y), -(dk + .004)), miring + .02 - y, .006), KAINR)
    r.tambah(smaks(np.maximum(dk - .0185, -(dk + .002)), np.abs(y - miring - .026) - .027, .008), KAINR2)
    return r.d, r.id


# ---- sarung tangan kanan menggenggam gagang (sumbu gagang = Z dunia kanonik) ----
TGN = np.array([.580, 1.080, 0.0]); U_ = np.array([1, -1, 0]) / 2 ** .5; N_ = np.array([-1, -1, 0]) / 2 ** .5
GENGGAM = (.082, .040)      # pusat gagang relatif pergelangan: sepanjang buku jari, ke arah telapak


def sarung(P):
    q = P - TGN; a, b, t = q @ U_, q @ N_, -q[:, 2]; p = np.c_[a, b, t]; r = Rakit()
    d = kotak(p, [.044, .009, .0], [.046, .0185, .045], .017)
    for tt, k in ((.0345, .97), (.0118, 1.04), (-.0115, 1.0), (-.0340, .88)):
        c = np.array([.082, .040]); tk = np.array([[.080, .007], [.108, .016], [.1145, .040], [.100, .0640], [.078, .068], [.063, .056]])
        tk = c + (tk - c) * (1 + (k - 1) * .6); j = polisegmen(p, np.c_[tk, np.full(len(tk), tt)], np.array([.0136, .0128, .0136, .0122, .0126, .0112]) * (.5 + .5 * k))      # buku jari lebih tebal daripada ruasnya
        d = smin(d, j, .0016)
    ib = polisegmen(p, [[.018, .022, .034], [.044, .030, .0600], [.072, .038, .0800], [.100, .046, .0740], [.108, .048, .0600]], [.0200, .0180, .0175, .0150, .0125]); d = smin(d, ib, .005)      # ibu jari rebah menutup ujung gagang
    leher_ = np.hypot(b - .006, t * .86) - np.interp(a, [-.08, -.03, .0, .03], [.047, .041, .034, .036]); d = smin(d, smaks(leher_, np.maximum(-.082 - a, a - .030), .004), .012)
    dalam = np.hypot(b - .006, t * .86) - np.interp(a, [-.08, -.03], [.043, .036]); d = smaks(d, -np.maximum(dalam, a + .035), .002)
    # jahitan: punggung tangan ke tiap jari, melintang di buku jari, dan sisi luar; kerut di pergelangan
    for tt in (.0232, .0002, -.0228): d = d + .0016 * np.exp(-((t - tt) / .0011) ** 2) * (b < .004) * (a > .012)
    d = d + .0012 * np.exp(-((a - .050 - .006 * np.cos(t * 60)) / .0011) ** 2) * (b < .0) - .0016 * np.sin(a * 420 + 9 * t + 40 * b) * np.exp(-((a + .034) / .022) ** 2)
    telapak = (b > .019 + .30 * np.maximum(a - .085, 0)) & (a > -.012)
    r.tambah(d, KAINR); r.id[telapak] = KAINR2
    pita = np.maximum(np.hypot(b - .006, t * .86) - np.interp(a, [-.03, .0, .03], [.0435, .0365, .0385]), np.abs(a + .008) - .011); r.tambah(pita, TALI, .002)
    r.tambah(polisegmen(p, [[-.006, .036, .012], [.010, .060, .030], [.030, .066, .046], [.022, .052, .050], [.004, .040, .030]], .0032), TALI)      # tali tongkat yang melonggar
    r.tambah(kotak(p, [-.008, -.031, .004], [.012, .004, .017], .003), KARET)
    r.tambah(kotak(np.c_[a, b + .0022 * np.cos(t * 267), t], [.072, -.0095, .0], [.010, .0050, .034], .0048), KAINR2, .004)      # bantalan buku jari
    return r.d, r.id


# ---- ransel ----
def ransel(P):
    x, y, z = P.T; ax = np.abs(x); r = Rakit()
    t = np.clip((y - 1.04) / .47, 0, 1)
    x = x + .010 * np.sin(y * 9); ax = np.abs(x)      # isinya tak rata: miring ke satu sisi, bawahnya menggantung
    lebar = np.interp(t, [0, .15, .6, .9, 1], [.130, .146, .143, .130, .108]); tebal = np.interp(t, [0, .2, .6, .9, 1], [.076, .092, .074, .054, .042]) + .009 * np.sin(17 * x + 13 * y) + .007 * np.sin(37 * y - 15 * x)
    zb = np.interp(y, [1.04, 1.2, 1.35, 1.52], [.146, .150, .160, .128])        # bidang punggung
    q = np.stack([ax / lebar, np.abs(y - 1.268) / .246, np.abs(z - zb - tebal) / tebal], 1)
    e = (q[:, 0] ** 3.6 + q[:, 1] ** 5 + q[:, 2] ** 3.6) ** (1 / 3.6)
    r.tambah((e - 1) * .06, KAINR)
    # saku depan + penutup atas + ritsleting
    s = np.stack([ax / (lebar * .74), np.abs(y - 1.205) / .125, np.abs(z - zb - tebal * 1.55) / (tebal * .72)], 1)
    r.tambah(((s ** 4).sum(1) ** .25 - 1) * .05, KAINR2, .006)
    for yy, w in ((1.325, .70), (1.415, .86)):
        busur = yy + .018 * (1 - (ax / np.maximum(lebar, .01)) ** 2)
        r.ukir(np.maximum(np.maximum(np.abs(y - busur) - .0030, -(e - .965) * .06), ax - lebar * w), .003, KARET)
    # tali kompresi + pembawa ski diagonal
    for yy in (1.13, 1.30):
        r.tambah(np.maximum(np.abs(y - yy - (z - .2) * .15 - .04 * x) - .006, r.d - .002), TALI)      # melilit badan dan saku
        r.tambah(kotak(np.c_[ax, y, z], [.112, yy + .004, zb.mean() + .138], [.012, .013, .005], .003), KARET)
    r.tambah(kapsul(P, [.100, 1.36, .215], [.106, 1.545, .240], .013, .011), LOGAM)      # batang sekop terselip di samping
    r.tambah(polisegmen(P, [[-.022, 1.492, .165], [-.018, 1.528, .172], [.018, 1.528, .172], [.022, 1.492, .165]], .0055), TALI)
    return r.d, r.id


# ---- pengikat (dipasang ke ski kanan/kiri, koordinat ski: x=0) ----
def pengikat(P):
    p = P; x, y, z = p.T; ax = np.abs(x); q = np.c_[ax, y, z]; r = Rakit()
    r.tambah(kotak(p, [0, .010, -.262], [.036, .011, .052], .005), PLASTIK)
    r.tambah(smin(kotak(p, [0, .034, -.268], [.027, .020, .034], .010), kotak(p, [0, .022, -.300], [.021, .015, .022], .008), .02), PLASTIK2)
    for s in (1, -1): r.tambah(kapsul(p, [s * .012, .046, -.246], [s * .038, .044, -.216], .0085, .0065), PLASTIK)
    r.tambah(kotak(p, [0, .024, -.196], [.030, .004, .030], .002), LOGAM)
    r.tambah(kotak(p, [0, .009, .135], [.036, .010, .085], .004), PLASTIK)
    r.tambah(smin(kotak(p, [0, .050, .124], [.028, .032, .024], .010), kotak(p, [0, .040, .160], [.024, .024, .030], .010), .02), PLASTIK2)
    r.tambah(smin(kapsul(p, [0, .072, .140], [0, .100, .190], .013, .010), kotak(p, [0, .104, .200], [.021, .006, .014], .004, rot(X, -.5)), .01), PLASTIK)
    r.tambah(kotak(p, [0, .062, .098], [.024, .010, .008], .004), PLASTIK)
    r.tambah(kapsul(q, [.047, .012, .05], [.052, .034, .150], .0032), LOGAM)
    r.tambah(kotak(q, [.052, .036, .160], [.005, .008, .017], .003), KARET)
    r.tambah(kotak(q, [.046, .012, .06], [.012, .005, .018], .003), PLASTIK)
    return r.d, r.id


# ---- tongkat: genggaman di titik asal, batang ke -Y ----
def tongkat(P):
    x, y, z = P.T; rr = np.hypot(x, z); r = Rakit()
    gg = np.interp(y, [-.085, -.075, -.045, -.02, .0, .02, .045, .062, .075], [.0125, .0165, .0148, .0160, .0148, .0160, .0150, .0185, .0170])
    r.tambah(smaks((np.hypot(x, z * .88) - gg) * .9, np.maximum(-.088 - y, y - .076), .005), KARET)
    jr = np.interp(y, [-1.2, -1.12, -.9, -.09], [.0052, .0058, .0072, .0088])
    r.tambah(np.maximum(rr - jr, np.maximum(-1.150 - y, y + .07)), PLASTIK)
    r.tambah(np.maximum(rr - np.interp(y, [-1.2, -1.185, -1.15, -1.12], [.0015, .0045, .0075, .0085]), np.maximum(-1.200 - y, y + 1.115)), KARET)
    # keranjang
    sud = np.arctan2(z, x); yb = -1.118 + .012 * (rr / .034) ** 2
    ker = np.maximum(np.abs(y - yb) - .0022, rr - .034 - .0025 * np.cos(6 * sud))
    lub = np.hypot(rr - .021, 0 * rr) - .0065; ker = np.maximum(ker, -np.maximum(lub, .0035 - np.abs(np.sin(3 * sud)) * .01))
    r.tambah(ker, KARET)
    # tali pergelangan (menggantung longgar mengitari sarung tangan)
    pt = [[0, .070, .010], [0, .058, .045], [.012, .020, .078], [.016, -.028, .088], [-.004, -.050, .078], [-.018, -.010, .060], [-.010, .040, .034], [0, .066, .012]]
    from scipy.interpolate import splprep, splev
    tck, _ = splprep(np.array(pt).T, s=0); pt = np.array(splev(np.linspace(0, 1, 20), tck)).T
    r.tambah(polisegmen(P, pt, .0042), TALI)
    return r.d, r.id


KOTAK = {  # fungsi, lo, hi, h
    'sepatu': (sepatu, [.03, .02, -.24], [.19, .40, .12], .0025),
    'sarung': (sarung, [.48, .93, -.110], [.71, 1.19, .075], .002),
    'helm': (helm, [-.125, 1.575, -.15], [.125, 1.885, .155], .0025),
    'kacamata': (kacamata, [-.115, 1.655, -.14], [.115, 1.80, .0], .002),
    'ransel': (ransel, [-.18, .985, .10], [.18, 1.60, .375], .003),
    'pengikat': (pengikat, [-.065, -.005, -.33], [.065, .125, .23], .002),
}

if __name__ == '__main__':
    import sys
    from lihat import gambar
    WARNA = np.array([[.82, .82, .84], [.12, .12, .13], [.05, .05, .05], [.7, .7, .72], [.08, .08, .08], [.75, .55, .45], [.1, .2, .3], [.05, .05, .05], [.2, .25, .3], [.6, .3, .1], [.03, .03, .03]])
    for n in sys.argv[2:]:
        fn, lo, hi, h = KOTAK[n]; v, f, i = ekstrak(fn, lo, hi, h); c = (np.array(lo) + hi) / 2; L = np.max(np.array(hi) - lo) * 1.15
        ms = [(v, f, WARNA[i])]
        if n == 'helm':
            fn, lo, hi, h = KOTAK['kacamata']; v, f, i = ekstrak(fn, lo, hi, h); ms.append((v, f, WARNA[i]))
            v, f, i = ekstrak(lambda P: taliKacamata(P, cangkangHelm), [-.12, 1.69, -.07], [.12, 1.76, .15], .002); ms.append((v, f, (.5, .1, .1)))
        if n == 'sarung':
            fn = lambda P: tongkat((P - TGN - U_ * GENGGAM[0] - N_ * GENGGAM[1]) @ np.stack([X, -Z, Y], 1)); v, f, i = ekstrak(fn, [.45, .90, -.12], [.75, 1.2, .2], .002); ms.append((v, f, WARNA[i]))
        print(n, sum(len(m[0]) for m in ms)); gambar(f'{sys.argv[1]}/k_{n}.png', ms, [(a, e, c, L) for a, e in ((0, 12), (35, 25), (90, 5), (180, 5), (140, 20))], (400, 460))
