// Kombinasi pakaian. Tiap bagian: [dasar, warna 1, warna 2, warna 3] sebagai hex sRGB; yang absen memakai BAWAAN.
// jaket: badan, bahu, lengan bawah, panel samping. celana: badan, panel luar, penguat bawah.
// petak: [pola potongan (POLA), warna kedua]; tanpa petak jaketnya polos. logo: warna, atau dipilih dari terang jaketnya.
const HITAM = '#17181b', ARANG = '#3a3d43', ABU = '#6d7277', KREM = '#978d7b', PUTIH = '#d9dbdc', ALUMUNIUM = '#8e949b';
export const POLA = { bahu: 1, dada: 2, samping: 3, bawah: 4, pita: 5 }; // nomornya dibaca shader (bahan.js)

export const PAKAIAN = {
  merah: { jaket: ['#b22c24', '#2b2e33', '#972822', '#2b2e33'], petak: ['bahu', '#2b2e33'], celana: [ARANG, HITAM, HITAM], helm: ['#c9cbcd', PUTIH], sepatu: [HITAM, ARANG], ransel: [HITAM, ARANG], ski: ['#22252a', '#b3261f', '#d8d8d6', '#e8e8e6'], kacamata: ['#c65a2a', HITAM, null, '#a8551f'], tongkat: [ALUMUNIUM] },
  biruLaut: { jaket: ['#1f3b5c', '#17304c', '#1f3b5c', '#17304c'], petak: ['dada', '#6b5c45'], celana: [KREM, '#8a8070', '#736a5c'], helm: [HITAM, HITAM], sepatu: [PUTIH, '#3c4148'], ransel: ['#8a4a21', HITAM], ski: ['#d5d2c8', '#1f3b5c', '#c4772c', '#1d1f22'], kacamata: ['#a9762f', HITAM, null, '#a8551f'], tongkat: [ALUMUNIUM] },
  hijauPinus: { jaket: ['#2f4a3a', '#24392d', '#2f4a3a', '#24392d'], petak: ['bawah', '#8b9270'], celana: ['#5b4a37', '#4a3c2d', '#3c3125'], helm: ['#3a3d3b', '#3a3d3b'], sepatu: [HITAM, '#55595d'], ransel: ['#3a3f35', HITAM], ski: ['#23382d', '#d9b04a', '#e6e2d6', '#e6e2d6'] },
  kuning: { jaket: ['#dba01c', '#25272b', '#dba01c', '#25272b'], petak: ['samping', '#25272b'], celana: ['#25272b', HITAM, HITAM], helm: [HITAM, '#25272b'], sepatu: ['#c9b23a', HITAM], ransel: [HITAM, HITAM], ski: ['#1c1d20', '#d39c2c', '#ececea', '#ececea'], kacamata: [PUTIH, HITAM, null, '#a8551f'] },
  hitam: { jaket: ['#40444a', '#40444a', '#40444a', '#373b41'], petak: ['pita', '#9a4a33'], celana: ['#54483a', '#4a3f33', '#3a3229'], helm: ['#1b1c1f', '#1b1c1f'], sepatu: [HITAM, HITAM], ransel: ['#44504a', HITAM], ski: ['#e4e2dc', '#26282b', '#b3472d', '#26282b'], kacamata: [HITAM, HITAM, null, '#2f7a66'], tongkat: ['#a9aeb2'] },
  oranye: { jaket: ['#c2531f', '#c2531f', '#2e343b', '#2e343b'], petak: ['bawah', '#2e343b'], celana: ['#3b4149', '#2e343b', '#2e343b'], helm: ['#d9dbdc', '#b9512a'], sepatu: ['#b9512a', HITAM], ransel: ['#2e343b', HITAM], ski: ['#b9512a', '#1c1e21', '#e5e4e0', '#e5e4e0'] },
  abu: { jaket: ['#7a7f85', '#565b61', '#7a7f85', '#565b61'], petak: ['dada', '#2f3338'], celana: ['#3f5a70', '#334a5d', '#2a3d4d'], helm: ['#4a4e53', '#4a4e53'], sepatu: [ABU, HITAM], ransel: ['#1c1d20', '#8c2f25'], ski: ['#2f3338', '#5d8fae', '#dfe1e2', '#dfe1e2'], kacamata: ['#8c2f25', HITAM, null, '#a8551f'], tongkat: [ALUMUNIUM] },
  toska: { jaket: ['#17808d', '#1e4b57', '#17808d', '#1e4b57'], petak: ['bahu', '#24343c'], celana: ['#d0d2d1', '#bfc2c2', '#9b9fa1'], helm: ['#e2e3e3', '#e2e3e3'], sepatu: ['#e2e3e3', '#8b9094'], ransel: ['#1e4b57', HITAM], ski: ['#e0e3e2', '#2b6f78', '#d58a6a', '#2b6f78'], kacamata: ['#d9dbdc', '#d9dbdc', null, '#7a4c8a'], tongkat: ['#a9aeb2'] },
  marun: { jaket: ['#74203a', '#47202b', '#74203a', '#47202b'], celana: ['#3a3b3f', '#2c2d31', '#2c2d31'], helm: ['#5b2230', '#47202b'], sepatu: ['#d9dbdc', '#5b2230'], ransel: [ARANG, HITAM], ski: ['#5b2230', '#c9a566', '#e8e4da', '#e8e4da'], kacamata: [HITAM, HITAM, null, '#6b4a7f'], tongkat: [ALUMUNIUM] },
  pasir: { jaket: ['#b5a481', '#6a5a43', '#b5a481', '#6a5a43'], petak: ['dada', '#51452f'], celana: ['#4a4c3a', '#3d3f30', '#33352a'], helm: ['#6a5a43', '#6a5a43'], sepatu: [HITAM, '#6a5a43'], ransel: ['#3d3f30', HITAM], ski: ['#8c7c5e', '#25272a', '#efe9dc', '#25272a'] },
  langit: { jaket: ['#4a80a8', '#2c4f73', '#4a80a8', '#24405f'], petak: ['samping', '#22364d'], celana: ['#8b8f92', '#74787b', '#5f6366'], helm: ['#d9dbdc', '#4f86b3'], sepatu: [HITAM, '#4f86b3'], ransel: ['#22252b', HITAM], ski: ['#24507a', '#e6e6e4', '#c43a2e', '#e6e6e4'], tongkat: ['#a9aeb2'] },
  putih: { jaket: ['#d3d5d6', '#c2c5c7', '#d3d5d6', '#8f959a'], petak: ['dada', '#33475f'], celana: ['#6f2b30', '#5a2327', '#481c20'], helm: ['#1b1c1f', '#1b1c1f'], sepatu: ['#e2e3e3', '#e2e3e3'], ransel: ['#8c2f25', HITAM], ski: ['#1b1d20', '#c9ccce', '#4c8a80', '#e8e8e6'], kacamata: [HITAM, HITAM, null, '#a8551f'] },
  zaitun: { jaket: ['#5f6040', '#5f6040', '#46472f', '#46472f'], petak: ['samping', '#2a2b22'], celana: ['#a3603a', '#8f5433', '#76462b'], helm: ['#26282b', '#26282b'], sepatu: [HITAM, ARANG], ransel: ['#26282b', '#7b4a2c'], ski: ['#46472f', '#cf8a3c', '#e4dfcf', '#e4dfcf'], tongkat: [ALUMUNIUM] },
  pelatih: { jaket: ['#a11f22', '#16171a', '#a11f22', '#16171a'], petak: ['samping', '#16171a'], celana: ['#16171a', '#a11f22', HITAM], helm: ['#a11f22', '#a11f22'], sepatu: ['#a11f22', HITAM], ransel: ['#16171a', '#a11f22'], ski: ['#e6e6e4', '#a11f22', '#16171a', '#16171a'] },
};

const BAWAAN = {
  tudung: null, // ikut badan jaket
  sarung: ['#464a51', '#64594b'],
  helm: [HITAM, HITAM],
  sepatu: ['#474c51', ARANG],
  kacamata: [HITAM, HITAM, null, '#a8551f'], // tali, bingkai, -, lensa
  kepala: ['#b98a6e', '#2a1d14', '#23262b', '#a5675a'], // kulit, rambut, penutup leher, bibir
  kupluk: ['#4a5058', '#3b4047'],
  ransel: [HITAM, ARANG],
  ski: ['#22252a', '#b3261f', '#d8d8d6', '#e8e8e6'],
  tongkat: ['#34383d'], // batang seterang salju teduh hilang dan ujungnya tampak melayang: yang terang pun paling pucat abu muda
  pengikat: ['#1b1c1f', '#2a2c30'],
  kuncir: ['#3b281a'],
};

// Kekasaran per bagian untuk zona 0..6 dan warna tetap zona 4..6 (gelap lunak, logam/lensa, karet/tali).
const KASAR = {
  jaket: [0.66, 0.68, 0.68, 0.68, 0.9, 0.4, 0.62], celana: [0.88, 0.88, 0.92, 0.88, 0.9, 0.4, 0.62], tudung: [0.66, 0.68, 0.68, 0.68, 0.9, 0.4, 0.62],
  sarung: [0.42, 0.46, 0.6, 0.6, 0.8, 0.4, 0.6], sepatu: [0.30, 0.34, 0.5, 0.5, 0.85, 0.32, 0.7], helm: [0.34, 0.30, 0.8, 0.8, 0.9, 0.35, 0.55],
  kacamata: [0.85, 0.42, 0.8, 0.8, 0.9, 0.06, 0.42], kepala: [0.62, 0.6, 0.85, 0.8, 0.9, 0.4, 0.6], ransel: [0.84, 0.82, 0.6, 0.6, 0.8, 0.4, 0.62],
  kupluk: [0.95, 0.95, 0.9, 0.9, 0.9, 0.4, 0.6], ski: [0.40, 0.40, 0.40, 0.40, 0.45, 0.30, 0.45], tongkat: [0.46, 0.4, 0.5, 0.5, 0.8, 0.35, 0.65],
  pengikat: [0.42, 0.40, 0.5, 0.5, 0.8, 0.32, 0.6], kuncir: [0.55, 0.6, 0.6, 0.6, 0.8, 0.4, 0.6],
};
const TIKET = ['#dfe3e6', '#d9c983', '#a9c3d6', '#d8a9a0'];
const TETAP = { umum: ['#1a1b1d', '#9b9da0', '#121315'], jaket: ['#1a1b1d', '#9b9da0', '#141517'], kacamata: ['#0d0d0e', null, null], ski: ['#101113', '#a5a7aa', '#1a1b1d'], ransel: ['#1a1b1d', '#c3c7ca', '#0f1011'], sarung: ['#2c2e31', '#9b9da0', '#2c2e31'] };

// Kulit [kulit, bibir] dan rambut untuk orang acak.
export const KULIT = [['#d3a284', '#b4705f'], ['#c79273', '#a86455'], ['#b98a6e', '#a5675a'], ['#a87350', '#8d5043'], ['#8a5a3c', '#74443a'], ['#5f3d2a', '#573430']];
export const LENSA = ['#a8551f', '#2f7a66', '#6b4a7f', '#2c5f94', '#8d9095', '#4a4c50', '#b8913c', '#8a3230', '#3f8f9d'];
export const HELM = [[HITAM, HITAM], ['#d9dbdc', '#c9cbcd'], ['#4a4e53', '#3a3d42'], [ARANG, '#8c2f25'], ['#24405f', '#1a2c42'], ['#6a5a43', '#54472f'], ['#8fa3a0', '#5f7471'], ['#7c2a2a', HITAM], [HITAM, '#c9a23b']];
export const RAMBUT = ['#2a1d14', '#17120f', '#4a3220', '#7a5a38', '#9a7b50', '#6d6a67'];

// Setelan lengkap { teks, warna, varian } untuk pemain utama dan pengiringnya: jaket dan celana beda warna, panjang jaket berbeda.
const padu = (teks, atas, bawah, lain = {}, varian = {}) => ({ teks, warna: { ...PAKAIAN[atas], celana: PAKAIAN[bawah].celana, sepatu: PAKAIAN[bawah].sepatu, ...lain }, varian });
export const SETELAN = {
  biruKrem: padu('Biru tua, celana krem', 'biruLaut', 'biruLaut', { helm: HELM[2] }),
  merahArang: padu('Merah bata, celana arang', 'merah', 'merah', { panel: 0.92 }, { panjang: -0.02, muka: true, tiket: 1 }),
  zaitunPasir: padu('Zaitun, celana krem', 'zaitun', 'biruLaut', { helm: HELM[5], sepatu: PAKAIAN.pasir.sepatu }),
  abuMarun: padu('Abu, celana marun', 'abu', 'hitam', { celana: ['#6b2a35', '#57222c', '#47202b'], helm: HELM[0] }, { muka: true }),
  kuningBiru: padu('Kuning tua, celana biru', 'kuning', 'kuning', { celana: ['#405c94', '#34497a', '#2c3e68'], helm: HELM[1], panel: 0.9 }),
  toskaAbu: padu('Toska, celana abu', 'toska', 'abu', { celana: ['#565b61', '#474b50', '#3c4045'], panel: 0.85 }, { panjang: -0.03 }),
  langitMerah: padu('Biru langit, celana merah', 'langit', 'langit', { celana: ['#86253a', '#711f31', '#5f1a29'], helm: HELM[3] }, { panjang: -0.03, muka: true, tiket: -0.8 }),
  hitamBata: padu('Hitam, celana bata', 'hitam', 'zaitun', { helm: HELM[7] }, { panjang: 0.025 }),
  pasirZaitun: padu('Pasir, celana zaitun', 'pasir', 'pasir', { helm: HELM[6] }, { muka: true, tiket: 1.2 }),
  hijauArang: padu('Hijau pinus, celana arang', 'hijauPinus', 'merah', { helm: HELM[8] }, { muka: true }),
  oranyeBiru: padu('Jingga bata, celana biru abu', 'oranye', 'oranye', { helm: HELM[4] }, { tudung: false }),
};

const campurHex = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
const terangHex = (h) => [1, 3, 5].reduce((s, i, k) => s + parseInt(h.slice(i, i + 2), 16) * [0.3, 0.59, 0.11][k], 0) / 255;
// Satu warna jaket pilihan pemain menjadi jaket berpetak dua warna; polanya tetap per warna, warna di luar daftar memakai bahu.
const POLA_PILIHAN = { '#e2711d': 'samping', '#e8b71a': 'samping', '#1f8a9c': 'bawah', '#1d2f4f': 'dada', '#e9ebea': 'dada', '#2f7d4f': 'dada', '#7a2e4d': null };
export function pakaianDari({ jaket, celana, helm }) {
  const muda = terangHex(jaket) < 0.2, dua = muda ? '#8b9198' : campurHex(jaket, '#24272c', 0.76), pola = POLA_PILIHAN[jaket] === undefined ? 'bahu' : POLA_PILIHAN[jaket];
  return {
    jaket: [jaket, jaket, jaket, jaket], petak: pola && [pola, dua], celana: [celana, campurHex(celana, '#17181b', 0.35), campurHex(celana, '#17181b', 0.5)], helm: [helm, campurHex(helm, '#17181b', 0.25)],
    kacamata: [terangHex(helm) < 0.35 ? (muda ? PUTIH : jaket) : '#24272c', HITAM, null, '#a8551f'], tongkat: [ALUMUNIUM], ransel: ['#31353b', '#474c54'],
  };
}

// Kain nyata tak pernah sejenuh warna layar dan tak pernah hitam total: serat memantulkan ~3 % dan pewarnanya pudar.
const KAIN = new Set(['jaket', 'celana', 'tudung', 'kupluk', 'ransel', 'sarung']);
// Jaket di rekaman asli berkejenuhan 0,53-0,76 (HSV layar); kontras berkas kamera menaikkannya lagi, jadi di sini lebih pudar daripada celana.
// redup: kain berwarna cerah diredupkan. Di 24 klip asli terangnya hanya 0,3-0,5 kali salju di sekitarnya, dan celana hampir selalu gelap tak berwarna.
function pudarkan(o, k, luntur = 0.05, dasar = 0.05, cerah = 0, redup = 0) {
  const m = Math.max(o[k], o[k + 1], o[k + 2]), y = o[k] * 0.21 + o[k + 1] * 0.72 + o[k + 2] * 0.07;
  const angkat = 0.03 * Math.max(1 - m / 0.12, 0);
  // Jaket biru: lumanya kecil sehingga di layar jatuh ke hitam keunguan; kain biru nyata lebih terang dan condong ke hijau (G/B 0,4-0,5).
  const biru = cerah > 0 && o[k + 2] > Math.max(o[k], o[k + 1]), rona = 1 - o[k] / m, jenuh = 1 - Math.min(o[k], o[k + 1], o[k + 2]) / (m || 1), terang = biru ? 1 + cerah * rona * Math.max(1 - y / 0.25, 0) : 1;
  for (let c = 0; c < 3; c++) o[k + c] = Math.max(o[k + c] + (y - o[k + c]) * luntur, m * dasar) * 0.88 * terang * (1 - redup * jenuh * y / (y + 0.12)) + angkat;
  if (biru) o[k + 1] = Math.max(o[k + 1], o[k + 2] * 0.45);
}

const JAKET_PUDAR = [0.2, 0.16, 0.7, 0.5], CELANA_PUDAR = [0.4, 0.1, 1.2, 0.25];
const saluran = (h, i) => { const v = parseInt(h.slice(1 + i * 2, 3 + i * 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

// Float32Array(bagian*7*4): rgb linear + kekasaran; kekasaran negatif = logam.
export function buatPalet(warna, daftarBagian) {
  const w = typeof warna === 'string' ? PAKAIAN[warna] : warna;
  if (!w) throw new Error(`warna pakaian tak dikenal: ${warna}`);
  const o = new Float32Array(daftarBagian.length * 28);
  daftarBagian.forEach((b, i) => {
    const isi = w[b] ?? BAWAAN[b] ?? (b === 'tudung' ? [w.petak && /bahu|dada/.test(w.petak[0]) ? w.petak[1] : w.jaket[0]] : [ABU]);
    const tetap = TETAP[b] ?? TETAP.umum;
    for (let z = 0; z < 7; z++) {
      let h = z < 4 ? isi[z] ?? isi[0] : tetap[z - 4];
      if (b === 'kacamata') { if (z === 5) h = isi[3] ?? BAWAAN.kacamata[3]; if (z === 6) h = isi[1]; }
      if (b === 'kepala' && z === 2 && !w.kepala) h = campurHex(w.jaket[0], '#b9bec3', 0.45); // penutup leher senada jaket, lebih pucat: wajah terpisah dari helm dan kacamata
      if (b === 'helm' && z === 3) h = TIKET[parseInt(w.jaket[0].slice(3), 16) % TIKET.length]; // tiket lift
      if (b === 'helm' && z === 4) h = campurHex(isi[0], '#1a1b1d', 0.6); // lubang angin senada cangkangnya
      if (b === 'jaket' && z > 0 && z < 4) h = campurHex(isi[0], h ?? isi[0], w.panel ?? (z === 3 ? 0.2 : z === 2 && w.petak === null ? 1 : 0.28)); // panel senada: jaket terbaca satu bidang, kecuali setelan yang memang dua warna dan lengan sendiri di bawah rompi kelas
      if (b === 'celana' && (z === 1 || z === 2)) h = campurHex(isi[0], h ?? isi[0], 0.1); // panel hampir sewarna: kaki terbaca sebagai satu tabung
      const k = (i * 7 + z) * 4;
      for (let c = 0; c < 3; c++) o[k + c] = saluran(h ?? isi[0], c);
      if (z < 4 && KAIN.has(b)) pudarkan(o, k, ...(b === 'jaket' || b === 'tudung' ? JAKET_PUDAR : b === 'celana' ? CELANA_PUDAR : []));
      o[k + 3] = z === 5 && b !== 'ransel' ? -KASAR[b][z] : KASAR[b][z];
    }
  });
  // Zona 1 dan 2 kuncir tak punya segitiga: di sana petak (rgb, nomor pola) dan logo (rgb, 0 tanpa, 1 dada dan ujung, 2 dada dan garis kata di punggung, 3 dada saja) dititipkan.
  const slot = daftarBagian.indexOf('kuncir') * 28 + 4, [pola, dua] = w.petak ?? [], logo = w.logo ?? (terangHex(w.jaket[0]) < 0.55 ? '#dfe2e4' : '#1f2226');
  // Dicampur di sRGB: secara linear warna terangnya menang, dan jaket putih bertangga tiga (tudung, petak, badan) yang terbaca sebagai gradasi, bukan panel.
  for (let c = 0; c < 3; c++) { o[slot + c] = saluran(campurHex(w.jaket[0], dua ?? w.jaket[0], 0.65), c); o[slot + 4 + c] = saluran(logo, c); }
  pudarkan(o, slot, ...JAKET_PUDAR);
  o[slot + 3] = POLA[pola] ?? 0; o[slot + 7] = w.logo === null ? 0 : 1 + parseInt(w.jaket[0].slice(5), 16) % 3;
  return o;
}
