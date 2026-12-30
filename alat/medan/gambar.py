"""Gambar peta periksa: hillshade permukaan akhir + jalur + lift + pohon + taman -> $KERJA/gambar"""
import json, sys
from PIL import ImageDraw
from scipy import ndimage as nd
from umum import *
from resor import PLAZA

WARNA = {"hijau": (0, 150, 0), "biru": (0, 70, 255), "merah": (225, 0, 0), "hitam": (0, 0, 0)}


def permukaan(x0, x1, z0, z1, px):
    k = px / (x1 - x0)
    X, Z = np.meshgrid(np.linspace(x0, x1, px), np.linspace(z0, z1, round((z1 - z0) * k)))
    H = np.load(data("dasar_final.npy"))
    h = nd.map_coordinates(H, [(Z + SETENGAH) / SEL, (X + SETENGAH) / SEL], order=3, prefilter=False, mode="nearest")
    P = np.load(data("petak.npz"))
    for n, (kot, sel) in json.load(open(data("petak.json"))).items():
        if n in ("taman", "mogul", "celah"):
            h += nd.map_coordinates(P[n], [(Z - kot[2]) / sel, (X - kot[0]) / sel], order=3, prefilter=False, mode="constant")
    return h, 1 / k


def gambar(nama, x0, x1, z0, z1, px=1400, garis=True, iv=20, az=315):
    h, r = permukaan(x0, x1, z0, z1, px)
    hs = bayang(h, r, az)
    img = np.stack([25 + hs * 225, 32 + hs * 222, 48 + hs * 207], -1)
    if iv:
        for s, f in ((iv, 0.88), (iv * 5, 0.65)):
            q = np.floor(h / s)
            img[(q != np.roll(q, 1, 0)) | (q != np.roll(q, 1, 1))] *= f
    im = Image.fromarray(np.clip(img, 0, 255).astype("u1"))
    D = ImageDraw.Draw(im)
    t = lambda x, z: ((x - x0) / r, (z - z0) / r)
    if os.path.exists(data("pohon.npy")):
        for x, z in np.load(data("pohon.npy"))[:, :2]:
            if x0 < x < x1 and z0 < z < z1:
                a, b = t(x, z)
                q = max(0.4, 1.3 / r)
                D.ellipse([a - q, b - q, a + q, b + q], fill=(20, 70, 35))
    if garis:
        for j in json.load(open(data("jalur.json"))):
            q = np.array(j["garis"])
            T = np.gradient(q, axis=0)
            T /= np.hypot(*T.T)[:, None]
            w = np.array(j["lebar"])[:, None] / 2
            for s in (-1, 1):
                D.line([t(*p) for p in q + s * w * np.stack([-T[:, 1], T[:, 0]], 1)], fill=WARNA[j["tingkat"]], width=1)
            D.line([t(*p) for p in q], fill=WARNA[j["tingkat"]], width=2 if px / (x1 - x0) < 1 else 1)
            m = q[len(q) // 2]
            if x0 < m[0] < x1 and z0 < m[1] < z1:
                D.text(t(*m), j["nama"], fill=(200, 0, 160))
        if os.path.exists(data("lift.json")):
            for l in json.load(open(data("lift.json"))):
                D.line([t(l["bawah"]["x"], l["bawah"]["z"]), t(l["atas"]["x"], l["atas"]["z"])], fill=(180, 0, 180), width=2)
                for m in l["menara"]:
                    a, b = t(m["x"], m["z"])
                    D.rectangle([a - 3, b - 3, a + 3, b + 3], fill=(180, 0, 180))
        for n, (x, z, R) in PLAZA.items():
            a, b = t(x, z)
            D.ellipse([a - R / r, b - R / r, a + R / r, b + R / r], outline=(255, 140, 0))
    if x1 - x0 < 1000:
        for f in json.load(open(data("taman.json"))):
            a, b = t(f["x"], f["z"])
            D.text((a + 4, b + 4), f["nama"], fill=(200, 0, 0))
            if "panjang" in f:
                c, s = -np.sin(f["arah"]) * f["panjang"] / 2, -np.cos(f["arah"]) * f["panjang"] / 2
                D.line([t(f["x"] - c, f["z"] - s), t(f["x"] + c, f["z"] + s)], fill=(200, 0, 0), width=2)
    st = 200 if x1 - x0 > 1500 else 50
    for v in np.arange(np.ceil(x0 / st) * st, x1, st):
        D.text((t(v, 0)[0], 1), f"{v:.0f}", fill="red")
    for v in np.arange(np.ceil(z0 / st) * st, z1, st):
        D.text((1, t(0, v)[1]), f"{v:.0f}", fill="red")
    im.save(f"{KERJA}/gambar/{nama}.png")


if __name__ == "__main__":
    mau = sys.argv[1:]
    for a in (("akhir_penuh", -2048, 2048, -2048, 2048, 1600), ("akhir_taman", -680, 80, 640, 920, 1600, True, 0),
              ("akhir_celah", -1580, -1060, -700, -240, 1300, True, 5, 60), ("akhir_mogul", -1620, -1220, -420, 160, 1000, True, 0, 100),
              ("akhir_dasar", 1200, 1900, 100, 900, 1300, True, 5), ("akhir_tengah", -200, 700, -700, 200, 1300, True, 5)):
        if not mau or a[0].split("_")[1] in mau:
            gambar(*a)
