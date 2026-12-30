"""Rancangan resor Gunung Arunika: titik arah jalur, plaza, lift. Koordinat dunia (x timur, z selatan)."""

# plaza: nama -> (x, z, jari-jari datar m)
PLAZA = {
    "puncak": (-1550, -556, 42),
    "punggungan": (-630, -1078, 30),
    "tengah": (330, -230, 46),
    "tarik_atas": (-650, 690, 22),
    "tarik_bawah": (64, 788, 36),
    "dasar": (1646, 505, 58),
}

# mulut antrean yang jadi titik terendah plaza cekung, supaya pemain meluncur masuk dari segala arah
MULUT = {"tarik_bawah": (62, 788), "dasar": (1668, 513)}

# tingkat -> (kemiringan sasaran rute, lebar toleransi, min, maks profil)
TINGKAT = {
    "hijau": (0.13, 0.09, 0.055, 0.25),
    "biru": (0.21, 0.10, 0.07, 0.36),
    "merah": (0.33, 0.13, 0.09, 0.52),
    "hitam": (0.45, 0.25, 0.09, 0.80),
}

# titik arah menuntun pencari rute di dalam tabung selebar 'tabung' m; 'lebar' = lebar jalur giling
JALUR = [
    dict(id=3, nama="Arunika", tingkat="biru", maks=0.40, lebar=(38, 56), tabung=110,
         titik=[(-1558, -584), (-1540, -720), (-1360, -880), (-1130, -1030), (-930, -1070), (-880, -850), (-780, -620),
                (-600, -520), (-400, -330), (-140, -190), "tengah"]),
    dict(id=7, nama="Elang", tingkat="merah", lebar=(42, 60), tabung=110,
         titik=["punggungan", (-590, -900), (-420, -780), (-200, -600), (20, -450), "tengah"]),
    dict(id=1, nama="Embun", tingkat="hijau", lebar=(34, 52), sempit=(-2, -1, 70, 120, 30), tabung=(9, 9, 16, 40, 30, 24, 24, 60, 130, 130, 130, 130),
         titik=["tarik_atas", (-610, 668), (-540, 660), (-420, 653), (-200, 628), (10, 688), (105, 735), (215, 800), (400, 840), (800, 790), (1200, 800),
                (1420, 690), (1628, 534)]),
    dict(id=2, nama="Kelana", tingkat="hijau", maks=0.27, lebar=(28, 46), tabung=(75, 75, 40, 14, 14, 14, 40) + (75,) * 18,
         titik=["punggungan", (-740, -1130), (-750, -1210), (-705, -1270), (-692, -1325), (-655, -1370), (-600, -1398), (-520, -1410), (-440, -1400),
                (-280, -1410), (-130, -1340), (-20, -1390), (150, -1480), (420, -1380), (610, -1215),
                (700, -1140), (775, -1010), (880, -1045), (1000, -1085), (1130, -1055), (1225, -950), (1240, -780), (1330, -420), (1430, 0), (1520, 280), (1648, 476)]),
    dict(id=5, nama="Cemara", tingkat="biru", lebar=(28, 42), tabung=170,
         titik=["tengah", (620, -260), (880, -280), (1060, -80), (1200, 150), (1240, 270), (1400, 350), (1530, 405), (1638, 480)]),
    dict(id=6, nama="Punggung Naga", tingkat="merah", lebar=(32, 48), tabung=100,
         titik=[(-1574, -526), (-1590, -476), (-1665, -410), (-1765, -250), (-1690, 60), (-1450, 330), (-1080, 520), "tarik_atas"]),
    dict(id=4, nama="Lembah Sunyi", tingkat="biru", maks=0.38, lebar=(32, 50), tabung=(140, 140, 140, 140, 140, 140, 100, 36, 24),
         titik=[("Punggung Naga", 0.24), (-1760, 260), (-1720, 460), (-1600, 680), (-1300, 860), (-900, 1000), (-500, 930),
                (-150, 940), (10, 865), (84, 812)]),
    dict(id=8, nama="Gelombang", tingkat="hitam", lebar=(30, 42), tabung=80,
         titik=[(-1566, -524), (-1610, -430), (-1540, -200), (-1350, 60), (-1000, 210), (-700, 330), (-400, 430),
                (-80, 560), (10, 690), (80, 770)]),
    dict(id=9, nama="Celah Batu", tingkat="hitam", lebar=(14, 40), sempit=(80, 110, 300, 335, 15), tabung=70, alami=True,
         titik=[(-1534, -582), (-1480, -560), (-1400, -518), (-1250, -440), (-1060, -330), (-860, -220), (-690, -50), (-480, 0),
                (-260, -90), "tengah"]),
    dict(id=0, nama="_Tarik", tingkat="biru", lebar=(8, 8), tabung=20, lurus=True, titik=[(-624, 691), (42, 785)]),
    dict(id=10, nama="Taman", tingkat="biru", lebar=(44, 50), tabung=20, taman=True,
         titik=["tarik_atas", (-560, 760), (-60, 850), (72, 812)]),
]

# taman medan: s = jarak dari awal jalur Taman ke bibir/tengah fitur, u = geser ke kanan arah laju
KICKER = [
    dict(nama="Kecil 1", garis="kecil", s=125, u=-13, meja=4.5, lepas=14, darat=25, jari=13, setengah=1.9),
    dict(nama="Kecil 2", garis="kecil", s=265, u=-13, meja=5.5, lepas=15, darat=26, jari=14, setengah=2.0),
    dict(nama="Kecil 3", garis="kecil", s=355, u=-13, meja=6.0, lepas=14, darat=26, jari=14, setengah=2.1),
    dict(nama="Sedang 1", garis="sedang", s=338, u=11, meja=7.0, lepas=18, darat=28, jari=18, setengah=2.8),
    dict(nama="Sedang 2", garis="sedang", s=440, u=11, meja=11.0, lepas=18, darat=30, jari=20, setengah=3.0),
]
REL = [
    dict(nama="Boks landai", jenis="box", s=190, u=-13, panjang=6.0, lebar=0.6, tinggi=0.35),
    dict(nama="Rel lurus", jenis="rail", s=112, u=11, panjang=7.0, lebar=0.12, tinggi=0.45),
    dict(nama="Boks panjang", jenis="box", s=308, u=-13, panjang=10.0, lebar=0.5, tinggi=0.4),
    dict(nama="Rel turun", jenis="rail", s=215, u=11, panjang=9.0, lebar=0.12, tinggi=0.40),
]
QUARTER = dict(nama="Quarterpipe", s=560, u=17, tinggi=3.0, jari=4.4, setengah=6.5)
MOGUL = dict(jalur="Gelombang", s=(290, 510), jarak=2.9, lonjong=1.4, tinggi=1.3)  # jarak rata-rata melintang, dikali lonjong searah lereng
CELAH = dict(jalur="Celah Batu", s=(95, 330), lorong=(92, 112, 172, 196), kotak=(-1496, -1060, -680, -240))

# ujung jalur di plaza stasiun digeser per jalur supaya tidak lewat di bawah kabin yang masih rendah
# roda besar tiap stasiun; bentang = (sasaran, terpanjang) jarak menara; arah turun relatif terhadap arah naik
LIFT = [
    dict(id="gondola", nama="Gondola Arunika", jenis="gondola", bawah=(1656, 509), atas=(-1562, -553), kecepatan=7.0,
         bentang=(210, 640), koridor=11, belok=-1.2, pelataran=((-26, 22), (-36, 14)), keruk=62),
    dict(id="kursi", nama="Kursi Elang", jenis="kursi", bawah=(342, -266), atas=(-612, -1092), kecepatan=5.0,
         bentang=(85, 170), koridor=10, belok=0.5, pelataran=((-22, 22), (-16, 14)), keruk=48),
    dict(id="tarik", nama="Tarik Taman", jenis="tarik", bawah=(42, 785), atas=(-624, 691), kecepatan=3.0,
         bentang=(75, 110), koridor=6, belok=0.3, pelataran=((-22, 16), (-16, 14))),
]
