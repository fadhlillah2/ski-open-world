import test from 'node:test';
import assert from 'node:assert/strict';
import { buatSki, radiusCarving } from '../public/js/fisika/ski.js';
import { buatPilot } from '../public/js/fisika/pilot.js';
import { qPutar } from '../public/js/fisika/mat.js';

const RAD = Math.PI / 180;
const KM = 3.6;
const bidang = (derajat, tanah = {}) => ({
  tinggi: (x, z) => z * Math.tan(derajat * RAD),
  permukaan: (x, z, o) => Object.assign(o, { giling: 1, bubuk: 0, gundukan: 0, es: 0, batu: 0 }, tanah),
});
const m = (isi = {}) => ({ belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null, ...isi });
// Menjalankan t detik; f(waktu, keadaan) memberi masukan, lihat(keadaan, waktu) mengamati.
function jalan(ski, detik, f = () => m(), lihat = () => {}, dt = 1 / 60) {
  for (let i = 1; i <= Math.round(detik / dt); i++) {
    ski.langkah(dt, f(i * dt, ski.keadaan));
    lihat(ski.keadaan, i * dt);
  }
  return ski.keadaan;
}

test('energi tidak bertambah saat meluncur, berbelok, dan mengerem', () => {
  for (const masukan of [() => m(), () => m({ belok: 1 }), (t) => m({ belok: t % 3 < 1.5 ? 1 : -1 }), () => m({ rem: 1 })]) {
    const ski = buatSki({ medan: bidang(12) });
    ski.taruh(0, 0, 0, 10);
    jalan(ski, 1, masukan);
    let puncak = ski.energi();
    const awal = puncak;
    jalan(ski, 10, masukan, () => {
      const e = ski.energi();
      // Tungkai boleh memompa sedikit (naik-turun badan), bukan mendorong terus.
      assert.ok(e < puncak + 0.35 * 9.81, `energi naik ${(e - puncak).toFixed(2)} J/kg`);
      puncak = Math.min(puncak, e);
    });
    assert.ok(ski.energi() < awal);
  }
});

test('kelajuan akhir di lereng 15 derajat masuk akal, tegak dan jongkok', () => {
  const tegak = buatSki({ medan: bidang(15) });
  const jongkok = buatSki({ medan: bidang(15) });
  tegak.taruh(0, 0, 0, 10); jongkok.taruh(0, 0, 0, 10);
  const vt = jalan(tegak, 90).laju * KM, vj = jalan(jongkok, 90, () => m({ tekuk: 1 })).laju * KM;
  assert.ok(vt > 65 && vt < 90, `tegak ${vt}`);
  assert.ok(vj > 95 && vj < 130, `jongkok ${vj}`);
});

test('berhenti di datar dan bisa mendorong sendiri', () => {
  const ski = buatSki({ medan: bidang(0) });
  ski.taruh(0, 0, 0, 6);
  assert.ok(jalan(ski, 30).laju < 0.05);
  const jenis = new Set();
  jalan(ski, 12, () => m({ dorong: 1 }), (k) => k.siklus && jenis.add(k.siklus.jenis));
  assert.ok(ski.keadaan.laju > 1.8 && ski.keadaan.laju < 6, `laju ${ski.keadaan.laju}`);
  assert.deepEqual([...jenis].sort(), ['skating', 'tongkat']);
});

test('dorong di tanjakan: naik dengan langkah tulang ikan dan tidak merosot', () => {
  for (const tanjak of [0.1, 0.15]) {
    const ski = buatSki({ medan: { tinggi: (x, z) => -z * tanjak } });
    ski.taruh(0, 0, 0, 0);
    jalan(ski, 20, () => m({ dorong: 1 }));
    const puncak = -ski.keadaan.pos[2];
    assert.ok(puncak >= 15, `tanjakan ${tanjak}: ${puncak.toFixed(1)} m`);
    jalan(ski, 5, () => m());
    assert.ok(-ski.keadaan.pos[2] > puncak - 0.3);
  }
});

test('radius belok mengikuti sudut tepi', () => {
  // Di bawah laju kritis sqrt(g*R) ski menggurat penuh; radius harus dekat Rsc*cos(tepi).
  const hasil = [];
  for (const v0 of [8.5, 10, 11.5]) {
    const ski = buatSki({ medan: bidang(5), tubuh: { kemahiran: 1 } });
    ski.taruh(0, 0, 0, v0);
    let r = 0, th = 0, n = 0;
    jalan(ski, 2.6, () => m({ belok: 0.85 }), (k, t) => {
      if (t > 1.8) { r += k.radius; th += Math.abs(k.tepi); n++; }
    });
    hasil.push({ r: r / n, tepi: th / n });
  }
  for (const { r, tepi } of hasil) {
    const teori = radiusCarving(tepi);
    assert.ok(Math.abs(r / teori - 1) < 0.3, `radius ${r.toFixed(1)} teori ${teori.toFixed(1)} tepi ${(tepi / RAD).toFixed(0)}`);
  }
  const landai = buatSki({ medan: bidang(5) }), dalam = buatSki({ medan: bidang(5) });
  landai.taruh(0, 0, 0, 10); dalam.taruh(0, 0, 0, 10);
  jalan(landai, 2, () => m({ belok: 0.35 })); jalan(dalam, 2, () => m({ belok: 0.9 }));
  assert.ok(Math.abs(dalam.keadaan.tepi) > Math.abs(landai.keadaan.tepi) + 10 * RAD);
  assert.ok(dalam.keadaan.radius < landai.keadaan.radius);
});

test('belok kiri dan kanan setangkup', () => {
  const a = buatSki({ medan: bidang(14) }), b = buatSki({ medan: bidang(14) });
  a.taruh(0, 0, 0, 10); b.taruh(0, 0, 0, 10);
  const pola = (t) => (t < 1.5 ? 1 : t < 3 ? -1 : 0.5);
  for (let i = 1; i <= 300; i++) {
    a.langkah(1 / 60, m({ belok: pola(i / 60) }));
    b.langkah(1 / 60, m({ belok: -pola(i / 60) }));
    assert.ok(Math.abs(a.keadaan.com[0] + b.keadaan.com[0]) < 1e-6);
    assert.ok(Math.abs(a.keadaan.com[2] - b.keadaan.com[2]) < 1e-6);
    assert.ok(Math.abs(a.keadaan.tepi + b.keadaan.tepi) < 1e-6);
  }
});

test('ganti tepi butuh 0,2-0,8 detik dan ski melintas di bawah badan', () => {
  const ski = buatSki({ medan: bidang(14) });
  ski.taruh(0, 0, 0, 11);
  jalan(ski, 2, () => m({ belok: 1 }));
  assert.ok(ski.keadaan.condong > 25 * RAD);
  const dari = ski.keadaan.condong;
  let mulai = 0, selesai = 0, gMaks = 0;
  jalan(ski, 1.5, () => m({ belok: -1 }), (k, t) => {
    if (!mulai && k.condong < dari * 0.9) mulai = t;
    if (!selesai && k.condong < -20 * RAD) selesai = t;
    gMaks = Math.max(gMaks, k.g);
  });
  const lama = selesai - mulai;
  assert.ok(lama > 0.2 && lama < 0.8, `lama ${lama}`);
  assert.ok(gMaks > 1.2 && gMaks < 3.2, `g ${gMaks}`);
});

test('gigitan tepi lebih lemah di es dan ski luar menanggung lebih banyak beban', () => {
  const g = buatSki({ medan: bidang(14) }), e = buatSki({ medan: bidang(14, { giling: 0, es: 1 }) });
  g.taruh(0, 0, 0, 14); e.taruh(0, 0, 0, 14);
  const ganti = () => m({ belok: 1 });
  jalan(g, 2, ganti); jalan(e, 2, ganti);
  assert.ok(e.keadaan.S < g.keadaan.S - 0.15, `es ${e.keadaan.S} giling ${g.keadaan.S}`);
  const { ki, ka } = g.keadaan.ski;
  const bagi = ki.beban / (ki.beban + ka.beban);
  assert.ok(bagi > 0.6 && bagi < 0.85, `ski luar ${bagi}`);
});

test('hockey stop menghentikan dari 50 km/jam dengan badan condong melawan laju', () => {
  const ski = buatSki({ medan: bidang(12) });
  ski.taruh(0, 0, 0, 14);
  let geser = 0, waktu = 0;
  jalan(ski, 6, () => m({ rem: 1 }), (k, t) => {
    geser = Math.max(geser, Math.abs(k.geser));
    if (!waktu && k.laju < 0.4) waktu = t;
  });
  assert.ok(geser > 65 * RAD);
  assert.ok(waktu > 1.8 && waktu < 4.5, `berhenti ${waktu}`);
  assert.ok(ski.keadaan.laju < 0.1);
});

test('bajak salju menahan laju pemula di jalur hijau', () => {
  const ski = buatSki({ medan: bidang(8), tubuh: { kemahiran: 0.1 } });
  ski.taruh(0, 0, 0, 3);
  jalan(ski, 12, () => m({ rem: 0.45 }));
  assert.ok(ski.keadaan.bajak > 0.4 && ski.keadaan.laju < 5, `laju ${ski.keadaan.laju}`);
});

const loncat = (tegak, isi = {}) => {
  // Dijatuhkan dari ketinggian lewat undakan supaya hasil pendaratan hanya bergantung pada sikap.
  const medan = { tinggi: (x, z) => (z > -20 ? z * 0.2 + tegak : z * 0.27 + 1.4) };
  const ski = buatSki({ medan });
  ski.taruh(0, -6, 0, 11);
  const kejadian = [];
  jalan(ski, 4, (t, k) => m(typeof isi === 'function' ? isi(t, k) : isi), (k) => kejadian.push(...k.kejadian));
  return { ski, darat: kejadian.find((e) => e.jenis === 'mendarat'), jatuh: kejadian.some((e) => e.jenis === 'jatuh'), kejadian };
};
test('pendaratan lurus bagus, pendaratan melintang atau terbalik gagal', () => {
  const bagus = loncat(2);
  assert.ok(bagus.darat && bagus.darat.mutu > 0.4 && !bagus.jatuh, JSON.stringify(bagus.darat));
  const seperempat = loncat(2, (t, k) => ({ putar: k.udara ? (Math.abs(k.udara.putar) < 0.6 ? 0.55 : 0.2) : 0 }));
  assert.ok(seperempat.jatuh || seperempat.darat.mutu < bagus.darat.mutu, JSON.stringify(seperempat.darat));
  const separuhSalto = loncat(1.2, (t, k) => ({ salto: 1 }));
  assert.ok(separuhSalto.jatuh);
});

test('mendarat dengan badan miring: ski menyusul ke bawah badan dengan bergeser di salju, tidak meloncat', () => {
  let miring = 0, tajam = false;
  for (const tegak of [1.2, 1.8, 2.5]) for (const laju of [8, 11, 14]) for (const lama of [0.05, 0.1, 0.2, 0.3]) for (const salto of [0, 1, 0.5, -0.5, -1]) {
    const tinggi = (x, z) => (z > -20 ? z * 0.2 + tegak : z * 0.27 + 1.4);
    const ski = buatSki({ medan: { tinggi }, tubuh: { kemahiran: 0.92, pemaaf: 0.8 } }), k = ski.keadaan;
    ski.taruh(0, -6, 0, laju);
    let lalu = null, darat = -1;
    for (let i = 0; i < 240 && !k.jatuh && !(darat >= 0 && i > darat + 60); i++) {
      ski.langkah(1 / 60, m({ salto: k.diUdara && k.udara.waktu < lama ? salto : 0 }));
      const e = k.kejadian.find((q) => q.jenis === 'mendarat' && !q.gagal && q.waktu > 0.2), ket = `tegak ${tegak} laju ${laju} salto ${salto} ${lama}`;
      if (e) { darat = i; tajam = e.miring > 30 * RAD; miring += e.miring > 25 * RAD; }
      const kini = ['ki', 'ka'].map((s) => [...k.ski[s].pos]);
      if (darat >= 0 && !k.diUdara && !k.jatuh) kini.forEach((p, s) => {
        const d = p.map((v, c) => v - lalu.ski[s][c] - (k.kec[c] + lalu.kec[c]) / 120), dn = d.reduce((j, v, c) => j + v * k.normal[c], 0);
        const geser = Math.hypot(...d.map((v, c) => v - dn * k.normal[c]));
        assert.ok(geser < 0.12, `${ket}: ski meloncat ${geser.toFixed(2)} m, ${i - darat} langkah sesudah mendarat`);
        assert.ok(Math.abs(p[1] - tinggi(p[0], p[2])) < 0.06, `${ket}: ski ${(p[1] - tinggi(p[0], p[2])).toFixed(2)} m dari salju`);
      });
      // Ujungnya tidak lama terbenam: tiga langkah kemudian ski sudah hampir rebah.
      if (tajam && darat >= 0 && i === darat + 3 && !k.diUdara && !k.jatuh) for (const s of ['ki', 'ka']) for (const z of [-0.6, 0.6]) {
        const u = qPutar([0, 0, 0], k.ski[s].quat, [0, 0, z]).map((v, c) => v + k.ski[s].pos[c]), beda = u[1] - tinggi(u[0], u[2]);
        assert.ok(Math.abs(beda) < 0.15, `${ket}: ujung ski ${beda.toFixed(2)} m dari salju 50 milidetik sesudah mendarat`);
      }
      if (darat >= 0 && i === darat + 60 && !k.diUdara) assert.ok(Math.abs((kini[0][2] + kini[1][2]) / 2 - k.pos[2]) < 0.06, `${ket}: ski belum di bawah badan`);
      lalu = { ski: kini, kec: [...k.kec] };
    }
  }
  assert.ok(miring > 10, `hanya ${miring} pendaratan miring`);
});

test('jatuh berakhir dengan bangun dan bisa meluncur lagi', () => {
  const ski = buatSki({ medan: bidang(15) });
  ski.taruh(0, 0, 0, 13);
  jalan(ski, 0.5);
  ski.jatuhkan('uji');
  const fase = new Set();
  let bangun = 0;
  jalan(ski, 12, () => m(), (k, t) => { fase.add(k.faseJatuh); if (!bangun && !k.jatuh) bangun = t; });
  assert.ok(fase.has('guling') && fase.has('bangun'));
  assert.ok(bangun > 3 && bangun < 10, `bangun ${bangun}`);
  jalan(ski, 4, () => m({ belok: ski.keadaan.arah > 0 ? 1 : -1 }));
  assert.ok(ski.keadaan.laju > 1.5);
});

test('jatuh di lereng curam berhenti dulu, baru bangun, dan tidak meluncur terus', () => {
  for (const [derajat, tanah] of [[15, {}], [36, {}], [40, {}], [45, {}], [35, { es: 1, giling: 0 }]]) {
    const ski = buatSki({ medan: bidang(derajat, tanah) }), k = ski.keadaan;
    ski.taruh(0, 0, 0, 12);
    ski.jatuhkan('uji');
    let lalu = 0, bangun = null, lama = 0;
    jalan(ski, 25, () => m(), (q, t) => {
      if (bangun === null && k.faseJatuh === 'bangun') bangun = lalu;
      if (k.jatuh && !(lama && t > lama + 0.1)) lama = t;
      lalu = k.laju;
    });
    assert.ok(bangun !== null && bangun < 1.5, `${derajat} derajat: bangun saat melaju ${bangun?.toFixed(1)} m/dtk`);
    assert.ok(lama < 15, `${derajat} derajat: ${lama.toFixed(1)} dtk`);
  }
});

test('satu hantaman badan ke salju tercatat sekali', () => {
  const ski = buatSki({ medan: { tinggi: (x, z) => (z > -10 ? z * 0.2 + 3 : z * 0.35) } }), k = ski.keadaan, hantam = [];
  ski.taruh(0, -5, 0, 10);
  jalan(ski, 2, () => m(), (q, t) => {
    if (k.udara?.waktu > 0.2) ski.jatuhkan('uji');
    for (const e of k.kejadian) if (e.jenis === 'benturan') hantam.push(t);
  });
  assert.ok(hantam.length > 0);
  hantam.slice(1).forEach((t, i) => assert.ok(t - hantam[i] > 0.1, `benturan beruntun pada ${hantam.map((e) => e.toFixed(2))}`));
});

test('salto: arah hadap tidak meloncat di udara maupun saat jatuh, badan tidak tersentak tegak saat gagal mendarat', () => {
  for (const salto of [1, -1]) for (const tegak of [1.2, 2, 3, 4]) {
    const ski = buatSki({ medan: { tinggi: (x, z) => (z > -20 ? z * 0.2 + tegak : z * 0.27 + 1.4) } }), k = ski.keadaan;
    ski.taruh(0, -6, 0, 11);
    let q = [...k.badan], arah = k.arah, udara = false;
    jalan(ski, 3, () => m({ salto }), () => {
      const ket = `salto ${salto}, tegak ${tegak}, ${k.mode}`;
      if (udara && k.jatuh && k.lamaJatuh < 0.02) {
        const putar = 2 * Math.acos(Math.min(1, Math.abs(q.reduce((n, v, i) => n + v * k.badan[i], 0)))) / RAD;
        assert.ok(putar < 35, `${ket}: badan berputar ${putar.toFixed(0)} derajat dalam satu langkah`);
      }
      if (udara || k.jatuh) assert.ok(Math.abs(Math.sin((k.arah - arah) / 2)) < 0.26, `${ket}: arah meloncat ${((k.arah - arah) / RAD).toFixed(0)} derajat`);
      q = [...k.badan]; arah = k.arah; udara = k.diUdara;
    });
  }
});

test('selesai bangun dari jatuh, badan dan ski tetap di tempatnya', () => {
  // Yang terakhir lereng berbatu: tinggi dan kemiringannya berganti dalam semeter.
  const batu = { tinggi: (x, z) => z * 0.35 + 0.35 * Math.sin(2.3 * x + 0.7) * Math.sin(2.1 * z) };
  for (const [derajat, x] of [[0, 0], [14, 0], [28, 0], ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ['berbatu', i * 0.4])]) {
    const ski = buatSki({ medan: derajat === 'berbatu' ? batu : bidang(derajat) }), k = ski.keadaan;
    ski.taruh(x, 0, 0, derajat ? 8 : 4);
    jalan(ski, 0.5);
    ski.jatuhkan('uji');
    let lama = null, bangun = false, selesai = false;
    jalan(ski, 12, () => m(), () => {
      const kini = { pos: [...k.pos], com: [...k.com], ka: [...k.ski.ka.pos], ki: [...k.ski.ki.pos] };
      if (bangun && !k.jatuh && !selesai) {
        selesai = true;
        for (const n in kini) {
          const geser = Math.hypot(...kini[n].map((v, i) => v - lama[n][i]));
          if (derajat !== 'berbatu' || n === 'pos' || n === 'com') assert.ok(geser < 0.05, `${derajat} derajat: ${n} meloncat ${geser.toFixed(3)} m`);
        }
      }
      bangun = k.faseJatuh === 'bangun';
      lama = kini;
    });
    assert.ok(selesai, `${derajat} derajat: tidak bangun`);
  }
});

test('rail: naik, meluncur sampai ujung, lalu mendarat', () => {
  const medan = { ...bidang(10), taman: [{ jenis: 'rail', id: 'r', x: 0, z: -20, arah: 0, panjang: 8, lebar: 0.1, tinggi: 0.4 }] };
  const ski = buatSki({ medan });
  ski.taruh(0, 0, 0, 8);
  const jenis = [];
  jalan(ski, 4, (t, k) => m({ lompat: k.pos[2] < -12 && k.pos[2] > -17 }), (k) => jenis.push(...k.kejadian));
  assert.ok(jenis.some((e) => e.jenis === 'naik_rail'));
  assert.ok(jenis.some((e) => e.jenis === 'turun_rail' && e.tuntas));
  assert.ok(!ski.keadaan.jatuh);
});

test('lompat di tengah rel menurun benar-benar melepaskan, lalu boleh mendarat lagi di rel yang sama', () => {
  const medan = { ...bidang(16), taman: [{ jenis: 'rail', id: 'r', x: 0, z: -20, arah: 0, panjang: 16, lebar: 0.1, tinggi: 0.4 }] };
  const ski = buatSki({ medan }), jenis = [];
  ski.taruh(0, 0, 0, 8);
  let lepas = 0, tinggi = 0, kembali = 0;
  jalan(ski, 5, (t, k) => m({ lompat: k.menumpang ? k.menumpang.s > 2 && k.menumpang.s < 4 : k.pos[2] < -12 && k.pos[2] > -17 }), (k, t) => {
    for (const e of k.kejadian) {
      jenis.push(e.jenis);
      if (e.jenis === 'turun_rail' && !lepas) { lepas = t; assert.ok(!e.tuntas); } else if (e.jenis === 'naik_rail' && lepas && !kembali) kembali = t;
    }
    if (lepas && !kembali) tinggi = Math.max(tinggi, k.pos[1] - medan.tinggi(k.pos[0], k.pos[2]) - 0.4);
  });
  assert.equal(jenis.filter((e) => e === 'naik_rail').length, 2, `${jenis}`);
  assert.ok(kembali - lepas > 0.35 && tinggi > 0.2, `kembali sesudah ${(kembali - lepas).toFixed(2)} dtk, setinggi ${tinggi.toFixed(2)} m`);
});

// Melompat ke boks dari berbagai jarak dan laju; di udara memakai masukan `trik`. lihat(k, sebelum) dipanggil tiap langkah.
function lompatKeBoks(trik, lihat) {
  const medan = { ...bidang(12), taman: [{ jenis: 'box', id: 'b', x: 0, z: -20, arah: 0, panjang: 10, lebar: 0.5, tinggi: 0.4 }] };
  for (const laju of [5, 6, 7, 8, 9]) for (const jarak of [2, 3, 4, 5, 6]) for (const tahan of [0.15, 0.3]) {
    const ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8 } }), k = ski.keadaan;
    ski.taruh(0, -10, 0, laju);
    for (let i = 0; i < 150; i++) {
      const s = -20 - k.pos[2], dulu = { com: [...k.com], kec: [...k.kec], udara: k.diUdara, atas: 1 - 2 * (k.badan[0] ** 2 + k.badan[2] ** 2) };
      ski.langkah(1 / 60, m({ lompat: s > -jarak - laju * tahan && s < -jarak, ...(k.diUdara ? trik : {}) }));
      if (lihat(k, dulu) === false) break;
    }
  }
}

test('melompat ke boks: badan tegak ditampung tanpa tersentak, yang rebah atau terbalik jatuh', () => {
  let jatuh = 0;
  for (const salto of [0, 0.6, -0.8, 1]) {
    let naik = 0;
    lompatKeBoks({ salto }, (k, dulu) => {
      if (dulu.udara && k.kejadian.some((e) => e.jenis === 'jatuh' && e.sebab === 'miring')) jatuh++;
      if (dulu.udara && k.mode === 'rail') {
        const loncat = Math.hypot(...k.com.map((v, c) => v - dulu.com[c] - (dulu.kec[c] + k.kec[c]) / 120));
        naik++;
        assert.ok(dulu.atas > 0.6, `salto ${salto}: naik dengan badan miring ${(Math.acos(dulu.atas) / RAD).toFixed(0)} derajat`);
        assert.ok(loncat < 0.1, `salto ${salto}: badan tersentak ${loncat.toFixed(2)} m`);
      }
      return !k.jatuh && !k.menumpang;
    });
    if (!salto) assert.ok(naik > 30 && !jatuh, `lompatan tegak: naik ${naik}, jatuh ${jatuh}`);
  }
  assert.ok(jatuh > 10, `hanya ${jatuh} yang jatuh`);
});

test('naik boks sesudah berputar: ski kanan tetap di kanan', () => {
  let naik = 0;
  for (const putar of [1, 0.5, -1]) lompatKeBoks({ putar }, (k, dulu) => {
    if (k.mode !== 'rail') return !k.jatuh;
    naik += dulu.udara;
    const kanan = (k.ski.ka.pos[0] - k.ski.ki.pos[0]) * Math.cos(k.arah) - (k.ski.ka.pos[2] - k.ski.ki.pos[2]) * Math.sin(k.arah);
    assert.ok(kanan > 0.1, `putar ${putar}: ski kanan ${kanan.toFixed(2)} m dari ski kiri`);
  });
  assert.ok(naik > 60, `naik ${naik}`);
});

test('naik rel dengan pelan mengangkat badan berangsur, tidak dalam satu langkah', () => {
  const medan = { ...bidang(6), taman: [{ jenis: 'box', id: 'b', x: 0, z: -7, arah: 0, panjang: 8, lebar: 0.5, tinggi: 0.35 }] };
  const ski = buatSki({ medan }), k = ski.keadaan;
  ski.taruh(0, 0, 0, 5);
  let y = k.pos[1], naik = 0, atas = 0;
  jalan(ski, 3, () => m(), (q, t) => {
    if (k.kejadian.some((e) => e.jenis === 'naik_rail')) naik = t;
    if (naik && t < naik + 0.3) assert.ok(k.pos[1] - y < 0.1, `kaki naik ${(k.pos[1] - y).toFixed(2)} m dalam satu langkah`);
    if (naik && Math.abs(t - naik - 0.2) < 0.01) atas = k.pos[1] - medan.tinggi(k.pos[0], k.pos[2]);
    y = k.pos[1];
  });
  assert.ok(naik && Math.abs(atas - 0.37) < 0.03, `di atas boks ${atas.toFixed(2)} m`);
});

test('laju penumpang lift tidak bergantung pada fps, juga saat dipercepat', () => {
  for (const dt of [1 / 60, 0.1, 0.2, 0.4]) {
    const ski = buatSki({ medan: bidang(0) }), d = { jenis: 'kursi', pos: [0, 3, 0], arah: 0, fase: 'duduk', kemajuan: 1, sisi: 1 };
    ski.tumpangi(d);
    for (let i = 0; i < 20; i++) { d.pos[2] -= 14 * dt; ski.langkah(dt); }
    assert.ok(Math.abs(ski.keadaan.laju - 14) < 1e-6, `dt ${dt.toFixed(3)}: ${ski.keadaan.laju.toFixed(1)} m/dtk`);
  }
});

test('jatuh karena tabrakan dari luar terbaca tepat sekali di langkah berikutnya', () => {
  const ski = buatSki({ medan: bidang(12) }), jatuh = [];
  const lihat = (k) => jatuh.push(...k.kejadian.filter((e) => e.jenis === 'jatuh'));
  ski.taruh(0, 0, 0, 12);
  jalan(ski, 0.5, undefined, lihat);
  ski.jatuhkan('tabrakan');
  ski.langkah(0, m()); // jeda tidak boleh menelannya
  jalan(ski, 1, undefined, lihat);
  assert.deepEqual(jatuh.map((e) => e.sebab), ['tabrakan']);
  // Yang dipindahkan sebelum sempat jatuh tidak membawanya.
  ski.taruh(0, 0, 0, 12); ski.jatuhkan('tabrakan'); ski.taruh(0, 0, 0, 12);
  jalan(ski, 1, undefined, lihat);
  assert.equal(jatuh.length, 1);
});

test('naik lift sambil mendorong, menahan lompat, atau mundur: sikapnya kembali biasa dengan halus', () => {
  const yawSki = (k, n) => { const [x, y, z, w] = k.ski[n].quat, a = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)) - k.arah; return Math.atan2(Math.sin(a), Math.cos(a)); };
  const naik = (ski, jenis) => {
    const k = ski.keadaan, awal = yawSki(k, 'ka');
    ski.tumpangi({ jenis, pos: [...k.pos], arah: k.arah, fase: 'masuk', kemajuan: 0, sisi: 1 });
    ski.langkah(1 / 60);
    assert.ok(Math.abs(yawSki(k, 'ka') - awal) < 4 * RAD, `${jenis}: ski tersentak ${((yawSki(k, 'ka') - awal) / RAD).toFixed(1)} derajat`);
    jalan(ski, 1.5);
    for (const n of ['ki', 'ka']) {
      const p = k.ski[n].pos;
      assert.ok(Math.abs(yawSki(k, n)) < RAD && k.ski[n].kontak, `${jenis}: ski ${n} miring ${(yawSki(k, n) / RAD).toFixed(1)} derajat`);
      assert.ok(Math.hypot(p[0] - k.pos[0], p[2] - k.pos[2]) < 0.2, `${jenis}: ski ${n} jauh`);
    }
    assert.deepEqual([k.lompatTekan, k.mundur, k.geser, k.lepasGigit], [0, false, 0, 0]);
  };
  for (const jenis of ['kursi', 'tarik']) {
    const dorong = buatSki({ medan: bidang(0) }), k = dorong.keadaan;
    dorong.taruh(0, 0, 0, 0);
    for (let i = 0; i < 900 && !(k.siklus?.jenis === 'skating' && k.siklus.kuat >= 1 && k.siklus.fase > 0.7); i++) dorong.langkah(1 / 60, m({ dorong: 1 }));
    assert.equal(k.siklus?.jenis, 'skating');
    naik(dorong, jenis);
    const lompat = buatSki({ medan: bidang(0) });
    lompat.taruh(0, 0, 0, 1);
    jalan(lompat, 1, () => m({ lompat: true }));
    naik(lompat, jenis);
    // Meluncur mundur sesudah mendarat berputar setengah.
    const mundur = buatSki({ medan: { tinggi: (x, z) => (z > -20 ? z * 0.2 + 2 : z * 0.27 + 1.4) } }), q = mundur.keadaan;
    mundur.taruh(0, -6, 0, 11);
    for (let i = 0; i < 600 && !(q.mundur && !q.diUdara); i++) mundur.langkah(1 / 60, m({ putar: q.udara && Math.abs(q.udara.putar) < 1.2 ? 0.55 : 0 }));
    assert.ok(q.mundur && !q.jatuh);
    naik(mundur, jenis);
  }
});

test('hasil hampir sama pada 30, 60, dan 144 fps', () => {
  const akhir = [30, 60, 144].map((fps) => {
    const ski = buatSki({ medan: bidang(14) });
    ski.taruh(0, 0, 0, 10);
    jalan(ski, 4, (t) => m({ belok: t < 2 ? 1 : -1 }), undefined, 1 / fps);
    return [...ski.keadaan.com];
  });
  for (const a of akhir) assert.ok(Math.hypot(a[0] - akhir[1][0], a[2] - akhir[1][2]) < 1.2, JSON.stringify(akhir));
});

test('pilot menuruni jalur berkelok 1 km tanpa jatuh', () => {
  const garis = [];
  for (let i = 0; i <= 200; i++) garis.push([45 * Math.sin(i / 22), -i * 5]);
  const medan = { tinggi: (x, z) => z * Math.tan(16 * RAD) + 1.2 * Math.sin(z / 19) + 0.4 * Math.sin(x / 9 + z / 13) };
  for (const [kemahiran, kecepatan, jenis] of [[0.95, 17, 'panjang'], [0.8, 12, 'pendek'], [0.6, 10, 'campur'], [0.25, 6, 'campur']]) {
    const ski = buatSki({ medan, tubuh: { kemahiran } });
    ski.taruh(0, 0, Math.atan2(-garis[1][0], 5), 3);
    const pilot = buatPilot({ garis, lebar: 28, gaya: { kemahiran, kecepatan, jenis, benih: 3 } });
    let t = 0, jatuh = 0, simpang = 0, tepi = 0;
    while (!pilot.selesai && t < 400) {
      const k = ski.langkah(1 / 60, pilot.langkah(1 / 60, ski.keadaan));
      t += 1 / 60;
      simpang = Math.max(simpang, Math.abs(pilot.simpang));
      for (const e of k.kejadian) { if (e.jenis === 'jatuh') jatuh++; if (e.jenis === 'ganti_tepi') tepi++; }
    }
    assert.ok(pilot.selesai, `${kemahiran} macet di ${pilot.kemajuan}`);
    assert.equal(jatuh, 0);
    assert.ok(simpang < 26, `menyimpang ${simpang}`);
    assert.ok(tepi >= 15, `belokan ${tepi}`);
  }
});

test('pilot tidak menahan satu belokan lebih dari 1,7 detik, dan lamanya beragam', () => {
  const garis = Array.from({ length: 161 }, (_, i) => [0, -i * 5]);
  for (const jenis of ['panjang', 'pendek']) for (const benih of [1, 2, 3]) {
    const ski = buatSki({ medan: bidang(16), tubuh: { kemahiran: 0.92 } }), pilot = buatPilot({ garis, lebar: 36, gaya: { kemahiran: 0.92, kecepatan: 15, jenis, benih, lepas: true } }), lama = [];
    ski.taruh(0, 0, 0, 12);
    let tanda = 0, mulai = 0;
    for (let t = 0; !pilot.selesai && t < 200; t += 1 / 60) {
      ski.langkah(1 / 60, pilot.langkah(1 / 60, ski.keadaan));
      const s = Math.sign(pilot.masukan.belok);
      if (s && s !== tanda) { if (tanda) lama.push(t - mulai); tanda = s; mulai = t; }
    }
    lama.shift(); // belokan pertama dimulai dari luncuran lurus
    const maks = Math.max(...lama), min = Math.min(...lama);
    assert.ok(pilot.selesai && lama.length > 20, `${jenis} ${benih}: ${lama.length} belokan`);
    assert.ok(maks < 1.7, `${jenis} ${benih}: ditahan ${maks.toFixed(2)} s`);
    assert.ok(maks > 1.4 * min, `${jenis} ${benih}: ${min.toFixed(2)}-${maks.toFixed(2)} s`);
  }
});

test('masukan belok pilot tetap di -1..1 saat belokan penuh mendadak dilepas ke meluncur lurus', () => {
  const garis = Array.from({ length: 161 }, (_, i) => [0, -i * 5]);
  let penuh = 0;
  for (const benih of [1, 2, 3]) {
    const ski = buatSki({ medan: bidang(16), tubuh: { kemahiran: 0.92 } }), pilot = buatPilot({ garis, lebar: 36, gaya: { kemahiran: 0.92, kecepatan: 9, ritme: 1, benih, lepas: true } });
    ski.taruh(0, 0, 0, 8);
    for (let t = 0; !pilot.selesai && t < 60; t += 1 / 60) {
      ski.langkah(1 / 60, pilot.langkah(1 / 60, ski.keadaan));
      assert.ok(Math.abs(pilot.masukan.belok) <= 1, `benih ${benih} pada ${t.toFixed(2)}: ${pilot.masukan.belok}`);
      pilot.lurus = !pilot.lurus && Math.abs(pilot.masukan.belok) === 1;
      if (pilot.lurus) penuh++;
    }
  }
  assert.ok(penuh > 5, `belokan penuh ${penuh} kali`);
});

// Rasa kendali: tombol nyala-mati lewat penghalus yang sama dengan masukan.js (0 ke 1 dalam 1/11 detik).
function kemudi(derajat, v0, mau, detik) {
  const ski = buatSki({ medan: bidang(derajat), tubuh: { kemahiran: 0.92, pemaaf: 0.8 } }), jejak = [];
  ski.taruh(0, 0, 0, v0);
  let tombol = 0;
  jalan(ski, detik, (t) => {
    const isi = mau(t), beda = (isi.belok ?? 0) - tombol;
    tombol += Math.sign(beda) * Math.min(Math.abs(beda), 11 / 60);
    return m({ ...isi, belok: tombol });
  }, (k, t) => {
    assert.ok(!k.jatuh, `jatuh pada ${t.toFixed(2)}`);
    const c = Math.cos(k.arahLaju), s = Math.sin(k.arahLaju), x = k.com[0] - k.pos[0], z = k.com[2] - k.pos[2];
    jejak.push({ t, arah: -k.arahLaju / RAD, condong: Math.atan2(x * c - z * s, k.com[1] - k.pos[1]) / RAD, laju: k.laju });
  });
  return jejak;
}
const saat = (jejak, f) => jejak.find(f)?.t ?? Infinity;

test('rasa kendali: tombol belok segera terasa di badan dan arah laju, tanpa rebah berlebihan atau gemetar', () => {
  const j = kemudi(11, 40 / KM, () => ({ belok: 1 }), 3.5);
  const badan = saat(j, (e) => e.condong > 3), laju = saat(j, (e) => e.arah > 3);
  assert.ok(badan <= 0.151, `condong 3 derajat sesudah ${badan.toFixed(2)} dtk`);
  assert.ok(laju <= 0.251, `arah laju 3 derajat sesudah ${laju.toFixed(2)} dtk`);
  assert.ok(Math.max(...j.map((e) => e.condong)) < 45);
  // Sesudah mantap condong tak bolak-balik: jumlah perubahannya hampir sama dengan perubahan bersihnya.
  const akhir = j.filter((e) => e.t > 1.8).map((e) => e.condong);
  const jumlah = akhir.slice(1).reduce((n, c, i) => n + Math.abs(c - akhir[i]), 0);
  assert.ok(jumlah < Math.abs(akhir.at(-1) - akhir[0]) + 3, `gemetar ${jumlah.toFixed(1)} derajat`);
});

test('rasa kendali: tombol yang ditukar mendadak membalik belokan, ketukan memberi belokan pendek, tahan memberi belokan panjang', () => {
  const tukar = kemudi(11, 40 / KM, (t) => ({ belok: t < 1.2 ? 1 : -1 }), 3);
  const balik = saat(tukar, (e) => e.t > 1.2 && e.condong < 0) - 1.2;
  assert.ok(balik <= 0.4, `badan berpindah sisi sesudah ${balik.toFixed(2)} dtk`);
  const lebar = (tahan, sela) => {
    const j = kemudi(12, 40 / KM, (t) => ({ belok: t % (2 * sela) < tahan ? 1 : t % sela < tahan ? -1 : 0 }), 8).filter((e) => e.t > 2);
    return { arah: Math.max(...j.map((e) => e.arah)) - Math.min(...j.map((e) => e.arah)), condong: Math.max(...j.map((e) => Math.abs(e.condong))) };
  };
  const ketuk = lebar(0.2, 0.5), tahan = lebar(1.6, 2);
  assert.ok(ketuk.condong > 8 && ketuk.condong < 25 && ketuk.arah < 20, `ketuk ${ketuk.condong.toFixed(0)} derajat, arah ${ketuk.arah.toFixed(0)}`);
  assert.ok(tahan.arah > 3 * ketuk.arah && tahan.condong < 48, `tahan ${tahan.condong.toFixed(0)} derajat, arah ${tahan.arah.toFixed(0)}`);
});

test('rasa kendali: rem dari 60 km/jam sampai berhenti, dan tombol maju melepaskan diri dari datar', () => {
  const rem = kemudi(12, 60 / KM, () => ({ rem: 1 }), 6);
  const henti = saat(rem, (e) => e.laju < 0.5);
  assert.ok(henti > 2 && henti < 4, `berhenti sesudah ${henti.toFixed(1)} dtk`);
  const datar = kemudi(0, 0, () => ({ dorong: 1 }), 5);
  assert.ok(saat(datar, (e) => e.laju > 1) < 0.8 && saat(datar, (e) => e.laju > 3) < 3.5, `1 m/dtk ${saat(datar, (e) => e.laju > 1)}, 3 m/dtk ${saat(datar, (e) => e.laju > 3)}`);
});
