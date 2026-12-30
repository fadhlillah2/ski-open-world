// Bangunan kayu-batu: pondok dasar, kafe puncak berteras, gubuk; dan pecahan yang dipakai stasiun.
import { derau } from '../../fisika/mat.js';
import { Bentuk } from './bentuk.js';
import { NYALA } from './bahan.js';

const PI = Math.PI;
const acak = (i, b = 0) => { const v = Math.sin(i * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

// Tepi selimut salju: [posisi 0..1, tebal 0..1] sehingga bibirnya membulat dan sedikit menjorok.
const BIBIR = [[0, 0], [0.0, 0.42], [0.012, 0.8], [0.04, 0.97], [0.09, 1]];
function bibir(u, n) {
  const k = u * n, m = BIBIR.length - 1;
  if (k <= m) { const i = Math.min(m - 1, Math.floor(k)), t = k - i; return [BIBIR[i][0] + (BIBIR[i + 1][0] - BIBIR[i][0]) * t, BIBIR[i][1] + (BIBIR[i + 1][1] - BIBIR[i][1]) * t]; }
  if (k >= n - m) { const [p, h] = bibir(1 - u, n); return [1 - p, h]; }
  return [0.09 + (0.82 * (k - m)) / (n - 2 * m), 1];
}
// Lapisan salju tebal di atas permukaan dasar(x,z). sisa(x,z) mengalikan tebalnya; 0 = dasarnya tersingkap.
export function selimut(b, x0, x1, z0, z1, dasar, tebal, nx, nz, benih = 1, sisa = () => 1) {
  nx = Math.max(nx, 10); nz = Math.max(nz, 10);
  b.permukaan((u, v) => {
    const [px, hx] = bibir(u, nx), [pz, hz] = bibir(1 - v, nz);
    const x = x0 + (x1 - x0) * px, z = z0 + (z1 - z0) * pz;
    const h = Math.min(hx, hz), ragam = 1 + 0.16 * derau(x * 0.45 + z * 0.13, benih) + 0.12 * derau(z * 0.5 - x * 0.2, benih + 3) + 0.05 * derau(x * 1.9 + z * 1.3, benih + 5);
    // Bibir tumpah tak rata ke luar, sejauh tebalnya: di dasar yang tersingkap tumpahan tanpa tinggi melipat terbalik.
    const luar = h > 0.05 && h < 0.99 ? 0.07 * (1 + derau(x * 1.3 + z * 1.1, benih + 9)) * (1 - h) * 2 * Math.min(1, Math.max(0, sisa(x, z))) : 0;
    const kx = hx < hz ? Math.sign(px - 0.5) * luar : 0, kz = hz <= hx ? Math.sign(pz - 0.5) * luar : 0;
    return [x + kx, dasar(x, z) - 0.03 + tebal * h * ragam * sisa(x, z), z + kz];
  }, nx, nz);
}

// Es menggantung sepanjang garis p->q.
function esGantung(b, p, q, rapat, benih, besar) {
  const l = Math.hypot(q[0] - p[0], q[2] - p[2]), n = Math.round(l * rapat);
  for (let i = 0; i < n; i++) {
    const t = (i + acak(i, benih)) / n, gugus = Math.max(0, derau(t * l * 0.7, benih) + 0.35), pj = besar * (0.08 + 0.75 * acak(i, benih + 1) ** 2.2) * gugus;
    if (pj < 0.05) continue;
    const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t, z = p[2] + (q[2] - p[2]) * t;
    b.tabung([x, y + 0.04, z], [x + 0.02 * (acak(i, 7) - 0.5), y - pj, z], 0.014 * besar + pj * 0.035, 0.002, besar > 1 ? 3 : 5, 0);
  }
}

// Jendela di dinding menghadap +Z kerangka setempat; asal di tengah lubang pada bidang dinding.
export function jendela(b, w, h, { daun = null, rinci = true, terang = 0.25, kisi = 2 } = {}) {
  b.pakai('cat', 0xffc07a, { bendera: NYALA, metal: terang, salju: 0 }).kotak(w, h, 0.02, 0, 0, 0.012);
  b.pakai('cat', 0xe4ddcf, { kasar: 1.4, salju: 0.5 });
  const t = 0.09;
  b.kotak(w + 2 * t, t, 0.1, 0, h / 2 + t / 2, 0.05).kotak(t, h, 0.1, -w / 2 - t / 2, 0, 0.05).kotak(t, h, 0.1, w / 2 + t / 2, 0, 0.05);
  b.kotak(w + 2 * t + 0.12, 0.07, 0.2, 0, -h / 2 - 0.035, 0.09);
  if (rinci) {
    for (let i = 1; i < kisi; i++) b.kotak(0.05, h, 0.05, -w / 2 + (i * w) / kisi, 0, 0.03);
    b.kotak(w, 0.04, 0.04, 0, h * 0.14, 0.03);
    // Tirai berlipat di balik kaca.
    b.pakai('cat', 0xe6dcc6, { bendera: NYALA, metal: terang * 0.55, kasar: 2, salju: 0 });
    for (const sisi of [-1, 1]) b.permukaan((u, v) => { const l = w * 0.24 * (1 - 0.35 * Math.sin(v * PI)); return [sisi > 0 ? w / 2 - l * (1 - u) : -w / 2 + l * u, -h / 2 + v * h, 0.0245 + 0.0015 * Math.sin(u * 20)]; }, 4, 3);
    // Salju tipis di ambang.
    b.pakai('salju', 0xe9eef5, { salju: 0.3 }).kotak(w + 0.2, 0.06, 0.13, 0, -h / 2 + 0.02, 0.1, { t: 0.025 });
  }
  if (daun !== null) for (const s of [-1, 1]) {
    const dw = Math.min(0.55, w * 0.5), x = s * (w / 2 + t + dw / 2 + 0.03);
    b.pakai('papan', daun, { salju: 0.25, putar: true, ubin: 0.7 }).kotak(dw, h + 0.1, 0.05, x, 0, 0.05);
    if (rinci) { b.kotak(dw - 0.04, 0.09, 0.03, x, h * 0.3, 0.085); b.kotak(dw - 0.04, 0.09, 0.03, x, -h * 0.3, 0.085); }
  }
}

export function bangku(b, x, z, ry = 0, pj = 1.9) {
  b.dalam(() => {
    b.pakai('balok', 0x7a5533, { salju: 0.9 });
    for (const y of [-0.13, 0.05, 0.23]) b.kotak(pj, 0.045, 0.14, 0, 0.45, y, { t: 0.01 });
    for (const y of [0.68, 0.86]) b.dalam(() => b.kotak(pj, 0.14, 0.04, 0, 0, 0, { t: 0.01 }), { y, z: -0.27, rx: -0.15 });
    b.pakai('cat', 0x2b2e31, { metal: 0.5, salju: 0.5 });
    for (const s of [-1, 1]) { const k = s * (pj / 2 - 0.25); b.kotak(0.06, 0.85, 0.05, k, 0, 0.24).kotak(0.06, 0.05, 0.5, k, 0.4, 0.03); b.balok([k, -0.4, -0.2], [k, 0.95, -0.31], 0.06, 0.05); }
  }, { x, z, ry });
}
export function mejaPiknik(b, x, z, ry = 0, y = 0) {
  b.dalam(() => {
    b.pakai('balok', 0x8a6238, { salju: 0.45 });
    for (let i = 0; i < 5; i++) b.kotak(2.1, 0.045, 0.145, 0, 0.75, -0.3 + i * 0.15, { t: 0.008 });
    for (const s of [-1, 1]) for (const d of [0, 0.15]) b.kotak(2.1, 0.045, 0.14, 0, 0.45, s * (0.66 + d), { t: 0.008 });
    for (const k of [-0.75, 0.75]) { b.balok([k, 0, -0.62], [k, 0.72, -0.24], 0.09, 0.05); b.balok([k, 0, 0.62], [k, 0.72, 0.24], 0.09, 0.05); b.kotak(0.05, 0.09, 1.75, k, 0.4, 0); }
  }, { x, y, z, ry });
}
function payungTutup(b, x, z, y, warna) {
  b.pakai('balok', 0x8a6238, { salju: 0.2 }).tabung([x, y, z], [x, y + 2.75, z], 0.03, 0.03, 8);
  b.pakai('jok', warna, { salju: 0.4, kasar: 1.2 }).bubut([[0.05, 1.05], [0.17, 1.15], [0.13, 1.7], [0.09, 2.3], [0.03, 2.72]], 10, { x, y, z, tajam: false });
  b.pakai('beton', 0x808285, { salju: 0.8 }).tabung([x, y, z], [x, y + 0.1, z], 0.32, 0.32, 14);
}
function kursiSantai(b, x, z, y, ry, warna) {
  b.dalam(() => {
    b.pakai('balok', 0x9a7044, { salju: 0.3 });
    for (const s of [-0.28, 0.28]) { b.balok([s, 0.06, 0.62], [s, 0.98, -0.52], 0.035, 0.05); b.balok([s, 0.04, -0.5], [s, 0.62, 0.3], 0.035, 0.05); }
    b.pakai('jok', warna, { salju: 0.35, kasar: 1.3 });
    b.permukaan((u, v) => [(u - 0.5) * 0.52, 0.94 - v * 0.66 - 0.16 * Math.sin(v * PI), -0.48 + v * 0.92], 2, 8, { balik: true });
    b.permukaan((u, v) => [(u - 0.5) * 0.52, 0.93 - v * 0.66 - 0.16 * Math.sin(v * PI), -0.48 + v * 0.92], 2, 8);
  }, { x, y, z, ry });
}
export function rakSki(b, x, z, ry = 0, isi = 9, benih = 1) {
  b.dalam(() => {
    b.pakai('balok', 0x6f4a2c, { salju: 0.9 });
    for (const s of [-1.45, 1.45]) { b.balok([s, -0.3, 0.32], [s, 1.12, 0], 0.09, 0.09); b.balok([s, -0.3, -0.32], [s, 1.12, 0], 0.09, 0.09); }
    b.kotak(3.1, 0.09, 0.09, 0, 1.1, 0.03, { t: 0.01 }).kotak(3.1, 0.07, 0.09, 0, 0.28, 0.26, { t: 0.01 });
    const warna = [0x9c2f28, 0x20242c, 0x2b5a86, 0xd8d3c4, 0xdfe3e6, 0x2c4a3c, 0x33363d, 0xc96a33];
    for (let i = 0; i < isi; i++) {
      const p = -1.3 + (i * 2.6) / Math.max(1, isi - 1) + 0.06 * (acak(i, benih) - 0.5), t = 1.62 + 0.2 * acak(i, benih + 2), rz = 0.05 * (acak(i, benih + 3) - 0.5);
      b.dalam(() => {
        b.pakai('cat', warna[Math.floor(acak(i, benih + 1) * 8)], { kasar: 0.8, salju: 0.6 });
        for (const d of [-0.035, 0.035]) {
          b.kotak(0.08, t - 0.14, 0.014, d * 1.6, (t - 0.14) / 2, d * 0.5);
          // Ujung ski melengkung menjauhi pasangannya.
          b.balok([d * 1.6, t - 0.14, d * 0.5], [d * 1.6, t - 0.05, d * 0.5 + d * 0.35], 0.074, 0.013); b.balok([d * 1.6, t - 0.05, d * 0.85], [d * 1.6, t + 0.01, d * 1.7], 0.05, 0.012);
          b.pakai('cat', 0xe8e9e6, { kasar: 0.8, salju: 0.6 }).kotak(0.082, 0.16, 0.0155, d * 1.6, t * 0.72, d * 0.5).pakai('cat', warna[Math.floor(acak(i, benih + 1) * 8)], { kasar: 0.8, salju: 0.6 });
        }
        b.pakai('cat', 0x17181b, { salju: 0.4 }).kotak(0.13, 0.24, 0.1, 0, t * 0.47, 0.02);
      }, { x: p, y: 0.02, z: 0.36, rx: -0.27, rz });
    }
  }, { x, z, ry });
}

// Rumah beratap pelana; bubungan sepanjang Z, muka utama di +Z. Asal di tengah denah, y=0 permukaan salju.
export function rumah(o, lod) {
  const { W, D, lantai = 2, tinggiLantai = 2.7, soket = 1.1, miring = 0.42, balkon = true, daun = 0x7c1f1b, papan = 0x654732, benih = 1, cerobong = [[-0.22, -0.2]], pintu = 0, teras = null } = o;
  const b = new Bentuk(), kaca = new Bentuk(), rinci = lod === 0, w = W / 2, d = D / 2, H = soket + lantai * tinggiLantai, bagi = rinci ? 1.1 : 0;
  const lebih = 1.25, depan = 1.7, belakang = 1.0, puncak = H + (w) * miring, atapY = (x) => puncak - Math.abs(x) * miring;

  // Dinding: soket batu lalu papan. Pelana ikut dalam ekstrusi muka.
  b.pakai('batu', 0x877f74, { salju: 0.5 }).kotak(W + 0.24, soket + 1.6, D + 0.24, 0, (soket - 1.6) / 2, 0, { bagi });
  const k0 = b.p.length / 3;
  b.pakai('papan', papan, { salju: 0.18 });
  b.muka([-w, soket, d], [w, soket, d], [w, H, d], [-w, H, d], rinci ? Math.round(W) : 1, rinci ? Math.round(H - soket) : 1);
  b.muka([w, soket, -d], [-w, soket, -d], [-w, H, -d], [w, H, -d], rinci ? Math.round(W / 2) : 1, rinci ? 4 : 1);
  b.muka([w, soket, d], [w, soket, -d], [w, H, -d], [w, H, d], rinci ? Math.round(D) : 1, rinci ? Math.round(H - soket) : 1);
  b.muka([-w, soket, -d], [-w, soket, d], [-w, H, d], [-w, H, -d], rinci ? Math.round(D) : 1, rinci ? Math.round(H - soket) : 1);
  for (const s of [1, -1]) b.dalam(() => b.ekstrusi([[-w, H], [w, H], [0, puncak]], 0, 0.001, { samping: false, belakang: false }), { z: s * d, ry: s > 0 ? 0 : PI });
  // Papan tua: hangus matahari di bawah atap, kelabu kena cipratan di bawah, belang tak rata.
  for (let k = k0; k < b.p.length / 3; k++) {
    const [x, y, z] = b.p.slice(k * 3, k * 3 + 3), n = derau(x * 0.9 + z * 0.7, benih + 20) + 0.6 * derau(y * 1.3 + x * 0.4 - z * 0.5, benih + 21), tua = Math.max(0, 1 - (y - soket) / 1.1);
    for (let c = 0; c < 3; c++) b.w[k * 4 + c] *= (0.98 + 0.2 * n - 0.22 * Math.max(0, (y - H + 1.2) / 1.2)) * (1 + tua * [-0.12, 0.02, 0.2][c]);
  }
  // Balok sudut dan balok lantai menonjol.
  b.pakai('balok', 0x54361f, { salju: 0.3 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.kotak(0.26, H - soket, 0.26, sx * w, (H + soket) / 2, sz * d);
  for (let i = 1; i < lantai; i++) b.kotak(W + 0.3, 0.24, D + 0.3, 0, soket + i * tinggiLantai, 0);
  if (rinci) {
    // Rangka hias di pelana depan.
    b.balok([-w, H + 0.02, d + 0.06], [w, H + 0.02, d + 0.06], 0.14, 0.22); b.balok([0, H, d + 0.06], [0, puncak - 0.3, d + 0.06], 0.14, 0.18);
    for (const s of [-1, 1]) b.balok([s * w * 0.55, H, d + 0.06], [0, H + w * miring * 0.62, d + 0.06], 0.14, 0.16);
  }

  // Jendela tiap lantai di keempat sisi.
  const pasang = (x, y, z, ry, jw, jh, dn, i) => b.dalam(() => jendela(b, jw, jh, { daun: dn, rinci, terang: acak(i, benih) < 0.72 ? 0.16 + 0.16 * acak(i, benih + 1) : 0.015, kisi: jw > 1.5 ? 3 : 2 }), { x, y, z, ry });
  let nj = 0;
  for (let f = 0; f < lantai; f++) {
    const y = soket + f * tinggiLantai + 1.35, n = Math.max(2, Math.round(W / 3.4)), m = Math.max(1, Math.round(D / 3.6));
    for (let i = 0; i < n; i++) {
      const x = -w + ((i + 0.5) * W) / n;
      if (f === 0 && Math.abs(x - pintu) < 1.4) continue;
      pasang(x, y, d, 0, f === 0 ? 1.5 : 1.15, 1.25, f ? daun : null, nj++);
      pasang(-x, y, -d, PI, 1.0, 1.1, daun, nj++);
    }
    for (let i = 0; i < m; i++) for (const s of [-1, 1]) pasang(s * w, y, -d + ((i + 0.5) * D) / m, (s * PI) / 2, 1.1, 1.2, daun, nj++);
  }
  if (puncak - H > 1.9) pasang(-0.0, H + 0.72, d + 0.02, 0, 0.8, 0.8, null, nj);
  // Pintu dengan peneduh dan lampu.
  b.pakai('papan', 0x3d2615, { salju: 0.1, putar: true, ubin: 0.6 }).kotak(1.3, 2.15, 0.1, pintu, soket + 1.07, d + 0.05);
  b.pakai('cat', 0xffc07a, { bendera: NYALA, metal: 0.25, salju: 0 }).kotak(0.8, 0.75, 0.03, pintu, soket + 1.5, d + 0.1);
  b.pakai('balok', 0x54361f, { salju: 0.4 }).kotak(0.14, 2.3, 0.16, pintu - 0.74, soket + 1.12, d + 0.07).kotak(0.14, 2.3, 0.16, pintu + 0.74, soket + 1.12, d + 0.07).kotak(1.75, 0.18, 0.2, pintu, soket + 2.3, d + 0.08);
  if (rinci) {
    b.pakai('cat', 0x1d1f22, { salju: 0.8 }).kotak(0.16, 0.05, 0.16, pintu + 1.05, soket + 2.2, d + 0.16).kotak(0.14, 0.03, 0.14, pintu + 1.05, soket + 1.9, d + 0.16);
    b.pakai('cat', 0xffd08a, { bendera: NYALA, metal: 0.95, salju: 0 }).kotak(0.11, 0.24, 0.11, pintu + 1.05, soket + 2.05, d + 0.16);
  }
  if (soket > 0.35 && !teras) { b.pakai('beton', 0x8f8d88, { salju: 0.9 }); const n = Math.round(soket / 0.18); for (let i = 0; i < n; i++) b.kotak(2.2, 0.18, 0.34, pintu, soket - 0.09 - i * 0.18, d + 0.3 + i * 0.32); }

  // Balkon di lantai atas.
  if (balkon && lantai > 1) {
    const y = soket + tinggiLantai, dl = 1.35, z = d + dl / 2;
    b.pakai('papan', 0x5d3c22, { salju: 0.5 }).kotak(W * 0.94, 0.1, dl, 0, y, z);
    b.pakai('balok', 0x54361f, { salju: 0.4 });
    for (let i = 0; i < 6; i++) b.kotak(0.16, 0.2, dl + 0.15, -W * 0.45 + (i * W * 0.9) / 5, y - 0.15, z);
    b.kotak(W * 0.94, 0.09, 0.13, 0, y + 1.02, d + dl - 0.06, { t: 0.015 });
    b.pakai('papan', 0x7d5230, { salju: 0.2, putar: true, ubin: 0.6 });
    if (rinci) {
      const n = Math.round((W * 0.94) / 0.17), poli = [[-0.065, 0], [0.065, 0], [0.065, 0.3], [0.035, 0.4], [0.065, 0.5], [0.065, 0.86], [-0.065, 0.86], [-0.065, 0.5], [-0.035, 0.4], [-0.065, 0.3]];
      for (let i = 0; i < n; i++) b.dalam(() => b.ekstrusi(poli, -0.013, 0.013), { x: -W * 0.47 + ((i + 0.5) * W * 0.94) / n, y: y + 0.12, z: d + dl - 0.06 });
      for (const s of [-1, 1]) for (let i = 0; i < 7; i++) b.kotak(0.026, 0.86, 0.13, s * W * 0.47, y + 0.55, d + 0.15 + i * 0.18);
    } else b.kotak(W * 0.94, 0.86, 0.03, 0, y + 0.55, d + dl - 0.06);
    b.pakai('salju', 0xe9eef5, { salju: 0.3 }).kotak(W * 0.94, 0.09, 0.15, 0, y + 1.1, d + dl - 0.06, { t: 0.04 });
  }

  // Atap: papan, kasau, gording, lisplang, salju tebal.
  const zA = d + depan, zB = -d - belakang, xA = w + lebih;
  for (const s of [-1, 1]) {
    b.pakai('papan', 0x5a3a21, { salju: 0.2 });
    const p = [[0, puncak + 0.02], [s * xA, atapY(xA) + 0.02], [s * xA, atapY(xA) + 0.2], [0, puncak + 0.2]];
    b.ekstrusi(p, zB, zA);
    if (rinci) {
      b.pakai('balok', 0x4c301b, { salju: 0.1 });
      const n = Math.round((zA - zB) / 0.95);
      for (let i = 0; i <= n; i++) { const z = zB + 0.12 + (i * (zA - zB - 0.24)) / n; b.balok([s * (w - 0.1), atapY(w - 0.1) - 0.08, z], [s * (xA - 0.08), atapY(xA - 0.08) - 0.08, z], 0.11, 0.16); }
    }
    b.pakai('balok', 0x4c301b, { salju: 0.3 });
    for (const x of [0.02, w * 0.52, w - 0.06]) b.balok([s * x, atapY(x) - 0.17, d - 0.1], [s * x, atapY(x) - 0.17, zA - 0.25], 0.2, 0.3);
    for (const z of [zA + 0.02, zB - 0.02]) b.balok([0, puncak + 0.06, z], [s * (xA + 0.02), atapY(xA + 0.02) + 0.06, z], 0.06, 0.34);
    b.pakai('cat', 0x4a4d50, { metal: 0.5, salju: 0.6 }).tabung([s * (xA + 0.07), atapY(xA) + 0.04, zB + 0.1], [s * (xA + 0.07), atapY(xA) + 0.04, zA - 0.1], 0.065, 0.065, rinci ? 8 : 4);
  }
  b.pakai('salju', 0xe9eef5, { salju: 0.4 });
  const halusPuncak = (x) => puncak + 0.2 - (Math.sqrt(x * x + 0.35) - 0.35) * miring;
  // Angin menumpuk salju di satu sisi; di sisi lain sebagian sudah meluncur sehingga papan atap tersingkap.
  const angin = acak(benih, 3) < 0.5 ? -1 : 1, tebal = o.tebalSalju ?? 0.6;
  const sisa = (x, z) => {
    const s = (x * angin) / xA, luncur = derau(z * 0.42, benih + 11) + 0.25 * derau(z * 1.7, benih + 12), batas = 0.86 - 0.62 * Math.min(1, Math.max(0, luncur * 1.8 + 0.25));
    return (1 - 0.32 * s + 0.3 * derau(z * 0.23 + x * 0.1, benih + 13)) * (1 - Math.min(1, Math.max(0, (s - batas) / 0.09)));
  };
  selimut(b, -xA - 0.05, xA + 0.05, zB + 0.02, zA - 0.02, halusPuncak, tebal, [48, 28, 20][lod], [48, 28, 18][lod], benih, sisa);
  if (lod < 2) {
    kaca.pakai('cat', 0xcfe2ee, { alfa: rinci ? 0.42 : 0.6 });
    for (const s of [-1, 1]) esGantung(kaca, [s * (xA + 0.1), atapY(xA) + 0.02, zB + 0.2], [s * (xA + 0.1), atapY(xA) + 0.02, zA - 0.2], rinci ? 5.5 : 1.8, benih + s, rinci ? 1 : 1.5);
  }

  // Cerobong batu.
  for (const [fx, fz] of cerobong) {
    const x = fx * W, z = fz * D, y0 = atapY(x) - 0.3, y1 = puncak + 1.25;
    b.pakai('batu', 0x7d766c, { salju: 0.5 }).kotak(0.85, y1 - y0, 0.85, x, (y0 + y1) / 2, z);
    b.pakai('beton', 0x8a8c8c, { salju: 0.9 }).kotak(1.05, 0.12, 1.05, x, y1 + 0.05, z);
    b.pakai('cat', 0x17181a, { salju: 0 }).kotak(0.45, 0.28, 0.45, x, y1 + 0.2, z);
    b.pakai('beton', 0x8a8c8c, { salju: 1 }).kotak(0.75, 0.07, 0.75, x, y1 + 0.38, z);
    b.pakai('salju', 0xe9eef5, { salju: 0.3 }); selimut(b, x - 0.4, x + 0.4, z - 0.4, z + 0.4, () => y1 + 0.43, 0.26, 10, 10, benih + 4);
  }

  // Kayu bakar tersusun di bawah tritisan samping.
  if (lod < 2) {
    const z0 = -d * 0.62, pj = d * 0.75, x = angin * (w + 0.42), y0 = -0.1;
    if (rinci) for (let j = 0; j < 8; j++) for (let i = 0; i < pj / 0.19; i++) {
      if (j > 5 + 2.4 * acak(i >> 2, benih)) continue;
      const r = 0.075 + 0.025 * acak(i, j + benih), z = z0 + (i + 0.5 * (j % 2)) * 0.19, y = y0 + 0.09 + j * 0.165;
      b.pakai('balok', [0xb08a5c, 0x9a7448, 0xc09b6c][Math.floor(acak(j, i) * 3)], { salju: j > 5 ? 0.9 : 0.25 }).tabung([x - 0.22, y, z], [x + 0.2 + 0.06 * acak(i, j), y, z], r, r, 6);
    } else b.pakai('balok', 0x9a7448, { salju: 0.7 }).kotak(0.46, 1.3, pj, x, y0 + 0.65, z0 + pj / 2);
  }
  // Timbunan salju menempel dinding.
  if (lod < 2) {
    b.pakai('salju', 0xe6ecf3, { salju: 0.3 });
    for (const [ax, az, bx, ry] of [[w, 0, D, PI / 2], [-w, 0, D, -PI / 2], [0, -d, W, PI]]) b.dalam(() => b.permukaan((u, v) => {
      const t = (u - 0.5) * (bx + 1.4), ujung = Math.min(1, 5 * u * (1 - u)) ** 0.8, r = 1.9 * (1 - v) * (0.25 + 0.75 * ujung), h = (0.55 + 0.4 * derau(t * 0.5, benih + ry)) * v ** 1.8 * ujung;
      // Baris terluar menukik jadi tebing salju supaya tidak melayang di tanah yang lebih rendah.
      return v === 0 ? [t, -2.4, 2.7] : [t, h - 0.05 - 0.4 * (1 - v) ** 2, 0.1 + r];
    }, rinci ? 14 : 5, rinci ? 6 : 3), { x: ax, z: az, ry });
  }

  if (teras) {
    const { pj, lb } = teras, y = soket - 0.05, z = d + pj / 2;
    b.pakai('papan', 0x8b6a49, { salju: 0.35 }).kotak(lb, 0.12, pj, 0, y, z, { bagi: rinci ? 1.5 : 0 });
    b.pakai('batu', 0x877f74, { salju: 0.5 }).kotak(lb - 0.5, y + 1.4, pj - 0.4, 0, (y - 1.4) / 2 - 0.05, z);
    b.pakai('balok', 0x6b4627, { salju: 0.9 });
    const tangga = lb * 0.32;
    const ruas = [[-lb / 2, d + 0.2, -lb / 2, d + pj], [-lb / 2, d + pj, tangga - 1.3, d + pj], [tangga + 1.3, d + pj, lb / 2, d + pj], [lb / 2, d + pj, lb / 2, d + 0.2]];
    for (const [ax, az, bx, bz] of ruas) {
      const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 1.7));
      for (let i = 0; i <= n; i++) b.kotak(0.12, 1.1, 0.12, ax + ((bx - ax) * i) / n, y + 0.55, az + ((bz - az) * i) / n);
      for (const h of [0.35, 0.68, 1.04]) b.balok([ax, y + h, az], [bx, y + h, bz], h > 1 ? 0.13 : 0.05, h > 1 ? 0.07 : 0.11);
    }
    b.pakai('balok', 0x8b6a49, { salju: 0.7 });
    const nt = Math.max(1, Math.round(y / 0.17));
    for (let i = 0; i < nt; i++) b.kotak(2.4, 0.09, 0.36, tangga, y - 0.1 - i * 0.17, d + pj + 0.2 + i * 0.33);
    if (rinci) {
      const nx = Math.floor((lb - 2) / 3.3), nz = Math.max(1, Math.floor((pj - 2.4) / 2.5));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = -lb / 2 + 1.8 + i * 3.3, zz = d + 1.6 + j * 2.5;
        if (i === nx - 1 && j === nz - 1) { for (let k = 0; k < 3; k++) kursiSantai(b, x - 1 + k * 0.95, zz, y + 0.06, 0.1 * (k - 1), k % 2 ? 0xb3261e : 0xd9d3c4); continue; }
        mejaPiknik(b, x, zz, 0.06 * (acak(i * 5 + j, benih) - 0.5), y + 0.06);
        if ((i + j) % 2 === 0) payungTutup(b, x, zz, y + 0.06, 0x8f2320);
      }
    }
  }
  if (rinci) b.oklusi({ voksel: 0.17, jauh: 2.0, kuat: 0.85, lantai: 0 });
  return { padat: b, kaca };
}

// Jejak padat rumah [dx, dz, hw, hd, r, tinggi] di kerangka rumah(): badan, kayu bakar, lalu teras atau tangga pintunya.
export function pepatRumah({ W, D, soket = 1.1, benih = 1, pintu = 0, teras = null }) {
  const w = W / 2, d = D / 2, kotak = [[0, 0, w + 0.1, d + 0.1, 0, 8], [(acak(benih, 3) < 0.5 ? -1 : 1) * (w + 0.42), -d * 0.245, 0.24, d * 0.375, 0, 1.3]];
  const tangga = (x, z, hw, pj, tinggi) => kotak.push([x, z + pj / 2, hw, pj / 2, 0, tinggi]);
  if (teras) {
    const y = soket - 0.05;
    kotak.push([0, d + teras.pj / 2, teras.lb / 2, teras.pj / 2, 0, 2]);
    tangga(teras.lb * 0.32, d + teras.pj, 1.2, 0.05 + Math.max(1, Math.round(y / 0.17)) * 0.33, y);
  } else if (soket > 0.35) tangga(pintu, d, 1.1, 0.15 + Math.round(soket / 0.18) * 0.32, soket);
  return kotak;
}

// Jenis bangunan yang dikenal medan.bangunan.
export const BANGUNAN = {
  pondok: { W: 17, D: 13, lantai: 3, soket: 1.3, benih: 2, cerobong: [[-0.2, -0.2], [0.28, 0.1]], teras: { pj: 5.5, lb: 17 }, pintu: 0 },
  kafe: { W: 14, D: 10.5, lantai: 1, tinggiLantai: 3.1, soket: 1.0, miring: 0.46, balkon: false, benih: 5, papan: 0x5f3b20, teras: { pj: 9, lb: 18 }, pintu: 1.2 },
  gubuk: { W: 5.2, D: 4.6, lantai: 1, tinggiLantai: 2.4, soket: 0.35, miring: 0.55, balkon: false, benih: 8, daun: 0x2d5a3a, cerobong: [[0.2, -0.2]], tebalSalju: 0.7 },
  chalet: { W: 11, D: 10, lantai: 2, soket: 1.0, benih: 11, daun: 0x2d5a3a, papan: 0x735640, cerobong: [[0.2, -0.15]] },
  chaletB: { W: 9.5, D: 11, lantai: 2, soket: 1.6, miring: 0.48, benih: 17, daun: 0x7c1f1b, papan: 0x5a4030, cerobong: [[-0.2, 0.1]] },
  chaletC: { W: 13, D: 11, lantai: 3, tinggiLantai: 2.6, soket: 1.2, benih: 23, daun: 0x37506b, papan: 0x826650, cerobong: [[0.22, -0.2], [-0.25, 0.05]] },
};
