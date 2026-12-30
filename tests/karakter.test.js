import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ShaderLib, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { muatMedan } from '../public/js/dunia/medan.js';
import { rompi } from '../public/js/inti/kawan.js';
import { buatPermainan } from '../public/js/inti/permainan.js';
import { muatKarakter } from '../public/js/karakter/karakter.js';
import { SETELAN, buatPalet, pakaianDari } from '../public/js/karakter/warna.js';

// Pemuat berkas diganti pembaca berkas: karakter lain-lainnya kode asli.
GLTFLoader.prototype.loadAsync = async function (url) { const b = await readFile(new URL(url)); return this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); };
KTX2Loader.prototype.detectSupport = function () { return this; };
KTX2Loader.prototype.loadAsync = async () => new Texture();
const K = await muatKarakter({ renderer: null }), medan = await muatMedan(), { info } = K;
const ix = Object.fromEntries(info.tulang.map((t, i) => [t, i]));

const sumber = (bahan) => { const s = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader }; bahan.onBeforeCompile(s); return s; };
const orang = K.buat(), { vertexShader: V, fragmentShader: F } = sumber(orang.bahan[0]);

// Semua gelombang kain di shader, dihitung sebagai JS: getar lipatan, dorongan dan angkatan ujung, dan gelombang badan.
const baris = (awal) => { const b = V.split('\n').find((x) => x.trim().startsWith(awal)); assert.ok(b, `baris shader: ${awal}`); return b.replace(/\/\/.*/, '').trim(); };
const gelombang = new Function('S', 'p', 'lepas', 'zona', `
  const { uWaktuK, uHanyut } = S, uAngin = { ...S.uAngin, xyz: S.uAngin }, angin = uAngin, _info = { x: zona }, vIkat = { ...p, xz: [p.x, p.z] }, q = p;
  const vec3 = (x, y, z) => ({ x, y, z }), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z, length = (a) => Math.hypot(...a), { sin, max, min } = Math, atan = Math.atan2, fract = (x) => x - Math.floor(x);
  const smoothstep = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const laju = min(uAngin.w, 32), kuat = smoothstep(2, 24, laju), o = [];
  let f = 0; ${baris('f += lepas * kuat')} o.push(f);
  { let ${baris('float r = max(length').slice(6)} let ${baris('float tepi =').slice(6)} o.push(tepi * (0.5 + 0.5 * g), ${baris('p += n * tepi').match(/p\.y \+= (.*);/)[1]}); }
  { let ${baris('float fase = dot(q').slice(6)} let ${baris('float fase2 =').slice(6)} let ${baris('float g = 0.0085').slice(6)} o.push(g); }
  return o;`);
const NAMA = ['getar lipatan', 'dorongan ujung', 'angkatan ujung', 'gelombang badan'];
const seragam = (kar) => ({ uWaktuK: kar.seragam.uWaktuK.value, uHanyut: kar.seragam.uHanyut?.value, uAngin: { ...kar.seragam.uAngin.value } });

// Pose diam yang dipindahkan sesuka uji.
const p0 = buatPermainan({ medan, orang: 0 });
p0.langkah(1 / 30);
const pose = structuredClone(p0.pemain.pose), geser = (d) => { for (const t of [pose.pinggul, pose.ski.ki.pos, pose.ski.ka.pos, pose.tongkat.ki.pos, pose.tongkat.ka.pos]) t[2] += d; };

test('kain berkibar sama tenangnya di menit pertama dan sesudah lama bermain', () => {
  const titik = [];
  for (let i = 0; i < 40; i++) titik.push({ x: 0.25 * Math.sin(i * 2.4), y: 0.85 + 0.012 * i, z: 0.17 * Math.cos(i * 2.4) });
  // Laju 8-14 m/s yang naik turun halus, 30 gambar per detik. Hasil: perubahan terbesar tiap gelombang antara dua gambar.
  const ukur = (mulai, detik) => {
    const kar = K.buat(), dt = 1 / 30, maks = [0, 0, 0, 0]; let lalu = null;
    for (let i = 0; i < detik * 30; i++) {
      const t = mulai + i * dt;
      geser(-(11 + 3 * Math.sin(t * 0.7)) * dt); K.waktu(t); kar.terapkan(pose, dt);
      if (i < 30) continue;
      const kini = titik.map((p) => gelombang(seragam(kar), p, 1, 0));
      if (lalu) kini.forEach((o, j) => o.forEach((x, n) => { maks[n] = Math.max(maks[n], Math.abs(x - lalu[j][n])); }));
      lalu = kini;
    }
    return maks;
  };
  const awal = ukur(0, 6);
  // 300 dan 990 detik: lama bermain; keduanya melewati lipatan waktu, dan 300 detik juga lipatan hanyutan angin.
  for (const [mulai, detik] of [[300, 300], [990, 20]]) ukur(mulai, detik).forEach((x, n) => assert.ok(x < awal[n] * 1.35, `${NAMA[n]} berubah ${x.toFixed(4)} per gambar mulai detik ${mulai}, ${awal[n].toFixed(4)} di awal`));
});

test('ujung jaket menyambung di garis depan', () => {
  const S = { uHanyut: 0, uAngin: { x: 0, y: 0, z: 1, w: 20 } };
  for (let t = 0; t < 6; t += 0.1) {
    const [a, b] = [1e-6, -1e-6].map((x) => gelombang({ ...S, uWaktuK: t, uHanyut: 20 * t }, { x, y: 0.9, z: -0.15 }, 1, 0));
    for (const n of [1, 2]) assert.ok(Math.abs(a[n] - b[n]) < 1e-4, `${NAMA[n]} bertakik ${(Math.abs(a[n] - b[n]) * 100).toFixed(1)} cm`);
  }
});

test('ujung celana berhenti di atas pengikat dan menutup batang sepatu', () => {
  const blok = V.slice(V.indexOf('// Ujung celana menyempit'), V.indexOf('p += n * uGemuk')).replace(/\/\/.*/g, '').replace(/\b(float|vec2) /g, 'let ');
  const bentuk = new Function('zona', 'v', 'SENDI_KAKI', `
    const _info = { x: zona }, vIkat = v, p = { xz: [v.x, v.z], y: v.y }, { sign } = Math, vec2 = (x, y) => [x, y], mix = (a, b, w) => a.map((x, i) => x + (b[i] - x) * (w[i] ?? w));
    const smoothstep = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
    ${blok} return p;`);
  const [x, , z] = info.sendi[ix.kaki_ka], sendi = [null, null, { x, z }], g = orang.objek.getObjectByProperty('isMesh', true).geometry;
  const pos = g.attributes.position, zona = g.attributes._info, titik = (z) => { const o = []; for (let i = 0; i < pos.count; i++) if (Math.round(zona.getX(i)) === z) { const v = { x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) }; o.push({ v, ...bentuk(z, v, sendi) }); } return o; };
  const tinggi = (z) => titik(z).map((p) => p.y).sort((a, b) => a - b);
  const celana = tinggi(info.bagian.indexOf('celana')), sepatu = tinggi(info.bagian.indexOf('sepatu'));
  assert.ok(celana[0] > 0.085, `celana turun sampai ${(celana[0] * 100).toFixed(1)} cm dari alas ski`);
  assert.ok(sepatu.at(-1) > celana[0] + 0.05, `batang sepatu ${(sepatu.at(-1) * 100).toFixed(1)} cm, celana mulai ${(celana[0] * 100).toFixed(1)} cm`);
  // Pipa selebar pahanya mengisi celah di antara kedua kaki: dari jauh orangnya tampak memakai karung.
  const pipa = titik(info.bagian.indexOf('celana')).filter((p) => p.v.x > 0 && p.v.y > 0.15 && p.v.y < 0.30).map((p) => p.xz[0]), lebar = Math.max(...pipa) - Math.min(...pipa);
  assert.ok(lebar < 0.15, `pipa celana di betis selebar ${(lebar * 100).toFixed(1)} cm`);
});

test('tiket lift menempel di kelim jaket dan ikut tulang yang sama', () => {
  const g = orang.objek.getObjectByProperty('isMesh', true).geometry, { position: pos, _info: zona, _tulang: ikat } = g.attributes, titik = [...Array(pos.count).keys()];
  const jaket = titik.filter((i) => zona.getX(i) === 0), tiket = titik.filter((i) => zona.getX(i) === 5 && zona.getY(i) === 3);
  assert.ok(tiket.length);
  for (const t of tiket) {
    const jarak = (j) => Math.hypot(pos.getX(j) - pos.getX(t), pos.getY(j) - pos.getY(t), pos.getZ(j) - pos.getZ(t)), j = jaket.reduce((a, b) => (jarak(b) < jarak(a) ? b : a));
    assert.ok(jarak(j) < 0.03, `tiket ${(jarak(j) * 100).toFixed(1)} cm dari jaket`);
    assert.equal(ikat.getX(t), ikat.getX(j));
  }
});

test('jaket diam di dalam kabin gondola yang melaju', () => {
  const kar = K.buat(), laju = (teduh) => { kar.aturTeduh(teduh); for (let i = 0; i < 60; i++) { geser(-6 / 30); kar.terapkan(pose, 1 / 30); } return kar.seragam.uAngin.value.w; };
  assert.ok(laju(1) > 5.9);
  assert.ok(laju(0.55) < 0.01, `angin ${laju(0.55).toFixed(1)} m/s di dalam kabin`);
});

test('titik tanpa normal tetap punya letak, dan tepi smoothstep berurutan', () => {
  const badan = V.slice(V.indexOf('void bentukPemain'), V.indexOf('p = q;'));
  assert.ok(!badan.includes('normalize('), 'normalize() atas normal yang bisa nol');
  for (const s of [V, F]) for (const [semua, a, b] of s.matchAll(/smoothstep\((-?[\d.]+), (-?[\d.]+),/g)) assert.ok(Number(a) < Number(b), semua);
});

test('ransel: tak ada di setelan pemain, dan jarang pada orang lain', () => {
  for (const [nama, { varian }] of Object.entries(SETELAN)) assert.ok(!varian.ransel, nama);
  const beransel = Array.from({ length: 2000 }, (_, i) => K.acak(i).varian.ransel).filter(Boolean).length;
  assert.ok(beransel <= 0.06 * 2000, `${beransel} dari 2000 orang`);
});

test('jaket: kebanyakan berpetak warna kedua yang kontras, sebagian polos, tak ada yang sejenuh warna layar', () => {
  const slot = (info.bagian.indexOf('kuncir') * 7 + 1) * 4, j = info.bagian.indexOf('jaket') * 28, terang = (p, i) => 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2];
  let infoTitik; orang.objek.traverse((m) => { infoTitik ??= m.geometry?.attributes._info; });
  for (let i = 0; i < infoTitik.count; i++) if (infoTitik.getX(i) === info.bagian.indexOf('kuncir')) assert.equal(infoTitik.getY(i), 0, 'slot petak dan logo dipakai segitiga kuncir');
  let berpetak = 0; const ramai = Array.from({ length: 400 }, (_, i) => buatPalet(K.acak(i).warna, info.bagian));
  for (const p of [...ramai, ...Object.values(SETELAN).map((s) => buatPalet(s.warna, info.bagian))]) assert.ok(Math.min(p[j], p[j + 1], p[j + 2]) >= 0.12 * Math.max(p[j], p[j + 1], p[j + 2]));
  for (const p of ramai) if (p[slot + 3] > 0) { const a = terang(p, j) + 0.01, b = terang(p, slot) + 0.01; if (Math.max(a / b, b / a) > 1.5) berpetak++; }
  const putih = buatPalet(pakaianDari({ jaket: '#e9ebea', celana: '#1e5aa8', helm: '#1c1f22' }), info.bagian);
  assert.ok(terang(putih, j) > 2.5 * terang(putih, slot), 'petak jaket putih larut ke badannya');
  assert.ok(berpetak > 0.45 * ramai.length && ramai.some((p) => p[slot + 3] === 0), `${berpetak} dari ${ramai.length} berpetak kontras`);
});

test('rompi murid sewarna kelasnya: petak jaket di bawahnya tidak ikut', () => {
  const slot = (info.bagian.indexOf('kuncir') * 7 + 1) * 4;
  for (let i = 0; i < 100; i++) assert.equal(buatPalet(rompi(0xf28c1e, K.acak(i).warna), info.bagian)[slot + 3], 0, `benih ${i}`);
});

test('batas antara kain dan logam tak selicin cermin', () => {
  const kasar = new Function('a', 'bg', `const bahan = { a }, { abs, max } = Math; return ${F.match(/float kasarK = (.*?);/)[1]};`);
  for (let b = 0; b < info.bagian.length; b++) if (info.bagian[b] !== 'kacamata') for (let a = -0.4; a <= 0.95; a += 0.01) assert.ok(kasar(a, b) > 0.299, `${info.bagian[b]}: ${kasar(a, b).toFixed(2)}`);
  const palet = buatPalet('merah', info.bagian), lensa = info.bagian.indexOf('kacamata');
  assert.ok(Math.abs(kasar(palet[(lensa * 7 + 5) * 4 + 3], lensa) - 0.06) < 1e-6);
});

test('kerumunan: palet dihitung sekali per orang dan orangnya di tempat posenya', () => {
  const ker = K.buatKerumunan(3), { uDataPalet, uDataTulang } = sumber(ker.bahan).uniforms;
  let baca = 0;
  const { warna } = K.acak(3), catat = new Proxy(warna, { get(o, k) { baca++; return o[k]; } });
  ker.warnai(0, catat); baca = 0; ker.warnai(2, catat); ker.warnai(1, 'pelatih');
  assert.equal(baca, 0);
  const n = info.bagian.length * 28, isi = uDataPalet.value.image.data;
  assert.deepEqual(isi.slice(2 * n), buatPalet(warna, info.bagian));
  assert.deepEqual(isi.slice(n, 2 * n), buatPalet('pelatih', info.bagian));
  ker.pasang(1, pose); ker.pasang(2, pose);
  ker.geser(1, 1, 2, 3);
  // ASAL di shader: texel sesudah tulang dan tekuk.
  const { data, width } = uDataTulang.value.image, asal = (i) => [...data.slice((i * width + info.tulang.length * 3 + Math.ceil(info.tulang.length / 4)) * 4)].slice(0, 3);
  pose.pinggul.forEach((x, c) => { assert.ok(Math.abs(asal(2)[c] - x) < 0.05); assert.ok(Math.abs(asal(1)[c] - asal(2)[c] - (c + 1)) < 1e-3); });
});

test('orang kecil berdiri di lantai gondola, skinya tetap di rak', () => {
  const p = buatPermainan({ medan, orang: 0 }), kar = [1, 0.9, 0.7].map((tinggi) => K.buat({ postur: { tinggi } }));
  const l = medan.lift.find((x) => x.jenis === 'gondola'), m = p.lift.mulutAntre(l.id), L = p.lift.ambilLift(l.id);
  p.taruh(m.x, m.z, m.arah, 1);
  for (let i = 0; i < 15; i++) p.langkah(1 / 30);
  assert.ok(p.antre(l.id));
  const titik = (k, tulang, x, y, z) => { const b = k.seragam.uTulang.value, o = ix[tulang] * 12, P = k.objek.position; return [P.x, P.y, P.z].map((v, r) => v + b[o + r * 4] * x + b[o + r * 4 + 1] * y + b[o + r * 4 + 2] * z + b[o + r * 4 + 3]); };
  const jarak = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), fase = new Set();
  let lalu = null;
  for (let i = 0; i < 30 * 600 && p.faseLift; i++) {
    p.percepat = p.faseLift === 'menumpang' && p.lift.wahana(L, p.lift.dudukan('pemain').wahana).tau < L.tau.turun - 15; // tengah perjalanan dipercepat
    p.langkah(1 / 30);
    if (!p.faseLift) break;
    fase.add(p.faseLift);
    const u = kar.map((k) => {
      k.terapkan(p.pemain.pose, 1 / 30);
      const t = ['ka', 'ki'].map((s, j) => titik(k, `kaki_${s}`, j ? -0.105 : 0.105, 0, 0));
      return { telapak: t[0].map((x, c) => (x + t[1][c]) / 2), rendah: Math.min(t[0][1], t[1][1]), ekor: titik(k, 'ski_ka', 0, 0, 0.79) };
    });
    for (const n of [1, 2]) {
      assert.ok(Math.abs(u[n].rendah - u[0].rendah) < 0.03 && jarak(u[n].telapak, u[0].telapak) < 0.03, `${p.faseLift}: telapak skala ${[1, 0.9, 0.7][n]} ${(100 * (u[n].rendah - u[0].rendah)).toFixed(0)} cm di atas lantai, bergeser ${(100 * jarak(u[n].telapak, u[0].telapak)).toFixed(0)} cm`);
      if (p.faseLift === 'menumpang') assert.ok(jarak(u[n].ekor, u[0].ekor) < 0.01, `ski ${(100 * jarak(u[n].ekor, u[0].ekor)).toFixed(0)} cm dari rak`);
      // Ski pindah dari kaki ke tangan ke rak tanpa meloncat melebihi yang berbadan biasa.
      if (lalu) { const [a, b] = [jarak(u[n].ekor, lalu[n].ekor), jarak(u[0].ekor, lalu[0].ekor)]; assert.ok(a < b + 0.06, `${p.faseLift}: ekor ski melompat ${a.toFixed(2)} m`); }
    }
    lalu = p.percepat ? null : u;
  }
  assert.ok(fase.has('menumpang') && fase.has('naik') && fase.has('pasang') && !p.faseLift, [...fase].join());
});
