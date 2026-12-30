import test from 'node:test';
import assert from 'node:assert/strict';
import { muatMedan } from '../public/js/dunia/medan.js';
import { BALAPAN, susunLintasan } from '../public/js/balap/lintasan.js';
import { buatLawan, buatPengemudi } from '../public/js/balap/lawan.js';
import { buatBalap, buatPencatat, propertiLintasan, versiLintasan, PATOKAN } from '../public/js/balap/balap.js';
import { bacaRekor } from '../public/js/balap/bayangan.js';
import { ACUAN } from '../public/js/balap/acuan.js';
import { buatSki } from '../public/js/fisika/ski.js';
import { buatRintangan } from '../public/js/npc/rintangan.js';
import { buatSistemLift } from '../public/js/lift/lift.js';
import { jalankan } from '../alat/permainan/acuan.mjs';

const H = 1 / 60;
const medan = await muatMedan();
const lintasan = Object.fromEntries(BALAPAN.map((d) => [d.id, susunLintasan(medan, d)]));
const gudang = () => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

// Pemain dikemudikan pembalap AI lewat jalur yang sama dengan permainan: saring() lalu ski.langkah lalu balap.langkah.
function balapan(id, { benih = 1, simpan = gudang(), sifat = PATOKAN, kemudi = (p) => p.langkah(H) } = {}) {
  const b = buatBalap({ medan, benih, simpan }), p = buatLawan({ medan, lintasan: lintasan[id], sifat }), semua = [];
  assert.ok(b.mulai(id, p.ski));
  const awal = [...p.keadaan.pos];
  let geser = 0;
  for (let i = 0; i < 300 / H && b.status !== 'selesai' && b.aktif; i++) {
    if (b.status === 'hitung') { p.ski.langkah(H, b.saring({ ...p.masukan, dorong: 1, tekuk: 1 })); geser = Math.hypot(p.keadaan.pos[0] - awal[0], p.keadaan.pos[2] - awal[2]); } else kemudi(p, b);
    semua.push(...b.langkah(H));
  }
  return { b, p, semua, geser, hasil: b.hasil };
}

test('Tiga balapan tersusun dengan jarak dan lebar gerbang menurut aturan, di atas jalur, bebas pohon', () => {
  assert.deepEqual(BALAPAN.map((d) => lintasan[d.id]?.id), ['raksasa', 'slalom', 'naga']);
  const r = buatRintangan(medan, buatSistemLift(medan));
  for (const l of Object.values(lintasan)) {
    const [dekat, jauh, sempit, lebar] = { raksasa: [10, 32, 4, 8], slalom: [6, 13.5, 4, 6], cepat: [150, 260, 8, 30] }[l.jenis];
    assert.ok(l.gerbang.length >= (l.jenis === 'cepat' ? 4 : 25), `${l.id}: ${l.gerbang.length} gerbang`);
    l.gerbang.forEach((g, i) => {
      assert.equal(g.nomor, i + 1);
      const w = Math.hypot(g.luar.x - g.dalam.x, g.luar.z - g.dalam.z);
      assert.ok(w > sempit - 0.01 && w < lebar + 0.01, `${l.id} gerbang ${g.nomor} selebar ${w}`);
      for (const t of [g.dalam, g.luar]) {
        assert.ok(Math.abs(t.y - medan.tinggi(t.x, t.z)) < 1e-6);
        assert.ok(r.jarak(t.x, t.z, 1) >= 1, `${l.id} gerbang ${g.nomor} menempel rintangan`);
      }
      if (!i) return;
      const a = l.gerbang[i - 1], d = Math.hypot(g.dalam.x - a.dalam.x, g.dalam.z - a.dalam.z);
      assert.ok(d > dekat && d < jauh, `${l.id} gerbang ${g.nomor} berjarak ${d.toFixed(1)} m`);
      if (l.jenis !== 'cepat') assert.notEqual(g.sisi, a.sisi);
    });
    assert.ok(l.start.y > l.finis.y + 80);
    for (const o of propertiLintasan(l)) assert.ok([o.x, o.z, o.arah].every(Number.isFinite) && o.jenis);
  }
});

test('Waktu acuan masih cocok dengan medan dan fisika sekarang (bila gagal: node alat/permainan/acuan.mjs)', () => {
  for (const l of Object.values(lintasan)) {
    const r = jalankan(medan, l, PATOKAN), a = ACUAN[l.id];
    assert.equal(r.jatuh, 0); assert.deepEqual(r.terlewat, []);
    assert.ok(Math.abs(r.waktu / a.emas - 1) < 0.06, `${l.id}: ${r.waktu} terhadap ${a.emas}`);
    assert.ok(a.emas < a.perak && a.perak < a.perunggu && a.pos.length === l.pos.length);
  }
});

test('Pembalap AI dari yang terbaik sampai yang sedang menyelesaikan semua balapan tanpa gerbang terlewat', () => {
  for (const l of Object.values(lintasan)) {
    const waktu = [[0.95, 0.93], [0.9, 0.8], [0.8, 0.62]].map(([kemahiran, berani]) => {
      const r = jalankan(medan, l, { kemahiran, berani, teliti: 0.95, salah: 0, reaksi: 0.2, benih: 5 });
      assert.ok(r.waktu, `${l.id} ${kemahiran} tidak sampai`); assert.deepEqual(r.terlewat, [], `${l.id} ${kemahiran}`);
      return r.waktu;
    });
    assert.ok(waktu[0] < waktu[1] && waktu[1] < waktu[2], `${l.id}: ${waktu}`);
  }
});

test('Balapan penuh: hitung mundur menahan pemain, pos dan finis dicatat, hasil sah bermedali', () => {
  for (const id of ['raksasa', 'slalom']) {
    const { b, semua, geser, hasil } = balapan(id), n = (j) => semua.filter((e) => e.jenis === j).length;
    assert.ok(geser < 0.4, `${id}: bergeser ${geser} m saat hitung mundur`);
    assert.deepEqual(semua.slice(0, 3).map((e) => e.sisa ?? e.jenis), [2, 1, 'mulai']);
    assert.equal(n('gerbang'), lintasan[id].gerbang.length);
    assert.equal(n('selisih'), lintasan[id].pos.length);
    assert.ok(hasil.sah && hasil.rekorBaru && hasil.medali, JSON.stringify(hasil));
    assert.ok(Math.abs(hasil.waktu - ACUAN[id].emas) < 4);
    assert.equal(b.info.status, 'selesai'); assert.equal(b.info.waktu, hasil.waktu);
  }
});

test('Pengemudi AI membawa ski pemain sampai hasil sah bermedali di ketiga balapan', () => {
  for (const id of Object.keys(lintasan)) {
    const ski = buatSki({ medan, tubuh: { kemahiran: 0.92, pemaaf: 0.8, benih: 7 } }), b = buatBalap({ medan, benih: 1, simpan: gudang() });
    assert.ok(b.mulai(id, ski));
    const p = buatPengemudi({ lintasan: b.lintasan(id), sifat: PATOKAN, ski });
    for (let i = 0; i < 300 / H && b.status !== 'selesai'; i++) { ski.langkah(H, b.saring(p.langkah(H, b.lawan.map((q) => q.keadaan)))); b.langkah(H); }
    assert.ok(b.hasil?.sah, `${id}: ${JSON.stringify(b.hasil)}`); assert.deepEqual(b.hasil.terlewat, []);
    assert.ok(['emas', 'perak'].includes(b.hasil.medali), `${id}: ${b.hasil.medali} ${b.hasil.waktu}`);
  }
});

test('Adu cepat: empat lawan bertanding wajar dan sampai finis, urutan sesuai waktu', () => {
  const urutan = new Set();
  for (const benih of [1, 2, 3]) {
    const { b, p, semua, hasil } = balapan('naga', { benih });
    assert.equal(b.lawan.length, 4);
    assert.equal(hasil.peserta, 5);
    assert.equal(hasil.posisi, 1 + semua.filter((e) => e.jenis === 'finis_lawan' && e.waktu < hasil.waktu).length);
    for (let i = 0; i < 60 / H && !b.lawan.every((q) => q.catat.selesai); i++) { p.langkah(H); b.langkah(H); }
    for (const q of b.lawan) assert.ok(q.catat.selesai, `${q.nama} tidak sampai finis (benih ${benih})`);
    const w = b.lawan.map((q) => q.catat.waktu);
    assert.ok(Math.max(...w) - Math.min(...w) > 1.5 && Math.max(...w) < ACUAN.naga.perunggu * 1.2, `${w}`);
    urutan.add([...b.lawan].sort((q, r) => q.catat.waktu - r.catat.waktu).map((q) => q.nama).join());
  }
  assert.ok(urutan.size > 1, 'urutan lawan selalu sama');
});

test('Lawan adu cepat menjaga jarak samping sejak start', () => {
  for (const benih of [1, 2, 3, 4]) {
    let rapat = Infinity, kapan = 0;
    balapan('naga', { benih, kemudi(p, b) {
      const semua = [p.keadaan, ...b.lawan.map((q) => q.keadaan)];
      p.langkah(H, semua);
      if (p.waktu < 25) semua.forEach((q, i) => semua.slice(0, i).forEach((r) => { const d = Math.hypot(q.pos[0] - r.pos[0], q.pos[2] - r.pos[2]); if (d < rapat) { rapat = d; kapan = p.waktu; } }));
    } });
    assert.ok(rapat >= 1.6, `benih ${benih}: ${rapat.toFixed(2)} m pada ${kapan.toFixed(1)} s`);
  }
});

test('Lawan tidak menyesuaikan laju dengan pemain', () => {
  // Pemain baru berangkat 27 detik sesudah lawan: diam di start atau mengejar, waktu lawan harus sama persis.
  const catat = (kejar) => {
    const p = buatLawan({ medan, lintasan: lintasan.naga, sifat: PATOKAN }), b = buatBalap({ medan, benih: 4, simpan: null });
    b.mulai('naga', p.ski);
    for (let i = 0; i < 130 / H; i++) { if (kejar && i * H > 30) p.langkah(H); else p.ski.langkah(H, TAHAN); b.langkah(H); }
    assert.ok(kejar ? b.status === 'selesai' : b.status === 'jalan');
    return b.lawan.map((q) => q.catat.waktu);
  };
  const a = catat(false);
  assert.ok(a.every((w) => w > 0)); assert.deepEqual(catat(true), a);
});
const TAHAN = { belok: 0, tekuk: 0, rem: 1, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null };

// Menelusuri garis balap; geser(s) = simpangan ke kanan pada meter ke-s.
function telusuri(l, c, geser = () => 0, langkah = 0.3, dari = 0, sampai = l.garis.n - 1) {
  const g = l.garis, kejadian = [];
  let t = 0;
  for (let s = dari; s <= sampai; s += langkah) {
    const i = Math.min(g.n - 1, Math.floor(s)), j = Math.min(g.n - 1, i + 1), f = s - i, a = g.arah[i], u = geser(s);
    t += H; c.langkah(t, H, g.x[i] + (g.x[j] - g.x[i]) * f + Math.cos(a) * u, g.z[i] + (g.z[j] - g.z[i]) * f - Math.sin(a) * u, kejadian);
  }
  return kejadian;
}

test('Gerbang terlewat terdeteksi, diskualifikasi, dan bisa diperbaiki dengan mengulang gerbangnya', () => {
  const l = lintasan.raksasa, s0 = l.start.s, g5 = l.gerbang[4];
  const menghindar = (s) => (Math.abs(s + s0 - g5.s) < 8 ? -g5.sisi * 3 : 0);
  let c = buatPencatat(l); c.mulai(l.garis.x[0], l.garis.z[0]);
  let e = telusuri(l, c, menghindar);
  assert.deepEqual(c.terlewat, [5]); assert.ok(c.selesai);
  assert.equal(e.filter((q) => q.jenis === 'terlewat').length, 1);
  assert.equal(e.filter((q) => q.jenis === 'gerbang').length, l.gerbang.length - 1);
  // Lewat di luar tiang luar juga terlewat.
  c = buatPencatat(l); c.mulai(l.garis.x[0], l.garis.z[0]);
  telusuri(l, c, (s) => (Math.abs(s + s0 - g5.s) < 8 ? g5.sisi * (g5.lebar + 1) : 0));
  assert.deepEqual(c.terlewat, [5]);
  // Naik lagi sesudah gerbang 5 lalu melewatinya dengan benar.
  c = buatPencatat(l); c.mulai(l.garis.x[0], l.garis.z[0]);
  telusuri(l, c, menghindar, 0.3, 0, g5.s - s0 + 9);
  assert.deepEqual(c.terlewat, [5]);
  const g = l.garis, k = Math.round(g5.s - s0 - 10); c.langkah(99, H, g.x[k], g.z[k], []);
  e = telusuri(l, c, undefined, 0.3, k);
  assert.deepEqual(c.terlewat, []); assert.ok(e.some((q) => q.ulang && q.nomor === 5) && c.selesai);
  // Memotong jauh melewati beberapa gerbang sekaligus.
  c = buatPencatat(l); c.mulai(l.garis.x[0], l.garis.z[0]);
  telusuri(l, c, (s) => (s + s0 > l.gerbang[9].s - 5 && s + s0 < l.gerbang[13].s + 5 ? 60 : 0));
  assert.deepEqual(c.terlewat, [10, 11, 12, 13, 14]);
  // Sembilan gerbang dilewati di luar: hitungannya tetap berlanjut di gerbang ke-19.
  c = buatPencatat(l); c.mulai(l.garis.x[0], l.garis.z[0]);
  e = telusuri(l, c, (s) => (s + s0 > l.gerbang[9].s - 5 && s + s0 < l.gerbang[17].s + 5 ? 60 : 0));
  assert.deepEqual(c.terlewat, [10, 11, 12, 13, 14, 15, 16, 17, 18]);
  assert.deepEqual(e.filter((q) => q.jenis === 'gerbang').map((q) => q.nomor), l.gerbang.map((q) => q.nomor).filter((q) => q < 10 || q > 18));
});

test('Gerbang pos yang terlewat tidak memberi selisih waktu sampai dilewati dengan benar', () => {
  const l = lintasan.raksasa, s0 = l.start.s, g = l.gerbang[l.pos[0] - 1], c = buatPencatat(l);
  c.mulai(l.garis.x[0], l.garis.z[0]);
  let e = telusuri(l, c, (s) => (Math.abs(s + s0 - g.s) < 8 ? -g.sisi * 3 : 0), 0.3, 0, g.s - s0 + 9);
  assert.deepEqual(c.terlewat, [g.nomor]); assert.ok(!e.some((q) => q.jenis === 'pos'));
  const k = Math.round(g.s - s0 - 10); c.langkah(99, H, l.garis.x[k], l.garis.z[k], []);
  e = telusuri(l, c, undefined, 0.3, k);
  assert.deepEqual(e.filter((q) => q.jenis === 'pos').map((q) => q.ke), l.pos.map((_, i) => i));
  assert.ok(c.pos.length === l.pos.length && c.pos.every(Number.isFinite));
});

test('Lawan yang berhenti jauh di samping garis balap berjalan lagi', () => {
  const l = lintasan.naga, g = l.garis, s0 = 300, a = g.arah[s0], macet = [];
  for (const lat of [-18, -14, 14, 18]) for (const hadap of [-1.57, 1.57]) {
    const q = buatLawan({ medan, lintasan: l, sifat: { kemahiran: 0.9, benih: 3 } });
    while (q.i < s0) q.langkah(H);
    q.ski.taruh(g.x[s0] + Math.cos(a) * lat, g.z[s0] - Math.sin(a) * lat, a - hadap, 0);
    for (let i = 0; i < 30 / H; i++) q.langkah(H);
    if (q.i < s0 + 60) macet.push(`${lat} m, menghadap ${hadap}: s ${q.i}`);
  }
  assert.deepEqual(macet, []);
});

test('Lawan yang melewatkan gerbang tidak dihitung di depan pemain', () => {
  let n = 0, jalan;
  const { hasil } = balapan('naga', { kemudi(p, b) {
    p.langkah(H, b.lawan.map((q) => q.keadaan));
    if (++n < 40 / H) return;
    for (const q of b.lawan) if (!q.catat.terlewat.length) q.catat.terlewat.push(1);
    jalan ??= b.info.posisi;
  } });
  assert.equal(jalan, 1); assert.equal(hasil.posisi, 1);
});

test('Deteksi gerbang dan waktu finis tidak bergantung pada panjang langkah', () => {
  for (const l of [lintasan.raksasa, lintasan.slalom]) {
    const hasil = [0.05, 0.5, 1.9].map((langkah) => {
      const c = buatPencatat(l); c.mulai(l.garis.x[0], l.garis.z[0]); telusuri(l, c, undefined, langkah);
      assert.deepEqual(c.terlewat, [], `langkah ${langkah} m`);
      return c.waktu * langkah;
    });
    assert.ok(Math.abs(hasil[0] - hasil[2]) < 0.1, `${hasil}`);
  }
});

test('Finis dengan gerbang terlewat tidak sah dan tidak menjadi rekor', () => {
  const simpan = gudang(), g = lintasan.slalom.gerbang[6];
  const { hasil } = balapan('slalom', { simpan, kemudi: (p) => { p.langkah(H); if (Math.abs(p.s + lintasan.slalom.start.s - g.s) < 9) { const k = p.keadaan, u = -g.sisi * 0.12; for (const v of [k.pos, k.com]) { v[0] += Math.cos(g.arah) * u; v[2] -= Math.sin(g.arah) * u; } } } });
  assert.equal(hasil.sah, false); assert.ok(hasil.terlewat.includes(7)); assert.equal(hasil.medali, null);
  assert.equal(simpan.m.size, 0);
});

test('Bayangan rekor diputar di tempat dan waktu yang sama; rekor lintasan lama diabaikan', () => {
  const simpan = gudang(), jejak = [];
  const { hasil } = balapan('slalom', { simpan, kemudi: (p) => { p.langkah(H); jejak.push([...p.keadaan.pos]); } });
  const teks = simpan.getItem('ski.bayangan.slalom');
  assert.ok(teks.length < 12000, `${teks.length} huruf`);
  let maks = 0, n = 0;
  const { hasil: h2 } = balapan('slalom', { simpan, sifat: { ...PATOKAN, berani: 0.6 }, kemudi: (p, b) => {
    const g = b.bayangan;
    if (g && n > 1 && n < jejak.length) { const q = jejak[n - 1]; maks = Math.max(maks, Math.hypot(g.pos[0] - q[0], g.pos[2] - q[2])); assert.ok(g.pos.every(Number.isFinite) && g.laju < 40); }
    n++; p.langkah(H);
  } });
  assert.ok(maks < 0.45, `bayangan meleset ${maks} m`);
  assert.equal(h2.rekorBaru, false); assert.equal(h2.rekorLama, hasil.waktu);
  simpan.setItem('ski.bayangan.slalom', JSON.stringify({ ...JSON.parse(teks), versi: 'lama' }));
  const b = buatBalap({ medan, simpan }), p = buatLawan({ medan, lintasan: lintasan.slalom, sifat: PATOKAN });
  b.mulai('slalom', p.ski); assert.equal(b.bayangan, null);
});

test('Rekor rusak ditolak, dan susunan gerbang yang berubah di tengah pun membuat rekor lama tidak berlaku', () => {
  const simpan = gudang(), l = lintasan.slalom, versi = versiLintasan(l);
  balapan('slalom', { simpan });
  const teks = simpan.getItem('ski.bayangan.slalom'), utuh = JSON.parse(teks), baca = (ubah) => { simpan.setItem('ski.bayangan.slalom', JSON.stringify({ ...utuh, ...ubah })); return bacaRekor(simpan, 'slalom', versi); };
  assert.ok(baca({}));
  for (const [nama, ubah] of Object.entries({
    'isi bukan kelipatan 4': { isi: utuh.isi.slice(0, -2) }, 'isi terpotong': { isi: utuh.isi.slice(0, utuh.isi.length / 2 - (utuh.isi.length / 2) % 4) },
    'waktu teks': { waktu: String(utuh.waktu) }, 'waktu terlalu singkat': { waktu: 0.001 }, 'pos teks': { pos: ['x'] },
  })) assert.equal(baca(ubah), null, nama);
  const digeser = { ...l, gerbang: l.gerbang.map((g, i) => (i === 4 ? { ...g, dalam: { ...g.dalam, x: g.dalam.x + 1 } } : g)) };
  assert.notEqual(versiLintasan(digeser), versi);
});

test('Rekor lebih baik yang disimpan tab lain selama balapan tidak tertimpa', () => {
  const simpan = gudang(), kunci = 'ski.bayangan.slalom';
  balapan('slalom', { simpan });
  const cepat = simpan.getItem(kunci);
  simpan.m.clear();
  let n = 0;
  const { hasil } = balapan('slalom', { simpan, sifat: { ...PATOKAN, berani: 0.6 }, kemudi: (p) => { if (++n === 600) simpan.setItem(kunci, cepat); p.langkah(H); } });
  assert.ok(hasil.sah); assert.equal(hasil.rekorBaru, false); assert.equal(simpan.getItem(kunci), cepat);
});

test('Start didekati dengan meluncur, keluar kapan saja, dan batal bila meninggalkan lintasan', () => {
  const b = buatBalap({ medan, simpan: null }), p = buatLawan({ medan, lintasan: lintasan.raksasa, sifat: PATOKAN }), k = p.keadaan, s = lintasan.raksasa.start;
  p.ski.taruh(s.x + 5, s.z + 3, s.arah, 2); p.ski.langkah(H, p.masukan);
  assert.equal(b.dekatStart(k), 'raksasa');
  b.mulai('raksasa', p.ski); assert.equal(b.dekatStart(k), null); assert.equal(b.info.status, 'hitung');
  b.keluar(); assert.equal(b.info, null); assert.equal(b.lawan.length, 0);
  b.mulai('raksasa', p.ski);
  for (let i = 0; i < 4 / H; i++) { p.ski.langkah(H, b.saring(p.masukan)); b.langkah(H); }
  p.ski.taruh(s.x + 300, s.z, 0, 0); p.ski.langkah(H, p.masukan);
  assert.ok(b.langkah(H).some((e) => e.jenis === 'batal')); assert.equal(b.aktif, null);
});

test('Tiang yang tersapu dilaporkan sekali dengan letak dan kekuatannya', () => {
  const g = lintasan.slalom.gerbang[6];
  const { semua } = balapan('slalom', { kemudi: (p) => {
    p.langkah(H);
    const k = p.keadaan, d = (k.com[0] - g.dalam.x) * -Math.sin(g.arah) + (k.com[2] - g.dalam.z) * -Math.cos(g.arah);
    if (d > -0.4 && d < 0) { const x = g.dalam.x + Math.sin(g.arah) * 0.05, z = g.dalam.z + Math.cos(g.arah) * 0.05; for (const v of [k.pos, k.com]) { v[0] = x; v[2] = z; } }
  } });
  const s = semua.filter((e) => e.jenis === 'senggol' && e.nomor === 7 && e.tiang === 'dalam');
  assert.equal(s.length, 1); assert.ok(s[0].kuat > 0.1 && s[0].laju > 3 && s[0].oleh === 'pemain');
});

test('Bahu yang menyenggol tepi kain gerbang raksasa berbunyi pelan sekali, tiang tengahnya penuh, dan lombanya tak berubah', () => {
  // Badan pemain lewat `jarak` m dari titik tengah panel dalam gerbang ke-7; letak skinya tetap.
  const lewat = (id, jarak) => {
    const g = lintasan[id].gerbang[6];
    let asli = null;
    const { semua, hasil } = balapan(id, { kemudi: (p) => {
      const k = p.keadaan;
      if (asli) { k.com[0] = asli[0]; k.com[2] = asli[2]; asli = null; }
      p.langkah(H);
      const u = (k.com[0] - g.dalam.x) * Math.cos(g.arah) - (k.com[2] - g.dalam.z) * Math.sin(g.arah), geser = (g.luar.x - g.dalam.x) * Math.cos(g.arah) - (g.luar.z - g.dalam.z) * Math.sin(g.arah) > 0 ? jarak - u : -jarak - u;
      if (jarak && Math.hypot(k.com[0] - g.dalam.x, k.com[2] - g.dalam.z) < 5) { asli = [...k.com]; k.com[0] += Math.cos(g.arah) * geser; k.com[2] -= Math.sin(g.arah) * geser; }
    } });
    return { senggol: semua.filter((e) => e.jenis === 'senggol' && e.nomor === 7 && e.tiang === 'dalam'), hasil };
  };
  const biasa = lewat('raksasa', 0).hasil, tengah = lewat('raksasa', 0.2), tepi = lewat('raksasa', 0.6), jauh = lewat('raksasa', 0.7);
  assert.equal(tengah.senggol.length, 1); assert.equal(tengah.senggol[0].kuat, Math.min(1, tengah.senggol[0].laju / 15));
  assert.equal(tepi.senggol.length, 1); assert.ok(tepi.senggol[0].kuat < tengah.senggol[0].kuat * 0.5 && tepi.senggol[0].kuat > 0.1, `tepi ${tepi.senggol[0].kuat}`);
  assert.equal(jauh.senggol.length, 0);
  for (const { hasil } of [tengah, tepi]) assert.deepEqual(hasil, biasa);
  assert.equal(lewat('slalom', 0.29).senggol.length, 1); assert.equal(lewat('slalom', 0.31).senggol.length, 0);
});

test('Tiang gerbang berbunyi kapan pun tersapu: didaki kembali dari jauh dan sesudah finis; pindah seketika tidak', () => {
  // Pemain ditaruh 2 m di atas tiang dalam gerbang g lalu meluncur melewatinya.
  const lewati = (b, ski, g) => {
    ski.taruh(g.dalam.x + Math.sin(g.arah) * 2, g.dalam.z + Math.cos(g.arah) * 2, g.arah, 8);
    const isi = [...b.langkah(H)];
    for (let i = 0; i < 25; i++) { ski.langkah(H, { belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null }); isi.push(...b.langkah(H)); }
    return isi;
  };
  for (const id of ['raksasa', 'slalom']) {
    const L = lintasan[id], G = L.garis, g3 = L.gerbang[2], b = buatBalap({ medan, simpan: null }), { ski } = buatLawan({ medan, lintasan: L, sifat: PATOKAN });
    b.mulai(id, ski);
    while (b.status === 'hitung') b.langkah(H);
    // Gerbang ke-3 dilewati di luar, turun sampai sesudah gerbang ke-7, lalu mendaki kembali di sisi luar.
    const di = (s, lat) => { ski.taruh(G.x[s] + Math.cos(G.arah[s]) * lat, G.z[s] - Math.sin(G.arah[s]) * lat, G.arah[s], 3); return b.langkah(H); };
    const tiga = Math.round(g3.s - L.start.s), akhir = Math.round(L.gerbang[6].s - L.start.s) + 3;
    for (let s = 1; s < akhir; s++) di(s, Math.abs(s - tiga) < 5 ? -g3.sisi * 5 : 0);
    assert.equal(b.info.gerbang, 7);
    for (let s = akhir; s > tiga - 6; s--) di(s, -g3.sisi * 5);
    const naik = lewati(b, ski, g3);
    assert.deepEqual(naik.filter((e) => e.jenis === 'senggol').map((e) => [e.nomor, e.tiang]), [[3, 'dalam']], `${id}: mendaki kembali`);

    const { b: usai, p } = balapan(id), hasil = structuredClone(usai.hasil);
    for (const n of [3, L.gerbang.length]) assert.deepEqual(lewati(usai, p.ski, L.gerbang[n - 1]).filter((e) => e.jenis === 'senggol').map((e) => [e.nomor, e.tiang]), [[n, 'dalam']], `${id}: sesudah finis, gerbang ${n}`);
    assert.equal(usai.status, 'selesai'); assert.deepEqual(usai.hasil, hasil);
    // Dipindah dari 5 m di atas ke 5 m di bawah gerbang: tiangnya tak tersentuh.
    const g = L.gerbang[4];
    for (const k of [1, -1]) { p.ski.taruh(g.dalam.x + Math.sin(g.arah) * 5 * k, g.dalam.z + Math.cos(g.arah) * 5 * k, g.arah, 0); assert.deepEqual(usai.langkah(H), []); }
  }
});

test('Browser yang memblokir penyimpanan: balapan tetap terpasang dan bisa dimulai', () => {
  const asli = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('diblokir', 'SecurityError'); } });
  try {
    const b = buatBalap({ medan });
    b.mulai('slalom', buatLawan({ medan, lintasan: lintasan.slalom, sifat: PATOKAN }).ski);
    assert.equal(b.status, 'hitung');
  } finally {
    if (asli) Object.defineProperty(globalThis, 'localStorage', asli); else delete globalThis.localStorage;
  }
});

test('Gawang finis dan gerbang tetap berdiri sampai pemain jauh, juga di balapan tanpa lawan', () => {
  const { b, p } = balapan('slalom');
  assert.equal(b.status, 'selesai'); assert.equal(b.lawan.length, 0);
  for (let t = 0; t < 40; t += H) b.langkah(H);
  assert.equal(b.aktif, 'slalom', 'lenyap di depan pemain');
  p.ski.taruh(p.keadaan.pos[0] + 260, p.keadaan.pos[2], 0, 0);
  b.langkah(H);
  assert.equal(b.aktif, null);
});
