// Keadaan gambar satu pemain ski: pose dan ski dari dua langkah fisika terakhir, dicampur untuk waktu frame.
import { TULANG } from '../gerak/rangka.js';

const N = TULANG.length;
const PANJANG = 3 + 4 * N + 4 * 7 + 2 * 7 + 6;
const kaki = () => ({ pos: [0, 0, 0], quat: [0, 0, 0, 1] });

function campurQ(o, a, b, i, t) {
  const s = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3] < 0 ? -t : t;
  let l = 0;
  for (let c = i; c < i + 4; c++) { o[c] = a[c] * (1 - t) + b[c] * s; l += o[c] * o[c]; }
  l = 1 / Math.sqrt(l || 1);
  for (let c = i; c < i + 4; c++) o[c] *= l;
}

export function buatBadan() {
  let lalu = new Float64Array(PANJANG), kini = new Float64Array(PANJANG);
  const o = new Float64Array(PANJANG);
  const pose = { pinggul: [0, 0, 0], rot: new Float32Array(4 * N), ski: { ki: kaki(), ka: kaki() }, tongkat: { ki: kaki(), ka: kaki() } };
  const keadaan = {};
  const ski = { ki: {}, ka: {} };
  const letak = { ki: kaki(), ka: kaki() };
  const pos = [0, 0, 0], com = [0, 0, 0];
  let sumber = null, sumberPose = null, baru = true;

  // Titik (posisi + quaternion) berurutan di larik: ski pose, tongkat pose, ski fisika.
  const titik = (p, k) => [p.ski.ki, p.ski.ka, p.tongkat.ki, p.tongkat.ka, k.ski.ki, k.ski.ka];
  return {
    pose, keadaan,
    // Dipanggil tiap langkah fisika sesudah gerak.langkah().
    catat(p, k) {
      [lalu, kini] = [kini, lalu];
      for (let c = 0; c < 3; c++) kini[c] = p.pinggul[c];
      kini.set(p.rot, 3);
      let i = 3 + 4 * N;
      for (const t of titik(p, k)) { for (let c = 0; c < 3; c++) kini[i + c] = t.pos[c]; for (let c = 0; c < 4; c++) kini[i + 3 + c] = t.quat[c]; i += 7; }
      for (let c = 0; c < 3; c++) { kini[i + c] = k.pos[c]; kini[i + 3 + c] = k.com[c]; }
      sumber = k; sumberPose = p;
      if (baru) { lalu.set(kini); baru = false; }
    },
    // Pemain dipindahkan: langkah berikutnya tidak dicampur dengan tempat lama.
    potong() { baru = true; },
    campur(t, kejadian) {
      for (let c = 0; c < 3; c++) o[c] = lalu[c] + (kini[c] - lalu[c]) * t;
      for (let i = 0; i < N; i++) campurQ(o, lalu, kini, 3 + 4 * i, t);
      let i = 3 + 4 * N;
      for (let j = 0; j < 6; j++, i += 7) { for (let c = i; c < i + 3; c++) o[c] = lalu[c] + (kini[c] - lalu[c]) * t; campurQ(o, lalu, kini, i + 3, t); }
      for (let c = i; c < i + 6; c++) o[c] = lalu[c] + (kini[c] - lalu[c]) * t;
      for (let c = 0; c < 3; c++) { pose.pinggul[c] = o[c]; pos[c] = o[i + c]; com[c] = o[i + 3 + c]; }
      pose.rot.set(o.subarray(3, 3 + 4 * N));
      Object.assign(keadaan, sumber);
      for (const s of ['ki', 'ka']) Object.assign(ski[s], sumber.ski[s], letak[s]);
      i = 3 + 4 * N;
      for (const q of titik(pose, { ski: letak })) { for (let c = 0; c < 3; c++) q.pos[c] = o[i + c]; for (let c = 0; c < 4; c++) q.quat[c] = o[i + 3 + c]; i += 7; }
      Object.assign(keadaan, { pos, com, ski, kejadian });
      pose.tanpaSki = sumberPose.tanpaSki; pose.diRak = sumberPose.diRak;
      return this;
    },
  };
}
