// Lukisan panorama resor dari data medan: gunung dilihat miring dari lembah, seperti papan peta di stasiun lift.
export const LEBAR = 1600;
export const TINGGI = 900;
const KISI = 560;
const MIRING = 0.62; // radian di atas cakrawala
const TEGAK = 1.25; // pelebihan tinggi, kebiasaan pelukis peta resor
const SKALA_MIN = 0.44; // cakram nomor jalur masih 14 px
const AMAN = { kiri: 520, kanan: 1490, atas: 95, bawah: 745 };

/* Letak lukisan di jendela l x t: memenuhi jendela, kecuali seluruh resor hanya muat bila ia diperkecil atau digeser.
   Di jendela yang hampir habis oleh panel, lukisan mulai di tepi panel dan sisanya terpotong.
   kiri = tepi kanan panel daftar, tepi = jarak bebas di sisi lain. */
export function tataPeta(l, t, kiri, tepi) {
  const skala = Math.max(SKALA_MIN, Math.min(Math.max(l / LEBAR, t / TINGGI), (l - kiri - tepi) / (AMAN.kanan - AMAN.kiri), (t - 2 * tepi) / (AMAN.bawah - AMAN.atas)));
  const geser = (jendela, ukuran, a, b, awal) => jepit((jendela - ukuran * skala) / 2, awal - a * skala, jendela - tepi - b * skala);
  return { skala, x: geser(l, LEBAR, AMAN.kiri, AMAN.kanan, kiri), y: geser(t, TINGGI, AMAN.atas, AMAN.bawah, tepi) };
}

const jepit = (v, a, b) => (v < a ? a : v > b ? b : v);
const halus = (a, b, v) => { const t = jepit((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const napas = () => new Promise((lanjut) => { setTimeout(lanjut); });

// Pandangan dari kaki ke puncak: arah rata-rata lift dari bawah ke atas.
export function buatProyeksi(medan) {
  let dx = 0;
  let dz = 0;
  for (const l of medan.lift) { dx += l.atas.x - l.bawah.x; dz += l.atas.z - l.bawah.z; }
  const p = Math.hypot(dx, dz) || 1;
  dx /= p;
  dz /= p;
  const sin = Math.sin(MIRING);
  const cos = Math.cos(MIRING) * TEGAK;
  const mentah = (x, z, y = medan.tinggi(x, z)) => [-x * dz + z * dx, -(x * dx + z * dz) * sin - y * cos];
  const titik = [...medan.jalur.flatMap((j) => j.garis.map(([x, z]) => mentah(x, z))),
    ...medan.lift.flatMap((l) => [mentah(l.bawah.x, l.bawah.z), mentah(l.atas.x, l.atas.z)])];
  const u = titik.map((t) => t[0]);
  const v = titik.map((t) => t[1]);
  const [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)];
  const skala = Math.min((AMAN.kanan - AMAN.kiri) / (u1 - u0), (AMAN.bawah - AMAN.atas) / (v1 - v0));
  const ox = (AMAN.kiri + AMAN.kanan) / 2 - (u0 + u1) / 2 * skala;
  const oy = (AMAN.atas + AMAN.bawah) / 2 - (v0 + v1) / 2 * skala;
  return {
    dx, dz, sin, cos, skala, ox, oy,
    titik(x, z, y) {
      const [a, b] = mentah(x, z, y);
      return [a * skala + ox, b * skala + oy];
    },
  };
}

function batas(medan) {
  if (medan.batas) return medan.batas;
  const t = [...medan.jalur.flatMap((j) => j.garis), ...medan.lift.flatMap((l) => [[l.bawah.x, l.bawah.z], [l.atas.x, l.atas.z]])];
  const x = t.map((a) => a[0]);
  const z = t.map((a) => a[1]);
  const pinggir = 500;
  return { x0: Math.min(...x) - pinggir, x1: Math.max(...x) + pinggir, z0: Math.min(...z) - pinggir, z1: Math.max(...z) + pinggir };
}

// pohon = [{x, z}] secukupnya; memotong kerjanya supaya layar muat tetap bergerak. maju(0..1) opsional.
export async function lukisPanorama(kanvas, medan, proyeksi, pohon = [], maju = () => {}) {
  kanvas.width = LEBAR;
  kanvas.height = TINGGI;
  const { x0, x1, z0, z1 } = batas(medan);
  const sx = (x1 - x0) / (KISI - 1);
  const sz = (z1 - z0) / (KISI - 1);
  const h = new Float32Array(KISI * KISI);
  for (let j = 0; j < KISI; j++) {
    for (let i = 0; i < KISI; i++) h[j * KISI + i] = medan.tinggi(x0 + i * sx, z0 + j * sz);
    if (j % 40 === 0) { maju(j / KISI * 0.6); await napas(); }
  }

  // Terang lereng: cahaya dari kiri belakang gunung, bayangan salju biru.
  const { dx, dz, sin, cos, skala, ox, oy } = proyeksi;
  const lx = 0.55 * dz + 0.25 * dx;
  const lz = -0.55 * dx + 0.25 * dz;
  const ly = 0.62;
  const pl = Math.hypot(lx, ly, lz);
  const terang = new Float32Array(KISI * KISI);
  const curam = new Float32Array(KISI * KISI);
  for (let j = 0; j < KISI; j++) {
    for (let i = 0; i < KISI; i++) {
      const a = j * KISI;
      const gx = (h[a + Math.min(KISI - 1, i + 1)] - h[a + Math.max(0, i - 1)]) / (2 * sx);
      const gz = (h[Math.min(KISI - 1, j + 1) * KISI + i] - h[Math.max(0, j - 1) * KISI + i]) / (2 * sz);
      const p = Math.hypot(gx, 1, gz);
      terang[a + i] = (-gx * lx + ly - gz * lz) / (p * pl);
      curam[a + i] = Math.hypot(gx, gz);
    }
  }

  const g = kanvas.getContext('2d');
  const gambar = g.createImageData(LEBAR, TINGGI);
  const px = gambar.data;
  for (let y = 0; y < TINGGI; y++) {
    const t = halus(0, TINGGI * 0.5, y);
    for (let x = 0, k = y * LEBAR * 4; x < LEBAR; x++, k += 4) {
      px[k] = 150 + 82 * t; px[k + 1] = 189 + 51 * t; px[k + 2] = 222 + 26 * t; px[k + 3] = 255;
    }
  }
  const dalam = new Float32Array(LEBAR * TINGGI).fill(-1e9);
  // Tiap kolom layar menyusuri medan dari dekat ke jauh; hanya bagian yang menjulang melewati yang di depannya yang dicat.
  const sudut = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => x * dx + z * dz);
  const v0 = Math.min(...sudut);
  const v1 = Math.max(...sudut);
  const langkah = Math.min(sx, sz) * 0.5;
  const pinggir = 420;
  for (let c = 0; c < LEBAR; c++) {
    const u = (c - ox) / skala;
    let atas = TINGGI;
    for (let v = v0; v < v1 && atas > 0; v += langkah) {
      const x = -u * dz + v * dx;
      const z = u * dx + v * dz;
      const fi = (x - x0) / sx;
      const fj = (z - z0) / sz;
      if (fi < 0 || fj < 0 || fi >= KISI - 1 || fj >= KISI - 1) continue;
      const i = fi | 0;
      const j = fj | 0;
      const a = fi - i;
      const b = fj - j;
      const k = j * KISI + i;
      const w00 = (1 - a) * (1 - b), w10 = a * (1 - b), w01 = (1 - a) * b, w11 = a * b;
      const campur = (m) => m[k] * w00 + m[k + 1] * w10 + m[k + KISI] * w01 + m[k + KISI + 1] * w11;
      const y = Math.round((-v * sin - campur(h) * cos) * skala + oy);
      if (y >= atas) continue;
      const cahaya = halus(0.28, 0.98, campur(terang));
      const batu = halus(0.95, 1.5, campur(curam)) * 0.8;
      let r = 176 + 78 * cahaya;
      let gr = 202 + 52 * cahaya;
      let bi = 228 + 27 * cahaya;
      r += (108 + 60 * cahaya - r) * batu;
      gr += (112 + 56 * cahaya - gr) * batu;
      bi += (120 + 50 * cahaya - bi) * batu;
      // Tepi data memudar ke kertas supaya petak tidak tampak terpotong.
      const tepi = Math.min(x - x0, x1 - x, z - z0, z1 - z);
      const pudar = 1 - halus(0, pinggir, tepi);
      r += (232 - r) * pudar; gr += (240 - gr) * pudar; bi += (248 - bi) * pudar;
      for (let yy = Math.max(0, y); yy < atas; yy++) {
        const q = (yy * LEBAR + c) * 4;
        px[q] = r; px[q + 1] = gr; px[q + 2] = bi;
        dalam[yy * LEBAR + c] = v;
      }
      atas = Math.max(0, y);
    }
    if (c % 200 === 0) { maju(0.6 + c / LEBAR * 0.35); await napas(); }
  }
  g.putImageData(gambar, 0, 0);

  // Pohon sebagai sapuan kuas kecil, dari jauh ke dekat.
  const tampak = [];
  for (const { x, z } of pohon) {
    // Pohon di pinggir yang sudah memudar tidak digambar.
    if (Math.min(x - x0, x1 - x, z - z0, z1 - z) < pinggir * 0.4) continue;
    const [cx, cy] = proyeksi.titik(x, z);
    const v = x * dx + z * dz;
    const q = Math.round(cy - 1) * LEBAR + Math.round(cx);
    if (cx > 0 && cx < LEBAR && cy > 1 && cy < TINGGI && dalam[q] >= v - 25) tampak.push([v, cx, cy]);
  }
  tampak.sort((a, b) => b[0] - a[0]);
  const T = Math.max(5, 24 * skala);
  for (const [v, x, y] of tampak) {
    const acak = Math.abs(Math.sin(v * 12.9898 + x * 78.233)) % 1;
    const t = T * (0.75 + 0.5 * acak);
    g.fillStyle = `rgb(${38 + 26 * acak} ${76 + 26 * acak} ${70 + 18 * acak})`;
    g.beginPath();
    g.moveTo(x, y - t);
    g.lineTo(x + t * 0.3, y);
    g.lineTo(x - t * 0.3, y);
    g.fill();
    g.fillStyle = 'rgb(214 230 240 / .55)';
    g.beginPath();
    g.moveTo(x, y - t);
    g.lineTo(x - t * 0.02, y - t * 0.3);
    g.lineTo(x - t * 0.2, y - t * 0.3);
    g.fill();
  }
  maju(1);
}
