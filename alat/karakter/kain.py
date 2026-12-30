"""Simulasi kain XPBD (numba) lewat pose kunci. Pakai:
python kain.py <pakaian.npz> <jaket|celana> <keluar.npy> ['{"param":..}']"""
import sys, os, json, time
import numpy as np, numba as nb
from scipy.spatial import cKDTree
from inti import *
from lihat import normalTitik

SANTAI = dict(ddada=8, lutut=18, condong=10, abduksi=2, bahu=16, bahuAb=16, siku=35)
SIKAP = dict(ddada=32, lutut=60, condong=22, abduksi=3, bahu=42, bahuAb=32, siku=70)
DALAM = dict(ddada=62, lutut=108, condong=28, abduksi=4, bahu=72, bahuAb=25, siku=100)
BANGUN = dict(ddada=0, lutut=0, condong=0, abduksi=10, bahu=0, bahuAb=45, siku=0)
JADWAL = [(1, BANGUN), (25, BANGUN), (60, SANTAI), (90, SANTAI), (125, SIKAP), (155, SIKAP), (195, DALAM), (225, DALAM)]
KUNCI = {'santai': 90, 'sikap': 155, 'dalam': 225}
AKHIR = 225


def poseDi(fr):
    for (a, A), (b, B) in zip(JADWAL, JADWAL[1:]):
        if a <= fr <= b:
            t = halus(a, b, fr); return {k: A[k] * (1 - t) + B[k] * t for k in A}
    return JADWAL[-1][1]


def matriksKaki(p):
    """Pinggul ditaruh supaya rata-rata sendi pergelangan tetap di tempat."""
    r = poseTungkai(**p); M = matriks(r)
    i = [IDX['kaki_ka'], IDX['kaki_ki']]; q = np.mean([M[k, :, :3] @ SENDI[k] + M[k, :, 3] for k in i], 0)
    return matriks(r, np.array(UTAMA['pinggul'][1]) - q + SENDI[i].mean(0))


@nb.njit(fastmath=True)
def langkah(x, xp, w, ij, L, al, tekanSaja, goalP, goalK, sP, sV, sN, tebal, gesek, pas, dPas, g, h, sub, redam):
    n = len(x); m = len(ij); lam = np.zeros(m, np.float32)
    for q in range(sub):
        for i in range(n):
            if w[i] == 0: continue
            vv = 0.0
            for k in range(3): vv += (x[i, k] - xp[i, k]) ** 2
            f = redam * min(1.0, .003 / (np.sqrt(vv) + 1e-9))      # batas laju: koreksi tabrakan tak boleh jadi lontaran
            for k in range(3):
                vel = (x[i, k] - xp[i, k]) * f
                xp[i, k] = x[i, k]; x[i, k] += vel
            x[i, 1] += g * h * h
        ih2 = 1 / (h * h)
        for c in range(m):
            i, j = ij[c, 0], ij[c, 1]
            dx = x[i, 0] - x[j, 0]; dy = x[i, 1] - x[j, 1]; dz = x[i, 2] - x[j, 2]
            l = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; C = l - L[c]
            if tekanSaja[c] and C > 0: continue
            ws = w[i] + w[j]
            if ws == 0: continue
            s = -C / (ws + al[c] * ih2) / l
            a = s * w[i]; b = s * w[j]
            x[i, 0] += a * dx; x[i, 1] += a * dy; x[i, 2] += a * dz
            x[j, 0] -= b * dx; x[j, 1] -= b * dy; x[j, 2] -= b * dz
        # tabrak diri (bola antartitik)
        for c in range(len(pas)):
            i, j = pas[c, 0], pas[c, 1]
            dx = x[i, 0] - x[j, 0]; dy = x[i, 1] - x[j, 1]; dz = x[i, 2] - x[j, 2]
            l2 = dx * dx + dy * dy + dz * dz; dm = dPas[c]
            if l2 >= dm * dm: continue
            l = np.sqrt(l2) + 1e-9; ws = w[i] + w[j]
            if ws == 0: continue
            s = .5 * (dm - l) / l / ws * 1.0
            for k, d in ((0, dx), (1, dy), (2, dz)):
                x[i, k] += s * w[i] * d * 1.0; x[j, k] -= s * w[j] * d
                # gesek kecil antarlapisan
                vi = x[i, k] - xp[i, k]; vj = x[j, k] - xp[j, k]; r = .5 * (vi + vj)
                x[i, k] += (r - vi) * .1; x[j, k] += (r - vj) * .1
        t = (q + 1) / sub
        for i in range(n):
            if goalK[i] > 0:
                for k in range(3): x[i, k] += (goalP[i, k] - x[i, k]) * goalK[i]
            for b in range(sP.shape[0]):
                d = 0.0
                for k in range(3): d += (x[i, k] - (sP[b, i, k] - sV[b, i, k] * (1 - t))) * sN[b, i, k]
                if d < tebal[b] and d > (-.10 if b == 0 else -.03) and goalK[i] < .5:
                    dd = min(tebal[b] - d, .004)
                    for k in range(3): x[i, k] += dd * sN[b, i, k]
                    vn = 0.0; vt = np.zeros(3)
                    for k in range(3):
                        vt[k] = x[i, k] - xp[i, k] - sV[b, i, k] / sub; vn += vt[k] * sN[b, i, k]
                    lt = 0.0
                    for k in range(3): vt[k] -= vn * sN[b, i, k]; lt += vt[k] * vt[k]
                    lt = np.sqrt(lt) + 1e-12; f = min(1.0, gesek * dd / lt)
                    for k in range(3): x[i, k] -= f * vt[k]


def daerah(W):
    """Koordinat tambahan supaya kain lengan hanya menabrak lengan yang sama, kain kaki kaki yang sama."""
    k = lambda *n: W[:, [IDX[a] for a in n]].sum(1)
    return .12 * np.stack([k(f'lengan_{s}', f'siku_{s}', f'hasta_{s}', f'gelang_{s}', f'tangan_{s}') for s in ('ka', 'ki')]
                          + [k(f'paha_{s}', f'lutut_{s}', f'betis_{s}', f'kaki_{s}') for s in ('ka', 'ki')], 1)


class Penumbuk:
    """Titik-titik permukaan bernormal; titik kain dicegah masuk ke setengah ruang sampel terdekatnya."""
    def __init__(self, v, f, W, buang=None):
        self.pakai = np.ones(len(v) + len(f), bool) if buang is None else ~np.concatenate([buang, buang[f].any(1)])
        d = daerah(W); self.f = f; self.d = np.concatenate([d, d[f].mean(1)])[self.pakai]; self.atur(v)
    def atur(self, v):
        n = normalTitik(v, self.f); c = v[self.f].mean(1); nc = n[self.f].sum(1); nc /= np.maximum(np.linalg.norm(nc, axis=1, keepdims=True), 1e-9)
        self.v0 = getattr(self, 'p', None); self.p = np.concatenate([v, c])[self.pakai]; self.n = np.concatenate([n, nc])[self.pakai]
        if self.v0 is None: self.v0 = self.p
        self.pohon = cKDTree(np.c_[self.p, self.d])
    def dekat(self, x, d):
        i = self.pohon.query(np.c_[x, d], workers=4)[1]
        P, V, N = self.p[i].copy(), self.p[i] - self.v0[i], self.n[i]; s = x - P; dn = (s * N).sum(1)
        jauh = (s * s).sum(1) - dn * dn > .022 ** 2; P[jauh] = x[jauh] - N[jauh]; V[jauh] = 0      # di luar tepi permukaan: tak ada tabrakan
        return P, V, N


def kendala(v, f, vr, o, kaku=None):
    """Pasangan jarak: tepi (tarik kuat, tekan lebih lemah), lentur antarsudut, lentur jarak menengah."""
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    op = np.concatenate([f[:, 2], f[:, 0], f[:, 1]])
    kunci = e[:, 0].astype(np.int64) * len(v) + e[:, 1]; u = np.argsort(kunci, kind='stable'); ks = kunci[u]
    awal = np.r_[True, ks[1:] != ks[:-1]]; E = e[u][awal]
    sama = np.nonzero(ks[1:] == ks[:-1])[0]; B = np.stack([op[u][sama], op[u][sama + 1]], 1)
    # menengah: titik pada jarak ~ m kali tepi dengan arah tetap
    rng = np.random.default_rng(1); pohon = cKDTree(vr); med = []
    nr = normalTitik(vr, f)
    for R in o['lenturR']:
        for _ in range(3):
            a = rng.normal(size=vr.shape); a -= nr * (a * nr).sum(1, keepdims=True); a /= np.linalg.norm(a, axis=1, keepdims=True)
            d, i = pohon.query(vr + a * R, workers=4); ok = (d < R * .35) & (np.einsum('ij,ij->i', nr, nr[i]) > .5)
            med.append(np.stack([np.nonzero(ok)[0], i[ok]], 1))
    M = np.concatenate(med) if med else np.zeros((0, 2), int)
    ij = np.concatenate([E, B, M]); L = np.linalg.norm(vr[ij[:, 0]] - vr[ij[:, 1]], axis=1)
    fak = np.ones(len(vr)) if kaku is None else kaku
    al = np.concatenate([np.full(len(E), o['alTepi']), o['alLentur'] / fak[B].max(1), o['alJauh'] / fak[M].max(1)])
    ts = np.concatenate([np.zeros(len(E), bool), np.ones(len(B), bool), np.ones(len(M), bool)])
    k = np.random.default_rng(2).permutation(len(ij))
    return ij[k].astype(np.int32), L[k].astype(np.float32), al[k].astype(np.float32), ts[k], E, L[:len(E)]


def simulasi(v, f, W, M0, vr, pin, tumbuk, o, bingkaiPin=None, akhir=AKHIR, kaku=None, log=True, simpan=None):
    """tumbuk: [(fungsi(k)->v, f, tebal)]; hasil (akhir,n,3)."""
    vb = balikKulit(v, W, M0); x = v.astype(np.float32).copy(); xp = x.copy(); w = np.ones(len(v), np.float32)
    ij, L, al, ts, E, LE = kendala(v, f, vr, o, kaku); tepi = float(np.median(LE)); dm = o['diri'] * tepi
    tanda = simpan + '.k'; mulai = int(open(tanda).read()) if os.path.exists(tanda) else 0      # lanjutkan bila pernah terputus
    hasil = np.lib.format.open_memmap(simpan, 'r+' if mulai else 'w+', np.float32, None if mulai else (akhir, len(v), 3))
    if mulai: x = np.array(hasil[mulai - 1]); xp = x.copy()
    P = [Penumbuk(t[0](max(mulai, 1)), t[1], *t[3:]) for t in tumbuk]; tb = np.array([t[2] for t in tumbuk], np.float32); dk = daerah(W)
    t0 = time.time(); h = 1 / 30 / o['sub']
    F32 = np.float32
    for k in range(mulai + 1, akhir + 1):
        M = matriksKaki(poseDi(k)); gp = kulit(vb, W, M).astype(F32)
        for p, t in zip(P, tumbuk): p.atur(t[0](k))
        q = [p.dekat(x, dk) for p in P]; sP, sV, sN = (np.stack([a[i] for a in q]).astype(F32) for i in range(3))
        pas = cKDTree(x).query_pairs(dm * 1.6, output_type='ndarray') if o['diri'] else np.zeros((0, 2), int)
        dr = np.linalg.norm(vr[pas[:, 0]] - vr[pas[:, 1]], axis=1); ok = dr > dm * 1.6; pas = pas[ok].astype(np.int32)
        dp = np.full(len(pas), dm, F32)
        g = -9.81 * o['gravitasi']
        langkah(x, xp, w, ij, L, al, ts, gp, pin.astype(F32), sP, sV, sN, tb, F32(o['gesek']), pas, dp, F32(g), F32(h), o['sub'], F32(o['redam']))
        hasil[k - 1] = x
        if k % 5 == 0: hasil.flush(); open(tanda, 'w').write(str(k))
        if log and (k % 25 == 0):
            l = np.linalg.norm(x[E[:, 0]] - x[E[:, 1]], axis=1) / LE
            print(k, f'{time.time() - t0:.0f}s regang p1/50/99 {np.percentile(l, 1):.2f} {np.median(l):.2f} {np.percentile(l, 99):.2f} pasangan {len(pas)} gerak {np.abs(x - hasil[max(k - 2, 0)]).max():.4f}', flush=True)
    return hasil


BAWAAN = dict(sub=24, redam=.985, gravitasi=1.0, gesek=.35, diri=.9, alTepi=1e-9, alLentur=8e-7, alJauh=2.5e-6, lenturR=[.024], panjang=1.08, lebar=1.03, badan=1.06, hem=.02, manset=.10, kelim=.03, ikatHem=.12, ikut=0.0)


def acuan(nama, v, W, J, o):
    """Bentuk acuan panjang-istirahat: dipanjangkan sepanjang tungkai/lengan supaya kain menumpuk jadi lipatan; dan pin."""
    j = lambda n: J[IDX[n]]; vr = v.copy(); pj, lb = o['panjang'], o['lebar']; pin = np.zeros(len(v)); bawah = np.zeros(len(v))
    if nama == 'celana':
        for s, m in (('ka', 1), ('ki', -1)):
            a, k = j(f'paha_{s}'), j(f'kaki_{s}'); L = np.linalg.norm(k - a); ax = (k - a) / L
            t = (v - a) @ ax; sel = v[:, 0] * m > 0; rad = v - a - t[:, None] * ax
            bawah[sel] = halus(L - .005, L + .02, t)[sel]
            ket = 1 + (lb - 1) * halus(.0, .15, t) - o['hem'] * halus(L - .03, L + .03, t)
            vr[sel] = (a + (t + np.maximum(t - .02, 0) * (pj - 1))[:, None] * ax + rad * ket[:, None])[sel]
        return vr, np.maximum(np.maximum(.6 * halus(1.03, 1.055, v[:, 1]), o['ikatHem'] * bawah), o['ikut'])
    if nama == 'tudung':
        # dijahit di garis potongnya dengan jaket (batas selain bibir atas); bibir berserut sedikit kaku
        return v + (v - [0, 1.56, .03]) * (o['panjang'] - 1), np.maximum(.5 * halus(.016, .004, o['djaket']) * halus(.012, .022, o['dbibir']), o['ikut'])
    lg = np.zeros(len(v))
    for s, m in (('ka', 1), ('ki', -1)):
        a, k = j(f'lengan_{s}'), j(f'tangan_{s}'); L = np.linalg.norm(k - a); ax = (k - a) / L
        t = (v - a) @ ax; w = W[:, [IDX[f'{q}_{s}'] for q in ('ketiak', 'lengan', 'siku', 'hasta', 'gelang', 'tangan')]].sum(1); lg += w
        rad = v - a - t[:, None] * ax
        ket = (lb - 1) * halus(.05, .2, t) - o['manset'] * halus(L - .05, L - .02, t)
        vr += rad * (ket * w)[:, None] + (np.maximum(t - .03, 0) * w * (pj - 1))[:, None] * ax
        pin = np.maximum(pin, .25 * halus(L - .035, L - .02, t) * w)
    lg = np.clip(lg, 0, 1)
    vr[:, 1] -= np.maximum(1.42 - v[:, 1], 0) * (1 - lg) * (o['badan'] - 1)
    vr[:, [0, 2]] *= (1 - o['kelim'] * halus(.90, .84, v[:, 1]) * (1 - lg))[:, None]
    return vr, np.maximum(np.maximum(pin, .02 * halus(1.49, 1.60, v[:, 1])), o['ikut'])


if __name__ == '__main__':
    src, nama, out = sys.argv[1:4]; o = dict(BAWAAN)
    o.update(panjang=1.06, ikut=.0006 if nama == 'jaket' else .0005)
    if len(sys.argv) > 4: o.update(json.loads(sys.argv[4]))
    d = dict(np.load(src)); v, f, W = (d[f'{nama}_{k}'] for k in 'vfW'); M0 = d['M0']
    if nama == 'tudung': o.update(ikut=.004, alLentur=2e-7, alJauh=5e-7, lenturR=[.024, .045], djaket=cKDTree(d['jaket_v']).query(v)[0], dbibir=1.592 - .20 * (v[:, 2] - .03) - v[:, 1])
    vr, pin = acuan(nama, v, W, d['J'], o)
    tv = balikKulit(d['tumbuk_v'], d['tumbuk_W'], M0)
    tb = [(lambda k: kulit(tv, d['tumbuk_W'], matriksKaki(poseDi(k))), d['tumbuk_f'], .004, d['tumbuk_W'])]
    if nama == 'tudung':
        g = np.load(o['jaket'], mmap_mode='r'); tb = [(lambda k: g[k - 1].astype(float), d['jaket_f'], .006, d['jaket_W'])]
    if o.get('celana'):
        c = np.load(o['celana'], mmap_mode='r')
        tb.append((lambda k: c[k - 1].astype(float), d['celana_f'], .004, d['celana_W'], d['celana_v'][:, 1] > .98))      # pinggang celana tak ikut menabrak
    simulasi(v, f, W, M0, vr, pin, tb, o, akhir=o.get('akhir', AKHIR), simpan=out)
    np.save(out.replace('.npy', '_acuan.npy'), vr); os.unlink(out + '.k')
