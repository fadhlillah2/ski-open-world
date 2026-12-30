// Perakit benda resor: lift, stasiun, bangunan, rambu, jaring, gerbang lomba, taman, mesin. Semua ditempatkan lewat data.
import * as THREE from 'three';
import { t } from '../antarmuka/bahasa.js';
import { LEBAR_KAIN, kenaGerbang } from '../balap/senggol.js';
import { campur, derau, halus, jepit, qKali, qPutar, qSumbu } from '../fisika/mat.js';
import * as Bahan from './properti/bahan.js';
import * as Benda from './properti/benda.js';
import * as Wahana from './properti/wahana.js';
import * as Tulisan from './properti/tulisan.js';
import { JARI_MENARA, MENARA, PEPAT_STASIUN, RESEP } from './properti/resep.js';
import { muatModel } from './properti/model.js';
import { Bentuk } from './properti/bentuk.js';
import { pepatRumah } from './properti/bangunan.js';
import { Kawanan, besarWahana, siapkanPandangan, tampak } from './properti/kawanan.js';
import { buatTabrakan } from './properti/tabrakan.js';
import { tataResor } from './properti/tata.js';
import { GERBANG } from './properti/stasiun.js';

const PI = Math.PI, BAYANG = 230;
const warna = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const TINGKAT = Object.fromEntries(Object.entries(Tulisan.WARNA_TINGKAT).map(([k, v]) => [k, warna(v)]));
const CAT = { merah: warna(0xc4231f), biru: warna(0x1a5fb4), oranye: warna(0xe8590c), hitam: warna(0x17181b), hijau: warna(0x1f8a43), kuning: warna(0xe0a81a), putih: warna(0xe6e8ea) };
const TIANG_JARING = warna(0x3a3d42);
const KOTAK = [[-1, -1], [1, -1], [1, 1], [-1, 1]], BULAT = Array.from({ length: 20 }, (_, i) => [Math.cos(i * PI / 10), Math.sin(i * PI / 10)]);
const acak = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };

/**
 * @param {{scene, renderer, medan, lift, akar?: URL, akarHuruf?: URL, mutu?: {id}, data?: object[]}} o  lift = hasil buatSistemLift
 */
export async function buatProperti({ scene, renderer, medan, lift: sistem, tabrakan = buatTabrakan(), akar = new URL('../../aset/properti/', import.meta.url), akarHuruf = new URL('../../aset/huruf/', import.meta.url), mutu = { id: 'tinggi' }, data = tataResor(medan, sistem) }) {
  const [model] = await Promise.all([muatModel(new URL('model.bin', akar)), Bahan.muatTekstur(renderer, akar), Tulisan.siapkanHuruf(akarHuruf)]);
  const grup = new THREE.Group();
  grup.name = 'properti';
  grup.matrixAutoUpdate = false;
  scene.add(grup);
  const atlas = new Tulisan.AtlasTulisan(renderer);
  const bahan = {
    padat: Bahan.buatBahanPadat(), kaca: Bahan.buatBahanKaca(), tulisan: Bahan.buatBahanTulisan(atlas.tekstur),
    jaring: Bahan.buatBahanJaring(Tulisan.teksturJaring(renderer)), kabel: Bahan.buatBahanKabel(), rangka: Bahan.buatBahanKabel({ color: 0x24272b }), tali: Bahan.buatBahanKabel({ color: 0xffffff, vertexColors: true }), asap: Bahan.buatBahanAsap(),
  };
  const skalaJarak = { ringan: 1.7, sedang: 1.3, tinggi: 1, ultra: 0.7 }[mutu.id] ?? 1;
  const kawanan = new Map(), lentur = new Set(), asap = [], jaringBanyak = [];
  let waktu = 0;

  function ambil(nama) {
    let k = kawanan.get(nama);
    if (k) return k;
    const r = RESEP[nama], lod = [];
    r.sampai.forEach((sampai, i) => {
      const m = model(nama, i), bagian = [{ geometri: m.padat, bahan: bahan.padat, ...(i < (r.bayang ?? 9) ? {} : { bayang: false }) }];
      if (m.kaca) bagian.push({ geometri: m.kaca, bahan: bahan.kaca, bayang: false, urut: 4 });
      if (r.rangkaJauh && i === r.sampai.length - 1) {
        const rgb = r.warnaJauh ? warna(r.warnaJauh) : r.berwarna ? [1, 1, 1] : null;
        bagian.push({ geometri: geometriPita(r.rangkaJauh, rgb), bahan: rgb ? bahan.tali : bahan.rangka, bayang: false, urut: 2, polos: !!r.warnaJauh });
      }
      const awal = lod.at(-1)?.sampai ?? 0;
      // Di luar jangkauan peta bayangan, benda yang sama digambar tanpa bayangan.
      if (awal < BAYANG && sampai > BAYANG) lod.push({ bagian, sampai: BAYANG }, { bagian: bagian.map((b) => ({ ...b, bayang: false })), sampai });
      else lod.push({ bagian: awal >= BAYANG ? bagian.map((b) => ({ ...b, bayang: false })) : bagian, sampai });
    });
    k = new Kawanan(grup, { nama, lod, jari: r.jari, naik: r.naik, berwarna: r.berwarna, banyak: r.gerak ? 32 : 16, longgar: r.longgar, bayangSampai: r.bayangSampai });
    k.skalaJarak = skalaJarak;
    kawanan.set(nama, k);
    return k;
  }

  // ---------- matriks ----------
  const E = new Float32Array(16), P = [0, 0, 0], Q = [0, 0, 0, 1], q1 = [0, 0, 0, 1], v1 = [0, 0, 0], v2 = [0, 0, 0];
  function susun(p, q, s = 1, sy = s) {
    const [x, y, z, w] = q, x2 = x + x, y2 = y + y, z2 = z + z;
    E[0] = (1 - y * y2 - z * z2) * s; E[1] = (x * y2 + w * z2) * s; E[2] = (x * z2 - w * y2) * s; E[3] = 0;
    E[4] = (x * y2 - w * z2) * sy; E[5] = (1 - x * x2 - z * z2) * sy; E[6] = (y * z2 + w * x2) * sy; E[7] = 0;
    E[8] = (x * z2 + w * y2) * s; E[9] = (y * z2 - w * x2) * s; E[10] = (1 - x * x2 - y * y2) * s; E[11] = 0;
    E[12] = p[0]; E[13] = p[1]; E[14] = p[2]; E[15] = 1;
    return E;
  }
  // Salju yang lebih tinggi dari lantai balai menembusnya: titik lantai itu dinaikkan mengikuti salju.
  function ratakanLantai(k, x, y, z, ry) {
    const c = Math.cos(ry), s = Math.sin(ry);
    for (const g of new Set(k.lod.map((l) => l.jala[0].geometry))) {
      const p = g.attributes.position.array, n = g.attributes.normal.array;
      for (let i = 0, j = 0; i < p.length; i += 3, j += 4) if (n[j + 1] > 120 && Math.abs(p[i + 1] - 0.015) < 0.002) p[i + 1] = Math.max(0.015, Y(x + c * p[i] + s * p[i + 2], z - s * p[i] + c * p[i + 2]) - y + 0.01);
    }
  }
  const tegak = (x, y, z, ry, s = 1, sy = s) => { P[0] = x; P[1] = y; P[2] = z; return susun(P, qSumbu(Q, 0, 1, 0, ry), s, sy); };

  // ---------- pegangan: semua yang dipasang bersama, supaya bisa dibuang bersama ----------
  function buatPegangan() {
    return { isi: [], jala: [], padat: [], lentur: [], asap: [], tulis: [] };
  }
  function taruh(h, nama, x, y, z, ry, rgb = null, s = 1, sy = s) {
    const r = RESEP[nama], k = ambil(nama), i = k.tambah(tegak(x, y, z, ry + (r.balik ? PI : 0), s, sy), ...(rgb ?? [1, 1, 1]));
    h.isi.push([k, i]);
    return i;
  }
  function pepat(h, jenis, x, z, ry, daftar, id) {
    const c = Math.cos(ry), s = Math.sin(ry);
    for (const [dx, dz, hw, hd, r, tinggi] of daftar) h.padat.push(tabrakan.tambah({ x: x + dx * c + dz * s, z: z - dx * s + dz * c, arah: ry, hw, hd, r, jenis, tinggi, ...(id === undefined ? {} : { id }) }));
  }
  // Ruang beratap di kerangka benda: pusat (dx, dz), setengah lebar, tinggi atap, setengah panjang.
  let nRuang = 0;
  function naungi(x, y, z, ry, dx, dz, hw, atap, hd) {
    const { value } = Bahan.uniformProperti.uRuang;
    value[nRuang++ % value.length].fromArray(tegak(x, y, z, ry)).multiply(new THREE.Matrix4().makeScale(hw, atap, hd).setPosition(dx, 0, dz)).invert();
  }
  // Lembar bertulisan: pusat, arah hadap, ukuran, petak atlas.
  function lembar(h, x, y, z, ry, w, t, uv, sudut = KOTAK) { const l = { x, y, z, ry, w, t, uv, sudut }; h.tulis.push(l); return l; }
  // Lembar di kerangka benda: (dx, dy, dz) dari asal benda berarah ry, menghadap -Z benda bila hadap=0.
  function lembarDi(h, x, y, z, ry, dx, dy, dz, hadap, w, t, uv, sudut) {
    const c = Math.cos(ry), s = Math.sin(ry);
    return lembar(h, x + dx * c + dz * s, y + dy, z - dx * s + dz * c, ry + hadap, w, t, uv, sudut);
  }
  function satukanTulisan(h) {
    const petak = new Map();
    for (const t of h.tulis) { const k = `${Math.floor(t.x / 160)},${Math.floor(t.z / 160)}`; if (!petak.has(k)) petak.set(k, []); petak.get(k).push(t); }
    for (const a of petak.values()) {
      const pos = [], nor = [], uv = [], ix = [];
      for (const l of a) {
        const { x, y, z, ry, w, t, uv: [u0, v0, u1, v1], sudut } = l;
        l.awal = pos.length / 3;
        // Muka menghadap (-sin, -cos); kanan pembaca = (-cos, sin).
        const nx = -Math.sin(ry), nz = -Math.cos(ry), kx = -Math.cos(ry), kz = Math.sin(ry), k = pos.length / 3;
        for (const [a2, b2] of sudut) { pos.push(x + kx * a2 * w / 2, y + b2 * t / 2, z + kz * a2 * w / 2); nor.push(nx, 0, nz); uv.push(u0 + (u1 - u0) * (a2 + 1) / 2, v0 + (v1 - v0) * (b2 + 1) / 2); }
        for (let i = 2; i < sudut.length; i++) ix.push(k, k + i - 1, k + i);
      }
      const { position } = jalaBaru(h, { position: [pos, 3], normal: [nor, 3], uv: [uv, 2] }, ix, bahan.tulisan, 420).geometry.attributes;
      for (const l of a) { l.titik = position; l.asal = position.array.slice(l.awal * 3, (l.awal + l.sudut.length) * 3); }
    }
    h.tulis = [];
  }
  function geometriDari(atribut, ix) {
    const g = new THREE.BufferGeometry();
    for (const [n, [a, u]] of Object.entries(atribut)) g.setAttribute(n, new THREE.Float32BufferAttribute(a, u));
    g.setIndex(ix);
    return g;
  }
  const jalaBaru = (h, atribut, ix, bahanJala, sampai, opsi) => jalaDari(h, geometriDari(atribut, ix), bahanJala, sampai, opsi);
  function jalaDari(h, g, bahanJala, sampai, { dari = 0, bayang = false, urut = 0 } = {}) {
    const m = new THREE.Mesh(g, bahanJala);
    if (!g.boundingSphere) g.computeBoundingSphere();
    m.matrixAutoUpdate = false; m.castShadow = bayang; m.receiveShadow = !bahanJala.transparent; m.renderOrder = urut; m.name = bahanJala.name;
    m.userData = { dari, sampai, pusat: g.boundingSphere.center, jari: g.boundingSphere.radius };
    grup.add(m);
    h.jala.push(m); jaringBanyak.push(m);
    return m;
  }
  // Pita kabel mengikuti titik, semua [titik, jari] dalam satu geometri; rgb hanya untuk bahan.tali.
  const pitaKabel = (h, daftar, rgb, sampai) => jalaDari(h, geometriPita(daftar, rgb), rgb ? bahan.tali : bahan.kabel, sampai, { urut: 2 });
  function geometriPita(daftar, rgb) {
    const pos = [], nor = [], garis = [], warnaV = [], ix = [];
    let s = 0;
    for (const [titik, jari] of daftar) titik.forEach((p, i) => {
      const a = titik[Math.max(0, i - 1)], b = titik[Math.min(titik.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
      if (i) s += Math.hypot(p[0] - titik[i - 1][0], p[1] - titik[i - 1][1], p[2] - titik[i - 1][2]);
      for (const sisi of [-1, 1]) { pos.push(...p); nor.push((b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l); garis.push(sisi, jari, s, 0); if (rgb) warnaV.push(...rgb); }
      if (i) { const k = pos.length / 3 - 2; ix.push(k - 2, k - 1, k + 1, k - 2, k + 1, k); }
    });
    return geometriDari({ position: [pos, 3], normal: [nor, 3], garis: [garis, 4], ...(rgb ? { color: [warnaV, 3] } : {}) }, ix);
  }

  // ---------- benda lentur (tiang tepi, tiang slalom, panel gerbang) ----------
  function buatLentur(h, o) {
    const b = { sudut: 0, laju: 0, dx: 0, dz: 1, bangun: false, w: 9, redam: 0.2, tinggi: 1.8, lebar: 0, ...o };
    h.lentur.push(b); lentur.add(b);
    return b;
  }
  const bergerak = new Set();
  function rebahkan(b) {
    // Sumbu rebah = atas x arah dorong; dipasang di kaki.
    qKali(Q, qSumbu(q1, b.dz, 0, -b.dx, b.sudut), qSumbu(Q, 0, 1, 0, b.ry));
    P[0] = b.x; P[1] = b.y; P[2] = b.z;
    const m = susun(P, Q);
    for (const [k, i, dx] of b.bagian) {
      if (dx) { v1[0] = dx; v1[1] = 0; v1[2] = 0; qPutar(v2, Q, v1); m[12] = b.x + v2[0]; m[13] = b.y + v2[1]; m[14] = b.z + v2[2]; } else { m[12] = b.x; m[13] = b.y; m[14] = b.z; }
      k.matriks.set(m, i * 16); k.kotor = true;
    }
    // Nomor di cakramnya ikut rebah; q1 masih berisi putaran rebah.
    if (b.lembar) {
      const { titik, asal, awal } = b.lembar;
      for (let i = 0; i < asal.length; i += 3) { v1[0] = asal[i] - b.x; v1[1] = asal[i + 1] - b.y; v1[2] = asal[i + 2] - b.z; qPutar(v2, q1, v1); titik.setXYZ(awal + i / 3, b.x + v2[0], b.y + v2[1], b.z + v2[2]); }
      titik.needsUpdate = true;
    }
  }
  function langkahLentur(dt) {
    for (const b of bergerak) {
      for (let sisa = Math.min(dt, 0.1); sisa > 1e-6; sisa -= 1 / 240) {
        const h = Math.min(sisa, 1 / 240);
        b.laju += (-b.w * b.w * Math.sin(b.sudut) - 2 * b.redam * b.w * b.laju) * h;
        b.sudut += b.laju * h;
        if (Math.abs(b.sudut) > 1.5) { b.sudut = 1.5 * Math.sign(b.sudut); b.laju *= -0.25; }
      }
      if (Math.abs(b.sudut) < 0.002 && Math.abs(b.laju) < 0.02) { b.sudut = 0; b.laju = 0; bergerak.delete(b); }
      rebahkan(b);
    }
  }

  // ---------- pemasang per jenis ----------
  const jalurDari = new Map((medan.jalur ?? []).map((j) => [j.id, j]));
  const tiangJalur = new Map();
  for (const r of medan.rambu ?? []) if (r.jenis === 'tiang') tiangJalur.set(r.jalur, [...(tiangJalur.get(r.jalur) ?? []), r]);
  // Nomor urut cakram, 1 di ujung bawah jalur, dari nomor tiangnya.
  const urutCakram = (jalur, nomor) => Math.ceil((Math.max(...(tiangJalur.get(jalur) ?? [{ nomor }]).map((r) => r.nomor)) - nomor) / 8) + 1;
  const Y = (x, z) => medan.tinggi(x, z);

  function rel(h, o) {
    const dx = -Math.sin(o.arah), dz = -Math.cos(o.arah), y = Y(o.x, o.z), L = o.panjang ?? 6;
    const tanah = (s) => Y(o.x + dx * s, o.z + dz * s) - y;
    const atas = (s) => (o.y0 !== undefined ? o.y0 + ((o.y1 ?? o.y0) - o.y0) * jepit(s / L, 0, 1) - y : tanah(s) + (o.tinggi ?? 0.4));
    const m = new THREE.Matrix4().fromArray(tegak(o.x, y, o.z, o.arah));
    [[0, 0, 45], [1, 45, 500]].forEach(([lod, dari, sampai]) => { const g = Benda.fiturTaman(o, atas, tanah, lod).geometri(); g.applyMatrix4(m); g.computeBoundingSphere(); jalaDari(h, g, bahan.padat, sampai, { dari, bayang: lod === 0 }); });
    // Padat dari samping saja: 0,28 m teratas dan pangkalnya bebas (dari salju orang masih boleh naik sampai 0,9 m), jadi fisika/ski.js menaikkan orang persis seperti tanpa kotak ini.
    const awal = 1.2, panjang = L - awal - 0.35, n = Math.ceil(panjang / 0.5), pj = panjang / n; // ruas pendek: tingginya dihitung dari salju di tengah ruas
    for (let i = 0; i < n; i++) { const s = awal + (i + 0.5) * pj; pepat(h, 'rel', o.x + dx * s, o.z + dz * s, o.arah, [[0, 0, Math.max(0.03, (o.lebar ?? 0.12) / 2 - 0.08), pj / 2, 0, Math.max(0.06, Math.min(atas(s - pj / 2), atas(s + pj / 2)) - tanah(s) - 0.28)]]); }
  }
  function rumahTaruh(h, o) {
    const nama = o.jenis === 'chalet' ? ['chalet', 'chaletB', 'chaletC'][Math.floor(acak(o.x, o.z) * 3)] : o.jenis, r = RESEP[nama].rumah;
    const ry = o.arah + PI, c = Math.cos(ry), s = Math.sin(ry), w = r.W / 2, d = r.D / 2;
    let y = 0;
    for (const [a, b] of [[0, 0], [w, d], [-w, d], [w, -d], [-w, -d]]) y += Y(o.x + a * c + b * s, o.z - a * s + b * c) / 5;
    y = Math.max(y, Y(o.x + d * s, o.z + d * c) - 0.35);
    // Lantai teras di atas salju di kedua sudut depannya.
    if (r.teras) for (const a of [-r.teras.lb / 2, r.teras.lb / 2]) { const b = d + r.teras.pj; y = Math.max(y, Y(o.x + a * c + b * s, o.z - a * s + b * c) - r.soket + 0.12); }
    y -= 0.06;
    taruh(h, nama, o.x, y, o.z, o.arah);
    pepat(h, 'bangunan', o.x, o.z, ry, pepatRumah(r), o.nama);
    for (const [fx, fz] of r.cerobong ?? [[-0.22, -0.2]]) {
      const a = fx * r.W, b = fz * r.D, puncak = r.soket + r.lantai * (r.tinggiLantai ?? 2.7) + w * (r.miring ?? 0.42);
      if (acak(o.x + fx, o.z) < 0.75) { const q = { x: o.x + a * c + b * s, y: y + puncak + 1.85, z: o.z - a * s + b * c, benih: acak(o.z, o.x) * 100 }; h.asap.push(q); asap.push(q); }
    }
    if (o.nama && o.jenis !== 'chalet' && o.jenis !== 'gubuk') lembarDi(h, o.x, y, o.z, ry, r.pintu ? -2.6 : 0, r.soket + (r.lantai > 1 ? 2.62 : 2.72), d + 0.12 + (r.lantai > 1 ? 0.12 : 0), PI, 4.4, 0.5, Tulisan.teksPolos(atlas, t(o.nama).toUpperCase(), { w: 704, h: 80, latar: '#3a2415', warna: '#f3e7cf' }));
    else if (o.nama && o.jenis === 'gubuk') lembarDi(h, o.x, y, o.z, ry, 0, r.soket + 2.42 + 0.12, d + 0.17, PI, 1.7, 0.24, Tulisan.teksPolos(atlas, t(o.nama).toUpperCase(), { w: 420, h: 60, latar: '#3a2415', warna: '#f3e7cf' }));
  }
  // Jaring pengaman seperti yang lama berdiri di gunung: tiang miring, kain kendur dan menggelembung, sebagian ruas rebah, kaki tertimbun.
  // Semua ragam diambil dari letak dunia, jadi dua bentangan yang menyambung bertemu tepat. Tabrakannya tetap garis lurus semula.
  function jaring(h, o) {
    const rgb = CAT[o.warna ?? 'oranye'], T = o.tinggi ?? 1.75, n = o.garis.length, KOLOM = 6, BARIS = 4;
    const pos = [], nor = [], uv = [], w = [], ix = [], atas = [], bawah = [], q = new THREE.Quaternion(), putar = new THREE.Quaternion(), arah = new THREE.Vector3(), lintang = new THREE.Vector3(), tegakLurus = new THREE.Vector3(0, 1, 0);
    // Ujung lepas: kain digulung di tiang terakhir atau turun ke salju.
    const lepas = [!o.sambung, !o.lanjut], gulung = [0, n - 1].map((i) => acak(o.garis[i][1], o.garis[i][0]) < 0.5);
    const tiang = o.garis.map(([x0, z0], i) => {
      const a = o.garis[Math.max(0, i - 1)], b = o.garis[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
      const u = acak(x0, z0), v = acak(z0, x0), geser = i && i < n - 1 ? (u - 0.5) * 0.9 : 0, x = x0 + tx * geser, z = z0 + tz * geser, y = Y(x, z);
      const rebah = Math.max(0, derau(x0 * 0.043 + z0 * 0.037, 71) - 0.35) * 1.5, turun = Y(x + tz * 2, z - tx * 2) < Y(x - tz * 2, z + tx * 2) ? 1 : -1;
      const samping = turun * rebah + (v - 0.5) * 0.3, maju = (acak(x0 + 3, z0) - 0.5) * 0.24;
      arah.set(tz * samping + tx * maju, 1, -tx * samping + tz * maju).normalize();
      const ujung = i === 0 ? 0 : i === n - 1 ? 1 : -1, habis = ujung >= 0 && lepas[ujung] && !gulung[ujung];
      return { x, y, z, tx, tz, rebah, V: [arah.x * T, arah.y * T, arah.z * T], kain: habis ? 0.06 : acak(x0, z0 + 5) < 0.12 ? 0.5 : 0.9 + 0.1 * v, habis, u, benam: 0.28 * v * v };
    });
    const k = ambil('tiangJaring');
    tiang.forEach((t, i) => {
      if (t.habis || (i === 0 && o.sambung)) return; // tiang bersama sudah dipasang bentangan sebelumnya
      q.setFromUnitVectors(tegakLurus, arah.set(...t.V).normalize()).multiply(putar.setFromAxisAngle(tegakLurus, Math.atan2(-t.tz, t.tx)));
      P[0] = t.x; P[1] = t.y - t.benam; P[2] = t.z;
      h.isi.push([k, k.tambah(susun(P, q.toArray(), 1.35, 1.1), ...TIANG_JARING)]);
    });
    // Normal kain ke atas: anyaman tembus cahaya, jadi terangnya sama dari kedua sisi.
    const lembarKain = (kolom, baris, titik) => {
      const k0 = pos.length / 3;
      for (let i = 0; i <= kolom; i++) for (let j = 0; j <= baris; j++) { const [p, a, b, lebat] = titik(i / kolom, j / baris); pos.push(...p); nor.push(0, 1, 0); uv.push(a / 0.5, b / 0.5); w.push(...rgb, lebat); }
      for (let i = 0; i < kolom; i++) for (let j = 0; j < baris; j++) { const k = k0 + i * (baris + 1) + j, m = k + baris + 1; ix.push(k, m, m + 1, k, m + 1, k + 1); }
    };
    let s = 40 * tiang[0].u;
    const timbun = [];
    for (let i = 0; i + 1 < n; i++) {
      const a = tiang[i], b = tiang[i + 1], pj = Math.hypot(b.x - a.x, b.z - a.z), kendur = 0.06 + 0.42 * acak(a.x, b.z) ** 2;
      lembarKain(KOLOM, BARIS, (t, v) => {
        const x = campur(a.x, b.x, t), z = campur(a.z, b.z, t), k = x * 0.8 + z * 0.6, tx = campur(a.tx, b.tx, t), tz = campur(a.tz, b.tz, t), busur = 4 * t * (1 - t);
        const tinggi = v * campur(a.kain, b.kain, t), gembung = (0.3 * derau(k * 0.33, 72) + 0.09 * derau(k * 1.9 + v * 2.3, 73)) * Math.sin(PI * Math.min(1, v * 1.15)) * (0.35 + 0.65 * busur);
        const y = Y(x, z) - 0.1 + campur(a.V[1], b.V[1], t) * tinggi - (kendur * busur + 0.05 * derau(k * 1.3, 74) * busur) * v * v;
        const p = [x + campur(a.V[0], b.V[0], t) * tinggi + tz * gembung, y, z + campur(a.V[2], b.V[2], t) * tinggi - tx * gembung];
        if (v === 1) atas.push(p); else if (v === 0) bawah.push([p[0], p[1] + 0.12, p[2]]);
        return [p, s + pj * t, v * T, Math.max(0.55, 1.05 + 0.75 * derau(k * 0.21 + v * 0.5, 75) + 0.35 * (1 - busur) + 0.5 * Math.min(1, kendur * 2) * v)];
      });
      for (let c = 0; c < 3; c++) { const t = c / 3; timbun.push([campur(a.x, b.x, t), campur(a.z, b.z, t), a.tx, a.tz, a.rebah]); }
      s += pj;
      const [x, z] = o.garis[i + 1], [px, pz] = o.garis[i];
      h.padat.push(tabrakan.tambah({ x: (x + px) / 2, z: (z + pz) / 2, arah: Math.atan2(-(x - px), -(z - pz)), hw: 0.03, hd: Math.hypot(x - px, z - pz) / 2, r: 0.02, jenis: 'jaring', tinggi: T }));
    }
    const akhir = tiang[n - 1]; timbun.push([akhir.x, akhir.z, akhir.tx, akhir.tz, akhir.rebah]);
    for (const e of [0, 1]) if (lepas[e] && gulung[e]) {
      const t = tiang[e ? n - 1 : 0];
      lembarKain(7, 4, (u, v) => { const a = u * 2 * PI, r = (0.2 + 0.06 * Math.sin(a * 3 + v * 5)) * (0.7 + 0.6 * Math.sin(PI * v)), g = v * 0.86; return [[t.x + t.V[0] * g + Math.cos(a) * r, t.y - 0.05 + t.V[1] * g, t.z + t.V[2] * g + Math.sin(a) * r], u * 0.9, v * T, 2.6]; });
    }
    jalaBaru(h, { position: [pos, 3], normal: [nor, 3], uv: [uv, 2], color: [w, 4] }, ix, bahan.jaring, 450, { urut: 3 });
    pitaKabel(h, [[atas, 0.011], [bawah, 0.009]], rgb.map((c) => c * 0.75), 450);
    // Timbunan salju di kaki: punggungnya naik turun dan menipis di ujung lepas.
    const LINTANG = [[-0.8, 0], [-0.3, 0.72], [0.02, 1], [0.34, 0.6], [1, 0]], m = timbun.length, kisi = timbun.map(([x, z, tx, tz, rebah], i) => {
      const k = x * 0.8 + z * 0.6, tepi = Math.min(1, lepas[0] ? i / 4 : 1, lepas[1] ? (m - 1 - i) / 4 : 1);
      const tebal = (0.1 + 0.6 * Math.max(0, 0.35 + 0.8 * derau(k * 0.16, 76)) * (0.7 + 0.5 * derau(k * 0.9, 77)) + 0.3 * rebah) * tepi;
      return LINTANG.map(([d, t]) => { const px = x + tz * d * (0.5 + tebal), pz = z - tx * d * (0.5 + tebal); return [px, Y(px, pz) + t * tebal - 0.06, pz]; });
    });
    const salju = new Bentuk().pakai('salju', 0xe1e5ea, { salju: 0.4 });
    kisi.forEach((baris, i) => baris.forEach((p, j) => {
      const a = kisi[Math.max(0, i - 1)][j], b = kisi[Math.min(m - 1, i + 1)][j], c = baris[Math.max(0, j - 1)], d = baris[Math.min(4, j + 1)];
      arah.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(lintang.set(d[0] - c[0], d[1] - c[1], d[2] - c[2])).normalize();
      const k = salju.titik(...p, arah.x, arah.y, arah.z, i * 0.83, j * 0.35);
      if (i && j) { salju.segi(k - 6, k - 1, k); salju.segi(k - 6, k, k - 5); }
    }));
    jalaDari(h, salju.geometri(), bahan.padat, 320);
  }
  function gerbangPanel(h, o, x, z, rgb) {
    const y = Y(x, z), kTiang = ambil('slalom'), kKain = ambil('kain'), g = LEBAR_KAIN / 2, bagian = [];
    for (const dx of [-g, g]) { const i = taruh(h, 'slalom', x, y, z, o.arah, rgb); bagian.push([kTiang, i, dx]); }
    bagian.push([kKain, taruh(h, 'kain', x, y, z, o.arah, rgb), 0]);
    const b = buatLentur(h, { jenis: 'gerbang', id: o.id ?? null, x, y, z, ry: o.arah, bagian, w: 8, redam: 0.22, lebar: g });
    rebahkan(b);
  }
  const tulisanGawang = (o) => Tulisan.teksPolos(atlas, t(o.teks ?? 'FINIS'), { w: Math.min(1000, Math.round(((o.lebar ?? 10) - 0.5) * 96)), h: 96, latar: '#93211e' });
  const PASANG = {
    tiang(h, o) {
      const j = jalurDari.get(o.jalur), rgb = o.warna ? CAT[o.warna] : TINGKAT[j?.tingkat ?? 'biru'], y = Y(o.x, o.z), bagian = [[ambil('tiang'), taruh(h, 'tiang', o.x, y, o.z, o.arah, rgb), 0]];
      if (o.sisi === 'kanan') bagian.push([ambil('ujung'), taruh(h, 'ujung', o.x, y, o.z, o.arah), 0]);
      let lembar = null;
      if (j && o.sisi === 'kanan' && o.nomor % 8 === 2) {
        bagian.push([ambil('cakram'), taruh(h, 'cakram', o.x, y, o.z, o.arah, rgb), 0]);
        lembar = lembarDi(h, o.x, y, o.z, o.arah, 0, 1.72, 0.055, PI, 0.46, 0.46, Tulisan.cakramJalur(atlas, j, urutCakram(o.jalur, o.nomor)), BULAT);
      }
      buatLentur(h, { lembar, jenis: 'tiang', id: o.id ?? null, x: o.x, y, z: o.z, ry: o.arah, bagian, w: 11, redam: 0.16 });
    },
    patok(h, o) { PASANG.tiang(h, { warna: 'oranye', ...o }); },
    papan(h, o) {
      const n = o.baris.length, y = Y(o.x, o.z);
      taruh(h, `papan${n}`, o.x, y, o.z, o.arah);
      pepat(h, 'papan', o.x, o.z, o.arah, RESEP[`papan${n}`].pepat);
      o.baris.forEach((b, i) => {
        const uv = b.lift ? Tulisan.papanLift(atlas, sistem.ambilLift(b.lift), b.panah) : Tulisan.papanJalur(atlas, jalurDari.get(b.jalur), b.panah);
        lembarDi(h, o.x, y, o.z, o.arah, 0, Benda.PAPAN.y - i * Benda.PAPAN.jarak, -0.041, 0, Benda.PAPAN.w, Benda.PAPAN.h, uv);
      });
    },
    peta(h, o) {
      const y = Y(o.x, o.z);
      taruh(h, 'peta', o.x, y, o.z, o.arah); pepat(h, 'papan', o.x, o.z, o.arah, RESEP.peta.pepat);
      if (medan.jalur?.length) lembarDi(h, o.x, y, o.z, o.arah, 0, 1.85, -0.02, 0, 3.1, 2.046, Tulisan.petaResor(atlas, medan));
    },
    awas(h, o) {
      const y = Y(o.x, o.z), dy = o.tinggi ? o.tinggi - 1.85 : 0;
      taruh(h, 'awas', o.x, y + dy, o.z, o.arah); if (dy > 0.6) taruh(h, 'awas', o.x, y + dy - 1.2, o.z, o.arah);
      pepat(h, 'papan', o.x, o.z, o.arah, RESEP.awas.pepat);
      lembarDi(h, o.x, y + dy, o.z, o.arah, 0, 1.85, -0.029, 0, 0.6, 0.733, Tulisan.papanAwas(atlas, o.isi ?? 'lain'));
    },
    bundar(h, o) {
      // Bernomor sama dengan cakram di tiang terdekat.
      const y = Y(o.x, o.z), j = jalurDari.get(o.jalur), jauh = (r) => Math.hypot(r.x - o.x, r.z - o.z);
      const dekat = (tiangJalur.get(o.jalur) ?? [{ nomor: 0 }]).reduce((a, b) => (jauh(b) < jauh(a) ? b : a)), urut = urutCakram(o.jalur, dekat.nomor);
      taruh(h, 'bundar', o.x, y, o.z, o.arah, TINGKAT[j.tingkat]); pepat(h, 'papan', o.x, o.z, o.arah, RESEP.bundar.pepat);
      lembarDi(h, o.x, y, o.z, o.arah, 0, Benda.BUNDAR.y, 0.074, PI, 2 * Benda.BUNDAR.r * 0.93, 2 * Benda.BUNDAR.r * 0.93, Tulisan.cakramJalur(atlas, j, urut), BULAT);
    },
    umbul(h, o) { taruh(h, 'umbul', o.x, Y(o.x, o.z), o.z, o.arah, CAT[o.warna]); pepat(h, 'papan', o.x, o.z, o.arah, RESEP.umbul.pepat); },
    spandukAwas(h, o) {
      const y = Y(o.x, o.z), { w, h: t } = Benda.SPANDUK_AWAS;
      taruh(h, 'spandukAwas', o.x, y, o.z, o.arah); pepat(h, 'papan', o.x, o.z, o.arah, RESEP.spandukAwas.pepat);
      lembarDi(h, o.x, y, o.z, o.arah, 0, Benda.SPANDUK_AWAS.y - 0.02, -0.02, 0, w * 0.97, t * 0.93, Tulisan.spandukAwas(atlas));
    },
    jaring,
    pagarSalju(h, o) {
      const dx = Math.cos(o.arah), dz = -Math.sin(o.arah);
      for (let i = 0; i < (o.ruas ?? 6); i++) { const x = o.x + dx * 2.5 * i, z = o.z + dz * 2.5 * i, y = (Y(x, z) + Y(x + dx * 2.5, z + dz * 2.5)) / 2; taruh(h, 'pagarSalju', x, y, z, o.arah); pepat(h, 'pagar', x, z, o.arah, RESEP.pagarSalju.pepat); }
    },
    // Gerbang raksasa: panel dalam di (x,z), panel luar sejauh `lebar` ke sisi `luar` (+1 kanan arah lomba).
    gerbang(h, o) {
      const rgb = CAT[o.warna ?? 'merah'], c = Math.cos(o.arah), s = Math.sin(o.arah), l = (o.luar ?? 1) * (o.lebar ?? 6);
      gerbangPanel(h, o, o.x, o.z, rgb);
      gerbangPanel(h, o, o.x + c * l, o.z - s * l, rgb);
    },
    slalom(h, o) {
      const y = Y(o.x, o.z);
      buatLentur(h, { jenis: 'slalom', id: o.id ?? null, x: o.x, y, z: o.z, ry: o.arah ?? 0, bagian: [[ambil('slalom'), taruh(h, 'slalom', o.x, y, o.z, o.arah ?? 0, CAT[o.warna ?? 'merah']), 0]], w: 10, redam: 0.2 });
    },
    // Gawang start/finis melintang jalur, arah = arah laju pembalap.
    gawang(h, o) {
      const L = o.lebar ?? 10, T = o.tinggi ?? 4.2, kaki = [-1, 1].map((k) => Y(o.x + Math.cos(o.arah) * k * L / 2, o.z - Math.sin(o.arah) * k * L / 2)), y = Math.max(Y(o.x, o.z), ...kaki.map((k) => k - 0.3));
      const m = new THREE.Matrix4().fromArray(tegak(o.x, y, o.z, o.arah)), naik = Math.max(0, Y(o.x + Math.sin(o.arah) * 4, o.z + Math.cos(o.arah) * 4) - y);
      [[0, 0, 60], [1, 60, 900]].forEach(([lod, dari, sampai]) => { const g = Benda.gawang(L, T, !!o.pondok, kaki.map((k) => k - y), naik)(lod).geometri(); g.applyMatrix4(m); g.computeBoundingSphere(); jalaDari(h, g, bahan.padat, sampai, { dari, bayang: true }); });
      if (o.pondok) naungi(o.x, y, o.z, o.arah, 0, 2.1, 1.66, 2.35 + 0.95 * naik, 1.85);
      const uv = tulisanGawang(o);
      for (const [dz, hadap] of [[0.195, PI], [-0.195, 0]]) lembarDi(h, o.x, y, o.z, o.arah, 0, T - 0.2, dz, hadap, L - 0.5, 1.0, uv);
      pepat(h, 'gawang', o.x, o.z, o.arah, [[-L / 2, 0, 0.31, 0.31, 0, T], [L / 2, 0, 0.31, 0.31, 0, T], ...(o.pondok ? [[-1.6, 2.1, 0.06, 1.5, 0, 2.5], [1.6, 2.1, 0.06, 1.5, 0, 2.5]] : [])]);
    },
    rail: rel, box: rel,
    pondok: rumahTaruh, kafe: rumahTaruh, gubuk: rumahTaruh, chalet: rumahTaruh,
  };
  // Meriam salju berdiri di atas rodanya, jadi miring mengikuti lereng.
  PASANG.meriamSalju = (h, o) => {
    const i = taruh(h, 'meriamSalju', o.x, Y(o.x, o.z), o.z, o.arah), n = medan.normal(o.x, o.z), l = Math.hypot(n[0], n[2]);
    if (l > 1e-4) qKali(Q, qSumbu(q1, n[2] / l, 0, -n[0] / l, Math.atan2(l, n[1])), qSumbu(Q, 0, 1, 0, o.arah));
    ambil('meriamSalju').ubah(i, susun(P, Q));
    pepat(h, 'meriamSalju', o.x, o.z, o.arah, RESEP.meriamSalju.pepat);
  };
  // Benda berdiri tunggal tanpa urusan khusus.
  for (const n of ['tombakSalju', 'bangku', 'meja', 'rakSki', 'rakSkiB', 'penggiling']) PASANG[n] = (h, o) => { taruh(h, n, o.x, Y(o.x, o.z), o.z, o.arah); pepat(h, n, o.x, o.z, o.arah, RESEP[n].pepat); };

  function pasang(daftar) {
    const h = buatPegangan();
    for (const o of daftar) { if (!PASANG[o.jenis]) throw new Error(`Jenis properti tidak dikenal: ${o.jenis}`); PASANG[o.jenis](h, o); }
    satukanTulisan(h);
    return h;
  }
  function buang(h) {
    for (const [k, i] of h.isi) k.buang(i);
    for (const m of h.jala) { grup.remove(m); m.geometry.dispose(); jaringBanyak.splice(jaringBanyak.indexOf(m), 1); }
    for (const b of h.lentur) { lentur.delete(b); bergerak.delete(b); }
    for (const q of h.asap) asap.splice(asap.indexOf(q), 1);
    tabrakan.buang(h.padat);
  }

  // ---------- lift ----------
  const roda = [], lengan = [], kabel = [], tetap = buatPegangan();
  for (const l of sistem.lift) {
    const { J } = l;
    for (const [ujung, x, z, ry, y] of [[0, l.data.bawah.x, l.data.bawah.z, l.arah, l.yBawah - J.hS], [1, l.data.atas.x, l.data.atas.z, l.arah + PI, l.yAtas - J.hS]]) {
      taruh(tetap, `stasiun-${l.jenis}-${ujung}`, x, y, z, ry);
      if (l.jenis !== 'gondola') roda.push({ k: ambil(l.jenis === 'kursi' ? 'roda28' : 'roda16'), x, y: y + (l.jenis === 'kursi' ? 4.5 : 4.78), z, laju: l.laju / J.g });
      const nama = t(l.nama).toUpperCase(), cermin = ujung ? -1 : 1;
      if (l.jenis === 'gondola') {
        ratakanLantai(ambil(`stasiun-gondola-${ujung}`), x, y, z, ry);
        const c = Math.cos(ry), s = Math.sin(ry);
        Bahan.uniformProperti.uBalai.value[ujung].set(x + 1.3 * cermin * c - 7.65 * s, z - 1.3 * cermin * s - 7.65 * c, -s, -c);
        naungi(x, y, z, ry, 1.3 * cermin, -7.65, 7.4, 6.5, 15.8);
        const uv = Tulisan.teksPolos(atlas, nama, { w: 900, h: 110, latar: '#4a2e1a', warna: '#f3e7cf' });
        for (const [dz, hadap] of [[8.66, PI], [-23.91, 0]]) lembarDi(tetap, x, y, z, ry, 1.3 * cermin, 5.98, dz, hadap, 8.2, 1.0, uv);
      } else if (l.jenis === 'kursi') {
        const uv = Tulisan.teksPolos(atlas, nama, { w: 900, h: 90, latar: '#1b2126' });
        for (const [dx, hadap] of [[J.g + 1.362, -PI / 2], [-J.g - 1.362, PI / 2]]) lembarDi(tetap, x, y, z, ry, dx, J.hS + 0.42, -7.5, hadap, 3.9, 0.39, uv);
      } else if (!ujung) {
        const uv = Tulisan.teksPolos(atlas, nama, { w: 560, h: 100, latar: '#93211e' }); for (const [dx, hadap] of [[0.765, -PI / 2], [-0.765, PI / 2]]) lembarDi(tetap, x, y, z, ry, dx, J.hS + 0.52, -0.3, hadap, 1.8, 0.32, uv);
      }
      pepat(tetap, 'stasiun', x, z, ry, PEPAT_STASIUN[l.jenis][ujung]);
      if (!ujung && l.jenis !== 'gondola') for (const k of [-1, 1]) lengan.push({ l, x: l.x(J.gerbang + GERBANG.maju, J.g + k * GERBANG.lebar), y: y + GERBANG.tinggi, z: l.z(J.gerbang + GERBANG.maju, J.g + k * GERBANG.lebar), ry: k < 0 ? ry : ry + PI, balik: k > 0 });
    }
    const deret = new Kawanan(grup, { nama: `deret-${l.jenis}`, lod: [30, 110, BAYANG, 3000].map((sampai, i) => ({ sampai, bagian: [{ geometri: Wahana.pasangRoda(l.jenis, Math.min(i, 2)).geometri(), bahan: bahan.padat, bayang: i < 3 }] })), jari: 0.9, ...MENARA });
    deret.skalaJarak = skalaJarak;
    kawanan.set(deret.nama, deret);
    for (const m of l.menara) {
      const kepala = ambil(`kepala-${l.jenis}`);
      qKali(Q, qSumbu(Q, 0, 1, 0, m.arah), qSumbu(q1, 1, 0, 0, Math.atan(m.lereng)));
      P[0] = m.x; P[1] = m.y; P[2] = m.z;
      kepala.tambah(susun(P, Q));
      // Roda menyusur kabel sepasang-sepasang; di menara cekung ia menekan kabel dari atas.
      const cekung = l.jenis !== 'tarik' && l.tinggiKabel(m.s + 2.2) + l.tinggiKabel(m.s - 2.2) - 2 * m.y > 0.05 ? PI : 0;
      for (const dz of Wahana.pasanganRoda(l.jenis)) for (const sisi of [1, -1]) {
        const s = m.s + dz * Math.cos(Math.atan(m.lereng)), naik = Math.atan((l.tinggiKabel(s + 0.4) - l.tinggiKabel(s - 0.4)) / 0.8);
        qKali(Q, qSumbu(Q, 0, 1, 0, m.arah + (sisi > 0 ? 0 : PI)), qSumbu(q1, 1, 0, 0, sisi * naik + cekung));
        P[0] = l.x(s, sisi * J.g); P[1] = l.tinggiKabel(s); P[2] = l.z(s, sisi * J.g);
        deret.tambah(susun(P, Q));
      }
      const atas = m.y - (l.jenis === 'tarik' ? 0.95 : 1.42), n = Math.ceil((atas - m.dasar + 0.9) / Wahana.RUAS_MENARA);
      for (let i = 0; i < n; i++) taruh(tetap, `ruas-${l.jenis}`, m.x, atas - (i + 1) * Wahana.RUAS_MENARA, m.z, m.arah);
      taruh(tetap, `matras-${l.jenis}`, m.x, m.dasar, m.z, m.arah); taruh(tetap, 'gunduk', m.x, m.dasar, m.z, m.arah + m.s, null, 1 + JARI_MENARA[l.jenis] * 0.7);
      tetap.padat.push(tabrakan.tambah({ x: m.x, z: m.z, r: JARI_MENARA[l.jenis] + 0.32, jenis: 'menara', id: l.id, tinggi: 12 }));
      // Nomor menara di sisi yang terlihat penumpang.
      lembar(tetap, m.x + Math.sin(m.arah) * (JARI_MENARA[l.jenis] + 0.05), m.dasar + Math.min(6, (m.y - m.dasar) * 0.55), m.z + Math.cos(m.arah) * (JARI_MENARA[l.jenis] + 0.05), m.arah + PI, 0.42, 0.42, Tulisan.teksPolos(atlas, String(l.menara.indexOf(m) + 1), { w: 72, h: 72, latar: '#f1f2f0', warna: '#16181b' }));
    }
    // Kabel: dua sisi sepanjang jalur, lalu melingkari roda besar. Titiknya merapat di lengkung atas roda menara dan di mulut stasiun.
    const jari = { kursi: 0.021, gondola: 0.027, tarik: 0.012 }[l.jenis];
    const n = Math.ceil(l.L / 6), lekuk = [...l.menara.map((m) => m.s), l.pDatar, l.L - l.pDatar];
    const S = [...Array.from({ length: n + 1 }, (_, i) => (l.L * i) / n), ...lekuk.flatMap((s) => Array.from({ length: 13 }, (_, i) => s + (i - 6) * 0.45))].filter((s) => s >= 0 && s <= l.L).sort((a, b) => a - b);
    for (const sisi of [1, -1]) kabel.push([S.map((s) => [l.x(s, sisi * J.g), l.tinggiKabel(s), l.z(s, sisi * J.g)]), jari]);
    if (l.jenis === 'tarik') for (const [s0, y, arah] of [[0, l.yBawah, -1], [l.L, l.yAtas, 1]]) kabel.push([Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * PI; return [l.x(s0 + arah * J.g * Math.sin(a), J.g * Math.cos(a)), y, l.z(s0 + arah * J.g * Math.sin(a), J.g * Math.cos(a))]; }), jari]);
  }
  if (kabel.length) pitaKabel(tetap, kabel, null, 5000);
  satukanTulisan(tetap);
  tetap.data = pasang(data);

  // Tali T-bar: satu ruas satuan direntang per batang.
  const taliGeo = new THREE.BufferGeometry();
  taliGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0], 3));
  taliGeo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  taliGeo.setAttribute('garis', new THREE.Float32BufferAttribute([-1, 0.006, 0, 0, 1, 0.006, 0, 0, -1, 0.006, 0, 0, 1, 0.006, 0, 0], 4));
  taliGeo.setIndex([0, 1, 3, 0, 3, 2]);
  const tali = new Kawanan(grup, { nama: 'tali', lod: [{ bagian: [{ geometri: taliGeo, bahan: bahan.kabel, urut: 2 }], sampai: 350 }], jari: 5, naik: 0.5, banyak: 64 });
  kawanan.set('tali', tali);

  const W = sistem.lift.length ? sistem.wahana(sistem.lift[0], 0) : null;
  const qp = [0, 0, 0, 1], pa = [0, 0, 0], pb = [0, 0, 0], ob = { ...W, pos: [0, 0, 0], quat: [0, 0, 0, 1] };
  function geserLokal(o, w, x, y, z) { v1[0] = x; v1[1] = y; v1[2] = z; qPutar(o, w.quat, v1); o[0] += w.pos[0]; o[1] += w.pos[1]; o[2] += w.pos[2]; return o; }
  // Tiap wahana memegang tempat tetap di kawanannya: bagian pertama badannya, sisanya bagian kecil yang disembunyikan dari jauh.
  const BAGIAN = { kursi: ['kursi', 'palang'], gondola: ['gondola', 'daunKanan', 'daunKiri'], tarik: ['pegas', 'batang', 'tali'] };
  const armada = sistem.lift.map((l) => ({ l, kawan: BAGIAN[l.jenis].map((n) => (n === 'tali' ? tali : ambil(n))), sampai: RESEP[BAGIAN[l.jenis][1]].sampai.at(-1) + 6, isi: Array.from({ length: l.jumlah }, () => ({ jalan: Infinity, x: 0, y: 0, z: 0, kecil: null, no: null, besar: 1 })) }));
  function isiWahana(kamera) {
    const { x: kx, y: ky, z: kz } = kamera.position;
    for (const { l, kawan, sampai, isi } of armada) for (let i = 0; i < isi.length; i++) {
      const c = isi[i], jalan = sistem.waktu * l.laju, d = Math.hypot(c.x - kx, c.y - ky, c.z - kz);
      // Pergeseran di bawah setengah piksel, atau di luar pandangan, tidak perlu disusun ulang.
      // Kecuali bagian kecilnya baru masuk atau keluar jangkauan: kamera mode foto mendekat selagi wahana diam.
      const besar = besarWahana(d);
      if (Math.abs(jalan - c.jalan) < (d > 80 && !tampak(c.x, c.y, c.z, 8) ? 1.5 : d * 0.0004) && d * skalaJarak < sampai === c.kecil && Math.abs(besar - c.besar) < 0.02) continue;
      const w = sistem.wahana(l, i, l.jenis === 'tarik' ? ob : W);
      c.no ??= kawan.map((k) => k.tambah(E));
      c.jalan = jalan; c.besar = besar; [c.x, c.y, c.z] = w.pos;
      const kecil = Math.hypot(c.x - kx, c.y - ky, c.z - kz) * skalaJarak < sampai, [a, b, e] = kawan, [na, nb, ne] = c.no;
      if (besar > 0.02) a.ubah(na, susun(w.pos, w.quat, besar)); else a.sembunyikan(na);
      if (!kecil) { if (c.kecil !== false) for (let k = 1; k < kawan.length; k++) kawan[k].sembunyikan(c.no[k]); c.kecil = false; continue; }
      c.kecil = true;
      if (l.jenis === 'kursi') {
        qKali(qp, w.quat, qSumbu(q1, 1, 0, 0, (1 - w.palang) * Wahana.PALANG.buka));
        b.ubah(nb, susun(geserLokal(pa, w, ...Wahana.PALANG.poros), qp));
      } else if (l.jenis === 'gondola') {
        const u = w.pintu;
        b.ubah(nb, susun(geserLokal(pa, w, 0.07 * u, 0, -0.52 * u), w.quat)); e.ubah(ne, susun(geserLokal(pa, w, 0.07 * u, 0, 0.52 * u), w.quat));
      } else {
        b.ubah(nb, susun(w.batang.pos, w.batang.quat));
        geserLokal(pa, w, 0, Wahana.TALI_T, 0); geserLokal(pb, w.batang, 0, Wahana.BATANG_T, 0);
        // Ruas satuan sepanjang +Y: kolom kedua matriks = vektor tali.
        E.fill(0); E[0] = 1; E[10] = 1; E[4] = pa[0] - pb[0]; E[5] = pa[1] - pb[1]; E[6] = pa[2] - pb[2]; E[12] = pb[0]; E[13] = pb[1]; E[14] = pb[2]; E[15] = 1;
        e.ubah(ne, E);
      }
    }
    for (const n of ['roda28', 'roda16', 'lengan']) kawanan.get(n)?.kosongkan();
    for (const r of roda) r.k.tambah(tegak(r.x, r.y, r.z, (sistem.waktu * r.laju) % (2 * PI)));
    for (const g of lengan) {
      const u = sistem.bukaGerbang(g.l) * 1.45;
      // Di kursi lengannya terangkat: yang terayun ke depan tertabrak kursi yang memutar.
      if (g.l.jenis === 'kursi') { P[0] = g.x; P[1] = g.y; P[2] = g.z; ambil('lengan').tambah(susun(P, qKali(Q, qSumbu(Q, 0, 1, 0, g.ry), qSumbu(q1, 0, 0, 1, u)))); } else ambil('lengan').tambah(tegak(g.x, g.y, g.z, g.ry + (g.balik ? -1 : 1) * u));
    }
  }

  // ---------- asap cerobong ----------
  const GUMPAL = 16, muatAsap = 12;
  const ga = new THREE.InstancedBufferGeometry();
  ga.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  ga.setIndex([0, 1, 2, 0, 2, 3]);
  const aPusat = new THREE.InstancedBufferAttribute(new Float32Array(GUMPAL * muatAsap * 4), 4).setUsage(THREE.DynamicDrawUsage), aRupa = new THREE.InstancedBufferAttribute(new Float32Array(GUMPAL * muatAsap * 4), 4).setUsage(THREE.DynamicDrawUsage);
  ga.setAttribute('pusat', aPusat); ga.setAttribute('rupa', aRupa);
  const jalaAsap = new THREE.Mesh(ga, bahan.asap);
  Object.assign(jalaAsap, { frustumCulled: false, matrixAutoUpdate: false, renderOrder: 6, name: 'properti-asap' });
  grup.add(jalaAsap);
  function isiAsap(kamera, ax, az) {
    const dekat = [];
    for (const q of asap) { q.d = Math.hypot(q.x - kamera.position.x, q.y - kamera.position.y, q.z - kamera.position.z); if (q.d < 900) dekat.push(q); }
    dekat.sort((a, b) => b.d - a.d);
    const pakai = dekat.slice(-muatAsap), hidup = 9;
    let n = 0;
    // Angin menguasai asap begitu lepas dari cerobong, sedangkan naiknya terus melambat: condong lurus, bukan busur.
    const bawaan = 0.75 / (1 + 0.25 * Math.hypot(ax, az));
    for (const q of pakai) for (let i = 0; i < GUMPAL; i++, n++) {
      // Gumpalan rapat di mulut cerobong dan merenggang selagi membesar, jadi selalu bertumpuk.
      const f = (waktu / hidup + (i + 0.8 * acak(i, q.benih)) / GUMPAL + q.benih) % 1, u = f ** 1.5 * hidup, b = q.benih + i * 3.1, k = n * 4;
      const naik = 1.5 * u ** 0.75, bawa = (u - 1.1 * (1 - Math.exp(-u / 1.1))) * bawaan;
      aPusat.array[k] = q.x + ax * bawa + derau(u * 0.5 + b, 1) * 0.10 * u; aPusat.array[k + 1] = q.y + naik + derau(u * 0.6 + b, 2) * 0.07 * u; aPusat.array[k + 2] = q.z + az * bawa + derau(u * 0.5 + b, 3) * 0.10 * u;
      aPusat.array[k + 3] = 0.3 + 0.42 * u; aRupa.array[k] = (0.2 + 0.1 * (q.benih % 1)) * halus(0, 0.08, f) * (1 - f) ** 1.6 * halus(900, 600, q.d); aRupa.array[k + 1] = b * 5 + u * 0.12; aRupa.array[k + 2] = 0.92;
    }
    ga.instanceCount = n; jalaAsap.visible = n > 0;
    aPusat.needsUpdate = aRupa.needsUpdate = true;
  }

  const U = Bahan.uniformProperti, ukuranLayar = new THREE.Vector2();
  function langkah(dt, kamera, keadaan = {}) {
    waktu += dt;
    const angin = keadaan.angin ?? { x: 2, z: 1 }, laju = Math.hypot(angin.x, angin.z) || 1, turun = keadaan.saljuTurun ?? 0;
    U.uLampu.value = halus(0.3, 0.46, keadaan.eksposur ?? 0.25);
    U.uSalju.value = 0.75 + 0.22 * turun;
    U.uRime.value.set(-angin.x / laju, 0.12, -angin.z / laju, Math.min(0.85, 0.7 * turun));
    Bahan.piksel.value = (2 * Math.tan((kamera.fov * PI) / 360)) / (properti.tinggiLayar ?? renderer.getDrawingBufferSize(ukuranLayar).y);
    langkahLentur(dt);
    siapkanPandangan(kamera);
    isiWahana(kamera);
    for (const k of kawanan.values()) k.perbarui(kamera);
    for (const m of jaringBanyak) { const q = m.userData, d = Math.max(0, Math.hypot(q.pusat.x - kamera.position.x, q.pusat.y - kamera.position.y, q.pusat.z - kamera.position.z) * skalaJarak - (m.material === bahan.padat ? 0 : q.jari)); m.visible = d < q.sampai && d >= q.dari; }
    isiAsap(kamera, angin.x, angin.z);
  }

  const properti = {
    grup, atlas, bahan, data, langkah, pasang, buang,
    tinggiLayar: null, // tinggi target render dalam piksel; null = ukuran kanvas
    terdekat: tabrakan.terdekat, tabrakan,
    // Menggambar tulisan gawang lebih dulu, supaya atlas tak diunggah ulang saat lomba dimulai.
    siapkan(daftar) { for (const o of daftar) if (o.jenis === 'gawang') tulisanGawang(o); },
    // Orang berkaki setinggi y bergerak dari (x0,z0) ke (x1,z1) dengan kecepatan (vx,vz): tiang lentur yang tersapu direbahkan.
    // badan: ini lintasan badannya, yang menyenggol persis saat balap/balap.js membunyikannya; panel selalu memakai rumus itu.
    // Mengembalikan benda yang baru tersenggol {jenis, id, kuat, x, z} atau null.
    senggol(x0, z0, x1, z1, vx, vz, y = -Infinity, badan = false) {
      const v = Math.hypot(vx, vz);
      let hasil = null;
      if (v < 0.3) return null;
      for (const b of lentur) {
        if (Math.abs(b.x - x1) > 6 || Math.abs(b.z - z1) > 6 || y - b.y > 1.7) continue; // batas tinggi sama dengan balap/balap.js
        let kena;
        if (badan || b.lebar) kena = kenaGerbang(b, b.ry, b.lebar, x0, z0, x1, z1);
        else { const ex = x1 - x0, ez = z1 - z0, t = jepit(((b.x - x0) * ex + (b.z - z0) * ez) / (ex * ex + ez * ez || 1), 0, 1); kena = Math.hypot(b.x - x0 - ex * t, b.z - z0 - ez * t) > 0.34 ? 0 : 1; }
        if (!kena) continue;
        const baru = b.sudut < 0.15 && b.laju < 0.5, dorong = kena * Math.min(v / 0.9, 16);
        if (b.sudut < 0.4 || baru) { b.dx = vx / v; b.dz = vz / v; b.sudut = Math.abs(b.sudut); }
        b.laju = Math.max(b.laju, dorong);
        bergerak.add(b);
        if (baru) hasil = { jenis: b.jenis, id: b.id, kuat: kena * jepit(v / 15, 0.1, 1), x: b.x, z: b.z };
      }
      return hasil;
    },
    get segitiga() {
      let s = 0;
      for (const k of kawanan.values()) s += k.segitigaTampak;
      for (const m of jaringBanyak) if (m.visible) s += m.geometry.index.count / 3;
      return s + ga.instanceCount * 2;
    },
    get rincian() { return Object.fromEntries([...kawanan].map(([n, k]) => [n, k.segitigaTampak]).filter(([, v]) => v).sort((a, b) => b[1] - a[1])); },
  };
  return properti;
}
