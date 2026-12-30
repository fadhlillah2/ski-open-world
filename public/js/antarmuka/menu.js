// Menu jeda: tiang papan arah di kiri, panel pengaturan di kanan. Seluruhnya bisa dijalankan lewat nav(arah).
import { bisaFokus, elemen, fokus, geserFokus, teks, tulis } from './fokus.js';
import { waktu } from './format.js';
import { aman, cakram, gambar, ikonMedali, ikonNav, ikonTombol } from './ikon.js';
import { SETELAN, WARNA, bacaWaktu, medaliUntuk } from './setelan.js';
import { ACUAN } from '../balap/acuan.js';
import { AKSI } from '../masukan/peta-tombol.js';

const CUACA = [
  ['pagi', 'Cerah pagi', 'Matahari rendah dari timur, pandangan jauh'],
  ['senja', 'Senja', 'Cahaya hangat dan bayangan panjang'],
  ['mendung', 'Mendung berkabut', 'Cahaya datar, lereng sulit dibaca'],
  ['salju', 'Hujan salju', 'Angin kencang dan salju baru'],
];
const MUTU = [
  ['ringan', 'Ringan', 'Paling lancar, cocok untuk laptop lama'],
  ['sedang', 'Sedang', 'Bayangan dan hutan lebih sederhana'],
  ['tinggi', 'Tinggi', 'Bayangan, salju, dan hutan lengkap'],
  ['ultra', 'Ultra', 'Untuk kartu grafis terpisah'],
];
const RUPA = [
  ['saku', 'Kamera saku', 'Seperti rekaman teman yang meluncur di belakangmu'],
  ['jernih', 'Jernih', 'Tajam dan bersih, tanpa rupa rekaman'],
];
const persen = (v) => `${Math.round(v * 100)}%`;
const UKURAN = { 1: 'Biasa', 1.15: 'Besar', 1.3: 'Paling besar' };

export function buatMenu({ masukan, setelan, simpan, balapan, paketPakaian, saat }) {
  const akar = elemen(`<section class="layar menu" aria-label="Menu jeda">
    <nav class="papan-arah"><div class="tiang"></div></nav>
    <div class="panel enamel"><h2></h2><div class="gulir"></div></div>
    <div class="bantuan-tombol"></div></section>`);
  const daftar = akar.querySelector('nav');
  const panel = akar.querySelector('.panel');
  const judul = panel.querySelector('h2');
  const isi = panel.querySelector('.gulir');
  const bantuan = akar.querySelector('.bantuan-tombol');
  // Perilaku tiap baris: ubah(arah) untuk kiri/kanan, pilih() untuk tombol pilih.
  const laku = new WeakMap();
  let terbuka = null;
  let kolom = 'papan';

  function baris(html, { ubah, pilih } = {}) {
    const el = elemen(html);
    laku.set(el, { ubah, pilih });
    if (pilih) el.addEventListener('click', () => { fokus(el); pilih(); });
    return el;
  }

  function geser(nama, label) {
    const { langkah } = SETELAN[nama];
    const el = baris(`<div class="baris" role="slider" tabindex="0" data-fokus aria-label="${label}" aria-valuemin="0" aria-valuemax="100"><span>${label}</span><span class="rel"></span><span class="nilai angka"></span></div>`, {
      ubah: (arah) => atur(setelan.isi[nama] + arah * langkah),
    });
    const rel = el.querySelector('.rel');
    const segar = () => {
      const v = setelan.isi[nama];
      el.style.setProperty('--isi', v);
      el.setAttribute('aria-valuenow', Math.round(v * 100));
      teks(el.lastElementChild, persen(v));
    };
    function atur(v) {
      setelan.ubah(nama, Math.min(1, Math.max(0, Math.round(v * 10) / 10)));
      segar();
    }
    const dariMouse = (e) => {
      const r = rel.getBoundingClientRect();
      atur((e.clientX - r.left) / r.width);
    };
    rel.addEventListener('pointerdown', (e) => { rel.setPointerCapture(e.pointerId); fokus(el); dariMouse(e); });
    rel.addEventListener('pointermove', (e) => { if (rel.hasPointerCapture(e.pointerId)) dariMouse(e); });
    segar();
    return el;
  }

  function pilihan(nama, label, tampil, opsi = SETELAN[nama].opsi) {
    const el = baris(`<div class="baris" role="spinbutton" tabindex="0" data-fokus aria-label="${label}" aria-valuemin="1" aria-valuemax="${opsi.length}"><span>${label}</span><span class="pilihan"><i></i><span></span><i></i></span></div>`, {
      ubah(arah) {
        setelan.ubah(nama, opsi[(opsi.indexOf(setelan.isi[nama]) + arah + opsi.length) % opsi.length]);
        // Satu setelan bisa mengubah baris lain: warna satuan melepas paket.
        for (const b of isi.children) b.segar?.();
      },
    });
    const [kiri, tengah, kanan] = el.querySelector('.pilihan').children;
    const segar = () => {
      const t = tampil(setelan.isi[nama]);
      tulis(tengah, t);
      el.setAttribute('aria-valuenow', opsi.indexOf(setelan.isi[nama]) + 1);
      el.setAttribute('aria-valuetext', tengah.textContent);
    };
    kiri.addEventListener('click', () => { fokus(el); laku.get(el).ubah(-1); });
    kanan.addEventListener('click', () => { fokus(el); laku.get(el).ubah(1); });
    el.segar = segar;
    segar();
    return el;
  }

  function saklar(nama, label, keterangan) {
    const segar = () => el.setAttribute('aria-checked', setelan.isi[nama]);
    const balik = () => { setelan.ubah(nama, !setelan.isi[nama]); segar(); };
    const el = baris(`<button class="baris" role="switch" data-fokus><span>${label}<small>${keterangan}</small></span><i class="saklar"></i></button>`, { ubah: balik, pilih: balik });
    segar();
    return el;
  }

  const satuDari = (nama, opsi, denganGambar) => opsi.map(([nilai, label, keterangan]) => {
    const el = baris(`<button class="baris besar" role="radio" data-fokus>${denganGambar ? gambar(nilai) : ''}<span>${label}<small>${keterangan}</small></span><i class="tanda"></i></button>`, {
      pilih() {
        setelan.ubah(nama, nilai);
        for (const x of isi.querySelectorAll('[role=radio]')) x.setAttribute('aria-checked', x === el);
      },
    });
    el.setAttribute('aria-checked', setelan.isi[nama] === nilai);
    return el;
  });

  const catatan = (isiHtml) => elemen(`<p class="catatan">${isiHtml}</p>`);
  const jenisPad = () => (masukan.perangkat === 'papan' ? 'xbox' : masukan.perangkat);
  function kendali() {
    const barisAksi = AKSI.map(({ id, nama }) => {
      const el = baris(`<div class="baris" role="button" tabindex="0" data-fokus><span>${nama}</span><span class="kolom" data-kolom="papan"></span><span class="kolom" data-kolom="pad"></span></div>`, {
        ubah(arah) { kolom = arah > 0 ? 'pad' : 'papan'; segarKolom(); },
        async pilih() {
          const jenis = kolom;
          const sel = el.querySelector(`[data-kolom=${jenis}]`);
          sel.classList.add('tunggu');
          tulis(sel, 'Tekan tombol');
          ditolak = false;
          const selesai = masukan.tangkap(jenis, id);
          perbaruiBantuan();
          await selesai;
          sel.classList.remove('tunggu');
          segarTombol();
          perbaruiBantuan();
        },
      });
      for (const k of el.querySelectorAll('.kolom')) k.addEventListener('click', () => { kolom = k.dataset.kolom; segarKolom(); }, true);
      el.segar = () => {
        const [, papan, pad] = el.children;
        const isiSel = (sel, html) => { if (!sel.classList.contains('tunggu')) tulis(sel, html); };
        isiSel(papan, [...new Set(masukan.peta.papan[id].map((k) => ikonTombol('papan', k)))].slice(0, 2).join(''));
        isiSel(pad, (id.startsWith('belok') ? ikonTombol(jenisPad(), 'stikKiri') : '') + masukan.peta.pad[id].map((k) => ikonTombol(jenisPad(), k)).join(''));
      };
      return el;
    });
    const segarTombol = () => barisAksi.forEach((b) => b.segar());
    segarTombol();
    return [
      elemen('<div class="kepala"><span>Pilih baris lalu tekan tombol baru</span><span>Keyboard</span><span>Controller</span></div>'),
      ...barisAksi,
      catatan('Salto: tekan maju atau rem saat di udara. Di controller, stik kiri ke depan atau ke belakang.'),
      geser('getar', 'Getaran controller'),
      baris('<button class="baris" data-fokus><span>Kembalikan tombol bawaan</span></button>', { pilih() { masukan.pulihkan(); segarTombol(); } }),
    ];
  }
  function segarKolom() {
    for (const k of isi.querySelectorAll('.kolom')) k.classList.toggle('aktif', k.dataset.kolom === kolom);
  }

  function paket() {
    const el = pilihan('pakaian', 'Paket', (v) => (v === 'sendiri' ? 'Pilihan sendiri' : aman(paketPakaian[v] ?? v)),
      SETELAN.pakaian.opsi.filter((k) => k === 'sendiri' || k in paketPakaian));
    el.querySelector('.pilihan').classList.add('lebar');
    return el;
  }
  const warna = (nama, label) => pilihan(nama, label, (v) => (paketPakaian && setelan.isi.pakaian !== 'sendiri') ? 'Ikut paket' : `<i class="contoh" style="background:${v}"></i>${WARNA.find((w) => w.nilai === v).teks}`);

  const BAGIAN = [
    { nama: 'Lanjut meluncur', pilih: () => saat.lanjut() },
    { nama: 'Buka peta', pilih: () => saat.peta() },
    { nama: 'Balapan', judul: 'Pilih balapan', isi: () => balapan().map((b) => {
      const rekor = bacaWaktu(simpan, b.id)[0];
      const medali = rekor && medaliUntuk(ACUAN[b.id], rekor.waktu);
      return baris(`<button class="baris besar" data-fokus>${b.jalur ? cakram(b.jalur).replace('class="ikon', 'style="height:1.9em;width:1.9em" class="ikon') : gambar('bendera')}<span>${aman(b.nama)}<small>${aman(b.keterangan)}</small></span><span class="nilai angka">${medali ? ikonMedali(medali) : ''}${rekor ? waktu(rekor.waktu) : 'Belum ada waktu'}</span></button>`, { pilih: () => saat.balapan(b.id) });
    }) },
    { nama: 'Cuaca', judul: 'Cuaca di gunung', isi: () => satuDari('kondisi', CUACA, true) },
    { nama: 'Mutu gambar', judul: 'Mutu gambar', isi: () => [...satuDari('mutu', MUTU), catatan('Pilihan baru dipakai sesudah halaman dimuat ulang.')] },
    { nama: 'Rupa gambar', judul: 'Rupa gambar', isi: () => satuDari('rupa', RUPA) },
    { nama: 'Kendali', judul: 'Kendali', kelas: 'kendali', isi: kendali },
    { nama: 'Suara', judul: 'Suara', isi: () => [geser('suaraUtama', 'Semua suara'), geser('suaraAngin', 'Angin'), geser('suaraSki', 'Ski di salju'), geser('suaraSekitar', 'Lift dan orang lain')] },
    { nama: 'Kenyamanan', judul: 'Kenyamanan', isi: () => [
      geser('guncangan', 'Guncangan kamera'), geser('blur', 'Blur gerak'),
      saklar('bantuanBelok', 'Bantuan belok', 'Ski menyusuri jalur saat kamu tidak membelok'),
      pilihan('ukuranTeks', 'Ukuran teks', (v) => UKURAN[v]),
    ] },
    { nama: 'Pakaian', judul: 'Pakaian', isi: () => [...(paketPakaian ? [paket()] : []), warna('jaket', 'Jaket'), warna('celana', 'Celana'), warna('helm', 'Helm')] },
    { nama: 'Film dan foto', judul: 'Film dan foto', isi: () => [
      baris(`<button class="baris besar" data-fokus>${gambar('film')}<span>Mulai mode film<small>Semua tulisan hilang, permainan tetap jalan. Tombol jeda mengembalikannya</small></span></button>`, { pilih: () => saat.film() }),
      baris(`<button class="baris besar" data-fokus>${gambar('foto')}<span>Mulai mode foto<small>Dunia berhenti, kamera bisa digerakkan</small></span></button>`, { pilih: () => saat.foto() }),
    ] },
  ];

  const papan = BAGIAN.map((b) => {
    const el = elemen(`<button class="papan" data-fokus>${b.nama}</button>`);
    el.addEventListener('focus', () => tampilkan(b));
    el.addEventListener('click', () => { fokus(el); b.pilih ? b.pilih() : masukPanel(); });
    daftar.append(el);
    return el;
  });
  daftar.style.setProperty('--n', papan.length);

  function tampilkan(b) {
    papan.forEach((p, i) => p.classList.toggle('terbuka', BAGIAN[i] === b && !b.pilih));
    if (b === terbuka) return;
    terbuka = b;
    panel.hidden = !b.isi;
    if (!b.isi) return perbaruiBantuan();
    panel.className = `panel enamel ${b.kelas ?? ''}`;
    judul.textContent = b.judul;
    isi.replaceChildren(...b.isi());
    const radio = isi.querySelector('[role=radio]');
    isi.role = radio ? 'radiogroup' : null;
    isi.ariaLabel = radio ? b.judul : null;
    isi.scrollTop = 0;
    segarKolom();
    perbaruiBantuan();
  }
  const diPanel = () => isi.contains(document.activeElement);
  function masukPanel() {
    fokus(isi.querySelector('[aria-checked=true][role=radio]') ?? bisaFokus(isi)[0]);
  }
  const keluarPanel = () => fokus(papan[BAGIAN.indexOf(terbuka)]);

  let ditolak = false;
  masukan.dengar('ditolak', () => { ditolak = true; perbaruiBantuan(); });
  function perbaruiBantuan() {
    const p = masukan.perangkat, el = document.activeElement, { ubah, pilih } = laku.get(el) ?? {};
    const batal = `<span>${ikonNav(p, 'jeda')} Batal</span>${ditolak ? '<span role="status">Ctrl dan Alt dipakai browser. Tekan tombol lain</span>' : ''}`;
    const kiriKanan = ubah ? `<span>${ikonNav(p, 'kiri')}${ikonNav(p, 'kanan')} ${pilih && el.closest('.kendali') ? 'Keyboard atau controller' : 'Ubah'}</span>` : '';
    tulis(bantuan, masukan.menangkap ? batal
      : `${ubah && !pilih ? '' : `<span>${ikonNav(p, 'pilih')} ${ubah && el.closest('.kendali') ? 'Ganti tombol' : 'Pilih'}</span>`}${kiriKanan}<span>${ikonNav(p, 'kembali')} ${diPanel() ? 'Kembali' : 'Lanjut meluncur'}</span>`);
  }
  let terakhir = papan[0];
  akar.addEventListener('focusin', (e) => { terakhir = e.target; perbaruiBantuan(); });

  return {
    akar,
    buka() {
      terbuka = null;
      fokus(papan[0]);
    },
    segar() {
      for (const b of isi.children) b.segar?.();
      perbaruiBantuan();
    },
    nav(arah) {
      // Klik di bidang kosong melepas fokus: perintah menutup tetap berlaku, yang lain menunjukkan dulu letaknya.
      if (!akar.contains(document.activeElement)) {
        fokus(terakhir);
        if (!['kembali', 'jeda', 'peta'].includes(arah)) return;
      }
      const el = document.activeElement;
      const panelAktif = diPanel();
      if (arah === 'atas' || arah === 'bawah') geserFokus(panelAktif ? isi : daftar, arah === 'atas' ? -1 : 1);
      else if (arah === 'kembali') panelAktif ? keluarPanel() : saat.lanjut();
      else if (arah === 'jeda') saat.lanjut();
      else if (arah === 'peta') saat.peta();
      else if (arah === 'pilih') el.click();
      else if (arah === 'kiri' || arah === 'kanan') {
        const ubah = laku.get(el)?.ubah;
        if (ubah) ubah(arah === 'kanan' ? 1 : -1);
        else if (!panelAktif && arah === 'kanan' && terbuka?.isi) masukPanel();
        else if (panelAktif && arah === 'kiri') keluarPanel();
      }
    },
  };
}
