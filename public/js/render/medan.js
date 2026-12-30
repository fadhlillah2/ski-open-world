// Medan bersalju: jala CDLOD, klipmap permukaan (lereng halus, jejak ski lama, bahan), dan bahan salju.
import * as THREE from 'three';
import { buatLintas, denganTarget, gambarLintas, kameraLintas, sisipShader, susunLintas, uniformBersama } from './bersama.js';
import { muatKtx2 } from './pohon.js';

const SISI = 4096;
const LAPIS = 5;
const LANGKAH_PETAK = 2; // jarak titik jejak lama, meter
const UBIN = 64;

const DASAR_HALUS = /* glsl */`
// Menambah derau bertingkat ke (lereng.xy, tinggi): S = panjang petak (m), H = tinggi (m), putar menyamarkan ulangan.
void tambahDerau(inout vec3 acc, vec2 p, float S, float H, vec2 putar) {
  vec2 q = vec2(putar.x * p.x - putar.y * p.y, putar.y * p.x + putar.x * p.y) / S;
  vec3 d = texture(skiDerau, q).rgb;
  acc += vec3((putar.x * d.x + putar.y * d.y) * H / S, (-putar.y * d.x + putar.x * d.y) * H / S, (d.z - 0.5) * H);
}
// Seperti tambahDerau, tetapi petaknya S x S/pipih: riak memanjang searah putar.
void tambahRiak(inout vec3 acc, vec2 p, float S, float pipih, float H, vec2 putar) {
  vec2 q = vec2(putar.x * p.x + putar.y * p.y, (-putar.y * p.x + putar.x * p.y) * pipih) / S;
  vec3 d = texture(skiDerau, q).rgb; d.y *= pipih;
  acc += vec3((putar.x * d.x - putar.y * d.y) * H / S, (putar.y * d.x + putar.x * d.y) * H / S, (d.z - 0.5) * H);
}
void tambahBongkah(inout vec3 acc, vec2 p, float S, float H, vec2 putar) {
  vec2 q = vec2(putar.x * p.x - putar.y * p.y, putar.y * p.x + putar.x * p.y) / S;
  float e = 1.0 / 512.0;
  float h = texture(skiDerau, q).a;
  vec2 d = vec2(texture(skiDerau, q + vec2(e, 0)).a - h, texture(skiDerau, q + vec2(0, e)).a - h) / e;
  acc += vec3((putar.x * d.x + putar.y * d.y) * H / S, (-putar.y * d.x + putar.x * d.y) * H / S, (h - 0.35) * H);
}
// Gumpalan lepas di salju polos: hanya puncak bongkah di atas ambang yang tersisa, jadi letaknya jarang dan tak merata.
void tambahGumpal(inout vec3 acc, vec2 p, float S, float H, vec2 putar, float ambang) {
  vec2 q = vec2(putar.x * p.x - putar.y * p.y, putar.y * p.x + putar.x * p.y) / S;
  float e = 1.0 / 128.0;
  vec3 h = max(vec3(texture(skiDerau, q).a, texture(skiDerau, q + vec2(e, 0)).a, texture(skiDerau, q + vec2(0, e)).a) - ambang, 0.0);
  vec2 d = (h.yz - h.x) / e;
  acc += vec3((putar.x * d.x + putar.y * d.y) * H / S, (-putar.y * d.x + putar.x * d.y) * H / S, h.x * H);
}
`;

// ---------------------------------------------------------------- jejak ski lama (CPU, sekali saat muat)
function acakBenih(benih) {
  let s = benih >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Titik garis jalur berjarak sama: x, z, kanan (nx, nz), lebar.
export function ratakanJalur(jalur) {
  const g = jalur.garis;
  const titik = [];
  let sisa = 0;
  for (let i = 0; i + 1 < g.length; i++) {
    const dx = g[i + 1][0] - g[i][0];
    const dz = g[i + 1][1] - g[i][1];
    const p = Math.hypot(dx, dz);
    if (p < 1e-6) continue;
    let s = sisa;
    for (; s < p; s += LANGKAH_PETAK) {
      const t = s / p;
      const la = Array.isArray(jalur.lebar) || ArrayBuffer.isView(jalur.lebar) ? jalur.lebar[i] * (1 - t) + jalur.lebar[i + 1] * t : jalur.lebar;
      titik.push([g[i][0] + dx * t, g[i][1] + dz * t, 0, 0, la]);
    }
    sisa = s - p;
  }
  const n = titik.length;
  for (let i = 0; i < n; i++) {
    const a = titik[Math.max(0, i - 2)];
    const b = titik[Math.min(n - 1, i + 2)];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const p = Math.hypot(dx, dz) || 1;
    titik[i][2] = -dz / p;
    titik[i][3] = dx / p;
  }
  return titik;
}

// Satu ruas: x0,z0,x1,z1, sudut arah awal/akhir, selip awal/akhir (bertanda sisi luar), benih, jenis (pecahannya 0,4 x selip terbesar jejak itu).
const ISI_RUAS = 10;
const TEPI_RUAS = [1.1, 1.9]; // setengah lebar gambar ruas: jejak di jalur, bubuk (serakannya jatuh jauh ke luar belokan)
export function buatRuas(medan, jalurRata) {
  const acak = acakBenih(20261227);
  const daftar = [];
  const titikKe = (t) => {
    for (let i = 0; i + 1 < t.length; i++) {
      const a = t[i];
      const b = t[i + 1];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 4 * LANGKAH_PETAK) continue;
      daftar.push(a[0], a[1], b[0], b[1], a[2], b[2], a[3], b[3], a[4], a[5]);
    }
  };
  const arahDan = (t) => {
    for (let i = 0; i < t.length; i++) {
      const a = t[Math.max(0, i - 1)];
      const b = t[Math.min(t.length - 1, i + 1)];
      t[i][2] = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
    }
    for (let i = 1; i < t.length; i++) {
      let d = t[i][2] - t[i - 1][2];
      d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
      t[i][2] = t[i - 1][2] + d;
    }
    return t;
  };

  for (const { rata, jalur } of jalurRata) {
    const lebar = rata[rata.length >> 1]?.[4] ?? 30;
    // Orang meluncur berombongan dan mengikuti bekas yang sudah ada: bekasnya sekeluarga, nyaris sejajar, dalam 10-25 derajat dari arah turun. Satu dari sepuluh menyeberang tajam sendirian.
    const banyak = Math.round(lebar * 4.8);
    let induk = null;
    for (let k = 0, sisa = 0; k < banyak; k++, sisa--) {
      if (sisa <= 0) {
        const serong = acak() < 0.45, mau = serong ? 4 + acak() * 7 : 1.2 + acak() * 5, sudut = serong ? 0.6 + acak() * 0.35 : 0.18 + acak() * 0.25;
        sisa = serong ? 1 : 6 + Math.floor(acak() * 10);
        // Ramai di tengah jalur, sepi di tepi.
        induk = { mau, sudut, pusat: (acak() + acak() - 1) * 0.5, mulai: acak() * acak() * rata.length * 0.6, fase: acak() * 6.28, irama: Math.floor(acak() * 250) };
      }
      const jenis = acak() < 0.14 ? 1 : 0; // 1: papan seluncur, satu jejak lebar
      const pusat = induk.pusat + ((acak() + acak() - 1) * 3.5) / lebar;
      const amp = Math.min(induk.mau * (0.8 + acak() * 0.4), lebar * 0.42);
      const miring = Math.min(Math.tan(induk.sudut), Math.sqrt(amp / 4)); // belokan tersempit beradius 4 m
      const ombak = (2 * Math.PI * Math.min(induk.mau, lebar * 0.42)) / miring, landai = amp / miring ** 2 > 8;
      const selip = acak() < 0.4 ? 0.06 + acak() * 0.2 : 0.3 + acak() * 0.4; // kebanyakan orang menyelip
      const mulai = Math.floor(induk.mulai + acak() * 40);
      const akhir = Math.min(rata.length, mulai + Math.floor((0.25 + acak()) * rata.length));
      const benih = Math.floor(acak() * 250), irama = induk.irama;
      let fase = induk.fase + (acak() - 0.5) * 0.9;
      let geser = pusat;
      const t = [];
      for (let i = mulai; i < akhir; i++) {
        const [x, z, nx, nz, la] = rata[i];
        fase += ((2 * Math.PI * LANGKAH_PETAK) / ombak) * (0.8 + 0.4 * Math.sin(i * 0.013 + irama));
        geser += (pusat - geser) * 0.01 + (acak() - 0.5) * 0.012;
        const u = Math.max(-0.52, Math.min(0.52, geser + (amp / la) * (0.8 + 0.2 * Math.sin(i * 0.021 + irama)) * Math.sin(fase))) * la;
        if (landai && i % 2) continue; // ruas 4 m cukup
        // Selip memuncak di tengah belokan; tandanya menunjuk sisi luar.
        t.push([x + nx * u, z + nz * u, 0, Math.sin(fase) * selip, benih, jenis + selip * 0.4]);
      }
      titikKe(arahDan(t));
    }
    void jalur;
  }

  // Luar jalur: pemain ski bebas yang berayun mengikuti garis jatuh dari tepi jalur dan dari puncak lift.
  const nrm = [0, 1, 0];
  const bahan = {};
  const asal = [];
  for (const { rata } of jalurRata) for (let k = 0; k < 40; k++) {
    const p = rata[Math.floor(acak() * rata.length * 0.85)];
    if (!p) continue;
    const sisi = acak() < 0.5 ? -1 : 1;
    asal.push([p[0] + p[2] * p[4] * sisi * 0.56, p[1] + p[3] * p[4] * sisi * 0.56]);
  }
  for (const l of medan.lift ?? []) for (let k = 0; k < 45; k++) asal.push([l.atas.x + (acak() - 0.5) * 60, l.atas.z + (acak() - 0.5) * 60]);
  for (const [ax, az] of asal) {
    // Pemain ski yang masuk bersama membuat beberapa jejak berdampingan.
    const rombongan = 1 + Math.floor(acak() * 3);
    for (let r = 0; r < rombongan; r++) {
      let x = ax + r * (1.6 + acak());
      let z = az + r * (acak() - 0.5) * 2;
      const amp = 0.5 + acak() * 1.3;
      const ombak = 12 + amp * 5 + acak() * 6;
      const benih = Math.floor(acak() * 250);
      let fase = acak() * 6.28;
      let dx = 0;
      let dz = 0;
      const t = [];
      const panjang = 60 + acak() * 320;
      for (let i = 0; i < panjang; i++) {
        medan.normal(x, z, nrm);
        const g = Math.hypot(nrm[0], nrm[2]);
        if (g < 0.09 || g > 0.72) break;
        dx = dx * 0.93 + (nrm[0] / g) * 0.07;
        dz = dz * 0.93 + (nrm[2] / g) * 0.07;
        const p = Math.hypot(dx, dz) || 1;
        x += (dx / p) * LANGKAH_PETAK;
        z += (dz / p) * LANGKAH_PETAK;
        if (Math.abs(x) > SISI / 2 - 20 || Math.abs(z) > SISI / 2 - 20) break;
        fase += (2 * Math.PI * LANGKAH_PETAK) / ombak;
        const b = medan.permukaan(x, z, bahan);
        if (b.batu > 0.4) break;
        if (i < 3) continue;
        const u = amp * Math.sin(fase);
        t.push([x - (dz / p) * u, z + (dx / p) * u, 0, Math.sin(fase) * 0.25, benih, b.giling > 0.5 ? 0 : 2]);
      }
      titikKe(arahDan(t));
    }
  }

  // Urutkan per ubin supaya tiap pembaruan klipmap hanya menggambar ruas di sekitarnya.
  const n = daftar.length / ISI_RUAS;
  const lebarUbin = SISI / UBIN;
  const kunci = new Uint16Array(n);
  const awal = new Uint32Array(lebarUbin * lebarUbin + 1);
  let jangkau = 0; // sejauh apa gambar satu ruas keluar dari titik awalnya, jadi dari ubin tempat ia terdaftar
  for (let i = 0; i < n; i++) {
    const o = i * ISI_RUAS;
    const tepi = TEPI_RUAS[daftar[o + 9] > 1.5 ? 1 : 0];
    for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) jangkau = Math.max(jangkau, Math.abs(daftar[o + 2 * k + j] - daftar[o + j]) + Math.abs(j ? Math.sin(daftar[o + 4 + k]) : Math.cos(daftar[o + 4 + k])) * tepi);
    const ux = Math.min(lebarUbin - 1, Math.max(0, Math.floor((daftar[o] + SISI / 2) / UBIN)));
    const uz = Math.min(lebarUbin - 1, Math.max(0, Math.floor((daftar[o + 1] + SISI / 2) / UBIN)));
    kunci[i] = uz * lebarUbin + ux;
    awal[kunci[i] + 1]++;
  }
  for (let i = 0; i < awal.length - 1; i++) awal[i + 1] += awal[i];
  const isi = new Float32Array(n * ISI_RUAS);
  const kini = awal.slice();
  for (let i = 0; i < n; i++) {
    const o = kini[kunci[i]]++ * ISI_RUAS;
    for (let k = 0; k < ISI_RUAS; k++) isi[o + k] = daftar[i * ISI_RUAS + k];
  }
  return { isi, awal, lebarUbin, banyak: n, jangkau };
}
// Ubin pertama dan terakhir, sepanjang satu sumbu, yang ruasnya bisa tergambar di antara dua koordinat dunia.
export const ubinRuas = (ruas, dari, sampai) => [
  Math.max(0, Math.floor((dari - ruas.jangkau + SISI / 2) / UBIN)),
  Math.min(ruas.lebarUbin - 1, Math.floor((sampai + ruas.jangkau + SISI / 2) / UBIN)),
];

// Jarak melintang bertanda ke garis jalur terdekat, untuk alur mesin perata salju (corduroy).
function buatMelintang(jalurRata, n) {
  const data = new Float32Array(n * n).fill(1e4);
  const nilai = new Float32Array(n * n).fill(1e9);
  const sel = SISI / n;
  for (const { rata } of jalurRata) {
    for (let i = 0; i + 1 < rata.length; i++) {
      const [x, z, nx, nz, la] = rata[i];
      const jari = la * 0.5 + 8;
      const [x1, z1] = rata[i + 1];
      const tx = x1 - x;
      const tz = z1 - z;
      if (Math.hypot(tx, tz) > 3 * LANGKAH_PETAK) continue;
      const i0 = Math.max(0, Math.ceil((x - jari + SISI / 2) / sel - 0.5));
      const i1 = Math.min(n - 1, Math.floor((x + jari + SISI / 2) / sel - 0.5));
      const j0 = Math.max(0, Math.ceil((z - jari + SISI / 2) / sel - 0.5));
      const j1 = Math.min(n - 1, Math.floor((z + jari + SISI / 2) / sel - 0.5));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
        const px = (k + 0.5) * sel - SISI / 2 - x;
        const pz = (j + 0.5) * sel - SISI / 2 - z;
        const u = px * nx + pz * nz;
        const maju = Math.abs(px * -nz + pz * nx);
        const v = maju + Math.abs(u) / la;
        const o = j * n + k;
        if (maju < 4 * sel && Math.abs(u) < jari && v < nilai[o]) { nilai[o] = v; data[o] = u; }
      }
    }
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  t.onUpdate = () => { t.image.data = null; }; // sudah di GPU
  return t;
}

// glsl: { kode, uniforms } dengan medanTinggi(vec2), medanLereng(vec2) = (dh/dx, dh/dz),
//   dan void medanBahan(vec2 p, out vec4 a, out vec4 b): a = giling, bubuk, gundukan, es; b = batu, hutan, -, -.
export function buatRenderMedan({ renderer, scene, medan, glsl, mutu, jejak = null }) {
  const jalurRata = (medan.jalur ?? []).map((jalur) => ({ jalur, rata: ratakanJalur(jalur) }));
  const ruas = buatRuas(medan, jalurRata);
  const melintang = buatMelintang(jalurRata, 2048);

  // ---- Lapis dasar seluruh peta, 2 m per texel: lereng + keterbukaan langit, dan bahan.
  const opsiRt = { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: mutu.anisotropi };
  const dasar = new THREE.WebGLRenderTarget(2048, 2048, { ...opsiRt, count: 2, type: THREE.HalfFloatType });
  dasar.textures[0].format = THREE.RGFormat;
  dasar.textures[1].type = THREE.UnsignedByteType;
  const lintasDasar = buatLintas(/* glsl */`
    ${glsl.kode}
    in vec2 vUv; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
    void main() {
      vec2 p = (vUv - 0.5) * ${SISI.toFixed(1)};
      float h = medanTinggi(p), terbuka = 0.0;
      // Keterbukaan langit: rata-rata sudut cakrawala di 8 arah.
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.78539816 + 0.3; vec2 d = vec2(cos(a), sin(a)); float t = 0.0;
        for (int k = 0; k < 7; k++) { float r = 5.0 * exp2(float(k)); vec2 q = clamp(p + d * r, vec2(-2046.0), vec2(2046.0)); t = max(t, (medanTinggi(q) - h) / r); }
        terbuka += 1.0 / (1.0 + t * t);
      }
      vec4 a, b; medanBahan(p, a, b);
      o0 = vec4(medanLereng(p), 0.0, 0.0);
      o1 = vec4(a.x, b.x, terbuka / 8.0, 0.0);
    }`, { ...glsl.uniforms });

  // ---- Klipmap: LAPIS lapis toroidal n x n; texel makin besar.
  const n = mutu.klipmap;
  const texel = [...mutu.texelKlipmap, 2];
  const klip = new THREE.WebGLArrayRenderTarget(n, n, LAPIS, { ...opsiRt, count: 2, type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  // WebGLArrayRenderTarget hanya menyiapkan lampiran pertama sebagai tekstur larik.
  klip.textures[1] = new THREE.DataArrayTexture(null, n, n, LAPIS);
  klip.textures[1].isRenderTargetTexture = true;
  klip.textures[1].renderTarget = klip;
  for (const t of klip.textures) {
    Object.assign(t, { minFilter: opsiRt.minFilter, magFilter: opsiRt.magFilter, anisotropy: opsiRt.anisotropy, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true });
    t.mipmapsAutoUpdate = false; // mip dibuat sendiri, hanya bagian yang berubah
  }
  klip.textures[0].type = THREE.HalfFloatType;
  klip.textures[1].type = THREE.UnsignedByteType;
  const pusatKlip = Array.from({ length: LAPIS }, () => new THREE.Vector4(0, 0, 0, 0));
  const asalKlip = Array.from({ length: LAPIS }, () => null);

  const uWilayah = { value: new THREE.Vector4() };
  const uTexel = { value: 1 };
  const uDasar0 = { value: dasar.textures[0] };
  const uDasar1 = { value: dasar.textures[1] };
  const uMelintang = { value: melintang };
  const umumPetak = { ...glsl.uniforms, uWilayah, uTexel, uDasar0, uDasar1, uMelintang, skiDerau: uniformBersama.skiDerau };
  const PARS_PETAK = /* glsl */`
    uniform vec4 uWilayah; uniform float uTexel; uniform sampler2D uDasar0, uDasar1, uMelintang, skiDerau;
    ${glsl.kode}
    ${DASAR_HALUS}
    vec2 lerengSisa(vec2 p) { return medanLereng(p) - textureLod(uDasar0, p / ${SISI.toFixed(1)} + 0.5, 0.0).xy; }`;
  const lintasPetak = buatLintas(/* glsl */`
    ${PARS_PETAK}
    in vec2 vUv; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
    void main() {
      vec2 p = uWilayah.xy + vUv * uWilayah.zw;
      vec4 a, b; medanBahan(p, a, b);
      float giling = a.x, gundukan = a.z, es = a.w;
      float luar = 1.0 - giling;
      vec3 acc = vec3(0.0);
      vec4 besar = texture(skiDerau, p / 97.0), sedang = texture(skiDerau, p.yx / 23.0 + 0.37);
      float u = textureLod(uMelintang, p / ${SISI.toFixed(1)} + 0.5, 0.0).r;
      float bubuk = luar * (1.0 - es) * (1.0 - gundukan * 0.8);
      // Bubuk: gumuk halus dan riak angin yang memanjang.
      tambahDerau(acc, p, 31.0, bubuk * 0.42, vec2(0.96, 0.28));
      acc.z = 0.0; // gumuk besar hanya memberi lereng; kanal tinggi dipakai untuk keremangan lekuk kecil
      tambahDerau(acc, p, 7.3, bubuk * 0.05 * (0.3 + besar.b), vec2(0.6, 0.8));
      tambahDerau(acc, p, 1.9, bubuk * 0.008, vec2(-0.28, 0.96));
      // Kerak tertiup: bercak padat berukir searah angin (sastrugi), lebih banyak di tempat terbuka.
      float terbuka = bubuk * (1.0 - b.y);
      float kerak = terbuka * smoothstep(0.50, 0.64, texture(skiDerau, p / 173.0 + 0.13).b * 0.6 + besar.b * 0.4);
      vec3 ukir = vec3(0.0);
      // Petak besar, arah dan perbandingan ganjil: ulangannya tidak terbaca dari lift.
      float kuat = 0.35 + 1.3 * smoothstep(0.35, 0.65, texture(skiDerau, p.yx / 397.0 + 0.59).b);
      tambahRiak(ukir, p, 211.0, 1.2, terbuka * kuat * 0.9, vec2(0.89, 0.45));
      tambahRiak(ukir, p, 89.0, 1.3, terbuka * kuat * 0.28, vec2(0.97, 0.24));
      tambahRiak(ukir, p, 23.0, 1.7, (0.45 * terbuka + kerak) * kuat * 0.40, vec2(0.81, 0.59));
      tambahRiak(ukir, p, 5.3, 2.1, kerak * 0.06, vec2(0.92, 0.39));
      acc += vec3(ukir.xy, ukir.z * 0.04);
      // Jalur giling: gelombang mesin, sambungan antar-lajur, lalu bongkah yang terkumpul di tempat ramai.
      float lajurNo = floor(u / 5.2 + 0.5), acakLajur = fract(sin(lajurNo * 12.9898) * 43758.5453);
      // Garis mesin tersisa terutama di pinggir; di tengah hampir habis dilewati orang, dan memudar tak rata.
      float tengah = smoothstep(1.5, 9.0, b.z);
      // Jalur bawah di antara hutan dilewati semua orang: lebih banyak bekas ski, gumpalan, dan rusuk yang terinjak daripada di puncak.
      float ramai = giling > 0.02 ? (1.0 - smoothstep(380.0, 560.0, medanTinggi(p))) : 0.0;
      // Pemakaian berubah sepanjang belasan meter, tak pernah sebagai pulau kecil bertepi.
      float utuh = giling * smoothstep(0.40 - 0.08 * ramai, 0.80 - 0.08 * ramai, texture(skiDerau, p / 61.0 + acakLajur * 0.05).b * 0.6 + texture(skiDerau, p.yx / 173.0 + 0.43).b * 0.3 + sedang.b * 0.1 + 0.10 * (0.6 - tengah));
      tambahDerau(acc, p, 9.0, giling * 0.05, vec2(0.8, 0.6));
      // Kerapatan per petak: sebagian licin digerus, sebagian tergores, sebagian tertutup remah.
      float tergores = smoothstep(0.45 - 0.09 * ramai, 0.56 - 0.07 * ramai, texture(skiDerau, p / 19.0 + 0.27).b * 0.65 + texture(skiDerau, p.yx / 6.7).b * 0.35);
      float remahan = smoothstep(0.46 - 0.09 * ramai, 0.74 - 0.07 * ramai, texture(skiDerau, p.yx / 14.3 + 0.61).b * 0.6 + texture(skiDerau, p / 5.1 + 0.17).b * 0.4) * (0.4 + 0.6 * tergores) * smoothstep(0.38, 0.62, texture(skiDerau, p / 1.7 + 0.53).b);
      utuh *= 1.0 - 0.85 * tergores; // rusuk mesin terinjak habis di petak yang ramai
      tambahDerau(acc, p, 2.3, giling * 0.010 * (1.0 - utuh) * tergores, vec2(0.28, 0.96));
      if (giling > 0.02 && abs(u) < 500.0) {
        float lajur = (u / 5.2 + 0.5 - floor(u / 5.2 + 0.5) - 0.5) * 5.2, lebar = max(0.06, uTexel);
        float e = exp(-lajur * lajur / (lebar * lebar));
        acc.z += utuh * 0.012 * e;
      }
      acc *= 1.0 - 0.83 * giling * (1.0 - tergores); // petak halus berselang petak kasar
      float segar = 0.0;
      float remah = giling * (1.0 - utuh) * (0.01 + 0.03 * ramai + 0.45 * remahan) + gundukan * 0.05;
      tambahBongkah(acc, p, 2.3, remah * 0.020, vec2(0.96, 0.28));
      tambahBongkah(acc, p, 1.07, remah * 0.013, vec2(0.6, -0.8));
      // Muka gundukan licin tergerus; gumpalnya menumpuk di petak yang letaknya acak.
      float gugus = 0.0;
      if (gundukan > 0.02) {
        gugus = smoothstep(0.44, 0.64, texture(skiDerau, p / 7.3 + 0.19).b * 0.6 + texture(skiDerau, p.yx / 2.7).b * 0.4);
        tambahDerau(acc, p, 2.9, gundukan * 0.018, vec2(0.8, 0.6));
        tambahDerau(acc, p, 0.83, gundukan * gugus * 0.012, vec2(0.28, -0.96));
        vec2 q = p + (vec2(texture(skiDerau, p / 1.9).b, texture(skiDerau, p.yx / 1.9).b) - 0.5) * 0.5;
        tambahGumpal(acc, q, 1.3, gundukan * 0.026, vec2(0.96, 0.28), 0.94 - 0.44 * gugus);
        tambahGumpal(acc, q, 0.61, gundukan * 0.011, vec2(0.6, -0.8), 0.90 - 0.44 * gugus);
      }
      // Ladang gundukan: sela digilas ribuan ski sampai keras, muka hulunya tergores dan berserpih, puncaknya bersalju lepas.
      float sela = 0.0, puncak = 0.0, ladang = smoothstep(0.38, 0.6, gundukan); // di bawah itu lereng bubuk curam, bukan ladang gundukan
      if (ladang > 0.0) {
        const float r = 2.0;
        vec4 t = vec4(medanTinggi(p + vec2(r, 0.0)), medanTinggi(p - vec2(r, 0.0)), medanTinggi(p + vec2(0.0, r)), medanTinggi(p - vec2(0.0, r)));
        float cekung = dot(t, vec4(0.25)) - medanTinggi(p) + 0.05 * (sedang.b - 0.5);
        vec2 naik = vec2(medanTinggi(p + vec2(9.0, 0.0)) - medanTinggi(p - vec2(9.0, 0.0)), medanTinggi(p + vec2(0.0, 9.0)) - medanTinggi(p - vec2(0.0, 9.0))) / 18.0;
        float hulu = ladang * smoothstep(0.02, 0.28, length(naik) - dot(vec2(t.x - t.y, t.z - t.w) / (2.0 * r), naik / max(length(naik), 1e-3)));
        sela = ladang * smoothstep(0.0, 0.14, cekung); puncak = ladang * smoothstep(0.0, 0.12, -cekung);
        acc *= 1.0 - 0.75 * sela;
        // Tak ada dua gundukan yang sama: mukanya penyok dan benjol selebar satu-dua meter.
        float z = acc.z;
        tambahDerau(acc, p, 8.3, ladang * 0.45 * 0.45, vec2(0.6, 0.8));
        tambahDerau(acc, p, 3.7, ladang * 0.45 * 0.13 * (1.0 - 0.6 * sela), vec2(0.96, -0.28));
        acc.z = z - 0.016 * sela;
        // Serpih kikisan ski di muka hulu dan salju lepas di puncak, bergerombol; di antaranya licin.
        float serpih = max(hulu * (1.0 - sela), 0.7 * puncak) * gugus;
        vec2 q = p + (vec2(texture(skiDerau, p / 1.9).b, texture(skiDerau, p.yx / 1.9).b) - 0.5) * 0.5; // kisi bongkah dibengkokkan
        tambahDerau(acc, p, 1.7, serpih * 0.036, vec2(0.8, 0.6));
        tambahDerau(acc, p, 0.47, serpih * 0.011, vec2(-0.6, 0.8));
        tambahGumpal(acc, q, 1.9, ladang * 0.041, vec2(0.28, 0.96), 0.95 - 0.42 * serpih);
      }
      // Permukaan jalur yang sudah dilewati: gumpalan mengelompok di petak remah dan tengah jalur, jarang di tepinya. Bekas skinya ruas menerus, digambar sesudah ini.
      if (giling > 0.02) {
        float menengah = uTexel > 0.045 ? 1.35 + 0.65 * ramai : 1.0 + 0.3 * ramai; // lapis yang tampil sejak +-9 m: gumpalan lebih terbaca
        float kumpul = remahan * (0.35 + 0.65 * tengah);
        tambahDerau(acc, p, 1.3, giling * kumpul * 0.024 * menengah, vec2(0.28, 0.96));
        tambahDerau(acc, p, 0.47, giling * kumpul * 0.008, vec2(-0.6, 0.8));
        segar = remahan * giling * 0.25; // remah segar lebih putih daripada alas yang padat
      }
      // Remah lepas sampai 5 cm di luar jalur giling: mengelompok sepanjang satu-dua meter, jarang di sela-selanya.
      float tabur = smoothstep(0.42, 0.62, texture(skiDerau, p / 2.7 + 0.2).b * 0.6 + texture(skiDerau, p.yx / 0.83).b * 0.4);
      tambahGumpal(acc, p, 0.65, 0.005 * (1.0 - giling) * (1.0 - 0.8 * ladang), vec2(0.28, 0.96), mix(0.90, 0.48, tabur));
      // Salju yang teraduk mengumpul di petak selebar beberapa meter; di sela-selanya jalur licin.
      if (giling > 0.02) {
        float n = texture(skiDerau, p / 11.0 + 0.71).b * 0.6 + texture(skiDerau, p.yx / 3.7 + 0.13).b * 0.4;
        float kasar = giling * (1.0 - 0.6 * utuh) * smoothstep(0.42, 0.66, n) * (0.4 + 0.6 * tengah);
        tambahDerau(acc, p, 1.9, 0.045 * kasar, vec2(0.96, 0.28));
      }
      // Kerak pecah dan serpih angin mengelompok di bercak kerak; di sela-selanya lereng licin.
      tambahBongkah(acc, p, 9.7, terbuka * (0.010 + 0.035 * kerak), vec2(0.6, 0.8));
      tambahBongkah(acc, p, 3.3, terbuka * (0.002 + 0.012 * kerak), vec2(-0.8, 0.6));
      tambahDerau(acc, p, 5.0, es * 0.03, vec2(0.6, 0.8));
      // Hutan: gundukan salju di bawah pohon, serpih jatuhan dari dahan.
      tambahBongkah(acc, p, 6.0, b.y * luar * 0.05, vec2(0.28, -0.96));
      // Lereng terbuka tak pernah bersih: rumpun rumput dan batu kecil menembus salju di punggung yang tersapu angin.
      float sembul = terbuka * (1.0 - smoothstep(-34.0, -14.0, b.z)) * 0.62 * smoothstep(0.60, 0.70, texture(skiDerau, p / 127.0 + 0.41).b * 0.55 + texture(skiDerau, p.yx / 37.0).b * 0.45);
      float padat = clamp(giling * (0.42 + 0.2 * (sedang.b - 0.5) + 0.2 * (besar.b - 0.5)) + es * 0.9 + kerak * 0.32 + sela * 0.95, 0.0, 1.0) * (1.0 - 0.9 * segar);
      o0 = vec4(acc, 1.0);
      o1 = vec4(utuh, padat, 0.5 + 0.07 * (sedang.b - 0.5) + 0.06 * (besar.b - 0.5) - 0.05 * kerak + 0.5 * segar + 0.18 * puncak * gugus - 0.12 * sela, max(b.x, sembul));
    }`, umumPetak);
  // Lereng halus medan ditambahkan sekali sesudah jejak, bukan di tiap ruas yang bertumpuk.
  const lintasSisa = buatLintas(/* glsl */`
    ${PARS_PETAK}
    in vec2 vUv; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
    void main() { o0 = vec4(lerengSisa(uWilayah.xy + vUv * uWilayah.zw), 0.0, 0.0); o1 = vec4(0.0); }`, umumPetak, {
    transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });

  // ---- Jejak lama digambar sebagai ruas berinstansi di atas lapis petak.
  const penyangga = new THREE.InstancedInterleavedBuffer(ruas.isi, ISI_RUAS);
  // 52 MB, sudah di GPU; larik kosong karena three membaca tipenya saat atribut baru dibuat.
  penyangga.onUpload(() => { penyangga.array = new Float32Array(0); ruas.isi = null; });
  const geoRuas = new THREE.InstancedBufferGeometry();
  geoRuas.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0]), 3));
  geoRuas.setIndex([0, 2, 1, 1, 2, 3]);
  geoRuas.setAttribute('aTitik', new THREE.InterleavedBufferAttribute(penyangga, 4, 0));
  geoRuas.setAttribute('aArah', new THREE.InterleavedBufferAttribute(penyangga, 4, 4));
  geoRuas.setAttribute('aSifat', new THREE.InterleavedBufferAttribute(penyangga, 2, 8));
  const bahanRuas = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: umumPetak,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */`
      precision highp float;
      in vec3 position; in vec4 aTitik, aArah; in vec2 aSifat;
      uniform vec4 uWilayah;
      out vec3 vLokal; out vec2 vDunia; flat out vec2 vSifat; out vec2 vKanan; out vec3 vLengkung;
      void main() {
        float t = position.x, a = mix(aArah.x, aArah.y, t);
        vec2 kanan = vec2(cos(a), sin(a));
        float tepi = position.y * (aSifat.y > 1.5 ? ${TEPI_RUAS[1].toFixed(1)} : ${TEPI_RUAS[0].toFixed(1)});
        vec2 p = mix(aTitik.xy, aTitik.zw, t) + kanan * tepi;
        // Ruas lurus dilengkungkan di fragmen (Hermite) memakai sudut arah kedua ujungnya.
        vec2 ch = aTitik.zw - aTitik.xy; float ac = atan(ch.x, -ch.y);
        vec2 da = aArah.xy - ac; da -= floor(da / 6.2831853 + 0.5) * 6.2831853;
        vLengkung = vec3(tan(clamp(da, -1.0, 1.0)), 0.0) * length(ch); vLengkung.z = t;
        vLokal = vec3(tepi, t, mix(aArah.z, aArah.w, t));
        vDunia = p; vSifat = aSifat; vKanan = kanan;
        gl_Position = vec4((p - uWilayah.xy) / uWilayah.zw * 2.0 - 1.0, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      precision highp float; precision highp int; precision highp sampler2D;
      ${PARS_PETAK}
      in vec3 vLokal; in vec2 vDunia; flat in vec2 vSifat; in vec2 vKanan; in vec3 vLengkung;
      layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
      // Penampang satu ski: alur dikikis, tanggul remah di sisi luar. w: lebar kikisan, l: sisi luar.
      vec2 penampang(float v, float w, float l, float dalam, float tepi) {
        float e = uTexel * 0.5, x = v * l;
        float alur = smoothstep(-w * 0.5 - 0.004 - e, -w * 0.5 + 0.004 + e, x) * (1.0 - smoothstep(w * 0.5 - 0.012 - e, w * 0.5 + 0.012 + e, x));
        float c = (x - w * 0.5 - 0.03) / (0.025 + e);
        float d = (x + w * 0.5 + 0.02) / (0.02 + e);
        // Texel kasar melebarkan alur sempit; kedalamannya diredam sebanding supaya volumenya tetap.
        return vec2(-dalam * alur * (w + 0.02) / (w + 0.02 + 2.0 * e) + (tepi * exp(-c * c) + tepi * 0.35 * exp(-d * d)) * 0.03 / (0.03 + e), max(alur, exp(-c * c) * 0.9));
      }
      vec2 profil(float v, float selip, float jenis) {
        float l = selip < 0.0 ? -1.0 : 1.0, s = abs(selip);
        // Mengiris: alur 3-5 cm sedalam 1-1,5 cm. Menyelip: sapuan lebar yang hanya 2-4 mm, remah tipis di sisi luar.
        if (jenis > 0.5) return penampang(v, 0.05 + s * 0.85, l, 0.012 - 0.008 * s, 0.006 + 0.005 * s);
        float w = 0.03 + s * s * 0.62, g = 0.14 + s * 0.10, dalam = mix(0.017, 0.005, sqrt(s));
        vec2 a = penampang(v - g, w, l, dalam, 0.005 + 0.005 * s), b = penampang(v + g, w, l, dalam, 0.004 + 0.004 * s);
        return vec2(a.x + b.x, max(a.y, b.y));
      }
      // Bubuk. b: puncak belokan 0..1, lebar, dalam, bibir. Lurus: dua alur sempit; di belokan menyatu, tepi dalamnya terpotong bersih, dasarnya naik ke bibir luar.
      vec2 palung(float x, vec4 b) {
        float e = uTexel * 0.6, a = -(0.13 + 0.12 * b.x) * b.y, z = (0.13 + 0.40 * b.x) * b.y;
        float dasar = smoothstep(a - 0.09 - e, a + e, x) * (1.0 - smoothstep(z - 0.06 - 0.12 * b.x * b.y, z + 0.06 + e, x));
        float c = (x - z - 0.05) / (0.07 + 0.06 * b.x + e), d = x / (0.05 + e);
        return vec2((-b.z * dasar * (1.0 - 0.45 * (1.0 - b.x) * exp(-d * d)) + b.w * exp(-c * c)) * 0.45 / (0.45 + e), max(dasar, exp(-c * c)));
      }
      void main() {
        if (vSifat.y > 1.5) {
          vec4 dasar = texture(uDasar1, vDunia / ${SISI.toFixed(1)} + 0.5);
          float t = vLengkung.z, ti = 1.0 - t, l = vLokal.z < 0.0 ? -1.0 : 1.0;
          float n1 = texture(skiDerau, vDunia / 6.1 + vSifat.x * 0.13).b, n2 = texture(skiDerau, vDunia.yx / 1.9 + vSifat.x * 0.29).b, n3 = texture(skiDerau, vDunia / 0.83).b;
          float x = (vLokal.x - t * ti * (ti * vLengkung.x - t * vLengkung.y)) * l + (n2 - 0.5) * 0.12 + (n3 - 0.5) * 0.05;
          float umur = fract(vSifat.x * 0.618034), k = smoothstep(0.03, 0.22, abs(vLokal.z));
          // Di antara belokan ski terangkat ke permukaan: alurnya meruncing dan kadang habis.
          float tekan = mix(smoothstep(0.32, 0.50, n1), 1.0, smoothstep(0.1, 0.6, k)) * (0.75 + 0.25 * umur);
          vec4 b = vec4(k, 0.7 + 1.2 * (n1 - 0.3), (0.10 + 0.10 * k) * tekan, (0.012 + 0.075 * k * smoothstep(0.35, 0.65, n2)) * tekan);
          vec2 h = palung(x, b);
          float e = 0.008 + uTexel * 0.5, lereng = (palung(x + e, b).x - palung(x - e, b).x) / (2.0 * e) * l;
          // Salju yang terlempar: lebat di bibir luar, menipis sampai lebih dari semeter, menumpuk di satu ruas dan habis di ruas lain.
          float luar = x - (0.13 + 0.40 * k) * b.y, tumpuk = smoothstep(0.40, 0.60, n1 * 0.55 + n2 * 0.45);
          float tebar = tekan * (luar > 0.0 ? k * exp(-luar / 0.65) : 0.55 * k * exp(luar / 0.16)) * (0.25 + 0.95 * tumpuk) + 0.10 * h.y * tekan;
          float alfa = max(h.y, smoothstep(0.03, 0.16, tebar)) * min(1.0, tekan * 2.0) * (1.0 - dasar.x) * (1.0 - smoothstep(0.45, 0.75, dasar.y)) * min(1.0, 0.9 / (0.45 + uTexel)) * (1.0 - smoothstep(1.5, 1.85, abs(vLokal.x)));
          if (alfa < 0.004) discard;
          vec3 acc = vec3(vKanan * lereng, h.x * 0.15);
          vec2 q = vDunia + (vec2(n2, n3) - 0.5) * 0.5; // kisi bongkah dibengkokkan supaya jaraknya tak teratur
          tambahDerau(acc, vDunia, 2.9, 0.12 * tebar, vec2(0.8, -0.6));
          tambahDerau(acc, vDunia, 1.3, 0.085 * tebar, vec2(0.96, 0.28));
          tambahDerau(acc, vDunia, 0.47, 0.022 * tebar, vec2(-0.6, 0.8));
          tambahGumpal(acc, q, 2.3, 0.060, vec2(0.28, 0.96), 0.93 - 0.90 * tebar);
          tambahGumpal(acc, q, 1.07, 0.034, vec2(0.6, 0.8), 0.86 - 1.10 * tebar);
          // Dasar bergurat searah jejak dan bertumpuk melintang di puncak belokan.
          float palungnya = clamp(-h.x / 0.05, 0.0, 1.0);
          acc.xy += vKanan * texture(skiDerau, vec2(x * 1.7, vSifat.x * 0.11 + dot(vDunia, vec2(0.05, 0.04)))).r * 0.035 * palungnya;
          tambahDerau(acc, vDunia, 1.1, 0.016 * palungnya * k, vec2(0.8, 0.6));
          o0 = vec4(acc, alfa);
          o1 = vec4(0.0, 0.15 + 0.12 * palungnya, 0.5 + 0.05 * smoothstep(0.0, 0.02, h.x), alfa);
          return;
        }
        float v = vLokal.x, e = 0.008 + uTexel * 0.5;
        // Goyangan kecil supaya tepi jejak tidak mulus seperti penggaris.
        float sobek = texture(skiDerau, vDunia / 2.7 + vSifat.x * 0.13).b - 0.5;
        float t = vLengkung.z, ti = 1.0 - t;
        v += sobek * 0.08 - t * ti * (ti * vLengkung.x - t * vLengkung.y);
        // Tiap orang meninggalkan bekas yang lain: sebagian alur dalam dan lebar bertanggul, kebanyakan goresan dangkal.
        float berat = smoothstep(0.62, 1.0, fract(vSifat.x * 0.7548777)), lebar = 1.0 + 0.8 * berat * (1.0 - smoothstep(0.15, 0.5, abs(vLokal.z))), tebal = 0.7 + 1.1 * berat;
        vec2 h = profil(v / lebar, vLokal.z, vSifat.y);
        // Salju terkikis terlempar ke sisi luar belokan: remahnya rapat dan membulat di tanggul, habis dalam setengah meter.
        float selipnya = min(1.0, abs(vLokal.z)), luar = v * (vLokal.z < 0.0 ? -1.0 : 1.0) - lebar * (0.16 + 0.2 * selipnya);
        float tebar = smoothstep(0.1, 0.5, selipnya) * (0.35 + 0.65 * berat) * (luar > 0.0 ? exp(-luar / 0.42) : exp(luar / 0.10)) * (1.0 - smoothstep(0.85, 1.05, abs(vLokal.x)));
        if (max(h.y, tebar) < 0.04) discard; // sebagian besar ruas kosong: jangan sampai membaca tekstur lain
        vec2 acak = vec2(texture(skiDerau, vDunia / 1.9 + vSifat.x * 0.29).b, sobek + 0.5);
        h.x *= tebal;
        tebar *= smoothstep(0.40, 0.66, acak.x * 0.6 + sobek * 0.5 + 0.22);
        if (max(h.y, tebar) < 0.04) discard;
        float lereng = tebal * (profil((v + e) / lebar, vLokal.z, vSifat.y).x - profil((v - e) / lebar, vLokal.z, vSifat.y).x) / (2.0 * e);
        vec4 b = texture(uDasar1, vDunia / ${SISI.toFixed(1)} + 0.5);
        float pudar = texture(skiDerau, vDunia / 41.0 + vSifat.x * 0.37).b;
        float s = min(1.0, abs(vLokal.z));
        // Di jalur giling tiap jejak punya umur: yang lama tinggal samar, dan semuanya memudar perlahan sepanjang puluhan meter, tak pernah terpotong.
        float umur = fract(vSifat.x * 0.618034), sisaJejak = (0.05 + 0.75 * umur * umur * umur) * smoothstep(0.18, 0.44, pudar);
        float ladang = 0.0;
        if (b.x < 0.9 && b.y < 0.5) { vec4 c, d; medanBahan(vDunia, c, d); ladang = smoothstep(0.38, 0.6, c.z); } // ladang gundukan juga penuh bekas ski, kebanyakan membelok
        float alfa = max(h.y, smoothstep(0.04, 0.2, tebar)) * max(b.x, ladang) * mix(sisaJejak, 1.0, 0.8 * ladang) * (1.0 - 0.35 * s);
        // Bekas orang menumpuk di petak yang ramai dan nyaris hilang di petak yang sudah tergerus.
        alfa *= mix(0.15, 1.0, smoothstep(0.43, 0.60, texture(skiDerau, vDunia / 19.0 + 0.27).b * 0.65 + texture(skiDerau, vDunia.yx / 6.7).b * 0.35)); // derau yang sama dengan tergores di petak; ambangnya tak ikut turun di jalur ramai, jadi di sana sebagian selanya licin tanpa rusuk maupun bekas
        // Di lapis kasar jejak lebih sempit dari satu texel: tutupannya sebanding lebarnya.
        alfa *= min(1.0, 0.9 / (0.45 + uTexel));
        // Ski ditekan di puncak belokan dan rata di peralihannya: di antaranya bekasnya lebih samar, tetapi tetap menerus menyeberangi jalur.
        alfa *= mix(0.75, 1.0, smoothstep(0.25, 0.85, abs(vLokal.z) / max(0.02, fract(vSifat.y) * 2.5)));
        if (alfa < 0.004) discard;
        // Dasar sapuan yang lebar rata dan seterang salju sekitarnya; yang gelap hanya beberapa sentimeter di tepinya.
        float tengah = h.x > -0.0005 ? 0.0 : smoothstep(0.0005, 0.003, -max(profil((v + 0.06) / lebar, vLokal.z, vSifat.y).x, profil((v - 0.06) / lebar, vLokal.z, vSifat.y).x));
        vec3 acc = vec3(vKanan * lereng, 0.5 * h.x * (1.0 - 0.85 * tengah));
        float tanggul = smoothstep(0.0, 0.008, h.x);
        float remah = max(0.7 * tanggul, tebar);
        if (remah > 0.02) {
          tambahDerau(acc, vDunia, 0.83, 0.040 * remah, vec2(0.96, 0.28));
          tambahDerau(acc, vDunia, 0.37, 0.012 * remah, vec2(0.6, 0.8));
          tambahBongkah(acc, vDunia + (acak - 0.5) * 0.7, 0.83, 0.008 * remah, vec2(0.28, 0.96)); // kisinya dibengkokkan supaya tak berjajar seperti manik
        }
        // Guratan ski dan serpih salju terang, keduanya memanjang searah jejak; satu ruas = satu petak derau, jadi sambungannya menerus, dan sobek menggesernya supaya tak berulang.
        vec3 serat = texture(skiDerau, vec2(v * 4.3 + vSifat.x * 0.11 + sobek * 0.7, t)).rgb; float gurat = serat.r;
        float serpih = smoothstep(0.52, 0.66, serat.b) * smoothstep(0.08, 0.5, max(remah, 0.6 * h.y));
        alfa = min(1.0, alfa * (1.0 + 0.5 * serpih)); acc.z += 0.003 * serpih;
        acc.xy += vKanan * gurat * 0.02 * s * (1.0 - tanggul) * (1.0 - 0.5 * tengah);
        // Bidang yang tersapu lebar hampir seterang saljunya dan bergurat; hanya garis tepi yang tipis tampak gelap.
        float sapu = smoothstep(0.1, 0.4, s);
        o0 = vec4(acc, alfa);
        o1 = vec4(0.0, mix(mix(0.55 - 0.1 * sapu, 0.42, tengah), 0.12, tanggul), mix(mix(0.42 * sapu, 0.5, tengah) + 0.22 * sapu * gurat * (1.0 - 0.6 * tengah), 0.8, tanggul), alfa); o1.yz = mix(o1.yz, vec2(0.05, 1.0), 0.7 * serpih); // alur searah matahari tak berbayang; ia terbaca dari salju padatnya yang lebih gelap dan tanggulnya yang putih
      }`,
  });
  const jalaRuas = new THREE.Mesh(geoRuas, bahanRuas);
  jalaRuas.frustumCulled = false;
  const adeganRuas = new THREE.Scene();
  adeganRuas.matrixWorldAutoUpdate = false;
  adeganRuas.add(jalaRuas);

  const lintasMip = buatLintas(/* glsl */`
    precision highp sampler2DArray;
    layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
    uniform sampler2DArray uK0, uK1; uniform float uLapis; uniform int uDari;
    vec4 kotak(sampler2DArray t) {
      ivec3 i = ivec3(ivec2(gl_FragCoord.xy) * 2, int(uLapis));
      return (texelFetch(t, i, uDari) + texelFetch(t, i + ivec3(1, 0, 0), uDari) + texelFetch(t, i + ivec3(0, 1, 0), uDari) + texelFetch(t, i + ivec3(1, 1, 0), uDari)) * 0.25;
    }
    void main() { o0 = kotak(uK0); o1 = kotak(uK1); }`,
  { uK0: { value: klip.textures[0] }, uK1: { value: klip.textures[1] }, uLapis: { value: 0 }, uDari: { value: 0 } });
  const MIP = 3;

  // Mip digambar ke target sementara lalu disalin: tingkat yang sedang dibaca tidak boleh sekaligus jadi lampiran.
  const petakMip = new THREE.WebGLRenderTarget(n / 2, n / 2, { count: 2, depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  petakMip.textures[1].type = THREE.UnsignedByteType;

  function siapkanMip() {
    // Batasi rantai mip; tingkat di atas MIP tidak pernah diisi.
    const gl = renderer.getContext();
    renderer.initRenderTarget(klip);
    for (const t of klip.textures) {
      renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t).__webglTexture);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, MIP);
    }
    renderer.state.unbindTexture();
  }
  function buatMip(lapis, x, z, w, h) {
    const gl = renderer.getContext();
    for (let m = 1; m <= MIP; m++) {
      const [mx, mz, mw, mh] = [x >> m, z >> m, Math.max(1, w >> m), Math.max(1, h >> m)];
      lintasMip.uniforms.uLapis.value = lapis;
      lintasMip.uniforms.uDari.value = m - 1;
      petakMip.viewport.set(mx, mz, mw, mh);
      gambarLintas(renderer, lintasMip, petakMip);
      klip.textures.forEach((t, i) => {
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
        renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t).__webglTexture);
        gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, m, mx, mz, lapis, mx, mz, mw, mh);
      });
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      renderer.state.unbindTexture();
    }
  }

  const mod = (a, b) => ((a % b) + b) % b;
  // Menggambar persegi dunia [ix, ix+w) x [iz, iz+h) dalam satuan texel lapis; persegi sudah tidak melewati batas torus.
  function gambarKotak(lapis, ix, iz, w, h) {
    const t = texel[lapis];
    uTexel.value = t;
    uWilayah.value.set(ix * t, iz * t, w * t, h * t);
    klip.viewport.set(mod(ix, n), mod(iz, n), w, h);
    renderer.setRenderTarget(klip, lapis);
    renderer.render(lintasPetak.adegan, kameraLintas);
    const [x0, x1] = ubinRuas(ruas, ix * t, (ix + w) * t);
    const [z0, z1] = ubinRuas(ruas, iz * t, (iz + h) * t);
    for (let z = z0; z <= z1 && x0 <= x1; z++) {
      const dari = ruas.awal[z * ruas.lebarUbin + x0];
      const sampai = ruas.awal[z * ruas.lebarUbin + x1 + 1];
      if (sampai <= dari) continue;
      // WebGL2 tak punya baseInstance: atribut baru dengan awal tergeser (VAO three mengenali perubahan lewat objeknya).
      geoRuas.setAttribute('aTitik', new THREE.InterleavedBufferAttribute(penyangga, 4, dari * ISI_RUAS));
      geoRuas.setAttribute('aArah', new THREE.InterleavedBufferAttribute(penyangga, 4, dari * ISI_RUAS + 4));
      geoRuas.setAttribute('aSifat', new THREE.InterleavedBufferAttribute(penyangga, 2, dari * ISI_RUAS + 8));
      geoRuas.instanceCount = sampai - dari;
      renderer.render(adeganRuas, kameraLintas);
    }
    renderer.render(lintasSisa.adegan, kameraLintas);
    buatMip(lapis, mod(ix, n), mod(iz, n), w, h);
  }
  function gambarTorus(lapis, ix, iz, w, h) {
    for (let x = ix; x < ix + w;) {
      const lx = Math.min(ix + w - x, n - mod(x, n));
      for (let z = iz; z < iz + h;) {
        const lz = Math.min(iz + h - z, n - mod(z, n));
        gambarKotak(lapis, x, z, lx, lz);
        z += lz;
      }
      x += lx;
    }
  }
  const KISI = n / 32;
  // Satu lapis per frame, yang paling tertinggal lebih dulu, supaya biayanya rata; lapis yang belum terisi tidak menunggu.
  function perbaruiKlip(kamera) {
    let terburuk = -1;
    let tertinggal = 0;
    for (let l = 0; l < LAPIS; l++) {
      const t = texel[l];
      const cx = Math.round(kamera.position.x / t / KISI) * KISI - n / 2;
      const cz = Math.round(kamera.position.z / t / KISI) * KISI - n / 2;
      const lama = asalKlip[l];
      const jauh = lama ? Math.max(Math.abs(cx - lama[0]), Math.abs(cz - lama[1])) : Infinity;
      if (jauh > n / 4) geser(l, cx, cz);
      else if (jauh > 0 && jauh >= tertinggal) { terburuk = l; tertinggal = jauh; }
    }
    if (terburuk < 0) return;
    const t = texel[terburuk];
    geser(terburuk, Math.round(kamera.position.x / t / KISI) * KISI - n / 2, Math.round(kamera.position.z / t / KISI) * KISI - n / 2);
  }
  function geser(l, cx, cz) {
    const lama = asalKlip[l];
    denganTarget(renderer, () => {
      const dx = lama ? cx - lama[0] : n;
      const dz = lama ? cz - lama[1] : n;
      if (Math.abs(dx) >= n || Math.abs(dz) >= n) { gambarTorus(l, cx, cz, n, n); return; }
      if (dx) gambarTorus(l, dx > 0 ? lama[0] + n : cx, cz, Math.abs(dx), n);
      if (dz) {
        const xa = dx > 0 ? cx : cx + Math.max(0, -dx);
        gambarTorus(l, xa, dz > 0 ? lama[1] + n : cz, n - Math.abs(dx), Math.abs(dz));
      }
    });
    asalKlip[l] = [cx, cz];
    pusatKlip[l].set((cx + n / 2) * texel[l], (cz + n / 2) * texel[l], 1 / (n * texel[l]), 0);
  }

  // ---- Jala CDLOD: satu kisi petak diinstansi; pusat, ukuran, dan jangkauan peralihan per instansi.
  const q = mutu.kisiPetak;
  const geo = new THREE.BufferGeometry();
  {
    const pos = new Float32Array((q + 1) * (q + 1) * 3);
    for (let j = 0, k = 0; j <= q; j++) for (let i = 0; i <= q; i++, k += 3) { pos[k] = i; pos[k + 2] = j; }
    const idx = [];
    for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) {
      const a = j * (q + 1) + i;
      const b = a + 1;
      const c = a + q + 1;
      const d = c + 1;
      // Diagonal berselang-seling supaya punggungan tidak condong ke satu arah.
      if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
  }
  const MAKS_PETAK = 1024;
  // Petak dikelompokkan menurut jarak terdekatnya; shader kelas jauh tidak memuat rincian yang di sana lebih kecil dari piksel.
  // Batas dalam meter (jarak Chebyshev) sekaligus di luar jangkauan lapis klipmap yang dilewati kelas itu.
  const BATAS_KELAS = [Math.max(11, 0.46 * n * texel[0] + 1.5), Math.max(24, 0.46 * n * texel[1] + 1.5), Math.max(60, 0.46 * n * texel[2] + 3.5)];
  const kelas = [0, 1, 2, 3].map(() => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', geo.getAttribute('position'));
    g.setIndex(geo.index);
    const atribut = new THREE.InstancedBufferAttribute(new Float32Array(MAKS_PETAK * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPetak', atribut);
    return { geo: g, atribut, banyak: 0 };
  });

  const ukuranTerkecil = q * 0.125;
  const TINGKAT = Math.round(Math.log2(SISI / ukuranTerkecil));
  // Tingkat terdekat dipendekkan: di sudut rendah segitiganya hanya setinggi 1-2 piksel dan tiap piksel dihitung berkali-kali.
  // Batas bawah tiap tingkat menjamin titik di tepi tingkat sebelumnya belum mulai beralih (mulai 0,88 jangkauan), jadi jalanya tidak retak.
  const jangkau = [];
  for (let l = 0, f = 0.62 * mutu.jarakPetak; l <= TINGKAT; l++) {
    jangkau.push(ukuranTerkecil * 2 ** l * 3.0 * f);
    f = Math.max((3.0 * f + Math.SQRT2) / 5.28, l >= 4 ? mutu.jarakPetak : 0);
  }

  // Batas tinggi per sel 32 m dan piramidanya, untuk pemangkasan.
  const nb = SISI / 32;
  const piramida = [];
  {
    let min = new Float32Array(nb * nb).fill(Infinity);
    let maks = new Float32Array(nb * nb).fill(-Infinity);
    for (let j = 0; j < nb * 4; j++) for (let i = 0; i < nb * 4; i++) {
      const h = medan.tinggi((i + 0.5) * 8 - SISI / 2, (j + 0.5) * 8 - SISI / 2);
      const o = (j >> 2) * nb + (i >> 2);
      if (h < min[o]) min[o] = h;
      if (h > maks[o]) maks[o] = h;
    }
    for (let o = 0; o < nb * nb; o++) { min[o] -= 8; maks[o] += 8; }
    piramida.push([min, maks, nb]);
    for (let s = nb / 2; s >= 1; s /= 2) {
      const [a, b, p] = piramida.at(-1);
      min = new Float32Array(s * s);
      maks = new Float32Array(s * s);
      for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
        const o = j * 2 * p + i * 2;
        min[j * s + i] = Math.min(a[o], a[o + 1], a[o + p], a[o + p + 1]);
        maks[j * s + i] = Math.max(b[o], b[o + 1], b[o + p], b[o + p + 1]);
      }
      piramida.push([min, maks, s]);
    }
  }

  const pj = jejak ?? { tekstur: null, pusat: new THREE.Vector2(), ukuran: 1 };
  const uniforms = {
    ...glsl.uniforms,
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
    uKisi: { value: q },
    uMata: { value: new THREE.Vector3() },
    uDasar0, uDasar1, uMelintang,
    uK0: { value: klip.textures[0] },
    uK1: { value: klip.textures[1] },
    uPusatKlip: { value: pusatKlip },
    uJejak: { value: pj.tekstur ?? uniformBersama.skiDerau.value },
    uJejakP: { value: new THREE.Vector4(0, 0, 1, 0) }, // pusat xz, 1/ukuran, aktif
    uJejakTexel: { value: 1 / 4096 },
    uBatuWarna: { value: uniformBersama.skiDerau.value },
    uBatuData: { value: uniformBersama.skiDerau.value },
  };
  const bahanKelas = kelas.map((_, k) => sisipShader(new THREE.ShaderMaterial({
    name: 'medan',
    lights: true,
    fog: false,
    uniforms,
    defines: { KILAU: mutu.kilau ? 1 : 0, KELAS: k },
    vertexShader: /* glsl */`
      attribute vec4 aPetak;
      uniform float uKisi; uniform vec3 uMata;
      uniform sampler2D uJejak, uDasar0; uniform vec4 uJejakP;
      varying vec3 vPos, vKali, vTambah, vPantul; varying vec2 vAwan;
      #include <ski_pars>
      ${glsl.kode}
      void main() {
        // aPetak.w: jangkauan tingkat; negatif = seperempat petak induk, jadi kisinya mengikuti kisi induk.
        vec2 g = position.xz; float sel = aPetak.z / uKisi, r0 = abs(aPetak.w);
        if (aPetak.w < 0.0) { g = floor(g * 0.5); sel *= 2.0; }
        vec2 p = aPetak.xy + g * sel;
        float h = medanTinggi(p);
        float d = length(vec3(p.x - uMata.x, uMata.y, p.y - uMata.z)); // sama dengan jarak yang memilih petaknya
        float m = clamp((d - r0 * 0.88) / (r0 * 0.1), 0.0, 1.0);
        if (m > 0.0) {
          vec2 ganjil = fract(g * 0.5) * 2.0;
          if (ganjil.x + ganjil.y > 0.5) { p -= ganjil * m * sel; h = medanTinggi(p); }
        }
        if (uJejakP.w > 0.5) {
          vec2 r = abs(p - uJejakP.xy) * uJejakP.z;
          float dekat = (1.0 - smoothstep(9.0, 16.0, d)) * step(max(r.x, r.y), 0.48);
          if (dekat > 0.0) { vec4 j = textureLod(uJejak, p * uJejakP.z, 1.0); h += (j.g - j.r) * dekat; }
        }
        vPos = vec3(p.x, h, p.y);
        // Yang berubah lambat dihitung per titik jala (sejarak +-10 piksel): udara, kabut, bayangan awan, pantulan langit yang sangat buram.
        skiUdaraKabut(vPos, vKali, vTambah);
        vAwan = vec2(skiBayangAwan(vPos), skiTembus(vPos));
        vec2 ld = textureLod(uDasar0, p / ${SISI.toFixed(1)} + 0.5, 0.0).xy;
        vPantul = skiPantulan(reflect(normalize(vPos - cameraPosition), normalize(vec3(-ld.x, 1.0, -ld.y))), 0.7);
        gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
      }`,
    fragmentShader: fragmenMedan(),
  })));
  const tekstur = Promise.all(['warna', 'data'].map(async (jenis) => {
    const t = await muatKtx2(renderer, new URL(`../../aset/tekstur/batu_tebing_${jenis}.ktx2`, import.meta.url).href);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    t.needsUpdate = true;
    uniforms[jenis === 'warna' ? 'uBatuWarna' : 'uBatuData'].value = t;
  }));
  const jala = new THREE.Group();
  jala.name = 'medan';
  kelas.forEach((l, k) => {
    const m = new THREE.Mesh(l.geo, bahanKelas[k]);
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.name = `medan${k}`;
    m.renderOrder = 5 + k * 0.1; // sesudah benda buram dekat supaya piksel tertutup tidak dihitung
    jala.add(m);
  });
  scene.add(jala);

  let dasarTerisi = false;
  function isiDasar() {
    if (dasarTerisi) return;
    dasarTerisi = true;
    denganTarget(renderer, () => gambarLintas(renderer, lintasDasar, dasar));
  }
  const siap = Promise.all([tekstur, susunLintas(renderer, lintasDasar.adegan, lintasPetak.adegan, adeganRuas, lintasSisa.adegan, lintasMip.adegan).then(isiDasar)]);
  siapkanMip();

  const frustum = new THREE.Frustum();
  const matriks = new THREE.Matrix4();
  const kotak = new THREE.Box3();
  let banyakPetak = 0;
  function pilih(tk, ix, iz, mata, wajib) {
    const s = ukuranTerkecil * 2 ** tk;
    const x = ix * s - SISI / 2;
    const z = iz * s - SISI / 2;
    const pt = Math.max(0, Math.round(Math.log2(s / 32)));
    const [min, maks, np] = piramida[Math.min(pt, piramida.length - 1)];
    const f = np / SISI;
    const o = Math.floor((z + SISI / 2) * f) * np + Math.floor((x + SISI / 2) * f);
    kotak.min.set(x, min[o], z);
    kotak.max.set(x + s, maks[o], z + s);
    const d = Math.hypot(Math.max(x - mata.x, 0, mata.x - x - s), mata.y, Math.max(z - mata.z, 0, mata.z - z - s));
    if (!wajib && d > jangkau[tk]) return false;
    if (!frustum.intersectsBox(kotak)) return true;
    if (tk > 0 && d <= jangkau[tk - 1]) {
      for (let k = 0; k < 4; k++) {
        const cx = ix * 2 + (k & 1);
        const cz = iz * 2 + (k >> 1);
        if (!pilih(tk - 1, cx, cz, mata, false)) tambah(cx * s / 2 - SISI / 2, cz * s / 2 - SISI / 2, s / 2, jangkau[tk], true);
      }
      return true;
    }
    tambah(x, z, s, jangkau[tk], false);
    return true;
  }
  const terpilih = [];
  function tambah(x, z, s, r, anak) {
    if (terpilih.length >= MAKS_PETAK) return;
    const m = uniforms.uMata.value;
    const dx = Math.max(x - m.x, 0, m.x - x - s), dz = Math.max(z - m.z, 0, m.z - z - s);
    terpilih.push([x, z, s, anak ? -r : r, Math.hypot(x + s / 2 - m.x, z + s / 2 - m.z) - s * 0.7, Math.max(dx, dz)]);
  }

  return {
    objek: jala,
    siap, // tekstur batu termuat dan shader lintasan tersusun; tanpa ditunggu pun gambar tetap benar, hanya tersendat
    klip,
    dasar,
    ruas,
    texel,
    get segitiga() { return banyakPetak * q * q * 2; },
    perbarui(kamera) {
      kamera.updateMatrixWorld();
      const mata = uniforms.uMata.value.setFromMatrixPosition(kamera.matrixWorld);
      mata.y = Math.max(0, mata.y - medan.tinggi(mata.x, mata.z)); // tinggi di atas tanah
      frustum.setFromProjectionMatrix(matriks.multiplyMatrices(kamera.projectionMatrix, kamera.matrixWorldInverse));
      terpilih.length = 0;
      pilih(TINGKAT, 0, 0, mata, true);
      // Dari dekat ke jauh, supaya lereng di balik punggungan gugur di uji kedalaman.
      terpilih.sort((a, b) => a[4] - b[4]);
      banyakPetak = terpilih.length;
      for (const l of kelas) l.banyak = 0;
      for (const [x, z, s, r, , d] of terpilih) {
        const l = kelas[BATAS_KELAS.filter((b) => d >= b).length];
        l.atribut.setXYZW(l.banyak++, x, z, s, r);
      }
      for (const l of kelas) {
        l.geo.instanceCount = l.banyak;
        l.atribut.clearUpdateRanges();
        l.atribut.addUpdateRange(0, l.banyak * 4);
        l.atribut.needsUpdate = l.banyak > 0;
      }
      isiDasar();
      perbaruiKlip(kamera);
      if (jejak?.tekstur) {
        uniforms.uJejak.value = jejak.tekstur;
        uniforms.uJejakP.value.set(jejak.pusat.x, jejak.pusat.y, 1 / jejak.ukuran, 1);
        uniforms.uJejakTexel.value = 1 / (jejak.tekstur.image?.width || 4096);
      }
    },
    buang() {
      scene.remove(jala);
      for (const b of [geo, ...kelas.map((l) => l.geo), ...bahanKelas, geoRuas, bahanRuas, klip, petakMip, dasar, melintang, lintasPetak.material, lintasSisa.material, lintasMip.material, lintasDasar.material]) b.dispose();
    },
  };
}

function fragmenMedan() {
  return /* glsl */`
    #include <common>
    #include <lights_pars_begin>
    #define SKI_TAPAK
    #include <shadowmap_pars_fragment>
    precision highp sampler2DArray;
    uniform sampler2D uDasar0, uDasar1, uMelintang, uJejak;
    uniform sampler2DArray uK0, uK1;
    uniform vec4 uPusatKlip[${LAPIS}];
    uniform vec4 uJejakP; uniform float uJejakTexel;
    uniform vec4 skiKontakA[24], skiKontakB[24], skiKontakG[4];
    uniform sampler2D uBatuWarna, uBatuData;
    varying vec3 vPos, vKali, vTambah, vPantul; varying vec2 vAwan;
    ${DASAR_HALUS}
    float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    // Remah lepas: satu bola bertengger per sel, dipotong garis dari titik salju ini searah d (ke mata, atau ke matahari untuk bayangannya).
    // Hasil: tutupan 0..1; n: arah muka bola yang kena.
    float remahBola(vec2 p, vec3 d, vec2 miring, float sel, float peluang, float piksel, out vec3 n) {
      float tegak = max(d.y - dot(d.xz, miring), 0.12);
      vec2 q = p + d.xz / tegak * sel * 0.05, c = vec2(0.8 * q.x - 0.6 * q.y, 0.6 * q.x + 0.8 * q.y) / sel, ic = floor(c);
      float a = hash13(vec3(ic, sel * 97.0)); n = vec3(0.0, 1.0, 0.0); piksel = max(piksel, 1e-4);
      if (a >= peluang) return 0.0;
      a = 1.0 - a / peluang; float r = sel * (0.035 + 0.05 * a * a * a);
      c = (ic + 0.5 + (vec2(hash13(vec3(ic.yx, 3.7)), hash13(vec3(ic, 9.1))) - 0.5) * (1.0 - 6.0 * r / sel)) * sel;
      c = vec2(0.8 * c.x + 0.6 * c.y, -0.6 * c.x + 0.8 * c.y) - p;
      vec3 o = vec3(c.x, dot(c, miring) + 0.6 * r, c.y);
      float t = dot(o, d), jauh = length(o - d * t) * (0.7 + 0.6 * textureLod(skiDerau, q / (r * 9.0), 2.0).b), s = sqrt(max(r * r - jauh * jauh, 0.0));
      n = normalize(d * (t + s) - o);
      return (1.0 - smoothstep(r - 0.5 * piksel, r + 0.5 * piksel, jauh)) * min(1.0, 2.0 * r / piksel) * step(0.0, t + s);
    }

    void main() {
      vec3 P = vPos;
      vec3 V = cameraPosition - P;
      float jarak = length(V); V /= jarak;
      vec3 tapakX = dFdx(P), tapakY = dFdy(P); vec2 dx = tapakX.xz, dy = tapakY.xz;
      vec2 uvD = P.xz / ${SISI.toFixed(1)} + 0.5;
      vec4 d0 = texture(uDasar0, uvD), d1 = texture(uDasar1, uvD);

      // Lapis klipmap terhalus yang mencakup titik ini, dicampur ke lapis berikutnya di tepi.
      vec4 k0 = vec4(0.0), k1 = vec4(d1.x * 0.3, d1.x * 0.45, 0.5, d1.y);
      float sisa = 1.0, dekat = 0.0;
      const int LAPIS_AWAL = KELAS;
      vec4 s0 = vec4(0.0), s1 = vec4(0.0);
      // Di kaki kamera satu texel klipmap selebar beberapa piksel: pembacaannya digoyang derau halus supaya bongkah pecah, bukan gumpalan melar.
      vec2 Pk = P.xz;
      #if KELAS == 0
      if (jarak < 7.0) Pk += (vec2(texture(skiDerau, P.xz / 0.37).b, texture(skiDerau, P.zx / 0.41 + 0.3).b) - 0.5) * 0.034 * (1.0 - smoothstep(3.0, 7.0, jarak));
      #endif
      for (int i = LAPIS_AWAL; i < ${LAPIS}; i++) {
        vec2 q = (P.xz - uPusatKlip[i].xy) * uPusatKlip[i].z;
        float w = (1.0 - smoothstep(0.38, 0.46, max(abs(q.x), abs(q.y)))) * sisa;
        vec3 uv = vec3(Pk * uPusatKlip[i].z, float(i));
        if (w > 0.0) {
          s0 += w * texture(uK0, uv);
          s1 += w * texture(uK1, uv);
          sisa -= w;
          if (i == 0) dekat = w;
        }
        if (sisa < 0.004) break;
      }
      k0 = s0 + k0 * sisa; k1 = s1 + k1 * sisa;
      vec3 halus = k0.xyz;
      float garis = k1.x, padat = k1.y, warna = k1.z, batu = k1.w;
      // Matahari rendah melipatgandakan bayangan riak; di jalur ia paling dilunakkan supaya tidak jadi arsiran.
      halus.xy *= mix(min(1.0, 0.45 + 1.5 * skiArahMatahari.y), min(1.0, 0.12 + 1.5 * skiArahMatahari.y), d1.x);
      // Menatap ke arah matahari, tiap gumpalan dan bekas ski tampak dari sisi teduhnya.
      float lawan = d1.x * smoothstep(0.6, 0.95, dot(-V.xz, skiArahMatahari.xz) / (length(V.xz) * length(skiArahMatahari.xz) + 1e-4));
      halus *= 1.0 + 0.3 * lawan;
      vec2 lereng = d0.xy + halus.xy;

      float mendung = 1.0 - smoothstep(0.4, 3.0, skiWarnaMatahari.g);
      float butir = 0.0;
      float piksel = max(length(dx), length(dy)), rapat = min(length(dx), length(dy));
      #if KELAS == 0
      // Butir salju terdekat; klipmap berhenti di 3 cm.
      if (jarak < 11.0) {
        float g = (1.0 - smoothstep(6.0, 11.0, jarak));
        vec3 acc = vec3(0.0);
        tambahDerau(acc, P.xz, 0.83, 0.0016 * g, vec2(0.6, 0.8));
        float remah = 1.0 - smoothstep(0.15, 0.55, padat), luas = mix(0.35, 1.0, d1.x) * g * abs(2.0 * mendung - 1.0);
        // Di matahari butir jarang berbayang tajam terbaca lubang kecil; di cahaya rata hanya remah yang mengelompok yang tampak.
        if (mendung < 0.5) { if (remah > 0.02) tambahBongkah(acc, P.xz, 0.47, 0.005 * remah * luas, vec2(0.8, -0.6)); }
        else {
          float k = smoothstep(-0.10, 0.12, acc.z / 0.0016 / max(g, 0.01)); // remah mengelompok sejengkal-dua jengkal, di antaranya licin
          tambahGumpal(acc, P.xz, 0.48, (0.0041 + 0.0022 * remah) * (1.0 - 0.5 * garis) * (1.0 + 60.0 * rapat) * min(1.0, 0.45 + 0.95 * skiArahMatahari.y) * luas, vec2(0.8, -0.6), mix(0.75, 0.2, k));
        }
        lereng += acc.xy; halus.z += acc.z; butir = dot(acc.xy, vec2(0.6, 0.8));
      }
      #endif
      #if KELAS < 3
      // Corduroy: rusuk 3,6 cm mengikuti jarak melintang jalur.
      if (garis > 0.02 && jarak < 60.0) {
        float u = texture(uMelintang, uvD).r;
        vec2 gu = vec2(dFdx(u), dFdy(u));
        float langkah = (abs(gu.x) + abs(gu.y)) / 0.036;
        float w = garis * (1.0 - skiSaljuBaru) * (1.0 - smoothstep(0.04, 0.45, langkah)) * step(abs(u), 400.0) * mix(0.35, 1.0, (1.0 - smoothstep(8.0, 26.0, jarak)));
        if (w > 0.0) {
          float e = 1.0;
          vec2 nu = vec2(texture(uMelintang, uvD + vec2(e / 2048.0, 0)).r - u, texture(uMelintang, uvD + vec2(0, e / 2048.0)).r - u) * 0.5;
          float p = length(nu);
          w *= 1.0 - smoothstep(0.04, 0.12, abs(p - 1.0));
          if (w > 0.0) {
            float f = u / 0.036 * 6.2831853;
            lereng += nu / p * (cos(f) + 0.35 * sin(2.0 * f)) * 0.36 * w * min(1.0, 0.45 + 1.5 * skiArahMatahari.y); // matahari rendah tak membuatnya bergaris hitam-putih
            halus.z += sin(f) * 0.004 * w;
          }
        }
      }
      #endif
      // Tanpa matahari salju nyaris tanpa rincian: warna alasnya pun merata.
      padat = mix(padat, d1.x * 0.4, 0.85 * mendung); warna = mix(warna, 0.5, 0.5 * mendung);
      float hancur = 0.0, turun = 0.0, bekas = 0.0, ceruk = 0.0;
      #if KELAS < 3
      if (uJejakP.w > 0.5) {
        vec2 r = abs(P.xz - uJejakP.xy) * uJejakP.z;
        float w = (1.0 - smoothstep(0.44, 0.49, max(r.x, r.y)));
        if (w > 0.0) {
          vec2 uv = P.xz * uJejakP.z; float e = uJejakTexel;
          vec4 j = texture(uJejak, uv);
          vec4 jx = texture(uJejak, uv + vec2(e, 0)), jz = texture(uJejak, uv + vec2(0, e));
          float h = j.g - j.r;
          vec2 gj = vec2(jx.g - jx.r - h, jz.g - jz.r - h) * uJejakP.z / e;
          bekas = w * clamp((j.r + j.g) * 60.0 + j.b, 0.0, 1.0);
          // Alur dangkal tetap bertekstur; hanya alur dalam yang dasarnya licin tertekan.
          float tekan = 0.7 * bekas * smoothstep(0.004, 0.03, j.r);
          lereng = mix(lereng, d0.xy, tekan) + gj * w;
          hancur = j.b * w; turun = h * w;
          // Di bawah awan yang gelap ialah kaki dinding alur: seberapa dalam titik ini dibanding sekelilingnya.
          if (mendung > 0.0 && bekas > 0.0) {
            vec4 k = vec4(0.0); const vec2 S = vec2(5.0, -5.0);
            k += texture(uJejak, uv + e * S.xx) + texture(uJejak, uv + e * S.xy) + texture(uJejak, uv + e * S.yx) + texture(uJejak, uv + e * S.yy);
            ceruk = max(0.0, (k.g - k.r) * 0.25 - h) * w * mix(mix(0.35, 1.3, smoothstep(0.36, 0.62, texture(skiDerau, P.xz / 2.3).b)), 0.8, d1.x);
          }
          halus.z = mix(halus.z, 0.0, bekas * 0.7);
          padat = mix(padat, 0.25, hancur);
          // Di jalur dasar alurnya padat dan tanggulnya putih, sama seperti jejak lama di sekitarnya.
          float dasar = d1.x * w * (1.0 - hancur) * smoothstep(0.001, 0.005, j.r), bibir = d1.x * w * smoothstep(0.001, 0.006, j.g) * (1.0 - 0.6 * mendung);
          padat = mix(mix(padat, 0.6, dasar), 0.12, bibir); warna = mix(warna, 0.95, bibir);
          if (hancur > 0.02) {
            vec3 acc = vec3(0.0);
            // Di jalur remahnya merata tipis; di salju lepas dan gundukan ia bergumpal tak beraturan.
            if (d1.x > 0.5) tambahBongkah(acc, P.xz, 1.3, 0.028 * hancur, vec2(0.28, 0.96));
            else {
              tambahDerau(acc, P.xz, 1.1, 0.045 * hancur, vec2(0.28, 0.96));
              tambahDerau(acc, P.xz, 0.43, 0.014 * hancur, vec2(-0.6, 0.8));
            }
            lereng += acc.xy; halus.z += acc.z * 2.0;
          }
        }
      }

      #endif
      // Salju baru meredam rincian; dari jauh rincian memudar bersama mip.
      float redam = 1.0 - 0.5 * skiSaljuBaru * (1.0 - bekas);
      lereng = mix(d0.xy, lereng, redam); halus.z *= redam;
      vec3 N = normalize(vec3(-lereng.x, 1.0, -lereng.y));
      vec3 Ng = normalize(vec3(-d0.x, 1.0, -d0.y));
      float naung = 0.0, bola = 0.0, bentuk = 0.0; vec3 N0 = N; // N0: salju di bawah remah
      #if KELAS == 0
      // Di matahari yang terbaca sebagai salju ialah remah 1-5 sentimeter: berkelompok sepetak-sepetak, tiap butir bermuka terang dan berbayang.
      if (jarak < 9.0 && mendung < 0.5) {
        float ada = (1.0 - 2.0 * mendung) * (1.0 - skiSaljuBaru) * (1.0 - smoothstep(6.0, 9.0, jarak)) * mix(0.4, 1.0, d1.x) * mix(0.45, 1.0, smoothstep(0.17, 0.35, skiArahMatahari.y)) * (1.0 - smoothstep(0.06, 0.3, batu)); // di batu bolanya tertutup warna batu, tinggal bayangannya
        float kumpul = smoothstep(0.40, 0.60, texture(skiDerau, P.xz / 3.7 + 0.11).b);
        kumpul = max(max(kumpul, hancur), 0.7 * d1.x * (1.0 - smoothstep(0.12, 0.3, padat)));
        bentuk = 0.7 - 0.35 * smoothstep(0.1, 0.7, dot(-V.xz, skiArahMatahari.xz) / (length(V.xz) * length(skiArahMatahari.xz) + 1e-4)); // menatap ke matahari remah berpijar tembus cahaya; yang besar tinggal bulatan gelap, jadi hanya butir kecilnya yang digambar
        for (int i = 0; i < 2; i++) {
          float sel = i == 0 ? 0.31 : 0.13, peluang = (i == 0 ? 0.30 * kumpul * smoothstep(0.5, 0.7, bentuk) : 0.08 + 0.85 * kumpul) * ada; vec3 n, tak;
          if (peluang <= 0.0) continue;
          float m = remahBola(P.xz, V, d0.xy, sel, peluang, rapat, n);
          if (i == 0) naung = remahBola(P.xz, skiArahMatahari, d0.xy, sel, peluang, rapat, tak); // bayangan butir kecil lebih tipis dari satu piksel
          naung *= 1.0 - m;
          N = normalize(mix(N, n, bentuk * m)); bola = max(bola, m); padat = mix(padat, 0.05, bentuk * m); warna = mix(warna, 0.6, m); halus.z *= 1.0 - m;
        }
      }
      #endif
      // Batu menyembul: tebing curam yang tak menahan salju.
      float curam = 1.0 - Ng.y;
      vec3 L = skiArahMatahari;
      #ifdef SKI_BAYANG
      skiTapakX = tapakX; skiTapakY = tapakY;
      #endif
      vec2 M = skiMatahari(P, Ng, receiveShadow, vAwan.x);

      // Lekukan kecil menerima lebih sedikit langit.
      float rongga = clamp(1.0 + halus.z * (5.0 + 4.0 * M.x), 0.62, 1.12) * (1.0 + 0.8 * min(turun, 0.0));
      float langitBuka = d1.z;

      // Lereng yang membelakangi matahari menaungi guratannya sendiri: tanggul setinggi milimeter tak menyembul ke cahaya.
      float ng = dot(Ng, L), nl = mix(ng, dot(N, L), 0.25 + 0.75 * smoothstep(-0.02, 0.2, ng)), nv = clamp(dot(N, V), 0.02, 1.0);
      // Remah tembus cahaya: sisi teduhnya tetap 72-86 % terang salju di sekitarnya, sisi terangnya tak menyala seperti kerikil.
      if (bola > 0.0) { float alas = mix(ng, dot(N0, L), 0.25 + 0.75 * smoothstep(-0.02, 0.2, ng)); nl = mix(nl, clamp(nl, (1.0 - 0.4 * bentuk) * alas, 1.2 * max(alas, 0.0)), bola); nv = mix(nv, clamp(dot(N0, V), 0.02, 1.0), 0.8 * bola); }
      // Hamburan bawah permukaan: terminator melunak, biru paling jauh.
      vec3 selimut = vec3(0.035, 0.05, 0.085);
      vec3 difus = max((nl + selimut) / (1.0 + selimut), 0.0);
      // Salju menghambur ke depan: lebih terang saat menatap ke arah matahari dari sudut rendah.
      float mu = dot(-V, L);
      float depan = 1.0 + 0.55 * pow(1.0 - nv, 3.0) * smoothstep(-0.2, 1.0, mu) - 0.10 * (1.0 - smoothstep(-1.0, 0.2, mu));
      // Salju baru menutup jalur dan luar jalur dengan lapisan yang sama.
      // Tanpa sinar langsung, remah putih dan alas padat hampir sama terangnya.
      warna = mix(0.5, warna, 0.4 + 0.6 * M.x); padat = mix(d1.x * 0.4, padat, 0.5 + 0.5 * M.x);
      vec3 albedo = mix(vec3(0.925, 0.938, 0.948), vec3(0.80, 0.855, 0.90), padat * 0.55 * (1.0 - skiSaljuBaru)) * (0.86 + 0.28 * warna);
      vec3 E = skiWarnaMatahari * M.x * (1.0 - 0.7 * bentuk * naung);
      // Menatap ke matahari rendah, salju memantulkan pijar di sekelilingnya yang keemasan, bukan hanya cakramnya yang jingga.
      E.gb = max(E.gb, E.r * vec2(0.86, 0.60) * smoothstep(0.80, 0.97, mu));
      float teduh = 1.0;
      #if KELAS < 3
      for (int g = 0, i = 0; g < 4 && skiKontakG[g].w > 0.0; g++) {
        vec2 q = P.xz - skiKontakG[g].xy; int akhir = int(skiKontakG[g].w);
        if (dot(q, q) > skiKontakG[g].z * skiKontakG[g].z) { i = akhir; continue; }
        for (; i < akhir; i++) {
          vec3 a = skiKontakA[i].xyz, ab = skiKontakB[i].xyz - a;
          vec3 k = a + ab * clamp(dot(P - a, ab) / max(dot(ab, ab), 1e-5), 0.0, 1.0) - P;
          float r = skiKontakA[i].w, l = max(length(k), r);
          // Kapsul menutup langit sebanding sudut ruangnya; dekat sekali = gelap penuh.
          teduh *= 1.0 - 0.8 * clamp(dot(Ng, k) / l * 0.8 + 0.2, 0.0, 1.0) * min(1.0, pow(r / l, 1.5)) * (1.0 - smoothstep(0.6, 1.8, l));
        }
      }
      #endif
      // Di cahaya rata, hamburan antarbutir mengisi lekuk kecil; jejak segar masih samar terbaca.
      // Diukur di rekaman mendung (tinggi 480 px): alur di jalur giling 2-6 tingkat lebih gelap dari saljunya, alur bubuk 23-31 dengan bibir terang.
      float tajam = mix(0.2, 1.0, max(1.0 - mendung, 0.85 * bekas));
      rongga = mix(1.0, rongga, tajam) * (1.0 - mendung * (clamp(-2.0 * turun, 0.0, 0.03) + 0.5 * (1.0 - exp(-mix(17.0, 26.0, d1.x) * ceruk * min(1.0, mix(0.45, 0.9, d1.x) + 14.0 * ceruk))) - clamp(turun * mix(12.0, 3.0, d1.x), 0.0, mix(0.35, 0.12, d1.x))));
      // Di bawah awan, bentuk lereng terbaca dari seberapa banyak langit yang dilihatnya.
      rongga *= mix(1.0, langitBuka * sqrt(langitBuka) * (0.55 + 0.45 * Ng.y), mendung);
      vec3 A = skiIradiansi(normalize(mix(Ng, N, tajam)), M.y) * langitBuka * rongga * teduh;
      // Salju menerangi salju: lereng yang saling berhadapan mengisi bayangan.
      A += skiPantulSalju * (1.0 - langitBuka) * 0.7 * mix(0.3, 1.0, M.y);
      // Bayangan sendiri bongkah dan tanggul jejak: tiga langkah ke arah matahari di lapis terhalus.
      #if KELAS == 0
      if (dekat > 0.0 && L.y < 0.95) {
        float lod = max(0.0, log2(rapat * float(textureSize(uK0, 0).x) * uPusatKlip[0].z) + 0.5); vec2 ar = L.xz / length(L.xz); float tn = L.y / length(L.xz) - dot(d0.xy, ar), h0 = k0.z, g = 0.0;
        for (int i = 0; i < 3; i++) {
          float t = 0.022 * exp2(float(i)) ;
          float h = textureLod(uK0, vec3((P.xz + ar * t) * uPusatKlip[0].z, 0.0), lod).z;
          g = max(g, (h - h0 - t * tn) / (0.004 + 0.12 * t));
        }
        E *= 1.0 - 0.85 * dekat * redam * clamp(g, 0.0, 1.0);
      }
      #endif
      A *= 1.0 + mendung * 0.53 * clamp(butir, -0.25, 0.25); // cahaya rata masih punya arah: butir terbaca samar
      vec3 warnaAkhir = albedo * 0.31830989 * (E * difus * depan * mix(1.0, rongga, 0.5) + A);

      // Pantulan: lapisan padat dan es memantulkan matahari rendah; bubuk hampir tidak.
      vec3 H = normalize(L + V);
      // Di jalur, kilapnya mengikuti lerengnya, bukan tiap goresan: butirnya kasar, bukan plastik.
      float nh = max(dot(normalize(mix(mix(N, N0, bola), Ng, 0.75 * d1.x)), H), 0.0), vh = clamp(dot(V, H), 0.0, 1.0);
      float kasar = mix(0.62, 0.34, padat), a2 = kasar * kasar; a2 *= a2;
      float D = a2 / (3.14159265 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
      float F = 0.03 + 0.97 * pow(1.0 - vh, 5.0);
      float G = 0.25 / mix(max(nl, 0.0) * nv, 1.0, 0.25 + kasar * 0.5);
      warnaAkhir += E * max(nl, 0.0) * min(D * F * G, 6.0) * mix(0.35, 1.0, padat);
      float Fl = 0.03 + 0.5 * pow(1.0 - nv, 5.0);
      warnaAkhir += vPantul * Fl * padat * 0.5 * langitBuka;

      #if KILAU && KELAS == 0
      // Kilau butir: sel dunia tetap, tiap sel satu kristal berarah acak; ukuran sel ikut jarak agar tidak mendesis.
      float rendah = smoothstep(0.17, 0.35, L.y); // matahari di cakrawala: butirnya tinggal titik putih yang terpisah-pisah
      if (jarak < 11.0 && M.x > 0.05 && rendah > 0.0) {
        float tk = max(0.0, log2(max(rapat, 1e-5) / 0.0022)), t0 = floor(tk), kilau = 0.0;
        for (int i = 0; i < 2; i++) {
          float sel = 0.0045 * exp2(t0 + float(i));
          vec2 c = P.xz / sel; vec2 ic = floor(c), fc = fract(c) - 0.5;
          float r1 = hash13(vec3(ic, t0 + float(i))), r2 = hash13(vec3(ic.yx, t0 + float(i) + 17.0));
          float ct = 1.0 - r1 * 0.9;
          if (abs(ct - H.y) > 0.045) continue; // miringnya saja sudah meleset lebih dari 2,2 derajat
          float st = sqrt(1.0 - ct * ct), ph = r2 * 6.2831853;
          vec3 n = vec3(st * cos(ph), ct, st * sin(ph));
          float sp = smoothstep(0.99925, 0.99985, dot(n, H)) * (1.0 - smoothstep(0.08, 0.36, length(fc)));
          kilau += sp * (i == 0 ? 1.0 - fract(tk) : fract(tk));
        }
        warnaAkhir += E * rendah * kilau * 1.5 * (1.0 - smoothstep(7.0, 11.0, jarak));
      }
      #endif

      if (batu > 0.06) {
        // Tebing: pindaian batu diproyeksikan dari sumbu terkuat; skala besar memecah ulangannya.
        vec3 an = abs(Ng), bw = pow(an, vec3(4.0)); bw -= min(bw.x, min(bw.y, bw.z)); bw /= bw.x + bw.y + bw.z + 1e-5;
        vec4 bd = vec4(0.0); vec3 bc = vec3(0.0), bg = vec3(0.0); float bm = 0.0, pecah = 0.0; const float KA = 1.0 / 53.0, KB = 1.0 / 9.0;
        vec3 q = P * 0.17, qb = P.zyx * 0.031 + 0.4;
        if (bw.x > 0.01) { pecah += bw.x * (texture(skiDerau, P.zy * KA).b * 0.55 + texture(skiDerau, P.yz * KB).b * 0.45); vec4 d = texture(uBatuData, q.zy); bd += bw.x * d; bc += bw.x * texture(uBatuWarna, q.zy).rgb; bg += bw.x * vec3(0.0, 1.0 - d.y * 2.0, d.x * 2.0 - 1.0); bm += bw.x * texture(uBatuData, qb.xy).z; }
        if (bw.y > 0.01) { pecah += bw.y * (texture(skiDerau, P.xz * KA).b * 0.55 + texture(skiDerau, P.zx * KB).b * 0.45); vec4 d = texture(uBatuData, q.xz); bd += bw.y * d; bc += bw.y * texture(uBatuWarna, q.xz).rgb; bg += bw.y * vec3(d.x * 2.0 - 1.0, 0.0, 1.0 - d.y * 2.0); bm += bw.y * texture(uBatuData, qb.xz).z; }
        if (bw.z > 0.01) { pecah += bw.z * (texture(skiDerau, P.xy * KA).b * 0.55 + texture(skiDerau, P.yx * KB).b * 0.45); vec4 d = texture(uBatuData, q.xy); bd += bw.z * d; bc += bw.z * texture(uBatuWarna, q.xy).rgb; bg += bw.z * vec3(d.x * 2.0 - 1.0, 1.0 - d.y * 2.0, 0.0); bm += bw.z * texture(uBatuData, qb.zy).z; }
        // Tepi compang-camping: salju tersisa di lekuk batu, batu menonjol menembus salju yang menipis.
        // Butir batu kecil dan rumput di pinggir: derau 1,7 m dan 0,5 m, hilang bila sudah lebih kecil dari piksel.
        float butir = (texture(skiDerau, P.xz / 1.7 + P.y * 0.37).b - 0.5) * 1.1 * (1.0 - smoothstep(0.12, 0.5, piksel)) + (texture(skiDerau, P.zx / 0.83 - P.y * 0.51).a - 0.3) * 0.5 * (1.0 - smoothstep(0.05, 0.22, piksel));
        float b0 = batu * 0.80 + (bd.z - 0.5) * 0.70 + (bm - 0.5) * 0.9 + (pecah - 0.5) * 1.5 + (curam - 0.3) * 0.6 - skiSaljuBaru * 0.12 - 0.7 * (1.0 - smoothstep(0.02, 0.30, batu));
        float lembut = 0.06 + min(0.16, piksel * 0.25), pinggir = (1.0 - smoothstep(0.50, 0.80, b0));
        float buka = smoothstep(0.52 - lembut, 0.52 + lembut, b0 + butir * (0.35 + 0.65 * pinggir));
        // Di kabut salju lebih dulu lenyap daripada batu; tanpa ini bercak batu tampak melayang di langit.
        buka *= smoothstep(0.22, 0.60, vAwan.y);
        // Salju menipis dan teduh di dekat batu.
        warnaAkhir *= mix(vec3(1.0), mix(vec3(0.80, 0.80, 0.82), vec3(0.93), mendung), smoothstep(0.22, 0.52, b0 + butir * 0.3));
        if (buka > 0.0) {
          vec3 Nb = normalize(Ng + (bg - Ng * dot(bg, Ng)) * 1.5);
          vec3 al = bc * mix(0.8, 1.7, smoothstep(0.25, 0.75, bm));
          al = mix(al, vec3(0.17, 0.135, 0.085) * (0.6 + 0.8 * bd.z), pinggir * 0.55); // tanah dan rumput kering
          // Salju menempel di birai kecil yang menghadap ke atas.
          al = mix(al, vec3(0.82, 0.85, 0.88), smoothstep(0.62, 0.90, Nb.y + (0.5 - bd.z) * 0.35 + (pecah - 0.5) * 0.3) * 0.9);
          vec3 c = al * 0.31830989 * (E * max(dot(Nb, L), 0.0) + skiIradiansi(Nb, M.y) * langitBuka * bd.w);
          warnaAkhir = mix(warnaAkhir, c, buka);
        }
      }
      gl_FragColor = vec4(warnaAkhir * vKali + vTambah, 1.0);
    }`;
}
