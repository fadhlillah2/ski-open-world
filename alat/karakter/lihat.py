"""Perender cepat (embree, tanpa GPU) untuk memeriksa bentuk: gambar(path, [(v,f,warna[,normal])], pandangan)."""
import numpy as np
from PIL import Image
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh


def normalTitik(v, f):
    n = np.zeros_like(v, dtype=float)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def gambar(path, mesh, pandangan, ukuran=(420, 640), matahari=None, ss=2):
    """pandangan: [(azimut derajat, elevasi, pusat, lebar meter)]; azimut 0 = dari belakang (+Z), 90 = dari kanan."""
    W, H = ukuran[0] * ss, ukuran[1] * ss
    adegan = rtcore_scene.EmbreeScene(); V = []; F = []; C = []; N = []; o = 0
    for m in mesh:
        v, f, c = m[:3]; f = np.asarray(f)
        V.append(v); F.append(f + o); o += len(v)
        C.append(np.broadcast_to(np.asarray(c, float), (len(v), 3)))
        N.append(m[3] if len(m) > 3 and m[3] is not None else normalTitik(v, f))
    V, F, C, N = map(np.concatenate, (V, F, C, N))
    TriangleMesh(adegan, V[F].astype(np.float32))
    keping = []
    for az, el, pusat, lebar in pandangan:
        a, e = np.radians(az), np.radians(el)
        ke = np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])
        ka = np.array([np.cos(a), 0, -np.sin(a)]); at = np.cross(ke, ka)
        jarak = 6.0
        L = np.array(matahari, float) if matahari is not None else -.75 * ka + .75 * np.array([0, 1, 0]) + .45 * ke
        L /= np.linalg.norm(L)
        px = lebar / W; X, Y = np.meshgrid((np.arange(W) + .5 - W / 2) * px, -(np.arange(H) + .5 - H / 2) * px)
        O = np.asarray(pusat, float) + ke * jarak
        d = (X[..., None] * ka + Y[..., None] * at - ke * jarak).reshape(-1, 3); d /= np.linalg.norm(d, axis=1, keepdims=True)
        oo = np.broadcast_to(O, d.shape)
        r = adegan.run(oo.astype(np.float32), d.astype(np.float32), output=1)
        h = r['primID'] >= 0; im = np.ones((len(d), 3)) * np.array([.80, .85, .92])
        pid = r['primID'][h]; u, vv = r['u'][h], r['v'][h]; q = F[pid]
        w = np.stack([1 - u - vv, u, vv], 1)[..., None]
        n = (N[q] * w).sum(1); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        c = (C[q] * w).sum(1); P = O + d[h] * r['tfar'][h][:, None]
        bal = (n * d[h]).sum(1) > 0; n[bal] *= -1
        s = adegan.run((P + n * .002).astype(np.float32), np.broadcast_to(L, P.shape).astype(np.float32), query='OCCLUDED')
        dif = np.maximum(n @ L, 0) * (s < 0 if s.dtype != bool else ~s)
        langit = .5 + .5 * n[:, 1]
        hs = -d[h] + L; hs /= np.linalg.norm(hs, axis=1, keepdims=True)
        sp = np.maximum((n * hs).sum(1), 0) ** 30 * (dif > 0) * .18
        w_ = c * (dif[:, None] * np.array([1.0, .96, .88]) * .95 + (langit[:, None] * np.array([.32, .38, .48]) + (1 - langit[:, None]) * np.array([.30, .32, .36]))) + sp[:, None]
        im[h] = np.clip(w_, 0, 1) ** (1 / 1.9)
        im = im.reshape(H, W, 3).reshape(H // ss, ss, W // ss, ss, 3).mean((1, 3))
        keping.append(im)
    Image.fromarray((np.concatenate(keping, 1) * 255).astype(np.uint8)).save(path)


UMUM = [(0, 8, (0, .92, 0), 1.35), (90, 8, (0, .92, 0), 1.35), (180, 8, (0, .92, 0), 1.35), (35, 12, (0, .92, 0), 1.35)]
