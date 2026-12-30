import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ALAMAT = '127.0.0.1';
const PORT = Number(process.env.PORT || 3212);
const AKAR = fileURLToPath(new URL('.', import.meta.url));
const PUBLIK = join(AKAR, 'public');
const THREE = join(AKAR, 'node_modules', 'three');
const TIPE = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ktx2': 'image/ktx2',
  '.hdr': 'image/vnd.radiance',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
};

function kirim(res, kode, isi, tipe = 'text/plain; charset=utf-8', tambahan = {}) {
  res.writeHead(kode, { 'Content-Type': tipe, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...tambahan });
  res.end(isi);
}

// Path berkas untuk URL, atau null bila menunjuk ke luar folder yang disajikan.
function cariBerkas(url) {
  let jalur;
  try {
    jalur = decodeURIComponent(url.split('?')[0]);
  } catch {
    return null;
  }
  if (jalur.includes('\0')) return null;
  if (jalur === '/') jalur = '/index.html';
  const [akar, sisa] = jalur.startsWith('/three/') ? [THREE, jalur.slice('/three'.length)] : [PUBLIK, jalur];
  const berkas = join(akar, sisa);
  return berkas.startsWith(akar + sep) ? berkas : null;
}

function tolakPort(sebab) {
  console.error(`Port ${process.env.PORT || PORT} ${sebab}. Pilih port lain, misalnya PORT=8080 npm start, atau di Windows cmd /c "set PORT=8080&& npm start"`);
  process.exit(1);
}
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) tolakPort('bukan nomor port antara 1 dan 65535');

createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return kirim(res, 405, 'Hanya GET.');
  const berkas = cariBerkas(req.url);
  if (!berkas) return kirim(res, 404, 'Tidak ada.');
  try {
    // stat sebelum baca: bila berkas berubah di antaranya, ETag-nya basi dan muat berikutnya mengambil ulang.
    const { mtimeMs, size } = await stat(berkas), tanda = `"${mtimeMs}-${size}"`, tipe = TIPE[extname(berkas).toLowerCase()] ?? 'application/octet-stream';
    if (req.headers['if-none-match']?.includes(tanda)) return kirim(res, 304, undefined, tipe, { ETag: `W/${tanda}` });
    kirim(res, 200, await readFile(berkas), tipe, { ETag: `W/${tanda}` });
  } catch (galat) {
    if (['ENOENT', 'EISDIR', 'ENOTDIR', 'ENAMETOOLONG'].includes(galat.code)) return kirim(res, 404, 'Tidak ada.');
    console.error(galat);
    kirim(res, 500, 'Galat server.');
  }
}).on('error', (galat) => {
  if (galat.code === 'EADDRINUSE') tolakPort('sudah dipakai program lain');
  if (galat.code === 'EACCES') tolakPort('tidak diizinkan sistem operasi');
  throw galat;
}).listen(PORT, ALAMAT, () => console.log(`Buka http://${ALAMAT}:${PORT}/`));
