// Dari keadaan dunia ke parameter bunyi. Semua fungsi murni dan jalan di Node; suara.js hanya memutarnya.
const jepit = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const campur = (a, b, t) => a + (b - a) * t;
const halus = (a, b, v) => { const t = jepit((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// angin = dasar embusan (m/s), siul = lolongan, redup = batas atas nada (Hz) yang lolos udara bersalju atau berkabut.
export const CUACA = {
  pagi: { angin: 1.5, siul: 0, butir: 0, redup: 15000 },
  senja: { angin: 2.5, siul: 0.05, butir: 0, redup: 14000 },
  mendung: { angin: 0.6, siul: 0, butir: 0, redup: 6500 },
  salju: { angin: 8, siul: 0.5, butir: 1, redup: 8000 },
};

// Embusan 0..1 yang naik turun pelan dan tidak berulang jelas.
export const embusan = (t) => jepit(0.5 + 0.24 * Math.sin(t * 0.43) + 0.17 * Math.sin(t * 1.13 + 1.7) + 0.12 * Math.sin(t * 2.71 + 0.4));

const acak = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
const derau = (x) => { const i = Math.floor(x); const t = x - i; return campur(acak(i), acak(i + 1), t * t * (3 - 2 * t)); };
// Salju tidak pernah rata: gigitan ski tersendat menurut jarak tempuh, bukan menurut waktu. Rata-rata sekitar 1.
export const tekstur = (jarak, sisi) =>
  0.35 + 0.75 * derau(jarak / 4.7 + sisi * 31) + 0.35 * derau(jarak / 1.6 + sisi * 57) + 1.1 * derau(jarak / 7.3 + sisi * 83) ** 4;

// Posisi sumber terhadap telinga: pan -1 (kiri) .. 1 (kanan) dan jarak.
export function arahDengar(pos, telinga) {
  const dx = pos[0] - telinga.pos[0];
  const dy = pos[1] - telinga.pos[1];
  const dz = pos[2] - telinga.pos[2];
  const jarak = Math.hypot(dx, dy, dz);
  const kanan = dx * Math.cos(telinga.arah) - dz * Math.sin(telinga.arah);
  return { jarak, pan: jarak < 0.5 ? 0 : jepit(kanan / jarak, -1, 1) * jepit(jarak / 6) };
}

/* Angin di mikrofon kamera. kec = kecepatan kamera, arah = hadap kepala. */
export function bunyiAngin({ kec = [0, 0, 0], arah = 0, cuaca = 'pagi', waktu = 0, ruang = 1 }) {
  const c = CUACA[cuaca];
  const gust = c.angin * campur(0.5, 1.3, embusan(waktu));
  const [vx, , vz] = kec;
  const laju = Math.hypot(kec[0], kec[1], kec[2]);
  const semu = Math.hypot(laju, gust * 0.8);
  const x = semu / 25;
  // Telinga yang menghadap aliran lebih bising; menoleh menggeser angin ke satu sisi.
  const kanan = laju < 0.5 ? 0 : (vx * Math.cos(arah) - vz * Math.sin(arah)) / laju;
  const samping = Math.abs(kanan);
  return {
    gemuruh: ruang * 0.42 * jepit(x, 0, 1.5) ** 1.8 * (1 + 0.35 * samping),
    desir: ruang * (0.34 * jepit(x, 0, 1.5) ** 1.6 + 0.022 * gust / 3),
    desirNada: 380 + 1100 * jepit(x, 0, 1.4),
    tinggi: ruang * 0.17 * jepit(x - 0.25, 0, 1.2) ** 1.5,
    siul: ruang * c.siul * 0.2 * embusan(waktu * 0.7 + 9) ** 1.5,
    siulNada: 420 + 260 * embusan(waktu * 0.5 + 3),
    butir: ruang * c.butir * 0.05 * (0.5 + x),
    pan: kanan * 0.7,
  };
}

/* Satu ski. k = keadaan.ski.ki atau .ka; tanah = medan.permukaan. */
export function bunyiSki(k, laju, tanah = {}) {
  const { bubuk = 0, es = 0, gundukan = 0 } = tanah;
  const diam = { luncur: 0, luncurNada: 2500, gerus: 0, gerusNada: 1300, derak: 0, lembut: 0, tempo: 1 };
  if (!k.kontak || laju < 0.15) return diam;
  const v = jepit(laju / 25, 0, 1.4);
  const beban = jepit(k.beban, 0, 2.5);
  const tepi = jepit(Math.abs(k.tepi) / 1.0);
  const selip = jepit(Math.abs(k.selip) / 4.5);
  const keras = 1 - bubuk;
  const tekan = beban ** 0.85;
  return {
    // Ski yang mengiris menyisakan desis tipis bernada tinggi, makin nyaring makin menggigit.
    luncur: tekan * v ** 0.65 * (0.24 + 0.62 * tepi) * (1 - 0.65 * selip) * campur(0.35, 1, keras),
    luncurNada: (2300 + 1700 * v + 1500 * tepi + 900 * es) * campur(0.45, 1, keras),
    // Ski yang tergelincir menggerus: lebih rendah, kasar, dan jauh lebih keras.
    gerus: 1.7 * selip ** 0.75 * beban ** 0.8 * jepit(v * 1.5) ** 0.6 * campur(0.25, 1, keras) * (1 + 0.25 * es),
    gerusNada: (820 + 900 * v + 700 * es - 160 * Math.min(beban, 1.8)) * campur(0.55, 1, keras),
    derak: es * jepit(0.25 + selip) * tekan * v ** 0.7 * 0.55 + gundukan * selip * v * 0.12,
    lembut: bubuk * tekan * v ** 0.9 * (0.5 + 0.5 * selip) * 0.6,
    tempo: 0.7 + 0.55 * v,
  };
}

function bunyiKain({ laju = 0, jongkok = 0, diUdara = false }) {
  const x = jepit((laju - 6) / 22, 0, 1.2);
  return { kain: 0.26 * x ** 1.6 * (1 - 0.6 * jongkok) * (diUdara ? 1.25 : 1), kainTempo: 0.75 + 0.6 * x };
}

// Lift di sekitar telinga: dengung stasiun terdekat, desah kabel, dan menara terdekat.
export function bunyiLift(daftar, telinga) {
  let stasiun = 0;
  let panStasiun = 0;
  let kabel = 0;
  let panKabel = 0;
  let menara = null;
  const [x, y, z] = telinga.pos;
  for (const l of daftar) {
    for (const ujung of [l.bawah, l.atas]) {
      const { jarak, pan } = arahDengar([ujung.x, y, ujung.z], telinga);
      const g = halus(130, 6, jarak) ** 1.6;
      if (g > stasiun) [stasiun, panStasiun] = [g, pan];
    }
    const dx = l.atas.x - l.bawah.x;
    const dz = l.atas.z - l.bawah.z;
    const t = jepit(((x - l.bawah.x) * dx + (z - l.bawah.z) * dz) / (dx * dx + dz * dz));
    const dekat = arahDengar([l.bawah.x + dx * t, y + 9, l.bawah.z + dz * t], telinga);
    const g = halus(45, 5, dekat.jarak);
    if (g > kabel) [kabel, panKabel] = [g, dekat.pan];
    for (const [i, m] of (l.menara ?? []).entries()) {
      const { jarak, pan } = arahDengar([m.x, y, m.z], telinga);
      if (jarak < 60 && (!menara || jarak < menara.jarak)) menara = { id: `${l.id}:${i}`, jenis: l.jenis, jarak, pan };
    }
  }
  return { stasiun: stasiun * 0.26, panStasiun, kabel: kabel * 0.09, panKabel, menara };
}

export const SUARA_LAIN = 3;
// Pemain ski lain yang paling dekat, dengan geseran Doppler kecil saat berpapasan.
export function bunyiLain(daftar, telinga) {
  const hasil = [];
  for (const o of daftar) {
    const { jarak, pan } = arahDengar(o.pos, telinga);
    // Ski yang menggantung di kursi, berdiri di gondola, atau melayang tidak menyentuh salju.
    if (jarak > 40 || o.diam || o.diUdara || (o.menumpang && o.menumpang.jenis !== 'tarik')) continue;
    const laju = Math.hypot(...o.kec);
    const menjauh = jarak < 0.5 ? 0 : [0, 1, 2].reduce((n, i) => n + (o.kec[i] - telinga.kec[i]) * (o.pos[i] - telinga.pos[i]), 0) / jarak;
    hasil.push({
      jarak, pan,
      kuat: 0.75 * halus(40, 3, jarak) ** 2 * jepit(laju / 14) ** 0.8 * (0.4 + 0.6 * jepit(Math.abs(o.selip ?? 0.8) / 3)),
      nada: (1500 + 1100 * jepit(laju / 20)) * campur(1, 0.55, jarak / 40),
      tempo: jepit(343 / (343 + menjauh), 0.9, 1.1),
    });
  }
  return hasil.sort((a, b) => a.jarak - b.jarak).slice(0, SUARA_LAIN);
}

/* Napas perekam di dekat mikrofon. keadaan = {fase, usaha}; memulangkan tarikan atau embusan yang mulai pada langkah ini. */
export function napas(keadaan, dt, { laju = 0, g = 1, dorong = 0 }) {
  const beban = jepit(0.15 + 0.35 * jepit(laju / 20) + 0.4 * jepit(g - 1) + 0.6 * dorong);
  keadaan.usaha += (beban - keadaan.usaha) * jepit(dt / 8);
  const siklus = campur(3.8, 1.7, keadaan.usaha);
  const lama = keadaan.fase;
  keadaan.fase = (lama + dt / siklus) % 1;
  const kuat = campur(0.25, 1, keadaan.usaha);
  if (keadaan.fase < lama) return { jenis: 'tarik', kuat: kuat * 0.7, lama: siklus * 0.34 };
  if (lama < 0.45 && keadaan.fase >= 0.45) return { jenis: 'hembus', kuat, lama: siklus * 0.42 };
  return null;
}

// Kejadian fisika/ski.js menjadi bunyi sesaat {bunyi, kuat 0..1, pan}, atau null.
export function bunyiKejadian(k, tanah = {}) {
  const keras = 1 - 0.6 * (tanah.bubuk ?? 0);
  switch (k.jenis) {
    case 'ganti_tepi': return { bunyi: 'tepi', kuat: jepit((k.laju ?? 8) / 22) * keras, pan: 0.2 * (k.sisi ?? 0) };
    case 'tancap_tongkat': return { bunyi: 'tongkat', kuat: 0.6 * (k.kuat ?? 0.7) * keras, pan: 0.35 * (k.sisi ?? 0) };
    case 'langkah_skating': return { bunyi: 'langkah', kuat: 0.55 * keras, pan: 0.2 * (k.sisi ?? 0) };
    case 'lepas_landas': return { bunyi: 'lepas', kuat: jepit((k.vn ?? 2) / 5, 0.15) * keras, pan: 0 };
    case 'mendarat': return { bunyi: 'darat', kuat: jepit((k.vn ?? 3) / 8, 0.12), pan: 0, bubuk: tanah.bubuk ?? 0 };
    case 'jatuh': return { bunyi: 'jatuh', kuat: jepit((k.laju ?? 8) / 16, 0.35), pan: 0 };
    case 'benturan': return { bunyi: 'darat', kuat: jepit((k.laju ?? 4) / 9, 0.2), pan: 0, bubuk: 0.6 };
    case 'tabrak': return { bunyi: k.benda === 'jaring' ? 'gerbang' : 'tabrak', kuat: jepit((k.keras ?? 4) / 10, 0.12), pan: 0 };
    case 'naik_rail': return { bunyi: 'rail', kuat: 0.8, pan: 0, jenis: k.rail };
    case 'turun_rail': return { bunyi: 'rail', kuat: 0.4, pan: 0, jenis: k.rail };
    default: return null;
  }
}

/* Semua parameter untuk satu langkah.
   d = {ski: keadaan fisika, kamera: {pos, arah, kec}, cuaca, lift: medan.lift, lain: [{pos, kec, selip}], waktu, tempuh} */
export function hitungSuara(d) {
  const { ski, kamera } = d;
  const laju = ski.laju ?? Math.hypot(...ski.kec);
  const jenisTumpang = ski.menumpang?.jenis;
  const rail = jenisTumpang === 'rail' || jenisTumpang === 'box';
  const naikLift = !!jenisTumpang && !rail;
  // Di dalam gondola angin dan kabel teredam dinding.
  const ruang = jenisTumpang === 'gondola' ? 0.12 : 1;
  const { jarak, pan } = arahDengar(ski.pos, kamera);
  const dekat = 1 / (1 + Math.max(0, jarak - 3) / 14);
  const lift = bunyiLift(d.lift ?? [], kamera);
  const salju = ski.tanah ?? {};
  const meluncur = !rail && (!naikLift || jenisTumpang === 'tarik') && !ski.diUdara;
  const satu = (k, sisi) => {
    const b = bunyiSki({ ...k, kontak: k.kontak && meluncur }, laju, salju);
    for (const n of ['luncur', 'gerus', 'derak', 'lembut']) b[n] *= dekat * (ski.jatuh ? 0.6 : 1) * tekstur(d.tempuh ?? 0, sisi);
    b.pan = jepit(pan * 0.7 + sisi * 0.22, -1, 1);
    return b;
  };
  const vKamera = Math.hypot(...kamera.kec);
  return {
    angin: bunyiAngin({ kec: kamera.kec, arah: kamera.arah, cuaca: d.cuaca, waktu: d.waktu, ruang }),
    ki: satu(ski.ski.ki, -1),
    ka: satu(ski.ski.ka, 1),
    rail: rail ? jepit(laju / 10) * 0.5 * dekat : 0,
    railNada: jenisTumpang === 'box' ? 1150 : 2300,
    // Ski perekam sendiri: desis pelan yang tetap ada saat teman di depan melompat.
    sendiri: naikLift ? 0 : 0.13 * jepit(vKamera / 20) ** 0.9 * (1 - 0.5 * (salju.bubuk ?? 0)),
    ...bunyiKain({ laju: vKamera, jongkok: ski.jongkok ?? 0, diUdara: ski.diUdara }),
    ...lift,
    stasiun: lift.stasiun * (ruang < 1 ? 0.5 : 1),
    kabel: naikLift ? 0.1 * (ruang < 1 ? 0.6 : 1) : lift.kabel,
    lain: bunyiLain(d.lain ?? [], kamera),
    redup: CUACA[d.cuaca].redup * (ruang < 1 ? 0.45 : 1),
  };
}
