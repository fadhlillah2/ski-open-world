import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { afterEach, test } from 'node:test';
import { INGGRIS, aturBahasa, namaTrik, t } from '../public/js/antarmuka/bahasa.js';
import { angka, meter, selisih, waktu } from '../public/js/antarmuka/format.js';
import { TINGKAT, ikonTombol } from '../public/js/antarmuka/ikon.js';
import { MEDALI, WARNA } from '../public/js/antarmuka/setelan.js';
import { BALAPAN } from '../public/js/balap/lintasan.js';
import { SETELAN } from '../public/js/karakter/warna.js';
import { AKSI } from '../public/js/masukan/peta-tombol.js';
import { nilaiRail, nilaiUdara } from '../public/js/trik/trik.js';

afterEach(() => aturBahasa('id'));

const JS = new URL('../public/js/', import.meta.url);
const berkas = (await readdir(JS, { recursive: true })).filter((f) => f.endsWith('.js'));
const sumber = new Map(await Promise.all(berkas.map(async (f) => [f.replaceAll('\\', '/'), await readFile(new URL(f.replaceAll('\\', '/'), JS), 'utf8')])));
const medan = JSON.parse(await readFile(new URL('../public/aset/medan/medan.json', import.meta.url)));

const literal = [...sumber.values()].flatMap((isi) => [...isi.matchAll(/(?<![\w.$])t\('([^']+)'/g)].map((m) => m[1]));
const rel = ['box', 'rail'].flatMap((rail) => ['lurus', 'samping', 'mundur'].map((sikap) => nilaiRail({ rail, jarak: 5, tuntas: true, sikap: { lurus: 0, samping: 0, mundur: 0, [sikap]: 1 }, gantiArah: 0, putarMasuk: 0 }).nama));
const lurus = [false, true].map((mundurAwal) => nilaiUdara({ putar: 0, balik: 0, waktu: 1, puncak: 2, jauh: 9, grab: [], mundurAwal, mundur: false }).nama);
// Teks yang disimpan sebagai data dan baru lewat t() saat ditampilkan.
const DATA = [
  ...AKSI.map((a) => a.nama), ...WARNA.map((w) => w.teks), ...Object.values(TINGKAT), ...Object.values(SETELAN).map((s) => s.teks),
  ...MEDALI, ...MEDALI.map((m) => `Medali ${m}`), ...BALAPAN.map((b) => b.nama), ...medan.lift.map((l) => l.nama),
  ...medan.bangunan.filter((b) => ['pondok', 'kafe', 'gubuk'].includes(b.jenis)).map((b) => b.nama), 'FINIS', ...rel, ...lurus,
];

test('tiap teks antarmuka punya padanan Inggris, dan tak ada padanan yatim', () => {
  assert.ok(literal.length > 150, `hanya ${literal.length} literal terbaca`);
  assert.deepEqual([...new Set([...literal, ...DATA])].filter((k) => !INGGRIS[k]), [], 'tanpa padanan');
  const dipakai = new Set([...literal, ...DATA]), lain = [...sumber].filter(([f]) => f !== 'antarmuka/bahasa.js').map(([, isi]) => isi).join('\n');
  assert.deepEqual(Object.keys(INGGRIS).filter((k) => !dipakai.has(k) && !lain.includes(`'${k}'`)), [], 'padanan yatim');
});

test('isian {…} di kunci dan padanannya sama', () => {
  const isian = (teks) => [...teks.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
  for (const [k, v] of Object.entries(INGGRIS)) assert.deepEqual(isian(v), isian(k), k);
});

test('t: Indonesia pulang apa adanya, Inggris diterjemahkan, nama diri tetap', () => {
  const baca = () => [t('Gerbang {n} dari {m}', { n: 3, m: 41 }), t('Sedang|jalur'), t('Sedang'), t('Punggung Naga'), t('{gerbang} gerbang, {panjang} m, turun {turun} m', { gerbang: 41, panjang: 1187, turun: 402 })];
  assert.deepEqual(baca(), ['Gerbang 3 dari 41', 'Sedang', 'Sedang', 'Punggung Naga', '41 gerbang, 1187 m, turun 402 m']);
  aturBahasa('en');
  assert.deepEqual(baca(), ['Gate 3 of 41', 'Intermediate', 'Medium', 'Punggung Naga', '41 gates, 1,187 m long, 402 m vertical']);
});

test('label ikon tombol diterjemahkan untuk semua perangkat', () => {
  const kode = { papan: ['Space', 'Backspace', 'KeyQ', 'Digit1', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'], xbox: ['stikKiri', 'stikKanan', ...Array(17).keys()], playstation: ['stikKiri', 'stikKanan', ...Array(17).keys()] };
  const label = () => Object.entries(kode).flatMap(([alat, daftar]) => daftar.map((k) => ikonTombol(alat, k).match(/aria-label="([^"]+)"/)[1]));
  const id = label();
  aturBahasa('en');
  const en = label();
  en.forEach((l, i) => assert.notEqual(l, id[i]));
  assert.deepEqual(en.slice(0, 5), ['Space key', 'Backspace key', 'Q key', '1 key', 'up arrow']);
  assert.deepEqual(en.slice(29, 33), ['cross button', 'circle button', 'square button', 'triangle button']);
});

test('nama trik: rangkaian dari trik.js diterjemahkan, dan Indonesia tidak berubah', () => {
  const NAMA = {
    'Switch Lompatan lurus': 'Switch straight air',
    'Slide menyamping di rel, ganti arah 2 kali': 'Sideways rail slide, 2 swaps',
    'Switch 360 mute + 180 masuk, slide lurus di boks, ganti arah + Lompatan lurus': 'Switch 360 mute + 180 on, straight box slide, swap + Straight air',
    'Double cork 1080 tail': 'Double cork 1080 tail',
  };
  for (const nama of Object.keys(NAMA)) assert.equal(namaTrik(nama), nama);
  aturBahasa('en');
  for (const [nama, inggris] of Object.entries(NAMA)) assert.equal(namaTrik(nama), inggris);
});

test('angka: titik desimal, koma ribuan, dan waktu 1:23.45 hanya di bahasa Inggris', () => {
  const baca = () => [angka(12340), meter(3420), meter(612.4), waktu(83.45), waktu(59.996), waktu(9.5), selisih(-0.42)];
  assert.deepEqual(baca(), ['12.340', '3,4 km', '612 m', '1.23,45', '1.00,00', '9,50', '\u22120,42']);
  aturBahasa('en');
  assert.deepEqual(baca(), ['12,340', '3.4 km', '612 m', '1:23.45', '1:00.00', '9.50', '\u22120.42']);
});
