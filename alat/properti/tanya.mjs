// Menjalankan ekspresi di halaman uji properti: node alat/properti/tanya.mjs 'kueri' 'ekspresi' ['kueri' 'ekspresi']...   beberapa ekspresi dipisah ' || '
import { denganChrome } from '../chrome.mjs';
await denganChrome({ defaultViewport: { width: Number(process.env.LEBAR ?? 1280), height: Number(process.env.TINGGI ?? 720) } }, async (browser) => {
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i += 2) {
    const h = await browser.newPage();
    h.on('pageerror', (g) => console.error('[halaman]', g.message));
    h.on('console', (p) => { if (['error', 'warn'].includes(p.type())) console.error(`  ${p.text().slice(0, 1500)}`); });
    await h.evaluateOnNewDocument(() => { window.__rekam = true; });
    await h.goto(`http://127.0.0.1:${process.env.PORT ?? 3223}/uji/properti.html?${a[i]}`);
    await h.waitForFunction('window.__siap === true', { timeout: 120000 });
    console.log(a[i]);
    for (const e of a[i + 1].split(' || ')) console.log('  ', JSON.stringify(await h.evaluate(`(async () => { for (let i = 0; i < 6; i++) await window.__langkah(1 / 30); return ${e}; })()`)));
    await h.close();
  }
});
