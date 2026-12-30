"""Tahap 5: lift, peta permukaan, pohon, batu, bangunan, rambu -> olah/lift.json, permukaan.npz, pohon.npy, batu.npy, tempat.json"""
import json
import math
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from umum import *
from resor import PLAZA, LIFT, JALUR
from rute import ulang

rng = np.random.default_rng(23)
H = np.load(data("dasar_akhir.npy")).astype("f4")
KOR = np.load(data("koridor.npz"))
tepi, idj, arah, lintang = [KOR[k] for k in ("tepi", "idj", "arah", "lintang")]
jalur = json.load(open(data("jalur.json")))
P = np.load(data("petak.npz"))
Pinfo = json.load(open(data("petak.json")))
ax = np.arange(N, dtype="f4") * 2 - 2048
X, Z = np.meshgrid(ax, ax)


def contoh(A, x, z, o=1):
    return nd.map_coordinates(A, [(np.asarray(z) + SETENGAH) / SEL, (np.asarray(x) + SETENGAH) / SEL], order=o, mode="nearest", prefilter=False)


def petak_di_dasar(nama):
    """Rata-rata petak halus ke kisi 2 m."""
    (x0, x1, z0, z1), sel = Pinfo[nama]
    k = round(SEL / sel)
    a = nd.uniform_filter(P[nama], k)[::k, ::k]
    out = np.zeros((N, N), "f4")
    i, j = round((z0 + SETENGAH) / SEL), round((x0 + SETENGAH) / SEL)
    out[i:i + a.shape[0], j:j + a.shape[1]] = a
    return out


def derau(skala, bentuk=(N, N)):
    # derau halus murah: dibuat di kisi kasar lalu diperbesar
    k = max(1, int(skala / SEL / 3))
    a = nd.gaussian_filter(rng.standard_normal((bentuk[0] // k + 8, bentuk[1] // k + 8)), skala / SEL / k)
    a = nd.zoom(a, k, order=1)[: bentuk[0], : bentuk[1]]
    return (a / a.std()).astype("f4")


# ---------- lift ----------
lifts = []
dLift = np.full((N, N), 1e3, "f4")
for l in LIFT:
    a, b = np.array(l["bawah"], float), np.array(l["atas"], float)
    L = float(np.hypot(*(b - a)))
    e = (b - a) / L
    sL, la = (X - a[0]) * e[0] + (Z - a[1]) * e[1], np.abs((Z - a[1]) * e[0] - (X - a[0]) * e[1])
    dLift = np.minimum(dLift, np.hypot(la, np.maximum(0, np.maximum(-sL, sL - L))) - l["koridor"])
    s = np.arange(0, L + 1, 5.0)
    q = a + e * s[:, None]
    h = contoh(H, q[:, 0], q[:, 1])
    t = np.maximum(contoh(tepi, *(q + 4 * np.array([-e[1], e[0]])).T), contoh(tepi, *(q - 4 * np.array([-e[1], e[0]])).T))
    sasar, maks = l["bentang"]
    ruang, dasarT = {"gondola": (9, 14), "kursi": (8, 10), "tarik": (4, 7.5)}[l["jenis"]]
    awal = 45 if l["jenis"] == "gondola" else 26
    n = len(s)
    biaya, dari = np.full(n, 1e18), np.zeros(n, int)
    i0, i1 = int(awal / 5), n - 1 - int(awal / 5)
    biaya[i0] = 0
    halang = np.where(t > -2, 25.0 if l["jenis"] != "tarik" else 0, 0)
    for i in range(i0 + 1, i1 + 1):
        for k in range(max(i0, i - int(maks / 5)), i - 4):
            d = s[i] - s[k]
            tali = np.linspace(h[k], h[i], i - k + 1) + dasarT
            kurang = max(0.0, float((h[k:i + 1] + ruang - tali).max()))
            lekuk = max(0.0, float((tali - dasarT - h[k:i + 1]).max())) * 0.01
            c = biaya[k] + ((d - sasar) / sasar) ** 2 + 0.35 + 0.05 * kurang**2 - lekuk + halang[i]
            if c < biaya[i]:
                biaya[i], dari[i] = c, k
    ix = [i1]
    while ix[-1] != i0:
        ix.append(dari[ix[-1]])
    ix = ix[::-1]
    T = [dasarT] * len(ix)
    lend = {"gondola": 1e-4, "kursi": 1.5e-4, "tarik": 2.5e-4}[l["jenis"]]
    for _ in range(400):
        beres = True
        for m in range(len(ix) - 1):
            i, k = ix[m], ix[m + 1]
            tt = np.linspace(0, 1, k - i + 1)
            y = (h[i] + T[m]) * (1 - tt) + (h[k] + T[m + 1]) * tt - 4 * lend * (s[k] - s[i]) ** 2 * tt * (1 - tt)
            r = h[i:k + 1] + ruang - y
            if r.max() > 0.05:
                w = tt[r.argmax()]
                T[m] += 0.5 * (1 - w)
                T[m + 1] += 0.5 * w
                beres = False
        if beres:
            break
    ar = math.atan2(-e[0], -e[1])
    lifts.append(dict(id=l["id"], nama=l["nama"], jenis=l["jenis"], kecepatan=l["kecepatan"],
                      bawah=dict(x=float(a[0]), z=float(a[1]), arah=round(ar, 4)), atas=dict(x=float(b[0]), z=float(b[1]), arah=round(ar + l["belok"], 4)),
                      menara=[dict(x=round(float(q[i, 0]), 2), z=round(float(q[i, 1]), 2), tinggi=round(float(v), 1)) for i, v in zip(ix, T)],
                      panjang=round(L), naik=round(float(h[-1] - h[0]))))
    print(l["nama"], "L", round(L), "naik", round(float(h[-1] - h[0])), "menara", len(ix), "tinggi maks", round(max(T), 1), "bentang maks", max(np.diff(s[ix])),
          "di jalur", int((halang[ix] > 0).sum()))
json.dump(lifts, open(data("lift.json"), "w"))

# ---------- peta permukaan 2 m ----------
halusH = nd.gaussian_filter(H, 1.0)
lr = lereng(halusH)
tpi15, tpi60 = H - nd.gaussian_filter(H, 7), H - nd.gaussian_filter(H, 30)
gz, gx = np.gradient(nd.gaussian_filter(H, 3), SEL)
elev = H
hadapAngin = np.clip((-gx * -0.9 + -gz * -0.44) / np.sqrt(1 + gx**2 + gz**2), -1, 1)  # angin dari barat-barat laut
mogul = petak_di_dasar("mogul_bobot")
palung = np.clip((petak_di_dasar("mogul_palung") - 0.4) * 1.8 + 0.4, 0, 1)  # kisi 2 m meratakan palung selebar 1 m, jadi kontrasnya dinaikkan
celah = petak_di_dasar("celah_batu")
d1, d2, d3 = derau(40), derau(9), derau(4)
jauhJalur = np.clip(-tepi, 0, 60)
kasar = np.abs(H - nd.gaussian_filter(H, 2.5))
batu = halus(43, 55, lr + 3.0 * d2 + 2.0 * d3 + 6 * np.clip(tpi15, -1, 1))
batu = np.maximum(batu, 0.75 * halus(0.55, 1.3, tpi15) * halus(30, 38, lr) * halus(-0.2, 1.0, d2 + 0.6 * d3))  # rusuk tersapu angin
batu = np.maximum(batu, celah * halus(-1.2, 0.8, d3 + 3 * (celah - 0.4)))
batu *= halus(0, 6, jauhJalur + 10 * (idj == 9) * (celah > 0.2))
celahQ = ulang(np.array(next(j["garis"] for j in jalur if j["nama"] == "Celah Batu")), 1.0)
kot = tuple(slice(int((v.min() - 30 + SETENGAH) / SEL), int((v.max() + 30 + SETENGAH) / SEL)) for v in celahQ.T[::-1])
jauhCelah = np.full((N, N), 30.0, "f4")
jauhCelah[kot] = np.minimum(30, cKDTree(celahQ).query(np.stack([X[kot].ravel(), Z[kot].ravel()], 1), distance_upper_bound=30)[0]).reshape(X[kot].shape)
batu *= halus(8, 10.5, jauhCelah)  # lantai celah dan garis luncurnya selalu salju
punggung = halus(1.5, 7, tpi60) * halus(2050, 2350, elev)
bubuk = 0.72 + 0.10 * d1 - 0.42 * punggung - 0.35 * np.clip(hadapAngin, 0, 0.6) * halus(2000, 2300, elev) + 0.3 * np.clip(-hadapAngin, 0, 0.5)
bubuk += 0.22 * np.clip(-tpi15 / 2, 0, 1) + 0.12 * np.clip(-tpi60 / 8, 0, 1) - 0.25 * halus(0.4, 1.5, tpi15)
bubuk *= 1 - 0.45 * (1 - halus(3, 22, jauhJalur + 4 * d2)) * (tepi > -40)  # salju terinjak di dekat jalur
bubuk = np.clip(bubuk, 0.05, 1) * (1 - 0.95 * batu)
giling = halus(-0.8, 1.2, tepi) * (1 - halus(0.25, 0.7, mogul))
bubuk = bubuk * (1 - giling) + 0.08 * giling
bubuk = np.where(mogul > 0.4, 0.55 - 0.47 * palung, bubuk)  # salju lepas di punggung gundukan
es = 0.55 * punggung * np.clip(0.5 + 0.5 * hadapAngin + 0.3 * d2, 0, 1) * (1 - giling)
tengahJalur = halus(2, 12, tepi)
es += giling * np.clip(0.06 + 0.3 * halus(16, 26, lr) * (0.55 + 0.45 * d1) * tengahJalur + 0.10 * np.clip(d2, 0, 2) * halus(12, 22, lr), 0, 0.7)
es = np.clip(np.where(mogul > 0.4, 0.08 + 0.55 * palung, es), 0, 1) * (1 - batu)
gundukan = np.maximum(mogul, 0.35 * (1 - giling) * (1 - halus(4, 26, jauhJalur + 6 * d1)) * halus(14, 28, lr) * (tepi > -40) * (1 - batu))

# ---------- pohon ----------
kelas = np.load(data("wc.npy"))
desa = np.load(data("desa.npy")).astype("f4")
asli = np.load(data("pohon_asli.npy"))
wcA = contoh((kelas == 50).astype("f4"), asli[:, 0], asli[:, 1])
hutanWc = contoh(nd.gaussian_filter((kelas == 10).astype("f4"), 8), asli[:, 0], asli[:, 1])
# DSM juga memuat atap: di permukiman hanya yang jelas pohon menurut WorldCover
boleh = (contoh(H, asli[:, 0], asli[:, 1]) < 2090) & (wcA < 0.5) & ((contoh(desa, asli[:, 0], asli[:, 1]) < 0.35) | (hutanWc > 0.3)) & (asli[:, 2] < 38)
asli = asli[boleh]
jauhMain = (asli[:, 1] > 1250) & (asli[:, 0] > 350)
timurLaut = (asli[:, 1] < -1250) & (asli[:, 0] > 1150)
asli = asli[~((jauhMain | timurLaut) & (rng.random(len(asli)) < 0.5))]


def sah(x, z, longgar=0.0):
    r = rng.random(len(x))
    pinggir = contoh(tepi, x, z) < -(3.5 + 6 * r**2 + longgar)  # tepi jalur bersih tetapi tidak lurus
    return pinggir & (contoh(jauhCelah, x, z) > 6 + 3 * r) & (contoh(dLift, x, z) > 0.5 + 2 * r) & (contoh(lr, x, z) < 50) & (contoh(batu, x, z) < 0.5) & (np.abs(x) < 2044) & (np.abs(z) < 2044)


asli = asli[sah(asli[:, 0], asli[:, 1])]
# hutan tambahan: lereng bawah yang aslinya padang rumput dan permukiman
kepadatanAsli = np.histogram2d(asli[:, 1], asli[:, 0], bins=128, range=[[-2048, 2048]] * 2)[0]
kepadatanAsli = nd.zoom(nd.gaussian_filter(kepadatanAsli, 1.0), 16, order=1)
kepadatanAsli = np.pad(kepadatanAsli, ((0, 1), (0, 1)), "edge") / 1024 * 1e4  # pohon/ha
rumpun = 0.62 * derau(85) + 0.5 * derau(28)
batasPohon = elev + 38 * derau(120) + 14 * np.clip(tpi60, -5, 8)
dens = halus(2075, 1900, batasPohon) * halus(-0.35, 1.0, rumpun + 0.9 * halus(1990, 1780, batasPohon) + 0.35 * np.clip((lr - 14) / 12, -1, 1))
dens *= 1 - halus(40, 48, lr)
dens *= halus(260, 60, np.maximum(0, -tepi)) * 0.75 + 0.25  # utamakan yang terlihat dari jalur
dens *= halus(-200, 350, X) * (1 - halus(1150, 1300, Z)) + 0.35 * halus(-900, -500, X) * halus(900, 1200, Z)
danau = nd.gaussian_filter((kelas == 80).astype("f4"), 3) > 0.15
dens *= ~danau
dens = np.clip(dens * 330 - kepadatanAsli, 0, None)
total = 57000 - len(asli)
dens *= min(1.0, total / (dens.sum() * SEL * SEL / 1e4))
sudah = [asli[:, :2]]
baru = []
for putaran in range(3):
    pil = rng.random((N, N)) < dens * SEL * SEL / 1e4 * (1.0 if putaran == 0 else 0.45)
    zi, xi = np.nonzero(pil)
    x, z = X[zi, xi] + rng.uniform(-1, 1, len(xi)), Z[zi, xi] + rng.uniform(-1, 1, len(xi))
    m = sah(x, z)
    x, z = x[m], z[m]
    d, _ = cKDTree(np.concatenate(sudah)).query(np.stack([x, z], 1))
    jarakMin = 1.7 + 2.2 * rng.random(len(x)) ** 2
    m = d > jarakMin
    q = np.stack([x[m], z[m]], 1)
    dd = cKDTree(q).query(q, k=2)[0][:, 1]
    q = q[(dd > 1.5) | (rng.random(len(q)) < 0.5)]
    sudah.append(q)
    baru.append(q)
    if sum(map(len, baru)) >= total:
        break
baru = np.concatenate(baru)[:total]
eb = contoh(batasPohon, baru[:, 0], baru[:, 1])
kecil = halus(1840, 2060, eb)
tb = np.clip(rng.gamma(9, 1 / 9, len(baru)) * (23 - 15 * kecil), 2.0, 34)
muda = rng.random(len(baru)) < 0.16
tb[muda] *= rng.uniform(0.15, 0.5, muda.sum())
semua = np.concatenate([asli, np.c_[baru, tb]])


diCelah = nd.binary_dilation(idj == 9, iterations=2).astype("f4")  # jalur alami tak punya tepi giling


def tepi_hutan(semua):
    """Susun ulang pohon dalam 25 m dari tepi jalur: gerombolan bercelah, pohon muda di depan, dan penyendiri. Jumlahnya tetap."""
    jauh = -contoh(tepi, semua[:, 0], semua[:, 1])
    tetap = (jauh >= 25) & (contoh(diCelah, semua[:, 0], semua[:, 1]) < 0.01)
    lama, dalam = semua[jauh < 25], semua[tetap]
    latar = cKDTree(dalam[:, :2])
    gz, gx = np.gradient(nd.gaussian_filter(tepi, 2), SEL)

    def tinggi_latar(q):
        return np.median(dalam[latar.query(q, k=12)[1], 2], axis=-1)

    def boleh(q):
        x, z = q[:, 0], q[:, 1]
        return (contoh(tepi, x, z) < -3.5) & (contoh(diCelah, x, z) < 0.01) & (contoh(dLift, x, z) > 1.5) & (contoh(lr, x, z) < 50) & (contoh(batu, x, z) < 0.5) & (np.abs(q) < 2044).all(1)

    # pusat gerombolan diambil dari pohon lama, jadi tepi tanpa hutan tetap terbuka; makin dalam makin rapat
    urut = rng.permutation(len(lama))
    e = -contoh(tepi, lama[:, 0], lama[:, 1])
    renggang = (16 - 11 * halus(6, 24, e)) * rng.uniform(0.5, 1.45, len(lama))
    garisDepan = 4 + 17 * halus(-0.9, 1.3, contoh(derau(17), lama[:, 0], lama[:, 1]))  # teluk dan tanjung
    pohonLama, mati, pusat = cKDTree(lama[:, :2]), (e < garisDepan) & (rng.random(len(lama)) < 0.93), []
    for i in urut:
        if not mati[i]:
            pusat.append(i)
            mati[pohonLama.query_ball_point(lama[i, :2], renggang[i])] = True
    hasil, semakDepan = [], []
    for i in pusat:
        c, H1 = lama[i, :2], float(tinggi_latar(lama[i, :2]))
        a = np.array([contoh(gx, *c[:, None])[0], contoh(gz, *c[:, None])[0]])
        a /= np.hypot(*a) + 1e-6  # ke arah jalur
        if e[i] < 12 and rng.random() < 0.22:  # penyendiri di sisi jalur
            q = c + a * max(0.0, e[i] - rng.uniform(4, 6.5))
            hasil.append([*q, H1 * rng.uniform(0.35, 0.95)])
            continue
        n = rng.integers(3, 9)
        r = 0.75 * np.sqrt(np.arange(n) + 0.3) * rng.uniform(1.0, 1.7)
        th = rng.uniform(0, 6.283) + 2.4 * np.arange(n) + rng.uniform(-0.5, 0.5, n)
        q = np.c_[r * np.cos(th), r * np.sin(th)]
        depan = (q @ a) / (r.max() + 1e-6)  # +1 = paling dekat jalur
        t = H1 * np.clip(0.42 + 0.75 * rng.random(n) - 0.35 * np.maximum(0, depan), 0.3, 1.2)
        t[0] = H1 * rng.uniform(0.7, 1.2)
        hasil += np.c_[c + q, t].tolist()
        for _ in range(rng.integers(1, 6)):  # pohon muda di depan gerombolan
            hasil.append([*(c + a * (r.max() + rng.uniform(0.6, 5)) + rng.uniform(-3.5, 3.5, 2)), H1 * (0.1 + 0.4 * rng.random() ** 1.6)])
        semakDepan.append(c + a * (r.max() + rng.uniform(0.5, 3.5)) + rng.uniform(-3, 3, 2))
    hasil = np.array(hasil)
    hasil = hasil[boleh(hasil[:, :2])]
    # selisihnya diambil dari hutan yang jauh dari semua jalur (tepi berhenti di -99)
    lebih = len(hasil) + len(dalam) - len(semua)
    buang = rng.choice(np.flatnonzero(jauh[tetap] > 95), max(0, lebih), replace=False)
    print("tepi hutan: lama", len(lama), "baru", len(hasil), "gerombolan", len(pusat))
    semakDepan = np.array(semakDepan)
    return np.concatenate([np.delete(dalam, buang, 0), hasil]), semakDepan[boleh(semakDepan)]


rngUtama, rng = rng, np.random.default_rng(41)  # aliran acak sendiri supaya bangunan dan batu tidak ikut bergeser
semua, semakDepan = tepi_hutan(semua)
semakDepan = rng.permutation(semakDepan)[:1300]
rng = rngUtama
# jenis mengikuti urutan JENIS di render/pohon.js: tinggi acuan meter
ACUAN = np.array([26.6, 23.6, 16.1, 7.8, 24.6, 16.0, 20.6, 2.6, 1.0])
x, z, t = semua.T
el = contoh(elev, x, z)
r = rng.random(len(t))
padat = cKDTree(np.c_[x, z]).query(np.c_[x, z], k=6)[0][:, 5]
jenis = np.where(t < 3.6, 7, np.where(t < 10.5, 3, np.where(t < 17.5, 2, np.where(padat < 8.5, np.where(r < 0.62, 4, 1), np.where(r < 0.5, 0, 1)))))
jenis = np.where((t > 17.5) & (contoh(tepi, x, z) > -18) & (r < 0.75), 0, jenis)  # pohon tepi bertajuk penuh sampai bawah
jenis = np.where((t > 9) & (r > 0.988), 5, jenis)
larch = (t > 9) & (el > 1850) & (rng.random(len(t)) < 0.30 * halus(1840, 1980, el))
jenis = np.where(larch, 6, jenis)
skala = np.clip(t / ACUAN[jenis], 0.35, 1.45)
pohon = np.stack([x, z, skala, rng.random(len(t)) * 2 * np.pi, jenis], 1).astype("f4")
# semak pendek di sekitar batas pohon dan tepi hutan
kandi = np.stack([rng.uniform(-900, 2040, 60000), rng.uniform(-1900, 1300, 60000)], 1)
ek = contoh(batasPohon, *kandi.T)
m = (rng.random(len(kandi)) < 0.05 + 0.30 * halus(1880, 1990, ek) * halus(2130, 2030, ek)) & (ek < 2120) & sah(*kandi.T, 1.0) & (contoh(diCelah, *kandi.T) < 0.01) & (contoh(rumpun, *kandi.T) > 0.1) & ~(contoh(danau.astype("f4"), *kandi.T) > 0)
kandi = np.concatenate([semakDepan, kandi[m][:2600 - len(semakDepan)]])
pohon = np.concatenate([pohon, np.c_[kandi, rng.uniform(0.6, 1.4, len(kandi)), rng.random(len(kandi)) * 6.283, np.full(len(kandi), 8)].astype("f4")])
np.save(data("pohon.npy"), pohon)
print("pohon", len(pohon), "asli", len(asli), "tambahan", len(baru), "per jenis", np.bincount(pohon[:, 4].astype(int)))
tajukK = np.histogram2d(pohon[pohon[:, 4] < 7][:, 1], pohon[pohon[:, 4] < 7][:, 0], bins=1025, range=[[-2050, 2050]] * 2)[0]
hutan = np.clip(nd.gaussian_filter(tajukK, 1.7) * 3.2, 0, 1)  # kisi 4 m
h2 = np.clip(nd.zoom(hutan, 2, order=1)[:N, :N], 0, 1)
h2 = np.pad(h2, ((0, N - h2.shape[0]), (0, N - h2.shape[1])), "edge")
bubuk = np.clip(bubuk + 0.25 * h2 * (1 - giling) * (1 - batu), 0, 1)
np.savez(data("permukaan.npz"), tepi=tepi, giling=giling, bubuk=bubuk, gundukan=gundukan, es=es, batu=batu, hutan=h2, arah=arah, lintang=lintang, idj=idj)

# ---------- batu lepas ----------
k = np.stack([rng.uniform(-2040, 2040, 400000), rng.uniform(-2040, 2040, 400000)], 1)
bt = contoh(nd.gaussian_filter(batu, 4), *k.T)
bwh = contoh(nd.gaussian_filter(batu, 14), *k.T)
pel = 0.10 * halus(0.05, 0.35, bt) + 0.05 * halus(0.04, 0.2, bwh) + 0.004 * halus(1.5, 5, contoh(tpi60, *k.T)) + 0.0015
pel *= (contoh(tepi, *k.T) < -7) & (contoh(dLift, *k.T) > 1) & (contoh(lr, *k.T) < 52)
pel *= contoh(jauhCelah, *k.T) > 11
k = k[rng.random(len(k)) < pel][:9000]
uk = np.clip(0.45 * rng.pareto(2.1, len(k)) + 0.35, 0.35, 4.5)
np.save(data("batu.npy"), np.c_[k, uk, rng.random(len(k)) * 6.283, rng.integers(0, 4, len(k))].astype("f4"))
print("batu lepas", len(k))

# ---------- bangunan dan rambu ----------
ke = lambda ax_, az, bx, bz: round(math.atan2(-(bx - ax_), -(bz - az)), 4)
B = []
def bangunan(jenis, nama, x, z, hx, hz):  # pintu/teras menghadap (hx,hz)
    B.append(dict(jenis=jenis, nama=nama, x=x, z=z, arah=ke(x, z, hx, hz)))
bangunan("pondok", "Pondok Arunika", 1666, 554, 1635, 512)
bangunan("chalet", "Penginapan Dasar", 1692, 524, 1650, 505)
bangunan("gubuk", "Loket", 1676, 474, 1650, 495)
bangunan("kafe", "Kafe Puncak", -1592, -566, -1562, -575)
bangunan("gubuk", "Pos Patroli", -1537, -524, -1552, -545)
bangunan("gubuk", "Pos Patroli Tengah", 366, -196, 335, -228)
bangunan("gubuk", "Pondok Taman", 118, 818, 92, 792)
for l in lifts:
    for u in ("bawah", "atas"):
        B.append(dict(jenis="stasiun", nama=l["nama"], lift=l["id"], ujung=u, x=l[u]["x"], z=l[u]["z"], arah=round(l["bawah"]["arah"] + (math.pi if u == "atas" else 0), 4)))
# chalet tersebar di lereng dekat dasar, menghadap lembah
for _ in range(4000):
    if sum(b["nama"] == "Chalet" for b in B) >= 16:
        break
    x, z = rng.uniform(1300, 2000), rng.uniform(150, 780)
    if contoh(tepi, [x], [z])[0] > -16 or contoh(dLift, [x], [z])[0] < 14 or contoh(lr, [x], [z])[0] > 17 or contoh(danau.astype("f4"), [x], [z])[0] > 0:
        continue
    if min(math.hypot(b["x"] - x, b["z"] - z) for b in B) < 34:
        continue
    gxx, gzz = contoh(gx, [x], [z])[0], contoh(gz, [x], [z])[0]
    bangunan("chalet", "Chalet", round(x, 1), round(z, 1), x - gxx * 100, z - gzz * 100)
# ratakan tapak bangunan
HF = H.copy()
for b in B:
    if b["jenis"] == "stasiun":
        continue
    r = {"pondok": 13, "kafe": 11, "chalet": 9, "gubuk": 5}[b["jenis"]]
    d = np.hypot(X - b["x"], Z - b["z"])
    w = (1 - halus(r, r + 14, d)) * (1 - halus(-9, -2, tepi))  # jalur tidak ikut berubah
    HF = HF * (1 - w) + H[d < r].mean() * w
np.save(data("dasar_final.npy"), HF)
# singkirkan pohon dari tapak bangunan
tp = cKDTree(np.array([[b["x"], b["z"]] for b in B]))
pohon = pohon[tp.query(pohon[:, :2])[0] > 14]
np.save(data("pohon.npy"), pohon)

R = []
tampil = {j["id"]: j for j in jalur if j["id"]}
def potong(x, z, dirinya):  # tiang tidak ditaruh di tengah jalur lain
    return contoh(tepi, [x], [z])[0] > 1.5
for j in tampil.values():
    Q = np.array(j["garis"])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    T = np.gradient(Q, axis=0)
    T /= np.hypot(*T.T)[:, None]
    no = 0
    for sq in np.arange(45, s[-1] - 40, 40):
        i = int(np.searchsorted(s, sq))
        for sisi in (-1, 1):
            w = j["lebar"][i] / 2 + (0.4 if j["nama"] != "Celah Batu" else 1.5)
            x, z = Q[i] + sisi * w * np.array([-T[i, 1], T[i, 0]])
            if potong(x, z, j["id"]) or (j["nama"] == "Celah Batu" and sq < 420):
                continue
            no += 1
            R.append(dict(jenis="tiang", jalur=j["id"], sisi="kanan" if sisi > 0 else "kiri", nomor=no, x=round(float(x), 2), z=round(float(z), 2),
                          arah=round(math.atan2(-T[i, 0], -T[i, 1]), 3)))
    # papan nama di awal jalur (percabangan)
    i = int(np.searchsorted(s, 48))
    x, z = Q[i] + (j["lebar"][i] / 2 + 1.5) * np.array([-T[i, 1], T[i, 0]])
    R.append(dict(jenis="papan", jalur=j["id"], teks=j["nama"], tingkat=j["tingkat"], x=round(float(x), 2), z=round(float(z), 2), arah=round(math.atan2(-T[i, 0], -T[i, 1]), 3)))
json.dump(dict(bangunan=B, rambu=R), open(data("tempat.json"), "w"))
print("bangunan", len(B), "tiang", sum(r["jenis"] == "tiang" for r in R), "papan", sum(r["jenis"] == "papan" for r in R))
