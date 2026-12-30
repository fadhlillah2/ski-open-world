#!/usr/bin/env python3
"""Buku pesanan memori bersama di cgroup sesi; dipakai lewat alat/berat.sh dan alat/chrome.mjs.

pesanan.py <MB puncak> -- perintah ...  memesan, menunggu muat, lalu menjadi perintah itu (pid tetap)
pesanan.py --chrome                     memesan jatah Chrome, mencetak "dapat", memegangnya sampai stdin tutup
Semua job non-Chrome berbagi JATAH - CHROME; yang lebih besar dari itu hanya jalan sendirian, tanpa Chrome jalan atau antre.
Pesanan lepas sendiri saat pid-nya mati. SKI_PRIORITAS=1 mendahului pemohon biasa yang masih menunggu.
"""
import fcntl
import json
import os
import re
import select
import signal
import sys
import time
from pathlib import Path

DIR = Path(f'/tmp/ski-{os.getuid()}')
BUKU = DIR / 'ski-pesanan'
GPU = DIR / 'ski-gpu.lock'
BERAT = DIR / 'ski-berat.lock'
JATAH = 3600
CADANGAN = 200
CHROME = 2400
KUOTA = JATAH - CHROME  # untuk semua job non-Chrome, supaya giliran Chrome berikutnya selalu muat
BATAS_CHROME = 15 * 60


def kunci(berkas, mode):
    """fd yang memegang flock, atau None bila sedang dipegang pihak lain."""
    fd = os.open(berkas, os.O_RDWR | os.O_CREAT, 0o600)
    try:
        fcntl.flock(fd, mode)
        return fd
    except BlockingIOError:
        os.close(fd)
        return None


def lepas(fd):
    if fd is not None:
        os.close(fd)


def waktu_mulai(pid):
    """Pembeda pid yang dipakai ulang; None bila proses mati atau zombi."""
    try:
        isi = Path(f'/proc/{pid}/stat').read_text().rpartition(')')[2].split()
    except (FileNotFoundError, ProcessLookupError):
        return None
    return None if isi[0] in 'ZX' else isi[19]


def memori():
    """(sisa, batas) MB, atau None bila tak ada cgroup v2 berbatas memori (mesin lain)."""
    try:
        jalur = re.search(r'^0::(.*)$', Path('/proc/self/cgroup').read_text(), re.M)
        if not jalur:
            return None
        cgroup = Path('/sys/fs/cgroup' + jalur[1])
        batas = (cgroup / 'memory.max').read_text().strip()
        stat = dict(b.split() for b in (cgroup / 'memory.stat').read_text().splitlines())
    except FileNotFoundError:
        return None
    if batas == 'max':
        return None
    # Yang tak bisa dibuang kernel; shmem memuat buffer GPU Intel yang tak tampak di RSS.
    # slab_reclaimable (cache dentry/inode) termasuk di kernel tetapi dibuang saat perlu.
    terpakai = sum(int(stat[k]) for k in ('anon', 'shmem', 'kernel')) - int(stat['slab_reclaimable'])
    return (int(batas) - terpakai) >> 20, int(batas) >> 20


def tulis(t):
    baru = BUKU / '.baru'
    baru.write_text(json.dumps(t))
    baru.replace(BUKU / t['id'])


def baca():
    hidup = []
    for berkas in BUKU.glob('[0-9]*'):
        t = json.loads(berkas.read_text())
        if waktu_mulai(t['pid']) == t['mulai']:
            hidup.append(t)
        else:
            berkas.unlink()
    return hidup


def pemegang(jalan, gpu):
    """Daftar yang sedang jalan: pid, perintah, dan sudah berapa lama."""
    daftar = []
    for x in jalan:
        pid = x['pid']
        try:
            if x['chrome']:  # yang tercatat penjaganya; yang berguna skrip node induknya
                pid = int(Path(f'/proc/{pid}/stat').read_text().rpartition(')')[2].split()[1])
            perintah = Path(f'/proc/{pid}/cmdline').read_text().replace('\0', ' ').strip()[:160]
        except (FileNotFoundError, ProcessLookupError):
            perintah = 'sudah berhenti'
        # Pesanan yang masuk lewat versi lama tak mencatat sejak.
        lama = f", sudah {(time.time() - x['sejak']) / 60:.1f} menit" if 'sejak' in x else ''
        daftar.append(f"PID {pid} ({perintah}) {x['mb']} MB{lama}")
    if gpu is None and not any(x['chrome'] for x in jalan):
        daftar.append('Chrome cara lama')
    return 'dipegang ' + '; '.join(daftar) if daftar else 'belum ada yang jalan'


def boleh(t, semua, gpu, berat):
    """(masuk, giliran, keterangan); giliran = tinggal menunggu memori, bukan Chrome lain."""
    jalan = [x for x in semua if x['jalan']]
    antre = sorted((x for x in semua if not x['jalan']), key=lambda x: (not x['prioritas'], x['id']))
    chrome = next((x for x in antre if x['chrome']), None) if gpu is not None else None
    if t['chrome'] and t != chrome:
        urutan = [x['id'] for x in antre if x['chrome']].index(t['id']) + 1
        return False, False, f'Chrome, urutan ke-{urutan}, {pemegang(jalan, gpu)}'
    dipesan = sum(x['mb'] for x in jalan)
    # Masa peralihan: pemegang kunci GPU yang tak tercatat memakai kode lama, hitung sebagai Chrome.
    if gpu is None and not any(x['chrome'] for x in jalan):
        dipesan += CHROME
    job = sum(x['mb'] for x in jalan if not x['chrome'])
    ada_chrome = gpu is None or chrome is not None
    ukur = memori()

    def muat(x):
        if berat is None and not x['chrome']:
            return False
        kuota = x['chrome'] or job + x['mb'] <= KUOTA or not (jalan or ada_chrome)
        return ukur is None or (kuota and dipesan + x['mb'] <= JATAH and ukur[0] >= x['mb'] + CADANGAN)

    terisi, jatah = (dipesan, JATAH) if t['chrome'] else (job, KUOTA)
    ket = f"perlu {t['mb']} MB, dipesan {terisi} dari {jatah} MB" + (f', sisa nyata {ukur[0]} MB' if ukur else '')
    ket += f', {pemegang(jalan, gpu)}'
    if berat is None and not t['chrome']:
        ket += ', ski-berat.lock dipegang job cara lama'
    for x in antre:
        if x == t:
            return muat(t), True, ket
        if x['chrome'] and x != chrome:
            continue
        # Tempat Chrome terpisah dari tempat job, dan job di atas KUOTA toh menunggu semua Chrome habis.
        if not x['chrome'] and (t['chrome'] or ada_chrome and x['mb'] > KUOTA):
            continue
        if muat(x) or (x['prioritas'] and not t['prioritas']):
            break
        # Penyalip tak boleh memakan tempat yang ditunggu x, supaya pesanan besar tak tertunda terus.
        penyalip = sum(y['mb'] for y in jalan if y['id'] > x['id'] and not y['chrome'])
        if not x['chrome'] and penyalip + t['mb'] + x['mb'] > KUOTA:
            break
    return False, True, ket + ', ada yang lebih dulu'


def coba(t):
    """Satu percobaan masuk; pemeriksaan dan pencatatan atomik di bawah kunci buku."""
    buku = kunci(BUKU / '.kunci', fcntl.LOCK_EX)
    gpu = kunci(GPU, fcntl.LOCK_EX | fcntl.LOCK_NB)
    # Masa peralihan: job baru berbagi kunci berat, tetapi penunggu cara lama didahulukan agar tak telantar.
    antre_lama = re.search(rf'-> FLOCK .*:{BERAT.stat().st_ino} ', Path('/proc/locks').read_text()) if BERAT.exists() else None
    berat = None if antre_lama else kunci(BERAT, fcntl.LOCK_SH | fcntl.LOCK_NB)
    try:
        masuk, giliran, ket = boleh(t, baca(), gpu, berat)
        if masuk:
            # Kunci yang dipegang selama jalan: fd-nya sengaja dibiarkan terbuka.
            if t['chrome']:
                gpu = None
            else:
                os.set_inheritable(berat, True)
                berat = None
            t.update(jalan=True, sejak=time.time())
            tulis(t)
        return masuk, giliran, ket
    finally:
        lepas(berat)
        lepas(gpu)
        lepas(buku)


def pesan(mb, chrome):
    ukur = memori()
    if ukur and (mb > JATAH or mb + CADANGAN > ukur[1]):
        sys.exit(f'Pesanan {mb} MB tak akan pernah muat: jatah {JATAH} MB, batas cgroup {ukur[1]} MB')
    DIR.mkdir(mode=0o700, exist_ok=True)
    BUKU.mkdir(exist_ok=True)
    pid = os.getpid()
    t = {'pid': pid, 'mulai': waktu_mulai(pid), 'mb': mb, 'chrome': chrome,
         'prioritas': os.environ.get('SKI_PRIORITAS') == '1', 'jalan': False}
    buku = kunci(BUKU / '.kunci', fcntl.LOCK_EX)
    t['id'] = f'{time.monotonic_ns():020d}-{pid}'
    tulis(t)
    lepas(buku)
    sejak = kabar = None
    while True:
        masuk, giliran, ket = coba(t)
        if masuk:
            return
        kini = time.monotonic()
        sejak = (sejak or kini) if giliran else None
        if chrome and giliran and kini - sejak >= BATAS_CHROME:
            sys.exit(f'Memori tetap kurang sesudah {BATAS_CHROME} detik: {ket}')
        baru = giliran or re.sub(r', sudah [0-9.]+ menit', '', ket)
        if baru != kabar:
            print(f"Menunggu {'memori' if giliran else 'giliran'}: {ket} ...", file=sys.stderr, flush=True)
            kabar = baru
        if not chrome:
            time.sleep(0.5)
        elif select.select([0], [], [], 0.5)[0]:
            sys.exit(1)  # pemanggil mati selagi menunggu


def main():
    signal.signal(signal.SIGINT, signal.SIG_DFL)
    arg = sys.argv[1:]
    if arg == ['--chrome']:
        pesan(CHROME, True)
        print('dapat', flush=True)
        sys.stdin.read()
        return
    if len(arg) < 3 or not re.fullmatch('[1-9][0-9]{0,5}', arg[0]) or arg[1] != '--':
        print('Pakai: alat/berat.sh <MB puncak> -- perintah [argumen ...]', file=sys.stderr)
        sys.exit(2)
    pesan(int(arg[0]), False)
    for s in (signal.SIGPIPE, signal.SIGXFSZ):  # diabaikan Python, dan itu terwaris lewat exec
        signal.signal(s, signal.SIG_DFL)
    try:
        os.execvp(arg[2], arg[2:])
    except OSError as galat:
        print(f'{arg[2]}: {galat.strerror}', file=sys.stderr)
        sys.exit(127)


if __name__ == '__main__':
    main()
