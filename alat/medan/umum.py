"""Tetapan dan alat bersama pengolah medan. Folder data mentah: $KERJA (bawaan games-bahan/ski-open-world/medan di sebelah folder induk proyek ini)."""
import os
import numpy as np
import rasterio
from PIL import Image

SINI = os.path.dirname(os.path.abspath(__file__))
KERJA = os.path.expanduser(os.environ.get("KERJA", os.path.normpath(f"{SINI}/../../../../games-bahan/ski-open-world/medan")))
ASET = os.path.join(SINI, "../../public/aset/medan")
PUSAT = (2769501, 1183851)  # LV95; simpul kisi jatuh tepat di pusat piksel DTM 2 m
SEL, N = 2.0, 2049  # kisi dasar: 2049 x 2049 simpul, -2048..2048 m
SETENGAH = 2048.0
DASAR = 1600.0  # elevasi (mdpl) untuk y = 0


def data(nama):
    return os.path.join(KERJA, "olah", nama)


def mosaik(folder, res, x0, x1, z0, z1):
    """Rakit ubin 1 km swisstopo; hasil[baris z, kolom x], simpul dari (x0,z0) sampai (x1,z1) termasuk."""
    p = round(1000 / res)
    nx, nz = round((x1 - x0) / res) + 1, round((z1 - z0) / res) + 1
    out = np.full((nz, nx), np.nan, "f4")
    # indeks piksel global: kolom = (E - res/2)/res, baris dari utara
    c0 = round((PUSAT[0] + x0 - res / 2) / res)
    r0 = round((PUSAT[1] - z0 - res / 2) / res)  # menurun ke selatan
    for e in range(c0 // p, (c0 + nx - 1) // p + 1):
        for n in range((r0 - nz + 1) // p, r0 // p + 1):
            f = f"{KERJA}/{folder}/{e}-{n}.tif"
            if not os.path.exists(f):
                continue
            with rasterio.open(f) as s:
                a = s.read(1)
            kb, ks = e * p - c0, r0 - (n * p + p - 1)  # posisi sudut kiri-atas ubin di hasil
            x_a, x_b, z_a, z_b = max(kb, 0), min(kb + p, nx), max(ks, 0), min(ks + p, nz)
            out[z_a:z_b, x_a:x_b] = a[z_a - ks:z_b - ks, x_a - kb:x_b - kb]
    return out


def halus(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lereng(h, sel=SEL):
    gz, gx = np.gradient(h, sel)
    return np.degrees(np.arctan(np.hypot(gx, gz)))


def bayang(h, sel=SEL, az=315, el=38):
    gz, gx = np.gradient(h, sel)
    az, el = np.radians(az), np.radians(el)
    nz = 1 / np.sqrt(gx**2 + gz**2 + 1)
    return np.clip((-gx * np.sin(az) * np.cos(el) + gz * np.cos(az) * np.cos(el) + np.sin(el)) * nz, 0, 1)


def simpan_gambar(a, nama):
    os.makedirs(f"{KERJA}/gambar", exist_ok=True)
    Image.fromarray(np.clip(a, 0, 255).astype("u1")).save(f"{KERJA}/gambar/{nama}")
