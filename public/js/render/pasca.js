// Pasca-proses bergaya kamera aksi: TAA naik skala, blur gerak, bloom, eksposur otomatis, nada, lensa, derau.
//
// buatPasca({ renderer, mutu, rupa }) -> { gambar(scene, kamera, dt, info), ukuran(l, t), aturRupa(rupa), tandai(objek, titik), lepas(objek), atur }
//   rupa           'jernih' = gambar pasca langsung ke layar; 'saku' = lewat rekaman.js.
//   info.efek      Scene (atau array) berisi partikel; digambar sesudah TAA dan blur, menguji kedalaman sendiri
//                  lewat uniform bersama `pasca.uniform` (tDalam, ukuranDalam, dekatJauh, ...).
//   info.potong    true bila kamera melompat (ganti mode, teleport): riwayat dan eksposur dimulai ulang.
//   info.lensa     0..1 kemungkinan butir salju menempel di lensa.
//   info.wahana    { pos: [x,y,z], quat: [x,y,z,w], jarak } saat menumpang kursi atau kabin: benda diam yang lebih dekat dari `jarak` meter bergerak kaku bersama kerangka itu.
//   info.matahari  Vector3 satuan ke arah matahari, untuk silau lensa; info.cakram 0..1 = terang cakramnya (bawaan info.terikMatahari).
//   info.dtMata    waktu nyata untuk eksposur dan silau, bila dt dibekukan (mode foto).
//   info.kondisi, info.pemain  id cuaca untuk rupa saku, dan objek pemain yang ditandai: ia selalu di lapisan depan.
// tandai(objek, titik, { jari, perekam }): objek yang bergerak sendiri (pemain ski, kursi lift); titik() -> [x,y,z] pusatnya.
// perekam: true untuk badan yang memegang lensa ini (jalanya hanya lengan, tungkai, dan alat).
//   Yang lebih dekat dari `atur.jarakDepan` meter digambar di lintasan sendiri (MSAA 4x, resolusi keluaran, sebatas kotak layarnya)
//   dan ditumpuk sesudah TAA dan blur: anggota badan bergerak terlalu cepat untuk riwayat TAA, tongkat terlalu tipis untuk satu sampel.
//   Lampu harus sudah ada di adegan saat gambar() pertama kali dipanggil untuk adegan itu.
import {
  AddEquation, AlwaysDepth, AlwaysStencilFunc, Color, CustomBlending, DataTexture, DepthStencilFormat, DepthTexture, EqualStencilFunc, GLSL3,
  HalfFloatType, KeepStencilOp, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, NearestFilter, NoBlending, NormalBlending, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera,
  PlaneGeometry, Quaternion, RawShaderMaterial, RepeatWrapping, ReplaceStencilOp, Scene, UnsignedInt248Type, UnsignedIntType, Vector2, Vector3,
  Vector4, WebGLRenderTarget, ZeroFactor,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { angkatTeduh, suryaTampak } from '../karakter/bahan.js';
import { buatRekaman } from './rekaman.js';

export const MUTU_PASCA = {
  tinggi: { skala: 0.85, sampelBlur: 9, tetangga: 9 },
  sedang: { skala: 0.77, sampelBlur: 7, tetangga: 5 },
  ringan: { skala: 0.67, sampelBlur: 5, tetangga: 5 },
};

const MAKS_ID = 64; // paling banyak 0x80: bit stensil itu milik panorama
const TINGKAT_BLOOM = 5;
const MAKS_TETES = 10;

const VERTEKS = `
in vec3 position; in vec2 uv; out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const KEPALA = `
precision highp float; precision highp sampler2D;
in vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float acak(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

const F_TAA = `${KEPALA}
layout(location = 0) out vec4 oWarna;
layout(location = 1) out vec4 oGerak;
uniform sampler2D tWarna, tDalam, tRiwayat, tEksposur;
uniform vec2 ukIn, ukOut, jitter, dekatJauh;
uniform mat4 reproyeksi, reproyeksiWahana;
uniform vec4 barisW, geser[${MAKS_ID}];
uniform float turun[${MAKS_ID}];
uniform float campur, potong, ikut;
float eksposur;

vec3 keY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 dariY(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
// Rata-rata dalam ruang termampat menurut eksposur kamera (eksposur tetap membuat piksel antara di siang terik condong gelap, tepinya bertangga) supaya matahari dan kilau tidak meninggalkan jejak berkedip.
vec3 mampat(vec3 c) { return c / (1.0 + luma(c) * eksposur); }
vec3 mekar(vec3 c) { return c / max(1.0 - luma(c) * eksposur, 1e-3); }

vec3 riwayat(vec2 uv) {
  vec2 p = uv * ukOut, t = floor(p - 0.5) + 0.5, f = p - t;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
  vec2 a = (t - 1.0) / ukOut, b = (t + w2 / w12) / ukOut, c = (t + 2.0) / ukOut;
  vec4 s = vec4(0.0);
  s += vec4(texture(tRiwayat, vec2(b.x, a.y)).rgb, 1.0) * w12.x * w0.y;
  s += vec4(texture(tRiwayat, vec2(a.x, b.y)).rgb, 1.0) * w0.x * w12.y;
  s += vec4(texture(tRiwayat, b).rgb, 1.0) * w12.x * w12.y;
  s += vec4(texture(tRiwayat, vec2(c.x, b.y)).rgb, 1.0) * w3.x * w12.y;
  s += vec4(texture(tRiwayat, vec2(b.x, c.y)).rgb, 1.0) * w12.x * w3.y;
  return max(s.rgb / s.a, 0.0);
}

void main() {
  eksposur = max(texelFetch(tEksposur, ivec2(0), 0).r, 1e-3);
  vec2 p = vUv * ukIn + jitter;
  ivec2 i = ivec2(floor(p)), batas = ivec2(ukIn) - 1;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0), jumlah = vec3(0.0), lo = vec3(1e9), hi = vec3(-1e9);
  float bobot = 0.0, dekat = 0.0;
  // Sembilan sampel: dengan lima silang, tepi miring dahan sesekali lolos dari kotak klip dan bergerigi, tetapi 1 ms lebih murah di 720p.
  for (int k = 0; k < TETANGGA; k++) {
    #if TETANGGA == 9
    ivec2 s = ivec2(k % 3, k / 3) - 1;
    #else
    ivec2 s = k == 0 ? ivec2(0) : k < 3 ? ivec2(k * 2 - 3, 0) : ivec2(0, k * 2 - 7);
    #endif
    ivec2 q = clamp(i + s, ivec2(0), batas);
    vec3 c = keY(mampat(min(texelFetch(tWarna, q, 0).rgb, vec3(6e4))));
    vec2 d = vec2(q) + 0.5 - p;
    float w = exp(-2.4 * dot(d, d));
    jumlah += c * w; bobot += w; dekat = max(dekat, w);
    m1 += c; m2 += c * c; lo = min(lo, c); hi = max(hi, c);
  }
  vec3 kini = jumlah / bobot;

  // Kedalaman terdekat di sekitar, supaya tepi siluet memakai gerak benda depannya.
  ivec2 pilih = clamp(i, ivec2(0), batas);
  float z = texelFetch(tDalam, pilih, 0).r;
  for (int k = 0; k < 4; k++) {
    ivec2 q = clamp(i + ivec2((k & 1) * 2 - 1, (k & 2) - 1), ivec2(0), batas);
    float zq = texelFetch(tDalam, q, 0).r;
    #ifdef DALAM_BALIK
    if (zq > z) { z = zq; pilih = q; }
    #else
    if (zq < z) { z = zq; pilih = q; }
    #endif
  }
  int id = clamp(int(texelFetch(tWarna, pilih, 0).a + 0.5) - 1, 0, ${MAKS_ID - 1});
  #ifdef DALAM_BALIK
  vec4 ndc = vec4(vUv * 2.0 - 1.0, z, 1.0);
  float jarak = dekatJauh.x * dekatJauh.y / (dekatJauh.x + z * (dekatJauh.y - dekatJauh.x));
  #else
  vec4 ndc = vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  float jarak = dekatJauh.x * dekatJauh.y / (dekatJauh.y - z * (dekatJauh.y - dekatJauh.x));
  #endif
  // Saat menumpang lift, semua yang sejangkauan (palang, dinding kabin) ikut bergeser dan berayun bersama wahananya;
  // geseran saja meleset hampir sepiksel per bingkai di rangka jendela, dan tepinya tak pernah sempat halus.
  bool menumpang = id == 0 && jarak < ikut;
  if (menumpang) id = ${MAKS_ID - 1};
  vec4 lalu = menumpang ? reproyeksiWahana * ndc : reproyeksi * ndc - geser[id] * dot(barisW, ndc);
  vec2 uvLalu = lalu.xy / lalu.w * 0.5 + 0.5, gerak = vUv - uvLalu;
  // Orang yang baru turun dari lapisan depan belum pernah masuk riwayat: di tempatnya masih salju di belakangnya.
  bool luar = potong > 0.5 || turun[id] > 0.5 || lalu.w <= 0.0 || any(lessThan(uvLalu, vec2(0.0))) || any(greaterThan(uvLalu, vec2(1.0)));

  vec3 hasil = kini;
  if (!luar) {
    vec3 h = keY(mampat(riwayat(uvLalu)));
    vec3 rata = m1 / float(TETANGGA), simpang = sqrt(max(m2 / float(TETANGGA) - rata * rata, 0.0));
    float cepat = length(gerak * ukOut);
    float lebar = (TETANGGA == 9 ? 1.0 : 1.16) * mix(1.25, 0.9, clamp(cepat / 12.0, 0.0, 1.0));
    vec3 a = max(lo, rata - lebar * simpang), b = min(hi, rata + lebar * simpang);
    vec3 tengah = (a + b) * 0.5, separuh = (b - a) * 0.5 + 1e-5, arah = h - tengah, u = abs(arah / separuh);
    float jauh = max(u.x, max(u.y, u.z));
    if (jauh > 1.0) h = tengah + arah / jauh;
    float a0 = campur * mix(0.35, 1.0, dekat);
    // Riwayat yang terus digeser mengabur searah geraknya; kamera rana cepat tidak, jadi saat bergerak riwayatnya lekas diganti.
    a0 = mix(a0, max(a0, 0.4), smoothstep(1.0, 10.0, cepat));
    hasil = mix(h, kini, a0);
  }
  // Satu piksel NaN dari bahan mana pun akan menetap di riwayat dan disebar bloom.
  hasil = max(mekar(dariY(hasil)), 0.0);
  oWarna = vec4(any(isnan(hasil)) ? vec3(0.0) : hasil, 1.0);
  oGerak = vec4(luar ? vec2(lalu.w > 0.0 && potong < 0.5 ? gerak : vec2(0.0)) : gerak, min(jarak, 6e4), float(id));
}`;

// Kedalaman adegan (bergeser jitter, resolusi internal) dibaca di resolusi keluaran. Bidang mulus diinterpolasi: kedalaman layar linear
// di bidang datar, jadi ski yang menempel di salju tidak berkedip; di tepi benda dipakai texel terdekat.
const GLSL_DALAM = `
uniform sampler2D tDalam;
uniform vec2 ukIn, jitter, dekatJauh;
float jarakDari(float z) {
  #ifdef DALAM_BALIK
  return dekatJauh.x * dekatJauh.y / (dekatJauh.x + z * (dekatJauh.y - dekatJauh.x));
  #else
  return dekatJauh.x * dekatJauh.y / (dekatJauh.y - z * (dekatJauh.y - dekatJauh.x));
  #endif
}
float dalamDi(vec2 uv) {
  vec2 p = uv * ukIn + jitter - 0.5, f = fract(p);
  ivec2 i = ivec2(floor(p)), batas = ivec2(ukIn) - 1;
  vec4 z = vec4(texelFetch(tDalam, clamp(i, ivec2(0), batas), 0).r, texelFetch(tDalam, clamp(i + ivec2(1, 0), ivec2(0), batas), 0).r,
    texelFetch(tDalam, clamp(i + ivec2(0, 1), ivec2(0), batas), 0).r, texelFetch(tDalam, clamp(i + 1, ivec2(0), batas), 0).r);
  float a = jarakDari(min(min(z.x, z.y), min(z.z, z.w))), b = jarakDari(max(max(z.x, z.y), max(z.z, z.w)));
  if (max(a, b) < min(a, b) * 1.08) return mix(mix(z.x, z.y, f.x), mix(z.z, z.w, f.x), f.y);
  return f.y < 0.5 ? (f.x < 0.5 ? z.x : z.y) : (f.x < 0.5 ? z.z : z.w);
}`;

const F_ISI_DALAM = `${KEPALA}${GLSL_DALAM}
out vec4 oWarna;
uniform vec4 kotak;
void main() { oWarna = vec4(0.0); gl_FragDepth = dalamDi(kotak.xy + vUv * kotak.zw); }`;

// Menumpuk orang dekat ke gambar; benda sejangkauan lengan dari lensa sedikit tidak fokus.
const F_TUMPUK = `${KEPALA}
out vec4 oWarna;
uniform sampler2D tDepan, tDalam, tLatar;
uniform vec2 dekatJauh, texel;
uniform vec4 kotak;
uniform float jari;
float kabur(vec2 uv) {
  float z = texture(tDalam, uv).r;
  #ifdef DALAM_BALIK
  float d = dekatJauh.x * dekatJauh.y / (dekatJauh.x + z * (dekatJauh.y - dekatJauh.x));
  #else
  float d = dekatJauh.x * dekatJauh.y / (dekatJauh.y - z * (dekatJauh.y - dekatJauh.x));
  #endif
  return 1.0 - smoothstep(0.35, 1.0, d);
}
void main() {
  vec2 j = jari * texel;
  float k = jari <= 0.0 ? 0.0 : max(kabur(vUv), max(max(kabur(vUv + vec2(j.x, 0.0)), kabur(vUv - vec2(j.x, 0.0))), max(kabur(vUv + vec2(0.0, j.y)), kabur(vUv - vec2(0.0, j.y)))));
  // Lensa tak pernah sejernih satu piksel: empat cicip setengah piksel melunakkan tepi seperti di berkas kamera.
  vec4 c = 0.25 * (texture(tDepan, vUv + vec2(0.45, 0.2) * texel) + texture(tDepan, vUv + vec2(-0.2, 0.45) * texel) + texture(tDepan, vUv - vec2(0.45, 0.2) * texel) + texture(tDepan, vUv - vec2(-0.2, 0.45) * texel));
  if (k > 0.02) {
    float n = 1.0;
    for (int i = 0; i < 14; i++) {
      float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 14.0);
      c += texture(tDepan, vUv + vec2(cos(a), sin(a)) * r * k * j); n += 1.0;
    }
    c /= n;
  }
  if (c.a < 0.002) discard;
  if (any(isnan(c))) discard;
  // Tepi dicampur menurut terang yang terlihat (akar luminans), bukan cahaya linear: kain gelap di depan salju terang
  // kalau dicampur linear baru menggelap di sampel terakhir, dan tepinya bertangga walau MSAA-nya benar.
  float s = clamp(1.0 - sqrt(luma(c.rgb / c.a) / max(luma(texture(tLatar, kotak.xy + vUv * kotak.zw).rgb), 1e-4)), -2.0, 1.0);
  oWarna = c * (2.0 - c.a * s) / (2.0 - s);
}`;

const F_CAP_DALAM = `${KEPALA}
out vec4 oWarna;
uniform sampler2D tDepan, tDalam;
uniform vec2 ukIn, jitter;
uniform vec4 kotak;
void main() {
  vec2 uv = ((gl_FragCoord.xy - jitter) / ukIn - kotak.xy) / kotak.zw;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) || texture(tDepan, uv).a < 0.4) discard;
  oWarna = vec4(0.0); gl_FragDepth = texture(tDalam, uv).r;
}`;

const F_BLUR = `${KEPALA}
out vec4 oWarna;
uniform sampler2D tWarna, tGerak, tEksposur;
uniform vec2 ukOut;
uniform float dt, kuat, bingkai;
void main() {
  vec4 g = texture(tGerak, vUv);
  // Rana otomatis: makin gelap adegan (eksposur besar), makin lama bukaan, dibatasi seperti video 30 fps.
  float t = clamp(texture(tEksposur, vec2(0.5)).g, 1.0 / 4000.0, 1.0 / 60.0);
  vec2 v = g.xy * clamp(t / max(dt, 1e-3), 0.0, 1.0) * kuat;
  float px = length(v * ukOut);
  v *= min(1.0, 48.0 / max(px, 1e-3)); px = min(px, 48.0);
  vec4 asal = texture(tWarna, vUv);
  if (px < 1.0) { oWarna = asal; return; }
  float n = clamp(ceil(px * 0.7), 3.0, float(SAMPEL));
  float geser = acak(gl_FragCoord.xy + 5.588238 * mod(bingkai, 64.0)) - 0.5;
  vec4 jumlah = vec4(0.0);
  for (float k = 0.0; k < n; k++) {
    vec2 uv = vUv + v * ((k + 0.5 + geser) / n - 0.5);
    vec4 gq = texture(tGerak, uv);
    // Benda tajam di depan (pemain yang diikuti kamera) tidak boleh luber ke latar yang melesat.
    float w = gq.a != g.a && gq.b < g.b - 0.3 ? 0.0 : 1.0;
    jumlah += vec4(texture(tWarna, uv).rgb, 1.0) * w;
  }
  // Blur pendek, dan piksel yang menempel di siluet pemain (banyak sampelnya ditolak), dikembalikan ke warna asal supaya tepi yang sudah dihaluskan TAA tidak bergerigi lagi.
  oWarna = jumlah.a > 0.0 ? vec4(mix(asal.rgb, jumlah.rgb / jumlah.a, smoothstep(1.0, 2.5, px) * smoothstep(0.35, 0.95, jumlah.a / n)), 1.0) : asal;
}`;

const F_TURUN = `${KEPALA}
out vec4 oWarna;
uniform sampler2D tSumber, tEksposur;
uniform vec2 langkah;
uniform float batas;
void main() {
  // Cakram matahari dibatasi: sinarnya digambar silau lensa, yang tidak padam begitu mataharinya lewat tepi bingkai.
  float e = texelFetch(tEksposur, ivec2(0), 0).r, atas = batas > 0.0 && e > 0.0 ? batas / e : 1e5;
  vec3 j = vec3(0.0);
  for (int k = 0; k < 4; k++) j += min(texture(tSumber, vUv + (vec2(k & 1, k >> 1) - 0.5) * 2.0 * langkah).rgb, vec3(atas));
  oWarna = vec4(j / 4.0, 1.0);
}`;

// Bagian cakram matahari yang tampak (awan, gunung, pohon, orang menutupinya), dihaluskan waktu; di luar bingkai nilai terakhir dipertahankan.
// g = pajanan yang ditutup karenanya: naik turun pelan, jadi matahari di sela pohon atau di tepi bingkai tidak membuat gambar berdenyut.
const F_SURYA = `${KEPALA}
out vec4 oWarna;
uniform sampler2D tAdegan, tLalu, tEksposur;
uniform vec2 titik, jari;
uniform float dt, potong, masuk;
void main() {
  float e = texelFetch(tEksposur, ivec2(0), 0).r, v = 0.0, n = 0.0;
  vec2 lalu = texelFetch(tLalu, ivec2(0), 0).rg;
  if (potong > 0.5 || !(lalu.r >= 0.0)) lalu.r = 1.0; // juga bila bukan bilangan
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996;
    vec2 p = titik + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 12.0) * jari;
    if (any(lessThan(p, vec2(0.0))) || any(greaterThan(p, vec2(1.0)))) continue;
    v += smoothstep(15.0, 60.0, luma(texture(tAdegan, p).rgb) * e); n += 1.0;
  }
  float t = n > 0.0 && v >= 0.0 ? mix(v / n, lalu.r, potong > 0.5 ? 0.0 : exp(-dt / 0.15)) : lalu.r; // v bukan bilangan: pakai ukuran terakhir
  oWarna = vec4(t, mix(t * masuk, lalu.g, potong > 0.5 || !(lalu.g >= 0.0) ? 0.0 : exp(-dt / 0.7)), 0.0, 1.0);
}`;

const F_NAIK = `${KEPALA}
out vec4 oWarna;
uniform sampler2D tSumber;
uniform vec2 langkah;
uniform float bobot;
void main() {
  vec3 j = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
    j += texture(tSumber, vUv + vec2(x, y) * langkah).rgb * float((2 - abs(x)) * (2 - abs(y)));
  oWarna = vec4(j / 16.0, bobot);
}`;

// r = eksposur yang sudah menyesuaikan, g = rana otomatis (detik), ba = nisbah merah/hijau dan biru/hijau bagian terang untuk keseimbangan putih.
const F_EKSPOSUR = `${KEPALA}
out vec4 oWarna;
uniform sampler2D tSumber, tLalu, tSurya;
uniform float dt, potong, komp;
void main() {
  ivec2 uk = textureSize(tSumber, 0);
  float jumlah = 0.0, bobot = 0.0;
  for (int y = 0; y < uk.y; y++) for (int x = 0; x < uk.x; x++) {
    vec2 q = (vec2(x, y) + 0.5) / vec2(uk) - vec2(0.5, 0.42);
    float w = exp(-3.0 * dot(q, q));
    jumlah += log(max(luma(texelFetch(tSumber, ivec2(x, y), 0).rgb), 1e-5)) * w; bobot += w;
  }
  float rata = exp(jumlah / bobot), tinggi = 0.0;
  vec3 terang = vec3(rata * 0.02);
  bobot = 0.0;
  for (int y = 0; y < uk.y; y++) for (int x = 0; x < uk.x; x++) {
    vec2 q = (vec2(x, y) + 0.5) / vec2(uk) - vec2(0.5, 0.42);
    float w = exp(-3.0 * dot(q, q)), l;
    vec3 c = texelFetch(tSumber, ivec2(x, y), 0).rgb;
    l = min(luma(c), rata * 5.0);
    tinggi += l * l * l * l * w; bobot += w;
    // Putih diambil dari salju di bagian bawah bingkai, bukan dari matahari, awan, atau jaket.
    float jenuh = 1.0 - min(c.r, min(c.g, c.b)) / max(max(c.r, max(c.g, c.b)), 1e-5);
    terang += c * l * w * (1.0 - smoothstep(0.3, 0.55, jenuh)) * exp(-3.0 * (float(y) + 0.5) / float(uk.y)) * (1.0 - smoothstep(2.0, 4.0, luma(c) / rata));
  }
  tinggi = pow(tinggi / bobot, 0.25);
  // Kamera menjaga bagian terang (salju) tetap putih bertekstur; rata-rata hanya ikut mengangkat adegan gelap.
  // Paling banyak 1,2 kali kunci terang, supaya salju di luar kabin atau di balik hutan gelap tidak hangus.
  // Bingkai tanpa cahaya sama sekali bukan ukuran: nilai lama dipertahankan. Nilai lama yang tak wajar atau bukan bilangan diabaikan.
  vec4 dulu = texelFetch(tLalu, ivec2(0), 0);
  float lalu = dulu.r > 0.0 && dulu.r < 1e3 ? dulu.r : 0.0;
  float tutup = texelFetch(tSurya, ivec2(0), 0).g; tutup = tutup >= 0.0 ? tutup : 0.0; // bukan bilangan: F_SURYA dan eksposur saling membaca, jadi keduanya bisa terkunci
  float sasaran = tinggi > 1e-3 ? min(exp(mix(log(KUNCI_TERANG / tinggi), log(KUNCI_RATA / rata), 0.30)), 1.2 * KUNCI_TERANG / tinggi) * komp * exp2(-0.18 * tutup) : lalu; // melawan matahari kamera menutup, orangnya mendekati siluet
  float e = potong > 0.5 || !(lalu > 0.0) ? sasaran : exp(mix(log(lalu), log(sasaran), 1.0 - exp(-dt * (sasaran > lalu ? 1.6 : 2.6))));
  vec2 nisbah = clamp(terang.rb / max(terang.g, 1e-6), 0.4, 2.5);
  if (!(tinggi > 1e-3)) nisbah = vec2(1.0);
  if (potong < 0.5 && dulu.b > 0.0 && dulu.a > 0.0) nisbah = mix(dulu.ba, nisbah, tinggi > 1e-3 ? 1.0 - exp(-dt * 0.8) : 0.0);
  oWarna = vec4(e, SKALA_RANA * e * e, nisbah);
}`;

// Lintasan terakhir: lensa (tong, warna tepi, tetes, silau), penajaman, nada, warna, derau sensor.
const F_AKHIR = `${KEPALA}
out vec4 oWarna;
uniform sampler2D tWarna, tBloom, tEksposur, tDerau, tSurya, tPemain;
uniform vec4 tetes[${MAKS_TETES}], kotakPemain;
uniform vec3 putih, surya;
uniform vec2 ukOut, geserDerau;
uniform int jumlahTetes;
uniform float pemain, seimbang, bloom, vinyet, aspek, saturasi, distorsi, tajam, derau, hitam;

// Kurva Uchimura (Gran Turismo): kaki lembut, tengah lurus, bahu halus seperti berkas kamera.
vec3 kurva(vec3 x) {
  const float P = 1.0, a = 1.08, m = 0.20, l = 0.42, c = 1.30;
  float l0 = (P - m) * l / a, S0 = m + l0, S1 = m + a * l0, C2 = a * P / (P - S1);
  vec3 w0 = 1.0 - smoothstep(vec3(0.0), vec3(m), x), w2 = step(vec3(m + l0), x), w1 = 1.0 - w0 - w2;
  return m * pow(max(x, 0.0) / m, vec3(c)) * w0 + (m + a * (x - m)) * w1 + (P - (P - S1) * exp(-C2 * (x - S0) / P)) * w2;
}
void main() {
  vec2 q = (vUv - 0.5) * vec2(aspek, 1.0);
  float r2 = dot(q, q) / (0.25 * (aspek * aspek + 1.0));
  // Tong: tengah diperbesar, sudut tetap di sudut supaya tak ada tepi kosong.
  vec2 uv = 0.5 + (vUv - 0.5) * (1.0 + distorsi * r2) / (1.0 + distorsi), px = 1.0 / ukOut;
  // Tetes di kaca jauh di luar fokus: bercak lebar tanpa tepi, tanpa pembiasan.
  float basah = 0.0;
  for (int k = 0; k < jumlahTetes; k++) {
    vec2 d = (vUv - tetes[k].xy) * vec2(aspek, 1.0) / tetes[k].z;
    basah += (1.0 - basah) * tetes[k].w * exp(-0.4 * dot(d, d));
  }
  vec4 ukur = texture(tEksposur, vec2(0.5));
  float e = ukur.r;
  // Keseimbangan putih otomatis yang setengah jalan: salju siang nyaris netral, senja tetap berwarna.
  vec3 imbang = vec3(pow(1.0 / ukur.b, seimbang), 1.0, pow(0.975 / ukur.a, seimbang));
  imbang /= luma(imbang);
  vec2 ca = (vUv - 0.5) * r2 * 0.0011;
  vec3 c = texture(tWarna, uv).rgb, c0 = c;
  c.r = texture(tWarna, uv + ca).r; c.b = texture(tWarna, uv - ca).b;

  // Penajaman di ruang terang yang sudah termampat. Di siluet berkontras tinggi sisi gelapnya dibiarkan (garis hitam membuat gerigi),
  // sisi terangnya mendapat garis terang tipis seperti pucuk pohon lawan langit di rekaman kamera aksi.
  vec4 t = vec4(luma(texture(tWarna, uv + vec2(px.x, 0.0)).rgb), luma(texture(tWarna, uv - vec2(px.x, 0.0)).rgb),
    luma(texture(tWarna, uv + vec2(0.0, px.y)).rgb), luma(texture(tWarna, uv - vec2(0.0, px.y)).rgb)) * e;
  float y = luma(c0) * e;
  t = t / (0.7 + t); y = y / (0.7 + y);
  float lo = min(y, min(min(t.x, t.y), min(t.z, t.w))), hi = max(y, max(max(t.x, t.y), max(t.z, t.w)));
  float kuat = tajam * (1.0 - 0.9 * smoothstep(0.03, 0.12, hi - lo));
  // Gerigi yang lolos dari TAA (palang kursi, menara, pucuk pohon yang bergerak) diratakan sepanjang tepinya, tidak melintanginya.
  vec2 lereng = vec2(t.x - t.y, t.z - t.w);
  float tegas = length(lereng), rata = smoothstep(0.10, 0.28, tegas) * smoothstep(0.35, 0.8, tegas / max(hi - lo, 1e-3));
  if (rata > 0.01) {
    vec2 a = vec2(-lereng.y, lereng.x) / tegas * px;
    vec4 j = vec4(c, 1.0) / (0.7 + luma(c) * e);
    for (int i = 0; i < 4; i++) { vec3 n = texture(tWarna, uv + a * (i < 2 ? 0.9 : 2.3) * (i % 2 == 0 ? 1.0 : -1.0)).rgb; j += vec4(n, 1.0) * (i < 2 ? 1.0 : 0.7) / (0.7 + luma(n) * e); }
    c = mix(c, j.rgb / j.a, rata);
  }
  float beda = y * 4.0 - t.x - t.y - t.z - t.w;
  float yb = clamp(y + clamp(beda * (beda > 0.0 ? tajam : kuat), -0.09, 0.07), lo * 0.94, hi + mix(0.02, 0.06, smoothstep(0.06, 0.2, hi - lo)));
  yb = clamp(yb, 0.0, 0.97);
  c *= (yb / (1.0 - yb)) / max(y / max(1.0 - y, 0.03), 1e-4);

  vec3 kabur = texture(tBloom, uv).rgb;
  if (basah > 0.0) c += max(kabur * 1.08 - c, 0.0) * 0.4 * basah; // hanya menerangkan: isi tetes tak pernah lebih gelap dari latarnya
  c = mix(c, kabur, bloom);
  if (surya.z > 0.0) {
    // Silau lensa, dalam satuan eksposur: selapis tipis di seluruh bingkai, pendar lebar di sekitar mataharinya, dan sensor hangus
    // yang pinggirnya melebar tak rata mengikuti goresan lensa. surya.xy boleh jauh di luar bingkai.
    vec2 s = (vUv - surya.xy) * vec2(aspek, 1.0);
    float arah = atan(s.y, s.x), berkas = 0.5 + 0.28 * sin(arah * 5.0 + 0.7) * sin(arah * 2.0 + 2.1) + 0.22 * sin(arah * 11.0 + 4.0) * sin(arah * 3.0 + 0.4);
    c += vec3(ukur.b * 1.06, 1.0, ukur.a * 0.84) / e * surya.z * texelFetch(tSurya, ivec2(0), 0).r * (0.010 + 0.085 * exp(-2.8 * length(s)) + 0.9 * exp(-17.0 * length(s) / (0.5 + 1.1 * berkas * berkas)));
  }
  c = kurva(c * e * putih * imbang * (1.0 - vinyet * smoothstep(0.15, 1.15, length(q))));
  float l = luma(c);
  c = mix(vec3(l), c, saturasi);
  // Bayangan jatuh ke hitam keunguan: kontras berkas kamera menekan kaki kurva, dan warna sensornya di sana hampir hilang.
  // Kain yang jelas berwarna tetap berwarna di tempat teduh; yang menuju ungu itu yang kusam: pohon, batu, sela-sela.
  float puncak = max(c.r, max(c.g, c.b)), rona = (puncak - min(c.r, min(c.g, c.b))) / max(puncak, 1e-4);
  c = mix(c, l * vec3(1.12, 0.86, 1.36), 25.0 * hitam * (1.0 - smoothstep(0.004, 0.05, l)) * (1.0 - smoothstep(0.45, 0.75, rona)));
  c *= mix(l / max(l + hitam, 1e-4), 1.0, smoothstep(0.03, 0.3, l)); // terang salju tidak ikut turun
  c = clamp(c, 0.0, 1.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  vec3 n = texture(tDerau, gl_FragCoord.xy / 128.0 / 1.15 + geserDerau).rgb - 0.5;
  vec3 nk = texture(tDerau, gl_FragCoord.xy / 128.0 / 3.1 + geserDerau.yx).rgb - 0.5;
  float gelap = mix(1.0, 0.28, smoothstep(0.05, 0.95, luma(c)));
  c += (n.g * 0.75 + nk.g * 0.45 + (nk - nk.g) * vec3(0.55, 0.1, 0.75)) * derau * gelap;
  // Alfa = 1 dikurangi cakupan badan pemain; hanya rekaman.js yang membacanya.
  vec2 k = (uv - kotakPemain.xy) / kotakPemain.zw;
  float badan = pemain > 0.0 && k == clamp(k, 0.0, 1.0) ? texture(tPemain, k).a * pemain : 0.0;
  oWarna = vec4(c + (acak(gl_FragCoord.yx) - 0.5) / 255.0, 1.0 - badan);
}`;

// Derau berdistribusi kira-kira normal (jumlah tiga acak), RGB lepas satu sama lain.
function buatDerau() {
  const n = 128, data = new Uint8Array(n * n * 4);
  let s = 1234567;
  const acak = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < data.length; i++) data[i] = ((acak() + acak() + acak()) / 3) * 255;
  const t = new DataTexture(data, n, n);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

// Penguatan RGB terakhir. Jernih: salju siang sedikit biru seperti klip asli. Saku tetap: tabel nada rekaman.js diukur dari masukan ini.
const PUTIH = { saku: new Vector3(1.005, 0.985, 1.005), jernih: new Vector3(0.95, 0.985, 1.07) };
export function buatPasca({ renderer, mutu = 'tinggi', rupa = 'jernih' }) {
  const m = { ...MUTU_PASCA.tinggi, ...(typeof mutu === 'string' ? MUTU_PASCA[mutu] : mutu) };
  const atur = {
    skala: m.skala, taa: true, blurGerak: 1, bloom: 0.045, silau: 1, vinyet: 0.04, distorsi: 0.30, penajaman: 0.32,
    derau: 0.055, hitam: 0.03, lensa: 1, jarakDepan: 25, saturasi: 1.12, kompensasi: 1, lebarSaku: 960, seimbang: 0.75,
  };
  const balik = renderer.capabilities.reversedDepthBuffer === true;
  const quad = new FullScreenQuad(null);
  const buatMaterial = (fragmentShader, uniform, defines = {}) => new RawShaderMaterial({
    glslVersion: GLSL3, vertexShader: VERTEKS, fragmentShader, defines, depthTest: false, depthWrite: false, blending: NoBlending,
    uniforms: Object.fromEntries(Object.entries(uniform).map(([k, value]) => [k, { value }])),
  });
  const buatRT = (l, t, opsi = {}) => new WebGLRenderTarget(l, t, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, ...opsi });

  let L = 1, T = 1, adegan, dua, blur, bloomTurun = [], putaran = 0, bingkai = 0, mulai = true;
  const [eksposur, surya] = [0, 1].map(() => [0, 1].map(() => buatRT(1, 1, { minFilter: NearestFilter, magFilter: NearestFilter })));
  const tDerau = buatDerau(), rekaman = buatRekaman({ renderer, tDerau });
  let saku = rupa === 'saku', kanvas = [1, 1];

  const geser = Array.from({ length: MAKS_ID }, () => new Vector4(0, 0, 0, 0)); // bawaan three (0,0,0,1) menggeser w
  const tetes = Array.from({ length: MAKS_TETES }, () => new Vector4(0, 0, 0, 0));
  const mTaa = buatMaterial(F_TAA, {
    tWarna: null, tDalam: null, tRiwayat: null, tEksposur: null, ukIn: new Vector2(), ukOut: new Vector2(), jitter: new Vector2(), dekatJauh: new Vector2(),
    reproyeksi: new Matrix4(), reproyeksiWahana: new Matrix4(), barisW: new Vector4(), geser, turun: new Array(MAKS_ID).fill(0), campur: 0.1, potong: 1, ikut: 0,
  }, { ...(balik ? { DALAM_BALIK: 1 } : {}), TETANGGA: m.tetangga });
  const mBlur = buatMaterial(F_BLUR, { tWarna: null, tGerak: null, tEksposur: null, ukOut: new Vector2(), dt: 1 / 30, kuat: 1, bingkai: 0 }, { SAMPEL: m.sampelBlur });
  const mTurun = buatMaterial(F_TURUN, { tSumber: null, tEksposur: null, langkah: new Vector2(), batas: 0 });
  const mNaik = buatMaterial(F_NAIK, { tSumber: null, langkah: new Vector2(), bobot: 0.6 });
  mNaik.blending = NormalBlending;
  mNaik.transparent = true;
  const mEksposur = buatMaterial(F_EKSPOSUR, { tSumber: null, tLalu: null, tSurya: null, dt: 0, potong: 1, komp: 1 }, { KUNCI_TERANG: '0.44', KUNCI_RATA: '0.20', SKALA_RANA: '0.0063' });
  const mSurya = buatMaterial(F_SURYA, { tAdegan: null, tLalu: null, tEksposur: null, titik: new Vector2(), jari: new Vector2(), dt: 0, potong: 1, masuk: 0 });
  const mAkhir = buatMaterial(F_AKHIR, {
    tWarna: null, tBloom: null, tEksposur: null, tSurya: null, tPemain: null, kotakPemain: new Vector4(), pemain: 0, tDerau, tetes, jumlahTetes: 0, putih: PUTIH.saku, surya: new Vector3(),
    ukOut: new Vector2(), geserDerau: new Vector2(), seimbang: 0, bloom: 0, vinyet: 0, aspek: 1, saturasi: 1, distorsi: 0, tajam: 0, derau: 0, hitam: 0,
  });

  const D = balik ? { DALAM_BALIK: 1 } : {};
  const mIsi = buatMaterial(F_ISI_DALAM, { tDalam: null, ukIn: new Vector2(), jitter: new Vector2(), dekatJauh: new Vector2(), kotak: new Vector4() }, D);
  mIsi.depthTest = mIsi.depthWrite = true; mIsi.depthFunc = AlwaysDepth;
  const mTumpuk = buatMaterial(F_TUMPUK, { tDepan: null, tDalam: null, tLatar: null, kotak: new Vector4(), dekatJauh: new Vector2(), texel: new Vector2(), jari: 2 }, D);
  Object.assign(mTumpuk, { transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
  const mCapDalam = buatMaterial(F_CAP_DALAM, { tDepan: null, tDalam: null, ukIn: new Vector2(), jitter: new Vector2(), kotak: new Vector4() });
  mCapDalam.depthTest = mCapDalam.depthWrite = true; mCapDalam.depthFunc = AlwaysDepth; mCapDalam.colorWrite = false;

  const materi = [mTaa, mBlur, mTurun, mNaik, mEksposur, mSurya, mAkhir, mIsi, mTumpuk, mCapDalam, ...rekaman.materi];

  // Uniform yang dipakai material efek (partikel) untuk menguji kedalaman dan memanjang sepanjang gerak kamera.
  const uniform = {
    tDalam: { value: null }, ukuranDalam: { value: new Vector2() }, ukuranLayar: { value: new Vector2() }, dekatJauh: { value: new Vector2() },
    vpLalu: { value: new Matrix4() }, ranaDt: { value: new Vector2(1 / 30, 1) }, tEksposur: { value: null },
  };

  // --- Penanda benda bergerak: id ditulis ke stensil saat benda digambar, lalu dicap ke alfa warna. ---
  const bertanda = new Map();
  const capAdegan = new Scene();
  const capKamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const capGeometri = new PlaneGeometry(2, 2);
  function buatCap(id) {
    const material = new MeshBasicMaterial({
      color: 0, opacity: 1, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: ZeroFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: ZeroFactor,
      stencilWrite: true, stencilRef: id, stencilFunc: EqualStencilFunc, stencilZPass: KeepStencilOp,
    });
    material.onBeforeCompile = (s) => {
      s.uniforms.nilaiId = { value: id + 1 };
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float nilaiId;\nvoid main() {').replace('#include <dithering_fragment>', 'gl_FragColor.a = nilaiId;');
    };
    const mesh = new Mesh(capGeometri, material);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    capAdegan.add(mesh);
    return mesh;
  }
  const _v = new Vector3(), _v4 = new Vector4(), _w4 = new Vector4();

  function tandai(objek, titik, { jari = 1.6, perekam = false } = {}) {
    if (bertanda.has(objek)) return;
    const dipakai = new Set([...bertanda.values()].map((b) => b.id));
    let id = 1;
    while (dipakai.has(id)) id++;
    if (id >= MAKS_ID - 1) return; // shortcut: di atas 62 benda, sisanya hanya memakai gerak kamera sampai ada id lowong dan tandai() dipanggil lagi.
    const lepasan = [], jala = [];
    objek.traverse((o) => {
      if (!o.isMesh) return;
      jala.push(o);
      const lama = o.onBeforeRender, urutan = o.renderOrder;
      // Material bisa dipakai banyak pemain dan berganti menurut jaraknya, jadi stensil dipasang per gambar, bukan per material.
      o.onBeforeRender = function (r, s, k, g, mat, grup) {
        mat.stencilWrite = true; mat.stencilFunc = AlwaysStencilFunc; mat.stencilZPass = ReplaceStencilOp; mat.stencilRef = id;
        lama.call(this, r, s, k, g, mat, grup);
      };
      // Digambar sesudah benda buram lain (medan memakai urutan 5) supaya stensil tidak tertinggal di piksel yang kemudian tertutup.
      o.renderOrder = urutan + 6;
      lepasan.push(() => { o.onBeforeRender = lama; o.renderOrder = urutan; });
    });
    const ambil = titik ?? (() => _v.setFromMatrixPosition(objek.matrixWorld).toArray());
    bertanda.set(objek, { id, titik: ambil, jari, perekam, lalu: null, cap: buatCap(id), lepasan, jala, depan: false, depanLalu: false });
  }
  function lepas(objek) {
    const b = bertanda.get(objek);
    if (!b) return;
    b.lepasan.forEach((f) => f());
    for (const o of b.jala) o.layers.set(0);
    b.cap.material.dispose();
    capAdegan.remove(b.cap);
    geser[b.id].set(0, 0, 0, 0);
    mTaa.uniforms.turun.value[b.id] = 0;
    bertanda.delete(objek);
  }

  // --- Orang dekat: lapisan sendiri, tidak terlihat oleh lintasan utama kecuali oleh peta bayangannya ---
  const LAPIS = 1, LAPIS_BIT = 1 << LAPIS;
  const bayang = renderer.shadowMap, bayangAsli = bayang.render;
  bayang.render = function (lampu, scene, kamera) {
    if (kamera.layers.mask === LAPIS_BIT) return; // petanya sudah digambar lintasan utama
    const lama = kamera.layers.mask;
    kamera.layers.mask |= LAPIS_BIT;
    bayangAsli.call(this, lampu, scene, kamera);
    kamera.layers.mask = lama;
  };
  const isiDalam = new Mesh(capGeometri, mIsi);
  isiDalam.frustumCulled = false; isiDalam.renderOrder = -1000; isiDalam.layers.set(LAPIS); isiDalam.matrixAutoUpdate = false;
  // Target MSAA sebatas kotak orangnya, tiap sisinya dibulatkan ke anak tangga supaya dipakai ulang dari frame ke frame. Tangga yang lebih
  // rapat membuat ulang target beberapa kali per detik; yang lebih jarang, atau bujur sangkar, memperluas piksel yang dibayar GPU.
  const depan = new Map(), MAKS_TARGET = 32, MAKS_LUAS = 3; // buah, dan kali luas layar
  const tangga = (n, batas) => { let u = 48; while (u < n) u = Math.ceil((u * 1.7) / 16) * 16; return Math.min(u, batas); };
  function targetDepan(w, h, khusus) {
    const kunci = `${w}x${h}${khusus ? ' pemain' : ''}`;
    let rt = depan.get(kunci);
    if (rt) depan.delete(kunci); // dipasang lagi di ujung: yang paling lama tak dipakai ada di depan
    else {
      rt = buatRT(w, h, { depthBuffer: true, samples: 4 });
      rt.depthTexture = new DepthTexture(w, h, UnsignedIntType);
    }
    rt.bingkai = bingkai;
    depan.set(kunci, rt);
    let luas = 0;
    for (const { width, height } of depan.values()) luas += width * height;
    for (const [k, tua] of depan) {
      if (tua.bingkai === bingkai || (depan.size <= MAKS_TARGET && luas <= MAKS_LUAS * L * T)) break; // yang dipakai bingkai ini tidak digusur: tPemain masih dibaca
      if (depan.size <= MAKS_TARGET && tua.width * tua.height < 0.1 * L * T) continue; // yang kecil hampir tak memakan memori, tetapi paling sering dipakai lagi
      luas -= tua.width * tua.height; tua.depthTexture.dispose(); tua.dispose(); depan.delete(k);
    }
    return rt;
  }
  // Ruas badan [tulang, titik kanonik a, titik b, jari-jari] untuk kotak layar. Matriks tulang dibaca dari uniform bahan karakter.
  const RUAS = [];
  for (const [m, t] of [[1, 0], [-1, 7]]) {
    RUAS.push([7 + t, [0.4 * m, 1.26, 0.01], [0.58 * m, 1.08, 0], 0.12], [8 + t, [0.58 * m, 1.08, 0], [0.68 * m, 0.98, 0], 0.1]);
    RUAS.push([10 + t, [0.1 * m, 0.53, 0], [0.1 * m, 0.05, 0], 0.16]);
  }
  for (const i of [29, 30]) RUAS.push([i, [0, 0, -0.95], [0, 0, 0.85], 0.1]);
  for (const i of [31, 32]) RUAS.push([i, [0, 0.1, 0], [0, -1.15, 0], 0.07]);
  for (const [m, i] of [[1, 6], [-1, 13]]) RUAS.push([i, [0.19 * m, 1.47, 0], [0.4 * m, 1.26, 0], 0.16]);
  RUAS.push([0, [0, 0.9, 0], [0, 1.1, 0], 0.3], [2, [0, 1.27, 0], [0, 1.45, 0], 0.32], [4, [0, 1.62, 0], [0, 1.8, 0], 0.18]);
  const kotak = [0, 0, 0, 0];
  const _p = [0, 0, 0], _q = [0, 0, 0], LENSA = 0.12; // m, bidang dekat kamera
  const keKlip = (o, x, y, z) => { const e = vp.elements; for (let c = 0; c < 3; c++) { const i = c === 2 ? 3 : c; o[c] = e[i] * x + e[i + 4] * y + e[i + 8] * z + e[i + 12]; } return o; }; // [x, y, w]
  // Ruas p-q (ruang klip) setebal jari ke kotak ndc. Dipotong tepat di tepi layar dan bidang lensa: ujungnya bisa jauh di luar sementara tengahnya terlihat.
  function masuk(p, q, jari, utuh = false) {
    // Badan orang lain yang menembus bidang lensa bisa menutupi layar mana pun.
    if (utuh && Math.min(p[2], q[2]) < jari + 0.1 && Math.max(p[2], q[2]) > -jari - 0.1) { kotak[0] = kotak[1] = -1; kotak[2] = kotak[3] = 1; return; }
    let t0 = 0, t1 = 1;
    for (let n = 0; n < 5; n++) {
      const c = n >> 1, g = n & 1 ? -1 : 1, r = n < 4 ? jari * Math.hypot(1, proyeksi.elements[c * 5]) : jari - LENSA;
      const a = p[2] + r + (n < 4 ? g * p[c] : 0), b = q[2] + r + (n < 4 ? g * q[c] : 0);
      if (a < 0 && b < 0) return;
      if (a < 0) t0 = Math.max(t0, a / (a - b)); else if (b < 0) t1 = Math.min(t1, a / (a - b));
    }
    if (t0 > t1) return;
    const dekat = Math.min(t1, Math.max(t0, (jari + LENSA - p[2]) / (q[2] - p[2]) || 0)); // di sini bolanya mulai menembus bidang lensa
    for (const t of [t0, dekat, t1]) {
      const w = p[2] + (q[2] - p[2]) * t;
      for (let c = 0; c < 2; c++) {
        const x = p[c] + (q[c] - p[c]) * t, f = proyeksi.elements[c * 5], r = jari * f;
        let min, maks;
        if (w < jari + LENSA) { min = Math.min((x - r) / LENSA, (x - r) / (w + jari)); maks = Math.max((x + r) / LENSA, (x + r) / (w + jari)); }
        else { const n = w * w - jari * jari, d = jari * Math.sqrt(x * x + f * f * n); min = (x * w - d) / n; maks = (x * w + d) / n; } // garis singgung bola dari lensa
        kotak[c] = Math.min(kotak[c], min); kotak[c + 2] = Math.max(kotak[c + 2], maks);
      }
    }
  }
  // Kotak ndc -> [x, y, lebar, tinggi] piksel targetnya, atau null bila di luar layar.
  function petakTarget() {
    const x0 = Math.max(0, Math.floor((kotak[0] * 0.5 + 0.5) * L) - 2), y0 = Math.max(0, Math.floor((kotak[1] * 0.5 + 0.5) * T) - 2);
    const x1 = Math.min(L, Math.ceil((kotak[2] * 0.5 + 0.5) * L) + 2), y1 = Math.min(T, Math.ceil((kotak[3] * 0.5 + 0.5) * T) + 2);
    if (x1 <= x0 || y1 <= y0) return null;
    const w = tangga(x1 - x0, L), h = tangga(y1 - y0, T);
    return [Math.min(x0, L - w), Math.min(y0, T - h), w, h];
  }
  const luasTarget = () => { const p = petakTarget(); return p ? (p[2] * p[3]) / (L * T) : 0; };
  const luasKotak = () => Math.max(0, Math.min(1, kotak[2]) - Math.max(-1, kotak[0])) * Math.max(0, Math.min(1, kotak[3]) - Math.max(-1, kotak[1])) / 4; // bagian layar
  // Badan dan kepala perekam tidak digambar, dan lengannya kadang tidak (perekam.js). Sisanya digambar per bagian: tangan kanan, tangan kiri,
  // dan tungkainya; satu kotak untuk semuanya bisa selebar layar.
  const SEMUA = RUAS.map((_, i) => i), BAGIAN = [[0, 1, 8, 10], [3, 4, 9, 11], [2, 5, 6, 7]], PEREKAM = BAGIAN.flat();
  function kotakOrang(b, objek, x, y, z, ruas = !b.perekam ? SEMUA : objek.userData.tanpaLengan ? BAGIAN[2] : PEREKAM) {
    kotak[0] = kotak[1] = 1; kotak[2] = kotak[3] = -1;
    const w = keKlip(_p, x, y, z)[2];
    if (w < -2) return;
    const baris = b.jala[0] && renderer.properties.get(b.jala[0].material).uniforms?.uTulang?.value;
    if (!baris) { if (w > 2.2) masuk(_p, _p, 1.75); else { kotak[0] = kotak[1] = -1; kotak[2] = kotak[3] = 1; } return; }
    const e = objek.matrixWorld.elements;
    const diDunia = (o, i, [u, v, s]) => keKlip(o, e[12] + baris[i] * u + baris[i + 1] * v + baris[i + 2] * s + baris[i + 3], e[13] + baris[i + 4] * u + baris[i + 5] * v + baris[i + 6] * s + baris[i + 7],
      e[14] + baris[i + 8] * u + baris[i + 9] * v + baris[i + 10] * s + baris[i + 11]);
    for (const n of ruas) { const [i, p, q, jari] = RUAS[n]; masuk(diDunia(_p, i * 12, p), diDunia(_q, i * 12, q), jari, !b.perekam); }
  }
  // Satu lintasan tambahan (±0,7 ms) semahal kotak seluas seperenam layar: bagian yang berdekatan digambar sekali jalan.
  function bagianPerekam(b, objek) {
    if (objek.userData.tanpaLengan) return [BAGIAN[2]];
    kotakOrang(b, objek, ...b.titik());
    let batas = luasTarget() + 0.15;
    for (const ruas of BAGIAN) { kotakOrang(b, objek, ...b.titik(), ruas); const l = luasTarget(); if (l > 0) batas -= l + 0.15; }
    return batas < 0 ? [PEREKAM] : BAGIAN;
  }
  const _c = [0, 0, 0], urut = [], lampu = [];
  const MAKS_DEPAN = 3, LUAS_DEPAN = 0.1, LUAS_PEMAIN = 0.35; // orang sekaligus; bagian layar. Nada baju rupa saku butuh cakupan badan pemain, juga dari dekat.
  let adeganSiap = null;
  function pilihDepan(scene, kamera, pemain) {
    if (scene !== adeganSiap) {
      adeganSiap = scene;
      scene.traverse((o) => { if (o.isLight) { o.layers.enable(LAPIS); lampu.push(o); } });
      scene.add(isiDalam);
    }
    const c = kamera.matrixWorld.elements;
    _c[0] = c[12]; _c[1] = c[13]; _c[2] = c[14]; urut.length = 0;
    for (const [objek, b] of bertanda) {
      const [x, y, z] = b.titik(), d = Math.hypot(x - c[12], y - c[13], z - c[14]);
      // Pudar ber-dither (bayangan rekor) butuh TAA.
      let ya = atur.taa && objek.visible && d < atur.jarakDepan + (b.depan ? 2 : 0) && !b.jala[0]?.material.alphaHash;
      if (ya) { kotakOrang(b, objek, x, y, z); ya = kotak[2] > kotak[0] && kotak[3] > kotak[1]; }
      if (ya && !b.perekam) {
        // Orang yang menutupi sebagian besar layar (antrean lift) mahal di MSAA dan nyaris diam terhadap lensa: TAA cukup.
        const luas = luasKotak();
        const batas = saku && objek === pemain ? LUAS_PEMAIN : LUAS_DEPAN;
        ya = luas < batas * (b.depan ? 1.25 : 1);
        // Bobot nada baju pudar sebelum orangnya pindah lapisan, supaya warnanya tak melompat.
        b.bobot = Math.min(1, Math.max(0, (batas - luas) / 0.03)) * Math.min(1, Math.max(0, (atur.jarakDepan - d) / 4));
      }
      if (ya) urut.push({ objek, b, d }); else pindahLapis(b, false);
    }
    urut.sort((p, q) => q.d - p.d);
    // Yang terjauh mengalah, kecuali pemain: tepi dan nada bajunya akan melompat.
    while (urut.length > MAKS_DEPAN) pindahLapis(urut.splice(urut[0].objek === pemain ? 1 : 0, 1)[0].b, false);
    for (const { b } of urut) pindahLapis(b, true);
  }
  function pindahLapis(b, ya) {
    if (ya === b.depan) return;
    b.depan = ya;
    for (const o of b.jala) o.layers.set(ya ? LAPIS : 0);
  }
  const potongan = new Matrix4(), warnaHapus = new Color();
  // Satu orang satu kotak, dari yang terjauh: kedalaman tiap orang dicap ke adegan sehingga yang berikutnya tertutup dengan benar.
  function gambarDepan(scene, kamera, jx, jy, pemain) {
    mAkhir.uniforms.pemain.value = 0;
    // Hanya lampu dan orangnya yang ditelusuri; menelusuri seluruh adegan per orang memakan lebih dari 1 ms CPU di antrean.
    const semua = scene.children;
    const angkat = angkatTeduh.value;
    for (const { objek, b, d } of urut) {
      angkatTeduh.value = b.perekam ? 0 : objek === pemain ? angkat * (1 - b.bobot) : angkat;
      scene.children = [...lampu, isiDalam, objek];
      for (const ruas of b.perekam ? bagianPerekam(b, objek) : [SEMUA]) {
        kotakOrang(b, objek, ...b.titik(), ruas);
        const rt = gambarSatu(scene, kamera, jx, jy, d < 2.5, objek === pemain), u = mAkhir.uniforms;
        if (rt && objek === pemain) { u.tPemain.value = rt.texture; u.kotakPemain.value.copy(mIsi.uniforms.kotak.value); u.pemain.value = b.bobot; }
      }
    }
    scene.children = semua;
  }
  function gambarSatu(scene, kamera, jx, jy, dekat, khusus) {
    const petak = petakTarget();
    if (!petak) return null;
    const [x0, y0, w, h] = petak, rt = targetDepan(w, h, khusus);
    let u = mIsi.uniforms;
    u.tDalam.value = adegan.depthTexture; u.ukIn.value.set(adegan.width, adegan.height); u.jitter.value.set(jx, jy);
    u.dekatJauh.value.set(kamera.near, kamera.far); u.kotak.value.set(x0 / L, y0 / T, w / L, h / T);
    // Proyeksi yang hanya memuat kotaknya.
    potongan.set(L / w, 0, 0, (L - 2 * x0 - w) / w, 0, T / h, 0, (T - 2 * y0 - h) / h, 0, 0, 1, 0, 0, 0, 0, 1);
    kamera.projectionMatrix.premultiply(potongan);
    const lapis = kamera.layers.mask, latar = scene.background, otomatis = scene.matrixWorldAutoUpdate, alfa = renderer.getClearAlpha();
    renderer.getClearColor(warnaHapus);
    renderer.setClearColor(0, 0);
    kamera.layers.mask = LAPIS_BIT; scene.background = null; scene.matrixWorldAutoUpdate = false;
    renderer.setRenderTarget(rt);
    renderer.autoClear = true;
    renderer.render(scene, kamera);
    renderer.autoClear = false;
    kamera.layers.mask = lapis; scene.background = latar; scene.matrixWorldAutoUpdate = otomatis;
    renderer.setClearColor(warnaHapus, alfa);
    kamera.projectionMatrix.copy(proyeksi);

    u = mTumpuk.uniforms;
    u.tDepan.value = rt.texture; u.tDalam.value = rt.depthTexture; u.kotak.value.copy(mIsi.uniforms.kotak.value); u.dekatJauh.value.set(kamera.near, kamera.far);
    u.texel.value.set(1 / w, 1 / h); u.jari.value = dekat ? T * 0.0045 : 0;
    blur.viewport.set(x0, y0, w, h);
    lewat(mTumpuk, blur);
    blur.viewport.set(0, 0, L, T);
    // Partikel menguji kedalaman adegan, jadi orangnya dicap ke sana; TAA frame ini sudah selesai memakainya.
    u = mCapDalam.uniforms;
    u.tDepan.value = rt.texture; u.tDalam.value = rt.depthTexture;
    const ax = adegan.width / L, ay = adegan.height / T;
    u.ukIn.value.set(adegan.width, adegan.height); u.jitter.value.set(jx, jy); u.kotak.value.copy(mIsi.uniforms.kotak.value);
    adegan.viewport.set(Math.floor(x0 * ax) - 1, Math.floor(y0 * ay) - 1, Math.ceil(w * ax) + 3, Math.ceil(h * ay) + 3);
    lewat(mCapDalam, adegan);
    adegan.viewport.set(0, 0, adegan.width, adegan.height);
    return rt;
  }

  function bongkar() {
    for (const rt of depan.values()) { rt.depthTexture.dispose(); rt.dispose(); }
    depan.clear();
    for (const rt of [...(dua ?? []), blur, ...bloomTurun]) { rt?.depthTexture?.dispose(); rt?.dispose(); }
  }
  let skalaTerpasang = 0;
  // Skala dalam boleh berganti kapan saja: riwayat, blur, dan eksposur hidup di resolusi keluaran, jadi tidak ada yang dimulai ulang.
  function ukuranDalam() {
    skalaTerpasang = atur.skala;
    const li = Math.max(1, Math.round(L * atur.skala)), ti = Math.max(1, Math.round(T * atur.skala));
    if (adegan?.width === li && adegan.height === ti) return;
    adegan?.depthTexture.dispose(); adegan?.dispose();
    adegan = buatRT(li, ti, { depthBuffer: true, stencilBuffer: true, minFilter: NearestFilter, magFilter: NearestFilter });
    adegan.depthTexture = new DepthTexture(li, ti, UnsignedInt248Type);
    adegan.depthTexture.format = DepthStencilFormat;
  }
  function ukuran(l, t) {
    bongkar();
    kanvas = [l, t];
    const susut = saku ? Math.min(1, atur.lebarSaku / l) : 1; // rupa saku hanya menyimpan 300-480 titik selebar layar
    L = Math.max(1, Math.round(l * susut)); T = Math.max(1, Math.round(t * susut));
    if (saku) rekaman.ukuran(L, T, l); else rekaman.lepas();
    ukuranDalam();
    dua = [0, 1].map(() => buatRT(L, T, { count: 2 }));
    for (const rt of dua) rt.textures[1].minFilter = rt.textures[1].magFilter = NearestFilter;
    blur = buatRT(L, T);
    bloomTurun = [];
    let bl = L, bt = T;
    for (let i = 0; i < TINGKAT_BLOOM; i++) {
      const bagi = i === 0 ? 4 : 2;
      bl = Math.max(2, Math.ceil(bl / bagi)); bt = Math.max(2, Math.ceil(bt / bagi));
      bloomTurun.push(buatRT(bl, bt));
    }
    mulai = true;
  }

  function aturRupa(nama) {
    if (saku === (nama === 'saku')) return;
    saku = !saku;
    ukuran(...kanvas);
  }

  const vp = new Matrix4(), vpInv = new Matrix4(), vpLalu = new Matrix4(), proyeksi = new Matrix4();
  function lewat(material, rt) {
    quad.material = material;
    renderer.setRenderTarget(rt);
    quad.render(renderer);
  }

  // Kuat silau menurut sudut matahari ke tepi bingkai terdekat: penuh di dalam, habis 20 derajat di luarnya.
  // Titik gambar sebelum lensa -> letaknya di layar: kebalikan tong F_AKHIR, r (1 + D r^2) = (1 + D) r0, dengan langkah Newton.
  function lengkungkan(x, y) {
    const D = atur.distorsi, r0 = Math.hypot(x * L, y * T) / Math.hypot(L, T);
    let r = r0;
    for (let i = 0; i < 8; i++) r -= (r * (1 + D * r * r) - (1 + D) * r0) / (1 + 3 * D * r * r);
    return r0 > 1e-6 ? r / r0 : 1 + D;
  }
  let silauBasi = true; // potongan yang jatuh selagi matahari di belakang lensa ditagih saat ia terlihat lagi
  function silauMatahari(kamera, info, dt) {
    const { x, y, z } = _v.copy(info.matahari).transformDirection(kamera.matrixWorldInverse), tx = 1 / proyeksi.elements[0], ty = 1 / proyeksi.elements[5];
    const u = mSurya.uniforms;
    u.dt.value = dt; u.potong.value = silauBasi ? 1 : 0; u.masuk.value = 0; u.titik.value.set(-9, -9);
    if (z > -0.05) return ukurSurya(); // di belakang lensa: pajanannya tetap pulang pelan
    const nx = -x / z / tx, ny = -y / z / ty;
    _v.set(Math.max(-1, Math.min(1, nx)) * tx, Math.max(-1, Math.min(1, ny)) * ty, -1).normalize();
    const luar = Math.acos(Math.min(1, _v.x * x + _v.y * y + _v.z * z)), pudar = (a) => { const t = Math.min(1, luar / a); return 1 - t * t * (3 - 2 * t); };
    const s = 0.5 * lengkungkan(nx, ny), cakram = info.cakram ?? info.terikMatahari ?? 1;
    mAkhir.uniforms.surya.value.set(nx * s + 0.5, ny * s + 0.5, pudar(0.35) * atur.silau * cakram);
    u.titik.value.set(nx * 0.5 + 0.5, ny * 0.5 + 0.5); u.jari.value.set(0.0022 / tx, 0.0022 / ty); u.masuk.value = saku ? pudar(0.1) * cakram : 0;
    silauBasi = false;
    ukurSurya();
  }
  function ukurSurya() {
    const u = mSurya.uniforms;
    u.tAdegan.value = adegan.texture; u.tLalu.value = surya[0].texture; u.tEksposur.value = eksposur[0].texture;
    lewat(mSurya, surya[1]);
    surya.reverse();
    mAkhir.uniforms.tSurya.value = surya[0].texture;
  }

  let wahanaLalu = null, kontras = 1;
  const satuan = new Vector3(1, 1, 1), putarW = new Quaternion();
  const daftarTetes = [];
  let jedaTetes = 2;
  function langkahTetes(dt, peluang) {
    jedaTetes -= dt * peluang * atur.lensa;
    if (jedaTetes < 0 && daftarTetes.length < MAKS_TETES) {
      jedaTetes = 4 + Math.random() * 9;
      daftarTetes.push({ x: 0.06 + Math.random() * 0.88, y: 0.1 + Math.random() * 0.86, jari: 0.008 + Math.random() ** 2 * 0.017, umur: 0, hidup: 2.5 + Math.random() * 6 });
    }
    for (let i = daftarTetes.length - 1; i >= 0; i--) {
      const t = daftarTetes[i];
      t.umur += dt;
      t.y -= dt * 0.004;
      if (t.umur > t.hidup) daftarTetes.splice(i, 1);
    }
    daftarTetes.forEach((t, i) => tetes[i].set(t.x, t.y, t.jari, Math.min(t.umur * 12, 1) * Math.min((t.hidup - t.umur) / 1.2, 1)));
    mAkhir.uniforms.jumlahTetes.value = daftarTetes.length;
  }

  function gambar(scene, kamera, dt, info = {}) {
    if (atur.skala !== skalaTerpasang) ukuranDalam();
    const potong = mulai || info.potong === true, dtMata = info.dtMata ?? dt;
    const catat = pasca.ukur ?? (() => {});
    const autoClear = renderer.autoClear;

    // --- Adegan, dengan proyeksi yang digeser sepersekian piksel ---
    const fase = Math.ceil(8 / (atur.skala * atur.skala));
    const jx = atur.taa ? halton((bingkai % fase) + 1, 2) - 0.5 : 0, jy = atur.taa ? halton((bingkai % fase) + 1, 3) - 0.5 : 0;
    if (kamera.parent === null) kamera.updateMatrixWorld();
    // Di frame pertama kamera belum tahu ia dipakai dengan kedalaman terbalik; samakan sebelum matriksnya dibaca.
    if (balik && !kamera.reversedDepth) { kamera._reversedDepth = true; kamera.updateProjectionMatrix(); }
    proyeksi.copy(kamera.projectionMatrix);
    vp.multiplyMatrices(proyeksi, kamera.matrixWorldInverse);
    vpInv.copy(vp).invert();
    if (potong) vpLalu.copy(vp);
    pilihDepan(scene, kamera, info.pemain);
    kamera.projectionMatrix.elements[8] -= (2 * jx) / adegan.width;
    kamera.projectionMatrix.elements[9] -= (2 * jy) / adegan.height;
    angkatTeduh.value = saku ? rekaman.angkat : 0; suryaTampak.value = surya[0].texture;
    catat('adegan');
    renderer.setRenderTarget(adegan);
    renderer.autoClear = true;
    renderer.render(scene, kamera);
    kamera.projectionMatrix.copy(proyeksi);

    // --- Cap id benda bergerak ke alfa ---
    for (const [objek, b] of bertanda) {
      const [x, y, z] = b.titik();
      geser[b.id].set(0, 0, 0, 0);
      mTaa.uniforms.turun.value[b.id] = b.depanLalu && !b.depan ? 1 : 0;
      b.depanLalu = b.depan;
      if (b.lalu && !potong && Math.hypot(x - b.lalu[0], y - b.lalu[1], z - b.lalu[2]) < 5) {
        geser[b.id].copy(_v4.set(x - b.lalu[0], y - b.lalu[1], z - b.lalu[2], 0).applyMatrix4(vpLalu));
      }
      b.lalu = [x, y, z];
      _w4.set(x, y, z, 1).applyMatrix4(vp);
      const w = _w4.w;
      b.cap.visible = objek.visible && !b.depan && w > -b.jari;
      if (!b.cap.visible) continue;
      const e = b.cap.matrix.elements;
      if (w < b.jari * 1.5) b.cap.matrix.makeScale(1, 1, 1);
      else {
        e[0] = (b.jari * proyeksi.elements[0]) / w * 1.1; e[5] = (b.jari * proyeksi.elements[5]) / w * 1.1;
        e[12] = _w4.x / w; e[13] = _w4.y / w;
        if (Math.abs(e[12]) - e[0] > 1 || Math.abs(e[13]) - e[5] > 1) b.cap.visible = false;
      }
      b.cap.matrixWorldNeedsUpdate = true;
    }
    renderer.autoClear = false;
    if (bertanda.size) renderer.render(capAdegan, capKamera);

    // --- TAA ---
    catat('taa');
    const kini = dua[putaran], lalu = dua[1 - putaran];
    let u = mTaa.uniforms;
    u.tWarna.value = adegan.texture; u.tDalam.value = adegan.depthTexture; u.tRiwayat.value = lalu.textures[0]; u.tEksposur.value = eksposur[0].texture;
    u.ukIn.value.set(adegan.width, adegan.height); u.ukOut.value.set(L, T); u.jitter.value.set(jx, jy);
    u.dekatJauh.value.set(kamera.near, kamera.far);
    u.reproyeksi.value.multiplyMatrices(vpLalu, vpInv);
    const e = vpInv.elements;
    u.barisW.value.set(e[3], e[7], e[11], e[15]);
    u.campur.value = atur.taa ? 0.12 : 1;
    u.potong.value = potong ? 1 : 0;
    const wahana = info.wahana, kiniW = wahana ? new Matrix4().compose(_v.fromArray(wahana.pos), putarW.fromArray(wahana.quat), satuan) : null;
    u.ikut.value = wahana ? wahana.jarak : 0;
    if (wahana) u.reproyeksiWahana.value.copy(kiniW).invert().premultiply(wahanaLalu ?? kiniW).premultiply(vpLalu).multiply(vpInv);
    wahanaLalu = kiniW;
    lewat(mTaa, kini);

    // --- Blur gerak ---
    catat('blur');
    u = mBlur.uniforms;
    u.tWarna.value = kini.textures[0]; u.tGerak.value = kini.textures[1]; u.tEksposur.value = eksposur[0].texture;
    u.ukOut.value.set(L, T); u.dt.value = dt; u.kuat.value = potong || dt <= 0 ? 0 : atur.blurGerak; u.bingkai.value = bingkai;
    lewat(mBlur, blur);

    catat('depan');
    mTumpuk.uniforms.tLatar.value = kini.textures[0];
    gambarDepan(scene, kamera, jx, jy, saku ? info.pemain : null);

    // --- Partikel, sesudah TAA supaya tidak berbayang ganda ---
    catat('efek');
    uniform.tDalam.value = adegan.depthTexture;
    uniform.ukuranDalam.value.set(adegan.width, adegan.height); uniform.ukuranLayar.value.set(L, T);
    uniform.dekatJauh.value.set(kamera.near, kamera.far);
    uniform.vpLalu.value.copy(vpLalu);
    uniform.ranaDt.value.set(Math.max(dt, 1e-3), Math.max(atur.blurGerak, 0.15));
    uniform.tEksposur.value = eksposur[0].texture;
    if (info.efek) {
      renderer.setRenderTarget(blur);
      for (const s of [info.efek].flat()) renderer.render(s, kamera);
    }

    // --- Bloom ---
    catat('bloom');
    let sumber = blur.texture, sl = L, st = T;
    for (let i = 0; i < TINGKAT_BLOOM; i++) {
      const rt = bloomTurun[i];
      mTurun.uniforms.tSumber.value = sumber;
      mTurun.uniforms.langkah.value.set((i === 0 ? 1 : 0.5) / sl, (i === 0 ? 1 : 0.5) / st);
      mTurun.uniforms.batas.value = i === 0 ? 12 : 0;
      mTurun.uniforms.tEksposur.value = eksposur[0].texture;
      lewat(mTurun, rt);
      sumber = rt.texture; sl = rt.width; st = rt.height;
    }

    // --- Eksposur dibaca dari tingkat terkecil sebelum tingkat itu dicampur naik ---
    u = mEksposur.uniforms;
    u.tSumber.value = bloomTurun[TINGKAT_BLOOM - 1].texture; u.tLalu.value = eksposur[0].texture; u.tSurya.value = surya[0].texture;
    u.dt.value = dtMata; u.potong.value = potong ? 1 : 0; u.komp.value = atur.kompensasi * (info.kompensasi ?? 1);
    lewat(mEksposur, eksposur[1]);
    eksposur.reverse();

    for (let i = TINGKAT_BLOOM - 1; i > 0; i--) {
      const dari = bloomTurun[i];
      mNaik.uniforms.tSumber.value = dari.texture;
      mNaik.uniforms.langkah.value.set(1 / dari.width, 1 / dari.height);
      mNaik.uniforms.bobot.value = 0.55;
      lewat(mNaik, bloomTurun[i - 1]);
    }

    // --- Lensa, penajaman, nada, derau, ke layar ---
    catat('akhir');
    langkahTetes(dt, info.lensa ?? 0);
    u = mAkhir.uniforms;
    u.tWarna.value = blur.texture; u.tBloom.value = bloomTurun[0].texture; u.tEksposur.value = eksposur[0].texture;
    u.seimbang.value = atur.seimbang; u.bloom.value = atur.bloom; u.vinyet.value = atur.vinyet; u.aspek.value = L / T; u.saturasi.value = atur.saturasi; u.putih.value = saku ? PUTIH.saku : PUTIH.jernih;
    u.surya.value.set(0, 0, 0);
    silauBasi ||= potong;
    if (info.matahari && atur.silau > 0) silauMatahari(kamera, info, dtMata);
    u.ukOut.value.set(L, T);
    u.geserDerau.value.set(Math.random(), Math.random());
    u.distorsi.value = atur.distorsi; u.tajam.value = atur.penajaman; u.derau.value = atur.derau * (info.derau ?? 1);
    // Di cahaya rata bayangan terangkat; saat cuaca berganti peralihannya beberapa detik.
    kontras += ((info.terikMatahari ?? 1) - kontras) * (potong ? 1 : 1 - Math.exp(-dt / 2));
    u.hitam.value = atur.hitam * (0.15 + 0.85 * kontras);
    if (saku) {
      const { x, y, z } = u.surya.value;
      u.surya.value.z = 0; // silaunya digambar rekaman.js, tanpa sinar bintang
      lewat(mAkhir, rekaman.masuk);
      catat('rekaman');
      rekaman.gambar(null, { dt, potong, kondisi: info.kondisi, surya: [x, y, z], tSurya: surya[0].texture });
    } else lewat(mAkhir, null);
    catat(null);

    vpLalu.copy(vp);
    putaran = 1 - putaran; bingkai++; mulai = false;
    renderer.autoClear = autoClear;
  }

  // Menyusun semua shader pasca, cap id, dan adegan tambahan (mis. salju.adegan) di latar; tanpa ini semuanya disusun satu per satu di frame pertama.
  function susun(...lain) {
    const semua = new Scene(), tiruan = buatRT(1, 1), lama = renderer.getRenderTarget();
    for (const mat of materi) semua.add(new Mesh(capGeometri, mat));
    renderer.setRenderTarget(tiruan);
    const siap = Promise.all([semua, capAdegan, ...lain].map((a) => renderer.compileAsync(a, capKamera)));
    renderer.setRenderTarget(lama);
    tiruan.dispose();
    return siap;
  }

  // `ukur`: fungsi opsional yang dipanggil dengan nama bagian saat bagian itu mulai (null di akhir), untuk mengukur waktu GPU.
  const pasca = { susun, gambar, ukuran, aturRupa, tandai, lepas, atur, uniform, ukur: null, get tinggi() { return T; } };
  const uk = renderer.getDrawingBufferSize(new Vector2());
  ukuran(uk.x, uk.y);
  return pasca;
}
