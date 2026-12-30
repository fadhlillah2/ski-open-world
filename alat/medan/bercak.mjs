// Tahap sesudah kemas.py: batu menyembul, cemara kerdil, dan semak di lereng luar jalur.
// Bergerombol di punggungan, lereng curam, dan bibir cekungan; lereng landai tetap polos. Titik lama tidak bergeser.
// Pakai: node alat/medan/bercak.mjs   (dari public/aset/medan keluaran kemas.py; menolak dijalankan dua kali)
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { BALAPAN, susunLintasan } from '../../public/js/balap/lintasan.js';
import { muatMedan } from '../../public/js/dunia/medan.js';
import { buatSistemLift } from '../../public/js/lift/lift.js';
import { buatRintangan } from '../../public/js/npc/rintangan.js';
import { susunRute } from '../../public/js/npc/rute.js';
import { tataResor } from '../../public/js/render/properti/tata.js';

const ASET = new URL('../../public/aset/medan/', import.meta.url);
const man = JSON.parse(readFileSync(new URL('medan.json', ASET), 'utf8'));
if (man.bercak) throw new Error('medan.json sudah berbercak; jalankan kemas.py dulu');
const medan = await muatMedan(), { n: N, sel: S, x0: X0, tinggi: D } = medan.data.dasar;
const halus = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let benih = 20261229;
const acak = () => { benih = (benih + 0x6d2b79f5) | 0; let t = Math.imul(benih ^ (benih >>> 15), 1 | benih); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ---------- bentuk lereng di kisi 4 m ----------
const M = (N - 1) / 2, L = 2 * S, H = new Float32Array(M * M);
for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) H[j * M + i] = D[2 * j * N + 2 * i];
function kabur(a, r) { // dua kali rata-rata kotak
  let s = a;
  for (let k = 0; k < 4; k++) {
    const o = new Float32Array(M * M), dx = k % 2 ? M : 1, dy = k % 2 ? 1 : M;
    for (let j = 0; j < M; j++) {
      let q = 0;
      for (let i = -r; i < M; i++) { q += s[j * dy + Math.min(M - 1, i + r) * dx] - (i - r - 1 >= 0 ? s[j * dy + (i - r - 1) * dx] : i > -r ? s[j * dy] : -2 * r * s[j * dy]); if (i >= 0) o[j * dy + i * dx] = q / (2 * r + 1); }
    }
    s = o;
  }
  return s;
}
const sempit = kabur(H, 3), lebar = kabur(H, 12);
const di = (a, x, z) => a[Math.min(M - 1, Math.max(0, Math.round((z - X0) / L))) * M + Math.min(M - 1, Math.max(0, Math.round((x - X0) / L)))];
// derau nilai halus, 0..1
const petakDerau = (i, j, k) => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
function derau(x, z, skala, k) {
  const u = x / skala, v = z / skala, i = Math.floor(u), j = Math.floor(v), f = halus(0, 1, u - i), g = halus(0, 1, v - j);
  return (petakDerau(i, j, k) * (1 - f) + petakDerau(i + 1, j, k) * f) * (1 - g) + (petakDerau(i, j + 1, k) * (1 - f) + petakDerau(i + 1, j + 1, k) * f) * g;
}

// ---------- tempat terlarang: jarak bebas (m) di kisi 2 m ----------
const larang = new Uint8Array(N * N);
function cap(x, z, r) {
  const a = Math.max(0, Math.ceil((x - r - X0) / S)), b = Math.min(N - 1, Math.floor((x + r - X0) / S)), c = Math.max(0, Math.ceil((z - r - X0) / S)), d = Math.min(N - 1, Math.floor((z + r - X0) / S));
  for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) if ((X0 + i * S - x) ** 2 + (X0 + j * S - z) ** 2 <= r * r) larang[j * N + i] = 1;
}
const garis = (P, r) => { for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); for (let k = 0; k <= n; k++) cap(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, r); } };
const lift = buatSistemLift(medan), rintangan = buatRintangan(medan, lift);
const rute = susunRute(medan, lift, rintangan).semua.map((r) => Array.from(r.x, (x, i) => [x, r.z[i]]));
for (const r of rute) garis(r, 5);
for (const d of BALAPAN) { const { garis: g } = susunLintasan(medan, d); garis(Array.from({ length: g.n }, (_, i) => [g.x[i], g.z[i]]), 14); }
for (const l of medan.lift) { garis([[l.bawah.x, l.bawah.z], [l.atas.x, l.atas.z]], 14); cap(l.bawah.x, l.bawah.z, 60); cap(l.atas.x, l.atas.z, 50); }
for (const f of medan.taman) cap(f.x, f.z, 30);
for (const b of medan.bangunan) cap(b.x, b.z, 20);
for (const o of tataResor(medan, lift)) if (o.garis) garis(o.garis, 6); else cap(o.x, o.z, 7);
const boleh = (x, z, r = 0) => {
  if (Math.abs(x) > 2030 || Math.abs(z) > 2030) return false;
  for (const [a, b] of r ? [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]] : [[0, 0]]) if (larang[Math.round((z + b - X0) / S) * N + Math.round((x + a - X0) / S)]) return false;
  return true;
};

const q = {}, g = [0, 0], batu = [], semak = [], kerdil = [];

// ---------- gerombol ----------
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (medan.tepiGiling(X0 + i * S, X0 + j * S) > -9) larang[j * N + i] = 1;
for (const j of medan.jalur) garis(j.garis, 16);
for (const r of rute) garis(r, 12);
const selPohon = new Set();
for (let i = 0; i < medan.pohon.length; i += 5) if (medan.pohon[i + 4] < 7) selPohon.add(Math.floor(medan.pohon[i] / 40) * 4096 + Math.floor(medan.pohon[i + 1] / 40));
const dekatPohon = (x, z) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (selPohon.has((Math.floor(x / 40) + a) * 4096 + Math.floor(z / 40) + b)) return true; return false; };
const jalurDekat = (x, z) => { let d = Infinity; for (const j of medan.jalur) for (let i = 0; i < j.garis.length; i += 3) d = Math.min(d, (j.garis[i][0] - x) ** 2 + (j.garis[i][1] - z) ** 2); return Math.sqrt(d); };
const kuantil = (r) => Math.min(2.2, 0.3 * (1 - r) ** (-1 / 1.7)); // sebagian besar 0,3-0,7 m
const JARAK = 26; // m antar-calon gerombol
for (let z0 = -2030; z0 < 2030; z0 += JARAK) for (let x0 = -2030; x0 < 2030; x0 += JARAK) {
  const x = x0 + acak() * JARAK, z = z0 + acak() * JARAK, undi = acak(), undiS = acak(), undiB = acak(), undiC = acak(), putar = acak();
  if (!boleh(x, z)) continue;
  medan.permukaan(x, z, q); medan.lereng(x, z, g);
  const elev = medan.tinggi(x, z) + medan.elevasiDasar, miring = Math.hypot(...g), derajat = Math.atan(miring) * 180 / Math.PI;
  if (derajat < 4 || derajat > 50) continue;
  const gembung = di(sempit, x, z) - di(lebar, x, z); // + punggungan, - cekungan
  const bibir = Math.max(0, di(H, x, z) - di(sempit, x, z)); // patahan cembung di tepi cekungan
  const buka = 1 - halus(0.12, 0.4, q.hutan), tinggiBuka = halus(1880, 2010, elev);
  const medanKasar = halus(0.38, 0.6, 0.6 * derau(x, z, 170, 1) + 0.4 * derau(x, z, 60, 2)); // hamparan berbatu dan hamparan polos
  const nilai = buka * tinggiBuka * (0.8 * halus(0.5, 4, gembung) * halus(5, 14, derajat) + 0.9 * halus(9, 26, derajat) + 0.7 * halus(0.12, 0.6, bibir)) * (0.1 + 0.9 * medanKasar);
  const jauh = jalurDekat(x, z);
  if (jauh > 600) continue;
  const arah = Math.atan2(g[0], -g[1]) + (putar - 0.5) * 0.9, ex = Math.cos(arah), ez = Math.sin(arah); // sepanjang garis tinggi
  const sebar = (l, w) => { const t = (acak() + acak() - 1) * l, u = (acak() + acak() - 1) * w; return [x + ex * t - ez * u, z + ez * t + ex * u]; };
  if (undi < Math.min(0.9, nilai * 1.05)) {
    const kuat = Math.min(1, nilai * 1.4), l = 6 + 16 * undiB * (0.4 + kuat), w = l * (0.14 + 0.2 * acak());
    // Inti gerombol: jajaran bongkah besar sepanjang garis tinggi, yang terbaca dari bukit seberang.
    for (let k = 0, inti = Math.round(16 * kuat * undiB); k < inti; k++) {
      const [a, b] = sebar(l, w), besar = 2 + 3 * acak() ** 1.2, r = acak(), jenis = Math.floor(acak() * 4);
      if (boleh(a, b, 4)) batu.push([a, b, medan.normal(a, b)[1] < 0.84 ? 1.25 : besar, r * 2 * Math.PI, jenis]);
    }
    // Batu kecil hilang sebelum 250 m: hanya di dekat jalur.
    for (let k = 0, kecil = jauh < 220 ? Math.round((1 + 3 * undiB) * (0.5 + kuat)) : 0; k < kecil; k++) {
      const [a, b] = sebar(l * 1.2, w * 1.8), besar = kuantil(acak()), r = acak(), jenis = Math.floor(acak() * 4);
      if (boleh(a, b, 2)) batu.push([a, b, Math.min(besar, medan.normal(a, b)[1] < 0.84 ? 1.25 : 2.6), r * 2 * Math.PI, jenis]);
    }
  }
  // Cemara kerdil berumpun di atas batas hutan, jauh dari pohon lama supaya susunHutan tidak mengubahnya.
  if (undiC < 0.3 * halus(1950, 1995, elev) * (1 - halus(2090, 2200, elev)) * halus(6, 14, derajat) * (0.1 + 0.9 * halus(0.4, 0.62, derau(x, z, 90, 8))) * 1.1) {
    for (let k = 0, n = 3 + Math.floor(acak() * 8); k < n; k++) { const [a, b] = sebar(9, 5), t = 0.35 + 0.5 * acak(), r = acak() * 2 * Math.PI; if (boleh(a, b, 2) && !dekatPohon(a, b)) kerdil.push([a, b, t, r, 3]); }
  }
  // Semak kerdil: dari sedikit di bawah sampai sedikit di atas batas pohon.
  const semakan = buka * halus(1930, 2020, elev) * (1 - halus(2170, 2290, elev)) * halus(6, 16, derajat) * (0.15 + 0.85 * halus(0.45, 0.7, 0.5 * derau(x, z, 120, 5) + 0.5 * derau(x, z, 45, 6)));
  if (jauh < 200 && undiS < semakan * 0.45) for (let k = 0, n = 2 + Math.floor(acak() * 7); k < n; k++) { const [a, b] = sebar(9, 6), s = 0.5 + 0.8 * acak(), r = acak() * 2 * Math.PI; if (boleh(a, b, 2)) semak.push([a, b, s, r, 8]); }
}

// ---------- kemas ----------
const u16 = (v) => Math.round((v - X0) / (2 * -X0) * 65535), balik = (v) => X0 + v / 65535 * (2 * -X0);
// Letak dibulatkan ke 0,5 m; dua di satu titik saling menembus, jadi cukup satu.
function unik(daftar) {
  const ada = new Set(), kunci = ([x, z]) => (u16(x) & 0xfff8) * 65536 + (u16(z) & 0xfff8);
  return daftar.filter((d) => !ada.has(kunci(d)) && ada.add(kunci(d)));
}
function gabung(nama, baru, skalaMaks) {
  const lama = gunzipSync(readFileSync(new URL(`${nama}.bin`, ASET))), n = man[nama].jumlah;
  // Putar dan skala ke belasan tingkat, lalu diurutkan per sel 16 m: berkasnya sepertiga lebih kecil.
  const kol = baru.map(([x, z, s, r, j]) => [u16(x) & 248, u16(x) >> 8, u16(z) & 248, u16(z) >> 8, Math.max(4, Math.round(s / skalaMaks * 64) * 4 - 1), Math.floor(r / (2 * Math.PI) * 16) * 16, j])
    .sort((a, b) => a[3] - b[3] || a[1] - b[1] || a[2] - b[2]);
  man[nama].jumlah = n + baru.length;
  return Buffer.concat(Array.from({ length: 7 }, (_, c) => Buffer.concat([lama.subarray(c * n, (c + 1) * n), Buffer.from(kol.map((k) => k[c]))])));
}
// susunHutan mengubur sebagian semak menurut letaknya; yang terkubur tak usah dikirim.
const tampak = semak.filter(([x, z]) => Math.abs(Math.sin(Math.fround(balik(u16(x) & 0xfff8)) * 12.9898 + Math.fround(balik(u16(z) & 0xfff8)) * 78.233) * 43758.5453) % 1 < 0.4);
const bongkah = unik(batu), pohon = unik([...kerdil, ...tampak]);
const keluar = { 'batu.bin': gabung('batu', bongkah, man.batu.skalaMaks), 'pohon.bin': gabung('pohon', pohon, man.pohon.skalaMaks) };
man.bercak = { batu: bongkah.length, pohon: pohon.length };
for (const [nama, isi] of [...Object.entries(keluar).map(([k, v]) => [k, gzipSync(v, { level: 9 })]), ['medan.json', JSON.stringify(man)]]) {
  writeFileSync(new URL(`${nama}.baru`, ASET), isi);
  renameSync(new URL(`${nama}.baru`, ASET), new URL(nama, ASET));
}
console.log(man.bercak, 'besar', batu.filter((b) => b[2] > 1.7).length);
