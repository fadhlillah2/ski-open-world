// Mengarahkan pemain ski fisika ke satu titik: percepatan samping yang dibutuhkan busur ke titik itu
// dibagi percepatan samping yang sanggup dibuat ski saat ini (keadaan.aMaks). Dipakai pengikut dan pembalap.
import { jepit, bungkus } from '../fisika/mat.js';

export const masukanBaru = () => ({ belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null });
export function kosongkan(m) {
  m.belok = 0; m.tekuk = 0; m.rem = 0; m.dorong = 0; m.lompat = false; m.putar = 0; m.salto = 0; m.grab = null;
  return m;
}

export function kejar(m, k, x, z, lajuMau, { remMaks = 0.8, jongkok = 0 } = {}) {
  const dx = x - k.pos[0], dz = z - k.pos[2], d = Math.hypot(dx, dz), v = k.laju;
  const e = bungkus(Math.atan2(-dx, -dz) - (v > 1.5 && !k.mundur ? k.arahLaju : k.arah)); // + = titik di kiri
  const s = Math.sin(jepit(e, -1.57, 1.57));
  const pelan = -e * 1.6;
  const cepat = -2 * v * v * s / (Math.max(d, 2) * Math.max(1.5, k.aMaks));
  const w = jepit((v - 1.5) / 2, 0, 1);
  m.belok = jepit(pelan * (1 - w) + cepat * w, -1, 1);
  const lebih = v - lajuMau;
  m.rem = lebih > 0.3 ? jepit(lebih * 0.28, 0.06, remMaks) : 0;
  m.tekuk = lebih < -1.5 ? jepit(-lebih / 4, 0, 1) * jongkok : 0;
  m.dorong = lebih < -0.4 && v < 5 && Math.abs(e) < 0.7 && k.normal[1] > 0.985 ? jepit(-lebih, 0.4, 1) : 0;
  return m;
}

// Berhenti melintang lereng menghadap h.sisi (+1 kanan, -1 kiri arah turun; h.putar = simpangannya) lalu berdiri diam.
// h.arah = arah berdirinya: mengikuti lereng selama masih meluncur; di tempat datar ditetapkan sekali, jadi ia tidak berputar terus.
export function berhentiMelintang(m, k, h) {
  const miring = Math.hypot(k.normal[0], k.normal[2]) >= 0.05;
  m.rem = 1; m.dorong = 0; m.tekuk = 0;
  if (k.laju > 5) { m.belok = 0.4 * h.sisi; return m; }
  if (miring ? h.arah === undefined || k.laju > 0.3 : !h.datar) {
    h.arah = miring ? Math.atan2(-k.normal[0], -k.normal[2]) - h.sisi * 1.45 + (h.putar ?? 0) : k.laju < 0.3 ? k.arah : k.arah - h.sisi * 1.2;
    h.datar = !miring;
  }
  const e = bungkus(h.arah - k.arah);
  m.belok = miring ? jepit(-e * 1.5, -1, 1) : jepit(-e, -0.4, 0.4);
  if (miring && Math.abs(e) > 0.25) m.rem = k.laju < 1 ? 0 : 0.6;
  return m;
}
