// Kemasan model properti: hasil RESEP dipanggang di Node (alat/properti/panggang.mjs) supaya muat tidak menghitung ulang bentuk dan oklusi.
import * as THREE from 'three';

const ATRIBUT = [['position', 3, 'i2'], ['normal', 4, 'i1'], ['uv', 2, 'i2'], ['warna', 4, 'u1'], ['bahan', 4, 'u1']];
const SKALA = { position: 1000, uv: 400 }; // posisi dalam milimeter
const JENIS_ARRAY = { i1: Int8Array, u1: Uint8Array, i2: Int16Array, u2: Uint16Array, u4: Uint32Array };

// daftar: [{ nama, lod, bagian: 'padat'|'kaca', geometri }] -> Uint8Array (belum dimampatkan)
export function kemasModel(daftar) {
  const kepala = [], isi = [];
  let mulai = 0;
  const tulis = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.length % 4)) % 4; isi.push(b, new Uint8Array(pad)); const m = mulai; mulai += b.length + pad; return m; };
  for (const { nama, lod, bagian, geometri: g } of daftar) {
    const v = g.attributes.position.count, k = { nama, lod, bagian, v, i: g.index.count, letak: [] };
    for (const [n, u, tipe] of ATRIBUT) {
      const a = g.attributes[n].array;
      if (tipe === 'i2') { const q = Int16Array.from(a, (x) => Math.round(x * SKALA[n])); if (a.some((x) => Math.abs(x) * SKALA[n] > 32767)) throw new Error(`${nama}: ${n} di luar jangkauan`); k.letak.push(tulis(q)); } else k.letak.push(tulis(a));
      if (g.attributes[n].itemSize !== u) throw new Error(`${nama}: ${n}`);
    }
    const nor = g.attributes.normal.array;
    for (let c = 0; c < nor.length; c += 4) if (!nor[c] && !nor[c + 1] && !nor[c + 2]) throw new Error(`${nama} lod ${lod}: normal nol di titik ${c / 4}`);
    k.letak.push(tulis(v > 65535 ? new Uint32Array(g.index.array) : new Uint16Array(g.index.array)));
    kepala.push(k);
  }
  const j = new TextEncoder().encode(JSON.stringify(kepala)), awal = 4 + j.length + ((4 - (j.length % 4)) % 4), out = new Uint8Array(awal + mulai);
  new DataView(out.buffer).setUint32(0, j.length, true);
  out.set(j, 4);
  let o = awal;
  for (const b of isi) { out.set(b, o); o += b.length; }
  return out;
}

export async function muatModel(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Model properti gagal dimuat (${r.status})`);
  const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const nj = new DataView(b).getUint32(0, true), awal = 4 + nj + ((4 - (nj % 4)) % 4), hasil = new Map();
  for (const k of JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, nj)))) {
    hasil.set(`${k.nama}/${k.lod}/${k.bagian}`, () => {
      const g = new THREE.BufferGeometry();
      ATRIBUT.forEach(([n, u, tipe], c) => {
        const a = new JENIS_ARRAY[tipe](b, awal + k.letak[c], k.v * u);
        g.setAttribute(n, tipe === 'i2' ? new THREE.BufferAttribute(Float32Array.from(a, (x) => x / SKALA[n]), u) : new THREE.BufferAttribute(a, u, true));
      });
      g.setIndex(new THREE.BufferAttribute(new (k.v > 65535 ? Uint32Array : Uint16Array)(b, awal + k.letak[ATRIBUT.length], k.i), 1));
      return g;
    });
  }
  // Mengembalikan { padat, kaca? } seperti RESEP, berupa geometri.
  return (nama, lod) => { const padat = hasil.get(`${nama}/${lod}/padat`); if (!padat) throw new Error(`Model properti ${nama} lod ${lod} tidak ada; jalankan alat/properti/panggang.mjs`); return { padat: padat(), kaca: hasil.get(`${nama}/${lod}/kaca`)?.() }; };
}
