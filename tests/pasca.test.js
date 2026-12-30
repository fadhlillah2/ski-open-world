import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from 'three';
import { suryaTampak } from '../public/js/karakter/bahan.js';
import { muatMedan } from '../public/js/dunia/medan.js';
import { buatKawan } from '../public/js/inti/kawan.js';
import { buatPermainan } from '../public/js/inti/permainan.js';
import { uniformBersama } from '../public/js/render/bersama.js';
import { KONDISI } from '../public/js/render/cuaca.js';
import { buatPasca } from '../public/js/render/pasca.js';

// Mencatat nilai uniform tiap lintasan layar penuh, menurut nama salah satu uniform khasnya.
function rendererPalsu() {
  let sasaran = null;
  const lintasan = [];
  return {
    lintasan, capabilities: {}, shadowMap: { render() {} }, autoClear: true, properties: { get: () => ({}) },
    getDrawingBufferSize: (v) => v.set(1280, 720), getClearColor: (c) => c.copy(new Color(0)), getClearAlpha: () => 0, setClearColor() {},
    getRenderTarget: () => sasaran, setRenderTarget(rt) { sasaran = rt; },
    render({ isMesh, material }) { if (isMesh) lintasan.push({ kode: material.fragmentShader, ...Object.fromEntries(Object.entries(material.uniforms).map(([k, { value }]) => [k, value?.isVector2 || value?.isVector3 ? value.toArray() : value])) }); },
  };
}
const orang = (scene, pasca, x, z, opsi) => {
  const pos = [x, 0, z], o = new Mesh(new PlaneGeometry(1, 2), new MeshBasicMaterial());
  scene.add(o); pasca.tandai(o, () => pos, opsi);
  return { o, pos };
};
function siapkan(rupa) {
  const renderer = rendererPalsu(), pasca = buatPasca({ renderer, rupa }), scene = new Scene(), kamera = new PerspectiveCamera(60, 16 / 9, 0.1, 100);
  return { pasca, scene, kamera, renderer, gambar(info = {}, dt = 1 / 30) {
    renderer.lintasan.length = 0;
    pasca.gambar(scene, kamera, dt, { kondisi: 'pagi', ...info });
    return (khas) => renderer.lintasan.findLast((l) => khas in l);
  } };
}

// Potongan shader yang digambar dijalankan apa adanya di sini.
const potongan = (kode, awal, akhir) => { const a = kode.indexOf(awal), z = kode.indexOf(akhir, a); assert.ok(a >= 0 && z > a, `shader: ${awal}`); return kode.slice(a, z).replace(/\/\/.*/g, '').replace(/\b(bool|float) /g, 'let '); };

test('orang yang berganti tingkat rinci sesudah ditandai tetap menulis idnya ke stensil', () => {
  const pasca = buatPasca({ renderer: rendererPalsu() }), jauh = new MeshBasicMaterial(), { o } = orang(new Scene(), pasca, 0, -30);
  o.material = jauh;
  o.onBeforeRender(null, null, null, null, jauh, null);
  assert.ok(jauh.stencilWrite && jauh.stencilRef > 0);
});

const medan = await muatMedan();
test('seramai antrean gondola pun setiap orang utuh mendapat id sendiri, dan yang ditolak dicoba lagi', () => {
  const pasca = buatPasca({ renderer: rendererPalsu() }), scene = new Scene(), id = new Set();
  for (let i = 0; i < 50; i++) { const { o } = orang(scene, pasca, i, -30); o.onBeforeRender(null, null, null, null, o.material, null); id.add(o.material.stencilRef); }
  assert.equal(id.size, 50);
  assert.ok(Math.max(...id) < 0x80); // bit teratas milik panorama

  const p = buatPermainan({ medan, orang: 30 }), l = medan.lift.find((q) => q.jenis === 'gondola'), m = p.lift.mulutAntre(l.id);
  p.taruh(m.x, m.z, m.arah, 1); p.ramaikan(); p.antre(l.id);
  for (let i = 0; i < 60; i++) p.langkah(1 / 30);
  const kosong = () => {}, tertanda = new Set();
  let penuh = true;
  const badan = () => ({ objek: new Group(), aturLOD: kosong, aturTeduh: kosong, terapkan: kosong, aturWarna: kosong });
  const karakter = {
    acak: () => ({ warna: { jaket: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'] }, varian: { kepala: 'helm' }, postur: {} }), buat: badan,
    buatKerumunan: () => ({ objek: new Object3D(), warnai: kosong, geser: kosong, pasang: kosong }),
  };
  const kawan = buatKawan({ scene, karakter, medan, salju: { tulis: kosong }, npc: p.npc, daftarLift: p.lift.lift, pasca: { tandai(o) { if (!penuh) tertanda.add(o); }, lepas: (o) => tertanda.delete(o) } });
  const kamera = { position: new Vector3(...p.kamera.pos) };
  kawan.langkah(1 / 30, 1 / 30, kamera, kosong);
  penuh = false;
  kawan.langkah(1 / 30, 1 / 30, kamera, kosong);
  const utuh = scene.children.filter((o) => o.isGroup && o.visible);
  assert.ok(utuh.length > 3, `${utuh.length} orang utuh`);
  assert.equal(tertanda.size, utuh.length);
});

test('penumpang kursi dan kabin jauh hilang bersama wahananya saat mendung, yang ditarik batang T tidak', () => {
  const p = buatPermainan({ medan, orang: 30 }), kosong = () => {}, kerumunan = [];
  p.taruhDiJalur(medan.jalur[0].id, 0); p.ramaikan();
  const a = p.npc.daftar.find((o) => o.tampak), [x, y, z] = a.keadaan.pos;
  const orang = (id, sifat) => Object.create(a, Object.fromEntries(Object.entries({ id, ...sifat }).map(([k, value]) => [k, { value }])));
  const duduk = (lift, fase = 'menumpang') => ({ fase: 'lift', duduk: { lift, fase } });
  const daftar = [orang('kursi', duduk('kursi')), orang('gondola', duduk('gondola')), orang('tarik', duduk('tarik')), orang('antre', duduk('kursi', 'antre')), orang('turun', { fase: 'turun', duduk: null })];
  const karakter = {
    acak: () => ({ warna: { jaket: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'] }, varian: { kepala: 'helm' }, postur: {} }),
    buatKerumunan: () => { const g = { objek: new Object3D(), warnai: kosong, geser: kosong, pasang: kosong }; kerumunan.push(g); return g; },
  };
  const kawan = buatKawan({ scene: new Scene(), karakter, medan, salju: { tulis: kosong }, npc: { daftar }, daftarLift: [], pasca: { lepas: kosong } });
  const digambar = (cuaca, jarak) => {
    uniformBersama.skiKabutP.value.x = KONDISI[cuaca].kabut.rata;
    kawan.langkah(1 / 30, 1 / 30, { position: new Vector3(x + jarak, y, z) }, kosong);
    return kerumunan.reduce((n, g) => n + g.jumlah, 0);
  };
  const semula = uniformBersama.skiKabutP.value.x;
  assert.deepEqual([digambar('mendung', 600), digambar('mendung', 300), digambar('pagi', 600)], [3, 5, 5]);
  uniformBersama.skiKabutP.value.x = semula;
});

test('pemain tidak tergusur dari lapisan depan oleh orang yang lebih dekat, dan perekam yang tak tampak tidak memakan tempat', () => {
  const { pasca, scene, gambar } = siapkan('saku');
  const { o: pemain } = orang(scene, pasca, 0, -12), perekam = orang(scene, pasca, 0, 4, { perekam: true });
  orang(scene, pasca, 3, -11);
  const { o: jauh, pos } = orang(scene, pasca, -3, -12.6);
  const depan = (o) => o.layers.mask === 2;
  for (const z of [-12.6, -12.3, -12, -11.5]) {
    pos[2] = z;
    assert.equal(gambar({ pemain })('tPemain').pemain, 1, `orang kedua di ${z}`);
    assert.ok(depan(jauh) && depan(pemain) && !depan(perekam.o), `orang kedua di ${z}`);
  }
  const { o: ketiga } = orang(scene, pasca, 5, -9);
  assert.equal(gambar({ pemain })('tPemain').pemain, 1);
  assert.ok(depan(pemain) && depan(ketiga) && !depan(jauh)); // yang terjauh selain pemain yang mengalah
});

test('orang yang baru turun dari lapisan depan membuang riwayatnya satu bingkai saja', () => {
  const { pasca, scene, gambar } = siapkan('saku'), turun = () => [...gambar()('turun').turun.slice(0, 5)];
  const { o: jauh } = orang(scene, pasca, -3, -12.6);
  for (const x of [-1, 2]) orang(scene, pasca, x, -12);
  assert.deepEqual([turun(), jauh.layers.mask], [[0, 0, 0, 0, 0], 2]);
  const { o: keempat } = orang(scene, pasca, 5, -9);
  assert.deepEqual([turun(), jauh.layers.mask], [[0, 1, 0, 0, 0], 1]);
  assert.deepEqual(turun(), [0, 0, 0, 0, 0]);
  pasca.lepas(keempat); // naik lagi: digambar di atas riwayat, tak ada yang perlu dibuang
  assert.deepEqual([turun(), jauh.layers.mask], [[0, 0, 0, 0, 0], 2]);

  const buang = new Function('potong', 'turun', 'id', 'lalu', 'uvLalu', `const vec2 = (v) => v, any = (v) => v, lessThan = (v, b) => v.some((x) => x < b), greaterThan = (v, b) => v.some((x) => x > b);
    ${potongan(gambar()('turun').kode, 'bool luar =', '\n')} return luar;`);
  const di = (id, potong = 0, u = 0.5, w = 1) => buang(potong, [0, 1, 0], id, { w }, [u, 0.5]);
  assert.deepEqual([di(0), di(1), di(2)], [false, true, false]);
  assert.deepEqual([di(0, 1), di(0, 0, -0.1), di(0, 0, 1.1), di(0, 0, 0.5, -1)], [true, true, true, true]);
});

test('nada baju rupa saku tetap penuh saat pemain memenuhi seperlima layar; orang lain tetap di lintasan utama', () => {
  for (const rupa of ['saku', 'jernih']) {
    const { pasca, scene, gambar } = siapkan(rupa), { o: pemain } = orang(scene, pasca, 0, -5), { o: lain } = orang(scene, pasca, 0.5, -5);
    const bobot = gambar({ pemain })('tPemain').pemain;
    assert.equal(bobot, rupa === 'saku' ? 1 : 0);
    assert.deepEqual([pemain.layers.mask, lain.layers.mask], [rupa === 'saku' ? 2 : 1, 1]);
  }
});

test('target orang dekat memuat seluruh kotaknya di jendela tegak', () => {
  const { pasca, scene, kamera, gambar } = siapkan('jernih');
  pasca.ukuran(500, 900); kamera.aspect = 500 / 900; kamera.updateProjectionMatrix();
  orang(scene, pasca, 0, -4, { perekam: true }); // bola 1,75 m di tengah layar: selebar layar, setinggi 76 persennya
  const { y, w } = gambar()('kotak').kotak, setengah = (1.75 * kamera.projectionMatrix.elements[5]) / 8;
  assert.ok(y <= 0.5 - setengah && y + w >= 0.5 + setengah, `target dari ${y} setinggi ${w}`);
});

test('kotak perekam tidak ikut memuat lengan yang sedang tidak digambar', () => {
  const uTulang = { value: Float32Array.from({ length: 40 * 12 }, (_, i) => +[0, 5, 10].includes(i % 12)) }; // pose kanonik
  const { scene, pasca, kamera, renderer, gambar } = siapkan('jernih');
  renderer.properties.get = () => ({ uniforms: { uTulang } });
  kamera.position.set(0, 1, 3);
  const { o } = orang(scene, pasca, 0, 0, { perekam: true }), puncak = () => { const { y, w } = gambar()('kotak').kotak; return y + w; };
  const utuh = puncak();
  o.userData.tanpaLengan = true;
  assert.ok(puncak() < 0.55 && utuh > 0.6, `${puncak()} dan ${utuh}`);
});

test('ski perekam yang melintasi tepi bingkai atau hampir menyentuh lensa termuat utuh di targetnya', () => {
  const uTulang = { value: Float32Array.from({ length: 40 * 12 }, (_, i) => +[0, 5, 10].includes(i % 12)) }; // pose kanonik: ski di sumbu z
  const { scene, pasca, kamera, renderer, gambar } = siapkan('jernih'), v = new Vector3(), jauh = [];
  renderer.properties.get = () => ({ uniforms: { uTulang } });
  const { o } = orang(scene, pasca, 0, 0, { perekam: true });
  o.userData.tanpaLengan = true;
  let terlihat = 0;
  for (const tinggi of [0.15, 0.6, 1.1]) for (const toleh of [0, 0.5, 1.2, 1.57]) for (let z = -0.8; z < 2; z += 0.09) {
    kamera.position.set(tinggi / 3, tinggi, z); kamera.rotation.set(-0.2, toleh, 0, 'YXZ'); kamera.updateMatrixWorld();
    const k = gambar()('kotak')?.kotak;
    for (let s = -0.93; s <= 0.79; s += 0.02) for (const [x, y] of [[-0.06, 0], [0.06, 0], [-0.06, 0.05], [0.06, 0.05]]) {
      if (v.set(x, y, s).applyMatrix4(kamera.matrixWorldInverse).z > -0.12) continue;
      v.applyMatrix4(kamera.projectionMatrix);
      if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
      const a = v.x / 2 + 0.5, b = v.y / 2 + 0.5;
      terlihat++;
      if (!k || Math.max(k.x - a, a - k.x - k.z, k.y - b, b - k.y - k.w) > 1e-6) jauh.push([tinggi, toleh, z, s].map((n) => n.toFixed(2)).join(' '));
    }
  }
  assert.ok(terlihat > 1e4);
  assert.equal(jauh.length, 0, `${jauh.length} dari ${terlihat} titik di luar target, mis. ${jauh[0]}`);
});

test('jumlah luas target orang dekat dibatasi, dan target yang dipakai bingkai itu tidak dibuang', () => {
  const { pasca, scene, renderer, gambar } = siapkan('jernih'), hidup = new Set(), dibuang = new Set();
  const { pos } = orang(scene, pasca, 0, -4, { perekam: true }), kedua = orang(scene, pasca, 0, -4, { perekam: true }), asli = renderer.render;
  let bingkai = new Set(), puncak = 0;
  renderer.render = (s, k) => {
    if (k.layers?.mask === 2) {
      const rt = renderer.getRenderTarget();
      bingkai.add(rt); if (!hidup.has(rt)) { hidup.add(rt); rt.addEventListener('dispose', () => { hidup.delete(rt); dibuang.add(rt); }); }
    }
    asli(s, k);
  };
  for (let i = 0; i < 400; i++) {
    for (const [p, f] of [[pos, 1], [kedua.pos, 1.7]]) { p[0] = 4 * Math.sin(i * 0.37 * f); p[1] = 2.5 * Math.sin(i * 0.23 * f); p[2] = -4 - 2 * Math.sin(i * 0.11 * f); }
    bingkai = new Set(); gambar();
    assert.ok([...bingkai].every((rt) => !dibuang.has(rt)), `bingkai ${i}`);
    puncak = Math.max(puncak, [...hidup].reduce((n, { width, height }) => n + width * height, 0) / (1280 * 720));
  }
  assert.ok(dibuang.size > 0 && puncak <= 3, `puncak ${puncak.toFixed(2)} layar`);
});

test('dunia beku di mode foto: eksposur dan silau tetap menyesuaikan diri', () => {
  const { gambar } = siapkan('jernih'), info = { matahari: new Vector3(0, 0, -1) };
  gambar(info);
  const u = gambar({ ...info, dtMata: 1 / 60 }, 0);
  assert.equal(u('komp').dt, 1 / 60);
  assert.equal(u('titik').dt, 1 / 60);
  assert.equal(u('tGerak').kuat, 0);
});

test('pusat silau jatuh tepat di cakram matahari yang sudah dilengkungkan lensa', () => {
  for (const rupa of ['jernih', 'saku']) {
    const { pasca, gambar } = siapkan(rupa);
    for (const D of [0, 0.03, 0.15, 0.2, 0.3]) for (const arah of [[0, 0.2], [0.5, 0.3], [-0.9, 0.5], [1.3, -0.2], [2, 1.2]]) {
      pasca.atur.distorsi = D;
      const u = gambar({ matahari: new Vector3(...arah, -1).normalize() }), asli = u('titik').titik, layar = u(rupa === 'saku' ? 'angkat' : 'tBloom').surya, a = u('tBloom').aspek;
      const q = [layar[0] - 0.5, layar[1] - 0.5], f = (1 + D * ((q[0] * a) ** 2 + q[1] ** 2) / (0.25 * (a * a + 1))) / (1 + D);
      for (const c of [0, 1]) assert.ok(Math.abs(0.5 + q[c] * f - asli[c]) < 1e-3, `${rupa} D=${D} ${arah}: ${0.5 + q[c] * f} bukan ${asli[c]}`);
    }
  }
});

test('potongan gambar selagi matahari di belakang lensa tetap memulai ulang silaunya', () => {
  const { gambar } = siapkan('jernih'), depan = { matahari: new Vector3(0, 0, -1) }, belakang = { matahari: new Vector3(0, 0, 1) };
  gambar(depan);
  assert.equal(gambar(depan)('titik').potong, 0);
  gambar({ ...belakang, potong: true });
  gambar(belakang);
  assert.equal(gambar(depan)('titik').potong, 1);
  assert.equal(gambar(depan)('titik').potong, 0);
});

test('silau meredup bersama cakram mataharinya, tidak padam begitu cuaca dipilih', () => {
  const { gambar } = siapkan('jernih'), info = { matahari: new Vector3(0, 0, -1) };
  assert.equal(gambar({ ...info, terikMatahari: 1, cakram: 1 })('tBloom').surya[2], 1);
  assert.equal(gambar({ ...info, terikMatahari: 0, cakram: 0.6 })('tBloom').surya[2], 0.6);
});

test('pajanan menutup selagi matahari di dalam bingkai, lepas berangsur di luar tepinya, dan pulang juga saat ia di belakang lensa', () => {
  const { gambar } = siapkan('saku'), masuk = (x, z = -1, cakram = 1) => gambar({ matahari: new Vector3(x, 0, z).normalize(), cakram })('masuk'), tepi = Math.tan(Math.PI / 6) * 16 / 9;
  assert.equal(masuk(0).masuk, 1);
  assert.equal(masuk(0.99 * tepi).masuk, 1);
  const luar = [1.02, 1.06, 1.1].map((k) => masuk(k * tepi).masuk);
  assert.ok(luar[0] < 1 && luar[1] < luar[0] && luar[2] < luar[1] && luar[2] > 0, luar.join(' '));
  assert.equal(masuk(2 * tepi).masuk, 0);
  assert.equal(masuk(0, -1, 0.3).masuk, 0.3);
  const belakang = masuk(0, 1);
  assert.deepEqual([belakang.masuk, belakang.potong, belakang.titik], [0, 0, [-9, -9]]);
});

test('baju orang membaca ukuran matahari terakhir, tidak pernah dari sasaran yang sedang ditulis', () => {
  const { renderer, scene, gambar } = siapkan('saku'), info = { matahari: new Vector3(0, 0, -1), cakram: 1 }, asli = renderer.render, dibaca = [];
  renderer.render = (isi) => { if (isi === scene) dibaca.push([suryaTampak.value, renderer.getRenderTarget()?.texture]); asli(isi); };
  for (let i = 0; i < 3; i++) {
    const lalu = i && gambar.akhir;
    dibaca.length = 0;
    gambar.akhir = gambar(info)('tBloom').tSurya;
    assert.ok(dibaca.length && dibaca.every(([t, sasaran]) => t && t !== sasaran && (!i || t === lalu)), `bingkai ${i}`);
  }
});

test('tetes terbesar di kaca lensa lebih kecil dari separuh badan pemain', () => {
  const asli = Math.random;
  Math.random = () => 0.999;
  try {
    const { gambar } = siapkan('saku'), u = gambar({ lensa: 1 }, 5)('tetes');
    assert.equal(u.jumlahTetes, 1);
    assert.ok(u.tetes[0].z > 0.02 && u.tetes[0].z < 0.026, `jari ${u.tetes[0].z}`); // lebar paruh bercaknya 2,6 kali jarinya
  } finally { Math.random = asli; }
});

test('hanya rupa saku yang menutup pajanan melawan matahari, sebesar yang terukur; ukuran yang rusak diabaikan', () => {
  for (const rupa of ['saku', 'jernih']) {
    const { gambar } = siapkan(rupa), info = { matahari: new Vector3(0, 0, -1), cakram: 1 }, lalu = gambar(info)('tBloom').tSurya, u = gambar(info);
    assert.equal(u('masuk').masuk, rupa === 'saku' ? 1 : 0, rupa);
    assert.ok(lalu && u('komp').tSurya === lalu, 'eksposur membaca ukuran matahari terakhir');
    const sasaran = new Function('g', `const { min, exp, log } = Math, exp2 = (x) => 2 ** x, mix = (a, b, t) => a + (b - a) * t, ivec2 = () => 0, tSurya = 0, texelFetch = () => ({ g });
      const tinggi = 1, rata = 0.5, komp = 1, lalu = 0, KUNCI_TERANG = 0.44, KUNCI_RATA = 0.2; ${potongan(u('komp').kode, 'float tutup =', 'float e =')} return sasaran;`);
    assert.ok(Math.abs(sasaran(1) / sasaran(0) - 2 ** -0.18) < 1e-9);
    assert.equal(sasaran(NaN), sasaran(0));
  }
});

test('salju rupa jernih berona biru tipis; rupa saku tetap memakai putih yang diukur tabel nadanya', () => {
  const PUTIH = { saku: [1.005, 0.985, 1.005], jernih: [0.95, 0.985, 1.07] };
  for (const awal of ['saku', 'jernih']) {
    const { pasca, gambar } = siapkan(awal);
    for (const rupa of [awal, 'jernih', 'saku', 'jernih', 'saku']) {
      pasca.aturRupa(rupa);
      assert.deepEqual(gambar()('putih').putih, PUTIH[rupa], rupa);
    }
  }
});
