import assert from 'node:assert/strict';
import test from 'node:test';
import { buatSistemLift } from '../public/js/lift/lift.js';
import { buatMedanUji } from '../public/js/lift/medan-uji.js';
import { PEPAT_STASIUN } from '../public/js/render/properti/resep.js';
import { tataResor } from '../public/js/render/properti/tata.js';
import { TALI_T } from '../public/js/render/properti/wahana.js';
import { qPutar } from '../public/js/fisika/mat.js';

const medan = buatMedanUji();
const LIFT = ['gondola', 'kursi', 'tarik'];

function antrekan(sistem, id, n) {
  const m = sistem.mulutAntre(id);
  for (let i = 0; i < n; i++) sistem.antre(id, `${id}-${i}`, { pos: [m.x + (i % 4) * 1.6 - 2.4, 0, m.z + 2 + Math.floor(i / 4) * 2.2], arah: m.arah });
}
// Menjalankan sampai semua turun; periksa(sistem) dipanggil tiap langkah.
function jalankan(sistem, dt, jumlah, periksa = () => {}) {
  const kejadian = [];
  for (let i = 0; i < 3e5 && kejadian.filter((k) => k.jenis === 'turun').length < jumlah; i++) {
    kejadian.push(...sistem.langkah(dt));
    periksa(sistem);
  }
  return kejadian;
}

for (const id of LIFT) {
  test(`${id}: 14 orang antre, naik di bawah, turun di atas tanpa lompatan posisi`, () => {
    const sistem = buatSistemLift(medan), n = 14, dt = 1 / 30;
    const l = sistem.ambilLift(id), lalu = new Map();
    antrekan(sistem, id, n);
    const kejadian = jalankan(sistem, dt, n, () => {
      const terisi = new Set();
      for (let i = 0; i < n; i++) {
        const nama = `${id}-${i}`, d = sistem.dudukan(nama);
        if (!d) { lalu.delete(nama); continue; }
        for (const v of [...d.pos, ...d.quat, ...d.bokong, ...d.skiPos]) assert.ok(Number.isFinite(v), `${nama} ${d.fase}`);
        const p = lalu.get(nama);
        if (p) {
          const pindah = Math.hypot(d.pos[0] - p[0], d.pos[1] - p[1], d.pos[2] - p[2]);
          assert.ok(pindah < (l.laju + 2.2) * dt, `${nama} melompat ${pindah.toFixed(3)} m pada fase ${d.fase}`);
        }
        lalu.set(nama, [...d.pos]);
        if (d.fase === 'naik' || d.fase === 'menumpang' || d.fase === 'keluar') {
          const kunci = `${d.wahana}/${d.kursi}`;
          assert.ok(!terisi.has(kunci), `dua orang di ${kunci}`);
          terisi.add(kunci);
        }
      }
    });
    const naik = kejadian.filter((k) => k.jenis === 'naik'), turun = kejadian.filter((k) => k.jenis === 'turun');
    assert.equal(naik.length, n);
    assert.equal(new Set(turun.map((k) => k.id)).size, n);
    for (const k of turun) {
      assert.ok(Math.hypot(k.pos[0] - l.data.atas.x, k.pos[2] - l.data.atas.z) < 25, 'turun di dekat stasiun atas');
      assert.ok(Math.abs(k.arah - l.data.atas.arah) < 0.15, 'arah keluar benar');
    }
    assert.ok(kejadian.some((k) => k.jenis === 'menara'));
  });

  test(`${id}: wahana tidak menembus medan dan ruang bebas di bentang cukup`, () => {
    const l = buatSistemLift(medan).ambilLift(id);
    for (let tau = 0; tau < l.periode; tau += 0.2) {
      const s = l.nilai(tau, 0), lat = l.nilai(tau, 1), bebas = l.nilai(tau, 2) - l.tanah(s, lat) - l.J.bawahWahana;
      const pinggir = Math.min(s, l.L - s) - l.pStasiun;
      assert.ok(bebas > (pinggir > 50 ? l.J.ruang - 0.6 : -0.15), `s=${s.toFixed(1)} bebas=${bebas.toFixed(2)}`);
    }
  });

  test(`${id}: percepatan waktu 6x memberi hasil yang sama`, () => {
    const hasil = [1, 6].map((skala) => {
      const sistem = buatSistemLift(medan);
      sistem.skala = skala;
      antrekan(sistem, id, 6);
      return jalankan(sistem, 1 / 60, 6);
    });
    assert.deepEqual(hasil[1], hasil[0]);
  });
}

test('jarak antarwahana tetap dan ayunan tetap kecil', () => {
  const sistem = buatSistemLift(medan, { angin: [6, 2] });
  let maks = 0;
  for (let i = 0; i < 60 * 90; i++) {
    sistem.langkah(1 / 60);
    for (const l of sistem.lift) for (let k = 0; k < l.jumlah; k++) maks = Math.max(maks, Math.abs(l.ayun[k * 6]), Math.abs(l.ayun[k * 6 + 2]));
  }
  assert.ok(maks > 0.01 && maks < 0.35, `ayunan maks ${maks}`);
});

test('pasangan "bersama" duduk di wahana yang sama', () => {
  for (const id of LIFT) {
    const sistem = buatSistemLift(medan), m = sistem.mulutAntre(id);
    antrekan(sistem, id, 5);
    sistem.antre(id, 'pemain', { pos: [m.x, 0, m.z + 9], arah: m.arah });
    sistem.antre(id, 'teman', { pos: [m.x + 2, 0, m.z + 13], arah: m.arah, bersama: 'pemain' });
    const naik = jalankan(sistem, 1 / 60, 7).filter((k) => k.jenis === 'naik');
    const w = (nama) => naik.find((k) => k.id === nama).wahana;
    assert.equal(w('pemain'), w('teman'), id);
  }
});

for (const id of LIFT) {
  test(`${id}: pasangan yang berselang-seling di jalur antre naik semua, selalu sewahana`, () => {
    // Tiap benih memberi susunan jalur lain; yang kedua datang jauh sesudah yang pertama sehingga terselip pasangan lain.
    for (let geser = 0; geser < 6; geser++) {
      const sistem = buatSistemLift(medan), m = sistem.mulutAntre(id), n = 16, masuk = (i, bersama) => sistem.antre(id, i, { pos: [m.x + (i % 4) * 1.6 - 2.4, 0, m.z + 2 + Math.floor(i / 4) * 2.2], arah: m.arah, bersama });
      for (let i = 0; i < geser; i++) sistem.antre(id, `awal-${i}`, { pos: [m.x, 0, m.z], arah: m.arah });
      for (let i = 0; i < n / 2; i++) masuk(i);
      for (let i = 0; i < n / 2; i++) masuk(n / 2 + i, (i * 3 + 5) % (n / 2));
      const naik = jalankan(sistem, 1 / 20, n + geser).filter((k) => k.jenis === 'naik');
      assert.equal(naik.length, n + geser, `geser ${geser}`);
      const wahana = new Map(naik.map((k) => [k.id, k.wahana]));
      for (let i = 0; i < n / 2; i++) assert.equal(wahana.get(n / 2 + i), wahana.get((i * 3 + 5) % (n / 2)), `geser ${geser}, pasangan ${i}`);
    }
  });
}

test('gondola: pandangan perekam ke jendela lapang dan badan tak bersinggungan, di urutan antre mana pun', () => {
  for (const sebelum of [0, 1, 2, 3, 5, 9]) {
    const sistem = buatSistemLift(medan), l = sistem.ambilLift('gondola'), m = sistem.mulutAntre('gondola'), n = 16;
    const asal = (i) => ({ pos: [m.x + (i % 4) * 1.6 - 2.4, 0, m.z + 2 + Math.floor(i / 4) * 2.2], arah: m.arah });
    for (let i = 0; i < n; i++) {
      if (i === sebelum) sistem.antre('gondola', 'pemain', asal(i)); else if (i === sebelum + 1) sistem.antre('gondola', 'perekam', { ...asal(i), bersama: 'pemain' }); else sistem.antre('gondola', `o${i}`, asal(i));
    }
    let diperiksa = 0;
    const kejadian = jalankan(sistem, 1 / 20, n, () => {
      const d = sistem.dudukan('perekam');
      if (d?.fase !== 'menumpang') return;
      const isi = l.isi[d.wahana].filter((id) => id !== null), W = sistem.wahana(l, d.wahana);
      assert.ok(isi.includes('pemain'));
      const O = isi.map((id) => sistem.dudukan(id)).filter((o) => o.fase === 'menumpang').map((o) => [o.pos[0], o.pos[2]]);
      O.forEach((a, i) => O.slice(0, i).forEach((b) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.6, `badan berpotongan (${sebelum} orang di depan)`)));
      // Lembah di belakang wahana dan sisi kirinya terlihat: hanya pemain yang boleh berdiri di antara perekam dan jendela itu.
      const maju = [-Math.sin(W.arah), -Math.cos(W.arah)];
      for (const id of isi) {
        if (id === 'perekam' || id === 'pemain') continue;
        const o = sistem.dudukan(id), x = o.pos[0] - d.pos[0], z = o.pos[2] - d.pos[2];
        if (o.fase === 'menumpang') assert.ok(x * -maju[1] + z * maju[0] > 0.7, `${id} menutupi jendela`);
      }
      diperiksa++;
    });
    assert.ok(diperiksa > 0);
    assert.equal(kejadian.filter((k) => k.jenis === 'turun').length, n);
  }
});

for (const id of LIFT) {
  test(`${id}: orang yang didudukkan di tengah kabel terlihat dan turun seperti yang naik dari bawah`, () => {
    const sistem = buatSistemLift(medan), l = sistem.ambilLift(id), K = l.J.kursi.length;
    sistem.langkah(1);
    let n = 0;
    for (let i = 0; i < l.jumlah; i++) {
      const W = sistem.wahana(l, i), diNaik = W.tau > l.tau.muat && W.tau < l.tau.turun;
      for (let k = 0; k < K; k++) {
        if (!sistem.dudukkan(id, `o${n}`, i, k)) continue;
        assert.ok(diNaik, `wahana ${i} tidak sedang naik`);
        const d = sistem.dudukan(`o${n}`);
        assert.equal(d.fase, 'menumpang'); assert.equal(d.wahana, i); assert.equal(d.kursi, k);
        assert.equal(d.tumpang.jenis, id); assert.equal(d.ski, id === 'gondola' ? 'rak' : 'kaki');
        assert.ok(Math.hypot(d.pos[0] - W.pos[0], d.pos[2] - W.pos[2]) < 12);
        assert.equal(sistem.dudukkan(id, 'lain', i, k), false, 'kursi terisi');
        assert.equal(sistem.dudukkan(id, `o${n}`, i, (k + 1) % K), false, 'sudah di lift');
        n++;
      }
    }
    assert.ok(n >= K * 2, `hanya ${n} orang`);
    assert.equal(sistem.dudukkan(id, 'lain', l.jumlah, 0), false);
    assert.equal(sistem.dudukkan(id, 'lain', 0, K), false);
    antrekan(sistem, id, 6);
    const lalu = new Map(), dt = 1 / 30;
    const kejadian = jalankan(sistem, dt, n + 6, () => {
      for (let i = 0; i < n; i++) {
        const d = sistem.dudukan(`o${i}`), p = lalu.get(i);
        if (d && p) assert.ok(Math.hypot(d.pos[0] - p[0], d.pos[1] - p[1], d.pos[2] - p[2]) < (l.laju + 2.2) * dt, `o${i} melompat pada fase ${d.fase}`);
        if (d) lalu.set(i, [...d.pos]); else lalu.delete(i);
      }
    });
    assert.equal(new Set(kejadian.filter((k) => k.jenis === 'turun').map((k) => k.id)).size, n + 6);
  });
}

test('dudukkan membiarkan tempat di depan lensa perekam kosong', () => {
  const sistem = buatSistemLift(medan), l = sistem.ambilLift('gondola');
  const i = Array.from({ length: l.jumlah }, (_, i) => i).find((i) => sistem.dudukkan('gondola', 'perekam', i, 1));
  assert.deepEqual([0, 2, 3, 4, 5].filter((k) => !sistem.dudukkan('gondola', `o${k}`, i, k)), [0, 2]);
});

test('gondola: enam orang sekabin lewat pintu satu per satu tanpa saling menembus, sebelum pintu menutup', () => {
  for (const sebelum of [0, 1, 2, 4]) {
    const sistem = buatSistemLift(medan), l = sistem.ambilLift('gondola'), m = sistem.mulutAntre('gondola'), dt = 1 / 60, nama = [], lama = new Map(), selesai = new Set();
    for (let i = 0; i < 6; i++) {
      const id = i === sebelum ? 'pemain' : i === sebelum + 1 ? 'perekam' : `o${i}`, baris = -3 - 2 * Math.floor(i / 3), sisi = (i % 3 - 1) * 1.4;
      sistem.antre('gondola', id, { pos: [m.x + l.ux * baris + l.rx * sisi, 0, m.z + l.uz * baris + l.rz * sisi], arah: m.arah, laju: 1, bersama: id === 'perekam' ? 'pemain' : undefined });
      nama.push(id);
    }
    const mulai = sistem.waktu, naik = [];
    for (let i = 0; i < 1000 / dt && selesai.size < 6; i++) {
      for (const e of sistem.langkah(dt)) if (e.jenis === 'turun') selesai.add(e.id); else if (e.jenis === 'naik') naik.push(e);
      const O = nama.map((id) => sistem.dudukan(id));
      if (O.every((o) => !o || o.fase === 'menumpang')) { sistem.langkah(1); continue; }
      O.forEach((a, j) => {
        if (a?.fase === 'naik') assert.equal(sistem.wahana(l, a.wahana).pintu, 1, 'pintu menutup selagi orang lewat');
        for (let k = 0; k < j; k++) { const b = O[k]; if (a && b && !(a.fase === 'menumpang' && b.fase === 'menumpang') && Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]) < 0.4) lama.set(`${nama[k]}+${nama[j]}`, (lama.get(`${nama[k]}+${nama[j]}`) ?? 0) + dt); }
      });
    }
    assert.equal(selesai.size, 6);
    assert.ok(naik.every((e) => e.waktu - mulai < 45), 'tertinggal di bawah');
    for (const [siapa, detik] of lama) assert.ok(detik <= 0.2, `${siapa} berhimpit ${detik.toFixed(2)} detik (${sebelum} orang di depan pemain)`);
  }
});

for (const id of LIFT) {
  test(`${id}: antre sambil masih melaju, orangnya mengerem dan berbelok tanpa sentakan atau bergeser menyamping`, () => {
    for (const putar of [0, Math.PI / 2, Math.PI]) {
      const sistem = buatSistemLift(medan), l = sistem.ambilLift(id), m = sistem.mulutAntre(id), dt = 1 / 60, laju = 7.5;
      sistem.antre(id, 'pemain', { pos: [m.x - 5 * l.ux, 0, m.z - 5 * l.uz], arah: l.arah + putar, laju });
      let lalu = sistem.dudukan('pemain').pos.slice(), v0 = laju;
      for (let i = 0; i < 25 / dt && sistem.fase('pemain') === 'masuk'; i++) {
        sistem.langkah(dt);
        const d = sistem.dudukan('pemain'), dx = d.pos[0] - lalu[0], dz = d.pos[2] - lalu[2], v = Math.hypot(dx, dz) / dt;
        assert.ok(v0 - v < 0.25, `laju turun ${(v0 - v).toFixed(2)} m/s dalam satu tick`);
        if (v > 1) assert.ok((dx * -Math.sin(d.arah) + dz * -Math.cos(d.arah)) / (v * dt) > 0.8, `bergeser serong pada ${v.toFixed(1)} m/s`);
        lalu = d.pos.slice(); v0 = v;
      }
      assert.equal(sistem.fase('pemain'), 'baris');
    }
  });
}

test('T-bar dilepas di tengah jalan; kursi dan antrean yang sudah jalan menolak', () => {
  const sistem = buatSistemLift(medan);
  antrekan(sistem, 'tarik', 2);
  antrekan(sistem, 'kursi', 1);
  for (let i = 0; i < 60 * 60; i++) sistem.langkah(1 / 60);
  assert.equal(sistem.fase('kursi-0'), 'menumpang');
  assert.equal(sistem.lepas('kursi-0'), null);
  const k = sistem.lepas('tarik-0');
  assert.ok(k.kecepatan > 2.5);
  assert.equal(sistem.dudukan('tarik-0'), null);
  assert.equal(sistem.fase('tarik-1'), 'menumpang');
  assert.equal(sistem.batal('tarik-1'), false);
});

test('batal keluar dari antrean dan antrean maju', () => {
  const sistem = buatSistemLift(medan);
  antrekan(sistem, 'kursi', 1);
  assert.equal(sistem.antre('kursi', 'kursi-0', { pos: [0, 0, 0] }), false);
  assert.equal(sistem.batal('kursi-0'), true);
  assert.equal(sistem.dudukan('kursi-0'), null);
});

test('buang mengeluarkan orang di fase apa pun dan ia bisa langsung antre lagi', () => {
  const FASE = {
    gondola: ['masuk', 'baris', 'maju', 'naik', 'menumpang', 'keluar', 'jalan', 'pasang'],
    kursi: ['masuk', 'baris', 'maju', 'naik', 'menumpang', 'luncur'],
    tarik: ['masuk', 'baris', 'maju', 'naik', 'menumpang', 'luncur'],
  };
  for (const id of LIFT) for (const fase of FASE[id]) {
    const sistem = buatSistemLift(medan), m = sistem.mulutAntre(id), dari = { pos: [m.x, 0, m.z], arah: m.arah };
    sistem.antre(id, 'a', dari); sistem.antre(id, 'b', dari);
    for (let i = 0; i < 6000 && sistem.fase('a') !== fase; i++) sistem.langkah(0.05);
    assert.equal(sistem.fase('a'), fase, `${id} sampai ke fase ${fase}`);
    assert.equal(sistem.buang('a'), true);
    assert.equal(sistem.buang('a'), false);
    assert.equal(sistem.fase('a'), null);
    const l = sistem.ambilLift(id);
    assert.ok(!l.isi.flat().includes('a') && !l.baris.flat().some((p) => p.id === 'a'));
    assert.ok(sistem.antre(id, 'a', dari));
    for (let i = 0; i < 60; i++) assert.ok(sistem.langkah(0.1).every((k) => k.jenis !== 'turun' || k.id !== 'a'));
    assert.ok(sistem.fase('a'));
  }
});

test('tepi jalur: jaring menerus, benda di luar jalur dan tidak bertumpuk', () => {
  // Lereng ke +Z dengan tebing di sisi kanan jalur (x < -20) yang aman hanya di celah 15 m sekitar z = 0.
  const garis = Array.from({ length: 201 }, (_, i) => [0, -500 + i * 5]);
  const m = {
    tinggi: (x, z) => -0.25 * z - (x < -20 && Math.abs(z) > 7.5 ? Math.min(12, (-20 - x) * 1.5) : 0),
    tepiGiling: (x) => 18 - Math.abs(x),
    jalur: [{ id: 3, nama: 'Uji', tingkat: 'biru', garis, lebar: garis.map(() => 36) }],
  };
  const data = tataResor(m, { lift: [] }), jaring = data.filter((o) => o.jenis === 'jaring');
  const kanan = jaring.filter((o) => o.garis.length > 40 && o.garis[0][0] < 0).sort((a, b) => a.garis[0][1] - b.garis[0][1]);
  assert.ok(kanan.length >= 3);
  for (const { garis: g } of jaring) for (let i = 1; i < g.length; i++) assert.ok(Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]) < 3);
  for (let i = 1; i < kanan.length; i++) assert.deepEqual(kanan[i].garis[0], kanan[i - 1].garis.at(-1), 'bentangan berikutnya menyambung di tiang yang sama');
  const benda = data.filter((o) => o.jenis !== 'jaring' && o.jenis !== 'patok');
  assert.ok(benda.length >= 8 && new Set(benda.map((o) => o.jenis)).size >= 4);
  benda.forEach((a, i) => {
    assert.ok(Math.abs(a.x) > 18, `${a.jenis} berdiri di jalur`);
    for (const b of benda.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.8, `${a.jenis} bertumpuk dengan ${b.jenis}`);
  });
});

test('rambu tidak berdiri di lintasan lift tarik', () => {
  const sistem = buatSistemLift(medan), l = sistem.ambilLift('tarik');
  const rambu = [[60, 2.2], [120, -1], [200, 0], [150, 9]].map(([s, lat]) => ({ jenis: 'papan', jalur: 1, x: l.x(s, lat), z: l.z(s, lat), arah: 0 }));
  const lat = tataResor({ ...medan, jalur: [], rambu }, sistem).filter((o) => o.jenis === 'papan' && o.baris[0].jalur === 1)
    .map((o) => (o.x - l.data.bawah.x) * l.rx + (o.z - l.data.bawah.z) * l.rz);
  assert.deepEqual(lat.map((v) => +v.toFixed(3)), [5.4, -5.4, 5.4, 9]);
});

// Pagar tali dan dinding kaca balai: [lat, s depan, s ujung mulut].
const PAGAR = { kursi: [[0.7, -5.5, -14.3], [5.1, -5.5, -14.3]], gondola: [[4.8, -0.2, -6.8], [8.1, -0.2, -6.8], [8.7, 20, -8.2]], tarik: [[-0.5, -4.5, -13.3], [3.9, -4.5, -13.3]] };
for (const id of LIFT) {
  test(`${id}: yang antre dari samping balai masuk lewat mulut antrean, tidak menembus pagar atau dinding`, () => {
    for (const laju of [0, 6]) for (let a = -10; a <= 10; a += 2.5) for (let b = -10; b <= 10; b += 2.5) {
      if (Math.hypot(a, b) > 10) continue;
      const sistem = buatSistemLift(medan), l = sistem.ambilLift(id), m = sistem.mulutAntre(id), { bawah } = l.data;
      const letak = ([x, , z]) => [(x - bawah.x) * l.ux + (z - bawah.z) * l.uz, (x - bawah.x) * l.rx + (z - bawah.z) * l.rz];
      const mulai = [m.x + a * l.rx + b * l.ux, 0, m.z + a * l.rz + b * l.uz];
      let lalu = letak(mulai);
      if (PAGAR[id].some(([g, s0, s1]) => Math.abs(lalu[1] - g) < 0.3 && lalu[0] < s0 + 0.3 && lalu[0] > s1 - 0.3)) continue; // di dalam pagar
      const awal = lalu;
      sistem.antre(id, 'x', { pos: mulai, arah: l.arah + a + b, laju });
      for (let i = 0; i < 30 * 30 && sistem.fase('x') === 'masuk'; i++) {
        sistem.langkah(1 / 30);
        const kini = letak(sistem.dudukan('x').pos);
        for (const [g, s0, s1] of PAGAR[id]) assert.ok((lalu[1] - g) * (kini[1] - g) > 0 || kini[0] > s0 || kini[0] < s1, `dari s ${awal[0].toFixed(1)} lat ${awal[1].toFixed(1)}, laju ${laju}: menembus pagar ${g} di s ${kini[0].toFixed(1)}`);
        lalu = kini;
      }
      assert.equal(sistem.fase('x'), 'baris', `dari s ${awal[0].toFixed(1)} lat ${awal[1].toFixed(1)}: tak sampai`);
    }
  });
}

// [lift, kotak padat yang bisa dilewati orang yang masuk, s awal]
for (const [id, kotak, dari, sampai] of [['tarik', PEPAT_STASIUN.tarik[0], -9, 6], ['gondola', PEPAT_STASIUN.gondola[0].slice(2, 3), -11.6, 0.4]]) test(`${id}: yang masuk antrean memutari benda padat stasiun, tidak menembusnya`, () => {
  // Sisi luar kotak ke pusat badan; negatif di dalam kotak.
  const sela = ([s, lat]) => Math.min(...kotak.map(([dx, dz, hw, hd]) => Math.max(Math.abs(lat - dx) - hw, Math.abs(-s - dz) - hd)));
  const sistem = buatSistemLift(medan), l = sistem.ambilLift(id), { bawah } = l.data;
  for (const laju of [0, 3, 8]) for (let s = dari; s <= sampai; s += 1.5) for (let lat = -3; lat <= 8; lat += 1) for (const putar of [0, Math.PI, 2.4, -2.4]) {
    const awal = `dari s ${s} lat ${lat}, laju ${laju}, putar ${putar.toFixed(1)}`;
    if (sela([s, lat]) < 0.35 || PAGAR[id].some(([g, s0, s1]) => Math.abs(lat - g) < 0.3 && s < s0 + 0.3 && s > s1 - 0.3)) continue;
    sistem.antre(id, 'x', { pos: [l.x(s, lat), 0, l.z(s, lat)], arah: l.arah + putar, laju });
    for (let i = 0; i < 30 * 30 && sistem.fase('x') === 'masuk'; i++) {
      sistem.langkah(1 / 30);
      const [x, , z] = sistem.dudukan('x').pos, kini = [(x - bawah.x) * l.ux + (z - bawah.z) * l.uz, (x - bawah.x) * l.rx + (z - bawah.z) * l.rz];
      assert.ok(sela(kini) > 0.2, `${awal}: ${sela(kini).toFixed(2)} m dari kotak di s ${kini[0].toFixed(1)} lat ${kini[1].toFixed(1)}, fase ${sistem.fase('x')}`);
    }
    assert.equal(sistem.fase('x'), 'baris', `${awal}: tak sampai`);
    sistem.buang('x');
  }
});

for (const id of LIFT) test(`${id}: rombongan yang datang bersama ke antrean tidak menyatu dan tidak macet`, () => {
  const sistem = buatSistemLift(medan), l = sistem.ambilLift(id), m = sistem.mulutAntre(id), dt = 1 / 60;
  let benih = 7;
  const acak = () => (benih = (benih * 16807) % 2147483647) / 2147483647;
  for (let u = 0; u < 200; u++) {
    const orang = [], arah = l.arah + (acak() - 0.5) * 2, n = 1 + Math.floor(acak() * 3);
    const datang = (nama, s, lat, opsi) => { orang.push(nama); sistem.antre(id, nama, { pos: [m.x + s * l.ux + lat * l.rx, 0, m.z + s * l.uz + lat * l.rz], ...opsi }); };
    const isi = [[-3, 0], [-8, 1.5]];
    while (isi.length < n + 2) {
      const a = acak() * 2 * Math.PI, r = 1 + acak() * 4, letak = [r * Math.sin(a), r * Math.cos(a)];
      if (isi.every((q) => Math.hypot(q[0] - letak[0], q[1] - letak[1]) > 0.5)) datang(`${u}-${isi.push(letak)}`, ...letak, { arah, laju: acak() * 3 });
    }
    datang('pemain', -3, 0, { arah: l.arah, laju: 3 });
    datang('perekam', -8, 1.5, { arah: l.arah, laju: 3, bersama: 'pemain' });
    const rapat = new Map();
    for (let i = 0; i < 60 * 40 && orang.some((o) => sistem.fase(o) === 'masuk'); i++) {
      sistem.langkah(dt);
      const D = orang.map((o) => sistem.dudukan(o));
      for (let a = 0; a < D.length; a++) for (let b = a + 1; b < D.length; b++) if (D[a] && D[b] && (D[a].fase === 'masuk' || D[b].fase === 'masuk') && Math.hypot(D[a].pos[0] - D[b].pos[0], D[a].pos[2] - D[b].pos[2]) < 0.35) {
        const k = `${orang[a]} dan ${orang[b]}`, lama = (rapat.get(k) ?? 0) + dt;
        rapat.set(k, lama);
        assert.ok(lama <= 0.5, `rombongan ${u}: ${k} menyatu lebih dari 0,5 dtk`);
      }
    }
    for (const o of orang) { assert.notEqual(sistem.fase(o), 'masuk', `rombongan ${u}: ${o} macet`); sistem.buang(o); }
  }
});

test('T-bar: batang segaris dengan talinya di belakang pinggul, juga di tanjakan dan saat dilepas', () => {
  const sistem = buatSistemLift(medan), l = sistem.ambilLift('tarik'), m = sistem.mulutAntre('tarik');
  sistem.antre('tarik', 'x', { pos: [m.x, 0, m.z], arah: m.arah });
  const sudut = (a, b) => (Math.acos(Math.min(1, a.reduce((n, v, c) => n + v * b[c], 0) / (Math.hypot(...a) * Math.hypot(...b)))) * 180) / Math.PI;
  let batangLalu = null, palangLalu = null, i = -1, tarikan = 0;
  for (let n = 0; n < 18000 && (i < 0 || sistem.fase('x')); n++) {
    sistem.langkah(1 / 60);
    const d = sistem.dudukan('x');
    if (d?.wahana >= 0) i = d.wahana;
    if (i < 0) continue;
    const w = sistem.wahana(l, i), batang = qPutar([0, 0, 0], w.batang.quat, [0, 1, 0]), palang = qPutar([0, 0, 0], w.batang.quat, [1, 0, 0]);
    if (d?.fase === 'menumpang') {
      const kotak = qPutar([0, 0, 0], w.quat, [0, TALI_T, 0]), tegak = qPutar([0, 0, 0], d.quat, [0, 1, 0]), h = (w.batang.pos[1] - d.pos[1]) / tegak[1];
      const miring = sudut(batang, kotak.map((v, c) => v + w.pos[c] - w.batang.pos[c]));
      assert.ok(miring < 1, `batang menyimpang ${miring.toFixed(0)} derajat dari talinya`);
      const jarak = (d.pos[0] + tegak[0] * h - w.batang.pos[0]) * l.ux + (d.pos[2] + tegak[2] * h - w.batang.pos[2]) * l.uz;
      assert.ok(jarak > 0.12 && jarak < 0.22, `batang ${jarak.toFixed(2)} m di belakang sumbu badan`);
      tarikan++;
    }
    if (batangLalu) assert.ok(sudut(batang, batangLalu) < 10, `batang berputar ${sudut(batang, batangLalu).toFixed(0)} derajat dalam satu frame, fase ${d?.fase}`);
    if (palangLalu) assert.ok(sudut(palang, palangLalu) < 5, `palang berputar ${sudut(palang, palangLalu).toFixed(0)} derajat dalam satu langkah, fase ${d?.fase}`);
    batangLalu = batang; palangLalu = palang;
  }
  assert.ok(tarikan > 1000);
});

test('T-bar: kotak pegas tidak melompat saat batang dilepas di puncak atau di tengah jalan, juga saat dipercepat 8x', () => {
  const putar = (a, b) => (2 * Math.acos(Math.min(1, Math.abs(a.reduce((n, v, c) => n + v * b[c], 0)))) * 180) / Math.PI;
  for (const skala of [1, 8]) for (const lepasPada of [Infinity, 60]) {
    const sistem = buatSistemLift(medan), l = sistem.ambilLift('tarik'), m = sistem.mulutAntre('tarik'), awal = `skala ${skala}, lepas ${lepasPada}`;
    sistem.skala = skala;
    sistem.antre('tarik', 'x', { pos: [m.x, 0, m.z], arah: m.arah });
    let lalu = null, i = -1, lepas = 0;
    // Dari naik sampai satu putaran penuh sesudah batangnya dilepas.
    for (let n = 0; n < 60 * 3000 && !(lepas && sistem.waktu > lepas + l.periode); n++) {
      sistem.langkah(1 / 60);
      const d = sistem.dudukan('x');
      if (d?.wahana >= 0) i = d.wahana;
      if (i < 0) continue;
      const w = sistem.wahana(l, i), quat = [...w.quat];
      if (d?.fase === 'menumpang' && w.s > lepasPada) sistem.lepas('x');
      if (!lepas && l.isi[i].every((x) => x === null)) lepas = sistem.waktu;
      if (lalu) assert.ok(putar(quat, lalu) < (skala === 8 ? 20 : 5), `${awal}: kotak berputar ${putar(quat, lalu).toFixed(1)} derajat dalam satu bingkai, s ${w.s.toFixed(0)}`);
      lalu = quat;
    }
    assert.ok(lepas > 0 && sistem.waktu > lepas + l.periode, `${awal}: tak pernah dilepas`);
  }
});

test('gondola: pemain dan perekam dari luar dinding samping memutar ke mulut antrean tanpa terpisah', () => {
  for (const [s, lat, ds, dl] of [[-4, 11, 3, 1], [-1, 10.5, -2.5, 1], [-8, 12, 0, 3]]) {
    const sistem = buatSistemLift(medan), l = sistem.ambilLift('gondola'), { bawah } = l.data, dt = 1 / 30;
    const letak = (id) => { const { pos: [x, , z] } = sistem.dudukan(id); return [(x - bawah.x) * l.ux + (z - bawah.z) * l.uz, (x - bawah.x) * l.rx + (z - bawah.z) * l.rz]; };
    sistem.antre('gondola', 'pemain', { pos: [l.x(s, lat), 0, l.z(s, lat)], arah: l.arah + Math.PI, laju: 1.5 });
    sistem.antre('gondola', 'perekam', { pos: [l.x(s + ds, lat + dl), 0, l.z(s + ds, lat + dl)], arah: l.arah + Math.PI, laju: 1.5, bersama: 'pemain' });
    const lalu = { pemain: letak('pemain'), perekam: letak('perekam') }, sampai = {};
    for (let i = 0; i < 25 / dt && !(sampai.pemain && sampai.perekam); i++) {
      sistem.langkah(dt);
      for (const id of ['pemain', 'perekam']) {
        const kini = letak(id);
        for (const [g, s0, s1] of PAGAR.gondola) assert.ok((lalu[id][1] - g) * (kini[1] - g) > 0 || kini[0] > s0 || kini[0] < s1, `${id} menembus dinding ${g} di s ${kini[0].toFixed(1)}`);
        lalu[id] = kini;
        if (sistem.fase(id) === 'baris') sampai[id] ??= i * dt;
      }
      const pisah = Math.hypot(lalu.pemain[0] - lalu.perekam[0], lalu.pemain[1] - lalu.perekam[1]);
      assert.ok(pisah < 4, `terpisah ${pisah.toFixed(1)} m`);
    }
    assert.ok(sampai.pemain && sampai.perekam, 'macet sebelum antre');
    assert.ok(Math.abs(sampai.pemain - sampai.perekam) < 3, 'yang satu lama menunggu');
  }
});
