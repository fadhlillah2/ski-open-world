"""Tahap akhir: kemas hasil olah menjadi public/aset/medan/ (medan.json + berkas .bin berisi aliran gzip).
Sesudahnya selalu jalankan `node alat/medan/bercak.mjs` (batu, cemara kerdil, dan semak di lereng luar jalur), lalu `node alat/medan/saku.mjs`.

Kisi tinggi: bilangan bulat milimeter, sisa prediktor r = h - kiri - atas + kiri_atas (zigzag), bidang byte rendah lalu tinggi.
"""
import gzip
import json
import os
import shutil
import numpy as np
from scipy import ndimage as nd
from umum import *

os.makedirs(ASET, exist_ok=True)
SKALA = 0.001


SEMENTARA = data("keluar")
os.makedirs(SEMENTARA, exist_ok=True)
DITULIS = []


def tulis(nama, b):
    with open(f"{SEMENTARA}/{nama}", "wb") as f, gzip.GzipFile(filename="", mode="wb", fileobj=f, compresslevel=9, mtime=0) as g:
        g.write(b)
    DITULIS.append(nama)
    print(f"{nama:18s} mentah {len(b)/1e6:6.2f} MB -> {os.path.getsize(f'{SEMENTARA}/{nama}')/1e6:5.2f} MB")


def sisa(q):
    q = q.astype("i8")
    p = np.pad(q, ((1, 0), (1, 0)))
    r = p[1:, 1:] - p[1:, :-1] - p[:-1, 1:] + p[:-1, :-1]
    z = np.where(r >= 0, 2 * r, -2 * r - 1)
    assert z.max() < 1 << 24, z.max()
    return z.ravel()


def bidang_byte(qs):
    z = np.concatenate([sisa(q) for q in qs])
    n = 3 if z.max() >= 1 << 16 else 2
    return b"".join((((z >> (8 * k)) & 255).astype("u1")).tobytes() for k in range(n)), n


def beda(a):  # selisih baris supaya bidang byte mulus terkompres
    a = a.astype("u1")
    return np.diff(np.pad(a, ((0, 0), (1, 0))).astype("i2"), axis=1).astype("u1").tobytes()


man = dict(versi=1, elevasiDasar=DASAR, batas=dict(x0=-SETENGAH, x1=SETENGAH, z0=-SETENGAH, z1=SETENGAH), skala=SKALA)
H = np.load(data("dasar_final.npy"))
q = np.rint((H - DASAR) / SKALA).astype("i8")
b, n = bidang_byte([q])
tulis("dasar.bin", b)
man["dasar"] = dict(n=N, sel=SEL, x0=-SETENGAH, z0=-SETENGAH, byte=n)

P, info = np.load(data("petak.npz")), json.load(open(data("petak.json")))
nama = ["taman", "mogul", "celah"]
qs = [np.rint(P[k] / SKALA).astype("i8") for k in nama]
assert all(abs(a).max() < 32000 for a in qs)
b, n = bidang_byte(qs)
tulis("petak.bin", b)
man["petak"] = dict(byte=n, daftar=[dict(nama=k, x0=info[k][0][0], z0=info[k][0][2], sel=info[k][1], nx=a.shape[1], nz=a.shape[0]) for k, a in zip(nama, qs)])

S = np.load(data("permukaan.npz"))
k16 = lambda a: (np.rint(np.clip(a, 0, 1) * 31) * 255 / 31).round()  # 32 tingkat cukup dan jauh lebih kecil
sdf = np.clip(np.rint(S["tepi"] * 8) + 128, 0, 255)  # jarak bertanda ke tepi giling, 1/8 m
A = [sdf, k16(S["bubuk"]), k16(S["es"]), k16(S["batu"])]
B4 = [k16(S["gundukan"][::2, ::2]), k16(S["hutan"][::2, ::2]), np.rint((S["arah"][::2, ::2] % (2 * np.pi)) / (2 * np.pi) * 255), S["idj"][::2, ::2]]
u = np.rint(np.clip(S["lintang"][::2, ::2], -60, 60) * 500).astype("i4") + 32768
u = np.where(S["idj"][::2, ::2] > 0, u, 32768)
tulis("permukaan.bin", b"".join(map(beda, A + B4 + [u & 255, u >> 8])))
man["permukaan"] = dict(a=dict(n=N, sel=SEL), b=dict(n=(N + 1) // 2, sel=2 * SEL))


def titik(nama, berkas, skala_maks):
    a = np.load(data(berkas))
    a = a[np.lexsort((a[:, 0], np.floor(a[:, 1] / 64)))]
    kol = [np.rint((a[:, c] + SETENGAH) / (2 * SETENGAH) * 65535).astype("u2") for c in (0, 1)]
    kecil = [np.rint(a[:, 2] / skala_maks * 255), np.rint(a[:, 3] / (2 * np.pi) * 255) % 256, a[:, 4]]
    tulis(nama + ".bin", b"".join((c >> s & 255).astype("u1").tobytes() for c in kol for s in (0, 8)) + b"".join(c.astype("u1").tobytes() for c in kecil))
    man[nama] = dict(jumlah=len(a), skalaMaks=skala_maks)


titik("pohon", "pohon.npy", 1.5)
titik("batu", "batu.npy", 5.0)

bulat = lambda g: [[round(x, 1), round(z, 1)] for x, z in g]
urut = {"hijau": 0, "biru": 1, "merah": 2, "hitam": 3}
man["jalur"] = [dict(id=j["id"], nama=j["nama"], tingkat=j["tingkat"], panjang=round(j["panjang"]), turun=round(j["turun"]), rata=j["rata"], maks=j["maks"],
                     garis=bulat(j["garis"][::2] + ([j["garis"][-1]] if len(j["garis"]) % 2 == 0 else [])),
                     lebar=[round(v, 1) for v in j["lebar"][::2] + ([j["lebar"][-1]] if len(j["garis"]) % 2 == 0 else [])])
                for j in sorted(json.load(open(data("jalur.json"))), key=lambda j: j["id"]) if j["id"]]
man["lift"] = json.load(open(data("lift.json")))
taman = json.load(open(data("taman.json")))


def akhir(x, z):
    y = nd.map_coordinates(q * SKALA, [[(z + SETENGAH) / SEL], [(x + SETENGAH) / SEL]], order=3, prefilter=False)[0]
    for p, a in zip(man["petak"]["daftar"], qs):
        y += nd.map_coordinates(a * SKALA, [[(z - p["z0"]) / p["sel"]], [(x - p["x0"]) / p["sel"]]], order=3, prefilter=False, mode="constant")[0]
    return float(y)


for i, t in enumerate(taman):
    t["id"] = f"t{i + 1}"
    if t["jenis"] in ("rail", "box"):  # titik acuan rel = ujung awal; y0,y1 tinggi permukaan atas rel
        dx, dz = -np.sin(t["arah"]), -np.cos(t["arah"])
        t["x"], t["z"] = round(t["x"] - dx * t["panjang"] / 2, 3), round(t["z"] - dz * t["panjang"] / 2, 3)
        t["y0"] = round(akhir(t["x"] + dx * 0.4, t["z"] + dz * 0.4) + t["tinggi"], 3)
        t["y1"] = round(akhir(t["x"] + dx * t["panjang"], t["z"] + dz * t["panjang"]) + t["tinggi"], 3)
    else:
        t["y"] = round(akhir(t["x"], t["z"]), 3)
man["taman"] = taman
if os.path.exists(data("tempat.json")):
    man |= json.load(open(data("tempat.json")))
else:
    man |= dict(bangunan=[], rambu=[])

# sampel acuan yang dihitung scipy, dipakai tests/medan.test.js
rng = np.random.default_rng(5)
xs = [tuple(rng.uniform(-2040, 2040, 2)) for _ in range(60)]
for p in man["petak"]["daftar"]:
    w, t = (p["nx"] - 1) * p["sel"], (p["nz"] - 1) * p["sel"]
    xs += [(p["x0"] + rng.uniform(0, w), p["z0"] + rng.uniform(0, t)) for _ in range(40)]
man["acuan"] = [[round(x, 3), round(z, 3), round(akhir(round(x, 3), round(z, 3)), 5)] for x, z in xs]
with open(f"{SEMENTARA}/medan.json", "w") as f:
    json.dump(man, f, ensure_ascii=False, separators=(",", ":"))
# diterbitkan sekaligus di akhir: berkas-berkas ini hanya sah sebagai satu set
for nama in DITULIS + ["medan.json"]:
    shutil.copyfile(f"{SEMENTARA}/{nama}", f"{ASET}/{nama}.baru")
for nama in DITULIS + ["medan.json"]:
    os.replace(f"{ASET}/{nama}.baru", f"{ASET}/{nama}")
print("total", round(sum(os.path.getsize(f"{ASET}/{f}") for f in os.listdir(ASET)) / 1e6, 2), "MB")
