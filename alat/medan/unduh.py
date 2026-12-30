"""unduh.py koleksi res folder E0 N0 E1 N1 (km LV95) : ambil ubin 1 km terbaru lewat STAC swisstopo"""
import sys,json,urllib.request,os,re,time
from concurrent.futures import ThreadPoolExecutor
from rasterio.warp import transform_bounds
kol,res,fol=sys.argv[1:4]; e0,n0,e1,n1=map(int,sys.argv[4:8]); os.makedirs(fol,exist_ok=True)
b=transform_bounds('EPSG:2056','EPSG:4326',e0*1000+50,n0*1000+50,e1*1000-50,n1*1000-50)
u=f'https://data.geo.admin.ch/api/stac/v1/collections/{kol}/items?limit=100&bbox='+','.join(f'{x:.6f}' for x in b)
best={}
while u:
    for k in range(5):
        try: d=json.load(urllib.request.urlopen(u,timeout=60)); break
        except Exception as x: time.sleep(3)
    for f in d['features']:
        m=re.search(r'_(\d{4})_(\d+)-(\d+)$',f['id'])
        if not m: continue
        y,e,n=map(int,m.groups())
        if not(e0<=e<e1 and n0<=n<n1): continue
        for a in f['assets'].values():
            if a['href'].endswith('.tif') and f'_{res}_2056' in a['href'] and y>best.get((e,n),(0,))[0]: best[e,n]=(y,a['href'])
    u=next((l['href'] for l in d['links'] if l['rel']=='next'),None)
def ambil(k):
    p=f'{fol}/{k[0]}-{k[1]}.tif'
    if os.path.exists(p): return
    for i in range(5):
        try:
            open(p+'.part','wb').write(urllib.request.urlopen(best[k][1],timeout=300).read()); os.rename(p+'.part',p); return
        except Exception as x: time.sleep(2+3*i)
    print('gagal',k)
with ThreadPoolExecutor(6) as ex: list(ex.map(ambil,best))
kur=[(e,n) for e in range(e0,e1) for n in range(n0,n1) if (e,n) not in best]
print(len(best),'ubin; tak ada:',kur,'tahun',sorted({v[0] for v in best.values()}))
