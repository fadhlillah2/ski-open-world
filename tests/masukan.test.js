import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bantuBelok, selisihKeJalur } from '../public/js/masukan/bantuan.js';
import { getarTerus, sentakan } from '../public/js/masukan/getar.js';
import { buatMasukan, jenisPad, kurva } from '../public/js/masukan/masukan.js';
import { ikonAksi, ikonNav } from '../public/js/antarmuka/ikon.js';
import { selisih, waktu } from '../public/js/antarmuka/format.js';
import { bacaWaktu, buatSetelan, catatWaktu, medaliBerikut, medaliUntuk } from '../public/js/antarmuka/setelan.js';
import { simpananBrowser } from '../public/js/masukan/simpanan.js';
import { tataPeta } from '../public/js/antarmuka/panorama.js';
import { buatSki } from '../public/js/fisika/ski.js';
import { AKSI, muatPeta, pasangKode, petaBawaan } from '../public/js/masukan/peta-tombol.js';

const DT = 1 / 60;

function simpananPalsu(isi = {}) {
  return { getItem: (k) => isi[k] ?? null, setItem: (k, v) => { isi[k] = v; }, isi };
}

function padPalsu({ index = 0, id = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)' } = {}) {
  const getar = [];
  return {
    index, id, connected: true, mapping: 'standard', getar,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    vibrationActuator: { playEffect: async (_, opsi) => { getar.push(opsi); }, reset: async () => {} },
    tekan(i, value = 1) { this.buttons[i] = { pressed: value > 0.1, value }; },
  };
}

function siapkan({ mode = 'main', simpan = simpananPalsu() } = {}) {
  const target = new EventTarget();
  const pads = [];
  const m = buatMasukan({ target, ambilPad: () => pads, simpan });
  m.aturMode(mode);
  const kirim = (nama, code, lain = {}) => target.dispatchEvent(Object.assign(new Event(nama, { cancelable: true }), { code, ...lain }));
  const maju = (detik) => { for (let t = 0; t < detik; t += DT) m.langkah(DT); return m.keadaan; };
  return { m, pads, simpan, target, turun: (c, l) => kirim('keydown', c, l), naik: (c) => kirim('keyup', c), kirim, maju };
}

test('kurva stik: nol di zona mati, penuh sebelum ujung, ganjil dan naik', () => {
  assert.equal(kurva(0.11), 0);
  assert.equal(kurva(0.97), 1);
  assert.equal(kurva(-0.6), -kurva(0.6));
  let lalu = 0;
  for (let v = 0.13; v < 1; v += 0.01) {
    assert.ok(kurva(v) >= lalu);
    lalu = kurva(v);
  }
});

test('keyboard: belok naik bertahap dan kembali ke nol saat dilepas', () => {
  const { turun, naik, maju } = siapkan();
  turun('KeyD');
  assert.ok(maju(DT / 2).belok < 0.2);
  assert.equal(maju(0.4).belok, 1);
  naik('KeyD');
  turun('ArrowLeft');
  assert.equal(maju(0.6).belok, -1);
  naik('ArrowLeft');
  assert.equal(maju(0.4).belok, 0);
});

test('W mendorong saat pelan dan menjongkok saat kencang', () => {
  const { m, turun, maju } = siapkan();
  turun('KeyW');
  m.aturKonteks({ laju: 1 });
  assert.deepEqual([maju(0.4).dorong, m.keadaan.tekuk], [1, 0]);
  m.aturKonteks({ laju: 12 });
  assert.deepEqual([maju(0.4).dorong, m.keadaan.tekuk], [0, 1]);
});

test('ketukan yang lebih pendek dari satu frame tetap terbaca, sekali saja', () => {
  const { m, turun, naik, maju } = siapkan();
  turun('KeyE');
  naik('KeyE');
  assert.equal(maju(DT / 2).interaksi, true);
  assert.equal(m.langkah(DT).interaksi, false);
});

test('gundukan: arah belok dan jongkok yang ditahan bukan trik; tekanan baru di lontaran panjang adalah trik', () => {
  const { m, turun, naik, maju } = siapkan();
  m.aturKonteks({ laju: 15 });
  turun('KeyW');
  turun('KeyD');
  maju(1);
  m.aturKonteks({ laju: 15, diUdara: true, udara: { sisa: 1 } });
  let k = maju(0.5);
  assert.deepEqual([k.belok, k.tekuk, k.putar, k.salto], [0, 0, 0, 0]);
  naik('KeyD');
  naik('KeyW');
  maju(0.1);
  for (const c of ['KeyA', 'KeyS', 'KeyK']) turun(c);
  k = maju(DT / 2);
  assert.deepEqual([k.putar, k.salto, k.grab], [-1, -1, 'safety']);
  m.aturKonteks({ laju: 15, diUdara: true, udara: { sisa: 0.2 } });
  assert.equal(maju(DT / 2).putar, 0);
});

test('gundukan panjang: belok yang ditahan bukan putaran, dengan papan, D-pad, maupun stik; tekanan baru membukanya', () => {
  for (const cara of ['papan', 'D-pad', 'stik']) {
    const { m, pads, turun, naik, maju } = siapkan(), pad = padPalsu();
    pads.push(pad);
    const belok = (ya) => (cara === 'papan' ? (ya ? turun : naik)('KeyD') : cara === 'stik' ? pad.axes[0] = Number(ya) : pad.tekan(15, Number(ya)));
    m.aturKonteks({ laju: 15 });
    belok(true);
    assert.equal(maju(1).belok, 1, cara);
    m.aturKonteks({ laju: 15, diUdara: true, udara: { sisa: 1 } });
    assert.equal(maju(0.3).putar, 0, `${cara} ditahan`);
    belok(false);
    maju(DT / 2);
    belok(true);
    assert.equal(maju(DT / 2).putar, 1, `${cara} ditekan lagi`);
  }
});

test('lompatan disengaja membawa putaran dan salto yang ditekan selama ancang-ancang, bukan jongkok sebelumnya', () => {
  const { m, turun, naik, maju } = siapkan();
  const udara = { laju: 15, diUdara: true, udara: { sisa: 1 } };
  m.aturKonteks({ laju: 15 });
  turun('KeyW');
  maju(0.3);
  turun('Space');
  turun('KeyD');
  assert.deepEqual([maju(0.5).lompat, m.keadaan.tekuk], [true, 1]);
  naik('Space');
  maju(0.1);
  m.aturKonteks(udara);
  assert.deepEqual([maju(DT / 2).putar, m.keadaan.salto], [1, 0]);
  m.aturKonteks({ laju: 15 });
  naik('KeyW');
  naik('KeyD');
  maju(1);
  turun('Space');
  maju(0.1);
  turun('KeyS');
  assert.equal(maju(0.2).rem, 0);
  naik('Space');
  m.aturKonteks(udara);
  assert.equal(maju(DT / 2).salto, -1);
});

test('controller: pelatuk analog, stik, konteks tombol X, dan jenis perangkat', () => {
  const { m, pads, maju, turun } = siapkan();
  const pad = padPalsu();
  pads.push(pad);
  m.aturKonteks({ laju: 15 });
  pad.axes[0] = 0.6;
  pad.tekan(7, 0.5);
  pad.tekan(2);
  let k = maju(0.2);
  assert.equal(m.perangkat, 'xbox');
  assert.ok(k.belok > 0.2 && k.belok < 0.6 && k.tekuk > 0.2 && k.tekuk < 0.6);
  assert.deepEqual([k.dorong, k.grab], [1, null]);
  m.aturKonteks({ diUdara: true, udara: { sisa: 1 } });
  k = maju(0.2);
  assert.deepEqual([k.dorong, k.grab], [0, 'mute']);
  turun('KeyA');
  assert.equal(m.perangkat, 'papan');
  assert.equal(jenisPad('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'playstation');
});

test('cabut-pasang controller aman, termasuk daftar berlubang', () => {
  const { m, pads, maju } = siapkan();
  const kabar = [];
  m.dengar('cabut', () => kabar.push('cabut'));
  pads.push(null, padPalsu({ index: 1 }));
  pads[1].axes[0] = 1;
  assert.equal(maju(0.1).belok, 1);
  pads[1] = null;
  assert.equal(maju(0.4).belok, 0);
  assert.deepEqual([kabar, m.perangkat], [['cabut'], 'papan']);
  pads[1] = padPalsu({ index: 1, id: 'Sony DualShock 4' });
  pads[1].tekan(0);
  assert.equal(maju(0.1).lompat, true);
  assert.equal(m.perangkat, 'playstation');
});

test('kehilangan fokus melepas semua tombol', () => {
  const { turun, kirim, maju } = siapkan();
  turun('KeyS');
  assert.equal(maju(0.3).rem, 1);
  kirim('blur');
  assert.equal(maju(DT / 2).rem, 0);
});

test('menu: arah stik mengulang, tombol ditahan dari permainan tidak ikut memilih', () => {
  const { m, pads, maju } = siapkan();
  const pad = padPalsu();
  pads.push(pad);
  pad.tekan(0);
  maju(0.1);
  m.aturMode('menu');
  m.langkah(DT);
  assert.deepEqual(m.nav, []);
  pad.tekan(0, 0);
  pad.axes[1] = 1;
  let n = 0;
  for (let t = 0; t < 0.8; t += DT) { m.langkah(DT); n += m.nav.filter((a) => a === 'bawah').length; }
  assert.ok(n >= 4 && n <= 6, `mengulang ${n} kali`);
  pad.axes[1] = 0;
  pad.tekan(1);
  m.langkah(DT);
  assert.deepEqual(m.nav, ['kembali']);
});

test('tombol controller yang ditahan saat menu ditutup baru berlaku sesudah dilepas penuh', () => {
  const { m, pads, maju } = siapkan({ mode: 'menu' }), pad = padPalsu();
  m.aturKonteks({ laju: 15 });
  pads.push(pad);
  pad.tekan(0);
  pad.tekan(7);
  maju(0.1);
  m.aturMode('main');
  let k = maju(0.3);
  assert.deepEqual([k.lompat, k.tekuk], [false, 0]);
  // Pelatuk yang sedang dilepas melewati nilai tengah; itu belum tekanan baru.
  pad.tekan(0, 0);
  pad.tekan(7, 0.4);
  assert.equal(maju(DT).tekuk, 0);
  pad.tekan(7, 0);
  maju(DT);
  pad.tekan(0);
  pad.tekan(7);
  k = maju(DT);
  assert.deepEqual([k.lompat, k.tekuk], [true, 1]);
  // Tombol yang baru ditekan sesudah menu tertutup langsung berlaku.
  pad.tekan(0, 0);
  m.aturMode('menu');
  maju(0.1);
  m.aturMode('main');
  pad.tekan(0);
  assert.equal(maju(DT).lompat, true);
});

test('menu: keyboard dan mode foto', () => {
  const { m, turun, maju } = siapkan({ mode: 'menu' });
  for (const k of ['ArrowDown', 'Enter', 'Escape']) turun(k);
  m.langkah(DT);
  assert.deepEqual(m.nav, ['bawah', 'pilih', 'kembali']);
  m.aturMode('foto');
  turun('ArrowRight');
  assert.equal(maju(0.1).kameraX, 1);
});

test('menu: Enter di tautan yang dicapai dengan Tab dibiarkan ke browser, di tempat lain tetap memilih', () => {
  const { m, target, turun, naik, maju } = siapkan({ mode: 'menu' });
  const enter = () => { const tetap = turun('Enter', { key: 'Enter' }); maju(DT); naik('Enter'); return [tetap, [...m.nav]]; };
  target.closest = () => target;
  assert.deepEqual(enter(), [true, []]);
  target.closest = () => null;
  assert.deepEqual(enter(), [false, ['pilih']]);
});

test('rem dan jongkok yang ditekan saat ski terlontar sebentar langsung berlaku begitu mendarat', () => {
  // Lereng 8 derajat dengan undakan setengah meter yang melontarkan ski sekejap.
  const medan = {
    tinggi: (x, z) => z * Math.tan(8 * Math.PI / 180) - 0.5 * Math.min(1, Math.max(0, -z - 20)),
    permukaan: (x, z, o) => Object.assign(o, { giling: 1, bubuk: 0, gundukan: 0, es: 0, batu: 0 }),
  };
  const { m, turun } = siapkan(), ski = buatSki({ medan });
  ski.taruh(0, 0, 0, 7);
  const main = () => { m.aturKonteks(ski.keadaan); ski.langkah(DT, m.langkah(DT)); };
  for (let i = 0; !ski.keadaan.diUdara; i++) { assert.ok(i < 600, 'ski tak pernah terlontar'); main(); }
  turun('KeyS');
  main();
  assert.ok(ski.keadaan.diUdara, 'S ditekan sebelum mendarat');
  for (let t = 0; t < 4; t += DT) main();
  assert.ok(!ski.keadaan.jatuh && ski.keadaan.laju < 0.5, `laju ${ski.keadaan.laju.toFixed(1)} m/dtk sesudah empat detik mengerem`);

  const w = siapkan();
  w.m.aturKonteks({ laju: 15, diUdara: true, udara: { sisa: 0.1 } });
  w.turun('KeyW');
  w.maju(0.05);
  w.m.aturKonteks({ laju: 15 });
  assert.equal(w.maju(0.4).tekuk, 1);
});

test('salto ditekan-tahan di udara tetap jalan; melepas ancang-ancang di salju tidak memunculkan rem', () => {
  const { m, turun, naik, maju } = siapkan();
  m.aturKonteks({ laju: 15, diUdara: true, udara: { sisa: 1 } });
  maju(0.1);
  turun('KeyS');
  assert.equal(maju(0.5).salto, -1);
  m.aturKonteks({ laju: 15 });
  assert.equal(maju(0.3).rem, 1);
  naik('KeyS');
  maju(0.5);

  turun('Space');
  maju(0.1);
  turun('KeyS');
  maju(0.4);
  naik('KeyS');
  for (let i = 0; i < 10; i++) assert.equal(m.langkah(DT).rem, 0, 'pulsa rem sesudah S dilepas');

  // Lompat dilepas tanpa lepas landas: S yang masih ditahan kembali menjadi rem.
  turun('KeyS');
  maju(0.1);
  naik('Space');
  assert.equal(maju(1).rem, 1);
});

test('arah yang masih ditahan saat layar terbuka baru menggeser fokus sesudah dilepas', () => {
  const s = siapkan(), nav = [];
  const main = (detik, tiap = () => {}) => { nav.length = 0; for (let t = 0; t < detik; t += DT) { tiap(); s.m.langkah(DT); nav.push(...s.m.nav); } return [...nav]; };
  s.turun('KeyS');
  main(0.3);
  s.m.aturMode('menu');
  assert.deepEqual(main(1, () => s.turun('KeyS', { repeat: true })), [], 'keyboard masih ditahan');
  s.naik('KeyS');
  s.turun('KeyS');
  assert.deepEqual(main(0.1, () => s.turun('KeyS', { repeat: true })).slice(0, 2), ['bawah', 'bawah'], 'tekanan baru mengulang seperti biasa');
  s.naik('KeyS');

  for (const [cara, tahan, lepas] of [
    ['stik', (p) => { p.axes[1] = 1; }, (p) => { p.axes[1] = 0; }],
    ['d-pad', (p) => p.tekan(13), (p) => p.tekan(13, 0)],
  ]) {
    const p = padPalsu();
    s.pads[0] = p;
    s.m.aturMode('main');
    tahan(p);
    main(0.3);
    s.m.aturMode('menu');
    assert.deepEqual(main(1), [], `${cara} masih ditahan`);
    lepas(p);
    main(0.1);
    tahan(p);
    assert.deepEqual(main(0.1), ['bawah'], cara);
    lepas(p);
    main(0.1);
  }
});

test('dua controller aktif bersamaan: satu tekanan terbaca sekali, dan yang kedua dipakai sesudah yang pertama diam', () => {
  const { m, pads } = siapkan({ mode: 'menu' });
  pads.push(padPalsu(), padPalsu({ index: 1, id: 'DualSense Wireless Controller (Vendor: 054c Product: 0ce6)' }));
  for (const p of pads) p.tekan(0);
  const nav = [];
  for (let i = 0; i < 60; i++) { m.langkah(DT); nav.push(...m.nav); }
  assert.deepEqual([nav, m.perangkat], [['pilih'], 'xbox']);
  pads[0].tekan(0, 0);
  m.langkah(DT);
  assert.deepEqual([m.perangkat, m.nav], ['playstation', ['pilih']]);
});

test('controller berpemetaan tak standar diabaikan dan dikabarkan sekali', () => {
  const { m, pads, maju, target } = siapkan(), kabar = [];
  for (const nama of ['perangkat', 'pasang', 'asing']) m.dengar(nama, () => kabar.push(nama));
  const p = Object.assign(padPalsu({ id: 'USB Gamepad (Vendor: 0079 Product: 0006)' }), { mapping: '', axes: [0, 0, -1, 0, 0, -1] });
  pads.push(p);
  target.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: p }));
  assert.equal(maju(0.5).kameraX, 0);
  assert.deepEqual([m.perangkat, kabar], ['papan', ['asing']]);
});

test('tombol yang masih ditahan sejak memilih baris Kendali tidak terpasang; Ctrl dan Alt ditolak dengan kabar', { timeout: 5000 }, async () => {
  const { m, turun } = siapkan({ mode: 'menu' }), kabar = [];
  m.dengar('ditolak', () => kabar.push('ditolak'));
  const tunggu = m.tangkap('papan', 'lompat');
  turun('Enter', { repeat: true });
  assert.ok(m.menangkap, 'Enter ulangan terpasang');
  turun('ControlLeft', { ctrlKey: true });
  turun('AltRight', { altKey: true });
  assert.deepEqual([m.menangkap, kabar], [true, ['ditolak', 'ditolak']]);
  turun('KeyJ');
  assert.equal(await tunggu, 'KeyJ');
});

test('roda dan seretan mouse: hasilnya sama di laju frame berapa pun dan tak ada yang hilang', () => {
  const seret = (fps, n) => {
    const { m, kirim } = siapkan();
    let sudut = 0;
    kirim('pointerdown', '', { clientX: 0, clientY: 0, buttons: 1 });
    for (let i = 1; i <= n; i++) { kirim('pointermove', '', { clientX: 600 * i / n, clientY: 0, buttons: 1 }); sudut += m.langkah(1 / fps).seretX; }
    return sudut + m.langkah(1 / fps).seretX;
  };
  const pelan = seret(60, 100);
  assert.ok(Math.abs(pelan - 600 / 720 * 2.2) < 1e-6, `${pelan}`);
  for (const [fps, n] of [[60, 3], [30, 5], [144, 12], [300, 40]]) assert.ok(Math.abs(seret(fps, n) - pelan) < 1e-6, `${fps} fps, ${n} frame: ${seret(fps, n)} lawan ${pelan}`);

  const roda = (fps, takik, lain = { deltaY: -100 }) => {
    const { m, kirim } = siapkan({ mode: 'foto' });
    let maju = 0;
    for (let i = 0; i < takik; i++) kirim('wheel', '', lain);
    for (let i = 0; i < fps * 3; i++) { const { zoom } = m.langkah(1 / fps); assert.ok(Math.abs(zoom) <= 1); maju += zoom / fps; }
    return maju;
  };
  assert.ok(roda(60, 1) > 0.1, `satu takik hanya ${roda(60, 1)} detik gerak penuh`);
  for (const fps of [30, 144]) assert.ok(Math.abs(roda(fps, 1) - roda(60, 1)) < 1e-6);
  assert.ok(Math.abs(roda(60, 3) - 3 * roda(60, 1)) < 1e-6, 'tiga takik tiga kali lipat');
  assert.ok(Math.abs(roda(60, 1, { deltaY: -3, deltaMode: 1 }) - roda(60, 1)) < 1e-6, 'takik dalam satuan baris (Firefox)');
});

test('mouse digeser tanpa tombol ditekan tidak memutar kamera, juga sesudah klik kanan', () => {
  const { m, kirim } = siapkan();
  kirim('pointerdown', '', { clientX: 0, clientY: 0, button: 2, buttons: 2 });
  kirim('pointermove', '', { clientX: 50, clientY: 0, buttons: 0 });
  assert.equal(m.langkah(DT).seretX, 0);
  kirim('pointermove', '', { clientX: 90, clientY: 0, buttons: 0 });
  assert.equal(m.langkah(DT).seretX, 0);
});

test('pemetaan ulang tersimpan, menukar tombol yang bentrok, dan bisa dibatalkan', async () => {
  const { m, simpan, turun, maju } = siapkan({ mode: 'menu' });
  const tunggu = m.tangkap('papan', 'rem');
  turun('Space');
  assert.equal(await tunggu, 'Space');
  const peta = muatPeta(simpan);
  assert.deepEqual([peta.papan.rem, peta.papan.lompat], [['Space'], ['KeyS']]);
  m.aturMode('main');
  turun('Space');
  assert.deepEqual([maju(0.3).rem, m.keadaan.lompat], [1, false]);
  const batal = m.tangkap('papan', 'rem');
  turun('Escape');
  assert.equal(await batal, null);
  assert.deepEqual(m.peta.papan.rem, ['Space']);
});

test('menutup menu, pindah layar, atau mengeklik membatalkan penangkapan tombol', { timeout: 5000 }, async () => {
  for (const jenis of ['papan', 'pad']) {
    for (const [cara, batal] of [['tutup', (s) => s.m.aturMode('main')], ['pindah layar', (s) => s.m.aturMode('menu')], ['klik', (s) => s.kirim('pointerdown')]]) {
      const s = siapkan({ mode: 'menu' }), { m, turun, maju } = s;
      const tunggu = m.tangkap(jenis, 'rem');
      batal(s);
      assert.equal(m.menangkap, false, `${jenis}: ${cara}`);
      assert.equal(await tunggu, null);
      m.aturMode('main');
      m.aturKonteks({ laju: 15 });
      turun('KeyD');
      assert.equal(maju(0.4).belok, 1);
      assert.deepEqual(m.peta, petaBawaan());
    }
  }
});

test('menukar tombol controller tidak meninggalkan aksi kosong atau bentrok sekonteks', () => {
  const konteks = Object.fromEntries(AKSI.map((a) => [a.id, a.konteks]));
  for (const { id } of AKSI) {
    for (let kode = 0; kode < 16; kode++) {
      if (kode === 9) continue;
      const peta = petaBawaan();
      pasangKode(peta, 'pad', id, kode);
      const isi = Object.entries(peta.pad);
      assert.deepEqual(peta.pad[id], [kode]);
      for (const [a, daftar] of isi) {
        assert.ok(daftar.length && daftar.every(Number.isInteger), `${id}=${kode}: ${a} kosong`);
        for (const [b, lain] of isi) {
          if (a >= b || (konteks[a] && konteks[b] && konteks[a] !== konteks[b])) continue;
          assert.ok(!daftar.some((k) => lain.includes(k)), `${id}=${kode}: ${a} bentrok ${b}`);
        }
      }
    }
  }
});

test('setiap aksi bekerja dari semua tombol bawaannya, di keyboard dan di controller', () => {
  const HASIL = {
    belokKiri: (k) => k.belok === -1, belokKanan: (k) => k.belok === 1, tekuk: (k) => k.tekuk === 1, rem: (k) => k.rem === 1,
    lompat: (k) => k.lompat, dorong: (k) => k.dorong === 1,
    grab1: (k) => k.grab === 'mute', grab2: (k) => k.grab === 'safety', grab3: (k) => k.grab === 'japan', grab4: (k) => k.grab === 'tail',
    interaksi: (k) => k.interaksi, ulang: (k) => k.ulang, peta: (k) => k.peta, film: (k) => k.film, jeda: (k) => k.jeda,
  };
  const bawaan = petaBawaan();
  bawaan.papan.jeda = ['Escape'];
  bawaan.pad.jeda = [9];
  for (const { id, konteks } of [...AKSI, { id: 'jeda' }]) {
    for (const jenis of ['papan', 'pad']) for (const kode of bawaan[jenis][id]) {
      const { m, pads, turun, naik } = siapkan(), pad = padPalsu(), ket = `${id} lewat ${jenis} ${kode}`;
      pads.push(pad);
      m.aturKonteks(konteks === 'udara' ? { laju: 15, diUdara: true, udara: { sisa: 1 } } : { laju: 15 });
      const kena = () => { let ya = false; for (let t = 0; t < 0.4; t += DT) ya = HASIL[id](m.langkah(DT)) || ya; return ya; };
      assert.equal(kena(), false, `${ket}: menyala sebelum ditekan`);
      if (jenis === 'papan') turun(kode); else pad.tekan(kode);
      assert.equal(kena(), true, `${ket}: tidak bekerja`);
      if (jenis === 'papan') naik(kode); else pad.tekan(kode, 0);
      kena();
      assert.equal(kena(), false, `${ket}: tetap menyala sesudah dilepas`);
    }
  }
});

test('menu: setiap perintah navigasi ada di keyboard dan di controller', () => {
  const NAV = [
    ['atas', 'ArrowUp', 12], ['bawah', 'ArrowDown', 13], ['kiri', 'ArrowLeft', 14], ['kanan', 'ArrowRight', 15],
    ['pilih', 'Enter', 0], ['kembali', 'Escape', 1], ['tabKiri', 'KeyQ', 4], ['tabKanan', 'KeyE', 5], ['peta', 'KeyM', 8],
  ];
  for (const [arah, kunci, tombol] of NAV) {
    const { m, pads, turun } = siapkan({ mode: 'menu' }), pad = padPalsu();
    turun(kunci);
    m.langkah(DT);
    assert.deepEqual(m.nav, [arah], kunci);
    pads.push(pad);
    pad.tekan(tombol);
    m.langkah(DT);
    assert.deepEqual(m.nav, [arah], `tombol ${tombol}`);
  }
});

test('peta: seluruh resor terlihat di samping panel daftar, di jendela lebar, persegi, dan kecil', () => {
  for (const [l, t, kiri] of [[1280, 720, 270], [1920, 945, 480], [2560, 1080, 540], [3840, 1080, 540], [900, 900, 300], [800, 600, 270], [800, 600, 345], [1280, 720, 465]]) {
    const { skala, x, y } = tataPeta(l, t, kiri, 20), nama = `${l}x${t}`;
    // Resor digambar di 520..1490 kali 95..745 dari lukisan 1600x900.
    assert.ok(x + 520 * skala >= kiri - 0.01 && x + 1490 * skala <= l - 19.99, `${nama}: mendatar`);
    assert.ok(y + 95 * skala >= 19.99 && y + 745 * skala <= t - 19.99, `${nama}: tegak`);
  }
  assert.deepEqual(tataPeta(1280, 720, 270, 20), { skala: 0.8, x: 0, y: 0 });
  // Jendela yang hampir habis oleh panel: cakram nomor jalur (32 satuan) tetap selebar 14 px, dan resor mulai di tepi panel.
  for (const [l, t, kiri] of [[480, 800, 344], [420, 700, 344], [380, 700, 344], [360, 640, 344], [600, 300, 344]]) {
    const { skala, x } = tataPeta(l, t, kiri, 20);
    assert.ok(skala * 32 >= 14, `${l}x${t}: skala ${skala.toFixed(3)}`);
    assert.ok(Math.abs(x + 520 * skala - kiri) < 0.01, `${l}x${t}: resor di ${(x + 520 * skala).toFixed(0)}`);
  }
});

test('petunjuk tombol ikut perangkat yang dipakai dan pemetaan ulang', async () => {
  const label = (svg) => svg.match(/aria-label="([^"]+)"/)[1];
  const baca = (m) => [...['lompat', 'interaksi', 'belokKiri', 'tekuk', 'peta'].map((a) => label(ikonAksi(m, a))), ...['pilih', 'kembali', 'jeda'].map((n) => label(ikonNav(m.perangkat, n)))];
  const PAPAN = ['tombol Spasi', 'tombol E', 'tombol A', 'tombol W', 'tombol M', 'tombol Enter', 'tombol Esc', 'tombol Esc'];
  const PAD = {
    'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)': ['tombol A', 'tombol Y', 'stik kiri', 'tombol RT', 'tombol View', 'tombol A', 'tombol B', 'tombol Menu'],
    'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)': ['tombol silang', 'tombol segitiga', 'stik kiri', 'tombol R2', 'tombol Create', 'tombol silang', 'tombol lingkaran', 'tombol Options'],
  };
  for (const [id, tulisan] of Object.entries(PAD)) {
    const { m, pads, turun, maju } = siapkan(), pad = padPalsu({ id });
    pads.push(pad);
    maju(0.1);
    assert.deepEqual(baca(m), PAPAN);
    pad.tekan(0);
    maju(0.1);
    assert.deepEqual(baca(m), tulisan);
    for (const { id: aksi } of AKSI) assert.ok(label(ikonAksi(m, aksi)), aksi);
    const tunggu = m.tangkap('pad', 'lompat');
    pad.tekan(4);
    m.langkah(DT);
    assert.equal(await tunggu, 4);
    assert.equal(label(ikonAksi(m, 'lompat')), m.perangkat === 'xbox' ? 'tombol LB' : 'tombol L1');
    pad.tekan(0, 0);
    pad.tekan(4, 0);
    turun('KeyD');
    assert.deepEqual(baca(m), PAPAN);
    const papan = m.tangkap('papan', 'lompat');
    turun('KeyG');
    await papan;
    assert.equal(label(ikonAksi(m, 'lompat')), 'tombol G');
  }
});

test('simpanan rusak kembali ke bawaan', () => {
  assert.deepEqual(muatPeta(simpananPalsu({ 'ski.tombol.1': '{rusak' })), petaBawaan());
  assert.deepEqual(muatPeta(simpananPalsu({ 'ski.tombol.1': '{"pad":{"rem":["x"]},"papan":{"rem":[3]}}' })), petaBawaan());
});

test('simpanan tombol yang tak bisa dipasang lewat menu juga ditolak saat dimuat; yang sah tetap dipakai', () => {
  const muat = (isi) => muatPeta(simpananPalsu({ 'ski.tombol.1': JSON.stringify(isi) }));
  for (const [jenis, kode] of [...['Escape', 'ControlLeft', 'AltRight', 'MetaLeft'].map((k) => ['papan', k]), ['pad', 9]]) {
    assert.deepEqual(muat({ [jenis]: { lompat: [kode] } }), petaBawaan(), `${kode}`);
  }
  assert.deepEqual(muat({ papan: { belokKiri: ['KeyD'], belokKanan: ['KeyD'] }, pad: { rem: [0] } }), petaBawaan(), 'satu tombol untuk dua aksi sekonteks');
  const sah = petaBawaan();
  pasangKode(sah, 'papan', 'belokKiri', 'KeyD');
  pasangKode(sah, 'pad', 'grab1', 0);
  assert.deepEqual(muat(sah), sah);
});

test('penyimpanan yang diblokir browser: masukan dan setelan jalan dengan bawaan', () => {
  const asli = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('diblokir', 'SecurityError'); } });
  try {
    assert.deepEqual(buatMasukan({ target: new EventTarget(), ambilPad: () => [] }).peta, petaBawaan());
    const s = buatSetelan();
    s.ubah('kondisi', 'senja');
    assert.equal(s.isi.kondisi, 'senja');
  } finally {
    if (asli) Object.defineProperty(globalThis, 'localStorage', asli); else delete globalThis.localStorage;
  }
});

test('getar mengikuti selip, menyentak saat mendarat, dan berhenti di menu', () => {
  assert.deepEqual(getarTerus({ laju: 20, selip: 5, g: 1, diUdara: true }), { kuat: 0, lemah: 0 });
  assert.ok(getarTerus({ laju: 20, selip: 4, g: 1.5, tanah: { es: 1 } }).lemah > getarTerus({ laju: 20, selip: 0.3, g: 1 }).lemah);
  assert.ok(sentakan({ jenis: 'mendarat', vn: 8 })[0] > sentakan({ jenis: 'mendarat', vn: 1 })[0]);
  const { m, pads, maju } = siapkan();
  const pad = padPalsu();
  pads.push(pad);
  pad.tekan(0);
  maju(0.1);
  m.getar(DT, { laju: 20, kejadian: [{ jenis: 'jatuh', laju: 15 }] });
  assert.equal(pad.getar.at(-1).strongMagnitude, 1);
  maju(1);
  for (let i = 0; i < 60; i++) m.getar(DT, { laju: 0, kejadian: [] });
  m.getar(DT, { laju: 0, kejadian: [] }, [{ jenis: 'gerbang', nomor: 3 }, { jenis: 'selisih', detik: 1 }]);
  assert.equal(pad.getar.at(-1).weakMagnitude, 0.6, 'gerbang balapan');
  assert.ok(sentakan({ jenis: 'tabrak', keras: 9 })[0] > 2 * sentakan({ jenis: 'tabrak', keras: 2 })[0]);
  m.aturMode('menu');
  const n = pad.getar.length;
  m.getar(DT, { laju: 20, selip: 5, g: 1, kejadian: [{ jenis: 'jatuh' }] });
  assert.equal(pad.getar.length, n);
});

test('bantuan belok menuntun ke arah jalur dan mengalah pada pemain', () => {
  const garis = [[0, 0], [0, -50], [0, -100]];
  // Menghadap -Z (arah 0) di sebelah kiri garis: harus ke kanan.
  assert.ok(selisihKeJalur(garis, -10, -20, 0) > 0);
  assert.ok(selisihKeJalur(garis, 10, -20, 0) < 0);
  assert.equal(selisihKeJalur(garis, 200, -20, 0), null);
  assert.ok(bantuBelok(0, 0.5, 10) > 0);
  assert.equal(bantuBelok(-1, 0.5, 10), -1);
});

test('setelan tersimpan, nilai tidak sah ditolak, dan gerak dikurangi bila sistem memintanya', () => {
  const simpan = simpananPalsu();
  const s = buatSetelan({ simpan });
  const kabar = [];
  s.dengar((...a) => kabar.push(a.slice(0, 2)));
  s.ubah('kondisi', 'senja');
  s.ubah('kondisi', 'senja');
  assert.deepEqual(kabar, [['kondisi', 'senja']]);
  assert.throws(() => s.ubah('kondisi', 'badai'));
  assert.throws(() => s.ubah('blur', 2));
  assert.equal(buatSetelan({ simpan }).isi.kondisi, 'senja');
  assert.equal(buatSetelan({ simpan: simpananPalsu({ 'ski.setelan.1': '{"kondisi":"x","blur":"y"}' }) }).isi.kondisi, 'pagi');
  assert.deepEqual([buatSetelan({ simpan: simpananPalsu(), kurangiGerak: true }).isi.blur, s.isi.blur], [0, 1]);
});

test('nilai dari URL berlaku di halaman ini saja: yang tersimpan hanya kunci yang dipilih pemain', () => {
  const simpan = simpananPalsu({ 'ski.setelan.1': '{"kondisi":"salju","rupa":"jernih"}' }), s = buatSetelan({ simpan, kurangiGerak: true });
  Object.assign(s.isi, { kondisi: 'senja', rupa: 'saku', mutu: 'ringan' }); // main.js dengan ?cuaca=senja&rupa=saku&mutu=ringan
  s.ubah('suaraUtama', 0.3);
  const { kondisi, rupa, mutu, suaraUtama, guncangan } = buatSetelan({ simpan }).isi;
  assert.deepEqual([kondisi, rupa, mutu, suaraUtama, guncangan], ['salju', 'jernih', 'tinggi', 0.3, 1]);
  s.ubah('kondisi', 'senja'); // dipilih di menu walau sudah berlaku
  assert.equal(buatSetelan({ simpan }).isi.kondisi, 'senja');
  assert.equal(buatSetelan({ simpan }).isi.mutu, 'tinggi');
});

test('bahasa ikut browser sampai pemain memilih, dan pilihannya tersimpan', () => {
  const simpan = simpananPalsu(), bahasa = (bahasaBrowser) => buatSetelan({ simpan, bahasaBrowser }).isi.bahasa;
  assert.deepEqual([undefined, 'id', 'id-ID', 'en-US', 'fr', 'idn'].map(bahasa), ['id', 'id', 'id', 'en', 'en', 'en']);
  buatSetelan({ simpan }).ubah('bahasa', 'en');
  assert.equal(bahasa('id-ID'), 'en');
  assert.throws(() => buatSetelan({ simpan }).ubah('bahasa', 'fr'));
});

test('paket pakaian tersimpan, dan memilih warna satuan beralih ke pilihan sendiri', () => {
  const simpan = simpananPalsu();
  const s = buatSetelan({ simpan });
  assert.equal(s.isi.pakaian, 'biruKrem');
  s.ubah('pakaian', 'oranyeBiru');
  assert.equal(buatSetelan({ simpan }).isi.pakaian, 'oranyeBiru');
  assert.throws(() => s.ubah('pakaian', 'belang'));
  const kabar = [];
  s.dengar((nama, nilai, isi) => kabar.push([nama, nilai, isi.celana]));
  s.ubah('celana', '#1e5aa8');
  assert.deepEqual(kabar, [['celana', '#1e5aa8', '#1e5aa8'], ['pakaian', 'sendiri', '#1e5aa8']]);
  s.ubah('pakaian', 'biruKrem');
  s.ubah('celana', '#1e5aa8');
  assert.equal(buatSetelan({ simpan }).isi.pakaian, 'sendiri');
});

test('papan waktu menyimpan lima terbaik per balapan dan menandai rekor', () => {
  const simpan = simpananPalsu();
  assert.equal(catatWaktu(simpan, 'gs', 60, 1).urutan, 0);
  for (const w of [61, 62, 63, 64]) catatWaktu(simpan, 'gs', w, 1);
  assert.equal(catatWaktu(simpan, 'gs', 70, 1).urutan, -1);
  assert.equal(catatWaktu(simpan, 'gs', 59.5, 2).urutan, 0);
  assert.deepEqual(bacaWaktu(simpan, 'gs').map((c) => c.waktu), [59.5, 60, 61, 62, 63]);
  assert.deepEqual(bacaWaktu(simpan, 'slalom'), []);
  assert.deepEqual(bacaWaktu(simpananPalsu({ 'ski.waktu.1': '{"gs":[{"waktu":"x"}]}' }), 'gs'), []);
});

test('papan waktu membuang catatan rusak yang membuat papan hasil gagal ditulis', () => {
  const rusak = [{ waktu: 90, tanggal: 1e20 }, { waktu: -5, tanggal: 1 }, { waktu: 0, tanggal: 1 }, null, { waktu: '80', tanggal: 1 }];
  const simpan = simpananPalsu({ 'ski.waktu.1': JSON.stringify({ raksasa: [...rusak, { waktu: 120, tanggal: 1 }] }) });
  assert.deepEqual(bacaWaktu(simpan, 'raksasa'), [{ waktu: 120, tanggal: 1 }]);
});

test('penyimpanan diblokir atau penuh: papan waktu tetap ingat sampai tab ditutup', () => {
  const asli = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const pasang = (lain) => Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...lain });
  try {
    for (const [id, lain] of [
      ['diblokir', { get() { throw new DOMException('diblokir', 'SecurityError'); } }],
      ['penuh', { value: { getItem: () => null, setItem() { throw new DOMException('penuh', 'QuotaExceededError'); } } }],
    ]) {
      pasang(lain);
      assert.equal(catatWaktu(simpananBrowser(), id, 100).urutan, 0);
      assert.equal(catatWaktu(simpananBrowser(), id, 120).urutan, 1, `${id}: 120 bukan rekor baru`);
    }
    // Begitu penyimpanan bisa ditulis lagi, isinya pindah ke sana.
    const sungguhan = simpananPalsu();
    pasang({ value: sungguhan });
    assert.equal(catatWaktu(simpananBrowser(), 'penuh', 110).urutan, 1);
    assert.match(sungguhan.isi['ski.waktu.1'], /110/);
  } finally {
    if (asli) Object.defineProperty(globalThis, 'localStorage', asli); else delete globalThis.localStorage;
  }
});

test('medali dari waktu, dan kekurangan ke medali berikutnya tidak pernah tertulis nol', () => {
  const a = { emas: 56.89, perak: 63.72, perunggu: 76.8 };
  assert.deepEqual([56.89, 56.894, 63.72, 76.8, 76.81].map((t) => medaliUntuk(a, t)), ['emas', 'perak', 'perak', 'perunggu', null]);
  assert.equal(medaliUntuk(undefined, 10), null);
  assert.equal(medaliBerikut(a, 'emas', 50), null);
  assert.deepEqual(medaliBerikut(a, 'perak', 56.894), { nama: 'emas', detik: 0.01 });
  assert.deepEqual(medaliBerikut(a, 'perunggu', 63.83), { nama: 'perak', detik: 0.11 });
  assert.deepEqual(medaliBerikut(a, null, 80), { nama: 'perunggu', detik: 3.2 });
  assert.equal(medaliBerikut(null, null, 80), null);
});

test('tulisan waktu: koma desimal dan pembulatan tidak menghasilkan 60 detik', () => {
  assert.deepEqual([waktu(9.5), waktu(59.996), waktu(72.9), selisih(-0.42), selisih(1)], ['9,50', '1.00,00', '1.12,90', '\u22120,42', '+1,00']);
});
