// Pohon dan batu yang benar-benar berdiri di gunung: letak, jenis, dan ukuran akhirnya disusun sekali dari titik mentah medan,
// lalu dipakai bersama oleh gambar (render/), tabrakan pemain, orang lain, dan bayangan hutan jauh. Tanpa three.

export const JENIS = ['tua', 'ramping', 'sedang', 'muda', 'hutan', 'jangkung', 'larch', 'anakan', 'semak', 'mati', 'compang', 'rampak'];
const [, RAMPING, , , HUTAN, JANGKUNG, LARCH, , SEMAK, MATI, COMPANG, RAMPAK] = JENIS.keys();
// Tinggi dan jari-jari batang (m) pada skala 1, sama dengan aset/pohon/pohon.json.
export const TINGGI_POHON = [26.6, 22.6, 16.1, 7.8, 23.6, 20.238, 20.6, 2.55, 1.45, 15.388, 25.6, 15.211];
export const JARI_BATANG = [0.36, 0.27, 0.21, 0.09, 0.26, 0.17, 0.24, 0.035, 0, 0.25, 0.34, 0.18];
// Dua batang samping jenis hutan (alat/vegetasi/pohon.py): x, z, jari-jari, tinggi.
const BATANG_SAMPING = [[1.7, 0.7, 0.2, 16.5], [-1.2, -1.9, 0.14, 10.5]];
const DITERABAS = 2; // m, pohon yang lebih pendek dari ini dan semak rebah saat diterjang
export const jenisKecil = (j) => j === 7 || j === 8; // anakan, semak

const PETAK = 48;
export const LANGKAH = 8; // angka per pohon dan per batu

/**
 * pohon: [x, z, skala, putar, jenis] rata per pohon dari medan. Hasil data: x, y, z, skala, sin, cos, acak, jenis per pohon,
 * urut per petak ruang; di dalam petak pohon dulu baru semak, supaya petak jauh cukup menyalin awalnya.
 */
export function susunHutan(pohon, tinggiDi, normalDi, jalur = []) {
  const n = pohon.length / 5, mentah = [], kunci = [], nm = [0, 1, 0];
  let minX = Infinity, minZ = Infinity;
  for (let o = 0; o < pohon.length; o += 5) { minX = Math.min(minX, pohon[o]); minZ = Math.min(minZ, pohon[o + 1]); }
  // Banyak pohon di sekitar (kotak 24 m): pohon menyendiri dan tepi hutan melebar, bagian dalam yang rapat merontokkan dahan bawah.
  const sel = (x, z) => Math.floor((z - minZ) / 8 + 1) * 4096 + Math.floor((x - minX) / 8 + 1);
  const isiSel = new Map();
  for (let o = 0; o < pohon.length; o += 5) {
    if (jenisKecil(pohon[o + 4])) continue;
    const k = sel(pohon[o], pohon[o + 1]);
    isiSel.set(k, (isiSel.get(k) ?? 0) + 1);
  }
  function tetangga(x, z) {
    const k = sel(x, z);
    let s = 0;
    for (let a = -4096; a <= 4096; a += 4096) for (let b = -1; b <= 1; b++) s += isiSel.get(k + a + b) ?? 0;
    return s;
  }
  // Petak yang menyentuh jalur dan tetangganya: tepi hutan yang dilihat dari jalur.
  const tepiJalur = new Set(), petakDi = (x, z) => Math.floor(z / PETAK) * 4096 + Math.floor(x / PETAK);
  for (const { garis } of jalur) for (const [x, z] of garis) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) tepiJalur.add(petakDi(x + a * PETAK, z + b * PETAK));
  function tanam(x, z, skala, putar, jenis, acak) {
    // Di lereng ditanam lebih dalam: dahan terbawah di sisi hilir menyentuh salju, bukan menggantung.
    normalDi(x, z, nm);
    const lereng = Math.min(1, Math.hypot(nm[0], nm[2]) / nm[1]);
    mentah.push(x, tinggiDi(x, z) - 0.05 - (jenisKecil(jenis) ? 0.13 : 0.07) * TINGGI_POHON[jenis] * skala * lereng, z, skala, Math.sin(putar), Math.cos(putar), acak, jenis);
    kunci.push((Math.floor((z - minZ) / PETAK) * 4096 + Math.floor((x - minX) / PETAK)) * 2 + (jenisKecil(jenis) ? 1 : 0));
  }
  for (let i = 0; i < n; i++) {
    let [x, z, skala, putar, jenis] = pohon.subarray(i * 5, i * 5 + 5);
    const acak = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
    if (jenis === 8 && acak > 0.4) continue; // sebagian besar semak terkubur salju musim dingin
    if (jenis < 5) {
      const besar = jenis !== 3;
      const r = (acak * 57.31) % 1, r2 = (acak * 913.7) % 1, r3 = (acak * 331.7) % 1, sekitar = tetangga(x, z);
      // Larch dan pohon mati berkelompok di beberapa rumpun, sisanya cemara menurut kerapatan.
      const rumpun = Math.sin(x * 0.021 + 1.7 * Math.sin(z * 0.017)) * Math.sin(z * 0.026 + 1.3 * Math.sin(x * 0.013));
      // Hamparan 20-40 m: di sebagian pohonnya menjulang rapat, di sebagian masih rendah sehingga dari jauh terbaca celah.
      const hampar = 0.5 + 0.5 * Math.sin(x * 0.13 + 2.1 * Math.sin(z * 0.071)) * Math.sin(z * 0.117 + 1.9 * Math.sin(x * 0.083));
      const celah = hampar < 0.4 ? 0.3 + 0.45 * r2 : 0.76 + 0.34 * hampar;
      const tinggi = TINGGI_POHON[jenis] * skala * (0.8 + 0.45 * ((acak * 71.9) % 1)) * Math.max(besar ? 0.26 : 0.4, celah * (r2 < 0.36 ? 0.4 + 0.75 * r2 : r2 < 0.86 ? 0.74 + 0.5 * (r2 - 0.36) : 1.0 + 0.9 * (r2 - 0.86)));
      // Di hutan rapat rumpunnya makin padat dan celahnya makin lapang; jumlah pohonnya kira-kira tetap.
      if (besar && sekitar > 7) {
        if (hampar < 0.3 && r2 < 0.5) continue;
        if (hampar > 0.72) tanam(x + Math.sin(putar * 5.7) * (1.4 + 2 * r), z + Math.cos(putar * 5.7) * (1.4 + 2 * r), tinggi * (0.45 + 0.4 * r2) / TINGGI_POHON[tinggi < 10 ? 3 : 2], putar * 2.3, tinggi < 10 ? 3 : 2, (acak * 3.17) % 1);
      }
      // Pohon berdaun lebar yang gundul: berumpun di hutan bawah dan di tepi jalur, makin jarang ke atas, melebar di tepi dan tegak di dalam hutan.
      const y = tinggiDi(x, z), bawah = Math.min(1, Math.max(0, (400 - y) / 260)), ladang = 0.5 + 0.5 * Math.sin(x * 0.034 + 1.9 * Math.sin(z * 0.023)) * Math.sin(z * 0.029 + 1.6 * Math.sin(x * 0.019));
      const tepi = tepiJalur.has(petakDi(x, z)), rumpunan = Math.max(0, ladang - 0.35);
      const gundul = tinggi > 2.5 && (acak * 1733.1) % 1 < Math.max(bawah, tepi ? 0.3 : 0) * (0.08 + 0.66 * rumpunan + (tepi ? 0.2 + 0.4 * rumpunan : sekitar < 9 ? 0.18 : 0));
      if (gundul) jenis = sekitar > 6 || r2 < 0.3 ? JANGKUNG : RAMPAK;
      else if (r < 0.03) jenis = MATI;
      else if (r < (rumpun > 0.62 ? 0.11 : 0.05) * (tepi ? 2 : 1)) jenis = LARCH;
      else if (tinggi < 6) jenis = 3; // jenis tinggi yang diperkecil terbaca sebagai tiang
      else if (r3 < 0.24) jenis = COMPANG;
      else if (r3 < 0.43) jenis = HUTAN;
      else if (r3 < 0.62) jenis = RAMPING;
      else jenis = tinggi < 14 ? 2 : 0;
      skala = (gundul ? Math.max(5 + 6 * r2, Math.min(tinggi, 13 + 7 * r2)) : tinggi * (jenis === MATI ? 0.7 : 1)) / TINGGI_POHON[jenis];
      // Pucuk ranting perdu menembus salju di tepi hutan dan di bawah pohon yang jarang.
      for (let k = sekitar < 16 ? Math.floor((acak * 2917.3) % 1 * (tepi ? 4 : sekitar < 8 ? 3 : 1)) : 0; k > 0; k--) {
        const s = 1.2 + 2.4 * ((r3 + k * 0.37) % 1), a = putar * 4.7 + k * 2.4;
        tanam(x + Math.sin(a) * s, z + Math.cos(a) * s, 0.5 + 0.9 * ((r2 + k * 0.61) % 1), putar * 1.9 + k, SEMAK, (acak * 6.13 + k * 0.29) % 1);
      }
      // Tepi hutan rapat sampai ke bawah: pohon muda mengisi sela di sisi yang lebih lebat.
      if (besar && sekitar > 2 && sekitar < 11 && r3 * 7.3 % 1 < 0.5) {
        const dx = tetangga(x + 8, z) - tetangga(x - 8, z), dz = tetangga(x, z + 8) - tetangga(x, z - 8), pj = Math.hypot(dx, dz);
        if (pj > 2) {
          const jauh = 1.6 + 2 * r2, geser = (r - 0.5) * 4, kecil = r2 < 0.5;
          tanam(x + (dx * jauh - dz * geser) / pj, z + (dz * jauh + dx * geser) / pj, kecil ? 0.7 + 1.4 * r2 : 0.3 + 0.55 * r, putar * 3.1, kecil ? 7 : 3, (acak * 5.31) % 1);
        }
      }
      // batang ganda: satu pohon lagi dari pangkal yang sama
      if (besar && r2 > 0.3 && r2 < 0.37) tanam(x + Math.sin(putar) * 0.5 * skala, z + Math.cos(putar) * 0.5 * skala, skala * (0.55 + 5 * (r2 - 0.3)), putar + 2.4, jenis, (acak * 7.77) % 1);
    }
    tanam(x, z, skala, putar, jenis, acak);
  }
  const urut = Uint32Array.from({ length: kunci.length }, (_, i) => i).sort((a, b) => kunci[a] - kunci[b]);
  const data = new Float32Array(mentah.length), petak = []; // petak: { awal, pohon, semua }, nomor pohon pertama dan banyaknya
  let kini;
  urut.forEach((asal, i) => {
    for (let j = 0; j < LANGKAH; j++) data[i * LANGKAH + j] = mentah[asal * LANGKAH + j];
    const k = Math.floor(kunci[asal] / 2);
    if (kini?.k !== k) petak.push(kini = { k, awal: i, pohon: 0, semua: 0 });
    kini.semua++;
    if (kunci[asal] % 2 === 0) kini.pohon++;
  });
  return { data, petak };
}

/** tambah(x, z, jari, tinggi) per batang yang terlihat; jari 0 = semak atau pohon kecil yang bisa diterabas. */
export function batangHutan({ data }, tambah) {
  for (let o = 0; o < data.length; o += LANGKAH) {
    const x = data[o], z = data[o + 2], s = data[o + 3], j = data[o + 7], tinggi = TINGGI_POHON[j] * s;
    tambah(x, z, tinggi < DITERABAS ? 0 : JARI_BATANG[j] * s, tinggi);
    if (j === HUTAN) for (const [bx, bz, r, t] of BATANG_SAMPING) if (t * s >= DITERABAS) tambah(x + (data[o + 5] * bx + data[o + 4] * bz) * s, z + (data[o + 5] * bz - data[o + 4] * bx) * s, r * s, t * s);
  }
}

const TEBING = 5; // jenis batu pertama di aset/batu yang berupa muka tebing; yang sebelumnya batu lepas
// Kotak bersudut bulat yang memagari batu lepas besar, per jenis dan dalam garis tengah batunya: x, z, arah, hw, hd, r, puncak di atas salju.
const PAGAR_BATU = [
  [[0.052, 0.243, 1.217, 0.037, 0.094, 0.161, 0.45], [-0.048, -0.089, 0.897, 0.159, 0.059, 0.169, 0.44]],
  [[-0.019, -0.006, 1.571, 0.046, 0.294, 0.153, 0.31]],
  [[0.033, 0.078, 0.915, 0.212, 0.126, 0.137, 0.41], [-0.091, -0.097, -0.534, 0.082, 0.242, 0.125, 0.42]],
  [[-0.004, 0.003, 0.123, 0.23, 0.012, 0.223, 0.34]],
  [[0.088, -0.061, 0.584, 0.233, 0.017, 0.149, 0.47], [-0.188, -0.004, 1.569, 0.232, 0.068, 0.157, 0.53]],
];
const TERBENAM = 0.08; // bagian tinggi batu lepas yang di bawah salju
const KERIKIL = 0.2; // m; batu yang menyembul kurang dari ini dilewati ski tanpa tertahan

/** Ukuran tiap jenis batu, dan bagi tebing titik jalanya [x, y, z] pada skala 1: yang terendah di tiap sel 25 cm. */
export function bentukBatu({ varian }, bin) {
  return varian.map(({ radius, tinggi, tebing, lod }) => {
    const [mulai, n] = lod[0].verteks, f = new Float32Array(bin, mulai, n * 4), sel = new Map();
    for (let o = 0; tebing && o < f.length; o += 4) {
      const k = [f[o], f[o + 1], f[o + 2]].map((v) => Math.floor(v * 4)).join();
      if (!(sel.get(k)?.[1] <= f[o + 1])) sel.set(k, [f[o], f[o + 1], f[o + 2]]);
    }
    return { radius, tinggi, titik: [...sel.values()] };
  });
}

/**
 * batu: [x, z, skala, putar, jenis] rata per batu; skala = garis tengah batu lepas (m). Batu besar di lereng curam menjadi tonjolan
 * tebing yang menghadap ke bawah lereng. bentuk dari bentukBatu. Hasil data: x, y, z, skala, lalu kuaternion per batu; padat: benda untuk tabrakan.tambah.
 */
export function susunBatu(batu, bentuk, tinggiDi, normalDi) {
  const n = batu.length / 5, data = new Float32Array(n * LANGKAH), jenis = new Uint8Array(n), padat = [], nm = [0, 1, 0];
  for (let i = 0; i < n; i++) {
    let [x, z, skala, putar, j] = batu.subarray(i * 5, i * 5 + 5);
    normalDi(x, z, nm);
    const tebing = nm[1] < 0.82 && skala > 1.3, garis = skala;
    if (tebing) {
      j = TEBING + (i % 3);
      skala = (0.7 + skala) / bentuk[j].radius;
      putar = Math.atan2(nm[0], nm[2]) + Math.sin(i) * 0.4;
    } else {
      if (i % 5 === 4) j = 4;
      skala *= 0.5 / bentuk[j].radius;
    }
    // Sumbu tegaknya condong dari vertikal ke normal lereng sebesar t, lalu diputar di sumbu itu.
    const t = tebing ? 0.25 : 0.7, ax = nm[0] * t, ay = 1 + (nm[1] - 1) * t, az = nm[2] * t, l = Math.hypot(ax, ay, az);
    const w = Math.sqrt((ay / l + 1) / 2), qx = az / l / (2 * w), qz = -ax / l / (2 * w), c = Math.cos(putar / 2), s = Math.sin(putar / 2);
    const q = [qx * c - qz * s, w * s, qz * c + qx * s, w * c];
    let y = tinggiDi(x, z) - bentuk[j].tinggi * skala * TERBENAM;
    const menyembul = 1 + 0.4 * (1 / nm[1] ** 2 - 1); // di lereng batu lepas yang lebih tegak daripada saljunya menyembul lebih tinggi di sisi hilir
    if (tebing) {
      // Jalanya terbuka di bawah: diturunkan sampai kaki yang paling menggantung, di sebelas irisan selebar tebingnya, menyentuh salju.
      const { titik, radius } = bentuk[j], [ux, uy, uz] = putarQ(q, skala, 0, 0), [vx, vy, vz] = putarQ(q, 0, skala, 0), [wx, wy, wz] = putarQ(q, 0, 0, skala), kaki = Array(11).fill(Infinity);
      const letak = titik.map(([a, b, c]) => {
        const p = [a * ux + b * vx + c * wx, a * uy + b * vy + c * wy, a * uz + b * vz + c * wz, 0], k = Math.min(10, Math.max(0, Math.floor((a / radius + 1) * 5.5)));
        p[3] = y + p[1] - tinggiDi(x + p[0], z + p[2]); // tinggi di atas salju
        kaki[k] = Math.min(kaki[k], p[3]);
        return p;
      });
      const turun = Math.max(0, ...kaki.filter(Number.isFinite));
      y -= turun;
      padat.push(...kotakTebing(letak.filter((p) => p[3] - turun > MUNCUL), q).map(({ x: a, z: c, puncak, ...kotak }) => ({ x: x + a, z: z + c, ...kotak, jenis: 'batu', tinggi: y + puncak - tinggiDi(x + a, z + c) })));
    } else if (garis > 1.2) {
      const [mx, , mz] = putarQ(q, 0, 0, garis), l = Math.hypot(mx, mz) / garis, c = mz / l, s = mx / l, arah = Math.atan2(mx, mz);
      for (const [a, b, th, hw, hd, r, puncak] of PAGAR_BATU[j]) padat.push({ x: x + a * c + b * s, z: z + b * c - a * s, arah: arah + th, hw: hw * garis, hd: hd * garis, r: r * garis, jenis: 'batu', tinggi: puncak * garis * menyembul });
    } else {
      const puncak = bentuk[j].tinggi * skala * (1 - TERBENAM) * menyembul;
      if (puncak >= KERIKIL) padat.push({ x, z, r: garis * 0.45, jenis: 'batu', tinggi: puncak });
    }
    data.set([x, y, z, skala, ...q], i * LANGKAH);
    jenis[i] = j;
  }
  return { data, jenis, padat };
}

const MUNCUL = 0.1; // m di atas salju, batas batu yang tampak
const BEDA = 0.5; // m; irisan bertetangga yang mukanya berselisih paling banyak segini memakai satu kotak
// Titik tebing yang tampak dipagari kotak-kotak berjajar: irisan selebar 0,5 m, yang tebalnya hampir sama disatukan. Letaknya terhadap pusat tebing.
function kotakTebing(titik, q) {
  const [mx, , mz] = putarQ(q, 0, 0, 1), arah = Math.atan2(mx, mz), c = Math.cos(arah), s = Math.sin(arah), irisan = [], hasil = [];
  const u = titik.map(([x, , z]) => x * c - z * s), awal = Math.min(...u), n = Math.max(1, Math.round((Math.max(...u) - awal) / 0.5)), lebar = (Math.max(...u) - awal) / n;
  titik.forEach(([x, y, z], k) => {
    const w = x * s + z * c, i = irisan[Math.min(n - 1, Math.floor((u[k] - awal) / lebar))] ??= { dari: w, sampai: w, puncak: y };
    i.dari = Math.min(i.dari, w); i.sampai = Math.max(i.sampai, w); i.puncak = Math.max(i.puncak, y);
  });
  let lalu;
  for (let k = 0; k < n; k++) {
    const i = irisan[k];
    if (i && lalu && Math.max(i.dari, lalu.dariMaks) - Math.min(i.dari, lalu.dari) <= BEDA && Math.max(i.sampai, lalu.sampai) - Math.min(i.sampai, lalu.sampaiMin) <= BEDA) {
      lalu.dariMaks = Math.max(lalu.dariMaks, i.dari); lalu.sampaiMin = Math.min(lalu.sampaiMin, i.sampai);
      lalu.dari = Math.min(lalu.dari, i.dari); lalu.sampai = Math.max(lalu.sampai, i.sampai); lalu.puncak = Math.max(lalu.puncak, i.puncak);
      lalu.kanan = k + 1;
    } else if ((lalu = i && { ...i, dariMaks: i.dari, sampaiMin: i.sampai, kiri: k, kanan: k + 1 })) hasil.push(lalu);
  }
  return hasil.map(({ kiri, kanan, dari, sampai, puncak }) => {
    const lx = awal + ((kiri + kanan) / 2) * lebar, lz = (dari + sampai) / 2, r = 0.2;
    return { x: lx * c + lz * s, z: lz * c - lx * s, arah, hw: Math.max(0.01, ((kanan - kiri) * lebar) / 2 - r), hd: Math.max(0.01, (sampai - dari) / 2 - r), r, puncak };
  });
}

function putarQ([x, y, z, w], a, b, c) {
  const p = 2 * (y * c - z * b), q = 2 * (z * a - x * c), r = 2 * (x * b - y * a);
  return [a + w * p + y * r - z * q, b + w * q + z * p - x * r, c + w * r + x * q - y * p];
}
