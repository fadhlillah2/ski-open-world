// Menghitung ulang public/js/balap/acuan.js: pembalap patokan menuruni tiap lintasan di medan yang sekarang.
// Jalankan sesudah medan atau fisika berubah: node alat/permainan/acuan.mjs
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { muatMedan } from '../../public/js/dunia/medan.js';
import { BALAPAN, susunLintasan } from '../../public/js/balap/lintasan.js';
import { buatLawan } from '../../public/js/balap/lawan.js';
import { buatPencatat, PATOKAN, MEDALI } from '../../public/js/balap/balap.js';

const H = 1 / 60;
export function jalankan(medan, lintasan, sifat) {
  const a = buatLawan({ medan, lintasan, sifat }), k = a.keadaan, c = buatPencatat(lintasan), kejadian = [];
  c.mulai(k.pos[0], k.pos[2]);
  let t = 0, jatuh = 0;
  while (!c.selesai && t < 300) {
    a.langkah(H); t += H;
    c.langkah(t, H, k.pos[0], k.pos[2], kejadian);
    jatuh += k.kejadian.filter((e) => e.jenis === 'jatuh').length;
  }
  return { waktu: c.selesai ? c.waktu : null, terlewat: c.terlewat, pos: c.pos, jatuh };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const medan = await muatMedan(), hasil = {}, bulat = (x) => Math.round(x * 100) / 100;
  for (const d of BALAPAN) {
    const r = jalankan(medan, susunLintasan(medan, d), PATOKAN);
    if (!r.waktu || r.terlewat.length || r.jatuh) throw new Error(`${d.id}: patokan tidak bersih ${JSON.stringify(r)}`);
    hasil[d.id] = { ...Object.fromEntries(MEDALI.map(([n, x]) => [n, bulat(r.waktu * x)])), pos: r.pos.map(bulat) };
  }
  const isi = Object.entries(hasil).map(([id, a]) => `  ${id}: ${JSON.stringify(a).replace(/"/g, '').replace(/([:,])/g, '$1 ').replace('{', '{ ').replace('}', ' }')},`).join('\n');
  writeFileSync(new URL('../../public/js/balap/acuan.js', import.meta.url), `// Waktu medali dan waktu pos (detik) dari pembalap patokan. Dibuat oleh alat/permainan/acuan.mjs; jangan disunting.\nexport const ACUAN = {\n${isi}\n};\n`);
  console.log(isi);
}
