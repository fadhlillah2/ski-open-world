// Alat rekam deterministik: waktu halaman hanya maju lewat window.__langkah(dt).
// Pakai: node alat/rekam.mjs --url http://127.0.0.1:3212/ --keluar /var/tmp/ski-rekam --detik 2
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { denganChrome } from './chrome.mjs';

const BANTUAN = `Pakai: node alat/rekam.mjs --url URL --keluar FOLDER [opsi]
  --lebar N     lebar viewport (1280)
  --tinggi N    tinggi viewport (720)
  --fps N       langkah per detik, dt = 1/fps (30)
  --detik N     lama rekaman dalam detik (5)
  --tiap N      simpan tiap frame ke-N (1)
  --png         simpan png, bukan jpeg kualitas 95
  --satu        satu screenshot saja; --keluar menunjuk berkas .jpg/.png,
                diambil sesudah maju --detik (bawaan 0: satu langkah dt 0)
  --skrip F     .js dievaluasi di halaman sebelum rekam (boleh await);
                .json ditaruh di window.__skrip
  --tunggu N    batas tunggu window.__siap dalam detik (60)`;

function berhenti(pesan) {
  console.error(`${pesan}\n\n${BANTUAN}`);
  process.exit(2);
}

function bacaOpsi() {
  try {
    return parseArgs({
      options: {
        url: { type: 'string' },
        keluar: { type: 'string' },
        lebar: { type: 'string', default: '1280' },
        tinggi: { type: 'string', default: '720' },
        fps: { type: 'string', default: '30' },
        detik: { type: 'string' },
        tiap: { type: 'string', default: '1' },
        tunggu: { type: 'string', default: '60' },
        skrip: { type: 'string' },
        png: { type: 'boolean', default: false },
        satu: { type: 'boolean', default: false },
      },
    }).values;
  } catch (galat) {
    return berhenti(galat.message);
  }
}

const opsi = bacaOpsi();
if (!opsi.url || !opsi.keluar) berhenti('--url dan --keluar wajib.');
const angka = (nama, bulat, min) => {
  const nilai = Number(opsi[nama]);
  if (!Number.isFinite(nilai) || nilai < min || (bulat && !Number.isInteger(nilai))) berhenti(`--${nama} tidak sah: ${opsi[nama]}`);
  return nilai;
};
opsi.detik ??= opsi.satu ? '0' : '5';
const lebar = angka('lebar', true, 1);
const tinggi = angka('tinggi', true, 1);
const fps = angka('fps', false, 0.001);
const detik = angka('detik', false, 0);
const tiap = angka('tiap', true, 1);
const tunggu = angka('tunggu', false, 0.001);
const jumlah = Math.round(detik * fps);
if (!opsi.satu && jumlah === 0) berhenti('--detik terlalu pendek: tidak ada frame.');
const ekstensi = opsi.satu ? extname(opsi.keluar).toLowerCase() : opsi.png ? '.png' : '.jpg';
if (!['.jpg', '.jpeg', '.png'].includes(ekstensi)) berhenti('--satu butuh --keluar berakhiran .jpg atau .png.');
const skrip = opsi.skrip && { isi: await readFile(opsi.skrip, 'utf8'), json: extname(opsi.skrip) === '.json' };
if (skrip?.json) skrip.isi = JSON.parse(skrip.isi);
await mkdir(opsi.satu ? dirname(opsi.keluar) : opsi.keluar, { recursive: true });

await denganChrome({ defaultViewport: { width: lebar, height: tinggi } }, async (browser) => {
  const halaman = await browser.newPage();
  let galatHalaman;
  halaman.on('pageerror', (galat) => {
    galatHalaman ??= galat;
    console.error('[halaman]', galat.message);
  });
  halaman.on('console', (pesan) => {
    if (['error', 'warn'].includes(pesan.type())) console.error(`[${pesan.type()}]`, pesan.text());
  });
  await halaman.evaluateOnNewDocument(() => { window.__rekam = true; });

  const jawaban = await halaman.goto(opsi.url);
  if (!jawaban.ok()) throw new Error(`${opsi.url} menjawab ${jawaban.status()}`);
  try {
    await halaman.waitForFunction('window.__siap === true', { timeout: tunggu * 1000 });
  } catch (galat) {
    throw galatHalaman ?? galat;
  }
  if (skrip?.json) await halaman.evaluate((isi) => { window.__skrip = isi; }, skrip.isi);
  else if (skrip) await halaman.evaluate(`(async () => {\n${skrip.isi}\n})()`);

  // Tunggu dua rAF supaya kanvas yang baru digambar sudah masuk ke kompositor.
  const maju = (dt) => halaman.evaluate(async (d) => {
    await window.__langkah(d);
    await new Promise((lanjut) => requestAnimationFrame(() => requestAnimationFrame(lanjut)));
  }, dt);
  const potret = (path) => halaman.screenshot(ekstensi === '.png' ? { path, type: 'png' } : { path, type: 'jpeg', quality: 95 });

  if (opsi.satu) {
    if (jumlah === 0) await maju(0);
    for (let i = 0; i < jumlah; i++) await maju(1 / fps);
    await potret(opsi.keluar);
    console.log(opsi.keluar);
    return;
  }
  let tersimpan = 0;
  for (let i = 0; i < jumlah; i++) {
    await maju(1 / fps);
    if (i % tiap === 0) await potret(join(opsi.keluar, `f${String(tersimpan++).padStart(5, '0')}${ekstensi}`));
  }
  console.log(`${tersimpan} frame di ${opsi.keluar} (${fps / tiap} fps)`);
});
