// Halaman uji properti dan lift.
//   ?lihat=<model>&lod=0&jarak=6&putar=0.6&angguk=0.15&y=1&kondisi=pagi|senja|mendung|salju   satu model dari dekat
//   ?benda=<jenis>&senggol=0.2&...   satu jenis benda berulang lewat buatProperti (gerbang, jaring, papan, peta, gawang, rail, box, ...)
//   ?lift=gondola|kursi|tarik&dekat=bawah|jalan|atas|penumpang|samping&mulai=detik&orang=12     lift bekerja dengan boneka
//   ?pandang=x,y,z,arah,tunduk   pemandangan bebas; &dunia=asli memakai aset/medan
import * as THREE from 'three';
import { pasangKabut, buatDerau } from '../js/render/bersama.js';
import { buatCahaya } from '../js/render/cahaya.js';
import { muatLangit } from '../js/render/langit.js';
import { buatCuaca } from '../js/render/cuaca.js';
import { buatMutu } from '../js/render/mutu.js';
import * as Bahan from '../js/render/properti/bahan.js';
import * as Wahana from '../js/render/properti/wahana.js';
import * as Stasiun from '../js/render/properti/stasiun.js';
import * as Benda from '../js/render/properti/benda.js';
import { BANGUNAN, rumah } from '../js/render/properti/bangunan.js';
import { buatProperti } from '../js/render/properti.js';
import { buatSistemLift } from '../js/lift/lift.js';
import { buatMedanUji } from '../js/lift/medan-uji.js';

const par = new URLSearchParams(location.search), angka = (n, b) => (par.has(n) ? Number(par.get(n)) : b);
const mutu = buatMutu('tinggi');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
pasangKabut(scene);
const kamera = new THREE.PerspectiveCamera(angka('fov', 40), 1, 0.1, 6000);
buatDerau(renderer);

const mode = par.has('lihat') ? 'model' : 'dunia';
const datar = { tinggi: () => 0, normal: (x, z, o) => { o[0] = 0; o[1] = 1; o[2] = 0; return o; }, lift: [], jalur: [] };
let medan = datar, glsl = { kode: 'float medanTinggi(vec2 p) { return 0.0; } vec2 medanLereng(vec2 p) { return vec2(0.0); }', uniforms: {} }, renderMedan = null;
if (mode === 'dunia' && par.get('dunia') === 'asli') {
  const { muatMedan } = await import('../js/dunia/medan.js'), { buatMedanGlsl } = await import('../js/dunia/medan-glsl.js');
  medan = await muatMedan(); glsl = buatMedanGlsl(medan);
} else if (mode === 'dunia') { medan = medanContoh(); glsl = glslKisi(medan); }
const langit = await muatLangit({ renderer, scene, mutu });
const cahaya = buatCahaya({ renderer, scene, medan, glsl, mutu, sisiPeta: 256 });
const cuaca = buatCuaca({ langit, cahaya, awal: par.get('kondisi') ?? 'pagi' });
await Bahan.muatTekstur(renderer, new URL('../aset/properti/', import.meta.url));

const bahanSalju = new THREE.MeshStandardMaterial({ color: 0xe8eef5, roughness: 0.85 });
if (mode === 'model') {
  const salju = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), bahanSalju);
  salju.rotation.x = -Math.PI / 2;
  salju.receiveShadow = true;
  scene.add(salju);
} else if (par.get('dunia') === 'asli') {
  const { buatRenderMedan } = await import('../js/render/medan.js');
  renderMedan = buatRenderMedan({ renderer, scene, medan, glsl, mutu });
} else scene.add(jalaMedan(medan));

const padat = Bahan.buatBahanPadat(), kaca = Bahan.buatBahanKaca();
const lod = angka('lod', 0);
const jala = (b, bahan) => { const m = new THREE.Mesh(b.geometri(), bahan); m.castShadow = bahan === padat; m.receiveShadow = true; return m; };
const kumpul = (o) => { const g = new THREE.Group(); if (o.padat) { g.add(jala(o.padat, padat)); if (o.kaca) g.add(jala(o.kaca, kaca)); } else g.add(jala(o, padat)); g.userData.segitiga = [o.padat ?? o, o.kaca].filter(Boolean).map((b) => b.segitiga); return g; };
const MODEL = {
  kursi: () => { const g = kumpul(Wahana.kursi(lod)); const p = kumpul(Wahana.palangKursi(lod)); p.position.set(...Wahana.PALANG.poros); p.rotation.x = angka('buka', 0) * Wahana.PALANG.buka; g.add(p); g.position.y = 4.4; return g; },
  gondola: () => { const g = kumpul(Wahana.gondola(lod)), w = angka('buka', 0); if (lod === 0) for (const s of [1, -1]) { const p = kumpul(Wahana.daunPintu(s)); p.position.set(0.07 * w, 0, -s * 0.52 * w); g.add(p); } g.position.y = 4.6; return g; },
  tbar: () => { const g = kumpul(Wahana.kotakPegas(lod)); g.position.y = 4; const t = kumpul(Wahana.batangT(lod)); t.position.y = -2.2; g.add(t); return g; },
  menara: () => { const g = new THREE.Group(), j = par.get('jenis') ?? 'kursi', lebar = { kursi: 2.9, gondola: 3.3, tarik: 1.7 }[j], r = kumpul(Wahana.kepalaMenara(j, lebar, lod)); for (const dz of Wahana.pasanganRoda(j)) for (const sisi of [1, -1]) { const p = kumpul(Wahana.pasangRoda(j, lod)); p.position.set(sisi * lebar, 0, dz); p.rotation.y = sisi > 0 ? 0 : Math.PI; r.add(p); } r.position.y = 9; g.add(r); for (let i = 0; i < 3; i++) { const u = kumpul(Wahana.ruasMenara(j, lod)); u.position.y = i * 3 - 1.4; g.add(u); } g.add(kumpul(Wahana.matras(0.42, lod)), kumpul(Wahana.gundukSalju())); return g; },
};
MODEL.stasiunKursi = () => { const g = kumpul(Stasiun.stasiunKursi(angka('atas', 0), lod)); const r = kumpul(Stasiun.rodaBesar(2.8)); r.position.y = 4.5; g.add(r); return g; };
MODEL.stasiunGondola = () => kumpul(Stasiun.stasiunGondola(angka('atas', 0), lod));
MODEL.stasiunTarik = () => { const g = kumpul(Stasiun.stasiunTarik(angka('atas', 0), lod)); const r = kumpul(Stasiun.rodaBesar(1.65)); r.position.y = 4.78; g.add(r); return g; };
for (const id of Object.keys(BANGUNAN)) MODEL[id] = () => kumpul(rumah(BANGUNAN[id], lod));
for (const [n, f] of Object.entries({ mesinSalju: Benda.mesinSalju, tombakSalju: Benda.tombakSalju, penggiling: Benda.groomer, rak: Benda.rak(11, 3), bangku: Benda.bangkuKayu, meja: Benda.meja, papanPeta: Benda.papanPeta })) MODEL[n] = () => kumpul(f(lod));
let langkahDunia = null;
if (mode === 'dunia') langkahDunia = await siapkanDunia();
const model = mode === 'model' ? MODEL[par.get('lihat')]() : new THREE.Group();
scene.add(model);
if (mode === 'model') {
  let seg = 0; model.traverse((o) => { if (o.isMesh) seg += o.geometry.index.count / 3; });
  console.warn(`segitiga ${seg}`);
  const kotak = new THREE.Box3().setFromObject(model), pusat = kotak.getCenter(new THREE.Vector3());
  pusat.y = angka('y', pusat.y);
  const jarak = angka('jarak', kotak.getSize(new THREE.Vector3()).length() * 1.1), putar = angka('putar', 0.6), angguk = angka('angguk', 0.12);
  kamera.position.set(pusat.x + Math.sin(putar) * Math.cos(angguk) * jarak, pusat.y + Math.sin(angguk) * jarak, pusat.z + Math.cos(putar) * Math.cos(angguk) * jarak);
  kamera.lookAt(pusat);
}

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
let target;
function ukuran() {
  renderer.setSize(innerWidth, innerHeight);
  kamera.aspect = innerWidth / innerHeight;
  kamera.updateProjectionMatrix();
  target?.dispose();
  target = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
}
addEventListener('resize', ukuran);
ukuran();

function langkah(dt) {
  langkahDunia?.(dt);
  kamera.updateMatrixWorld();
  cuaca.perbarui(dt);
  langit.perbarui(kamera);
  cahaya.perbarui(kamera);
  renderMedan?.perbarui(kamera);
  renderer.setRenderTarget(target);
  renderer.render(scene, kamera);
  renderer.setRenderTarget(null);
  layar.material.uniforms.t.value = target.texture;
  layar.material.uniforms.e.value = cuaca.keadaan.eksposur;
  renderer.render(adeganLayar, kamera);
}
// Biaya GPU properti (termasuk bayangannya): blok 8 bingkai bergantian dengan dan tanpa grup properti (tingkat bayangan jauh hanya digambar tiap beberapa bingkai), rata-rata n bingkai tanpa seperlima terluar.
// sembunyi(p, aktif) mengganti yang dibandingkan, mis. hanya kaca atau hanya bayangan.
window.__ukur = async (n = 60, sembunyi = (p, aktif) => { p.grup.visible = aktif; }) => {
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), p = window.__properti, catat = [[], []], antre = [], js = [];
  let segitiga = 0, panggil = 0;
  const lama = p.langkah;
  p.langkah = (...a) => { const t = performance.now(); lama(...a); js.push(performance.now() - t); };
  for (let i = 0; i < n * 2; i++) {
    const aktif = !(i >> 3 & 1);
    sembunyi(p, aktif);
    const q = gl.createQuery();
    renderer.info.reset(); renderer.info.autoReset = false;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q); langkah(1 / 60); gl.endQuery(ext.TIME_ELAPSED_EXT);
    if (aktif) { segitiga = Math.max(segitiga, p.segitiga); panggil += renderer.info.render.calls / n; } else panggil -= renderer.info.render.calls / n;
    antre.push([aktif ? 0 : 1, q]);
    await new Promise((r) => setTimeout(r, 4));
    while (antre.length && gl.getQueryParameter(antre[0][1], gl.QUERY_RESULT_AVAILABLE)) { const [k, b] = antre.shift(); catat[k].push(gl.getQueryParameter(b, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(b); }
  }
  p.langkah = lama; sembunyi(p, true); renderer.info.autoReset = true;
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1], rata = (a) => { const b = a.sort((x, y) => x - y).slice(a.length * 0.1, a.length * 0.9); return b.reduce((x, y) => x + y, 0) / b.length; };
  return { dengan: +rata(catat[0]).toFixed(2), tanpa: +rata(catat[1]).toFixed(2), js: +med(js).toFixed(2), jsMin: +js[0].toFixed(2), segitiga, panggil: Math.round(panggil), rincian: Object.entries(p.rincian).slice(0, 9).map((q) => q.join(' ')).join(', ') };
};
window.__langkah = langkah;
if (!window.__rekam) renderer.setAnimationLoop(() => langkah(1 / 60));
window.__siap = true;

// ---------------------------------------------------------------- dunia contoh
function medanContoh() {
  const m = buatMedanUji(), garisDari = (f, n) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const lebar = (n, w) => new Array(n + 1).fill(w);
  m.jalur = [
    { id: 1, nama: 'Embun', tingkat: 'hijau', garis: garisDari((t) => [45 + 22 * Math.sin(t * 7), -455 + 440 * t], 90), lebar: lebar(90, 28) },
    { id: 3, nama: 'Arunika', tingkat: 'biru', garis: garisDari((t) => [-60 + 20 * Math.sin(t * 6), -620 + 600 * t], 120), lebar: lebar(120, 32) },
    { id: 6, nama: 'Punggung Naga', tingkat: 'merah', garis: garisDari((t) => [-200 + 25 * Math.sin(t * 5), -620 + 600 * t], 120), lebar: lebar(120, 26) },
    { id: 8, nama: 'Gelombang', tingkat: 'hitam', garis: garisDari((t) => [-245 + 15 * Math.sin(t * 5), -600 + 500 * t], 100), lebar: lebar(100, 22) },
    { id: 10, nama: 'Taman', tingkat: 'biru', garis: garisDari((t) => [150 + 6 * Math.sin(t * 5), -355 + 340 * t], 70), lebar: lebar(70, 24) },
  ];
  m.tepiGiling = (x, z) => Math.max(...m.jalur.flatMap((j) => j.garis.map(([a, b], i) => j.lebar[i] / 2 - Math.hypot(a - x, b - z))));
  m.rambu = [];
  for (const j of m.jalur) {
    let nomor = 0;
    for (let i = 4; i < j.garis.length - 4; i += 5) {
      const [x, z] = j.garis[i], [x2, z2] = j.garis[i + 1], l = Math.hypot(x2 - x, z2 - z), dx = (x2 - x) / l, dz = (z2 - z) / l, w = j.lebar[i] / 2 + 0.5;
      for (const [sisi, k] of [['kiri', -1], ['kanan', 1]]) m.rambu.push({ jenis: 'tiang', jalur: j.id, sisi, nomor: ++nomor, x: x - dz * w * k, z: z + dx * w * k, arah: Math.atan2(-dx, -dz) });
    }
    const [x, z] = j.garis[2];
    m.rambu.push({ jenis: 'papan', jalur: j.id, x: x - j.lebar[0] / 2 - 2, z, arah: Math.PI });
  }
  m.bangunan = [{ jenis: 'pondok', nama: 'Pondok Arunika', x: -40, z: 42, arah: 0.2 }, { jenis: 'gubuk', nama: 'Loket', x: 28, z: 26, arah: 0.6 }, { jenis: 'kafe', nama: 'Kafe Puncak', x: -110, z: -672, arah: 2.6 }, { jenis: 'chalet', nama: 'Chalet', x: 60, z: 70, arah: 0.5 }, { jenis: 'chalet', nama: 'Chalet', x: 96, z: 58, arah: 0.1 }, { jenis: 'chalet', nama: 'Chalet', x: -100, z: 74, arah: -0.4 }];
  m.taman = [{ jenis: 'rail', x: 146, z: -200, arah: Math.PI, panjang: 7, lebar: 0.12, tinggi: 0.45 }, { jenis: 'box', x: 152, z: -200, arah: Math.PI, panjang: 6, lebar: 0.6, tinggi: 0.35 }];
  return m;
}
function glslKisi(m) {
  const n = 1024, a = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = m.tinggi(-562 + i + 0.5, -862 + j + 0.5);
  const t = new THREE.DataTexture(a, n, n, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return { kode: `uniform highp sampler2D uKisi;
    float medanTinggi(vec2 p) { return texture(uKisi, (p + vec2(562.0, 862.0)) / 1024.0).r; }
    vec2 medanLereng(vec2 p) { return vec2(medanTinggi(p + vec2(1, 0)) - medanTinggi(p - vec2(1, 0)), medanTinggi(p + vec2(0, 1)) - medanTinggi(p - vec2(0, 1))) * 0.5; }`, uniforms: { uKisi: { value: t } } };
}
function jalaMedan(m) {
  const g = new THREE.PlaneGeometry(1000, 1000, 500, 500).rotateX(-Math.PI / 2).translate(-50, 0, -350), p = g.attributes.position, q = g.attributes.normal, v = [0, 1, 0];
  for (let i = 0; i < p.count; i++) { p.setY(i, m.tinggi(p.getX(i), p.getZ(i))); m.normal(p.getX(i), p.getZ(i), v); q.setXYZ(i, ...v); }
  g.computeBoundingSphere();
  const j = new THREE.Mesh(g, bahanSalju);
  j.receiveShadow = true;
  return j;
}

// Boneka penumpang: kapsul antar sendi, kaki dua ruas, ski mengikuti lift.dudukan().
function buatBoneka(nomor) {
  const g = new THREE.Group(), kain = (w) => new THREE.MeshStandardMaterial({ color: w, roughness: 0.8 });
  const jaket = kain([0xb3261e, 0x1f5f9e, 0xd9931f, 0x2f7d4b, 0x74347c, 0x30343a][nomor % 6]), celana = kain([0x20242c, 0x3a4452, 0x5a4a3a][nomor % 3]), gelap = kain(0x17181b), papan = kain([0xdfe3e6, 0xe0692a, 0x2a62a8][nomor % 3]);
  const ruas = {};
  const kapsul = (n, r, b) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, 1, 6, 12), b); m.castShadow = true; m.matrixAutoUpdate = false; g.add(m); ruas[n] = { m, r }; };
  kapsul('badan', 0.17, jaket);
  const kepala = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 14), gelap); kepala.castShadow = true; g.add(kepala);
  for (const s of ['L', 'R']) { kapsul(`paha${s}`, 0.085, celana); kapsul(`betis${s}`, 0.075, celana); kapsul(`lengan${s}`, 0.055, jaket); kapsul(`hasta${s}`, 0.05, jaket); }
  const ski = [-1, 1].map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 1.7), papan); m.castShadow = true; g.add(m); return m; });
  const atas = new THREE.Vector3(0, 1, 0), T = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), q0 = new THREE.Quaternion(), p0 = new THREE.Vector3();
  const dunia = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(q0).add(p0);
  const pasang = (n, a, b) => { const { m } = ruas[n]; D.subVectors(b, a); const l = D.length(); T.addVectors(a, b).multiplyScalar(0.5); Q.setFromUnitVectors(atas, D.divideScalar(l)); m.matrix.compose(T, Q, S.set(1, l, 1)); m.matrixWorldNeedsUpdate = true; };
  const lutut = (a, b, depan, l) => { const m = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), d = a.distanceTo(b) / 2; return m.addScaledVector(depan, Math.sqrt(Math.max(0, l * l - d * d))); };
  g.ikut = (o) => {
    p0.set(...o.pos); q0.set(...o.quat);
    const depan = new THREE.Vector3(0, 0, -1).applyQuaternion(q0), pinggul = o.duduk > 0 ? dunia(0, 0.88, 0).lerp(new THREE.Vector3(...o.bokong).addScaledVector(atas, 0.1), o.duduk) : dunia(0, 0.88, 0.04);
    const dada = pinggul.clone().addScaledVector(atas, 0.46).addScaledVector(depan, o.mode === 'tarik' ? -0.04 : 0.06 - 0.12 * o.duduk);
    pasang('badan', pinggul, dada); kepala.position.copy(dada).addScaledVector(atas, 0.33).addScaledVector(depan, 0.03);
    for (const [n, s] of [['L', -1], ['R', 1]]) {
      const samping = new THREE.Vector3(s, 0, 0).applyQuaternion(q0), kaki = dunia(s * 0.11, 0.1, 0.02), h = pinggul.clone().addScaledVector(samping, 0.09), k = lutut(h, kaki, depan, 0.44);
      pasang(`paha${n}`, h, k); pasang(`betis${n}`, k, kaki);
      const bahu = dada.clone().addScaledVector(samping, 0.2), tangan = o.tali && s < 0 === (o.kursi === 1) ? new THREE.Vector3(...o.tali).addScaledVector(atas, 0.45) : o.duduk > 0.5 ? k.clone().addScaledVector(atas, 0.14) : dunia(s * 0.3, 0.95, -0.28);
      const siku = lutut(bahu, tangan, new THREE.Vector3(0, -1, 0), 0.29);
      pasang(`lengan${n}`, bahu, siku); pasang(`hasta${n}`, siku, tangan);
    }
    ski.forEach((m, i) => { m.quaternion.set(...o.skiQuat); m.position.set(o.ski === 'kaki' ? (i - 0.5) * 0.22 : 0, o.ski === 'kaki' ? 0.01 : (i - 0.5) * 0.025, 0).applyQuaternion(m.quaternion).add(T.set(...o.skiPos)); });
  };
  scene.add(g);
  return g;
}

async function siapkanDunia() {
  const t0 = performance.now();
  if (par.has('kosong')) { medan.rambu = []; medan.bangunan = []; medan.taman = []; }
  const sistem = buatSistemLift(medan), t1 = performance.now();
  const properti = await buatProperti({ scene, renderer, medan, lift: sistem, mutu });
  console.warn(`lift ${(t1 - t0).toFixed(0)} ms, properti ${(performance.now() - t1).toFixed(0)} ms, data ${properti.data.length}`);
  window.__properti = properti; window.__sistem = sistem;
  const idLift = par.get('lift'), l = idLift && sistem.ambilLift(idLift), orang = new Map(), n = l ? angka('orang', l.jenis === 'gondola' ? 14 : 10) : 0;
  const x0 = 20, z0 = -40;
  let uji = null;
  const CONTOH = {
    gerbang: () => Array.from({ length: 6 }, (_, i) => ({ jenis: 'gerbang', x: x0 + (i % 2 ? 7 : -7), z: z0 - 60 + i * 22, arah: Math.PI, warna: i % 2 ? 'biru' : 'merah', luar: i % 2 ? -1 : 1, lebar: 6 })),
    slalom: () => Array.from({ length: 8 }, (_, i) => ({ jenis: 'slalom', x: x0 + (i % 2 ? 2 : -2), z: z0 + i * 9, arah: Math.PI, warna: i % 2 ? 'biru' : 'merah' })),
    gawang: () => [{ jenis: 'gawang', x: x0, z: z0, arah: Math.PI, lebar: 10, teks: 'FINIS' }],
    start: () => [{ jenis: 'gawang', x: x0, z: z0, arah: Math.PI, lebar: 6, teks: 'START', pondok: true, tinggi: 3.6 }],
    jaring: () => [{ jenis: 'jaring', garis: Array.from({ length: 16 }, (_, i) => [x0 - 15 + i * 2.5, z0 + 4 * Math.sin(i * 0.3)]), warna: par.get('warna') ?? 'oranye' }],
    pagarSalju: () => [{ jenis: 'pagarSalju', x: x0 - 10, z: z0, arah: 0, ruas: 9 }],
    papan: () => [{ jenis: 'papan', baris: [{ jalur: 1, panah: -1 }, { jalur: 6, panah: 0 }, { jalur: 8, panah: 1 }, { lift: 'kursi', panah: 1 }], x: x0, z: z0, arah: Math.PI }],
    peta: () => [{ jenis: 'peta', x: x0, z: z0, arah: Math.PI }],
    awas: () => ['pelan', 'palang', 'lain'].map((isi, i) => ({ jenis: 'awas', isi, x: x0 - 2 + i * 1.4, z: z0, arah: Math.PI })),
    rel: () => [{ jenis: 'rail', x: x0 - 2, z: z0, arah: Math.PI, panjang: 7, lebar: 0.12, tinggi: 0.45 }, { jenis: 'rail', x: x0, z: z0, arah: Math.PI, panjang: 7, lebar: 0.4, tinggi: 0.5 }, { jenis: 'box', x: x0 + 2, z: z0, arah: Math.PI, panjang: 6, lebar: 0.6, tinggi: 0.35 }],
  };
  if (par.has('benda')) uji = properti.pasang(CONTOH[par.get('benda')]());
  window.__uji = uji;
  const jarak = angka('jarak', 8), putar = angka('putar', 0.5), angguk = angka('angguk', 0.12), T = new THREE.Vector3();
  let masuk = 0;
  const catatan = window.__catatan = { naik: 0, turun: 0, lompat: 0 };
  const lalu = new Map();
  function satu(dt) {
    const m = l && sistem.mulutAntre(l.id);
    while (l && masuk < n && sistem.waktu > masuk * 1.4) { sistem.antre(l.id, masuk, { pos: [m.x + 2.4 * Math.sin(masuk * 2.3), 0, m.z + 2 * Math.cos(masuk * 1.7)], arah: l.arah }); orang.set(masuk, buatBoneka(masuk)); masuk++; }
    for (const e of sistem.langkah(dt)) { if (e.jenis === 'naik') catatan.naik++; if (e.jenis === 'turun') catatan.turun++; }
    for (const [id, b] of orang) {
      const o = sistem.dudukan(id, b.o ??= undefined);
      if (!o) { b.visible = false; continue; }
      b.o = o; b.ikut(o);
      const p = lalu.get(id);
      if (p && dt > 0) catatan.lompat = Math.max(catatan.lompat, Math.hypot(o.pos[0] - p[0], o.pos[1] - p[1], o.pos[2] - p[2]) / (dt * sistem.skala));
      lalu.set(id, [...o.pos]);
    }
  }
  for (let s = 0; s < angka('mulai', 0); s += 1 / 30) satu(1 / 30);
  return (dt) => {
    satu(dt);
    if (l) {
      const J = l.J, dekat = par.get('dekat') ?? 'bawah';
      const o = orang.get(angka('ikut', 0))?.o;
      if (dekat === 'penumpang' && o) {
        kamera.position.set(...o.bokong); kamera.position.y += 0.75; kamera.rotation.set(angka('tunduk', -0.1), o.arah + angka('toleh', 0), 0, 'YXZ');
      } else if (dekat === 'samping' && o) {
        T.set(...o.pos); T.y += angka('y', 1);
        kamera.position.set(T.x + Math.sin(putar) * jarak * Math.cos(angguk), T.y + Math.sin(angguk) * jarak, T.z + Math.cos(putar) * jarak * Math.cos(angguk)); kamera.lookAt(T);
      } else {
        const s = dekat === 'atas' ? l.L : dekat === 'jalan' ? angka('s', l.L * 0.4) : 0, a = l.arah + putar;
        T.set(l.x(s, 0), dekat === 'jalan' ? l.tinggiKabel(s) - 2 : (s ? l.yAtas : l.yBawah) - J.hS + angka('y', 2.4), l.z(s, 0));
        kamera.position.set(T.x + Math.sin(a) * jarak * Math.cos(angguk), T.y + Math.sin(angguk) * jarak, T.z + Math.cos(a) * jarak * Math.cos(angguk));
        kamera.position.y = Math.max(kamera.position.y, medan.tinggi(kamera.position.x, kamera.position.z) + 1.2);
        kamera.lookAt(T);
      }
    } else if (par.has('benda') && !par.has('pandang')) {
      // &senggol=detik: satu orang melaju 12 m/s menembus benda pertama pada detik itu.
      if (par.has('senggol') && dt > 0 && sistem.waktu >= angka('senggol', 0) && !window.__senggol) { const q = CONTOH[par.get('benda')]()[0]; window.__senggol = properti.senggol(q.x + 0.1, q.z - 1, q.x + 0.1, q.z + 1, 0, 12) ?? 'lewat'; }
      T.set(x0, medan.tinggi(x0, z0) + angka('y', 1.2), z0);
      kamera.position.set(T.x + Math.sin(putar) * jarak * Math.cos(angguk), T.y + Math.sin(angguk) * jarak, T.z + Math.cos(putar) * jarak * Math.cos(angguk));
      kamera.position.y = Math.max(kamera.position.y, medan.tinggi(kamera.position.x, kamera.position.z) + 0.8); kamera.lookAt(T);
    } else {
      const [x, y, z, arah, tunduk] = (par.get('pandang') ?? '10,3,60,0.2,0').split(',').map(Number);
      kamera.position.set(x, medan.tinggi(x, z) + y, z); kamera.rotation.set(tunduk, arah, 0, 'YXZ');
    }
    kamera.updateMatrixWorld();
    properti.tinggiLayar = innerHeight;
    properti.langkah(dt, kamera, cuaca.keadaan);
  };
}
