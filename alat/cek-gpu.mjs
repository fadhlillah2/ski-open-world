// Mencetak kemampuan grafis Chrome per kombinasi flag, satu baris JSON per opsi.
// Pakai: node alat/cek-gpu.mjs [nama-opsi ...]
import { createServer } from 'node:http';
import { denganChrome } from './chrome.mjs';

const WEBGPU = ['--enable-unsafe-webgpu', '--enable-features=Vulkan'];
const OPSI = {
  bawaan: [],
  'ignore-blocklist': ['--ignore-gpu-blocklist', '--enable-gpu'],
  vulkan: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-gpu'],
  gl: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'],
  'gl-egl': ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'],
  'webgpu-saja': ['--ignore-gpu-blocklist', '--enable-gpu', ...WEBGPU],
  'vulkan+webgpu': ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-gpu', ...WEBGPU],
  'gl+webgpu': ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu', ...WEBGPU],
  'gl-egl+webgpu': ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', ...WEBGPU],
};

async function periksa() {
  const hasil = {};
  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    hasil.renderer = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    hasil.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const ada = gl.getSupportedExtensions();
    hasil.float = ada.includes('EXT_color_buffer_float');
    hasil.halfFloat = ada.includes('EXT_color_buffer_half_float');
    hasil.timerQuery = ada.includes('EXT_disjoint_timer_query_webgl2');
  } else {
    hasil.renderer = null;
  }
  if (!navigator.gpu) return { ...hasil, webgpu: 'navigator.gpu tidak ada' };
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return { ...hasil, webgpu: null };
    const { vendor, architecture, device, description, isFallbackAdapter } = adapter.info;
    hasil.webgpu = { vendor, architecture, device, description, isFallbackAdapter };
    hasil.webgpuTimestamp = adapter.features.has('timestamp-query');
    await adapter.requestDevice();
    hasil.webgpuDevice = true;
  } catch (galat) {
    hasil.webgpuGalat = String(galat);
  }
  return hasil;
}

const nama = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(OPSI);
const asing = nama.filter((n) => !Object.hasOwn(OPSI, n));
if (asing.length) {
  console.error(`Opsi tidak dikenal: ${asing.join(', ')}. Pilihan: ${Object.keys(OPSI).join(', ')}`);
  process.exit(2);
}

// navigator.gpu hanya ada di konteks aman, jadi halaman uji disajikan dari 127.0.0.1.
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<!doctype html><title>cek gpu</title>');
});
await new Promise((siap) => server.listen(0, '127.0.0.1', siap));
try {
  for (const n of nama) {
    let hasil;
    try {
      hasil = await denganChrome({ args: OPSI[n] }, async (browser) => {
        const halaman = await browser.newPage();
        await halaman.goto(`http://127.0.0.1:${server.address().port}/`);
        return halaman.evaluate(periksa);
      });
    } catch (galat) {
      hasil = { galat: galat.message };
    }
    console.log(JSON.stringify({ opsi: n, ...hasil }));
  }
} finally {
  server.close();
}
