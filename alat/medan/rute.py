"""Tahap 2: cari garis jalur di permukaan musim dingin -> olah/rute.json"""
import heapq, json, math
import numpy as np
from scipy import ndimage as nd
from umum import *
from resor import PLAZA, TINGKAT, JALUR

G = 8.0
musim = np.load(data("musim.npy"))[64:-64, 64:-64]
kasar = nd.gaussian_filter(musim, 6)[::4, ::4]
M = kasar.shape[0]
ARAH = [(a, b) for a in range(-4, 5) for b in range(-4, 5) if 2.5 < math.hypot(a, b) < 4.2 and math.gcd(a, b) == 1]


def tinggi(p, h=musim, o=1):
    p = np.asarray(p, float)
    return nd.map_coordinates(h, [(p[..., 1] + SETENGAH) / SEL, (p[..., 0] + SETENGAH) / SEL], order=o, mode="nearest")


def jarak_garis(P, X, Z, tabung):
    """Jarak ke garis titik arah dalam satuan lebar tabung tiap ruas."""
    d = np.full(X.shape, 1e9)
    for (ax, az), (bx, bz), w in zip(P[:-1], P[1:], tabung):
        dx, dz = bx - ax, bz - az
        t = np.clip(((X - ax) * dx + (Z - az) * dz) / (dx * dx + dz * dz + 1e-9), 0, 1)
        d = np.minimum(d, np.hypot(X - ax - t * dx, Z - az - t * dz) / w)
    return d


def cari(P, tingkat, tabung):
    gt, gw, gmin, gmaks = TINGKAT[tingkat]
    ax = np.arange(M) * G - SETENGAH
    X, Z = np.meshgrid(ax, ax)
    tab = jarak_garis(P, X, Z, np.broadcast_to(tabung, len(P) - 1))
    dalam = tab < 1
    gz, gx = np.gradient(kasar, G)
    idx = lambda p: (round((p[1] + SETENGAH) / G), round((p[0] + SETENGAH) / G))
    a, b = idx(P[0]), idx(P[-1])
    dist, asal, antre = {a: 0.0}, {}, [(0.0, a)]
    while antre:
        d, u = heapq.heappop(antre)
        if u == b:
            break
        if d > dist[u]:
            continue
        for di, dj in ARAH + ([(b[0] - u[0], b[1] - u[1])] if 0 < max(abs(b[0] - u[0]), abs(b[1] - u[1])) < 4 else []):
            v = (u[0] + di, u[1] + dj)
            if not (0 <= v[0] < M and 0 <= v[1] < M and dalam[v]):
                continue
            L = G * math.hypot(di, dj)
            g = (kasar[u] - kasar[v]) / L
            lintang = abs(gx[u] * di - gz[u] * dj) * G / L
            c = 1 + ((g - gt) / gw) ** 2 + 60 * max(0, gmin - g) + 150 * max(0, g - gmaks) + 1.2 * lintang + 0.5 * tab[v] ** 2
            n = d + L * c
            if n < dist.get(v, 1e18):
                dist[v], asal[v] = n, u
                heapq.heappush(antre, (n, v))
    jalan = [b]
    while jalan[-1] != a:
        jalan.append(asal[jalan[-1]])
    Q = np.array([(j * G - SETENGAH, i * G - SETENGAH) for i, j in jalan[::-1]], float)
    Q[0], Q[-1] = P[0], P[-1]
    return Q


def ulang(Q, ds):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    n = max(2, round(s[-1] / ds)) + 1
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, Q[:, k]) for k in (0, 1)], 1)


def licin(Q, sig, ds=4.0):
    Q = ulang(Q, ds)
    # cermin ganjil menjaga ujung tetap di tempat
    q = nd.gaussian_filter1d(np.r_[2 * Q[0] - Q[1:200][::-1], Q, 2 * Q[-1] - Q[-200:-1][::-1]], sig / ds, axis=0)
    n0 = len(Q[1:200])
    return ulang(q[n0:n0 + len(Q)], ds)


if __name__ == "__main__":
    hasil = {}
    for j in JALUR:
        P = []
        for t in j["titik"]:
            if isinstance(t, str):
                P.append(PLAZA[t][:2])
            elif isinstance(t[0], str):
                q = np.array(hasil[t[0]]["garis"])
                P.append(tuple(q[int(t[1] * (len(q) - 1))]))
            else:
                P.append(t)
        Q = np.array(P, float) if j.get("taman") or j.get("lurus") else cari(P, j["tingkat"], j["tabung"])
        Q = licin(licin(Q, 40 if j["tingkat"] != "hitam" else 18), 20)
        h = tinggi(Q)
        d = np.hypot(*np.diff(Q, axis=0).T)
        s = np.r_[0, np.cumsum(d)]
        g = -np.gradient(nd.gaussian_filter1d(h, 5), s)
        k = np.gradient(np.unwrap(np.arctan2(*np.gradient(Q, axis=0).T)), s)
        hasil[j["nama"]] = dict(garis=Q.round(2).tolist())
        print(f"{j['nama']:14s} L={s[-1]:5.0f} turun={h[0]-h[-1]:4.0f} rata={100*(h[0]-h[-1])/s[-1]:4.1f}% p95={100*np.percentile(g,95):4.0f}% maks={100*g.max():4.0f}% min={100*g.min():4.0f}% naik={np.clip(np.diff(h),0,None).sum():4.0f}m Rmin={1/np.abs(k).max():4.0f}")
    json.dump(hasil, open(data("rute.json"), "w"))
