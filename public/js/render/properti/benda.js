// Benda kecil dan mesin resor. y=0 permukaan salju, depan benda ke -Z kecuali disebut lain.
import { LEBAR_KAIN } from '../../balap/senggol.js';
import { derau } from '../../fisika/mat.js';
import { Bentuk } from './bentuk.js';
import { NYALA, WARNA_INSTANCE } from './bahan.js';
import { bangku, mejaPiknik, rakSki, selimut } from './bangunan.js';

const SENG = 0xa9adb0, seng = { metal: 0.7, salju: 0.5 }, PI = Math.PI;
const satu = (kerja, oklusi = null) => (lod = 0) => { const b = new Bentuk(); kerja(b, lod); if (oklusi && lod === 0) b.oklusi(oklusi); return b; };

// --- tiang tepi jalur --- warna dari instance; ujung atas oranye di sisi kanan jalur.
export const tiangTepi = satu((b, lod) => {
  const s = lod === 0 ? 10 : lod === 1 ? 6 : 3;
  b.pakai('cat', 0xffffff, { bendera: WARNA_INSTANCE, kasar: 1.2, salju: 0.6 }).tabung([0, -0.6, 0], [0, 1.95, 0], 0.024, 0.022, s, lod ? 0 : 1);
  b.pakai('cat', 0xf0f1f0, { salju: 0.5 }).tabung([0, 1.38, 0], [0, 1.5, 0], 0.026, 0.026, s, 0);
});
export const ujungOranye = satu((b, lod) => b.pakai('cat', 0xf06a12, { kasar: 1.2, salju: 0.6 }).tabung([0, 1.62, 0], [0, 1.96, 0], 0.028, 0.028, lod === 0 ? 10 : 4, 1));
// Pelat bundar tempat cakram nomor (mukanya di +Z).
const JARI_CAKRAM = 0.24;
export const pelatCakram = satu((b, lod) => {
  b.pakai('cat', 0xffffff, { bendera: WARNA_INSTANCE, kasar: 1.1, salju: 0.6 });
  b.dalam(() => b.bubut([[0.001, -0.012], [JARI_CAKRAM + 0.012, -0.012], [JARI_CAKRAM + 0.012, 0.012], [0.001, 0.012]], lod ? 10 : 24), { y: 1.72, z: 0.036, rx: PI / 2 });
});

// --- papan --- badan papan n baris; tulisan ditempel terpisah.
export const PAPAN = { w: 1.9, h: 0.44, y: 2.55, jarak: 0.5 };
export const badanPapan = (n) => satu((b, lod) => {
  const { w, h, y, jarak } = PAPAN, y0 = y - (n - 1) * jarak;
  b.pakai('balok', 0x6b4a2e, { salju: 0.6 });
  for (const x of [-0.62, 0.62]) b.tabung([x, -0.8, 0.06], [x, y + 0.42, 0.06], 0.06, 0.055, lod ? 5 : 12);
  for (let i = 0; i < n; i++) {
    b.pakai('cat', 0x6c7074, { metal: 0.4, salju: 0.8 }).kotak(w + 0.03, h + 0.03, 0.03, 0, y0 + i * jarak, -0.02, { t: lod ? 0 : 0.008 });
    if (lod === 0) { b.pakai('salju', 0xe9eef5, { salju: 0.3 }).dalam(() => b.permukaan((u, v) => [(u - 0.5) * (w + 0.02), (0.055 + 0.03 * derau(u * 6 + i * 9, 3)) * Math.sin(v * PI) ** 0.6, 0.032 * Math.cos(v * PI)], 10, 5), { y: y0 + i * jarak + h / 2 + 0.012, z: -0.02 }); }
  }
});
export const papanPeta = satu((b, lod) => {
  b.pakai('balok', 0x6b4a2e, { salju: 0.6 });
  for (const x of [-1.75, 1.75]) b.kotak(0.18, 3.8, 0.18, x, 1.1, 0);
  b.kotak(3.7, 0.14, 0.12, 0, 0.75, 0).kotak(3.7, 0.14, 0.12, 0, 2.95, 0);
  b.pakai('papan', 0x5a3c25, { salju: 0.1 }).kotak(3.4, 2.15, 0.06, 0, 1.85, 0.02);
  b.pakai('papan', 0x4c3320, { salju: 0.6 });
  for (const s of [-1, 1]) b.balok([0, 3.42, s * 0.02], [0, 3.05, s * 0.62], 4.3, 0.06);
  b.pakai('salju', 0xe9eef5, { salju: 0.3 });
  selimut(b, -2.15, 2.15, -0.62, 0.62, (x, z) => 3.46 - Math.sqrt(z * z + 0.02) * 0.6, 0.24, lod ? 10 : 24, lod ? 10 : 14, 6);
}, { voksel: 0.09, jauh: 0.9, kuat: 0.7, lantai: 0 });

// Papan bundar bernomor pada tiang kayu di tepi jalur (muka di +Z), dan spanduk kain peringatan di antara dua tongkat (muka di -Z).
export const BUNDAR = { r: 0.29, y: 2.42 };
export const papanBundar = satu((b, lod) => {
  b.pakai('balok', 0x5b4332, { salju: 0.5 }).tabung([0, -0.7, 0], [0, 2.68, 0], 0.042, 0.036, lod ? 5 : 10);
  b.pakai('cat', 0xffffff, { bendera: WARNA_INSTANCE, kasar: 1.1, salju: 0.6 });
  b.dalam(() => b.bubut([[0.001, -0.012], [BUNDAR.r + 0.014, -0.012], [BUNDAR.r + 0.014, 0.012], [0.001, 0.012]], lod ? 10 : 28), { y: BUNDAR.y, z: 0.055, rx: PI / 2 });
});
export const SPANDUK_AWAS = { w: 1.5, h: 0.74, y: 1.12 };
const JINGGA = 0xff4a12;
export const spandukAwas = satu((b, lod) => {
  const { w, h, y } = SPANDUK_AWAS;
  b.pakai('cat', 0x2f3236, { salju: 0.3 });
  for (const s of [-1, 1]) b.tabung([s * (w / 2 + 0.03), -0.5, 0], [s * (w / 2 + 0.05), y + h / 2 + 0.12, 0], 0.017, 0.015, lod ? 4 : 8);
  b.pakai('jok', JINGGA, { salju: 0.15, kasar: 1.2 });
  for (const balik of [false, true]) b.permukaan((u, v) => [(u - 0.5) * w, y + (v - 0.5) * h - 0.05 * Math.sin(u * PI) * v, 0.012 * Math.sin(u * 17 + v * 4)], lod ? 2 : 18, lod ? 1 : 6, { balik });
});

// Bendera bulu: tiang lentur melengkung di puncak, kain sepanjang tiang berwarna dari instance.
export const umbul = satu((b, lod) => {
  const T = 3.9, L = 0.68, lengkung = (v) => 0.6 * Math.max(0, (v - 0.7) / 0.3) ** 2.2, n = lod ? 12 : 26, m = lod ? 10 : 18;
  b.pakai('cat', 0x2f3236, { salju: 0.2 }).pipa(Array.from({ length: m + 1 }, (_, i) => [lengkung(i / m), -0.5 + ((T + 0.5) * i) / m, 0]), 0.017, { sisi: lod ? 4 : 7, lengkung: 0 });
  b.pakai('jok', 0xffffff, { bendera: WARNA_INSTANCE, kasar: 1.2, salju: 0 });
  // Tepi kibar lurus tegak; di puncak bertemu lengkung tiang, di bawah terpotong miring.
  for (const balik of [false, true]) b.permukaan((u, v) => {
    const t = 0.2 + 0.79 * v, x0 = lengkung((t * T + 0.5) / (T + 0.5)) + 0.015;
    return [x0 + u * Math.max(0.01, L - x0), t * T + 0.16 * u * (1 - v) ** 3, 0.035 * u * Math.sin(v * 7 + u * 2.5)];
  }, lod ? 3 : 7, n, { balik });
});

// Papan tegak kecil bertiang satu (awas, pelan).
export const tiangAwas = satu((b, lod) => {
  b.pakai('baja', SENG, seng).tabung([0, -0.6, 0.02], [0, 2.25, 0.02], 0.026, 0.026, lod ? 5 : 10);
  b.pakai('cat', 0x7b7f82, { metal: 0.4, salju: 0.7 }).kotak(0.64, 0.78, 0.018, 0, 1.85, -0.012, { t: 0.005 });
});

// --- jaring --- satu ruas 2,5 m sepanjang +X; anyaman terpisah di bahan jaring.
export const tiangJaring = satu((b, lod) => {
  b.pakai('cat', 0xffffff, { bendera: WARNA_INSTANCE, kasar: 1.2, salju: 0.6 }).pipa([[0, -0.5, 0], [0, 0.8, 0], [0.02, 1.75, 0.10]], 0.021, { sisi: lod ? 4 : 8, lengkung: lod ? 0 : 0.6, ruas: 4 });
});
export const pagarSalju = satu((b, lod) => {
  b.pakai('balok', 0x7a6a58, { salju: 0.5 });
  for (const x of [0, 2.5]) { b.balok([x, -0.5, 0], [x, 1.55, 0], 0.09, 0.09); if (!lod) b.balok([x, 0.0, 0.75], [x, 1.15, 0.04], 0.07, 0.07); }
  for (let i = 0; i < 6; i++) b.kotak(2.62, 0.13, 0.026, 1.25, 0.2 + i * 0.235, 0.06 + 0.004 * (i % 3), { acak: i });
});

// --- perlombaan ---
export const tiangSlalom = satu((b, lod) => {
  b.pakai('cat', 0x33363a, { salju: 0.1 }).tabung([0, -0.25, 0], [0, 0.07, 0], 0.017, 0.017, lod ? 4 : 8);
  b.pakai('cat', 0xffffff, { bendera: WARNA_INSTANCE, kasar: 0.9, salju: 0.2 }).tabung([0, 0.06, 0], [0, 1.8, 0], 0.0145, 0.0145, lod ? 5 : 10);
});
// Kain gerbang raksasa 0,75 x 0,5 m di antara dua tiang; tepi atas terikat, bawah menggelembung.
export const kainGerbang = satu((b, lod) => {
  const f = (u, v) => { const k = v - 0.5; return [(u - 0.5) * (LEBAR_KAIN - 0.05), 1.0 + v * 0.52 + 0.03 * Math.sin(u * PI) * (k > 0 ? -1 : 1), 0.035 * Math.sin(u * PI) * Math.sin(v * PI) + 0.006 * Math.sin(u * 19 + v * 5)]; };
  const n = lod ? 2 : 10, m = lod ? 1 : 5;
  for (const balik of [false, true]) {
    b.pakai('jok', 0xffffff, { bendera: WARNA_INSTANCE, kasar: 1.2, salju: 0.1 }).permukaan(f, n, m, { balik });
    if (!lod) b.pakai('jok', 0xe9e9e6, { salju: 0.1, kasar: 1.2 }).permukaan((u, v) => { const q = f(u, 0.42 + v * 0.16); return [q[0], q[1], q[2] + (balik ? -0.003 : 0.003)]; }, n, 1, { balik });
  }
});
// Gawang start/finis; asal di tengah, membentang di sumbu X selebar L.
// kaki: tinggi salju di kaki kiri dan kanan terhadap asal.
export const gawang = (L, tinggi = 4.2, pondok = false, kaki = [0, 0], naik = 0) => satu((b, lod) => {
  b.pakai('baja', 0x8d9195, { ...seng, salju: 0.8 });
  for (const [x, dasar] of [[-L / 2, kaki[0]], [L / 2, kaki[1]]]) {
    for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [0.18, 0.18], [-0.18, 0.18]]) b.tabung([x + dx, dasar - 0.5, dz], [x + dx, tinggi + 0.4, dz], 0.025, 0.025, lod ? 4 : 6);
    if (!lod) for (let y = dasar; y < tinggi; y += 0.45) for (const [p, q] of [[[-0.18, -0.18], [0.18, -0.18]], [[0.18, -0.18], [0.18, 0.18]], [[0.18, 0.18], [-0.18, 0.18]], [[-0.18, 0.18], [-0.18, -0.18]]]) b.tabung([x + p[0], y, p[1]], [x + q[0], y + 0.45, q[1]], 0.012, 0.012, 4, 0);
    b.pakai('jok', 0x1c4f94, { salju: 0.7 }).kotak(0.62, 2.0, 0.62, x, dasar + 0.9, 0, { t: 0.08 });
    b.pakai('baja', 0x8d9195, { ...seng, salju: 0.8 });
  }
  for (const y of [tinggi - 0.75, tinggi + 0.35]) for (const z of [-0.14, 0.14]) b.tabung([-L / 2, y, z], [L / 2, y, z], 0.025, 0.025, lod ? 4 : 6);
  b.pakai('jok', 0x93211e, { salju: 0.3 }).kotak(L - 0.5, 1.0, 0.04, 0, tinggi - 0.2, -0.17).kotak(L - 0.5, 1.0, 0.04, 0, tinggi - 0.2, 0.17);
  if (pondok) {
    // Rumah start: panggung kayu dan atap yang menanjak ke belakang mengikuti tanah (naik = kenaikan tanah 4 m di belakang gawang).
    const lereng = (0.65 * naik) / 3.7, atap = (z) => 2.35 + 0.35 * naik + lereng * (z - 0.25);
    b.pakai('papan', 0x6e4627, { salju: 0.4 }).kotak(3.4, 0.5, 3.2, 0, -0.18, 2.1);
    for (const x of [-1.6, 1.6]) b.dalam(() => b.ekstrusi([[0.6, 0.05], [3.6, 0.05], [3.6, atap(3.6)], [0.6, atap(0.6)]], -0.06, 0.06), { x, ry: -PI / 2 });
    b.dalam(() => {
      b.kotak(3.8, 0.1, 3.7, 0, 0, 0);
      b.pakai('salju', 0xe9eef5, { salju: 0.3 }); selimut(b, -1.95, 1.95, -1.9, 1.88, () => 0.06, 0.4, 14, 14, 4);
    }, { y: atap(2.1), z: 2.1, rx: -Math.atan(lereng) });
  }
});

// --- taman --- rail/box: asal di ujung awal, memanjang ke -Z, permukaan atas di y = tinggi(s) dari data.
export function fiturTaman(o, atasDi, tanahDi, lod) {
  const b = new Bentuk(), L = o.panjang ?? 6, n = Math.max(2, Math.ceil(L / 1.5)), w = o.lebar ?? (o.jenis === 'box' ? 0.6 : 0.12);
  const titik = (x, dy) => Array.from({ length: n + 1 }, (_, i) => [x, atasDi((i / n) * L) + dy, (-i / n) * L]);
  if (o.jenis === 'box') {
    const warna = [0x2a62a8, 0xc4231f, 0xe0a81a][Math.abs(Math.round(o.x)) % 3];
    for (let i = 0; i < n; i++) {
      const s = (i / n) * L, s2 = ((i + 1) / n) * L, y = atasDi(s), y2 = atasDi(s2), z = -s, z2 = -s2, h = w / 2;
      b.pakai('cat', 0xe9ebea, { kasar: 0.7, salju: 0.12 }).muka([-h, y, z], [h, y, z], [h, y2, z2], [-h, y2, z2], 1, 1, 0, s);
      b.pakai('papan', warna, { salju: 0.35, ubin: 0.8 });
      const t = tanahDi(s) - 0.4, t2 = tanahDi(s2) - 0.4;
      b.muka([h - 0.02, t, z], [h - 0.02, t2, z2], [h - 0.02, y2 - 0.02, z2], [h - 0.02, y - 0.02, z]); b.muka([-h + 0.02, t2, z2], [-h + 0.02, t, z], [-h + 0.02, y - 0.02, z], [-h + 0.02, y2 - 0.02, z2]);
    }
    b.muka([-w / 2, tanahDi(0) - 0.4, 0], [w / 2, tanahDi(0) - 0.4, 0], [w / 2, atasDi(0) - 0.02, 0], [-w / 2, atasDi(0) - 0.02, 0]);
    b.muka([w / 2, tanahDi(L) - 0.4, -L], [-w / 2, tanahDi(L) - 0.4, -L], [-w / 2, atasDi(L) - 0.02, -L], [w / 2, atasDi(L) - 0.02, -L]);
    b.pakai('baja', 0xc5c9cc, { metal: 0.9, kasar: 0.55, salju: 0.05 });
    for (const s of [-1, 1]) b.pipa(titik(s * w / 2, -0.022), 0.024, { sisi: lod ? 4 : 8 });
  } else {
    b.pakai('cat', 0xc4231f, { metal: 0.5, kasar: 0.55, salju: 0.08 });
    const r = 0.055, ganda = w > 0.2;
    for (const x of ganda ? [-w / 2 + r, w / 2 - r] : [0]) b.pipa([[x, tanahDi(0) - 0.3, 0.02], [x, atasDi(0) - r, -0.05], ...titik(x, -r).slice(1, -1), [x, atasDi(L) - r, -L + 0.05], [x, tanahDi(L) - 0.3, -L - 0.02]], r, { sisi: lod ? 6 : 14, lengkung: 0.12, ruas: 4 });
    b.pakai('cat', 0x2d3034, { metal: 0.4, salju: 0.4 });
    const m = Math.max(2, Math.round(L / 2.4));
    for (let i = 0; i <= m; i++) { const s = 0.4 + ((L - 0.8) * i) / m, y = tanahDi(s); b.tabung([0, y - 0.3, -s], [0, atasDi(s) - r, -s], 0.035, 0.035, lod ? 4 : 8, 0); if (!lod) b.kotak(0.55, 0.05, 0.12, 0, y + 0.02, -s); }
  }
  return b;
}

// --- mesin salju ---
export const mesinSalju = satu((b, lod) => {
  const s = lod ? 10 : 28;
  b.pakai('cat', 0x2f3337, { metal: 0.5, salju: 0.7 });
  // Kereta berkaki tiga dengan garpu putar.
  b.pipa([[-0.95, 0.12, 0.75], [0, 0.42, 0.1], [0.95, 0.12, 0.75]], 0.045, { sisi: 6 }); b.balok([0, 0.42, 0.1], [0, 0.2, -1.1], 0.09, 0.09);
  for (const [x, z] of [[-0.95, 0.75], [0.95, 0.75], [0, -1.1]]) b.pakai('jok', 0x17181a, { salju: 0.6 }).tabung([x - 0.09, 0.2, z], [x + 0.09, 0.2, z], 0.28, 0.28, lod ? 8 : 16);
  b.pakai('cat', 0x2f3337, { metal: 0.5, salju: 0.6 }).tabung([0, 0.4, 0.05], [0, 0.95, 0.05], 0.1, 0.1, 10);
  for (const x of [-0.62, 0.62]) b.balok([x, 0.95, 0.05], [x, 1.7, 0.05], 0.06, 0.16);
  b.kotak(1.3, 0.1, 0.18, 0, 0.95, 0.05);
  b.pakai('cat', 0x24272a, { salju: 0.5 }).kotak(0.5, 0.75, 0.32, 0.55, 0.85, 0.62, { t: 0.02 });
  b.dalam(() => {
    const lp = (r, a) => [r, a];
    b.pakai('cat', 0xe0a81a, { kasar: 1, salju: 0.9 }).bubut([lp(0.56, -0.62), lp(0.6, -0.56), lp(0.58, -0.1), lp(0.5, 0.52), lp(0.49, 0.6)], s, { tajam: false });
    b.pakai('cat', 0x1c1e20, { salju: 0 }).bubut([lp(0.44, 0.6), lp(0.45, 0.2), lp(0.5, -0.4), lp(0.55, -0.62)], s, { tajam: false });
    b.pakai('cat', 0x2c2f32, { metal: 0.5, salju: 0.3 });
    // Cincin nosel di muka, kisi masuk udara di belakang, motor tengah.
    b.bubut([lp(0.44, 0.6), lp(0.55, 0.6), lp(0.55, 0.7), lp(0.44, 0.7), lp(0.44, 0.6)], s);
    b.tabung([0, -0.3, 0], [0, 0.45, 0], 0.17, 0.15, lod ? 8 : 16);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; b.balok([Math.cos(a) * 0.15, -0.1, Math.sin(a) * 0.15], [Math.cos(a) * 0.5, 0.0, Math.sin(a) * 0.5], 0.03, 0.12); }
    if (!lod) {
      b.pakai('baja', SENG, seng);
      for (const r of [0.2, 0.33, 0.46, 0.57]) b.bubut([[r - 0.006, -0.64], [r + 0.006, -0.64], [r + 0.006, -0.625], [r - 0.006, -0.625], [r - 0.006, -0.64]], 24);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; b.tabung([0, -0.635, 0], [Math.cos(a) * 0.57, -0.635, Math.sin(a) * 0.57], 0.005, 0.005, 3, 0); }
      for (let i = 0; i < 30; i++) { const a = (i / 30) * PI * 2; b.tabung([Math.cos(a) * 0.5, 0.69, Math.sin(a) * 0.5], [Math.cos(a) * 0.49, 0.73, Math.sin(a) * 0.49], 0.012, 0.008, 5); }
    }
  }, { y: 1.7, z: 0.05, rx: -PI / 2 + 0.42 });
  if (!lod) b.pakai('jok', 0x8f2320, { salju: 0.6 }).pipa([[0.4, 0.5, 0.7], [0.7, 0.08, 1.3], [1.6, 0.05, 1.9], [2.2, 0.04, 3.1], [1.4, 0.03, 4.4]], 0.045, { sisi: 7, lengkung: 0.5, ruas: 5 });
}, { voksel: 0.07, jauh: 0.8, kuat: 0.75, lantai: 0 });
// Derau halus dua dimensi 0..1 dari dua derau satu dimensi yang bersilang.
const bukit = (x, z, benih) => 0.5 + 0.25 * (derau(x * 0.8 + z * 0.6, benih) + derau(z * 0.8 - x * 0.6, benih + 1));
// Gundukan salju tak rata di kaki benda; tepinya masuk ke bawah tanah agar menyatu di lereng.
const gundukan = (b, jari, tinggi, benih, nu = 24, nv = 7) => b.pakai('salju', 0xe9eef5, { salju: 0.4 }).permukaan((u, v) => {
  const a = u * PI * 2, r = (0.04 + 0.96 * v) * jari, x = r * Math.cos(a), z = -r * Math.sin(a), k = 0.65 + 0.7 * bukit(x * 1.6, z * 1.6, benih);
  return [x * k, (tinggi + 0.4) * (0.5 + 0.5 * Math.cos(v * PI)) * (0.75 + 0.5 * bukit(x * 2.4, z * 2.4, benih + 4)) - 0.4, z * k];
}, nu, nv, { balik: true });
// Tombak salju: tiang engsel berbantalan, pipa miring tinggi dengan selang, kotak hidran di kakinya.
export const tombakSalju = satu((b, lod) => {
  const s = lod ? 5 : 12, pada = (y, x = 0, d = 0) => [x, y, 0.15 - (y - 1.2) * 0.306 + d];
  b.pakai('baja', SENG, seng).tabung([0, -0.5, 0], [0, 2.25, 0], 0.09, 0.09, s).tabung(pada(1.75), pada(5.2), 0.058, 0.052, s).tabung(pada(5.2), pada(9.2), 0.036, 0.03, s);
  b.pakai('cat', 0x25282b, { metal: 0.3, salju: 0.4 }).tabung(pada(9.12), pada(9.42), 0.07, 0.07, s);
  if (lod) {
    b.pakai('cat', 0x2f5f94, { kasar: 1, salju: 0.8 }).kotak(0.5, 1.0, 0.36, 0.62, 0.4, 0.45);
    b.pakai('jok', 0xc97a1c, { salju: 0.6 }).tabung([0, 0, 0], [0, 1.72, 0], 0.25, 0.25, 7);
    gundukan(b, 1.4, 0.36, 3, 8, 3);
    return;
  }
  // Bantalan: busa berlapis terpal, terjepit tiga tali, tertutup di atas.
  b.pakai('jok', 0xc97a1c, { salju: 0.6 }).bubut([[0.2, -0.1], [0.265, 0.05], [0.275, 0.25], [0.245, 0.4], [0.272, 0.55], [0.275, 0.75], [0.245, 0.9], [0.272, 1.05], [0.275, 1.25], [0.245, 1.4], [0.268, 1.52], [0.25, 1.68], [0.1, 1.74]], 20, { tajam: false });
  b.pakai('jok', 0x23262a, { salju: 0.3 });
  for (const y of [0.4, 0.9, 1.4]) { b.bubut([[0.244, y - 0.028], [0.257, y - 0.024], [0.257, y + 0.024], [0.244, y + 0.028]], 20); b.kotak(0.07, 0.075, 0.03, 0.06, y, 0.262, { t: 0.01 }); }
  b.kotak(0.012, 1.5, 0.012, 0, 0.82, 0.268);
  // Engsel berpelat, klem, dan silinder pengangkat.
  b.pakai('cat', 0x3b4045, { metal: 0.5, salju: 0.6 }).bubut([[0.09, 1.78], [0.15, 1.78], [0.15, 1.83], [0.09, 1.83]], 16);
  for (const x of [-0.085, 0.085]) b.kotak(0.016, 0.46, 0.22, x, 2.08, 0, { t: 0.006 });
  b.tabung([-0.13, 2.1, -0.02], [0.13, 2.1, -0.02], 0.028, 0.028, 10);
  for (const y of [2.35, 3.1, 5.2, 7.1]) b.tabung(pada(y - 0.045), pada(y + 0.045), y > 5.3 ? 0.055 : 0.082, y > 5.3 ? 0.055 : 0.082, 12);
  b.tabung([0, 1.86, -0.16], [0, 2.45, -0.36], 0.04, 0.04, 10);
  b.pakai('baja', 0xc9cdd0, { metal: 0.9, kasar: 0.5, salju: 0.1 }).tabung([0, 2.45, -0.36], pada(3.1, 0, -0.07), 0.02, 0.02, 8);
  // Dua selang (air, udara) diikat di sisi pipa lalu turun ke kotak hidran.
  for (const [x, w, r] of [[0.075, 0x1c1e21, 0.024], [-0.07, 0x274e86, 0.017]]) b.pakai('jok', w, { salju: 0.4 }).pipa([pada(9.05, x * 0.6), pada(5.2, x), pada(2.6, x, 0.04), [x * 2.4, 1.9, 0.32], [0.3 + x, 1.25, 0.42], [0.56 + x, 0.95, 0.45]], r, { sisi: 7, lengkung: 0.4, ruas: 4 });
  // Kepala: badan bertingkat dengan dua baris nosel kuningan.
  b.pakai('cat', 0xb9bec2, { metal: 0.6, salju: 0.4 }).dalam(() => {
    b.bubut([[0.035, -0.1], [0.075, -0.06], [0.075, 0.06], [0.05, 0.09], [0.05, 0.15], [0.085, 0.18], [0.085, 0.29], [0.06, 0.34], [0.002, 0.36]], 16);
    b.pakai('baja', 0xb08a3e, { metal: 0.8, salju: 0.1 });
    for (const [y, n, r] of [[0.0, 6, 0.07], [0.235, 8, 0.08]]) for (let i = 0; i < n; i++) { const a = PI + ((i + 0.5) / n) * PI, c = Math.cos(a), t = Math.sin(a); b.tabung([c * r, y, t * r], [c * (r + 0.035), y + 0.012, t * (r + 0.035)], 0.014, 0.009, 6); }
  }, { y: 9.2, z: pada(9.2)[2], rx: -0.3 });
  // Kotak hidran: kaki, badan, tutup miring, pintu berengsel, gagang, pelat nomor.
  b.dalam(() => {
    b.pakai('cat', 0x3b4045, { metal: 0.4, salju: 0.5 }); for (const x of [-0.19, 0.19]) b.kotak(0.05, 0.7, 0.05, x, -0.1, 0);
    b.pakai('cat', 0x2f5f94, { kasar: 1, salju: 0.6 }).kotak(0.52, 0.78, 0.34, 0, 0.55, 0, { t: 0.02 });
    b.dalam(() => b.kotak(0.6, 0.035, 0.46, 0, 0, 0, { t: 0.012 }), { y: 0.985, z: 0.01, rx: 0.16 });
    b.kotak(0.44, 0.66, 0.02, 0, 0.55, 0.178, { t: 0.008 });
    b.pakai('cat', 0x22262a, { metal: 0.4, salju: 0.3 }).kotak(0.03, 0.13, 0.035, 0.16, 0.56, 0.2, { t: 0.008 });
    for (const y of [0.32, 0.78]) b.tabung([-0.226, y - 0.05, 0.186], [-0.226, y + 0.05, 0.186], 0.013, 0.013, 7);
    b.pakai('cat', 0xe6e8e8, { salju: 0.3 }).kotak(0.17, 0.11, 0.006, -0.05, 0.75, 0.191);
    b.pakai('cat', 0xd9b21c, { salju: 0.3 }).kotak(0.11, 0.1, 0.006, -0.05, 0.58, 0.191);
    b.pakai('salju', 0xe9eef5, { salju: 0.4 }).permukaan((u, v) => [(u - 0.5) * 0.6, 0.99 + 0.13 * (Math.max(0, 16 * u * (1 - u) * v * (1 - v))) ** 0.5 * (0.7 + 0.6 * bukit(u * 2.5, v * 2, 7)) - (v - 0.5) * 0.074, (v - 0.5) * 0.46], 18, 14, { balik: true });
  }, { x: 0.62, z: 0.45, ry: PI + 0.3 });
  gundukan(b, 1.4, 0.36, 3);
  b.dalam(() => gundukan(b, 0.95, 0.26, 9, 20, 6), { x: 0.66, z: 0.42 });
}, { voksel: 0.07, jauh: 0.6, kuat: 0.7, lantai: 0 });

// --- penggiling salju ---
export function groomer(lod = 0) {
  const b = new Bentuk(), kaca = new Bentuk(), merah = 0x9e1f1b, rinci = lod === 0;
  const P0 = [[2.35, 0.55], [2.0, 0.16], [-1.95, 0.12], [-2.4, 0.5], [-2.2, 0.96], [-1.0, 1.02], [1.2, 1.02], [2.2, 0.98]];
  const l = P0.map((p, i) => Math.hypot(P0[(i + 1) % 8][0] - p[0], P0[(i + 1) % 8][1] - p[1])), tot = l.reduce((a, c) => a + c, 0);
  const rantai = (t) => { let d = (t % 1) * tot, i = 0; while (i < 7 && d > l[i]) d -= l[i++]; const p = P0[i], q = P0[(i + 1) % 8], f = d / l[i]; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, Math.atan2(q[1] - p[1], q[0] - p[0])]; };
  for (const s of [-1, 1]) {
    const x = s * 1.45;
    b.pakai('jok', 0x1b1c1e, { salju: 0.5 });
    for (const dx of [-0.42, 0, 0.42]) b.pipa(Array.from({ length: 25 }, (_, i) => { const [z, y] = rantai(i / 24); return [x + dx, y, z]; }), 0.035, { sisi: 4, tutup: false });
    const n = rinci ? 48 : 18;
    b.pakai('baja', 0xa9adb0, { metal: 0.7, salju: 0.75 });
    for (let i = 0; i < n; i++) { const [z, y, a] = rantai(i / n); b.dalam(() => { b.kotak(1.2, 0.03, rinci ? 0.08 : 0.22, 0, 0, 0); if (rinci) b.kotak(1.14, 0.09, 0.02, 0, -0.055, 0); }, { x, y, z, rx: -a + PI }); }
    for (const z of [-1.6, -0.8, 0, 0.8, 1.6]) {
      b.pakai('jok', 0x202225, { salju: 0.4 }).tabung([x - 0.2, 0.54, z], [x + 0.2, 0.54, z], 0.36, 0.36, rinci ? 16 : 8);
      if (rinci) b.pakai('cat', 0x8c9094, { metal: 0.5, salju: 0.3 }).tabung([x + s * 0.19, 0.54, z], [x + s * 0.215, 0.54, z], 0.17, 0.17, 12);
    }
    // Pelindung rantai.
    b.pakai('cat', merah, { kasar: 0.75, salju: 1 }).kotak(1.22, 0.05, 2.5, x, 1.2, 0.1, { t: rinci ? 0.015 : 0 });
  }
  const zy = (poli, x0, x1, opsi) => b.dalam(() => b.ekstrusi(poli.map(([z, y]) => [z, y]), x0, x1, opsi), { ry: -PI / 2 });
  b.pakai('cat', 0x26292c, { salju: 0.3 }).kotak(1.7, 0.5, 4.4, 0, 0.75, 0, { t: rinci ? 0.04 : 0 });
  // Dengan ry=-90 sumbu X poligon menjadi +Z dunia, jadi depan (-Z) bernilai negatif.
  b.pakai('cat', merah, { kasar: 0.75, salju: 0.9 });
  zy([[-2.2, 0.95], [2.35, 0.95], [2.35, 1.2], [-2.2, 1.2]], -0.95, 0.95);
  b.pakai('cat', 0x3a3d40, { metal: 0.4, salju: 0.9 }).kotak(2.6, 0.1, 2.0, 0, 1.28, 1.35);
  // Kap mesin menurun ke belakang, berkisi di kedua sisi dan belakang.
  b.pakai('cat', merah, { kasar: 0.75, salju: 0.9 });
  zy([[0.28, 1.28], [1.3, 1.28], [1.3, 1.62], [1.12, 1.8], [0.28, 1.94]], -0.95, 0.95);
  if (rinci) {
    b.pakai('cat', 0x14161a, { salju: 0.1 });
    for (const s of [-1, 1]) b.kotak(0.012, 0.36, 0.7, s * 0.952, 1.53, 0.76);
    b.kotak(1.5, 0.26, 0.012, 0, 1.45, 1.302);
    b.pakai('cat', 0x3b3f44, { metal: 0.4, salju: 0.4 });
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) b.dalam(() => b.kotak(0.035, 0.008, 0.7), { x: s * 0.965, y: 1.38 + i * 0.05, z: 0.76, rz: -s * 0.6 });
    for (let i = 0; i < 5; i++) b.dalam(() => b.kotak(1.5, 0.008, 0.035), { y: 1.35 + i * 0.05, z: 1.315, rx: 0.6 });
    // Pagar dek, kotak alat, dan lampu kerja belakang.
    b.pakai('cat', 0x24272b, { metal: 0.4, salju: 0.6 });
    for (const y of [1.6, 1.86]) b.pipa([[-1.24, y, 1.42], [-1.24, y, 2.3], [1.24, y, 2.3], [1.24, y, 1.42]], 0.02, { sisi: 7, lengkung: 0.12, ruas: 3 });
    for (const x of [-1.24, 1.24]) for (const z of [1.42, 1.9]) b.tabung([x, 1.32, z], [x, 1.86, z], 0.02, 0.02, 7);
    for (const x of [-0.62, 0, 0.62]) b.tabung([x, 1.32, 2.3], [x, 1.86, 2.3], 0.02, 0.02, 7);
    b.kotak(0.9, 0.36, 0.45, -0.55, 1.5, 1.95, { t: 0.03 });
    b.pakai('jok', 0xc97a1c, { salju: 0.5 }).kotak(0.5, 0.2, 0.36, 0.5, 1.43, 1.9, { t: 0.07 });
  }
  // Kabin miring dengan kaca luas.
  b.pakai('cat', merah, { kasar: 0.75, salju: 0.9 });
  const bawah = [[-1.95, 1.2], [0.25, 1.2], [0.25, 1.75], [-1.85, 1.75]];
  zy(bawah, -1.05, 1.05);
  const Z0 = -1.85, Z1 = 0.25, Zt0 = -1.25, Zt1 = 0.12, y0 = 1.75, y1 = 2.85, xb = 1.05, xt = 0.86;
  b.pakai('cat', 0x15171a, { kasar: 0.8, salju: 0.2 });
  for (const s of [-1, 1]) { b.balok([s * xb, y0, Z0], [s * xt, y1, Zt0], 0.07, 0.07); b.balok([s * xb, y0, Z1], [s * xt, y1, Zt1], 0.09, 0.09); b.balok([s * xb, y0, -0.75], [s * xt, y1, -0.62], 0.05, 0.05); }
  kaca.pakai('cat', 0x1f292e, { alfa: 0.5 });
  kaca.muka([xb, y0, Z0], [-xb, y0, Z0], [-xt, y1, Zt0], [xt, y1, Zt0]); kaca.muka([-xb, y0, Z1], [xb, y0, Z1], [xt, y1, Zt1], [-xt, y1, Zt1]);
  kaca.muka([-xb, y0, Z0], [-xb, y0, Z1], [-xt, y1, Zt1], [-xt, y1, Zt0]); kaca.muka([xb, y0, Z1], [xb, y0, Z0], [xt, y1, Zt0], [xt, y1, Zt1]);
  b.pakai('cat', merah, { kasar: 0.75, salju: 1 }).kotak(1.9, 0.14, 1.6, 0, y1 + 0.06, -0.56, { t: rinci ? 0.05 : 0 });
  b.pakai('jok', 0x222428, { salju: 0 }).kotak(0.55, 0.14, 0.5, 0, 1.72, -0.42, { t: 0.05 }).kotak(0.52, 0.78, 0.13, 0, 2.12, -0.14, { t: 0.05 }).kotak(0.28, 0.2, 0.1, 0, 2.6, -0.12, { t: 0.04 });
  if (rinci) {
    b.pakai('cat', 0x2a2d31, { salju: 0 }).kotak(1.9, 0.12, 0.34, 0, 1.78, -1.62, { t: 0.04 });
    b.dalam(() => b.kotak(0.34, 0.22, 0.03, 0, 0, 0, { t: 0.01 }), { x: 0.42, y: 1.98, z: -1.5, rx: -0.3 });
    for (const x of [-0.42, 0.42]) b.kotak(0.14, 0.1, 0.42, x, 1.86, -0.5, { t: 0.03 });
    b.tabung([0.42, 1.88, -0.66], [0.42, 2.08, -0.7], 0.018, 0.028, 8);
    // Penghapus kaca, sambungan pintu, gagang, tangga, dan kisi muka.
    const muka = (x, v, d = 0.03) => [x, y0 + (y1 - y0) * v, Z0 + (Zt0 - Z0) * v - d];
    b.pakai('jok', 0x101214, { salju: 0.2 });
    for (const x of [-0.5, 0.42]) { b.balok(muka(x, -0.02), muka(x + 0.22, 0.42), 0.02, 0.016); b.balok(muka(x + 0.13, 0.12, 0.02), muka(x + 0.3, 0.7, 0.02), 0.014, 0.022); }
    b.kotak(1.86, 0.07, 0.03, 0, 1.73, -1.88);
    b.dalam(() => { b.kotak(1.5, 0.3, 0.02, 0, 0, 0); b.pakai('cat', 0x43484d, { metal: 0.4, salju: 0.3 }); for (let i = 0; i < 5; i++) b.kotak(1.5, 0.018, 0.03, 0, -0.12 + i * 0.06, -0.015); }, { y: 1.46, z: -1.915, rx: 0.18 });
    for (const s of [-1, 1]) {
      b.pakai('jok', 0x101214, { salju: 0.2 }); for (const z of [-0.78, 0.18]) b.kotak(0.008, 0.52, 0.014, s * 1.051, 1.48, z);
      b.kotak(0.008, 0.014, 0.96, s * 1.051, 1.23, -0.3); b.kotak(0.03, 0.035, 0.16, s * 1.06, 1.62, 0.06, { t: 0.01 });
      b.pakai('cat', 0x2f3337, { metal: 0.4, salju: 0.7 }).kotak(0.34, 0.03, 0.3, s * 1.24, 1.24, -1.45);
    }
  }
  b.pakai('cat', 0x1a1c1f, { salju: 0.6 }).kotak(1.7, 0.16, 0.12, 0, y1 + 0.24, -1.2);
  b.pakai('cat', 0xfff1d6, { bendera: NYALA, metal: 0.9, salju: 0 });
  // Lampu bundar bercincin: rumah gelap, cincin krom, kaca menyala.
  const lampu = (x, y, z, r, arah = -1) => {
    b.pakai('cat', 0x15171a, { salju: 0.4 }).tabung([x, y, z - arah * 0.1], [x, y, z], r * 0.7, r, rinci ? 14 : 6);
    if (rinci) b.pakai('baja', 0xd2d6d8, { metal: 0.9, kasar: 0.4, salju: 0.1 }).tabung([x, y, z], [x, y, z + arah * 0.018], r * 1.04, r * 0.98, 14);
    b.pakai('cat', 0xfff1d6, { bendera: NYALA, metal: 0.9, salju: 0 }).tabung([x, y, z + arah * 0.01], [x, y, z + arah * 0.026], r * 0.88, r * 0.8, rinci ? 14 : 6);
  };
  for (const x of [-0.72, -0.44, 0.44, 0.72]) lampu(x, y1 + 0.26, -1.27, 0.095);
  for (const x of [-0.86, 0.86]) lampu(x, 1.44, -2.0, 0.1);
  for (const x of [-0.7, 0.7]) lampu(x, y1 + 0.2, 0.3, 0.075, 1);
  b.pakai('cat', 0xf08a1c, { bendera: NYALA, metal: 0.9, salju: 0 }).tabung([0.5, y1 + 0.14, -0.1], [0.5, y1 + 0.32, -0.1], 0.07, 0.06, 10);
  // Bilah depan 12 arah dan lengan hidrolik.
  b.pakai('cat', 0x2a2d30, { metal: 0.5, salju: 0.6 });
  for (const x of [-0.6, 0.6]) b.balok([x, 0.75, -1.9], [x * 0.8, 0.5, -3.0], 0.13, 0.16);
  const bilah = (x0, x1, ry, x, z) => b.dalam(() => {
    b.pakai('cat', 0x33373a, { metal: 0.5, kasar: 1.1, salju: 0.6 });
    for (const balik of [false, true]) b.permukaan((u, v) => [x0 + (x1 - x0) * u, 0.06 + v * 1.0, -0.22 * Math.sin(v * PI * 0.9) * -1 + 0.02 - (balik ? -0.05 : 0)], 1, rinci ? 8 : 3, { balik: !balik });
    b.pakai('baja', 0xb4b8ba, { metal: 0.8, salju: 0.2 }).kotak(x1 - x0, 0.14, 0.03, (x0 + x1) / 2, 0.08, 0.0);
    b.pakai('cat', merah, { salju: 0.8 }).kotak(x1 - x0, 0.06, 0.12, (x0 + x1) / 2, 1.07, 0.05);
    if (!rinci) return;
    // Gigi pemotong, rusuk punggung, dan kisi penahan salju di atas bilah.
    const n = Math.round((x1 - x0) / 0.15), xk = (i, m) => x0 + 0.03 + ((x1 - x0 - 0.06) * i) / m;
    b.pakai('baja', 0x9a9ea1, { metal: 0.8, salju: 0.3 }); for (let i = 0; i < n; i++) b.kotak(0.075, 0.1, 0.025, xk(i + 0.5, n), 0.0, -0.012);
    b.pakai('cat', 0x2a2d30, { metal: 0.4, salju: 0.7 });
    const m = Math.max(2, Math.round((x1 - x0) / 0.5)); for (let i = 0; i <= m; i++) b.kotak(0.025, 0.86, 0.12, xk(i, m), 0.55, 0.3);
    for (const y of [0.3, 0.8]) b.kotak(x1 - x0, 0.08, 0.08, (x0 + x1) / 2, y, 0.32, { t: 0.015 });
    b.pipa([[x0 + 0.03, 1.08, 0.05], [x0 + 0.03, 1.4, 0.0], [x1 - 0.03, 1.4, 0.0], [x1 - 0.03, 1.08, 0.05]], 0.018, { sisi: 6, lengkung: 0.06, ruas: 2 });
    b.tabung([x0 + 0.03, 1.24, 0.025], [x1 - 0.03, 1.24, 0.025], 0.01, 0.01, 5, 0);
    const k = Math.round((x1 - x0) / 0.11); for (let i = 1; i < k; i++) b.tabung([xk(i, k), 1.08, 0.05], [xk(i, k), 1.4, 0.0], 0.008, 0.008, 5, 0);
  }, { x, z, ry });
  bilah(-1.35, 1.35, 0, 0, -3.15); bilah(0, 1.05, 0.5, 1.35, -3.15); bilah(-1.05, 0, -0.5, -1.35, -3.15);
  // Salju terdorong menumpuk di muka bilah.
  b.pakai('salju', 0xe9eef5, { salju: 0.4 }).permukaan((u, v) => {
    const x = (u - 0.5) * 4.3, tepi = Math.min(1, 7 * u * (1 - u)) ** 0.6, r = bukit(x * 1.3, v * 1.5, 5), g = bukit(x * 4, v * 5, 9);
    return [x, -0.9 + (1.15 + 0.4 * r + 0.16 * g) * tepi * (1 - v * v), -3.02 - 0.42 * Math.max(0, Math.abs(x) - 1.35) - v * (0.9 + 0.9 * r) * tepi];
  }, rinci ? 56 : 10, rinci ? 12 : 2);
  if (rinci) {
    // Silinder hidrolik dan selangnya.
    for (const s of [-1, 1]) {
      b.pakai('cat', 0x1d2023, { metal: 0.4, salju: 0.4 }).tabung([s * 0.32, 1.05, -1.95], [s * 0.36, 0.9, -2.45], 0.055, 0.055, 10);
      b.pakai('baja', 0xd2d6d8, { metal: 0.95, kasar: 0.35, salju: 0 }).tabung([s * 0.36, 0.9, -2.45], [s * 0.4, 0.76, -2.86], 0.028, 0.028, 10);
      b.pakai('jok', 0x141518, { salju: 0.2 }); for (const d of [0, 0.05]) b.pipa([[s * (0.2 + d), 1.1, -1.95], [s * (0.18 + d), 1.12, -2.3], [s * (0.3 + d), 0.62, -2.5], [s * (0.42 + d), 0.72, -2.86]], 0.013, { sisi: 5, lengkung: 0.2, ruas: 4 });
    }
  }
  // Alat pencacah dan penghalus di belakang.
  b.pakai('cat', 0x2a2d30, { metal: 0.4, salju: 0.8 });
  for (const x of [-0.5, 0.5]) b.balok([x, 0.9, 2.2], [x, 0.55, 3.2], 0.14, 0.14);
  b.pakai('cat', merah, { kasar: 0.8, salju: 0.9 }).kotak(4.3, 0.34, 0.5, 0, 0.5, 3.35, { t: 0.06 });
  b.pakai('cat', 0x26292c, { salju: 0.3 }).tabung([-2.1, 0.24, 3.4], [2.1, 0.24, 3.4], 0.2, 0.2, rinci ? 14 : 8);
  // Karet penghalus beralur sisir tiap 0,1 m.
  b.pakai('jok', 0x1b1c1e, { salju: 0.6 }).permukaan((u, v) => [(u - 0.5) * 4.4, 0.36 - 0.32 * v ** 0.6 + (rinci ? 0.022 * Math.cos(u * 88 * PI) * Math.min(1, v * 2.5) : 0), 3.55 + v * 0.75], rinci ? 176 : 4, rinci ? 4 : 2, { balik: true });
  if (rinci) {
    b.pakai('baja', SENG, seng);
    for (const s of [-1, 1]) { b.pipa([[s * 1.12, 1.25, -1.5], [s * 1.35, 1.7, -1.6], [s * 1.32, 2.35, -1.55]], 0.018, { sisi: 6, lengkung: 0.15 }); b.pakai('cat', 0x15171a, { salju: 0.4 }).kotak(0.2, 0.38, 0.09, s * 1.42, 2.3, -1.55, { t: 0.03 }).pakai('baja', SENG, seng); }
    b.tabung([0.78, 1.8, 0.5], [0.78, 2.66, 0.5], 0.06, 0.06, 12).pipa([[0.78, 2.6, 0.5], [0.78, 2.8, 0.5], [0.78, 2.86, 0.68]], 0.05, { sisi: 10, lengkung: 0.12 });
    b.pakai('cat', 0x33373b, { metal: 0.5, salju: 0.2 }).bubut([[0.075, 1.95], [0.085, 1.97], [0.085, 2.45], [0.075, 2.47]], 14, { x: 0.78, z: 0.5 });
    b.pakai('jok', 0x141518, { salju: 0 }).tabung([-0.7, y1 + 0.1, 0.0], [-0.72, y1 + 1.0, 0.12], 0.006, 0.003, 4);
    b.oklusi({ voksel: 0.09, jauh: 1.0, kuat: 0.8, lantai: 0 });
  }
  return { padat: b, kaca };
}

export const bangkuKayu = satu((b) => bangku(b, 0, 0), { voksel: 0.06, jauh: 0.5, kuat: 0.7, lantai: 0 });
export const meja = satu((b) => mejaPiknik(b, 0, 0), { voksel: 0.07, jauh: 0.6, kuat: 0.7, lantai: 0 });
export const rak = (isi, benih) => satu((b) => rakSki(b, 0, 0, 0, isi, benih), { voksel: 0.06, jauh: 0.5, kuat: 0.7, lantai: 0 });
