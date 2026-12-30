"""Susun aset: mesh rendah, UV, panggang normal (3 pose) + AO + topeng, LOD, GLB.
Pakai: python susun.py <dir kerja> <dir keluaran aset>"""
import sys, os, json, struct, io, pickle
import numpy as np, numba as nb, xatlas, meshoptimizer as mo
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
from inti import *
from lihat import normalTitik
from sdf import ekstrak, remesh, rot
import keras, motif
from keras import KOTAK, tongkat, taliKacamata, cangkangHelm, PLASTIK, PLASTIK2, KARET, LOGAM, TALI, KULIT, LENSA, BINGKAI, KAINR, KAINR2, BUSA
from kepala import Kepala, KOTAK_KEPALA
from kain import KUNCI, matriksKaki, poseDi

UKURAN = 2048
POSE = ['santai', 'sikap', 'dalam']; KUSUT = [.75, 1.0, 1.35]      # kusut halus menguat saat kain tertekuk
BENDA = ['ski_ka', 'ski_ki', 'tongkat_ka', 'tongkat_ki']      # "tulang" kaku tambahan
TULANG = NAMA + BENDA; TI = {n: i for i, n in enumerate(TULANG)}
# palet per bagian; indeks = atribut _bagian
BAGIAN = ['jaket', 'celana', 'tudung', 'sarung', 'sepatu', 'helm', 'kacamata', 'kepala', 'ransel', 'kupluk', 'ski', 'tongkat', 'pengikat', 'kuncir']
# id bahan SDF -> zona (0..3 warna, 4 gelap lunak, 5 logam/lensa, 6 karet/tali)
ZONA = {PLASTIK: 0, PLASTIK2: 1, KARET: 6, LOGAM: 5, TALI: 6, KULIT: 0, LENSA: 5, BINGKAI: 6, KAINR: 2, KAINR2: 3, BUSA: 4}
ZONA_BIBIR = 3      # pada bagian kepala
ZONA_K = {'sarung': {KAINR: 0, KAINR2: 1}, 'kepala': {KULIT: 0, KAINR: 1, KAINR2: 2}, 'ransel': {KAINR: 0, KAINR2: 1}, 'kupluk': {KAINR: 0, KAINR2: 1},
          'kacamata': {TALI: 0, BINGKAI: 1}, 'kuncir': {KAINR: 0}, 'tongkat': {PLASTIK: 0, TALI: 6}}

kerja, keluar = sys.argv[1], sys.argv[2]
CEPAT = '--cepat' in sys.argv


def cache(nama, fungsi):
    p = f'{kerja}/cache_{nama}.pkl'
    if os.path.exists(p) and '--ulang-' + nama not in sys.argv: return pickle.load(open(p, 'rb'))
    r = fungsi(); pickle.dump(r, open(p, 'wb')); return r


# ---------- mesh tinggi ----------
def skiMesh(tinggi=True):
    """Ski kanan: grid sepanjang z. Ujung -.93, ekor +.79; rocker, camber, sisi baja, alas."""
    nz = 220 if tinggi else 36; t = np.linspace(0, 1, nz); z = -.93 + 1.72 * t
    if not tinggi: z = -.93 + 1.72 * np.r_[0, .006, .018, np.linspace(.04, .96, nz - 6), .985, .996, 1]; t = (z + .93) / 1.72
    # lebar .125/.080/.110 + pembulatan ujung
    s = (z - .0) ; w = np.where(z < 0, .080 + .045 * np.clip(-z / .70, 0, 1) ** 1.9, .080 + .030 * np.clip(z / .66, 0, 1) ** 1.9) / 2
    uj = np.clip((z + .93) / .17, 0, 1); ek = np.clip((.79 - z) / .055, 0, 1)
    w = w * np.sqrt(np.clip(1 - (1 - uj) ** 2.3, 0, 1)) * (.55 + .45 * np.sqrt(np.clip(1 - (1 - ek) ** 2, 0, 1))); w = np.maximum(w, .0015)
    naik = .105 * np.clip((-.56 - z) / .37, 0, 1) ** 2.1 + .034 * np.clip((z - .56) / .23, 0, 1) ** 2 + .0035 * np.cos(np.clip(z / .5, -1, 1) * np.pi / 2) ** 2
    tb = .0065 + .0125 * np.cos(np.clip(z / .80, -1, 1) * np.pi / 2) ** 1.4; alas = -.020 + naik
    # penampang: (x relatif w, y relatif tebal, zona)
    prof = [(-1, .0), (-1, .10), (-.985, .13), (-.94, .80), (-.86, .99), (-.5, 1.0), (0, 1.0), (.5, 1.0), (.86, .99), (.94, .80), (.985, .13), (1, .10), (1, .0), (.965, -.004), (0, -.004), (-.965, -.004)]
    m = len(prof); v = np.array([[w[i] * a, alas[i] + tb[i] * b, z[i]] for i in range(nz) for a, b in prof])
    f = []
    for i in range(nz - 1):
        for k in range(m):
            a, b = i * m + k, i * m + (k + 1) % m; c, d = a + m, b + m; f += [[a, b, c], [b, d, c]]
    for i in (0, nz - 1):
        o = i * m
        for k in range(1, m - 1): f.append([o, o + k, o + k + 1] if i else [o, o + k + 1, o + k])
    f = np.array(f)[:, ::-1]
    return v, f


def skiZona(p):
    """Grafis lembar atas, dinding samping, tepi baja, alas."""
    x, y, z = p.T; n = len(p); Zz = np.zeros((n, 7)); Zz[:, 0] = 1; L = motif.lembut; T = motif.tempat
    w = np.where(z < 0, .080 + .045 * np.clip(-z / .70, 0, 1) ** 1.9, .080 + .030 * np.clip(z / .66, 0, 1) ** 1.9) / 2
    naik = .105 * np.clip((-.56 - z) / .37, 0, 1) ** 2.1 + .034 * np.clip((z - .56) / .23, 0, 1) ** 2 + .0035 * np.cos(np.clip(z / .5, -1, 1) * np.pi / 2) ** 2
    tb = .0065 + .0125 * np.cos(np.clip(z / .80, -1, 1) * np.pi / 2) ** 1.4; q = (y + .020 - naik) / tb
    atas = q > .86
    T(Zz, 1, L(np.where(atas, np.abs(x + .16 * (z + .50)) - .020, 1)))                    # sapuan miring depan
    T(Zz, 2, L(np.where(atas, np.abs(x + .16 * (z + .50) + .034) - .006, 1)))
    T(Zz, 1, L(np.where(atas, np.abs(x - .16 * (z - .52)) - .018, 1)))
    blok = np.where(atas, np.maximum(np.abs(z + .43) - .085, np.abs(x) - .017), 1); hrf = (np.sin((z + .43) * 200) > -.55) & (np.abs(np.sin((z + .43) * 62 + x * 70)) > .2)
    T(Zz, 3, L(blok) * hrf)
    T(Zz, 3, L(np.where(atas, np.maximum(np.abs(z - .40) - .05, np.abs(x) - .011), 1)) * (np.sin((z - .40) * 230) > -.4))
    T(Zz, 6, ((q < .84) & (q > .125)).astype(float)); T(Zz, 5, ((q <= .125) & (np.abs(x) > w * .955)).astype(float))
    T(Zz, 4, ((q <= .02) & (np.abs(x) <= w * .955)).astype(float))
    return Zz


def sembunyikan(K):
    """Buang bagian kaku yang selalu tertutup kain dan kecilkan pinggirnya, supaya tak menembus saat kain bergerak."""
    def potong(n, syarat, v=None):
        v0, f, i = K[n]; K[n] = (v0 if v is None else v, f[syarat(v0)[f].any(1)], i)
    v = K['sepatu'][0]; c = np.c_[np.full(len(v), UTAMA['kaki_ka'][1][0]), v[:, 1], np.full(len(v), .026)]; potong('sepatu', lambda v: v[:, 1] < .135, v - (v - c) * (.16 * halus(.085, .125, v[:, 1]))[:, None])
    w = np.array(UTAMA['tangan_ka'][1]); u = np.array([1, -1, 0]) / 2 ** .5; v = K['sarung'][0]; t = (v - w) @ u; r = v - w - np.outer(t, u)
    potong('sarung', lambda v: (v - w) @ u > -.045, v - r * (.30 * halus(.004, -.014, t))[:, None])
    for n in ('helm', 'kacamata', 'tali_helm'): v, f, i = K[n]; c = np.array([0, 1.70, .004]); K[n] = (c + (v - c) * .96, f, i)      # helm orang dewasa ukuran sedang: lebar luar 21 cm
    for n in ('kepala', 'muka'): v = K[n][0]; c = np.c_[np.zeros(len(v)), v[:, 1], np.full(len(v), .004)]; potong(n, lambda v: v[:, 1] > 1.535, v - (v - c) * (.17 * halus(1.625, 1.59, v[:, 1]))[:, None])
    return K


def kerasTinggi():
    r = {}
    for n, (fn, lo, hi, h) in KOTAK.items(): r[n] = ekstrak(fn, lo, hi, h * (1.0))
    r['tali_helm'] = ekstrak(lambda P: taliKacamata(P, cangkangHelm), [-.12, 1.68, -.07], [.12, 1.77, .15], .002)
    K = Kepala(f'{kerja}/badan.npz')
    for n, (m, lo, hi, h) in KOTAK_KEPALA.items(): r[n] = ekstrak(getattr(K, m), lo, hi, h)
    dk = lambda P: K(P) - .0185
    r['tali_kupluk'] = ekstrak(lambda P: taliKacamata(P, dk), [-.12, 1.68, -.07], [.12, 1.77, .15], .002)
    a = ekstrak(tongkat, [-.045, -.30, -.045], [.045, .08, .10], .0016); b = ekstrak(tongkat, [-.045, -1.205, -.045], [.045, -1.09, .045], .0016)
    r['tongkat_a'], r['tongkat_b'] = a, b
    return r


def bersih(v, f, nMin=200):
    """Buang serpih kecil hasil MC."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]]]); c = connected_components(coo_matrix((np.ones(len(e)), e.T), shape=(len(v),) * 2))[1]
    ok = np.bincount(c)[c] > nMin; g = f[ok[f[:, 0]]]; return g


def sederhana(v, f, n):
    # haluskan dulu: segitiga terbalik kecil dari proyeksi Newton membuat penyederhana buntu
    import pyvista as pv
    vs = np.array(pv.PolyData(v, np.c_[np.full(len(f), 3), f].ravel()).smooth_taubin(n_iter=6, pass_band=.2).points, np.float32); f = np.ascontiguousarray(f).astype(np.uint32).ravel()
    o = np.zeros(len(f), np.uint32); k = mo.simplify(o, f, vs, target_index_count=int(n * 3), target_error=.12, options=0)
    f = o[:k].reshape(-1, 3).astype(int); u, i = np.unique(f, return_inverse=True); return v[u].astype(float), i.reshape(-1, 3), u


def pipaTongkat():
    """Batang di antara genggaman dan keranjang sebagai silinder sederhana."""
    ys = np.array([-.085, -.40, -.75, -1.0, -1.112]); s = 9; a = np.arange(s) / s * 2 * np.pi
    r = np.interp(ys, [-1.2, -1.12, -.9, -.09], [.0052, .0058, .0072, .0088])
    v = np.array([[r[i] * np.cos(t), ys[i], r[i] * np.sin(t)] for i in range(len(ys)) for t in a])
    f = [[i * s + k, (i + 1) * s + k, i * s + (k + 1) % s] for i in range(len(ys) - 1) for k in range(s)] + [[i * s + (k + 1) % s, (i + 1) * s + k, (i + 1) * s + (k + 1) % s] for i in range(len(ys) - 1) for k in range(s)]
    f = np.array(f); n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); c = v[f].mean(1) * [1, 0, 1]
    return v, (f if (n * c).sum() > 0 else f[:, ::-1])


# ---------- sinar ----------
class Sinar:
    def __init__(self, v, f): self.s = rtcore_scene.EmbreeScene(); self.v, self.f = v, f; self.m = TriangleMesh(self.s, v[f].astype(np.float32))
    def ke(self, o, d): return self.s.run(o.astype(np.float32), d.astype(np.float32), output=1)
    def peta(self, p, n, j=.02):
        """Titik terdekat sepanjang +-normal: (indeks muka, bary, ada)."""
        a = self.ke(p + n * j, -n); fid = a['primID'].copy(); w = np.stack([1 - a['u'] - a['v'], a['u'], a['v']], 1); da = np.abs(a['tfar'] - j)
        b = self.ke(p - n * j, n); db = np.abs(b['tfar'] - j); g = (b['primID'] >= 0) & ((fid < 0) | (db < da))
        fid[g] = b['primID'][g]; w[g] = np.stack([1 - b['u'] - b['v'], b['u'], b['v']], 1)[g]
        ok = (fid >= 0) & (np.minimum(np.where(a['primID'] >= 0, da, 9), np.where(b['primID'] >= 0, db, 9)) < j * 1.5)
        return fid, w, ok


def petaDekat(S, p, n, j=.02):
    fid, w, ok = S.peta(p, n, j)
    if (~ok).any():
        t = cKDTree(S.v[S.f].mean(1)); i = t.query(p[~ok])[1]; fid[~ok] = i
        a, b, c = (S.v[S.f[i, k]] for k in range(3)); q = p[~ok]
        nn = np.cross(b - a, c - a); A = np.maximum((nn * nn).sum(1), 1e-18)
        w1 = np.einsum('ij,ij->i', np.cross(c - b, q - b), nn) / A; w2 = np.einsum('ij,ij->i', np.cross(a - c, q - c), nn) / A
        ww = np.clip(np.stack([w1, w2, 1 - w1 - w2], 1), 0, 1); w[~ok] = ww / ww.sum(1, keepdims=True)
    return fid, w


# ---------- kain rendah ----------
def kainRendah(d, nama, n, bingkai):
    """Titik rendah disampel dari mesh simulasi; posisi/normal ruang-bind untuk tiap pose."""
    v, f, W = d[f'{nama}_v'], d[f'{nama}_f'], d[f'{nama}_W']
    vl, fl = remesh(v, f, n); nl = normalTitik(vl, fl); N = normalTitik(v, f)
    if (np.cross(vl[fl[:, 1]] - vl[fl[:, 0]], vl[fl[:, 2]] - vl[fl[:, 0]]) * N[cKDTree(v).query(vl[fl].mean(1))[1]]).sum() < 0: fl = fl[:, ::-1].copy(); nl = -nl
    if nama == 'celana': fl = fl[vl[fl][:, :, 1].min(1) < 1.0]; u, i = np.unique(fl, return_inverse=True); vl, nl, fl = vl[u], nl[u], i.reshape(-1, 3)
    S = Sinar(v, f); fid, w = petaDekat(S, vl, nl); ambil = lambda a: (a[f[fid]] * w[..., None]).sum(1)
    Wl = ambil(W); u = np.argsort(-Wl, 1)[:, 4:]; np.put_along_axis(Wl, u, 0, 1); Wl /= Wl.sum(1, keepdims=True)
    r = dict(v=ambil(v), f=fl, W=Wl, P=[], hi=dict(v=v, f=f, N=[], S=S))
    for k, x in zip(POSE, bingkai):
        M = matriksKaki(poseDi(KUNCI[k])); q = ambil(x); r['P'].append((q, balikKulit(q, Wl, M))); r['hi']['N'].append(normalTitik(x, f)); r['hi'].setdefault('X', []).append(x)
    return r


def redamTelinga(d, bingkai):
    """Lipatan samping jaket yang menjulur jauh dari badan saat menekuk dalam ditekan supaya tak jadi sirip di siluet."""
    y = d['jaket_v'][:, 1]; g = np.flatnonzero((y < 1.16) & (np.abs(d['jaket_v'][:, 0]) < .30)); a = halus(1.16, 1.08, y[g])[:, None]; tv = balikKulit(d['tumbuk_v'], d['tumbuk_W'], d['M0'])
    for x, k in zip(bingkai, POSE):
        b = kulit(tv, d['tumbuk_W'], matriksKaki(poseDi(KUNCI[k]))); jr, i = cKDTree(b).query(x[g]); mau = np.where(jr < .045, jr, .045 + .035 * np.tanh((jr - .045) / .055))
        x[g] += a * (b[i] - x[g]) * (1 - mau / np.maximum(jr, 1e-6))[:, None]
    return bingkai


def rapikan(x, f, w, n, kembang):
    """Haluskan kerut simulasi berbobot w: Laplace n kali, volume dikembalikan lewat rata-rata geseran normal, lalu dikembangkan (m). Tepi hanya bertetangga tepi."""
    from scipy.sparse import coo_matrix, diags
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); u, c = np.unique(np.sort(e, 1), axis=0, return_counts=True); tepi = np.zeros(len(x), bool); tepi[u[c == 1]] = True
    i, j = np.concatenate([u, u[:, ::-1]]).T; sisi = np.concatenate([c, c]) == 1; ok = ~tepi[i] | sisi; A = coo_matrix((np.ones(ok.sum()), (i[ok], j[ok])), shape=(len(x),) * 2).tocsr(); A = diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
    ulang = lambda q: [q := (q + A @ q) / 2 for _ in range(n)][-1]
    s = ulang(x); N = normalTitik(s, f); s = s + N * ulang(((x - s) * N).sum(1))[:, None]
    return x + w[:, None] * (s - x) + N * kembang[:, None]


def ratakan(q, f, n):
    """Rata-rata tetangga di jala, n kali."""
    from scipy.sparse import coo_matrix, diags
    i, j = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]).T; A = coo_matrix((np.ones(2 * len(i)), (np.r_[i, j], np.r_[j, i])), shape=(len(q),) * 2).tocsr(); A = diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
    for _ in range(n): q = (q + A @ q) / 2
    return q


def lipatanBesar(x, f, h):
    """Lipatan setinggi h pada jala; rata-rata setempatnya dikurangkan supaya pakaian tak bertambah gemuk."""
    return x + normalTitik(x, f) * (h - .8 * ratakan(h, f, 120))[:, None]


def lembah(x, f, N):
    """0..1 di lekuk lipatan besar: jarak titik di bawah permukaan yang dihaluskan."""
    return np.clip(((ratakan(x, f, 60) - x) * N).sum(1) / .009, 0, 1)


def lurusHem(x, v, f, badan, tinggi=.16):
    """Keliman jaket jadi satu lengkung lurus: cincin tepi bawah dicocokkan ke dua harmonik, selisihnya memudar ke atas."""
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); u, c = np.unique(e, axis=0, return_counts=True); g = np.unique(u[c == 1]); g = g[badan[g] & (v[g, 1] < .95)]
    a = np.arctan2(v[:, 0], v[:, 2]); F = np.stack([np.ones(len(g)), np.cos(a[g]), np.sin(a[g]), np.cos(2 * a[g]), np.sin(2 * a[g])], 1); s = F @ np.linalg.lstsq(F, x[g], rcond=None)[0] - x[g]
    o = np.argsort(a[g]); k = a[g][o]; k = np.r_[k - 2 * np.pi, k, k + 2 * np.pi]; b = badan * halus(v[g, 1].mean() + tinggi, v[g, 1].mean() + .01, v[:, 1])
    return x + b[:, None] * np.stack([np.interp(a, k, np.tile(s[o, i], 3)) for i in range(3)], 1)


def jaketAkhir(d, bingkai):
    """Badan jaket hampir rata seperti di rekaman; kerut simulasi disisakan di siku, ketiak, dan kerah."""
    v, W, J = d['jaket_v'], d['jaket_W'], d['J']; lg = W[:, [IDX[f'{q}_{s}'] for q in ('ketiak', 'lengan', 'siku', 'hasta', 'gelang', 'tangan') for s in ('ka', 'ki')]].sum(1); w = np.full(len(v), .94); kembang = -.008 * halus(1.02, .86, v[:, 1]) * (lg < .5)
    for s, m in (('ka', 1), ('ki', -1)):
        t, L, _, _ = motif.lengkungAx(v, J, f'lengan_{s}', f'hasta_{s}'); g = (lg > .5) * (v[:, 0] * m > .1); w *= 1 - .65 * motif.garis(t - L, .08) * g; kembang = kembang + .003 * np.cos(6.283 * (t - L) / .048 + 6 * v[:, 2] / .06) * motif.garis(t - L, .075) * g      # tumpukan di siku
    w *= (1 - .4 * motif.garis(np.abs(lg - .5), .25) * (v[:, 1] < 1.42)) * halus(1.54, 1.46, v[:, 1] - 2 * (lg > .5))
    sempit = 1 - (.05 * halus(1.34, 1.14, v[:, 1]) + .01 * halus(1.12, .90, v[:, 1])) * halus(.65, .30, lg); ax = np.abs(v[:, 0]); bahu = halus(.04, .18, ax) * halus(1.25, 1.36, v[:, 1] + .7 * np.maximum(ax - .2, 0))
    for s, m in (('ka', 1), ('ki', -1)): t = motif.lengkungAx(v, J, f'lengan_{s}', f'hasta_{s}')[0]; bahu *= np.where(v[:, 0] * m > 0, halus(.22, .04, t), 1)
    def potongan(x): return np.stack([x[:, 0] * sempit + .018 * bahu * np.sign(v[:, 0]), x[:, 1] + .008 * bahu, x[:, 2]], 1)      # bahu berbantalan lebih lebar daripada hem
    turun = motif.ujungJaket(v, lg)[:, None] * Y
    return [lipatanBesar(lurusHem(potongan(rapikan(x, d['jaket_f'], w, 110, kembang)), v, d['jaket_f'], lg < .5), d['jaket_f'], motif.besarJaket(v, J, lg, k)) + turun for k, x in enumerate(redamTelinga(d, bingkai))]


def celanaAkhir(d, bingkai):
    """Tabung longgar lurus: kerut bertumpuk dihaluskan kecuali di belakang lutut dan atas sepatu, dan kakinya dilebarkan."""
    v, J = d['celana_v'], d['J']; w = np.full(len(v), .97); y = v[:, 1]; kembang = np.interp(y, [.05, .15, .30, .50, .66, .78], [-.004, .003, .012, .010, -.006, -.010])
    for s, m in (('ka', 1), ('ki', -1)):
        t, L, rad, dr = motif.lengkungAx(v, J, f'paha_{s}', f'betis_{s}'); t2, L2, _, _ = motif.lengkungAx(v, J, f'betis_{s}', f'kaki_{s}'); sisi = v[:, 0] * m > 0
        w[sisi] *= (1 - .5 * motif.garis(t - L, .07) * halus(-.01, .04, rad[:, 2]) - .4 * motif.garis(t2 - L2 + .04, .06))[sisi]
        an = np.arctan2(rad[:, 2], rad[:, 0] * m); lentur = .5 + .5 * np.sin(an)      # 1 di belakang
        kembang[sisi] += (.007 * np.cos(6.283 * (t2 - L2) / .050 + 1.2 * np.sin(an) + m) * motif.garis(t2 - L2 + .075, .055) + (.008 * motif.garis(t - L + .045, .030) - .010 * motif.garis(t - L, .022) + .006 * motif.garis(t - L - .045, .030)) * lentur + .006 * motif.garis(t - L, .06) * (1 - lentur))[sisi]      # tumpukan di atas sepatu, patah di lutut
        kembang[sisi] -= (np.maximum(kembang + .005, 0) * halus(.0, .05, -(v[:, 0] - (J[IDX[f'paha_{s}']][0] + J[IDX[f'kaki_{s}']][0]) / 2) * m) * halus(.80, .66, y))[sisi]      # sisi dalam justru dirapatkan: kaki tak saling tembus
        kembang[sisi] += (.014 * halus(.0, .05, -(v[:, 0] - J[IDX[f'paha_{s}']][0]) * m) * halus(.60, .68, y))[sisi]      # selangkangan tetap tertutup
    return masukJaket(d, [lipatanBesar(rapikan(x, d['celana_f'], w, 140, kembang), d['celana_f'], motif.besarCelana(v, J, k)) - .018 * halus(.26, .06, y)[:, None] * Y for k, x in enumerate(bingkai)])


def masukJaket(d, bingkai):
    """Pinggang celana selalu di bawah jaket: titik yang menyembul ditarik ke 10 mm di dalam jaket pada tiap pose."""
    p = f'{kerja}/jaket.npy'
    if not os.path.exists(p): return bingkai
    y = jaketAkhir(d, [np.load(p, mmap_mode='r')[KUNCI[k] - 1].astype(float) for k in POSE]); g = np.flatnonzero(d['celana_v'][:, 1] > .76); a = halus(.76, .82, d['celana_v'][g, 1])[:, None]  # hem jaket di .82
    for x, Y in zip(bingkai, y):
        N = normalTitik(Y, d['jaket_f']); T = cKDTree(Y)
        for _ in range(3):
            j, i = T.query(x[g], k=6); n = nrm(N[i].mean(1)); t = np.einsum('ij,ij->i', x[g] - Y[i].mean(1), n)
            x[g] -= a * n * (np.maximum(t + .010, 0) * halus(.10, .04, j[:, 0]))[:, None]
    return bingkai


def tudungAkhir(d, bingkai):
    """Kusut kecil hasil simulasi dihaluskan, diganti beberapa lipatan lebar."""
    v, f = d['tudung_v'], d['tudung_f']; n = len(v); return [lipatanBesar(rapikan(x, f, np.full(n, .7), 40, np.zeros(n)), f, motif.besarTudung(v, k)) for k, x in enumerate(bingkai)]


def bibir(r, dalam=.022, tebal=.006):
    """Lipatan hem ke dalam supaya tepi kain bertebal; mengembalikan titik & muka tambahan (indeks asal, faktor)."""
    f = r['f']; e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); k = e[:, 0] * 10 ** 6 + e[:, 1]; kb = e[:, 1] * 10 ** 6 + e[:, 0]
    b = e[~np.isin(k, kb)]; id_ = np.unique(b); n = len(r['v']); m = {a: i for i, a in enumerate(id_)}
    # arah masuk: rata-rata ke tetangga bukan-batas
    ms = np.zeros((n, 3)); c = np.zeros(n); ed = np.concatenate([e, e[:, ::-1]]); g = ~np.isin(ed[:, 1], id_)
    out = []
    for q, _ in r['P']:
        N = normalTitik(q, f); ms[:] = 0; np.add.at(ms, ed[g][:, 0], (q[ed[g][:, 1]] - q[ed[g][:, 0]])); D_ = ms[id_]; 
        kosong = np.linalg.norm(D_, axis=1) < 1e-9
        if kosong.any(): D_[kosong] = np.array([0, 1.0, 0])
        D_ /= np.linalg.norm(D_, axis=1, keepdims=True); Nb = N[id_]
        out.append(np.concatenate([q[id_] - Nb * tebal, q[id_] - Nb * tebal * 1.6 + D_ * dalam]))
    L = len(id_); fb = []
    for a, c_ in b:
        i, j = m[a], m[c_]; fb += [[c_, a, n + i], [c_, n + i, n + j], [n + j, n + i, n + L + i], [n + j, n + L + i, n + L + j]]
    return id_, out, np.array(fb)


def pelabel(nama, v, W, J):
    """Pulau UV: daerah x (depan/belakang)."""
    s = np.zeros(len(v), int)
    if nama == 'jaket':
        for k, (q, m) in enumerate((('ka', 1), ('ki', -1))):
            lg = W[:, [IDX[f'{a}_{q}'] for a in ('ketiak', 'lengan', 'siku', 'hasta', 'gelang', 'tangan')]].sum(1); s[lg > .5] = k + 1
        s[(s == 0) & (v[:, 1] > 1.535) & (np.abs(v[:, 0]) < .12)] = 3
        return s * 2 + (v[:, 2] > .010)
    if nama == 'celana': return (v[:, 0] > 0) * 2 + (v[:, 2] > .004)
    return (v[:, 0] > 0).astype(int)


def raster(uv, f, U):
    """Texel -> (muka, bary)."""
    return _raster(uv.astype(np.float64) * U, f.astype(np.int64), U)


@nb.njit
def _raster(p, f, U):
    I = np.full((U, U), -1, np.int64); B = np.zeros((U, U, 3), np.float32)
    for t in range(len(f)):
        ax, ay = p[f[t, 0]]; bx, by = p[f[t, 1]]; cx, cy = p[f[t, 2]]; det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(det) < 1e-12: continue
        for y in range(max(int(min(ay, by, cy) - .5), 0), min(int(max(ay, by, cy) + 1.5), U)):
            for x in range(max(int(min(ax, bx, cx) - .5), 0), min(int(max(ax, bx, cx) + 1.5), U)):
                qx, qy = x + .5, y + .5; w1 = ((qx - ax) * (cy - ay) - (cx - ax) * (qy - ay)) / det; w2 = ((bx - ax) * (qy - ay) - (qx - ax) * (by - ay)) / det; w0 = 1 - w1 - w2
                if w0 >= -1e-6 and w1 >= -1e-6 and w2 >= -1e-6: I[y, x] = t; B[y, x, 0] = w0; B[y, x, 1] = w1; B[y, x, 2] = w2
    return I, B


def kerangkaTangen(P, N, uv, f, tid):
    """T,B persis getTangentFrame three (turunan layar -> tepi segitiga); hasil tak ternormalkan bersama, N per texel."""
    e1 = P[f[:, 1]] - P[f[:, 0]]; e2 = P[f[:, 2]] - P[f[:, 0]]; d1 = uv[f[:, 1]] - uv[f[:, 0]]; d2 = uv[f[:, 2]] - uv[f[:, 0]]
    e1, e2, d1, d2 = e1[tid], e2[tid], d1[tid], d2[tid]
    # orientasi (e1,e2) searah layar bila muka menghadap kamera: q0=e1, q1=e2
    q1p = np.cross(e2, N); q0p = np.cross(N, e1)
    T = q1p * d1[:, :1] + q0p * d2[:, :1]; B = q1p * d1[:, 1:] + q0p * d2[:, 1:]
    det = np.maximum((T * T).sum(1), (B * B).sum(1)); s = np.where(det == 0, 0, 1 / np.sqrt(np.maximum(det, 1e-30)))[:, None]
    return T * s, B * s


def nrm(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def aoTitik(S, P, N, n=48, R=.22, benih=0):
    """AO kosinus-berbobot per titik; penghalang memudar menurut jarak."""
    r = np.random.default_rng(benih); a = np.zeros(len(P)); T = nrm(np.cross(N, np.where(np.abs(N[:, :1]) > .8, [[0, 1.0, 0]], [[1.0, 0, 0]]))); B = np.cross(N, T)
    for k in range(n):
        u = (k + r.random(len(P))) / n; ph = 2 * np.pi * r.random(len(P)); rr = np.sqrt(u)
        d = T * (rr * np.cos(ph))[:, None] + B * (rr * np.sin(ph))[:, None] + N * np.sqrt(1 - u)[:, None]
        t = S.ke(P + N * .0025, d); h = t['primID'] >= 0; a += np.where(h, np.clip(1 - t['tfar'] / R, 0, 1) ** 1.0, 0)
    return 1 - a / n


# ================= rakit =================
def utama():
    d = np.load(f'{kerja}/pakaian.npz'); J = d['J']; keras_ = sembunyikan(cache('keras', kerasTinggi))
    Mk = [matriksKaki(poseDi(KUNCI[k])) for k in POSE]
    bagian = []     # tiap: nama, grup(varian), bagianPalet, v (istirahat), f, W(TULANG), Pbind[3], Pworld?, hi...
    for nama, n in (('jaket', 5200), ('celana', 4500), ('tudung', 800)):
        p = f'{kerja}/{nama}.npy'
        if not os.path.exists(p): continue
        x = np.load(p, mmap_mode='r'); bk = lambda: [x[KUNCI[k] - 1].astype(float) for k in POSE]
        r = cache('low_' + nama, lambda: _buangS(kainRendah(d, nama, n, dict(celana=celanaAkhir, jaket=jaketAkhir, tudung=tudungAkhir)[nama](d, bk()))))
        r['hi']['S'] = Sinar(r['hi']['v'], r['hi']['f'])
        bagian.append(dict(nama=nama, grup=nama if nama == 'tudung' else 'dasar', palet=nama, kain=True, r=r, skala=1.0))
    def kaku(nama, grup, palet, hi, n, bobotFn, skala, cermin=False):
        v, f, i = hi; f = bersih(v, f); vl, fl, _ = sederhana(v, f, n); zona = np.array([ZONA_K.get(palet, {}).get(k, ZONA[k]) for k in range(11)])
        if palet == 'kacamata': zona = np.array([ZONA_K['kacamata'].get(k, ZONA[k]) for k in range(11)])
        bagian.append(dict(nama=nama, grup=grup, palet=palet, kain=False, v=vl, f=fl, W=bobotFn(vl), hv=v, hf=f, hz=np.eye(7)[zona[i]], skala=skala, cermin=cermin))
    satu = lambda t: (lambda v: np.eye(len(TULANG))[np.full(len(v), TI[t])])
    def isi(v, **k):
        W = np.zeros((len(v), len(TULANG)))
        for t, w in k.items(): W[:, TI[t]] = w
        return W
    sis = lambda v: np.concatenate([bobot(v, np.stack([np.ones(len(v)), np.zeros(len(v))], 1), np.zeros((len(v), 2))), np.zeros((len(v), 4))], 1)
    b_sepatu = lambda v: (lambda t: isi(v, kaki_ka=1 - t, betis_ka=t))(halus(.125, .165, v[:, 1]))
    b_kepala = lambda v: (lambda a, b: isi(v, dada=1 - a, leher=a * (1 - b), kepala=a * b))(halus(1.48, 1.55, v[:, 1]), halus(1.58, 1.655, v[:, 1]))
    b_ransel = lambda v: (lambda t: isi(v, perut=1 - t, dada=t))(halus(1.0, 1.32, v[:, 1]))
    b_kuncir = lambda v: (lambda t: isi(v, kepala=t, dada=1 - t))(halus(1.46, 1.66, v[:, 1]))
    kaku('sepatu', 'dasar', 'sepatu', keras_['sepatu'], 2000, b_sepatu, .8, True)
    kaku('sarung', 'dasar', 'sarung', keras_['sarung'], 2600, sis, .9, True)
    kaku('kepala', 'buff', 'kepala', keras_['kepala'], 1200, b_kepala, .6)
    kaku('muka', 'muka', 'kepala', keras_['muka'], 1500, b_kepala, .75)
    v = bagian[-1]['hv']; b = np.hypot(v[:, 0] / .023, (v[:, 1] - 1.651) / .0065) < 1; bagian[-1]['hz'][b & (v[:, 2] < -.06)] = np.eye(7)[ZONA_BIBIR]
    kaku('helm', 'helm', 'helm', keras_['helm'], 2700, satu('kepala'), 1.15)
    kaku('kacamata', 'dasar', 'kacamata', keras_['kacamata'], 900, satu('kepala'), 1.0)
    kaku('tali_helm', 'helm', 'kacamata', keras_['tali_helm'], 420, satu('kepala'), .9)
    kaku('tali_kupluk', 'kupluk', 'kacamata', keras_['tali_kupluk'], 420, satu('kepala'), .6)
    kaku('kupluk', 'kupluk', 'kupluk', keras_['kupluk'], 1300, satu('kepala'), .8)
    kaku('kuncir', 'kuncir', 'kuncir', keras_['kuncir'], 500, b_kuncir, .6)
    kaku('ransel', 'ransel', 'ransel', keras_['ransel'], 2000, b_ransel, .9)
    kaku('pengikat', 'alat', 'pengikat', keras_['pengikat'], 1000, satu('ski_ka'), .7, True)
    kaku('tongkat_a', 'alat', 'tongkat', keras_['tongkat_a'], 460, satu('tongkat_ka'), .6, True)
    kaku('tongkat_b', 'alat', 'tongkat', keras_['tongkat_b'], 300, satu('tongkat_ka'), .6, True)
    v, f = pipaTongkat(); bagian.append(dict(nama='batang', grup='alat', palet='tongkat', kain=False, v=v, f=f, W=satu('tongkat_ka')(v), hv=v, hf=f, hz=np.eye(7)[np.zeros(len(v), int)], skala=.35, cermin=True))
    v, f = skiMesh(False); bagian.append(dict(nama='ski', grup='alat', palet='ski', kain=False, v=v, f=f, W=satu('ski_ka')(v), hv=v, hf=f, hz=None, skala=.95, cermin=True))
    bagian.append(tiketLift(bagian[0]['r']))
    rb = taliRansel(d, J)
    if rb: bagian.append(rb)

    # ---- bibir kain, lalu UV ----
    for b in bagian:
        if b['kain']:
            r = b['r']; b['f0'] = r['f']; b['v'], b['W'] = r['v'], np.c_[r['W'], np.zeros((len(r['v']), 4))]
            b['Pb'] = [q[1] for q in r['P']]; b['Pd'] = [q[0] for q in r['P']]; b['f'] = r['f']; b['lab'] = pelabel(b['nama'], r['v'], r['W'], J)
        else: b['Pb'] = b.get('Pb') or [b['v']] * 3; b['lab'] = np.zeros(len(b['v']), int)
    atl = xatlas.Atlas(); peta = []
    for b in bagian:
        lf = np.median(b['lab'][b['f']], axis=1).astype(int)
        for l in np.unique(lf):
            ff = b['f'][lf == l]; u, i = np.unique(ff, return_inverse=True); atl.add_mesh((b['v'][u] * b['skala']).astype(np.float32), i.reshape(-1, 3).astype(np.uint32)); peta.append((b, u))
    co = xatlas.ChartOptions(); co.max_cost = 16.0; co.normal_deviation_weight = .35; co.roundness_weight = .01; co.straightness_weight = 2.0; co.normal_seam_weight = 1.0; co.max_iterations = 4
    po = xatlas.PackOptions(); po.resolution = UKURAN; po.padding = 5; po.bilinear = True; po.create_image = False; po.bruteForce = False
    dens = 760.
    while True:
        po.texels_per_unit = dens; atl.generate(co, po); print('atlas', atl.width, atl.height, 'lembar', atl.atlas_count, 'pulau', atl.chart_count, 'isi', atl.utilization, 'texel/m', dens, flush=True)
        if atl.atlas_count == 1 and max(atl.width, atl.height) <= UKURAN: break
        dens *= .97
    for b in bagian: b['p'] = dict(asal=[], uv=[], f=[]); b['n0'] = 0
    for k, (b, u) in enumerate(peta):
        vm, idx, uv = atl[k]; uv = uv * [atl.width / UKURAN, atl.height / UKURAN]
        b['p']['asal'].append(u[vm]); b['p']['uv'].append(uv); b['p']['f'].append(idx.astype(int) + b['n0']); b['n0'] += len(vm)
    for b in bagian:
        p = b['p']; a = np.concatenate(p['asal']); b['asal'] = a; b['uv'] = np.concatenate(p['uv']); b['fu'] = np.concatenate(p['f'])
        b['Nb'] = []
        for k in range(3):
            if b['kain']: nd = normalTitik(b['Pd'][k], b['f']); B = campur(Mk[k], b['r']['W'])[:, :, :3]; b['Nb'].append(nrm(np.linalg.solve(B, nd[..., None])[..., 0]))
            else: b['Nb'].append(normalTitik(b['Pb'][k], b['f']) if b['nama'] != 'ski' else normalSki(b['v'], b['f']))
    print({b['nama']: (len(b['f']), len(b['asal'])) for b in bagian}, flush=True)
    if '--tanpa-panggang' not in sys.argv: panggang(bagian, Mk, J, d)
    ekspor(bagian, Mk, J, dens)


def _buangS(r): r['hi'].pop('S', None); return r


def normalSki(v, f):
    return normalTitik(v, f)


def tiketLift(r):
    """Tiket lift: kartu 5 x 8 cm menggantung di sisi kanan belakang ujung jaket, ikut titik jaket terdekatnya di tiap pose."""
    q = r['P'][1][1]; i = np.argmin(np.abs(q[:, 1] - .895) + np.abs(np.arctan2(q[:, 0], q[:, 2]) - 1.15) * .2 + (q[:, 0] < .08)); n = normalTitik(q, r['f'])[i] * [1, 0, 1]; n /= np.linalg.norm(n); t = np.cross(Y, n)
    v = np.array([[a, b, c] for c in (-1, 1) for b in (-1, 1) for a in (-1, 1)], float); f = np.array([[0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 1, 4], [1, 5, 4], [2, 6, 3], [3, 6, 7], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]])
    v = v @ np.array([t * .026, Y * .042, n * .0012]) + n * .016 - Y * .040; W = np.r_[r['W'][i], np.zeros(4)]
    return dict(nama='tiket', grup='tiket', palet='helm', kain=False, v=q[i] + v, Pb=[p[1][i] + v for p in r['P']], f=f, W=np.tile(W, (8, 1)), hv=q[i] + v, hf=f, hz=np.eye(7)[np.full(8, 3)], skala=.6)


def taliRansel(d, J):
    """Tali bahu ransel: pita di atas permukaan jaket pada tiap pose."""
    if not os.path.exists(f'{kerja}/jaket.npy'): return None
    from scipy.interpolate import splprep, splev
    v, f, W = d['jaket_v'], d['jaket_f'], d['jaket_W']; x = np.load(f'{kerja}/jaket.npy', mmap_mode='r'); S = Sinar(v, f); N = normalTitik(v, f)
    jalur = np.array([[.060, 1.485, .16], [.078, 1.525, .09], [.092, 1.530, .02], [.100, 1.485, -.07], [.105, 1.40, -.12], [.118, 1.29, -.15], [.150, 1.19, -.13], [.185, 1.13, -.03], [.165, 1.10, .09], [.125, 1.09, .16]])
    tck, _ = splprep(jalur.T, s=0); q = np.array(splev(np.linspace(0, 1, 46), tck)).T; tg = nrm(np.gradient(q, axis=0))
    pohon = cKDTree(v); c = v[pohon.query(q)[1]]; c = np.array([ndi.gaussian_filter1d(c[:, k], 1.2, mode='nearest') for k in range(3)]).T
    nn = nrm(np.array([ndi.gaussian_filter1d(N[pohon.query(c)[1]][:, k], 1.5, mode='nearest') for k in range(3)]).T); sm = nrm(np.cross(nrm(np.gradient(c, axis=0)), nn))
    lb = np.interp(np.linspace(0, 1, 46), [0, .08, .55, .66, 1], [.026, .030, .028, .012, .012]); prof = [(-1, .0), (-.96, .009), (-.5, .0125), (0, .013), (.5, .0125), (.96, .009), (1, .0)]
    vv, ff = [], []
    for i in range(46): vv += [c[i] + sm[i] * a * lb[i] + nn[i] * (h_ * (1 if lb[i] > .02 else .5) - .004) for a, h_ in prof]
    m = len(prof); ff = [[i * m + k, i * m + k + 1, (i + 1) * m + k] for i in range(45) for k in range(m - 1)] + [[i * m + k + 1, (i + 1) * m + k + 1, (i + 1) * m + k] for i in range(45) for k in range(m - 1)]
    vv, ff = np.array(vv), np.array(ff)
    n_ = np.cross(vv[ff[:, 1]] - vv[ff[:, 0]], vv[ff[:, 2]] - vv[ff[:, 0]]); 
    if (n_ * np.repeat(nn[:, None], m, 1).reshape(-1, 3)[ff[:, 0]]).sum() < 0: ff = ff[:, ::-1]
    P = []; Wl = None
    for sisi in (0,):
        dd, idx = pohon.query(vv, k=6); w = 1 / (dd + .004); w /= w.sum(1, keepdims=True); Wl = (W[idx] * w[..., None]).sum(1)
        u = np.argsort(-Wl, 1)[:, 4:]; np.put_along_axis(Wl, u, 0, 1); Wl /= Wl.sum(1, keepdims=True)
    P, Pd = [], []
    vm = vv * [-1, 1, 1]; cer = cKDTree(v)
    for k in POSE:
        M = matriksKaki(poseDi(KUNCI[k])); X = x[KUNCI[k] - 1].astype(float); xb = balikKulit(X, W, M)
        geser = ((xb - v)[idx] * w[..., None]).sum(1); 
        geser = np.array([ndi.gaussian_filter(geser[:, j].reshape(46, m), (1.5, 2), mode='nearest').ravel() for j in range(3)]).T
        nb_ = vv + geser + np.repeat(nn, m, 0) * np.interp(np.arange(46), [0, 24, 30, 45], [.004, .004, .012, .012])[:, None].repeat(m, 1).reshape(-1, 1); P.append(nb_); Pd.append(kulit(nb_, Wl, M))
    r = dict(v=vv, f=ff, W=Wl, P=list(zip(Pd, P)))
    return dict(nama='tali_ransel', grup='ransel', palet='ransel', kain=True, r=r, skala=.7, tanpaHi=True, cermin=True)


def panggang(bagian, Mk, J, d):
    U = UKURAN; G = [np.full((U, U, 3), (128, 128, 255), np.uint8) for _ in range(3)]
    bulat = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); Zt = np.zeros((U, U, 7), np.uint8); Zt[..., 0] = 255; terisi = np.zeros((U, U), bool)
    # penghalang AO per pose: semua bagian dasar, helm, ski tidak ikut
    def penghalang(k, pilih):
        V, F, o = [], [], 0
        for b in bagian:
            if not pilih(b): continue
            for c in ((1, -1) if b.get('cermin') else (1,)):
                if b['kain'] and not b.get('tanpaHi'): v, f = b['r']['hi']['X'][k], b['r']['hi']['f']
                else: v = b['Pb'][k]; f = b['f']; v = kulit(v, b['W'][:, :len(NAMA)], Mk[k]) if c == 1 else kulit(v * [-1, 1, 1], cerminBobot(b['W'])[:, :len(NAMA)], Mk[k])
                V.append(v); F.append(f + o); o += len(v)
        return Sinar(np.concatenate(V), np.concatenate(F))
    halang = [penghalang(k, lambda b: b['grup'] in ('dasar', 'helm', 'tudung', 'buff')) for k in range(3)]
    # varian: wajah terbuka tanpa penutup leher, kupluk tanpa helm
    ganti = dict(muka=[penghalang(k, lambda b: b['nama'] in ('muka', 'helm', 'kacamata')) for k in range(3)])
    ganti['kupluk'] = ganti['tali_kupluk'] = [penghalang(k, lambda b: b['nama'] in ('kepala', 'kupluk', 'kacamata', 'tali_kupluk')) for k in range(3)]
    for b in bagian:
        f = b['fu']; uv = b['uv']; I, Bc = raster(uv, f, U); Y_, X_ = np.nonzero(I >= 0); terisi[Y_, X_] = True; nm = b['nama']; kn = b['kain'] and not b.get('tanpaHi')
        potong = np.array_split(np.arange(len(Y_)), max(1, len(Y_) // 70000)); Hh = np.zeros((U, U), np.float32); Hk = np.zeros((U, U), np.float32); asal = b['asal']; Hb = np.zeros((4, U, U), np.float16) if kn else None
        lr = lambda q, t, w: (q[asal][f[t]] * w[..., None]).sum(1)
        if kn: hi = b['r']['hi']; N0 = normalTitik(b['v'], b['f']); av = [aoTitik(halang[k], hi['X'][k], hi['N'][k], 24 if CEPAT else 64) * (1 - .7 * lembah(hi['X'][k], hi['f'], hi['N'][k])) for k in range(3)]
        elif nm != 'ski' and not b.get('tanpaHi'):
            T = cKDTree(b['hv']); hn = normalTitik(b['hv'], b['hf'])
            if b['grup'] != 'alat': Wh = b['W'][cKDTree(b['v']).query(b['hv'])[1]][:, :len(NAMA)]; av = [aoTitik(ganti.get(nm, halang)[k], (q := kulit(b['hv'], Wh, Mk[k])), normalTitik(q, b['hf']), 24 if CEPAT else 48) for k in range(3)]
        Nd = [normalTitik(b['Pd'][k], b['f']) if b['kain'] else b['Nb'][k] for k in range(3)]; Pd = b['Pd'] if b['kain'] else b['Pb']
        if b.get('tanpaHi'): av = [aoTitik(halang[k], Pd[k], Nd[k], 32) for k in range(3)]
        simpan = []
        for c in potong:      # tahap 1: tinggi dan zona
            ys, xs = Y_[c], X_[c]; t = I[ys, xs]; w = Bc[ys, xs]; p0 = lr(b['v'], t, w)
            if kn:
                fid, wh = petaDekat(hi['S'], p0, nrm(lr(N0, t, w))); p0 = (hi['v'][hi['f'][fid]] * wh[..., None]).sum(1); Wt = lr(b['W'], t, w)[:, :len(NAMA)]
                h, z, Hk[ys, xs], hb = motif.tudung(p0) if nm == 'tudung' else getattr(motif, nm)(p0, Wt, J); Hb[:3, ys, xs] = hb.T; Hb[3, ys, xs] = motif.derau(p0, 9, 81) + .6 * motif.derau(p0, 30, 82); simpan.append((fid.astype(np.int32), wh.astype(np.float32)))
            else:
                h = .00015 * motif.derau(p0, 500, 9) if b['palet'] in ('ransel', 'sarung') else 0
                if nm == 'ski': z = skiZona(p0); simpan.append(None)
                elif b.get('tanpaHi'): z = np.eye(7)[np.full(len(p0), 6)]; simpan.append(None)
                else:
                    dd, ii = T.query(p0, k=6, workers=4); wt = np.exp(-(dd / .0022) ** 2) * (np.einsum('nkj,nj->nk', hn[ii], nrm(lr(b['Nb'][0], t, w))) > -.1) + 1e-9; wt /= wt.sum(1, keepdims=True)
                    z = (b['hz'][ii] * wt[..., None]).sum(1); simpan.append((ii.astype(np.int32), wt.astype(np.float32)))
            Hh[ys, xs] = h; Zt[ys, xs] = bulat(z)
        if kn or b['palet'] in ('ransel', 'sarung'): idx = ndi.distance_transform_edt(I < 0, return_distances=False, return_indices=True); Hh = Hh[idx[0], idx[1]]; Hk = Hk[idx[0], idx[1]]; Hb = Hb[:, idx[0], idx[1]] if kn else None; del idx
        lereng = lambda q, a: (np.roll(q, -1, a) - np.roll(q, 1, a)) / 2; dU = uv[f[:, 1]] - uv[f[:, 0]]; dV = uv[f[:, 2]] - uv[f[:, 0]]; luasUV = np.maximum(np.abs(dU[:, 0] * dV[:, 1] - dU[:, 1] * dV[:, 0]), 1e-12)
        for k in range(3):    # tahap 2: normal dan AO
            Pu = Pd[k][asal]; skT = np.sqrt(np.linalg.norm(np.cross(Pu[f[:, 1]] - Pu[f[:, 0]], Pu[f[:, 2]] - Pu[f[:, 0]]), axis=1) / luasUV) / U      # meter per texel
            H = Hk * KUSUT[k]
            if kn: H += Hb[k]; celah = np.tanh((ndi.gaussian_filter(H, 32) - H) / .005)      # lembah lipatan gelap, punggungnya terang
            H += Hh; gX, gY = lereng(H, 1), lereng(H, 0); del H
            for c, sm in zip(potong, simpan):
                ys, xs = Y_[c], X_[c]; t = I[ys, xs]; w = Bc[ys, xs]; N = nrm(lr(Nd[k], t, w)); a = np.ones(len(c))
                if kn: amb = lambda q: (q[hi['f'][sm[0]]] * sm[1][..., None]).sum(1); nh = nrm(amb(hi['N'][k])); a = amb(av[k][:, None])[:, 0]; q = celah[ys, xs]; a *= np.where(q > 0, 1 - .16 * q, 1) * np.clip(.97 + .02 * Hb[3, ys, xs], .85, 1.0)
                elif sm is None or nm == 'batang': nh = N; a = lr(av[k][:, None], t, w)[:, 0] if b.get('tanpaHi') else a
                else:
                    nh = nrm((hn[sm[0]] * sm[1][..., None]).sum(1)); a = (av[k][sm[0]] * sm[1]).sum(1) if b['grup'] != 'alat' else a
                Tt, Bt = kerangkaTangen(Pu, N, uv, f, t); m = np.linalg.solve(np.stack([Tt, Bt, N], 2) + 1e-9 * np.eye(3), nh[..., None])[..., 0]; m /= np.maximum(m[:, 2:], .15)
                m[:, 0] -= gX[ys, xs] / skT[t]; m[:, 1] -= gY[ys, xs] / skT[t]; m[:, 2] = 1; m = nrm(m)
                G[k][ys, xs, :2] = bulat(m[:, :2] * .5 + .5); G[k][ys, xs, 2] = bulat(a)
        print('panggang', nm, len(Y_), flush=True)
    jauh, idx = ndi.distance_transform_edt(~terisi, return_indices=True); jauh = jauh > 12; idx = idx.astype(np.int16)      # di luar tepian pulau dibuat rata supaya berkas kecil
    os.makedirs(keluar, exist_ok=True)
    for k, g in enumerate(G):
        g = g[idx[0], idx[1]]; g[jauh] = (128, 128, 255); Image.fromarray(g).save(f'{keluar}/pakaian-{POSE[k]}.png')
    Zt = Zt[idx[0], idx[1]]
    for q, a in (('a', slice(1, 4)), ('b', slice(4, 7))):
        Image.fromarray(np.ascontiguousarray(Zt[..., a])).save(f'{keluar}/topeng-{q}.png')


def cerminBobot(W):
    R = W.copy()
    for n, i in TI.items():
        if n.endswith('_ka'): j = TI[n[:-3] + '_ki']; R[:, [i, j]] = W[:, [j, i]]
    return R


def ekspor(bagian, Mk, J, dens):
    A = {k: [] for k in ('position', 'normal', 'uv', '_ds', '_dd', '_ns', '_nd', 'joints', 'weights', '_info')}; idx = {}; o = 0
    def tambah(b, cer):
        nonlocal o
        a = b['asal']; s = np.array([-1, 1, 1.0]) if cer else np.ones(3); P = [q[a] * s for q in b['Pb']]; N = [q[a] * s for q in b['Nb']]; W = b['W'][a]; W = cerminBobot(W) if cer else W
        f = b['fu'][:, ::-1] if cer else b['fu']; ao = np.ones(len(a)); uv = b['uv']
        if b['kain'] and not b.get('tanpaHi'):
            # bibir hem
            id_, q3, fb = bibir(b['r'], .010 if b['nama'] == 'tudung' else .022); n = len(b['r']['v']); L = len(id_); ke = {}
            for i, x in enumerate(a): ke.setdefault(x, i)
            dt = cKDTree(b['v'][a])
            Wl = np.concatenate([b['W'][id_], b['W'][id_]]); PB = [np.concatenate([p, balikKulit(q, Wl[:, :len(NAMA)], M)]) for p, q, M in zip(P, q3, Mk)]
            fa = np.array([[ke[x] if x < n else len(a) + x - n for x in t] for t in fb])
            u1 = uv[[ke[x] for x in id_]]; NB = []
            for k in range(3): e = np.array([N[k][ke[x]] for x in id_]); NB.append(np.concatenate([N[k], e, -e]))
            P, N = PB, NB; W = np.concatenate([W, Wl]); uv = np.concatenate([uv, u1, u1]); ao = np.concatenate([ao, np.full(L, .75), np.full(L, .30)]); f = np.concatenate([f, fa])
        t4 = np.argsort(-W, 1)[:, :4]; w4 = np.take_along_axis(W, t4, 1); w4 /= w4.sum(1, keepdims=True); m = len(P[0])
        w8 = np.round(w4 * 255); w8[:, 0] += 255 - w8.sum(1)
        A['position'].append(P[1]); A['_ds'].append(P[0] - P[1]); A['_dd'].append(P[2] - P[1]); A['normal'].append(N[1]); A['_ns'].append(N[0]); A['_nd'].append(N[2])
        A['uv'].append(uv); A['joints'].append(t4); A['weights'].append(w8)
        kain = {'jaket': 1.0, 'celana': 1.0, 'tudung': .8, 'kuncir': 1.0, 'tiket': 1.0}.get(b['nama'], 0)
        A['_info'].append(np.c_[np.full(m, BAGIAN.index(b['palet'])), np.round(ao * 255), np.full(m, round(kain * 255)), tepiBebas(b, P[1], W) * 255])
        idx.setdefault(b['grup'], []).append((b, f + o, cer)); o += m
    for b in bagian:
        tambah(b, False)
        if b.get('cermin'): tambah(b, True)
    A = {k: np.concatenate(v) for k, v in A.items()}
    pos = A['position'].astype(np.float32)
    grup = {g: np.concatenate([f for _, f, _ in daftar]) for g, daftar in idx.items()}
    lod1, lod2, tengah = lodJauh(idx, pos, SEDANG), lodJauh(idx, pos, JAUH), lodTengah(A, idx)
    grup['perekam'] = perekam(A, idx, J)
    for l in (lod1, lod2): l['perekam'] = np.concatenate([l[g] for g in ('dasar', 'helm', 'buff')])      # bayangannya tetap badan utuh
    tengah['perekam'] = grup['perekam'][:0]
    zona, ao = perTitik(A)
    tulisGLB(A, grup, lod1, lod2, tengah, zona, ao)


def lodTengah(A, idx, bagi=.36):
    """Jala untuk pemain setinggi 100-250 piksel: UV dan tekstur tetap, segitiganya sepertiga."""
    hasil = {}; pos = np.ascontiguousarray(A['position'].astype(np.float32))
    for g, daftar in idx.items():
        F = []
        for b, f, c in daftar:
            u, i = np.unique(f, return_inverse=True); ix = np.ascontiguousarray(i).astype(np.uint32).ravel(); o = np.zeros(ix.size, np.uint32)
            k = mo.simplify(o, ix, pos[u], target_index_count=int(len(f) * bagi) * 3, target_error=.05); F.append(u[o[:k].astype(int)].reshape(-1, 3))
        hasil[g] = np.concatenate(F)
    return hasil


def perekam(A, idx, J):
    """Badan perekam dari kameranya sendiri: lengan dari tengah lengan atas dan sarung tangan berjala 4x lebih rapat, tungkai, sepatu."""
    rapat, biasa = [], []; R = A['position']; tl = [TI[f'{q}_{s}'] for q in ('ketiak', 'lengan', 'siku', 'hasta', 'gelang', 'tangan') for s in ('ka', 'ki')]; lg = (np.isin(A['joints'], tl) * A['weights']).sum(1) / 255
    for b, f, c in idx['dasar']:
        if b['nama'] == 'sarung': rapat.append(f)
        if b['nama'] == 'sepatu': biasa.append(f)
        if b['nama'] == 'celana': biasa.append(f[R[f][:, :, 1].max(1) < .80])
        if b['nama'] == 'jaket':
            for q, m in (('ka', 1), ('ki', -1)):
                a, e = J[IDX[f'lengan_{q}']], J[IDX[f'hasta_{q}']]; L = np.linalg.norm(e - a); d = (e - a) / L; t = (R - a) @ d; f1 = f[(t[f].max(1) > .4 * L) & (R[f][:, :, 0].mean(1) * m > .1) & (lg[f].mean(1) > .5)]
                # titik di atas bidang potong digandakan lalu ditarik ke bidang itu supaya ujungnya rata
                u = np.unique(f1); u = u[t[u] < .4 * L]; n = len(A['position']); ke = np.arange(n); ke[u] = n + np.arange(len(u))
                for k in A: A[k] = np.concatenate([A[k], A[k][u]])
                A['position'][n:] += (.4 * L - t[u])[:, None] * d; rapat.append(ke[f1])
    f = np.concatenate(rapat); n = len(A['position']); e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); u, i = np.unique(e, axis=0, return_inverse=True); i = i.ravel() + n; k = len(f); a, b = u.T
    def tengah(p, N): d = p[b] - p[a]; return (p[a] + p[b]) / 2 - ((d * N[a]).sum(1)[:, None] * N[a] - (d * N[b]).sum(1)[:, None] * N[b]) / 8      # tengah lengkung PN
    P = [tengah(A['position'] + A[q] if q else A['position'], A[w]) for q, w in (('_ds', '_ns'), (None, 'normal'), ('_dd', '_nd'))]
    W = np.zeros((len(u), int(A['joints'].max()) + 1)); r = np.arange(len(u))[:, None]
    for q in (a, b): np.add.at(W, (r, A['joints'][q]), A['weights'][q])
    t4 = np.argsort(-W, 1)[:, :4]; w4 = np.take_along_axis(W, t4, 1); w4 = np.round(w4 / w4.sum(1, keepdims=True) * 255); w4[:, 0] += 255 - w4.sum(1)
    baru = dict(position=P[1], _ds=P[0] - P[1], _dd=P[2] - P[1], joints=t4, weights=w4, uv=(A['uv'][a] + A['uv'][b]) / 2, _info=(A['_info'][a] + A['_info'][b]) / 2, **{q: nrm(A[q][a] + A[q][b]) for q in ('normal', '_ns', '_nd')})
    for q, x in baru.items(): A[q] = np.concatenate([A[q], x])
    x, y, z = i[:k], i[k:2 * k], i[2 * k:]
    return np.concatenate([*biasa, np.c_[f[:, 0], x, z], np.c_[x, f[:, 1], y], np.c_[z, y, f[:, 2]], np.c_[x, y, z]])


SEDANG = {'jaket': 2300, 'celana': 2000, 'tudung': 260, 'sepatu': 330, 'sarung': 260, 'kepala': 260, 'muka': 300, 'helm': 480, 'kacamata': 180, 'tali_helm': 70, 'ransel': 380, 'ski': 160, 'pengikat': 130, 'batang': 48, 'tongkat_a': 60, 'tongkat_b': 60, 'kupluk': 240, 'tali_kupluk': 70, 'kuncir': 110, 'tali_ransel': 140, 'tiket': 12}
JAUH = {'jaket': 430, 'celana': 380, 'tudung': 60, 'sepatu': 45, 'sarung': 36, 'kepala': 60, 'muka': 64, 'helm': 110, 'kacamata': 40, 'tali_helm': 28, 'ransel': 80, 'ski': 34, 'pengikat': 24, 'batang': 14, 'tongkat_a': 12, 'tongkat_b': 12, 'kupluk': 60, 'tali_kupluk': 24, 'kuncir': 30, 'tali_ransel': 40, 'tiket': 12}


def tepiBebas(b, p, W):
    """0..1: seberapa bebas kain berkibar (hem jaket, ujung celana, lengan bawah)."""
    y = p[:, 1]; n = b['nama']
    if n == 'jaket':
        lg = W[:, [TI[f'{q}_{s}'] for q in ('ketiak', 'lengan', 'siku', 'hasta') for s in ('ka', 'ki')]].sum(1)
        return np.clip(np.maximum(halus(1.25, .86, y) * (1 - lg), .55 * lg) + .22 * halus(1.40, 1.2, y), 0, 1)
    if n == 'celana': return np.clip(.25 + .75 * halus(.62, .16, y), 0, 1) * halus(1.0, .85, y)
    if n == 'tudung': return .5 * halus(1.55, 1.42, y)
    if n == 'tiket': return .55 * halus(p[:, 1].max(), p[:, 1].min(), y)
    if n == 'kuncir': return halus(1.66, 1.40, y)
    return np.zeros(len(p))


def perTitik(A):
    """Zona dominan dan AO per titik, untuk LOD tanpa tekstur."""
    Zt = np.concatenate([np.asarray(Image.open(f'{keluar}/topeng-{q}.png').convert('RGB'), np.float32) / 255 for q in 'ab'], 2); Zt = np.concatenate([np.clip(1 - Zt.sum(2, keepdims=True), 0, 1), Zt], 2)
    px = np.clip((A['uv'] * UKURAN).astype(int), 0, UKURAN - 1); z = np.stack([ndi.uniform_filter(Zt[..., k], 21)[px[:, 1], px[:, 0]] for k in range(7)], 1).argmax(1)
    ao = ndi.uniform_filter(np.asarray(Image.open(f'{keluar}/pakaian-sikap.png'), np.float32)[..., 2], 21)[px[:, 1], px[:, 0]] / 255
    z[(A['_info'][:, 0] == BAGIAN.index('helm')) & (z == 4)] = 0      # lubang angin terlalu kecil untuk warna per titik
    return z, ao


def lodJauh(idx, pos, target):
    """Las posisi antarpulau UV lalu sederhanakan; warna LOD ini per titik jadi sambungan UV tak perlu dijaga."""
    hasil = {}
    for g, daftar in idx.items():
        F = []
        for b, f, c in daftar:
            if b['nama'] == 'celana': f = f[pos[f][:, :, 1].min(1) < .93]      # selebihnya selalu di bawah jaket
            u, i = np.unique(f, return_inverse=True); q = np.round(pos[u] * 2e4).astype(int); _, a, inv = np.unique(q, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
            fw = inv[i.reshape(-1, 3)]; fw = fw[(fw[:, 0] != fw[:, 1]) & (fw[:, 1] != fw[:, 2]) & (fw[:, 0] != fw[:, 2])]; v = pos[u[a]].astype(np.float32); n = target[b['nama']]
            ix = np.ascontiguousarray(fw).astype(np.uint32).ravel(); o = np.zeros(ix.size, np.uint32); k = mo.simplify(o, ix, v, target_index_count=n * 3, target_error=1.0)
            if k > n * 3 * 1.7: o = np.zeros(ix.size, np.uint32); k = mo.simplify_sloppy(o, ix, v, target_index_count=n * 3, target_error=1.0)
            F.append(u[a][o[:k].astype(int)].reshape(-1, 3))
        hasil[g] = np.concatenate(F)
    return hasil


def tulisGLB(A, grup, lod1, lod2, tengah, zona, ao):
    n = len(A['position']); buf = bytearray(); views, acc = [], []
    def tulis(a, tipe, comp, target, norm=False, mm=False):
        a = np.ascontiguousarray(a); 
        while len(buf) % 4: buf.append(0)
        views.append(dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes, target=target)); buf.extend(a.tobytes())
        q = dict(bufferView=len(views) - 1, componentType=comp, count=len(a), type=tipe)
        if norm: q['normalized'] = True
        if mm: q['min'], q['max'] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(q); return len(acc) - 1
    f32 = lambda a: a.astype('<f4')
    i8 = lambda a: np.c_[np.round(np.clip(a, -1, 1) * 127), np.zeros(len(a))].astype('i1')
    def i16(a, s, w=0): return np.c_[np.round(np.clip(a / s, -1, 1) * 32767), np.zeros(len(a)) + np.round(w * 32767)].astype('<i2')
    SD = float(max(np.abs(A['_ds']).max(), np.abs(A['_dd']).max())); print('delta maks', SD, 'titik', n)
    info = A['_info'].copy(); info = np.c_[info, zona]                       # bagian, ao, kain, bebas, zona
    at = dict(POSITION=tulis(f32(A['position']), 'VEC3', 5126, 34962, mm=True), NORMAL=tulis(i8(A['normal']), 'VEC4', 5120, 34962, True), TEXCOORD_0=tulis(f32(A['uv']), 'VEC2', 5126, 34962),
              _DELTAS=tulis(i16(A['_ds'], SD, ao), 'VEC4', 5122, 34962, True), _DELTAD=tulis(i16(A['_dd'], SD), 'VEC4', 5122, 34962, True),
              _NORMALS=tulis(i8(A['_ns']), 'VEC4', 5120, 34962, True), _NORMALD=tulis(i8(A['_nd']), 'VEC4', 5120, 34962, True),
              _TULANG=tulis(A['joints'].astype('u1'), 'VEC4', 5121, 34962), _BOBOT=tulis(A['weights'].astype('u1'), 'VEC4', 5121, 34962, True),
              _INFO=tulis(np.c_[info[:, 0], info[:, 4], info[:, 1], info[:, 2] * info[:, 3] / 255].astype('u1'), 'VEC4', 5121, 34962))
    # semua indeks dalam satu penyangga; rentang per grup dan LOD di extras
    I, rent = [], {}; o = 0
    for g, l0 in grup.items():
        rent[g] = []
        for f in (l0, lod1[g], lod2[g], tengah[g]): f = f.ravel(); I.append(f); rent[g].append([o, len(f)]); o += len(f)
    ii = tulis(np.concatenate(I).astype('<u4' if n > 65535 else '<u2')[:, None], 'SCALAR', 5125 if n > 65535 else 5123, 34963)
    ex = dict(tulang=TULANG, sendi=[*SENDI.tolist(), *[[0, 0, 0]] * 4], bagian=BAGIAN, rentang=rent, skalaDelta=SD, kunci={k: {a: poseDi(KUNCI[k])[a] for a in ('ddada', 'lutut', 'condong', 'bahu', 'bahuAb', 'siku')} for k in POSE}, sudut=sudutKunci(), genggam=(TGN_ - 0).tolist())
    js = dict(asset=dict(version='2.0', generator='alat/karakter/susun.py'), scene=0, scenes=[dict(nodes=[0])], nodes=[dict(mesh=0, name='pemain')], meshes=[dict(primitives=[dict(attributes=at, indices=ii)], extras=ex)], buffers=[dict(byteLength=0)], bufferViews=views, accessors=acc)
    while len(buf) % 4: buf.append(0)
    js['buffers'][0]['byteLength'] = len(buf); j = json.dumps(js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    with open(f'{keluar}/pemain.glb', 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(buf)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf))
    for k in range(4): print('LOD', ('0', '1', '2', 'tengah')[k], {g: r[k][1] // 3 for g, r in rent.items()}, 'jumlah tanpa ransel/kupluk/kuncir', sum(r[k][1] // 3 for g, r in rent.items() if g not in ('ransel', 'kupluk', 'kuncir', 'muka', 'perekam')))
    for q in sorted(os.listdir(keluar)): print(q, os.path.getsize(f'{keluar}/{q}'))


TGN_ = keras.TGN + keras.U_ * keras.GENGGAM[0] + keras.N_ * keras.GENGGAM[1] - np.array(UTAMA['tangan_ka'][1])


def sudutKunci():
    """Sudut tekuk (radian) lutut, pinggul, siku, bahu pada pose kunci; pembanding penggerak di karakter.js."""
    r = {}
    for k in POSE:
        R = poseTungkai(**poseDi(KUNCI[k])); s = lambda a, b: float(np.arccos(np.clip((np.trace(R[a].T @ R[b]) - 1) / 2, -1, 1)))
        r[k] = dict(lutut=s('paha_ka', 'betis_ka'), pangkal=s('pinggul', 'paha_ka'), siku=s('lengan_ka', 'hasta_ka'), ketiak=s('dada', 'lengan_ka'), perut=s('pinggul', 'dada'))
    return r


if __name__ == '__main__': utama()
