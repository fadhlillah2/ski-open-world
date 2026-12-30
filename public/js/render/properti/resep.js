// Daftar benda berulang dan pembuat modelnya; dipakai perakit dan alat/properti/panggang.mjs.
import { JENIS } from '../../lift/lift.js';
import * as Benda from './benda.js';
import * as Wahana from './wahana.js';
import * as Stasiun from './stasiun.js';
import { BANGUNAN, rumah } from './bangunan.js';

// Benda berulang: model per tingkat rinci, jarak pergantian, jari-jari, tinggi pusat, dan jejak tabrakan [dx, dz, hw, hd, r, tinggi].
// bayang: banyaknya tingkat rinci terdekat yang berbayang; bawaannya semua.
export const JARI_MENARA = { kursi: 0.42, gondola: 0.55, tarik: 0.2 };
// Bayangan benda setinggi itu saat matahari terendah (9 derajat), dikali dua untuk lereng yang ikut turun; 230 m = batas bayangan benda di dalam layar.
const naungan = (tinggi) => ({ longgar: 2 * tinggi / Math.tan(Math.PI / 20), bayangSampai: 230 });
const rumahDari = (o) => (l) => rumah(o, l);
export const RESEP = {
  tiang: { model: Benda.tiangTepi, rangkaJauh: [[[[0, -0.2, 0], [0, 1.95, 0]], 0.024]], sampai: [18, 60, 900], jari: 1.7, naik: 1, berwarna: true },
  ujung: { model: Benda.ujungOranye, rangkaJauh: [[[[0, 1.62, 0], [0, 1.96, 0]], 0.028]], warnaJauh: 0xf06a12, sampai: [18, 700], bayang: 0, jari: 1.2, naik: 1 },
  cakram: { model: Benda.pelatCakram, sampai: [30, 400], bayang: 1, jari: 1.2, naik: 1, berwarna: true },
  papan1: { model: Benda.badanPapan(1), sampai: [30, 600], bayang: 1, jari: 2.5, naik: 1.5, pepat: [[-0.62, 0.06, 0, 0, 0.09, 3], [0.62, 0.06, 0, 0, 0.09, 3]] },
  papan2: { model: Benda.badanPapan(2), sampai: [30, 600], bayang: 1, jari: 2.5, naik: 1.5, pepat: [[0, 0.06, 0.62, 0, 0.09, 3]] },
  papan3: { model: Benda.badanPapan(3), sampai: [30, 600], bayang: 1, jari: 2.5, naik: 1.5, pepat: [[0, 0.06, 0.62, 0, 0.09, 3]] },
  papan4: { model: Benda.badanPapan(4), sampai: [30, 600], bayang: 1, jari: 2.5, naik: 1.5, pepat: [[0, 0.06, 0.62, 0, 0.09, 3]] },
  papan5: { model: Benda.badanPapan(5), sampai: [30, 600], bayang: 1, jari: 2.5, naik: 1.5, pepat: [[0, 0.06, 0.62, 0, 0.09, 3]] },
  peta: { model: Benda.papanPeta, sampai: [35, 700], bayang: 1, jari: 3.4, naik: 2, pepat: [[0, 0, 1.85, 0.1, 0, 3.8]] },
  awas: { model: Benda.tiangAwas, sampai: [25, 400], bayang: 1, jari: 1.9, naik: 1.2, pepat: [[0, 0, 0, 0, 0.06, 2.2]] },
  bundar: { model: Benda.papanBundar, rangkaJauh: [[[[0, -0.2, 0], [0, 2.68, 0]], 0.04]], warnaJauh: 0x5b4332, sampai: [28, 900], bayang: 1, jari: 2.1, naik: 1.3, berwarna: true, pepat: [[0, 0, 0, 0, 0.05, 2.6]] },
  spandukAwas: { model: Benda.spandukAwas, sampai: [28, 900], jari: 1.8, naik: 1, pepat: [[0, 0, 0.8, 0.03, 0, 1.5]] },
  umbul: { model: Benda.umbul, sampai: [28, 900], jari: 2.6, naik: 2, berwarna: true, pepat: [[0, 0, 0, 0, 0.04, 3.9]] },
  tiangJaring: { model: Benda.tiangJaring, rangkaJauh: [[[[0, -0.2, 0], [0, 1.75, 0.05]], 0.021]], sampai: [20, 450], bayang: 1, jari: 1.4, naik: 0.8, berwarna: true },
  pagarSalju: { model: Benda.pagarSalju, sampai: [35, 700], jari: 2.9, naik: 0.8, pepat: [[1.25, 0, 1.3, 0.06, 0, 1.6]] },
  slalom: { model: Benda.tiangSlalom, sampai: [20, 500], bayang: 1, jari: 1.2, naik: 0.9, berwarna: true },
  kain: { model: Benda.kainGerbang, sampai: [25, 700], bayang: 1, jari: 1, naik: 1.2, berwarna: true },
  meriamSalju: { model: Benda.mesinSalju, sampai: [28, 90, 1400], bayang: 2, jari: 4.8, naik: 1, pepat: [[0, 0, 0.6, 0.8, 0.3, 2.4]] },
  tombakSalju: { model: Benda.tombakSalju, sampai: [30, 1100], bayang: 1, jari: 6, naik: 4.5, pepat: [[0, 0, 0, 0, 0.26, 3], [0.62, 0.45, 0.26, 0.17, 0, 1]] },
  bangku: { model: Benda.bangkuKayu, sampai: [30, 250], bayang: 1, jari: 1.3, naik: 0.5, balik: true, pepat: [[0, 0, 0.95, 0.3, 0, 0.9]] },
  meja: { model: Benda.meja, sampai: [30, 250], bayang: 1, jari: 1.5, naik: 0.5, pepat: [[0, 0, 1, 0.8, 0, 0.75]] },
  rakSki: { model: Benda.rak(11, 3), sampai: [30, 300], bayang: 1, jari: 2, naik: 0.9, balik: true, pepat: [[0, 0, 1.5, 0.3, 0, 1.7]] },
  rakSkiB: { model: Benda.rak(5, 14), sampai: [30, 300], bayang: 1, jari: 2, naik: 0.9, balik: true, pepat: [[0, 0, 1.5, 0.3, 0, 1.7]] },
  penggiling: { model: Benda.groomer, sampai: [28, 1200], jari: 5.3, naik: 1.5, pepat: [[0, 0, 2.1, 3.4, 0.2, 3]] },
  pondok: { model: rumahDari(BANGUNAN.pondok), sampai: [48, 160, 4000], jari: 17, naik: 6, balik: true, rumah: BANGUNAN.pondok, ...naungan(15) },
  kafe: { model: rumahDari(BANGUNAN.kafe), sampai: [45, 150, 4000], jari: 18.2, naik: 4, balik: true, rumah: BANGUNAN.kafe, ...naungan(9.3) },
  gubuk: { model: rumahDari(BANGUNAN.gubuk), sampai: [30, 110, 2500], jari: 7.9, naik: 2.5, balik: true, rumah: BANGUNAN.gubuk, ...naungan(6.1) },
  chalet: { model: rumahDari(BANGUNAN.chalet), sampai: [30, 140, 4000], jari: 12.5, naik: 5, balik: true, rumah: BANGUNAN.chalet, ...naungan(10.6) },
  chaletB: { model: rumahDari(BANGUNAN.chaletB), sampai: [30, 140, 4000], jari: 12.4, naik: 5, balik: true, rumah: BANGUNAN.chaletB, ...naungan(11.2) },
  chaletC: { model: rumahDari(BANGUNAN.chaletC), sampai: [30, 140, 4000], jari: 14, naik: 5, balik: true, rumah: BANGUNAN.chaletC, ...naungan(13.7) },
  // Lift: wahana diisi ulang tiap frame. Kabin tetap berpintu sejauh panjang balai, sebab orang lewat di pintunya yang terbuka.
  kursi: { model: Wahana.kursi, rangkaJauh: Wahana.RANGKA_JAUH.kursi, sampai: [20, 50, 2200], jari: 2.6, naik: -2.4, gerak: true },
  palang: { model: Wahana.palangKursi, sampai: [20, 130], bayang: 1, jari: 2, naik: 0, gerak: true },
  gondola: { model: Wahana.gondola, rangkaJauh: Wahana.RANGKA_JAUH.gondola, sampai: [6, 36, 95, 3200], jari: 3.2, naik: -3, gerak: true },
  daunKanan: { model: () => Wahana.daunPintu(1), sampai: [36], jari: 2.6, naik: -3, gerak: true },
  daunKiri: { model: () => Wahana.daunPintu(-1), sampai: [36], jari: 2.6, naik: -3, gerak: true },
  pegas: { model: Wahana.kotakPegas, sampai: [22, 500], bayang: 0, jari: 0.8, naik: -0.3, gerak: true },
  batang: { model: Wahana.batangT, sampai: [22, 400], bayang: 1, jari: 1.2, naik: 0.5, gerak: true },
  roda28: { model: () => Stasiun.rodaBesar(2.8), sampai: [120], bayang: 0, jari: 3, naik: 0, gerak: true },
  roda16: { model: () => Stasiun.rodaBesar(1.65), sampai: [200], jari: 2, naik: 0, gerak: true },
  lengan: { model: Stasiun.lenganGerbang, sampai: [70], bayang: 0, jari: 2.2, naik: 0, gerak: true },
  gunduk: { model: Wahana.gundukSalju, sampai: [120], bayang: 0, jari: 1.6, naik: 0 },
};
export const MENARA = naungan(20.5); // menara gondola tertinggi
for (const j of ['kursi', 'gondola', 'tarik']) {
  RESEP[`ruas-${j}`] = { model: (l) => Wahana.ruasMenara(j, l), sampai: [28, 110, 3000], jari: 2, naik: 1.5, ...MENARA };
  RESEP[`kepala-${j}`] = { model: (l) => Wahana.kepalaMenara(j, JENIS[j].g, l), sampai: [30, 110, 3000], jari: 4.5, naik: 0, ...MENARA };
  RESEP[`matras-${j}`] = { model: (l) => Wahana.matras(JARI_MENARA[j], l), sampai: [12, 40, 350], bayang: 1, jari: 1.6, naik: 1 };
}
// Kotak padat stasiun [dx, dz, hw, hd, r, tinggi] di ujung bawah (0) dan atas (1). Pagar antre tidak padat: pemain yang masuk koridornya bisa terjebak.
const balai = (cermin) => [[-6.1 * cermin, -7.6, 0.3, 15.8, 0, 6], [8.7 * cermin, -7.6, 0.3, 15.8, 0, 6], [0, 6.1, 1.1, 1.2, 0, 2.4], ...[-3, -11.5, -20].map((dz) => [0, dz, 0.28, 0.35, 0, 5])];
const terminal = (dx) => [[0, -2.6, 0.4, 0.75, 0, 4], [0, -11.6, 0.4, 0.75, 0, 4], [dx, -3.6, 1.15, 1.25, 0, 2.6]];
const roda = [0, -0.6, 0.75, 1.2, 0, 4.5];
export const PEPAT_STASIUN = {
  gondola: [balai(1), balai(-1)], kursi: [terminal(6.9), terminal(6.6)],
  tarik: [[roda, [4.9, -1.2, 1.15, 1.25, 0, 2.6]], [roda, [-4.6, -7, 1.15, 1.25, 0, 2.6]]],
};
const STASIUN = { kursi: Stasiun.stasiunKursi, gondola: Stasiun.stasiunGondola, tarik: Stasiun.stasiunTarik };
const RUANG_STASIUN = { kursi: { sampai: [42, 130, 3500], jari: 16, naik: 3, ...naungan(6.5) }, gondola: { sampai: [55, 160, 4500], jari: 27.5, naik: 4, ...naungan(9) }, tarik: { sampai: [35, 120, 1500], jari: 14.5, naik: 3, ...naungan(6.3) } };
for (const j of ['kursi', 'gondola', 'tarik']) for (const ujung of [0, 1]) RESEP[`stasiun-${j}-${ujung}`] = { model: (l) => STASIUN[j](ujung, l), ...RUANG_STASIUN[j] };
