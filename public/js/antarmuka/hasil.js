// Papan hasil sesudah balapan, dengan waktu terbaik yang tersimpan di perangkat ini.
import { bahasaKini, t } from './bahasa.js';
import { elemen, fokus, geserFokus, tulis } from './fokus.js';
import { selisih, waktu } from './format.js';
import { aman, ikonMedali, ikonNav } from './ikon.js';
import { medaliBerikut } from './setelan.js';

const lokal = () => (bahasaKini() === 'en' ? 'en-GB' : 'id-ID');

const MAKS_DISEBUT = 5;
function sebabTidakSah({ terlewat = [] }) {
  if (!terlewat.length) return t('Tidak sampai garis akhir');
  return terlewat.length > MAKS_DISEBUT ? t('{n} gerbang terlewat, waktu tidak dicatat', { n: terlewat.length })
    : t('Gerbang {daftar} terlewat, waktu tidak dicatat', { daftar: new Intl.ListFormat(lokal()).format(terlewat.map(String)) });
}

function barisMedali({ medali, acuan, waktu: detik }) {
  if (!acuan) return '';
  const naik = medaliBerikut(acuan, medali, detik), isi = naik && { waktu: waktu(naik.detik), medali: t(naik.nama) };
  const kurang = !naik ? t('Medali tertinggi di balapan ini') : naik.detik < 60 ? t('Perlu {waktu} detik lebih cepat untuk {medali}', isi) : t('Perlu {waktu} lebih cepat untuk {medali}', isi);
  return `<div class="dapat">${medali ? ikonMedali(medali) : ''}<p><b>${medali ? t(`Medali ${medali}`) : t('Belum dapat medali')}</b><span class="angka">${kurang}</span></p></div>`;
}

export function buatHasil({ masukan, saat }) {
  const akar = elemen(`<section class="layar hasil" aria-label="${t('Hasil balapan')}">
    <div class="tiang"></div><div class="lembar enamel"></div>
    <nav class="papan-arah"><button class="papan" data-fokus>${t('Ulangi balapan')}</button><button class="papan" data-fokus aria-describedby="hasil-balapan">${t('Lanjut meluncur')}</button></nav>
    <div class="bantuan-tombol"></div></section>`);
  const lembar = akar.querySelector('.lembar');
  const nav = akar.querySelector('nav');
  const tanggal = new Intl.DateTimeFormat(lokal(), { day: 'numeric', month: 'short', year: 'numeric' });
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
        : `${hasil.posisi ? `<p>${t('Urutan {n} dari {m}', { n: hasil.posisi, m: hasil.peserta })}</p>` : ''}${barisMedali(hasil)}`;
      const catatan = !hasil.sah ? `<span class="merah-teks">${t('Tidak sah')}</span>` : urutan === 0 ? t('Rekor baru') : pembanding ? t('{selisih} dari rekor', { selisih: selisih(hasil.waktu - daftar[0].waktu) }) : '';
      // Dibacakan pembaca layar lewat tombol yang menerima fokus begitu papan ini terbuka.
      lembar.innerHTML = `<div id="hasil-balapan"><h2>${aman(t(hasil.nama))}</h2>
        <div class="waktu-besar angka ${hasil.sah ? '' : 'batal'}">${waktu(hasil.waktu)}<small>${catatan}</small></div>${keterangan}</div>
        ${daftar.length ? `<table class="angka"><caption>${t('Waktu terbaik di perangkat ini')}</caption>${daftar.map((c, i) =>
    `<tr class="${i === urutan ? 'ini' : ''}"><td>${i + 1}</td><td>${waktu(c.waktu)}</td><td>${tanggal.format(c.tanggal)}</td></tr>`).join('')}</table>` : ''}`;
    },
    buka() { fokus(nav.children[1]); this.segar(); },
    segar() {
      tulis(akar.querySelector('.bantuan-tombol'), `<span>${ikonNav(masukan.perangkat, 'pilih')} ${t('Pilih')}</span><span>${ikonNav(masukan.perangkat, 'kembali')} ${t('Lanjut meluncur')}</span>`);
    },
    nav(arah) {
      if (arah === 'atas' || arah === 'bawah') geserFokus(nav, arah === 'atas' ? -1 : 1);
      else if (arah === 'pilih') nav.contains(document.activeElement) ? document.activeElement.click() : fokus(nav.children[1]);
      else if (arah === 'kembali' || arah === 'jeda') saat.lanjut();
    },
  };
}
