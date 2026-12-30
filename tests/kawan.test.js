import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Object3D, Scene, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { muatMedan } from '../public/js/dunia/medan.js';
import { buatKawan, warnaMirip } from '../public/js/inti/kawan.js';
import { buatPermainan } from '../public/js/inti/permainan.js';
import { muatKarakter } from '../public/js/karakter/karakter.js';
import { PAKAIAN, SETELAN } from '../public/js/karakter/warna.js';

// Pemuat berkas diganti pembaca berkas; pakaian orang acak dari kode asli.
GLTFLoader.prototype.loadAsync = async function (url) { const b = await readFile(new URL(url)); return this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); };
KTX2Loader.prototype.detectSupport = function () { return this; };
KTX2Loader.prototype.loadAsync = async () => new Texture();
const K = await muatKarakter({ renderer: null }), medan = await muatMedan(), kosong = () => {};

// Semua orang gunung itu di satu tempat; pulang: warna yang digambar pada tiap orang, dekat (badan utuh) dan jauh (kerumunan).
function pasang(benih) {
  const p = buatPermainan({ medan, benih, orang: 100 });
  p.taruhDiJalur(medan.jalur[0].id, 0); p.ramaikan();
  const { keadaan } = p.npc.daftar.find((o) => o.tampak), [x, y, z] = keadaan.pos;
  const daftar = p.npc.daftar.map((a) => Object.create(a, Object.fromEntries(Object.entries({ keadaan, tampak: true, fase: 'turun', duduk: null }).map(([k, value]) => [k, { value }]))));
  const utuh = [], kerumunan = {};
  const karakter = {
    acak: K.acak,
    buat({ warna }) { const i = utuh.push(warna) - 1; return { objek: new Object3D(), aturLOD: kosong, aturTeduh: kosong, terapkan: kosong, aturWarna(w) { utuh[i] = w; } }; },
    buatKerumunan(n, { varian }) { const isi = kerumunan[varian.kepala] = []; return { objek: new Object3D(), warnai(t, w) { isi[t] = w; }, geser: kosong, pasang: kosong }; },
  };
  const kawan = buatKawan({ scene: new Scene(), karakter, medan, salju: { tulis: kosong }, npc: { daftar }, daftarLift: [], pasca: { tandai: kosong, lepas: kosong } });
  const gambar = (jarak) => kawan.langkah(1 / 30, 1 / 30, { position: new Vector3(x + jarak, y, z) }, kosong);
  return { daftar, tampil(jaket) {
    kawan.jaketPemain = jaket;
    gambar(5);
    const dekat = [...utuh], n = { helm: 0, kupluk: 0 };
    gambar(300);
    assert.deepEqual(daftar.map((a) => { const { kepala } = K.acak(a.tubuh.benih).varian; return kerumunan[kepala][n[kepala]++]; }), dekat, 'warna dekat dan jauh berbeda');
    return dekat;
  } };
}

test('yang digambar: serombongan tak ada jaket kembar, segunung tak ada setelan kembar, murid tak semerah pelatih, tak ada yang mirip pemain, juga sesudah pemain berganti pakaian', () => {
  const merah = [PAKAIAN.merah.jaket[0], PAKAIAN.oranye.jaket[0]];
  for (const benih of [1, 2, 3, 14]) {
    const { daftar, tampil } = pasang(benih);
    let akhir;
    for (const pakaian of ['biruKrem', 'hitamBata', 'hijauArang']) {
      const pemain = SETELAN[pakaian].warna.jaket[0], ket = `benih ${benih}, pemain ${pakaian}`, warna = akhir = tampil(pemain), jaket = new Map(), setelan = new Set();
      daftar.forEach((a, i) => {
        if (a.jenis === 'pelatih') return assert.equal(warna[i], 'pelatih');
        const { jaket: [w], celana: [c] } = warna[i], lain = jaket.get(a.g) ?? jaket.set(a.g, new Set()).get(a.g);
        assert.ok(!warnaMirip(w, pemain), `${ket}: ${a.id} mirip pemain`);
        assert.ok(!lain.has(w), `${ket}: jaket ${a.id} kembar di rombongannya`);
        assert.ok(a.jenis !== 'murid' || !merah.includes(w), `${ket}: murid ${a.id} semerah pelatih`);
        assert.ok(!setelan.has(w + c), `${ket}: setelan ${a.id} kembar`);
        lain.add(w); setelan.add(w + c);
      });
    }
    assert.deepEqual(pasang(benih).tampil(SETELAN.hijauArang.warna.jaket[0]), akhir, `benih ${benih}: pakaian bergantung pada riwayat pemain`);
  }
});
