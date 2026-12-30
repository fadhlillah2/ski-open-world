// Tulisan angka menurut bahasa: koma desimal dan titik ribuan di Indonesia, sebaliknya di Inggris.
import { bahasaKini } from './bahasa.js';

const pembulat = (lokal) => ({
  bulat: new Intl.NumberFormat(lokal, { maximumFractionDigits: 0 }),
  satu: new Intl.NumberFormat(lokal, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
});
const ANGKA = { id: pembulat('id-ID'), en: pembulat('en-GB') };

export const kmJam = (ms) => String(Math.round(ms * 3.6));
export const meter = (m) => (m >= 1000 ? `${ANGKA[bahasaKini()].satu.format(m / 1000)} km` : `${angka(m)} m`);
export const angka = (n) => ANGKA[bahasaKini()].bulat.format(n);

export function waktu(detik) {
  const ratus = Math.round(detik * 100);
  const m = Math.floor(ratus / 6000);
  const [titikDua, koma] = bahasaKini() === 'en' ? [':', '.'] : ['.', ','];
  const sisa = `${String(Math.floor((ratus % 6000) / 100)).padStart(m ? 2 : 1, '0')}${koma}${String(ratus % 100).padStart(2, '0')}`;
  return m ? `${m}${titikDua}${sisa}` : sisa;
}

export const selisih = (detik) => `${detik < 0 ? '\u2212' : '+'}${waktu(Math.abs(detik))}`;
