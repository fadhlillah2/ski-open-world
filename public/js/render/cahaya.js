// Matahari: bayangan bertingkat untuk benda dekat, dan peta tinggi bayangan medan untuk bayangan gunung dan hutan jauh.
import * as THREE from 'three';
import { JUMLAH_TINGKAT, buatLintas, denganTarget, gambarLintas, susunLintas, uniformBersama } from './bersama.js';
import { LANGKAH, TINGGI_POHON } from '../dunia/tumbuhan.js';

const JARAK_PENGHALANG = 600;

// Sama dengan target buatan WebGLShadowMap untuk PCF, tetapi warnanya (tak pernah dibaca) hanya satu byte per texel.
function petaKedalaman(renderer, n) {
  const peta = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  peta.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType);
  peta.depthTexture.compareFunction = renderer.capabilities.reversedDepthBuffer ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
  peta.depthTexture.minFilter = peta.depthTexture.magFilter = THREE.LinearFilter;
  return peta;
}

// glsl: { kode, uniforms } dengan float medanTinggi(vec2) dan vec2 medanLereng(vec2).
export function buatCahaya({ renderer, scene, medan, glsl, mutu, sisiPeta = 4096 }) {
  const u = uniformBersama;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const tingkat = mutu.tingkatBayang; // [{ jari, maju, selang }]
  const lampu = tingkat.map((t, i) => {
    const l = new THREE.DirectionalLight(0xffffff, 1);
    l.castShadow = true;
    l.shadow.mapSize.setScalar(mutu.bayangan);
    Object.assign(l.shadow.camera, { left: -t.jari, right: t.jari, top: t.jari, bottom: -t.jari, near: 1, far: JARAK_PENGHALANG + 2 * t.jari });
    l.shadow.map = petaKedalaman(renderer, mutu.bayangan);
    // three memanggil ini hanya saat ia sendiri yang membuat petanya.
    l.shadow.camera.updateProjectionMatrix();
    l.shadow.bias = 0;
    l.shadow.autoUpdate = false;
    l.name = `matahari${i}`;
    scene.add(l, l.target);
    return l;
  });
  if (lampu.length !== JUMLAH_TINGKAT) throw new Error('cahaya.js: jumlah tingkat bayangan harus 3');
  u.skiMatBayang.value = lampu.map((l) => l.shadow.matrix);
  const texel = tingkat.map((t) => (2 * t.jari) / mutu.bayangan);
  u.skiBayangP.value.set(1 / mutu.bayangan, texel[0] * 1.6, texel[1] * 1.6, texel[2] * 1.8);

  const rentang = tingkat.map((t) => (renderer.capabilities.reversedDepthBuffer ? 1 : -1) / (JARAK_PENGHALANG + 2 * t.jari - 1));
  u.skiBayangZ.value.set(...rentang, 0);

  const kiri = new THREE.Vector3();
  const atas = new THREE.Vector3();
  const maju = new THREE.Vector3();
  const pusat = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const nol = new THREE.Vector3();
  const tegak = new THREE.Vector3(0, 1, 0);
  const terakhir = tingkat.map(() => 0);
  let bingkai = 0;
  let paksa = true;

  function taruhTingkat(i, kamera) {
    const { jari, maju: depan } = tingkat[i];
    kamera.getWorldDirection(maju);
    maju.y *= 0.5;
    pusat.copy(kamera.position).addScaledVector(maju, depan);
    basis.lookAt(u.skiArahMatahari.value, nol, tegak);
    kiri.setFromMatrixColumn(basis, 0);
    atas.setFromMatrixColumn(basis, 1);
    // Pusat dibulatkan ke texel supaya tepi bayangan tidak berenang.
    const t = texel[i];
    pusat.addScaledVector(kiri, Math.round(pusat.dot(kiri) / t) * t - pusat.dot(kiri));
    pusat.addScaledVector(atas, Math.round(pusat.dot(atas) / t) * t - pusat.dot(atas));
    const l = lampu[i];
    l.target.position.copy(pusat);
    l.position.copy(pusat).addScaledVector(u.skiArahMatahari.value, JARAK_PENGHALANG + jari * 0.5);
    l.updateMatrixWorld();
    l.target.updateMatrixWorld();
    l.shadow.needsUpdate = true;
  }

  // ---- Peta tinggi bayangan: S(p) = maks_t h(p + d t) - t tan(el); digandakan jaraknya tiap lintasan.
  const n = mutu.petaBayangMedan;
  const nd = mutu.petaBayangDekat;
  const sisiDekat = nd * 0.5;
  const opsi = {
    type: THREE.FloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false,
  };
  const target = (s) => new THREE.WebGLRenderTarget(s, s, opsi);
  const jauh = [target(n), target(n)];
  const dekat = [target(nd), target(nd)];
  const tajuk = new Float32Array(n * n);
  const pohon = medan.hutan?.data ?? [];
  for (let k = 0; k < pohon.length; k += LANGKAH) {
    const i = Math.floor((pohon[k] / sisiPeta + 0.5) * n);
    const j = Math.floor((pohon[k + 2] / sisiPeta + 0.5) * n);
    // Dipotong sedikit: ujung cemara runcing, bukan tembok selebar texel.
    if (i >= 0 && j >= 0 && i < n && j < n) tajuk[j * n + i] = Math.max(tajuk[j * n + i], 0.8 * TINGGI_POHON[pohon[k + 7]] * pohon[k + 3]);
  }
  const teksTajuk = new THREE.DataTexture(tajuk, n, n, THREE.RedFormat, THREE.FloatType);
  teksTajuk.minFilter = teksTajuk.magFilter = THREE.LinearFilter;
  teksTajuk.needsUpdate = true;
  teksTajuk.onUpdate = () => { teksTajuk.image.data = null; };

  const uDasar = { ...glsl.uniforms, uTajuk: { value: teksTajuk }, uKotak: { value: new THREE.Vector4() }, uLangkah: { value: new THREE.Vector3() }, uPakaiTajuk: { value: 1 }, uSisi: { value: sisiPeta } };
  const dasar = buatLintas(/* glsl */`
    ${glsl.kode}
    in vec2 vUv; out vec4 o;
    uniform sampler2D uTajuk; uniform vec4 uKotak; uniform vec3 uLangkah; uniform float uPakaiTajuk, uSisi;
    void main() {
      vec2 p = uKotak.xy + vUv * uKotak.zw + uLangkah.xy;
      float h = medanTinggi(clamp(p, vec2(-0.5 * uSisi), vec2(0.5 * uSisi)));
      float c = uPakaiTajuk > 0.5 ? texture(uTajuk, p / uSisi + 0.5).r : 0.0;
      float t = length(uLangkah.xy);
      o = vec4(vec2(h, h + c) - uLangkah.z, t, t);
    }`, uDasar);
  const sapu = buatLintas(/* glsl */`
    in vec2 vUv; out vec4 o;
    uniform sampler2D uS; uniform vec4 uGeser;
    void main() {
      vec4 a = texture(uS, vUv), b = texture(uS, vUv + uGeser.xy);
      b.xy -= uGeser.z;
      if (any(notEqual(clamp(vUv + uGeser.xy, 0.0, 1.0), vUv + uGeser.xy))) b.xy = vec2(-1e5);
      b.zw += uGeser.w;
      o = vec4(max(a.xy, b.xy), mix(a.zw, b.zw, vec2(greaterThan(b.xy, a.xy))));
    }`, { uS: { value: null }, uGeser: { value: new THREE.Vector4() } });

  const siap = susunLintas(renderer, dasar.adegan, sapu.adegan);

  // Mengisi peta; hasil di pasangan[0] sesudah pertukaran.
  function sapuBayang(pasangan, ukuran, x0, z0, sisi, tajukAktif) {
    const d = u.skiArahMatahari.value;
    const datar = Math.hypot(d.x, d.z);
    const tan = d.y / datar;
    const langkah = sisi / ukuran;
    dasar.uniforms.uKotak.value.set(x0, z0, sisi, sisi);
    dasar.uniforms.uLangkah.value.set((d.x / datar) * langkah, (d.z / datar) * langkah, langkah * tan);
    dasar.uniforms.uPakaiTajuk.value = tajukAktif ? 1 : 0;
    gambarLintas(renderer, dasar, pasangan[0]);
    for (let jarak = langkah; jarak < sisi * 0.75; jarak *= 2) {
      sapu.uniforms.uS.value = pasangan[0].texture;
      sapu.uniforms.uGeser.value.set(((d.x / datar) * jarak) / sisi, ((d.z / datar) * jarak) / sisi, jarak * tan, jarak);
      gambarLintas(renderer, sapu, pasangan[1]);
      pasangan.reverse();
    }
    sapu.uniforms.uS.value = null;
  }

  const kisi = 32;
  const pusatDekat = new THREE.Vector2(NaN, NaN);
  const arahPeta = new THREE.Vector3(); // arah matahari sapuan terakhir; nol = belum pernah
  function perbaruiPeta(kamera) {
    const arahBerubah = !arahPeta.equals(u.skiArahMatahari.value);
    const x = Math.round(kamera.position.x / kisi) * kisi;
    const z = Math.round(kamera.position.z / kisi) * kisi;
    if (!arahBerubah && x === pusatDekat.x && z === pusatDekat.y) return;
    pusatDekat.set(x, z);
    arahPeta.copy(u.skiArahMatahari.value);
    denganTarget(renderer, () => {
      if (arahBerubah) {
        sapuBayang(jauh, n, -sisiPeta / 2, -sisiPeta / 2, sisiPeta, true);
        jauh[1].dispose(); // 16 MB; dibuat lagi saat arah matahari berganti
        u.skiBayangMedan.value = jauh[0].texture;
        u.skiBayangMedanP.value.set(1 / sisiPeta, 0, 0, 1);
      }
      sapuBayang(dekat, nd, x - sisiDekat / 2, z - sisiDekat / 2, sisiDekat, false);
      u.skiBayangDekat.value = dekat[0].texture;
      u.skiBayangDekatP.value.set(1 / sisiDekat, x, z, 1);
    });
  }

  return {
    lampu,
    siap, // shader peta bayangan tersusun; tanpa ditunggu pun gambar tetap benar, hanya tersendat
    // Dipanggil saat arah matahari di uniformBersama.skiArahMatahari berganti, atau kamera melompat jauh.
    segarkan() { paksa = true; },
    perbarui(kamera) {
      perbaruiPeta(kamera);
      u.skiBayangZ.value.w = u.skiWarnaMatahari.value.g > 0.5 ? 0.45 / (2 * tingkat[1].jari) : 0; // 45 cm: penghalang sejauh 50 m; langit tertutup tak punya tepi bayangan
      let berat = false; // peta terluas menunggu satu bingkai bila peta tengah, yang tidak tiap bingkai, sedang digambar
      for (let i = 0; i < lampu.length; i++) {
        if (!paksa && (bingkai - terakhir[i] < tingkat[i].selang || berat)) continue;
        taruhTingkat(i, kamera);
        terakhir[i] = bingkai;
        berat = i === 1 && tingkat[1].selang > 1;
      }
      paksa = false;
      bingkai++;
    },
  };
}
