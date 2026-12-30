"""Badan MakeHuman (CC0) dipasang ke rangka SPEC. Pakai: python -I badan.py <mh> <keluar.npz> [perempuan]"""
import sys, json, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from inti import *

mh, keluar = sys.argv[1], sys.argv[2]
jk = 'female' if 'perempuan' in sys.argv[3:] else 'male'
v, f, grup, g = [], [], [], ''
for l in open(f'{mh}/base.obj'):
    if l.startswith('v '): v.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('g '): g = l.split()[1]
    elif l.startswith('f '): f.append([int(x.split('/')[0]) - 1 for x in l.split()[1:]]); grup.append(g)
v = np.array(v)
for t, w in ((f'caucasian-{jk}-young', 1), (f'universal-{jk}-young-averagemuscle-averageweight', 1)):
    for l in open(f'{mh}/{t}.target'):
        if l[0] != '#' and l.strip():
            i, *d = l.split(); v[int(i)] += w * np.array([float(x) for x in d])
v = v * 0.1 * np.array([-1, 1, -1])      # dm -> m, menghadap -Z

sk = json.load(open(f'{mh}/default.mhskel')); bw = json.load(open(f'{mh}/default_weights.mhw'))['weights']
J = {k: v[i].mean(0) for k, i in sk['joints'].items()}
kepala = lambda b: J[sk['bones'][b]['head']]
ekor = lambda b: J[sk['bones'][b]['tail']]
muka = [q for q, g in zip(f, grup) if g == 'body']
nb = max(max(q) for q in muka) + 1
B = list(sk['bones'])
Wm = np.zeros((nb, len(B)))
for k, b in enumerate(B):
    for i, w in bw.get(b, []):
        if i < nb: Wm[i, k] = w
Wm /= np.maximum(Wm.sum(1, keepdims=True), 1e-9)

# 1) jari menggenggam gagang (ruang MH, sesudah itu dibawa tulang tangan)
P = {b: np.eye(4) for b in B}
def T(R, c):
    M = np.eye(4); M[:3, :3] = R; M[:3, 3] = c - R @ c; return M
for s, m in (('R', 1), ('L', -1)):
    jt = [kepala(f'finger{k}-1.{s}') for k in range(2, 6)]
    pal = kepala(f'wrist.{s}')
    maju = np.mean(jt, 0) - pal; maju /= np.linalg.norm(maju)
    lebar = jt[0] - jt[3]; lebar /= np.linalg.norm(lebar)          # kelingking -> telunjuk
    dalam = np.cross(maju, lebar) * m; dalam /= np.linalg.norm(dalam)
    if dalam[0] * m > 0: dalam = -dalam                            # ke arah telapak (paha)
    sumbu = np.cross(maju, dalam)
    for k in range(2, 6):
        ind = np.eye(4)
        for q, a in zip((1, 2, 3), (62, 88, 52)):
            b = f'finger{k}-{q}.{s}'
            ind = ind @ T(rot(sumbu, a * D), kepala(b)); P[b] = ind
    ind = np.eye(4)
    for q, (sb, a) in zip((1, 2, 3), ((maju, 0), (sumbu, 38), (sumbu, 45))):
        b = f'finger1-{q}.{s}'
        R = rot(sb, a * D)
        if q == 1: R = rot(lebar, 30 * D * m) @ rot(sumbu, 38 * D) @ rot(maju, -35 * D * m)
        ind = ind @ T(R, kepala(b)); P[b] = ind
    globals()[f'tapak_{s}'] = (pal, maju, lebar, dalam)
Pm = np.array([P[b] for b in B])
Bv = np.tensordot(Wm, Pm, 1)
vb = np.einsum('nij,nj->ni', Bv[:, :3, :3], v[:nb]) + Bv[:, :3, 3]

# 2) petakan tiap ruas MH ke ruas kanonik
def ruas(nama):
    s = 'R' if nama.endswith('ka') else 'L'
    q = nama[:-3]
    return {'lengan': (f'upperarm01.{s}', f'lowerarm01.{s}'), 'hasta': (f'lowerarm01.{s}', f'wrist.{s}'),
            'paha': (f'upperleg01.{s}', f'lowerleg01.{s}'), 'betis': (f'lowerleg01.{s}', f'foot.{s}'),
            'bahu': (f'clavicle.{s}', f'upperarm01.{s}')}.get(q)
kelompok = {}
for b in B:
    s = 'ka' if b.endswith('.R') else 'ki'; n = b.split('.')[0]
    if n.startswith(('finger', 'metacarpal', 'wrist')): k = f'tangan_{s}'
    elif n.startswith('lowerarm'): k = f'hasta_{s}'
    elif n.startswith('upperarm'): k = f'lengan_{s}'
    elif n.startswith(('clavicle', 'shoulder')): k = f'bahu_{s}'
    elif n.startswith('upperleg'): k = f'paha_{s}'
    elif n.startswith('lowerleg'): k = f'betis_{s}'
    elif n.startswith(('foot', 'toe')): k = f'kaki_{s}'
    elif n in ('root', 'spine05', 'pelvis'): k = 'pinggul'
    elif n in ('spine04', 'spine03'): k = 'perut'
    elif n in ('spine02', 'spine01', 'breast'): k = 'dada'
    elif n.startswith('neck'): k = 'leher'
    else: k = 'kepala'
    kelompok[b] = k
A = np.zeros((len(UTAMA), 3, 4))
tinggiMH = v[:nb, 1].max() - v[:nb, 1].min()
S0 = 1.78 / tinggiMH
pd = lambda n: np.array(UTAMA[n][1], float)
hipMH = (kepala('upperleg01.R') + kepala('upperleg01.L')) / 2
lehMH = kepala('neck01'); kepMH = kepala('head')
for i, n in enumerate(UTAMA):
    if ruas(n):
        a, b = map(kepala, ruas(n))
        an = {'lengan': 'hasta', 'hasta': 'tangan', 'paha': 'betis', 'betis': 'kaki', 'bahu': 'lengan'}[n[:-3]] + n[-3:]
        a2, b2 = pd(n), pd(an)
        R = putarKe(b - a, b2 - a2); d = (b - a) / np.linalg.norm(b - a)
        sk_ = np.linalg.norm(b2 - a2) / np.linalg.norm(b - a)
        S = S0 * np.eye(3) + (sk_ - S0) * np.outer(d, d)
        M = R @ S; c, c2 = a, a2
    elif n.startswith('tangan'):
        s = 'R' if n.endswith('ka') else 'L'
        pal, maju, lebar, dalam = globals()[f'tapak_{s}']; m = 1 if s == 'R' else -1
        tuj = np.array([m, -1, 0]) / np.sqrt(2)
        # telapak menghadap paha: maju = arah hasta, telunjuk ke depan (-Z)
        Q = np.stack([maju, lebar - maju * (lebar @ maju), np.cross(maju, lebar - maju * (lebar @ maju))], 1); Q /= np.linalg.norm(Q, axis=0)
        t2 = np.array([0, 0, -1.0]); Q2 = np.stack([tuj, t2, np.cross(tuj, t2)], 1)
        M = Q2 @ Q.T * S0; c, c2 = pal, pd(n)
    elif n.startswith('kaki'):
        s = 'R' if n.endswith('ka') else 'L'
        a, b = kepala(f'foot.{s}'), ekor(f'foot.{s}'); h = b - a; h[1] = 0
        M = putarKe(h, np.array([0, 0, -1.0])) @ np.diag([1, 1, 1]) * S0; c, c2 = a, pd(n)
    elif n in ('leher', 'kepala'):
        c, c2 = (lehMH, pd('leher')) if n == 'leher' else (np.array([0, v[:nb, 1].max(), kepMH[2]]), np.array([0, 1.84, .005]))
        M = np.eye(3) * S0 * (1 if n == 'leher' else 1.03)
    else:   # batang: peta tinggi linear dari pinggul ke leher
        ky = (pd('leher')[1] - pd('paha_ka')[1]) / (lehMH[1] - hipMH[1])
        M = np.diag([S0, ky, S0]); c = hipMH; c2 = np.array([0, pd('paha_ka')[1], 0.0])
        if n == 'dada': c, c2 = lehMH, pd('leher')
        if n == 'perut': c, c2 = (hipMH + lehMH) / 2, (np.array([0, pd('paha_ka')[1], 0]) + pd('leher')) / 2
    A[i, :, :3] = M; A[i, :, 3] = c2 - M @ c
U = {n: i for i, n in enumerate(UTAMA)}
Wu = np.zeros((nb, len(UTAMA)))
for k, b in enumerate(B): Wu[:, U[kelompok[b]]] += Wm[:, k]
x = kulit(vb, Wu, A)
print('skala', S0, 'tinggi', x[:, 1].min(), x[:, 1].max(), 'lebar bahu', x[Wu[:, U['dada']] > .3, 0].max())
seg = np.array([t for q in muka for t in ([q[0], q[1], q[2]], [q[0], q[2], q[3]])])
lgn = np.stack([Wu[:, [U[f'{k}_{s}'] for k in ('lengan', 'hasta', 'tangan')]].sum(1) + Wu[:, U[f'bahu_{s}']] * .3 for s in ('ka', 'ki')], 1)
tgk = np.stack([Wu[:, [U[f'{k}_{s}'] for k in ('paha', 'betis', 'kaki')]].sum(1) for s in ('ka', 'ki')], 1)
W = bobot(x, lgn, tgk)
np.savez(keluar, v=x, f=seg, quad=np.array(muka), W=W, Wu=Wu, tangan=np.array([1.0]))
import trimesh
trimesh.Trimesh(x, seg, process=False).export(keluar.replace('.npz', '.ply'))
