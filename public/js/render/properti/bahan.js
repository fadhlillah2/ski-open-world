// Bahan bersama semua properti: satu material padat berlapis (DataArrayTexture), kaca, papan bertulisan, dan jaring.
import * as THREE from 'three';
import { uniformBersama } from '../bersama.js';
import { muatKtx2 } from '../pohon.js';

// Urutan sama dengan alat/properti/tekstur.py. ubin = lebar satu ulangan dalam meter.
export const LAPIS = {
  cat: { i: 0, ubin: 2 }, baja: { i: 1, ubin: 0.9 }, papan: { i: 2, ubin: 1.8 }, balok: { i: 3, ubin: 0.8 }, batu: { i: 4, ubin: 1.9 },
  beton: { i: 5, ubin: 2.7 }, jok: { i: 6, ubin: 0.9 }, sirap: { i: 7, ubin: 2.6 }, bordes: { i: 8, ubin: 0.5 }, gelombang: { i: 9, ubin: 1.6 }, salju: { i: 10, ubin: 2 },
};

// Nilai per vertex memilih lapisan; bendera di komponen pertama: +32 = menyala saat gelap, +64 = warna dari instance, +128 = meredup di dalam balai gondola.
// Pada bahan NYALA, metal = terangnya dan kasar 2 = tirai di balik kaca.
export const NYALA = 32, WARNA_INSTANCE = 64, IKUT_BALAI = 128;

const uniformProperti = {
  uWarna: { value: null },
  uRinci: { value: null },
  uLampu: { value: 0 },
  uSalju: { value: 0.75 }, // banyaknya salju di sisi atas benda
  uBalai: { value: [new THREE.Vector4(0, 1e7, 0, 1), new THREE.Vector4(0, 1e7, 0, 1)] }, // balai gondola: x, z pusat, arah sumbu panjangnya
  uRuang: { value: Array.from({ length: 4 }, () => new THREE.Matrix4().makeTranslation(0, 1e7, 0)) }, // ruang beratap yang tak dimasuki salju turun (2 balai gondola, 2 rumah start): dunia ke kotak -1..1
  uRime: { value: new THREE.Vector4(1, 0, 0, 0) }, // xyz: arah datang angin, w: tebal salju tempel
};
export { uniformProperti };

// Di dalam balai gondola kabin meredup menurut jaraknya ke mulut balai: setengah lebar, setengah panjang (m), terang di tengah.
const BALAI = { x: 7.4, z: 15.8, gelap: 0.42 };

export async function muatTekstur(renderer, akar) {
  [uniformProperti.uWarna.value, uniformProperti.uRinci.value] = await Promise.all(['warna', 'rinci'].map(async (n) => {
    const t = await muatKtx2(renderer, new URL(`${n}.ktx2`, akar).href);
    return Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()) });
  }));
}

const ganti = (teks, cari, isi) => {
  if (!teks.includes(cari)) throw new Error(`properti/bahan.js: potongan shader tidak ada: ${cari}`);
  return teks.replace(cari, () => isi);
};

const VERTEX_PARS = /* glsl */`
attribute vec4 warna;
attribute vec4 bahan;
uniform vec4 uBalai[2];
varying vec4 vWarna;
varying vec4 vBahan;
varying vec2 vUbin;
varying vec3 vLokal;
`;
const VERTEX = /* glsl */`
vWarna = vec4(pow(warna.rgb, vec3(2.2)), warna.a);
vBahan = vec4(floor(bahan.x * 255.0 + 0.5), bahan.y, bahan.z * 2.0, bahan.w);
#ifdef USE_INSTANCING
  if (vBahan.x >= 127.5) {
    vec3 pB = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
    for (int i = 0; i < 2; i++) {
      vec2 q = pB.xz - uBalai[i].xy;
      float m = clamp((${(BALAI.z + 1).toFixed(2)} - abs(dot(q, uBalai[i].zw))) / 6.0, 0.0, 1.0) * clamp(${(BALAI.x + 0.6).toFixed(2)} - abs(dot(q, vec2(uBalai[i].w, -uBalai[i].z))), 0.0, 1.0);
      vWarna.a *= 1.0 - ${(1 - BALAI.gelap).toFixed(2)} * smoothstep(0.0, 1.0, m);
    }
  }
#endif
vBahan.x = mod(vBahan.x, 128.0);
#ifdef USE_INSTANCING_COLOR
  if (vBahan.x >= 63.5) vWarna.rgb = instanceColor.rgb;
#endif
vBahan.x = mod(vBahan.x, 64.0);
vUbin = uv;
vLokal = position;
`;
const FRAGMEN_PARS = /* glsl */`
uniform mediump sampler2DArray uWarna;
uniform mediump sampler2DArray uRinci;
uniform float uLampu;
uniform float uSalju;
uniform vec4 uRime;
uniform vec4 skiKontakA[24], skiKontakB[24], skiKontakG[4];
varying vec4 vWarna;
varying vec4 vBahan;
varying vec2 vUbin;
varying vec3 vLokal;
`;

export function buatBahanPadat() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, shadowSide: THREE.DoubleSide });
  m.name = 'properti-padat';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniformProperti);
    s.vertexShader = ganti(s.vertexShader, '#include <common>', `#include <common>\n${VERTEX_PARS}`);
    s.vertexShader = ganti(s.vertexShader, '#include <color_vertex>', VERTEX);
    let f = ganti(s.fragmentShader, '#include <common>', `#include <common>\n${FRAGMEN_PARS}`);
    f = ganti(f, '#include <map_fragment>', /* glsl */`
      float nyala = step(31.5, vBahan.x);
      vec3 petak = vec3(vUbin, mod(vBahan.x + 0.25, 32.0));
      vec4 serat = texture(uWarna, petak);
      vec3 rinci = texture(uRinci, petak).xyz;
      // Ragam besar di kerangka benda, jadi tidak berenang pada wahana yang bergerak.
      vec2 qLokal = vLokal.xz + vLokal.y * vec2(0.73, -0.41);
      vec4 ragam = texture(skiDerau, qLokal * 0.11);
      vec4 ragam2 = texture(skiDerau, qLokal * 0.9 + 0.37);
      diffuseColor.rgb = vWarna.rgb * serat.rgb * 2.5 * (0.78 + 0.44 * ragam.b);
      float ao = vWarna.a;`);
    f = ganti(f, '#include <color_fragment>', '');
    f = ganti(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rinci.z * vBahan.z + (ragam2.b - 0.5) * 0.25, 0.06, 1.0);');
    f = ganti(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = vBahan.y;');
    f = ganti(f, '#include <normal_fragment_maps>', /* glsl */`
      vec3 nAsli = skiKeDunia(normal);
      {
        vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
        vec2 s0 = dFdx(vUbin), s1 = dFdy(vUbin);
        vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
        vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
        float d = max(dot(T, T), dot(B, B));
        float sk = d == 0.0 ? 0.0 : inversesqrt(d);
        vec2 nx = (rinci.xy * 2.0 - 1.0);
        // T sudah menghadap u+; tanda faceDirection mengikuti getTangentFrame three.
        normal = normalize(normal + (T * nx.x + B * nx.y) * sk * faceDirection);
      }
      vec3 nDunia = skiKeDunia(normal);
      {
        // Salju di sisi atas menurut normal dunia, tepinya pecah oleh derau dan relief bahan.
        float hadap = nAsli.y * 0.8 + nDunia.y * 0.2;
        float tumpuk = smoothstep(0.52, 0.80, hadap + (ragam2.b - 0.5) * 0.7 + (ragam.b - 0.5) * 0.5 + (uSalju - 0.75) * 0.9);
        float tempel = uRime.w * smoothstep(0.35, 0.95, dot(nAsli, uRime.xyz) + (ragam2.b - 0.5) * 0.9 + (ragam2.a - 0.4) * 0.35);
        float w = vBahan.w * max(tumpuk, tempel);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.835, 0.88) * (0.93 + 0.14 * ragam2.b), w);
        roughnessFactor = mix(roughnessFactor, 0.9, w);
        metalnessFactor *= 1.0 - w;
        normal = normalize(mix(normal, normalize(vNormal) * faceDirection, w * 0.7));
      }`);
    f = ganti(f, '#include <emissivemap_fragment>', /* glsl */`
      // Jendela: ruang hangat di balik kaca, tidak rata terangnya.
      totalEmissiveRadiance += nyala * uLampu * vWarna.rgb * vBahan.y * 6.0 * (0.78 + 0.45 * ragam2.b);
      if (nyala > 0.5) { diffuseColor.rgb = vBahan.z > 1.5 ? vWarna.rgb * (0.30 + 0.25 * vWarna.a) : mix(vec3(0.02, 0.024, 0.028), vWarna.rgb * 0.10, 0.4); metalnessFactor = 0.0; roughnessFactor = 0.07; normal = normalize(vNormal + 0.10 * (ragam.rgb - 0.5)); }`);
    // Kaki orang di lantai beton: kapsul yang sama dengan bayangan kontak di salju (render/medan.js).
    f = ganti(f, '#include <aomap_fragment>', /* glsl */`
      if (abs(vBahan.x - 5.0) < 0.5 && nAsli.y > 0.9) {
        vec3 P = cameraPosition + skiKeDunia(-vViewPosition);
        for (int g = 0, i = 0; g < 4 && skiKontakG[g].w > 0.0; g++) {
          vec2 q = P.xz - skiKontakG[g].xy; int akhir = int(skiKontakG[g].w);
          if (dot(q, q) > skiKontakG[g].z * skiKontakG[g].z) { i = akhir; continue; }
          for (; i < akhir; i++) {
            vec3 a = skiKontakA[i].xyz, ab = skiKontakB[i].xyz - a, k = a + ab * clamp(dot(P - a, ab) / max(dot(ab, ab), 1e-5), 0.0, 1.0) - P;
            float r = skiKontakA[i].w, l = max(length(k), r);
            ao *= 1.0 - 0.8 * clamp(k.y / l * 0.8 + 0.2, 0.0, 1.0) * min(1.0, pow(r / l, 1.5)) * (1.0 - smoothstep(0.6, 1.8, l));
          }
        }
      }
      reflectedLight.indirectDiffuse *= ao; reflectedLight.directDiffuse *= mix(1.0, ao, 0.35); reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directSpecular *= ao; if (nyala > 0.5) reflectedLight.indirectSpecular *= 1.0 + 2.8 * pow(abs(dot(normal, normalize(vViewPosition))), 0.7);`);
    s.fragmentShader = f;
  };
  return m;
}

// Goresan: tiap petak menyimpan paling banyak satu garis pendek dengan arah, panjang, dan lengkung acak, atau satu lingkaran halus bekas lap.
const GORES = /* glsl */`
vec4 skiAcak4(vec2 p) { return fract(sin(vec4(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)), dot(p, vec2(73.7, 157.3)))) * 43758.5453); }
float skiGores(vec2 q, float skala, float benih, bool lingkar, float lebar) {
  q *= skala;
  vec2 petak = floor(q) + benih, g = fract(q) - 0.5;
  vec4 h = skiAcak4(petak), k = skiAcak4(petak + 57.0);
  if (k.w > 0.62) return 0.0;
  g -= (h.xy - 0.5) * 0.24;
  float w = lebar * skala, l = 0.0003 * skala, d, ujung;
  vec2 a = vec2(cos(h.z * 6.283), sin(h.z * 6.283));
  if (lingkar) { d = abs(length(g) - 0.14 - 0.2 * h.w); ujung = smoothstep(-0.1, 0.9, dot(normalize(g + 1e-4), a)) * 0.35; }
  else {
    g = vec2(dot(g, a), dot(g, vec2(-a.y, a.x)));
    float pj = 0.05 + 0.25 * h.w * h.w;
    d = abs(g.y - (k.x - 0.5) * 3.0 * g.x * g.x); ujung = (1.0 - smoothstep(pj * 0.3, pj, abs(g.x))) * (0.35 + 0.65 * k.y);
  }
  return (1.0 - smoothstep(l, l + w, d)) * min(1.0, 2.0 * l / w) * ujung;
}
`;

// Kaca: pantulan tetap penuh walau badannya tembus pandang (alfa pramultiplikasi), dengan debu dan goresan.
export function buatBahanKaca() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.05, metalness: 0, transparent: true, premultipliedAlpha: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false });
  m.name = 'properti-kaca';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniformProperti);
    s.vertexShader = ganti(s.vertexShader, '#include <common>', `#include <common>\n${VERTEX_PARS}`);
    s.vertexShader = ganti(s.vertexShader, '#include <color_vertex>', VERTEX);
    let f = ganti(s.fragmentShader, '#include <common>', `#include <common>\n${FRAGMEN_PARS}`);
    f = ganti(f, 'void main() {', `${GORES}\nvoid main() {`);
    f = ganti(f, '#include <map_fragment>', /* glsl */`
      vec2 qLokal = vLokal.xy * vec2(1.0, 1.0) + vLokal.z * vec2(0.9, 0.13);
      float kotor = texture(skiDerau, qLokal * vec2(0.31, 0.23)).b;
      float noda = smoothstep(0.35, 0.8, kotor) * 0.12;
      diffuseColor.rgb = mix(vWarna.rgb, vec3(0.62, 0.65, 0.68), clamp(noda * 2.2, 0.0, 1.0));
      diffuseColor.a = clamp(vWarna.a + noda, 0.0, 1.0);`);
    f = ganti(f, '#include <color_fragment>', '');
    f = ganti(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = 0.045 + noda * 0.9;');
    f = ganti(f, '#include <opaque_fragment>', /* glsl */`
      float pantul = clamp(0.04 + 0.96 * pow(max(0.0, 1.0 - abs(dot(normal, normalize(vViewPosition)))), 5.0), 0.0, 1.0);
      // Goresan hanya menangkap matahari yang menyapu kaca dari samping atau yang dilihat berlawanan arah.
      vec3 lihatD = normalize(skiKeDunia(-vViewPosition));
      float lebar = 0.5 * (fwidth(qLokal.x) + fwidth(qLokal.y)), sapu = skiM.x * ((1.0 - smoothstep(0.1, 0.6, abs(dot(skiKeDunia(normal), skiArahMatahari)))) * 0.06 + 0.2 * pow(max(dot(lihatD, skiArahMatahari), 0.0), 8.0));
      vec3 kilau = vec3(0.0);
      if (sapu > 0.003 && lebar < 0.005) kilau = min(1.0, skiGores(qLokal, 2.7, 0.0, false, lebar) + skiGores(qLokal * mat2(0.8, 0.6, -0.6, 0.8), 4.9, 13.0, false, lebar) + skiGores(qLokal * mat2(0.28, 0.96, -0.96, 0.28), 8.3, 29.0, false, lebar) + skiGores(qLokal + 0.37, 7.0, 41.0, true, lebar)) * sapu * skiWarnaMatahari;
      gl_FragColor = vec4(totalDiffuse * diffuseColor.a + totalSpecular * 1.6 + kilau, diffuseColor.a + (1.0 - diffuseColor.a) * pantul);`);
    // Kabut dihitung atas warna yang sudah dikalikan alfa.
    f = ganti(f, '#include <fog_fragment>', '#ifdef USE_FOG\n{ float a = max(gl_FragColor.a, 1e-3); gl_FragColor.rgb = skiKabut(gl_FragColor.rgb / a, cameraPosition + skiKeDunia(vSkiLihat)) * a; }\n#endif');
    s.fragmentShader = ganti(f, '#include <premultiplied_alpha_fragment>', '');
  };
  return m;
}

// Papan: muka datar dengan tulisan dari atlas kanvas.
export function buatBahanTulisan(peta) {
  const m = new THREE.MeshStandardMaterial({ map: peta, roughness: 0.42, metalness: 0 });
  m.name = 'properti-tulisan';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniformProperti);
    let f = ganti(s.fragmentShader, '#include <common>', '#include <common>\nuniform vec4 uRime;');
    f = ganti(f, '#include <color_fragment>', /* glsl */`
      float debu = texture(skiDerau, vMapUv * 3.0).b, bercak = texture(skiDerau, vMapUv * 11.0).b;
      diffuseColor.rgb *= 0.86 + 0.2 * debu;
      vec3 nD = skiKeDunia(normalize(vNormal));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.85, 0.9), smoothstep(0.55, 0.95, bercak + debu * 0.25) * clamp(0.03 + uRime.w * 0.5 * (0.4 + dot(nD, uRime.xyz)), 0.0, 0.8));`);
    s.fragmentShader = f;
  };
  return m;
}

// Jaring dan pita: alfa bercampur supaya anyaman jauh menjadi selubung tipis, bukan bintik.
export function buatBahanJaring(peta) {
  const m = new THREE.MeshStandardMaterial({ map: peta, vertexColors: true, roughness: 0.8, metalness: 0, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false });
  m.name = 'properti-jaring';
  // Mip jauh meratakan anyaman; pangkat ini hanya mengubah nilai tengah, jadi bentangan jauh tetap terbaca berwarna.
  m.onBeforeCompile = (s) => { s.fragmentShader = ganti(s.fragmentShader, '#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a = pow(diffuseColor.a, 0.6);');
    // Alfa vertex = kepekatan kain. Lipatan condong dan salju yang menempel di bagian bawah membuat bentangan jauh tak rata.
    s.fragmentShader = ganti(s.fragmentShader, '#include <color_fragment>', /* glsl */`#include <color_fragment>
      float lipat = texture(skiDerau, vec2(vMapUv.x * 0.09 + vMapUv.y * 0.05, vMapUv.y * 0.012)).b, gumpal = texture(skiDerau, vMapUv * 0.035).b;
      lipat = smoothstep(0.25, 0.75, lipat);
      diffuseColor.rgb *= 0.65 + 0.6 * lipat;
      float tempel = smoothstep(0.45, 0.8, gumpal + 0.3 - vMapUv.y * 0.3);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.9), tempel * 0.6);
      diffuseColor.a = min(diffuseColor.a * (0.45 + 1.1 * lipat) * (1.0 + 0.5 * tempel), 0.96);`);
    // Anyaman tipis sama terangnya dari kedua sisi: pembalikan normal muka belakang oleh three dibatalkan.
    s.fragmentShader = ganti(s.fragmentShader, '#include <normal_fragment_maps>', 'normal *= faceDirection;');
  };
  return m;
}

// Kabel dan tiang jauh: pita menghadap kamera, tebalnya tidak pernah kurang dari satu piksel; sisanya menjadi alfa.
// Tepinya dihaluskan di fragmen (pita dilebihkan 0,75 piksel): tanpa itu garis miring berundak seperti manik-manik.
// Pangkat 0,4 pada tutupan menahan kontrasnya: alfa tutupan murni dicampur sebelum pemetaan nada, jadi garis gelap di atas salju lenyap.
// Hanya di dekat: di video sungguhan kabel sejauh ratusan meter memang lenyap, dan yang tertinggal menggambar garis di atas punggung bukit.
const piksel = { value: 0.001 }; // ukuran satu piksel pada jarak 1 m
export { piksel };
export function buatBahanKabel(opsi = { color: 0x2c2e31, metalness: 0.7 }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, ...opsi, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  m.name = 'properti-kabel';
  m.onBeforeCompile = (s) => {
    s.uniforms.uPiksel = piksel;
    s.vertexShader = ganti(s.vertexShader, '#include <common>', '#include <common>\nattribute vec4 garis; uniform float uPiksel; varying vec3 vPita; varying float vTipis; varying float vPutar;');
    s.vertexShader = ganti(s.vertexShader, '#include <begin_vertex>', /* glsl */`
      #ifdef USE_INSTANCING
        vec3 tengah = (instanceMatrix * vec4(position, 1.0)).xyz, jurus = normalize(mat3(instanceMatrix) * normal);
      #else
        vec3 tengah = position, jurus = normalize(normal);
      #endif
      vec3 lihat = cameraPosition - tengah;
      float jarak = length(lihat);
      vec3 samping = normalize(cross(jurus, lihat / jarak));
      float satuPx = uPiksel * jarak, minimal = max(garis.y, 0.5 * satuPx), jari = minimal + 0.75 * satuPx;
      vTipis = pow(garis.y / minimal, mix(0.4, 1.0, smoothstep(150.0, 450.0, jarak))); vPita = vec3(garis.x * jari, minimal, satuPx); vPutar = garis.z;
      vec3 geser = samping * garis.x * jari;
      vec3 transformed = position;`);
    // Normal pita dihitung di fragmen seperti silinder.
    s.vertexShader = ganti(s.vertexShader, '#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(tengah + geser, 1.0); gl_Position = projectionMatrix * mvPosition;\nvNormal = normalize((viewMatrix * vec4(samping, 0.0)).xyz);');
    let f = ganti(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vPita; varying float vTipis; varying float vPutar; float vSisi;');
    f = ganti(f, '#include <color_fragment>', 'vSisi = clamp(vPita.x / vPita.y, -1.0, 1.0);\n#ifdef USE_COLOR\ndiffuseColor.rgb *= vColor.rgb;\n#endif\ndiffuseColor.a *= vTipis * clamp((vPita.y - abs(vPita.x)) / vPita.z + 0.5, 0.0, 1.0); diffuseColor.rgb *= 1.0 + 0.4 * (step(0.5, fract(vPutar * 9.0 + vSisi * 0.35)) - 0.5) * (1.0 - smoothstep(0.1, 0.35, fwidth(vPutar * 9.0)));');
    f = ganti(f, '#include <normal_fragment_maps>', 'normal = normalize(normalize(vNormal) * vSisi + normalize(vViewPosition) * sqrt(max(0.0, 1.0 - vSisi * vSisi)));');
    s.fragmentShader = f;
  };
  return m;
}

// Asap cerobong dan kabut mesin salju: gumpalan lembut menghadap kamera, diterangi langit dan matahari.
export function buatBahanAsap() {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniformBersama }, transparent: true, depthWrite: false, fog: false,
    vertexShader: /* glsl */`
      attribute vec4 pusat; attribute vec4 rupa; // pusat.xyz, jari-jari; alfa, putar, warna, -
      varying vec2 vU; varying vec4 vRupa; varying vec3 vDunia;
      void main() {
        vU = position.xy; vRupa = rupa;
        vec3 kanan = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), atas = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vDunia = pusat.xyz + (kanan * position.x + atas * position.y) * pusat.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(vDunia, 1.0);
      }`,
    fragmentShader: /* glsl */`
      #include <ski_pars>
      varying vec2 vU; varying vec4 vRupa; varying vec3 vDunia;
      void main() {
        float c = cos(vRupa.y), s = sin(vRupa.y);
        vec2 q = mat2(c, s, -s, c) * vU;
        float n = texture2D(skiDerau, q * 0.16 + vRupa.y).b * 0.65 + texture2D(skiDerau, q * 0.45 - vRupa.y).b * 0.35;
        float r = length(vU);
        float a = (1.0 - smoothstep(0.15, 1.0, r + (0.5 - n) * 0.9)) * vRupa.x * (1.0 - smoothstep(0.8, 1.0, r));
        vec3 warna = (skiIradiansiLangit(vec3(0.0, 1.0, 0.0)) * 0.32 + skiWarnaMatahari * (0.13 + 0.05 * dot(normalize(vec3(vU, 0.6)), normalize((viewMatrix * vec4(skiArahMatahari, 0.0)).xyz)))) * vRupa.z;
        gl_FragColor = vec4(skiKabut(warna, vDunia), a);
      }`,
  });
}
