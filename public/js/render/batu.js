// Batu dan tonjolan tebing berinstance: tiga LOD dan bongkah kasar untuk batu lepas di kejauhan, tekstur triplanar, salju menempel di muka yang menghadap atas.
import * as THREE from 'three';
import { LANGKAH } from '../dunia/tumbuhan.js';
import { uniformBersama } from './bersama.js';
import { ganti, muatKtx2 } from './pohon.js';

const VERT_AWAL = /* glsl */`
attribute vec4 iPos;
attribute vec4 iPutar;
attribute float aTeduh;
uniform vec3 uKamera;
uniform vec4 uRentang;
varying vec3 vLokal;
varying vec3 vNl;
varying vec3 vNd;
varying vec3 vSifat;
varying vec2 vPudar;
vec3 putarQ(vec3 v, vec4 q) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;
const VERT = /* glsl */`
vec3 transformed = putarQ(position * iPos.w, iPutar) + iPos.xyz;
{
  float jarak = distance(iPos.xyz, uKamera) / iPos.w;
  vPudar = clamp(vec2((jarak - uRentang.x) / (uRentang.y - uRentang.x), (jarak - uRentang.z) / (uRentang.w - uRentang.z)), 0.0, 1.0);
}
`;
const FRAG_AWAL = /* glsl */`
uniform sampler2D uBatu;
uniform sampler2D uBatuData;
uniform float uSalju;
uniform float uBingkai;
uniform vec3 uWarnaSalju;
varying vec3 vLokal;
varying vec3 vNl;
varying vec3 vNd;
varying vec3 vSifat;
varying vec2 vPudar;
float gTeduh = 1.0;
vec3 gNormal;
void pudar() {
  vec2 p = gl_FragCoord.xy + 5.588238 * uBingkai;
  float d = fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  if (d < vPudar.y || d >= vPudar.x) discard;
}
`;
const FRAG_WARNA = /* glsl */`
{
  pudar();
  vec3 n = normalize(vNl), warna = vec3(0.0), geser = vec3(0.0); float tinggi = 0.0, celah = 0.0;
#ifdef KASAR
  // di kejauhan teksturnya tinggal rata-ratanya
  vec4 d = textureLod(uBatuData, vec2(0.5), 12.0); warna = textureLod(uBatu, vec2(0.5), 12.0).rgb; tinggi = d.z; celah = d.w;
#else
  // dua proyeksi terkuat saja: cukup untuk batu dan lebih murah daripada tiga
  vec3 a = abs(n);
  vec3 w = pow(a, vec3(6.0));
  w -= min(w.x, min(w.y, w.z)); w /= w.x + w.y + w.z + 1e-5;
  vec3 q = vLokal * 0.27 + vSifat.yzy * 7.0, gx = dFdx(q), gy = dFdy(q); // turunan di luar cabang
  if (w.x > 0.01) { vec2 u = q.zy; vec4 d = textureGrad(uBatuData, u, gx.zy, gy.zy); warna += w.x * textureGrad(uBatu, u, gx.zy, gy.zy).rgb; geser += w.x * vec3(0.0, -(d.y * 2.0 - 1.0), d.x * 2.0 - 1.0); tinggi += w.x * d.z; celah += w.x * d.w; }
  if (w.y > 0.01) { vec2 u = q.xz; vec4 d = textureGrad(uBatuData, u, gx.xz, gy.xz); warna += w.y * textureGrad(uBatu, u, gx.xz, gy.xz).rgb; geser += w.y * vec3(d.x * 2.0 - 1.0, 0.0, -(d.y * 2.0 - 1.0)); tinggi += w.y * d.z; celah += w.y * d.w; }
  if (w.z > 0.01) { vec2 u = q.xy; vec4 d = textureGrad(uBatuData, u, gx.xy, gy.xy); warna += w.z * textureGrad(uBatu, u, gx.xy, gy.xy).rgb; geser += w.z * vec3(d.x * 2.0 - 1.0, -(d.y * 2.0 - 1.0), 0.0); tinggi += w.z * d.z; celah += w.z * d.w; }
#endif
  vec3 nd = normalize(vNd);
  // geser normal dihitung di ruang batu lalu cukup didekati dengan beda arah terhadap normal jala
  vec3 nr = normalize(nd + (geser - n * dot(geser, n)) * 1.1);
  float dasar = nd.y * 0.72 + nr.y * 0.28;
  float ambang = mix(0.93, 0.34, clamp(uSalju, 0.0, 1.0));
  float salju = smoothstep(ambang - 0.05, ambang + 0.05, dasar + (tinggi - 0.5) * 0.34 + (vSifat.x - 0.6) * 0.18);
  salju *= smoothstep(0.004, 0.05, uSalju);
  gTeduh = vSifat.x * mix(celah, 1.0, salju * 0.8);
  diffuseColor.rgb = mix(warna * mix(0.75, 1.1, vSifat.z), uWarnaSalju, salju);
  gNormal = normalize(mix(nr, normalize(nd + geser * 0.12), salju));
}
`;

export async function muatAsetBatu(renderer) {
  const akar = new URL('../../aset/', import.meta.url).href;
  const ambil = async (n) => {
    const r = await fetch(akar + n);
    if (!r.ok) throw new Error(`${akar + n}: ${r.status}`);
    return r;
  };
  const [meta, bin, warna, data] = await Promise.all([
    ambil('batu/batu.json').then((r) => r.json()), ambil('batu/batu.bin').then((r) => r.arrayBuffer()),
    muatKtx2(renderer, `${akar}tekstur/batu_tebing_warna.ktx2`), muatKtx2(renderer, `${akar}tekstur/batu_tebing_data.ktx2`),
  ]);
  for (const t of [warna, data]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    t.needsUpdate = true;
  }
  return { meta, bin, warna, data };
}

// Bongkah kasar 12 titik untuk kejauhan: ikosahedron, tiap titiknya ditarik ke titik terluar jala asal di arah itu.
function bongkahKasar(g) {
  const p = g.getAttribute('position'), teduh = g.getAttribute('aTeduh'), ikosahedron = new THREE.IcosahedronGeometry(1), arah = ikosahedron.getAttribute('position'), titik = new Map(), letak = [], gelap = [], idx = [], v = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < arah.count; i++) {
    const k = d.fromBufferAttribute(arah, i).toArray().map((x) => Math.round(x * 100)).join();
    if (!titik.has(k)) {
      let jauh = -Infinity, pilih = 0;
      for (let j = 0; j < p.count; j++) { const q = v.fromBufferAttribute(p, j).dot(d); if (q > jauh) { jauh = q; pilih = j; } }
      titik.set(k, letak.length / 3);
      letak.push(p.getX(pilih), p.getY(pilih), p.getZ(pilih)); gelap.push(teduh.getX(pilih));
    }
    idx.push(titik.get(k));
  }
  ikosahedron.dispose();
  const h = new THREE.InstancedBufferGeometry();
  h.setAttribute('position', new THREE.Float32BufferAttribute(letak, 3));
  h.setAttribute('aTeduh', new THREE.Float32BufferAttribute(gelap, 1));
  h.setIndex(idx);
  h.computeVertexNormals();
  return h;
}

/** Batu yang digambar: medan.batuan dari dunia/tumbuhan.js, { data: x, y, z, skala, kuaternion per batu; jenis }. */
export async function buatBatu({ renderer, scene, medan, mutu = 'tinggi', aset, sisipShader }) {
  aset ??= await muatAsetBatu(renderer);
  const kali = { rendah: 0.55, sedang: 0.8, tinggi: 1 }[mutu] ?? 1;
  const { data, jenis } = medan.batuan, n = jenis.length;

  const seragam = {
    uKamera: { value: new THREE.Vector3() }, uSalju: { value: 0.55 }, uWarnaSalju: { value: new THREE.Color(0.86, 0.89, 0.93) },
    uBingkai: { value: 0 }, uBatu: { value: aset.warna }, uBatuData: { value: aset.data },
  };
  function pasang(bahan, rentang, bayang) {
    bahan.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, seragam, { uRentang: { value: rentang } });
      s.vertexShader = ganti(s.vertexShader, '#include <common>', `#include <common>\n${VERT_AWAL}`);
      if (bayang) s.vertexShader = ganti(s.vertexShader, '#include <begin_vertex>', VERT);
      else {
        s.vertexShader = ganti(s.vertexShader, '#include <beginnormal_vertex>', `${VERT}
          vLokal = position * iPos.w; vNl = normal; vNd = putarQ(normal, iPutar);
          vSifat = vec3(aTeduh, fract(iPos.x * 0.37), fract(iPos.z * 0.53));
          vec3 objectNormal = vNd;`);
        s.vertexShader = ganti(s.vertexShader, '#include <begin_vertex>', '');
        s.fragmentShader = ganti(s.fragmentShader, '#include <common>', `#include <common>\n${FRAG_AWAL}`);
        s.fragmentShader = ganti(s.fragmentShader, '#include <map_fragment>', FRAG_WARNA);
        s.fragmentShader = ganti(s.fragmentShader, '#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(gNormal, 0.0)).xyz);\nvec3 nonPerturbedNormal = normal;');
        s.fragmentShader = ganti(s.fragmentShader, '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gTeduh;\nreflectedLight.directDiffuse *= 0.4 + 0.6 * smoothstep(0.1, 0.6, gTeduh);');
      }
      sisipShader?.(s, bahan);
    };
    bahan.customProgramCacheKey = () => `batu-${bayang ? 'b' : 'w'}`;
    return bahan;
  }

  const grup = new THREE.Group();
  grup.name = 'batu';
  // jarak LOD dibagi skala di shader, jadi batas CPU memakai jarak yang sama
  const batas = aset.meta.varian.map((v) => (v.tebing ? [11, 34, 1200] : [11, 34, 80, 480]).map((x) => v.bola * x * kali));
  const daftar = aset.meta.varian.map((v, j) => {
    const milik = jenis.reduce((s, x) => s + (x === j), 0);
    let asal;
    return batas[j].map((_, l) => {
      const kasar = l === 3, g = kasar ? bongkahKasar(asal) : new THREE.InstancedBufferGeometry();
      if (!kasar) {
        const { verteks: [av, nv], indeks: [ai, ni] } = v.lod[l];
        const f = new THREE.InterleavedBuffer(new Float32Array(aset.bin, av, nv * 4), 4);
        const b = new THREE.InterleavedBuffer(new Int8Array(aset.bin, av, nv * 16), 16);
        g.setAttribute('position', new THREE.InterleavedBufferAttribute(f, 3, 0));
        g.setAttribute('normal', new THREE.InterleavedBufferAttribute(b, 3, 12, true));
        g.setAttribute('aTeduh', new THREE.InterleavedBufferAttribute(b, 1, 15, true));
        g.setIndex(new THREE.BufferAttribute(new Uint16Array(aset.bin, ai, ni), 1));
        asal = g;
      }
      const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(Math.max(1, milik) * LANGKAH), LANGKAH).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buf, 4, 0));
      g.setAttribute('iPutar', new THREE.InterleavedBufferAttribute(buf, 4, 4));
      g.instanceCount = 0;
      const awal = batas[j][l - 1], akhir = batas[j][l], habis = l === batas[j].length - 1;
      const r = [...(l ? [awal * 0.9, awal * 1.1] : [-2, -1]), ...(habis ? [akhir * 0.8, akhir] : [akhir * 0.9, akhir * 1.1])];
      const o = new THREE.Mesh(g, pasang(new THREE.MeshLambertMaterial({ side: v.tebing ? THREE.DoubleSide : THREE.FrontSide }), new THREE.Vector4(...r), false));
      if (kasar) o.material.defines = { KASAR: 1 };
      o.name = `batu-${v.nama}-lod${l}`;
      o.frustumCulled = false;
      o.matrixAutoUpdate = false;
      o.receiveShadow = true;
      o.castShadow = !kasar;
      o.customDepthMaterial = pasang(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), new THREE.Vector4(-2, -1, 1e8, 2e8), true);
      grup.add(o);
      return { o, buf, r, n: 0 };
    });
  });
  scene.add(grup);

  const frustum = new THREE.Frustum(), matriks = new THREE.Matrix4(), bola = new THREE.Sphere();
  const dekat = new Uint32Array(n); // calon dalam jangkauan, disusun ulang bila kamera pindah jauh atau menoleh
  const posSusun = new THREE.Vector3(Infinity, 0, 0), arah = new THREE.Vector3(), arahSusun = new THREE.Vector3();
  let sudutSusun = 0;
  let nDekat = 0;
  // Batu di luar layar masih menjatuhkan bayangan ke dalam layar: bolanya diuji bersama sapuannya sepanjang bayangan.
  function tampak({ center, radius }, matahari) {
    const sapuan = 2 * radius / Math.max(matahari.y, 0.1);
    return frustum.planes.every((p) => p.distanceToPoint(center) + Math.max(0, -sapuan * p.normal.dot(matahari)) > -radius);
  }
  function perbarui(kamera, cuaca = {}) {
    if (cuaca.salju !== undefined) seragam.uSalju.value = cuaca.salju;
    if (cuaca.bingkai !== undefined) seragam.uBingkai.value = cuaca.bingkai % 64;
    kamera.updateMatrixWorld();
    const pos = seragam.uKamera.value.setFromMatrixPosition(kamera.matrixWorld);
    frustum.setFromProjectionMatrix(matriks.multiplyMatrices(kamera.projectionMatrix, kamera.matrixWorldInverse), kamera.coordinateSystem);
    // Bongkah kasar ikut disusun hanya saat itu, dalam kerucut 0,25 rad lebih lebar daripada layar: menyaringnya tiap frame lebih mahal.
    arah.setFromMatrixColumn(kamera.matrixWorld, 2).negate();
    const layar = Math.atan(Math.hypot(1 / kamera.projectionMatrix.elements[0], 1 / kamera.projectionMatrix.elements[5]));
    const susun = !(posSusun.distanceToSquared(pos) <= 64) || arah.angleTo(arahSusun) + layar > sudutSusun;
    for (const v of daftar) for (const [l, d] of v.entries()) if (l < 3 || susun) { d.n = 0; d.baru = true; }
    if (susun) {
      posSusun.copy(pos); arahSusun.copy(arah); sudutSusun = layar + 0.25;
      const kerucut = Math.cos(Math.min(Math.PI, sudutSusun));
      nDekat = 0;
      for (let i = 0, o = 0; i < n; i++, o += LANGKAH) {
        const x = data[o] - pos.x, y = data[o + 1] - pos.y, z = data[o + 2] - pos.z, q = x * x + y * y + z * z, v = daftar[jenis[i]], c = v[2], k = v[3], s = data[o + 3];
        if (q < (c.r[3] * s + 8) ** 2) dekat[nDekat++] = i;
        if (k && q < (k.r[3] * s + 8) ** 2 && q > Math.max(0, k.r[0] * s - 8) ** 2 && x * arah.x + y * arah.y + z * arah.z > kerucut * Math.sqrt(q) - 8) k.buf.array.set(data.subarray(o, o + LANGKAH), k.n++ * LANGKAH);
      }
    }
    for (let k = 0; k < nDekat; k++) {
      const i = dekat[k], o = i * LANGKAH, s = data[o + 3], v = daftar[jenis[i]];
      const x = data[o] - pos.x, y = data[o + 1] - pos.y, z = data[o + 2] - pos.z, jarak = Math.sqrt(x * x + y * y + z * z) / s;
      if (jarak > v[2].r[3]) continue;
      bola.center.set(data[o], data[o + 1], data[o + 2]);
      bola.radius = aset.meta.varian[jenis[i]].bola * s * 1.4;
      if (!tampak(bola, uniformBersama.skiArahMatahari.value)) continue;
      for (const d of v) if (d !== v[3] && jarak > d.r[0] && jarak < d.r[3]) d.buf.array.set(data.subarray(o, o + LANGKAH), d.n++ * LANGKAH);
    }
    for (const v of daftar) {
      v.forEach((d) => {
        d.o.visible = d.n > 0;
        d.o.geometry.instanceCount = d.n;
        if (!d.n || !d.baru) return;
        d.baru = false;
        d.buf.clearUpdateRanges();
        d.buf.addUpdateRange(0, d.n * LANGKAH);
        d.buf.needsUpdate = true;
      });
    }
  }

  return { grup, perbarui, seragam };
}
