import assert from 'node:assert/strict';
import test from 'node:test';
import { Texture } from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { muatMedan } from '../public/js/dunia/medan.js';
import { qBalik, qPutar } from '../public/js/fisika/mat.js';
import { IDX, PERGELANGAN, posisiSendi } from '../public/js/gerak/rangka.js';
import { pilihLOD } from '../public/js/inti/kawan.js';
import { H, buatPermainan } from '../public/js/inti/permainan.js';
import { buatSenggol } from '../public/js/inti/senggol.js';
import { buatSkala } from '../public/js/inti/skala.js';
import { RINGAN, bagiWaktu, buatTempo, gantiFoto } from '../public/js/inti/tempo.js';
import { arahkanKamera, buatMasukan } from '../public/js/masukan/masukan.js';
import { uniformBersama } from '../public/js/render/bersama.js';
import { buatCuaca, KONDISI } from '../public/js/render/cuaca.js';
import * as pohon from '../public/js/render/pohon.js';
import { PEPAT_STASIUN } from '../public/js/render/properti/resep.js';
import { bunyiLift } from '../public/js/suara/parameter.js';

const medan = await muatMedan();
const DT = 1 / 30;
const DIAM = { belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null };
const id = (nama) => medan.jalur.find((j) => j.nama === nama).id;
const majuTerus = (p) => p.langkah(H, { ...DIAM, [p.ski.keadaan.laju < 3.5 ? 'dorong' : 'tekuk']: 1 }); // tombol maju ditahan

test('tiga putaran turun lalu naik lewat ketiga lift, tanpa lompatan tempat', { timeout: 300_000 }, () => {
  const p = buatPermainan({ medan, orang: 0 });
  // Jalur pertama tiap putaran berakhir di lift berbeda.
  const urutan = [], lift = new Set();
  let mulai = medan.jalur.find((j) => p.rute.liftDiBawah(j.id) === 'tarik').id;
  for (let i = 0; i < 3; i++) {
    urutan.push(mulai);
    const l = p.rute.liftDiBawah(mulai);
    mulai = p.rute.jalurDariLift(l).find((j) => !lift.has(p.rute.liftDiBawah(j)) && p.rute.liftDiBawah(j) !== l) ?? p.rute.jalurDariLift(l)[0];
    lift.add(l);
  }
  assert.equal(lift.size, 3, `urutan ${urutan} memakai ${[...lift]}`);
  p.taruhDiJalur(urutan[0], 0);
  p.jalankanOtomatis(urutan);
  p.percepat = true;
  const naik = [], turun = [];
  let lalu = null, kamLalu = null;
  for (let i = 0; i < 1800 / DT && p.otomatis.ke < 3; i++) {
    p.langkah(DT);
    const { pos, laju, jatuh } = p.pemain.keadaan, kali = p.kaliWaktu;
    assert.ok([...pos, ...p.kamera.pos, ...p.kamera.quat].every(Number.isFinite), `angka rusak di ${p.waktu.toFixed(1)} s`);
    if (lalu) {
      const d = Math.hypot(pos[0] - lalu[0], pos[1] - lalu[1], pos[2] - lalu[2]);
      assert.ok(d <= Math.max(laju, 6) * DT * kali * 1.3 + (jatuh ? 1 : 0.35), `pemain melompat ${d.toFixed(2)} m di ${p.waktu.toFixed(1)} s (${p.otomatis.tahap}, ${p.faseLift})`);
      const dk = Math.hypot(...p.kamera.pos.map((v, c) => v - kamLalu[c]));
      assert.ok(p.kamera.potong || dk < 40 * DT * kali + 0.5, `kamera melompat ${dk.toFixed(2)} m tanpa potongan di ${p.waktu.toFixed(1)} s`);
    }
    lalu = [...pos]; kamLalu = [...p.kamera.pos];
    for (const e of p.kejadian) if (e.oleh === 'lift' && e.id === 'pemain') { if (e.jenis === 'naik') naik.push(e.lift ?? p.naik); if (e.jenis === 'turun') turun.push(e.lift); }
  }
  assert.equal(p.otomatis.ke, 3, `berhenti di putaran ${p.otomatis.ke}, tahap ${p.otomatis.tahap}, waktu ${p.waktu.toFixed(0)} s`);
  assert.deepEqual(new Set(turun), new Set(medan.lift.map((l) => l.id)));
  assert.equal(naik.length, 3);
});

test('memindahkan pemain dari kursi ke jalur lain bekerja di fase mana pun', () => {
  const p = buatPermainan({ medan, orang: 0 });
  for (const tunggu of [0.2, 6, 40]) {
    const m = p.lift.mulutAntre('kursi');
    p.taruh(m.x, m.z, m.arah, 1);
    assert.ok(p.antre('kursi'));
    for (let t = 0; t < tunggu; t += DT) p.langkah(DT);
    p.taruhDiJalur(id('Arunika'), 0.4, { laju: 8 });
    for (let t = 0; t < 2; t += DT) p.langkah(DT);
    assert.equal(p.naik, null);
    assert.equal(p.ski.keadaan.menumpang, null);
    assert.ok(p.kam.jarakPemain < 14, `perekam tertinggal ${p.kam.jarakPemain.toFixed(1)} m`);
    assert.equal(p.lift.dudukan('pemain'), null);
  }
});

test('pemain otomatis memutari bangunan panjang di depan mulut antrean', () => {
  for (const j of medan.jalur.filter((q) => ['Embun', 'Arunika', 'Cemara'].includes(q.nama))) {
    const p = buatPermainan({ medan, orang: 0 }), m = p.lift.mulutAntre(p.rute.liftDiBawah(j.id));
    p.taruhDiJalur(j.id, 0.97, { laju: 6 });
    p.jalankanOtomatis([j.id]);
    // Dinding 32 m melintang di tengah garis lurus dari pemain ke mulut antrean.
    const { pos } = p.ski.keadaan, arah = Math.atan2(-(m.x - pos[0]), -(m.z - pos[2])), t = Math.max(0.5, 1 - 14 / Math.hypot(m.x - pos[0], m.z - pos[2]));
    p.rintangan.tambah({ x: pos[0] + (m.x - pos[0]) * t, z: pos[2] + (m.z - pos[2]) * t, arah, hw: 16, hd: 0.3, jenis: 'stasiun', tinggi: 6 });
    let keras = 0;
    for (let w = 0; w < 90 && !p.naik; w += DT) { p.langkah(DT); for (const e of p.kejadian) if (e.jenis === 'tabrak') keras = Math.max(keras, e.keras); }
    assert.ok(p.naik, `${j.nama} berhenti di ${pos.map((v) => v.toFixed(0))}, mulut ${m.x.toFixed(0)}, ${m.z.toFixed(0)}`);
    assert.ok(keras < 3, `${j.nama} menabrak ${keras.toFixed(1)} m/dtk`);
  }
});

test('waktu frame tidak tetap memberi lintasan yang sama dengan langkah tetap', () => {
  const jalan = (dts) => {
    const p = buatPermainan({ medan, orang: 0 });
    p.taruhDiJalur(id('Arunika'), 0.3, { laju: 9 });
    const n = Math.round(6 / DT);
    let t = 0;
    for (let i = 0; t < n * DT - 1e-9; i++) { const dt = Math.min(dts[i % dts.length], n * DT - t); p.langkah(dt); t += dt; }
    return p.ski.keadaan.pos;
  };
  const a = jalan([DT]), b = jalan([1 / 144, 1 / 90, 1 / 37, 1 / 60]);
  assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.4, `${a} lawan ${b}`);
});

test('balapan: hitungan, lawan, dan batal saat pemain pindah', () => {
  const p = buatPermainan({ medan, orang: 0 });
  p.mulaiBalapan('naga');
  assert.equal(p.lawan.length, 4);
  let mulai = false;
  for (let t = 0; t < 20; t += DT) { p.langkah(DT); mulai ||= p.kejadian.some((e) => e.oleh === 'balap' && e.jenis === 'mulai'); }
  assert.ok(mulai);
  assert.ok(p.lawan.every((l) => l.badan.keadaan.laju > 3), p.lawan.map((l) => l.badan.keadaan.laju));
  p.taruhDiJalur(id('Embun'), 0.2);
  assert.equal(p.balap.aktif, null);
  assert.equal(p.lawan.length, 0);
});

test('pindah tepat sesudah turun dari lift: kamera ikut, tidak tertinggal di stasiun', () => {
  for (const l of medan.lift) {
    const p = buatPermainan({ medan, orang: 0 }), m = p.lift.mulutAntre(l.id);
    p.taruh(m.x, m.z, m.arah, 1);
    assert.ok(p.antre(l.id));
    p.percepat = true;
    for (let t = 0; t < 900 && p.naik; t += DT) p.langkah(DT);
    for (let t = 0; t < 1; t += DT) p.langkah(DT);
    p.mulaiBalapan('slalom');
    for (let t = 0; t < 2; t += DT) {
      p.langkah(DT);
      const d = Math.hypot(...p.kamera.pos.map((v, c) => v - p.ski.keadaan.pos[c]));
      assert.ok(d < 14, `${l.id}: kamera ${d.toFixed(0)} m dari pemain, ${t.toFixed(1)} s sesudah pindah`);
    }
  }
});

const laju3 = (v) => Math.hypot(...v);

// Berdiri di mulut antrean lift itu lalu masuk antrean; lain = orang lain yang sudah antre.
function masukAntrean(p, l, { lain = 0, jarak = 4, laju = 1 } = {}) {
  const m = p.lift.mulutAntre(l.id);
  for (let i = 0; i < lain; i++) p.lift.antre(l.id, `n${i}`, { pos: [m.x + (i % 3) * 1.6 - 1.6, 0, m.z + Math.floor(i / 3) * 2], arah: l.arah });
  p.taruh(m.x - jarak * l.ux, m.z - jarak * l.uz, l.arah, laju);
  for (let i = 0; i < 20; i++) p.langkah(H, DIAM);
  assert.ok(p.antre(l.id), `${l.jenis}: tidak bisa antre`);
}

test('waktu lift baru dipercepat sesudah perekam ikut duduk, dan tidak tertahan oleh perekam yang tertinggal', { timeout: 300_000 }, () => {
  for (const jenis of ['gondola', 'kursi', 'tarik']) for (const lain of [0, 1, 3, 6]) for (const tertinggal of [null, 'hilang', 'antre lagi']) {
    if (tertinggal && lain) continue;
    const p = buatPermainan({ medan, orang: 0 }), l = p.lift.lift.find((q) => q.jenis === jenis), ket = `${jenis}, ${lain} orang lain, perekam ${tertinggal ?? 'ikut'}`;
    masukAntrean(p, l, { lain });
    p.percepat = true;
    let duduk = 0, cepat = 0;
    for (let i = 0; i < 120 / H && cepat < 5; i++) {
      if (tertinggal && !duduk && p.faseLift === 'menumpang') {
        p.lift.buang('perekam');
        const m = p.lift.mulutAntre(l.id);
        if (tertinggal === 'antre lagi') assert.ok(p.lift.antre(l.id, 'perekam', { pos: [m.x, 0, m.z], arah: l.arah }));
      }
      p.langkah(H, DIAM);
      if (p.faseLift === 'menumpang') duduk += H;
      if (p.kaliWaktu === 8) {
        cepat++;
        if (!tertinggal) assert.equal(p.lift.dudukan('perekam').fase, 'menumpang', ket);
      }
      assert.ok(duduk < 8, `${ket}: ${duduk.toFixed(1)} detik duduk tanpa dipercepat`);
    }
    assert.equal(cepat, 5, ket);
  }
});

test('tombol maju mempercepat antrean 3 kali, kembali biasa dari gerbang sampai menumpang', () => {
  for (const jenis of ['gondola', 'kursi', 'tarik']) {
    const lama = [false, true].map((percepat) => {
      const p = buatPermainan({ medan, orang: 0 }), l = p.lift.lift.find((q) => q.jenis === jenis), kali = {};
      masukAntrean(p, l, { lain: 12 });
      p.percepat = percepat;
      let i = 0;
      for (; p.lift.fase('pemain') !== 'menumpang'; i++) {
        assert.ok(i < 300 / H);
        const fase = p.lift.fase('pemain');
        p.langkah(H, DIAM);
        (kali[fase] ??= new Set()).add(p.kaliWaktu);
      }
      const antre = percepat ? [3] : [1];
      assert.deepEqual(Object.fromEntries(Object.entries(kali).map(([f, s]) => [f, [...s]])), { masuk: antre, baris: antre, maju: [1], naik: [1] }, jenis);
      return i * H;
    });
    assert.ok(lama[1] < 0.6 * lama[0], `${jenis}: ${lama.map((v) => v.toFixed(1))} detik`);
  }
});

test('tombol maju mempercepat 3 kali sejak gondola hendak tiba sampai kendali kembali; lepas dari kursi dan tarik tetap biasa', { timeout: 300_000 }, () => {
  for (const jenis of ['gondola', 'kursi', 'tarik']) {
    const p = buatPermainan({ medan, orang: 0 }), l = p.lift.lift.find((q) => q.jenis === jenis), kali = {}, urut = [];
    masukAntrean(p, l);
    p.percepat = true;
    let lama = 0;
    for (let i = 0; p.naik; i++) {
      assert.ok(i < 300 / H);
      const fase = p.lift.fase('pemain');
      p.langkah(H, DIAM);
      if (fase === 'menumpang') { if (urut.at(-1) !== p.kaliWaktu) urut.push(p.kaliWaktu); } else if (urut.length) { (kali[fase] ??= new Set()).add(p.kaliWaktu); lama += H; }
    }
    assert.deepEqual(urut.slice(-2), [8, 3], `${jenis}: dari 8 kali turun ke 3 kali sebelum tiba`);
    assert.deepEqual(Object.fromEntries(Object.entries(kali).map(([f, s]) => [f, [...s]])), jenis === 'gondola' ? { keluar: [3], jalan: [3], pasang: [3] } : { luncur: [1] }, jenis);
    assert.ok(lama < 8, `${jenis}: kendali kembali ${lama.toFixed(1)} detik sesudah tiba`);
  }
});

test('ski perekam tidak melompat saat dilepas, dijinjing, ditaruh di rak gondola, dan dipasang lagi', () => {
  const p = buatPermainan({ medan, orang: 0 }), l = p.lift.lift.find((q) => q.jenis === 'gondola');
  masukAntrean(p, l);
  let lalu = null, fase = '';
  const dilalui = new Set();
  for (let i = 0; p.lift.fase('perekam'); i++) {
    assert.ok(i < 400 / H);
    p.percepat = p.faseLift === 'menumpang' && p.lift.fase('perekam') === 'menumpang';
    p.langkah(H, DIAM);
    const { ski, pinggul } = p.teman.pose, kini = ['ki', 'ka'].map((n) => ski[n].pos.map((v, c) => v - pinggul[c]));
    fase = p.lift.dudukan('perekam')?.ski ?? fase; dilalui.add(fase);
    if (lalu && p.kaliWaktu === 1) kini.forEach((a, s) => assert.ok(Math.hypot(...a.map((v, c) => v - lalu[s][c])) < 0.25, `detik ${(i * H).toFixed(2)}, ${fase}: ${lalu[s]} -> ${a}`));
    lalu = kini;
  }
  assert.deepEqual([...dilalui], ['kaki', 'tangan', 'rak']);
});

test('pemain maju serata biasa di bingkai lepas dari kursi dan tarik, juga saat T-bar dilepas sendiri', () => {
  for (const jenis of ['kursi', 'tarik', 'sendiri']) for (const hz of [30, 60, 144]) for (const cepat of jenis === 'sendiri' ? [false] : [false, true]) {
    const p = buatPermainan({ medan, orang: 0 }), l = p.lift.lift.find((q) => q.jenis === (jenis === 'kursi' ? jenis : 'tarik')), jarak = [];
    masukAntrean(p, l);
    while (p.faseLift !== 'menumpang') p.langkah(1 / 30, DIAM);
    p.percepat = true;
    while (p.faseLift === 'menumpang' && (p.lift.dudukan('pemain').pos[0] - l.data.bawah.x) * l.ux + (p.lift.dudukan('pemain').pos[2] - l.data.bawah.z) * l.uz < l.L - 60) p.langkah(1 / 30, DIAM);
    p.percepat = cepat;
    let lepas = -1;
    for (let i = 0; lepas < 0 || i < lepas + 6; i++) {
      assert.ok(i < 200 * hz);
      if (jenis === 'sendiri' && i === 10) p.tinggalkanAntre();
      const [x, , z] = p.pemain.keadaan.pos;
      p.langkah(1 / hz, DIAM);
      jarak.push(Math.hypot(p.pemain.keadaan.pos[0] - x, p.pemain.keadaan.pos[2] - z) * hz);
      if (lepas < 0 && !p.naik) lepas = i;
    }
    for (let i = lepas - 1; i < lepas + 5; i++) assert.ok(Math.abs(jarak[i + 1] / jarak[i] - 1) < 0.1, `${jenis} ${hz} Hz ${cepat ? 'dipercepat' : ''}: ${jarak.slice(lepas - 2).map((v) => v.toFixed(2))} m/dtk`);
  }
});

test('turun dari T-bar dengan tombol maju ditahan: kendali kembali menghadap turun, lalu meluncur di jalur Taman', () => {
  const p = buatPermainan({ medan, orang: 0 }), l = p.lift.ambilLift('tarik'), k = p.ski.keadaan, { garis, lebar } = p.rute.jalur(id('Taman')), tempat = new Set();
  for (const cacah of [0, 1]) {
    l.cacah = cacah; // menentukan jalur antre, jadi juga tempat di batangnya
    masukAntrean(p, l);
    while (p.faseLift !== 'menumpang') majuTerus(p);
    const { kursi } = p.lift.dudukan('pemain'), awal = `tempat ${kursi}`;
    tempat.add(kursi);
    p.percepat = true;
    while (p.faseLift === 'menumpang') majuTerus(p);
    let lama = 0;
    for (; p.naik; lama += H) majuTerus(p);
    assert.ok(lama <= 5, `${awal}: kendali kembali ${lama.toFixed(1)} detik sesudah lepas`);
    const y = k.pos[1];
    for (let t = 0; t < 10; t += H) majuTerus(p);
    const jauh = garis.map(([x, z]) => Math.hypot(x - k.pos[0], z - k.pos[2])), d = Math.min(...jauh);
    assert.ok(y - k.pos[1] > 2, `${awal}: turun ${(y - k.pos[1]).toFixed(1)} m dalam 10 detik`);
    assert.ok(d < lebar[jauh.indexOf(d)] / 2, `${awal}: ${d.toFixed(0)} m dari garis Taman`);
  }
  assert.equal(tempat.size, 2);
});

test('perekam lepas dari lift tanpa menyentak: badannya maju serata biasa, lensanya tidak tersentak', () => {
  for (const jenis of ['kursi', 'tarik', 'gondola']) for (const hz of [30, 60]) {
    const p = buatPermainan({ medan, orang: 0 }), l = p.lift.lift.find((q) => q.jenis === jenis), badan = [], lensa = [];
    masukAntrean(p, l);
    p.percepat = true;
    while (p.lift.fase('perekam') !== 'menumpang' || (p.lift.dudukan('perekam').pos[0] - l.data.bawah.x) * l.ux + (p.lift.dudukan('perekam').pos[2] - l.data.bawah.z) * l.uz < l.L - 60) p.langkah(1 / 30, DIAM);
    p.percepat = false;
    let lepas = -1;
    for (let i = 0; lepas < 0 || i < lepas + 12; i++) {
      assert.ok(i < 200 * hz);
      const [x, , z] = p.teman.keadaan.pos, lalu = [...p.kamera.pos];
      p.langkah(1 / hz, DIAM);
      badan.push(Math.hypot(p.teman.keadaan.pos[0] - x, p.teman.keadaan.pos[2] - z) * hz);
      lensa.push(p.kamera.pos.map((v, c) => (v - lalu[c]) * hz));
      if (lepas < 0 && !p.lift.fase('perekam')) lepas = i;
    }
    if (jenis !== 'gondola') assert.ok(Math.abs(badan[lepas] / badan[lepas - 1] - 1) < 0.1, `${jenis} ${hz} Hz: badan ${badan.slice(lepas - 2, lepas + 3).map((v) => v.toFixed(2))} m/dtk`);
    for (let i = lepas; i < lepas + 12; i++) {
      const sentak = Math.hypot(...lensa[i].map((v, c) => v - lensa[i - 1][c]));
      assert.ok(sentak < 1, `${jenis} ${hz} Hz: laju lensa berubah ${sentak.toFixed(1)} m/dtk di bingkai ${i - lepas} sesudah lepas`);
    }
  }
});

test('batal dari antrean gondola: ski perekam kembali ke sepatunya secepat ski pemain', () => {
  const p = buatPermainan({ medan, orang: 0 }), l = p.lift.lift.find((q) => q.jenis === 'gondola');
  masukAntrean(p, l);
  const jarak = ({ pose }) => Math.max(...['ka', 'ki'].map((s) => { const q = qPutar([0, 0, 0], pose.ski[s].quat, PERGELANGAN), a = posisiSendi(pose)[IDX[`kaki_${s}`]]; return Math.hypot(...a.map((v, c) => v - q[c] - pose.ski[s].pos[c])); }));
  for (let t = 0; t < 1.5;) { p.langkah(H, DIAM); if (p.lift.dudukan('perekam').ski === 'tangan') t += H; }
  assert.ok(p.tinggalkanAntre());
  for (let i = 0; i < 72; i++) { p.langkah(H, DIAM); if (i > 11) assert.ok(jarak(p.teman) < jarak(p.pemain) + 0.02, `${(i * H).toFixed(2)} detik: perekam ${jarak(p.teman)}, pemain ${jarak(p.pemain)}`); }
});

test('membatalkan antrean selagi meluncur masuk tidak menghentikan badan mendadak', () => {
  const p = buatPermainan({ medan, orang: 0 });
  for (const l of p.lift.lift) for (const laju of [3, 8]) {
    masukAntrean(p, l, { jarak: 14, laju });
    for (let i = 0; i < 24; i++) p.langkah(H, DIAM);
    const tempat = () => [p.pemain.keadaan.pos[0], p.pemain.keadaan.pos[2]], lalu = [tempat()];
    for (let i = 0; i < 4; i++) { if (i === 1) assert.ok(p.tinggalkanAntre()); p.langkah(H, DIAM); lalu.push(tempat()); }
    const v = lalu.slice(1).map((a, i) => Math.hypot(a[0] - lalu[i][0], a[1] - lalu[i][1]) / H);
    assert.ok(Math.abs((v[1] + v[2] + v[3]) / 3 - v[0]) < 0.12 * v[0], `${l.jenis}, datang ${laju} m/dtk: laju ${v.map((x) => x.toFixed(1))}`);
  }
});

test('tiap menara yang digambar terdengar rodanya, juga menara tambahan di dekat stasiun', () => {
  const p = buatPermainan({ medan, orang: 0 });
  for (const l of p.lift.lift) for (const m of l.menara) {
    const { menara } = bunyiLift(p.liftSuara, { pos: [m.x, m.y, m.z], arah: 0 });
    assert.ok(menara?.jarak < 1, `${l.jenis}: menara di ${m.s.toFixed(0)} m, yang terdengar ${menara?.id ?? 'tidak ada'} sejauh ${menara?.jarak.toFixed(0)} m`);
  }
});

test('kecepatan kamera: tidak melonjak saat pemain dipindah, tidak berlipat saat lift dipercepat', () => {
  const p = buatPermainan({ medan, orang: 0 });
  for (let t = 0; t < 2; t += DT) p.langkah(DT);
  for (const pindah of [() => p.mulaiBalapan('naga'), () => p.taruhDiJalur(id('Embun'), 0.5)]) {
    pindah();
    p.langkah(DT);
    assert.ok(p.kamera.potong, 'potong hilang sebelum digambar');
    assert.ok(laju3(p.kamera.kec) < 5, `sesudah pindah ${laju3(p.kamera.kec).toFixed(0)} m/dtk`);
    p.langkah(DT);
    assert.ok(!p.kamera.potong && laju3(p.kamera.kec) < 5);
  }
  const m = p.lift.mulutAntre('kursi');
  p.taruh(m.x, m.z, m.arah, 1);
  assert.ok(p.antre('kursi'));
  p.dekatBalap = 'slalom'; // gerbang start di dekat antrean
  p.langkah(DT);
  assert.equal(p.dekatBalap, null, 'E di antrean masih menawarkan balapan');
  while (p.faseLift !== 'menumpang') p.langkah(DT);
  for (let t = 0; t < 12; t += DT) p.langkah(DT);
  p.percepat = true;
  for (let t = 0; t < 2; t += DT) p.langkah(DT);
  assert.equal(p.kaliWaktu, 8);
  assert.ok(laju3(p.kamera.kec) < 8, `dipercepat ${laju3(p.kamera.kec).toFixed(1)} m/dtk`);
});

test('seretan mouse 120 px memutar pandangan 21 derajat di laju layar mana pun, juga di lift yang dipercepat', () => {
  const yaw = ([x, y, z, w]) => Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x));
  // Pandangan sesudah seretan, relatif ke jalannya permainan yang sama tanpa seretan.
  const putar = (hz, frame, { lift = false, foto = false, geser = 0 }) => {
    const jalan = (px) => {
      const p = buatPermainan({ medan, orang: 0 }), o = p.opsiKamera, target = new EventTarget(), m = buatMasukan({ target, ambilPad: () => [], simpan: null });
      const kirim = (jenis, x) => target.dispatchEvent(Object.assign(new Event(jenis), { clientX: x, clientY: 0, button: 0, buttons: 1, pointerType: 'mouse' }));
      const langkah = () => {
        arahkanKamera(m.langkah(1 / hz), o, 1 / hz, !!p.naik);
        p.langkah(foto ? 0 : 1 / hz);
        if (foto) { o.mode = 'bebas'; p.kam.langkah(1 / hz, p.ski.keadaan, o); }
      };
      m.aturMode(foto ? 'foto' : 'main');
      if (lift) {
        const u = p.lift.mulutAntre('kursi');
        p.taruh(u.x, u.z, u.arah, 1);
        assert.ok(p.antre('kursi'));
        while (p.faseLift !== 'menumpang') p.langkah(DT);
        for (let t = 0; t < 10; t += DT) p.langkah(DT);
        p.percepat = true;
      } else for (let t = 0; t < 1; t += DT) p.langkah(DT);
      for (let i = 0; i < geser; i++) langkah();
      kirim('pointerdown', 0);
      for (let i = 1; i <= frame; i++) { kirim('pointermove', px * i / frame); langkah(); }
      for (let i = 0; i < Math.ceil(hz / 60) + 1; i++) langkah();
      return yaw(p.kam.quat);
    };
    const beda = jalan(120) - jalan(0);
    return Math.atan2(Math.sin(beda), Math.cos(beda)) * 180 / Math.PI;
  };
  const kasus = [60, 144, 240].flatMap((hz) => [[1, 0], [1, 1], [2, 1], [7, 2]].map(([n, geser]) => [hz, n, { geser }]));
  for (const [hz, n, opsi] of [...kasus, [60, 6, { lift: true }], [144, 1, { lift: true }], [60, 3, { foto: true }], [144, 5, { foto: true }]]) {
    const sudut = putar(hz, n, opsi);
    assert.ok(Math.abs(sudut + 21) < 0.3, `${hz} Hz, ${n} frame, ${JSON.stringify(opsi)}: ${sudut.toFixed(1)} derajat`);
  }
});

test('stik kanan penuh memutar 126 derajat per detik di laju layar mana pun, juga di lift yang dipercepat', () => {
  const yaw = ([x, y, z, w]) => Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x));
  const bungkus = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const putar = (hz, lift, percepat) => {
    const jalan = (stik) => {
      const pad = { index: 0, id: 'Xbox 045e', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      const p = buatPermainan({ medan, orang: 0 }), m = buatMasukan({ target: new EventTarget(), ambilPad: () => [pad], simpan: null });
      m.aturMode('main');
      if (lift) {
        const u = p.lift.mulutAntre('kursi');
        p.taruh(u.x, u.z, u.arah, 1);
        assert.ok(p.antre('kursi'));
        while (p.faseLift !== 'menumpang') p.langkah(DT);
        for (let t = 0; t < 10; t += DT) p.langkah(DT);
      } else for (let t = 0; t < 1; t += DT) p.langkah(DT);
      p.percepat = percepat;
      const arah = [];
      // Tiga frame tambahan menghabiskan sisa di antara dua langkah fisika.
      for (let i = 0; i < hz + 3; i++) {
        pad.axes[2] = stik && i < hz ? 1 : 0;
        arahkanKamera(m.langkah(1 / hz), p.opsiKamera, 1 / hz, !!p.naik);
        p.langkah(1 / hz);
        arah.push(yaw(p.kam.quat));
      }
      return arah;
    };
    const a = jalan(true), b = jalan(false);
    let jumlah = 0, lalu = 0;
    for (let i = 0; i < a.length; i++) { const beda = bungkus(a[i] - b[i]); jumlah += bungkus(beda - lalu); lalu = beda; }
    return jumlah * 180 / Math.PI;
  };
  for (const hz of [30, 60, 144]) for (const [lift, percepat] of [[false, false], [true, false], [true, true]]) {
    const sudut = putar(hz, lift, percepat);
    assert.ok(Math.abs(sudut + 126.05) < 2.5, `${hz} Hz, lift ${lift}, dipercepat ${percepat}: ${sudut.toFixed(1)} derajat`);
  }
});

test('pandangan yang diputar kembali ke depan sama lambat di laju layar mana pun, juga di lift yang dipercepat', () => {
  const yaw = ([x, y, z, w]) => Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x));
  // Detik sejak seretan sampai separuh sudutnya hilang, relatif ke jalannya permainan yang sama tanpa seretan.
  const paruh = (hz, lift, percepat) => {
    const jalan = (seret) => {
      const p = buatPermainan({ medan, orang: 0 }), arah = [];
      if (lift) {
        const u = p.lift.mulutAntre('kursi');
        p.taruh(u.x, u.z, u.arah, 1);
        assert.ok(p.antre('kursi'));
        while (p.faseLift !== 'menumpang') p.langkah(DT);
        for (let t = 0; t < 10; t += DT) p.langkah(DT);
      } else for (let t = 0; t < 1; t += DT) p.langkah(DT);
      p.percepat = percepat;
      p.opsiKamera.seretX = seret;
      for (let i = 0; i < 3 * hz; i++) { p.langkah(1 / hz); arah.push(yaw(p.kam.quat)); }
      return arah;
    };
    const a = jalan(0.8), b = jalan(0), beda = a.map((v, i) => Math.abs(Math.atan2(Math.sin(v - b[i]), Math.cos(v - b[i])))), i = beda.findIndex((v, n) => n > hz / 10 && v < 0.4);
    return (i + (beda[i - 1] - 0.4) / (beda[i - 1] - beda[i])) / hz;
  };
  for (const hz of [30, 60, 144]) for (const [lift, percepat] of [[false, false], [true, false], [true, true]]) {
    const detik = paruh(hz, lift, percepat);
    assert.ok(Math.abs(detik / 1.77 - 1) < 0.05, `${hz} Hz, lift ${lift}, dipercepat ${percepat}: separuhnya hilang dalam ${detik.toFixed(2)} detik`);
  }
});

test('layar cepat: keluar dari mode foto dan pindah tempat hanya melompat di frame yang ditandai potong', () => {
  const p = buatPermainan({ medan, orang: 0 }), k = p.ski.keadaan, o = p.opsiKamera;
  for (const hz of [60, 75, 120, 144]) for (let q = 0; q < 8; q++) {
    p.taruhDiJalur(id('Elang'), 0.2 + 0.05 * q, { laju: 8 });
    let lalu = null;
    const maju = (n, ket) => {
      for (let i = 0; i < n; i++) {
        p.langkah(1 / hz);
        const { pos, potong } = p.kamera, badan = p.pemain.keadaan.pos;
        if (lalu && !potong) for (const [nama, a, b] of [['kamera', pos, lalu[0]], ['badan', badan, lalu[1]]]) {
          const lompat = laju3(a.map((v, c) => v - b[c])) - k.laju / hz;
          assert.ok(lompat < 0.3, `${hz} Hz ${ket} frame ${i}: ${nama} melompat ${lompat.toFixed(1)} m`);
        }
        lalu = [[...pos], [...badan]];
      }
    };
    maju(hz + q, 'sesudah pindah');
    o.mode = 'bebas'; o.bebas = { maju: 1, samping: 0, naik: 0.3 };
    for (let i = 0; i < 60; i++) p.kam.langkah(1 / 60, k, o);
    o.mode = 'ikut';
    maju(12, 'keluar foto');
  }
});

test('sesudah finis, berdiri lagi memilih jalur terdekat, bukan jalur lomba', () => {
  const p = buatPermainan({ medan, orang: 0 }), k = p.ski.keadaan;
  p.mulaiBalapan('raksasa', { pembalap: true });
  for (let t = 0; t < 200 && p.balap.status !== 'selesai'; t += DT) p.langkah(DT);
  assert.equal(p.balap.status, 'selesai');
  const lomba = p.rute.jalur(p.balap.lintasan('raksasa').jalur), jauh = (g, x, z) => Math.min(...g.map((q) => Math.hypot(q[0] - x, q[1] - z)));
  const [x, z] = medan.jalur.filter((j) => j !== lomba).flatMap((j) => j.garis).filter(([a, b]) => jauh(lomba.garis, a, b) > 60)
    .sort((a, b) => Math.hypot(a[0] - k.pos[0], a[1] - k.pos[2]) - Math.hypot(b[0] - k.pos[0], b[1] - k.pos[2]))[0];
  p.ski.taruh(x, z, k.arah, 0);
  p.berdiriLagi();
  assert.ok(Math.hypot(k.pos[0] - x, k.pos[2] - z) < 2, `ditarik ${Math.hypot(k.pos[0] - x, k.pos[2] - z).toFixed(0)} m`);
});

test('berdiri lagi berulang tidak memajukan pemain, juga saat hitung mundur', () => {
  const p = buatPermainan({ medan, orang: 0 }), k = p.ski.keadaan;
  const geser = (langkah) => { const a = [...k.pos]; for (let n = 0; n < 23; n++) { p.berdiriLagi(); langkah(); } return Math.hypot(k.pos[0] - a[0], k.pos[2] - a[2]); };
  p.taruhDiJalur(id('Elang'), 0.4);
  assert.ok(geser(() => {}) < 0.01, 'bergeser di lereng');
  for (const lomba of ['raksasa', 'slalom']) {
    const letak = [() => {}, p.berdiriLagi].map((tekan) => {
      p.mulaiBalapan(lomba);
      for (let n = 0; n < 23; n++) { tekan(); p.langkah(DT); }
      assert.equal(p.balap.status, 'hitung');
      return [...k.pos];
    });
    assert.ok(laju3(letak[1].map((v, c) => v - letak[0][c])) < 0.01, `${lomba}: ${letak.join(' lawan ')}`);
  }
});

test('berdiri lagi di dalam atau menempel pada stasiun: pindah ke jalur yang lapang, lalu meluncur', () => {
  const p = buatPermainan({ medan, orang: 0 }), k = p.ski.keadaan;
  // Kotak padat stasiun, seperti dipasang render/properti.js.
  for (const l of p.lift.lift) for (const ujung of [0, 1]) for (const [dx, dz, hw, hd, r, tinggi] of PEPAT_STASIUN[l.jenis][ujung]) {
    const { x, z } = ujung ? l.data.atas : l.data.bawah, arah = l.arah + ujung * Math.PI, c = Math.cos(arah), s = Math.sin(arah);
    p.rintangan.tambah({ x: x + dx * c + dz * s, z: z - dx * s + dz * c, arah, hw, hd, r, tinggi, jenis: 'stasiun' });
  }
  // [lift, ujung atas, s dari roda besar, lat]
  for (const [nama, atas, s, lat] of [
    ['gondola', 1, 0, -5], ['gondola', 1, -2, 8], ['gondola', 1, -8, 3], ['gondola', 1, -5, 9.6], ['gondola', 1, -5, -7],
    ['kursi', 1, -7, 1], ['kursi', 1, -1.2, 0.5], ['tarik', 1, -0.6, 1.4], ['tarik', 1, -8.8, 4.6], ['gondola', 0, -8, 3], ['gondola', 0, -8, -7.2],
  ]) {
    const l = p.lift.ambilLift(nama), awal = `${nama} ${atas ? 'atas' : 'bawah'} ${s}, ${lat}`;
    p.taruh(l.x(atas * l.L + s, lat), l.z(atas * l.L + s, lat), 0, 0);
    p.berdiriLagi();
    const [x, , z] = k.pos;
    assert.ok(!p.rintangan.terdekat(x, z, 2), `${awal}: ditaruh menempel pada ${p.rintangan.terdekat(x, z, 2)?.jenis}`);
    p.berdiriLagi();
    assert.ok(Math.hypot(k.pos[0] - x, k.pos[2] - z) < 0.01, `${awal}: tekanan kedua memindahkannya lagi`);
    for (let t = 0; t < 5; t += H) { majuTerus(p); assert.ok(!p.kejadian.some((e) => e.jenis === 'tabrak'), `${awal}: menabrak`); }
    assert.ok(k.laju > 2 && Math.hypot(k.pos[0] - x, k.pos[2] - z) > 8, `${awal}: laju ${k.laju.toFixed(1)} m/dtk`);
  }
});

test('pendaratan dan jatuh perekam serta lawan sampai ke badannya, dari semua langkah fisika di frame itu', () => {
  const p = buatPermainan({ medan, orang: 0 });
  p.mulaiBalapan('naga');
  while (p.balap.status !== 'jalan') p.langkah(DT);
  const [l] = p.lawan, ada = (badan, jenis) => badan.keadaan.kejadian.filter((e) => e.jenis === jenis).length;
  p.balap.lawan[0].pilot.ski.jatuhkan('uji');
  p.langkah(DT);
  assert.equal(ada(l.badan, 'jatuh'), 1);
  assert.equal(ada(p.lawan[1].badan, 'jatuh'), 0);
  // Perekam melompat dua langkah fisika sebelum frame berakhir pun tercatat: dibandingkan dengan frame satu langkah.
  const mendarat = (dt) => {
    const q = buatPermainan({ medan, orang: 0 }), f = medan.taman.find((t) => t.id === 't5');
    q.taruh(f.x + Math.sin(f.arah) * 36, f.z + Math.cos(f.arah) * 36, f.arah, 11);
    let n = 0;
    for (let t = 0; t < 12; t += dt) { q.langkah(dt, { ...DIAM, tekuk: 1 }); if (q.teman.ada) n += ada(q.teman, 'mendarat'); }
    return n;
  };
  const satu = mendarat(1 / 60);
  assert.ok(satu > 0, 'perekam tak pernah mendarat');
  assert.equal(mendarat(1 / 20), satu);
});

test('di rumah start, yang membentang sampai 5,5 m di belakang pemain, perekam berdiri di dalamnya', () => {
  for (const benih of [1, 7, 8, 9]) {
    const p = buatPermainan({ medan, benih, orang: 0 });
    for (const id of ['slalom', 'raksasa']) {
      p.mulaiBalapan(id);
      while (p.balap.status === 'hitung') {
        p.langkah(DT);
        const { pos, arah } = p.ski.keadaan, [x, , z] = p.kamera.pos;
        const belakang = (x - pos[0]) * Math.sin(arah) + (z - pos[2]) * Math.cos(arah);
        assert.ok(belakang > 2.5 && belakang < 5.2, `${id} benih ${benih}: ${belakang.toFixed(1)} m di belakang`);
      }
    }
  }
});

test('berdiri lagi sesudah jatuh saat balapan: di dekat tempat jatuh, balapan dan waktunya tetap jalan', () => {
  const p = buatPermainan({ medan, orang: 0 }), k = p.ski.keadaan;
  p.mulaiBalapan('slalom', { pembalap: true });
  for (let t = 0; t < 15; t += DT) p.langkah(DT);
  p.ski.jatuhkan('uji');
  for (let t = 0; t < 2.5; t += DT) p.langkah(DT);
  const { waktu, gerbang } = p.balap.info, jatuhDi = [...k.com];
  assert.ok(k.jatuh && gerbang > 0);
  p.berdiriLagi();
  assert.equal(k.jatuh, false);
  assert.ok(Math.hypot(k.pos[0] - jatuhDi[0], k.pos[2] - jatuhDi[2]) < 1);
  p.langkah(DT);
  assert.equal(p.balap.status, 'jalan');
  assert.ok(Math.abs(p.balap.info.waktu - waktu - DT) < 0.02, `waktu ${waktu} menjadi ${p.balap.info.waktu}`);
  // Terlempar jauh ke samping: kembali ke jalur balapannya, tanpa gerbang yang ikut terlewati.
  const garis = p.rute.jalur(p.balap.lintasan('slalom').jalur).garis, keGaris = () => Math.min(...garis.map(([x, z]) => Math.hypot(x - k.pos[0], z - k.pos[2])));
  const sisi = [Math.cos(k.arah), -Math.sin(k.arah)], { gerbang: kini } = p.balap.info;
  p.ski.taruh(k.pos[0] + sisi[0] * 45, k.pos[2] + sisi[1] * 45, k.arah, 0);
  assert.ok(keGaris() > 25);
  p.berdiriLagi();
  assert.ok(keGaris() < 1);
  p.langkah(DT);
  assert.deepEqual([p.balap.status, p.balap.info.gerbang], ['jalan', kini]);
  for (let t = 0; t < 120 && p.balap.status !== 'selesai'; t += DT) p.langkah(DT);
  assert.ok(p.balap.hasil?.waktu > waktu);
});

test('balapan yang batal sendiri menyebut sebabnya', () => {
  const p = buatPermainan({ medan, orang: 0 }), k = p.ski.keadaan, m = p.lift.mulutAntre('kursi');
  const mulai = () => { p.mulaiBalapan('slalom'); while (p.balap.status !== 'jalan') p.langkah(DT); };
  const batal = () => { p.langkah(DT); return p.kejadian.filter((e) => e.jenis === 'batal').map((e) => e.sebab); };
  mulai();
  p.ski.taruh(k.pos[0] + 200, k.pos[2], k.arah, 0);
  assert.deepEqual(batal(), ['jauh']);
  mulai();
  p.ski.taruh(m.x, m.z, m.arah, 1);
  assert.ok(p.antre('kursi'));
  assert.deepEqual(batal(), ['lift']);
  assert.deepEqual(batal(), []);
  mulai();
  assert.deepEqual(p.balap.langkah(601).filter((e) => e.jenis === 'batal').map((e) => e.sebab), ['waktu']);
  // Pindah atau memulai balapan lain adalah pilihan pemain sendiri.
  mulai(); mulai();
  p.taruhDiJalur(id('Embun'), 0.2);
  assert.deepEqual(batal(), []);
});

test('badan lawan sudah ada sejak balapan dimulai, juga bila frame pertamanya tanpa langkah fisika', () => {
  for (const dt of [0, 1e-4]) {
    const p = buatPermainan({ medan, orang: 0 });
    p.langkah(DT, DIAM);
    p.mulaiBalapan('naga');
    p.langkah(dt, DIAM);
    assert.ok(p.lawan.length > 0);
    for (const l of p.lawan) for (let c = 0; c < 3; c += 2) assert.ok(Math.abs(l.badan.keadaan.pos[c] - l.keadaan.pos[c]) < 0.1, `dt ${dt}: ${l.id} digambar di ${l.badan.keadaan.pos}, berdiri di ${l.keadaan.pos}`);
  }
});

test('tombol ulang memberi tahu apakah pemain benar-benar dipindah', () => {
  const p = buatPermainan({ medan, orang: 0 });
  p.langkah(DT, DIAM);
  assert.equal(p.berdiriLagi(), true);
  p.mulaiBalapan('slalom');
  p.langkah(DT, DIAM);
  assert.equal(p.balap.status, 'hitung');
  assert.equal(p.berdiriLagi(), false);
});

test('pembalap patokan membawa pemain finis sah, dan lepas saat balapan ditinggalkan', () => {
  const p = buatPermainan({ medan, orang: 0 });
  p.mulaiBalapan('slalom', { pembalap: true });
  for (let t = 0; t < 120 && p.balap.status !== 'selesai'; t += DT) p.langkah(DT);
  assert.equal(p.balap.hasil?.sah, true, JSON.stringify(p.balap.hasil));
  p.taruhDiJalur(id('Embun'), 0.2, { laju: 0 });
  for (let t = 0; t < 2; t += DT) p.langkah(DT, { ...DIAM, rem: 1 });
  assert.ok(p.ski.keadaan.laju < 1, `masih dikemudikan, laju ${p.ski.keadaan.laju.toFixed(1)}`);
});

test('perekam ditaruh di belakang pemain tiap kali lomba dimulai atau diulang, sedekat apa pun pemain dari garis', { timeout: 300_000 }, () => {
  const p = buatPermainan({ medan, orang: 0 }), k = p.ski.keadaan;
  const periksa = (kapan) => {
    let luar = 0, tertutup = 0;
    for (let i = 0; i < 5 / DT; i++) {
      p.langkah(DT);
      const { pos, quat, fov } = p.kamera, [x, , z] = qPutar([0, 0, 0], qBalik([0, 0, 0, 1], quat), k.com.map((v, c) => v - pos[c]));
      if (z > 0 || Math.abs(x / z) > Math.tan(fov * Math.PI / 360) * 16 / 9) luar += DT;
      for (let t = 0.02; t < 1; t += 0.02) {
        const [a, b, c] = pos.map((v, e) => v + (k.com[e] - v) * t), d = p.rintangan.dinding(a, c, 0);
        if (d && b - medan.tinggi(d.x, d.z) < d.tinggi) { tertutup += DT; break; }
      }
      assert.ok(Math.hypot(p.teman.keadaan.pos[0] - k.pos[0], p.teman.keadaan.pos[2] - k.pos[2]) > 1.5, `${kapan}: perekam menempel pemain`);
    }
    assert.ok(luar <= 0.3 && tertutup <= 0.3, `${kapan}: ${luar.toFixed(1)} detik di luar bingkai, ${tertutup.toFixed(1)} tertutup`);
  };
  for (const { id } of p.balap.daftar) {
    for (const lama of [0.5, 1, 1.5, 2, 2.5, 3, 4]) {
      p.mulaiBalapan(id, { pembalap: true });
      for (let t = 0; t < 3 + lama; t += DT) p.langkah(DT);
      p.mulaiBalapan(id, { pembalap: true });
      periksa(`${id} diulang sesudah ${lama} detik`);
    }
    const { x, z, arah } = p.balap.lintasan(id).start;
    for (const [maju, samping, putar] of [[-3, 0, 0], [-5, 2, 0], [2, 3, 1.5], [0, 4, 1.5], [3, -2, 3.1], [0, 0, 0]]) {
      p.taruh(x - Math.sin(arah) * maju + Math.cos(arah) * samping, z - Math.cos(arah) * maju - Math.sin(arah) * samping, arah + putar);
      for (let i = 0; i < 45; i++) p.langkah(DT, { ...DIAM, rem: 1 });
      p.mulaiBalapan(id, { pembalap: true });
      periksa(`${id} dari ${maju} m di depan dan ${samping} m di kanan garis`);
    }
  }
});

test('tiang tepi jalur yang disenggol dilaporkan sekali per senggolan, gerbang lomba tidak', () => {
  const tepi = { jenis: 'tiang', kuat: 0.5, x: 3, z: 4 }, sebelah = { ...tepi, z: 20 };
  let kena = null, panggil = 0, x = 0;
  const senggol = buatSenggol({ senggol: (x0, z0, x1, z1, vx, vz, y, badan = false) => { panggil++; return kena && badan === kena.badan ? kena.benda : null; } });
  const lewat = (benda, dt = 0.02, badan = false) => { kena = { benda, badan }; x += 0.2; return senggol('pemain', { pos: [x, 0, 0], com: [x, 1, 0], kec: [10, 0, 0] }, dt); };
  assert.equal(lewat(tepi), null); // belum ada tempat sebelumnya
  assert.equal(panggil, 0);
  assert.equal(lewat(tepi), tepi);
  for (let i = 0; i < 100; i++) assert.equal(lewat(i % 25 ? null : tepi, 0.02, true), null, `masih senggolan yang sama, ${i}`);
  assert.equal(lewat(sebelah), sebelah);
  for (let t = 0; t < 1.1; t += 0.02) lewat(null);
  assert.equal(lewat(sebelah, 0.02, true), sebelah);
  assert.equal(lewat({ ...tepi, jenis: 'slalom', x: 50 }), null);
  assert.equal(lewat({ ...tepi, jenis: 'gerbang', x: 60 }), null);
  x += 5; panggil = 0;
  assert.equal(lewat(tepi), null, 'dipindah lebih dari 4 m bukan senggolan');
  assert.equal(panggil, 0);
});

test('sudut pandang menyempit hanya 5 detik sesudah finis, lalu kembali halus, walau gerbangnya masih berdiri', () => {
  const p = buatPermainan({ medan, orang: 0 });
  p.mulaiBalapan('slalom', { pembalap: true });
  for (let t = 0; p.balap.status !== 'selesai'; t += DT) { assert.ok(t < 140); p.langkah(DT); }
  let sempit = 0, lalu = p.kamera.fov, terkecil = 99, akhir;
  for (let i = 0; i < 25 / DT; i++) {
    p.langkah(DT, { ...DIAM, rem: 1 });
    const { fov } = p.kamera, { finis } = p.opsiKamera;
    assert.equal(p.balap.status, 'selesai');
    if (i * DT < 4.9) { assert.equal(finis, p.ski.keadaan.laju < 6); sempit += finis; terkecil = Math.min(terkecil, fov); }
    if (i * DT > 5.1) assert.equal(finis, false, `detik ${(i * DT).toFixed(1)}`);
    assert.ok(Math.abs(fov - lalu) < 0.8, `sudut pandang meloncat ${lalu} -> ${fov}`);
    lalu = akhir = fov;
  }
  assert.ok(sempit > 1 / DT && akhir - terkecil > 4, `menyempit ${(sempit * DT).toFixed(1)} detik, ${terkecil.toFixed(1)} lalu ${akhir.toFixed(1)}`);
});

test('tepi gunung: satu pesan sebelum batas, lalu pemain kembali ke jalur, dari arah mana pun', { timeout: 300_000 }, () => {
  const p = buatPermainan({ medan, orang: 0 }), k = p.ski.keadaan;
  for (const sisi of ['x0', 'x1', 'z0', 'z1']) for (let q = -1900; q <= 1900; q += 380) {
    const batas = medan.batas[sisi], s = Math.sign(batas), tepi = batas - s * 30;
    const [x, z, arah] = sisi[0] === 'x' ? [tepi, q, -s * Math.PI / 2] : [q, tepi, s > 0 ? Math.PI : 0];
    p.taruh(x, z, arah, 10);
    let pesan = 0, balik = null;
    for (let t = 0; t < 25 && !balik; t += DT) {
      p.langkah(DT, { ...DIAM, dorong: k.laju < 4 ? 1 : 0 });
      assert.ok(Math.max(Math.abs(k.pos[0]), Math.abs(k.pos[2])) <= 2048, `${sisi} ${q}: keluar sampai ${k.pos.map((v) => v.toFixed(0))}`);
      pesan += p.kejadian.filter((e) => e.jenis === 'tepi').length;
      balik = p.kejadian.find((e) => e.jenis === 'balik');
      const gambar = p.pemain.keadaan.pos;
      assert.ok(Math.hypot(gambar[0] - k.pos[0], gambar[2] - k.pos[2]) < 2, `${sisi} ${q}: badan tergambar di tempat lama`);
    }
    assert.equal(pesan, 1, `${sisi} ${q}`);
    if (balik) assert.ok(Math.min(...medan.jalur.flatMap((j) => j.garis.map(([a, b]) => Math.hypot(a - k.pos[0], b - k.pos[2])))) < 2, `${sisi} ${q}: tidak di jalur`);
  }
});

test('keempat kondisi berganti saat main: peralihan halus dan permainan tidak terputus', () => {
  const p = buatPermainan({ medan, orang: 0 });
  // Langit tiruan: hanya mengisi cahaya sekitar, seperti langit asli tiap kali diatur.
  const c = buatCuaca({ langit: { atur() { uniformBersama.skiSH.value.fill(0.3); } }, awal: 'pagi' });
  p.taruhDiJalur(id('Arunika'), 0.05, { laju: 8 });
  p.jalankanOtomatis([id('Arunika')]);
  p.langkah(DT);
  const awal = [...p.pemain.keadaan.pos];
  for (const tujuan of ['senja', 'mendung', 'salju', 'pagi']) {
    c.ganti(tujuan);
    for (let t = 0; t < 7; t += DT) {
      const sebelum = { pos: [...p.pemain.keadaan.pos], kabut: uniformBersama.skiKabutP.value.x, terang: c.keadaan.eksposur, salju: c.keadaan.saljuTurun };
      p.langkah(DT); c.perbarui(DT); p.kondisi = c.keadaan.id;
      const { pos, laju } = p.pemain.keadaan, ket = `ke ${tujuan} detik ${t.toFixed(1)}`;
      assert.ok(Math.hypot(...pos.map((v, i) => v - sebelum.pos[i])) <= Math.max(laju, 6) * DT * 1.3 + 0.35, `${ket}: pemain melompat`);
      assert.ok([...uniformBersama.skiSH.value, ...uniformBersama.skiKabutP.value, ...uniformBersama.skiWarnaMatahari.value, c.keadaan.eksposur, ...c.keadaan.angin].every(Number.isFinite), `${ket}: angka rusak`);
      assert.ok(Math.abs(Math.log(uniformBersama.skiKabutP.value.x / sebelum.kabut)) < 0.1, `${ket}: kabut meloncat`);
      assert.ok(Math.abs(c.keadaan.eksposur - sebelum.terang) < 0.05 && Math.abs(c.keadaan.saljuTurun - sebelum.salju) < 0.05, `${ket}: terang atau salju meloncat`);
    }
    assert.deepEqual([c.keadaan.id, c.keadaan.beralih, c.keadaan.saljuTurun], [tujuan, false, KONDISI[tujuan].saljuTurun]);
    assert.ok(Math.abs(uniformBersama.skiKabutP.value.x / KONDISI[tujuan].kabut.rata - 1) < 1e-9);
  }
  assert.ok(Math.hypot(p.pemain.keadaan.pos[0] - awal[0], p.pemain.keadaan.pos[2] - awal[2]) > 100, 'pemain tidak meluncur selama kondisi berganti');
});

test('cuaca yang dipilih di menu beralih selama menu terbuka, dunia diam, mode foto beku', () => {
  const c = buatCuaca({ langit: { atur() { uniformBersama.skiSH.value.fill(0.3); } }, awal: 'pagi' });
  const jalan = (layar) => { let dunia = 0; for (let t = 0; t < 7; t += DT) { const b = bagiWaktu(DT, { berhenti: layar !== 'main', layar }, 8); dunia += b.dt + b.dunia; c.perbarui(b.cuaca); } return dunia; };
  c.ganti('senja');
  assert.equal(jalan('foto'), 0);
  assert.equal(c.keadaan.beralih, true);
  assert.equal(jalan('jeda'), 0);
  assert.deepEqual([c.keadaan.id, c.keadaan.beralih], ['senja', false]);
  assert.ok(jalan('main') > 7);
  // Masuk mode foto di tengah peralihan: main.js menuntaskannya sekaligus, mataharinya tidak tertinggal padam.
  c.ganti('pagi');
  for (let t = 0; t < 3; t += DT) c.perbarui(DT);
  const matahari = () => uniformBersama.skiWarnaMatahari.value.r;
  assert.ok(matahari() < 1);
  c.ganti(c.keadaan.id, 0);
  assert.deepEqual([c.keadaan.id, c.keadaan.beralih], ['pagi', false]);
  assert.ok(Math.abs(matahari() - KONDISI.pagi.matahari[0]) < 1e-6);
});

test('masuk dan keluar mode foto memulai ulang riwayat gambar, dan cuaca yang sedang beralih langsung sampai', () => {
  const langit = { atur() { uniformBersama.skiSH.value.fill(0.3); } };
  for (const [detik, ket] of [[2, 'di tengah peralihan'], [7, 'nada masih menyusul sesudah peralihan']]) {
    const cuaca = buatCuaca({ langit, awal: 'pagi' });
    let pindah = 0;
    const adegan = { cuaca, pindah() { pindah++; } };
    cuaca.ganti('senja');
    for (let t = 0; t < detik; t += DT) cuaca.perbarui(DT);
    gantiFoto(adegan, true);
    assert.deepEqual([cuaca.keadaan.tampil, cuaca.keadaan.beralih, pindah], ['senja', false, 1], ket);
    gantiFoto(adegan, false);
    assert.equal(pindah, 2, ket);
  }
});

test('skala gambar turun saat berat, naik lagi saat ringan, dan tidak bolak-balik terus', () => {
  const ganti = [], s = buatSkala([0.7, 0.85], (x) => ganti.push(x));
  const jalan = (detik, ms) => { for (let t = 0; t < detik * 1000; t += ms()) s.catat(ms()); };
  jalan(10, () => 40);
  assert.deepEqual(ganti, [0.8, 0.75, 0.7]);
  jalan(5, () => 29);
  assert.equal(s.skala, 0.7);
  jalan(40, () => 17);
  assert.equal(s.skala, 0.85);
  ganti.length = 0;
  // Beban yang hanya melewati batas di skala tertinggi.
  jalan(300, () => (s.skala > 0.8 ? 40 : 17));
  assert.ok(ganti.length < 20, `${ganti.length} pergantian dalam 5 menit`);
});

test('mesin yang sangat lambat ikut menurunkan skala; satu jeda panjang tidak mengunci tempo', () => {
  const ganti = [], s = buatSkala([0.7, 0.85], (x) => ganti.push(x)), lambat = buatTempo(), t = buatTempo();
  for (let i = 0; i < 60; i++) s.catat(lambat.catat(260, true));
  assert.equal(ganti.at(-1), 0.7);
  for (let i = 0; i < 600; i++) t.catat(i === 300 ? 4000 : 1000 / 60, true);
  assert.equal(t.terkunci, false);
});

test('orang yang bertahan di sekitar batas LOD tidak berganti jala bolak-balik', () => {
  for (const batas of [14, 20]) {
    let lod, ganti = 0;
    for (let i = 0; i < 600; i++) {
      const baru = pilihLOD(batas + 0.6 * Math.sin(i / 5), lod);
      if (lod !== undefined && baru !== lod) ganti++;
      lod = baru;
    }
    assert.ok(ganti <= 1, `${batas} m: ${ganti} pergantian`);
  }
  assert.deepEqual([5, 14.5, 16, 21, 22, 40].map((d) => pilihLOD(d, 0)), [0, 0, 1, 1, 2, 2]);
  assert.deepEqual([40, 19.9, 14, 13.9].map((d) => pilihLOD(d, 2)), [2, 1, 1, 0]);
});

// GPU tiruan: biaya(t) ms per gambar, berurutan, paling banyak dua menunggu, seperti putaran di main.js.
function mainkan(hz, biaya, detik = 60) {
  const tempo = buatTempo(), antre = [], selang = [];
  let bebas = 0, lalu, alih = 0, kunci = false, tunda = 0;
  for (let i = 0; i < hz * detik; i++) {
    const kini = (i * 1000) / hz, ms = kini - (lalu ?? kini);
    while (antre.length && antre[0] <= kini) antre.shift();
    const selesai = !antre.length;
    if ((!tempo.giliran(kini, ms) && ms) || antre.length > 1) continue;
    lalu = kini;
    if (ms) tempo.catat(ms, selesai);
    if (tempo.terkunci !== kunci) { kunci = tempo.terkunci; alih++; }
    bebas = Math.max(bebas, kini) + biaya(i);
    antre.push(bebas);
    if (kunci) tempo.periksa(bebas - kini < RINGAN);
    if (kini > 3000) { selang.push(ms); tunda = Math.max(tunda, ms + bebas - kini); }
  }
  selang.sort((a, b) => a - b);
  return { tengah: selang[selang.length >> 1], p95: selang[Math.floor(selang.length * 0.95)], alih, tunda, kunci };
}
const goyah = (dasar) => (i) => dasar * (0.85 + 0.3 * ((i * 0.618) % 1));

test('tempo gambar rata di GPU yang tak mengejar layar, bebas di GPU cepat, dan tidak bolak-balik', () => {
  for (const [hz, rata] of [[60, 33.4], [120, 33.4], [144, 27.8]]) {
    const berat = mainkan(hz, goyah(24)), cepat = mainkan(hz, goyah(6));
    assert.ok(Math.abs(berat.tengah - rata) < 0.2 && Math.abs(berat.p95 - rata) < 0.2, `${hz} Hz: median ${berat.tengah}, p95 ${berat.p95}`);
    assert.equal(berat.alih, 1, `${hz} Hz: kunci berganti ${berat.alih} kali`);
    assert.ok(berat.tunda < 33.4 + 2 * 24 * 1.15, `${hz} Hz: tekan sampai gambar ${berat.tunda.toFixed(0)} ms`);
    assert.ok(!cepat.kunci && cepat.tengah < 1000 / hz + 0.1, `${hz} Hz: GPU cepat ikut terkunci`);
  }
  // Biaya 15 ms: terkunci tidak dilepas karena belum di bawah ambang ringan, jadi tidak bolak-balik.
  const ragu = mainkan(60, (i) => (i < 300 ? 30 : goyah(15)(i)));
  assert.equal(ragu.alih, 1);
  const pulih = mainkan(60, (i) => (i < 600 ? 30 : 8));
  assert.ok(!pulih.kunci && pulih.alih === 2, `sesudah ringan: ${pulih.alih} pergantian`);
});

test('pekerja pengurai tekstur dilepas sesudah memuat, dan tekstur yang datang belakangan tetap termuat', async (t) => {
  const dipakai = [], dilepas = [];
  t.mock.method(KTX2Loader.prototype, 'detectSupport', function () { return this; });
  t.mock.method(KTX2Loader.prototype, 'loadAsync', async function () { dipakai.push(this); return new Texture(); });
  t.mock.method(KTX2Loader.prototype, 'dispose', function () { dilepas.push(this); });
  await Promise.all([pohon.muatKtx2(null, 'a'), pohon.muatKtx2(null, 'b')]);
  assert.equal(dipakai[0], dipakai[1], 'satu pemuat untuk semua tekstur');
  pohon.lepasKtx2();
  pohon.lepasKtx2();
  assert.deepEqual(dilepas, [dipakai[0]]);
  assert.ok(await pohon.muatKtx2(null, 'c'));
  assert.notEqual(dipakai[2], dipakai[0], 'pemuat yang sudah dilepas tidak dipakai lagi');
  pohon.lepasKtx2();
});
