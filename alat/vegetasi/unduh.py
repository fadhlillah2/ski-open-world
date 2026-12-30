"""Mengunduh aset CC0 Poly Haven ke DIR/<nama>/. Pakai: python3 -I unduh.py DIR nama:resolusi[:peta,peta] ..."""
import json, os, sys, urllib.request

def ambil(url):
    minta = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    return urllib.request.urlopen(minta, timeout=120).read()

dir_ = sys.argv[1]
for arg in sys.argv[2:]:
    nama, res, *peta = arg.split(':')
    data = json.loads(ambil(f'https://api.polyhaven.com/files/{nama}'))
    if peta:
        berkas = {}
        for p in peta[0].split(','):
            jenis = data[p][res]
            f = jenis.get('png') if p in ('Displacement',) else jenis.get('jpg')
            f = f or jenis.get('jpg') or jenis['png']
            berkas[os.path.basename(f['url'])] = f['url']
    else:
        g = data['gltf'][res]['gltf']
        berkas = {os.path.basename(g['url']): g['url'], **{k: v['url'] for k, v in g['include'].items()}}
    for rel, url in berkas.items():
        tujuan = os.path.normpath(os.path.join(dir_, nama, rel))
        assert tujuan.startswith(os.path.normpath(dir_) + os.sep)
        if os.path.exists(tujuan):
            continue
        os.makedirs(os.path.dirname(tujuan), exist_ok=True)
        isi = ambil(url)
        with open(tujuan, 'wb') as f:
            f.write(isi)
        print(tujuan, len(isi))
