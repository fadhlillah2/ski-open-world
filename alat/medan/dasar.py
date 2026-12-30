"""Tahap 1: DTM/DSM swisstopo -> permukaan musim dingin 2 m, tajuk pohon, dan letak pohon asli."""
import os
import numpy as np
from scipy import ndimage as nd
from umum import *

os.makedirs(data(""), exist_ok=True)
TEPI = 64  # simpul cadangan tiap sisi supaya penghalusan tidak rusak di tepi
R = SETENGAH + TEPI * SEL
tanah = mosaik("alti/d2", 2.0, -R, R, -R, R)
assert not np.isnan(tanah).any()
wc = np.load(f"{KERJA}/kerja/wc20.npy")
Z, X = np.meshgrid(np.arange(-R, R + 1, SEL, "f4"), np.arange(-R, R + 1, SEL, "f4"), indexing="ij")
# rekonstruksi jaraknya kecil: pusat wc20 = 2769400/1183650
ci = ((X + PUSAT[0] - 2769400 + 56000) / 20).astype(int)
ri = ((56000 - (PUSAT[1] - Z - 1183650)) / 20).astype(int)
bangun = nd.gaussian_filter((wc[ri, ci] == 50).astype("f4"), 25)
desa = halus(0.02, 0.12, bangun)
# lereng permukiman: tembok penahan dan teras di luar kelas bangunan ikut dihapus
kotak = halus(250, 420, X) * halus(330, 430, Z) * (1 - halus(920, 1020, Z)) * (1 - halus(1480, 1600, X) * halus(700, 800, Z))
desa = np.maximum(desa, kotak)

g = lambda a, m: nd.gaussian_filter(a, m / SEL)
tegak = halus(36, 48, lereng(g(tanah, 5)))
landai = 1 - halus(16, 30, lereng(g(tanah, 14)))
s = g(tanah, 5)
s = s + (g(tanah, 11) - s) * landai  # jalan setapak, teras, parit tertimbun
s = s + (g(tanah, 26) - s) * desa  # tapak bangunan dan jalan desa dihapus
# batu menonjol: puncak yang lebih dari ~1 m di atas selimut salju tetap muncul
sisa = (tanah - s) - 1.0
s = s + (1 - desa) * np.where(sisa > 0, sisa, 0) * (1 - landai)
musim = s + (g(tanah, 1.6) - s) * tegak * (1 - desa)
np.save(data("tanah.npy"), tanah[TEPI:-TEPI, TEPI:-TEPI])
np.save(data("musim.npy"), musim.astype("f4"))
np.save(data("desa.npy"), desa[TEPI:-TEPI, TEPI:-TEPI].astype("f2"))
np.save(data("wc.npy"), wc[ri, ci][TEPI:-TEPI, TEPI:-TEPI])

# pohon asli dari DSM - DTM, per petak supaya hemat RAM
pohon = []
tajuk = np.zeros((N, N), "f4")
B = 512.0
for x0 in np.arange(-SETENGAH, SETENGAH, B):
    for z0 in np.arange(-SETENGAH, SETENGAH, B):
        # DSM 0,5 m berpusat di kelipatan +0,25; geser 0,25 m diabaikan untuk letak pohon
        q = mosaik("dsm", 0.5, x0 - 8 + 0.25, x0 + B + 8 - 0.25, z0 - 8 + 0.25, z0 + B + 8 - 0.25)
        zz, xx = np.meshgrid(np.arange(q.shape[0]) * 0.5 + z0 - 7.75, np.arange(q.shape[1]) * 0.5 + x0 - 7.75, indexing="ij")
        t = nd.map_coordinates(tanah, [(zz + R) / SEL, (xx + R) / SEL], order=1)
        c = nd.gaussian_filter(np.nan_to_num(q - t), 1.0)
        c[c > 45] = 0
        mx = nd.maximum_filter(c, footprint=np.hypot(*np.mgrid[-4:5, -4:5]) <= 4.2)
        m = (c == mx) & (c > 2.5) & (xx >= x0) & (xx < x0 + B) & (zz >= z0) & (zz < z0 + B)
        pohon.append(np.stack([xx[m], zz[m], c[m]], 1))
        k = c[16:16 + 1024, 16:16 + 1024].reshape(256, 4, 256, 4).max((1, 3))
        i, j = int((z0 + SETENGAH) / SEL), int((x0 + SETENGAH) / SEL)
        tajuk[i:i + 256, j:j + 256] = k
pohon = np.concatenate(pohon).astype("f4")
np.save(data("pohon_asli.npy"), pohon)
np.save(data("tajuk.npy"), tajuk)
print("elev", musim.min(), musim.max(), "pohon asli", len(pohon))
