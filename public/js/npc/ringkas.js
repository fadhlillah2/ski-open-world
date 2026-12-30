// Keadaan berbentuk sama dengan keadaan fisika/ski.js, diisi langsung dari lintasan untuk orang yang jauh.
import { jepit, silang, satuan, tambah, qBasis, qArah } from '../fisika/mat.js';

const G = 9.81;
const kaki = () => ({ pos: [0, 0, 0], quat: [0, 0, 0, 1], tepi: 0, beban: 0.5, selip: 0, kontak: true, laju: 0, arah: 0, tenggelam: 0, getar: 0 });

export const keadaanRingkas = () => ({
  pos: [0, 0, 0], com: [0, 0.9, 0], kec: [0, 0, 0], arah: 0, arahLaju: 0, laju: 0, normal: [0, 1, 0], diUdara: false, jatuh: false,
  faseJatuh: null, kemajuanJatuh: 0, lamaJatuh: 0, sisiJatuh: 0, g: 1, condong: 0, lajuCondong: 0, tepi: 0, tekuk: 0.4, tinggiCom: 0.9, simpang: 0,
  mode: 'diam', mundur: false, menumpang: null, badan: [0, 0, 0, 1], siklus: null, bajak: 0, rem: 0, jongkok: 0,
  selip: 0, geser: 0, radius: Infinity, niat: 0, aMaks: 1, S: 0, sisi: 0, waktuBalik: 9, pendek: 0, gundukan: 0, lepasGigit: 0,
  udara: null, tanah: { giling: 1, bubuk: 0, gundukan: 0, es: 0, batu: 0, hutan: 0, arahGiling: 0, jalur: 0 }, massa: 75, waktu: 0, jarak: 0, kejadian: [],
  ski: { ki: kaki(), ka: kaki() }, lompatTekan: 0,
});

const f = [0, 0, -1], r = [1, 0, 0], u = [0, 1, 0], fk = [0, 0, -1], rk = [1, 0, 0], uk = [0, 1, 0], bk = [0, 0, 1];

// d = {x, z, arah, laju, lengkung (+ kanan), bajak, dorong, y? (di udara)}
export function isiRingkas(k, medan, d, dt) {
  const n = medan.normal(d.x, d.z, k.normal), y = medan.tinggi(d.x, d.z), udara = d.y !== undefined && d.y !== null && d.y > y + 0.05;
  const v = d.laju, S = udara ? 0 : jepit((v * v * d.lengkung) / G, -1.1, 1.1), h = 0.9 - 0.1 * d.bajak;
  const a = Math.min(1, dt * 6), q = k.simpang + ((h * S) / Math.sqrt(1 + S * S) - k.simpang) * a;
  const hn = Math.sqrt(h * h - q * q);
  k.lajuCondong = dt > 0 ? (q - k.simpang) / dt : 0;
  k.simpang = q; k.tinggiCom = hn; k.S = S;
  f[0] = -Math.sin(d.arah); f[1] = 0; f[2] = -Math.cos(d.arah);
  tambah(f, f, n, -(f[0] * n[0] + f[2] * n[2])); satuan(f);
  silang(r, f, n);
  k.pos[0] = d.x; k.pos[1] = udara ? d.y : y; k.pos[2] = d.z;
  for (let c = 0; c < 3; c++) {
    k.com[c] = k.pos[c] + r[c] * q + n[c] * hn;
    k.kec[c] = f[c] * v;
    u[c] = k.com[c] - k.pos[c];
  }
  if (udara) k.kec[1] = d.vy;
  qArah(k.badan, u, f);
  k.arah = k.arahLaju = d.arah; k.laju = v; k.diUdara = udara;
  k.g = udara ? 0 : Math.sqrt(1 + S * S); k.condong = Math.atan2(q, hn);
  k.tepi = Math.atan(q / hn) * 1.15; k.niat = jepit(S, -1, 1); k.aMaks = 7;
  k.radius = Math.abs(d.lengkung) > 1e-3 ? 1 / Math.abs(d.lengkung) : Infinity;
  k.sisi = Math.abs(S) > 0.05 ? Math.sign(S) : k.sisi;
  k.bajak = d.bajak; k.tekuk = jepit(0.25 + 0.3 * Math.abs(S), 0, 1);
  k.waktu += dt; k.jarak += v * dt;
  if (d.dorong) {
    k.siklus ??= { jenis: 'skating', fase: 0, kuat: 1 };
    k.siklus.fase = (k.siklus.fase + dt / 1.2) % 1;
  } else k.siklus = null;
  k.udara = udara ? { waktu: d.tUdara, sisa: Math.max(0, d.lamaUdara - d.tUdara), puncak: k.pos[1] - y, putar: 0, salto: 0, grab: null, kemas: 0.3, adaSalto: false } : null;
  k.mode = udara ? 'udara' : k.siklus ? 'skating' : v < 0.35 ? 'diam' : d.bajak > 0.15 ? 'bajak' : 'luncur';
  for (const sg of [-1, 1]) {
    const o = sg < 0 ? k.ski.ki : k.ski.ka, luar = Math.sign(S) === -sg;
    const yaw = d.arah + sg * d.bajak * 0.35, tepi = k.tepi * (1 - 0.5 * d.bajak) - sg * d.bajak * 0.26, st = Math.sin(tepi), ct = Math.cos(tepi);
    const samping = sg * (0.135 + 0.29 * d.bajak), maju = (luar ? -0.5 : 0.5) * 0.25 * Math.abs(q);
    fk[0] = -Math.sin(yaw); fk[1] = 0; fk[2] = -Math.cos(yaw);
    tambah(fk, fk, n, -(fk[0] * n[0] + fk[2] * n[2])); satuan(fk);
    silang(rk, fk, n);
    for (let c = 0; c < 3; c++) {
      uk[c] = n[c] * ct + rk[c] * st;
      o.pos[c] = k.pos[c] + r[c] * samping + f[c] * maju + n[c] * 0.02;
    }
    silang(rk, fk, uk); satuan(rk); silang(bk, rk, uk);
    qBasis(o.quat, rk, uk, bk);
    o.tepi = tepi; o.arah = yaw; o.laju = v; o.kontak = !udara; o.selip = v * Math.sin(d.bajak * 0.35) * sg;
    o.beban = udara ? 0 : k.g * (Math.abs(S) < 0.02 ? 0.5 : luar ? 0.7 : 0.3);
  }
  return k;
}
