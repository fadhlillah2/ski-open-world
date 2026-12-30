"""Tahap 4: petak halus (taman, mogul, celah) sebagai residu di atas kisi dasar -> olah/petak.npz + olah/taman.json

Residu dipakai sebagai koefisien B-spline; tiga simpul terluar nol, jadi sambungannya C2 dengan kisi dasar.
"""
import heapq
import json
import math
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from umum import *
from resor import KICKER, REL, QUARTER, MOGUL, CELAH, TINGKAT
from rute import ulang

G = 9.81
H = np.load(data("dasar_akhir.npy"))
JAL = {j["nama"]: j for j in json.load(open(data("jalur.json")))}
rng = np.random.default_rng(11)


def dasar(x, z):
    return nd.map_coordinates(H, [(z + SETENGAH) / SEL, (x + SETENGAH) / SEL], order=3, prefilter=False, mode="nearest")


def kisi(kotak, sel):
    x0, x1, z0, z1 = kotak
    return np.meshgrid(np.arange(x0, x1 + sel / 2, sel), np.arange(z0, z1 + sel / 2, sel))


def bidang(nama, X, Z, maks):
    Q = ulang(np.array(JAL[nama]["garis"]), 0.5)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    T = nd.gaussian_filter1d(np.gradient(Q, axis=0), 6, axis=0)
    T /= np.hypot(*T.T)[:, None]
    d, k = cKDTree(Q).query(np.stack([X.ravel(), Z.ravel()], 1), distance_upper_bound=maks)
    ada = np.isfinite(d)
    k = np.where(ada, k, 0)
    dx, dz = X.ravel() - Q[k, 0], Z.ravel() - Q[k, 1]
    S = np.where(ada, s[k] + dx * T[k, 0] + dz * T[k, 1], -1e3).reshape(X.shape)
    U = np.where(ada, -dx * T[k, 1] + dz * T[k, 0], 1e3).reshape(X.shape)
    return S, U, Q, s, T


def derau(bentuk, sel, skala, acak=None):
    n = nd.gaussian_filter((acak or rng).standard_normal(bentuk), skala / sel, mode="wrap")
    return n / n.std()


def tapis(R):  # memudar ke nol sebelum tepi petak
    n = [np.minimum(np.arange(m), np.arange(m)[::-1]) for m in R.shape]
    return R * halus(3, 14, np.minimum(*np.meshgrid(*n, indexing="ij")))


def kotak_sekitar(nama, s0, s1, pad, sel):
    Q = ulang(np.array(JAL[nama]["garis"]), 1.0)
    q = Q[int(s0):int(s1)]
    f, c = lambda v: math.floor(v / 8) * 8, lambda v: math.ceil(v / 8) * 8
    return f(q[:, 0].min() - pad), c(q[:, 0].max() + pad), f(q[:, 1].min() - pad), c(q[:, 1].max() + pad)


def profil_kicker(k, tb):
    """Tinggi di atas bidang lereng (kemiringan tb) menurut jarak mendatar dari bibir."""
    th, a, l = math.atan(tb), math.radians(k["lepas"]), math.radians(k["darat"])
    phi = np.linspace(-th, a, 60)
    R = k["jari"]
    x, y = R * (np.sin(phi) + math.sin(th)), R * (math.cos(th) - np.cos(phi))
    x, y = np.r_[x, x[-1] + 1.4], np.r_[y, y[-1] + 1.4 * math.tan(a)]
    x0, y0 = x - x[-1], y + tb * x
    bibir = y0[-1]
    t = np.arange(0, 60, 0.05)
    meja = bibir - 0.28 * halus(0, 0.6, t) + (tb - math.tan(math.radians(4))) * t
    lut = meja[np.searchsorted(t, k["meja"])]
    turun = np.where(t < k["meja"], meja, lut - (math.tan(l) - tb) * (t - k["meja"]))
    ekor = nd.gaussian_filter1d(np.maximum(turun, 0), 26, mode="nearest")  # lutut dan kaki pendaratan membulat
    campur = halus(1.0, 2.4, t)
    turun = np.maximum(turun, 0) * (1 - campur) + ekor * campur
    xs, ys = np.r_[x0, t[1:]], np.r_[y0, turun[1:]]
    # laju di bibir supaya mendarat 2,5 m sesudah lutut, dan laju minimum menyentuh lutut
    def laju(X):
        dy = np.interp(X, xs, ys) - tb * X - bibir
        return math.sqrt(G * X * X / (2 * math.cos(a) ** 2 * (X * math.tan(a) - dy)))
    v, vm = laju(k["meja"] + 2.5), laju(k["meja"])
    X = k["meja"] + 2.5
    vy = v * math.sin(a) - G * X / (v * math.cos(a))
    sm = np.interp(X + 0.1, xs, ys) - np.interp(X - 0.1, xs, ys)
    lm = math.atan(sm / 0.2 - tb)
    tegak = -vy * math.cos(lm) + v * math.cos(a) * math.sin(lm)
    akhir = xs[(ys > 0.05)].max()
    return xs, ys, dict(tinggi=round(bibir, 2), kecepatan=round(v, 1), kecepatanMin=round(vm, 1), jatuhSetara=round(tegak**2 / 2 / G, 2),
                        panjangLepas=round(-float(x0[0]), 1), panjangDarat=round(float(akhir - k["meja"]), 1), udara=round(X / v / math.cos(a), 2))


def isi_cekungan(h, dalam, S, sel, turun=0.12):
    """Salju penutup supaya dari tiap titik di dalam koridor ada jalan turun >= 'turun' ke ujung hilir tanpa keluar koridor."""
    nz, nx = h.shape
    tinggi, antre = np.full(h.shape, np.inf), []
    for j, i in np.argwhere(dalam & (S > S[dalam].max() - 3)):
        tinggi[j, i] = h[j, i]
        antre.append((h[j, i], j, i))
    heapq.heapify(antre)
    while antre:
        y, j, i = heapq.heappop(antre)
        if y > tinggi[j, i]:
            continue
        for dj in (-1, 0, 1):
            for di in (-1, 0, 1):
                b, a = j + dj, i + di
                if (dj or di) and 0 <= b < nz and 0 <= a < nx and dalam[b, a]:
                    baru = max(h[b, a], y + turun * sel * math.hypot(dj, di))
                    if baru < tinggi[b, a] - 1e-6:
                        tinggi[b, a] = baru
                        heapq.heappush(antre, (baru, b, a))
    isi = np.where(np.isfinite(tinggi), tinggi - h, 0)
    jauh, (jj, ii) = nd.distance_transform_edt(~dalam, return_indices=True)
    return nd.gaussian_filter(isi[jj, ii] * (1 - halus(0, 5, jauh * sel)), 0.6 / sel)


petak = {}
taman = []

# --- taman medan, 0,25 m ---
sel = 0.25
L = JAL["Taman"]["panjang"]
kotak = kotak_sekitar("Taman", 40, L - 110, 34, sel)
X, Z = kisi(kotak, sel)
S, U, Q, sq, T = bidang("Taman", X, Z, 40)
hq = dasar(Q[:, 0], Q[:, 1])
F = np.zeros(X.shape)


def titik(s, u):
    x, z, tx, tz = (float(np.interp(s, sq, v)) for v in (Q[:, 0], Q[:, 1], T[:, 0], T[:, 1]))
    r = math.hypot(tx, tz)
    return x - tz / r * u, z + tx / r * u, math.atan2(-tx, -tz)


def miring(s, w=12):
    a, b = np.searchsorted(sq, [s - w, s + w])
    return float((hq[a] - hq[b]) / (sq[b] - sq[a]))


acak = np.random.default_rng(23)  # aliran sendiri: mogul dan celah tidak ikut bergeser
goyang, curam, gumpal = (derau(X.shape, sel, k, acak) for k in (2.2, 1.6, 0.45))
tegas = np.zeros(X.shape)  # 1 = lajur ancang-ancang dan bibir, tidak ikut dibulatkan


def gundukan(f, t, u, w, awal, akhir):
    """Sisi samping ~42 derajat yang lebar dan curamnya beragam; lajur t awal..akhir selebar w tetap persis profilnya."""
    global tegas
    tegas = np.maximum(tegas, halus(awal - 0.8, awal, t) * (1 - halus(akhir, akhir + 0.8, t)) * (1 - halus(w - 0.5, w, np.abs(u))))
    luar = np.maximum(0, np.abs(u) - w - 0.35 * np.clip(goyang, 0, 2))
    return np.maximum(0, f - luar * (0.9 + 0.13 * np.clip(curam, -2, 2)) + 0.05 * gumpal * halus(0, 0.6, luar) * halus(0, 0.5, f))


for k in KICKER:
    tb = miring(k["s"] + k["meja"] / 2)
    xs, ys, info = profil_kicker(k, tb)
    info = {a: float(b) for a, b in info.items()}
    t = S - k["s"]
    f = np.interp(t, xs, ys, left=0, right=0)
    w = k["setengah"] + 1.6 * halus(0.5, 5, t) + 2.0 * halus(k["meja"] - 2, k["meja"] + 6, t)
    F = np.maximum(F, gundukan(f, t, U - k["u"], w, xs[0], 0.6))
    x, z, ar = titik(k["s"], k["u"])
    taman.append(dict(jenis="kicker", nama=k["nama"], garis=k["garis"], x=x, z=z, arah=ar, meja=k["meja"], lebar=2 * k["setengah"],
                      sudutLepas=k["lepas"], sudutDarat=k["darat"], lereng=round(math.degrees(math.atan(tb)), 1), **info))
q = QUARTER
tb = miring(q["s"])
th = math.atan(tb)
puncak = math.acos(max(0.2, 1 - q["tinggi"] / q["jari"]))
phi = np.linspace(-th, puncak, 80)
xq, yq = q["jari"] * (np.sin(phi) + math.sin(th)), q["jari"] * (math.cos(th) - np.cos(phi))
yq = yq + tb * xq
xq -= xq[-1]
hb = yq[-1]
xs, ys = np.r_[xq, 3.5, 3.5 + hb / 0.5, 60], np.r_[yq, hb, 0, 0]
t = S - q["s"]
F = np.maximum(F, gundukan(np.interp(t, xs, ys, left=0, right=0), t, U - q["u"], q["setengah"], xs[0], 0.3))
F = F * tegas + nd.gaussian_filter(F, 0.6 / sel) * (1 - tegas)  # bahu, lutut, dan kaki membulat
# landasan rel tidak dibulatkan: ujungnya harus putus tepat sebelum rel
for r in REL:
    a = r["s"] - r["panjang"] / 2
    t = S - (a - 0.35)
    f = np.where((t > -2.6) & (t <= 0), (r["tinggi"] + 0.05) * (np.maximum(0, t + 2.6) / 2.6) ** 1.6, 0)
    F = np.maximum(F, gundukan(f, t, U - r["u"], 0.9, -2.6, 0))
    x, z, ar = titik(r["s"], r["u"])
    taman.append(dict(jenis=r["jenis"], nama=r["nama"], x=x, z=z, arah=ar, panjang=r["panjang"], lebar=r["lebar"], tinggi=r["tinggi"]))
x, z, ar = titik(q["s"], q["u"])
taman.append(dict(jenis="quarterpipe", nama=q["nama"], x=x, z=z, arah=ar, tinggi=round(float(hb), 2), jari=q["jari"], lebar=2 * q["setengah"],
                  sudutBibir=round(math.degrees(puncak), 1)))
petak["taman"] = (kotak, sel, tapis(F))

# --- mogul, 0,5 m ---
sel = 0.5
s0, s1 = MOGUL["s"]
kotak = kotak_sekitar(MOGUL["jalur"], s0 - 15, s1 + 15, 28, sel)
X, Z = kisi(kotak, sel)
S, U, Q, sq, T = bidang(MOGUL["jalur"], X, Z, 40)
hw = np.interp(S, np.linspace(0, sq[-1], len(JAL[MOGUL["jalur"]]["lebar"])), np.array(JAL[MOGUL["jalur"]]["lebar"]) / 2)
# gundukan = sel Voronoi berbobot dari benih acak berjarak menurut ukurannya, lonjong searah lereng. Batas antara dua gundukan
# seatas-sebawah kadang dangkal (menyatu), batas menyamping selalu dalam, jadi palungnya menyambung ke bawah.
LONJONG, dasarnya = MOGUL["lonjong"], MOGUL["jarak"]
calon = np.c_[rng.uniform(s0 - 30, s1 + 30, 40000) / LONJONG, rng.uniform(-26, 26, 40000)]
ukuran = np.clip(np.exp(0.3 * rng.standard_normal(len(calon))), 0.6, 1.5)
pilih, bebas = [], np.ones(len(calon), bool)
for n in np.argsort(-ukuran + rng.uniform(0, 0.9, len(calon))):
    if bebas[n]:
        pilih.append(n)
        bebas &= np.hypot(*(calon - calon[n]).T) > dasarnya * (ukuran + ukuran[n]) / 2
benih, ukuran = calon[pilih], ukuran[pilih]
n = len(benih)
besar = ukuran**0.8 * rng.uniform(0.8, 1.15, n) * np.where(rng.random(n) < 0.08, 0.25, 1)  # sebagian hampir hilang
dalamnya = rng.uniform(0.75, 1.1, (n, n))
dalamnya = np.where(rng.random((n, n)) < 0.35, 0.25, dalamnya)
dalamnya = np.triu(dalamnya) + np.triu(dalamnya, 1).T
di = np.flatnonzero((np.abs(U) < 24).ravel() & (S.ravel() > s0 - 22) & (S.ravel() < s1 + 22))
titikM = np.stack([(S + 0.5 * derau(X.shape, sel, 5)).ravel()[di] / LONJONG, (U + 0.4 * derau(X.shape, sel, 5)).ravel()[di]], 1)
dk, k2 = cKDTree(benih).query(titikM, k=9)
kuasa = dk**2 - (0.5 * dasarnya * ukuran[k2]) ** 2
urut = np.argsort(kuasa, 1)
kuasa, k2 = np.take_along_axis(kuasa, urut, 1), np.take_along_axis(k2, urut, 1)
b0 = k2[:, 0]
hilir = np.clip((titikM[:, 0] - benih[b0, 0]) / (0.5 * dasarnya * ukuran[b0]), -1, 1)
lebarSisi = (0.5 - 0.15 * hilir) * dasarnya * ukuran[b0]  # sisi hulu landai, sisi hilir curam
puncakan = np.ones(len(di))
for m in range(1, 9):
    v = benih[k2[:, m]] - benih[b0]
    r = np.hypot(*v.T)
    menyamping = halus(0.45, 0.75, np.abs(v[:, 1]) / r)
    e = (kuasa[:, m] - kuasa[:, 0]) / (2 * r)
    kedalaman = np.maximum(dalamnya[b0, k2[:, m]], 0.95 * menyamping)
    puncakan *= 1 - np.minimum(kedalaman, 1) * (1 - np.clip(e / lebarSisi, 0, 1)) ** 2.2
# lereng yang melandai dan tepi lapangan menahan gundukan lebih rendah
curamS = nd.gaussian_filter1d(-np.gradient(dasar(Q[:, 0], Q[:, 1]), sq), 20)
tinggiM = MOGUL["tinggi"] * np.interp(S, sq, np.clip(curamS / 0.6, 0.45, 1.0)) * (1 - 0.6 * halus(0.45, 1.0, np.abs(U) / hw))
tinggiM *= np.clip(1 + 0.2 * derau(X.shape, sel, 14), 0.6, 1.3)
M, palung = np.zeros(X.shape), np.zeros(X.shape)
M.ravel()[di] = (puncakan * besar[b0] - 0.55) * tinggiM.ravel()[di]
M = nd.gaussian_filter(M, 0.8)  # serpih di sela gundukan besar larut, seperti salju yang terus digilas
palung.ravel()[di] = 1 - halus(0.15, 0.62, puncakan)
w = halus(s0 - 6, s0 + 36, S) * (1 - halus(s1 - 26, s1 + 14, S)) * (1 - halus(-4.5, 0.5, np.abs(U) - hw))
M *= w
for _ in range(3):  # palung selalu punya jalan turun, seperti yang digerus papan ski
    M = M + isi_cekungan(nd.gaussian_filter(dasar(X, Z) + M, 0.6), (np.abs(U) < hw + 1) & (S > s0 - 20) & (S < s1 + 20), S, sel, 0.08)
petak["mogul"] = (kotak, sel, tapis(M))
petak["mogul_bobot"] = (kotak, sel, tapis(w))
petak["mogul_palung"] = (kotak, sel, tapis(palung * w))

rng = np.random.default_rng(23)  # tiap petak beraliran acak sendiri supaya perubahan satu petak tak menggeser yang lain
# --- celah batu, 0,5 m: sisa rincian DTM 0,5 m + rusuk batu pengapit ---
kotak = CELAH["kotak"]
X, Z = kisi(kotak, sel)
S, U, Q, sq, T = bidang(CELAH["jalur"], X, Z, 70)
# piksel DTM 0,5 m berpusat di +0,25 m; simpul kisi di bilangan bulat, jadi dirata-rata 2x2
d = mosaik("alti/d05", 0.5, kotak[0] - 0.25, kotak[1] + 0.25, kotak[2] - 0.25, kotak[3] + 0.25)
d = (d[:-1, :-1] + d[1:, :-1] + d[:-1, 1:] + d[1:, 1:]) / 4
rinci = d - nd.gaussian_filter(d, 2.5 / sel)
curam = halus(38, 50, lereng(nd.gaussian_filter(d, 3 / sel), sel))
R = np.clip(rinci, -1.5, 2.5) * curam * 0.9
s0, s1 = CELAH["s"]
sh = np.linspace(0, sq[-1], 4000)
leb = 8.5 - 2.4 * np.exp(-(((S - (s0 + s1) / 2) / 40) ** 2))
sisi = np.sign(U)
r = np.abs(U) - leb + 2.0 * derau(X.shape, sel, 9) + 0.8 * derau(X.shape, sel, 2.5)
r = np.clip(r, np.abs(U) - 13, np.abs(U) - 9.5)  # batu paling dekat 9 m dari garis tengah
# tekstur batunya dipinjam dari dinding asli di utara celah (80 dan 125 m ke utara), bukan derau
tinggian = np.clip(d - nd.gaussian_filter(d, 9 / sel), -2.5, 5)
pinjam = np.where(sisi > 0, np.roll(tinggian, int(125 / sel), 0), np.roll(tinggian, int(80 / sel), 0))
bongkah = np.clip(0.7 + 0.45 * derau(X.shape, sel, 15), 0.1, 1.5)
ruas = halus(s0 - 25, s0 + 12, S) * (1 - halus(s1 - 30, s1 + 15, S))
lebar_luar = 24 + 9 * derau(X.shape, sel, 18)
bentuk = halus(-0.5, 4.0, r) * (1 - halus(0.3, 1, r / np.maximum(12, lebar_luar))) * ruas
rusuk = np.maximum(-0.5, 4.2 * bongkah + 1.7 * pinjam) * bentuk
# lorong: di ruas ini garisnya semula menyusuri sisi rusuk, jadi lantainya dibentuk cekung landai dan rusuknya berdiri di tepi lantai itu
a, b, c, e = CELAH["lorong"]
tengahL = nd.gaussian_filter1d(dasar(Q[:, 0], Q[:, 1]), 10)  # langkah 0,5 m
lantai = np.interp(S, sq, tengahL) + 0.016 * np.minimum(np.abs(U), 14) ** 2
lorong = (lantai - dasar(X, Z)) * halus(a, b, S) * (1 - halus(c, e, S)) * (1 - halus(11, 21, np.abs(U)))
R = tapis(R * halus(-1, 3, r) + rusuk + lorong)  # lantai celah tetap salju licin
hw = np.interp(S, np.linspace(0, sq[-1], len(JAL[CELAH["jalur"]]["lebar"])), np.array(JAL[CELAH["jalur"]]["lebar"]) / 2)
tanah, isi = dasar(X, Z) + R, 0
for putaran in range(12):  # B-spline dan pelicinan membulatkan alur sempit, jadi diisi berulang atas permukaan yang benar-benar dirasakan
    tambah = 0
    for lebih in (2, 0):
        tambah = np.maximum(tambah, isi_cekungan(nd.gaussian_filter(tanah + isi, 0.6), (np.abs(U) < hw + lebih) & (S > 30), S, sel))
    isi = isi + tambah
    if tambah.max() < 0.04:
        break
print("putaran isi", putaran + 1, "sisa", round(float(tambah.max()), 3))
print("cekungan terisi salju: terdalam", round(float(isi.max()), 2), "m, luas", int((isi > 0.1).sum() * sel**2), "m2")
petak["celah"] = (kotak, sel, tapis(R + isi))
dinding = halus(46, 56, lereng(nd.gaussian_filter(dasar(X, Z) + R + isi, 1), sel)) * halus(9, 10.5, np.abs(U)) * (np.abs(lorong) > 0.5)
petak["celah_batu"] = (kotak, sel, tapis(np.maximum(np.clip(rusuk / 1.6, 0, 1), dinding) * (1 - halus(0.1, 0.5, isi))))

np.savez(data("petak.npz"), **{k: v[2].astype("f4") for k, v in petak.items()})
json.dump({k: (list(map(float, v[0])), v[1]) for k, v in petak.items()}, open(data("petak.json"), "w"))
for t in taman:
    t["x"], t["z"], t["arah"] = round(float(t["x"]), 3), round(float(t["z"]), 3), round(t["arah"], 4)
    print(t)
json.dump(taman, open(data("taman.json"), "w"))
for k, v in petak.items():
    print(k, v[0], v[1], v[2].shape, round(float(v[2].min()), 2), round(float(v[2].max()), 2))
