// Pemain ski: memuat aset sekali, lalu membuat banyak orang dari pose SPEC (rotasi dunia relatif pose kanonik).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TULANG as TULANG_POSE, IDX, INDUK, KANONIK, OFSET, PERGELANGAN } from '../gerak/rangka.js';
import { muatKtx2 } from '../render/pohon.js';
import { buatBahan } from './bahan.js';
import { PAKAIAN, KULIT, RAMBUT, LENSA, HELM, buatPalet, SETELAN, pakaianDari, POLA } from './warna.js';

export { PAKAIAN, SETELAN, pakaianDari };
export const LOD_BAWAAN = [14, 20]; // meter: batas LOD0->1 dan 1->2
// muka: wajah terbuka (penutup leher diturunkan); tiket: panjang tiket lift di pinggul terhadap kartu 8 cm, negatif = pinggul kiri, 0 = tanpa; panjang: tambahan panjang jaket dalam meter (-0.03..0.06)
const PENDEK = -0.07; // m; ujung jaket di rekaman setinggi pinggul, bukan paha
const LONGGAR = 0.012; // m; kain sedikit lebih longgar daripada hasil simulasi, sesuai siluet di rekaman
const TINGGI_RAPAT = 260; // piksel; orang yang lebih kecil di layar memakai jala tengah
const TINGGI_KASAR = 200; // piksel; bayangan orang yang lebih kecil memakai LOD 2
const LEBAR_DEKAT = 40; // m; kaskade lebih lebar dari ini memakai bayangan LOD 2
const VARIAN_BAWAAN = { kepala: 'helm', tudung: true, ransel: false, kuncir: false, alat: true, muka: false, tiket: 0, panjang: 0 };

// Titik LOD kasar dikumpulkan di depan penyangganya. Letaknya semula tersebar, jadi tiap orang jauh membaca hampir sepuluh kali lipat memori yang dipakainya.
function rapatkanTitik(geo, rentang) {
  const isi = geo.index.array, baru = new Int32Array(geo.attributes.position.count).fill(-1);
  let n = 0;
  for (const l of [2, 1, 3, 0]) for (const r of Object.values(rentang)) for (let i = r[l][0]; i < r[l][0] + r[l][1]; i++) if (baru[isi[i]] < 0) baru[isi[i]] = n++;
  for (let v = 0; v < baru.length; v++) if (baru[v] < 0) baru[v] = n++;
  for (let i = 0; i < isi.length; i++) isi[i] = baru[isi[i]];
  for (const a of Object.values(geo.attributes)) {
    const lama = a.array.slice(), u = a.itemSize;
    for (let v = 0; v < baru.length; v++) for (let k = 0; k < u; k++) a.array[baru[v] * u + k] = lama[v * u + k];
  }
}

// Kelim jaket hasil simulasi melebar seperti rok dan pinggul celananya selebar bahu: keduanya dirapatkan dari sendi paha ke luar. Celana di balik kelim menyusut lebih banyak supaya tak menembus jaket.
// Kelim terikat ke pangkal paha yang berputar separuh tekukan, bukan ke paha: di jongkok dalam kain belakangnya ikut berputar turun sampai 15 cm dan menggantung seperti ember.
function rapatkanPinggul(geo, tulang) {
  const ikat = geo.attributes._tulang.array, ganti = new Map(['ka', 'ki'].map((s) => [tulang.indexOf(`paha_${s}`), tulang.indexOf(`pangkal_${s}`)]));
  const p = geo.attributes.position.array, bagian = geo.attributes._info, halus = THREE.MathUtils.smoothstep;
  for (let v = 0, i = 0; v < bagian.count; v++, i += 3) {
    const tiket = bagian.getX(v) === 5 && bagian.getY(v) === 3; // tiket lift ikut kelim; kartunya kaku, jadi digeser utuh menurut letak tengahnya
    const jenis = tiket ? 0 : bagian.getX(v), x = tiket ? 0.165 : Math.abs(p[i]), y = tiket ? 0.86 : p[i + 1], z = tiket ? 0.08 : p[i + 2];
    if (jenis > 1 || x > 0.32) continue;
    const t = jenis ? halus(y, 0.62, 0.8) : 1 - halus(y, 0.86, 1.06), dalam = jenis * halus(y, 0.78, 0.88);
    p[i] -= Math.sign(p[i]) * Math.max(x - 0.095, 0) * ((jenis ? 0.2 : 0.5) * t + 0.5 * dalam);
    p[i + 2] -= z * ((jenis ? 0.05 : 0.14) * t + 0.24 * dalam);
    if (!jenis) for (let k = v * 4; k < v * 4 + 4; k++) ikat[k] = ganti.get(ikat[k]) ?? ikat[k];
  }
}

const EKOR = 0.79; // m; ujung belakang ski dari titik asalnya

const slerpTengah = (o, a, ai, b, bi) => { // setengah putaran antara dua quaternion di larik datar
  let d = 0;
  for (let k = 0; k < 4; k++) d += a[ai + k] * b[bi + k];
  const s = d < 0 ? -1 : 1;
  let n = 0;
  for (let k = 0; k < 4; k++) { o[k] = a[ai + k] + s * b[bi + k]; n += o[k] * o[k]; }
  n = 1 / Math.sqrt(n || 1);
  for (let k = 0; k < 4; k++) o[k] *= n;
};
const sudutAntara = (q, a, b) => {
  const d = Math.abs(q[a * 4] * q[b * 4] + q[a * 4 + 1] * q[b * 4 + 1] + q[a * 4 + 2] * q[b * 4 + 2] + q[a * 4 + 3] * q[b * 4 + 3]);
  return 2 * Math.acos(Math.min(1, d));
};
// Putar v dengan quaternion q[i..], hasil ke o.
const putar = (o, q, i, x, y, z) => {
  const qx = q[i], qy = q[i + 1], qz = q[i + 2], qw = q[i + 3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  o[0] = x + qw * tx + qy * tz - qz * ty;
  o[1] = y + qw * ty + qz * tx - qx * tz;
  o[2] = z + qw * tz + qx * ty - qy * tx;
  return o;
};

const kali = (o, i, a, ai, b, bi) => { // o[i] = a[ai] * b[bi]
  const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[i] = aw * bx + ax * bw + ay * bz - az * by; o[i + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[i + 2] = aw * bz + ax * by - ay * bx + az * bw; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
};
const ayun = (o, a, b) => { // putaran terpendek arah satuan a -> b
  const w = 1 + a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (w < 1e-6) { o[0] = 0; o[1] = 0; o[2] = 1; o[3] = 0; return; }
  o[0] = a[1] * b[2] - a[2] * b[1]; o[1] = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; o[3] = w;
  const n = 1 / Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2] + w * w);
  for (let k = 0; k < 4; k++) o[k] *= n;
};

// Menghitung baris matriks tulang (3 vec4 per tulang) dari pose, relatif titik asal di pinggul.
function buatPenggerak(info) {
  const { tulang, sendi, sudut, genggam } = info;
  const ix = Object.fromEntries(tulang.map((t, i) => [t, i]));
  const utama = TULANG_POSE.map((t) => ix[t]);
  const PASANG = [['pangkal', 'pinggul', 'paha'], ['lutut', 'paha', 'betis'], ['ketiak', 'dada', 'lengan'], ['siku', 'lengan', 'hasta'], ['gelang', 'hasta', 'tangan']];
  const bantu = [];
  for (const s of ['ka', 'ki']) {
    for (const [b, a, c] of PASANG) bantu.push({ i: ix[`${b}_${s}`], a: IDX[a] ?? IDX[`${a}_${s}`], c: IDX[`${c}_${s}`], ujung: b === 'siku' ? IDX[`tangan_${s}`] : -1, panjang: Math.hypot(...OFSET[IDX[`${c}_${s}`]]) });
  }
  const P = TULANG_POSE.map(() => [0, 0, 0]), q = [0, 0, 0, 1], v = [0, 0, 0];
  const kunci = (nama) => [sudut.santai[nama], sudut.sikap[nama], sudut.dalam[nama]];
  const K = { lutut: kunci('lutut'), pangkal: kunci('pangkal'), siku: kunci('siku'), ketiak: kunci('ketiak'), perut: kunci('perut') };
  const nada = (r, x) => { const a = r[0], b = r[1], c = r[2]; return Math.max(-1, Math.min(1, x < b ? (x - b) / (b - a) : (x - b) / (c - b))); };
  // Indeks tiap sisi dihitung sekali: gerakkan() jalan per orang per bingkai dan tak boleh menyisakan sampah.
  const SISI = ['ka', 'ki'].map((s) => ({
    s, m: s === 'ka' ? 1 : -1, ...Object.fromEntries(['bahu', 'lengan', 'hasta', 'tangan', 'paha', 'betis', 'kaki'].map((t) => [t, IDX[`${t}_${s}`]])),
    f: Object.fromEntries(['kaki', 'betis', 'lutut', 'paha', 'pangkal', 'bahu', 'ketiak', 'lengan', 'siku', 'hasta', 'gelang', 'tangan', 'ski', 'tongkat'].map((t) => [t, ix[`${t}_${s}`]])),
  }));

  function tulis(o, i, qa, qi, px, py, pz, sx, sy, sz, sk) {
    const x = qa[qi], y = qa[qi + 1], z = qa[qi + 2], w = qa[qi + 3], k = i * 12;
    const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m02 = 2 * (x * z + y * w);
    const m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w);
    const m20 = 2 * (x * z - y * w), m21 = 2 * (y * z + x * w), m22 = 1 - 2 * (x * x + y * y);
    o[k] = m00 * sk; o[k + 1] = m01 * sk; o[k + 2] = m02 * sk; o[k + 3] = px * sk - (m00 * sx + m01 * sy + m02 * sz) * sk;
    o[k + 4] = m10 * sk; o[k + 5] = m11 * sk; o[k + 6] = m12 * sk; o[k + 7] = py * sk - (m10 * sx + m11 * sy + m12 * sz) * sk;
    o[k + 8] = m20 * sk; o[k + 9] = m21 * sk; o[k + 10] = m22 * sk; o[k + 11] = pz * sk - (m20 * sx + m21 * sy + m22 * sz) * sk;
  }

  // Puntiran sendi peluru bahu tak boleh memilin lengan jaket: kain memakai ayunan saja (plus puntiran yang sama dengan
  // saat simulasi kain), sisa puntiran jatuh di pergelangan yang tertutup manset.
  const kain = new Float32Array(TULANG_POSE.length * 4), t4 = [0, 0, 0, 1], arah = [0, 0, 0], ke = [0, 0, 0], a0 = [0, 0, 0], tw = [0, 0, 0, 1];
  function luruskan(rot) {
    kain.set(rot);
    for (let u = 0; u < 2; u++) {
      const S = SISI[u], m = S.m, L = S.lengan * 4, H = S.hasta * 4, B = S.bahu * 4, dd = IDX.dada * 4;
      const ax = m * Math.SQRT1_2, ay = -Math.SQRT1_2;
      a0[0] = ax; a0[1] = ay;
      putar(arah, rot, L, ax, ay, 0);
      t4[0] = -rot[dd]; t4[1] = -rot[dd + 1]; t4[2] = -rot[dd + 2]; t4[3] = rot[dd + 3];
      putar(ke, t4, 0, arah[0], arah[1], arah[2]);
      const puntir = Math.max(0, 23.5 + (ke[1] + 0.23) * (ke[1] < -0.23 ? 29.5 : 44.8)) * m * Math.PI / 360;
      ayun(q, a0, ke);
      tw[0] = ax * Math.sin(puntir); tw[1] = ay * Math.sin(puntir); tw[3] = Math.cos(puntir);
      kali(t4, 0, q, 0, tw, 0);
      kali(kain, L, rot, dd, t4, 0);
      putar(ke, rot, H, ax, ay, 0);
      ayun(q, arah, ke);
      kali(kain, H, q, 0, kain, L);
      let d = 0;
      for (let k = 0; k < 4; k++) d += rot[B + k] * kain[L + k];
      const g = d < 0 ? -0.12 : 0.12;
      for (let k = 0; k < 4; k++) t4[k] = rot[B + k] * 0.88 + kain[L + k] * g;
      const n = 1 / Math.sqrt(t4[0] * t4[0] + t4[1] * t4[1] + t4[2] * t4[2] + t4[3] * t4[3]);
      for (let k = 0; k < 4; k++) kain[B + k] = t4[k] * n;
    }
    return kain;
  }

  // o: Float32Array(n*12) baris matriks; f: Float32Array(n) tekuk; skala tubuh terhadap titik tengah telapak lewat 'asal'.
  const g = [0, 0, 0], ekor = [0, 0, 0];
  return function gerakkan(pose, o, f, asal, skala = 1) {
    const rot = pose.rot, pinggul = pose.pinggul, ski = pose.ski, tongkat = pose.tongkat, kulit = luruskan(rot);
    for (let i = 0; i < utama.length; i++) {
      const p = INDUK[i];
      if (p < 0) { P[i][0] = P[i][1] = P[i][2] = 0; } else {
        putar(v, rot, p * 4, OFSET[i][0], OFSET[i][1], OFSET[i][2]);
        P[i][0] = P[p][0] + v[0]; P[i][1] = P[p][1] + v[1]; P[i][2] = P[p][2] + v[2];
      }
      const s = KANONIK[i];
      tulis(o, utama[i], kulit, i * 4, P[i][0], P[i][1], P[i][2], s[0], s[1], s[2], skala);
    }
    for (let j = 0; j < bantu.length; j++) {
      const b = bantu[j];
      slerpTengah(q, kulit, b.a * 4, kulit, b.c * 4);
      const p = P[b.c], s = sendi[b.i];
      let k = 1; v[0] = v[1] = v[2] = 0;
      if (b.ujung >= 0) { // kain di luar siku yang menekuk tertarik ke arah lekuknya; tanpa ini ujungnya meruncing seperti sirip
        const A = P[b.a], T = P[b.ujung], la = 0.0175 / b.panjang, lt = 0.0175 / bantu[j + 1].panjang; // sesudah siku: gelang, sepanjang hasta
        for (let c = 0; c < 3; c++) v[c] = (A[c] - p[c]) * la + (T[c] - p[c]) * lt; // 3,5 cm x sinus setengah tekukan
        k -= 286 * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); // menyusut sampai 35 %
      }
      tulis(o, b.i, q, 0, (p[0] + v[0]) / k, (p[1] + v[1]) / k, (p[2] + v[2]) / k, s[0], s[1], s[2], skala * k);
    }
    g[0] = g[1] = g[2] = 0; // telapak, relatif pinggul
    for (let u = 0; u < 2; u++) {
      const i = SISI[u].kaki;
      putar(v, rot, i * 4, PERGELANGAN[0], PERGELANGAN[1], PERGELANGAN[2]);
      for (let k = 0; k < 3; k++) g[k] += (P[i][k] - v[k]) / 2;
    }
    // Ski di rak gondola berdiri di tempat raknya: ekornya tak ikut mendekat ke badan yang kecil.
    const rak = pose.diRak ?? 0, tarik = rak * (1 - skala) / skala;
    for (let u = 0; u < 2; u++) {
      const S = SISI[u], s = S.s, k = ski?.[s];
      if (k) {
        putar(ekor, k.quat, 0, 0, 0, EKOR * rak);
        for (let c = 0; c < 3; c++) { ekor[c] += k.pos[c] - pinggul[c]; ekor[c] += (ekor[c] - g[c]) * tarik; }
        tulis(o, S.f.ski, k.quat, 0, ekor[0], ekor[1], ekor[2], 0, 0, EKOR * rak, skala);
      }
      const t = tongkat?.[s];
      if (t) {
        // Gagang ditaruh di tengah kepalan, bukan di sendi pergelangan.
        const i = S.tangan, m = S.m;
        putar(v, rot, i * 4, genggam[0] * m, genggam[1], genggam[2]);
        tulis(o, S.f.tongkat, t.quat, 0, P[i][0] + v[0], P[i][1] + v[1], P[i][2] + v[2], 0, 0, 0, skala);
      }
    }
    for (let k = 0; k < 3; k++) asal[k] = pinggul[k] + g[k] * (1 - skala);
    let hipR = 0, bahuR = 0;
    for (let u = 0; u < 2; u++) {
      const S = SISI[u], F = S.f;
      const lu = nada(K.lutut, sudutAntara(rot, S.paha, S.betis)), hi = nada(K.pangkal, sudutAntara(rot, IDX.pinggul, S.paha));
      const tekuk = nada(K.siku, sudutAntara(kulit, S.lengan, S.hasta)), si = tekuk > 0 ? 0.4 * tekuk : tekuk, ba = nada(K.ketiak, sudutAntara(kulit, IDX.dada, S.lengan));
      f[F.kaki] = f[F.betis] = f[F.lutut] = lu; f[F.paha] = (lu + hi) / 2; f[F.pangkal] = hi;
      f[F.bahu] = f[F.ketiak] = ba; f[F.lengan] = (ba + si) / 2; f[F.siku] = f[F.hasta] = f[F.gelang] = si; f[F.tangan] = 0;
      hipR += hi / 2; bahuR += ba / 2;
    }
    const pe = nada(K.perut, sudutAntara(rot, IDX.pinggul, IDX.dada));
    f[ix.pinggul] = hipR * 0.75 + pe * 0.25; f[ix.perut] = Math.max((hipR + pe) / 2, hipR * 0.85); f[ix.dada] = bahuR * 0.6 + pe * 0.4; f[ix.leher] = pe; f[ix.kepala] = 0;
    return asal;
  };
}

const muatTekstur = (renderer, url) => muatKtx2(renderer, url).then((t) => {
  t.anisotropy = 4;
  t.colorSpace = THREE.NoColorSpace;
  return t;
});

const TIPIS = new Set(['tudung', 'ransel', 'kuncir', 'tiket']); // lembaran yang sisi belakangnya terlihat
const kunciVarian = (v) => {
  const g = ['dasar', v.muka ? 'muka' : 'buff', v.kepala === 'kupluk' ? 'kupluk' : 'helm'];
  if (v.tudung) g.push('tudung');
  if (v.ransel) g.push('ransel');
  if (v.kuncir) g.push('kuncir');
  if (v.tiket) g.push('tiket');
  return g;
};

const ASET = new URL('../../aset/karakter/', import.meta.url).href;
// renderer wajib (format tekstur GPU). Hasil: {buat, buatKerumunan, waktu, info}
export async function muatKarakter({ renderer }) {
  const [gltf, sikap, santai, dalam, topengA, topengB] = await Promise.all([
    new GLTFLoader().loadAsync(`${ASET}pemain.glb`),
    ...['pakaian-sikap', 'pakaian-santai', 'pakaian-dalam', 'topeng-a', 'topeng-b'].map((n) => muatTekstur(renderer, `${ASET}${n}.ktx2`)),
  ]);
  let sumber;
  gltf.scene.traverse((o) => { if (o.isMesh) sumber = o; });
  const info = sumber.userData, geo = sumber.geometry, indeks = geo.index.array;
  rapatkanTitik(geo, info.rentang); rapatkanPinggul(geo, info.tulang);
  const jumlahTulang = info.tulang.length, jumlahBagian = info.bagian.length;
  const gerakkan = buatPenggerak(info);
  const bersama = {
    uWaktuK: { value: 0 },
    uSkalaDelta: { value: info.skalaDelta },
    uNormalS: { value: santai }, uNormalD: { value: dalam }, uTopengA: { value: topengA }, uTopengB: { value: topengB },
    uPiksel: { value: 2 * Math.tan(25 * Math.PI / 180) / 612 },
  };

  const mata = new THREE.Vector3(), letak = new THREE.Vector3();
  const tinggiLayar = (m, kamera) => 1.75 / (mata.setFromMatrixPosition(kamera.matrixWorld).distanceTo(letak.setFromMatrixPosition(m.matrixWorld)) * bersama.uPiksel.value);
  // Peta bayangan digambar dengan LOD satu tingkat lebih kasar, dan LOD terkasar di kaskade yang lebar.
  const bayanganKasar = (m) => {
    m.onBeforeShadow = (r, o, k, kb, g) => {
      const { bayang, tengah } = g.userData, rinci = (kb.right - kb.left) / kb.zoom < LEBAR_DEKAT && !(tengah && tinggiLayar(m, k) < TINGGI_KASAR);
      g.setDrawRange(...bayang[rinci ? 0 : 1]);
    };
    m.onAfterShadow = (r, o, k, kb, g) => g.setDrawRange(0, g.userData.utama);
  };
  // Segitiga yang lebih kecil dari piksel tak terlihat tetapi tetap diarsir, begitu juga sisi belakang permukaan tertutup.
  const pilihRapat = (m, tertutup) => {
    m.onBeforeRender = (r, s, k, g, bahan) => {
      bahan.side = tertutup() && !bahan.alphaHash ? THREE.FrontSide : THREE.DoubleSide; // satu bahan dipakai kedua mesh
      const { tengah, utama } = g.userData;
      if (!tengah) return;
      if (tinggiLayar(m, k) < TINGGI_RAPAT) g.setDrawRange(...tengah); else g.setDrawRange(0, utama);
    };
  };
  const simpanan = new Map();
  // grupBayang: isi lintasan bayangan; badan sekalian membawa semuanya supaya satu orang satu panggilan gambar.
  function geometri(grup, lod, grupBayang = grup) {
    const kunci = `${lod}:${grup.join('+')}:${grupBayang.join('+')}`;
    if (!simpanan.has(kunci)) {
      // Indeks: LOD ini, dua LOD lebih kasar untuk peta bayangan, lalu jala tengah bertekstur (hanya LOD 0).
      const ambil = (daftar, l) => daftar.filter((g) => info.rentang[g]).map((g) => { const [a, n] = info.rentang[g][l]; return indeks.subarray(a, a + n); });
      const potong = [ambil(grup, lod), ambil(grupBayang, Math.min(lod + 1, 2)), ambil(grupBayang, 2), ...(lod ? [] : [ambil(grup, 3)])], isi = new indeks.constructor(potong.flat().reduce((s, x) => s + x.length, 0));
      let o = 0;
      const rentang = potong.map((p) => { const a = o; for (const x of p) { isi.set(x, o); o += x.length; } return [a, o - a]; }), utama = rentang[0][1];
      const g = new THREE.BufferGeometry();
      for (const [n, a] of Object.entries(geo.attributes)) g.setAttribute(n, a);
      g.setIndex(new THREE.BufferAttribute(isi, 1));
      g.setDrawRange(0, utama);
      g.userData = { utama, bayang: rentang.slice(1, 3), tengah: rentang[3]?.[1] ? rentang[3] : null };
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.1, 0), 2.3); // pusat objek = pinggul
      simpanan.set(kunci, g);
    }
    return simpanan.get(kunci);
  }

  const angin = new THREE.Vector3(); // angin dunia (m/s), dipakai bersama
  // warna: nama di PAKAIAN atau objek; varian: {kepala:'helm'|'kupluk', tudung, ransel, kuncir, alat}; postur: {tinggi, gemuk}
  function buat({ warna = 'merah', varian = {}, lod = 0, postur = {} } = {}) {
    const v = { ...VARIAN_BAWAAN, ...varian }, skala = postur.tinggi ?? 1;
    const baris = new Float32Array(jumlahTulang * 12), tekuk = new Float32Array(Math.ceil(jumlahTulang / 4) * 4);
    const seragam = {
      ...bersama,
      uTulang: { value: baris }, uTekuk: { value: tekuk }, uPalet: { value: buatPalet(warna, info.bagian) },
      uAngin: { value: new THREE.Vector4(0, 0, 1, 0) }, uHanyut: { value: 0 }, uGemuk: { value: (postur.gemuk ?? 0) + LONGGAR }, uPanjang: { value: v.panjang + PENDEK }, uSalju: { value: 0.45 }, uTeduh: { value: 1 }, uTiket: { value: v.tiket },
    };
    const dekat = buatBahan({ seragam, tekstur: { sikap }, tulang: info.tulang, sendi: info.sendi, slotPetak: info.bagian.indexOf('kuncir') * 7 + 1, jumlahBagian }), jauh = buatBahan({ seragam, tekstur: { sikap }, tulang: info.tulang, sendi: info.sendi, slotPetak: info.bagian.indexOf('kuncir') * 7 + 1, jumlahBagian, tanpaTekstur: true });
    const objek = new THREE.Group();
    objek.name = 'pemain';
    let tingkat = -1, perekam = false;
    const jala = (nama, tertutup) => {
      const m = new THREE.Mesh(geo, dekat.bahan);
      m.name = nama; m.castShadow = m.receiveShadow = true;
      bayanganKasar(m); pilihRapat(m, tertutup);
      objek.add(m);
      return m;
    };
    const badan = jala('badan', () => !perekam), sisa = jala('sisa', () => false); // sisa: bagian dua sisi, dan alat perekam
    sisa.castShadow = false; // sudah dibawa badan
    const lalu = new THREE.Vector3(NaN), kini = new THREE.Vector3(), relatif = new THREE.Vector3(), asal = [0, 0, 0];

    function aturLOD(n) {
      n = Math.max(0, Math.min(2, n));
      if (n === tingkat) return;
      tingkat = n;
      const b = n ? jauh : dekat;
      for (const m of [badan, sisa]) { m.material = b.bahan; m.customDepthMaterial = b.dalam; }
      pasangBentuk();
    }
    function pasangBentuk() {
      const g = perekam ? ['perekam'] : kunciVarian(v), semua = v.alat ? [...g, 'alat'] : g, pisah = semua.filter((x) => (perekam ? x === 'alat' : TIPIS.has(x)));
      badan.geometry = geometri(semua.filter((x) => !pisah.includes(x)), tingkat, semua);
      sisa.geometry = geometri(pisah, tingkat);
      sisa.visible = pisah.length > 0;
      seragam.uPanjang.value = v.panjang + PENDEK; seragam.uTiket.value = v.tiket;
    }
    aturLOD(lod);
    const kar = {
      objek, badan, bahan: [dekat.bahan, jauh.bahan], varian: v, seragam,
      aturLOD,
      get lod() { return tingkat; },
      aturWarna(w) { seragam.uPalet.value.set(buatPalet(w, info.bagian)); },
      // Ganti varian di tempat; yang tak disebut kembali ke bawaan.
      aturVarian(x = {}) { Object.assign(v, VARIAN_BAWAAN, x); pasangBentuk(); },
      // true: badan dilihat dari kameranya sendiri. Hanya lengan (dari tengah lengan atas, jala rapat), sarung tangan, tungkai, dan alat; bayangan tetap utuh.
      aturPerekam(ya) {
        if (ya === perekam) return;
        perekam = ya; pasangBentuk();
        dekat.bahan.side = ya ? THREE.DoubleSide : THREE.FrontSide; // sisi yang dipakai gambar pertamanya, supaya shadernya ikut disusun saat memuat
      },
      aturTeduh(x) { seragam.uTeduh.value = x; }, // 1 di luar, ~0.5 di dalam kabin
      terapkan(pose, dt = 0) {
        gerakkan(pose, baris, tekuk, asal, skala);
        kini.fromArray(asal);
        objek.position.copy(kini);
        if (dt > 0) {
          // Lompatan posisi (dipindahkan) bukan angin, dan di dalam kabin gondola tak ada angin.
          relatif.copy(angin);
          if (Number.isFinite(lalu.x) && lalu.distanceTo(kini) < 60 * dt + 0.5) relatif.addScaledVector(lalu.sub(kini), 1 / dt);
          if (seragam.uTeduh.value < 0.6) relatif.set(0, 0, 0);
          const a = seragam.uAngin.value, laju = relatif.length(), k = 1 - Math.exp(-dt / 0.12);
          if (laju > 0.01) {
            relatif.divideScalar(laju);
            a.x += (relatif.x - a.x) * k; a.y += (relatif.y - a.y) * k; a.z += (relatif.z - a.z) * k;
            const l = Math.hypot(a.x, a.y, a.z) || 1; a.x /= l; a.y /= l; a.z /= l;
          }
          a.w += (laju - a.w) * k;
          seragam.uHanyut.value = (seragam.uHanyut.value + Math.min(a.w, 32) * dt) % (1000 * Math.PI); // semua pengalinya di shader kelipatan 0,002
        }
        if (dt > 0 || !Number.isFinite(lalu.x)) lalu.copy(kini);
        return kar;
      },
      buang() { for (const b of [dekat, jauh]) { b.bahan.dispose(); b.dalam.dispose(); } objek.removeFromParent(); },
    };
    return kar;
  }

  // Slot kerumunan bergeser tiap kali seseorang keluar masuk, dan semua sesudahnya diwarnai ulang di frame itu.
  const paletSiap = new WeakMap();
  function paletTetap(warna) {
    const kunci = typeof warna === 'string' ? PAKAIAN[warna] : warna;
    if (!paletSiap.has(kunci)) paletSiap.set(kunci, buatPalet(kunci, info.bagian));
    return paletSiap.get(kunci);
  }

  // Banyak orang jauh dalam satu panggilan gambar per varian kepala: LOD2 berinstance, tulang dari tekstur.
  function buatKerumunan(maks, { varian = {} } = {}) {
    const v = { ...VARIAN_BAWAAN, tudung: false, ...varian };
    const lebarT = jumlahTulang * 3 + Math.ceil(jumlahTulang / 4) + 1;
    const data = new Float32Array(lebarT * maks * 4), palet = new Float32Array(jumlahBagian * 7 * maks * 4);
    const tekstur = (isi, w) => { const t = new THREE.DataTexture(isi, w, maks, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    const tT = tekstur(data, lebarT), tP = tekstur(palet, jumlahBagian * 7);
    const seragam = { ...bersama, uDataTulang: { value: tT }, uDataPalet: { value: tP }, uGemuk: { value: 0 }, uPanjang: { value: v.panjang + PENDEK }, uSalju: { value: 0.45 }, uTeduh: { value: 1 } };
    const { bahan, dalam: bahanDalam } = buatBahan({ seragam, tekstur: { sikap }, tulang: info.tulang, sendi: info.sendi, slotPetak: info.bagian.indexOf('kuncir') * 7 + 1, jumlahBagian, tanpaTekstur: true, kerumunan: true });
    const asalGeo = geometri([...kunciVarian(v), ...(v.alat ? ['alat'] : [])], 2), g = new THREE.InstancedBufferGeometry();
    for (const [n, a] of Object.entries(asalGeo.attributes)) g.setAttribute(n, a);
    g.setIndex(asalGeo.index);
    g.drawRange = { ...asalGeo.drawRange }; g.userData = asalGeo.userData;
    g.instanceCount = 0;
    const jala = new THREE.Mesh(g, bahan);
    jala.name = 'kerumunan'; jala.frustumCulled = false; jala.castShadow = jala.receiveShadow = true; jala.customDepthMaterial = bahanDalam;
    bayanganKasar(jala);
    const asal = [0, 0, 0];
    return {
      objek: jala, bahan,
      set jumlah(n) { g.instanceCount = Math.min(n, maks); },
      warnai(i, warna) { palet.set(paletTetap(warna), i * jumlahBagian * 28); tP.needsUpdate = true; },
      pasang(i, pose, tinggi = 1) {
        const o = i * lebarT * 4, k = o + jumlahTulang * 12, e = k + Math.ceil(jumlahTulang / 4) * 4;
        gerakkan(pose, data.subarray(o, k), data.subarray(k, k + jumlahTulang), asal, tinggi);
        data[e] = asal[0]; data[e + 1] = asal[1]; data[e + 2] = asal[2];
        tT.needsUpdate = true;
      },
      // Orang ke-i pindah sejauh (dx, dy, dz) dengan pose terakhirnya, tanpa menghitung tulang.
      geser(i, dx, dy, dz) {
        const e = (i * lebarT + lebarT - 1) * 4;
        data[e] += dx; data[e + 1] += dy; data[e + 2] += dz;
        tT.needsUpdate = true;
      },
    };
  }

  return {
    buat, buatKerumunan, info,
    angin, // THREE.Vector3 angin dunia, boleh diubah kapan saja
    // Panggil saat fov atau resolusi render berubah: menjaga tongkat tetap minimal ~1 piksel.
    layar(fovDerajat, tinggiPiksel) { bersama.uPiksel.value = 2 * Math.tan(fovDerajat * Math.PI / 360) / tinggiPiksel; },
    waktu(t) { bersama.uWaktuK.value = t % (20 * Math.PI); }, // detik; panggil tiap langkah. Semua pengalinya di shader kelipatan 0,1, jadi lipatannya menyambung
    // Orang acak yang wajar dari benih.
    acak(benih) {
      const r = (k) => { const x = Math.sin((benih + 1) * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
      const nama = Object.keys(PAKAIAN).filter((n) => n !== 'pelatih'), pilih = (a, k) => a[Math.floor(r(k) * a.length)];
      const kecil = r(1) < 0.45, atas = PAKAIAN[pilih(nama, 0)], bawah = r(8) < 0.5 ? PAKAIAN[pilih(nama, 9)] : atas, kulit = pilih(KULIT, 10);
      return {
        warna: { ...atas, petak: r(22) < 0.3 ? null : r(22) < 0.6 ? [pilih(Object.keys(POLA), 23), atas.petak?.[1] ?? atas.jaket[1]] : atas.petak, celana: bawah.celana, sepatu: bawah.sepatu, helm: pilih(HELM, 17), kacamata: [pilih(['#17181b', '#17181b', '#d9dbdc', '#3a3d42', '#7c2a2a'], 18), r(19) < 0.75 ? '#17181b' : '#d9dbdc', null, pilih(LENSA, 20)], ski: PAKAIAN[pilih(nama, 11)].ski, kepala: [kulit[0], pilih(RAMBUT, 12), pilih(['#5c6b74', '#7a3b46', '#46617a', '#8d9296'], 13), kulit[1]] },
        varian: { kepala: r(2) < 0.85 ? 'helm' : 'kupluk', tudung: r(3) < 0.7, ransel: r(4) < 0.05, kuncir: kecil && r(5) < 0.6, muka: r(14) < 0.6, tiket: r(21) < 0.35 ? (0.7 + 0.7 * r(25)) * (r(24) < 0.5 ? 1 : -1) : 0, panjang: r(15) < 0.25 ? 0.02 + 0.04 * r(16) : r(15) > 0.6 ? -0.03 * r(16) : 0 },
        postur: { tinggi: kecil ? 0.90 + r(6) * 0.07 : 0.965 + r(6) * 0.075, gemuk: (r(7) - 0.35) * 0.03 },
      };
    },
  };
}
