// Siapa saja yang berski di gunung: kemahiran, kebiasaan, dan pakaian tiap orang, dari benih acak.
import { campur } from '../fisika/mat.js';
import { PAKAIAN } from '../karakter/warna.js';

// km = rentang kemahiran, v = laju nyaman (m/s), nilai = tingkat jalur [termudah, tersulit, kesukaan], koridor = lebar belokan (m),
// henti = jarak antaristirahat (m), jeda = lama istirahat (s)
export const JENIS = {
  pemula: { km: [0.1, 0.26], v: [3.6, 5.2], nilai: [0, 0, 0], koridor: [9, 14], jenis: ['pendek'], henti: [160, 420], jeda: [12, 45] },
  keluarga: { km: [0.45, 0.65], v: [5.2, 7], nilai: [0, 1, 0], koridor: [8, 14], jenis: ['pendek', 'campur'], henti: [350, 800], jeda: [15, 50] },
  menengah: { km: [0.5, 0.75], v: [8, 11.5], nilai: [0, 2, 1], koridor: [10, 18], jenis: ['campur', 'pendek'], henti: [450, 1100], jeda: [10, 40] },
  ahli: { km: [0.85, 0.97], v: [13, 18], nilai: [1, 3, 2], koridor: [16, 28], jenis: ['panjang', 'campur'], henti: [900, 2400], jeda: [8, 25] },
  taman: { km: [0.75, 0.93], v: [9, 11], nilai: [1, 1, 1], koridor: [8, 12], jenis: ['campur'], henti: [300, 900], jeda: [15, 60] },
  pelatih: { km: [0.95, 0.97], v: [4.6, 5.8], nilai: [0, 1, 0], koridor: [12, 18], jenis: ['pendek'], henti: [140, 320], jeda: [20, 45] },
  murid: { km: [0.16, 0.36], v: [4.6, 5.8], nilai: [0, 1, 0], koridor: [12, 18], jenis: ['pendek'], henti: [140, 320], jeda: [20, 45] },
};

const JAKET = [0xb3262b, 0x1f4e8c, 0x2b2f36, 0xd98a1f, 0x2e6b4a, 0xe3ddd0, 0x6b3a6e, 0x2f8f9d, 0xc44d2a, 0x4a5a3a, 0xe2b93b, 0x7a8894, 0x8c1f3f, 0x35557a];
const CELANA = [0x23262b, 0x2b2f36, 0x3a4048, 0x1f2f45, 0x5a5348, 0x7a1f24, 0x2f4a3a, 0xc9c3b4, 0x23262b, 0x2b2f36];
const HELM = [0x1c1e21, 0xe8e6e0, 0x2b2f36, 0x8c1f24, 0x1f4e8c, 0x6f7780, 0x1c1e21];
const KACA = ['biru', 'emas', 'hitam', 'merah', 'hijau'];
const SKI = [0xc4231f, 0x1a5fb4, 0x17181b, 0xe2b93b, 0xe8e6e0, 0x2f8f6d, 0xd9641f];

// [jaket, celana] yang akan dipilih karakter.acak(benih) (karakter/karakter.js): kalau rumus di sana berubah, di sini juga.
const SETELAN = Object.keys(PAKAIAN).filter((n) => n !== 'pelatih');
export function setelanAcak(benih) {
  const r = (k) => { const x = Math.sin((benih + 1) * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }, pilih = (k) => SETELAN[Math.floor(r(k) * SETELAN.length)];
  return [pilih(0), pilih(r(8) < 0.5 ? 9 : 0)];
}

export function buatPakaian(acak, jenis) {
  const pilih = (a) => a[Math.floor(acak() * a.length)];
  const jaket = jenis === 'pelatih' ? 0xb3171c : pilih(JAKET);
  let kedua = pilih(JAKET);
  if (acak() < 0.45) kedua = jaket;
  return {
    jaket, jaket2: jenis === 'pelatih' ? 0xf0ece4 : kedua, celana: jenis === 'pelatih' ? 0x1c1e21 : pilih(CELANA), helm: pilih(HELM), sarung: acak() < 0.8 ? 0x1c1e21 : pilih(JAKET),
    kaca: pilih(KACA), ski: pilih(SKI), sepatu: pilih([0x1c1e21, 0xe8e6e0, 0x8c1f24]),
    rompi: null, ransel: jenis !== 'murid' && acak() < 0.22 ? pilih(JAKET) : null, nomor: null,
  };
}

// kembar(benih): setelannya sudah dipakai orang lain, cari yang lain.
export function buatOrang(id, jenis, acak, { anak = false, kembar = () => false, v = null } = {}) {
  const J = JENIS[jenis], r = ([a, b]) => campur(a, b, acak());
  const kemahiran = anak ? 0.22 + 0.25 * acak() : r(J.km);
  // skala = tinggi badan terhadap karakter bawaan (1,84 m).
  const skala = jenis === 'murid' ? 0.64 + 0.32 * acak() : anak ? 0.66 + 0.16 * acak() : 0.88 + 0.13 * acak();
  const agresif = campur(0.15, 0.85, acak()) * campur(0.6, 1.1, kemahiran), sikap = acak();
  let benih = 1 + Math.floor(acak() * 1e6);
  while (kembar(benih)) benih++;
  return {
    id, jenis, anak, skala, laju: v ?? r(J.v), koridor: r(J.koridor), belokan: J.jenis[Math.floor(acak() * J.jenis.length)],
    // tubuh -> buatSki, gaya -> buatGerak
    tubuh: { kemahiran, massa: Math.round(82 * skala ** 2.4), sikap, agresif, benih, pemaaf: campur(0.55, 0.9, kemahiran) },
    gaya: {
      kemahiran, sikap, agresif, benih, tanganTinggi: acak() * 2 - 1, tanganLebar: acak() * 2 - 1,
      bungkuk: (acak() - 0.35) * (1.2 - kemahiran), tongkat: !(anak ? acak() < 0.6 : skala < 0.74), // murid terkecil belum memakai tongkat
    },
    pakaian: buatPakaian(acak, jenis),
  };
}

// Susunan rombongan untuk n orang: kira-kira satu kelas, dua keluarga, beberapa pasangan, sisanya sendiri.
export function susunRombongan(n, acak) {
  const g = [];
  let sisa = n;
  const isi = (jenis, ukuran, sifat = {}) => { if (sisa <= 0) return; ukuran = Math.min(ukuran, sisa); g.push({ jenis, ukuran, ...sifat }); sisa -= ukuran; };
  for (let k = 0; k < Math.max(1, Math.round(n / 30)); k++) isi('pelatih', 5 + Math.floor(acak() * 3));
  for (let k = 0; k < Math.max(1, Math.round(n / 22)); k++) isi('keluarga', 3 + Math.floor(acak() * 2));
  const urut = ['taman', 'ahli', 'menengah', 'pemula', 'menengah', 'ahli', 'menengah', 'taman', 'menengah', 'pemula', 'ahli'];
  for (let k = 0; sisa > 0; k++) {
    const jenis = urut[k % urut.length];
    isi(jenis, acak() < 0.42 ? 2 + (acak() < 0.3 ? 1 : 0) : 1);
  }
  return g;
}
