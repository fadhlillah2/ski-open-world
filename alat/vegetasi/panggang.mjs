// Memanggang impostor semua varian pohon di Chrome dari geometri LOD dekat.
// Pakai: node alat/vegetasi/panggang.mjs FOLDER_KELUAR   (butuh atlas_*.ktx2, pohon.bin, pohon.json di public/aset/pohon)
// Keluaran per varian: impostor_<v>_warna.raw dan _data.raw, RGBA8 1024x1024, baris atas dulu.
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { denganChrome } from '../chrome.mjs';

const keluar = process.argv[2];
if (!keluar) { console.error('Pakai: node alat/vegetasi/panggang.mjs FOLDER_KELUAR'); process.exit(2); }
const PORT = 3234;
const server = spawn(process.execPath, [fileURLToPath(new URL('../../server.js', import.meta.url))], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((siap) => server.stdout.once('data', siap));

async function panggang(v) {
  const THREE = await import('three');
  const P = await import('/js/render/pohon.js');
  const L = 4, W = 128, KET = [0.04, 0.44, 0.96], BARIS = [384, 384, 256];
  const g = (window.__p ??= await (async () => {
    const renderer = new THREE.WebGLRenderer();
    const [meta, bin, warna, data] = await Promise.all([
      fetch('/aset/pohon/pohon.json').then((r) => r.json()),
      fetch('/aset/pohon/pohon.bin').then((r) => r.arrayBuffer()),
      P.muatKtx2(renderer, '/aset/pohon/atlas_warna.ktx2'), P.muatKtx2(renderer, '/aset/pohon/atlas_data.ktx2'),
    ]);
    for (const t of [warna, data]) { t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; }
    const bahan = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
      uniforms: { uWarna: { value: warna }, uData: { value: data }, uKanan: { value: new THREE.Vector3() }, uAtas: { value: new THREE.Vector3() }, uDepan: { value: new THREE.Vector3() } },
      vertexShader: `in vec3 aSinggung; in vec4 aBukaan, aSifat; out vec2 u; out vec3 n, t, b; out vec4 s; out float y;
        void main() { u = uv; n = normal; t = aSinggung; b = aBukaan.xyz; s = aSifat; s.y += aBukaan.w; y = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float; uniform sampler2D uWarna, uData; uniform vec3 uKanan, uAtas, uDepan;
        in vec2 u; in vec3 n, t, b; in vec4 s; in float y; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
        void main() {
          vec4 w = texture(uWarna, u, -1.0), d = texture(uData, u, -1.0);
          float pap = s.y * (gl_FrontFacing ? 1.0 : 0.25);
          float q = clamp(1.0 - (1.0 - d.z) / max(pap, 0.02), 0.0, 1.0);
          if (pap > 1.05 && d.z < 0.28) q = d.z;  // bantal salju compang di tepinya, sama dengan batas bawah ambang di shader
          if (y < -0.05 || (w.a < 0.5 && q < 0.55)) discard;
          vec3 k = vec3(d.xy * 2.0 - 1.0, 0.0); k.z = sqrt(max(0.05, 1.0 - dot(k.xy, k.xy)));
          vec3 N = normalize(n), T = normalize(t);
          vec3 r = normalize((cross(T, N) * k.x + T * k.y + N * k.z) * (gl_FrontFacing ? 0.75 : -0.35) + normalize(b));
          o0 = vec4(pow(w.rgb, vec3(1.0 / 2.2)), 1.0);
          o1 = vec4(dot(r, uKanan) * 0.5 + 0.5, dot(r, uAtas) * 0.5 + 0.5, q, d.w * s.x);
        }`,
    });
    return { renderer, meta, bin, bahan, scene: new THREE.Scene() };
  })());
  const { renderer, meta, bin, bahan, scene } = g;
  const geo = P.geometriVarian({ meta, bin }, v, 0);
  geo.instanceCount = 1;
  const m = new THREE.Mesh(geo, bahan);
  m.frustumCulled = false;
  scene.add(m);
  const T = meta.varian[v].tinggi * 1.01, R = meta.varian[v].radius * 1.03;
  const hasil = [new Uint8Array(1024 * 1024 * 4), new Uint8Array(1024 * 1024 * 4)];
  let atasBaris = 0;
  for (let e = 0; e < 3; e++) {
    const H = BARIS[e];
    const rt = new THREE.WebGLRenderTarget(W * L, H * L, { count: 2, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
    const isi = [new Uint8Array(W * H * L * L * 4), new Uint8Array(W * H * L * L * 4)];
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * 2 * Math.PI, ce = Math.cos(KET[e]), se = Math.sin(KET[e]);
      const depan = new THREE.Vector3(Math.sin(a) * ce, se, Math.cos(a) * ce);
      const kanan = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
      const atas = new THREE.Vector3().crossVectors(depan, kanan);
      bahan.uniforms.uDepan.value.copy(depan); bahan.uniforms.uKanan.value.copy(kanan); bahan.uniforms.uAtas.value.copy(atas);
      const cam = new THREE.OrthographicCamera(-R, R, T * ce + R * se, -R * se, 0.1, 200);
      cam.position.copy(depan).multiplyScalar(100);
      cam.up.copy(atas);
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld();
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0, 0);
      renderer.clear();
      renderer.render(scene, cam);
      for (let i = 0; i < 2; i++) renderer.readRenderTargetPixels(rt, 0, 0, W * L, H * L, isi[i], undefined, i);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const j = [0, 0, 0, 0, 0, 0, 0]; let A = 0;
        for (let yy = 0; yy < L; yy++) for (let xx = 0; xx < L; xx++) {
          const s = (((H - 1 - y) * L + yy) * W * L + x * L + xx) * 4;
          if (!isi[0][s + 3]) continue;
          A++;
          for (let c = 0; c < 3; c++) j[c] += isi[0][s + c];
          for (let c = 0; c < 4; c++) j[3 + c] += isi[1][s + c];
        }
        const t = ((atasBaris + y) * 1024 + k * W + x) * 4;
        if (!A) continue;
        for (let c = 0; c < 3; c++) hasil[0][t + c] = j[c] / A;
        hasil[0][t + 3] = A / (L * L) * 255;
        for (let c = 0; c < 4; c++) hasil[1][t + c] = j[3 + c] / A;
      }
    }
    rt.dispose();
    atasBaris += H;
  }
  scene.remove(m); geo.dispose();
  const b64 = async (u) => (await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(new Blob([u])); })).split(',')[1];
  return Promise.all(hasil.map(b64));
}

try {
  await denganChrome({}, async (browser) => {
    const hal = await browser.newPage();
    hal.on('console', (p) => console.error(p.text()));
    hal.on('pageerror', (e) => console.error(e.message));
    await hal.goto(`http://127.0.0.1:${PORT}/uji/pohon.html`);
    const jumlah = await hal.evaluate(async () => (await (await fetch('/aset/pohon/pohon.json')).json()).varian.length);
    for (let v = 0; v < jumlah; v++) {
      const [w, d] = await hal.evaluate(panggang, v);
      await writeFile(`${keluar}/impostor_${v}_warna.raw`, Buffer.from(w, 'base64'));
      await writeFile(`${keluar}/impostor_${v}_data.raw`, Buffer.from(d, 'base64'));
      console.log('varian', v);
    }
  });
} finally {
  server.kill();
}
