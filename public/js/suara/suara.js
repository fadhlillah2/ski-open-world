// Pemutar suara WebAudio. Graf dibuat di konteks apa pun, jadi rekaman uji lewat OfflineAudioContext memakai jalur yang sama.
import { BAHAN, LAJU_SAMPEL } from './bahan.js';
import { SUARA_LAIN, bunyiKejadian, hitungSuara, napas } from './parameter.js';

const LEMBUT = 0.045; // tetapan waktu perubahan parameter; di bawah ini terdengar klik

export async function siapkanBahan(maju = () => {}) {
  const hasil = {};
  const nama = Object.keys(BAHAN);
  for (const [i, n] of nama.entries()) {
    hasil[n] = BAHAN[n]();
    maju((i + 1) / nama.length);
    await new Promise((lanjut) => { setTimeout(lanjut); });
  }
  return hasil;
}

export function buatGraf(ctx, bahan) {
  const buffer = Object.fromEntries(Object.entries(bahan).map(([nama, isi]) => {
    const b = ctx.createBuffer(1, isi.length, LAJU_SAMPEL);
    b.copyToChannel(isi, 0);
    return [nama, b];
  }));
  const sambung = (...simpul) => { simpul.reduce((a, b) => a.connect(b)); return simpul.at(-1); };
  const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const saring = (jenis, f, q = 0.7) => {
    const s = ctx.createBiquadFilter();
    s.type = jenis;
    s.frequency.value = f;
    s.Q.value = q;
    return s;
  };
  const geser = (v = 0) => { const p = ctx.createStereoPanner(); p.pan.value = v; return p; };

  // ---- rantai mikrofon kamera aksi: potong rendah, tonjolan di 3 kHz, penguat otomatis, pembatas ----
  const bus = { angin: gain(1), ski: gain(1), sekitar: gain(1) };
  const campuran = gain(1);
  for (const b of Object.values(bus)) b.connect(campuran);
  const redup = saring('lowpass', 15000, 0.5);
  const tonjol = saring('peaking', 3100, 0.8);
  tonjol.gain.value = 3;
  const kompresor = ctx.createDynamicsCompressor();
  for (const [n, v] of Object.entries({ threshold: -28, knee: 20, ratio: 3.5, attack: 0.012, release: 0.28 })) kompresor[n].value = v;
  const pembatas = ctx.createWaveShaper();
  // Lurus sampai 0,6 lalu melengkung ke 0,95: keluaran tidak pernah menyentuh batas.
  pembatas.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = (i / 2048 - 1) * 2;
    const a = Math.abs(x);
    return Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35));
  });
  // Kurva pembatas meliputi masukan -2..2, jadi sinyal dibagi dua sebelum masuk.
  const tingkat = gain(0.8);
  const utama = gain(1);
  sambung(campuran, saring('highpass', 80, 0.6), redup, tonjol, kompresor, tingkat, gain(0.5), pembatas, utama, ctx.destination);

  // ---- sumber berulang ----
  function sumber(nama, mulai = 0) {
    const s = ctx.createBufferSource();
    s.buffer = buffer[nama];
    s.loop = true;
    s.start(0, mulai);
    return s;
  }
  function lapis(nama, mulai, saringan, tujuan, pan = 0) {
    const s = sumber(nama, mulai);
    const g = gain();
    const p = geser(pan);
    sambung(s, ...saringan, g, p, tujuan);
    return { s, g: g.gain, p: p.pan, f: saringan[0]?.frequency, laju: s.playbackRate };
  }
  const angin = {
    gemuruh: [-0.5, 0.5].map((p, i) => lapis('gemuruh', i * 4.3, [saring('lowpass', 420, 0.5)], bus.angin, p)),
    desir: [-0.6, 0.6].map((p, i) => lapis('desis', i * 2.1, [saring('bandpass', 700, 0.45)], bus.angin, p)),
    tinggi: [-0.8, 0.8].map((p, i) => lapis('desis', 1 + i * 2.3, [saring('highpass', 2600, 0.5)], bus.angin, p)),
    siul: lapis('desis', 3.1, [saring('bandpass', 500, 9)], bus.angin),
    butir: lapis('derak', 0.7, [saring('highpass', 4200, 0.7)], bus.angin),
  };
  const ski = ['ki', 'ka'].map((sisi, i) => ({
    sisi,
    luncur: lapis('desis', 0.4 + i * 2.2, [saring('bandpass', 3000, 0.75), saring('highpass', 900, 0.5)], bus.ski),
    gerus: lapis('gerus', 0.2 + i * 2.6, [saring('bandpass', 1300, 0.5)], bus.ski),
    derak: lapis('derak', i * 2.4, [saring('highpass', 1500, 0.6)], bus.ski),
    lembut: lapis('desis', 1.3 + i * 1.9, [saring('lowpass', 520, 0.5)], bus.ski),
  }));
  const rail = lapis('gerus', 1.1, [saring('bandpass', 2300, 3.5)], bus.ski);
  const sendiri = lapis('desis', 4.1, [saring('bandpass', 2100, 0.5)], bus.ski, 0.1);
  const kain = lapis('kain', 0, [saring('bandpass', 750, 0.5)], bus.angin, -0.15);
  const stasiun = lapis('dengung', 0, [saring('lowpass', 900, 0.5)], bus.sekitar);
  const kabel = lapis('dengung', 1.3, [saring('bandpass', 390, 2.2)], bus.sekitar);
  const lain = Array.from({ length: SUARA_LAIN }, (_, i) => lapis('gerus', i * 1.4, [saring('bandpass', 1600, 0.5)], bus.sekitar));

  const nilaiLalu = new Map();
  // Melewatkan perubahan yang tak terdengar supaya antrean otomasi tidak menumpuk.
  function atur(param, v, t, tetapan = LEMBUT) {
    if (!Number.isFinite(v)) return;
    const lalu = nilaiLalu.get(param);
    if (lalu !== undefined && Math.abs(v - lalu) <= Math.max(1e-4, Math.abs(lalu) * 0.004)) return;
    nilaiLalu.set(param, v);
    param.setTargetAtTime(v, t, tetapan);
  }

  function terapkan(p, t) {
    const a = p.angin;
    [-1, 1].forEach((sisi, i) => {
      const kuat = 1 + sisi * a.pan * 0.6;
      atur(angin.gemuruh[i].g, a.gemuruh * kuat, t, 0.12);
      atur(angin.desir[i].g, a.desir * kuat, t, 0.12);
      atur(angin.desir[i].f, a.desirNada, t, 0.12);
      atur(angin.tinggi[i].g, a.tinggi * kuat, t, 0.12);
    });
    atur(angin.siul.g, a.siul * 6, t, 0.3);
    atur(angin.siul.f, a.siulNada, t, 0.3);
    atur(angin.butir.g, a.butir, t, 0.3);
    for (const s of ski) {
      const b = p[s.sisi];
      for (const n of ['luncur', 'gerus', 'derak', 'lembut']) {
        // Salju berhenti berbunyi seketika saat ski lepas dari tanah.
        atur(s[n].g, b[n], t, b[n] === 0 ? 0.018 : 0.035);
        atur(s[n].p, b.pan, t);
        atur(s[n].laju, b.tempo, t, 0.1);
      }
      atur(s.luncur.f, b.luncurNada, t);
      atur(s.gerus.f, b.gerusNada, t);
    }
    atur(rail.g, p.rail * 2.2, t, 0.02);
    atur(rail.f, p.railNada, t);
    atur(sendiri.g, p.sendiri, t, 0.1);
    atur(kain.g, p.kain, t, 0.1);
    atur(kain.laju, p.kainTempo, t, 0.1);
    atur(stasiun.g, p.stasiun, t, 0.2);
    atur(stasiun.p, p.panStasiun, t, 0.2);
    atur(kabel.g, p.kabel, t, 0.2);
    atur(kabel.p, p.panKabel, t, 0.2);
    lain.forEach((l, i) => {
      const o = p.lain[i];
      atur(l.g, o?.kuat ?? 0, t, 0.08);
      if (!o) return;
      atur(l.p, o.pan, t, 0.08);
      atur(l.f, o.nada, t, 0.08);
      atur(l.laju, o.tempo, t, 0.08);
    });
    atur(redup.frequency, p.redup, t, 0.4);
  }

  // ---- bunyi sesaat ----
  // Letupan derau: naik cepat, luruh eksponensial, lewat satu saringan.
  function letup(t, { bahan: nama = 'desis', jenis = 'bandpass', nada, q = 1, kuat, naik = 0.003, luruh, pan = 0, tujuan = bus.ski, sampai }) {
    const s = ctx.createBufferSource();
    s.buffer = buffer[nama];
    s.loop = true;
    const f = saring(jenis, nada, q);
    if (sampai) {
      f.frequency.setValueAtTime(nada, t);
      f.frequency.exponentialRampToValueAtTime(sampai, t + naik + luruh * 3);
    }
    const g = gain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(kuat, t + naik);
    g.gain.setTargetAtTime(0, t + naik, luruh);
    sambung(s, f, g, geser(pan), tujuan);
    // Titik awal berbeda tiap kali supaya bunyi yang berulang tidak persis sama.
    s.start(t, (t * 7.31) % (s.buffer.duration - 0.1));
    s.stop(t + naik + luruh * 8);
  }
  function gebuk(t, { dari, ke, kuat, luruh, pan = 0, tujuan = bus.ski, naik = 0.004 }) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(dari, t);
    o.frequency.exponentialRampToValueAtTime(ke, t + luruh * 2);
    const g = gain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(kuat, t + naik);
    g.gain.setTargetAtTime(0, t + naik, luruh);
    sambung(o, g, geser(pan), tujuan);
    o.start(t);
    o.stop(t + naik + luruh * 8);
  }
  const PICU = {
    tepi(t, { kuat, pan }) {
      letup(t, { nada: 2600, q: 1.2, kuat: 0.55 * kuat, luruh: 0.012, pan });
      letup(t + 0.012, { bahan: 'gerus', nada: 1500, q: 0.6, kuat: 0.7 * kuat, naik: 0.02, luruh: 0.05, pan });
    },
    tongkat(t, { kuat, pan }) {
      letup(t, { nada: 3900, q: 5, kuat: 1.3 * kuat, naik: 0.001, luruh: 0.007, pan });
      letup(t + 0.004, { bahan: 'gerus', nada: 900, q: 0.7, kuat: 0.9 * kuat, naik: 0.004, luruh: 0.028, pan });
    },
    langkah(t, { kuat, pan }) { letup(t, { bahan: 'gerus', nada: 1200, q: 0.5, kuat: 0.6 * kuat, naik: 0.09, luruh: 0.12, pan }); },
    lepas(t, { kuat, pan }) { letup(t, { bahan: 'gerus', nada: 1700, sampai: 3200, q: 0.7, kuat: 0.7 * kuat, naik: 0.01, luruh: 0.04, pan }); },
    darat(t, { kuat, pan, bubuk = 0 }) {
      gebuk(t, { dari: 125, ke: 62, kuat: 1.5 * kuat, luruh: 0.07 + 0.05 * kuat, pan });
      letup(t, { jenis: 'lowpass', nada: 650, q: 0.6, kuat: (1.2 + 0.9 * bubuk) * kuat, luruh: 0.06 + 0.12 * bubuk, pan });
      // Ski kiri dan kanan jarang menyentuh salju bersamaan.
      for (const [jeda, sisi] of [[0, -0.2], [0.017, 0.2]]) {
        letup(t + jeda, { bahan: 'gerus', nada: 1500, q: 0.7, kuat: 1.5 * kuat * (1 - 0.7 * bubuk), naik: 0.002, luruh: 0.022, pan: pan + sisi });
      }
      letup(t + 0.03, { bahan: 'gerus', nada: 1000, q: 0.4, kuat: 0.8 * kuat, naik: 0.03, luruh: 0.13, pan });
    },
    // Badan dan ski membentur batang: ketukan kayu di atas gebukan rendah.
    tabrak(t, { kuat, pan }) {
      gebuk(t, { dari: 150, ke: 58, kuat: 1.7 * kuat, luruh: 0.06 + 0.05 * kuat, pan, naik: 0.002 });
      letup(t, { nada: 430, q: 3, kuat: 1.9 * kuat, naik: 0.001, luruh: 0.03, pan });
      letup(t + 0.012, { nada: 2300, q: 5, kuat: 0.7 * kuat, naik: 0.001, luruh: 0.015, pan });
      letup(t + 0.03, { bahan: 'gerus', nada: 1000, q: 0.5, kuat: 0.6 * kuat, naik: 0.02, luruh: 0.1, pan });
    },
    // sambung: gulingan pertama sudah berbunyi sebagai benturan yang menjatuhkan.
    jatuh(t, { kuat, pan, sambung: lanjutan = false }) {
      let di = t + (lanjutan ? 0.13 : 0);
      for (let i = lanjutan ? 1 : 0; i < 5; i++) {
        const k = kuat * (1 - i * 0.16);
        gebuk(di, { dari: 110 - i * 6, ke: 55, kuat: 1.3 * k, luruh: 0.07, pan });
        letup(di, { bahan: 'gerus', nada: 900 + 250 * (i % 2), q: 0.5, kuat: 1.3 * k, luruh: 0.06, pan: pan + (i % 2 ? 0.25 : -0.25) });
        if (i % 2 === 0) letup(di + 0.02, { nada: 2900, q: 6, kuat: 0.6 * k, naik: 0.001, luruh: 0.012, pan: pan + 0.3 });
        di += 0.13 + 0.05 * i;
      }
      letup(t, { jenis: 'lowpass', nada: 1500, sampai: 600, q: 0.4, kuat: 0.8 * kuat, naik: 0.08, luruh: 0.42, pan });
    },
    rail(t, { kuat, pan, jenis }) {
      const logam = jenis !== 'box';
      for (const [f, k] of logam ? [[1870, 1], [3120, 0.7], [4680, 0.4]] : [[420, 1], [910, 0.6]]) {
        letup(t, { nada: f, q: logam ? 22 : 6, kuat: 2.6 * k * kuat, naik: 0.001, luruh: logam ? 0.075 : 0.04, pan });
      }
      gebuk(t, { dari: 190, ke: 120, kuat: 0.5 * kuat, luruh: 0.04, pan });
    },
    // Gandar melewati sederet roda menara.
    menara(t, { kuat, pan }) {
      for (let i = 0; i < 8; i++) {
        const di = t + i * 0.062 + (i % 2) * 0.012;
        const k = kuat * (0.65 + 0.35 * Math.sin((i + 0.5) / 8 * Math.PI));
        gebuk(di, { dari: 240, ke: 150, kuat: 0.5 * k, luruh: 0.022, pan, tujuan: bus.sekitar });
        letup(di, { nada: 780 + 60 * (i % 3), q: 3, kuat: 0.9 * k, naik: 0.002, luruh: 0.018, pan, tujuan: bus.sekitar });
      }
    },
    gerbang(t, { kuat, pan }) {
      letup(t, { nada: 620, q: 2.5, kuat: 1.3 * kuat, naik: 0.001, luruh: 0.022, pan });
      letup(t + 0.05, { bahan: 'kain', nada: 1100, q: 0.6, kuat: 0.6 * kuat, naik: 0.01, luruh: 0.06, pan });
    },
    tarik(t, { kuat, lama }) { letup(t, { nada: 1250, sampai: 1700, q: 0.9, kuat: 0.075 * kuat, naik: lama * 0.6, luruh: lama * 0.13, pan: 0.05, tujuan: bus.angin }); },
    hembus(t, { kuat, lama }) { letup(t, { nada: 820, sampai: 480, q: 0.8, kuat: 0.12 * kuat, naik: lama * 0.22, luruh: lama * 0.28, pan: 0.05, tujuan: bus.angin }); },
  };

  return {
    terapkan,
    picu(b, t) { PICU[b.bunyi ?? b.jenis](t, { pan: 0, ...b }); },
    volume({ angin: va, ski: vs, sekitar, utama: vu }, t, tetapan = 0.06) {
      atur(bus.angin.gain, va, t, tetapan);
      atur(bus.ski.gain, vs, t, tetapan);
      atur(bus.sekitar.gain, sekitar, t, tetapan);
      atur(utama.gain, vu, t, tetapan);
    },
  };
}

// Kemajuan waktu untuk hal yang berkala: napas, roda menara. Dipakai pemutar langsung dan rekaman uji.
export function buatUrutan() {
  const paru = { fase: 0.2, usaha: 0.2 };
  let menaraLalu = null;
  let jedaMenara = 0;
  let waktu = 0;
  let tempuh = 0;
  let hantam = -1; // saat badan terakhir membentur sesuatu
  return (dt, d) => {
    waktu += dt;
    tempuh += Math.hypot(...d.ski.kec) * dt;
    const p = hitungSuara({ ...d, waktu, tempuh });
    const picu = [];
    for (const k of d.ski.kejadian ?? []) {
      const b = bunyiKejadian(k, d.ski.tanah);
      if (!b) continue;
      if (['tabrak', 'jatuh', 'benturan'].includes(k.jenis)) {
        // Satu tabrakan melahirkan ketiganya dalam beberapa langkah; yang menyusul rapat tidak ditumpuk.
        const rapat = waktu - hantam < 0.25;
        if (rapat && k.jenis !== 'jatuh') continue;
        hantam = waktu;
        b.sambung = rapat;
      }
      picu.push(b);
    }
    const laju = Math.hypot(...d.kamera.kec);
    const n = napas(paru, dt, { laju, g: d.ski.g, dorong: d.ski.siklus ? 1 : 0 });
    if (n) picu.push(n);
    jedaMenara -= dt;
    const { menara } = p;
    const naik = d.ski.menumpang && ['kursi', 'gondola'].includes(d.ski.menumpang.jenis);
    if (naik) {
      if (menara && menara.jarak < 4 && menara.id !== menaraLalu) {
        menaraLalu = menara.id;
        picu.push({ bunyi: 'menara', kuat: 0.9 * (d.ski.menumpang.jenis === 'gondola' ? 0.7 : 1), pan: 0 });
      }
    } else if (menara && menara.jenis !== 'tarik' && jedaMenara <= 0) {
      // Dari salju terdengar kursi lain yang melewati menara tiap beberapa detik.
      jedaMenara = 5 + 3 * Math.abs(Math.sin(waktu));
      picu.push({ bunyi: 'menara', kuat: 0.4 * (1 - menara.jarak / 60) ** 1.5, pan: menara.pan });
    }
    return { p, picu };
  };
}

/* Pemutar untuk permainan. bahan dari siapkanBahan(); konteks audio baru dibuat sesudah gerakan pengguna pertama. */
export function buatSuara({ bahan, setelan, target = window }) {
  let ctx = null;
  let graf = null;
  let jeda = false;
  const urutan = buatUrutan();

  const volume = () => {
    const s = setelan;
    const main = jeda ? 0 : 1;
    graf?.volume({
      angin: s.suaraAngin * (jeda ? 0.35 : 1), ski: s.suaraSki * main, sekitar: s.suaraSekitar * main,
      utama: document.hidden ? 0 : s.suaraUtama,
    }, ctx.currentTime, document.hidden ? 0.02 : 0.08);
  };
  async function nyalakan() {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: 'interactive' });
      graf = buatGraf(ctx, bahan);
      graf.volume({ angin: 0, ski: 0, sekitar: 0, utama: 0 }, 0, 0.001);
    }
    // Tanpa melihat state: di Firefox ia masih 'running' selama suspend() belum selesai.
    if (!document.hidden) await ctx.resume();
    volume();
  }
  const GERAKAN = ['pointerdown', 'keydown', 'touchend'];
  for (const g of GERAKAN) target.addEventListener(g, nyalakan);
  const saatTampak = () => {
    if (!ctx) return;
    volume();
    if (document.hidden) setTimeout(() => { if (document.hidden) ctx.suspend(); }, 120);
    else nyalakan();
  };
  document.addEventListener('visibilitychange', saatTampak);

  return {
    get ctx() { return ctx; },
    nyalakan,
    // Panggil tiap setelan suara berubah.
    segar: volume,
    jeda(ya) {
      if (ya === jeda) return;
      jeda = ya;
      volume();
    },
    // d = {ski, kamera:{pos, arah, kec}, cuaca, lift, lain}; lihat hitungSuara().
    langkah(dt, d) {
      if (jeda) return;
      const { p, picu } = urutan(dt, d);
      if (ctx?.state !== 'running') {
        // Permainan bisa dimulai dari controller, yang tidak mengirim kejadian ke halaman.
        if (navigator.userActivation?.isActive) nyalakan();
        return;
      }
      const t = ctx.currentTime + 0.005;
      graf.terapkan(p, t);
      for (const b of picu) graf.picu(b, t);
    },
    // Bunyi lepas dari modul lain, mis. picu({bunyi:'gerbang', kuat:0.7, pan:0.2}).
    picu(b) { if (ctx?.state === 'running' && !jeda) graf.picu(b, ctx.currentTime + 0.005); },
    buang() {
      for (const g of GERAKAN) target.removeEventListener(g, nyalakan);
      document.removeEventListener('visibilitychange', saatTampak);
      ctx?.close();
    },
  };
}
