// Badan yang menyenggol tiang atau panel gerbang: satu rumus untuk bunyinya (balap.js) dan rebahnya (render/properti.js).
import { jepit } from '../fisika/mat.js';

export const LEBAR_KAIN = 0.75; // m, kain gerbang raksasa di antara dua tiangnya
const JARI = 0.3; // m, setengah lebar badan
const TEPI = 0.3; // kekuatan senggolan yang hanya kena kain, terhadap tiang yang tertabrak penuh

// Badan bergerak dari (x0,z0) ke (x1,z1) terhadap gerbang di p yang membentang searah `arah` sejauh `lebar` m ke tiap sisi (0: tiang tunggal).
// 1: kena titik tengahnya; TEPI: hanya kena kainnya; 0: tidak kena.
export function kenaGerbang(p, arah, lebar, x0, z0, x1, z1) {
  const ex = x1 - x0, ez = z1 - z0, e2 = ex * ex + ez * ez || 1e-9, t = ((p.x - x0) * ex + (p.z - z0) * ez) / e2;
  const jauh = (s) => Math.hypot(p.x - x0 - ex * s, p.z - z0 - ez * s);
  if (jauh(jepit(t, 0, 1)) <= JARI) return 1;
  if (!lebar || jauh(Math.max(t, 0)) <= JARI) return 0; // sedang menuju titik tengahnya: tunggu tabrakan penuhnya
  // Jarak lintasan ke ruas kain, di kerangka panel: u menyusuri kain, v tegak lurus.
  const c = Math.cos(arah), s = Math.sin(arah), u0 = (x0 - p.x) * c - (z0 - p.z) * s, v0 = (x0 - p.x) * s + (z0 - p.z) * c, du = ex * c - ez * s, dv = ex * s + ez * c;
  const titik = (u, v) => Math.hypot(Math.max(0, Math.abs(u) - lebar), v);
  const ujung = (e) => { const q = jepit(((e - u0) * du - v0 * dv) / e2, 0, 1); return Math.hypot(u0 + du * q - e, v0 + dv * q); };
  const tembus = v0 * (v0 + dv) < 0 && Math.abs(u0 - (du * v0) / dv) <= lebar;
  return tembus || Math.min(titik(u0, v0), titik(u0 + du, v0 + dv), ujung(lebar), ujung(-lebar)) <= JARI ? TEPI : 0;
}
