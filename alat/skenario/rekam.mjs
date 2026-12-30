// Merekam klip skenario; halaman baru per klip supaya isinya tidak bergantung pada urutan klip dan konteks WebGL lama benar-benar lepas: frame jpeg, mp4, dan lembar frame per klip.
// Putaran frame berjalan di dalam halaman; piksel kanvas dibaca tak sinkron lalu dikirim mentah ke pipa ffmpeg.
// Pakai: node alat/skenario/rekam.mjs --keluar FOLDER [--url http://127.0.0.1:3212/] [--klip nama,nama|semua] [--detik 5] [--mutu tinggi] [--lebar 960] [--tinggi 540] [--benih 7] [--simpan 960x540] [--skala klip=0.75,klip=0.8] [--lembar-saja] [--param rupa=jernih]
// --simpan mengecilkan frame sesudah digambar, seperti rekaman kamera yang diunggah lebih kecil; --skala = skala dalam per klip, diukur saat main sungguhan.
// --lembar-saja: hanya lembar dan frame isinya, tanpa mp4. Semua frame tetap digambar penuh: yang lama itu membaca, mengirim, dan mengode, bukan menggambar.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { WebSocketServer } from 'ws';
import { denganChrome } from '../chrome.mjs';
import { SKENARIO } from './daftar.mjs';

const { values: o } = parseArgs({ options: {
  keluar: { type: 'string' }, url: { type: 'string', default: 'http://127.0.0.1:3212/' }, klip: { type: 'string', default: 'semua' }, detik: { type: 'string', default: '5' },
  mutu: { type: 'string', default: 'tinggi' }, lebar: { type: 'string', default: '960' }, tinggi: { type: 'string', default: '540' }, benih: { type: 'string', default: '7' }, lembar: { type: 'string', default: '12' }, simpan: { type: 'string' }, param: { type: 'string', default: '' }, skala: { type: 'string', default: '' }, 'lembar-saja': { type: 'boolean', default: false },
} });
if (!o.keluar) { console.error('--keluar wajib'); process.exit(2); }
const SIMPAN = (o.simpan ?? `${o.lebar}x${o.tinggi}`).split('x').map(Number);
if (SIMPAN.length !== 2 || !SIMPAN.every((n) => Number.isInteger(n) && n > 0)) { console.error(`--simpan tidak sah: ${o.simpan}`); process.exit(2); }
// 'semua' tanpa putaran utuh: klip itu saja belasan menit.
const nama = o.klip === 'semua' ? Object.keys(SKENARIO).filter((n) => !n.startsWith('putaran')) : o.klip.split(',');
for (const n of nama) if (!SKENARIO[n]) { console.error(`Skenario tidak dikenal: ${n}. Pilihan: ${Object.keys(SKENARIO).join(', ')}`); process.exit(2); }
const SKALA = Object.fromEntries(o.skala.split(',').filter(Boolean).map((q) => q.split('=')));
const FFMPEG = fileURLToPath(new URL('../ffmpeg.sh', import.meta.url)), FPS = 30;
const POTONG = 30; // frame per panggilan evaluate, jauh di bawah batas waktu protokolnya

// Memori GPU yang menetap (MB); satu klien DRM bisa muncul di beberapa fd.
function memoriGpu(pid) {
  const klien = new Map();
  for (const fd of readdirSync(`/proc/${pid}/fdinfo`)) {
    let isi;
    try { isi = readFileSync(`/proc/${pid}/fdinfo/${fd}`, 'utf8'); } catch { continue; }
    const id = isi.match(/^drm-client-id:\s*(\d+)/m)?.[1];
    if (id) klien.set(id, [...isi.matchAll(/^drm-resident-\S+:\s*(\d+) ?(\w*)/gm)].reduce((n, [, a, u]) => n + a * ({ KiB: 1 / 1024, MiB: 1 }[u] ?? 1 / 1048576), 0));
  }
  return Math.round([...klien.values()].reduce((a, b) => a + b, 0));
}

// Penerima frame mentah: tiap frame dibalas sesudah ffmpeg menampungnya, jadi halaman ikut menunggu. WebSocket karena badan fetch sebesar ini enam kali lebih lambat.
let ff;
const penerima = new WebSocketServer({ host: '127.0.0.1', port: 0, perMessageDeflate: false });
penerima.on('connection', (soket) => soket.on('message', (isi) => ff.stdin.write(isi, (galat) => (galat ? soket.terminate() : soket.send('')))));
await once(penerima, 'listening');
const KE = `ws://127.0.0.1:${penerima.address().port}/`;

// Dijalankan di halaman: memasang window.__rekamFrame(dari, sampai).
async function pasangPerekam({ ke, fps, frame, tombol, percepatLift, tiap, simpan: [sl, st] }) {
  const { permainan: p, medan, adegan } = window.__game, gl = adegan.renderer.getContext(), { width: l, height: t } = gl.canvas;
  const antre = [], lepas = [], saluran = new MessageChannel(), soket = new WebSocket(ke);
  const waktu = { gambar: 0, gpu: 0, salin: 0, kirim: 0 }, jam = () => performance.now();
  let belum = 0, bangun, cepat = false;
  await new Promise((r) => { soket.onopen = r; });
  soket.onmessage = () => { belum--; bangun?.(); };
  soket.onclose = () => bangun?.();
  const susut = async (sisa) => { while (belum > sisa) { if (soket.readyState !== 1) throw new Error('ffmpeg berhenti'); await new Promise((r) => { bangun = r; }); } };
  const jeda = () => new Promise((r) => { saluran.port1.onmessage = r; saluran.port2.postMessage(0); });
  const tekan = (jenis, code) => window.dispatchEvent(new KeyboardEvent(jenis, { code, bubbles: true, cancelable: true }));
  // Pengecilan rata-rata luas di GPU: yang menyeberang ke Node jauh lebih sedikit.
  let kecil = null;
  if (sl !== l || st !== t) {
    const program = gl.createProgram();
    for (const [jenis, isi] of [
      [gl.VERTEX_SHADER, 'void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }'],
      [gl.FRAGMENT_SHADER, `precision highp float; uniform highp sampler2D s; uniform vec2 r; out vec4 o;
        void main() {
          vec2 a = floor(gl_FragCoord.xy) * r, b = a + r; vec4 n = vec4(0.0);
          for (float y = floor(a.y); y < b.y; y++) for (float x = floor(a.x); x < b.x; x++) {
            vec2 p = vec2(x, y), k = max(min(p + 1.0, b) - max(p, a), 0.0);
            n += vec4(texelFetch(s, min(ivec2(p), textureSize(s, 0) - 1), 0).rgb, 1.0) * k.x * k.y;
          }
          o = vec4(n.rgb / n.a, 1.0);
        }`],
    ]) {
      const sh = gl.createShader(jenis);
      gl.shaderSource(sh, `#version 300 es\n${isi}`); gl.compileShader(sh); gl.attachShader(program, sh);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Shader pengecil: ${gl.getProgramInfoLog(program)}`);
    kecil = { program, r: gl.getUniformLocation(program, 'r'), vao: gl.createVertexArray(), tekstur: gl.createTexture(), rb: gl.createRenderbuffer(), fb: gl.createFramebuffer() };
    gl.bindRenderbuffer(gl.RENDERBUFFER, kecil.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, sl, st);
    gl.bindFramebuffer(gl.FRAMEBUFFER, kecil.fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, kecil.rb);
    adegan.renderer.resetState();
  }
  function kecilkan() {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, kecil.tekstur);
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, l, t, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, kecil.fb); gl.viewport(0, 0, sl, st);
    for (const x of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.SCISSOR_TEST, gl.BLEND, gl.CULL_FACE]) gl.disable(x);
    gl.colorMask(true, true, true, true);
    gl.useProgram(kecil.program); gl.uniform2f(kecil.r, l / sl, t / st); gl.bindVertexArray(kecil.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function baca() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (kecil) kecilkan();
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, sl * st * 4, gl.STREAM_READ);
    gl.readPixels(0, 0, sl, st, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    if (kecil) adegan.renderer.resetState();
    antre.push({ buf, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) });
    gl.flush();
  }
  async function kirimTertua() {
    const { buf, sync } = antre.shift(), isi = new Uint8Array(sl * st * 4), a = jam();
    while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) await jeda();
    gl.deleteSync(sync);
    const b = jam();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, isi);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(buf);
    for (let i = 0, j = 0; i < isi.length; i += 4) { isi[j++] = isi[i]; isi[j++] = isi[i + 1]; isi[j++] = isi[i + 2]; } // tanpa alfa
    const c = jam();
    await susut(2);
    belum++;
    soket.send(isi.subarray(0, sl * st * 3));
    waktu.gpu += b - a; waktu.salin += c - b; waktu.kirim += jam() - c;
  }
  window.__rekamFrame = async (dari, sampai) => {
    for (let i = dari; i < sampai; i++) {
      for (const [d, kode, lama] of tombol) if (Math.round(d * fps) === i) { tekan('keydown', kode); lepas.push([i + Math.round(lama * fps), kode]); }
      for (const [akhir, kode] of lepas) if (akhir === i) tekan('keyup', kode);
      if (percepatLift && i >= 0) {
        // Tombol maju ditahan selama kursi lebih dari sekian meter dari kedua stasiun.
        const s = medan.lift.find((q) => q.id === p.naik), [x, , z] = p.pemain.keadaan.pos;
        const mau = p.faseLift === 'menumpang' && [s.bawah, s.atas].every((u) => Math.hypot(u.x - x, u.z - z) > percepatLift);
        if (mau !== cepat) tekan(mau ? 'keydown' : 'keyup', 'KeyW');
        cepat = mau;
      }
      const a = jam();
      window.__langkah(1 / fps);
      waktu.gambar += jam() - a;
      if (i >= 0 && i % tiap === 0) baca();
      if (antre.length > 2) await kirimTertua(); else await jeda();
    }
    if (sampai === frame) { while (antre.length) await kirimTertua(); await susut(0); }
    return waktu;
  };
}

const akhir = []; // enkode mp4 yang masih berjalan
// Batas giliran menurut kerjanya: 2 menit muat dan 0,3 detik per frame, beberapa kali lipat yang terukur di mesin sibuk.
const menit = Math.max(8, nama.reduce((n, k) => n + 2 + (SKENARIO[k].detik ?? Number(o.detik)) * FPS * 0.3 / 60, 0));
await denganChrome({ defaultViewport: { width: +o.lebar, height: +o.tinggi }, menit }, async (browser) => {
  const cdp = await browser.target().createCDPSession();
  const proses = async (jenis) => (await cdp.send('SystemInfo.getProcessInfo')).processInfo.filter((p) => p.type === jenis).map((p) => p.id);
  let h, galat;
  // Benih berbeda tiap klip: jarak perekam, orang di sekitar, dan irama belokan ikut berbeda.
  async function muat(n) {
    h = await browser.newPage();
    galat = undefined;
    h.on('pageerror', (e) => { galat ??= e; console.error('[halaman]', e.message); });
    h.on('console', (p) => { if (['error', 'warn'].includes(p.type())) console.error(`[${p.type()}]`, p.text().slice(0, 400)); });
    await h.evaluateOnNewDocument(() => { window.__rekam = true; });
    await h.goto(`${o.url}?jalur=arunika&hud=0&mutu=${o.mutu}&benih=${Number(o.benih) + Object.keys(SKENARIO).indexOf(n)}&${o.param}`);
    // Modul yang gagal diurai tidak sempat mengisi __gagal, jadi galat halaman ikut menghentikan.
    for (let i = 0; !(await h.evaluate(() => window.__siap)); i++) {
      const gagal = (await h.evaluate(() => window.__gagal)) ?? galat?.message ?? (i > 600 && 'Tidak siap dalam 120 detik');
      if (gagal) throw new Error(gagal);
      await new Promise((r) => { setTimeout(r, 200); });
    }
  }
  // Klip berikutnya baru dimuat sesudah proses perender klip ini keluar.
  async function tutup(n) {
    const [gpu] = await proses('GPU'), perender = await proses('renderer'), isi = memoriGpu(gpu);
    await h.close();
    for (let i = 0; perender.every((p) => existsSync(`/proc/${p}`)); i++) {
      if (i > 150) throw new Error('Proses perender belum keluar dalam 30 detik');
      await new Promise((r) => { setTimeout(r, 200); });
    }
    console.log(`[gpu] ${n} ${isi} MB, sesudah ditutup ${memoriGpu(gpu)} MB`);
  }
  for (const n of nama) {
    const s = SKENARIO[n], frame = Math.round((s.detik ?? Number(o.detik)) * FPS), folder = join(o.keluar, n);
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
    await muat(n);
    await h.evaluate((s, skala) => { window.__game.siapkan(s); if (skala) window.__game.adegan.aturSkala(skala); }, s, Number(SKALA[n] ?? 0));
    const k = Number(o.lembar), petak = 3 * Math.ceil(k / 3), tiap = Math.max(1, Math.floor(frame / k)), saja = o['lembar-saja'];
    const awal = s.tombol ? 0 : -2 * FPS;
    await h.evaluate(pasangPerekam, { ke: KE, fps: FPS, frame, tombol: s.tombol ?? [], percepatLift: s.percepatLift, tiap: saja ? tiap : 1, simpan: SIMPAN });
    const utuh = join(folder, 'utuh.mp4'), saring = saja ? '' : `select='not(mod(n,${tiap}))',`;
    const keluaran = [
      // Tanpa rugi dulu: enkode akhirnya berat dan tak perlu memegang giliran Chrome.
      ...(saja ? [] : ['-map', '[v]', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', '-pix_fmt', 'yuv420p', utuh]),
      '-map', '[f]', '-qmin', '1', '-q:v', '1', '-pix_fmt', 'yuvj444p', '-start_number', '0', join(folder, 'f%05d.jpg'),
      '-map', '[l]', '-frames:v', '1', '-q:v', '3', join(o.keluar, `${n}.jpg`),
    ];
    ff = spawn(FFMPEG, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', SIMPAN.join('x'), '-framerate', String(FPS), '-i', 'pipe:0',
      '-filter_complex', `[0]vflip,format=yuvj444p,split=${saja ? 2 : 3}${saja ? '' : '[v]'}[f][s];[s]${saring}scale=640:-1,tile=3x${petak / 3}[l]`, ...keluaran], { stdio: ['pipe', 'inherit', 'inherit'] });
    ff.stdin.on('error', () => {}); // ffmpeg yang mati dilaporkan lewat kode keluarnya
    const selesai = once(ff, 'close');
    const mulai = performance.now();
    let tahap;
    for (let i = awal; i < frame; i += POTONG) tahap = await h.evaluate((a, b) => window.__rekamFrame(a, b), i, Math.min(frame, i + POTONG));
    ff.stdin.end();
    const halaman = performance.now() - mulai;
    await tutup(n); // sisa enkode berjalan selagi halaman ditutup
    const [kode] = await selesai;
    if (kode) throw new Error(`ffmpeg berhenti dengan kode ${kode}`);
    if (!saja) akhir.push((async () => {
      const [k2] = await once(spawn(FFMPEG, ['-v', 'error', '-y', '-i', utuh, '-c:v', 'libx264', '-threads', '4', '-crf', '18', '-pix_fmt', 'yuv420p', join(o.keluar, `${n}.mp4`)], { stdio: 'inherit' }), 'close');
      if (k2) throw new Error(`Enkode ${n} gagal dengan kode ${k2}`);
      rmSync(utuh);
    })());
    console.log(`[waktu] ${n} ${frame} frame ${(halaman / 1000).toFixed(1)} detik di halaman (${Object.entries({ ...tahap, 'tutup dan sisa ffmpeg': performance.now() - mulai - halaman }).map(([a, b]) => `${a} ${(b / 1000).toFixed(1)}`).join(', ')})`);
    if (saja) for (let i = Math.ceil(frame / tiap) - 1; i > 0; i--) renameSync(join(folder, `f${String(i).padStart(5, '0')}.jpg`), join(folder, `f${String(i * tiap).padStart(5, '0')}.jpg`));
    console.log(join(o.keluar, `${n}.jpg`));
  }
});
penerima.close();
await Promise.all(akhir);
