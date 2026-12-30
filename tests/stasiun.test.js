import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { muatMedan } from '../public/js/dunia/medan.js';
import { qPutar } from '../public/js/fisika/mat.js';
import { JENIS, buatSistemLift } from '../public/js/lift/lift.js';
import { buatProperti } from '../public/js/render/properti.js';
import { uniformBersama } from '../public/js/render/bersama.js';
import { Bentuk } from '../public/js/render/properti/bentuk.js';
import { selimut } from '../public/js/render/properti/bangunan.js';
import { Kawanan, siapkanPandangan } from '../public/js/render/properti/kawanan.js';
import { RESEP } from '../public/js/render/properti/resep.js';
import { GERBANG, stasiunGondola, stasiunKursi, stasiunTarik } from '../public/js/render/properti/stasiun.js';
import { gondola, kursi, pasanganRoda } from '../public/js/render/properti/wahana.js';

const titik = (b) => Array.from({ length: b.p.length / 3 }, (_, k) => b.p.slice(k * 3, k * 3 + 3));
const jala = (b) => new THREE.Mesh(b.geometri(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
// Kena pertama sinar pada muka belakang: di layar muka itu tak digambar, jadi yang di baliknya terlihat menembus.
function tembus(m, asal, arah) {
  const h = new THREE.Raycaster(new THREE.Vector3(...asal), arah).intersectObject(m)[0];
  return h && h.face.normal.dot(arah) > 0 ? h : null;
}

for (const ujung of [0, 1]) test(`kabin gondola memutar di balai ${ujung ? 'atas' : 'bawah'} tanpa menyentuh bilik kendali`, () => {
  const J = JENIS.gondola, kabin = titik(gondola(1).padat);
  const bilik = Math.min(...titik(stasiunGondola(ujung, 0).padat).filter(([x, y, z]) => Math.abs(x) < 1.4 && y > 0.05 && y < 2.36 && z > 2 && z < 8).map((q) => q[2]));
  let jauh = -Infinity;
  // Tepi luar kabin sepanjang putaran, di lebar bilik; goyangannya di stasiun di bawah 5 cm.
  for (let a = 0; a <= Math.PI; a += 0.02) for (const [x, y, z] of kabin) {
    const r = J.g + x, X = r * Math.cos(a) + z * Math.sin(a), Z = r * Math.sin(a) - z * Math.cos(a);
    if (y + J.hS < 2.36 && Math.abs(X) < 1.4) jauh = Math.max(jauh, Z);
  }
  assert.ok(bilik - jauh > 0.05, `kabin sampai z ${jauh.toFixed(2)}, bilik mulai z ${bilik.toFixed(2)}`);
});

test('stasiun kursi: dari titik naik tak ada langit yang terlihat menembus selubung mesin', () => {
  const J = JENIS.kursi, mata = [J.g, 1.7, -J.sMuat];
  for (const lod of [0, 1]) {
    const m = jala(stasiunKursi(0, lod).padat), bocor = [];
    for (let naik = 0.25; naik < 1.5; naik += 0.12) for (let a = 0; a < 2 * Math.PI; a += 0.13) {
      const h = tembus(m, mata, new THREE.Vector3(Math.cos(a) * Math.cos(naik), Math.sin(naik), Math.sin(a) * Math.cos(naik)));
      if (h && h.point.y > J.hS - 0.4) bocor.push(h.point.toArray().map((v) => v.toFixed(1)).join(' '));
    }
    assert.equal(bocor.length, 0, `lod ${lod}: ${bocor.length} sinar menembus, mis. di ${bocor[0]}`);
  }
});

test('lengan gerbang tak pernah tampak tanpa tiangnya', () => {
  for (const [jenis, buat] of [['kursi', stasiunKursi], ['tarik', stasiunTarik]]) {
    const J = JENIS[jenis], { sampai } = RESEP[`stasiun-${jenis}-0`], lod = sampai.findIndex((s) => s >= RESEP.lengan.sampai[0]);
    for (let l = 0; l <= lod; l++) for (const s of [-1, 1]) {
      const x = J.g + s * (GERBANG.lebar + 0.08), z = -J.gerbang - GERBANG.maju, b = buat(0, l);
      assert.ok(titik(b.padat ?? b).some((q) => Math.hypot(q[0] - x, q[2] - z) < 0.2 && q[1] > 0.8), `${jenis} lod ${l}: tiang gerbang tak ada`);
    }
  }
});

test('garis kuning peron gondola tidak masuk ke bawah salju di mulut balai', () => {
  const b = stasiunGondola(0, 0).padat, garis = titik(b).filter((q, k) => b.w[k * 4] > 0.8 && b.w[k * 4 + 1] < 0.7 && b.w[k * 4 + 2] < 0.2 && q[1] < 0.05);
  assert.ok(garis.length);
  assert.ok(Math.min(...garis.map((q) => q[2])) >= -18.01);
});

test('jari-jari penyaring pandangan mencakup seluruh benda', () => {
  const kurang = [];
  for (const [nama, r] of Object.entries(RESEP)) {
    const m = r.model(0);
    let jauh = 0;
    for (const b of [m.padat ?? m, m.kaca]) if (b) for (const [x, y, z] of titik(b)) jauh = Math.max(jauh, Math.hypot(x, y - r.naik, z));
    if (jauh > r.jari) kurang.push(`${nama}: jari ${r.jari}, titik terjauh ${jauh.toFixed(2)}`);
  }
  assert.deepEqual(kurang, []);
});

test('selimut salju atap yang tersingkap sebagian tidak melipat terbalik di tepinya', () => {
  const b = new Bentuk();
  selimut(b, -3, 3, -4, 4, (x) => 3 - Math.abs(x) * 0.6, 0.6, 28, 28, 3, (x) => Math.min(1, Math.max(0, (1.5 - x) / 0.3)));
  const m = jala(b);
  let bocor = 0;
  for (const s of [-1, 1]) for (let x = 1; x < 2; x += 0.04) for (let y = 1.6; y < 3; y += 0.02) if (tembus(m, [x, y, 9 * s], new THREE.Vector3(0, -0.02, -s).normalize())) bocor++;
  assert.equal(bocor, 0, `${(bocor * 0.0008).toFixed(2)} m2 muka terbalik terlihat dari luar`);
});

test('stasiun terpasang: benda padatnya, lengan gerbang, dan bagian kecil wahana', async (t) => {
  // Hanya kanvas, tekstur, dan renderer yang tiruan.
  const kanvas = () => new Proxy({ measureText: () => ({ width: 0 }) }, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } });
  globalThis.document = { createElement: () => ({ getContext: kanvas }), fonts: Object.assign(new Set(), { load: async () => [] }) };
  globalThis.FontFace = class { family = 'Signika'; async load() { return this; } };
  globalThis.fetch = async (url) => new Response(await readFile(new URL(url)));
  Object.assign(KTX2Loader.prototype, { detectSupport() { return this; }, loadAsync: async () => new THREE.Texture() });
  const medan = await muatMedan(), sistem = buatSistemLift(medan), renderer = { capabilities: { getMaxAnisotropy: () => 1 }, getDrawingBufferSize: (v) => v.set(1280, 720) };
  const properti = await buatProperti({ scene: new THREE.Scene(), renderer, medan, lift: sistem, data: [] });
  const jalaNama = (n) => properti.grup.children.filter((m) => m.isInstancedMesh && m.name === n), kamera = new THREE.PerspectiveCamera(62, 16 / 9, 0.12, 12000);
  const lihat = (dari, ke) => { kamera.position.set(...dari); kamera.lookAt(...ke); kamera.updateMatrixWorld(); };

  await t.test('tiang tengah balai gondola padat, jalur antrenya lapang', () => {
    for (const l of sistem.lift) {
      const { J } = l, padat = (s, lat, r) => properti.terdekat(l.x(s, lat), l.z(s, lat), r);
      if (l.jenis === 'gondola') for (const [s0, arah] of [[0, 1], [l.L, -1]]) for (const s of [3, 11.5, 20]) assert.ok(padat(s0 + arah * s, 0, 0.1), `tiang tengah s ${s0 + arah * s}`);
      for (const lat of J.jalur) for (let s = J.gerbang; s > J.gerbang - 14; s -= 0.5) assert.equal(padat(s, J.g + lat, 0.3), null, `jalur antre ${l.id} terhalang di s ${s.toFixed(1)}`);
    }
  });
  await t.test('roda menara berbayang sejauh kepala menaranya, di dalam dan di luar layar', () => {
    for (const l of sistem.lift) for (const [jauh, serong] of [[90, 0.95], [150, 0.95], [210, 0]]) {
      // Kamera di samping menara; serong 0,95 rad menaruhnya di luar tepi layar.
      const m = l.menara[4], dari = [l.x(m.s, jauh), m.y, l.z(m.s, jauh)], a = Math.atan2(m.x - dari[0], m.z - dari[2]) + serong;
      lihat(dari, [dari[0] + Math.sin(a), m.y, dari[2] + Math.cos(a)]);
      // Matahari senja di balik menara: bayangannya jatuh di tengah layar.
      uniformBersama.skiArahMatahari.value.set(m.x - dari[0] - jauh * Math.sin(a), 0, m.z - dari[2] - jauh * Math.cos(a)).normalize().setY(Math.tan(Math.PI / 20)).normalize();
      properti.langkah(0, kamera);
      const berbayang = (n) => jalaNama(n).filter((j) => j.castShadow).reduce((k, j) => k + Array.from({ length: j.count }, (_, i) => j.instanceMatrix.array.slice(i * 16 + 12, i * 16 + 15)).filter(([x, y, z]) => Math.hypot(x - m.x, y - m.y, z - m.z) < 6).length, 0);
      assert.equal(berbayang(`kepala-${l.jenis}`), 1, `kepala ${l.id} di ${jauh} m`);
      assert.equal(berbayang(`deret-${l.jenis}`), pasanganRoda(l.jenis).length * 2, `roda ${l.id} di ${jauh} m`);
    }
  });
  await t.test('lengan gerbang yang membuka lolos dari kursi yang memutar', () => {
    const l = sistem.lift.find((q) => q.jenis === 'kursi'), m = sistem.mulutAntre(l.id), badan = titik(kursi(1)).filter((q) => q[1] < -2);
    sistem.antre(l.id, 'x', { pos: [m.x, 0, m.z], arah: m.arah });
    let dekat = Infinity, terbuka = 0;
    for (let i = 0; i < 40 * 30 && terbuka < 100; i++) {
      sistem.langkah(1 / 30);
      if (sistem.bukaGerbang(l) < 0.05) continue;
      terbuka++;
      const g = l.tanah(l.J.gerbang, l.J.g);
      lihat([l.x(-25, 3), g + 3, l.z(-25, 3)], [l.x(0, 3), g + 1, l.z(0, 3)]);
      properti.langkah(1 / 30, kamera, {});
      const [j] = jalaNama('lengan'), a = j.geometry.attributes.position, ujung = [], M = new THREE.Matrix4(), v = new THREE.Vector3();
      for (let n = 0; n < j.count; n++) { j.getMatrixAt(n, M); for (let k = 0; k < a.count; k += 4) ujung.push(v.fromBufferAttribute(a, k).applyMatrix4(M).toArray()); }
      for (let n = 0; n < l.jumlah; n++) {
        const w = sistem.wahana(l, n);
        if (w.s > 3 || w.s < -5) continue;
        for (const q of badan) { const o = qPutar([0, 0, 0], w.quat, q); for (const u of ujung) dekat = Math.min(dekat, Math.hypot(...o.map((c, k) => c + w.pos[k] - u[k]))); }
      }
    }
    assert.ok(terbuka > 50);
    assert.ok(dekat > 0.3, `lengan ${dekat.toFixed(2)} m dari kursi`);
  });
  await t.test('kamera mode foto yang mendekat melihat daun pintu dan palang walau dunia beku', () => {
    for (const [jenis, kecil] of [['gondola', 'daunKanan'], ['kursi', 'palang']]) {
      const l = sistem.lift.find((q) => q.jenis === jenis), w = Array.from({ length: l.jumlah }, (_, i) => sistem.wahana(l, i)).find((q) => q.lat > 0 && q.s > l.L * 0.4 && q.s < l.L * 0.6), [x, y, z] = w.pos;
      const lihatDari = (d) => { lihat([x + l.rx * d, y - 2, z + l.rz * d], [x, y - 3, z]); properti.langkah(0, kamera, {}); };
      lihatDari(200); lihatDari(6);
      assert.ok(jalaNama(kecil).some((j) => j.count > 0), `${kecil} tak tampak`);
    }
  });
});

test('menara di luar layar tetap berbayang saat senja', () => {
  const induk = new THREE.Group(), bahan = new THREE.MeshBasicMaterial(), { jari, naik, longgar, bayangSampai } = RESEP['ruas-kursi'];
  const k = new Kawanan(induk, { nama: 'x', jari, naik, longgar, bayangSampai, lod: [{ bagian: [{ geometri: new THREE.BoxGeometry(), bahan }], sampai: 230 }] });
  const kamera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 5000), m = new THREE.Matrix4();
  kamera.updateMatrixWorld();
  siapkanPandangan(kamera);
  uniformBersama.skiArahMatahari.value.set(Math.cos(Math.PI / 20), Math.sin(Math.PI / 20), 0);
  // Menghadap -Z; menara 90 m ke kanan, bayangannya 70 m ke kiri jatuh di layar.
  k.tambah(m.setPosition(90, 0, -60).elements);
  k.perbarui(kamera);
  assert.equal(k.lod[0].n, 1);
  uniformBersama.skiArahMatahari.value.x *= -1; // bayangannya ke kanan, menjauhi layar
  k.perbarui(kamera);
  assert.equal(k.lod[0].n, 0);
});
