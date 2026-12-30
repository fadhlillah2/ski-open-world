"""Kepala MakeHuman sebagai SDF: kulit, rambut, penutup leher (buff), kupluk, rambut ekor kuda."""
import numpy as np
from scipy import ndimage as ndi
from sdf import *
from keras import *
import pakaian as pk

LOK, HIK, HK = np.array([-.16, 1.44, -.17]), np.array([.16, 1.90, .15]), .0025


class Kepala:
    def __init__(self, badan):
        b = np.load(badan); v, f = b['v'], b['f']; h = np.where(v[f][:, :, 1].max(1) > 1.40)[0]
        pk.H, pk.LO = HK, LOK; pk.NN = np.ceil((HIK - LOK) / HK).astype(int) + 1
        self.d = ndi.gaussian_filter(pk.jarak(pk.voksel(v, f)), 1.0)
    def __call__(self, P):
        q = (P - LOK) / HK; lim = np.array(self.d.shape) - 1
        return ndi.map_coordinates(self.d, np.clip(q, 0, lim).T, order=1) + np.linalg.norm(q - np.clip(q, 0, lim), axis=1) * HK

    def muka(self, P): return self.wajah(P, True)

    def wajah(self, P, terbuka=False):
        """kulit (KULIT), rambut (KAINR), buff (KAINR2); terbuka: buff diturunkan ke bawah dagu"""
        x, y, z = P.T; r = Rakit(); d = self(P)
        r.tambah(np.maximum(d, 1.47 - y), KULIT)
        rambut = np.maximum(d - .008, -(y - np.interp(z, [-.12, -.07, -.02, .03, .1], [1.785, 1.775, 1.70, 1.665, 1.635])))
        r.tambah(rambut, KAINR, .002)
        atas = np.interp(z, [-.14, -.09, -.03, .03, .1], [1.688, 1.684, 1.668, 1.652, 1.640]) + .0018 * np.sin(60 * np.arctan2(x, -z))
        if terbuka: atas = np.interp(z, [-.10, -.03, .03, .1], [1.606, 1.612, 1.625, 1.632]) + .0018 * np.sin(60 * np.arctan2(x, -z))
        th = np.arctan2(x, -z); lap = (.0016 + .0009 * np.sin(2 * th + 9 * y)) * np.sin(y * 230 + 1.9 * np.sin(2 * th + .6) + 1.2 * np.sin(5 * th + 40 * y)) * halus(1.70, 1.62, y)
        leher = np.hypot(x / .070, (z - (1.60 - y) * .10 - .002) / .078)
        buff = smin(d - .0065, (leher - 1) * .07, .025) + lap
        r.tambah(smaks(np.maximum(buff, 1.46 - y), y - atas, .004), KAINR2)
        return r.d, r.id

    def kupluk(self, P): return kupluk(P, self)
    def kuncir(self, P):
        """Ekor kuda rendah keluar dari bawah helm."""
        t = np.array([[0, 1.665, .105], [0, 1.655, .135], [.004, 1.615, .158], [.008, 1.55, .166], [.004, 1.48, .168], [-.004, 1.42, .165], [-.006, 1.37, .160]])
        x, y, z = P.T; u = np.arctan2(x, z - .16)
        d = polisegmen(P * [1, 1, 1.25] - [0, 0, .25 * .16], t, np.array([.012, .017, .022, .025, .023, .017, .005]))
        return d + .0016 * np.sin(9 * u + 40 * y) + .0009 * np.sin(23 * u - 70 * y), np.full(len(P), KAINR, np.int16)


KOTAK_KEPALA = {
    'kepala': ('wajah', [-.12, 1.46, -.145], [.12, 1.87, .125], .003),
    'muka': ('muka', [-.12, 1.46, -.145], [.12, 1.87, .125], .0025),
    'kupluk': ('kupluk', [-.125, 1.66, -.145], [.125, 1.89, .135], .003),
    'kuncir': ('kuncir', [-.05, 1.36, .08], [.05, 1.70, .21], .0025),
}

if __name__ == '__main__':
    import sys
    from lihat import gambar
    K = Kepala(sys.argv[1]); W = np.array([[.82, .82, .84], [.12, .12, .13], [.05, .05, .05], [.7, .7, .72], [.08, .08, .08], [.75, .55, .45], [.1, .2, .3], [.05, .05, .05], [.25, .18, .12], [.2, .3, .5], [.03, .03, .03]])
    ms = {}
    for n, (m, lo, hi, h) in KOTAK_KEPALA.items():
        v, f, i = ekstrak(getattr(K, m), lo, hi, h); ms[n] = (v, f, W[i]); print(n, len(v))
    c = (0, 1.66, 0)
    gambar(sys.argv[2], [ms['muka'], ms['kuncir']], [(a, e, c, .5) for a, e in ((180, 0), (90, 5), (150, 5))], (400, 460))
    gambar(sys.argv[2].replace('.png', '2.png'), [ms['kepala'], ms['kupluk']], [(a, e, c, .5) for a, e in ((0, 5), (90, 5), (150, 5))], (400, 460))
