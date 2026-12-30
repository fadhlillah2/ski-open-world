// Tahap sesudah bercak.mjs: membuka saku antarbatu yang tertutup rapat, tempat pemain bisa terkurung.
// Di tiap saku satu batu lepas, yang terkecil yang membukanya, diciutkan sampai tak menyembul; nomor batu lain tidak bergeser.
// Pakai: node alat/medan/saku.mjs   (boleh diulang; menulis ulang public/aset/medan/batu.bin)
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { muatMedan } from '../../public/js/dunia/medan.js';
import { batangHutan, bentukBatu, susunBatu } from '../../public/js/dunia/tumbuhan.js';
import { buatTabrakan } from '../../public/js/render/properti/tabrakan.js';

const aset = (n) => new URL(`../../public/aset/${n}`, import.meta.url);
const medan = await muatMedan(), { batu, batuan } = medan, n = batu.length / 5, jala = readFileSync(aset('batu/batu.bin'));
const bentuk = bentukBatu(JSON.parse(readFileSync(aset('batu/batu.json'), 'utf8')), new Uint8Array(jala).buffer);
const t = buatTabrakan(), milik = new Map();
batangHutan(medan.hutan, (x, z, r) => { if (r > 0) t.tambah({ x, z, r, jenis: 'pohon' }); });
for (const o of batuan.padat) milik.set(`${o.x},${o.z}`, t.tambah(o));
// Kotak padat batu lepas nomor i; bentuknya bergantung pada sisa bagi nomornya, jadi disusun bersama pendahulunya.
const susun = (dari, sampai) => susunBatu(batu.slice(dari * 5, sampai * 5), bentuk, medan.tinggi, medan.normal).padat;
const kotak = (i) => susun(i - (i % 5), i + 1).slice(susun(i - (i % 5), i).length).map((o) => milik.get(`${o.x},${o.z}`)).filter(Boolean);

const BADAN = 0.28, SEL = 0.3, SISI = 30, TEPI = 9, W = Math.round((SISI + 2 * TEPI) / SEL);
// Saku di satu petak: gerombol sel yang muat badan pemain tetapi tak sampai ke tepi jendelanya.
function cari(a, b) {
  const x0 = a * SISI - TEPI, z0 = b * SISI - TEPI, isi = new Uint8Array(W * W), saku = [];
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) isi[j * W + i] = t.terdekat(x0 + i * SEL, z0 + j * SEL, BADAN) ? 0 : 1;
  for (let s = 0; s < W * W; s++) {
    if (!isi[s]) continue;
    const tumpuk = [s], sel = [];
    let luar = false;
    isi[s] = 0;
    while (tumpuk.length) {
      const k = tumpuk.pop(), i = k % W, j = (k - i) / W;
      sel.push([x0 + i * SEL, z0 + j * SEL]);
      if (!i || !j || i === W - 1 || j === W - 1) { luar = true; continue; }
      for (const d of [k - 1, k + 1, k - W, k + W]) if (isi[d]) { isi[d] = 0; tumpuk.push(d); }
    }
    if (!luar && sel.length * SEL * SEL > 0.25) saku.push(sel);
  }
  return saku;
}

const lepas = Array.from({ length: n }, (_, i) => i).filter((i) => batuan.jenis[i] < 5);
const petak = new Map();
for (const i of lepas) { const k = [Math.floor(batu[i * 5] / SISI), Math.floor(batu[i * 5 + 1] / SISI)]; petak.set(k.join(), k); }
const ciut = new Set();
let sisa = 0;
for (const [a, b] of petak.values()) for (let ulang = 0, saku; (saku = cari(a, b)).length > 0; ulang++) {
  const [x, z] = saku[0][0], dekat = lepas.filter((i) => !ciut.has(i) && saku[0].some(([u, v]) => Math.hypot(batu[i * 5] - u, batu[i * 5 + 1] - v) < 0.5 * batu[i * 5 + 2] + 1)).sort((i, j) => batu[i * 5 + 2] - batu[j * 5 + 2]);
  const kena = dekat.find((i) => {
    const o = kotak(i);
    if (!o.length) return false;
    t.buang(o);
    if (cari(a, b).length < saku.length) return true;
    for (const p of o) milik.set(`${p.x},${p.z}`, t.tambah(p));
    return false;
  });
  if (kena === undefined || ulang > 20) { sisa += saku.length; console.log(`tak terbuka: ${x.toFixed(0)}, ${z.toFixed(0)}`); break; }
  ciut.add(kena);
}
const isi = gunzipSync(readFileSync(aset('medan/batu.bin')));
for (const i of ciut) isi[4 * n + i] = 3;
writeFileSync(aset('medan/batu.bin'), gzipSync(isi, { level: 9 }));
console.log(`${ciut.size} batu diciutkan, ${sisa} saku tersisa`);
