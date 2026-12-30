// Salju yang bergerak: semburan ski, jejak, pita jejak jauh, salju turun, salju tertiup angin.
//
// const salju = buatSalju({ renderer, medan, uniformPasca, mutu })
//   tiap langkah:  salju.tulis(id, keadaan, { pose, dt })   untuk tiap pemain ski (pemain, perekam, NPC dekat)
//                  salju.langkah(dt, kamera, cuaca)         sekali, sesudah semua tulis dan sesudah kamera dipasang
//   adegan utama:  scene.add(salju.pita)                    pita jejak jauh
//   pasca:         pasca.gambar(scene, kamera, dt, { efek: salju.adegan })
//   medan:         salju.jejak.{tekstur, pusat, ukuran}
// cuaca = { salju: 0..1, angin: [x,y,z] m/s, kristal: 0..1, tertiup: 0..1, kabin: true selama kamera di ruang tertutup }
import {
  AddEquation, BufferGeometry, Color, CustomBlending, DstColorFactor, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, BufferAttribute, LinearFilter, Mesh, OneFactor,
  OneMinusSrcAlphaFactor, Scene, ShaderMaterial, SrcColorFactor, Vector2, Vector3, WebGLRenderTarget, ZeroFactor,
} from 'three';
import { uniformBersama } from '../render/bersama.js';
import { uniformProperti } from '../render/properti/bahan.js';
import { JENIS, buatJejak } from './jejak.js';

const MUTU_SALJU = {
  tinggi: { butir: 8192, kabut: 3584, turun: 9000, kristal: 1800, resolusiJejak: 4096, laju: 1 },
  sedang: { butir: 5120, kabut: 2048, turun: 8000, kristal: 1100, resolusiJejak: 3072, laju: 0.65 },
  ringan: { butir: 3072, kabut: 1024, turun: 6000, kristal: 600, resolusiJejak: 2048, laju: 0.35 },
};
const G = 9.81;
const jepit = (v, a, b) => (v < a ? a : v > b ? b : v);
const halus = (a, b, v) => { const t = jepit((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const acak = () => Math.random(); // dicari saat dipakai: main.js memasang benih rekaman sesudah modul ini dimuat
const normal2 = () => (acak() + acak() + acak() - 1.5) * 1.15; // kira-kira normal, simpangan 0,57

// Lintasan partikel dihitung utuh di shader dari keadaan lahirnya, jadi CPU hanya menulis yang baru.
const GLSL_LINTASAN = `
attribute vec4 aAwal;   // posisi lahir, waktu lahir
attribute vec4 aLaju;   // kecepatan lahir, umur
attribute vec4 aSifat;  // ukuran, hambatan, acak, kepekatan
attribute vec2 aTanah;  // normal tanah xz
uniform float waktu;
uniform vec3 angin;
uniform vec2 ukuranLayar;
uniform float bebas; // meter kosong di sekitar lensa (di dalam kabin)
vec3 aduk(vec3 p) {
  return vec3(sin(p.y * 1.7 + p.z * 1.1) + 0.5 * sin(p.z * 3.9 + p.x * 2.3), sin(p.z * 1.5 + p.x * 1.3) + 0.5 * sin(p.x * 3.7 + p.y * 2.9),
    sin(p.x * 1.6 + p.y * 1.2) + 0.5 * sin(p.y * 4.1 + p.z * 2.7));
}
#ifdef KABUT
// Debu halus (hambatan besar) melayang dan turun pelan; lembar padat tetap jatuh seperti salju.
vec3 lajuAkhir() { return angin * clamp(aSifat.y * 0.16, 0.0, 1.0) + vec3(0.0, -9.81 * mix(1.0, 0.12, smoothstep(1.8, 3.0, aSifat.y)) / aSifat.y, 0.0); }
#else
vec3 lajuAkhir() { return angin * clamp(aSifat.y * 0.16, 0.0, 1.0) + vec3(0.0, -9.81 / aSifat.y, 0.0); }
#endif
vec3 lintasan(float t) {
  float k = aSifat.y;
  vec3 akhir = lajuAkhir();
  return aAwal.xyz + (aLaju.xyz - akhir) * (1.0 - exp(-k * t)) / k + akhir * t;
}`;

const GLSL_CAHAYA = `
// Hamburan salju lepas: isotropik ditambah lobus maju, jadi menyala saat melawan matahari.
float hamburan(float mu) {
  float g = 0.72, d = 1.0 + g * g - 2.0 * g * mu;
  return 0.70 + min(1.25 * (1.0 - g * g) / (d * sqrt(d)), 6.0);
}
float suryaDi(vec3 p) { vec2 j = skiBayangJauh(p); return j.x * j.y * skiBayangAwan(p); }
// Pasangan E.gb di fragmenMedan (render/medan.js): menatap matahari rendah, salju memantulkan pijar keemasan di sekelilingnya.
vec3 suryaSalju(float mu) { vec3 s = skiWarnaMatahari; s.gb = max(s.gb, s.r * vec2(0.86, 0.60) * smoothstep(0.80, 0.97, mu)); return s; }`;

const GLSL_DALAM = `
uniform sampler2D tDalam;
uniform vec2 dekatJauh;
float jarakAdegan() {
  float z = texture2D(tDalam, gl_FragCoord.xy / ukuranLayar).r;
  #ifdef DALAM_BALIK
  return dekatJauh.x * dekatJauh.y / (dekatJauh.x + z * (dekatJauh.y - dekatJauh.x));
  #else
  return dekatJauh.x * dekatJauh.y / (dekatJauh.y - z * (dekatJauh.y - dekatJauh.x));
  #endif
}`;

const V_BUTIR = `
#include <ski_pars>
${GLSL_LINTASAN}
${GLSL_CAHAYA}
uniform mat4 vpLalu;
uniform vec2 ranaDt; uniform sampler2D tEksposur;
// Rana yang sama dengan blur gerak. ranaDt: x selang frame (s), y panjang jejak.
float rana() { return clamp(texelFetch(tEksposur, ivec2(0), 0).g, 1.0 / 4000.0, 1.0 / 60.0) * ranaDt.y; }
vec3 lajuSaat(float t) { vec3 akhir = lajuAkhir(); return (aLaju.xyz - akhir) * exp(-aSifat.y * t) + akhir; }
varying vec2 vQ; varying vec3 vWarna; varying float vAlfa, vJarak, vGores, vLunak;
void main() {
  float umur = waktu - aAwal.w;
  if (umur < 0.0 || umur > aLaju.w) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float bukaan = rana();
  vec3 p = lintasan(umur) + aduk(aAwal.xyz * 2.0 + aSifat.z * 6.0 + umur) * 0.03 * umur * aSifat.y;
  vec3 pl = p - lajuSaat(umur) * bukaan;
  vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.0);
  // Posisi saat rana dibuka: kamera ikut dimundurkan sebesar bagian rana dari satu frame.
  vec4 kini = projectionMatrix * viewMatrix * vec4(pl, 1.0), lalu = vpLalu * vec4(pl, 1.0);
  if (c.w < 0.12 || kini.w < 0.05 || lalu.w < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float f = clamp(bukaan / ranaDt.x, 0.0, 1.0);
  vec2 a = c.xy / c.w, b = mix(kini.xy / kini.w, lalu.xy / lalu.w, f);
  vec2 sumbu = (a - b) * ukuranLayar * 0.5;
  float L = length(sumbu);
  vec2 arah = L > 0.01 ? sumbu / L : vec2(1.0, 0.0);
  L = min(L, ukuranLayar.y / 60.0); // goresan panjang yang berjajar terbaca sebagai rumput
  float skala = projectionMatrix[1][1] * ukuranLayar.y * 0.5, px = aSifat.x * skala / c.w;
  // Lensa kamera aksi berfokus jauh: butir yang ditembus kamera melunak. Kaburnya tak melebarkan butir lewat 1/640 lebar gambar; bongkah tampil sebesar ukurannya.
  float kabur = 0.0045 * skala * max(1.0 / c.w - 1.0 / 3.0, 0.0), lebar = min(max(px + kabur, 1.3), max(max(ukuranLayar.x / 640.0, min(px, ukuranLayar.x / 160.0)), 1.3));
  vLunak = min(kabur / lebar, 1.0);
  L = max(L, lebar * 0.9);
  // Energi tetap: butir lebih kecil dari satu piksel atau yang tergores panjang menjadi lebih tipis.
  float liput = min(px * px / (lebar * lebar), 1.0) * lebar / (lebar + L);
  // Pemudaran di depan lensa supaya butir raksasa tidak menutup gambar.
  vAlfa = clamp(aSifat.w * pow(liput, 0.85) * smoothstep(0.12 + bebas, 0.5 + 1.6 * bebas, c.w), 0.0, 1.0);
  vQ = position.xy;
  vec2 s = (arah * position.x * (lebar + L) * 0.5 + vec2(-arah.y, arah.x) * position.y * lebar * 0.5);
  vec2 tengah = (a + b) * 0.5;
  gl_Position = vec4((tengah + s * 2.0 / ukuranLayar) * c.w, c.z, c.w);
  vJarak = c.w; vGores = L / lebar;
  // Seterang salju di sebelahnya, menyala melawan matahari; tiap butir menghadap ke arah lain.
  vec3 n = vec3(aTanah.x, sqrt(max(1.0 - dot(aTanah, aTanah), 0.05)), aTanah.y);
  float mu = dot(normalize(p - cameraPosition), skiArahMatahari);
  vWarna = (suryaSalju(mu) * max(dot(skiArahMatahari, n), 0.12) * suryaDi(p) * (1.0 + 0.9 * smoothstep(0.1, 0.95, mu)) + skiIradiansiLangit(n))
    * vec3(0.925, 0.938, 0.948) * 0.318 * (0.85 + 0.5 * fract(aSifat.z * 91.7));
}`;
const F_BUTIR = `
uniform vec2 ukuranLayar;
${GLSL_DALAM}
varying vec2 vQ; varying vec3 vWarna; varying float vAlfa, vJarak, vGores, vLunak;
void main() {
  if (jarakAdegan() < vJarak - 0.02) discard;
  // Goresan berujung bulat: lingkaran yang disapu sepanjang vGores kali lebarnya.
  float a = vAlfa * (1.0 - smoothstep(mix(0.2, 0.0, vLunak), 1.0, length(vec2(max(abs(vQ.x) * (1.0 + vGores) - vGores, 0.0), vQ.y))));
  gl_FragColor = vec4(vWarna * a, a);
}`;

const V_KABUT = `
#include <ski_pars>
${GLSL_LINTASAN}
${GLSL_CAHAYA}
varying vec2 vQ; varying float vAlfa, vJarak, vSobek, vJauh;
#ifndef BAYANGAN
varying vec3 vSurya, vLangit, vPantul, vSalju, vPos, vDunia; varying vec4 vAlas; varying float vUmur, vTebal, vTegak;
#endif
void main() {
  float umur = waktu - aAwal.w;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (umur < 0.0 || umur > aLaju.w) return;
  float u = umur / aLaju.w, gepeng = aSifat.x < 0.0 ? 1.0 : 0.0, besar = abs(aSifat.x);
  vec3 p = lintasan(umur) + aduk(aAwal.xyz * 1.3 + aSifat.z * 5.0 + umur * 0.8) * (0.05 + 0.10 * besar) * umur;
  // Massa tiap gumpal tetap: paling padat saat lahir di tepi ski, lalu mengembang dan menipis.
  float mekar = 1.0 + 3.3 * sqrt(u), jari = besar * 0.35 * mekar;
  vQ = position.xy;
  vAlfa = aSifat.w * smoothstep(0.0, 0.03, u) * (1.0 - u) * (gepeng > 0.5 ? 1.0 : 1.0 / mekar);
  // Dari jauh gumpalnya tinggal beberapa piksel dan terbaca sebagai duri: dilebarkan dengan massa tetap supaya menyatu jadi kabut.
  vJauh = smoothstep(13.0, 20.0, distance(p, cameraPosition));
  jari *= 1.0 + vJauh; vAlfa /= (1.0 + vJauh) * (1.0 + vJauh);
  vSobek = u;
  vec3 n = normalize(vec3(aTanah.x, sqrt(max(1.0 - dot(aTanah, aTanah), 0.05)), aTanah.y));
  float langitDatar = skiIradiansiLangit(vec3(0.0, 1.0, 0.0)).g;
  float rata = 1.0 - smoothstep(0.08, 0.4, skiWarnaMatahari.g / (skiWarnaMatahari.g + langitDatar));
  vAlfa *= 1.0 - 0.45 * rata; // di cahaya rata semburan nyaris tak tampak
  #ifdef BAYANGAN
  // Diproyeksikan sepanjang sinar matahari ke bidang tanah tempat semburan lahir.
  float turun = max(dot(skiArahMatahari, n), 0.12), jauh = max(dot(p - aAwal.xyz, n) + 0.03, 0.0) / turun;
  vec3 pusat = p - skiArahMatahari * jauh;
  vAlfa *= mix(1.0, 0.15, u) * (1.0 - smoothstep(0.5, 4.0, jauh)) * suryaDi(p) * (1.0 - gepeng);
  if (vAlfa < 0.015) return;
  vec3 t = normalize(cross(n, vec3(0.0, 0.0, 1.0))), b = cross(n, t);
  vec2 r = vQ * 1.25;
  // Matahari rendah memanjangkan bayangan bola kabut searah sinarnya.
  vec3 w = (t * r.x + b * r.y) * jari, sejajar = skiArahMatahari - n * dot(skiArahMatahari, n);
  sejajar /= max(length(sejajar), 1e-3);
  w += sejajar * dot(w, sejajar) * (min(1.0 / turun, 2.2) - 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(pusat + w + n * 0.02, 1.0);
  vJarak = gl_Position.w;
  #else
  vec4 m = viewMatrix * vec4(p, 1.0);
  vJarak = -m.z; vTebal = jari;
  if (vJarak < 0.15) return;
  vAlfa *= smoothstep(0.4 + bebas, 1.7 + 1.4 * bebas, vJarak);
  if (vAlfa < 0.012) return; // ekor hidupnya paling lebar tetapi sudah tak terlihat
  vec2 r = vQ * jari;
  if (gepeng > 0.5) r *= vec2(1.7, 0.42);
  vDunia = p + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * r.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * r.y;
  m.xy += r;
  gl_Position = projectionMatrix * m;
  vPos = m.xyz;
  vAlas.xyz = mat3(viewMatrix) * n; vAlas.w = -dot(vAlas.xyz, (viewMatrix * vec4(aAwal.xyz, 1.0)).xyz);
  // 1 bila mataharinya cukup tinggi untuk menyinari hamparan salju. Di senja pun warnanya terutama warna salju di bawahnya:
  // serbuk biru di atas salju merah muda terbaca menggantung, dan serbuk merah muda menyala sendiri di atas salju biru.
  vTegak = 1.0 - rata;
  vec3 v = normalize(p - cameraPosition);
  float siang = smoothstep(0.2, 0.34, skiArahMatahari.y), surya = suryaDi(p + n * 0.15), nl = max(dot(skiArahMatahari, n), 0.0), mu = dot(v, skiArahMatahari);
  // Melawan matahari hamparannya sendiri sudah menyala: awannya terbaca dari kepadatannya, bukan dari terangnya.
  vAlfa = min(vAlfa * (1.0 + 0.55 * smoothstep(-0.1, 0.6, mu) * vTegak), 1.0);
  // Hamburan berulang di antara butir mencampur sinar hangat dengan langit: awan serbuk senja lebih putih daripada mataharinya.
  vSurya = mix(vec3(dot(skiWarnaMatahari, vec3(0.2126, 0.7152, 0.0722))), skiWarnaMatahari, 0.38) * 0.318 * surya;
  // Butir salju nyaris tak menyerap: di cahaya rata awannya seterang salju di belakangnya, tidak pernah lebih gelap.
  vLangit = skiIradiansiLangit(vec3(0.0, 1.0, 0.0)) * vec3(0.485, 0.495, 0.503) * 0.318 * (1.0 + 0.12 * rata);
  // Di tempat teduh salju di sekelilingnya pun teduh: yang dipantulkannya hanya langit.
  vPantul = mix(0.93 * skiIradiansiLangit(vec3(0.0, 1.0, 0.0)), skiPantulSalju, surya) * vec3(0.485, 0.495, 0.503) * 0.318 * (1.0 + 0.12 * rata);
  // Di bawah matahari yang tinggi semburan sewarna hamparan di sebelahnya dan sedikit lebih terang; saat dilihat melawan matahari
  // ia ikut menyala sekuat hamparannya (hamburan ke depan yang sama dengan render/medan.js).
  vSalju = (suryaSalju(mu) * nl * surya + skiIradiansiLangit(n)) * vec3(0.925, 0.938, 0.948) * 0.318;
  vSalju *= (mix(1.04, 1.16, siang) + mix(0.12, 0.55, siang) * pow(1.0 - max(-dot(n, v), 0.02), 3.0) * smoothstep(-0.2, 1.0, mu))
    * mix(0.95, 1.10, smoothstep(0.03, 0.6, dot(p - aAwal.xyz, n))) * (0.93 + 0.16 * fract(aSifat.z * 7.7));
  // Kabut tipis menyala melawan matahari; gumpal padat menghamburkan berkali-kali dan tak lebih terang dari salju tersinari.
  vUmur = mix(min(hamburan(mu), 2.0), mix(0.22, 1.05, nl) * (1.0 + 0.6 * smoothstep(-0.2, 0.9, mu)), smoothstep(0.08, 0.32, aSifat.w));
  #endif
}`;
const F_KABUT = `
uniform vec2 ukuranLayar;
${GLSL_DALAM}
uniform sampler2D skiDerau;
varying vec2 vQ; varying float vAlfa, vJarak, vSobek, vJauh;
#ifndef BAYANGAN
varying vec3 vSurya, vLangit, vPantul, vSalju, vPos, vDunia; varying vec4 vAlas; varying float vUmur, vTebal, vTegak;
#endif
void main() {
  float d = jarakAdegan(), a = max(1.0 - dot(vQ, vQ), 0.0);
  a *= a * vAlfa;
  #ifdef BAYANGAN
  // Hanya di permukaan salju: badan dan ski yang berdiri di atasnya tidak ikut teduh.
  gl_FragColor = vec4(1.0 - a * (1.0 - smoothstep(0.5, 1.0, abs(d - vJarak) / (0.25 + 0.05 * vJarak))));
  #else
  a *= smoothstep(0.0, 0.35 * vTebal + 0.03, d - vJarak + 0.02);
  if (a < 0.003) discard;
  // Koyakannya diambil di ruang dunia: gumpal yang bertumpuk memakai pola yang sama, jadi menyatu menjadi satu lembar.
  vec2 w = vDunia.xz + vDunia.y * vec2(0.83, -0.71);
  float gumpal = texture2D(skiDerau, w * 0.42).b; vec2 halus = texture2D(skiDerau, w.yx * 1.9).ba; // halus.y = butiran
  float koyak = gumpal * 0.6 + halus.x * 0.4;
  // Pekat dan bergumpal di dekat ski, robek dan cepat menipis ke atas: awan yang rata memudarkan orang di belakangnya dari kepala sampai kaki.
  float tinggi = dot(vPos, vAlas.xyz) + vAlas.w, dekat = 1.0 - vJauh, bawah = (1.0 - smoothstep(0.1, 0.7, tinggi)) * dekat, atas = smoothstep(0.15, 1.3, tinggi) * dekat;
  float ambang = mix(mix(0.30, 0.38, bawah), 0.62, atas), lebar = mix(mix(0.38, 0.24, bawah), 0.16, atas);
  float robek = max((0.35 + 0.65 * smoothstep(0.0, 0.5, vSobek)) * (1.0 - 0.7 * vJauh), max(atas, 0.85 * bawah));
  a *= mix(1.0, smoothstep(ambang, ambang + lebar, mix(koyak, gumpal, 0.6 * atas)) * mix(1.5, 2.1, bawah), robek) * (1.0 - 0.6 * atas);
  a *= mix(1.0, 0.55 + 1.3 * halus.y, smoothstep(0.05, 0.4, tinggi) * dekat);
  // Bagian bawah lembar sedikit lebih redup, tetapi tak pernah lebih gelap daripada salju di belakangnya: yang gelap terbaca sebagai asap.
  float terang = smoothstep(-0.02, 0.45, tinggi + (koyak - 0.5) * 0.35);
  vec3 c = vSurya * vUmur * mix(0.45, 1.0, terang) * 0.85 + vLangit * mix(0.96, 1.0, terang) + vPantul * mix(0.85, 0.9, terang);
  c = mix(c, vSalju * mix(0.98, 1.06, terang), vTegak);
  a = min(a, 1.0);
  gl_FragColor = vec4(c * a, a);
  #endif
}`;

// Teduh semburan dikumpulkan dulu sebagai sisa cahaya di gambar setengah ukuran, lalu dikalikan sekali ke adegan: sebanyak apa pun
// gumpal yang menumpuk, saljunya tidak pernah lebih gelap daripada salju yang kehilangan matahari.
const V_TEDUH = `
#include <ski_pars>
uniform vec3 tanah;
varying vec3 vTeduh; varying float vSiang;
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
  vec3 langit = skiIradiansiLangit(tanah), surya = skiWarnaMatahari * max(dot(skiArahMatahari, tanah), 0.0) * smoothstep(0.02, 0.12, skiArahMatahari.y);
  vSiang = smoothstep(0.2, 0.34, skiArahMatahari.y);
  vTeduh = langit / max(langit + surya, vec3(1e-4));
  vTeduh = mix(vec3(1.0), mix(vec3(dot(vTeduh, vec3(0.2126, 0.7152, 0.0722))), vTeduh, 0.8), 0.8);
}`;
const F_TEDUH = `
uniform sampler2D tTeduh; uniform vec2 ukuranLayar;
varying vec3 vTeduh; varying float vSiang;
void main() {
  // Yang tipis tak berbayang, yang padat berbayang satu bidang; di siang hari cahaya masih menembus kabutnya, jadi bayangannya muda dan bertepi lebar.
  float sisa = 1.0 - mix(1.0, 0.7, vSiang) * smoothstep(mix(0.28, 0.2, vSiang), mix(0.95, 1.1, vSiang), 1.0 - texture2D(tTeduh, gl_FragCoord.xy / ukuranLayar).r);
  if (sisa > 0.995) discard;
  gl_FragColor = vec4(mix(vTeduh, vec3(1.0), sisa), 1.0);
}`;

// Salju turun: butir tersebar di kotak yang membungkus kamera; x acak menentukan lapisnya.
const V_TURUN = `
#include <ski_pars>
attribute vec4 aAcak;
uniform float waktu, banyak, kristal, bebas;
uniform vec3 geserTurun[4], lajuTurun;
uniform mat4 uRuang[${uniformProperti.uRuang.value.length}];
uniform mat4 vpLalu;
uniform vec2 ranaDt; uniform sampler2D tEksposur;
uniform vec2 ukuranLayar;
float rana() { return clamp(texelFetch(tEksposur, ivec2(0), 0).g, 1.0 / 4000.0, 1.0 / 60.0) * ranaDt.y; }
${GLSL_CAHAYA}
varying vec2 vQ; varying vec3 vWarna; varying float vAlfa, vJarak, vLunak, vGores; varying vec2 vBentuk;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  bool es = aAcak.w > 1.0;
  float nomor = fract(aAcak.w);
  if (nomor > (es ? kristal : banyak)) return;
  float undi = fract(aAcak.w * 77.7);
  int lapis = es ? 3 : undi < 0.30 ? 0 : undi < 0.62 ? 1 : 2;
  // Segelintir keping lewat sejengkal di depan lensa. Kotaknya seperempat kotak lapis 0, jadi geserannya tetap menyambung.
  bool lensa = !es && undi < 0.014;
  float sisi = lensa ? 1.25 : lapis == 0 ? 5.0 : lapis == 1 ? 11.0 : lapis == 2 ? 30.0 : 16.0;
  vec3 r = mod(aAcak.xyz * sisi + geserTurun[lapis], sisi) - sisi * 0.5;
  vec3 goyang = vec3(sin(waktu * 2.1 + aAcak.x * 40.0), 0.0, cos(waktu * 1.7 + aAcak.y * 40.0)) * (es ? 0.03 : 0.10);
  vec3 p = cameraPosition + r + goyang;
  for (int i = 0; i < uRuang.length() && !es; i++) {
    vec3 q = abs((uRuang[i] * vec4(p, 1.0)).xyz);
    if (max(q.x, max(q.y, q.z)) < 1.0) return;
  }
  vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.0);
  if (c.w < (lensa ? 0.12 : 0.18)) return;
  float bukaan = max(rana(), 1.0 / 260.0); // kamera aksi memperlambat rana di cuaca buruk
  vec3 pl = p - lajuTurun * bukaan * (es ? 0.1 : 1.0);
  vec4 kini = projectionMatrix * viewMatrix * vec4(pl, 1.0), lalu = vpLalu * vec4(pl, 1.0);
  if (kini.w < 0.08 || lalu.w < 0.08) return;
  float f = clamp(bukaan / ranaDt.x, 0.0, 1.0);
  vec2 a = c.xy / c.w, b = mix(kini.xy / kini.w, lalu.xy / lalu.w, f);
  vec2 sumbu = (a - b) * ukuranLayar * 0.5;
  float L = length(sumbu);
  vec2 arah = L > 0.01 ? sumbu / L : vec2(1.0, 0.0);
  L = min(L, 220.0);
  float besar = es ? 0.0016 : mix(0.004, 0.011, aAcak.y * aAcak.y) * (lapis == 2 ? 1.6 : 1.0);
  float skala = projectionMatrix[1][1] * ukuranLayar.y * 0.5;
  // Lensa kamera aksi berfokus jauh: butir di depan lensa menjadi bulatan kabur.
  float kabur = 0.0030 * skala * max(1.0 / c.w - 1.0 / 3.5, 0.0);
  float px = besar * skala / c.w, lebar = max(px + kabur, 1.2);
  float liput = min(px * px / (lebar * lebar), 1.0) * lebar / (lebar + L);
  vLunak = clamp(kabur / lebar, 0.0, 1.0);
  float tepi = 1.0 - smoothstep(0.72, 1.0, length(r) / (sisi * 0.5));
  if (lensa) { lebar = ukuranLayar.y * mix(0.014, 0.042, aAcak.y * aAcak.y) * min(0.4 / c.w, 1.6); vLunak = 0.55; }
  vAlfa = clamp(liput * (lapis == 2 ? 7.0 : 4.5), 0.0, 0.85) * tepi * smoothstep(0.18 + bebas, 0.4 + 1.6 * bebas, c.w);
  if (lensa) vAlfa = mix(0.3, 0.75, aAcak.x) * lebar / (lebar + 0.6 * L) * tepi * smoothstep(0.12, 0.2, c.w) * step(bebas, c.w);
  vec3 v = normalize(p - cameraPosition);
  float mu = dot(v, skiArahMatahari), surya = suryaDi(p);
  vWarna = (skiWarnaMatahari * surya * hamburan(mu) * 0.6 + (skiIradiansiLangit(vec3(0.0, 1.0, 0.0)) + skiPantulSalju) * 0.60) * (lensa ? 0.36 : 0.62);
  if (es) {
    // Lempeng es berputar: berkilat sekejap saat sudutnya memantulkan matahari.
    float kilat = pow(max(sin(waktu * (3.0 + 9.0 * aAcak.y) + aAcak.x * 90.0), 0.0), 28.0) * (0.15 + pow(max(mu, 0.0), 6.0) * 1.6);
    vAlfa = tepi * kilat * surya * lebar / (lebar + L) * step(bebas, c.w);
    vWarna = skiWarnaMatahari * 1.1;
  }
  if (vAlfa < 0.004) return;
  vec2 s = arah * position.x * (lebar + L) * 0.5 + vec2(-arah.y, arah.x) * position.y * lebar * 0.5;
  gl_Position = vec4(((a + b) * 0.5 + s * 2.0 / ukuranLayar) * c.w, c.z, c.w);
  vQ = position.xy; vJarak = c.w; vGores = L / lebar; vBentuk = aAcak.xy * 6.283;
}`;
const F_TURUN = `
uniform vec2 ukuranLayar;
${GLSL_DALAM}
varying vec2 vQ; varying vec3 vWarna; varying float vAlfa, vJarak, vLunak, vGores; varying vec2 vBentuk;
void main() {
  if (jarakAdegan() < vJarak) discard;
  // Kepingan nyata menggumpal tak beraturan; yang kabur di depan lensa kembali membulat dan tepinya lenyap perlahan.
  vec2 q = vec2(sign(vQ.x) * max(abs(vQ.x) * (1.0 + vGores) - vGores, 0.0), vQ.y);
  float sudut = atan(q.y, q.x), lekuk = 1.0 - (1.0 - 0.6 * vLunak) * (0.20 + 0.16 * sin(sudut * 2.0 + vBentuk.x) + 0.12 * sin(sudut * 3.0 + vBentuk.y));
  // Tepi lembut dan ujung goresan yang menipis; tanpa keduanya butir dekat terbaca sebagai persegi panjang.
  float a = vAlfa * (1.0 - smoothstep(mix(0.15, 0.0, vLunak), 1.0, length(q) / lekuk)) * (1.0 - vQ.x * vQ.x * min(vGores, 1.0));
  gl_FragColor = vec4(vWarna * a, a);
}`;

const V_PITA = `
#include <ski_pars>
attribute vec4 aA, aB; // titik awal + setengah lebar, titik akhir + kekuatan
uniform vec2 pusatJejak, ukuranLayar;
uniform float setengahJejak, pitaTulis;
varying float vK, vV, vSurya;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (aA.w <= 0.0) return;
  vec3 p = mix(aA.xyz, aB.xyz, position.y * 0.5 + 0.5), d = aB.xyz - aA.xyz;
  vec3 s = normalize(vec3(-d.z, 0.0, d.x));
  vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.0);
  float px = projectionMatrix[1][1] * ukuranLayar.y * 0.5 / max(c.w, 0.1);
  float lebar = max(aA.w, 0.6 / px);
  vec2 q = abs(p.xz - pusatJejak) / setengahJejak;
  // Di dalam jangkauan tekstur jejak, pita menghilang supaya tidak tergambar dua kali.
  vK = aB.w * aA.w / lebar * smoothstep(0.86, 0.97, max(q.x, q.y)) * exp(-(skiKabutP.x + skiKabutP.y + skiUdara.g) * c.w);
  // Ruas yang sebentar lagi ditimpa memudar dulu.
  float sisa = float(gl_InstanceID) - pitaTulis;
  vK *= smoothstep(0.0, 768.0, sisa < 0.0 ? sisa + PITA : sisa);
  if (vK < 0.002) return;
  p += s * position.x * lebar;
  p.y += 0.03 + c.w * 0.0006;
  vV = position.x;
  vSurya = -dot(s.xz, skiArahMatahari.xz) / max(skiArahMatahari.y, 0.25) * skiBayangJauh(p).x;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const F_PITA = `
varying float vK, vV, vSurya;
void main() {
  // Satu dinding alur terang, satu gelap; sisanya sedikit lebih gelap dari salju giling.
  float x = 0.5 + 0.5 * vK * (vSurya * vV * 0.5 - 0.10) * (1.0 - vV * vV * 0.6);
  gl_FragColor = vec4(vec3(x), 1.0);
}`;

export function buatSalju({ renderer, medan, uniformPasca, mutu = 'tinggi' }) {
  const M = { ...MUTU_SALJU.tinggi, ...(typeof mutu === 'string' ? MUTU_SALJU[mutu] : mutu) };
  const jejak = buatJejak({ renderer, resolusi: M.resolusiJejak });
  const adegan = new Scene();
  adegan.matrixWorldAutoUpdate = false;
  const defines = renderer.capabilities.reversedDepthBuffer ? { DALAM_BALIK: 1 } : {};
  const u = {
    ...uniformBersama, ...uniformPasca,
    waktu: { value: 0 }, angin: { value: new Vector3() },
    banyak: { value: 0 }, kristal: { value: 0 }, bebas: { value: 0 }, uRuang: uniformProperti.uRuang, lajuTurun: { value: new Vector3() }, geserTurun: { value: [0, 1, 2, 3].map(() => new Vector3()) },
    pitaTulis: { value: 0 }, pusatJejak: { value: jejak.pusat }, setengahJejak: { value: jejak.ukuran / 2 },
  };
  const bidang = () => {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  };
  const material = (vertexShader, fragmentShader, opsi = {}, def = {}) => new ShaderMaterial({
    uniforms: u, vertexShader, fragmentShader, defines: { ...defines, ...def }, transparent: true, depthTest: false, depthWrite: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, toneMapped: false, ...opsi,
  });
  const jala = (g, m, urutan, induk = adegan) => {
    const j = new Mesh(g, m);
    j.frustumCulled = false; j.renderOrder = urutan; j.matrixAutoUpdate = false;
    induk?.add(j);
    return j;
  };

  // --- Kolam partikel melingkar; hanya bagian baru yang dikirim ke GPU ---
  const LANGKAH = 14;
  function buatKolam(n) {
    const g = bidang(), data = new Float32Array(n * LANGKAH);
    for (let i = 0; i < n; i++) data[i * LANGKAH + 3] = -1e6;
    const buf = new InstancedInterleavedBuffer(data, LANGKAH, 1);
    buf.setUsage(DynamicDrawUsage);
    g.setAttribute('aAwal', new InterleavedBufferAttribute(buf, 4, 0));
    g.setAttribute('aLaju', new InterleavedBufferAttribute(buf, 4, 4));
    g.setAttribute('aSifat', new InterleavedBufferAttribute(buf, 4, 8));
    g.setAttribute('aTanah', new InterleavedBufferAttribute(buf, 2, 12));
    g.instanceCount = n;
    let i = 0, mulai = 0, jumlah = 0, hidupSampai = -1, beban = 0, minta = 0, lalu = 0;
    return {
      g,
      muat: 1, // bagian semburan bubuk yang ditampung: di bawah 1 hanya bila yang hidup sekaligus melebihi cincin
      tambah(x, y, z, t0, vx, vy, vz, umur, besar, hambat, pekat, nx, nz) {
        // Butir yang masih terbang dilewati; tanpa ini awan di salju dalam terpotong begitu cincinnya penuh.
        for (let c = 0; c < 64 && data[i * LANGKAH + 3] + data[i * LANGKAH + 7] > t0; c++) { i = (i + 1) % n; jumlah++; }
        const o = i * LANGKAH;
        data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = t0;
        data[o + 4] = vx; data[o + 5] = vy; data[o + 6] = vz; data[o + 7] = umur;
        data[o + 8] = besar; data[o + 9] = hambat; data[o + 10] = acak(); data[o + 11] = pekat;
        data[o + 12] = nx; data[o + 13] = nz;
        i = (i + 1) % n;
        jumlah++; beban += umur;
        if (t0 + umur > hidupSampai) hidupSampai = t0 + umur;
      },
      kirim(waktu) {
        const dt = waktu - lalu;
        lalu = waktu;
        if (dt > 0) {
          // Jumlah umur yang lahir per detik = banyak partikel yang hidup sekaligus.
          minta += (beban / dt / this.muat - minta) * Math.min(1, dt * 2);
          beban = 0;
          // Lantainya: partikel selain bubuk tak ikut mengecil, jadi tanpa itu keramaian menyeret angka ini ke nol dan pulihnya lama.
          this.muat = Math.min(1, Math.max(0.1, 0.8 * n / minta));
        }
        if (jumlah) {
          if (jumlah >= n) buf.addUpdateRange(0, n * LANGKAH);
          else if (mulai + jumlah <= n) buf.addUpdateRange(mulai * LANGKAH, jumlah * LANGKAH);
          else { buf.addUpdateRange(mulai * LANGKAH, (n - mulai) * LANGKAH); buf.addUpdateRange(0, (mulai + jumlah - n) * LANGKAH); }
          buf.needsUpdate = true;
          mulai = i; jumlah = 0;
        }
        return hidupSampai >= waktu;
      },
    };
  }
  const butir = buatKolam(M.butir), kabut = buatKolam(M.kabut);
  const teduh = new WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }), adeganTeduh = new Scene(), warnaLama = new Color();
  adeganTeduh.matrixWorldAutoUpdate = false;
  const kali = { blendSrc: ZeroFactor, blendDst: SrcColorFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor };
  const mGumpal = material(V_KABUT, F_KABUT, kali, { KABUT: 1, BAYANGAN: 1 });
  mGumpal.uniforms = { ...u, ukuranLayar: { value: new Vector2() } };
  jala(kabut.g, mGumpal, 0, adeganTeduh);
  jala(kabut.g, mGumpal, 0).visible = false; // hanya supaya shadernya ikut disusun bersama adegan
  const mTeduh = material(V_TEDUH, F_TEDUH, kali);
  mTeduh.uniforms = { ...u, tTeduh: { value: teduh.texture }, tanah: { value: new Vector3(0, 1, 0) } };
  const gTeduh = new BufferGeometry();
  gTeduh.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const jBayang = jala(gTeduh, mTeduh, 0);
  jBayang.onBeforeRender = (r, _, kamera) => {
    const l = Math.max(1, u.ukuranLayar.value.x >> 1), t = Math.max(1, u.ukuranLayar.value.y >> 1), semula = r.getRenderTarget(), alfa = r.getClearAlpha(), otomatis = r.autoClear;
    if (teduh.width !== l || teduh.height !== t) teduh.setSize(l, t);
    mGumpal.uniforms.ukuranLayar.value.set(l, t);
    r.getClearColor(warnaLama); r.setClearColor(0xffffff, 1); r.autoClear = true;
    r.setRenderTarget(teduh); r.render(adeganTeduh, kamera);
    r.setClearColor(warnaLama, alfa); r.autoClear = otomatis; r.setRenderTarget(semula);
  };
  const jKabut = jala(kabut.g, material(V_KABUT, F_KABUT, {}, { KABUT: 1 }), 1);
  const jButir = jala(butir.g, material(V_BUTIR, F_BUTIR), 2);

  // --- Salju turun dan kristal es ---
  const gTurun = bidang(), acakan = new Float32Array((M.turun + M.kristal) * 4);
  for (let i = 0; i < acakan.length; i += 4) {
    acakan[i] = acak(); acakan[i + 1] = acak(); acakan[i + 2] = acak();
    acakan[i + 3] = acak() * 0.999 + (i / 4 >= M.turun ? 1 : 0);
  }
  gTurun.setAttribute('aAcak', new InstancedBufferAttribute(acakan, 4));
  gTurun.instanceCount = M.turun + M.kristal;
  const jTurun = jala(gTurun, material(V_TURUN, F_TURUN), 3);

  // --- Pita jejak jauh ---
  const N_PITA = 6144, gPita = bidang(), dA = new Float32Array(N_PITA * 4), dB = new Float32Array(N_PITA * 4);
  const aA = new InstancedBufferAttribute(dA, 4), aB = new InstancedBufferAttribute(dB, 4);
  aA.setUsage(DynamicDrawUsage); aB.setUsage(DynamicDrawUsage);
  gPita.setAttribute('aA', aA); gPita.setAttribute('aB', aB);
  gPita.instanceCount = 0;
  let iPita = 0;
  const pita = jala(gPita, material(V_PITA, F_PITA, {
    depthTest: true, blendSrc: DstColorFactor, blendDst: SrcColorFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  }, { PITA: N_PITA.toFixed(1) }), 1, null);

  const nm = [0, 1, 0];
  let waktu = 0; // shortcut: float32 di GPU, langkahnya 1 ms sesudah 3 jam; geser titik nolnya bila sesi sepanjang itu mulai tersendat
  const pelaku = new Map();
  const cuacaKini = { salju: 0, angin: [0, 0, 0], kristal: 0, tertiup: 0, kabin: false };

  function umurJatuh(tinggiAwal, vn, gn) { return (vn + Math.sqrt(Math.max(vn * vn + 2 * gn * Math.max(tinggiAwal, 0.01), 0.01))) / gn; }
  // Sisa pecahan dibulatkan secara acak supaya laju kecil tetap menyembur sesekali.
  const bulat = (v) => Math.floor(v + acak());

  function semprotButir(p, v, sebar, t0, besar, hambat, pekat) {
    const vx = v[0] + normal2() * sebar, vy = v[1] + normal2() * sebar * 0.7, vz = v[2] + normal2() * sebar;
    const vn = vx * nm[0] + vy * nm[1] + vz * nm[2];
    butir.tambah(p[0], p[1], p[2], t0, vx, vy, vz, Math.min(umurJatuh(0.04, Math.max(vn, 0.2), G * nm[1]) * (0.92 + 0.2 * acak()), 2.6), besar, hambat, pekat, nm[0], nm[2]);
  }

  function tulis(id, keadaan, { pose, dt = 1 / 60, semburan = 1 } = {}) {
    if (!(dt > 0)) return;
    let s = pelaku.get(id);
    if (!s) pelaku.set(id, s = { ki: { lalu: null }, ka: { lalu: null }, tancap: {}, badan: null, denyut: 1, tuju: 1, selang: 0, pita: null });
    s.dipakai = waktu;
    const tanah = keadaan.tanah ?? { giling: 1, bubuk: 0, es: 0 };
    const es = tanah.es ?? 0, keras = tanah.giling ?? 1;
    // Salju yang tak digiling selalu berlapis lepas, walau bukan bubuk dalam: jejaknya harus menang atas bongkah permukaannya.
    // Ladang gundukan sudah dipadatkan ribuan ski: jejaknya alur tipis dan dangkal, bukan palung.
    const padat = halus(0.02, 0.22, tanah.gundukan ?? 0);
    const bubuk = Math.max(tanah.bubuk ?? 0, 0.45 * (1 - keras) * (1 - es)) * (1 - 0.95 * padat);
    const lepas = halus(0.15, 0.7, bubuk), segar = Math.max(lepas, 0.12 * jepit(cuacaKini.salju * 2, 0, 1) * (1 - es)); // salju yang baru turun melapisi jalur setebal jari: alurnya sedikit lebih lebar dan lunak
    // Salju lepas dari tepi ski berdenyut: tepi menggigit, melepas, menggigit lagi, dengan selang acak supaya gumpalnya tidak berjarak sama.
    if ((s.selang -= dt) < 0) { s.selang = 0.03 + 0.3 * acak() ** 2; s.tuju = 0.45 + 1.05 * acak(); }
    s.denyut += (s.tuju - s.denyut) * Math.min(1, dt * 18);
    const denyut = s.denyut * (0.8 + 0.4 * acak());

    // Di kursi, kabin, dan rel ski tetap `kontak`, tetapi tidak dengan salju.
    const naikan = keadaan.menumpang?.jenis, melayang = !!naikan && naikan !== 'tarik' && naikan !== 'diam';
    const capSki = [];
    for (const sisi of ['ki', 'ka']) {
      const k = keadaan.ski[sisi], b = s[sisi], q = k.quat;
      // Arah depan dan kanan ski dari quaternion, didatarkan.
      let fx = -2 * (q[0] * q[2] + q[3] * q[1]), fy = -2 * (q[1] * q[2] - q[3] * q[0]), fz = -(1 - 2 * (q[0] * q[0] + q[1] * q[1]));
      const fl = Math.hypot(fx, fz) || 1;
      fx /= fl; fz /= fl; fy /= fl;
      const rx = -fz, rz = fx;
      const [x, y, z] = k.pos;
      const lalu = b.lalu;
      b.lalu = !keadaan.diUdara && !keadaan.jatuh && !melayang ? [x, y, z, fx, fz] : null;
      if (!lalu || !b.lalu) { b.tekan = b.naik = 0; continue; }
      const dx = x - lalu[0], dy = y - lalu[1], dz = z - lalu[2], pindah = Math.hypot(dx, dz);
      // Dipindah (tombol R, taruh) atau lama tak ditulis: bukan luncuran, jadi tanpa semburan dan pitanya putus. T-bar bisa dipercepat.
      if (naikan !== 'tarik' && pindah > 1.5 * Math.hypot(k.laju, k.selip) * dt + 0.1) { s.pita = null; b.tekan = 0; continue; }
      if (pindah > 4 || pindah < 1e-4) continue;
      const beban = k.beban ?? 0.5, tepi = k.tepi ?? 0, tenggelam = k.tenggelam ?? 0.02;
      medan.normal(x, z, nm);
      const st = Math.sin(Math.abs(tepi)), ct = Math.cos(tepi), sg = Math.sign(tepi) || 1;
      // Tinggi ski di atas letak menapaknya; rumus letaknya milik pasangSki di fisika/ski.js, dengan kelonggaran 5 mm.
      const y0 = medan.tinggi(x, z), alas = Math.max(y0, 0.5 * y0 + 0.25 * (medan.tinggi(x + 0.6 * fx, z + 0.6 * fz) + medan.tinggi(x - 0.6 * fx, z - 0.6 * fz)));
      const naikLalu = b.naik ?? 0, naik = b.naik = Math.max(0, (y - alas) * nm[1] - 0.02 * ct - 0.04 * st + 0.7 * tenggelam - (k.getar ?? 0));

      // ---- jejak ----
      const putar = Math.abs(fx * lalu[3] + fz * lalu[4] - 1) > 0.004 || pindah > 0.7;
      const n = Math.max(putar ? 3 : 1, naik > 0 || naikLalu > 0 || b.tekan < 1 ? Math.min(10, Math.ceil(pindah / 0.06)) : 1); // dibatasi supaya penampung cap tak penuh di laju tinggi
      // Licinnya bidang selip dinilai dari sapuan per cap pada 30 fps, supaya sama di laju frame berapa pun.
      const kali = 1 / (30 * dt), n30 = Math.abs(fx * lalu[3] + fz * lalu[4] - 1) * kali * kali > 0.004 || pindah * kali > 0.7 ? 3 : 1;
      for (let i = 1; i <= n; i++) {
        const t = i / n, ax = lalu[3] + (fx - lalu[3]) * t, az = lalu[4] + (fz - lalu[4]) * t, al = Math.hypot(ax, az) || 1;
        const ux = ax / al, uz = az / al, lx = -uz, lz = ux;
        const lon = (dx * ux + dz * uz) / n, lat = (dx * lx + dz * lz) / n;
        const seret = halus(0.15, 0.5, Math.abs(lat) / (Math.abs(lat) + Math.abs(lon) + 1e-4)) * halus(0.4, 2.5, Math.abs(k.kontak ? k.selip ?? 0 : lat * n / dt));
        // Di salju keras hanya tepi yang masuk; makin tegak skinya makin sempit alurnya.
        const w = (0.046 * ct * (1 - 0.45 * st) + 0.008) * (1 - segar) + (0.055 + 0.03 * bubuk + 0.03 * seret + 0.05 * halus(0.15, 0.55, st)) * segar + 0.02 * seret;
        const dalam = (0.006 + 0.011 * st * Math.min(beban, 1.8) * (1 - 0.65 * es) * (1 - 0.6 * seret) + 0.004 * seret) * (1 - 0.6 * padat) * (1 - segar) + (tenggelam * 0.65 + 0.02) * (1 - 0.45 * seret) * segar; // salju yang tersapu menyamping mengisi lagi alurnya
        // Ski yang terangkat masih menekan alur sedalam sisa benamannya. Alurnya habis dan mulai lagi sepanjang paling sedikit 0,6 m.
        const sasaran = beban < 0.03 ? 0 : jepit(1 - (naikLalu + (naik - naikLalu) * t) / dalam, 0, 1), langkahTekan = pindah / n / 0.6;
        const tekan = b.tekan = b.tekan + jepit(sasaran - b.tekan, -langkahTekan, langkahTekan);
        if (tekan < 0.02) continue;
        const geser = sg * 0.042 * ct * halus(0.1, 0.5, st) * (1 - segar);
        const tumpuk = (0.003 * st + 0.022 * seret * Math.min(beban, 1.6) * (1 - 0.6 * es)) * (1 - 0.88 * padat) * (1 - segar) + (0.018 + 0.030 * bubuk + 0.05 * seret) * segar;
        const dalamSisi = sisi === 'ki' ? 1 : -1;
        // Di antara kedua ski salju bubuk ikut turun, jadi tumpukannya hanya di sisi luar.
        const lemah = (arah) => (arah === dalamSisi ? 1 - 0.85 * segar : 1) * ((lat < 0) === (arah < 0) ? 1 : 0.06 + (0.79 - 0.6 * halus(0.15, 0.5, st)) * segar); // sisi dalam belokan terpotong bersih
        const px = lalu[0] + dx * t, pz = lalu[2] + dz * t;
        capSki.push([i, -((px - ux * 0.78) * dx + (pz - uz * 0.78) * dz) / pindah, JENIS.ski, px + lx * geser, pz + lz * geser, ux, uz, 0.62, -0.78, -lat, w * (0.4 + 0.6 * tekan), dalam * tekan,
          tumpuk * lemah(-1) * tekan, tumpuk * lemah(1) * tekan, (0.10 + 0.45 * seret + 0.45 * segar * (1 - seret)) * tekan, sg * st * (1 - seret), lon, halus(0.02, 0.10, Math.abs(lat) * n * kali / n30), tekan < 1]);
      }

      // ---- semburan ----
      if (!(semburan > 0) || !k.kontak || beban < 0.03) continue;
      const vx = dx / dt, vy = dy / dt, vz = dz / dt;
      const laju = Math.hypot(vx, vz), selip = Math.abs(vx * rx + vz * rz), arahSelip = Math.sign(vx * rx + vz * rz) || sg;
      const jumlah = M.laju * semburan * denyut * dt;
      // Titik lahir: tersebar sepanjang tepi ski dan sepanjang lintasan langkah ini.
      const lahir = (belakang, depan, samping) => {
        const t = acak(), a = belakang + (depan - belakang) * acak();
        return [[x - dx * t + fx * a + rx * samping, y - dy * t + fy * a + 0.015, z - dz * t + fz * a + rz * samping], waktu + dt * (1 - t)];
      };
      const nx = nm[0], ny = nm[1], nz = nm[2];
      // Paruh kedua belokan = sisi luar belokan sudah menghadap ke bawah lereng; di sana gaya tepi memuncak dan salju paling banyak terlepas.
      const miring = Math.hypot(nx, nz), kedua = miring > 0.03 ? halus(-0.35, 0.5, (rx * nx + rz * nz) * arahSelip / miring) : 0.5;
      const lunak = Math.max(1 - 0.75 * es, 0);
      // Ski yang rebah dalam laju memotong alur dan melempar lebih banyak butir rendah dari tepinya; kabutnya tidak bertambah, karena terbaca sebagai asap.
      // Yang mengerem penuh menyamping sudah punya lembar kikisannya sendiri di bawah.
      const rebah = halus(0.35, 0.8, st) * halus(5, 12, laju) * (1 - halus(7, 8.5, selip));
      // Kerja tepi: serbuk yang digerus tepi, rendah, menerus sepanjang tepi, dan lekas jatuh lagi.
      const kerja = (0.03 + 0.62 * Math.max(kedua, 0.4 * rebah)) * halus(0.12, 0.6, st + 0.12 * selip) * halus(2.5, 9, laju) * Math.min(beban, 1.7) * (0.5 + 0.5 * halus(0.1, 1.5, selip)) * lunak * (1 - 0.6 * lepas);
      if (kerja > 0.02) {
        const berkas = bulat(jumlah * kerja * 520), serpih = bulat(jumlah * kerja * (800 + 2400 * rebah));
        for (let i = 0; i < berkas + serpih; i++) {
          const [p, t0] = lahir(-0.85, 0.25, arahSelip * 0.05), e = acak(), ikut = 0.25 + 0.35 * acak();
          const keluar = (0.5 + 1.5 * acak()) * Math.min(0.5 + selip + (0.10 + 0.03 * rebah) * laju, 5), atas = 0.2 + (0.4 + 0.05 * laju + 0.6 * rebah) * e * e;
          const ax = vx * ikut + rx * arahSelip * keluar + normal2() * 0.3, ay = vy * ikut + atas, az = vz * ikut + rz * arahSelip * keluar + normal2() * 0.3;
          if (i < berkas) kabut.tambah(p[0], p[1] + 0.02, p[2], t0, ax, ay, az, 0.35 + 0.5 * acak(), 0.12 + 0.16 * acak(), 2 + 1.6 * acak(), 0.72 + 0.28 * acak(), nx, nz);
          else butir.tambah(p[0], p[1] + 0.02, p[2], t0, ax, ay * 1.1, az, 0.25 + 0.45 * acak(), 0.002 + 0.008 * acak() ** 3, 2 + 2 * acak(), 0.95, nx, nz);
        }
      }
      // Salju yang menempel di tepi yang menggigit; di salju lunak dan saat turun salju ada juga ketika meluncur lurus.
      const tempel = Math.max(0.3 * halus(0.06, 0.32, st) * (0.4 + 0.6 * kedua) * jepit(beban, 0.6, 1.4), 0.6 * bubuk, 0.12 * (1 - keras), 0.25 * cuacaKini.salju) * halus(1.5, 5, laju) * lunak;
      if (tempel > 0.02) {
        const n = bulat(jumlah * tempel * 190);
        for (let i = 0; i < n; i++) {
          const [p, t0] = lahir(-0.7, 0.35, arahSelip * 0.05 + normal2() * 0.03), ikut = 0.75 + 0.2 * acak();
          kabut.tambah(p[0], p[1] + 0.01, p[2], t0, vx * ikut + rx * arahSelip * 0.8 * acak(), vy * ikut + 0.05 + 0.4 * acak() ** 2, vz * ikut + rz * arahSelip * 0.8 * acak(),
            0.14 + 0.2 * acak(), 0.09 + 0.08 * acak(), 3.2 + acak(), 0.6 + 0.35 * acak(), nx, nz);
        }
      }
      // Salju yang terkikis = gaya tepi x laju geser. Belokan biasa (selip 1-3 m/dtk) hanya sedikit, mengerem banyak.
      const kikis = Math.max(0, selip - 1.0) * Math.min(beban, 2.2) * (1 - 0.6 * es) * (0.55 + 0.45 * keras + 0.9 * bubuk);
      if (kikis > 0) {
        // Mengerem atau menikung keras melempar lembar salju sampai setinggi badan; geser ringan tetap di bawah lutut.
        const hebat = halus(2.5, 6.5, selip), naik = 0.14 + 0.22 * st + 0.30 * hebat, nb = bulat(jumlah * Math.min(kikis * 300, 2600)), ng = bulat(jumlah * Math.min(kikis * 90, 740));
        for (let i = 0; i < nb + ng; i++) {
          const [p, t0] = lahir(-0.8, 0.5, arahSelip * 0.05);
          // Butir naik di alas ski yang miring lalu lepas ke arah geser; sebagian besar rendah, sedikit tinggi.
          const e = acak(), tinggi = Math.min(naik, 2.6 / selip) * (0.15 + 1.35 * e * e * e), dorong = 0.5 + 0.7 * acak(), kasar = acak() ** 3;
          const v = [vx * 0.35 + rx * arahSelip * selip * dorong + nx * selip * tinggi, vy * 0.35 + ny * selip * tinggi + 0.2, vz * 0.35 + rz * arahSelip * selip * dorong + nz * selip * tinggi];
          if (i < nb) semprotButir(p, v, 0.2 + 0.05 * selip, t0, 0.002 + 0.009 * kasar * kasar, 1.6 + 3.4 * (1 - kasar) * acak(), 0.95);
          else {
            kabut.tambah(p[0], p[1] + 0.02, p[2], t0, v[0] + normal2() * 0.35, v[1] + normal2() * 0.2, v[2] + normal2() * 0.35,
              0.35 + 0.4 * acak() + 0.04 * selip, 0.10 + 0.12 * acak() + 0.004 * selip, 1.4 + 1.6 * acak(), 0.30 + 0.25 * hebat + 0.3 * acak(), nx, nz);
          }
        }
      }
      // Bongkah kecil yang dicongkel tepi: terlempar ke luar belokan, melengkung, dan jatuh lagi. Inilah yang terbaca sebagai butiran.
      const gerus = halus(2.5, 6.5, selip), congkel = (kerja * (45 + 110 * rebah) + Math.min(kikis, 5) * 40) * (1 - 0.5 * lepas);
      for (let i = bulat(jumlah * congkel); i > 0; i--) {
        const [p, t0] = lahir(-0.8, 0.4, arahSelip * 0.05), e = acak(), keluar = (0.5 + 0.9 * acak()) * Math.min(0.6 + selip + 0.08 * laju, 5), atas = 0.6 + 2 * e * e, ikut = 0.3 + 0.3 * acak();
        semprotButir(p, [vx * ikut + rx * arahSelip * keluar + nx * atas, vy * ikut + ny * atas, vz * ikut + rz * arahSelip * keluar + nz * atas], 0.2, t0, 0.006 + 0.004 * gerus + (0.014 + 0.012 * Math.max(rebah, gerus)) * acak() ** 3, 0.5 + 0.6 * acak(), 0.95);
      }
      // Carving keras: serpih halus dari ekor ski, rendah dan jarang.
      const carve = halus(0.45, 1.0, st) * beban * laju * (1 - es * 0.5);
      if (carve > 2) {
        const nb = bulat(jumlah * carve * 7);
        for (let i = 0; i < nb; i++) {
          const [p, t0] = lahir(-0.85, -0.1, sg * 0.04);
          semprotButir(p, [vx * 0.45 - rx * sg * (0.3 + 1.1 * acak()), vy * 0.45 + ny * (0.3 + 1.1 * acak() ** 2), vz * 0.45 - rz * sg * (0.3 + 1.1 * acak())], 0.35, t0, 0.002 + 0.005 * acak() ** 2, 2 + 2 * acak(), 0.8);
        }
      }
      // Bubuk: ombak haluan ke dua sisi ditambah kabut yang tertinggal.
      const deras = lepas * halus(2, 9, laju) * Math.min(beban * 1.4, 1.6);
      if (deras > 0.02) {
        // Ski luar yang dibebani di tengah belokan melempar jauh lebih banyak daripada saat lurus.
        const belok = 0.45 + 0.9 * st * beban + 0.12 * selip;
        const nb = bulat(jumlah * deras * belok * (700 + 150 * laju) * butir.muat), ng = bulat(jumlah * deras * belok * (190 + 34 * laju) * kabut.muat);
        for (let i = 0; i < nb + ng; i++) {
          const arah = acak() < 0.5 + 0.38 * arahSelip * jepit(selip, 0, 1) ? 1 : -1;
          const [p, t0] = lahir(-0.6, 0.7, arah * 0.09);
          const e = acak(), keluar = laju * (0.06 + 0.22 * acak()) + (arah === arahSelip ? selip * 0.7 : 0), atas = (laju * 0.09 + selip * 0.15) * (0.25 + 1.5 * e * e) + 0.35, ikut = 0.25 + 0.4 * acak();
          const v = [vx * ikut + rx * arah * keluar + nx * atas, vy * ikut + ny * atas, vz * ikut + rz * arah * keluar + nz * atas];
          p[1] += tenggelam * 0.6;
          if (i < nb) semprotButir(p, v, 0.45, t0, 0.002 + 0.010 * acak() ** 3, 1.2 + 2 * acak(), 0.9);
          else {
            kabut.tambah(p[0], p[1], p[2], t0, v[0], v[1], v[2], 0.45 + 0.65 * acak(), 0.16 + 0.22 * acak(), 1.6 + 1.6 * acak(), 0.30 + 0.3 * acak(), nm[0], nm[2]);
          }
        }
      }
    }

    // Ski yang ekornya paling belakang dicap terakhir. Bila urutannya tetap, kedua jejak saling menimpa bergantian dan tampak bertangga.
    capSki.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const c of capSki) jejak.cap(...c.slice(2));
    kejadian(s, keadaan, dt, bubuk, es);
    if (!melayang) tongkat(s, pose, bubuk, lepas, segar);
    tulisPita(s, keadaan, bubuk);
  }

  // Ledakan salju ke segala arah dari satu titik (mendarat, jatuh).
  function ledak(x, z, v, kuat, bubuk) {
    const y = medan.tinggi(x, z);
    medan.normal(x, z, nm);
    const nb = bulat(M.laju * kuat * (260 + 500 * bubuk)), ng = bulat(M.laju * kuat * (40 + 40 * bubuk));
    for (let i = 0; i < nb + ng; i++) {
      const a = acak() * 6.283, r = kuat * (0.4 + 1.6 * acak()), atas = kuat * (0.25 + 1.2 * acak() ** 2);
      const p = [x + Math.cos(a) * 0.35 * acak(), y + 0.03, z + Math.sin(a) * 0.35 * acak()];
      const w = [v[0] * 0.7 + Math.cos(a) * r + nm[0] * atas, Math.max(v[1] * 0.4, -1) + atas, v[2] * 0.7 + Math.sin(a) * r + nm[2] * atas];
      if (i < nb) semprotButir(p, w, 0.4, waktu + 0.03 * acak(), 0.002 + 0.010 * acak() ** 3, 1 + 1.6 * acak(), 0.95);
      else {
        kabut.tambah(p[0], p[1], p[2], waktu + 0.03 * acak(), w[0], w[1], w[2], 0.4 + 0.6 * acak(), 0.12 + 0.18 * acak(), 1.6 + 1.6 * acak(), 0.4 + 0.35 * acak(), nm[0], nm[2]);
      }
    }
  }
  function kejadian(s, k, dt, bubuk, es) {
    for (const e of k.kejadian ?? []) {
      if (e.jenis === 'mendarat') {
        const kuat = jepit((e.vn ?? 2) / 3, 0.2, 2.4);
        ledak(k.pos[0], k.pos[2], k.kec, kuat * 1.5, bubuk);
        const a = k.arah;
        jejak.cap(JENIS.kawah, k.pos[0], k.pos[2], -Math.sin(a), -Math.cos(a), 0.95, -0.95, 0, 0.30, (0.004 + 0.11 * bubuk) * kuat * (1 - 0.6 * es), (0.006 + 0.03 * bubuk) * kuat, 0, 0.9);
      } else if (e.jenis === 'jatuh' || e.jenis === 'benturan') ledak(k.com[0], k.com[2], k.kec, jepit((e.laju ?? 4) / 4, 0.5, 2.6), bubuk);
    }
    if (!k.jatuh || (k.faseJatuh && k.faseJatuh === 'bangun')) { s.badan = null; return; }
    const [x, , z] = k.com, dekat = k.com[1] - medan.tinggi(x, z) < 0.55, lalu = s.badan;
    // Bekas badan dicap 30 kali per detik di laju frame berapa pun.
    if (lalu && (dt += lalu[2]) < 0.033) { lalu[2] = dt; return; }
    s.badan = [x, z, 0];
    if (!dekat || !lalu) return;
    const dx = x - lalu[0], dz = z - lalu[1], d = Math.hypot(dx, dz);
    if (d < 0.02 || d > 4) return;
    jejak.cap(JENIS.kawah, x, z, dx / d, dz / d, 0.55 + d, -0.55, 0, 0.14 + 0.30 * acak(), (0.012 + 0.12 * bubuk) * (0.4 + 1.1 * acak()) * (1 - 0.6 * es), 0.02 + 0.05 * bubuk, 0, 0.55);
    const laju = d / dt;
    if (laju > 1.5 && acak() < dt * 26) ledak(x + (acak() - 0.5) * 0.7, z + (acak() - 0.5) * 0.7, k.kec, jepit(laju / 9, 0.15, 1.1), bubuk);
  }
  const _t = new Vector3();
  function tongkat(s, pose, bubuk, lepas, segar) {
    if (!pose?.tongkat) return;
    for (const sisi of ['ki', 'ka']) {
      const t = pose.tongkat[sisi];
      if (!t) continue;
      const [qx, qy, qz, qw] = t.quat;
      // Ujung tongkat 1,20 m di bawah genggaman.
      _t.set(-2 * (qx * qy - qw * qz), -(1 - 2 * (qx * qx + qz * qz)), -2 * (qy * qz + qw * qx)).multiplyScalar(1.2);
      const x = t.pos[0] + _t.x, z = t.pos[2] + _t.z, h = t.pos[1] + _t.y - medan.tinggi(x, z);
      if (h > 0.08) s.tancap[sisi] = false;
      else if (h < 0.02 && !s.tancap[sisi]) {
        s.tancap[sisi] = true;
        // Di jalur keras piringnya hanya menekan cekungan dangkal; di salju lepas lubangnya dalam dan dindingnya runtuh melebar.
        const dalam = 0.002 + 0.12 * bubuk * lepas + 0.004 * segar, jari = 0.061 + 0.6 * dalam;
        jejak.cap(JENIS.tongkat, x, z, 0, -1, jari, -jari, 0, jari, dalam, 0.001 + 0.005 * lepas, 0, 0.6 * lepas);
      }
    }
  }
  function tulisPita(s, k, bubuk) {
    if (k.diUdara || k.jatuh || (k.menumpang && k.menumpang.jenis !== 'tarik')) { s.pita = null; return; }
    const [x, , z] = k.pos;
    if (!s.pita) { s.pita = [x, z, 0]; return; }
    const d = Math.hypot(x - s.pita[0], z - s.pita[1]);
    s.pita[2] = Math.max(s.pita[2], Math.abs(k.geser ?? 0));
    if (d < 1.6) return;
    if (d < 12) {
      const seret = halus(0.1, 0.8, s.pita[2]), o = iPita * 4;
      dA.set([s.pita[0], medan.tinggi(s.pita[0], s.pita[1]), s.pita[1], 0.17 + 0.45 * seret], o);
      dB.set([x, medan.tinggi(x, z), z, jepit(0.55 + 0.9 * bubuk + 0.25 * seret, 0, 1.5)], o);
      aA.addUpdateRange(o, 4); aB.addUpdateRange(o, 4);
      aA.needsUpdate = aB.needsUpdate = true;
      u.pitaTulis.value = iPita = (iPita + 1) % N_PITA;
      gPita.instanceCount = Math.min(N_PITA, gPita.instanceCount + 1);
    }
    s.pita = [x, z, 0];
  }

  // Salju tertiup: kabut rendah yang merayap searah angin di punggungan sekitar kamera.
  function tertiup(dt, kamera, cuaca) {
    const a = cuaca.angin, laju = Math.hypot(a[0], a[2]);
    if (!(cuaca.tertiup > 0) || laju < 2) return;
    const n = bulat(M.laju * dt * 90 * cuaca.tertiup);
    for (let i = 0; i < n; i++) {
      const r = 6 + 55 * Math.sqrt(acak()), s = acak() * 6.283;
      const x = kamera.position.x + Math.cos(s) * r, z = kamera.position.z + Math.sin(s) * r, y = medan.tinggi(x, z), d = 14;
      const punggung = (y - 0.25 * (medan.tinggi(x + d, z) + medan.tinggi(x - d, z) + medan.tinggi(x, z + d) + medan.tinggi(x, z - d))) / d;
      if (acak() > 0.12 + halus(0.01, 0.12, punggung)) continue;
      medan.normal(x, z, nm);
      kabut.tambah(x, y + 0.05 + 0.2 * acak(), z, waktu, a[0] * 0.7, nm[1] * 0.25, a[2] * 0.7, 1.2 + 1.8 * acak(), -(0.7 + 1.5 * acak()), 7, (0.05 + 0.09 * acak()) * cuaca.tertiup, nm[0], nm[2]);
    }
  }

  const v2 = new Vector3();
  function langkah(dt, kamera, cuaca = cuacaKini) {
    Object.assign(cuacaKini, cuaca);
    const c = cuacaKini, p = kamera.getWorldPosition(v2);
    if (dt > 0 || !waktu) jejak.geserPusat(p.x, p.z); // mode foto: kamera boleh terbang jauh tanpa menghapus jejak di sekitar pemain
    tertiup(dt, kamera, c);
    waktu += dt;
    u.waktu.value = waktu;
    u.angin.value.fromArray(c.angin);
    jejak.kirim();
    medan.normal(p.x, p.z, nm); mTeduh.uniforms.tanah.value.fromArray(nm);
    const adaKabut = kabut.kirim(waktu), adaButir = butir.kirim(waktu);
    jKabut.visible = adaKabut; jBayang.visible = adaKabut; jButir.visible = adaButir;
    u.banyak.value = c.salju; u.kristal.value = c.kristal; u.bebas.value = c.kabin ? 2.3 : 0;
    jTurun.visible = c.salju > 0.001 || c.kristal > 0.001;
    u.lajuTurun.value.set(c.angin[0] * 0.85, -1.15 + c.angin[1], c.angin[2] * 0.85);
    // Geseran kotak dihitung di CPU (presisi ganda) lalu dilipat, supaya jauh dari titik asal tidak bergetar.
    const g = u.geserTurun.value;
    for (let i = 0; i < 4; i++) {
      const sisi = [5, 11, 30, 16][i], m = i === 3 ? 0.1 : 1, q = (hanyut[i] ??= [0, 0, 0]), w = u.lajuTurun.value;
      q[0] += w.x * m * dt; q[1] += w.y * m * dt; q[2] += w.z * m * dt;
      g[i].set(lipat(q[0] - p.x, sisi), lipat(q[1] - p.y, sisi), lipat(q[2] - p.z, sisi));
    }
    for (const [id, s] of pelaku) if (waktu - (s.dipakai ?? waktu) > 5) pelaku.delete(id);
  }
  const hanyut = [];
  const lipat = (v, s) => v - Math.floor(v / s) * s;

  function dispose() {
    jejak.dispose(); teduh.dispose(); mGumpal.dispose();
    for (const j of [jBayang, jKabut, jButir, jTurun, pita]) { j.geometry.dispose(); j.material.dispose(); }
  }
  return { jejak, adegan, pita, tulis, langkah, dispose, bagian: { bayang: jBayang, kabut: jKabut, butir: jButir, turun: jTurun } };
}
