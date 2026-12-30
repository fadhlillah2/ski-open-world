// Kembaran GLSL ES 3.00 dari medan.js. three hanya diimpor di sini.
//   float medanTinggi(vec2 xz)      sama dengan medan.tinggi
//   vec2  medanLereng(vec2 xz)      (dh/dx, dh/dz), sama dengan medan.lereng
//   void  medanBahan(vec2 xz, out vec4 a, out vec4 b)   a = giling, bubuk, gundukan, es; b = batu, hutan, jarak ke tepi giling (m), geser lintang (m)
//   vec2  medanGiling(vec2 xz)      (arah giling rad, id jalur), titik terdekat
import * as THREE from 'three';

function tekstur(isi, w, h, format, tipe, saring, internal) {
  const t = new THREE.DataTexture(isi, w, h, format, tipe);
  t.minFilter = t.magFilter = saring;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  if (internal) t.internalFormat = internal;
  t.needsUpdate = true;
  return t;
}

/** Hasil { kode, uniforms, buang() }: tempel `kode` di shader vertex atau fragmen, gabungkan `uniforms` ke material. */
export function buatMedanGlsl(medan) {
  const { dasar, petak, permukaanA: A, permukaanB: B, lintang } = medan.data;
  // Petak ditumpuk di satu atlas bilangan bulat 16 bit; geser 32768 karena R16UI tak bertanda.
  const lebar = Math.max(...petak.map((p) => p.nx)), tinggi = petak.reduce((a, p) => a + p.nz, 0);
  const atlas = new Uint16Array(lebar * tinggi).fill(32768);
  let baris = 0;
  const letak = petak.map((p) => {
    for (let j = 0; j < p.nz; j++) for (let i = 0; i < p.nx; i++) atlas[(baris + j) * lebar + i] = p.data[j * p.nx + i] + 32768;
    baris += p.nz;
    return baris - p.nz;
  });
  const lintangHalf = new Uint16Array(lintang.isi.length);
  for (let k = 0; k < lintangHalf.length; k++) lintangHalf[k] = THREE.DataUtils.toHalfFloat(lintang.isi[k]);
  const daftar = {
    uMedanDasar: tekstur(dasar.tinggi, dasar.n, dasar.n, THREE.RedFormat, THREE.FloatType, THREE.NearestFilter),
    uMedanPetak: tekstur(atlas, lebar, tinggi, THREE.RedIntegerFormat, THREE.UnsignedShortType, THREE.NearestFilter, 'R16UI'),
    uMedanA: tekstur(A.isi, A.n, A.n, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter),
    uMedanB: tekstur(B.isi, B.n, B.n, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter),
    uMedanLintang: tekstur(lintangHalf, lintang.n, lintang.n, THREE.RedFormat, THREE.HalfFloatType, THREE.NearestFilter),
  };
  const f = (v) => { const s = String(v); return /[.e]/.test(s) ? s : s + '.0'; };
  const tiap = (isi) => petak.map((p, i) => `
    { vec2 q = (p - vec2(${f(p.x0)}, ${f(p.z0)})) / ${f(p.sel)};
      if (q.x >= 1.0 && q.y >= 1.0 && q.x <= ${f(p.nx - 3)} && q.y <= ${f(p.nz - 3)}) { ${isi(p, letak[i])} } }`).join('');
  const kode = /* glsl */`
#ifndef MEDAN_GLSL
#define MEDAN_GLSL
uniform highp sampler2D uMedanDasar;
uniform highp usampler2D uMedanPetak;
uniform sampler2D uMedanA;
uniform sampler2D uMedanB;
uniform highp sampler2D uMedanLintang;
vec4 medanBobot(float t) { float s = 1.0 - t; float a = s * s * s, d = t * t * t; return vec4(a, 3.0 * d - 6.0 * t * t + 4.0, 3.0 * a - 6.0 * s * s + 4.0, d) / 6.0; }
vec4 medanTurun(float t) { float s = 1.0 - t; return vec4(-s * s, 3.0 * t * t - 4.0 * t, -3.0 * t * t + 2.0 * t + 1.0, t * t) * 0.5; }
mat4 medanAmbil(ivec2 i) {
  mat4 m;
  for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++) m[b][a] = texelFetch(uMedanDasar, i + ivec2(a - 1, b - 1), 0).r;
  return m;
}
mat4 medanAmbilPetak(ivec2 i) {
  mat4 m;
  for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++) m[b][a] = float(int(texelFetch(uMedanPetak, i + ivec2(a - 1, b - 1), 0).r) - 32768);
  return m;
}
// Bagian pecahan diambil sebelum digeser ke indeks: menambah 2048 dulu membuang bit float32 (beda beberapa mm di tebing).
const vec2 MEDAN_G = vec2(${f(dasar.x0 / dasar.sel)}, ${f(dasar.z0 / dasar.sel)});
void medanSel(vec2 p, out ivec2 i, out vec2 f) {
  vec2 q = clamp(p / ${f(dasar.sel)}, MEDAN_G + 1.0, MEDAN_G + ${f(dasar.n - 3)}), l = floor(q);
  i = ivec2(l - MEDAN_G); f = q - l;
}
float medanTinggi(vec2 p) {
  ivec2 i; vec2 f; medanSel(p, i, f);
  float y = dot(medanBobot(f.x) * medanAmbil(i), medanBobot(f.y));${tiap((p, b) => `
      ivec2 k = ivec2(q); vec2 g = q - vec2(k);
      y += ${f(p.skala)} * dot(medanBobot(g.x) * medanAmbilPetak(k + ivec2(0, ${b})), medanBobot(g.y));`)}
  return y;
}
vec2 medanLereng(vec2 p) {
  ivec2 i; vec2 f; medanSel(p, i, f);
  mat4 m = medanAmbil(i);
  vec2 l = vec2(dot(medanTurun(f.x) * m, medanBobot(f.y)), dot(medanBobot(f.x) * m, medanTurun(f.y))) / ${f(dasar.sel)};
  // Tinggi dijepit di luar jendela kisi, jadi di sana datar.
  l *= step(MEDAN_G + 1.0, p / ${f(dasar.sel)}) * step(p / ${f(dasar.sel)}, MEDAN_G + ${f(dasar.n - 3)});${tiap((p, b) => `
      ivec2 k = ivec2(q); vec2 g = q - vec2(k); mat4 n = medanAmbilPetak(k + ivec2(0, ${b}));
      l += ${f(p.skala / p.sel)} * vec2(dot(medanTurun(g.x) * n, medanBobot(g.y)), dot(medanBobot(g.x) * n, medanTurun(g.y)));`)}
  return l;
}
void medanBahan(vec2 p, out vec4 a, out vec4 b) {
  vec2 o = p - vec2(${f(dasar.x0)}, ${f(dasar.z0)});
  vec2 qB = o / ${f(B.sel)};
  vec4 s = textureLod(uMedanA, (o / ${f(A.sel)} + 0.5) / ${f(A.n)}, 0.0), t = textureLod(uMedanB, (qB + 0.5) / ${f(B.n)}, 0.0);
  float tepi = (s.r * 255.0 - 128.0) / 8.0;
  float u = texelFetch(uMedanLintang, clamp(ivec2(floor(qB + 0.5)), 0, ${lintang.n - 1}), 0).r;
  a = vec4(smoothstep(-0.8, 1.2, tepi) * (1.0 - smoothstep(0.4, 0.7, t.r)), s.g, t.r, s.b);
  b = vec4(s.a, t.g, tepi, u);
}
vec2 medanGiling(vec2 p) {
  vec4 t = texelFetch(uMedanB, clamp(ivec2(floor((p - vec2(${f(dasar.x0)}, ${f(dasar.z0)})) / ${f(B.sel)} + 0.5)), 0, ${B.n - 1}), 0);
  return vec2(t.b * 6.283185307, floor(t.a * 255.0 + 0.5));
}
#endif
`;
  return {
    kode,
    uniforms: Object.fromEntries(Object.entries(daftar).map(([k, value]) => [k, { value }])),
    buang() { for (const t of Object.values(daftar)) t.dispose(); },
  };
}
