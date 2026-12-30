// Balapan: hitung mundur, gerbang, pos waktu, lawan, bayangan rekor pribadi, dan hasil.
// Gerbang yang terlewat berarti diskualifikasi: pembalap boleh naik lagi dan melewatinya, tetapi bila sampai finis
// gerbangnya masih terlewat, waktunya tidak sah.
import { jepit, buatAcak } from '../fisika/mat.js';
import { buatPakaian } from '../npc/sifat.js';
import { BALAPAN, susunLintasan, tempatStart } from './lintasan.js';
import { buatLawan } from './lawan.js';
import { simpananBrowser } from '../masukan/simpanan.js';
import { buatPerekam, buatBayangan, simpanRekor, bacaRekor } from './bayangan.js';
import { ACUAN } from './acuan.js';
import { LEBAR_KAIN, kenaGerbang } from './senggol.js';

const HITUNG = 3; // s
const BATAS_KELUAR = 70, BATAS_WAKTU = 600;

// Watak lawan adu cepat. Urutannya bukan jaminan menang: garis dan kesalahan tiap orang berbeda tiap kali.
const LAWAN = [
  { nama: 'Bima', kemahiran: 0.95, berani: 0.95, teliti: 0.7, salah: 0.02, reaksi: 0.16, massa: 90 },
  { nama: 'Sekar', kemahiran: 0.96, berani: 0.84, teliti: 0.92, salah: 0.008, reaksi: 0.22, massa: 68 },
  { nama: 'Raka', kemahiran: 0.87, berani: 0.9, teliti: 0.45, salah: 0.05, reaksi: 0.3, massa: 86 },
  { nama: 'Ayu', kemahiran: 0.85, berani: 0.7, teliti: 0.8, salah: 0.02, reaksi: 0.26, massa: 62 },
  { nama: 'Galih', kemahiran: 0.8, berani: 0.62, teliti: 0.6, salah: 0.03, reaksi: 0.35, massa: 80 },
];

// Pembalap patokan di balik waktu medali; pengalinya memberi ruang bagi pemain biasa.
export const PATOKAN = { kemahiran: 0.88, berani: 0.75, teliti: 0.95, salah: 0, reaksi: 0.15, benih: 2 };
export const MEDALI = [['emas', 1], ['perak', 1.12], ['perunggu', 1.35]];

// Sidik letak start, finis, dan semua tiang (dm): rekor dari susunan lain tidak dipakai.
export const versiLintasan = (l) => `${l.gerbang.length}-${[l.start, l.finis, ...l.gerbang.flatMap((g) => [g.dalam, g.luar])].reduce((h, p) => (Math.imul(h, 31) + Math.round(p.x * 10) * 7919 + Math.round(p.z * 10)) | 0, 0)}`;

// Pencatat gerbang satu pembalap. langkah() dipanggil tiap langkah fisika dengan letak kaki; perlintasan dihitung di antara dua letak.
export function buatPencatat(lintasan) {
  const G = lintasan.gerbang, F = lintasan.finis, garisFinis = { x: F.x, z: F.z, arah: F.arah, lebar: lintasan.lebarJalur };
  const lalu = [0, 0], o = { berikut: 0, terlewat: [], selesai: false, waktu: 0, pos: [], mulai, langkah };
  function mulai(x, z) { lalu[0] = x; lalu[1] = z; o.berikut = 0; o.terlewat = []; o.selesai = false; o.waktu = 0; o.pos = []; }
  // Bagian langkah (0..1) saat bidang gerbang dilintasi searah lomba, dan geserannya dari tengah; null bila tidak.
  const L = { t: 0, samping: 0 };
  function lintas(g, x, z) {
    const fx = -Math.sin(g.arah), fz = -Math.cos(g.arah);
    const a = (lalu[0] - g.x) * fx + (lalu[1] - g.z) * fz, b = (x - g.x) * fx + (z - g.z) * fz;
    if (a >= 0 || b < 0) return null;
    L.t = a / (a - b);
    L.samping = (lalu[0] + (x - lalu[0]) * L.t - g.x) * -fz + (lalu[1] + (z - lalu[1]) * L.t - g.z) * fx;
    return L;
  }
  function langkah(waktu, dt, x, z, kejadian) {
    if (o.selesai) return;
    const saat = (t) => waktu - dt * (1 - t);
    const lolosi = (g, w, tambahan) => {
      kejadian.push({ jenis: 'gerbang', nomor: g.nomor, waktu: w, ...tambahan });
      const p = lintasan.pos.indexOf(g.nomor);
      if (p >= 0) { o.pos[p] = w; kejadian.push({ jenis: 'pos', ke: p, waktu: w }); }
    };
    for (let i = o.berikut; i < G.length; i++) {
      const g = G[i], c = lintas(g, x, z);
      if (!c || Math.abs(c.samping) > (i === o.berikut ? 40 : g.lebar / 2)) continue;
      const lolos = Math.abs(c.samping) <= g.lebar / 2;
      for (let j = o.berikut; j < (lolos ? i : i + 1); j++) { o.terlewat.push(G[j].nomor); kejadian.push({ jenis: 'terlewat', nomor: G[j].nomor }); }
      o.berikut = i + 1;
      if (lolos) lolosi(g, saat(c.t));
    }
    // Kembali naik dan melewati gerbang yang tadi terlewat menghapus kesalahannya.
    for (let j = 0; j < o.terlewat.length; j++) {
      const g = G[o.terlewat[j] - 1], c = lintas(g, x, z);
      if (c && Math.abs(c.samping) <= g.lebar / 2) { o.terlewat.splice(j--, 1); lolosi(g, saat(c.t), { ulang: true }); }
    }
    const f = lintas(garisFinis, x, z);
    if (f && Math.abs(f.samping) <= garisFinis.lebar / 2) {
      for (let j = o.berikut; j < G.length; j++) { o.terlewat.push(G[j].nomor); kejadian.push({ jenis: 'terlewat', nomor: G[j].nomor }); }
      o.berikut = G.length; o.selesai = true; o.waktu = saat(f.t);
      kejadian.push({ jenis: 'finis', waktu: o.waktu });
    }
    lalu[0] = x; lalu[1] = z;
  }
  return o;
}

// Benda untuk render/properti.js: tiang atau panel tiap gerbang, gawang start dan finis.
export function propertiLintasan(l) {
  const isi = [
    { jenis: 'gawang', x: l.start.x + Math.sin(l.start.arah) * 1.5, z: l.start.z + Math.cos(l.start.arah) * 1.5, arah: l.start.arah, lebar: l.start.lebar + 2, tinggi: 3.4, teks: 'START', pondok: l.jenis !== 'cepat' },
    { jenis: 'gawang', x: l.finis.x, z: l.finis.z, arah: l.finis.arah, lebar: l.finis.lebar, teks: 'FINIS' },
  ];
  for (const g of l.gerbang) {
    const id = `${l.id}-${g.nomor}`;
    if (l.jenis === 'cepat') isi.push({ jenis: 'gawang', id, x: g.x, z: g.z, arah: g.arah, lebar: g.lebar, teks: `${g.nomor}` });
    else if (l.jenis === 'slalom') for (const s of ['dalam', 'luar']) isi.push({ jenis: 'slalom', id: `${id}-${s}`, x: g[s].x, z: g[s].z, arah: g.arah, warna: g.warna });
    else isi.push({ jenis: 'gerbang', id, x: g.dalam.x, z: g.dalam.z, arah: g.arah, lebar: g.lebar, luar: g.sisi, warna: g.warna });
  }
  return isi;
}

export function buatBalap({ medan, benih = 1, simpan = simpananBrowser() }) {
  const lintasan = new Map(BALAPAN.map((d) => [d.id, susunLintasan(medan, d)]).filter(([, l]) => l));
  const acak = buatAcak(benih * 613 + 11);
  let L = null, ski = null, status = null, hitung = 0, waktu = 0, selesaiSejak = 0, kejadian = [], hasil = null;
  let lawan = [], catat = null, perekam = null, rekor = null, bayangan = null, dekat = 0;
  const com = [0, 0], tiang = new Map(), rekorSesi = new Map();

  const balap = {
    daftar: [...lintasan.values()].map(({ id, nama, keterangan, jalur }) => ({ id, nama, keterangan, jalur })),
    lintasan: (id) => lintasan.get(id),
    properti: (id) => propertiLintasan(lintasan.get(id)),
    get aktif() { return L?.id ?? null; },
    get status() { return status; },
    get lawan() { return lawan; }, // {id, nama, nomor, keadaan, masukan, gaya, tubuh, pakaian, skala, posisi}
    get bayangan() { return bayangan && status === 'jalan' && waktu <= bayangan.waktu + 1 ? bayangan.keadaan : null; },
    get kejadian() { return kejadian; },
    get hasil() { return hasil; },
    get info() { return info(); },
    dekatStart, mulai, saring, langkah, keluar,
  };

  // Balapan yang gerbang start-nya sedang didekati pemain dengan pelan, atau null.
  function dekatStart(k) {
    if (status && status !== 'selesai') return null;
    if (k.jatuh || k.diUdara || k.menumpang || k.laju > 6) return null;
    for (const l of lintasan.values()) if (Math.hypot(k.pos[0] - l.start.x, k.pos[2] - l.start.z) < 12) return l.id;
    return null;
  }

  // Menaruh pemain di gerbang start dan memulai hitungan. ski = hasil buatSki milik pemain.
  function mulai(id, skiPemain) {
    keluar();
    L = lintasan.get(id);
    if (!L) return false;
    ski = skiPemain;
    const n = (L.lawan ?? 0) + 1, tengah = Math.floor(n / 2), t = tempatStart(medan, L, tengah, n), k = ski.keadaan;
    ski.taruh(t.x, t.z, t.arah, 0);
    const siapa = [...LAWAN].map((s) => [acak(), s]).sort((a, b) => a[0] - b[0]).slice(0, n - 1).map((q) => q[1]);
    lawan = siapa.map((s, i) => {
      const bibit = 1 + Math.floor(acak() * 1e6), skala = 0.88 + (s.massa - 62) * 0.004;
      const p = buatLawan({ medan, lintasan: L, sifat: { ...s, benih: bibit }, tempat: tempatStart(medan, L, i < tengah ? i : i + 1, n) });
      const c = buatPencatat(L), nomor = i + 2;
      c.mulai(p.keadaan.pos[0], p.keadaan.pos[2]);
      return {
        id: `lawan-${nomor}`, nama: s.nama, nomor, pilot: p, catat: c, keadaan: p.keadaan, masukan: p.masukan, skala, posisi: 0, kejadian: [],
        tubuh: { kemahiran: s.kemahiran, agresif: 0.9, benih: bibit }, gaya: { kemahiran: s.kemahiran, agresif: 0.9, sikap: acak(), benih: bibit, tongkat: true },
        pakaian: { ...buatPakaian(buatAcak(bibit), 'ahli'), ransel: null, nomor },
      };
    });
    catat = buatPencatat(L); catat.mulai(k.pos[0], k.pos[2]);
    perekam = buatPerekam(medan); perekam.catat(0, k);
    rekor = rekorTerbaik();
    bayangan = rekor && !L.lawan ? buatBayangan(medan, rekor) : null;
    bayangan?.langkah(0, 0);
    status = 'hitung'; hitung = HITUNG; waktu = 0; dekat = 0; hasil = null; tiang.clear();
    com[0] = k.com[0]; com[1] = k.com[2];
    return true;
  }

  // Yang tersimpan bisa lebih baru daripada yang di sesi ini: tab lain ikut menulis.
  function rekorTerbaik() {
    const sesi = rekorSesi.get(L.id) ?? null, simpanan = bacaRekor(simpan, L.id, versiLintasan(L));
    return simpanan && !(sesi?.waktu <= simpanan.waktu) ? simpanan : sesi;
  }

  function keluar(sebab = null) {
    if (status && status !== 'selesai') kejadian.push({ jenis: 'batal', id: L.id, sebab });
    status = null; L = null; lawan = []; bayangan = null; hasil = null;
  }

  // Masukan pemain selama hitung mundur: berdiri menahan diri di gerbang start.
  const TAHAN = { belok: 0, tekuk: 0, rem: 1, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null };
  function saring(m) { return status === 'hitung' ? TAHAN : m; }

  // Letak di sepanjang garis balap (m), dicari di sekitar letak sebelumnya.
  function kemajuan(k) {
    const g = L.garis;
    let d = Infinity, c = dekat;
    for (let i = Math.max(0, dekat - 40); i < Math.min(g.n, dekat + 60); i++) { const e = (g.x[i] - k.pos[0]) ** 2 + (g.z[i] - k.pos[2]) ** 2; if (e < d) { d = e; c = i; } }
    dekat = c;
    return Math.sqrt(d);
  }

  function info() {
    if (!L || (status === 'selesai' && selesaiSejak > 5)) return null;
    return {
      status, hitung: Math.max(0, hitung), waktu: hasil?.waktu ?? waktu, gerbang: L.jenis === 'cepat' ? 0 : catat.berikut, jumlahGerbang: L.jenis === 'cepat' ? 0 : L.gerbang.length,
      posisi: lawan.length ? hasil?.posisi ?? posisi() : 0, peserta: lawan.length ? lawan.length + 1 : 0,
    };
  }
  // Lawan yang melewatkan gerbang tak pernah kembali naik: ia gugur.
  const posisi = () => 1 + lawan.filter((q) => !q.catat.terlewat.length && (q.catat.selesai || (!catat.selesai && q.pilot.s > dekat))).length;

  // Tiang yang tersapu badan antara dua langkah; satu kejadian per tiang per detik, kecuali sesudah tepi kainnya tiangnya sendiri kena.
  // Semua gerbang diperiksa: yang terlewat bisa didaki kembali dari jauh. Pindah 4 m sekaligus berarti ditaruh di tempat lain, seperti di inti/adegan.js.
  function senggol(x0, z0, x1, z1, k, siapa) {
    if (L.jenis === 'cepat' || Math.hypot(x1 - x0, z1 - z0) >= 4) return;
    for (let i = 0; i < L.gerbang.length; i++) for (const sisi of ['dalam', 'luar']) {
      const p = L.gerbang[i][sisi], kena = kenaGerbang(p, L.gerbang[i].arah, L.jenis === 'raksasa' ? LEBAR_KAIN / 2 : 0, x0, z0, x1, z1);
      if (!kena || k.pos[1] - p.y > 1.7) continue;
      const kunci = `${siapa}${i}${sisi}`, lalu = tiang.get(kunci), baru = !lalu || waktu - lalu.waktu > 1;
      if (baru || kena > lalu.kena) kejadian.push({ jenis: 'senggol', oleh: siapa, nomor: i + 1, tiang: sisi, pos: [p.x, p.y, p.z], laju: k.laju, kuat: kena * jepit(k.laju / 15, 0.1, 1) });
      tiang.set(kunci, { waktu, kena: baru ? kena : Math.max(kena, lalu.kena) });
    }
  }

  // Sentuhan badan antarpembalap: tumpang tindih ditolak, laju mendekat dibagi dua, benturan keras menjatuhkan.
  function sentuh(a, b, skiA, skiB) {
    const nx = b.com[0] - a.com[0], nz = b.com[2] - a.com[2], d = Math.hypot(nx, nz);
    if (d > 0.68 || d < 1e-4 || Math.abs(a.pos[1] - b.pos[1]) > 1.7) return;
    const x = nx / d, z = nz / d, v = (a.kec[0] - b.kec[0]) * x + (a.kec[2] - b.kec[2]) * z;
    for (const [k, s] of [[a, -1], [b, 1]]) {
      const u = (s * (0.68 - d)) / 2;
      k.com[0] += x * u; k.com[2] += z * u; k.pos[0] += x * u; k.pos[2] += z * u;
      if (v > 0) { k.kec[0] += (s * x * v) / 2; k.kec[2] += (s * z * v) / 2; }
    }
    if (v > 0.8) kejadian.push({ jenis: 'tabrakan', laju: v, pos: [...a.pos] });
    if (v > 5.5) for (const q of [skiA, skiB]) if (!q.keadaan.jatuh) q.jatuhkan('tabrakan');
  }

  // Panggil tiap langkah fisika tetap, sesudah ski pemain melangkah dengan masukan dari saring().
  function langkah(dt) {
    kejadian = [];
    if (!L) return kejadian;
    const k = ski.keadaan;
    if (status === 'hitung') {
      const lalu = Math.ceil(hitung);
      hitung -= dt;
      if (Math.ceil(hitung) < lalu) kejadian.push(hitung <= 0 ? { jenis: 'mulai', id: L.id } : { jenis: 'hitung', sisa: Math.ceil(hitung) });
      for (const q of lawan) q.pilot.tahan(dt);
      if (hitung <= 0) { status = 'jalan'; catat.mulai(k.pos[0], k.pos[2]); com[0] = k.com[0]; com[1] = k.com[2]; for (const q of lawan) q.catat.mulai(q.keadaan.pos[0], q.keadaan.pos[2]); }
      return kejadian;
    }
    waktu += dt;
    if (status === 'selesai') selesaiSejak += dt;
    const semua = [k, ...lawan.map((q) => q.keadaan)];
    for (const q of lawan) {
      const p = q.keadaan, x = p.com[0], z = p.com[2];
      q.pilot.langkah(dt, semua);
      q.kejadian.length = 0;
      q.catat.langkah(waktu, dt, p.pos[0], p.pos[2], q.kejadian);
      senggol(x, z, p.com[0], p.com[2], p, q.id);
      if (q.kejadian.some((e) => e.jenis === 'finis')) kejadian.push({ jenis: 'finis_lawan', id: q.id, nama: q.nama, waktu: q.catat.waktu });
    }
    for (let i = 0; i < lawan.length; i++) {
      sentuh(k, lawan[i].keadaan, ski, lawan[i].pilot.ski);
      for (let j = i + 1; j < lawan.length; j++) sentuh(lawan[i].keadaan, lawan[j].keadaan, lawan[i].pilot.ski, lawan[j].pilot.ski);
    }
    senggol(com[0], com[1], k.com[0], k.com[2], k, 'pemain');
    com[0] = k.com[0]; com[1] = k.com[2];
    if (status === 'selesai') {
      // Gawang finis dan lawan yang berdiri di bawahnya dibiarkan sampai pemain jauh.
      if (selesaiSejak > 20 && [[L.finis.x, , L.finis.z], ...lawan.map((q) => q.keadaan.pos)].every(([x, , z]) => Math.hypot(x - k.pos[0], z - k.pos[2]) > 200)) keluar();
      return kejadian;
    }

    const jauh = kemajuan(k);
    const sebab = jauh > BATAS_KELUAR ? 'jauh' : waktu > BATAS_WAKTU ? 'waktu' : k.menumpang && !k.menumpang.panjang ? 'lift' : null;
    if (sebab) { keluar(sebab); return kejadian; }
    bayangan?.langkah(waktu, dt);
    perekam.catat(waktu, k);
    const awal = kejadian.length;
    catat.langkah(waktu, dt, k.pos[0], k.pos[2], kejadian);
    const baru = kejadian.slice(awal);
    // Layar hanya memuat satu pesan: gerbang yang terlewat lebih penting daripada selisih waktu.
    if (!baru.some((e) => e.jenis === 'terlewat')) for (const e of baru) if (e.jenis === 'pos') {
      const banding = rekor?.pos[e.ke] ?? ACUAN[L.id]?.pos[e.ke];
      if (banding) kejadian.push({ jenis: 'selisih', ke: e.ke, detik: e.waktu - banding, terhadap: rekor ? 'rekor' : 'emas' });
    }
    if (catat.selesai) selesai();
    return kejadian;
  }

  function selesai() {
    status = 'selesai'; selesaiSejak = 0; rekor = rekorTerbaik();
    const sah = !catat.terlewat.length, t = catat.waktu, a = ACUAN[L.id];
    hasil = {
      id: L.id, nama: L.nama, waktu: t, sah, terlewat: [...catat.terlewat].sort((p, q) => p - q), pos: [...catat.pos],
      ...(lawan.length && { posisi: 1 + lawan.filter((q) => q.catat.selesai && !q.catat.terlewat.length && q.catat.waktu < t).length, peserta: lawan.length + 1 }),
      medali: sah && a ? MEDALI.find(([n]) => t <= a[n])?.[0] ?? null : null, acuan: a ?? null, rekorLama: rekor?.waktu ?? null, rekorBaru: sah && !(rekor?.waktu <= t),
    };
    if (hasil.rekorBaru) {
      perekam.catat(waktu, ski.keadaan, true);
      const r = { versi: versiLintasan(L), waktu: t, pos: hasil.pos, isi: perekam.isi };
      rekorSesi.set(L.id, r); simpanRekor(simpan, L.id, r);
    }
    kejadian.push({ jenis: 'hasil', hasil });
  }
  return balap;
}
