// Lengan perekam di gambarnya sendiri. Badan yang menempel di lensa tidak digambar: karakternya memakai jala 'perekam'
// (kar.aturPerekam), sedangkan bayangannya di salju tetap utuh. Di sini lengannya dijaga masuk dari luar bingkai, dan kepalan yang
// terangkat ke bingkai selama `minta.ada` (kam.tangan dari ikut.js) dijaga di bawah tepinya.
import { Matrix4, Quaternion, Vector3 } from 'three';

// Tiap lengan: titik potong jala (tengah lengan atas, letak kanonik), titik tengah kepalan, siku, pergelangan, dan tulang pemain.glb yang ikut bergeser
// (lengan, hasta, tangan, siku, gelang, tongkat).
export const LENGAN = [{ pangkal: 6, titik: [0.3, 1.365, 0.01], kepal: [0.63, 1.03, 0], siku: [0.395, 1.265, 0.01], gelang: [0.58, 1.08, 0], sisi: 1, tulang: [6, 7, 8, 22, 23, 31] }, { pangkal: 13, titik: [-0.3, 1.365, 0.01], kepal: [-0.63, 1.03, 0], siku: [-0.395, 1.265, 0.01], gelang: [-0.58, 1.08, 0], sisi: -1, tulang: [13, 14, 15, 27, 28, 32] }];
const JARI = 0.11; // m
const _s = new Vector3(), _g = new Vector3(), _h = new Vector3(), _q = new Quaternion(), _p = new Quaternion(), _m = new Matrix4(), _n = new Matrix4();
const letak = new WeakMap(); // kar -> letak dan arah hasta rata-rata kedua lengan di ruang kamera

// Sikap tangan kanan di ruang kamera; kiri = cerminnya. Lengan masuk dari sisi bingkai, telapak menghadap badan, tongkat condong ke belakang luar.
const satuan = (x, y, z) => new Vector3(x, y, z).normalize();
const sikap = (depan, atas) => { // depan: pergelangan -> buku jari, atas: sepanjang gagang; sumbu kanoniknya (1,-1,0)/akar2 dan -Z
  const a = depan.clone().addScaledVector(atas, -depan.dot(atas)).normalize(), n = new Vector3().crossVectors(atas, a), r = Math.SQRT1_2;
  return new Quaternion().setFromRotationMatrix(_m.makeBasis(a.clone().sub(n).multiplyScalar(r), a.clone().add(n).multiplyScalar(-r), atas.clone().negate()));
};
const HASTA = satuan(-0.78, 0.10, -0.62), GAGANG = satuan(-0.30, 0.90, -0.30);
const Q_TANGAN = sikap(HASTA, GAGANG), Q_HASTA = sikap(HASTA, GAGANG.clone().addScaledVector(HASTA, -HASTA.dot(GAGANG)).normalize());
const Q_TONGKAT = new Quaternion().setFromRotationMatrix(_m.makeRotationX(-Math.PI / 2)); // batang ke -Y -> gagang kanonik sepanjang Z
const PUSAT_GAGANG = new Vector3(0.0297, -0.0863, 0); // info.genggam: pusat gagang terhadap pergelangan
const RAMPING = new Vector3(0.8, 1, 0.8); // batang setebal tongkat karbon: dari lensa setengah meter, tongkat karakter terbaca seperti pipa
const halus = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const cermin = (q) => q.set(q.x, -q.y, -q.z, q.w);

// Nomor bagian di pemain.glb: jaket, sarung, tongkat. Di jala perekam, jaketnya tinggal lengan.
const BAGIAN_LENGAN = new Set([0, 3, 11]), terbagi = new WeakMap(); // geometri -> [semua, tanpa lengan]
// Segitiga lengan dan tongkat dipindah ke ujung rentang gambarnya sekali saja, lalu rentangnya dipendekkan. Rentang bayangannya tidak disentuh.
function tampilkanLengan(kar, tampil) {
  const jala = ['sisa', 'badan'].map((n) => kar.objek.getObjectByName(n)?.geometry);
  for (const geo of jala) {
    if (!geo) return;
    if (!terbagi.has(geo)) {
      const isi = geo.index.array, info = geo.attributes._info, n = geo.userData.utama, tetap = [], lengan = [];
      for (let i = 0; i < n; i += 3) (BAGIAN_LENGAN.has(info.getX(isi[i])) ? lengan : tetap).push(isi[i], isi[i + 1], isi[i + 2]);
      // Di luar jala perekam (mode foto) alatnya menyatu dengan badan, jadi 'sisa' tak bertongkat dan badannya dibiarkan utuh.
      if (geo === jala[0] && !lengan.length) return;
      isi.set(tetap.concat(lengan)); geo.index.needsUpdate = true;
      terbagi.set(geo, [n, tetap.length]);
    }
    const n = geo.userData.utama = terbagi.get(geo)[tampil ? 0 : 1];
    geo.setDrawRange(0, n);
  }
  kar.objek.userData.tanpaLengan = !tampil; // kotak layarnya di pasca.js
}

// Lengan perekam selalu masuk dari luar bingkai: bila pangkalnya yang terpotong akan terlihat, seluruh lengan digeser ke tepi terdekat
// (bawah atau sampingnya). Panggil sesudah kar.terapkan() dan kamera.updateMatrixWorld(), tiap kali posenya diterapkan.
export function jagaLengan(kar, kamera, minta = null) {
  if (minta) tampilkanLengan(kar, !minta.tepi);
  if (minta?.tepi) return;
  const m = kar.seragam.uTulang.value, { x: ox, y: oy, z: oz } = kar.objek.position, th = Math.tan(kamera.fov * Math.PI / 360);
  const diKamera = (v, t, [x, y, z]) => {
    const o = t * 12;
    return v.set(ox + m[o] * x + m[o + 1] * y + m[o + 2] * z + m[o + 3], oy + m[o + 4] * x + m[o + 5] * y + m[o + 6] * z + m[o + 7], oz + m[o + 8] * x + m[o + 9] * y + m[o + 10] * z + m[o + 11]).applyMatrix4(kamera.matrixWorldInverse);
  };
  const pindah = (tulang, g) => { for (const t of tulang) { m[t * 12 + 3] += g.x; m[t * 12 + 7] += g.y; m[t * 12 + 11] += g.z; } };
  let rata = letak.get(kar);
  if (minta && !rata) letak.set(kar, rata = { t: minta.t, ki: null, ka: null });
  const f = minta ? 1 - Math.exp(-Math.max(minta.t - rata.t, 0) / 0.7) : 0;
  if (minta) rata.t = minta.t;
  for (const { pangkal, titik, kepal, siku, gelang, sisi, tulang } of LENGAN) {
    diKamera(_s, pangkal, titik);
    const d = -_s.z;
    if (d >= 0.03 && d <= 1.5) { // selain itu di belakang lensa, atau kamera sedang jauh dari badannya
      const turun = _s.y + JARI + d * th, samping = d * th * kamera.aspect + JARI - _s.x * sisi;
      if (turun > 0 && samping > 0) {
        if (turun <= samping) _g.setFromMatrixColumn(kamera.matrixWorld, 1).multiplyScalar(-turun);
        else _g.setFromMatrixColumn(kamera.matrixWorld, 0).multiplyScalar(samping * sisi);
        pindah(tulang, _g);
      }
    }
    if (!minta) continue;
    const n = sisi > 0 ? 'ka' : 'ki', kini = diKamera(_h, tulang[2], kepal), hasta = diKamera(_s, tulang[1], siku).sub(kini).normalize();
    const r = rata[n] ??= { letak: kini.clone(), hasta: hasta.clone() };
    if (r.letak.distanceTo(kini) > 1) { r.letak.copy(kini); r.hasta.copy(hasta); } else { r.letak.lerp(kini, f); r.hasta.lerp(hasta, f); }
    // Letaknya diatur, geraknya dari badan: selisih pose terhadap rata-ratanya (ayunan, tancapan) tetap terlihat, dibatasi supaya tak terlempar ke tengah bingkai.
    const jauh = 0.58;
    // Yang tidak terlihat dibiarkan di pose badannya, supaya bayangannya wajar; yang terangkat ke bingkai dijaga di bawah tepinya.
    const kendali = (minta.ada ?? 0) * halus(-1.7, -1.3, (r.letak.y + 0.1) / (Math.max(0.1 - r.letak.z, 0.05) * th));
    if (kendali < 0.001) continue;
    const x = sisi * (0.66 + (minta.geser?.[n] ?? 0) + 0.2) * jauh * th * kamera.aspect, y = -2.2 * jauh * th;
    const ayun = _s.copy(kini).sub(r.letak);
    ayun.multiplyScalar(Math.min(1, 0.18 / Math.max(ayun.length(), 1e-3)));
    const pusat = _g.set(x, y, -jauh).add(ayun);
    const goyang = _p.setFromUnitVectors(_s.copy(r.hasta).normalize(), hasta.clone()), batas = 0.45 / Math.max(2 * Math.acos(Math.min(1, Math.abs(goyang.w))), 0.45);
    goyang.slerp(_q.identity(), 1 - 0.8 * batas);
    const [naik, serong] = minta.putar?.[n] ?? [0, 0];
    goyang.multiply(_q.setFromAxisAngle(_s.set(0, 0, 1), -sisi * naik)).multiply(_q.setFromAxisAngle(_s.set(0, 1, 0), sisi * serong));
    const pasang = (sumber) => { const q = sumber.clone(); if (sisi < 0) cermin(q); return q.premultiply(goyang).premultiply(kamera.quaternion); };
    const qt = pasang(Q_TANGAN), qh = pasang(Q_HASTA), pergi = pusat.applyMatrix4(kamera.matrixWorld).sub(kar.objek.position);
    const engsel = pergi.sub(_s.set(kepal[0] - gelang[0], kepal[1] - gelang[1], kepal[2] - gelang[2]).applyQuaternion(qt)); // pergelangan
    const tulisBaris = (t, q, poros, letaknya, skala = null) => {
      _m.makeRotationFromQuaternion(q); if (skala) _m.scale(skala);
      _h.set(...poros).applyQuaternion(q);
      _n.set(m[t * 12], m[t * 12 + 1], m[t * 12 + 2], m[t * 12 + 3], m[t * 12 + 4], m[t * 12 + 5], m[t * 12 + 6], m[t * 12 + 7], m[t * 12 + 8], m[t * 12 + 9], m[t * 12 + 10], m[t * 12 + 11], 0, 0, 0, 1);
      const e = _m.elements, l = _n.elements;
      e[12] = letaknya.x - _h.x; e[13] = letaknya.y - _h.y; e[14] = letaknya.z - _h.z;
      for (let b = 0; b < 3; b++) for (let k = 0; k < 4; k++) m[t * 12 + b * 4 + k] = l[k * 4 + b] + (e[k * 4 + b] - l[k * 4 + b]) * kendali;
    };
    tulisBaris(tulang[1], qh, gelang, engsel); tulisBaris(tulang[3], qh, gelang, engsel);
    tulisBaris(tulang[4], qh.clone().slerp(qt, 0.5), gelang, engsel); tulisBaris(tulang[2], qt, gelang, engsel);
    _s.copy(PUSAT_GAGANG); _s.x *= sisi;
    tulisBaris(tulang[5], qt.clone().multiply(Q_TONGKAT), [0, 0, 0], _s.applyQuaternion(qt).add(engsel).clone(), RAMPING);
  }
}
