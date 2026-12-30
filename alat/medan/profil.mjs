// Profil memanjang dan melintang tiap jalur dari medan.js. Pakai: node alat/medan/profil.mjs [keluaran.json]
import { writeFile } from 'node:fs/promises';
import { muatMedan } from '../../public/js/dunia/medan.js';

const medan = await muatMedan(), persen = (v) => +(v * 100).toFixed(1), kuantil = (a, q) => [...a].sort((x, y) => x - y)[Math.floor(q * (a.length - 1))];
const LANGKAH = 5, semua = [], tabel = {};
for (const j of medan.jalur) {
  const g = j.garis, s = [0];
  for (let i = 1; i < g.length; i++) s.push(s[i - 1] + Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]));
  const n = Math.floor(s.at(-1) / LANGKAH), titik = [];
  for (let i = 0, k = 0; i <= n; i++) {
    const d = i * LANGKAH;
    while (k < s.length - 2 && s[k + 1] < d) k++;
    const t = (d - s[k]) / (s[k + 1] - s[k]), L = s[k + 1] - s[k], ex = (g[k + 1][0] - g[k][0]) / L, ez = (g[k + 1][1] - g[k][1]) / L;
    const x = g[k][0] + ex * t * L, z = g[k][1] + ez * t * L, lebar = Array.isArray(j.lebar) ? j.lebar[k] : j.lebar;
    titik.push({ s: d, x, z, ex, ez, lebar, y: medan.tinggi(x, z) });
  }
  const memanjang = [], lintang = [], tepi = [], irisan = [];
  let terendah = Infinity, naik = 0;
  titik.forEach((p, i) => {
    if (i) { const m = (titik[i - 1].y - p.y) / LANGKAH; memanjang.push(m); }
    terendah = Math.min(terendah, p.y); naik = Math.max(naik, p.y - terendah);
    const h = (u) => medan.tinggi(p.x - p.ez * u, p.z + p.ex * u), w = p.lebar / 2 - 2;
    lintang.push(Math.abs(h(w) - h(-w)) / (2 * w));
    tepi.push(Math.max(...[-1, 1].map((k) => Math.abs(h(k * (w + 12)) - h(k * (w + 4))) / 8)));
    if (i % 4 === 0) irisan.push({ s: p.s, w: p.lebar / 2, h: Array.from({ length: 41 }, (_, q) => +(h((q - 20) * 2) - p.y).toFixed(2)) });
  });
  tabel[j.nama] = { panjang: j.panjang, turun: j.turun, 'rata%': persen(j.turun / j.panjang), 'maks5m%': persen(Math.max(...memanjang)), 'min5m%': persen(Math.min(...memanjang)), 'naik m': +naik.toFixed(2),
    'lintang med%': persen(kuantil(lintang, 0.5)), 'lintang p95%': persen(kuantil(lintang, 0.95)), 'lintang maks%': persen(Math.max(...lintang)), 'luar tepi p95%': persen(kuantil(tepi, 0.95)), lebar: `${Math.min(...titik.map((p) => p.lebar)).toFixed(0)}-${Math.max(...titik.map((p) => p.lebar)).toFixed(0)}` };
  semua.push({ nama: j.nama, tingkat: j.tingkat, y: titik.map((p) => +(p.y + medan.elevasiDasar).toFixed(2)), irisan });
}
console.table(tabel);
if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify({ langkah: LANGKAH, jalur: semua }));
