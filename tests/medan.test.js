import assert from 'node:assert/strict';
import { readFile, stat, readdir } from 'node:fs/promises';
import test from 'node:test';
import { muatMedan } from '../public/js/dunia/medan.js';
import { buatRuas, ratakanJalur, ubinRuas } from '../public/js/render/medan.js';

const medan = await muatMedan();
const jalur = (nama) => medan.jalur.find((j) => j.nama === nama);
const jarak = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const P = (t) => [t.x, t.z];
// Titik tiap ~4 m di sepanjang garis jalur.
function susuri(garis, langkah = 4) {
  const out = [];
  for (let i = 1; i < garis.length; i++) {
    const [a, b] = [garis[i - 1], garis[i]], n = Math.max(1, Math.round(jarak(a, b) / langkah));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return [...out, garis.at(-1)];
}

test('tinggi cocok dengan sampel acuan dari pengolah data', () => {
  assert.ok(medan.acuan.length >= 150);
  for (const [x, z, y] of medan.acuan) assert.ok(Math.abs(medan.tinggi(x, z) - y) < 2e-3, `(${x}, ${z})`);
});

test('tinggi dan normal kontinu melintasi tepi dan sel petak halus', () => {
  const e = 1e-4, a = [0, 0, 0], b = [0, 0, 0];
  const periksa = (x, z, dx, dz) => {
    assert.ok(Math.abs(medan.tinggi(x - dx * e, z - dz * e) - medan.tinggi(x + dx * e, z + dz * e)) < 0.002, `tinggi (${x}, ${z})`);
    medan.normal(x - dx * e, z - dz * e, a); medan.normal(x + dx * e, z + dz * e, b);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.003, `normal (${x}, ${z})`);
  };
  for (const p of medan.data.petak) {
    for (let k = 0; k <= 200; k++) {
      const x = p.x0 + ((p.x1 - p.x0) * k) / 200, z = p.z0 + ((p.z1 - p.z0) * k) / 200;
      for (const geser of [1, 3, 7]) { // batas evaluasi petak dan garis simpul di dalamnya
        periksa(x, p.z0 + geser * p.sel, 0, 1); periksa(x, p.z1 - (geser + 1) * p.sel, 0, 1);
        periksa(p.x0 + geser * p.sel, z, 1, 0); periksa(p.x1 - (geser + 1) * p.sel, z, 1, 0);
      }
    }
  }
});

test('normal sama dengan beda hingga tinggi, dan satuan', () => {
  const n = [0, 0, 0], h = 0.01;
  for (const [x, z] of medan.acuan) {
    medan.normal(x, z, n);
    const gx = (medan.tinggi(x + h, z) - medan.tinggi(x - h, z)) / (2 * h), gz = (medan.tinggi(x, z + h) - medan.tinggi(x, z - h)) / (2 * h);
    assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-9);
    assert.ok(Math.abs(-n[0] / n[1] - gx) < 0.02 && Math.abs(-n[2] / n[1] - gz) < 0.02, `(${x}, ${z})`);
  }
});

test('sepuluh jalur turun terus dari awal ke akhir dan sesuai tingkatnya', () => {
  const tingkat = { Embun: 'hijau', Kelana: 'hijau', Arunika: 'biru', 'Lembah Sunyi': 'biru', Cemara: 'biru', 'Punggung Naga': 'merah', Elang: 'merah',
    Gelombang: 'hitam', 'Celah Batu': 'hitam', Taman: 'biru' };
  const rataMaks = { hijau: 20, biru: 27, merah: 40, hitam: 60 };
  assert.deepEqual(Object.fromEntries(medan.jalur.map((j) => [j.nama, j.tingkat])), tingkat);
  for (const j of medan.jalur) {
    assert.equal(j.lebar.length, j.garis.length, j.nama);
    assert.ok(j.panjang >= (j.nama === 'Taman' ? 600 : 1000) && j.panjang <= 4500, `${j.nama} ${j.panjang} m`);
    assert.ok((100 * j.turun) / j.panjang < rataMaks[j.tingkat], j.nama);
    // Mogul sengaja bergelombang; tanjakan lokalnya diukur terhadap kisi dasar yang dihaluskan 12 m.
    const y = susuri(j.garis).map(([x, z]) => medan.tinggi(x, z));
    let puncak = Infinity;
    for (let i = 3; i < y.length; i++) {
      const rata = (y[i] + y[i - 1] + y[i - 2] + y[i - 3]) / 4;
      assert.ok(rata < puncak + 0.05, `${j.nama} menanjak di meter ${i * 4}`);
      puncak = Math.min(puncak, rata);
    }
  }
});

test('koridor giling rata melintang dan Celah Batu tanpa cekungan buntu', () => {
  for (const j of medan.jalur.filter((j) => j.nama !== 'Celah Batu')) {
    const miring = [];
    for (let i = 5; i < j.garis.length - 5; i++) {
      const [x, z] = j.garis[i], [ax, az] = j.garis[i - 1], [bx, bz] = j.garis[i + 1], L = Math.hypot(bx - ax, bz - az), w = j.lebar[i] / 2 - 2;
      const h = (u) => medan.tinggi(x - ((bz - az) / L) * u, z + ((bx - ax) / L) * u);
      miring.push(Math.abs(h(w) - h(-w)) / (2 * w));
    }
    miring.sort((a, b) => a - b);
    assert.ok(miring[Math.floor(miring.length * 0.95)] < 0.2, `${j.nama} miring melintang ${miring.at(-1)}`);
  }
  // Tinggi terendah yang harus dilewati dari tiap titik koridor menuju ujung jalur; tepi koridor bukan dinding, jadi boleh melipir sampai 2 m di luarnya.
  const j = jalur('Celah Batu'), SEL = 0.5, garis = susuri(j.garis, SEL), M = 89, u = (i) => ((i % M) - 44) * SEL;
  const lebar = (s) => j.lebar[Math.round((s / garis.length) * (j.lebar.length - 1))] / 2, ujung = 340 / SEL; // sesudah ini lereng terbuka
  const h = new Float64Array((ujung + 1) * M).fill(NaN), air = h.map(() => Infinity);
  for (let i = 0; i < h.length; i++) {
    const s = Math.floor(i / M), [x, z] = garis[s], [ax, az] = garis[Math.max(0, s - 3)], [bx, bz] = garis[s + 3], L = Math.hypot(bx - ax, bz - az);
    if (Math.abs(u(i)) <= lebar(s) + 2) h[i] = medan.tinggi(x - ((bz - az) / L) * u(i), z + ((bx - ax) / L) * u(i));
    if (s === ujung) air[i] = h[i];
  }
  for (let berubah = true, r = 0; berubah; r++) {
    berubah = false;
    for (let k = 0; k < ujung * M; k++) {
      const i = r % 2 ? k : ujung * M - 1 - k, q = i % M;
      if (Number.isNaN(h[i])) continue;
      for (let ds = -1; ds <= 1; ds++) for (let dq = -1; dq <= 1; dq++) {
        const n = i + ds * M + dq;
        if (n < 0 || q + dq < 0 || q + dq >= M || !Number.isFinite(air[n])) continue;
        const y = Math.max(h[i], air[n]);
        if (y < air[i] - 1e-9) { air[i] = y; berubah = true; }
      }
    }
  }
  let dalam = 0, di = 0;
  for (let i = (30 / SEL) * M; i < ujung * M; i++) if (Math.abs(u(i)) <= lebar(Math.floor(i / M)) && air[i] - h[i] > dalam) { dalam = air[i] - h[i]; di = i; }
  assert.ok(dalam < 0.15, `cekungan ${dalam.toFixed(2)} m di meter ${Math.floor(di / M) * SEL}, ${u(di)} m dari garis`);
});

test('graf jalur-lift tersambung', () => {
  const dekat = 75, awal = (j) => j.garis[0], akhir = (j) => j.garis.at(-1);
  assert.deepEqual(medan.lift.map((l) => l.jenis).sort(), ['gondola', 'kursi', 'tarik']);
  for (const l of medan.lift) {
    assert.ok(medan.tinggi(l.atas.x, l.atas.z) > medan.tinggi(l.bawah.x, l.bawah.z) + 100, l.nama);
    assert.ok(medan.jalur.filter((j) => jarak(awal(j), P(l.atas)) < dekat).length >= 2, `pilihan turun dari ${l.nama}`);
  }
  // Ujung jalur sampai di stasiun bawah, atau di garis jalur lain yang akhirnya sampai.
  const sampai = new Set(medan.jalur.filter((j) => medan.lift.some((l) => jarak(akhir(j), P(l.bawah)) < dekat)));
  for (let ulang = 0; ulang < medan.jalur.length; ulang++) {
    for (const j of medan.jalur) if ([...sampai].some((k) => k.garis.some((q) => jarak(akhir(j), q) < k.lebar[0] / 2 + 15))) sampai.add(j);
  }
  assert.equal(sampai.size, medan.jalur.length);
  // Tiap awal jalur dapat dicapai: puncak lift atau cabang jalur lain.
  for (const j of medan.jalur) {
    assert.ok(medan.lift.some((l) => jarak(awal(j), P(l.atas)) < dekat) || medan.jalur.some((k) => k !== j && k.garis.some((q) => jarak(q, awal(j)) < 20)), j.nama);
  }
  // Dari stasiun bawah gondola semua stasiun lain tercapai lewat jalur.
  const tercapai = new Set([medan.lift.find((l) => l.jenis === 'gondola')]);
  for (let ulang = 0; ulang < 5; ulang++) {
    const bisa = new Set(medan.jalur.filter((j) => [...tercapai].some((l) => jarak(awal(j), P(l.atas)) < dekat)));
    for (const j of medan.jalur) if ([...bisa].some((k) => k.garis.some((q) => jarak(q, awal(j)) < 20))) bisa.add(j);
    for (const l of medan.lift) if ([...bisa].some((j) => jarak(akhir(j), P(l.bawah)) < dekat)) tercapai.add(l);
  }
  assert.equal(tercapai.size, 3);
});

test('jalur bersih: digiling, tanpa batu, pohon, menara lift, atau bangunan di tengahnya', () => {
  const q = {}, halang = [];
  for (let i = 0; i < medan.pohon.length; i += 5) halang.push([medan.pohon[i], medan.pohon[i + 1], 1, 'pohon']);
  for (let i = 0; i < medan.batu.length; i += 5) halang.push([medan.batu[i], medan.batu[i + 1], 1, 'batu']);
  for (const l of medan.lift) for (const m of l.menara) halang.push([m.x, m.z, 3, `menara ${l.id}`]);
  for (const b of medan.bangunan) if (b.jenis !== 'stasiun') halang.push([b.x, b.z, 8, b.nama]);
  const peta = new Map(), kunci = (x, z) => `${Math.floor(x / 32)},${Math.floor(z / 32)}`;
  for (const h of halang) { const k = kunci(h[0], h[1]); if (!peta.has(k)) peta.set(k, []); peta.get(k).push(h); }
  const tajuk = [];
  for (let i = 0; i < medan.pohon.length; i += 5) tajuk.push([medan.pohon[i], medan.pohon[i + 1]]);
  for (const j of medan.jalur) {
    const kotak = [Math.min, Math.max].flatMap((f) => [0, 1].map((k) => f(...j.garis.map((g) => g[k]))));
    for (const p of tajuk) {
      if (p[0] < kotak[0] - 40 || p[1] < kotak[1] - 40 || p[0] > kotak[2] + 40 || p[1] > kotak[3] + 40) continue;
      j.garis.forEach((g, i) => assert.ok(jarak(p, g) > j.lebar[i] / 2, `pohon di lebar ${j.nama} titik ${i}`));
    }
  }
  for (const j of medan.jalur) {
    const alami = j.nama === 'Celah Batu', titik = susuri(j.garis);
    titik.forEach(([x, z], i) => {
      medan.permukaan(x, z, q);
      assert.ok(q.batu < 0.1, `batu di ${j.nama} meter ${i * 4}`);
      if (!alami) assert.ok(q.giling + q.gundukan > 0.6, `${j.nama} tak digiling di meter ${i * 4}`);
      const bebas = alami ? 4 : 10;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const h of peta.get(kunci(x + a * 32, z + b * 32)) ?? []) {
        if (i * 4 < 40 || (titik.length - i) * 4 < 60) continue; // plaza stasiun
        assert.ok(jarak([x, z], h) > bebas + h[2] - 1, `${h[3]} di ${j.nama} meter ${i * 4}`);
      }
    });
  }
});

test('taman punya dua garis kicker, empat rel atau boks, dan quarterpipe yang benar-benar ada di salju', () => {
  const k = medan.taman.filter((t) => t.jenis === 'kicker');
  assert.ok(k.filter((t) => t.meja >= 4 && t.meja <= 6).length >= 1 && k.filter((t) => t.meja >= 9 && t.meja <= 12).length >= 1);
  for (const t of k) {
    const dx = -Math.sin(t.arah), dz = -Math.cos(t.arah), h = (s) => medan.tinggi(t.x + dx * s, t.z + dz * s);
    const naik = Math.atan((h(-0.4) - h(-1.4)) / 1) * 180 / Math.PI;
    assert.ok(Math.abs(naik - t.sudutLepas) < 2.5, `${t.nama}: lepas ${naik.toFixed(1)} derajat`);
    // Lintasan peluru pada laju anjuran mendarat sesudah lutut meja dengan hentakan ringan.
    const a = (t.sudutLepas * Math.PI) / 180, y0 = h(0);
    let s = 0.5;
    while (y0 + s * Math.tan(a) - (9.81 * s * s) / (2 * (t.kecepatan * Math.cos(a)) ** 2) > h(s) && s < 60) s += 0.05;
    assert.ok(s > t.meja && s < t.meja + 6, `${t.nama} mendarat di ${s.toFixed(1)} m`);
    assert.ok(t.jatuhSetara < 0.8);
  }
  assert.ok(medan.taman.filter((t) => t.jenis === 'rail' || t.jenis === 'box').length >= 3);
  for (const t of medan.taman) if (t.y0 !== undefined) {
    for (const f of [0.1, 0.5, 0.9]) {
      const s = t.panjang * f, y = t.y0 + (t.y1 - t.y0) * f, salju = medan.tinggi(t.x - Math.sin(t.arah) * s, t.z - Math.cos(t.arah) * s);
      assert.ok(y - salju > 0.15 && y - salju < 1, `${t.nama} ${(y - salju).toFixed(2)} m di atas salju`);
    }
  }
  const qp = medan.taman.find((t) => t.jenis === 'quarterpipe');
  assert.ok(medan.tinggi(qp.x, qp.z) - medan.tinggi(qp.x + Math.sin(qp.arah) * 7, qp.z + Math.cos(qp.arah) * 7) > 1.5);
});

test('bahan permukaan masuk akal', () => {
  const q = {}, j = jalur('Gelombang').garis.map(([x, z]) => medan.permukaan(x, z, {}).gundukan);
  assert.ok(j.filter((g) => g > 0.9).length > 20);
  for (let i = 0; i < 20000; i++) {
    medan.permukaan((Math.random() - 0.5) * 4200, (Math.random() - 0.5) * 4200, q);
    for (const k of ['giling', 'bubuk', 'gundukan', 'es', 'batu', 'hutan']) assert.ok(q[k] >= 0 && q[k] <= 1 + 1e-9, k);
  }
  const n = medan.pohon.length / 5;
  assert.ok(n >= 25000 && n <= 70000, `${n} pohon`);
});

test('aset medan di bawah 30 MB dan tinggi() cukup cepat', async () => {
  const akar = new URL('../public/aset/medan/', import.meta.url);
  let total = 0;
  for (const f of await readdir(akar)) total += (await stat(new URL(f, akar))).size;
  assert.ok(total < 30e6);
  const n = 400000, X = Float64Array.from({ length: n }, () => (Math.random() - 0.5) * 4000), Z = Float64Array.from({ length: n }, () => (Math.random() - 0.5) * 4000);
  let terbaik = Infinity, s = 0;
  for (let r = 0; r < 4; r++) { const t = performance.now(); for (let i = 0; i < n; i++) s += medan.tinggi(X[i], Z[i]); terbaik = Math.min(terbaik, performance.now() - t); }
  assert.ok(Number.isFinite(s) && n / terbaik > 700, `${(n / terbaik / 1000).toFixed(2)} juta panggilan/detik`);
});

test('di tepi peta lereng cocok dengan tinggi yang dijepit', () => {
  const h = 1e-3;
  for (const t of [-2060, -2047, -2044, 2040, 2043, 2045, 2047, 2060]) for (let s = -2000; s <= 2000; s += 25) for (const [x, z] of [[t, s], [s, t]]) {
    const [gx, gz] = medan.lereng(x, z);
    const beda = Math.hypot((medan.tinggi(x + h, z) - medan.tinggi(x - h, z)) / (2 * h) - gx, (medan.tinggi(x, z + h) - medan.tinggi(x, z - h)) / (2 * h) - gz);
    assert.ok(beda < 0.01, `(${x}, ${z}): lereng ${gx.toFixed(3)}, ${gz.toFixed(3)} meleset ${beda.toFixed(3)}`);
  }
});

test('aset medan yang rusak menyebut nama berkasnya', async () => {
  const asli = (n) => readFile(new URL(`../public/aset/medan/${n}`, import.meta.url));
  for (const [nama, isi] of [['petak.bin', (await asli('petak.bin')).subarray(0, 100000)], ['pohon.bin', new Uint8Array()], ['medan.json', new TextEncoder().encode('Tidak ada.')]]) {
    await assert.rejects(muatMedan(async (n) => (n === nama ? isi : asli(n))), (e) => e.message.startsWith(`Aset medan ${nama} gagal dimuat (`), nama);
  }
});

test('tiap ruas jejak lama ikut digambar di semua ubin yang disentuhnya', () => {
  const ruas = buatRuas(medan, medan.jalur.map((jalur) => ({ jalur, rata: ratakanJalur(jalur) })));
  const { isi, awal, lebarUbin } = ruas;
  let putus = 0;
  for (let uz = 0; uz < lebarUbin; uz++) for (let ux = 0; ux < lebarUbin; ux++) for (let i = awal[uz * lebarUbin + ux]; i < awal[uz * lebarUbin + ux + 1]; i++) {
    const [x0, z0, x1, z1, a0, a1, , , , jenis] = isi.subarray(i * 10, i * 10 + 10);
    const tepi = jenis > 1.5 ? 1.9 : 1.1;
    // Empat sudut gambarnya, seperti di shader ruas: kotak klipmap yang hanya memuat sudut itu pun harus memanggil ubin asalnya.
    const kena = [[x0, z0, a0], [x1, z1, a1]].every(([x, z, a]) => [-tepi, tepi].every((t) => {
      const [xa, xb] = ubinRuas(ruas, x + Math.cos(a) * t, x + Math.cos(a) * t);
      const [za, zb] = ubinRuas(ruas, z + Math.sin(a) * t, z + Math.sin(a) * t);
      return ux >= xa && ux <= xb && uz >= za && uz <= zb;
    }));
    if (!kena) putus++;
  }
  assert.ok(ruas.banyak > 1e5, `hanya ${ruas.banyak} ruas`);
  assert.equal(putus, 0, `${putus} dari ${ruas.banyak} ruas terpotong di batas ubin`);
});
