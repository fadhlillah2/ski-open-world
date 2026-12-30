// Memanggang semua model di render/properti/resep.js ke aset/properti/model.bin (gzip).
// node alat/properti/panggang.mjs            tulis
// node alat/properti/panggang.mjs --periksa  gagal bila model.bin tidak sama dengan sumbernya
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { RESEP } from '../../public/js/render/properti/resep.js';
import { kemasModel } from '../../public/js/render/properti/model.js';

const berkas = new URL('../../public/aset/properti/model.bin', import.meta.url), daftar = [];
for (const [nama, r] of Object.entries(RESEP)) r.sampai.forEach((_, lod) => {
  const m = r.model(lod);
  daftar.push({ nama, lod, bagian: 'padat', geometri: (m.padat ?? m).geometri() });
  if (m.kaca?.segitiga) daftar.push({ nama, lod, bagian: 'kaca', geometri: m.kaca.geometri() });
});
const isi = kemasModel(daftar);
if (process.argv.includes('--periksa')) {
  if (!gunzipSync(await readFile(berkas)).equals(isi)) { console.error('model.bin usang: jalankan alat/properti/panggang.mjs'); process.exit(1); }
  console.log('model.bin sesuai');
} else {
  const z = gzipSync(isi, { level: 9 });
  await writeFile(berkas, z);
  console.log(`${daftar.length} model, ${(isi.length / 1e6).toFixed(2)} MB, termampat ${(z.length / 1e6).toFixed(2)} MB`);
}
