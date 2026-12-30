// Perakit: memuat gunung sekali, lalu menjalankan permainan tanpa henti.
// Parameter URL: ?jalur=elang&s=0.3&laju=12&cuaca=senja&mutu=tinggi&pilot=1&hud=0&benih=7&kamera=ikut|pertama&rupa=saku|jernih&bahasa=id|en
import * as THREE from 'three';
import { muatMedan } from './dunia/medan.js';
import { buatPermainan } from './inti/permainan.js';
import { muatAdegan, muatAset, pakaianPemain } from './inti/adegan.js';
import { RINGAN, bagiWaktu, buatTempo, gantiFoto } from './inti/tempo.js';
import { SETELAN } from './karakter/karakter.js';
import { lepasKtx2 } from './render/pohon.js';
import { buatJudul } from './inti/judul.js';
import { arahkanKamera, buatMasukan } from './masukan/masukan.js';
import { selisihKeJalur } from './masukan/bantuan.js';
import { buatAntarmuka } from './antarmuka/antarmuka.js';
import { bahasaKini, t } from './antarmuka/bahasa.js';
import { buatSuara, siapkanBahan } from './suara/suara.js';

const par = new URLSearchParams(location.search);
const DT_MAKS = 0.1;
const benih = Number(par.get('benih') ?? 7);
// Rekaman uji harus bisa diulang persis, jadi acak bersama ditetapkan.
if (window.__rekam) {
  let s = benih * 7919 + 1;
  Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const kanvas = document.getElementById('gunung');
const masukan = buatMasukan();
let permainan, adegan, suara, judul, mutuDipakai, mutuKabar, bahasaKabar, mulaiMain = false, dariFoto = false;
const ui = buatAntarmuka({
  masukan,
  paketPakaian: Object.fromEntries(Object.entries(SETELAN).map(([kunci, { teks }]) => [kunci, teks])),
  bahasa: par.get('bahasa'),
  saat: {
    mulai() { mulaiMain = true; judul?.pergi(); },
    foto: simpanFoto,
    balapan(id) { permainan.mulaiBalapan(id); adegan.pindah(); },
    layar(nama) {
      if (dariFoto !== (nama === 'foto')) gantiFoto(adegan, dariFoto = !dariFoto);
      if (nama !== 'foto' && permainan) permainan.opsiKamera.mode = par.get('kamera') ?? 'ikut';
      if (nama === 'main' && adegan) {
        const { mutu, bahasa } = ui.setelan.isi;
        if (mutu !== mutuKabar && mutu !== mutuDipakai) ui.pesan(t('Mutu gambar baru dipakai sesudah halaman dimuat ulang'), 6);
        mutuKabar = mutu;
        if (bahasa !== bahasaKabar && bahasa !== bahasaKini()) ui.pesan('Bahasa baru dipakai sesudah halaman dimuat ulang. Reload the page to apply the new language', 6);
        bahasaKabar = bahasa;
      }
    },
  },
});

function simpanFoto() {
  adegan.gambar(0, 0);
  kanvas.toBlob((isi) => {
    if (!isi) return ui.pesan(t('Foto gagal disimpan'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(isi);
    a.download = `gunung-arunika-${new Date().toLocaleString('sv-SE').replace(/[ :]/g, '-')}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, 'image/png');
}

const cariJalur = (medan, teks) => medan.jalur.find((j) => String(j.id) === teks || j.nama.toLowerCase().replaceAll(' ', '-') === teks?.toLowerCase())
  ?? medan.jalur.find((j) => teks && j.nama.toLowerCase().includes(teks.toLowerCase()));

function gantiPakaian(isi) {
  const { warna, varian } = pakaianPemain(isi);
  adegan.orang.pemain.aturVarian(varian);
  adegan.orang.pemain.aturWarna(warna);
  if (adegan.kawan) adegan.kawan.jaketPemain = warna.jaket[0];
}

// Unduhan yang menggantung tidak memberi galat, jadi bilah yang lama diam memberi tahu apa yang bisa dilakukan.
let macet;
function kabarMuat(maju, teks) {
  clearTimeout(macet);
  macet = setTimeout(() => ui.muat(maju, t('Masih memuat. Bila lama tak bergerak, muat ulang halaman')), 30000);
  ui.muat(maju, teks);
}

async function muat() {
  const renderer = new THREE.WebGLRenderer({ canvas: kanvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.info.autoReset = false;
  kanvas.addEventListener('webglcontextlost', () => {
    renderer.setAnimationLoop(null);
    if (!window.__siap) return;
    suara.jeda(true);
    ui.ganti('main');
    ui.pesan(t('Kartu grafis berhenti menggambar. Gunung dimuat ulang begitu ia siap'), 1e9);
    ui.langkah(0, ringkas);
  });
  // Sebagian tekstur sudah dilepas dari memori, jadi gunung dimuat dari awal.
  kanvas.addEventListener('webglcontextrestored', () => location.reload());

  // Bobot tiap tahap = lama kasarnya di mesin uji, supaya bilah bergerak merata.
  const tahap = (dari, ke) => (m, teks) => kabarMuat(dari + (ke - dari) * m, teks);
  kabarMuat(0, t('Memuat gunung'));
  const aset = muatAset(renderer);
  const medan = await muatMedan();
  tahap(0, 0.2)(1, t('Memuat gunung'));
  permainan = buatPermainan({ medan, benih });
  const setelan = ui.setelan.isi;
  // Menu menampilkan yang sedang berlaku; kalau tidak, memilih nilai yang tersimpan di sana tidak mengubah apa-apa.
  setelan.kondisi = par.get('cuaca') ?? setelan.kondisi;
  setelan.rupa = par.get('rupa') ?? setelan.rupa;
  setelan.mutu = mutuDipakai = par.get('mutu') ?? setelan.mutu;
  adegan = await muatAdegan({
    renderer, aset, medan, permainan, setelan, namaMutu: setelan.mutu, kondisi: setelan.kondisi, maju: tahap(0.2, 0.6),
    rupa: setelan.rupa,
  });
  ukuran = () => { if (innerWidth && innerHeight) adegan.ukuran(innerWidth, innerHeight); }; // jendela yang dikecilkan bisa berukuran nol
  await ui.pasangMedan(medan, permainan.balap.daftar, (m) => tahap(0.6, 0.68)(m, t('Menggambar peta')));
  suara = buatSuara({ bahan: await siapkanBahan((m) => tahap(0.68, 0.72)(m, t('Menyiapkan suara'))), setelan });
  // Mengatur ukuran kanvas menunggu shader yang sedang disusun di latar, jadi dilakukan sesudah peta dan suara siap.
  // Kanvas yang baru diubah ukurannya kosong, jadi diubah tepat sebelum digambar: tempo bisa melewatkan frame ini.
  addEventListener('resize', () => { ukuranBaru = true; });
  await adegan.tungguShader((m) => tahap(0.72, 0.95)(m, t('Menyalakan cahaya')));
  ukuran();
  ui.setelan.dengar((nama, nilai) => {
    if (nama === 'kondisi') adegan.cuaca.ganti(nilai);
    if (['pakaian', 'jaket', 'celana', 'helm'].includes(nama)) gantiPakaian(setelan);
    if (nama === 'rupa') adegan.aturRupa(nilai);
    if (nama === 'guncangan') permainan.kam.atur.guncangan = nilai;
    suara.segar();
  });
  permainan.kam.atur.guncangan = setelan.guncangan;
  judul = buatJudul(medan);
  return medan;
}

function langkahKamera(kam, dt) {
  const m = masukan.keadaan, o = permainan.opsiKamera;
  arahkanKamera(m, o, dt, !!permainan.naik);
  if (ui.layar === 'foto') {
    o.mode = 'bebas';
    o.bebas = { maju: m.zoom, samping: 0, naik: 0 };
    permainan.kam.langkah(dt, permainan.ski.keadaan, o);
    permainan.kam.terapkan(kam);
    return;
  }
  permainan.terapkanKamera(kam);
  judul.terapkan(kam, dt, permainan.pemain.keadaan.com, permainan.ski.keadaan.arah);
}

function saatBalap(e) {
  if (e.jenis === 'selisih' || e.jenis === 'terlewat') ui.kejadianBalap(e);
  if (e.jenis === 'senggol' && e.siapa === 'pemain') suara.picu({ bunyi: 'gerbang', kuat: e.kuat });
  // Dicatat sekarang juga, supaya waktunya selamat bila halaman ditutup sebelum papannya muncul.
  if (e.jenis === 'hasil') hasilBalap = { e: e.hasil, papan: ui.catatHasil(e.hasil), tunda: 2.5 };
  if (e.jenis === 'batal' && e.sebab) ui.pesan(t('Balapan berhenti: {sebab}', { sebab: sebabBatal(e.sebab) }), 5);
}
const sebabBatal = (sebab) => ({ jauh: t('terlalu jauh dari lintasan'), waktu: t('sudah lewat sepuluh menit'), lift: t('kamu naik lift') })[sebab];
let hasilBalap = null; // papan hasil muncul sesudah pemain mengerem di bawah finis

const ringkas = {};
let ukuran, ukuranBaru = false;
function langkah(dt) {
  dt = Math.min(dt, DT_MAKS);
  if (ukuranBaru) { ukuranBaru = false; ukuran(); }
  const { ski } = permainan, k = ski.keadaan, { medan } = adegan;
  const jalur = medan.jalur.find((j) => j.id === k.tanah.jalur);
  masukan.aturKonteks(k, jalur && k.laju > 1 ? selisihKeJalur(jalur.garis, k.pos[0], k.pos[2], k.arahLaju) : null);
  masukan.langkah(dt);
  const diam = ui.berhenti, m = masukan.keadaan;
  adegan.renderer.info.reset();
  adegan.ukur.bagian('simulasi');
  if (!diam) {
    permainan.percepat = m.tekuk + m.dorong > 0.5; // di bawah 4,5 m/dtk tombol maju berarti dorong
    if (m.interaksi) {
      if (permainan.dekatLift) { if (permainan.antre(permainan.dekatLift) && permainan.lift.panjangAntre(permainan.naik) > 5) ui.pesan(t('Tahan maju untuk mempercepat perjalanan'), 5); }
      else if (permainan.dekatBalap) { permainan.mulaiBalapan(permainan.dekatBalap); adegan.pindah(); }
      else if (permainan.naik && !permainan.tinggalkanAntre()) ui.pesan(t('Turunnya di stasiun atas'));
    }
    if (m.ulang && !permainan.naik && permainan.berdiriLagi()) adegan.pindah();
    permainan.langkah(dt, mulaiMain ? m : masukanTunggu);
    masukan.getar(dt, permainan.pemain.keadaan, permainan.kejadian.filter((e) => e.oleh === 'balap'));
    for (const e of permainan.kejadian) {
      if (e.oleh === 'balap') saatBalap(e);
      if (e.jenis === 'tepi') ui.pesan(t('Ujung gunung sudah dekat, putar balik'), 5);
      if (e.jenis === 'balik') { adegan.pindah(); ui.pesan(t('Kembali ke jalur terdekat'), 4); }
      if (e.jenis === 'naik' && e.id === 'pemain') { if (permainan.turunan.turun > 5) ui.ringkasan(permainan.turunan); if (!permainan.otomatis) ui.pesan(t('Tahan maju untuk mempercepat perjalanan'), 5); }
    }
  }
  if (permainan.balap.status === 'hitung') hasilBalap = null; // sudah memulai balapan lain
  if (hasilBalap && !diam && (hasilBalap.tunda -= dt) <= 0) { ui.hasilBalapan(hasilBalap.e, hasilBalap.papan); hasilBalap = null; }
  langkahKamera(adegan.kamera, dt);
  const bagi = bagiWaktu(dt, ui, permainan.kaliWaktu);
  adegan.gambar(bagi.dt, bagi.dunia, { dtCuaca: bagi.cuaca, dtMata: dt, tampilkanTeman: ui.layar !== 'awal' });
  if (adegan.tersenggol) suara.picu({ bunyi: 'gerbang', kuat: adegan.tersenggol.kuat });
  const d = permainan.pemain.keadaan;
  Object.assign(ringkas, {
    laju: d.laju, pos: d.pos, arah: d.arah, jalurId: d.tanah.jalur, dekatLift: permainan.dekatLift, diLift: !!permainan.naik, faseLift: permainan.faseLift || null, jenisLift: d.menumpang?.jenis ?? null, jatuh: d.jatuh && d.kemajuanJatuh === 0 && d.lamaJatuh > 2, trik: permainan.trik.info, balapan: permainan.balap.info,
    dekatBalap: permainan.balap.daftar.find((b) => b.id === permainan.dekatBalap)?.nama ?? null,
  });
  ui.langkah(dt, ringkas);
  suara.jeda(diam);
  const { kamera } = permainan;
  suara.langkah(dt, { ski: d, kamera: { pos: kamera.pos, arah: Math.atan2(2 * (kamera.quat[3] * kamera.quat[1] + kamera.quat[0] * kamera.quat[2]), 1 - 2 * (kamera.quat[1] ** 2 + kamera.quat[0] ** 2)), kec: kamera.kec }, cuaca: adegan.cuaca.keadaan.tampil, lift: permainan.liftSuara, lain: (adegan.kawan?.dekat ?? []).slice(0, 6).map((o) => o.keadaan) });
  adegan.ukur.bagian(null);
}
// Sebelum mulai, pemain berdiri menunggu di atas jalur.
const masukanTunggu = { belok: 0, tekuk: 0, rem: 1, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null };

try {
  const medan = await muat();
  adegan.medan = medan;
  const jalur = cariJalur(medan, par.get('jalur')) ?? cariJalur(medan, 'arunika');
  // Beberapa meter dari ujung datar, supaya dorongan pertama langsung meluncur.
  const s = Number(par.get('s') ?? 0.0055);
  permainan.kondisi = adegan.cuaca.keadaan.id;
  permainan.taruhDiJalur(jalur.id, s);
  permainan.ramaikan();
  permainan.taruhDiJalur(jalur.id, s, { laju: Number(par.get('laju') ?? 0), geser: Number(par.get('geser') ?? 0) });
  if (par.has('kamera')) permainan.opsiKamera.mode = par.get('kamera');
  if (par.get('pilot') === '1') permainan.jalankanOtomatis([jalur.id], { gaya: { benih, ...(par.has('gaya') && { jenis: par.get('gaya') }) } });
  if (par.get('hud') === '0') ui.akar.hidden = true;
  // Frame pertama mengunggah sisa tekstur dan memanggang bayangan, jadi digambar sebelum layar awal dibuka.
  clearTimeout(macet);
  ui.muat(0.95, t('Membuka langit'));
  await new Promise((r) => { setTimeout(r, 30); });
  langkah(0);
  ui.tampilkanDunia();
  ui.siap();
  if (par.has('jalur')) { mulaiMain = true; judul.pergi(true); ui.ganti('main'); }

  window.__game = {
    permainan, adegan, ui, masukan, suara, medan, THREE,
    taruh(id, s, opsi) { permainan.taruhDiJalur(cariJalur(medan, String(id)).id, s, opsi); adegan.pindah(); },
    // Skenario dari alat/skenario/daftar.mjs: taruh pemain, jalankan pilot atau naik lift, lalu maju tanpa menggambar.
    siapkan({ jalur, lanjut, lift, balapan, fitur, mundur = 25, s = 0, cuaca = 'pagi', gaya = {}, panas = 4, laju = 9, tombol, tengok, pakaian }) {
      gantiPakaian({ ...ui.setelan.isi, ...(typeof pakaian === 'string' ? { pakaian } : pakaian && { pakaian: 'sendiri', ...pakaian }) });
      adegan.cuaca.ganti(cuaca, 0);
      if (lift) {
        const m = permainan.lift.mulutAntre(lift);
        permainan.jalankanOtomatis(null);
        permainan.taruh(m.x, m.z, m.arah, 1);
        permainan.kondisi = cuaca;
        permainan.ramaikan();
        permainan.antre(lift);
      } else if (balapan) {
        permainan.mulaiBalapan(balapan);
      } else if (fitur) {
        const f = medan.taman.find((q) => q.id === fitur);
        permainan.jalankanOtomatis(null);
        permainan.taruh(f.x + Math.sin(f.arah) * mundur, f.z + Math.cos(f.arah) * mundur, f.arah, laju);
      } else {
        const { id } = cariJalur(medan, jalur);
        permainan.taruhDiJalur(id, s);
        permainan.kondisi = cuaca;
        permainan.ramaikan();
        permainan.taruhDiJalur(id, s, { laju });
        permainan.jalankanOtomatis(tombol ? null : lanjut ? [id, cariJalur(medan, lanjut).id] : [id], { gaya: { benih, ...gaya } });
      }
      for (let i = 0; i < panas * 30; i++) permainan.langkah(1 / 30);
      if (tengok) permainan.kam.tengok(tengok);
      adegan.pindah();
    },
    cuaca: (id, detik = 0) => adegan.cuaca.ganti(id, detik),
    pilot: (urutan, opsi) => permainan.jalankanOtomatis(urutan, opsi),
    balapan(id) { permainan.mulaiBalapan(id); adegan.pindah(); },
    naikLift: (id) => permainan.antre(id),
    ukur(ya) { adegan.ukur.aktif = ya; adegan.ukur.bersihkan(); },
    hasilUkur: () => ({ ...adegan.ukur.hasil(), segitiga: adegan.renderer.info.render.triangles, gambar: adegan.renderer.info.render.calls, skala: adegan.pasca.atur.skala }),
  };
  window.__langkah = langkah;
  if (!window.__rekam) {
    // Paling banyak dua frame menunggu GPU: tanpa batas ini browser menumpuk frame lalu macet sekaligus.
    const gl = adegan.renderer.getContext(), antre = [], tempo = buatTempo();
    const tuntas = () => {
      while (antre.length && gl.clientWaitSync(antre[0], 0, 0) !== gl.TIMEOUT_EXPIRED) gl.deleteSync(antre.shift());
      return !antre.length;
    };
    let lalu;
    adegan.renderer.setAnimationLoop((kini) => {
      const ms = kini - (lalu ?? kini), selesai = tuntas();
      if ((!tempo.giliran(kini, ms) && ms) || antre.length > 1) return;
      lalu = kini;
      if (document.hidden) return;
      if (ms > 0) adegan.catatWaktu(tempo.catat(ms, selesai));
      const mulai = performance.now();
      langkah(ms / 1000);
      antre.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0));
      gl.flush();
      if (tempo.terkunci) setTimeout(() => tempo.periksa(performance.now() - mulai < RINGAN + 3 && tuntas()), mulai + RINGAN - performance.now());
    });
    document.addEventListener('visibilitychange', () => { lalu = undefined; });
  }
  window.__siap = true;
  lepasKtx2();
  // V8 membiarkan 300-an MB sampah pemuatan sampai beberapa menit; larik besar yang tak pernah disentuh (tak memakan RAM) membuatnya menyapu sekarang,
  // sesudah gambar pertama menaikkan tekstur terakhir ke kartu grafis. Bila alokasinya gagal, V8 menyapu sendiri nanti.
  setTimeout(() => { try { new ArrayBuffer(2 ** 28); } catch { /* memori sempit */ } }, 1000);
} catch (galat) {
  console.error(galat);
  clearTimeout(macet);
  window.__gagal = String(galat.stack ?? galat);
  ui.gagalMuat(galat.message);
}
