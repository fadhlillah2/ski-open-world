// Tampilan saat bermain. Hampir kosong: tiap bagian muncul hanya saat relevan lalu memudar.
import { namaTrik, t } from './bahasa.js';
import { elemen, teks, tulis } from './fokus.js';
import { angka, kmJam, meter, selisih, waktu } from './format.js';
import { TINGKAT, aman, cakram, gambar, ikonAksi } from './ikon.js';

const LAMA_JALUR = 4.5;
const JEDA_JALUR_SAMA = 45;

export function buatHud(masukan) {
  const akar = elemen(`<div class="hud">
    <div class="laju"><b class="angka">0</b><span>${t('km/j')}</span></div>
    <div class="masuk"><i></i><div><b></b><span></span></div></div>
    <div class="ajakan" role="status"></div>
    <div class="trik"><b></b><span class="angka"></span></div>
    <div class="balap"><div class="jam angka"></div><div class="gerbang angka"></div><div class="beda angka" role="status"></div></div>
    <div class="hitung angka" role="status"></div>
    <div class="tujuan"><svg class="jarum" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 26 27 16 21.500 6 27z"/></svg><span></span><span class="angka"></span></div>
    <div class="petunjuk"></div>
    <div class="ringkasan"></div>
    <div class="pesan" role="status"></div>
  </div>`);
  const B = Object.fromEntries(['laju', 'masuk', 'ajakan', 'trik', 'balap', 'hitung', 'tujuan', 'petunjuk', 'ringkasan', 'pesan']
    .map((n) => [n, akar.querySelector(`.${n}`)]));
  const [ikonMasuk, namaMasuk, tingkatMasuk] = B.masuk.querySelectorAll('i, b, span');
  const [judulTrik, nilaiTrik] = B.trik.children;
  const [jam, gerbang, beda] = B.balap.children;
  const [jarum, namaTujuan, jarakTujuan] = B.tujuan.children;

  // Sisa waktu tampil tiap bagian; bagian tanpa sisa waktu memudar.
  const sisa = { masuk: 0, trik: 0, ringkasan: 0, pesan: 0, tujuan: 0, beda: 0 };
  const tampak = (nama, ya) => B[nama].classList.toggle('muncul', ya);
  let jalurKini = 0;
  let calon = 0;
  let lamaCalon = 0;
  let waktuTotal = 0;
  let trikLalu = null;
  let petunjuk = false;
  let lamaMain = 0;
  let lajuTampil = 0;
  let lamaTujuan = null;
  const terakhir = new Map();

  function masukJalur(id, jalur, dt) {
    if (id !== calon) [calon, lamaCalon] = [id, 0];
    lamaCalon += dt;
    // Menunggu sebentar supaya tepi jalur yang sekadar dilintasi tidak memunculkan papan.
    if (calon === jalurKini || lamaCalon < 0.7) return;
    jalurKini = calon;
    const j = jalur.find((x) => x.id === jalurKini);
    if (!j || waktuTotal - (terakhir.get(j.id) ?? -Infinity) < JEDA_JALUR_SAMA) return;
    terakhir.set(j.id, waktuTotal);
    tulis(ikonMasuk, cakram(j));
    teks(namaMasuk, j.nama);
    teks(tingkatMasuk, t(TINGKAT[j.tingkat]));
    sisa.masuk = LAMA_JALUR;
  }

  // Antrean bisa ditinggalkan sampai gerbang; sesudah itu hanya batang T yang bisa dilepas.
  let lamaBatal = 0;
  function batalLift({ faseLift, jenisLift }, dt) {
    const isi = ['masuk', 'baris'].includes(faseLift) ? t('Batal naik lift') : faseLift === 'menumpang' && jenisLift === 'tarik' ? t('Lepas dari lift') : null;
    lamaBatal = isi ? lamaBatal + dt : 0;
    return isi && lamaBatal < 8 ? ['interaksi', isi] : null;
  }

  function perbaruiAjakan(info, dt) {
    const lift = info.dekatLift && info.lift.find((l) => l.id === info.dekatLift);
    const isi = info.jatuh ? ['ulang', t('Berdiri lagi di jalur')]
      : info.faseLift ? batalLift(info, dt)
      : lift ? ['interaksi', t('Naik {nama}', { nama: t(lift.nama) })]
        : info.dekatBalap && (!info.balapan || info.balapan.status === 'selesai') ? ['interaksi', t('Mulai {nama}', { nama: t(info.dekatBalap) })] : null;
    if (isi) tulis(B.ajakan, `${ikonAksi(masukan, isi[0])} ${aman(isi[1])}`);
    tampak('ajakan', !!isi);
    return !!isi;
  }

  function perbaruiTrik(trik, dt) {
    if (trik) {
      teks(judulTrik, namaTrik(trik.nama));
      teks(nilaiTrik, trik.status === 'jatuh' ? t('Gagal mendarat') : trik.nilai ? angka(trik.nilai) : '');
      B.trik.classList.toggle('gagal', trik.status === 'jatuh');
      if (trik !== trikLalu || trik.status === 'udara') sisa.trik = 2.4;
    }
    trikLalu = trik;
    tampak('trik', (sisa.trik -= dt) > 0);
  }

  function perbaruiBalap(b) {
    akar.classList.toggle('balapan-jalan', !!b);
    tampak('hitung', b?.status === 'hitung' || (b?.status === 'jalan' && b.waktu < 0.9));
    tampak('balap', b?.status === 'jalan' || b?.status === 'selesai');
    if (!b) return;
    if (b.status === 'hitung') teks(B.hitung, String(Math.max(1, Math.ceil(b.hitung))));
    else teks(B.hitung, t('Mulai'));
    teks(jam, waktu(b.waktu ?? 0));
    const urutan = b.posisi ? t('Urutan {n} dari {m}', { n: b.posisi, m: b.peserta }) : '';
    teks(gerbang, b.jumlahGerbang ? t('Gerbang {n} dari {m}', { n: b.gerbang, m: b.jumlahGerbang }) : urutan);
  }

  const langkahPesan = (dt) => tampak('pesan', (sisa.pesan -= dt) > 0);

  return {
    akar,
    // Dipanggil sekali per kejadian balapan: {jenis:'selisih', detik} atau {jenis:'terlewat', nomor}.
    kejadianBalap(k) {
      sisa.beda = 2.2;
      const lewat = k.jenis === 'terlewat';
      teks(beda, lewat ? t('Gerbang {n} terlewat', { n: k.nomor }) : selisih(k.detik));
      beda.className = `beda angka ${lewat || k.detik > 0 ? 'lebih-lambat' : 'lebih-cepat'}`;
    },
    ringkasan({ jalur, jarak, turun, lajuMaks }) {
      tulis(B.ringkasan, `<h2>${jalur.map(cakram).join('') || t('Luar jalur')}${jalur.length === 1 ? ` ${jalur[0].nama}` : ''}</h2><dl class="angka">
        <div><dt>${t('jarak')}</dt><dd>${meter(jarak)}</dd></div><div><dt>${t('turun')}</dt><dd>${meter(turun)}</dd></div>
        <div><dt>${t('tercepat')}</dt><dd>${kmJam(lajuMaks)} ${t('km/j')}</dd></div></dl>`);
      sisa.ringkasan = 9;
    },
    // tembus: tetap terlihat di mode film dan foto; pesan yang menetap berarti permainan berhenti, jadi selalu.
    pesan(isi, lama = 3.5, tembus = false) {
      teks(B.pesan, isi);
      B.pesan.classList.toggle('tembus', tembus || lama > 60);
      sisa.pesan = lama;
    },
    // Untuk layar tanpa HUD: pesan biasa menunggu sampai pemain kembali bermain.
    langkahPesan(dt) { if (B.pesan.classList.contains('tembus')) langkahPesan(dt); },
    mulaiPetunjuk() { [petunjuk, lamaMain] = [true, 0]; },
    langkah(dt, info) {
      waktuTotal += dt;
      const { laju = 0 } = info;
      lajuTampil += (laju - lajuTampil) * Math.min(1, dt * 8);
      teks(B.laju.firstElementChild, kmJam(lajuTampil));
      tampak('laju', !info.diLift && laju > 1.5);

      masukJalur(info.jalurId ?? 0, info.jalur, dt);
      tampak('masuk', (sisa.masuk -= dt) > 0);
      const adaAjakan = perbaruiAjakan(info, dt);
      perbaruiTrik(info.trik, dt);
      perbaruiBalap(info.balapan);
      beda.hidden = (sisa.beda -= dt) <= 0;

      const { tujuan } = info;
      if (tujuan) {
        if (tujuan.kunci !== lamaTujuan) sisa.tujuan = 6;
        jarum.style.rotate = `${tujuan.sudut}rad`;
        tulis(namaTujuan, `${tujuan.tingkat ? cakram(tujuan) : gambar(tujuan.jenis)} ${t(tujuan.nama)}`);
        teks(jarakTujuan, meter(Math.round(tujuan.jarak / 10) * 10));
      }
      lamaTujuan = tujuan?.kunci ?? null;
      sisa.tujuan = tujuan && laju < 2.5 ? Math.max(sisa.tujuan, 0.5) : sisa.tujuan - dt;
      tampak('tujuan', !!tujuan && sisa.tujuan > 0);

      if (petunjuk) {
        lamaMain += dt;
        if (lamaMain > 14 || (lamaMain > 5 && laju > 6)) petunjuk = false;
        const a = (nama) => ikonAksi(masukan, nama);
        const belok = masukan.perangkat === 'papan' ? a('belokKiri') + a('belokKanan') : a('belokKiri');
        tulis(B.petunjuk, `<span>${a('tekuk')} ${t('Maju')}</span><span>${belok} ${t('Belok')}</span><span>${a('rem')} ${t('Rem')}</span><span>${a('lompat')} ${t('Lompat')}</span>`);
      }
      tampak('petunjuk', petunjuk && !adaAjakan);
      tampak('ringkasan', (sisa.ringkasan -= dt) > 0 && sisa.trik < -0.6); // menunggu nama trik di sudut yang sama selesai memudar
      langkahPesan(dt);
    },
  };
}
