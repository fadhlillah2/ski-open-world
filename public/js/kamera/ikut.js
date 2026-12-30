// Kamera teman yang berski di belakang sambil merekam.
// Perekam adalah pemain ski kedua di fisika yang sama; tangannya, stabilisasi, dan keterlambatan bidikannya ditiru di atasnya.
//
// const kam = buatKamera({ medan, benih, terdekat, dinding })   terdekat, dinding = rintangan.bulat dan rintangan.dinding dari inti/rintangan.js, opsional
// kam.langkah(dt, keadaanPemain, { mode, lihatX, lihatY, seretX, seretY, finis, bebas, teman, orang, kabin, dtNyata })
//   mode: 'ikut' (bawaan; lift, udara, jatuh, dan finis dikenali sendiri), 'pertama', 'bebas'
//   lihatX/lihatY: laju putar pandangan dari stik kanan, rad/detik (kanan +, atas +)
//   seretX/seretY: sudut seretan mouse dalam rad, dipakai sekali lalu dikosongkan di opsi pemanggil
//   dtNyata: detik nyata langkah ini bila dt-nya waktu lift yang dipercepat, selain itu 0
//   turun: benar bila wahananya sebentar lagi tiba; sesudah tiba dikenali sendiri
//   teman: lift.dudukan('perekam') selama perekam ikut naik lift, selain itu null
//   orang: [{keadaan: {pos, com}}] orang lain di gunung (npc.daftar); lensa menjaga jarak dari badannya di antrean, di kabin, dan saat pelan
//   kabin: {pos, quat} kabin gondola yang dinaiki perekam, supaya lensanya tidak menembus dinding dan kaca
//   bebas: {maju, samping, naik} -1..1 untuk kamera foto
// Hasil: kam.pos [x,y,z], kam.quat [x,y,z,w], kam.fov (tegak, derajat), kam.potong (lompatan gambar), kam.suasana,
//   kam.perekam = keadaan ski perekam (bentuk sama dengan buatSki().keadaan) atau null bila tak ada orangnya.
import { buatSki, MASUKAN_KOSONG } from '../fisika/ski.js';
import { jepit, halus, campur, bungkus, derau, buatAcak, qBasis, qPutar, qBalik, qSlerp } from '../fisika/mat.js';

const RAD = Math.PI / 180;
const LANGKAH_JALUR = 0.5;
const JARI_BADAN = 0.35; // terhadap bangunan
const PANJANG_JALUR = 160; // titik; 80 m di belakang pemain
const TEMPAT = [0, 0.7, -0.7, 1.4, -1.4].flatMap((putar) => [1, 0.6, 0.4].map((kali) => [putar, kali])); // tempat perekam ditaruh: sudut dari belakang pemain, kali jarak
const GESER = [0, 0.35, 0.65].flatMap((r) => (r ? [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [r * Math.cos(i * Math.PI / 4), r * Math.sin(i * Math.PI / 4)]) : [[0, 0]])); // lensa di antrean: setengah badan ke segala arah
const TURUN = ['keluar', 'jalan', 'pasang', 'luncur']; // fase lift sesudah tiba
// Quarterpipe, dari bibirnya: perekam menunggu 10 m sebelumnya, atau memutar 5 m di luar ujungnya bila pemain keluar lebih dari 8 m ke samping.
const TUNGGU = 10, PINGGIR = 5, KE_SAMPING = 8;
const LAJU_BIBIR = 5.5; // m/dtk di bibir: terlontar satu dua meter ke geladaknya
const PUTAR_PIPA = 1.45; // rad/dtk, putaran kepala paling cepat selama itu
const POJOK = 4 * RAD; // badan sendiri di samping lensa: pojok bingkai lebih rendah daripada tengah tepinya
const KEPALA_MAKS = 32 * RAD; // tepi atas bingkai sesudah lengkung lensa 34,7 derajat; sisanya untuk goyangan tangan
const KAKI_MIN = 37 * RAD; // di sudut pandang lift; tepi bawah bingkai 34,7 derajat ditambah goyangan tangan
const meluruh = (dt, tau) => 1 - Math.exp(-dt / tau);

export function buatKamera({ medan, benih = 7, tubuh = {}, terdekat = null, dinding = null }) {
  const acak = buatAcak(benih);
  const atur = { guncangan: 1, jarak: 1, fov: 80, miring: 1, lepas: 1 };
  const PIPA = (medan.taman ?? []).filter((f) => f.jenis === 'quarterpipe');
  const ski = buatSki({ medan, tubuh: { kemahiran: 1, pemaaf: 1, agresif: 0.5, massa: 78, benih: 91, ...tubuh } });
  const r = ski.keadaan;
  const masukan = { ...MASUKAN_KOSONG };

  const kam = {
    pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: atur.fov, potong: true, suasana: 'ikut', perekam: r, atur, masukan,
    jarakPemain: 0, langkah, taruh, terapkan, tengok,
    // Lengan perekam sendiri (perekam.js): ada 0..1 = yang terangkat ke bingkai dijaga di bawah tepinya.
    // geser = ke luar (bagian setengah bingkai), putar = sudut kecil naik dan maju. tepi = selama meluncur: lengannya tidak digambar.
    tangan: { ada: 0, geser: { ki: 0, ka: 0 }, putar: { ki: [0, 0], ka: [0, 0] }, tepi: false, t: 0 },
  };
  // Jalur yang dilalui pemain, titik tiap setengah meter; s = panjang busur.
  const jalur = [];
  let siap = false, sP = 0, waktu = 0, mode = 'ikut';
  let sisi = acak() < 0.5 ? -1 : 1, geser = 1.3, geserMau = 1.3, angkat = 0, jedaSisi = 9, jarakMau = 6, jedaJarak = 5, hilang = 0, tembok = 0, terlihat = 0, dicoba = null;
  // Arah bidik dan lajunya; kesalahan bidik dibiarkan lalu dikoreksi seperti tangan orang.
  let yaw = 0, angguk = 0, dYaw = 0, dAngguk = 0, guling = 0, fov = atur.fov, mauYaw = 0, mauAngguk = 0, gLalu = 1;
  let longgarX = 0, longgarY = 0, jedaBidik = 0;
  // Letak pemain di bingkai (radian dari tengah): orang tidak memusatkan bidikannya, dan letaknya berganti tiap beberapa detik.
  let letakX = 0, letakY = 4 * RAD, letakMauX = 0, letakMauY = 4 * RAD, jedaLetak = 0, tunduk = false; // tunduk: beberapa detik lensanya ikut melihat ujung ski perekam sendiri
  // Y: pemain di bawah tengah (positif) sampai sesekali di atasnya; X: 20-65% lebar bingkai seperti di rekaman asli.
  // Menunduk hanya selagi keduanya meluncur dan pemainnya cukup jauh: di dekat pemain yang jatuh atau berhenti, lensanya menukik ke ski sendiri.
  const bolehTunduk = (k, laju, jarak) => !k.jatuh && k.laju > laju && kam.jarakPemain > jarak;
  const letakBaru = (k = null) => { letakMauX = (acak() < 0.5 ? -1 : 1) * (4 + 24 * acak()) * RAD; const u = acak(); tunduk = u < 0.32 && !!k && bolehTunduk(k, 5, 5); letakMauY = (tunduk ? -28 - 7 * acak() : u < 0.45 ? -6 * acak() : 2 + 11 * acak()) * RAD; };
  let manualX = 0, manualY = 0, diamManual = 9;
  const tangan = [0, 0, 0], halusPemain = [0, 0, 0], lajuPemain = [0, 0, 0];
  let tumpangan = null, lihatLift = { yaw: 0, angguk: 0, jeda: 0, apa: '', undi: 0, sebelah: false, luar: 1, mundur: [0, 0], lalu: [0, 0], dekat: null, geser: [0, 0, 0], ulur: [0, 0, 0], tutup: 0, minggir: GESER[0] }, denganTeman = false, temanLalu = false;
  const kepala = [0, 0, 0], vA = [0, 0, 0];
  const acakTangan = buatAcak(benih * 17 + 3), pola = { jeda: 0, n: 0, ka: false, ki: false, letakKa: 0, letakKi: 0 };

  function catatJalur(k) {
    const [x, , z] = k.pos, akhir = jalur[jalur.length - 1];
    if (!akhir) { jalur.push({ x, z, s: 0 }); return; }
    const d = Math.hypot(x - akhir.x, z - akhir.z);
    if (d > 6) { jalur.length = 0; jalur.push({ x, z, s: 0 }); sP = 0; return; }
    if (d >= LANGKAH_JALUR) {
      jalur.push({ x, z, s: akhir.s + d });
      if (jalur.length > PANJANG_JALUR) jalur.shift();
    }
  }
  // Jalur pemain yang diperhalus: perekam memotong belokan kecil, tidak meniru tiap ayunan.
  // Jendelanya simetris supaya garisnya tidak bergeser; menyempit di dekat pemain.
  function titikJalur(s) {
    const akhir = jalur[jalur.length - 1], w = Math.max(0.6, Math.min(5.5, akhir.s - s, s - jalur[0].s));
    let x = 0, z = 0, b = 0;
    for (const p of jalur) {
      const t = 1 - Math.abs(p.s - s) / (w + LANGKAH_JALUR);
      if (t > 0) { x += p.x * t; z += p.z * t; b += t; }
    }
    return b > 0 ? [x / b, z / b] : [akhir.x, akhir.z];
  }
  function kemajuan(x, z) {
    let terbaik = Infinity;
    for (const p of jalur) {
      if (p.s < sP - 2 || p.s > sP + 14) continue;
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < terbaik) { terbaik = d; sP = Math.max(sP - 1, p.s); }
    }
  }

  // Quarterpipe yang didatangi pemain: dari dekat di bawah bibirnya, pemain yang lewat ke geladak dan sisi belakangnya hilang di balik dinding.
  // Perekam menunggu di atas ancang-ancangnya, tempat geladaknya terlihat, lalu menyusul begitu temannya hendak menjauh.
  // u = maju dari bibir, w = samping (m). tuju = w perekam; putar = lewat samping, bukan lewat dindingnya; susul = sedang menyusul.
  let pipa = null, sisaPipa = 0; // sisaPipa: detik bidikan masih dijaga sesudahnya
  function lihatPipa(k) {
    for (const q of PIPA) {
      const fx = -Math.sin(q.arah), fz = -Math.cos(q.arah), di = (a, b) => [a * fx + b * fz, b * fx - a * fz];
      const [u, w] = di(k.pos[0] - q.x, k.pos[2] - q.z), [ur, wr] = di(r.pos[0] - q.x, r.pos[2] - q.z), [maju, samping] = di(k.kec[0], k.kec[2]), lama = pipa?.q === q ? pipa : null;
      const datang = u < 0 && maju > 2 && -u / maju < 3.5, wBibir = datang ? w - (samping / maju) * u : w;
      // Berbalik atau keluar lewat samping di bawah bibir: ditunggu selama mendekat, lalu disusul langsung, bukan lewat bekasnya di dinding.
      const batal = lama && u < 0 && !datang && (maju < -1 || Math.abs(w) > q.lebar / 2);
      if (batal && (u - ur) * maju + (w - wr) * samping > 0) { susunJalur(r.pos[0], r.pos[2], k); sP = 0; continue; }
      if (ur > (lama?.putar ? 3 : 0.3) || !((datang && Math.abs(wBibir) < q.lebar / 2 + 1) || (lama && u > -16 && u < 25 && Math.abs(w) < 20))) continue;
      const p = { ...lama, q, ur, wr, fx, fz, susul: !batal && (lama?.susul || (u > 0 && u + maju * 1.3 > 2)) };
      if (!lama || (u < 0.5 && maju > 0 && k.laju > 0.5)) {
        const akhir = wBibir + 2.5 * samping; // tempat ia meninggalkan geladak
        p.putar = Math.abs(akhir) > KE_SAMPING - (lama?.putar ? 1.5 : 0);
        p.tuju = p.putar ? Math.sign(akhir) * (q.lebar / 2 + PINGGIR) : jepit(wBibir + sisi * 4, -5, 5);
      }
      if (p.susul && !p.putar) p.tuju = jepit(w, -4, 4);
      if (batal) p.tuju = w + (wr < w ? -1 : 1) * Math.max(4, Math.abs(wr - w)); // menyingkir dari garisnya
      return p;
    }
    return null;
  }
  // Laju perekam sebelum bibir: berhenti di ancang-ancang, atau cukup untuk mendaki sisa dindingnya dan mendarat di geladak.
  function lajuPipa(k, laju) {
    if (pipa.susul && pipa.putar) return jepit(k.laju * 1.1, 9, 14);
    if (pipa.susul) return Math.sqrt(19.6 * Math.max(medan.tinggi(pipa.q.x, pipa.q.z) - r.pos[1], 0) + LAJU_BIBIR ** 2);
    return Math.min(laju, Math.sqrt(8 * Math.max(-TUNGGU - pipa.ur, 0)));
  }
  // Meluncur ke garis tuju dengan laju s; percepatannya sebatas yang wajar bagi pemain ski mahir.
  function kemudiPipa(dt, m, s) {
    if (pipa.susul) m.rem = 0;
    const { fx, fz } = pipa, n = r.normal, vw = jepit((pipa.tuju - pipa.wr) * 1.4, -7, 7), vu = Math.sqrt(Math.max(s * s - vw * vw, pipa.susul ? 0.4 * s * s : 0));
    const mau = [vu * fx - vw * fz, 0, vu * fz + vw * fx], l = Math.hypot(vu, vw), masuk = mau[0] * n[0] + mau[2] * n[2];
    // Sejajar saljunya, supaya di dinding lajunya tidak habis ditekan ke depan.
    for (let i = 0; i < 3; i++) mau[i] -= n[i] * masuk;
    const q = l / (Math.hypot(...mau) || 1);
    for (let i = 0; i < 3; i++) mau[i] = mau[i] * q - r.kec[i];
    const f = Math.min(5 * dt, (12 * dt) / (Math.hypot(...mau) || 1));
    for (let i = 0; i < 3; i++) r.kec[i] += mau[i] * f;
  }

  // Jalur lurus dari (x, z) ke pemain.
  function susunJalur(x, z, k) {
    const dx = k.pos[0] - x, dz = k.pos[2] - z, d = Math.hypot(dx, dz), n = Math.max(3, Math.ceil(d / LANGKAH_JALUR));
    jalur.length = 0;
    for (let i = 0; i <= n; i++) jalur.push({ x: x + (dx * i) / n, z: z + (dz * i) / n, s: (Math.max(d, 0.5) * i) / n });
  }

  // Menaruh perekam di belakang pemain; gambar terpotong di sini.
  function taruh(k) {
    const jarak = 6 * atur.jarak, a = k.laju > 1 ? k.arahLaju : k.arah;
    const tempat = (b, d) => [k.pos[0] + Math.sin(b) * d + Math.cos(b) * sisi * 0.8, k.pos[2] + Math.cos(b) * d - Math.sin(b) * sisi * 0.8];
    // Bila di belakangnya ada bangunan: lebih rapat, lalu dari sampingnya.
    const [b, d] = TEMPAT.map(([putar, kali]) => [a + putar, jarak * kali]).find((q) => {
      const [x, z] = tempat(...q);
      return !dinding?.(x, z, 0.5) && !tertutup([x, medan.tinggi(x, z) + 1.6, z], k.com);
    }) ?? [a, jarak], [x, z] = tempat(b, d);
    jalur.length = 0;
    const n = Math.ceil(d / LANGKAH_JALUR);
    for (let i = 0; i <= n; i++) {
      const t = 1 - i / n;
      jalur.push({ x: k.pos[0] + Math.sin(b) * d * t, z: k.pos[2] + Math.cos(b) * d * t, s: (i / n) * d });
    }
    sP = 0;
    if (pipa && !pipa.susul) pipa.tuju = (z - pipa.q.z) * pipa.fx - (x - pipa.q.x) * pipa.fz; // menunggu di tempat barunya, tidak menyeberang ke tempat lama
    ski.taruh(x, z, a, k.laju);
    kam.potong = true;
    for (let i = 0; i < 3; i++) { halusPemain[i] = k.com[i]; lajuPemain[i] = k.kec[i]; }
    acakGerak = buatAcak(Math.abs(Math.round(k.pos[0] * 7 + k.pos[2] * 13)) + benih * 7919); waktu = 1000 * acakGerak();
    yaw = a; pegang().forEach((v, i) => { tangan[i] = v; }); // sudah setinggi pegangannya: gambar tidak dimulai dari pinggang
    letakBaru(); letakX = letakMauX; letakY = letakMauY; jedaLetak = 2 + 3 * acak();
    bidikan(k);
    yaw = mauYaw; angguk = mauAngguk; dYaw = dAngguk = guling = 0;
    longgarX = longgarY = 0; hilang = tembok = 0; gLalu = r.g; lengan.fill(0);
    siap = true;
  }

  // ---- perekam mengikuti garis pemain ----
  function kendali(dt, k) {
    const m = masukan;
    Object.assign(m, MASUKAN_KOSONG);
    const [x, , z] = r.pos, v = r.laju;
    pipa = lihatPipa(k);
    kemajuan(x, z);
    const ujung = jalur[jalur.length - 1].s, celah = ujung - sP;
    const lurus = Math.hypot(k.pos[0] - x, k.pos[2] - z);
    kam.jarakPemain = lurus;

    jedaSisi -= dt; jedaJarak -= dt;
    if (jedaSisi < 0) {
      jedaSisi = 7 + 12 * acak();
      if (acak() < 0.55) sisi = -sisi;
      geserMau = 0.7 + 1.5 * acak();
    }
    // Sesekali lengah: jarak melebar beberapa detik lalu dikejar lagi.
    if (jedaJarak < 0) { jedaJarak = 3 + 6 * acak(); { const u = acak(); jarakMau = u < 0.2 ? 9.5 + 3 * acak() : u < 0.45 ? 3.5 + 1.2 * acak() : 6 + 2 * acak(); } }
    sisaPipa = pipa ? 5 : sisaPipa - dt;
    const jarakIni = pipa ? jepit((jarakMau + 0.03 * k.laju) * atur.jarak, 10, 13) : (jarakMau + 0.03 * k.laju) * atur.jarak;
    geser += (sisi * geserMau * halus(1, 5, v) - geser) * meluruh(dt, 1.6);

    // Arah dan lengkung jalur di sP + pratinjau; tubuh butuh sekitar sepertiga detik untuk rebah.
    const h = 1.5, sD = Math.min(sP, ujung - h), sL = Math.min(sP + v * 0.36, ujung - h);
    const [ax, az] = titikJalur(sD - h), [bx, bz] = titikJalur(sD + h);
    const [cx, cz] = titikJalur(sL - h), [ox, oz] = titikJalur(sL), [ux, uz] = titikJalur(sL + h);
    const arahJ = Math.atan2(-(bx - ax), -(bz - az)), kx = Math.cos(arahJ), kz = -Math.sin(arahJ);
    const lengkung = bungkus(Math.atan2(-(ux - ox), -(uz - oz)) - Math.atan2(-(ox - cx), -(oz - cz))) / h;
    let geserIni = geser;
    // Menghindari pemain yang berhenti atau jatuh tepat di depan.
    const henti = k.jatuh || k.laju < 1; // yang berhenti mendadak dihindari sejak jarak pengeremannya
    if (lurus < (henti ? Math.max(5, 2.5 + v * v / 11) : 5) && v > k.laju + 1) geserIni = ((k.pos[0] - x) * kx + (k.pos[2] - z) * kz > 0 ? -1 : 1) * 2.2;
    // Batang di depan dilewati di sisi yang lebih dekat dengan garisnya.
    const batang = v > 1.5 ? terdekat?.(x + r.kec[0] * 0.6, z + r.kec[2] * 0.6, 1.3) : null;
    if (batang) {
      const l = (batang.x - (ax + bx) / 2) * kx + (batang.z - (az + bz) / 2) * kz, kini = (x - (ax + bx) / 2) * kx + (z - (az + bz) / 2) * kz;
      geserIni = l + (kini >= l ? 1 : -1) * (batang.jari + 1.5);
    }
    // Di samping bangunan ia menyusuri bekas pemain, yang pasti bisa dilewati.
    if (dinding?.(x, z, 5 + v * 1.3) && [0, 0.6, 1.2].some((t) => { const [jx, jz] = titikJalur(Math.min(sP + v * t, ujung)); return dinding(jx + kx * geserIni, jz + kz * geserIni, 0.8); })) geserIni = 0;
    const e = (x - (ax + bx) / 2) * kx + (z - (az + bz) / 2) * kz - geserIni;
    const eLaju = r.kec[0] * kx + r.kec[2] * kz;
    if (v > 1.2) {
      const a = -lengkung * v * v - 0.9 * jepit(e, -4, 4) - 1.5 * jepit(eLaju, -4, 4);
      m.belok = jepit(a / Math.max(r.aMaks, 1), -1, 1);
      // Koreksi garis yang terlalu halus untuk terlihat, supaya pemain tidak pernah lepas dari bingkai.
      if (!r.diUdara) {
        const bantu = pipa ? 0 : jepit(-0.9 * e - 0.7 * eLaju, -2.2, 2.2) * halus(1.2, 4, v) * dt;
        r.kec[0] += kx * bantu; r.kec[2] += kz * bantu;
      }
    } else if (lurus > 3) m.belok = jepit(-bungkus(Math.atan2(-(k.pos[0] - x), -(k.pos[2] - z)) - r.arah) * 1.4, -1, 1);

    const lebih = celah - jarakIni;
    // Jangan lebih cepat daripada yang masih bisa berhenti lima meter di belakang pemain.
    const lajuMau = Math.min(Math.max(0, k.laju + jepit(lebih * 0.8, -5, 6) + 0.8 * jepit(lurus - Math.max(9, jarakIni + 2), 0, 8)), k.laju + Math.sqrt(7 * Math.max(lurus - 5, 0)));
    const beda = v - lajuMau;
    if (beda > 2.2) m.rem = jepit((beda - 2) * 0.25, 0, 1);
    if (k.laju < 1 && lurus < 7.5 && v < 6) m.rem = Math.max(m.rem, 0.7);
    if (beda < -1.5) m.tekuk = jepit(-beda * 0.2, 0, 0.5) * (1 - Math.abs(m.belok));
    if (beda < -0.8 && v < 5 && (k.laju > 1.2 || lurus > 8)) m.dorong = 1;
    if (pipa && !r.diUdara) kemudiPipa(dt, m, lajuPipa(k, lajuMau));
    // Teman yang mahir selalu bisa menyamai; bantuan kecil menutup beda bentuk badan dan garis.
    if (v > 0.8 && !r.diUdara && !pipa) {
      // Di belakang yang berhenti mendadak ia mengerem sekuat yang perlu supaya tidak lewat.
      const bantu = jepit(-beda * 1.4, henti ? -jepit((v * v) / (2 * Math.max(lurus, 1)), 9, 13) : -5, lebih > 0 ? 4 + 2 * jepit(lurus - Math.max(7, jarakIni), 0, 5) : 1.2) * dt;
      if (v + bantu > 0.3) for (let i = 0; i < 3; i++) r.kec[i] += (r.kec[i] / v) * bantu;
    }
    // Tertinggal jauh (cekungan datar, tanjakan kecil, batu): ia menyusul lewat garis yang sudah terbukti bisa dilewati pemain.
    // Yang melaju menjauh dari pemain (garisnya berputar balik) dibetulkan lebih awal.
    const awalKejar = (k.pos[0] - x) * r.kec[0] + (k.pos[2] - z) * r.kec[2] < 0 ? 7 : Math.max(10, jarakIni + 3);
    if (lurus > awalKejar && !r.diUdara && !pipa) {
      // Yang dituju titik di garis itu, bukan arahnya saja: dari samping garis, melaju searah jalur membawanya melewati pemain.
      const [tx, tz] = celah > 4 ? titikJalur(Math.min(sP + 6, ujung)) : [k.pos[0], k.pos[2]], d = Math.hypot(tx - x, tz - z) || 1;
      const s = Math.min(1, (lurus - awalKejar) / 4) * Math.min(1, 3 * dt), cepat = Math.min(Math.max(lajuMau, 3.5), k.pos[1] > r.pos[1] + 1.5 ? 5 : 99);
      r.kec[0] += ((tx - x) / d * cepat - r.kec[0]) * s; r.kec[2] += ((tz - z) / d * cepat - r.kec[2]) * s;
    }
    // Laju mendekatnya selalu masih bisa dihabiskan 2,1 m dari pemain, sekeras apa pun pemain mengerem: lensanya tinggal 1,2 m dari badannya.
    // Pemain yang datang ke arahnya hanya disingkiri selaju orang melangkah, tidak mendorongnya di depan.
    const nx = (k.pos[0] - x) / (lurus || 1), nz = (k.pos[2] - z) / (lurus || 1), dekati = r.kec[0] * nx + r.kec[2] * nz;
    const tahan = Math.min(dekati + 1.5, dekati - k.kec[0] * nx - k.kec[2] * nz - Math.sqrt(8 * Math.max(lurus - 2.1, 0)), 25 * dt);
    if (tahan > 0) { r.kec[0] -= nx * tahan; r.kec[2] -= nz * tahan; }
    ski.langkah(dt, m);
    // Perekam yang jatuh tidak menarik ditonton: ia langsung meluncur lagi dari tempatnya.
    if (r.jatuh) ski.taruh(r.com[0], r.com[2], Math.atan2(-r.kec[0], -r.kec[2]), Math.min(r.laju, k.laju));
    const w = dinding?.(r.pos[0], r.pos[2], JARI_BADAN);
    if (w && r.pos[1] - medan.tinggi(w.x, w.z) < w.tinggi) {
      const masuk = JARI_BADAN - w.jarak, tekan = Math.max(0, -(r.kec[0] * w.nx + r.kec[2] * w.nz));
      r.com[0] += w.nx * masuk; r.com[2] += w.nz * masuk; r.kec[0] += w.nx * tekan; r.kec[2] += w.nz * tekan;
    }

    const terhalang = halangan(kam.pos, k.com);
    // Pemain yang hampir tertutup gundukan direkam dengan tangan terangkat.
    angkat += ((terhalang || pipa?.susul || halangan([kam.pos[0], kam.pos[1] - 0.35 - angkat, kam.pos[2]], k.com) ? 0.75 : 0) - angkat) * meluruh(dt, 0.35);
    hilang = terhalang || lurus > 30 ? hilang + dt : 0;
    tembok = tertutup(kam.pos, k.com) ? tembok + dt : 0;
    // Pemain yang diam di tempat yang tetap tak terlihat dari belakang hanya dipotong sekali.
    // Sesudah potongan itu berhasil (terlihat sedetik), langkah pendek pun boleh dipotong lagi.
    terlihat = hilang || tembok ? 0 : terlihat + dt;
    if (dicoba && terlihat > 1) dicoba[2] = 1;
    if (dicoba && Math.hypot(k.pos[0] - dicoba[0], k.pos[2] - dicoba[1]) >= dicoba[2]) dicoba = null;
    if (lurus > 34 || ((hilang > 2.5 || tembok > 0.8) && !dicoba) || Math.abs(r.pos[1] - k.pos[1]) > 30) { taruh(k); dicoba = [k.pos[0], k.pos[2], 2]; }
  }
  // true bila garis pandang ke pemain terpotong bangunan.
  const tertutup = (a, b) => bebas(a, b) < 1;
  // Bagian garis a ke b (0..1) sebelum dinding pertama yang lebih tinggi daripadanya; 1 = lapang.
  function bebas(a, b) {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (!dinding?.((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, l / 2 + 0.1)) return 1;
    // Melangkah sejauh jarak ke dinding terdekat: papan setipis apa pun tak terlompati.
    for (let s = 0, d; s < l; s += Math.max(Math.abs(d.jarak), 0.03)) {
      const t = s / l, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
      d = dinding(x, z, l - s);
      if (!d) return 1;
      if (d.jarak <= 0 && a[1] + (b[1] - a[1]) * t - medan.tinggi(d.x, d.z) < d.tinggi) return t;
    }
    return 1;
  }
  // true bila garis pandang ke pemain terpotong punggungan salju.
  function halangan(a, b) {
    for (let i = 1; i < 8; i++) {
      const t = i / 8;
      if (medan.tinggi(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t) > a[1] + (b[1] - a[1]) * t + 0.05) return true;
    }
    return false;
  }

  // Arah yang ingin dibidik: pemain, digeser supaya ada ruang ke arah belokan dan ke bawah lereng.
  function bidikan(k) {
    const px = halusPemain[0] - tangan[0], pz = halusPemain[2] - tangan[2], d = Math.max(Math.hypot(px, pz), 0.8);
    const kx = -pz / d, kz = px / d; // kanan pandangan
    const samping = lajuPemain[0] * kx + lajuPemain[2] * kz;
    const ruang = jepit(samping * 0.17, -1.5, 1.5) * halus(2, 6, d);
    mauYaw = Math.atan2(-(px + kx * ruang), -(pz + kz * ruang)) + letakX * atur.lepas;
    const kePemain = Math.atan2(halusPemain[1] + 0.05 - tangan[1], d);
    mauAngguk = kePemain + letakY;
  }
  // Sudut puncak kepala pemain dari lensa: menunduk sedalam apa pun, kepalanya tetap di bawah tepi atas bingkai.
  function kepalaPemain(k) {
    return Math.atan2(halusPemain[1] + (k.jatuh ? 0.2 : 0.85) - tangan[1], Math.max(Math.hypot(halusPemain[0] - tangan[0], halusPemain[2] - tangan[2]), 0.8));
  }
  function bidik(dt, k, kuat = 1) {
    const f = meluruh(dt, 0.09);
    for (let i = 0; i < 3; i++) {
      lajuPemain[i] += (k.kec[i] - lajuPemain[i]) * meluruh(dt, 0.35);
      halusPemain[i] += (k.com[i] + k.kec[i] * 0.05 - halusPemain[i]) * f + k.kec[i] * dt * (1 - f) * 0.92;
    }
    jedaLetak -= dt;
    if (tunduk && (sisaPipa > 0 || !bolehTunduk(k, 3, 4))) { tunduk = false; letakMauY = 4 * RAD; }
    if (jedaLetak < 0) { letakBaru(k); jedaLetak = tunduk ? 2 + 2 * acak() : 2.5 + 5 * acak(); }
    const batasX = sisaPipa > 0 ? 12 * RAD : 9, batasY = sisaPipa > 0 ? 0 : 9;
    letakX += (jepit(letakMauX, -batasX, batasX) - letakX) * meluruh(dt, 1.3); letakY += (Math.min(letakMauY, batasY) - letakY) * meluruh(dt, 1.6);
    const lamaY = mauYaw, lamaA = mauAngguk;
    bidikan(k);
    const lajuY = jepit(bungkus(mauYaw - lamaY) / dt, -2.5, 2.5), lajuA = jepit((mauAngguk - lamaA) / dt, -1.5, 1.5);
    // Bingkai tidak pernah pas: titik bidik bergeser beberapa derajat dan sesekali dibetulkan.
    jedaBidik -= dt;
    if (jedaBidik < 0) { jedaBidik = 0.7 + 2.2 * acak(); longgarX = (acak() - 0.5) * 15 * RAD; longgarY = (acak() - 0.5) * 14 * RAD; }
    // Sesekali perekam mengurus skinya sendiri: tangannya tertinggal setengah sampai satu detik, lalu bingkai dibetulkan.
    jedaLengah -= dt;
    if (jedaLengah < 0) {
      jedaLengah = 2.5 + 4 * acak();
      // Kadang bidikan tangan meleset betul: kamera tersenggol miring, pemain sampai ke tepi bingkai, lalu dikejar lagi.
      if (ruang > 0.995 && acakGerak() < 0.16 && r.laju > 3 && !(sisaPipa > 0)) {
        const s = acakGerak() < 0.5 ? -1 : 1;
        // Tersenggol lalu dibiarkan setengah detik lebih: simpangannya cukup untuk membawa pemain ke tepi.
        dYaw += s * (1 + 0.5 * acakGerak()) * atur.guncangan; longgarX = s * (38 + 8 * acakGerak()) * RAD - letakX * atur.lepas; longgarY = (acakGerak() - 0.5) * 12 * RAD; jedaBidik = 0.75;
        lengan[5] -= s * (0.7 + 0.8 * acakGerak());
      }
    }
    lengah += ((jedaLengah < 0.75 ? atur.guncangan : 0) - lengah) * meluruh(dt, 0.12);
    const w = 5.2 * kuat * (1 - 0.6 * lengah), z = 0.82, ikutY = 0.82 - 0.5 * lengah, ikutA = 0.75 - 0.4 * lengah;
    const ey = bungkus(mauYaw + longgarX * atur.guncangan - yaw), ea = Math.max(mauAngguk + longgarY * atur.guncangan, kepalaPemain(k) - KEPALA_MAKS) - angguk;
    // Zona mati lunak: kesalahan kecil dibiarkan, kesalahan besar dikejar makin kuat, tapi tidak secepat kilat.
    const zona = (e, m) => e * (0.35 + 0.65 * halus(m * 0.4, m * 2.2, Math.abs(e)));
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) {
      dYaw += (w * w * jepit(zona(ey, 3 * RAD), -0.32, 0.32) - 2 * z * w * (dYaw - lajuY * ikutY)) * h;
      dAngguk += (w * w * zona(ea, 2.5 * RAD) - 2 * z * w * (dAngguk - lajuA * ikutA)) * h;
      if (ruang < 0.995 || sisaPipa > 0) { const q = Math.min(1, (sisaPipa > 0 ? 1 : 0.9) / (Math.hypot(dYaw, dAngguk) || 1)); dYaw *= q; dAngguk *= q; } // baru lepas dari lift: temannya masih sangat dekat; di quarterpipe sisanya untuk ayunan tangan
      yaw = bungkus(yaw + dYaw * h); angguk += dAngguk * h;
    }
  }

  let jedaLengah = 3, lengah = 0;

  function lihatSendiri(dt, o) {
    const x = o.lihatX ?? 0, y = o.lihatY ?? 0, sx = o.seretX || 0, sy = o.seretY || 0;
    const nyata = o.dtNyata || dt;
    diamManual = Math.abs(x) + Math.abs(y) > 0.02 || sx || sy ? 0 : diamManual + nyata;
    manualX = bungkus(manualX - x * dt - sx); manualY = jepit(manualY + y * dt + sy, -1.1, 1.1);
    o.seretX = o.seretY = 0;
    if (diamManual > 1.1 && mode !== 'bebas') {
      const f = meluruh(nyata, 0.45) * halus(1.1, 1.8, diamManual);
      manualX -= manualX * f; manualY -= manualY * f;
    }
  }
  // Ayunan badan perekam 0,8-1,7 Hz; tegaknya 1,5-2,5 kali mendatarnya, kepala ikut miring sedikit (terukur dari rekaman asli).
  // Fase dijumlahkan dari frekuensi yang mengembara, jadi iramanya tidak pernah seperti metronom.
  let fase = 0;
  function ayun(dt, k = 1) {
    fase += dt * 6.283 * (1.3 + 0.45 * derau(waktu * 0.5, 31));
    const kuat = k * halus(0.8, 7, r.laju) * (r.diUdara ? 0.3 : 1) * (0.65 + 0.35 * derau(waktu * 0.7, 32)) * ragam(64);
    ayunA = Math.sin(fase) * kuat; ayunY = Math.sin(fase * 0.77 + 1.3) * kuat; ayunG = Math.sin(fase * 0.77 + 0.4) * kuat;
  }
  let ayunA = 0, ayunY = 0, ayunG = 0;
  // Kuatnya tiap jenis gerak mengembara pelan (belasan detik) antara 0,45 dan 1,6 kali: dua rekaman asli pun berbeda dua kali lipat.
  let acakGerak = buatAcak(benih);
  const ragam = (b) => Math.min(1.6, Math.exp(0.8 * derau(waktu * 0.06, b)));
  // Lengan yang memegang kamera: tiga pegas kurang redam (geleng, angguk, guling; sudut lalu lajunya) yang ditendang kejadian. Tendangannya:
  // alur dan gumpal salju tiap beberapa meter lintasan (tak ada di bentuk medan), hentakan dari fisika, dan badan yang pindah sisi ski di tiap belokan.
  const lengan = [0, 0, 0, 0, 0, 0], FREK = [1.4, 2.7, 1.9].map((f) => f * 6.283), REDAM = 0.28;
  let jedaPijak = 3, sisiSki = 0;
  function tendang(dt, kasar) {
    if (kasar) kejadian(dt, kasar);
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
      lengan[j + 3] -= (FREK[j] ** 2 * lengan[j] + 2 * REDAM * FREK[j] * lengan[j + 3]) * h;
      lengan[j] += lengan[j + 3] * h;
    }
  }
  function kejadian(dt, kasar) {
    const v = r.laju, dg = jepit(r.g - gLalu, -1.5, 1.5); gLalu = r.g;
    lengan[4] -= dg * 0.1;
    jedaPijak -= r.diUdara ? 0 : v * dt;
    if (jedaPijak < 0) {
      jedaPijak = 1.5 + 5 * acakGerak();
      const u = acakGerak(), kuat = Math.min(0.5, (0.35 + 1.5 * u * u * u * u) * (0.35 + kasar) * halus(1, 8, v) * ragam(61)), s = acakGerak() * 2 - 1;
      lengan[4] += kuat * 2.5 * (acakGerak() < 0.7 ? -1 : 1); lengan[3] += kuat * 0.6 * s; lengan[5] += kuat * 0.8 * (acakGerak() * 2 - 1);
    }
    const q = r.simpang ?? 0;
    if (Math.abs(q) > 0.12 && Math.sign(q) !== sisiSki) {
      if (sisiSki) { const kuat = halus(2, 9, v) * ragam(62) * (0.5 + acakGerak()); lengan[3] += Math.sign(q) * 0.35 * kuat; lengan[5] += Math.sign(q) * 0.35 * kuat; }
      sisiSki = Math.sign(q);
    }
  }
  const goyang = (f, b) => derau(waktu * f, b) + 0.5 * derau(waktu * f * 2.13, b + 9);

  // Badan perekam digambar tanpa pinggang: tunduk terdalam sebelum bukaan celananya (0,2 m dari sumbu badan) masuk tepi bawah.
  function batasKaki(lensa, hadap) {
    const [x, y, z] = r.pos.map((v, i) => campur(v, r.com[i], 0.9));
    return KAKI_MIN + (fov - atur.fov + 5) / 2 * RAD - Math.atan2(lensa[1] - y, (lensa[0] - x) * Math.sin(hadap) + (lensa[2] - z) * Math.cos(hadap) + 0.2);
  }
  // Sisa guncangan sesudah stabilisasi: goyangan lambat tangan, langkah badan, dan hentakan dari salju.
  function pasang(y, a, g, kasar) {
    // Getar badan 3-15 Hz dari permukaan salju: tegaknya tiga kali mendatarnya, terukur dari rekaman asli.
    const k = atur.guncangan, getar = Math.min(1.3, 0.5 * halus(2, 9, r.laju) * Math.min(1, kasar * 4) + 0.9 * kasar) * 0.85 * ragam(63);
    const tY = (goyang(0.55, 1) * 0.75 + goyang(2.6, 2) * 0.16 * (0.4 + kasar) + (derau(waktu * 10, 3) * 1.1 + derau(waktu * 24, 10) * 0.7) * getar + ayunY * 1.6) * RAD * k + lengan[0] * k;
    const tA = (goyang(0.6, 4) * 0.6 + goyang(3.1, 5) * 0.20 * (0.4 + kasar) + (derau(waktu * 11, 6) * 0.5 + derau(waktu * 25, 11) * 0.4) * getar + ayunA * 2.1) * RAD * k + lengan[1] * k;
    const tG = (goyang(0.35, 7) * 1.2 + goyang(2.2, 8) * 0.25 * (0.3 + kasar) + (derau(waktu * 10, 12) * 1.2 + derau(waktu * 24, 13) * 0.6) * getar + ayunG * 1.1) * RAD * k + lengan[2] * k;
    let lantai = -1.45;
    if (mode === 'ikut' && (manualX || manualY)) {
      // Hanya putaran dari pemain yang ditahan: arah otomatis boleh menunduk seperti biasa.
      const awal = batasKaki(kam.pos, y), batas = batasKaki(kam.pos, y + manualX) + POJOK * Math.min(1, 2 * Math.abs(manualX));
      lantai = Math.min(batas + 3 * RAD, a + tA + Math.max(0, batas - awal));
      manualY = Math.max(manualY, Math.min(0, lantai - a - tA));
    }
    arahkan(y + tY + manualX, jepit(a + tA + manualY, lantai, 1.45), g * atur.miring + tG);
  }
  function arahkan(y, a, g) {
    const cy = Math.cos(y), sy = Math.sin(y), ca = Math.cos(a), sa = Math.sin(a), cg = Math.cos(g), sg = Math.sin(g);
    const kanan = [cy, 0, -sy], blk = [sy * ca, -sa, cy * ca];
    const atas = [blk[1] * kanan[2] - blk[2] * kanan[1], blk[2] * kanan[0] - blk[0] * kanan[2], blk[0] * kanan[1] - blk[1] * kanan[0]];
    // guling + = cakrawala turun ke kanan (kamera rebah ke kiri)
    const k2 = [0, 1, 2].map((i) => kanan[i] * cg + atas[i] * sg), a2 = [0, 1, 2].map((i) => atas[i] * cg - kanan[i] * sg);
    qBasis(kam.quat, k2, a2, blk);
  }
  function jagaMedan(p, min) {
    const h = medan.tinggi(p[0], p[2]) + min;
    if (p[1] < h) p[1] = h;
    // Jangan menembus batang pohon.
    const t = terdekat?.(p[0], p[2], 0.7);
    if (t) {
      const dx = p[0] - t.x, dz = p[2] - t.z, d = Math.hypot(dx, dz) || 1e-3, j = t.jari + 0.7;
      p[0] = t.x + (dx / d) * j; p[2] = t.z + (dz / d) * j;
    }
    jagaDinding(p);
  }
  // Lensa keluar dari bangunan lewat sisi terdekat; yang turun dari atas tertahan di atapnya.
  function jagaDinding(p, jari = 0.2) {
    for (let n = 0; n < 3; n++) {
      const d = dinding?.(p[0], p[2], jari);
      if (!d) return;
      const masuk = jari + 0.001 - d.jarak, atas = medan.tinggi(d.x, d.z) + d.tinggi + 0.1 - p[1];
      if (atas <= 0) return;
      if (atas < masuk) p[1] += atas; else { p[0] += d.nx * masuk; p[2] += d.nz * masuk; }
    }
  }

  // Jarak terdekat garis pandang a ke b dari badan orang di antaranya; 0 bila a kurang dari rapat meter dari seseorang.
  function celah(a, b, rapat) {
    const dx = b[0] - a[0], dz = b[2] - a[2], d = Math.hypot(dx, dz) || 1e-3;
    let c = 9;
    for (const { keadaan: q } of sekitar) {
      if (!q?.pos) continue;
      const x = q.pos[0] - a[0], z = q.pos[2] - a[2], maju = (x * dx + z * dz) / d;
      if (Math.hypot(x, z) < rapat) return 0;
      if (maju > 0 && maju < d - 0.4) c = Math.min(c, Math.abs(z * dx - x * dz) / d);
    }
    return c;
  }

  // Titik p ditahan di sisi dinding yang sama dengan a.
  function sesisi(a, p, jari) {
    const t = bebas(a, p);
    if (t < 1) for (let i = 0; i < 3; i++) p[i] = campur(a[i], p[i], t);
    jagaDinding(p, jari);
  }

  // Lensa tetap 0,5 m dari badan siapa pun (jari-jari badan 0,25 m) dan mulai menyingkir sedikit sebelumnya, dengan laju orang melangkah.
  const JARAK_ORANG = 0.77, hindar = [0, 0];
  let sekitar = [], kabinKini = null, naikKabin = false, dariKursi = 0; // naikKabin: sedang melangkah masuk; dariKursi: 1 selama meluncur lepas dari kursi, lalu surut
  // Di dalam kabin lensa tinggal di antara dinding. Saat masuk ia tetap di atas badan perekam sendiri dan lewat tengah pintu
  // di sisi +X; orang yang berdiri di kedua tiang pintu hanya menyisakan celah 0,9 m, jadi jaraknya boleh lebih rapat di sana.
  const qK = [0, 0, 0, 1], vK = [0, 0, 0];
  function dalamKabin(x, y, z) {
    qPutar(vK, qBalik(qK, kabinKini.quat), [x - kabinKini.pos[0], y - kabinKini.pos[1], z - kabinKini.pos[2]]);
    const [kx, , kz] = vK;
    if (kx > 3 || Math.abs(kz) > 2.5) return [0, 0, 0];
    const dx = Math.max(kx, -0.8), lebar = 0.38 + Math.max(0, 0.6 * (dx - 1.3), Math.min(0.48, 1.3 * (0.85 - dx)));
    return qPutar(vK, kabinKini.quat, [dx - kx, 0, jepit(kz, -lebar, lebar) - kz]);
  }
  function jagaOrang(p, dt, bobot, k) {
    const x0 = p[0], z0 = p[2], sisa = 1 - meluruh(dt, 0.8), batas = kam.potong ? 1 : dt * (dariKursi < 1 ? 2.6 * (1 - dariKursi) : 1.7);
    let hx = naikKabin ? r.pos[0] - x0 : hindar[0] * sisa, hz = naikKabin ? r.pos[2] - z0 : hindar[1] * sisa;
    // Lepas dari kursi ia di antara dua orang: lensanya mundur ke belakang badan, bukan terdorong ke depan lalu harus berputar balik.
    if (dariKursi === 1) { hx = campur(hx, r.pos[0] + Math.sin(r.arah) * 0.5 - x0, bobot); hz = campur(hz, r.pos[2] + Math.cos(r.arah) * 0.5 - z0, bobot); }
    if (bobot > 0) for (let n = 0; n < 4; n++) {
      for (let i = -1; i < sekitar.length; i++) {
        const q = i < 0 ? k : sekitar[i].keadaan;
        if (!q?.pos || Math.abs(q.pos[0] - x0) > 2.5 || Math.abs(q.pos[2] - z0) > 2.5) continue;
        // Titik di sumbu badannya, dari telapak lewat titik berat sampai ubun-ubun, yang setinggi lensa.
        const c = q.com ?? q.pos, ty = Math.max(c[1] - q.pos[1], 0.4), t = jepit((p[1] - q.pos[1]) / ty, 0, 1.7 / ty);
        const dy = p[1] - q.pos[1] - ty * t, dx = x0 + hx - campur(q.pos[0], c[0], t), dz = z0 + hz - campur(q.pos[2], c[2], t), d = Math.hypot(dx, dz);
        const perlu = Math.sqrt(Math.max((naikKabin ? 0.6 : i < 0 ? 0.85 : JARAK_ORANG) ** 2 - dy * dy, 0)) * bobot, dorong = Math.max(perlu - d, 0) + 0.15 * jepit(perlu + 0.35 - d, 0, 0.35);
        if (perlu < 0.05 || !(dorong > 0)) continue; // juga orang yang letaknya bukan bilangan
        if (d > 1e-3) { hx += (dx / d) * dorong; hz += (dz / d) * dorong; } else { hx += Math.cos(yaw) * dorong; hz -= Math.sin(yaw) * dorong; }
      }
      if (kabinKini) { const g = dalamKabin(x0 + hx, p[1], z0 + hz); hx += g[0]; hz += g[2]; }
    }
    const gx = hx - hindar[0], gz = hz - hindar[1], g = Math.min(1, batas / (Math.hypot(gx, gz) || 1));
    hindar[0] += gx * g; hindar[1] += gz * g;
    p[0] += hindar[0]; p[2] += hindar[1];
  }

  // Kamera dipegang setinggi dada sampai kepala, sedikit di depan badan.
  function pegang() {
    const v = r.laju, pelan = 1 - halus(2, 6, v); // saat mendorong dengan tongkat, kamera menjauh dari lengannya sendiri
    const depan = 0.14 + 0.14 * pelan + 0.03 * goyang(0.13, 11), tinggiPegang = 0.52 + 0.12 * pelan + 0.13 * goyang(0.09, 12) + 0.10 * halus(4, 14, v);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), n = r.normal;
    return [r.com[0] + fx * depan + n[0] * 0.15, r.com[1] + angkat + tinggiPegang * (1 - 0.35 * r.tekuk), r.com[2] + fz * depan + n[2] * 0.15];
  }
  let ruang = 1; // jarak mendatar terdekat lensa ke badan pemain
  function modeIkut(dt, k, o) {
    kendali(dt, k);
    const v = r.laju;
    // Lengan meredam naik-turun badan.
    const [mx, my, mz] = pegang();
    // Lepas dari lift tangannya pindah pelan ke letak meluncurnya (ruang mulai dari 0), bukan tersentak.
    const lambat = 0.6 * (1 - ruang), fh = meluruh(dt, 0.07 + lambat), fv = meluruh(dt, 0.11 + lambat);
    // Pegas mengikuti laju badan, jadi kamera tidak tertinggal saat meluncur lurus.
    tangan[0] += r.kec[0] * dt; tangan[1] += r.kec[1] * dt; tangan[2] += r.kec[2] * dt;
    tangan[0] += (mx - tangan[0]) * fh; tangan[1] += (my - tangan[1]) * fv; tangan[2] += (mz - tangan[2]) * fh;
    // Lepas dari batang tarik keduanya masih bahu ke bahu: lensa menjauh sampai badan temannya tidak memenuhi bingkai.
    ruang += (1 - ruang) * meluruh(dt, 0.6);
    const jx = tangan[0] - k.com[0], jz = tangan[2] - k.com[2], dekat = Math.hypot(jx, jz);
    if (dekat < ruang && dekat > 1e-3) { tangan[0] += jx * (ruang / dekat - 1); tangan[2] += jz * (ruang / dekat - 1); }
    jagaMedan(tangan, 0.75);

    const udara = k.diUdara && (k.udara?.waktu ?? 0) > 0.12, jatuh = k.jatuh;
    kam.suasana = o.finis ? 'finis' : jatuh ? 'jatuh' : udara ? 'udara' : 'ikut';
    const anggukLalu = angguk;
    bidik(dt, k, jatuh ? 0.8 : udara ? 1.25 : 1);
    // Kamera di kepala atau dada ikut rebah bersama badannya: 10-20 derajat ke tiap sisi di rekaman asli.
    guling += (-0.25 * Math.tanh(1.35 * Math.atan2(r.simpang ?? 0, r.tinggiCom ?? 0.9)) - guling) * meluruh(dt, 0.17);
    // Lensa tetap; melebar sedikit hanya saat pemain melayang atau sangat dekat.
    const fovMau = atur.fov + (udara ? 5 : 0) + 6 * halus(4.2, 2.4, kam.jarakPemain) - (o.finis ? 6 : 0);
    fov += (fovMau - fov) * meluruh(dt, 0.6);
    // Salju tak pernah selicin kaca: meluncur pelan pun ski menghantarkan getar halus ke kamera.
    const kasar = (0.14 * halus(1, 5, v) * (1 - halus(5, 11, v)) + halus(2, 16, v) * (0.50 + 0.9 * (1 - (r.tanah.giling ?? 1)) + 0.6 * (r.tanah.gundukan ?? 0))) * (r.diUdara ? 0.2 : 1);
    salinPos(tangan);
    jagaOrang(kam.pos, dt, halus(5, 3, v), k);
    jagaDinding(kam.pos);
    if (ruang < 0.995) angguk = Math.max(angguk, Math.min(batasKaki(kam.pos, yaw) + POJOK, anggukLalu + 0.7 * dt));
    ayun(dt); tendang(dt, kasar);
    const lalu = [...kam.quat];
    pasang(yaw, angguk + (udara ? 2.5 * RAD : 0), guling, kasar);
    if (sisaPipa > 0 && !kam.potong && diamManual > 1.1) {
      const putar = 2 * Math.acos(Math.min(1, Math.abs(lalu.reduce((n, v, i) => n + v * kam.quat[i], 0))));
      if (putar > PUTAR_PIPA * dt) qSlerp(kam.quat, lalu, kam.quat, (PUTAR_PIPA * dt) / putar);
    }
  }

  // Naik lift. teman = lift.dudukan('perekam'): perekam ikut antre, naik, menumpang, dan turun di tempatnya sendiri.
  // Tanpa teman, ia ditaruh di sebelah pemain (kursi, gondola) atau di belakangnya (tarik).
  function modeLift(dt, k, teman, jelang, dtNyata) {
    const d = k.menumpang, baru = !tumpangan;
    kam.suasana = 'lift'; ruang = 0;
    if (baru) { lihatLift.geser.fill(0); lihatLift.mundur.fill(0); lihatLift.dekat = null; lihatLift.tutup = tembok = 0; lihatLift.minggir = GESER[0]; } // sisa perjalanan yang diputus di tengah
    const berbaris = teman?.fase === 'masuk' || teman?.fase === 'baris' || teman?.fase === 'maju';
    let a, duduk, bergoyang;
    if (teman) {
      const T = teman.tumpang;
      a = teman.arah;
      if (!tumpangan) {
        if (!siap || Math.hypot(teman.pos[0] - r.pos[0], teman.pos[2] - r.pos[2]) > 2.5) kam.potong = true;
        tumpangan = ski.tumpangi({ ...T });
      }
      // dudukan() boleh mengembalikan objek baru tiap langkah; isinya disalin ke satu objek yang dipegang fisika.
      const { awal, ut } = tumpangan;
      Object.assign(tumpangan, T, { awal, ut });
      // Di antrean perekam berdiri di belakang luar temannya supaya badannya terekam; ia merapat saat maju ke garis naik.
      const P = lihatLift, fp = meluruh(dt, 0.7), kx = Math.cos(k.arah), kz = -Math.sin(k.arah);
      // Bila tempat itu sudah berisi orang lain, ia tinggal di barisnya sendiri.
      const tx = teman.pos[0] - kz * 1.9 + kx * P.luar * 0.7, tz = teman.pos[2] + kx * 1.9 + kz * P.luar * 0.7;
      let lega = 9;
      for (const { keadaan: q } of sekitar) if (q?.pos) lega = Math.min(lega, Math.hypot(q.pos[0] - tx, q.pos[2] - tz));
      P.lega = lega > (P.lega ? 0.85 : 1.1);
      const blk = (teman.pos[0] - k.pos[0]) * -kz + (teman.pos[2] - k.pos[2]) * kx; // yang sudah di belakangnya tidak mundur lagi: orang lain masuk di antaranya
      const antre = P.lega && blk < 1 && (teman.fase === 'masuk' || teman.fase === 'baris') ? 1 : 0;
      if (!antre) P.luar = (teman.pos[0] - k.pos[0]) * kx + (teman.pos[2] - k.pos[2]) * kz < 0 ? -1 : 1;
      P.mundur[0] += ((-kz * 1.9 + kx * P.luar * 0.7) * antre - P.mundur[0]) * fp;
      P.mundur[1] += ((kx * 1.9 + kz * P.luar * 0.7) * antre - P.mundur[1]) * fp;
      // Temannya tertutup dinding balai: gambar dipotong ke dekatnya, lalu perekam menapaki bekas langkahnya sampai dekat tempatnya sendiri di antrean.
      if (berbaris && tembok > 1 && !P.dekat) {
        P.dekat = TEMPAT.map(([putar, kali]) => [k.pos[0] + Math.sin(k.arah + putar) * 2.4 * kali, k.pos[2] + Math.cos(k.arah + putar) * 2.4 * kali])
          .find(([x, z]) => !dinding(x, z, 0.5) && bebas(k.pos, [x, k.pos[1], z]) === 1);
        if (P.dekat) {
          kam.potong = true; tengok('teman');
          susunJalur(...P.dekat, k); sP = 0;
        }
      }
      if (P.dekat) {
        catatJalur(k);
        const q = P.dekat, akhir = jalur[jalur.length - 1], f = kam.potong ? 0 : meluruh(dt, 0.5);
        sP = Math.max(sP, akhir.s + Math.hypot(k.pos[0] - akhir.x, k.pos[2] - akhir.z) - (tembok ? 0.8 : 1.8));
        const [x, z] = titikJalur(sP);
        q[0] += (x - q[0]) * f; q[1] += (z - q[1]) * f;
        const mx = q[0] - teman.pos[0], mz = q[1] - teman.pos[2];
        P.mundur[0] = mx; P.mundur[1] = mz;
        if (teman.fase !== 'masuk' && (teman.fase !== 'baris' || (Math.hypot(mx, mz) < 3 && bebas(teman.pos, [q[0], teman.pos[1], q[1]]) === 1))) P.dekat = null;
      } else if (berbaris) {
        // Badannya melangkah menyusuri dinding, tidak menembusnya.
        const p = [teman.pos[0] + P.mundur[0], teman.pos[1], teman.pos[2] + P.mundur[1]], [x, , z] = p;
        sesisi(baru ? teman.pos : [P.lalu[0], teman.pos[1], P.lalu[1]], p, JARI_BADAN);
        if (p[0] !== x || p[2] !== z) { P.mundur[0] = p[0] - teman.pos[0]; P.mundur[1] = p[2] - teman.pos[2]; }
      }
      const px = P.lalu[0] = teman.pos[0] + P.mundur[0], pz = P.lalu[1] = teman.pos[2] + P.mundur[1], pisah = Math.min(1, Math.hypot(...P.mundur));
      const py = pisah > 0.01 ? campur(teman.pos[1], medan.tinggi(px, pz), pisah) : teman.pos[1];
      tumpangan.pos = [px, py, pz];
      duduk = teman.duduk ?? 0;
      bergoyang = teman.mode === 'tarik' || teman.mode === 'meluncur' ? 0.5 : teman.mode === 'antre' ? 0.25 : 0.12;
      qPutar(vA, teman.quat, [0, 1.6 * (1 - duduk) + 0.86 * duduk, -0.13]);
      for (let i = 0; i < 3; i++) kepala[i] = campur(tumpangan.pos[i], teman.bokong[i], duduk) + vA[i];
    } else {
      a = d.arah ?? k.arah;
      const fx = -Math.sin(a), fz = -Math.cos(a), kx = -fz, kz = fx, tarik = d.jenis === 'tarik';
      const jauh = tarik ? -7 : d.jenis === 'gondola' ? -0.9 : 0, smp = tarik ? 0.3 : d.jenis === 'gondola' ? 0.9 : -0.54;
      const [x, y, z] = k.pos, px = x + fx * jauh + kx * smp, pz = z + fz * jauh + kz * smp, py = tarik ? medan.tinggi(px, pz) : y;
      if (!tumpangan) { tumpangan = ski.tumpangi({ jenis: d.jenis, pos: [px, py, pz], arah: a }); kam.potong = true; }
      tumpangan.pos[0] = px; tumpangan.pos[1] = py; tumpangan.pos[2] = pz; tumpangan.arah = a;
      if (d.fase !== undefined) tumpangan.fase = d.fase;
      duduk = d.jenis === 'kursi' ? 1 : 0;
      bergoyang = tarik ? 0.5 : 0.15;
      const maju = duduk ? 0.05 : 0.2;
      kepala[0] = px + fx * maju; kepala[1] = py + (duduk ? 1.12 : 1.5); kepala[2] = pz + fz * maju;
    }
    lihatLift.duduk = duduk;
    ski.langkah(dt, MASUKAN_KOSONG);
    // Perjalanan yang dipercepat hanya memindahkan dudukan; kepala tetap bergerak dalam waktu orang.
    dt = Math.min(dt, dtNyata);
    const f = kam.potong ? 1 : meluruh(dt, 0.12), P0 = tumpangan.pos, ulur = lihatLift.ulur;
    if (baru) for (let i = 0; i < 3; i++) ulur[i] = tangan[i] - P0[i];
    for (let i = 0; i < 3; i++) {
      ulur[i] += (kepala[i] - P0[i] - ulur[i]) * f;
      tangan[i] = P0[i] + ulur[i];
    }
    kam.jarakPemain = Math.hypot(k.pos[0] - r.pos[0], k.pos[2] - r.pos[2]);
    // Orang di lift merekam temannya di sepertiga bingkai dengan pemandangan di sisanya, dan sesekali menoleh ke tempat lain.
    // Kamera diulurkan menjauhi teman yang duduk rapat supaya kepala sampai pinggangnya muat. sT = sisi teman (yaw + = kiri).
    const L = lihatLift, kabin = teman?.mode === 'berdiri', dx = k.com[0] - r.com[0], dz = k.com[2] - r.com[2], jarak = Math.hypot(dx, dz) || 1;
    const sebelah = jarak < 1.6 && (duduk > 0.5 || kabin || teman?.mode === 'tarik' || teman?.fase === 'maju'), jauh = sebelah ? (kabin ? 0.25 : 0.32) : 0;
    const arahT = bungkus(Math.atan2(-dx, -dz) - a), sT = arahT < 0 ? -1 : 1;
    // Di kabin, sisi lapangnya ke tengah: nomor tempat ganjil menghadap ke arah jalan, empat pertama di dinding kiri.
    const lapang = kabin ? ((teman.kursi < 4) === (teman.kursi % 2 === 1) ? -1 : 1) : -sT, kiri = kabin ? lapang * 0.3 : 0;
    const mau = [(-dx / jarak) * jauh - Math.cos(a) * kiri, 0, (-dz / jarak) * jauh + Math.sin(a) * kiri];
    // Di antrean temannya tertutup orang: kamera diangkat ke atas kepala dan digeser sampai garis pandangnya lapang.
    if (berbaris) {
      const lapang = (q, rapat = 0.6) => celah([tangan[0] + q[0], 0, tangan[2] + q[1]], k.com, rapat);
      L.tutup = lapang(GESER[0], 0) < 0.45 ? 1.5 : L.tutup - dt;
      if (L.tutup < 0) L.minggir = GESER[0];
      else if (lapang(L.minggir) < 0.3) L.minggir = GESER.find((q) => lapang(q) > 0.45) ?? GESER.reduce((b, q) => (lapang(q) > lapang(b) ? q : b));
      if (L.tutup > 0) { mau[0] += L.minggir[0]; mau[1] = 0.55; mau[2] += L.minggir[1]; }
    }
    if (sebelah !== L.sebelah) { L.sebelah = sebelah; if (sebelah) tengok('teman'); }
    L.jeda -= dt;
    if (L.jeda < 0) {
      const u = acak(), lain = kabin ? 'jendela' : !sebelah || u < 0.62 ? 'depan' : duduk > 0.5 && u < 0.85 ? 'belakang' : 'bawah';
      tengok(L.apa === 'teman' && acak() < 0.75 ? lain : 'teman');
    }
    // Sejak hendak tiba sampai lepas dari lift lensanya mengikuti teman, tanpa menoleh ke tempat lain.
    const turun = teman && (jelang || !k.menumpang || TURUN.includes(teman.fase));
    if (turun && L.apa !== 'teman') tengok('teman');
    if (L.apa === 'belakang') mau[1] = 0.24; // melewati sandaran
    const fm = kam.potong ? 1 : meluruh(dt, 0.7);
    for (let i = 0; i < 3; i++) L.geser[i] += (mau[i] - L.geser[i]) * fm;
    const lensa = [tangan[0] + L.geser[0], tangan[1] + L.geser[1], tangan[2] + L.geser[2]];
    if (duduk) {
      const lx = lensa[0] - k.com[0], lz = lensa[2] - k.com[2], l = Math.hypot(lx, lz) || 1, kurang = Math.max(0, 0.85 - l) * duduk;
      lensa[0] += (lx / l) * kurang; lensa[2] += (lz / l) * kurang;
    }
    jagaOrang(lensa, dt, 1 - duduk, k);
    if (berbaris) sesisi([r.pos[0], lensa[1], r.pos[2]], lensa);
    if (L.apa === 'teman') {
      const ke = bungkus(Math.atan2(lensa[0] - k.com[0], lensa[2] - k.com[2]) - a);
      // Keluar gondola lensanya mendahului: dari pintu temannya selalu berjalan ke kiri, lalu disusul di sisinya.
      L.yaw = ke + (turun && teman.lift === 'gondola' ? (kabin ? 0.5 : 0.25 * jepit(arahT, -1, 1)) : lapang * (turun ? 0.2 : kabin ? 0.42 : sebelah ? 0.6 : 0.3));
      L.angguk = jarak > 4 ? jepit(Math.atan2(k.com[1] + 0.35 - tangan[1], jarak), -0.5, 0.35) - 0.04 : -0.12;
    } else if (L.apa === 'jendela') { L.yaw = lapang * (0.55 + 0.6 * L.undi); L.angguk = -0.12; }
    else if (L.apa === 'bawah') { L.yaw = sT * 0.3 * L.undi; L.angguk = -0.38; }
    else if (L.apa === 'belakang') { L.yaw = -sT * (2.5 + 0.3 * L.undi); L.angguk = -0.12; }
    else {
      L.yaw = sT * (0.15 + 0.3 * L.undi); L.angguk = -0.08;
      // Selagi antre ia melirik ke depan hanya sejauh temannya masih di tepi bingkai.
      if (berbaris) { const ke = bungkus(Math.atan2(lensa[0] - k.com[0], lensa[2] - k.com[2]) - a); L.yaw = ke + jepit(bungkus(L.yaw - ke), -0.5, 0.5); }
    }
    if (berbaris) L.angguk = jepit(Math.atan2(k.com[1] + 0.35 - lensa[1], Math.hypot(lensa[0] - k.com[0], lensa[2] - k.com[2])), -0.6, 0.35) - 0.04;
    // Badan perekam digambar tanpa pinggang: tunduknya berhenti sebelum bukaan celananya (0,84 m dari telapak, 0,2 m dari sumbu) masuk tepi bawah.
    const hadap = kam.potong ? a + L.yaw : yaw, bawah = berbaris || turun ? KAKI_MIN + (turun ? POJOK - 1.2 * duduk : 0) - Math.atan2(lensa[1] - P0[1] - 0.84, (lensa[0] - P0[0]) * Math.sin(hadap) + (lensa[2] - P0[2]) * Math.cos(hadap) + 0.2) : -9;
    L.angguk = Math.max(L.angguk, bawah);
    if (kam.potong) { yaw = a + L.yaw; angguk = L.angguk; dYaw = dAngguk = 0; }
    const w = turun ? 3 : 1.45, cepat = turun ? 0.63 : berbaris ? 1.3 : 0.9, ey = bungkus(a + L.yaw - yaw), ea = L.angguk - angguk;
    dYaw += (w * w * jepit(ey, -cepat, cepat) - 2 * w * dYaw) * dt; dAngguk += (w * w * ea - 2 * w * dAngguk) * dt;
    yaw = bungkus(yaw + dYaw * dt); angguk = Math.max(angguk + dAngguk * dt, bawah);
    guling += (0 - guling) * meluruh(dt, 0.6);
    fov += (atur.fov - 5 - fov) * meluruh(dt, 0.8);
    salinPos(lensa);
    tembok = berbaris && tertutup(lensa, k.com) ? tembok + dt : 0;
    ayun(dt, duduk > 0.5 || kabin ? 0 : 0.5); tendang(dt, 0);
    pasang(yaw, angguk, guling, bergoyang);
  }
  // Arahkan pandangan perekam di lift: 'teman', 'depan', 'bawah', 'belakang', 'jendela' (gondola).
  function tengok(apa) {
    lihatLift.apa = apa; lihatLift.undi = acak();
    lihatLift.jeda = apa === 'teman' ? 4 + 3 * acak() : 2.5 + 3.5 * acak();
  }
  // Turun dari lift: perekam meluncur lagi dari tempatnya berdiri, gambar tidak terpotong.
  function sambung(k) {
    const [x, , z] = r.pos, dx = k.pos[0] - x, dz = k.pos[2] - z, d = Math.hypot(dx, dz);
    if (d > 25) { siap = false; return; }
    susunJalur(x, z, k);
    sP = 0; geser = 0; hilang = 0; gLalu = r.g; lengan.fill(0);
    for (let i = 0; i < 3; i++) { tangan[i] += lihatLift.geser[i]; halusPemain[i] = k.com[i]; lajuPemain[i] = k.kec[i]; }
    tunduk = false; letakY = letakMauY = 4 * RAD; // lensa yang sedang menunduk saat antre tidak lanjut menunduk sesudah turun
    // Bidikannya diteruskan dari arah lensa sekarang, bukan disentak ke letak baru.
    letakX = 0; bidikan(k); letakX = jepit(bungkus(yaw - mauYaw), -0.5, 0.5); bidikan(k);
    siap = true;
  }

  function modePertama(dt, k) {
    kam.suasana = 'pertama';
    kam.jarakPemain = 0;
    const q = k.badan, atas = q ? [2 * (q[0] * q[1] - q[3] * q[2]), 1 - 2 * (q[0] * q[0] + q[2] * q[2]), 2 * (q[1] * q[2] + q[3] * q[0])] : [0, 1, 0];
    const h = 0.66 - 0.2 * k.tekuk, f = kam.potong ? 1 : meluruh(dt, 0.045), a = k.arah;
    for (let i = 0; i < 3; i++) {
      tangan[i] += k.kec[i] * dt * (1 - f);
      tangan[i] += (k.com[i] + atas[i] * h + (i === 0 ? -Math.sin(a) : i === 2 ? -Math.cos(a) : 0) * 0.14 - tangan[i]) * f;
    }
    const arah = k.laju > 1.5 && !k.diUdara ? k.arah + bungkus(k.arahLaju - k.arah) * 0.6 : k.arah;
    const turun = k.laju > 1 ? Math.atan2(k.kec[1], Math.hypot(k.kec[0], k.kec[2]) + 0.5) : 0;
    const fy = kam.potong ? 1 : meluruh(dt, 0.12);
    yaw = bungkus(yaw + bungkus(arah - yaw) * fy);
    angguk += (turun * 0.75 - 0.10 - angguk) * fy;
    guling += (-0.38 * (k.condong ?? 0) - guling) * (kam.potong ? 1 : meluruh(dt, 0.12));
    fov += (atur.fov + 4 - fov) * (kam.potong ? 1 : meluruh(dt, 0.5));
    jagaMedan(tangan, 0.35);
    salinPos(tangan);
    ayun(dt, 0); tendang(dt, 0);
    pasang(yaw, angguk, guling, halus(2, 16, k.laju) * 0.7);
  }

  function modeBebas(dt, o) {
    kam.suasana = 'bebas';
    const b = o.bebas ?? {}, laju = 7 * dt, y = yaw + manualX, a = angguk + manualY;
    const f = [-Math.sin(y) * Math.cos(a), Math.sin(a), -Math.cos(y) * Math.cos(a)], s = [Math.cos(y), 0, -Math.sin(y)];
    for (let i = 0; i < 3; i++) tangan[i] += (f[i] * (b.maju ?? 0) + s[i] * (b.samping ?? 0) + (i === 1 ? b.naik ?? 0 : 0)) * laju;
    jagaMedan(tangan, 0.3);
    salinPos(tangan);
    arahkan(y, jepit(a, -1.5, 1.5), 0);
  }
  function salinPos(p) { kam.pos[0] = p[0]; kam.pos[1] = p[1]; kam.pos[2] = p[2]; }

  function langkah(dt, k, o = {}) {
    kam.potong = false;
    const m = o.mode ?? 'ikut', teman = o.teman ?? null, dibawa = !!k.menumpang && ['kursi', 'gondola', 'tarik', 'diam'].includes(k.menumpang.jenis);
    // Perekam yang turun lebih dahulu menunggu pemain di mode ikut, bukan kembali ke kursi.
    denganTeman = !!teman || (denganTeman && dibawa);
    const lift = !!teman || (dibawa && !denganTeman && k.menumpang.jenis !== 'diam');
    if (!(dt > 0)) {
      if (!siap) taruh(k);
      if (m === 'ikut' && !lift) { salinPos(tangan); pasang(yaw, angguk, guling, 0); }
      return kam;
    }
    dt = Math.min(dt, 0.1);
    waktu += o.dtNyata || dt; // goyangan tangan tak ikut dipercepat
    if (m !== mode) {
      if (m !== 'bebas') { manualX = manualY = 0; if (m === 'ikut') siap = false; else kam.potong = true; }
      else for (let i = 0; i < 3; i++) tangan[i] = kam.pos[i]; // di lift lensanya diulurkan dari tangan
      mode = m;
    }
    lihatSendiri(dt, o);
    sekitar = o.orang ?? []; kabinKini = teman?.mode === 'berdiri' ? o.kabin ?? null : null; naikKabin = !!kabinKini && teman.fase === 'naik'; dariKursi = !teman ? dariKursi * (1 - meluruh(dt, 0.3)) : +(teman.fase === 'luncur' && (dariKursi > 0 || teman.duduk > 0));
    if (tumpangan && (!lift || m !== 'ikut')) {
      // Dimajukan 1/240 detik: sesudah ditaruh, ski baru bergerak di langkah dalam yang kedua (fisika/ski.js).
      const v = Math.min(r.laju, 3), { pos, arah } = tumpangan;
      pos[0] -= Math.sin(arah) * v / 240; pos[2] -= Math.cos(arah) * v / 240;
      ski.turun(v); tumpangan = null; siap = false;
      if (m === 'ikut' && temanLalu) sambung(k);
    }
    temanLalu = !!teman;
    if (m === 'bebas') modeBebas(dt, o);
    else if (m === 'pertama') modePertama(dt, k);
    else if (lift) { modeLift(dt, k, teman, o.turun, o.dtNyata || 1 / 30); siap = true; }
    else {
      catatJalur(k);
      const lompat = Math.hypot(k.pos[0] - (jalur[jalur.length - 1]?.x ?? 0), k.pos[2] - (jalur[jalur.length - 1]?.z ?? 0)) > 6 || jalur.length < 2;
      if (!siap || lompat) taruh(k);
      modeIkut(dt, k, o);
    }
    kam.perekam = m === 'pertama' ? null : r;
    kam.fov = fov;
    const T = kam.tangan;
    // Letak lengan di bayangannya berganti tiap beberapa detik.
    const ft = kam.potong ? 1 : meluruh(dt, 0.4);
    if ((pola.jeda -= dt) < 0) {
      pola.jeda = 1.2 + 3.4 * acakTangan(); pola.n = (pola.n + (acakTangan() < 0.5 ? 1 : 2)) % 3;
      const satu = acakTangan() < 0.65, ka = pola.n === 2 || (pola.n === 1 && satu), ki = pola.n === 2 || (pola.n === 1 && !satu);
      if (ka && !pola.ka) { pola.letakKa = -0.24 + 0.22 * acakTangan(); acakTangan(); } // undian sisanya menjaga urutan acak yang sudah disetujui
      if (ki && !pola.ki) { pola.letakKi = -0.10 + 0.24 * acakTangan(); acakTangan(); acakTangan(); }
      pola.ka = ka; pola.ki = ki;
    }
    T.geser.ka += (pola.letakKa + 0.10 * derau(waktu * 0.25, 43) - T.geser.ka) * ft; T.geser.ki += (pola.letakKi + 0.10 * derau(waktu * 0.25, 45) - T.geser.ki) * ft;
    T.putar.ka[0] = 0.16 * derau(waktu * 0.19, 47); T.putar.ka[1] = 0.20 * derau(waktu * 0.26, 48); T.putar.ki[0] = 0.16 * derau(waktu * 0.22, 49); T.putar.ki[1] = 0.20 * derau(waktu * 0.24, 50);
    // Kepalan di sisi pemain bergeser ke luar bersamanya.
    qPutar(vA, qBalik(qK, kam.quat), [k.com[0] - kam.pos[0], k.com[1] - kam.pos[1], k.com[2] - kam.pos[2]]);
    if (vA[2] < -0.5) {
      const th = Math.tan(fov * RAD / 2), xP = vA[0] / (-vA[2] * th * 16 / 9), setengah = 0.36 + 0.30 / (-vA[2] * th * 16 / 9);
      T.geser.ka = Math.max(T.geser.ka, Math.min(xP + setengah, 1.05) - 0.66); T.geser.ki = Math.max(T.geser.ki, Math.min(setengah - xP, 1.05) - 0.66);
    }
    T.tepi = m === 'bebas' || (m === 'ikut' && !lift); // mode foto berangkat dari lensa yang sama: lengannya tidak boleh terangkat ke bingkai, juga di lift
    T.t = waktu; T.ada = m === 'ikut' && lift ? 1 - lihatLift.duduk : 0;
    return kam;
  }
  // Memasang hasil ke PerspectiveCamera three.
  function terapkan(kamera) {
    kamera.position.fromArray(kam.pos);
    kamera.quaternion.fromArray(kam.quat);
    if (Math.abs(kamera.fov - fov) > 0.01) { kamera.fov = fov; kamera.updateProjectionMatrix(); }
    kamera.updateMatrixWorld();
  }
  return kam;
}
