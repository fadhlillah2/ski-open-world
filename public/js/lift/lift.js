// Simulasi lift: kabel, wahana beredar, antrean, naik, menumpang, turun. Jalan di Node, tanpa three.
// Kerangka lift: s = jarak mendatar dari roda besar bawah ke atas, lat = geser ke kanan (sisi naik = +g).
import { jepit, halus, campur, bungkus, derau, qKali, qPutar, qSumbu, qArah, qSatuan } from '../fisika/mat.js';

const H = 1 / 60;
const TAB = 0.1;
const G = 9.81;
const TAU = Math.PI * 2;
const SELISIH_PINTU = 1.6; // detik antarorang yang lewat pintu gondola, selama badan di depannya masih di ambang

// pagar: dinding tipis di sisi antrean, [lat, s ujung depan, s ujung mulut]; dua pertama pagar talinya, sisanya dinding balai.
// Ukuran tiap jenis dalam meter. Kerangka wahana: titik asal di jepitan kabel, -Z arah jalan, +X sisi luar putaran.
export const JENIS = {
  kursi: {
    g: 2.9, hS: 4.15, laju: 5, lajuStasiun: 1, sLambat: 5.5, akselerasi: 1.5, jarak: 29, lendut: 1.5e-4,
    bawahWahana: 4.2, ruang: 2.6, bandul: 3.2, hambat: 0.003,
    kursi: [-0.81, -0.27, 0.27, 0.81].map((x) => ({ kaki: [x, -4.12, -0.36], bokong: [x, -3.65, 0.01] })),
    sMuat: 2.6, sTurun: 3.4, jalur: [-0.99, -0.33, 0.33, 0.99], gerbang: -5.2, renggang: 2.05,
    pagar: [[0.7, -4.55, -14.3], [5.1, -4.55, -14.3]],
  },
  gondola: {
    g: 3.3, hS: 4.5, laju: 6, lajuStasiun: 0.35, sLambat: 9, akselerasi: 1.5, jarak: 72, lendut: 1e-4,
    bawahWahana: 4.45, ruang: 3.2, bandul: 3.4, hambat: 0.0036,
    // Dua baris menghadap ke luar jendela. Urutan isi: sisi dalam dahulu, dekat pintu terakhir.
    kursi: [[-0.68, 0.46], [-0.68, -0.5], [0, -0.5], [-0.06, 0.46], [0.7, -0.5], [0.72, 0.42]]
      .map(([x, z]) => ({ kaki: [x, -4.36, z], bokong: [x, -3.4, z], putar: z < 0 ? 0 : Math.PI })),
    // Perekam di tempat 1 menghadap lembah melewati bahu temannya di tempat 3; tempat 0 dan 2 di depan lensanya kosong.
    perekam: { kaki: [-0.28, -4.36, -0.42], putar: Math.PI, kosong: [0, 2] },
    sMuat: 0.3, sTurun: 8, jalur: [2.7, 3.6], gerbang: 0.4, renggang: 1.05,
    pintu: [1.55, -4.42, 0], tutup: 7.6,
    pagar: [[4.8, -0.2, -6.8], [8.1, -0.2, -6.8], [8.7, 23.4, -8.2], [1.1, -4.9, -7.3], [-1.1, -4.9, -7.3]],
    padat: [[0, -6.1, 1.1, 1.2]], // bilik jaga: [lat, s, setengah lebar, setengah panjang], sama dengan PEPAT_STASIUN di render/properti/resep.js
  },
  tarik: {
    g: 1.7, hS: 4.8, laju: 3, lajuStasiun: 3, sLambat: 0, akselerasi: 1, jarak: 15, lendut: 2.5e-4,
    bawahWahana: 2.6, ruang: 2.4, bandul: 1.7, hambat: 0.006,
    kursi: [{ kaki: [-0.46, 0, 0] }, { kaki: [0.46, 0, 0] }],
    sMuat: 2.2, sTurun: 11, jalur: [-0.4, 0.4], gerbang: -4.2, renggang: 2.05,
    taliDiam: 2.05, lajuNaik: 2.4, kotakTali: -0.74, // tempat tali keluar dari kotak pegas, sama dengan TALI_T di render/properti/wahana.js
    pagar: [[-0.5, -3.55, -13.3], [3.9, -3.55, -13.3]],
    padat: [[0, 0.6, 0.75, 1.2], [4.9, 1.2, 1.15, 1.25]], // roda besar dan rumah jaga
    putarBalik: 2.5, // rad ke kiri, hanya pemain dan perekam; orang lain ke arahTurun, sebab dari sisi kiri rute ke Embun memotong lintasan orang yang ditarik
    menaraAtas: 20, // orang lepas 14,6 m sebelum roda atas lalu berbelok lewat garis tiang, jadi tiang terakhir sudah di belakangnya
  },
};

const mod = (a, n) => ((a % n) + n) % n;
const acakTetap = (i, b) => {
  const v = Math.sin(i * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

function susunLift(medan, data) {
  const J = JENIS[data.jenis];
  if (!J) throw new Error(`Jenis lift tidak dikenal: ${data.jenis}`);
  const { bawah, atas } = data;
  const L = Math.hypot(atas.x - bawah.x, atas.z - bawah.z);
  const ux = (atas.x - bawah.x) / L, uz = (atas.z - bawah.z) / L;
  const rx = -uz, rz = ux;
  const arah = Math.atan2(-ux, -uz);
  const V = data.kecepatan ?? J.laju, v0 = Math.min(J.lajuStasiun, V);
  const ramp = V > v0 ? (1.3 * (V * V - v0 * v0)) / (2 * J.akselerasi) : 0;
  const pStasiun = Math.max(J.sLambat + ramp, 3);
  const pDatar = Math.min(pStasiun, 24); // kabel mendatar hanya sepanjang bangunan stasiun
  const x = (s, lat) => bawah.x + ux * s + rx * lat;
  const z = (s, lat) => bawah.z + uz * s + rz * lat;
  const tanah = (s, lat) => medan.tinggi(x(s, lat), z(s, lat));

  const yBawah = tanah(J.sMuat, J.g) + J.hS, yAtas = tanah(L - J.sTurun, J.g) + J.hS;
  const topang = [
    { s: pDatar, y: yBawah, tetap: true },
    ...data.menara
      .map((m) => ({ s: (m.x - bawah.x) * ux + (m.z - bawah.z) * uz, tinggi: m.tinggi, menara: true }))
      .filter((m) => m.s > pDatar + 6 && m.s < L - (J.menaraAtas ?? pDatar + 6))
      .sort((a, b) => a.s - b.s),
    { s: L - pDatar, y: yAtas, tetap: true },
  ];
  // Menara pertama dan terakhir selalu dekat stasiun, seperti lift asli.
  const dekat = pDatar + 9, dekatAtas = J.menaraAtas ?? dekat;
  if (topang[1].s > dekat + 14) topang.splice(1, 0, { s: dekat, tinggi: J.bawahWahana + 1.5, menara: true });
  if (topang.at(-2).s < L - dekatAtas - 14) topang.splice(-1, 0, { s: L - dekatAtas, tinggi: J.bawahWahana + 1.5, menara: true });
  const butuh = (s) => J.bawahWahana + J.ruang * halus(0, 45, Math.min(s - pDatar, L - pDatar - s));
  // Di dekat stasiun atas kursi dan gondola, menara hanya setinggi yang dibutuhkan wahana, supaya kabel tidak menukik ke stasiun.
  for (const t of topang) t.y ??= tanah(t.s, 0) + (!J.menaraAtas && L - pDatar - t.s < 45 ? Math.min(t.tinggi, butuh(t.s) + 1.5) : t.tinggi);
  // Punggungan di bentang sebelum menara stasiun atas mendapat menara sendiri: menaikkan menara stasiun membuat kabel menukik lagi.
  const [awal, akhir] = topang.slice(-3);
  let punggung = 1, sPunggung = 0;
  for (let s = awal.s + 25; s < akhir.s - 25; s += 2) {
    const kurang = tanah(s, 0) + butuh(s) - campur(awal.y, akhir.y, (s - awal.s) / (akhir.s - awal.s));
    if (awal.menara && !J.menaraAtas && kurang > punggung) { punggung = kurang; sPunggung = s; }
  }
  if (sPunggung) topang.splice(-2, 0, { s: sPunggung, y: tanah(sPunggung, 0) + butuh(sPunggung) + 1.5, menara: true });

  const kasar = (s) => {
    if (s <= topang[0].s) return yBawah;
    let i = 1;
    while (i < topang.length && topang[i].s < s) i++;
    if (i === topang.length) return yAtas;
    const a = topang[i - 1], b = topang[i], l = b.s - a.s, t = (s - a.s) / l;
    return campur(a.y, b.y, t) - 4 * J.lendut * l * l * t * (1 - t);
  };
  // Menara dinaikkan sampai wahana bebas dari salju di sepanjang bentang.
  for (let putaran = 0; putaran < 80; putaran++) {
    let naik = false;
    for (let i = 1; i < topang.length; i++) {
      const a = topang[i - 1], b = topang[i], n = Math.ceil((b.s - a.s) / 4);
      let kurang = 0, di = 0;
      for (let k = 0; k <= n; k++) {
        const t = k / n, s = campur(a.s, b.s, t);
        const y = campur(a.y, b.y, t) - 4 * J.lendut * (b.s - a.s) ** 2 * t * (1 - t);
        const d = Math.max(tanah(s, J.g), tanah(s, -J.g)) + butuh(s) - y;
        if (d > kurang) { kurang = d; di = t; }
      }
      if (kurang < 0.02) continue;
      const wa = a.tetap ? 0 : 1 - di, wb = b.tetap ? 0 : di;
      const w = wa * (1 - di) + wb * di;
      if (w < 1e-3) continue;
      a.y += (wa / w) * kurang; b.y += (wb / w) * kurang;
      naik = true;
    }
    if (!naik) break;
  }
  // Rata-rata bergeser 5 m = lengkung kabel di atas deretan roda katrol.
  const tinggiKabel = (s) => {
    let y = 0;
    for (let k = -4; k <= 4; k++) y += kasar(s + k * 0.55);
    return y / 9;
  };

  // Lintasan tertutup: naik, putar atas, turun, putar bawah. Titik mula di s=0 sisi naik.
  const titik = [];
  const nL = Math.ceil(L), nA = 24;
  for (let i = 0; i <= nL; i++) titik.push([(L * i) / nL, J.g, tinggiKabel((L * i) / nL)]);
  for (let i = 1; i < nA; i++) titik.push([L + J.g * Math.sin((Math.PI * i) / nA), J.g * Math.cos((Math.PI * i) / nA), yAtas]);
  for (let i = nL; i >= 0; i--) titik.push([(L * i) / nL, -J.g, tinggiKabel((L * i) / nL)]);
  for (let i = 1; i <= nA; i++) titik.push([-J.g * Math.sin((Math.PI * i) / nA), -J.g * Math.cos((Math.PI * i) / nA), yBawah]);
  const laju = (s) => campur(v0, V, ramp ? halus(0, ramp, Math.min(s, L - s) - J.sLambat) : 1);
  const waktu = new Float64Array(titik.length);
  for (let i = 1; i < titik.length; i++) {
    const a = titik[i - 1], b = titik[i];
    waktu[i] = waktu[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / laju((a[0] + b[0]) / 2);
  }
  const periode = waktu[waktu.length - 1];
  const wahana = Math.round((periode * V) / J.jarak);
  const selang = periode / wahana;

  // Tabel berjarak waktu sama supaya posisi wahana cukup satu pencarian.
  const n = Math.round(periode / TAB), dt = periode / n;
  const tab = new Float32Array(n * 4); // s, lat, y, percepatan mendatar
  const roda = new Float32Array(n); // 0..1: jepitan sedang di atas deretan roda katrol
  for (let i = 0, k = 1; i < n; i++) {
    const t = i * dt;
    while (waktu[k] < t) k++;
    const f = (t - waktu[k - 1]) / (waktu[k] - waktu[k - 1]);
    for (let c = 0; c < 3; c++) tab[i * 4 + c] = campur(titik[k - 1][c], titik[k][c], f);
  }
  const lajuDatar = (i) => {
    const a = mod(i - 1, n) * 4, b = mod(i + 1, n) * 4;
    return Math.hypot(tab[b] - tab[a], tab[b + 1] - tab[a + 1]) / (2 * dt);
  };
  for (let i = 0; i < n; i++) tab[i * 4 + 3] = (lajuDatar(i + 1) - lajuDatar(i - 1)) / (2 * dt);
  for (let i = 0; i < n; i++) for (const m of topang) if (m.menara) roda[i] = Math.max(roda[i], halus(2.6, 1.8, Math.abs(m.s - tab[i * 4])));
  // Hermite antar sampel: posisi dan arahnya mulus untuk kamera yang ikut menumpang.
  const nilai = (tau, c) => {
    const t = mod(tau, periode) / dt, i = Math.floor(t), f = t - i;
    const a = tab[mod(i - 1, n) * 4 + c], b = tab[mod(i, n) * 4 + c], d = tab[mod(i + 1, n) * 4 + c], e = tab[mod(i + 2, n) * 4 + c];
    return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
  };
  // Sama dengan nilai() untuk ketiga koordinat sekaligus, tau sudah di 0..periode.
  const letak = (tau, o) => {
    const t = tau / dt, i = Math.min(n - 1, Math.floor(t)), f = t - i;
    const a = (i === 0 ? n - 1 : i - 1) * 4, b = i * 4, d = (i + 1 === n ? 0 : i + 1) * 4, e = (i + 2 >= n ? i + 2 - n : i + 2) * 4;
    const wa = 0.5 * f * (-1 + f * (2 - f)), wb = 1 + 0.5 * f * f * (3 * f - 5), wd = 0.5 * f * (1 + f * (4 - 3 * f)), we = 0.5 * f * f * (f - 1);
    o.s = tab[a] * wa + tab[b] * wb + tab[d] * wd + tab[e] * we;
    o.lat = tab[a + 1] * wa + tab[b + 1] * wb + tab[d + 1] * wd + tab[e + 1] * we;
    o.pos[1] = tab[a + 2] * wa + tab[b + 2] * wb + tab[d + 2] * wd + tab[e + 2] * we;
    // Arah dari turunan kurva yang sama.
    const va = -0.5 + f * (2 - 1.5 * f), vb = f * (4.5 * f - 5), vd = 0.5 + f * (4 - 4.5 * f), ve = f * (1.5 * f - 1);
    o.arah = arah - Math.atan2(tab[a + 1] * va + tab[b + 1] * vb + tab[d + 1] * vd + tab[e + 1] * ve, tab[a] * va + tab[b] * vb + tab[d] * vd + tab[e] * ve);
    o.pos[0] = x(o.s, o.lat); o.pos[2] = z(o.s, o.lat);
    // Getar halus saat jepitan melindas roda katrol.
    if (roda[i]) o.pos[1] += 0.007 * Math.sin((o.s / 0.45) * TAU) * roda[i];
  };
  // Saat lintasan sisi naik (atau turun) melewati jarak s.
  const saat = (s, turun = false) => {
    const i0 = turun ? nL + nA : 0, k = (jepit(s, 0, L) / L) * nL, a = turun ? i0 + nL - k : k, i = Math.floor(a);
    return i + 1 < waktu.length ? campur(waktu[i], waktu[i + 1], a - i) : waktu[i];
  };

  const menara = topang.filter((t) => t.menara).map((t) => {
    const px = x(t.s, 0), pz = z(t.s, 0), dasar = medan.tinggi(px, pz), y = tinggiKabel(t.s);
    return { s: t.s, x: px, z: pz, dasar, y, tinggi: y - dasar, arah, lereng: (tinggiKabel(t.s + 3) - tinggiKabel(t.s - 3)) / 6 };
  });
  return {
    id: data.id, nama: data.nama, jenis: data.jenis, data, J, L, ux, uz, rx, rz, arah, laju: V, pStasiun, pDatar, yBawah, yAtas,
    periode, selang, jumlah: wahana, menara, x, z, tanah, tinggiKabel, nilai, letak, saat, tab, sampel: (tau) => Math.min(n - 1, Math.floor(tau / dt)) * 4,
    arahTurun: atas.arah ?? arah,
    tau: {
      muat: saat(J.sMuat), turun: saat(L - J.sTurun), tutup: saat(J.tutup ?? J.sMuat),
      bukaAtas: saat(L - J.sLambat), tutupAtas: saat(L - (J.tutup ?? 0), true), bukaBawah: saat(J.sLambat, true),
    },
    menaraTau: menara.map((m) => saat(m.s)),
  };
}

export function buatSistemLift(medan, opsi = {}) {
  const daftar = medan.lift.map((data) => {
    const l = susunLift(medan, data);
    return Object.assign(l, {
      baris: l.J.jalur.map(() => []),
      // ayun: maju, laju maju, samping, laju samping, lalu nilai tick sebelumnya (maju, samping)
      ayun: new Float32Array(l.jumlah * 6), terpa: new Float32Array(l.jumlah),
      isi: Array.from({ length: l.jumlah }, () => new Array(l.J.kursi.length).fill(null)),
      lepas: new Float64Array(l.jumlah).fill(-1e9), panjangLepas: new Float32Array(l.jumlah), selisihKotak: new Float32Array(l.jumlah),
      gerbang: -1e9, cacah: 0,
    });
  });
  const cari = new Map(daftar.map((l) => [l.id, l]));
  const orang = new Map();
  let tick = 0, sisa = 0, t = 0, tampil = 0;
  let kejadian = [];
  const catat = (jenis, p, tambahan) => kejadian.push({ jenis, id: p.id, lift: p.l.id, waktu: t, ...tambahan });

  // --- wahana ---
  const tauDari = (l, i, w) => mod(w + i * l.selang, l.periode);
  const qa = [0, 0, 0, 1], qb = [0, 0, 0, 1];
  function gantung(l, i, w, o, miring = 0) {
    const tau = tauDari(l, i, w);
    o.tau = tau;
    l.letak(tau, o);
    const a = l.ayun, k = i * 6, f = jepit((w - (t - H)) / H, 0, 1);
    o.maju = campur(a[k + 4], a[k], f) + miring; o.samping = campur(a[k + 5], a[k + 2], f);
    qSumbu(o.quat, 0, 1, 0, o.arah);
    qKali(o.quat, o.quat, qSumbu(qa, 1, 0, 0, o.maju));
    qKali(o.quat, o.quat, qSumbu(qb, 0, 0, 1, o.samping));
    return o;
  }
  const buatW = () => ({ pos: [0, 0, 0], quat: [0, 0, 0, 1], arah: 0, s: 0, lat: 0, tau: 0, maju: 0, samping: 0 });
  const W = buatW();
  const keDunia = (o, w, v) => {
    qPutar(o, w.quat, v);
    o[0] += w.pos[0]; o[1] += w.pos[1]; o[2] += w.pos[2];
    return o;
  };

  function ayunkan(l) {
    const { J, ayun: a } = l, w2 = G / J.bandul, om = Math.sqrt(w2);
    const angin = sistem.angin[0] * l.rx + sistem.angin[1] * l.rz;
    for (let i = 0; i < l.jumlah; i++) {
      const k = i * 6, b = l.sampel(tauDari(l, i, t)), s = l.tab[b], lat = l.tab[b + 1];
      const diStasiun = J.lajuStasiun < l.laju && Math.min(s, l.L - s) < l.pStasiun - 2;
      const redam = 2 * (diStasiun ? 0.8 : J === JENIS.tarik ? 0.12 : 0.05) * om;
      // Embusan berubah lambat: cukup dihitung tiap 8 tick, bergiliran antarwahana.
      if ((tick + i) % 8 === 0) l.terpa[i] = J.hambat * angin * Math.abs(angin) * (1 + 0.8 * derau(t * 0.35 + s * 0.012, 3)) * Math.sign(lat);
      const terpa = diStasiun ? 0 : l.terpa[i];
      a[k + 4] = a[k]; a[k + 5] = a[k + 2];
      a[k + 1] += (-w2 * Math.sin(a[k]) - redam * a[k + 1] - (l.tab[b + 3] / J.bandul) * Math.cos(a[k])) * H;
      a[k] += a[k + 1] * H;
      a[k + 3] += (-w2 * Math.sin(a[k + 2]) - redam * a[k + 3] + terpa / J.bandul) * H;
      a[k + 2] += a[k + 3] * H;
    }
  }
  // Wahana ke-i yang tepat melewati tau dalam tick ini, atau -1. Jarak antarwahana sama, jadi paling banyak satu.
  function lewat(l, tau) {
    const k = Math.floor((t - tau) / l.selang + 1e-9);
    return k > Math.floor((t - H - tau) / l.selang + 1e-9) ? mod(-k, l.jumlah) : -1;
  }

  // --- orang ---
  const sDari = (l, p) => (p.pos[0] - l.data.bawah.x) * l.ux + (p.pos[2] - l.data.bawah.z) * l.uz;
  const latDari = (l, p) => (p.pos[0] - l.data.bawah.x) * l.rx + (p.pos[2] - l.data.bawah.z) * l.rz;
  const ganti = (p, fase) => { p.fase = fase; p.mulai = t; };
  function putarKe(p, arah, cepat) {
    p.arah = bungkus(p.arah + jepit(bungkus(arah - p.arah), -cepat * H, cepat * H));
  }
  // Berjalan ke titik; benar bila sampai.
  function jalan(p, x, z, vMaks, percepat = 1.4) {
    const dx = x - p.pos[0], dz = z - p.pos[2], d = Math.hypot(dx, dz), arah = Math.atan2(-dx, -dz);
    p.laju += jepit(Math.min(vMaks, Math.sqrt(2 * percepat * d)) - p.laju, -4 * H, percepat * H);
    if (d < 0.02) { p.laju = 0; return true; }
    if (d > 0.25) {
      // Yang datang masih meluncur mengikuti skinya sambil berbelok; yang berjalan menunggu badannya menghadap tujuan.
      const cepat = halus(1.7, 2.5, p.laju), mau = p.laju * campur(Math.max(0.2, Math.cos(arah - p.arah) ** 3), 1, cepat);
      // Tujuan yang berganti di tengah jalan tidak menyentak: sisa lajunya dihabiskan ke arah hadap.
      p.lajuNyata = Math.max(mau, Math.min(p.laju, p.lajuNyata - 0.15));
      const luncur = p.lajuNyata > mau ? 1 : cepat;
      const m = Math.min(d, p.lajuNyata * H);
      const kx = campur(dx / d, -Math.sin(p.arah), luncur), kz = campur(dz / d, -Math.cos(p.arah), luncur), k = Math.hypot(kx, kz) || 1;
      p.pos[0] += (kx / k) * m; p.pos[2] += (kz / k) * m;
      putarKe(p, arah, 2.6);
    } else { const m = Math.min(d, p.laju * H); p.pos[0] += (dx / d) * m; p.pos[2] += (dz / d) * m; }
    return d < 0.12;
  }
  const slot = (l, jalur, urut) => {
    const J = l.J;
    return [l.x(J.gerbang - urut * J.renggang, J.g + J.jalur[jalur]), l.z(J.gerbang - urut * J.renggang, J.g + J.jalur[jalur])];
  };
  // Laju paling cepat di belakang orang ke-i di jalurnya selama orang itu sendiri belum sampai di tempatnya (mis. masih melepas ski).
  function tahan(l, p, i) {
    const q = l.baris[p.jalur][i];
    if (!q) return Infinity;
    const [x, z] = slot(l, p.jalur, i);
    return Math.hypot(x - q.pos[0], z - q.pos[2]) < 0.35 ? Infinity : Math.max(0, Math.hypot(q.pos[0] - p.pos[0], q.pos[2] - p.pos[2]) - 0.6);
  }
  // Titik berikutnya [s, lat] menuju (s, lat) di antrean tanpa memotong pagar dan dinding balai: memutari ujungnya, lalu masuk lewat mulut.
  function lewatMulut(l, p, s, lat) {
    const { pagar } = l.J, [[kiri, , ujung], [kanan]] = pagar, s0 = sDari(l, p), lat0 = latDari(l, p);
    const potong = (s1, lat1) => {
      let kena = null, dekat = 1;
      for (const q of pagar) {
        const f = (q[0] - lat0) / (lat1 - lat0), di = s0 + (s1 - s0) * f;
        if (f > 0 && f < dekat && di < q[1] + 0.5 && di > q[2] - 0.5) { kena = q; dekat = f; }
      }
      return kena;
    };
    // Di luar mulut ia masuk lewat tengahnya, tidak menyerempet tiang ujung pagar.
    const serempet = s > ujung && s0 < ujung + 0.3 && (lat0 < kiri + 0.5 || lat0 > kanan - 0.5);
    if (!serempet && !potong(s, lat)) return [s, lat];
    const mulut = Math.min(s, ...pagar.map((q) => q[2])) - 0.8, q = potong(mulut, lat);
    return q ? [q[2] - 0.9, q[0] + Math.sign(lat0 - q[0]) * 0.9] : [mulut, lat];
  }
  // Apakah garis (s0, lat0) ke (s1, lat1) memotong kotak padat yang dilebarkan 0,25 m.
  function memotong([g, c, hl, hs], s0, lat0, s1, lat1) {
    let a = 0, b = 1;
    for (const [o, d, h] of [[s0 - c, s1 - s0, hs + 0.25], [lat0 - g, lat1 - lat0, hl + 0.25]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) >= h) return false; continue; }
      const u = (-h - o) / d, v = (h - o) / d;
      a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v));
    }
    return a < b;
  }
  // Jalan terpendek [panjang, titik pertama] ke tuju lewat paling banyak dua sudut kotak padat k.
  function memutar(k, s0, lat0, tuju, sudut = 2) {
    if (!memotong(k, s0, lat0, ...tuju)) return [Math.hypot(tuju[0] - s0, tuju[1] - lat0), tuju];
    let hasil = [Infinity, tuju];
    if (sudut) for (const i of [-1, 1]) for (const j of [-1, 1]) {
      const s1 = k[1] + i * (k[3] + 0.6), lat1 = k[0] + j * (k[2] + 0.6);
      if (memotong(k, s0, lat0, s1, lat1)) continue;
      const n = Math.hypot(s1 - s0, lat1 - lat0) + memutar(k, s1, lat1, tuju, sudut - 1)[0];
      if (n < hasil[0]) hasil = [n, [s1, lat1]];
    }
    return hasil;
  }
  function lepaskan(p, laju) {
    orang.delete(p.id);
    return { jenis: 'turun', id: p.id, lift: p.l.id, waktu: t, pos: [p.pos[0], medan.tinggi(p.pos[0], p.pos[2]), p.pos[2]], arah: p.arah, kecepatan: laju };
  }
  // Siap berangkat dari depan jalur; pasangan "bersama" saling menunggu.
  const siap = (l, p, dalam) => {
    if (!p || t < p.skiLepas) return false;
    const i = l.baris[p.jalur].indexOf(p);
    if (i < 0 || i >= dalam) return false;
    const [x, z] = slot(l, p.jalur, i);
    return Math.hypot(x - p.pos[0], z - p.pos[2]) < 0.35;
  };
  // Pasangan yang masih di antrean lift yang sama; ia dan p hanya berangkat bersama.
  const temanAntre = (l, p) => {
    const q = orang.get(p.bersama);
    return q && q.bersama === p.id && q.l === l && ['masuk', 'baris'].includes(q.fase) && !q.berangkat ? q : null;
  };
  // Pasangan yang berselang-seling di dua jalur saling menghalangi. Dari tiap lingkaran, pasangan yang datang paling awal
  // didahulukan: temannya bertukar tempat dengan orang terdepan di jalurnya, dan mereka naik wahana berikutnya.
  function uraikan(l, dalam, pergi) {
    const penunggu = l.baris.map(([p]) => (p && siap(l, p, dalam) && !p.berangkat && !pergi.has(p) ? p : null));
    const berikut = penunggu.map((p) => { const q = p && temanAntre(l, p); return q && penunggu[q.jalur] && (siap(l, q, dalam) || l.baris[q.jalur].indexOf(q) >= dalam) ? q.jalur : -1; });
    for (let j = 0; j < berikut.length; j++) {
      const jejak = [];
      let k = j;
      while (k >= 0 && !jejak.includes(k)) { jejak.push(k); k = berikut[k]; }
      if (k !== j) continue;
      const p = jejak.map((i) => penunggu[i]).reduce((a, b) => (b.nomor < a.nomor ? b : a)), q = temanAntre(l, p), b = l.baris[q.jalur];
      const dari = b.indexOf(q), ke = q.jalur === p.jalur ? 1 : 0;
      b[dari] = b[ke]; b[ke] = q;
      // Yang maju lewat sisi luar supaya tidak menembus yang mundur.
      q.pinggir = (Math.sign(l.J.jalur[q.jalur]) || 1) * 0.7;
      for (const i of jejak) berikut[i] = -1;
    }
  }
  function berangkatkan(l, i) {
    const { J } = l, kabin = l.jenis === 'gondola', dalam = kabin ? 4 : 1;
    // Yang di belakang seseorang yang masih menunggu tidak boleh menyalip, dan tidak ada yang meninggalkan pasangannya.
    const pergi = new Set();
    for (let k = 0; k < dalam; k++) for (const b of l.baris) if (siap(l, b[k], dalam) && !b[k].berangkat) pergi.add(b[k]);
    const saring = () => {
      for (let n = -1; n !== pergi.size;) {
        n = pergi.size;
        for (const p of pergi) {
          const b = l.baris[p.jalur], q = temanAntre(l, p);
          if ((q && !pergi.has(q)) || !b.slice(0, b.indexOf(p)).every((r) => pergi.has(r) || r.berangkat)) pergi.delete(p);
        }
      }
    };
    saring();
    const perekam = kabin && orang.get('perekam');
    while (pergi.size > (pergi.has(perekam) ? 4 : J.kursi.length)) { pergi.delete([...pergi].at(-1)); saring(); }
    uraikan(l, dalam, pergi);
    const naik = [...pergi], tempat = new Map();
    if (pergi.has(perekam)) {
      const teman = temanAntre(l, perekam);
      tempat.set(perekam, 1).set(teman, 3);
      naik.filter((p) => p !== perekam && p !== teman).forEach((p, n) => tempat.set(p, 5 - n));
    }
    naik.forEach((p, urut) => {
      const k = kabin ? tempat.get(p) ?? urut : p.jalur;
      l.isi[i][k] = p.id;
      p.wahana = i; p.kursi = k;
      p.berangkat = t + (kabin ? urut * SELISIH_PINTU : 0);
      p.naikPada = (Math.floor(t / l.selang + 1e-9) + 1) * l.selang + l.tau.muat;
    });
    if (pergi.size) { l.gerbang = t; kejadian.push({ jenis: 'gerbang', lift: l.id, waktu: t }); }
  }

  const v3 = [0, 0, 0];
  function langkahOrang(p) {
    const { l } = p, { J } = l;
    p.lalu[0] = p.pos[0]; p.lalu[1] = p.pos[1]; p.lalu[2] = p.pos[2]; p.arahLalu = p.arah;
    const umur = t - p.mulai;
    switch (p.fase) {
      case 'masuk': {
        const [x, z] = slot(l, p.jalur, l.baris[p.jalur].length);
        const d = Math.hypot(x - p.pos[0], z - p.pos[2]);
        // Dekati ekor jalur dari belakang supaya tidak memotong orang yang sudah berbaris.
        const lat = J.g + J.jalur[p.jalur], samping = Math.abs(latDari(l, p) - lat);
        const ekor = J.gerbang - l.baris[p.jalur].length * J.renggang - Math.min(3, samping * 1.2) * halus(0.2, 1, samping), s0 = sDari(l, p), lat0 = latDari(l, p);
        const tuju = (J.padat ?? []).reduce((q, k) => memutar(k, s0, lat0, q)[1], lewatMulut(l, p, ekor, lat));
        // Sisa jalannya per 0,5 m: dua orang yang sama jauh tidak bergantian didahulukan tiap langkah.
        p.jauh = Math.floor(2 * (Math.hypot(tuju[0] - s0, tuju[1] - lat0) + Math.hypot(tuju[0] - ekor, tuju[1] - lat)));
        // Mengalah pada orang di depan yang sisa jalannya ke ekor antrean lebih pendek.
        let vMaks = Math.min(1.6, tahan(l, p, l.baris[p.jalur].length - 1));
        const fx = -Math.sin(p.arah), fz = -Math.cos(p.arah);
        let gx = 0, gz = 0;
        for (const q of orang.values()) {
          if (q === p || q.l !== l || (q.fase !== 'masuk' && q.fase !== 'baris')) continue;
          const ex = q.pos[0] - p.pos[0], ez = q.pos[2] - p.pos[2], e = Math.hypot(ex, ez);
          if (q.fase === 'masuk') {
            // Yang berdampingan rapat juga mengalah, di mana pun arah hadapnya.
            if (e > 2.2 || (e > 0.8 && ex * fx + ez * fz < 0.3 * e)) continue;
            if (q.jauh > p.jauh || (q.jauh === p.jauh && q.nomor > p.nomor)) continue;
            vMaks = Math.min(vMaks, Math.max(0, e - 1.3));
          }
          // Terlalu rapat: menepi supaya keduanya tidak menyatu.
          const w = 3 * Math.max(0, 0.65 - e) / (e || 1);
          gx -= ex * w; gz -= ez * w;
        }
        const sampai = jalan(p, l.x(...tuju), l.z(...tuju), vMaks);
        p.pos[0] += gx * H; p.pos[2] += gz * H;
        // Yang datang meluncur tertahan di pagar dan bergeser di sepanjangnya, tidak menembusnya.
        for (const [g, depan, ujung] of J.pagar) {
          const s = sDari(l, p), sisi = Math.sign(lat0 - g), sisa = (lat0 - g) * sisi - 0.28, dekat = (lat0 - latDari(l, p)) * sisi;
          const lebih = dekat - (sisa > 0 ? Math.sqrt(20 * sisa) * H : Math.max(sisa, -0.01));
          if (s < depan && s > ujung && lebih > 0) { p.pos[0] += l.rx * sisi * lebih; p.pos[2] += l.rz * sisi * lebih; }
        }
        for (const [g, c, hl, hs] of J.padat ?? []) {
          const ds = s0 - jepit(s0, c - hs, c + hs), dl = lat0 - jepit(lat0, g - hl, g + hl), jarak = Math.hypot(ds, dl);
          if (!jarak) continue;
          const ns = ds / jarak, nl = dl / jarak, sisa = jarak - 0.3, dekat = (s0 - sDari(l, p)) * ns + (lat0 - latDari(l, p)) * nl;
          const lebih = dekat - (sisa > 0 ? Math.sqrt(20 * sisa) * H : Math.max(sisa, -0.01));
          if (lebih <= 0) continue;
          p.pos[0] += (l.ux * ns + l.rx * nl) * lebih; p.pos[2] += (l.uz * ns + l.rz * nl) * lebih;
          putarKe(p, Math.atan2(p.pos[0] - l.x(...tuju), p.pos[2] - l.z(...tuju)), 4);
        }
        if ((sampai && tuju[0] === ekor) || d < 0.5) {
          l.baris[p.jalur].push(p);
          if (l.jenis === 'gondola') { p.skiLepas = t + 2.2; p.ski = 'tangan'; p.skiMulai = t + 1.2; }
          ganti(p, 'baris');
        }
        break;
      }
      case 'baris': {
        const urut = l.baris[p.jalur].indexOf(p), [x, z] = slot(l, p.jalur, urut);
        if (p.berangkat && urut === 0 && t >= p.berangkat) {
          l.baris[p.jalur].shift();
          ganti(p, 'maju');
        } else if (t < p.skiLepas) { p.laju = 0; putarKe(p, l.arah, 1.5); }
        else {
          const g = p.pinggir && p.pinggir * halus(0.2, 1, Math.hypot(x - p.pos[0], z - p.pos[2]));
          if (jalan(p, x + l.rx * g, z + l.rz * g, Math.min(1.2, tahan(l, p, urut - 1)))) { p.pinggir = 0; putarKe(p, l.arah, 1.5); }
        }
        break;
      }
      case 'maju': {
        if (l.jenis === 'gondola') {
          gantung(l, p.wahana, t, W);
          keDunia(v3, W, J.pintu);
          // Memutar lewat depan jalur sebelah, supaya tidak menembus yang baru maju ke kepala antrean itu.
          const depan = 0.6 * halus(0.3, 1.2, latDari(l, p) - J.g - J.pintu[0]);
          if (jalan(p, v3[0] + l.ux * depan, v3[2] + l.uz * depan, 1.3)) {
            p.ski = 'rak'; p.skiMulai = t;
            ganti(p, 'naik');
          }
          break;
        }
        const k = J.kursi[p.kursi].kaki;
        if (jalan(p, l.x(J.sMuat - k[2], J.g + k[0]), l.z(J.sMuat - k[2], J.g + k[0]), 1.6, 1.8)) putarKe(p, l.arah, 2);
        if (t >= p.naikPada) {
          ganti(p, 'naik');
          p.mulai = p.naikPada;
          l.ayun[p.wahana * 6 + 1] += 0.05;
          catat('naik', p, { wahana: p.wahana, kursi: p.kursi });
        }
        break;
      }
      case 'naik':
        if (l.jenis === 'gondola' ? umur > 2.3 : umur > (l.jenis === 'tarik' ? J.lajuNaik : 0.9)) {
          ganti(p, 'menumpang');
          if (l.jenis === 'gondola') catat('naik', p, { wahana: p.wahana, kursi: p.kursi });
        }
        break;
      case 'keluar': {
        if (umur < p.tunda + 1.9) break;
        l.isi[p.wahana][p.kursi] = null;
        dudukan(p.id, D, t);
        p.pos[0] = p.lalu[0] = D.pos[0]; p.pos[1] = p.lalu[1] = D.pos[1]; p.pos[2] = p.lalu[2] = D.pos[2];
        p.arah = p.arahLalu = D.arah; p.laju = 0.6;
        p.ski = 'tangan'; p.skiMulai = t; p.tahap = 0;
        ganti(p, 'jalan');
        break;
      }
      case 'jalan': {
        // Menyusuri peron ke depan stasiun, lalu ke tempat memasang ski.
        const geser = (p.kursi % 4) * 1.25 - 0.6, baris = p.kursi > 3 ? 2.6 : 0;
        const tuju = p.tahap === 0 ? [l.L + J.g + 1.5, J.g + 2.6 + (p.kursi % 2) * 0.7] : [l.L + J.g + 7.5 + baris, J.g + geser];
        if (jalan(p, l.x(...tuju), l.z(...tuju), 1.35) && p.tahap++ === 1) {
          p.ski = 'kaki'; p.skiMulai = t + 0.4;
          ganti(p, 'pasang');
        }
        break;
      }
      case 'pasang':
        p.laju = 0;
        putarKe(p, l.arahTurun, 1.4);
        if (umur > 2.4 && Math.abs(bungkus(l.arahTurun - p.arah)) < 0.02) kejadian.push(lepaskan(p, 0));
        break;
      case 'luncur': {
        // Meluncur keluar dari bawah kursi, baru berbelok ke arah turun.
        const s = sDari(l, p), kanan = bungkus(l.arahTurun - p.arah) < 0;
        const tarik = l.jenis === 'tarik';
        const tuju = !tarik ? l.arahTurun - J.kursi[p.kursi].kaki[0] * 0.12 : p.id === 'pemain' || p.id === 'perekam' ? l.arah + J.putarBalik : l.arahTurun;
        if (tarik || s > l.L + (kanan ? 0.3 : J.g + 1.4)) putarKe(p, tuju, tarik ? 0.7 : 0.6);
        p.laju += jepit((tarik ? 2.6 : 2.7) - p.laju, -0.8 * H, 1.3 * H);
        p.pos[0] -= Math.sin(p.arah) * p.laju * H; p.pos[2] -= Math.cos(p.arah) * p.laju * H;
        const lurus = Math.abs(bungkus(tuju - p.arah)) < 0.02;
        if (umur > 9 || (lurus && (tarik ? umur > 1 : s > l.L + J.g + 4 || umur > 5))) kejadian.push(lepaskan(p, p.laju));
        break;
      }
    }
    if (p.fase !== 'naik' && p.fase !== 'menumpang' && p.fase !== 'keluar') p.pos[1] = medan.tinggi(p.pos[0], p.pos[2]);
  }
  function mulaiTurun(p) {
    const { l } = p;
    if (l.jenis === 'gondola') {
      p.tunda = SELISIH_PINTU * l.isi[p.wahana].filter((x, k) => x !== null && k > p.kursi).length;
      return ganti(p, 'keluar');
    }
    // Keadaan awal tick ini; langkahOrang di tick yang sama memajukannya ke t.
    dudukan(p.id, D, t - H);
    p.pos[0] = p.lalu[0] = D.pos[0]; p.pos[1] = p.lalu[1] = D.pos[1]; p.pos[2] = p.lalu[2] = D.pos[2];
    p.arah = p.arahLalu = l.arah;
    p.yMulai = D.pos[1];
    p.laju = l.jenis === 'tarik' ? l.laju : l.J.lajuStasiun;
    if (l.jenis === 'tarik') batangTarik(l, p.wahana, t, B);
    l.isi[p.wahana][p.kursi] = null;
    if (l.jenis === 'tarik' && l.isi[p.wahana].every((x) => x === null)) lepasBatang(l, p.wahana, B);
    ganti(p, 'luncur');
  }
  // Kotak pegas belum searah talinya saat batang baru dilepas; ia mengejar, bukan melompat.
  const miringKotak = (l, i, w) => l.selisihKotak[i] * Math.exp(-3 * (w - l.lepas[i]));
  // Tali T-bar tergulung balik oleh pegas sambil berayun dari sudut tariknya.
  function lepasBatang(l, i, B) {
    gantung(l, i, t, W);
    const mundur = (W.pos[0] - B.pos[0]) * l.ux + (W.pos[2] - B.pos[2]) * l.uz, turun = W.pos[1] - B.pos[1];
    l.selisihKotak[i] = W.maju + miringKotak(l, i, t) + Math.atan2(mundur, turun);
    l.lepas[i] = t; l.panjangLepas[i] = Math.hypot(mundur, turun);
    l.ayun[i * 6] = l.ayun[i * 6 + 4] = -Math.atan2(mundur, turun);
    l.ayun[i * 6 + 1] = 0;
  }

  const orangBaru = (id, l, isi) => ({
    id, l, jalur: 0, nomor: l.cacah++, jauh: Infinity, bersama: null, fase: 'masuk', mulai: t, pos: [0, 0, 0], lalu: [0, 0, 0], arah: l.arah, arahLalu: l.arah,
    laju: 0, wahana: -1, kursi: -1, tunda: 0, berangkat: 0, naikPada: 0, skiLepas: 0, ski: 'kaki', skiLalu: 'kaki', skiMulai: 0, tahap: 0, yMulai: 0, pinggir: 0, lajuNyata: 0, ...isi,
  });
  function satuTick() {
    tick++;
    t = tick * H;
    for (const l of daftar) {
      ayunkan(l);
      // Kelompok berikutnya berangkat begitu wahana sebelumnya lewat; mereka naik wahana sesudahnya.
      if (l.jenis === 'gondola') {
        const i = lewat(l, l.tau.muat);
        if (i >= 0) berangkatkan(l, i);
      } else {
        const i = lewat(l, 0);
        if (i >= 0) berangkatkan(l, mod(i - 1, l.jumlah));
      }
      const j = lewat(l, l.tau.turun);
      if (j >= 0) for (const id of [...l.isi[j]]) if (id !== null && orang.get(id).fase === 'menumpang') mulaiTurun(orang.get(id));
      l.menaraTau.forEach((tau, m) => {
        const k = lewat(l, tau);
        if (k >= 0 && l.isi[k].some((x) => x !== null)) kejadian.push({ jenis: 'menara', lift: l.id, wahana: k, menara: m, waktu: t });
      });
    }
    for (const p of orang.values()) langkahOrang(p);
  }

  // --- keluaran ---
  const buatD = () => ({
    pos: [0, 0, 0], quat: [0, 0, 0, 1], bokong: [0, 0, 0], arah: 0, mode: '', fase: '', duduk: 0, laju: 0, lift: null, wahana: -1, kursi: -1,
    palang: 0, tumpang: null, ski: 'kaki', skiPos: [0, 0, 0], skiQuat: [0, 0, 0, 1], tali: null,
  });
  const D = buatD(), B = { pos: [0, 0, 0], quat: [0, 0, 0, 1] }, W2 = buatW();
  const nor = [0, 1, 0], dep = [0, 0, -1], q1 = [0, 0, 0, 1], q2 = [0, 0, 0, 1], b1 = [0, 0, 0], k1 = [0, 0, 0];

  const palangKursi = (l, tau) => halus(l.tau.muat + 3.2, l.tau.muat + 5, tau) * halus(l.tau.turun - 9, l.tau.turun - 11, tau);
  const tarikLag = (J, laju, u) => {
    // Integral dari (laju kabel - laju orang) selama orang dipercepat halus.
    const x = jepit(u / J.lajuNaik, 0, 1);
    return laju * J.lajuNaik * (x - (x ** 3 - x ** 4 / 2));
  };
  function dataranQuat(o, x, z, arah, tegak) {
    if (tegak) return qSumbu(o, 0, 1, 0, arah);
    medan.normal(x, z, nor);
    dep[0] = -Math.sin(arah); dep[1] = 0; dep[2] = -Math.cos(arah);
    return qArah(o, nor, dep);
  }

  function dudukan(id, o = buatD(), w = tampil) {
    const p = orang.get(id);
    if (!p) return null;
    const { l } = p, { J } = l, umur = Math.max(0, w - p.mulai);
    o.fase = p.fase; o.lift = l.id; o.wahana = p.wahana; o.kursi = p.kursi; o.palang = 0; o.duduk = 0; o.tali = null; o.ski = p.ski;
    const naikan = p.fase === 'naik' || p.fase === 'menumpang' || p.fase === 'keluar';
    if (!naikan) {
      const f = jepit((w - (t - H)) / H, 0, 1);
      for (let c = 0; c < 3; c++) o.pos[c] = campur(p.lalu[c], p.pos[c], f);
      o.arah = bungkus(p.arahLalu + bungkus(p.arah - p.arahLalu) * f);
      o.laju = p.laju;
      o.mode = p.fase === 'luncur' ? 'meluncur' : 'antre';
      dataranQuat(o.quat, o.pos[0], o.pos[2], o.arah, p.ski !== 'kaki');
      if (p.fase === 'luncur' && l.jenis === 'kursi') {
        o.duduk = halus(0.7, 0, umur);
        o.pos[1] = campur(p.yMulai, o.pos[1], halus(0, 0.6, umur));
      }
    } else if (l.jenis === 'tarik') {
      gantung(l, p.wahana, w, W);
      const s = W.s - (p.fase === 'naik' ? tarikLag(J, l.laju, umur) : tarikLag(J, l.laju, 1e9)), k = J.kursi[p.kursi].kaki[0];
      const lat = J.g + k + olengTarik(w);
      // Awal ditarik: dari tempat berdiri sebenarnya.
      const e = p.fase === 'naik' ? halus(0, 1, umur) : 1;
      o.pos[0] = campur(p.pos[0], l.x(s, lat), e); o.pos[2] = campur(p.pos[2], l.z(s, lat), e);
      o.pos[1] = medan.tinggi(o.pos[0], o.pos[2]);
      o.arah = l.arah;
      dataranQuat(o.quat, o.pos[0], o.pos[2], o.arah, false);
      o.mode = 'tarik'; o.laju = l.laju * (p.fase === 'naik' ? halus(0, J.lajuNaik, umur) : 1);
      batangTarik(l, p.wahana, w, B);
      o.tali = [B.pos[0], B.pos[1], B.pos[2]];
    } else {
      gantung(l, p.wahana, w, W);
      const merekam = p.id === 'perekam' && J.perekam, kursi = merekam || J.kursi[p.kursi];
      let e = 1;
      o.arah = W.arah; o.laju = l.laju;
      if (l.jenis === 'kursi') {
        keDunia(o.pos, W, kursi.kaki);
        for (let c = 0; c < 4; c++) o.quat[c] = W.quat[c];
        if (p.fase === 'naik') {
          e = halus(0, 0.85, umur);
          for (let c = 0; c < 3; c++) o.pos[c] = campur(p.pos[c], o.pos[c], e);
          dataranQuat(q1, p.pos[0], p.pos[2], p.arah, false);
          campurQuat(o.quat, q1, o.quat, e);
        }
        o.duduk = e; o.mode = 'duduk'; o.palang = palangKursi(l, W.tau);
      } else {
        // Pintu -> tengah kabin -> tempat berdiri; jalannya terbalik saat keluar.
        const m = p.fase === 'naik' ? jepit((umur - 0.6) / 1.6, 0, 1) : p.fase === 'keluar' ? 1 - jepit((umur - p.tunda) / 1.5, 0, 1) : 1;
        const a = halus(0, 0.55, m), b = halus(0.45, 1, m), d = J.pintu;
        k1[0] = campur(campur(d[0], 0.45, a), kursi.kaki[0], b);
        k1[1] = campur(d[1], kursi.kaki[1], a);
        k1[2] = campur(campur(d[2], 0, a), kursi.kaki[2], b);
        keDunia(o.pos, W, k1);
        if (p.fase === 'naik') {
          const f = halus(0, 0.5, umur);
          for (let c = 0; c < 3; c++) o.pos[c] = campur(p.pos[c], o.pos[c], f);
        }
        // Masuk menghadap ke dalam (kiri arah jalan), lalu ke jendela; keluar menghadap pintu.
        const kePintu = p.fase === 'keluar' ? -Math.PI / 2 : Math.PI / 2;
        const awal = p.fase === 'naik' ? bungkus(p.arah - W.arah) : kePintu;
        const hadap = p.fase === 'naik' ? awal + bungkus(kePintu - awal) * halus(0, 0.6, umur) : kePintu;
        const putar = hadap + bungkus(kursi.putar + (merekam || p.id === 'pemain' ? 0 : (acakTetap(p.nomor, 5) - 0.5) * 0.9) - hadap) * (p.fase === 'keluar' ? halus(0, 0.6, p.tunda - umur + 0.6) : b);
        o.arah = bungkus(W.arah + putar);
        qKali(o.quat, W.quat, qSumbu(q1, 0, 1, 0, putar));
        o.mode = 'berdiri';
      }
    }
    qSatuan(o.quat);
    if (l.jenis === 'kursi' && naikan) keDunia(o.bokong, W, J.kursi[p.kursi].bokong);
    else { b1[0] = 0; b1[1] = 0.95; b1[2] = 0; qPutar(o.bokong, o.quat, b1); for (let c = 0; c < 3; c++) o.bokong[c] += o.pos[c]; }
    letakSki(p, l, o, w);
    o.tumpang = tumpang(p, l, o, umur);
    return o;
  }
  // Isian fisika/ski.js tumpangi() dan keadaan.menumpang di gerak/pose.js; objeknya tetap sama selama `o` dipakai ulang.
  function tumpang(p, l, o, umur) {
    const T = o.tumpang ?? { jenis: 'diam', pos: o.pos, arah: 0, fase: 'duduk', kemajuan: 1, sisi: 1, goyang: 0, ujungTurun: 0 };
    T.pos = o.pos; T.arah = o.arah; T.jenis = 'diam'; T.fase = 'duduk'; T.kemajuan = 1; T.ujungTurun = 0;
    T.sisi = l.jenis === 'tarik' && p.kursi === 1 ? -1 : 1;
    if (l.jenis === 'gondola') { if (o.ski !== 'kaki') T.jenis = 'gondola'; return T; }
    if (l.jenis === 'tarik') { if (p.fase === 'naik' || p.fase === 'menumpang') T.jenis = 'tarik'; return T; }
    if (p.fase === 'maju') { T.jenis = 'kursi'; T.fase = 'tunggu'; T.kemajuan = 0; }
    if (p.fase === 'naik') { T.jenis = 'kursi'; T.fase = 'masuk'; T.kemajuan = jepit(0.35 + (0.65 * umur) / 0.85, 0, 1); }
    if (p.fase === 'menumpang') { T.jenis = 'kursi'; T.ujungTurun = 0.6 * halus(l.tau.muat + 2, l.tau.muat + 5, W.tau) * halus(l.tau.turun - 1, l.tau.turun - 4, W.tau) * (1 - 0.6 * o.palang); }
    if (p.fase === 'luncur' && umur < 0.93) { T.jenis = 'kursi'; T.fase = 'turun'; T.kemajuan = (0.75 * umur) / 0.7; }
    return T;
  }
  function campurQuat(o, a, b, f) {
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
    for (let c = 0; c < 4; c++) o[c] = a[c] * (1 - f) + b[c] * s * f;
    return qSatuan(o);
  }
  // Sepasang ski: di kaki, dipegang tegak di kanan badan, atau di rak luar kabin.
  const sp = [0, 0, 0], sq = [0, 0, 0, 1], tegak = [Math.SQRT1_2, 0, 0, Math.SQRT1_2], miring = [0, 0, 0, 1];
  function tempatSki(jenis, p, l, o, w, op, oq) {
    if (jenis === 'rak') {
      gantung(l, p.wahana, w, W2);
      const k = p.kursi;
      keDunia(op, W2, [1.16, -3.42, (k < 4 ? -1 : 1) * (0.62 + (k % 4) * 0.115)]);
      qKali(oq, W2.quat, tegak);
      return;
    }
    if (jenis === 'tangan') {
      sp[0] = 0.3; sp[1] = 1.02; sp[2] = -0.16;
      qPutar(op, o.quat, sp);
      qKali(oq, o.quat, qKali(miring, qSumbu(miring, 1, 0, 0, 0.09), tegak));
    } else { op[0] = 0; op[1] = 0; op[2] = 0; for (let c = 0; c < 4; c++) oq[c] = o.quat[c]; }
    for (let c = 0; c < 3; c++) op[c] += o.pos[c];
  }
  function letakSki(p, l, o, w) {
    tempatSki(p.ski, p, l, o, w, o.skiPos, o.skiQuat);
    if (p.ski === p.skiLalu) return;
    const f = halus(0, 0.7, w - p.skiMulai);
    if (f >= 1) { p.skiLalu = p.ski; return; }
    tempatSki(p.skiLalu, p, l, o, w, sp2, sq);
    for (let c = 0; c < 3; c++) o.skiPos[c] = campur(sp2[c], o.skiPos[c], f);
    campurQuat(o.skiQuat, sq, o.skiQuat, f);
    if (f < 0.02) o.ski = p.skiLalu;
  }
  const sp2 = [0, 0, 0];

  // Pasangan di T-bar oleng bersama batangnya.
  const olengTarik = (w) => 0.05 * derau(w * 0.4, 7);
  // Posisi batang T: tergantung di tali pegas, atau di belakang paha penumpang.
  function batangTarik(l, i, w, o) {
    const { J } = l;
    gantung(l, i, w, W2);
    const lama = w - l.lepas[i];
    const pj = J.taliDiam + 0.5 + (lama < 6 ? (l.panjangLepas[i] - J.taliDiam - 0.5) * Math.exp(-lama * 1.7) : 0);
    qPutar(o.pos, W2.quat, [0, -pj, 0]);
    for (let c = 0; c < 3; c++) o.pos[c] += W2.pos[c];
    for (let c = 0; c < 4; c++) o.quat[c] = W2.quat[c];
    const p = orang.get(l.isi[i].find((x) => x !== null));
    if (!p) return o;
    // Turun ke tangan penumpang menjelang wahana tiba.
    const e = p.fase === 'maju' ? halus(-1.6, -0.1, w - p.naikPada) : 1;
    if (e <= 0) return o;
    // 0,8 m di atas ski dan 0,16 m di belakang sumbu badan, yang tegak lurus salju.
    const s = p.fase === 'maju' ? J.sMuat : W2.s - tarikLag(J, l.laju, p.fase === 'naik' ? w - p.mulai : 1e9), lat = J.g + olengTarik(w), x = l.x(s, lat), z = l.z(s, lat);
    dataranQuat(q1, x, z, l.arah, false);
    b1[0] = 0; b1[1] = 0.8; b1[2] = 0.16;
    qPutar(b1, q1, b1);
    b1[0] += x; b1[1] += medan.tinggi(x, z); b1[2] += z;
    for (let c = 0; c < 3; c++) o.pos[c] = campur(o.pos[c], b1[c], e);
    // Batangnya segaris dengan tali yang menariknya, palangnya melintang lift.
    b1[0] = 0; b1[1] = J.kotakTali; b1[2] = 0;
    qPutar(b1, W2.quat, b1);
    for (let c = 0; c < 3; c++) b1[c] += W2.pos[c] - o.pos[c];
    const maju = b1[0] * l.ux + b1[2] * l.uz, kanan = b1[0] * l.rx + b1[2] * l.rz;
    qSumbu(q1, 0, 1, 0, l.arah);
    qKali(q1, q1, qSumbu(q2, 1, 0, 0, -Math.atan2(maju, b1[1])));
    qKali(q1, q1, qSumbu(q2, 0, 0, 1, -Math.asin(kanan / Math.hypot(...b1))));
    campurQuat(o.quat, o.quat, q1, e);
    return o;
  }

  const sistem = {
    lift: daftar,
    angin: opsi.angin ?? [2, 1], // m/s, sumbu x dan z dunia
    skala: 1, // percepatan waktu; tick tetap, jadi hasil simulasi tidak berubah
    get waktu() { return tampil; },
    get kejadian() { return kejadian; }, // {jenis:'gerbang'|'naik'|'menara'|'turun', ...} selama langkah() terakhir
    langkah(dt) {
      kejadian = [];
      sisa += dt * sistem.skala;
      while (sisa > 1e-9) { satuTick(); sisa -= H; }
      tampil = t + sisa;
      return kejadian;
    },
    // asal: {pos:[x,y,z], arah, bersama?: id lain yang harus satu wahana}
    antre(idLift, id, asal) {
      const l = cari.get(idLift);
      if (!l || orang.has(id)) return false;
      const teman = orang.get(asal.bersama);
      const panjang = l.baris.map((b, j) => b.length + [...orang.values()].filter((q) => q.l === l && q.fase === 'masuk' && q.jalur === j).length);
      let jalur = 0, nilai = Infinity;
      panjang.forEach((n, j) => {
        const v = n + (teman?.l === l && (l.jenis === 'gondola' ? 0 : teman.jalur === j) ? 100 : 0) + acakTetap(sistem.lift.indexOf(l) * 7 + j + l.cacah, 1) * 0.5;
        if (v < nilai) { nilai = v; jalur = j; }
      });
      const pos = [asal.pos[0], medan.tinggi(asal.pos[0], asal.pos[2]), asal.pos[2]];
      orang.set(id, orangBaru(id, l, { jalur, bersama: asal.bersama ?? null, pos, lalu: [...pos], arah: asal.arah ?? l.arah, arahLalu: asal.arah ?? l.arah, laju: asal.laju ?? 0, lajuNyata: asal.laju ?? 0 }));
      if (teman) teman.bersama = id;
      return true;
    },
    // Menaruh orang langsung di wahana yang sedang naik, seolah ia naik dari bawah; tanpa kejadian 'naik'. Benar bila berhasil.
    dudukkan(idLift, id, wahana, kursi) {
      const l = cari.get(idLift), isi = l?.isi[wahana], K = l?.J.kursi;
      if (!isi || !K[kursi] || orang.has(id) || isi[kursi] !== null) return false;
      const tau = tauDari(l, wahana, t);
      if (tau < Math.max(l.tau.muat + 5, l.tau.tutup + 1) || tau > l.tau.turun - 12) return false;
      if (isi.includes('perekam') && l.J.perekam?.kosong.includes(kursi)) return false;
      const ski = l.jenis === 'gondola' ? 'rak' : 'kaki';
      orang.set(id, orangBaru(id, l, { fase: 'menumpang', wahana, kursi, ski, skiLalu: ski }));
      isi[kursi] = id;
      return true;
    },
    // Keluar dari antrean; tidak bisa sesudah berangkat dari gerbang.
    batal(id) {
      const p = orang.get(id);
      if (!p || (p.fase !== 'masuk' && p.fase !== 'baris') || p.berangkat) return false;
      const b = p.l.baris[p.jalur], i = b.indexOf(p);
      if (i >= 0) b.splice(i, 1);
      orang.delete(id);
      return true;
    },
    // Melepas batang T di tengah jalan: isi kejadian 'turun', atau null bila sedang tidak bisa.
    lepas(id) {
      const p = orang.get(id);
      if (!p || p.l.jenis !== 'tarik' || p.fase !== 'menumpang') return null;
      mulaiTurun(p);
      return lepaskan(p, p.laju);
    },
    // Mengeluarkan orang dari lift di fase apa pun tanpa kejadian 'turun', untuk pemain yang dipindahkan.
    buang(id) {
      const p = orang.get(id);
      if (!p) return false;
      const { l } = p, b = l.baris[p.jalur], i = b.indexOf(p);
      if (i >= 0) b.splice(i, 1);
      const isi = p.wahana >= 0 ? l.isi[p.wahana] : null;
      if (isi && isi[p.kursi] === id) {
        const ditarik = l.jenis === 'tarik' && (p.fase === 'naik' || p.fase === 'menumpang');
        if (ditarik) batangTarik(l, p.wahana, t, B);
        isi[p.kursi] = null;
        if (ditarik && isi.every((x) => x === null)) lepasBatang(l, p.wahana, B);
      }
      const teman = orang.get(p.bersama);
      if (teman?.bersama === id) teman.bersama = null;
      orang.delete(id);
      return true;
    },
    dudukan: (id, o) => dudukan(id, o),
    fase: (id) => orang.get(id)?.fase ?? null,
    // Keadaan gambar wahana ke-i: {pos, quat, palang, pintu, isi, batang?}
    wahana(l, i, o = buatW()) {
      gantung(l, i, tampil, o, miringKotak(l, i, tampil));
      o.isi = l.isi[i];
      o.palang = l.jenis === 'kursi' && l.isi[i].some((x) => x !== null) ? palangKursi(l, o.tau) : 0;
      o.pintu = 0;
      if (l.jenis === 'gondola') {
        const { tutup, bukaAtas, tutupAtas, bukaBawah } = l.tau, u = o.tau;
        o.pintu = Math.max(halus(tutup, tutup - 1.6, u), halus(bukaAtas, bukaAtas + 1.6, u) * halus(tutupAtas, tutupAtas - 1.6, u), halus(bukaBawah, bukaBawah + 1.6, u));
      }
      if (l.jenis === 'tarik') o.batang = batangTarik(l, i, tampil, o.batang ?? { pos: [0, 0, 0], quat: [0, 0, 0, 1] });
      return o;
    },
    // 0 tertutup .. 1 terbuka
    bukaGerbang: (l) => halus(0, 0.35, tampil - l.gerbang) * halus(3.4, 2.8, tampil - l.gerbang),
    panjangAntre: (idLift) => cari.get(idLift).baris.reduce((n, b) => n + b.length, 0),
    // Titik ajakan antre: tengah mulut antrean dan jari-jarinya.
    mulutAntre(idLift) {
      const l = cari.get(idLift), J = l.J, tengah = J.g + J.jalur.reduce((a, b) => a + b, 0) / J.jalur.length;
      const s = J.gerbang - Math.max(4, ...l.baris.map((b) => b.length)) * J.renggang - 3;
      return { x: l.x(s, tengah), z: l.z(s, tengah), radius: 6, arah: l.arah };
    },
    ambilLift: (idLift) => cari.get(idLift),
  };
  return sistem;
}
