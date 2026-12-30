// Halaman uji gerak: tubuh kapsul di lereng analitik bertekstur kisi.
// ?skenario=... &pandang=belakang|samping|depan|tiga &km=0..1 &v=m/s &derajat=.. &mulai=detik &benih=n
import * as THREE from 'three';
import { buatSki } from '../js/fisika/ski.js';
import { buatPilot } from '../js/fisika/pilot.js';
import { buatGerak } from '../js/gerak/pose.js';
import { TULANG, IDX, INDUK, KANONIK } from '../js/gerak/rangka.js';

const RAD = Math.PI / 180;
const m0 = () => ({ belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null });

// ---- medan analitik ----
export function medanUji(jenis = 'rata', derajat = 16) {
  const k = Math.tan(derajat * RAD);
  const tanah = { giling: 1, bubuk: 0, gundukan: 0, es: 0 };
  let tinggi = (x, z) => z * k + 0.9 * Math.sin(z / 21) + 0.35 * Math.sin(x / 9 + z / 13);
  let taman = [];
  if (jenis === 'mogul') {
    tanah.giling = 0; tanah.gundukan = 1;
    tinggi = (x, z) => {
      const m = Math.min(1, Math.max(0, (-z - 12) / 8));
      return z * k + m * 0.36 * (Math.cos(x * 2 * Math.PI / 4.4 + Math.sin(z * 0.4) * 0.5) * Math.cos(z * 2 * Math.PI / 7.4 + Math.cos(x * 0.31) * 0.5));
    };
  } else if (jenis === 'kicker') {
    tinggi = (x, z) => {
      const s = -z, dasar = z * k;
      if (s > 40 && s < 52) return dasar + 1.9 * ((s - 40) / 12) ** 2;
      if (s >= 52 && s < 52.35) return dasar + 1.9 * (1 - (s - 52) / 0.35);
      if (s > 62 && s < 100) return dasar - 2.6 * Math.sin(Math.PI * (s - 62) / 76) ** 2 * 1;
      return s >= 100 ? dasar - 2.6 : dasar;
    };
  } else if (jenis === 'gelombang') {
    tinggi = (x, z) => z * k + 0.75 * Math.sin(z / 3.4) * Math.min(1, Math.max(0, (-z - 10) / 10));
  } else if (jenis === 'rail') {
    taman = [{ jenis: 'rail', id: 'r1', x: 0, z: -34, arah: 0, panjang: 12, lebar: 0.12, tinggi: 0.45 }];
  } else if (jenis === 'bubuk') { tanah.giling = 0; tanah.bubuk = 1; }
  return { tinggi, permukaan: (x, z, o) => Object.assign(o, { es: 0, batu: 0, hutan: 0, bubuk: 0, gundukan: 0 }, tanah), taman, jenis };
}

const garisUji = () => {
  const g = [];
  for (let i = 0; i <= 300; i++) g.push([26 * Math.sin(i * 4 / 120), -i * 4]);
  return g;
};
const lurus = () => { const g = []; for (let i = 0; i <= 300; i++) g.push([0, -i * 4]); return g; };
const pilot = (gaya, garis = garisUji(), lebar = 22) => (o) => {
  const p = buatPilot({ garis, lebar, gaya: { kemahiran: o.km, benih: o.benih, ...gaya, ...(o.v ? { kecepatan: o.v } : {}) } });
  return (t, dt, k) => p.langkah(dt, k);
};
const naskah = (f) => () => (t, dt, k) => { const m = m0(); f(m, t, k); return m; };

// Tiap skenario: medan, kemiringan, laju awal, dan pembuat fungsi masukan (t, dt, keadaan).
export const SKENARIO = {
  panjang: { v0: 11, masuk: pilot({ jenis: 'panjang', kecepatan: 14 }) },
  pendek: { v0: 8, derajat: 18, masuk: pilot({ jenis: 'pendek', kecepatan: 10, ritme: 0.75 }, lurus(), 14) },
  campur: { v0: 10, masuk: pilot({ jenis: 'campur', kecepatan: 13 }) },
  pemula: { v0: 3, derajat: 9, km: 0.15, masuk: pilot({ jenis: 'panjang', kecepatan: 4.5 }) },
  menengah: { v0: 6, derajat: 14, km: 0.5, masuk: pilot({ jenis: 'sedang', kecepatan: 9 }) },
  mogul: { medan: 'mogul', derajat: 20, v0: 4, masuk: pilot({ jenis: 'pendek', kecepatan: 6, ritme: 0.7 }, lurus(), 8) },
  bubuk: { medan: 'bubuk', derajat: 21, v0: 8, masuk: pilot({ jenis: 'pendek', kecepatan: 11, ritme: 0.4 }, lurus(), 16) },
  jongkok: { v0: 15, masuk: naskah((m, t) => { m.tekuk = t > 0.6 && t < 5 ? 1 : 0; m.belok = t > 2.4 && t < 3.6 ? 0.3 : 0; }) },
  rem: { v0: 13, masuk: naskah((m, t) => { m.rem = t > 1 ? 1 : 0; }) },
  bajak: { v0: 4, derajat: 9, km: 0.15, masuk: naskah((m, t) => { m.rem = t > 1 ? 0.7 : 0; m.belok = t > 2.5 && t < 4.5 ? 0.7 : t > 4.5 && t < 7 ? -0.7 : 0; }) },
  lompat: { v0: 10, masuk: naskah((m, t) => { m.lompat = t > 0.8 && t < 1.2; }) },
  kicker: { medan: 'kicker', derajat: 14, v0: 11, masuk: naskah((m, t, k) => { m.lompat = k.pos[2] < -44 && k.pos[2] > -50.5; }) },
  putar: { medan: 'kicker', derajat: 14, v0: 12, masuk: naskah((m, t, k) => { m.lompat = k.pos[2] < -44 && k.pos[2] > -50.5; m.putar = k.pos[2] < -47 && (!k.udara || k.udara.putar < 5.3) ? 1 : 0; }) },
  salto: { medan: 'kicker', derajat: 14, v0: 12.5, masuk: naskah((m, t, k) => { m.lompat = k.pos[2] < -44 && k.pos[2] > -50.5; m.salto = k.pos[2] < -47 && (!k.udara || Math.abs(k.udara.salto) < 4.9) ? -1 : 0; }) },
  grab: { medan: 'kicker', derajat: 14, v0: 12, masuk: (o) => (t, dt, k) => { const m = m0(); m.lompat = k.pos[2] < -44 && k.pos[2] > -50.5; m.grab = k.diUdara ? o.grab || 'safety' : null; return m; } },
  jatuh: { v0: 12, masuk: naskah(() => {}), saat: (t, ski) => { if (t > 1 && !saatJatuh.has(ski)) { saatJatuh.add(ski); ski.jatuhkan('uji'); } } },
  selip: { v0: 12, masuk: naskah((m, t) => { m.belok = t > 0.3 ? 1 : 0; }), saat: (t, ski) => { if (t > 1.2 && !saatJatuh.has(ski)) { saatJatuh.add(ski); ski.jatuhkan('tepi lepas'); } } },
  dorong: { v0: 0, derajat: 0.5, medan: 'datar', masuk: naskah((m, t) => { m.dorong = t > 0.8 ? 1 : 0; }) },
  daki: { v0: 0, derajat: -6, medan: 'datar', masuk: naskah((m, t) => { m.dorong = t > 0.8 ? 1 : 0; }) },
  diam: { v0: 0, derajat: 10, arah: 90 * RAD, masuk: naskah(() => {}) },
  duduk: { v0: 0, derajat: 14, arah: 90 * RAD, masuk: naskah(() => {}), mode: (t) => (t > 1 && t < 6 ? 'duduk' : null) },
  rail: { medan: 'rail', derajat: 10, v0: 8, masuk: naskah((m, t, k) => { m.lompat = k.pos[2] < -26 && k.pos[2] > -30.5; m.putar = k.menumpang && k.menumpang.s < 4.5 ? 1 : 0; }) },
  gelombang: { medan: 'gelombang', derajat: 12, v0: 10, masuk: naskah(() => {}) },
  kursi: { v0: 0, derajat: 0, medan: 'datar', masuk: naskah(() => {}), saat: (t, ski) => liftKursi(t, ski) },
  gondola: { v0: 0, derajat: 0, medan: 'datar', masuk: naskah(() => {}), saat: (t, ski) => { if (!ski.keadaan.menumpang) ski.tumpangi({ jenis: 'gondola', pos: [0, 0.02, 0], arah: 0 }); } },
  tarik: { v0: 0, derajat: -9, masuk: naskah(() => {}), saat: (t, ski, medan) => { const d = ski.keadaan.menumpang || ski.tumpangi({ jenis: 'tarik', pos: [0, 0, 0], arah: 0, sisi: 1 }); d.pos[2] = -t * 2.4; d.pos[1] = medan.tinggi(0, d.pos[2]); } },
  lurus: { v0: 8, masuk: naskah(() => {}) },
  kiri_kanan: { v0: 11, masuk: naskah((m, t) => { m.belok = t < 0.6 ? 0 : Math.floor((t - 0.6) / 1.7) % 2 ? -1 : 1; }) },
  manual: { v0: 6, masuk: () => (t, dt) => bacaTombol(dt) },
};
const saatJatuh = new WeakSet();
function liftKursi(t, ski) {
  const d = ski.keadaan.menumpang || ski.tumpangi({ jenis: 'kursi', pos: [0, 0, 0], arah: 0, fase: 'tunggu', kemajuan: 0, sisi: 1 });
  if (t < 1.5) { d.fase = 'tunggu'; d.pos[2] = 0; } else if (t < 2.5) { d.fase = 'masuk'; d.kemajuan = t - 1.5; d.pos[2] = -(t - 1.5) * 1.2; } else if (t < 6) {
    d.fase = 'duduk'; d.ujungTurun = Math.min(1, t - 2.5); d.pos[2] = -1.2 - (t - 2.5) * 2; d.pos[1] = Math.min(1.5, (t - 2.5) * 0.7);
  } else if (t < 7.2) { d.fase = 'turun'; d.kemajuan = (t - 6) / 1.2; d.ujungTurun = 0; d.pos[1] = 1.5 * (1 - Math.min(1, (t - 6) * 2)); d.pos[2] = -8.2 - (t - 6) * 2; }
}

const tombol = new Set();
const manual = m0();
function bacaTombol(dt) {
  const x = (tombol.has('ArrowRight') ? 1 : 0) - (tombol.has('ArrowLeft') ? 1 : 0);
  manual.belok = x;
  manual.rem = tombol.has('ArrowDown') ? 1 : 0;
  manual.tekuk = tombol.has('ArrowUp') ? 1 : 0;
  manual.dorong = tombol.has('KeyW') ? 1 : 0;
  manual.lompat = tombol.has('Space');
  manual.putar = (tombol.has('KeyD') ? 1 : 0) - (tombol.has('KeyA') ? 1 : 0);
  manual.salto = (tombol.has('KeyE') ? 1 : 0) - (tombol.has('KeyQ') ? 1 : 0);
  manual.grab = tombol.has('KeyG') ? 'safety' : null;
  return manual;
}

export function buatSkenario(nama, o = {}) {
  const d = SKENARIO[nama] || SKENARIO.campur;
  o = { benih: 1, ...o, km: o.km ?? d.km ?? 0.92 };
  const medan = medanUji(d.medan || 'rata', o.derajat ?? d.derajat ?? 16);
  if (d.medan === 'datar') medan.tinggi = (x, z) => z * Math.tan((o.derajat ?? d.derajat ?? 0) * RAD);
  const ski = buatSki({ medan, tubuh: { kemahiran: o.km, benih: o.benih } });
  const gerak = buatGerak({ kemahiran: o.km, benih: o.benih });
  const garis = garisUji();
  const arah0 = d.arah ?? (['panjang', 'campur', 'pemula', 'menengah'].includes(nama) ? Math.atan2(-(garis[1][0] - garis[0][0]), 4) : 0);
  ski.taruh(0, 0, arah0, o.v0 ?? d.v0);
  const masuk = d.masuk(o);
  const h = { t: 0, medan, ski, gerak, pose: null, masukan: m0() };
  h.langkah = (dt) => {
    h.t += dt;
    if (d.saat) d.saat(h.t, ski, medan);
    h.masukan = masuk(h.t, dt, ski.keadaan);
    ski.langkah(dt, h.masukan);
    if (d.mode) ski.keadaan.mode = d.mode(h.t) ?? ski.keadaan.mode;
    h.pose = gerak.langkah(dt, ski.keadaan, h.masukan, medan);
    return h.pose;
  };
  h.langkah(1 / 240);
  return h;
}

// ---- tampilan ----
if (typeof document !== 'undefined') {
  const q = new URLSearchParams(location.search);
  const angka = (n) => (q.has(n) ? Number(q.get(n)) : undefined);
  const nama = q.get('skenario') || 'campur';
  const o = { km: angka('km'), v: angka('v'), v0: angka('v0'), derajat: angka('derajat'), benih: angka('benih') ?? 1, grab: q.get('grab') };
  for (const n of Object.keys(o)) if (o[n] === undefined) delete o[n];
  const h = buatSkenario(nama, o);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  document.body.append(renderer.domElement);
  const adegan = new THREE.Scene();
  adegan.background = new THREE.Color('#b9cce0');
  adegan.fog = new THREE.Fog('#b9cce0', 60, 220);
  adegan.add(new THREE.HemisphereLight('#dfeaff', '#93a5bd', 1.5));
  const surya = new THREE.DirectionalLight('#fff1dc', 2.6);
  surya.castShadow = true;
  surya.shadow.mapSize.set(1024, 1024);
  Object.assign(surya.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 40 });
  surya.shadow.bias = -0.0006;
  adegan.add(surya, surya.target);

  // salju berkisi 1 m
  const kv = document.createElement('canvas');
  kv.width = kv.height = 128;
  const g2 = kv.getContext('2d');
  g2.fillStyle = '#eef3f8'; g2.fillRect(0, 0, 128, 128);
  g2.strokeStyle = '#c3d0de'; g2.lineWidth = 2; g2.strokeRect(0, 0, 128, 128);
  const kisi = new THREE.CanvasTexture(kv);
  kisi.wrapS = kisi.wrapT = THREE.RepeatWrapping;
  kisi.colorSpace = THREE.SRGBColorSpace;
  kisi.anisotropy = 8;
  const petak = new THREE.PlaneGeometry(120, 120, 300, 300);
  petak.rotateX(-Math.PI / 2);
  const salju = new THREE.Mesh(petak, new THREE.MeshStandardMaterial({ map: kisi, roughness: 0.9 }));
  salju.receiveShadow = true;
  salju.frustumCulled = false;
  adegan.add(salju);
  let px = NaN, pz = NaN;
  function geserSalju(x, z) {
    x = Math.round(x / 8) * 8; z = Math.round(z / 8) * 8 - 24;
    if (x === px && z === pz) return;
    px = x; pz = z;
    const a = petak.attributes.position, u = petak.attributes.uv;
    for (let i = 0, n = 301; i < a.count; i++) {
      const ax = x - 60 + (i % n) * 0.4, az = z - 60 + Math.floor(i / n) * 0.4;
      a.setXYZ(i, ax, h.medan.tinggi(ax, az), az);
      u.setXY(i, ax, az);
    }
    a.needsUpdate = u.needsUpdate = true;
    petak.computeVertexNormals();
  }

  // ---- orang ----
  const warna = (c, r = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const JAKET = warna('#c8402e'), CELANA = warna('#2b3340'), HELM = warna('#e9e9ea', 0.4), KACA = warna('#1c2733', 0.15), SARUNG = warna('#1d1f24'), SEPATU = warna('#3a3f49', 0.4), SKI = warna('#f0b429', 0.4), BATANG = warna('#5a5f68', 0.4), KULIT = warna('#c99a7c');
  const kelompok = TULANG.map(() => new THREE.Group());
  kelompok.forEach((g) => adegan.add(g));
  const V = (a) => new THREE.Vector3(...a);
  function kapsul(tulang, a, b, r, bahan, r2 = r) {
    const A = V(a), Bv = V(b), pj = A.distanceTo(Bv);
    const pts = [];
    for (let i = 0; i <= 6; i++) { const t = -Math.PI / 2 + i / 6 * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(t) * r, Math.sin(t) * r)); }
    for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(1e-4, Math.cos(t) * r2), pj + Math.sin(t) * r2)); }
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 16), bahan);
    m.position.copy(A).sub(V(KANONIK[IDX[tulang]]));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), Bv.sub(A).normalize());
    tambahMesh(tulang, m);
    return m;
  }
  function tambahMesh(tulang, m) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; kelompok[IDX[tulang]].add(m); }
  function bola(tulang, p, s, bahan) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), bahan);
    m.scale.set(...s);
    m.position.copy(V(p)).sub(V(KANONIK[IDX[tulang]]));
    tambahMesh(tulang, m);
  }
  const K = (t) => KANONIK[IDX[t]];
  bola('pinggul', [0, 0.99, 0.01], [0.175, 0.15, 0.135], CELANA);
  bola('pinggul', [0, 1.06, 0.005], [0.18, 0.12, 0.14], JAKET);
  bola('perut', [0, 1.17, 0], [0.17, 0.15, 0.13], JAKET);
  bola('dada', [0, 1.33, 0.01], [0.195, 0.2, 0.14], JAKET);
  bola('dada', [0, 1.44, 0.01], [0.2, 0.1, 0.12], JAKET);
  kapsul('leher', [0, 1.5, 0.01], [0, 1.6, 0], 0.062, JAKET);
  bola('kepala', [0, 1.71, -0.02], [0.085, 0.115, 0.1], KULIT);
  bola('kepala', [0, 1.755, 0.005], [0.115, 0.115, 0.14], HELM);
  bola('kepala', [0, 1.72, -0.075], [0.085, 0.042, 0.055], KACA);
  for (const s of ['ka', 'ki']) {
    bola('lengan_' + s, K('lengan_' + s), [0.075, 0.075, 0.075], JAKET);
    kapsul('lengan_' + s, K('lengan_' + s), K('hasta_' + s), 0.066, JAKET, 0.056);
    kapsul('hasta_' + s, K('hasta_' + s), K('tangan_' + s), 0.056, JAKET, 0.045);
    const t = K('tangan_' + s), sg = s === 'ka' ? 1 : -1;
    kapsul('tangan_' + s, t, [t[0] + sg * 0.05, t[1] - 0.05, t[2]], 0.045, SARUNG);
    kapsul('paha_' + s, [K('paha_' + s)[0], 0.95, 0], K('betis_' + s), 0.098, CELANA, 0.074);
    kapsul('betis_' + s, K('betis_' + s), [K('kaki_' + s)[0], 0.3, 0.005], 0.074, CELANA, 0.082);
    kapsul('betis_' + s, [K('kaki_' + s)[0], 0.3, 0.005], [K('kaki_' + s)[0], 0.17, 0.01], 0.075, SEPATU, 0.07);
    const kx = K('kaki_' + s)[0];
    const sol = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.31), SEPATU);
    sol.position.set(kx, 0.05, -0.03).sub(V(K('kaki_' + s)));
    tambahMesh('kaki_' + s, sol);
    bola('kaki_' + s, [kx, 0.11, 0.0], [0.06, 0.08, 0.09], SEPATU);
  }
  function buatSkiMesh() {
    const bentuk = [], n = 24, L = 1.72;
    const g = new THREE.BufferGeometry(), p = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, z = L / 2 - t * L;
      const lebar = t < 0.5 ? 0.08 + (0.11 - 0.08) * (1 - t * 2) ** 2 : 0.08 + (0.125 - 0.08) * (t * 2 - 1) ** 2;
      const ujung = t > 0.93 ? Math.sqrt(Math.max(0, 1 - ((t - 0.93) / 0.07) ** 2)) : t < 0.03 ? 0.7 + 0.3 * t / 0.03 : 1;
      const naik = t > 0.86 ? 0.1 * ((t - 0.86) / 0.14) ** 2 : t < 0.05 ? 0.03 * ((0.05 - t) / 0.05) ** 2 : 0;
      const w = lebar * ujung / 2;
      bentuk.push([z, w, naik]);
      for (const [x, y] of [[-w, 0], [w, 0], [w, -0.02], [-w, -0.02]]) p.push(x, y + naik, z);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const a = i * 4 + j, b = i * 4 + (j + 1) % 4; idx.push(a, b, b + 4, a, b + 4, a + 4); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
    const gi = g.toNonIndexed(); gi.computeVertexNormals();
    const m = new THREE.Mesh(gi, SKI.clone());
    m.material.side = THREE.DoubleSide;
    m.castShadow = true; m.frustumCulled = false;
    adegan.add(m);
    return m;
  }
  function buatTongkatMesh() {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, 1.2, 8), BATANG);
    b.position.y = -0.6;
    const pg = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.13, 10), SARUNG);
    const kr = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.012, 0.02, 12), SARUNG);
    kr.position.y = -1.13;
    g.add(b, pg, kr);
    g.traverse((m) => { m.castShadow = true; m.frustumCulled = false; });
    adegan.add(g);
    return g;
  }
  const skiM = { ka: buatSkiMesh(), ki: buatSkiMesh() }, tk = { ka: buatTongkatMesh(), ki: buatTongkatMesh() };
  const Q0 = new THREE.Quaternion(), P0 = new THREE.Vector3();
  function terapkan(pose) {
    const pos = [];
    for (let i = 0; i < TULANG.length; i++) {
      const g = kelompok[i];
      g.quaternion.fromArray(pose.rot, i * 4);
      if (INDUK[i] < 0) g.position.fromArray(pose.pinggul);
      else {
        Q0.fromArray(pose.rot, INDUK[i] * 4);
        P0.fromArray(KANONIK[i]).sub(V(KANONIK[INDUK[i]])).applyQuaternion(Q0);
        g.position.copy(pos[INDUK[i]]).add(P0);
      }
      pos.push(g.position);
    }
    for (const s of ['ka', 'ki']) {
      skiM[s].position.fromArray(pose.ski[s].pos); skiM[s].quaternion.fromArray(pose.ski[s].quat);
      tk[s].position.fromArray(pose.tongkat[s].pos); tk[s].quaternion.fromArray(pose.tongkat[s].quat);
    }
  }

  // jejak dua garis per ski
  const MAKS = 900;
  const jejak = { ka: [], ki: [] }, jm = {};
  for (const s of ['ka', 'ki']) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAKS * 6), 3));
    const idx = [];
    for (let i = 0; i < MAKS - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    jm[s] = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#8fa5bf', side: THREE.DoubleSide }));
    jm[s].frustumCulled = false;
    adegan.add(jm[s]);
  }
  function catatJejak() {
    for (const s of ['ka', 'ki']) {
      const a = h.ski.keadaan.ski[s], j = jejak[s];
      const Qs = new THREE.Quaternion(...a.quat);
      const w = new THREE.Vector3(0.045, 0, 0).applyQuaternion(Qs);
      const y = (x, z) => h.medan.tinggi(x, z) + 0.012;
      const p = a.pos;
      if (!a.kontak || h.ski.keadaan.menumpang) j.push(null);
      else j.push([p[0] - w.x, y(p[0] - w.x, p[2] - w.z), p[2] - w.z, p[0] + w.x, y(p[0] + w.x, p[2] + w.z), p[2] + w.z]);
      if (j.length > MAKS) j.shift();
      const t = jm[s].geometry.attributes.position.array;
      let akhir = [0, -999, 0, 0, -999, 0];
      for (let i = 0; i < MAKS; i++) {
        const e = i < j.length ? j[i] || akhir.map((v, n) => (n % 3 === 1 ? -999 : v)) : akhir;
        t.set(e, i * 6);
        akhir = e;
      }
      jm[s].geometry.attributes.position.needsUpdate = true;
    }
  }

  if (h.medan.taman.length) for (const f of h.medan.taman) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(f.lebar, 0.08, f.panjang), warna('#d2443a', 0.4));
    const a = h.medan.tinggi(f.x, f.z) + f.tinggi, zb = f.z - f.panjang, b = h.medan.tinggi(f.x, zb) + f.tinggi;
    m.position.set(f.x, (a + b) / 2 - 0.04, (f.z + zb) / 2);
    m.rotation.x = Math.atan2(a - b, f.panjang) * -1;
    m.castShadow = true;
    adegan.add(m);
  }

  // ---- kamera ----
  const kamera = new THREE.PerspectiveCamera(q.get('dekat') ? 26 : 38, 1, 0.1, 400);
  const pandang = q.get('pandang') || 'belakang';
  let kArah = h.ski.keadaan.arahLaju;
  const fokus = new THREE.Vector3(...h.ski.keadaan.com);
  function letakkan(sudut) {
    const jr = Number(q.get('jarak') || 6);
    const a = kArah + sudut;
    const x = fokus.x + Math.sin(a) * jr, z = fokus.z + Math.cos(a) * jr;
    const y = Math.max(h.medan.tinggi(x, z) + 0.7, fokus.y + (sudut === 0 ? 0.9 : 0.25));
    kamera.position.set(x, y, z);
    kamera.lookAt(fokus);
  }
  const SUDUT = { belakang: 0, samping: -Math.PI / 2, depan: Math.PI };
  function gambar() {
    const w = innerWidth, t = innerHeight;
    renderer.setSize(w, t, false);
    renderer.setScissorTest(true);
    const daftar = pandang === 'tiga' ? ['belakang', 'samping', 'depan'] : [pandang];
    daftar.forEach((d, i) => {
      const l = Math.floor(w / daftar.length);
      renderer.setViewport(i * l, 0, l, t); renderer.setScissor(i * l, 0, l, t);
      kamera.aspect = l / t; kamera.updateProjectionMatrix();
      letakkan(SUDUT[d]);
      renderer.render(adegan, kamera);
    });
  }
  const info = document.getElementById('info');
  function langkah(dt) {
    if (dt > 0) h.langkah(dt);
    const k = h.ski.keadaan;
    const kc = k.com;
    const kc2 = new THREE.Vector3(kc[0], k.diUdara ? kc[1] : kc[1], kc[2]);
    fokus.lerp(kc2, 1);
    const dA = Math.atan2(Math.sin(k.arahLaju - kArah), Math.cos(k.arahLaju - kArah));
    if (!q.has('kunci')) kArah += dA * (1 - Math.exp(-dt / 0.9));
    geserSalju(kc[0], kc[2]);
    catatJejak();
    terapkan(h.pose);
    surya.target.position.copy(fokus);
    surya.position.copy(fokus).add(new THREE.Vector3(9, 14, 5));
    if (!q.has('polos')) info.textContent = `${nama} t=${h.t.toFixed(2)} ${k.mode} ${(k.laju * 3.6).toFixed(0)} km/j g=${k.g.toFixed(2)}\ncondong ${(k.condong / RAD).toFixed(0)} tepi ${(k.tepi / RAD).toFixed(0)} geser ${(k.geser / RAD).toFixed(0)} belok ${h.masukan.belok.toFixed(2)}`;
    gambar();
  }
  const mulai = angka('mulai') || 0;
  for (let i = 0; i < mulai * 60; i++) { h.langkah(1 / 60); if (i % 2) catatJejakRingan(); }
  function catatJejakRingan() {
    for (const s of ['ka', 'ki']) {
      const a = h.ski.keadaan.ski[s], p = a.pos;
      const w = new THREE.Vector3(0.045, 0, 0).applyQuaternion(new THREE.Quaternion(...a.quat));
      jejak[s].push(a.kontak && !h.ski.keadaan.menumpang ? [p[0] - w.x, h.medan.tinggi(p[0] - w.x, p[2] - w.z) + 0.012, p[2] - w.z, p[0] + w.x, h.medan.tinggi(p[0] + w.x, p[2] + w.z) + 0.012, p[2] + w.z] : null);
      if (jejak[s].length > MAKS) jejak[s].shift();
    }
  }
  kArah = h.ski.keadaan.arahLaju;
  langkah(0);
  window.__uji = h;
  window.__langkah = langkah;
  window.__siap = true;
  if (!window.__rekam) {
    addEventListener('keydown', (e) => tombol.add(e.code));
    addEventListener('keyup', (e) => tombol.delete(e.code));
    let lama = performance.now();
    const jalan = (w) => { langkah(Math.min(0.05, (w - lama) / 1000)); lama = w; requestAnimationFrame(jalan); };
    requestAnimationFrame(jalan);
  }
}
