import test from 'node:test';
import assert from 'node:assert/strict';
import { muatMedan } from '../public/js/dunia/medan.js';
import { buatSistemLift } from '../public/js/lift/lift.js';
import { buatRintangan as rintanganPemain } from '../public/js/inti/rintangan.js';
import { buatRintangan } from '../public/js/npc/rintangan.js';
import { susunRute, DS } from '../public/js/npc/rute.js';
import { tataResor } from '../public/js/render/properti/tata.js';
import { RESEP } from '../public/js/render/properti/resep.js';
import { propertiLintasan } from '../public/js/balap/balap.js';
import { BALAPAN, susunLintasan } from '../public/js/balap/lintasan.js';

const H = 1 / 60;

test('Jaring dan papan tipis menahan pemain secepat apa pun, dari depan maupun menyerong', () => {
  const r = rintanganPemain({ tinggi: () => 0 }), lolos = [];
  r.tambah({ x: 0, z: 0, hw: 20, hd: 0.03, r: 0.02, jenis: 'jaring', tinggi: 1.7 });
  for (const v of [5, 15, 22, 25, 28, 34]) for (const sudut of [0, 45, 70]) for (let i = 0; i < 40; i++) {
    const a = (sudut * Math.PI) / 180, k = { pos: [0, 0, -1 - (v * H * i) / 40], com: [0, 1, 0], kec: [Math.sin(a) * v, 0, Math.cos(a) * v] };
    let keras = 0;
    for (let n = 0; n < 60; n++) {
      k.pos[0] += k.kec[0] * H; k.pos[2] += k.kec[2] * H; k.com = [...k.pos];
      keras = Math.max(keras, r.tahan(k)?.keras ?? 0);
      k.pos = [...k.com];
    }
    if (k.pos[2] > 0 || keras < v * Math.cos(a) * 0.99) lolos.push(`${v} m/s, ${sudut} derajat`);
  }
  assert.deepEqual([...new Set(lolos)], []);
});

test('Pemain yang turun ke dalam batu dari atasnya terdorong keluar tanpa melompat', () => {
  const r = rintanganPemain({ tinggi: () => 0 });
  r.tambah({ x: 0, z: 0, hw: 3, hd: 1.2, r: 0.2, jenis: 'batu', tinggi: 2 });
  for (const v of [0, 3, 12]) {
    const k = { pos: [0.4, 1, 0.1], com: [0.4, 1, 0.1], kec: [v, 0, 0] };
    let n = 0;
    for (; n < 60 && r.terdekat(k.pos[0], k.pos[2], 0.27); n++) {
      k.pos[0] += k.kec[0] * H; k.pos[2] += k.kec[2] * H; k.com = [...k.pos];
      r.tahan(k);
      assert.ok(Math.hypot(k.com[0] - k.pos[0], k.com[2] - k.pos[2]) <= 0.31, `${v} m/s: tergeser ${Math.hypot(k.com[0] - k.pos[0], k.com[2] - k.pos[2]).toFixed(2)} m dalam satu langkah`);
      k.pos = [...k.com];
    }
    assert.ok(n < 20, `${v} m/s: masih di dalam batu sesudah ${n} langkah`);
  }
});

test('Orang lain mengenal teras, bilik stasiun, papan, rak ski, dan rumah start, dan rutenya tidak melewatinya', async () => {
  const medan = await muatMedan(), lift = buatSistemLift(medan), r = buatRintangan(medan, lift), buta = [];
  const dalam = (nama, x, z, arah, dx, dz) => {
    const c = Math.cos(arah), s = Math.sin(arah);
    if (r.jarak(x + dx * c + dz * s, z - dx * s + dz * c, 1) > 0) buta.push(nama);
  };
  for (const o of tataResor(medan, lift)) {
    const teras = RESEP[o.jenis]?.rumah?.teras;
    if (teras) for (const u of [-0.45, 0, 0.45]) dalam(`teras ${o.jenis}`, o.x, o.z, o.arah + Math.PI, u * teras.lb, RESEP[o.jenis].rumah.D / 2 + teras.pj * 0.9);
    if (['papan', 'rakSki', 'rakSkiB', 'bangku', 'umbul'].includes(o.jenis)) dalam(o.jenis, o.x, o.z, o.arah, ...(o.jenis === 'papan' ? [0.6, 0.06] : [0, 0]));
  }
  for (const [id, dx, dz] of [['tarik', -4.6, -7], ['gondola', 0, 5.4], ['kursi', 6.6, -3.6]]) { const l = lift.ambilLift(id); dalam(`bilik atas ${id}`, l.data.atas.x, l.data.atas.z, l.arah + Math.PI, dx, dz); }
  for (const d of BALAPAN) {
    const o = propertiLintasan(susunLintasan(medan, d))[0];
    for (const [dx, dz] of [[-o.lebar / 2, 0], [o.lebar / 2, 0], ...(o.pondok ? [[-1.6, 2.1], [1.6, 2.1]] : [])]) dalam(`start ${d.id}`, o.x, o.z, o.arah, dx, dz);
  }
  assert.deepEqual([...new Set(buta)], []);
  const dekat = [];
  for (const q of susunRute(medan, lift, r).semua) for (let i = 1; i < q.n - 1; i += 0.25) { const a = Math.floor(i), f = i - a, d = r.jarak(q.x[a] + (q.x[a + 1] - q.x[a]) * f, q.z[a] + (q.z[a + 1] - q.z[a]) * f, 1); if (d < 0.6) dekat.push(`${q.lift}>${q.tuju} ${q.jalur.join('-')} s ${i * DS}/${q.L}: ${d.toFixed(2)} m dari benda di ${r.x.toFixed(0)}, ${r.z.toFixed(0)}`); }
  assert.deepEqual(dekat, []);
});
