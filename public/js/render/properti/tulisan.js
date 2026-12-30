// Atlas tulisan: papan nama, cakram nomor jalur, spanduk awas, dan peta besar digambar di kanvas saat muat.
import * as THREE from 'three';
import { t } from '../../antarmuka/bahasa.js';

export const WARNA_TINGKAT = { hijau: 0x1f8a43, biru: 0x1a5fb4, merah: 0xc4231f, hitam: 0x17181b };
const css = (w) => `#${w.toString(16).padStart(6, '0')}`;
const HURUF = '"Signika", "Liberation Sans Narrow", "Arial Narrow", sans-serif';

export async function siapkanHuruf(akarHuruf) {
  try {
    if ([...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Signika')) return await document.fonts.load(`700 40px ${HURUF}`);
    const f = new FontFace('Signika', `url(${new URL('signika.woff2', akarHuruf)})`, { weight: '300 700' });
    document.fonts.add(await f.load());
  } catch (g) { console.warn('Huruf papan gagal dimuat, dipakai huruf cadangan:', g); }
}

export class AtlasTulisan {
  constructor(renderer, sisi = 2048, tinggi = 3072) {
    this.sisi = sisi; this.tinggi = tinggi;
    this.kanvas = document.createElement('canvas');
    this.kanvas.width = sisi; this.kanvas.height = tinggi;
    this.c = this.kanvas.getContext('2d');
    this.c.fillStyle = '#888';
    this.c.fillRect(0, 0, sisi, tinggi);
    this.rak = [];
    this.y = 4; // baris teratas tetap kosong: petak pengganti bila atlas penuh
    this.kosong = [1 / sisi, 1 - 2 / tinggi, 3 / sisi, 1 - 2 / tinggi];
    this.simpan = new Map();
    this.tekstur = new THREE.CanvasTexture(this.kanvas);
    Object.assign(this.tekstur, { colorSpace: THREE.SRGBColorSpace, anisotropy: renderer.capabilities.getMaxAnisotropy(), generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  }
  // Menggambar sekali per kunci; hasil [u0, v0, u1, v1] dengan v ke atas.
  petak(kunci, w, h, gambar) {
    if (this.simpan.has(kunci)) return this.simpan.get(kunci);
    let r = this.rak.find((k) => k.h >= h && k.h < h * 1.3 && k.x + w + 4 <= this.sisi);
    if (!r) {
      if (this.y + h + 4 > this.tinggi) { console.warn(`Atlas tulisan penuh, papan ini kosong: ${kunci}`); this.simpan.set(kunci, this.kosong); return this.kosong; }
      r = { y: this.y, x: 0, h };
      this.rak.push(r);
      this.y += h + 4;
    }
    const x = r.x + 2, y = r.y + 2, c = this.c;
    r.x += w + 4;
    c.save();
    c.beginPath(); c.rect(x - 2, y - 2, w + 4, h + 4); c.clip();
    c.translate(x, y);
    gambar(c, w, h);
    c.restore();
    this.tekstur.needsUpdate = true;
    const s = this.sisi, t = this.tinggi, uv = [x / s, 1 - (y + h) / t, (x + w) / s, 1 - y / t];
    this.simpan.set(kunci, uv);
    return uv;
  }
}

function tulis(c, teks, x, y, maks, ukuran, { tebal = 700, warna = '#fff', rata = 'left' } = {}) {
  c.fillStyle = warna; c.textAlign = rata; c.textBaseline = 'alphabetic';
  let u = ukuran;
  do { c.font = `${tebal} ${u}px ${HURUF}`; u -= 1; } while (c.measureText(teks).width > maks && u > 8);
  c.fillText(teks, x, y);
}
function latar(c, w, h, warna) { c.fillStyle = warna; c.fillRect(-4, -4, w + 8, h + 8); }
function panah(c, x, y, r, arah, warna) {
  c.save(); c.translate(x, y); c.rotate(arah); c.strokeStyle = c.fillStyle = warna; c.lineWidth = r * 0.34; c.lineCap = 'butt';
  c.beginPath(); c.moveTo(-r, 0); c.lineTo(r * 0.35, 0); c.stroke();
  c.beginPath(); c.moveTo(r, 0); c.lineTo(r * 0.1, -r * 0.72); c.lineTo(r * 0.1, r * 0.72); c.fill();
  c.restore();
}
function ikonLift(c, x, y, s, jenis, warna) {
  c.save(); c.translate(x, y); c.scale(s, s); c.strokeStyle = c.fillStyle = warna; c.lineWidth = 0.09; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-0.9, -0.62); c.lineTo(0.9, -0.95); c.stroke();
  c.beginPath(); c.moveTo(0, -0.79); c.lineTo(0, -0.35); c.stroke();
  if (jenis === 'gondola') { c.beginPath(); c.roundRect(-0.5, -0.35, 1, 1.05, 0.16); c.fill(); c.fillStyle = '#ffffffcc'; c.beginPath(); c.roundRect(-0.38, -0.2, 0.34, 0.42, 0.05); c.roundRect(0.04, -0.2, 0.34, 0.42, 0.05); c.fill(); }
  else if (jenis === 'kursi') { c.lineWidth = 0.13; c.beginPath(); c.moveTo(-0.32, -0.35); c.lineTo(-0.32, 0.32); c.lineTo(0.4, 0.32); c.stroke(); c.beginPath(); c.arc(0.02, -0.2, 0.17, 0, 7); c.fill(); c.beginPath(); c.moveTo(-0.02, 0.0); c.lineTo(0.0, 0.2); c.lineTo(0.42, 0.22); c.lineTo(0.5, 0.62); c.stroke(); }
  else { c.beginPath(); c.moveTo(0, -0.4); c.lineTo(0, 0.25); c.moveTo(-0.4, 0.25); c.lineTo(0.4, 0.25); c.stroke(); }
  c.restore();
}

// Cakram nomor jalur seperti tiang tepi di Alpen: warna tingkat, nomor jalur besar, nomor urut kecil.
export function cakramJalur(atlas, jalur, urut) {
  return atlas.petak(`cakram/${jalur.id}/${urut}`, 80, 80, (c, w) => {
    latar(c, w, w, css(WARNA_TINGKAT[jalur.tingkat]));
    c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(w / 2, w / 2, w / 2 - 5, 0, 7); c.stroke();
    tulis(c, String(jalur.id), w / 2, w * 0.60, w * 0.7, 44, { rata: 'center' });
    tulis(c, String(urut), w / 2, w * 0.85, w * 0.4, 18, { rata: 'center', tebal: 600 });
  });
}
const PUTAR = { 0: -Math.PI / 2, 1: 0, 2: Math.PI / 2, [-1]: Math.PI };
// Papan nama jalur: bidang warna tingkat, nomor, nama, panah. arah: -1 kiri, 0 lurus, 1 kanan, 2 di belakang pembaca.
export function papanJalur(atlas, jalur, arah = 0) {
  return atlas.petak(`jalur/${jalur.id}/${arah}`, 480, 112, (c, w, h) => {
    const warna = css(WARNA_TINGKAT[jalur.tingkat]);
    latar(c, w, h, warna);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(h * 0.52, h / 2, h * 0.36, 0, 7); c.fill();
    tulis(c, String(jalur.id), h * 0.52, h * 0.68, h * 0.6, 54, { rata: 'center', warna });
    tulis(c, jalur.nama, h * 1.02, h * 0.68, w - h * 2.0, 60);
    panah(c, w - h * 0.5, h / 2, h * 0.28, PUTAR[arah], '#fff');
  });
}
export function papanLift(atlas, lift, arah = 0) {
  return atlas.petak(`lift/${lift.id}/${arah}`, 480, 112, (c, w, h) => {
    latar(c, w, h, '#f1f2f0');
    ikonLift(c, h * 0.55, h * 0.55, h * 0.36, lift.jenis, '#16181b');
    tulis(c, t(lift.nama), h * 1.1, h * 0.67, w - h * 2.05, 54, { warna: '#16181b' });
    panah(c, w - h * 0.48, h / 2, h * 0.26, PUTAR[arah], '#16181b');
  });
}
export function teksPolos(atlas, teks, { w = 640, h = 96, latar: l = '#93211e', warna = '#fff' } = {}) {
  return atlas.petak(`teks/${teks}/${l}/${w}x${h}`, w, h, (c) => {
    latar(c, w, h, l);
    tulis(c, teks, w / 2, h / 2 + h * 0.66 * 0.34, w * 0.94, h * 0.66, { rata: 'center', warna });
  });
}
export function papanAwas(atlas, jenis) {
  return atlas.petak(`awas/${jenis}`, 180, 220, (c, w, h) => {
    latar(c, w, h, '#f4f4f2');
    if (jenis === 'pelan') {
      c.fillStyle = '#e9b800'; c.fillRect(0, 0, w, h);
      tulis(c, t('PELAN'), w / 2, h * 0.40, w * 0.86, 58, { rata: 'center', warna: '#151515' });
      tulis(c, t('SLOW'), w / 2, h * 0.64, w * 0.7, 44, { rata: 'center', warna: '#151515' });
      tulis(c, 'LANGSAM', w / 2, h * 0.84, w * 0.86, 34, { rata: 'center', warna: '#151515' });
      return;
    }
    c.fillStyle = '#e9b800'; c.strokeStyle = '#151515'; c.lineWidth = 9; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(w / 2, 18); c.lineTo(w - 18, 142); c.lineTo(18, 142); c.closePath(); c.fill(); c.stroke();
    tulis(c, '!', w / 2, 130, 60, 96, { rata: 'center', warna: '#151515' });
    tulis(c, jenis === 'palang' ? t('ANGKAT PALANG') : t('HATI-HATI'), w / 2, 190, w * 0.9, 32, { rata: 'center', warna: '#151515' });
  });
}
export function spandukAwas(atlas) {
  return atlas.petak('spanduk-awas', 300, 148, (c, w, h) => {
    latar(c, w, h, '#ff4a12');
    tulis(c, t('PELAN'), 12, 34, 100, 30, { warna: '#151515' }); tulis(c, 'LANGSAM', w - 12, 34, 100, 30, { rata: 'right', warna: '#151515' });
    tulis(c, t('SLOW'), 12, h - 14, 90, 30, { warna: '#151515' }); tulis(c, 'PIANO', w - 12, h - 14, 90, 30, { rata: 'right', warna: '#151515' });
    c.fillStyle = '#ffd400'; c.strokeStyle = '#151515'; c.lineWidth = 6; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(w / 2, 26); c.lineTo(w / 2 + 50, 118); c.lineTo(w / 2 - 50, 118); c.closePath(); c.fill(); c.stroke();
    tulis(c, '!', w / 2, 110, 50, 74, { rata: 'center', warna: '#151515' });
  });
}

// Peta besar resor: relief dilihat miring dari arah lereng utama, jalur berwarna, lift hitam, legenda.
export function petaResor(atlas, medan, w = 1000, h = 660) {
  return atlas.petak('peta', w, h, (c) => {
    latar(c, w, h, '#a9c9e6');
    const titik = [...medan.jalur.flatMap((j) => j.garis), ...medan.lift.flatMap((l) => [[l.bawah.x, l.bawah.z], [l.atas.x, l.atas.z]])];
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of titik) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    // Bidang pandang: dari bawah ke atas mengikuti arah lift terpanjang.
    const l = medan.lift.reduce((a, b) => (Math.hypot(b.atas.x - b.bawah.x, b.atas.z - b.bawah.z) > Math.hypot(a.atas.x - a.bawah.x, a.atas.z - a.bawah.z) ? b : a), medan.lift[0]);
    const pj = Math.hypot(l.atas.x - l.bawah.x, l.atas.z - l.bawah.z), ux = (l.atas.x - l.bawah.x) / pj, uz = (l.atas.z - l.bawah.z) / pj;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, z] of titik) {
      const a = (x - cx) * -uz + (z - cz) * ux, b = (x - cx) * ux + (z - cz) * uz, y = medan.tinggi(x, z);
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const pinggir = 0.10 * Math.max(a1 - a0, b1 - b0);
    a0 -= pinggir; a1 += pinggir; b0 -= pinggir; b1 += pinggir * 0.6;
    const atasY = 118, bawahY = h - 74, tinggiGambar = bawahY - atasY, relief = tinggiGambar * 0.42;
    const proyeksi = (x, z) => {
      const a = (x - cx) * -uz + (z - cz) * ux, b = (x - cx) * ux + (z - cz) * uz;
      return [((a - a0) / (a1 - a0)) * w, bawahY - ((b - b0) / (b1 - b0)) * (tinggiGambar - relief) - ((medan.tinggi(x, z) - y0) / (y1 - y0)) * relief];
    };
    const nx = 250, nz = 200, bahan = {}, lk = (a1 - a0) / nx;
    for (let j = nz; j >= 0; j--) for (let i = 0; i < nx; i++) {
      const a = a0 + (i + 0.5) * lk, b = b0 + ((j + 0.5) / nz) * (b1 - b0), x = cx + a * -uz + b * ux, z = cz + a * ux + b * uz;
      const [px, py] = proyeksi(x, z);
      const dx = (medan.tinggi(x + 14, z) - medan.tinggi(x - 14, z)) / 28, dz = (medan.tinggi(x, z + 14) - medan.tinggi(x, z - 14)) / 28;
      const sinar = Math.max(0, (dx * 0.62 + 0.62 + dz * -0.42) / Math.hypot(dx, 1, dz) / 0.98);
      medan.permukaan?.(x, z, bahan);
      const batu = bahan.batu ?? 0, hutan = bahan.hutan ?? 0, t = Math.min(1, 0.45 + 0.6 * sinar);
      const m = [(1 - batu * 0.45) * (1 - hutan * 0.72), (1 - batu * 0.5) * (1 - hutan * 0.45), (1 - batu * 0.55) * (1 - hutan * 0.68)];
      c.fillStyle = `rgb(${(168 + 84 * t) * m[0] * (0.62 + 0.38 * t)},${(196 + 58 * t) * m[1] * (0.68 + 0.32 * t)},${(228 + 27 * t) * m[2] * (0.78 + 0.22 * t)})`;
      c.fillRect(px - 0.6, py, w / nx + 1.4, 26);
    }
    latar({ fillStyle: '', fillRect: (...r) => { c.fillStyle = '#93211e'; c.fillRect(r[0], bawahY, r[2], h); } }, w, h, '');
    const gores = (P, warna, tebal) => { c.strokeStyle = warna; c.lineWidth = tebal; c.lineJoin = c.lineCap = 'round'; c.beginPath(); P.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke(); };
    for (const j of medan.jalur) { const P = j.garis.filter((_, i) => i % 3 === 0 || i === j.garis.length - 1).map((q) => proyeksi(...q)); gores(P, '#ffffffcc', 8); gores(P, css(WARNA_TINGKAT[j.tingkat]), 4.5); }
    for (const q of medan.lift) {
      const A = proyeksi(q.bawah.x, q.bawah.z), B = proyeksi(q.atas.x, q.atas.z);
      gores([A, B], '#ffffffdd', 6); gores([A, B], '#17181b', 3);
      const m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      c.fillStyle = '#fff'; c.beginPath(); c.arc(m[0], m[1], 15, 0, 7); c.fill(); ikonLift(c, m[0], m[1] + 2, 10, q.jenis, '#17181b');
      for (const p of [A, B]) { c.fillStyle = '#17181b'; c.fillRect(p[0] - 5, p[1] - 5, 10, 10); }
    }
    for (const j of medan.jalur) {
      const p = proyeksi(...j.garis[Math.floor(j.garis.length * (0.35 + 0.05 * (j.id % 5)))]);
      c.fillStyle = css(WARNA_TINGKAT[j.tingkat]); c.beginPath(); c.arc(p[0], p[1], 12, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
      tulis(c, String(j.id), p[0], p[1] + 6, 20, 17, { rata: 'center' });
    }
    c.fillStyle = '#93211e'; c.fillRect(-4, -4, w + 8, 66);
    tulis(c, 'GUNUNG ARUNIKA', 24, 47, w * 0.6, 46); tulis(c, t('Peta jalur ski'), w - 24, 44, w * 0.35, 28, { rata: 'right', tebal: 500 });
    const per = Math.ceil(medan.jalur.length / 2), lb = (w - 24) / per;
    medan.jalur.forEach((j, i) => {
      const x = 18 + (i % per) * lb, y = bawahY + 24 + Math.floor(i / per) * 32;
      c.fillStyle = css(WARNA_TINGKAT[j.tingkat]); c.beginPath(); c.arc(x + 10, y, 11, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke();
      tulis(c, String(j.id), x + 10, y + 5, 18, 14, { rata: 'center' }); tulis(c, j.nama, x + 28, y + 7, lb - 34, 20, { tebal: 500 });
    });
  });
}

// Tekstur jaring pengaman dengan simpul; alfa di mip kecil = rata-rata tutupan.
export function teksturJaring(renderer) {
  const s = 256, k = document.createElement('canvas');
  k.width = k.height = s;
  const c = k.getContext('2d');
  c.clearRect(0, 0, s, s);
  c.strokeStyle = '#fff'; c.lineWidth = 5; c.lineCap = 'round';
  const n = 5, l = s / n;
  for (let i = -1; i <= n; i++) for (let j = -1; j <= n; j++) {
    const g = (a, b) => 3 * Math.sin((a * 5 + b * 3) * 1.7);
    c.beginPath(); c.moveTo(i * l, j * l + g(i, j)); c.quadraticCurveTo((i + 0.5) * l, j * l + 6, (i + 1) * l, j * l + g((i + 1) % n, j)); c.stroke();
    c.beginPath(); c.moveTo(i * l + g(j, i), j * l); c.quadraticCurveTo(i * l + 5, (j + 0.5) * l, i * l + g((j + 1) % n, i), (j + 1) * l); c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(i * l, j * l, 6, 0, 7); c.fill();
  }
  const t = new THREE.CanvasTexture(k);
  Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, colorSpace: THREE.SRGBColorSpace, anisotropy: renderer.capabilities.getMaxAnisotropy(), premultiplyAlpha: false });
  return t;
}
