import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { uniformBersama } from '../public/js/render/bersama.js';
import { buatCahaya } from '../public/js/render/cahaya.js';
import { buatMutu } from '../public/js/render/mutu.js';

// Lampu, kamera bayangan, dan jadwalnya asli dari cahaya.js; WebGL diganti tiruan yang menerima semua panggilan.
const renderer = (tambahan) => new Proxy({ shadowMap: {}, capabilities: { reversedDepthBuffer: false }, ...tambahan }, { get: (o, nama) => o[nama] ?? (() => null) });
const skalar = (x) => Math.min(1, Math.max(0, x));
const smoothstep = (a, b, x) => { const t = skalar((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// skiTepi() dibaca dari shadernya sendiri; isinya sengaja hanya operasi skalar supaya bisa dijalankan di sini.
const isi = /float skiTepi\(vec3 c\) \{([\s\S]*?)\n\}/.exec(THREE.ShaderChunk.shadowmap_pars_fragment)[1];
const skiTepi = new Function('c', 'abs', 'max', 'smoothstep', isi.replaceAll('float ', 'let ')).bind(null);
const bobot = (c) => skiTepi(c, Math.abs, Math.max, smoothstep);

const RAD = Math.PI / 180;
function siapkan(preset, az, el, tambahan) {
  uniformBersama.skiArahMatahari.value.set(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), -Math.cos(az * RAD) * Math.cos(el * RAD));
  const cahaya = buatCahaya({ renderer: renderer(tambahan), scene: new THREE.Scene(), medan: {}, glsl: { kode: '', uniforms: {} }, mutu: buatMutu(preset) });
  const kamera = new THREE.PerspectiveCamera();
  kamera.position.set(0, 1.6, 0);
  return { cahaya, kamera };
}

const PRESET = ['ringan', 'sedang', 'tinggi', 'ultra'];
const MATAHARI = { pagi: [128, 22], senja: [232, 9] };

test('salju di sekitar pemain hanya memakai peta bayangan terhalus', () => {
  for (const preset of PRESET) for (const [saat, [az, el]] of Object.entries(MATAHARI)) for (let arah = 0; arah < 360; arah += 30) {
    const { cahaya, kamera } = siapkan(preset, az, el);
    kamera.rotation.set(-5 * RAD, arah * RAD, 0, 'YXZ');
    kamera.updateMatrixWorld();
    cahaya.perbarui(kamera);
    const l = cahaya.lampu[0];
    l.shadow.updateMatrices(l);
    const maju = kamera.getWorldDirection(new THREE.Vector3());
    for (let r = 0; r <= 10; r += 2) for (let k = 0; k < 12; k++) {
      const p = new THREE.Vector3(maju.x * 7 + r * Math.cos(k * 30 * RAD), 0, maju.z * 7 + r * Math.sin(k * 30 * RAD));
      const c = p.clone().applyMatrix4(l.shadow.matrix);
      const sampai = `${preset} ${saat} arah ${arah}, ${r} m dari pemain ke ${k * 30} derajat: kedalaman ${c.z.toFixed(3)}`;
      assert.ok(bobot({ x: 0.5, y: 0.5, z: c.z }) === 1, sampai);
      if (r <= 8) assert.ok(bobot(c) === 1, sampai);
    }
  }
});

test('dua peta bayangan jarang tak pernah digambar di bingkai yang sama', () => {
  for (const preset of ['ringan', 'sedang', 'tinggi']) {
    const { cahaya, kamera } = siapkan(preset, 128, 22), jeda = buatMutu(preset).tingkatBayang.map((t) => t.selang), lalu = [0, 0, 0];
    kamera.updateMatrixWorld();
    for (let bingkai = 0; bingkai < 240; bingkai++) {
      for (const l of cahaya.lampu) l.shadow.needsUpdate = false;
      cahaya.perbarui(kamera);
      const baru = cahaya.lampu.map((l) => l.shadow.needsUpdate);
      assert.ok(baru[0], `${preset}: peta terhalus tiap bingkai`);
      // Tinggi menggambar peta tengah tiap bingkai (bayangan orang dan kursi tak melompat), jadi hanya preset yang menjarangkannya yang diuji di sini.
      if (bingkai && jeda[1] > 1) assert.ok(!(baru[1] && baru[2]), `${preset}: bingkai ${bingkai}`);
      baru.forEach((b, i) => { if (b) lalu[i] = bingkai; else assert.ok(bingkai - lalu[i] <= jeda[i] + 1, `${preset}: tingkat ${i} terlambat di bingkai ${bingkai}`); });
    }
  }
});

test('bayangan seluruh gunung disapu ulang hanya saat arah matahari berganti', () => {
  let sapuan = 0;
  const { petaBayangMedan: luas } = buatMutu('tinggi');
  const { cahaya, kamera } = siapkan('tinggi', 128, 22, { setRenderTarget(t) { if (t?.width === luas) sapuan++; } });
  const gambar = () => { sapuan = 0; for (const l of cahaya.lampu) l.shadow.needsUpdate = false; kamera.updateMatrixWorld(); cahaya.perbarui(kamera); return sapuan; };
  assert.ok(gambar() > 0, 'sapuan pertama');
  // Pindah jauh: bayangan dekat digambar ulang, bayangan gunung tetap berlaku.
  kamera.position.set(900, 200, -700);
  cahaya.segarkan();
  assert.equal(gambar(), 0);
  assert.ok(cahaya.lampu.every((l) => l.shadow.needsUpdate));
  uniformBersama.skiArahMatahari.value.set(-0.6, 0.3, 0.7).normalize();
  cahaya.segarkan();
  assert.ok(gambar() > 0, 'arah matahari berganti');
  assert.equal(gambar(), 0);
});
