// Pemain ski lain di gunung: rombongan yang turun, beristirahat, antre, dan naik lift tanpa henti.
// Yang dekat pemain memakai fisika penuh, yang jauh mengikuti lintasan yang dihitung; keduanya berbagi satu letak
// di rute (s, geser) sehingga peralihannya tidak memindahkan orang.
import { buatSki } from '../fisika/ski.js';
import { buatPilot } from '../fisika/pilot.js';
import { jepit, halus, campur, bungkus, buatAcak, tambah } from '../fisika/mat.js';
import { buatRintangan } from './rintangan.js';
import { susunRute, titik, lengkungDi, proyeksi, DS } from './rute.js';
import { keadaanRingkas, isiRingkas } from './ringkas.js';
import { kejar, berhentiMelintang, kosongkan, masukanBaru } from './kejar.js';
import { susunRombongan, buatOrang, JENIS, setelanAcak } from './sifat.js';
import { buatAksiTaman } from './taman.js';

const DEKAT = 115, JAUH = 135; // m dari pemain: masuk dan keluar fisika penuh
const MAKS_DEKAT = 14;
const TAK_TERLIHAT = 350; // m; orang hanya dipindahkan bila sejauh ini dari pemain
const MAKS_ANTRE = { gondola: 10, kursi: 10, tarik: 4 }; // orang; kira-kira 20 detik menunggu
const RAMAI = { pagi: 1, senja: 0.55, mendung: 0.7, salju: 0.5 };
const PANDANG = { pagi: 26, senja: 20, mendung: 22, salju: 9 }; // orang di 80-650 m yang tampak dari jalur ramai
const JARI_BADAN = 0.34;
const JEJAK = 512, SEL_JEJAK = 0.5;
const G = 9.81;
const A = {}, B = {}, J = {}, W = { pos: [0, 0, 0], quat: [0, 0, 0, 1] };

export function buatNpc({ medan, lift, jumlah = 60, benih = 1 }) {
  const acak = buatAcak(benih * 977 + 5);
  const rintangan = buatRintangan(medan, lift);
  const rute = susunRute(medan, lift, rintangan);
  const pilih = (a) => a[Math.floor(acak() * a.length)];
  const antara = ([a, b]) => campur(a, b, acak());

  const daftar = [], rombongan = [];
  let waktu = 0, kejadian = [], terlarang = new Set(), giliran = 0, maksDekat = MAKS_DEKAT;
  const pemainKosong = { pos: [1e6, 0, 1e6], kec: [0, 0, 0], laju: 0, menumpang: null, tanah: {} };
  let pemain = pemainKosong;

  const dipakai = new Set();
  let nomor = 0;
  for (const s of susunRombongan(jumlah, acak)) {
    const g = { jenis: s.jenis, anggota: [], rute: null, tampil: true, berbaris: s.jenis === 'pelatih' || (s.jenis === 'keluarga' && acak() < 0.7), berikut: 0, jeda: 0, berhenti: false, putaran: 0, jejak: null }; // putaran = berapa kali rute baru dipilih di atas lift
    // Hanya pelatih yang berseragam: muridnya berpakaian sendiri-sendiri, tak ada yang semerah dia. Serombongan tak ada jaket yang sama, segunung tak ada jaket dan celana yang sama.
    const jaket = new Set(s.jenis === 'pelatih' ? ['merah', 'oranye'] : []);
    const kembar = (benih) => {
      const [atas, bawah] = setelanAcak(benih), setelan = `${atas} ${bawah}`;
      if (jaket.has(atas) || (dipakai.size < 100 && dipakai.has(setelan))) return true;
      jaket.add(atas); dipakai.add(setelan);
      return false;
    };
    if (s.jenis === 'pelatih') acak(); // undian warna rompi yang dulu: susunan gunung tiap benih tetap
    const v = antara(JENIS[s.jenis].v);
    for (let i = 0; i < s.ukuran; i++) {
      const jenis = s.jenis === 'pelatih' && i ? 'murid' : s.jenis, anak = s.jenis === 'keluarga' && i > 0 && (i < s.ukuran - 1 || s.ukuran === 2);
      const { id, skala, laju: lajuMau, koridor, belokan, tubuh, gaya, pakaian } = buatOrang(`n${++nomor}`, jenis, acak, { anak, kembar, v: v * (0.94 + 0.12 * acak()) });
      const ski = buatSki({ medan, tubuh }), ringkas = keadaanRingkas();
      // Ditulis utuh sekali: `...` atau sifat yang ditambahkan belakangan membuat V8 menyimpan orangnya sebagai kamus, dua kali lebih lambat.
      const a = {
        id, jenis, anak, skala, koridor: Math.min(koridor, 28), putaran: 0, belokan, tubuh, gaya, pakaian, g, urut: i, ski, ringkas, masukan: masukanBaru(), keadaan: ringkas, mode: 'turun', dekat: false, tampak: true, duduk: null,
        fase: 'turun', s: 0, lat: 0, geser: 0, geserMau: 0, laju: 0, lajuMau, fasa: acak() * 6.28, amp: 0, arah: 0, ox: 0, oz: 0, henti: null, sampai: false,
        pilot: null, batas: Infinity, batasPemain: false, jedaBerangkat: 0, mandiri: true, r: null, jarak: 0, v: 0, jedaLihat: (nomor % 6) / 60, jedaLajur: 0, goyah: 0, macet: 0, sLalu: 0, paksa: 0, tj: 0, buntut: false, tunggu: 0, lamaLift: 0, tundaRingkas: 0, pandang: false, alur: false, pilotTuntas: false, dorongFase: 0, terlihat: false, elak: 0, rebah: false, susur: 0, udaraY: null, vy: 0, tUdara: 0, lamaUdara: 0,
        aksi: s.jenis === 'taman' ? buatAksiTaman(tubuh, buatAcak(tubuh.benih + 3)) : null, bx: 0, by: 0, bz: 0, vx: 0, vz: 0,
      };
      g.anggota.push(a); daftar.push(a);
    }
    rombongan.push(g);
  }
  const pemimpin = (g) => g.anggota[0];
  const nilaiMaks = (g) => JENIS[g.jenis].nilai[1];

  // ---- memilih rute ----
  // Lift yang di atasnya ada jalur yang sanggup dituruni.
  const layak = new Map();
  for (let n = 0; n < 4; n++) layak.set(n, new Set([...rute.dari.keys()].filter((id) => rute.dari.get(id).some((r) => r.nilai <= n))));
  function bobotRute(g, r) {
    const [lo, hi, suka] = JENIS[g.jenis].nilai;
    if (r.nilai > hi || (r.deret && g.jenis !== 'taman') || terlarang.has(r)) return 0;
    let w = r.nilai < lo ? 0.15 : r.nilai === suka ? 1 : 0.45;
    if (g.jenis === 'taman') w = r.deret ? (r.lift === 'tarik' || r.tuju === 'tarik' ? 3 : 1) : 0.08;
    else if (r.jalur.includes(10)) w *= 0.3;
    if (!layak.get(hi).has(r.tuju)) w *= 0.05;
    w /= 1 + (lift.panjangAntre(r.tuju) / 6) ** 2;
    if (pemain.tanah?.jalur && r.jalur.includes(pemain.tanah.jalur)) w *= 2;
    return w;
  }
  function pilihRute(g, idLift, tuju) {
    const semua = rute.dari.get(idLift).filter((r) => !tuju || r.tuju === tuju), w = semua.map((r) => bobotRute(g, r)), jumlahW = w.reduce((a, b) => a + b, 0);
    if (!jumlahW && tuju) return null;
    if (!jumlahW) {
      // Tak ada yang cocok: yang termudah, sedapat mungkin bukan jalur yang ditutup.
      return semua.filter((r) => !r.deret).sort((a, b) => terlarang.has(a) - terlarang.has(b) || a.nilai - b.nilai || a.L - b.L)[0];
    }
    let u = acak() * jumlahW;
    for (let i = 0; i < semua.length; i++) if ((u -= w[i]) <= 0) return semua[i];
    return semua.at(-1);
  }

  // ---- letak dan jejak ----
  const paruh = (a, s = a.s) => Math.max(0.4, titik(a.r, s, 0, J).lebar / 2 - 2.2);
  const lajurAcak = (a) => { const w = Math.max(0, paruh(a) - a.koridor / 2); return (acak() * 2 - 1) * w; };
  function mulaiJejak(g) {
    if (!g.berbaris) return;
    const p = pemimpin(g);
    const j = g.jejak ??= { x: new Float32Array(JEJAK), z: new Float32Array(JEJAK), n: 0, sisa: 0 };
    // Ekor buatan di belakang pemimpin mengikuti rute, supaya pengikut punya jalan dari tempat berdirinya.
    j.n = 0;
    const panjang = Math.min(p.s, 60);
    for (let q = panjang; q > 0; q -= SEL_JEJAK) { titik(g.rute, p.s - q, p.lat, A); tulisJejak(j, A.x, A.z); }
    if (!j.n) { const { arah } = titik(g.rute, p.s, 0, A); tulisJejak(j, p.bx + Math.sin(arah) * SEL_JEJAK, p.bz + Math.cos(arah) * SEL_JEJAK); } // di pangkal rute pun jejak punya arah
    tulisJejak(j, p.bx, p.bz);
    for (const a of g.anggota) if (a !== p && a.fase === 'turun') { a.mandiri = a.r !== p.r || p.s - a.s > panjang || a.s > p.s + 3; if (!a.mandiri) { a.tj = Math.max(0, j.n - 1 - Math.max(1, (p.s - a.s) / SEL_JEJAK)); pasangGeser(a); } }
  }
  const tulisJejak = (j, x, z) => { j.x[j.n % JEJAK] = x; j.z[j.n % JEJAK] = z; j.n++; };
  function catatJejak(g) {
    const j = g.jejak, p = pemimpin(g);
    for (let i = 0; i < 8; i++) {
      const k = (j.n - 1) % JEJAK, dx = p.bx - j.x[k], dz = p.bz - j.z[k], d = Math.hypot(dx, dz);
      if (d < SEL_JEJAK) return;
      tulisJejak(j, j.x[k] + (dx / d) * SEL_JEJAK, j.z[k] + (dz / d) * SEL_JEJAK);
    }
  }
  function diJejak(j, u, o) {
    const m = Math.max(0, j.n - JEJAK + 2), t = jepit(u, m, j.n - 1.001), i = Math.floor(t), f = t - i, a = i % JEJAK, b = (i + 1) % JEJAK;
    // Arah dari rentang 3 m supaya patahan antar titik tidak tampak.
    const c = Math.max(m, i - 3) % JEJAK, d = Math.min(j.n - 1, i + 4) % JEJAK;
    o.x = campur(j.x[a], j.x[b], f); o.z = campur(j.z[a], j.z[b], f);
    o.arah = Math.atan2(-(j.x[d] - j.x[c]), -(j.z[d] - j.z[c]));
    return o;
  }
  // mandiri = tertinggal sejak barisan berangkat: turun sendiri sampai barisan berkumpul lagi.
  const membuntut = (a) => a.g.berbaris && a.urut > 0 && !a.mandiri && !a.henti && a.g.jejak && a.fase === 'turun' && pemimpin(a.g).fase === 'turun' && !pemimpin(a.g).henti && a.r === pemimpin(a.g).r;

  const celah = (a) => (a.g.jenis === 'pelatih' ? 5.5 : 7.5) * a.urut;

  // Tempat yang dihasilkan lintasan ringkas saat ini, tanpa simpangan (ox, oz).
  function lintasan(a, o) {
    if (membuntut(a)) return diJejak(a.g.jejak, a.tj, o);
    return titik(a.r, a.s, a.geser + a.amp * Math.sin(a.fasa), o);
  }
  // Simpangan diisi supaya lintasan baru berawal tepat di tempat orangnya berada.
  function pasangGeser(a) {
    a.buntut = membuntut(a);
    lintasan(a, A);
    a.ox = a.bx - A.x; a.oz = a.bz - A.z;
  }
  // Dari letak dunia ke letak rute; ayunan ringkas dimulai dari posisi dan arah yang sama.
  function pasangRingkas(a, x, z, arah, laju, sekitar = a.s) {
    const r = a.r;
    a.bx = x; a.bz = z; a.arah = arah; a.laju = laju;
    proyeksi(r, x, z, sekitar, A, 25);
    a.s = A.s; a.lat = A.lat;
    const w = Math.max(0, paruh(a) - a.koridor / 2);
    a.geser = jepit(a.lat, -w, w);
    // Yang sedang melintang tidak memulai ayunan yang lebih lebar daripada lajurnya.
    const { k, amp } = gelombang(a), miring = jepit(Math.tan(jepit(-bungkus(arah - titik(r, a.s, 0, A).arah), -1, 1)) / k, -amp, amp);
    a.amp = Math.hypot(a.lat - a.geser, miring); a.fasa = Math.atan2(a.lat - a.geser, miring);
    if (laju < 1) { a.geser = a.lat; a.amp = 0; } // yang berdiri melintang lereng tidak sedang berayun
    pasangGeser(a);
  }
  // Panjang dan lebar ayunan belok menurut laju dan kemahiran.
  const GEL = { k: 0, amp: 0 };
  function gelombang(a) {
    const km = a.tubuh.kemahiran, v = Math.max(3, a.laju), t = campur(0.95, 0.55, km) * (a.belokan === 'pendek' ? 0.75 : 1);
    const maks = Math.max(0.3, Math.min(a.koridor / 2, titik(a.r, a.s, 0, J).lebar / 2 - 1.5) * (a.belokan === 'pendek' ? 0.45 : 0.9));
    GEL.k = Math.max(campur(1.8, 7, km) / (v * v * t), t / maks);
    GEL.amp = t / GEL.k;
    return GEL;
  }

  // ---- pilot fisika ----
  function pasangPilot(a) {
    const r = a.r, i0 = Math.max(0, Math.floor(a.s / DS) - 2), garis = [];
    for (let i = i0; i < Math.min(r.n, i0 + 260); i++) garis.push([r.x[i], r.z[i]]);
    // Sisi belokan pertama disamakan dengan ayunan yang sedang berjalan.
    const kanan = Math.cos(a.fasa) > 0;
    let b = a.tubuh.benih + Math.floor(a.s);
    for (let n = 0; n < 12 && (buatAcak(b * 7919 + 13)() < 0.5) === kanan; n++) b++;
    a.pilot = buatPilot({ medan, garis, lebar: Math.max(6, a.koridor), gaya: { kemahiran: a.tubuh.kemahiran, kecepatan: a.lajuMau, jenis: a.belokan, ritme: a.tubuh.agresif, variasi: 0.6, benih: b } });
    a.pilotTuntas = i0 + 260 >= r.n; // garisnya sampai ujung rute: tak perlu disambung lagi
  }
  function keFisika(a) {
    a.ski.taruh(a.bx, a.bz, a.arah, a.laju);
    a.keadaan = a.ski.keadaan; a.dekat = true; a.pilot = null;
  }
  // Fisika menenggelamkan ski di salju bubuk, dan alurnya hanya tergali di dekat pemain (tekstur jejak 128 m).
  // Yang sudah berdiri sebelum itu tak punya alur: skinya di atas salju, bukan terkubur.
  function angkatSki(a) {
    const k = a.keadaan;
    if (a.jarak > 60) a.alur = false; else if (k.laju > 1) a.alur = true;
    if (a.alur || k.jatuh || k.diUdara) return;
    const w = 1 - halus(0.3, 1, k.laju);
    for (const o of [k.ski.ki, k.ski.ka]) { tambah(o.pos, o.pos, k.normal, 0.7 * w * o.tenggelam); o.tenggelam *= 1 - w; }
  }
  function keRingkas(a) {
    const k = a.ski.keadaan;
    a.keadaan = a.ringkas; a.dekat = false; a.pilot = null; a.udaraY = null;
    a.ringkas.simpang = k.simpang;
    pasangRingkas(a, k.pos[0], k.pos[2], k.laju > 1 ? k.arahLaju : k.arah, k.laju);
    isiKini(a, k.bajak);
  }
  // Keadaan ringkas diisi sekarang juga: yang tersimpan berasal dari tempat lama.
  function isiKini(a, bajak = 0) {
    D.x = a.bx; D.z = a.bz; D.arah = a.arah; D.laju = a.laju; D.lengkung = 0; D.bajak = bajak; D.dorong = false; D.y = null;
    isiRingkas(a.ringkas, medan, D, 0);
    a.tundaRingkas = 0;
  }

  // ---- menempatkan rombongan jauh dari pemain ----
  const jarakPemain = (x, z) => Math.hypot(x - pemain.pos[0], z - pemain.pos[2]);
  function kosong(x, z, r, kecuali = null) {
    for (const b of daftar) if (b.tampak && b.g !== kecuali && Math.hypot(b.bx - x, b.bz - z) < r) return false;
    return true;
  }
  function taruhRombongan(g, r, s) {
    for (const a of g.anggota) if (a.fase === 'lift') lift.buang(a.id);
    g.rute = r; g.tampil = true; g.berhenti = g.diDasar = false; g.jejak = null;
    const p = pemimpin(g), v = Math.min(p.lajuMau, 9), jarak = g.berbaris ? celah({ g, urut: 1 }) : 14;
    for (const a of g.anggota) {
      const u = Math.max(2, s - a.urut * jarak);
      a.r = r; a.fase = 'turun'; a.henti = null; a.sampai = false; a.tunggu = 0; a.tampak = true; a.mode = 'turun'; a.s = u; a.putaran = g.putaran;
      for (let i = 0; i < 8; i++) {
        a.geser = a.geserMau = g.berbaris ? 0 : lajurAcak(a);
        titik(r, u, a.geser, A);
        if (kosongHenti(a, A.x, A.z, 2)) break;
      }
      a.bx = A.x; a.bz = A.z; a.by = medan.tinggi(A.x, A.z);
      a.ski.taruh(A.x, A.z, A.arah, 0);
      a.keadaan = a.ringkas; a.dekat = false; a.duduk = null; a.rebah = false; a.paksa = 0; a.macet = 0; a.udaraY = null; a.goyah = 0;
      pasangRingkas(a, A.x, A.z, A.arah, v, u);
      isiKini(a);
    }
    p.amp = 0;
    jadwalHenti(g);
    mulaiJejak(g);
  }
  const jadwalHenti = (g) => { g.berikut = pemimpin(g).s + antara(JENIS[g.jenis].henti); };
  // near: hanya tempat 350–650 m dari pemain, supaya sekitar pemain tetap ramai tanpa ada yang muncul di depan mata.
  const liftTerdekat = (d = 450) => { let id = null; for (const l of lift.lift) { const m = lift.mulutAntre(l.id), e = jarakPemain(m.x, m.z); if (e < d) { d = e; id = l.id; } } return id; };
  function tempatkan(g, sekitarPemain) {
    let hasil = null;
    let tuju = sekitarPemain && liftTerdekat();
    if (tuju && sesak(tuju)) tuju = null;
    for (let i = 0; i < 40; i++) {
      const id = pilih([...rute.dari.keys()]);
      if (!layak.get(nilaiMaks(g)).has(id)) continue;
      const r = pilihRute(g, id), s = 40 + acak() * (r.L - 120);
      if (!bobotRute(g, r)) continue; // rute cadangan di atas kemampuannya hanya untuk yang sudah di atas lift
      titik(r, s, 0, B);
      const d = jarakPemain(B.x, B.z);
      if (d < TAK_TERLIHAT + 60 || (sekitarPemain && d > 700) || !kosong(B.x, B.z, 14, g)) continue;
      const nilai = acak() + (pemain.tanah?.jalur && B.id === pemain.tanah.jalur ? 1 : 0) + (r.tuju === tuju ? 0.7 : 0);
      if (!hasil || nilai > hasil.nilai) hasil = { r, s, nilai };
      if (!sekitarPemain) break;
    }
    if (!hasil) return false;
    taruhRombongan(g, hasil.r, hasil.s);
    return true;
  }
  function sembunyikan(g) {
    g.tampil = false;
    for (const a of g.anggota) {
      if (a.fase === 'lift') { lift.buang(a.id); a.fase = 'turun'; a.duduk = null; }
      a.tampak = false; a.mode = 'pulang'; a.dekat = false; a.keadaan = a.ringkas; a.bx = a.bz = 1e5; }
  }
  const jauhSemua = (g, d) => g.anggota.every((a) => jarakPemain(a.bx, a.bz) > d);
  const takTerlihat = (g, d) => jauhSemua(g, d) && !g.anggota.some((a) => a.terlihat);

  const antrean = (id) => daftar.reduce((n, a) => n + (a.tampak && a.duduk?.lift === id && a.duduk.fase !== 'menumpang' ? 1 : 0), 0);
  // Stasiun yang didatangi pemain diisi selagi masih jauh: di pelataran dan antrean, lalu di lereng menuju ke sana.
  // Orangnya diambil dari tempat yang tak terlihat dan hanya ditaruh di tempat yang tak terlihat.
  function isiStasiun(faktor) {
    const id = liftTerdekat(650);
    if (!id) return;
    // Selagi pelatarannya terlihat, yang mengobrol naik bergiliran supaya wahana tidak lewat kosong.
    const siap = rombongan.filter((q) => q.tampil && q.berhenti && q.diDasar && q.jeda > 1 && q.rute.tuju === id && pemimpin(q).sampai), mulut = lift.mulutAntre(id), dari = jarakPemain(mulut.x, mulut.z);
    if (acak() < 0.3 * faktor && antrean(id) < (dari < 90 ? 3 : 1) && siap.length > 1) siap[0].jeda = 0; // satu rombongan tetap di pelataran
    if (pemain.menumpang) return;
    const menuju = (a) => (a.fase === 'lift' ? a.duduk.lift === id && a.duduk.fase !== 'menumpang' : a.r.tuju === id && a.r.L - a.s < 700);
    const naik = (a) => a.duduk?.lift === id && a.duduk.fase === 'menumpang' && Math.hypot(a.bx - mulut.x, a.bz - mulut.z) < 400;
    let n = 0, m = 0;
    for (const a of daftar) if (a.tampak) { if (menuju(a)) n++; if (naik(a)) m++; }
    const jauh = rombongan.filter((g) => g.tampil && takTerlihat(g, 450) && !g.anggota.some((a) => menuju(a) || naik(a)));
    const sepi = siap.length < 3 * faktor && dari > TAK_TERLIHAT + 40;
    if (!jauh.length || (!sepi && n >= 20 * faktor && m >= 14 * faktor)) return;
    const g = pilih(jauh), r = pilihRute(g, pilih([...rute.dari.keys()].filter((k) => rute.dari.get(k).some((q) => q.tuju === id))), id);
    if (!r) return;
    if (m < 14 * faktor && ((n >= 20 * faktor && !sepi) || acak() < 0.5)) { isiWahana(g, r); return; }
    for (const d of [0, 8, 0, 16, 60, 110, 170, 240, 320, 400, 500, 600]) {
      titik(r, r.L - (d || 33), 0, B);
      if (jarakPemain(B.x, B.z) < TAK_TERLIHAT || (d ? !kosong(B.x, B.z, d < 20 ? 4 : 14, g) : g.berbaris)) continue;
      if (d && d < 20 && sesak(id)) continue;
      taruhRombongan(g, r, r.L - (d || 60));
      g.diDasar = d < 85;
      if (d || taruhMengobrol(g)) return;
    }
  }
  // Rombongan yang sudah duduk di wahana kosong di bagian bawah kabel, sampai sMaks dari stasiun bawah; benar bila berhasil.
  function isiWahana(g, r, sMaks = 400) {
    const l = lift.ambilLift(r.tuju);
    if (g.anggota.length > l.J.kursi.length) return false;
    for (let n = 0; n < 30; n++) {
      const i = Math.floor(acak() * l.jumlah), { pos, s, tau } = lift.wahana(l, i, W);
      if (s > sMaks || tau < Math.max(l.tau.muat + 8, l.tau.tutup + 1) || tau > l.tau.turun - 14 || l.isi[i].some((q) => q !== null) || jarakPemain(pos[0], pos[2]) < TAK_TERLIHAT + 6) continue;
      taruhRombongan(g, r, r.L - 60);
      g.anggota.forEach((a, u) => { if (lift.dudukkan(l.id, a.id, i, u)) { duduk(a); a.lamaLift = 1; } }); // badannya menyusul ke kursi di langkah ini juga
      return true;
    }
    return false;
  }
// Antrean yang sudah ada ditambah yang sebentar lagi masuk.
  function sesak(id) {
    let n = 0;
    for (const a of daftar) if (a.tampak && (a.fase === 'lift' ? a.duduk.lift === id && (a.duduk.fase === 'baris' || a.duduk.fase === 'masuk') : a.r.tuju === id && !a.henti && a.r.L - a.s < 60)) n++;
    return n >= MAKS_ANTRE[id];
  }

  // ---- orang di kejauhan ----
  // Bidang pandang kira-kira kamera di belakang pemain.
  const pandang = { arah: 0, tingkat: 1, jalur: 0, giliran: 0, x: 1e9, z: 0 };
  const TINGKAT = { hijau: 1, biru: 1, merah: 1, hitam: 0.25 };
  function dalamPandang(x, z, maks = 650, lebar = 1.1) {
    const dx = x - pemain.pos[0], dz = z - pemain.pos[2], maju = -dx * Math.sin(pandang.arah) - dz * Math.cos(pandang.arah);
    return maju > 0 && Math.abs(-dx * Math.cos(pandang.arah) + dz * Math.sin(pandang.arah)) < maju * lebar && dx * dx + dz * dz < maks * maks;
  }
  function takTertutup(x, y, z) {
    const [px, py, pz] = pemain.pos, dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
    for (let e = 15; e < d - 8; e += 18) if (medan.tinggi(px + (dx * e) / d, pz + (dz * e) / d) > py + 2.4 + ((y - 0.5 - py) * e) / d) return false; // dari kamera ke kepala orang
    return true;
  }
  // Garis pandang melewati sedikitnya dua pohon: di balik hutan. Hanya untuk menghitung ramainya; hutan tidak menutup rapat.
  function balikPohon(x, y, z) {
    const [px, py, pz] = pemain.pos, dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
    let n = 0;
    for (let e = 20; e < d - 6; e += 12) {
      const qx = px + (dx * e) / d, qz = pz + (dz * e) / d;
      if (py + 2.4 + ((y - 1.4 - py) * e) / d - medan.tinggi(qx, qz) < 12 && rintangan.jarak(qx, qz, 3.5) < 3.5 && rintangan.ke < rintangan.jumlahPohon && ++n > 1) return true;
    }
    return false;
  }
  // terlihat = tidak tertutup bukit sejauh inti/kawan.js menggambar, juga sedikit di luar bingkai karena kamera menoleh; pandang = benar-benar tampak di bingkai.
  // Seluruh rombongan yang ditaruh di u, sampai ke tepi lajurnya, tertutup bukit atau lebih jauh dari 480 m.
  function tersembunyi(q, u, g) {
    for (let i = 0; i < g.anggota.length; i++) for (const lat of [-14, 14]) {
      titik(q, Math.max(2, u - i * 14), lat, B);
      const d = jarakPemain(B.x, B.z);
      if (d < 150 || (d < 480 && dalamPandang(B.x, B.z, 650, 4) && takTertutup(B.x, medan.tinggi(B.x, B.z), B.z))) return false;
    }
    return true;
  }
  function tilik(a) {
    a.terlihat = a.tampak && dalamPandang(a.bx, a.bz, 900, 4) && takTertutup(a.bx, a.by, a.bz);
    a.pandang = a.terlihat && dalamPandang(a.bx, a.bz) && !balikPohon(a.bx, a.by, a.bz);
  }
  // Arah turun jalur terdekat.
  function arahJalur(x, z) {
    let d = Infinity, arah = 0;
    for (const { garis: g } of medan.jalur) for (let i = 1; i < g.length; i++) { const e = (g[i][0] - x) ** 2 + (g[i][1] - z) ** 2; if (e < d) { d = e; arah = Math.atan2(g[i - 1][0] - g[i][0], g[i - 1][1] - g[i][1]); } }
    return arah;
  }
  // Letak pemain pada rute yang melewati jalurnya, atau null.
  function sPemain(r) {
    if (!r.jalur.includes(pandang.jalur)) return null;
    let d = 120 * 120, k = null;
    for (let i = 0; i < r.n; i += 3) if (r.id[i] === pandang.jalur) { const e = (r.x[i] - pemain.pos[0]) ** 2 + (r.z[i] - pemain.pos[2]) ** 2; if (e < d) { d = e; k = i; } }
    return k === null ? null : k * DS;
  }
  // Menjaga banyaknya orang kecil di depan: terutama di jalur yang sedang dituruni pemain, juga di lereng lain yang tampak.
  // Yang ditambahkan muncul di balik bukit atau sejauh `jauh` m, diambil dari tempat yang tak tampak.
  // siap = layar masih gelap: boleh ditaruh di mana pun sejak 85 m.
  // dekat = rombongan 12-47 m di depan (tiga detik kemudian 30-80 m), supaya jalur ramai tidak lengang bila pandangan ke bawah tertutup.
  function isiPandang(cuaca, siap = false, dekat = false) {
    const sasaran = (typeof cuaca === 'number' ? 26 * cuaca : PANDANG[cuaca] ?? 26) * pandang.tingkat, jauh = cuaca === 'salju' ? 330 : 480, tuju = liftTerdekat(650);
    const kini = new Map(), sKini = (q) => { if (!kini.has(q)) kini.set(q, sPemain(q)); return kini.get(q); };
    const diRute = (a, dari, ke) => { const u = a.fase === 'turun' ? sKini(a.r) : null; return u !== null && a.s > u + dari && a.s < u + ke; };
    let n = 0, l = 0, balik = 0; // balik = yang hanya tertutup pohon: muncul begitu pemain maju
    for (const a of daftar) if (a.tampak && a.jarak > 80) { if (a.pandang) n++; else if (a.terlihat && a.jarak < 650) balik++; if (diRute(a, 60, 700)) l++; }
    if ((n >= sasaran || n + balik >= 1.3 * sasaran) && !dekat) return false;
    const luang = rombongan.filter((g) => g.tampil && g.anggota.every((a) => a.fase !== 'lift' && !a.terlihat && a.jarak > 200 && !diRute(a, -900, 700) && (!tuju || a.r.tuju !== tuju || a.r.L - a.s > 700)));
    if (!luang.length) return false;
    const g = pilih(luang), semua = [...rute.dari.values()].flat().filter((q) => bobotRute(g, q) > 0), sini = semua.filter((q) => sKini(q) !== null);
    if (!semua.length) return false;
    g.anggota.forEach(tilik);
    if (g.anggota.some((a) => a.terlihat)) return true;
    let hasil = null;
    for (let i = 0; i < (siap ? 60 : 25); i++) {
      const depan = sini.length && (dekat || (l < 1.4 * sasaran && i % 4 < 3)), q = pilih(depan ? sini : semua);
      const u = depan ? sKini(q) + (dekat ? 12 + acak() * 35 : 90 + acak() * 560) : 40 + acak() * (q.L - 130);
      if (u > q.L - 90) continue;
      titik(q, u, 0, B);
      const d = jarakPemain(B.x, B.z);
      if (d < (dekat ? 11 : 85) || (!depan && !dalamPandang(B.x, B.z)) || !kosong(B.x, B.z, 9 + acak() * 20, g)) continue;
      const tampak = dalamPandang(B.x, B.z, 650, 4) && takTertutup(B.x, medan.tinggi(B.x, B.z), B.z);
      if (tampak ? !siap && d < jauh : !depan || (!siap && d < 160)) continue; // di balik bukit hanya di jalur ini: nanti terlihat
      if (!siap && !tampak && !tersembunyi(q, u, g)) continue;
      const nilai = acak() + (tampak && dalamPandang(B.x, B.z) && !balikPohon(B.x, medan.tinggi(B.x, B.z), B.z) ? 1 : 0);
      if (!hasil || nilai > hasil.nilai) hasil = { q, u, nilai };
      if (hasil.nilai > 1.5) break;
    }
    if (!hasil) return true;
    taruhRombongan(g, hasil.q, hasil.u);
    if (acak() < 0.4) taruhMenepi(g);
    for (const a of g.anggota) { a.jarak = jarakPemain(a.bx, a.bz); tilik(a); }
    return true;
  }

  function aturKeramaian(cuaca) {
    const faktor = typeof cuaca === 'number' ? cuaca : RAMAI[cuaca] ?? 1;
    if (pemain !== pemainKosong) for (let i = 0; i < 2; i++) isiPandang(cuaca);
    if (pemain !== pemainKosong) isiStasiun(faktor);
    const sasaran = Math.round(jumlah * faktor);
    let tampil = 0, sekitar = 0, naik = 0;
    for (const a of daftar) if (a.tampak) { tampil++; if (a.fase === 'lift') naik++; if (a.duduk?.fase !== 'menumpang' && jarakPemain(a.bx, a.bz) < TAK_TERLIHAT) sekitar++; }
    if (tampil > sasaran + 3) {
      const g = rombongan.find((q) => q.tampil && takTerlihat(q, TAK_TERLIHAT));
      if (g) sembunyikan(g);
    } else {
      const g = rombongan.find((q) => !q.tampil && tampil + q.anggota.length <= sasaran + 3);
      if (g) tempatkan(g, pemain !== pemainKosong);
      else if (pemain !== pemainKosong && sekitar < 18 * faktor) {
        const jauh = rombongan.filter((q) => q.tampil && (naik > 14 ? takTerlihat(q, 450) : takTerlihat(q, 750) && q.anggota.every((a) => a.fase !== 'lift'))); // kursi tidak dikosongkan
        if (jauh.length) tempatkan(pilih(jauh), true);
      }
    }
  }

  // ---- lift ----
  function masukLift(a) {
    const g = a.g, id = a.r.tuju, k = a.keadaan;
    // Antrean panjang di lembah yang tak terlihat tidak ditambah; rombongannya sudah berada di lereng lain.
    if (antrean(id) >= MAKS_ANTRE[id] && takTerlihat(g, TAK_TERLIHAT) && tempatkan(g, pemain !== pemainKosong)) return;
    // Satu per satu di mulut antrean: yang di belakang menunggu tempat.
    for (const b of daftar) if (b !== a && b.fase === 'lift' && b.duduk?.fase === 'masuk' && Math.hypot(b.bx - a.bx, b.bz - a.bz) < 1.5) return;
    // Tanpa `bersama`: pasangan tetap membuat kursi T dan antrean lebih kosong, sehingga pemain menunggu lama lalu naik sendirian.
    if (!lift.antre(id, a.id, { pos: k.pos, arah: k.arah, laju: Math.min(k.laju, 1.6) })) return;
    if (!a.dekat) a.ski.taruh(a.bx, a.bz, a.arah, 0);
    duduk(a);
  }
  function duduk(a) {
    a.fase = 'lift'; a.mode = 'lift'; a.henti = null; a.pilot = null;
    a.duduk = lift.dudukan(a.id);
    [a.bx, a.by, a.bz] = a.duduk.pos;
    a.ski.tumpangi(a.duduk.tumpang);
    a.keadaan = a.ski.keadaan;
  }
  function turunLift(e) {
    const a = daftar.find((q) => q.id === e.id);
    if (!a || a.fase !== 'lift') return;
    const g = a.g;
    a.fase = 'turun'; a.mode = 'turun'; a.duduk = null;
    a.ski.taruh(e.pos[0], e.pos[2], e.arah, e.kecepatan);
    a.keadaan = a.ski.keadaan; a.dekat = true; a.pilot = null; a.paksa = 0; a.macet = 0;
    // Yang pertama sampai di atas memilih rute untuk rombongannya.
    // Yang tertinggal saat teman-temannya sudah turun lagi berjalan sendiri menuju lift yang sama.
    const sendiri = () => pilihRute(g, e.lift, g.rute.tuju) ?? pilihRute(g, e.lift);
    if (a.putaran === g.putaran || g.rute.lift !== e.lift || (a === pemimpin(g) && terlarang.has(g.rute))) {
      if (g.anggota.some((b) => b !== a && b.fase === 'turun' && b.r === g.rute) && a !== pemimpin(g)) a.r = sendiri();
      else { a.r = g.rute = pilihRute(g, e.lift); g.putaran++; g.jejak = null; g.berhenti = true; g.diDasar = false; g.berikut = Infinity; }
    } else a.r = terlarang.has(g.rute) ? sendiri() : g.rute; // teman-temannya turun sebelum jalurnya ditutup
    a.putaran = g.putaran;
    a.s = 0;
    proyeksi(a.r, e.pos[0], e.pos[2], 0, A, 12);
    a.s = A.s; a.lat = A.lat; a.laju = e.kecepatan; a.arah = e.arah; a.bx = e.pos[0]; a.bz = e.pos[2];
    a.sampai = false; a.tunggu = 0;
    a.mandiri = true;
    if (a.r !== g.rute || !g.berhenti) {
      a.henti = null; a.geserMau = lajurAcak(a);
      if (a === pemimpin(g) && a.r === g.rute) mulaiJejak(g); // barisannya sudah berangkat lebih dulu
      return;
    }
    // Tempat menunggu teman: beberapa meter di depan, di sisi kursinya, di luar lorong yang dilewati orang di belakangnya.
    // Dari lift tarik rute berbelok tajam di 15 m pertama, jadi menunggunya sesudah belokan itu.
    let h = null;
    const sebelah = a.lat < 0 ? -1 : 1;
    for (let i = 0; i < 36 && !h; i++) {
      const s = a.s + (e.lift === 'tarik' ? 20 : 9) + (i >> 1) % 9 * 2.2 + acak(), tepi = Math.min(titik(a.r, s, 0, B).lebar / 2 - 1, 5.5) - (i & 1 ? 1.8 : 0), lat = (i < 18 ? sebelah : -sebelah) * (Math.max(3, tepi) + acak() * 0.4);
      if (i & 1 && tepi < 3) continue;
      titik(a.r, s, lat, B);
      if (kosongHenti(a, B.x, B.z, 2)) h = { s, lat, sisi: lat > 0 ? -1 : 1, x: B.x, z: B.z, lorong: jepit(a.lat, -0.7, 0.7) }; // lurus dulu, menepi di ujung
    }
    if (!h) titik(a.r, a.s + 22, 0, B);
    a.henti = h ?? { s: a.s + 22, lat: 0, sisi: 1, x: B.x, z: B.z };
    g.jeda = g.anggota.length > 1 ? 4 + acak() * 14 : acak() < 0.4 ? 3 + acak() * 15 : 0.5;
    if (e.lift !== 'tarik' && acak() < 0.25) g.jeda += 30 + acak() * 50; // mengobrol lama di atas, dekat kafe
  }
  const kosongHenti = (a, x, z, r) => {
    for (const b of daftar) if (b !== a && b.tampak && (Math.hypot(b.bx - x, b.bz - z) < r || (b.henti && Math.hypot(b.henti.x - x, b.henti.z - z) < r))) return false;
    return jarakPemain(x, z) > r;
  };

  // ---- rombongan: kapan berhenti dan berangkat ----
  function langkahRombongan(g, dt) {
    if (!g.tampil || !g.rute) return;
    const p = pemimpin(g);
    if (g.berhenti) {
      // Yang sudah menuruni rute ini dan naik lift lagi mendahului; ia tidak ditunggu.
      const mendahului = (a) => a.fase === 'lift' && a.putaran === g.putaran;
      let siap = true;
      for (const a of g.anggota) if (!mendahului(a) && (a.fase === 'lift' || a.r !== g.rute || !a.henti || !a.sampai)) { siap = false; a.tunggu += dt; }
      // Yang sudah lama tertinggal tidak ditunggu selamanya.
      if (!siap && !g.anggota.every((a) => mendahului(a) || (a.fase !== 'lift' && a.sampai) || a.tunggu > (g.berbaris ? 90 : 45))) return;
      if ((g.jeda -= dt) > 0) { if (g.jeda < 1.5) for (const a of g.anggota) a.rebah = false; return; } // bangkit dulu
      if (adaDariAtas(p)) return;
      if (g.diDasar && g.rute.L - p.s < 60 && sesak(g.rute.tuju)) { g.jeda = 3 + acak() * 5; return; } // antre nanti saja
      g.berhenti = false;
      jadwalHenti(g);
      g.anggota.forEach((a, i) => { if (a.fase === 'turun') { a.jedaBerangkat = g.berbaris ? 0 : i * (1 + acak()); a.sampai = false; a.tunggu = 0; } });
      if (p.fase === 'turun') { lepasHenti(p); mulaiJejak(g); }
      return;
    }
    for (const a of g.anggota) if (a.henti && a.fase === 'turun' && (a.jedaBerangkat -= dt) <= 0) lepasHenti(a);
    if (p.fase !== 'turun' || p.r !== g.rute) return;
    if (g.berbaris && !p.henti) catatJejak(g);
    // Berhenti terjadwal, atau karena ada yang jatuh atau tertinggal.
    const r = g.rute;
    // Pelataran bawah: separuh rombongan mengobrol dulu di samping arus sebelum masuk antrean.
    if (!g.diDasar && r.L - p.s < 85) {
      g.diDasar = true;
      if ((acak() < 0.5 || sesak(r.tuju)) && mengobrolDiDasar(g)) return;
    }
    const tertinggal = g.anggota.some((a) => a !== p && a.fase === 'turun' && a.r === p.r && (a.keadaan.jatuh || p.s - a.s > (g.berbaris ? 45 : 130)));
    if (p.s > g.berikut || (tertinggal && p.s > g.berikut - 1e5 && !g.sudahTunggu)) {
      const s = p.s + jepit(p.laju * p.laju / 2.4, 8, 90) + 6;
      if (s > r.L - 90 || titik(r, s, 0, A).id === 0 || r.fitur.some((f) => Math.abs(f.s - s) < 30)) { if (!tertinggal) g.berikut += 40; return; }
      g.sudahTunggu = tertinggal;
      menepi(g, s, (p.lat || acak() - 0.5) > 0 ? 1 : -1, tertinggal ? 2 : antara(JENIS[g.jenis].jeda));
    } else if (!tertinggal) g.sudahTunggu = false;
  }
  // Letak berdiri serombongan [maju, samping] dari yang terbawah: bergerombol tak teratur, kelas ski berderet longgar.
  function gerombol(g) {
    const n = g.anggota.length, o = [];
    let mundur = 0;
    for (let i = 0; i < n; i++, mundur += 1.2 + acak() * acak() * 5) for (let k = 0; k < 30; k++) {
      const p = g.jenis === 'pelatih' ? [-mundur - acak() * 0.6, (acak() - 0.5) * 4] : [-acak() * (0.6 + 0.9 * n), (acak() - 0.5) * (1 + 0.8 * n)];
      if (k < 29 && o.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1.25)) continue;
      o.push(p); break;
    }
    return o.sort((p, q) => q[0] - p[0]);
  }
  function mengobrolDiDasar(g) {
    const r = g.rute, s = r.L - 26 - acak() * 14, sisi = acak() < 0.5 ? 1 : -1, tepi = 6 + acak() * 3;
    const letak = gerombol(g).map(([u, l]) => [s + u, sisi * tepi + l]);
    if (!letak.every(([u, lat]) => { titik(r, u, lat, B); return rintangan.jarak(B.x, B.z, 1.2) >= 1.2 && kosongHenti(pemimpin(g), B.x, B.z, 1.4); })) return false;
    let i = 0;
    berhentiDi(g, 15 + acak() * 60, sisi, () => letak[i++]);
    return true;
  }
  // Rombongan yang baru ditaruh langsung sudah berdiri mengobrol di pelataran, atau beristirahat di tepi jalur.
  function taruhMengobrol(g) {
    if (!mengobrolDiDasar(g)) return false;
    langsungBerdiri(g);
    return true;
  }
  function taruhMenepi(g) {
    const p = pemimpin(g), r = g.rute, sisi = acak() < 0.5 ? 1 : -1;
    if (titik(r, p.s, 0, A).id === 0 || r.fitur.some((f) => Math.abs(f.s - p.s) < 30)) return;
    menepi(g, p.s, sisi, (10 + acak() * 70));
    langsungBerdiri(g);
  }
  function menepi(g, s, sisi, jeda) {
    const letak = gerombol(g);
    let i = 0;
    berhentiDi(g, jeda, sisi, (a) => {
      const [u, l] = letak[i++], su = Math.max(s + u, a.s + 3), w = titik(g.rute, su, 0, A).lebar / 2;
      return [su, sisi * Math.min(w - 2 + l, w - 0.8)];
    });
  }
  function langsungBerdiri(g) {
    for (const a of g.anggota) {
      const h = a.henti;
      titik(g.rute, h.s, 0, B);
      a.geser = a.geserMau = h.lat; a.amp = 0;
      pasangRingkas(a, h.x, h.z, B.arah - h.sisi * 1.4 + h.putar, 0, h.s);
      isiKini(a);
      a.sampai = true;
    }
  }
  // Seluruh rombongan berhenti; tempat(a) -> [s, geser] dipanggil dari yang paling depan.
  function berhentiDi(g, jeda, sisi, tempat) {
    g.berhenti = true; g.jeda = jeda;
    let ke = Math.floor(acak() * 4); // berselang-seling: kawan sebelah tak menghadap ke arah yang sama
    for (const a of [...g.anggota].sort((q, w) => w.s - q.s)) {
      if (a.fase !== 'turun' || a.r !== g.rute) continue;
      const [s, lat] = tempat(a);
      titik(a.r, s, lat, B);
      a.henti = { s, lat, sisi: ke & 1 ? sisi : -sisi, putar: (ke & 2 ? 1 : -1) * (0.2 + acak() * (Math.hypot(...medan.lereng(B.x, B.z)) < 0.05 ? 1 : 0.25)), x: B.x, z: B.z };
      ke++;
      a.sampai = false; a.tunggu = 0;
      a.rebah = jeda > 18 && !g.berbaris && !g.diDasar && acak() < 0.22; // istirahat panjang: sebagian duduk di salju
      if (!a.dekat) pasangRingkas(a, a.bx, a.bz, a.arah, a.laju);
    }
  }
  function lepasHenti(a) {
    a.henti = null; a.sampai = a.rebah = false; a.pilot = null;
    a.geserMau = a.g.berbaris ? 0 : lajurAcak(a);
    if (!a.dekat) pasangRingkas(a, a.bx, a.bz, a.arah, a.laju);
  }
  // Menengok ke atas sebelum berangkat.
  function adaDariAtas(a) {
    const o = titik(a.r, a.s, 0, A), fx = -Math.sin(o.arah), fz = -Math.cos(o.arah);
    for (const b of benda) {
      if (b === a || b.g === a.g || b.v < 4) continue; // yang baru turun dari lift lebih pelan dan lewat di samping
      const dx = b.bx - a.bx, dz = b.bz - a.bz, maju = dx * fx + dz * fz;
      if (maju < 0 && maju > -5 * b.v - 5 && Math.abs(dx * -fz + dz * fx) < 7) return true;
    }
    return false;
  }

  // ---- melihat orang lain ----
  const benda = []; // semua yang bisa ditabrak pada langkah ini
  const badanPemain = { bx: 0, by: 0, bz: 0, vx: 0, vz: 0, v: 0, g: null, id: 'pemain', jari: 0 };
  const badanLain = [];
  // Sekitar 10 kali per detik: batas laju di belakang orang lambat, dan lajur yang lebih lengang.
  function lihat(a) {
    const o = titik(a.r, a.s, 0, A), v = a.laju, jauh = 8 + 2.2 * v;
    let fx = -Math.sin(o.arah), fz = -Math.cos(o.arah);
    // Baru turun dari lift: depan = arah ke pangkal rute, sebab rute-rute dari sana berlainan arah dan orangnya bisa saling menunggu.
    if (a.dekat && a.s < 3) { titik(a.r, a.s + 8, a.henti?.lorong ?? 0, B); const x = B.x - a.bx, z = B.z - a.bz, d = Math.hypot(x, z) || 1; fx = x / d; fz = z / d; }
    a.batas = Infinity; a.batasPemain = false;
    let sempit = false;
    const depan = [], x0 = a.bx, z0 = a.bz;
    for (let i = 0; i < benda.length; i++) {
      if (Math.abs(PX[i] - x0) > 46 || Math.abs(PZ[i] - z0) > 46 || benda[i] === a) continue;
      const b = benda[i], dx = b.bx - a.bx, dz = b.bz - a.bz;
      if (Math.abs(dx) > 45 || Math.abs(dz) > 45) continue;
      const maju = dx * fx + dz * fz, samping = dx * -fz + dz * fx;
      if (maju < 0.2 || maju > jauh || Math.abs(samping) > 12) continue;
      const vb = b.vx * fx + b.vz * fz;
      depan.push(maju, samping, vb);
      if (Math.abs(samping) < jepit(0.8 + 0.4 * v, 0.8, b === badanPemain ? 2.6 : 1.9) && vb < v + 0.5) { // yang nyaris diam bisa lewat di samping orang
        const batas = Math.max(0, vb) + Math.sqrt(2.4 * Math.max(0, maju - 2.4)) * 0.9;
        if (batas < a.batas) { a.batas = batas; a.batasPemain = b === badanPemain; }
        sempit = true;
      }
    }
    a.jedaLajur -= 0.1;
    if (sempit && a.jedaLajur <= 0 && !a.henti && !membuntut(a) && a.s < a.r.L - 25) {
      const w = Math.max(paruh(a) - (a.dekat ? 1.5 : 0), 0.4), kini = a.dekat ? a.lat : a.geser;
      let baik = a.geserMau, nilai = Infinity;
      for (let i = -3; i <= 3; i++) {
        const c = jepit(kini + i * 3.2, -w, w);
        let n = Math.abs(i) * 0.5;
        for (let j = 0; j < depan.length; j += 3) if (depan[j + 2] < v) n += Math.max(0, 4.5 - Math.abs(a.lat + depan[j + 1] - c)) * (1.4 - depan[j] / jauh);
        if (n < nilai) { nilai = n; baik = c; }
      }
      a.geserMau = baik;
      a.jedaLajur = 1.4;
    }
    // Benda diam di depan lajur.
    const t = jepit(v * 1.4, 4, 16);
    titik(a.r, a.s + t, a.dekat ? a.lat : a.geser, B);
    if (rintangan.jarak(B.x, B.z, 2.2) < 2.2 && !a.henti) {
      const s = (rintangan.x - B.x) * Math.cos(B.arah) - (rintangan.z - B.z) * Math.sin(B.arah);
      a.geserMau = jepit((a.dekat ? a.lat : a.geser) + (s > 0 ? -3.5 : 3.5), -paruh(a), paruh(a));
      a.jedaLajur = 1;
    }
  }

  // Menghindar seketika untuk yang berfisika penuh: orang yang akan berpapasan kurang dari 1,7 m, dan pohon.
  function elak(a, dt) {
    const k = a.keadaan, m = a.masukan, v = k.laju;
    if (v < 0.8 || k.diUdara || k.jatuh || k.menumpang) return;
    const vx = k.kec[0], vz = k.kec[2], fx = vx / v, fz = vz / v;
    const x0 = a.bx, z0 = a.bz;
    let kuat = 0, sisi = 0, rem = 0, sempat = false;
    for (let i = 0; i < benda.length; i++) {
      if (Math.abs(PX[i] - x0) > 31 || Math.abs(PZ[i] - z0) > 31 || benda[i] === a) continue;
      const b = benda[i], dx = b.bx - a.bx, dz = b.bz - a.bz;
      if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue;
      const maju = dx * fx + dz * fz, samping = dx * -fz + dz * fx, pem = b === badanPemain;
      if (maju < (pem ? -0.3 - 0.8 * Math.abs(samping) : -0.3)) continue; // yang di belakang yang wajib menghindar; pemain di samping tetap diberi jalan
      const wx = vx - b.vx, wz = vz - b.vz, w2 = wx * wx + wz * wz;
      if (w2 < 0.05) continue;
      let t = jepit((dx * wx + dz * wz) / w2, 0, 2.4);
      const ex = dx - wx * t, ez = dz - wz * t;
      // s = letak samping orang itu saat berpapasan (+ = kanan), dengan memperhitungkan belokan yang sedang berjalan.
      const lurus = ex * -fz + ez * fx, batas = (pem ? 2.3 : 1.5) + 0.03 * v; // pemain tak terduga: jarak lebih longgar dan rem lebih awal
      let s = lurus - 0.5 * G * k.S * Math.min(t, 1) ** 2, e = Math.min(Math.hypot(ex, ez), Math.hypot(s, ex * fx + ez * fz));
      // Pemain yang meluncur bersisian lalu menikung kemari: lengkung keduanya ikut diramal, sebab menurut garis lurus mereka tak pernah bertemu.
      // Pemain yang mengerem juga: dengan laju tetap ia baru tampak berbahaya sesudah jauh lebih pelan.
      if (pem && b.v > 2) for (const c of pemain.rem ? [0.4, 0.8, 1.2] : [0.4, 0.8]) {
        const q = 0.5 * G * c * c, sp = (pemain.S ?? 0) / b.v, sr = (0.5 * (pemain.rem ?? 0)) / b.v;
        const ux = dx - wx * c + q * (k.S * fz - sp * b.vz - sr * b.vx), uz = dz - wz * c + q * (sp * b.vx - k.S * fx - sr * b.vz), d = Math.hypot(ux, uz);
        if (d < Math.min(e, batas)) { e = d; s = ux * -fz + uz * fx; t = Math.min(t, c); }
      }
      if (e > batas || t >= 2.4) continue;
      const u = (1 - t / 2.4) * (1 - 0.5 * e / batas);
      if (u > kuat) {
        kuat = u;
        sisi = Math.abs(s) > 0.15 ? -Math.sign(s) : a.elak || (a.urut % 2 ? 1 : -1);
        // Pemain yang sejajar dijauhi ke sisi sendiri, tidak dipotong di depannya; mengerem hanya untuk yang di depan.
        const sejajar = pem && Math.abs(samping) > 0.6 && Math.abs(samping) > 0.6 * maju;
        if (sejajar) sisi = -Math.sign(samping);
        // Ski yang diseret melintang untuk mengerem hampir tak membelok: selama belokan masih sempat membuka 1,7 m di dalam jalur, pemain dilewati tanpa mengerem.
        // Ruas di bawah 7,8 m (hanya antarfitur taman) tak punya sisa itu di sisi mana pun: di situ tepinya boleh dilewati sedikit.
        const muat = (arah, perlu) => t > 0.3 && 0.35 * k.aMaks * (t - 0.3) ** 2 > perlu && (paruh(a) < 1.7 || a.lat * arah < paruh(a) - 1.7);
        sempat = pem && muat(sisi, 1.7 - Math.abs(s));
        // Jalurnya habis di sisi itu: lewat sisi satunya bila masih sempat, supaya tak terlempar ke luar jalur.
        if (pem && !sempat && !sejajar && muat(-sisi, 1.7 + Math.abs(s))) { sisi = -sisi; sempat = true; }
        rem = pem ? (maju > 0 && t < 1.6 && !sempat ? jepit(1.1 * (1 - t / 1.6) + 0.25, 0, 1) : 0) : t < 0.9 ? 0.7 * (1 - t / 0.9) + 0.2 : 0;
      }
    }
    for (const t of [0.35, 0.8, 1.4]) {
      const x = k.pos[0] + vx * t, z = k.pos[2] + vz * t;
      const d = rintangan.jarak(x, z, 1.1), { nx, nz } = rintangan;
      if (d >= 1.1) continue;
      const u = 1 - 0.35 * t;
      if ((vx * t - nx * d) * fx + (vz * t - nz * d) * fz < 0.3) continue; // permukaannya sudah di samping atau di belakang, mis. menara tempat turun dari lift
      if (u > kuat) {
        kuat = u; sempat = false;
        const jauhi = nx * -fz + nz * fx; // tegak lurus dinding: ke ujung yang lebih dekat
        sisi = Math.abs(jauhi) > 0.2 ? Math.sign(jauhi) : (rintangan.x - x) * -fz + (rintangan.z - z) * fx > 0 ? -1 : 1; rem = t < 0.5 ? 0.6 : 0.2;
      }
      break;
    }
    a.elak = kuat ? sisi : 0;
    if (!kuat) return;
    const w = halus(0.1, 0.6, kuat);
    m.belok = campur(m.belok, sisi, w);
    m.rem = sempat && a.batasPemain ? 0 : Math.max(m.rem, rem);
    if (rem > 0.3) m.dorong = 0;
    m.tekuk = 0;
  }

  // ---- gerak satu orang ----
  // Laju yang diinginkan dari keadaan rombongan, henti, ujung rute, dan orang di depan.
  function lajuSasaran(a) {
    const g = a.g, r = a.r;
    let v = a.lajuMau;
    if (titik(r, a.s + 6, 0, J).id === 0) v = Math.min(v, 5.5);
    if (!g.berbaris && a.urut > 0 && pemimpin(g).fase === 'turun' && pemimpin(g).r === r) v *= jepit(1 + (pemimpin(g).s - a.s - 8 * a.urut) / 70, 0.65, 1.3);
    // Melambat sebelum tikungan tajam.
    for (let d = 4; d < 30; d += 8) v = Math.min(v, Math.sqrt(3.5 / Math.max(0.004, Math.abs(lengkungDi(r, a.s + d))) + 2 * d));
    v = Math.min(v, Math.sqrt(1.8 * Math.max(0, r.L - 4 - a.s)) + 1.2);
    if (a.henti) v = Math.min(v, Math.sqrt(campur(2.2, 5, halus(0.4, 0.8, a.tubuh.kemahiran)) * Math.max(0, a.henti.s - a.s)) + 0.5); // yang mahir mengerem pendek di ujung
    return Math.min(v, a.batas);
  }

  function gerakFisika(a, dt) {
    const k = a.ski.keadaan, m = kosongkan(a.masukan), r = a.r;
    proyeksi(r, k.pos[0], k.pos[2], a.s, A);
    a.s = A.s; a.lat = A.lat; a.laju = k.laju;
    if (k.jatuh || (k.menumpang && !a.aksi)) { a.pilot = null; return; }
    const v = lajuSasaran(a), ld = jepit(k.laju * 0.95, a.henti?.lorong !== undefined && a.s < 6 ? 8 : 3.5, 20); // turun dari lift: belok lebar supaya laju tidak hilang
    if (a.aksi && r.deret && !a.henti && a.aksi.langkah(m, k, r, a.s, dt)) { a.pilot = null; if (!k.diUdara && a.batas < v + 0.1) m.rem = Math.max(m.rem, 0.4); return; }
    if (k.diUdara) return;
    if (a.henti) {
      a.pilot = null;
      const h = a.henti, d = h.s - a.s, sisa = Math.hypot(h.x - k.pos[0], h.z - k.pos[2]);
      // Sampai di titiknya sendiri, bukan sekadar sejajar: yang masih di tengah lajur terus menepi.
      if (a.sampai || sisa < 1.2 || d < -2 || (d < 5 && k.laju < 0.3 && a.macet > 3)) {
        berhentiMelintang(m, k, h);
        if (k.laju < 0.3) a.sampai = true;
        return;
      }
      if (d < 6) { kejar(m, k, h.x, h.z, Math.min(v, 0.8 + 0.6 * sisa)); return; }
      titik(r, Math.min(a.s + ld, a.henti.s + 1.5), a.henti.lorong !== undefined ? (d < 7 ? a.henti.lat : a.henti.lorong) : d < 40 ? a.henti.lat : campur(a.henti.lat, a.lat, 0.5), B);
      kejar(m, k, B.x, B.z, v);
      return;
    }
    if (membuntut(a)) {
      a.pilot = null;
      const j = a.g.jejak;
      // Kemajuan di jejak: maju selama titik berikutnya lebih dekat.
      const dj = (u) => { diJejak(j, u, B); return (B.x - k.pos[0]) ** 2 + (B.z - k.pos[2]) ** 2; };
      for (let n = 0, d = dj(a.tj); n < 12 && a.tj < j.n - 2; n++) { const e = dj(a.tj + 1); if (e > d) break; d = e; a.tj++; }
      const kurang = (j.n - 1 - a.tj) * SEL_JEJAK - celah(a);
      diJejak(j, a.tj + jepit(k.laju * 0.8, 2.5, 12) / SEL_JEJAK, B);
      kejar(m, k, B.x, B.z, Math.min(a.batas, jepit(pemimpin(a.g).laju + kurang * 0.45, 0, a.lajuMau * 1.6)));
      return;
    }
    // Sambungan sempit dan mulut antrean diikuti langsung; di jalur pilot yang berbelok-belok.
    if (titik(r, a.s + 5, 0, J).id === 0 || r.L - a.s < 45 || (r.deret && J.lebar < 9)) {
      a.pilot = null;
      titik(r, a.s + ld, jepit(a.geserMau, -Math.max(0, J.lebar / 2 - 2), Math.max(0, J.lebar / 2 - 2)), B);
      kejar(m, k, B.x, B.z, v);
      return;
    }
    if (!a.pilot || (!a.pilotTuntas && a.pilot.total - a.pilot.kemajuan < 60)) pasangPilot(a);
    const w = Math.max(0, J.lebar / 2 - 2 - a.koridor / 2);
    a.geserMau = jepit(a.geserMau, -w - a.koridor * 0.3, w + a.koridor * 0.3);
    a.pilot.geserJalur += jepit(a.geserMau - a.pilot.geserJalur, -2.5 * dt, 2.5 * dt);
    a.pilot.kecepatan = Math.max(1, v);
    a.pilot.selesai = false;
    Object.assign(m, a.pilot.langkah(dt, k));
    if (a.batas < k.laju - 0.5) m.rem = Math.max(m.rem, jepit((k.laju - a.batas) * 0.4, 0.1, 1));
  }

  const D = { x: 0, z: 0, arah: 0, laju: 0, lengkung: 0, bajak: 0, dorong: false, y: null, vy: 0, tUdara: 0, lamaUdara: 0 };
  function gerakRingkas(a, dt) {
    const r = a.r, buntut = membuntut(a);
    // Barisan bubar atau terbentuk (pemimpin naik lift, berhenti): lintasannya berganti, tempatnya tidak.
    if (buntut !== a.buntut) pasangRingkas(a, a.bx, a.bz, a.arah, a.laju);
    lintasan(a, B);
    const xl = B.x + a.ox, zl = B.z + a.oz;
    let vt = lajuSasaran(a);
    if (a.sampai) vt = 0;
    titik(r, a.s, 0, A);
    const turun = A.turun, dasarArah = A.arah, dasarLengkung = A.lengkung;
    if (buntut) vt = Math.min(a.batas, jepit(pemimpin(a.g).laju + ((a.g.jejak.n - 1 - a.tj) * SEL_JEJAK - celah(a)) * 0.45, 0, a.lajuMau * 1.6));
    const datar = turun < 0.045 && a.laju < 4;
    if (datar && !buntut) vt = Math.min(vt, 3);
    // Percepatan oleh lereng, atau dorongan tongkat di tempat datar.
    const naik = datar ? 1 : jepit(G * turun * 0.75 - 0.2, 0.5, 3.2);
    if (a.udaraY === null) a.laju += jepit((vt - a.laju) * 1.6, -3.2, naik) * dt;
    a.laju = Math.max(0, a.laju);
    if (a.laju < 0.05 && vt < 0.05) a.laju = 0;
    const v = a.laju, x0 = a.bx, z0 = a.bz;
    let arahMau, kurva;
    if (buntut) {
      a.tj = Math.min(a.tj + (v * dt) / SEL_JEJAK, a.g.jejak.n - 1.01);
      lintasan(a, A);
      arahMau = A.arah;
      kurva = -bungkus(arahMau - a.arah) / Math.max(0.5, v * 0.25);
      proyeksi(r, A.x, A.z, a.s, B); a.s = B.s; a.lat = B.lat;
    } else {
      // Ayunan yang masih lebih lebar daripada lajunya dibuat lebih panjang, bukan lebih tajam.
      const { k: k0, amp } = gelombang(a), k = k0 * Math.min(1, amp / Math.max(a.amp, 1e-6)), tepi = a.henti ? a.henti.lat : a.geserMau;
      const w = Math.max(0.3, A.lebar / 2 - 1.5), dekatHenti = a.henti ? halus(45, 12, a.henti.s - a.s) : 0;
      const lurus = r.id[Math.min(r.n - 1, Math.floor(a.s / DS) + 1)] === 0 || (r.deret && A.lebar < 9) ? 0 : 1;
      a.amp += jepit((Math.min(amp, w) * lurus * (1 - dekatHenti) - a.amp) * Math.min(1, dt * 0.7), -0.35 * v * dt, 0.35 * v * dt); // yang pelan tidak tergeser ke samping
      const maks = a.henti ? Infinity : Math.max(0, w - a.amp), g0 = a.geser;
      a.geser += jepit(jepit(tepi, -maks, maks) - a.geser, -0.3 * v * dt, 0.3 * v * dt);
      const lat0 = a.amp * k * Math.cos(a.fasa), miring = Math.sqrt(1 + lat0 * lat0);
      // Di sisi luar tikungan satu meter rute lebih panjang di tempat orangnya, jadi ia maju lebih sedikit di rute.
      titik(r, a.s + 0.5, a.lat, J);
      const ds = (v * dt) / miring / Math.max(1, 2 * Math.hypot(J.x + a.ox - xl, J.z + a.oz - zl));
      a.s = Math.min(a.s + ds, r.L);
      a.fasa += k * ds;
      a.lat = a.geser + a.amp * Math.sin(a.fasa);
      arahMau = dasarArah - Math.atan(lat0 + (ds > 1e-4 ? (a.geser - g0) / ds : 0));
      kurva = dasarLengkung - a.amp * k * k * Math.sin(a.fasa);
      titik(r, a.s, a.lat, A);
    }
    // Simpangan dari peralihan ditutup pelan, sebanding dengan laju.
    const off = Math.hypot(a.ox, a.oz);
    if (off > 1e-3) { const t = Math.min(off, Math.max(0.12, 0.28 * v) * dt * Math.min(1.5, 0.4 + off)) / off; a.ox -= a.ox * t; a.oz -= a.oz * t; }
    a.bx = A.x + a.ox; a.bz = A.z + a.oz;
    // Bangunan, pohon, dan menara dilewati dengan menyusuri tepinya.
    const e = rintangan.jarak(a.bx, a.bz, JARI_BADAN);
    if (e < JARI_BADAN) {
      const gx = rintangan.nx, gz = rintangan.nz, q = Math.min(JARI_BADAN - e, (1.2 * v + 1) * Math.min(dt, 1 / 30));
      a.susur = 1;
      a.ox += gx * q; a.oz += gz * q; a.bx += gx * q; a.bz += gz * q;
    }
    if (a.henti && a.henti.s - a.s < 0.8 && v < 0.6) a.sampai = true;
    if (v < 0.8 && a.henti) arahMau = a.henti.arah ?? dasarArah - a.henti.sisi * 1.4 + (a.henti.putar ?? 0); // yang sudah berdiri tetap menghadap ke sana
    else if (v > 1 && off > 0.3) { const gx = a.bx - x0, gz = a.bz - z0; if (Math.hypot(gx, gz) > 0.3 * v * dt) arahMau = Math.atan2(-gx, -gz); }
    a.arah = bungkus(a.arah + jepit(bungkus(arahMau - a.arah) * (1 - Math.exp(-dt / 0.12)), -(v < 0.8 ? 1.1 : 3) * dt, (v < 0.8 ? 1.1 : 3) * dt));

    // Kicker: lepas dari bibir lalu jatuh bebas sampai menyentuh salju lagi.
    const y = medan.tinggi(a.bx, a.bz);
    if (a.udaraY === null && r.deret && v > 5) {
      const f = r.fitur.find((q) => q.o.jenis === 'kicker' && q.s <= a.s && q.s > a.s - v * dt - 0.05);
      if (f && Math.abs(a.lat) < 2) { a.udaraY = y; a.vy = v * Math.sin((f.o.sudutLepas * Math.PI) / 180); a.tUdara = 0; a.lamaUdara = f.o.udara; }
    }
    if (a.udaraY !== null) { a.vy -= G * dt; a.udaraY += a.vy * dt; a.tUdara += dt; if (a.udaraY <= y) a.udaraY = null; }
    a.by = a.udaraY ?? y;
    D.x = a.bx; D.z = a.bz; D.arah = a.arah; D.laju = v; D.lengkung = kurva; D.y = a.udaraY; D.vy = a.vy; D.tUdara = a.tUdara; D.lamaUdara = a.lamaUdara;
    D.bajak = a.tubuh.kemahiran < 0.4 && v > 0.5 ? jepit(0.5 + 0.4 * (a.laju - vt), 0.3, 0.9) * (1 - a.tubuh.kemahiran) : 0;
    D.dorong = datar && v > 0.6 && !a.henti;
    isiRingkas(a.ringkas, medan, D, dt);
    // Yang jauh diteruskan lurus di antara dua hitungan: pakai gerak sesungguhnya, termasuk ayunan yang menyempit.
    if (a.jarak >= 150 && dt > 0) { a.ringkas.kec[0] = (a.bx - xl) / dt; a.ringkas.kec[2] = (a.bz - zl) / dt; }
  }

  // Letak semua benda dalam larik padat: saringan pasangan yang murah.
  let PX = new Float64Array(256), PZ = new Float64Array(256);
  function salinLetak() {
    if (benda.length > PX.length) { PX = new Float64Array(benda.length * 2); PZ = new Float64Array(benda.length * 2); }
    for (let i = 0; i < benda.length; i++) { PX[i] = benda[i].bx; PZ[i] = benda[i].bz; }
  }
  // ---- sentuhan badan ----
  function pisahkan(dt) {
    salinLetak();
    for (let i = 0; i < benda.length; i++) {
      const a = benda[i], x0 = PX[i], z0 = PZ[i];
      for (let j = i + 1; j < benda.length; j++) {
        if (Math.abs(PX[j] - x0) > 1.6 || Math.abs(PZ[j] - z0) > 1.6) continue;
        const b = benda[j], dx = b.bx - a.bx, dz = b.bz - a.bz;
        if (Math.abs(dx) > 1.4 || Math.abs(dz) > 1.4) continue;
        const d = Math.hypot(dx, dz) || 1e-3;
        if (Math.abs(a.by - b.by) > 1.7 || (tetap(a) && tetap(b))) continue;
        // Jarak pribadi dijaga pelan; tumpang tindih badan ditolak secepat keduanya mendekat, yang terlanjur menyatu digeser, tidak dilempar.
        const lekat = 2 * JARI_BADAN - d, ringan = 1.3 - d;
        if (ringan <= 0) continue;
        const nx = dx / d, nz = dz / d, dekat = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        const dorong = lekat > 0 ? Math.min(lekat, (Math.max(0, dekat) + 3) * dt) : Math.min(ringan, 0.5 * dt);
        const wa = tetap(a) ? 0 : tetap(b) ? 1 : 0.5;
        geserkan(a, -nx * dorong * wa, -nz * dorong * wa); geserkan(b, nx * dorong * (1 - wa), nz * dorong * (1 - wa));
        if (lekat > 0 && dekat > 0.3) { bentur(a, -nx, -nz, dekat, wa, b); bentur(b, nx, nz, dekat, 1 - wa, a); }
      }
      // Batang pohon dan menara.
      if (a.dekat && a.ski && a.fase !== 'lift') {
        const e = rintangan.jarak(a.bx, a.bz, JARI_BADAN);
        if (e < JARI_BADAN) {
          const { nx, nz } = rintangan, v = -(a.vx * nx + a.vz * nz);
          const q = Math.min(JARI_BADAN - e, (a.v + 3) * dt); // yang terlanjur di dalam digeser keluar, tidak dilempar
          geserkan(a, nx * q, nz * q);
          if (v > 0) bentur(a, nx, nz, v, 1, null);
        }
      }
    }
  }
  const tetap = (a) => !a.ski || a.fase === 'lift';
  function geserkan(a, x, z) {
    if (!a.ski || a.fase === 'lift') return;
    const { com, pos } = a.keadaan;
    com[0] += x; com[2] += z; pos[0] += x; pos[2] += z; a.bx += x; a.bz += z;
    if (!a.dekat) { a.ox += x; a.oz += z; }
  }
  // Tabrakan: laju mendekat dihapus; pelan membuat goyah, keras menjatuhkan.
  function bentur(a, nx, nz, laju, bagian, lawan) {
    if (!a.ski && a !== badanPemain) return; // perekam dan lawan balap: bukan pemain yang tertabrak
    if (!a.ski) { kejadian.push({ jenis: 'tabrak_pemain', oleh: lawan?.id ?? null, laju, dorong: [nx * laju * 0.4, 0, nz * laju * 0.4] }); return; }
    if (a.fase === 'lift' || !a.dekat) return;
    const k = a.ski.keadaan;
    k.kec[0] += nx * laju * bagian; k.kec[2] += nz * laju * bagian;
    if (k.jatuh) return;
    if (laju > 3.2 + 2.5 * a.tubuh.kemahiran) a.ski.jatuhkan('tabrakan');
    else if (laju > 0.8) a.goyah = 0.9;
    if (laju > 0.8) kejadian.push({ jenis: 'tabrakan', id: a.id, laju, pos: [...k.pos], jatuh: k.jatuh });
  }

  // Orang lift tak bisa berbelok atau menunggu: pemain bebas yang berdiri di jalannya didesak pelan keluar dari barisan.
  const desak = [0, 0], RUANG = 0.7;
  function desakPemain(dt) {
    let x = 0, z = 0, sx = 0, sz = 0, terancam = false;
    if (pemain.com && !pemain.menumpang && !pemain.jatuh) for (const a of daftar) {
      if (!a.tampak || a.fase !== 'lift' || a.jarak > 6 || Math.abs(a.by - badanPemain.by) > 1.7) continue;
      const dx = pemain.pos[0] - a.bx, dz = pemain.pos[2] - a.bz, d = Math.hypot(dx, dz) || 1e-3, v = Math.hypot(a.vx, a.vz);
      if (v > 0.3) {
        const ux = a.vx / v, uz = a.vz / v, maju = dx * ux + dz * uz, samping = dx * -uz + dz * ux;
        if (maju > -0.5 && maju < 0.8 + 1.2 * v && Math.abs(samping) < 2.5) {
          sx += -uz * (samping || 1e-3); sz += ux * (samping || 1e-3); // simpangan dari seluruh barisan yang datang: semuanya mendesak ke sisi yang sama
          terancam ||= Math.abs(samping) < RUANG;
        }
      }
      if (d < RUANG) { x += (dx / d) * (1 - d / RUANG) * 5; z += (dz / d) * (1 - d / RUANG) * 5; }
      const dekat = ((a.vx - badanPemain.vx) * dx + (a.vz - badanPemain.vz) * dz) / d, kena = d < 2 * JARI_BADAN;
      if (kena && !a.menyentuh && dekat > 0.3) bentur(badanPemain, dx / d, dz / d, dekat, 1, a); // sekali tiap sentuhan
      a.menyentuh = kena;
    }
    if (terancam) { const q = 1.6 / (Math.hypot(sx, sz) || 1); x += sx * q; z += sz * q; }
    const w = 1 - Math.exp(-dt / 0.1), q = Math.min(1, 1.6 / (Math.hypot(x, z) || 1));
    desak[0] += (x * q - desak[0]) * w; desak[1] += (z * q - desak[1]) * w;
    if (!pemain.com || pemain.menumpang || pemain.jatuh || Math.hypot(desak[0], desak[1]) < 0.01) { desak[0] = desak[1] = 0; return; }
    for (const p of [pemain.pos, pemain.com]) { p[0] += desak[0] * dt; p[2] += desak[1] * dt; }
  }

  // Penumpang lift yang lewat di atas kepala tidak menghalangi siapa pun.
  const diAtas = (b, naik) => naik && b.by - medan.tinggi(b.bx, b.bz) > 4;

  // ---- satu langkah ----
  const jauhDekat = [];
  // dtLift: lift sudah maju sebingkai penuh, jadi dudukannya dibaca sekali per bingkai; dibagi menurut dt, lajunya terbaca berlipat.
  function satu(dt, cuaca, dtLift) {
    waktu += dt;
    if (pemain !== pemainKosong) {
      const pindah = jarakPemain(pandang.x, pandang.z) > 20; // pemain dipindahkan: arah pandang dan yang terlihat dihitung ulang
      pandang.x = pemain.pos[0]; pandang.z = pemain.pos[2];
      pandang.arah = bungkus(pandang.arah + bungkus((pemain.laju > 1 ? pemain.arahLaju : pemain.arah) - pandang.arah) * (pindah ? 1 : Math.min(1, 1.5 * dt)));
      const j = medan.jalur.find((q) => q.id === pemain.tanah?.jalur);
      if (j) { pandang.tingkat = TINGKAT[j.tingkat]; pandang.jalur = j.id; }
      for (let i = 0; i < 3; i++) tilik(daftar[pandang.giliran = (pandang.giliran + 1) % daftar.length]);
    }
    if ((giliran += dt) > 1) { giliran = 0; aturKeramaian(cuaca); }
    benda.length = 0;
    const P0 = pemain.pos;
    if (pemain !== pemainKosong) {
      badanPemain.bx = P0[0]; badanPemain.by = P0[1]; badanPemain.bz = P0[2]; badanPemain.vx = pemain.kec[0]; badanPemain.vz = pemain.kec[2]; badanPemain.v = pemain.laju;
      if (!diAtas(badanPemain, pemain.menumpang)) benda.push(badanPemain);
    }
    npc.lain.forEach((k, i) => {
      const b = badanLain[i] ??= { g: null, id: null };
      b.bx = k.pos[0]; b.by = k.pos[1]; b.bz = k.pos[2]; b.vx = k.kec[0]; b.vz = k.kec[2]; b.v = k.laju;
      if (!diAtas(b, k.menumpang)) benda.push(b);
    });
    jauhDekat.length = 0;
    for (const a of daftar) if (a.tampak) {
      a.jarak = jarakPemain(a.bx, a.bz); if (!diAtas(a, a.fase === 'lift')) benda.push(a);
      if (a.fase === 'lift') continue;
      if (a.dekat || a.jarak <= JAUH) jauhDekat.push(a); else if (a.paksa > 0) a.paksa -= dt; // yang jauh tak perlu diurutkan
    }
    salinLetak();
    // Fisika penuh untuk yang terdekat; yang sedang jatuh atau melayang diselesaikan dulu.
    jauhDekat.sort((a, b) => a.jarak - b.jarak);
    jauhDekat.forEach((a, i) => {
      const k = a.ski.keadaan;
      if (a.paksa > 0 && !(a.dekat && k.jatuh)) a.paksa -= dt;
      if (a.dekat) {
        if ((a.jarak > JAUH || i >= maksDekat + 3 || a.paksa > 0) && ((!k.diUdara && !k.jatuh && !k.menumpang) || a.jarak > 400)) keRingkas(a);
      } else if (a.jarak < DEKAT && i < maksDekat && a.paksa <= 0 && a.udaraY === null && (Math.abs(a.ringkas.condong) < 0.12 || a.jarak < DEKAT - 20)) keFisika(a);
    });
    for (const g of rombongan) langkahRombongan(g, dt);
    for (const a of daftar) {
      if (!a.tampak) continue;
      if (a.fase === 'lift') {
        a.duduk = lift.dudukan(a.id, a.duduk) ?? a.duduk;
        if (pemain === pemainKosong) { [a.bx, a.by, a.bz] = a.duduk.pos; a.lamaLift = 1; continue; } // tak ada yang melihat
        // Penumpang yang jauh digambar kecil: cukup diperbarui bergantian.
        a.lamaLift += dtLift;
        if (dtLift && (a.jarak < 160 || a.lamaLift > 0.1)) {
          a.ski.langkah(Math.min(0.1, a.lamaLift), a.masukan);
          a.lamaLift = 0;
          const k = a.ski.keadaan, d = a.duduk;
          if (d.ski === 'kaki' && d.laju > 0.35 && (d.fase === 'masuk' || d.fase === 'baris' || d.fase === 'maju')) {
            a.dorongFase = (a.dorongFase + dtLift / 1.1) % 1;
            k.mode = 'tongkat'; k.siklus = { jenis: 'tongkat', fase: a.dorongFase, kuat: 0.6 };
          }
        }
      } else {
        if ((a.jedaLihat -= dt) <= 0) { a.jedaLihat += 0.1; if (a.jedaLihat < 0) a.jedaLihat = 0.1; lihat(a); }
        if (a.dekat) {
          gerakFisika(a, dt);
          if (!a.sampai) elak(a, dt);
          if (a.goyah > 0) { a.goyah -= dt; a.masukan.belok = jepit(a.masukan.belok + 0.7 * Math.sin(waktu * 9 + a.urut), -1, 1); a.masukan.rem = Math.max(a.masukan.rem, 0.3); }
          if (!a.sampai || a.keadaan.laju > 0.05 || a.keadaan.jatuh || (a.tundaRingkas += dt) > 0.06) { a.ski.langkah(dt, a.masukan); a.tundaRingkas = 0; angkatSki(a); } // yang berdiri diam cukup sesekali
        } else {
          a.tundaRingkas += dt; a.susur -= dt;
          if (a.jarak < 150 || a.susur > 0 || pemain === pemainKosong || a.udaraY !== null || a.tundaRingkas > 0.06) { gerakRingkas(a, a.tundaRingkas); a.tundaRingkas = 0; }
          else for (let c = 0; c < 3; c++) { const q = a.keadaan.kec[c] * dt; a.keadaan.pos[c] += q; a.keadaan.com[c] += q; } // jauh: lintasannya cukup dihitung 15 kali per detik
        }
        jagaMacet(a, dt);
        if (a.r.L - a.s < 7 && a.laju < 3.2 && !a.keadaan.jatuh && !a.henti) masukLift(a);
      }
      const k = a.keadaan;
      a.bx = k.pos[0]; a.by = k.pos[1]; a.bz = k.pos[2]; a.vx = k.kec[0]; a.vz = k.kec[2]; a.v = k.laju;
      if (a.rebah && a.sampai && k.laju < 0.05 && !k.jatuh) k.mode = 'duduk';
      a.mode = a.fase === 'lift' ? 'lift' : k.jatuh ? 'jatuh' : a.sampai ? 'diam' : 'turun';
    }
    pisahkan(dt);
    desakPemain(dt);
  }
  // Tak maju padahal tidak sedang berhenti atau menunggu antrean: beberapa detik dituntun lintasan ringkas.
  function jagaMacet(a, dt) {
    if (a.sampai) { a.macet = 0; a.sLalu = a.s; return; }
    a.macet += dt;
    if (Math.abs(a.s - a.sLalu) > 1.5) { a.macet = 0; a.sLalu = a.s; return; }
    if (a.dekat && a.s < 6 && a.henti && a.macet > 2.5) { a.macet = 0; a.batas = Infinity; a.jedaLihat = 2; return; } // tempat turun dari lift tidak boleh buntu
    const mulut = !a.henti && a.jarak < 12 && a.r.L - a.s < 45; // di jalan masuk antrean dekat pemain: perekam di tengahnya diputari, tidak ditunggu
    if (a.macet > (mulut ? 4 : 9)) {
      a.macet = 0; a.jedaLajur = 0;
      // Tertahan di belakang orang: yang hendak berhenti berhenti di situ, yang berbaris keluar dari barisan dan memilih lajur sendiri.
      if (a.henti && !a.keadaan.jatuh) { a.sampai = true; return; }
      if (membuntut(a)) { a.mandiri = true; a.geserMau = lajurAcak(a); if (!a.dekat) pasangRingkas(a, a.bx, a.bz, a.arah, a.laju); return; }
      if (a.jarak < 12 && !mulut) { a.geserMau = lajurAcak(a); return; }
      a.batas = Infinity; a.jedaLihat = 2.5;
      if (a.dekat && !mulut) { a.paksa = 6; if (!a.keadaan.diUdara && !a.keadaan.jatuh) keRingkas(a); } else a.geserMau = lajurAcak(a);
    }
  }

  // Pindah ke rute lain dari lift yang sama selagi semuanya belum lewat simpangnya; benar bila berhasil.
  function alihkan(g, kena) {
    const bisa = (a, r) => { if (r.lift !== a.r.lift) return false; titik(r, proyeksi(r, a.bx, a.bz, a.s, A).s, 0, A); return Math.hypot(a.bx - A.x, a.bz - A.z) < A.lebar / 2; };
    const boleh = rute.semua.filter((r) => bobotRute(g, r) > 0 && kena.every((a) => bisa(a, r)));
    if (!boleh.length) return false;
    const r = pilih(boleh), p = pemimpin(g);
    for (const a of kena) {
      a.r = r; a.pilot = null; a.mandiri = true;
      const h = a.henti;
      if (h) { proyeksi(r, h.x, h.z, a.s, A); h.s = A.s; h.lat = A.lat; }
      proyeksi(r, a.bx, a.bz, a.s, A); a.s = A.s; a.lat = A.lat;
      a.geserMau = lajurAcak(a);
      if (!a.dekat) pasangRingkas(a, a.bx, a.bz, a.arah, a.laju);
    }
    if (terlarang.has(g.rute)) { g.rute = r; if (!g.berhenti && p.fase === 'turun') mulaiJejak(g); }
    return true;
  }

  const npc = {
    daftar, rombongan, rute, rintangan,
    lain: [], // keadaan pemain ski lain yang harus dihindari juga: perekam, lawan balapan
    get kejadian() { return kejadian; }, // {jenis:'tabrakan'|'tabrak_pemain', ...} selama langkah terakhir
    // Jalur yang ditutup untuk balapan, dan garis lombanya {x, z, n}: rutenya tak dipilih lagi, begitu juga rute lain yang memotong garis itu.
    // Dipanggil saat kamera terpotong: yang di dekat lift berganti rute, yang sudah di jalurnya dipindahkan jauh dari pemain.
    tutup(ids, garis = null) {
      const memotong = (r) => {
        for (let i = 0, d; i < r.n; i += Math.max(1, Math.floor((d - 6) / 8))) { // titik rute paling renggang 8 m
          d = Infinity;
          for (let k = 0; k < garis.n; k += 4) d = Math.min(d, (r.x[i] - garis.x[k]) ** 2 + (r.z[i] - garis.z[k]) ** 2);
          if ((d = Math.sqrt(d)) < 6) return true;
        }
        return false;
      };
      terlarang = new Set(rute.semua.filter((r) => r.jalur.some((id) => ids.includes(id)) || (garis && memotong(r))));
      for (const g of rombongan) if (g.tampil) {
        const kena = g.anggota.filter((a) => a.fase === 'turun' && terlarang.has(a.r));
        if (kena.length && !alihkan(g, kena) && !tempatkan(g, false)) sembunyikan(g);
      }
    },
    // Panggil sekali per langkah sesudah lift.langkah(dt). pemain = keadaan fisikanya atau null; cuaca = id kondisi atau 0..1; dipercepat = perjalanan lift dipercepat.
    langkah(dt, keadaanPemain = null, cuaca = 'pagi', dipercepat = false) {
      kejadian = [];
      pemain = keadaanPemain ?? pemainKosong;
      for (const e of lift.kejadian) if (e.jenis === 'turun') turunLift(e);
      const cepat = dipercepat && pemain !== pemainKosong && maksDekat > 0; // perjalanan lift dipercepat: semua di lintasan ringkas dengan langkah lebih kasar
      if (cepat) maksDekat = -3;
      const n = pemain === pemainKosong || (maksDekat < 0 && !cepat) ? 1 : Math.max(1, Math.ceil(dt / (cepat ? 0.1 : 0.034) - 1e-6));
      for (let i = 0; i < n; i++) satu(dt / n, cuaca, i ? 0 : dt);
      if (cepat) maksDekat = MAKS_DEKAT;
      return daftar;
    },
    // Menjalankan gunung sebelum pemain datang supaya lift dan antrean sudah terisi.
    panaskan(detik = 240, cuaca = 'pagi', dt = 1 / 10) {
      for (let t = 0; t < detik; t += dt) { lift.langkah(dt); npc.langkah(dt, null, cuaca); }
    },
    // Pemain dipindahkan ke (x, z) selagi layar gelap: antrean, pelataran, dan lereng di sekitarnya langsung berisi
    // orang dari tempat yang jauh, lalu gunung berjalan sebentar. Dipanggil sesudah pemain ditaruh, menggantikan pemanasan lain.
    isiSekitar(x, z, cuaca = 'pagi', detik = 16) {
      const diam = { ...pemainKosong, pos: [x, medan.tinggi(x, z), z], tanah: medan.permukaan(x, z), arah: arahJalur(x, z) }, faktor = typeof cuaca === 'number' ? cuaca : RAMAI[cuaca] ?? 1;
      pemain = diam;
      pandang.arah = diam.arah;
      const id = liftTerdekat(), mulut = id && lift.mulutAntre(id), boleh = (g, r) => bobotRute(g, r) > 0, menuju = [...rute.dari.values()].flat().filter((r) => r.tuju === id), diStasiun = mulut && jarakPemain(mulut.x, mulut.z) < 160;
      // Kursi lift terdekat tetap berpenumpang; selebihnya boleh diambil.
      const jauh = rombongan.filter((g) => g.tampil && jauhSemua(g, TAK_TERLIHAT) && !g.anggota.some((a) => a.duduk?.lift === id));
      if (diStasiun) {
        // Jarak dari mulut antrean: yang segera antre, yang mengobrol di pelataran (0), lalu yang datang menyusul.
        for (const d of [4, 7, ...(id === 'tarik' ? [0, 0, 26] : [10, 0, 14, 19, 26]), 0, 80, 130, 190, 260, 340, 430, 520, 620]) {
          if (d < 80 && (acak() > faktor || (d && sesak(id)))) continue;
          const i = jauh.findIndex((g) => (d > 60 || !g.berbaris) && menuju.some((r) => boleh(g, r)));
          if (i < 0) continue;
          const g = jauh.splice(i, 1)[0], r = pilih(menuju.filter((q) => boleh(g, q)));
          taruhRombongan(g, r, r.L - (d || 60));
          g.diDasar = d < 80; // yang menyusul boleh mengobrol dulu bila antreannya penuh
          if (!d) taruhMengobrol(g);
        }
      }
      const lereng = [];
      for (const r of rute.dari.values()) for (const q of r) for (let u = 20; u < q.L - 90; u += 12) {
        titik(q, u, 0, B);
        const d = jarakPemain(B.x, B.z);
        if (d > 25 && d < 330) lereng.push([q, u]);
      }
      for (let i = 0, isi = 0; i < 200 && isi < (mulut ? 5 : 9) * faktor && jauh.length && lereng.length; i++) {
        const [r, u] = pilih(lereng), n = jauh.findIndex((g) => boleh(g, r));
        titik(r, u, 0, B);
        if (n < 0 || !kosong(B.x, B.z, 14, jauh[n])) continue;
        const g = jauh.splice(n, 1)[0];
        taruhRombongan(g, r, u);
        if (acak() < 0.35) taruhMenepi(g);
        isi++;
      }
      maksDekat = -3; // semua memakai lintasan ringkas sampai permainan berjalan
      const jalan = (lama) => { for (let t = 0; t < lama; t += 0.1) { lift.langkah(0.1); npc.langkah(0.1, diam, cuaca); } };
      jalan(detik);
      // Penumpang pertama sudah terangkut: antrean yang tinggal sedikit disambung.
      for (let i = 0; diStasiun && i < 4 && antrean(id) < 6 * faktor; i++) {
        const n = jauh.findIndex((g) => !g.berbaris && menuju.some((r) => boleh(g, r)));
        if (n < 0) break;
        const g = jauh.splice(n, 1)[0], r = pilih(menuju.filter((q) => boleh(g, q)));
        taruhRombongan(g, r, r.L - 5);
        g.diDasar = true;
        jalan(3);
      }
      daftar.forEach(tilik);
      const lengang = () => daftar.reduce((n, a) => n + (a.pandang && a.fase === 'turun' && a.jarak < 80 ? 1 : 0), 0) < 4;
      for (let i = 0; i < 4 && pandang.tingkat === 1 && faktor > RAMAI.salju && lengang(); i++) isiPandang(cuaca, true, true);
      for (let i = 0; i < 80 && isiPandang(cuaca, true); i++);
      jalan(3);
      // Pemain mulai dengan ruang kosong: yang sedang meluncur lewat di dekatnya dipindahkan selagi layar gelap.
      for (const g of rombongan) if (g.anggota.some((a) => a.tampak && a.fase === 'turun' && a.v > 1 && a.jarak < 12)) { sembunyikan(g); tempatkan(g, false); }
      maksDekat = MAKS_DEKAT;
    },
  };
  // Gunung sudah berjalan saat permainan dibuka: sepertiga rombongan kecil sedang naik, tersebar di sepanjang kabel.
  const lifts = [...rute.dari.keys()];
  function sedangNaik(g, id) {
    const r = pilihRute(g, pilih(lifts.filter((k) => rute.dari.get(k).some((q) => q.tuju === id))), id);
    return r && isiWahana(g, r, Infinity);
  }
  rombongan.forEach((g, i) => { if (!(i % 3 === 0 && sedangNaik(g, lifts[(i / 3) % lifts.length])) && !tempatkan(g, false)) sembunyikan(g); });
  return npc;
}
