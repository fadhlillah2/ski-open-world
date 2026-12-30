// Halaman uji: tiap layar di atas salju terang dan gelap, memakai medan tiruan berantarmuka sama dengan dunia/medan.js.
import { buatAntarmuka } from '../js/antarmuka/antarmuka.js';
import { ACUAN } from '../js/balap/acuan.js';
import { buatSki } from '../js/fisika/ski.js';
import { buatMasukan } from '../js/masukan/masukan.js';
import { buatGraf, buatSuara, buatUrutan, siapkanBahan } from '../js/suara/suara.js';

const url = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

// ---- latar: salju bergelombang dengan hutan, terang atau gelap ----
function lukisLatar(gelap) {
  const k = $('latar');
  const [w, h] = [k.width = innerWidth, k.height = innerHeight];
  const g = k.getContext('2d');
  const langit = g.createLinearGradient(0, 0, 0, h * 0.4);
  for (const [i, c] of (gelap ? ['#1d2b45', '#5b5f7d'] : ['#7fb0dd', '#dfeaf4']).entries()) langit.addColorStop(i, c);
  g.fillStyle = langit;
  g.fillRect(0, 0, w, h);
  const lereng = (y0, tinggi, f, warna) => {
    const isi = g.createLinearGradient(0, y0 * h - tinggi, w * 0.3, h);
    warna.forEach((c, i) => isi.addColorStop(i / (warna.length - 1), c));
    g.fillStyle = isi;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) g.lineTo(x, y0 * h - tinggi * (Math.sin(x * f + 1) + 0.5 * Math.sin(x * f * 2.7)));
    g.lineTo(w, h);
    g.fill();
  };
  lereng(0.36, 60, 0.006, gelap ? ['#4b5574', '#2c3654'] : ['#ffffff', '#c3d8ec']);
  g.fillStyle = gelap ? '#0f1a22' : '#28443f';
  for (let i = 0; i < 260; i++) {
    const x = (i * 97.31) % w;
    const y = h * (0.42 + 0.1 * ((i * 0.618) % 1));
    const t = 18 + 30 * ((i * 0.377) % 1);
    g.beginPath();
    g.moveTo(x, y - t);
    g.lineTo(x + t * 0.25, y);
    g.lineTo(x - t * 0.25, y);
    g.fill();
  }
  lereng(0.52, 34, 0.004, gelap ? ['#3b4766', '#1a2440'] : ['#ffffff', '#f3f8fc', '#ffffff']);
}

// ---- medan tiruan ----
const bukit = (x, z) => {
  const d = Math.hypot(x + 700, z + 500);
  return 1100 * Math.exp(-((d / 1500) ** 2)) + 60 * Math.sin(x * 0.006) * Math.cos(z * 0.005) + 190 * Math.exp(-(((x - 500) / 420) ** 2) - ((z + 900) / 500) ** 2)
    + 14 * Math.sin(x * 0.021 + z * 0.013) + 8 * Math.sin(z * 0.037 - x * 0.011);
};
const lintasan = (a, b, kelok, n = 60) => Array.from({ length: n }, (_, i) => {
  const t = i / (n - 1);
  const s = Math.sin(t * Math.PI) * kelok + Math.sin(t * Math.PI * 3) * kelok * 0.25;
  const p = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / p * s, a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) / p * s];
});
const jalur = [
  ['Embun', 'hijau', [300, 700], [1300, 900], 60], ['Kelana', 'hijau', [480, -900], [1350, 860], -420],
  ['Arunika', 'biru', [-690, -480], [300, 120], -190], ['Lembah Sunyi', 'biru', [-760, -380], [260, 760], 330],
  ['Cemara', 'biru', [320, 130], [1290, 860], -120], ['Punggung Naga', 'merah', [-720, -430], [330, 640], 90],
  ['Elang', 'merah', [470, -880], [360, 110], 120], ['Gelombang', 'hitam', [-690, -440], [60, 360], 40],
  ['Celah Batu', 'hitam', [-660, -510], [40, -130], -40], ['Taman', 'hitam', [90, 330], [330, 690], -50],
].map(([nama, tingkat, a, b, kelok], i) => {
  const garis = lintasan(a, b, kelok);
  let panjang = 0;
  for (let k = 1; k < garis.length; k++) panjang += Math.hypot(garis[k][0] - garis[k - 1][0], garis[k][1] - garis[k - 1][1]);
  return { id: i + 1, nama, tingkat, garis, lebar: garis.map(() => 30), panjang, turun: bukit(...a) - bukit(...b) };
});
const ujung = (x, z) => ({ x, z, arah: 0 });
const lift = [
  { id: 1, nama: 'Gondola Arunika', jenis: 'gondola', bawah: ujung(1330, 850), atas: ujung(-640, -430), menara: [], kecepatan: 6 },
  { id: 2, nama: 'Kursi Elang', jenis: 'kursi', bawah: ujung(400, 140), atas: ujung(520, -860), menara: [], kecepatan: 4.5 },
  { id: 3, nama: 'Tarik Taman', jenis: 'tarik', bawah: ujung(300, 740), atas: ujung(110, 300), menara: [], kecepatan: 2.6 },
];
const pohon = [];
for (let i = 0; i < 14000; i++) {
  const x = -1200 + ((i * 0.754877) % 1) * 3000;
  const z = -1400 + ((i * 0.569840) % 1) * 2900;
  const y = bukit(x, z);
  const kosong = jalur.some((j) => j.garis.some(([a, b]) => Math.hypot(a - x, b - z) < 38));
  if (y < 560 + 90 * Math.sin(x * 0.01) && Math.sin(x * 0.004) + Math.sin(z * 0.005 + 1) > -0.4 && !kosong) pohon.push({ x, z, skala: 1, putar: 0, jenis: 0 });
}
const medan = { tinggi: bukit, jalur, lift, pohon };
const balapan = [
  { id: 'raksasa', nama: 'Slalom raksasa Elang', jalur: 7, keterangan: '24 gerbang, belokan lebar dan cepat' },
  { id: 'slalom', nama: 'Slalom Arunika', jalur: 3, keterangan: '32 gerbang rapat' },
  { id: 'naga', nama: 'Adu cepat Punggung Naga', jalur: 6, keterangan: 'Melawan tiga pemain sampai bawah' },
];

// ---- rakit ----
const masukan = buatMasukan();
window.__kabar = [];
const catat = (nama) => (isi) => window.__kabar.push([nama, isi]);
const paketPakaian = url.has('tanpapaket') ? undefined : {
  biruKrem: 'Biru tua, celana krem', merahArang: 'Merah bata, celana arang', zaitunPasir: 'Zaitun, celana krem',
  abuMarun: 'Abu, celana marun', kuningBiru: 'Kuning tua, celana biru', toskaAbu: 'Toska, celana abu',
  langitMerah: 'Biru langit, celana merah', hitamBata: 'Hitam, celana bata', pasirZaitun: 'Pasir, celana zaitun',
  hijauArang: 'Hijau pinus, celana arang', oranyeBiru: 'Jingga bata, celana biru abu',
};
const ui = buatAntarmuka({ masukan, paketPakaian, bahasa: url.get('bahasa') ?? 'id', saat: { mulai: catat('mulai'), balapan: catat('balapan'), foto: catat('foto'), layar: catat('layar') } });
ui.setelan.dengar((nama, nilai) => window.__kabar.push(['setelan', [nama, nilai]]));

const info = { laju: 0, pos: [120, 0, 60], arah: -2.2, jalurId: 0, dekatLift: null, diLift: false, jatuh: false, trik: null, balapan: null };
const main = (lain) => () => { ui.ganti('main'); Object.assign(info, { laju: 17.4 }, lain); };
const isiWaktu = () => localStorage.setItem('ski.waktu.1', JSON.stringify({ raksasa: [112.4, 118.9, 121.37, 140.02].map((waktu, i) => ({ waktu, tanggal: Date.UTC(2026, 11, 20 + i) })) }));
const buka = (nama) => () => {
  ui.ganti('main');
  ui.ganti('jeda');
  [...document.querySelectorAll('.menu .papan')].find((p) => p.textContent === nama).click();
};
const hasilUji = (lain) => () => { isiWaktu(); ui.hasilBalapan({ id: 'raksasa', nama: 'Slalom raksasa Elang', sah: true, terlewat: [], medali: null, acuan: ACUAN.raksasa, ...lain }); };
const ADEGAN = {
  awal: () => {},
  memuat: () => {},
  petunjuk: () => document.querySelector('.ajak').click(),
  bermain: main({}),
  jalur: main({ jalurId: 6 }),
  lift: main({ dekatLift: 2, laju: 2 }),
  start: main({ dekatBalap: 'Slalom Arunika', laju: 0 }),
  jatuh: main({ jatuh: true, laju: 0 }),
  trik: main({ trik: { nama: 'Putar 360, mute', nilai: 1240, status: 'bersih' } }),
  gagal: main({ trik: { nama: 'Salto belakang', nilai: 0, status: 'jatuh' } }),
  hitung: main({ laju: 0, balapan: { status: 'hitung', hitung: 2.4 } }),
  balapan: () => { main({ balapan: { status: 'jalan', waktu: 41.27, gerbang: 14, jumlahGerbang: 24 } })(); ui.kejadianBalap({ jenis: 'selisih', detik: -0.42 }); },
  terlewat: () => { main({ balapan: { status: 'jalan', waktu: 72.9, posisi: 2, peserta: 4 } })(); ui.kejadianBalap({ jenis: 'terlewat', nomor: 15 }); },
  tujuan: () => {
    ui.ganti('peta');
    document.querySelectorAll('.peta .baris')[8].click();
    main({ laju: 0 })();
  },
  ringkasan: () => { main({ diLift: true, laju: 5 })(); ui.ringkasan({ jalur: [3, 5], jarak: 3420, turun: 612, lajuMaks: 19.8 }); },
  film: () => { main({ jalurId: 6 })(); document.querySelector('.ski-ui').classList.add('film'); },
  peta: () => ui.ganti('peta'),
  jeda: () => ui.ganti('jeda'),
  menubalapan: () => { isiWaktu(); buka('Balapan')(); },
  cuaca: buka('Cuaca'),
  mutu: buka('Mutu gambar'),
  rupa: buka('Rupa gambar'),
  kendali: buka('Kendali'),
  suara: buka('Suara'),
  kenyamanan: buka('Kenyamanan'),
  pakaian: buka('Pakaian'),
  filmfoto: buka('Film dan foto'),
  hasil: hasilUji({ waktu: 104.61, medali: 'emas' }),
  hasilperak: hasilUji({ waktu: 113.02, medali: 'perak', posisi: 2, peserta: 4 }),
  hasiltanpa: hasilUji({ waktu: 146.2 }),
  hasilgagal: hasilUji({ waktu: 109.1, sah: false, terlewat: [7, 15] }),
  foto: () => ui.ganti('foto'),
};
for (const nama of Object.keys(ADEGAN)) {
  const b = document.createElement('button');
  b.textContent = nama;
  b.onclick = ADEGAN[nama];
  $('adegan').append(b);
}

const gelap = url.get('latar') === 'gelap';
lukisLatar(gelap);
addEventListener('resize', () => lukisLatar(gelap));
$('uji').hidden = url.has('bersih');
if (url.has('teks')) ui.setelan.ubah('ukuranTeks', Number(url.get('teks')));

const ekor = [];
window.__uji = { ui, masukan, info, medan, ekor };
window.__langkah = (dt) => {
  masukan.aturKonteks(info);
  masukan.langkah(dt);
  ui.langkah(dt, info);
  for (const f of ekor) f(dt);
};

// ---- suara ----
const TANAH = { giling: 1, bubuk: 0, es: 0, gundukan: 0 };
const keadaanSki = ({ laju = 0, selip = 0, beban = 1, tepi = 0, ...lain }) => ({
  pos: [0, 0, -6], kec: [0, 0, -laju], laju, g: beban, jongkok: 0, diUdara: false, jatuh: false, menumpang: null, kejadian: [], tanah: TANAH,
  ski: { ki: { kontak: true, beban: beban * 0.35, tepi, selip }, ka: { kontak: true, beban: beban * 0.65, tepi, selip } }, ...lain,
});
const kameraDi = (laju, arah = 0) => ({ pos: [0, 0, 0], arah, kec: [0, 0, -laju] });
const antara = (t, a, b) => t >= a && t < b;

// Tiap skenario: lama dan fungsi (t, dt) -> data hitungSuara. lewat(x) benar pada langkah yang melewati detik x.
const SKENARIO = {
  turun: [26, (t, dt) => {
    const lewat = (x) => t >= x && t - dt < x;
    const laju = t < 4 ? t * 4 : t < 10 ? 16 : t < 13 ? 16 - (t - 10) * 2.5 : t < 21.5 ? 13 : t < 24 ? Math.max(0, 13 - (t - 21.5) * 6) : 0;
    const fase = Math.sin((t - 4) * Math.PI / 1.5);
    const belok = antara(t, 4, 10) || antara(t, 17, 20);
    const kejadian = [];
    if (belok) for (let x = 4; x < 20; x += 1.5) if (lewat(x)) kejadian.push({ jenis: 'ganti_tepi', laju, sisi: x % 3 < 1.5 ? 1 : -1 }, { jenis: 'tancap_tongkat', sisi: x % 3 < 1.5 ? 1 : -1, kuat: 0.7 });
    if (lewat(15)) kejadian.push({ jenis: 'lepas_landas', vn: 3 });
    if (lewat(16.2)) kejadian.push({ jenis: 'mendarat', vn: 5.5 });
    if (lewat(21.5)) kejadian.push({ jenis: 'jatuh', laju });
    const tanah = antara(t, 13, 15) ? { ...TANAH, es: 1 } : antara(t, 17, 20) ? { ...TANAH, giling: 0, bubuk: 0.9 } : TANAH;
    return {
      ski: keadaanSki({
        laju, kejadian, tanah, diUdara: antara(t, 15, 16.2), jatuh: antara(t, 21.5, 24),
        tepi: belok ? fase : 0, beban: belok ? 0.5 + 1.2 * Math.abs(fase) : 1,
        selip: antara(t, 10, 13) ? 3.8 : antara(t, 13, 15) ? 1.6 : belok ? 0.25 : 0.1,
      }),
      kamera: kameraDi(laju), cuaca: 'pagi', lift: [],
    };
  }],
  lift: [22, (t) => {
    const pos = [0, 5, 20 - t * 5];
    return {
      ski: keadaanSki({ laju: 5, pos, menumpang: { jenis: 'kursi' } }), kamera: { pos, arah: 0, kec: [0, 0, -5] }, cuaca: 'pagi',
      lift: [{ id: 1, jenis: 'kursi', bawah: { x: 0, z: 18 }, atas: { x: 0, z: -400 }, menara: [{ x: 0, z: -20 }, { x: 0, z: -65 }] }],
    };
  }],
  badai: [12, (t) => ({
    ski: keadaanSki({ laju: 9, tanah: { ...TANAH, giling: 0.4, bubuk: 0.6 }, tepi: Math.sin(t * 2), selip: 0.6 }), kamera: kameraDi(9), cuaca: 'salju', lift: [],
    lain: [{ pos: [4, 0, 30 - t * 6], kec: [0, 0, -15], selip: 1.5 }],
  })],
};
// Fisika sungguhan di medan tiruan, dengan masukan belok bergantian, rem di akhir, dan satu lompatan.
function skenarioFisika() {
  const ski = buatSki({ medan: { ...medan, permukaan: (x, z, o) => Object.assign(o, TANAH) } });
  ski.taruh(-350, -260, -2.1, 11);
  const lalu = [];
  return [20, (t, dt) => {
    const k = ski.langkah(dt, {
      belok: t > 15 ? 0 : Math.sign(Math.sin(t * 2.1)) * 0.5, tekuk: 0, rem: t > 16 ? 1 : 0, dorong: 0, lompat: antara(t, 9.4, 9.9), putar: 0, salto: 0, grab: null,
    });
    lalu.push({ pos: [...k.pos], kec: [...k.kec], arah: Math.atan2(-k.kec[0], -k.kec[2]) });

    return { ski: k, kamera: lalu[Math.max(0, lalu.length - 36)], cuaca: 'pagi', lift: [] };
  }];
}

const LAJU_REKAM = 44100;
async function rendam(nama) {
  const [lama, data] = nama === 'fisika' ? skenarioFisika() : SKENARIO[nama];
  const ctx = new OfflineAudioContext(2, lama * LAJU_REKAM, LAJU_REKAM);
  const graf = buatGraf(ctx, await siapkanBahan());
  const urutan = buatUrutan();
  const dt = 1 / 60;
  for (let t = dt; t < lama; t += dt) {
    const { p, picu } = urutan(dt, data(t, dt));
    graf.terapkan(p, t);
    for (const b of picu) graf.picu(b, t);
  }
  return ctx.startRendering();
}
// WAV 16 bit; nilainya tidak dipangkas diam-diam: puncak asli ikut dipulangkan.
async function rekamWav(nama) {
  const buffer = await rendam(nama);
  const kanal = [buffer.getChannelData(0), buffer.getChannelData(1)];
  const isi = new DataView(new ArrayBuffer(44 + buffer.length * 4));
  const huruf = (di, teks) => [...teks].forEach((h, i) => isi.setUint8(di + i, h.charCodeAt(0)));
  huruf(0, 'RIFF'); isi.setUint32(4, 36 + buffer.length * 4, true); huruf(8, 'WAVEfmt ');
  isi.setUint32(16, 16, true); isi.setUint16(20, 1, true); isi.setUint16(22, 2, true);
  isi.setUint32(24, LAJU_REKAM, true); isi.setUint32(28, LAJU_REKAM * 4, true); isi.setUint16(32, 4, true); isi.setUint16(34, 16, true);
  huruf(36, 'data'); isi.setUint32(40, buffer.length * 4, true);
  let puncak = 0;
  for (let i = 0; i < buffer.length; i++) {
    for (let k = 0; k < 2; k++) {
      const v = kanal[k][i];
      puncak = Math.max(puncak, Math.abs(v));
      isi.setInt16(44 + i * 4 + k * 2, Math.max(-1, Math.min(1, v)) * 32767, true);
    }
  }
  return { blob: new Blob([isi], { type: 'audio/wav' }), puncak };
}
window.__wav = async (nama) => {
  const { blob, puncak } = await rekamWav(nama);
  const isi = await new Promise((lanjut) => { const r = new FileReader(); r.onload = () => lanjut(r.result.split(',')[1]); r.readAsDataURL(blob); });
  return { isi, puncak };
};
window.__skenario = [...Object.keys(SKENARIO), 'fisika'];

// Panel penguji: penggeser menggantikan keadaan fisika.
const GESER = { laju: [0, 35, 14], selip: [0, 6, 0.2], beban: [0, 2.5, 1], tepi: [0, 1.2, 0.5], bubuk: [0, 1, 0], es: [0, 1, 0], gundukan: [0, 1, 0], menoleh: [-1.5, 1.5, 0], stasiun: [0, 150, 150], lain: [2, 60, 60] };
const nilai = Object.fromEntries(Object.entries(GESER).map(([n, g]) => [n, g[2]]));
for (const [n, [min, max, awal]] of Object.entries(GESER)) {
  const l = document.createElement('label');
  l.innerHTML = `${n}<input type="range" min="${min}" max="${max}" step="0.01" value="${awal}"><output>${awal}</output>`;
  l.children[0].oninput = (e) => { nilai[n] = Number(e.target.value); l.children[1].value = e.target.value; };
  $('penggeser').append(l);
}
let suara = null;
$('nyala').onclick = async () => {
  suara ??= buatSuara({ bahan: await siapkanBahan(), setelan: ui.setelan.isi });
  await suara.nyalakan();
  ui.setelan.dengar(() => suara.segar());
  ekor.push((dt) => {
    const { laju, selip, beban, tepi, bubuk, es, gundukan } = nilai;
    suara.jeda(ui.berhenti);
    suara.langkah(dt, {
      ski: keadaanSki({ laju, selip, beban, tepi, tanah: { giling: 1 - bubuk, bubuk, es, gundukan } }), kamera: kameraDi(laju, nilai.menoleh), cuaca: ui.setelan.isi.kondisi,
      lift: [{ id: 1, jenis: 'kursi', bawah: { x: nilai.stasiun, z: 0 }, atas: { x: 5000, z: 0 } }], lain: [{ pos: [nilai.lain, 0, 0], kec: [0, 0, -12], selip: 2 }],
    });
  });
};
$('rekam').onclick = async () => {
  for (const nama of window.__skenario) {
    const { blob } = await rekamWav(nama);
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${nama}.wav` });
    a.click();
    URL.revokeObjectURL(a.href);
  }
};
for (const jenis of ['ganti_tepi', 'tancap_tongkat', 'lepas_landas', 'mendarat', 'jatuh', 'naik_rail', 'menara', 'gerbang']) {
  const b = document.createElement('button');
  b.textContent = jenis;
  b.onclick = async () => {
    const { bunyiKejadian } = await import('../js/suara/parameter.js');
    suara?.picu(bunyiKejadian({ jenis, vn: 5, laju: 15, rail: 'rail' }) ?? { bunyi: jenis, kuat: 0.8, pan: 0 });
  };
  $('picu').append(b);
}

await document.fonts.load('600 20px Signika');
const adegan = url.get('adegan') ?? 'awal';
if (adegan === 'memuat') {
  ui.muat(0.42, 'Memuat hutan');
} else {
  await ui.pasangMedan(medan, balapan, (m) => ui.muat(m, 'Melukis peta'));
  ui.siap();
  window.__langkah(0);
  ADEGAN[adegan]();
}
window.__siap = true;
if (!window.__rekam) {
  let lalu = performance.now();
  const putar = (kini) => {
    window.__langkah(Math.min((kini - lalu) / 1000, 0.1));
    lalu = kini;
    requestAnimationFrame(putar);
  };
  requestAnimationFrame(putar);
}
