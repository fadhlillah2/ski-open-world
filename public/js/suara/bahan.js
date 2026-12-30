// Bahan mentah bunyi: larik sampel buatan sendiri dengan acak berbenih, jadi keluarannya selalu sama.
export const LAJU_SAMPEL = 44100;

function acakBerbenih(benih) {
  let s = benih >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Ekor dilebur ke awal supaya ulangannya tanpa sambungan.
function lingkar(isi, lebur) {
  const n = isi.length - lebur;
  const hasil = isi.slice(0, n);
  for (let i = 0; i < lebur; i++) {
    const t = i / lebur;
    hasil[i] = isi[i] * Math.sqrt(t) + isi[n + i] * Math.sqrt(1 - t);
  }
  return hasil;
}

function samakan(isi, rms) {
  let rata = 0;
  for (const v of isi) rata += v;
  rata /= isi.length;
  let kuadrat = 0;
  for (let i = 0; i < isi.length; i++) { isi[i] -= rata; kuadrat += isi[i] * isi[i]; }
  const k = rms / Math.sqrt(kuadrat / isi.length);
  // Puncak langka dipangkas supaya satu butir keras tidak menonjol tiap putaran.
  for (let i = 0; i < isi.length; i++) isi[i] = Math.max(-rms * 5, Math.min(rms * 5, isi[i] * k));
  return isi;
}

const buat = (detik, isi) => {
  const lebur = Math.round(0.25 * LAJU_SAMPEL);
  const larik = new Float32Array(Math.round(detik * LAJU_SAMPEL) + lebur);
  isi(larik);
  return samakan(lingkar(larik, lebur), 0.2);
};

function merahMuda(r) {
  let [a, b, c] = [0, 0, 0];
  return () => {
    const w = r() * 2 - 1;
    a = 0.99765 * a + w * 0.099046;
    b = 0.963 * b + w * 0.2965164;
    c = 0.57 * c + w * 1.0526913;
    return a + b + c + w * 0.1848;
  };
}

// Derau pelan 0..1 untuk naik turunnya kekuatan.
function goyang(r, hz) {
  let dari = r();
  let ke = r();
  let t = 0;
  return () => {
    t += hz / LAJU_SAMPEL;
    if (t >= 1) { t -= 1; dari = ke; ke = r(); }
    const s = t * t * (3 - 2 * t);
    return dari + (ke - dari) * s;
  };
}

export const BAHAN = {
  desis: () => buat(5, (x) => {
    const r = acakBerbenih(11);
    const p = merahMuda(r);
    const g = goyang(r, 9);
    for (let i = 0; i < x.length; i++) x[i] = p() * (0.75 + 0.5 * g());
  }),
  // Turbulensi di lubang mikrofon: rendah, menggelembung tak beraturan.
  gemuruh: () => buat(9, (x) => {
    const r = acakBerbenih(23);
    const lambat = goyang(r, 1.3);
    const cepat = goyang(r, 11);
    let a = 0;
    for (let i = 0; i < x.length; i++) {
      a = 0.985 * a + (r() * 2 - 1) * 0.17;
      x[i] = a * (0.25 + lambat() ** 2 * 1.2) * (0.45 + 1.1 * cepat() ** 2);
    }
  }),
  // Butir-butir salju yang tergerus: ribuan letupan pendek berkekuatan acak di atas desis.
  gerus: () => buat(5, (x) => {
    const r = acakBerbenih(37);
    const g = goyang(r, 24);
    let e = 0;
    let turun = 0.99;
    for (let i = 0; i < x.length; i++) {
      if (r() < 620 / LAJU_SAMPEL) {
        e = Math.max(e, 0.25 + r() ** 4 * 1.7);
        turun = Math.exp(-1 / (LAJU_SAMPEL * (0.0012 + 0.005 * r())));
      }
      e *= turun;
      x[i] = (r() * 2 - 1) * (0.16 + e) * (0.6 + 0.8 * g());
    }
  }),
  // Es: letupan jarang yang berdenting singkat.
  derak: () => buat(5, (x) => {
    const r = acakBerbenih(53);
    for (let k = 0; k < x.length / LAJU_SAMPEL * 95; k++) {
      const di = Math.floor(r() * x.length);
      const nada = 1700 + 3600 * r();
      const kuat = 0.2 + r() ** 3;
      const lama = LAJU_SAMPEL * (0.0015 + 0.0035 * r());
      for (let i = 0; i < lama * 6 && di + i < x.length; i++) {
        x[di + i] += kuat * Math.exp(-i / lama) * (0.6 * Math.sin(2 * Math.PI * nada * i / LAJU_SAMPEL) + 0.5 * (r() * 2 - 1));
      }
    }
  }),
  // Jaket berkibar: kepakan tak rata, masing-masing berawal tajam.
  kain: () => buat(6, (x) => {
    const r = acakBerbenih(71);
    let a = 0;
    let b = 0;
    let e = 0;
    let target = 0;
    let tunggu = 0;
    for (let i = 0; i < x.length; i++) {
      if (--tunggu <= 0) {
        tunggu = LAJU_SAMPEL * (0.028 + 0.075 * r());
        target = 0.25 + r() ** 2;
      }
      e += (target - e) * 0.006;
      target *= 0.9988;
      const w = r() * 2 - 1;
      a += 0.16 * (w - a);
      b += 0.03 * (a - b);
      x[i] = (a - b) * e;
    }
  }),
  // Motor dan roda besar stasiun: nada jala-jala dan gigi, sedikit bergetar.
  dengung: () => buat(4, (x) => {
    const r = acakBerbenih(89);
    let a = 0;
    const nada = [[49, 0.35], [98, 0.6], [147, 0.45], [196, 0.45], [343, 0.3], [392, 0.2], [686, 0.1]];
    for (let i = 0; i < x.length; i++) {
      const t = i / LAJU_SAMPEL;
      a += 0.05 * (r() * 2 - 1 - a);
      let v = a * 1.1;
      for (const [f, k] of nada) v += k * Math.sin(2 * Math.PI * f * t + 0.4 * Math.sin(2 * Math.PI * 0.5 * t + f));
      x[i] = v * (1 + 0.08 * Math.sin(2 * Math.PI * 6.5 * t));
    }
  }),
};
