// Perakit antarmuka: layar awal, HUD, menu jeda, peta, hasil. HTML di atas kanvas; data masuk lewat fungsi.
import { simpananBrowser } from '../masukan/simpanan.js';
import { aturBahasa, t } from './bahasa.js';
import { elemen, fokus, lepasFokus, teks, tulis } from './fokus.js';
import { buatHasil } from './hasil.js';
import { buatHud } from './hud.js';
import { ikonNav, ikonTombol } from './ikon.js';
import { buatMenu } from './menu.js';
import { buatPeta } from './peta.js';
import { SETELAN, bacaWaktu, buatSetelan, catatWaktu } from './setelan.js';

const bungkus = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/* saat = { mulai(), balapan(id), foto(), layar(nama) } semuanya opsional.
   paketPakaian = { kunci: teks } untuk baris paket di menu Pakaian; tanpa itu barisnya tidak ada.
   bahasa = 'id' | 'en' dari URL, menang atas simpanan.
   Layar: 'awal' | 'main' | 'jeda' | 'peta' | 'hasil' | 'foto'. */
export function buatAntarmuka({ masukan, paketPakaian = null, bahasa = null, saat = {} }) {
  const simpan = simpananBrowser();
  const kurangiGerak = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const setelan = buatSetelan({ simpan, kurangiGerak, bahasaBrowser: navigator.language });
  if (SETELAN.bahasa.opsi.includes(bahasa)) setelan.isi.bahasa = bahasa;
  aturBahasa(document.documentElement.lang = setelan.isi.bahasa);
  const akar = elemen(`<div class="ski-ui" lang="${setelan.isi.bahasa}">
    <section class="layar awal memuat" aria-label="${t('Layar awal')}">
      <div class="tiang"></div>
      <div class="papan-arah"><div class="papan judul"><h1>Gunung Arunika</h1></div><button class="papan ajak" data-fokus aria-disabled="true"><span role="status"></span><span class="angka" aria-hidden="true"></span></button></div>
      <p class="sumber">Data: ©swisstopo, © DLR/Airbus (Copernicus), © ESA WorldCover (CC BY 4.0). <a href="aset/SUMBER.md" target="_blank" rel="noopener">${t('Sumber dan lisensi')}</a></p>
    </section>
    <div class="catatan-foto"></div></div>`);
  document.body.append(akar);
  // Klik di tautan sumber tak memindahkan fokus, supaya Enter sesudahnya tetap memilih di menu.
  akar.addEventListener('mousedown', (e) => { if (e.target.closest('a')) e.preventDefault(); });
  const awal = akar.querySelector('.awal');
  const ajak = awal.querySelector('.ajak');
  const catatanFoto = akar.querySelector('.catatan-foto');

  let medan = null;
  let balapan = [];
  let layar = 'awal';
  let film = false;
  let siap = false;
  let sisaCatatan = 0;
  let kini = {};
  let asalPeta = 'main';

  const lanjut = () => ganti('main');
  const mulaiBalapan = (id) => { ganti('main'); saat.balapan?.(id); };
  const hud = buatHud(masukan);
  const menu = buatMenu({
    masukan, setelan, simpan, balapan: () => balapan, paketPakaian,
    saat: {
      lanjut,
      peta: () => ganti('peta'),
      balapan: mulaiBalapan,
      film() { ganti('main'); aturFilm(true); },
      foto: () => ganti('foto'),
    },
  });
  const peta = buatPeta({
    masukan, simpan,
    saat: {
      lanjut: () => ganti(asalPeta),
      balapan: mulaiBalapan,
    },
  });
  const hasil = buatHasil({ masukan, saat: { lanjut, balapan: mulaiBalapan } });
  const LAYAR = { awal, jeda: menu.akar, peta: peta.akar, hasil: hasil.akar };
  akar.prepend(hud.akar);
  for (const el of [menu.akar, peta.akar, hasil.akar]) { el.hidden = true; akar.append(el); }

  const terapkanTeks = () => akar.style.setProperty('--skala-teks', setelan.isi.ukuranTeks);
  const terapkanMasukan = () => masukan.aturPilihan(setelan.isi);
  terapkanTeks();
  terapkanMasukan();
  setelan.dengar((nama) => {
    if (nama === 'ukuranTeks') terapkanTeks();
    if (nama === 'getar' || nama === 'bantuanBelok') terapkanMasukan();
  });

  function aturFilm(ya) {
    film = ya;
    akar.classList.toggle('film', ya);
    if (!ya) hud.pesan(t('Tampilan muncul lagi'), 1.6);
    sisaCatatan = ya ? 4 : 0;
    segarPerangkat();
  }

  function ganti(baru) {
    if (baru === layar || (baru === 'peta' && !peta.siap)) return;
    if (baru === 'peta') asalPeta = layar === 'jeda' ? 'jeda' : 'main';
    layar = baru;
    for (const [nama, el] of Object.entries(LAYAR)) el.hidden = nama !== layar;
    hud.akar.classList.toggle('padam', layar !== 'main');
    masukan.aturMode(layar === 'main' ? 'main' : layar === 'foto' ? 'foto' : 'menu');
    lepasFokus();
    if (layar === 'jeda') menu.buka();
    if (layar === 'peta') { peta.buka(kini.pos, kini.arah); peta.segar(); }
    if (layar === 'hasil') hasil.buka();
    sisaCatatan = layar === 'foto' ? 6 : 0;
    segarPerangkat();
    saat.layar?.(layar);
  }

  function segarPerangkat() {
    const p = masukan.perangkat;
    if (layar === 'awal' && siap) tulis(ajak, `<span role="status">${t('Mulai meluncur')}</span>${ikonNav(p, 'pilih')}`);
    if (layar === 'jeda') menu.segar();
    if (layar === 'peta') peta.segar();
    if (layar === 'hasil') hasil.segar();
    const putar = p === 'papan' ? ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] : ['stikKanan'], zoom = p === 'papan' ? ['KeyQ', 'KeyE'] : [6, 7];
    const tombol = (daftar) => daftar.map((k) => ikonTombol(p, k)).join('');
    tulis(catatanFoto, layar === 'main' ? `<span>${ikonNav(p, 'jeda')} ${t('Tampilkan lagi')}</span>`
      : `<span>${ikonNav(p, 'pilih')} ${t('Simpan foto')}</span><span>${tombol(putar)} ${t('Putar kamera')}</span><span>${tombol(zoom)} ${t('Mundur, maju')}</span><span>${ikonNav(p, 'kembali')} ${t('Keluar')}</span>`);
  }

  function mulai() {
    if (!siap || layar !== 'awal') return;
    ganti('main');
    hud.mulaiPetunjuk();
    saat.mulai?.();
  }
  ajak.addEventListener('click', mulai);

  masukan.dengar('perangkat', segarPerangkat);
  masukan.dengar('cabut', () => {
    if (layar === 'main') ganti('jeda');
  });
  masukan.dengar('pasang', () => hud.pesan(t('Controller tersambung')));
  masukan.dengar('asing', () => hud.pesan(t('Controller ini tidak didukung. Pakai controller Xbox atau PlayStation, atau keyboard'), 7));
  addEventListener('blur', () => { if (layar === 'main' && !window.__rekam) ganti('jeda'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && layar === 'main') ganti('jeda'); });

  // Kursi dan kabin lewat di atas jalur dan lift lain; itu bukan sampai di sana.
  const menumpang = () => (kini.faseLift ? kini.faseLift === 'menumpang' : !!kini.diLift);
  function infoTujuan() {
    const { tujuan } = peta;
    if (!tujuan || !kini.pos) return null;
    const dx = tujuan.x - kini.pos[0];
    const dz = tujuan.z - kini.pos[2];
    const jarak = Math.hypot(dx, dz);
    if (!menumpang() && (jarak < 30 || (tujuan.jenis === 'jalur' && tujuan.id === kini.jalurId))) {
      peta.hapusTujuan();
      hud.pesan(t('Sampai di {nama}', { nama: t(tujuan.nama) }));
      return null;
    }
    // Maju = (-sin arah, -cos arah); sudut positif = di sebelah kanan.
    return { ...tujuan, jarak, sudut: bungkus(kini.arah - Math.atan2(-dx, -dz)) };
  }

  const catatHasil = (h) => (h.sah ? catatWaktu(simpan, h.id, h.waktu) : { daftar: bacaWaktu(simpan, h.id), urutan: -1 });

  segarPerangkat();
  return {
    akar,
    setelan,
    ganti,
    get layar() { return layar; },
    get film() { return film; },
    // Benar bila dunia harus diam (jeda, peta, hasil, foto).
    get berhenti() { return !['awal', 'main'].includes(layar); },
    get tujuan() { return peta.tujuan; },

    // Kemajuan muat awal 0..1 beserta yang sedang dikerjakan.
    muat(maju, keterangan) {
      ajak.style.setProperty('--maju', Math.min(1, Math.max(0, maju)));
      teks(ajak.firstElementChild, keterangan);
      teks(ajak.lastElementChild, `${Math.round(maju * 100)}%`);
    },
    // Dunia sudah tergambar di belakang tapi masih ada yang dimuat.
    tampilkanDunia() { awal.classList.remove('memuat'); },
    // Panggil sesudah medan ada; melukis peta (sekitar satu detik) sambil melapor lewat maju(0..1).
    async pasangMedan(m, daftarBalapan = [], maju = () => {}) {
      medan = m;
      balapan = daftarBalapan.map((b) => ({ ...b, jalur: m.jalur.find((j) => j.id === b.jalur) }));
      await peta.siapkan(medan, balapan, maju);
    },
    siap() {
      siap = true;
      awal.classList.remove('memuat');
      ajak.style.setProperty('--maju', 1);
      ajak.removeAttribute('aria-disabled');
      segarPerangkat();
      fokus(ajak);
    },
    gagalMuat(galat) {
      const pesan = /webgl|EXT_/i.test(galat) ? t('Browser ini tidak menyediakan WebGL2. Coba browser lain, atau nyalakan akselerasi grafisnya.')
        : /fetch|network|load failed|gagal dimuat|: \d{3}$/i.test(galat) ? t('Berkasnya tidak terkirim. Pastikan server permainan masih jalan.') : t('Rinciannya ada di konsol browser.');
      ajak.replaceWith(elemen(`<div class="galat" role="alert"><b>${t('Gunung gagal dimuat.')}</b> <span></span> ${t('Muat ulang halaman untuk mencoba lagi.')}</div>`));
      teks(awal.querySelector('.galat span'), pesan);
    },

    // Di mode foto tak ada HUD, jadi pesannya selalu ditembuskan.
    pesan: (isi, lama) => hud.pesan(isi, lama, layar === 'foto'),
    kejadianBalap: hud.kejadianBalap,
    // {jalur:[id], jarak, turun, lajuMaks}; panggil saat pemain duduk di lift.
    ringkasan(r) { hud.ringkasan({ ...r, jalur: r.jalur.map((id) => medan.jalur.find((j) => j.id === id)).filter(Boolean) }); },
    // Hasil dari balap.js apa adanya: {id, nama, waktu, sah, terlewat, posisi, peserta, medali, acuan}; waktu sah dicatat ke papan lokal.
    catatHasil,
    // papan = keluaran catatHasil bila hasil ini sudah dicatat sebelumnya; tanpa itu dicatat di sini.
    hasilBalapan(h, papan = catatHasil(h)) {
      hasil.isi(h, papan);
      ganti('hasil');
      return papan;
    },

    /* Sekali per frame sesudah masukan.langkah(dt), juga saat jeda. info = {laju, pos, arah, jalurId, dekatLift, dekatBalap: nama|null, diLift, faseLift, jenisLift,
       jatuh, trik:{nama, nilai, status:'udara'|'bersih'|'goyah'|'jatuh'}|null,
       balapan:{status:'hitung'|'jalan'|'selesai', hitung, waktu, gerbang, jumlahGerbang, posisi, peserta}|null} */
    langkah(dt, info = {}) {
      kini = info;
      catatanFoto.classList.toggle('muncul', (layar === 'foto' || (film && layar === 'main')) && (sisaCatatan -= dt) > 0);
      if (layar === 'main') {
        const k = masukan.keadaan;
        if (k.jeda) film ? aturFilm(false) : ganti('jeda');
        else if (k.peta) ganti('peta');
        else if (k.film) aturFilm(!film);
        hud.langkah(dt, { ...info, jalurId: menumpang() ? 0 : info.jalurId, jalur: medan?.jalur ?? [], lift: medan?.lift ?? [], tujuan: infoTujuan() });
        return;
      }
      for (const arah of [...masukan.nav]) {
        if (layar === 'awal') { if (arah === 'pilih' || arah === 'jeda') mulai(); }
        else if (layar === 'jeda') menu.nav(arah);
        else if (layar === 'peta') peta.nav(arah);
        else if (layar === 'hasil') hasil.nav(arah);
        else if (layar === 'foto') {
          if (arah === 'pilih') { sisaCatatan = 0; saat.foto?.(); }
          else if (arah === 'kembali') ganti('jeda');
        }
      }
      hud.langkahPesan(dt);
    },
  };
}
