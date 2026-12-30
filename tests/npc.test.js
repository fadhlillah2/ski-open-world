import test from 'node:test';
import assert from 'node:assert/strict';
import { muatMedan } from '../public/js/dunia/medan.js';
import { buatSki, MASUKAN_KOSONG } from '../public/js/fisika/ski.js';
import { buatPilot } from '../public/js/fisika/pilot.js';
import { buatSistemLift } from '../public/js/lift/lift.js';
import { buatGerak } from '../public/js/gerak/pose.js';
import { posisiSendi, IDX } from '../public/js/gerak/rangka.js';
import { buatNpc } from '../public/js/npc/npc.js';
import { proyeksi, titik } from '../public/js/npc/rute.js';
import { JENIS, setelanAcak } from '../public/js/npc/sifat.js';
import { buatPermainan } from '../public/js/inti/permainan.js';
import { buatTabrakan } from '../public/js/render/properti/tabrakan.js';
import { tataResor } from '../public/js/render/properti/tata.js';
import { RESEP } from '../public/js/render/properti/resep.js';

const H = 1 / 60;
const medan = await muatMedan();
const LAJU = { hijau: 7, biru: 10, merah: 12, hitam: 8 };

function pemainDi(j, benih = 5) {
  const g = j.garis, ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8, benih } });
  ski.taruh(g[0][0], g[0][1], Math.atan2(-(g[2][0] - g[0][0]), -(g[2][1] - g[0][1])), 2);
  return { ski, pilot: buatPilot({ medan, garis: g, lebar: Math.min(...j.lebar) * 0.7, gaya: { kemahiran: 0.92, kecepatan: LAJU[j.tingkat], benih } }) };
}

// Kepala orang yang berdiri di (x, z) tampak dari kamera di atas pemain k: tidak tertutup bukit, dalam maks meter dan 47 derajat dari arah hadapnya.
function terlihat(k, x, z, maks = 330) {
  const dx = x - k.pos[0], dz = z - k.pos[2], d = Math.hypot(dx, dz), y0 = k.pos[1] + 2.4, y1 = medan.tinggi(x, z) + 1.8;
  if (d > maks || -dx * Math.sin(k.arahLaju) - dz * Math.cos(k.arahLaju) < d * 0.68) return false;
  for (let e = 10; e < d - 5; e += 5) if (medan.tinggi(k.pos[0] + (dx * e) / d, k.pos[2] + (dz * e) / d) > y0 + ((y1 - y0) * e) / d) return false;
  return true;
}

test('Setiap jalur bisa dituruni sampai ujung oleh pemain otomatis tanpa jatuh', () => {
  const gagal = [];
  assert.equal(medan.jalur.length, 10);
  for (const j of medan.jalur) {
    const { ski, pilot } = pemainDi(j), k = ski.keadaan;
    let t = 0, diam = 0, jatuh = 0;
    while (!pilot.selesai && t < 900 && diam < 60) { ski.langkah(H, pilot.langkah(H, k)); t += H; diam = k.laju < 0.3 ? diam + H : 0; jatuh += k.kejadian.filter((e) => e.jenis === 'jatuh').length; }
    if (!pilot.selesai) gagal.push(`${j.nama}: berhenti di ${pilot.kemajuan.toFixed(0)} dari ${pilot.total.toFixed(0)} m sesudah ${jatuh} kali jatuh`);
    else if (jatuh) gagal.push(`${j.nama}: sampai ujung tetapi jatuh ${jatuh} kali`);
  }
  assert.deepEqual(gagal, []);
});

test('Sepuluh menit bersama pemain di semua jalur: tidak bertumpuk, tidak menembus, tidak macet, dan naik lift lagi', (t) => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 60, benih: 3 });
  assert.ok(npc.daftar.length >= 40 && npc.daftar.length <= 60);
  assert.ok(new Set(npc.daftar.map((a) => a.jenis)).size >= 6, 'sifat orang kurang beragam');
  npc.panaskan(120, 'pagi', 1 / 8);
  let { ski, pilot } = pemainDi(medan.jalur[0]), k = ski.keadaan, sejak = 0, waktuNpc = 0, n = 0;
  const diam = new Map(), lalu = new Map(), naik = new Set(), keluar = new Map(), macet = [], loncat = [], rapat = [], tembus = [], sentuh = [];
  for (let f = 0; f < 36000; f++, sejak++) {
    if (sejak >= 3600) { ({ ski, pilot } = pemainDi(medan.jalur[f / 3600], f)); k = ski.keadaan; sejak = 0; lalu.clear(); }
    lift.langkah(H); ski.langkah(H, pilot.langkah(H, k));
    const awal = process.cpuUsage();
    npc.langkah(H, k, 'pagi');
    const c = process.cpuUsage(awal); waktuNpc += c.user + c.system; n++;
    const ada = npc.daftar.filter((a) => a.tampak);
    for (const a of ada) {
      const q = a.keadaan, [x, y, z] = q.pos;
      assert.ok([x, y, z, ...q.com, ...q.badan, ...q.ski.ki.quat, ...q.ski.ka.pos].every(Number.isFinite), `${a.id} tidak bernilai`);
      if (a.fase === 'lift') { naik.add(a.id); keluar.set(a.id, f); }
      const d = Math.hypot(x - k.pos[0], z - k.pos[2]), p = lalu.get(a.id);
      // Penumpang yang jauh diperbarui sepuluh kali per detik, jadi tidak diukur.
      if (p && d < 330 && p.d < 330 && a.fase !== 'lift' && p.fase !== 'lift') {
        const maju = Math.hypot(x - p.x, z - p.z);
        // Dipindahkan ke tempat lain (> 5 m) hanya boleh bila asal dan tujuannya sama-sama tak terlihat.
        if (maju > Math.max(q.laju, p.v) * H * 1.6 + 0.3 && (maju < 5 || terlihat(k, x, z) || terlihat(k, p.x, p.z))) loncat.push(`${a.id} ${maju.toFixed(2)} m pada ${(f * H).toFixed(1)} s, ${d.toFixed(0)} m dari pemain`);
      }
      lalu.set(a.id, { x, z, v: q.laju, d, fase: a.fase });
      const b = diam.get(a.id);
      if (!b || a.fase === 'lift' || a.mode === 'diam' || Math.hypot(x - b.x, z - b.z) > 2) diam.set(a.id, { x, z, f });
      else if (f - b.f === 3600) macet.push(`${a.id} ${a.jenis} ${a.mode} di ${a.s.toFixed(0)} dari ${a.r.L.toFixed(0)} m`);
      if (a.dekat && a.fase === 'turun' && !q.jatuh && !q.diUdara && npc.rintangan.jarak(x, z, 1) < -0.05) tembus.push(`${a.id} ${(f * H).toFixed(1)}`);
      if (a.fase === 'turun' && sejak > 180 && d < 0.5) sentuh.push(`${a.id} ${d.toFixed(2)}`);
    }
    if (f % 6) continue;
    // Sepasang yang baru turun dari kursi yang sama memang berdampingan rapat.
    const jalan = ada.filter((a) => a.fase === 'turun' && f - (keluar.get(a.id) ?? -999) > 300);
    for (let i = 0; i < jalan.length; i++) for (let j = i + 1; j < jalan.length; j++) {
      const a = jalan[i], b = jalan[j], d = Math.hypot(a.bx - b.bx, a.bz - b.bz);
      if (d < 0.5) rapat.push(`${a.id}-${b.id} ${d.toFixed(2)} m pada ${(f * H).toFixed(1)} s`);
    }
  }
  t.diagnostic(`CPU NPC ${(waktuNpc / n / 1000).toFixed(2)} ms per langkah, ${naik.size} orang naik lift`);
  assert.deepEqual(macet, []); assert.deepEqual(loncat, []); assert.deepEqual(tembus, []); assert.deepEqual(sentuh, []);
  assert.ok(rapat.length <= 6, rapat.join('; '));
});

test('Semua orang kembali naik lift, termasuk rombongan', () => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 45, benih: 9 }), sejak = new Map(), lama = new Map();
  // Turun dari lift sampai naik lagi paling lama 2000 s: rute terpanjang (4,2 km) dengan laju dan istirahat pemula memakan 1650 s.
  // Tanpa pemain gunung tetap berputar; langkah besar cukup karena semua orang memakai lintasan ringkas.
  for (let t = 0; t < 3600; t += 1 / 8) {
    lift.langkah(1 / 8); npc.langkah(1 / 8, null);
    for (const a of npc.daftar) { if (a.fase === 'lift') sejak.set(a.id, t); lama.set(a.id, Math.max(lama.get(a.id) ?? 0, t - (sejak.get(a.id) ?? 0))); }
  }
  const kurang = npc.daftar.filter((a) => lama.get(a.id) > 2000 || !sejak.has(a.id)).map((a) => `${a.id} ${a.jenis} ${lama.get(a.id).toFixed(0)} s tanpa lift, ${a.fase} ${a.s.toFixed(0)}`);
  assert.deepEqual(kurang, []);
});

test('Pemain yang dipindahkan ke stasiun mana pun langsung menemui antrean, dan antreannya berjalan', () => {
  for (const { id } of medan.lift) {
    const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 50, benih: 7 }), m = lift.mulutAntre(id);
    npc.panaskan(45, 'pagi', 1 / 15);
    const x = m.x + Math.sin(m.arah) * 12 + Math.cos(m.arah) * 6, z = m.z + Math.cos(m.arah) * 12 - Math.sin(m.arah) * 6, ski = buatSki({ medan, tubuh: {} });
    ski.taruh(x, z, m.arah, 0);
    npc.isiSekitar(x, z);
    const ada = npc.daftar.filter((a) => a.tampak), dekat = ada.filter((a) => Math.hypot(a.bx - x, a.bz - z) < 40);
    const antre = ada.filter((a) => a.fase === 'lift' && a.duduk.lift === id && a.duduk.fase !== 'menumpang').length;
    assert.ok(antre >= 4, `${id}: hanya ${antre} orang di antrean`);
    assert.ok(dekat.length >= 10, `${id}: hanya ${dekat.length} orang di stasiun`);
    const lalu = new Map(), baris = new Map();
    for (let f = 0; f < 6000; f++) {
      lift.langkah(1 / 30); npc.langkah(1 / 30, ski.keadaan);
      for (const a of npc.daftar) {
        const p = lalu.get(a.id), d = Math.hypot(a.bx - x, a.bz - z);
        if (p && p.d < 100 && a.fase === 'turun' && p.fase === 'turun') assert.ok(Math.hypot(a.bx - p.x, a.bz - p.z) < Math.max(a.v, p.v) / 30 * 1.6 + 0.3, `${id}: ${a.id} meloncat pada ${(f / 30).toFixed(1)} s`);
        lalu.set(a.id, { x: a.bx, z: a.bz, d, v: a.v, fase: a.fase });
        baris.set(a.id, a.duduk?.fase === 'baris' ? (baris.get(a.id) ?? 0) + 1 / 30 : 0);
        assert.ok(baris.get(a.id) < 150, `${id}: ${a.id} antre lebih dari 150 s`);
      }
    }
  }
});

test('Pemain yang meluncur ke stasiun menemui orang di pelataran dan di wahana, dan ujung atas tidak buntu', () => {
  for (const [nama, bagian, id] of [['Taman', 0.8, 'tarik'], ['Elang', 0.7, 'kursi']]) {
    const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 50, benih: 7 }), m = lift.mulutAntre(id), j = medan.jalur.find((q) => q.nama.includes(nama)), g = j.garis, i = Math.floor(g.length * bagian);
    npc.panaskan(45, 'pagi', 1 / 15);
    const ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8, benih: 7 } }), k = ski.keadaan;
    ski.taruh(g[i][0], g[i][1], Math.atan2(-(g[i + 1][0] - g[i][0]), -(g[i + 1][1] - g[i][1])), 6);
    npc.isiSekitar(g[i][0], g[i][1]);
    const ke = () => buatPilot({ medan, garis: [[k.pos[0], k.pos[2]], [m.x, m.z], [m.x - Math.sin(m.arah) * 3, m.z - Math.cos(m.arah) * 3]], lebar: 8, gaya: { kemahiran: 0.92, kecepatan: 5, jenis: 'pendek', benih: 7 } });
    let pilot = buatPilot({ medan, garis: g.slice(i), lebar: Math.min(...j.lebar) * 0.7, gaya: { kemahiran: 0.92, kecepatan: LAJU[j.tingkat], benih: 7 } }), jalur = true, antre = -1, naik = -1, turun = -1, D;
    const lalu = new Map(), diam = new Map();
    for (let t = 0; t < 900 && (turun < 0 || t < turun + 20); t += H) {
      const jarak = Math.hypot(k.pos[0] - m.x, k.pos[2] - m.z);
      if (jalur && antre < 0 && (pilot.selesai || jarak < 30)) { jalur = false; pilot = ke(); }
      lift.langkah(H);
      if (antre < 0 && jarak < m.radius && lift.antre(id, 'pemain', { pos: k.pos, arah: k.arah, laju: k.laju })) {
        antre = t;
        const ada = npc.daftar.filter((a) => a.tampak && a.jarak < 40 && a.duduk?.fase !== 'menumpang').length;
        assert.ok(ada >= 3, `${id}: hanya ${ada} orang di stasiun saat pemain tiba`);
      }
      if (antre >= 0 && turun < 0) {
        D = lift.dudukan('pemain', D) ?? D; ski.tumpangi(D.tumpang);
        if (naik < 0 && D.fase === 'menumpang') {
          naik = t;
          assert.ok(naik - antre < 60, `${id}: pemain menunggu ${(naik - antre).toFixed(0)} s`);
          assert.ok(npc.daftar.some((a) => a.duduk?.lift === id && a.duduk.fase === 'menumpang'), `${id}: semua wahana kosong`);
        }
        const e = lift.kejadian.find((q) => q.jenis === 'turun' && q.id === 'pemain');
        if (e) { turun = t; ski.taruh(e.pos[0], e.pos[2], e.arah, e.kecepatan); }
      }
      ski.langkah(H, antre < 0 ? pilot.langkah(H, k) : { belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null });
      npc.langkah(H, k);
      for (const a of npc.daftar) {
        const p = lalu.get(a.id);
        if (p && a.tampak && a.jarak < 330 && a.fase === 'turun' && p[2] === 'turun') assert.ok(Math.hypot(a.bx - p[0], a.bz - p[1]) < 2 || (!terlihat(k, a.bx, a.bz) && !terlihat(k, p[0], p[1])), `${id}: ${a.id} muncul mendadak ${a.jarak.toFixed(0)} m dari pemain`);
        lalu.set(a.id, [a.bx, a.bz, a.tampak ? a.fase : '']);
        diam.set(a.id, a.tampak && a.dekat && a.mode === 'turun' && a.s < 3 && a.v < 0.3 ? (diam.get(a.id) ?? 0) + H : 0);
        assert.ok(diam.get(a.id) < 6, `${id}: ${a.id} tertahan di tempat turun dari lift`);
      }
    }
    assert.ok(turun > 0, `${id}: pemain tidak sampai di atas`);
  }
});

test('Dari jalur ramai tampak banyak orang kecil di kejauhan, sedikit saat hujan salju dan di jalur hitam', () => {
  // Satu gunung per cuaca; pemainnya dipindahkan dari jalur ke jalur.
  const gunung = (cuaca) => { const npc = buatNpc({ medan, lift: buatSistemLift(medan), jumlah: 100, benih: 7 }); npc.panaskan(45, cuaca, 1 / 8); return npc; };
  const dunia = { pagi: gunung('pagi'), salju: gunung('salju') };
  // Orang 80-600 m di bidang pandang kamera yang tidak tertutup bukit.
  const tampak = (nama, bagian, cuaca) => {
    const npc = dunia[cuaca], g = medan.jalur.find((q) => q.nama.includes(nama)).garis, i = Math.floor(g.length * bagian);
    const x = g[i][0], z = g[i][1], fx = g[i + 1][0] - x, fz = g[i + 1][1] - z, f = Math.hypot(fx, fz), y = medan.tinggi(x, z) + 2.6;
    npc.isiSekitar(x, z, cuaca);
    return npc.daftar.filter((a) => {
      const dx = a.bx - x, dz = a.bz - z, d = Math.hypot(dx, dz), maju = (dx * fx + dz * fz) / f;
      if (!a.tampak || d < 80 || d > 600 || Math.abs(dx * fz - dz * fx) / f > maju * 1.07) return false;
      for (let e = 15; e < d - 8; e += 15) if (medan.tinggi(x + (dx * e) / d, z + (dz * e) / d) > y + ((a.by + 1.3 - y) * e) / d) return false;
      return true;
    }).length;
  };
  for (const [nama, bagian] of [['Arunika', 0.05], ['Cemara', 0.86], ['Taman', 0.74]]) {
    const pagi = tampak(nama, bagian, 'pagi'), salju = tampak(nama, bagian, 'salju');
    assert.ok(pagi >= 15 && pagi <= 40, `${nama} pagi: ${pagi} orang`);
    assert.ok(salju <= pagi * 0.6, `${nama} salju: ${salju} dari ${pagi} orang`);
  }
  const hitam = tampak('Gelombang', 0.1, 'pagi');
  assert.ok(hitam <= 12, `Gelombang: ${hitam} orang`);
});

test('Orang yang berdekatan jarang bersikap sama', () => {
  // Kembar: beda letak sendi terhadap pinggul rata-rata (RMS) di bawah 6 cm dan menghadap searah dalam 20 derajat.
  const h = 1 / 30, SENDI = ['kepala', 'hasta_ka', 'hasta_ki', 'tangan_ka', 'tangan_ki', 'betis_ka', 'betis_ki'], ringkas = (s) => Math.abs(Math.atan2(Math.sin(s), Math.cos(s)));
  let pasangan = 0, kembar = 0;
  for (const [nama, bagian] of [['Arunika', 0.1], ['Embun', 0.55]]) {
    const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 100, benih: 7 }), g = medan.jalur.find((q) => q.nama.includes(nama)).garis, i = Math.floor(g.length * bagian);
    const ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8, benih: 7 } }), k = ski.keadaan, pilot = buatPilot({ medan, garis: g.slice(i), lebar: 20, gaya: { kemahiran: 0.92, kecepatan: 9, benih: 7 } }), gerak = new Map();
    ski.taruh(g[i][0], g[i][1], Math.atan2(-(g[i + 1][0] - g[i][0]), -(g[i + 1][1] - g[i][1])), 6);
    npc.panaskan(20, 'pagi', 1 / 10); npc.isiSekitar(g[i][0], g[i][1]);
    for (let n = 0; n < 12 / h && !pilot.selesai; n++) {
      lift.langkah(h); ski.langkah(h, pilot.langkah(h, k)); npc.langkah(h, k, 'pagi');
      const kini = [];
      for (const a of npc.daftar) {
        if (!a.tampak || a.fase === 'lift' || a.jarak > 250) { gerak.delete(a.id); continue; }
        if (!gerak.has(a.id)) gerak.set(a.id, { pose: buatGerak(a.gaya), n: 0 });
        const e = gerak.get(a.id), z = e.pose.langkah(h, a.keadaan, a.masukan ?? MASUKAN_KOSONG, medan);
        if (++e.n < 30 || n % 30) continue;
        const P = posisiSendi(z), p = P[IDX.pinggul], c = Math.cos(a.keadaan.arah), s = Math.sin(a.keadaan.arah);
        kini.push([a, SENDI.flatMap((m) => { const [x, y, w] = P[IDX[m]].map((v, q) => v - p[q]); return [x * c - w * s, y, x * s + w * c]; })]);
      }
      for (let x = 0; x < kini.length; x++) for (let y = 0; y < x; y++) {
        const [a, v] = kini[x], [b, w] = kini[y];
        if (Math.hypot(a.bx - b.bx, a.bz - b.bz) > 25) continue;
        pasangan++;
        if (Math.sqrt(v.reduce((j, q, m) => j + (q - w[m]) ** 2, 0) / SENDI.length) < 0.06 && ringkas(a.keadaan.arah - b.keadaan.arah) < 0.35) kembar++;
      }
    }
  }
  assert.ok(pasangan > 200, `hanya ${pasangan} pasangan`);
  assert.ok(kembar <= pasangan * 0.02, `${kembar} dari ${pasangan} pasangan bersikap sama`);
});

test('Orang yang lintasannya menyinggung bangunan menyusuri tepinya tanpa meloncat', () => {
  for (const dekat of [60, 200]) { // pemain di sini: fisika penuh, lalu ringkas
    let kasus = 0, terdalam = 1;
    const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 40, benih: 4 }), { rintangan } = npc, a = npc.daftar.find((q) => q.g.anggota.length === 1), U = {}, sudah = new Set();
    for (const r of [...npc.rute.dari.values()].flat()) for (let s0 = 40; s0 < r.L - 20; s0 += 4) for (let lat = -14; lat <= 14 && kasus < 6; lat++) {
      // Titik di samping rute (tempat orang mengobrol di pelataran) yang masuk ke bangunan lebih dari 1,3 m.
      titik(r, s0, lat, U);
      if (Math.abs(lat) < 4 || rintangan.jarak(U.x, U.z, 0) > -1.3) continue;
      const nama = `${rintangan.x.toFixed(0)}, ${rintangan.z.toFixed(0)}`, baik = { s: s0, lat };
      if (sudah.has(nama + r.jalur)) continue;
      sudah.add(nama + r.jalur);
      kasus++;
      const s = Math.max(5, baik.s - 25);
      titik(r, s, baik.lat, U);
      Object.assign(a, { r, s, lat: baik.lat, geser: baik.lat, geserMau: baik.lat, amp: 0, ox: 0, oz: 0, bx: U.x, bz: U.z, arah: U.arah, laju: 5, fase: 'turun', dekat: false, keadaan: a.ringkas, sampai: false, paksa: 0, tampak: true });
      a.henti = { s: baik.s + 25, lat: baik.lat, sisi: 1, putar: 0, x: U.x, z: U.z };
      Object.assign(a.g, { rute: r, tampil: true, berhenti: true, jeda: 1e3, diDasar: true });
      const pemain = { pos: [U.x + dekat, 0, U.z], kec: [0, 0, 0], laju: 0, arah: 0, arahLaju: 0, tanah: {}, menumpang: null };
      let x = 0, z = 0, v = 0;
      for (let f = 0; f < 420; f++) {
        lift.langkah(1 / 30);
        if (f === 150) pemain.pos[0] = U.x + 60; // pergantian ke fisika di tengah jalan
        npc.langkah(1 / 30, pemain);
        if (a.fase !== 'turun') break;
        if (f > 4) { const l = Math.hypot(a.bx - x, a.bz - z); assert.ok(l < (Math.max(a.v, v) * 1.6 + 4) / 30 + 0.05, `bangunan ${nama}, rute ${r.jalur}: meloncat ${l.toFixed(2)} m pada ${(f / 30).toFixed(1)} s`); }
        const e = rintangan.jarak(a.bx, a.bz, 1); terdalam = Math.min(terdalam, e);
        x = a.bx; z = a.bz; v = a.v;
      }
    }
    assert.ok(terdalam > -0.4, `badan ${(-terdalam).toFixed(2)} m di dalam benda`);
    assert.ok(kasus > 0, 'tak ada rute yang menyinggung bangunan');
  }
});

test('Orang yang berpindah ke lintasan ringkas selagi melintang, atau berayun di jalur yang menyempit, tidak tersentak', () => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 40, benih: 4 }), T = {}, U = {};
  const a = npc.daftar.filter((q) => q.g.anggota.length === 1).sort((p, q) => q.tubuh.kemahiran - p.tubuh.kemahiran)[0];
  for (const r of [...npc.rute.dari.values()].flat()) for (const [bagian, miring, amp, laju] of [[0.3, 1.45, 0, 4], [0.6, -1.45, 0, 6], [null, 0, 9, 11]]) {
    let s = r.L * bagian;
    if (bagian === null) for (s = 100; s < r.L - 60; s += 10) { titik(r, s, 0, T); titik(r, s + 40, 0, U); if (T.lebar > 24 && U.lebar < T.lebar * 0.6) break; }
    const lat = bagian === null ? amp * Math.sin(1.2) : 6;
    titik(r, s, lat, U);
    Object.assign(a, { r, s, lat, geser: 0, geserMau: 0, amp, fasa: 1.2, ox: 0, oz: 0, bx: U.x, bz: U.z, arah: U.arah + miring, laju, fase: 'turun', henti: null, sampai: false, paksa: 0, tampak: true });
    Object.assign(a.g, { rute: r, tampil: true, berhenti: false, berikut: 1e5 });
    a.ski.taruh(U.x, U.z, U.arah + miring, laju);
    a.dekat = miring !== 0; a.keadaan = a.dekat ? a.ski.keadaan : a.ringkas; // melintang: baru dilepas dari fisika penuh
    const pemain = { pos: [U.x + 200, 0, U.z], kec: [0, 0, 0], laju: 0, arah: 0, arahLaju: 0, tanah: {}, menumpang: null };
    let x = 0, z = 0, v = 0;
    for (let f = 0; f < 240; f++) {
      npc.langkah(1 / 60, pemain);
      if (a.fase !== 'turun') break;
      if (f > 4) { const l = Math.hypot(a.bx - x, a.bz - z); assert.ok(l < (Math.max(a.v, v) * 1.6) / 60 + 0.3, `rute ${r.jalur} s ${a.s.toFixed(0)}: tersentak ${l.toFixed(2)} m pada ${(f / 60).toFixed(2)} s, laju ${a.v.toFixed(1)}`); }
      x = a.bx; z = a.bz; v = a.v;
    }
  }
});

test('Hasil sama untuk benih sama, berbeda untuk benih lain; cuaca buruk mengurangi orang', () => {
  const jalan = (benih, cuaca) => { const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 40, benih }); npc.panaskan(60, cuaca, 1 / 8); return npc.daftar; };
  const letak = (d) => d.map((a) => a.bx.toFixed(3)).join(), ramai = (d) => d.filter((a) => a.tampak).length;
  const pagi = jalan(4, 'pagi'), mendung = ramai(jalan(4, 'mendung'));
  assert.equal(letak(pagi), letak(jalan(4, 'pagi')));
  assert.notEqual(letak(pagi), letak(jalan(5, 'pagi')));
  assert.ok(ramai(jalan(4, 'salju')) < mendung && mendung < ramai(pagi));
});

test('Orang di sekitar pemain memberi jalan: pemain yang berdiri di tengah jalur dilewati', () => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 60, benih: 6 }), j = medan.jalur.find((q) => q.nama === 'Kelana') ?? medan.jalur[0];
  npc.panaskan(60, 'pagi', 1 / 8);
  const i = Math.floor(j.garis.length * 0.5), g = j.garis, ski = buatSki({ medan, tubuh: {} });
  ski.taruh(g[i][0], g[i][1], Math.atan2(-(g[i + 1][0] - g[i][0]), -(g[i + 1][1] - g[i][1])) + 1.5, 0);
  let lewat = 0, tabrak = 0; const dekat = new Set();
  for (let f = 0; f < 10800; f++) {
    lift.langkah(H); ski.langkah(H, { belok: 0, tekuk: 0, rem: 1, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null }); npc.langkah(H, ski.keadaan);
    for (const a of npc.daftar) if (a.tampak && a.fase === 'turun' && a.jarak < 15 && !dekat.has(a.id)) { dekat.add(a.id); lewat++; }
    tabrak += npc.kejadian.filter((e) => e.jenis === 'tabrak_pemain' && e.laju > 1).length;
  }
  assert.ok(lewat >= 5, `hanya ${lewat} orang lewat dalam 3 menit`);
  assert.ok(tabrak <= 1, `${tabrak} tabrakan dari ${lewat} orang`);
});

test('Yang menabrak perekam di belakang pemain tidak dihitung menabrak pemain', () => {
  for (const kePemain of [true, false]) {
    const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 40, benih: 4 }), a = npc.daftar.find((q) => q.g.anggota.length === 1), r = a.r, T = {}, s = r.L * 0.4;
    titik(r, s, 0, T);
    const badan = (x, z, arah, laju) => ({ pos: [x, medan.tinggi(x, z), z], kec: [-Math.sin(arah) * laju, 0, -Math.cos(arah) * laju], laju, arah, arahLaju: arah, tanah: {}, menumpang: null });
    // Seseorang meluncur 8 m/s tepat ke punggung a yang pelan; pemain adalah penabraknya, atau berdiri 30 m di belakang.
    const cepat = badan(T.x + Math.sin(T.arah) * 1.2, T.z + Math.cos(T.arah) * 1.2, T.arah, 8), jauh = badan(T.x + Math.sin(T.arah) * 30, T.z + Math.cos(T.arah) * 30, T.arah, 0);
    Object.assign(a, { s, lat: 0, geser: 0, geserMau: 0, amp: 0, ox: 0, oz: 0, bx: T.x, bz: T.z, arah: T.arah, laju: 0.5, fase: 'turun', henti: null, sampai: false, tampak: true, dekat: true, keadaan: a.ski.keadaan });
    a.g.tampil = true;
    a.ski.taruh(T.x, T.z, T.arah, 0.5);
    if (!kePemain) npc.lain = [cepat];
    let kena = 0;
    for (let f = 0; f < 20; f++) {
      cepat.pos[0] += cepat.kec[0] / 60; cepat.pos[2] += cepat.kec[2] / 60; cepat.pos[1] = medan.tinggi(cepat.pos[0], cepat.pos[2]);
      npc.langkah(1 / 60, kePemain ? cepat : jauh);
      kena += npc.kejadian.filter((e) => e.jenis === 'tabrak_pemain').length;
    }
    assert.equal(kena > 0, kePemain, `${kena} kejadian tabrak_pemain`);
  }
});

test('Orang yang datang dari atas atau samping memberi jalan: tabrakan hanya bila pemain menabrak yang di depannya', (t) => {
  const jalur = (nama) => medan.jalur.find((j) => j.nama === nama);
  // Yang dulu ditabrak dari samping, kecuali Cemara: dari belakang tepat saat mulai. Masing-masing di gunung yang baru supaya kejadiannya terulang.
  const dulu = [[7, jalur('Arunika'), 0.1, H], [1, jalur('Elang'), 0.1, H], [5, jalur('Cemara'), 0.25, H], [7, jalur('Punggung Naga'), 0.1, 1 / 30]];
  // Sisanya semua jalur dari dua titik, dengan langkah lebih kasar: satu gunung, pemainnya dipindahkan seperti lewat menu.
  const kasus = [...dulu, ...medan.jalur.flatMap((j) => [[7, j, 0.1, 1 / 30], [7, j, 0.25, 1 / 30]])];
  const salah = [];
  let olehPemain = 0, bersama;
  for (const [n, [benih, j, s, h]] of kasus.entries()) {
    const p = n < dulu.length ? buatPermainan({ medan, benih, orang: 100 }) : bersama ??= buatPermainan({ medan, benih, orang: 100 }), k = p.ski.keadaan, lalu = new Map();
    p.taruhDiJalur(j.id, s); p.ramaikan(); p.taruhDiJalur(j.id, s, { laju: 9 });
    p.jalankanOtomatis([j.id], { gaya: { benih } });
    for (let f = 0; f * h < 60 && !p.naik; f++) {
      p.langkah(h);
      const fx = -Math.sin(k.arahLaju), fz = -Math.cos(k.arahLaju);
      for (const a of p.npc.daftar) if (a.tampak && a.jarak < 40) {
        // Sudut letak orang itu terhadap arah luncur pemain, satu detik terakhir.
        const x = a.bx - k.pos[0], z = a.bz - k.pos[2], l = lalu.get(a.id) ?? lalu.set(a.id, []).get(a.id);
        l.push((x * fx + z * fz) / (Math.hypot(x, z) || 1));
        if (l.length > 1 / h) l.shift();
      }
      for (const e of p.npc.kejadian) if (e.jenis === 'tabrak_pemain') {
        // Yang sedetik sebelumnya berada di dalam 45 derajat di depan pemain disusul pemain; selebihnya datang sendiri.
        if (lalu.get(e.oleh)[0] > 0.7) olehPemain++; else salah.push(`${j.nama} ${s} benih ${benih}: ${e.oleh} ${e.laju.toFixed(1)} m/s pada ${(f * h).toFixed(1)} s`);
      }
    }
  }
  t.diagnostic(`${olehPemain} tabrakan oleh pemain otomatis sendiri`);
  assert.deepEqual(salah, []);
});

test('Hanya pelatih yang berseragam: serombongan tak ada jaket kembar, segunung tak ada setelan kembar', () => {
  for (const benih of [1, 2, 3]) {
    const { rombongan, daftar } = buatNpc({ medan, lift: buatSistemLift(medan), jumlah: 100, benih }), setelan = daftar.map((a) => setelanAcak(a.tubuh.benih).join(' '));
    assert.ok(daftar.every((a) => !a.pakaian.rompi), `benih ${benih}: ada yang berompi seragam`);
    assert.equal(new Set(setelan).size, daftar.length, `benih ${benih}`);
    for (const g of rombongan) assert.equal(new Set(g.anggota.map((a) => setelanAcak(a.tubuh.benih)[0])).size, g.anggota.length, `benih ${benih}: rombongan ${g.anggota[0].id}`);
  }
});

// Orang a meluncur berfisika penuh dari titik T di rute r, seolah baru saja sampai di situ.
const luncurkan = (a, r, s, lat, laju, T) => {
  Object.assign(a, { r, s, lat, geser: lat, geserMau: lat, amp: 0, ox: 0, oz: 0, bx: T.x, bz: T.z, arah: T.arah, laju, fase: 'turun', henti: null, sampai: false, tampak: true, dekat: true, keadaan: a.ski.keadaan, batas: Infinity, goyah: 0, macet: 0, paksa: 0, pilot: null, duduk: null, rebah: false, elak: 0, mandiri: true });
  Object.assign(a.g, { tampil: true, rute: r, berikut: Infinity });
  a.ski.taruh(T.x, T.z, T.arah, laju);
};

test('Pemain yang berdiri di lereng dilewati orang yang datang dari 24 m di belakangnya', (t) => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 60, benih: 6 }), T = {};
  npc.panaskan(60, 'pagi', 1 / 8);
  // Satu orang pelan, satu sedang, satu cepat; ditaruh berulang-ulang di atas pemain yang berdiri melintang. Dari sejauh itu belokan hampir selalu sempat.
  const sendiri = npc.daftar.filter((q) => q.g.anggota.length === 1 && q.g.jenis !== 'taman').sort((a, b) => a.tubuh.kemahiran - b.tubuh.kemahiran);
  const orang = [sendiri[0], sendiri[sendiri.length >> 1], sendiri.at(-1)], semua = [...new Set(npc.daftar.map((q) => q.r))], salah = [];
  let n = 0, coba = 0;
  for (const nama of ['Arunika', 'Cemara', 'Elang', 'Punggung Naga']) {
    const j = medan.jalur.find((q) => q.nama === nama), r = semua.filter((q) => q.jalur.includes(j.id)).sort((a, b) => a.jalur.length - b.jalur.length)[0], tempat = [];
    for (let s = 60; s < r.L - 160; s += 10) if (titik(r, s, 0, T).id === j.id) tempat.push(s);
    for (let c = 0; c < 7; c++) for (const samping of [-3, -1.5, 0, 1.5, 3]) for (const [i, a] of orang.entries()) {
      if (++n % 2) continue;
      const s = tempat[Math.floor(((c + 0.5) * tempat.length) / 7)], laju = Math.max(5, a.lajuMau + 0.75 * (c % 3));
      titik(r, s, 0, T);
      const fx = -Math.sin(T.arah), fz = -Math.cos(T.arah), ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8, benih: ++coba } }), k = ski.keadaan;
      ski.taruh(T.x + fx * 24 - fz * samping, T.z + fz * 24 + fx * samping, T.arah + 1.5, 0);
      luncurkan(a, r, s, 0, laju, T);
      // Sampai ia 2 m di bawah pemain, paling lama 5 detik.
      for (let f = 0; f * H < 5 && (a.bx - k.pos[0]) * fx + (a.bz - k.pos[2]) * fz < 2; f++) {
        lift.langkah(H); ski.langkah(H, { ...MASUKAN_KOSONG, rem: 1 }); npc.langkah(H, k);
        const e = npc.kejadian.find((q) => q.jenis === 'tabrak_pemain' && q.oleh === a.id);
        if (e) { salah.push(`${nama} tempat ${c} samping ${samping} orang ${i}: ${e.laju.toFixed(1)} m/s`); break; }
      }
    }
  }
  t.diagnostic(`${coba} kali: ${salah.length} sentuhan`);
  // Empat benih x 420 kali: 0,2 % bila ia membelok, 2,9 % bila ia mengerem lurus ke arah pemain.
  assert.ok(salah.length <= coba * 0.01, salah.join('; '));
});

test('Orang yang mengelak pemain di tepi jalur tidak terlempar ke luar jalur', (t) => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 60, benih: 8 }), T = {}, luar = [];
  npc.panaskan(60, 'pagi', 1 / 8);
  const sendiri = npc.daftar.filter((q) => q.g.anggota.length === 1 && q.g.jenis !== 'taman').sort((a, b) => a.tubuh.kemahiran - b.tubuh.kemahiran), semua = [...new Set(npc.daftar.map((q) => q.r))];
  let n = 0;
  for (const nama of ['Arunika', 'Cemara', 'Elang', 'Punggung Naga']) {
    const j = medan.jalur.find((q) => q.nama === nama), r = semua.filter((q) => q.jalur.includes(j.id)).sort((a, b) => a.jalur.length - b.jalur.length)[0], tempat = [];
    for (let s = 60; s < r.L - 160; s += 10) if (titik(r, s, 0, T).id === j.id) tempat.push(s);
    for (let c = 0; c < 4; c++) for (const samping of [-1.5, 0, 1.5]) {
      // Pemain berdiri melintang 2 m dari tepi kiri atau kanan; yang datang dari 18 m di atasnya bergantian orang sedang dan orang mahir.
      const a = ++n % 2 ? sendiri.at(-1) : sendiri[sendiri.length >> 1], s = tempat[Math.floor(((c + 0.5) * tempat.length) / 4)], lat = (n & 2 ? 1 : -1) * (titik(r, s, 0, T).lebar / 2 - 2);
      titik(r, s, lat, T);
      const fx = -Math.sin(T.arah), fz = -Math.cos(T.arah), ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8, benih: n } });
      ski.taruh(T.x + fx * 18 - fz * samping, T.z + fz * 18 + fx * samping, T.arah + 1.5, 0);
      luncurkan(a, r, s, lat, a.lajuMau + 0.75 * (c % 3), T);
      for (let f = 0; f * H < 5; f++) {
        lift.langkah(H); ski.langkah(H, { ...MASUKAN_KOSONG, rem: 1 }); npc.langkah(H, ski.keadaan);
        if (a.dekat && Math.abs(a.lat) - titik(a.r, a.s, 0, T).lebar / 2 > 2) { luar.push(`${nama} tempat ${c} samping ${samping}`); break; }
      }
    }
  }
  t.diagnostic(`${n} kali: ${luar.length} keluar lebih dari 2 m`);
  assert.ok(luar.length <= n * 0.12, luar.join('; '));
});

test('Pemain otomatis melewati orang yang lebih pelan di depannya tanpa ikut melambat atau menyerempet', (t) => {
  const p = buatPermainan({ medan, benih: 2, orang: 30 }), k = p.ski.keadaan, T = {}, semua = [...new Set(p.npc.daftar.map((q) => q.r))], salah = [];
  const a = p.npc.daftar.filter((q) => q.g.anggota.length === 1 && q.g.jenis !== 'taman').sort((x, y) => x.tubuh.kemahiran - y.tubuh.kemahiran)[0];
  a.lajuMau = 4.5;
  let n = 0;
  for (const nama of ['Arunika', 'Embun', 'Elang', 'Kelana']) {
    const j = medan.jalur.find((q) => q.nama.startsWith(nama)), r = semua.filter((q) => q.jalur.includes(j.id)).sort((x, y) => x.jalur.length - y.jalur.length)[0], tempat = [];
    for (let s = 60; s < r.L - 160; s += 10) if (titik(r, s, 0, T).id === j.id) tempat.push(s);
    for (const c of [0.2, 0.5, 0.8]) for (const samping of [-3, -1.5, 0, 1.5, 3]) {
      // Pemain datang 9,6 m/s, agak serong, 13 m di atas orang yang meluncur 4,5 m/s.
      const s = tempat[Math.floor(c * tempat.length)];
      titik(r, s, 0, T);
      p.taruh(T.x, T.z, T.arah + 0.12 * samping * (n % 2 ? 1 : -1), 9.6); p.jalankanOtomatis([j.id], { gaya: { benih: 200 + n++ } });
      titik(r, s + 13, samping, T); luncurkan(a, r, s + 13, samping, 4.5, T);
      let pelan = 99, dekat = 99;
      for (let f = 0; f < 240; f++) { p.langkah(H); pelan = Math.min(pelan, k.laju); dekat = Math.min(dekat, Math.hypot(a.bx - k.pos[0], a.bz - k.pos[2])); }
      if (pelan < 7.5 || dekat < 1.5) salah.push(`${nama} ${c} samping ${samping}: ${pelan.toFixed(1)} m/s, ${dekat.toFixed(1)} m`);
    }
  }
  t.diagnostic(`${n} kali: ${salah.length} melambat atau terlalu dekat`);
  assert.ok(salah.length <= n * 0.1, salah.join('; '));
});

test('Orang taman melewati pemain yang berdiri di jalur sempit antarfitur, tidak berhenti di belakangnya', (t) => {
  // Jalur yang lebarnya di bawah 7,8 m tak punya sisa 1,7 m di sisi mana pun: aturan tepi jalur lebar tak boleh menutup kedua sisinya.
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 60, benih: 1 }), T = {}, O = {}, henti = [];
  npc.panaskan(60, 'pagi', 1 / 8);
  const orang = npc.daftar.filter((q) => q.g.jenis === 'taman');
  let n = 0;
  for (const r of npc.rute.semua.filter((q) => q.deret).slice(0, 3)) {
    const tempat = [];
    for (let s = 30; s < r.L - 60; s += 6) if (titik(r, s, 0, T).lebar < 7.8 && titik(r, s + 24, 0, T).lebar < 7.8) tempat.push(s);
    for (let c = 0; c < 4 && tempat.length; c++) for (const samping of [-1.5, -0.3, 0.3, 1.5]) {
      const a = orang[n++ % orang.length], s = tempat[Math.floor(((c + 0.5) * tempat.length) / 4)], ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8, benih: n } });
      titik(r, s, 0, T); titik(r, s + 24, samping, O);
      ski.taruh(O.x, O.z, O.arah + 1.5, 0);
      luncurkan(a, r, s, 0, Math.max(5, Math.min(9, a.lajuMau)), T);
      let diam = 0;
      for (let f = 0; f * H < 9 && a.s < s + 27 && diam < 0.5; f++) {
        lift.langkah(H); ski.langkah(H, { ...MASUKAN_KOSONG, rem: 1 }); npc.langkah(H, ski.keadaan);
        if (a.keadaan.laju < 0.5) diam += H;
      }
      if (diam >= 0.5) henti.push(`rute ${r.L.toFixed(0)} m tempat ${c} samping ${samping}`);
    }
  }
  t.diagnostic(`${n} kali: ${henti.length} berhenti`);
  assert.ok(n >= 24 && henti.length <= n * 0.2, henti.join('; '));
});

test('Orang yang sudah berdiri di salju bubuk saat pemain datang tidak terkubur skinya', () => {
  // Jejak hanya digambar di dekat pemain: yang berhenti di luar itu tak punya alur, jadi skinya harus di atas salju.
  const p = buatPermainan({ medan, benih: 14, orang: 100 }), j = medan.jalur.find((q) => q.nama === 'Celah Batu'), berdiri = new Set(), bubuk = (x, z) => medan.permukaan(x, z).bubuk > 0.3;
  p.kondisi = 'mendung'; p.taruhDiJalur(j.id, 0.024); p.ramaikan(); p.taruhDiJalur(j.id, 0.024, { laju: 9 });
  // Dua rombongan menunggu di bubuk, 80 dan 180 m di bawah pemain.
  const k = p.ski.keadaan, r = [...p.npc.rute.dari.values()].flat().find((q) => q.jalur.includes(j.id)), s0 = proyeksi(r, k.pos[0], k.pos[2], 0, {}, r.n).s;
  for (const jauh of [80, 180]) {
    const lat = [0, 2, -2, 4, -4, 6, -6, 8, -8].find((e) => [0, 1.5, 3, 4.5].every((d) => { const o = titik(r, s0 + jauh - d, e, {}); return bubuk(o.x, o.z); }));
    assert.notEqual(lat, undefined, 'tak ada bubuk di jalurnya');
    const g = p.npc.rombongan.find((q) => q.tampil && q.anggota.length > 1 && q.anggota.length < 5 && q.anggota.every((a) => a.fase === 'turun' && a.jarak > 350));
    berdirikan(g, r, s0 + jauh, lat); g.jeda = 60;
  }
  p.jalankanOtomatis([j.id], { gaya: { benih: 14, jenis: 'pendek' } });
  let dekat = 0;
  for (let f = 0; f < 20 * 30; f++) {
    p.langkah(1 / 30);
    for (const a of p.npc.daftar) {
      const k = a.keadaan;
      if (!a.tampak || a.fase !== 'turun' || k.jatuh || k.laju > 0.3) { berdiri.delete(a.id); continue; }
      if (a.jarak > 64) berdiri.add(a.id);
      if (!berdiri.has(a.id)) continue;
      for (const { pos } of [k.ski.ki, k.ski.ka]) assert.ok(pos[1] - medan.tinggi(pos[0], pos[2]) > 0, `${a.id} ${(100 * (pos[1] - medan.tinggi(pos[0], pos[2]))).toFixed(1)} cm pada ${(f / 30).toFixed(1)} s`);
      if (a.jarak < 40 && bubuk(a.bx, a.bz)) dekat++;
    }
  }
  assert.ok(dekat > 30, 'tak ada yang berdiri di bubuk dekat pemain');
});

test('Jalur yang ditutup untuk balapan ditinggalkan orang yang jauh', () => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 60, benih: 2 }), j = medan.jalur.find((q) => q.nama === 'Arunika');
  const { ski } = pemainDi(medan.jalur.find((q) => q.nama === 'Lembah Sunyi') ?? medan.jalur[0]);
  npc.langkah(H, ski.keadaan); npc.tutup([j.id]);
  for (let f = 0; f < 60; f++) { lift.langkah(H); npc.langkah(H, ski.keadaan); }
  const masih = npc.daftar.filter((a) => a.tampak && a.fase === 'turun' && a.g.anggota.every((b) => b.jarak > 350) && a.r.jalur.includes(j.id));
  assert.equal(masih.length, 0, masih.map((a) => a.id).join());
  npc.tutup([]);
});

const REM = { ...MASUKAN_KOSONG, rem: 1 };

test('Orang yang berdiri di pelataran datar tidak berputar di tempat', () => {
  const p = buatPermainan({ medan, orang: 100 }), berputar = [];
  for (const { id } of medan.lift) {
    const l = p.lift.ambilLift(id), m = p.lift.mulutAntre(id), putar = new Map();
    p.taruh(m.x - l.rx * 7, m.z - l.rz * 7, l.arah, 0); p.ramaikan();
    for (let i = 0; i < 75 * 30; i++) {
      p.langkah(1 / 30, REM);
      for (const a of p.npc.daftar) if (a.tampak && a.dekat && a.sampai && a.fase === 'turun' && !a.keadaan.jatuh && a.v < 0.1) {
        const q = putar.get(a.id) ?? { arah: a.keadaan.arah, total: 0, t: 0 }, e = a.keadaan.arah - q.arah;
        if (q.t > 8) q.total += Math.atan2(Math.sin(e), Math.cos(e)); // sebelumnya ia masih memutar ski melintang lereng, sekali
        q.arah = a.keadaan.arah; q.t += 1 / 30; putar.set(a.id, q);
      }
    }
    assert.ok([...putar.values()].filter((q) => q.t > 20).length >= 3, `${id}: tidak ada orang yang berdiri di pelataran`);
    for (const [a, q] of putar) if (Math.abs(q.total) > 0.35) berputar.push(`${id}: ${a} ${(q.total * 57.3).toFixed(0)} derajat dalam ${q.t.toFixed(0)} s`);
  }
  assert.deepEqual(berputar, []);
});

test('Orang yang antre, turun dari lift, atau ditarik T-bar tidak berjalan menembus pemain yang berdiri di jalurnya', () => {
  const p = buatPermainan({ medan, orang: 100 }), k = p.ski.keadaan, H2 = 1 / 30, salah = [];
  const berdiri = (nama, detik) => {
    const lama = new Map();
    let terpanjang = 0, siapa = '', bertemu = 0, x = k.pos[0], z = k.pos[2];
    for (let i = 0; i < detik * 30; i++) {
      p.langkah(H2, REM);
      const geser = Math.hypot(k.pos[0] - x, k.pos[2] - z);
      if (geser > 3.2 * H2) salah.push(`${nama}: pemain meloncat ${geser.toFixed(2)} m`);
      if (k.jatuh) { salah.push(`${nama}: pemain dijatuhkan`); return; }
      x = k.pos[0]; z = k.pos[2];
      if (i > 30) for (const a of p.npc.daftar) if (a.tampak) { // sedetik pertama: pemain baru ditaruh, bisa tepat di atas orang
        const d = Math.abs(a.by - k.pos[1]) < 1.5 ? Math.hypot(a.bx - x, a.bz - z) : 9;
        if (d < 1.5 && a.fase === 'lift') bertemu++;
        lama.set(a.id, d < 0.4 ? (lama.get(a.id) ?? 0) + H2 : 0);
        if (lama.get(a.id) > terpanjang) { terpanjang = lama.get(a.id); siapa = `${a.id} ${a.duduk?.fase ?? 'bebas'}`; }
      }
    }
    if (terpanjang > 0.3) salah.push(`${nama}: ${siapa} menembus pemain selama ${terpanjang.toFixed(1)} s`);
    if (!bertemu) salah.push(`${nama}: tidak ada orang lift yang lewat`);
  };
  // Dua wahana yang sebentar lagi sampai di atas, dan tengah lintasan orang sesudah lepas dari wahana.
  const hampir = (lift, l) => [...Array(l.jumlah).keys()].filter((i) => { const { tau } = lift.wahana(l, i); return tau < l.tau.turun - 13 && tau > l.tau.turun - 90; }).slice(0, 2);
  const titikTurun = (id) => {
    const lift = buatSistemLift(medan), l = lift.ambilLift(id), jejak = [];
    assert.ok(lift.dudukkan(id, 'x', hampir(lift, l)[0], 1));
    while (lift.fase('x')) { if (lift.fase('x') === 'luncur' || lift.fase('x') === 'jalan') jejak.push([...lift.dudukan('x').pos]); lift.langkah(H); }
    return jejak[jejak.length >> 1];
  };
  const di = (l, s, lat, arah) => { p.taruh(l.x(s, lat), l.z(s, lat), arah, 0); p.ramaikan(); };
  for (const { id } of medan.lift) {
    const l = p.lift.ambilLift(id), { J } = l, s = J.gerbang - J.renggang, turun = titikTurun(id);
    p.taruh(turun[0], turun[2], l.arahTurun, 0); p.ramaikan();
    const penumpang = p.npc.daftar.filter((a) => a.tampak && a.fase === 'lift'), wahana = hampir(p.lift, l);
    for (let i = 0; i < 4 && penumpang[i]; i++) { p.lift.buang(penumpang[i].id); assert.ok(p.lift.dudukkan(id, penumpang[i].id, wahana[i >> 1], i % 2)); }
    berdiri(`titik turun ${id}`, 120);
    for (const jalur of J.jalur.slice(0, 2)) { di(l, s, J.g + jalur, l.arah); berdiri(`jalur antre ${id} ${jalur}`, 60); }
    // Keluar lagi dari antrean: orang di belakang maju ke tempat pemain berdiri.
    const m = p.lift.mulutAntre(id);
    p.taruh(m.x, m.z, m.arah, 0); p.ramaikan(); p.antre(id);
    for (let i = 0; i < 600 && p.lift.fase('pemain') !== 'baris'; i++) p.langkah(H2, REM);
    assert.ok(p.tinggalkanAntre(), `${id}: tidak bisa keluar dari antrean`);
    berdiri(`batal antre ${id}`, 60);
  }
  const l = p.lift.ambilLift('tarik');
  for (const lat of [-0.46, 0, 0.46]) { di(l, l.L * 0.4, l.J.g + lat, l.arah); berdiri(`jalur T-bar ${lat}`, 40); }
  assert.deepEqual(salah, []);
});

test('Selama pemain berdiri di mulut antrean, yang datang terus masuk antrean dan penumpang baru tak berkedip di depannya', () => {
  const salah = [];
  for (const [id, benih] of [['kursi', 1], ['tarik', 1], ['kursi', 7], ['tarik', 7]]) {
    const p = buatPermainan({ medan, benih, orang: 100 }), l = p.lift.ambilLift(id), m = p.lift.mulutAntre(id), tunggu = new Map();
    p.taruh(m.x - l.rx * 9, m.z - l.rz * 9, l.arah, 0); p.ramaikan(); // perekamnya di jalan orang yang datang
    for (let f = 0; f < 120 * 30; f++) {
      p.langkah(1 / 30, REM);
      for (const a of p.npc.daftar) if (a.tampak) {
        const [x, , z] = a.keadaan.pos;
        if (a.fase === 'lift' && Math.hypot(x - a.duduk.pos[0], z - a.duduk.pos[2]) > 20) salah.push(`${id} benih ${benih}: ${a.id} digambar jauh dari kursinya pada ${(f / 30).toFixed(1)} s`);
        const t = a.fase === 'turun' && a.r.tuju === id && a.r.L - a.s < 35 && !a.henti && a.jarak < 80 ? (tunggu.get(a.id) ?? 0) + 1 : 0;
        tunggu.set(a.id, t);
        if (t === 60 * 30) salah.push(`${id} benih ${benih}: ${a.id} semenit tertahan ${(a.r.L - a.s).toFixed(0)} m dari antrean`);
      }
    }
  }
  assert.deepEqual(salah, []);
});

test('Pemain di tengah dua penumpang yang datang berdampingan tetap punya letak', () => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 10, benih: 1 }), g = medan.jalur[0].garis[20], x = Math.round(g[0]), z = Math.round(g[1]), y = medan.tinggi(x, z);
  const pemain = { pos: [x, y, z], com: [x, y + 1, z], kec: [0, 0, 0], laju: 0, arah: 0, arahLaju: 0, tanah: medan.permukaan(x, z), menumpang: null, jatuh: false };
  const dua = npc.daftar.slice(0, 2).map((a, i) => {
    const pos = [x + (i ? 0.5 : -0.5), y, z + 2];
    lift.buang(a.id);
    Object.assign(a, { fase: 'lift', mode: 'lift', henti: null, pilot: null, tampak: true, keadaan: a.ski.keadaan, duduk: { lift: '-', fase: 'baris', pos, laju: 1, ski: 'kaki' }, bx: pos[0], by: y, bz: pos[2] });
    a.ski.tumpangi({ jenis: 'diam', pos, arah: 0, fase: 'duduk', kemajuan: 1, sisi: 1, goyang: 0, ujungTurun: 0 });
    return a;
  });
  let dekat = 0;
  for (let f = 0; f < 60; f++) {
    for (const a of dua) a.duduk.pos[2] -= 1 / 30;
    npc.langkah(1 / 30, pemain);
    if (dua.every((a) => a.v > 0.3 && Math.abs(a.bz - pemain.pos[2]) < 0.7)) dekat++;
  }
  assert.ok([...pemain.pos, ...pemain.com].every(Number.isFinite), `letak pemain ${pemain.pos}`);
  assert.ok(dekat > 10, 'keduanya tidak lewat');
});

test('Perjalanan lift yang dipercepat memakai lintasan ringkas di layar secepat apa pun, bingkai lambat biasa tidak', () => {
  const p = buatPermainan({ medan, orang: 100 }), m = p.lift.mulutAntre('tarik'), dekat = () => p.npc.daftar.filter((a) => a.dekat && a.fase === 'turun' && !a.keadaan.jatuh).length;
  p.taruh(m.x, m.z, m.arah, 0); p.ramaikan(); p.antre('tarik');
  for (let f = 0; f < 240 * 30 && p.faseLift !== 'menumpang'; f++) p.langkah(1 / 30, REM);
  for (let f = 0; f < 20; f++) p.langkah(0.1, REM);
  assert.ok(dekat() > 0, 'tak ada orang berfisika di dekat pemain');
  p.percepat = true;
  for (const fps of [60, 72, 144]) for (let f = 0; f < 6; f++) { p.langkah(1 / fps, REM); assert.equal(p.kaliWaktu > 1 && dekat(), 0, `${fps} bingkai per detik`); }
});

test('Penumpang T-bar menyenggol pemain di lintasannya selaju kabel, di bingkai lambat pun tidak menjatuhkannya', () => {
  // Bingkai lambat dipecah npc: tarikan sebingkai penuh pernah terbaca dalam sepertiga waktunya, 9 m/dtk pada kabel 3 m/dtk.
  for (const h of [1 / 60, 1 / 20, 1 / 10]) {
    const p = buatPermainan({ medan, benih: 7, orang: 100 }), l = p.lift.ambilLift('tarik'), x = l.x(l.L - 25, l.J.g), z = l.z(l.L - 25, l.J.g), k = p.ski.keadaan;
    p.taruh(x, z, 0, 0); p.ramaikan();
    let maks = 0, senggol = 0, jatuh = 0;
    for (let t = 0; t < 60; t += h) {
      if (Math.hypot(k.pos[0] - x, k.pos[2] - z) > 0.5) p.taruh(x, z, 0, 0); // yang terdesak keluar kembali ke lintasan
      p.langkah(h, REM);
      for (const a of p.npc.daftar) if (a.tampak && a.jarak < 60 && a.duduk?.lift === 'tarik' && a.duduk.fase === 'menumpang') maks = Math.max(maks, a.v);
      senggol += p.npc.kejadian.filter((e) => e.jenis === 'tabrak_pemain' && e.laju > 1).length; jatuh += k.jatuh;
    }
    assert.ok(senggol > 0, `${h.toFixed(3)}: tak ada yang lewat`);
    assert.ok(maks < l.laju * 1.1, `${h.toFixed(3)}: penumpang ${maks.toFixed(1)} m/dtk`);
    assert.equal(jatuh, 0, `${h.toFixed(3)}: pemain jatuh`);
  }
});

test('Yang turun dari lift sesudah jalur rombongannya ditutup memilih jalur lain', () => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 100, benih: 3 }), l = lift.ambilLift('kursi'), g = npc.rombongan.find((q) => !q.berbaris && q.anggota.length > 1 && q.jenis !== 'taman'), a = g.anggota.at(-1), r = npc.rute.dari.get('kursi').find((q) => !q.deret && q.nilai <= 2);
  naikkan(lift, 'kursi', a, wahanaNaik(l, lift)[0]);
  npc.tutup([r.jalur[0]]);
  Object.assign(g, { rute: r, putaran: a.putaran + 1, tampil: true, berhenti: false }); // teman-temannya sudah menuruninya
  for (let f = 0; f < 60 * 15 && a.fase === 'lift'; f++) { lift.langkah(1 / 15); npc.langkah(1 / 15, null); }
  assert.equal(a.fase, 'turun');
  assert.ok(!a.r.jalur.includes(r.jalur[0]), `memasuki jalur ${a.r.jalur}`);
});

test('Orang yang diminta pindah lajur pindah, berapa pun lebar koridornya', () => {
  const j = medan.jalur.find((q) => q.nama === 'Kelana'), g = j.garis.slice(6), diam = [];
  for (let i = 1401; i < 1500; i += 16) for (const geser of [-6, 6]) {
    const lebar = i / 100; // sebagian lebar membuat hitungan lorong meleset satu ulp di bawah separuh koridor
    const ski = buatSki({ medan, tubuh: { kemahiran: 0.6 } }), k = ski.keadaan, pilot = buatPilot({ medan, garis: g, lebar, gaya: { kecepatan: 8, benih: 3, kemahiran: 0.6 } });
    ski.taruh(g[0][0], g[0][1], Math.atan2(-(g[1][0] - g[0][0]), -(g[1][1] - g[0][1])), 7);
    pilot.geserJalur = geser;
    let jumlah = 0;
    for (let i = 0; i < 1800; i++) { ski.langkah(H, pilot.langkah(H, k)); if (i >= 720) jumlah += pilot.simpang / 1080; }
    if (jumlah * Math.sign(geser) < 3) diam.push(`lebar ${lebar.toFixed(2)}: diminta ${geser} m, rata-rata ${jumlah.toFixed(1)} m`);
  }
  assert.deepEqual(diam, []);
});

test('Orang yang mendekati antrean memakai pengendali yang sama sampai mulutnya', () => {
  // Rute yang masih berupa jalur biasa sampai 48 m sebelum antrean; pemain berdiri di tepinya.
  const p = buatPermainan({ medan, orang: 100 }), r = p.npc.rute.semua.find((q) => q.tuju === 'tarik' && q.jalur.join() === '10' && !q.deret), i0 = r.n - 14, ganti = new Map(), lalu = new Map();
  p.taruh(r.x[i0] + Math.cos(r.arah[i0]) * 12, r.z[i0] - Math.sin(r.arah[i0]) * 12, r.arah[i0], 0); p.ramaikan();
  for (let i = 0; i < 60 * 30; i++) {
    p.langkah(1 / 30, REM);
    for (const a of p.npc.daftar) {
      const sisa = a.tampak && a.dekat && a.fase === 'turun' && a.pilot ? a.r.L - a.s : 0;
      if (sisa > 40 && sisa < 60) { ganti.set(a.id, (ganti.get(a.id) ?? 0) + (lalu.get(a.id) !== a.pilot)); lalu.set(a.id, a.pilot); }
    }
  }
  assert.ok(ganti.size >= 2, 'tidak ada yang lewat');
  assert.deepEqual([...ganti].filter(([, n]) => n > 3), []);
});

test('Orang yang datang ke antrean dan yang baru turun dari lift tidak meluncur menembus papan, rak ski, tiang, dan stasiun', () => {
  const p = buatPermainan({ medan, orang: 100 }), padat = buatTabrakan(), tembus = [], macet = new Map();
  for (const o of tataResor(medan, p.lift)) for (const [dx, dz, hw, hd, r] of RESEP[o.jenis === 'papan' ? `papan${o.baris.length}` : o.jenis]?.pepat ?? []) {
    const c = Math.cos(o.arah), s = Math.sin(o.arah);
    if (o.jenis !== 'pagarSalju') padat.tambah({ x: o.x + dx * c + dz * s, z: o.z - dx * s + dz * c, arah: o.arah, hw, hd, r, jenis: o.jenis, tinggi: 3 });
  }
  const g = p.lift.ambilLift('gondola'), { bawah } = g.data; // dinding balai bawah, seperti di render/properti.js
  for (const dx of [-6.1, 8.7]) padat.tambah({ x: bawah.x + dx * Math.cos(g.arah) - 7.6 * Math.sin(g.arah), z: bawah.z - dx * Math.sin(g.arah) - 7.6 * Math.cos(g.arah), arah: g.arah, hw: 0.3, hd: 15.8, r: 0, jenis: 'stasiun', tinggi: 6 });
  let lewat = 0;
  for (const { id } of medan.lift) for (const ujung of ['bawah', 'atas']) {
    const l = p.lift.ambilLift(id), m = p.lift.mulutAntre(id), sisi = ujung === 'bawah' ? [m.x - l.rx * 7, m.z - l.rz * 7] : [l.x(l.L + l.J.g + 25, 9), l.z(l.L + l.J.g + 25, 9)];
    p.taruh(...sisi, l.arahTurun, 0); p.ramaikan(); macet.clear();
    const terakhir = new Map();
    for (let i = 0; i < 150 * 30; i++) {
      p.langkah(1 / 30, REM);
      for (const a of p.npc.daftar) if (a.tampak && a.fase === 'turun' && a.jarak < 60) {
        const h = a.v > 0.3 ? padat.terdekat(a.bx, a.bz, 0.15) : null;
        if (a.v > 0.3) lewat++;
        if (h && i - (terakhir.get(a.id) ?? -999) > 60) { tembus.push(`${ujung} ${id}: ${a.id} ${h.jenis} s ${a.s.toFixed(0)}/${a.r.L}`); terakhir.set(a.id, i); }
        macet.set(a.id, !a.sampai && a.v < 0.2 && !a.keadaan.jatuh && padat.terdekat(a.bx, a.bz, 1) ? (macet.get(a.id) ?? 0) + 1 / 30 : 0);
        if (Math.abs(macet.get(a.id) - 20) < 0.01) tembus.push(`${ujung} ${id}: ${a.id} tersangkut di benda, s ${a.s.toFixed(0)}/${a.r.L}`);
      }
    }
  }
  assert.ok(lewat > 5000, 'terlalu sedikit orang yang lewat');
  assert.deepEqual(tembus, []);
});

const terhingga = (npc) => npc.daftar.every((a) => Number.isFinite(a.bx + a.by + a.bz + a.arah));
// Nomor wahana kosong yang sedang naik, dari yang paling dulu sampai di atas.
const wahanaNaik = (l, lift) => [...Array(l.jumlah).keys()].map((i) => [lift.wahana(l, i).tau, i]).filter(([tau, i]) => tau > Math.max(l.tau.muat, l.tau.tutup) + 6 && tau < l.tau.turun - 14 && l.isi[i].every((q) => q === null)).sort((p, q) => q[0] - p[0]).map(([, i]) => i);
function naikkan(lift, id, a, wahana, kursi = 0) {
  if (a.fase === 'lift') lift.buang(a.id);
  assert.ok(lift.dudukkan(id, a.id, wahana, kursi), `${a.id} tidak bisa duduk di ${id}`);
  Object.assign(a, { fase: 'lift', mode: 'lift', henti: null, pilot: null, duduk: lift.dudukan(a.id), keadaan: a.ski.keadaan, tampak: true });
  a.ski.tumpangi(a.duduk.tumpang);
}
// Seluruh rombongan berdiri menunggu di u m dari awal rute, lat m dari tengahnya, siap berangkat.
function berdirikan(g, r, u, lat = 0) {
  Object.assign(g, { rute: r, tampil: true, berhenti: true, diDasar: false, jeda: 0.2, jejak: null, berikut: Infinity });
  g.anggota.forEach((a, i) => {
    const s = Math.max(0, u - i * 1.5), o = titik(r, s, lat, {}), x = o.x + Math.sin(o.arah) * Math.max(0, i * 1.5 - u), z = o.z + Math.cos(o.arah) * Math.max(0, i * 1.5 - u);
    Object.assign(a, { r, s, lat, geser: lat, geserMau: lat, amp: 0, ox: 0, oz: 0, bx: x, bz: z, arah: o.arah, laju: 0, fase: 'turun', mode: 'turun', duduk: null, dekat: false, sampai: true, paksa: 0, tunggu: 0, tampak: true, henti: { s, lat, sisi: 1, x, z }, keadaan: a.ringkas });
    a.ringkas.pos[0] = x; a.ringkas.pos[2] = z;
  });
}

test('Rombongan yang ditaruh di wahana benar-benar duduk di sana', () => {
  const ditolak = [];
  let duduk = 0;
  for (const benih of [1, 2, 3]) {
    const lift = buatSistemLift(medan), asli = lift.dudukkan;
    lift.dudukkan = (id, ...x) => { const ya = asli(id, ...x); if (ya) duduk++; else ditolak.push(`benih ${benih}: ${id} ${x[0]}`); return ya; };
    const npc = buatNpc({ medan, lift, jumlah: 100, benih });
    for (const l of lift.lift) { const m = lift.mulutAntre(l.id); npc.isiSekitar(m.x, m.z); }
  }
  assert.ok(duduk > 50, `hanya ${duduk} yang ditaruh di wahana`);
  assert.deepEqual(ditolak, []);
});

test('Keluarga yang berangkat dari pangkal rute tetap punya letak', () => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 100, benih: 7 }), g = npc.rombongan.find((q) => q.berbaris && q.tampil);
  berdirikan(g, npc.rute.dari.get('gondola')[0], 0);
  for (let f = 0; f < 300; f++) { lift.langkah(1 / 30); npc.langkah(1 / 30, null); assert.ok(terhingga(npc), `tidak bernilai pada langkah ${f}`); }
  assert.ok(!g.berhenti && g.anggota[0].s > 5);
});

test('Pemimpin yang sampai di atas sesudah keluarganya berangkat menyusul mereka', () => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 100, benih: 7 }), l = lift.ambilLift('kursi'), g = npc.rombongan.find((q) => q.berbaris && q.jenis === 'keluarga'), [p, ...anak] = g.anggota, w = wahanaNaik(l, lift);
  Object.assign(g, { rute: npc.rute.dari.get('gondola').find((r) => r.tuju === 'kursi'), tampil: true, berhenti: false });
  anak.forEach((a, i) => naikkan(lift, 'kursi', a, w[i])); naikkan(lift, 'kursi', p, w.at(-1));
  let turun = 0;
  for (let f = 0; f < 600 * 30 && turun < 300; f++) {
    lift.langkah(1 / 30); npc.langkah(1 / 30, null);
    if (g.berhenti) { p.tunggu = 100; g.jeda = 0; } // anak-anaknya sudah lama menunggu
    if (p.fase === 'turun' && ++turun === 1) assert.ok(!g.berhenti && p.r === g.rute, 'keluarganya belum berangkat');
  }
  assert.ok(turun === 300 && terhingga(npc) && p.laju > 1, `pemimpin ${p.fase} ${p.laju.toFixed(1)} m/s`);
});

test('Gunung tanpa pemain berjalan lebih dari satu jam tanpa galat, dan semua orang tetap punya letak', () => {
  for (const [benih, lama] of [[1, 3400], [5, 1200]]) {
    const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 100, benih });
    for (let t = 0; t < lama; t += 1 / 8) {
      lift.langkah(1 / 8); npc.langkah(1 / 8, null);
      if (!terhingga(npc)) assert.fail(`benih ${benih}: ${npc.daftar.filter((a) => !Number.isFinite(a.bx)).map((a) => a.id)} tidak bernilai pada ${t} s`);
    }
  }
});

test('Pemimpin yang beristirahat tidak menunggu anaknya yang sudah naik lift', () => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 100, benih: 7 }), g = npc.rombongan.find((q) => q.berbaris && q.jenis === 'keluarga'), r = npc.rute.dari.get('gondola').find((q) => q.tuju === 'kursi');
  berdirikan(g, r, r.L - 160);
  const w = wahanaNaik(lift.ambilLift('kursi'), lift).reverse();
  g.anggota.slice(1).forEach((a, i) => naikkan(lift, 'kursi', a, w[i]));
  for (let f = 0; f < 20 * 30; f++) { lift.langkah(1 / 30); npc.langkah(1 / 30, null); }
  assert.ok(!g.berhenti, 'masih menunggu sesudah 20 detik');
});

test('Setiap kali turun dari lift orang memilih rute lagi, dan tidak masuk jalur yang ditutup', () => {
  const salah = [];
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 100, benih: 3 }), e = medan.jalur.find((q) => q.nama === 'Elang'), l = lift.ambilLift('kursi');
  const r = npc.rute.dari.get('kursi').find((q) => q.tuju === 'kursi' && q.jalur.includes(e.id)), sendiri = npc.rombongan.filter((q) => q.anggota.length === 1 && q.jenis === 'ahli').map((q) => q.anggota[0]);
  // Naik, turun lewat Elang yang kemudian ditutup, lalu naik lagi.
  npc.tutup([e.id]);
  sendiri.forEach((a) => naikkan(lift, 'kursi', a, wahanaNaik(l, lift)[0]));
  const turun = new Map();
  npc.rombongan.forEach((g) => { if (sendiri.includes(g.anggota[0])) g.rute = npc.rute.dari.get('gondola').find((q) => q.tuju === 'kursi'); });
  for (let f = 0; f < 900 * 15; f++) {
    lift.langkah(1 / 15); npc.langkah(1 / 15, null);
    for (const q of lift.kejadian) if (q.jenis === 'turun' && sendiri.some((a) => a.id === q.id)) {
      const a = sendiri.find((b) => b.id === q.id);
      turun.set(a.id, (turun.get(a.id) ?? 0) + 1);
      if (turun.get(a.id) === 1) { a.g.rute = a.r = r; naikkan(lift, 'kursi', a, wahanaNaik(l, lift)[0]); }
      else if (turun.get(a.id) === 2 && a.r.jalur.includes(e.id)) salah.push(a.id);
    }
  }
  assert.ok([...turun.values()].filter((n) => n > 1).length >= 2, 'terlalu sedikit yang naik dua kali');
  assert.deepEqual(salah, []);
});

test('Saat lomba dimulai yang menunggu di atas lift memilih jalur lain, dan garis lombanya kosong', () => {
  const salah = [], h = 1 / 15;
  for (const benih of [1, 2, 3, 4, 5]) for (const id of ['raksasa', 'slalom', 'naga']) {
    const p = buatPermainan({ medan, benih, orang: 100 }), { npc, lift } = p, L = p.balap.lintasan(id), G = L.garis, r = npc.rute.semua.find((q) => q.jalur.includes(L.jalur));
    const kePusat = (a) => { let d = Infinity; for (let i = 0; i <= L.panjang; i++) d = Math.min(d, Math.hypot(G.x[i] - a.bx, G.z[i] - a.bz)); return d; };
    p.taruh(L.start.x, L.start.z, L.start.arah); p.ramaikan();
    for (let t = 0; t < 5; t += h) p.langkah(h, REM);
    // Satu rombongan lengkap yang segera berangkat, satu barisan, dan satu yang ketuanya masih di lift.
    const cari = (b) => npc.rombongan.filter((g) => g.anggota.length > 1 && g.jenis !== 'taman' && g.berbaris === b && g.anggota.every((a) => a.fase === 'turun')), [lengkap, tanpaKetua] = cari(false), [baris] = cari(true);
    berdirikan(lengkap, r, 14, -3); berdirikan(baris, r, 22, 3); berdirikan(tanpaKetua, r, 8, 3);
    tanpaKetua.anggota[0].putaran = tanpaKetua.putaran - 1;
    naikkan(lift, r.lift, tanpaKetua.anggota[0], wahanaNaik(lift.ambilLift(r.lift), lift)[0]);
    p.mulaiBalapan(id);
    const turun = (a) => a.tampak && a.fase === 'turun', sejakAwal = new Set(npc.daftar.filter((a) => turun(a) && kePusat(a) < 5)), masuk = new Map();
    for (let t = 0; t < 20; t += h) { p.langkah(h, REM); for (const a of npc.daftar) if (turun(a) && !sejakAwal.has(a)) { const d = kePusat(a); if (d < 5) masuk.set(a, Math.min(d, masuk.get(a) ?? 9)); } }
    const sebut = (a, d) => `${id} benih ${benih}: ${a.id} ${d.toFixed(1)} m dari garis, ${a.jarak.toFixed(0)} m dari pemain, jalur ${a.r.jalur.join('+')} s ${a.s.toFixed(0)}${[lengkap, baris, tanpaKetua].includes(a.g) ? ' menunggu' : ''}`;
    for (const [a, d] of masuk) salah.push(sebut(a, d));
    for (const a of sejakAwal) if (turun(a) && kePusat(a) < 5) salah.push(`${sebut(a, kePusat(a))}, tidak menepi`);
  }
  assert.deepEqual(salah, []);
});

test('Rombongan yang dipindahkan karena lomba tidak ditaruh di jalur di atas kemampuannya', () => {
  const salah = [], h = 1 / 15;
  for (const benih of [1, 2, 3]) for (const id of ['slalom', 'raksasa']) {
    const p = buatPermainan({ medan, benih, orang: 100 }), { npc, lift } = p, pilihanLift = new Map(), kena = new Set();
    const periksa = () => { for (const a of npc.daftar) if (a.tampak && a.fase === 'turun' && a.r.nilai > JENIS[a.g.jenis].nilai[1] && pilihanLift.get(a.id) !== a.r) kena.add(`${id} benih ${benih}: ${a.id} ${a.g.jenis} di jalur ${a.r.jalur.join('+')}`); };
    p.mulaiBalapan(id); periksa();
    // Yang turun dari lift memang bisa terpaksa: di atas sana tak ada jalur lain yang terbuka.
    for (let t = 0; t < 25; t += h) { p.langkah(h, REM); for (const e of lift.kejadian) if (e.jenis === 'turun') pilihanLift.set(e.id, npc.daftar.find((a) => a.id === e.id)?.r); periksa(); }
    salah.push(...kena);
    const tampak = npc.daftar.filter((a) => a.tampak).length;
    if (tampak < 90) salah.push(`${id} benih ${benih}: tinggal ${tampak} orang`);
  }
  assert.deepEqual(salah, []);
});

test('Orang yang tampak di lereng seberang tidak dipindahkan', () => {
  const hilang = [], o = {}, dt = 1 / 15;
  let tampak = 0;
  for (const [id, benih, jauh] of [['kursi', 1, 900], ['tarik', 7, 300]]) {
    const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 100, benih }), r = npc.rute.dari.get(id).filter((q) => !q.deret)[1], lalu = new Map();
    titik(r, 5, 0, o); npc.isiSekitar(o.x, o.z);
    for (let s = 5; s < jauh; s += 9 * dt) {
      titik(r, s, 0, o);
      const pemain = { pos: [o.x, medan.tinggi(o.x, o.z), o.z], kec: [-Math.sin(o.arah) * 9, 0, -Math.cos(o.arah) * 9], laju: 9, arah: o.arah, arahLaju: o.arah, tanah: medan.permukaan(o.x, o.z), menumpang: null };
      lift.langkah(dt); npc.langkah(dt, pemain);
      for (const a of npc.daftar) {
        const q = lalu.get(a.id);
        const lama = a.tampak && terlihat(pemain, a.bx, a.bz, 900) ? (q?.lama ?? 0) + dt : 0; // orang digambar sampai 900 m
        tampak += a.terlihat;
        if (q && ((q.terlihat && a.terlihat) || q.lama > 3) && Math.hypot(a.bx - q.x, a.bz - q.z) > 30) hilang.push(`${id} ${s.toFixed(0)}: ${a.id} ${q.jarak.toFixed(0)} m dari pemain`);
        lalu.set(a.id, { x: a.bx, z: a.bz, terlihat: a.terlihat, lama, jarak: a.jarak });
      }
    }
  }
  assert.ok(tampak > 10000, 'hampir tak ada orang yang tampak');
  assert.deepEqual(hilang, []);
});

test('Penumpang yang lewat tinggi di atas kepala tidak membuat orang mengerem', () => {
  const lift = buatSistemLift(medan), npc = buatNpc({ medan, lift, jumlah: 100, benih: 7 }), r = npc.rute.dari.get('gondola').find((q) => q.tuju === 'kursi' && !q.deret), a = npc.daftar.find((q) => q.g.anggota.length === 1 && q.jenis === 'ahli');
  // Berjajar melintang jalur di s 330, di atas salju atau 19,5 m di udara seperti di kabin gondola.
  const berjajar = (naik) => [-6, -3, 0, 3, 6].map((lat) => { const { x, z } = titik(r, 330, lat, {}); return { pos: [x, medan.tinggi(x, z) + naik, z], kec: [0, 0, 0], laju: 0, menumpang: naik ? {} : null }; });
  const rem = (lain) => {
    const o = titik(r, 285, 0, {}), pem = titik(r, 326, 60, {}), pemain = { pos: [pem.x, medan.tinggi(pem.x, pem.z), pem.z], kec: [0, 0, 0], laju: 0, arah: 0, arahLaju: 0, tanah: {}, menumpang: null };
    if (a.fase === 'lift') lift.buang(a.id);
    npc.lain = lain;
    Object.assign(a.g, { rute: r, tampil: true, berhenti: false, berikut: 1e5, diDasar: true });
    Object.assign(a, { r, s: 285, lat: 0, geser: 0, geserMau: 0, amp: 0, ox: 0, oz: 0, bx: o.x, bz: o.z, by: medan.tinggi(o.x, o.z), arah: o.arah, laju: 10, fase: 'turun', mode: 'turun', duduk: null, henti: null, sampai: false, paksa: 0, macet: 0, tampak: true, dekat: true, pilot: null, batas: Infinity, goyah: 0, keadaan: a.ski.keadaan });
    a.ski.taruh(o.x, o.z, o.arah, 10);
    let batas = Infinity;
    for (let f = 0; f < 120; f++) {
      for (const b of npc.daftar) if (b !== a) b.tampak = false;
      npc.langkah(1 / 30, pemain); batas = Math.min(batas, a.batas);
    }
    return batas;
  };
  assert.ok(rem(berjajar(0)) < 9, 'orang yang berdiri di jalurnya tidak dilihat');
  assert.equal(rem(berjajar(19.5)), Infinity);
});

test('Saat permainan dibuka gunung sudah berjalan: tiap lift membawa orang dan ada yang antre', () => {
  for (const benih of [1, 7]) {
    const { npc } = buatPermainan({ medan, benih, orang: 100 }), naik = npc.daftar.filter((a) => a.fase === 'lift');
    for (const { id } of medan.lift) assert.ok(naik.filter((a) => a.duduk.lift === id && a.duduk.fase === 'menumpang').length >= 2, `benih ${benih}: ${id} hampir kosong`);
    assert.ok(naik.some((a) => a.duduk.fase === 'baris' || a.duduk.fase === 'masuk'), `benih ${benih}: tak ada yang antre`);
  }
});
