// Properti resor dirakit sungguhan di Node: hanya kanvas, tekstur, dan renderer yang tiruan.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Matrix4, PerspectiveCamera, Scene, Texture, Vector3 } from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { BALAPAN } from '../public/js/balap/lintasan.js';
import { muatMedan } from '../public/js/dunia/medan.js';
import { buatSki } from '../public/js/fisika/ski.js';
import { buatPermainan } from '../public/js/inti/permainan.js';
import { uniformBersama } from '../public/js/render/bersama.js';
import { uniformProperti } from '../public/js/render/properti/bahan.js';
import { AtlasTulisan, siapkanHuruf, teksPolos } from '../public/js/render/properti/tulisan.js';
import { RESEP } from '../public/js/render/properti/resep.js';
import { buatProperti } from '../public/js/render/properti.js';

const kanvas = () => new Proxy({ measureText: () => ({ width: 0 }) }, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: kanvas }), fonts: Object.assign(new Set(), { load: async () => [] }) };
globalThis.FontFace = class { family = 'Signika'; async load() { return this; } };
globalThis.fetch = async (url) => new Response(await readFile(new URL(url)));
Object.assign(KTX2Loader.prototype, { detectSupport() { return this; }, loadAsync: async () => new Texture() });

const renderer = { capabilities: { getMaxAnisotropy: () => 1 }, getDrawingBufferSize: (v) => v.set(1280, 720) };
const medan = await muatMedan(), p = buatPermainan({ medan, orang: 0 }), { rintangan, balap, lift } = p;
const properti = await buatProperti({ scene: new Scene(), renderer, medan, lift, tabrakan: rintangan });
const start = balap.daftar.map(({ id }) => balap.properti(id)[0]);
properti.pasang(start);
properti.siapkan?.(balap.daftar.flatMap(({ id }) => balap.properti(id)));
const { data, atlas } = properti, papan = data.filter((o) => o.jenis === 'papan');
const nama = (id) => medan.jalur.find((j) => j.id === id).nama;
// Titik (a, b) di kerangka benda berarah ry.
const di = (o, a, b, ry = o.arah) => [o.x + a * Math.cos(ry) + b * Math.sin(ry), o.z - a * Math.sin(ry) + b * Math.cos(ry)];
// Lembar tulisan terpasang di dekat benda: {kunci, pusat, titik}
const lembaran = properti.grup.children.filter((m) => m.name === 'properti-tulisan').flatMap(({ geometry: { index, attributes: { position, uv } } }) => {
  const isi = new Map();
  for (let i = 0; i < index.array.length; i += 3) { const [a, , c] = index.array.slice(i, i + 3); isi.set(a, c); }
  return [...isi].map(([a, akhir]) => {
    const n = akhir - a + 1, r = [0, 0, 0, 0, 0];
    for (let i = a; i <= akhir; i++) [position.getX(i), position.getY(i), position.getZ(i), uv.getX(i), uv.getY(i)].forEach((v, k) => { r[k] += v / n; });
    return { x: r[0], y: r[1], z: r[2], position, a, n, kunci: [...atlas.simpan].find(([, q]) => r[3] > q[0] && r[3] < q[2] && r[4] > q[1] && r[4] < q[3])?.[0] };
  });
});
const kamera = new PerspectiveCamera(62, 1.78, 0.12, 12000);
kamera.updateMatrixWorld();

test('papan dan cakram: nomor bundar sama dengan tiang terdekat, tulisan cukup jauh dari pelatnya', () => {
  const tiang = medan.rambu.filter((r) => r.jenis === 'tiang'), dekat = (o, daftar) => daftar.reduce((a, b) => (Math.hypot(b.x - o.x, b.z - o.z) < Math.hypot(a.x - o.x, a.z - o.z) ? b : a));
  const cakram = lembaran.filter((l) => l.kunci?.startsWith('cakram/'));
  for (const o of data.filter((q) => q.jenis === 'bundar')) {
    const t = dekat(o, tiang.filter((r) => r.jalur === o.jalur)), maks = Math.max(...tiang.filter((r) => r.jalur === o.jalur).map((r) => r.nomor));
    assert.equal(dekat(o, cakram).kunci, `cakram/${o.jalur}/${Math.ceil((maks - t.nomor) / 8) + 1}`);
  }
  // Muka pelat paling depan ke arah tulisannya, dari model sumbernya, dibulatkan ke mm seperti di model.bin.
  for (const [jenis, hadap] of [['awas', -1], ['bundar', 1]]) {
    const { array } = RESEP[jenis].model(0).geometri().attributes.position, y = jenis === 'awas' ? 1.85 : 2.42, o = data.find((q) => q.jenis === jenis);
    let muka = 0;
    for (let i = 0; i < array.length; i += 3) if (Math.abs(array[i + 1] - y) < 0.5) muka = Math.max(muka, array[i + 2] * hadap);
    const l = dekat(o, lembaran), jarak = hadap * ((l.x - o.x) * Math.sin(o.arah) + (l.z - o.z) * Math.cos(o.arah)) - muka;
    assert.ok(jarak > 0.0055 && jarak < 0.0095, `${jenis}: tulisan ${(jarak * 1000).toFixed(1)} mm di depan pelat`);
  }
});

test('papan berdiri di luar jalur dan jalan keluar lift, panahnya menunjuk ke arah yang benar', () => {
  for (const o of papan) for (const j of medan.jalur) {
    // Papan puncak boleh berdiri di pelataran, di belakang garis awal jalur.
    const [[ax, az], [bx, bz]] = j.garis, belakang = o.baris.length > 1 && (o.x - ax) * (bx - ax) + (o.z - az) * (bz - az) < 0;
    j.garis.forEach(([x, z], i) => assert.ok((belakang && i < 5) || Math.hypot(x - o.x, z - o.z) > j.lebar[i] / 2 + 0.9, `papan ${o.x.toFixed(0)}, ${o.z.toFixed(0)} di dalam ${j.nama}`));
  }
  for (const o of papan) for (const b of o.baris) {
    const m = b.lift ? lift.mulutAntre(b.lift) : null, [x, z] = m ? [m.x, m.z] : medan.jalur.find((j) => j.id === b.jalur).garis[12];
    if (!m && Math.hypot(x - o.x, z - o.z) > 250) continue; // cabang yang dicapai lewat jalur induknya
    // Kerangka pembaca: papan menghadapnya, jadi maju = arah papan + PI.
    const maju = (x - o.x) * Math.sin(o.arah) + (z - o.z) * Math.cos(o.arah), kanan = -(x - o.x) * Math.cos(o.arah) + (z - o.z) * Math.sin(o.arah), d = Math.hypot(maju, kanan);
    const harus = maju / d > 0.75 ? 0 : maju / d < -0.75 ? 2 : kanan > 0 ? 1 : -1;
    assert.equal(b.panah, harus, `${b.lift ?? nama(b.jalur)} di ${o.x.toFixed(0)}, ${o.z.toFixed(0)}`);
  }
  const l = lift.ambilLift('gondola'), puncak = papan.find((o) => o.baris.length > 2 && Math.hypot(o.x - l.data.atas.x, o.z - l.data.atas.z) < 90);
  assert.ok(puncak.baris.some((b) => nama(b.jalur) === 'Lembah Sunyi'), 'papan puncak gondola menyebut Lembah Sunyi, cabang Punggung Naga');
  assert.ok(!puncak.baris.some((b) => nama(b.jalur) === 'Cemara'), 'Cemara berawal di stasiun lain');
  // Enam tempat orang dilepas di puncak gondola: 25 m lurus ke arah turun tanpa benda.
  for (let k = 0; k < 6; k++) {
    const s = l.L + l.J.g + 7.5 + (k > 3 ? 2.6 : 0), lat = l.J.g + (k % 4) * 1.25 - 0.6;
    for (let d = 0; d < 25; d += 0.2) { const h = rintangan.terdekat(l.x(s, lat) - Math.sin(l.arahTurun) * d, l.z(s, lat) - Math.cos(l.arahTurun) * d, 0.4); assert.ok(!h, `${h?.jenis} menghalangi tempat ${k} pada ${d.toFixed(1)} m`); }
  }
  // Orang yang turun dari gondola langsung melihatnya di depan, tanpa benda lain di antaranya.
  const xk = l.x(l.L + l.J.g + 7.5, l.J.g + 1.3), zk = l.z(l.L + l.J.g + 7.5, l.J.g + 1.3), jauh = Math.hypot(puncak.x - xk, puncak.z - zk), depan = -(puncak.x - xk) * Math.sin(l.arahTurun) - (puncak.z - zk) * Math.cos(l.arahTurun);
  assert.ok(jauh < 20 && depan / jauh > 0.6, `papan puncak ${jauh.toFixed(0)} m, ${depan.toFixed(0)} m ke depan`);
  for (let d = 0; d < jauh - 1.5; d += 0.2) assert.ok(!rintangan.terdekat(xk + (puncak.x - xk) * d / jauh, zk + (puncak.z - zk) * d / jauh, 0.3), 'papan puncak terhalang');
  // Umbul tak berdiri di depan muka papan.
  for (const o of papan) for (const u of data.filter((q) => q.jenis === 'umbul')) assert.ok(Math.hypot(u.x - o.x, u.z - o.z) > 3, `umbul menutupi papan di ${o.x.toFixed(0)}, ${o.z.toFixed(0)}`);
});

test('benda yang terlihat padat memang padat: rumah start, tangga, kayu bakar, hidran, kaki papan', () => {
  const kena = (o, a, b, ry) => { const h = rintangan.terdekat(...di(o, a, b, ry), 0.05); return !!h; };
  for (const o of start) for (const x of [-1.6, 1.6]) for (const z of [0.8, 2, 3.4]) assert.equal(kena(o, x, z), !!o.pondok, `${o.teks} dinding ${x}, ${z}`);
  for (const o of start.filter((q) => q.pondok)) for (let z = -2; z < 5; z += 0.25) assert.ok(!kena(o, 0, z), 'lorong rumah start terbuka');
  const pondok = data.find((o) => o.jenis === 'pondok');
  assert.ok(kena(pondok, 17 * 0.32, 6.5 + 5.5 + 0.8, pondok.arah + Math.PI), 'tangga teras pondok');
  for (const o of data.filter((q) => q.jenis === 'chalet')) {
    assert.ok(kena(o, 0, 6.6, o.arah + Math.PI), 'tangga chalet');
    assert.ok([-1, 1].some((k) => [5.17, 5.92, 6.92].some((x) => kena(o, k * x, -3, o.arah + Math.PI))), 'kayu bakar');
  }
  for (const o of data.filter((q) => q.jenis === 'tombakSalju')) assert.ok(kena(o, 0.62, 0.45), 'hidran');
  for (const o of papan) for (const x of [-0.62, 0.62]) assert.ok(rintangan.terdekat(...di(o, x, 0.06), 0.01)?.jarak < -0.08, 'kaki papan di pusat kotaknya');
});

test('teras di atas salju, roda meriam menapak lereng, dan tiap jalur berlereng kebagian tombak salju', () => {
  const o = data.find((q) => q.jenis === 'kafe'), { D, soket, teras } = RESEP.kafe.rumah;
  const teks = lembaran.find((l) => l.kunci?.startsWith('teks/KAFE')), y = teks.y - soket - 2.72; // asal bangunan dari papan namanya
  for (let a = -0.98; a <= 0.98; a += 0.14) for (let b = 0; b <= 1; b += 0.1) assert.ok(medan.tinggi(...di(o, (a * teras.lb) / 2, D / 2 + b * teras.pj, o.arah + Math.PI)) < y + soket + 0.02, `salju menembus teras di ${a.toFixed(2)}, ${b.toFixed(1)}`);
  for (const g of data.filter((q) => q.jenis === 'meriamSalju')) {
    const dasar = medan.tinggi(g.x, g.z), e = new Matrix4(), v = new Vector3();
    kamera.position.set(g.x + 6, dasar + 12, g.z); kamera.lookAt(g.x, dasar, g.z); kamera.updateMatrixWorld();
    properti.langkah(0, kamera);
    const ada = properti.grup.children.filter((m) => m.name === 'meriamSalju' && m.isInstancedMesh).some((m) => {
      for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, e); if (Math.hypot(e.elements[12] - g.x, e.elements[14] - g.z) < 0.1) return true; }
      return false;
    });
    assert.ok(ada, `meriam di ${g.x.toFixed(0)}, ${g.z.toFixed(0)} tergambar`);
    for (const [x, z] of [[-0.95, 0.75], [0.95, 0.75], [0, -1.1]]) { v.set(x, -0.08, z).applyMatrix4(e); const celah = v.y - medan.tinggi(v.x, v.z); assert.ok(Math.abs(celah) < 0.2, `roda ${celah.toFixed(2)} m dari salju di ${g.x.toFixed(0)}, ${g.z.toFixed(0)}`); }
  }
  assert.ok(data.filter((q) => q.jenis === 'tombakSalju').length < 100, 'plafon tombak salju tidak tercapai');
});

test('salju turun dibuang di dalam tiap rumah start dan balai gondola, tidak di luar mulut dan di atas atapnya', () => {
  const beratap = ([x, z], y) => uniformProperti.uRuang.value.some((m) => Math.max(...new Vector3(x, y, z).applyMatrix4(m).toArray().map(Math.abs)) < 1);
  for (const o of start) {
    const y = medan.tinggi(o.x, o.z);
    for (const z of [0.6, 2, 3.6]) for (const x of [-1.5, 1.5]) assert.equal(beratap(di(o, x, z), y + 1.5), !!o.pondok, `${o.teks} ${x}, ${z}`);
    for (const [x, z, dy] of [[0, -0.3, 1.5], [0, 4.6, 1.5], [2.2, 2, 1.5], [0, 2, 6]]) assert.ok(!beratap(di(o, x, z), y + dy), `luar ${x}, ${z}, ${dy}`);
  }
  const l = lift.ambilLift('gondola');
  for (const [p, arah, sisi, y] of [[l.data.bawah, l.arah, 1, l.yBawah - l.J.hS], [l.data.atas, l.arah + Math.PI, -1, l.yAtas - l.J.hS]]) {
    for (const z of [-23, -8, 8]) for (const x of [-6, 8.5]) assert.ok(beratap(di(p, x * sisi, z, arah), y + 2), `balai ${x}, ${z}`);
    for (const [x, z, dy] of [[1, 9, 2], [1, -24.5, 2], [10, -8, 2], [1, -8, 9]]) assert.ok(!beratap(di(p, x * sisi, z, arah), y + dy), `luar balai ${x}, ${z}, ${dy}`);
  }
});

test('atlas: semua gawang lomba tergambar saat muat, dan atlas penuh atau huruf gagal tidak menghentikan game', async () => {
  const versi = atlas.tekstur.version;
  for (const { id } of balap.daftar) properti.buang(properti.pasang(balap.properti(id).slice(1)));
  assert.equal(atlas.tekstur.version, versi, 'atlas diunggah ulang saat lomba mulai');
  assert.ok(![...atlas.simpan.values()].includes(atlas.kosong), 'semua tulisan muat di atlas');
  const kabar = [], { warn } = console;
  console.warn = (...a) => kabar.push(a.join(' '));
  try {
    const kecil = new AtlasTulisan(renderer, 256, 128);
    const [a, b] = [1, 2].map((i) => teksPolos(kecil, `PAPAN ${i}`, { w: 200, h: 90 }));
    assert.ok(a[3] > a[1] && b.every((v) => v >= 0 && v <= 1), 'petak pengganti ada di dalam atlas');
    assert.deepEqual(teksPolos(kecil, 'PAPAN 2', { w: 200, h: 90 }), b);
    assert.equal(kabar.length, 1);
    document.fonts.clear();
    globalThis.FontFace = class { async load() { throw new Error('jaringan putus'); } };
    await siapkanHuruf(new URL('file:///huruf/'));
    assert.equal(kabar.length, 2);
  } finally { console.warn = warn; }
});

test('tiang bernomor rebah bersama nomornya; orang yang melompat di atasnya tidak merebahkannya', () => {
  const o = data.find((q) => q.jenis === 'tiang' && q.sisi === 'kanan' && q.nomor % 8 === 2), y = medan.tinggi(o.x, o.z);
  const l = lembaran.find((q) => q.kunci?.startsWith('cakram/') && Math.hypot(q.x - o.x, q.z - o.z) < 0.1), puncak = () => { let r = 0; for (let i = 0; i < l.n; i++) r += l.position.getY(l.a + i) / l.n; return r; };
  const awal = puncak();
  assert.equal(properti.senggol(o.x - 1, o.z, o.x + 1, o.z, 10, 0, y + 1.9), null);
  assert.ok(properti.senggol(o.x - 1, o.z, o.x + 1, o.z, 10, 0, y));
  for (let i = 0; i < 6; i++) properti.langkah(1 / 60, kamera);
  assert.ok(puncak() < awal - 0.3, 'nomor tertinggal di udara');
  for (let i = 0; i < 300; i++) properti.langkah(1 / 30, kamera);
  assert.ok(Math.abs(puncak() - awal) < 0.005, 'nomor kembali ke cakramnya');
  // Panel raksasa: tengahnya rebah penuh, tepi kainnya melenting ringan lalu tegak lagi, tepat sampai setengah lebar kain + jari badan.
  const q = balap.properti('raksasa').find((r) => r.jenis === 'gerbang'), h = properti.pasang([q]), lewat = (jarak) => { const [x, z] = di(q, jarak, -1), [x1, z1] = di(q, jarak, 1); return properti.senggol(x, z, x1, z1, (x1 - x) * 8, (z1 - z) * 8, medan.tinggi(q.x, q.z), true); };
  const b = h.lentur[0], miring = () => { let m = 0; for (let i = 0; i < 300; i++) { properti.langkah(1 / 60, kamera); m = Math.max(m, Math.abs(b.sudut)); } assert.equal(b.sudut, 0, 'panel tak kembali tegak'); return m; };
  assert.equal(lewat(0.7), null); assert.equal(miring(), 0);
  const tepi = lewat(0.6), ringan = miring(), tengah = lewat(0.25), penuh = miring();
  assert.ok(tepi.kuat < tengah.kuat * 0.5); assert.ok(ringan > 0.1 && ringan < 0.6 && penuh > 1, `tepi ${ringan.toFixed(2)} rad, tengah ${penuh.toFixed(2)} rad`);
  properti.buang(h);
});

test('rel dan box: ditahan dari samping, tetap dinaiki dari ujung dan dari udara seperti tanpa kotak', () => {
  const MASUKAN = { belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null };
  for (const o of medan.taman.filter((q) => q.jenis === 'rail' || q.jenis === 'box')) {
    const maju = (s) => [o.x - Math.sin(o.arah) * s, o.z - Math.cos(o.arah) * s], kanan = [Math.cos(o.arah), -Math.sin(o.arah)];
    // Berdiri di salju menempel sisi tengah rel.
    for (const sisi of [-1, 1]) for (let s = 1.25; s < o.panjang - 0.4; s += 0.13) {
      const [tx, tz] = maju(s), x = tx + kanan[0] * sisi * 0.25, z = tz + kanan[1] * sisi * 0.25, k = { pos: [x, medan.tinggi(x, z), z], com: [x, 0, z], kec: [-kanan[0] * sisi * 5, 0, -kanan[1] * sisi * 5] };
      const t = rintangan.tahan(k);
      assert.equal(t?.jenis, 'rel', `${o.jenis} ${o.nama} sisi ${sisi}`); assert.ok(t.keras > 4);
    }
    // Dari ujung (jarak ancang beragam) dan dari samping dengan melompat: setiap lintasan yang naik tak pernah menyentuh kotaknya.
    let ujung = 0, lompatan = 0;
    const mulai = [...[-6, -5.6, -5.2, -4.8, -4.4, -4].flatMap((s) => [0, 0.15, -0.3].map((k) => [k, 0, s])), ...[-1, 1].flatMap((k) => [0.7, 1, 1.5].flatMap((l) => [0.12, 0.25].map((y) => [k * l, k * y, -2])))];
    for (const [samping, serong, s0] of mulai) for (const laju of [4, 5, 7, 9, 12]) for (const tahan of serong ? [6, 14] : [0]) {
      const [x, z] = maju(s0), ski = buatSki({ medan, tubuh: { benih: 3 } });
      let kena = 0, naik = false;
      ski.taruh(x + kanan[0] * samping, z + kanan[1] * samping, o.arah + serong, laju);
      for (let i = 0; i < 240; i++) {
        ski.langkah(1 / 60, { ...MASUKAN, lompat: i < tahan });
        const k = ski.keadaan;
        naik ||= k.kejadian.some((e) => e.jenis === 'naik_rail');
        if (!k.menumpang && rintangan.tahan(k)?.jenis === 'rel') kena++;
        if (naik && !k.menumpang && !k.diUdara) break;
      }
      if (!naik) continue;
      if (tahan) lompatan++; else ujung++;
      assert.equal(kena, 0, `${o.jenis} ${o.nama} dari ${s0} samping ${samping} serong ${serong} laju ${laju} lompat ${tahan}`);
    }
    assert.ok(ujung >= 4, `${o.nama}: naik dari ujung ${ujung}`); assert.ok(lompatan >= 2, `${o.nama}: naik dengan melompat ${lompatan}`);
  }
});

test('bangunan di luar layar tetap berbayang selama bayangan senjanya masih di layar', () => {
  uniformBersama.skiArahMatahari.value.setFromSphericalCoords(1, 81 * Math.PI / 180, -52 * Math.PI / 180); // azimut 232, tinggi 9 derajat
  // Setinggi orang di jalur, menatap ke arah a: bangunan sejauh d di luar layar, bayangannya di salju di dalam layar.
  for (const [jenis, x, z, a, d] of [['gubuk', 274, -226, -0.98, 96], ['gubuk', -604, 677, -1.77, 132], ['pondok', 1623, 451, -1.71, 112], ['stasiun-gondola-1', -1549, -597, -1.22, 46], ['stasiun-tarik-0', -37, 670, -1.6, 139]]) {
    const y = medan.tinggi(x, z) + 1.8;
    kamera.position.set(x, y, z); kamera.lookAt(x - Math.sin(a) * 10, y - 1.5, z - Math.cos(a) * 10); kamera.updateMatrixWorld();
    properti.langkah(0, kamera);
    const ada = properti.grup.children.some((m) => m.name === jenis && m.castShadow && Array.from({ length: m.count }, (_, i) => Math.hypot(m.instanceMatrix.array[i * 16 + 12] - x, m.instanceMatrix.array[i * 16 + 14] - z)).some((q) => Math.abs(q - d) < 3));
    assert.ok(ada, `${jenis} ${d} m dari ${x}, ${z} tak berbayang`);
  }
  // Bangunan yang kelak ditinggikan harus ikut memperpanjang nilainya.
  for (const [n, r] of Object.entries(RESEP)) if (r.rumah || n.startsWith('stasiun-')) {
    const m = r.model(0), { array } = (m.padat ?? m).geometri().attributes.position;
    let tinggi = 0;
    for (let i = 1; i < array.length; i += 3) tinggi = Math.max(tinggi, array[i]);
    assert.ok(r.longgar >= 1.9 * tinggi / Math.tan(Math.PI / 20), `${n}: tinggi ${tinggi.toFixed(1)} m, longgar ${r.longgar}`);
  }
});

test('susunan benda: jauh dari garis balap dan gawang, pohon di luar bangunan', () => {
  for (const { id } of balap.daftar) {
    const l = balap.lintasan(id), milik = new Set();
    for (const o of start) for (let x = -20; x <= 20; x += 0.5) for (const z of [0, 2.1]) { const h = rintangan.terdekat(...di(o, x, z), 0.1); if (h?.jenis === 'gawang') milik.add(h.id); }
    for (let i = 0; i < l.garis.n; i++) { const h = rintangan.terdekat(l.garis.x[i], l.garis.z[i], 3, (o) => !milik.has(o.id)); assert.ok(!h, `${id} ${i} m: ${h?.jenis}`); }
    for (const o of balap.properti(id).slice(1)) { const h = rintangan.terdekat(o.x, o.z, 1.2, (q) => !milik.has(q.id)); assert.ok(!h, `${id} gerbang: ${h?.jenis}`); }
  }
  assert.equal(BALAPAN.length, balap.daftar.length);
  for (const o of papan) { const h = rintangan.terdekat(...di(o, 0, 0.06), 1.2, (q) => q.jenis !== 'papan' || Math.hypot(q.x - o.x, q.z - o.z) > 0.7); assert.ok(!h, `papan ${o.x.toFixed(0)}, ${o.z.toFixed(0)} menempel ${h?.jenis}`); }
  for (const b of data.filter((o) => RESEP[o.jenis]?.rumah)) {
    const { W, D, teras } = RESEP[b.jenis].rumah, ry = b.arah + Math.PI;
    for (let i = 0; i < medan.pohon.length; i += 5) {
      const dx = medan.pohon[i] - b.x, dz = medan.pohon[i + 1] - b.z, u = Math.abs(dx * Math.cos(ry) - dz * Math.sin(ry)), v = dx * Math.sin(ry) + dz * Math.cos(ry);
      assert.ok(u > W / 2 || v < -D / 2 || v > D / 2 + (teras?.pj ?? 0), `pohon di dalam ${b.jenis} ${b.nama}`);
    }
  }
  // Tak ada benda berdiri di lintasan orang yang ditarik lift T-bar.
  const t = lift.lift.find((l) => l.jenis === 'tarik');
  for (const o of data) if (o.x !== undefined && o.jenis !== 'pagarSalju') {
    const x = o.x - t.data.bawah.x, z = o.z - t.data.bawah.z, s = x * t.ux + z * t.uz;
    assert.ok(s < 4 || s > t.L - 4 || Math.abs(x * t.rx + z * t.rz) > 3, `${o.jenis} di lintasan T-bar, ${s.toFixed(0)} m`);
  }
});

test('tiap bahan melayani satu jenis benda, jadi three tak mencari ulang programnya di tiap ganti benda', () => {
  const jenis = new Map(), periksa = (bahan, m) => {
    const j = `${!!m.isInstancedMesh}/${!!m.instanceColor}`;
    assert.equal(jenis.get(bahan) ?? j, j, `${bahan.name || bahan.type} dipakai ${jenis.get(bahan)} dan ${j} (${m.name})`);
    jenis.set(bahan, j);
  };
  const bawaan = {}; // bahan kedalaman milik three, untuk benda tanpa customDepthMaterial
  properti.grup.traverse((m) => {
    if (!m.isMesh) return;
    periksa(m.material, m);
    if (m.castShadow) periksa(m.customDepthMaterial ?? bawaan, m);
  });
  assert.ok(new Set(jenis.values()).size === 3, [...jenis.values()].join());
  // Ubahan pada bahan aslinya tetap sampai ke turunannya, termasuk needsUpdate.
  const turunan = [...jenis.keys()].filter((b) => Object.hasOwn(Object.getPrototypeOf(b), 'uuid'));
  assert.ok(turunan.length > 4);
  for (const b of turunan) {
    const asli = Object.getPrototypeOf(b), { version, opacity } = b;
    asli.needsUpdate = true; asli.opacity = 0.123;
    assert.deepEqual([b.version, b.opacity, b.id, b.onBeforeCompile], [version + 1, 0.123, asli.id, asli.onBeforeCompile]);
    asli.opacity = opacity;
  }
});
