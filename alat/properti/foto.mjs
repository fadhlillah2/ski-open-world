// Banyak foto halaman uji properti dalam satu sesi Chrome.
// Pakai: node alat/properti/foto.mjs <folder-keluar> [nama 'kueri' [detik]]...   (server uji di PORT 3223)
import { mkdir } from 'node:fs/promises';
import { denganChrome } from '../chrome.mjs';

const [folder, ...sisa] = process.argv.slice(2);
const tugas = [];
for (const a of sisa) if (/^\d+(\.\d+)?$/.test(a) && tugas.length) tugas.at(-1).detik = Number(a); else if (a.includes('=')) tugas.at(-1).kueri = a; else tugas.push({ nama: a, kueri: '', detik: 0 });
await mkdir(folder, { recursive: true });
await denganChrome({ defaultViewport: { width: Number(process.env.LEBAR ?? 960), height: Number(process.env.TINGGI ?? 720) } }, async (browser) => {
  for (const { nama, kueri, detik } of tugas) {
    console.log(nama);
    // Halaman baru tiap foto supaya memori GPU halaman sebelumnya lepas.
    const h = await browser.newPage();
    h.on('pageerror', (g) => console.error('[halaman]', g.message));
    h.on('console', (p) => { if (['error', 'warn'].includes(p.type())) console.error(`  ${p.text().slice(0, 1500)}`); });
    await h.evaluateOnNewDocument(() => { window.__rekam = true; });
    await h.goto(`http://127.0.0.1:${process.env.PORT ?? 3223}/uji/properti.html?${kueri}`);
    try { await h.waitForFunction('window.__siap === true', { timeout: 60000 }); } catch { console.error('  tidak siap'); await h.close(); continue; }
    await h.evaluate(async (d) => {
      for (let i = 0; i < Math.round(d * 30); i++) await window.__langkah(1 / 30);
      await window.__langkah(0); await window.__langkah(0);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, detik);
    await h.screenshot({ path: `${folder}/${nama}.jpg`, type: 'jpeg', quality: 93 });
    await h.close();
  }
});
