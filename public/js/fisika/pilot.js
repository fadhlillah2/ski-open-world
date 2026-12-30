// Pengendali yang menuruni garis jalur seperti orang: menahan satu belokan sampai arahnya cukup
// memotong lereng, lalu berpindah ke belokan berikutnya. Kelajuan diatur lewat seberapa tuntas
// belokannya, bukan dengan mengerem terus.
import { jepit, halus, campur, bungkus, buatAcak } from './mat.js';

// lebar: satu angka, atau daftar lebar per titik garis. medan (opsional) dipakai untuk memilih lorong yang bebas batu.
export function buatPilot({ garis, lebar = 24, gaya = {}, medan = null }) {
  const g = {
    kemahiran: 0.8, kecepatan: 12, ritme: 0.5, jenis: 'campur', variasi: 0.5, benih: 1, lepas: false, ...gaya, // lepas = belokan dilepas sesudah 0,9-1,55 detik, kecuali di pinggir jalur
  };
  const acak = buatAcak(g.benih * 7919 + 13), acakTegas = buatAcak(g.benih * 104729 + 5);
  const n = garis.length;
  const kumulatif = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    kumulatif[i] = kumulatif[i - 1] + Math.hypot(garis[i][0] - garis[i - 1][0], garis[i][1] - garis[i - 1][1]);
  }
  const total = kumulatif[n - 1];
  const masukan = { belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null };
  const p = {
    masukan, kemajuan: 0, total, selesai: false, simpang: 0, samping: 0, separuh: Infinity, geserJalur: 0, berhenti: false,
    kecepatan: g.kecepatan, lurus: false, tekuk: 0,
  };
  const suka = (acak() < 0.5 ? -1 : 1) * (0.5 + 0.5 * acak()); // tiap orang punya sisi yang lebih mantap
  let lereng = 0.2;
  let ruas = 0, sisi = acak() < 0.5 ? -1 : 1, lamaBelok = 0, sudut = 0.7, kuat = 0.8, jeda = 0, tempo = 0.8, tegas = 1, ringan = 0.5, lamaMaks = 1.55, lambat = false, pendek = g.jenis === 'pendek', sedang = g.jenis === 'sedang';
  let sisaSeri = 0, landai = 0, b = 0, macet = 0, terjebak = 0, titikMaju = 0, lorong = 0, lebarLorong = Infinity, jedaLihat = 0, jedaTurun = 0, turun = 0, curam = 0, gdDepan = 0, terjal = 0;

  function cariKemajuan(x, z) {
    let terbaik = Infinity, sT = p.kemajuan, sm = 0, iT = ruas;
    const awal = Math.max(0, ruas - 2), akhir = Math.min(n - 1, ruas + 12);
    for (let i = awal; i < akhir; i++) {
      const ax = garis[i][0], az = garis[i][1], dx = garis[i + 1][0] - ax, dz = garis[i + 1][1] - az;
      const l2 = dx * dx + dz * dz || 1e-9;
      const t = jepit(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
      const ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez;
      if (d < terbaik) {
        terbaik = d; iT = i;
        const l = Math.sqrt(l2);
        sT = kumulatif[i] + l * t;
        sm = (ex * -dz + ez * dx) / l;
      }
    }
    ruas = iT;
    p.kemajuan = sT;
    p.simpang = sm;
  }
  function arahDi(sj) {
    let i = ruas;
    while (i < n - 2 && kumulatif[i + 1] < sj) i++;
    return Math.atan2(-(garis[i + 1][0] - garis[i][0]), -(garis[i + 1][1] - garis[i][1]));
  }
  const permukaan = {}, tembok = ((medan && medan.taman) || []).filter((f) => f.jenis === 'quarterpipe'); // dinding yang dihindari seperti batu
  function titikDi(sj, e) {
    let i = ruas;
    while (i < n - 2 && kumulatif[i + 1] < sj) i++;
    const dx = garis[i + 1][0] - garis[i][0], dz = garis[i + 1][1] - garis[i][1], l = Math.hypot(dx, dz) || 1, t = (sj - kumulatif[i]) / l;
    const x = garis[i][0] + dx * t - dz / l * e, z = garis[i][1] + dz * t + dx / l * e;
    medan.permukaan(x, z, permukaan);
    if (tembok.some((f) => Math.hypot(x - f.x, z - f.z) < f.lebar / 2 + 2)) permukaan.batu = 1;
    return medan.tinggi(x, z);
  }
  const batuDi = (sj, e) => (titikDi(sj, e), permukaan.batu || 0);
  // Lorong bebas batu yang paling dekat dan paling lebar di depan, sebagai geseran dari garis.
  function cariLorong(v, setengah) {
    const N = 11, langkah = 2 * setengah / (N - 1), jauh = 8 + v * 1.8;
    let mulai = -1, terbaik = Infinity;
    lorong = 0; lebarLorong = Infinity;
    // Gundukan dan muka curam di depan: orang melambat sebelum masuk, bukan di tengahnya.
    gdDepan = terjal = 0;
    let atas = titikDi(p.kemajuan, 0);
    for (let d = 6; d <= jauh + 12; d += 6) {
      const y = titikDi(Math.min(total, p.kemajuan + d), 0);
      gdDepan = Math.max(gdDepan, permukaan.gundukan || 0);
      terjal = Math.max(terjal, (atas - y) / 6);
      atas = y;
    }
    for (let j = 0; j <= N; j++) {
      let buntu = j === N;
      for (let d = 3; d <= jauh && !buntu; d += 3) buntu = batuDi(Math.min(total, p.kemajuan + d), -setengah + j * langkah) > 0.25;
      if (!buntu) { if (mulai < 0) mulai = j; continue; }
      if (mulai < 0) continue;
      const a = -setengah + mulai * langkah, b = -setengah + (j - 1) * langkah, dekat = jepit(p.simpang, a, b);
      const nilai = Math.abs(p.simpang - dekat) - 0.4 * (b - a);
      if (nilai < terbaik) { terbaik = nilai; lorong = (a + b) / 2; lebarLorong = Math.max(2, (b - a) / 2); }
      mulai = -1;
    }
  }
  // Dari keadaan berhenti: arah (relatif jalur, + = kanan) yang menurun, bebas batu, dan masih maju.
  function cariTurun(pos, arah) {
    let terbaik = Infinity, hasil = 0;
    for (let r = -1.6; r <= 1.61; r += 0.2) {
      const x = -Math.sin(arah - r), z = -Math.cos(arah - r);
      let nilai = 0.5 * Math.abs(r), tinggi = medan.tinggi(pos[0], pos[2]);
      for (let d = 1; d <= 6; d++) {
        const y = medan.tinggi(pos[0] + x * d, pos[2] + z * d);
        nilai += Math.max(0, y - tinggi) * 4 + (y - tinggi) * 0.4;
        tinggi = y;
        if (medan.permukaan) nilai += 2 * (medan.permukaan(pos[0] + x * d, pos[2] + z * d, permukaan), permukaan.batu || 0);
      }
      if (nilai < terbaik) { terbaik = nilai; hasil = r; }
    }
    return hasil || 1e-3;
  }
  function belokanBaru() {
    lamaBelok = 0;
    if (g.jenis === 'campur' && curam > 0.5) { pendek = true; sedang = false; sisaSeri = 3; } else if (g.jenis === 'campur' && --sisaSeri <= 0) {
      // Seri belokan sejenis; di lereng landai pemain santai menghubungkan belokan sedang.
      const r = acak() * campur(1, 0.62, landai);
      const lebarnya = 0.08 + 0.2 * halus(11, 16, g.kecepatan);
      const baru = r < 0.78 - lebarnya ? 'sedang' : r < 1 - lebarnya ? 'pendek' : 'lebar';
      pendek = baru === 'pendek'; sedang = baru === 'sedang';
      sisaSeri = 2 + Math.floor(acak() * 4);
    }
    const v = g.variasi;
    const goyah = (acak() - 0.5) * 2;
    // Rekaman: dalam satu klip belokan terlama 2,4 kali yang tersingkat, dan puncaknya berbeda hampir dua kali.
    const lamaAcak = Math.exp(1.7 * v * (acak() + acak() - 1) * (1 - 0.6 * curam));
    lamaMaks = g.lepas ? jepit(1.3 * Math.sqrt(lamaAcak), 0.9, 1.55) : Infinity; // sesudah ini belokan dilepas, seberapa pun panjang jenisnya
    ringan = jepit(0.15 + acak() * 1.1, 0, 1);
    tegas = -0.3 + 2.6 * acakTegas();
    sudut = (pendek ? 0.3 : 0.58 - 0.17 * ringan) * (1 + 0.3 * v * goyah);
    kuat = campur(pendek ? 0.8 : 0.55, 1, g.ritme) * (1 - 0.36 * v * acak() + 0.06 * sisi * suka);
    tempo = campur(1.15, 0.8, g.ritme) * lamaAcak;
    if (sedang) {
      // Belokan sedang: rata-rata 1,1-1,6 detik, tidak pernah dua kali sama, dengan sisi kesukaan.
      kuat = campur(0.76, 0.86, halus(0.2, 0.36, lereng)) * campur(0.84, 1, halus(9, 12.5, g.kecepatan)) * campur(1.3, 1, halus(0.55, 0.85, g.kemahiran)) * (1 + 0.75 * v * (acak() - 0.5) + 0.12 * sisi * suka);
      sudut = 0.62 * (1 + 0.3 * v * goyah);
      tempo = campur(1.4, 1.15, g.ritme) * lamaAcak * (1 + 0.06 * sisi * suka);
      ringan = 0;
    }
    // Sesekali belokan dilepas dulu: berdiri dan meluncur lurus sebentar.
    jeda = pendek || sedang ? (acak() < 0.36 * v * (1 - curam) ? 0.25 + 0.6 * acak() : 0) : acak() < 0.45 * v + 0.35 * ringan ? 0.12 + acak() * 0.5 * (1.2 - g.ritme) : 0;
  }
  belokanBaru();
  // Kemudi saat berhenti, macet, dan pelan. b bisa lewat dari 1 sesudah belokan penuh, jadi dijepit dulu.
  function kemudiPelan(mau, laju) {
    b = jepit(b, -1, 1);
    masukan.belok = b += (mau - b) * Math.min(1, laju);
  }

  // keadaan = keadaan dari buatSki; mengembalikan masukan untuk ski.langkah.
  p.langkah = (dt, k) => {
    const v = k.laju;
    cariKemajuan(k.pos[0], k.pos[2]);
    const m = masukan;
    m.rem = 0; m.dorong = 0; m.lompat = false; m.tekuk = p.tekuk;
    if (p.kemajuan >= total - 3) p.selesai = true;
    if (p.selesai || p.berhenti) {
      kemudiPelan(0, dt * 8);
      m.rem = 1; m.tekuk = 0;
      return m;
    }
    const arahJalur = arahDi(p.kemajuan + jepit(v * 1.1, 4, 26));
    const separuh = p.separuh = Math.max(3, (typeof lebar === 'number' ? lebar : lebar[ruas]) / 2 - 2);
    if (medan && medan.permukaan && (jedaLihat -= dt) < 0) { jedaLihat = 0.2; cariLorong(v, separuh); }
    const e = p.simpang - (lebarLorong < separuh - 1e-6 ? lorong : p.geserJalur); // + = di kanan garis
    lereng = Math.hypot(k.normal[0], k.normal[2]) / Math.max(0.2, k.normal[1]);
    curam = halus(0.4, 0.75, lereng);
    landai = 1 - halus(0.17, 0.26, lereng);
    // Arah relatif jalur; + = menghadap kanan jalur.
    const rel = -bungkus(k.arahLaju - arahJalur);
    p.samping = v * Math.sin(rel);
    const gd = (k.tanah && k.tanah.gundukan) || 0;
    const lebihLaju = v / Math.max(1, p.kecepatan * (1 - campur(0.3, 0.5, halus(0.35, 0.6, terjal)) * Math.max(gd, gdDepan)) * (1 - 0.35 * halus(0.55, 0.85, terjal)));
    lamaBelok += dt;

    if (v < (k.mundur ? 3 : 1.3)) {
      // Mulai bergerak: luruskan ke jalur, dorong bila landai.
      // Terjebak di cekungan: coba arah keluar yang berbeda bergantian, seperti orang mencari sisi yang landai.
      if (Math.abs(p.kemajuan - titikMaju) > 5) { titikMaju = p.kemajuan; terjebak = 0; }
      terjebak += dt;
      const cari = terjebak > 8 ? 1.5 * Math.sin((terjebak - 8) * 0.45) : 0;
      if (medan && terjebak > 1.5 && (jedaTurun -= dt) < 0) { jedaTurun = 1.5; turun = cariTurun(k.pos, arahJalur - jepit(e * 0.04, -0.4, 0.4)); }
      if (terjebak <= 1.5) turun = 0;
      const relSki = -bungkus(k.arah - arahJalur) - (turun || cari);
      kemudiPelan(jepit(-(relSki + (turun ? 0 : jepit(e * 0.04, -0.4, 0.4))) * 1.1, -1, 1), dt * 6);
      macet += dt;
      m.dorong = Math.abs(relSki) < 0.7 && macet > 1.2 ? 1 : 0;
      return m;
    }
    macet = Math.max(0, macet - dt);
    // Hanya yang benar-benar pelan meluncur lurus atau melangkah; selebihnya belokan tetap dihubungkan.
    const datar = k.normal[1] > 0.9955;
    if (v < Math.min(4, 0.6 * p.kecepatan)) lambat = true;
    else if (v > Math.min(datar ? 6.6 : 4.9, 0.8 * p.kecepatan)) lambat = false;
    // Meluncur mundur sesudah mendarat terbalik: ikuti jalur dulu, badan berputar kembali sendiri.
    if (p.lurus || lambat || k.mundur) {
      const mau = jepit(-e * 0.05, -0.35, 0.35);
      kemudiPelan(jepit((mau - rel) * 1.4, -1, 1), dt * 6);
      if (lambat && datar && !k.mundur) m.dorong = v < 3 ? 1 : 0.8;
      return m;
    }
    const setengah = Math.min(separuh, lebarLorong);
    let batas = sudut * campur(0.45, 1.7, halus(0.55, 1.45, lebihLaju));
    batas = jepit(batas, 0.16, 1.4);
    // Di pinggir jalur belokan ke luar dipersingkat dan belokan ke dalam diperpanjang.
    const keluar = (e + v * Math.sin(rel) * 0.8) * sisi / setengah;
    batas *= 1 - 0.75 * jepit(keluar, -0.7, 1.15);
    const tuntas = sisi * rel > batas - 0.1 || (lamaBelok > lamaMaks && keluar > -0.6)
      || ((pendek || sedang) && lamaBelok > tempo * (1 - 0.45 * jepit(keluar, -1, 1)) * (keluar < -0.55 && sisi * rel < 0.3 ? 9 : 1) * campur(0.85, 1.25, halus(0.7, 1.4, lebihLaju)));
    const lamaMin = pendek ? 0.55 : 0.7;
    const melebar = keluar > 0.95 && sisi * rel > 0.05;
    if ((tuntas && lamaBelok > lamaMin) || (melebar && lamaBelok > 0.35)) {
      if (jeda > 0 && !melebar && lebihLaju < 1.25 && lamaBelok < lamaMaks) jeda -= dt;
      else {
        sisi = -sisi;
        belokanBaru();
      }
    }
    // Carving dalam disimpan untuk laju tinggi di salju giling; selebihnya kebanyakan belokan dibuat ringan.
    const santai = ringan * (1 - 0.8 * halus(12, 18, v) * ((k.tanah && k.tanah.giling) ?? 1));
    let mau = sisi * kuat * (1 - 0.3 * santai);
    // Makin jauh dari garis, belokan ke dalam makin tegas dan belokan ke luar makin ringan.
    mau *= 1 - (keluar < 0 ? 0.6 : 0.3) * jepit(keluar, -1, 1) * halus(0.3, 0.9, Math.abs(keluar));
    // Jauh di pinggir, belokan ke dalam menguat terus supaya tak berlarut-larut.
    if (g.lepas) mau *= 1 + 0.4 * halus(0.5, 1, -keluar) * halus(0.3, 1.2, lamaBelok);
    // Tikungan jalur yang menuntut belokan lebih lama: tepinya dilepas sebentar lalu ditekan lagi.
    if (lamaBelok > lamaMaks) mau *= 0.2 + 0.8 * halus(0.05, 0.3, Math.abs(lamaBelok - lamaMaks - 0.3));
    if (jeda > 0 && tuntas) mau = 0;
    // Kurang laju di mogul: belokan dibuat dangkal supaya ski tetap mengalir, bukan diseret sampai berhenti.
    mau *= 1 - 0.7 * gd * (1 - halus(0.55, 0.95, lebihLaju));
    // Carving makin dalam mengikuti lamanya; belokan ringan dan belokan pemain menengah justru memuncak dini
    // di garis jatuh, lalu mengendur dan pemainnya berdiri lagi.
    const kendur = Math.max(1 - halus(0.5, 0.9, g.kemahiran), santai);
    mau *= campur(0.72 + 0.28 * halus(0.1, pendek ? 0.4 : 0.9, lamaBelok), 1.12, kendur);
    if (sedang) mau *= 0.72 + 0.4 * Math.sin(Math.PI * Math.min(1, 0.15 + 0.8 * lamaBelok / tempo));
    if (sedang) mau *= campur(0.45, 1, halus(4, 7.5, v)) * campur(1, 1.25, halus(1, 1.4, lebihLaju));
    mau *= 1 - 0.75 * kendur * (pendek || sedang ? 0.4 : 1) * halus(-0.35, 1, sisi * rel / batas);
    // Laju tinggi di lereng terjal: tenaga belokannya sudah besar, tepi tak dipaksa sampai rebah.
    mau *= 1 - 0.28 * halus(12, 17, v) * halus(0.3, 0.45, lereng);
    // Pemain mahir di laju sedang (30-40 km/jam) sudah rebah dalam di sebagian besar belokannya, sesekali saja ringan. Lebih pelan
    // dari itu rebah dalam hanya membuang laju.
    mau *= 1 + 0.38 * tegas * halus(0.8, 0.92, g.kemahiran) * halus(6.5, 8.5, v) * (1 - halus(11, 14, v)) * (1 - gd);
    b += (mau - b) * Math.min(1, dt * campur(7, 13, g.kemahiran));
    m.belok = jepit(b, -1, 1);
    // Terlalu laju: ujung belokan diseret, bukan direm lurus.
    const mulaiRem = (pendek ? 1.05 : 1.3) - 0.35 * curam;
    if (lebihLaju > mulaiRem && sisi * rel > (pendek ? -0.08 : 0.3) && lamaBelok > (pendek ? 0.18 : 0.3)) m.rem = jepit((lebihLaju - mulaiRem) * (pendek ? 2 : 1.3), 0.08, pendek ? 0.9 : 0.5);
    // Lereng curam: bila tetap terlalu laju, ski dilintangkan penuh sampai laju kembali terkendali.
    const lepas = 1.7 - 0.45 * curam;
    if (lebihLaju > lepas) { m.rem = Math.max(m.rem, halus(lepas, lepas + 0.4, lebihLaju)); if (m.rem > 0.8) m.belok *= 0.4; }
    return m;
  };
  return p;
}
