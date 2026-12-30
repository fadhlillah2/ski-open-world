import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { muatMedan } from '../public/js/dunia/medan.js';
import { JENIS, TINGGI_POHON, batangHutan } from '../public/js/dunia/tumbuhan.js';
import { buatRintangan } from '../public/js/inti/rintangan.js';
import { buatRintangan as rintanganOrang } from '../public/js/npc/rintangan.js';
import { buatSistemLift } from '../public/js/lift/lift.js';
import { buatBalap } from '../public/js/balap/balap.js';
import { GLSL_GUNDUK, GLSL_SILUET, buatHutan } from '../public/js/render/pohon.js';
import { buatBatu } from '../public/js/render/batu.js';
import { PRESET_MUTU } from '../public/js/render/mutu.js';

async function aset(nama) {
  const baca = (akhiran) => readFile(new URL(`../public/aset/${nama}/${nama}.${akhiran}`, import.meta.url));
  const b = await baca('bin');
  return { meta: JSON.parse(await baca('json')), bin: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), atlas: {}, impostor: {} };
}
const medan = await muatMedan(), asetPohon = await aset('pohon'), asetBatu = await aset('batu'), rintangan = buatRintangan(medan);
const hutan = await buatHutan({ scene: new THREE.Scene(), medan, aset: asetPohon }), batu = await buatBatu({ scene: new THREE.Scene(), medan, aset: asetBatu });
const tengah = (a) => a.sort((x, y) => x - y)[a.length >> 1] ?? 0;
const LUAR = 1e9, SENJA = [Math.sin(232 * Math.PI / 180) * 0.988, 0.156, -Math.cos(232 * Math.PI / 180) * 0.988];

function kameraDi(x, z, arah, naik = 1.8) {
  const k = new THREE.PerspectiveCamera(62, 16 / 9, 0.12, 12000);
  k.position.set(x, medan.tinggi(x, z) + naik, z);
  k.rotation.set(-0.1, arah, 0, 'YXZ');
  k.updateMatrixWorld();
  return k;
}
// Semua instance yang sedang digambar jala bernama itu, 8 angka per instance.
function* digambar({ grup }, pola) {
  for (const o of grup.children) {
    if (!pola.test(o.name) || !o.visible) continue;
    const { array: a } = o.geometry.attributes.iPos.data;
    for (let i = 0; i < o.geometry.instanceCount; i++) yield [o.name, a.subarray(i * 8, i * 8 + 8)];
  }
}

test('tabel tinggi pohon cocok dengan asetnya', () => {
  assert.deepEqual(asetPohon.meta.varian.map((v) => [v.nama, v.tinggi]), JENIS.map((n, i) => [n, TINGGI_POHON[i]]));
});

test('tiap batang pohon yang digambar padat selebar batangnya, pohon kecil dan semak bisa diterabas', () => {
  // Letak dan jari-jari batang tiap jenis dari jalanya: verteks berkulit batang (uv.x < 0,125) setinggi 0,6 sampai 1,3 m.
  const batang = asetPohon.meta.varian.map((v) => {
    const { verteks: [mulai, n] } = v.lod[0], f = new Float32Array(asetPohon.bin, mulai, n * 9), titik = [], pusat = v.nama === 'hutan' ? [[0, 0], [1.7, 0.7], [-1.2, -1.9]] : [[0, 0]];
    for (let i = 0; i < n; i++) if (f[i * 9 + 3] < 0.125 && f[i * 9 + 1] > 0.6 && f[i * 9 + 1] < 1.3) titik.push([f[i * 9], f[i * 9 + 2]]);
    return pusat.map(([x, z]) => ({ x, z, r: tengah(titik.map((p) => Math.hypot(p[0] - x, p[1] - z)).filter((d) => d < 0.6)) }));
  });
  let padat = 0, terabas = 0;
  for (const j of medan.jalur) for (const f of [0.2, 0.5, 0.8]) {
    const [x, z] = j.garis[Math.floor(f * j.garis.length)];
    hutan.perbarui(kameraDi(x, z, f * 9, 30), 0);
    for (const [, d] of digambar(hutan, /^pohon-(jauh|.*-lod\d)$/)) {
      const [px, , pz, s, sin, cos, , v] = d;
      for (const [i, b] of batang[v].entries()) {
        const bx = px + (cos * b.x + sin * b.z) * s, bz = pz + (cos * b.z - sin * b.x) * s, tinggi = TINGGI_POHON[v] * s * [1, 0.68, 0.43][i];
        const h = rintangan.terdekat(bx, bz, 0.02, (o) => o.jenis === 'pohon' && Math.hypot(o.x - bx, o.z - bz) < 0.02);
        if (tinggi > 2.1) { assert.ok(h && Math.abs(-h.jarak - b.r * s) < 0.08, `${JENIS[v]} batang ${i} di ${bx.toFixed(1)}, ${bz.toFixed(1)}: ${h?.jarak} terhadap ${(b.r * s).toFixed(2)}`); padat++; } else if (tinggi < 1.9) { assert.ok(!h, `${JENIS[v]} setinggi ${tinggi.toFixed(1)} m`); terabas++; }
      }
    }
  }
  assert.ok(padat > 20000 && terabas > 500, `${padat} batang, ${terabas} diterabas`);
});

test('batang rumpun dan pohon gundul digambar di letak tabrakannya setinggi badan, juga di pohon yang condong', () => {
  // Rumus GLSL yang digambar dijalankan apa adanya di sini.
  const mix = (a, b, t) => a + (b - a) * t, smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const kode = GLSL_SILUET.replace(/#define (\w+) (.*)/g, 'const $1 = $2;').replace(/float (\w+)\(([^)]*)\) \{/g, (_, n, a) => `function ${n}(${a.replace(/float |vec3 /g, '')}) {`).replaceAll('float ', 'const ');
  const { lebarBatang: lebar, condongRumpun, lengkungRumpun, condongGundul } = new Function('mix', 'smoothstep', 'sin', 'min', 'max', `${kode}; return { lebarBatang, condongRumpun, lengkungRumpun, condongGundul };`)(mix, smoothstep, Math.sin, Math.min, Math.max);
  const { data } = medan.hutan, f = (x) => x - Math.floor(x), geser = [];
  for (let o = 0; o < data.length; o += 8) {
    const jenis = JENIS[data[o + 7]], gundul = jenis === 'jangkung' || jenis === 'rampak', { tinggi: T, radius } = asetPohon.meta.varian[data[o + 7]];
    if (!gundul && jenis !== 'hutan') continue;
    const [x, y, z, s, , , acak] = data.subarray(o, o + 8), a = [17.31, 41.77, 93.13, 57.91].map((k) => f(acak * k)), b = [131.7, 211.3, 73.17, 37.7].map((k) => f(acak * k)); // ragam()
    const bentuk = { x: 0.82 + 0.5 * a[0] * a[0], y: a[3] * 6.283, z: 0.6 * b[3] }, kuat = 0.06 + 0.26 * b[1] * b[1] + (b[1] > 0.9 ? 0.3 : 0);
    const c = gundul ? condongGundul(a[1]) : condongRumpun(a[1]), l = gundul ? 0.11 * b[0] * b[0] : lengkungRumpun(b[0]), condong = [c * Math.cos(a[2] * 6.283), c * Math.sin(a[2] * 6.283)], lengkung = [l * Math.cos(a[2] * 11 + 2), l * Math.sin(a[2] * 11 + 2)];
    batangHutan({ data: data.subarray(o, o + 8) }, (bx, bz, r, tinggi) => {
      const dx = bx - x, dz = bz - z, d = Math.hypot(dx, dz);
      const sisi = d && (dx * Math.cos(b[2] * 6.283) + dz * Math.sin(b[2] * 6.283)) / d * kuat;
      for (const naik of gundul ? [0, 1] : [0, 1, 2]) {
        const h = medan.tinggi(bx, bz) + naik - y;
        if (h >= tinggi) continue;
        const hN = Math.min(1, Math.max(0, h / s / T)), k = gundul ? 0 : lebar(bentuk, hN / 1.01, sisi, d / s / radius / 1.03, h / s, s) - 1;
        geser.push(Math.hypot(...[dx, dz].map((q, i) => q * k + (condong[i] * hN + lengkung[i] * hN * hN) * T * s)) - r);
      }
    });
  }
  assert.ok(geser.length > 5000, `hanya ${geser.length} letak batang`);
  const lewat = geser.filter((g) => g > 0.1).length;
  assert.equal(lewat, 0, `${lewat} dari ${geser.length} letak bergeser, paling jauh ${Math.max(...geser).toFixed(2)} m di luar batangnya`);
});

test('salju tertimbun di satu sisi kaki pohon, tetapi paling tinggi 15 cm di tempat badan pemain berhenti', () => {
  // Rumus GLSL yang digambar dijalankan apa adanya di sini.
  const halus = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const isi = GLSL_GUNDUK.match(/float tinggiGunduk\(vec2 q, float jari, float batang, float acak, float arah\) \{([\s\S]*)\}/)[1].replaceAll('float ', 'const ');
  const rumus = new Function('q', 'jari', 'batang', 'acak', 'arah', 'length', 'atan', 'mix', 'smoothstep', 'fract', 'sin', 'cos', 'min', 'max', 'pow', isi);
  const tinggi = (x, y, jari, batang, acak) => rumus({ x, y }, jari, batang, acak, 1, (q) => Math.hypot(q.x, q.y), Math.atan2, (a, b, t) => a + (b - a) * t, halus, (a) => a - Math.floor(a), Math.sin, Math.cos, Math.min, Math.max, Math.pow);
  let n = 0, timbun = 0;
  for (const j of medan.jalur) for (const f of [0.2, 0.5, 0.8]) {
    const [x, z] = j.garis[Math.floor(f * j.garis.length)];
    for (let i = 0; i < 2; i++) hutan.perbarui(kameraDi(x, z, f * 9), 0); // disusun bersama bayangan, satu frame kemudian
    const { geometry: g } = hutan.grup.children.find((o) => o.name === 'gundukan-salju'), d = g.attributes.iPos.data.array;
    for (let i = 0; i < g.instanceCount; i++, n++) {
      const [px, , pz, jari, , , , acak, , , , kulit] = d.subarray(i * 12, i * 12 + 12), batang = -rintangan.terdekat(px, pz, 0.02, (o) => o.jenis === 'pohon' && Math.hypot(o.x - px, o.z - pz) < 0.02)?.jarak || 0;
      for (let a = 0; a < 6.28; a += 0.2) for (const jarak of [batang + 0.28, batang + 0.4, batang + 0.6]) {
        const h = tinggi(Math.sin(a) * jarak / jari, Math.cos(a) * jarak / jari, jari, kulit, acak);
        assert.ok(h <= 0.15, `${h.toFixed(2)} m, ${jarak.toFixed(2)} m dari pusat pohon di ${px.toFixed(0)}, ${pz.toFixed(0)}`);
      }
      timbun = Math.max(timbun, tinggi(Math.sin(1) * kulit / jari, Math.cos(1) * kulit / jari, jari, kulit, acak));
    }
  }
  assert.ok(n > 100, `${n} gundukan`);
  assert.ok(timbun > 0.3 && timbun < 0.7, `timbunan di kulit batang ${timbun.toFixed(2)} m`);
});

test('tebing batu padat tepat di muka yang tampak dan seluruh kakinya tertanam', () => {
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), menonjol = [], udara = [], muka = [];
  let tebing = 0;
  for (let i = 0; i < medan.batuan.jenis.length; i++) {
    const [x, y, z, s, ...putar] = medan.batuan.data.subarray(i * 8, i * 8 + 8), jenis = asetBatu.meta.varian[medan.batuan.jenis[i]];
    if (!jenis.tebing) continue;
    tebing++;
    q.set(...putar);
    const { verteks: [mulai, n], indeks: [awal, banyak] } = jenis.lod[0], f = new Float32Array(asetBatu.bin, mulai, n * 4), kaki = Array(11).fill(LUAR), titik = [], terlihat = [];
    for (let k = 0; k < n; k++) {
      v.fromArray(f, k * 4).multiplyScalar(s).applyQuaternion(q);
      const h = y + v.y - medan.tinggi(x + v.x, z + v.z), kolom = Math.min(10, Math.floor((f[k * 4] / jenis.radius + 1) * 5.5));
      kaki[kolom] = Math.min(kaki[kolom], h);
      titik.push([x + v.x, z + v.z, h]);
    }
    for (const h of kaki) assert.ok(h < 0.1, `tebing di ${x.toFixed(0)}, ${z.toFixed(0)} menggantung ${h.toFixed(2)} m`);
    // Muka jalanya dirapatkan sampai sekitar 0,2 m supaya jarak ke batu yang tampak tak terbaca lebih jauh daripada sebenarnya.
    const tri = new Uint16Array(asetBatu.bin, awal, banyak);
    for (let k = 0; k < banyak; k += 3) {
      const [a, b, c] = [titik[tri[k]], titik[tri[k + 1]], titik[tri[k + 2]]];
      if (Math.max(a[2], b[2], c[2]) < 0.1) continue;
      const m = Math.max(1, Math.ceil(Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1])) / 0.2));
      for (let g = 0; g <= m; g++) for (let i = 0; i <= m - g; i++) {
        const p = [0, 1, 2].map((e) => a[e] + (b[e] - a[e]) * g / m + (c[e] - a[e]) * i / m);
        if (p[2] > 0.1) terlihat.push(p);
      }
    }
    menonjol.push(Math.max(0, ...terlihat.filter((p) => p[2] < 1.6).map(([px, pz]) => rintangan.terdekat(px, pz, 6, (o) => o.jenis === 'batu')?.jarak ?? 6)));
    muka.push([x, z, terlihat]);
  }
  // Badan yang tertahan kotak tebing (sudutnya 0,2 m), dari sisi mana pun, berhenti di muka batu, bukan di udara.
  for (const [x, z] of muka) {
    const dekat = muka.filter((m) => Math.hypot(m[0] - x, m[1] - z) < 24).flatMap((m) => m[2]);
    let jauh = 0;
    for (let a = 0; a < 6.28; a += 0.15) {
      let r = 12, h;
      while (r > 0 && (h = rintangan.terdekat(x + Math.sin(a) * r, z + Math.cos(a) * r, 12, (o) => o.r === 0.2 && o.jenis === 'batu'))?.jarak > 0.29) r -= h.jarak - 0.28;
      if (!h || h.jarak < 0.2 || r <= 0) continue;
      const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (medan.tinggi(px, pz) - medan.tinggi(h.x, h.z) < h.tinggi) jauh = Math.max(jauh, Math.sqrt(dekat.reduce((m, p) => Math.min(m, (p[0] - px) ** 2 + (p[1] - pz) ** 2), Infinity)) - 0.28);
    }
    udara.push(jauh);
  }
  for (const a of [menonjol, udara]) a.sort((b, c) => b - c);
  assert.ok(tebing > 150, `${tebing} tebing`);
  assert.ok(menonjol.at(-1) < 0.4, `batu menonjol ${menonjol.at(-1).toFixed(2)} m di luar kotaknya`);
  assert.ok(udara[Math.floor(tebing * 0.95)] < 0.6 && udara.at(-1) < 1, `tertahan ${udara[Math.floor(tebing * 0.95)].toFixed(2)} m sebelum batunya, terjauh ${udara.at(-1).toFixed(2)}`);
});

test('batu lepas padat seukuran yang tampak bagi pemain dan orang lain; kerikil yang nyaris terkubur tidak menahan siapa pun', () => {
  const orang = rintanganOrang(medan, Object.assign([], buatSistemLift(medan))), v = new THREE.Vector3(), q = new THREE.Quaternion(), { data, jenis } = medan.batuan;
  const sel = new Map(), petak = (x, z) => `${Math.floor(x / 6)},${Math.floor(z / 6)}`, celah = [], menonjol = [];
  for (let i = 0; i < jenis.length; i++) { const k = petak(data[i * 8], data[i * 8 + 2]); sel.set(k, (sel.get(k) ?? 0) + 1); }
  let kerikil = 0, kecil = 0, besar = 0;
  for (let i = 0; i < jenis.length; i++) {
    const [x, y, z, s, ...putar] = data.subarray(i * 8, i * 8 + 8), { tebing, radius, lod } = asetBatu.meta.varian[jenis[i]], lebar = radius * s;
    let sekitar = 0; // hanya batu yang sendirian: tetangganya ikut menahan dan ikut tampak
    for (let a = -6; a <= 6; a += 6) for (let b = -6; b <= 6; b += 6) sekitar += sel.get(petak(x + a, z + b)) ?? 0;
    if (tebing || sekitar > 1 || (lebar > 0.7 && besar >= 400)) continue;
    q.set(...putar);
    const f = new Float32Array(asetBatu.bin, lod[0].verteks[0], lod[0].verteks[1] * 4), titik = [];
    for (let k = 0; k < f.length; k += 4) { v.fromArray(f, k).multiplyScalar(s).applyQuaternion(q); titik.push([x + v.x, z + v.z, y + v.y - medan.tinggi(x + v.x, z + v.z)]); }
    const puncak = Math.max(...titik.map((p) => p[2])), h = rintangan.terdekat(x, z, 0.1);
    if (puncak < 0.15) { kerikil++; assert.ok(!rintangan.terdekat(x, z, 0.1, (o) => o.x === x && o.z === z) && (orang.jarak(x, z, 0.1) === 0.1 || orang.x !== x), `kerikil ${puncak.toFixed(2)} m di ${x.toFixed(0)}, ${z.toFixed(0)} menahan`); }
    if (puncak < 0.3) continue;
    assert.ok(h?.jarak < 0 && orang.jarak(x, z, 0.1) < 0, `batu ${puncak.toFixed(2)} m di ${x.toFixed(0)}, ${z.toFixed(0)} tembus`);
    assert.ok(Math.abs(h.tinggi - puncak) < 0.15 + 0.3 * puncak, `batu setinggi ${puncak.toFixed(2)} m padat sampai ${h.tinggi.toFixed(2)}`);
    if (lebar < 0.7) { kecil++; continue; }
    besar++;
    const tampak = titik.filter((p) => p[2] > 0.1 && p[2] < 1.7);
    for (const [a, b] of tampak) menonjol.push(Math.max(0, rintangan.terdekat(a, b, 3)?.jarak ?? 3));
    // badan berjari-jari 0,28 m yang mendekat dari segala arah
    for (let a = 0; a < 6.28; a += 0.3) {
      let r = 4, k;
      while (r > 0 && (k = rintangan.terdekat(x + Math.sin(a) * r, z + Math.cos(a) * r, 9, (o) => o.jenis === 'batu'))?.jarak > 0.29) r -= k.jarak - 0.28;
      if (r > 0) celah.push(Math.sqrt(tampak.reduce((m, p) => Math.min(m, (p[0] - x - Math.sin(a) * r) ** 2 + (p[1] - z - Math.cos(a) * r) ** 2), LUAR)) - 0.28);
    }
  }
  for (const a of [celah, menonjol]) a.sort((b, c) => b - c);
  const p95 = (a) => a[Math.floor(a.length * 0.95)];
  assert.ok(kerikil > 150 && kecil > 300 && besar > 300, `${kerikil} kerikil, ${kecil} batu kecil, ${besar} batu besar`);
  assert.ok(p95(celah) < 0.3 && p95(menonjol) < 0.25, `celah ${p95(celah).toFixed(2)} m, menonjol ${p95(menonjol).toFixed(2)} m`);
});

test('pohon dan batu padat tak ada di jalur giling, garis jalur, garis balap, taman, dan lintasan lift', () => {
  const alam = (x, z, jarak, tempat) => { const h = rintangan.terdekat(x, z, jarak); assert.ok(!h, `${tempat}: ${h?.jenis} di ${h?.x.toFixed(0)}, ${h?.z.toFixed(0)}`); };
  const susuri = (garis, f) => { for (let i = 1; i < garis.length; i++) { const [a, b] = [garis[i - 1], garis[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2); for (let k = 0; k < n; k++) f(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); } };
  const { n, sel } = medan.data.permukaanA, { x0, z0 } = medan.data.dasar;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (medan.tepiGiling(x0 + i * sel, z0 + j * sel) > 0) alam(x0 + i * sel, z0 + j * sel, 1.5, 'giling');
  for (const j of medan.jalur) susuri(j.garis, (x, z) => alam(x, z, 7, j.nama));
  for (const f of medan.taman) alam(f.x, f.z, 15, f.nama);
  for (const l of medan.lift) susuri([[l.bawah.x, l.bawah.z], [l.atas.x, l.atas.z]], (x, z) => alam(x, z, 8, l.nama));
  const balap = buatBalap({ medan });
  for (const { id } of balap.daftar) { const { garis } = balap.lintasan(id); for (let i = 0; i < garis.n; i++) alam(garis.x[i], garis.z[i], 5, id); }
});

test('bayangan pohon di salju dekat kaki tetap ada ke mana pun kamera menoleh saat senja', async () => {
  const garis = medan.jalur.find((j) => j.nama === 'Embun').garis, [x, z] = garis[Math.floor(0.45 * (garis.length - 2))], datar = Math.hypot(SENJA[0], SENJA[2]);
  // Pohon yang bayangannya mencapai salju di sekitar kamera, sejauh apa pun pohonnya.
  const perlu = new Set(), { data } = medan.hutan;
  for (let o = 0; o < data.length; o += 8) {
    const dx = data[o] - x, dz = data[o + 2] - z, t = (dx * SENJA[0] + dz * SENJA[2]) / datar, samping = Math.abs(dx * SENJA[2] - dz * SENJA[0]) / datar;
    if (t > 60 && t < 220 && samping < 6 && data[o + 1] + 0.7 * TINGGI_POHON[data[o + 7]] * data[o + 3] - t * SENJA[1] / datar > medan.tinggi(x, z)) perlu.add(`${data[o]},${data[o + 2]}`);
  }
  assert.ok(perlu.size > 3, `${perlu.size} pohon`);
  for (const mutu of ['rendah', 'tinggi']) {
    const h = await buatHutan({ scene: new THREE.Scene(), medan, aset: asetPohon, mutu });
    for (let a = 0; a < 360; a += 30) {
      const kamera = kameraDi(x, z, a * Math.PI / 180);
      for (let i = 0; i < 2; i++) h.perbarui(kamera, 0, { matahari: SENJA }); // bayangan menyusul satu frame
      const ada = new Set(h.bayangan.flatMap((o) => Array.from({ length: o.userData.jumlah }, (_, i) => `${o.userData.buf.array[i * 8]},${o.userData.buf.array[i * 8 + 2]}`)));
      for (const p of perlu) assert.ok(ada.has(p), `${mutu}, arah ${a}: pohon ${p} tak menjatuhkan bayangan`);
    }
  }
});

test('pohon yang bayangannya terlihat ada di peta bayangan yang dibaca saljunya', async () => {
  const kanan = new THREE.Vector3(), atas = new THREE.Vector3(), basis = new THREE.Matrix4(), p = new THREE.Vector3(), maju = new THREE.Vector3(), layar = new THREE.Frustum();
  for (const [nama, preset] of [['rendah', 'ringan'], ['tinggi', 'tinggi']]) {
    const h = await buatHutan({ scene: new THREE.Scene(), medan, aset: asetPohon, mutu: nama }), { tingkatBayang } = PRESET_MUTU[preset], banyak = [0, 0, 0];
    for (const [azimut, elevasi] of [[128, 22], [232, 9]]) {
      const [a, e] = [azimut * Math.PI / 180, elevasi * Math.PI / 180], s = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)], landai = Math.tan(e);
      basis.lookAt(p.fromArray(s), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)); kanan.setFromMatrixColumn(basis, 0); atas.setFromMatrixColumn(basis, 1);
      for (const j of medan.jalur) for (const f of [0.3, 0.6, 0.8]) for (const putar of [0, 0.4, 1.6, 3.1, 4.7]) {
        const [x, z] = j.garis[Math.floor(f * (j.garis.length - 2))], kamera = kameraDi(x, z, Math.atan2(s[0], s[2]) + putar);
        for (let i = 0; i < 2; i++) h.perbarui(kamera, 0, { matahari: s });
        const ada = [[2, 4], [3, 5], [6]].map((k) => new Set(k.flatMap((i) => { const { buf, jumlah } = h.bayangan[i].userData; return Array.from({ length: jumlah }, (_, n) => buf.array[n * 8] * 8192 + buf.array[n * 8 + 2]); })));
        layar.setFromProjectionMatrix(basis.multiplyMatrices(kamera.projectionMatrix, kamera.matrixWorldInverse));
        kamera.getWorldDirection(maju); maju.y *= 0.5;
        const { data } = medan.hutan;
        for (let o = 0; o < data.length; o += 8 * 3) {
          if (Math.abs(data[o] - x) > 400 || Math.abs(data[o + 2] - z) > 400 || data[o + 7] === 7 || data[o + 7] === 8) continue;
          // Titik salju yang diteduhi tengah pohonnya, bila terlihat dari kamera.
          const y = data[o + 1] + 0.5 * TINGGI_POHON[data[o + 7]] * data[o + 3];
          let t = 0;
          while (t < 500 && y - t * landai > medan.tinggi(data[o] - s[0] / Math.cos(e) * t, data[o + 2] - s[2] / Math.cos(e) * t)) t += 1;
          p.set(data[o] - s[0] / Math.cos(e) * t, y - t * landai, data[o + 2] - s[2] / Math.cos(e) * t);
          if (t >= 500 || !layar.containsPoint(p)) continue;
          const k = tingkatBayang.findIndex((g) => [kanan, atas].every((sumbu) => Math.abs(p.dot(sumbu) - kamera.position.dot(sumbu) - g.maju * maju.dot(sumbu)) < 0.9 * g.jari));
          if (k < 0) continue;
          let terlihat = true;
          const dari = kamera.position, jauh = p.distanceTo(dari);
          for (let u = 3; u < jauh - 3 && terlihat; u += 2) terlihat = dari.y + (p.y + 0.2 - dari.y) * u / jauh > medan.tinggi(dari.x + (p.x - dari.x) * u / jauh, dari.z + (p.z - dari.z) * u / jauh);
          if (!terlihat) continue;
          banyak[k]++;
          assert.ok(ada[k].has(data[o] * 8192 + data[o + 2]), `${nama}, ${j.nama} ${f}, putar ${putar}: pohon ${data[o].toFixed(0)}, ${data[o + 2].toFixed(0)} tak ada di peta ${k}`);
        }
      }
    }
    assert.ok(banyak[1] > 500 && banyak[2] > 500, `${nama}: ${banyak}`);
  }
});
