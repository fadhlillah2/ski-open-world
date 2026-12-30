// Langit: panorama foto HDRI (Poly Haven, CC0) yang diputar mengikuti azimut matahari, kabut, dan peta lingkungan.
import * as THREE from 'three';
import { buatLintas, denganTarget, sisipShader, susunLintas, tungguDerau, uniformBersama } from './bersama.js';
import { muatKtx2 } from './pohon.js';

// Urutan grup: sesudah medan, benda, dan hutan (grup 0 dan 1).
const URUTAN = 2;
const AKAR = new URL('../../aset/langit/', import.meta.url);

// Galat muat apa pun menyebut nama berkasnya.
async function ambil(nama, baca) {
  try {
    return await baca(new URL(nama, AKAR).href);
  } catch (e) {
    throw new Error(`Aset langit ${nama} gagal dimuat (${e.message})`, { cause: e });
  }
}
const unduh = (nama, jenis) => ambil(nama, async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status);
  return r[jenis]();
});

// Tekstur KTX2: baris 0 = v 0.
async function muatPeta(renderer, nama, opsi) {
  const t = Object.assign(await ambil(`${nama}.ktx2`, (url) => muatKtx2(renderer, url)), { wrapS: THREE.RepeatWrapping, ...opsi });
  renderer.initTexture(t);
  return t;
}

const GLSL_LANGIT = /* glsl */`
#include <ski_pars>
uniform sampler2D uA, uB, uCakrawalaA, uCakrawalaB;
uniform vec4 uAzimut; // azimut matahari A, B; elevasi bawah gambar; K
uniform vec3 uGainA, uGainB, uTutup;
uniform vec2 uPucat; // tambahan terang di cakrawala (A, B)
uniform vec4 uNaik; // elevasi matahari di dunia dan di foto (A lalu B)
uniform vec3 uCampur; // x: B lawan A, y: selimut awan, z: cakram matahari
uniform vec4 uCakram; // arah matahari yang tampak
uniform vec4 uKaki; // warna langit pucat di cakrawala dan kuatnya
uniform float uKakiTinggi;
vec3 bacaLangit(sampler2D peta, sampler2D cakrawala, vec3 v, float az, vec3 gain, vec2 naik, float pucat) {
  // Azimut kompas: utara = -Z, timur = +X.
  float a = atan(v.x, -v.z) - az;
  float el = asin(clamp(v.y, -1.0, 1.0));
  // Foto diregangkan tegak supaya pijar mataharinya jatuh di elevasi matahari dunia.
  el = el < naik.x ? el * naik.y / naik.x : naik.y + (el - naik.x) * (1.57079633 - naik.y) / (1.57079633 - naik.x);
  vec2 uv = vec2(fract(0.5 + a * 0.15915494), (el - uAzimut.z) / (1.57079633 - uAzimut.z));
  vec3 e = textureLod(peta, vec2(uv.x, clamp(uv.y, 0.012, 0.998)), 0.0).rgb;
  e *= e;
  vec3 w = uAzimut.w * e / max(1.0 - e, 0.017);
  // Foto sumber punya pita kabut gelap di kaki langit; di pegunungan cerah kecerahan justru naik dan memucat ke cakrawala.
  float t = 1.0 - smoothstep(-0.01, 0.23, v.y);
  if (t > 0.0) {
    vec3 c = texture(cakrawala, vec2(uv.x, 0.5)).rgb;
    c = mix(c, vec3(0.94, 1.0, 1.07) * dot(c, vec3(0.25, 0.6, 0.15)), 0.35 * t) * (1.0 + pucat * t);
    w = mix(w, c, min(1.0, t * 1.25));
  }
  // Langit puncak di foto lebih gelap daripada yang direkam kamera aksi: hamburan diangkat merata, paling terasa jauh dari matahari.
  w += pucat * vec3(0.20, 0.30, 0.45) * (1.0 - 0.7 * t);
  // Hari cerah: biru jenuh di puncak, terang kebiruan di kaki langit; sekitar matahari tetap putih.
  float cerah = smoothstep(0.3, 0.7, pucat) * (1.0 - smoothstep(0.5, 0.95, dot(v, skiArahMatahari)));
  w *= mix(vec3(1.0), mix(vec3(0.72, 0.92, 1.12), vec3(1.30, 1.60, 1.72), 1.0 - smoothstep(0.0, 0.34, v.y)), cerah);
  return w * gain;
}
vec3 langitMurni(vec3 v) {
  vec3 w = uCampur.x < 1.0 ? bacaLangit(uA, uCakrawalaA, v, uAzimut.x, uGainA, uNaik.xy, uPucat.x) : vec3(0.0);
  if (uCampur.x > 0.0) w = mix(w, bacaLangit(uB, uCakrawalaB, v, uAzimut.y, uGainB, uNaik.zw, uPucat.y), uCampur.x);
  // Debu dan uap di udara: langit memucat ke cakrawala.
  w = mix(w, uKaki.rgb, uKaki.a * exp(-max(v.y, 0.0) / uKakiTinggi));
  return mix(w, uTutup * (0.8 + 0.4 * v.y), uCampur.y);
}
vec3 kabutLangit(vec3 w, vec3 v) {
  float L = min(20000.0, 450.0 / max(v.y, 0.001));
  float tau = skiKabutP.x * L;
  if (skiKabutP.y > 0.0) tau += skiKabutP.y * skiKedalamanLembah(cameraPosition.y, cameraPosition.y + v.y * 20000.0, 20000.0);
  float mu = max(dot(v, skiArahMatahari), 0.0);
  return mix(skiKabutWarna + skiWarnaMatahari * skiKabutQ.z * (0.25 + pow(mu, 8.0)), w, exp(-tau));
}
`;

function harmonik(kisi, W, H, azimut, gain, campur, tutup) {
  const sh = new Float64Array(27);
  for (let j = 0; j < H; j++) {
    const el = (1 - (j + 0.5) / H) * (Math.PI / 2);
    const dO = Math.cos(el) * (Math.PI / 2 / H) * ((2 * Math.PI) / W);
    for (let i = 0; i < W; i++) {
      const az = azimut + ((i + 0.5) / W - 0.5) * 2 * Math.PI;
      const x = Math.sin(az) * Math.cos(el);
      const y = Math.sin(el);
      const z = -Math.cos(az) * Math.cos(el);
      const Y = [0.282095, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z,
        0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)];
      for (let c = 0; c < 3; c++) {
        const L = kisi[(j * W + i) * 3 + c] * gain[c] * (1 - campur) + tutup[c] * (0.8 + 0.4 * y) * campur;
        for (let k = 0; k < 9; k++) sh[k * 3 + c] += L * Y[k] * dO;
      }
    }
  }
  return sh;
}

export async function muatLangit({ renderer, scene, mutu }) {
  const data = await unduh('langit.json', 'json');
  const tekstur = Object.fromEntries(await Promise.all(Object.keys(data.langit).map(async (id) =>
    [id, await muatPeta(renderer, id, { minFilter: THREE.LinearFilter })])));

  // Warna langit 7-22 derajat di atas cakrawala per azimut, dihaluskan mendatar.
  const cakrawala = Object.fromEntries(Object.entries(data.langit).map(([id, { kisi }]) => {
    const { kisiW: W, kisiH: H } = data;
    const isi = new Uint16Array(W * 4);
    for (let i = 0; i < W; i++) {
      for (let c = 0; c < 3; c++) {
        let jumlah = 0;
        for (let d = -3; d <= 3; d++) for (const j of [H - 2, H - 3]) jumlah += kisi[(j * W + ((i + d + W) % W)) * 3 + c] * (4 - Math.abs(d));
        isi[i * 4 + c] = THREE.DataUtils.toHalfFloat(jumlah / 32);
      }
      isi[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
    }
    const t = new THREE.DataTexture(isi, W, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    t.wrapS = THREE.RepeatWrapping;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return [id, t];
  }));

  const u = {
    uCakrawalaA: { value: cakrawala.pagi },
    uCakrawalaB: { value: cakrawala.pagi },
    uA: { value: tekstur.pagi },
    uB: { value: tekstur.pagi },
    uAzimut: { value: new THREE.Vector4(0, 0, THREE.MathUtils.degToRad(data.elBawah), data.k) },
    uGainA: { value: new THREE.Vector3(1, 1, 1) },
    uGainB: { value: new THREE.Vector3(1, 1, 1) },
    uPucat: { value: new THREE.Vector2() },
    uNaik: { value: new THREE.Vector4(1, 1, 1, 1) },
    uTutup: { value: new THREE.Vector3(1.4, 1.45, 1.55) },
    uCampur: { value: new THREE.Vector3() },
    uCakram: { value: new THREE.Vector4(0, 1, 0, 0) },
    uKaki: { value: new THREE.Vector4() },
    uKakiTinggi: { value: 1 },
  };

  const material = sisipShader(new THREE.ShaderMaterial({
    uniforms: { ...u },
    vertexShader: /* glsl */`
      varying vec3 vArah;
      void main() {
        vec4 l = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
        vArah = (vec4(l.xyz / l.w, 0.0) * viewMatrix).xyz;
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vArah;
      ${GLSL_LANGIT}
      void main() {
        vec3 v = normalize(vArah);
        vec3 w = langitMurni(v);
        float c = dot(v, uCakram.xyz);
        w += skiWarnaMatahari * uCampur.z * smoothstep(0.999955, 0.999985, c) * 220.0;
        gl_FragColor = vec4(kabutLangit(w, v), 1.0);
      }`,
    depthWrite: false,
    toneMapped: false,
  }));
  const jala = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  jala.frustumCulled = false;
  jala.renderOrder = 3; // paling akhir di antara yang buram: hanya piksel yang masih kosong
  jala.name = 'langit';
  const grupLangit = new THREE.Group().add(jala);
  grupLangit.renderOrder = URUTAN;
  scene.add(grupLangit);

  const kubus = new THREE.WebGLCubeRenderTarget(mutu.kubusLangit, {
    type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false,
  });
  uniformBersama.skiKubus.value = kubus.texture;
  const muka = buatLintas(/* glsl */`
    in vec2 vUv; out vec4 o;
    uniform mat4 viewMatrix; uniform vec3 cameraPosition; uniform int uMuka;
    ${GLSL_LANGIT}
    void main() {
      vec2 q = vUv * 2.0 - 1.0;
      vec3 v = uMuka == 0 ? vec3(1.0, -q.y, -q.x) : uMuka == 1 ? vec3(-1.0, -q.y, q.x) : uMuka == 2 ? vec3(q.x, 1.0, q.y)
        : uMuka == 3 ? vec3(q.x, -1.0, -q.y) : uMuka == 4 ? vec3(q.x, -q.y, 1.0) : vec3(-q.x, -q.y, -1.0);
      v = normalize(v);
      vec3 langit = kabutLangit(langitMurni(normalize(vec3(v.x, max(v.y, 0.005), v.z))), normalize(vec3(v.x, max(v.y, 0.005), v.z)));
      vec3 tanah = skiPantulSalju * 0.31831 * 0.8;
      o = vec4(min(mix(tanah, langit, smoothstep(-0.03, 0.05, v.y)), 60.0), 1.0);
    }`, { ...u, uMuka: { value: 0 } });
  sisipShader(muka.material);
  await Promise.all([tungguDerau(), susunLintas(renderer, muka.adegan)]);

  let yKubus = 0;
  const kakiB = new THREE.Vector4();
  const objek = {
    perluKubus: true,
    // a, b: { langit, azimut (rad), gain[3] }; t: 0 = a, 1 = b; tutup 0..1; iradiansi langit ikut diperbarui.
    atur(a, b, t, tutup, arahCakram, cakram) {
      u.uA.value = tekstur[a.langit];
      u.uB.value = tekstur[b.langit];
      u.uCakrawalaA.value = cakrawala[a.langit];
      u.uCakrawalaB.value = cakrawala[b.langit];
      u.uAzimut.value.x = a.azimut;
      u.uAzimut.value.y = b.azimut;
      u.uGainA.value.fromArray(a.gain);
      u.uGainB.value.fromArray(b.gain);
      // Foto berawan tak punya matahari; elevasinya apa adanya.
      const naik = (p) => [p.el, data.langit[p.langit].el ?? p.el].map(THREE.MathUtils.degToRad);
      u.uPucat.value.set(a.pucat, b.pucat);
      u.uNaik.value.set(...naik(a), ...naik(b));
      u.uCampur.value.set(t, tutup, cakram);
      u.uCakram.value.set(arahCakram.x, arahCakram.y, arahCakram.z, 0);
      u.uKaki.value.fromArray(a.kaki).lerp(kakiB.fromArray(b.kaki), t);
      u.uKakiTinggi.value = THREE.MathUtils.lerp(a.kakiTinggi, b.kakiTinggi, t);
      const tt = u.uTutup.value.toArray();
      const sa = (objek.sh ??= new Map());
      const ambil = (p) => {
        if (!sa.has(p)) sa.set(p, harmonik(data.langit[p.langit].kisi, data.kisiW, data.kisiH, p.azimut, p.gain, 0, tt));
        return sa.get(p);
      };
      const A = ambil(a);
      const B = ambil(b);
      const S = (objek.shTutup ??= harmonik(data.langit.pagi.kisi, data.kisiW, data.kisiH, 0, [0, 0, 0], 1, tt));
      const sh = uniformBersama.skiSH.value;
      for (let i = 0; i < 27; i++) sh[i] = (A[i] * (1 - t) + B[i] * t) * (1 - tutup) + S[i] * tutup;
      objek.perluKubus = true;
    },
    perbarui(kamera) {
      // Kabut di kubus dihitung dari tinggi kamera, jadi basi sesudah naik atau turun jauh.
      if (!objek.perluKubus && Math.abs(kamera.position.y - yKubus) < 40) return;
      objek.perluKubus = false;
      yKubus = kamera.position.y;
      denganTarget(renderer, () => {
        for (let i = 0; i < 6; i++) {
          muka.uniforms.uMuka.value = i;
          muka.material.uniformsNeedUpdate = true;
          // Mipmap dibuat three setiap kali target dilepas; cukup sekali di muka terakhir.
          kubus.texture.generateMipmaps = i === 5;
          renderer.setRenderTarget(kubus, i);
          renderer.render(muka.adegan, kamera);
        }
      });
    },
  };
  return objek;
}

// Panorama 2-60 km di luar petak medan: jala polar dari Copernicus GLO-30 + ESA WorldCover (dipanggang, lihat aset/SUMBER.md).
// panorama.bin: tinggi u16 (0,1 m), geser cincin i8, dan sel yang bisa terlihat dari dalam petak u8.
// Bit stensil piksel tanpa benda dekat; bit bawah milik pasca.js.
const KOSONG = 0x80;
const PANO = { sudut: 1536, cincin: 208, luar: 60000, dasar: -1619.76, setengah: 2048, sektor: 24, azPagi: 128, azSenja: 232 };

export async function muatPanorama({ renderer, scene, medan }) {
  const { sudut: A, cincin: N, luar, dasar, setengah, sektor } = PANO;
  const [isi, ...peta] = await Promise.all([
    unduh('panorama.bin', 'arrayBuffer'),
    ...['pano_normal', 'pano_bahan', 'pano_bayang'].map((nama) => muatPeta(renderer, nama, { anisotropy: 4 })),
  ]);
  const tinggi = new Uint16Array(isi, 0, A * N);
  const geser = new Int8Array(isi, A * N * 2, A * N);
  const sel = new Uint8Array(isi, A * N * 3, A * N);

  // Kolom terakhir mengulang kolom 0 supaya uv tidak melompat; cincin 0 = rok di bawah tepi medan.
  const L = N + 1;
  const pos = new Float32Array((A + 1) * L * 3);
  const uv = new Float32Array((A + 1) * L * 2);
  for (let i = 0; i <= A; i++) {
    const a = (i / A) * Math.PI * 2;
    const sx = Math.sin(a);
    const sz = -Math.cos(a);
    const Rs = setengah / Math.max(Math.abs(sx), Math.abs(sz));
    const lebar = Math.log(luar / Rs);
    const b = (i % A) * N;
    const tepi = medan.tinggi(sx * (Rs - 6), sz * (Rs - 6));
    // Sedikit di bawah bibir medan supaya sambungannya tertutup medan.
    const beda = tepi - 2.5 - (dasar + tinggi[b] * 0.1);
    for (let k = -1; k < N; k++) {
      const o = i * L + k + 1;
      const v = k < 0 ? 0 : (k + geser[b + k] / 254) / (N - 1);
      const r = k < 0 ? Rs * 0.96 : Rs * Math.exp(lebar * v);
      pos[o * 3] = sx * r;
      pos[o * 3 + 1] = k < 0 ? tepi - 40 : dasar + tinggi[b + k] * 0.1 + beda * Math.exp((Rs - r) / 400);
      pos[o * 3 + 2] = sz * r;
      uv[o * 2] = i / A;
      uv[o * 2 + 1] = v;
    }
  }
  const aPos = new THREE.BufferAttribute(pos, 3);
  const aUv = new THREE.BufferAttribute(uv, 2);
  // Salinan CPU dilepas begitu terunggah.
  function lepas() { this.array = null; }
  aPos.onUpload(lepas);
  aUv.onUpload(lepas);

  const material = sisipShader(new THREE.ShaderMaterial({
    uniforms: { uNormal: { value: peta[0] }, uBahan: { value: peta[1] }, uBayang: { value: peta[2] } },
    vertexShader: /* glsl */`
      varying vec3 vP; varying vec2 vU;
      void main() {
        vP = position; vU = uv;
        vec4 q = projectionMatrix * viewMatrix * vec4(position, 1.0);
        // Kedalaman sendiri (60 m - 90 km), hanya di piksel yang belum terisi dunia dekat.
        #ifdef USE_REVERSED_DEPTH_BUFFER
          q.z = 60.0 * (90000.0 - q.w) / 89940.0;
        #else
          q.z = (90060.0 * q.w - 10800000.0) / 89940.0;
        #endif
        gl_Position = q;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vP; varying vec2 vU;
      uniform sampler2D uNormal, uBahan, uBayang;
      #include <ski_pars>
      // Hutan jauh: cemara runcing dalam petak bersudut tetap dari tengah peta (azimut x tinggi/jarak), jadi ukurannya di layar
      // hampir sama di semua jarak dan cukup dihitung dari koordinat teksturnya. Baris bawah (lebih dekat) menutupi baris atas.
      // x: tertutup pohon 0..1, y: terang tajuk 0..1.
      vec2 tajuk(vec2 q, float tutup, float px, float sisi) {
        const vec2 SEL = vec2(1.0, 0.95); const float T = 2.9;
        float baris = floor(q.y / SEL.y), isi = 0.0, terang = 0.0;
        for (int k = 3; k >= 0; k--) {
          float j = baris - float(k);
          vec2 h0 = fract(sin(vec2(j * 12.9898, j * 78.233)) * 43758.5453);
          float x = q.x + h0.x * 7.0, i = floor(x);
          vec3 h = fract(sin(vec3(dot(vec2(mod(i, 4096.0), j), vec2(127.1, 311.7)), dot(vec2(mod(i, 4096.0), j), vec2(269.5, 183.3)), dot(vec2(mod(i, 4096.0), j), vec2(419.2, 371.9)))) * 43758.5453);
          if (h.x > tutup) continue;
          float t = (q.y - (j + h.y * 0.9) * SEL.y) / (T * (0.55 + 0.6 * h.z));
          float v = x - i - 0.5 - (h.z - 0.5) * 0.35, l = 0.52 * (1.0 - t) * (0.8 + 0.4 * h.y);
          float a = clamp((l - abs(v)) / px + 0.5, 0.0, 1.0) * step(0.0, t) * step(t, 1.0) * (1.0 - isi);
          terang += a * clamp(0.25 + 0.6 * t + 0.5 * h.z - 0.25 + sisi * v * 0.9, 0.0, 1.0);
          isi += a;
          if (isi > 0.98) break;
        }
        return vec2(isi, terang / max(isi, 1e-3));
      }
      // Derau dunia yang dibaca dari sumbu muka lereng, jadi tak tertarik di dinding curam.
      vec4 derauMuka(vec3 p, vec3 gx, vec3 gy, vec3 w) {
        vec4 o = vec4(0.0);
        if (w.x > 0.01) o += w.x * textureGrad(skiDerau, p.zy, gx.zy, gy.zy);
        if (w.y > 0.01) o += w.y * textureGrad(skiDerau, p.xz, gx.xz, gy.xz);
        if (w.z > 0.01) o += w.z * textureGrad(skiDerau, p.xy, gx.xy, gy.xy);
        return o;
      }
      void main() {
        vec3 n3 = texture(uNormal, vU).rgb, bahan = texture(uBahan, vU).rgb;
        vec2 bay = texture(uBayang, vU).rg;
        vec3 P = vP, V = cameraPosition - P;
        float jarak = length(V); V /= jarak;
        vec2 l = n3.xy * 2.0 - 1.0;
        vec4 d1 = texture(skiDerau, P.xz / 610.0), d2 = texture(skiDerau, (P.xz * mat2(0.8, 0.6, -0.6, 0.8)) / 137.0);
        float dekat = 1.0 - smoothstep(3000.0, 14000.0, jarak);
        // Rincian batu dan tajuk memakai koordinat bersudut tetap: azimut dan tinggi/jarak dari tengah peta, 0,0022 rad per satuan.
        vec2 q = vec2(vU.x * 2856.0, P.y / length(P.xz) / 0.0022);
        vec4 t1 = texture(skiDerau, q * vec2(0.021, 0.034)), t2 = texture(skiDerau, q.yx * vec2(0.052, 0.011) + 0.3);
        // Lereng dekat: alur sejajar di peta batu dibaurkan selebar 30-70 m, lalu tepinya dipecah derau dunia (t3: butir beberapa meter).
        float jari = length(P.xz), mulus = 1.0 - smoothstep(3500.0, 7000.0, jari), pecah = 1.0 - smoothstep(2300.0, 4200.0, jari), gb = bahan.g, kumpul = 1.0;
        // lk: bentuk besarnya saja; bintil kecil di normal diredam, punggungan dan alur besar ditajamkan.
        vec3 gx = dFdx(P), gy = dFdy(P); vec4 t3 = vec4(0.0, 0.0, 0.5, 0.0); vec2 lk = l;
        if (mulus > 0.0) {
          lk = textureLod(uNormal, vU, 4.0).xy * 2.0 - 1.0;
          kumpul = mix(1.0, smoothstep(0.05, 0.30, textureLod(uBahan, vU, 5.0 - log2(jari / 2048.0)).g), mulus); // batu lepas selebar satu dua texel jadi bintik; yang berkumpul jadi tebing
        }
        if (pecah > 0.0) gb = mix(gb, textureLod(uBahan, vU, 4.0 - log2(jari / 2048.0)).g, 0.9 * pecah);
        gb *= kumpul;
        if (pecah > 0.0 && gb > 0.02) {
          vec3 w = pow(abs(vec3(lk.x, sqrt(max(1.0 - dot(lk, lk), 0.02)), lk.y)), vec3(4.0)); w -= min(w.x, min(w.y, w.z)); w /= w.x + w.y + w.z + 1e-5;
          const vec3 K1 = vec3(1.0 / 170.0), K2 = vec3(1.0 / 420.0, 1.0 / 150.0, 1.0 / 420.0), K3 = vec3(1.0 / 31.0);
          t1 = mix(t1, derauMuka(P * K1, gx * K1, gy * K1, w), pecah);
          t2 = mix(t2, derauMuka(P * K2 + 0.3, gx * K2, gy * K2, w), pecah);
          t3 = mix(t3, derauMuka(P * K3, gx * K3, gy * K3, w), pecah);
        }
        float tb = gb + (1.0 + 0.4 * pecah) * ((t1.b - 0.5) * 1.5 + (t2.b - 0.5) * 1.1 + (t3.b - 0.5) * 0.6) * min(1.0, 5.0 * gb * (1.2 - gb));
        tb = smoothstep(0.38, 0.56, tb) * (1.0 - 0.75 * smoothstep(0.56, 0.66, t2.b + (t3.b - 0.5) * 0.72));
        l = mix(l, lk * 1.25, 0.6 * mulus * (1.0 - tb));
        vec3 N = normalize(vec3(l.x, sqrt(max(1.0 - dot(l, l), 0.02)), l.y));
        vec2 mendatar = normalize(vec2(-P.z, P.x));
        N.xz += tb * (mendatar * (t1.r * 0.055 + t3.r * 0.08) + l * (t1.g * 0.03 + t3.g * 0.05));
        // Di lereng dekat bentuknya sudah dari normal; derau di atasnya hanya jadi bercak.
        N = normalize(N + vec3(d1.r + d2.r * dekat, 0.0, d1.g + d2.g * dekat) * 0.045 * (1.0 - mulus));
        vec3 S = skiArahMatahari;
        // Bayangan terpanggang untuk dua arah matahari; saat mendung mataharinya lemah dan merata.
        vec2 arah = S.xz / max(length(S.xz), 1e-3);
        vec2 sesuai = smoothstep(0.90, 0.99, vec2(dot(arah, vec2(${Math.sin(PANO.azPagi * Math.PI / 180)}, ${-Math.cos(PANO.azPagi * Math.PI / 180)})), dot(arah, vec2(${Math.sin(PANO.azSenja * Math.PI / 180)}, ${-Math.cos(PANO.azSenja * Math.PI / 180)}))));
        float M = mix(mix(1.0, bay.x, sesuai.x), bay.y, sesuai.y) * skiBayangAwan(P);
        float buka = n3.z;
        float nl = dot(N, S);
        vec3 selimut = vec3(0.035, 0.05, 0.085);
        vec3 difus = max((nl + selimut) / (1.0 + selimut), 0.0);
        vec3 E = skiWarnaMatahari * M;
        vec3 langit = skiIradiansi(N, M) * buka + skiPantulSalju * (1.0 - buka) * 0.7 * mix(0.3, 1.0, M);
        // Dataran rendah: salju tipis di atas rumput cokelat, makin rendah makin gundul.
        float gundul = (1.0 - smoothstep(-1000.0, -620.0, P.y + (d1.b - 0.5) * 420.0 + (d2.b - 0.5) * 160.0)) * (1.0 - skiSaljuBaru);
        vec3 al = mix(vec3(0.86, 0.88, 0.90), vec3(0.17, 0.155, 0.085), gundul * 0.85);
        float kota = smoothstep(0.1, 0.4, bahan.b) * (1.0 - smoothstep(0.7, 0.95, bahan.b));
        al = mix(al, vec3(0.34, 0.33, 0.33) * (0.5 + d2.b), kota * 0.7);
        vec3 batu = mix(vec3(0.13, 0.122, 0.115), vec3(0.31, 0.285, 0.255), t1.a * 0.5 + t2.b * 0.5) * (0.2 + 1.6 * t3.b);
        al = mix(al, batu, tb * 0.93);
        // Kanal r = tutupan hutan; pohonnya digambar di sini.
        // Tepinya dilebarkan lewat mip kasar dan kerapatannya beragam, jadi hutan mengurai jadi pohon satu-satu.
        float tutup = 0.5 * (bahan.r + texture(uBahan, vU, 4.0).r) * (0.75 + 0.5 * smoothstep(0.32, 0.68, d1.b * 0.5 + d2.b * 0.5)), hutan = 0.0, puncak = 0.5;
        tutup = smoothstep(0.10, 0.72, tutup); // hutannya sendiri rapat; hanya tepinya yang jarang
        // 0,0022 rad per kolom; kolom membungkus di azimut 0. fwidth tak terdefinisi di dalam cabang per piksel.
        float px = max(fwidth(vU.x) * 2856.0, 0.15), rinci = 1.0 - smoothstep(0.9, 1.8, px);
        if (tutup > 0.02) {
          vec2 qt = q + vec2(d2.b, d1.b + d2.b) * 5.0;
          vec2 tj = tajuk(qt, min(1.0, tutup * 1.1), px, dot(mendatar, S.xz) * M);
          hutan = mix(min(1.0, tutup * 1.6) * 0.92, tj.x, rinci); puncak = mix(0.35 + 0.5 * t2.b, tj.y, rinci);
        }
        vec3 pohon = mix(vec3(0.010, 0.014, 0.010), vec3(0.085, 0.092, 0.066), puncak * puncak) * (0.75 + 0.5 * d2.b) + (0.012 + 0.26 * puncak * puncak) * (0.5 * smoothstep(0.35, 0.65, d1.b * 0.6 + d2.b * 0.4) + 0.22 + 1.2 * skiSaljuBaru);
        // Salju di sela pohon teduh oleh tajuk sekitarnya.
        al = mix(al * (1.0 - 0.58 * min(1.0, tutup)), pohon, hutan);
        difus = mix(difus, vec3((0.15 + 0.65 * puncak) * (0.35 + 0.65 * max(nl, 0.0))), hutan);
        vec3 c = al * 0.31830989 * (E * difus + langit * mix(1.0, 0.45 + 1.5 * puncak, hutan));
        float air = smoothstep(0.8, 0.97, bahan.b);
        if (air > 0.0) c = mix(c, vec3(0.004, 0.009, 0.014) + skiPantulan(reflect(-V, vec3(0.0, 1.0, 0.0)), 0.15) * (0.02 + 0.98 * pow(1.0 - max(V.y, 0.0), 5.0)), air);
        c = skiKabut(c, P);
        // Uap di luar petak medan, dihitung dari tepi petak supaya sambungannya tak berubah warna: gunung jauh memudar, lereng dekat tidak.
        float luar = jarak * max(0.0, 1.0 - ${PANO.setengah.toFixed(1)} / max(abs(P.x), abs(P.z)));
        c = mix(textureLod(skiKubus, normalize(vec3(-V.x, 0.07 + max(-V.y, 0.0) * 0.5, -V.z)), 3.0).rgb, c, exp(-skiUdara.w * luar));
        gl_FragColor = vec4(c, 1.0);
      }`,
    toneMapped: false,
    stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: KOSONG, stencilFuncMask: KOSONG, stencilWriteMask: 0,
  }));

  const grup = new THREE.Group();
  grup.name = 'panorama';
  grup.renderOrder = URUTAN;
  // Dunia dekat digambar lebih dulu. Piksel yang masih kosong ditandai di stensil, panorama mengisinya dengan
  // kedalamannya sendiri, langit mengisi sisanya, lalu kedalaman piksel itu dikembalikan ke tak hingga.
  const bidang = (urutan, opsi) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
      colorWrite: false, stencilWrite: true, stencilRef: KOSONG, ...opsi,
    }));
    m.frustumCulled = false;
    m.renderOrder = urutan;
    grup.add(m);
  };
  const sektorJala = [];
  bidang(1, { depthWrite: false, stencilWriteMask: KOSONG, stencilZPass: THREE.ReplaceStencilOp });
  bidang(4, { depthFunc: THREE.AlwaysDepth, stencilFunc: THREE.EqualStencilFunc, stencilFuncMask: KOSONG, stencilWriteMask: 0 });
  const per = A / sektor;
  for (let q = 0; q < sektor; q++) {
    const idx = [];
    const kotak = new THREE.Box3();
    const p = new THREE.Vector3();
    for (let i = q * per; i < (q + 1) * per; i++) {
      for (let k = -1; k < N - 1; k++) {
        if (k >= 0 && !sel[i * N + k]) continue;
        const a = i * L + k + 1;
        const b = a + L;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
        kotak.expandByPoint(p.fromArray(pos, a * 3)).expandByPoint(p.fromArray(pos, (b + 1) * 3));
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', aPos);
    geo.setAttribute('uv', aUv);
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1).onUpload(lepas));
    geo.boundingBox = kotak;
    geo.boundingSphere = kotak.getBoundingSphere(new THREE.Sphere());
    const jala = new THREE.Mesh(geo, material);
    jala.renderOrder = 2;
    jala.matrixAutoUpdate = false;
    // Bidang jauh kamera hanya sejauh petak; panorama memakai bidang samping saja.
    jala.frustumCulled = false;
    grup.add(jala);
    sektorJala.push(jala);
  }
  scene.add(grup);

  const proyeksi = new THREE.Matrix4();
  const mat = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  return {
    perbarui(kamera) {
      // Tak perlu digambar bila kabut sudah menelan titik terdekatnya, yaitu di tepi petak.
      const { x, z } = kamera.position;
      grup.visible = uniformBersama.skiKabutP.value.x * (setengah - Math.max(Math.abs(x), Math.abs(z))) < 4;
      if (!grup.visible) return;
      proyeksi.makePerspective(...sisi(kamera), 1, 90000);
      frustum.setFromProjectionMatrix(mat.multiplyMatrices(proyeksi, kamera.matrixWorldInverse));
      for (const j of sektorJala) j.visible = frustum.intersectsBox(j.geometry.boundingBox);
    },
  };
}
function sisi(kamera) {
  const t = Math.tan(THREE.MathUtils.degToRad(kamera.getEffectiveFOV()) / 2) * 1.05;
  return [-t * kamera.aspect, t * kamera.aspect, t, -t];
}
