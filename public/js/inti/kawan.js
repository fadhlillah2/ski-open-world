// Menggambar pemain ski lain: yang dekat badan utuh, yang jauh satu kerumunan berinstance per bentuk kepala.
import { buatGerak } from '../gerak/pose.js';
import { MASUKAN_KOSONG } from '../fisika/ski.js';
import { LOD_BAWAAN } from '../karakter/karakter.js';
import { PAKAIAN } from '../karakter/warna.js';
import { besarWahana } from '../render/properti/kawanan.js';

const UTUH = 42, LEPAS = 48, GERAK = 70, JEJAK = 90, HILANG = 900; // m dari kamera
// Cahaya sekitar orang: 1 di luar, 0,55 di kabin gondola, 0,65 di bawah atap balai gondola dengan peralihan 2,5 m dari tepinya.
const BALAI = [-7.3, 10.3, -24.85, 9.95]; // tepi atap: x0, x1, z0, z1 (render/properti/stasiun.js)
export function teduhDi(daftarLift, pos, menumpang) {
  if (menumpang) return 0.55;
  let dalam = 0;
  for (const l of daftarLift) if (l.jenis === 'gondola') for (const [p, arah, sisi] of [[l.data.bawah, l.arah, 1], [l.data.atas, l.arah + Math.PI, -1]]) {
    const dx = pos[0] - p.x, dz = pos[2] - p.z, c = Math.cos(arah), s = Math.sin(arah), x = (dx * c - dz * s) * sisi, z = dx * s + dz * c;
    dalam = Math.max(dalam, Math.min(x - BALAI[0], BALAI[1] - x, z - BALAI[2], BALAI[3] - z));
  }
  return 1 - 0.5 * Math.min(1, dalam / 2.5);
}
// Jeda balik supaya orang yang bertahan di sekitar batas tidak berganti jala bolak-balik. kini = LOD sekarang, kosong bila baru muncul.
const JEDA_LOD = 1.5; // m
export const pilihLOD = (d, kini) => LOD_BAWAAN.filter((batas, i) => d >= batas + (kini <= i ? JEDA_LOD : 0)).length;
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
// Murid sekolah ski memakai rompi warna kelasnya di atas padu padan sendiri (karakter/warna.js: badan, bahu, lengan, panel samping).
export const rompi = (n, w) => ({ ...w, jaket: [hex(n), hex(n), w.jaket[2], w.jaket[1]], petak: null });

export const warnaMirip = (a, b) => [1, 3, 5].reduce((s, i) => s + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0) < 60;

export function buatKawan({ scene, karakter, medan, salju, pasca, npc, daftarLift }) {
  const orang = new Map(), kerumunan = {};
  for (const kepala of ['helm', 'kupluk']) { kerumunan[kepala] = karakter.buatKerumunan(npc.daftar.length, { varian: { kepala } }); scene.add(kerumunan[kepala].objek); }
  let jaketPemain = '#000000';
  // Benih pakaian tiap orang selain pelatih. Yang jaketnya mirip pemain memilih lagi sesudah semua orang lain, supaya jaminan npc/npc.js
  // tetap berlaku: serombongan tak ada jaket yang sama, segunung tak ada setelan yang sama, murid tak semerah pelatihnya.
  const MERAH = [PAKAIAN.merah.jaket[0], PAKAIAN.oranye.jaket[0]];
  function bagiPakaian() {
    const hasil = new Map(), jaket = new Map(), setelan = new Set(), ganti = [];
    const coba = (a, benih, longgar) => {
      const { jaket: [j], celana } = karakter.acak(benih).warna, lain = jaket.get(a.g) ?? jaket.set(a.g, new Set()).get(a.g);
      if (!longgar && (lain.has(j) || setelan.has(`${j} ${celana}`) || (a.jenis === 'murid' && MERAH.includes(j)))) return false;
      hasil.set(a.id, benih); lain.add(j); setelan.add(`${j} ${celana}`);
      return true;
    };
    const mirip = (benih) => warnaMirip(karakter.acak(benih).warna.jaket[0], jaketPemain);
    for (const a of npc.daftar) if (a.jenis !== 'pelatih') { if (mirip(a.tubuh.benih)) ganti.push(a); else coba(a, a.tubuh.benih, true); }
    for (const a of ganti) {
      let { benih } = a.tubuh, n = 0;
      do benih += 1000; while (++n < 500 && (mirip(benih) || !coba(a, benih)));
      if (!hasil.has(a.id)) coba(a, benih, true); // persediaan habis
    }
    return hasil;
  }
  let pakaian = bagiPakaian();
  const warnaOrang = (a) => {
    if (a.jenis === 'pelatih') return 'pelatih';
    const { warna } = karakter.acak(pakaian.get(a.id));
    return a.pakaian.rompi ? rompi(a.pakaian.rompi, warna) : warna;
  };
  function baru(a, i) {
    const { varian, postur } = karakter.acak(a.tubuh.benih);
    return { gerak: buatGerak(a.gaya), pose: null, warna: warnaOrang(a), varian, postur, utuh: null, giliran: i % 6, tunda: 0, com: [0, 0, 0], tampil: false, tempat: -1 };
  }
  // Pose lama digeser mengikuti badan sampai pose berikutnya dihitung.
  function geser(o, k) {
    const { pose, com } = o, dx = k.com[0] - com[0], dy = k.com[1] - com[1], dz = k.com[2] - com[2];
    o.selisih = [dx, dy, dz];
    for (const p of [pose.pinggul, pose.ski.ki.pos, pose.ski.ka.pos, pose.tongkat.ki.pos, pose.tongkat.ka.pos]) { p[0] += dx; p[1] += dy; p[2] += dz; }
    com[0] = k.com[0]; com[1] = k.com[1]; com[2] = k.com[2];
  }
  function lepas(o) {
    if (o.utuh?.objek.visible) { o.utuh.objek.visible = false; pasca.lepas(o.utuh.objek); }
  }
  const dekat = []; // [{jarak, keadaan, pose}] terdekat untuk bayangan kontak dan suara
  let bingkai = 0;
  const kawan = {
    dekat,
    get jaketPemain() { return jaketPemain; },
    set jaketPemain(hex) {
      jaketPemain = hex;
      const lama = pakaian;
      pakaian = bagiPakaian();
      for (const a of npc.daftar) {
        const o = orang.get(a.id);
        if (!o || lama.get(a.id) === pakaian.get(a.id)) continue;
        o.warna = warnaOrang(a); o.utuh?.aturWarna(o.warna); o.tempat = -1;
      }
    },
    // letak(pose, keadaan): ski yang tidak di kaki (rak gondola) ditaruh pemanggil.
    langkah(dt, dtDunia, kamera, letakSki) {
      bingkai++;
      dekat.length = 0;
      const n = { helm: 0, kupluk: 0 }, { x, y, z } = kamera.position;
      npc.daftar.forEach((a, i) => {
        let o = orang.get(a.id);
        const k = a.keadaan, d = Math.hypot(k.pos[0] - x, k.pos[1] - y, k.pos[2] - z);
        // Penumpang hilang bersama kursi atau kabinnya; yang ditarik batang T berdiri di salju dan tetap tampak.
        const tanpaWahana = a.fase === 'lift' && a.duduk?.fase === 'menumpang' && a.duduk.lift !== 'tarik' && besarWahana(d) < 0.55;
        if (!a.tampak || d > HILANG || tanpaWahana) { if (o) { lepas(o); o.tampil = false; } return; }
        if (!o) orang.set(a.id, o = baru(a, i));
        o.tunda += dtDunia;
        // Lompatan tempat (dipindahkan, atau hilang lalu muncul) menuntut pose baru saat itu juga, dari gerak yang diulang.
        const lompat = !o.tampil || Math.hypot(k.com[0] - o.com[0], k.com[2] - o.com[2]) > 3 + 40 * dtDunia;
        const sela = d < GERAK ? (d > 8 && k.laju < 0.3 ? 2 : 1) : d < 200 ? 2 : 6;
        if (lompat || (bingkai + o.giliran) % sela === 0) {
          if (lompat && o.pose) o.gerak = buatGerak(a.gaya);
          o.pose = o.gerak.langkah(Math.min(0.1, o.tunda), k, a.masukan ?? MASUKAN_KOSONG, medan);
          if (a.duduk && a.fase === 'lift') letakSki(o.pose, a.duduk);
          o.tunda = 0;
          for (let c = 0; c < 3; c++) o.com[c] = k.com[c];
          o.selisih = null;
        } else geser(o, k);
        o.tampil = true;
        const utuh = d < (o.utuh?.objek.visible ? LEPAS : UTUH);
        if (utuh) {
          if (!o.utuh) { o.utuh = karakter.buat({ warna: o.warna, varian: o.varian, postur: { ...o.postur, tinggi: a.skala } }); o.utuh.objek.visible = false; scene.add(o.utuh.objek); }
          o.utuh.objek.visible = true;
          pasca.tandai(o.utuh.objek, () => a.keadaan.com); // tiap bingkai: yang sempat ditolak karena id habis dicoba lagi
          o.utuh.aturLOD(pilihLOD(d, o.utuh.lod));
          o.utuh.aturTeduh(teduhDi(daftarLift, k.com, a.fase === 'lift' && a.duduk?.lift === 'gondola' && a.duduk.fase === 'menumpang'));
          o.utuh.terapkan(o.pose, dtDunia);
          // Depan dulu, supaya yang tertutup tak ikut diarsir: three mengurutkan menurut bahan sebelum jarak. Urutan bulatnya milik pasca.tandai.
          for (const m of o.utuh.objek.children) m.renderOrder = Math.floor(m.renderOrder) + d / 1000;
          o.tempat = -1;
        } else {
          lepas(o);
          const g = kerumunan[o.varian.kepala], t = n[o.varian.kepala]++;
          const pindah = o.tempat !== t || g.isi?.[t] !== o;
          if (pindah) { (g.isi ??= [])[t] = o; o.tempat = t; g.warnai(t, o.warna); }
          if (o.selisih && !pindah) g.geser(t, ...o.selisih); else g.pasang(t, o.pose, a.skala);
        }
        if (d < JEJAK && dt > 0 && a.fase !== 'lift') salju.tulis(a.id, k, { pose: o.pose, dt: dtDunia, semburan: d < 45 ? 1 : 0.5 });
        if (d < 60) dekat.push({ jarak: d, keadaan: k, pose: o.pose, laju: k.laju });
      });
      kerumunan.helm.jumlah = n.helm; kerumunan.kupluk.jumlah = n.kupluk;
      dekat.sort((p, q) => p.jarak - q.jarak);
    },
  };
  return kawan;
}
