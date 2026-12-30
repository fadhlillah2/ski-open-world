// Tulisan angka gaya Indonesia: koma desimal, titik ribuan.
const bulat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const satu = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const kmJam = (ms) => String(Math.round(ms * 3.6));
export const meter = (m) => (m >= 1000 ? `${satu.format(m / 1000)} km` : `${bulat.format(m)} m`);
export const angka = (n) => bulat.format(n);

export function waktu(detik) {
  const ratus = Math.round(detik * 100);
  const m = Math.floor(ratus / 6000);
  const sisa = `${String(Math.floor((ratus % 6000) / 100)).padStart(m ? 2 : 1, '0')},${String(ratus % 100).padStart(2, '0')}`;
  return m ? `${m}.${sisa}` : sisa;
}

export const selisih = (detik) => `${detik < 0 ? '\u2212' : '+'}${waktu(Math.abs(detik))}`;
