import test from 'node:test';
import assert from 'node:assert/strict';
import { muatMedan } from '../public/js/dunia/medan.js';
import { buatSki, MASUKAN_KOSONG } from '../public/js/fisika/ski.js';
import { buatPermainan } from '../public/js/inti/permainan.js';

const H = 1 / 120;
const medan = await muatMedan();
const kicker = medan.taman.filter((f) => f.jenis === 'kicker');

// Meluncur lurus ke bibir. laju = laju di bibir yang dicari; ancang-ancangnya disetel sampai cocok.
function luncur(f, laju, lompat = false) {
  const fx = -Math.sin(f.arah), fz = -Math.cos(f.arah);
  const jauh = (p) => (p[0] - f.x) * fx + (p[2] - f.z) * fz;
  const coba = (awal, tekan) => {
    const ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8 } }), k = ski.keadaan, r = { udara: 0, darat: null, jatuh: null, vn: 0 };
    ski.taruh(f.x - fx * 10, f.z - fz * 10, f.arah, awal);
    for (let i = 0; i < 6 / H; i++) {
      const d = jauh(k.pos);
      ski.langkah(H, tekan && d > -k.laju * 0.3 && d < -0.1 ? { ...MASUKAN_KOSONG, lompat: true } : MASUKAN_KOSONG);
      if (r.bibir === undefined && jauh(k.pos) > -0.1) r.bibir = k.laju;
      for (const e of k.kejadian) {
        if (e.jenis === 'jatuh') r.jatuh = e.sebab;
        if (e.jenis === 'mendarat' && r.darat === null && jauh(k.pos) > 0) Object.assign(r, { udara: e.waktu, darat: jauh(k.pos), vn: e.vn });
      }
      if (r.jatuh || (r.darat !== null && jauh(k.pos) > r.darat + 8)) break;
    }
    return r;
  };
  let awal = laju + 1.5;
  for (let i = 0; i < 6; i++) awal += laju - coba(awal, false).bibir;
  return coba(awal, lompat);
}

test('Kelima kicker melontar menurut rancangannya tanpa menekan apa pun', () => {
  assert.equal(kicker.length, 5);
  for (const f of kicker) {
    const r = luncur(f, f.kecepatan), ket = `${f.nama}: ${JSON.stringify(r)}`;
    assert.ok(Math.abs(r.bibir - f.kecepatan) < 0.2, ket);
    assert.equal(r.jatuh, null, ket);
    assert.ok(Math.abs(r.udara / f.udara - 1) < 0.2, ket);
    assert.ok(r.darat > f.meja && r.darat < f.meja + f.panjangDarat, ket);
  }
});

test('Terlalu pelan mendarat di meja, terlalu cepat mendarat lebih jauh dan keras, lompat menambah tinggi', () => {
  for (const f of kicker) {
    const pas = luncur(f, f.kecepatan), pelan = luncur(f, f.kecepatan * 0.8), cepat = luncur(f, f.kecepatan * 1.2), pop = luncur(f, f.kecepatan, true);
    const ket = `${f.nama}: ${JSON.stringify({ pas, pelan, cepat, pop })}`;
    assert.ok(pelan.darat < f.meja && pelan.jatuh === null, ket);
    assert.ok(cepat.darat > pas.darat + 2 && cepat.vn > pas.vn + 1, ket);
    assert.ok(pop.udara > pas.udara + 0.15 && pop.udara < pas.udara + 0.42 && pop.jatuh === null, ket);
  }
});

test('Di bibir kicker ski tidak meloncat terhadap badan, dari arah mana pun datangnya', () => {
  const dt = 1 / 60, lewat = [];
  let lepas = 0;
  for (const f of kicker) for (const kali of [0.85, 1, 1.15, 1.3]) for (const sudut of [-20, -5, 0, 10, 20]) for (const belok of [0, 0.6]) {
    const a = f.arah + sudut * Math.PI / 180;
    const ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8 } }), k = ski.keadaan, pindah = [];
    ski.taruh(f.x + Math.sin(a) * 10, f.z + Math.cos(a) * 10, a, f.kecepatan * kali + 1.5);
    let lalu = null, naik = -1;
    for (let i = 0; i < 240 && (naik < 0 || i <= naik + 2); i++) {
      ski.langkah(dt, { ...MASUKAN_KOSONG, belok });
      const kini = ['ki', 'ka'].map((s) => k.ski[s].pos.map((v, c) => v - k.com[c]));
      pindah.push(lalu ? Math.max(...kini.map((p, s) => Math.hypot(...p.map((v, c) => v - lalu[s][c])))) : 0);
      lalu = kini;
      if (naik < 0 && k.kejadian.some((e) => e.jenis === 'lepas_landas') && Math.hypot(k.pos[0] - f.x, k.pos[2] - f.z) < f.lebar / 2) naik = i;
    }
    if (naik < 0) continue;
    lepas++;
    const maks = Math.max(...pindah.slice(naik - 2));
    if (maks > 0.05) lewat.push(`${f.nama} ${kali}x ${sudut} derajat belok ${belok}: ${(maks * 100).toFixed(1)} cm`);
  }
  assert.ok(lepas > 180, `hanya ${lepas} lepas landas`);
  assert.deepEqual(lewat, []);
});

test('Mogul, gelombang piste, dan landasan rel tidak melontar', () => {
  // Turun lurus tanpa menekan apa pun; loncatan kecil di mogul wajar, lontaran panjang tidak.
  for (const [cari, v, batas] of [['Gelombang', 5, 0.35], ['Kelana', 12, 0.05], ['Arunika', 14, 0.05]]) {
    const g = medan.jalur.find((j) => j.nama.includes(cari)).garis;
    for (const bagian of [0.3, 0.5, 0.7]) {
      const i = Math.floor(g.length * bagian), a = Math.atan2(g[i][0] - g[i + 1][0], g[i][1] - g[i + 1][1]);
      const ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8 } });
      ski.taruh(g[i][0], g[i][1], a, v);
      for (let n = 0; n < 4 / H; n++) {
        ski.langkah(H, MASUKAN_KOSONG);
        for (const e of ski.keadaan.kejadian) if (e.jenis === 'mendarat') assert.ok(e.waktu < batas, `${cari} ${bagian}: melayang ${e.waktu}`);
      }
    }
  }
  for (const f of medan.taman.filter((q) => q.jenis === 'rail' || q.jenis === 'box')) {
    const fx = -Math.sin(f.arah), fz = -Math.cos(f.arah), sisi = f.lebar / 2 + 0.6; // lewat di samping relnya
    const ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8 } });
    ski.taruh(f.x - fx * 8 - fz * sisi, f.z - fz * 8 + fx * sisi, f.arah, 7);
    for (let n = 0; n < 3 / H; n++) {
      ski.langkah(H, MASUKAN_KOSONG);
      // Turun dari undakan landasan boleh, dilontarkan naik tidak.
      for (const e of ski.keadaan.kejadian) if (e.jenis === 'lepas_landas') assert.ok(ski.keadaan.kec[1] < 0.5, `${f.nama}: terlontar ${ski.keadaan.kec[1]}`);
    }
  }
});

test('Quarterpipe: yang kehabisan laju tepat di bibirnya tidak berganti-ganti udara dan salju', () => {
  const f = medan.taman.find((q) => q.jenis === 'quarterpipe'), fx = -Math.sin(f.arah), fz = -Math.cos(f.arah);
  for (let laju = 6; laju <= 9; laju += 0.25) {
    const ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8 } });
    ski.taruh(f.x - fx * 14, f.z - fz * 14, f.arah, laju);
    let lepas = 0;
    for (let n = 0; n < 5 / H; n++) { ski.langkah(H, MASUKAN_KOSONG); lepas += ski.keadaan.kejadian.filter((e) => e.jenis === 'lepas_landas').length; }
    assert.ok(lepas <= 3, `${laju} m/dtk: ${lepas} kali lepas landas`);
  }
});

test('Menabrak pohon memberi tepat satu kejadian jatuh, dan membatalkan trik yang baru mendarat', () => {
  const p = buatPermainan({ medan, orang: 0 }), k = p.ski.keadaan, g = [0, 0];
  let tabrak = 0;
  for (let o = 0; o < medan.pohon.length && tabrak < 5; o += 5 * 37) {
    const [x, z, skala, , jenis] = medan.pohon.subarray(o, o + 5);
    const curam = Math.hypot(...medan.lereng(x, z, g));
    if (jenis > 2 || skala < 0.8 || curam < 0.1 || curam > 0.6) continue;
    p.taruh(x + g[0] / curam * 5, z + g[1] / curam * 5, Math.atan2(g[0], g[1]), 10);
    let jatuh = 0;
    for (let i = 0; i < 60; i++) { p.langkah(1 / 60); jatuh += p.kejadian.filter((e) => e.oleh === 'pemain' && e.jenis === 'jatuh').length; }
    if (k.jatuh) { tabrak++; assert.equal(jatuh, 1, `pohon di ${x.toFixed(0)}, ${z.toFixed(0)}`); }
  }
  assert.equal(tabrak, 5);
  const f = kicker[2];
  p.taruh(f.x + Math.sin(f.arah) * 10, f.z + Math.cos(f.arah) * 10, f.arah, f.kecepatan + 1.5);
  let darat = false;
  for (let i = 0; i < 360 && !darat; i++) { p.langkah(1 / 60, { ...MASUKAN_KOSONG, grab: k.udara?.sisa > 0.35 ? 'mute' : null }); darat = p.kejadian.some((e) => e.jenis === 'mendarat' && !e.gagal); }
  for (let i = 0; i < 12; i++) p.langkah(1 / 60);
  assert.ok(darat && p.trik.info?.nilai > 0, JSON.stringify([darat, p.trik.info]));
  p.ski.jatuhkan('tabrakan');
  for (let i = 0; i < 3; i++) p.langkah(1 / 60);
  assert.equal(p.trik.info.status, 'jatuh'); assert.equal(p.trik.info.nilai, 0);
});
