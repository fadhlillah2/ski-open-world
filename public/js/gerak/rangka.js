// Rangka bersama Gerak dan Karakter. Posisi sendi di pose kanonik, titik nol di antara kedua telapak,
// y=0 permukaan atas ski, menghadap -Z, kanan +X. Semua tulang berputar identitas di pose ini.
import { qPutar } from '../fisika/mat.js';

const sisi = (nama, induk, x, y, z) => [
  [`${nama}_ka`, induk && `${induk}_ka`, x, y, z],
  [`${nama}_ki`, induk && `${induk}_ki`, -x, y, z],
];
const DAFTAR = [
  ['pinggul', null, 0, 1.0, 0],
  ['perut', 'pinggul', 0, 1.105, 0.005],
  ['dada', 'perut', 0, 1.27, 0.015],
  ['leher', 'dada', 0, 1.53, 0.01],
  ['kepala', 'leher', 0, 1.625, -0.01],
  ...sisi('bahu', null, 0.035, 1.48, 0.005).map((b) => [b[0], 'dada', ...b.slice(2)]),
  ...sisi('lengan', 'bahu', 0.19, 1.47, 0.01),
  ...sisi('hasta', 'lengan', 0.395, 1.265, 0.01),
  ...sisi('tangan', 'hasta', 0.58, 1.08, 0),
  ...sisi('paha', null, 0.095, 0.96, 0).map((b) => [b[0], 'pinggul', ...b.slice(2)]),
  ...sisi('betis', 'paha', 0.1, 0.53, -0.005),
  ...sisi('kaki', 'betis', 0.105, 0.11, 0.01),
];

export const TULANG = DAFTAR.map((b) => b[0]);
export const IDX = Object.fromEntries(TULANG.map((t, i) => [t, i]));
export const INDUK = DAFTAR.map((b) => (b[1] ? IDX[b[1]] : -1));
export const KANONIK = DAFTAR.map((b) => [b[2], b[3], b[4]]);
// Posisi sendi relatif terhadap sendi induknya.
export const OFSET = KANONIK.map((p, i) =>
  (INDUK[i] < 0 ? [...p] : [p[0] - KANONIK[INDUK[i]][0], p[1] - KANONIK[INDUK[i]][1], p[2] - KANONIK[INDUK[i]][2]]));
export const PANJANG_SKI = 1.72;
export const PANJANG_TONGKAT = 1.2;
// Pergelangan terhadap titik asal mesh ski (tengah sepatu, permukaan atas).
export const PERGELANGAN = [0, 0.11, 0.01];

// Posisi dunia semua sendi dari pose; o = array [x,y,z] per tulang (dipakai ulang bila diberikan).
export function posisiSendi(pose, o = TULANG.map(() => [0, 0, 0])) {
  const q = [0, 0, 0, 1];
  for (let i = 0; i < TULANG.length; i++) {
    const p = INDUK[i];
    if (p < 0) {
      o[i][0] = pose.pinggul[0]; o[i][1] = pose.pinggul[1]; o[i][2] = pose.pinggul[2];
      continue;
    }
    for (let j = 0; j < 4; j++) q[j] = pose.rot[p * 4 + j];
    qPutar(o[i], q, OFSET[i]);
    o[i][0] += o[p][0]; o[i][1] += o[p][1]; o[i][2] += o[p][2];
  }
  return o;
}
