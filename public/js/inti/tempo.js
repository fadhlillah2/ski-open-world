// Layar 60 Hz yang tak terkejar memberi selang 17-17-50 ms. Bila begitu, gambar dikunci ke kelipatan selang layar terbesar
// yang <= 33,4 ms supaya rata, dan dilepas lagi sesudah JS dan GPU bersama-sama lama di bawah RINGAN.
const BERAT = 20, PALING = 33.4, TUNGGU = 5; // ms, ms, detik
export const RINGAN = 13; // ms

// Selama menu terbuka dunia diam, tetapi cuaca yang baru dipilih di menu tetap beralih. Mode foto membekukan keduanya.
export const bagiWaktu = (dt, { berhenti, layar }, kaliWaktu) => ({ dt: berhenti ? 0 : dt, dunia: berhenti ? 0 : dt * kaliWaktu, cuaca: layar === 'foto' ? 0 : dt });

// Masuk atau keluar mode foto. Foto membekukan cuaca, dan di tengah peralihan mataharinya padam, jadi peralihannya diselesaikan dulu.
export function gantiFoto(adegan, masuk) {
  if (masuk && adegan.cuaca.keadaan.beralih) adegan.cuaca.ganti(adegan.cuaca.keadaan.id, 0);
  adegan.pindah(); // masuk: nada dan kontras yang masih menyusul cuaca ikut sampai; keluar: kamera kembali ke belakang pemain
}

export function buatTempo() {
  let kunci = false, layar = 1000 / 60, terkecil = Infinity, lalu, jumlah = 0, n = 0, ringan = 0, detikRingan = 0, detikLepas = 60, tunggu = TUNGGU;
  const selang = () => Math.max(1, Math.floor(PALING / layar + 0.02)) * layar;
  return {
    get terkunci() { return kunci; },
    // Tiap layar: kini = cap waktu, sejak = ms dari gambar terakhir. Benar bila layar ini digambar.
    giliran(kini, sejak) {
      if (lalu !== undefined && kini - lalu > 3) terkecil = Math.min(terkecil, kini - lalu);
      lalu = kini;
      return !kunci || sejak > selang() - layar / 2;
    },
    // Dipanggil saat terkunci, RINGAN ms sesudah gambar dimulai.
    periksa(tuntas) { if (tuntas) ringan++; },
    // Tiap gambar; tuntas = GPU sudah menyelesaikan gambar sebelumnya. Memulangkan waktu untuk pengatur skala: < 26 longgar, > 32 berat.
    catat(ms, tuntas) {
      ms = Math.min(ms, 100); // satu jeda panjang bukan tanda GPU lambat
      const terbaca = !kunci ? ms : ms > selang() + layar / 2 ? 2 * ms : tuntas ? 25 : 29;
      jumlah += ms; n++;
      if (jumlah < 1000) return terbaca;
      if (kunci) {
        detikRingan = ringan / n > 0.95 ? detikRingan + 1 : 0;
        if (detikRingan >= tunggu) { kunci = false; detikLepas = 0; }
      } else {
        detikLepas++;
        if (jumlah / n > BERAT) {
          kunci = true; detikRingan = 0;
          // Pelepasan yang lekas gagal ditunggu dua kali lebih lama.
          tunggu = detikLepas <= 10 ? Math.min(120, tunggu * 2) : TUNGGU;
        }
      }
      if (terkecil < 100) layar = terkecil;
      terkecil = Infinity; jumlah = n = ringan = 0;
      return terbaca;
    },
  };
}
