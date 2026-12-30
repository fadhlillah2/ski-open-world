// Uji game utuh: kondisi diganti lewat menu Cuaca saat pemain meluncur, sekali dengan keyboard dan sekali dengan controller tiruan.
// Pakai: PORT=3226 node server.js, lalu node alat/antarmuka/cuaca.mjs --keluar FOLDER [--url http://127.0.0.1:3226/] [--mutu tinggi] [--perangkat papan,xbox]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { denganChrome } from '../chrome.mjs';
import { PAD, bukaHalaman, fokus, penekan } from './tombol.mjs';

const { values: o } = parseArgs({ options: {
  url: { type: 'string', default: 'http://127.0.0.1:3226/' }, keluar: { type: 'string' }, mutu: { type: 'string', default: 'tinggi' }, perangkat: { type: 'string', default: 'papan,xbox' },
} });
if (!o.keluar) { console.error('--keluar wajib'); process.exit(2); }
await mkdir(o.keluar, { recursive: true });
const DT = 1 / 30, BERGANTI = 7; // detik, sedikit lebih lama dari peralihan cuaca
const JALUR = { papan: 'kelana&s=0.1', xbox: 'elang&s=0.15', playstation: 'elang&s=0.3' };

const keadaan = (p) => p.evaluate(() => {
  const { permainan, adegan, ui, masukan } = window.__game, k = permainan.pemain.keadaan;
  return { pos: [...k.pos], arah: k.arah, laju: k.laju, jatuh: k.jatuh, kondisi: adegan.cuaca.keadaan.id, layar: ui.layar, perangkat: masukan.perangkat, tanda: window.__tanda, unduhan: performance.getEntriesByType('resource').length };
});
const maju = async (p, detik) => {
  for (let i = 0; i < Math.round(detik / DT); i++) await p.evaluate(async (dt) => { window.__langkah(dt); await new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }); }, DT);
};
const jarak = (a, b) => Math.hypot(...a.pos.map((v, i) => v - b.pos[i]));

await denganChrome({ defaultViewport: { width: 1280, height: 720 } }, async (browser) => {
  for (const nama of o.perangkat.split(',')) {
    const p = await bukaHalaman(browser, `${o.url}?jalur=${JALUR[nama]}&laju=10&pilot=1&bahasa=id&mutu=${o.mutu}`);
    let muat = 0;
    p.on('domcontentloaded', () => { muat++; });
    await p.evaluate(() => { window.__tanda = 'halaman yang sama'; });
    if (nama !== 'papan') await p.evaluate((id) => window.__pasang(id), PAD[nama]);
    const tekan = penekan(p, nama, DT), potret = (berkas) => p.screenshot({ path: `${o.keluar}/cuaca-${nama}-${berkas}.png` });
    await maju(p, 4);
    assert.equal((await keadaan(p)).kondisi, 'pagi');
    await potret('0-pagi');
    for (const [i, id] of ['senja', 'mendung', 'salju', 'pagi'].entries()) {
      await tekan('jeda');
      const sebelum = await keadaan(p);
      assert.equal(sebelum.layar, 'jeda');
      assert.ok(sebelum.laju > 3 && !sebelum.jatuh, `pemain sedang meluncur, laju ${sebelum.laju}`);
      for (let n = 0; n < 3; n++) await tekan('bawah');
      assert.equal(await fokus(p), 'Cuaca');
      await tekan('pilih');
      await tekan('bawah');
      await tekan('pilih');
      if (i === 0) { await maju(p, 0.2); await potret('menu'); }
      await tekan('kembali');
      const diam = await keadaan(p);
      assert.equal(diam.kondisi, id);
      assert.deepEqual(diam.pos, sebelum.pos, 'pemain diam selama menu terbuka');
      // Lepas tombol sesudah menu tertutup sudah satu langkah bermain.
      await tekan('kembali');
      const sesudah = await keadaan(p), geser = jarak(sesudah, sebelum);
      assert.equal(sesudah.layar, 'main');
      assert.ok(Math.abs(geser - sebelum.laju * DT) < 0.1, `langkah pertama ${geser} m pada laju ${sebelum.laju} m/s`);
      assert.ok(Math.abs(sesudah.laju - sebelum.laju) < 1);
      await maju(p, BERGANTI);
      const akhir = await keadaan(p);
      assert.equal(akhir.kondisi, id);
      assert.equal(akhir.tanda, 'halaman yang sama');
      assert.equal(akhir.perangkat, nama);
      assert.equal(akhir.unduhan, sebelum.unduhan, 'tanpa unduhan baru');
      await potret(`${i + 1}-${id}`);
      console.log(`lulus ${nama}: ${id}; selama menu geser ${jarak(diam, sebelum)} m, langkah pertama ${geser.toFixed(3)} m pada ${sebelum.laju.toFixed(1)} m/s, laju sesudahnya ${sesudah.laju.toFixed(1)}`);
    }
    assert.equal(muat, 0, 'tanpa muat ulang');
    assert.deepEqual(p.galat, []);
    console.log(`lulus ${nama}: tanpa muat ulang, tanpa galat konsol`);
    await p.close();
  }
});
