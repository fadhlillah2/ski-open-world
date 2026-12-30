// Stasiun lift. Asal di tengah roda besar, y=0 permukaan salju tempat naik, -Z ke arah jalur kabel, +X sisi naik (stasiun bawah).
import { derau } from '../../fisika/mat.js';
import { Bentuk } from './bentuk.js';
import { NYALA } from './bahan.js';
import { JENIS } from '../../lift/lift.js';
import { selimut, bangku } from './bangunan.js';

const SENG = 0xa9adb0, seng = { metal: 0.65, salju: 0.5 };
const PI = Math.PI;

// Pemetaan jejak putaran: u 0..1 dari ujung kanan (sisi +X), memutar di belakang (+Z), ke ujung kiri. r = jarak dari poros tengah.
function jejak(u, r, pj, rAcuan) {
  const busur = PI * rAcuan, total = 2 * pj + busur, d = u * total;
  if (d < pj) return [r, -(pj - d)];
  if (d < pj + busur) { const a = (d - pj) / rAcuan; return [r * Math.cos(a), r * Math.sin(a)]; }
  return [-r, -(d - pj - busur)];
}

function rodaBan(b, J, pj, y, rinci) {
  // Deretan ban pendorong dan rel di sepanjang putaran.
  const n = rinci ? Math.round((2 * pj + PI * J.g) / 0.55) : 0;
  b.pakai('jok', 0x1b1c1e, { salju: 0 });
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, [x, z] = jejak(u, J.g - 0.02, pj, J.g), [x2, z2] = jejak(u, J.g - 0.16, pj, J.g);
    b.tabung([x2, y + 0.24, z2], [x, y + 0.24, z], 0.2, 0.2, 9);
  }
  b.pakai('baja', SENG, { ...seng, salju: 0 });
  for (const [r, h, t] of [[J.g - 0.3, 0.12, 0.05], [J.g + 0.22, 0.02, 0.035]]) {
    const P = [];
    for (let i = 0; i <= 28; i++) { const [x, z] = jejak(i / 28, r, pj, J.g); P.push([x, y + h, z]); }
    b.pipa(P, t, { sisi: 5 });
  }
}

export function rodaBesar(jari) {
  const b = new Bentuk().pakai('cat', 0x8e2a24, { metal: 0.3, salju: 0.2 });
  b.bubut([[jari - 0.16, -0.09], [jari, -0.09], [jari - 0.05, 0], [jari, 0.09], [jari - 0.16, 0.09], [jari - 0.16, -0.09]], 40);
  b.bubut([[0.05, -0.16], [0.34, -0.16], [0.34, 0.16], [0.05, 0.16]], 16);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; b.balok([Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [Math.cos(a) * (jari - 0.12), 0, Math.sin(a) * (jari - 0.12)], 0.1, 0.12); }
  return b;
}

// Selubung mesin aerodinamis: panel terang, pita jendela gelap, salju di punggungnya.
function selubung(b, J, pj, lod) {
  const W = J.g + 1.35, y0 = J.hS, nu = [44, 26, 14][lod];
  const profil = [[W - 0.04, -0.28], [W, 0.0], [W, 0.22], [W, 0.62], [W - 0.12, 1.0], [W * 0.86, 1.42], [W * 0.62, 1.78], [W * 0.3, 1.95], [0.001, 2.0]];
  const kulit = (dari, sampai, k = 0, balik = true) => b.permukaan((u, v) => {
    const f = dari + v * (sampai - dari), i = Math.min(profil.length - 2, Math.floor(f)), t = f - i;
    const r = profil[i][0] + (profil[i + 1][0] - profil[i][0]) * t + k, y = profil[i][1] + (profil[i + 1][1] - profil[i][1]) * t + k;
    const [x, z] = jejak(u, r, pj, W);
    return [x, y0 + y, z];
  }, nu, Math.max(1, Math.round((sampai - dari) * (lod ? 1 : 2))), { balik });
  b.pakai('cat', 0xc3c8cc, { metal: 0.25, kasar: 0.9, salju: 0.9 });
  kulit(0, 2); kulit(3, 8);
  b.pakai('cat', 0x1b2126, { kasar: 0.25, salju: 0 }); kulit(2, 3);
  b.pakai('cat', 0x93211e, { kasar: 0.8, salju: 0.2 }); kulit(0.15, 0.8, 0.012);
  if (lod < 2) {
    // Sambungan panel.
    b.pakai('cat', 0x4b5055, { salju: 0.3 });
    const total = 2 * pj + PI * W, n = Math.round(total / 2.6);
    for (let i = 1; i < n; i++) b.permukaan((u, v) => {
      const f = v * 7, k = Math.min(profil.length - 2, Math.floor(f)), t = f - k, r = profil[k][0] + (profil[k + 1][0] - profil[k][0]) * t, y = profil[k][1] + (profil[k + 1][1] - profil[k][1]) * t;
      const [x, z] = jejak(i / n + (u - 0.5) * (0.035 / total), r + 0.006, pj, W);
      return [x, y0 + y + 0.004, z];
    }, 1, lod ? 4 : 8, { balik: true });
  }
  // Tutup ujung sisi kabel di atas lubang masuk, dan langit-langit dalam yang gelap.
  const muka = profil.slice(3).map(([r, y]) => [r, y0 + y]);
  b.pakai('cat', 0x3a3e42, { salju: 0 });
  b.dalam(() => b.ekstrusi([...muka, ...muka.slice(0, -1).reverse().map(([x, y]) => [-x, y])], 0, 0.05), { z: -pj, ry: 0 });
  b.pakai('cat', 0x2b2e31, { salju: 0, kasar: 1.8 });
  b.permukaan((u, v) => { const [x, z] = jejak(u, (W - 0.1) * v, pj, W); return [x, y0 + 0.95, z]; }, nu, 1, { balik: true });
  kulit(0, 4, -0.03, false);
  if (lod === 2) return W;
  // Salju tebal di punggung selubung.
  b.pakai('salju', 0xe9eef5, { salju: 0.4 });
  b.permukaan((u, v) => {
    const f = 5.2 + 2.8 * v, i = Math.min(7, Math.floor(f)), t = f - i, tepi = Math.min(1, v * 5);
    const goyang = 0.35 * derau(u * 17, 5) * (1 - v), r = profil[i][0] + (profil[i + 1][0] - profil[i][0]) * t - goyang * 0.4, y = profil[i][1] + (profil[i + 1][1] - profil[i][1]) * t;
    const [x, z] = jejak(u, r, pj - 0.15, W);
    return [x, y0 + y + 0.02 + Math.sqrt(tepi) * (0.3 + 0.07 * derau(u * 11 + v * 3, 2)), z];
  }, lod ? 24 : 60, lod ? 3 : 8, { balik: true });
  return W;
}

function tiangT(b, z, yAtas, lebar, lod) {
  b.pakai('beton', 0x8f918f, { salju: 0.6 }).kotak(0.8, 1.7, 1.5, 0, 0.35, z, { t: lod ? 0 : 0.05 });
  b.pakai('baja', SENG, { ...seng, salju: 0.2 });
  b.ekstrusi([[-0.3, 1.1], [0.3, 1.1], [0.38, yAtas - 0.7], [lebar, yAtas - 0.1], [lebar, yAtas + 0.15], [-lebar, yAtas + 0.15], [-lebar, yAtas - 0.1], [-0.38, yAtas - 0.7]], z - 0.28, z + 0.28);
}

// Pagar jalur antre: tiang plastik, tali merah-putih, dan papan pembatas; mengikuti s = -z.
function pagarAntre(b, J, z0, lod = 0) {
  const xs = J.pagar.slice(0, 2).map((q) => q[0]), z1 = -J.pagar[0][2], warna = 0x1c4f94, ruas = lod ? 2 : 4, n = Math.max(1, Math.round((z1 - z0) / 2.2));
  xs.forEach((x, k) => {
    const pj = k === 0 || k === xs.length - 1 ? n : Math.max(1, Math.round(n * 0.55));
    for (let i = 0; i <= pj; i++) {
      const z = z0 + (i * (z1 - z0)) / n, miring = 0.03 * derau(i * 3.1 + k * 7, 4);
      b.pakai('cat', warna, { kasar: 1.2, salju: 0.8 }).tabung([x, -0.5, z], [x + miring, 1.08, z], 0.03, 0.03, lod ? 4 : 8);
      b.pakai('cat', 0xe8e8e6, { salju: 0.6 }).tabung([x + miring * 0.8, 0.72, z], [x + miring * 0.9, 0.86, z], 0.032, 0.032, lod ? 4 : 8, 0);
      if (i === pj) continue;
      const z2 = z0 + ((i + 1) * (z1 - z0)) / n;
      for (const y of [0.55, 0.98]) for (let s = 0; s < ruas; s++) {
        const lendut = (t) => y - 0.09 * 4 * t * (1 - t);
        b.pakai('cat', s % 2 ? 0xdedfdd : 0xb3261e, { kasar: 1.4, salju: 0.5 });
        b.tabung([x, lendut(s / ruas), z + (z2 - z) * (s / ruas)], [x, lendut((s + 1) / ruas), z + (z2 - z) * ((s + 1) / ruas)], 0.011, 0.011, lod ? 3 : 4, 0);
      }
    }
  });
}
// Gerbang antre: satu tiang di tiap sisi, palang panjang bertemu di tengah, sehingga jalur antre lapang.
// Berdiri sedikit di depan garis tunggu; lengannya digambar terpisah karena membuka.
export const GERBANG = { lebar: 2.2, maju: 0.55, tinggi: 0.78 };
function tiangGerbang(b, J) {
  const z = -J.gerbang - GERBANG.maju;
  for (const s of [-1, 1]) {
    const x = J.g + s * (GERBANG.lebar + 0.08);
    b.pakai('cat', 0x2f3337, { metal: 0.3, salju: 0.5 }).kotak(0.14, 1.5, 0.22, x, 0.2, z, { t: 0.02 });
    b.pakai('cat', 0xd0d4d7, { metal: 0.4, salju: 0.8 }).kotak(0.18, 0.08, 0.27, x, 0.98, z, { t: 0.025 });
    b.pakai('cat', 0x35c46a, { bendera: NYALA, metal: 0.6, salju: 0 }).kotak(0.06, 0.04, 0.012, x, 0.88, z + 0.112);
  }
}
function gerbangAntre(b, J, lod) {
  tiangGerbang(b, J);
  pagarAntre(b, J, -J.gerbang + 0.3, lod);
}
export function lenganGerbang() {
  const b = new Bentuk(), l = GERBANG.lebar - 0.06;
  b.pakai('baja', SENG, seng).tabung([0, 0, 0], [l, 0, 0], 0.02, 0.016, 8).tabung([0, -0.3, 0], [l * 0.42, 0, 0], 0.012, 0.012, 6);
  for (const x of [0.33, 0.78]) b.pakai('cat', 0x1c4f94, { salju: 0.3 }).kotak(0.42, 0.2, 0.014, l * x, -0.1, 0, { t: 0.006 });
  return b;
}

// Bidang menyala dengan terang per titik: cahaya lampu di dalam ruang yang meredup menjauhi sumbernya. f(u, v) -> terang.
function dindingTerang(b, sudut, nu, nv, f) {
  const k0 = b.b.length / 4;
  b.pakai('cat', 0xffc48a, { bendera: NYALA, salju: 0 }).muka(...sudut, nu, nv);
  for (let k = k0, n = 0; k < b.b.length / 4; k++, n++) b.b[k * 4 + 1] = f((n % (nu + 1)) / nu, Math.floor(n / (nu + 1)) / nv);
}
// Orang setengah badan (pinggul di y) menghadap -Z, untuk ruang di balik kaca.
function orang(b, x, y, z, ry, { jaket = 0x23272d, tangan = [0.2, 0.22, -0.32] } = {}) {
  b.dalam(() => {
    b.pakai('jok', jaket, { salju: 0 });
    b.dalam(() => b.bubut([[0.17, 0], [0.175, 0.2], [0.21, 0.42], [0.16, 0.51], [0.06, 0.55], [0.055, 0.62]], 10, { tajam: false }), { s: [1, 1, 0.62] });
    for (const s of [-1, 1]) b.pipa([[s * 0.2, 0.45, 0], [s * 0.27, 0.2, -0.02], [s * tangan[0], tangan[1], tangan[2]]], 0.052, { sisi: 6, lengkung: 0.05, ruas: 2 });
    b.pakai('jok', 0x9a6b50, { salju: 0 }).bubut([[0.01, 0.58], [0.075, 0.61], [0.095, 0.69], [0.09, 0.75]], 10, { tajam: false });
    b.pakai('jok', 0x1b1d21, { salju: 0 }).bubut([[0.1, 0.73], [0.108, 0.77], [0.09, 0.84], [0.05, 0.875], [0.002, 0.885]], 10, { tajam: false });
  }, { x, y, z, ry });
}
// Isi bilik operator di atas ambang y: meja kendali di sisi -Z, dua layar, kursi, operator, dinding belakang di +Z yang kena lampu.
function isiBilik(b, y, w, d, tinggi) {
  b.pakai('papan', 0x7b5a3a, { salju: 0 }).kotak(w - 0.5, 0.05, 0.55, 0, y + 0.02, -d / 2 + 0.38);
  b.pakai('cat', 0x4a4f54, { metal: 0.3, salju: 0 }).dalam(() => b.kotak(0.8, 0.05, 0.34, 0, 0, 0, { t: 0.01 }), { x: 0.1, y: y + 0.12, z: -d / 2 + 0.36, rx: 0.35 });
  for (const [x, r] of [[-0.52, 0.35], [0.66, -0.35]]) b.dalam(() => {
    b.pakai('cat', 0x15171a, { salju: 0 }).kotak(0.46, 0.3, 0.03, 0, 0.24, 0, { t: 0.008 }).kotak(0.05, 0.1, 0.05, 0, 0.05, -0.02);
    b.pakai('cat', 0x9fc4dd, { bendera: NYALA, metal: 0.07, salju: 0 }).kotak(0.42, 0.26, 0.006, 0, 0.24, 0.018);
  }, { x, y: y + 0.04, z: -d / 2 + 0.3, ry: r });
  b.pakai('jok', 0x202327, { salju: 0 }).kotak(0.46, 0.62, 0.08, 0.1, y + 0.12, 0.42, { t: 0.03 });
  orang(b, 0.1, y - 0.28, 0.22, 0.12, { jaket: 0x8e2420 });
  // Lemari dan jaket tergantung di dinding belakang.
  const h = tinggi / 2, z = d / 2 - 0.05;
  dindingTerang(b, [[w / 2 - 0.06, y, z], [-w / 2 + 0.06, y, z], [-w / 2 + 0.06, y + tinggi, z], [w / 2 - 0.06, y + tinggi, z]], 8, 4, (u, v) => 0.03 + 0.16 * Math.exp(-(((u - 0.5) / 0.3) ** 2)) * v);
  b.pakai('cat', 0x5d666d, { metal: 0.3, salju: 0 }).kotak(0.5, tinggi * 0.75, 0.2, -w / 2 + 0.42, y + h * 0.75, z - 0.12, { t: 0.01 });
  b.pakai('jok', 0x1f3f66, { salju: 0 }).kotak(0.3, 0.55, 0.1, w / 2 - 0.4, y + tinggi - 0.5, z - 0.07, { t: 0.04 });
  b.pakai('cat', 0xffe2b8, { bendera: NYALA, metal: 0.3, salju: 0 }).kotak(0.7, 0.03, 0.12, 0, y + tinggi - 0.03, 0.1);
}

// Pos operator kecil: kayu, kaca di tiga sisi, atap bersalju.
function posOperator(b, kaca, x, z, ry = 0, lod = 0) {
  b.dalam(() => {
    b.pakai('papan', 0x6f4a2c, { salju: 0.3, ubin: 0.8 });
    b.kotak(2.5, 1.35, 2.3, 0, 0.45, 0, { bagi: lod ? 0 : 0.8 });
    b.kotak(2.5, 0.35, 2.3, 0, 2.32, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.pakai('balok', 0x5a3c25, { salju: 0.2 }).kotak(0.14, 1.2, 0.14, sx * 1.18, 1.6, sz * 1.08);
    if (lod) b.pakai('cat', 0xffc98a, { bendera: NYALA, metal: 0.05, salju: 0 }).kotak(2.32, 1.06, 2.12, 0, 1.63, 0);
    else {
      isiBilik(b, 1.13, 2.3, 2.1, 1.02);
      b.pakai('papan', 0x6f4a2c, { salju: 0.3, ubin: 0.8 }).kotak(2.4, 1.1, 0.08, 0, 1.62, 1.06);
      kaca.dalam(() => { kaca.pakai('cat', 0x2c363b, { alfa: 0.14 }); for (const [a, c] of [[[1.18, -1.1], [-1.18, -1.1]], [[1.2, 1.05], [1.2, -1.1]], [[-1.2, -1.1], [-1.2, 1.05]]]) kaca.muka([a[0], 1.12, a[1]], [c[0], 1.12, c[1]], [c[0], 2.15, c[1]], [a[0], 2.15, a[1]]); }, { x, z, ry });
    }
    b.pakai('balok', 0x4c3320, { salju: 0.2 });
    for (const sz of lod ? [-1, 1] : [-1]) b.kotak(0.07, 1.1, 0.07, 0, 1.62, sz * 1.09);
    b.pakai('papan', 0x5b3d26, { salju: 0.6 }).kotak(3.1, 0.14, 2.9, 0, 2.56, 0);
    b.pakai('salju', 0xe9eef5, { salju: 0.4 });
    selimut(b, -1.6, 1.6, -1.5, 1.5, () => 2.62, 0.38, lod ? 6 : 14, lod ? 6 : 14, 3);
  }, { x, z, ry });
}

// Bilik kendali di dalam balai: denah bersudut potong, dinding papan setinggi meja, kaca keliling, atap menjorok.
function bilikKendali(b, kaca, z0) {
  const w = 1.2, d = 1.3, c = 0.42, denah = (g) => [[-w - g, -d + c - g / 2], [-w + c - g / 2, -d - g], [w - c + g / 2, -d - g], [w + g, -d + c - g / 2], [w + g, d + g], [-w - g, d + g]];
  const prisma = (g, y0, y1) => b.dalam(() => b.ekstrusi(denah(g).map(([x, z]) => [x, -z]), y0, y1), { rx: -PI / 2 });
  b.dalam(() => {
    b.pakai('papan', 0x6f4a2c, { salju: 0, ubin: 0.7 }); prisma(0, 0, 1.0);
    b.pakai('cat', 0x2b2f33, { metal: 0.3, salju: 0 }); prisma(0.02, 0, 0.12); prisma(0.05, 1.0, 1.06); prisma(0.16, 2.2, 2.34); prisma(0.02, 2.12, 2.2);
    for (const [x, z] of denah(-0.03)) b.kotak(0.07, 1.14, 0.07, x, 1.6, z);
    b.kotak(0.05, 1.14, 0.05, 0, 1.6, -d + 0.03);
    isiBilik(b, 1.06, 2 * w - 0.1, 2 * d - 0.1, 1.04);
    b.pakai('papan', 0x6f4a2c, { salju: 0, ubin: 0.7 }).kotak(2 * w - 0.1, 1.08, 0.06, 0, 1.6, d - 0.01);
  }, { z: z0, ry: -PI / 2 });
  kaca.dalam(() => {
    kaca.pakai('cat', 0x2c363b, { alfa: 0.12 });
    const P = denah(-0.02);
    for (let i = 0; i < P.length; i++) { const p = P[(i + 1) % P.length], q = P[i]; if (p[1] < d - 0.1 || q[1] < d - 0.1) kaca.muka([p[0], 1.06, p[1]], [q[0], 1.06, q[1]], [q[0], 2.14, q[1]], [p[0], 2.14, p[1]]); }
  }, { z: z0, ry: -PI / 2 });
}

// Jendela pita galeri mesin di dinding samping: relung sedalam 0,7 m dengan mesin, pipa, dan orang di depan dinding yang diterangi lampu.
function galeriMesin(b, kaca, x, kolom, lod) {
  const y0 = 2.78, y1 = 4.42, z0 = kolom[0], z1 = kolom.at(-1), dalam = x + 0.72, tz = (z0 + z1) / 2, pj = z1 - z0, petak = kolom.slice(1).map((z, i) => (z + kolom[i]) / 2);
  const terang = (u, v) => { const z = z0 + u * pj; let t = 0; for (const c of petak) t += Math.exp(-(((z - c) / 1.15) ** 2)); return 0.02 + 0.17 * t * (0.12 + 0.88 * v * v); };
  if (lod) { dindingTerang(b, [[x - 0.13, y0, z0], [x - 0.13, y0, z1], [x - 0.13, y1, z1], [x - 0.13, y1, z0]], lod === 1 ? 30 : 12, 2, (u, v) => terang(u, v) * 0.7); return; }
  dindingTerang(b, [[dalam, y0, z0], [dalam, y0, z1], [dalam, y1, z1], [dalam, y1, z0]], 48, 5, terang);
  b.pakai('papan', 0x5d3f27, { salju: 0 }).kotak(0.06, 2.5, pj, dalam + 0.04, 3.27, tz, { bagi: 1.2 });
  b.pakai('beton', 0x6a6c6d, { salju: 0 }).kotak(0.82, 0.08, pj, x + 0.36, y0 - 0.02, tz).kotak(0.82, 0.08, pj, x + 0.36, 2.06, tz).kotak(0.82, 0.08, pj, x + 0.36, y1 + 0.04, tz);
  b.pakai('cat', 0x2b2f33, { metal: 0.4, salju: 0.3 });
  const n = petak.length * 3;
  for (let i = 0; i <= n; i++) b.kotak(0.1, y1 - y0, i % 3 ? 0.05 : 0.09, x - 0.1, (y0 + y1) / 2, z0 + (i * pj) / n);
  for (const y of [y0 + 0.03, 3.95, y1 - 0.03]) b.kotak(0.1, 0.06, pj, x - 0.1, y, tz);
  b.pakai('papan', 0x6a4729, { salju: 0.8 }).kotak(0.3, 0.06, pj, x - 0.2, y0 - 0.02, tz);
  petak.forEach((z, i) => {
    b.pakai('cat', 0xffe9c6, { bendera: NYALA, metal: 0.45, salju: 0 }).kotak(0.1, 0.04, 1.1, x + 0.5, y1 - 0.06, z);
    if (i % 3 === 0) { orang(b, x + 0.36, 2.72, z - 0.5, 1.2, { jaket: 0x7a2320 }); b.pakai('cat', 0x596066, { metal: 0.3, salju: 0 }).kotak(0.4, 1.3, 0.9, x + 0.48, 3.4, z + 1.1, { t: 0.02 }); } else if (i % 3 === 1) {
      // Motor penggerak dengan sirip dan pipa pendingin.
      b.dalam(() => { b.pakai('cat', 0x2f5f86, { metal: 0.3, salju: 0 }).bubut([[0.05, -0.75], [0.27, -0.72], [0.3, -0.55], [0.3, 0.45], [0.2, 0.55], [0.09, 0.6], [0.09, 0.95]], 16); for (let k = 0; k < 6; k++) b.bubut([[0.3, -0.45 + k * 0.16], [0.34, -0.45 + k * 0.16], [0.34, -0.42 + k * 0.16], [0.3, -0.42 + k * 0.16]], 16); }, { x: x + 0.38, y: 3.12, z, rx: PI / 2 });
      b.pakai('baja', SENG, { ...seng, salju: 0 }).pipa([[x + 0.55, 2.8, z - 1.3], [x + 0.55, 4.1, z - 1.3], [x + 0.55, 4.1, z + 1.9]], 0.05, { lengkung: 0.15 });
    } else { orang(b, x + 0.42, 2.7, z + 0.2, 2.3, { jaket: 0x26313f }); orang(b, x + 0.34, 2.74, z + 0.95, -0.5, { jaket: 0x8a6a1e, tangan: [0.12, 0.3, -0.24] }); }
  });
  kaca.pakai('cat', 0x2c363b, { alfa: 0.14 }).muka([x - 0.12, y0, z0], [x - 0.12, y0, z1], [x - 0.12, y1, z1], [x - 0.12, y1, z0]);
}

export function stasiunKursi(atas, lod) {
  const J = JENIS.kursi, b = new Bentuk(), kaca = new Bentuk(), pj = 14.6;
  selubung(b, J, pj, lod);
  for (const z of [-2.6, -11.6]) tiangT(b, z, J.hS + 0.6, 2.2, lod);
  if (lod === 2) return b;
  rodaBan(b, J, pj, J.hS, lod === 0);
  b.pakai('baja', SENG, { ...seng, salju: 0 });
  for (const x of [-1.2, 1.2]) b.kotak(0.18, 0.3, pj - 1, x, J.hS + 0.65, -pj / 2);
  posOperator(b, kaca, atas ? 6.6 : 6.9, -3.6, -PI / 2, lod);
  if (!atas) gerbangAntre(b, J, lod);
  if (lod === 0) {
    b.pakai('cat', 0xfff1d6, { bendera: NYALA, metal: 0.5, salju: 0 });
    for (const z of [-0.5, -5, -9.5]) b.kotak(0.16, 0.04, 1.3, 0, J.hS + 0.9, z);
    if (!atas) {
      // Papan garis tunggu dan garis naik tertanam di salju.
      b.pakai('cat', 0xb3261e, { salju: 0.6 }).kotak(2.7, 0.05, 0.22, J.g, 0.0, -J.sMuat - 0.75);
      b.pakai('cat', 0x2466b0, { salju: 0.6 }).kotak(2.7, 0.05, 0.16, J.g, 0.0, 1.2);
    }
    b.oklusi({ voksel: 0.16, jauh: 2, kuat: 0.75, lantai: -0.2 });
  }
  return { padat: b, kaca };
}

export function stasiunTarik(atas, lod) {
  const J = JENIS.tarik, b = new Bentuk(), kaca = new Bentuk(), y = J.hS;
  b.pakai('beton', 0x8f918f, { salju: 0.6 }).kotak(1.5, 1.4, 2.4, 0, 0.1, -0.6, { t: 0.05 });
  b.pakai('baja', 0x6d7c86, { ...seng, salju: 0.4 });
  // Rangka A dengan kepala penegang.
  for (const x of [-0.45, 0.45]) { b.balok([x, 0.5, 0.35], [x * 0.5, y - 0.35, 0], 0.2, 0.24); b.balok([x, 0.5, -1.6], [x * 0.5, y - 0.35, -0.5], 0.16, 0.2); }
  b.balok([-0.4, 2.2, 0.2], [0.4, 2.2, 0.2], 0.12, 0.12);
  b.kotak(0.8, 0.3, 2.2, 0, y - 0.25, -0.4, { t: lod ? 0 : 0.03 });
  b.tabung([0, y - 0.2, 0], [0, y + 0.4, 0], 0.14, 0.14, 12);
  if (!atas) {
    b.pakai('cat', 0x93211e, { metal: 0.2, salju: 1 }).kotak(1.5, 0.95, 2.1, 0, y + 0.75, -0.3, { t: 0.08 });
    b.pakai('cat', 0x25282b, { salju: 0 }).kotak(1.52, 0.3, 0.7, 0, y + 0.8, -0.3);
    b.pakai('salju', 0xe9eef5, { salju: 0.4 });
    selimut(b, -0.8, 0.8, -1.4, 0.8, () => y + 1.21, 0.3, 10, 10, 8);
  }
  if (lod === 2) return b;
  posOperator(b, kaca, atas ? -4.6 : 4.9, atas ? -7 : -1.2, atas ? PI / 2 : -PI / 2, lod);
  if (!atas) { gerbangAntre(b, J, lod); bangku(b, 4.9, 1.8, 0); }
  if (lod === 0) {
    // Tangga dan lampu peringatan.
    b.pakai('baja', SENG, seng);
    for (const x of [-0.16, 0.16]) b.tabung([x, 0.6, 0.62], [x, y, 0.3], 0.02, 0.02, 6);
    for (let i = 1; i < 14; i++) b.tabung([-0.16, 0.6 + i * 0.3, 0.62 - i * 0.0228], [0.16, 0.6 + i * 0.3, 0.62 - i * 0.0228], 0.012, 0.012, 5);
    b.oklusi({ voksel: 0.1, jauh: 1.4, kuat: 0.7, lantai: -0.2 });
  }
  return { padat: b, kaca };
}

// Cahaya di dalam balai: bagian langit dan salju yang terlihat dari tiap titik lewat kedua mulut dan dinding kaca, ditambah pantulan antardinding.
// Lintasan kabin menutup lantai di bawahnya. Titik di luar ruang tidak berubah.
function terangRuang(b, { x0, x1, z0, z1, atap, rel }) {
  const lubang = [];
  const petak = (n, m, titik, normal, luas, tembus) => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) lubang.push([...titik((i + 0.5) / n, (j + 0.5) / m), ...normal, (luas / (n * m)) * tembus, luas / (n * m)]); };
  for (const [z, s] of [[z0, 1], [z1, -1]]) petak(5, 3, (u, v) => [x0 + u * (x1 - x0), 5.15 * v, z], [0, 0, s], 5.15 * (x1 - x0), 1);
  petak(10, 3, (u, v) => [x1, 1.05 + 5.7 * v, z0 + u * (z1 - z0)], [-1, 0, 0], 5.7 * (z1 - z0), 0.62);
  for (let k = 0; k < b.p.length / 3; k++) {
    const [x, y, z] = b.p.slice(k * 3, k * 3 + 3), [nx, ny, nz] = b.n.slice(k * 3, k * 3 + 3);
    if (Math.round(b.b[k * 4] * 255) % 64 >= NYALA || y > atap(x) + 0.02 || x > x1 + (nx > 0.5 ? 0.02 : 0.3) || x < x0 - (nx < -0.5 ? 0.02 : 0.3) || z < z0 - 0.1 || z > z1 + 0.1) continue;
    let E = 0;
    for (const [ax, ay, az, mx, my, mz, A, luas] of lubang) {
      const dx = ax - x, dy = ay - y, dz = az - z, r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2) || 1e-3;
      E += (Math.max(0, (dx * nx + dy * ny + dz * nz) / r) * Math.max(0, -(dx * mx + dy * my + dz * mz) / r) * A) / (PI * r2 + luas);
    }
    const kolong = ny > 0.9 && y < 0.1 ? 1 - 0.45 * Math.exp(-(((Math.abs(x) - rel) / 0.95) ** 4)) * Math.min(1, Math.max(0, (z + 25) / 3)) * (z < 3 ? 1 : 0) : 1;
    b.w[k * 4 + 3] *= Math.min(1, 0.14 + 1.05 * E) * kolong;
  }
}

// Balai gondola: rangka kayu lapis, dinding kaca di sisi peron, atap miring bersalju, mesin tergantung di dalam.
export function stasiunGondola(atas, lod) {
  const J = JENIS.gondola, b = new Bentuk(), kaca = new Bentuk(), pj = 23;
  const x0 = -6.1, x1 = 8.7, z0 = -23.5, z1 = 8.2, atapDi = (x) => 6.5 + ((x - x0) / (x1 - x0)) * 1.5;
  const nk = 7, kolom = Array.from({ length: nk }, (_, i) => z0 + 0.4 + (i * (z1 - z0 - 0.8)) / (nk - 1));
  b.pakai('beton', 0x77797a, { salju: 0.25 });
  // Lantai berpetak rapat supaya bayangan pertemuan di kaki dinding dan tiang terbaca; digambar sebelum balok fondasi agar pikselnya tak dihitung dua kali.
  const lx = lod ? [x0 - 0.3, -4.2, -2.4, 0, 2.4, 4.2, x1 - 0.8, x1 + 0.3] : [x0 - 0.3, x0 + 0.25, x0 + 0.6, x0 + 1.1, -4.2, -3.3, -2.4, -1.4, -0.6, 0, 0.6, 1.4, 2.4, 3.3, 4.2, 5.4, x1 - 1.6, x1 - 0.8, x1 - 0.3, x1 + 0.3];
  const di = (t, f) => { const g = f * (t.length - 1), i = Math.min(t.length - 2, Math.floor(g)); return t[i] + (t[i + 1] - t[i]) * (g - i); };
  b.permukaan((u, v) => [di(lx, u), 0.015, z1 - 0.75 + v * (z0 - z1 + 1.5)], lx.length - 1, [30, 10, 5][lod]);
  b.kotak(x1 - x0 + 0.6, 1.2, z1 - z0 - 1.5, (x0 + x1) / 2, -0.6, (z0 + z1) / 2);
  // Dinding kiri: soket batu, papan kayu, jendela pita.
  b.pakai('batu', 0x80796f, { salju: 0.4 }).kotak(0.45, 1.7, z1 - z0 - 0.4, x0, 0.6, (z0 + z1) / 2, { bagi: lod ? 0 : 1 });
  b.pakai('papan', 0x7b5230, { salju: 0.2 }).kotak(0.26, 1.35, z1 - z0 - 0.4, x0, 2.1, (z0 + z1) / 2, { bagi: lod ? 0 : 1 }).kotak(0.26, 2.0, z1 - z0 - 0.4, x0, 5.4, (z0 + z1) / 2, { bagi: lod ? 0 : 1 });
  galeriMesin(b, kaca, x0, kolom, lod);
  b.pakai('batu', 0x80796f, { salju: 0.4 }).kotak(0.45, 1.3, z1 - z0 - 0.4, x1, 0.4, (z0 + z1) / 2, { bagi: lod ? 0 : 1 });
  // Kolom dan gelagar kayu lapis.
  b.pakai('balok', 0x8a6238, { salju: 0.2 });
  for (const z of kolom) {
    b.kotak(0.3, 6.4, 0.42, x0 + 0.05, 3.1, z, { bagi: lod ? 0 : 2 }).kotak(0.3, 7.6, 0.42, x1 - 0.05, 3.9, z, { bagi: lod ? 0 : 2 });
    b.balok([x0 - 0.9, atapDi(x0 - 0.9) - 0.32, z], [x1 + 1.3, atapDi(x1 + 1.3) - 0.32, z], 0.26, 0.62, { bagi: lod ? 0 : 2.8 });
    if (lod === 0) { b.balok([x1 - 0.1, 5.4, z], [x1 - 2.0, atapDi(x1 - 2) - 0.6, z], 0.18, 0.2); b.balok([x0 + 0.1, 4.6, z], [x0 + 1.7, atapDi(x0 + 1.7) - 0.6, z], 0.18, 0.2); }
  }
  // Atap.
  const at = (dy) => [[x0 - 1.2, atapDi(x0 - 1.2) + dy], [x1 + 1.6, atapDi(x1 + 1.6) + dy]];
  const [a, c] = at(0), [a2, c2] = at(0.22);
  const [r0, r1] = at(-0.006);
  b.pakai('papan', 0x6a4729, { salju: 0 }).muka([r0[0], r0[1], z0 - 1.4], [r1[0], r1[1], z0 - 1.4], [r1[0], r1[1], z1 + 1.8], [r0[0], r0[1], z1 + 1.8], [10, 6, 3][lod], [18, 8, 4][lod]);
  b.pakai('papan', 0x6a4729, { salju: 0.6 }).ekstrusi([a, c, c2, a2], z0 - 1.4, z1 + 1.8);
  b.pakai('cat', 0x2f3337, { metal: 0.4, salju: 0.8 });
  b.kotak(0.07, 0.4, z1 - z0 + 3.3, x1 + 1.63, atapDi(x1 + 1.6) + 0.1, (z0 + z1) / 2 + 0.2).kotak(0.07, 0.4, z1 - z0 + 3.3, x0 - 1.23, atapDi(x0 - 1.2) + 0.1, (z0 + z1) / 2 + 0.2);
  for (const z of [z0 - 1.42, z1 + 1.82]) b.balok([x0 - 1.2, atapDi(x0 - 1.2) + 0.1, z], [x1 + 1.6, atapDi(x1 + 1.6) + 0.1, z], 0.07, 0.42);
  b.pakai('salju', 0xe9eef5, { salju: 0.4 });
  selimut(b, x0 - 1.15, x1 + 1.55, z0 - 1.35, z1 + 1.75, (x) => atapDi(x) + 0.23, 0.62, [30, 14, 6][lod], [44, 18, 6][lod], 11);
  // Palang muka tempat papan nama.
  for (const z of [z1 + 0.35, z0 - 0.3]) b.pakai('papan', 0x7b5230, { salju: 0.2 }).ekstrusi([[x0, 5.15], [x1, 5.15], [x1, atapDi(x1)], [x0, atapDi(x0)]], z - 0.09, z + 0.09);
  // Dinding kaca peron.
  kaca.pakai('cat', 0x33424a, { alfa: 0.32 }).kotak(0.04, 5.6, z1 - z0 - 0.8, x1, 3.9, (z0 + z1) / 2);
  if (lod < 2) {
    b.pakai('cat', 0x2b2f33, { metal: 0.5, salju: 0.2 });
    for (let i = 0; i < 25; i++) b.kotak(0.09, 5.6, 0.05, x1, 3.9, z0 + 0.6 + (i * (z1 - z0 - 1.2)) / 24);
    for (const y of [1.1, 3.0, 4.9, 6.75]) b.kotak(0.09, 0.06, z1 - z0 - 0.8, x1, y, (z0 + z1) / 2);
  }
  // Mesin: kotak panjang gelap di bawah atap, rel, ban.
  b.pakai('cat', 0x9aa0a4, { metal: 0.3, salju: 0 }).kotak(J.g * 2 + 1.4, 0.75, pj + 1.5, 0, J.hS + 0.85, -pj / 2 + 0.2, { t: lod ? 0 : 0.12, bagi: lod ? 0 : 2 });
  b.bubut([[0.01, J.hS + 0.48], [J.g + 0.7, J.hS + 0.48], [J.g + 0.7, J.hS + 1.22], [0.01, J.hS + 1.22]], 28, { dari: PI, sampai: PI * 2 });
  if (lod < 2) {
    b.pakai('cat', 0x93211e, { kasar: 0.8, salju: 0 }).kotak(J.g * 2 + 1.43, 0.12, pj + 1.52, 0, J.hS + 0.72, -pj / 2 + 0.2);
    rodaBan(b, J, pj - 0.6, J.hS, lod === 0);
    for (const z of [-3, -11.5, -20]) b.pakai('baja', SENG, { ...seng, salju: 0 }).kotak(0.55, J.hS + 0.6, 0.7, 0, (J.hS + 0.6) / 2, z, { t: 0.04, bagi: lod ? 0 : 1.2 });
  }
  if (lod === 0) {
    b.pakai('cat', 0xfff1d6, { bendera: NYALA, metal: 0.6, salju: 0 });
    for (const z of kolom.slice(0, -1)) { b.kotak(0.12, 0.05, 1.6, 5.4, 6.2, z + 2.3); b.kotak(0.12, 0.05, 1.6, -4.6, 5.5, z + 2.3); }
    // Garis kuning peron (berhenti sebelum salju yang masuk di mulut balai) dan pagar pemisah.
    b.pakai('cat', 0xd8a21a, { salju: 0.1 }).kotak(0.1, 0.012, 14, J.g + 1.35, 0.022, -11);
    if (!atas) {
      pagarAntre(b, J, 0.2);
      bangku(b, x1 - 0.7, -9, PI / 2); bangku(b, x1 - 0.7, -14, PI / 2);
    } else bangku(b, x1 - 0.7, -7, PI / 2);
    bilikKendali(b, kaca, 6.1);
    b.oklusi({ voksel: 0.22, jauh: 2.6, kuat: 0.8, lantai: -0.1 });
  }
  terangRuang(b, { x0, x1, z0, z1, atap: atapDi, rel: J.g });
  if (atas) { b.cermin(); kaca.cermin(); }
  return { padat: b, kaca };
}
