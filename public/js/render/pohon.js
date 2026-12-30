// Hutan: LOD dekat dan menengah berupa jala kartu ranting, jauh berupa impostor delapan arah x tiga ketinggian.
// Semua LOD memakai MeshLambertMaterial, jadi cahaya, bayangan, dan kabut mengikuti ShaderChunk three yang berlaku.
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { JARI_BATANG, JENIS, LANGKAH, jenisKecil } from '../dunia/tumbuhan.js';

// d1: LOD0 -> LOD1, d2: LOD1 -> impostor, semak: jarak pandang anakan dan semak (meter)
export const MUTU_HUTAN = {
  rendah: { d1: 9, d2: 22, semak: 110, bayang: { jari: 120, maju: 85 } },
  sedang: { d1: 10, d2: 25, semak: 170, bayang: { jari: 210, maju: 160 } },
  tinggi: { d1: 11, d2: 25, semak: 230, bayang: { jari: 210, maju: 160 } }, // bayang: peta tingkat ketiga, sama dengan mutu.js
};

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _w = new THREE.Vector3(), _ukuran = new THREE.Vector2();
const MATI = JENIS.indexOf('mati'), LARCH = JENIS.indexOf('larch'), SEMAK = JENIS.indexOf('semak'), HUTAN = JENIS.indexOf('hutan');
const JANGKUNG = JENIS.indexOf('jangkung'), RAMPAK = JENIS.indexOf('rampak'), RINDANG = [JANGKUNG, RAMPAK]; // berdaun lebar, gundul di musim dingin
const TIPIS = [...RINDANG, LARCH, MATI]; // hanya batang dan ranting
const PUTARAN_ANGIN = 20 * Math.PI; // detik; ketiga ayunan di goyang() (0,9, 1,7, dan 3,1 rad/detik) genap di sini, jadi tak tersentak
const JAUH_TIPIS = 1.6; // x d2: jala pohon tipis bertahan lebih jauh, sebab rantingnya melebur di gambar jauh yang masih besar di layar
const JAUH_RINDANG = 2.8; // x d1 dan d2: tajuk gundul terbuka terlihat berganti bentuk di jarak larch; LOD1-nya cukup murah untuk sejauh ini
const KETINGGIAN = [0.04, 0.44, 0.96]; // sudut pandang impostor (radian), sama dengan panggang.mjs

// ---------- potongan shader ----------

// Pengali lebar tajuk b di tinggi nisbi h: bergelombang dan menyempit ke atas; s = kekuatan sisi pada arah titik itu.
export const GLSL_SILUET = /* glsl */`
// Sisi yang lebat hanya diciutkan di seberangnya: tajuk yang ditarik lebar membuat dahannya melar mendatar.
float ciut(float s) { return max(0.4, 1.0 + 1.2 * min(s, 0.0)); }
float siluet(vec3 b, float h, float s) {
  if (b.x < 0.0) return 1.0; // pohon gundul: bentuknya sudah di jala, ranting tak boleh lepas dari dahannya
  float ombak = 0.95 + 0.13 * sin(h * 8.2 + b.y) + 0.08 * sin(h * 19.0 + b.y * 2.3);
  // dahan terbawah pendek: yang panjang mencuat mendatar di atas lereng yang turun
  return b.x * (1.0 + b.z * (0.35 - h)) * ombak * ciut(s) * (0.6 + 0.4 * smoothstep(0.0, 0.16, h));
}
// Dahan bawah yang menonjol sendirian terbaca sebagai ranting melayang: di luar MENONJOL jari-jari, panjangnya ditekan sebesar ini.
#define MENONJOL 0.5
float tekan(float h) { return 1.0 - 0.6 * (1.0 - smoothstep(0.25, 0.5, h)); }
// Pengali jarak mendatar titik jala dari poros pohon; j = jaraknya dalam jari-jari pohon.
float lebarDahan(vec3 b, float h, float s, float j) { return (j > MENONJOL && b.x > 0.0 ? mix(MENONJOL, j, tekan(h)) / j : 1.0) * siluet(b, h, s); }
// Batang samping jenis hutan, y = tinggi di jala: kakinya tegak di letak tabrakannya (batangHutan) sampai di atas kepala,
// juga di lereng yang naik dari pangkal pohon (2,5 m di jala), lalu menyatu dengan dahannya.
float lebarBatang(vec3 b, float h, float s, float j, float y, float skala) { return mix(1.0, lebarDahan(b, h, s, j), smoothstep(2.0, 6.0, (y - 2.5) * skala)); }
// Condong (linear, kuadrat) jenis hutan dari dua angka acak: rumpunnya hampir tegak, supaya ketiga batangnya setinggi badan tetap di letak tabrakannya.
float condongRumpun(float a) { return 0.010 + 0.025 * a * a * a; }
float lengkungRumpun(float a) { return 0.05 * a * a; }
// Pohon gundul berbatang ramping: porosnya setinggi badan tetap di lingkaran tabrakannya.
float condongGundul(float a) { return 0.015 + 0.06 * a * a; }`;

const VERT_AWAL = /* glsl */`
attribute vec4 iPos;
attribute vec4 iData;
uniform vec3 uKamera;
uniform vec4 uRentang;
uniform vec2 uTipis; // pengali jarak pohon tipis terhadap uRentang; y untuk yang berdaun lebar
uniform float uWaktu;
uniform vec3 uAngin;
varying vec2 vUvP;
varying vec4 vSifat;
varying vec3 vNk;
varying vec3 vTk;
varying vec3 vBk;
varying vec2 vPudar;
uniform vec4 uUkuran[${JENIS.length}];
${GLSL_SILUET}
// Ragam tiap pohon, dipakai sama persis oleh jala dan impostor supaya siluetnya tidak berubah di peralihan.
struct Ragam {
  vec3 bentuk; // pengali lebar, fase gelombang tepi, seberapa mengerucut
  vec3 sisi;   // arah mendatar sisi yang lebat x kekuatannya
  vec2 condong, lengkung; // geser mendatar, nisbi terhadap tinggi: linear dan kuadrat
};
bool gundul() { return iData.w == ${JANGKUNG}.0 || iData.w == ${RAMPAK}.0; }
bool tipis() { return ${TIPIS.map((v) => `iData.w == ${v}.0`).join(' || ')}; }
float jarakLod() { return distance(iPos.xyz, uKamera) * (gundul() ? uTipis.y : tipis() ? uTipis.x : 1.0); }
Ragam ragam() {
  vec4 a = fract(iData.z * vec4(17.31, 41.77, 93.13, 57.91));
  vec4 b = fract(iData.z * vec4(131.7, 211.3, 73.17, 37.7));
  float besar = (iData.w > 6.5 && iData.w < 9.5) || iData.w == 3.0 ? 0.0 : 1.0;
  Ragam r;
  r.bentuk = vec3(iData.w == 2.0 || iData.w == 3.0 ? 0.85 + 0.45 * a.x : 0.82 + 0.5 * a.x * a.x, a.w * 6.283, 0.6 * b.w);
  float kuat = (0.06 + 0.26 * b.y * b.y + (b.y > 0.9 ? 0.3 : 0.0)) * (0.4 + 0.6 * besar);
  r.sisi = vec3(cos(b.z * 6.283), 0.0, sin(b.z * 6.283)) * kuat;
  float c = 0.010 + 0.11 * a.y * a.y * a.y, l = 0.11 * b.x * b.x;
  if (iData.w == ${HUTAN}.0) { c = condongRumpun(a.y); l = lengkungRumpun(b.x); }
  if (gundul()) { r.bentuk = vec3(-1.0, 0.0, 0.0); r.sisi = vec3(0.0); c = condongGundul(a.y); }
  r.condong = c * vec2(cos(a.z * 6.283), sin(a.z * 6.283));
  r.lengkung = l * vec2(cos(a.z * 11.0 + 2.0), sin(a.z * 11.0 + 2.0));
  return r;
}
// 0 = hijau tua kebiruan, 1 = hijau kekuningan, bergumpal per rumpun; 2 = ranting larch cokelat, 3 = kayu mati kelabu.
float ronaPohon() { return iData.w == ${LARCH}.0 ? 2.0 : iData.w == ${MATI}.0 || iData.w == ${SEMAK}.0 || gundul() ? 3.0 : clamp(iData.z * 0.65 + 0.35 * (0.5 + 0.5 * sin(iPos.x * 0.031 + 2.0 * sin(iPos.z * 0.023))), 0.0, 1.0); }
// 0 = rumpun yang saljunya sudah rontok, 1 = masih penuh; berubah dalam puluhan meter, sedikit beda antar pohon
float saljuRumpun() { return clamp(0.5 + 0.45 * sin(iPos.x * 0.052 + 2.0 * sin(iPos.z * 0.041)) * sin(iPos.z * 0.047 + 1.4) + 0.24 * (fract(iData.z * 7.13) - 0.5), 0.0, 1.0); }
// Rupa pengganti sudah utuh di separuh pertama pita, baru rupa lama memudar: latar terang tak tembus sebagai bintik.
// Pohon tipis bertukar titik demi titik: kedua rupanya yang tembus pandang, bila ditumpuk, menebal dan menggelap sesaat.
float gMasuk(float d) { float t = (d - uRentang.x) / max(uRentang.y - uRentang.x, 1e-3); return clamp(tipis() ? t : 2.0 * t, 0.0, 1.0); }
float gKeluar(float d) { float t = (d - uRentang.z) / max(uRentang.w - uRentang.z, 1e-3); return clamp(tipis() ? t : 2.0 * t - 1.0, 0.0, 1.0); }
vec3 goyang(vec3 p, float tinggi, float ayun, float fase) {
  float kuat = length(uAngin);
  float a = iData.z * 6.283 + dot(iPos.xz, vec2(0.021, 0.017));
  float batang = (0.6 + 0.4 * sin(uWaktu * 0.9 + a)) * sin(uWaktu * 1.7 + a * 2.0) * tinggi * tinggi * 0.00022;
  float dahan = sin(uWaktu * 3.1 + fase * 6.283 + a) * ayun * 0.028;
  return p + uAngin * batang + vec3(uAngin.z * 0.4, kuat, -uAngin.x * 0.4) * dahan;
}
`;

const VERT_JALA_AWAL = /* glsl */`
invariant gl_Position; // pra-kedalaman dan warna harus jatuh di kedalaman yang persis sama
attribute vec3 aSinggung;
attribute vec4 aBukaan;
attribute vec4 aSifat;
uniform float uPiksel; // lebar sepiksel target render pada jarak 1 m
vec3 putarY(vec3 v) { return vec3(iData.y * v.x + iData.x * v.z, v.y, -iData.x * v.x + iData.y * v.z); }
`;

const VERT_JALA = /* glsl */`
Ragam rgm = ragam();
float tinggiPohon = uUkuran[int(iData.w + 0.5)].x;
float hN = clamp(position.y / tinggiPohon, 0.0, 1.0);
vec3 transformed = putarY(position);
float jariN = length(transformed.xz) / uUkuran[int(iData.w + 0.5)].y;
float sisiN = dot(transformed / max(length(transformed.xz), 0.05), rgm.sisi);
// lajur kulit (batang) di atlas tidak ikut melebar
transformed.xz *= uv.x >= 0.125 ? lebarDahan(rgm.bentuk, hN, sisiN, jariN) : iData.w == ${HUTAN}.0 ? lebarBatang(rgm.bentuk, hN, sisiN, jariN, position.y, iPos.w) : 1.0;
transformed.xz += (rgm.condong * hN + rgm.lengkung * hN * hN) * tinggiPohon;
transformed = goyang(transformed * iPos.w + iPos.xyz, position.y * iPos.w, aSifat.z, aSifat.w);
// Dahan yang lebih tipis dari sepiksel terhapus, dan ranting di ujungnya tinggal serpih yang melayang: ditebalkan sampai tetap terbaca. Batang tidak.
if (tipis() && uv.x < 0.125) transformed += putarY(normal) * 0.32 * smoothstep(0.1, 0.35, jariN) * uPiksel * distance(iPos.xyz, uKamera);
{
  float jarak = jarakLod();
  // dahan yang menempel di lensa memudar; pass bayangan (rentang tanpa batas) tidak ikut
  float lensa = step(uRentang.z, 1e7) * (1.0 - smoothstep(0.5, 1.8, distance(transformed, uKamera)));
  vPudar = vec2(gMasuk(jarak), max(gKeluar(jarak), lensa));
  vUvP = uv;
  // aBukaan.w = bantal salju: paparan di atas 1 membuat seluruh kartunya putih
  vSifat = vec4(aSifat.x, aSifat.y + aBukaan.w, ronaPohon(), saljuRumpun());
}
`;

const VERT_IMPOSTOR_AWAL = /* glsl */`
uniform vec3 uPandang;
uniform vec2 uKuad[${JENIS.length}];
varying vec4 vBingkai;
varying vec3 vCampur;
varying vec3 vBentuk;
varying vec4 vLiuk; // kekuatan sisi kanan, geser kuadrat, tinggi nisbi (x + y * v)
#ifndef ARAH_TETAP
  attribute vec3 iLereng; // kemiringan medan (dh/dx, dh/dz) dan tinggi salju di atas iPos.y (m)
  varying vec4 vKaki; // tinggi di atas salju, letak menyamping dari poros, tebal salju di kaki, jari-jari tajuk (m)
#endif
`;

// Kuad menghadap kamera; bingkai (arah, ketinggian) terdekat dipilih, peralihannya didither di fragmen.
const VERT_IMPOSTOR = /* glsl */`
#ifdef ARAH_TETAP
  #define MAJU -0.15 // tepat di belakang inti pejal, supaya bagian tengahnya ditolak uji kedalaman
#else
  #define MAJU (uk.y * (0.25 + 0.6 * se))
#endif
vec3 transformed;
vec3 impN;
{
  vec4 uk = uUkuran[int(iData.w + 0.5)];
  #ifdef ARAH_TETAP
    vec3 ke = uPandang;
  #else
    vec3 ke = normalize(uKamera - (iPos.xyz + vec3(0.0, uk.x * iPos.w * 0.5, 0.0)));
  #endif
  float e = clamp(asin(clamp(ke.y, -1.0, 1.0)), 0.0, 1.15);
  vec2 h = normalize(ke.xz + vec2(1e-5, 0.0));
  vec3 kanan = vec3(h.y, 0.0, -h.x);
  vec3 depan = vec3(h.x * cos(e), sin(e), h.y * cos(e));
  vec3 atas = cross(depan, kanan);
  float ce = cos(e), se = sin(e);
  float yb = -uk.y * se, yt = uk.x * ce + uk.y * se;
  vec2 q = position.xy;
  Ragam rgm = ragam();
  float sisi = dot(rgm.sisi, kanan), liuk = dot(rgm.lengkung, kanan.xz) * uk.x / uk.y;
  // trapesium yang memuat siluet terlebar di tiap sisi; siluetnya sendiri dibentuk di fragmen
  vec2 kuad = uKuad[int(iData.w + 0.5)];
  float penuh = 1.13 * abs(rgm.bentuk.x) * (1.0 + rgm.bentuk.z * (0.35 - q.y)) * mix(mix(kuad.x, 1.0, se), mix(kuad.y, 1.0, se), q.y);
  float tepi = q.x > 0.0 ? penuh * ciut(sisi) + max(liuk, 0.0) * q.y : -penuh * ciut(-sisi) + min(liuk, 0.0) * q.y;
  vBentuk = rgm.bentuk;
  vLiuk = vec4(sisi, liuk, yb / (uk.x * ce), (yt - yb) / (uk.x * ce));
  vec3 p = kanan * (tepi * uk.y) + atas * mix(yb, yt, q.y) + depan * MAJU + vec3(rgm.condong.x, 0.0, rgm.condong.y) * q.y * uk.x;
  float jarak = jarakLod();
  // pohon yang masih digambar sebagai jala dilipat jadi titik: daftar impostor hanya disaring per petak
  p *= step(uRentang.x, jarak);
  #ifndef ARAH_TETAP
    vKaki = vec4(p.y * iPos.w - iLereng.z - dot(iLereng.xy, p.xz) * iPos.w, tepi * uk.y * iPos.w, clamp(0.25 * uk.x * iPos.w, 0.4, 3.5) * smoothstep(uRentang.y, 1.8 * uRentang.y, jarak), (tipis() ? 0.12 : 1.0) * uk.y * iPos.w);
  #endif
  transformed = goyang(p * iPos.w + iPos.xyz, q.y * uk.x * iPos.w, 0.0, 0.0);
  float az = atan(h.x, h.y) - atan(iData.x, iData.y);
  float f = mod(az / 6.2831853 * 8.0 + 16.0, 8.0);
  float f0 = floor(f);
  float el = e < ${KETINGGIAN[1]} ? (e - ${KETINGGIAN[0]}) / ${(KETINGGIAN[1] - KETINGGIAN[0]).toFixed(3)} : 1.0 + (e - ${KETINGGIAN[1]}) / ${(KETINGGIAN[2] - KETINGGIAN[1]).toFixed(3)};
  el = clamp(el, 0.0, 1.999);
  vBingkai = vec4(f0, mod(f0 + 1.0, 8.0), floor(el), min(floor(el) + 1.0, 2.0));
  #ifdef ARAH_TETAP
    // bayangan: satu bingkai terdekat untuk seluruh kuad, jadi fragmennya cukup satu contoh tekstur
    vBingkai = vec4(vec2(mod(floor(f + 0.5), 8.0)), vec2(floor(el + 0.5)));
  #endif
  // Rentang campur sempit: dua bingkai yang ditumpuk menggeser dahan ke samping dan terbaca kabur mendatar.
  vCampur = vec3(smoothstep(0.42, 0.58, fract(f)), smoothstep(0.40, 0.60, fract(el)), iData.w);
  vUvP = vec2(tepi, 1.0 - q.y);
  vNk = depan; vTk = atas; vBk = kanan;
  impN = depan;
  vPudar = vec2(gMasuk(jarak), max(gKeluar(jarak), uk.w * smoothstep(uk.z * 0.8, uk.z, jarak)));
  vSifat = vec4(1.0, iData.w == ${MATI}.0 ? 0.5 : tipis() ? 0.585 : 1.0, ronaPohon(), saljuRumpun()); // ranting halus memikul sedikit salju, seterang jalanya
}
`;

// Penjatuh bayangan sedang dan jauh: siluet pejal bergerigi menghadap matahari, tanpa tekstur dan tanpa discard,
// jadi uji kedalaman awal GPU bekerja penuh. position = (sisi -1/1, tinggi nisbi, 0).
const VERT_SILUET = /* glsl */`
vec3 transformed;
{
  vec4 uk = uUkuran[int(iData.w + 0.5)];
  Ragam rgm = ragam();
  float h = position.y, i = h * 7.999;
  int k = int(iData.w + 0.5) * 9 + int(i);
  vec3 kanan = normalize(vec3(uPandang.z, 0.0, -uPandang.x));
  #ifdef INTI
    // Bagian tengah tajuk yang pasti pekat, setipis setengah siluetnya.
    float gerigi = 0.55;
  #else
  float gerigi = 0.4 + 0.6 * fract(sin(position.y * 91.7 + position.x * 3.1 + iData.z * 78.2) * 437.58);
  #endif
  float profil = mix(uProfil[k], uProfil[k + 1], fract(i));
  float lebar = min(profil, mix(MENONJOL, profil, tekan(h))) * siluet(rgm.bentuk, h, position.x * dot(rgm.sisi, kanan)) * gerigi;
  if (gundul()) lebar *= 0.3; // ranting halus meloloskan cahaya; yang tersisa di salju garis batang dan dahannya
  transformed = kanan * (position.x * max(lebar * uk.y, 0.12)) + vec3(0.0, h * uk.x, 0.0);
  transformed.xz += (rgm.condong * h + rgm.lengkung * h * h) * uk.x;
  transformed = goyang(transformed * iPos.w + iPos.xyz, h * uk.x * iPos.w, 0.0, 0.0);
}
`;

const FRAG_AWAL = /* glsl */`
uniform float uSalju;
uniform float uBingkai;
uniform vec3 uWarnaSalju;
varying vec2 vUvP;
varying vec4 vSifat;
varying vec3 vNk;
varying vec3 vTk;
varying vec3 vBk;
varying vec2 vPudar;
float gSalju = 0.0;
float gTerbuka = 1.0;
vec3 gTajukN = vec3(0.0, 1.0, 0.0); // normal tajuk secara utuh (ruang pandang): sisi terang dan sisi teduh pohon
float gKecil = 0.0;
float dither(float geser) {
  vec2 p = gl_FragCoord.xy + 5.588238 * mod(uBingkai + geser, 64.0);
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
// Banyaknya salju di pohon ini. Serumpun hampir sama; saat hujan salju lebat semuanya tertutup.
float kadarSalju() {
  return clamp((1.0 - pow(1.0 - uSalju, 1.7)) * mix(0.35 + 0.75 * smoothstep(0.05, 0.5, vSifat.w), 1.05, smoothstep(0.55, 0.85, uSalju)), 0.0, 1.0);
}
// Mendung dan salju, bukan pagi dan senja: sela dahan gelap, bukan bertabur salju per jarum.
float selaGelap() { return smoothstep(0.55, 0.7, uSalju); }
// Hanya mendung: salju yang sudah turun bergumpal per dahan (peta data dibaca dari mip yang lebih kabur). Selagi salju turun
// sebarannya kembali halus: gumpal bertepi tegas di balik kabut salju terbaca sebagai loreng.
float gumpal() { return selaGelap() * (1.0 - smoothstep(0.7, 1.0, uSalju)); }
// Sebaran salju di dahan: nilai 0..1 peta z dibandingkan dengan ambang ini, dibaurkan selebar lebar.
float saljuDahan(float z, float paparan, float lebar) {
  float kadar = kadarSalju(), ambang = max(1.0 - kadar * paparan, 0.28) - 0.1 * gumpal();
  return smoothstep(ambang - lebar, ambang + lebar, z) * step(0.004, kadar);
}
void pudar() {
  float d = dither(0.0);
  if (d < vPudar.y || d >= vPudar.x) discard;
}
`;

const FRAG_WARNA_AWAL = /* glsl */`
#ifdef IMPOSTOR
  precision highp sampler2DArray;
  uniform sampler2DArray uWarna;
  uniform sampler2DArray uData;
  varying vec4 vBingkai;
  varying vec3 vCampur;
  varying vec3 vBentuk;
  varying vec4 vLiuk;
  varying vec4 vKaki;
  float gSisi = 0.0; // letak melintang di tajuk, -1..1
  ${GLSL_SILUET}
  vec3 uvImpostor() {
    float h = clamp(vLiuk.z + vLiuk.w * (1.0 - vUvP.y), 0.0, 1.0), u = vUvP.x - vLiuk.y * h * h;
    gSisi = u / max(siluet(vBentuk, h, u > 0.0 ? vLiuk.x : -vLiuk.x), 1e-4);
    if (abs(gSisi) > MENONJOL && vBentuk.x > 0.0) gSisi = sign(gSisi) * (MENONJOL + (abs(gSisi) - MENONJOL) / tekan(h));
    if (abs(gSisi) > 1.0) discard;
    #ifdef ARAH_TETAP
      float kol = vBingkai.x, bar = vBingkai.z;
    #else
      float kol = dither(17.0) < vCampur.x ? vBingkai.y : vBingkai.x;
      float bar = dither(31.0) < vCampur.y ? vBingkai.w : vBingkai.z;
    #endif
    vec2 t = clamp(vec2(gSisi * 0.5 + 0.5, vUvP.y), vec2(0.012, 0.004), vec2(0.988, 0.996));
    float v = bar < 0.5 ? t.y * 0.375 : bar < 1.5 ? 0.375 + t.y * 0.375 : 0.75 + t.y * 0.25;
    return vec3((kol + t.x) * 0.125, v, vCampur.z);
  }
#else
  uniform sampler2D uWarna;
  uniform sampler2D uData;
#endif
`;

const FRAG_WARNA = /* glsl */`
vec4 tData;
{
  #ifdef IMPOSTOR
    pudar();
    vec3 uvi = uvImpostor();
    vec2 skala = vec2(0.0625 / abs(vBentuk.x), 0.375), gx = dFdx(vUvP) * skala, gy = dFdy(vUvP) * skala;
    float tajam = vSifat.z > 1.5 ? 0.4 : 0.8; // ranting melebur jadi gumpal di mip yang lebih kabur
    vec4 tWarna = textureGrad(uWarna, uvi, gx * tajam, gy * tajam);
    tData = textureGrad(uData, uvi, gx * (1.0 + 0.4 * gumpal()), gy * (1.0 + 0.4 * gumpal()));
    // Makin kecil di layar, alfa makin dibaca sebagai tutupan (dither penuh), jadi pucuk tipis tidak hilang; salju ikut merata.
    float kecil = smoothstep(0.6, 2.2, 1024.0 * max(length(gx), length(gy)));
    float lebar = mix(mix(0.18, 0.5, kecil), 0.09, gumpal() * (1.0 - kecil));
    gKecil = kecil;
    float bawah = 1.0;
    // Kuadnya memotong lereng sebagai garis lurus, dan dahan terbawahnya mendatar. Kakinya ditenggelamkan di salju bertepi tak rata,
    // lebih tinggi menjauhi batang; di celahnya teduh yang memudar ke salju, dan dahan tepat di atasnya tertimbun.
    float acak = 6.283 * fract(vSifat.w * 37.0) + vBentuk.y, sisi = vKaki.y / max(vKaki.w, 0.3), kaki = 1e3, teduh = 0.0;
    if (vKaki.z > 0.0 && vKaki.x < 3.0 * vKaki.z) {
      float tepian = 0.35 + 0.9 * smoothstep(0.1, 0.9, abs(sisi + 0.25 * sin(acak * 3.0))) + 0.22 * sin(sisi * 7.0 + acak) + 0.14 * sin(sisi * 17.0 + acak * 5.0);
      kaki = vKaki.x / vKaki.z - tepian;
      if (kaki < 0.0) {
        teduh = 0.6 * smoothstep(-0.9, 0.0, kaki) * (1.0 - smoothstep(0.45, 1.0, abs(sisi)));
        if (dither(7.0) >= teduh) discard;
        tWarna.a = 1.0; tData = vec4(0.5, 0.9, 1.0, 1.0);
      }
    }
  #else
    vec4 tWarna = texture2D(uWarna, vUvP, -0.6);
    tData = texture2D(uData, vUvP, -0.6 + 1.2 * gumpal());
    float kecil = smoothstep(0.9, 3.5, 2048.0 * max(length(dFdx(vUvP)), length(dFdy(vUvP))));
    float lebar = mix(mix(0.07, 0.2, kecil), 0.09, gumpal());
    float bawah = gl_FrontFacing ? 1.0 : 0.25;
  #endif
  gSalju = saljuDahan(tData.z, vSifat.y * bawah, lebar);
  #ifdef IMPOSTOR
    gSalju = max(gSalju, teduh > 0.0 ? 1.0 : 0.8 * vSifat.y * smoothstep(0.004, 0.3, uSalju) * (1.0 - smoothstep(0.0, 0.8, kaki + 0.5 * tData.w)));
    if (abs(vCampur.z - ${SEMAK}.0) < 0.5) tWarna.a *= mix(1.0, 0.5, kecil); // tetap tembus pandang di kejauhan
    // di bawah awan ranting jauh lebih jarang dan sela dahannya abu; pekat, hutan jauhnya pecah jadi bercak hitam di atas putih
    else if (vSifat.z > 1.5) tWarna.a *= mix(1.0, 0.6, kecil * selaGelap() * smoothstep(60.0, 100.0, 1.0 / gl_FragCoord.w));
    if (tWarna.a < mix(0.30, 0.05, kecil) + mix(0.24, 0.90, kecil) * dither(43.0)) discard;
  #endif
  float rona = vSifat.z;
  float terang = dot(tWarna.rgb, vec3(0.3, 0.6, 0.1));
  // ranting larch musim dingin dan kayu mati kelabu-cokelat kusam
  vec3 jarum = rona > 1.5 ? mix(vec3(terang), tWarna.rgb, 0.2) * vec3(1.6, 1.52, 1.4) : mix(vec3(terang), tWarna.rgb, 0.35) * mix(vec3(1.4, 1.36, 1.3), vec3(1.85, 1.7, 1.45), rona) * (0.88 + 0.32 * fract(vSifat.w * 37.0));
  // saat cerah salju tipis di hampir semua ranting: sela dahan abu berbutir, bukan hitam
  float tabur = kadarSalju();
  jarum = mix(jarum, uWarnaSalju, mix(0.29, 0.03, selaGelap()) * tabur * tabur * tabur * tabur * (0.4 + 1.2 * tData.z)) * mix(1.0, 0.5, selaGelap() * (1.0 - gKecil));
  gTerbuka = tData.w * vSifat.x;
  // gumpal salju terang di punggungnya dan teduh di sisi yang rebah
  #ifdef IMPOSTOR
    float tegak = tData.y * 2.0 - 1.0;
  #else
    float tegak = normalize(vNk).y * (gl_FrontFacing ? 1.0 : -1.0);
  #endif
  vec3 salju = uWarnaSalju * mix(0.72, 1.05, smoothstep(-0.1, 0.8, tegak)) * mix(0.82, 1.0, smoothstep(0.1, 0.9, tData.z));
  #ifdef IMPOSTOR
    if (teduh > 0.0) salju *= 0.62;
  #endif
  diffuseColor.rgb = mix(jarum, salju, gSalju);
}
`;

const FRAG_NORMAL = /* glsl */`
vec3 normal;
{
  vec3 t = vec3(tData.xy * 2.0 - 1.0, 0.0);
  t.z = sqrt(max(0.05, 1.0 - dot(t.xy, t.xy)));
  #ifdef IMPOSTOR
    normal = normalize(vBk * t.x + vTk * t.y + vNk * t.z);
    gTajukN = normalize(vBk * gSisi + vNk * sqrt(1.0 - gSisi * gSisi) + vec3(0.0, 0.15, 0.0));
    normal = normalize(mix(normal, gTajukN, 0.45 * gKecil));
  #else
    vec3 nk = normalize(vNk), tk = normalize(vTk);
    vec3 d = cross(tk, nk) * t.x + tk * t.y + nk * t.z;
    normal = normalize(d * (gl_FrontFacing ? 0.75 : -0.35) + normalize(vBk));
    gTajukN = normalize(vBk);
  #endif
  normal = normalize((viewMatrix * vec4(normal, 0.0)).xyz);
  gTajukN = (viewMatrix * vec4(gTajukN, 0.0)).xyz;
}
vec3 nonPerturbedNormal = normal;
`;

// Pengganti RE_Direct Lambert: tajuk tembus cahaya dan membayangi dirinya sendiri; salju lebih lembut.
const FRAG_CAHAYA = /* glsl */`
void RE_Direct_Tajuk(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
  float nl = dot(geometryNormal, directLight.direction);
  float lihat = smoothstep(-0.55, 0.65, nl * 0.75 + (gTerbuka - 0.55) * 1.25);
  lihat *= mix(0.1, 1.0, smoothstep(-0.45, 0.5, dot(gTajukN, directLight.direction)));
  float lurus = mix(clamp((nl + 0.3) / 1.3, 0.0, 1.0), clamp((nl + 0.12) / 1.12, 0.0, 1.0), gSalju);
  float tembus = pow(clamp(dot(geometryViewDir, -directLight.direction), 0.0, 1.0), 5.0) * (1.0 - gSalju) * 0.3 * smoothstep(0.35, 0.9, gTerbuka);
  vec3 warna = material.diffuseColor * lurus * lihat + material.diffuseColor * vec3(1.3, 1.25, 0.8) * tembus;
  reflectedLight.directDiffuse += directLight.color * warna * RECIPROCAL_PI;
}
void RE_IndirectDiffuse_Tajuk(const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
  float ao = mix(0.24 + 0.76 * gTerbuka, mix(0.55 + 0.45 * gTerbuka, 1.0, 0.5 * gumpal()), gSalju);
  reflectedLight.indirectDiffuse += irradiance * ao * BRDF_Lambert(material.diffuseColor);
}
#undef RE_Direct
#undef RE_IndirectDiffuse
#define RE_Direct RE_Direct_Tajuk
#define RE_IndirectDiffuse RE_IndirectDiffuse_Tajuk
`;

// Cahaya matahari yang lebih murah daripada skiMatahari() di bersama.js: awan dan bayangan gunung dihitung per verteks,
// peta bayangan benda cukup satu contoh PCF perangkat keras karena tepinya toh terpecah oleh dedaunan.
const VERT_MATAHARI = /* glsl */`
vMatahari = vec3(skiBayangJauh(transformed), skiBayangAwan(transformed));
`;
const FRAG_MATAHARI = /* glsl */`
varying vec3 vMatahari;
vec2 matahariPohon(vec3 p, vec3 n) {
  float s = vMatahari.x;
  #ifdef SKI_BAYANG
    float b = 1.0, w = 0.0;
    vec3 c = (skiMatBayang[0] * vec4(p + n * skiBayangP.y, 1.0)).xyz;
    if ((w = skiTepi(c)) > 0.5) b = texture(directionalShadowMap[0], c);
    else {
      c = (skiMatBayang[1] * vec4(p + n * skiBayangP.z, 1.0)).xyz;
      if ((w = skiTepi(c)) > 0.5) b = texture(directionalShadowMap[1], c);
      else {
        c = (skiMatBayang[2] * vec4(p + n * skiBayangP.w, 1.0)).xyz;
        w = skiTepi(c);
        if (w > 0.0) b = mix(1.0, texture(directionalShadowMap[2], c), w);
        s *= mix(vMatahari.y, 1.0, w);
      }
    }
    s *= b;
  #else
    s *= vMatahari.y;
  #endif
  return vec2(s, vMatahari.x) * vMatahari.z;
}
`;

// Pra-kedalaman jala dekat: menentukan piksel mana yang berisi, supaya FRAG_WARNA dan cahayanya (tanpa discard, uji
// kedalaman sama) jalan sekali per piksel, bukan sekali per lapis dahan. Ambang salju di sini harus sama dengan FRAG_WARNA.
const FRAG_PRA = /* glsl */`
{
  pudar();
  float a = texture2D(uWarna, vUvP, -0.6).a;
  // Teksel mengecil: ambang alfa dan salju dilembutkan lewat dither, jadi ranting tidak menggumpal seperti daun lebar.
  float kecil = smoothstep(0.9, 3.5, 2048.0 * max(length(dFdx(vUvP)), length(dFdy(vUvP))));
  float batas = mix(0.42, 0.16 + 0.46 * dither(43.0), kecil), salju = texture2D(uData, vUvP, -0.6 + 1.2 * gumpal()).z;
  if (a < batas && saljuDahan(salju, vSifat.y * (gl_FrontFacing ? 1.0 : 0.25), mix(mix(0.07, 0.2, kecil), 0.09, gumpal())) * 0.9 < batas) discard;
}
`;

const FRAG_BAYANG = /* glsl */`
{
  if (texture(uWarna, uvImpostor()).a < 0.5) discard;
}
`;

// Gundukan salju di kaki pohon: bibir tak rata yang landai rata dengan lereng di tepinya, menggelap ke arah batang karena
// langitnya tertutup tajuk. position = (cos, jari-jari nisbi, sin); iPos.w = jari-jari (m).
export const GLSL_GUNDUK = /* glsl */`
// Sudut sisi tempat salju menumpuk: arah angin yang lazim, di lereng bergeser ke sisi atas.
float arahTimbun(vec3 n, float acak) { return atan(-n.x * 2.0 - 0.45 + 0.5 * sin(acak * 91.0), -n.z * 2.0 - 0.3 + 0.5 * cos(acak * 57.0)); }
// Tinggi (m) di letak nisbi q. Salju tempat ski meluncur tidak mengenalnya, jadi di luar jangkauan badan pemain (28 cm dari
// kulit batang) paling tinggi 15 cm; yang lebih tinggi hanya timbunan yang memeluk batang di satu sisi.
float tinggiGunduk(vec2 q, float jari, float batang, float acak, float arah) {
  float r = length(q), s = atan(q.x, q.y + 1e-6), a = acak * 6.283; // atan(0, 0) tak terdefinisi
  float bibir = mix(0.66, 0.66 + 0.20 * sin(s * 2.0 + a) + 0.14 * sin(s * 3.0 + a * 5.0), smoothstep(0.0, 0.4, r));
  float kulit = max(r * jari - batang, 0.0), tepi = 0.24 + 0.05 * sin(s * 5.0 + a * 3.0), muka = smoothstep(-0.45, 0.8, cos(s - arah + 0.25 * sin(s * 2.0 + a)));
  float timbun = min(0.16 + 2.4 * batang, 0.58) * (0.65 + 0.35 * fract(acak * 41.3)) * muka * pow(1.0 - smoothstep(0.0, tepi, kulit), 1.4);
  return timbun + 0.15 * min(jari / 1.5, 1.0) * (0.6 + 0.4 * fract(acak * 23.7)) * bibir * (1.0 - smoothstep(0.25, 1.0, r));
}
`;
const VERT_GUNDUK_AWAL = /* glsl */`
attribute vec4 iPos;
attribute vec4 iNormal;
attribute vec4 iLengkung; // simpangan medan dari bidang singgungnya di tepi gundukan (m): x^2, z^2, xz; jari-jari batang (m)
uniform vec3 uKamera;
uniform float uJauhGunduk;
varying vec4 vGunduk, vGundukN; // letak nisbi, jari-jari, pudar jauh; normal lereng, acak
varying vec4 vLengkung;
varying vec3 vDuniaGunduk;
${GLSL_GUNDUK}`;
const VERT_GUNDUK = /* glsl */`
vec3 transformed, objectNormal = iNormal.xyz;
{
  vec3 n = iNormal.xyz, a = normalize(cross(n, vec3(0.0, 0.0, 1.0))), b = cross(a, n);
  // separuh cincin merapat ke batang, tempat timbunannya curam
  float dekat = min((iLengkung.w * 0.6 + position.y * 0.72) / iPos.w, 1.0);
  vec2 q = position.xz * (position.y <= 0.5 ? dekat : mix(dekat, 1.0, position.y * 2.0 - 1.0));
  float sisa = 1.0 - smoothstep(0.6, 1.0, distance(iPos.xyz, uKamera) / uJauhGunduk);
  transformed = iPos.xyz + (a * q.x + b * q.y) * iPos.w + n * (tinggiGunduk(q, iPos.w, iLengkung.w, iNormal.w, arahTimbun(n, iNormal.w)) * sisa - 0.01 * position.y * position.y);
  transformed.y += dot(iLengkung.xyz, vec3(q * q, q.x * q.y));
  vGunduk = vec4(q, iPos.w, sisa); vGundukN = iNormal; vLengkung = iLengkung; vDuniaGunduk = transformed;
}
`;
const FRAG_GUNDUK = /* glsl */`
float rGunduk = length(vGunduk.xy);
{
  vec2 p = gl_FragCoord.xy + 5.588238 * mod(uBingkai, 64.0);
  if ((1.0 - smoothstep(0.2, 0.7, rGunduk)) * min(vGunduk.w * 4.0, 1.0) <= fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))))) discard;
  float baru = smoothstep(0.55, 1.0, uSalju);
  // cekungan teduh hanya di sisi yang tidak tertimbun
  float terbuka = 0.75 * smoothstep(-0.3, 0.7, cos(atan(vGunduk.x, vGunduk.y + 1e-6) - arahTimbun(normalize(vGundukN.xyz), vGundukN.w)));
  diffuseColor.rgb = vec3(0.925, 0.938, 0.948) * mix(mix(vec3(0.42, 0.43, 0.45), vec3(0.62, 0.625, 0.63), baru), vec3(1.0), max(terbuka, smoothstep(0.05, 0.6, rGunduk)));
}
`;
// Normal dihitung per piksel dari rumus tingginya: jalanya terlalu kasar untuk normal per titik.
const FRAG_GUNDUK_NORMAL = /* glsl */`
{
  vec3 n = normalize(vGundukN.xyz), a = normalize(cross(n, vec3(0.0, 0.0, 1.0))), b = cross(a, n);
  vec2 q = vGunduk.xy, d = vec2(0.02, 0.0);
  float arah = arahTimbun(n, vGundukN.w);
  #define TINGGI(p) tinggiGunduk(p, vGunduk.z, vLengkung.w, vGundukN.w, arah)
  vec2 g = vec2(TINGGI(q + d.xy) - TINGGI(q - d.xy), TINGGI(q + d.yx) - TINGGI(q - d.yx));
  g = g * vGunduk.w / 0.04 + 2.0 * vLengkung.xy * q + vLengkung.z * q.yx;
  n -= (a * g.x + b * g.y) / vGunduk.z;
  // Riak dan butir seperti salju medan di sekelilingnya; dari jauh hilang bersama mip.
  vec2 p = vDuniaGunduk.xz, riak = (texture2D(skiDerau, p / 1.9).rg * 0.008 / 1.9 + texture2D(skiDerau, p.yx / 0.47).gr * 0.004 / 0.47);
  normal = normalize((viewMatrix * vec4(n - vec3(riak.x, 0.0, riak.y), 0.0)).xyz);
}
`;

export function ganti(sumber, cari, isi) {
  if (!sumber.includes(cari)) throw new Error(`Shader three berubah: ${cari} tidak ditemukan`);
  return sumber.replace(cari, isi);
}

// ---------- pemuatan aset ----------

let pemuat;
export function muatKtx2(renderer, url) {
  pemuat ??= new KTX2Loader().setTranscoderPath(new URL('../../three/examples/jsm/libs/basis/', import.meta.url).href);
  pemuat.detectSupport(renderer);
  return pemuat.loadAsync(url).then((t) => {
    t.onUpdate = () => { for (const m of t.mipmaps) m.data = null; }; // sudah di GPU
    return t;
  });
}

// Pekerja pengurainya memegang memori terus; dipanggil sesudah semua tekstur dimuat. Pemuatan berikutnya membuat pemuat baru.
export function lepasKtx2() { pemuat?.dispose(); pemuat = null; }

export async function muatAsetHutan(renderer) {
  const akar = new URL('../../aset/pohon/', import.meta.url).href;
  const ambil = async (n) => {
    const r = await fetch(akar + n);
    if (!r.ok) throw new Error(`${akar + n}: ${r.status}`);
    return r;
  };
  const [meta, bin, aw, ad, iw, id] = await Promise.all([
    ambil('pohon.json').then((r) => r.json()),
    ambil('pohon.bin').then((r) => r.arrayBuffer()),
    ...['atlas_warna', 'atlas_data', 'impostor_warna', 'impostor_data'].map((n) => muatKtx2(renderer, `${akar}${n}.ktx2`)),
  ]);
  for (const t of [aw, ad]) {
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 2;
    t.needsUpdate = true;
  }
  return { meta, bin, atlas: { warna: aw, data: ad }, impostor: { warna: iw, data: id } };
}

// Geometri satu LOD satu varian dari pohon.bin (susunan verteks di alat/vegetasi/pohon.py).
export function geometriVarian({ meta, bin }, v, lod) {
  const { verteks: [av, nv], indeks: [ai, ni] } = meta.varian[v].lod[lod];
  const g = new THREE.InstancedBufferGeometry();
  const f = new THREE.InterleavedBuffer(new Float32Array(bin, av, nv * 9), 9);
  const b = new THREE.InterleavedBuffer(new Int8Array(bin, av, nv * 36), 36);
  const u = new THREE.InterleavedBuffer(new Uint8Array(bin, av, nv * 36), 36);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(f, 3, 0));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(f, 2, 3));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(b, 3, 20, true));
  g.setAttribute('aSinggung', new THREE.InterleavedBufferAttribute(b, 3, 24, true));
  g.setAttribute('aBukaan', new THREE.InterleavedBufferAttribute(b, 4, 28, true));
  g.setAttribute('aSifat', new THREE.InterleavedBufferAttribute(u, 4, 32, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, ai, ni), 1));
  return g;
}

function kuad() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// Lajur tegak dua sisi untuk VERT_SILUET.
function lajur(baris) {
  const g = new THREE.InstancedBufferGeometry();
  const p = [], idx = [];
  for (let b = 0; b <= baris; b++) {
    p.push(-1, b / baris, 0, 1, b / baris, 0);
    if (b < baris) idx.push(2 * b, 2 * b + 1, 2 * b + 3, 2 * b, 2 * b + 3, 2 * b + 2);
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  g.setIndex(idx);
  return g;
}

function pasangInstance(g, kapasitas) {
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(kapasitas * LANGKAH), LANGKAH);
  buf.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buf, 4, 0));
  g.setAttribute('iData', new THREE.InterleavedBufferAttribute(buf, 4, 4));
  g.instanceCount = 0;
  return buf;
}

// ---------- hutan ----------

/**
 * hutan = medan.hutan dari dunia/tumbuhan.js: { data, petak }.
 * @param sisipShader (shader, material) dipanggil sesudah suntingan modul ini di onBeforeCompile semua material hutan.
 */
export async function buatHutan({ renderer, scene, medan, mutu = 'tinggi', aset, sisipShader }) {
  aset ??= await muatAsetHutan(renderer);
  const m = typeof mutu === 'string' ? MUTU_HUTAN[mutu] : mutu;
  const varian = aset.meta.varian;
  const pita = (d) => [d * 0.88, d * 1.12];
  const [a1, b1] = pita(m.d1), [a2, b2] = pita(m.d2);
  const { data } = medan.hutan, jumlah = data.length / LANGKAH;
  const petak = medan.hutan.petak.map((c) => {
    const kotak = new THREE.Box3();
    let puncak = -Infinity, dekat = b2;
    for (let o = c.awal * LANGKAH, akhir = o + c.semua * LANGKAH; o < akhir; o += LANGKAH) {
      const v = varian[data[o + 7]], s = data[o + 3] * 1.6; // 1.6: ragam lebar dan condong
      kotak.expandByPoint(_v.set(data[o] - v.radius * s, data[o + 1], data[o + 2] - v.radius * s));
      kotak.expandByPoint(_v.set(data[o] + v.radius * s, data[o + 1] + v.tinggi * s, data[o + 2] + v.radius * s));
      if (TIPIS.includes(data[o + 7])) dekat = Math.max(dekat, b2 * (RINDANG.includes(data[o + 7]) ? JAUH_RINDANG : JAUH_TIPIS));
      puncak = Math.max(puncak, data[o + 1] + (v.tinggi * 1.05 + v.radius * 0.5) * data[o + 3]);
    }
    return { ...c, kotak, puncak, dekat, bola: kotak.getBoundingSphere(new THREE.Sphere()), jarak: 0, uji: new THREE.Vector3(Infinity, 0, 0), sah: 0 };
  });

  const seragam = {
    uKamera: { value: new THREE.Vector3() },
    uWaktu: { value: 0 },
    uAngin: { value: new THREE.Vector3(1, 0, 0.3) },
    uSalju: { value: 0.55 },
    uWarnaSalju: { value: new THREE.Color(0.86, 0.89, 0.93) },
    uBingkai: { value: 0 },
    uPandang: { value: new THREE.Vector3(0, 0.5, 1).normalize() },
    uUkuran: { value: varian.map((v, i) => new THREE.Vector4(v.tinggi * 1.01, v.radius * 1.03, m.semak, jenisKecil(i) ? 1 : 0)) },
    uPiksel: { value: 0 },
    uKuad: { value: varian.map((v) => new THREE.Vector2(...v.kuad)) },
    uProfil: { value: varian.flatMap((v) => v.profil) },
  };

  function pasangSiluet(bahan, inti) {
    if (inti) bahan.defines = { ...bahan.defines, INTI: '' };
    bahan.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, seragam, { uRentang: { value: new THREE.Vector4() } });
      s.vertexShader = ganti(s.vertexShader, '#include <common>', `#include <common>\n${VERT_AWAL}uniform vec3 uPandang;\nuniform float uProfil[${JENIS.length * 9}];`);
      s.vertexShader = ganti(s.vertexShader, '#include <begin_vertex>', VERT_SILUET);
      sisipShader?.(s, bahan);
    };
    bahan.customProgramCacheKey = () => `hutan-siluet${inti ? '-inti' : ''}`;
    return bahan;
  }

  function pasang(bahan, { impostor, rentang, tipis = new THREE.Vector2(1, 1), bayang, pra }) {
    const tekstur = impostor ? aset.impostor : aset.atlas;
    bahan.defines = { ...bahan.defines, ...(impostor && { IMPOSTOR: '' }), ...(bayang && { ARAH_TETAP: '' }) };
    bahan.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, seragam, { uRentang: { value: rentang }, uTipis: { value: tipis }, uWarna: { value: tekstur.warna }, uData: { value: tekstur.data } });
      s.vertexShader = ganti(s.vertexShader, '#include <common>', `#include <common>\n${VERT_AWAL}${impostor ? VERT_IMPOSTOR_AWAL : VERT_JALA_AWAL}`);
      s.fragmentShader = ganti(s.fragmentShader, '#include <common>', `#include <common>\n${FRAG_AWAL}${FRAG_WARNA_AWAL}`);
      if (bayang || pra) {
        s.vertexShader = ganti(s.vertexShader, '#include <begin_vertex>', impostor ? VERT_IMPOSTOR : VERT_JALA);
        s.fragmentShader = ganti(s.fragmentShader, '#include <map_fragment>', pra ? FRAG_PRA : FRAG_BAYANG);
      } else {
        // posisi dihitung sebelum normal karena normal impostor ikut arah pandang
        s.vertexShader = ganti(s.vertexShader, '#include <beginnormal_vertex>', `${impostor ? VERT_IMPOSTOR : VERT_JALA}
          ${impostor ? '' : 'vNk = putarY(normal); vTk = putarY(aSinggung); vBk = putarY(aBukaan.xyz);'}
          vec3 objectNormal = ${impostor ? 'impN' : 'normalize(vBk)'};`);
        s.vertexShader = ganti(s.vertexShader, '#include <begin_vertex>', '');
        s.fragmentShader = ganti(s.fragmentShader, '#include <map_fragment>', FRAG_WARNA);
        s.fragmentShader = ganti(s.fragmentShader, '#include <normal_fragment_begin>', FRAG_NORMAL);
        s.fragmentShader = ganti(s.fragmentShader, '#include <lights_lambert_pars_fragment>', `#include <lights_lambert_pars_fragment>\n${FRAG_CAHAYA}`);
      }
      // Tanpa bersama.js (halaman uji pohon) potongan ini tidak ada, dan cahaya bawaan three yang dipakai.
      const lampu = THREE.ShaderChunk.lights_fragment_begin;
      if (!bayang && !pra && lampu.includes('skiMatahari(')) {
        s.vertexShader = ganti(s.vertexShader, '#include <common>', '#include <common>\n#include <ski_pars>\nvarying vec3 vMatahari;');
        s.vertexShader = ganti(s.vertexShader, '#include <project_vertex>', `${VERT_MATAHARI}#include <project_vertex>`);
        s.fragmentShader = ganti(s.fragmentShader, '#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${FRAG_MATAHARI}`);
        // Peta bayangan memuat tajuk pohon ini sendiri; titik contoh impostor digeser keluar tajuk ke arah matahari.
        s.fragmentShader = ganti(s.fragmentShader, '#include <lights_fragment_begin>', ganti(lampu, 'skiMatahari(skiPos, skiNorm, receiveShadow)', `matahariPohon(skiPos${impostor ? ' + skiArahMatahari * 4.5' : ''}, skiNorm)`));
      }
      sisipShader?.(s, bahan);
    };
    bahan.customProgramCacheKey = () => `hutan-${impostor ? 'i' : 'j'}-${bayang ? 'b' : pra ? 'p' : 'w'}`;
    return bahan;
  }

  const grup = new THREE.Group();
  grup.name = 'hutan';
  const jala = (g, bahan) => {
    const o = new THREE.Mesh(g, bahan);
    o.frustumCulled = false;
    o.matrixAutoUpdate = false;
    o.receiveShadow = true;
    grup.add(o);
    return o;
  };
  const bahanLambert = () => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const rentangLod = [new THREE.Vector4(-2, -1, a1, b1), new THREE.Vector4(a1, b1, a2, b2)], tipis = new THREE.Vector2(m.d1 / (m.d2 * JAUH_TIPIS), 1 / JAUH_RINDANG); // larch dan kayu mati hanya memakai LOD0
  const bahanLod = rentangLod.map((rentang) => pasang(Object.assign(bahanLambert(), { depthFunc: THREE.EqualDepth, depthWrite: false }), { rentang, tipis }));
  const bahanPra = rentangLod.map((rentang) => pasang(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, colorWrite: false }), { rentang, tipis, pra: true }));
  const lod = [0, 1].map((l) => varian.map((_, v) => {
    const o = jala(geometriVarian(aset, v, l), bahanLod[l]);
    o.name = `pohon-${JENIS[v]}-lod${l}`;
    o.userData.buf = pasangInstance(o.geometry, 64);
    const pra = o.userData.pra = jala(o.geometry, bahanPra[l]);
    pra.name = `pohon-${JENIS[v]}-pra${l}`;
    pra.renderOrder = -1;
    pra.receiveShadow = false;
    return o;
  }));
  const jauh = jala(kuad(), pasang(new THREE.MeshLambertMaterial(), { impostor: true, rentang: new THREE.Vector4(a2, b2, 1e8, 2e8), tipis: new THREE.Vector2(1 / JAUH_TIPIS, 1 / JAUH_RINDANG) }));
  jauh.name = 'pohon-jauh';
  jauh.userData.buf = pasangInstance(jauh.geometry, jumlah);
  const lereng = new Float32Array(jumlah * 3), bufLereng = new THREE.InstancedInterleavedBuffer(new Float32Array(jumlah * 3), 3).setUsage(THREE.DynamicDrawUsage);
  for (let i = 0, n = [0, 1, 0]; i < jumlah; i++) {
    const x = data[i * LANGKAH], z = data[i * LANGKAH + 2];
    medan.normal(x, z, n);
    lereng.set([-n[0] / n[1], -n[2] / n[1], medan.tinggi(x, z) - data[i * LANGKAH + 1]], i * 3);
  }
  jauh.geometry.setAttribute('iLereng', new THREE.InterleavedBufferAttribute(bufLereng, 3, 0));

  const jauhGunduk = 60; // lebih jauh dari ini gundukan tinggal garis terang bergerigi di kaki pohon
  const gGunduk = new THREE.InstancedBufferGeometry();
  {
    const p = [], idx = [], JARI = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.62, 0.8, 1], N = 20;
    for (const r of JARI) for (let k = 0; k <= N; k++) p.push(Math.cos(k / N * 2 * Math.PI), r, Math.sin(k / N * 2 * Math.PI));
    for (let r = 0; r + 1 < JARI.length; r++) for (let k = 0; k < N; k++) {
      const a = r * (N + 1) + k, b = a + N + 1;
      if (r) idx.push(a, a + 1, b);
      idx.push(a + 1, b + 1, b);
    }
    gGunduk.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
    gGunduk.setIndex(idx);
  }
  const bufGunduk = new THREE.InstancedInterleavedBuffer(new Float32Array(1024 * 12), 12).setUsage(THREE.DynamicDrawUsage);
  gGunduk.setAttribute('iPos', new THREE.InterleavedBufferAttribute(bufGunduk, 4, 0));
  gGunduk.setAttribute('iNormal', new THREE.InterleavedBufferAttribute(bufGunduk, 4, 4));
  gGunduk.setAttribute('iLengkung', new THREE.InterleavedBufferAttribute(bufGunduk, 4, 8));
  const bahanGunduk = new THREE.MeshLambertMaterial();
  bahanGunduk.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uKamera: seragam.uKamera, uSalju: seragam.uSalju, uBingkai: seragam.uBingkai, uJauhGunduk: { value: jauhGunduk } });
    s.vertexShader = ganti(s.vertexShader, '#include <common>', `#include <common>\n${VERT_GUNDUK_AWAL}`);
    s.vertexShader = ganti(s.vertexShader, '#include <beginnormal_vertex>', VERT_GUNDUK);
    s.vertexShader = ganti(s.vertexShader, '#include <begin_vertex>', '');
    s.fragmentShader = ganti(s.fragmentShader, '#include <common>', `#include <common>\nuniform float uSalju, uBingkai;\nvarying vec4 vGunduk, vGundukN, vLengkung;\nvarying vec3 vDuniaGunduk;\n${GLSL_GUNDUK}`);
    s.fragmentShader = ganti(s.fragmentShader, '#include <map_fragment>', FRAG_GUNDUK);
    s.fragmentShader = ganti(s.fragmentShader, '#include <normal_fragment_maps>', FRAG_GUNDUK_NORMAL);
    sisipShader?.(s, bahanGunduk);
  };
  bahanGunduk.customProgramCacheKey = () => 'hutan-gunduk';
  const gunduk = jala(gGunduk, bahanGunduk);
  gunduk.name = 'gundukan-salju';

  // Penjatuh bayangan: tak tampak di kamera utama (instanceCount 0), diisi hanya selama pass bayangan.
  // Pohon dekat memakai kuad impostor (tepi ranting terlihat), sisanya siluet pejal yang jauh lebih murah.
  // Dipisah per kaskade: kaskade sempit hanya menerima pohon yang masuk ke petanya, sebab di sana satu pohon menutup seluruh peta.
  // lebar = batas lebar kamera bayangan (m); jari dan maju sama dengan tingkat di mutu.js: setengah sisi petanya dan letak pusatnya di depan kamera.
  const KASKADE = [{ lebar: 30, jari: 11, maju: 7 }, { lebar: 130, jari: 48, maju: 34 }, { lebar: Infinity, ...m.bayang }];
  const kaskade = (k) => { const lebar = (k.right - k.left) / k.zoom; return KASKADE.findIndex((t) => lebar < t.lebar); };
  const rBayang = new THREE.Vector4(-2, -1, 1e8, 2e8);
  const bayangan = [];
  function jalaBayang(g, bahanDalam, tingkat) {
    const o = jala(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    o.customDepthMaterial = bahanDalam(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }));
    o.castShadow = true;
    o.receiveShadow = false;
    o.userData = { buf: pasangInstance(g, 64), jumlah: 0 };
    o.onBeforeShadow = (_r, _o, _k, kameraBayang) => {
      g.instanceCount = tingkat.includes(kaskade(kameraBayang)) ? o.userData.jumlah : 0;
    };
    o.onAfterShadow = () => { g.instanceCount = 0; };
    bayangan.push(o);
    return o;
  }
  const dalam = (b) => pasang(b, { impostor: true, bayang: true, rentang: rBayang });
  // Inti pejal pohon yang bayangannya bertekstur, digambar lebih dulu.
  const bayangInti = [0, 1].map((k) => jalaBayang(lajur(8), (b) => pasangSiluet(b, true), [k]));
  const bayangKuad = [jalaBayang(kuad(), dalam, [0]), jalaBayang(kuad(), dalam, [1]), jalaBayang(lajur(26), (b) => pasangSiluet(b), [0]), jalaBayang(lajur(26), (b) => pasangSiluet(b), [1]), jalaBayang(lajur(8), (b) => pasangSiluet(b), [2])];
  scene.add(grup);

  const daftar = lod.flat().map((o) => ({ o, n: 0 }));
  const daftarKuad = bayangKuad.map((o) => ({ o, n: 0 })), daftarInti = bayangInti.map((o) => ({ o, n: 0 }));
  const daftarBayang = [...daftarInti, ...daftarKuad];
  function tambah(d, o) {
    let { buf } = d.o.userData;
    if ((d.n + 1) * LANGKAH > buf.array.length) {
      const lama = buf.array;
      d.o.geometry.dispose();
      d.o.userData.buf = buf = pasangInstance(d.o.geometry, (lama.length / LANGKAH) * 2);
      buf.array.set(lama);
    }
    const t = buf.array, k = d.n++ * LANGKAH;
    for (let j = 0; j < LANGKAH; j++) t[k + j] = data[o + j];
  }
  // kuadrat jarak pangkal pohon ke kamera
  function kuadrat(o, pos) {
    const x = data[o] - pos.x, y = data[o + 1] - pos.y, z = data[o + 2] - pos.z;
    return x * x + y * y + z * z;
  }
  function kirim(buf, jumlah) {
    buf.clearUpdateRanges();
    if (!jumlah) return;
    buf.addUpdateRange(0, jumlah * buf.stride);
    buf.needsUpdate = true;
  }

  // Petak di balik punggung gunung: medan digambar sesudah hutan, jadi tanpa ini pohonnya diwarnai lalu tertimpa.
  // Hasilnya jarak (m) kamera boleh berpindah selama petak c pasti masih tertutup; 0 = mungkin terlihat.
  // Garis pandang ke pojok dan tengah atap petak masing-masing harus lewat di bawah permukaan salju. Bila mata bergeser d,
  // garis itu bergeser paling banyak d dan salju di bawahnya berubah paling banyak d kali kemiringan, maka selisihnya dibagi dua.
  function ukurTutup(c, mata) {
    const { min, max } = c.kotak;
    let sisa = Infinity;
    for (let k = 0; k < 5; k++) {
      const x = (k === 0 ? (min.x + max.x) / 2 : k & 1 ? min.x : max.x) - mata.x, z = (k === 0 ? (min.z + max.z) / 2 : k < 3 ? min.z : max.z) - mata.z, y = c.puncak - mata.y;
      const ruas = Math.min(40, Math.ceil(Math.hypot(x, z) / 14));
      let lebih = 0;
      for (let i = 1; i < ruas && lebih < 30; i++) {
        const f = i / ruas;
        lebih = Math.max(lebih, medan.tinggi(mata.x + x * f, mata.z + z * f) - mata.y - y * f);
      }
      sisa = Math.min(sisa, lebih - 2); // 2 m: beda jala medan jauh dari tinggi sebenarnya
      if (sisa < 4) return 0; // terlalu tipis: hasilnya kedaluwarsa hampir seketika
    }
    return sisa / 2;
  }

  const frustum = new THREE.Frustum();
  const matriks = new THREE.Matrix4();
  const bola = new THREE.Sphere();
  const kotakLonggar = new THREE.Box3();
  const _n = [0, 1, 0];
  // Daftar impostor, bayangan, dan gundukan disusun ulang hanya sesudah kamera berpindah PINDAH meter atau berputar PUTAR
  // radian; penyaringnya dilonggarkan sebesar itu, jadi daftar lama tetap memuat semua yang terlihat.
  const PINDAH = 1.2, PUTAR = 0.05;
  const JATAH_TUTUP = 40; // petak yang diuji ulang per frame
  const KUAD_BAYANG = 28; // m, batas kuad ke siluet
  const posSusun = new THREE.Vector3(Infinity, 0, 0), arahSusun = new THREE.Quaternion(), matahariSusun = new THREE.Vector3(), _q = new THREE.Quaternion();
  let zoomSusun = 0, giliran = 0, baruTertutup = 0, umur = 0, bayangTunda = false;
  let nPandang = 0, nDekat = 0;
  const pandang = [], dekat = [], tampak = [];
  // penjatuh per jala di bayangKuad: kuad kaskade 0 dan 1, siluet kaskade 0, 1, dan 2
  const calon = [[], [], [], [], []];
  let dariMatahari; // nilai urut dari sisi matahari
  const urutMatahari = (a, b) => dariMatahari(b) - dariMatahari(a);
  const urutJarak = (a, b) => a.jarak - b.jarak;

  // Yang hasilnya kedaluwarsa dianggap terlihat sampai diuji lagi.
  const tertutup = (c, pos) => c.sah > 0 && c.sah - c.uji.distanceTo(pos) > PINDAH;
  function ujiTutup(pos) {
    if (!nPandang) return;
    for (let i = 0, jatah = JATAH_TUTUP; i < nPandang && jatah; i++) {
      giliran = (giliran + 1) % nPandang;
      const c = pandang[giliran];
      if (c.uji.distanceToSquared(pos) < (c.sah > 0 ? (c.sah - PINDAH) * 0.6 : 3 + 0.03 * c.jarak) ** 2) continue;
      const dulu = c.sah > 0;
      c.sah = ukurTutup(c, pos);
      c.uji.copy(pos);
      if (c.sah > 0 && !dulu) baruTertutup++;
      jatah--;
    }
  }

  function susunJauh(pos) {
    nPandang = nDekat = 0;
    tampak.length = 0;
    for (const c of petak) {
      c.jarak = c.bola.center.distanceTo(pos) - c.bola.radius;
      if (c.jarak < c.dekat + PINDAH) dekat[nDekat++] = c;
      kotakLonggar.copy(c.kotak).expandByScalar(PINDAH + PUTAR * (c.jarak + 2 * c.bola.radius));
      if (!frustum.intersectsBox(kotakLonggar)) continue;
      if (c.jarak > b2) {
        pandang[nPandang++] = c;
        if (tertutup(c, pos)) continue;
      }
      tampak.push(c);
    }
    tampak.sort(urutJarak);
    const t = jauh.userData.buf.array;
    let k = 0;
    for (const c of tampak) {
      const baris = data.subarray(c.awal * LANGKAH, (c.awal + (c.jarak > m.semak ? c.pohon : c.semua)) * LANGKAH);
      t.set(baris, k);
      bufLereng.array.set(lereng.subarray(c.awal * 3, c.awal * 3 + baris.length / LANGKAH * 3), k / LANGKAH * 3);
      k += baris.length;
    }
    const n = k / LANGKAH;
    jauh.geometry.instanceCount = n;
    kirim(jauh.userData.buf, n);
    kirim(bufLereng, n);
  }

  // Jarak mendatar dari petak sampai bayangan pucuk tertingginya habis di salju; di lereng yang membelakangi matahari jauh lebih
  // panjang daripada di tempat datar. Dihitung sekali per arah matahari, hanya untuk petak yang dibutuhkan.
  function panjangBayang(c, sx, sz, landai) {
    if (c.arahBayang === matahariSusun.x) return c.bayang;
    c.arahBayang = matahariSusun.x;
    const { x, z } = c.bola.center;
    let t = 16;
    while (t < 600 && c.puncak - t * landai > medan.tinggi(x - sx * t, z - sz * t)) t += 16;
    return (c.bayang = t + c.bola.radius);
  }
  // Pohon di luar layar tetap menjatuhkan bayangan ke dalam layar: yang diuji ruang yang disapu kotak petaknya sepanjang bayangan.
  const longgarBayang = ({ jarak, bola, bayang }) => PINDAH + PUTAR * Math.min(jarak + 2 * bola.radius + bayang, 600);
  function bayangTampak(c, sx, sz, landai) {
    const { kotak: { min, max }, bayang } = c, longgar = longgarBayang(c);
    return frustum.planes.every(({ normal: n, constant }) => {
      const d = constant + n.x * (n.x > 0 ? max.x : min.x) + n.y * (n.y > 0 ? max.y : min.y) + n.z * (n.z > 0 ? max.z : min.z);
      return d + Math.max(0, -bayang * (n.x * sx + n.y * landai + n.z * sz)) > -longgar;
    });
  }

  // Sama, untuk satu pohon: bola setinggi pohonnya disapu sepanjang bayangan. Per bidang layar: normal, konstanta, sapuan per meter.
  const bidang = new Float64Array(30);
  function siapkanBidang(sx, sz, landai) {
    frustum.planes.forEach(({ normal: n, constant }, i) => bidang.set([n.x, n.y, n.z, constant, Math.min(0, n.x * sx + n.y * landai + n.z * sz)], i * 5));
  }
  function bayangPohonTampak(x, y, z, jari, panjang) {
    for (let i = 0; i < 30; i += 5) if (bidang[i] * x + bidang[i + 1] * y + bidang[i + 2] * z + bidang[i + 3] - panjang * bidang[i + 4] < -jari) return false;
    return true;
  }

  // Medan di bawah gundukan t[k..] didekati permukaan kuadratik di bidang singgungnya, dengan sumbu a dan b seperti di VERT_GUNDUK.
  function lengkungMedan(t, k) {
    const nx = t[k + 4], ny = t[k + 5], nz = t[k + 6], l = Math.hypot(nx, ny), e = 0.7, d = e * t[k + 3];
    _v.set(ny / l, -nx / l, 0); _w.crossVectors(_v, _v2.set(nx, ny, nz));
    const simpang = (u, w) => {
      const x = (_v.x * u + _w.x * w) * d, z = (_v.z * u + _w.z * w) * d;
      return (medan.tinggi(t[k] + x, t[k + 2] + z) + medan.tinggi(t[k] - x, t[k + 2] - z)) / 2 - t[k + 1]; // bagian lurusnya saling hapus
    };
    const xx = simpang(1, 0) / (e * e), zz = simpang(0, 1) / (e * e);
    t[k + 8] = xx; t[k + 9] = zz; t[k + 10] = simpang(1, 1) / (e * e) - xx - zz;
  }

  function susunBayang(pos) {
    const s = seragam.uPandang.value, datar = Math.max(Math.hypot(s.x, s.z), 1e-3), sx = s.x / datar, sz = s.z / datar, landai = Math.max(s.y / datar, 0.08);
    for (const d of daftarBayang) d.n = 0;
    for (const c of calon) c.length = 0;
    let nGunduk = 0;
    siapkanBidang(sx, sz, landai);
    _v.set(0, 0, -1).applyQuaternion(arahSusun);
    // Letak dilihat dari matahari: menyamping, dan naik. Peta tiap kaskade persegi di kedua sumbu itu, sejauh apa pun searah sinarnya.
    const samping = (x, z) => x * sz - z * sx, sejajar = 1 / Math.hypot(1, landai), naik = (x, y, z) => (y - (x * sx + z * sz) * landai) * sejajar;
    for (const k of KASKADE) { // pusatnya seperti di cahaya.js, tepinya dilonggarkan sebesar gerak kamera antarsusunan
      const x = pos.x + _v.x * k.maju, y = pos.y + _v.y * k.maju / 2, z = pos.z + _v.z * k.maju;
      k.samping = samping(x, z); k.naik = naik(x, y, z); k.tepi = k.jari + 2 * PINDAH + PUTAR * k.maju;
    }
    const diPeta = (k, a, b, r) => Math.abs(a - k.samping) < k.tepi + r && Math.abs(b - k.naik) < k.tepi + r;
    for (const c of petak) {
      const { x, y, z } = c.bola.center, a = samping(x, z), b = naik(x, y, z);
      if (!diPeta(KASKADE[2], a, b, c.bola.radius)) continue; // kedua peta sempit seluruhnya di dalam yang terluas
      const sapuan = panjangBayang(c, sx, sz, landai);
      if (c.jarak >= 60 && !bayangTampak(c, sx, sz, landai)) continue;
      const akhir = (c.awal + c.semua) * LANGKAH, longgar = longgarBayang(c);
      for (let o = c.awal * LANGKAH; o < akhir; o += LANGKAH) {
        const d = kuadrat(o, pos), v = data[o + 7];
        if (d < jauhGunduk * jauhGunduk && !jenisKecil(v) && nGunduk < 1024 && frustum.intersectsSphere(bola.set(_v.set(data[o], data[o + 1], data[o + 2]), 12))) {
          medan.normal(data[o], data[o + 2], _n);
          const t = bufGunduk.array, k = nGunduk++ * 12;
          t[k] = data[o]; t[k + 1] = medan.tinggi(data[o], data[o + 2]); t[k + 2] = data[o + 2];
          t[k + 3] = Math.min(varian[v].radius * 0.95 * data[o + 3], JARI_BATANG[v] * data[o + 3] + (RINDANG.includes(v) ? 1.1 : 1.6));
          t[k + 4] = _n[0]; t[k + 5] = _n[1]; t[k + 6] = _n[2]; t[k + 7] = data[o + 6];
          lengkungMedan(t, k); t[k + 11] = JARI_BATANG[v] * data[o + 3];
        }
        if (d > 3600 && jenisKecil(v)) continue;
        const separuh = varian[v].tinggi * data[o + 3] / 2, y = data[o + 1] + separuh, jari = separuh + varian[v].radius * 1.4 * data[o + 3];
        const a = samping(data[o], data[o + 2]), b = naik(data[o], y, data[o + 2]);
        // Sapuannya sepanjang bayangan petaknya: di seberang lembah bayangan pohon pendek pun sampai ratusan meter.
        if (!diPeta(KASKADE[2], a, b, jari) || !bayangPohonTampak(data[o], y, data[o + 2], jari + longgar, sapuan)) continue;
        calon[4].push(o);
        const siluet = d > KUAD_BAYANG * KUAD_BAYANG ? 2 : 0;
        for (let k = 0; k < 2; k++) {
          if (!diPeta(KASKADE[k], a, b, jari)) continue;
          calon[siluet + k].push(o);
          if (!siluet && v !== LARCH && v !== MATI && !RINDANG.includes(v) && !jenisKecil(v)) tambah(daftarInti[k], o);
        }
      }
    }
    gGunduk.instanceCount = nGunduk;
    gunduk.visible = nGunduk > 0;
    kirim(bufGunduk, nGunduk);
    // Kuad bertekstur dari yang terdekat ke matahari: tajuk pekat di depan menutup yang di belakang lewat uji kedalaman.
    dariMatahari = (o) => data[o] * sx + data[o + 2] * sz;
    calon.forEach((c, k) => {
      if (k < 2) c.sort(urutMatahari);
      for (const o of c) tambah(daftarKuad[k], o);
    });
    for (const d of daftarBayang) {
      d.o.userData.jumlah = d.n;
      d.o.visible = d.n > 0;
      kirim(d.o.userData.buf, d.n);
    }
  }

  function perbarui(kamera, dt, cuaca = {}) {
    seragam.uWaktu.value = (seragam.uWaktu.value + dt) % PUTARAN_ANGIN;
    if (cuaca.salju !== undefined) seragam.uSalju.value = cuaca.salju;
    if (cuaca.angin) seragam.uAngin.value.set(cuaca.angin[0], 0, cuaca.angin[1]);
    if (cuaca.matahari) seragam.uPandang.value.set(...cuaca.matahari).normalize();
    if (cuaca.bingkai !== undefined) seragam.uBingkai.value = cuaca.bingkai % 64;
    kamera.updateMatrixWorld();
    const pos = seragam.uKamera.value.setFromMatrixPosition(kamera.matrixWorld);
    frustum.setFromProjectionMatrix(matriks.multiplyMatrices(kamera.projectionMatrix, kamera.matrixWorldInverse), kamera.coordinateSystem);
    _q.setFromRotationMatrix(kamera.matrixWorld);
    // Bila seluruh pemicu sepi, petak yang baru diketahui tertutup dibuang sesekali.
    umur++;
    if (bayangTunda) { bayangTunda = false; susunBayang(pos); }
    const zoom = kamera.projectionMatrix.elements[0];
    if (renderer) seragam.uPiksel.value = 2 / (kamera.projectionMatrix.elements[5] * (cuaca.tinggiLayar ?? renderer.getDrawingBufferSize(_ukuran).y));
    const pindah = posSusun.distanceToSquared(pos);
    if (pindah > PINDAH * PINDAH || arahSusun.angleTo(_q) > PUTAR * 0.8 || Math.abs(zoom - zoomSusun) > 0.01 * zoom ||
        matahariSusun.distanceToSquared(seragam.uPandang.value) > 1e-4 || (umur > 8 && baruTertutup > 0)) {
      posSusun.copy(pos); arahSusun.copy(_q); matahariSusun.copy(seragam.uPandang.value);
      zoomSusun = zoom; baruTertutup = umur = 0;
      susunJauh(pos);
      // Saat meluncur, bayangan menyusul satu frame kemudian supaya kerjanya terbagi; sesudah lompatan langsung.
      if (pindah > 25) susunBayang(pos); else bayangTunda = true;
    }
    ujiTutup(pos);

    for (const d of daftar) d.n = 0;
    for (let i = 0; i < nDekat; i++) {
      const c = dekat[i], akhir = (c.awal + c.semua) * LANGKAH;
      if (!frustum.intersectsBox(c.kotak)) continue;
      for (let o = c.awal * LANGKAH; o < akhir; o += LANGKAH) {
        const kuadratJarak = kuadrat(o, pos);
        if (kuadratJarak >= c.dekat * c.dekat) continue;
        const v = data[o + 7], s = data[o + 3], rindang = RINDANG.includes(v), tipis = !rindang && TIPIS.includes(v), k = rindang ? JAUH_RINDANG ** 2 : 1;
        if (kuadratJarak >= b2 * b2 * (tipis ? JAUH_TIPIS ** 2 : k)) continue;
        bola.center.set(data[o], data[o + 1] + varian[v].tinggi * s * 0.5, data[o + 2]);
        bola.radius = Math.hypot(varian[v].tinggi * 0.55, varian[v].radius * 1.35) * s;
        if (!frustum.intersectsSphere(bola)) continue;
        if (tipis || kuadratJarak < b1 * b1 * k) tambah(daftar[v], o);
        if (!tipis && kuadratJarak > a1 * a1 * k) tambah(daftar[varian.length + v], o);
      }
    }
    for (const { o, n } of daftar) {
      o.geometry.instanceCount = n;
      o.visible = o.userData.pra.visible = n > 0;
      kirim(o.userData.buf, n);
    }
  }

  return { grup, perbarui, seragam, bayangan };
}
