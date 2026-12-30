import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { buatSki, MASUKAN_KOSONG } from '../public/js/fisika/ski.js';
import { buatAcak, qBalik, qPutar } from '../public/js/fisika/mat.js';
import { buatPilot } from '../public/js/fisika/pilot.js';
import { muatMedan } from '../public/js/dunia/medan.js';
import { buatKamera } from '../public/js/kamera/ikut.js';
import { buatRintangan } from '../public/js/inti/rintangan.js';
import { buatSistemLift } from '../public/js/lift/lift.js';
import { buatMedanUji } from '../public/js/lift/medan-uji.js';

const DT = 1 / 60;
// Lereng menurun ke selatan dengan gelombang; pohon berdiri berjajar di kedua sisi jalur.
function buatMedan(miring = 0.27) {
  const tinggi = (x, z) => -miring * z + 1.6 * Math.sin(z / 37) + 0.9 * Math.sin(x / 23 + z / 61) + 0.0012 * x * x;
  return {
    tinggi,
    normal(x, z, o) {
      const e = 0.5, a = tinggi(x - e, z) - tinggi(x + e, z), b = tinggi(x, z - e) - tinggi(x, z + e), l = Math.hypot(a, 2 * e, b);
      o[0] = a / l; o[1] = (2 * e) / l; o[2] = b / l;
      return o;
    },
    permukaan: (x, z, o) => Object.assign(o, { giling: 1, bubuk: 0, gundukan: 0, es: 0, batu: 0, hutan: 0 }),
  };
}
const garis = Array.from({ length: 200 }, (_, i) => [18 * Math.sin(i / 9), i * 6]);
const maju = (q) => [-2 * (q[0] * q[2] + q[3] * q[1]), -2 * (q[1] * q[2] - q[3] * q[0]), -(1 - 2 * (q[0] * q[0] + q[1] * q[1]))];

function main(detik, tiap, { kecepatan = 12, benih = 7, ubah, terdekat, atur } = {}) {
  const medan = buatMedan(), ski = buatSki({ medan }), pilot = buatPilot({ garis, lebar: 30, gaya: { kecepatan, benih } });
  ski.taruh(0, 0, Math.PI, 4);
  const kam = buatKamera({ medan, benih, terdekat });
  Object.assign(kam.atur, atur);
  for (let i = 0; i < detik * 60; i++) {
    const m = { ...pilot.langkah(DT, ski.keadaan) };
    ubah?.(m, i / 60);
    const k = ski.langkah(DT, m);
    kam.langkah(DT, k);
    tiap(kam, k, i / 60, medan);
  }
}
// Pengali titik (setengah tinggi bingkai dari tengah) oleh lengkung lensa di render/pasca.js: distorsi 0,30, sudut bingkainya tetap.
function lengkung(x, y) {
  const s0 = Math.hypot(x, y), R = (16 / 9) ** 2 + 1;
  let s = s0;
  for (let i = 0; i < 40; i++) s = (1.3 * s0) / (1 + (0.3 * s * s) / R);
  return s0 > 1e-6 ? s / s0 : 1.3;
}
// Letak pemain di gambar sesudah lengkung lensa, dalam pecahan setengah bingkai dari tengah (1 = tepi). naik = meter di atas titik beratnya.
function diBingkai(kam, k, naik = 0) {
  const d = [0, 1, 2].map((i) => k.com[i] + (i === 1 ? naik : 0) - kam.pos[i]), [x, y, z, w] = kam.quat;
  const kanan = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)], atas = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
  const f = maju(kam.quat), dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2], t = Math.tan((kam.fov * Math.PI) / 360);
  const datar = dot(kanan) / dot(f) / t, tegak = dot(atas) / dot(f) / t, kali = lengkung(datar, tegak);
  return [(datar * kali) / (16 / 9), tegak * kali, dot(f)];
}

for (const [nama, kecepatan, benih] of [['santai', 9, 3], ['sedang', 13, 7], ['laju', 18, 11]]) {
  test(`perekam mengikuti pemain ${nama} dan menjaganya di dalam bingkai`, () => {
    const jarak = [], tepi = []; let putusan = 0, luar = 0;
    main(60, (kam, k, t, medan) => {
      assert.ok(kam.pos.every(Number.isFinite) && kam.quat.every(Number.isFinite));
      assert.ok(kam.pos[1] > medan.tinggi(kam.pos[0], kam.pos[2]) + 0.6, `kamera menembus salju di ${t}`);
      if (t < 3) return;
      if (kam.potong) putusan++;
      const [x, y, z] = diBingkai(kam, k);
      jarak.push(kam.jarakPemain); tepi.push(Math.max(Math.abs(x), Math.abs(y)));
      if (z < 0 || Math.max(Math.abs(x), Math.abs(y)) > 0.95) luar++;
    }, { kecepatan, benih });
    jarak.sort((a, b) => a - b); tepi.sort((a, b) => a - b);
    const p = (a, q) => a[Math.floor(a.length * q)];
    assert.equal(putusan, 0, 'gambar tidak boleh terpotong saat meluncur biasa');
    assert.ok(p(jarak, 0.05) > 2.8 && p(jarak, 0.5) > 4 && p(jarak, 0.5) < 9 && p(jarak, 0.95) < 15, `jarak ${p(jarak, 0.05)} ${p(jarak, 0.5)} ${p(jarak, 0.95)}`);
    assert.ok(luar < jarak.length * 0.005, `di luar bingkai ${luar}`);
    assert.ok(p(tepi, 0.5) < 0.45, `median dari tengah ${p(tepi, 0.5)}`);
  });
}

// Batasnya dari rekaman asli: guling p95 sampai 80 derajat/detik dan geleng p95 60-156 (ACUAN v2). Tanpa guncangan harus jauh lebih tenang.
for (const [guncangan, p95, maks] of [[1, 1.6, 3], [0, 1.2, 2]]) test(`pandangan tidak berputar cukup cepat untuk membuat mual, guncangan ${guncangan}`, () => {
  let lalu; const laju = [];
  main(40, (kam) => {
    if (lalu) {
      const d = Math.abs(kam.quat.reduce((s, v, i) => s + v * lalu[i], 0));
      laju.push((2 * Math.acos(Math.min(1, d))) / DT);
    }
    lalu = [...kam.quat];
  }, { atur: { guncangan } });
  laju.sort((a, b) => a - b);
  assert.ok(laju[Math.floor(laju.length * 0.95)] < p95, `laju putar p95 ${laju[Math.floor(laju.length * 0.95)]}`);
  assert.ok(laju.at(-1) < maks, `laju putar maks ${laju.at(-1)}`);
});

// Senggolan tangan mengubah laju geleng seketika. Ia harus ikut setelan guncangan: nol berarti tidak ada sama sekali, separuh berarti separuhnya.
test('senggolan kamera mengikuti setelan guncangan sampai benar-benar nol', () => {
  const sentak = (guncangan) => {
    let maks = 0;
    for (const benih of [1, 2, 3, 4]) {
      let arah, laju;
      main(90, (kam) => {
        const f = maju(kam.quat), a = Math.atan2(-f[0], -f[2]);
        if (kam.potong) { arah = laju = undefined; return; }
        const l = arah === undefined ? undefined : Math.atan2(Math.sin(a - arah), Math.cos(a - arah)) / DT;
        if (laju !== undefined) maks = Math.max(maks, Math.abs(l - laju));
        arah = a; laju = l;
      }, { benih, atur: { guncangan } });
    }
    return maks;
  };
  const penuh = sentak(1), separuh = sentak(0.5), nol = sentak(0);
  assert.ok(penuh > 1, `senggolan tak terjadi di uji ini: ${penuh}`);
  assert.ok(nol < 0.25, `guncangan 0 masih menyentak ${nol} rad/detik`);
  assert.ok(separuh < 0.6 * penuh + nol, `guncangan 0,5 menyentak ${separuh} dari ${penuh}`);
});

test('pemain berhenti mendadak: perekam ikut berhenti tanpa menabrak', () => {
  let dekat = Infinity, akhir;
  main(16, (kam, k, t) => {
    if (t > 6) dekat = Math.min(dekat, kam.jarakPemain);
    akhir = [kam.perekam.laju, kam.jarakPemain, k.laju];
  }, { ubah: (m, t) => { if (t > 6) { m.rem = 1; m.belok = 0.4; m.dorong = 0; } } });
  assert.ok(akhir[2] < 0.5, 'pemain berhenti');
  assert.ok(akhir[0] < 0.6, `perekam masih melaju ${akhir[0]}`);
  assert.ok(dekat > 1.2, `terdekat ${dekat}`);
});

test('pandangan manual kembali sesudah dilepas; pemain dipindah memotong gambar', () => {
  const medan = buatMedan(), ski = buatSki({ medan });
  ski.taruh(0, 0, Math.PI, 0);
  const kam = buatKamera({ medan });
  const jalan = (n, o) => { for (let i = 0; i < n; i++) kam.langkah(DT, ski.langkah(DT), o); return diBingkai(kam, ski.keadaan); };
  jalan(60);
  const [x] = jalan(40, { lihatX: 2 });
  assert.ok(Math.abs(x) > 1 || jalan(0)[2] < 0, `pandangan harus berpaling (${x})`);
  assert.ok(Math.abs(jalan(300)[0]) < 0.6);
  ski.taruh(60, 300, Math.PI, 0);
  kam.langkah(DT, ski.langkah(DT));
  assert.equal(kam.potong, true);
  assert.ok(kam.jarakPemain < 12 && diBingkai(kam, ski.keadaan)[2] > 0);
});

test('lift, orang pertama, dan kamera bebas', () => {
  const medan = buatMedan(), ski = buatSki({ medan });
  ski.taruh(0, 200, 0, 0);
  const kam = buatKamera({ medan }), d = ski.tumpangi({ jenis: 'kursi', pos: [0, medan.tinggi(0, 200) + 4, 200], arah: 0 });
  let potong = 0;
  for (let i = 0; i < 1200; i++) {
    d.pos[2] -= 4 * DT; d.pos[1] = medan.tinggi(0, d.pos[2]) + 4;
    kam.langkah(DT, ski.langkah(DT));
    if (i > 0 && kam.potong) potong++;
    assert.ok(Math.hypot(kam.pos[0] - d.pos[0], kam.pos[1] - d.pos[1], kam.pos[2] - d.pos[2]) < 2, 'kamera duduk di kursi yang sama');
  }
  assert.equal(potong, 0);
  assert.equal(kam.suasana, 'lift');
  assert.equal(kam.perekam.menumpang.jenis, 'kursi');
  const lensa = [...kam.pos];
  kam.langkah(DT, ski.langkah(DT), { mode: 'bebas' });
  assert.ok(Math.hypot(...kam.pos.map((v, i) => v - lensa[i])) < 0.1, 'mode foto di lift berangkat dari lensa yang sama');
  ski.turun(2);
  kam.langkah(DT, ski.langkah(DT), { mode: 'pertama' });
  assert.equal(kam.perekam, null);
  assert.ok(Math.hypot(kam.pos[0] - ski.keadaan.com[0], kam.pos[2] - ski.keadaan.com[2]) < 0.5);
  const awal = [...kam.pos];
  for (let i = 0; i < 60; i++) kam.langkah(DT, ski.keadaan, { mode: 'bebas', bebas: { maju: 0, samping: 0, naik: 1 } });
  assert.ok(kam.pos[1] > awal[1] + 4);
});

for (const jenis of ['kursi', 'gondola', 'tarik']) {
  test(`${jenis}: perekam antre, menumpang di tempatnya sendiri, dan turun tanpa potongan gambar`, () => {
    const medan = buatMedanUji(), sistem = buatSistemLift(medan), ski = buatSki({ medan });
    const mulut = sistem.mulutAntre(jenis), dt = 1 / 30;
    ski.taruh(mulut.x, mulut.z, mulut.arah, 0);
    const kam = buatKamera({ medan });
    for (let i = 0; i < 30; i++) kam.langkah(dt, ski.langkah(dt));
    const k = ski.keadaan, r = kam.perekam;
    sistem.antre(jenis, 'pemain', { pos: k.pos, arah: k.arah });
    sistem.antre(jenis, 'perekam', { pos: r.pos, arah: r.arah, bersama: 'pemain' });
    let naik = false, putusan = 0, lalu = null, sesudah = 0, jarakAntre = 0;
    for (let i = 0; i < 40000 && sesudah < 200; i++) {
      for (const e of sistem.langkah(dt)) if (e.jenis === 'turun' && e.id === 'pemain') ski.turun(e.kecepatan);
      const d = sistem.dudukan('pemain'), teman = sistem.dudukan('perekam');
      if (d) { if (naik) Object.assign(ski.keadaan.menumpang, d.tumpang, { awal: false }); else ski.tumpangi(d.tumpang); naik = true; }
      kam.langkah(dt, ski.langkah(dt), { teman });
      if (kam.potong) putusan++;
      if (lalu) assert.ok(Math.hypot(...kam.pos.map((v, j) => v - lalu[j])) < 0.45, `kamera melompat di langkah ${i}`);
      lalu = [...kam.pos];
      if (teman) {
        assert.equal(kam.suasana, 'lift');
        // Di antrean ia mundur supaya temannya masuk bingkai; begitu menumpang ia persis di tempatnya.
        if (teman.fase === 'menumpang') assert.ok(Math.hypot(r.pos[0] - teman.pos[0], r.pos[1] - teman.pos[1], r.pos[2] - teman.pos[2]) < 0.05, 'perekam di tempatnya');
        assert.ok(Math.hypot(kam.pos[0] - r.pos[0], kam.pos[2] - r.pos[2]) < 1.2 && kam.pos[1] > r.pos[1] + 0.8, 'kamera di atas badannya');
        if (teman.fase === 'baris') jarakAntre = Math.max(jarakAntre, kam.jarakPemain);
        if (teman.fase === 'menumpang' && k.menumpang) assert.ok(Math.hypot(kam.pos[0] - k.com[0], kam.pos[2] - k.com[2]) > 0.8, 'lensa menempel ke teman');
      } else if (!d) sesudah++;
    }
    assert.ok(jarakAntre > 1.6 && jarakAntre < 3.5, `jarak di antrean ${jarakAntre.toFixed(1)} m`);
    assert.equal(putusan, 0);
    assert.equal(sesudah, 200, 'perjalanan selesai');
    assert.equal(kam.suasana, 'ikut');
  });
}

// Badan perekam digambar tanpa pinggang: bukaan celananya 0,84 m di atas telapak, 0,2 m dari sumbu badan.
const kakiTampak = (kam) => [0, 1, 2, 3, 4, 5, 6, 7].some((n) => {
  const { pos: p, com: c } = kam.perekam, sudut = (n * Math.PI) / 4, naik = [0, 1, 2].map((i) => (c[i] - p[i]) * 0.9);
  const [x, y, f] = diBingkai(kam, { com: [p[0] + naik[0] + 0.2 * Math.cos(sudut), p[1] + naik[1], p[2] + naik[2] + 0.2 * Math.sin(sudut)] });
  return f > 0 && Math.abs(x) < 1 && Math.abs(y) < 1;
});

test('turun dari lift: pemain tetap di bingkai sejak tiba sampai 3 detik sesudah lepas, juga saat waktu dipercepat', () => {
  const medan = buatMedanUji(), gagal = [];
  for (const [jenis, kali, lain] of [['kursi', 1], ['kursi', 1, [0, 3]], ['tarik', 1], ['gondola', 1], ['gondola', 3]]) for (let benih = 1; benih <= 6; benih++) {
    const sistem = buatSistemLift(medan), ski = buatSki({ medan }), k = ski.keadaan, l = sistem.ambilLift(jenis), kam = buatKamera({ medan, benih }), nyata = 1 / 30;
    ski.taruh(0, 0, 0, 0);
    kam.langkah(nyata, ski.langkah(nyata));
    // Pasangan itu ditaruh di wahana yang sedang naik; perekam di gondola duduk di tempat 1, temannya di 3.
    const i = l.isi.findIndex((_, n) => sistem.dudukkan(jenis, 'pemain', n, jenis === 'tarik' ? 0 : jenis === 'kursi' ? 1 : 3));
    assert.ok(i >= 0 && sistem.dudukkan(jenis, 'perekam', i, jenis === 'kursi' ? 2 : 1));
    const orang = (lain ?? []).map((tempat) => { assert.ok(sistem.dudukkan(jenis, `lain${tempat}`, i, tempat)); return { id: `lain${tempat}`, keadaan: { pos: null, com: null } }; });
    let naik = false, tiba = false, lepas = 0, hilang = 0, lama = 0, putar = 0, kaki = 0, saatLepas = null, lalu = null;
    for (let n = 0; n < 40000 && lepas < 90; n++) {
      const fase = sistem.fase('pemain'), jelang = fase === 'menumpang' && l.tau.turun - sistem.wahana(l, i).tau < 5, dt = nyata * (fase && (tiba || jelang) ? kali : 1);
      for (const e of sistem.langkah(dt)) if (e.jenis === 'turun' && e.id === 'pemain') ski.turun(e.kecepatan);
      const d = sistem.dudukan('pemain'), teman = sistem.dudukan('perekam');
      if (d) { if (naik) Object.assign(k.menumpang, d.tumpang, { awal: false }); else ski.tumpangi(d.tumpang); naik = true; }
      for (const { id, keadaan } of orang) { const q = sistem.dudukan(id); keadaan.pos = q && [...q.pos]; keadaan.com = q && [q.pos[0], q.pos[1] + 1, q.pos[2]]; }
      kam.langkah(dt, ski.langkah(dt), { teman, orang, turun: jelang, dtNyata: d ? nyata : 0, kabin: teman?.mode === 'berdiri' ? sistem.wahana(l, teman.wahana) : null });
      tiba ||= !!d && d.fase !== 'menumpang';
      if (tiba) {
        const ada = [0.6, 0.2].every((h) => { const [x, y, f] = diBingkai(kam, k, h); return f > 0 && Math.abs(x) < 1 && Math.abs(y) < 1; });
        hilang = ada ? 0 : hilang + nyata; lama = Math.max(lama, hilang);
        if (!d) { lepas++; saatLepas ??= ada; }
        putar = Math.max(putar, (2 * Math.acos(Math.min(1, Math.abs(kam.quat.reduce((u, v, j) => u + v * lalu[j], 0))))) / nyata);
        kaki += kakiTampak(kam);
      }
      lalu = [...kam.quat];
    }
    if (lepas < 90 || lama > 1 || !saatLepas || putar > (lain ? 1.5 : 1.3) || kaki) gagal.push(`${jenis}${lain ? ' penuh' : ''} ${kali}x benih ${benih}: hilang terlama ${lama.toFixed(1)} detik, ${saatLepas ? 'ada' : 'tidak ada'} saat lepas, putaran ${putar.toFixed(2)} rad/detik, pangkal kaki terlihat ${kaki} langkah`);
  }
  assert.deepEqual(gagal, []);
});

test('pandangan yang ditundukkan pemain berhenti sebelum pangkal kaki perekam masuk bingkai', () => {
  const gagal = [];
  for (const [nama, lihatX, lihatY] of [['ke bawah', 0, -1.5], ['ke bawah sambil berputar', 1.2, -1.5]]) for (const miring of [0.1, 0.27, 0.6]) {
    const medan = buatMedan(miring), ski = buatSki({ medan }), pilot = buatPilot({ garis, lebar: 30, gaya: { kecepatan: 13, benih: 7 } }), kam = buatKamera({ medan }), dilepas = buatKamera({ medan });
    ski.taruh(0, 0, Math.PI, 4);
    let kaki = 0, rendah = 0;
    for (let i = 0; i < 1200; i++) {
      const k = ski.langkah(DT, pilot.langkah(DT, ski.keadaan));
      kam.langkah(DT, k, i > 120 ? { lihatX, lihatY } : {}); dilepas.langkah(DT, k);
      if (i > 120) { kaki += kakiTampak(kam) && !kakiTampak(dilepas); rendah = Math.min(rendah, Math.asin(maju(kam.quat)[1])); }
    }
    if (kaki || rendah > -0.7) gagal.push(`${nama}, lereng ${miring}: pangkal kaki terlihat ${kaki} langkah, tunduk terdalam ${rendah.toFixed(2)} rad`);
  }
  assert.deepEqual(gagal, []);
});

for (const depan of [2, 3, 5, 6]) test(`antrean dan kabin penuh, ${depan} orang di depan: lensa tidak masuk ke badan orang atau dinding`, () => {
  const medan = buatMedanUji(), sistem = buatSistemLift(medan), ski = buatSki({ medan }), dt = 1 / 30;
  const mulut = sistem.mulutAntre('gondola'), kam = buatKamera({ medan }), orang = [];
  const tambah = (id) => { sistem.antre('gondola', id, { pos: [mulut.x + 6 * Math.sin(mulut.arah), 0, mulut.z + 6 * Math.cos(mulut.arah)], arah: mulut.arah }); orang.push({ id, keadaan: { pos: null, com: [0, 0, 0] } }); };
  const majukan = () => {
    const kejadian = sistem.langkah(dt);
    for (const { id, keadaan } of orang) {
      const d = sistem.dudukan(id);
      keadaan.pos = d && [...d.pos];
      if (d) keadaan.com = [d.pos[0], d.pos[1] + 1, d.pos[2]];
    }
    return kejadian;
  };
  for (let i = 0; i < depan; i++) { tambah(`depan${i}`); for (let n = 0; n < 60; n++) majukan(); }
  ski.taruh(mulut.x, mulut.z, mulut.arah, 0);
  for (let i = 0; i < 30; i++) kam.langkah(dt, ski.langkah(dt));
  const k = ski.keadaan;
  sistem.antre('gondola', 'pemain', { pos: k.pos, arah: k.arah });
  sistem.antre('gondola', 'perekam', { pos: kam.perekam.pos, arah: kam.perekam.arah, bersama: 'pemain' });
  let naik = false, dekat = 9, dekatPintu = 9, ulurMaks = 0, siapa = '', langkah = 0, tembus = 0, lalu = null, menumpang = 0;
  for (let i = 0; i < 9000 && menumpang < 300; i++) {
    if (i % 60 === 30 && i < 400) tambah(`belakang${i}`);
    majukan();
    const d = sistem.dudukan('pemain'), teman = sistem.dudukan('perekam');
    if (naik) Object.assign(k.menumpang, d.tumpang, { awal: false }); else ski.tumpangi(d.tumpang);
    naik = true;
    const kabin = teman.wahana >= 0 ? sistem.wahana(sistem.ambilLift('gondola'), teman.wahana) : null;
    kam.langkah(dt, ski.langkah(dt), { teman, orang, kabin });
    if (kabin && teman.mode === 'berdiri') {
      const [x, , z] = qPutar([0, 0, 0], qBalik([0, 0, 0, 1], kabin.quat), kam.pos.map((v, j) => v - kabin.pos[j]));
      const luar = Math.max(-0.95 - x, x < 0.8 ? Math.abs(z) - 0.95 : x < 1.1 ? Math.abs(z) - 0.45 : 0);
      tembus = Math.max(tembus, luar);
    }
    if (teman.fase === 'menumpang') menumpang++;
    for (const { id, keadaan: { pos } } of orang) if (pos) {
      const j = Math.hypot(kam.pos[0] - pos[0], kam.pos[2] - pos[2], Math.max(kam.pos[1] - pos[1] - 1.7, 0));
      if (teman.fase === 'naik') dekatPintu = Math.min(dekatPintu, j);
      else if (j < dekat) { dekat = j; siapa = `${id} di langkah ${i}, ${teman.fase}`; }
    }
    const ulur = [kam.pos[0] - kam.perekam.pos[0], kam.pos[2] - kam.perekam.pos[2]]; // lensa terhadap badan perekamnya sendiri
    if (lalu) langkah = Math.max(langkah, Math.hypot(ulur[0] - lalu[0], ulur[1] - lalu[1]));
    lalu = ulur;
    if (teman.mode === 'berdiri') ulurMaks = Math.max(ulurMaks, Math.hypot(...ulur));
  }
  assert.equal(menumpang, 300);
  assert.ok(dekat > 0.7, `lensa ${dekat.toFixed(2)} m dari sumbu badan ${siapa}`); // badan berjari-jari kira-kira 0,25 m
  assert.ok(dekatPintu > 0.35, `lensa ${dekatPintu.toFixed(2)} m dari sumbu badan orang di pintu`);
  assert.ok(ulurMaks < 1.2, `lensa tertinggal ${ulurMaks.toFixed(2)} m dari perekamnya`);
  assert.ok(tembus <= 0, `lensa ${tembus.toFixed(2)} m di dalam atau di luar dinding kabin`);
  assert.ok(langkah < 0.12, `kamera melompat ${langkah.toFixed(2)} m`);
});

test('perekam dan kameranya tidak menembus batang pohon', () => {
  // Pohon berjajar rapat di kedua sisi garis pemain.
  const pohon = garis.flatMap(([x, z], i) => (i % 2 ? [[x + 3.2, z], [x - 3.2, z + 3]] : []));
  const terdekat = (x, z, radius) => {
    let hasil = null;
    for (const [px, pz] of pohon) { const jarak = Math.hypot(px - x, pz - z) - 0.3; if (jarak <= radius && (!hasil || jarak < hasil.jarak)) hasil = { x: px, z: pz, jari: 0.3, jarak }; }
    return hasil;
  };
  let tembus = 0, n = 0;
  main(50, (kam, k, t) => {
    assert.ok(!terdekat(kam.pos[0], kam.pos[2], 0.3), `kamera di dalam batang pada ${t}`);
    n++;
    if (terdekat(kam.perekam.pos[0], kam.perekam.pos[2], 0)) tembus++;
  }, { kecepatan: 10, terdekat });
  assert.ok(tembus < n * 0.004, `badan perekam menembus batang ${tembus} dari ${n} langkah`);
});

test('lengan perekam selalu masuk dari luar bingkai', async () => {
  const { LENGAN, jagaLengan } = await import('../public/js/kamera/perekam.js');
  const { Object3D, PerspectiveCamera, Vector3 } = await import('three');
  const b = await readFile(new URL('../public/aset/karakter/pemain.glb', import.meta.url));
  const gltf = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  const tulang = [...gltf.nodes, ...gltf.meshes].find((o) => o.extras?.tulang).extras.tulang;
  assert.deepEqual(LENGAN.map((l) => l.tulang.map((i) => tulang[i])), ['ka', 'ki'].map((s) => ['lengan', 'hasta', 'tangan', 'siku', 'gelang', 'tongkat'].map((n) => `${n}_${s}`)));
  const kamera = new PerspectiveCamera(60, 16 / 9, 0.12, 100);
  // Lensa di depan muka (tinggi 1,6 m), menunduk sampai pangkal lengan yang terpotong terlihat, lalu mendatar.
  for (const [tunduk, z] of [[-0.2, 0.6], [-0.9, 0.5], [-1.2, 0.2], [0, -0.2]]) {
    kamera.position.set(0, 1.6, z); kamera.rotation.set(tunduk, 0, 0); kamera.updateMatrixWorld();
    const nilai = new Float32Array(tulang.length * 12);
    for (let i = 0; i < tulang.length; i++) nilai[i * 12] = nilai[i * 12 + 5] = nilai[i * 12 + 10] = 1;
    const semula = nilai.slice();
    jagaLengan({ objek: new Object3D(), seragam: { uTulang: { value: nilai } } }, kamera);
    for (const l of LENGAN) {
      const o = l.pangkal * 12, p = new Vector3(l.titik[0] + nilai[o + 3], l.titik[1] + nilai[o + 7], l.titik[2] + nilai[o + 11]);
      const depan = -p.clone().applyMatrix4(kamera.matrixWorldInverse).z;
      p.project(kamera);
      if (depan > 0.03) assert.ok(Math.abs(p.x) > 1 || Math.abs(p.y) > 1, `pangkal lengan terlihat di ${p.x.toFixed(2)}, ${p.y.toFixed(2)} saat menunduk ${tunduk}`);
      for (const t of l.tulang) assert.deepEqual([3, 7, 11].map((k) => nilai[t * 12 + k]), [3, 7, 11].map((k) => nilai[o + k]), 'satu lengan bergeser bersama');
    }
    const lengan = new Set(LENGAN.flatMap((l) => l.tulang));
    for (let i = 0; i < tulang.length; i++) if (!lengan.has(i)) assert.deepEqual(nilai.slice(i * 12, i * 12 + 12), semula.slice(i * 12, i * 12 + 12));
  }
});

test('kepalan perekam yang terangkat ke bingkai dijaga di bawah tepinya', async () => {
  const { LENGAN, jagaLengan } = await import('../public/js/kamera/perekam.js');
  const { Object3D, PerspectiveCamera, Vector3 } = await import('three');
  const kamera = new PerspectiveCamera(65, 16 / 9, 0.12, 100), nilai = new Float32Array(40 * 12);
  kamera.position.set(0, 1.5, -0.05); kamera.updateMatrixWorld();
  for (let i = 0; i < 40; i++) nilai[i * 12] = nilai[i * 12 + 5] = nilai[i * 12 + 10] = 1;
  const titik = (t, [x, y, z]) => new Vector3(...[0, 4, 8].map((b) => nilai[t * 12 + b] * x + nilai[t * 12 + b + 1] * y + nilai[t * 12 + b + 2] * z + nilai[t * 12 + b + 3])).project(kamera);
  // Tampak bila tak dijaga, di bawah bingkai bila `ada`.
  for (const [ada, naik, maju] of [[0, 0.3, -0.6], [1, 0.3, -0.6], [1, 0.27, -0.32]]) { // yang terakhir tepat di samping lensa
    for (let i = 0; i < 40; i++) nilai.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], i * 12);
    for (const l of LENGAN) { nilai[l.tulang[2] * 12 + 7] = naik; nilai[l.tulang[2] * 12 + 11] = maju; }
    jagaLengan({ objek: new Object3D(), seragam: { uTulang: { value: nilai } } }, kamera, { ada, t: 0 });
    const y = titik(LENGAN[0].tulang[2], LENGAN[0].kepal).y;
    assert.ok(ada ? y < -1.3 : y > -1, `ada ${ada}: kepalan di ${y.toFixed(2)}`);
  }
});

test('kedua tangan perekam bercermin, gagangnya tegak, dan tongkatnya terpasang di kepalan', async () => {
  const { LENGAN, jagaLengan } = await import('../public/js/kamera/perekam.js');
  const { Matrix4, Object3D, PerspectiveCamera, Vector3 } = await import('three');
  const kamera = new PerspectiveCamera(65, 16 / 9, 0.12, 100), nilai = new Float32Array(40 * 12);
  kamera.position.set(3, 1.5, -2); kamera.rotation.set(-0.2, 0.7, 0.1); kamera.updateMatrixWorld();
  // Badannya berdiri di belakang lensa dan searah dengannya; kedua kepalannya terangkat ke depan muka.
  const badan = new Matrix4().makeTranslation(0, -1.2, -0.4).premultiply(kamera.matrixWorld).elements;
  for (let i = 0; i < 40; i++) for (let b = 0; b < 3; b++) for (let k = 0; k < 4; k++) nilai[i * 12 + b * 4 + k] = badan[k * 4 + b];
  jagaLengan({ objek: new Object3D(), seragam: { uTulang: { value: nilai } } }, kamera, { ada: 1, t: 0 });
  const titik = (t, [x, y, z]) => new Vector3(...[0, 4, 8].map((b) => nilai[t * 12 + b] * x + nilai[t * 12 + b + 1] * y + nilai[t * 12 + b + 2] * z + nilai[t * 12 + b + 3])).applyMatrix4(kamera.matrixWorldInverse);
  const [ka, ki] = LENGAN.map((l) => ({
    kepal: titik(l.tulang[2], l.kepal), siku: titik(l.tulang[1], l.siku),
    gagang: titik(l.tulang[2], [l.gelang[0], l.gelang[1], -1]).sub(titik(l.tulang[2], l.gelang)),
    batang: titik(l.tulang[5], [0, 0, 0]).sub(titik(l.tulang[5], [0, -1, 0])), pegang: titik(l.tulang[5], [0, 0, 0]),
    telapak: titik(l.tulang[2], [l.gelang[0] + 0.0297 * l.sisi, l.gelang[1] - 0.0863, 0]),
  }));
  for (const n of ['kepal', 'siku', 'gagang', 'batang', 'pegang']) assert.ok(new Vector3(-ki[n].x, ki[n].y, ki[n].z).distanceTo(ka[n]) < 1e-5, n);
  assert.ok(ka.gagang.y > 0.8 && ka.gagang.distanceTo(ka.batang) < 1e-5, 'gagang ke atas, searah batangnya');
  assert.ok(ka.pegang.distanceTo(ka.telapak) < 1e-3, 'tongkat di dalam kepalan');
  assert.ok(Math.abs(ka.kepal.distanceTo(ka.siku) - Math.hypot(0.235, 0.235)) < 0.12, 'hasta tetap bersambung ke tangan');
});

// Karakter tiruan: satu segitiga tiap bagian (jaket, celana, sarung di badan; tongkat, ski di sisa), sesudahnya rentang bayangan. gambar() = bagian yang tergambar.
async function buatTiruan() {
  const { BufferAttribute, BufferGeometry, Group, Mesh } = await import('three'), objek = new Group(), nilai = new Float32Array(40 * 12);
  for (const [nama, bagian] of [['badan', [0, 1, 3]], ['sisa', [11, 9]]]) {
    const geo = new BufferGeometry(), n = bagian.length * 3;
    geo.setAttribute('_info', new BufferAttribute(new Uint8Array(bagian.flatMap((b) => [b, b, b])), 1));
    geo.setIndex([...Array(n).keys(), 0, 1, 2]); geo.userData = { utama: n }; geo.setDrawRange(0, n);
    const jala = new Mesh(geo); jala.name = nama; objek.add(jala);
  }
  const gambar = () => objek.children.flatMap(({ geometry: g }) => {
    assert.equal(g.userData.utama, g.drawRange.count);
    assert.deepEqual(Array.from(g.index.array.slice(-3)), [0, 1, 2], 'bayangannya utuh');
    return Array.from(g.index.array.slice(0, g.drawRange.count), (i) => g.attributes._info.getX(i)).filter((_, i) => i % 3 === 0);
  }).sort((a, b) => a - b);
  return { objek, nilai, seragam: { uTulang: { value: nilai } }, gambar };
}

test('selama mengikuti pemain, lengan dan tongkat perekam tak pernah digambar, dan bayangannya memakai pose badannya', async () => {
  const { jagaLengan } = await import('../public/js/kamera/perekam.js');
  const { PerspectiveCamera } = await import('three');
  const kamera = new PerspectiveCamera(80, 16 / 9, 0.12, 100), kar = await buatTiruan();
  kamera.position.set(0, 1.5, -0.05); kamera.updateMatrixWorld();
  let t = 0;
  const gambar = (geser, tepi) => {
    for (let i = 0; i < 40; i++) kar.nilai.set([0, 0, 1, geser[0], 0, 1, 0, geser[1], -1, 0, 0, geser[2]], i * 12); // lengan terjulur ke depan
    const pose = kar.nilai.slice();
    jagaLengan(kar, kamera, { ada: 0, tepi, t: t += DT });
    if (tepi) assert.deepEqual(kar.nilai, pose);
    return kar.gambar();
  };
  for (let x = -0.9; x <= 0.9; x += 0.3) for (let y = -1.2; y <= 0.4; y += 0.2) for (const z of [-0.4, 0, 0.3]) assert.deepEqual(gambar([x, y, z], true), [1, 9]);
  assert.deepEqual(gambar([0, -1.2, 0], false), [0, 1, 3, 9, 11]); // di lift
  assert.deepEqual(gambar([0, -1.2, 0], true), [1, 9]);
});

test('membuka mode foto saat meluncur atau di lift tidak mengangkat lengan perekam ke bingkai', () => {
  const medan = buatMedan(), ski = buatSki({ medan }), kam = buatKamera({ medan });
  ski.taruh(0, 0, Math.PI, 8);
  for (let i = 0; i < 60; i++) kam.langkah(DT, ski.langkah(DT));
  assert.equal(kam.tangan.tepi, true);
  kam.langkah(DT, ski.keadaan, { mode: 'bebas', bebas: { maju: 0, samping: 0, naik: 0 } });
  assert.equal(kam.tangan.tepi, true);
  kam.langkah(DT, ski.keadaan, { mode: 'pertama' });
  assert.equal(kam.tangan.tepi, false);
  for (const jenis of ['kursi', 'gondola', 'tarik']) {
    const penumpang = buatSki({ medan }), lensa = buatKamera({ medan });
    penumpang.taruh(0, 200, 0, 0);
    penumpang.tumpangi({ jenis, pos: [0, medan.tinggi(0, 200) + (jenis === 'tarik' ? 0 : 4), 200], arah: 0 });
    const langkah = (mode) => { lensa.langkah(DT, penumpang.langkah(DT), { mode }); return lensa.tangan.tepi; };
    for (let i = 0; i < 60; i++) langkah('ikut');
    assert.equal(langkah('ikut'), false, `${jenis}: lengan dijaga di bawah bingkai`);
    assert.equal(langkah('bebas'), true, jenis);
    assert.equal(langkah('ikut'), false, `${jenis}: sesudah mode foto ditutup`);
  }
});

test('sesudah pemain ditaruh, lensa langsung setinggi pegangannya', () => {
  for (const jeda of [0, 1e-3]) {
    const medan = buatMedan(), ski = buatSki({ medan }), kam = buatKamera({ medan });
    ski.taruh(0, 0, Math.PI, 8);
    kam.langkah(jeda, ski.keadaan);
    const tinggi = () => kam.pos[1] - kam.perekam.com[1], awal = tinggi();
    let beda = 0;
    for (let i = 0; i < 40; i++) { kam.langkah(DT, ski.langkah(DT)); beda = Math.max(beda, tinggi() - awal); }
    assert.ok(beda < 0.2, `lensa naik ${beda.toFixed(2)} m sesudah gambar dimulai`);
  }
});

for (const kecepatan of [6, 12]) test(`perekam sesekali menunduk, laju ${kecepatan}: pemain naik ke bagian atas bingkai beberapa detik, kepalanya tidak keluar`, () => {
  let atas = 0, n = 0, luar = 0, lama = 0, terlama = 0;
  for (const benih of [1, 2, 3, 4, 5, 6]) main(60, (kam, k, t) => {
    if (t < 3) { lama = 0; return; }
    const y = diBingkai(kam, k)[1], kepala = diBingkai(kam, k, 0.7);
    n++; if (y > 0.45) atas++;
    if (Math.max(Math.abs(kepala[0]), Math.abs(kepala[1])) > 1) { luar++; terlama = Math.max(terlama, ++lama); } else lama = 0;
    assert.ok(kam.tangan.tepi);
  }, { benih, kecepatan });
  assert.ok(atas > 0.04 * n && atas < 0.3 * n, `di atas ${atas} dari ${n}`);
  assert.ok(luar < 0.005 * n && terlama * DT <= 0.7, `kepala di luar ${luar} dari ${n}, terlama ${(terlama * DT).toFixed(2)} detik`);
});

test('perekam yang naik lift selagi menunduk tidak lanjut menunduk sesudah turun', () => {
  const medan = buatMedan(), ski = buatSki({ medan }), pilot = buatPilot({ garis, lebar: 30, gaya: { kecepatan: 12, benih: 7 } }), kam = buatKamera({ medan });
  const langkah = (teman) => kam.langkah(DT, ski.langkah(DT, pilot.langkah(DT, ski.keadaan)), { teman }), tegak = () => diBingkai(kam, ski.keadaan)[1];
  ski.taruh(0, 0, Math.PI, 8);
  for (let i = 0; i < 3600 && (i < 180 || tegak() < 0.55); i++) langkah(null);
  assert.ok(tegak() >= 0.55);
  for (let i = 0; i < 90; i++) {
    const { pos, arah } = ski.keadaan, letak = [pos[0] + 6, pos[1], pos[2]];
    langkah({ tumpang: { jenis: 'kursi', pos: letak, arah }, pos: letak, arah, quat: [0, 0, 0, 1], bokong: letak, duduk: 1, fase: 'menumpang', mode: 'duduk' });
  }
  for (let i = 0; i < 60; i++) { langkah(null); assert.ok(tegak() < 0.2, `pemain di ${tegak().toFixed(2)} pada langkah ${i}`); }
});

for (const cara of ['jatuh', 'berhenti']) test(`pemain ${cara} dekat perekam: lensanya tidak menukik ke ski perekam sendiri`, () => {
  let n = 0, tukik = 0;
  for (const benih of [1, 2, 3, 4, 5, 6]) for (const saat of [4, 9]) {
    const medan = buatMedan(), ski = buatSki({ medan }), kam = buatKamera({ medan, benih });
    ski.taruh(0, 0, Math.PI, 8);
    for (let i = 0; i < 60 * (saat + 14); i++) {
      if (i === 60 * saat && cara === 'jatuh') ski.jatuhkan('tabrakan');
      kam.langkah(DT, ski.langkah(DT, { belok: 0.5 * Math.sin(i / 60), tekuk: 0, rem: i < 60 * saat ? 0 : 1, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null }));
      if (i < 60 * saat) continue;
      n++; if (maju(kam.quat)[1] < -Math.sin((50 * Math.PI) / 180)) tukik++;
    }
  }
  assert.ok(tukik < 0.02 * n, `menukik ${(tukik * DT).toFixed(1)} dari ${(n * DT).toFixed(0)} detik`);
});

test('lensa dan badan perekam tidak menembus bangunan, dan pemain di baliknya tidak lama tertutup', () => {
  const medan = buatMedan(0), rintangan = buatRintangan(medan), ski = buatSki({ medan });
  rintangan.tambah({ x: 0, z: 0, hw: 8, hd: 6, jenis: 'bangunan', tinggi: 8 });
  const kam = buatKamera({ medan, terdekat: rintangan.bulat, dinding: rintangan.dinding });
  // Pemain menyusuri tiga sisinya, satu meter dari dinding.
  const titik = [[-9, 20], [-9, -7], [9, -7], [9, 20]];
  let tertutup = 0, lama = 0, potong = -1;
  for (let i = 0; i < 3; i++) {
    const [a, b] = [titik[i], titik[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), arah = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
    for (let s = 0; s < l; s += 5 * DT) {
      const x = a[0] + ((b[0] - a[0]) * s) / l, z = a[1] + ((b[1] - a[1]) * s) / l;
      ski.taruh(x, z, arah, 5);
      kam.langkah(DT, ski.keadaan);
      if (kam.potong) potong++;
      assert.ok(!rintangan.dinding(kam.pos[0], kam.pos[2], 0.12), `lensa di dalam dinding di sisi ${i}, ${s.toFixed(1)} m`);
      assert.ok(!rintangan.dinding(kam.perekam.pos[0], kam.perekam.pos[2], 0), `badan perekam di dalam dinding di sisi ${i}, ${s.toFixed(1)} m`);
      const kena = Array.from({ length: 30 }, (_, n) => (n + 1) / 31).some((t) => rintangan.dinding(kam.pos[0] + (x - kam.pos[0]) * t, kam.pos[2] + (z - kam.pos[2]) * t, 0));
      tertutup = kena ? tertutup + DT : 0; lama = Math.max(lama, tertutup);
    }
  }
  assert.ok(lama <= 1, `pemain tertutup ${lama.toFixed(1)} detik`);
  assert.ok(potong <= 2, `${potong} potongan`);
  // Kamera foto yang didorong ke dinding berhenti di luarnya.
  for (let i = 0; i < 300; i++) kam.langkah(DT, ski.keadaan, { mode: 'bebas', bebas: { maju: 1, samping: 0, naik: 0 }, lihatX: i < 60 ? 1 : 0 });
  for (let i = 0; i < 300; i++) { kam.langkah(DT, ski.keadaan, { mode: 'bebas', bebas: { maju: -1, samping: 1, naik: 0 } }); assert.ok(!rintangan.dinding(kam.pos[0], kam.pos[2], 0.12) || kam.pos[1] > 8); }
});

test('pemain yang diam di balik gundukan hanya sekali memotong gambar', () => {
  const datar = buatMedan(0), medan = { ...datar, tinggi: (x, z) => datar.tinggi(x, z) + 6 * Math.exp(-(((z - 3) / 0.9) ** 2)) }, ski = buatSki({ medan }), kam = buatKamera({ medan });
  ski.taruh(0, 0, 0, 0);
  let potong = 0;
  for (let i = 0; i < 60 * 14; i++) { kam.langkah(DT, ski.keadaan); if (i && kam.potong) potong++; }
  assert.ok(potong <= 1, `${potong} potongan dalam 14 detik`);
});

// Benda pertama di garis pandang, dicicipi tiap 3 cm.
const penutup = (R, medan, a, b) => {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.03);
  for (let i = 1; i < n; i++) {
    const [x, y, z] = a.map((v, c) => v + ((b[c] - v) * i) / n), d = R.dinding(x, z, 0);
    if (d && y - medan.tinggi(d.x, d.z) < d.tinggi) return true;
  }
  return false;
};
const REM = { belok: 0, tekuk: 0, rem: 1, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null };

test('tinggi benda di lereng diukur dari salju di pusatnya: lensa tidak masuk dari sisi bawahnya', () => {
  const medan = buatMedan(0.5), R = buatRintangan(medan), ski = buatSki({ medan }), kam = buatKamera({ medan, terdekat: R.bulat, dinding: R.dinding }), puncak = medan.tinggi(0, 0) + 2;
  R.tambah({ x: 0, z: 0, hw: 4, hd: 4, jenis: 'batu', tinggi: 2 });
  ski.taruh(0, 9, 0, 0);
  kam.langkah(DT, ski.keadaan);
  // Kamera foto naik ke atas kepala, lalu maju ke sisi bawah tebing.
  let dalam = 0, dekat = 9;
  for (let i = 0; i < 600; i++) {
    kam.langkah(DT, ski.keadaan, { mode: 'bebas', bebas: { maju: i < 60 ? 0 : 0.5, samping: 0, naik: kam.pos[1] - medan.tinggi(kam.pos[0], kam.pos[2]) < 2.6 ? 0.5 : 0 } });
    dekat = Math.min(dekat, kam.pos[2] - 4);
    if (R.dinding(kam.pos[0], kam.pos[2], 0) && kam.pos[1] < puncak) dalam++;
  }
  assert.ok(dekat < 0.5, `lensa berhenti ${dekat.toFixed(1)} m dari tebing`);
  assert.equal(dalam, 0, `${dalam} frame di dalam tebing`);
});

test('papan setipis 6 cm pun dihitung menutupi pemain di baliknya', () => {
  const gagal = [];
  for (const s of [1, -1]) for (const w of [1, -1]) for (const jauh of [1, 1.8]) {
    const medan = buatMedan(0), R = buatRintangan(medan), ski = buatSki({ medan }), k = ski.keadaan, kam = buatKamera({ medan, terdekat: R.bulat, dinding: R.dinding });
    R.tambah({ x: 0, z: 0, hw: 1.85, hd: 0.03, jenis: 'papan', tinggi: 3.8 });
    // Datang di depan papan, memutari ujungnya, berhenti di baliknya.
    const titik = [[-s * 3, w * 7], [s * 1.85, w * 2.5], [s * 2.85, 0], [s * 2.05, -w * jauh], [0, -w * jauh]];
    let tutup = 0, lama = 0;
    const lihat = () => { kam.langkah(DT, k); tutup = penutup(R, medan, kam.pos, k.com) ? tutup + DT : 0; lama = Math.max(lama, tutup); };
    for (let i = 0; i < 4; i++) {
      const [a, b] = [titik[i], titik[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), arah = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
      for (let u = 0; u < l; u += 4 * DT) { ski.taruh(a[0] + ((b[0] - a[0]) * u) / l, a[1] + ((b[1] - a[1]) * u) / l, arah, 4); lihat(); }
    }
    ski.taruh(k.pos[0], k.pos[2], k.arah, 0);
    for (let i = 0; i < 60 * 15; i++) { ski.langkah(DT, REM); lihat(); }
    if (lama > 1) gagal.push(`dari ${s},${w}, ${jauh} m di baliknya: tertutup ${lama.toFixed(1)} detik`);
  }
  assert.deepEqual(gagal, []);
});

test('pemain yang diam di samping dinding hanya sekali memotong gambar', () => {
  const gagal = [];
  for (const samping of [true, false]) for (let q = 0; q < 8; q++) {
    const medan = buatMedan(0), R = buatRintangan(medan), ski = buatSki({ medan }), k = ski.keadaan, kam = buatKamera({ medan, terdekat: R.bulat, dinding: R.dinding });
    R.tambah({ x: 0, z: 0, hw: 1.1, hd: 1.2, jenis: 'stasiun', tinggi: 2.6 });
    ski.taruh(samping ? 2 : 0, samping ? 0 : 2.8, (q * Math.PI) / 4, 0);
    const potong = [];
    for (let i = 0; i < 60 * 40; i++) { ski.langkah(DT, REM); kam.langkah(DT, k); if (i && kam.potong) potong.push((i * DT).toFixed(1)); }
    if (potong.length > 1) gagal.push(`${samping ? 'di samping' : 'di ujung'}, hadap ${q}: potong pada ${potong}`);
  }
  assert.deepEqual(gagal, []);
});

test('pemain yang berhenti di balik bilik lalu pindah ke sisi sebelahnya tidak lama tertutup', () => {
  const gagal = [];
  for (const sela of [0.5, 0.7, 1, 1.3]) for (const benih of [1, 7, 12]) {
    const medan = buatMedan(0), R = buatRintangan(medan), ski = buatSki({ medan }), k = ski.keadaan, kam = buatKamera({ medan, benih, terdekat: R.bulat, dinding: R.dinding }), X = 1.1 + sela, Z = 1.2 + sela;
    R.tambah({ x: 0, z: 0, hw: 1.1, hd: 1.2, jenis: 'stasiun', tinggi: 2.4 });
    let tutup = 0, lama = 0;
    const lihat = () => { kam.langkah(DT, k); tutup = penutup(R, medan, kam.pos, k.com) ? tutup + DT : 0; lama = Math.max(lama, tutup); };
    // Datang dari samping, diam di belakang bilik, memutari sudutnya, lalu diam lagi.
    for (const [lewat, diam] of [[[[X, 10], [X, -Z], [0, -Z]], 5], [[[0, -Z], [-X, -Z], [-X, 0]], 12]]) {
      for (let i = 0; i < 2; i++) {
        const [a, b] = lewat.slice(i), l = Math.hypot(b[0] - a[0], b[1] - a[1]), arah = Math.atan2(a[0] - b[0], a[1] - b[1]);
        for (let u = 0; u < l; u += 1.5 * DT) { ski.taruh(a[0] + ((b[0] - a[0]) * u) / l, a[1] + ((b[1] - a[1]) * u) / l, arah, 1.5); lihat(); }
      }
      ski.taruh(k.pos[0], k.pos[2], k.arah, 0);
      for (let i = 0; i < 60 * diam; i++) { ski.langkah(DT, REM); lihat(); }
    }
    if (lama > 1.5) gagal.push(`sela ${sela} benih ${benih}: tertutup ${lama.toFixed(1)} detik`);
  }
  assert.deepEqual(gagal, []);
});

test('pemain mengerem sampai hampir berhenti: perekam tidak masuk ke badannya dan lensa tidak melonjak', () => {
  const gagal = [], lurus = garis.map(([, z]) => [0, z]);
  for (const dari of [5, 8, 12, 20]) for (const ke of [0.5, 1.05, 2]) for (const belok of [false, true]) for (let benih = 1; benih <= 10; benih++) {
    const dt = benih % 2 ? 1 / 30 : 1 / 60, medan = buatMedan(), ski = buatSki({ medan }), k = ski.keadaan, kam = buatKamera({ medan, benih }), r = kam.perekam;
    const pilot = buatPilot({ garis: belok ? garis : lurus, lebar: belok ? 30 : 8, gaya: { jenis: belok ? 'campur' : 'panjang', kecepatan: dari, benih } }), mulai = 6 + (benih % 4) * 0.7;
    ski.taruh(0, 0, Math.PI, Math.min(dari, 8));
    let dekat = 9, lebih = 0, lalu = null;
    for (let t = 0; t < mulai + 7; t += dt) {
      const m = { ...pilot.langkah(dt, k) };
      if (t > mulai) Object.assign(m, { tekuk: 0, rem: k.laju > ke + 0.15 ? 1 : k.laju > ke ? 0.4 : 0 });
      kam.langkah(dt, ski.langkah(dt, m));
      if (t > mulai) {
        dekat = Math.min(dekat, Math.hypot(kam.pos[0] - k.com[0], kam.pos[2] - k.com[2]));
        lebih = Math.max(lebih, Math.hypot(...kam.pos.map((v, c) => v - lalu[c])) / dt - Math.max(r.laju, k.laju));
      }
      lalu = [...kam.pos];
    }
    if (dekat < 1.2 || lebih > 1) gagal.push(`${dari} ke ${ke} m/dtk ${belok ? 'menikung' : 'lurus'} benih ${benih}: lensa ${dekat.toFixed(2)} m dari pemain, ${lebih.toFixed(1)} m/dtk lebih laju daripada keduanya`);
  }
  assert.deepEqual(gagal, []);
});

test('pemain menabrak pohon: perekam berhenti di belakangnya, tidak lewat atau menembus badannya', () => {
  const gagal = [];
  for (let benih = 1; benih <= 20; benih++) for (const henti of [5, 6, 7.1, 8.3, 9.6]) {
    const medan = buatMedan(), ski = buatSki({ medan }), pilot = buatPilot({ garis, lebar: 30, gaya: { kecepatan: 12, benih } }), kam = buatKamera({ medan, benih }), k = ski.keadaan, r = kam.perekam;
    ski.taruh(0, 0, Math.PI, 4);
    let arah = null, dekat = 9;
    for (let i = 0; i < 60 * (henti + 5); i++) {
      ski.langkah(DT, arah ? undefined : pilot.langkah(DT, k));
      if (!arah && i >= henti * 60) { arah = [k.kec[0] / k.laju, k.kec[2] / k.laju]; ski.jatuhkan('tabrakan'); }
      if (arah) k.kec.fill(0);
      kam.langkah(DT, k);
      if (arah) dekat = Math.min(dekat, Math.hypot(k.pos[0] - r.pos[0], k.pos[2] - r.pos[2]));
    }
    const depan = (r.pos[0] - k.pos[0]) * arah[0] + (r.pos[2] - k.pos[2]) * arah[1];
    if (dekat < 0.6 || depan > 0.5) gagal.push(`benih ${benih} detik ${henti}: terdekat ${dekat.toFixed(2)} m, ${depan.toFixed(1)} m di depan`);
  }
  assert.deepEqual(gagal, []);
});

test('antrean ramai: pemain terlihat paling sedikit 75 persen waktu, tidak pernah hilang 5 detik, pangkal kaki perekam di luar bingkai', () => {
  // Jari-jari badan setinggi h meter dari telapak: kaki, badan, kepala.
  const jari = (h) => (h < 0.8 ? 0.17 : h < 1.45 ? 0.24 : 0.13);
  const tertutup = (a, b, q) => Array.from({ length: 39 }, (_, i) => (i + 1) / 40).some((t) => {
    const [x, y, z] = a.map((v, j) => v + (b[j] - v) * t), h = y - q.pos[1];
    return h > 0 && h < 1.78 && Math.hypot(x - q.pos[0], z - q.pos[2]) < jari(h);
  });
  const medan = buatMedanUji(), dt = 1 / 30;
  for (const jenis of ['kursi', 'tarik', 'gondola']) for (const benih of [2, 3, 7, 11, 23]) {
    const sistem = buatSistemLift(medan), ski = buatSki({ medan }), k = ski.keadaan, kam = buatKamera({ medan, benih }), acak = buatAcak(benih * 97 + 5), mulut = sistem.mulutAntre(jenis), orang = [];
    const tempat = () => { const a = mulut.arah + (acak() - 0.5) * 1.6, d = 4 + 8 * acak(); return [mulut.x + Math.sin(a) * d, 0, mulut.z + Math.cos(a) * d]; };
    const tambah = () => { const id = `o${orang.length}`; sistem.antre(jenis, id, { pos: tempat(), arah: mulut.arah, laju: 1 }); orang.push({ id, keadaan: { pos: null, com: [0, 0, 0] } }); };
    const maju = () => { sistem.langkah(dt); for (const { id, keadaan: q } of orang) { const d = sistem.dudukan(id); q.pos = d && ['masuk', 'baris', 'maju', 'naik'].includes(d.fase) ? [...d.pos] : null; if (q.pos) q.com = [d.pos[0], d.pos[1] + 1, d.pos[2]]; } };
    for (let i = 0; i < 8; i++) { tambah(); for (let n = 0; n < 45; n++) maju(); }
    const [x, , z] = tempat();
    ski.taruh(x, z, mulut.arah, 1);
    for (let i = 0; i < 30; i++) kam.langkah(dt, ski.langkah(dt), { orang });
    sistem.antre(jenis, 'pemain', { pos: k.pos, arah: k.arah });
    sistem.antre(jenis, 'perekam', { pos: kam.perekam.pos, arah: kam.perekam.arah, bersama: 'pemain' });
    let naik = false, langkah = 0, terlihat = 0, hilang = 0, lama = 0, putar = 0, kaki = 0, lalu = null;
    for (let i = 0; i < 3600; i++) {
      if (i % 40 === 20 && i < 600) tambah();
      maju();
      const d = sistem.dudukan('pemain');
      if (d.fase === 'naik') break;
      if (naik) Object.assign(k.menumpang, d.tumpang, { awal: false }); else ski.tumpangi(d.tumpang);
      naik = true;
      kam.langkah(dt, ski.langkah(dt), { teman: sistem.dudukan('perekam'), orang });
      const ada = [0.6, 0.2].every((n) => {
        const [mx, my, f] = diBingkai(kam, k, n), p = [k.com[0], k.com[1] + n, k.com[2]];
        return f > 0 && Math.abs(mx) < 1 && Math.abs(my) < 1 && !orang.some(({ keadaan: q }) => q.pos && tertutup(kam.pos, p, q));
      });
      langkah++; terlihat += ada; hilang = ada ? 0 : hilang + dt; lama = Math.max(lama, hilang);
      if (lalu) putar = Math.max(putar, (2 * Math.acos(Math.min(1, Math.abs(kam.quat.reduce((u, v, j) => u + v * lalu[j], 0))))) / dt);
      lalu = [...kam.quat];
      // Badan perekam digambar tanpa pinggang: celananya terbuka 0,8 m di atas telapak, pinggulnya di 0,95 m.
      const { pos: [x, y, z] } = kam.perekam, tampak = (px, py, pz) => { const [mx, my, f] = diBingkai(kam, { com: [px, py, pz] }); return f > 0 && Math.abs(mx) < 1 && Math.abs(my) < 1; };
      kaki += tampak(x, y + 0.95, z) || [0, 1, 2, 3, 4, 5, 6, 7].some((n) => tampak(x + 0.2 * Math.cos((n * Math.PI) / 4), y + 0.84, z + 0.2 * Math.sin((n * Math.PI) / 4)));
    }
    const pesan = `${jenis} benih ${benih}: terlihat ${((100 * terlihat) / langkah).toFixed(0)} persen dari ${(langkah * dt).toFixed(0)} detik, hilang terlama ${lama.toFixed(1)}, putaran ${putar.toFixed(2)} rad/detik, pangkal kaki perekam terlihat ${kaki} langkah`;
    assert.equal(kaki, 0, pesan);
    if (jenis === 'gondola') continue; // antrean tiruan ini jauh lebih padat daripada di gunung
    assert.ok(langkah > 300 && terlihat / langkah >= 0.75 && lama < 5 && putar < 1.2, pesan);
  }
});

test('antre gondola: perekam dan lensa di luar dinding balai, pemain tidak lama tertutup', () => {
  const gagal = [], medan = buatMedanUji(), dt = 1 / 30;
  for (const r of [3, 6, 9]) for (let q = 0; q < 8; q++) {
    const R = buatRintangan(medan), sistem = buatSistemLift(medan), ski = buatSki({ medan }), k = ski.keadaan, kam = buatKamera({ medan, terdekat: R.bulat, dinding: R.dinding }), e = kam.perekam;
    const { x: bx, z: bz, arah } = medan.lift[0].bawah, c = Math.cos(arah), s = Math.sin(arah), mulut = sistem.mulutAntre('gondola');
    // Kedua dinding panjang dan mesin balai, seperti PEPAT_STASIUN di render/properti/resep.js.
    for (const [dx, dz, hw, hd, tinggi] of [[-6.1, -7.6, 0.3, 15.8, 6], [8.7, -7.6, 0.3, 15.8, 6], [0, 5.4, 1.1, 1.2, 2.4]]) R.tambah({ x: bx + dx * c + dz * s, z: bz - dx * s + dz * c, arah, hw, hd, jenis: 'stasiun', tinggi });
    const x = mulut.x + r * Math.sin((q * Math.PI) / 4), z = mulut.z + r * Math.cos((q * Math.PI) / 4);
    if (R.terdekat(x, z, 0.5)) continue;
    ski.taruh(x, z, mulut.arah, 0);
    for (let i = 0; i < 15; i++) kam.langkah(dt, ski.langkah(dt, REM));
    sistem.antre('gondola', 'pemain', { pos: k.pos, arah: k.arah });
    sistem.antre('gondola', 'perekam', { pos: e.pos, arah: e.arah, bersama: 'pemain' });
    let dalam = 0, tutup = 0, lama = 0, loncat = 0, lalu = null, naik = false;
    for (let i = 0; i < 1800; i++) {
      sistem.langkah(dt);
      const d = sistem.dudukan('pemain'), teman = sistem.dudukan('perekam');
      if (teman.fase === 'menumpang') break;
      if (naik) Object.assign(k.menumpang, d.tumpang, { awal: false }); else ski.tumpangi(d.tumpang);
      naik = true;
      kam.langkah(dt, ski.langkah(dt), { teman });
      if (R.dinding(e.pos[0], e.pos[2], 0) || R.dinding(kam.pos[0], kam.pos[2], 0.1)) dalam += dt;
      tutup = penutup(R, medan, kam.pos, k.com) ? tutup + dt : 0; lama = Math.max(lama, tutup);
      if (lalu && i > 30 && !kam.potong) loncat = Math.max(loncat, Math.hypot(...kam.pos.map((v, n) => v - lalu[n])));
      lalu = [...kam.pos];
    }
    if (dalam > 0 || lama > 1.7 || loncat > 0.35) gagal.push(`${r} m arah ${q}: di dalam dinding ${dalam.toFixed(1)}, tertutup ${lama.toFixed(1)} detik, loncat ${loncat.toFixed(2)} m`);
  }
  assert.deepEqual(gagal, []);
});

test('antre lagi sesudah perjalanan gondola diputus: lensa tidak meloncat', () => {
  const medan = buatMedanUji(), sistem = buatSistemLift(medan), ski = buatSki({ medan }), mulut = sistem.mulutAntre('gondola'), dt = 1 / 30, kam = buatKamera({ medan }), k = ski.keadaan;
  let loncat = 0;
  for (const putaran of [0, 1]) {
    ski.taruh(mulut.x, mulut.z, mulut.arah, 0);
    for (let i = 0; i < 60; i++) kam.langkah(dt, ski.langkah(dt));
    const r = kam.perekam, ulur = () => [0, 1, 2].map((c) => kam.pos[c] - r.pos[c]);
    let lalu = ulur(), naik = false, menumpang = 0;
    sistem.antre('gondola', 'pemain', { pos: k.pos, arah: k.arah });
    sistem.antre('gondola', 'perekam', { pos: r.pos, arah: r.arah, bersama: 'pemain' });
    for (let i = 0; i < 9000 && menumpang < 90; i++) {
      sistem.langkah(dt);
      const d = sistem.dudukan('pemain'), teman = sistem.dudukan('perekam');
      if (naik) Object.assign(k.menumpang, d.tumpang, { awal: false }); else ski.tumpangi(d.tumpang);
      naik = true;
      kam.langkah(dt, ski.langkah(dt), { teman });
      const kini = ulur();
      if (putaran && i < 30) loncat = Math.max(loncat, Math.hypot(...kini.map((v, c) => v - lalu[c])));
      lalu = kini;
      if (teman.fase === 'menumpang') menumpang++;
    }
    sistem.buang('pemain'); sistem.buang('perekam');
  }
  assert.ok(loncat < 0.12, `lensa meloncat ${loncat.toFixed(2)} m saat masuk antrean`);
});

test('orang yang letaknya bukan bilangan tidak merusak kamera', () => {
  const medan = buatMedan(), ski = buatSki({ medan }), kam = buatKamera({ medan });
  ski.taruh(0, 0, Math.PI, 0);
  const rusak = [{ keadaan: { pos: [NaN, 0, NaN], com: [NaN, 1, NaN] } }, { keadaan: { pos: [0, 0, 0], com: [NaN, NaN, NaN] } }];
  for (let i = 0; i < 30; i++) kam.langkah(DT, ski.keadaan, { orang: rusak });
  assert.ok(kam.pos.every(Number.isFinite), `kamera di ${kam.pos}`);
});

test('pemain yang melewati quarterpipe taman tetap terlihat sampai jauh di sisi belakangnya', async () => {
  const medan = await muatMedan(), rintangan = buatRintangan(medan), pipa = medan.taman.find((f) => f.jenis === 'quarterpipe');
  const maju = (p) => -(p[0] - pipa.x) * Math.sin(pipa.arah) - (p[2] - pipa.z) * Math.cos(pipa.arah); // meter dari bibir
  const tertutup = (a, b) => {
    for (let i = 1; i < 100; i++) { const [x, y, z] = a.map((v, c) => v + ((b[c] - v) * i) / 100); if (y < medan.tinggi(x, z)) return true; }
    return false;
  };
  for (const [laju, serong, cara] of [[9, 0, 'maju'], [7, 0, 'maju'], [9, 20, 'lompat'], [11, -20, 'diam'], [13, 0, 'maju'], [13, 20, 'diam'], [15, -20, 'lompat'], [9, 0, 'samping'], [9, 0, 'seret']]) for (const benih of [1, 7, 12]) {
    const ski = buatSki({ medan }), k = ski.keadaan, kam = buatKamera({ medan, benih, terdekat: rintangan.bulat, dinding: rintangan.dinding });
    const arah = pipa.arah + (serong * Math.PI) / 180, mundur = 8 + 2.2 * laju, sel = `${laju} m/dtk, serong ${serong}, ${cara}, benih ${benih}`;
    ski.taruh(pipa.x + Math.sin(arah) * mundur, pipa.z + Math.cos(arah) * mundur, arah, laju);
    const catatan = [], opsi = { seretX: 0 }; let bibir = null, darat = null, potongan = 0, tiba = false, dinding = null;
    for (let t = 0; t < 20 && t < (darat ?? 16) + 4; t += DT) {
      tiba ||= maju(k.pos) > -6;
      if (!tiba && !k.diUdara) for (let c = 0; c < 3; c++) k.kec[c] *= laju / k.laju;
      if (maju(k.pos) > -3) dinding ??= t;
      if (cara === 'samping' && t > dinding + 4 && dinding !== null) darat ??= t; // sesudah itu kamera biasa
      const belok = cara === 'samping' && dinding !== null && t < dinding + 1.2 ? 1 : 0, gas = cara === 'maju' || (cara === 'samping' && dinding !== null && !belok); // samping: turun lagi dari dinding tanpa melewati bibirnya
      if (cara === 'seret' && Math.abs(t - 0.2) < DT / 2) opsi.seretX = 0.4; // tiga detik sebelum bibir
      ski.langkah(DT, { ...MASUKAN_KOSONG, belok, dorong: gas && k.laju < 4.5 ? 1 : 0, tekuk: gas && k.laju >= 4.5 ? 1 : 0, lompat: cara === 'lompat' && bibir === null && maju(k.pos) > -5 && maju(k.pos) < -0.8 });
      const lalu = [...kam.quat];
      kam.langkah(DT, k, opsi);
      if (bibir === null && maju(k.pos) > -0.3) bibir = t;
      if (bibir !== null && (k.jatuh || k.kejadian.some((e) => e.jenis === 'mendarat' && e.waktu > 0.25))) darat ??= t;
      const terlihat = [0.2, 0.6].every((naik) => { const [x, y, z] = diBingkai(kam, k, naik); return z > 0 && Math.abs(x) < 1 && Math.abs(y) < 1 && !tertutup(kam.pos, [k.com[0], k.com[1] + naik, k.com[2]]); });
      catatan.push({ t, terlihat, potong: kam.potong, putar: (2 * Math.acos(Math.min(1, Math.abs(lalu.reduce((n, v, c) => n + v * kam.quat[c], 0))))) / DT, lega: kam.pos[1] - medan.tinggi(kam.pos[0], kam.pos[2]) });
    }
    assert.ok(bibir !== null, `${sel}: pemain tidak sampai ke bibir`);
    const jendela = catatan.filter((c) => c.t > bibir - 1);
    let hilang = 0, terlama = 0;
    for (const c of jendela) { hilang = c.terlihat ? 0 : hilang + DT; terlama = Math.max(terlama, hilang); potongan += c.potong; }
    assert.ok(terlama <= 0.5, `${sel}: pemain hilang ${terlama.toFixed(2)} detik`);
    for (const c of jendela) {
      assert.ok(c.potong || c.putar < 1.5, `${sel}: kepala berputar ${c.putar.toFixed(2)} rad/dtk`);
      assert.ok(c.lega > 0.6, `${sel}: lensa ${c.lega.toFixed(2)} m dari salju`);
    }
    assert.ok(potongan <= 1, `${sel}: ${potongan} potongan`);
  }
});
