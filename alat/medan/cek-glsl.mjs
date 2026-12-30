// Membandingkan medan-glsl.js (dihitung di vertex shader) dengan medan.js pada 65.536 titik. Pakai: node alat/medan/cek-glsl.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { denganChrome } from '../chrome.mjs';

const AKAR = fileURLToPath(new URL('../../', import.meta.url));
const HALAMAN = '<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js"}}</script>';
const server = createServer(async (req, res) => {
  const p = req.url.split('?')[0];
  if (p === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(HALAMAN);
  try {
    if (p === '/favicon.ico') return res.writeHead(204).end();
    const isi = await readFile(AKAR + (p.startsWith('/three/') ? 'node_modules' : 'public') + p);
    res.writeHead(200, { 'Content-Type': p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }).end(isi);
  } catch { res.writeHead(404).end(); }
});
await new Promise((siap) => server.listen(0, '127.0.0.1', siap));

async function uji() {
  const THREE = await import('three');
  const { muatMedan } = await import('/js/dunia/medan.js');
  const { buatMedanGlsl } = await import('/js/dunia/medan-glsl.js');
  const medan = await muatMedan(), glsl = buatMedanGlsl(medan);
  const W = 256, n = W * W, letak = new Float32Array(n * 3), titik = new Float32Array(n * 2);
  const kotak = [[-2048, 2048, -2048, 2048], ...medan.data.petak.map((p) => [p.x0 - 4, p.x1 + 4, p.z0 - 4, p.z1 + 4]),
    [-2060, -2040, -2048, 2048], [2036, 2060, -2048, 2048], [-2048, 2048, -2060, -2040], [-2048, 2048, 2036, 2060]]; // tepi peta
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = kotak[i % kotak.length];
    titik[i * 2] = a + Math.random() * (b - a); titik[i * 2 + 1] = c + Math.random() * (d - c);
    letak[i * 3] = ((i % W) + 0.5) / W * 2 - 1; letak[i * 3 + 1] = (Math.floor(i / W) + 0.5) / W * 2 - 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(letak, 3)).setAttribute('titik', new THREE.BufferAttribute(titik, 2));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9);
  const r = new THREE.WebGLRenderer(), rt = new THREE.WebGLRenderTarget(W, W, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const jalankan = (isi) => {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: glsl.uniforms, depthTest: false,
      vertexShader: `precision highp float; precision highp int; in vec2 titik; flat out vec4 v; ${glsl.kode}
        void main() { ${isi} gl_PointSize = 1.0; gl_Position = vec4(position, 1.0); }`,
      fragmentShader: 'precision highp float; flat in vec4 v; out vec4 o; void main() { o = v; }' });
    const s = new THREE.Scene(); s.add(new THREE.Points(g, m));
    r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(s, new THREE.Camera());
    const o = new Float32Array(n * 4); r.readRenderTargetPixels(rt, 0, 0, W, W, o); return o;
  };
  const a = jalankan('v = vec4(medanTinggi(titik), medanLereng(titik), 1.0);');
  const b = jalankan('vec4 a, b; medanBahan(titik, a, b); v = a;');
  const c = jalankan('vec4 a, b; medanBahan(titik, a, b); v = vec4(b.xyz, medanGiling(titik).y);');
  const maks = { tinggi: 0, lereng: 0, giling: 0, bubuk: 0, gundukan: 0, es: 0, batu: 0, hutan: 0, tepi: 0 }, l = [0, 0], p = {};
  let terisi = 0, jalurBeda = 0;
  const terburuk = {};
  const catat = (k, d) => { if (Math.abs(d) > maks[k]) { maks[k] = Math.abs(d); terburuk[k] = [ix, iz]; } };
  let ix, iz;
  for (let i = 0; i < n; i++) {
    const x = titik[i * 2], z = titik[i * 2 + 1], k = i * 4; ix = x; iz = z;
    terisi += a[k + 3];
    medan.lereng(x, z, l); medan.permukaan(x, z, p);
    catat('tinggi', a[k] - medan.tinggi(x, z)); catat('lereng', Math.max(Math.abs(a[k + 1] - l[0]), Math.abs(a[k + 2] - l[1])));
    catat('giling', b[k] - p.giling); catat('bubuk', b[k + 1] - p.bubuk); catat('gundukan', b[k + 2] - p.gundukan); catat('es', b[k + 3] - p.es);
    catat('batu', c[k] - p.batu); catat('hutan', c[k + 1] - p.hutan); catat('tepi', c[k + 2] - medan.tepiGiling(x, z));
    jalurBeda += c[k + 3] !== p.jalur;
  }
  const info = r.getContext().getExtension('WEBGL_debug_renderer_info');
  return { gpu: r.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL), titik: n, terisi, bedaMaks: maks, terburuk: { tinggi: terburuk.tinggi, lereng: terburuk.lereng }, jalurBeda, galatGl: r.getContext().getError() };
}

const hasil = await denganChrome({}, async (browser) => {
  const hal = await browser.newPage();
  hal.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.error(m.text()));
  await hal.goto(`http://127.0.0.1:${server.address().port}/`);
  return hal.evaluate(uji);
});
server.close();
console.log(JSON.stringify(hasil, null, 1));
const m = hasil.bedaMaks;
if (hasil.terisi !== hasil.titik || m.tinggi > 0.002 || m.lereng > 0.002) { console.error('GLSL tidak sama dengan JS'); process.exit(1); }
