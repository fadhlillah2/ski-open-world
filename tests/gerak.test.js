import test from 'node:test';
import assert from 'node:assert/strict';
import { SKENARIO, buatSkenario, medanUji } from '../public/uji/gerak.js';
import { TULANG, IDX, PERGELANGAN, KANONIK, posisiSendi } from '../public/js/gerak/rangka.js';
import { buatGerak } from '../public/js/gerak/pose.js';
import { buatSki } from '../public/js/fisika/ski.js';
import { qPutar, qBalik } from '../public/js/fisika/mat.js';
import { muatMedan } from '../public/js/dunia/medan.js';
import { buatPermainan } from '../public/js/inti/permainan.js';
import { bunyiKejadian } from '../public/js/suara/parameter.js';

const RAD = Math.PI / 180;
const kurang = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const sudut = (a, b) => Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b))))) / RAD;
const qBeda = (a, b, i) => 2 * Math.acos(Math.min(1, Math.abs(a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3])));

function ukur(pose) {
  const J = posisiSendi(pose), h = {};
  for (const s of ['ka', 'ki']) {
    const H = J[IDX['paha_' + s]], K = J[IDX['betis_' + s]], A = J[IDX['kaki_' + s]], ski = pose.ski[s];
    h['lutut_' + s] = sudut(kurang(K, H), kurang(A, K));
    h['siku_' + s] = sudut(kurang(J[IDX['hasta_' + s]], J[IDX['lengan_' + s]]), kurang(J[IDX['tangan_' + s]], J[IDX['hasta_' + s]]));
    const w = qPutar([0, 0, 0], qBalik([0, 0, 0, 1], ski.quat), kurang(K, A));
    h['maju_' + s] = Math.atan2(-w[2], w[1]) / RAD;
    h['samping_' + s] = Math.atan2(w[0], w[1]) / RAD;
    const p = qPutar([0, 0, 0], ski.quat, PERGELANGAN);
    h['lepas_' + s] = Math.hypot(A[0] - p[0] - ski.pos[0], A[1] - p[1] - ski.pos[1], A[2] - p[2] - ski.pos[2]);
  }
  h.kepala = qBeda(pose.rot.slice(IDX.kepala * 4, IDX.kepala * 4 + 4), pose.rot.slice(IDX.dada * 4, IDX.dada * 4 + 4), 0) / RAD;
  h.punggung = qBeda(pose.rot.slice(IDX.dada * 4, IDX.dada * 4 + 4), pose.rot.slice(IDX.pinggul * 4, IDX.pinggul * 4 + 4), 0) / RAD;
  return h;
}
const SEMUA = ['panjang', 'pendek', 'campur', 'pemula', 'menengah', 'mogul', 'bubuk', 'jongkok', 'rem', 'bajak', 'lompat', 'kicker', 'putar', 'salto', 'grab',
  'dorong', 'daki', 'diam', 'duduk', 'rail', 'gelombang', 'kursi', 'gondola', 'tarik', 'jatuh', 'selip', 'kiri_kanan'];

test('sendi tetap dalam batas manusia dan telapak menempel di ski pada semua skenario', () => {
  for (const nama of SEMUA) {
    const h = buatSkenario(nama);
    for (let i = 0; i < 60 * 12; i++) {
      const pose = h.langkah(1 / 60), u = ukur(pose), k = h.ski.keadaan, di = `${nama} t=${(i / 60).toFixed(2)} ${JSON.stringify(u)}`;
      assert.ok(pose.rot.every(Number.isFinite) && pose.pinggul.every(Number.isFinite), di);
      for (const s of ['ka', 'ki']) {
        if (!pose.tanpaSki) assert.ok(u['lepas_' + s] < 0.01, di);
        assert.ok(u['lutut_' + s] >= 0 && u['lutut_' + s] < 140, di);
        assert.ok(u['siku_' + s] < 150, di);
        // Sepatu ski: betis condong ke depan terbatas dan hampir kaku ke samping.
        if (!k.jatuh && !k.diUdara && !k.menumpang) {
          assert.ok(u['maju_' + s] > -6 && u['maju_' + s] < 38, di);
          assert.ok(Math.abs(u['samping_' + s]) < 16, di);
        }
      }
      assert.ok(u.kepala < 75 && u.punggung < 75, di);
    }
  }
});

test('sudut tubuh di puncak belokan cocok dengan ukuran pemain mahir', () => {
  const h = buatSkenario('panjang');
  const luar = [], dalam = [], maju = [], dada = [];
  for (let i = 0; i < 60 * 25; i++) {
    const u = ukur(h.langkah(1 / 60)), k = h.ski.keadaan;
    if (Math.abs(k.S) < 0.5) continue;
    const [l, d] = k.S > 0 ? ['ki', 'ka'] : ['ka', 'ki'];
    luar.push(u['lutut_' + l]); dalam.push(u['lutut_' + d]); maju.push(u['maju_' + l]);
    const atas = qPutar([0, 0, 0], h.pose.rot.slice(IDX.dada * 4, IDX.dada * 4 + 4), [0, 1, 0]);
    const f = [-Math.sin(k.arah), 0, -Math.cos(k.arah)];
    dada.push(Math.abs(Math.asin(atas[0] * -f[2] + atas[2] * f[0])) / RAD / (Math.abs(k.condong) / RAD));
  }
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  // Bon dkk. 2021: lutut luar 141-149 dan dalam 113-117 derajat (180 = lurus) pada instruktur.
  assert.ok(med(luar) > 22 && med(luar) < 55, `luar ${med(luar)}`);
  assert.ok(med(dalam) > 52 && med(dalam) < 90, `dalam ${med(dalam)}`);
  assert.ok(med(dalam) > med(luar) + 15);
  assert.ok(med(maju) > 8 && med(maju) < 22, `betis ${med(maju)}`);
  assert.ok(med(dada) < 0.85, `badan atas lebih tegak daripada tungkai: ${med(dada)}`);
});

test('tidak ada loncatan pose antarlangkah', () => {
  // rad/s; tungkai dan lengan bawah boleh lebih cepat daripada badan dan kepala
  const batas = (t) => (/^(pinggul|perut|dada|leher|bahu)/.test(t) ? 9 : /^kepala/.test(t) ? 11 : /^tangan/.test(t) ? 40 : 26);
  for (const nama of ['panjang', 'pendek', 'campur', 'pemula', 'menengah', 'bubuk', 'jongkok', 'rem', 'bajak', 'lompat', 'dorong', 'daki', 'diam', 'duduk', 'gelombang', 'kursi', 'tarik', 'kiri_kanan']) {
    const h = buatSkenario(nama);
    let lama = null, pg = null;
    for (let i = 0; i < 60 * 12; i++) {
      const p = h.langkah(1 / 60);
      if (lama && i > 12) {
        for (let j = 0; j < TULANG.length; j++) {
          const w = qBeda(p.rot, lama, j * 4) * 60;
          assert.ok(w < batas(TULANG[j]), `${nama} t=${(i / 60).toFixed(2)} ${h.ski.keadaan.mode} ${TULANG[j]} ${w.toFixed(1)} rad/s`);
        }
        const v = Math.hypot(...kurang(p.pinggul, pg)) * 60;
        assert.ok(Math.abs(v - h.ski.keadaan.laju) < 4.5, `${nama} t=${(i / 60).toFixed(2)} pinggul ${v.toFixed(1)} laju ${h.ski.keadaan.laju.toFixed(1)}`);
      }
      lama = Float32Array.from(p.rot);
      pg = [...p.pinggul];
    }
  }
});

test('pose kanonik: rotasi identitas mengembalikan tabel rangka', () => {
  const rot = new Float32Array(TULANG.length * 4);
  for (let i = 0; i < TULANG.length; i++) rot[i * 4 + 3] = 1;
  posisiSendi({ pinggul: [0, 1, 0], rot }).forEach((p, i) => p.forEach((v, j) => assert.ok(Math.abs(v - KANONIK[i][j]) < 1e-9)));
});

test('dua belokan tidak pernah sama dan orang berbeda tampak berbeda', () => {
  const h = buatSkenario('kiri_kanan');
  const contoh = [];
  let lama = 0;
  for (let i = 0; i < 60 * 16; i++) {
    h.langkah(1 / 60);
    const k = h.ski.keadaan;
    if (lama < 0 && k.condong >= 0) contoh.push([...h.gerak.nilai]);
    lama = k.condong;
  }
  assert.ok(contoh.length >= 3);
  for (let i = 1; i < contoh.length; i++) assert.ok(Math.max(...contoh[i].map((v, j) => Math.abs(v - contoh[i - 1][j]))) > 0.01);
  const a = buatSkenario('lurus', { benih: 1 }), b = buatSkenario('lurus', { benih: 5, km: 0.3 });
  for (let i = 0; i < 120; i++) { a.langkah(1 / 60); b.langkah(1 / 60); }
  assert.ok(Math.max(...[...a.gerak.nilai].map((v, j) => Math.abs(v - b.gerak.nilai[j]))) > 0.05);
});

test('tangan luar maju ke depan dada di tengah belokan, tangan dalam tetap terbuka di samping', () => {
  // Klip ski asli: tangan luar 0,4 torso dari bahu di awal belokan, 0,1 di fase 0,55-0,75, lalu terbuka lagi; tangan dalam 0,4-0,5.
  for (const nama of ['panjang', 'pendek', 'campur']) for (const benih of [3, 8]) {
    const h = buatSkenario(nama, { benih }), fase = { awal: [], tengah: [] };
    let sisi = 0, ini = [];
    for (let i = 0; i < 60 * 25; i++) {
      h.langkah(1 / 60);
      const s = Math.sign(h.ski.keadaan.condong), N = h.gerak.nilai, [ka, ki] = [N.slice(9, 12), N.slice(12, 15)];
      if (s !== sisi) {
        if (sisi && ini.length > 30 && i > 300) for (const [n, f] of [['awal', 0.15], ['tengah', 0.65]]) fase[n].push(ini[Math.floor(f * ini.length)]);
        sisi = s; ini = [];
      }
      ini.push(h.ski.keadaan.S > 0 ? [...ki, ...ka] : [...ka, ...ki]); // luar, lalu dalam
    }
    const rata = (a, j) => a.reduce((t, v) => t + v[j], 0) / a.length, { awal, tengah } = fase;
    assert.ok(tengah.length >= 5, `${nama} ${benih}: ${tengah.length} belokan`);
    assert.ok(rata(awal, 0) - rata(tengah, 0) > 0.08, `${nama} ${benih}: tangan luar merapat ${rata(awal, 0).toFixed(2)} ke ${rata(tengah, 0).toFixed(2)} m`);
    assert.ok(rata(tengah, 2) - rata(awal, 2) > 0.04, `${nama} ${benih}: tangan luar maju ${rata(awal, 2).toFixed(2)} ke ${rata(tengah, 2).toFixed(2)} m`);
    assert.ok(rata(tengah, 3) > 0.36, `${nama} ${benih}: tangan dalam ${rata(tengah, 3).toFixed(2)} m dari tengah dada`);
  }
});

test('tancap tongkat jatuh di sisi belokan baru', () => {
  const h = buatSkenario('pendek');
  let jumlah = 0, benar = 0;
  for (let i = 0; i < 60 * 20; i++) {
    const p = h.langkah(1 / 60);
    for (const e of p.kejadian) if (e.jenis === 'tancap_tongkat') { jumlah++; if (Math.sign(e.sisi) === Math.sign(h.ski.keadaan.niat)) benar++; }
  }
  assert.ok(jumlah >= 6, `tancap ${jumlah}`);
  assert.ok(benar / jumlah > 0.9);
});

test('satu pemain cukup murah untuk 60 Hz', () => {
  const h = buatSkenario('campur');
  for (let i = 0; i < 600; i++) h.langkah(1 / 60);
  const lama = [];
  for (let i = 0; i < 1200; i++) { const t = performance.now(); h.langkah(1 / 60); lama.push(performance.now() - t); }
  // Median, supaya mesin yang sedang sibuk tidak menggagalkan ukuran.
  const med = lama.sort((a, b) => a - b)[600];
  assert.ok(med <= 0.3, `${med.toFixed(3)} ms per frame`);
});

test('gerak menerima keadaan tanpa medan dan dt tak tetap', () => {
  const ski = buatSki({ medan: { tinggi: (x, z) => z * 0.2 } }), g = buatGerak();
  ski.taruh(0, 0, 0, 5);
  for (let i = 0; i < 200; i++) {
    const dt = [0.004, 0.016, 0.033, 0.05][i % 4];
    const m = { belok: Math.sin(i / 20) };
    assert.ok(g.langkah(dt, ski.langkah(dt, m), m).rot.every(Number.isFinite));
  }
});

test('ketukan tombol kiri-kanan jadi belokan rekreasi: condong wajar dan tidak jatuh', () => {
  for (const [derajat, v0] of [[10, 8], [14, 11], [14, 14], [18, 11]]) {
    // [lama ditahan, jeda antar tombol, condong tungkai puncak terkecil, terbesar]; rekaman pemain mahir: 25-48 derajat.
    for (const [tahan, jeda, kecil, besar] of [[0.3, 0.3, 10, 25], [0.5, 0, 10, 34], [0.5, 0.2, 15, 34], [0.8, 0.2, 25, 46], [1.2, 0.3, 30, 50], [1.2, 0, 30, 50]]) {
      const medan = {
        tinggi: (x, z) => z * Math.tan(derajat * RAD),
        permukaan: (x, z, o) => Object.assign(o, { giling: 1, bubuk: 0, gundukan: 0, es: 0, batu: 0 }),
      };
      const ski = buatSki({ medan }), gerak = buatGerak({}), k = ski.keadaan, di = `${derajat} derajat ${v0} m/dtk tahan ${tahan} jeda ${jeda}`;
      ski.taruh(0, 0, 0, v0);
      let tombol = 0, kiri = 0, kanan = 0;
      for (let i = 0; i < 60 * 10; i++) {
        const t = i / 60, ke = Math.floor(t / (tahan + jeda));
        const mau = t - ke * (tahan + jeda) < tahan ? (ke % 2 ? -1 : 1) : 0;
        tombol += Math.max(-11 / 60, Math.min(11 / 60, mau - tombol)); // penghalus papan tombol di masukan.js
        const masukan = { belok: tombol, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null };
        ski.langkah(1 / 60, masukan);
        const pose = gerak.langkah(1 / 60, k, masukan, medan);
        assert.ok(!k.jatuh, `${di} jatuh pada ${t.toFixed(1)}`);
        const J = posisiSendi(pose), tengah = (s, i) => (J[IDX[s + '_ki']][i] + J[IDX[s + '_ka']][i]) / 2;
        const d = [0, 1, 2].map((i) => tengah('paha', i) - tengah('kaki', i));
        const condong = Math.atan2(d[0] * Math.cos(k.arah) - d[2] * Math.sin(k.arah), d[1]) / RAD;
        if (t > 2) { kanan = Math.max(kanan, condong); kiri = Math.max(kiri, -condong); }
      }
      for (const puncak of [kiri, kanan]) assert.ok(puncak > kecil && puncak < besar, `${di}: kiri ${kiri.toFixed(0)} kanan ${kanan.toFixed(0)}`);
    }
  }
});

// ---- cacat yang pernah lolos: tongkat, grab, antre gondola, pindah tempat ----
const lurusSaja = (tinggi) => ({ tinggi, permukaan: (x, z, o) => Object.assign(o, { giling: 1, bubuk: 0, gundukan: 0, es: 0, batu: 0 }) });
const MASUKAN = { belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null };
const letakDi = (benda, titik) => qPutar([0, 0, 0], benda.quat, titik).map((v, i) => v + benda.pos[i]);
const jarak = (a, b) => Math.hypot(...kurang(a, b));
const putaran = (pose, tulang, v) => qPutar([0, 0, 0], pose.rot.slice(IDX[tulang] * 4, IDX[tulang] * 4 + 4), v);
const tegakDada = (pose) => sudut(putaran(pose, 'dada', [0, 1, 0]), [0, 1, 0]);
const bungkus = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function jarakRuas(a, b, c, d) {
  let m = Infinity;
  for (let i = 0; i <= 24; i++) {
    const p = a.map((v, j) => v + (b[j] - v) * i / 24), e = kurang(d, c), w = kurang(p, c);
    const t = Math.max(0, Math.min(1, (w[0] * e[0] + w[1] * e[1] + w[2] * e[2]) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2)));
    m = Math.min(m, jarak(p, c.map((v, j) => v + e[j] * t)));
  }
  return m;
}
// Laju tiap sendi (rad/s) di bawah batas yang sama dengan skenario biasa.
const batasSendi = (t) => (/^(pinggul|perut|dada|leher|bahu)/.test(t) ? 9 : /^kepala/.test(t) ? 11 : /^tangan/.test(t) ? 40 : 26);
function periksaLaju(rot, lama, dt, di) {
  if (lama) for (let j = 0; j < TULANG.length; j++) { const w = qBeda(rot, lama, j * 4) / dt; assert.ok(w < batasSendi(TULANG[j]), `${di} ${TULANG[j]} ${w.toFixed(1)} rad/s`); }
  return Float32Array.from(rot);
}

test('jongkok: batang tongkat di sisi rusuk, tidak menembus badan atau tungkai', () => {
  for (const benih of [1, 2, 3, 7, 11]) {
    const medan = lurusSaja((x, z) => z * Math.tan(16 * RAD)), ski = buatSki({ medan, tubuh: { kemahiran: 0.92, benih } }), gerak = buatGerak({ kemahiran: 0.92, benih });
    ski.taruh(0, 0, 0, 15);
    let n = 0, badan = 0, paha = 0;
    for (let i = 0; i < 60 * 10; i++) {
      const pose = gerak.langkah(1 / 60, ski.langkah(1 / 60, { ...MASUKAN, tekuk: 1 }), null, medan);
      if (ski.keadaan.mode !== 'jongkok' || i < 120) continue;
      const J = posisiSendi(pose);
      for (const s of ['ka', 'ki']) {
        const T = pose.tongkat[s], a = letakDi(T, [0, -0.1, 0]), b = letakDi(T, [0, -1.2, 0]), d = (x, y) => jarakRuas(a, b, J[IDX[x]], J[IDX[y]]);
        n++;
        if (Math.min(d('pinggul', 'perut'), d('perut', 'dada'), d('dada', 'leher')) < 0.11) badan++;
        if (Math.min(d('paha_ka', 'betis_ka'), d('paha_ki', 'betis_ki')) < 0.05) paha++;
        assert.ok(kurang(b, a)[2] > 0.8, 'ujung tongkat ke belakang');
      }
    }
    assert.ok(n > 600 && badan / n < 0.06 && paha === 0, `benih ${benih}: badan ${(100 * badan / n).toFixed(0)} % paha ${(100 * paha / n).toFixed(0)} %`);
  }
});

// Jarak sumbu batang terdekat ke tulang paha atau betis mana pun.
function batangKeTungkai(pose) {
  const J = posisiSendi(pose);
  return Math.min(...['ka', 'ki'].flatMap((s) => {
    const t = pose.tongkat[s], a = letakDi(t, [0, -0.15, 0]), b = letakDi(t, [0, -1.15, 0]);
    return ['ka', 'ki'].flatMap((q) => [jarakRuas(a, b, J[IDX[`paha_${q}`]], J[IDX[`betis_${q}`]]), jarakRuas(a, b, J[IDX[`betis_${q}`]], J[IDX[`kaki_${q}`]])]);
  }));
}
test('meluncur berbelok: batang tongkat menyusuri tungkai, tidak menembusnya', () => {
  for (const km of [0.5, 0.65, 0.92]) for (const nama of ['panjang', 'campur', 'kiri_kanan']) {
    let n = 0, tembus = 0;
    for (const benih of [1, 3]) {
      const h = buatSkenario(nama, { benih, km });
      for (let i = 0; i < 60 * 20; i++) {
        const pose = h.langkah(1 / 60);
        if (h.ski.keadaan.mode !== 'luncur' || i < 60 || i % 2) continue;
        n++;
        if (batangKeTungkai(pose) < 0.1) tembus++; // di dalam kain celana
      }
    }
    assert.ok(n > 900 && tembus / n < 0.03, `${nama} km ${km}: ${(100 * tembus / n).toFixed(1)} % dari ${n} bingkai`);
  }
});

// Ruas p-q memotong segitiga a-b-c.
function memotong(p, q, a, b, c) {
  const isi = (u, v, w) => u[0] * (v[1] * w[2] - v[2] * w[1]) + u[1] * (v[2] * w[0] - v[0] * w[2]) + u[2] * (v[0] * w[1] - v[1] * w[0]), d = kurang(q, p), [x, y, z] = [a, b, c].map((t) => kurang(t, p));
  const sisi = [isi(d, x, y), isi(d, y, z), isi(d, z, x)], n = (t) => isi(kurang(b, a), kurang(c, a), kurang(t, a));
  return (sisi.every((v) => v > 0) || sisi.every((v) => v < 0)) && n(p) * n(q) < 0;
}
test('meluncur berbelok: batang tongkat tidak tertahan terselip di antara kedua kaki', () => {
  for (const km of [0.6, 0.92]) for (let benih = 1; benih <= 10; benih++) {
    const h = buatSkenario('kiri_kanan', { benih, km }), lama = { ka: 0, ki: 0 };
    for (let i = 0; i < 60 * 20; i++) {
      const pose = h.langkah(1 / 60), J = posisiSendi(pose), [pa, pi, ba, bi, ka, ki] = ['paha_ka', 'paha_ki', 'betis_ka', 'betis_ki', 'kaki_ka', 'kaki_ki'].map((n) => J[IDX[n]]);
      for (const s of ['ka', 'ki']) {
        const t = pose.tongkat[s], ujung = letakDi(t, [0, -1.2, 0]);
        lama[s] = h.ski.keadaan.mode === 'luncur' && [[pa, ba, bi], [pa, bi, pi], [ba, ka, ki], [ba, ki, bi]].some((q) => memotong(t.pos, ujung, ...q)) ? lama[s] + 1 / 60 : 0;
        assert.ok(lama[s] < 0.3, `kemahiran ${km} benih ${benih}: tongkat ${s} terselip sampai t=${(i / 60).toFixed(2)}`);
      }
    }
  }
});

test('gundukan rapat: ujung tongkat tidak terbenam di salju', () => {
  for (const km of [0.45, 0.92]) for (let benih = 1; benih <= 5; benih++) {
    const h = buatSkenario('mogul', { benih, km });
    for (let i = 0; i < 60 * 20; i++) {
      const pose = h.langkah(1 / 60);
      for (const s of ['ka', 'ki']) {
        const u = letakDi(pose.tongkat[s], [0, -1.2, 0]), benam = h.medan.tinggi(u[0], u[2]) - u[1];
        assert.ok(benam < 0.035, `kemahiran ${km} benih ${benih} tongkat ${s} t=${(i / 60).toFixed(2)}: ujung ${(benam * 100).toFixed(1)} cm di dalam salju`);
      }
    }
  }
});

test('meluncur dari diam: tongkat tidak menancap di tungkai', () => {
  for (const km of [0.5, 0.92]) for (let benih = 1; benih <= 10; benih++) {
    const medan = medanUji('rata', 14), ski = buatSki({ medan, tubuh: { kemahiran: km, benih } }), gerak = buatGerak({ kemahiran: km, benih });
    ski.taruh(0, 0, 0, 0);
    const mulai = 2 + benih % 5;
    let run = 0, lama = 0;
    for (let i = 0; i < 60 * (mulai + 6); i++) {
      const t = i / 60 - mulai;
      ski.langkah(1 / 60, { ...MASUKAN, rem: t < 0 ? 1 : 0, belok: t < 2.5 ? 0 : Math.floor((t - 2.5) / 1.6) % 2 ? -0.8 : 0.8 });
      const pose = gerak.langkah(1 / 60, ski.keadaan, MASUKAN, medan);
      run = t >= 0 && ['luncur', 'bajak', 'rem'].includes(ski.keadaan.mode) && batangKeTungkai(pose) < 0.06 ? run + 1 : 0;
      lama = Math.max(lama, run / 60);
    }
    assert.ok(lama <= 0.5, `km ${km} benih ${benih}: ${lama.toFixed(2)} detik di dalam tungkai`);
  }
});

test('berdiri diam: kedua ski terbuka selebar pinggul', () => {
  const jarak = [1, 2, 3, 4, 5, 6].map((benih) => { const h = buatSkenario('diam', { benih }); let p; for (let i = 0; i < 300; i++) p = h.langkah(1 / 60); return Math.hypot(...kurang(p.ski.ka.pos, p.ski.ki.pos)); }).sort((a, b) => a - b);
  assert.ok((jarak[2] + jarak[3]) / 2 > 0.30, `jarak kedua ski ${jarak.map((x) => x.toFixed(2)).join(' ')} m`);
});

test('berdiri diam, duduk di salju, dan naik kursi: batang tongkat tidak menembus tungkai', () => {
  for (const [mode, detik] of [['diam', 40], ['duduk', 6], ['kursi', 7.2]]) {
    let n = 0, tembus = 0;
    for (let benih = 1; benih <= 12; benih++) {
      const h = buatSkenario(mode, { benih });
      for (let i = 0; i < 60 * detik; i++) {
        const pose = h.langkah(1 / 60);
        if (h.ski.keadaan.mode !== mode || i < 60 || i % 4) continue;
        n++;
        if (batangKeTungkai(pose) < 0.06) tembus++;
      }
    }
    assert.ok(n > 800 && tembus / n <= 0.03, `${mode}: ${(100 * tembus / n).toFixed(1)} % dari ${n} bingkai`);
  }
});

test('duduk semenit di kursi gantung: batang tongkat di celah antara lutut dan palang, tidak menembus keduanya', () => {
  const medan = lurusSaja(() => 0);
  let n = 0, tembus = 0, palang = 0;
  for (let benih = 1; benih <= 12; benih++) {
    const ski = buatSki({ medan, tubuh: { kemahiran: 0.92, benih } }), gerak = buatGerak({ kemahiran: 0.92, benih });
    ski.taruh(0, 0, 0, 0); ski.tumpangi({ jenis: 'kursi', pos: [0, 8, 0], arah: 0, fase: 'duduk', kemajuan: 1, sisi: 1, goyang: 0, ujungTurun: 0.24 });
    for (let i = 0; i < 30 * 60; i++) {
      ski.langkah(1 / 30, MASUKAN);
      const pose = gerak.langkah(1 / 30, ski.keadaan, null, medan);
      if (i <= 90 || i % 3) continue;
      n++;
      if (batangKeTungkai(pose) < 0.06) tembus++;
      // Palang tertutup (PALANG di render/properti/wahana.js): 76 cm di atas telapak dan 16 cm di depannya, setebal 6 cm.
      if (['ka', 'ki'].some((s) => jarakRuas(letakDi(pose.tongkat[s], [0, 0, 0]), letakDi(pose.tongkat[s], [0, -1.2, 0]), [-1, 8.76, -0.16], [1, 8.76, -0.16]) < 0.035)) palang++;
    }
  }
  assert.ok(tembus / n < 0.01, `tungkai ${(100 * tembus / n).toFixed(1)} % dari ${n} bingkai`);
  assert.ok(palang / n < 0.02, `palang ${(100 * palang / n).toFixed(1)} % dari ${n} bingkai`);
});

const PEGANG = { safety: { ka: ['ka', 0.05, -0.02] }, mute: { ki: ['ka', 0.05, -0.18] }, japan: { ki: ['ka', 0.05, -0.12] }, tail: { ka: ['ka', 0.03, 0.55] }, nose: { ki: ['ki', -0.03, -0.5] }, truckdriver: { ka: ['ka', 0.05, -0.42], ki: ['ki', -0.05, -0.42] } };
test('memutar dan salto di udara: batang tongkat ikut badan, tak menembus tubuh', () => {
  for (const [nama, sumbu] of [['putar', 'putar'], ['salto', 'salto']]) for (const arah of [1, -1]) for (const benih of [1, 2, 3]) {
    const medan = medanUji(SKENARIO[nama].medan, SKENARIO[nama].derajat), ski = buatSki({ medan, tubuh: { kemahiran: 0.92, benih } }), gerak = buatGerak({ kemahiran: 0.92, benih });
    ski.taruh(0, 0, 0, SKENARIO[nama].v0);
    const masuk = SKENARIO[nama].masuk({ benih });
    let dekat = Infinity, putar = 0;
    for (let i = 1; i <= 60 * 8; i++) {
      const m = masuk(i / 60, 1 / 60, ski.keadaan);
      m[sumbu] *= arah;
      const pose = gerak.langkah(1 / 60, ski.langkah(1 / 60, m), m, medan), u = ski.keadaan.udara;
      if (!u) continue;
      putar = Math.max(putar, Math.abs(u[sumbu]));
      const J = posisiSendi(pose);
      for (const s of ['ka', 'ki']) {
        const a = letakDi(pose.tongkat[s], [0, -0.3, 0]), b = letakDi(pose.tongkat[s], [0, -1.2, 0]);
        for (const [x, y] of [['pinggul', 'leher'], ['leher', 'kepala'], ['paha_ka', 'betis_ka'], ['paha_ki', 'betis_ki'], ['betis_ka', 'kaki_ka'], ['betis_ki', 'kaki_ki']]) dekat = Math.min(dekat, jarakRuas(a, b, J[IDX[x]], J[IDX[y]]));
      }
    }
    assert.ok(putar > 3 && dekat > 0.1, `${nama} ${arah} benih ${benih}: putaran ${putar.toFixed(1)} rad, batang ${dekat.toFixed(3)} m dari tubuh`);
  }
});

test('grab: tangan sampai ke ski dalam 0,4 detik dan menempel sampai dilepas', () => {
  for (const [grab, tangan] of Object.entries(PEGANG)) for (const benih of [1, 2, 7]) {
    const h = buatSkenario('grab', { grab, benih });
    let sejak = 0, n = 0, lama = null;
    for (let i = 0; i < 60 * 8; i++) {
      const pose = h.langkah(1 / 60), u = h.ski.keadaan.udara, di = `${grab} benih ${benih} t=${(i / 60).toFixed(2)}`;
      lama = u ? periksaLaju(pose.rot, lama, 1 / 60, di) : null;
      sejak = u?.grab ? sejak + 1 / 60 : 0;
      if (sejak <= 0.4 || u.sisa < 0.3) continue;
      const J = posisiSendi(pose), ukuran = ukur(pose);
      for (const [s, [sk, x, z]] of Object.entries(tangan)) {
        const d = jarak(letakDi(pose.ski[sk], [x, 0.07, z]), J[IDX['tangan_' + s]]);
        assert.ok(d <= 0.08, `${di} tangan ${s} ${d.toFixed(2)} m dari ski`);
        assert.ok(ukuran['siku_' + s] > 5, `${di} lengan terkunci`);
        n++;
      }
      for (const s of ['ka', 'ki']) assert.ok(ukuran['lutut_' + s] < 130 && ukuran['maju_' + s] < 38 && ukuran['lepas_' + s] < 0.01, `${di} ${JSON.stringify(ukuran)}`);
    }
    assert.ok(n > 10, `${grab} dipegang ${n} bingkai`);
  }
});

test('grab diganti di udara: tangan berpindah tanpa melompat', () => {
  const h = buatSkenario('grab'), u0 = h.ski.keadaan;
  let lalu = null, puncak = 0;
  for (let i = 0; i < 60 * 8; i++) {
    const pose = h.langkah(1 / 60), u = u0.udara;
    if (u && u.puncak > 0.3 && u.grab) u.grab = u.waktu < 0.7 ? 'safety' : 'nose'; // langkah berikutnya memakai jenis baru
    const T = kurang(posisiSendi(pose)[IDX.tangan_ka], u0.com);
    if (lalu && u?.grab) puncak = Math.max(puncak, jarak(T, lalu));
    lalu = T;
  }
  assert.ok(puncak > 0 && puncak < 0.12, `tangan ${puncak.toFixed(2)} m dalam satu bingkai`);
});

test('grab diganti di udara: ski, lutut, dan panggul mengejar jenis baru, lalu tangan sampai di titik pegangnya', () => {
  const jenis = ['safety', 'mute', 'japan', 'tail'], hz = 240;
  for (const a of jenis) for (const b of jenis) for (const jeda of [0, 0.05, 0.1]) {
    if (a === b) continue;
    const { ski, gerak, medan } = buatSkenario('grab', { grab: a, benih: 1 }), k = ski.keadaan;
    let lalu = null, pegang = 0;
    for (let i = 0; i < 8 * hz; i++) {
      const w = k.udara?.waktu, m = { ...MASUKAN, lompat: k.pos[2] < -44 && k.pos[2] > -50.5, grab: !k.diUdara ? null : w < 0.6 ? a : w < 0.6 + jeda ? null : b }; // jeda: tombol lepas di antara dua jenis
      ski.langkah(1 / hz, m);
      const pose = gerak.langkah(1 / hz, k, m, medan);
      if (!k.udara) { lalu = null; continue; }
      const J = posisiSendi(pose), di = `${a} ke ${b}, jeda ${jeda}, t=${k.udara.waktu.toFixed(3)}`;
      const kini = { titik: [pose.ski.ka.pos, pose.ski.ki.pos, J[IDX.betis_ka], J[IDX.betis_ki], pose.pinggul].map((v) => kurang(v, k.com)), q: ['ka', 'ki'].map((s) => [...pose.ski[s].quat]) };
      if (lalu && k.udara.waktu > 0.3) {
        kini.titik.forEach((v, j) => assert.ok(jarak(v, lalu.titik[j]) <= 0.05, `${di}: ${['ski ka', 'ski ki', 'lutut ka', 'lutut ki', 'panggul'][j]} ${jarak(v, lalu.titik[j]).toFixed(3)} m`));
        kini.q.forEach((q, j) => assert.ok(qBeda(q, lalu.q[j], 0) / RAD <= 8, `${di}: ski berputar ${(qBeda(q, lalu.q[j], 0) / RAD).toFixed(0)} derajat`));
      }
      lalu = kini;
      if (k.udara.waktu < 1 || k.udara.sisa < 0.3) continue;
      for (const [s, [sk, x, z]] of Object.entries(PEGANG[b])) { const d = jarak(letakDi(pose.ski[sk], [x, 0.07, z]), J[IDX['tangan_' + s]]); assert.ok(d <= 0.08, `${di}: tangan ${d.toFixed(2)} m dari ski`); pegang++; }
    }
    assert.ok(pegang > 0, `${a} ke ${b} sampai dipegang`);
  }
});

test('antre gondola: ski naik ke tangan dan turun lagi berangsur, tanpa menembus lantai', () => {
  for (const benih of [1, 2, 5]) {
    const medan = lurusSaja(() => 0), ski = buatSki({ medan, tubuh: { kemahiran: 0.9, benih } }), gerak = buatGerak({ benih }), k = ski.keadaan;
    const d = { jenis: 'diam', pos: [0, 0, 0], arah: 0, fase: 'duduk', kemajuan: 1, sisi: 1, goyang: 0, ujungTurun: 0 };
    ski.taruh(0, 0, 0, 0); ski.tumpangi(d);
    let lalu = null, lama = null, tegak = 0;
    for (let i = 0; i < 60 * 7; i++) {
      const t = i / 60, di = `benih ${benih} t=${t.toFixed(2)}`;
      d.jenis = t >= 1 && t < 4 ? 'gondola' : 'diam';
      ski.langkah(1 / 60, MASUKAN);
      const pose = gerak.langkah(1 / 60, k, null, medan), kini = ['ka', 'ki'].map((s) => [...pose.ski[s].pos]);
      if (lalu) kini.forEach((p, j) => assert.ok(jarak(p, lalu[j]) < 0.06, `${di} ski pindah ${jarak(p, lalu[j]).toFixed(2)} m`));
      lalu = kini; lama = periksaLaju(pose.rot, i > 12 ? lama : null, 1 / 60, di);
      for (const s of ['ka', 'ki']) for (const z of [-0.86, 0.86]) assert.ok(letakDi(pose.ski[s], [0, 0, z])[1] > -0.03, `${di} ski menembus lantai`);
      const naik = qPutar([0, 0, 0], pose.ski.ki.quat, [0, 0, -1])[1];
      if (t > 2.2 && t < 3.9) { assert.ok(naik > 0.99, di); tegak++; }
      if (t > 5.2) assert.ok(!pose.tanpaSki && ukur(pose).lepas_ki < 0.01, di);
    }
    assert.ok(tegak > 60);
  }
});

test('lepas dari lift atau antrean: badan tidak bergeser mendadak, ski segera di kaki', () => {
  for (const [jenis, lereng, laju] of [['diam', 0, 2.7], ['diam', 0.03, 2.6], ['diam', 0.1, 0], ['gondola', 0, 1], ['gondola', 0.03, 1]]) {
    const medan = lurusSaja((x, z) => z * lereng), ski = buatSki({ medan, tubuh: { kemahiran: 0.9, benih: 1 } }), gerak = buatGerak({ kemahiran: 0.9, benih: 1 }), k = ski.keadaan;
    const d = { jenis, pos: [0, 0, 0], arah: 0, fase: 'duduk', kemajuan: 1, sisi: 1, goyang: 0, ujungTurun: 0 };
    ski.taruh(0, 0, 0, 0); ski.tumpangi(d);
    let lalu = null, tangan = 0;
    for (let i = 0; i < 60 * 4; i++) {
      const t = i / 60 - 3, di = `${jenis} lereng ${lereng} t=${t.toFixed(2)}`;
      if (t < 0) { d.pos[2] -= laju / 60; d.pos[1] = d.pos[2] * lereng; } else if (i === 180) ski.taruh(d.pos[0], d.pos[2], 0, laju, true);
      ski.langkah(1 / 60, MASUKAN);
      const pose = gerak.langkah(1 / 60, k, null, medan), J = posisiSendi(pose), titik = ['pinggul', 'dada', 'kepala', 'betis_ka', 'betis_ki', 'kaki_ka', 'kaki_ki'];
      const kini = titik.map((n) => kurang(J[IDX[n]], k.pos));
      if (t >= 0) {
        kini.forEach((v, j) => assert.ok(jarak(v, lalu[j]) <= 0.03, `${di} ${titik[j]} bergeser ${(100 * jarak(v, lalu[j])).toFixed(1)} cm`));
        tangan += !!pose.tanpaSki;
      } else if (t > -0.5) assert.equal(!!pose.tanpaSki, jenis === 'gondola', di);
      lalu = kini;
    }
    assert.ok(tangan <= 12, `${jenis} ski masih di tangan ${(tangan / 60).toFixed(2)} dtk sesudah bebas`);
  }
});

test('ujung tongkat tidak menembus salju, tanah di bawah kursi, atau lantai kabin', () => {
  for (const nama of ['panjang', 'pendek', 'campur', 'mogul', 'jongkok', 'rem', 'diam', 'duduk', 'kursi', 'dorong', 'daki', 'lompat', 'jatuh', 'selip']) {
    const h = buatSkenario(nama);
    for (let i = 0; i < 60 * 12; i++) {
      const pose = h.langkah(1 / 60);
      for (const s of ['ka', 'ki']) { const u = letakDi(pose.tongkat[s], [0, -1.2, 0]), t = h.medan.tinggi(u[0], u[2]) - u[1]; assert.ok(t < 0.08, `${nama} t=${(i / 60).toFixed(2)} ${s} tembus ${t.toFixed(2)} m`); }
    }
  }
  // Kabin menggantung jauh di atas salju.
  const medan = lurusSaja(() => 0), ski = buatSki({ medan }), gerak = buatGerak({});
  ski.taruh(0, 0, 0, 0); ski.tumpangi({ jenis: 'gondola', pos: [0, 9, 0], arah: 0 });
  for (let i = 0; i < 60 * 30; i++) {
    const pose = gerak.langkah(1 / 60, ski.langkah(1 / 60, MASUKAN), null, medan);
    for (const s of ['ka', 'ki']) { const y = letakDi(pose.tongkat[s], [0, -1.2, 0])[1]; assert.ok(y > 9 - 0.03, `ujung ${s} ${(9 - y).toFixed(2)} m di bawah lantai kabin`); }
  }
});

test('batang tongkat tak berputar mendadak di genggaman', () => {
  for (const nama of ['jongkok', 'duduk', 'salto', 'putar', 'jatuh', 'selip', 'kursi']) {
    const h = buatSkenario(nama), lalu = {};
    for (let i = 0; i < 60 * 12; i++) {
      const pose = h.langkah(1 / 60);
      for (const s of ['ka', 'ki']) {
        const q = [...pose.tongkat[s].quat];
        if (lalu[s] && i > 12) assert.ok(qBeda(q, lalu[s], 0) * 60 < 60, `${nama} t=${(i / 60).toFixed(2)} ${s} ${(qBeda(q, lalu[s], 0) * 60).toFixed(0)} rad/s`);
        lalu[s] = q;
      }
    }
  }
});

test('naik gondola sampai puncak: ski tak melompat antara kaki, tangan, dan rak', async () => {
  const medan = await muatMedan(), p = buatPermainan({ medan, orang: 0 }), l = medan.lift.find((x) => x.jenis === 'gondola'), m = p.lift.mulutAntre(l.id);
  p.taruh(m.x, m.z, m.arah, 1);
  for (let i = 0; i < 30; i++) p.langkah(1 / 60);
  assert.ok(p.antre(l.id));
  const fase = new Set();
  let lalu = null;
  for (let i = 0; i < 60 * 600 && p.faseLift; i++) {
    const wahana = p.lift.dudukan('pemain').wahana, L = p.lift.ambilLift(l.id);
    p.percepat = p.faseLift === 'menumpang' && p.lift.wahana(L, wahana).tau < L.tau.turun - 15; // tengah perjalanan dipercepat
    p.langkah(1 / 60);
    const { pose, keadaan: k } = p.pemain, kini = ['ka', 'ki'].map((s) => kurang(pose.ski[s].pos, k.pos));
    if (lalu && !p.percepat && p.faseLift) kini.forEach((v, j) => assert.ok(jarak(v, lalu[j]) < 0.2, `${p.faseLift} ski pindah ${jarak(v, lalu[j]).toFixed(2)} m`));
    lalu = p.percepat ? null : kini; fase.add(p.faseLift);
  }
  assert.ok(fase.has('naik') && fase.has('pasang') && !p.faseLift, [...fase].join());
});

test('tancap tongkat di belokan berbunyi sekali, dari sisinya, dengan nilai bilangan', async () => {
  const medan = await muatMedan(), p = buatPermainan({ medan, orang: 0 });
  p.taruhDiJalur(medan.jalur[2].id, 0.3, { laju: 9 });
  let bunyi = 0;
  for (let i = 0; i < 60 * 15; i++) {
    p.langkah(1 / 60, { ...MASUKAN, belok: Math.floor(i / 66) % 2 ? -1 : 1 });
    for (const e of p.kejadian) {
      if (e.jenis !== 'tancap_tongkat' || e.sisi === 0) continue;
      const b = bunyiKejadian(e);
      assert.equal(e.oleh, 'pemain'); assert.ok(Math.abs(e.sisi) === 1 && Number.isFinite(b.kuat) && Number.isFinite(b.pan) && Math.sign(b.pan) === e.sisi, JSON.stringify([e, b]));
      bunyi++;
    }
  }
  assert.ok(bunyi >= 3 && bunyi <= 14, `${bunyi} bunyi tancap`);
});

test('pindah tempat saat jatuh: badan mulai berdiri, bukan dari rebah', async () => {
  const medan = await muatMedan(), p = buatPermainan({ medan, orang: 0 });
  const mulai = () => p.taruhDiJalur(medan.jalur[2].id, 0.3, { laju: 9 });
  const rebah = () => { p.ski.jatuhkan('tabrakan'); for (let i = 0; i < 180; i++) { p.langkah(1 / 60, MASUKAN); if (tegakDada(p.pemain.pose) > 60) return; } assert.fail('tak pernah rebah'); };
  for (const pindah of [mulai, () => p.berdiriLagi()]) {
    mulai(); for (let i = 0; i < 60; i++) p.langkah(1 / 60, MASUKAN);
    rebah(); pindah();
    let lama = null;
    for (let i = 0; i < 40; i++) {
      p.langkah(1 / 60, MASUKAN);
      assert.ok(tegakDada(p.pemain.pose) < 50, `bingkai ${i} dada ${tegakDada(p.pemain.pose).toFixed(0)} derajat`);
      lama = periksaLaju(p.pemain.pose.rot, i > 1 ? lama : null, 1 / 60, `bingkai ${i}`);
    }
  }
});

test('lepas dari rail: badan tak tersentak terhadap pusat massanya', () => {
  for (const cara of ['lurus', 'belok', 'putar']) for (const benih of [1, 2, 5]) for (const kemahiran of [0.92, 0.6]) {
    const medan = medanUji('rail', 10), ski = buatSki({ medan, tubuh: { kemahiran, benih } }), gerak = buatGerak({ kemahiran, benih }), k = ski.keadaan;
    ski.taruh(0, 0, 0, 8);
    let lalu = null, naik = false, bebas = 0;
    for (let i = 0; i < 60 * 7 && bebas < 30; i++) {
      const r = k.menumpang, m = { ...MASUKAN, lompat: !naik && k.pos[2] < -26 && k.pos[2] > -30.5, putar: +!!(r && cara === 'putar'), belok: +!!(r && cara === 'belok' && r.s > 1) };
      if (r) naik = true;
      const J = posisiSendi(gerak.langkah(1 / 60, ski.langkah(1 / 60, m), m, medan)), kini = ['pinggul', 'dada', 'kepala'].map((t) => kurang(J[IDX[t]], k.com));
      if (naik && !k.menumpang) bebas++;
      if (bebas === 1 || bebas === 2) kini.forEach((v, j) => assert.ok(jarak(v, lalu[j]) < 0.045, `${cara} benih ${benih} ${kemahiran}: ${(100 * jarak(v, lalu[j])).toFixed(1)} cm`));
      lalu = kini;
    }
    assert.ok(bebas > 1, `${cara} benih ${benih}: tak pernah lepas dari rail`);
  }
});

test('di rail melintang mata tetap ke ujung rail', () => {
  const h = buatSkenario('rail');
  let lintang = 0;
  for (let i = 0; i < 60 * 6; i++) {
    const pose = h.langkah(1 / 60), k = h.ski.keadaan;
    if (k.mode !== 'rail') continue;
    const p = putaran(pose, 'kepala', [0, 0, -1]), lari = bungkus(Math.atan2(-p[0], -p[2]) - k.arahLaju) / RAD;
    if (Math.abs(bungkus(k.arah - k.arahLaju)) > 40 * RAD) lintang++;
    assert.ok(Math.abs(lari) < 15, `t=${(i / 60).toFixed(2)} pandangan ${lari.toFixed(0)} derajat dari ujung rail`);
  }
  assert.ok(lintang > 3);
});

test('meluncur mundur: menoleh lewat satu bahu yang tetap', () => {
  for (const benih of [1, 2, 3]) for (const arah of [1, -1]) {
    const medan = lurusSaja((x, z) => z * 0.2), ski = buatSki({ medan, tubuh: { kemahiran: 0.92, benih } }), gerak = buatGerak({ kemahiran: 0.92, benih }), k = ski.keadaan;
    ski.taruh(0, 0, 0, 11);
    let n = 0, sisi = 0;
    for (let i = 0; i < 60 * 6; i++) {
      ski.langkah(1 / 60, { ...MASUKAN, lompat: i > 30 && i < 60, putar: i >= 50 && i < 100 && (!k.udara || Math.abs(k.udara.putar) < 2.6) ? arah : 0 });
      const pose = gerak.langkah(1 / 60, k, null, medan);
      if (!k.mundur || k.diUdara) { n = 0; sisi = 0; continue; }
      const p = putaran(pose, 'kepala', [0, 0, -1]), toleh = bungkus(Math.atan2(-p[0], -p[2]) - k.arah) / RAD;
      if (++n < 30) continue;
      sisi ||= Math.sign(toleh);
      assert.ok(toleh * sisi > 40, `benih ${benih} t=${(i / 60).toFixed(2)} toleh ${toleh.toFixed(0)} derajat`);
    }
  }
});

test('meluncur mundur sampai nyaris berhenti: kepala tidak berayun ke depan', () => {
  for (const [lereng, laju] of [[0, 4.5], [0.02, 4]]) for (const benih of [1, 2]) for (const arah of [1, -1]) {
    const medan = lurusSaja((x, z) => z * lereng), ski = buatSki({ medan, tubuh: { kemahiran: 0.92, benih } }), gerak = buatGerak({ kemahiran: 0.92, benih }), k = ski.keadaan;
    ski.taruh(0, 0, 0, laju);
    let n = 0, pelan = 0;
    for (let i = 0; i < 60 * 9; i++) {
      ski.langkah(1 / 60, { ...MASUKAN, lompat: i > 30 && i < 60, putar: i >= 50 && i < 100 && (!k.udara || Math.abs(k.udara.putar) < 2.6) ? arah : 0 });
      const p = putaran(gerak.langkah(1 / 60, k, null, medan), 'kepala', [0, 0, -1]);
      n = k.mundur && !k.diUdara ? n + 1 : 0;
      if (n < 60) continue;
      const toleh = Math.abs(bungkus(Math.atan2(-p[0], -p[2]) - k.arah)) / RAD;
      assert.ok(toleh > 80, `lereng ${lereng} benih ${benih} t=${(i / 60).toFixed(2)} laju ${k.laju.toFixed(2)} toleh ${toleh.toFixed(0)} derajat`);
      pelan += k.laju < 0.8;
    }
    if (!lereng) assert.ok(pelan > 5, `laju rendah hanya ${pelan} bingkai`);
  }
});

test('siku bergerak sama cepat pada 30 dan 240 bingkai per detik', () => {
  const siku = (hz) => {
    const medan = lurusSaja((x, z) => z * 0.2), gerak = buatGerak({ benih: 1 }), ski = buatSki({ medan }), arah = [];
    ski.taruh(0, 0, 0, 9);
    for (let i = 0; i < 90; i++) ski.langkah(1 / 60, MASUKAN);
    // Keadaan dibekukan, lalu sikapnya diganti: yang bekerja hanya penghalusan pose.
    const k = { ...ski.keadaan, kejadian: [], mode: 'jatuh' };
    for (let i = 0; i < 2 * hz; i++) gerak.langkah(1 / hz, k, null, medan);
    k.mode = 'jongkok';
    for (let i = 1; i <= hz / 2; i++) {
      const J = posisiSendi(gerak.langkah(1 / hz, k, null, medan));
      if (i % (hz / 30) === 0) for (const s of ['ka', 'ki']) arah.push(kurang(J[IDX['hasta_' + s]], J[IDX['lengan_' + s]]));
    }
    return arah;
  };
  const a = siku(30), b = siku(240), beda = Math.max(...a.map((v, i) => sudut(v, b[i])));
  assert.ok(beda < 7, `siku berselisih ${beda.toFixed(1)} derajat`);
});

test('meluncur lurus: sikap lengan tetap berganti dari waktu ke waktu', () => {
  const h = buatSkenario('lurus'), siku = [];
  for (let i = 0; i < 60 * 24; i++) { h.langkah(1 / 60); if (i > 360) siku.push(h.gerak.nilai[15]); }
  assert.ok(Math.max(...siku) - Math.min(...siku) > 0.3, `siku ${Math.min(...siku).toFixed(2)}..${Math.max(...siku).toFixed(2)}`);
});

test('berdiri lalu mendorong di lereng: tongkat tidak menyentak, dan ujungnya bertumpu di salju selagi berdiri', () => {
  let berdiri = 0, melayang = 0;
  for (const derajat of [14, 16, 18]) for (const km of [0.6, 0.92]) for (let benih = 1; benih <= 6; benih++) {
    const medan = lurusSaja((x, z) => z * Math.tan(derajat * RAD)), ski = buatSki({ medan, tubuh: { kemahiran: km, benih } }), gerak = buatGerak({ kemahiran: km, benih }), lalu = {};
    ski.taruh(0, 0, 0, 0);
    for (let i = 0; i < 60 * 16; i++) {
      const dorong = i >= 60 * 12;
      ski.langkah(1 / 60, { ...MASUKAN, rem: dorong ? 0 : 1, dorong: dorong ? 1 : 0 });
      const pose = gerak.langkah(1 / 60, ski.keadaan, null, medan);
      for (const s of ['ka', 'ki']) {
        const t = pose.tongkat[s], v = qPutar([0, 0, 0], t.quat, [0, -1, 0]), u = v.map((x, j) => t.pos[j] + 1.2 * x);
        if (i > 30) assert.ok(sudut(v, lalu[s]) * 60 * RAD < 15, `${derajat} derajat kemahiran ${km} benih ${benih} t=${(i / 60).toFixed(2)}: ${(sudut(v, lalu[s]) * 60 * RAD).toFixed(0)} rad/dtk`);
        if (i > 120 && !dorong) { berdiri++; melayang += u[1] - medan.tinggi(u[0], u[2]) > 0.05; }
        lalu[s] = v;
      }
    }
  }
  assert.ok(melayang / berdiri < 0.15, `ujung melayang ${(100 * melayang / berdiri).toFixed(0)} %`);
});

test('lompat sambil memutar: sesudah mendarat tongkat kembali ke sisinya sendiri', () => {
  for (const km of [0.6, 0.92]) for (const putar of [-1, 1]) for (let benih = 1; benih <= 8; benih++) {
    const medan = medanUji('rata', 14), ski = buatSki({ medan, tubuh: { kemahiran: km, benih } }), gerak = buatGerak({ kemahiran: km, benih }), k = ski.keadaan, lama = { ka: 0, ki: 0 };
    ski.taruh(0, 0, 0, 10);
    for (let i = 0, udara = 0, mendarat = 0; i < 300 && mendarat < 120 && !k.jatuh; i++) {
      ski.langkah(1 / 60, { ...MASUKAN, lompat: i > 60 && i < 81, putar: i > 66 && !mendarat ? putar : 0 });
      const p = gerak.langkah(1 / 60, k, null, medan);
      if (k.diUdara) udara++; else if (udara > 12) mendarat++;
      if (mendarat) for (const [s, sg] of [['ka', 1], ['ki', -1]]) {
        const u = qPutar([0, 0, 0], p.tongkat[s].quat, [0, -1.2, 0]).map((x, j) => x + p.tongkat[s].pos[j] - k.pos[j]);
        lama[s] = (u[0] * Math.cos(k.arah) - u[2] * Math.sin(k.arah)) * sg < -0.15 ? lama[s] + 1 / 60 : 0;
        assert.ok(lama[s] < 0.3, `kemahiran ${km} putar ${putar} benih ${benih}: tongkat ${s} menyilang sampai t=${(i / 60).toFixed(2)}`);
      }
    }
  }
});

test('tongkat tidak menyentak saat mendaki, mendorong, duduk, dan turun dari kursi', () => {
  for (const nama of ['daki', 'dorong', 'duduk', 'kursi']) for (const [hz, batas] of [[60, 8], [240, 5]]) for (const benih of [1, 2, 4]) {
    const h = buatSkenario(nama, { benih }), lalu = {};
    for (let i = 0; i < 9 * hz; i++) {
      const pose = h.langkah(1 / hz);
      for (const s of ['ka', 'ki']) {
        const t = pose.tongkat[s], v = qPutar([0, 0, 0], t.quat, [0, -1, 0]), u = v.map((x, j) => t.pos[j] + 1.2 * x), di = `${nama} benih ${benih} ${hz} Hz t=${(i / hz).toFixed(2)}`;
        if (i > 0.3 * hz) {
          const a = sudut(v, lalu[s]), benam = h.medan.tinggi(u[0], u[2]) - u[1];
          assert.ok(a < batas, `${di}: ${a.toFixed(1)} derajat dalam satu langkah`);
          assert.ok(benam < 0.031, `${di}: ujung ${(benam * 100).toFixed(1)} cm di dalam salju`);
        }
        lalu[s] = v;
      }
    }
  }
});
