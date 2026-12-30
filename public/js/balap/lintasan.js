// Menata gerbang, start, finis, dan garis balap di atas garis jalur. Semua dihitung dari medan saat jalan.
import { t } from '../antarmuka/bahasa.js';
import { jepit, bungkus, buatAcak } from '../fisika/mat.js';

// Ukuran menurut aturan FIS: gerbang slalom raksasa selebar 4-8 m, slalom 4-6 m; jarak antartiang belok
// slalom raksasa sedikitnya 10 m, slalom 6-13 m.
export const BALAPAN = [
  { id: 'raksasa', jenis: 'raksasa', nama: 'Slalom Raksasa Elang', jalur: 'Elang', panjang: Infinity, jarak: [25, 29], ayun: [1.4, 2.3], lebar: [5.5, 7], celah: 0.85, radius: 19, longgar: 1, pos: 3 },
  { id: 'slalom', jenis: 'slalom', nama: 'Slalom Arunika', jalur: 'Arunika', panjang: 470, turunMau: 0.29, jarak: [11.8, 13], ayun: [0.5, 0.85], lebar: [4.2, 5], celah: 0.8, radius: 11, longgar: 2, pos: 2 },
  { id: 'naga', jenis: 'cepat', nama: 'Adu Cepat Punggung Naga', jalur: 'Punggung Naga', panjang: Infinity, jarak: [200, 240], ayun: [0, 0], lebar: [15, 15], celah: 0, pos: 4, lawan: 4 },
];

export function susunLintasan(medan, d) {
  const j = medan.jalur.find((q) => q.nama === d.jalur);
  if (!j) return null;
  // Garis jalur dicuplik tiap 1 m lalu dilicinkan.
  const X = [], Z = [], W = [];
  for (let i = 0, sisa = 0; i < j.garis.length - 1; i++) {
    const [ax, az] = j.garis[i], [bx, bz] = j.garis[i + 1], l = Math.hypot(bx - ax, bz - az);
    for (; sisa < l; sisa++) { const t = sisa / l; X.push(ax + (bx - ax) * t); Z.push(az + (bz - az) * t); W.push(j.lebar[i] + (j.lebar[i + 1] - j.lebar[i]) * t); }
    sisa -= l;
  }
  const n = X.length;
  for (let u = 0; u < 60; u++) for (const a of [X, Z]) { let l = a[0]; for (let i = 1; i < n - 1; i++) { const v = a[i]; a[i] = 0.25 * l + 0.5 * v + 0.25 * a[i + 1]; l = v; } }
  const Y = X.map((x, i) => medan.tinggi(x, Z[i]));
  const turun = (a, b) => (Y[jepit(a, 0, n - 1)] - Y[jepit(b, 0, n - 1)]) / Math.max(1, b - a);
  const arahDi = (i) => { const a = jepit(i - 2, 0, n - 1), b = jepit(i + 2, 0, n - 1); return Math.atan2(-(X[b] - X[a]), -(Z[b] - Z[a])); };
  const titik = (s, lat) => { const i = jepit(Math.round(s), 0, n - 1), a = arahDi(i); return { x: X[i] + Math.cos(a) * lat, z: Z[i] - Math.sin(a) * lat, arah: a }; };

  // Start di bibir pelataran atas, finis menyisakan ruang berhenti; slalom memakai penggal berkemiringan paling cocok.
  let s0 = 16;
  while (s0 < n / 3 && turun(s0, s0 + 25) < 0.12) s0++;
  let s1 = n - 40;
  while (s1 > n / 2 && turun(s1 - 30, s1) < 0.1) s1--;
  if (d.panjang < s1 - s0) {
    let baik = s0, nilai = Infinity;
    for (let s = s0 + 60; s < s1 - d.panjang - 60; s += 10) {
      let e = 0;
      for (let u = 0; u < d.panjang; u += 20) e += (turun(s + u, s + u + 20) - d.turunMau) ** 2 + 0.02 * Math.abs(bungkus(arahDi(s + u + 20) - arahDi(s + u)));
      if (e < nilai) { nilai = e; baik = s; }
    }
    s0 = baik; s1 = baik + d.panjang;
  }

  const acak = buatAcak(d.id.length * 131 + 17), antara = ([a, b]) => a + (b - a) * acak();
  const gerbang = [];
  let sisi = 1;
  for (let s = Math.round(s0 + (d.jenis === 'cepat' ? 180 : antara(d.jarak))); s < s1 - (d.jenis === 'cepat' ? 90 : 14); s += Math.round(antara(d.jarak))) {
    const lebar = Math.min(antara(d.lebar), W[s] - 6), nomor = gerbang.length + 1;
    // Lereng lebih curam diberi ayunan lebih lebar supaya lajunya tertahan.
    const curam = jepit(turun(s - 20, s + 10) / 0.35, 0.75, 1.2), J = s - (gerbang.at(-1)?.s ?? s0);
    // radius = belokan paling rapat yang diminta garis kosinus antargerbang; di tempat curam lebih longgar (pangkat `longgar`).
    const ayun = Math.min(antara(d.ayun) * curam, W[s] / 2 - lebar - 2, d.radius ? (J * J) / (Math.PI ** 2 * d.radius * jepit(turun(s - 12, s + 12) / 0.29, 1, 1.4) ** d.longgar) - d.celah : Infinity);
    const p = titik(s, 0), kx = Math.cos(p.arah), kz = -Math.sin(p.arah);
    // Tiang dalam = tiang belok; pemain lewat di sisi luarnya. sisi +1 = gerbang di kanan garis, beloknya ke kiri.
    const a = d.jenis === 'cepat' ? -lebar / 2 : sisi * ayun, b = d.jenis === 'cepat' ? lebar / 2 : sisi * (ayun + lebar);
    const tiang = (u) => ({ x: p.x + kx * u, z: p.z + kz * u, y: medan.tinggi(p.x + kx * u, p.z + kz * u) });
    const tengah = tiang((a + b) / 2);
    gerbang.push({
      nomor, s, x: tengah.x, y: tengah.y, z: tengah.z, arah: p.arah, lebar, sisi: d.jenis === 'cepat' ? 0 : sisi, warna: nomor % 2 ? 'merah' : 'biru',
      dalam: tiang(a), luar: tiang(b), lat: d.jenis === 'cepat' ? 0 : a + sisi * d.celah,
    });
    sisi = -sisi;
  }
  const ujung = (s, lebar) => { const p = titik(s, 0); return { ...p, y: medan.tinggi(p.x, p.z), s, lebar }; };
  const start = ujung(s0, d.jenis === 'cepat' ? 14 : 3), finis = ujung(s1, d.jenis === 'cepat' ? 16 : 12);

  // Garis balap: lengkung kosinus antartiang belok; untuk adu cepat garis paling lurus yang muat di jalur.
  const akhir = Math.min(n - 1, s1 + 45), N = akhir - s0 + 1, lat = new Float64Array(N);
  if (d.jenis === 'cepat') {
    // Dikerjakan di simpul berjarak 8 m, lalu diisi dan dilicinkan ke tiap meter.
    const M = Math.floor((N - 1) / 8) + 1, q = Array.from({ length: M }, (_, i) => { const s = s0 + i * 8, a = arahDi(s); return { x: X[s], z: Z[s], X: X[s], Z: Z[s], kx: Math.cos(a), kz: -Math.sin(a), m: Math.max(0, W[s] / 2 - 7), l: 0 }; });
    for (let u = 0; u < 1500; u++) for (let i = 2; i < M - 2; i++) {
      const p = q[i], tx = (q[i - 1].x + q[i + 1].x) / 2, tz = (q[i - 1].z + q[i + 1].z) / 2;
      p.l = jepit((tx - p.X) * p.kx + (tz - p.Z) * p.kz, -p.m, p.m);
      p.x = p.X + p.kx * p.l; p.z = p.Z + p.kz * p.l;
    }
    for (let i = 0; i < N; i++) { const a = Math.min(M - 2, Math.floor(i / 8)), f = Math.min(1, i / 8 - a); lat[i] = q[a].l + (q[a + 1].l - q[a].l) * f; }
    for (let u = 0; u < 60; u++) { let l = lat[0]; for (let i = 1; i < N - 1; i++) { const v = lat[i]; lat[i] = 0.25 * l + 0.5 * v + 0.25 * lat[i + 1]; l = v; } }
    // Pelengkung dijaga lewat di tengah garis balap.
    for (const g of gerbang) {
      const p = titik(g.s, lat[g.s - s0]), kx = Math.cos(p.arah) * g.lebar / 2, kz = -Math.sin(p.arah) * g.lebar / 2;
      g.x = p.x; g.z = p.z; g.y = medan.tinggi(p.x, p.z);
      g.dalam = { x: p.x - kx, z: p.z - kz, y: medan.tinggi(p.x - kx, p.z - kz) }; g.luar = { x: p.x + kx, z: p.z + kz, y: medan.tinggi(p.x + kx, p.z + kz) };
    }
  } else {
    const k = [{ s: s0, lat: 0 }, ...gerbang, { s: s1, lat: 0 }, { s: akhir + 1, lat: 0 }];
    for (let i = 0, g = 0; i < N; i++) {
      const s = s0 + i;
      while (g < k.length - 2 && k[g + 1].s <= s) g++;
      lat[i] = k[g].lat + (k[g + 1].lat - k[g].lat) * (0.5 - 0.5 * Math.cos(Math.PI * jepit((s - k[g].s) / (k[g + 1].s - k[g].s), 0, 1)));
    }
  }
  const gx = new Float64Array(N), gz = new Float64Array(N), ga = new Float64Array(N), gk = new Float64Array(N);
  for (let i = 0; i < N; i++) { const a = arahDi(s0 + i); gx[i] = X[s0 + i] + Math.cos(a) * lat[i]; gz[i] = Z[s0 + i] - Math.sin(a) * lat[i]; }
  for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1); ga[i] = Math.atan2(-(gx[b] - gx[a]), -(gz[b] - gz[a])); }
  for (let i = 1; i < N - 1; i++) gk[i] = -bungkus(ga[i + 1] - ga[i - 1]) / Math.max(0.5, Math.hypot(gx[i + 1] - gx[i - 1], gz[i + 1] - gz[i - 1])); // + = ke kanan
  for (let u = 0; u < 2; u++) { let l = gk[0]; for (let i = 1; i < N - 1; i++) { const v = gk[i]; gk[i] = 0.25 * l + 0.5 * v + 0.25 * gk[i + 1]; l = v; } }

  // Pos waktu antara dibagi rata menurut nomor gerbang.
  const pos = Array.from({ length: d.pos - 1 }, (_, i) => Math.round((gerbang.length * (i + 1)) / d.pos)).filter((q) => q > 0);
  const panjang = s1 - s0, turunTotal = Math.round(Y[s0] - Y[s1]);
  return {
    ...d, jalur: j.id, start, finis, gerbang, pos, panjang, turun: turunTotal, garis: { x: gx, z: gz, arah: ga, lengkung: gk, n: N },
    lebarJalur: Math.max(...j.lebar),
    keterangan: d.jenis === 'cepat' ? t('Lawan {lawan} pemain, {panjang} m, turun {turun} m', { lawan: d.lawan, panjang, turun: turunTotal })
      : t('{gerbang} gerbang, {panjang} m, turun {turun} m', { gerbang: gerbang.length, panjang, turun: turunTotal }),
  };
}

// Titik start ke-i dari n peserta yang berjajar.
export function tempatStart(medan, l, i, n) {
  const u = (i - (n - 1) / 2) * 2.6, x = l.start.x + Math.cos(l.start.arah) * u, z = l.start.z - Math.sin(l.start.arah) * u;
  return { x, z, y: medan.tinggi(x, z), arah: l.start.arah };
}
