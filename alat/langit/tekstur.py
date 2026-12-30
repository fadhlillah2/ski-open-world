"""Tahap 3: tekstur polar-log gunung jauh -> OLAH/pano_{normal,bahan,bayang}.png. Pakai: python -I tekstur.py dekat OLAH, lalu python -I tekstur.py jauh OLAH

pano_normal = normal x, normal z, keterbukaan; pano_bahan = hutan, batu, bangunan/air; pano_bayang = bayang pagi, senja.
Dua proses terpisah supaya puncak memorinya rendah: dekat (swissALTI3D 4 m) menulis dekat*.npy, jauh (GLO-30) mencampurnya.
Baris 0 = v 0 (tidak dibalik). Arah matahari terpanggang di sini, harus sama dengan PANO.azPagi dan azSenja di public/js/render/langit.js.
"""
import sys
import cv2
import numpy as np

TAHAP, OLAH = sys.argv[1:3]
W, T, LUAR = 8192, 1536, 60000.
R, RD = 66000, 10400
BLOK = 128
derau = np.random.default_rng(5).random((1024, 1024)).astype("f4")
th = (np.arange(W) + 0.5) / W * 2 * np.pi
sx, sz = np.sin(th), -np.cos(th)
Rs = 2048 / np.maximum(abs(sx), abs(sz))
L = np.log(LUAR / Rs)
K = int(np.ceil(T * np.max(np.log(RD / 2048) / L)))  # baris yang terjangkau DEM dekat


def G(a, q):
    return cv2.GaussianBlur(a, (0, 0), q)


def halus(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def koord(a, b):
    v = (np.arange(a, b) + 0.5) / T
    r = (Rs[None] * np.exp(v[:, None] * L[None])).astype("f4")
    return r, (sx[None] * r).astype("f4"), (sz[None] * r).astype("f4")


def bayang(y, s, az, el, lunak):
    n = y.shape[0]
    a, t, c = np.deg2rad(az), np.tan(np.deg2rad(el)), (n - 1) / 2
    ux, uz = np.sin(a), -np.cos(a)
    M = np.array([[ux, -uz, c - (ux - uz) * c], [uz, ux, c - (uz + ux) * c]], "f4")
    yr = cv2.warpAffine(y, M, (n, n), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    u = np.arange(n, dtype="f4") * s
    for j in range(0, n, 256):  # per blok dan di tempat supaya puncak memorinya rendah
        q = yr[j:j + 256]
        m = np.maximum.accumulate((q - u * t)[:, ::-1], 1)[:, ::-1]
        q[:] = halus(-0.8 * lunak, 0.3 * lunak, q - (np.concatenate([m[:, 1:], m[:, -1:]], 1) + u * t))
    return cv2.warpAffine(yr, M, (n, n), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def alur(y, s):
    """Derau yang diseret sepanjang garis jatuh: alur longsor dan rusuk yang mengikuti kemiringan. Kembali (bidang, ukuran sel m)."""
    k = 3 if s < 10 else 2
    n = y.shape[0] // k
    a = G(cv2.resize(y, (n, n), interpolation=cv2.INTER_AREA), 2.0)
    gz, gx = np.gradient(a)
    l = np.hypot(gx, gz) + 1e-4
    gx /= l
    gz /= l
    del a, l
    d = G(np.random.default_rng(11).random((n, n)).astype("f4"), 1.0)
    o = np.zeros_like(d)
    j = np.arange(n, dtype="f4")
    x0, z0 = np.meshgrid(j, j)
    baca = lambda t, x, z: cv2.remap(t, x, z, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    for arah in (1, -1):
        x, z = x0.copy(), z0.copy()
        for _ in range(26 if s < 10 else 12):
            u, v = baca(gx, x, z), baca(gz, x, z)
            x += arah * u
            z += arah * v
            o += baca(d, x, z)
    o -= G(o, 12)
    o /= o.std()
    return o, s * k


def tingkat(dem, s, wc, sw, r, baris):
    """Bidang bahan satu tingkat DEM (radius r m) untuk baris tekstur pertama; float16 supaya hemat memori."""
    y = np.load(f"{OLAH}/{dem}.npy")
    dekat = s < 10

    def P(a, sel=s):
        o = np.empty((baris, W), "f2")
        for b in range(0, baris, BLOK):
            _, x, z = koord(b, min(baris, b + BLOK))
            o[b:b + BLOK] = cv2.remap(a, (x + r) / sel, (z + r) / sel, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        return o

    pagi = P(bayang(y, s, 128, 22, 6 + s * 0.6))
    senja = P(bayang(y, s, 232, 9, 6 + s * 0.6))
    l = G(y, 1.1 if dekat else 0.8)
    l -= G(y, 6 if dekat else 4)
    l /= 6 if dekat else 12
    LENGK = P(l)
    # cekungan selebar ~60 m: positif di alur dan kuloar, negatif di rusuk
    l = G(y, 60 / s)
    l -= y
    l /= 22
    np.clip(l, -1, 1, out=l)
    CEKUNG = P(l)
    del l
    b = np.zeros_like(y)
    for q in (24, 120, 500) if dekat else (120, 360, 1080):
        g = G(y, q / s)
        g -= y
        g /= q * 0.55
        np.clip(g, -0.5, 1, out=g)
        b += g / 3
        del g
    np.maximum(b, 0, out=b)
    b *= -0.85
    b += 1
    np.clip(b, 0, 1, out=b)
    buka = P(b)
    del b
    gz, gx = np.gradient(y, s)
    lr = np.hypot(gx, gz)
    LERENG = P(G(lr, 0.7))
    if dekat:
        del gx, gz
        # salju mengisi lekuk: haluskan kecuali tebing
        t = G(lr, 1.2)
        del lr
        ys, a = G(y, 2.6), G(y, 0.7)
        for j in range(0, len(y), 256):
            q = slice(j, j + 256)
            ys[q] += (a[q] - ys[q]) * halus(0.85, 1.35, t[q])
        del t, a
        gz, gx = np.gradient(ys, s)
        del ys
    GX, GZ = P(gx), P(gz)
    del gx, gz
    TINGGI = P(y)
    al, sa = alur(y, s)
    del y
    ALUR = P(al, sa)
    az, ax = np.gradient(al, sa)
    del al
    AX, AZ = P(ax, sa), P(az, sa)
    del ax, az
    wc = np.load(f"{OLAH}/{wc}.npy")
    HUTAN, KOTA, AIR = [P(G((wc == c).astype("f4"), 0.9), sw) for c in (10, 50, 80)]
    del wc
    keluar = [np.empty((baris, W), "f2") for _ in range(5)]
    for b in range(0, baris, BLOK):
        e = min(baris, b + BLOK)
        rr, x, z = koord(b, e)
        gx, gz, lr, lengk, ck, yy, hutan, kota, air, al, ax, az = [
            a[b:e].astype("f4") for a in (GX, GZ, LERENG, LENGK, CEKUNG, TINGGI, HUTAN, KOTA, AIR, ALUR, AX, AZ)]
        curam = halus(0.35, 0.65, lr)

        def D(skala, putar):
            c, s_ = np.cos(putar), np.sin(putar)
            return cv2.remap(derau, (((x * c + z * s_) / skala) % 1023).astype("f4"), (((z * c - x * s_) / skala) % 1023).astype("f4"), cv2.INTER_CUBIC) - 0.5

        hls = 1 / np.sqrt(1 + (rr / 9000) ** 2)
        f = D(180, .4) + 0.6 * D(75, 1.1) + 0.45 * D(33, 2.) + 0.45 * D(15, .8) * hls + 0.35 * D(7, 1.7) * hls
        strata = np.sin((yy + 18 * D(260, .2)) / 11) * 0.5 + np.sin((yy + 30 * D(400, 2.2)) / 27) * 0.5
        # batu mengikuti kemiringan: dinding curam gundul, rusuk menyembul, alur dan undakan menahan salju
        teras = strata * halus(0.75, 1.15, lr)
        if dekat:
            batu = (lr - 1.00 + 0.11 * f + 0.20 * teras + 1.3 * np.clip(lengk, -.35, .35) - 0.42 * ck + 0.13 * al * curam) / 0.20
        else:
            batu = (lr - 0.86 + 0.14 * f + 0.20 * teras + 1.5 * np.clip(lengk, -.2, .3) - 0.38 * ck + 0.13 * al * curam) / 0.20
        batu = np.clip(batu, 0, 1) * np.clip((yy + 350) / 300, 0.25, 1)
        # tutupan hutan yang rata, pohonnya digambar shader; batas atasnya menurut ketinggian, turun di alur longsor,
        # dan di lereng curam alurnya membelah hutan sampai ke kaki
        f2 = 0.7 * D(330, .7) + 0.45 * D(120, 1.9) + 0.3 * D(45, .1)
        h2 = np.clip((hutan + 0.30 * f2 - 0.75 * ck - 0.28) / 0.18, 0, 1) * np.clip((1.5 - lr) / 0.35, 0, 1) * np.clip((560 + 110 * D(300, .9) - 170 * ck - 140 * al * curam - yy) / 70, 0, 1) * (1 - halus(0.7, 1.3, al) * curam)
        h2 *= 1 - 0.45 * halus(180, 560, yy)
        batu *= 1 - h2
        k = np.clip(lr - 0.45, 0, 0.8) * hls * (0.08 if dekat else 0.35)
        nx = -(gx - 3.0 * curam * ax + k * 0.4 * (D(60, .3) + D(26, 1.3)))
        nz = -(gz - 3.0 * curam * az + k * 0.4 * (D(60, 2.3) + D(26, .7)))
        l = 1 / np.sqrt(1 + nx * nx + nz * nz)
        for o, a in zip(keluar, (nx * l, nz * l, h2, batu, np.maximum(kota * 0.49, ((air > 0.5) & (yy < 200)) * 1.0))):
            o[b:e] = a
    nx, nz, h2, batu, k = keluar
    return [nx, nz, buka, h2, batu, k, pagi, senja]


def simpan(nama, *rgb):
    cv2.imwrite(f"{OLAH}/{nama}.png", cv2.merge([np.clip(np.round(a.astype("f4") * 255), 0, 255).astype("u1") for a in rgb[::-1]]), [cv2.IMWRITE_PNG_COMPRESSION, 1])


if TAHAP == "dekat":
    for i, a in enumerate(tingkat("y4", 4, "wc10", 10, RD, K)):
        np.save(f"{OLAH}/dekat{i}.npy", a)
    sys.exit()
hasil = tingkat("y30", 30, "wc30", 30, R, T)
dekat = [np.load(f"{OLAH}/dekat{i}.npy", mmap_mode="r") for i in range(8)]
for b in range(0, K, BLOK):
    e = min(K, b + BLOK)
    _, x, z = koord(b, e)
    w = (1 - halus(8800, 10100, np.maximum(abs(x), abs(z)))).astype("f4")
    for a, c in zip(hasil, dekat):
        a[b:e] = a[b:e] + (c[b:e].astype("f4") - a[b:e]) * w
nx, nz, buka, hutan, batu, kota, pagi, senja = hasil
simpan("pano_normal", nx * .5 + .5, nz * .5 + .5, buka)
simpan("pano_bahan", hutan, batu, kota)
pagi, senja = [cv2.resize(a.astype("f4"), (W // 2, T // 2), interpolation=cv2.INTER_AREA) for a in (pagi, senja)]
simpan("pano_bayang", pagi, senja, pagi)
