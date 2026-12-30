// Benda diam yang harus dihindari: pohon dan batu dalam kisi 8 m; menara lift, stasiun, bangunan, papan, rak ski, dan rumah start sebagai kotak.
import { propertiLintasan } from '../balap/balap.js';
import { BALAPAN, susunLintasan } from '../balap/lintasan.js';
import { batangHutan } from '../dunia/tumbuhan.js';
import { buatTabrakan } from '../render/properti/tabrakan.js';
import { tataResor } from '../render/properti/tata.js';
import { pepatRumah } from '../render/properti/bangunan.js';
import { PEPAT_STASIUN, RESEP } from '../render/properti/resep.js';

const SEL = 8;
// Kotak padat satu benda dari tataResor, di kerangka bendanya.
function kotakBenda(o) {
  if (o.jenis === 'pagarSalju') return Array.from({ length: o.ruas ?? 6 }, (_, i) => [2.5 * i + 1.25, 0, 1.3, 0.06]);
  const r = RESEP[o.jenis === 'papan' ? `papan${o.baris.length}` : o.jenis === 'chalet' ? 'chaletC' : o.jenis]; // ukuran chalet bermacam-macam: dipakai yang terbesar
  return r?.rumah ? pepatRumah(r.rumah).map(([dx, dz, hw, hd]) => [-dx, -dz, hw, hd]) : r?.pepat ?? []; // rumah digambar berbalik
}

// lift = sistem lift dari lift/lift.js
export function buatRintangan(medan, lift) {
  const x = [], z = [], r = [], kotak = buatTabrakan();
  const tambah = (a, b, c) => { x.push(a); z.push(b); r.push(c); };
  if (medan.hutan) batangHutan(medan.hutan, (a, b, jari) => tambah(a, b, jari || 0.1)); // semak tak padat, tetapi tetap dihindari
  const jumlahPohon = x.length;
  for (const b of medan.batuan?.padat ?? []) if (b.hw) kotak.tambah(b); else tambah(b.x, b.z, b.r);
  const pepat = (px, pz, arah, daftar) => {
    const c = Math.cos(arah), s = Math.sin(arah);
    for (const [dx, dz, hw, hd, jari = 0] of daftar) kotak.tambah({ x: px + dx * c + dz * s, z: pz - dx * s + dz * c, arah, hw, hd, r: jari });
  };
  for (const o of tataResor(medan, lift)) if (o.jenis !== 'jaring') pepat(o.x, o.z, o.arah, kotakBenda(o));
  // Gawang start tiap lomba selalu berdiri, yang lain hanya selama lomba di jalur yang ditutup; kotaknya seperti gawang() di render/properti.js.
  for (const d of BALAPAN) {
    const l = susunLintasan(medan, d), o = l && propertiLintasan(l)[0];
    if (o) pepat(o.x, o.z, o.arah, [[-o.lebar / 2, 0, 0.31, 0.31], [o.lebar / 2, 0, 0.31, 0.31], ...(o.pondok ? [[-1.6, 2.1, 0.06, 1.5], [1.6, 2.1, 0.06, 1.5]] : [])]);
  }
  for (const l of lift.lift) {
    for (const m of l.menara) tambah(m.x, m.z, 0.7);
    const { bawah, atas } = l.data;
    pepat(bawah.x, bawah.z, l.arah, PEPAT_STASIUN[l.jenis][0]); pepat(atas.x, atas.z, l.arah + Math.PI, PEPAT_STASIUN[l.jenis][1]);
  }

  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < x.length; i++) {
    x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); z0 = Math.min(z0, z[i]); z1 = Math.max(z1, z[i]);
  }
  if (!x.length) x0 = z0 = x1 = z1 = 0;
  const nx = Math.floor((x1 - x0) / SEL) + 1, nz = Math.floor((z1 - z0) / SEL) + 1;
  const mulai = new Int32Array(nx * nz + 1), isi = new Int32Array(x.length);
  const sel = (i) => Math.floor((z[i] - z0) / SEL) * nx + Math.floor((x[i] - x0) / SEL);
  for (let i = 0; i < x.length; i++) mulai[sel(i) + 1]++;
  for (let i = 0; i < nx * nz; i++) mulai[i + 1] += mulai[i];
  const isiKini = mulai.slice();
  for (let i = 0; i < x.length; i++) isi[isiKini[sel(i)]++] = i;
  const besar = r.reduce((a, b) => Math.max(a, b), 0);

  const o = {
    jumlahPohon,
    // Jarak ke tepi benda terdekat dalam jangkauan maks. o.ke = nomor benda (pohon lebih dulu) atau -1; o.x, o.z = pusatnya; o.nx, o.nz = arah dari benda ke titik.
    jarak(px, pz, maks) {
      let d = maks;
      o.ke = -1;
      const j = maks + besar;
      const a0 = Math.max(0, Math.floor((px - j - x0) / SEL)), a1 = Math.min(nx - 1, Math.floor((px + j - x0) / SEL));
      const b0 = Math.max(0, Math.floor((pz - j - z0) / SEL)), b1 = Math.min(nz - 1, Math.floor((pz + j - z0) / SEL));
      for (let b = b0; b <= b1; b++) for (let k = mulai[b * nx + a0], e = mulai[b * nx + a1 + 1]; k < e; k++) {
        const i = isi[k], q = Math.hypot(x[i] - px, z[i] - pz) - r[i];
        if (q < d) { d = q; o.ke = i; }
      }
      const h = kotak.terdekat(px, pz, d);
      if (h) { o.ke = x.length; o.x = h.x; o.z = h.z; o.nx = h.nx; o.nz = h.nz; return h.jarak; }
      if (o.ke >= 0) { o.x = x[o.ke]; o.z = z[o.ke]; const l = Math.hypot(px - o.x, pz - o.z) || 1; o.nx = (px - o.x) / l; o.nz = (pz - o.z) / l; }
      return d;
    },
    ke: -1, x: 0, z: 0, nx: 0, nz: 0,
  };
  return o;
}
