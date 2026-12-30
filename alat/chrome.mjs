// Pembuka Chrome uji bersama: satu Chrome pada satu waktu di mesin ini, memorinya dipesan di alat/pesanan.py.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const PESANAN = fileURLToPath(new URL('pesanan.py', import.meta.url));
// Tanpa --ignore-gpu-blocklist, Chrome headless jatuh ke SwiftShader; dua flag terakhir membuka WebGPU.
const FLAG_GPU = ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-webgpu', '--enable-features=Vulkan'];

// Pesanan dan kunci GPU dipegang proses penjaga selama stdin-nya terbuka, jadi lepas sendiri bila node mati.
async function pesan() {
  const penjaga = spawn('python3', ['-I', PESANAN, '--chrome'], { stdio: ['pipe', 'pipe', 'pipe'], detached: true });
  let galat = '';
  penjaga.stderr.on('data', (isi) => {
    galat = String(isi).trim();
    console.error(galat);
  });
  await Promise.race([
    once(penjaga.stdout, 'data'),
    once(penjaga, 'close').then(([kode]) => { throw new Error(galat || `Penjaga pesanan berhenti, kode ${kode}`); }),
  ]);
  return async () => {
    const selesai = once(penjaga, 'exit');
    penjaga.stdin.end();
    await selesai;
  };
}

// Konteks WebGL lama tak langsung dilepas saat halaman dimuat ulang, jadi memori GPU menumpuk sampai OOM.
async function awasiMuatUlang(target) {
  const halaman = target.type() === 'page' && await target.page().catch(() => null);
  if (!halaman) return;
  let muat = 0;
  // Bukan framenavigated: itu juga terpicu oleh pushState dan perubahan hash.
  halaman.on('domcontentloaded', () => {
    if (halaman.url().startsWith('http') && ++muat === 3) {
      console.error(`Peringatan: ${halaman.url()} pemuatan ke-3 di tab yang sama, memori GPU menumpuk; tutup halaman lalu buka baru.`);
    }
  });
}

// Menjalankan kerja(browser) sambil memegang pesanan; Chrome selalu ditutup sebelum pesanan dilepas.
// menit: batas memegang giliran, supaya skrip yang menggantung tak menahan antrean; SKI_MENIT mengalahkannya.
export async function denganChrome({ args = FLAG_GPU, menit = 8, ...opsi }, kerja) {
  const batas = Number(process.env.SKI_MENIT || menit);
  if (!(batas > 0 && batas <= 1440)) throw new Error(`Batas giliran Chrome harus 0 sampai 1440 menit, bukan ${process.env.SKI_MENIT || menit}`);
  // Profil sementara Chrome di disk, bukan di /tmp yang tmpfs.
  process.env.TMPDIR ??= '/var/tmp';
  const lepas = await pesan();
  // Keluar paksa: puppeteer mematikan Chrome di event exit, lalu stdin penjaga tertutup dan pesanan lepas.
  const jam = setTimeout(() => {
    console.error(`Giliran Chrome lewat batas ${batas} menit: Chrome ditutup dan pesanan dilepas. Bila memang perlu lebih lama, jalankan dengan SKI_MENIT=<menit>.`);
    process.exit(1);
  }, batas * 60000);
  try {
    const browser = await puppeteer.launch({
      executablePath: '/usr/bin/google-chrome',
      headless: true,
      pipe: true,
      args,
      ...opsi,
    });
    browser.on('targetcreated', awasiMuatUlang);
    try {
      return await kerja(browser);
    } finally {
      await browser.close();
    }
  } finally {
    await lepas();
    clearTimeout(jam);
  }
}
