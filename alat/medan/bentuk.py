"""Tahap 3: bentuk plaza dan koridor jalur di kisi 2 m -> olah/dasar_akhir.npy + bidang koridor + olah/jalur.json"""
import json
import numpy as np
from scipy import ndimage as nd
import scipy.sparse as sp
import scipy.sparse.linalg as spl
from scipy.spatial import cKDTree
from umum import *
from resor import PLAZA, MULUT, TINGKAT, JALUR, LIFT
from rute import tinggi, ulang

DS = 4.0
SISA_LINTANG = {"hijau": 0.2, "biru": 0.28, "merah": 0.4, "hitam": 0.6}
KUAT = {"hijau": 1.0, "biru": 1.0, "merah": 1.0, "hitam": 0.9}
LICIN = {"hijau": 260, "biru": 160, "merah": 90, "hitam": 40}  # bobot kelengkungan profil
acak = np.random.default_rng(7)


def profil(h, ds, gmin, gmaks, lam, ikat):
    """Profil memanjang terdekat ke medan dengan kemiringan dibatasi; ikat = {indeks: tinggi}."""
    n = len(h)
    w = np.ones(n)
    y = h.copy()
    for i, v in ikat.items():
        y[i], w[i] = v, 3000
    G = sp.diags([1 / ds, -1 / ds], [0, 1], (n - 1, n))  # kemiringan turun
    D = sp.diags([-1.0, 1.0], [0, 1], (n - 2, n - 1)) @ G * lam
    rho = 3000.0
    K = spl.splu((sp.diags(w) + D.T @ D + rho * G.T @ G).tocsc())
    z, u = np.clip(G @ y, gmin, gmaks), np.zeros(n - 1)
    for _ in range(1500):  # ADMM
        p = K.solve(w * y + rho * G.T @ (z - u))
        g = G @ p
        z = np.clip(g + u, gmin, gmaks)
        u += g - z
    return p


def derau1(n, ds, skala):
    a = nd.gaussian_filter1d(acak.standard_normal(n + 400), skala / ds)[200:200 + n]
    return a / (np.abs(a).max() + 1e-9)


if __name__ == "__main__":
    H = np.load(data("musim.npy"))[64:-64, 64:-64].astype("f8")
    asli = H.copy()
    ax = np.arange(N) * SEL - SETENGAH
    X, Z = np.meshgrid(ax, ax)
    kunci = np.zeros((N, N), "f4")
    tepi = np.full((N, N), -99.0, "f4")  # jarak ke tepi giling, positif di dalam
    idj = np.zeros((N, N), "u1")
    arah = np.zeros((N, N), "f4")
    lintang = np.zeros((N, N), "f4")
    rute = json.load(open(data("rute.json")))

    # plaza: kubah landai di puncak, miring searah luncur di stasiun lewat, cekung landai di dasar
    MIRING = {"tengah": (1, 0.1, 0.055), "tarik_atas": (1, 0, 0.05)}
    yplaza = {}

    def bidang_plaza(n, x, z):
        px, pz, R = PLAZA[n]
        r = np.hypot(x - px, z - pz)
        if n in MIRING:
            a, b, g = MIRING[n]
            return yplaza[n] - g * ((x - px) * a + (z - pz) * b)
        if n in MULUT:
            r = np.hypot(x - MULUT[n][0], z - MULUT[n][1])
            return yplaza[n] + 0.024 * r * r / (r + 4)
        return yplaza[n] - 0.05 * r * r / (r + 8)

    for n, (px, pz, R) in PLAZA.items():
        r = np.hypot(X - px, Z - pz)
        yplaza[n] = float(np.average(H[r < R]))
        yplaza[n] += {"puncak": -7.0, "punggungan": 0.5}.get(n, 0)  # puncak dipapas supaya jalur biru bisa keluar
        t = bidang_plaza(n, X, Z)
        L = np.clip(2.6 * np.abs(nd.gaussian_filter(t - H, 5) * (r < 200)), 14, 70)
        w = 1 - halus(0, 1, (r - R) / L)
        H = H * (1 - w) + t * w
        kunci = np.maximum(kunci, 1 - halus(R * 0.8, R * 1.15, r))
        m = R - r > tepi
        tepi[m] = (R - r)[m]
        print(f"plaza {n:12s} y={yplaza[n]:.1f}")

    # tapak datar stasiun, panjangnya sepanjang garis lift menurut resor.LIFT
    for l in LIFT:
        a, b = np.array(l["bawah"], float), np.array(l["atas"], float)
        e = (b - a) / np.hypot(*(b - a))
        for o, (s0, s1) in zip((a, b), l["pelataran"]):
            sl, la = (X - o[0]) * e[0] + (Z - o[1]) * e[1], (Z - o[1]) * e[0] - (X - o[0]) * e[1]
            luar = np.hypot(np.maximum(0, np.maximum(s0 - sl, sl - s1)), np.maximum(0, np.abs(la) - 8))
            dekat = luar < 60
            y = float(H[luar == 0].mean()) if o is b else float(tinggi((a - 8 * e)[None], H)[0])  # setinggi mulut antrean
            L = np.clip(2.6 * np.abs(H - y), 9, 40)
            w = np.where(dekat, 1 - halus(0, 1, luar / L), 0)
            H = H * (1 - w) + y * w
            if o is b and "keruk" in l:  # alur masuk kabin: tanah di depan pelataran turun
                m = (1 - halus(8, 20, np.abs(la))) * (sl < s0) * (sl > -l["keruk"] - 25)
                H = H - m * np.maximum(0, H - (y - 0.06 * (s0 - sl))) * (1 - halus(l["keruk"], l["keruk"] + 25, -sl))
                kunci = np.maximum(kunci, m * (sl > -l["keruk"])).astype("f4")
            kunci = np.maximum(kunci, np.where(dekat, 1 - halus(0, 5, luar), 0)).astype("f4")
            tepi = np.maximum(tepi, np.where(dekat, 3 - luar, -99)).astype("f4")

    jalur = []
    for j in JALUR:
        gt, gw, gmin, gmaks = TINGKAT[j["tingkat"]]
        gmaks = j.get("maks", gmaks)
        Q = ulang(np.array(rute[j["nama"]]["garis"]), DS)
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
        ds, n = s[1], len(Q)
        h = tinggi(Q, H)
        hk = tinggi(Q, nd.gaussian_filter(H, 4))
        terkunci = tinggi(Q, kunci) > 0.5
        T = np.gradient(Q, axis=0)
        T /= np.hypot(*T.T)[:, None]
        Lb = np.stack([-T[:, 1], T[:, 0]], 1)  # kanan arah laju
        a, b = j["lebar"]
        hw = (a + (b - a) * (0.5 + 0.5 * derau1(n, ds, 60))) / 2
        if "sempit" in j:  # ruas di antara rusuk batu selebar lantainya
            a, b, c, d, L = j["sempit"]
            hw += (L / 2 - hw) * halus(a, b, s) * (1 - halus(c, d, s))
        # di dalam bidang yang sudah dibentuk, profil mengikuti yang ada; di luar itu dibatasi tingkatnya
        ikat = {i: h[i] for i in np.flatnonzero(terkunci)} | {0: h[0], n - 1: h[-1]}
        seg = terkunci[1:] & terkunci[:-1]
        lo = np.where(seg, 0.006, min(gmin, 0.9 * (h[0] - h[-1]) / s[-1]))
        lam = 6 if j.get("alami") else 1500 if j.get("taman") else LICIN[j["tingkat"]]
        p = profil(np.where(terkunci, h, h if j.get("alami") else hk), ds, lo, gmaks if not j.get("alami") else 1.05, lam, ikat)
        # kemiringan melintang alami yang disisakan
        cl = (tinggi(Q + Lb * 14, H) - tinggi(Q - Lb * 14, H)) / 28
        cl = np.clip(nd.gaussian_filter1d(cl, 5) * SISA_LINTANG[j["tingkat"]], -0.13, 0.13)
        if j.get("taman"):
            cl *= 0
        # bidang (s,u) lewat titik terdekat pada garis rapat
        QR = ulang(Q, 1.0)
        i0, i1 = [int(np.clip((v + SETENGAH) / SEL, 0, N - 1)) for v in (Q[:, 1].min() - 110, Q[:, 1].max() + 110)]
        j0, j1 = [int(np.clip((v + SETENGAH) / SEL, 0, N - 1)) for v in (Q[:, 0].min() - 110, Q[:, 0].max() + 110)]
        kot = np.s_[i0:i1 + 1, j0:j1 + 1]
        x, z = X[kot], Z[kot]
        d, k = cKDTree(QR).query(np.stack([x.ravel(), z.ravel()], 1), distance_upper_bound=100)
        ada = np.isfinite(d)
        d, k = np.where(ada, d, 1e3).reshape(x.shape), np.where(ada, k, 0).reshape(x.shape)
        sr = np.linspace(0, s[-1], len(QR))
        SQ = sr[k]
        f = lambda v: np.interp(SQ, s, v)
        u = (x - QR[k, 0]) * f(Lb[:, 0]) + (z - QR[k, 1]) * f(Lb[:, 1])
        sl = (x - QR[k, 0]) * f(T[:, 0]) + (z - QR[k, 1]) * f(T[:, 1])  # sisa di luar ujung
        W = f(hw)
        if not j.get("alami"):
            grad = f(np.gradient(p, s))
            t = f(p) + grad * np.clip(sl, -60, 60) + f(cl) * np.clip(u, -45, 45)
            beda = np.abs(nd.gaussian_filter(np.where(d < 80, t - H[kot], 0), 4))
            L = np.clip(2.4 * beda, 13, 55)
            w = (1 - halus(0, 1, (d - W) / L)) * (1 - kunci[kot])
            w *= KUAT[j["tingkat"]]
            w = nd.gaussian_filter(w, 1.0)
            H[kot] = H[kot] * (1 - w) + t * w
            kunci[kot] = np.maximum(kunci[kot], 1 - halus(0.85, 1.25, d / W))
            baru = (W - d) > tepi[kot]
            tepi[kot] = np.where(baru, W - d, tepi[kot])
        else:  # bentuk asli dipertahankan, hanya cekungan yang menghentikan pemain diisi
            H[kot] += f(p - h) * (1 - halus(0.4, 2.2, d / W)) * (1 - kunci[kot])
            baru = (d < W) & (tepi[kot] < 0)
        if j["id"] == 0:  # lintasan T-bar: hanya bentuknya
            continue
        kend = baru & (d < W + 30)
        idj[kot] = np.where(kend & (d < W), j["id"], idj[kot])
        arah[kot] = np.where(kend, np.arctan2(-f(T[:, 0]), -f(T[:, 1])), arah[kot])
        lintang[kot] = np.where(kend, u, lintang[kot])
        jalur.append(dict(id=j["id"], nama=j["nama"], tingkat=j["tingkat"], garis=Q, lebar=2 * hw, cut=float(np.abs(p - h).max()), di=Q[np.abs(p - h).argmax()].round().tolist()))

    # haluskan sambungan antarkoridor
    pita = nd.gaussian_filter(((tepi > -16) & (tepi < 5)).astype("f8"), 2)
    H = H * (1 - pita) + nd.gaussian_filter(H, 1.6) * pita
    inti = nd.gaussian_filter((tepi > 0).astype("f8"), 1.5)
    H = H * (1 - inti) + nd.gaussian_filter(H, 1.2) * inti
    np.save(data("dasar_akhir.npy"), H.astype("f8"))
    np.savez(data("koridor.npz"), tepi=tepi, idj=idj, arah=arah, lintang=lintang, kunci=kunci)
    for r in jalur:
        Q = r["garis"]
        h = tinggi(Q, H)
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
        g = -np.gradient(h, s)
        r.update(garis=Q.round(2).tolist(), lebar=r["lebar"].round(1).tolist(), panjang=round(float(s[-1]), 1), turun=round(float(h[0] - h[-1]), 1))
        r["rata"], r["maks"], r["min"] = [round(100 * float(v), 1) for v in ((h[0] - h[-1]) / s[-1], g.max(), g.min())]
        print(f"{r['nama']:14s} L={s[-1]:5.0f} turun={h[0]-h[-1]:4.0f} rata={r['rata']:4.1f}% p95={100*np.percentile(g,95):4.0f}% maks={r['maks']:4.0f}% min={r['min']:5.1f}% naik={np.clip(np.diff(h),0,None).sum():5.2f}m gali/urug={r['cut']:4.1f}m di {r['di']} curam di {Q[g.argmax()].round()}")
    json.dump(jalur, open(data("jalur.json"), "w"))
