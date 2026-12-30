// Medan Gunung Arunika: tinggi, normal, dan bahan permukaan dari data di aset/medan. Jalan di browser dan Node, tanpa three.
// Tinggi = B-spline kubik seragam (C2) atas kisi 2 m + residu petak halus yang nol di tepinya. medan-glsl.js memakai rumus yang sama.

import { bentukBatu, susunBatu, susunHutan } from './tumbuhan.js';

const TAU = Math.PI * 2;
const halus = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

async function pembaca(sumber) {
  if (typeof sumber === 'function') return sumber;
  const akar = new URL('../../aset/medan/', import.meta.url);
  if (!sumber && akar.protocol === 'file:') {
    const { readFile } = await import('node:fs/promises');
    return (nama) => readFile(new URL(nama, akar));
  }
  const dasar = sumber ? new URL(sumber.endsWith('/') ? sumber : sumber + '/', globalThis.location?.href) : akar;
  return async (nama) => {
    const r = await fetch(new URL(nama, dasar));
    if (!r.ok) throw new Error(r.status);
    return r.arrayBuffer();
  };
}

async function buka(isi) {
  return new Uint8Array(await new Response(new Blob([isi]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

// Kebalikan sisa() di alat/medan/kemas.py; mengisi `out` (n = nx*nz) dalam satuan bilangan bulat.
function uraiKisi(byte, mulai, total, jumlahByte, nx, nz, out) {
  const p1 = total, p2 = total * 2;
  for (let j = 0, k = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++, k++) {
      const m = mulai + k;
      let r = byte[m] | (byte[p1 + m] << 8);
      if (jumlahByte === 3) r |= byte[p2 + m] << 16;
      r = (r >>> 1) ^ -(r & 1);
      out[k] = r + (i ? out[k - 1] : 0) + (j ? out[k - nx] : 0) - (i && j ? out[k - nx - 1] : 0);
    }
  }
}

function uraiByte(byte, mulai, n, out, langkah, geser) {
  for (let j = 0, k = mulai; j < n; j++) for (let i = 0, v = 0; i < n; i++, k++) out[(j * n + i) * langkah + geser] = v = (v + byte[k]) & 255;
}

/** sumber: kosong (aset bawaan), URL folder, atau fungsi async (nama) -> ArrayBuffer/Uint8Array. */
export async function muatMedan(sumber) {
  const baca = await pembaca(sumber);
  // Galat muat atau urai apa pun menyebut nama berkasnya.
  const ambil = async (nama, urai) => {
    try {
      return await urai(await baca(nama));
    } catch (e) {
      throw new Error(`Aset medan ${nama} gagal dimuat (${e.message})`, { cause: e });
    }
  };
  const json = (isi) => JSON.parse(new TextDecoder().decode(isi));
  const [m, jenisBatu, jalaBatu, bDasar, bPetak, bPermukaan, bPohon, bBatu] = await Promise.all([
    ambil('medan.json', json), ambil('../batu/batu.json', json), ambil('../batu/batu.bin', (isi) => new Uint8Array(isi).buffer),
    ...['dasar.bin', 'petak.bin', 'permukaan.bin', 'pohon.bin', 'batu.bin'].map((n) => ambil(n, buka))]);

  // ---------- kisi tinggi ----------
  const { n: N, sel: S, x0: X0, z0: Z0 } = m.dasar;
  const bulat = new Int32Array(N * N);
  uraiKisi(bDasar, 0, N * N, m.dasar.byte, N, N, bulat);
  const D = new Float32Array(N * N);
  for (let k = 0; k < D.length; k++) D[k] = bulat[k] * m.skala;
  const petak = [];
  const totalPetak = m.petak.daftar.reduce((a, p) => a + p.nx * p.nz, 0);
  let mulai = 0;
  for (const p of m.petak.daftar) {
    const q = new Int16Array(p.nx * p.nz);
    uraiKisi(bPetak, mulai, totalPetak, m.petak.byte, p.nx, p.nz, q);
    mulai += q.length;
    petak.push({ ...p, x1: p.x0 + (p.nx - 1) * p.sel, z1: p.z0 + (p.nz - 1) * p.sel, skala: m.skala, data: q });
  }

  const uMaks = N - 3.000001; // jendela 4x4 tetap di dalam kisi
  function tinggi(x, z) {
    let u = (x - X0) / S, v = (z - Z0) / S;
    u = u < 1 ? 1 : u > uMaks ? uMaks : u; v = v < 1 ? 1 : v > uMaks ? uMaks : v;
    let i = u | 0, j = v | 0, t = u - i, s = 1 - t;
    let a0 = s * s * s, a3 = t * t * t, a1 = 3 * a3 - 6 * t * t + 4, a2 = 3 * a0 - 6 * s * s + 4;
    t = v - j; s = 1 - t;
    let b0 = s * s * s, b3 = t * t * t, b1 = 3 * b3 - 6 * t * t + 4, b2 = 3 * b0 - 6 * s * s + 4;
    let k = (j - 1) * N + i - 1;
    let y = b0 * (a0 * D[k] + a1 * D[k + 1] + a2 * D[k + 2] + a3 * D[k + 3]); k += N;
    y += b1 * (a0 * D[k] + a1 * D[k + 1] + a2 * D[k + 2] + a3 * D[k + 3]); k += N;
    y += b2 * (a0 * D[k] + a1 * D[k + 1] + a2 * D[k + 2] + a3 * D[k + 3]); k += N;
    y += b3 * (a0 * D[k] + a1 * D[k + 1] + a2 * D[k + 2] + a3 * D[k + 3]);
    for (let q = 0; q < petak.length; q++) {
      const p = petak[q];
      if (x < p.x0 + p.sel || z < p.z0 + p.sel || x > p.x1 - 2 * p.sel || z > p.z1 - 2 * p.sel) continue;
      const E = p.data, n = p.nx;
      u = (x - p.x0) / p.sel; v = (z - p.z0) / p.sel; i = u | 0; j = v | 0;
      t = u - i; s = 1 - t;
      a0 = s * s * s; a3 = t * t * t; a1 = 3 * a3 - 6 * t * t + 4; a2 = 3 * a0 - 6 * s * s + 4;
      t = v - j; s = 1 - t;
      b0 = s * s * s; b3 = t * t * t; b1 = 3 * b3 - 6 * t * t + 4; b2 = 3 * b0 - 6 * s * s + 4;
      k = (j - 1) * n + i - 1;
      let e = b0 * (a0 * E[k] + a1 * E[k + 1] + a2 * E[k + 2] + a3 * E[k + 3]); k += n;
      e += b1 * (a0 * E[k] + a1 * E[k + 1] + a2 * E[k + 2] + a3 * E[k + 3]); k += n;
      e += b2 * (a0 * E[k] + a1 * E[k + 1] + a2 * E[k + 2] + a3 * E[k + 3]); k += n;
      e += b3 * (a0 * E[k] + a1 * E[k + 1] + a2 * E[k + 2] + a3 * E[k + 3]);
      y += e * p.skala;
    }
    return y / 36;
  }

  // Turunan B-spline satu kisi; menambah [dh/dx, dh/dz] ke g.
  const wa = new Float64Array(4), wb = new Float64Array(4), da = new Float64Array(4), db = new Float64Array(4);
  function bobot(t, w, d) {
    const s = 1 - t;
    w[0] = s * s * s / 6; w[3] = t * t * t / 6; w[1] = (3 * t * t * t - 6 * t * t + 4) / 6; w[2] = (3 * s * s * s - 6 * s * s + 4) / 6;
    d[0] = -s * s / 2; d[1] = (3 * t * t - 4 * t) / 2; d[2] = (-3 * t * t + 2 * t + 1) / 2; d[3] = t * t / 2;
  }
  function tambahLereng(E, n, u, v, skala, g) {
    const i = u | 0, j = v | 0;
    bobot(u - i, wa, da); bobot(v - j, wb, db);
    for (let q = 0; q < 4; q++) {
      const k = (j - 1 + q) * n + i - 1;
      g[0] += skala * wb[q] * (da[0] * E[k] + da[1] * E[k + 1] + da[2] * E[k + 2] + da[3] * E[k + 3]);
      g[1] += skala * db[q] * (wa[0] * E[k] + wa[1] * E[k + 1] + wa[2] * E[k + 2] + wa[3] * E[k + 3]);
    }
  }
  /** out = [dh/dx, dh/dz] */
  function lereng(x, z, out = [0, 0]) {
    out[0] = 0; out[1] = 0;
    const u = (x - X0) / S, v = (z - Z0) / S;
    tambahLereng(D, N, Math.min(uMaks, Math.max(1, u)), Math.min(uMaks, Math.max(1, v)), 1 / S, out);
    // Tinggi dijepit di luar jendela kisi, jadi di sana datar.
    if (u < 1 || u > N - 3) out[0] = 0;
    if (v < 1 || v > N - 3) out[1] = 0;
    for (let q = 0; q < petak.length; q++) {
      const p = petak[q];
      if (x < p.x0 + p.sel || z < p.z0 + p.sel || x > p.x1 - 2 * p.sel || z > p.z1 - 2 * p.sel) continue;
      tambahLereng(p.data, p.nx, (x - p.x0) / p.sel, (z - p.z0) / p.sel, p.skala / p.sel, out);
    }
    return out;
  }
  const g2 = [0, 0];
  function normal(x, z, out = [0, 1, 0]) {
    lereng(x, z, g2);
    const l = 1 / Math.sqrt(1 + g2[0] * g2[0] + g2[1] * g2[1]);
    out[0] = -g2[0] * l; out[1] = l; out[2] = -g2[1] * l;
    return out;
  }

  // ---------- bahan permukaan ----------
  const nA = m.permukaan.a.n, sA = m.permukaan.a.sel, nB = m.permukaan.b.n, sB = m.permukaan.b.sel;
  const A = new Uint8Array(nA * nA * 4), B = new Uint8Array(nB * nB * 4), lintang = new Float32Array(nB * nB);
  for (let c = 0; c < 4; c++) uraiByte(bPermukaan, c * nA * nA, nA, A, 4, c);
  const mB = 4 * nA * nA, tmp = new Uint8Array(nB * nB * 2);
  for (let c = 0; c < 4; c++) uraiByte(bPermukaan, mB + c * nB * nB, nB, B, 4, c);
  for (let c = 0; c < 2; c++) uraiByte(bPermukaan, mB + (4 + c) * nB * nB, nB, tmp, 2, c);
  for (let k = 0; k < lintang.length; k++) lintang[k] = (tmp[2 * k] + 256 * tmp[2 * k + 1] - 32768) / 500;

  /** Jarak bertanda ke tepi giling (m), positif di dalam; jenuh di luar -16..15,9. */
  function tepiGiling(x, z) {
    let u = (x - X0) / sA, v = (z - Z0) / sA;
    u = Math.min(nA - 1.001, Math.max(0, u)); v = Math.min(nA - 1.001, Math.max(0, v));
    const i = u | 0, j = v | 0, f = u - i, g = v - j, k = (j * nA + i) * 4, l = k + nA * 4;
    return ((A[k] * (1 - f) + A[k + 4] * f) * (1 - g) + (A[l] * (1 - f) + A[l + 4] * f) * g - 128) / 8;
  }
  function permukaan(x, z, out = {}) {
    let u = (x - X0) / sA, v = (z - Z0) / sA;
    u = Math.min(nA - 1.001, Math.max(0, u)); v = Math.min(nA - 1.001, Math.max(0, v));
    let i = u | 0, j = v | 0, f = u - i, g = v - j, k = (j * nA + i) * 4, l = k + nA * 4;
    let a = (1 - f) * (1 - g), b = f * (1 - g), c = (1 - f) * g, d = f * g;
    const tepi = (A[k] * a + A[k + 4] * b + A[l] * c + A[l + 4] * d - 128) / 8;
    out.bubuk = (A[k + 1] * a + A[k + 5] * b + A[l + 1] * c + A[l + 5] * d) / 255;
    out.es = (A[k + 2] * a + A[k + 6] * b + A[l + 2] * c + A[l + 6] * d) / 255;
    out.batu = (A[k + 3] * a + A[k + 7] * b + A[l + 3] * c + A[l + 7] * d) / 255;
    u = Math.min(nB - 1.001, Math.max(0, (x - X0) / sB)); v = Math.min(nB - 1.001, Math.max(0, (z - Z0) / sB));
    i = u | 0; j = v | 0; f = u - i; g = v - j; k = (j * nB + i) * 4; l = k + nB * 4;
    a = (1 - f) * (1 - g); b = f * (1 - g); c = (1 - f) * g; d = f * g;
    out.gundukan = (B[k] * a + B[k + 4] * b + B[l] * c + B[l + 4] * d) / 255;
    out.hutan = (B[k + 1] * a + B[k + 5] * b + B[l + 1] * c + B[l + 5] * d) / 255;
    const q = Math.round(v) * nB + Math.round(u);
    out.arahGiling = (B[q * 4 + 2] / 255) * TAU;
    out.jalur = B[q * 4 + 3];
    out.lintang = lintang[q];
    out.giling = halus(-0.8, 1.2, tepi) * (1 - halus(0.4, 0.7, out.gundukan));
    return out;
  }

  // ---------- instance ----------
  function uraiTitik(byte, { jumlah: n, skalaMaks }) {
    const out = new Float32Array(n * 5), lebar = N * S - S;
    for (let k = 0; k < n; k++) {
      out[k * 5] = X0 + ((byte[k] + 256 * byte[n + k]) / 65535) * lebar;
      out[k * 5 + 1] = Z0 + ((byte[2 * n + k] + 256 * byte[3 * n + k]) / 65535) * lebar;
      out[k * 5 + 2] = (byte[4 * n + k] / 255) * skalaMaks;
      out[k * 5 + 3] = (byte[5 * n + k] / 255) * TAU;
      out[k * 5 + 4] = byte[6 * n + k];
    }
    return out;
  }

  const pohon = uraiTitik(bPohon, m.pohon), batu = uraiTitik(bBatu, m.batu);
  return {
    elevasiDasar: m.elevasiDasar, batas: m.batas,
    tinggi, normal, lereng, permukaan, tepiGiling,
    jalur: m.jalur, lift: m.lift, taman: m.taman, bangunan: m.bangunan, rambu: m.rambu,
    pohon, batu, // titik mentah; yang terlihat dan padat ada di hutan dan batuan
    hutan: susunHutan(pohon, tinggi, normal, m.jalur), batuan: susunBatu(batu, bentukBatu(jenisBatu, jalaBatu), tinggi, normal),
    acuan: m.acuan,
    data: {
      dasar: { n: N, sel: S, x0: X0, z0: Z0, tinggi: D },
      petak,
      permukaanA: { n: nA, sel: sA, isi: A }, // RGBA: sdf giling, bubuk, es, batu
      permukaanB: { n: nB, sel: sB, isi: B }, // RGBA: gundukan, hutan, arah giling, id jalur
      lintang: { n: nB, sel: sB, isi: lintang },
    },
  };
}
