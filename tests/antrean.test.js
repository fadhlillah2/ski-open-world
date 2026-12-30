import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Penjaga dan Chrome diganti skrip kecil supaya test ini tak ikut antre dan tak memakai GPU.
test('giliran Chrome lewat batas: keluar dengan galat, Chrome mati, pesanan lepas', (t) => {
  const dir = mkdtempSync('/var/tmp/ski-antrean-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const skrip = (nama, isi) => {
    writeFileSync(join(dir, nama), `#!/bin/sh\n${isi}\n`);
    chmodSync(join(dir, nama), 0o755);
  };
  skrip('python3', `echo dapat; cat; touch ${dir}/lepas`);
  skrip('chrome', `echo $$ > ${dir}/pid; exec sleep 60`);
  const kode = `import { denganChrome } from ${JSON.stringify(new URL('../alat/chrome.mjs', import.meta.url).href)};
    await denganChrome({ executablePath: '${dir}/chrome' }, () => {});`;
  const hasil = spawnSync(process.execPath, ['--input-type=module', '-e', kode], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, SKI_MENIT: '0.02' }, encoding: 'utf8', timeout: 20000,
  });
  assert.ifError(hasil.error); // tenggat 20 detik: puppeteer juga keluar dengan kode 1 saat dihentikan
  assert.equal(hasil.status, 1);
  assert.match(hasil.stderr, /lewat batas 0\.02 menit/);
  const pid = readFileSync(join(dir, 'pid'), 'utf8').trim();
  // Keduanya menyusul sesaat sesudah node keluar.
  const tenggat = Date.now() + 5000;
  while (Date.now() < tenggat && (existsSync(`/proc/${pid}`) || !existsSync(join(dir, 'lepas')))) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
  assert.ok(!existsSync(`/proc/${pid}`), 'Chrome masih hidup');
  assert.ok(existsSync(join(dir, 'lepas')), 'pesanan belum lepas');
});

// Aturan masuk dijalankan atas buku tiruan: "nama:MB" datang, "nama:MB!" berprioritas, "-nama" selesai; hasilnya yang sedang jalan.
const PESANAN = fileURLToPath(new URL('../alat/pesanan.py', import.meta.url));
const SIMULASI = `
import importlib.util, json, sys
spek = importlib.util.spec_from_file_location('pesanan', sys.argv[1])
m = importlib.util.module_from_spec(spek); spek.loader.exec_module(m)
m.memori = lambda: (4096, 4096)
semua = []
for i, k in enumerate(sys.argv[2:]):
    if k[0] == '-':
        semua = [t for t in semua if t['nama'] != k[1:]]
    else:
        nama, mb = k.rstrip('!').split(':')
        semua.append({'pid': 0, 'mb': int(mb), 'chrome': nama.startswith('chrome'), 'prioritas': k[-1] == '!', 'jalan': False, 'id': f'{i:03d}', 'nama': nama})
    berubah = True
    while berubah:
        berubah = False
        for t in semua:
            gpu = None if any(x['chrome'] and x['jalan'] for x in semua) else 1
            if not t['jalan'] and m.boleh(t, semua, gpu, 1)[0]:
                t['jalan'] = berubah = True
print(' '.join(t['nama'] for t in semua if t['jalan']))
`;
const jalan = (...kejadian) => {
  const hasil = spawnSync('python3', ['-I', '-B', '-c', SIMULASI, PESANAN, ...kejadian], { encoding: 'utf8' });
  assert.equal(hasil.status, 0, hasil.stderr);
  return hasil.stdout.trim();
};

test('job tak pernah memakan tempat Chrome, kapan pun mulainya', () => {
  assert.equal(jalan('a:450', 'b:450', 'c:450', 'chrome:2400', 'd:350', 'e:300'), 'a b chrome e');
  assert.equal(jalan('a:450', 'b:450', 'c:450', 'chrome:2400', 'chrome2:2400', '-chrome'), 'a b chrome2');
  assert.equal(jalan('a:800', 'b:1000', 'c:300', 'chrome:2400'), 'a chrome', 'job yang antre tak menahan Chrome');
  assert.equal(jalan('a:800', 'b:1000!', 'chrome:2400'), 'a chrome', 'job berprioritas yang menunggu job lain juga tidak');
});

test('job di atas 1200 MB hanya jalan sendirian', () => {
  assert.equal(jalan('besar:1330', 'a:100'), 'besar');
  assert.equal(jalan('a:100', 'besar:1330'), 'a');
  assert.equal(jalan('a:100', 'besar:1330', 'b:100', '-a'), 'besar', 'yang kecil tak menyalip terus');
  assert.equal(jalan('chrome:2400', 'besar:1330', 'a:100'), 'chrome a', 'yang kecil tak ikut menunggu Chrome');
  assert.equal(jalan('a:100', 'besar:1330!', 'chrome:2400', '-a'), 'chrome', 'tak saling tunggu dengan Chrome');
  assert.equal(jalan('a:100', 'besar:1330!', 'chrome:2400', '-a', '-chrome'), 'besar');
});

test('job yang menunggu tak disalip terus oleh yang lebih kecil', () => {
  assert.equal(jalan('a:800', 'b:1000', 'c:300'), 'a');
  assert.equal(jalan('a:800', 'b:1000', 'c:300', '-a'), 'b');
});
