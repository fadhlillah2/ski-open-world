// Dunia yang digambar: medan, langit, hutan, properti, pemain ski, salju, dan pasca-proses, dirangkai per frame.
import * as THREE from 'three';
import { aturKontak, pasangKabut, buatDerau, sisipShader, uniformBersama } from '../render/bersama.js';
import { buatCahaya } from '../render/cahaya.js';
import { buatCuaca } from '../render/cuaca.js';
import { muatLangit, muatPanorama } from '../render/langit.js';
import { t } from '../antarmuka/bahasa.js';
import { buatRenderMedan } from '../render/medan.js';
import { buatMutu } from '../render/mutu.js';
import { buatBatu, muatAsetBatu } from '../render/batu.js';
import { buatHutan, muatAsetHutan } from '../render/pohon.js';
import { buatProperti } from '../render/properti.js';
import { buatPasca } from '../render/pasca.js';
import { buatSalju } from '../efek/salju.js';
import { jagaLengan } from '../kamera/perekam.js';
import { buatMedanGlsl } from '../dunia/medan-glsl.js';
import { SETELAN, muatKarakter, pakaianDari } from '../karakter/karakter.js';
import { IDX, posisiSendi } from '../gerak/rangka.js';
import { buatKawan, pilihLOD, teduhDi, warnaMirip } from './kawan.js';
import { buatSenggol } from './senggol.js';
import { buatSkala } from './skala.js';
import { buatUkur } from './ukur.js';

const DERAU = { pagi: 0.7, senja: 1.3, mendung: 1, salju: 1.2 };
const SALJU_BATU = { pagi: 0.5, senja: 0.5, mendung: 0.65, salju: 0.85 };
const MUTU_HUTAN = { ringan: 'rendah', sedang: 'sedang', tinggi: 'tinggi', ultra: 'tinggi' };

// Paket dari menu Pakaian, atau tiga warna pilihan sendiri dengan bentuk bawaan.
export const pakaianPemain = (isi) => SETELAN[isi.pakaian] ?? { warna: pakaianDari(isi), varian: {} };

// Kapsul ski, tungkai, dan badan untuk bayangan kontak di salju.
const SENDI = {};
function kapsulKontak(daftar, pose, nama) {
  const J = SENDI[nama] = posisiSendi(pose, SENDI[nama]);
  for (const s of ['ka', 'ki']) {
    const { pos: p, quat: [x, y, z, w] } = pose.ski[s], f = [-2 * (x * z + w * y) * 0.82, -2 * (y * z - w * x) * 0.82, -(1 - 2 * (x * x + y * y)) * 0.82];
    daftar.push([p[0] + f[0], p[1] + f[1], p[2] + f[2], 0.05, p[0] - f[0], p[1] - f[1], p[2] - f[2]], [...J[IDX[`kaki_${s}`]], 0.09, ...J[IDX[`betis_${s}`]]]);
  }
  daftar.push([...J[IDX.pinggul], 0.2, ...J[IDX.dada]]);
}

// Aset yang tidak bergantung pada medan; dimulai lebih dulu supaya terunduh dan terurai selagi medan dibaca.
export const muatAset = (renderer) => Promise.all([muatAsetHutan(renderer), muatAsetBatu(renderer), muatKarakter({ renderer })]);

export async function muatAdegan({ renderer, aset, medan, permainan, namaMutu, kondisi, setelan, maju, rupa }) {
  const mutu = buatMutu(namaMutu), mutuEfek = namaMutu === 'ultra' ? 'tinggi' : namaMutu;
  const scene = new THREE.Scene();
  const kamera = new THREE.PerspectiveCamera(62, 1, 0.12, 12000);
  const ukur = buatUkur(renderer);
  pasangKabut(scene);
  buatDerau(renderer);
  maju(0, t('Memuat langit'));
  const [langit, panorama, [asetHutan, asetBatu, karakter]] = await Promise.all([
    muatLangit({ renderer, scene, mutu }), muatPanorama({ renderer, scene, medan }), aset,
  ]);
  maju(0.3, t('Membentuk lereng'));
  // Shader disusun di latar begitu bahannya ada, selagi bagian berikutnya dibangun; satu per satu di frame pertama jauh lebih lama.
  // Target tiruan menyamakan ruang warna dengan target pasca supaya programnya terpakai.
  const shader = [], tiruan = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  function susunShader() {
    renderer.setRenderTarget(tiruan);
    shader.push(renderer.compileAsync(scene, kamera));
    renderer.setRenderTarget(null);
  }
  const glsl = buatMedanGlsl(medan);
  const cahaya = buatCahaya({ renderer, scene, medan, glsl, mutu });
  const cuaca = buatCuaca({ langit, cahaya, awal: kondisi });
  const pasca = buatPasca({ renderer, mutu: namaMutu === 'ultra' ? { skala: 1 } : namaMutu, rupa });
  const salju = buatSalju({ renderer, medan, uniformPasca: pasca.uniform, mutu: mutuEfek });
  scene.add(salju.pita);
  const renderMedan = buatRenderMedan({ renderer, scene, medan, glsl, mutu, jejak: salju.jejak });
  const orang = { pemain: karakter.buat(pakaianPemain(setelan)), teman: karakter.buat({ warna: 'biruLaut' }) };
  scene.add(orang.pemain.objek, orang.teman.objek);
  susunShader();
  shader.push(pasca.susun(salju.adegan));
  maju(0.6, t('Menanam hutan'));
  await new Promise((r) => { setTimeout(r); });
  const hutan = await buatHutan({ renderer, scene, medan, mutu: MUTU_HUTAN[namaMutu], aset: asetHutan, sisipShader });
  hutan.grup.renderOrder = 1;
  const batu = await buatBatu({ renderer, scene, medan, mutu: MUTU_HUTAN[namaMutu], aset: asetBatu, sisipShader });

  susunShader();
  maju(0.8, t('Membangun lift dan pondok'));
  const properti = await buatProperti({ scene, renderer, medan, lift: permainan.lift, tabrakan: permainan.rintangan, mutu });

  pasca.tandai(orang.pemain.objek, () => permainan.pemain.keadaan.com);
  // Di mode foto kamera meninggalkan lensanya, jadi perekam terlihat dari luar: badannya utuh.
  let diLensa;
  function aturPerekam(ya) {
    if (ya === diLensa) return;
    diLensa = ya;
    orang.teman.aturPerekam(ya);
    pasca.lepas(orang.teman.objek);
    pasca.tandai(orang.teman.objek, () => permainan.teman.keadaan.com ?? permainan.pemain.keadaan.com, { perekam: ya });
  }
  aturPerekam(true);
  const kawan = permainan.npc && buatKawan({ scene, karakter, medan, salju, pasca, npc: permainan.npc, daftarLift: permainan.lift.lift });
  if (kawan) kawan.jaketPemain = pakaianPemain(setelan).warna.jaket[0];
  // Pembalap lain dan bayangan rekor: badannya dibuat saat lomba dimulai, dibuang sesudahnya.
  const pembalap = new Map();
  // Badan bayangan rekor dibuat sekali supaya bahan tembusnya tersusun selama memuat, lalu ditampilkan hanya selama lomba.
  const acakBayangan = karakter.acak(1);
  const bayangan = karakter.buat({ warna: 'putih', varian: { ...acakBayangan.varian, kepala: 'helm', ransel: false }, postur: { ...acakBayangan.postur, tinggi: 1 } });
  for (const b of bayangan.bahan) { b.alphaHash = true; b.opacity = 0.3; b.side = THREE.DoubleSide; } // sisi yang dipakai gambar pertamanya, supaya shadernya ikut disusun saat memuat
  bayangan.objek.traverse((m) => { m.castShadow = false; });
  bayangan.objek.visible = false;
  scene.add(bayangan.objek);
  function gambarPembalap(dt, dtDunia) {
    for (const [l, o] of pembalap) if (!permainan.lawan.includes(l)) { pasca.lepas(o.objek); if (l.bayangan) o.objek.visible = false; else o.buang(); pembalap.delete(l); }
    for (const l of permainan.lawan) {
      let o = pembalap.get(l);
      if (!o && l.bayangan) {
        o = bayangan;
        o.objek.visible = true;
      } else if (!o) {
        // Jaket tiap pembalap berbeda, juga dari jaket pemain.
        const dipakai = [kawan?.jaketPemain ?? '#000000', ...[...pembalap.values()].map((q) => q.jaket)];
        let { benih } = l.tubuh;
        for (let n = 0; n < 50 && dipakai.some((j) => warnaMirip(j, karakter.acak(benih).warna.jaket[0])); n++) benih += 1000;
        const { warna, varian, postur } = karakter.acak(benih);
        o = karakter.buat({ warna, varian: { ...varian, kepala: 'helm', ransel: false }, postur: { ...postur, tinggi: l.skala } });
        o.jaket = warna.jaket[0];
        scene.add(o.objek);
      }
      pembalap.set(l, o);
      pasca.tandai(o.objek, () => l.badan.keadaan.com); // tiap frame: ditolak selama id penuh, tak berbuat apa-apa bila sudah bertanda
      if (!l.badan.keadaan.com) continue;
      o.aturLOD(Math.min(1, pilihLOD(Math.hypot(l.badan.keadaan.com[0] - kamera.position.x, l.badan.keadaan.com[2] - kamera.position.z), o.lod)));
      o.terapkan(l.badan.pose, dtDunia);
      if (dt > 0 && !l.bayangan) salju.tulis(l.id, l.badan.keadaan, { pose: l.badan.pose, dt });
    }
  }
  // Gawang start selalu berdiri; gerbang dan finis dipasang selama lomba.
  let gerbang = null, lomba = null;
  properti.pasang(permainan.balap.daftar.map(({ id }) => permainan.balap.properti(id)[0]));
  properti.siapkan(permainan.balap.daftar.flatMap(({ id }) => permainan.balap.properti(id)));
  function pasangGerbang() {
    const { aktif } = permainan.balap;
    if (aktif === lomba) return;
    if (gerbang) properti.buang(gerbang);
    lomba = aktif;
    gerbang = aktif && properti.pasang(permainan.balap.properti(aktif).slice(1));
  }
  // Tiap LOD punya bahannya sendiri, dan yang jauh baru dipakai begitu ada orang di atas 14 m.
  for (const lod of [1, 0]) { orang.pemain.aturLOD(lod); bayangan.aturLOD(lod); susunShader(); }
  tiruan.dispose();
  shader.push(cahaya.siap, renderMedan.siap);
  pasca.ukur = (nama) => ukur.bagian(nama);

  let tinggiKanvas = 720;
  function aturSkala(s) { pasca.atur.skala = s; properti.tinggiLayar = Math.round(pasca.tinggi * s); }
  // Resolusi internal hanya turun-naik saat dimainkan; rekaman memakai skala tetap.
  pasca.atur.skala = Math.min(pasca.atur.skala, mutu.skala[1]);
  const skala = window.__rekam ? null : buatSkala([mutu.skala[0], pasca.atur.skala], aturSkala);

  const senggol = buatSenggol(properti), kontak = [];

  const cuacaSalju = { salju: 0, angin: [0, 0, 0], kristal: 0, tertiup: 0 };
  let bingkai = 0, potong = true, saljuBatu = SALJU_BATU[kondisi];
  const adegan = {
    async tungguShader(maju) {
      for (let i = 0; i < shader.length; i++) { maju(i / shader.length); await shader[i]; }
    },
    tersenggol: null, // tiang tepi jalur yang baru disenggol pemain di frame ini
    scene, kamera, langit, cahaya, cuaca, pasca, salju, renderMedan, hutan, batu, properti, karakter, orang, kawan, panorama, ukur, mutu, renderer,
    // dtDunia lebih besar dari dt saat perjalanan lift dipercepat; dtCuaca tetap berjalan selama menu terbuka; dtMata (eksposur dan silau) juga di mode foto.
    gambar(dt, dtDunia, { potong: potongKini = false, tampilkanTeman = true, dtCuaca = dt, dtMata = dtCuaca } = {}) {
      const p = permainan;
      ukur.bagian('dunia');
      potong ||= potongKini || p.kamera.potong;
      p.kamera.potong = false; // selama menu terbuka permainan tak melangkah, jadi potongan yang sama akan terbaca lagi
      orang.pemain.terapkan(p.pemain.pose, dtDunia);
      orang.teman.objek.visible = tampilkanTeman && !!p.teman.ada;
      aturPerekam(Math.hypot(...kamera.position.toArray().map((v, i) => v - p.kamera.pos[i])) < 1.5);
      if (orang.teman.objek.visible) orang.teman.terapkan(p.teman.pose, dtDunia);
      const menumpang = p.naik === 'gondola' && p.faseLift === 'menumpang';
      orang.pemain.aturTeduh(teduhDi(p.lift.lift, p.pemain.keadaan.com, menumpang));
      if (p.teman.ada) orang.teman.aturTeduh(teduhDi(p.lift.lift, p.teman.keadaan.com, menumpang));
      if (dt > 0) {
        salju.tulis('pemain', p.pemain.keadaan, { pose: p.pemain.pose, dt: dtDunia });
        if (p.teman.ada) salju.tulis('perekam', p.teman.keadaan, { pose: p.teman.pose, dt: dtDunia });
      }
      pasangGerbang();
      gambarPembalap(dt, dtDunia);
      for (const l of p.lawan) if (!l.bayangan && l.badan.keadaan.pos) senggol(l.id, l.badan.keadaan);
      kawan?.langkah(dt, dtDunia, kamera, p.letakSki);
      kontak.length = 0;
      kapsulKontak(kontak, p.pemain.pose, 'pemain');
      if (orang.teman.objek.visible) kapsulKontak(kontak, p.teman.pose, 'teman');
      kawan?.dekat.slice(0, 2).forEach((o, i) => { if (o.jarak < 25) kapsulKontak(kontak, o.pose, `kawan${i}`); });
      aturKontak(kontak);
      adegan.tersenggol = senggol('pemain', p.pemain.keadaan, dt);
      if (p.teman.ada) senggol('teman', p.teman.keadaan);
      kamera.updateMatrixWorld();
      if (orang.teman.objek.visible) jagaLengan(orang.teman, kamera, diLensa ? p.kam.tangan : null);
      cuaca.perbarui(dtCuaca);
      const c = cuaca.keadaan;
      p.kondisi = c.id;
      p.lift.angin[0] = c.angin.x; p.lift.angin[1] = c.angin.z;
      karakter.layar(kamera.fov, tinggiKanvas); // orang dekat digambar pada resolusi keluaran
      karakter.waktu(p.waktu); karakter.angin.set(c.angin.x, 0, c.angin.z);
      properti.langkah(dt, kamera, c);
      const terik = c.tampil === 'pagi' || c.tampil === 'senja' ? 1 : 0;
      cuacaSalju.salju = c.saljuTurun; cuacaSalju.angin[0] = c.angin.x; cuacaSalju.angin[2] = c.angin.z;
      cuacaSalju.kristal = c.tampil === 'pagi' ? 0.5 : 0; cuacaSalju.tertiup = 0.6 * c.saljuTurun;
      const kabin = p.opsiKamera.kabin?.pos;
      cuacaSalju.kabin = !!kabin && Math.hypot(kabin[0] - kamera.position.x, kabin[2] - kamera.position.z) < 1.5;
      salju.langkah(dt, kamera, cuacaSalju);
      ukur.bagian('langit');
      langit.perbarui(kamera);
      panorama.perbarui(kamera);
      ukur.bagian('medan-klip');
      renderMedan.perbarui(kamera);
      ukur.bagian('peta-bayang');
      cahaya.perbarui(kamera);
      ukur.bagian('hutan');
      hutan.perbarui(kamera, dtDunia, { salju: c.saljuPohon, angin: [c.angin.x, c.angin.z], matahari: uniformBersama.skiArahMatahari.value.toArray(), bingkai, tinggiLayar: properti.tinggiLayar });
      // Yang tampil berganti di tengah peralihan 6 detik; selisih terbesar 0,35 harus habis di 3 detik sisanya.
      saljuBatu = c.beralih ? saljuBatu + THREE.MathUtils.clamp(SALJU_BATU[c.tampil] - saljuBatu, -0.12 * dtCuaca, 0.12 * dtCuaca) : SALJU_BATU[c.tampil];
      batu.perbarui(kamera, { salju: saljuBatu, bingkai: bingkai++ });
      // Kabin dan kursi bergerak bersama kamera, sedangkan blur menganggapnya diam di dunia.
      pasca.atur.blurGerak = p.faseLift === 'menumpang' ? 0 : setelan.blur;
      pasca.gambar(scene, kamera, dtCuaca, { // terangnya menyesuaikan diri dengan cuaca
        efek: salju.adegan, potong, matahari: uniformBersama.skiArahMatahari.value, terikMatahari: terik,
        // Sinarnya meredup dulu, berganti arah selagi padam, lalu terang lagi; mendung (0,25) tanpa cakram.
        cakram: Math.min(1, Math.max(0, (uniformBersama.skiWarnaMatahari.value.r - 0.25) / 6)), dtMata,
        lensa: cuacaSalju.kabin ? 0 : c.saljuTurun, kompensasi: c.kompensasi, derau: DERAU[c.tampil], kondisi: c.tampil, pemain: orang.pemain.objek,
        wahana: p.faseLift === 'menumpang' ? { ...p.lift.wahana(p.lift.ambilLift(p.naik), p.lift.dudukan('pemain').wahana), jarak: 3.5 } : null,
      });
      ukur.panen();
      potong = false;
    },
    aturSkala,
    aturRupa(nama) { pasca.aturRupa(nama); aturSkala(pasca.atur.skala); },
    catatWaktu(ms) { skala?.catat(ms); },
    ukuran(l, t) {
      renderer.setSize(l, t);
      kamera.aspect = l / t;
      kamera.updateProjectionMatrix();
      pasca.ukuran(l, t);
      tinggiKanvas = t;
      aturSkala(pasca.atur.skala);
    },
    // Pemain dipindah jauh: bayangan dan riwayat gambar dimulai ulang.
    pindah() { potong = true; cahaya.segarkan(); },
  };
  return adegan;
}
