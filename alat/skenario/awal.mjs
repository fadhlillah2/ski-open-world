// Memotret pandangan layar awal menjadi public/awal.jpg, latar selama pemuatan. Ulangi bila tampilan gunung berubah.
// Pakai: node alat/skenario/awal.mjs [http://127.0.0.1:3212/]
import { fileURLToPath } from 'node:url';
import { denganChrome } from '../chrome.mjs';

await denganChrome({ defaultViewport: { width: 1600, height: 900 } }, async (browser) => {
  const h = await browser.newPage();
  await h.evaluateOnNewDocument(() => { window.__rekam = true; });
  await h.goto(`${process.argv[2] ?? 'http://127.0.0.1:3212/'}?hud=0`);
  for (let i = 0; !(await h.evaluate(() => window.__siap)); i++) {
    if (i > 600) throw new Error('Tidak siap dalam 120 detik');
    await new Promise((r) => { setTimeout(r, 200); });
  }
  // Beberapa frame berwaktu nyaris nol: gambar menjadi halus tanpa menggeser kamera.
  for (let i = 0; i < 24; i++) await h.evaluate(async () => { window.__langkah(0.001); await new Promise((r) => { requestAnimationFrame(r); }); });
  await h.screenshot({ path: fileURLToPath(new URL('../../public/awal.jpg', import.meta.url)), type: 'jpeg', quality: 80 });
});
