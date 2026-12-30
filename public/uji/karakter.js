// Halaman uji karakter. Parameter URL:
// ?mode=pose|gerak|kerumunan  &pose=kanonik|santai|sikap|kiri|kanan|tuck|kursi|grab  &az=derajat &el=derajat &jarak=m &fov=derajat
// &setelan=nama &perekam=1
// &warna=nama &kepala=helm|kupluk &ransel=1 &tudung=0 &kuncir=1 &lod=0..2 &putar=derajat/detik &jumlah=n &jejer=1 (semua warna)
import * as THREE from 'three';
import { muatKarakter, PAKAIAN, SETELAN } from '../js/karakter/karakter.js';
import { TULANG, IDX, INDUK, OFSET } from '../js/gerak/rangka.js';

const Q = new URLSearchParams(location.search), num = (k, d) => (Q.has(k) ? Number(Q.get(k)) : d);
const D = Math.PI / 180, V = (x, y, z) => new THREE.Vector3(x, y, z), qs = (ax, a) => new THREE.Quaternion().setFromAxisAngle(ax, a * D);
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);

// ---- pose buatan: sudut derajat, sisi [ka, ki] ----
const POSE = {
  kanonik: {},
  santai: { dada: 8, lutut: [16, 20], condong: 10, bahu: [16, 12], ab: [17, 20], siku: [38, 30] },
  sikap: { dada: 32, lutut: [60, 60], condong: 22, bahu: [42, 42], ab: [32, 32], siku: [70, 70] },
  kiri: { dada: 38, lutut: [42, 92], condong: 20, miring: 44, tegak: 22, putar: 14, bahu: [44, 58], ab: [44, 26], siku: [55, 80], geser: .07, leher: 10 },
  kanan: { dada: 38, lutut: [92, 42], condong: 20, miring: -44, tegak: -22, putar: -14, bahu: [58, 44], ab: [26, 44], siku: [80, 55], geser: .07, leher: 10 },
  tuck: { dada: 78, lutut: [104, 104], condong: 30, bahu: [86, 86], ab: [4, 4], siku: [92, 92], leher: 18 },
  kursi: { dada: -4, lutut: [82, 88], condong: -8, bahu: [28, 24], ab: [10, 12], siku: [72, 60], paha: 6 },
  grab: { dada: 58, lutut: [104, 100], condong: 28, bahu: [30, 60], ab: [18, 62], siku: [16, 40], udara: 1.1, pitch: -8, leher: 24 },
  luncur: { dada: 26, lutut: [48, 52], condong: 18, bahu: [38, 34], ab: [30, 34], siku: [62, 66], miring: 8, tegak: 4 },
};

function susunPose(p) {
  const P = { dada: 0, lutut: [0, 0], condong: 0, bahu: [0, 0], ab: [45, 45], siku: [0, 0], miring: 0, tegak: 0, putar: 0, geser: 0, paha: 0, udara: 0, pitch: 0, leher: null, ...p };
  const R = Object.fromEntries(TULANG.map((t) => [t, new THREE.Quaternion()])), maju = (a) => qs(X, -a);
  const G = qs(X, P.pitch).multiply(qs(Z, P.miring)); // kerangka kaki rebah
  const B = qs(X, P.pitch).multiply(qs(Z, P.miring - P.tegak)).multiply(qs(Y, P.putar)); // badan lebih tegak (angulasi)
  const tengah = B.clone().slerp(G, 0.45);
  R.pinggul.copy(tengah).multiply(maju(P.dada * 0.55)); R.perut.copy(tengah).slerp(B, 0.5).multiply(maju(P.dada * 0.8)); R.dada.copy(B).multiply(maju(P.dada));
  const lh = P.leher ?? P.dada * 0.5; R.leher.copy(B).multiply(maju(lh)); R.kepala.copy(B).multiply(maju(lh * 0.5));
  const arah = (m, f, s) => V(m * Math.sin(s * D), -Math.cos(f * D) * Math.cos(s * D), -Math.sin(f * D) * Math.cos(s * D));
  ['ka', 'ki'].forEach((s, k) => {
    const m = k ? -1 : 1, lu = P.lutut[k];
    R[`kaki_${s}`].copy(G); R[`betis_${s}`].copy(G).multiply(maju(P.condong)); R[`paha_${s}`].copy(G).multiply(maju(P.condong - lu)).multiply(qs(Y, -m * P.paha));
    const up = arah(m, P.bahu[k], P.ab[k]), a0 = V(m, -1, 0).normalize(), L = new THREE.Quaternion().setFromUnitVectors(a0, up);
    const sumbu = up.clone().cross(arah(m, 90 + 0.8 * P.bahu[k], 0)).normalize(), H = new THREE.Quaternion().setFromAxisAngle(sumbu, P.siku[k] * D).multiply(L);
    const Bl = p === POSE.kanonik ? B : B.clone().multiply(maju(P.dada * 0.35));
    R[`lengan_${s}`].copy(Bl).multiply(L); R[`hasta_${s}`].copy(Bl).multiply(H); R[`tangan_${s}`].copy(R[`hasta_${s}`]);
    R[`bahu_${s}`].copy(R.dada).slerp(R[`lengan_${s}`], 0.12);
  });
  const rot = new Float32Array(4 * TULANG.length); TULANG.forEach((t, i) => R[t].toArray(rot, i * 4));
  // sendi, lalu ski di bawah pergelangan; seluruh badan digeser supaya ski luar di salju
  const J = []; TULANG.forEach((t, i) => { J[i] = INDUK[i] < 0 ? V(0, 0, 0) : J[INDUK[i]].clone().add(V(...OFSET[i]).applyQuaternion(R[TULANG[INDUK[i]]])); });
  const ski = {}, tongkat = {}, alas = [];
  for (const s of ['ka', 'ki']) { const q = R[`kaki_${s}`]; const pos = J[IDX[`kaki_${s}`]].clone().sub(V(0, 0.11, 0.01).applyQuaternion(q)); ski[s] = { pos, quat: q.toArray() }; alas.push(pos.y - 0.02 - Math.abs(Math.sin(P.miring * D)) * 0.04); }
  const naik = -Math.min(...alas) + P.udara, dz = -(ski.ka.pos.z + ski.ki.pos.z) / 2, dx = -(ski.ka.pos.x + ski.ki.pos.x) / 2;
  const d = V(dx, naik, dz);
  for (const s of ['ka', 'ki']) {
    ski[s].pos = ski[s].pos.add(d).toArray();
    const T = J[IDX[`tangan_${s}`]].clone().add(d), m = s === 'ka' ? 1 : -1;
    // ibu jari tangan (−Z kanonik) = arah batang ke atas
    const atas = V(0, 0, -1).applyQuaternion(R[`tangan_${s}`]);
    const mau = p === POSE.tuck ? V(0, 0.12, -1) : p === POSE.kanonik ? atas : V(m * -0.12, 0.8, -0.55); mau.normalize();
    tongkat[s] = { pos: T.toArray(), quat: new THREE.Quaternion().setFromUnitVectors(Y, mau).toArray() };
    if (p !== POSE.kanonik) { // putar tangan supaya kepalan mengikuti batang
      const i = IDX[`tangan_${s}`], q = new THREE.Quaternion().setFromUnitVectors(atas, mau).multiply(R[`tangan_${s}`]); q.toArray(rot, i * 4);
    }
  }
  return { pinggul: d.toArray(), rot, ski, tongkat };
}

// ---- adegan ----
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight); renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = num('ev', 1.05);
document.body.prepend(renderer.domElement);
const adegan = new THREE.Scene(), kamera = new THREE.PerspectiveCamera(num('fov', 32), innerWidth / innerHeight, 0.1, 400);
adegan.fog = new THREE.Fog(0xb9cbe0, 60, 380);
const matahari = new THREE.DirectionalLight(0xfff1dd, 4.6), mArah = V(num('mx', -0.55), num('my', 0.62), num('mz', 0.35)).normalize();
matahari.castShadow = true; matahari.shadow.mapSize.set(2048, 2048); matahari.shadow.normalBias = 0.012; matahari.shadow.bias = -0.0002;
Object.assign(matahari.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 1, far: 40 });
adegan.add(matahari, matahari.target);
// Langit bergradien + salju terang sebagai lingkungan: sumber cahaya pantul utama di gunung.
{
  const bola = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { m: { value: mArah } },
    vertexShader: 'varying vec3 a; void main(){ a = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 a; uniform vec3 m; void main(){ vec3 d = normalize(a); float h = d.y;
      vec3 langit = mix(vec3(0.62, 0.78, 1.0), vec3(0.10, 0.26, 0.62), pow(clamp(h, 0.0, 1.0), 0.55)) * 1.05 + vec3(1.0, 0.85, 0.6) * pow(max(dot(d, m), 0.0), 24.0) * 1.4;
      gl_FragColor = vec4(mix(vec3(0.86, 0.90, 0.98) * 1.15, langit, smoothstep(-0.03, 0.05, h)), 1.0); }`,
  }));
  const s = new THREE.Scene(); s.add(bola);
  adegan.environment = new THREE.PMREMGenerator(renderer).fromScene(s, 0.01).texture;
  adegan.environmentIntensity = 0.85;
  const latar = bola.clone(); latar.scale.setScalar(6); latar.material = bola.material.clone(); latar.material.fog = false; adegan.add(latar);
}
const saljuGeo = new THREE.PlaneGeometry(500, 500, 250, 250).rotateX(-Math.PI / 2);
const salju = new THREE.Mesh(saljuGeo, new THREE.MeshStandardMaterial({ color: 0xe9eef5, roughness: 0.85 }));
salju.receiveShadow = true; adegan.add(salju);

const mode = Q.get('mode') ?? 'pose', info = document.getElementById('info');
const K = await muatKarakter({ renderer });
const varian = { kepala: Q.get('kepala') ?? 'helm', ransel: Q.get('ransel') === '1', tudung: Q.get('tudung') !== '0', kuncir: Q.get('kuncir') === '1', muka: Q.get('muka') === '1', panjang: num('panjang', 0) };
const pusat = V(0, 1, 0);
let waktu = 0, langkahMode;

if (mode === 'pose') {
  const jejer = Q.get('jejer') === '1', namaPose = Q.get('pose') ?? 'sikap';
  const setelan = SETELAN[Q.get('setelan')];
  const warna = setelan ? [setelan.warna] : jejer ? Object.keys(PAKAIAN) : [Q.get('warna') ?? 'merah'], angin = num('angin', 12);
  K.angin.set(0, 0, angin);
  const orang = warna.map((w, i) => {
    const a = jejer ? K.acak(i) : { postur: { tinggi: num('tinggi', 1), gemuk: num('gemuk', 0) } };
    const k = K.buat({ warna: jejer && Q.get('acak') === '1' ? a.warna : w, varian: jejer ? a.varian : { ...varian, ...setelan?.varian }, lod: num('lod', 0), postur: a.postur, salju: num('salju', 0.45) });
    const pose = susunPose(POSE[jejer ? ['santai', 'sikap', 'luncur'][i % 3] : namaPose]);
    const dx = jejer ? (i % 7 - 3) * 1.25 : 0, dz = jejer ? Math.floor(i / 7) * -2.2 : 0;
    for (const p of [pose.pinggul, pose.ski.ka.pos, pose.ski.ki.pos, pose.tongkat.ka.pos, pose.tongkat.ki.pos]) { p[0] += dx; p[2] += dz; }
    if (Q.get('perekam') === '1') k.aturPerekam(true);
    adegan.add(k.objek); for (let t = 0; t < 30; t++) k.terapkan(pose, 1 / 30);
    return { k, pose };
  });
  const y = orang[0].pose.pinggul[1]; pusat.set(0, num('y', jejer ? 0.9 : y * 0.92), jejer ? -1 : 0);
  langkahMode = (dt) => { for (const o of orang) o.k.terapkan(o.pose, dt); };
  if (jejer) Object.assign(matahari.shadow.camera, { left: -6, right: 6, top: 5, bottom: -5 });
  window.__orang = orang;
} else {
  const [{ buatSki }, { buatPilot }, { buatGerak }] = await Promise.all([import('../js/fisika/ski.js'), import('../js/fisika/pilot.js'), import('../js/gerak/pose.js')]);
  const miring = Math.tan(num('derajat', 16) * D);
  const medan = {
    tinggi: (x, z) => z * miring + 0.5 * Math.sin(z / 21) + 0.3 * Math.sin(x / 11 + z / 17),
    permukaan: (x, z, o) => Object.assign(o, { giling: 1, bubuk: 0, gundukan: 0, es: 0, batu: 0, hutan: 0 }), taman: [],
  };
  const n = mode === 'gerak' ? 1 : num('jumlah', 60), orang = [];
  const ker = mode === 'kerumunan' ? K.buatKerumunan(n, { varian }) : null;
  if (ker) { adegan.add(ker.objek); ker.jumlah = n; }
  for (let i = 0; i < n; i++) {
    const gx = ker ? (i % 10 - 4.5) * 4 : 0, gz = ker ? -Math.floor(i / 10) * 7 : 0;
    const garis = []; for (let j = 0; j <= 300; j++) garis.push([gx + (ker ? 1.5 : 9) * Math.sin(j * 4 / (ker ? 14 : 26)), gz - j * 4]);
    const o = { ski: buatSki({ medan }), pilot: buatPilot({ garis, lebar: 14, gaya: { jenis: Q.get('gaya') ?? 'campur', kecepatan: num('v', 11), kemahiran: 0.9, benih: i + 1 } }), gerak: buatGerak({ kemahiran: 0.9, benih: i + 1 }) };
    o.ski.taruh(gx, gz, 0, num('v', 11) * 0.8);
    if (ker) ker.warnai(i, K.acak(i).warna);
    else { o.k = K.buat({ warna: SETELAN[Q.get('setelan')]?.warna ?? Q.get('warna') ?? 'merah', varian: { ...varian, ...SETELAN[Q.get('setelan')]?.varian }, lod: num('lod', 0) }); adegan.add(o.k.objek); }
    orang.push(o);
  }
  const maju = (dt) => {
    orang.forEach((o, i) => {
      const masuk = o.pilot.langkah(dt, o.ski.keadaan); o.ski.langkah(dt, masuk);
      const pose = o.gerak.langkah(dt, o.ski.keadaan, masuk, medan);
      if (ker) ker.pasang(i, pose); else o.k.terapkan(pose, dt);
      if (i === (ker ? 5 : 0)) pusat.set(...pose.pinggul);
    });
    const p = saljuGeo.attributes.position, ox = Math.round(pusat.x / 2) * 2, oz = Math.round(pusat.z / 2) * 2;
    salju.position.set(ox, 0, oz);
    for (let i = 0; i < p.count; i++) p.setY(i, medan.tinggi(p.getX(i) + ox, p.getZ(i) + oz));
    p.needsUpdate = true; saljuGeo.computeVertexNormals();
  };
  langkahMode = maju;
  for (let t = 0; t < num('mulai', 1.5) * 60; t++) maju(1 / 60);
  if (ker) Object.assign(matahari.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 120 });
  window.__orang = orang;
}

function kameraKe(t) {
  const az = (num('az', 20) + t * num('putar', 0)) * D, el = num('el', 9) * D, r = num('jarak', 5);
  kamera.position.set(pusat.x + Math.sin(az) * Math.cos(el) * r, pusat.y + Math.sin(el) * r, pusat.z + Math.cos(az) * Math.cos(el) * r);
  kamera.lookAt(pusat);
  matahari.target.position.copy(pusat); matahari.position.copy(pusat).addScaledVector(mArah, mode === 'kerumunan' ? 60 : 15); matahari.shadow.camera.updateProjectionMatrix();
}
let msGambar = 0;
window.__langkah = (dt) => {
  waktu += dt; K.waktu(waktu); K.layar(kamera.fov, innerHeight); if (dt > 0) langkahMode(Math.min(dt, 0.05)); kameraKe(waktu);
  const a = performance.now(); renderer.render(adegan, kamera); msGambar = performance.now() - a;
};
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); kamera.aspect = innerWidth / innerHeight; kamera.updateProjectionMatrix(); });
window.__langkah(1 / 60);
window.__uji = { K, renderer, adegan, kamera, susunPose, POSE };
window.__siap = true;
if (!window.__rekam) {
  let lalu = performance.now();
  renderer.setAnimationLoop((k) => { window.__langkah(Math.min((k - lalu) / 1000, 0.05)); lalu = k; info.textContent = `${renderer.info.render.triangles} segitiga, ${renderer.info.render.calls} panggilan, ${msGambar.toFixed(1)} ms CPU`; });
}
