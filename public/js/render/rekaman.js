// Rupa rekaman kamera saku lama: lintasan terakhir sesudah pasca.js. Kurva nada per saluran, resolusi efektif rendah, penajaman, derau, dan kotak kompresi.
import { DataTexture, GLSL3, HalfFloatType, LinearFilter, NoBlending, RawShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// lebar = titik efektif sepanjang lebar layar; kisi = lebar gambar yang dikompresi per blok 8x8; langkah = selisih terkecil yang disimpan kompresinya (dari 255); tahan = selisih dari frame lalu yang diabaikan, dalam langkah.
const REKAMAN = { lebar: 480, kisi: 640, tajam: 0.6, derau: 1.6, langkah: 9, tahan: 0.7 };
// Tiap titik [masuk, R, G, B]: diukur supaya terang dan rona saljunya jatuh di rentang klip asli bercuaca sama. Salju tersinar nyaris netral, teduhnya biru.
// salju = tingkat masukan hamparannya, acuan rona baju; baju = pengali terang baju pemain; angkat = seberapa jauh sisi gelapnya diangkat: melawan matahari, salju di sekeliling memantul ke kain.
const NADA = {
  pagi: { salju: 180, baju: 0.95, angkat: 0.4, titik: [[30, 13, 15, 16], [60, 40, 45, 51], [110, 92, 105, 125], [145, 132, 144, 158], [165, 169, 177, 185], [180, 189, 194, 198], [195, 209, 212, 212], [255, 252, 254, 253]] },
  senja: { salju: 150, baju: 0.85, angkat: 0.28, titik: [[40, 18, 20, 23], [150, 109, 118, 137], [166, 129, 135, 151], [200, 224, 202, 180], [255, 250, 240, 228]] },
  mendung: { salju: 145, baju: 1, angkat: 0, titik: [[40, 20, 23, 22], [80, 70, 75, 71], [145, 156, 160, 160], [165, 172, 176, 176], [255, 241, 243, 243]] },
  salju: { salju: 160, baju: 0.97, angkat: 0, titik: [[40, 28, 31, 31], [90, 81, 85, 83], [160, 178, 181, 181], [200, 212, 214, 214], [255, 247, 249, 250]] },
};

// Tabel 256 x RGB, sudut antartitiknya dihaluskan.
export function tabelNada(kondisi) {
  const n = NADA[kondisi] ?? NADA.pagi, titik = [[0, 0, 0, 0], ...n.titik], isi = new Uint8Array(256 * 4).fill(255);
  for (let c = 0; c < 3; c++) {
    const lurus = (v) => { let i = 1; while (i < titik.length - 1 && v > titik[i][0]) i++; const [p, q] = [titik[i - 1], titik[i]], t = Math.min(1, Math.max(0, (v - p[0]) / (q[0] - p[0]))); return p[c + 1] + (q[c + 1] - p[c + 1]) * t; };
    for (let v = 0; v < 256; v++) {
      let a = 0, b = 0;
      for (let k = -15; k <= 15; k++) { const w = Math.exp(-k * k / 50); a += w * lurus(v + k); b += w; }
      isi[v * 4 + c] = Math.round(a / b);
    }
  }
  return { isi, salju: [...isi.subarray(n.salju * 4, n.salju * 4 + 3)], baju: n.baju, angkat: n.angkat };
}

const VERTEKS = `in vec3 position; in vec2 uv; out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const KEPALA = `precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUv; out vec4 oWarna;
`;
// Kurva dipasang sebelum gambar dikecilkan, seperti di dalam kamera. Baju pemain memakai pengali lurus supaya warnanya tidak ikut dihitamkan.
const F_NADA = `${KEPALA}
uniform sampler2D tGambar, tNada, tSurya;
uniform vec2 jari; uniform vec3 salju, surya; uniform float baju, angkat, aspek;
float lawan; // 0..1: matahari di dalam bingkai, jadi pemain membelakanginya
vec3 nada(vec4 t) { // alfa = 1 dikurangi cakupan badan pemain
  vec3 c = t.rgb, u = c * (255.0 / 256.0) + 0.5 / 256.0;
  vec3 g = vec3(texture(tNada, vec2(u.r, 0.5)).r, texture(tNada, vec2(u.g, 0.5)).g, texture(tNada, vec2(u.b, 0.5)).b);
  if (t.a >= 1.0) return g;
  float atas = max(c.r, max(c.g, c.b)), jenuh = (atas - min(c.r, min(c.g, c.b))) / max(atas, 0.03), puncak = max(salju.r, max(salju.g, salju.b));
  vec3 b = c * salju / puncak * baju * pow(clamp(atas / 0.8, 0.01, 1.0), -angkat * (1.0 - 0.5 * lawan));
  float terik = min(3.0 * angkat, 1.0);
  b *= mix(vec3(1.0), vec3(0.95, 1.07, 0.87), terik * (1.0 - smoothstep(0.08, 0.35, atas)) * (1.0 - smoothstep(0.3, 0.55, jenuh))); // lawan rona ungu yang diberikan pasca.js ke bayangan
  b *= min(1.0, puncak / max(max(b.r, max(b.g, b.b)), 1e-3));
  float kain = max(smoothstep(0.05, 0.22, jenuh), terik * (1.0 - smoothstep(0.35, 0.6, atas))); // yang gelap pasti kain, walau tak berwarna
  return mix(g, b, (1.0 - t.a) * kain); // salju dan semburan yang menutupi badannya tetap memakai kurva
}
void main() {
  vec3 c = vec3(0.0);
  vec2 tampak = texelFetch(tSurya, ivec2(0), 0).rg;
  lawan = tampak.g;
  // Tiap ketukan bilinear mewakili dua titik, jadi 2x2 cukup sampai lebar masukan lima kali lebar efektif.
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) c += nada(texture(tGambar, vUv + (vec2(x, y) - 0.5) * jari));
  c /= 4.0;
  if (surya.z > 0.0) {
    // Silau kamera aksi, diukur melingkar dari klip asli yang mataharinya di tepi bingkai: tanpa cakram bertepi, langit memutih lebar dan tak rata
    // di sekitarnya, dan yang gelap di dekatnya (gunung, pohon) ikut terangkat. s dalam tinggi layar.
    vec2 s = (vUv - surya.xy) * vec2(aspek, 1.0), tengah = (0.5 - surya.xy) * vec2(aspek, 1.0);
    float r = length(s), arah = atan(s.y, s.x), n = sin(arah * 2.0 + 0.9) * sin(arah + 2.3) + 0.6 * sin(arah * 5.0 + 0.7) * sin(arah * 3.0 + 2.1);
    float v = 0.7 * exp(-pow(r / (0.07 + 0.03 * n), 1.2)) + 0.34 * exp(-pow(r / (0.33 + 0.08 * n), 1.3)) + 0.12 * exp(-length(s - 0.4 * tengah) / 0.6);
    v *= surya.z * tampak.r;
    c = 1.0 - (1.0 - c) * (1.0 - clamp(v * vec3(1.0, 0.99, 0.95), 0.0, 1.0));
  }
  oWarna = vec4(c, 1.0);
}`;
const F_TAJAM = `${KEPALA}
uniform sampler2D tGambar, tDerau; uniform vec2 texel, geser; uniform float tajam, derau;
void main() {
  vec3 c = texture(tGambar, vUv).rgb, k = c, hi = c;
  for (int i = 0; i < 4; i++) { vec3 s = texture(tGambar, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * 1.2 * texel).rgb; k += s; hi = max(hi, s); }
  c = min(c + tajam * (c - k / 5.0), hi); // tanpa garis putih di tepi gelap lawan salju
  vec3 n = texture(tDerau, vUv / texel / 128.0 / 1.4 + geser).rgb - 0.5;
  c += (n.g + (n - n.g) * vec3(0.2, 0.0, 0.25)) * derau;
  oWarna = vec4(dot(c, vec3(0.299, 0.587, 0.114)) - 0.5, dot(c, vec3(-0.169, -0.331, 0.5)), dot(c, vec3(0.5, -0.419, -0.081)), 1.0);
}`;
// DCT 8x8 terpisah: baris, kolom dan pembulatan, lalu baliknya. BALIK dan TEGAK memilih yang mana.
const F_DCT = `${KEPALA}
uniform sampler2D tGambar, tLalu; uniform float langkah, tahan;
const float PI8 = 0.39269908;
const int MAKS = 5; // frekuensi di atas ini selalu habis dibulatkan
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), q = p;
  int n = TEGAK == 1 ? p.y : p.x, awal = n & ~7, k = n & 7;
  vec3 a = vec3(0.0);
  if (BALIK == 0 && k >= MAKS) { oWarna = vec4(0.0); return; }
  for (int i = 0; i < (BALIK == 1 ? MAKS : 8); i++) {
    if (TEGAK == 1) q.y = awal + i; else q.x = awal + i;
    int f = BALIK == 1 ? i : k, x = BALIK == 1 ? k : i;
    a += texelFetch(tGambar, q, 0).rgb * (f == 0 ? 0.35355339 : 0.5 * cos((float(x) + 0.5) * float(f) * PI8));
  }
  if (TEGAK == 1 && BALIK == 0) {
    ivec2 f = p & 7;
    vec3 s = f == ivec2(0) ? vec3(8.0 / 255.0) : vec3(1.0, 1.6, 1.6) * langkah * (1.0 + 0.12 * float(f.x + f.y));
    vec3 asli = a;
    a = sign(a) * floor(abs(a) / s + (f == ivec2(0) ? 0.5 : 0.36)) * s;
    if (max(f.x, f.y) > 3) a.yz = vec2(0.0);
    // Yang nyaris sama dengan frame lalu tidak dikirim ulang, seperti di video: salju rata tidak mendidih.
    vec3 lalu = texelFetch(tLalu, p, 0).rgb;
    a = mix(a, lalu, step(abs(asli - lalu), s * tahan * (f == ivec2(0) ? 2.0 : 1.0)));
  }
  oWarna = vec4(a, 1.0);
}`;
// Catmull-Rom terpisah: lebar dahulu, lalu tinggi.
const F_NAIK = `${KEPALA}
uniform sampler2D tGambar;
void main() {
  float n = float(TEGAK == 1 ? textureSize(tGambar, 0).y : textureSize(tGambar, 0).x), p = (TEGAK == 1 ? vUv.y : vUv.x) * n;
  float a = floor(p - 0.5) + 0.5, f = p - a;
  float w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w = w1 + w2;
  vec3 k = vec3(a - 1.0, a + w2 / w, a + 2.0) / n;
  #if TEGAK == 1
  oWarna = vec4(texture(tGambar, vec2(vUv.x, k.x)).rgb * w0 + texture(tGambar, vec2(vUv.x, k.y)).rgb * w + texture(tGambar, vec2(vUv.x, k.z)).rgb * w3, 1.0);
  #else
  vec3 c = texture(tGambar, vec2(k.x, vUv.y)).rgb * w0 + texture(tGambar, vec2(k.y, vUv.y)).rgb * w + texture(tGambar, vec2(k.z, vUv.y)).rgb * w3;
  c.x += 0.5;
  oWarna = vec4(c.x + 1.402 * c.z, c.x - 0.344 * c.y - 0.714 * c.z, c.x + 1.772 * c.y, 1.0);
  #endif
}`;

export function buatRekaman({ renderer, tDerau }) {
  const atur = { ...REKAMAN };
  const quad = new FullScreenQuad(null);
  const buatMaterial = (fragmentShader, uniform, defines = {}) => new RawShaderMaterial({
    glslVersion: GLSL3, vertexShader: VERTEKS, fragmentShader, defines, depthTest: false, depthWrite: false, blending: NoBlending,
    uniforms: Object.fromEntries(Object.entries(uniform).map(([k, value]) => [k, { value }])),
  });
  const buatRT = (l, t, opsi) => new WebGLRenderTarget(l, t, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, ...opsi });
  const tNada = new DataTexture(new Uint8Array(256 * 4), 256, 1);
  tNada.minFilter = tNada.magFilter = LinearFilter;
  const mNada = buatMaterial(F_NADA, { tGambar: null, tNada, tSurya: null, jari: new Vector2(), salju: new Vector3(), surya: new Vector3(), baju: 1, angkat: 0, aspek: 1 });
  const mTajam = buatMaterial(F_TAJAM, { tGambar: null, tDerau, texel: new Vector2(), geser: new Vector2(), tajam: 0, derau: 0 });
  const mDct = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([TEGAK, BALIK]) => buatMaterial(F_DCT, { tGambar: null, tLalu: null, langkah: 0, tahan: 0 }, { TEGAK, BALIK }));
  const mNaik = [0, 1].map((TEGAK) => buatMaterial(F_NAIK, { tGambar: null }, { TEGAK }));
  const materi = [mNada, mTajam, ...mDct, ...mNaik];
  let masuk, dua, naik, koef, baru = true, kini = null, L = 1, T = 1;

  function lepas() {
    for (const rt of [masuk, naik, ...(dua ?? []), ...(koef ?? [])]) rt?.dispose();
    masuk = naik = dua = koef = undefined;
  }
  // l x t = gambar masuk, lk = lebar kanvasnya.
  function ukuran(l, t, lk = l) {
    L = l; T = t;
    lepas();
    masuk = new WebGLRenderTarget(L, T, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    // Tinggi dibulatkan ke blok utuh supaya tidak ada blok terpotong di tepi.
    [dua, koef] = [0, 1].map(() => [0, 1].map(() => buatRT(atur.kisi, Math.max(8, Math.round((atur.kisi * T) / L / 8) * 8))));
    baru = true;
    naik = new WebGLRenderTarget(lk, dua[0].height, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  }
  function lewat(material, rt, dari) {
    material.uniforms.tGambar.value = dari.texture;
    quad.material = material;
    renderer.setRenderTarget(rt);
    quad.render(renderer);
  }

  // Cuaca berganti beberapa detik, jadi tabelnya merambat ke sasaran, tidak melompat.
  let sasaran = null, nama = null;
  function aturNada(kondisi, dt, potong) {
    if (kondisi !== nama) { nama = kondisi; sasaran = tabelNada(kondisi); }
    const t = potong || !kini ? 1 : 1 - Math.exp(-dt / 2);
    if (kini?.tuju === sasaran && kini.sisa < 0.002) return;
    if (kini?.tuju !== sasaran) kini = { tuju: sasaran, sisa: 1, isi: Float32Array.from(kini?.isi ?? sasaran.isi), salju: [...(kini?.salju ?? sasaran.salju)], baju: kini?.baju ?? sasaran.baju, angkat: kini?.angkat ?? sasaran.angkat };
    kini.sisa *= 1 - t;
    for (let i = 0; i < kini.isi.length; i++) tNada.image.data[i] = (kini.isi[i] += (sasaran.isi[i] - kini.isi[i]) * t) + 0.5; // +0,5: larik bulat memotong pecahan
    tNada.needsUpdate = true;
    kini.salju = kini.salju.map((v, i) => v + (sasaran.salju[i] - v) * t);
    kini.baju += (sasaran.baju - kini.baju) * t;
    kini.angkat += (sasaran.angkat - kini.angkat) * t;
    const u = mNada.uniforms;
    u.salju.value.fromArray(kini.salju).divideScalar(255); u.baju.value = kini.baju; u.angkat.value = kini.angkat;
  }

  // surya = [x, y, kuat] dengan tSurya = seberapa tampak mataharinya.
  function gambar(keluaran, { dt = 0, potong = false, kondisi = 'pagi', surya = null, tSurya = null } = {}) {
    aturNada(kondisi, dt, potong);
    let u = mNada.uniforms;
    u.jari.value.set(0.5 / atur.lebar, 0.5 * L / T / atur.lebar); u.aspek.value = L / T;
    if (surya && tSurya) u.surya.value.fromArray(surya); else u.surya.value.set(0, 0, 0);
    u.tSurya.value = tSurya;
    lewat(mNada, dua[0], masuk);
    u = mTajam.uniforms;
    u.texel.value.set(1 / atur.lebar, L / T / atur.lebar); u.geser.value.set(Math.random(), Math.random()); u.tajam.value = atur.tajam; u.derau.value = atur.derau / 255 / 0.17;
    lewat(mTajam, dua[1], dua[0]);
    u = mDct[1].uniforms;
    u.tLalu.value = koef[1].texture; u.langkah.value = atur.langkah / 255; u.tahan.value = potong || baru ? 0 : atur.tahan;
    [dua[0], koef[0], dua[0], dua[1]].reduce((dari, ke, i) => { lewat(mDct[i], ke, dari); return ke; }, dua[1]);
    koef.reverse(); baru = false;
    lewat(mNaik[0], naik, dua[1]);
    lewat(mNaik[1], keluaran, naik);
  }
  return { atur, ukuran, gambar, lepas, materi, get masuk() { return masuk; }, get angkat() { return kini?.angkat ?? 0; } };
}
