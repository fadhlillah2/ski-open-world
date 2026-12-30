// Halaman uji efek: pemain berbelok di lereng analitik dilihat dari kamera perekam.
// ?skenario=carving|selip|hockey|bubuk|jatuh|lompat  &cahaya=pagi|lawan|senja|mendung|salju  &mutu=tinggi|sedang|ringan
// &mode=ikut|pertama  &pasca=0 (tanpa pasca)  &mulai=detik  &benih=angka
import * as THREE from 'three';
import { pasangKabut, buatDerau, uniformBersama } from '../js/render/bersama.js';
import { buatCahaya } from '../js/render/cahaya.js';
import { buatCuaca } from '../js/render/cuaca.js';
import { muatLangit } from '../js/render/langit.js';
import { buatRenderMedan } from '../js/render/medan.js';
import { buatMutu } from '../js/render/mutu.js';
import { buatPasca } from '../js/render/pasca.js';
import { buatSalju } from '../js/efek/salju.js';
import { buatKamera } from '../js/kamera/ikut.js';
import { buatSki, MASUKAN_KOSONG } from '../js/fisika/ski.js';
import { buatPilot } from '../js/fisika/pilot.js';
import { buatGerak } from '../js/gerak/pose.js';
import { muatKarakter } from '../js/karakter/karakter.js';
import { jagaLengan } from '../js/kamera/perekam.js';

const q = new URLSearchParams(location.search);
const skenario = q.get('skenario') ?? 'carving', cahayaPilih = q.get('cahaya') ?? 'pagi', mode = q.get('mode') ?? 'ikut', mutuId = q.get('mutu') ?? 'tinggi';
const benih = Number(q.get('benih') ?? 7);
const kondisi = cahayaPilih === 'lawan' ? 'pagi' : cahayaPilih;
// Acak bersama ditetapkan supaya rekaman bisa diulang persis.
{ let s = benih * 7919 + 1; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Arah turun lereng (kompas): menghadap matahari untuk 'lawan', matahari di samping belakang untuk yang lain.
const AZ = { pagi: 262, lawan: 140, senja: 205, mendung: 200, salju: 200 }[cahayaPilih] * (Math.PI / 180);
const dx = Math.sin(AZ), dz = -Math.cos(AZ), MIRING = skenario === 'bubuk' ? 0.42 : 0.30, LEBAR = 46;
const angka = (v) => { const t = v.toFixed(8); return t.includes('.') ? t : `${t}.0`; };
const tinggi = (x, z) => {
  const s = x * dx + z * dz, w = x * -dz + z * dx, luar = Math.max(0, Math.abs(w) - LEBAR * 0.55);
  return -MIRING * s + 1.5 * Math.sin(s / 34) + 1.1 * Math.sin(w / 31 + s / 57) + 0.35 * Math.sin(s / 11 + w / 17) + 9 * Math.log(1 + (luar / 42) ** 2) + 60 * Math.sin(w / 310) ** 2 * Math.min(luar / 160, 1);
};
const garis = [];
const samping = skenario === 'bubuk' ? 46 : 0;
for (let s = -700; s <= 900; s += 8) garis.push([dx * s - dz * (samping + 7 * Math.sin(s / 60)), dz * s + dx * (samping + 7 * Math.sin(s / 60))]);
const ARAH = Math.atan2(dx, dz); // giling searah turun
const giling = (x, z) => { const w = Math.abs(x * -dz + z * dx); return 1 - THREE.MathUtils.smoothstep(w, LEBAR / 2 - 1.5, LEBAR / 2 + 1); };
const medan = {
  tinggi,
  normal(x, z, o) {
    const e = 0.25, a = tinggi(x - e, z) - tinggi(x + e, z), b = tinggi(x, z - e) - tinggi(x, z + e), l = Math.hypot(a, 2 * e, b);
    o[0] = a / l; o[1] = (2 * e) / l; o[2] = b / l;
    return o;
  },
  permukaan(x, z, o) { const g = giling(x, z); return Object.assign(o, { giling: g, bubuk: 1 - g, gundukan: 0, es: 0, batu: 0, hutan: 0, arahGiling: ARAH, jalur: g > 0.5 ? 1 : 0 }); },
  jalur: [{ id: 1, nama: 'Uji', tingkat: 'biru', garis: [[-dx * 700, -dz * 700], [dx * 900, dz * 900]], lebar: [LEBAR, LEBAR], panjang: 1600 }],
  lift: [], taman: [], pohon: [],
};
const glsl = {
  uniforms: {},
  kode: `
  float medanTinggi(vec2 p) {
    float s = dot(p, vec2(${angka(dx)}, ${angka(dz)})), w = dot(p, vec2(${angka(-dz)}, ${angka(dx)})), l = max(0.0, abs(w) - ${angka(LEBAR * 0.55)}), k = sin(w / 310.0);
    return ${angka(-MIRING)} * s + 1.5 * sin(s / 34.0) + 1.1 * sin(w / 31.0 + s / 57.0) + 0.35 * sin(s / 11.0 + w / 17.0) + 9.0 * log(1.0 + (l / 42.0) * (l / 42.0)) + 60.0 * k * k * min(l / 160.0, 1.0);
  }
  vec2 medanLereng(vec2 p) { return vec2(medanTinggi(p + vec2(0.25, 0)) - medanTinggi(p - vec2(0.25, 0)), medanTinggi(p + vec2(0, 0.25)) - medanTinggi(p - vec2(0, 0.25))) * 2.0; }
  void medanBahan(vec2 p, out vec4 a, out vec4 b) {
    float g = 1.0 - smoothstep(${angka(LEBAR / 2 - 1.5)}, ${angka(LEBAR / 2 + 1)}, abs(dot(p, vec2(${angka(-dz)}, ${angka(dx)}))));
    a = vec4(g, 1.0 - g, 0.0, 0.0); b = vec4(0.0);
  }
  vec2 medanGiling(vec2 p) { return vec2(${angka(ARAH)}, 1.0); }`,
};

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: q.get('balik') === '1' });
renderer.setPixelRatio(1);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
pasangKabut(scene);
const kamera = new THREE.PerspectiveCamera(58, 1, 0.12, 30000);
const mutu = buatMutu(mutuId);
buatDerau(renderer);
const langit = await muatLangit({ renderer, scene, mutu });
const cahaya = buatCahaya({ renderer, scene, medan, glsl, mutu });
const cuaca = buatCuaca({ langit, cahaya, awal: kondisi });
const pasca = buatPasca({ renderer, mutu: mutuId });
if (q.has('skala')) pasca.atur.skala = Number(q.get('skala'));
const salju = buatSalju({ renderer, medan, uniformPasca: pasca.uniform, mutu: mutuId });
scene.add(salju.pita);
const renderMedan = buatRenderMedan({ renderer, scene, medan, glsl, mutu, jejak: salju.jejak });

const karakter = await muatKarakter({ renderer }), orang = karakter.buat({ warna: 'kuning' }), teman = karakter.buat({ warna: 'biruLaut' });
teman.aturPerekam(mode !== 'bebas');
scene.add(orang.objek, teman.objek);
const ski = buatSki({ medan }), gerak = buatGerak(), gerakTeman = buatGerak();
const pilot = buatPilot({ garis, lebar: skenario === 'bubuk' ? 18 : 34, gaya: { kecepatan: { carving: 15, selip: 10, hockey: 14, bubuk: 12 }[skenario] ?? 13, jenis: skenario === 'selip' ? 'pendek' : skenario === 'bubuk' ? 'pendek' : 'panjang', kemahiran: skenario === 'selip' ? 0.62 : 0.95, benih } });
const kam = buatKamera({ medan, benih });
const awal = [dx * -420 - dz * samping, dz * -420 + dx * samping];
ski.taruh(awal[0], awal[1], Math.atan2(-dx, -dz), skenario === 'bubuk' ? 9 : 11);
pasca.tandai(orang.objek, () => ski.keadaan.com);
pasca.tandai(teman.objek, () => kam.perekam?.com ?? ski.keadaan.com, { perekam: true });

let waktu = 0;
const cuacaSalju = { salju: 0, angin: [0, 0, 0], kristal: 0, tertiup: 0 };
function masukan(dt) {
  const m = { ...MASUKAN_KOSONG, ...pilot.langkah(dt, ski.keadaan) }, t = waktu;
  if (skenario === 'hockey') { const f = t % 8; if (f > 3.2 && f < 6.2) { m.rem = 1; m.belok = Math.floor(t / 8) % 2 ? 0.5 : -0.5; m.dorong = 0; } else if (f >= 6.2) m.rem = 0; }
  if (skenario === 'lompat') { const f = t % 4; m.lompat = f > 1.6 && f < 1.95; if (f > 1.5 && f < 3) m.belok *= 0.2; }
  if (skenario === 'jatuh' && t > 3 && t - dt <= 3) ski.jatuhkan('uji');
  return m;
}
function simulasi(dt) {
  waktu += dt;
  const k = ski.langkah(dt, masukan(dt));
  const pose = gerak.langkah(dt, k, pilot.masukan, medan);
  orang.terapkan(pose, dt);
  salju.tulis('pemain', k, { pose, dt });
  kam.langkah(dt, k, { mode });
  teman.objek.visible = !!kam.perekam;
  if (kam.perekam) {
    const p = gerakTeman.langkah(dt, kam.perekam, kam.masukan, medan);
    teman.terapkan(p, dt);
    salju.tulis('perekam', kam.perekam, { pose: p, dt });
  }
  kam.terapkan(kamera);
  kamera.updateMatrixWorld();
  if (kam.perekam) jagaLengan(teman, kamera);
  karakter.waktu(waktu);
  cuaca.perbarui(dt);
  const c = cuaca.keadaan;
  cuacaSalju.salju = c.saljuTurun; cuacaSalju.angin[0] = c.angin.x; cuacaSalju.angin[2] = c.angin.z;
  cuacaSalju.kristal = kondisi === 'pagi' ? 0.5 : 0; cuacaSalju.tertiup = kondisi === 'salju' ? 0.6 : 0;
  salju.langkah(dt, kamera, cuacaSalju);
}

// ---- pengukur waktu GPU per bagian ----
const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
const antre = [], sampel = {};
let berjalan = null;
function tutup() { if (berjalan) { gl.endQuery(ext.TIME_ELAPSED_EXT); antre.push(berjalan); berjalan = null; } }
function catat(nama) {
  if (!ext || !window.__ukur) return;
  tutup();
  if (nama) { const o = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, o); berjalan = [nama, o]; }
}
function panen() {
  while (antre.length && gl.getQueryParameter(antre[0][1], gl.QUERY_RESULT_AVAILABLE)) {
    const [nama, o] = antre.shift();
    (sampel[nama] ??= []).push(gl.getQueryParameter(o, gl.QUERY_RESULT) / 1e6);
    gl.deleteQuery(o);
  }
}
pasca.ukur = catat;
window.__hasilUkur = () => { panen(); return Object.fromEntries(Object.entries(sampel).map(([k, v]) => { const s = [...v].sort((a, b) => a - b); return [k, { n: s.length, p50: +s[s.length >> 1].toFixed(2), p90: +s[Math.floor(s.length * 0.9)].toFixed(2) }]; })); };

function gambar(dt) {
  const t0 = performance.now();
  catat('persiapan');
  cahaya.perbarui(kamera);
  langit.perbarui?.(kamera);
  renderMedan.perbarui(kamera);
  if (q.get('pasca') === '0') { catat('adegan'); renderer.setRenderTarget(null); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.3; renderer.render(scene, kamera); catat(null); }
  else {
    const c = cuaca.keadaan;
    pasca.gambar(scene, kamera, dt, { efek: salju.adegan, potong: kam.potong, matahari: uniformBersama.skiArahMatahari.value, terikMatahari: kondisi === 'pagi' || kondisi === 'senja' ? 1 : 0, lensa: c.saljuTurun, derau: { pagi: 0.7, senja: 1.3, mendung: 1, salju: 1.2 }[kondisi] });
  }
  if (window.__ukur) (sampel.cpu ??= []).push(performance.now() - t0);
  panen();
}
function langkah(dt) {
  const t0 = performance.now();
  // Fisika maju dalam langkah kecil seperti di game, gambar sekali.
  const n = Math.max(1, Math.round(dt * 60));
  for (let i = 0; i < n && dt > 0; i++) simulasi(dt / n);
  if (dt === 0) { kam.langkah(0, ski.keadaan); kam.terapkan(kamera); }
  if (window.__ukur) (sampel.simulasi ??= []).push(performance.now() - t0);
  gambar(dt);
}
function ukuran() {
  renderer.setSize(innerWidth, innerHeight, false);
  kamera.aspect = innerWidth / innerHeight; kamera.updateProjectionMatrix();
  karakter.layar(kamera.fov, innerHeight);
  pasca.ukuran(innerWidth, innerHeight);
}
addEventListener('resize', ukuran);
ukuran();
for (let i = 0; i < Number(q.get('mulai') ?? 2) * 60; i++) { simulasi(1 / 60); }
window.__uji = { renderer, scene, kamera, pasca, salju, ski, kam, cuaca, gambar, simulasi };
window.__langkah = langkah;
if (!window.__rekam) {
  let lalu;
  const info = document.getElementById('info');
  renderer.setAnimationLoop((kini) => {
    const dt = Math.min((kini - (lalu ?? kini)) / 1000, 0.05); lalu = kini;
    langkah(dt);
    info.textContent = `${skenario} ${cahayaPilih} ${(ski.keadaan.laju * 3.6).toFixed(0)} km/j  ${renderer.info.render.triangles} segitiga`;
  });
}
window.__siap = true;
