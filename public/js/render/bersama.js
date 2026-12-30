// Titik pusat cahaya, bayangan, dan kabut. Impor berkas ini sebelum renderer mengompilasi material apa pun.
import * as THREE from 'three';

const tekstur1x1 = (isi, tipe = THREE.UnsignedByteType) => {
  const t = new THREE.DataTexture(isi, 1, 1, THREE.RGBAFormat, tipe);
  t.needsUpdate = true;
  return t;
};
const kubusKosong = new THREE.CubeTexture();

export const JUMLAH_TINGKAT = 3;

// Semua material (bawaan three maupun khusus) memegang objek {value} yang sama dari sini.
export const uniformBersama = {
  skiWaktu: { value: 0 },
  skiArahMatahari: { value: new THREE.Vector3(0.4, 0.5, 0.3).normalize() },
  skiWarnaMatahari: { value: new THREE.Color(9, 8.8, 8.4) },
  skiSH: { value: new Float32Array(27) },
  skiPantulSalju: { value: new THREE.Color(1, 1, 1) },
  skiMatBayang: { value: Array.from({ length: JUMLAH_TINGKAT }, () => new THREE.Matrix4()) },
  skiBayangP: { value: new THREE.Vector4(1 / 2048, 0.02, 0.08, 0.3) }, // x: 1/ukuran peta; yzw: geser normal per tingkat
  skiBayangZ: { value: new THREE.Vector4() }, // xyz: 1 m ke arah matahari di kedalaman peta tiap tingkat; w: lebar kabur bayangan jauh di peta tingkat 1, 0 = tak mengabur
  skiBayangMedan: { value: tekstur1x1(new Float32Array([-1e5, -1e5, 0, 0]), THREE.FloatType) },
  skiBayangMedanP: { value: new THREE.Vector4(1 / 4096, 0, 0, 0) }, // x: 1/sisi peta; w: 1 bila aktif
  skiBayangDekat: { value: tekstur1x1(new Float32Array([-1e5, -1e5, 0, 0]), THREE.FloatType) },
  skiBayangDekatP: { value: new THREE.Vector4(1 / 256, 0, 0, 0) }, // x: 1/sisi, yz: pusat, w: aktif
  skiDerau: { value: tekstur1x1(new Uint8Array([128, 128, 128, 128])) },
  skiAwan: { value: new THREE.Vector4(0, 0, 1 / 2600, 0) }, // xy: geser, z: 1/ukuran petak, w: kekuatan
  skiAwanB: { value: new THREE.Vector2(0.5, 0.2) }, // ambang, lebar tepi
  skiKubus: { value: kubusKosong },
  skiUdara: { value: new THREE.Vector4(6e-6, 1.3e-5, 3.0e-5, 0) }, // hamburan rgb per meter
  skiKabutP: { value: new THREE.Vector4(0, 0, 0, 200) }, // rata, lembah, y dasar lembah, skala tinggi
  skiKabutWarna: { value: new THREE.Color(1, 1, 1) },
  skiSaljuBaru: { value: 0 }, // 0..1 tebal salju baru yang menutupi rincian permukaan
  skiKontakA: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, // kapsul peneduh langit: ujung a, jari-jari
  skiKontakB: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, // ujung b
  skiKontakG: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, // lingkaran tiap orang: x, z, jari-jari, indeks kapsul sesudah yang terakhir (0 = kosong)
  skiKabutQ: { value: new THREE.Vector4(0, 1 / 700, 0, 0) }, // x: ragam kerapatan 0..1, y: 1/skala ragam, z: pijar arah matahari
};

const PARS = /* glsl */`
#ifndef SKI_PARS
#define SKI_PARS
uniform float skiWaktu, skiSaljuBaru;
uniform vec3 skiArahMatahari;
uniform vec3 skiWarnaMatahari;
uniform vec3 skiSH[9];
uniform vec3 skiPantulSalju;
uniform highp sampler2D skiBayangMedan;
uniform vec4 skiBayangMedanP;
uniform highp sampler2D skiBayangDekat;
uniform vec4 skiBayangDekatP;
uniform sampler2D skiDerau;
uniform vec4 skiAwan;
uniform vec2 skiAwanB;
uniform highp samplerCube skiKubus;
uniform vec4 skiUdara;
uniform vec4 skiKabutP;
uniform vec4 skiKabutQ;
uniform vec3 skiKabutWarna;

vec3 skiKeDunia(vec3 v) { return (vec4(v, 0.0) * viewMatrix).xyz; }

// Iradiansi langit (harmonik bola orde 2, tanpa matahari) untuk normal dunia.
vec3 skiIradiansiLangit(vec3 n) {
  vec3 e = skiSH[0] * 0.886227
    + (skiSH[1] * n.y + skiSH[2] * n.z + skiSH[3] * n.x) * 1.023328
    + (skiSH[4] * n.x * n.y + skiSH[5] * n.y * n.z + skiSH[7] * n.x * n.z) * 0.858086
    + skiSH[6] * (0.743125 * n.z * n.z - 0.247708)
    + skiSH[8] * 0.429043 * (n.x * n.x - n.y * n.y);
  return max(e, vec3(0.0));
}
// terang: 0..1, seberapa banyak salju di sekitar titik yang kena matahari.
vec3 skiIradiansi(vec3 n, float terang) {
  return skiIradiansiLangit(n) + skiPantulSalju * (0.5 - 0.5 * n.y) * mix(0.3, 1.0, terang);
}
vec3 skiPantulan(vec3 r, float kasar) {
  return textureLod(skiKubus, r, sqrt(kasar) * 6.0).rgb;
}
float skiBayangAwan(vec3 p) {
  if (skiAwan.w <= 0.0) return 1.0;
  vec2 q = p.xz - skiArahMatahari.xz * (p.y / max(skiArahMatahari.y, 0.15));
  float a = texture(skiDerau, q * skiAwan.z + skiAwan.xy).b * 0.72
          + texture(skiDerau, q.yx * skiAwan.z * 3.7 - skiAwan.xy * 1.3).b * 0.28;
  return 1.0 - skiAwan.w * smoothstep(skiAwanB.x - skiAwanB.y, skiAwanB.x + skiAwanB.y, a);
}
// Bayangan gunung (x) dan gunung+hutan (y) dari peta tinggi bayangan: di atas tinggi itu = kena matahari.
vec2 skiBayangJauh(vec3 p) {
  vec2 hasil = vec2(1.0);
  vec2 uv = p.xz * skiBayangMedanP.x + 0.5;
  if (skiBayangMedanP.w > 0.5) {
    vec2 u = clamp(uv, 0.0, 1.0);
    vec4 s = texture(skiBayangMedan, u);
    // Lebar penumbra ikut jarak penghalang (kanal b).
    vec2 w = 0.35 + s.ba * 0.0055;
    hasil = smoothstep(-w, w, p.y - s.rg + 0.25);
  }
  if (skiBayangDekatP.w > 0.5) {
    vec2 q = (p.xz - skiBayangDekatP.yz) * skiBayangDekatP.x;
    float m = max(abs(q.x), abs(q.y));
    if (m < 0.5) {
      vec4 s = texture(skiBayangDekat, q + 0.5);
      float w = 0.03 + s.b * 0.006;
      float d = smoothstep(-w, w, p.y - s.r + 0.03);
      hasil.x = min(hasil.x, mix(d, 1.0, smoothstep(0.4, 0.5, m)));
    }
  }
  return hasil;
}

float skiKedalamanLembah(float y0, float y1, float d) {
  float a = clamp((y0 - skiKabutP.z) / skiKabutP.w, -6.0, 30.0), b = clamp((y1 - skiKabutP.z) / skiKabutP.w, -6.0, 30.0);
  float ea = exp(-a), eb = exp(-b), s = b - a;
  return d * (abs(s) > 1e-3 ? (ea - eb) / s : ea);
}
// Bagian cahaya yang menembus kabut rata dan kabut lembah.
float skiTembus(vec3 p) {
  vec3 v = p - cameraPosition;
  float d = length(v);
  v /= max(d, 1e-3);
  float tau = skiKabutP.x * d;
  if (skiKabutP.y > 0.0) tau += skiKabutP.y * skiKedalamanLembah(cameraPosition.y, p.y, d);
  if (skiKabutQ.x > 0.0) {
    vec2 q = (cameraPosition.xz + v.xz * min(d, 160.0) * 0.6) * skiKabutQ.y + skiWaktu * vec2(0.006, 0.0025);
    tau *= mix(1.0, texture(skiDerau, q).b * 2.0, skiKabutQ.x);
  }
  return exp(-tau);
}
// Perspektif udara + kabut di posisi dunia p: warna akhir = warna * kali + tambah.
void skiUdaraKabut(vec3 p, out vec3 kali, out vec3 tambah) {
  vec3 v = p - cameraPosition;
  float d = length(v);
  v /= max(d, 1e-3);
  vec3 Tu = exp(-skiUdara.rgb * d);
  float Tk = skiTembus(p);
  float mu = max(dot(v, skiArahMatahari), 0.0);
  vec3 cakrawala = textureLod(skiKubus, normalize(vec3(v.x, 0.10 + max(v.y, 0.0) * 0.5, v.z)), 3.0).rgb;
  vec3 kabut = skiKabutWarna + skiWarnaMatahari * skiKabutQ.z * (0.25 + pow(mu, 8.0));
  kali = Tu * Tk;
  tambah = cakrawala * (1.0 - Tu) * Tk + kabut * (1.0 - Tk);
}
vec3 skiKabut(vec3 warna, vec3 p) {
  vec3 kali, tambah;
  skiUdaraKabut(p, kali, tambah);
  return warna * kali + tambah;
}
#endif
`;

// Bagian yang butuh peta bayangan tingkat dekat (cascade); hanya ada di material berlampu.
const PARS_BAYANG = /* glsl */`
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS == ${JUMLAH_TINGKAT} && !defined(SKI_BAYANG)
#define SKI_BAYANG
uniform mat4 skiMatBayang[${JUMLAH_TINGKAT}];
uniform vec4 skiBayangP, skiBayangZ;
// PCF 3x3 dengan 4 sampel bilinear.
float skiPcf(sampler2DShadow peta, vec3 c) {
  vec2 t = c.xy / skiBayangP.x;
  vec2 dasar = floor(t + 0.5), f = t + 0.5 - dasar;
  dasar = (dasar - 0.5) * skiBayangP.x;
  vec2 w0 = 3.0 - 2.0 * f, w1 = 1.0 + 2.0 * f;
  vec2 u0 = ((2.0 - f) / w0 - 1.0) * skiBayangP.x, u1 = (f / w1 + 1.0) * skiBayangP.x;
  return (w0.x * w0.y * texture(peta, vec3(dasar + u0, c.z))
    + w1.x * w0.y * texture(peta, vec3(dasar + vec2(u1.x, u0.y), c.z))
    + w0.x * w1.y * texture(peta, vec3(dasar + vec2(u0.x, u1.y), c.z))
    + w1.x * w1.y * texture(peta, vec3(dasar + u1, c.z))) * 0.0625;
}
#ifdef SKI_TAPAK
// Salju dilihat menyerempet: satu piksel di jarak 10 m menutup 15 cm salju, belasan texel peta terhalus. Satu titik per piksel membuat tepi
// bayangan orang bertangga, jadi peta itu dibaca tersebar di tapak pikselnya, ditambah dua piksel (paling banyak 3 texel)
// untuk cakram matahari dan hamburan salju; di dekat lensa bayangan tiang tetap tegas. geser: seperti skiPcfJauh, 0 = semua penghalang.
vec3 skiTapakX, skiTapakY; // tapak piksel di dunia, diisi pemakai
float skiPcfTapak(sampler2DShadow peta, vec3 c, float geser) {
  vec3 a = mat3(skiMatBayang[0]) * skiTapakX * min(1.0, 0.6 / max(length(skiTapakX), 1e-5)), b = mat3(skiMatBayang[0]) * skiTapakY * min(1.5, 0.6 / max(length(skiTapakY), 1e-5));
  float s = 0.0, lebar = skiBayangP.x * clamp(3.2 * length(skiTapakX) / skiBayangP.y, 0.7, 3.0); vec2 e = vec2(0.375, 0.125), o = vec2(1.0, 0.5) * lebar; vec4 g = vec4(14.0, 18.0, 23.0, 29.0) * geser;
  for (int i = 0; i < 4; i++) { s += texture(peta, c + a * e.x + b * e.y + vec3(o, g[i])); e = vec2(-e.y, e.x); o = vec2(-o.y, o.x); }
  if (s <= 0.0 || s >= 4.0) return s * 0.25;
  e = vec2(0.1875, 0.4375); o = vec2(0.5, 1.0) * lebar;
  for (int i = 0; i < 4; i++) { s += texture(peta, c + a * e.x + b * e.y + vec3(o, g[3 - i])); e = vec2(-e.y, e.x); o = vec2(-o.y, o.x); }
  return s * 0.125;
}
#define skiTajam(c) skiPcfTapak(directionalShadowMap[0], c, 0.0)
#define skiTajamJauh(c) skiPcfTapak(directionalShadowMap[0], c, skiBayangZ.x)
#else
#define skiTajam(c) skiPcf(directionalShadowMap[0], c)
#define skiTajamJauh(c) skiPcfJauh(directionalShadowMap[0], c, skiBayangZ.x)
#endif
// Pudar ke tingkat berikutnya hanya di tepi samping; pusat tingkat 0 ada di kedalaman 0,97, jadi ujung kedalaman cukup batas sempit.
float skiTepi(vec3 c) {
  float xy = max(abs(c.x - 0.5), abs(c.y - 0.5)), z = abs(c.z - 0.5);
  return (1.0 - smoothstep(0.45, 0.5, xy)) * (1.0 - smoothstep(0.497, 0.5, z));
}
// Matahari selebar 0,53 derajat: tepi bayangan melebar 0,9 cm per meter jarak dari penghalangnya. Bagian yang penghalangnya lebih
// jauh dari 14-29 meter dikeluarkan dari peta tajam lalu dibaca lagi selebar skiBayangZ.w dari peta tingkat 1.
// Peta tingkat 2 hanya penanda ada tidaknya penghalang jauh: ia tertinggal beberapa bingkai, jadi bayangan kursi lift darinya tersentak.
// Empat sampel berbobot sama, ambangnya naik dari 14 ke 29 m: bayangan tiang yang tajam beralih ke yang kabur berangsur, bukan terpotong siku.
// Bobotnya tak boleh ikut letak texel seperti skiPcf: yang dikeluarkan dan yang dibaca lagi harus sama banyak, kalau tidak matahari bocor di tengah bayangan pejal.
float skiPcfJauh(sampler2DShadow peta, vec3 c, float geser) {
  float o = 0.7 * skiBayangP.x;
  return 0.25 * (texture(peta, c + vec3(-o, -o, 14.0 * geser)) + texture(peta, c + vec3(o, -o, 18.0 * geser))
    + texture(peta, c + vec3(-o, o, 23.0 * geser)) + texture(peta, c + vec3(o, o, 29.0 * geser)));
}
// Hasil x: bayangan benda dekat, y: seberapa jauh jangkauan tingkat terakhir masih berlaku.
vec2 skiBayangDekatBenda(vec3 p, vec3 n) {
  vec3 c = (skiMatBayang[0] * vec4(p + n * skiBayangP.y, 1.0)).xyz, q = (skiMatBayang[1] * vec4(p + n * skiBayangP.z, 1.0)).xyz;
  float w = skiTepi(c), w1 = skiTepi(q), lunak = skiBayangZ.w > 0.0 ? w1 : 0.0, sisa = 1.0, s = 0.0;
  bool jauh = lunak > 0.0 && skiPcf(directionalShadowMap[2], (skiMatBayang[2] * vec4(p, 1.0)).xyz + vec3(0.0, 0.0, 14.0 * skiBayangZ.z)) < 1.0;
  if (w > 0.0) {
    float a = skiTajam(c);
    if (a < 1.0 && lunak > 0.0) { float e = 1.0 - skiTajamJauh(c); a += lunak * e; jauh = jauh || e > 0.0; }
    s += w * a; sisa -= w;
  }
  if (sisa > 0.0) {
    w = w1 * sisa;
    if (w > 0.0) {
      float a = skiPcf(directionalShadowMap[1], q);
      if (a < 1.0 && lunak > 0.0) { float e = 1.0 - skiPcfJauh(directionalShadowMap[1], q, skiBayangZ.y); a += lunak * e; jauh = jauh || e > 0.0; }
      s += w * a; sisa -= w;
    }
    if (sisa > 0.0) {
      c = (skiMatBayang[2] * vec4(p + n * skiBayangP.w, 1.0)).xyz;
      w = skiTepi(c) * sisa;
      if (w > 0.0) { s += w * skiPcf(directionalShadowMap[2], c); sisa -= w; }
    }
  }
  s += sisa;
  if (jauh) {
    // Empat contoh di kisi terputar: bayangannya di sumbu mana pun berjarak sama, jadi tepinya landai tanpa undakan.
    float l = 0.0; vec2 e = vec2(0.375, 0.125) * skiBayangZ.w;
    for (int i = 0; i < 4; i++) { l += skiPcfJauh(directionalShadowMap[1], vec3(q.xy + e, q.z), skiBayangZ.y); e = vec2(-e.y, e.x); }
    s = clamp(s + lunak * (l * 0.25 - 1.0), 0.0, 1.0);
    // Bila keempat titik itu tertutup sama sekali, di sini teduh penuh: tanpa ini tampak garis terang tempat jarak penghalang melewati satu ambang.
    if (s > 0.0 && s < 1.0) {
      l = 0.0;
      for (int i = 0; i < 4 && l < 1.0; i++) { l += skiPcf(directionalShadowMap[1], vec3(q.xy + e, q.z)); e = vec2(-e.y, e.x); }
      s = min(s, 1.0 - lunak * (1.0 - min(l, 1.0)));
    }
  }
  return vec2(s, 1.0 - sisa);
}
#endif
// x: cahaya matahari akhir 0..1, y: terang sekitar (tanpa bayangan benda dekat) untuk pantulan salju.
vec2 skiMatahari(vec3 p, vec3 n, bool terima, float awan) {
  vec2 jauh = skiBayangJauh(p);
  float s = jauh.x;
  #ifdef SKI_BAYANG
    if (terima && s > 0.0) {
      vec2 b = skiBayangDekatBenda(p, n);
      s *= max(b.x - (1.0 - b.y) * (1.0 - jauh.y), 0.0);
    }
  #else
    s *= jauh.y;
  #endif
  return vec2(s, jauh.x) * awan;
}
vec2 skiMatahari(vec3 p, vec3 n, bool terima) { return skiMatahari(p, n, terima, skiBayangAwan(p)); }
`;

function ganti(teks, cari, isi) {
  const hasil = teks.replace(cari, () => isi);
  if (hasil === teks) throw new Error(`bersama.js: potongan shader three berubah, pola tak ketemu: ${cari}`);
  return hasil;
}

const C = THREE.ShaderChunk;
C.ski_pars = PARS;
C.lights_pars_begin = `${PARS}\n${C.lights_pars_begin}`;
C.shadowmap_pars_fragment += PARS_BAYANG;
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vSkiLihat;\n#endif';
C.fog_vertex = '#ifdef USE_FOG\nvSkiLihat = mvPosition.xyz;\n#endif';
C.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vSkiLihat;\n${PARS}\n#endif`;
C.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = skiKabut(gl_FragColor.rgb, cameraPosition + skiKeDunia(vSkiLihat));\n#endif';

// Koordinat bayangan dihitung per piksel dari posisi dunia, jadi varying bawaan untuk lampu arah dibuang.
C.shadowmap_pars_vertex = ganti(C.shadowmap_pars_vertex, /varying vec4 vDirectionalShadowCoord\[ NUM_DIR_LIGHT_SHADOWS \];/, '');
C.shadowmap_vertex = ganti(C.shadowmap_vertex, /#if NUM_DIR_LIGHT_SHADOWS > 0\s+#pragma unroll_loop_start[\s\S]*?#pragma unroll_loop_end\s+#endif/, '');
C.shadowmap_pars_fragment = ganti(C.shadowmap_pars_fragment, /varying vec4 vDirectionalShadowCoord\[ NUM_DIR_LIGHT_SHADOWS \];/, '');

C.lights_fragment_begin = ganti(C.lights_fragment_begin, /#if \( NUM_DIR_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?#pragma unroll_loop_end\s+#endif/, /* glsl */`
vec3 skiPos = cameraPosition + skiKeDunia(geometryPosition);
vec3 skiNorm = skiKeDunia(geometryNormal);
vec2 skiM = skiMatahari(skiPos, skiNorm, receiveShadow);
#if defined( RE_Direct )
  directLight.direction = normalize((viewMatrix * vec4(skiArahMatahari, 0.0)).xyz);
  directLight.color = skiWarnaMatahari * skiM.x;
  directLight.visible = true;
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif`);
C.lights_fragment_begin = ganti(C.lights_fragment_begin, 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );',
  'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor ) + skiIradiansi(skiNorm, skiM.y);');
C.lights_fragment_begin = ganti(C.lights_fragment_begin, 'vec3 radiance = getIndirectLightRadiance( reflect( - geometryViewDir, radianceNormal ), radianceNormal, material.roughness );',
  `vec3 radiance = getIndirectLightRadiance( reflect( - geometryViewDir, radianceNormal ), radianceNormal, material.roughness )
    + skiPantulan(skiKeDunia(normalize(mix(reflect( - geometryViewDir, radianceNormal ), radianceNormal, pow4(material.roughness)))), material.roughness);`);
C.lights_fragment_begin = ganti(C.lights_fragment_begin, 'clearcoatRadiance += getIndirectLightRadiance( reflect( - geometryViewDir, geometryClearcoatNormal ), geometryClearcoatNormal, material.clearcoatRoughness );',
  'clearcoatRadiance += skiPantulan(skiKeDunia(reflect( - geometryViewDir, geometryClearcoatNormal )), material.clearcoatRoughness);');

// Material bawaan menyalin uniform dari ShaderLib saat dikompilasi; titipkan objek bersama di salinan itu.
const salin = THREE.UniformsUtils.clone;
THREE.UniformsUtils.clone = (sumber) => Object.assign(salin(sumber), uniformBersama);

// Oklusi kontak lembut di salju (langit tertutup badan): panggil tiap frame dengan kapsul dunia
// [ax, ay, az, jari, bx, by, bz], paling banyak 24, yang terpenting lebih dulu. Daftar kosong mematikannya.
export function aturKontak(daftar) {
  const { skiKontakA: A, skiKontakB: B, skiKontakG: G } = uniformBersama;
  const n = Math.min(daftar.length, A.value.length);
  let k = -1, x0, x1, z0, z1;
  for (let i = 0; i < n; i++) {
    const [ax, ay, az, r, bx, by, bz] = daftar[i];
    A.value[i].set(ax, ay, az, r);
    B.value[i].set(bx, by, bz, 0);
    // Kapsul satu orang berurutan; tiap orang satu lingkaran, jadi salju di antara orang-orang tidak menghitung apa pun.
    if (k < 0 || (k < G.value.length - 1 && Math.hypot(ax - x0, az - z0) > 3)) { k++; x0 = x1 = ax; z0 = z1 = az; }
    x0 = Math.min(x0, ax, bx); x1 = Math.max(x1, ax, bx);
    z0 = Math.min(z0, az, bz); z1 = Math.max(z1, az, bz);
    G.value[k].set((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + 1.9, i + 1);
  }
  for (k++; k < G.value.length; k++) G.value[k].set(0, 0, 0, 0);
}

// Untuk ShaderMaterial khusus. Fungsi GLSL tersedia lewat `#include <ski_pars>` (lihat kepala PARS);
// yang memakai skiMatahari() juga butuh lights: true, <lights_pars_begin>, dan <shadowmap_pars_fragment>.
export function sisipShader(shader) {
  Object.assign(shader.uniforms, uniformBersama);
  return shader;
}

// Kabut material bawaan aktif hanya bila scene.fog terisi; nilainya sendiri tidak dipakai.
export function pasangKabut(scene) {
  scene.fog = new THREE.Fog(0xffffff, 1, 2);
}

const kameraLintas = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const segitiga = new THREE.BufferGeometry();
segitiga.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

export function buatLintas(fragmen, uniforms = {}, opsi = {}) {
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; precision highp int; precision highp sampler2D;\n${fragmen}`,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    ...opsi,
  });
  const jala = new THREE.Mesh(segitiga, material);
  jala.frustumCulled = false;
  const adegan = new THREE.Scene();
  adegan.matrixWorldAutoUpdate = false;
  adegan.add(jala);
  return { material, uniforms: material.uniforms, adegan };
}

// Menjalankan kerja() dengan state renderer yang dipulihkan sesudahnya.
export function denganTarget(renderer, kerja) {
  const target = renderer.getRenderTarget();
  const sisi = renderer.getActiveCubeFace();
  const bersih = renderer.autoClear;
  renderer.autoClear = false;
  try {
    kerja();
  } finally {
    renderer.autoClear = bersih;
    renderer.setRenderTarget(target, sisi);
  }
}
export function gambarLintas(renderer, lintas, target) {
  renderer.setRenderTarget(target);
  renderer.render(lintas.adegan, kameraLintas);
}
export { kameraLintas };
// Menyusun shader lintasan di latar (KHR_parallel_shader_compile); gambar pertama sesudahnya tidak menahan utas utama.
export const susunLintas = (renderer, ...adegan) => Promise.all(adegan.map((a) => renderer.compileAsync(a, kameraLintas)));

// Derau berulang mulus: rg = gradien, b = tinggi 0..1 (rata-rata 0,5), a = bongkah acak.
// Isinya baru ada sesudah janji ini selesai; muatLangit menunggunya, jadi pemanggil tidak perlu.
let derau = null;
export const tungguDerau = () => derau;
export function buatDerau(renderer, ukuran) {
  derau = panggangDerau(renderer, ukuran);
  return derau;
}
async function panggangDerau(renderer, ukuran = 512) {
  const target = new THREE.WebGLRenderTarget(ukuran, ukuran, {
    type: THREE.HalfFloatType,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
    anisotropy: 4,
  });
  const lintas = buatLintas(/* glsl */`
    in vec2 vUv; out vec4 o;
    uvec2 acak2(uvec2 v) { v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }
    vec2 h2(ivec2 p, int n, int s) { p = ((p % n) + n) % n; return vec2(acak2(uvec2(p + ivec2(s * 131, s * 57 + 7)))) / 4294967295.0; }
    float gn(vec2 x, int n, int s) {
      ivec2 i = ivec2(floor(x)); vec2 f = fract(x), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      vec4 v;
      for (int k = 0; k < 4; k++) { ivec2 c = ivec2(k & 1, k >> 1); float a = h2(i + c, n, s).x * 6.2831853; v[k] = dot(vec2(cos(a), sin(a)), f - vec2(c)); }
      return mix(mix(v.x, v.y, u.x), mix(v.z, v.w, u.x), u.y);
    }
    float fbm(vec2 u) {
      float t = 0.0, a = 0.62; int n = 4;
      for (int k = 0; k < 7; k++) { t += a * gn(u * float(n), n, k); a *= 0.53; n *= 2; }
      return t;
    }
    // Gumpalan salju pecah: bongkah bersudut tumpul, sebagian sel kosong.
    float bongkah(vec2 u) {
      float t = 0.0, a = 1.0; int n = 14;
      for (int o_ = 0; o_ < 4; o_++) {
        vec2 x = u * float(n) + 0.35 * vec2(gn(u * float(n), n, 3), gn(u * float(n), n, 5)); ivec2 i = ivec2(floor(x));
        for (int k = 0; k < 9; k++) {
          ivec2 c = i + ivec2(k % 3 - 1, k / 3 - 1); vec2 r = h2(c, n, 11 + o_), q = h2(c, n, 31 + o_);
          if (q.x > 0.55) continue;
          vec2 d = vec2(c) + 0.15 + 0.7 * r - x; float s = q.y * 6.28; d = vec2(cos(s) * d.x + sin(s) * d.y, (cos(s) * d.y - sin(s) * d.x) * (1.0 + r.x * 0.8));
          float jari = 0.28 + 0.6 * q.x;
          t = max(t, a * (0.45 + q.x) * (1.0 - smoothstep(0.45, 1.0, pow(pow(abs(d.x), 3.0) + pow(abs(d.y), 3.0), 0.3333) / jari)));
        }
        a *= 0.62; n = n * 2 - 3;
      }
      return t;
    }
    void main() {
      float e = 1.0 / ${ukuran.toFixed(1)};
      o = vec4((fbm(vUv + vec2(e, 0)) - fbm(vUv - vec2(e, 0))) / (2.0 * e), (fbm(vUv + vec2(0, e)) - fbm(vUv - vec2(0, e))) / (2.0 * e), fbm(vUv) * 0.9 + 0.5, bongkah(vUv));
    }`);
  uniformBersama.skiDerau.value = target.texture;
  await susunLintas(renderer, lintas.adegan);
  denganTarget(renderer, () => gambarLintas(renderer, lintas, target));
  lintas.material.dispose();
  return target;
}
