import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Salinan server di folder sementara, supaya isi dan waktu berkas bisa diubah tanpa menyentuh public/ asli.
const dir = mkdtempSync('/var/tmp/ski-server-');
let server, port;

const nyalakan = (p, opsi = []) => spawn(process.execPath, [...opsi, join(dir, 'server.js')], { env: { ...process.env, PORT: p }, stdio: ['ignore', 'pipe', 'pipe'] });

// http.get, bukan fetch: fetch merapikan '..' sebelum dikirim.
const minta = (path, headers = {}) => new Promise((terima, tolak) => {
  get({ host: '127.0.0.1', port, path, headers }, async (res) => {
    let isi = '';
    for await (const x of res) isi += x;
    terima({ kode: res.statusCode, etag: res.headers.etag, cache: res.headers['cache-control'], isi });
  }).on('error', tolak);
});

before(async () => {
  copyFileSync(new URL('../server.js', import.meta.url), join(dir, 'server.js'));
  mkdirSync(join(dir, 'public'));
  mkdirSync(join(dir, 'node_modules/three'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  writeFileSync(join(dir, 'public/index.html'), 'halaman');
  writeFileSync(join(dir, 'node_modules/three/three.js'), 'tiga');
  const kosong = createServer().listen(0, '127.0.0.1');
  await once(kosong, 'listening');
  port = kosong.address().port;
  kosong.close();
  await once(kosong, 'close');
  server = nyalakan(port);
  await once(server.stdout, 'data');
});

after(() => {
  server?.kill();
  rmSync(dir, { recursive: true, force: true });
});

test('berkas yang belum berubah dibalas 304 tanpa isi', async () => {
  const awal = await minta('/');
  assert.equal(awal.kode, 200);
  assert.equal(awal.isi, 'halaman');
  assert.ok(awal.etag, 'tanpa ETag');
  for (const cocok of [awal.etag, `"lain", ${awal.etag}`]) {
    assert.deepEqual(await minta('/', { 'If-None-Match': cocok }), { ...awal, kode: 304, isi: '' });
  }
  assert.equal((await minta('/', { 'If-None-Match': '"lain"' })).isi, 'halaman');
});

test('berkas yang berubah dikirim ulang, juga bila ukurannya sama', async () => {
  const { etag } = await minta('/three/three.js');
  writeFileSync(join(dir, 'node_modules/three/three.js'), 'enam');
  utimesSync(join(dir, 'node_modules/three/three.js'), 1e9, 1e9);
  const baru = await minta('/three/three.js', { 'If-None-Match': etag });
  assert.equal(baru.kode, 200);
  assert.equal(baru.isi, 'enam');
  assert.notEqual(baru.etag, etag);
});

test('path di luar public dan three tetap ditolak, URL kepanjangan tidak ada', async () => {
  for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%2fserver.js', '/three/../../package.json', '/three/%2e%2e/%2e%2e/server.js', '/package.json', '/%00', '/%', '/tidak-ada', '/three/']) {
    assert.equal((await minta(path)).kode, 404, path);
  }
  assert.equal((await minta(`/${'a'.repeat(300)}`)).kode, 404, 'nama kepanjangan');
  assert.equal((await minta('/a'.repeat(3000))).kode, 404, 'path kepanjangan');
});

test('PORT tidak sah atau tidak diizinkan: satu kalimat, lalu keluar dengan galat', async () => {
  // Port berhak khusus berbeda per sistem, jadi penolakannya ditiru.
  writeFileSync(join(dir, 'tolak.mjs'), `import net from 'node:net';
    net.Server.prototype.listen = function () { process.nextTick(() => this.emit('error', Object.assign(new Error('listen EACCES'), { code: 'EACCES' }))); return this; };`);
  for (const [p, opsi] of [['abc'], ['99999'], ['80.5'], ['-1'], ['80', ['--import', pathToFileURL(join(dir, 'tolak.mjs')).href]]]) {
    const s = nyalakan(p, opsi);
    let galat = '';
    s.stderr.on('data', (x) => { galat += x; });
    const [kode] = await once(s, 'close');
    assert.equal(kode, 1, p);
    assert.match(galat, new RegExp(`^Port ${p} [^\\n]*PORT=[^\\n]*\\n$`));
  }
});

test('port terpakai: satu kalimat, lalu keluar dengan galat', async () => {
  const kedua = nyalakan(port);
  let galat = '';
  kedua.stderr.on('data', (x) => { galat += x; });
  const [kode] = await once(kedua, 'close');
  assert.equal(kode, 1);
  assert.match(galat, new RegExp(`^[^\\n]*${port}[^\\n]*PORT=[^\\n]*\\n$`));
});
