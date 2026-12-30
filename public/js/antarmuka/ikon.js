// Semua gambar kecil antarmuka: tombol, cakram jalur, lift, cuaca. Tiap fungsi memulangkan teks SVG.
import { t } from './bahasa.js';

let tataLetak = null;
globalThis.navigator?.keyboard?.getLayoutMap?.().then((m) => { tataLetak = m; }, () => {});

export const aman = (teks) => String(teks).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const svg = (lebar, isi, judul) =>
  `<svg class="ikon tombol" viewBox="0 0 ${lebar} 32" style="width:${lebar / 32}em" role="img" aria-label="${aman(judul)}">${isi}</svg>`;

const NAMA_PAPAN = {
  Space: 'Spasi', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt',
  Enter: 'Enter', NumpadEnter: 'Enter', Escape: 'Esc', Tab: 'Tab', Backspace: 'Hapus', CapsLock: 'Caps',
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`',
};
const PUTAR_PANAH = { ArrowUp: 0, ArrowRight: 90, ArrowDown: 180, ArrowLeft: 270 };
const NAMA_PANAH = { ArrowUp: 'panah atas', ArrowRight: 'panah kanan', ArrowDown: 'panah bawah', ArrowLeft: 'panah kiri' };

function tutPapan(kode) {
  const panah = PUTAR_PANAH[kode];
  if (panah !== undefined) {
    return svg(32, `<rect class="badan" x="2" y="2" width="28" height="28" rx="5"/><path class="garis" transform="rotate(${panah} 16 16)" d="M16 23V9.5M10.5 15 16 9.5l5.5 5.5"/>`, t(NAMA_PANAH[kode]));
  }
  const huruf = (/^Key/.test(kode) && (tataLetak?.get(kode) ?? kode.slice(3)).toUpperCase())
    || (NAMA_PAPAN[kode] && t(NAMA_PAPAN[kode])) || kode.replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
  const lebar = huruf.length < 2 ? 32 : 20 + huruf.length * 9.5;
  return svg(lebar, `<rect class="badan" x="2" y="2" width="${lebar - 4}" height="28" rx="5"/><text x="${lebar / 2}" y="22" font-size="${huruf.length < 2 ? 18 : 16}">${aman(huruf)}</text>`, t('tombol {tuts}', { tuts: huruf }));
}

const BULAT = '<circle class="badan" cx="16" cy="16" r="14"/>';
const MUKA = {
  xbox: ['A', 'B', 'X', 'Y'].map((h) => [h, `${BULAT}<text x="16" y="22.5" font-size="18">${h}</text>`]),
  playstation: [
    ['silang', `${BULAT}<path class="garis" d="m10.5 10.5 11 11m0-11-11 11"/>`],
    ['lingkaran', `${BULAT}<circle class="garis" cx="16" cy="16" r="6.5"/>`],
    ['kotak', `${BULAT}<rect class="garis" x="10.5" y="10.5" width="11" height="11"/>`],
    ['segitiga', `${BULAT}<path class="garis" d="m16 9 7 12H9z"/>`],
  ],
};
const BAHU = { xbox: ['LB', 'RB', 'LT', 'RT'], playstation: ['L1', 'R1', 'L2', 'R2'] };
const arahPad = (putar) =>
  `<path class="badan" d="M11.5 3h9v8.500h8.500v9h-8.500V29h-9v-8.500H3v-9h8.500z"/><path class="isi" transform="rotate(${putar} 16 16)" d="M13 5h6v5l-3 3-3-3z"/>`;
const stik = (huruf) => `<circle class="badan" cx="16" cy="16" r="14"/><circle class="garis tipis" cx="16" cy="16" r="9.500"/><text x="16" y="20.500" font-size="13">${huruf}</text>`;

function tutPad(perangkat, kode) {
  const tombol = (nama) => t('tombol {nama}', { nama });
  if (kode === 'stikKiri') return svg(32, stik('L'), t('stik kiri'));
  if (kode === 'stikKanan') return svg(32, stik('R'), t('stik kanan'));
  if (kode < 4) return svg(32, MUKA[perangkat][kode][1], tombol(t(MUKA[perangkat][kode][0])));
  if (kode < 8) {
    const huruf = BAHU[perangkat][kode - 4];
    const badan = kode < 6 ? 'M9 7h24a6 6 0 0 1 6 6v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6v-6a6 6 0 0 1 6-6z' : 'M12 3h18a9 9 0 0 1 9 9v11a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6V12a9 9 0 0 1 9-9z';
    return svg(42, `<path class="badan" d="${badan}"/><text x="21" y="22" font-size="16">${huruf}</text>`, tombol(huruf));
  }
  if (kode === 8) {
    return perangkat === 'xbox'
      ? svg(32, `${BULAT}<path class="garis" d="M9.500 10.500h9v7h-9zM13.500 17.500v4h9v-7h-4"/>`, tombol('View'))
      : svg(32, '<rect class="badan" x="10" y="8" width="12" height="20" rx="6"/><path class="garis" d="M16 5V1.500M9 6.500 6.500 4M23 6.500 25.500 4"/>', tombol('Create'));
  }
  if (kode === 9) {
    return perangkat === 'xbox'
      ? svg(32, `${BULAT}<path class="garis" d="M10 11h12M10 16h12M10 21h12"/>`, tombol('Menu'))
      : svg(32, '<rect class="badan" x="10" y="9" width="12" height="20" rx="6"/><path class="garis" d="M10 1.500h12M10 5h12"/>', tombol('Options'));
  }
  if (kode < 12) return svg(32, `${stik(kode === 10 ? 'L' : 'R')}<path class="isi" d="m13 1 3 4 3-4z"/>`, kode === 10 ? t('tekan stik kiri') : t('tekan stik kanan'));
  if (kode < 16) return svg(32, arahPad([0, 180, 270, 90][kode - 12]), [t('tombol arah atas'), t('tombol arah bawah'), t('tombol arah kiri'), t('tombol arah kanan')][kode - 12]);
  return svg(42, `<rect class="badan" x="3" y="5" width="36" height="22" rx="6"/><text x="21" y="22" font-size="16">${kode}</text>`, tombol(kode));
}

export const ikonTombol = (perangkat, kode) => (perangkat === 'papan' ? tutPapan(kode) : tutPad(perangkat, kode));

// Tombol navigasi menu yang tetap, tidak ikut pemetaan ulang.
const NAV = { kiri: ['ArrowLeft', 14], kanan: ['ArrowRight', 15], pilih: ['Enter', 0], kembali: ['Escape', 1], jeda: ['Escape', 9], tabKiri: ['KeyQ', 4], tabKanan: ['KeyE', 5] };
export const ikonNav = (perangkat, nama) => ikonTombol(perangkat, NAV[nama][perangkat === 'papan' ? 0 : 1]);

export function ikonAksi(masukan, aksi) {
  const papan = masukan.perangkat === 'papan';
  if (!papan && (aksi === 'belokKiri' || aksi === 'belokKanan')) return ikonTombol(masukan.perangkat, 'stikKiri');
  return ikonTombol(masukan.perangkat, masukan.peta[papan ? 'papan' : 'pad'][aksi][0]);
}

// Kunci t(): tampilkan lewat t(TINGKAT[...]).
export const TINGKAT = { hijau: 'Mudah', biru: 'Sedang|jalur', merah: 'Sulit', hitam: 'Sangat sulit' };

export const cakram = (jalur) =>
  `<svg class="ikon cakram ${jalur.tingkat}" viewBox="0 0 32 32" role="img" aria-label="${t('Jalur {id}, {tingkat}', { id: jalur.id, tingkat: t(TINGKAT[jalur.tingkat]).toLowerCase() })}"><circle class="tepi" cx="16" cy="16" r="15.500"/><circle class="muka" cx="16" cy="16" r="13.500"/><text x="16" y="22" font-size="17">${jalur.id}</text></svg>`;

const URUT_MEDALI = { emas: 1, perak: 2, perunggu: 3 };
export const ikonMedali = (nama) =>
  `<svg class="ikon medali ${nama}" viewBox="0 0 32 32" role="img" aria-label="${t(`Medali ${nama}`)}"><path class="pita" d="M7 1h7l5 10h-7zM25 1h-7l-5 10h7z"/><circle class="muka" cx="16" cy="20" r="10.500"/><text x="16" y="25.500" font-size="15">${URUT_MEDALI[nama]}</text></svg>`;

const GAMBAR = {
  gondola: '<path d="M3 7.500 29 3.500M16 5.500V11"/><path class="isi" d="M9 11h14a3 3 0 0 1 3 3v9a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5v-9a3 3 0 0 1 3-3z"/><path class="lubang" d="M9 15h6v6H9zM17 15h6v6h-6z"/>',
  kursi: '<path d="M3 5.500 29 2.500M18 4v11"/><path d="M8 15v9h15"/><path class="isi" d="M7 13h3v9h13v4H7z"/><path d="M22 26v4"/>',
  tarik: '<path d="M3 5.500 29 2.500M17 4v18"/><path d="M8 24q9-4 18 0"/>',
  bendera: '<path d="M8 3v27"/><path class="isi" d="M8 4h17l-5 6 5 6H8z"/>',
  pagi: '<path d="M2 25h28"/><path class="isi" d="M8 25a8 8 0 0 1 16 0z"/><path d="M16 12V6M7 16 3 12M25 16l4-4"/>',
  senja: '<path d="M2 21h28M7 26h18"/><path class="isi" d="M10 21a6 6 0 0 1 12 0z"/><path d="M16 4v7M12.500 8l3.500 3.500L19.500 8"/>',
  mendung: '<path d="M4 9h18M9 15h19M3 21h21M10 27h15"/>',
  salju: '<path d="M16 3v26M4.700 9.500l22.600 13M27.300 9.500 4.700 22.500M12.500 5 16 8.500 19.500 5M12.500 27l3.500-3.500 3.500 3.500"/>',
  film: '<path class="isi" d="M3 9h18v15H3z"/><path class="isi" d="m23 15 6-4v11l-6-4z"/>',
  foto: '<path class="isi" d="M3 9h7l2-3h8l2 3h7v17H3z"/><circle class="lubang" cx="16" cy="17" r="5"/>',
};
export const gambar = (nama, kelas = '') => `<svg class="ikon gambar ${kelas}" viewBox="0 0 32 32" aria-hidden="true">${GAMBAR[nama]}</svg>`;
