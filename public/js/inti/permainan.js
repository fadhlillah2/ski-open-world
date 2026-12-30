// Simulasi permainan tanpa gambar: pemain, perekam, lift, dan pemain otomatis. Jalan di Node untuk uji putaran penuh.
import { buatSki, MASUKAN_KOSONG } from '../fisika/ski.js';
import { buatPilot } from '../fisika/pilot.js';
import { jepit, halus, campur, bungkus, qSlerp, buatAcak } from '../fisika/mat.js';
import { buatGerak } from '../gerak/pose.js';
import { buatKamera } from '../kamera/ikut.js';
import { buatSistemLift } from '../lift/lift.js';
import { buatNpc } from '../npc/npc.js';
import { buatTrik } from '../trik/trik.js';
import { PATOKAN, buatBalap } from '../balap/balap.js';
import { buatPengemudi } from '../balap/lawan.js';
import { buatBadan } from './badan.js';
import { buatRintangan } from './rintangan.js';
import { buatPenuntun, buatRute } from './rute.js';

export const H = 1 / 60;
const CEPAT_LIFT = 8, CEPAT_ANTRE = 3;
const JELANG_TIBA = 5; // detik lift sebelum tiba: perekam mulai menoleh ke temannya
const ANTRE = ['masuk', 'baris'], ANTRE_GONDOLA = [...ANTRE, 'keluar', 'jalan', 'pasang']; // fase berjalan kaki tanpa kendali
const LAJU_JALUR = { hijau: 9.5, biru: 12.5, merah: 15, hitam: 10 };

// orang = banyaknya pemain ski lain di gunung.
export function buatPermainan({ medan, benih = 7, orang = 100 }) {
  const ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8, benih } });
  const k = ski.keadaan;
  const gerakBaru = () => [buatGerak({ benih, kemahiran: 0.92 }), buatGerak({ benih: benih + 4, kemahiran: 1, sikap: 0.6 })];
  let [gerak, gerakTeman] = gerakBaru();
  const lift = buatSistemLift(medan);
  const rintangan = buatRintangan(medan);
  const kam = buatKamera({ medan, benih, terdekat: rintangan.bulat, dinding: rintangan.dinding });
  const rute = buatRute(medan, lift);
  const npc = orang ? buatNpc({ medan, lift, jumlah: orang, benih }) : null, trik = buatTrik(), balap = buatBalap({ medan, benih });
  npc?.panaskan(45, 'pagi', 1 / 10); // kursi dan antrean sudah terisi saat pemain datang

  const pemain = buatBadan(), teman = buatBadan();
  let duduk, dudukTeman = null, naik = null; // naik = id lift selama antre sampai turun
  let sisa = H, otomatis = null, pengemudi = null;
  let jinjing = 0; // 0..1 ski perekam terangkat ke tangannya
  let kejadian = [], titipan = []; // titipan = kejadian di luar langkah(), keluar di langkah berikutnya
  // Salinan kamera di dua langkah fisika terakhir. kam sendiri tidak dicampur: mode foto memindahkannya di luar langkah fisika.
  let kamLalu, kamKini = { pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: 62 };
  function catatKamera() {
    const kini = { pos: [...kam.pos], quat: [...kam.quat], fov: kam.fov };
    kamLalu = kam.potong ? kini : kamKini;
    kamKini = kini;
  }
  const kamera = { pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: 62, potong: true, kec: [0, 0, 0] };
  let turunan = null, diTepi = false;
  const acak = buatAcak(benih * 31 + 5);
  // Tiap turunan teman merekam dari jarak yang berbeda.
  const mulaiTurunan = (jarak = 0.72 + 0.7 * acak()) => { kam.atur.jarak = jarak; turunan = { jalur: [], jarak: 0, turun: 0, lajuMaks: 0, y: k.pos[1], jarak0: k.jarak }; };

  const permainan = {
    ski, lift, kam, rute, rintangan, npc, trik, balap, pemain, teman, kamera,
    liftSuara: lift.lift.map((l) => ({ ...l.data, menara: l.menara })), // medan.lift tidak memuat menara tambahan di dekat stasiun
    kondisi: 'pagi', // id cuaca: menentukan ramainya gunung
    waktu: 0, percepat: false, opsiKamera: { mode: 'ikut', seretX: 0, seretY: 0, orang: npc?.daftar },
    get kejadian() { return kejadian; },
    get naik() { return naik; },
    get faseLift() { return naik && lift.fase('pemain'); },
    get turunan() { return turunan; },
    get otomatis() { return otomatis; },
    langkah, taruh, taruhDiJalur, jalankanOtomatis, antre, tinggalkanAntre, berdiriLagi, letakSki: (pose, d) => letakSki(pose, d),
    // Sesudah pemain ditaruh di tempat baru: antrean dan lereng di sekitarnya langsung berisi orang.
    ramaikan() { npc?.isiSekitar(k.pos[0], k.pos[2], permainan.kondisi); },
    mulaiBalapan,
    lawan: [], // [{id, badan, tubuh, skala, bayangan}] pembalap lain dan bayangan rekor, siap digambar
    dekatLift: null, dekatBalap: null, kaliWaktu: 1,
    // Memasang kamera hasil campuran ke PerspectiveCamera three.
    terapkanKamera(c) {
      c.position.fromArray(kamera.pos);
      c.quaternion.fromArray(kamera.quat);
      if (Math.abs(c.fov - kamera.fov) > 0.01) { c.fov = kamera.fov; c.updateProjectionMatrix(); }
      c.updateMatrixWorld();
    },
  };

  function segarkanPotret() {
    pemain.potong(); teman.potong();
    [gerak, gerakTeman] = gerakBaru(); // badan mulai dari sikap awal, bukan dari rebah atau duduk di tempat lama
    jinjing = 0;
    sisa = H;
  }
  function taruh(x, z, arah, laju = 0) {
    if (balap.aktif) keluarBalapan();
    pindah(() => ski.taruh(x, z, arah, laju));
  }
  let potongNanti = false; // dipindah di luar langkah(): frame berikutnya yang memotong
  // Pemain berpindah tempat dalam sekejap; memindah() menaruh skinya.
  function pindah(memindah, jarak, ulangPerekam = false) {
    // Perekam turun dari gondola sesudah pemain, jadi ia bisa masih di lift saat pemain sudah bebas.
    if (naik || lift.fase('perekam')) { lift.buang('pemain'); lift.buang('perekam'); naik = null; dudukTeman = null; }
    memindah();
    if (jarak) kam.atur.jarak = jarak;
    // Perekam ikut dipindah sekarang juga: antre() memakai tempatnya.
    const opsi = { mode: permainan.opsiKamera.mode };
    kam.langkah(1e-3, k, opsi);
    // Kamera sendiri hanya menaruh ulang perekam bila pemain berpindah lebih dari 6 m.
    if (ulangPerekam && !kam.potong) { kam.taruh(k); kam.langkah(1e-3, k, opsi); }
    catatKamera();
    trik.potong();
    segarkanPotret();
    diTepi = false;
    elakan.waktu = -9;
    mulaiTurunan(jarak);
    kamera.potong = potongNanti = true;
  }
  // ---- balapan ----
  // pembalap: ski pemain dikemudikan pembalap patokan, untuk uji dan rekaman.
  function mulaiBalapan(id, { pembalap = false } = {}) {
    keluarBalapan();
    otomatis = null;
    // Slalom dimulai dari rumah start: perekam berdiri di dalamnya. Dari luar, yang terekam hanya atapnya.
    pindah(() => balap.mulai(id, ski), balap.lintasan(id).jenis === 'cepat' ? undefined : 0.8, permainan.opsiKamera.mode === 'ikut');
    pengemudi = pembalap ? buatPengemudi({ lintasan: balap.lintasan(id), sifat: PATOKAN, ski }) : null;
    npc?.tutup([balap.lintasan(id).jalur], balap.lintasan(id).garis);
    permainan.lawan = balap.lawan.map((q) => {
      const l = orangBalap(q);
      // Frame pertama bisa datang tanpa langkah fisika. Geraknya buangan, supaya gerak yang asli tetap mulai di langkah pertamanya.
      l.badan.catat(buatGerak(q.gaya).langkah(0, l.keadaan, l.masukan, medan), l.keadaan); l.badan.potong();
      return l;
    });
  }
  const orangBalap = (q, bayangan = false) => ({ id: q.id, keadaan: q.keadaan, masukan: q.masukan ?? MASUKAN_KOSONG, gerak: buatGerak(q.gaya), badan: buatBadan(), tubuh: q.tubuh, skala: q.skala, bayangan });
  function keluarBalapan() {
    if (balap.aktif) balap.keluar();
    pengemudi = null;
    if (permainan.lawan.length) permainan.lawan = [];
    npc?.tutup([]);
  }
  function langkahBalap(h) {
    if (!balap.aktif) return;
    kumpulkan(balap.langkah(h), 'balap');
    if (!balap.aktif) { keluarBalapan(); return; }
    // Bayangan rekor pribadi hanya ada selama lomba berjalan.
    const b = balap.bayangan, ada = permainan.lawan.some((l) => l.bayangan);
    if (b && !ada) permainan.lawan = [...permainan.lawan, orangBalap({ id: 'bayangan', keadaan: b, gaya: { benih, kemahiran: 0.92 }, tubuh: { benih }, skala: 1 }, true)];
    else if (!b && ada) permainan.lawan = permainan.lawan.filter((l) => !l.bayangan);
    for (const l of permainan.lawan) { l.badan.catat(l.gerak.langkah(h, l.keadaan, l.masukan, medan), l.keadaan); kumpulkan(l.keadaan.kejadian ?? [], l.id); }
  }
  // s = 0..1 sepanjang garis jalur, geser = meter ke kanan garis.
  function taruhDiJalur(id, s = 0, { laju = 0, geser = 0 } = {}) {
    const g = rute.jalur(id).garis, panjang = [0];
    for (let i = 1; i < g.length; i++) panjang.push(panjang[i - 1] + Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]));
    const mau = jepit(s, 0, 0.995) * panjang.at(-1);
    let i = 1;
    while (panjang[i] < mau) i++;
    const t = (mau - panjang[i - 1]) / (panjang[i] - panjang[i - 1] || 1), a = g[i - 1], b = g[i];
    // Arah dari titik beberapa meter di depan supaya tidak mengikuti patahan kecil garis.
    const j = Math.min(g.length - 1, i + 2), arah = Math.atan2(-(g[j][0] - a[0]), -(g[j][1] - a[1]));
    taruh(a[0] + (b[0] - a[0]) * t + Math.cos(arah) * geser, a[1] + (b[1] - a[1]) * t - Math.sin(arah) * geser, arah, laju);
  }
  // Balapan yang sedang berjalan tetap jalan: pemain kembali ke jalurnya, di titik sebelum tempat jatuh supaya tak ada gerbang yang terlewati.
  // false bila tidak ada yang dipindah.
  function berdiriLagi({ keJalur = false } = {}) {
    if (balap.status === 'hitung') return false;
    const lomba = balap.aktif && balap.status !== 'selesai' && rute.jalur(balap.lintasan(balap.aktif).jalur);
    // Di dalam atau menempel pada bangunan, memutar badan di tempat tidak menolong: pindah ke titik jalur yang 20 m di depannya lapang.
    const terkurung = !lomba && rintangan.diBangunan(k.pos[0], k.pos[2]);
    let d = Infinity, x = k.pos[0], z = k.pos[2], arah = k.arah;
    for (const j of lomba ? [lomba] : medan.jalur) {
      for (let i = 0; i < j.garis.length - 1; i++) {
        const e = Math.hypot(j.garis[i][0] - k.pos[0], j.garis[i][1] - k.pos[2]);
        if (e >= d) continue;
        const a = lomba ? Math.max(i - 1, 0) : i, [x1, z1] = j.garis[a], arah1 = Math.atan2(-(j.garis[a + 1][0] - x1), -(j.garis[a + 1][1] - z1));
        if (terkurung && !lapang(x1, z1, arah1)) continue;
        d = e; x = x1; z = z1; arah = arah1;
      }
    }
    // Yang jatuh di atas jalur berdiri di tempatnya, bukan digeser ke tengah.
    if (d < 25 && !keJalur && !terkurung) { x = k.pos[0]; z = k.pos[2]; }
    const simpan = turunan;
    pindah(() => ski.taruh(x, z, arah, 0), undefined, terkurung);
    turunan = simpan;
    return true;
  }
  function lapang(x, z, arah) {
    if (rintangan.diBangunan(x, z)) return false;
    for (let q = 0; q <= 20; q++) if (rintangan.terdekat(x - Math.sin(arah) * q, z - Math.cos(arah) * q, 1.5)) return false;
    return true;
  }
  // Datanya habis di batas: satu pesan 60 m sebelumnya, lalu pemain kembali ke jalur terdekat.
  function jagaTepi() {
    const { x0, x1, z0, z1 } = medan.batas, tepi = Math.min(k.pos[0] - x0, x1 - k.pos[0], k.pos[2] - z0, z1 - k.pos[2]);
    if (tepi > 80) diTepi = false;
    if (tepi < 60 && !diTepi) { diTepi = true; kejadian.push({ jenis: 'tepi', oleh: 'gunung' }); }
    if (tepi < 2) { berdiriLagi({ keJalur: true }); kejadian.push({ jenis: 'balik', oleh: 'gunung' }); }
  }

  // ---- pemain otomatis ----
  // urutan = daftar id jalur, diulang; kosong = jalur mana pun yang berangkat dari ujung lift.
  function jalankanOtomatis(urutan, { gaya = {}, henti = false } = {}) {
    if (!urutan) { otomatis = null; return; }
    otomatis = { urutan: [...urutan], ke: 0, gaya, henti, tahap: 'jalur', pilot: null, selesai: 0 };
    elakan.waktu = -9;
    pilotJalur();
  }
  function pilotJalur() {
    const id = otomatis.urutan[otomatis.ke % otomatis.urutan.length], j = rute.jalur(id), garis = rute.garis(id);
    otomatis.jalur = id; otomatis.tahap = 'jalur';
    const lebar = Math.min(...j.lebar.slice(2, -2)) * 0.8;
    otomatis.pilot = buatPilot({ medan, garis: [[k.pos[0], k.pos[2]], ...garis.slice(depanDari(garis))], lebar, gaya: { kecepatan: LAJU_JALUR[j.tingkat], kemahiran: 0.92, benih: benih + otomatis.ke, lepas: true, ...otomatis.gaya } });
  }
  // Titik garis tempat bergabung: cukup jauh di depan dan searah garis, supaya pemain tidak memutar balik di stasiun.
  function depanDari(g) {
    let i0 = 0, d = Infinity;
    g.forEach((p, i) => { const e = Math.hypot(p[0] - k.pos[0], p[1] - k.pos[2]); if (e < d) [i0, d] = [i, e]; });
    for (let i = i0; i < Math.min(i0 + 15, g.length - 2); i++) {
      const x = g[i][0] - k.pos[0], z = g[i][1] - k.pos[2], u = g[i + 1][0] - g[i][0], w = g[i + 1][1] - g[i][1], l = Math.hypot(x, z);
      if (l >= 12 && x * u + z * w > 0.6 * l * Math.hypot(u, w)) return i;
    }
    return i0;
  }
  function pilotKeLift() {
    const id = rute.liftDiBawah(otomatis.jalur), m = lift.mulutAntre(id);
    otomatis.tahap = 'ke-lift'; otomatis.lift = id;
    otomatis.penuntun = buatPenuntun(k.pos[0], k.pos[2], m, (x, z, r) => !!rintangan.terdekat(x, z, r));
  }
  function langkahOtomatis(h) {
    const o = otomatis;
    if (o.tahap === 'jalur') {
      const p = o.pilot, sisaJalan = p.total - p.kemajuan;
      if (!o.henti && sisaJalan < 45) {
        o.selesai++;
        pilotKeLift();
      }
    } else if (o.tahap === 'ke-lift') {
      const m = lift.mulutAntre(o.lift), dx = m.x - k.pos[0], dz = m.z - k.pos[2], d = Math.hypot(dx, dz);
      // Mulut antrean mundur saat antreannya memanjang; sampai di mulut yang lama pun sudah sampai.
      if ((d < m.radius + 1 || o.penuntun.jauh(k.pos[0], k.pos[2]) < 3) && k.laju < 6.5 && antre(o.lift)) return MASUKAN_KOSONG;
      // Menuju mulut antrean, memutari bangunan: belok ke arahnya, dorong bila datar, rem bila terlalu cepat untuk jarak atau tikungannya.
      const e = -bungkus(o.penuntun.arah(k.pos[0], k.pos[2]) - (k.laju > 1.5 ? k.arahLaju : k.arah)), jauh = o.penuntun.jauh(k.pos[0], k.pos[2]);
      const v = Math.min(jauh > 100 ? 11 : 6, 1.5 + jauh * 0.22) * (Math.abs(e) > 0.6 ? 0.5 : 1);
      // Orang yang berdiri diam di garis jalan: rem penuh dalam jarak henti, lalu melangkah ke sisi yang lapang.
      const fx = -Math.sin(k.arahLaju), fz = -Math.cos(k.arahLaju), henti = 1.5 + k.laju * k.laju / 5;
      let samping = 0, dekat = henti;
      for (const a of npc?.daftar ?? []) {
        const x = a.bx - k.pos[0], z = a.bz - k.pos[2], maju = x * fx + z * fz, sisi = z * fx - x * fz;
        if (maju > 0 && maju < dekat && Math.abs(sisi) < 1.2 && a.vx * a.vx + a.vz * a.vz < 0.25) { dekat = maju; samping = sisi > 0 ? -1 : 1; }
      }
      if (samping) return { ...MASUKAN_KOSONG, belok: samping * 0.8, dorong: k.laju < 1 ? 1 : 0, rem: k.laju > 1.5 ? 1 : 0 };
      return { ...MASUKAN_KOSONG, belok: jepit(e * 1.6, -1, 1), dorong: k.laju < v - 0.5 && Math.abs(e) < 0.6 ? 1 : 0, rem: k.laju > v + 1 ? jepit((k.laju - v) * 0.3, 0, 1) : 0 };
    }
    return hindariOrang(o.pilot.langkah(h, k));
  }
  // Pilot hanya mengenal medan: orang yang akan bersinggungan dalam 3 detik dilewati di sisi yang lapang,
  // tanpa mengerem selama masih sempat menyamping.
  const elakan = { siapa: null, sisi: 0, waktu: -9 }; // yang terakhir dilewati, supaya sisinya tak berganti di tengah jalan
  // Beratnya melewati di sisi s: geseran yang diperlukan, ditambah bila keluar jalur atau mengenai benda keras.
  function beratSisi(s, samping, t, kx, kz) {
    const o = otomatis.pilot, geser = samping + s * 3, x = k.pos[0] + k.kec[0] * t + kx * geser, z = k.pos[2] + k.kec[2] * t + kz * geser;
    return Math.abs(geser) + (s * (o.simpang + o.samping * t + geser) > o.separuh ? 6 : 0) + (rintangan.terdekat(x, z, 1.5) ? 6 : 0);
  }
  function hindariOrang(m) {
    let gawat = 0, sisi = 0, rem = 0, siapa = null, tt = 0, samping = 0, bersisian = 0;
    const kx = Math.cos(k.arahLaju), kz = -Math.sin(k.arahLaju), o = otomatis.pilot, belok = 1.2 * m.belok;
    for (const a of npc?.daftar ?? []) {
      // Laju pemain ditambah yang segera datang dari belokan pilotnya, supaya ia tak membelok ke orang di sampingnya.
      const x = a.bx - k.pos[0], z = a.bz - k.pos[2], u = a.vx - k.kec[0] - kx * belok, w = a.vz - k.kec[2] - kz * belok, v2 = u * u + w * w;
      if (x * x + z * z > 1600 || v2 < 1) continue;
      const t = -(x * u + z * w) / v2;
      if (t < 0 || t > 3) continue;
      const cx = x + u * t, cz = z + w * t, g = (1 - t / 3) * jepit((4 - Math.hypot(cx, cz)) / 2, 0, 1);
      if (g > gawat) {
        gawat = g; siapa = a.id; tt = t; samping = cx * kx + cz * kz + belok * t;
        const kini = x * kx + z * kz, maju = x * kz - z * kx;
        bersisian = Math.abs(kini) > 0.6 * Math.max(1, maju) ? Math.sign(kini) : 0;
      }
    }
    if (siapa) {
      // Yang bersisian dijauhi, tidak dipotong di belakangnya.
      sisi = bersisian ? -bersisian : permainan.waktu - elakan.waktu < (elakan.siapa === siapa ? 2 : 0.7) ? elakan.sisi : beratSisi(1, samping, tt, kx, kz) < beratSisi(-1, samping, tt, kx, kz) ? 1 : -1;
      elakan.siapa = siapa; elakan.sisi = sisi; elakan.waktu = permainan.waktu;
      // Direm hanya bila percepatan menyamping yang diperlukan lewat 4 m/s2, atau elakannya mentok di tepi jalur.
      const tepi = halus(0.9, 1.3, (sisi * (o.simpang + o.samping * 0.8)) / o.separuh);
      gawat *= 1 - tepi;
      rem = Math.max(0.9 * tepi * (1 - halus(0.8, 1.5, tt)), 0.5 * halus(4, 7, (2 * Math.max(0, 2 + sisi * samping)) / Math.max(0.04, tt * tt)));
    }
    // Benda keras yang akan dilewati kurang dari 1,2 m: menjauh searah garis tegaknya.
    for (const t of [0.5, 1, 1.5]) {
      const b = rintangan.terdekat(k.pos[0] + k.kec[0] * t, k.pos[2] + k.kec[2] * t, 1.2), g = b ? 1 - t / 2.5 : 0;
      if (g > gawat) { gawat = g; sisi = b.nx * kx + b.nz * kz > 0 ? 1 : -1; rem = Math.max(rem, g > 0.5 ? 0.5 : 0); }
    }
    if (!gawat && !rem) return m;
    const b = jepit(gawat * 2.5, 0, 1);
    return { ...m, belok: m.belok * (1 - b) + sisi * b, rem: Math.max(m.rem ?? 0, rem) };
  }

  // ---- lift ----
  function antre(id) {
    if (naik || k.jatuh || k.diUdara) return false;
    const r = kam.perekam;
    if (!lift.antre(id, 'pemain', { pos: k.pos, arah: k.arah, laju: k.laju })) return false;
    if (r) lift.antre(id, 'perekam', { pos: r.pos, arah: r.arah, laju: r.laju, bersama: 'pemain' });
    if (balap.aktif) {
      if (balap.status !== 'selesai') titipan.push({ jenis: 'batal', id: balap.aktif, sebab: 'lift', oleh: 'balap' });
      keluarBalapan();
    }
    naik = id;
    trik.potong();
    if (otomatis) otomatis.tahap = 'lift';
    duduk = lift.dudukan('pemain', duduk);
    ski.tumpangi(duduk.tumpang);
    sisa = H;
    return true;
  }
  function tinggalkanAntre() {
    if (!naik) return false;
    const { arah, laju } = duduk, tarik = lift.lepas('pemain');
    if (!tarik && !lift.batal('pemain')) return false;
    if (tarik) lift.lepas('perekam'); else lift.batal('perekam');
    turunLift(tarik ?? { arah, kecepatan: laju });
    return true;
  }
  function turunLift({ arah, kecepatan }) {
    naik = null;
    // Dari tempat yang terakhir digambar, sebab langkah bebasnya masih menyusul di bingkai ini.
    // 1/240 detik: sesudah ditaruh, ski baru bergerak di langkah dalam yang kedua (fisika/ski.js).
    const maju = kecepatan / 240;
    ski.taruh(duduk.pos[0] - Math.sin(arah) * maju, duduk.pos[2] - Math.cos(arah) * maju, arah, kecepatan, true);
    mulaiTurunan();
    if (otomatis) { otomatis.ke++; pilotJalur(); }
  }
  const letakSki = (pose, d) => {
    const pindah = d.fase === 'naik' || d.fase === 'jalan'; // antara tangan dan rak
    if (d.ski !== 'rak' && !pindah) return; // di tangan: gerak/pose.js yang memegangnya
    // Sepasang ski di rak luar kabin: alas bertemu alas.
    const [x, y, z, w] = d.skiQuat, n = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
    for (const [s, g] of [['ki', 1], ['ka', -1]]) {
      const o = pose.ski[s], rak = d.skiPos.map((v, c) => v + n[c] * 0.022 * g);
      const e = pindah ? halus(0.9, 0.45, Math.hypot(...rak.map((v, c) => v - o.pos[c]))) : 0; // makin dekat ke tangan makin dipegang
      for (let c = 0; c < 3; c++) o.pos[c] = campur(rak[c], o.pos[c], e);
      o.quat = qSlerp([0, 0, 0, 1], g > 0 ? [x, y, z, w] : [y, -x, w, -z], o.quat, e);
      pose.diRak = 1 - e;
    }
  };

  function gerakkan(h, m, opsi) {
    const pose = gerak.langkah(h, k, m, medan);
    kumpulkan(pose.kejadian, 'pemain'); // tancap tongkat
    if (naik) letakSki(pose, duduk);
    pemain.catat(pose, k);
    kam.langkah(h, k, opsi);
    catatKamera();
    if (kam.potong) { kamera.potong = true; teman.potong(); [, gerakTeman] = gerakBaru(); } // tongkatnya masih tertancap di tempat lama
    if (kam.perekam) {
      const p = gerakTeman.langkah(h, kam.perekam, kam.masukan, medan);
      if (dudukTeman) letakSki(p, dudukTeman);
      // Ski yang dijinjing perekam ada tepat di samping lensa: ditaruh di belakang badannya, supaya hanya bayangannya yang terlihat.
      // Bergeser selama ia terangkat atau diturunkan, selama di gerak/pose.js: 1 detik, atau 1/6 detik sesudah keluar dari antrean.
      jinjing = jepit(jinjing + (dudukTeman?.ski === 'tangan' ? h : dudukTeman ? -h : -6 * h), 0, 1);
      const mundur = 0.7 * halus(0, 1, jinjing);
      if (mundur) for (const n of ['ki', 'ka']) { p.ski[n].pos[0] += Math.sin(kam.perekam.arah) * mundur; p.ski[n].pos[2] += Math.cos(kam.perekam.arah) * mundur; }
      teman.catat(p, kam.perekam);
      kumpulkan(kam.perekam.kejadian, 'perekam');
      teman.ada = true;
    } else { teman.ada = false; teman.potong(); }
  }
  function kumpulkan(asal, oleh) { for (const e of asal) kejadian.push({ ...e, siapa: e.oleh, oleh }); }

  function langkahBebas(h, m) {
    jagaTepi(); // sebelum badan dan kamera dicatat, supaya frame ini sudah menggambar tempat barunya
    ski.langkah(h, balap.saring(m));
    kumpulkan(k.kejadian, 'pemain');
    langkahBalap(h);
    kumpulkan(trik.langkah(h, k), 'trik');
    if (!k.menumpang) {
      const t = rintangan.tahan(k);
      if (t && t.keras > 4 && !k.jatuh) ski.jatuhkan('tabrakan');
      if (t && t.keras > 1) kejadian.push({ jenis: 'tabrak', benda: t.jenis, id: t.id, keras: t.keras, oleh: 'pemain' });
    }
    if (!k.jatuh) turunan.lajuMaks = Math.max(turunan.lajuMaks, k.laju);
    turunan.turun += Math.max(0, turunan.y - k.pos[1]); turunan.y = k.pos[1];
    turunan.jarak = k.jarak - turunan.jarak0;
    const id = k.tanah.jalur;
    if (id && !turunan.jalur.includes(id) && k.laju > 2) turunan.jalur.push(id);
    gerakkan(h, m, permainan.opsiKamera);
  }

  // Satu frame. masukanLuar = keadaan dari masukan.js; pemain otomatis mengabaikannya.
  function langkah(dt, masukanLuar = MASUKAN_KOSONG) {
    kejadian = titipan; titipan = [];
    kamera.potong = potongNanti;
    if (!(dt > 0)) {
      if (!pemain.keadaan.com) gerakkan(0, masukanLuar, permainan.opsiKamera);
      return tampilkan(1, 0);
    }
    // Perekam yang masih melangkah ke wahana yang sama ditunggu; yang tertinggal atau naik wahana lain tidak.
    const menunggu = dudukTeman && dudukTeman.wahana === duduk.wahana && dudukTeman.fase !== 'menumpang';
    const fase = naik && lift.fase('pemain'), l = naik && lift.ambilLift(naik), berjalan = l && (l.jenis === 'gondola' ? ANTRE_GONDOLA : ANTRE).includes(fase);
    const jelang = fase === 'menumpang' && l.tau.turun - lift.wahana(l, duduk.wahana).tau < JELANG_TIBA;
    permainan.opsiKamera.turun = jelang;
    const cepat = !permainan.percepat ? 1 : fase === 'menumpang' && !menunggu && !jelang ? CEPAT_LIFT : berjalan || jelang ? CEPAT_ANTRE : 1;
    permainan.kaliWaktu = cepat;
    const dtDunia = dt * cepat;
    permainan.waktu += dtDunia;
    kumpulkan(lift.langkah(dtDunia), 'lift');
    for (const e of kejadian) if (e.jenis === 'turun' && e.id === 'pemain') turunLift(e);
    if (npc) {
      npc.lain = [...(kam.perekam ? [kam.perekam] : []), ...balap.lawan.map((q) => q.keadaan)];
      npc.langkah(dtDunia, k, permainan.kondisi, cepat === CEPAT_LIFT); // di antrean orang-orang dekat tetap disimulasikan penuh
      kumpulkan(npc.kejadian, 'npc');
      // Senggolan pelan hanya mendorong; tabrakan keras menjatuhkan.
      for (const e of npc.kejadian) if (e.jenis === 'tabrak_pemain' && !naik && !k.jatuh) {
        for (let c = 0; c < 3; c++) k.kec[c] += e.dorong[c];
        if (e.laju > 5) ski.jatuhkan('tabrakan');
      }
    }
    dudukTeman = lift.dudukan('perekam', dudukTeman ?? undefined);
    permainan.opsiKamera.teman = dudukTeman;
    permainan.opsiKamera.kabin = dudukTeman?.lift === 'gondola' && dudukTeman.wahana >= 0 ? lift.wahana(lift.ambilLift('gondola'), dudukTeman.wahana) : null;
    permainan.opsiKamera.dtNyata = naik ? dt : 0;

    if (naik) {
      duduk = lift.dudukan('pemain', duduk);
      ski.langkah(dtDunia, MASUKAN_KOSONG);
      gerakkan(dtDunia, MASUKAN_KOSONG, permainan.opsiKamera);
      sisa = H;
      permainan.dekatLift = permainan.dekatBalap = null;
      return tampilkan(1, dtDunia);
    }
    sisa += dt;
    // Gambar memakai campuran dua langkah terakhir; sisa berada di 0..H.
    while (sisa > H + 1e-9) {
      sisa -= H;
      const m = pengemudi ? pengemudi.langkah(H, balap.lawan.map((q) => q.keadaan)) : otomatis ? langkahOtomatis(H) : masukanLuar;
      if (naik) break; // pemain otomatis baru saja masuk antrean
      langkahBebas(H, m);
    }
    permainan.dekatLift = null;
    permainan.dekatBalap = balap.dekatStart(k);
    permainan.opsiKamera.finis = balap.info?.status === 'selesai' && k.laju < 6; // info hanya 5 detik; gawangnya berdiri sampai pemain jauh
    if (!k.jatuh && !k.diUdara && k.laju < 8) for (const l of medan.lift) { const m = lift.mulutAntre(l.id); if (Math.hypot(m.x - k.pos[0], m.z - k.pos[2]) < m.radius + 4) permainan.dekatLift = l.id; }
    return tampilkan(sisa / H, dt);
  }

  const kamPos = [0, 0, 0];
  function tampilkan(t, dt) {
    const milik = (siapa) => kejadian.filter((e) => e.oleh === siapa);
    pemain.campur(t, milik('pemain'));
    if (teman.ada) teman.campur(t, milik('perekam'));
    for (const l of permainan.lawan) l.badan.campur(t, milik(l.id));
    potongNanti = false;
    const p = kamera.potong ? 1 : t, a = kamLalu.quat, b = kamKini.quat;
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
    for (let c = 0; c < 3; c++) {
      kamPos[c] = kamera.pos[c];
      kamera.pos[c] = kamLalu.pos[c] + (kamKini.pos[c] - kamLalu.pos[c]) * p;
      if (dt > 0) kamera.kec[c] = kamera.potong ? 0 : (kamera.pos[c] - kamPos[c]) / dt;
    }
    let l = 0;
    for (let c = 0; c < 4; c++) { kamera.quat[c] = a[c] * (1 - p) + b[c] * s * p; l += kamera.quat[c] ** 2; }
    for (let c = 0; c < 4; c++) kamera.quat[c] /= Math.sqrt(l);
    kamera.fov = kamLalu.fov + (kamKini.fov - kamLalu.fov) * p;
    return permainan;
  }

  taruhDiJalur(medan.jalur[0].id, 0);
  return permainan;
}
