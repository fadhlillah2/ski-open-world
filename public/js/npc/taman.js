// Mengendalikan pemain ski fisika melewati deret kicker dan rel: laju dijaga ke laju rancangan fitur, "pop" di bibir,
// putaran dan grab dipilih menurut lama di udara. Pendaratannya tetap urusan fisika, jadi bisa gagal.
import { jepit } from '../fisika/mat.js';
import { kejar } from './kejar.js';
import { titik } from './rute.js';

const GRAB = ['mute', 'safety', 'japan', 'tail', 'nose'];
const P = {};

export function buatAksiTaman(tubuh, acak) {
  let rencana = null, lepas = 0;
  return {
    // Benar bila deret taman sedang dekat dan masukan m sudah diisi. s = letak di rute r.
    langkah(m, k, r, s, dt) {
      if (k.diUdara) {
        const u = k.udara;
        if (lepas === 0) {
          // Rencana dibuat sekali saat lepas landas, dari lama melayang yang diperkirakan.
          const T = u.sisa, berani = tubuh.kemahiran * (0.6 + 0.6 * tubuh.agresif) * (0.7 + 0.6 * acak());
          const laju = 2 * Math.PI * (0.6 + 0.4 * tubuh.kemahiran);
          let putar = 0;
          for (const n of [1, 2, 3]) { const perlu = (n * Math.PI) / Math.max(0.25, T - 0.12) / laju; if (perlu < 0.95 && berani > 0.35 + 0.17 * n) putar = perlu * 0.92; }
          rencana = { putar: putar * (acak() < 0.6 ? -1 : 1), sudut: Math.round(putar && (putar / 0.92 * laju * (T - 0.12)) / Math.PI) * Math.PI, grab: T > 0.65 && berani > 0.5 ? GRAB[Math.floor(acak() * GRAB.length)] : null };
        }
        lepas += dt;
        m.putar = rencana && lepas < 0.2 ? rencana.putar : rencana && Math.abs(u.putar) < rencana.sudut - 0.5 ? rencana.putar * 0.5 : 0;
        m.grab = rencana?.grab && lepas > 0.18 && u.sisa > 0.32 ? rencana.grab : null;
        return true;
      }
      lepas = 0;
      if (k.menumpang) return true; // di atas rel: badan dijaga lurus
      const f = r.fitur.find((x) => x.s > s - 0.5 && x.s < s + 60);
      if (!f) return false;
      const jauh = f.s - s, kicker = f.o.jenis === 'kicker';
      const v = kicker ? f.o.kecepatan * 1.05 : jepit(k.laju, 5.5, 8.5);
      titik(r, s + jepit(k.laju * 0.8, 5, Math.max(5, jauh + 6)), 0, P);
      kejar(m, k, P.x, P.z, jauh > 25 ? v * 1.05 : v, { remMaks: jauh < 9 ? 0 : 0.6, jongkok: jauh > 6 ? 1 : 0 });
      if (kicker && jauh < k.laju * 0.3) m.lompat = true;
      return true;
    },
  };
}
