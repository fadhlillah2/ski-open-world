import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BAHAN } from '../public/js/suara/bahan.js';
import {
  CUACA, arahDengar, bunyiAngin, bunyiKejadian, bunyiLain, bunyiLift, bunyiSki, embusan, hitungSuara, napas, tekstur,
} from '../public/js/suara/parameter.js';
import { buatSuara, buatUrutan } from '../public/js/suara/suara.js';

const kaki = (lain) => ({ kontak: true, beban: 1, tepi: 0.3, selip: 0, ...lain });
const ski = (lain = {}) => ({
  pos: [0, 0, -7], kec: [0, 0, -15], laju: 15, g: 1, jongkok: 0, diUdara: false, jatuh: false, menumpang: null, kejadian: [],
  tanah: { giling: 1, bubuk: 0, es: 0, gundukan: 0 }, ski: { ki: kaki(), ka: kaki() }, ...lain,
});
const kamera = { pos: [0, 0, 0], arah: 0, kec: [0, 0, -15] };
const angka = (o) => Object.values(o).flatMap((v) => (typeof v === 'number' ? [v] : v && typeof v === 'object' ? angka(v) : []));

test('angin menguat dengan kecepatan dan bergeser ke sisi telinga yang menghadapnya', () => {
  const pada = (v, arah = 0) => bunyiAngin({ kec: [0, 0, -v], arah });
  for (const n of ['gemuruh', 'desir', 'desirNada']) assert.ok(pada(5)[n] < pada(12)[n] && pada(12)[n] < pada(25)[n], n);
  assert.ok(Math.abs(pada(15).pan) < 1e-9);
  // Menoleh ke kiri (arah positif): angin dari depan mengenai telinga kanan.
  assert.ok(pada(15, 1).pan > 0.3);
  assert.ok(pada(15, -1).pan < -0.3);
});

test('mengiris bersih berdesis tinggi, tergelincir menggerus rendah dan lebih keras', () => {
  const iris = bunyiSki(kaki({ tepi: 0.9, beban: 1.6 }), 16);
  const selip = bunyiSki(kaki({ tepi: 0.4, beban: 1.6, selip: 4 }), 16);
  assert.equal(iris.gerus, 0);
  assert.ok(iris.luncur > selip.luncur);
  assert.ok(selip.gerus > 2 * iris.luncur);
  assert.ok(iris.luncurNada > 2 * selip.gerusNada);
});

test('jenis salju: es berderak, bubuk teredam', () => {
  const k = kaki({ selip: 2.5 });
  const [giling, es, bubuk] = [{}, { es: 1 }, { bubuk: 1 }].map((t) => bunyiSki(k, 15, t));
  assert.ok(es.derak > 0.2 && giling.derak === 0);
  assert.ok(es.gerusNada > giling.gerusNada && bubuk.gerusNada < giling.gerusNada);
  assert.ok(bubuk.gerus < 0.4 * giling.gerus && bubuk.lembut > 0.1 && giling.lembut === 0);
});

test('melayang, berdiri diam, dan duduk di lift tidak membunyikan salju', () => {
  const senyap = (p) => ['luncur', 'gerus', 'derak', 'lembut'].every((n) => p.ki[n] === 0 && p.ka[n] === 0);
  const hitung = (s) => hitungSuara({ ski: s, kamera, cuaca: 'pagi', waktu: 3 });
  assert.ok(!senyap(hitung(ski())));
  assert.ok(senyap(hitung(ski({ diUdara: true }))));
  assert.ok(senyap(hitung(ski({ laju: 0, kec: [0, 0, 0] }))));
  assert.ok(senyap(hitung(ski({ menumpang: { jenis: 'kursi' } }))));
  assert.ok(!senyap(hitung(ski({ menumpang: { jenis: 'tarik' } }))));
  const rail = hitung(ski({ menumpang: { jenis: 'rail' } }));
  assert.ok(senyap(rail) && rail.rail > 0);
});

test('semua parameter berhingga dan terbatas di seluruh rentang masukan', () => {
  for (const cuaca of Object.keys(CUACA)) for (const laju of [0, 0.1, 10, 45]) for (const selip of [-20, 0, 6]) for (const beban of [0, 1, 6]) {
    for (const tanah of [undefined, { bubuk: 1, es: 1, gundukan: 1 }]) {
      const k = kaki({ selip, beban, tepi: 1.4 });
      const p = hitungSuara({ ski: ski({ laju, tanah, ski: { ki: k, ka: k } }), kamera: { ...kamera, kec: [laju, 0, 0] }, cuaca, waktu: laju * 7 });
      assert.ok(angka(p).every(Number.isFinite));
      for (const s of [p.ki, p.ka]) for (const n of ['luncur', 'gerus', 'derak', 'lembut']) assert.ok(s[n] >= 0 && s[n] <= 3.5, `${n}=${s[n]}`);
      assert.ok(p.angin.gemuruh <= 2.6 && Math.abs(p.ki.pan) <= 1);
    }
  }
});

test('parameter berubah mulus saat kecepatan dan selip berubah sedikit', () => {
  let lalu = null;
  for (let i = 0; i <= 600; i++) {
    const b = bunyiSki(kaki({ selip: i / 100 }), 0.2 + i / 25);
    if (lalu) for (const n of ['luncur', 'gerus']) assert.ok(Math.abs(b[n] - lalu[n]) < 0.06, `${n} melonjak di ${i}`);
    lalu = b;
  }
});

test('arah dengar memakai konvensi arah hadap proyek', () => {
  assert.ok(arahDengar([5, 0, 0], { pos: [0, 0, 0], arah: 0 }).pan > 0.5);
  // arah pi/2 menghadap -X, jadi -Z ada di kanan.
  assert.ok(arahDengar([0, 0, -5], { pos: [0, 0, 0], arah: Math.PI / 2 }).pan > 0.5);
});

test('lift terdengar hanya di dekatnya, menara terdekat dipilih', () => {
  const lift = [{ id: 2, jenis: 'kursi', bawah: { x: 0, z: 0 }, atas: { x: 0, z: -800 }, menara: [{ x: 0, z: -100 }, { x: 0, z: -300 }] }];
  const di = (x, z) => bunyiLift(lift, { pos: [x, 0, z], arah: 0 });
  assert.ok(di(5, 5).stasiun > 0.2);
  assert.equal(di(400, -400).stasiun + di(400, -400).kabel, 0);
  assert.ok(di(10, -400).kabel > 0);
  assert.equal(di(10, -290).menara.id, '2:1');
  assert.equal(di(10, -290).menara.pan < 0, true);
});

test('pemain lain: paling banyak tiga, terdekat dulu, nada turun saat menjauh', () => {
  const o = (x, z, vz) => ({ pos: [x, 0, z], kec: [0, 0, vz] });
  const diam = { pos: [0, 0, 0], arah: 0, kec: [0, 0, 0] };
  const h = bunyiLain([o(30, 0, -10), o(4, 0, -10), o(12, 0, -10), o(20, 0, -10), o(200, 0, -10)], diam);
  assert.deepEqual(h.map((x) => Math.round(x.jarak)), [4, 12, 20]);
  assert.ok(h[0].kuat > h[1].kuat && h[0].pan > 0);
  assert.ok(bunyiLain([o(0, -10, -15)], diam)[0].tempo < 1);
  assert.ok(bunyiLain([o(0, -10, 15)], diam)[0].tempo > 1);
});

test('napas bergantian tarik dan embus, lebih cepat saat berusaha', () => {
  const hitung = (usaha) => {
    const k = { fase: 0, usaha };
    const urut = [];
    for (let i = 0; i < 20 * 60; i++) { const n = napas(k, 1 / 60, { laju: 20, g: 1 + usaha, dorong: usaha }); if (n) urut.push(n.jenis); }
    return urut;
  };
  const santai = hitung(0);
  const berat = hitung(1);
  assert.ok(berat.length > santai.length);
  assert.ok(berat.every((j, i) => i === 0 || j !== berat[i - 1]));
});

test('kejadian fisika menjadi bunyi; pendaratan keras lebih kuat dan bubuk meredam', () => {
  assert.equal(bunyiKejadian({ jenis: 'grab' }), null);
  assert.ok(bunyiKejadian({ jenis: 'mendarat', vn: 7 }).kuat > bunyiKejadian({ jenis: 'mendarat', vn: 2 }).kuat);
  assert.ok(bunyiKejadian({ jenis: 'ganti_tepi', laju: 15 }, { bubuk: 1 }).kuat < bunyiKejadian({ jenis: 'ganti_tepi', laju: 15 }).kuat);
});

test('menabrak pohon berbunyi menurut kerasnya, dan jatuh serta benturan yang menyusul tidak menumpuk', () => {
  assert.ok(bunyiKejadian({ jenis: 'tabrak', benda: 'pohon', keras: 9 }).kuat > 2 * bunyiKejadian({ jenis: 'tabrak', benda: 'pohon', keras: 2 }).kuat);
  const urutan = buatUrutan(), dengar = (...kejadian) => urutan(1 / 60, { ski: ski({ kejadian }), kamera, cuaca: 'pagi', lift: [] }).picu.filter((b) => ['tabrak', 'jatuh', 'darat'].includes(b.bunyi));
  const tunggu = () => { for (let i = 0; i < 30; i++) dengar(); };
  dengar();
  assert.deepEqual(dengar({ jenis: 'tabrak', benda: 'pohon', keras: 10 }).map((b) => b.bunyi), ['tabrak']);
  const jatuh = dengar({ jenis: 'jatuh', laju: 12 });
  assert.deepEqual(jatuh.map((b) => [b.bunyi, b.sambung]), [['jatuh', true]]);
  assert.deepEqual(dengar({ jenis: 'benturan', laju: 6 }), []);
  tunggu();
  assert.deepEqual(dengar({ jenis: 'benturan', laju: 6 }).map((b) => b.bunyi), ['darat']);
  tunggu();
  assert.deepEqual(dengar({ jenis: 'jatuh', laju: 12 }).map((b) => [b.bunyi, b.sambung]), [['jatuh', false]]);
});

test('penumpang lift dan yang melayang tidak terdengar menggerus salju, kecuali di lift tarik', () => {
  const diam = { pos: [0, 0, 0], arah: 0, kec: [0, 0, 0] }, o = (lain) => bunyiLain([{ pos: [4, 0, 0], kec: [0, 0, -5], ...lain }], diam).length;
  assert.deepEqual([o({}), o({ menumpang: { jenis: 'tarik' } })], [1, 1]);
  assert.deepEqual([o({ menumpang: { jenis: 'kursi' } }), o({ menumpang: { jenis: 'gondola' } }), o({ diUdara: true })], [0, 0, 0]);
});

test('tab yang tampil lagi sebelum suspend() selesai tetap bersuara', async () => {
  // Seperti Firefox: state baru berubah sesudah suspend() selesai, bukan saat dipanggil.
  const tunda = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const simpul = () => new Proxy(() => {}, { get: (_, k) => (k === 'currentTime' ? 0 : k === Symbol.toPrimitive ? () => 1 : simpul()), set: () => true, apply: simpul });
  let mau = 'suspended', ctx;
  const palsu = function () {
    ctx = new Proxy({ state: 'suspended' }, { get(o, k) {
      if (k === 'state') return o.state;
      if (k !== 'resume' && k !== 'suspend') return k === 'currentTime' ? 0 : simpul();
      return async () => { mau = k === 'resume' ? 'running' : 'suspended'; await tunda(20); o.state = mau; };
    } });
    return ctx;
  };
  const dokumen = Object.assign(new EventTarget(), { hidden: false }), lama = [globalThis.document, globalThis.AudioContext];
  const tampil = (ya) => { dokumen.hidden = !ya; dokumen.dispatchEvent(new Event('visibilitychange')); };
  try {
    Object.assign(globalThis, { document: dokumen, AudioContext: palsu });
    const bahan = Object.fromEntries(Object.keys(BAHAN).map((n) => [n, new Float32Array(8)]));
    const s = buatSuara({ bahan, setelan: { suaraUtama: 1, suaraAngin: 1, suaraSki: 1, suaraSekitar: 1 }, target: new EventTarget() });
    await s.nyalakan();
    assert.equal(ctx.state, 'running');
    tampil(false);
    for (let i = 0; mau !== 'suspended'; i++) { assert.ok(i < 100, 'suspend() tak pernah dipanggil'); await tunda(5); }
    assert.equal(ctx.state, 'running');
    tampil(true);
    await tunda(60);
    assert.equal(ctx.state, 'running');
  } finally {
    [globalThis.document, globalThis.AudioContext] = lama;
  }
});

test('roda menara berbunyi sekali tiap menara yang dilewati saat naik kursi', () => {
  const lift = [{ id: 1, jenis: 'kursi', bawah: { x: 0, z: 0 }, atas: { x: 0, z: -300 }, menara: [{ x: 0, z: -80 }, { x: 0, z: -200 }] }];
  const urutan = buatUrutan();
  let n = 0;
  for (let z = 0; z > -300; z -= 5 / 60) {
    const pos = [0, 5, z];
    const { picu } = urutan(1 / 60, { ski: ski({ pos, kec: [0, 0, -5], laju: 5, menumpang: { jenis: 'kursi' } }), kamera: { pos, arah: 0, kec: [0, 0, -5] }, cuaca: 'pagi', lift });
    n += picu.filter((b) => b.bunyi === 'menara').length;
  }
  assert.equal(n, 2);
});

test('bahan bunyi: sama tiap dibuat, tanpa arus searah, tanpa puncak liar, sambungan ulang mulus', () => {
  for (const [nama, buat] of Object.entries(BAHAN)) {
    const x = buat();
    if (nama === 'kain') assert.deepEqual(x.slice(0, 500), buat().slice(0, 500));
    let rata = 0;
    let puncak = 0;
    let lompat = 0;
    for (let i = 0; i < x.length; i++) {
      rata += x[i] / x.length;
      puncak = Math.max(puncak, Math.abs(x[i]));
      if (i) lompat = Math.max(lompat, Math.abs(x[i] - x[i - 1]));
    }
    assert.ok(Math.abs(rata) < 0.01 && puncak <= 1.0001, `${nama}: rata ${rata}, puncak ${puncak}`);
    assert.ok(Math.abs(x[0] - x.at(-1)) <= lompat, `${nama}: sambungan ${x.at(-1)} ke ${x[0]}`);
  }
  assert.ok(Array.from({ length: 500 }, (_, i) => embusan(i)).every((v) => v >= 0 && v <= 1));
});

test('tekstur salju berayun di sekitar satu dan berbeda untuk tiap ski', () => {
  const v = Array.from({ length: 4000 }, (_, i) => tekstur(i * 0.21, 1));
  const rata = v.reduce((a, b) => a + b) / v.length;
  assert.ok(rata > 0.85 && rata < 1.25 && Math.min(...v) > 0.3 && Math.max(...v) < 2.6, `rata ${rata}`);
  assert.ok(v.some((x, i) => Math.abs(x - tekstur(i * 0.21, -1)) > 0.4));
});
