// Pembalap AI: mengikuti garis balap dengan fisika ski yang sama dengan pemain. Yang membedakan hanya kemahiran,
// seberapa dekat ke batas cengkeram ia berani, ketepatan garis, dan kesalahan; lajunya tak pernah disesuaikan dengan pemain.
import { buatSki } from '../fisika/ski.js';
import { jepit, bungkus, derau, buatAcak } from '../fisika/mat.js';
import { masukanBaru, kosongkan } from '../npc/kejar.js';

const TELAT = 0.42; // s dari niat sampai lintasan berbelok (condong dulu)

// sifat = {kemahiran, berani 0.6..1, teliti 0..1, salah = peluang salah per detik, reaksi s, benih}
const SIFAT = { kemahiran: 0.93, berani: 0.9, teliti: 0.8, salah: 0, reaksi: 0.2, benih: 1 };

export function buatLawan({ medan, lintasan, sifat, tempat }) {
  const T = { ...SIFAT, ...sifat };
  const ski = buatSki({ medan, tubuh: { kemahiran: T.kemahiran, agresif: 0.9, pemaaf: 0.8, benih: T.benih, massa: T.massa ?? 84 } });
  const t = tempat ?? lintasan.start;
  ski.taruh(t.x, t.z, t.arah, 0);
  const o = buatPengemudi({ lintasan, sifat, ski }), kemudi = o.langkah;
  return Object.assign(o, {
    // Menahan diri di gerbang start.
    tahan(dt) { kosongkan(o.masukan); o.masukan.rem = 1; ski.langkah(dt, o.masukan); return o.keadaan; },
    langkah(dt, lain) { ski.langkah(dt, kemudi(dt, lain)); return o.keadaan; },
  });
}

// Pengemudi untuk ski mana pun; dibuat sesudah skinya ditaruh di start. langkah(dt, lain) mengembalikan masukan, skinya dilangkahkan pemanggil.
export function buatPengemudi({ lintasan, sifat, ski }) {
  const T = { ...SIFAT, ...sifat };
  const g = lintasan.garis, acak = buatAcak(T.benih * 31 + 7), cepat = lintasan.jenis === 'cepat';
  const k = ski.keadaan, m = masukanBaru(), orang = []; // orang: maju, samping tiap orang di sekitar
  // Laju tertinggi tiap meter dari percepatan samping yang berani dipakai, lalu dirambatkan mundur:
  // di antara gerbang mengerem sedikit demi sedikit, karena ski yang diseret keras tak bisa berbelok.
  const batas = new Float64Array(g.n), aSamping = 9.81 * (0.38 + 0.6 * T.kemahiran + 0.12) * T.berani * (cepat ? 1 : lintasan.jenis === 'slalom' ? 0.65 : 0.9);
  for (let i = g.n - 1; i >= 0; i--) {
    const v = Math.sqrt(aSamping / Math.max(1e-3, Math.abs(g.lengkung[i])));
    batas[i] = Math.min(v, i < g.n - 1 ? Math.sqrt(batas[i + 1] ** 2 + 2 * (cepat ? 2.6 : 1)) : v, 40);
  }
  const o = {
    ski, keadaan: k, masukan: m, sifat: T, i: 0, lat: 0, s: 0, waktu: 0, geser: 0, geserMau: 0, salah: 0, selesai: false,
    langkah,
  };
  function letak(x, z) {
    let d = Infinity, lat = 0;
    for (let i = Math.max(0, o.i - 6), n = Math.min(g.n - 2, o.i + 40); i <= n; i++) {
      const ex = x - g.x[i], ez = z - g.z[i], e = ex * ex + ez * ez;
      if (e < d) { d = e; o.i = i; lat = ex * Math.cos(g.arah[i]) - ez * Math.sin(g.arah[i]); }
    }
    return (o.lat = lat);
  }

  function langkah(dt, lain = []) {
    o.waktu += dt;
    kosongkan(m);
    letak(k.com[0], k.com[2]);
    o.s = o.i;
    if (o.waktu < T.reaksi) { m.rem = 1; return m; }
    const v = k.laju;
    if (!k.jatuh && !k.diUdara) {
      if (o.i >= lintasan.panjang + 4) o.selesai = true;
      // Kesalahan: terlambat memulai belokan atau garis melebar sekitar satu detik.
      if (o.salah > 0) o.salah -= dt;
      else if (v > 6 && acak() < T.salah * dt) o.salah = 0.5 + acak() * 0.7;
      const dekat = jepit(o.i + 1, 0, g.n - 1), di = (t) => jepit(Math.round(o.i + v * t), 0, g.n - 1);
      const n = k.normal, r = k.arahLaju, kini = 9.81 * n[1] * (k.S + n[0] * Math.cos(r) - n[2] * Math.sin(r));
      const c = di(o.salah > 0 ? 0.05 : TELAT);
      menyalip(lain, v);
      o.geser += jepit(o.geserMau - o.geser, -2.2 * dt, 2.2 * dt);
      const tujuan = o.geser + (1 - T.teliti) * (cepat ? 1.6 : 0.45) * derau(o.waktu * 0.5, T.benih);
      const psi = -bungkus((v > 1.5 ? k.arahLaju : k.arah) - g.arah[dekat]); // + = menghadap kanan garis
      // Niat baru terasa sesudah badan condong, jadi yang dikoreksi adalah letak dan arah yang diperkirakan saat itu.
      const psiNanti = psi + (kini / Math.max(3, v) - v * g.lengkung[dekat]) * TELAT;
      const e = o.lat - tujuan + v * Math.sin(psi + 0.5 * (psiNanti - psi)) * TELAT;
      const w = cepat ? 1.1 : 1.5, C = (cepat ? 1 : 0.4) * k.aMaks;
      // Koreksi dibatasi: niat penuh ke dua sisi berganti-ganti lebih cepat daripada badan bisa berganti tepi.
      const a = v * v * g.lengkung[c] + jepit(-w * w * e - 1.8 * w * v * Math.sin(psiNanti), -C, C);
      m.belok = v < 2.5 ? jepit(-(psi + jepit(e * 0.05, -0.4, 0.4)) * 1.6, -1, 1) : jepit(a / Math.max(1.5, k.aMaks), -1, 1);
      const lebih = v - batas[Math.min(g.n - 1, Math.round(o.i + v * 0.25))];
      if (o.selesai) { m.rem = 0.85; m.belok = jepit(m.belok + 0.35, -1, 1); } else {
        // Di antara gerbang remnya ditunggu sampai badan condong ke belokan itu; mengerem selagi berganti tepi memperlambat condongnya.
        if (lebih > 0.4) m.rem = jepit(lebih * 0.22, 0.08, cepat ? 0.7 : 0.45) * (cepat ? 1 : jepit(0.2 + 2 * k.S * Math.sign(m.belok), 0, 1));
        else if (Math.abs(m.belok) < 0.45) m.tekuk = jepit(-lebih * 0.4, 0, 1) * (cepat ? 0.1 + 0.9 * T.berani : 0.6);
        if (v < 6 && Math.abs(psi) < 0.5) { m.dorong = 1; m.tekuk = 0; }
      }
      if (o.rapat) m.rem = Math.max(m.rem, 0.35);
    }
    return m;
  }
  // Adu cepat: tempat di samping garis dipilih supaya tak ada yang bersinggungan. Kembali ke garis hanya bila lapang,
  // yang lambat di depan dilewati di sisi yang kosong, dan orang di sebelah tidak dipotong.
  function menyalip(lain, v) {
    o.rapat = false;
    if (!cepat || o.waktu < 2) return;
    const fx = -Math.sin(g.arah[o.i]), fz = -Math.cos(g.arah[o.i]), jauh = 6 + v * 0.7;
    orang.length = 0;
    for (const b of lain) {
      if (b === k) continue;
      const dx = b.pos[0] - k.pos[0], dz = b.pos[2] - k.pos[2], maju = dx * fx + dz * fz, samping = -dx * fz + dz * fx;
      if (maju < -6 || maju > jauh || Math.abs(samping) > 9 || (maju > 6 && b.laju > v + 0.5)) continue;
      orang.push(maju, samping);
      if (maju > 0 && maju < 4 && Math.abs(samping) < 1.3 && b.laju < v + 0.5) o.rapat = true;
    }
    let nilai = Infinity, baik = o.geserMau;
    for (let i = -8; i <= 8; i++) {
      const c = i * 0.7;
      let n = 0.12 * Math.abs(c) + 0.1 * Math.abs(c - o.geserMau);
      for (let j = 0; j < orang.length; j += 2) {
        const maju = orang[j], s = orang[j + 1], sebelah = Math.abs(maju) < 6, ke = c - o.lat;
        n += Math.max(0, 2.6 - Math.abs(s - ke)) * (sebelah ? 1.5 : 1 - maju / (jauh + 4));
        if (sebelah && s * ke > 0 && Math.abs(ke) > Math.abs(s)) n += 4;
      }
      if (n < nilai) { nilai = n; baik = c; }
    }
    o.geserMau = baik;
  }
  o.geser = o.geserMau = letak(k.pos[0], k.pos[2]);
  return o;
}
