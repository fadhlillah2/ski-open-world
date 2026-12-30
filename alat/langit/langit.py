"""HDRI -> OLAH/<langit>.png (kurva sqrt(x/(x+1)), baris 0 = kaki langit) dan KELUAR/langit.json (kisi radians 48 x 12 untuk harmonik bola). Pakai: python -I langit.py HDRI OLAH KELUAR"""
import json
import sys
import cv2
import numpy as np

HDRI, OLAH, KELUAR = sys.argv[1:4]
EL_BAWAH = -4.0
langit = {}
for nama, sumber, W, H in (("pagi", "autumn_field", 4096, 1072), ("senja", "rocky_ridge", 4096, 1072),
                           ("mendung", "kloofendal_overcast", 2048, 536), ("salju", "kloofendal_misty_morning", 1024, 268)):
    a = cv2.imread(f"{HDRI}/{sumber}/s.hdr", -1)[..., :3].astype("f4")
    t, w = a.shape[:2]
    terang = a @ np.array([.0722, .7152, .2126], "f4")
    cerah = terang.max() > 50
    ys, xs = np.nonzero(terang > terang.max() * .3)
    el = 90 - (ys.mean() + .5) / t * 180
    az = (xs.mean() + .5) / w * 360 if cerah else 216.
    a = np.roll(a, int(round((180 - az) / 360 * w)), 1)  # matahari ke tengah gambar
    kisi = cv2.resize(np.minimum(a[:t // 2], 40.), (48, 12), interpolation=cv2.INTER_AREA)[..., ::-1]
    b = cv2.resize(a[:int(round((90 - EL_BAWAH) / 180 * t))], (W, H), interpolation=cv2.INTER_AREA)
    del a, terang
    e = np.sqrt(b / (b + 1))
    e = np.clip(e * 255 + (np.random.default_rng(1).random((H, W))[..., None] - .5) * 0.6, 0, 255).round().astype("u1")
    cv2.imwrite(f"{OLAH}/{nama}.png", e[::-1], [cv2.IMWRITE_PNG_COMPRESSION, 1])
    langit[nama] = dict(sumber=sumber, el=round(float(el), 2) if cerah else None, kisi=[round(float(v), 3) for v in kisi.reshape(-1)])
with open(f"{KELUAR}/langit.json", "w") as f:
    json.dump(dict(k=1.0, elBawah=EL_BAWAH, kisiW=48, kisiH=12, langit=langit), f, separators=(",", ":"))
