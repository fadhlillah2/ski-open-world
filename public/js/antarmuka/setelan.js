// Pengaturan pemain dan papan waktu, disimpan di localStorage. Tidak menyentuh DOM supaya bisa diuji di Node.
import { simpananBrowser } from '../masukan/simpanan.js';

export const WARNA = [
  { nilai: '#c4202b', teks: 'Merah' },
  { nilai: '#e2711d', teks: 'Jingga' },
  { nilai: '#e8b71a', teks: 'Kuning' },
  { nilai: '#2f7d4f', teks: 'Hijau' },
  { nilai: '#1f8a9c', teks: 'Toska' },
  { nilai: '#1e5aa8', teks: 'Biru' },
  { nilai: '#1d2f4f', teks: 'Biru tua' },
  { nilai: '#7a2e4d', teks: 'Anggur' },
  { nilai: '#8d9499', teks: 'Abu-abu' },
  { nilai: '#1c1f22', teks: 'Hitam' },
  { nilai: '#e9ebea', teks: 'Putih' },
];

// Kunci paket di karakter/karakter.js; 'sendiri' berarti warna jaket, celana, dan helm dipilih satu per satu.
const PAKET = ['sendiri', 'biruKrem', 'merahArang', 'zaitunPasir', 'abuMarun', 'kuningBiru', 'toskaAbu', 'langitMerah', 'hitamBata', 'pasirZaitun', 'hijauArang', 'oranyeBiru'];

const pecahan = { min: 0, max: 1, langkah: 0.1 };
export const SETELAN = {
  bahasa: { bawaan: 'id', opsi: ['id', 'en'] },
  kondisi: { bawaan: 'pagi', opsi: ['pagi', 'senja', 'mendung', 'salju'] },
  mutu: { bawaan: 'tinggi', opsi: ['ringan', 'sedang', 'tinggi', 'ultra'] },
  rupa: { bawaan: 'saku', opsi: ['saku', 'jernih'] },
  suaraUtama: { bawaan: 0.8, ...pecahan },
  suaraAngin: { bawaan: 0.8, ...pecahan },
  suaraSki: { bawaan: 1, ...pecahan },
  suaraSekitar: { bawaan: 0.8, ...pecahan },
  guncangan: { bawaan: 1, ...pecahan },
  blur: { bawaan: 1, ...pecahan },
  bantuanBelok: { bawaan: false, opsi: [false, true] },
  ukuranTeks: { bawaan: 1, opsi: [1, 1.15, 1.3] },
  getar: { bawaan: 1, ...pecahan },
  pakaian: { bawaan: 'biruKrem', opsi: PAKET },
  jaket: { bawaan: '#c4202b', opsi: WARNA.map((w) => w.nilai) },
  celana: { bawaan: '#1c1f22', opsi: WARNA.map((w) => w.nilai) },
  helm: { bawaan: '#e9ebea', opsi: WARNA.map((w) => w.nilai) },
};

const KUNCI = 'ski.setelan.1';
const KUNCI_WAKTU = 'ski.waktu.1';
const PAPAN_ISI = 5;

function sah(nama, nilai) {
  const s = SETELAN[nama];
  if (!s) return false;
  return s.opsi ? s.opsi.includes(nilai) : typeof nilai === 'number' && nilai >= s.min && nilai <= s.max;
}

function baca(simpan, kunci) {
  try {
    const isi = JSON.parse(simpan?.getItem(kunci) ?? '{}');
    return isi && typeof isi === 'object' ? isi : {};
  } catch {
    return {};
  }
}

function tulis(simpan, kunci, isi) {
  try {
    simpan?.setItem(kunci, JSON.stringify(isi));
  } catch {
    // Penyimpanan penuh atau diblokir; simpananBrowser() memegangnya di memori.
  }
}

// bahasaBrowser = navigator.language; menentukan bahasa selama pemain belum memilih.
export function buatSetelan({ simpan = simpananBrowser(), kurangiGerak = false, bahasaBrowser = 'id' } = {}) {
  const isi = Object.fromEntries(Object.entries(SETELAN).map(([k, s]) => [k, s.bawaan]));
  isi.bahasa = /^id\b/i.test(bahasaBrowser) ? 'id' : 'en';
  if (kurangiGerak) Object.assign(isi, { guncangan: 0.2, blur: 0 });
  for (const [k, v] of Object.entries(baca(simpan, KUNCI))) if (sah(k, v)) isi[k] = v;
  const pendengar = new Set();
  function ubah(nama, nilai) {
    if (!sah(nama, nilai)) throw new Error(`Setelan tidak sah: ${nama}=${nilai}`);
    // Hanya kunci ini: isi juga memuat nilai dari URL dan setelan sistem, yang bukan pilihan pemain.
    tulis(simpan, KUNCI, { ...baca(simpan, KUNCI), [nama]: nilai });
    if (isi[nama] !== nilai) {
      isi[nama] = nilai;
      for (const f of pendengar) f(nama, nilai, isi);
    }
    if (['jaket', 'celana', 'helm'].includes(nama)) ubah('pakaian', 'sendiri');
  }
  return {
    isi,
    ubah,
    dengar(f) {
      pendengar.add(f);
      return () => pendengar.delete(f);
    },
  };
}

export const MEDALI = ['emas', 'perak', 'perunggu'];
// acuan = ACUAN[id] dari balap/acuan.js, atau null bila balapan itu tak bermedali.
export const medaliUntuk = (acuan, waktu) => MEDALI.find((m) => waktu <= acuan?.[m]) ?? null;

// Medali di atas yang sekarang dan kekurangannya; dibulatkan ke atas supaya tidak pernah tertulis 0,00.
export function medaliBerikut(acuan, medali, waktu) {
  const nama = MEDALI[(medali ? MEDALI.indexOf(medali) : MEDALI.length) - 1];
  return acuan && nama ? { nama, detik: Math.ceil((waktu - acuan[nama]) * 100 - 1e-6) / 100 } : null;
}

// Batas tanggal yang bisa ditulis Date; di luarnya Intl.DateTimeFormat melempar.
const catatanSah = (c) => Number.isFinite(c?.waktu) && c.waktu > 0 && Number.isFinite(c.tanggal) && Math.abs(c.tanggal) <= 8.64e15;
export function bacaWaktu(simpan, id) {
  const daftar = baca(simpan, KUNCI_WAKTU)[id];
  return Array.isArray(daftar) ? daftar.filter(catatanSah).slice(0, PAPAN_ISI) : [];
}

// Memulangkan papan terbaru dan urutan catatan ini (0 = rekor, -1 = di luar papan).
export function catatWaktu(simpan, id, waktu, tanggal = Date.now()) {
  const catatan = { waktu, tanggal };
  const daftar = [...bacaWaktu(simpan, id), catatan].sort((a, b) => a.waktu - b.waktu).slice(0, PAPAN_ISI);
  tulis(simpan, KUNCI_WAKTU, { ...baca(simpan, KUNCI_WAKTU), [id]: daftar });
  return { daftar, urutan: daftar.indexOf(catatan) };
}
