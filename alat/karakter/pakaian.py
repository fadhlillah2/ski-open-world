"""Bentuk awal jaket dan celana (sebelum simulasi) + badan penumbuk, pada pose bangun (paha terbuka).
Pakai: python pakaian.py <badan.npz> <dir keluar>"""
import sys, os
import numpy as np, pyvista as pv
from vtkmodules.vtkImagingStencil import vtkImageStencil, vtkPolyDataToImageStencil
from scipy import ndimage as ndi
from skimage.measure import marching_cubes
from inti import *
from sdf import *
from keras import sepatu

H = .008
LO = np.array([-.72, -.02, -.34]); HI = np.array([.72, 1.70, .34])
NN = np.ceil((HI - LO) / H).astype(int) + 1
BUKA = 10.0     # derajat abduksi paha saat bangun


def poseBangun():
    r = {}
    for s, m in (('ka', 1), ('ki', -1)):
        for t in ('paha', 'betis', 'kaki'): r[f'{t}_{s}'] = rot(Z, m * BUKA * D)
    return matriks(r)


def voksel(v, f):
    g = pv.ImageData(dimensions=NN, spacing=(H,) * 3, origin=LO)
    m = pv.PolyData(v, np.c_[np.full(len(f), 3), f].ravel())
    st = vtkPolyDataToImageStencil(); st.SetInputData(m); st.SetOutputSpacing(H, H, H)
    st.SetOutputOrigin(*LO); st.SetOutputWholeExtent(0, NN[0] - 1, 0, NN[1] - 1, 0, NN[2] - 1); st.Update()
    g['a'] = np.zeros(g.n_points, np.uint8)
    im = vtkImageStencil(); im.SetInputData(g); im.SetStencilConnection(st.GetOutputPort()); im.ReverseStencilOn()
    im.SetBackgroundValue(1); im.Update()
    a = pv.wrap(im.GetOutput())['a'].reshape(NN, order='F') > 0
    return a


def jarak(a): return ((ndi.distance_transform_edt(~a) - ndi.distance_transform_edt(a)) * H).astype(np.float32)
def ps(): return np.stack(np.meshgrid(*[LO[k] + np.arange(NN[k]) * H for k in range(3)], indexing='ij'), -1).reshape(-1, 3).astype(np.float32)


def permukaan(d, n, potong=()):
    """MC -> buang muka di luar bidang potong -> remesh seragam n titik."""
    v, f, _, _ = marching_cubes(ndi.gaussian_filter(d, .8), 0.0, spacing=(H,) * 3); v = v + LO; f = f[:, ::-1]
    m = pv.PolyData(v, np.c_[np.full(len(f), 3), f].ravel()).connectivity('largest')
    m = m.smooth_taubin(n_iter=30, pass_band=.08)
    for asal, nrm in potong: m = m.clip(normal=nrm, origin=asal, invert=True)
    m = m.extract_surface(algorithm='dataset_surface').triangulate().clean().connectivity('largest')
    m = pv.PolyData(np.asarray(m.points), m.faces)
    v, f = remesh(np.array(m.points), m.faces.reshape(-1, 4)[:, 1:], n, 1 if m.n_points < n * 5 else 0)
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    return v, f


def arahLuar(v, f, d):
    """Balik urutan muka bila normal menunjuk ke dalam medan jarak d."""
    from lihat import normalTitik
    n = normalTitik(v, f); q = lambda x: d[tuple(np.clip(np.round((x - LO) / H).astype(int), 0, NN - 1).T)]
    return f if (q(v + n * .012) - q(v - n * .012)).mean() > 0 else f[:, ::-1].copy()


if __name__ == '__main__':
    src, out = sys.argv[1:3]
    b = np.load(src); M0 = poseBangun(); J = np.array([M0[i, :, :3] @ SENDI[i] + M0[i, :, 3] for i in range(len(NAMA))])
    v = kulit(b['v'], b['W'], M0); f = b['f']; Wu = b['Wu']; U = {n: i for i, n in enumerate(UTAMA)}
    P = ps(); sh = lambda d: np.asarray(d, bool if getattr(d, 'dtype', None) == bool else np.float32).reshape(NN)
    dB = jarak(voksel(v, f))
    dB = np.minimum(dB, 1)
    j = lambda n: J[IDX[n]]
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    dl = {}
    for s, m in (('ka', 1), ('ki', -1)):
        a, h, t = j(f'lengan_{s}'), j(f'hasta_{s}'), j(f'tangan_{s}'); u = (t - h) / np.linalg.norm(t - h)
        bh = np.array([m * .10, 1.455, .012]); tg = a + (h - a) * .5
        dl[s] = polisegmen(P, [bh, a, tg, h, h + u * .10, t - u * .0], [.063, .071, .067, .061, .057, .049])
    lenganD = np.minimum(dl['ka'], dl['ki'])
    # batang tubuh tanpa lengan
    bukanLengan = (np.abs(x) < .165 + .02 * halus(1.30, 1.2, y)) | ((y < .97) & (np.abs(x) < .30))
    badan = np.where(bukanLengan, dB.ravel(), 1)
    def tabung(tb, eks=2.3):
        tb = np.array(tb, float); a, b, c = (np.interp(y, tb[:, 0], ndi.gaussian_filter1d(tb[:, k], .5)) for k in (1, 2, 3))
        e = (np.abs(x / a) ** eks + np.abs((z - c) / b) ** eks) ** (1 / eks)
        return np.maximum((e - 1) * np.minimum(a, b), np.maximum(tb[0, 0] - y, y - tb[-1, 0]))
    ease = .016 + .008 * halus(1.30, 1.0, y) - .006 * halus(1.36, 1.46, y)
    # y, setengah lebar, setengah tebal, geser z
    tubuhJ = tabung([(.70, .214, .152, .008), (.80, .210, .152, .008), (.90, .203, .150, .008), (1.0, .189, .143, .008), (1.10, .178, .136, .004),
                     (1.20, .178, .136, .004), (1.30, .183, .138, .006), (1.38, .176, .134, .010), (1.45, .140, .108, .016), (1.50, .105, .09, .016), (1.53, .09, .085, .014)])
    batang = smin(tubuhJ, np.maximum(badan - ease, .70 - y), .03)
    jk = smin(batang, lenganD, .035)
    jk = smin(jk, np.where(y > 1.36, dB.ravel() - .012, 1), .02)
    # kerah berdiri
    kr = kapsul(P, [0, 1.46, .012], [0, 1.66, -.012], .083, .078); jk = smin(jk, kr, .03)
    jk = sh(jk)
    pot = [((0, .838, 0), (0, -1, -.12)), ((0, 1.612, 0), (0, 1, -.28))]
    for s, m in (('ka', 1), ('ki', -1)):
        h, t = j(f'hasta_{s}'), j(f'tangan_{s}'); u = (t - h) / np.linalg.norm(t - h); pot.append((tuple(t - u * .012), tuple(u)))
    vj, fj = permukaan(jk, 36000, pot); fj = arahLuar(vj, fj, jk)

    # celana
    pg = tabung([(.84, .186, .138, .012), (.92, .184, .136, .014), (1.0, .170, .124, .010), (1.06, .150, .108, .004), (1.12, .146, .106, .003)])
    pg = smin(pg, np.where((y > .84) & (y < 1.12), badan - .010, 1), .03)
    cl = pg
    for s, m in (('ka', 1), ('ki', -1)):
        a, h, t = j(f'paha_{s}'), j(f'betis_{s}'), j(f'kaki_{s}'); d2 = (t - h) / np.linalg.norm(t - h)
        k = polisegmen(P, [a + [m * .004, -.03, .012], a + (h - a) * .45 + [0, 0, .004], h + [0, 0, -.004], h + d2 * .17 + [0, 0, .012], t + d2 * .05 + [0, 0, .006]],
                       [.098, .093, .083, .087, .099])
        cl = smin(cl, k, .055)
    cl = smin(cl, np.where((y < .95) & (y > .45), badan - .012, 1), .03)
    cl = sh(cl); pot = [((0, 1.075, 0), (0, 1, 0))]
    for s, m in (('ka', 1), ('ki', -1)):
        h, t = j(f'betis_{s}'), j(f'kaki_{s}'); u = (t - h) / np.linalg.norm(t - h)
        pot.append((tuple(t + u * .020), tuple(rot(X, .45) @ u)))
    vc, fc = permukaan(cl, 34000, pot); fc = arahLuar(vc, fc, cl)

    # tudung terkulai: mangkuk di punggung atas, bibirnya melingkari leher; dipotong di permukaan jaket (jahitan leher)
    c = halus(1.33, 1.56, y); td = elips(np.c_[x / (.62 + .38 * c), y, z], [0, 1.500, .120], [.138, .140, .092])
    td = smin(td, elips(P, [0, 1.555, .030], [.128, .060, .118]), .04); td = sh(td)
    vt, ft = permukaan(td, 8200, [((0, 1.592, .03), (0, 1, .20)), ((0, 1.55, -.052), (0, .0, -1))])
    dj = ndi.map_coordinates(jk, ((vt - LO) / H).T, order=1); ft = ft[dj[ft].max(1) > .002]
    m = pv.PolyData(vt, np.c_[np.full(len(ft), 3), ft].ravel()).connectivity('largest').extract_surface(algorithm='dataset_surface').clean()
    vt, ft = np.array(m.points, float), m.faces.reshape(-1, 4)[:, 1:]; ft = arahLuar(vt, ft, td)

    # penumbuk: badan + poros sepatu, tanpa jari
    tk = dB.ravel().copy()
    for s, m in (('ka', 1), ('ki', -1)):
        Mk = M0[IDX[f'kaki_{s}']]; q = (P - Mk[:, 3]) @ Mk[:, :3]; q = q - np.array([m * .105, 0, 0])
        t = np.clip((q[:, 1] - .10) / .24, 0, 1); rx, rz = .056 + .012 * t, .069 + .002 * t
        e = (np.abs(q[:, 0] / rx) ** 2.5 + np.abs((q[:, 2] - .026) / rz) ** 2.5) ** .4
        man = np.maximum((e - 1) * .055, np.maximum(.03 - q[:, 1], q[:, 1] - .345))
        dpn = kapsul(q, [0, .075, .03], [0, .065, -.17], .047, .040)
        ts = j(f'tangan_{s}'); hs = j(f'hasta_{s}'); u = (ts - hs) / np.linalg.norm(ts - hs)
        tk = np.minimum(tk, smin(man, dpn, .02))
        tk = np.where((P - ts) @ u > .01, 1, tk); tk = np.minimum(tk, kapsul(P, ts - u * .03, ts + u * .05, .034))
    tk = np.maximum(tk, y - 1.66)
    vb, fb = permukaan(sh(tk), 9000); fb = arahLuar(vb, fb, sh(tk))

    interp = lambda d, p: ndi.map_coordinates(sh(d), ((p - LO) / H).T, order=1, mode='nearest')
    def anggota(p):
        L = np.zeros((len(p), 2)); T = np.zeros((len(p), 2))
        bt = interp(batang, p)
        for k, (s, m) in enumerate((('ka', 1), ('ki', -1))):
            L[:, k] = halus(-.02, .05, bt - interp(dl[s], p)) * (p[:, 0] * m > .06)
            u = p[:, 0] * m
            # tungkai: di bawah selangkangan penuh; di atasnya memudar lewat rantai bobot sendiri
            T[:, k] = halus(-.03, .03, u) * halus(1.06, .98, p[:, 1])
        T *= (1 - L.sum(1, keepdims=True)); return L, T
    hasil = {}
    for nama, vv, ff in (('jaket', vj, fj), ('celana', vc, fc), ('tudung', vt, ft), ('tumbuk', vb, fb)):
        L, T = anggota(vv)
        if nama == 'celana': L[:] = 0; T = np.stack([halus(-.03, .03, vv[:, 0] * m) * halus(1.06, .98, vv[:, 1]) for m in (1, -1)], 1)
        W = bobot(vv, L, T, J)
        if nama == 'jaket':      # kerah berdiri ikut dada, hanya sedikit ikut leher
            h = W[:, IDX['leher']] + W[:, IDX['kepala']]; W[:, IDX['kepala']] = 0
            W[:, IDX['leher']] = .55 * h; W[:, IDX['dada']] += .45 * h
        if nama == 'tudung': W[:] = 0; W[:, IDX['dada']] = .7; W[:, IDX['leher']] = .3
        # haluskan bobot di atas mesh
        import scipy.sparse as sp
        e = np.concatenate([ff[:, [0, 1]], ff[:, [1, 2]], ff[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
        A = sp.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(vv),) * 2); A.data[:] = 1
        A = sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
        for _ in range(12 if nama != 'tumbuk' else 3): W = .5 * W + .5 * (A @ W)
        hasil[nama] = (vv, ff, W)
        print(nama, len(vv), len(ff), 'batas', len(vv) - len(ff) / 2)
    np.savez(f'{out}/pakaian.npz', J=J, M0=M0, **{f'{n}_{k}': a for n, t in hasil.items() for k, a in zip('vfW', t)})
    from lihat import gambar, UMUM
    w = {'jaket': (.7, .25, .12), 'celana': (.15, .17, .2), 'tudung': (.2, .35, .6), 'tumbuk': (.75, .6, .5)}
    gambar(f'{out}/pak0.png', [(hasil[n][0], hasil[n][1], w[n]) for n in hasil], UMUM)
