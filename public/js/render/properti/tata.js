// Data penempatan properti resor yang diturunkan dari medan: melengkapi medan.rambu dan medan.bangunan.
// Setiap butir {jenis, x, z, arah, ...}; arah = arah hadap muka benda (vektor -sin, -cos), kecuali tiang dan rel: arah laju jalur.

import { BANGUNAN } from './bangunan.js';

const undi = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const arahKe = (ax, az, bx, bz) => Math.atan2(-(bx - ax), -(bz - az));

export function tataResor(medan, sistemLift) {
  const data = [], permukaan = {}, terpakai = [], jalur = medan.jalur ?? [];
  const giling = (x, z) => (medan.permukaan ? medan.permukaan(x, z, permukaan).giling : 0);
  const batu = (x, z) => (medan.permukaan ? medan.permukaan(x, z, permukaan).batu ?? 0 : 0);
  const lereng = (x, z, l = 4) => Math.hypot(medan.tinggi(x + l, z) - medan.tinggi(x - l, z), medan.tinggi(x, z + l) - medan.tinggi(x, z - l)) / (2 * l);
  const pakai = (x, z, r) => terpakai.push([x, z, r]);
  // Pohon per petak 8 m; dicari dengan jari-jari sampai belasan meter.
  const pohon = new Map(), PETAK = 8;
  for (let o = 0, P = medan.pohon ?? []; o < P.length; o += 5) { const k = Math.floor(P[o] / PETAK) * 4096 + Math.floor(P[o + 1] / PETAK); if (!pohon.has(k)) pohon.set(k, []); pohon.get(k).push(P[o], P[o + 1]); }
  // Lorong datang: 60 m terakhir tiap jalur yang berakhir di stasiun bawah, terus lurus ke mulut antrean.
  const LEBAR_LORONG = 7, lorong = [];
  for (const l of sistemLift.lift) for (const j of jalur) {
    const akhir = j.garis.at(-1), mulut = sistemLift.mulutAntre(l.id);
    if (Math.hypot(akhir[0] - l.data.bawah.x, akhir[1] - l.data.bawah.z) > 120) continue;
    const titik = [[mulut.x, mulut.z], akhir];
    for (let i = j.garis.length - 2, p = 0; i >= 0 && p < 60; i--) { p += Math.hypot(j.garis[i][0] - titik.at(-1)[0], j.garis[i][1] - titik.at(-1)[1]); titik.push(j.garis[i]); }
    for (let i = 1; i < titik.length; i++) lorong.push([...titik[i - 1], ...titik[i]]);
  }
  // Jalan keluar stasiun atas: lurus ke arah turun dari tempat orang dilepas.
  for (const l of sistemLift.lift) {
    const s = l.L + (l.jenis === 'gondola' ? l.J.g + 6 : 0), x = l.x(s, l.J.g + 1.3), z = l.z(s, l.J.g + 1.3);
    lorong.push([x, z, x - Math.sin(l.arahTurun) * 26, z - Math.cos(l.arahTurun) * 26, 5]);
  }
  const diLorong = (x, z, r) => lorong.some(([ax, az, bx, bz, lebar = LEBAR_LORONG]) => {
    const ex = bx - ax, ez = bz - az, R = lebar + r;
    if (Math.abs(2 * x - ax - bx) > Math.abs(ex) + 2 * R || Math.abs(2 * z - az - bz) > Math.abs(ez) + 2 * R) return false;
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    return Math.hypot(x - ax - ex * t, z - az - ez * t) < R;
  });
  const kosong = (x, z, r) => {
    if (diLorong(x, z, r)) return false;
    for (const t of terpakai) { const dx = t[0] - x, dz = t[1] - z, d = r + t[2]; if (dx * dx + dz * dz <= d * d) return false; }
    for (let i = Math.floor((x - r - 2) / PETAK); i <= Math.floor((x + r + 2) / PETAK); i++) for (let j = Math.floor((z - r - 2) / PETAK); j <= Math.floor((z + r + 2) / PETAK); j++) {
      const p = pohon.get(i * 4096 + j) ?? [];
      for (let o = 0; o < p.length; o += 2) if (Math.abs(p[o] - x) < r + 2 && Math.abs(p[o + 1] - z) < r + 2) return false;
    }
    return true;
  };
  // Jarak ke tepi jalur terdekat; negatif bila di dalam jalur.
  const tepiJalur = (x, z) => -medan.tepiGiling(x, z);
  // Tempat datar dan kosong terdekat di sekitar titik.
  function cari(x, z, r, { dari = 0, sampai = 60, luarJalur = -Infinity, mulai = 0 } = {}) {
    for (let d = dari; d <= sampai; d += 2) for (let k = 0; k < 20; k++) {
      const a = mulai + (k / 20) * Math.PI * 2, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (lereng(px, pz) < 0.16 && tepiJalur(px, pz) > luarJalur && kosong(px, pz, r)) return [px, pz];
    }
    return null;
  }

  const bangunan = medan.bangunan ?? [];
  const RUANG = { pondok: 14, kafe: 13, chalet: 9, gubuk: 5, stasiun: 0 };
  for (const b of bangunan) if (b.jenis !== 'stasiun') { data.push({ ...b }); pakai(b.x, b.z, RUANG[b.jenis] ?? 8); }

  // Halaman pondok dan kafe: rak ski, bangku, dan bendera bulu di depan terasnya.
  for (const b of bangunan) {
    const { D, teras } = BANGUNAN[b.jenis] ?? {};
    if (!teras) continue;
    const c = -Math.cos(b.arah), s = -Math.sin(b.arah), muka = D / 2 + teras.pj;
    for (const k of [-0.5, 0, 0.5]) { const u = k * (teras.lb - teras.pj), v = muka - teras.pj / 2; pakai(b.x + u * c + v * s, b.z - u * s + v * c, teras.pj * 0.72); }
    for (const [jenis, a, d, putar] of [['rakSki', -teras.lb * 0.34, 2.4, 0.06], ['rakSkiB', -teras.lb * 0.12, 2.9, -0.1], ['rakSki', teras.lb * 0.56, 1.2, 0.5], ['bangku', teras.lb * 0.05, 1.1, 0], ['umbul', -teras.lb * 0.56, 1.5, 0.2], ['umbul', -teras.lb * 0.52, 4.2, 0.5], ['umbul', teras.lb * 0.5, 4.4, -0.3]]) {
      const x = b.x + a * c + (muka + d) * s, z = b.z - a * s + (muka + d) * c;
      if (!diLorong(x, z, 1.5) && lereng(x, z) < 0.28) { data.push({ jenis, x, z, arah: b.arah + putar, ...(jenis === 'umbul' ? { warna: ['merah', 'putih', 'kuning'][data.length % 3] } : {}) }); pakai(x, z, 1.6); }
    }
  }
  // Orang ditarik di atas salju, jadi rambu yang jatuh di lintasan lift tarik digeser ke luarnya.
  const keluarLintasan = (r) => {
    for (const l of sistemLift.lift) {
      const x = r.x - l.data.bawah.x, z = r.z - l.data.bawah.z, s = x * l.ux + z * l.uz, lat = x * l.rx + z * l.rz;
      if (l.jenis === 'tarik' && s > -12 && s < l.L + 12 && Math.abs(lat) < 4.2) return { ...r, x: l.x(s, lat < 0 ? -5.4 : 5.4), z: l.z(s, lat < 0 ? -5.4 : 5.4) };
    }
    return r;
  };
  // Panah di papan (x, z) bagi pembaca yang menghadap `maju`: 0 lurus, -1 kiri, 1 kanan, 2 di belakangnya.
  const panahKe = (x, z, tx, tz, maju) => { const b = arahKe(x, z, tx, tz) - maju, c = Math.cos(b); return c > 0.75 ? 0 : c < -0.75 ? 2 : Math.sin(b) > 0 ? -1 : 1; };
  // Letak terdekat untuk papan padat di luar semua jalur dan jalan orang. Pelataran giling di luar jalur boleh, jadi bukan tepiJalur.
  // pelataran: titik di belakang garis awal suatu jalur dihitung di luar jalur itu.
  const luarJalur = (x, z, pelataran) => { let d = Infinity; for (const { garis: [[ax, az], [bx, bz]], garis, lebar } of jalur) for (let i = pelataran && (x - ax) * (bx - ax) + (z - az) * (bz - az) < 0 ? 5 : 0; i < garis.length; i++) d = Math.min(d, Math.hypot(garis[i][0] - x, garis[i][1] - z) - (lebar?.[i] ?? 30) / 2); return d; };
  const minggir = (x, z, pelataran = false) => {
    if (luarJalur(x, z, pelataran) > 1.2 && !diLorong(x, z, 1)) return [x, z];
    for (let d = 1; d <= 60; d++) for (let k = 0; k < 32; k++) {
      const p = { x: x + Math.cos((k * Math.PI) / 16) * d, z: z + Math.sin((k * Math.PI) / 16) * d };
      if (luarJalur(p.x, p.z, pelataran) > 1.2 && lereng(p.x, p.z) < 0.5 && kosong(p.x, p.z, 1.2) && keluarLintasan(p) === p) return [p.x, p.z];
    }
    return [x, z];
  };
  for (const r of (medan.rambu ?? []).map(keluarLintasan)) {
    if (r.jenis === 'papan') {
      const [x, z] = minggir(r.x, r.z), g = jalur.find((j) => j.id === r.jalur)?.garis, q = g?.[Math.min(g.length - 1, 12)];
      data.push({ jenis: 'papan', baris: [{ jalur: r.jalur, panah: x === r.x && z === r.z ? 0 : panahKe(x, z, ...q, r.arah) }], x, z, arah: r.arah + Math.PI });
      pakai(x, z, 0.5);
    } else { data.push({ ...r }); pakai(r.x, r.z, 0.5); }
  }
  for (const t of medan.taman ?? []) {
    if (t.jenis === 'rail' || t.jenis === 'box') data.push({ ...t });
    // Patok oranye di kedua sisi bibir lompatan.
    if (t.jenis === 'kicker') for (const sisi of [-1, 1]) data.push({ jenis: 'patok', x: t.x + Math.cos(t.arah) * sisi * (t.lebar / 2 + 0.35), z: t.z - Math.sin(t.arah) * sisi * (t.lebar / 2 + 0.35), arah: t.arah });
  }

  // Jalur yang bercabang di tengah jalur lain dicapai lewat induknya, jadi ikut disebut di papan puncak yang sama.
  const lewat = new Map(jalur.map((j) => {
    const dekatPuncak = ([x, z]) => sistemLift.lift.some((l) => Math.hypot(x - l.data.atas.x, z - l.data.atas.z) < 170);
    let d = Infinity, induk = j;
    if (!dekatPuncak(j.garis[0])) for (const k of jalur) if (k !== j && dekatPuncak(k.garis[0])) for (let i = 0; i < k.garis.length * 0.9; i++) { const e = Math.hypot(k.garis[i][0] - j.garis[0][0], k.garis[i][1] - j.garis[0][1]); if (e < Math.min(d, 60)) { d = e; induk = k; } }
    return [j, induk.garis];
  }));
  // Stasiun: jejak lift, mulut antre, dan koridor keluar harus kosong.
  for (const l of sistemLift.lift) {
    for (let s = -24; s <= 32; s += 6) pakai(l.x(s, 2), l.z(s, 2), 9);
    for (let s = l.L - 32; s <= l.L + 20; s += 6) pakai(l.x(s, 0), l.z(s, 0), 9);
    const depan = l.jenis === 'gondola' ? 14 : 11;
    // Peta besar dan bangku di sisi kiri mulut antrean, menghadap orang yang datang dari bawah lift.
    const sisi = (lat, s) => [l.x(s, lat), l.z(s, lat)];
    // Bila letak asal [lat, s, jari-jari] masuk lorong datang, seluruh kelompok digeser ke tempat bebas terdekat di sisi yang sama.
    const bebas = (kelompok, tanda) => {
      let pilih = [0, 0], nilai = Infinity;
      for (let a = 0; a <= 45; a += 1.5) for (let b = -30; b <= 30; b += 1.5) {
        const n = Math.hypot(a, b);
        if (n < nilai && kelompok.every(([lat, s, r]) => { const [x, z] = sisi(lat + tanda * a, s + b); return !diLorong(x, z, r) && (n === 0 || (lereng(x, z) < 0.2 && kosong(x, z, r))); })) { nilai = n; pilih = [tanda * a, b]; }
      }
      return kelompok.map(([lat, s]) => sisi(lat + pilih[0], s + pilih[1]));
    };
    const lat = -depan * 0.62, s0 = -depan * 0.8;
    const [[px, pz], [bx, bz], ...rak] = bebas([[lat, s0, 2.5], [lat - 3, s0 + 2.2, 1], [lat - 6, s0 - 2, 2], [lat - 10, s0 - 1, 2]], -1);
    data.push({ jenis: 'peta', x: px, z: pz, arah: l.arah + Math.PI - 0.35 });
    pakai(px, pz, 3);
    for (const [i, [x, z]] of rak.entries()) if (lereng(x, z) < 0.2) { data.push({ jenis: i ? 'rakSkiB' : 'rakSki', x, z, arah: l.arah + Math.PI }); pakai(x, z, 2); }
    data.push({ jenis: 'bangku', x: bx, z: bz, arah: l.arah + Math.PI }); pakai(bx, bz, 1.2);
    const [[nx, nz]] = bebas([[l.J.g + 6.6, -depan - 6, 1.2]], 1), mulut = sistemLift.mulutAntre(l.id);
    data.push({ jenis: 'papan', baris: [{ lift: l.id, panah: panahKe(nx, nz, mulut.x, mulut.z, l.arah) }], x: nx, z: nz, arah: l.arah + Math.PI }); pakai(nx, nz, 3);
    const [[ax, az]] = bebas([[l.J.g + 7, -30, 0.5]], 1);
    data.push({ jenis: 'awas', isi: 'pelan', x: ax, z: az, arah: l.arah + Math.PI }); pakai(ax, az, 1);
    // Penunjuk arah di stasiun atas: jalur yang berawal di sekitar sini.
    const dekat = jalur.map((j) => ({ j, d: Math.hypot(lewat.get(j)[0][0] - l.data.atas.x, lewat.get(j)[0][1] - l.data.atas.z) })).filter((q) => q.d < 170).sort((a, b) => a.d - b.d).slice(0, 5);
    if (dekat.length) {
      const maju = l.arahTurun, [tx, tz] = minggir(l.x(l.L + 17, 0) - Math.sin(maju) * 16 + Math.cos(maju) * 7, l.z(l.L + 17, 0) - Math.cos(maju) * 16 - Math.sin(maju) * 7, true);
      const baris = dekat.map(({ j }) => {
        const g = lewat.get(j);
        return { jalur: j.id, panah: panahKe(tx, tz, ...g[Math.min(g.length - 1, 12)], maju) };
      });
      data.push({ jenis: 'papan', baris, x: tx, z: tz, arah: maju + Math.PI });
      pakai(tx, tz, 2.5);
    }
    for (let k = 0; k < 8; k++) {
      const [x, z] = sisi((k % 2 ? -1 : 1) * (depan + 1.5 + 2 * undi(k, l.L)), -depan * 0.4 - k * 2.6);
      if (lereng(x, z) < 0.25 && kosong(x, z, 0.5)) { data.push({ jenis: 'umbul', x, z, arah: l.arah + 0.6 * undi(k, 4), warna: [['merah', 'putih'], ['biru', 'kuning'], ['oranye', 'putih']][sistemLift.lift.indexOf(l) % 3][(k >> 1) % 2] }); pakai(x, z, 0.5); }
    }
    if (l.jenis === 'kursi') data.push({ jenis: 'awas', isi: 'palang', x: l.x(l.L - l.pStasiun - 5, l.J.g + 2.3), z: l.z(l.L - l.pStasiun - 5, l.J.g + 2.3), arah: l.arah + Math.PI, tinggi: 3.2 });
  }

  // Penggiling terparkir di dekat stasiun dasar, di luar jalur.
  const dasar = sistemLift.lift.reduce((a, b) => (b.yBawah < a.yBawah ? b : a), sistemLift.lift[0]);
  if (dasar) {
    const t = cari(dasar.data.bawah.x, dasar.data.bawah.z, 5.5, { dari: 26, sampai: 80, luarJalur: -14, mulai: 2.2 }) ?? cari(dasar.data.bawah.x, dasar.data.bawah.z, 5.5, { dari: 24, sampai: 90 });
    if (t) { data.push({ jenis: 'penggiling', x: t[0], z: t[1], arah: arahKe(t[0], t[1], dasar.data.bawah.x, dasar.data.bawah.z) + 0.9 }); pakai(t[0], t[1], 6); }
  }

  let ruasJaring = 0, tombak = 0;
  for (const j of jalur) {
    const g = j.garis, s = [0];
    for (let i = 1; i < g.length; i++) s.push(s[i - 1] + Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]));
    const pj = s.at(-1);
    const di = (q) => {
      let i = 1;
      while (i < g.length - 1 && s[i] < q) i++;
      const t = Math.min(1, Math.max(0, (q - s[i - 1]) / (s[i] - s[i - 1] || 1))), dx = (g[i][0] - g[i - 1][0]) / (s[i] - s[i - 1] || 1), dz = (g[i][1] - g[i - 1][1]) / (s[i] - s[i - 1] || 1);
      return { x: g[i - 1][0] + dx * t * (s[i] - s[i - 1]), z: g[i - 1][1] + dz * t * (s[i] - s[i - 1]), dx, dz, w: (j.lebar?.[i] ?? 30) / 2 };
    };
    const pinggir = (q, sisi, luar) => { const p = di(q), k = sisi * (p.w + luar); return [p.x - p.dz * k, p.z + p.dx * k, p]; };

    // Jaring pengaman di tepi yang jatuh curam atau berbatu.
    if (j.tingkat !== 'hitam') for (const sisi of [-1, 1]) {
      // jeda: titik aman sesudah bahaya terakhir; celah pendek dijembatani supaya pagarnya satu bentangan, bukan potongan.
      let garis = [], jeda = [], sambungan = false, akhir = null;
      const tutup = (lanjut = false) => {
        if (garis.length >= (sambungan ? 2 : 16) && ruasJaring < 700) { data.push(akhir = { jenis: 'jaring', garis, warna: 'merah', sambung: sambungan, lanjut }); ruasJaring += garis.length; for (const [x, z] of garis) pakai(x, z, 0.4); } else { if (sambungan) akhir.lanjut = false; lanjut = false; }
        garis = lanjut ? [garis.at(-1)] : []; jeda = []; sambungan = lanjut;
      };
      for (let q = 60; q < pj - 60; q += 2.5) {
        const [x, z] = pinggir(q, sisi, 1.6), [x2, z2] = pinggir(q, sisi, 9);
        const jatuh = (medan.tinggi(x, z) - medan.tinggi(x2, z2)) / 7.4, bahaya = Math.max(jatuh / 0.58, batu(x2, z2) / 0.3);
        const lain = giling(x2, z2) > 0.5 || tepiJalur(x, z) < 0.4;
        if (lain) tutup();
        else if (bahaya > (garis.length ? 0.75 : 1)) { garis.push(...jeda, [x, z]); jeda = []; } else if (garis.length && jeda.push([x, z]) > 8) tutup();
        if (garis.length > 46) tutup(true);
      }
      tutup();
    }

    // Tombak salju di satu sisi jalur giling.
    if (j.tingkat !== 'hitam' && j.nama !== 'Taman') for (let q = 90 + (j.id * 37) % 60; q < pj - 60; q += 105 + 100 * undi(j.id, q)) {
      const sisi = (Math.floor(q / 600) + j.id) % 2 ? 1 : -1, [x, z] = pinggir(q, sisi, 3.2);
      if (tombak < 100 && tepiJalur(x, z) > 2.2 && lereng(x, z) < 0.75 && kosong(x, z, 1)) {
        const p = di(q);
        data.push({ jenis: 'tombakSalju', x, z, arah: arahKe(x, z, p.x, p.z) }); pakai(x, z, 1); tombak++;
      }
    }
    // Isi tepi jalur dengan urutan, jarak, dan sisi tak teratur. Tikungan menarik meriam, spanduk, dan jaring ke sisi luarnya.
    const belok = (q) => { const a = di(q - 35), b = di(q + 35); return a.dx * b.dz - a.dz * b.dx; };
    const laju = (p) => Math.atan2(-p.dx, -p.dz);
    // Jaring merah dari q0 ke q1; dipotong di benda pertama yang menghalangi.
    const bentang = (q0, q1, sisi, luar) => {
      const garis = [];
      for (let q = q0; q <= q1; q += 2.5) { const [x, z] = pinggir(q, sisi, luar); if (tepiJalur(x, z) > 0.6 && kosong(x, z, 0.4)) garis.push([x, z]); else if (garis.length >= 16) break; else garis.length = 0; }
      if (garis.length < 16) return false; // pagar pendek di lereng jauh terbaca sebagai potongan melayang
      data.push({ jenis: 'jaring', garis, warna: 'merah' });
      for (const [x, z] of garis) pakai(x, z, 0.4);
      return true;
    };
    // Zona pelan sebelum stasiun: spanduk jingga di kedua tepi dan jaring di satu tepi.
    if (sistemLift.lift.some((l) => Math.hypot(g.at(-1)[0] - l.data.bawah.x, g.at(-1)[1] - l.data.bawah.z) < 120)) {
      for (const [mundur, sisi] of [[112, -1], [104, 1], [66, j.id % 2 ? 1 : -1]]) {
        const [x, z, p] = pinggir(pj - mundur, sisi, 0.7);
        if (tepiJalur(x, z) > 0.3 && kosong(x, z, 1.2)) { data.push({ jenis: 'spandukAwas', x, z, arah: laju(p) + Math.PI }); pakai(x, z, 1.2); }
      }
      bentang(pj - 175, pj - 72, j.id % 2 ? -1 : 1, 1.4);
    }
    let akhir = '';
    for (let q = 45 + 50 * undi(j.id, 1), n = 0; q < pj - 45; q += 32 + 62 * undi(j.id, q), n++) {
      const b = belok(q), tikung = Math.abs(b) > 0.45, sisi = tikung ? (b > 0 ? -1 : 1) : undi(q, j.id) < 0.5 ? -1 : 1, u = undi(q + 3, j.id * 7), v = undi(q + 9, j.id * 5);
      const pilihan = Object.entries({ bundar: 0.36, spandukAwas: tikung ? 0.3 : 0.12, meriamSalju: j.tingkat === 'hitam' || j.nama === 'Taman' ? 0 : tikung ? 0.35 : 0.15, jaring: tikung ? 0.4 : 0.05, patok: 0.09, awas: 0.07, gubuk: j.tingkat === 'hitam' ? 0 : 0.05 }).filter(([k]) => k !== akhir);
      let t = u * pilihan.reduce((s, [, w]) => s + w, 0), jenis = pilihan.at(-1)[0];
      for (const [k, w] of pilihan) if ((t -= w) < 0) { jenis = k; break; }
      const [luar, r] = { bundar: [0.8 + 1.4 * v, 0.4], spandukAwas: [0.7 + 0.8 * v, 1.2], meriamSalju: [3.2 + 4 * v, 2], jaring: [1.4, 0.4], patok: [0.8 + v, 1.6], awas: [1 + v, 0.6], gubuk: [11 + 12 * v, 5] }[jenis];
      const [x, z, p] = pinggir(q, sisi, luar);
      if (tepiJalur(x, z) < luar * 0.6 || lereng(x, z) > (jenis === 'gubuk' ? 0.22 : 0.62) || !kosong(x, z, r)) continue;
      if (jenis === 'jaring') {
        if (!bentang(q - 25 - 20 * v, q + 30 + 25 * v, sisi, luar)) continue;
      } else if (jenis === 'patok') for (let i = 0; i < 3; i++) data.push({ jenis, warna: 'merah', x: x + 0.9 * Math.cos(v * 6 + i * 2.1), z: z + 0.9 * Math.sin(v * 6 + i * 2.1), arah: laju(p) });
      else if (jenis === 'bundar') data.push({ jenis, jalur: j.id, x, z, arah: laju(p) + 0.3 * (v - 0.5) });
      else data.push({ jenis, x, z, arah: jenis === 'spandukAwas' || jenis === 'awas' ? laju(p) + Math.PI + 0.5 * (v - 0.5) : arahKe(x, z, p.x, p.z) + 0.7 * (v - 0.5) });
      if (jenis !== 'jaring') pakai(x, z, r);
      akhir = jenis;
    }
    // Pagar salju kayu di punggungan atas, menyilang angin barat.
    if (j.tingkat === 'merah' && medan.tinggi(...g[0]) > 700) for (const q of [pj * 0.10, pj * 0.16]) {
      const [x, z] = pinggir(q, 1, 15);
      if (tepiJalur(x, z) > 9 && lereng(x, z) < 0.6 && kosong(x, z, 14)) { data.push({ jenis: 'pagarSalju', x, z, arah: Math.PI / 2 + 0.2, ruas: 9 }); pakai(x, z, 13); }
    }
  }
  return data;
}
