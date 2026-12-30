// Menyederhanakan batu pindaian CC0 Poly Haven jadi tiga LOD plus teduh per verteks.
// Pakai: node alat/vegetasi/batu.mjs DIR_UNDUH DIR_KELUAR   ->  batu.bin + batu.json
// Verteks 16 bait: posisi f32x3, normal i8x3, teduh i8 (0..127). Y ke atas, y=0 garis tanah, muka tebing ke +Z.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { MeshoptSimplifier } from '../../node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js';

const [unduh, keluar] = process.argv.slice(2);
if (!keluar) { console.error('Pakai: node batu.mjs DIR_UNDUH DIR_KELUAR'); process.exit(2); }
// nama, folder, indeks jala, segitiga per LOD, ambles (bagian tinggi yang terbenam), tebing
const DAFTAR = [
  ['bongkah', 'm_boulder_01', 0, [2600, 500, 110], 0.12, false],
  ['tumpuk', 'm_namaqualand_boulder_02', 0, [2800, 560, 120], 0.06, false],
  ['sudut', 'm_namaqualand_boulder_03', 0, [2200, 420, 90], 0.10, false],
  ['pipih', 'm_namaqualand_boulder_05', 0, [1800, 360, 80], 0.12, false],
  ['bulat', 'm_rock_moss_set_01', 3, [1800, 360, 80], 0.35, false],
  ['tebing', 'm_namaqualand_cliff_02', 0, [6000, 1400, 320], 0.05, true],
  ['lapis', 'm_mountainside', 0, [6000, 1300, 300], 0.05, true],
  ['susun', 'm_namaqualand_cliff_01', 0, [4000, 900, 200], 0.06, true],
];
await MeshoptSimplifier.ready;

async function muat(folder, k) {
  const dir = `${unduh}/${folder}`;
  const nama = await readdir(dir);
  const g = JSON.parse(await readFile(`${dir}/${nama.find((n) => n.endsWith('.gltf'))}`));
  const bin = await readFile(`${dir}/${nama.find((n) => n.endsWith('.bin'))}`);
  const baca = (i) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView];
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
    const n = a.count * { SCALAR: 1, VEC3: 3 }[a.type];
    const awal = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return new T(bin.buffer.slice(awal, awal + n * T.BYTES_PER_ELEMENT));
  };
  const p = g.meshes[k].primitives[0];
  return { pos: baca(p.attributes.POSITION), nor: baca(p.attributes.NORMAL), idx: Uint32Array.from(baca(p.indices)) };
}

// Menyatukan verteks sekoordinat (jahitan uv) dan merata-ratakan normalnya.
function las({ pos, nor, idx }) {
  const peta = new Map(), P = [], N = [];
  const baru = new Uint32Array(pos.length / 3);
  for (let i = 0; i < baru.length; i++) {
    const k = [0, 1, 2].map((c) => Math.round(pos[i * 3 + c] * 1e4)).join();
    let j = peta.get(k);
    if (j === undefined) { peta.set(k, j = P.length / 3); P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); N.push(0, 0, 0); }
    for (let c = 0; c < 3; c++) N[j * 3 + c] += nor[i * 3 + c];
    baru[i] = j;
  }
  const I = [];
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [baru[idx[t]], baru[idx[t + 1]], baru[idx[t + 2]]];
    if (a !== b && b !== c && a !== c) I.push(a, b, c);
  }
  for (let j = 0; j < N.length; j += 3) { const l = Math.hypot(N[j], N[j + 1], N[j + 2]) || 1; N[j] /= l; N[j + 1] /= l; N[j + 2] /= l; }
  return { pos: new Float32Array(P), nor: new Float32Array(N), idx: new Uint32Array(I) };
}

// Teduh: bagian 48 arah belahan yang tak terhalang jala kasar dalam jarak r, tanah ikut menghalangi.
function teduh(P, N, pos, idx, r) {
  const arah = [];
  for (let k = 0; k < 48; k++) { const y = 1 - (2 * k + 1) / 48, a = k * 2.399963, s = Math.sqrt(1 - y * y); arah.push([Math.cos(a) * s, y, Math.sin(a) * s]); }
  const hasil = new Float32Array(P.length / 3);
  for (let i = 0; i < hasil.length; i++) {
    let buka = 0, total = 0;
    const n = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
    const o = [0, 1, 2].map((c) => P[i * 3 + c] + n[c] * r * 0.015);
    for (const d of arah) {
      const w = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
      if (w <= 0) continue;
      total += w;
      let kena = d[1] < 0 && o[1] / -d[1] < r;
      for (let t = 0; t < idx.length && !kena; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
        const e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], e2 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
        const q = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
        const det = e1[0] * q[0] + e1[1] * q[1] + e1[2] * q[2];
        if (Math.abs(det) < 1e-12) continue;
        const s = [o[0] - pos[a], o[1] - pos[a + 1], o[2] - pos[a + 2]];
        const u = (s[0] * q[0] + s[1] * q[1] + s[2] * q[2]) / det;
        if (u < 0 || u > 1) continue;
        const k = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
        const v = (d[0] * k[0] + d[1] * k[1] + d[2] * k[2]) / det;
        if (v < 0 || u + v > 1) continue;
        const j = (e2[0] * k[0] + e2[1] * k[1] + e2[2] * k[2]) / det;
        kena = j > r * 0.01 && j < r;
      }
      if (!kena) buka += w;
    }
    hasil[i] = buka / total;
  }
  return hasil;
}

const potong = [], varian = [];
let letak = 0;
const tambah = (u8) => { const o = letak; potong.push(u8); letak += u8.byteLength; const sisa = -letak & 3; if (sisa) { potong.push(new Uint8Array(sisa)); letak += sisa; } return o; };
for (const [nama, folder, k, target, ambles, tebing] of DAFTAR) {
  const m = las(await muat(folder, k));
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < m.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], m.pos[i]); hi[i % 3] = Math.max(hi[i % 3], m.pos[i]); }
  const dasar = lo[1] + (hi[1] - lo[1]) * ambles;
  const tengah = [(lo[0] + hi[0]) / 2, dasar, (lo[2] + hi[2]) / 2];
  for (let i = 0; i < m.pos.length; i++) m.pos[i] -= tengah[i % 3];
  const r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
  const [kasar] = MeshoptSimplifier.simplify(m.idx, m.pos, 3, 700 * 3, 1);
  const lod = [];
  for (const t of target) {
    const [idx] = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, m.nor, 3, [0.4, 0.4, 0.4], null, t * 3, 1);
    const baru = new Map(), I = new Uint16Array(idx.length);
    idx.forEach((v, i) => { if (!baru.has(v)) baru.set(v, baru.size); I[i] = baru.get(v); });
    const P = new Float32Array(baru.size * 3), N = new Float32Array(baru.size * 3);
    for (const [v, j] of baru) for (let c = 0; c < 3; c++) { P[j * 3 + c] = m.pos[v * 3 + c]; N[j * 3 + c] = m.nor[v * 3 + c]; }
    const T = teduh(P, N, m.pos, kasar, r * 0.8);
    const buf = new ArrayBuffer(baru.size * 16), f = new Float32Array(buf), b = new Int8Array(buf);
    for (let j = 0; j < baru.size; j++) {
      for (let c = 0; c < 3; c++) { f[j * 4 + c] = P[j * 3 + c]; b[j * 16 + 12 + c] = Math.round(N[j * 3 + c] * 127); }
      b[j * 16 + 15] = Math.round(T[j] * 127);
    }
    lod.push({ verteks: [tambah(new Uint8Array(buf)), baru.size], indeks: [tambah(new Uint8Array(I.buffer)), idx.length] });
  }
  varian.push({ nama, tebing, radius: +(Math.max(hi[0] - lo[0], hi[2] - lo[2]) / 2).toFixed(3), tinggi: +(hi[1] - dasar).toFixed(3), bola: +r.toFixed(3), lod });
  console.log(nama, 'segitiga', lod.map((l) => l.indeks[1] / 3), 'radius', varian.at(-1).radius, 'tinggi', varian.at(-1).tinggi);
}
await writeFile(`${keluar}/batu.bin`, Buffer.concat(potong));
await writeFile(`${keluar}/batu.json`, JSON.stringify({ varian }));
console.log('bait', letak);
