// Mengenali dan menilai trik dari keadaan fisika/ski.js: putaran, salto, grab, dan luncur di rel.
// Yang dinilai hanya yang benar-benar terjadi di fisika; masukan pemain tidak dibaca.
import { jepit, bungkus, qPutar } from '../fisika/mat.js';

const NILAI_PUTAR = [0, 150, 400, 700, 1100, 1600, 2200, 2900, 3700]; // per 180 derajat
const NILAI_SALTO = [0, 700, 1900, 3600];
const NAMA_GRAB = { mute: 'mute', safety: 'safety', japan: 'japan', tail: 'tail', nose: 'nose', truckdriver: 'truckdriver' };
const NILAI_GRAB = { mute: 100, safety: 100, japan: 150, tail: 150, nose: 160, truckdriver: 200 };
const UDARA_MIN = 0.45; // s; lompatan lebih pendek tanpa putaran hanya gundukan
const SELA = 2.2; // s di salju sebelum rangkaian ditutup
const PASTI = 0.9; // s sesudah mendarat, jatuh masih membatalkan trik
const INGATAN = 12;

// Dibulatkan ke 180 derajat terdekat; perlu lewat 2/3 jalan supaya dihitung.
const setengahPutaran = (r) => Math.floor(Math.abs(r) / Math.PI + 1 / 3);

// data = {putar (rad), balik (jumlah salto, + depan, - belakang), waktu, puncak, jauh, grab:[{jenis, lama}], mutu, bersih, mundurAwal, mundur}
export function nilaiUdara(d) {
  const putar = setengahPutaran(d.putar), salto = Math.abs(d.balik);
  const grab = d.grab.filter((g) => g.lama >= 0.15);
  if (!putar && !salto && !grab.length && (d.waktu < UDARA_MIN || d.puncak < 0.35)) return null;
  const depan = d.balik > 0, bagian = [];
  let nilai = NILAI_PUTAR[Math.min(putar, 8)] + NILAI_SALTO[Math.min(salto, 3)];
  if (salto && putar) {
    nilai *= 1.25;
    const total = putar * 180 + salto * 360;
    bagian.push(putar === 1 && salto === 1 ? `${depan ? 'Misty' : 'Rodeo'} 540` : `${salto > 1 ? 'Double cork' : 'Cork'} ${total}`);
  } else if (salto) bagian.push(`${['', '', 'Double ', 'Triple '][salto] ?? ''}${depan ? 'frontflip' : 'backflip'}`);
  else if (putar) bagian.push(String(putar * 180));
  for (const g of grab) { nilai += NILAI_GRAB[g.jenis] + 180 * Math.min(1.2, g.lama); bagian.push(NAMA_GRAB[g.jenis]); }
  const lurus = !bagian.length;
  if (lurus) bagian.push('Lompatan lurus');
  if (d.mundurAwal) bagian.unshift('switch');
  nilai += 45 * Math.min(6, d.puncak) + 5 * Math.min(40, d.jauh) + 80 * jepit(d.waktu - UDARA_MIN, 0, 2.5);
  if (d.mundurAwal || d.mundur) nilai *= 1.1;
  const nama = bagian.join(' ');
  return { nama: nama[0].toUpperCase() + nama.slice(1), nilai, lurus };
}

// data = {rail:'rail'|'box', jarak, tuntas, sikap:{lurus, samping, mundur} dalam detik, gantiArah, putarMasuk}
export function nilaiRail(d) {
  if (d.jarak < 1.5) return null;
  const total = d.sikap.lurus + d.sikap.samping + d.sikap.mundur || 1, samping = d.sikap.samping / total > 0.4;
  const masuk = Math.round(Math.abs(d.putarMasuk) / (Math.PI / 2)), benda = d.rail === 'box' ? 'boks' : 'rel';
  let nilai = (60 + 22 * d.jarak) * (samping ? 1.7 : d.sikap.mundur / total > 0.5 ? 1.4 : 1) * (d.rail === 'rail' ? 1.2 : 1) * (d.tuntas ? 1 : 0.6);
  nilai += 140 * d.gantiArah + (masuk >= 2 ? 110 * (masuk - 1) : 0);
  let nama = samping ? `Slide menyamping di ${benda}` : d.sikap.mundur / total > 0.5 ? `Slide switch di ${benda}` : `Slide lurus di ${benda}`;
  if (masuk >= 2) nama = `${masuk * 90} masuk, ${nama[0].toLowerCase()}${nama.slice(1)}`;
  if (d.gantiArah) nama += `, ganti arah${d.gantiArah > 1 ? ` ${d.gantiArah} kali` : ''}`;
  return { nama, nilai };
}

export function buatTrik() {
  const riwayat = [];
  let udara = null, rail = null, info = null, menunggu = null, diSalju = 9, rangkaian = [];
  let kejadian = [];

  const potongan = (nama) => Math.max(0.25, 0.7 ** riwayat.filter((n) => n === nama).length);
  function catat(hasil, status, tambahan = {}) {
    if (!hasil) return;
    const kali = status === 'jatuh' ? 0 : (status === 'goyah' ? 0.6 : 1) * potongan(hasil.nama);
    const t = { nama: hasil.nama, nilai: Math.round((hasil.nilai * kali) / 10) * 10, status, ...tambahan };
    info = t;
    if (status !== 'jatuh') {
      riwayat.push(t.nama);
      if (riwayat.length > INGATAN) riwayat.shift();
      if (!hasil.lurus) rangkaian.push(t);
      menunggu = { sisa: PASTI, t };
    }
    kejadian.push({ jenis: 'trik', ...t });
  }
  function batalkan({ t }) {
    const batal = { ...t, nilai: 0, status: 'jatuh' };
    if (!kejadian.some((e) => e.status === 'jatuh')) info = batal; // lompatan yang gagal di langkah ini yang ditampilkan
    kejadian.push({ jenis: 'trik', ...batal });
    riwayat.splice(riwayat.lastIndexOf(t.nama), 1);
  }
  function tutupRangkaian() {
    if (rangkaian.length > 1) {
      const jumlah = rangkaian.reduce((a, t) => a + t.nilai, 0), bonus = Math.round((jumlah * 0.15 * (rangkaian.length - 1)) / 10) * 10;
      info = { nama: rangkaian.map((t) => t.nama).join(' + '), nilai: jumlah + bonus, status: 'bersih' };
    }
    rangkaian = [];
  }
  const lepasUdara = () => { udara = null; if (info?.status === 'udara') info = null; };
  const buatUdara = (k, mundur, dariRel = false) => ({ x: k.pos[0], z: k.pos[2], mundur, dariRel, grab: [], tampil: null, balik: 0, terbalik: false });
  const atas = [0, 1, 0];
  const jauhDari = (u, k) => Math.hypot(k.pos[0] - u.x, k.pos[2] - u.z);

  return {
    // Untuk HUD: {nama, nilai, status:'udara'|'bersih'|'goyah'|'jatuh'} atau null.
    get info() { return info; },
    get kejadian() { return kejadian; }, // {jenis:'trik', nama, nilai, status} selama langkah terakhir
    // Pemain dipindahkan (peta, balapan, naik lift): trik yang belum selesai dibuang.
    potong() { tutupRangkaian(); lepasUdara(); rail = menunggu = null; },

    // Panggil sekali tiap ski.langkah(); `kejadian` keadaan hanya berlaku untuk satu langkah.
    langkah(dt, k) {
      kejadian = [];
      if (menunggu && !rail && (menunggu.sisa -= dt) <= 0) menunggu = null; // di rel, grab yang dibawa naik ikut nasib relnya
      for (const e of k.kejadian) {
        if (e.jenis === 'lepas_landas') udara ??= buatUdara(k, k.mundur); // sesudah turun_rail di langkah yang sama, udaranya sudah ada
        else if (e.jenis === 'naik_rail') {
          // Lompatan yang mendarat di rel ikut dinilai bersama relnya.
          rail = { sikap: { lurus: 0, samping: 0, mundur: 0 }, arahLalu: null, gantiArah: 0, putarMasuk: e.udara?.putar ?? 0, arahMasuk: k.arah, akhirMundur: false };
          if (udara && e.udara) {
            const h = nilaiUdara({ putar: 0, balik: 0, waktu: 0, puncak: 0, jauh: 0, mundurAwal: false, mundur: false, grab: udara.grab });
            catat(h, 'bersih');
          }
          lepasUdara();
        } else if (e.jenis === 'turun_rail') {
          if (rail) catat(nilaiRail({ ...rail, rail: e.rail, jarak: e.jarak - (rail.dari ?? e.jarak), tuntas: e.tuntas }), 'bersih');
          udara = buatUdara(k, rail?.akhirMundur ?? false, true);
          rail = null;
        } else if (e.jenis === 'mendarat') {
          if (udara) {
            const h = nilaiUdara({ ...e, balik: udara.balik, grab: udara.grab, jauh: jauhDari(udara, k), mundurAwal: udara.mundur });
            // Turun lurus dari ujung rel bukan lompatan tersendiri.
            if (!(udara.dariRel && h?.lurus && !e.gagal)) catat(h, e.gagal ? 'jatuh' : e.bersih ? 'bersih' : 'goyah', { mutu: e.mutu, puncak: e.puncak, jauh: jauhDari(udara, k), waktu: e.waktu });
          }
          lepasUdara();
        } else if (e.jenis === 'jatuh') {
          if (udara?.tampil) catat(udara.tampil, 'jatuh');
          else {
            if (menunggu) batalkan(menunggu); // jatuh sesaat sesudah mendarat: trik terakhir batal
            if (rail) catat({ nama: 'Slide', nilai: 0 }, 'jatuh');
          }
          menunggu = rail = null;
          lepasUdara();
          rangkaian = [];
          diSalju = 9;
        }
      }
      if (udara && k.udara) {
        const u = k.udara;
        // Salto dihitung dari kepala yang melewati bawah; sudut di sumbu badan saling hapus bila sambil memutar.
        atas[0] = 0; atas[1] = 1; atas[2] = 0;
        qPutar(atas, k.badan, atas);
        if (atas[1] < 0.5) udara.arah ??= atas[0] * k.kec[0] + atas[2] * k.kec[2] > 0 ? 1 : -1;
        if (!udara.terbalik && atas[1] < -0.3) { udara.terbalik = true; udara.balik += udara.arah; } else if (atas[1] > 0.3) udara.terbalik = false;
        if (u.grab) {
          // Grab yang dilepas lalu diambil lagi tetap satu grab.
          const g = udara.grab.find((q) => q.jenis === u.grab);
          if (g) g.lama += dt; else udara.grab.push({ jenis: u.grab, lama: dt });
        }
        const h = nilaiUdara({ putar: u.putar, balik: udara.balik, waktu: u.waktu, puncak: u.puncak, jauh: jauhDari(udara, k), grab: udara.grab, mundurAwal: udara.mundur, mundur: false });
        udara.tampil = udara.dariRel && h?.lurus ? null : h;
        if (udara.tampil) info = { nama: h.nama, nilai: Math.round((h.nilai * potongan(h.nama)) / 10) * 10, status: 'udara' };
      }
      if (rail && k.menumpang && (k.menumpang.jenis === 'rail' || k.menumpang.jenis === 'box')) {
        const b = Math.abs(bungkus(k.arah - k.menumpang.arah)), sikap = b < 0.7 ? 'lurus' : b > 2.44 ? 'mundur' : 'samping';
        rail.dari ??= k.menumpang.s;
        rail.sikap[sikap] += dt;
        // Ganti arah dihitung antarsikap yang ditahan, bukan lintasan sesaat di antaranya.
        if (sikap === rail.calon) rail.lamaCalon += dt; else { rail.calon = sikap; rail.lamaCalon = 0; }
        if (rail.lamaCalon > 0.12 && sikap !== rail.arahLalu) {
          // Putaran masuk dihitung sampai ski mapan di sikap pertamanya; putar + = ke kanan, arah + = ke kiri.
          if (rail.arahLalu) rail.gantiArah++; else rail.putarMasuk -= bungkus(k.arah - rail.arahMasuk);
          rail.arahLalu = sikap;
        }
        rail.akhirMundur = b > Math.PI / 2;
      }
      if (k.diUdara || rail || k.jatuh) diSalju = 0;
      else if ((diSalju += dt) > SELA) tutupRangkaian();
      return kejadian;
    },
  };
}
