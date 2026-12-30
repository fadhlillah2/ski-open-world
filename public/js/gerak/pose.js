// Gerak tubuh prosedural: keadaan fisika -> rotasi dunia tiap tulang relatif pose kanonik.
// Urutan kerja: tujuan sikap per mode dicampur, dihaluskan pegas per sendi, badan atas dipasang,
// pinggul diletakkan supaya pusat massa tubuh jatuh di com fisika, lalu kedua tungkai
// diselesaikan dengan IK yang memegang pergelangan di dalam sepatu.
import {
  jepit, halus, campur, dot, panjang, setel, salin, tambah, silang, satuan, bungkus,
  qKali, qPutar, qBalik, qSumbu, qBasis, qArah, qSlerp, derau, buatAcak,
} from '../fisika/mat.js';
import { TULANG, IDX, OFSET, PERGELANGAN, PANJANG_TONGKAT } from './rangka.js';

const RAD = Math.PI / 180;
const PAHA = panjang(OFSET[IDX.betis_ka]), BETIS = panjang(OFSET[IDX.kaki_ka]);
const LENGAN = panjang(OFSET[IDX.hasta_ka]), HASTA = panjang(OFSET[IDX.tangan_ka]);
const TUNGKAI_PANJANG = (PAHA + BETIS) * 0.988, TUNGKAI_LEMBUT = TUNGKAI_PANJANG - 0.035, TUNGKAI_PENDEK = 0.40;

// Saluran sikap. yaw/roll/angguk relatif kerangka dasar (arah ski, tegak lereng); tangan relatif bahu.
const S = {
  pYaw: 0, pRoll: 1, pAngguk: 2, dYaw: 3, dRoll: 4, dAngguk: 5, kYaw: 6, kAngguk: 7, kRoll: 8,
  kaX: 9, kaY: 10, kaZ: 11, kiX: 12, kiY: 13, kiZ: 14, sikuKa: 15, sikuKi: 16,
  tKaA: 17, tKaX: 18, tKiA: 19, tKiX: 20, tinggi: 21, sampingP: 22, bahu: 23,
};
const NS = 24, NR = 18;
// [omega, redaman] per saluran: badan atas lebih berat dan lambat daripada tangan dan kepala.
const PEGAS = [
  [15, 0.95], [16, 0.95], [12, 0.9], [9.5, 0.85], [11.5, 0.85], [9, 0.85], [8.5, 0.8], [9, 0.8], [8, 0.8],
  [10, 0.62], [10, 0.6], [9.5, 0.62], [9.6, 0.6], [10.4, 0.62], [9.2, 0.6], [8, 0.8], [8, 0.8],
  [14, 0.6], [9, 0.55], [13.6, 0.6], [9.3, 0.55], [8, 0.9], [9, 0.9], [8, 0.8],
];
// Nama tulang per sisi disiapkan sekali; merangkainya tiap bingkai mahal saat orangnya puluhan.
const SISI = ['ka', 'ki'];
const TULANG_TUNGKAI = [['paha_ka', 'betis_ka'], ['betis_ka', 'kaki_ka'], ['paha_ki', 'betis_ki'], ['betis_ki', 'kaki_ki']];
const NAMA = Object.fromEntries(['bahu', 'betis', 'hasta', 'kaki', 'lengan', 'paha', 'tangan'].map((n) => [n, { ka: n + '_ka', ki: n + '_ki' }]));
// Sikap tiap grab. pegang: tangan -> [ski, x, z] titik pegang (m, kerangka ski); ka, ki: letak ski dari pusat massa menurut badan
// [samping, naik, maju, angguk ujung ke atas, belok ke kiri, miring ke kiri]; sikap: [angguk dada, angguk pinggul, hadap, miring] (derajat).
const GRAB = {
  safety: { pegang: { ka: ['ka', 0.05, -0.02] }, ka: [0.2, -0.32, 0.28, 0, 0, -10], ki: [-0.09, -0.46, 0.14, 9, -1, -6], sikap: [80, 48, -16, 24] },
  mute: { pegang: { ki: ['ka', 0.05, -0.18] }, ka: [-0.01, -0.2, 0.42, 15, 22, -10], ki: [-0.12, -0.44, 0.08, 8, -11, 0], sikap: [87, 52, -38, -3] },
  japan: { pegang: { ki: ['ka', 0.05, -0.12] }, ka: [-0.01, -0.15, 0.38, 0, 21, -19], ki: [-0.15, -0.46, 0.08, 7, -8, 0], sikap: [83, 46, -44, -9] },
  tail: { pegang: { ka: ['ka', 0.03, 0.55] }, ka: [0.22, -0.36, -0.07, -42, 3, -5], ki: [-0.09, -0.43, 0, -20, 1, 1], sikap: [38, 14, -56, 20] },
  nose: { pegang: { ki: ['ki', -0.03, -0.5] }, ka: [0.1, -0.5, 0.19, 18, 0, 1], ki: [-0.16, -0.38, 0.36, 40, 5, -3], sikap: [91, 55, -13, -23] },
  truckdriver: { pegang: { ka: ['ka', 0.05, -0.42], ki: ['ki', -0.05, -0.42] }, ka: [0.17, -0.42, 0.36, 34, 0, 0], ki: [-0.17, -0.42, 0.36, 34, 0, 0], sikap: [92, 56, 0, 0] },
};
const MODE = ['luncur', 'jongkok', 'bajak', 'rem', 'tongkat', 'skating', 'diam', 'udara', 'rail', 'jatuh', 'bangun', 'duduk', 'kursi', 'gondola', 'tarik'];

// Bagian massa (de Leva, dibulatkan; kaki termasuk sepatu).
const MASSA = { kepala: 0.085, dada: 0.3, perut: 0.115, pinggul: 0.105, lengan: 0.028, hasta: 0.024, paha: 0.105, betis: 0.047, kaki: 0.033 };

export function buatGerak(opsi = {}) {
  const G = {
    kemahiran: 0.9, sikap: 0.5, agresif: 0.6, benih: 1, tanganTinggi: 0, tanganLebar: 0, bungkuk: 0,
    condongKebiasaan: null, tongkat: true, ...opsi,
  };
  const acak = buatAcak(G.benih * 1013 + 7);
  // Kebiasaan tetap per orang: tak ada yang simetris sempurna.
  const biasa = {
    yaw: (acak() - 0.5) * 5 * RAD, roll: (G.condongKebiasaan ?? (acak() - 0.5) * 3.5) * RAD,
    angguk: (acak() - 0.5) * 7 * RAD + G.bungkuk * 10 * RAD,
    kaX: (acak() - 0.5) * 0.05, kaY: (acak() - 0.5) * 0.06, kaZ: (acak() - 0.5) * 0.06,
    kiX: (acak() - 0.5) * 0.05, kiY: (acak() - 0.5) * 0.06, kiZ: (acak() - 0.5) * 0.06,
    ayun: 0.8 + acak() * 0.4, pisah: 0.85 + acak() * 0.3, tempo: 0.9 + acak() * 0.2, buka: 0.6 + acak() * 0.8,
    bahu: (acak() - 0.5) * 0.14, sandar: acak() < 0.5 ? -1 : 1, santai: Math.floor(acak() * 3), gantiTangan: 14 + (G.benih * 5) % 13,
  };
  const km = G.kemahiran;
  // Pemain menengah menggantung tangannya rapat ke badan, tongkat hampir tegak (rekaman: 0,95 kali torso).
  const gantung = halus(0.35, 0.5, km) * (1 - halus(0.6, 0.8, km)) * jepit(0.9 - 0.7 * G.tanganLebar, 0, 1);
  const celah = 0.36 - 0.2 * gantung; // m dari tengah dada; lebih dekat dari ini tangan mulai ditahan supaya lengan tak menempel di rusuk

  const rot = new Float32Array(TULANG.length * 4);
  const pose = {
    pinggul: [0, 1, 0], rot,
    ski: { ki: { pos: [0, 0, 0], quat: [0, 0, 0, 1] }, ka: { pos: [0, 0, 0], quat: [0, 0, 0, 1] } },
    tongkat: { ki: { pos: [0, 0, 0], quat: [0, 0, 0, 1] }, ka: { pos: [0, 0, 0], quat: [0, 0, 0, 1] } },
    tanpaSki: false, kejadian: [],
  };

  const nilai = new Float64Array(NS), laju = new Float64Array(NS), tujuan = new Float64Array(NS), P = new Float64Array(NS);
  const bobot = Object.fromEntries(MODE.map((m) => [m, 0]));
  let waktu = acak() * 200, awal = true, // tiap orang mulai di titik lain, supaya antrean tidak bergerak serempak
    wajah = 0, tatapan = 0, sisiToleh = 0, wUdara = 0, wJatuh = 0, wDuduk = 0, ambil = 0, wAmbil = 0, sisiDuduk = 1, duduk = 0, lajuDuduk = 0;
  let acakBelok = 0, acakBelok2 = 0, tampilBelok = 0, tampilBelok2 = 0, sisiLama = 0, lamaSisi = 0, puncak = 0, koreksi = 0, vLama = null;
  // Tiap belokan menarik simpangan sikap baru; r = yang tampak, t = tujuannya, w = kelambatan tiap saluran.
  const ragam = { r: new Float64Array(NR), t: new Float64Array(NR), w: new Float64Array(NR).fill(0.3), sisi: { 1: new Float64Array(NR), [-1]: new Float64Array(NR) } };
  const oleng = { x: 1, lama: 1, sisi: 1, kuat: 0, jeda: 1 + acak() * 4, e: 0 };
  let faseLama = 0, napas = acak() * 6, lelah = 0, fokus = 0, fokusSasar = 0, tunduk = 0, tundukSasar = 0, jedaLurus = 1, jedaFokus = 2;
  let wGrab = 0, wKaki = 0, grabKaki = null; // grab: isyarat, lalu kaki; grabKaki = jenis terakhir
  const sikapGrab = { ka: [], ki: [] }; // letak dan sikap tiap ski di kerangka badan, mengejar jenis yang dipilih
  const grabW = { ka: 0, ki: 0 }, grabO = { ka: null, ki: null }; // bobot dan titik pegang (kerangka badan) tiap tangan
  const tarik = { ka: [0, 0, 0], ki: [0, 0, 0] }; // ski ditarik ke tangan yang belum sampai (kerangka badan)
  let mendarat = 0, tolak = 0, geserP = [0, 0.05], majuP = 0, tinggiLama = 0, badanBebas = null;
  const percepatan = [0, 0, 0];
  const tancap = { ka: null, ki: null };
  let jedaTancap = 0, sudahTancap = false;
  const aTongkat = { ka: null, ki: null };
  const siku = { ka: null, ki: null }, relTangan = { ka: null, ki: null };

  // vektor kerja
  const putarB = [0, 0, 0, 1], Blalu = [0, 0, 0, 1]; // putaran badan sejak langkah lalu, hanya di udara dan saat terguling
  const bu = [0, 1, 0], bf = [0, 0, -1], br = [1, 0, 0], B = [0, 0, 0, 1], qa = [0, 0, 0, 1], qb = [0, 0, 0, 1];
  const v1 = [0, 0, 0], v2 = [0, 0, 0], v3 = [0, 0, 0], v4 = [0, 0, 0], v5 = [0, 0, 0], v6 = [0, 0, 0];
  const R = {};
  for (const t of TULANG) R[t] = [0, 0, 0, 1];
  const J = {};
  for (const t of TULANG) J[t] = [0, 0, 0];
  const pergelangan = { ka: [0, 0, 0], ki: [0, 0, 0] };
  const skiB = { ka: { u: [0, 1, 0], d: [0, 0, -1], s: [1, 0, 0] }, ki: { u: [0, 1, 0], d: [0, 0, -1], s: [1, 0, 0] } };
  const com = [0, 0, 0];

  function pegas(i, sasar, dt) {
    const w = PEGAS[i][0], z = PEGAS[i][1];
    // Langkah eksak-implisit supaya stabil pada dt besar.
    const f = 1 + 2 * dt * z * w, oo = w * w, hoo = dt * oo, hhoo = dt * hoo, det = 1 / (f + hhoo);
    const x = (f * nilai[i] + dt * laju[i] + hhoo * sasar) * det;
    laju[i] = (laju[i] + hoo * (sasar - nilai[i])) * det;
    nilai[i] = x;
  }

  // ---- sikap per mode ----
  function dasar(p, k, c) {
    const kaku = 1 - km;
    const sg = Math.sign(c.phi) || 1;
    // Ukuran gerak lengan tumbuh cepat di condong kecil: belokan ringan tetap terbaca, hanya lebih kecil.
    const lean = campur(Math.abs(c.phi), 0.62 * (1 - Math.exp(-Math.abs(c.phi) / 0.24)), km);
    const hadap = c.hadap;
    p[S.dYaw] = hadap + biasa.yaw;
    p[S.pYaw] = hadap * campur(0.75, 0.4, km) + biasa.yaw * 0.4;
    const kd = campur(0.72, 0.4, km) + 0.07 * tampilBelok - 0.3 * c.alur; // rebah serempak di awal, makin menekuk ke luar di akhir
    const phiMaju = c.phi + jepit(k.lajuCondong * 0.05, -0.12, 0.12);
    p[S.dRoll] = c.tegak + kd * (phiMaju - c.tegak) + biasa.roll;
    p[S.pRoll] = c.tegak + campur(0.75, 0.58, km) * (phiMaju - c.tegak) + biasa.roll * 0.5;
    const tekuk = k.tekuk;
    // Badan atas ikut tegak saat ganti tepi dan melipat di akhir belokan.
    let angguk = campur(20, 23, km) + 8 * c.lipat * km + (tekuk - 0.25) * 42 - campur(2, 12, km) * c.buka + 6 * c.akhir * km + 13 * c.alur + 7 * G.agresif - 7 * (G.sikap - 0.5) + 4 * tampilBelok2 + 5 * halus(6, 18, c.v);
    if (km < 0.45) angguk += 8 * (0.45 - km) / 0.45 * (1 + derau(waktu * 0.6, 3));
    p[S.dAngguk] = angguk * RAD + biasa.angguk;
    p[S.pAngguk] = p[S.dAngguk] * 0.45;
    p[S.kYaw] = 0; p[S.kAngguk] = 0;
    p[S.kRoll] = 0.22 * (p[S.dRoll] - c.tegak);
    // Tangan di depan dan rendah. Di dalam belokan tangan luar terangkat melebar dan tongkatnya terayun keluar,
    // tangan dalam turun dengan tongkat hampir tegak menyusuri salju (terlihat jelas di rekaman).
    const rapuh = kaku * 0.06 * derau(waktu * 1.3, 11);
    const depan = campur(0.2, 0.28, km), turun = campur(-0.2, -0.34, km) + G.tanganTinggi * 0.07;
    const lebarT = campur(0.42, 0.33, km) - 0.13 * gantung + G.tanganLebar * 0.06;
    // Belokan yang ditahan lama: lengan luar turun lagi dan tenang.
    const ayunan = campur(1, 0.45, halus(0.6, 1.5, lamaSisi));
    const a = campur(42, 50, km) * RAD, angkat = biasa.ayun * (1 + 0.35 * tampilBelok);
    for (const [X, siku, A, O, luar, dalam, b0] of [
      [S.kaX, S.sikuKa, S.tKaA, S.tKaX, sg < 0 ? lean * ayunan : 0, sg > 0 ? lean : 0, biasa.kaX],
      [S.kiX, S.sikuKi, S.tKiA, S.tKiX, sg > 0 ? lean * ayunan : 0, sg < 0 ? lean : 0, biasa.kiX]]) {
      const kiri = X === S.kiX, sapu = kiri ? c.sapuKi : c.sapuKa, imbal = kiri ? c.sapuKa : c.sapuKi;
      // Tangan tak pernah diam terbuka: sesekali merapat ke badan, masing-masing dengan waktunya sendiri.
      const rapat = halus(-0.1, 0.8, derau(waktu * 0.42, kiri ? 13 : 14)) * (1 - 0.7 * luar);
      p[X] = lebarT + b0 + campur(0.15, 0.3, km) * (1 - 0.6 * gantung) * luar * (1 - sapu) - 0.16 * sapu + campur(0.04, 0.16, km) * dalam + 0.05 * imbal - 0.05 * rapat;
      p[X + 1] = turun + (kiri ? biasa.kiY - rapuh : biasa.kaY + rapuh) - 0.09 * gantung - 0.01 * sapu + ((0.17 - 0.1 * gantung) * luar - campur(0.07, 0.14, km) * dalam) * angkat - 0.05 * rapat;
      p[X + 2] = depan + 0.05 * km + (kiri ? biasa.kiZ : biasa.kaZ) - 0.1 * luar + 0.12 * sapu;
      // Saat ganti tepi kedua tangan turun setinggi pinggang dengan siku menekuk ke luar.
      // Meluncur lurus pun orang tak mematung: tiap tangan hanyut sendiri, tongkat ikut terbuka dan menutup.
      const hanyut = c.lurus * derau(waktu * 0.55, kiri ? 15 : 16), hanyut2 = c.lurus * derau(waktu * 0.4, kiri ? 17 : 18);
      p[X] += 0.12 * hanyut; p[X + 1] += 0.13 * hanyut2; p[X + 2] += 0.15 * hanyut; p[A] += 0.42 * hanyut2; p[O] += 0.33 * hanyut;
      // Tangan luar menyapu ke depan dan naik sepanjang belokan, tangan dalam turun dan tertinggal.
      const al = c.alur * biasa.ayun * (1 + 0.3 * (kiri ? tampilBelok2 : tampilBelok));
      if (luar) { p[X] += 0.02 * al; p[X + 1] += 0.05 * al; p[X + 2] += 0.17 * al; p[A] -= 0.35 * al; } else { p[X] -= 0.08 * al; p[X + 1] -= 0.1 * al; p[X + 2] -= 0.06 * al; p[A] += 0.3 * al; }
      const bk = c.buka * biasa.buka * (1 + 0.5 * (kiri ? tampilBelok : tampilBelok2)) * km;
      p[X] -= 0.03 * bk; p[X + 1] -= 0.06 * bk; p[X + 2] -= 0.03 * bk;
      // Di belokan landai siku tinggal dekat rusuk; keduanya mengembang ke samping tampak seperti bertolak pinggang.
      p[siku] = 0.95 - 0.35 * c.landai * (1 - sapu) + 0.9 * sapu - 0.5 * gantung * (1 - 2 * sapu) + 0.35 * bk + 0.5 * luar + (kiri ? -0.1 * tampilBelok2 : 0.1 * tampilBelok);
      p[A] = a + 0.25 * luar + 0.22 * rapat - 0.3 * dalam + 0.1 * (kiri ? tampilBelok2 : tampilBelok) - 0.3 * bk;
      // Kedua batang membuka ke belakang dan ke luar (rekaman: 26 derajat dari sumbu badan, tengah separuhnya 14-38); tiap pergelangan mengayunnya dengan waktunya sendiri.
      const ayunT = derau(waktu * 0.7, kiri ? 25 : 26), bukaT = derau(waktu * 0.45, kiri ? 27 : 28);
      p[A] += 0.4 * ayunT * km;
      p[O] = campur(0.3, 0.36, km) - 0.2 * gantung + 0.3 * luar * angkat + 0.42 * sapu - 0.1 * dalam - 0.2 * imbal + 0.2 * bukaT * km;
    }
    const ayunB = c.lurus * derau(waktu * 0.32, 19);
    p[S.dRoll] += 0.05 * ayunB; p[S.pRoll] -= 0.04 * ayunB; p[S.dYaw] += 0.07 * c.lurus * derau(waktu * 0.38, 20);
    // Pusat massa rangka berdiri 6-8 cm di atas batas tungkai fisika; tanpa selisih ini lututnya selalu setengah jongkok.
    // Tekanan saat berpindah tepi diserap sebagian oleh pinggang dan bahu, jadi lutut tak ikut jongkok dalam; di mogul dan
    // sesudah mendarat tetap diserap lutut.
    const serap = 0.35 * jepit(tekuk - 0.12, 0, 0.35) * (1 - k.tanah.gundukan) * (1 - k.jongkok) * km;
    // Tiap belokan punya dalamnya sendiri: ada yang ditekuk sampai paha hampir mendatar di akhir, ada yang nyaris berdiri.
    const turunB = (0.10 + 0.07 * tampilBelok2) * km * Math.max(c.akhir, 0.8 * jepit(2 * c.alur, 0, 1)) * (1 - k.tanah.gundukan) * (1 - k.jongkok);
    p[S.tinggi] = (0.075 + 0.07 * c.buka * km + serap - turunB) * (1 - Math.min(1, 1.5 * mendarat)) * (1 - 1.4 * k.lompatTekan); p[S.sampingP] = 0.03 * ayunB + 0.03 * c.lurus * ragam.r[13] * km; p[S.bahu] = 0;
  }
  function tegakDiam(p, k, c) {
    dasar(p, k, c);
    const pelan = derau(waktu * 0.17, G.benih + 31), pelan2 = jepit(1.8 * derau(waktu * 0.07, G.benih + 32) + 0.5 * biasa.sandar, -1.1, 1.1); // tumpuan kaki berpindah
    p[S.dYaw] = 0.12 * pelan + biasa.yaw + jepit(c.hadap, -0.5, 0.5) * 0.7; p[S.pYaw] = 0.05 * pelan;
    p[S.dRoll] = c.tegak + 0.04 * pelan2 + biasa.roll; p[S.pRoll] = c.tegak - 0.06 * pelan2;
    p[S.bahu] = -0.05;
    p[S.sampingP] = 0.035 * pelan2;
    p[S.dAngguk] = (13 + 3 * pelan) * RAD + biasa.angguk * 0.6; p[S.pAngguk] = 5 * RAD;
    p[S.kaX] = 0.3; p[S.kiX] = 0.29 + 0.02 * pelan; p[S.kaY] = -0.33 - 0.03 * pelan; p[S.kiY] = -0.34 + 0.03 * pelan2;
    p[S.kaZ] = 0.26; p[S.kiZ] = 0.24;
    p[S.tKaA] = 4 * RAD; p[S.tKiA] = 7 * RAD; p[S.tKaX] = 0.1; p[S.tKiX] = 0.13;
    p[S.tinggi] = 0.06;
    p[S.sikuKa] = 0.45; p[S.sikuKi] = 0.45;
  }

  const isi = {
    luncur: (p, k, c) => {
      dasar(p, k, c);
      tambahRagam(p, c);
      // Ancang-ancang lompat: tangan ditarik ke belakang lalu diayun naik saat kaki melepas.
      const an = k.lompatTekan * (1 - 0.5 * Math.min(1, Math.abs(k.S)));
      if (an > 0) { p[S.kaZ] -= 0.2 * an; p[S.kiZ] -= 0.18 * an; p[S.kaY] -= 0.05 * an; p[S.kiY] -= 0.05 * an; p[S.dAngguk] += 0.12 * an; }
      ayunTancap(p, 'ka', k); ayunTancap(p, 'ki', k);
    },
    jongkok: (p, k, c) => {
      dasar(p, k, c);
      p[S.dYaw] *= 0.4; p[S.pYaw] *= 0.4;
      p[S.dAngguk] = (70 + 3 * derau(waktu * 0.5, 4)) * RAD + biasa.angguk * 0.4;
      p[S.pAngguk] = 48 * RAD;
      p[S.dRoll] = c.tegak + 0.75 * (c.phi - c.tegak);
      p[S.kaX] = 0.1 + biasa.kaX * 0.4; p[S.kiX] = 0.1 + biasa.kiX * 0.4;
      p[S.kaY] = -0.16 + biasa.kaY * 0.4; p[S.kiY] = -0.17 + biasa.kiY * 0.4;
      p[S.kaZ] = 0.39; p[S.kiZ] = 0.375;
      p[S.sikuKa] = 0.05; p[S.sikuKi] = 0.08;
      p[S.tKaA] = 84 * RAD; p[S.tKiA] = 83 * RAD; p[S.tKaX] = 0.36; p[S.tKiX] = 0.36; // batang di sisi rusuk, terjepit ketiak
      p[S.bahu] = 0.12;
    },
    bajak: (p, k, c) => {
      dasar(p, k, c);
      p[S.dAngguk] = campur(24, 26, km) * RAD + biasa.angguk + (k.tekuk - 0.25) * 0.5;
      p[S.pAngguk] = p[S.dAngguk] * 0.4;
      // Pemula condong hampir sebagai satu batang; yang lebih cakap menekan ski luar dengan badan ke luar.
      p[S.dRoll] = c.tegak - campur(0.03, 0.15, km) * k.niat + campur(0.8, 0.3, km) * (c.phi - c.tegak) + 0.05 * derau(waktu * 0.7, 5) * (1 - km);
      const kaku = 1 - km;
      const lebar = 0.31 + 0.04 * kaku + 0.04 * G.tanganLebar, tinggi = -0.35 + 0.04 * kaku + 0.05 * G.tanganTinggi;
      p[S.kaX] = lebar + 0.05 * derau(waktu * 0.6, 23); p[S.kiX] = lebar + 0.05 * derau(waktu * 0.55, 24);
      p[S.kaY] = tinggi + 0.05 * derau(waktu * 0.8, 21); p[S.kiY] = tinggi + 0.05 * derau(waktu * 0.7, 22);
      p[S.sikuKa] = 0.4; p[S.sikuKi] = 0.36;
      p[S.kaZ] = 0.27; p[S.kiZ] = 0.25;
      p[S.tKaA] = 46 * RAD; p[S.tKiA] = 43 * RAD; p[S.tKaX] = 0.3; p[S.tKiX] = 0.3;
      p[S.bahu] = 0.05 * kaku;
      tambahRagam(p, c);
    },
    rem: (p, k, c) => {
      dasar(p, k, c);
      // Badan atas tetap menghadap laju saat kedua ski melintang.
      p[S.dRoll] = c.tegak + 0.22 * (c.phi - c.tegak);
      p[S.pRoll] = c.tegak + 0.5 * (c.phi - c.tegak);
      p[S.dAngguk] = (30 + (k.tekuk - 0.25) * 45) * RAD + biasa.angguk;
      // Awal gerusan paling dalam; badan berdiri dan tangan turun seiring laju habis.
      const keras = halus(1.5, 12, c.v);
      p[S.dAngguk] += (12 * keras - 6) * RAD; p[S.dYaw] += 0.12 * (keras - 0.5) * Math.sign(c.hadap);
      p[S.pAngguk] = p[S.dAngguk] * 0.45;
      const kaBawah = c.phi < 0; // tangan di sisi bawah lereng turun ke luar
      const lebar = 0.29 + 0.04 * keras + 0.04 * G.tanganLebar, tinggi = -0.37 + 0.03 * keras + 0.05 * G.tanganTinggi;
      p[S.kaX] = lebar + (kaBawah ? 0.05 : 0); p[S.kiX] = lebar + (kaBawah ? 0 : 0.05);
      p[S.kaY] = tinggi - (kaBawah ? 0.04 : -0.04); p[S.kiY] = tinggi - (kaBawah ? -0.04 : 0.04);
      p[S.sikuKa] = 0.42; p[S.sikuKi] = 0.38;
      p[S.kaZ] = 0.26; p[S.kiZ] = 0.27;
      p[S.tKaX] = 0.3; p[S.tKiX] = 0.3;
      // Ski menggerus dan tersendat: badan ikut terguncang, tangan mencari imbang.
      const guncang = halus(1, 7, c.v) * (1.3 - 0.4 * km);
      p[S.tinggi] = 0.05 + 0.022 * guncang * derau(waktu * 3.1, 81);
      p[S.dRoll] += 0.07 * guncang * derau(waktu * 1.7, 82); p[S.pRoll] += 0.05 * guncang * derau(waktu * 2.3, 83);
      p[S.dAngguk] += 0.09 * guncang * derau(waktu * 1.5, 84); p[S.dYaw] += 0.09 * guncang * derau(waktu * 1.2, 85);
      p[S.kaY] += guncang * 0.09 * derau(waktu * 1.8, 86); p[S.kiY] += guncang * 0.09 * derau(waktu * 1.6, 87);
      // Lengan terlempar melebar hanya sekejap, kiri dan kanan bergantian.
      const lempar = guncang * derau(waktu * 0.9, 90);
      p[S.kaX] += 0.16 * Math.max(0, lempar); p[S.kiX] += 0.16 * Math.max(0, -lempar);
      p[S.kaZ] += 0.06 * guncang * derau(waktu * 1.4, 88); p[S.kiZ] += 0.06 * guncang * derau(waktu * 1.5, 89);
    },
    tongkat: (p, k, c) => {
      dasar(p, k, c);
      const f = k.siklus ? k.siklus.fase : 0;
      const raih = halus(0, 0.24, f) * (1 - halus(0.28, 0.42, f)) + halus(0.78, 1, f) * 0.35;
      const dorong = halus(0.26, 0.6, f) * (1 - halus(0.64, 0.95, f));
      p[S.dYaw] = biasa.yaw; p[S.pYaw] = 0;
      p[S.dAngguk] = (22 + 30 * dorong - 4 * raih) * RAD + biasa.angguk;
      p[S.pAngguk] = p[S.dAngguk] * 0.5;
      p[S.kaX] = p[S.kiX] = 0.3 + 0.03 * dorong;
      p[S.kaY] = -0.3 + 0.2 * raih - 0.18 * dorong; p[S.kiY] = -0.31 + 0.2 * raih - 0.17 * dorong;
      p[S.kaZ] = 0.26 + 0.18 * raih - 0.44 * dorong; p[S.kiZ] = 0.25 + 0.19 * raih - 0.43 * dorong;
      p[S.tKaA] = (30 - 26 * raih + 34 * dorong) * RAD; p[S.tKiA] = (31 - 26 * raih + 33 * dorong) * RAD;
      p[S.tKaX] = p[S.tKiX] = 0.08;
      p[S.sikuKa] = p[S.sikuKi] = 0.4;
      p[S.tinggi] = 0.03 * raih - 0.05 * dorong;
    },
    skating: (p, k, c) => {
      dasar(p, k, c);
      const f = k.siklus ? k.siklus.fase : 0;
      // >0: berat di ski kiri. Badan sudah pindah ke ski berikutnya sewaktu tungkai pendorong lurus.
      const daki = (k.siklus && k.siklus.daki) || 0, pindah = Math.cos(2 * Math.PI * (f - campur(0.12, 0.25, daki)));
      // Dorongan tongkat dua tangan sekali tiap siklus; di tanjakan tangan bergantian.
      const raih = f > 0.5 ? halus(0.6, 0.96, f) : 1 - halus(0.03, 0.17, f);
      const dorong = halus(0.04, 0.36, f) * (1 - halus(0.42, 0.82, f));
      p[S.sampingP] = -0.105 * pindah;
      p[S.dYaw] = 0.17 * pindah + biasa.yaw; p[S.pYaw] = 0.12 * pindah;
      p[S.dRoll] = c.tegak - 0.09 * pindah; p[S.pRoll] = c.tegak + 0.05 * Math.sin(2 * Math.PI * f);
      p[S.dAngguk] = (28 + campur(13 * dorong - 3 * raih, 4 * Math.cos(4 * Math.PI * f), daki)) * RAD + biasa.angguk;
      p[S.pAngguk] = p[S.dAngguk] * 0.5;
      const a = 0.17 * biasa.ayun, b = biasa.ayun;
      p[S.kaX] = p[S.kiX] = 0.33;
      p[S.kaZ] = campur(0.24 + (0.18 * raih - 0.4 * dorong) * b, 0.16 + a * pindah, daki);
      p[S.kiZ] = campur(0.23 + (0.19 * raih - 0.39 * dorong) * b, 0.16 - a * pindah, daki);
      p[S.kaY] = campur(-0.31 + (0.16 * raih - 0.15 * dorong) * b, -0.3 + 0.06 * pindah, daki);
      p[S.kiY] = campur(-0.32 + (0.17 * raih - 0.14 * dorong) * b, -0.3 - 0.06 * pindah, daki);
      p[S.tKaA] = campur(34 - 28 * raih + 32 * dorong, 54 - 16 * pindah, daki) * RAD;
      p[S.tKiA] = campur(35 - 28 * raih + 31 * dorong, 54 + 16 * pindah, daki) * RAD;
      p[S.tKaX] = p[S.tKiX] = campur(0.12, p[S.tKaX], daki);
      tambahRagam(p, c);
      if (f < faseLama - 0.5) ragamBaru(1); // tiap langkah skating sedikit lain
      faseLama = f;
      p[S.tinggi] = campur(0.035 + 0.025 * Math.cos(4 * Math.PI * f), 0.025 * Math.cos(4 * Math.PI * (f - 0.06)) - 0.05, daki);
    },
    // Empat cara beristirahat, dipilih dari benih dan sesekali berganti, supaya orang yang berdekatan tidak kembar.
    diam: (p, k, c) => {
      tegakDiam(p, k, c);
      const sd = biasa.sandar, cara = Math.floor((G.benih * 0.618) % 1 * 4 + waktu / (2.2 * biasa.gantiTangan)) % 4, pelan = derau(waktu * 0.13, G.benih + 71);
      const [a, sa, aA, aX, b, sb, bA, bX] = sd > 0 ? [S.kaX, S.sikuKa, S.tKaA, S.tKaX, S.kiX, S.sikuKi, S.tKiA, S.tKiX] : [S.kiX, S.sikuKi, S.tKiA, S.tKiX, S.kaX, S.sikuKa, S.tKaA, S.tKaX];
      if (cara === 0) { // lengan tergantung, tongkat terseret miring ke belakang
        p[a] = 0.23; p[a + 1] = -0.48; p[a + 2] = 0.05 + 0.04 * pelan; p[sa] = 0.3; p[aA] = 40 * RAD; p[aX] = 0.3;
        p[b] = 0.27; p[b + 1] = -0.45; p[b + 2] = 0.14; p[sb] = 0.35; p[bA] = 32 * RAD; p[bX] = 0.35;
        p[S.dAngguk] -= 7 * RAD; p[S.tinggi] = 0.08; p[S.dYaw] += 0.15 * sd;
      } else if (cara === 1) { // condong bertumpu pada kedua tongkat di depan
        p[a] = 0.17; p[a + 1] = -0.27 + 0.03 * pelan; p[a + 2] = 0.42; p[sa] = 0.7; p[aA] = -17 * RAD; p[aX] = 0.12;
        p[b] = 0.13; p[b + 1] = -0.3; p[b + 2] = 0.38; p[sb] = 0.6; p[bA] = -15 * RAD; p[bX] = 0.18;
        p[S.dAngguk] += 17 * RAD; p[S.pAngguk] += 9 * RAD; p[S.bahu] = 0.02;
      } else if (cara === 2) { // satu tangan di pinggang, sesekali naik membetulkan kacamata
        const naik = halus(0.45, 0.7, derau(waktu * 0.22, G.benih + 72));
        p[a] = campur(0.2, -0.06, naik); p[a + 1] = campur(-0.4, 0.1, naik); p[a + 2] = campur(0, 0.25, naik); p[sa] = campur(1.1, 0.6, naik); p[aA] = campur(48, 12, naik) * RAD; p[aX] = 0.6;
        p[b] = 0.33; p[b + 1] = -0.3; p[b + 2] = 0.3; p[bA] = -17 * RAD; p[bX] = 0.1;
        p[S.dRoll] -= 0.07 * sd; p[S.dAngguk] -= 3 * RAD + 0.1 * naik; p[S.dYaw] -= 0.12 * sd;
      } else { // kedua tongkat dirapatkan, tangan bertumpuk di atasnya, badan menoleh ke samping
        p[a] = 0; p[a + 1] = -0.26; p[a + 2] = 0.34; p[sa] = 0.55; p[aA] = -17 * RAD; p[aX] = 0;
        p[b] = 0.02; p[b + 1] = -0.33; p[b + 2] = 0.31; p[sb] = 0.5; p[bA] = -17 * RAD; p[bX] = 0;
        p[S.dYaw] += (0.4 + 0.12 * pelan) * sd; p[S.pYaw] += 0.12 * sd;
      }
    },
    udara: (p, k, c) => {
      dasar(p, k, c);
      const u = k.udara || { waktu: 0, sisa: 1, kemas: 0, putar: 0 };
      const siap = halus(0.45, 0.12, u.sisa), buka = halus(0.04, 0.3, u.waktu) * (1 - siap);
      const km2 = u.kemas;
      const goyah = (1 - km) * 0.6 + 0.4;
      p[S.dYaw] = biasa.yaw + jepit(c.lajuPutar * -0.05, -0.55, 0.55); p[S.pYaw] = p[S.dYaw] * 0.3;
      p[S.dRoll] = biasa.roll; p[S.pRoll] = 0;
      p[S.dAngguk] = campur(26 + 24 * km2, 32, siap) * RAD + biasa.angguk; p[S.pAngguk] = p[S.dAngguk] * 0.5;
      p[S.kaX] = 0.38 + 0.05 * buka * (1 - km2) * (1.6 - km); p[S.kiX] = 0.37 + 0.08 * buka * (1 - km2);
      p[S.kaY] = -0.24 + 0.03 * buka * (1 - km2) + 0.05 * goyah * Math.sin(waktu * 7.1) * buka;
      p[S.kiY] = -0.23 + 0.09 * buka * (1 - km2) - 0.05 * goyah * Math.sin(waktu * 6.3 + 1) * buka;
      p[S.kaZ] = 0.26 + 0.04 * Math.sin(waktu * 5.7) * buka * goyah; p[S.kiZ] = 0.27;
      p[S.tKaA] = campur(50, 66, buka) * RAD; p[S.tKiA] = campur(50, 62, buka) * RAD;
      p[S.tKaX] = 0.22; p[S.tKiX] = 0.25;
      if (Math.abs(c.lajuPutar) > 2.2 && !u.grab) {
        // Memutar: lengan dirapatkan, sisi arah putar menarik ke belakang.
        const pt = Math.sign(c.lajuPutar);
        p[S.kaX] = 0.3; p[S.kiX] = 0.3;
        p[S.kaZ] = 0.2 + 0.12 * pt; p[S.kiZ] = 0.2 - 0.12 * pt;
      }
      if (!u.adaSalto && !u.grab) { // ayunan tangan sesudah tolakan
        const ay = halus(0, 0.12, u.waktu) * (1 - halus(0.25, 0.7, u.waktu));
        p[S.kaY] += 0.16 * ay; p[S.kiY] += 0.19 * ay; p[S.kaZ] += 0.08 * ay; p[S.kiZ] += 0.06 * ay;
      }
      const g = u.grab;
      if (g) {
        const { pegang, sikap } = GRAB[g];
        p[S.dAngguk] = sikap[0] * RAD; p[S.pAngguk] = sikap[1] * RAD; p[S.dYaw] = sikap[2] * RAD; p[S.dRoll] = sikap[3] * RAD; p[S.pYaw] = 0.3 * p[S.dYaw]; p[S.pRoll] = 0.4 * p[S.dRoll];
        if (!pegang.ki) { p[S.kiX] = 0.5; p[S.kiY] = 0.02; p[S.kiZ] = 0.08; }
        if (!pegang.ka) { p[S.kaX] = 0.5; p[S.kaY] = 0.02; p[S.kaZ] = 0.08; }
      }
    },
    rail: (p, k, c) => {
      dasar(p, k, c);
      const ga = k.menumpang ? k.menumpang.goyang || 0 : 0;
      const lihat = jepit(bungkus((k.menumpang?.arah ?? k.arah) - k.arah), -1.2, 1.2);
      p[S.dYaw] = lihat * 0.45; p[S.pYaw] = lihat * 0.15;
      p[S.dRoll] = -ga * 1.4; p[S.pRoll] = ga * 0.6;
      p[S.dAngguk] = 34 * RAD; p[S.pAngguk] = 14 * RAD;
      p[S.kaX] = 0.47; p[S.kiX] = 0.48;
      p[S.kaY] = -0.14 - ga * 1.1 + 0.03 * derau(waktu * 2.2, 41); p[S.kiY] = -0.12 + ga * 1.1 + 0.03 * derau(waktu * 2, 42);
      p[S.kaZ] = 0.16; p[S.kiZ] = 0.17;
      p[S.tKaA] = 62 * RAD; p[S.tKiA] = 62 * RAD; p[S.tKaX] = 0.3; p[S.tKiX] = 0.3;
    },
    jatuh: (p, k) => {
      const t = k.lamaJatuh || 0, e = Math.min(1, k.laju / 5);
      const a = (f, b) => Math.sin(t * f + b) * e;
      p.fill(0);
      p[S.dYaw] = 0.35 * a(4.1, 1); p[S.pYaw] = -0.15 * a(4.1, 1);
      p[S.dRoll] = 0.3 * a(3.3, 2) + 0.12 * k.sisiJatuh; p[S.pRoll] = -0.1 * a(3.3, 2);
      p[S.dAngguk] = (38 + 24 * a(2.7, 0)) * RAD; p[S.pAngguk] = (14 + 8 * a(2.7, 0.5)) * RAD;
      p[S.kaX] = 0.4 + 0.13 * a(5.3, 0); p[S.kaY] = -0.05 + 0.28 * a(4.7, 1); p[S.kaZ] = 0.22 + 0.18 * a(3.9, 2);
      p[S.kiX] = 0.42 + 0.12 * a(4.9, 2); p[S.kiY] = -0.02 + 0.28 * a(5.1, 3); p[S.kiZ] = 0.2 + 0.2 * a(4.2, 0);
      p[S.sikuKa] = 0.7; p[S.sikuKi] = 0.7;
      p[S.tKaA] = (70 + 30 * a(4.4, 1)) * RAD; p[S.tKiA] = (75 + 30 * a(3.8, 2)) * RAD; p[S.tKaX] = 0.35; p[S.tKiX] = 0.4;
      // Rebah di sisi pinggul: lengan bawah menopang, lengan atas jatuh lemas di sisi badan.
      const lemas = (1 - e) * halus(0.2, 0.6, Math.abs(br[1])), atas = br[1] > 0 ? [S.kaX, S.tKaA, S.tKaX] : [S.kiX, S.tKiA, S.tKiX];
      const napasX = 0.012 * Math.sin(napas);
      p[atas[0]] = campur(p[atas[0]], 0.2, lemas); p[atas[0] + 1] = campur(p[atas[0] + 1], -0.4 + napasX, lemas); p[atas[0] + 2] = campur(p[atas[0] + 2], 0.2, lemas);
      p[atas[1]] = campur(p[atas[1]], 0.5, lemas); p[atas[2]] = campur(p[atas[2]], 0.15, lemas);
      p[S.dAngguk] += (0.12 + napasX) * lemas;
    },
    bangun: (p, k, c) => {
      tegakDiam(p, k, c);
      const f = k.kemajuanJatuh;
      const tekan = halus(0.1, 0.35, f) * (1 - halus(0.62, 0.9, f));
      p[S.dAngguk] = campur(42, 14, halus(0.55, 1, f)) * RAD; p[S.pAngguk] = p[S.dAngguk] * 0.55;
      const sl = k.sisiJatuh >= 0;
      // Satu tangan menekan salju/tongkat, tangan lain menjaga imbang.
      const a = sl ? S.kaX : S.kiX, b = sl ? S.kiX : S.kaX;
      p[a] = campur(0.3, 0.38, tekan); p[a + 1] = campur(-0.33, -0.44, tekan); p[a + 2] = campur(0.26, 0.05, tekan);
      p[b] = campur(0.3, 0.36, tekan); p[b + 1] = campur(-0.33, -0.2, tekan); p[b + 2] = campur(0.26, 0.36, tekan);
      p[S.dRoll] += (sl ? 0.3 : -0.3) * tekan;
    },
    // Beristirahat di salju di sisi atas lereng, ski melintang di sampingnya; mode ini diisi pemanggil (NPC).
    duduk: (p, k, c) => {
      tegakDiam(p, k, c);
      const a = sisiDuduk, pelan = derau(waktu * 0.13, 33), sandar = biasa.sandar > 0;
      // Menghadap ke bawah lereng: badan berputar menjauhi sisi atas.
      p[S.pYaw] = 0.55 * a; p[S.dYaw] = (0.95 + 0.15 * pelan) * a;
      p[S.pRoll] = -0.12 * a; p[S.dRoll] = c.tegak * 0.3;
      p[S.pAngguk] = (sandar ? -14 : 4) * RAD; p[S.dAngguk] = ((sandar ? -8 : 24) + 5 * pelan) * RAD;
      const [atas, bawah] = a > 0 ? [S.kaX, S.kiX] : [S.kiX, S.kaX];
      // Bersandar: satu tangan menekan salju di belakang; selain itu kedua lengan bertumpu di lutut.
      p[atas] = sandar ? 0.3 : 0.12; p[atas + 1] = sandar ? -0.5 : -0.3; p[atas + 2] = sandar ? -0.24 : 0.36;
      p[bawah] = 0.12; p[bawah + 1] = -0.28 + 0.02 * pelan; p[bawah + 2] = 0.36;
      p[S.tKaA] = p[S.tKiA] = -50 * RAD; p[S.tKaX] = p[S.tKiX] = 0.3; p[S.tinggi] = 0; // batang rebah di salju di depan lutut
    },
    kursi: (p, k) => {
      const m = k.menumpang || {};
      const berdiri = m.fase === 'tunggu' ? 1 : m.fase === 'masuk' ? 1 - halus(0.35, 1, m.kemajuan || 0) : m.fase === 'turun' ? halus(0, 0.75, m.kemajuan || 0) : 0;
      const pelan = derau(waktu * 0.13, 51), pelan2 = derau(waktu * 0.21, 52);
      p.fill(0);
      const duduk = 1 - berdiri, sd = biasa.sandar, geser = derau(waktu * 0.07, G.benih + 53);
      // Duduk bersandar: panggul rebah ke belakang, punggung membulat, badan sedikit miring dan berputar ke satu sisi.
      p[S.dYaw] = (0.16 * pelan + 0.07 * sd + 0.25 * fokus) * duduk + (m.fase === 'tunggu' || m.fase === 'masuk' ? 0.55 * berdiri * (m.sisi || 1) : 0);
      p[S.pYaw] = 0; p[S.dRoll] = 0.03 * pelan2 + (0.05 * sd + 0.035 * geser) * duduk; p[S.pRoll] = -0.02 * sd * duduk;
      p[S.dAngguk] = campur(12 + 5 * pelan2 + 4 * geser + 6 * G.bungkuk, 24, berdiri) * RAD; p[S.pAngguk] = campur(-13 - 3 * geser, 10, berdiri) * RAD;
      p[S.bahu] = -0.11 * duduk;
      // Satu tangan memegang tongkat di pangkuan, tangan lain di paha, kedua batang menjulur ke depan di atas lutut; sesekali bergeser.
      const pg = sd > 0 ? [S.kaX, S.sikuKa, S.tKaA, S.tKaX] : [S.kiX, S.sikuKi, S.tKiA, S.tKiX], ph = sd > 0 ? [S.kiX, S.sikuKi, S.tKiA, S.tKiX] : [S.kaX, S.sikuKa, S.tKaA, S.tKaX];
      p[pg[0]] = campur(0.06 + 0.02 * geser, 0.3, berdiri); p[pg[0] + 1] = campur(-0.24 + 0.03 * pelan2, -0.3, berdiri); p[pg[0] + 2] = campur(0.33, 0.24, berdiri);
      p[ph[0]] = campur(0.16, 0.3, berdiri); p[ph[0] + 1] = campur(-0.27, -0.3, berdiri); p[ph[0] + 2] = campur(0.27 + 0.05 * geser, 0.24, berdiri);
      p[pg[1]] = 0.55; p[ph[1]] = 0.3;
      p[pg[2]] = campur(-65, 40, berdiri) * RAD; p[ph[2]] = campur(-72, 40, berdiri) * RAD;
      p[pg[3]] = campur(-0.1, 0.1, berdiri); p[ph[3]] = campur(-0.1, 0.1, berdiri);
    },
    gondola: (p, k, c) => {
      tegakDiam(p, k, c);
      const pelan = derau(waktu * 0.09, G.benih + 61), pelan2 = derau(waktu * 0.15, G.benih + 62), sd = biasa.sandar;
      // Bertumpu di satu kaki (fisika yang memindahnya); panggul naik di sisi tumpuan dan bahu mengimbangi.
      const tumpu = jepit((k.ski.ka.beban - k.ski.ki.beban) / 0.76, -1, 1);
      // Bahu ikut separuh jalan ke arah yang sedang dilihat.
      p[S.dYaw] = 0.18 * pelan + 0.07 * sd + 0.35 * fokus; p[S.pYaw] = 0.08 * pelan - 0.05 * sd + 0.1 * fokus;
      p[S.dAngguk] = (9 + 3 * pelan2 + 8 * G.bungkuk) * RAD; p[S.pAngguk] = (-5 + 2 * pelan2) * RAD;
      p[S.sampingP] = 0.065 * tumpu; p[S.pRoll] = -0.1 * tumpu; p[S.dRoll] = 0.06 * tumpu + 0.02 * pelan2;
      p[S.bahu] = -0.1;
      // Tangan tongkat di depan perut; tangan lain tergantung, bertumpuk di depan sabuk, atau berpegangan di belakang.
      const a = [S.kaX, S.sikuKa, S.kiX, S.sikuKi], c2 = (biasa.santai + Math.floor(waktu / biasa.gantiTangan)) % 3; // ski selalu di tangan kanan
      p[a[0]] = c2 === 1 ? 0.1 : 0.18; p[a[0] + 1] = c2 === 1 ? -0.42 : -0.33 + 0.02 * pelan2; p[a[0] + 2] = c2 === 1 ? 0.24 : 0.27; p[a[1]] = 0.5;
      p[a[2]] = c2 === 0 ? 0.25 : c2 === 1 ? 0.06 : 0.33; p[a[2] + 1] = c2 === 0 ? -0.5 : c2 === 1 ? -0.45 : -0.4; p[a[2] + 2] = c2 === 0 ? 0.08 : c2 === 1 ? 0.21 : -0.08; p[a[3]] = c2 === 2 ? 0.9 : 0.4;
      p[S.tKaA] = -0.45; p[S.tKiA] = -0.45; p[S.tKaX] = 0.02; p[S.tKiX] = 0.03; // ujung bertumpu di lantai depan kaki
      p[S.tinggi] = 0.095;
    },
    tarik: (p, k, c) => {
      tegakDiam(p, k, c);
      const sd = (k.menumpang && k.menumpang.sisi) || 1; // sisi batang T
      p[S.dYaw] = 0.12 * sd * -1; p[S.pYaw] = 0;
      p[S.dAngguk] = 9 * RAD; p[S.pAngguk] = -3 * RAD;
      const a = sd > 0 ? S.kaX : S.kiX, b = sd > 0 ? S.kiX : S.kaX;
      p[a] = 0.24; p[a + 1] = -0.1; p[a + 2] = 0.24;
      p[b] = 0.24; p[b + 1] = -0.4; p[b + 2] = 0.16;
      const at = sd > 0 ? S.tKiA : S.tKaA, bt = sd > 0 ? S.tKaA : S.tKiA;
      p[at] = 58 * RAD; p[bt] = 60 * RAD;
      p[S.tinggi] = 0.04;
    },
  };

  // Simpangan belokan ini, selalu berbeda nyata dari belokan searah sebelumnya.
  function ragamBaru(sisi) {
    const lalu = ragam.sisi[sisi];
    for (let i = 0; i < NR; i++) {
      let x = acak() * 2 - 1;
      if (Math.abs(x - lalu[i]) < 0.5) x = lalu[i] > 0 ? lalu[i] - 0.5 - 0.5 * acak() : lalu[i] + 0.5 + 0.5 * acak();
      ragam.t[i] = lalu[i] = x;
      ragam.w[i] = 0.16 + 0.34 * acak(); // sebagian anggota badan tertinggal
    }
  }
  // Sesekali imbang terganggu: satu tangan terlempar ke luar, badan goyah sebentar, lalu pulih.
  function langkahOleng(dt, k) {
    const o = oleng;
    if (o.x < 1) o.x = Math.min(1, o.x + dt / o.lama);
    else if (k.mode === 'luncur' && k.laju > 3 && (o.jeda -= dt) < 0) {
      o.x = 0; o.lama = 0.55 + 0.5 * acak(); o.sisi = acak() < 0.5 ? -1 : 1; o.kuat = 0.45 + 0.75 * acak(); o.jeda = (1.6 + 4 * acak()) * campur(0.6, 1, km);
    }
    o.e = o.kuat * halus(0, 0.35, o.x) * (1 - halus(0.42, 1, o.x));
  }
  // Batas atas yang melunak mulai dari a dan tak pernah melewati b.
  const lunak = (x, a, b) => (x <= a ? x : b - (b - a) * Math.exp((a - x) / (b - a)));
  function tambahRagam(p, c) {
    const r = ragam.r, w = campur(0.8, 1, 1 - c.lurus) * campur(0.6, 1, km), e = oleng.e, so = oleng.sisi;
    const wa = w * (1 - 0.6 * c.sapuKa), wi = w * (1 - 0.6 * c.sapuKi); // tangan di depan dada tidak ditarik ke samping lagi
    p[S.kaX] += 0.13 * r[0] * wa; p[S.kaY] += 0.1 * r[1] * wa; p[S.kaZ] += 0.18 * r[2] * wa;
    p[S.kiX] += 0.13 * r[3] * wi; p[S.kiY] += 0.1 * r[4] * wi; p[S.kiZ] += 0.09 * r[5] * wi;
    p[S.sikuKa] += 0.95 * r[6] * w; p[S.sikuKi] += 0.5 * r[7] * w;
    p[S.tKaA] += 0.34 * r[8] * w; p[S.tKaX] += 0.26 * r[9] * w; p[S.tKiA] += 0.34 * r[10] * w; p[S.tKiX] += 0.26 * r[11] * w;
    p[S.dAngguk] += 0.1 * r[12] * w; p[S.dRoll] += 0.21 * r[13] * w; p[S.dYaw] += 0.12 * r[14] * w;
    p[S.tinggi] += 0.045 * r[15] * w;
    const [X, Y] = so > 0 ? [S.kaX, S.kiX] : [S.kiX, S.kaX];
    p[X] += 0.05 * e; p[X + 1] += 0.13 * e; p[X + 2] -= 0.05 * e; p[Y + 1] += 0.05 * e; p[Y] += 0.04 * e;
    p[so > 0 ? S.tKaX : S.tKiX] += 0.35 * e;
    p[S.dRoll] -= 0.08 * so * e; p[S.dAngguk] += 0.07 * e; p[S.tinggi] -= 0.015 * e;
    // Siku tak pernah terkunci atau menempel di rusuk, tangan tak tertinggal di belakang pinggul atau terjulur lurus ke depan (dari belakang lengannya hilang di balik badan), dan batang tak mendatar.
    for (const [X, A, O] of [[S.kaX, S.tKaA, S.tKaX], [S.kiX, S.tKiA, S.tKiX]]) {
      const dekat = campur(celah, 0.2, X === S.kiX ? c.sapuKi : c.sapuKa); // tangan yang sudah di depan dada bebas dari rusuk
      p[X] = -lunak(-lunak(p[X], 0.5, 0.58), -dekat, 0.08 - dekat); p[X + 1] = lunak(p[X + 1], -0.26, -0.14); p[X + 2] = -lunak(-lunak(p[X + 2], 0.28, 0.38), -0.18, -0.08);
      p[A] = lunak(p[A], 0.9, 1.15); p[O] = lunak(p[O], 0.6, 0.85);
    }
  }

  // ---- tancap tongkat ----
  // Menjelang akhir belokan sedang dan pendek tongkat sisi bawah disiapkan: tangan maju sedikit dan
  // pergelangan mengangkat ujungnya. Begitu badan mulai dilepas ujungnya menyentuh salju, badan melewatinya.
  function mulaiTancap(k, dt) {
    jedaTancap -= dt;
    if (!G.tongkat || km < 0.3 || k.mode !== 'luncur') return;
    const S0 = k.S, sisi = S0 > 0 ? 'ki' : 'ka';
    const rata = k.rataSisi ?? 1.2, sisa = rata - (k.lamaSisi ?? 0);
    const a = tancap[sisi], lepas = Math.sign(k.niat) === -Math.sign(S0) && Math.abs(k.niat) > 0.1;
    if (a && a.fase === 'siap' && a.t > 0.12 && (lepas || sisa < 0.36)) { a.fase = 'ayun'; a.t = 0; a.lama = 0.1 * biasa.tempo; return; }
    if (a || jedaTancap > 0 || sudahTancap || Math.abs(S0) < 0.08 || k.laju < 3) return;
    if (!lepas && !(sisa < 0.85 && k.lamaSisi > 0.3)) return;
    // Belokan yang ditahan lama dan laju tinggi tanpa tancap; belokan sedang kadang melewatkannya.
    const lama = Math.max(rata, k.lamaSisi ?? 0);
    jedaTancap = 0.55; sudahTancap = true;
    if (acak() < 0.04 + 0.2 * halus(1.05, 1.5, lama) + 0.6 * halus(1.5, 2.1, lama) + 0.3 * halus(13, 18, k.laju)) return;
    tancap[sisi] = { t: 0, lama: 0.12 * biasa.tempo, kuat: (0.8 + 0.3 * acak()) * campur(1, 0.7, halus(12, 18, k.laju)), fase: lepas ? 'ayun' : 'siap', titik: null };
  }
  function ayunTancap(p, s) {
    const a = tancap[s];
    if (!a) return;
    const X = s === 'ka' ? S.kaX : S.kiX, A = s === 'ka' ? S.tKaA : S.tKiA, O = s === 'ka' ? S.tKaX : S.tKiX;
    const lepas = a.fase === 'lepas', w = (lepas ? 1 - halus(0, 0.34, a.t) : a.fase === 'siap' ? 0.9 * halus(0, 0.4, a.t) : 1) * a.kuat;
    p[X] = Math.max(p[X] + 0.04 * w, campur(p[X], 0.32, Math.min(1, w))); p[X + 1] += (a.fase === 'siap' ? 0.14 : 0.03) * w; p[X + 2] = Math.max(p[X + 2], campur(p[X + 2], 0.44, Math.min(1, w)));
    // Lengan sedikit menjulur; pergelangan mengayun ujung tongkat ke depan dan ke luar ski, jadi terlihat di samping badan.
    p[A] = lepas ? campur(p[A], 50 * RAD, w * 0.5) : campur(p[A], -24 * RAD, w);
    p[O] = campur(p[O], 0.3, Math.min(1, w));
  }

  // ---- alat bantu rangka ----
  const maju = (o, yaw) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < 3; i++) o[i] = bf[i] * c - br[i] * s;
    return o;
  };
  function badan(q, yaw, roll, angguk) {
    maju(v1, yaw);
    const c = Math.cos(angguk), s = Math.sin(angguk), t = Math.tan(jepit(roll, -1.3, 1.3));
    const l = Math.sqrt(1 + t * t);
    for (let i = 0; i < 3; i++) v2[i] = c * (bu[i] + br[i] * t) / l + s * v1[i];
    // arah depan yang ikut mengangguk
    for (let i = 0; i < 3; i++) v3[i] = c * v1[i] - s * (bu[i] + br[i] * t) / l;
    qArah(q, v2, v3);
    return q;
  }
  const pasang = (anak, induk) => {
    qPutar(v6, R[induk], OFSET[IDX[anak]]);
    tambah(J[anak], J[induk], v6);
  };
  // Rotasi yang membawa vektor kanonik c (dengan acuan depan cd) tepat ke arah d (acuan depan dd).
  const DEPAN0 = [0, 0, -1], qk = [0, 0, 0, 1], ql = [0, 0, 0, 1], ka1 = [0, 0, 0], ka2 = [0, 0, 0], ka3 = [0, 0, 0];
  function luruskan(o, c, cd, d, dd) {
    satuan(ka1, c); silang(ka2, ka1, cd); satuan(ka2); silang(ka3, ka2, ka1);
    qBasis(qk, ka2, ka1, ka3);
    satuan(ka1, d); silang(ka2, ka1, dd); satuan(ka2); silang(ka3, ka2, ka1);
    qBasis(ql, ka2, ka1, ka3);
    qBalik(qk, qk);
    return qKali(o, ql, qk);
  }

  // ---- tungkai ----
  // Lutut dicari di lingkaran IK sehingga betis nyaris di bidang tengah ski (sepatu kaku ke samping),
  // hanya rebah ke dalam 4-5 derajat: dari belakang lutut orang mahir lebih rapat daripada kakinya.
  const e1 = [0, 0, 0], e2 = [0, 0, 0], hd = [0, 0, 0], wd = [0, 0, 0];
  const arahLutut = { ka: null, ki: null };
  function tungkai(s, bebas) {
    const H = J[NAMA.paha[s]], A = pergelangan[s], b = skiB[s];
    tambah(hd, H, A, -1);
    let d = panjang(hd);
    satuan(hd);
    d = jepit(d, 0.25, PAHA + BETIS - 1e-4);
    const cb = (BETIS * BETIS + d * d - PAHA * PAHA) / (2 * BETIS * d);
    const cosb = jepit(cb, -1, 1), sinb = Math.sqrt(1 - cosb * cosb);
    // e1 = arah depan ski tegak lurus garis pergelangan-pinggul
    tambah(e1, b.d, hd, -dot(b.d, hd));
    // Saat terguling pinggul bisa hampir segaris dengan ski; lutut lalu meneruskan arah sebelumnya.
    const al = arahLutut[s];
    if (al && bebas > 0.01) { tambah(e1, e1, al, 0.6 * bebas); tambah(e1, e1, hd, -dot(e1, hd)); }
    satuan(e1);
    silang(e2, hd, e1);
    let gx = 1, gy = 0;
    if (bebas < 0.99) {
      const a = cosb * dot(hd, b.s) + (s === 'ka' ? 0.08 : -0.08) * km, p1 = sinb * dot(e1, b.s), p2 = sinb * dot(e2, b.s);
      // sin g dari a + p1 cos g + p2 sin g = 0, teredam saat tungkai hampir lurus; lutut keluar paling jauh 38 derajat.
      const bagi = p2 / (p2 * p2 + 0.0025);
      for (let i = 0; i < 2; i++) { gy = jepit(-(a + p1 * gx) * bagi, -0.61, 0.61); gx = Math.sqrt(1 - gy * gy); }
      gy *= 1 - bebas; gx = Math.sqrt(1 - gy * gy);
    }
    for (let i = 0; i < 3; i++) wd[i] = cosb * hd[i] + sinb * (e1[i] * gx + e2[i] * gy);
    const K = J[NAMA.betis[s]];
    tambah(K, A, wd, BETIS);
    // paha: engsel lutut tegak lurus bidang tungkai
    tambah(v4, K, H, -1); // pinggul -> lutut
    // Acuan depan paha dari poros engsel lutut, jadi tak terbalik saat lutut sangat menekuk.
    for (let i = 0; i < 3; i++) e2[i] = e1[i] * gx + e2[i] * gy;
    silang(e1, hd, e2);
    silang(v5, v4, e1);
    luruskan(R[NAMA.paha[s]], OFSET[IDX[NAMA.betis[s]]], DEPAN0, v4, v5);
    tambah(v4, A, K, -1);
    luruskan(R[NAMA.betis[s]], OFSET[IDX[NAMA.kaki[s]]], DEPAN0, v4, b.d);
  }

  // ---- lengan ----
  function lengan(s, sg, sasar, sikuKeluar, wSiku) {
    const A = J[NAMA.lengan[s]];
    tambah(hd, sasar, A, -1);
    let d = panjang(hd);
    satuan(hd);
    d = jepit(d, 0.17, (LENGAN + HASTA) * 0.985);
    const cosa = jepit((LENGAN * LENGAN + d * d - HASTA * HASTA) / (2 * LENGAN * d), -1, 1), sina = Math.sqrt(1 - cosa * cosa);
    // siku ke bawah, keluar, sedikit ke belakang, dalam kerangka dada
    setel(v4, sg * sikuKeluar, -0.85, 0.32);
    qPutar(v4, R.dada, v4);
    tambah(e1, v4, hd, -dot(v4, hd));
    satuan(e1);
    // Bidang siku tak boleh meloncat saat tangan melewati bahu.
    if (siku[s]) { for (let i = 0; i < 3; i++) e1[i] = campur(siku[s][i], e1[i], wSiku); tambah(e1, e1, hd, -dot(e1, hd)); satuan(e1); }
    siku[s] = siku[s] || [0, 0, 0];
    salin(siku[s], e1);
    const E = J[NAMA.hasta[s]], T = J[NAMA.tangan[s]];
    for (let i = 0; i < 3; i++) E[i] = A[i] + LENGAN * (cosa * hd[i] + sina * e1[i]);
    tambah(T, A, hd, d);
    tambah(v4, E, A, -1);
    tambah(v5, T, E, -1);
    // acuan puntir: bidang siku
    silang(e2, v4, v5);
    if (panjang(e2) < 1e-5) silang(e2, v4, bf);
    satuan(e2);
    // di pose kanonik normal bidang lengan (dari samping) adalah ±Z; depan = -Z
    const dpn = [e2[0] * sg, e2[1] * sg, e2[2] * sg];
    luruskan(R[NAMA.lengan[s]], OFSET[IDX[NAMA.hasta[s]]], DEPAN0, v4, dpn);
    luruskan(R[NAMA.hasta[s]], OFSET[IDX[NAMA.tangan[s]]], DEPAN0, v5, dpn);
  }

  // Lantai di bawah satu titik: salju, atau lantai kabin gondola yang sedang menggantung.
  let lantaiKabin = null;
  const lantai = (medan, x, z) => lantaiKabin ?? medan.tinggi(x, z);
  // Ujung tidak menembus lantai: batang (arah v dari genggaman T) direbahkan secukupnya, tingginya diukur di ujung itu sendiri.
  // Rebahnya dari garis tegak lurus lereng, bukan dari garis tegak: yang terhalang salju kerucut di sekitar garis itu.
  const normalT = [0, 1, 0], sampingT = [0, 0, 0], sampingL = [0, 0, 0], sampingM = [0, 0, 0];
  const lebihUjung = (v, T, medan, beri) => -v[1] - (T[1] - lantai(medan, T[0] + v[0] * PANJANG_TONGKAT, T[2] + v[2] * PANJANG_TONGKAT) + beri) / PANJANG_TONGKAT;
  const samping = (o, v) => tambah(o, v, normalT, -dot(v, normalT));
  const rebahkan = (v, arah, sudut) => { const c = -Math.cos(sudut), s = Math.sin(sudut); setel(v, arah[0] * s + normalT[0] * c, arah[1] * s + normalT[1] * c, arah[2] * s + normalT[2] * c); };
  function tahanUjung(v, T, medan, beri) {
    if (lebihUjung(v, T, medan, beri) < 1e-3) return;
    samping(sampingT, tambah(sampingT, v, depanT, -0.02)); satuan(sampingT); // yang tegak rebah ke belakang
    const semula = Math.acos(jepit(-dot(v, normalT), -1, 1));
    let rebah = Math.max(semula, Math.acos(jepit((T[1] - lantai(medan, T[0], T[2]) + beri) / PANJANG_TONGKAT * normalT[1], -0.4, 1)));
    rebahkan(v, sampingT, rebah);
    let lebih = lebihUjung(v, T, medan, beri), turun = Math.max(0.2, Math.sin(rebah)) / normalT[1];
    for (let i = 0; i < 4 && Math.abs(lebih) > 1e-3; i++) { // lereng rata sudah tepat; gundukan dicari dengan tali busur, sebab turunannya di sana lain
      const lalu = lebih, dari = rebah;
      rebah = jepit(rebah + jepit(lebih / turun, -0.3, 0.3), semula, Math.max(semula, 2));
      if (rebah === dari) break;
      rebahkan(v, sampingT, rebah);
      lebih = lebihUjung(v, T, medan, beri);
      turun = Math.max(0.12, (lalu - lebih) / (rebah - dari));
    }
  }
  // Batang menyusuri tungkai, tidak menembusnya: digeser ke sisi tempat ia datang, yang diingat di sisiBatang per ruas tungkai.
  const sisiBatang = { ka: TULANG_TUNGKAI.map(() => [0, 0, 0]), ki: TULANG_TUNGKAI.map(() => [0, 0, 0]) };
  const luar = [0, 0, 0];
  function hindariTungkai(s, v, T, kuat) {
    for (let i = 0; i < 3; i++) luar[i] = s === 'ka' ? kananT[i] : -kananT[i];
    for (let i = 0; i < 4; i++) {
      const jarak = kuat * (i % 2 ? 0.13 : 0.16); // kain celana: betis 10–11 cm dari tulang, paha sampai 15
      const A = J[TULANG_TUNGKAI[i][0]], B = J[TULANG_TUNGKAI[i][1]], g = sisiBatang[s][i];
      const ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], wx = T[0] - A[0], wy = T[1] - A[1], wz = T[2] - A[2];
      // titik terdekat dua ruas: T + v u dan A + e t; h = selisihnya
      const ee = ex * ex + ey * ey + ez * ez, ve = v[0] * ex + v[1] * ey + v[2] * ez, vw = v[0] * wx + v[1] * wy + v[2] * wz, ew = ex * wx + ey * wy + ez * wz;
      const u = jepit(jepit((ew - ve * vw) / Math.max(1e-6, ee - ve * ve), 0, 1) * ve - vw, 0.1, PANJANG_TONGKAT), t = jepit((ew + u * ve) / ee, 0, 1);
      const hx = wx + v[0] * u - ex * t, hy = wy + v[1] * u - ey * t, hz = wz + v[2] * u - ez * t, d = Math.sqrt(hx * hx + hy * hy + hz * hz);
      // Dari tungkainya sendiri batang selalu di sisi luar: tangan yang menyapu ke depan dada sempat lewat sisi dalam, dan yang ditahan di situ terselip di antara kedua kaki.
      if (i >> 1 === (s === 'ka' ? 0 : 1) && hx * luar[0] + hy * luar[1] + hz * luar[2] < 0) salin(g, luar);
      else if (d >= jarak && (kuat > 0.95 || !kuat)) setel(g, hx, hy, hz);
      if (d >= jarak) continue;
      setel(e1, v[1] * ez - v[2] * ey, v[2] * ex - v[0] * ez, v[0] * ey - v[1] * ex); satuan(e1);
      if ((dot(e1, g) || e1[0] * hx + e1[1] * hy + e1[2] * hz) < 0) setel(e1, -e1[0], -e1[1], -e1[2]);
      const lewat = e1[0] * hx + e1[1] * hy + e1[2] * hz; // < 0: sudah menyeberangi sumbu tungkai
      if (lewat > 0) setel(e1, hx / d, hy / d, hz / d);
      tambah(v, v, e1, (jarak - (lewat > 0 ? d : lewat)) / Math.max(0.3, u)); satuan(v);
      salin(g, e1);
    }
  }
  function pasangTongkat(s, sg, sudutA, sudutX, medan, dt, k) {
    const T = J[NAMA.tangan[s]], t = pose.tongkat[s];
    // arah batang (genggaman -> ujung) dalam kerangka hadap badan yang diluruskan
    if (sudutA < 0 && bobot.diam) { // bertumpu di depan badan: di turunan saljunya menjauh, jadi batangnya lebih tegak supaya ujungnya tetap sampai
      const turun = Math.max(0, Math.atan2(dot(normalT, depanT), dot(normalT, tegakT)));
      sudutA = campur(sudutA, Math.min(0, turun - Math.acos(Math.cos(sudutA) * Math.cos(turun))), bobot.diam);
    }
    const c = Math.cos(sudutA), si = Math.sin(sudutA);
    for (let i = 0; i < 3; i++) v4[i] = -tegakT[i] * c - depanT[i] * si + kananT[i] * sg * Math.tan(sudutX) * 0.9;
    satuan(v4);
    const a = tancap[s];
    let tertancap = false;
    const fs = k.siklus ? k.siklus.fase : 0;
    const dorong = k.siklus && (k.siklus.jenis === 'tongkat' ? fs > 0.26 && fs < 0.62 : fs > 0.05 && fs < 0.38 && !(k.siklus.daki > 0.5) && k.mode === 'skating');
    if (medan && (dorong || (k.mode === 'diam' && bobot.diam > 0.8))) {
      if (!t.titik) {
        tambah(v5, T, v4, PANJANG_TONGKAT * 0.96);
        t.titik = [v5[0], medan.tinggi(v5[0], v5[2]) - 0.02, v5[2]];
      }
      tambah(v5, t.titik, T, -1);
      const l = panjang(v5);
      if (l < (k.mode === 'diam' ? 0.98 : 0.8) || l > (k.mode === 'diam' ? 1.26 : 1.34)) t.titik = null;
      else {
        satuan(v5);
        if (k.mode === 'diam' && (dot(v4, v5) < 0.95 || dot(v5, normalT) < -0.98)) t.titik = null; // sikapnya berganti, atau batang hampir tegak lurus lereng (akan melompat begitu tangan turun): ditancapkan ulang
        else { salin(v4, v5); tertancap = true; }
      }
    } else if (!(a && a.fase === 'tancap')) t.titik = null;
    if (a && medan) {
      if (a.fase === 'tancap' && a.titik) {
        tambah(v5, a.titik, T, -1);
        const l = panjang(v5);
        satuan(v5);
        const belakang = -dot(v5, depanT);
        if (l < 1.45 && belakang < 0.8 && a.t < 0.27) { salin(v4, v5); tertancap = true; } else { a.fase = 'lepas'; a.t = 0; }
      } else if (a.fase === 'ayun' && a.t >= a.lama * 0.85) {
        tambah(v5, T, v4, PANJANG_TONGKAT);
        const jarak = v5[1] - medan.tinggi(v5[0], v5[2]);
        if (jarak < 0.05 || a.t > a.lama * 1.5) {
          if (jarak < 0.16) {
            a.titik = [v5[0], medan.tinggi(v5[0], v5[2]) - 0.02, v5[2]];
            a.fase = 'tancap'; a.t = 0;
            pose.kejadian.push({ jenis: 'tancap_tongkat', sisi: sg, pos: [...a.titik], kuat: a.kuat });
            tambah(v5, a.titik, T, -1); satuan(v5); salin(v4, v5);
            tertancap = true;
          } else { a.fase = 'lepas'; a.t = 0; }
        }
      }
    }
    // Pendulum ringan di genggaman menghaluskan semua perpindahan di atas: sasarannya sudah bebas lantai, putarannya berbatas laju.
    if (medan) tahanUjung(v4, T, medan, tertancap ? 0.02 : -0.02 - 0.08 * bobot.kursi); // turun dari kursi tangan jatuh cepat: direbahkan lebih awal
    // Di udara batang ikut putaran badan; batas laju hanya untuk gerak pergelangannya sendiri.
    const m = aTongkat[s] ??= [...v4];
    qPutar(m, putarB, m);
    const x0 = m[0], z0 = m[2], y0 = m[1];
    const e = 1 - Math.exp(-dt / (tertancap ? 0.018 : 0.045)), maks = (a ? 12 : k.mode === 'diam' ? 3 : 6) * dt;
    tambah(m, m, tambah(v5, v4, m, -1), Math.min(e, maks / Math.max(1e-6, Math.acos(jepit(dot(m, v4), -1, 1)))));
    satuan(m);
    const berdiri = bobot.luncur + bobot.bajak + bobot.rem;
    if (berdiri) {
      for (const g of sisiBatang[s]) qPutar(g, putarB, g); // sisinya melekat di badan, bukan di dunia
      hindariTungkai(s, m, T, tertancap ? 0 : berdiri);
      const putar = Math.acos(jepit(m[0] * x0 + m[1] * y0 + m[2] * z0, -1, 1));
      if (putar > 14 * dt) { setel(v5, x0, y0, z0); tambah(m, v5, tambah(v6, m, v5, -1), 14 * dt / putar); satuan(m); }
    } else for (const g of sisiBatang[s]) setel(g, kananT[0] * sg, kananT[1] * sg, kananT[2] * sg);
    // Jaring akhir: batang yang masih menembus direbahkan di arahnya semula, lalu dengan sisa lajunya memutari kerucut yang terhalang ke arah sasaran.
    if (medan && lebihUjung(m, T, medan, 0.028) > 1e-3) {
      const rebah0 = Math.acos(jepit(-(x0 * normalT[0] + y0 * normalT[1] + z0 * normalT[2]), -1, 1)), h0 = Math.sin(rebah0);
      if (h0 > 0.05) { setel(sampingL, x0, y0, z0); samping(sampingL, sampingL); satuan(sampingL); rebahkan(m, sampingL, Math.acos(jepit(-dot(m, normalT), -1, 1))); }
      tahanUjung(m, T, medan, 0.028);
      const rebah = Math.acos(jepit(-dot(m, normalT), -1, 1));
      satuan(samping(sampingM, m)); silang(sampingL, sampingM, normalT);
      let belok = Math.atan2(dot(sampingL, v4), dot(sampingM, v4));
      if (Math.abs(belok) > 2.6) belok = Math.abs(belok) * (Math.sign(sg * dot(sampingL, kananT)) || 1); // yang berlawanan arah lewat sisi luar
      const sisa = Math.sqrt(Math.max(0, maks * maks - (rebah - rebah0) ** 2)) / Math.max(0.05, h0);
      belok = jepit(belok * e, -sisa, sisa);
      const cb = Math.cos(belok), sb = Math.sin(belok);
      for (let i = 0; i < 3; i++) sampingM[i] = sampingM[i] * cb + sampingL[i] * sb;
      rebahkan(m, sampingM, rebah);
      tahanUjung(m, T, medan, 0.028);
    }
    salin(v4, m);
    setel(v5, -v4[0], -v4[1], -v4[2]); // sumbu +Y tongkat ke atas
    salin(t.pos, T);
    qArah(t.quat, v5, tambah(v6, depanT, tegakT, -dot(v5, depanT))); // acuan puntir yang tak pernah searah batang
    // Tangan menggenggam batang: ibu jari searah batang ke atas, buku jari meneruskan hasta sebisanya.
    tambah(v6, J[NAMA.tangan[s]], J[NAMA.hasta[s]], -1);
    satuan(v6);
    const sejajar = dot(v5, v6);
    tambah(e1, v5, v6, -sejajar * 0.62); // pergelangan menekuk menanggung sisanya
    satuan(e1);
    // Bila batang hampir segaris hasta, bidang siku menentukan putaran tangan.
    tambah(v6, v6, siku[s], 0.25);
    tambah(e2, v6, e1, -dot(v6, e1));
    luruskan(qa, sg > 0 ? [1, -1, 0] : [-1, -1, 0], [0, 0, -1], e2, e1);
    // Pergelangan tangan punya kelembaman sendiri terhadap hasta.
    qBalik(qb, R[NAMA.hasta[s]]); qKali(qa, qb, qa);
    const rl = relTangan[s];
    if (rl) {
      const beda = 2 * Math.acos(Math.min(1, Math.abs(rl[0] * qa[0] + rl[1] * qa[1] + rl[2] * qa[2] + rl[3] * qa[3]))); // paling cepat 25 rad/s
      qSlerp(qa, rl, qa, Math.min(1 - Math.exp(-dt / campur(0.045, 0.2, bobot.kursi + bobot.gondola)), 25 * dt / Math.max(1e-6, beda)));
    }
    if (rl) for (let i = 0; i < 4; i++) rl[i] = qa[i]; else relTangan[s] = [...qa];
    qKali(R[NAMA.tangan[s]], R[NAMA.hasta[s]], qa);
  }
  const tegakT = [0, 1, 0], depanT = [0, 0, -1], kananT = [1, 0, 0];

  // Titik pegang di ski sebagaimana ski itu digambar.
  function tujuanGrab(o, g, s) {
    const [sk, x, z] = GRAB[g].pegang[s], q = pose.ski[sk];
    setel(o, x, 0.07, z); qPutar(o, q.quat, o);
    return tambah(o, o, q.pos);
  }

  // Fisika menukar kuda-kuda dalam satu langkah: berski dengan berdiri bebas (gondola), dan tumpangan dengan ski bebas saat lift melepas.
  // Di sini hadap, kaki, pusat massa, dan tegak lereng pindah berangsur.
  let kuda = null, kudaDari = null, sisaKuda = 0;
  function haluskanKuda(k, dt) {
    if (k.mode === 'rail') { kuda = null; sisaKuda = 0; return k; } // rel dan box dinaiki dengan ski sendiri: tak ada kuda-kuda yang ditukar
    const g = k.mode === 'gondola', lepas = !k.menumpang;
    if (kuda && (lepas || g !== kuda.g)) { kudaDari = kuda; sisaKuda = 0.5; }
    sisaKuda = kuda || lepas ? Math.max(0, sisaKuda - dt) : 0;
    if (lepas) { kuda = null; if (!sisaKuda) return k; }
    const w = halus(0, 0.5, sisaKuda), pos = (p, n) => p.map((v, i) => v - k.pos[i] + (w && w * (kudaDari[n][i] - v + k.pos[i])));
    const quat = (q, n) => (w ? qSlerp([0, 0, 0, 1], q, kudaDari[n], w) : [...q]);
    const beban = (v, n) => v + (w && w * (kudaDari[n] - v));
    const kini = { g, bka: beban(k.ski.ka.beban, 'bka'), bki: beban(k.ski.ki.beban, 'bki'), tegak: k.normal.map((v, i) => v + (w && w * (kudaDari.tegak[i] - v))), arah: w ? k.arah + bungkus(kudaDari.arah - k.arah) * w : k.arah, com: pos(k.com, 'com'), ka: pos(k.ski.ka.pos, 'ka'), ki: pos(k.ski.ki.pos, 'ki'), qka: quat(k.ski.ka.quat, 'qka'), qki: quat(k.ski.ki.quat, 'qki') };
    if (!lepas) kuda = kini;
    if (!w) return k;
    const dunia = (n) => tambah([0, 0, 0], kini[n], k.pos), badan = { ...k, com: dunia('com'), normal: kini.tegak };
    if (lepas && !kudaDari.g) return badan; // ski sudah di kaki: letaknya milik fisika
    return { ...badan, arah: kini.arah, ski: { ka: { ...k.ski.ka, pos: dunia('ka'), quat: kini.qka, beban: kini.bka }, ki: { ...k.ski.ki, pos: dunia('ki'), quat: kini.qki, beban: kini.bki } } };
  }

  // ---- langkah utama ----
  function langkah(dt, k, masukan, medan) {
    pose.kejadian = [];
    dt = jepit(dt, 1e-4, 0.1);
    waktu += dt;
    k = haluskanKuda(k, dt);
    const c = {};
    c.v = k.laju;

    // Kerangka dasar: tegak lereng di salju, badan fisika di udara dan saat jatuh.
    satuan(bu, k.normal);
    setel(bf, -Math.sin(k.arah), 0, -Math.cos(k.arah));
    qArah(B, bu, bf);
    const pakaiBadan = k.diUdara || k.jatuh;
    wUdara += ((pakaiBadan ? 1 : 0) - wUdara) * (1 - Math.exp(-dt / (pakaiBadan ? 0.07 : 0.09)));
    if (k.jatuh) wJatuh = Math.min(1, wJatuh + dt / 0.15); else wJatuh = Math.max(0, wJatuh - dt / 0.25);
    const wb = k.jatuh ? Math.max(wUdara, wJatuh) : wUdara;
    // Sesudah mendarat sikap udara terakhir dilepas berangsur; badan fisika sudah lebih dulu tegak lereng.
    if (pakaiBadan) badanBebas = [...k.badan];
    if (wb > 0.002 && badanBebas) qSlerp(B, B, badanBebas, wb);
    setel(putarB, 0, 0, 0); putarB[3] = 1;
    if (wb > 0.002 && !awal) { qKali(qa, B, qBalik(qa, Blalu)); qSlerp(putarB, putarB, qa, wb); }
    for (let i = 0; i < 4; i++) Blalu[i] = B[i];
    setel(br, 1, 0, 0); qPutar(br, B, br);
    setel(bu, 0, 1, 0); qPutar(bu, B, bu);
    setel(bf, 0, 0, -1); qPutar(bf, B, bf);

    c.phi = Math.atan2(k.simpang, Math.max(0.2, k.tinggiCom)) * (1 - wb);
    c.tegak = Math.atan2(br[1], Math.max(0.2, bu[1])) * (1 - wb);
    c.lajuPutar = awal ? 0 : bungkus(k.arah - (langkah.arah ?? k.arah)) / dt;
    langkah.arah = k.arah;

    // Arah hadap badan: rata-rata bergerak arah laju, jadi tertinggal di dalam belokan (separasi).
    if (awal) { wajah = k.arahLaju; tatapan = k.arahLaju; }
    const tau = (campur(0.38, 0.62, k.pendek) + 0.25 * k.rem) * biasa.pisah * campur(0.35, 1, km);
    wajah = bungkus(wajah + bungkus(k.arahLaju - wajah) * (1 - Math.exp(-dt / tau)));
    const maksPisah = campur(campur(0.16, 0.55, km), 1.05, halus(0.4, 1.1, Math.abs(k.geser)));
    let beda = bungkus(wajah - k.arah - (k.mundur ? Math.PI : 0));
    if (Math.abs(beda) > maksPisah) {
      const lebih = beda - Math.sign(beda) * maksPisah;
      wajah = bungkus(wajah - lebih * (1 - Math.exp(-dt / 0.08)));
      beda = Math.sign(beda) * maksPisah;
    }
    // Meluncur mundur: menoleh lewat satu bahu saja, dipilih saat mulai mundur.
    if (!k.mundur) sisiToleh = 0; else if (!sisiToleh) sisiToleh = bungkus(tatapan - k.arah) < 0 ? -1 : 1;
    c.hadap = k.mundur ? beda * 0.6 + 0.35 * sisiToleh : beda;

    // Variasi per belokan.
    lamaSisi += dt;
    if (k.sisi !== sisiLama) { sisiLama = k.sisi; lamaSisi = 0; sudahTancap = false; acakBelok = acak() * 2 - 1; acakBelok2 = acak() * 2 - 1; ragamBaru(k.sisi < 0 ? -1 : 1); }
    for (let i = 0; i < NR; i++) ragam.r[i] += (ragam.t[i] - ragam.r[i]) * (1 - Math.exp(-dt / ragam.w[i]));
    puncak = Math.max(Math.abs(c.phi), puncak * Math.exp(-dt / 1.1));
    const bagian = Math.abs(c.phi) / jepit(puncak, 0.12, 0.6), besar = halus(0.04, 0.32, puncak) * halus(2, 6, k.laju);
    c.buka = besar * (1 - halus(0.05, 0.42, bagian));
    c.lipat = besar * halus(0.1, 0.45, bagian);
    c.lurus = 1 - besar;
    c.landai = 1 - halus(0.15, 0.5, puncak);
    // Meluncur lurus dan di belokan yang ditahan lama pun sikap berganti: tiap sekitar sedetik berat badan dan tangan pelan-pelan mencari letak baru.
    if ((c.lurus > 0.7 || lamaSisi > 0.9) && k.mode === 'luncur' && (jedaLurus -= dt) < 0) {
      ragamBaru(acak() < 0.5 ? -1 : 1); jedaLurus = 0.8 + 0.6 * acak();
      for (let i = 0; i < NR; i++) ragam.w[i] *= 1.8;
    }
    c.akhir = besar * halus(0.3, 0.8, bagian) * halus(0, -0.6, Math.sign(c.phi) * k.lajuCondong);
    // Kemajuan belokan 0..1 (lebih bila ditahan): badan terus bergerak dari awal sampai akhir belokan.
    const x = lamaSisi / jepit(k.rataSisi ?? 1.2, 0.8, 3);
    c.alur = besar * (campur(x, 1 + 0.4 * (1 - Math.exp(1 - x)), x > 1 ? 1 : 0) - 0.5) * campur(0.3, 1, halus(0.4, 0.8, km));
    // Klip asli: tangan luar menyapu ke depan dada sejak tepi menggigit, tinggal di sana melewati puncak, lalu terbuka lagi menjelang badan tegak untuk menancap dan jadi tangan dalam.
    c.sapu = besar * bobot.luncur * km * (1 - 0.5 * gantung) * halus(0.05, 0.35, x) * halus(0.5, 1.3, k.sisi * (c.phi + 2 * (k.lajuCondong - jepit(k.lajuCondong, -0.2, 0.2))) / jepit(puncak, 0.12, 0.6));
    tampilBelok += (acakBelok - tampilBelok) * (1 - Math.exp(-dt / 0.35));
    tampilBelok2 += (acakBelok2 - tampilBelok2) * (1 - Math.exp(-dt / 0.45));
    // Di belokan landai tangan bergiliran di depan perut, yang lain menggantung di samping; tak pernah keduanya terbuka sama.
    const giliran = 1.6 * tampilBelok2 + derau(waktu * 0.35, 29), rehat = 0.75 * bobot.luncur * km * (1 - 0.5 * gantung) * c.landai;
    c.sapuKa = Math.max(c.phi < 0 ? c.sapu : 0, rehat * halus(0, 0.5, giliran));
    c.sapuKi = Math.max(c.phi > 0 ? c.sapu : 0, rehat * halus(0, 0.5, -giliran));
    for (const e of k.kejadian) if (e.jenis === 'mendarat') mendarat = Math.min(1, (e.vn || 0) / 6);
    mendarat *= Math.exp(-dt / 0.22); tolak = Math.max(k.lompatTekan, tolak * Math.exp(-dt / 0.3));
    lelah = campur(lelah, Math.min(1, Math.max(0, k.g - 0.9) * 0.9), 1 - Math.exp(-dt / 9));
    napas += dt * campur(1.7, 3.1, lelah);

    langkahOleng(dt, k);
    mulaiTancap(k, dt);
    for (const s of SISI) {
      const a = tancap[s];
      if (!a) continue;
      a.t += dt;
      if (a.fase !== 'lepas' && (k.mode !== 'luncur' || (a.fase === 'siap' && a.t > 0.9))) { a.fase = 'lepas'; a.t = 0; }
      if (a.fase === 'lepas' && a.t > 0.34) tancap[s] = null;
    }

    // ---- ski dari kaki ke tangan ----
    // Di antrean gondola ski dilepas dan diangkat ke tangan dalam satu detik; di puncak sebaliknya. Yang keluar dari antrean sudah meluncur, jadi skinya segera dipakai.
    ambil = awal ? +(k.mode === 'gondola') : jepit(ambil + (k.mode === 'gondola' ? dt : k.menumpang ? -dt : -6 * dt), 0, 1);
    wAmbil = halus(0, 1, ambil);
    pose.tanpaSki = ambil > 0;
    pose.diRak = 0; // ditulis pemanggil yang menaruh ski di rak

    // ---- campuran mode ----
    const mode = isi[k.mode] ? k.mode : 'luncur';
    let jumlah = 0;
    for (const m of MODE) {
      if (m !== mode && !bobot[m]) continue;
      const sasar = m === mode ? 1 : 0;
      const tm = m === 'diam' ? 0.35 : m === 'udara' ? 0.12 : m === 'jatuh' ? 0.08 : m === 'bangun' ? 0.3 : 0.17;
      bobot[m] = awal ? sasar : bobot[m] + (sasar - bobot[m]) * (1 - Math.exp(-dt / tm));
      if (bobot[m] < 0.002) bobot[m] = 0;
      jumlah += bobot[m];
    }
    tujuan.fill(0);
    for (const m of MODE) {
      if (!bobot[m]) continue;
      isi[m](P, k, c);
      const w = bobot[m] / jumlah;
      for (let i = 0; i < NS; i++) tujuan[i] += P[i] * w;
    }

    // Ayunan sekunder dan koreksi kecil tak beraturan.
    const hidup = 1 - bobot.jatuh;
    const aktif = halus(1, 8, k.laju) * hidup;
    // Belokan yang ditahan lama tidak dibekukan: badan terus menyeimbang di atas ski, makin terasa makin lama ditahan.
    const imbang = (1 + bobot.luncur) * halus(0.4, 1.3, lamaSisi) * km * aktif;
    tujuan[S.dRoll] += (0.07 * aktif + 0.2 * imbang) * derau(waktu * 1.7, G.benih + 1);
    tujuan[S.dYaw] += (0.07 * aktif + 0.12 * imbang) * derau(waktu * 1.1, G.benih + 2);
    tujuan[S.dAngguk] += ((0.1 * aktif + 0.17 * imbang) * derau(waktu * 1.4, G.benih + 3) + 0.012 * Math.sin(napas) + 0.22 * mendarat) * hidup;
    tujuan[S.tinggi] += (0.02 * aktif + 0.03 * imbang) * derau(waktu * 1.5, G.benih + 11) * bobot.luncur * (1 - k.tanah.gundukan) * (1 - tolak);
    tujuan[S.bahu] += (0.02 + 0.03 * lelah) * Math.sin(napas) * hidup;
    tujuan[S.kaY] += ((0.055 + 0.03 * aktif + 0.09 * imbang) * (1 - 0.6 * c.sapuKa) * derau(waktu * 1.8, G.benih + 5) - 0.07 * mendarat) * hidup;
    tujuan[S.kiY] += ((0.055 + 0.03 * aktif + 0.09 * imbang) * (1 - 0.6 * c.sapuKi) * derau(waktu * 1.65, G.benih + 6) - 0.05 * mendarat) * hidup;
    tujuan[S.kaZ] += 0.045 * derau(waktu * 1.1, G.benih + 7) * hidup;
    tujuan[S.kaX] += (0.08 * aktif + 0.08 * imbang) * (1 - 0.6 * c.sapuKa) * derau(waktu * 1.5, G.benih + 9);
    tujuan[S.kiX] += (0.08 * aktif + 0.08 * imbang) * (1 - 0.6 * c.sapuKi) * derau(waktu * 1.6, G.benih + 10);
    tujuan[S.kiZ] += 0.045 * derau(waktu * 1.15, G.benih + 8) * hidup;
    const gd = k.gundukan || 0;
    tujuan[S.kaY] += jepit(gd, -0.15, 0.2) * 0.3 * aktif;
    tujuan[S.kiY] += jepit(gd, -0.15, 0.2) * 0.25 * aktif;

    // Saat ganti tepi kedua tangan rendah dan di dekat badan; lengan baru terbuka lebar sesudah tepinya menggigit.
    const ganti = bobot.luncur * km * (1 - halus(0.08, 0.3, Math.abs(c.phi - c.tegak + 0.12 * k.lajuCondong))); // condong 0,12 detik lagi: lengan butuh waktu itu untuk turun
    if (ganti > 0) for (const X of [S.kaX, S.kiX]) {
      tujuan[X] = campur(tujuan[X], lunak(tujuan[X], 0.36, 0.46), ganti); tujuan[X + 1] = campur(tujuan[X + 1], lunak(tujuan[X + 1], -0.42, -0.30), ganti);
    }

    // Membungkuk meraih ski yang baru dilepas atau akan dipasang.
    const raih = 4 * ambil * (1 - ambil);
    tujuan[S.dAngguk] += 0.6 * raih; tujuan[S.pAngguk] += 0.35 * raih; tujuan[S.kaY] -= 0.12 * raih; tujuan[S.kaZ] += 0.08 * raih;

    // Kelembaman lengan: percepatan badan menggeser tangan berlawanan arah.
    if (!vLama) vLama = [...k.kec];
    for (let i = 0; i < 3; i++) {
      const a = jepit((k.kec[i] - vLama[i]) / dt, -30, 30);
      percepatan[i] += (a - percepatan[i]) * (1 - Math.exp(-dt / 0.05));
      vLama[i] = k.kec[i];
    }
    const at = dot(percepatan, bu), ar = dot(percepatan, br), af = dot(percepatan, bf);
    const kl = 0.0045 * hidup * (1 - 0.8 * wUdara) * (1 - bobot.kursi - bobot.gondola);
    tujuan[S.kaY] -= at * kl; tujuan[S.kiY] -= at * kl;
    tujuan[S.kaX] -= ar * kl * 0.6; tujuan[S.kiX] += ar * kl * 0.6;
    tujuan[S.kaZ] -= af * kl; tujuan[S.kiZ] -= af * kl;
    // Saat badan berpindah rebah, tangan di sisi yang ditinggalkan tertinggal dan membuka; keduanya turun.
    const susul = 0.13 * besar * bobot.luncur * km * Math.min(1.5, Math.abs(k.lajuCondong));
    tujuan[k.lajuCondong > 0 ? S.kiX : S.kaX] += susul; tujuan[S.kaY] -= 0.5 * susul; tujuan[S.kiY] -= 0.5 * susul;

    if (awal) { nilai.set(tujuan); laju.fill(0); }
    const pecah = dt > 0.02 ? 2 : 1;
    for (let j = 0; j < pecah; j++) for (let i = 0; i < NS; i++) pegas(i, tujuan[i], dt / pecah);
    const N = nilai;

    // ---- grab ----
    // Tangan dan kaki dilepas sebelum ski harus rata lagi untuk mendarat.
    const grab = k.udara && k.udara.sisa > 0.24 ? k.udara.grab : null;
    if (grab) grabKaki = grab;
    if (grabKaki) for (const s of SISI) for (let i = 0; i < 6; i++) {
      const sasar = GRAB[grabKaki][s][i];
      sikapGrab[s][i] = wKaki ? sikapGrab[s][i] + (sasar - sikapGrab[s][i]) * (1 - Math.exp(-dt / 0.06)) : sasar;
    }
    if (grab || wGrab + wKaki > 1e-3) { const e = 1 - Math.exp(-dt / 0.06); wGrab += ((grab ? 1 : 0) - wGrab) * e; wKaki += (wGrab - wKaki) * e; } else if (grabKaki) {
      grabKaki = null; wGrab = wKaki = 0;
      for (const s of SISI) { setel(tarik[s], 0, 0, 0); grabO[s] = null; grabW[s] = 0; }
    }

    lantaiKabin = medan && k.menumpang && k.menumpang.jenis === 'gondola' && k.pos[1] - medan.tinggi(k.pos[0], k.pos[2]) > 0.15 ? k.pos[1] : null;
    if (lantaiKabin === null) satuan(normalT, k.normal); else setel(normalT, 0, 1, 0);

    // ---- ski ----
    for (const s of SISI) {
      const a = k.ski[s], o = pose.ski[s], b = skiB[s];
      salin(o.pos, a.pos);
      for (let i = 0; i < 4; i++) o.quat[i] = a.quat[i];
      if (wKaki > 0.001) {
        // Kaki ditarik ke tangan: letak dan sikap ski menurut badan, bukan menurut fisika.
        const [x, y, z, angguk, belok, miring] = sikapGrab[s], t = tarik[s];
        for (let i = 0; i < 3; i++) o.pos[i] = campur(o.pos[i], k.com[i] + br[i] * (x + t[0]) + bu[i] * (y + t[1]) - bf[i] * t[2] + bf[i] * z, wKaki);
        qSumbu(qa, 0, 1, 0, belok * RAD); qKali(qa, B, qa); qSumbu(qb, 1, 0, 0, angguk * RAD); qKali(qa, qa, qb); qSumbu(qb, 0, 0, 1, miring * RAD); qKali(qa, qa, qb);
        qSlerp(o.quat, o.quat, qa, wKaki);
      }
      setel(b.u, 0, 1, 0); qPutar(b.u, o.quat, b.u);
      setel(b.d, 0, 0, -1); qPutar(b.d, o.quat, b.d);
      setel(b.s, 1, 0, 0); qPutar(b.s, o.quat, b.s);
      qPutar(pergelangan[s], o.quat, PERGELANGAN);
      tambah(pergelangan[s], pergelangan[s], o.pos);
      salin(J[NAMA.kaki[s]], pergelangan[s]);
      for (let i = 0; i < 4; i++) R[NAMA.kaki[s]][i] = o.quat[i];
    }

    // ---- badan atas ----
    badan(R.pinggul, N[S.pYaw], N[S.pRoll], N[S.pAngguk]);
    badan(R.dada, N[S.dYaw], N[S.dRoll], N[S.dAngguk] + koreksi * hidup * (1 - bobot.kursi));
    qSlerp(R.perut, R.pinggul, R.dada, 0.5);
    maju(depanT, N[S.dYaw]);
    // Kerangka tangan sebagian diratakan ke cakrawala.
    const rata = 0.45 * (1 - wb);
    setel(tegakT, bu[0] * (1 - rata), bu[1] * (1 - rata) + rata, bu[2] * (1 - rata));
    tambah(tegakT, tegakT, br, Math.tan(jepit(N[S.dRoll] - c.tegak, -1, 1)) * 0.5);
    satuan(tegakT);
    tambah(depanT, depanT, tegakT, -dot(depanT, tegakT)); satuan(depanT);
    silang(kananT, depanT, tegakT);

    // ---- pinggul: pusat massa tubuh di com fisika ----
    const f = [bf[0], bf[1], bf[2]];
    const PG = J.pinggul;
    const m = k.menumpang;
    const wd0 = m && m.jenis === 'kursi' ? (m.fase === 'duduk' ? 1 : m.fase === 'masuk' ? halus(0.35, 1, m.kemajuan || 0) : m.fase === 'turun' ? 1 - halus(0, 0.75, m.kemajuan || 0) : 0) : 0;
    const diSalju = k.mode === 'duduk' && medan;
    if (diSalju && wDuduk < 0.01) sisiDuduk = medan.tinggi(k.pos[0] + br[0], k.pos[2] + br[2]) >= medan.tinggi(k.pos[0] - br[0], k.pos[2] - br[2]) ? 1 : -1;
    if (diSalju) duduk = 1; else if (m) duduk = 0;
    if (duduk && !awal) {
      // Turun ke salju dan bangkit lagi memakan sekitar satu detik, berangsur di kedua ujungnya.
      const f = 1 + 8 * dt, det = 1 / (f + 16 * dt * dt), sasar = diSalju ? 1 : 0, x = (f * wDuduk + dt * lajuDuduk + 16 * dt * dt * sasar) * det;
      lajuDuduk = (lajuDuduk + 16 * dt * (sasar - wDuduk)) * det; wDuduk = x;
    } else { wDuduk += ((diSalju ? 1 : wd0) - wDuduk) * (awal ? 1 : 1 - Math.exp(-dt / 0.06)); lajuDuduk = 0; }
    // Titik kerja relatif com fisika; geserP menyimpan simpangan samping dan tinggi pinggul dari com.
    const xT = tambah([0, 0, 0], k.com, br, N[S.sampingP]);
    tambah(xT, xT, bu, N[S.tinggi]);
    const bebanKa = 0.12 + Math.pow(jepit(k.ski.ka.beban, 0, 3), 1.3), bebanKi = 0.12 + Math.pow(jepit(k.ski.ki.beban, 0, 3), 1.3);
    const bebas = wb;
    // Tungkai yang mendadak tertekuk saat mendarat ikut mendorong pinggul ke belakang.
    const majuMaks = 3.6 + 7 * halus(2, 6, awal ? 0 : Math.abs(k.tinggiCom - tinggiLama) / dt);
    tinggiLama = k.tinggiCom;
    for (let ulang = 0; ulang < 3; ulang++) {
      for (let i = 0; i < 3; i++) PG[i] = xT[i] + br[i] * geserP[0] + bu[i] * geserP[1];
      // Depan-belakang dari geometri sepatu: betis condong ke depan ±12–20 derajat menurut tekukan.
      let xf = 0, wf = 0;
      const xi = { ka: 0, ki: 0 };
      for (const s of SISI) {
        qPutar(v4, R.pinggul, OFSET[IDX[NAMA.paha[s]]]);
        tambah(v5, PG, v4);
        tambah(v5, v5, pergelangan[s], -1);
        const maj = dot(v5, f);
        tambah(v5, v5, f, -maj);
        const hu = jepit(panjang(v5), 0.3, TUNGKAI_PANJANG - 0.005);
        const tk = 1 - (hu - 0.45) / 0.4;
        const sig = (12.5 + 9.5 * jepit(tk, 0, 1)) * RAD;
        const naik = hu - BETIS * Math.cos(sig);
        const mundur = Math.sqrt(Math.max(0, PAHA * PAHA - naik * naik));
        const w = s === 'ka' ? bebanKa : bebanKi;
        xi[s] = BETIS * Math.sin(sig) - mundur;
        xf += w * (dot(pergelangan[s], f) + xi[s] - dot(v4, f));
        wf += w;
      }
      let pf = xf / wf;
      if (bebas > 0.01) pf = campur(pf, dot(k.com, f) - 0.1 * Math.sin(N[S.dAngguk]), 0.55 * bebas);
      // Pinggul punya kelembaman: letak depan-belakang terhadap com tak pernah meloncat.
      const cf = dot(k.com, f), kp = 1 - Math.exp(-dt / 0.02);
      if (awal) majuP = pf - cf;
      pf = cf + majuP + jepit((pf - cf - majuP) * kp, -majuMaks * dt, majuMaks * dt);
      if (ulang === 2) majuP = pf - cf;
      tambah(PG, PG, f, pf - dot(PG, f));
      if (wDuduk > 0.001) {
        // Duduk: pinggul di bantalan kursi, betis menggantung.
        for (let i = 0; i < 3; i++) v4[i] = (pergelangan.ka[i] + pergelangan.ki[i]) / 2 - bf[i] * 0.37 + bu[i] * 0.45;
        if (duduk) {
          for (let i = 0; i < 3; i++) v4[i] = (pergelangan.ka[i] + pergelangan.ki[i]) / 2 + br[i] * sisiDuduk * 0.48 - bf[i] * 0.34;
          v4[1] = medan.tinggi(v4[0], v4[2]) + 0.13;
        }
        for (let i = 0; i < 3; i++) PG[i] = campur(PG[i], v4[i], wDuduk);
      }
      // Tungkai tak bisa ditarik lebih panjang dari lurus.
      let mentok = false;
      for (let j = 0; j < 2; j++) for (const s of SISI) {
        qPutar(v4, R.pinggul, OFSET[IDX[NAMA.paha[s]]]);
        tambah(v5, PG, v4);
        tambah(v5, v5, pergelangan[s], -1);
        const l = panjang(v5);
        // Mendekati lurus lutut mengunci berangsur, bukan membentur batas.
        if (l > TUNGKAI_LEMBUT) {
          const sisa = TUNGKAI_PANJANG - TUNGKAI_LEMBUT, boleh = TUNGKAI_LEMBUT + sisa * (1 - Math.exp((TUNGKAI_LEMBUT - l) / sisa));
          tambah(PG, PG, v5, (boleh - l) / l); mentok = true; continue;
        }
        // Pinggul selalu di atas sepatu dan cukup jauh: didorong searah tegak sepatu.
        const hu = dot(v5, skiB[s].u), perlu = Math.sqrt(Math.max(0.04, TUNGKAI_PENDEK * TUNGKAI_PENDEK - l * l + hu * hu));
        if (hu < perlu) { tambah(PG, PG, skiB[s].u, perlu - hu); mentok = true; }
      }
      // Koreksi pinggul berangkat dari letak yang benar-benar tercapai, supaya tak menumpuk lalu tersentak lepas.
      if (mentok && wDuduk < 0.001) { tambah(v4, PG, xT, -1); geserP[0] = dot(v4, br); geserP[1] = dot(v4, bu); }
      pasangBadan(N);
      tungkai('ka', bebas); tungkai('ki', bebas);
      if (ulang === 2) break;
      hitungCom();
      tambah(v4, xT, com, -1);
      if (duduk && wDuduk > 0.001) continue; // berat badan ditopang salju, bukan ski
      geserP[0] = jepit(geserP[0] + dot(v4, br) * 1.15, -0.45, 0.45);
      geserP[1] = jepit(geserP[1] + dot(v4, bu) * 1.15, -0.5, 0.4);
    }
    // Keseimbangan depan-belakang: badan atas mengoreksi pelan supaya com di atas telapak.
    if (!k.jatuh && !k.diUdara && wDuduk < 0.1) {
      const err = dot(com, f) - (dot(pergelangan.ka, f) * bebanKa + dot(pergelangan.ki, f) * bebanKi) / (bebanKa + bebanKi) - 0.035;
      koreksi = jepit(koreksi - err * dt * 4, -0.3, 0.3);
      koreksi *= Math.exp(-dt / 1.5);
    } else koreksi *= Math.exp(-dt / 0.3);
    if (k.jatuh && medan) angkatDariSalju(medan);
    if (!m && !pose.tanpaSki) for (const s of SISI) ikutSepatu(s, Math.max(bebas * (1 - bobot.bangun), Math.min(1, 3 * bobot.skating) * halus(0.4, 0.12, k.ski[s].beban)), Math.min(1, 3 * bobot.skating));
    for (const s of SISI) {
      tambah(v4, J[NAMA.betis[s]], pergelangan[s], -1);
      arahLutut[s] = salin(arahLutut[s] || [0, 0, 0], tambah(v4, v4, tambah(v5, J[NAMA.paha[s]], pergelangan[s], -1), -dot(v4, v5) / Math.max(0.01, dot(v5, v5))));
      satuan(arahLutut[s]);
    }

    // ---- kepala ----
    jedaFokus -= dt;
    if (jedaFokus < 0) {
      jedaFokus = 1.2 + acak() * 3.5;
      fokusSasar = acak() < 0.5 ? 0 : (acak() - 0.5) * campur(0.5, 1.3, bobot.diam + bobot.kursi + bobot.gondola + bobot.tarik);
      tundukSasar = 0;
      if (bobot.kursi + bobot.gondola > 0.5) {
        // Di lift: menoleh ke jendela atau teman di samping, menunduk ke lereng, sesekali lurus.
        const r = acak(), sisi = acak() < 0.5 ? -1 : 1;
        fokusSasar = r < 0.2 ? 0 : sisi * (r < 0.45 ? 0.35 * acak() : 0.45 + 0.7 * acak());
        tundukSasar = r > 0.2 && r < 0.45 ? 0.3 + 0.25 * acak() : 0.24 * (acak() - 0.5);
        jedaFokus += 1.5 * acak();
      }
    }
    const lambat = campur(0.2, 0.4, bobot.kursi + bobot.gondola);
    fokus += (fokusSasar - fokus) * (1 - Math.exp(-dt / lambat));
    tunduk += (tundukSasar - tunduk) * (1 - Math.exp(-dt / lambat));
    // Menjelang akhir belokan mata sudah pindah ke belokan berikutnya; tak setiap kali sama jauhnya.
    const jelang = besar * halus(0.6, 1, x) * (1 - halus(1.2, 1.6, x)) * jepit(0.5 + ragam.r[17], 0, 1.3);
    const intip = (-k.niat * campur(0.1, 0.34, km) * (1 + 0.5 * ragam.r[16]) + 0.3 * km * Math.sign(k.sisi) * jelang) * halus(2, 8, k.laju);
    let arahTatap = (k.laju > 0.8 && (!m || k.mode === 'rail') ? k.arahLaju : k.arah) + intip + fokus * campur(1, 0.8, halus(2, 9, k.laju));
    if (sisiToleh) { const d = bungkus(arahTatap - k.arah) * sisiToleh; arahTatap = k.arah + sisiToleh * (k.laju > 0.8 ? Math.min(d < 0 ? d + 2 * Math.PI : d, 2.3) : 2.3); }
    tatapan = bungkus(tatapan + bungkus(arahTatap - tatapan) * (1 - Math.exp(-dt / 0.13)));
    setel(v4, -Math.sin(tatapan), 0, -Math.cos(tatapan));
    // Pandangan mengikuti lereng di depan, sedikit ke bawah.
    const lereng = -(v4[0] * k.normal[0] + v4[2] * k.normal[2]) / Math.max(0.3, k.normal[1]);
    const lihat = lereng * 0.75 - campur(0.16, 0.1, halus(2, 12, k.laju)) - 0.12 * (1 - km) + 0.03 * derau(waktu * 0.4, 71) - tunduk;
    v4[1] = lihat; satuan(v4);
    const rolK = N[S.kRoll];
    silang(v5, v4, [0, 1, 0]); satuan(v5);
    const atasK = [v5[0] * Math.sin(rolK), Math.cos(rolK), v5[2] * Math.sin(rolK)];
    tambah(atasK, atasK, v4, -dot(atasK, v4));
    qArah(qa, atasK, v4);
    // Di udara berputar dan saat jatuh kepala ikut badan, mendahului putaran.
    const bebasK = Math.max(wJatuh, k.udara && (k.udara.adaSalto || Math.abs(k.udara.putar) > 0.7) ? wUdara : 0);
    if (bebasK > 0.01) {
      const sudahSiap = k.udara ? halus(0.35, 0.1, k.udara.sisa) : 0;
      badan(qb, N[S.dYaw] + jepit(c.lajuPutar * 0.12, -0.8, 0.8), N[S.dRoll] * 0.7, N[S.dAngguk] * 0.35 - 0.05);
      qSlerp(qa, qa, qb, bebasK * (1 - sudahSiap));
    }
    batasiKepala(qa);
    if (awal) for (let i = 0; i < 4; i++) R.kepala[i] = qa[i];
    // Leher berputar paling cepat sekitar 10 rad/detik.
    const kepalaMau = 2 * Math.acos(Math.min(1, Math.abs(R.kepala[0] * qa[0] + R.kepala[1] * qa[1] + R.kepala[2] * qa[2] + R.kepala[3] * qa[3])));
    qSlerp(R.kepala, R.kepala, qa, Math.min(1 - Math.exp(-dt / 0.055), campur(10, 4.5, bobot.kursi + bobot.gondola) * dt / Math.max(0.01, kepalaMau)));
    batasiKepala(R.kepala);
    qSlerp(R.leher, R.dada, R.kepala, 0.45);
    pasang('leher', 'dada'); pasang('kepala', 'leher');

    // ---- lengan dan tongkat ----
    const pusat = [0, 0, 0], wSiku = 1 - Math.exp(-dt / 0.055);
    for (let i = 0; i < 3; i++) pusat[i] = (J.lengan_ka[i] + J.lengan_ki[i]) / 2;
    for (const s of SISI) {
      const sg = s === 'ka' ? 1 : -1, X = s === 'ka' ? S.kaX : S.kiX;
      const T = [0, 0, 0];
      for (let i = 0; i < 3; i++) T[i] = pusat[i] + kananT[i] * sg * N[X] + tegakT[i] * N[X + 1] + depanT[i] * N[X + 2];
      const tinggiT = dot(T, normalT) - dot(k.pos, normalT);
      if (tinggiT < 0.55) tambah(T, T, normalT, 0.7 * (0.55 - tinggiT) * bobot.luncur); // di jongkok dalam tangan tak turun ke betis: batangnya akan terpental ke atas
      if (m && m.jenis === 'kursi') { // tangan bertumpu di paha, tak ikut dada yang mengayun: batangnya tetap di celah antara lutut dan palang (76 cm di atas telapak, 16 cm di depannya)
        tambah(v4, m.pos, T, -1);
        tambah(T, T, depanT, 0.9 * wDuduk * (dot(v4, depanT) - 0.08)); tambah(T, T, tegakT, 0.9 * wDuduk * (dot(v4, tegakT) + 0.76));
      }
      // Tangan mengejar titik pegangnya dalam kerangka badan, jadi berganti grab di udara pun tak meloncat.
      const w = grabKaki ? grabW[s] += ((GRAB[grabKaki].pegang[s] ? wKaki : 0) - grabW[s]) * (1 - Math.exp(-dt / 0.04)) : 0;
      if (w > 0.002) {
        if (GRAB[grabKaki].pegang[s]) {
          tujuanGrab(v4, grabKaki, s); tambah(v4, v4, k.com, -1); qPutar(v4, qBalik(qb, B), v4);
          if (!grabO[s]) grabO[s] = [...v4]; else tambah(grabO[s], grabO[s], tambah(v4, v4, grabO[s], -1), 1 - Math.exp(-dt / 0.05));
        }
        if (grabO[s]) { qPutar(v4, B, grabO[s]); for (let i = 0; i < 3; i++) T[i] = campur(T[i], v4[i] + k.com[i], w); }
      } else grabO[s] = null;
      lengan(s, sg, T, N[s === 'ka' ? S.sikuKa : S.sikuKi], wSiku);
      if (w > 0.002 && GRAB[grabKaki].pegang[s]) {
        // Lengan yang belum sampai ditolong lutut: ski yang dipegang ditarik mendekat sampai tangan menyentuhnya.
        const t = tarik[GRAB[grabKaki].pegang[s][0]];
        tujuanGrab(v4, grabKaki, s); tambah(v4, J[NAMA.tangan[s]], v4, -1); qPutar(v4, qBalik(qb, B), v4);
        for (let i = 0; i < 3; i++) t[i] = jepit(t[i] + v4[i] * w * (1 - Math.exp(-dt / 0.08)), -0.15, 0.15);
      }
      pasangTongkat(s, sg, N[s === 'ka' ? S.tKaA : S.tKiA], N[s === 'ka' ? S.tKaX : S.tKiX], medan, dt, k);
    }
    if (pose.tanpaSki) pegangSki(medan);

    salin(pose.pinggul, J.pinggul);
    for (let i = 0; i < TULANG.length; i++) {
      const q = R[TULANG[i]];
      rot[i * 4] = q[0]; rot[i * 4 + 1] = q[1]; rot[i * 4 + 2] = q[2]; rot[i * 4 + 3] = q[3];
    }
    awal = false;
    return pose;
  }

  function pasangBadan(N) {
    pasang('perut', 'pinggul');
    pasang('dada', 'perut');
    for (const s of SISI) {
      const sg = s === 'ka' ? 1 : -1;
      pasang(NAMA.paha[s], 'pinggul');
      // Bahu terangkat sedikit oleh napas dan kaku.
      qSumbu(qb, 0, 0, 1, sg * N[S.bahu] + biasa.bahu * 0.5);
      qKali(R[NAMA.bahu[s]], R.dada, qb);
      pasang(NAMA.bahu[s], 'dada');
      pasang(NAMA.lengan[s], NAMA.bahu[s]);
    }
  }
  function hitungCom() {
    setel(com, 0, 0, 0);
    let mt = 0;
    const tambahM = (m, a, b, t) => { for (let i = 0; i < 3; i++) com[i] += m * campur(a[i], b[i], t); mt += m; };
    qPutar(v6, R.dada, OFSET[IDX.leher]);
    tambah(v6, J.dada, v6);
    tambahM(MASSA.pinggul, J.pinggul, J.perut, 0);
    tambahM(MASSA.perut, J.perut, J.dada, 0.5);
    tambahM(MASSA.dada, J.dada, v6, 0.5);
    tambahM(MASSA.kepala, J.dada, v6, 1.55);
    for (const s of SISI) {
      // Lengan didekati di depan dada supaya com tak bergantung pada ayunan tangan.
      const L = J[NAMA.lengan[s]];
      for (let i = 0; i < 3; i++) v5[i] = L[i] - tegakT[i] * 0.2 + depanT[i] * 0.12;
      tambahM(MASSA.lengan + MASSA.hasta, v5, v5, 0);
      tambahM(MASSA.paha, J[NAMA.paha[s]], J[NAMA.betis[s]], 0.42);
      tambahM(MASSA.betis, J[NAMA.betis[s]], pergelangan[s], 0.43);
      tambahM(MASSA.kaki, pergelangan[s], pergelangan[s], 0);
    }
    for (let i = 0; i < 3; i++) com[i] /= mt;
  }
  const qr = [0, 0, 0, 1];
  function batasiKepala(q) {
    // Leher: gabungan putar/angguk maksimum ±75 derajat terhadap dada.
    const d = 2 * Math.acos(Math.min(1, Math.abs(q[0] * R.dada[0] + q[1] * R.dada[1] + q[2] * R.dada[2] + q[3] * R.dada[3])));
    const maks = 72 * RAD;
    if (d > maks) { qSlerp(qr, R.dada, q, maks / d); for (let i = 0; i < 4; i++) q[i] = qr[i]; }
  }
  function angkatDariSalju(medan) {
    let kurang = 0;
    for (const [t, r] of [['pinggul', 0.13], ['dada', 0.14], ['betis_ka', 0.06], ['betis_ki', 0.06]]) {
      const p = J[t];
      kurang = Math.max(kurang, medan.tinggi(p[0], p[2]) + r - p[1]);
    }
    qPutar(v6, R.dada, OFSET[IDX.leher]);
    tambah(v6, J.dada, v6, 1.35);
    kurang = Math.max(kurang, medan.tinggi(v6[0], v6[2]) + 0.13 - v6[1]);
    if (kurang <= 0) return;
    const naik = Math.min(kurang, 0.6);
    J.pinggul[1] += naik;
    for (let j = 0; j < 3; j++) for (const s of SISI) {
      qPutar(v4, R.pinggul, OFSET[IDX[NAMA.paha[s]]]);
      tambah(v5, J.pinggul, v4);
      tambah(v5, v5, pergelangan[s], -1);
      const l = panjang(v5);
      // Ski ikut terangkat bila tungkai tak sampai: kaki tetap di dalam sepatu.
      if (l > TUNGKAI_PANJANG) {
        const g = (l - TUNGKAI_PANJANG) / l;
        tambah(pergelangan[s], pergelangan[s], v5, g);
        tambah(pose.ski[s].pos, pose.ski[s].pos, v5, g);
        continue;
      }
      // Badan yang tertahan salju tidak menembus kakinya: ski yang mengalah.
      const u = skiB[s].u, hu = dot(v5, u), perlu = Math.sqrt(Math.max(0.04, TUNGKAI_PENDEK * TUNGKAI_PENDEK - l * l + hu * hu));
      if (hu < perlu) {
        tambah(pergelangan[s], pergelangan[s], u, hu - perlu);
        tambah(pose.ski[s].pos, pose.ski[s].pos, u, hu - perlu);
      }
    }
    pasangBadan(nilai);
    tungkai('ka', 1); tungkai('ki', 1);
  }
  function ikutSepatu(s, w, wBelakang) {
    // Tanpa salju di bawahnya ski ikut betis: sepatu hanya memberi sedikit gerak di pergelangan.
    // Di salju hanya kemiringan samping yang ikut, bila betis meminta lebih daripada kelenturan sepatu.
    const o = pose.ski[s];
    tambah(v4, J[NAMA.betis[s]], pergelangan[s], -1);
    satuan(v4);
    qPutar(v5, qBalik(qb, o.quat), v4);
    const maj = Math.atan2(-v5[2], v5[1]), sam = Math.asin(jepit(v5[0], -1, 1));
    const mj = maj < 0 ? campur(maj, Math.max(maj, -4 * RAD), Math.max(w, wBelakang)) : campur(maj, Math.min(maj, 30 * RAD), w), ls = campur(13, 9, w) * RAD, sm = jepit(sam, -ls, ls);
    if (Math.abs(mj - maj) + Math.abs(sm - sam) < 1e-3) return;
    setel(v6, Math.sin(sm), Math.cos(sm) * Math.cos(mj), -Math.cos(sm) * Math.sin(mj));
    qPutar(v6, o.quat, v6);
    silang(v5, v6, v4);
    const l = panjang(v5), a = Math.atan2(l, dot(v6, v4));
    if (l < 1e-5) return;
    qSumbu(qb, v5[0] / l, v5[1] / l, v5[2] / l, a);
    qKali(o.quat, qb, o.quat);
    qPutar(v6, o.quat, PERGELANGAN);
    tambah(o.pos, pergelangan[s], v6, -1);
    for (let i = 0; i < 4; i++) R[NAMA.kaki[s]][i] = o.quat[i];
    setel(v5, 0, 0, -1); qPutar(v5, o.quat, v5);
    tambah(v4, pergelangan[s], J[NAMA.betis[s]], -1);
    luruskan(R[NAMA.betis[s]], OFSET[IDX[NAMA.kaki[s]]], DEPAN0, v4, v5);
  }
  function pegangSki(medan) {
    // Di gondola ski dan tongkat dipegang tegak di depan bahu kanan.
    const T = J.tangan_ka;
    for (const s of SISI) {
      const o = pose.ski[s], g = s === 'ka' ? 0.025 : -0.025;
      setel(v5, depanT[0], 0, depanT[2]); satuan(v5);
      // Alas bertemu alas: ski kiri berguling setengah putaran sambil ditegakkan.
      qSlerp(o.quat, o.quat, qArah(qa, [-v5[0], 0, -v5[2]], [0, 1, 0]), wAmbil);
      if (s === 'ki') qKali(o.quat, o.quat, qSumbu(qb, 0, 0, 1, Math.PI * wAmbil));
      for (let i = 0; i < 3; i++) o.pos[i] = campur(o.pos[i], T[i] + v5[i] * (0.05 + g) + (i === 1 ? -0.25 : 0), wAmbil);
      // Selama ditegakkan ekornya bertumpu di lantai, tidak menembusnya.
      setel(v4, 0, 0, -0.86); qPutar(v4, o.quat, v4);
      if (medan) o.pos[1] = Math.max(o.pos[1], lantai(medan, o.pos[0] - v4[0], o.pos[2] - v4[2]) + v4[1]);
    }
  }

  return { langkah, pose, nilai };
}
