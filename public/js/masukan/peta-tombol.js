// Aksi yang bisa dipetakan ulang. Tombol yang sama boleh dipakai dua aksi hanya bila konteksnya beda (darat/udara).
export const AKSI = [
  { id: 'belokKiri', nama: 'Belok kiri, putar kiri di udara' },
  { id: 'belokKanan', nama: 'Belok kanan, putar kanan di udara' },
  { id: 'tekuk', nama: 'Maju: mendorong, lalu jongkok' },
  { id: 'rem', nama: 'Rem' },
  { id: 'lompat', nama: 'Lompat, tahan untuk tenaga' },
  { id: 'dorong', nama: 'Dorong dengan tongkat', konteks: 'darat' },
  { id: 'grab1', nama: 'Pegang ski: mute', konteks: 'udara' },
  { id: 'grab2', nama: 'Pegang ski: safety', konteks: 'udara' },
  { id: 'grab3', nama: 'Pegang ski: japan', konteks: 'udara' },
  { id: 'grab4', nama: 'Pegang ski: tail', konteks: 'udara' },
  { id: 'interaksi', nama: 'Naik atau batal lift, mulai balapan', konteks: 'darat' },
  { id: 'ulang', nama: 'Berdiri lagi di jalur' },
  { id: 'peta', nama: 'Buka peta' },
  { id: 'film', nama: 'Mode film' },
];

export const GRAB = { grab1: 'mute', grab2: 'safety', grab3: 'japan', grab4: 'tail' };

const BAWAAN = {
  papan: {
    belokKiri: ['KeyA', 'ArrowLeft'],
    belokKanan: ['KeyD', 'ArrowRight'],
    tekuk: ['KeyW', 'ArrowUp'],
    rem: ['KeyS', 'ArrowDown'],
    lompat: ['Space'],
    dorong: ['ShiftLeft', 'ShiftRight'],
    grab1: ['KeyJ', 'KeyZ'],
    grab2: ['KeyK', 'KeyX'],
    grab3: ['KeyL', 'KeyC'],
    grab4: ['KeyI', 'KeyV'],
    interaksi: ['KeyE', 'Enter'],
    ulang: ['KeyR'],
    peta: ['KeyM', 'Tab'],
    film: ['KeyH'],
  },
  // Nomor tombol tata letak standar Gamepad API. Belok utama selalu stik kiri.
  pad: {
    belokKiri: [14],
    belokKanan: [15],
    tekuk: [7],
    rem: [6],
    lompat: [0],
    dorong: [2],
    grab1: [2],
    grab2: [3],
    grab3: [1],
    grab4: [5],
    interaksi: [3],
    ulang: [13],
    peta: [8],
    film: [12],
  },
};

const KUNCI = 'ski.tombol.1';
export const TOMBOL_JEDA = 9;
// Ctrl, Alt, dan tombol Windows dipakai pintasan browser; Escape dan tombol jeda selalu membuka menu.
export const bisaDipasang = (jenis, v) => (jenis === 'pad'
  ? Number.isInteger(v) && v >= 0 && v < 32 && v !== TOMBOL_JEDA
  : typeof v === 'string' && v.length > 0 && v.length < 40 && !/^(Control|Alt|Meta|Escape$)/.test(v));
const konteks = Object.fromEntries(AKSI.map((a) => [a.id, a.konteks]));
const bentrok = (a, b) => a !== b && (!konteks[a] || !konteks[b] || konteks[a] === konteks[b]);

export const petaBawaan = () => structuredClone(BAWAAN);

export function muatPeta(simpan) {
  const peta = petaBawaan();
  try {
    const isi = JSON.parse(simpan?.getItem(KUNCI) ?? '{}');
    for (const jenis of ['papan', 'pad']) {
      for (const aksi of Object.keys(peta[jenis])) {
        const kode = isi[jenis]?.[aksi];
        if (Array.isArray(kode) && kode.length && kode.every((k) => bisaDipasang(jenis, k))) peta[jenis][aksi] = kode;
      }
      // Satu tombol untuk dua aksi sekonteks tak bisa dibuat lewat menu, jadi isinya tak dapat dipercaya.
      const p = peta[jenis], aksi = Object.keys(p);
      if (aksi.some((a) => aksi.some((b) => bentrok(a, b) && p[a].some((k) => p[b].includes(k))))) peta[jenis] = petaBawaan()[jenis];
    }
  } catch {
    // Simpanan rusak atau diblokir browser: pakai bawaan.
  }
  return peta;
}

export function simpanPeta(simpan, peta) {
  try {
    simpan?.setItem(KUNCI, JSON.stringify(peta));
  } catch {
    // Penyimpanan penuh atau diblokir: pemetaan tetap berlaku sampai tab ditutup.
  }
}

const CADANGAN = {
  papan: [...'QWERTYUIOPASDFGHJKLZXCVBNM'].map((h) => `Key${h}`),
  pad: Array.from({ length: 16 }, (_, i) => i).filter((i) => i !== TOMBOL_JEDA),
};

// Memasang satu kode ke satu aksi. Aksi lain yang kehilangan kode itu menerima kode lama, atau tombol kosong
// bila kode lama juga bentrok, supaya tak ada aksi tanpa tombol.
export function pasangKode(peta, jenis, aksi, kode) {
  const isi = peta[jenis];
  const lama = isi[aksi];
  isi[aksi] = [kode];
  const terpakai = (k, untuk) => Object.keys(isi).some((a) => bentrok(untuk, a) && isi[a].includes(k));
  for (const lain of Object.keys(isi)) {
    if (!bentrok(aksi, lain) || !isi[lain].includes(kode)) continue;
    isi[lain] = isi[lain].filter((k) => k !== kode);
    if (!isi[lain].length) isi[lain] = [[...lama, ...CADANGAN[jenis]].find((k) => !terpakai(k, lain))];
  }
}
