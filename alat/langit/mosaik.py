"""Tahap 1: DEM dan tutupan lahan di kisi LV95 -> OLAH/{y30,wc30}.npy (30 m, radius 66 km) dan {y4,wc10}.npy (4 dan 10 m, radius 10,4 km). Pakai: python -I mosaik.py GLO30 ALTI OLAH"""
import glob
import sys
import numpy as np
import rasterio
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

GLO30, ALTI, OLAH = sys.argv[1:4]
E0, N0 = 2769501, 1183851  # pusat petak main, sama dengan PUSAT di alat/medan/umum.py
ESA = "/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_%s_Map.tif"


def kisi(r, s):
    return 2 * r // s + 1, from_origin(E0 - r - s / 2, N0 + r + s / 2, s, s)


def tutupan(ubin, r, s, **buka):
    n, T = kisi(r, s)
    wc = np.zeros((n, n), "u1")
    for u in ubin:
        with rasterio.open(ESA % u, **buka) as d:
            t = np.zeros((n, n), "u1")
            reproject(rasterio.band(d, 1), t, dst_transform=T, dst_crs="EPSG:2056", resampling=Resampling.nearest)
        m = wc == 0
        wc[m] = t[m]
    return wc


R, S = 66000, 30
n, T = kisi(R, S)
h = np.full((n, n), np.nan, "f4")
for f in sorted(glob.glob(f"{GLO30}/*.tif")):
    with rasterio.open(f) as d:
        t = np.full((n, n), np.nan, "f4")
        reproject(rasterio.band(d, 1), t, dst_transform=T, dst_crs="EPSG:2056", dst_nodata=np.nan, resampling=Resampling.cubic)
    m = np.isnan(h) & ~np.isnan(t)
    h[m] = t[m]
b = np.isnan(h)
if b.any():
    h = h[tuple(nd.distance_transform_edt(b, return_distances=False, return_indices=True))]
q = np.arange(n) * S - R
# y dunia: elevasi 1600 m = 0, dikurangi lengkung bumi dan pembiasan
y30 = (h - 1600 - (q ** 2. + q[:, None] ** 2.) * 0.87 / (2 * 6.371e6)).astype("f4")
del h, t, m, b
np.save(f"{OLAH}/y30.npy", y30)
np.save(f"{OLAH}/wc30.npy", tutupan(["N45E009", "N45E006"], R, S, OVERVIEW_LEVEL=0))

r, s = 10400, 4
n, _ = kisi(r, s)
h = np.full((n, n), np.nan, "f4")
for f in sorted(glob.glob(f"{ALTI}/*.tif")):
    with rasterio.open(f) as d:
        a, b = d.read(1), d.bounds
    ks = np.arange(max(int(np.ceil((b.left - (E0 - r)) / s)), 0), min(int(np.floor((b.right - (E0 - r)) / s)), n - 1) + 1)
    bs = np.arange(max(int(np.ceil(((N0 + r) - b.top) / s)), 0), min(int(np.floor(((N0 + r) - b.bottom) / s)), n - 1) + 1)
    if len(ks) == 0 or len(bs) == 0:
        continue
    # simpul keluaran jatuh di antara piksel 2 m: rata-rata 2x2 piksel di sekitarnya
    px, pz = ((E0 - r + ks * s) - b.left) / 2 - 0.5, (b.top - (N0 + r - bs * s)) / 2 - 0.5
    g = nd.map_coordinates(a, np.meshgrid(pz, px, indexing="ij"), order=1, mode="nearest")
    g[g < 100] = np.nan
    h[np.ix_(bs, ks)] = g
q = (np.arange(n) * s - r).astype("f4")
for k in range(0, n, 500):
    z = q[k:k + 500, None]
    b = h[k:k + 500] - 1600 - (q[None] ** 2 + z ** 2) * np.float32(0.87 / (2 * 6.371e6))
    g = nd.map_coordinates(y30, np.broadcast_arrays((z + R) / S, (q[None] + R) / S), order=1)
    h[k:k + 500] = np.where(np.isnan(b), g, b)  # di luar Swiss: GLO-30
np.save(f"{OLAH}/y4.npy", h)
np.save(f"{OLAH}/wc10.npy", tutupan(["N45E009"], r, 10))
