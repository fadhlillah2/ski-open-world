// Rekaman putaran terbaik: 5 cuplikan per detik, disimpan sebagai selisih bilangan bulat supaya kecil.
import { bungkus, campur } from '../fisika/mat.js';
import { keadaanRingkas, isiRingkas } from '../npc/ringkas.js';

const JEDA = 0.2; // s
const KUNCI = (id) => `ski.bayangan.${id}`;

export function buatPerekam(medan) {
  const isi = [];
  let ax = 0, az = 0, aa = 0;
  return {
    isi,
    // Dipanggil tiap langkah; k = keadaan pemain. Isi per cuplikan: dx, dz (cm), darah (0,01 rad), tinggi di atas salju (cm).
    // tutup = dua cuplikan sesudah finis diteruskan lurus supaya akhir rekaman tidak terpotong.
    catat(waktu, k, tutup = false) {
      const sampai = waktu / JEDA + (tutup ? 2 : 1e-6);
      while (isi.length / 4 <= sampai) {
        const maju = tutup ? (isi.length / 4) * JEDA - waktu : 0;
        const x = Math.round((k.pos[0] + k.kec[0] * maju) * 100), z = Math.round((k.pos[2] + k.kec[2] * maju) * 100), a = Math.round((k.laju > 1 ? k.arahLaju : k.arah) * 100);
        isi.push(x - ax, z - az, a - aa, k.diUdara ? Math.max(0, Math.round((k.pos[1] - medan.tinggi(k.pos[0], k.pos[2])) * 100)) : 0);
        ax = x; az = z; aa = a;
      }
    },
  };
}

export function simpanRekor(simpan, id, rekor) {
  try { simpan?.setItem(KUNCI(id), JSON.stringify(rekor)); } catch { /* penyimpanan penuh: rekor hanya berlaku di sesi ini */ }
}
const angka = (a) => Array.isArray(a) && a.every(Number.isFinite);
// Rekor dari susunan gerbang yang sudah berubah tidak dipakai.
export function bacaRekor(simpan, id, versi) {
  try {
    const r = JSON.parse(simpan?.getItem(KUNCI(id)) ?? 'null');
    // Perekam menutup dua sampai tiga cuplikan sesudah finis; panjang lain berarti isinya rusak.
    return r?.versi === versi && r.waktu > 0 && angka([r.waktu]) && angka(r.pos) && angka(r.isi) && r.isi.length % 4 === 0 && Math.abs(r.isi.length / 4 - r.waktu / JEDA - 2.5) < 1 ? r : null;
  } catch { return null; }
}

// Pemutar rekaman: keadaannya berbentuk sama dengan keadaan fisika sehingga bisa digambar seperti orang lain.
export function buatBayangan(medan, rekor) {
  const n = rekor.isi.length / 4, X = [], Z = [], A = [], Y = [];
  for (let i = 0, x = 0, z = 0, a = 0; i < n; i++) {
    x += rekor.isi[i * 4]; z += rekor.isi[i * 4 + 1]; a += rekor.isi[i * 4 + 2];
    X.push(x / 100); Z.push(z / 100); A.push(a / 100); Y.push(rekor.isi[i * 4 + 3] / 100);
  }
  const keadaan = keadaanRingkas(), d = { x: 0, z: 0, arah: 0, laju: 0, lengkung: 0, bajak: 0, dorong: false, y: null, vy: 0, tUdara: 0, lamaUdara: 1 };
  const di = (a, i) => a[Math.max(0, Math.min(n - 1, i))];
  // Hermite antarcuplikan supaya geraknya mulus.
  const kurva = (a, i, t) => { const p = di(a, i), q = di(a, i + 1), u = (q - di(a, i - 1)) / 2, v = (di(a, i + 2) - p) / 2, t2 = t * t, t3 = t2 * t; return p * (2 * t3 - 3 * t2 + 1) + u * (t3 - 2 * t2 + t) + q * (3 * t2 - 2 * t3) + v * (t3 - t2); };
  return {
    keadaan, waktu: rekor.waktu,
    langkah(waktu, dt) {
      const u = Math.min(n - 1.001, Math.max(0, waktu / JEDA)), i = Math.floor(u), t = u - i;
      d.x = kurva(X, i, t); d.z = kurva(Z, i, t);
      d.laju = Math.hypot(kurva(X, i, Math.min(1, t + 0.1)) - kurva(X, i, t - 0.1), kurva(Z, i, Math.min(1, t + 0.1)) - kurva(Z, i, t - 0.1)) / ((Math.min(1, t + 0.1) - t + 0.1) * JEDA);
      const a0 = A[i], a1 = di(A, i + 1), putar = bungkus(a1 - a0);
      d.arah = bungkus(a0 + putar * t);
      const belok = campur(bungkus(a0 - di(A, i - 1)), bungkus(di(A, i + 2) - a1), t) * 0.5 + putar * 0.5;
      d.lengkung = -belok / JEDA / Math.max(2, d.laju);
      const h = campur(Y[i], di(Y, i + 1), t);
      d.y = h > 0.08 ? medan.tinggi(d.x, d.z) + h : null; d.vy = (di(Y, i + 1) - Y[i]) / JEDA;
      d.tUdara = d.y === null ? 0 : d.tUdara + dt;
      return isiRingkas(keadaan, medan, d, dt);
    },
  };
}
