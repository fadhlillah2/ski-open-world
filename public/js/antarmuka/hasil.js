// Papan hasil sesudah balapan, dengan waktu terbaik yang tersimpan di perangkat ini.
import { elemen, fokus, geserFokus, tulis } from './fokus.js';
import { selisih, waktu } from './format.js';
import { aman, ikonMedali, ikonNav } from './ikon.js';
import { medaliBerikut } from './setelan.js';

const tanggal = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const jajaran = new Intl.ListFormat('id-ID');

const MAKS_DISEBUT = 5;
function sebabTidakSah({ terlewat = [] }) {
  if (!terlewat.length) return 'Tidak sampai garis akhir';
  const gerbang = terlewat.length > MAKS_DISEBUT ? `${terlewat.length} gerbang` : `Gerbang ${jajaran.format(terlewat.map(String))}`;
  return `${gerbang} terlewat, waktu tidak dicatat`;
}

function barisMedali({ medali, acuan, waktu: t }) {
  if (!acuan) return '';
  const naik = medaliBerikut(acuan, medali, t);
  const kurang = naik ? `Perlu ${waktu(naik.detik)}${naik.detik < 60 ? ' detik' : ''} lebih cepat untuk ${naik.nama}` : 'Medali tertinggi di balapan ini';
  return `<div class="dapat">${medali ? ikonMedali(medali) : ''}<p><b>${medali ? `Medali ${medali}` : 'Belum dapat medali'}</b><span class="angka">${kurang}</span></p></div>`;
}

export function buatHasil({ masukan, saat }) {
  const akar = elemen(`<section class="layar hasil" aria-label="Hasil balapan">
    <div class="tiang"></div><div class="lembar enamel"></div>
    <nav class="papan-arah"><button class="papan" data-fokus>Ulangi balapan</button><button class="papan" data-fokus aria-describedby="hasil-balapan">Lanjut meluncur</button></nav>
    <div class="bantuan-tombol"></div></section>`);
  const lembar = akar.querySelector('.lembar');
  const nav = akar.querySelector('nav');
  let balapan = null;
  nav.children[0].addEventListener('click', () => saat.balapan(balapan));
  nav.children[1].addEventListener('click', () => saat.lanjut());

  return {
    akar,
    // hasil = {id, nama, waktu, sah, terlewat:[nomor], posisi?, peserta?, medali:'emas'|'perak'|'perunggu'|null, acuan:{emas, perak, perunggu}|null}; papan = {daftar, urutan} dari catatWaktu.
    isi(hasil, papan) {
      balapan = hasil.id;
      const { daftar, urutan } = papan;
      const pembanding = daftar.find((_, i) => i !== urutan);
      const keterangan = !hasil.sah
        ? `<p class="merah-teks">${sebabTidakSah(hasil)}</p>`
        : `${hasil.posisi ? `<p>Urutan ${hasil.posisi} dari ${hasil.peserta}</p>` : ''}${barisMedali(hasil)}`;
      const catatan = !hasil.sah ? '<span class="merah-teks">Tidak sah</span>' : urutan === 0 ? 'Rekor baru' : pembanding ? `${selisih(hasil.waktu - daftar[0].waktu)} dari rekor` : '';
      // Dibacakan pembaca layar lewat tombol yang menerima fokus begitu papan ini terbuka.
      lembar.innerHTML = `<div id="hasil-balapan"><h2>${aman(hasil.nama)}</h2>
        <div class="waktu-besar angka ${hasil.sah ? '' : 'batal'}">${waktu(hasil.waktu)}<small>${catatan}</small></div>${keterangan}</div>
        ${daftar.length ? `<table class="angka"><caption>Waktu terbaik di perangkat ini</caption>${daftar.map((c, i) =>
    `<tr class="${i === urutan ? 'ini' : ''}"><td>${i + 1}</td><td>${waktu(c.waktu)}</td><td>${tanggal.format(c.tanggal)}</td></tr>`).join('')}</table>` : ''}`;
    },
    buka() { fokus(nav.children[1]); this.segar(); },
    segar() {
      tulis(akar.querySelector('.bantuan-tombol'), `<span>${ikonNav(masukan.perangkat, 'pilih')} Pilih</span><span>${ikonNav(masukan.perangkat, 'kembali')} Lanjut meluncur</span>`);
    },
    nav(arah) {
      if (arah === 'atas' || arah === 'bawah') geserFokus(nav, arah === 'atas' ? -1 : 1);
      else if (arah === 'pilih') nav.contains(document.activeElement) ? document.activeElement.click() : fokus(nav.children[1]);
      else if (arah === 'kembali' || arah === 'jeda') saat.lanjut();
    },
  };
}
