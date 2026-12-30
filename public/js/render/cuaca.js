// Empat kondisi cahaya dan cuaca, dan peralihan halus di antaranya.
import * as THREE from 'three';
import { uniformBersama as u } from './bersama.js';

const rad = Math.PI / 180;
const ALBEDO = [0.9, 0.915, 0.93];

// Radians dan iradiansi satu satuan dengan HDRI sumber langit. uapJauh: pudarnya gunung di luar petak per meter; kaki: warna langit di cakrawala dan kuatnya. arah.az: derajat kompas; y elevasi dunia (0 = 1600 m dpl).
export const KONDISI = {
  pagi: {
    langit: 'pagi', az: 128, el: 22, matahari: [9.6, 9.15, 8.4], gain: [1.2, 1.12, 1.08], isi: [3.1, 2.65, 2.05], pucat: 0.75,
    udara: [5e-5, 5.4e-5, 5.8e-5], kabut: { rata: 6e-6, lembah: 5e-5, dasar: 60, skala: 160, ragam: 0, warna: [0.62, 0.78, 1.0], pijar: 0.012 },
    uapJauh: 1.3e-4, kaki: [1.65, 1.7, 1.8, 0.65], kakiTinggi: 0.12,
    awan: { kekuatan: 0.35, ambang: 0.56, lembut: 0.12, laju: [0.0012, 0.0004] },
    angin: { az: 290, laju: 2 }, saljuPohon: 0.55, eksposur: 0.25, kompensasi: 1, saljuBaru: 0, saljuTurun: 0, cakram: 1,
  },
  senja: {
    langit: 'senja', az: 232, el: 9, matahari: [6.4, 3.72, 1.55], gain: [1.0, 0.965, 0.98], isi: [1.25, 1.2, 1.1], pucat: 0.22,
    udara: [2.5e-5, 3.2e-5, 4.5e-5], kabut: { rata: 1.2e-5, lembah: 8e-5, dasar: 40, skala: 170, ragam: 0, warna: [0.62, 0.55, 0.62], pijar: 0.05 },
    uapJauh: 2.8e-4, kaki: [1.35, 1.48, 2.5, 0.8], kakiTinggi: 0.45,
    awan: { kekuatan: 0.35, ambang: 0.56, lembut: 0.12, laju: [0.0008, 0.0002] },
    angin: { az: 260, laju: 1.5 }, saljuPohon: 0.5, eksposur: 0.45, kompensasi: 1.12, saljuBaru: 0, saljuTurun: 0, cakram: 1,
  },
  mendung: {
    langit: 'mendung', az: 170, el: 30, matahari: [0.25, 0.25, 0.25], gain: [1.04, 0.95, 0.84], isi: [1, 1, 1], pucat: 0.22,
    udara: [6e-6, 1.1e-5, 2e-5], kabut: { rata: 0.0009, lembah: 0.0016, dasar: 60, skala: 220, ragam: 0.75, warna: [0.965, 0.97, 1.01], pijar: 0.5 },
    uapJauh: 0, kaki: [1, 1, 1, 0], kakiTinggi: 0.2,
    awan: { kekuatan: 0, ambang: 0.5, lembut: 0.2, laju: [0.002, 0.001] },
    angin: { az: 300, laju: 4 }, saljuPohon: 0.7, eksposur: 0.42, kompensasi: 0.75, saljuBaru: 0.2, saljuTurun: 0, cakram: 0,
  },
  salju: {
    langit: 'salju', az: 170, el: 30, matahari: [0.12, 0.12, 0.12], gain: [0.776, 0.73, 0.649], isi: [1, 1, 1], pucat: 0.22,
    udara: [6e-6, 1.1e-5, 2e-5], kabut: { rata: 0.0040, lembah: 0.002, dasar: 60, skala: 300, ragam: 0.5, warna: [0.834, 0.866, 0.893], pijar: 0 },
    uapJauh: 0, kaki: [1, 1, 1, 0], kakiTinggi: 0.2,
    awan: { kekuatan: 0, ambang: 0.5, lembut: 0.2, laju: [0.002, 0.001] },
    angin: { az: 315, laju: 6 }, saljuPohon: 1, eksposur: 0.5, kompensasi: 0.95, saljuBaru: 0.8, saljuTurun: 1, cakram: 0,
  },
};

const campur = (a, b, t) => a + (b - a) * t;
const campur3 = (a, b, t) => a.map((v, i) => campur(v, b[i], t));
const halus = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const arah = (k, keluar) => keluar.set(Math.sin(k.az * rad) * Math.cos(k.el * rad), Math.sin(k.el * rad), -Math.cos(k.az * rad) * Math.cos(k.el * rad));

export function buatCuaca({ langit, cahaya, awal = 'pagi' }) {
  const siap = Object.fromEntries(Object.entries(KONDISI).map(([id, k]) => [id, { ...k, id, azimut: k.az * rad }]));
  const pilih = (id) => {
    if (!Object.hasOwn(siap, id)) throw new Error(`Kondisi tidak dikenal: ${id}`);
    return siap[id];
  };
  let a = pilih(awal);
  let b = a;
  let t = 1;
  let lama = 1;
  let arahKini = null;
  let hitung = 0;
  // Nilai yang dibaca modul lain (salju turun, angin, pasca-proses, pohon) tiap frame; id = pilihan terakhir, tampil = yang sedang terlihat.
  const keadaan = { id: awal, tampil: awal, beralih: false, eksposur: 1, kompensasi: 1, saljuPohon: 0, saljuTurun: 0, angin: new THREE.Vector3() };

  function terapkan() {
    const s = halus(t, 0, 1);
    const terang = a === b ? 1 : Math.max(1 - halus(t, 0, 0.42), halus(t, 0.58, 1));
    const tutup = a === b ? 0 : (1 - terang) * 0.85;
    const sumber = t < 0.5 ? a : b;
    // Arah matahari berganti saat ia tertutup awan, jadi bayangan tidak menyapu.
    if (arahKini !== sumber) {
      arahKini = sumber;
      arah(sumber, u.skiArahMatahari.value);
      cahaya?.segarkan();
    }
    u.skiWarnaMatahari.value.setRGB(...sumber.matahari.map((v) => v * terang), THREE.LinearSRGBColorSpace);
    langit.atur(a, b, halus(t, 0.25, 0.75), tutup, u.skiArahMatahari.value, sumber.cakram * terang);
    const sh = u.skiSH.value;
    // Foto langit tak memuat lereng bersalju terang di sekeliling, yang di gunung ikut mengisi bayangan.
    const isi = campur3(a.isi, b.isi, s);
    for (let i = 0; i < 27; i++) sh[i] *= isi[i % 3];
    // Iradiansi langit pada bidang datar, untuk pantulan salju.
    const datar = [0, 1, 2].map((c) => sh[c] * 0.886227 + sh[3 + c] * 1.023328 - sh[18 + c] * 0.247708 - sh[24 + c] * 0.429043);
    // Awan tebal mencampur warna: terangnya berbeda per arah, ronanya sama dengan yang jatuh di bidang datar.
    const rata = 1 - campur(a.cakram, b.cakram, s);
    for (let i = 0; i < 27; i += 3) {
      const terangnya = (sh[i] / datar[0] + sh[i + 1] / datar[1] + sh[i + 2] / datar[2]) / 3;
      for (let c = 0; c < 3; c++) sh[i + c] = campur(sh[i + c], terangnya * datar[c], rata);
    }
    const naik = u.skiArahMatahari.value.y;
    const w = u.skiWarnaMatahari.value.toArray();
    u.skiPantulSalju.value.setRGB(...datar.map((e, c) => ALBEDO[c] * (e + w[c] * naik * 0.8)), THREE.LinearSRGBColorSpace);
    const ka = a.kabut;
    const kb = b.kabut;
    u.skiUdara.value.set(...campur3(a.udara, b.udara, s), campur(a.uapJauh, b.uapJauh, s));
    // Kerapatan dicampur secara logaritmik supaya kabut menebal merata, bukan mendadak.
    const log = (x, y) => Math.exp(campur(Math.log(Math.max(x, 1e-7)), Math.log(Math.max(y, 1e-7)), s));
    u.skiKabutP.value.set(log(ka.rata, kb.rata), log(ka.lembah, kb.lembah), campur(ka.dasar, kb.dasar, s), campur(ka.skala, kb.skala, s));
    u.skiKabutQ.value.set(campur(ka.ragam, kb.ragam, s), 1 / 700, campur(ka.pijar, kb.pijar, s), 0);
    u.skiKabutWarna.value.setRGB(...campur3(ka.warna, kb.warna, s), THREE.LinearSRGBColorSpace);
    u.skiAwan.value.w = campur(a.awan.kekuatan, b.awan.kekuatan, s);
    u.skiAwanB.value.set(campur(a.awan.ambang, b.awan.ambang, s), campur(a.awan.lembut, b.awan.lembut, s));
    u.skiSaljuBaru.value = campur(a.saljuBaru, b.saljuBaru, s);
    keadaan.eksposur = campur(a.eksposur, b.eksposur, s);
    keadaan.kompensasi = campur(a.kompensasi, b.kompensasi, s);
    keadaan.saljuPohon = campur(a.saljuPohon, b.saljuPohon, s);
    keadaan.saljuTurun = campur(a.saljuTurun, b.saljuTurun, s);
    const laju = campur(a.angin.laju, b.angin.laju, s);
    const az = campur(a.angin.az, b.angin.az, s) * rad;
    // az angin = arah datangnya, jadi vektor gerak berlawanan.
    keadaan.angin.set(-Math.sin(az) * laju, 0, Math.cos(az) * laju);
    keadaan.tampil = sumber.id;
    keadaan.beralih = a !== b;
  }
  terapkan();

  return {
    keadaan,
    // Di tengah peralihan yang tampil tidak berubah: kembali ke asalnya berbalik arah, pilihan lain menyusul sesudah peralihan ini sampai.
    ganti(id, detik = 6) {
      const tujuan = pilih(id);
      keadaan.id = id;
      lama = detik;
      if (!(detik > 0)) { a = b = tujuan; t = 1; }
      else if (a === b) { b = tujuan; t = a === b ? 1 : 0; }
      else if (a === tujuan) { [a, b] = [b, a]; t = 1 - t; }
      terapkan();
    },
    perbarui(dt) {
      u.skiWaktu.value += dt;
      const w = b.awan.laju;
      u.skiAwan.value.x += w[0] * dt;
      u.skiAwan.value.y += w[1] * dt;
      if (a === b) return;
      t = Math.min(1, t + dt / lama);
      if (t === 1) {
        a = b;
        b = siap[keadaan.id];
        if (a !== b) t = 0;
      }
      hitung++;
      terapkan();
      // Kubus langit cukup beberapa kali per detik selama peralihan.
      if (t < 1 && hitung % 4) langit.perluKubus = false;
    },
  };
}
