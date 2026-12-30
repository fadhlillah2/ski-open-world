// Satu keadaan masukan dari keyboard, mouse, dan controller. Panggil langkah(dt) sekali per frame.
import { bantuBelok } from './bantuan.js';
import { getarTerus, sentakan } from './getar.js';
import { GRAB, TOMBOL_JEDA, bisaDipasang, muatPeta, pasangKode, petaBawaan, simpanPeta } from './peta-tombol.js';
import { simpananBrowser } from './simpanan.js';

const NAV_PAPAN = {
  ArrowUp: 'atas', KeyW: 'atas', ArrowDown: 'bawah', KeyS: 'bawah',
  ArrowLeft: 'kiri', KeyA: 'kiri', ArrowRight: 'kanan', KeyD: 'kanan',
  Enter: 'pilih', NumpadEnter: 'pilih', Space: 'pilih', Escape: 'kembali', Backspace: 'kembali',
  KeyQ: 'tabKiri', PageUp: 'tabKiri', KeyE: 'tabKanan', PageDown: 'tabKanan',
};
const NAV_PAD = { 12: 'atas', 13: 'bawah', 14: 'kiri', 15: 'kanan', 0: 'pilih', 1: 'kembali', 4: 'tabKiri', 5: 'tabKanan', 8: 'peta', 9: 'jeda' };
const ULANG_AWAL = 0.42;
const ULANG_LANJUT = 0.11;
const DETIK_TAKIK = 0.15; // satu takik roda di mode foto = kamera maju selama ini
const LAJU_LIHAT = 2.2; // rad/detik saat stik kanan penuh
const SUDUT_PIKSEL = LAJU_LIHAT / 720; // rad pandangan per piksel seretan
const jepit = (v, a, b) => Math.min(b, Math.max(a, v));

// Kurva stik: zona mati di tengah dan tepi, lalu pangkat supaya koreksi kecil halus.
export function kurva(v, mati = 0.12, pangkat = 1.6) {
  const a = (Math.abs(v) - mati) / (1 - mati - 0.04);
  return a <= 0 ? 0 : Math.sign(v) * Math.min(1, a) ** pangkat;
}

export function jenisPad(id = '') {
  return /054c|sony|dualsense|dualshock|playstation/i.test(id) ? 'playstation' : 'xbox';
}

const menuju = (kini, target, naik, turun, dt) => {
  const laju = Math.abs(target) > Math.abs(kini) || target * kini < 0 ? naik : turun;
  const beda = target - kini;
  return Math.abs(beda) <= laju * dt ? target : kini + Math.sign(beda) * laju * dt;
};

// Mengisi opsi kamera dari keadaan masukan, sekali per frame. Saat berski stik dikirim sebagai laju, karena langkah fisikanya tetap dan sudut per frame tersendat
// di layar yang bukan 60 Hz. Di lift tiap frame satu langkah berwaktu dunia yang bisa dipercepat, jadi stik dikirim sebagai sudut waktu nyata.
export function arahkanKamera(m, opsi, dt, diLift) {
  const [laju, sudut] = diLift ? [0, LAJU_LIHAT * dt] : [LAJU_LIHAT, 0];
  opsi.lihatX = m.kameraX * laju; opsi.lihatY = -m.kameraY * laju;
  // Ditambahkan, karena frame tanpa langkah fisika menyisakannya; kamera yang mengosongkan.
  opsi.seretX += m.seretX + m.kameraX * sudut; opsi.seretY -= m.seretY + m.kameraY * sudut;
}

export function buatMasukan({
  target = globalThis,
  ambilPad = () => globalThis.navigator?.getGamepads?.() ?? [],
  simpan = simpananBrowser(),
} = {}) {
  let peta = muatPeta(simpan);
  let mode = 'menu';
  let perangkat = 'papan';
  let nomorPad = null;
  let menangkap = null;
  let kekuatanGetar = 1;
  let bantuan = false;
  let getarSisa = 0;
  let bekas = { kuat: 0, lemah: 0, sisa: 0 };
  const konteks = { diUdara: false, laju: 0, sisaUdara: Infinity, diRail: false, selisihJalur: null };

  const ditekan = new Set();
  const baru = new Set();
  const antreNav = [];
  let padLalu = [];
  let padBaru = new Set();
  let padTahan = new Set(); // masih ditahan sejak mode berganti; diabaikan sampai dilepas penuh
  let navArah = null;
  let navTahan = false; // arah controller masih ditahan sejak mode berganti
  let padKini = null;
  let navTunggu = 0;
  let seret = null;
  const mouse = { x: 0, y: 0, roda: 0 }; // yang belum dipakai: seretan dalam rad, roda dalam detik laju penuh

  let diUdaraLalu = false;
  let sejakLompat = Infinity;
  // Trik hanya boleh diawali saat lepas landas, jadi arah yang ditahan ikut terbawa bila lompatnya disengaja.
  // Jongkok atau rem yang sudah ditahan sebelum lompat bukan ancang-ancang salto.
  const siapSalto = { tekuk: false, rem: false };
  const terkunci = { putar: false, salto: false };
  const halus = { belok: 0, tekuk: 0, rem: 0, dorong: 0 };

  const pendengar = { perangkat: new Set(), cabut: new Set(), pasang: new Set(), asing: new Set(), ditolak: new Set() };
  const kabari = (nama, isi) => { for (const f of pendengar[nama]) f(isi); };

  const keadaan = {
    belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null,
    kameraX: 0, kameraY: 0, seretX: 0, seretY: 0, zoom: 0,
    interaksi: false, ulang: false, peta: false, film: false, jeda: false,
  };
  const nav = [];

  function gantiPerangkat(p) {
    if (p === perangkat) return;
    perangkat = p;
    kabari('perangkat', p);
  }

  function lepasSemua() {
    ditekan.clear();
    baru.clear();
    seret = null;
    mouse.x = mouse.y = mouse.roda = 0;
    Object.assign(halus, { belok: 0, tekuk: 0, rem: 0, dorong: 0 });
  }

  function saatTekan(e) {
    if (menangkap?.jenis === 'papan' && e.code && e.code !== 'Escape' && !bisaDipasang('papan', e.code)) { e.preventDefault(); return kabari('ditolak'); }
    if (e.ctrlKey || e.metaKey || e.altKey || !e.code) return;
    gantiPerangkat('papan');
    if (menangkap) {
      e.preventDefault();
      if (e.repeat) return;
      if (menangkap.jenis === 'papan' || e.code === 'Escape') selesaiTangkap(e.code === 'Escape' ? null : e.code);
      return;
    }
    if (mode === 'menu') {
      // Tautan yang dicapai dengan Tab dibuka browser.
      if (e.key === 'Enter' && e.target?.closest?.('a')) return;
      const arah = NAV_PAPAN[e.code] ?? (e.code !== 'Tab' && peta.papan.peta.includes(e.code) ? 'peta' : null);
      // Tab sengaja dibiarkan ke browser untuk pembaca layar.
      if (!arah) return;
      e.preventDefault();
      if (!e.repeat) ditekan.add(e.code);
      // Ulangan hanya untuk arah yang ditekan di layar ini, bukan yang masih ditahan dari permainan.
      if (!e.repeat || (ditekan.has(e.code) && !['pilih', 'kembali', 'peta'].includes(arah))) antreNav.push(arah);
      return;
    }
    if (dipakai(e.code) || e.code === 'Escape') e.preventDefault();
    if (e.repeat) return;
    ditekan.add(e.code);
    baru.add(e.code);
  }
  const saatLepas = (e) => ditekan.delete(e.code);
  const saatSembunyi = () => { lepasSemua(); diamkan(); };
  const saatCabut = (e) => { if (e.gamepad?.index === nomorPad) putusPad(); };
  const saatPasang = (e) => (standar(e.gamepad) ? kabari('pasang', jenisPad(e.gamepad.id)) : kabari('asing'));
  const saatTurun = (e) => {
    gantiPerangkat('papan');
    if (menangkap) selesaiTangkap(null);
    if (mode !== 'menu' && e.pointerType !== 'touch') seret = [e.clientX, e.clientY];
  };
  const saatGeser = (e) => {
    if (e.buttons === 0) seret = null; // klik kanan membuka menu browser dan menelan pointerup
    if (!seret) return;
    mouse.x += (e.clientX - seret[0]) * SUDUT_PIKSEL;
    mouse.y += (e.clientY - seret[1]) * SUDUT_PIKSEL;
    seret = [e.clientX, e.clientY];
  };
  const saatAngkat = () => { seret = null; };
  // Satu takik roda = 100 satuan piksel atau 3 baris.
  const saatRoda = (e) => { if (mode === 'foto') mouse.roda = jepit(mouse.roda - e.deltaY / (e.deltaMode ? 3 : 100) * DETIK_TAKIK, -1, 1); };
  const PASANGAN = [
    ['keydown', saatTekan], ['keyup', saatLepas], ['blur', saatSembunyi],
    ['gamepaddisconnected', saatCabut], ['gamepadconnected', saatPasang],
    ['pointerdown', saatTurun], ['pointermove', saatGeser], ['pointerup', saatAngkat], ['pointercancel', saatAngkat],
    ['wheel', saatRoda],
  ];
  for (const [nama, f] of PASANGAN) target.addEventListener?.(nama, f, nama === 'wheel' ? { passive: true } : undefined);

  const dipakai = (kode) => Object.values(peta.papan).some((daftar) => daftar.includes(kode));
  const papan = (aksi) => peta.papan[aksi].some((k) => ditekan.has(k) || baru.has(k));
  const papanBaru = (aksi) => peta.papan[aksi].some((k) => baru.has(k));

  function putusPad() {
    nomorPad = null;
    padLalu = [];
    padBaru.clear();
    padTahan.clear();
    bekas = { kuat: 0, lemah: 0, sisa: 0 };
    if (perangkat === 'papan') return;
    gantiPerangkat('papan');
    kabari('cabut');
  }

  // Tanpa pemetaan standar nomor tombol dan sumbunya tak diketahui; sumbu pelatuknya bisa diam di -1.
  const standar = (p) => p?.mapping === 'standard';

  // Controller aktif = yang terakhir disentuh, dan tak berpindah selama ia masih dipakai; daftar getGamepads bisa berlubang dan objeknya bisa beku per frame.
  function bacaPad() {
    const semua = [...ambilPad()].filter((p) => p && p.connected !== false && standar(p));
    if (nomorPad !== null && !semua.some((p) => p.index === nomorPad)) putusPad();
    const aktif = (p) => p.buttons.some((b) => b.pressed || b.value > 0.4) || p.axes.slice(0, 4).some((a) => Math.abs(a) > 0.4);
    const dipilih = semua.find((p) => p.index === nomorPad && aktif(p)) ?? semua.find(aktif);
    if (dipilih) {
      if (dipilih.index !== nomorPad) { padLalu = []; padTahan.clear(); }
      nomorPad = dipilih.index;
      gantiPerangkat(jenisPad(dipilih.id));
    }
    const pad = semua.find((p) => p.index === nomorPad) ?? null;
    padBaru = new Set();
    if (pad) {
      const tekan = pad.buttons.map((b) => b.pressed || b.value > 0.5);
      tekan.forEach((t, i) => { if (t && !padLalu[i]) padBaru.add(i); });
      padLalu = tekan;
      for (const i of padTahan) if (!(pad.buttons[i]?.value > 0.1)) padTahan.delete(i);
    }
    return padKini = pad;
  }

  const nilaiTombol = (pad, i) => (padTahan.has(i) ? 0 : pad?.buttons[i]?.value ?? 0);

  function arahPad(pad) {
    for (const i of [15, 14, 13, 12]) if (pad?.buttons[i]?.pressed) return NAV_PAD[i];
    const [x = 0, y = 0] = pad?.axes ?? [];
    if (Math.max(Math.abs(x), Math.abs(y)) <= 0.55) return null;
    return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'kanan' : 'kiri') : (y > 0 ? 'bawah' : 'atas');
  }

  function bacaNav(pad, dt) {
    nav.length = 0;
    nav.push(...antreNav.splice(0));
    if (!pad) return;
    for (const i of padBaru) {
      const n = NAV_PAD[i];
      if (n && i < 12) nav.push(n);
    }
    const arah = arahPad(pad);
    navTahan &&= arah !== null;
    if (navTahan) return;
    if (arah !== navArah) {
      navArah = arah;
      navTunggu = ULANG_AWAL;
      if (arah) nav.push(arah);
    } else if (arah && (navTunggu -= dt) <= 0) {
      navTunggu = ULANG_LANJUT;
      nav.push(arah);
    }
  }

  function bacaMain(pad, dt) {
    const nilaiPad = (aksi) => Math.max(...peta.pad[aksi].map((i) => nilaiTombol(pad, i)));
    const tekanPad = (aksi) => nilaiPad(aksi) > 0.5;
    const baruAksi = (aksi) => papanBaru(aksi) || peta.pad[aksi].some((i) => padBaru.has(i));
    const pelatuk = (aksi) => kurva(nilaiPad(aksi), 0.06, 1.2);
    const { diUdara, laju } = konteks;

    const arahKey = Number(papan('belokKanan')) - Number(papan('belokKiri'));
    const arahTombol = Number(tekanPad('belokKanan')) - Number(tekanPad('belokKiri'));
    const stikX = pad ? pad.axes[0] ?? 0 : 0;
    const stikY = pad ? pad.axes[1] ?? 0 : 0;
    halus.belok = menuju(halus.belok, arahKey || arahTombol, 11, 11, dt);
    const analog = kurva(stikX);
    const belok = Math.abs(analog) > Math.abs(halus.belok) ? analog : halus.belok;

    keadaan.lompat = papan('lompat') || tekanPad('lompat');
    for (const a of ['tekuk', 'rem']) {
      // Mendarat, atau lompat dilepas tanpa lepas landas: tombol yang masih ditahan kembali menjadi jongkok atau rem.
      if (!papan(a) || (!diUdara && (diUdaraLalu || sejakLompat > 0.6))) siapSalto[a] = false;
      if ((keadaan.lompat || diUdara) && papanBaru(a)) siapSalto[a] = true;
    }
    const maju = papan('tekuk') && !siapSalto.tekuk;
    const mundur = papan('rem') && !siapSalto.rem;
    const pelan = 1 - jepit((laju - 2.5) / 2, 0, 1);
    halus.tekuk = menuju(halus.tekuk, Number(maju), 5, 6, dt);
    halus.rem = menuju(halus.rem, Number(mundur), 7, 9, dt);
    const majuAnalog = Math.max(halus.tekuk, pelatuk('tekuk'));
    const dorongKhusus = papan('dorong') || tekanPad('dorong');
    const salto = jepit(Number(siapSalto.tekuk) - Number(siapSalto.rem) - kurva(stikY, 0.35), -1, 1);

    sejakLompat = keadaan.lompat ? 0 : sejakLompat + dt;
    if (diUdara && !diUdaraLalu) {
      const sengaja = sejakLompat < 0.6;
      terkunci.putar = !sengaja && (arahKey !== 0 || arahTombol !== 0 || Math.abs(analog) > 0.2);
      terkunci.salto = !sengaja && salto !== 0;
    } else if (diUdara) {
      if ((arahKey === 0 && arahTombol === 0 && Math.abs(analog) < 0.2) || baruAksi('belokKiri') || baruAksi('belokKanan')) terkunci.putar = false;
      if (salto === 0) terkunci.salto = false;
    }
    diUdaraLalu = diUdara;
    // Gundukan kecil melontarkan ski sesaat; arah belok di sana bukan trik.
    const trik = diUdara && (sejakLompat < 0.9 || konteks.sisaUdara > 0.5);

    keadaan.belok = diUdara ? 0 : bantuan ? bantuBelok(belok, konteks.selisihJalur, laju) : belok;
    keadaan.tekuk = diUdara ? 0 : majuAnalog * (1 - pelan);
    keadaan.rem = diUdara ? 0 : Math.max(halus.rem, pelatuk('rem'));
    keadaan.dorong = diUdara ? 0 : Math.max(majuAnalog * pelan, Number(dorongKhusus));
    // Putaran penuh sejak langkah pertama di udara: momentumnya cuma bisa diambil sekejap sesudah lepas.
    keadaan.putar = konteks.diRail || (trik && !terkunci.putar) ? arahKey || arahTombol || analog : 0;
    keadaan.salto = trik && !terkunci.salto ? salto : 0;
    const grab = diUdara && Object.keys(GRAB).find((a) => papan(a) || tekanPad(a));
    keadaan.grab = grab ? GRAB[grab] : null;

    keadaan.interaksi = !diUdara && baruAksi('interaksi');
    for (const a of ['ulang', 'peta', 'film']) keadaan[a] = baruAksi(a);
    keadaan.jeda = baru.has('Escape') || padBaru.has(TOMBOL_JEDA);
    bacaKamera(pad, dt, 0, 0);
  }

  function bacaKamera(pad, dt, x, y) {
    // Seretan berupa sudut, bukan laju: hasilnya harus sama dengan jarak mouse di laju frame berapa pun.
    keadaan.seretX = mouse.x;
    keadaan.seretY = mouse.y;
    mouse.x = mouse.y = 0;
    if (!(dt > 0)) return;
    const stik = (i) => (pad ? kurva(pad.axes[i] ?? 0, 0.14, 1.5) : 0);
    keadaan.kameraX = jepit(x + stik(2), -1, 1);
    keadaan.kameraY = jepit(y + stik(3), -1, 1);
    keadaan.zoom = jepit(mouse.roda / dt, -1, 1);
    mouse.roda -= keadaan.zoom * dt;
  }

  function kosongkan() {
    Object.assign(keadaan, {
      belok: 0, tekuk: 0, rem: 0, dorong: 0, lompat: false, putar: 0, salto: 0, grab: null, kameraX: 0, kameraY: 0, seretX: 0, seretY: 0, zoom: 0,
      interaksi: false, ulang: false, peta: false, film: false, jeda: false,
    });
  }

  // Mode foto: seluruh arah menggerakkan kamera, jadi bisa dipakai tanpa mouse.
  function bacaFoto(pad, dt) {
    const tombol = (a, b) => Number(ditekan.has(a)) - Number(ditekan.has(b));
    kosongkan();
    bacaKamera(pad, dt,
      tombol('ArrowRight', 'ArrowLeft') + tombol('KeyD', 'KeyA'),
      tombol('ArrowDown', 'ArrowUp') + tombol('KeyS', 'KeyW'));
    const pelatuk = nilaiTombol(pad, 7) - nilaiTombol(pad, 6);
    keadaan.zoom = jepit(keadaan.zoom + pelatuk + tombol('KeyE', 'KeyQ'), -1, 1);
    for (const [kode, arah] of [['Escape', 'kembali'], ['Enter', 'pilih'], ['Space', 'pilih']]) if (baru.has(kode)) nav.push(arah);
    for (const i of padBaru) if (i === 0 || i === 1) nav.push(NAV_PAD[i]);
  }

  function selesaiTangkap(kode) {
    const { jenis, aksi, lanjut } = menangkap;
    menangkap = null;
    if (kode !== null) {
      pasangKode(peta, jenis, aksi, kode);
      simpanPeta(simpan, peta);
    }
    lanjut(kode);
  }

  function langkah(dt) {
    const pad = bacaPad();
    nav.length = 0;
    if (menangkap) {
      if (padBaru.has(TOMBOL_JEDA)) selesaiTangkap(null);
      else if (menangkap.jenis === 'pad') {
        const kode = [...padBaru].find((i) => bisaDipasang('pad', i));
        if (kode !== undefined) selesaiTangkap(kode);
      }
    } else if (mode === 'menu') {
      kosongkan();
      bacaNav(pad, dt);
    } else if (mode === 'foto') {
      bacaFoto(pad, dt);
    } else {
      bacaMain(pad, dt);
    }
    baru.clear();
    return keadaan;
  }

  const penggetar = () => (perangkat === 'papan' || nomorPad === null ? null : [...ambilPad()].find((p) => p?.index === nomorPad)?.vibrationActuator);

  function diamkan() {
    bekas = { kuat: 0, lemah: 0, sisa: 0 };
    getarSisa = 0;
    penggetar()?.reset?.()?.catch?.(() => {});
  }

  // Panggil sesudah langkah fisika; membaca keadaan dan kejadian ski langkah ini. lain = kejadian di luar ski, mis. gerbang balapan.
  function getar(dt, ski, lain = []) {
    if (!kekuatanGetar || mode !== 'main') return;
    let segera = false;
    for (const k of [...ski.kejadian, ...lain]) {
      const s = sentakan(k);
      if (!s) continue;
      bekas = { kuat: Math.max(bekas.kuat, s[0]), lemah: Math.max(bekas.lemah, s[1]), sisa: Math.max(bekas.sisa, s[2]) };
      segera = true;
    }
    const dasar = getarTerus(ski);
    const ada = bekas.sisa > 0;
    const kuat = Math.min(1, (dasar.kuat + (ada ? bekas.kuat : 0)) * kekuatanGetar);
    const lemah = Math.min(1, (dasar.lemah + (ada ? bekas.lemah : 0)) * kekuatanGetar);
    getarSisa -= dt;
    if (segera || getarSisa <= 0) {
      getarSisa = 0.08;
      if (kuat > 0.02 || lemah > 0.02) {
        // Lebih panjang dari jarak antarpanggilan supaya tidak putus-putus.
        penggetar()?.playEffect?.('dual-rumble', { duration: 130, strongMagnitude: kuat, weakMagnitude: lemah })?.catch?.(() => {});
      }
    }
    bekas.sisa -= dt;
    if (bekas.sisa <= 0) bekas = { kuat: 0, lemah: 0, sisa: 0 };
  }

  return {
    keadaan,
    nav,
    langkah,
    getar,
    get perangkat() { return perangkat; },
    get mode() { return mode; },
    get peta() { return peta; },
    get menangkap() { return menangkap !== null; },
    aturMode(m) {
      if (menangkap) selesaiTangkap(null);
      if (m === mode) return;
      mode = m;
      // Tombol yang masih ditahan saat berganti mode harus dilepas dulu.
      lepasSemua();
      padTahan = new Set(padLalu.flatMap((t, i) => (t ? [i] : [])));
      antreNav.length = 0;
      navArah = null;
      navTahan = arahPad(padKini) !== null;
      kosongkan();
      if (m !== 'main') diamkan();
    },
    // ski = keadaan fisika; selisihJalur dari selisihKeJalur(), hanya dipakai bantuan belok.
    aturKonteks(ski, selisihJalur = null) {
      Object.assign(konteks, {
        diUdara: !!ski.diUdara,
        laju: ski.laju ?? 0,
        sisaUdara: ski.udara?.sisa ?? 0,
        diRail: ['rail', 'box'].includes(ski.menumpang?.jenis),
        selisihJalur,
      });
    },
    aturPilihan({ getar: g, bantuanBelok }) {
      kekuatanGetar = g;
      bantuan = bantuanBelok;
    },
    // Menunggu satu tombol untuk aksi; memulangkan kodenya, atau null bila dibatalkan.
    tangkap(jenis, aksi) {
      menangkap?.lanjut(null);
      return new Promise((lanjut) => { menangkap = { jenis, aksi, lanjut }; });
    },
    pulihkan() {
      peta = petaBawaan();
      simpanPeta(simpan, peta);
    },
    dengar(nama, f) {
      pendengar[nama].add(f);
      return () => pendengar[nama].delete(f);
    },
    buang() {
      for (const [nama, f] of PASANGAN) target.removeEventListener?.(nama, f);
      diamkan();
    },
  };
}
