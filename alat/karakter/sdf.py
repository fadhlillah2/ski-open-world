"""Primitif SDF + ekstraksi permukaan dengan label bahan."""
import numpy as np
from skimage.measure import marching_cubes
from inti import rot, X, Y, Z, D


def kapsul(p, a, b, ra, rb=None):
    a, b = np.asarray(a, float), np.asarray(b, float); rb = ra if rb is None else rb
    ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)


def kotak(p, c, h, r=0.0, R=None):
    q = p - np.asarray(c, float)
    if R is not None: q = q @ R
    q = np.abs(q) - (np.asarray(h, float) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r


def elips(p, c, r, R=None):
    q = p - np.asarray(c, float)
    if R is not None: q = q @ R
    r = np.asarray(r, float)
    k0 = np.linalg.norm(q / r, axis=1); k1 = np.linalg.norm(q / r ** 2, axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def polisegmen(p, titik, r):
    """Jarak ke garis patah ber-radius r (skalar atau per titik)."""
    titik = np.asarray(titik, float); r = np.broadcast_to(r, len(titik))
    return np.min([kapsul(p, titik[i], titik[i + 1], r[i], r[i + 1]) for i in range(len(titik) - 1)], 0)


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smaks(a, b, k): return -smin(-a, -b, k)


class Rakit:
    """Gabungan bertanda bahan: tambah(d, id) mengambil minimum; ukir(d) mengurangi."""
    def __init__(self): self.d = None; self.id = None
    def tambah(self, d, i, k=0.0):
        d = np.asarray(d, np.float32)
        if self.d is None: self.d, self.id = d, np.full(len(d), i, np.int16); return self
        self.id = np.where(d < self.d, i, self.id).astype(np.int16)
        self.d = smin(self.d, d, k) if k else np.minimum(self.d, d)
        return self
    def ukir(self, d, k=0.0, i=None):
        if i is not None: self.id = np.where(-d > self.d, i, self.id).astype(np.int16)
        self.d = smaks(self.d, -d, k) if k else np.maximum(self.d, -d)
        return self


def ekstrak(fungsi, lo, hi, h, proyeksi=2):
    """fungsi(P)->(d,id). Kembali v,f,id."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    n = np.ceil((hi - lo) / h).astype(int) + 1
    ax = [lo[k] + np.arange(n[k]) * h for k in range(3)]
    vol = np.empty(n, np.float32)
    yz = np.stack(np.meshgrid(ax[1], ax[2], indexing='ij'), -1).reshape(-1, 2)
    st = max(1, 400000 // len(yz))
    for i in range(0, n[0], st):
        xs = ax[0][i:i + st]
        P = np.concatenate([np.repeat(xs, len(yz))[:, None], np.tile(yz, (len(xs), 1))], 1)
        vol[i:i + st] = fungsi(P)[0].reshape(len(xs), n[1], n[2])
    v, f, _, _ = marching_cubes(vol, 0.0, spacing=(h, h, h)); v = v + lo; f = f[:, ::-1].copy()
    e = h * .25
    for _ in range(proyeksi):
        d0 = fungsi(v)[0]
        g = np.stack([fungsi(v + e * a)[0] - fungsi(v - e * a)[0] for a in np.eye(3)], 1) / (2 * e)
        l2 = np.maximum((g * g).sum(1), .3)
        v = v - np.clip(d0 / l2, -h, h)[:, None] * g
    # arah muka ke luar
    c = np.einsum('ij,ij->i', v[f[:, 0]], np.cross(v[f[:, 1]], v[f[:, 2]])).sum()
    if c < 0: f = f[:, ::-1].copy()
    return v, f, fungsi(v)[1]


def remesh(v, f, n, bagi=0):
    """Segitiga seragam (ACVD) dengan ~n titik."""
    import pyvista as pv, pyacvd
    m = pv.PolyData(v, np.c_[np.full(len(f), 3), f].ravel())
    c = pyacvd.Clustering(m)
    if bagi: c.subdivide(bagi)
    c.cluster(n); r = c.create_mesh()
    return np.array(r.points, float), np.array(r.faces).reshape(-1, 4)[:, 1:]
