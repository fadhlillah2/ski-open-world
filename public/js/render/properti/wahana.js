// Wahana dan menara lift. Kerangka wahana sama dengan lift/lift.js: asal di jepitan kabel, -Z maju, +X sisi luar.
import { Bentuk } from './bentuk.js';
import { IKUT_BALAI, NYALA } from './bahan.js';
import { derau } from '../../fisika/mat.js';

const SENG = 0xa9adb0, GELAP = 0x1d1f22, HITAM = 0x101113;
const seng = { metal: 0.75, kasar: 1, salju: 0.6 };
const MERAH = 0x93211e;

function jepitan(b, rinci) {
  b.pakai('baja', 0x8b9094, { ...seng, salju: 0.25 });
  if (!rinci) return b.kotak(0.12, 0.26, 0.34, 0.05, -0.08, 0);
  b.kotak(0.1, 0.2, 0.36, 0.075, -0.05, 0, { t: 0.02 }).kotak(0.05, 0.13, 0.2, -0.045, -0.02, 0, { t: 0.015 });
  b.pakai('cat', 0xc9a227, { metal: 0.2, salju: 0.2 }).tabung([0.1, -0.17, -0.2], [0.1, -0.17, 0.2], 0.052, 0.052, 10);
  b.pakai('cat', GELAP, { salju: 0 });
  for (const z of [-0.13, 0.13]) b.tabung([0.13, 0.05, z], [0.19, 0.05, z], 0.06, 0.06, 10);
  b.tabung([0.2, -0.02, 0], [0.26, -0.02, 0], 0.075, 0.075, 12);
  return b;
}

export const PALANG = { poros: [0, -2.75, 0.2], buka: 1.75 };

const LENGAN_KURSI = [[0.06, -0.12, 0], [0.3, -0.3, 0], [0.33, -0.95, 0.04], [0, -1.55, 0.2], [0, -2.32, 0.3]];
const LENGAN_KABIN = [[0.06, -0.12, 0], [0.32, -0.3, 0], [0.36, -1.0, 0], [0, -1.5, 0], [0, -2.1, 0]];
// Batang tipis pada tingkat rinci terjauh: [titik, jari-jari], digambar sebagai pita bahan kabel supaya tidak hilang di bawah satu piksel.
export const RANGKA_JAUH = {
  kursi: [
    [[[0.06, 0.08, 0], ...LENGAN_KURSI], 0.05], [[[-1.16, -2.32, 0.3], [1.16, -2.32, 0.3]], 0.045],
    ...[-1.16, 1.16].map((x) => [[[x, -2.32, 0.3], [x, -3.05, 0.36], [x, -3.76, 0.3], [x, -3.80, -0.3]], 0.035]),
  ],
  gondola: [[[[0.06, 0.08, 0], ...LENGAN_KABIN], 0.06]],
};

export function kursi(lod) {
  const b = new Bentuk(), s = lod === 0 ? 8 : 4;
  if (lod < 2) jepitan(b, lod === 0);
  b.pakai('baja', SENG, seng);
  // Lengan melengkung ke luar supaya lolos dari roda katrol, lalu kembali ke tengah kursi.
  if (lod === 2) return b.pakai('jok', 0x565a60, { salju: 0.9 }).kotak(2.18, 0.1, 0.5, 0, -3.71, -0.05).kotak(2.18, 0.52, 0.09, 0, -3.32, 0.25);
  b.pipa(LENGAN_KURSI, 0.038, { sisi: s, lengkung: 0.28, ruas: lod ? 2 : 5, tutup: false });
  const rangka = (x) => [[x * 0.4, -2.32, 0.3], [x, -2.32, 0.3], [x, -3.05, 0.36], [x, -3.76, 0.3], [x, -3.80, -0.3]];
  b.tabung([-0.5, -2.32, 0.3], [0.5, -2.32, 0.3], 0.042, 0.042, s, 0);
  for (const x of [-1.16, 1.16]) b.pipa(rangka(x), 0.03, { sisi: s, lengkung: 0.16, ruas: lod ? 2 : 5 });
  for (const [y, z] of [[-3.77, -0.24], [-3.77, 0.16], [-3.1, 0.33], [-3.5, 0.33]]) b.tabung([-1.16, y, z], [1.16, y, z], 0.02, 0.02, lod ? 4 : 6, 0);
  if (lod === 1) {
    b.pakai('jok', 0x25272b, { salju: 0.25 }).kotak(2.12, 0.09, 0.47, 0, -3.70, -0.05).kotak(2.12, 0.5, 0.08, 0, -3.32, 0.25);
    return b;
  }
  for (const x of [-0.81, -0.27, 0.27, 0.81]) {
    b.pakai('jok', 0x222428, { salju: 0.22, kasar: 0.9 });
    b.dalam(() => b.kotak(0.5, 0.075, 0.47, 0, 0, 0, { t: 0.028 }), { x, y: -3.69, z: -0.05, rx: 0.05 });
    b.dalam(() => b.kotak(0.5, 0.5, 0.065, 0, 0, 0, { t: 0.026 }), { x, y: -3.32, z: 0.24, rx: 0.16 });
    // Jahitan pipih dan pelat belakang.
    b.pakai('cat', MERAH, { salju: 0.2, kasar: 1.3 });
    b.dalam(() => b.kotak(0.5, 0.035, 0.07, 0, 0.225, 0.004, { t: 0.01 }), { x, y: -3.32, z: 0.24, rx: 0.16 });
    b.pakai('cat', 0x2b2d30, { salju: 0.2, kasar: 1.5 });
    b.dalam(() => b.kotak(0.46, 0.44, 0.02, 0, 0, 0.045), { x, y: -3.32, z: 0.24, rx: 0.16 });
    b.kotak(0.46, 0.02, 0.42, x, -3.742, -0.05);
  }
  // Nomor kursi pada lengan.
  b.pakai('cat', 0xe9eaea, { salju: 0.2 }).kotak(0.26, 0.17, 0.012, 0, -1.95, 0.3, { t: 0.004 });
  b.pakai('cat', HITAM, { salju: 0 }).kotak(0.035, 0.09, 0.014, -0.05, -1.95, 0.3).kotak(0.06, 0.09, 0.014, 0.04, -1.95, 0.3);
  return b.oklusi({ voksel: 0.04, jauh: 0.4, kuat: 0.6 });
}

// Palang pengaman dengan pijakan, digambar tertutup relatif terhadap porosnya.
export function palangKursi(lod) {
  const b = new Bentuk(), s = lod ? 4 : 8, [, py, pz] = PALANG.poros;
  const k = (x, y, z) => [x, y - py, z - pz];
  b.pakai('baja', SENG, { ...seng, salju: 0.3 });
  // Lengan turun dulu di samping sandaran, baru maju setinggi paha: setinggi kepala ia menembus lensa perekam di tempat pinggir.
  for (const x of [-1.08, 1.08]) b.pipa([k(x, -2.75, 0.2), k(x, -3.3, 0.12), k(x, -3.36, -0.52)], 0.02, { sisi: s, lengkung: 0.2, ruas: lod ? 1 : 5 });
  b.pakai('jok', GELAP, { salju: 0.2 }).tabung(k(-1.08, -3.36, -0.52), k(1.08, -3.36, -0.52), 0.03, 0.03, s);
  b.pakai('baja', SENG, { ...seng, salju: 0.3 });
  for (const x of [-0.54, 0.54]) {
    b.pipa([k(x, -3.36, -0.52), k(x, -3.95, -0.64), k(x, -4.165, -0.5)], 0.016, { sisi: s, lengkung: 0.12, ruas: lod ? 1 : 3 });
    b.pakai('cat', HITAM, { salju: 0.3 }).tabung(k(x - 0.42, -4.165, -0.5), k(x + 0.42, -4.165, -0.5), 0.022, 0.022, s);
    b.pakai('baja', SENG, { ...seng, salju: 0.3 });
  }
  return b;
}

// --- gondola ---
const A = 1.02, B = 1.08, N = 5;
const KELILING = (() => {
  // Superelips satuan berparameter panjang busur; u=0 di tengah pintu (+X), lalu ke depan (-Z).
  const n = 720, q = [], s = [0];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, c = Math.cos(t), d = Math.sin(t);
    q.push([Math.sign(c) * Math.abs(c) ** (2 / N) * A, -Math.sign(d) * Math.abs(d) ** (2 / N) * B]);
    if (i) s.push(s[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
  }
  return (u) => {
    const v = (u - Math.floor(u)) * s[n];
    let a = 0, b = n;
    while (b - a > 1) { const m = (a + b) >> 1; if (s[m] <= v) a = m; else b = m; }
    const f = (v - s[a]) / (s[b] - s[a] || 1);
    return [q[a][0] + (q[b][0] - q[a][0]) * f, q[a][1] + (q[b][1] - q[a][1]) * f];
  };
})();
const PROFIL = [[-4.42, 0.8], [-4.37, 0.91], [-4.22, 0.968], [-3.9, 0.99], [-3.5, 1], [-3.0, 0.985], [-2.55, 0.945], [-2.38, 0.885], [-2.26, 0.77], [-2.19, 0.55], [-2.16, 0]];
function skalaKabin(y) {
  let i = 0;
  while (i < PROFIL.length - 2 && PROFIL[i + 1][0] < y) i++;
  const [y0, a] = PROFIL[i], [y1, b] = PROFIL[i + 1], t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
  return a + (b - a) * t;
}
const kabinDi = (u, y, k = 1) => { const [x, z] = KELILING(u), s = skalaKabin(y) * k; return [x * s, y, z * s]; };
const PINTU = 0.078, YP = -4.34, YA = -2.46, YK = -3.62;
function pita(b, u0, u1, y0, y1, nu, nv, k = 1, balik = false) {
  const span = u1 - u0;
  b.permukaan((u, v) => kabinDi(u0 + span * u, y0 + (y1 - y0) * v, k), nu, nv, { balik });
}

// Cahaya di dalam kabin hanya masuk lewat jendela: langit-langit, lantai, dan dinding bawah makin gelap menjauhi kaca.
// Titik sejak k0 juga diberi noda; di lantai (y = YP) noda gelapnya basah dan licin.
const noda = (x, y, z) => 0.5 + 0.25 * (derau(x * 4.1 + z * 2.7 + y * 1.3, 31) + derau(z * 4.6 - x * 2.2 + y * 2.1, 32)) + 0.12 * derau(x * 11 - z * 9 + y * 5, 33);
function teduhkan(b, k0, k1 = Infinity, k2 = Infinity) {
  for (let k = k0; k < b.p.length / 3; k++) {
    const [x, y, z] = b.p.slice(k * 3, k * 3 + 3), tepi = Math.max(Math.abs(x) / A, Math.abs(z) / B), n = noda(x, y, z), lantai = y < YP + 0.01;
    const basah = lantai ? Math.min(1, Math.max(0, (n - 0.5) * 6)) : 0;
    // Bingkai setinggi jendela: paling terang di tepi kacanya, meredup ke tengah tiang.
    const u = Math.min(...TIANG.map((t) => Math.hypot(x - kabinDi(t, y, 0.958)[0], z - kabinDi(t, y, 0.958)[2])));
    b.w[k * 4 + 3] *= k >= k1 && k < k2 ? 1 : y > YA - 0.07 ? 0.34 + 0.4 * tepi ** 4 : lantai ? 0.34 + 0.35 * basah : y > YK - 0.02 && tepi > 0.7 ? (u < 0.24 ? 0.5 + 0.35 * (u / 0.24) ** 2 : 0.42) : 0.38 + 0.3 * Math.min(1, Math.max(0, (y - YP) / (YK - YP)));
    for (let c = 0; c < 3; c++) b.w[k * 4 + c] *= lantai ? 1.25 - 0.6 * basah + 0.5 * Math.max(0, 0.42 - n) : 0.86 + 0.28 * n;
    if (basah) b.b[k * 4 + 2] *= 1 - 0.82 * basah;
  }
}

// Tiang sudut kabin; kaca dipasang di antaranya. Kaca menerus di belakang tiang menembusnya bergerigi karena petak lengkungnya berbeda.
const TIANG = [0.125, 0.375, 0.625, 0.875], LEBAR_TIANG = 0.024;
function kacaKabin(kaca, u0, u1, y0, y1, rapat, nv, k) {
  const batas = [u0, ...TIANG.flatMap((u) => [u - LEBAR_TIANG + 0.002, u + LEBAR_TIANG - 0.002]), u1];
  for (let i = 0; i < batas.length; i += 2) pita(kaca, batas[i], batas[i + 1], y0, y1, Math.max(2, Math.round((batas[i + 1] - batas[i]) * rapat)), nv, k);
}

const ikutBalai = (b) => { for (let k = 0; k < b.b.length; k += 4) b.b[k] += IKUT_BALAI / 255; return b; };
// Tingkat 0 hanya untuk kabin yang dimasuki atau tepat di depan kamera; tingkat 1 kabin yang sama tanpa rincian dalam yang kecil.
export function gondola(tingkat) {
  const dekat = tingkat === 0, lod = Math.max(0, tingkat - 1);
  const b = new Bentuk(), kaca = new Bentuk(), cat = { kasar: 0.75, salju: 0.25 };
  const nu = [56, 24, 12][lod];
  if (lod < 2) jepitan(b, lod === 0);
  b.pakai('baja', SENG, seng);
  if (lod < 2) b.pipa(LENGAN_KABIN, 0.055, { sisi: lod ? 4 : 10, lengkung: 0.3, ruas: lod ? 2 : 6, tutup: false });
  b.pakai('cat', 0x3a3d41, { metal: 0.4 }).kotak(0.3, 0.09, 1.1, 0, -2.13, 0, { t: lod ? 0 : 0.02 });
  if (lod === 0) for (const z of [-0.42, 0.42]) b.tabung([-0.3, -2.15, z], [0.3, -2.15, z], 0.035, 0.035, 8);

  if (lod) {
    const w = lod === 1 ? 4 : 2;
    b.pakai('cat', MERAH, cat); pita(b, 0, 1, -4.42, -4.22, nu, 1); pita(b, 0, 1, -4.22, YK, nu, w - 1);
    b.pakai('cat', 0xe8eaeb, { kasar: 0.8, salju: 1 }); pita(b, 0, 1, YA, -2.16, nu, w);
    b.pakai('cat', 0x15171a, { kasar: 0.35, salju: 0 });
    if (lod === 2) { pita(b, 0, 1, YK, YA, nu, 1); return { padat: ikutBalai(b) }; }
    for (const u of TIANG) pita(b, u - LEBAR_TIANG, u + LEBAR_TIANG, YK, YA, 4, 1);
    for (const u of [-0.08, 0, 0.08, 0.5]) pita(b, u - 0.006, u + 0.006, YK, YA, 1, 1, 1.004);
    kaca.pakai('cat', 0x2a3338, { alfa: 0.62 }); kacaKabin(kaca, 0, 1, YK, YA, nu, 1, 0.996);
    b.pakai('cat', 0x55595e, { salju: 0.2 }).kotak(0.3, 0.12, 0.9 * 2, 1.13, -4.28, 0);
    return { padat: ikutBalai(b), kaca };
  }

  // Badan bawah dan atap, dengan bukaan pintu di +X.
  b.pakai('cat', MERAH, cat);
  pita(b, 0, 1, -4.42, YP, nu, 3);
  pita(b, PINTU, 1 - PINTU, YP, YK, 46, 5);
  // Garis putih tipis dan sudut hitam di bawah jendela.
  b.pakai('cat', 0xe9ebec, { kasar: 0.75, salju: 0.2 }); pita(b, PINTU, 1 - PINTU, -3.82, -3.76, 46, 1, 1.003);
  b.pakai('cat', 0xe6e8ea, { kasar: 0.85, salju: 1 }); pita(b, 0, 1, YA, -2.16, nu, 9);
  b.pakai('cat', 0x14161a, { kasar: 0.5, salju: 0.1 });
  pita(b, PINTU, 1 - PINTU, YK - 0.03, YK + 0.035, 46, 1, 1.004); pita(b, 0, 1, YA - 0.05, YA + 0.02, nu, 1, 1.004);
  for (const u of TIANG) pita(b, u - LEBAR_TIANG, u + LEBAR_TIANG, YK, YA, 6, 3, 1.002);
  for (const u of [PINTU + 0.004, 0.25, 0.5, 0.75, 1 - PINTU - 0.004]) pita(b, u - 0.005, u + 0.005, YP, YA, 1, 4, 1.003);
  // Dalam: dinding, lantai karet, langit-langit, bangku, pegangan.
  const k0 = b.p.length / 3;
  b.pakai('jok', 0x4b4d50, { kasar: 1.2, salju: 0 }); pita(b, PINTU, 1 - PINTU, YP, YK, dekat ? 60 : 40, dekat ? 6 : 2, 0.965, true);
  b.pakai('cat', 0x6c6f73, { kasar: 1.6, salju: 0 }); pita(b, 0, 1, YA, -2.2, dekat ? 40 : 24, dekat ? 5 : 2, 0.965, true);
  // Bingkai jendela dari dalam: tiang, ambang, dan jendela geser di sisi bangku.
  b.pakai('cat', 0x575b60, { kasar: 1.1, salju: 0 });
  for (const u of TIANG) pita(b, u - 0.03, u + 0.03, YK, YA, dekat ? 12 : 6, dekat ? 6 : 2, 0.958, true);
  pita(b, PINTU, 1 - PINTU, YK - 0.05, YK + 0.03, 46, 2, 0.955, true); pita(b, 0, 1, YA - 0.06, YA + 0.02, nu, 2, 0.955, true);
  // Sisi tebal bingkai yang menghadap jendela menangkap cahaya luar.
  const k1 = b.p.length / 3;
  for (const u of TIANG) for (const s of [-1, 1]) b.permukaan((a, v) => kabinDi(u + s * (0.03 + 0.005 * a), YK + 0.03 + (YA - YK - 0.09) * v, 0.958 + 0.036 * a), 1, dekat ? 6 : 2, { balik: s > 0 });
  for (const [y, s] of [[YK + 0.03, 1], [YA - 0.06, -1]]) b.permukaan((a, v) => kabinDi(PINTU + (1 - 2 * PINTU) * a, y - s * 0.012 * v, 0.955 + 0.04 * v), 46, 1, { balik: s > 0 });
  const k2 = b.p.length / 3;
  // Sambungan pelat dan sekrup di tiang.
  b.pakai('cat', 0x26282b, { kasar: 1.2, salju: 0 });
  if (dekat) for (const u of TIANG) for (const d of [-0.016, 0.016]) pita(b, u + d - 0.0003, u + d + 0.0003, YK + 0.03, YA - 0.06, 1, 6, 0.956, true);
  b.pakai('baja', SENG, { ...seng, salju: 0 });
  if (dekat) for (const u of TIANG) for (const d of [-0.023, 0.023]) for (const y of [YK + 0.12, (YK + YA) / 2, YA - 0.16]) { const [x, , z] = kabinDi(u + d, y, 0.957), [x2, , z2] = kabinDi(u + d, y, 0.951); b.tabung([x, y, z], [x2, y, z2], 0.009, 0.007, 6); }
  for (const u of [0.25, 0.5, 0.75]) { pita(b, u - 0.087, u + 0.087, YA - 0.36, YA - 0.325, 8, 1, 0.962, true); for (const d of [-0.087, 0, 0.087]) pita(b, u + d - 0.007, u + d + 0.007, YA - 0.36, YA, 1, 4, 0.962, true); }
  // Palang pengaman setinggi pinggang orang berdiri di balik jendela, dan stiker peringatan.
  b.pakai('baja', SENG, { ...seng, salju: 0 });
  for (const u of [0.25, 0.5, 0.75]) b.pipa(Array.from({ length: 7 }, (_, i) => kabinDi(u - 0.095 + (0.19 * i) / 6, -3.14, 0.925)), 0.014, { sisi: 7 });
  for (const u of [0.335, 0.585, 0.835]) {
    b.pakai('cat', 0xeceeee, { kasar: 0.7, salju: 0 }); pita(b, u - 0.011, u + 0.011, -3.36, -3.25, 1, 1, 0.972, true);
    b.pakai('cat', 0xb3261e, { kasar: 0.7, salju: 0 }); pita(b, u - 0.008, u + 0.008, -3.29, -3.262, 1, 1, 0.970, true);
    b.pakai('cat', 0x17181b, { kasar: 0.7, salju: 0 }); pita(b, u - 0.008, u + 0.008, -3.335, -3.30, 1, 1, 0.970, true);
  }
  b.pakai('cat', 0x6c6f73, { kasar: 1.6, salju: 0 }).permukaan((u, v) => { const [x, z] = KELILING(u); v = 0.03 + 0.97 * v; return [x * v * 0.8, -2.32, z * v * 0.8]; }, dekat ? 40 : 24, dekat ? 6 : 3);
  b.pakai('jok', 0x3b3c3e, { kasar: 1.3, salju: 0 });
  b.permukaan((u, v) => { const [x, z] = KELILING(u); return [x * v * 0.92, YP - 0.015, z * v * 0.92]; }, dekat ? 48 : 28, dekat ? 18 : 7, { balik: true });
  for (const s of [-1, 1]) {
    b.pakai('jok', 0x3c3f43, { salju: 0 }).kotak(1.62, 0.06, 0.34, 0, -3.92, s * 0.83, { t: 0.02 }).kotak(1.62, 0.26, 0.05, 0, -3.77, s * 1.0, { t: 0.02 });
    b.pakai('baja', SENG, { ...seng, salju: 0 }).tabung([-0.74, -2.5, s * 0.8], [0.74, -2.5, s * 0.8], 0.016, 0.016, 6);
    for (const x of [-0.6, 0.6]) b.tabung([x, -2.5, s * 0.8], [x, -2.36, s * 0.76], 0.012, 0.012, 5, 0);
  }
  // Remah salju dari sepatu: menumpuk di dekat pintu dan kaki dinding, menipis di tengah.
  b.pakai('salju', 0xbfc6cc, { salju: 0 });
  if (dekat) for (let i = 0; i < 22; i++) {
    const x = 0.86 * Math.cos(i * 2.4) * (0.35 + 0.65 * ((i * 0.618) % 1)) + 0.08, z = 0.6 * Math.sin(i * 2.4) * (0.4 + 0.6 * ((i * 0.618) % 1)), r = 0.014 + 0.034 * ((i * 0.377) % 1) ** 2;
    b.permukaan((u, v) => { const a = u * Math.PI * 2, q = r * v * (1 + 0.35 * derau(Math.cos(a) * 1.5 + i * 3, 41) + 0.3 * derau(Math.sin(a) * 1.7 + i * 5, 42)); return [x + q * 1.5 * Math.cos(a + i), YP - 0.013 + r * 0.55 * (1 - v * v), z + q * Math.sin(a + i)]; }, 7, 3, { balik: true });
  }
  teduhkan(b, k0, k1, k2);
  b.pakai('cat', 0xf2e6c8, { bendera: NYALA, metal: 0.2, salju: 0 }).kotak(0.5, 0.012, 0.1, 0, -2.335, 0);
  // Rak ski di kiri dan kanan pintu, bertumpu di bawah lantai; daun pintu yang terbuka lewat di antara rak dan badan kabin.
  for (const s of [-1, 1]) {
    b.pakai('cat', 0x2e3136, { kasar: 1.4, salju: 0.6 });
    b.kotak(0.12, 0.05, 0.44, 1.195, -4.3, s * 0.79, { t: 0.015 }).kotak(0.02, 0.16, 0.44, 1.245, -4.24, s * 0.79);
    b.kotak(0.03, 0.05, 0.46, 1.24, -3.3, s * 0.79, { t: 0.01 });
    for (let i = 0; i <= 4; i++) b.kotak(0.12, 0.04, 0.014, 1.195, -3.3, s * (0.565 + i * 0.115));
    b.pakai('cat', 0x2e3136, { kasar: 1.4, salju: 0.1 });
    for (const z of [0.6, 0.98]) b.kotak(0.03, 1.12, 0.035, 1.24, -3.79, s * z).kotak(0.33, 0.03, 0.05, 1.09, -4.365, s * z);
  }
  kaca.pakai('cat', 0x2c363b, { alfa: 0.3 });
  kacaKabin(kaca, PINTU, 1 - PINTU, YK, YA, 56, dekat ? 6 : 3, 0.998);
  b.oklusi({ voksel: 0.05, jauh: 0.5, kuat: 0.6 });
  return { padat: ikutBalai(b), kaca };
}
// Satu daun pintu (sisi = 1 ke -Z, -1 ke +Z), di kerangka kabin.
export function daunPintu(sisi) {
  const b = new Bentuk(), kaca = new Bentuk(), u0 = sisi > 0 ? 0.001 : -PINTU, u1 = sisi > 0 ? PINTU : -0.001;
  b.pakai('cat', MERAH, { kasar: 0.75, salju: 0.2 }); pita(b, u0, u1, YP, -3.75, 5, 4, 1.004);
  b.pakai('cat', 0x14161a, { kasar: 0.5, salju: 0.1 });
  for (const [a, c] of [[u0, u0 + 0.007], [u1 - 0.007, u1]]) pita(b, a, c, YP, YA, 1, 6, 1.007);
  pita(b, u0, u1, -3.78, -3.72, 5, 1, 1.006); pita(b, u0, u1, YA - 0.06, YA, 5, 1, 1.006);
  const k0 = b.p.length / 3;
  b.pakai('jok', 0x4b4d50, { kasar: 1.2, salju: 0 }); pita(b, u0, u1, YP, -3.75, 6, 5, 0.98, true);
  b.pakai('cat', 0x575b60, { kasar: 1.1, salju: 0 });
  for (const [a, c] of [[u0, u0 + 0.009], [u1 - 0.009, u1]]) pita(b, a, c, -3.75, YA, 1, 6, 0.985, true);
  pita(b, u0, u1, -3.79, -3.71, 5, 1, 0.982, true); pita(b, u0, u1, YA - 0.08, YA, 5, 1, 0.982, true);
  teduhkan(b, k0);
  b.pakai('baja', SENG, { ...seng, salju: 0 }).tabung([1.045, -3.75, -sisi * 0.07], [1.045, -3.1, -sisi * 0.07], 0.012, 0.012, 6);
  kaca.pakai('cat', 0x2c363b, { alfa: 0.3 }); pita(kaca, u0, u1, -3.75, YA, 4, 4, 1.002);
  return { padat: ikutBalai(b), kaca };
}

// --- T-bar ---
export const TALI_T = -0.74;
export function kotakPegas(lod) {
  const b = new Bentuk();
  jepitan(b, lod === 0);
  b.pakai('baja', SENG, seng).balok([0.12, -0.1, 0], [0.12, -0.55, 0], 0.03, 0.07);
  b.pakai('cat', 0xd8a21a, { kasar: 1.1, salju: 0.8 }).tabung([-0.12, -0.52, 0], [0.1, -0.52, 0], 0.21, 0.21, lod ? 8 : 20);
  if (lod === 0) {
    b.pakai('cat', 0x24262a, { salju: 0.3 }).tabung([-0.135, -0.52, 0], [-0.12, -0.52, 0], 0.16, 0.16, 16).tabung([0, -0.66, 0], [0, -0.75, 0], 0.045, 0.03, 8);
    b.pakai('baja', SENG, seng).tabung([-0.15, -0.52, 0], [0.13, -0.52, 0], 0.03, 0.03, 8);
  }
  return b;
}
// Asal di tengah palang; batang naik ke +Y sampai mata tali.
export const BATANG_T = 1.02;
export function batangT(lod) {
  const b = new Bentuk(), s = lod ? 4 : 10;
  b.pakai('cat', 0x17181b, { kasar: 1.3, salju: 0.3 });
  b.pipa([[-0.58, 0.05, 0], [-0.4, 0.0, 0], [0, -0.015, 0], [0.4, 0.0, 0], [0.58, 0.05, 0]], lod ? 0.035 : 0.03, { sisi: s, lengkung: 0.12, ruas: lod ? 1 : 3 });
  b.tabung([0, 0, 0], [0, 0.12, 0], 0.036, 0.024, s);
  b.pakai('cat', 0xd8a21a, { kasar: 1.1, salju: 0.3 }).tabung([0, 0.1, 0], [0, 0.86, 0], 0.017, 0.017, s, 0);
  b.pakai('cat', 0x17181b, { salju: 0.2 }).tabung([0, 0.84, 0], [0, BATANG_T, 0], 0.03, 0.014, s);
  return b;
}

// --- menara ---
export const RUAS_MENARA = 3;
// Satu ruas pipa menara setinggi 3 m berflensa, dengan tangga di sisi belakang.
export function ruasMenara(jenis, lod) {
  const b = new Bentuk(), r = { kursi: 0.42, gondola: 0.55, tarik: 0.2 }[jenis], s = [20, 10, 6][lod];
  b.pakai('baja', SENG, { ...seng, metal: 0.6, salju: 0.25 }).tabung([0, 0, 0], [0, RUAS_MENARA, 0], r, r, s, 0, 1);
  if (lod === 2) return b;
  b.tabung([0, -0.05, 0], [0, 0.05, 0], r + 0.08, r + 0.08, s);
  if (lod === 0) {
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; b.tabung([Math.cos(a) * (r + 0.045), 0.05, Math.sin(a) * (r + 0.045)], [Math.cos(a) * (r + 0.045), 0.085, Math.sin(a) * (r + 0.045)], 0.016, 0.016, 5); }
    if (jenis !== 'tarik') {
      for (const x of [-0.2, 0.2]) b.kotak(0.035, RUAS_MENARA, 0.05, x, RUAS_MENARA / 2, r + 0.18);
      for (let y = 0.15; y < RUAS_MENARA; y += 0.3) b.tabung([-0.2, y, r + 0.18], [0.2, y, r + 0.18], 0.012, 0.012, 4, 0);
      for (const x of [-0.2, 0.2]) b.kotak(0.03, 0.04, 0.2, x, 1.5, r + 0.08);
    }
  } else if (jenis !== 'tarik') b.kotak(0.42, RUAS_MENARA, 0.03, 0, RUAS_MENARA / 2, r + 0.18);
  return b;
}

// Deret roda di tiap sisi menara: banyaknya, jari-jari, dan jarak antarroda.
const deretRoda = (jenis) => { const r = jenis === 'tarik' ? 0.15 : 0.21; return { roda: { kursi: 8, gondola: 10, tarik: 4 }[jenis], r, jarak: r * 2 + 0.07 }; };
// Letak tengah tiap pasang roda dari menara, sepanjang kabel.
export const pasanganRoda = (jenis) => { const { roda, jarak } = deretRoda(jenis); return Array.from({ length: roda / 2 }, (_, i) => (2 * i + 1 - roda / 2) * jarak); };
// Sepasang roda dengan ruas balok penyeimbangnya, asal di kabel dan badan penyangga ke -X: tiap pasang dipasang sendiri supaya deretnya melengkung mengikuti kabel.
export function pasangRoda(jenis, lod) {
  const b = new Bentuk(), { r, jarak } = deretRoda(jenis), y = -r - 0.02;
  b.pakai('baja', SENG, { ...seng, metal: 0.6 }).kotak(0.09, 0.16, jarak * 2.04, -0.16, -r - 0.42, 0);
  if (lod === 2) return b.pakai('cat', 0x24262a, { salju: 0.2 }).kotak(0.07, r * 2, jarak * 1.7, 0, y, 0);
  b.kotak(0.07, 0.2, 0.12, -0.12, -r - 0.29, 0).kotak(0.06, 0.09, jarak * 1.15, -0.1, -r - 0.17, 0);
  for (const z of [-jarak / 2, jarak / 2]) {
    b.pakai('jok', 0x1a1b1d, { salju: 0.2 }).tabung([-0.035, y, z], [0.035, y, z], r, r, lod ? 8 : 18);
    if (lod) continue;
    b.pakai('baja', 0xb9bdc0, { ...seng, salju: 0.2 }).tabung([-0.042, y, z], [0.042, y, z], r * 0.72, r * 0.72, 14);
    b.pakai('cat', 0x33363a, { salju: 0 }).tabung([-0.13, y, z], [0.055, y, z], 0.035, 0.035, 8);
  }
  return b;
}

// Kepala menara tanpa rodanya: asal di ketinggian kabel, di garis tengah lift. Kabel di x = +-g, badan penyangga di sisi dalam.
export function kepalaMenara(jenis, g, lod) {
  const b = new Bentuk(), { roda, r, jarak } = deretRoda(jenis);
  const yLengan = jenis === 'tarik' ? -0.75 : -1.0, besar = jenis === 'gondola' ? 1.15 : jenis === 'kursi' ? 1 : 0.5;
  b.pakai('baja', SENG, { ...seng, metal: 0.6 });
  // Lengan lintang meruncing ke ujung.
  const setengah = g - 0.32;
  b.ekstrusi([[-setengah, 0.02], [-setengah, -0.2 * besar], [-0.4, -0.42 * besar], [0.4, -0.42 * besar], [setengah, -0.2 * besar], [setengah, 0.02]].map(([x, y]) => [x, y + yLengan]), -0.17 * besar, 0.17 * besar);
  b.tabung([0, yLengan - 0.42 * besar - 1.2, 0], [0, yLengan, 0], 0.36 * besar, 0.36 * besar, lod ? 8 : 18);
  const satuSisi = () => {
    const pj = roda * jarak, x0 = g;
    b.pakai('baja', SENG, { ...seng, metal: 0.6 });
    b.kotak(0.12, -yLengan - r - 0.3, 0.3, x0 - 0.3, (yLengan - r - 0.42) / 2 - 0.02, 0);
    if (jenis === 'tarik' || lod === 2) return;
    // Lengan pendek dari gawang: penahan deret roda yang menekan kabel dari atas di menara cekung.
    b.kotak(0.42, 0.12, 0.2, x0 - 0.36, r + 0.42, 0);
    // Titian kerja berkisi dengan pagar di sisi dalam.
    const xt = x0 - 0.62, zt = pj / 2 + 0.25;
    b.pakai('bordes', 0x8d9195, { metal: 0.6, salju: 1 }).kotak(0.5, 0.04, zt * 2, xt, -r - 0.55, 0);
    b.pakai('baja', SENG, { ...seng, salju: 0.4 });
    const sp = lod ? 3 : 5;
    for (const y of [0.55, 1.05]) b.tabung([xt - 0.24, -r - 0.55 + y, -zt], [xt - 0.24, -r - 0.55 + y, zt], 0.018, 0.018, sp, 0);
    for (const z of [-zt, -zt / 3, zt / 3, zt]) b.tabung([xt - 0.24, -r - 0.55, z], [xt - 0.24, -r + 0.5, z], 0.02, 0.02, sp, 0);
  };
  for (const ry of [0, Math.PI]) b.dalam(satuSisi, { ry });
  if (jenis !== 'tarik') {
    // Gawang angkat di atas kabel.
    b.pakai('baja', SENG, { ...seng, salju: 0.8 });
    for (const x of [-g + 0.55, g - 0.55]) b.kotak(0.12, 1.5 - yLengan, 0.12, x, (1.5 + yLengan) / 2, 0);
    b.kotak(g * 2 + 0.3, 0.16, 0.12, 0, 1.55, 0, { t: lod ? 0 : 0.015 });
    if (lod === 0) for (const x of [-g, g]) b.tabung([x, 1.47, 0], [x, 1.36, 0], 0.03, 0.03, 6);
  }
  if (lod === 0) b.oklusi({ voksel: 0.08, jauh: 0.7, kuat: 0.6 });
  return b;
}

// Matras pelindung di kaki menara: panel busa berlapis terpal, dijepit tiga tali; jahitan antarpanel cekung, kaki bersalju.
const PANEL_MATRAS = [[0, 0.05, 0.16, 0.5, 0.84, 0.95, 1], [0, 0.12, 0.5, 0.88, 1]], TALI_MATRAS = [0.36, 1.02, 1.66];
const TINGGI_MATRAS = [[-0.1, 0.22, 0.3, 0.36, 0.42, 0.5, 0.69, 0.88, 0.96, 1.02, 1.08, 1.16, 1.34, 1.52, 1.6, 1.66, 1.72, 1.81, 1.95], [-0.1, 0.36, 0.69, 1.02, 1.34, 1.66, 1.95]];
const sela = (t, f) => { const i = Math.min(t.length - 2, Math.floor(f)); return t[i] + (t[i + 1] - t[i]) * (f - i); };
export function matras(jari, lod) {
  const b = new Bentuk(), n = 8, tebal = 0.3, TAU = Math.PI * 2, warna = (i) => (i % 2 ? 0xd98313 : 0x1c4f94);
  if (lod === 2) {
    const R = jari + 0.2, l = 2 * R * Math.tan(Math.PI / n) * 0.96;
    for (let i = 0; i < n; i++) { b.pakai('jok', warna(i), { salju: 0.7, kasar: 0.8 }); b.dalam(() => b.kotak(l, 2.1, 0.2, 0, 1.0, R), { ry: ((i + 0.5) / n) * TAU }); }
    return b;
  }
  // a dalam satuan panel; hasilnya jari-jari terpal di tinggi y.
  const lipit = (a) => 1 - Math.abs(2 * (a - Math.floor(a)) - 1) ** 5, tekan = (y) => TALI_MATRAS.reduce((m, t) => m + Math.exp(-(((y - t) / 0.075) ** 2)), 0);
  const kusut = (a, y) => { const q = (a / n) * TAU, c = Math.cos(q), d = Math.sin(q); return derau(c * 2.1 + y * 3.7, 11) * 0.5 + derau(d * 2.6 - y * 5.3 + 9, 12) * 0.5; };
  const jariDi = (a, y) => jari + tebal - 0.05 * (1 - lipit(a)) - 0.034 * tekan(y) + lipit(a) * (0.012 * kusut(a, y) + 0.006 * Math.sin(a * TAU * 2.5 + y) * Math.min(1, 2.2 * tekan(y + 0.09) + 2.2 * tekan(y - 0.09)));
  const putar = (a, r, y) => { const q = (a / n) * TAU; return [Math.sin(q) * r, y, Math.cos(q) * r]; };
  const panel = PANEL_MATRAS[lod], tinggi = TINGGI_MATRAS[lod], np = panel.length - 1, nT = tinggi.length - 1, bahu = lod ? 2 : 3, nv = nT + bahu + 1;
  for (let i = 0; i < n; i++) {
    const k0 = b.p.length / 3;
    b.pakai('jok', warna(i), { salju: 0.7, kasar: 0.8 }).permukaan((u, v) => {
      const a = i + Math.min(0.99999, sela(panel, u * np)), f = v * nv, lewat = f - nT;
      if (lewat <= 0) { const y = sela(tinggi, f); return putar(a, jariDi(a, y), y); }
      // Bahu membulat, lalu tutup atas yang turun sedikit ke arah tiang.
      const t = Math.min(1, lewat / bahu) * (Math.PI / 2), d = Math.max(0, lewat - bahu), r = jariDi(a, 1.95) - 0.09 * (1 - Math.cos(t));
      return putar(a, r + (jari - 0.02 - r) * d, 1.95 + 0.09 * Math.sin(t) - 0.03 * d);
    }, np, nv);
    // Lekuk jahitan dan jepitan gelap; terpal kotor di bawah dan pudar tak rata.
    for (let k = k0; k < b.p.length / 3; k++) {
      const a = i + sela(panel, (k - k0) % (np + 1)), y = b.p[k * 3 + 1], pudar = 0.86 + 0.16 * kusut(a * 1.7, y * 1.4) - 0.16 * Math.max(0, 1 - y / 0.7);
      for (let c = 0; c < 3; c++) b.w[k * 4 + c] *= pudar;
      b.w[k * 4 + 3] *= (1 - 0.6 * (1 - lipit(a))) * (1 - 0.28 * Math.min(1, tekan(y)));
    }
  }
  for (const [j, y] of TALI_MATRAS.entries()) {
    b.pakai('jok', 0x1a1c1f, { salju: 0.25 }).permukaan((u, v) => { const h = Math.abs(2 * v - 1); return putar(u * n, Math.max(jari + tebal - 0.032, jariDi(u * n, y) + 0.007) - 0.02 * h ** 8, y + (v - 0.5) * 0.055 + 0.008 * Math.sin(u * TAU + j * 2)); }, lod ? 16 : 32, lod ? 2 : 4);
    if (lod) continue;
    // Gesper dan ujung tali yang menjuntai.
    b.dalam(() => {
      b.pakai('baja', 0x84898d, { ...seng, salju: 0 }).kotak(0.085, 0.066, 0.018, 0, y, jari + tebal - 0.016, { t: 0.005 });
      b.pakai('jok', 0x1a1c1f, { salju: 0.2 }).dalam(() => b.kotak(0.04, 0.1 + 0.05 * j, 0.005, 0, -0.07 - 0.025 * j, 0), { x: 0.02, y, z: jari + tebal, rz: 0.14 - 0.12 * j, rx: 0.05 });
    }, { ry: 0.42 + j * 0.05 });
  }
  // Salju tersembur menempel di kaki matras. Petaknya sama dengan petak panel supaya tepi atasnya masuk ke terpal tanpa gerigi.
  b.pakai('salju', 0xe6ecf3, { salju: 0.5 }).permukaan((u, v) => {
    const f = u * n * np, i = Math.min(n - 1, Math.floor(f / np)), a = i + sela(panel, f - i * np), q = u * TAU;
    const h = 0.3 + 0.13 * derau(Math.cos(q) * 1.7 + 4, 31) + 0.09 * derau(Math.sin(q) * 2.9 + 7, 32), y = -0.1 + v * (h + 0.1);
    return putar(a, jariDi(a, y) + 0.055 * Math.sqrt(1 - v) * (1 + 0.3 * derau(a * 1.9 + y * 9, 33)) - 0.014 * v, y);
  }, n * np, lod ? 3 : 6);
  return b;
}
export function gundukSalju() {
  const b = new Bentuk().pakai('salju', 0xe6ecf3, { salju: 0.5 });
  b.permukaan((u, v) => {
    const a = u * Math.PI * 2, r = 0.25 + v * 1.15 + 0.08 * Math.sin(a * 3 + 1), h = 0.34 * (1 - v) ** 1.6 * (1 + 0.35 * Math.sin(a * 2)) - 0.12 * v;
    return [Math.cos(a) * r, h, -Math.sin(a) * r];
  }, 20, 5);
  return b;
}
