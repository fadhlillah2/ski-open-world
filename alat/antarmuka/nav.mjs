// Uji menu di browser: tiap layar dicapai dan ditutup dengan keyboard saja, lalu dengan controller tiruan saja; ikon petunjuk dicek di tiap tekanan.
// Pakai: PORT=3226 node server.js, lalu node alat/antarmuka/nav.mjs [--url http://127.0.0.1:3226/] [--keluar FOLDER]   (--keluar menyimpan tangkapan)
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { denganChrome } from '../chrome.mjs';
import { PAD, bukaHalaman, fokus, penekan } from './tombol.mjs';

const { values: o } = parseArgs({ options: { url: { type: 'string', default: 'http://127.0.0.1:3226/' }, keluar: { type: 'string' } } });
if (o.keluar) await mkdir(o.keluar, { recursive: true });

const langkah = (p, n = 1) => p.evaluate((k) => { for (let i = 0; i < k; i++) window.__langkah(1 / 60); }, n);
const layar = (p) => p.evaluate(() => window.__uji.ui.layar);
const setelan = (p, nama) => p.evaluate((k) => window.__uji.ui.setelan.isi[k], nama);
const kabar = (p, nama) => p.evaluate((n) => window.__kabar.filter((k) => k[0] === n).map((k) => k[1]), nama);
const tujuan = (p) => p.evaluate(() => window.__uji.ui.tujuan?.nama);
const diPanel = (p) => p.evaluate(() => document.querySelector('.panel .gulir').contains(document.activeElement));
const potret = async (p, nama) => { if (o.keluar) await p.screenshot({ path: `${o.keluar}/${nama}.png` }); };
const PANEL = ['Balapan', 'Cuaca', 'Mutu gambar', 'Rupa gambar', 'Kendali', 'Suara', 'Kenyamanan', 'Pakaian', 'Film dan foto', 'Bahasa / Language'];
const turunKe = (nama) => 2 + PANEL.indexOf(nama); // dari papan pertama; dua papan teratas tak berpanel

async function semuaLayar(p, tekan, lulus) {
  const ulang = async (nama, n) => { for (let i = 0; i < n; i++) await tekan(nama); };
  const di = async (nama) => assert.equal(await layar(p), nama);
  // Dari layar bermain ke satu panel, sampai fokus di dalamnya.
  const keMenu = async (nama) => {
    await tekan('jeda');
    await di('jeda');
    assert.equal(await fokus(p), 'Lanjut meluncur');
    await ulang('bawah', turunKe(nama));
    assert.equal(await fokus(p), nama);
    await tekan('pilih');
    assert.ok(await diPanel(p), `masuk panel ${nama}`);
  };
  const keluar = async (nama) => {
    await tekan('kembali');
    assert.equal(await fokus(p), nama);
    await tekan('kembali');
    await di('main');
  };

  await di('awal');
  await tekan('pilih');
  await di('main');
  lulus('awal');

  await tekan('jeda');
  await tekan('pilih');
  await di('main');
  await tekan('jeda');
  await tekan('jeda');
  await di('main');
  lulus('jeda: ditutup lewat Lanjut dan lewat tombol jeda');

  for (const nama of PANEL) {
    await keMenu(nama);
    // Tiap baris terjangkau, terlihat di dalam daftar gulir, dan fokus berputar kembali ke awal.
    const jumlah = await p.evaluate(() => document.querySelectorAll('.panel [data-fokus]').length), dilihat = new Set();
    for (let i = 0; i < jumlah; i++) {
      const [ke, terlihat] = await p.evaluate(() => {
        const e = document.activeElement.getBoundingClientRect(), g = document.querySelector('.panel .gulir').getBoundingClientRect();
        return [[...document.querySelectorAll('.panel [data-fokus]')].indexOf(document.activeElement), e.top >= g.top - 2 && e.bottom <= g.bottom + 2];
      });
      assert.ok(terlihat, `baris ${ke} panel ${nama} terlihat`);
      dilihat.add(ke);
      await tekan('bawah');
    }
    assert.equal(dilihat.size, jumlah);
    if (nama === 'Kendali') assert.equal(await p.evaluate(() => document.querySelector('.panel .gulir').scrollTop), 0, 'judul kolom terlihat lagi di baris pertama');
    await keluar(nama);
    lulus(`panel ${nama}: ${jumlah} baris`);
  }

  await keMenu('Cuaca');
  for (const id of ['senja', 'mendung', 'salju', 'pagi']) {
    await tekan('bawah');
    await tekan('pilih');
    assert.equal(await setelan(p, 'kondisi'), id);
  }
  await keluar('Cuaca');
  await keMenu('Mutu gambar');
  await tekan('atas');
  await tekan('pilih');
  assert.equal(await setelan(p, 'mutu'), 'sedang');
  await keluar('Mutu gambar');
  await keMenu('Suara');
  await ulang('kiri', 2);
  assert.equal(await setelan(p, 'suaraUtama'), 0.6);
  await keluar('Suara');
  await keMenu('Kenyamanan');
  await ulang('bawah', 2);
  await tekan('kanan');
  assert.equal(await setelan(p, 'bantuanBelok'), true);
  await tekan('bawah');
  await tekan('kanan');
  assert.equal(await setelan(p, 'ukuranTeks'), 1.15);
  await keluar('Kenyamanan');
  await keMenu('Pakaian');
  await tekan('bawah');
  await tekan('kanan');
  assert.equal(await setelan(p, 'pakaian'), 'sendiri');
  assert.equal(await setelan(p, 'jaket'), '#e2711d');
  await keluar('Pakaian');
  lulus('setelan berubah: cuaca, mutu, suara, kenyamanan, pakaian');

  await keMenu('Balapan');
  await tekan('pilih');
  await di('main');
  assert.deepEqual(await kabar(p, 'balapan'), ['raksasa']);
  lulus('balapan dimulai dari menu');

  await keMenu('Film dan foto');
  await tekan('pilih');
  await di('main');
  assert.ok(await p.evaluate(() => window.__uji.ui.film && [...document.querySelectorAll('.hud > *')].every((e) => getComputedStyle(e).visibility === 'hidden')));
  await tekan('jeda');
  await di('main');
  assert.equal(await p.evaluate(() => window.__uji.ui.film), false);
  lulus('mode film');

  await keMenu('Film dan foto');
  await tekan('bawah');
  await tekan('pilih');
  await di('foto');
  await tekan('pilih');
  assert.equal((await kabar(p, 'foto')).length, 1);
  await tekan('kembali');
  await di('jeda');
  await tekan('kembali');
  await di('main');
  lulus('mode foto');

  await tekan('jeda');
  await tekan('bawah');
  await tekan('pilih');
  await di('peta');
  await ulang('bawah', 2);
  await tekan('pilih');
  assert.equal(await tujuan(p), 'Arunika');
  await tekan('tabKanan');
  await tekan('pilih');
  assert.equal(await tujuan(p), 'Gondola Arunika');
  await tekan('kembali');
  await di('jeda');
  await tekan('kembali');
  await tekan('peta');
  await di('peta');
  await tekan('peta');
  await di('main');
  await tekan('peta');
  await tekan('tabKanan');
  assert.match(await fokus(p), /Slalom raksasa/);
  await tekan('pilih');
  await di('main');
  assert.equal((await kabar(p, 'balapan')).length, 2);
  lulus('peta: tujuan jalur, tujuan lift, balapan, ditutup ke menu dan ke permainan');

  const hasil = () => p.evaluate(() => window.__uji.ui.hasilBalapan({ id: 'raksasa', nama: 'Slalom raksasa Elang', waktu: 104.61, sah: true, medali: 'emas', acuan: { emas: 105.03, perak: 117.64, perunggu: 141.79 } }));
  await hasil();
  assert.match(await fokus(p), /Lanjut/);
  await tekan('kembali');
  await di('main');
  await hasil();
  await tekan('atas');
  await tekan('pilih');
  await di('main');
  assert.equal((await kabar(p, 'balapan')).length, 3);
  lulus('hasil: lanjut dan ulangi');
}

// Kedua perangkat terpasang dan dipakai bergantian: ikon ikut yang terakhir ditekan, di tiap layar.
async function bergantian(p, nama, lulus) {
  const papan = penekan(p, 'papan'), pad = penekan(p, nama);
  for (const [tempat, siapkan] of [
    ['jeda', () => window.__uji.ui.ganti('jeda')], ['peta', () => window.__uji.ui.ganti('peta')], ['foto', () => window.__uji.ui.ganti('foto')],
    ['hasil', () => window.__uji.ui.hasilBalapan({ id: 'raksasa', nama: 'Slalom raksasa Elang', waktu: 120, sah: true, medali: null, acuan: { emas: 105, perak: 117, perunggu: 141 } })],
  ]) {
    await p.evaluate(siapkan);
    assert.equal(await layar(p), tempat);
    for (const tekan of [papan, pad, papan, pad]) await tekan('bawah');
  }
  await p.evaluate(() => { window.__uji.ui.ganti('main'); Object.assign(window.__uji.info, { dekatLift: 2, laju: 0 }); });
  const ajakan = () => p.evaluate(() => {
    const { masukan } = window.__uji, el = [...document.querySelectorAll('.hud svg.tombol')].filter((e) => e.checkVisibility());
    return [masukan.perangkat, el.map((e) => e.ariaLabel)];
  });
  const terlihat = [];
  for (const tekan of [papan, pad, papan, pad]) { await tekan('kiri'); terlihat.push(await ajakan()); }
  assert.deepEqual(terlihat.map((t) => t[0]), ['papan', nama, 'papan', nama]);
  assert.deepEqual(terlihat[0], terlihat[2]);
  assert.deepEqual(terlihat[1], terlihat[3]);
  assert.ok(terlihat[0][1].length && terlihat[1][1].length);
  assert.notDeepEqual(terlihat[0][1], terlihat[1][1]);
  lulus(`ikon bergantian di jeda, peta, foto, hasil, dan ajakan lift (${terlihat[0][1]} / ${terlihat[1][1]})`);
}

async function pemetaanUlang(p, lulus) {
  const tekan = penekan(p, 'papan');
  const keKendali = async () => {
    await p.evaluate(() => window.__uji.ui.ganti('main'));
    await tekan('jeda');
    for (let i = 0; i < turunKe('Kendali'); i++) await tekan('bawah');
    await tekan('pilih');
  };
  await keKendali();
  for (let i = 0; i < 3; i++) await tekan('bawah');
  await p.keyboard.press('Enter');
  await langkah(p);
  await potret(p, 'tangkap-tombol');
  await p.keyboard.press('KeyG');
  await langkah(p);
  await p.waitForFunction(() => window.__uji.masukan.peta.papan.rem[0] === 'KeyG', { timeout: 2000 });
  assert.match(await p.evaluate(() => localStorage.getItem('ski.tombol.1')), /KeyG/);
  assert.equal(await layar(p), 'jeda');
  await p.evaluate(() => window.__uji.ui.ganti('main'));
  await tekan('jeda');
  await (await p.$(`.menu .papan:nth-of-type(${turunKe('Suara') + 1})`)).click();
  const rel = await (await p.$('.rel')).boundingBox();
  await p.mouse.click(rel.x + rel.width * 0.3, rel.y + rel.height / 2);
  assert.equal(await setelan(p, 'suaraUtama'), 0.3);
  lulus('pemetaan ulang tombol dan mouse');
}

// Menutup menu saat menunggu tombol baru: penangkapan batal dan keyboard langsung berlaku di permainan.
async function batalTangkap(p, lulus) {
  const tekan = penekan(p, 'papan');
  await p.evaluate(() => window.__uji.ui.ganti('main'));
  await tekan('jeda');
  for (let i = 0; i < turunKe('Kendali'); i++) await tekan('bawah');
  await tekan('pilih');
  await p.keyboard.press('Enter');
  await langkah(p);
  assert.ok(await p.evaluate(() => window.__uji.masukan.menangkap));
  await p.keyboard.press('ControlLeft');
  await langkah(p);
  assert.match(await p.evaluate(() => document.querySelector('.menu .bantuan-tombol').textContent), /Tekan tombol lain/);
  // Mouse atau controller yang tersentuh mengganti ikon, bukan menghapus tanda bahwa game masih menunggu.
  await p.evaluate(() => window.__uji.ui.ganti('jeda'));
  await p.evaluate((id) => { window.__pasang(id); window.__pads[0].axes[0] = 0.9; }, PAD.xbox);
  await langkah(p, 2);
  assert.deepEqual(await p.evaluate(() => [window.__uji.masukan.perangkat, document.querySelector('.kolom.tunggu')?.textContent]), ['xbox', 'Tekan tombol']);
  await p.evaluate(() => { window.__pads[0].axes[0] = 0; });
  await p.keyboard.press('ControlLeft');
  await langkah(p);
  const semula = await p.evaluate(() => JSON.stringify(window.__uji.masukan.peta));
  await (await p.$('.menu .papan')).click();
  assert.equal(await layar(p), 'main');
  await p.keyboard.down('KeyD');
  await langkah(p, 20);
  assert.deepEqual(await p.evaluate(() => [window.__uji.masukan.menangkap, window.__uji.masukan.keadaan.belok, JSON.stringify(window.__uji.masukan.peta)]), [false, 1, semula]);
  await p.keyboard.up('KeyD');
  lulus('klik Lanjut saat menunggu tombol: penangkapan batal');
}

async function hudBalapan(p, lulus) {
  const hud = async (balapan) => {
    await p.evaluate((b) => { Object.assign(window.__uji.info, { dekatBalap: 'Slalom Arunika', laju: 0, balapan: b }); }, balapan);
    await langkah(p);
    return p.evaluate(() => ['.ajakan', '.hitung'].map((s) => { const e = document.querySelector(`.hud ${s}`); return e.classList.contains('muncul') ? e.textContent.trim() : null; }));
  };
  await p.evaluate(() => window.__uji.ui.ganti('main'));
  const ajakan = (await hud(null))[0];
  assert.match(ajakan, /Mulai Slalom Arunika$/);
  assert.deepEqual(await hud({ status: 'hitung', hitung: 0.4 }), [null, '1']);
  assert.deepEqual(await hud({ status: 'jalan', waktu: 0.3 }), [null, 'Mulai']);
  await new Promise((r) => { setTimeout(r, 500); });
  await potret(p, 'hitung-mulai');
  assert.deepEqual(await hud({ status: 'jalan', waktu: 20 }), [null, null]);
  assert.deepEqual(await hud({ status: 'selesai', waktu: 104.61 }), [ajakan, null]);
  await new Promise((r) => { setTimeout(r, 500); });
  await potret(p, 'ajakan-selesai');
  await hud(null);
  lulus('hitungan "Mulai", dan ajakan balapan muncul lagi begitu selesai');
}

// Fokus yang lepas karena klik, pesan galat di mode film dan foto, serta HUD selama di lift.
async function keadaanTepi(p, lulus) {
  const tekan = penekan(p, 'papan');
  const info = (isi) => p.evaluate((i) => Object.assign(window.__uji.info, i), isi);
  const terlihat = async (s) => { await new Promise((r) => { setTimeout(r, 700); }); return p.evaluate((q) => { const e = document.querySelector(q), g = getComputedStyle(e); return g.visibility === 'visible' && g.opacity > 0.5; }, s); };
  await p.evaluate(() => window.__uji.ui.ganti('main'));
  await tekan('jeda');
  await tekan('bawah');
  await p.mouse.click(1240, 40);
  await tekan('atas');
  assert.equal(await fokus(p), 'Buka peta');
  await p.mouse.click(1240, 40);
  await tekan('kembali');
  assert.equal(await layar(p), 'main');
  lulus('klik bidang kosong: fokus kembali ke tempatnya dan Esc tetap menutup menu');

  await tekan('peta');
  const baris = () => p.evaluate(() => [...document.querySelectorAll('.peta .baris')].indexOf(document.activeElement));
  for (let i = 0; i < 40 && await baris() !== 3; i++) await tekan('bawah');
  assert.equal(await baris(), 3);
  await p.mouse.click(700, 30);
  assert.equal(await baris(), -1);
  await tekan('bawah');
  assert.equal(await baris(), 4);
  await p.mouse.click(700, 30);
  await tekan('atas');
  assert.equal(await baris(), 3);
  await tekan('kembali');
  lulus('klik bidang kosong peta: panah melanjutkan dari baris yang terpilih');

  await p.evaluate(() => { const { ui } = window.__uji; ui.ganti('foto'); ui.pesan('Foto gagal disimpan'); });
  await langkah(p);
  assert.ok(await terlihat('.pesan'));
  await langkah(p, 240);
  assert.equal(await terlihat('.pesan'), false);
  await p.evaluate(() => { const { ui } = window.__uji; ui.ganti('main'); document.querySelector('.ski-ui').classList.add('film'); ui.pesan('Kembali ke jalur terdekat'); });
  await langkah(p);
  assert.equal(await terlihat('.pesan'), false);
  await p.evaluate(() => window.__uji.ui.pesan('Kartu grafis berhenti menggambar', 1e9));
  await langkah(p);
  assert.ok(await terlihat('.pesan'));
  await p.evaluate(() => { document.querySelector('.ski-ui').classList.remove('film'); window.__uji.ui.pesan('', 0); });
  lulus('pesan galat terlihat di mode film dan foto, pesan biasa tidak');

  await p.evaluate(() => { const { ui } = window.__uji; ui.ganti('peta'); [...document.querySelectorAll('.peta .baris')].find((b) => b.textContent.includes('Celah Batu')).click(); ui.ganti('main'); });
  const tawaran = async (faseLift, jenisLift) => { await info({ diLift: true, faseLift, jenisLift }); await langkah(p); return p.evaluate(() => { const e = document.querySelector('.ajakan'); return e.classList.contains('muncul') ? e.textContent.trim() : null; }); };
  await info({ jalurId: 9, dekatBalap: null, dekatLift: null });
  await tawaran('menumpang', 'gondola');
  await langkah(p, 90);
  assert.equal(await tujuan(p), 'Celah Batu');
  assert.equal(await terlihat('.masuk'), false);
  assert.match(await tawaran('masuk', null), /Batal naik lift$/);
  assert.match(await tawaran('baris', null), /Batal naik lift$/);
  assert.match(await tawaran('menumpang', 'tarik'), /Lepas dari lift$/);
  for (const [fase, jenis] of [['maju', null], ['naik', null], ['menumpang', 'kursi'], ['keluar', null]]) assert.equal(await tawaran(fase, jenis), null, fase);
  await info({ diLift: false, faseLift: null, jenisLift: null });
  await langkah(p, 60);
  assert.equal(await tujuan(p), undefined);
  assert.ok(await terlihat('.masuk'));
  await info({ jalurId: 0 });
  lulus('di lift: tujuan dan papan jalur menunggu sampai turun, petunjuk batal hanya di fase yang menerimanya');
}

// Controller menutup menu dengan tombol yang masih ditahan: baru melompat sesudah dilepas dan ditekan lagi.
async function tahanPilih(p, lulus) {
  const lompat = async (nilai) => {
    await p.evaluate((v) => { window.__pads[0].buttons[0] = { pressed: !!v, value: v }; }, nilai);
    await langkah(p, 3);
    return p.evaluate(() => window.__uji.masukan.keadaan.lompat);
  };
  await p.evaluate(() => { window.__uji.ui.ganti('main'); window.__uji.ui.ganti('jeda'); });
  await langkah(p);
  assert.equal(await lompat(1), false);
  assert.equal(await layar(p), 'main');
  assert.equal(await lompat(0), false);
  assert.equal(await lompat(1), true);
  await lompat(0);
  lulus('tombol pilih yang ditahan saat menu ditutup tidak menjadi lompat');
}

// Jendela browser tidak aktif: Chrome memindahkan activeElement tanpa kejadian focus dan tanpa gaya :focus, sedangkan controller tetap terbaca.
async function jendelaTakAktif(p, nama, lulus) {
  const aktif = (ya) => p.waitForFunction((y) => document.hasFocus() === y, { timeout: 5000, polling: 100 }, ya);
  // Yang tampak tersorot menurut gayanya, bukan menurut kelasnya: harus tepat elemen yang berfokus.
  const sorotan = () => p.evaluate(() => {
    const tampak = [...document.querySelectorAll('[data-fokus]')].filter((e) => e.checkVisibility() && (e.matches('.papan')
      ? getComputedStyle(e).getPropertyValue('--bingkai') === '.22em' : getComputedStyle(e).boxShadow !== 'none'));
    return { banyak: tampak.length, tepat: tampak[0] === document.activeElement, kelas: document.querySelectorAll('.tersorot').length };
  });
  const satu = async (ket, kelas) => assert.deepEqual(await sorotan(), { banyak: 1, tepat: true, kelas }, ket);
  const kosong = async (ket) => assert.deepEqual(await sorotan(), { banyak: 0, tepat: false, kelas: 0 }, ket);
  const tekanSaja = penekan(p, nama);
  const tekan = async (t, kelas = 1) => { await tekanSaja(t); await (await layar(p) === 'main' ? kosong(t) : satu(`${nama} ${t} di ${await fokus(p)}`, kelas)); };

  // Menu terbuka saat jendela ditinggalkan: sorotnya bertahan di baris yang sama.
  await p.evaluate(() => { window.__uji.ui.ganti('main'); window.__uji.ui.ganti('jeda'); });
  await tekan('bawah', 0);
  const lain = await p.browserContext().newPage();
  await p.emulateFocusedPage(false);
  await lain.bringToFront();
  await aktif(false);
  await satu('jendela baru ditinggalkan', 1);
  await tekan('kembali');
  await tekan('jeda');
  for (let i = 0; i < PANEL.length + 2; i++) {
    if (i > 1) {
      assert.equal(await fokus(p), PANEL[i - 2]);
      assert.equal(await p.evaluate(() => document.querySelector('.papan.terbuka').textContent), PANEL[i - 2]);
      await tekan('pilih');
      assert.ok(await diPanel(p), PANEL[i - 2]);
      await tekan('bawah');
      if (PANEL[i - 2] === 'Kendali') await potret(p, `tak-aktif-panel-${nama}`);
      await tekan('kembali');
    }
    await tekan('bawah');
  }
  await tekan('peta');
  for (let i = 0; i < 3; i++) await tekan('bawah');
  await potret(p, `tak-aktif-peta-${nama}`);
  await aktif(false);
  const [baris, rincian] = await p.evaluate(() => [document.activeElement.querySelector('span').textContent, document.querySelector('.peta .rincian h2').textContent]);
  assert.ok(rincian.includes(baris), `baris ${baris}, rincian ${rincian}`);
  await tekan('kembali');
  await p.evaluate(() => window.__uji.ui.hasilBalapan({ id: 'raksasa', nama: 'Slalom raksasa Elang', waktu: 120, sah: true, medali: null, acuan: { emas: 105, perak: 117, perunggu: 141 } }));
  await satu('papan hasil', 1);
  await p.evaluate(() => window.__uji.ui.ganti('foto'));
  await kosong('mode foto');
  await p.evaluate(() => { window.__uji.ui.ganti('main'); window.__uji.ui.ganti('jeda'); });
  await tekan('bawah');

  // Aktif lagi: penandanya lepas, lalu Tab, klik, dan buka-tutup menu hanya memakai :focus.
  await lain.close();
  await p.bringToFront();
  await p.emulateFocusedPage(true);
  await aktif(true);
  await satu('jendela aktif lagi', 0);
  await p.keyboard.press('Tab');
  await satu('Tab', 0);
  await (await p.$(`.menu .papan:nth-of-type(${turunKe('Suara') + 1})`)).click();
  await satu('klik', 0);
  await tekan('kembali', 0);
  await tekan('kembali', 0);
  await tekan('jeda', 0);
  await tekan('kembali', 0);
  lulus('jendela tidak aktif: satu sorot di menu, semua panel, peta, dan hasil; tak tertinggal sesudahnya');
}

// Paling banyak dua muatan halaman per giliran Chrome.
for (const giliran of [['papan', 'xbox'], ['playstation']]) {
  await denganChrome({ defaultViewport: { width: 1280, height: 720 } }, async (browser) => {
    for (const nama of giliran) {
      const lulus = (teks) => console.log(`lulus ${nama}: ${teks}`);
      const p = await bukaHalaman(browser, `${o.url}uji/antarmuka.html?bersih&bahasa=id`);
      if (nama === 'papan') {
        await semuaLayar(p, penekan(p, nama), lulus);
        await pemetaanUlang(p, lulus);
        await batalTangkap(p, lulus);
        await hudBalapan(p, lulus);
        await keadaanTepi(p, lulus);
      } else {
        await p.evaluate((id) => window.__pasang(id), PAD[nama]);
        await semuaLayar(p, penekan(p, nama), lulus);
        assert.equal(await p.evaluate(() => window.__uji.masukan.perangkat), nama);
        await tahanPilih(p, lulus);
        await bergantian(p, nama, lulus);
        await potret(p, `lift-${nama}`);
        await jendelaTakAktif(p, nama, lulus);
        await p.evaluate(() => { window.__pads = []; });
        await langkah(p);
        assert.equal(await layar(p), 'jeda');
        lulus('controller dicabut: permainan dijeda');
      }
      assert.deepEqual(p.galat, []);
      await p.close();
    }
  });
}
