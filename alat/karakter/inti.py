"""Rangka SPEC, tulang pembantu, pose, dan skinning; dipakai semua langkah pembuat aset."""
import numpy as np

UTAMA = {
    'pinggul': (None, (0, 1.000, 0)),
    'perut': ('pinggul', (0, 1.105, 0.005)),
    'dada': ('perut', (0, 1.270, 0.015)),
    'leher': ('dada', (0, 1.530, 0.010)),
    'kepala': ('leher', (0, 1.625, -0.010)),
}
_SISI = {
    'bahu': ('dada', (0.035, 1.480, 0.005)),
    'lengan': ('bahu', (0.190, 1.470, 0.010)),
    'hasta': ('lengan', (0.395, 1.265, 0.010)),
    'tangan': ('hasta', (0.580, 1.080, 0.000)),
    'paha': ('pinggul', (0.095, 0.960, 0)),
    'betis': ('paha', (0.100, 0.530, -0.005)),
    'kaki': ('betis', (0.105, 0.110, 0.010)),
}
# pembantu: setengah putaran antara induk dan anak, di sendi anak
_BANTU = {'pangkal': ('pinggul', 'paha'), 'lutut': ('paha', 'betis'),
          'ketiak': ('dada', 'lengan'), 'siku': ('lengan', 'hasta'), 'gelang': ('hasta', 'tangan')}

for s, m in (('ka', 1), ('ki', -1)):
    for n, (ind, p) in _SISI.items():
        UTAMA[f'{n}_{s}'] = (ind if ind in ('dada', 'pinggul') else f'{ind}_{s}', (m * p[0], p[1], p[2]))
BANTU = {}
for s in ('ka', 'ki'):
    for n, (a, b) in _BANTU.items():
        BANTU[f'{n}_{s}'] = (a if a in ('dada', 'pinggul') else f'{a}_{s}', f'{b}_{s}')

NAMA = list(UTAMA) + list(BANTU)          # urutan tulang di GLB
IDX = {n: i for i, n in enumerate(NAMA)}
SENDI = np.array([UTAMA[n][1] for n in UTAMA] + [UTAMA[b][1] for a, b in BANTU.values()], float)


def rot(sumbu, sudut):
    s = np.asarray(sumbu, float); s = s / np.linalg.norm(s)
    K = np.array([[0, -s[2], s[1]], [s[2], 0, -s[0]], [-s[1], s[0], 0]])
    return np.eye(3) + np.sin(sudut) * K + (1 - np.cos(sudut)) * K @ K


def tengah(A, B, t=0.5):
    R = A.T @ B
    c = np.clip((np.trace(R) - 1) / 2, -1, 1); th = np.arccos(c)
    if th < 1e-6:
        return A.copy()
    v = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]])
    return A @ rot(v, th * t)


def matriks(rotDunia, pinggul=None):
    """rotDunia: {nama: R 3x3 relatif kanonik}; yang absen mewarisi induk. Hasil (N,3,4)."""
    R, P = {}, {}
    for n, (ind, p) in UTAMA.items():
        p = np.array(p, float)
        R[n] = np.asarray(rotDunia[n]) if n in rotDunia else (R[ind] if ind else np.eye(3))
        if ind is None:
            P[n] = p if pinggul is None else np.asarray(pinggul, float)
        else:
            P[n] = P[ind] + R[ind] @ (p - np.array(UTAMA[ind][1]))
    M = np.zeros((len(NAMA), 3, 4))
    for i, n in enumerate(NAMA):
        if n in UTAMA:
            r, q = R[n], P[n]
        else:
            a, b = BANTU[n]; r, q = tengah(R[a], R[b]), P[b]
        M[i, :, :3] = r; M[i, :, 3] = q - r @ SENDI[i]
    return M


def campur(M, W):
    return np.tensordot(W, M, 1)


def kulit(v, W, M):
    B = campur(M, W)
    return np.einsum('nij,nj->ni', B[:, :, :3], v) + B[:, :, 3]


def balikKulit(p, W, M):
    B = campur(M, W)
    return np.linalg.solve(B[:, :, :3], (p - B[:, :, 3])[..., None])[..., 0]


X, Y, Z = np.eye(3)
D = np.pi / 180


def poseTungkai(ddada=0, pinggul=0, lutut=0, abduksi=0, bahu=0, bahuAb=0, siku=0, tulangBelakang=None,
                beda=0, leher=None, putarLengan=0, condong=0):
    """Pose simetris dalam derajat. Betis tegak lurus sepatu condong 'condong'; hitung pinggul dari situ.
    ddada: condong batang tubuh ke depan (dunia). pinggul diabaikan bila None -> dihitung dari lutut."""
    r = {}
    maju = lambda a: rot(X, -a * D)       # positif = condong ke depan (kepala ke -Z)
    pel = ddada * 0.55
    r['pinggul'] = maju(pel); r['perut'] = maju(ddada * 0.8); r['dada'] = maju(ddada)
    r['leher'] = maju(ddada * 0.6 if leher is None else leher); r['kepala'] = maju(ddada * 0.25 if leher is None else leher * .5)
    for s, m in (('ka', 1), ('ki', -1)):
        lu = lutut + beda * m
        # betis condong ke depan 'condong', paha condong ke belakang (lutut ke depan)
        bt = maju(condong) @ rot(Z, m * abduksi * D)
        ph = rot(Z, m * abduksi * D) @ maju(condong - lu)
        r[f'betis_{s}'] = bt; r[f'paha_{s}'] = ph; r[f'kaki_{s}'] = rot(Z, m * abduksi * D)
        # lengan: kanonik A 45 derajat; arah lengan dibentuk dari sudut maju (bahu) dan abduksi
        a0 = np.array([m, -1, 0]) / np.sqrt(2)
        up = arah(m, bahu, bahuAb)
        Rl = putarKe(a0, up)
        Rl = rot(up, m * putarLengan * D) @ Rl
        sumbu = np.cross(up, arah(m, 90 + .8 * bahu, 0)); sumbu /= np.linalg.norm(sumbu)
        Rh = rot(sumbu, siku * D) @ Rl
        r[f'lengan_{s}'] = Rl; r[f'hasta_{s}'] = Rh; r[f'tangan_{s}'] = Rh
        r[f'bahu_{s}'] = tengah(r['dada'], Rl, 0.12)
    return r


def arah(m, depan, samping):
    """Arah lengan dari tergantung lurus: 'depan' derajat ke -Z, 'samping' derajat ke luar."""
    a, b = depan * D, samping * D
    return np.array([m * np.sin(b), -np.cos(a) * np.cos(b), -np.sin(a) * np.cos(b)])


def putarKe(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b)
    v = np.cross(a, b); s = np.linalg.norm(v); c = a @ b
    if s < 1e-9:
        return np.eye(3)
    return rot(v, np.arctan2(s, c))


def halus(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rantai(u, batas):
    """Bobot rantai tulang pada koordinat u: batas = [(pusat, lebar), ...]; hasil (n, len+1)."""
    w = np.ones((len(u), 1))
    for c, l in batas:
        t = halus(c - l / 2, c + l / 2, u)[:, None]
        w = np.concatenate([w[:, :-1], w[:, -1:] * (1 - t), w[:, -1:] * t], 1)
    return w


def bobot(p, lengan, tungkai, J=None):
    """Bobot (n,N). lengan/tungkai: (n,2) keanggotaan 0..1 sisi ka, ki. J: posisi sendi (default kanonik)."""
    J = SENDI if J is None else J
    j = lambda n: J[IDX[n]]
    n = len(p); W = np.zeros((n, len(NAMA)))
    def isi(nama, w, fak):
        for k, a in enumerate(nama):
            W[:, IDX[a]] += w[:, k] * fak
    sisa = np.ones(n)
    for k, s in enumerate(('ka', 'ki')):
        m = 1 if s == 'ka' else -1
        # lengan
        a, b, c = j(f'lengan_{s}'), j(f'hasta_{s}'), j(f'tangan_{s}')
        d1 = (b - a) / np.linalg.norm(b - a); L1 = np.linalg.norm(b - a)
        d2 = (c - b) / np.linalg.norm(c - b); L2 = np.linalg.norm(c - b)
        t1 = (p - a) @ d1; t2 = (p - b) @ d2
        u = np.where(t1 < L1, t1, L1 + np.maximum(t2, 0))
        w = rantai(u, [(-.015, .07), (.055, .08), (L1 - .038, .075), (L1 + .038, .075), (L1 + L2 - .012, .03), (L1 + L2 + .012, .03)])
        isi([f'bahu_{s}', f'ketiak_{s}', f'lengan_{s}', f'siku_{s}', f'hasta_{s}', f'gelang_{s}', f'tangan_{s}'], w, lengan[:, k])
        sisa -= lengan[:, k]
        # tungkai
        a, b, c = j(f'paha_{s}'), j(f'betis_{s}'), j(f'kaki_{s}')
        d1 = (a - b) / np.linalg.norm(a - b); d2 = (b - c) / np.linalg.norm(b - c)
        LL = np.linalg.norm(b - c)
        tb = (p - b) @ d1; tc = (p - c) @ d2
        u = np.where(tb > 0, LL + tb, tc)        # 0 di pergelangan, LL di lutut, naik ke pinggul
        Lp = LL + np.linalg.norm(a - b)
        w = rantai(u, [(.0, .05), (LL - .045, .09), (LL + .045, .09), (Lp - .07, .13), (Lp + .05, .11)])
        isi([f'kaki_{s}', f'betis_{s}', f'lutut_{s}', f'paha_{s}', f'pangkal_{s}', 'pinggul'], w, tungkai[:, k])
        sisa -= tungkai[:, k]
    y = p[:, 1] - (j('pinggul')[1] - 1.0)
    w = rantai(y, [(1.10, .11), (1.27, .13), (1.535, .06), (1.625, .06)])
    isi(['pinggul', 'perut', 'dada', 'leher', 'kepala'], w, np.clip(sisa, 0, 1))
    return W / W.sum(1, keepdims=True)
