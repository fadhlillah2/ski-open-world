import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from 'three';
import { buatSetelan } from '../public/js/antarmuka/setelan.js';
import { angkatTeduh } from '../public/js/karakter/bahan.js';
import { buatPasca } from '../public/js/render/pasca.js';
import { tabelNada } from '../public/js/render/rekaman.js';

function simpananPalsu(isi = {}) {
  return { getItem: (k) => isi[k] ?? null, setItem: (k, v) => { isi[k] = v; } };
}

// Mencatat [shader, sasaran, bobot nada baju, gambar badan, gambar orang dekat] tiap lintasan layar penuh.
function rendererPalsu() {
  let sasaran = null;
  const lintasan = [];
  return {
    lintasan, capabilities: {}, shadowMap: { render() {} }, autoClear: true, properties: { get: () => ({}) },
    getDrawingBufferSize: (v) => v.set(1280, 720), getClearColor: (c) => c.copy(new Color(0)), getClearAlpha: () => 0, setClearColor() {},
    getRenderTarget: () => sasaran, setRenderTarget(rt) { sasaran = rt; },
    render(isi) { if (isi.isMesh) lintasan.push([isi.material.fragmentShader, sasaran, isi.material.uniforms.pemain?.value, isi.material.uniforms.tPemain?.value, isi.material.uniforms.tDepan?.value]); },
  };
}

function gambarSekali(pasca, renderer) {
  renderer.lintasan.length = 0;
  pasca.gambar(new Scene(), new PerspectiveCamera(60, 16 / 9, 0.1, 100), 1 / 30, { matahari: new Vector3(0, 0, -1), kondisi: 'pagi' });
  return [...renderer.lintasan];
}

test('rupa kamera saku menyala sejak awal dan pilihannya tersimpan', () => {
  const simpan = simpananPalsu(), setelan = buatSetelan({ simpan });
  assert.equal(setelan.isi.rupa, 'saku');
  setelan.ubah('rupa', 'jernih');
  assert.equal(buatSetelan({ simpan }).isi.rupa, 'jernih');
  assert.throws(() => setelan.ubah('rupa', 'buram'));
});

test('rupa jernih memulihkan gambar lama: lintasan yang sama persis, langsung ke layar', () => {
  const r1 = rendererPalsu(), lama = buatPasca({ renderer: r1 }), dasar = gambarSekali(lama, r1);
  assert.equal(dasar.at(-1)[1], null);
  const r2 = rendererPalsu(), pasca = buatPasca({ renderer: r2, rupa: 'saku' }), saku = gambarSekali(pasca, r2);
  assert.ok(saku.length > dasar.length);
  assert.equal(saku.at(-1)[1], null);
  assert.notEqual(saku.find(([s]) => s === dasar.at(-1)[0])[1], null);
  pasca.aturRupa('jernih');
  const pulih = gambarSekali(pasca, r2), ringkas = (a) => a.map(([s, rt]) => [s, rt && [rt.width, rt.height]]);
  assert.deepEqual(ringkas(pulih), ringkas(dasar));
});

test('kurva nada naik terus dan saljunya terang tanpa rona biru atau hijau yang menyelimuti', () => {
  // Rentang luma salju diukur dari klip asli bercuaca sama; [masukan hamparan salju, terendah, tertinggi, biru dikurangi merah paling sedikit, paling banyak].
  const SASARAN = { pagi: [180, 180, 205, 5, 25], senja: [150, 100, 135, 5, 40], mendung: [145, 150, 175, 0, 6], salju: [160, 172, 185, 0, 6] };
  for (const [kondisi, [masuk, rendah, tinggi, sedikit, biru]] of Object.entries(SASARAN)) {
    const { isi, salju: [r, g, b], angkat } = tabelNada(kondisi), luma = (v) => isi[v * 4] * 0.2126 + isi[v * 4 + 1] * 0.7152 + isi[v * 4 + 2] * 0.0722;
    for (let i = 4; i < isi.length; i++) if (i % 4 < 3) assert.ok(isi[i] >= isi[i - 4], `${kondisi} turun di ${i}`);
    assert.deepEqual([r, g, b], [...isi.subarray(masuk * 4, masuk * 4 + 3)]);
    // Sisi gelap baju hanya diangkat saat ada matahari; di bawah 1 supaya yang lebih terang tetap lebih terang.
    assert.ok(['pagi', 'senja'].includes(kondisi) ? angkat > 0 && angkat < 1 : angkat === 0, `${kondisi} angkat ${angkat}`);
    assert.ok(luma(masuk) >= rendah && luma(masuk) <= tinggi, `${kondisi} salju ${luma(masuk)}`);
    assert.ok(b - r >= sedikit && b - r <= biru, `${kondisi} biru ${b - r}`);
    assert.ok(g <= (r + b) / 2 + 3, `${kondisi} hijau ${r},${g},${b}`);
    // Selain senja, yang sedikit lebih terang dari salju tidak boleh menyala.
    if (kondisi !== 'senja') assert.ok(luma(masuk + 40) - luma(masuk) <= 45, `${kondisi} melompat ${luma(masuk + 40) - luma(masuk)}`);
  }
});

test('nada baju hanya memakai gambar badan pemain, tidak pernah orang lain di dekatnya', () => {
  const renderer = rendererPalsu(), pasca = buatPasca({ renderer, rupa: 'saku' }), scene = new Scene();
  const orang = (x, z) => { const o = new Mesh(new PlaneGeometry(1, 2), new MeshBasicMaterial()); scene.add(o); pasca.tandai(o, () => [x, 0, z]); return o; };
  const pemain = orang(0, -12);
  orang(1, -12); orang(-1, -8);
  const nada = (info) => {
    renderer.lintasan.length = 0;
    pasca.gambar(scene, new PerspectiveCamera(60, 16 / 9, 0.1, 100), 1 / 30, { kondisi: 'senja', ...info });
    const [, , bobot, badan] = renderer.lintasan.find((l) => l[2] !== undefined);
    return { bobot, badan };
  };
  const dengan = nada({ pemain });
  assert.equal(dengan.bobot, 1);
  // Tiap orang dekat digambar dua lintasan; target pemain tidak dipakai ulang oleh yang lain.
  const dekat = renderer.lintasan.map((l) => l[4]).filter(Boolean);
  assert.equal(dekat.length, 6);
  assert.equal(dekat.filter((t) => t === dengan.badan).length, 2);
  assert.equal(nada({}).bobot, 0);
  pemain.visible = false;
  assert.equal(nada({ pemain }).bobot, 0);
});

test('sisi teduh orang lain diangkat di bahannya; pemain hanya lewat topengnya, dan rupa jernih tidak sama sekali', () => {
  const ukur = (rupa) => {
    const renderer = rendererPalsu(), pasca = buatPasca({ renderer, rupa }), scene = new Scene(), nilai = {}, asli = renderer.render;
    const orang = (x, z) => { const o = new Mesh(new PlaneGeometry(1, 2), new MeshBasicMaterial()); scene.add(o); pasca.tandai(o, () => [x, 0, z]); return o; };
    const pemain = orang(0, -12), lain = orang(1, -12);
    renderer.render = (isi, k) => { if (isi === scene) nilai[!scene.children.includes(lain) ? 'pemain' : scene.children.includes(pemain) ? 'jauh' : 'lain'] = angkatTeduh.value; asli(isi, k); };
    for (let i = 0; i < 2; i++) pasca.gambar(scene, new PerspectiveCamera(60, 16 / 9, 0.1, 100), 1 / 30, { kondisi: 'pagi', pemain });
    return nilai;
  };
  const { angkat } = tabelNada('pagi');
  assert.deepEqual(ukur('saku'), { jauh: angkat, pemain: 0, lain: angkat });
  assert.deepEqual(ukur('jernih'), { jauh: 0, pemain: 0, lain: 0 });
});
