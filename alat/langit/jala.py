"""Tahap 2: jala polar gunung jauh (tinggi, geser cincin ke punggungan, sel yang bisa terlihat) -> KELUAR/panorama.bin. Pakai: python -I jala.py OLAH DASAR_AKHIR KELUAR

DASAR_AKHIR = olah/dasar_akhir.npy dari alat/medan/bentuk.py. Angka "dasar" yang dicetak harus sama dengan PANO.dasar di public/js/render/langit.js.
"""
import sys
import numpy as np
from scipy import ndimage as nd

OLAH, DASAR_AKHIR, KELUAR = sys.argv[1:4]
R, S = 66000, 30
A, N, LUAR = 1536, 208, 60000.
h = np.load(f"{OLAH}/y30.npy")
dalam = np.load(DASAR_AKHIR).astype("f4") - 1600


def jauh(x, z):
    return nd.map_coordinates(h, [(z + R) / S, (x + R) / S], order=1, mode="nearest")


def dekat(x, z):
    return nd.map_coordinates(dalam, [(z + 2048) / 2, (x + 2048) / 2], order=1, mode="nearest")


th = np.arange(A) / A * 2 * np.pi
sx, sz = np.sin(th), -np.cos(th)
Rs = 2048 / np.maximum(abs(sx), abs(sz))
L = np.log(LUAR / Rs)
k = np.arange(N, dtype="f8")


def radius(k):
    return Rs[:, None] * np.exp(L[:, None] * k / (N - 1))


# cincin digeser ke puncak lokal dalam ±0,45 sel supaya punggungan tidak terpotong
sub = np.linspace(-0.45, 0.45, 13)
H = np.stack([jauh(sx[:, None] * r, sz[:, None] * r) for r in (radius(k + o) for o in sub)], -1)
i = H.argmax(-1)
geser = np.where((i > 0) & (i < len(sub) - 1), sub[i], 0)
geser[:, 0] = geser[:, -1] = 0
r = radius(k + geser)
X, Z = sx[:, None] * r, sz[:, None] * r
Y = jauh(X, Z)
Yk = Y + (dekat(sx * Rs, sz * Rs) - Y[:, 0])[:, None] * np.exp(-(r - Rs[:, None]) / 400)

# terlihat dari salah satu dari 14 x 14 titik mata, 45 m di atas petak main
lihat = np.zeros((A, N), bool)
AZ, ND = 3072, 520
ta = np.arange(AZ) / AZ * 2 * np.pi
jarak = 30 * np.exp(np.linspace(0, np.log(64000 / 30), ND))
for px in np.linspace(-1950, 1950, 14):
    for pz in np.linspace(-1950, 1950, 14):
        mata = float(dekat(np.array([px]), np.array([pz]))[0]) + 45
        x, z = px + np.sin(ta)[:, None] * jarak, pz - np.cos(ta)[:, None] * jarak
        y = np.where((abs(x) < 2040) & (abs(z) < 2040), dekat(x, z) - 6, jauh(x, z) - 12)
        ufuk = np.maximum.accumulate((y - mata) / jarak, 1)
        dx, dz = X - px, Z - pz
        d = np.hypot(dx, dz)
        a = (np.arctan2(dx, -dz) % (2 * np.pi)) / (2 * np.pi) * AZ
        kd = np.log(np.maximum(d, 31) / 30) / np.log(64000 / 30) * (ND - 1) - 2.5
        kd = np.clip(np.floor(kd).astype(int), 0, ND - 1)
        ia = np.floor(a).astype(int) % AZ
        lihat |= (Yk + 4 - mata) / d >= np.minimum(ufuk[ia, kd], ufuk[(ia + 1) % AZ, kd]) - 0.0006
sel = lihat | np.roll(lihat, -1, 0)
sel[:, :-1] |= sel[:, 1:]
sel = sel[:, :-1]
sel = sel | np.roll(sel, 1, 0) | np.roll(sel, -1, 0)
dasar = float(Y.min())
with open(f"{KELUAR}/panorama.bin", "wb") as f:
    f.write(np.round((Y - dasar) * 10).astype("<u2").tobytes())
    f.write(np.round(geser * 254).astype("i1").tobytes())
    f.write(np.concatenate([sel, np.zeros((A, 1), bool)], 1).astype("u1").tobytes())
print("dasar", round(dasar, 2), "sel dipakai %.3f" % sel.mean())
