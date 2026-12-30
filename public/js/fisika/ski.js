// Fisika pemain ski. Massa di pusat massa (com), dua ski sebagai penyangga di salju.
// Jarak com terhadap ski (condong ke samping, tinggi) adalah keadaan yang bergerak; gaya
// samping pada tubuh selalu searah tungkai, jadi tubuh harus condong dulu sebelum lintasan
// berbelok dan ski harus melintas di bawah tubuh saat ganti tepi.
import {
  jepit, halus, campur, dot, panjang, setel, salin, tambah, silang, satuan, bungkus,
  qKali, qSatuan, qPutar, qBalik, qSumbu, qBasis, qArah, qSlerp, derau, buatAcak,
} from './mat.js';

export const G = 9.81;
const RHO = 1.1; // udara di ±2000 m
const RAD = Math.PI / 180;
const LANGKAH = 1 / 240;
const TUNGKAI_MAKS = 1.0; // com ke salju dengan tungkai hampir lurus
const TUNGKAI_MIN = 0.44;
const LAMA_LUNCUR = 1.15; // satu siklus langkah luncur, dua langkah
const PANJANG_SKI = 1.72;
const TANAH_KOSONG = { giling: 1, bubuk: 0, gundukan: 0, es: 0, batu: 0, hutan: 0, arahGiling: 0, jalur: 0 };

export const MASUKAN_KOSONG = {
  belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null,
};
export const GRAB = ['mute', 'safety', 'japan', 'tail', 'nose', 'truckdriver'];

// Jari-jari belok ski yang melengkung penuh di atas tepinya (Howe): R = Rsc * cos(tepi).
export const radiusCarving = (tepi, radiusSki = 16) => radiusSki * Math.cos(tepi);

export function buatSki({ medan, tubuh = {} }) {
  const T = {
    massa: 86, kemahiran: 0.9, lebar: 0.27, sikap: 0.5, agresif: 0.6, radius: 16, benih: 1,
    pemaaf: 0.5, ...tubuh,
  };

  const C = [0, 0, 0], V = [0, 0, 0], F = [0, 0, 0], VF = [0, 0, 0];
  const n = [0, 1, 0], f = [0, 0, -1], r = [1, 0, 0];
  const t = [0, 0, -1], l = [1, 0, 0];
  const a1 = [0, 0, 0], a2 = [0, 0, 0], a3 = [0, 0, 0], a4 = [0, 0, 0];
  const q4 = [0, 0, 0, 1], q5 = [0, 0, 0, 1];
  const Q = [0, 0, 0, 1], LS = [0, 0, 0], W = [0, 0, 0], inersia = [12, 2.2, 11];
  const tanah = { ...TANAH_KOSONG };

  const s = {
    arah: 0, arahLaju: 0, dArah: 0,
    q: 0, dq: 0, ddq: 0, p: 0, dp: 0, hn: 0.9, dhn: 0, hRef: 0.9, dhRef: 0, ayun: 0, redam: 0,
    alfa: 0, dalfa: 0, tepi: 0, dtepi: 0, S: 0, Nm: G, tekan: 1, mundur: false, waktuMundur: 0,
    niat: 0, kejut: 0, belokLama: 0, lajuBelok: 0, tahan: 0, arahNiat: 0, pendek: 0, waktuBalik: 9, sisiTerakhir: 0, sisi: 0,
    bajak: 0, bukaBajak: 0, modeRem: null, sisiRem: 1, jongkok: 0,
    tekanLompat: 0, dorongLompat: 0, kuatLompat: 0,
    udara: null, jatuh: null, rail: null, tumpang: null,
    siklus: null, faseSiklus: 0, kuatSiklus: 0, wSkating: 0, daki: 0, lamaSisi: 0, rataSisi: 1.2, nomorSisi: 0, renggang: 1, puncakS: 0, sejakDarat: 9,
    waktu: 0, jarak: 0, aMaks: 1, bebanLuar: 0.5, tumbuk: 0, geser: 0, tenggelam: 0, lengkung: 0,
    lajuSalju: 0,
  };

  const kakiKosong = () => ({
    pos: [0, 0, 0], quat: [0, 0, 0, 1], tepi: 0, beban: 0.5, selip: 0, kontak: true,
    laju: 0, arah: 0, tenggelam: 0, getar: 0,
  });
  const keadaan = {
    pos: F, com: C, kec: V, arah: 0, arahLaju: 0, laju: 0, normal: n, diUdara: false, jatuh: false,
    faseJatuh: null, kemajuanJatuh: 0, g: 1, condong: 0, tepi: 0, tekuk: 0.4, tinggiCom: 0.9,
    mode: 'diam', mundur: false, menumpang: null, badan: Q, siklus: null, bajak: 0, rem: 0, jongkok: 0,
    selip: 0, geser: 0, radius: Infinity, niat: 0, aMaks: 1, sisi: 0, waktuBalik: 9, pendek: 0, lamaSisi: 0, rataSisi: 1.2,
    udara: null, tanah, massa: T.massa, waktu: 0, jarak: 0, kejadian: [],
    ski: { ki: kakiKosong(), ka: kakiKosong() },
    lompatTekan: 0,
  };

  const tinggi = (x, z) => medan.tinggi(x, z);
  let titipan = []; // kejadian di luar langkah(), terbaca di langkah berikutnya
  const catat = (jenis, data) => keadaan.kejadian.push({ jenis, ...data });

  // Ski kaku: di bibir yang putus mendadak ia tetap searah permukaan di belakangnya, tidak menukik.
  function kemiringanSki(yd, y0, yb, a) {
    const putus = halus(0.1, 0.26, 2 * y0 - yd - yb);
    return campur((yd - yb) / (2 * a), (y0 - yb) / a, putus);
  }

  // ---- medan di bawah ski ----
  // Ski menjembatani cekungan dan bertumpu di punggungan, jadi tinggi dan kemiringannya
  // dirata-rata sepanjang ski, bukan diambil di satu titik.
  function sampelMedan(x, z, h) {
    const sx = -Math.sin(s.arah), sz = -Math.cos(s.arah);
    const a = 0.62, b = 0.42;
    const y0 = tinggi(x, z);
    const yd = tinggi(x + sx * a, z + sz * a), yb = tinggi(x - sx * a, z - sz * a);
    const yka = tinggi(x - sz * b, z + sx * b), yki = tinggi(x + sz * b, z - sx * b);
    const bibir = cariBibir(x, z, y0);
    // Ujung ski yang sudah lewat bibir menggantung di udara: ski tetap searah tanjakannya.
    const md = bibir ? (y0 - yb) / a : kemiringanSki(yd, y0, yb, a), ml = (yka - yki) / (2 * b);
    // gradien (gx, gz) dari turunan sepanjang depan dan kanan
    const gx = md * sx + ml * -sz, gz = md * sz + ml * sx;
    setel(a1, -gx, 1, -gz);
    satuan(a1);
    const k = h ? 1 - Math.exp(-h / 0.03) : 1;
    tambah(n, n, [a1[0] - n[0], a1[1] - n[1], a1[2] - n[2]], k);
    satuan(n);
    const y = Math.max(y0, 0.5 * y0 + 0.25 * (yd + yb));
    // gundukan relatif terhadap garis halus sebelum dan sesudahnya
    const j = 2.0;
    // Mata membaca gundukan lebih dulu: lutut mulai menekuk sebelum puncaknya sampai di bawah kaki.
    const d = Math.min(1.6, s.lajuSalju * 0.13), xd = x + t[0] * d, zd = z + t[2] * d;
    s.gundukan = tinggi(xd, zd) - 0.5 * (tinggi(xd + t[0] * j, zd + t[2] * j) + tinggi(xd - t[0] * j, zd - t[2] * j));
    if (bibir) s.gundukan = 0; // di bibir tungkai ditahan supaya melontar, tidak menyerapnya seperti gundukan
    return bibir ? y0 : y;
  }
  // Bibir lompatan: tanjakan panjang yang patah tajam dalam 1,8 m di depan. Gundukan mogul, gelombang piste,
  // dan landasan rel membulat atau tanjakannya terlalu pendek, jadi tetap diserap lutut.
  function cariBibir(x, z, y0) {
    if (s.lajuSalju < 4 || tanah.gundukan > 0.2 || (!s.bibir && s.gundukan < 0.1)) return (s.bibir = 0);
    const di = (d) => tinggi(x + t[0] * d, z + t[2] * d);
    if (y0 - di(-2) < 0.3) return (s.bibir = 0);
    let a = di(-0.6), b = di(-0.3), c = y0;
    const lewat = 2 * b - a - c > 0.025; // kaki sudah melewati titik patahnya
    for (let d = 0.3; d < 1.9; d += 0.3) {
      const e = di(d);
      if (b - a > 0.045 && 3 * b - 2 * a - e > 0.13) return (s.bibir = lewat ? 2 : 1);
      a = b; b = c; c = e;
    }
    return (s.bibir = 0);
  }
  function basis() {
    setel(a2, -Math.sin(s.arah), 0, -Math.cos(s.arah));
    tambah(f, a2, n, -dot(a2, n));
    satuan(f);
    silang(r, f, n);
  }

  // ---- niat ----
  // Tombol digital diperlakukan seperti orang: miring dulu separuh, lalu mendalam bila ditahan.
  function bacaNiat(m, h) {
    // Tombol atau stik yang sedang melesat ke satu sisi sudah jelas maunya: dibaca sedikit ke depan.
    const mentah = jepit(m.belok || 0, -1, 1), x = mentah * s.lajuBelok > 0 ? jepit(mentah + 0.05 * s.lajuBelok, -1, 1) : mentah;
    const sg = Math.abs(x) < 0.04 ? 0 : Math.sign(x);
    if (sg !== s.arahNiat) {
      if (sg && sg !== s.sisiTerakhir) {
        if (s.sisiTerakhir) s.pendek = campur(s.pendek, 1 - halus(0.7, 1.7, s.waktuBalik), 0.65);
        s.waktuBalik = 0;
      }
      if (sg) s.sisiTerakhir = sg;
      s.arahNiat = sg;
      s.tahan = 0;
    }
    s.tahan += h;
    s.waktuBalik += h;
    s.sejakDarat += h;
    if (s.waktuBalik > 2) s.pendek *= Math.exp(-h / 0.8);
    const dalam = 0.74 + 0.26 * halus(0.3, campur(1.1, 1.3, tanah.gundukan), s.tahan);
    const sasaran = x * (Math.abs(x) > 0.92 ? dalam : 1);
    // Perintah mendadak dibalas dengan refleks: lutut, pergelangan, dan pinggul bergerak lebih cepat sekejap.
    s.kejut = Math.max(s.kejut * Math.exp(-h / 0.3), sg ? halus(0.35, 0.9, Math.abs(sasaran - s.niat)) : 0);
    const tau = sg === 0 ? 0.2 : Math.sign(s.niat) !== sg ? 0.045 : 0.1;
    s.niat += (sasaran - s.niat) * (1 - Math.exp(-h / tau));
    // Selagi melangkah atau mendorong tongkat orang tetap setengah tegak; jongkok menunggu dorongannya selesai.
    s.jongkok += ((m.tekuk || 0) * (1 - s.kuatSiklus) - s.jongkok) * (1 - Math.exp(-h / (s.siklus ? 0.3 : 0.16)));
  }

  function cengkeram(tepi) {
    // Ski memegang selama gaya jatuh di dalam sudut tepinya; delta = bantuan/kehilangan dari salju.
    const delta = (6 * tanah.giling + 5 * tanah.bubuk - 15 * tanah.es + 2) * RAD;
    const batas = 1.75 - 1.05 * tanah.es - 0.35 * tanah.bubuk - 0.2 * tanah.gundukan;
    return jepit(Math.tan(jepit(Math.abs(tepi) + delta, 0.03, 1.2)), 0.05, batas);
  }
  const radiusLuncur = (a, v) => v * v / Math.max(0.5, Math.abs(a));
  // Di lereng curam tepi yang dilintangkan menggali lebih dalam; tanpa itu tak ada yang bisa berdiri di atas 32 derajat.
  const gesekSeret = () => 0.62 - 0.27 * tanah.es + 0.12 * tanah.bubuk + 0.55 * halus(0.45, 1, Math.hypot(n[0], n[2]) / n[1]);

  // ---- langkah di salju ----
  function langkahSalju(h, m) {
    const y = sampelMedan(F[0], F[2], h);
    basis();
    if (s.bibir > 1 && s.sejakDarat > 0.1) return mulaiUdara(m);
    const vn = dot(V, n);
    tambah(a3, V, n, -vn);
    const v = panjang(a3);
    const arahSki = s.mundur ? -1 : 1;
    // Pada kelajuan rendah arah laju belum bermakna, pakai arah ski.
    tambah(t, a3, f, arahSki * 0.6 * (1 - halus(0.3, 2, v)));
    satuan(t);
    silang(l, t, n);

    // Posisi ski dari com dan simpangan
    const fx = C[0] - s.q * r[0] - s.p * f[0] - s.hn * n[0];
    const fz = C[2] - s.q * r[2] - s.p * f[2] - s.hn * n[2];
    setel(a4, fx, tinggiSalju(fx, fz, y), fz);
    VF[0] = (a4[0] - F[0]) / h; VF[1] = (a4[1] - F[1]) / h; VF[2] = (a4[2] - F[2]) / h;
    salin(F, a4);
    tambah(a4, C, F, -1);
    const hnBaru = dot(a4, n);
    const dhn = (hnBaru - s.hn) / h;
    // Salju menjauh lebih cepat daripada kaki bisa mengejar (bibir kicker) dan tetap jauh sesaat lagi: lepas landas.
    if (dhn > 4.2 && v > 4) {
      const p = 0.12, jauh = F[1] - dhn * h * -n[1] + V[1] * p - 0.5 * G * p * p - tinggi(F[0] + V[0] * p, F[2] + V[2] * p);
      if (jauh > 0.12) {
        tambah(F, C, n, -s.hn); tambah(F, F, r, -s.q); tambah(F, F, f, -s.p);
        return mulaiUdara(m);
      }
    }
    s.dhn += (dhn - s.dhn) * 0.6;
    s.hn = hnBaru;

    const gn = G * n[1];
    const gl = -G * l[1];
    const niat = s.niat;
    const kaku = 1 - T.kemahiran;

    // ---- mode mengerem ----
    const rem = m.rem || 0;
    if (rem > 0.05 && !s.modeRem) {
      // Bajak salju milik pemula; pemain mahir hanya memakainya saat hampir berhenti.
      const pelan = T.kemahiran < 0.35 || v < campur(7, 2.5, halus(0.5, 0.8, T.kemahiran));
      s.modeRem = pelan && Math.abs(niat) < 0.35 ? 'bajak' : 'seret';
      if (s.modeRem === 'seret') s.sisiRem = Math.abs(niat) > 0.12 ? Math.sign(niat) : (Math.sign(Math.abs(s.S) > 0.05 ? s.S : s.sisiTerakhir) || 1);
    } else if (rem <= 0.05) s.modeRem = null;
    // Bajak yang kalah oleh lereng curam: siapa pun yang bisa sejajar melintangkan skinya.
    else if (s.modeRem === 'bajak' && T.kemahiran >= 0.35 && rem > 0.5 && v > 8) {
      s.modeRem = 'seret';
      s.sisiRem = Math.sign(Math.abs(niat) > 0.12 ? niat : s.S || s.sisiTerakhir) || 1;
    }
    if (s.modeRem === 'seret' && Math.abs(niat) > 0.3 && Math.sign(niat) !== s.sisiRem && rem < 0.8) s.sisiRem = Math.sign(niat);
    const bajakAlami = 0.34 * (1 - halus(0.18, 0.42, T.kemahiran)); // pemula tak pernah sepenuhnya sejajar
    const bajakSasar = s.modeRem === 'bajak' ? 0.25 + 0.75 * rem : bajakAlami * halus(0.8, 2, v) * (1 - s.kuatSiklus);
    s.bajak += (bajakSasar - s.bajak) * (1 - Math.exp(-h / 0.22));
    if (s.bajak < 0.002) s.bajak = 0;
    // Yang sudah berdiri diam merapatkan skinya lagi; bajaknya terbuka begitu ia mulai bergerak.
    s.bukaBajak += (halus(0.08, 0.5, v) - s.bukaBajak) * (1 - Math.exp(-h / 0.25));

    // ---- lintasan yang diminta ----
    const rMin = campur(8.5, 5.2, s.pendek) - 3 * halus(6, 2, v);
    const tanMaks = (0.38 + 0.6 * T.kemahiran + 0.14 * T.agresif) * campur(1, 0.9, tanah.gundukan) * (1 - 0.65 * s.bajak) * (1 - 0.45 * s.jongkok)
      // Di laju sedang orang berbelok santai; condong penuh datang bersama laju, lebih dini bila memang diminta penuh.
      // Tombol yang ditahan jenuh di sudut carving rekreasi: ±38 derajat pada 38 km/jam, ±44 pada 50 km/jam.
      * campur(campur(0.62, 1, halus(8, 19, v)), campur(1, campur(0.62, 1, halus(6, 17, v)), halus(0.5, 0.85, T.kemahiran)), halus(0.62, 0.85, Math.abs(niat)));
    const aMaks = Math.min(v * v / rMin, G * tanMaks);
    s.aMaks = aMaks;
    // Tak ada orang yang menahan condong persis sama: tekanan naik turun sedikit sepanjang belokan.
    let aMinta = niat * aMaks * (1 + (0.1 - 0.03 * T.kemahiran) * derau(s.waktu * 0.75, T.benih + 90));
    let tanL = (aMinta - gl) / gn;
    // Condong mendekati batas rekreasi melunak: puncak sekitar 45-50 derajat; hanya pembalap yang rebah lebih dalam.
    const lebihS = Math.abs(tanL) - 0.6, ruang = campur(campur(0.36, 0.28, tanah.gundukan), 0.7, halus(0.75, 0.9, T.agresif));
    if (lebihS > 0) {
      tanL = Math.sign(tanL) * (0.6 + ruang * (1 - Math.exp(-lebihS / ruang)));
      aMinta = gl + gn * tanL;
    }

    // ---- sudut serang ski terhadap arah laju ----
    const tepiMaks = Math.min(68 * RAD, Math.atan(Math.abs(s.S)) + (14 + 11 * T.kemahiran) * RAD);
    const lengkungPerlu = v > 1 ? Math.abs(aMinta) / (v * v) : 0;
    const lengkungCarve = 1 / radiusCarving(tepiMaks, T.radius);
    let alfaSasar = Math.sign(niat || s.S) * halus(0.03, 0.3, Math.abs(niat)) * (
      (1.5 + 8 * kaku + 9 * s.pendek * (1 - 0.4 * T.kemahiran) + 24 * kaku * kaku * Math.exp(-s.lamaSisi / 0.8)) * RAD
      + jepit(lengkungPerlu / lengkungCarve - 1, 0, 0.9) * 15 * RAD
      // Tepi yang menggigit penuh akan membelok lebih tajam daripada yang diminta: ekor ski dibiarkan menyeret.
      + jepit(radiusLuncur(aMinta, v) / radiusCarving(Math.abs(s.tepi), T.radius) - 1, 0, 1) * 8 * RAD
      + (1 - halus(3, 8, v)) * 3 * RAD);
    // Awal belokan yang diminta mendadak: ujung ski diputar sedikit ke dalam sebelum tepinya memegang.
    alfaSasar += Math.sign(niat) * 7 * RAD * s.kejut * halus(0.1, 0.5, Math.abs(niat)) * halus(0.5, 0.1, Math.abs(s.S)) * halus(2, 5, v);
    alfaSasar *= 1 - 0.85 * halus(0, 0.3, s.bajak);
    // Di punggung gundukan ski nyaris melayang: orang tidak memutarnya melintang di sana, tapi sesudah menekan salju lagi.
    s.tekan += (s.Nm / G - s.tekan) * (1 - Math.exp(-h / 0.05));
    let remSeret = 0;
    if (s.modeRem === 'seret') {
      remSeret = halus(0.5, 2.5, v) * rem * campur(1, halus(0.05, 0.45, s.tekan), tanah.gundukan);
      alfaSasar = campur(alfaSasar, s.sisiRem * (78 + 7 * derau(s.waktu * 1.1, T.benih + 91)) * RAD * Math.pow(rem, 0.8), halus(0, 0.25, remSeret));
      if (v < 2.5) alfaSasar = s.sisiRem * 80 * RAD * rem;
    }
    const wA = 9 + 8 * s.kejut;
    s.dalfa += (wA * wA * (alfaSasar - s.alfa) - 2 * wA * s.dalfa) * h;
    s.dalfa = jepit(s.dalfa, -4.5, 4.5);
    s.alfa += s.dalfa * h;
    s.alfa = jepit(s.alfa, -1.45, 1.45);

    // Sudut serang yang sebenarnya, dari arah ski dan arah laju (dipakai gesekan).
    const vr = dot(V, r), vf = dot(V, f) * arahSki;
    const geser = v > 0.4 ? Math.atan2(-vr, Math.max(vf, 1e-3)) : 0;
    const sinGeser = v > 0.4 ? jepit(-vr / v, -1, 1) : 0;
    s.geser = geser;

    // ---- condong yang dibutuhkan ----
    const kr = dot(l, r);
    let sRef = tanL * (Math.abs(kr) > 0.35 ? 1 / kr : kr / 0.1225);
    const muSeret = gesekSeret();
    if (remSeret > 0.01) {
      const sRem = Math.sign(sinGeser || s.sisiRem) * muSeret * Math.pow(Math.abs(sinGeser), 0.7) * campur(0.6, 1, rem);
      sRef = campur(sRef, sRem + (tanL * kr) * 0.5 * Math.abs(kr), halus(0.15, 0.7, Math.abs(sinGeser)) * halus(0, 0.3, remSeret));
    }
    const tahanMaks = tanMaks * 1.08;
    sRef = jepit(sRef, -tahanMaks, tahanMaks);
    // Titik tekan bergeser ke ski luar.
    const setengah = T.lebar / 2;
    const bagiLuar = 0.5 + (campur(0.33, 0.23, T.kemahiran) - 0.1 * s.pendek - 0.13 * tanah.bubuk) * Math.tanh(Math.abs(s.S) * 3)
      + 0.25 * s.bajak * Math.abs(niat);
    s.bebanLuar = bagiLuar;
    // Yang bereaksi cepat menekan ski luar lebih dulu; badan menyusul rebah.
    const cop = campur(-Math.sign(s.S) * setengah * (2 * bagiLuar - 1), -niat * setengah * 0.9, s.kejut * halus(0.45, 0.15, Math.abs(s.S)));

    // Batas gigit: bila tubuh condong lebih dari yang bisa ditahan tepi, ski lari keluar.
    const pegang = cengkeram(s.tepi);
    const sTubuh = (s.q - cop) / s.hn;
    let S = jepit(sTubuh, -pegang, pegang);
    const lepas = Math.abs(sTubuh) - pegang;
    if (lepas > 0) {
      sRef = Math.sign(sRef) * Math.min(Math.abs(sRef), pegang * 0.96);
      s.alfa += Math.sign(sTubuh) * jepit(lepas, 0, 0.6) * 5 * h * halus(2, 6, v);
      s.tergelincir = Math.min(1, (s.tergelincir || 0) + h * 4);
    } else s.tergelincir = Math.max(0, (s.tergelincir || 0) - h * 3);

    // ---- gerak condong: pendulum terkendali dengan laju dan percepatan manusia ----
    const refleks = s.kejut * halus(0.4, 0.12, s.S * Math.sign(niat)); // hanya untuk memulai; rebah selanjutnya dengan tempo biasa
    const cepat = campur(4.2, 6.1, T.kemahiran) + 0.7 * s.pendek + 0.7 * T.agresif + 2.6 * refleks;
    const qRef = jepit(s.hn * sRef + cop, -0.86 * TUNGKAI_MAKS, 0.86 * TUNGKAI_MAKS);
    let dd = cepat * cepat * (qRef - s.q) - 2 * 0.92 * cepat * s.dq;
    const ddMaks = 18 + 20 * refleks, dqMaks = 2.1 + 0.8 * refleks;
    dd = jepit(dd, -ddMaks, ddMaks);
    s.ddq += (dd - s.ddq) * (1 - Math.exp(-h / (0.045 - 0.025 * refleks)));
    s.dq = jepit(s.dq + s.ddq * h, -dqMaks, dqMaks);
    s.q += s.dq * h;
    // Tungkai tak bisa lebih panjang dari lurus: rebah menunggu badan turun.
    const qMaks = Math.sqrt(Math.max(0.0025, 0.975 * 0.975 - s.hn * s.hn));
    if (Math.abs(s.q) > qMaks) {
      s.q += (Math.sign(s.q) * qMaks - s.q) * (1 - Math.exp(-h / 0.03));
      if (s.q * s.dq > 0) s.dq *= Math.exp(-h / 0.03);
    }
    // Depan-belakang: com sedikit di depan tengah ski, mundur saat pengereman keras.
    const pRef = 0.02;
    s.dp += (30 * (pRef - s.p) - 9 * s.dp) * h;
    s.p += s.dp * h;

    // ---- tungkai ----
    // Fase belokan diukur terhadap puncak condongnya sendiri, supaya belokan ringan pun naik-turun badannya.
    s.puncakS = Math.max(Math.abs(s.S), s.puncakS * Math.exp(-h / 1.1));
    const bagian = Math.abs(s.S) / jepit(s.puncakS, 0.14, 0.55), besar = halus(0.05, 0.4, s.puncakS);
    // Begitu niat berbalik badan langsung bangkit: paling pendek di akhir belokan, tegak saat ski rata.
    const bangkit = halus(0.05, 0.5, -niat * Math.sign(s.S)) * halus(0.8, 0.35, Math.abs(s.S)) * halus(0.4, 0.9, T.kemahiran);
    const fasePeralihan = Math.max(bangkit, 1 - halus(0.12, 0.6, bagian));
    let L = campur(0.905, 0.935, T.sikap) + 0.035 * kaku
      // Tungkai luar hampir lurus di puncak belokan.
      + 0.012 * besar * (1 - fasePeralihan) * halus(0.5, 0.85, T.kemahiran) * halus(0.95, 0.6, Math.abs(s.S))
      // Pemain sedang di belokan panjang berdiri lebih tegak (rekaman: lutut 140-174 derajat).
      + 0.045 * (1 - halus(0.55, 0.85, T.kemahiran)) * (1 - 0.5 * s.pendek) * (1 - s.bajak)
      // Bangkit melewati pergantian tepi; pemain agresif di belokan pendek menarik kaki dan tetap rendah.
      + fasePeralihan * (campur(0.07, 0.055 - 0.08 * s.pendek * T.agresif * halus(14, 20, v), T.kemahiran) - 0.07 * tanah.gundukan) * halus(3, 8, v)
      // Turun di akhir belokan, saat badan mulai dilepas ke belokan berikutnya.
      // Di rekaman pemain mahir paha hampir mendatar di akhir belokan pendek, lalu berdiri penuh saat ganti tepi.
      - campur(0.025 + 0.035 * s.pendek, 0.055 + 0.06 * s.pendek, tanah.gundukan) * (1 - bangkit) * halus(0.4, 0.9, T.kemahiran) * jepit(1.1 * s.lamaSisi / s.rataSisi - 0.15, 0, 1.15) * besar * halus(0.3, 0.8, bagian) * halus(4, 8, v)
      - 0.01 * halus(0.5, 2.2, s.lamaSisi) * (1 - fasePeralihan)
      - 0.22 * s.jongkok * (1 - 0.6 * Math.min(1, Math.abs(s.S)))
      + 0.05 * (1 - halus(0.2, 2, v)) - 0.05 * s.bajak - 0.07 * tanah.gundukan - 0.075 * remSeret * halus(1.5, 12, v)
      + 0.018 * derau(s.waktu * 0.35, T.benih + 92) * halus(2, 6, v)
      // Meluncur lurus cepat: lutut lentur siap meredam, bukan berdiri terkunci.
      - campur(0.03, 0.115, tanah.gundukan) * (1 - halus(0.03, 0.14, s.puncakS)) * halus(5, 11, v) * halus(0.4, 0.8, T.kemahiran) * (1 - s.jongkok);
    if (s.bibir) L = Math.max(L, 0.92); // orang berdiri menahan kompresi tanjakan supaya bibirnya melontar
    if (m.lompat) s.tekanLompat += h;
    else if (s.tekanLompat > 0) {
      s.kuatLompat = 0.55 + 0.45 * halus(0.05, 0.32, s.tekanLompat);
      s.dorongLompat = 0.32;
      s.tekanLompat = 0;
    }
    const siap = halus(0, 0.24, s.tekanLompat);
    L = campur(L, 0.68, siap);
    L -= jepit(s.gundukan, -0.2, 0.3) * 0.95 * halus(0.8, 3, v) * (0.4 + 0.6 * T.kemahiran);
    L = jepit(L, TUNGKAI_MIN + 0.08, 0.965);
    const hRef = Math.sqrt(Math.max(0.09, L * L - s.q * s.q));
    // Percepatan naik-turun dibatasi: orang meredam lintasan badannya, bukan mengikuti busur kaku tungkai.
    const wH = siap > 0 ? 16 : 13;
    const ddh = jepit(wH * wH * (hRef - s.hRef) - 1.8 * wH * s.dhRef, -5.5, 6.5 + 4 * bangkit * (1 - tanah.gundukan) + s.redam);
    s.redam *= Math.exp(-h / 0.35);
    s.dhRef += ddh * h;
    s.hRef += s.dhRef * h;
    let Nm;
    if (s.dorongLompat > 0) {
      s.dorongLompat -= h;
      Nm = gn + 13.5 * s.kuatLompat * (0.8 + 0.2 * T.kemahiran);
    } else {
      const e = s.hRef - s.hn;
      const k = 85 + 260 * Math.max(0, e - 0.12);
      const lentur = 1 - 0.5 * tanah.gundukan * T.kemahiran; // di mogul tungkai dilemaskan
      Nm = gn + ddh + (k * e - 16 * (s.dhn - s.dhRef)) * lentur;
    }
    const hMin = Math.max(0.3, Math.sqrt(Math.max(0, 0.27 - s.q * s.q)));
    if (s.hn < hMin) {
      const hentak = -Math.min(0, vn - dot(VF, n));
      if (hentak > 3.1 + 3.7 * T.pemaaf) return jatuhkan('hentakan', { hentak });
      Nm += (hMin - s.hn) * 1500 + Math.max(0, -s.dhn) * 30;
    }
    // Tungkai yang hampir habis tertekuk mengeras; otot dan paha yang bertemu betis menahan sisanya.
    const sisaTekuk = halus(0.72, 0.54, Math.hypot(s.q, s.hn));
    if (s.dhn < 0) Nm += 45 * sisaTekuk * -s.dhn;
    Nm = jepit(Nm, 0, (4.9 + 4.6 * sisaTekuk) * G);
    // Daya tungkai manusia terbatas (puncak lompat sekitar 70 W/kg): tolakan cepat tak bisa sekuat tahanan.
    if (s.dhn > 0.5) Nm = Math.min(Nm, 75 / s.dhn);
    s.Nm = Nm;

    // ---- gaya pada com ----
    const mu = 0.047 * tanah.giling + 0.03 * tanah.es * 0.5 + 0.05 * (1 - tanah.giling) + 0.03 * tanah.bubuk + 0.35 * tanah.batu;
    const muBajak = 0.32 * Math.pow(s.bajak, 1.7);
    const muSerong = 0.42 * halus(0, 9, v + 2) * Math.pow(Math.abs(sinGeser), 1.3) * (1 - 0.6 * tanah.es) * (1 - 0.7 * remSeret) + (0.03 + 0.03 * kaku) * Math.abs(S);
    const cda = campur(0.72 + 0.08 * s.bajak, 0.32, halus(0.1, 1, s.jongkok) * (1 - 0.5 * Math.abs(niat)));
    const lajuTotal = panjang(V);
    const udara = 0.5 * RHO * cda * lajuTotal / T.massa;
    V[0] += (Nm * (n[0] + S * r[0]) - udara * V[0]) * h;
    V[1] += (Nm * (n[1] + S * r[1]) - udara * V[1] - G) * h;
    V[2] += (Nm * (n[2] + S * r[2]) - udara * V[2]) * h;
    // Ujung ski yang diputar ke dalam langsung didorong salju sebelum badan sempat rebah: laju ikut membelok sedikit.
    // shortcut: dorongan ini tak dibayar momen badan; perlu tungkai bermassa bila rasa awal belokan mau persis fisik.
    tambah(V, V, r, 6 * s.kejut * niat * halus(0.45, 0.15, S * Math.sign(niat)) * halus(3, 7, v) * (1 - s.bajak) * h);
    // Salju diam tak memberi tenaga: kerja semu akibat normal yang dihaluskan di dinding curam ditarik kembali.
    const semu = Nm * dot(n, VF) * h;
    if (semu > 0) tambah(V, V, V, -Math.min(0.5, semu / Math.max(1, dot(V, V))));
    // Seret tanpa condong yang cukup: selip berlawanan arah condong tak didorong tubuh, direm salju.
    const lawan = Math.sign(S) !== Math.sign(sinGeser) || Math.abs(S) < 0.05
      ? muSeret * 0.5 * Math.abs(sinGeser) * Math.abs(sinGeser) : 0;
    let henti = (mu + muBajak + muSerong + lawan) * Nm * h;
    if (rem > 0.3 && v < 1.2) henti += 3.5 * h; // tepi menggigit penuh saat hampir berhenti
    if (!s.mundur && dot(V, f) < 0 && v < 3) henti += 4 * h;
    tambah(a3, V, n, -dot(V, n));
    const vt = panjang(a3);
    if (vt > 1e-6) tambah(V, V, a3, -Math.min(henti, vt) / vt);

    // Kelajuan rendah: tepi menahan geser samping, arah diputar dengan melangkah.
    const wv = halus(1.0, 3.2, v);
    const vs = dot(V, r);
    if (wv < 1 && remSeret < 0.2) {
      const tahan = jepit(-vs * 9, -4, 4) * (1 - wv);
      tambah(V, V, r, tahan * h);
    }

    dorongMaju(h, m, v, gn);

    // ---- arah ski mengikuti lintasan kaki ----
    // Dari luncur lurus badan digeser dengan menekan satu kaki; antarbelok ski yang melintas di bawah badan.
    s.ayun = Math.max(Math.abs(S), s.ayun * Math.exp(-h / 0.6));
    const wq = (0.25 + 0.6 * halus(0.12, 0.45, s.ayun)) * halus(2, 6, v);
    tambah(a3, V, n, -dot(V, n));
    tambah(a3, a3, r, -s.dq * wq);
    const arahKaki = Math.atan2(-a3[0], -a3[2]) + (s.mundur ? Math.PI : 0);
    const putaran = bungkus(arahKaki - s.alfa * arahSki - s.arah);
    const putarMaks = campur(3.6, 6.2, T.kemahiran);
    const dA = jepit(putaran * 22, -putarMaks, putarMaks);
    const langkahKaki = -niat * 1.5 * (1 - halus(0.8, 3.4, v));
    const sasarA = campur(langkahKaki, dA, wv);
    s.dArah += (sasarA - s.dArah) * (1 - Math.exp(-h / 0.028));
    s.arah = bungkus(s.arah + s.dArah * h);
    s.arahLaju = Math.atan2(-t[0], -t[2]);
    s.lengkung = v > 1.5 ? Math.abs(s.dArah) / v : 0;

    // ---- sudut tepi ----
    const dalamTepi = (4 + 4 * T.kemahiran + 9 * tanah.es) * RAD;
    // Pergelangan dan lutut mendahului badan, jadi tepi membaca condong sesaat ke depan.
    const sDepan = sTubuh + jepit(s.dq * 0.055 / s.hn, -0.16, 0.16);
    let tepiMau = Math.atan(sDepan) + dalamTepi * Math.tanh(sDepan / 0.14);
    const kurva = lengkungPerlu * T.radius;
    if (kurva > 1 && remSeret < 0.1) {
      const tc = Math.acos(jepit(1 / kurva, 0.38, 1));
      // Angulasi lutut dan pinggul hanya sanggup menambah belasan derajat di atas condong badan.
      const sanggup = Math.atan(Math.abs(sDepan)) + (10 + 10 * T.kemahiran) * RAD * Math.tanh(Math.abs(sDepan) / 0.2);
      tepiMau = Math.sign(sDepan) * Math.max(Math.abs(tepiMau), Math.min(tc, sanggup));
    }
    tepiMau = jepit(tepiMau, -tepiMaks, tepiMaks) * (1 - 0.6 * s.bajak);
    const wT = 20;
    s.dtepi += (wT * wT * (tepiMau - s.tepi) - 2 * wT * s.dtepi) * h;
    s.tepi += s.dtepi * h;
    s.S = S;

    const sisi = Math.abs(s.S) > 0.05 ? Math.sign(s.S) : s.sisi;
    s.lamaSisi += h;
    if (sisi !== s.sisi) {
      if (s.lamaSisi > 0.4) s.rataSisi = campur(s.rataSisi, Math.min(s.lamaSisi, 3.5), 0.5);
      s.lamaSisi = 0; s.nomorSisi++;
      if (s.sisi && v > 2) catat('ganti_tepi', { sisi, laju: v });
      s.sisi = sisi;
    }
    // Lebar kuda-kuda tak pernah sama dari belokan ke belokan.
    s.renggang += ((1 + (0.10 + 0.34 * acakSisi(5)) * T.kemahiran) * campur(1.25, 1, halus(0.2, 1.5, s.lajuSalju)) - s.renggang) * (1 - Math.exp(-h / 0.35)); // berdiri diam: selebar pinggul, lebih terbuka daripada saat meluncur

    // ---- integrasi ----
    tambah(C, C, V, h);
    s.jarak += v * h;
    s.lajuSalju = v;
    s.tenggelam += ((0.004 + 0.17 * tanah.bubuk * (1 - 0.65 * halus(3, 14, v))) * jepit(Nm / G, 0.2, 2.5) - s.tenggelam) * (1 - Math.exp(-h / 0.1));

    if (s.mundur) {
      s.waktuMundur += h;
      if (s.waktuMundur > 1.1 && (Math.abs(niat) > 0.25 || s.waktuMundur > 2.2 || v < 3)) {
        s.mundur = false;
        s.alfa = 0;
        catat('putar_balik', {});
      }
    }
    if (tanah.batu > 0.6 && v > 9) return jatuhkan('batu', {});
    if ((s.tergelincir || 0) > 0.98 && Math.abs(geser) > 1.0 && remSeret < 0.1 && v > 9) return jatuhkan('tepi lepas', {});
    const hMaks = Math.sqrt(Math.max(0.05, TUNGKAI_MAKS * TUNGKAI_MAKS - s.q * s.q));
    if (s.hn > hMaks + 0.02 && s.hn > 0.86) mulaiUdara(m);
    else cobaRailDariSalju(v);
  }

  const tinggiSalju = (x, z, yLama) => (s.rail ? yLama : tinggi(x, z));

  // ---- mendorong dengan tongkat dan skating ----
  function dorongMaju(h, m, v, gn) {
    const d = Math.min(1, 1.7 * (m.dorong || 0)); // tombol maju menyerahkan dorongan ke jongkok mulai 2,5 m/dtk: tenaga jangan ikut surut
    const turunan = -f[1]; // >0 menurun
    const bisa = d > 0.05 && v < 6 && s.modeRem !== 'bajak' && !m.rem;
    // Di tanjakan ski dibuka seperti tulang ikan dan tepi dalamnya menahan supaya tidak merosot mundur.
    const naik = halus(0.02, 0.05, -turunan) * (1 - halus(0.27, 0.34, -turunan)) * (1 - halus(2.2, 3.5, v));
    s.daki += ((s.siklus ? naik : 0) - s.daki) * (1 - Math.exp(-h / 0.25));
    if (!bisa && s.siklus) {
      s.kuatSiklus -= h / 0.3;
      if (s.kuatSiklus <= 0) { s.siklus = null; s.kuatSiklus = 0; }
    }
    if (bisa && !s.siklus) {
      s.siklus = naik > 0.5 || (v > 1.6 && turunan < 0.12) ? 'skating' : 'tongkat';
      s.faseSiklus = 0;
    }
    s.wSkating += ((s.siklus === 'skating' ? s.kuatSiklus : 0) - s.wSkating) * (1 - Math.exp(-h / 0.2));
    if (!s.siklus) return;
    if (bisa) s.kuatSiklus = Math.min(1, s.kuatSiklus + h / 0.3);
    const lama = s.siklus === 'skating' ? campur(LAMA_LUNCUR, 0.82, s.daki) : campur(1.15, 0.95, d);
    const faseLama = s.faseSiklus;
    s.faseSiklus += h / lama;
    if (s.faseSiklus >= 1) {
      s.faseSiklus -= 1;
      if (bisa) s.siklus = naik > 0.5 || v > (s.siklus === 'skating' ? 1.2 : 2) && turunan < 0.12 ? 'skating' : 'tongkat';
    }
    const ph = s.faseSiklus;
    let dorong;
    if (s.siklus === 'tongkat') {
      dorong = Math.sin(Math.PI * jepit((ph - 0.28) / 0.38, 0, 1)) * 6.4;
      if (faseLama < 0.28 && ph >= 0.28) catat('tancap_tongkat', { sisi: 0, kuat: 0.9 });
    } else {
      const p2 = (ph * 2) % 1;
      dorong = Math.sin(Math.PI * jepit((p2 - 0.45) / 0.5, 0, 1)) * 5.4;
      if (Math.floor(faseLama * 2) !== Math.floor(ph * 2)) catat('langkah_skating', { sisi: ph < 0.5 ? -1 : 1 });
    }
    // Dorongan kehilangan guna saat ski melaju hampir secepat kaki dan tongkat bisa mengejar.
    dorong *= d * s.kuatSiklus * jepit(1 - (v * v) / 30, 0, 1) * gn / G;
    if (s.siklus === 'skating' && s.daki > 0.01) {
      const lajuDaki = campur(1.35, 0.75, halus(0.05, 0.27, -turunan)) * d * (1 + 0.12 * Math.sin(4 * Math.PI * ph));
      const perlu = jepit(-G * turunan + 0.06 * G + 6 * (lajuDaki - dot(V, f)), 0, 5.5) * s.kuatSiklus;
      dorong = campur(dorong, perlu, s.daki);
    }
    tambah(V, V, f, dorong * h);
  }

  // ---- udara ----
  function mulaiUdara(m, dariRail = null) {
    tambah(a1, C, F, -1);
    satuan(a1);
    tambah(a1, a1, n, 0.6);
    a1[1] += 0.4 + 1.4 * halus(0.3, 0.6, -f[1]); // di punggung curam badan tidak ikut menukik
    qArah(Q, a1, f);
    // Lompat yang masih ditahan saat bibir lewat dilepas di bibir itu juga, seperti "pop" di kicker.
    const pop = s.tekanLompat > 0 ? halus(0, 0.3, s.tekanLompat) * (0.8 + 0.2 * T.kemahiran)
      : s.bibir ? s.kuatLompat * jepit(s.dorongLompat / 0.32, 0, 1) : 0; // tolakan yang baru separuh jalan selesai di bibir
    // Di bibir setiap orang meluruskan tungkainya sedikit: badan lepas searah tanjakan atau 0,5 m/dtk lebih tinggi.
    tambah(V, V, n, s.bibir ? 1.05 * pop + Math.max(0, 0.5 - dot(V, n)) : 1.7 * pop);
    s.tekanLompat = 0;
    s.udara = {
      waktu: 0, sisa: 0.3, puncak: 0, putar: 0, salto: 0, grab: null, lamaGrab: 0, L: s.hn,
      dL: 2.5 * pop, lepas: dariRail, vn0: dot(V, n), jatahPutar: 1, jatahSalto: 1, normalDarat: [0, 1, 0],
      adaSalto: false, kemas: 0,
    };
    setel(LS, 0, 0, 0);
    // Putaran lepas landas berasal dari badan yang sudah diputar selama menekan.
    setel(a2, 0, jepit(s.dArah, -1.2, 1.2) * 0.35, 0);
    aturInersia(0);
    qBalik(q4, Q);
    qPutar(a3, q4, a2);
    setel(a3, a3[0] * inersia[0], a3[1] * inersia[1], a3[2] * inersia[2]);
    qPutar(LS, Q, a3);
    s.siklus = null; s.kuatSiklus = 0; s.wSkating = 0; s.daki = 0; s.dorongLompat = 0; s.bajak = 0; s.modeRem = null;
    s.rail = null;
    prediksiDarat();
    catat('lepas_landas', { laju: panjang(V), vn: s.udara.vn0 });
    putarUdara(LANGKAH, m);
  }
  function aturInersia(kemas) {
    inersia[0] = campur(12.5, 5.2, kemas);
    inersia[1] = campur(3.0, 2.1, kemas);
    inersia[2] = campur(11.5, 5.0, kemas);
  }
  function tambahMomentum(sumbu, besar) {
    // sumbu badan: 0 = kanan (salto), 1 = memanjang (putaran)
    setel(a3, 0, 0, 0);
    a3[sumbu] = besar;
    qPutar(a3, Q, a3);
    tambah(LS, LS, a3);
  }
  function putarUdara(h, m) {
    const u = s.udara;
    const pt = jepit(m.putar || 0, -1, 1), sl = jepit(m.salto || 0, -1, 1);
    // Momentum sudut hanya bisa diambil dari salju, jadi jatahnya habis dalam sekejap sesudah lepas.
    // Pantulan pendek tak cukup lama untuk berputar, jadi masukan yang masih tertahan diabaikan.
    const jendela = u.waktu < 0.22 && u.waktu + u.sisa > 0.45;
    if (jendela && Math.abs(pt) > 0.1 && u.jatahPutar > 0) {
      const d = Math.min(u.jatahPutar, h / 0.1);
      u.jatahPutar -= d;
      tambahMomentum(1, -pt * d * 3.0 * 2 * Math.PI * campur(0.6, 1.0, T.kemahiran));
    }
    if (jendela && Math.abs(sl) > 0.25 && u.jatahSalto > 0) {
      const d = Math.min(u.jatahSalto, h / 0.1);
      u.jatahSalto -= d;
      u.adaSalto = true;
      tambahMomentum(0, -sl * d * 12.5 * 2 * Math.PI * campur(0.3, 0.46, T.kemahiran));
    }
    const mauKemas = Math.max(Math.abs(pt) * 0.8, Math.abs(sl), (m.tekuk || 0) * 0.8, m.grab ? 0.95 : 0);
    const siapDarat = halus(0.42, 0.18, u.sisa);
    u.kemas += (mauKemas * (1 - siapDarat) - u.kemas) * (1 - Math.exp(-h / 0.11));
    aturInersia(u.kemas);

    qBalik(q4, Q);
    qPutar(a3, q4, LS);
    setel(W, a3[0] / inersia[0], a3[1] / inersia[1], a3[2] / inersia[2]);

    // Ayunan lengan: koreksi miring terbatas menuju lereng pendaratan.
    const atas = [0, 1, 0], ref = [0, 0, 0];
    qPutar(atas, Q, atas);
    tambah(ref, u.normalDarat, [0, 1, 0], 0.35);
    satuan(ref);
    silang(a1, atas, ref);
    const miring = Math.acos(jepit(dot(atas, ref), -1, 1));
    const saltoAktif = u.adaSalto && !(u.sisa < 0.4 && miring < 0.75) && Math.abs(u.salto) < 5.4;
    if (!saltoAktif && miring < 1.1) {
      qPutar(a1, q4, a1);
      const kk = (11 + 9 * T.pemaaf) * (u.adaSalto ? 1.6 : 1);
      a1[0] = jepit(a1[0] * kk - W[0] * 4.5, -7, 7) * inersia[0] * h;
      a1[2] = jepit(a1[2] * kk - W[2] * 4.5, -7, 7) * inersia[2] * h;
      a1[1] = 0;
      qPutar(a1, Q, a1);
      tambah(LS, LS, a1);
    }
    // Menjelang mendarat ski diluruskan ke arah laju sebisa tungkai dan pinggul.
    if (Math.abs(pt) < 0.15 && (u.sisa < 0.45 || Math.abs(u.putar) < 0.5)) {
      const dpn = [0, 0, -1];
      qPutar(dpn, Q, dpn);
      let e = bungkus(Math.atan2(-V[0], -V[2]) - Math.atan2(-dpn[0], -dpn[2]));
      if (Math.abs(e) > Math.PI / 2) e = bungkus(e + Math.PI);
      if (Math.abs(e) < (Math.abs(u.putar) < 0.5 ? 1.5 : 0.95)) {
        const kuat = jepit(e * 34 - W[1] * 9, -16, 16) * (0.35 + 0.65 * T.pemaaf);
        tambahMomentum(1, kuat * inersia[1] * h);
      }
    }
    qBalik(q4, Q);
    qPutar(a3, q4, LS);
    setel(W, a3[0] / inersia[0], a3[1] / inersia[1], a3[2] / inersia[2]);
    const w = panjang(W);
    if (w > 1e-6) {
      qSumbu(q5, W[0] / w, W[1] / w, W[2] / w, w * h);
      qKali(Q, Q, q5);
      qSatuan(Q);
    }
    u.putar += W[1] * h;
    u.salto += W[0] * h;
  }
  function prediksiDarat() {
    const u = s.udara;
    let x = C[0], y = C[1] - 0.92, z = C[2], vx = V[0], vy = V[1], vz = V[2], w = 0;
    const d = 0.04;
    while (w < 4) {
      x += vx * d; y += vy * d; z += vz * d; vy -= G * d; w += d;
      if (y <= tinggi(x, z)) break;
    }
    u.sisa = w;
    const e = 0.6;
    setel(u.normalDarat, tinggi(x - e, z) - tinggi(x + e, z), 2 * e, tinggi(x, z - e) - tinggi(x, z + e));
    satuan(u.normalDarat);
  }
  function langkahUdara(h, m) {
    const u = s.udara;
    u.waktu += h;
    u.sisa -= h;
    if (((u.waktu * 30) | 0) !== (((u.waktu - h) * 30) | 0)) prediksiDarat();
    const lajuT = panjang(V);
    const k = 0.5 * RHO * campur(0.75, 0.45, u.kemas) * lajuT / T.massa;
    V[0] -= V[0] * k * h; V[1] -= (V[1] * k + G) * h; V[2] -= V[2] * k * h;
    tambah(C, C, V, h);
    putarUdara(h, m);

    const grab = m.grab && u.waktu > 0.12 && u.sisa > 0.16 ? m.grab : null;
    if (grab && !u.grab) catat('grab', { grab });
    u.grab = grab;
    if (grab) { u.lamaGrab += h; u.grabTerakhir = grab; }

    // Dari bibir lutut ditarik supaya lolos dari ujung meja, lalu tungkai memanjang menjelang tanah.
    const Lmau = campur(campur(s.bibir ? 0.77 : 0.84, grab ? 0.5 : 0.66, u.kemas), 0.93, s.bibir ? halus(0.28, 0.08, u.sisa) : halus(0.4, 0.14, u.sisa));
    u.dL += (120 * (Lmau - u.L) - 21 * u.dL) * h;
    u.L += u.dL * h;
    const atas = [0, 1, 0], dpn = [0, 0, -1];
    qPutar(atas, Q, atas);
    qPutar(dpn, Q, dpn);
    const xl = F[0], yl = F[1], zl = F[2];
    tambah(F, C, atas, -u.L);
    VF[0] = (F[0] - xl) / h; VF[1] = (F[1] - yl) / h; VF[2] = (F[2] - zl) / h;
    u.puncak = Math.max(u.puncak, F[1] - tinggi(F[0], F[2]));
    const arahLalu = u.arahLalu = s.arah;
    s.arah = Math.atan2(-dpn[0], -dpn[2]);
    s.hn = u.L;
    s.jarak += Math.hypot(V[0], V[2]) * h;
    s.Nm = 0;
    s.S *= Math.exp(-h / 0.1);
    s.tepi *= Math.exp(-h / 0.15);
    s.tenggelam = 0;
    if (cobaRail()) return;
    if (C[1] - tinggi(C[0], C[2]) < 0.34) return jatuhkan('kepala dulu', { udara: ringkasUdara() });
    const dalam = tinggi(F[0], F[2]) - F[1];
    if (dalam >= 0 && u.waktu > 0.02) {
      if (s.sejakDarat > 0.3 || u.L < 0.97 || atas[1] < 0.35) return mendarat(atas);
      // Terlepas lagi sesaat sesudah mendarat dengan tungkai masih terentang (bibir quarterpipe): kaki ditarik mengikuti salju, bukan mendarat tiap 0,02 detik.
      s.hn = u.L -= dalam / atas[1];
      tambah(F, C, atas, -u.L);
    }
    // Selagi badan rebah atau terbalik arah ski berbalik setengah putaran; arah hadapnya menunggu sampai ia tegak lagi, lalu menyusul.
    const beda = bungkus(s.arah - arahLalu), maks = atas[1] < 0.35 ? 0 : 25 * h;
    u.rebah ||= atas[1] < 0.35;
    if (u.rebah && Math.abs(beda) > maks) s.arah = bungkus(arahLalu + Math.sign(beda) * maks);
  }
  const ringkasUdara = () => {
    const u = s.udara;
    return { waktu: u.waktu, puncak: u.puncak, putar: -u.putar, salto: -u.salto, grab: u.grabTerakhir || null, lamaGrab: u.lamaGrab };
  };
  function mendarat(atas) {
    const u = s.udara;
    const ringkas = ringkasUdara();
    const y = sampelMedan(F[0], F[2], 0);
    basis();
    const vn = -dot(V, n);
    const miring = Math.acos(jepit(dot(atas, n), -1, 1));
    tambah(a3, V, n, vn);
    const v = panjang(a3);
    let beda = v > 1.5 ? bungkus(s.arah - Math.atan2(-a3[0], -a3[2])) : 0;
    const mundur = Math.abs(beda) > Math.PI / 2;
    if (mundur) beda = bungkus(beda + Math.PI);
    const longgar = 0.8 + 0.4 * T.pemaaf;
    // Miring ke belakang/depan ditahan panjang ski, miring ke samping tidak.
    const nilai = Math.max(
      miring / (46 * RAD * longgar),
      // Pantulan rendah atau sekejap dengan ski melintang hanya menjadi selip, seperti hockey stop.
      Math.abs(beda) / (52 * RAD * longgar) * halus(1, 6, v) * campur(0.45, 1, halus(2, 5, vn) * halus(0.05, 0.3, u.waktu)),
      vn / (10.5 * longgar),
    );
    const mutu = jepit(1 - nilai, 0, 1);
    const data = { ...ringkas, vn, miring, beda, mundur, mutu, bersih: mutu > 0.42, laju: v };
    s.gundukan = 0; s.bibir = 0;
    if (nilai > 1) {
      catat('mendarat', { ...data, gagal: true });
      return jatuhkan(miring / (46 * RAD) > 1 ? 'miring' : vn / 10.5 > 1 ? 'terlalu keras' : 'ski melintang', { data });
    }
    s.udara = null;
    setel(F, F[0], y, F[2]);
    tambah(a4, C, F, -1);
    s.hn = Math.max(0.5, dot(a4, n));
    s.q = dot(a4, r); s.p = jepit(dot(a4, f), -0.14, 0.14);
    s.dq = 0; s.ddq = 0; s.dp = 0; s.dhn = -vn;
    // Tungkai menyambut pendaratan: acuan ikut turun lalu direm sepanjang sisa tekuk.
    s.hRef = s.hn; s.dhRef = -vn * 0.85; s.redam = 1.35 * vn * vn;
    s.mundur = mundur;
    s.waktuMundur = 0;
    s.alfa = (mundur ? 1 : -1) * -beda * -1;
    s.dalfa = 0;
    s.dArah = 0;
    s.tekanLompat = 0;
    s.S = 0;
    s.sejakDarat = 0; s.darat1 = s['darat-1'] = null; s.susul = { ki: [0, 0], ka: [0, 0], jauh: 0 };
    catat('mendarat', data);
  }

  // ---- rail dan box ----
  // Fitur taman: {jenis:'rail'|'box', x, z, arah, panjang, lebar, tinggi} dengan (x,z) di ujung awal.
  function railDi(x, z, y, naikMaks) {
    const daftar = medan.taman;
    if (!daftar) return null;
    for (let i = 0; i < daftar.length; i++) {
      const o = daftar[i];
      if (o.jenis !== 'rail' && o.jenis !== 'box') continue;
      const dx = -Math.sin(o.arah), dz = -Math.cos(o.arah);
      const pj = o.panjang || 6;
      const sj = (x - o.x) * dx + (z - o.z) * dz;
      if (sj < -0.1 || sj > pj - 0.3) continue;
      const sm = (x - o.x) * -dz + (z - o.z) * dx;
      const lebar = Math.max(o.lebar || 0.3, 0.3) / 2 + 0.22;
      if (Math.abs(sm) > lebar) continue;
      const atasY = tinggiRail(o, sj);
      if (y - atasY > 0.06 || y - atasY < -naikMaks) continue;
      return { o, sj, sm, dx, dz, pj };
    }
    return null;
  }
  const tinggiRail = (o, sj) => {
    if (o.y0 !== undefined) return campur(o.y0, o.y1 ?? o.y0, jepit(sj / (o.panjang || 6), 0, 1));
    return tinggi(o.x - Math.sin(o.arah) * sj, o.z - Math.cos(o.arah) * sj) + (o.tinggi ?? 0.4);
  };
  function cobaRail() {
    if (V[1] > 1.5) return false;
    const d = railDi(F[0], F[2], F[1], 0.28);
    if (!d || (s.udara.lepas === d.o && s.udara.waktu < 0.3)) return false; // baru saja melompat dari rel ini
    const maju = V[0] * d.dx + V[2] * d.dz, samping = V[0] * -d.dz + V[2] * d.dx;
    if (maju < 1.5 || Math.abs(samping) > 3) return false;
    // Kaki yang menyentuh rel selagi badan rebah atau terbalik tak bisa menumpu; lompatan tegak miring paling banyak 20 derajat.
    if (qPutar(a1, Q, [0, 1, 0])[1] < 0.7) jatuhkan('miring', { udara: ringkasUdara() });
    else naikRail(d, maju, ringkasUdara());
    return true;
  }
  function cobaRailDariSalju(v) {
    if (v < 3 || !medan.taman) return;
    const d = railDi(F[0], F[2], F[1] + 0.05, 0.42);
    if (!d || d.sj > 0.9) return;
    const maju = V[0] * d.dx + V[2] * d.dz;
    if (maju < 0.85 * v) return;
    naikRail(d, maju, null);
  }
  function naikRail(d, maju, udara) {
    s.udara = null;
    s.rail = { o: d.o, id: d.o.id ?? null, jenis: d.o.jenis, s: d.sj, sm: d.sm, v: maju, panjang: d.pj, waktu: 0,
      angkat: F[1] - tinggiRail(d.o, d.sj) - 0.02, geser: null, goyang: 0.1 * d.sm, dgoyang: (V[0] * -d.dz + V[2] * d.dx) * 0.5, putar: 0, dputar: 0, arah0: s.arah, udara };
    s.dhn = Math.max(-3, V[1]);
    basis(); // f dan r masih searah ski saat lepas dari salju
    catat('naik_rail', { id: s.rail.id, rail: d.o.jenis, laju: maju, udara });
  }
  function langkahRail(h, m) {
    const k = s.rail, o = k.o;
    const dx = -Math.sin(o.arah), dz = -Math.cos(o.arah);
    k.waktu += h;
    const y0 = tinggiRail(o, k.s), y1 = tinggiRail(o, k.s + 0.4);
    const lereng = (y1 - y0) / 0.4;
    const kos = 1 / Math.sqrt(1 + lereng * lereng);
    k.v += (-G * lereng * kos - Math.sign(k.v) * 0.055 * G * kos) * h;
    k.s += k.v * kos * h;
    k.sm *= Math.exp(-h / 0.25);
    // Di rail badan bebas memutar ski melintang; keseimbangan samping harus dijaga.
    const sasar = jepit(m.putar || 0, -1, 1);
    k.dputar += (-sasar * 7 - k.dputar * (Math.abs(sasar) > 0.1 ? 1.2 : 7)) * h * 2.4;
    k.putar += k.dputar * h;
    s.arah = bungkus(k.arah0 + k.putar);
    if (Math.abs(sasar) < 0.1) {
      // Menjelang ujung ski diluruskan lagi, maju atau mundur, supaya bisa mendarat.
      const keluar = (k.panjang - k.s) / Math.max(1, k.v) < 0.65;
      const kisi = keluar ? Math.PI : Math.PI / 2;
      const kelipatan = Math.round(bungkus(s.arah - o.arah) / kisi) * kisi;
      k.arah0 += bungkus(o.arah + kelipatan - s.arah) * (1 - Math.exp(-h / (keluar ? 0.16 : 0.18)));
    }
    k.dgoyang += (3.2 * k.goyang - (9 + 6 * T.kemahiran) * k.goyang - 4 * k.dgoyang + (m.belok || 0) * 1.4 + derau(s.waktu * 1.7, T.benih) * 1.6) * h;
    k.goyang += k.dgoyang * h;
    setel(n, -lereng * dx * kos, kos, -lereng * dz * kos);
    satuan(n);
    basis();
    const xl = F[0], yl = F[1], zl = F[2];
    k.angkat *= Math.exp(-h / 0.06); // kaki naik ke atas rel, tidak dipindahkan
    setel(F, o.x + dx * k.s - dz * k.sm, tinggiRail(o, k.s) + 0.02 + k.angkat, o.z + dz * k.s + dx * k.sm);
    if (k.waktu > h) { VF[0] = (F[0] - xl) / h; VF[1] = (F[1] - yl) / h; VF[2] = (F[2] - zl) / h; }
    const L = 0.8 - 0.1 * (m.tekuk || 0);
    s.dhn += (70 * (L - s.hn) - 14 * s.dhn) * h;
    s.hn = Math.max(0.5, s.hn + s.dhn * h);
    s.q = k.goyang; s.p = 0.02; s.dq = k.dgoyang;
    const datang = k.geser ? null : tambah([0, 0, 0], C, V, h);
    for (let i = 0; i < 3; i++) C[i] = F[i] + n[i] * s.hn + r[i] * s.q + f[i] * s.p;
    // Condong yang dibawa dari udara ditegakkan berangsur di atas rel.
    if (datang) k.geser = tambah(datang, datang, C, -1);
    tambah(C, C, k.geser, Math.exp(-k.waktu / 0.1));
    setel(V, dx * k.v * kos, lereng * k.v * kos, dz * k.v * kos);
    setel(t, dx, 0, dz);
    s.arahLaju = o.arah;
    s.Nm = G; s.S = k.goyang; s.tepi *= Math.exp(-h / 0.08); s.lajuSalju = 0; s.tenggelam = 0;
    s.alfa = 0; s.dArah = k.dputar;
    s.jarak += Math.abs(k.v) * h;
    if (Math.abs(k.goyang) > 0.34) {
      const id = k.id;
      s.rail = null;
      return jatuhkan('jatuh dari rail', { id });
    }
    const lompat = s.tekanLompat > 0 && !m.lompat;
    s.tekanLompat = m.lompat ? s.tekanLompat + h : 0;
    if (k.s >= k.panjang || lompat || k.v < 0.4) {
      const data = { id: k.id, rail: k.jenis, jarak: k.s, waktu: k.waktu, putar: -k.putar, tuntas: k.s >= k.panjang };
      if (lompat) V[1] += 2.4;
      const putarSisa = k.dputar;
      catat('turun_rail', data);
      mulaiUdara(m, o);
      tambahMomentum(1, putarSisa * inersia[1]);
    }
  }

  // ---- jatuh ----
  function jatuhkan(sebab, data = {}) {
    if (s.jatuh) return;
    if (!s.udara) {
      tambah(a1, C, F, -1);
      qArah(Q, satuan(a1), f);
    }
    s.arah = s.udara?.arahLalu ?? s.arah; // arah hadap yang terakhir terlihat, sebelum setengah putaran badan yang terbalik
    s.udara = null; s.rail = null; s.siklus = null; s.wSkating = 0; s.daki = 0;
    // Badan terguling searah laju, ditambah puntiran sisi yang jatuh.
    silang(a1, [0, 1, 0], V);
    const v = panjang(V);
    satuan(a1);
    // Kehilangan tepi atau imbang berakhir meluncur di pinggul; tersangkut atau menghantam membuat terguling.
    const ringan = v < 7 || sebab === 'tepi lepas' || sebab === 'miring' || sebab === 'hentakan' || sebab === 'jatuh dari rail';
    const guling = ringan ? 0.8 : jepit(v / 2.2, 0.8, 5.5);
    const sisi = Math.sign(s.S || derau(s.waktu * 3, T.benih)) || 1;
    s.jatuh = {
      fase: 'guling', waktu: 0, sebab, sisi, ringan,
      w: [a1[0] * guling, sisi * 0.9 * Math.min(1, v / 8), a1[2] * guling], dari: [0, 0, 0, 1], lama: 0,
    };
    catat('jatuh', { sebab, laju: v, ...data });
  }
  function arahRebah(o, j) {
    const turun = Math.hypot(n[0], n[2]);
    // arah menuruni lereng, atau arah laju bila datar
    const l1 = turun > 0.06 ? [n[0] / turun, 0, n[2] / turun] : [-Math.sin(s.arahLaju), 0, -Math.cos(s.arahLaju)];
    tambah(a2, l1, n, -dot(l1, n));
    satuan(a2);
    if (!j.sisiRebah) {
      const dpn = qPutar([0, 0, 0], Q, [0, 0, -1]);
      j.sisiRebah = dpn[0] * -l1[2] + dpn[2] * l1[0] >= 0 ? 1 : -1;
    }
    const melintang = [-l1[2] * j.sisiRebah, 0, l1[0] * j.sisiRebah];
    setel(a3, n[0] * 0.4 - a2[0] * 0.92, n[1] * 0.4 - a2[1] * 0.92, n[2] * 0.4 - a2[2] * 0.92);
    return qArah(o, a3, melintang);
  }
  function langkahJatuh(h, m) {
    const j = s.jatuh;
    j.waktu += h;
    j.lama += h;
    const yT = tinggi(C[0], C[2]);
    const e = 0.5;
    setel(a1, tinggi(C[0] - e, C[2]) - yT + (yT - tinggi(C[0] + e, C[2])), 2 * e, tinggi(C[0], C[2] - e) - tinggi(C[0], C[2] + e));
    satuan(a1);
    salin(n, a1);
    if (j.fase === 'bangun') {
      const p = jepit(j.waktu / 2.6, 0, 1);
      j.kemajuan = p;
      tambah(V, V, V, -Math.min(1, h * 12));
      if (!j.berdiri && p > 0.1) {
        // Letak dan sikap berdirinya ditetapkan sekarang lalu dituju: di antara batu tanah di bawah kaki lain dari di bawah badan.
        const x = C[0] - n[0] * 0.88, z = C[2] - n[2] * 0.88, nC = [...n], arah = s.arah;
        s.arah = j.arah;
        sampelMedan(x, z, 0);
        s.arah = arah;
        j.berdiri = { n: [...n], dari: [...C], ke: [x + n[0] * 0.88, tinggi(x, z) + n[1] * 0.88, z + n[2] * 0.88] };
        salin(n, nC);
      }
      const b = j.berdiri, w = b ? halus(0.1, 0.9, p) : 0;
      if (b) {
        for (let i = 0; i < 3; i++) n[i] = campur(n[i], b.n[i], w);
        satuan(n);
        C[0] = campur(b.dari[0], b.ke[0], w); C[2] = campur(b.dari[2], b.ke[2], w);
      }
      // Bangun menghadap melintang lereng supaya ski tidak langsung meluncur.
      qArah(q4, n, [-Math.sin(j.arah), 0, -Math.cos(j.arah)]);
      qSlerp(Q, j.dari, q4, halus(0.1, 0.62, p));
      const naik = campur(j.y0, 0.88 / Math.max(0.5, n[1]), halus(0.25, 0.95, p));
      const yM = campur(yT + naik, b ? b.ke[1] : 0, w);
      C[1] += (yM - C[1]) * (1 - Math.exp(-h / 0.05));
      if (p >= 1) {
        s.jatuh = null;
        taruh(F[0], F[2], j.arah, 0, true); // letak ski, bukan pusat massa: di lereng keduanya tidak segaris tegak
        catat('bangun', {});
      }
    } else {
      const jarakT = C[1] - yT;
      const tebal = 0.26;
      const vn = dot(V, n);
      let N = 0;
      if (jarakT < tebal + 0.12) {
        N = jepit(G * n[1] + (tebal - jarakT) * 260 - vn * 22, 0, 90);
        if (vn < -3.2 && j.waktu > 0.05 && !j.sentuh) catat('benturan', { laju: -vn });
        j.sentuh = true;
      } else if (jarakT > tebal + 0.2) j.sentuh = false;
      // Yang tak kunjung berhenti menancapkan sepatu dan sikunya: di lereng curam luncurannya habis, tidak makin laju.
      const mu = campur(0.72, 0.5, tanah.es) + 0.2 * tanah.bubuk + 0.25 * Math.max(0, j.lama - 3);
      const v = panjang(V);
      tambah(V, V, n, N * h);
      V[1] -= G * h;
      if (v > 1e-4) tambah(V, V, V, -Math.min(v, mu * N * h) / v);
      tambah(C, C, V, h);
      // Gesekan menggulingkan badan sebatas sisa laju.
      if (N > 0) {
        silang(a2, n, V);
        const kr = 1 - Math.exp(-h / 0.35);
        const gk = (j.ringan ? 0 : 0.8) * halus(3, 9, v) * (1 - halus(0.9, 1.9, j.lama));
        for (let i = 0; i < 3; i++) j.w[i] += (a2[i] / 0.75 * gk - j.w[i]) * kr;
      }
      const w = panjang(j.w);
      if (w > 1e-5) {
        qSumbu(q4, j.w[0] / w, j.w[1] / w, j.w[2] / w, w * h);
        qKali(Q, q4, Q);
        qSatuan(Q);
      }
      // Guling mereda jadi meluncur rebah di sisi pinggul: kaki di bawah lereng, ski melintang.
      const rebah = Math.max(1 - halus(2.5, 7, v), j.ringan ? halus(0.1, 0.6, j.lama) : halus(1.1, 2.1, j.lama)) * (N > 0 ? 1 : 0);
      if (rebah > 0) {
        arahRebah(q4, j);
        qSlerp(Q, Q, q4, 1 - Math.exp(-h * rebah / 0.28));
        tambah(j.w, j.w, j.w, -Math.min(1, h * rebah * 5));
      }
      j.rebah = rebah;
      j.diam = v < 0.6 ? (j.diam || 0) + h : 0;
      j.fase = v < 0.6 ? 'diam' : 'guling';
      if (j.diam > 0.7 || (j.lama > 9 && v < 1.5) || j.lama > 12) {
        j.fase = 'bangun';
        j.waktu = 0;
        j.dari = [Q[0], Q[1], Q[2], Q[3]];
        j.y0 = C[1] - yT;
        const dpn = [0, 0, -1];
        qPutar(dpn, Q, dpn);
        const turun = Math.atan2(-n[0], -n[2]);
        const a = Math.atan2(-dpn[0], -dpn[2]);
        const miring = Math.hypot(n[0], n[2]) > 0.05;
        j.arah = miring ? bungkus(turun + (bungkus(a - turun) >= 0 ? 1 : -1) * Math.PI / 2) : a;
      }
    }
    const atas = [0, 1, 0];
    qPutar(atas, Q, atas);
    const dpn = [0, 0, -1];
    qPutar(dpn, Q, dpn);
    // Badan yang terbalik membalik arah ski setengah putaran seketika: seperti di udara, arah hadapnya menunggu lalu menyusul.
    if (atas[1] > 0.35) s.arah = bungkus(s.arah + jepit(bungkus(Math.atan2(-dpn[0], -dpn[2]) - s.arah), -8 * h, 8 * h));
    s.hn += (campur(0.62, 0.88, j.fase === 'bangun' ? halus(0.3, 1, j.kemajuan || 0) : 0) - s.hn) * (1 - Math.exp(-h / 0.09));
    tambah(F, C, atas, -s.hn);
    F[1] = Math.max(F[1], tinggi(F[0], F[2]) + 0.02);
    basis();
    s.Nm = G; s.S = 0; s.tepi = 0; s.alfa = 0; s.lajuSalju = panjang(V);
  }

  // ---- diatur dari luar: lift ----
  function langkahTumpang(h, lama) {
    const d = s.tumpang;
    // d.pos = titik antara kedua ski; pemanggil menggerakkannya tiap langkah.
    const xl = F[0], yl = F[1], zl = F[2];
    salin(F, d.pos);
    d.ut = (d.ut || 0) + ((d.ujungTurun || 0) - (d.ut || 0)) * (1 - Math.exp(-h / 0.12));
    if (d.awal) { d.awal = false; } else { V[0] = (F[0] - xl) / lama; V[1] = (F[1] - yl) / lama; V[2] = (F[2] - zl) / lama; }
    salin(VF, V);
    if (d.jenis === 'gondola') langkahBerdiri(h, d); else s.berdiri = null;
    s.arah = d.arah + (s.berdiri ? s.berdiri.yaw : 0);
    s.arahLaju = d.arah;
    if (d.jenis === 'tarik') { sampelMedan(F[0], F[2], h); s.lajuSalju = panjang(V); } else { for (let i = 0; i < 3; i++) n[i] += ((i === 1 ? 1 : 0) - n[i]) * (1 - Math.exp(-h / 0.12)); satuan(n); s.lajuSalju = 0; }
    basis();
    const tegak = d.jenis === 'gondola' ? 1.02 : d.jenis === 'tarik' ? 0.97 : 0.95;
    s.hn = tegak; s.q = 0; s.p = 0; s.dq = 0; s.S = 0; s.tepi = 0; s.Nm = G; s.niat = 0; s.bajak = 0; s.jongkok = 0;
    s.kuatSiklus = 0; s.tekanLompat = 0; s.dorongLompat = 0; s.tergelincir = 0; s.geser = 0; s.mundur = false;
    // Yang naik di tengah langkah skating menapakkan skinya, tidak membawanya terbuka sepanjang lift.
    const sisaLangkah = Math.exp(-h / 0.2);
    s.wSkating *= sisaLangkah; s.daki *= sisaLangkah;
    salin(t, f);
    tambah(C, F, n, tegak);
  }

  // Berdiri di gondola: tiap orang menghadap ke arahnya sendiri, bertumpu di satu kaki, dan sesekali bergeser
  // selangkah demi selangkah. Letak kaki disimpan di kerangka d.arah, jadi kaki yang menapak tak ikut berputar.
  function langkahBerdiri(h, d) {
    const w = T.lebar / 2;
    const b = s.berdiri || (s.berdiri = {
      acak: buatAcak(T.benih * 977 + 5), hadap: d.arah, tenang: 0, jeda: 0, t: 1, lama: 1, netral: true, jalan: 0, fase: 0, yaw: 0, tumpu: 0, dari: null, ke: null,
      ka: { x: w, z: 0, yaw: 0, angkat: 0 }, ki: { x: -w, z: 0, yaw: 0, angkat: 0 },
    });
    const ac = b.acak;
    // Selama ia berjalan masuk atau keluar arahnya diatur pemanggil: kaki sejajar dan melangkah.
    const beda = Math.abs(bungkus(d.arah - b.hadap));
    b.hadap += bungkus(d.arah - b.hadap) * (1 - Math.exp(-h / 0.4));
    b.tenang = beda > 0.08 || b.jalan > 0.3 ? 0 : b.tenang + h;
    const v = Math.hypot(V[0], V[2]);
    b.jalan += (((b.tenang < 2 || b.jalan > 0.5) && v > 0.5 && v < 2.6 ? 1 : 0) - b.jalan) * (1 - Math.exp(-h / 0.12));
    b.fase = (b.fase + v * h) % 1;
    const mulai = (yaw, tumpu, lama) => {
      b.dari = { yaw: b.yaw, tumpu: b.tumpu, ka: { ...b.ka }, ki: { ...b.ki } };
      b.ke = { yaw, tumpu };
      for (const [k, sg] of [['ka', 1], ['ki', -1]]) {
        const bebas = Math.max(0, -sg * tumpu), x = sg * (w + 0.035 * bebas), z = bebas * 0.1 * ac() + 0.01, c = Math.cos(yaw), si = Math.sin(yaw);
        b.ke[k] = { x: x * c - z * si, z: x * si + z * c, yaw: yaw - sg * (0.07 + 0.2 * bebas * ac()) };
      }
      b.t = 0; b.lama = lama; b.kaDulu = yaw < b.yaw; // kaki di arah putaran membuka lebih dulu
    };
    if (b.t >= 1) {
      if (b.tenang < 1.2) {
        if (!b.netral) { mulai(0, 0, 0.5); b.netral = true; }
      } else if ((b.jeda -= h) < 0) {
        const tumpu = (b.tumpu > 0 ? -1 : 1) * (0.6 + 0.4 * ac());
        // Lebih sering hanya memindah tumpuan; sesekali berputar menghadap jendela atau orang lain.
        const yaw = b.netral || ac() < 0.4 ? (ac() < 0.5 ? -1 : 1) * (20 + 38 * ac()) * RAD : b.yaw;
        mulai(yaw, tumpu, 0.9 + 0.5 * ac()); b.netral = false; b.jeda = 5 + 12 * ac();
      }
    }
    if (b.t < 1) {
      b.t = Math.min(1, b.t + h / b.lama);
      const e = halus(0, 1, b.t);
      b.yaw = campur(b.dari.yaw, b.ke.yaw, e);
      // Kaki yang melangkah dibebaskan dulu dari berat badan.
      const giliran = Math.sin(2 * Math.PI * b.t) * (b.kaDulu ? -0.5 : 0.5);
      b.tumpu = jepit(campur(b.dari.tumpu, b.ke.tumpu, e) + giliran, -1, 1);
      for (const k of ['ka', 'ki']) {
        const m = (k === 'ka') === b.kaDulu ? 0.08 : 0.54, u = halus(m, m + 0.38, b.t), a = b.dari[k], c = b.ke[k];
        const jauh = Math.hypot(c.x - a.x, c.z - a.z) + 0.2 * Math.abs(c.yaw - a.yaw);
        for (const n of ['x', 'z', 'yaw']) b[k][n] = campur(a[n], c[n], u);
        b[k].angkat = 0.035 * Math.min(1, jauh / 0.08) * Math.sin(Math.PI * u);
      }
    }
  }

  // ---- pose kedua ski ----
  // Bilangan acak tetap -1..1 untuk belokan ini.
  const acakSisi = (b) => derau(s.nomorSisi, T.benih * 3 + b);
  const nk = [0, 0, 0], rk = [0, 0, 0], fk = [0, 0, 0], bk = [0, 0, 0], uk = [0, 0, 0];
  function pasangSki(sisi, sg) {
    const k = keadaan.ski[sisi];
    const S = s.S;
    const luar = Math.sign(S) === -sg; // belok kanan (S>0): ski luar = kiri
    const lean = Math.abs(s.q) / Math.max(0.3, Math.hypot(s.q, s.hn));
    const lebar = T.lebar / 2 * campur(1, 0.66 + 0.26 * halus(0.03, 0.35, lean) + 0.8 * lean * lean, halus(0.5, 0.8, T.kemahiran) * halus(2, 6, s.lajuSalju)) * (1 - 0.18 * tanah.bubuk) * s.renggang;
    const majuTotal = 0.27 * lean * (1 - 0.7 * s.bajak);
    let maju = (luar ? -0.5 : 0.5) * majuTotal * Math.tanh(lean * 6)
      + sg * 0.045 * derau(s.waktu * 0.45, T.benih + 93) * halus(3, 8, s.lajuSalju) * (1 - halus(0.03, 0.14, Math.abs(S))) * (1 - s.bajak); // luncur lurus: kaki depan bergantian
    let yaw = s.arah, angkat = 0, samping = lebar * sg;
    let tepi = s.tepi * (luar ? 1 : campur(0.82, 0.97, T.kemahiran));
    let beban = Math.abs(S) < 0.02 ? 0.5 : luar ? s.bebanLuar : 1 - s.bebanLuar;

    // Ski dalam sesekali terangkat atau terbuka sebentar, lalu ditapakkan lagi.
    if (!luar && T.kemahiran > 0.4 && acakSisi(1) > 0.1) {
      const mulai = 0.12 + 0.3 * Math.abs(acakSisi(2)), x = jepit((s.lamaSisi - mulai) / (0.34 + 0.15 * acakSisi(3)), 0, 1);
      const w = Math.sin(Math.PI * x) ** 2 * halus(3, 7, s.lajuSalju) * halus(0.08, 0.25, Math.abs(S)) * (1 - s.bajak) * (1 - s.wSkating) * (s.modeRem ? 0 : 1);
      if (acakSisi(4) > 0) { angkat = 0.045 * w; beban *= 1 - 0.8 * w; } else yaw -= sg * 5 * RAD * w;
    }

    const bajak = s.bajak * s.bukaBajak;
    if (bajak > 0) {
      const w = bajak * 20 * RAD;
      yaw += sg * w;
      tepi += -sg * bajak * 15 * RAD;
      beban = jepit(0.5 + -sg * s.niat * 0.33, 0.1, 0.9);
      maju -= 0.08 * bajak;
    }
    if (s.wSkating > 0.003) {
      const ph = (s.faseSiklus + (sg > 0 ? 0.5 : 0)) % 1; // 0..0.5 ski ini meluncur
      const luncur = halus(0, campur(0.12, 0.06, s.daki), ph) * (1 - halus(campur(0.47, 0.5, s.daki), campur(0.59, 0.56, s.daki), ph));
      const lepas = halus(0.54, 0.7, ph) * (1 - halus(0.86, 1, ph));
      const w = s.wSkating;
      // Ski mendarat di bawah badan lalu meluncur keluar menuruti arahnya sendiri; tungkainya lurus di akhir dorongan.
      const jalan = Math.max(0.8, panjang(V)) * LAMA_LUNCUR / 2, keluar = jepit(jalan * 0.24, 0.16, 0.28);
      const buka = jepit(Math.atan(keluar / jalan), 6 * RAD, 17 * RAD);
      yaw -= sg * w * buka * (1 - 0.6 * halus(0.55, 0.75, ph) * (1 - halus(0.8, 0.98, ph)));
      angkat = campur(0.075, 0.13, s.daki) * lepas * w;
      maju += w * (0.13 * Math.cos(2 * Math.PI * (ph - 0.08)));
      samping = campur(samping, sg * (0.095 + keluar * Math.pow(Math.min(1, ph / 0.54), 1.25) * (1 - halus(0.52, 0.97, ph))), w);
      tepi += -sg * w * 17 * RAD * halus(0.15, 0.48, ph) * (1 - halus(0.5, 0.6, ph));
      // Di tanjakan badan sudah berpindah ke ski depan selagi ski itu menapak.
      beban = campur(beban, 0.06 + 0.88 * Math.max(luncur, 0.8 * s.daki * halus(0.72, 0.98, ph)), w);
      if (s.daki > 0.01) {
        // Ski yang menapak diam di salju selagi badan melewatinya, lalu diangkat ke depan.
        const wd = w * s.daki, A = panjang(V) * 0.205;
        const tapak = ph < 0.5 ? 1 - 4 * ph : -Math.cos(2 * Math.PI * (ph - 0.5));
        maju = campur(maju, A * tapak, wd);
        yaw = campur(yaw, s.arah - sg * (17 + 50 * jepit(f[1], 0, 0.27)) * RAD, wd);
        samping = campur(samping, sg * 0.27, wd);
        tepi = campur(tepi, -sg * 14 * RAD * (1 - lepas), wd);
      }
    }
    // Pemula membuka ski luar lebih dulu saat memulai belokan.
    if (T.kemahiran < 0.6 && !s.udara) {
      const st = (0.6 - T.kemahiran) * 0.5 * (1 - halus(0.1, 0.45, Math.abs(S))) * halus(0.05, 0.4, Math.abs(s.niat));
      if (Math.sign(s.niat) === -sg) yaw += sg * st;
    }

    if (s.berdiri) {
      const b = s.berdiri, q = b[sisi], c = Math.cos(b.yaw), si = Math.sin(b.yaw), ph = (b.fase + (sg > 0 ? 0.5 : 0)) % 1;
      const langkah = ph < 0.5 ? 0.25 - ph : -0.25 * Math.cos(2 * Math.PI * (ph - 0.5));
      yaw = s.arah - b.yaw + q.yaw; samping = q.x * c + q.z * si; maju = q.z * c - q.x * si + b.jalan * langkah;
      angkat = q.angkat + (ph < 0.5 ? 0 : b.jalan * 0.09 * Math.sin(2 * Math.PI * (ph - 0.5)));
      beban = campur(0.5 + 0.38 * sg * b.tumpu, ph < 0.5 ? 0.85 : 0.15, b.jalan);
    }
    if (s.udara || s.jatuh) {
      pasangSkiUdara(k, sg, lebar);
      return;
    }
    // Ujung ski tak boleh bersilang: makin menguncup makin lebar jarak kedua kaki.
    const kuncup = Math.sin(jepit(sg * bungkus(yaw - s.arah), 0, 0.6));
    if (kuncup > 0 && !s.berdiri) samping = sg * Math.max(Math.abs(samping), 0.075 + 0.01 * halus(0.03, 0.12, kuncup) + 0.84 * kuncup);

    // Geser samping diukur di bidang lereng.
    let x = F[0] + r[0] * samping + f[0] * maju, z = F[2] + r[2] * samping + f[2] * maju;
    const lalu = [0, 1, 2].map((i) => k.pos[i] + C[i] - comTerbit[i]);
    if (s.susul && s.sejakDarat < 1.2 && !s.rail && !s.tumpang) {
      // Mendarat dengan badan miring memindahkan kaki ke bawah badan seketika: skinya bergeser di salju lalu menyusul berangsur.
      const q = s.susul[sisi], w = Math.exp(-dtTerbit / 0.2);
      q[0] *= w; q[1] *= w;
      // Pindahnya diukur sepanjang salju, di luar gerak badan.
      const d = [x + q[0] - lalu[0], tinggi(x + q[0], z + q[1]) - lalu[1], z + q[1] - lalu[2]];
      tambah(d, d, n, -dot(d, n));
      const lebih = 1 - 5.2 * dtTerbit / panjang(d);
      if (lebih > 0 && s.sejakDarat < 0.2) { q[0] -= d[0] * lebih; q[1] -= d[2] * lebih; }
      x += q[0]; z += q[1];
      s.susul.jauh = Math.max(s.susul.jauh, Math.hypot(q[0], q[1]));
    }
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let y, sl;
    if (s.rail) {
      const o = s.rail.o;
      sl = (tinggiRail(o, s.rail.s + 0.3) - tinggiRail(o, s.rail.s - 0.3)) / 0.6 * Math.cos(bungkus(yaw - o.arah));
      y = F[1] + r[1] * samping + f[1] * maju;
      setel(nk, n[0], n[1], n[2]);
    } else if (s.tumpang && s.tumpang.jenis !== 'tarik') {
      sl = (s.tumpang.ut || 0) * -0.35 - (n[0] * fx + n[2] * fz) / n[1]; y = F[1]; salin(nk, n);
    } else {
      const a = 0.6;
      const y0 = tinggi(x, z), yd = tinggi(x + fx * a, z + fz * a), yb = tinggi(x - fx * a, z - fz * a);
      sl = kemiringanSki(yd, y0, yb, a);
      y = Math.max(y0, 0.5 * y0 + 0.25 * (yd + yb));
      salin(nk, n);
    }
    setel(fk, fx, sl, fz);
    satuan(fk);
    silang(rk, fk, nk); satuan(rk);
    silang(nk, rk, fk);
    // Getar ski di permukaan kasar; amplitudo naik dengan laju, teredam ke atas oleh tungkai di pose.
    const kasar = s.rail || s.tumpang ? 0 : (0.0016 + 0.004 * tanah.es + 0.003 * (1 - tanah.giling) + 0.003 * tanah.gundukan) * halus(3, 20, s.lajuSalju);
    const getar = kasar ? kasar * (derau(s.jarak * 1.35, sg + T.benih) + 0.6 * derau(s.jarak * 3.1, sg * 3 + T.benih))
      // Riak salju sepanjang 3-5 m, berbeda di tiap ski: kedua tungkai bekerja sendiri-sendiri.
      + 0.008 * (1 + tanah.gundukan + 0.5 * tanah.es) * halus(3, 9, s.lajuSalju) * (1 + derau(s.jarak * 0.5, sg * 7 + T.benih)) : 0;
    const st = Math.sin(tepi), ct = Math.cos(tepi);
    const naik = 0.02 * ct + 0.04 * Math.abs(st) - (s.rail || s.tumpang ? 0 : s.tenggelam * 0.7 + 0.005) + getar + angkat;
    for (let i = 0; i < 3; i++) {
      uk[i] = nk[i] * ct + rk[i] * st;
    }
    k.pos[0] = x + nk[0] * naik; k.pos[1] = y + nk[1] * naik; k.pos[2] = z + nk[2] * naik;
    if (s.dekatBibir > 0 && !s.rail && !s.tumpang) {
      // Salju di bibir turun lebih cepat daripada tungkai bisa memanjang: ski tertinggal sesaat di atasnya lalu menyusul.
      tambah(a4, k.pos, lalu, -1);
      const pindah = panjang(a4), maks = 2.8 * dtTerbit;
      if (pindah > maks) tambah(k.pos, lalu, a4, maks / pindah);
    }
    if (angkat > 0) { tambah(fk, fk, nk, -0.12 * angkat / 0.13); satuan(fk); }
    silang(rk, fk, uk); satuan(rk);
    silang(bk, rk, uk);
    const lamaQ = [...k.quat];
    qBasis(k.quat, rk, uk, bk);
    // Sesaat sesudah mendarat ski merebah ke salju, tidak langsung rata.
    const mendarat = s.sejakDarat;
    if (mendarat < 0.25 && !s.rail && !s.tumpang) {
      // Ski yang menyusul dari jauh datang paling miring, jadi merebah lebih cepat supaya ujungnya tak lama terbenam.
      const nama = 'darat' + sg, rebah = campur(0.045, 0.02, halus(0.03, 0.2, s.susul?.jauh || 0));
      if (!s[nama]) s[nama] = qKali([0, 0, 0, 1], lamaQ, qBalik([0, 0, 0, 1], k.quat));
      qKali(k.quat, qSlerp([0, 0, 0, 1], [0, 0, 0, 1], s[nama], Math.exp(-mendarat / rebah)), k.quat);
    }
    k.tepi = tepi;
    k.arah = yaw;
    k.getar = getar;
    k.tenggelam = s.rail || s.tumpang ? 0 : s.tenggelam;
    k.kontak = angkat < 0.01;
    k.beban = beban * s.Nm / G * Math.sqrt(1 + S * S);
    k.selip = k.kontak ? VF[0] * rk[0] + VF[1] * rk[1] + VF[2] * rk[2] : 0;
    k.laju = VF[0] * fk[0] + VF[1] * fk[1] + VF[2] * fk[2];
  }
  function pasangSkiUdara(k, sg, lebar) {
    const u = s.udara;
    const a = [0, 1, 0], d = [0, 0, -1], lama = [...k.quat], posLama = [...k.pos];
    qPutar(a, Q, a);
    qPutar(d, Q, d);
    silang(rk, d, a);
    const kacau = s.jatuh ? Math.min(1, s.lajuSalju / 6) * (1 - 0.7 * (s.jatuh.rebah || 0)) : 0;
    // Ski sudah tepat di letak berdirinya begitu bangun selesai.
    const sisa = s.jatuh ? 1 - halus(0.4, 0.95, s.jatuh.kemajuan || 0) : 1;
    const renggang = s.jatuh ? 0.04 * sisa + 0.12 * kacau * (1 + Math.sin(s.jatuh.lama * 5 + sg)) : 0.02;
    const dorongKaki = s.jatuh ? sisa * sg * (0.1 * (1 - 0.7 * halus(0, 0.4, s.jatuh.kemajuan || 0)) + 0.18 * Math.sin(s.jatuh.lama * 3.3) * kacau) : 0.035 * sg * (1 - (u ? u.kemas : 0));
    let ujung = 0;
    let silangSki = s.jatuh ? 0.25 * sg * Math.sin(s.jatuh.lama * 4.1) * kacau : -0.015 * sg;
    if (u) {
      // Ujung ski turun mengikuti lereng pendaratan saat mendekati salju.
      const siap = halus(0.4, 0.12, u.sisa);
      ujung = jepit(dot(u.normalDarat, d), -0.4, 0.5) * siap - 0.06 * (1 - siap);
      const g = u.grab;
      if (g === 'japan' || g === 'mute') { silangSki += sg > 0 ? 0.2 : -0.14; ujung += 0.1; }
      if (g === 'tail') ujung += 0.42;
      if (g === 'nose') ujung -= 0.35;
      if (g === 'truckdriver') ujung += 0.3;
      u.ujung = (u.ujung || 0) + (ujung - (u.ujung || 0)) * halusUdara;
      u['x' + sg] = (u['x' + sg] || 0) + (silangSki - (u['x' + sg] || 0)) * halusUdara;
      ujung = u.ujung;
      silangSki = u['x' + sg];
    }
    // Bila baru lepas landas di ujung langkah, F masih di letaknya di salju; ski sudah memakai letaknya di udara.
    tambah(k.pos, u ? tambah([0, 0, 0], C, a, -u.L) : F, rk, sg * (lebar + renggang));
    tambah(k.pos, k.pos, d, dorongKaki);
    // yaw relatif lalu angguk
    tambah(fk, d, rk, Math.tan(-silangSki));
    satuan(fk);
    tambah(fk, fk, a, Math.tan(ujung));
    qArah(k.quat, [a[0] - fk[0] * dot(a, fk), a[1] - fk[1] * dot(a, fk), a[2] - fk[2] * dot(a, fk)], fk);
    if (u) {
      // Sikap ski di salju dilepas berangsur, tidak langsung mengikuti badan.
      dariSikapLama(u, 'lepas' + sg, k, lama, posLama, Math.exp(-u.waktu / 0.08));
    }
    if (s.jatuh && s.jatuh.fase === 'bangun') {
      // Kedua ski lebih dulu ditata sejajar melintang lereng dan rata di salju, baru badan bertumpu di atasnya.
      const j = s.jatuh;
      qArah(q4, n, [-Math.sin(j.arah), 0, -Math.cos(j.arah)]);
      qSlerp(k.quat, k.quat, q4, halus(0, 0.3, j.kemajuan || 0));
    }
    if (s.jatuh) {
      const yS = tinggi(k.pos[0], k.pos[2]) + 0.035;
      const w = s.jatuh.fase === 'bangun' ? 1 : (s.jatuh.rebah || 0) * 0.9;
      k.pos[1] = campur(Math.max(k.pos[1], yS), yS, w);
      // Ski berpindah berangsur dari sikap terakhirnya ke sikap terguling.
      dariSikapLama(s.jatuh, 'awal' + sg, k, lama, posLama, Math.exp(-s.jatuh.lama / 0.1));
    }
    k.tepi = 0; k.arah = s.arah; k.kontak = !!s.jatuh; k.getar = 0; k.tenggelam = 0;
    k.beban = s.jatuh ? 0.3 : 0;
    k.selip = s.jatuh ? s.lajuSalju * 0.4 : 0;
    k.laju = panjang(V);
  }

  // Simpangan dari sikap ski terakhir disimpan saat keadaan berganti, lalu meluruh menurut bobot w.
  function dariSikapLama(o, nama, k, quat, pos, w) {
    if (!o[nama]) {
      o[nama] = {
        p: [0, 1, 2].map((i) => jepit(pos[i] + C[i] - comTerbit[i] - k.pos[i], -0.4, 0.4)),
        q: qKali([0, 0, 0, 1], quat, qBalik([0, 0, 0, 1], k.quat)),
      };
    }
    if (w < 0.01) return;
    tambah(k.pos, k.pos, o[nama].p, w);
    qKali(k.quat, qSlerp([0, 0, 0, 1], [0, 0, 0, 1], o[nama].q, w), k.quat);
  }

  let halusUdara = 0.12, dtTerbit = 1 / 60;
  const comTerbit = [0, 0, 0]; // C saat keadaan terakhir diterbitkan
  function terbitkan(m) {
    s.dekatBibir = s.bibir && !s.udara ? 0.3 : s.dekatBibir - dtTerbit;
    pasangSki('ki', -1);
    pasangSki('ka', 1);
    salin(comTerbit, C);
    const k = keadaan;
    k.arah = s.arah;
    k.arahLaju = s.arahLaju;
    k.laju = panjang(V);
    k.diUdara = !!s.udara;
    k.jatuh = !!s.jatuh;
    k.faseJatuh = s.jatuh ? s.jatuh.fase : null;
    k.kemajuanJatuh = s.jatuh ? (s.jatuh.kemajuan || 0) : 0;
    k.lamaJatuh = s.jatuh ? s.jatuh.lama : 0;
    k.sisiJatuh = s.jatuh ? s.jatuh.sisi : 0;
    k.g = s.udara ? 0 : s.Nm / G * Math.sqrt(1 + s.S * s.S);
    k.condong = Math.atan2(s.q, s.hn);
    k.lajuCondong = s.dq;
    k.tepi = s.tepi;
    k.tinggiCom = s.hn;
    k.simpang = s.q;
    k.tekuk = jepit(1 - (Math.hypot(s.q, s.hn) - TUNGKAI_MIN) / (TUNGKAI_MAKS - TUNGKAI_MIN), 0, 1);
    k.mundur = s.mundur;
    k.bajak = s.bajak;
    k.rem = s.modeRem === 'seret' ? (m.rem || 0) : 0;
    k.jongkok = s.jongkok;
    k.lompatTekan = halus(0, 0.24, s.tekanLompat);
    k.geser = s.udara || s.jatuh ? 0 : s.geser;
    k.selip = Math.max(Math.abs(k.ski.ki.selip), Math.abs(k.ski.ka.selip));
    k.radius = s.lengkung > 1e-3 ? 1 / s.lengkung : Infinity;
    k.S = s.S;
    k.niat = s.niat;
    k.aMaks = s.aMaks;
    k.sisi = s.sisi;
    k.pendek = s.pendek;
    k.lamaSisi = s.lamaSisi; k.rataSisi = s.rataSisi;
    k.waktuBalik = s.waktuBalik;
    k.waktu = s.waktu;
    k.jarak = s.jarak;
    k.gundukan = s.gundukan || 0;
    k.lepasGigit = s.tergelincir || 0;
    k.siklus = s.siklus ? { jenis: s.siklus, fase: s.faseSiklus, kuat: s.kuatSiklus, daki: s.daki } : null;
    if (s.udara) {
      const u = s.udara;
      k.udara = { waktu: u.waktu, sisa: u.sisa, puncak: u.puncak, putar: -u.putar, salto: -u.salto, grab: u.grab, kemas: u.kemas, adaSalto: u.adaSalto };
    } else k.udara = null;
    k.menumpang = s.rail
      ? { jenis: s.rail.jenis, id: s.rail.id, s: s.rail.s, panjang: s.rail.panjang, arah: s.rail.o.arah, goyang: s.rail.goyang }
      : s.tumpang;
    if (!s.udara && !s.jatuh) {
      tambah(a1, C, F, -1);
      qArah(Q, a1, f);
    }
    k.mode = s.jatuh ? (s.jatuh.fase === 'bangun' ? 'bangun' : 'jatuh')
      : s.udara ? 'udara' : s.rail ? 'rail' : s.tumpang ? s.tumpang.jenis
        : s.siklus ? s.siklus : k.laju < 0.35 ? 'diam' : s.modeRem === 'seret' ? 'rem'
          : s.bajak > 0.15 ? 'bajak' : s.jongkok > 0.55 && Math.abs(s.niat) < 0.6 ? 'jongkok' : 'luncur';
  }

  function taruh(x, z, arah = 0, kecepatan = 0, dalam = false) {
    s.arah = arah; s.arahLaju = arah; s.dArah = 0;
    s.udara = null; s.jatuh = null; s.rail = null; s.tumpang = null; s.berdiri = null; s.siklus = null; s.kuatSiklus = 0; s.wSkating = 0; s.daki = 0;
    s.q = 0; s.dq = 0; s.ddq = 0; s.p = 0.02; s.dp = 0; s.dhn = 0; s.alfa = 0; s.dalfa = 0;
    s.tepi = 0; s.dtepi = 0; s.S = 0; s.Nm = G; s.tekan = 1; s.mundur = false; s.niat = 0; s.bajak = 0; s.bukaBajak = halus(0.08, 0.5, kecepatan); s.modeRem = null;
    s.tekanLompat = 0; s.dorongLompat = 0; s.tergelincir = 0; s.puncakS = 0; s.jongkok = 0; s.sisi = 0; s.pendek = 0; s.gundukan = 0; s.bibir = 0; s.dekatBibir = 0; s.susul = null;
    setel(t, -Math.sin(arah), 0, -Math.cos(arah));
    sampelMedan(x, z, 0);
    basis();
    setel(F, x, tinggi(x, z), z);
    s.hn = 0.88; s.hRef = 0.88; s.dhRef = 0; s.ayun = 0;
    for (let i = 0; i < 3; i++) { C[i] = F[i] + n[i] * s.hn + f[i] * s.p; V[i] = f[i] * kecepatan; VF[i] = V[i]; }
    salin(t, f);
    silang(l, t, n);
    if (medan.permukaan) medan.permukaan(x, z, tanah);
    if (!dalam) keadaan.kejadian = [];
    titipan = [];
    terbitkan(MASUKAN_KOSONG);
    return keadaan;
  }

  function langkah(dt, masukan = MASUKAN_KOSONG) {
    keadaan.kejadian = [];
    if (!(dt > 0)) return keadaan;
    keadaan.kejadian = titipan; titipan = [];
    const lama = dt; // yang dilalui dudukan lift, juga saat dipercepat
    dt = Math.min(dt, 0.1);
    halusUdara = 1 - Math.exp(-dt / 0.13);
    dtTerbit = dt;
    if (medan.permukaan) medan.permukaan(F[0], F[2], tanah);
    if (s.tumpang) {
      langkahTumpang(dt, lama);
      s.waktu += dt;
      terbitkan(masukan);
      return keadaan;
    }
    // Jumlah langkah dibulatkan ke atas supaya sisa waktu tak menumpuk jadi getar antarframe.
    const belok = masukan.belok || 0;
    s.lajuBelok = (belok - s.belokLama) / dt; s.belokLama = belok;
    const banyak = Math.max(1, Math.ceil(dt / LANGKAH - 1e-6));
    const h = dt / banyak;
    for (let i = 0; i < banyak; i++) {
      s.waktu += h;
      bacaNiat(masukan, h);
      if (s.jatuh) langkahJatuh(h, masukan);
      else if (s.rail) langkahRail(h, masukan);
      else if (s.udara) langkahUdara(h, masukan);
      else langkahSalju(h, masukan);
    }
    terbitkan(masukan);
    return keadaan;
  }

  taruh(0, 0, 0, 0);
  return {
    langkah, taruh, keadaan, tubuh: T,
    jatuhkan: (sebab = 'tabrakan', dorongan = null) => {
      if (dorongan) tambah(V, V, dorongan);
      const kini = keadaan.kejadian;
      keadaan.kejadian = titipan;
      jatuhkan(sebab);
      keadaan.kejadian = kini;
    },
    // Lift: tumpangi({jenis:'kursi'|'gondola'|'tarik', pos, arah, fase, ...}) lalu ubah isi objek itu tiap langkah.
    tumpangi: (data) => {
      s.tumpang = data;
      data.awal = true;
      titipan = [];
      s.udara = null; s.jatuh = null; s.rail = null; s.siklus = null;
      return data;
    },
    turun: (kecepatan = 1.5) => {
      const d = s.tumpang;
      if (d) taruh(d.pos[0], d.pos[2], d.arah, kecepatan, true);
    },
    energi: () => 0.5 * dot(V, V) + G * C[1],
  };
}
