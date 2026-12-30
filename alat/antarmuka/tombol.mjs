// Penekan tombol bersama untuk uji menu: keyboard lewat Chrome, controller lewat Gamepad API tiruan.
import assert from 'node:assert/strict';

export const PAD = {
  xbox: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
  playstation: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
};
const TOMBOL = {
  papan: { pilih: 'Enter', kembali: 'Escape', jeda: 'Escape', atas: 'ArrowUp', bawah: 'ArrowDown', kiri: 'ArrowLeft', kanan: 'ArrowRight', peta: 'KeyM', tabKiri: 'KeyQ', tabKanan: 'KeyE' },
  pad: { pilih: 0, kembali: 1, jeda: 9, atas: 12, bawah: 13, kiri: 14, kanan: 15, peta: 8, tabKiri: 4, tabKanan: 5 },
};
// Tiap layar menunjukkan tombol pilih atau kembali; baris penggeser tidak bisa dipilih.
const TETAP = { papan: ['tombol Enter', 'tombol Esc'], xbox: ['tombol A', 'tombol B'], playstation: ['tombol silang', 'tombol lingkaran'] };
const PETUNJUK = { awal: '.ajak', jeda: '.menu .bantuan-tombol', peta: '.peta .bantuan-tombol', hasil: '.hasil .bantuan-tombol', foto: '.catatan-foto' };

// Halaman yang sudah siap, di konteks baru supaya setelan simpanan kosong. Galat dan peringatan konsol masuk ke daftar galat.
export async function bukaHalaman(browser, url) {
  const p = await (await browser.createBrowserContext()).newPage();
  p.galat = [];
  p.on('pageerror', (e) => p.galat.push(e.stack));
  p.on('console', (m) => { if (['error', 'warn'].includes(m.type())) p.galat.push(m.text()); });
  await p.evaluateOnNewDocument(() => {
    window.__rekam = true;
    window.__pads = [];
    navigator.getGamepads = () => window.__pads;
    window.__pasang = (id) => {
      window.__pads = [{
        index: 0, id, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
        vibrationActuator: { playEffect: async () => {}, reset: async () => {} },
      }];
    };
  });
  await p.goto(url);
  for (let i = 0; !(await p.evaluate(() => window.__siap)); i++) {
    const gagal = (await p.evaluate(() => window.__gagal)) ?? (i > 900 && 'Tidak siap dalam 180 detik');
    if (gagal) throw new Error([gagal, ...p.galat].join('\n'));
    await new Promise((r) => { setTimeout(r, 200); });
  }
  return p;
}

// Tekan lalu lepas satu tombol, masing-masing satu langkah, lalu cek ikon petunjuk layar itu ikut perangkat yang menekan.
export function penekan(p, perangkat, dt = 1 / 60) {
  const langkah = () => p.evaluate((d) => window.__langkah(d), dt);
  return async (nama) => {
    const kode = TOMBOL[perangkat === 'papan' ? 'papan' : 'pad'][nama];
    const atur = perangkat === 'papan'
      ? (turun) => p.keyboard[turun ? 'down' : 'up'](kode)
      : (turun) => p.evaluate((i, v) => { window.__pads[0].buttons[i] = { pressed: !!v, value: v }; }, kode, Number(turun));
    for (const turun of [true, false]) { await atur(turun); await langkah(); }
    const layar = await p.evaluate(() => (window.__uji ?? window.__game).ui.layar);
    if (!PETUNJUK[layar]) return;
    const ikon = await p.evaluate((s) => [...document.querySelectorAll(`${s} svg`)].map((e) => e.ariaLabel), PETUNJUK[layar]);
    const milik = Object.keys(TETAP).filter((k) => TETAP[k].some((t) => ikon.includes(t)));
    assert.deepEqual(milik, [perangkat], `ikon petunjuk di layar ${layar} sesudah ${nama}: ${ikon}`);
  };
}

export const fokus = (p) => p.evaluate(() => document.activeElement?.innerText?.replace(/\s+/g, ' ').trim());
