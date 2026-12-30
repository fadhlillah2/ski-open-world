import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { uniformBersama as u } from '../public/js/render/bersama.js';
import { buatCuaca, KONDISI } from '../public/js/render/cuaca.js';
import { muatLangit, muatPanorama } from '../public/js/render/langit.js';

const DT = 1 / 30, ID = Object.keys(KONDISI);

// Langit tiruan mencatat bobot tiap foto langit, jadi campuran yang sama dari urutan berbeda terbaca sama.
function mulai(awal) {
  let bobot;
  const langit = {
    atur(a, b, t, tutup, arah, cakram) {
      bobot = Object.fromEntries(ID.map((id) => [id, 0]));
      bobot[a.langit] += (1 - t) * (1 - tutup); bobot[b.langit] += t * (1 - tutup);
      Object.assign(bobot, { tutup, cakram });
      u.skiSH.value.fill(0.3);
    },
  };
  const c = buatCuaca({ langit, awal });
  const foto = () => {
    const { angin, id, tampil, beralih, ...angka } = c.keadaan;
    return { ...bobot, ...angka, angin: angin.toArray(), sh: [...u.skiSH.value], matahari: u.skiWarnaMatahari.value.toArray(), arah: u.skiArahMatahari.value.toArray(),
      pantul: u.skiPantulSalju.value.toArray(), udara: u.skiUdara.value.toArray(), kabutP: u.skiKabutP.value.toArray(), kabutQ: u.skiKabutQ.value.toArray(),
      kabutWarna: u.skiKabutWarna.value.toArray(), awan: u.skiAwan.value.w, awanB: u.skiAwanB.value.toArray(), saljuBaru: u.skiSaljuBaru.value };
  };
  return { c, foto };
}
function samaDengan(a, b, ket) {
  for (const k of Object.keys(a)) [a[k]].flat().forEach((v, i) => {
    const w = [b[k]].flat()[i];
    assert.ok(Math.abs(v - w) <= 1e-6 * Math.max(1e-3, Math.abs(v)), `${ket}: ${k}[${i}] ${v} -> ${w}`);
  });
}

test('cuaca yang diganti di tengah peralihan tidak meloncat dan berakhir di pilihan terakhir', () => {
  for (const x of ID) for (const y of ID) for (const z of ID) for (let saat = 0.1; saat < 6; saat += 0.45) {
    if (x === y) continue;
    const { c, foto } = mulai(x), ket = `${x} -> ${y}, ${saat.toFixed(2)} detik lalu -> ${z}`;
    c.ganti(y);
    for (let t = 0; t < saat; t += DT) c.perbarui(DT);
    const sebelum = foto();
    c.ganti(z);
    samaDengan(sebelum, foto(), ket);
    assert.equal(c.keadaan.id, z, ket);
    let lalu = foto();
    for (let t = 0; t < 12.1; t += DT) {
      c.perbarui(DT);
      const kini = foto();
      assert.ok(Math.abs(Math.log(kini.kabutP[0] / lalu.kabutP[0])) < 0.1 && Math.abs(kini.saljuTurun - lalu.saljuTurun) < 0.05 && Math.abs(kini.matahari[1] - lalu.matahari[1]) < 0.6, `${ket}: meloncat di jalan`);
      // Matahari hanya boleh pindah saat tertutup.
      if (Math.hypot(...kini.arah.map((v, i) => v - lalu.arah[i])) > 1e-6) assert.equal(Math.max(...kini.matahari), 0, `${ket}: matahari pindah saat terlihat`);
      lalu = kini;
    }
    assert.equal(c.keadaan.beralih, false, ket);
    samaDengan(mulai(z).foto(), lalu, ket);
  }
});

test('mencoba banyak pilihan cuaca berturut-turut berakhir di yang terakhir', () => {
  const { c, foto } = mulai('pagi');
  for (const id of ['senja', 'mendung', 'salju', 'pagi', 'salju', 'senja', 'mendung']) { c.ganti(id); for (let t = 0; t < 0.8; t += DT) c.perbarui(DT); }
  for (let t = 0; t < 12; t += DT) c.perbarui(DT);
  assert.deepEqual([c.keadaan.id, c.keadaan.beralih], ['mendung', false]);
  samaDengan(mulai('mendung').foto(), foto(), 'mendung');
});

test('ganti cuaca seketika langsung sampai, juga di tengah peralihan ke cuaca yang sama', () => {
  for (const z of ID) {
    const { c, foto } = mulai('pagi');
    c.ganti('salju');
    for (let t = 0; t < 1; t += DT) c.perbarui(DT);
    c.ganti(z, 0);
    assert.deepEqual([c.keadaan.id, c.keadaan.beralih], [z, false]);
    samaDengan(mulai(z).foto(), foto(), z);
  }
});

test('cuaca yang tampil mengikuti gambar, bukan pilihan yang masih menunggu giliran', () => {
  const { c } = mulai('pagi'), dilihat = [];
  assert.equal(c.keadaan.tampil, 'pagi');
  c.ganti('salju');
  for (let i = 1; i <= 12.5 / DT; i++) {
    if (i === 1 / DT) c.ganti('senja');
    c.perbarui(DT);
    const { tampil, saljuTurun } = c.keadaan;
    if (dilihat.at(-1)?.tampil !== tampil) dilihat.push({ tampil, detik: i * DT });
    if (saljuTurun > 0.5) assert.equal(tampil, 'salju', `detik ${(i * DT).toFixed(2)}`);
  }
  assert.deepEqual(dilihat.map((d) => d.tampil), ['pagi', 'salju', 'senja']);
  assert.ok(Math.abs(dilihat[1].detik - 3) < 0.1 && Math.abs(dilihat[2].detik - 9) < 0.1, JSON.stringify(dilihat));
  assert.equal(c.keadaan.tampil, c.keadaan.id);
  c.ganti('mendung', 0);
  assert.equal(c.keadaan.tampil, 'mendung');
});

test('cuaca awal yang tidak dikenal ditolak dengan galat yang jelas', () => {
  for (const awal of ['hujan', 'toString', '']) assert.throws(() => mulai(awal), { message: `Kondisi tidak dikenal: ${awal}` });
});

test('aset langit yang gagal dimuat menyebut nama berkasnya', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('Galat server.', { status: 500 }));
  await assert.rejects(muatLangit({}), { message: 'Aset langit langit.json gagal dimuat (500)' });
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(muatLangit({}), { message: 'Aset langit langit.json gagal dimuat (Failed to fetch)' });
  await assert.rejects(muatPanorama({}), /^Error: Aset langit pan\S+ gagal dimuat \(/);
});

test('smoothstep di shader langit tidak bertepi terbalik', async () => {
  const isi = await readFile(new URL('../public/js/render/langit.js', import.meta.url), 'utf8');
  const semua = [...isi.matchAll(/smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)];
  assert.ok(semua.length > 10);
  // Hasilnya tak terdefinisi di GLSL ES 3.00 bila tepi pertama tidak lebih kecil.
  assert.deepEqual(semua.filter(([, a, b]) => Number(a) >= Number(b)).map(([q]) => q), []);
});
