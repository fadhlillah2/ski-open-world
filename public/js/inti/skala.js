// Skala resolusi dalam mengikuti waktu frame: sekali per detik, turun atau naik satu langkah.
// Yang dibaca rata-rata detik itu: pada layar 60 Hz selang frame hanya 17, 33, atau 50 ms, jadi mediannya meloncat.
const LANGKAH = 0.05, LAMBAT = 32, CEPAT = 26; // ms

export function buatSkala([min, maks], saatGanti) {
  let skala = maks, jumlah = 0, n = 0, jedaNaik = 60, tungguNaik = 4;
  return {
    get skala() { return skala; },
    catat(t) {
      jumlah += Math.min(t, 100); n++;
      if (jumlah < 1000) return;
      const rata = jumlah / n;
      jumlah = n = 0; jedaNaik++;
      let baru = skala;
      if (rata > LAMBAT) {
        baru = Math.max(min, skala - LANGKAH);
        // Kenaikan yang langsung ketahuan terlalu berat ditunggu dua kali lebih lama, supaya gambar tidak bolak-balik.
        if (jedaNaik <= 3) tungguNaik = Math.min(60, tungguNaik * 2);
      } else if (rata < CEPAT && jedaNaik >= tungguNaik) {
        baru = Math.min(maks, skala + LANGKAH);
        if (baru > skala) jedaNaik = 0;
      }
      baru = Math.round(baru * 100) / 100;
      if (baru !== skala) saatGanti(skala = baru);
    },
  };
}
