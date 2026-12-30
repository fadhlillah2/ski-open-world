// Halaman uji dunia. Parameter: ?sudut=jalur|lift|puncak|lembah|hutan&kondisi=pagi|senja|mendung|salju
//   &mutu=tinggi|sedang|ringan|ultra&x=&z=&arah=&tunduk=&tinggi=&fov= (menimpa sudut)&jalan=m/s&info=1&bagian=nama,...
import * as THREE from 'three';
import { pasangKabut, buatDerau, sisipShader, uniformBersama } from '../js/render/bersama.js';
import { buatCahaya } from '../js/render/cahaya.js';
import { muatLangit, muatPanorama } from '../js/render/langit.js';
import { buatRenderMedan } from '../js/render/medan.js';
import { buatCuaca } from '../js/render/cuaca.js';
import { buatMutu } from '../js/render/mutu.js';
import { buatHutan } from '../js/render/pohon.js';
import { buatPasca } from '../js/render/pasca.js';
import { muatMedan } from '../js/dunia/medan.js';
import { buatMedanGlsl } from '../js/dunia/medan-glsl.js';

let par = new URLSearchParams(location.search);
const mutu = buatMutu(par.get('mutu') ?? 'tinggi');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.NoToneMapping;
renderer.info.autoReset = false;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
pasangKabut(scene);
const kamera = new THREE.PerspectiveCamera(62, 1, 0.12, 12000);

const mulai = performance.now();
const medan = await muatMedan();
const glsl = buatMedanGlsl(medan);
buatDerau(renderer);
const langit = await muatLangit({ renderer, scene, mutu });
const panorama = await muatPanorama({ renderer, scene, medan });
const cahaya = buatCahaya({ renderer, scene, medan, glsl, mutu });
const cuaca = buatCuaca({ langit, cahaya, awal: par.get('kondisi') ?? 'pagi' });
const dunia = buatRenderMedan({ renderer, scene, medan, glsl, mutu });
await Promise.all([dunia.siap, cahaya.siap]);
const hutan = par.get('pohon') === '0' ? null : await buatHutan({ renderer, scene, medan, mutu: { ringan: 'rendah', sedang: 'sedang' }[mutu.id] ?? 'tinggi', sisipShader });
if (hutan) hutan.grup.renderOrder = 1;

// Orang-orangan seukuran pemain ski: acuan skala, bayangan, dan bahan standar.
const orang = new THREE.Group();
const kain = (w) => new THREE.MeshStandardMaterial({ color: w, roughness: 0.75 });
const bagian = (geo, w, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, kain(w)); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = m.receiveShadow = true; orang.add(m); };
bagian(new THREE.CapsuleGeometry(0.21, 0.45, 6, 16), 0xb3261e, 0, 1.2, 0.05, -0.35);
bagian(new THREE.SphereGeometry(0.14, 20, 16), 0x1b1d22, 0, 1.68, -0.14);
for (const s of [-1, 1]) {
  bagian(new THREE.CapsuleGeometry(0.09, 0.7, 6, 12), 0x20242c, s * 0.12, 0.5, 0, 0.12);
  bagian(new THREE.BoxGeometry(0.09, 0.02, 1.72), 0x2d5f9a, s * 0.12, 0.01, 0);
}
scene.add(orang);

const PANDANG = {
  jalur: { jalur: 0, s: 0.35, tinggi: 1.7, tunduk: -0.16, fov: 62 }, // Embun
  lift: { jalur: 4, s: 0.45, geser: 24, tinggi: 14, tunduk: -0.3, fov: 58 }, // di atas tepi Cemara
  puncak: { x: -1548, z: -540, arah: 2.5, tinggi: 2.2, tunduk: -0.08, fov: 66 }, // stasiun atas gondola, menatap barat daya
  lembah: { x: 1560, z: 500, arah: 1.55, tinggi: 1.7, tunduk: 0.08, fov: 60 }, // dekat stasiun bawah, menatap ke atas gunung
  hutan: { jalur: 4, s: 0.62, geser: -14, tinggi: 1.7, tunduk: -0.06, fov: 62 }, // tepi hutan Cemara
};
function taruhKamera() {
  const p = PANDANG[par.get('sudut') ?? 'jalur'];
  const angka = (n, b) => (par.has(n) ? Number(par.get(n)) : b);
  const g = medan.jalur[Math.min(angka('jalur', p.jalur ?? 0), medan.jalur.length - 1)].garis;
  const i = Math.min(g.length - 2, Math.floor(angka('s', p.s ?? 0) * (g.length - 1)));
  const [ax, az] = g[i];
  const j = Math.min(g.length - 1, i + 3);
  let arah = Math.atan2(-(g[j][0] - ax), -(g[j][1] - az));
  arah = angka('arah', p.arah ?? arah);
  const x = angka('x', p.x ?? ax + Math.cos(arah) * angka('geser', p.geser ?? 0));
  const z = angka('z', p.z ?? az - Math.sin(arah) * angka('geser', p.geser ?? 0));
  kamera.fov = angka('fov', p.fov);
  kamera.position.set(x, medan.tinggi(x, z) + angka('tinggi', p.tinggi), z);
  kamera.rotation.set(angka('tunduk', p.tunduk), arah, 0, 'YXZ');
  const d = 5;
  const ox = x - Math.sin(arah) * d;
  const oz = z - Math.cos(arah) * d;
  const nrm = medan.normal(ox, oz, [0, 1, 0]);
  orang.position.set(ox, medan.tinggi(ox, oz), oz);
  orang.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...nrm)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), arah));
  orang.visible = par.get('orang') !== '0' && kamera.position.y - medan.tinggi(x, z) < 4;
  return arah;
}
let arah = taruhKamera();

// Nada sederhana khusus halaman uji; game memakai render/pasca.js.
let target;
let pasca;
const layar = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, e: { value: 1 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `varying vec2 u; uniform sampler2D t; uniform float e;
    vec3 nada(vec3 x) { x = max(x * e * 0.92, 0.0); return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main() { vec3 c = nada(texture2D(t, u).rgb); gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1.0); }`,
  depthTest: false, depthWrite: false, toneMapped: false,
}));
layar.frustumCulled = false;
const adeganLayar = new THREE.Scene().add(layar);

function ukuran() {
  renderer.setSize(innerWidth, innerHeight);
  kamera.aspect = innerWidth / innerHeight;
  kamera.updateProjectionMatrix();
  target?.dispose();
  pasca ??= par.get('pasca') === '0' ? null : buatPasca({ renderer, mutu: mutu.id === 'ultra' ? { skala: 1 } : mutu.id });
  pasca?.ukuran(innerWidth, innerHeight);
  const s = Number(par.get('skala') ?? 1);
  target = new THREE.WebGLRenderTarget(Math.round(innerWidth * s), Math.round(innerHeight * s), { type: THREE.HalfFloatType, stencilBuffer: true });
}
addEventListener('resize', ukuran);
ukuran();

// ---- Pengukur waktu GPU per bagian
const gl = renderer.getContext();
const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
const antre = [];
const catatan = {};
function ukur(nama, kerja) {
  if (!ext || !window.__ukur) return kerja();
  const q = gl.createQuery();
  gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
  kerja();
  gl.endQuery(ext.TIME_ELAPSED_EXT);
  antre.push([nama, q]);
}
function petik() {
  while (antre.length && gl.getQueryParameter(antre[0][1], gl.QUERY_RESULT_AVAILABLE)) {
    const [nama, q] = antre.shift();
    if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) (catatan[nama] ??= []).push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
    gl.deleteQuery(q);
  }
}
const tengah = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];

let cpu = 0;
let bingkai = 0;
let potong = 1;
let terbuka = null;
// pasca.ukur memanggil dengan nama bagian saat bagian mulai, null di akhir.
function bagianPasca(nama) {
  if (terbuka) { gl.endQuery(ext.TIME_ELAPSED_EXT); antre.push(terbuka); terbuka = null; }
  if (!nama) return;
  const q = gl.createQuery();
  gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
  terbuka = [nama, q];
}
function langkah(dt) {
  const t0 = performance.now();
  const laju = Number(par.get('jalan') ?? 0);
  if (laju) {
    kamera.position.x -= Math.sin(arah) * laju * dt;
    kamera.position.z -= Math.cos(arah) * laju * dt;
    kamera.position.y = medan.tinggi(kamera.position.x, kamera.position.z) + 1.7;
  }
  kamera.updateMatrixWorld();
  renderer.info.reset();
  cuaca.perbarui(dt);
  panorama.perbarui(kamera);
  ukur('langit-kubus', () => langit.perbarui(kamera));
  ukur('klipmap', () => dunia.perbarui(kamera));
  ukur('peta-bayang', () => cahaya.perbarui(kamera));
  hutan?.perbarui(kamera, dt, { salju: cuaca.keadaan.saljuPohon, angin: [cuaca.keadaan.angin.x, cuaca.keadaan.angin.z], matahari: uniformBersama.skiArahMatahari.value.toArray(), bingkai: bingkai++ });
  if (pasca) {
    pasca.ukur = window.__ukur ? bagianPasca : null;
    pasca.gambar(scene, kamera, dt, { matahari: uniformBersama.skiArahMatahari.value, potong: potong > 0, kompensasi: cuaca.keadaan.kompensasi });
    potong--;
  } else {
    renderer.setRenderTarget(target);
    ukur('adegan', () => renderer.render(scene, kamera));
    renderer.setRenderTarget(null);
    layar.material.uniforms.t.value = target.texture;
    layar.material.uniforms.e.value = cuaca.keadaan.eksposur * Number(par.get('ev') ?? 1);
    ukur('layar', () => renderer.render(adeganLayar, kamera));
  }
  cpu = performance.now() - t0;
  if (ext) petik();
}

const info = document.getElementById('info');
// Persentil q (bawaan median) ms GPU dan CPU atas n frame; tiap frame ditunggu selesai lewat readPixels.
window.__ukurGpu = async (n = 60, dt = 1 / 30, q = 0.5) => {
  const tengah = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * q)];
  for (const k of Object.keys(catatan)) delete catatan[k];
  window.__ukur = true;
  const dinding = [];
  const js = [];
  const px = new Uint8Array(4);
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    langkah(dt);
    js.push(cpu);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    dinding.push(performance.now() - t);
    await new Promise(requestAnimationFrame);
  }
  await new Promise((r) => setTimeout(r, 200));
  petik();
  window.__ukur = false;
  return { gpu: Object.fromEntries(Object.entries(catatan).map(([k, v]) => [k, +tengah(v).toFixed(2)])), dinding: +tengah(dinding).toFixed(2), js: +tengah(js).toFixed(2), segitigaMedan: dunia.segitiga, segitiga: renderer.info.render.triangles };
};
// Pindah sudut atau kondisi tanpa memuat ulang halaman.
window.__atur = (kueri) => {
  par = new URLSearchParams(kueri);
  arah = taruhKamera();
  kamera.updateProjectionMatrix();
  cuaca.ganti(par.get('kondisi') ?? 'pagi', 0);
  cahaya.segarkan();
  potong = 1;
};
window.__langkah = langkah;
window.__game = { hutan, pasca, THREE, scene, kamera, medan, dunia, cahaya, cuaca, langit, panorama, renderer, uniformBersama, orang };
langkah(0);
console.log(`siap ${Math.round(performance.now() - mulai)} ms, ruas jejak ${dunia.ruas.banyak}`);
if (!window.__rekam) {
  let lalu;
  if (par.has('info')) { info.hidden = false; window.__ukur = true; }
  renderer.setAnimationLoop((kini) => {
    langkah(Math.min((kini - (lalu ?? kini)) / 1000, 0.1));
    lalu = kini;
    if (!info.hidden && Math.random() < 0.05) info.textContent = Object.entries(catatan).map(([k, v]) => `${k.padEnd(14)} ${tengah(v.splice(0, Math.max(0, v.length - 60)) && v).toFixed(2)} ms`).join('\n') + `\nJS ${cpu.toFixed(1)} ms\nsegitiga ${renderer.info.render.triangles}`;
  });
}
window.__siap = true;
