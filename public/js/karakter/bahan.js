// Shader pemain: skinning 3 baris per tulang, bentuk korektif per tekuk sendi, kibaran, topeng warna, salju menempel.
import * as THREE from 'three';
import { uniformBersama } from '../render/bersama.js';

export const angkatTeduh = { value: 0 }; // pangkat pengangkat sisi teduh, diisi pasca.js per gambar: kurva rupa saku menghitamkannya, dan topeng nadanya hanya untuk badan pemain
export const suryaTampak = { value: null }; // tekstur 1x1 F_SURYA pasca.js, g = matahari di dalam bingkai

const VERTEKS_PARS = /* glsl */`
attribute vec4 _deltas, _deltad, _normals, _normald, _bobot, _info;
attribute vec4 _tulang;
uniform float uSkalaDelta, uWaktuK;
#ifdef BAYANG
  uniform vec4 skiBayangP;
#endif
#ifdef KERUMUNAN
  uniform highp sampler2D uDataTulang;
  uniform highp sampler2D uDataPalet;
  vec4 tb(int i) { return texelFetch(uDataTulang, ivec2(i, gl_InstanceID), 0); }
  #define TB(b, r) tb((b) * 3 + (r))
  #define ASAL tb(N_TULANG * 3 + (N_TULANG + 3) / 4)
#else
  uniform vec4 uTulang[N_TULANG * 3];
  uniform vec4 uTekuk[(N_TULANG + 3) / 4];
  uniform vec4 uAngin; // xyz: arah angin relatif di ruang objek, w: laju
  uniform float uHanyut; // m angin yang sudah lewat; fase tak boleh waktu * laju, karena laju yang berubah sedikit melompatkannya
  #define TB(b, r) uTulang[(b) * 3 + (r)]
  #define TEKUK(b) uTekuk[(b) / 4][(b) % 4]
#endif
uniform float uGemuk, uPanjang, uPiksel, uTiket; // uPanjang: tambahan panjang jaket (m); uPiksel: tan(fov/2)*2/tinggi layar
#ifdef TANPA_TEKSTUR
  varying vec4 vWarna;
  #ifndef KERUMUNAN
    uniform vec4 uPalet[N_BAGIAN * 7];
  #endif
#endif
varying vec3 vIkat;
varying vec3 vInfo; // x: tekuk -1..1, y: ao titik, z: bagian
#ifdef TANPA_TEKSTUR
  flat varying vec4 vPetak; // rgb: warna kedua jaket, a: pola potongannya
#endif

// Kedua tungkai: sendi di pose ikat (SENDI_KAKI, indeks TULANG_KAKI: paha, betis, kaki; kanan lalu kiri) dibawa ke pose sekarang.
vec3 sendiKaki(int i) { vec4 s = vec4(SENDI_KAKI[i], 1.0); int t = TULANG_KAKI[i]; return vec3(dot(TB(t, 0), s), dot(TB(t, 1), s), dot(TB(t, 2), s)); }
vec3 terdekat(vec3 p, vec3 a, vec3 b) { vec3 d = b - a; return a + d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0); }

vec3 satuan(vec3 v) { return v / max(length(v), 1e-4); } // beberapa titik ujung lengan tak punya normal: normalize(0) membuang segitiganya

void bentukPemain(inout vec3 p, inout vec3 n) {
  vec4 a = vec4(0.0), b = vec4(0.0), c = vec4(0.0);
  float f = 0.0;
  #ifdef KERUMUNAN
    // Jauh: dua tulang terberat (bobot sudah terurut) dan bentuk tengah saja.
    float w1 = _bobot.x / (_bobot.x + _bobot.y);
    int t0 = int(_tulang.x + 0.5), t1 = int(_tulang.y + 0.5);
    a = mix(TB(t1, 0), TB(t0, 0), w1); b = mix(TB(t1, 1), TB(t0, 1), w1); c = mix(TB(t1, 2), TB(t0, 2), w1);
  #else
  // Tiket lift: uTiket negatif memindahkannya ke pinggul kiri, besarnya panjang kartunya.
  bool tiket = _info.x > 4.5 && _info.x < 5.5 && _info.y > 2.5 && _info.y < 3.5;
  if (tiket) { p.y = 0.9 + (p.y - 0.9) * abs(uTiket); if (uTiket < 0.0) { p.x = -p.x; n.x = -n.x; } }
  for (int i = 0; i < 4; i++) {
    float w = _bobot[i];
    if (w <= 0.0) continue;
    int t = int(_tulang[i] + 0.5);
    if (tiket && uTiket < 0.0) t = t == TULANG_KAKI[0] ? TULANG_KAKI[3] : t == TULANG_PANGKAL[0] ? TULANG_PANGKAL[1] : t;
    a += w * TB(t, 0); b += w * TB(t, 1); c += w * TB(t, 2);
    f += w * TEKUK(t);
  }
  #endif
  vIkat = p;
  float lembah = 0.0; // dasar lipatan lebar: 0..1
  #ifndef KERUMUNAN
  float lepas = _info.w / 255.0, kuat = smoothstep(2.0, 24.0, uAngin.w);
  // Lipatan ikut bergetar kecil saat kain dikibar angin.
  f += lepas * kuat * (0.12 * sin(uWaktuK * 20.0 + dot(p, vec3(67.0, 31.0, 19.0))) + 0.38 * sin(uWaktuK * 4.3 + dot(p, vec3(7.0, 9.0, 5.0)))); // yang lambat memindahkan lipatan besar
  float s = max(-f, 0.0), d = max(f, 0.0);
  p += (_deltas.xyz * s + _deltad.xyz * d) * uSkalaDelta;
  n = satuan(mix(mix(n, _normals.xyz, min(s, 1.0)), _normald.xyz, min(d, 1.0)));
  #endif
  #ifndef KERUMUNAN
  if (_info.x < 1.5 && lepas > 0.6 && kuat > 0.0) {
    // Ujung jaket dan celana berkibar: gelombang lebar menjalar mengelilingi tepinya, hanya ke luar, dan mengangkat tepinya tak rata.
    float r = max(length(vIkat.xz), 0.05), putar = _info.x < 0.5 ? 2.0 : 9.0 * r, sudut = atan(vIkat.x, vIkat.z) * putar, alir = vIkat.y * 9.0 - uWaktuK * 5.0 - uHanyut * 0.28, fase = sudut + alir;
    float tepi = smoothstep(0.6, 1.0, lepas) * kuat * (_info.x < 0.5 ? 0.026 : 0.012), g = 0.6 * sin(fase) + 0.4 * sin(2.0 * sudut + alir * 1.7 + uWaktuK * 1.3); // sudut hanya dikali bilangan bulat: atan melompat 2 pi di garis depan jaket
    p += n * tepi * (0.5 + 0.5 * g); p.y += tepi * 0.6 * sin(sudut + alir * 0.8 + 1.0);
    n = satuan(n - vec3(vIkat.z, 0.0, -vIkat.x) / r * tepi * putar / r * 0.5 * cos(fase));
  }
  #endif
  #ifndef KERUMUNAN
  if (_info.x < 1.5) {
    // Lipatan lebar yang ikut gerak: dari tiap ketiak menyilang ke pinggang seberang, ditarik dan digeser lengan di sisi itu; di tungkai miring, digeser tekukan lutut.
    // Di lengan, pinggang, dan tungkai lembahnya sempit (sinus dikuadratkan) dan gelap supaya terbaca dari 8-20 m; di badan lebar dan lembut, yang sempit tampak seperti coretan.
    vec3 lereng = vec3(0.0); float timbul = 0.0, lekuk;
    if (_info.x < 0.5) {
      float badan = (1.0 - smoothstep(0.17, 0.23, abs(vIkat.x))) * smoothstep(0.84, 0.92, vIkat.y) * (1.0 - smoothstep(1.34, 1.44, vIkat.y));
      if (badan > 0.0) for (int i = 0; i < 2; i++) {
        float sisi = i == 0 ? 1.0 : -1.0, tarik = TEKUK(TULANG_KETIAK[i]);
        // Kedua sisi berbeda rapat dan miringnya dan berhenti di tengah punggung: yang setangkup menyilang seperti tali.
        vec2 k = i == 0 ? vec2(26.0, -23.0) : vec2(-34.0, -14.0), dari = vec2(vIkat.x - sisi * 0.17, vIkat.y - 1.32);
        float fase = dot(k, vIkat.xy) + 7.0 * vIkat.z + 1.9 * float(i) + 2.2 * tarik + 0.7 * sin(uWaktuK * 1.1 + sisi) + 1.3 * sin(vIkat.y * 9.0 + sisi * 2.0);
        float kuatL = badan * exp(-dot(dari, dari) * 3.5) * (0.6 + 0.6 * min(abs(tarik) * 1.4, 1.0)) * 0.019 * smoothstep(-0.12, 0.05, sisi * vIkat.x);
        kuatL *= (0.3 + 0.7 * smoothstep(-0.30, 0.20, abs(tarik) - abs(TEKUK(TULANG_KETIAK[1 - i])) + 0.08 * sisi)) * (0.6 + 0.4 * sin(vIkat.y * 13.0 + vIkat.x * 8.0 + 2.6 * tarik + sisi)); // sisi yang lebih ditarik lengannya yang berkerut, dan putus-putus
        lekuk = max(-sin(fase), 0.0);
        timbul += kuatL * sin(fase); lembah += kuatL * 22.0 * lekuk; lereng += kuatL * cos(fase) * vec3(k.x, k.y + 11.7 * cos(vIkat.y * 9.0 + sisi * 2.0), 7.0);
      }
      // Cincin kain bertumpuk di lipatan siku dan pangkal lengan, makin dalam makin ditekuk; di pinggang mendatar.
      float ax = abs(vIkat.x), sisiL = sign(vIkat.x), s = 0.707 * (ax + 1.28 - vIkat.y), dS = s - 0.297, dP = s - 0.09, lenganL = smoothstep(0.20, 0.26, ax + 0.5 * min(vIkat.y - 1.25, 0.0));
      float kuatS = lenganL * (0.0045 + 0.0085 * min(abs(f), 1.0)) * (exp(-dS * dS * 130.0) + 0.6 * exp(-dP * dP * 200.0));
      if (kuatS > 0.0002) {
        float fase = s * 92.0 + 2.0 * f + 14.0 * vIkat.z + sisiL * 1.3 + 0.9 * sin(vIkat.z * 31.0 + sisiL);
        lekuk = max(-sin(fase), 0.0);
        timbul += kuatS * sin(fase); lembah += kuatS * 90.0 * lekuk * lekuk; lereng += kuatS * cos(fase) * vec3(65.0 * sisiL, -65.0, 14.0);
      }
      float dW = vIkat.y - 1.03, kuatW = badan * exp(-dW * dW * 150.0) * (0.0025 + 0.0060 * min(abs(TEKUK(TULANG_PERUT)), 1.0));
      if (kuatW > 0.0002) {
        float fase = vIkat.y * 78.0 + 1.6 * sin(vIkat.x * 13.0 + 0.8) + 0.5 * sin(uWaktuK * 1.3);
        lekuk = max(-sin(fase), 0.0);
        timbul += kuatW * sin(fase); lembah += kuatW * 36.0 * lekuk * lekuk; lereng += kuatW * cos(fase) * vec3(20.8 * cos(vIkat.x * 13.0 + 0.8), 78.0, 0.0);
      }
      // Punggung menggembung ditiup angin lalu kempis.
      float punggung = badan * smoothstep(0.02, 0.10, vIkat.z) * smoothstep(0.95, 1.10, vIkat.y) * smoothstep(4.0, 16.0, uAngin.w);
      timbul += punggung * (0.008 + 0.007 * sin(uWaktuK * 2.3) + 0.004 * sin(uWaktuK * 5.7 + vIkat.y * 11.0));
    } else {
      float tungkai = smoothstep(0.16, 0.28, vIkat.y) * (1.0 - smoothstep(0.72, 0.86, vIkat.y)) * smoothstep(0.0, 0.03, abs(vIkat.x)), sisi = sign(vIkat.x); // fase berganti di x = 0: di sana tanpa lipatan
      vec3 k = vec3(sisi * 16.0, 19.0, 12.0);
      float fase = dot(k, vIkat) + 2.6 * f + 1.1 * sin(vIkat.y * 7.0 + sisi) + 0.5 * sin(uWaktuK * 1.7 + sisi), kuatL = tungkai * (0.008 + 0.010 * min(abs(f), 1.0));
      lekuk = max(-sin(fase), 0.0);
      timbul = kuatL * sin(fase); lembah = kuatL * 110.0 * lekuk * lekuk; lereng = kuatL * cos(fase) * (k + vec3(0.0, 7.7 * cos(vIkat.y * 7.0 + sisi), 0.0));
    }
    p += n * timbul; lereng *= 1.4; n = satuan(n - lereng + n * dot(n, lereng));
  }
  #endif
  if (_info.x < 0.5 && uPanjang != 0.0) {
    float depan = 1.0 - smoothstep(-0.08, 0.02, vIkat.z), turun = (1.0 - smoothstep(0.83, 1.15, vIkat.y)) * step(abs(vIkat.x), 0.32) * (1.0 - 0.6 * depan); // di depan lebih panjang dan rapat: saat membungkuk celahnya terlihat
    p.y -= uPanjang * turun - 0.025 * turun * smoothstep(0.0, 0.10, vIkat.z) * max(1.0 - vIkat.x * vIkat.x * 25.0, 0.0); p += vec3(n.x, 0.0, n.z) * abs(uPanjang) * 0.16 * turun * (1.0 - depan);
  }
  // Ujung celana menyempit dan berhenti di atas mata kaki; batang sepatu di dalamnya setinggi betis, jadi sepatu yang menjepit ski terlihat.
  if (_info.x > 0.5 && _info.x < 1.5) {
    float bawah = 1.0 - smoothstep(0.02, 0.40, vIkat.y);
    vec2 sumbu = vec2(sign(vIkat.x) * SENDI_KAKI[2].x, SENDI_KAKI[2].z);
    p.xz = mix(p.xz, sumbu, vec2(0.40 * (1.0 - smoothstep(0.10, 0.62, vIkat.y)), 0.18 * bawah)); p.y += 0.07 * bawah; // tanpa ini kedua pipa mengisi celah di antaranya dan dari jauh tungkainya terbaca satu karung
  }
  if (_info.x > 3.5 && _info.x < 4.5) {
    float batang = smoothstep(0.10, 0.135, vIkat.y);
    p.xz = mix(p.xz, vec2(sign(vIkat.x) * SENDI_KAKI[2].x, SENDI_KAKI[2].z), 0.28 * batang); p.y += 0.045 * batang;
  }
  p += n * uGemuk * (_info.w > 0.5 || _info.x < 1.5 ? 1.0 : 0.0);
  // Kain di pangkal paha bertemu, supaya salju di belakangnya tak mengintip sebagai titik putih.
  if (_info.x > 0.5 && _info.x < 1.5) p += n * 0.014 * max(-n.x * sign(vIkat.x), 0.0) * smoothstep(0.60, 0.70, vIkat.y) * (1.0 - smoothstep(0.76, 0.80, vIkat.y));
  #ifndef BAYANG
    // Tongkat dijaga minimal ~1 piksel (lebih tipis lagi putus-putus di TAA dan ujungnya tampak melayang). Makin jauh pelebaran memudar: setebal piksel,
    // tongkat orang kecil terbaca seperti tangan dan kaki tambahan.
    #ifndef KERUMUNAN
      if (_info.x > 10.5 && _info.x < 11.5) {
        float jauhnya = length(modelViewMatrix[3].xyz);
        float susut = 0.0020 * smoothstep(-1.05, -0.15, vIkat.y) - 0.0010; // garis tengah 13 mm di gagang, 9 mm di ujung
        p += n * (vIkat.y > -1.08 && vIkat.y < -0.05 ? max(0.5 * jauhnya * uPiksel * (1.0 - smoothstep(16.0, 34.0, jauhnya)) - 0.0055, susut) : -0.0012);
      }
    #endif
  #else
    if (_info.x > 10.5 && _info.x < 11.5) p += n * min(0.014, 1.4 * skiBayangP.x / projectionMatrix[0][0]); // batang 9-13 mm setipis satu texel peta bayangan (11 mm): bayangannya tersaring habis. Penebalnya 0,7 texel: pada 1,3 bayangan tongkat perekam di dekat lensa dua kali terlalu tebal
  #endif
  mat3 B = mat3(a.x, b.x, c.x, a.y, b.y, c.y, a.z, b.z, c.z);
  vec3 q = vec3(dot(a.xyz, p) + a.w, dot(b.xyz, p) + b.w, dot(c.xyz, p) + c.w);
  n = satuan(B * n);
  #ifndef KERUMUNAN
  if (lepas > 0.004) {
    // Sisi hulu tertekan ke badan, sisi hilir menggembung dan bergelombang searah angin.
    float hilir = dot(n, uAngin.xyz);
    float fase = dot(q, uAngin.xyz) * 21.0 - uWaktuK * 9.0 - uHanyut * 0.55 + dot(p, vec3(9.0, 4.0, 7.0));
    float fase2 = dot(q, uAngin.xyz) * 47.0 - uWaktuK * 15.0 - uHanyut * 0.9 + dot(p, vec3(-31.0, 12.0, 27.0));
    float amp = lepas * lepas * kuat * (0.55 + 0.45 * hilir);
    float g = 0.0085 * sin(fase) + 0.0035 * sin(fase2);
    q += n * (amp * g + lepas * kuat * (hilir > 0.0 ? 0.022 * hilir : 0.008 * hilir));
    n = satuan(n - amp * uAngin.xyz * (0.0085 * 21.0 * cos(fase) + 0.0035 * 47.0 * cos(fase2)) * 0.8);
  }
  #endif
  float rapat = 0.0;
  if (_info.x > 0.5 && _info.x < 1.5 && vIkat.y < 0.80) {
    // Kain dua kaki yang rapat berhenti di bidang tengahnya, dan kaki seberang menutup cahaya: garis gelap selangkangan ke hem.
    // Pemilik kain dari bobot tulangnya: di pose ikat sisi dalam kedua kaki melewati garis tengah.
    float milik = vIkat.x * 1e-3;
    for (int i = 0; i < 4; i++) milik += _bobot[i] * SISI_TULANG[int(_tulang[i] + 0.5)];
    int k0 = milik > 0.0 ? 0 : 3, k1 = 3 - k0;
    float lutut = SENDI_KAKI[1].y;
    vec3 l0 = sendiKaki(k0 + 1), l1 = sendiKaki(k1 + 1);
    int ujung = vIkat.y > lutut ? 0 : 2;
    vec3 s0 = mix(l0, sendiKaki(k0 + ujung), (vIkat.y - lutut) / (SENDI_KAKI[ujung].y - lutut));
    vec3 s1 = terdekat(s0, l1, sendiKaki(k1)), s2 = terdekat(s0, l1, sendiKaki(k1 + 2));
    if (dot(s2 - s0, s2 - s0) < dot(s1 - s0, s1 - s0)) s1 = s2;
    float jarak = max(length(s1 - s0), 1e-3), turun = 1.0 - smoothstep(0.70, 0.80, vIkat.y);
    vec3 e = (s1 - s0) / jarak;
    q -= e * max(dot(q - s0, e) - 0.5 * jarak + 0.004, 0.0) * turun;
    vec3 ke = s1 - q; float d2 = max(dot(ke, ke), 1e-4);
    // Celah sempit: dua lengkung kain yang bersentuhan menutup cahaya di sekitar garis temunya, ke mana pun kainnya menghadap.
    float sela = 0.5 * jarak - dot(q - s0, e);
    rapat = turun * max(max(dot(n, ke) / sqrt(d2), 0.0) * min(0.0144 / d2, 1.0), exp(-sela * sela / 5.5e-4) * (1.0 - smoothstep(0.22, 0.30, jarak)));
  }
  p = q;
  #ifndef KERUMUNAN
    if (tiket && uTiket < 0.0) n = -n; // pencerminannya membalik urutan segitiga, jadi faceDirection membalik normalnya sekali lagi
  #endif
  #ifdef KERUMUNAN
    if (_info.x > 10.5 && _info.x < 11.5) p = vec3(0.0); // tongkat hilang di kejauhan
  #endif
  float ao = _info.z / 255.0;
  if (_info.x > 0.5 && _info.x < 1.5) ao = mix(ao, 1.0, 0.85); // teduh panggangannya dari pose berdiri: paha tetap gelap dan betisnya tampak berbercak terang
  #ifdef TANPA_TEKSTUR
    int zona = int(_info.x + 0.5) * 7 + int(_info.y + 0.5);
    #ifdef KERUMUNAN
      vWarna = texelFetch(uDataPalet, ivec2(zona, gl_InstanceID), 0); vPetak = texelFetch(uDataPalet, ivec2(SLOT_PETAK, gl_InstanceID), 0);
    #else
      vWarna = uPalet[zona]; vPetak = uPalet[SLOT_PETAK];
    #endif
    ao = mix(1.0, ao * _deltas.w, 0.7) * (_info.x < 2.5 ? 0.94 : 1.0) * (_info.x < 0.5 || (_info.x > 1.5 && _info.x < 2.5) ? TERANG_JAKET : _info.x < 1.5 ? TERANG_CELANA : 1.0); // setara teduh lipatan di peta bahan dekat, supaya baju tak berganti terang saat jalanya berganti
  #endif
  ao *= (1.0 - 0.90 * rapat) * (1.0 - 0.7 * min(lembah, 1.0));
  vInfo = vec3(clamp(f, -1.0, 1.0), ao, _info.x);
}
`;

const FRAGMEN_PARS = /* glsl */`
varying vec3 vIkat;
varying vec3 vInfo;
uniform float uSalju, uTeduh, uAngkat;
uniform sampler2D uSurya;
#ifdef TANPA_TEKSTUR
  varying vec4 vWarna;
  flat varying vec4 vPetak;
#else
  uniform sampler2D uNormalS, uNormalD, uTopengA, uTopengB;
  uniform vec4 uPalet[N_BAGIAN * 7];
#endif
float ha(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float nilai(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ha(i), ha(i + vec3(1, 0, 0)), f.x), mix(ha(i + vec3(0, 1, 0)), ha(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(ha(i + vec3(0, 0, 1)), ha(i + vec3(1, 0, 1)), f.x), mix(ha(i + vec3(0, 1, 1)), ha(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec4 nilaiTurunan(vec3 x) { // x: nilai, yzw: gradien
  vec3 i = floor(x), f = fract(x), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = ha(i), b = ha(i + vec3(1, 0, 0)), c = ha(i + vec3(0, 1, 0)), d = ha(i + vec3(1, 1, 0)), e = ha(i + vec3(0, 0, 1)), g = ha(i + vec3(1, 0, 1)), h = ha(i + vec3(0, 1, 1)), j = ha(i + vec3(1, 1, 1));
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g, k7 = b + c + e + j - a - d - g - h;
  return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}
`;

const WARNA = /* glsl */`
vec4 bahan = vec4(0.0);
float aoK = saturate(vInfo.y); // di tepi segitiga MSAA mengekstrapolasi; AO negatif menjadi NaN di pow()
int bg = int(vInfo.z + 0.5);
#ifdef TANPA_TEKSTUR
  bahan = vWarna;
#else
  vec3 tA = texture2D(uTopengA, vNormalMapUv).rgb, tB = texture2D(uTopengB, vNormalMapUv).rgb;
  float sisaT = max(1.0 - dot(tA, vec3(1.0)) - dot(tB, vec3(1.0)), 0.0);
  int o0 = bg * 7;
  float jml = sisaT + dot(tA, vec3(1.0)) + dot(tB, vec3(1.0));
  bahan = (uPalet[o0] * sisaT + uPalet[o0 + 1] * tA.r + uPalet[o0 + 2] * tA.g + uPalet[o0 + 3] * tA.b
    + uPalet[o0 + 4] * tB.r + uPalet[o0 + 5] * tB.g + uPalet[o0 + 6] * tB.b) / jml;
  // Di layar kecil kain dibaca dari peta yang lebih halus: kerut kecil hilang, lipatan lebarnya tinggal.
  float halusK = bg < 3 ? 2.5 * smoothstep(0.0015, 0.006, max(length(dFdx(vIkat)), length(dFdy(vIkat)))) : 0.0;
  // Punggung jaket: lipatan lebar yang lembut dan memudar di tepinya; kerut yang tajam di sana terbaca sebagai coretan.
  float jejakK = max(length(dFdx(vIkat)), length(dFdy(vIkat))), jauhK = smoothstep(0.032, 0.045, jejakK), punggungK = bg == 0 && vIkat.z > 0.0 ? (1.0 - smoothstep(0.15, 0.22, abs(vIkat.x))) * smoothstep(1.06, 1.12, vIkat.y) * smoothstep(0.0, 0.5, halusK) : 0.0, tegasK = halusK * (1.0 - 0.7 * punggungK) * (1.0 - 0.7 * jauhK);
  halusK += 0.6 * punggungK;
  vec3 nK = texture2D(normalMap, vNormalMapUv, halusK).xyz;
  float fS = max(-vInfo.x, 0.0), fD = max(vInfo.x, 0.0);
  if (bg < 3 || bg > 12) nK = nK * (1.0 - fS - fD) + texture2D(uNormalS, vNormalMapUv, halusK).xyz * fS + texture2D(uNormalD, vNormalMapUv, halusK).xyz * fD;
  // Lipatan baju dihitung terhadap rata-rata setempatnya: rata-rata itu 0,46-0,93 menurut letak dan tekukan, dan tanpa ini jaket orang yang menekuk jatuh gelap seluruhnya dan pahanya bernoda.
  bool jaketK = bg == 0 || bg == 2; float rataK = 1.0;
  if (bg < 3) rataK = textureLod(normalMap, vNormalMapUv, 6.0).z * (1.0 - fS - fD) + textureLod(uNormalS, vNormalMapUv, 6.0).z * fS + textureLod(uNormalD, vNormalMapUv, 6.0).z * fD;
  // Dari dekat teduh lipatan melebar dan melandai: tegas yang perlu dari jauh di sini menjadi bercak bertepi tajam.
  float dekatK = 1.0 - smoothstep(0.006, mix(0.013, 0.024, punggungK), jejakK);
  if (bg < 3 && dekatK > 0.0) nK.z = mix(nK.z, textureLod(normalMap, vNormalMapUv, 4.0).z * (1.0 - fS - fD) + textureLod(uNormalS, vNormalMapUv, 4.0).z * fS + textureLod(uNormalD, vNormalMapUv, 4.0).z * fD, 0.75 * dekatK);
  // Di punggung terhadap rata-rata seluruh punggung, supaya teduh di bawah tudung dan lipatan lebarnya tetap terbaca.
  if (jaketK && vIkat.z > 0.0) rataK = mix(mix(rataK, 0.83 - 0.11 * fD, 0.5), 0.85 - 0.08 * jauhK - 0.06 * fD, punggungK);
  if (bg == 0 && vIkat.z > 0.0) nK = mix(nK, vec3(0.5, 0.5, rataK), 0.85 * (1.0 - smoothstep(0.035, 0.09, length(vIkat.xy - vec2(0.115, 0.955))))); // kain kaku di sekitar logo ujung jaket: satu kerut dalam di situ terbaca sebagai noda hitam
  if (bg == 1) aoK *= TERANG_CELANA * clamp(pow(nK.z / rataK, mix(1.0 + 0.5 * halusK, 1.0, dekatK)), 0.35, 1.35);
  else if (!jaketK) aoK *= bg == 8 ? nK.z * nK.z : nK.z;
  else aoK *= TERANG_JAKET * clamp(pow(nK.z / rataK, mix(2.0 + 3.2 * tegasK - 1.0 * punggungK, 1.4 * rataK, dekatK)), 0.42, 1.35); // makin kecil makin tegas, lalu reda di sekitar jarak ganti model
  if (bg == 0 && vIkat.z > 0.0) aoK *= mix(0.72, 1.0, max(smoothstep(0.08, 0.24, abs(vIkat.x)), jauhK)); // punggung menghadap badan bukit yang teduh, sisinya menangkap langit: tanpa beda itu badannya terbaca datar
  if (bg < 3) { // dari dekat dasar lipatan tetap berwarna kain: teduh titik, lembah, dan peta yang saling dikalikan jatuh ke hitam jelaga
    float dasarK = bg == 1 ? 0.55 : 0.46, h = max(0.2 - abs(aoK - dasarK), 0.0);
    aoK = mix(aoK, max(aoK, dasarK) + h * h * 1.25, dekatK);
  }
  if (bg == 1) aoK = max(aoK, 0.72 * smoothstep(0.74, 0.80, vIkat.y) * (1.0 - smoothstep(0.90, 0.99, vIkat.y))); // teduh di bawah jaket dipanggang untuk ujung yang lebih panjang
  if (bg == 7) aoK = mix(1.0, aoK, 0.5); // kulit tembus cahaya: lekuk wajah tak pernah segelap kain
#endif
float pxK = max(length(dFdx(vIkat)), length(dFdy(vIkat))); // meter kain per piksel
#ifdef TANPA_TEKSTUR
  vec4 petak = vPetak; float kena = 1.0;
#else
  vec4 petak = uPalet[SLOT_PETAK]; float kena = 1.0 - (tB.r + tB.g + tB.b) / jml; // ritsleting dan velcro tetap
#endif
if (bg == 0) {
  // Petak warna kedua menurut pola potongan jaket (warna.js POLA), dari letak di pose ikat supaya sama di semua LOD.
  if (petak.a > 0.5) {
    float ax = abs(vIkat.x), y = vIkat.y, lengan = ax - 0.205 - 0.5 * max(1.25 - y, 0.0), s = 0.707 * (ax + 1.28 - y), d; // s: meter dari pangkal lengan
    if (petak.a < 1.5) d = max(lengan, y - 1.35);                                    // bahu dan lengan
    else if (petak.a < 2.5) d = lengan > 0.0 ? 0.16 - s : y - 1.22;                  // dada atas
    else if (petak.a < 3.5) d = lengan > 0.0 ? 0.707 * (1.66 - ax - y) - 0.012 : min(ax - 0.118, 1.34 - y); // panel samping dan sisi dalam lengan
    else if (petak.a < 4.5) d = lengan > 0.0 ? s - 0.30 : 1.03 - y;                  // bawah dan lengan bawah
    else d = lengan > 0.0 ? 0.045 - abs(s - 0.20) : 0.05 - abs(y - 1.225);           // pita dada
    // Sambungan kain mengikuti lengkung badan dan kerutnya, tidak lurus.
    if (lengan <= 0.0) d += (petak.a < 2.5 ? 1.1 : petak.a < 3.5 ? 0.0 : -1.1) * ax * ax;
    d += 0.030 * (nilai(vIkat * 11.0 + petak.rgb * 7.0) - 0.5) + 0.012 * (nilai(vIkat * 31.0) - 0.5);
    bahan.rgb = mix(bahan.rgb, petak.rgb, smoothstep(-0.6, 0.6, d / max(0.8 * pxK, 0.0012)) * kena);
    float setik = max(0.0025, 0.5 * pxK); bahan.rgb *= 1.0 - 0.45 * min(0.005 / setik, 1.0) * exp(-d * d / (setik * setik)); // jahitan panel
  }
}
#ifndef KERUMUNAN
if (bg < 2) { // kerut lebar yang miring ke tengah badan, bergeser menurut tekukan sendi, sekaligus kusam tak merata: kain sewarna penuh terbaca sebagai model. Reratanya 1 dan habis di 20 m, tempat LOD 2 mulai; dari dekat lipatan petanya sendiri sudah terbaca.
  float kuatK = smoothstep(0.002, 0.010, pxK) * (1.0 - smoothstep(14.0, 20.0, length(vViewPosition)));
  vec3 kP = vec3(vIkat.x * 7.0, vIkat.y * 13.0 + abs(vIkat.x) * 9.0, vIkat.z * 7.0) + petak.rgb * 9.0 + vInfo.x * 0.9; // petak: tetap per orang, jadi kerutnya tak patah di batas dua warna
  bahan.rgb *= mix(1.0, (bg == 0 ? 0.76 : 0.86) + (bg == 0 ? 0.44 : 0.26) * smoothstep(0.25, 0.7, nilai(kP)), kuatK);
  bahan.rgb *= 1.0 + (bg == 0 ? 0.5 : 0.3) * kuatK * (0.24 - smoothstep(0.75, 1.0, 1.0 - abs(2.0 * nilai(kP * vec3(0.6, 1.3, 0.6) + 5.0) - 1.0))); // lipatan sempit: di sisi teduh kerut lebar saja luluh menjadi gradasi
}
#endif
#ifndef TANPA_TEKSTUR
if (bg == 0 || bg == 5) {
  // Logo karangan: dua puncak di ujung belakang, garis kata di dada dan punggung, stiker di helm.
  vec4 merek = uPalet[SLOT_PETAK + 1];
  if (merek.a > 0.5) {
    vec2 q; float d;
    if (bg == 5) { q = vec2(abs(vIkat.z - 0.035), vIkat.y - 1.755); d = vIkat.x > 0.0 ? length(q * vec2(0.75, 1.0)) - 0.017 : 1.0; }
    else {
      bool belakang = vIkat.z > 0.0, kata = !belakang || merek.a > 1.5;
      if (!belakang) q = vec2(vIkat.x - 0.085, vIkat.y - 1.335);
      else if (kata) q = vec2(vIkat.x, vIkat.y - 1.315) / 1.25;
      else q = vec2(vIkat.x - 0.095, vIkat.y - 0.935);
      if (belakang && merek.a > 2.5) d = 1.0;
      else if (kata) d = max(abs(q.y) - 0.0075, max(abs(q.x) - 0.034, -sin(q.x * 380.0) * 0.004 - 0.0025));
      else d = max(abs(q.y) - 0.015, min(abs(q.x + 0.006) * 0.9 + q.y * 0.6 - 0.009, abs(q.x - 0.011) * 0.9 + q.y * 0.75 - 0.003));
    }
    bahan.rgb = mix(bahan.rgb, merek.rgb, smoothstep(-0.6, 0.6, -d / max(pxK, 0.0008)));
  }
}
#endif
float logam = step(bahan.a, 0.0);
float kasarK = max(abs(bahan.a), bg == 6 ? 0.0 : 0.3); // tandanya penanda logam, jadi campuran di batas zona melewati nol; hanya lensa yang selicin cermin
// Salju: celana bawah, sepatu, pengikat, permukaan atas ski; berbintik dan lebih tebal di tempat menghadap atas.
float saljuK = 0.0;
if (uSalju > 0.0) {
  float dasar = bg == 1 ? 0.80 * (1.0 - smoothstep(0.08, 0.50, vIkat.y)) : bg == 4 ? 1.10 : bg == 12 ? 0.9 : bg == 10 ? 0.88 : bg == 3 ? 0.18 : bg == 0 ? 0.10 : bg == 2 ? 0.27 : 0.0;
  #ifdef TANPA_TEKSTUR
    saljuK = bg < 3 ? 6.0 * pow(dasar * uSalju, 5.0) : dasar * uSalju * 0.35; // di baju: seterang rata-rata bintik di bawah ini; jauh: bintik jadi bidang halus supaya orang kecil tak berbintik hitam-putih
  #else
  if (dasar > 0.0) {
    // Tiap oktaf diputar dan dibengkokkan: derau nilai yang sejajar sumbu terlihat berkotak-kotak dari dekat.
    const mat3 PUTAR = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.0, 0.48, 0.64, 0.60);
    vec3 pS = PUTAR * vIkat, qS = PUTAR * pS;
    float amb = 1.0 - dasar * uSalju, a = nilai(qS * 9.0 + 3.0) * 0.29;
    // Oktaf yang belum dihitung menambah paling banyak bobotnya: bila tetap di bawah ambang, sisanya dilewati dan hasilnya sama.
    if (a + 0.71 > amb - 0.09) {
      pS += 0.011 * (vec3(nilai(qS * 47.0), nilai(qS * 47.0 + 19.0), nilai(qS * 47.0 + 37.0)) - 0.5);
      a += nilai(pS * 34.0) * 0.42;
      if (a + 0.29 > amb - 0.09) {
        float b2 = nilai(PUTAR * pS * 105.0 + 7.0);
        a += b2 * 0.21 + nilai(PUTAR * (qS + 0.1 * pS) * 330.0) * 0.08;
        saljuK = smoothstep(amb - 0.09, amb + 0.13, a) * (0.75 + 0.25 * b2) * (bg == 0 ? 0.6 : 1.0);
      }
    }
  }
  #endif
}
bahan.rgb = mix(bahan.rgb, vec3(0.86, 0.89, 0.93), saljuK);
kasarK = mix(kasarK, 0.92, saljuK); logam *= 1.0 - saljuK;
diffuseColor.rgb = bahan.rgb;
`;

const AO = /* glsl */`
#define TEPI_PUCAT 0.05
{
  float aoN = saturate(dot(geometryNormal, geometryViewDir));
  // Kain: pantulan antarlipatan tak dihitung supaya lembahnya tetap terbaca, dan sisi yang menghadap ke bawah lebih gelap karena badan dan ski menutup salju di bawahnya.
  float samping = 1.0 - saturate(dot(nonPerturbedNormal, geometryViewDir)); // 0 di tengah badan, 1 di siluet
  if (bg == 0 || bg == 2) aoK = mix(aoK, 1.0, 0.6 * samping * samping); // dari samping lipatan saling menutupi: yang terlihat punggungnya yang terang
  vec3 atasK = normalize(viewMatrix[1].xyz);
  if (bg < 3 || bg == 8) {
    // Cahaya sekitar berarah: langit di sekitar matahari jauh lebih terang daripada langit di seberangnya, jadi kain yang teduh pun punya sisi terang dan lereng lipatannya terbaca.
    vec3 lerengK = geometryNormal - nonPerturbedNormal, suryaK = directionalLights[0].direction;
    suryaK = normalize(suryaK - atasK * dot(suryaK, atasK)) * 0.45 * smoothstep(0.5, 3.0, skiWarnaMatahari.g);
    #ifndef TANPA_TEKSTUR
      lerengK *= 1.0 - 0.75 * dekatK; // dari dekat lerengnya sudah terbaca; dipertegas ia menjadi belang
    #endif
    reflectedLight.indirectDiffuse *= aoK * (1.0 + (bg == 1 ? 0.0 : 0.7) * clamp(dot(geometryNormal, atasK), -0.8, 0.5)) * max(1.0 + dot(lerengK, 1.1 * atasK + 2.5 * suryaK), 0.3) * pow(vec3(1.0 + dot(nonPerturbedNormal, suryaK) + 0.5 * length(suryaK)), vec3(1.3, 1.0, 0.5)); // makin jauh dari matahari makin biru
  }
  else reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion(aoK, material.diffuseContribution);
  reflectedLight.indirectSpecular *= computeSpecularOcclusion(aoN, aoK, material.roughness);
  float mikro = mix(1.0, aoK, bg < 3 || bg == 8 ? 0.8 : 0.55); // lipatan membayangi dirinya lebih halus daripada peta bayangan
  reflectedLight.directDiffuse *= mikro; reflectedLight.directSpecular *= mikro;
  if (bg == 6 && logam > 0.5) {
    // Lensa cermin: langit terang di atas, garis punggung gunung gelap, salju di bawah (lantai gelap di kabin), badan sendiri saat menunduk; tengahnya gelap, tepinya memantul penuh.
    vec3 nL = nonPerturbedNormal, rL = inverseTransformDirection(reflect(-geometryViewDir, nL), viewMatrix); // normal jala: peta normal membuat cakrawalanya bergerigi
    float cL = saturate(dot(nL, geometryViewDir)), garisG = 0.08 + 0.05 * sin(rL.x * 4.0 + 1.0) + 0.02 * sin(rL.x * 9.0 + rL.z * 5.0);
    float pantul = rL.y < garisG ? mix(0.62, 0.10, smoothstep(-0.55, garisG, rL.y)) * mix(0.22, 1.0, smoothstep(-0.98, -0.50, rL.y)) * (uTeduh < 0.99 ? 0.4 : 1.0) : mix(0.10, mix(0.95, 0.34, smoothstep(0.35, 0.95, rL.y)), smoothstep(garisG, garisG + 0.22, rL.y));
    float tepiL = pow(1.0 - cL, 3.0), sinar = dot(reflectedLight.indirectSpecular, vec3(1.0)) / max(dot(bahan.rgb, vec3(1.0)), 0.05);
    reflectedLight.indirectSpecular = sinar * (bahan.rgb * pantul * mix(1.0, 0.6, smoothstep(0.55, 0.98, cL)) + vec3(0.16 * pantul + 0.75 * tepiL * pantul));
  }
  // Kain, karet, dan rambut gelap (selain celana dan ski) diberi isi dari salju di sekitarnya: tanpa itu punggung yang membelakangi matahari jatuh ke nol dan lipatannya hilang.
  if (bg != 1 && bg != 10) reflectedLight.indirectDiffuse *= 1.0 + 0.9 * (bg == 3 ? 1.0 : 1.0 - smoothstep(0.05, 0.10, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))));
  if (bg <= 3 || bg == 9) {
    // Kain: serat memecah pantulan searah dan memantulkan sedikit cahaya sekitar di tepi siluet.
    if (bg != 3) { reflectedLight.directSpecular *= bg == 0 || bg == 2 ? 0.8 : 0.45; reflectedLight.indirectSpecular *= 0.35; } // nilon jaket berkilap lemah; kulit sarung tangan tetap berkilap
    float tepiK = pow(1.0 - saturate(dot(nonPerturbedNormal, geometryViewDir)), 3.0) * (1.0 - saljuK); // siluet badan saja: punggung lipatan yang kecil tidak ikut menyala
    // Kain gelap pun memantulkan salju terang di bawahnya pada sudut landai: hitamnya pekat, tepinya menangkap cahaya.
    float bawahK = smoothstep(-0.6, 0.5, -dot(geometryNormal, normalize(viewMatrix[1].xyz)));
    reflectedLight.indirectSpecular += reflectedLight.indirectDiffuse / max(material.diffuseContribution, vec3(0.012)) * 0.05 * tepiK * tepiK * bawahK * aoK * aoK * aoK;
    reflectedLight.indirectDiffuse *= 1.0 + 0.15 * tepiK;
    // Nilon jaket di siluet memantulkan langit dan salju, bukan warnanya sendiri: tepinya memucat, tidak menggelap.
    if (bg == 0 || bg == 2) reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * (1.0 + 0.5 * samping * samping) + reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(0.02)) * TEPI_PUCAT * samping * samping * (1.0 - saljuK);
  }
  // Sama terangnya dengan pemain berbaju sama di bawah topeng rekaman.js: 0,54 dan 1,22 dicocokkan dari foto pemain dengan dan tanpa topengnya. Melawan matahari topeng itu mengangkat separuh; 0,25 di sini menyamakannya di foto.
  if (uAngkat > 0.0) reflectedLight.indirectDiffuse *= pow(clamp(0.54 * max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 0.01, 1.0), -1.22 * uAngkat * (1.0 - 0.25 * texelFetch(uSurya, ivec2(0), 0).g));
  if (uTeduh < 0.99) {
    // Di kabin cahaya langit datang mendatar lewat jendela: bidang yang menghadap atap atau lantai lebih gelap; matahari hanya tersaring kaca.
    float langitT = uTeduh * uTeduh * (1.3 - 0.8 * abs(dot(geometryNormal, normalize(viewMatrix[1].xyz)))), suryaT = sqrt(uTeduh);
    reflectedLight.directDiffuse *= suryaT; reflectedLight.directSpecular *= suryaT; reflectedLight.indirectDiffuse *= langitT; reflectedLight.indirectSpecular *= langitT;
  }
}
`;

function sisip(teks, cari, isi) {
  if (!teks.includes(cari)) throw new Error(`karakter: potongan shader three berubah: ${cari}`);
  return teks.replace(cari, () => isi);
}

function pasangVerteks(shader, seragam, bayang) {
  Object.assign(shader.uniforms, seragam, { uAngkat: angkatTeduh, uSurya: suryaTampak });
  if (bayang) shader.uniforms.skiBayangP = uniformBersama.skiBayangP;
  let v = sisip(shader.vertexShader, '#include <common>', `#include <common>\n${VERTEKS_PARS}`);
  if (bayang) v = sisip(v, '#include <begin_vertex>', `vec3 transformed = position; vec3 nK = normal.xyz; bentukPemain(transformed, nK);
#ifdef KERUMUNAN
  transformed += ASAL.xyz;
#endif`);
  else {
    v = sisip(v, '#include <beginnormal_vertex>', `vec3 pK = position; vec3 objectNormal = normal.xyz; bentukPemain(pK, objectNormal);
#ifdef KERUMUNAN
  pK += ASAL.xyz;
#endif`);
    v = sisip(v, '#include <begin_vertex>', 'vec3 transformed = pK;\n#ifdef USE_ALPHAHASH\n  vPosition = position; // bayangan rekor: tanpa ini ambangnya tak terdefinisi dan badannya padat\n#endif');
  }
  shader.vertexShader = v;
}

// tanpaTekstur: warna dan AO per titik untuk LOD 1 dan 2.
// seragam: uniform milik satu pemain (atau satu kerumunan); bersama: tekstur dan waktu.
export function buatBahan({ seragam, tekstur, tulang, sendi, jumlahBagian, slotPetak, tanpaTekstur = false, kerumunan = false }) {
  const kaki = ['paha_ka', 'betis_ka', 'kaki_ka', 'paha_ki', 'betis_ki', 'kaki_ki'].map((t) => tulang.indexOf(t));
  const defines = {
    SISI_TULANG: `float[${tulang.length}](${tulang.map((t) => (/^(paha|betis|kaki|pangkal|lutut)_/.test(t) ? (t.endsWith('_ka') ? '1.0' : '-1.0') : '0.0')).join(', ')})`,
    TULANG_PERUT: tulang.indexOf('perut'), SLOT_PETAK: slotPetak, TULANG_KETIAK: `int[2](${tulang.indexOf('ketiak_ka')}, ${tulang.indexOf('ketiak_ki')})`, TULANG_PANGKAL: `int[2](${tulang.indexOf('pangkal_ka')}, ${tulang.indexOf('pangkal_ki')})`, N_TULANG: tulang.length, N_BAGIAN: jumlahBagian, TULANG_KAKI: `int[6](${kaki.join(', ')})`,
    SENDI_KAKI: `vec3[6](${kaki.map((i) => `vec3(${sendi[i].map((x) => x.toFixed(4)).join(', ')})`).join(', ')})`,
  };
  if (kerumunan) defines.KERUMUNAN = 1;
  if (tanpaTekstur) defines.TANPA_TEKSTUR = 1;
  // Sisi yang digambar dipilih per mesh (karakter.js), jadi shadernya selalu ditulis untuk dua sisi.
  defines.DOUBLE_SIDED = ''; defines.TERANG_JAKET = '0.76'; defines.TERANG_CELANA = '0.75';
  const bahan = new THREE.MeshStandardMaterial({ side: THREE.FrontSide, shadowSide: THREE.DoubleSide, normalMap: tanpaTekstur ? null : tekstur.sikap });
  bahan.defines = { ...bahan.defines, ...defines };
  bahan.name = `pemain${tanpaTekstur ? '-jauh' : ''}${kerumunan ? '-banyak' : ''}`;
  bahan.onBeforeCompile = (shader) => {
    pasangVerteks(shader, seragam, false);
    let f = sisip(shader.fragmentShader, '#include <common>', `#include <common>\n${FRAGMEN_PARS}`);
    f = sisip(f, '#include <map_fragment>', WARNA);
    f = sisip(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = kasarK;');
    f = sisip(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = logam;');
    if (!tanpaTekstur) f = sisip(f, '#include <normal_fragment_maps>', `
      vec3 mK = vec3(nK.xy * 2.0 - 1.0, 0.0) * (bg == 0 || bg == 2 ? 1.6 + 0.48 * tegasK - 0.5 * punggungK : bg == 1 ? 1.6 : bg == 3 ? 1.5 : 1.0);
      mK.z = sqrt(max(1.0 - dot(mK.xy, mK.xy), 0.02));
      normal = normalize(tbn * mK);
      vec3 kX = dFdx(vIkat), kY = dFdy(vIkat), sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition);
      float jejak = max(length(kX), length(kY)); // meter kain per piksel
      if (bg < 3 && jejak < 0.007) {
        // Dari dekat (kira-kira < 4 m) kain berkerut kecil dan berbutir; lebih jauh butirannya di bawah satu piksel.
        const vec3 SK = vec3(24.0, 50.0, 24.0);
        vec4 k1 = nilaiTurunan(vIkat * SK + 3.0 * nilai(vIkat * 11.0)), k2 = vec4(0.0);
        float w1 = 1.0 - smoothstep(0.003, 0.007, jejak), w2 = 1.0 - smoothstep(0.0009, 0.0025, jejak), lipatK = k1.x * 2.0 - 1.0;
        if (w2 > 0.0) k2 = nilaiTurunan(vIkat * 310.0);
        vec3 gK = (k1.yzw * SK * -sign(lipatK) * smoothstep(0.0, 0.12, abs(lipatK)) * 0.0024) * w1 + k2.yzw * (310.0 * 0.00028 * w2);
        vec3 r1 = cross(sY, normal), r2 = cross(normal, sX); float dK = dot(sX, r1) * faceDirection;
        normal = normalize(max(abs(dK), 1e-9) * normal - sign(dK) * (dot(gK, kX) * r1 + dot(gK, kY) * r2));
        aoK *= 1.0 - w1 * 0.07 * smoothstep(0.35, 0.9, abs(lipatK));
        diffuseColor.rgb *= 1.0 + w2 * 0.16 * (k2.x - 0.5);
      }
      if (saljuK > 0.0) normal = normalize(normal + saljuK * 0.35 * (vec3(nilai(vIkat * 160.0), nilai(vIkat * 160.0 + 31.0), nilai(vIkat * 160.0 + 57.0)) - 0.5));`);
    f = sisip(f, '#include <aomap_fragment>', AO);
    f = sisip(f, '#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a = 1.0;');
    shader.fragmentShader = f;
  };
  bahan.customProgramCacheKey = () => bahan.name;

  const dalam = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  dalam.defines = { ...dalam.defines, ...defines, BAYANG: 1 };
  dalam.onBeforeCompile = (shader) => pasangVerteks(shader, seragam, true);
  dalam.customProgramCacheKey = () => `${bahan.name}-dalam`;
  return { bahan, dalam };
}
