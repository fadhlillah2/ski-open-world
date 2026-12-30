import test from 'node:test';
import assert from 'node:assert/strict';
import { muatMedan } from '../public/js/dunia/medan.js';
import { buatSki } from '../public/js/fisika/ski.js';
import { buatTrik, nilaiUdara, nilaiRail } from '../public/js/trik/trik.js';

const H = 1 / 60;
const medan = await muatMedan();
const KOSONG = { belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null };
const lompatan = (d) => ({ putar: 0, balik: 0, waktu: 1.2, puncak: 2, jauh: 14, grab: [], mundurAwal: false, mundur: false, ...d });

// Meluncur lurus ke fitur taman dengan laju kali laju rancangannya; udara(k) dan rel(detik) mengisi masukan.
function luncur(fitur, { kali = 1.12, udara = () => ({}), rel = () => ({}), trik = buatTrik(), detik = 6, luar = () => {} } = {}) {
  const ski = buatSki({ medan, tubuh: { kemahiran: 0.95, pemaaf: 0.8 } }), k = ski.keadaan, f = fitur, fx = -Math.sin(f.arah), fz = -Math.cos(f.arah), J = 10;
  ski.taruh(f.x - fx * J, f.z - fz * J, f.arah, (f.kecepatan ?? 7) * kali);
  const semua = [], fisika = [], info = new Set();
  for (let i = 0, t = 0; i < detik / H; i++) {
    const m = { ...KOSONG, tekuk: 0.5 }, d = (k.pos[0] - f.x) * fx + (k.pos[2] - f.z) * fz;
    m.lompat = d > -k.laju * 0.3 && d < -0.1;
    if (k.diUdara && d > -2) Object.assign(m, udara(k));
    if (k.menumpang) Object.assign(m, rel((t += H)));
    if (!k.diUdara && !k.menumpang && d > 0) m.rem = 0.3;
    ski.langkah(H, m);
    fisika.push(...k.kejadian);
    semua.push(...trik.langkah(H, k));
    if (trik.info) info.add(trik.info.status);
    luar(ski, k);
  }
  return { trik: semua, fisika, info, buku: trik };
}
const kicker = medan.taman.filter((f) => f.jenis === 'kicker').sort((a, b) => b.meja - a.meja)[0];
const kecil = medan.taman.filter((f) => f.jenis === 'kicker').sort((a, b) => a.meja - b.meja)[0];
const rel = medan.taman.filter((f) => f.jenis === 'rail').sort((a, b) => b.panjang - a.panjang)[0];
const boks = medan.taman.filter((f) => f.jenis === 'box').sort((a, b) => b.panjang - a.panjang)[0];
// Mencari laju, kuat, dan lama masukan yang mendarat, seperti pemain yang berlatih.
function cari(jenis, nama) {
  for (const f of [kicker, kecil]) for (const kali of [1.12, 1.25, 1.3, 1.35]) for (const kuat of [1, 0.6, 0.35]) for (const t of [0.1, 0.3, 0.6, 1]) for (const arah of [1, -1]) {
    const r = luncur(f, { kali, udara: (k) => (k.udara.waktu < t ? { [jenis]: kuat * arah } : {}) }), e = r.trik.find((q) => nama.test(q.nama));
    if (e && !r.trik.some((q) => q.status === 'jatuh')) return { ...r, e };
  }
  return null;
}

// Buku trik dengan keadaan pemain buatan: beri(kejadian) satu langkah, maju(detik), lompat(putaran), rel(kejadian awal, sampai s berapa).
function buatan() {
  const t = buatTrik(), semua = [], k = { kejadian: [], pos: [0, 0, 0], kec: [0, 0, -9], badan: [0, 0, 0, 1], arah: 0, mundur: false, diUdara: false, jatuh: false, udara: null, menumpang: null };
  const beri = (...e) => { k.kejadian = e; semua.push(...t.langkah(H, k)); k.kejadian = []; };
  const maju = (s, tiap = () => {}) => { for (let i = 0; i < Math.round(s / H); i++) { tiap(i * H); beri(); } };
  const terbang = (udara) => { k.diUdara = true; k.udara = { putar: 0, waktu: 1.1, puncak: 2, grab: null, ...udara }; };
  const darat = (e) => { k.diUdara = false; k.udara = null; k.pos = [0, 0, k.pos[2] - 14]; beri({ jenis: 'mendarat', waktu: 1.2, puncak: 2, putar: 0, mundur: false, bersih: true, gagal: false, ...e }, ...(e.gagal ? [{ jenis: 'jatuh' }] : [])); };
  const lompat = (putar, e = {}) => { terbang({ putar }); beri({ jenis: 'lepas_landas' }); darat({ putar, ...e }); };
  const rel = (dari, sampai, arah = 0) => { k.diUdara = false; k.udara = null; k.menumpang = { jenis: 'rail', arah, s: dari }; beri({ jenis: 'naik_rail', rail: 'rail', udara: { putar: 0 } }); maju(0.6, (d) => { k.menumpang.s = dari + (sampai - dari) * d / 0.6; }); };
  const turun = (jarak) => { k.menumpang = null; terbang({ waktu: 0.1, puncak: 0.3 }); beri({ jenis: 'turun_rail', rail: 'rail', jarak, tuntas: true }, { jenis: 'lepas_landas' }); };
  return { t, k, semua, beri, maju, terbang, darat, lompat, rel, turun };
}

test('Nama trik dari lompatan buatan', () => {
  const PI = Math.PI, n = (d) => nilaiUdara(lompatan(d))?.nama;
  assert.equal(n({}), 'Lompatan lurus');
  assert.equal(n({ putar: PI * 0.95 }), '180');
  assert.equal(n({ putar: -PI * 2.05 }), '360');
  assert.equal(n({ putar: PI * 3.1 }), '540');
  assert.equal(n({ putar: PI * 0.5 }), 'Lompatan lurus');
  assert.equal(n({ balik: -1 }), 'Backflip');
  assert.equal(n({ balik: 1 }), 'Frontflip');
  assert.equal(n({ balik: -2 }), 'Double backflip');
  assert.equal(n({ balik: 1, putar: PI }), 'Misty 540');
  assert.equal(n({ balik: -1, putar: PI }), 'Rodeo 540');
  assert.equal(n({ balik: -1, putar: 2 * PI }), 'Cork 720');
  assert.equal(n({ balik: -2, putar: 2 * PI }), 'Double cork 1080');
  assert.equal(n({ putar: 2 * PI, grab: [{ jenis: 'mute', lama: 0.5 }] }), '360 mute');
  assert.equal(n({ putar: PI, mundurAwal: true }), 'Switch 180');
  assert.equal(n({ grab: [{ jenis: 'tail', lama: 0.05 }] }), 'Lompatan lurus');
  assert.equal(nilaiUdara(lompatan({ waktu: 0.3, puncak: 0.2 })), null, 'gundukan kecil bukan trik');
});

test('Nilai naik bersama putaran, salto, lama grab, tinggi, dan jauh', () => {
  const v = (d) => nilaiUdara(lompatan(d)).nilai, PI = Math.PI;
  for (let i = 0; i < 8; i++) assert.ok(v({ putar: PI * i }) < v({ putar: PI * (i + 1) }));
  assert.ok(v({ balik: 1 }) > v({ putar: 2 * PI }) && v({ balik: 2 }) > 2 * v({ balik: 1 }));
  assert.ok(v({ balik: -1, putar: 2 * PI }) > v({ balik: -1 }) + v({ putar: 2 * PI }) - v({}));
  assert.ok(v({ grab: [{ jenis: 'mute', lama: 0.8 }] }) > v({ grab: [{ jenis: 'mute', lama: 0.3 }] }));
  assert.ok(v({ puncak: 4 }) > v({ puncak: 2 }) && v({ jauh: 25 }) > v({ jauh: 14 }) && v({ mundurAwal: true, putar: PI }) > v({ putar: PI }));
  const sikap = { lurus: 1, samping: 0, mundur: 0 }, r = (d) => nilaiRail({ rail: 'rail', jarak: 8, tuntas: true, sikap, gantiArah: 0, putarMasuk: 0, ...d });
  assert.ok(r({ sikap: { lurus: 0.1, samping: 1, mundur: 0 } }).nilai > r({}).nilai && r({ tuntas: false }).nilai < r({}).nilai);
  assert.ok(r({ gantiArah: 1 }).nilai > r({}).nilai && r({ putarMasuk: 3 * PI / 2 }).nama.startsWith('270 masuk'));
  assert.equal(r({ jarak: 0.6 }), null);
});

test('Kicker sungguhan: lurus, grab, dan putaran dikenali dari fisika', () => {
  const lurus = luncur(kicker);
  assert.equal(lurus.trik[0].nama, 'Lompatan lurus');
  assert.ok(lurus.trik[0].nilai < 300 && lurus.trik[0].puncak > 0.4 && lurus.trik[0].jauh > 4);
  assert.ok(lurus.info.has('udara'));
  const grab = luncur(kicker, { kali: 1.25, udara: (k) => ({ grab: k.udara.sisa > 0.35 ? 'mute' : null }) });
  assert.match(grab.trik[0].nama, /^Mute/);
  assert.ok(grab.trik[0].nilai > lurus.trik[0].nilai);
  for (const nama of [/^180/, /^360/]) {
    const r = cari('putar', nama);
    assert.ok(r, `${nama} tak bisa didaratkan`);
    const putar = Math.abs(r.fisika.find((e) => e.jenis === 'mendarat').putar) * 180 / Math.PI;
    assert.ok(Math.abs(putar - parseInt(r.e.nama)) < 70, `${r.e.nama}: ${putar.toFixed(0)} derajat`);
  }
});

test('Salto dan putaran miring dikenali dari kepala yang benar-benar terbalik', () => {
  // Yang jatuh pun dikenali, tetapi bernilai nol.
  const balik = luncur(kicker, { kali: 1.3, udara: () => ({ salto: -1 }) }), depan = luncur(kicker, { kali: 1.3, udara: () => ({ salto: 1 }) });
  assert.match(balik.trik[0].nama, /backflip$/i); assert.match(depan.trik[0].nama, /frontflip$/i);
  const miring = luncur(kicker, { kali: 1.3, udara: (k) => (k.udara.waktu < 0.7 ? { salto: -1, putar: 0.8 } : {}) });
  assert.match(miring.trik[0].nama, /cork|rodeo/i);
  const mendarat = cari('salto', /^(Back|Front)flip$/);
  assert.ok(mendarat, 'salto tak bisa didaratkan'); assert.ok(mendarat.e.nilai > 400);
});

test('Jatuh menggugurkan nilai, juga sesaat sesudah mendarat', () => {
  const r = luncur(kecil, { udara: (k) => (k.udara.waktu < 0.35 ? { salto: 1 } : {}) }); // salto berhenti di tengah jalan
  assert.ok(r.fisika.some((e) => e.jenis === 'jatuh'));
  assert.ok(r.trik.length && r.trik.every((e) => e.status !== 'jatuh' || e.nilai === 0));
  assert.equal(r.trik.at(-1).status, 'jatuh');
  // Keadaan buatan: mendarat bersih lalu jatuh 0,3 detik kemudian. Trik yang batal tidak ikut menurunkan nilai ulangannya.
  const q = buatan();
  q.lompat(6.3); q.maju(0.3);
  const penuh = q.t.info.nilai;
  assert.equal(q.t.info.nama, '360'); assert.ok(penuh > 0);
  q.beri({ jenis: 'jatuh', sebab: 'hentakan' });
  assert.equal(q.t.info.status, 'jatuh'); assert.equal(q.t.info.nilai, 0);
  q.maju(4); q.lompat(6.3); assert.equal(q.t.info.nilai, penuh);
});

test('Rel dan boks: lurus, masuk berputar, ganti arah, dan jarak luncur', () => {
  const lurus = luncur(rel);
  assert.match(lurus.trik[0].nama, /^Slide lurus di rel$/);
  assert.ok(lurus.fisika.some((e) => e.jenis === 'turun_rail' && e.tuntas));
  assert.match(luncur(boks).trik[0].nama, /^Slide lurus di boks$/);
  const masuk = luncur(rel, { udara: (k) => (k.pos && !k.menumpang ? { putar: 1 } : {}) });
  assert.match(masuk.trik[0].nama, /^(180|270|360) masuk/); assert.ok(masuk.trik[0].nilai > lurus.trik[0].nilai);
  const ganti = luncur(boks, { rel: (t) => ({ putar: t < 0.45 ? 1 : 0 }) });
  assert.match(ganti.trik[0].nama, /ganti arah/); assert.ok(ganti.trik[0].nilai > 300);
});

test('Keempat rel dan boks bisa diluncuri sampai ujung, dan quarterpipe melontarkan pemain yang cukup kencang', () => {
  const alat = medan.taman.filter((f) => f.jenis === 'rail' || f.jenis === 'box');
  assert.equal(alat.length, 4);
  for (const f of alat) {
    const r = luncur(f), ket = `${f.nama}: ${r.fisika.map((e) => e.jenis)}`;
    assert.ok(r.fisika.some((e) => e.jenis === 'turun_rail' && e.tuntas), ket);
    assert.ok(r.fisika.some((e) => e.jenis === 'mendarat') && !r.fisika.some((e) => e.jenis === 'jatuh'), ket);
    assert.match(r.trik[0].nama, f.jenis === 'rail' ? /^Slide lurus di rel$/ : /^Slide lurus di boks$/);
  }
  const q = medan.taman.find((f) => f.jenis === 'quarterpipe'), fx = -Math.sin(q.arah), fz = -Math.cos(q.arah);
  const naik = (laju) => {
    const ski = buatSki({ medan, tubuh: { kemahiran: 0.95, pemaaf: 0.8 } }), k = ski.keadaan, r = { bibir: -Infinity, kejadian: [] };
    ski.taruh(q.x - fx * 16, q.z - fz * 16, q.arah, laju);
    for (let i = 0; i < 5 / H; i++) { ski.langkah(H, KOSONG); r.bibir = Math.max(r.bibir, (k.pos[0] - q.x) * fx + (k.pos[2] - q.z) * fz); r.kejadian.push(...k.kejadian); }
    return r;
  };
  // Pelan: tertahan dindingnya. Kencang: terlontar dari bibir dan mendarat.
  const pelan = naik(6), kencang = naik(10), jenis = kencang.kejadian.map((e) => e.jenis);
  assert.ok(pelan.bibir < 1 && !pelan.kejadian.length, JSON.stringify(pelan));
  assert.ok(jenis.includes('lepas_landas') && !jenis.includes('jatuh'), `${jenis}`);
  assert.ok(kencang.kejadian.find((e) => e.jenis === 'mendarat').waktu > 1);
});

test('Trik beruntun digabung, trik yang diulang makin murah', () => {
  const { t, semua, maju, lompat } = buatan();
  lompat(6.28); maju(1.2); lompat(3.14); maju(3);
  const [a, b] = semua;
  assert.equal(t.info.nama, '360 + 180'); assert.ok(t.info.nilai > a.nilai + b.nilai);
  semua.length = 0;
  for (let i = 0; i < 5; i++) { lompat(6.28); maju(3); assert.equal(t.info.nama, '360', 'sela lebih dari 2,2 detik memutus rangkaian'); }
  const nilai = semua.map((e) => e.nilai);
  for (let i = 1; i < 4; i++) assert.ok(nilai[i] < nilai[i - 1], `${nilai}`);
  assert.ok(nilai.at(-1) >= a.nilai * 0.2);
});

test('Gagal di tengah rangkaian menampilkan yang gagal, bukan rangkaiannya', () => {
  const { t, maju, lompat } = buatan();
  lompat(6.28); maju(1.2); lompat(3.14); maju(1.2); lompat(9.42, { gagal: true });
  assert.equal(t.info.nama, '540'); assert.equal(t.info.status, 'jatuh');
  maju(4); assert.equal(t.info.status, 'jatuh');
});

test('Lompatan dari ujung rel yang gagal ditampilkan dengan namanya sendiri, dan slide sebelumnya ikut batal', () => {
  const { t, semua, maju, rel, turun, darat } = buatan();
  rel(0, 5); turun(5); maju(0.4); darat({ putar: 9.42, gagal: true });
  assert.equal(t.info.nama, '540'); assert.equal(t.info.status, 'jatuh');
  assert.deepEqual(semua.filter((e) => e.status === 'jatuh').map((e) => [/Slide/.test(e.nama), e.nilai]), [[false, 0], [true, 0]]);
});

test('Nama trik di udara hilang saat pemain dipindahkan atau mendarat tanpa trik', () => {
  const { t, k, beri, maju, terbang, darat, rel } = buatan();
  terbang({ putar: 6.28 }); beri({ jenis: 'lepas_landas' }); assert.equal(t.info.status, 'udara');
  t.potong(); assert.equal(t.info, null);
  terbang({}); beri({ jenis: 'lepas_landas' }); assert.equal(t.info.status, 'udara');
  rel(1, 8); assert.equal(t.info, null);
  k.menumpang = null; t.potong();
  terbang({ waktu: 0.5, puncak: 0.4 }); beri({ jenis: 'lepas_landas' }); maju(0.1); assert.equal(t.info.status, 'udara');
  darat({ waktu: 0.3, puncak: 0.2 }); assert.equal(t.info, null);
});

test('Grab yang sama ditekan berkali-kali dinilai sebagai satu grab', () => {
  const grab = (tekan) => { const q = buatan(); q.terbang(); q.beri({ jenis: 'lepas_landas' }); q.maju(0.9, (d) => { q.k.udara.grab = tekan(d) ? 'mute' : null; }); q.darat({}); return q.t.info; };
  const sekali = grab(() => true), kedip = grab((d) => d % 0.2 < 0.17);
  assert.equal(sekali.nama, 'Mute'); assert.equal(kedip.nama, 'Mute');
  assert.ok(kedip.nilai <= sekali.nilai, `${kedip.nilai} ${sekali.nilai}`);
});

test('Turun lurus dari rel tidak menimpa slide; keluar mundur tetap Switch', () => {
  let q = buatan();
  q.rel(1, 9); q.turun(9);
  const slide = q.t.info; assert.match(slide.nama, /^Slide lurus/);
  q.maju(0.5, (d) => { q.k.udara.waktu = d; q.k.udara.puncak = 0.6; }); assert.equal(q.t.info, slide);
  q.darat({ waktu: 0.6, puncak: 0.6 }); assert.equal(q.t.info, slide); assert.equal(q.semua.length, 1);
  q = buatan();
  q.rel(1, 9, Math.PI); q.turun(9); q.darat({ putar: Math.PI, waktu: 0.6, puncak: 0.6 });
  assert.equal(q.t.info.nama, 'Switch 180');
  // Fisika sungguhan: slide tetap terpampang sesudah pemain mendarat dari ujung rel.
  assert.match(luncur(rel).buku.info.nama, /^Slide lurus di rel$/);
});

test('Slide dinilai dari jarak yang diluncuri, bukan letak di rel', () => {
  const nilai = (dari) => { const q = buatan(); q.rel(dari, 10); q.turun(10); return q.t.info?.nilai ?? 0; };
  assert.ok(nilai(5) < 0.75 * nilai(0.1), `${nilai(5)} ${nilai(0.1)}`);
  assert.equal(nilai(9.4), 0);
});

test('Jatuh dari rel membatalkan juga grab yang dibawa mendarat di rel itu', () => {
  const { t, k, semua, beri, terbang, rel } = buatan();
  terbang({ grab: 'mute' }); beri({ jenis: 'lepas_landas' }); for (let i = 0; i < 30; i++) beri();
  rel(1, 8); assert.equal(semua[0].nama, 'Mute');
  k.menumpang = null; k.jatuh = true; beri({ jenis: 'jatuh', sebab: 'jatuh dari rail' });
  assert.deepEqual(semua.slice(1).map((e) => [e.nama, e.status]), [['Mute', 'jatuh'], ['Slide', 'jatuh']]);
  assert.equal(t.info.nama, 'Slide');
});

test('Tabrakan di udara atau sesaat sesudah mendarat membatalkan trik', () => {
  const grab = (k) => ({ grab: k.udara.sisa > 0.35 ? 'mute' : null });
  for (const [nama, saat] of [['di udara', (k) => k.diUdara && k.udara.waktu > 0.8], ['0,3 s sesudah mendarat', (k, sejak) => sejak > 0.3]]) {
    let sejak = -1, sudah = false;
    const r = luncur(kicker, { kali: 1.25, udara: grab, luar: (ski, k) => {
      if (k.kejadian.some((e) => e.jenis === 'mendarat')) sejak = 0; else if (sejak >= 0) sejak += H;
      if (!sudah && saat(k, sejak)) { sudah = true; ski.jatuhkan('tabrakan'); }
    } });
    assert.ok(sudah, nama);
    assert.equal(r.trik.at(-1)?.status, 'jatuh', nama);
    assert.equal(r.buku.info.status, 'jatuh', nama);
    assert.equal(r.trik.filter((t) => t.status === 'jatuh').length, 1, nama);
  }
});

test('Lompat di atas rel tidak membuat jarak yang sama dinilai dua kali', () => {
  for (const f of [rel, boks]) for (const saat of [0.15, 0.3, 0.45]) {
    const r = luncur(f, { rel: (t) => ({ lompat: t > saat && t < saat + 0.1 }) }), naik = r.fisika.filter((e) => e.jenis === 'naik_rail').length;
    const tanpa = luncur(f).trik.filter((t) => /Slide/.test(t.nama)).reduce((a, t) => a + t.nilai, 0), dengan = r.trik.filter((t) => /Slide/.test(t.nama)).reduce((a, t) => a + t.nilai, 0);
    assert.ok(naik >= 1 && dengan <= tanpa + 80, `${f.jenis} lompat ${saat} s: naik ${naik} kali, slide ${dengan}, tanpa lompat ${tanpa}`); // 60 = nilai dasar satu slide tambahan
  }
});
