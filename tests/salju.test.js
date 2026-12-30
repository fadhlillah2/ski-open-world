import test from 'node:test';
import assert from 'node:assert/strict';
import { buatSalju } from '../public/js/efek/salju.js';
import { buatAcak } from '../public/js/fisika/mat.js';

Math.random = buatAcak(1); // semburannya acak: tanpa benih, batas statistik di bawah sesekali terlewati

// Yang diuji hanya sisi CPU: cap jejak dan keadaan lahir partikel. WebGL diganti tiruan yang menerima semua panggilan.
const sumber = []; // GLSL yang disusun lewat WebGL langsung
const gl = new Proxy({}, { get: (_, nama) => (/^[A-Z0-9_]+$/.test(nama) ? 1 : nama === 'shaderSource' ? (_s, isi) => sumber.push(isi) : () => ({})) });
const renderer = new Proxy({ extensions: { has: () => true }, capabilities: { reversedDepthBuffer: false } }, { get: (o, nama) => o[nama] ?? (nama === 'getContext' ? () => gl : () => null) });
const LERENG = 0.25; // turun ke arah z negatif
const panjang = Math.hypot(1, LERENG), medan = {
  tinggi: (x, z) => LERENG * z,
  normal(x, z, o) { o[0] = 0; o[1] = 1 / panjang; o[2] = -LERENG / panjang; return o; },
};
const uniformPasca = Object.fromEntries(['tDalam', 'ukuranDalam', 'ukuranLayar', 'dekatJauh', 'vpLalu', 'ranaDt', 'tEksposur'].map((n) => [n, { value: null }]));

// Satu detik bergerak lurus ke arah -z: arah = belokan ski dari arah gerak (rad), tepi = sudut tepi (rad).
function luncur({ laju = 12, arah = 0, tepi = 0, kontak = true, beban = 0.8 }) {
  const salju = buatSalju({ renderer, medan, uniformPasca }), caps = [];
  salju.jejak.cap = (...a) => caps.push(a);
  const quat = [0, Math.sin(arah / 2), 0, Math.cos(arah / 2)], selip = laju * Math.sin(arah);
  for (let i = 0; i <= 60; i++) {
    const z = -laju * i / 60, ski = (x) => ({ pos: [x, medan.tinggi(x, z), z], quat, tepi, beban, selip, laju, kontak, tenggelam: 0.01 });
    salju.tulis('uji', { ski: { ki: ski(-0.15), ka: ski(0.15) }, tanah: { giling: 1, bubuk: 0, gundukan: 0, es: 0 }, pos: [0, medan.tinggi(0, z), z], kec: [0, 0, -laju], arah: 0, geser: selip, kejadian: [], diUdara: !kontak });
  }
  // Tinggi puncak di atas tanah tempat lahirnya, dengan hambatan udara sebanding laju.
  const puncak = (v, k) => (v > 0 ? v / k - 9.81 / k ** 2 * Math.log(1 + v * k / 9.81) : 0);
  const n = medan.normal(0, 0, []), partikel = (jala) => {
    const d = jala.geometry.getAttribute('aAwal').data.array, isi = [];
    for (let o = 0; o < d.length; o += 14) if (d[o + 3] > -1) isi.push({ puncak: puncak(d[o + 4] * n[0] + d[o + 5] * n[1] + d[o + 6] * n[2], d[o + 9]), umur: d[o + 7], ukuran: d[o + 8], samping: d[o + 4] });
    return isi;
  };
  const kabut = partikel(salju.bagian.kabut), butir = partikel(salju.bagian.butir);
  salju.dispose();
  return { caps, kabut, butir, tertinggi: Math.max(0, ...kabut.map((p) => p.puncak), ...butir.map((p) => p.puncak)) };
}
// Keadaan pemain yang meluncur ke arah -z dengan badan di (x, z); isi menimpa bagian mana pun.
function sikap(x, z, { laju = 12, arah = 0, tepi = 0, beban = 0.8, bubuk = 0, ...isi } = {}) {
  const quat = [0, Math.sin(arah / 2), 0, Math.cos(arah / 2)], selip = laju * Math.sin(arah);
  const ski = (dx) => ({ pos: [x + dx, medan.tinggi(x, z), z], quat, tepi, beban, selip, laju: laju * Math.cos(arah), kontak: true, tenggelam: 0.01 + 0.2 * bubuk });
  return { ski: { ki: ski(-0.15), ka: ski(0.15) }, tanah: { giling: 1 - bubuk, bubuk, gundukan: 0, es: 0 }, pos: [x, medan.tinggi(x, z), z], com: [x, medan.tinggi(x, z) + 0.3, z], kec: [0, 0, -laju], arah: 0, geser: selip, kejadian: [], diUdara: false, ...isi };
}
function rakit(opsi) {
  const salju = buatSalju({ renderer, medan, uniformPasca, ...opsi }), caps = [], kamera = { x: 0, y: 0, z: 0 };
  salju.jejak.cap = (...a) => caps.push(a);
  const isi = ['kabut', 'butir'].map((n) => salju.bagian[n].geometry.getAttribute('aAwal').data.array);
  return { salju, caps, kamera, isi, langkah: (dt) => salju.langkah(dt, { position: kamera, getWorldPosition: (v) => v.copy(kamera) }),
    lahir: (sejak) => isi.reduce((n, d) => { for (let o = 3; o < d.length; o += 14) if (d[o] >= sejak - 1e-6 && d[o] >= 0) n++; return n; }, 0) };
}
// cap(jenis, x, z, ax, az, depan, belakang, sapu, setengah lebar, dalam, tumpukan kiri, tumpukan kanan, ...)
const akhir = (r) => r.caps.at(-1);

test('Menikung bersih meninggalkan alur sempit, menyelip meninggalkan bidang dangkal bergundukan di sisi luar saja', () => {
  const bersih = akhir(luncur({ tepi: 0.9 })), selip = akhir(luncur({ arah: 0.5, tepi: 0.4 })), balik = akhir(luncur({ arah: -0.5, tepi: -0.4 }));
  assert.ok(bersih[8] < 0.045 && Math.abs(bersih[7]) < 1e-3, `alur bersih selebar ${2 * bersih[8]} m`);
  assert.ok(Math.max(bersih[10], bersih[11]) < 0.006, 'alur bersih nyaris tanpa gundukan');
  assert.ok(Math.abs(selip[7]) > 0.05, 'ski yang menyelip menyapu ke samping');
  assert.ok(selip[9] < bersih[9], 'bidang kikisan lebih dangkal daripada alur tepi');
  for (const c of [selip, balik]) {
    const [dalam, luar] = [c[10], c[11]].sort((a, b) => a - b);
    assert.ok(luar > 0.01 && dalam < luar * 0.1, `gundukan ${dalam} dan ${luar}`);
  }
  assert.ok((selip[10] > selip[11]) !== (balik[10] > balik[11]), 'gundukan pindah sisi mengikuti arah selip');
});

test('Semburan rendah di belokan biasa, setinggi badan saat mengerem, dan tidak ada saat di udara', () => {
  const biasa = luncur({ arah: 0.08, tepi: 0.5 }), rem = luncur({ arah: 0.8, tepi: 0.7, beban: 1.4 }), udara = luncur({ arah: 0.8, tepi: 0.7, kontak: false });
  assert.ok(biasa.kabut.length > 20 && biasa.butir.length > 200, `${biasa.kabut.length} gumpal, ${biasa.butir.length} butir`);
  assert.ok(biasa.tertinggi < 0.6, `belokan biasa setinggi ${biasa.tertinggi} m`);
  assert.ok(rem.tertinggi > 0.8 && rem.tertinggi < 1.8, `mengerem setinggi ${rem.tertinggi} m`);
  assert.ok(rem.kabut.length > 2 * biasa.kabut.length);
  assert.equal(udara.kabut.length + udara.butir.length + udara.caps.length, 0);
  // Acuan rekaman: awan habis dalam ±1 detik, dan sebagian besar gumpalnya kecil.
  for (const r of [biasa, rem]) {
    assert.ok(Math.max(...r.kabut.map((p) => p.umur)) < 1.7);
    assert.ok(r.kabut.filter((p) => p.ukuran < 0.24).length > 0.7 * r.kabut.length);
  }
});

test('Awan belokan menyebar ke luar jauh lebih cepat daripada naik, dan ski datar tetap beralur', () => {
  const r = rakit(), bidangNormal = medan.normal(0, 0, []);
  for (let i = 0; i <= 60; i++) { r.salju.tulis('uji', sikap(0, -14 * i / 60, { laju: 14, arah: 0.04, tepi: 0.6 }), { dt: 1 / 60 }); r.langkah(1 / 60); }
  let keluar = 0, naik = 0, n = 0;
  for (let o = 0, d = r.isi[0]; o < d.length; o += 14) if (d[o + 3] >= 0) { keluar += Math.abs(d[o + 4]); naik += d[o + 4] * bidangNormal[0] + d[o + 5] * bidangNormal[1] + d[o + 6] * bidangNormal[2]; n++; }
  r.salju.dispose();
  assert.ok(n > 30 && keluar > 4 * naik, `${n} gumpal, keluar ${(keluar / n).toFixed(2)} m/s, naik ${(naik / n).toFixed(2)} m/s`);
  const datar = akhir(luncur({ tepi: 0 }));
  assert.ok(datar[9] >= 0.005, `alur ski datar sedalam ${datar[9]} m`);
});

test('Belokan mencongkel bongkah yang terlempar ke luar belokan dan segera jatuh', () => {
  for (const luar of [1, -1]) {
    const bongkah = luncur({ arah: 0.3 * luar, tepi: 0.5 * luar }).butir.filter((p) => p.ukuran > 0.012);
    assert.ok(bongkah.length > 5, `${bongkah.length} bongkah`);
    assert.ok(bongkah.every((p) => p.samping * luar > 0), 'semuanya ke sisi luar');
    assert.ok(bongkah.every((p) => p.puncak < 0.6), 'melengkung rendah, bukan melayang');
  }
});

test('Di kursi, kabin, dan rel ski tidak menyentuh salju: tanpa jejak dan semburan; T-bar tetap berjejak', () => {
  const jalan = (jenis) => {
    const r = rakit();
    for (let i = 0; i <= 30; i++) { r.salju.tulis('uji', sikap(0, -0.2 * i, { arah: 0.8, tepi: 0.5, menumpang: { jenis } })); r.langkah(1 / 60); }
    return { cap: r.caps.length, partikel: r.lahir(0) };
  };
  for (const jenis of ['kursi', 'gondola', 'rail', 'box']) assert.deepEqual(jalan(jenis), { cap: 0, partikel: 0 }, jenis);
  assert.ok(jalan('tarik').cap >= 60 && jalan('tarik').partikel > 0);
});

test('Di salju dalam partikel yang masih hidup tidak ditimpa', () => {
  const r = rakit(), dt = 1 / 30;
  let lama = r.isi.map((d) => d.slice()), ditimpa = 0, lahir = 0;
  for (let i = 0; i < 150; i++) {
    for (const [id, z] of [['pemain', 0], ['perekam', 5]]) r.salju.tulis(id, sikap(0, z - 0.4 * i, { arah: 0.2 * Math.sin(i / 8), tepi: 0.5, bubuk: 1 }), { dt });
    r.isi.forEach((d, j) => { const l = lama[j]; for (let o = 0; o < d.length; o += 14) if (d[o + 3] !== l[o + 3] || d[o + 10] !== l[o + 10]) { lahir++; if (l[o + 3] + l[o + 7] > (i + 1) * dt) ditimpa++; } l.set(d); });
    r.langkah(dt);
  }
  assert.ok(lahir > 20000, `${lahir} lahir`);
  assert.ok(ditimpa < 0.03 * lahir, `${ditimpa} dari ${lahir} ditimpa selagi hidup`);
});

test('Semburan bubuk pulih dalam 2 detik sesudah keramaian yang melebihi cincin partikel', () => {
  // Gumpal bubuk satu pemain selama sedetik; sebelumnya delapan orang mengerem di jalur giling selama `ramai` detik lalu pergi.
  const gumpal = (ramai) => {
    const r = rakit({ mutu: 'ringan' });
    let t = 0, z = 0;
    const maju = (detik, tulis) => { for (const akhir = t + detik; t < akhir - 1e-6; t += 1 / 60) { z -= 14 / 60; tulis?.(); r.langkah(1 / 60); } };
    maju(ramai, () => { for (let i = 0; i < 8; i++) r.salju.tulis(`rem${i}`, sikap(i * 4, z, { laju: 14, arah: 0.8, tepi: 0.7, beban: 1.4 }), { dt: 1 / 60 }); });
    maju(2);
    const sejak = t;
    maju(1, () => r.salju.tulis('bubuk', sikap(0, z, { laju: 14, tepi: 0.3, bubuk: 1 }), { dt: 1 / 60 }));
    const n = r.lahir(sejak);
    r.salju.dispose();
    return n;
  };
  const sepi = gumpal(0), pulih = gumpal(10);
  assert.ok(sepi > 200 && pulih > 0.5 * sepi, `${pulih} partikel sesudah ramai, ${sepi} tanpa keramaian`);
});

test('Dipindah atau lama tak ditulis: tanpa semburan, jejak, atau pita penyambung', () => {
  for (const [laju, pindah] of [[0, 0.47], [7.4, 2.2]]) {
    const r = rakit(), dt = 1 / 60;
    let z = 0;
    for (let i = 0; i < 60; i++) { r.salju.tulis('uji', sikap(0, z, { laju, arah: 0.4, tepi: 0.4 }), { dt }); r.langkah(dt); z -= laju * dt; }
    const cap = r.caps.length, pita = r.salju.pita.geometry.instanceCount;
    r.salju.tulis('uji', sikap(pindah, z, { laju, arah: 0.4, tepi: 0.4 }), { dt });
    assert.equal(r.lahir(1), 0, `geser ${pindah} m menyemburkan ${r.lahir(1)} partikel`);
    assert.equal(r.caps.length, cap);
    assert.equal(r.salju.pita.geometry.instanceCount, pita);
  }
});

test('Mode foto: kamera terbang jauh lalu kembali, jejak di sekitar pemain tidak dihapus', () => {
  const r = rakit();
  r.kamera.x = 500; r.langkah(0);
  assert.equal(r.salju.jejak.pusat.x, 500, 'panggilan pertama tetap memusatkan');
  r.langkah(1 / 60);
  r.kamera.x = 600; r.langkah(0);
  assert.equal(r.salju.jejak.pusat.x, 500);
  r.langkah(1 / 60);
  assert.equal(r.salju.jejak.pusat.x, 600);
});

test('Bidang selip dan bekas badan sama di 30, 60, dan 144 fps', () => {
  const selip = (fps) => {
    const r = rakit();
    for (let i = 0; i <= fps; i++) r.salju.tulis('uji', sikap(0, -10 * i / fps, { laju: 10, arah: 0.35, tepi: 0.4 }), { dt: 1 / fps });
    return r.caps.at(-1)[15];
  };
  const badan = (fps) => {
    const r = rakit();
    for (let i = 0; i <= 2 * fps; i++) r.salju.tulis('uji', sikap(0, -1.5 * i / fps, { laju: 1.5, jatuh: true, faseJatuh: 'luncur' }), { dt: 1 / fps });
    return r.caps.length;
  };
  assert.ok(selip(30) > 0.9, `licin ${selip(30)}`);
  assert.ok(badan(30) > 50, `${badan(30)} cap badan`);
  for (const fps of [60, 144]) {
    assert.ok(Math.abs(selip(fps) - selip(30)) < 0.02, `licin ${selip(fps)} di ${fps} fps`);
    assert.ok(Math.abs(badan(fps) - badan(30)) < 0.2 * badan(30), `${badan(fps)} cap badan di ${fps} fps`);
  }
});

test('Acak semburan mengikuti benih yang dipasang sesudah modulnya dimuat', () => {
  const asli = Math.random, jalan = () => { let s = 1; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; const r = rakit(); for (let i = 0; i < 20; i++) r.salju.tulis('uji', sikap(0, -0.2 * i, { arah: 0.8, tepi: 0.5 })); return r.isi.map((d) => [...d]); };
  try { assert.deepEqual(jalan(), jalan()); } finally { Math.random = asli; }
});

test('Bekas tongkat cekungan dangkal di jalur keras, lubang dalam yang melebar di bubuk', () => {
  const lubang = (bubuk) => {
    const r = rakit(), tongkat = (h) => ({ pos: [0.5, 1.2 + h, 0], quat: [0, 0, 0, 1] });
    for (const h of [0.2, 0]) r.salju.tulis('uji', sikap(0, 0, { bubuk }), { pose: { tongkat: { ki: tongkat(h) } } });
    const [, , , , , , , , jari, dalam] = r.caps.find((c) => c[0] === 2);
    return { jari, dalam };
  };
  const keras = lubang(0), lunak = lubang(1);
  assert.ok(keras.dalam > 0.001 && keras.dalam < 0.01, `${keras.dalam} m di jalur keras`);
  assert.ok(lunak.dalam > 0.1 && lunak.jari >= lunak.dalam, `${lunak.dalam} m sejari-jari ${lunak.jari} m di bubuk`);
});

test('Ski yang terangkat mendangkalkan alurnya berangsur, dan salju lebih dalam tertekan lebih lama', () => {
  // Kedalaman alur ski kanan di tiap titik sepanjang lintasan, selagi ski itu diangkat setinggi `puncak` lalu ditapakkan lagi.
  const alur = (bubuk, puncak) => {
    const r = rakit(), dalam = new Map();
    for (let i = 0; i <= 120; i++) {
      const k = sikap(0, -12 * i / 60, { bubuk }), angkat = i > 40 && i < 70 ? puncak * Math.sin(Math.PI * (i - 40) / 30) ** 2 : 0, n = medan.normal(0, 0, []);
      // Letak menapak di fisika/ski.js: 0,02 m di atas salju dikurangi benamannya.
      for (const o of [k.ski.ki, k.ski.ka]) for (let j = 0; j < 3; j++) o.pos[j] += n[j] * (0.015 - 0.7 * o.tenggelam + (o === k.ski.ka ? angkat : 0));
      k.ski.ka.kontak = angkat < 0.01;
      r.caps.length = 0;
      r.salju.tulis('uji', k);
      for (const [, x, z, , , depan, belakang, , , d, , , , , , , perdalam] of r.caps) if (x > 0) {
        for (let q = Math.ceil((-z - 0.78) * 20); q <= (-z + depan) * 20; q++) if (q / 20 >= -z + belakang) dalam.set(q, perdalam ? Math.max(d, dalam.get(q) ?? 0) : d);
      }
    }
    return Array.from({ length: 360 }, (_, i) => (dalam.get(i + 20) ?? 0) / dalam.get(20)); // tiap 5 cm
  };
  const keras = alur(0, 0.045);
  assert.ok(Math.min(...keras) < 0.01, 'alur hilang selagi ski di atas salju');
  for (const d of [keras, keras.toReversed()]) {
    const habis = d.findIndex((v) => v < 0.05), utuh = d.slice(0, habis).findLastIndex((v) => v > 0.95);
    assert.ok((habis - utuh) * 0.05 >= 0.5, `peralihan ${((habis - utuh) * 0.05).toFixed(2)} m`);
    for (let i = utuh; i < habis; i++) assert.ok(Math.abs(d[i + 1] - d[i]) < 0.25, `loncat ${d[i].toFixed(2)} ke ${d[i + 1].toFixed(2)}`);
  }
  assert.ok(Math.min(...alur(1, 0.045)) > 0.5, 'di bubuk ski yang terangkat 4,5 cm tetap beralur');
});

test('Ski terangkat di laju tinggi tidak memenuhi penampung cap', () => {
  const r = rakit(), dt = 1 / 30;
  let maks = 0;
  for (let i = 0; i < 20; i++) {
    const k = sikap(0, -40 * dt * i, { laju: 40, bubuk: 1 });
    for (const o of [k.ski.ki, k.ski.ka]) o.pos[1] += 0.03 - 0.7 * o.tenggelam;
    r.caps.length = 0;
    r.salju.tulis('uji', k, { dt });
    maks = Math.max(maks, r.caps.length);
  }
  // Penampungnya 1024: tujuh orang mendarat bersama, tiap cap digandakan sampai empat kali di sudut petak.
  assert.ok(maks > 2 && maks * 7 * 4 < 1024, `${maks} cap per orang`);
});

test('Salju yang baru turun di jalur giling tidak menjadikan jejaknya alur bubuk', () => {
  const r = rakit(), cap = (cuaca) => { r.salju.langkah(1 / 60, { position: r.kamera, getWorldPosition: (v) => v.copy(r.kamera) }, { salju: cuaca, angin: [0, 0, 0], kristal: 0, tertiup: 0, kabin: false }); r.caps.length = 0; for (let i = 0; i < 20; i++) r.salju.tulis('uji', sikap(0, -0.2 * i)); return akhir(r); };
  const bersih = cap(0), salju = cap(1);
  assert.ok(salju[9] >= bersih[9] && salju[9] < 1.6 * bersih[9], `${salju[9]} m saat hujan salju lawan ${bersih[9]} m`);
  assert.ok(salju[8] < 1.2 * bersih[8], `setengah lebar ${salju[8]} m lawan ${bersih[8]} m`);
});

test('Shader jejak tidak memangkatkan bilangan negatif', () => {
  rakit();
  const cap = sumber.filter((s) => s.includes('gundukan'));
  assert.ok(cap.length > 0);
  for (const s of cap) assert.doesNotMatch(s, /pow\(\(/);
});
