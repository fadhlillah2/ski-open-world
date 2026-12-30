# Ski open-world Gunung Arunika

Game ski di satu gunung utuh. Turun lewat jalur mana pun, antre dan naik lift di bawah, lalu turun lagi lewat jalur lain, tanpa layar loading sesudah muat awal. Gunungnya fiksi, bentuknya diolah dari data elevasi swisstopo. Kameranya teman yang ikut berski di belakang pemain sambil merekam.

Main langsung di https://fadhlillah2.github.io/ski-open-world/. Butuh komputer dengan keyboard dan browser dengan WebGL2; unduhan awalnya sekitar 75 MB.

An open-world ski mountain built with Three.js on real Swiss elevation data. Ride the lifts, enter races, and ski the terrain park. Needs a desktop with a keyboard. The first load is about 75 MB. The in-game text is in English or Indonesian; it follows your browser and can be changed in the pause menu.

## Menjalankan

Butuh Node 20 atau lebih baru dan browser dengan WebGL2.

    npm install
    npm start

Buka http://127.0.0.1:3212/. Port lain: `PORT=8080 npm start`, atau di Windows `cmd /c "set PORT=8080&& npm start"`.

Untuk bermain saja cukup `npm install --omit=dev`; paket dev dipakai alat rekam di `alat/` dan satu test.

## Kendali

Controller bertata letak standar (Xbox, PlayStation) langsung terbaca, dan petunjuk tombol di layar ikut perangkat yang terakhir disentuh. Di PlayStation, A/B/X/Y berarti silang, lingkaran, kotak, segitiga.

| Aksi                                  | Keyboard            | Controller                  |
| ------------------------------------- | ------------------- | --------------------------- |
| Belok; putar di udara dan di atas rel | A D atau kiri kanan | stik kiri, tombol arah      |
| Maju: mendorong, lalu jongkok         | W atau atas         | RT                          |
| Rem                                   | S atau bawah        | LT                          |
| Lompat, tahan untuk tenaga            | Spasi               | A                           |
| Salto depan, belakang di udara        | W, S                | stik kiri ke depan, belakang |
| Dorong dengan tongkat                 | Shift               | X                           |
| Pegang ski: mute, safety, japan, tail | J K L I atau Z X C V | X, Y, B, RB                |
| Naik atau batal lift, mulai balapan   | E atau Enter        | Y                           |
| Berdiri lagi di jalur                 | R                   | tombol arah bawah           |
| Peta                                  | M atau Tab          | View                        |
| Mode film (sembunyikan tampilan)      | H                   | tombol arah atas            |
| Jeda                                  | Esc                 | Menu                        |
| Arah pandang                          | seret mouse         | stik kanan                  |

- Di lift, tahan maju untuk mempercepat antrean dan perjalanan.
- Di menu dan peta: panah atau WASD, Enter atau Spasi memilih, Esc kembali. Di controller: stik atau tombol arah, A, B.
- Di peta, Q dan E (LB dan RB di controller) berpindah antara daftar jalur, lift, dan balapan.
- Mode foto: panah atau WASD memutar kamera, Q mundur, E maju, Enter menyimpan. Di controller: stik kanan, LT dan RT, A.
- Tombol bisa dipetakan ulang di menu Kendali. Bantuan belok, guncangan kamera, blur, dan ukuran teks ada di menu Kenyamanan.
- Teks game tersedia dalam bahasa Indonesia dan Inggris. Awalnya mengikuti bahasa browser, dan bisa diganti di menu Bahasa / Language; pilihan baru berlaku sesudah halaman dimuat ulang.

## Isi gunung

- Sepuluh jalur. Hijau: Embun, Kelana. Biru: Arunika, Lembah Sunyi, Cemara, Taman. Merah: Punggung Naga, Elang. Hitam: Gelombang (mogul) dan Celah Batu (freeride).
- Tiga lift: Gondola Arunika, Kursi Elang, dan Tarik Taman (T-bar).
- Taman medan di jalur Taman: lima kicker, dua rel, dua boks, dan satu quarterpipe. Putaran, salto, pegang ski, dan slide dinilai; jatuh menggugurkan nilainya.
- Tiga balapan: Slalom Raksasa Elang, Slalom Arunika, dan Adu Cepat Punggung Naga melawan empat pembalap. Mulai dari menu atau dengan meluncur ke gerbang start lalu menekan E atau Y. Gerbang yang terlewat membuat hasil tidak sah. Waktu terbaik dan bayangannya disimpan di browser.
- Empat kondisi yang bisa diganti saat main di menu Cuaca: cerah pagi, senja, mendung berkabut, hujan salju. Pemain ski lain lebih sedikit saat cuaca buruk.

## Mutu gambar

Ringan, Sedang, Tinggi (bawaan), dan Ultra di menu Mutu gambar. Pilihan baru berlaku sesudah halaman dimuat ulang. Kecuali di Ultra, resolusi gambar turun sendiri saat berat dan naik lagi saat ringan.

Rupanya dipilih terpisah di menu Rupa gambar dan langsung berganti. Bawaannya Kamera saku: gambar dilunakkan, diberi derau, dan dikompresi seperti video kamera saku lama, seolah direkam teman yang meluncur di belakangmu. Pilihan lainnya Jernih: tajam dan bersih, tanpa rupa rekaman.

## Test

    npm test
    node --test --test-concurrency=1 tests/lift.test.js

Semua test jalan di Node tanpa browser, sesudah `npm install` lengkap. Yang terlama memutar simulasi sepuluh menit dan tiga putaran penuh, jadi seluruhnya bisa sampai 20 menit. Di Windows, menjalankan test butuh Node 22 atau lebih baru; bermain tidak. `tests/antrean.test.js` memeriksa antrean Chrome milik alat rekam dan hanya jalan di Linux dengan Python 3.

## Hasil uji

Diuji di laptop dengan Intel Core i5-13420H dan grafis terintegrasi Intel UHD Graphics, pada 1280x720 dan mutu Tinggi.

- **Kelancaran:** 30 gambar per detik yang stabil (95 persen gambar tepat waktu) di jalur Cemara, Elang, dan Gelombang, di kampung bawah, dan di antrean Kursi Elang. Antrean gondola juga begitu selama laptop tidak sibuk, tetapi tersendat saat program lain memakai sebagian besar CPU. Mutu yang lebih rendah meringankan GPU di antrean gondola: dari sekitar 27 ms per gambar menjadi 20 ms di Sedang dan 18 ms di Ringan.
- **Memori:** sekitar 2 GB sesudah 15 menit bermain dengan ketiga lift dan keempat cuaca, dengan puncak 2,3 GB saat memuat.
- **Kemiripan dengan rekaman asli:** dua panel terpisah, masing-masing 18 juri AI baru, menilai lembar bingkai dari klip game dan klip ski asli tanpa tahu mana yang mana. Klip game ditebak asli 27 dari 36 kali (75 persen) di panel pertama dan 22 dari 36 kali (61 persen) di panel kedua. Klip asli selalu ditebak asli.

Batas penilaian juri: yang dilihat bingkai diam berurutan, bukan video yang diputar. Semua klip game memakai rupa Kamera saku, dan titik pengambilannya dipilih. Satu dari dua belas adegan, Cemara saat cerah pagi, selalu ketahuan sebagai game.

## Menerbitkan

    npm ci --omit=dev
    alat/situs.sh situs

`alat/situs.sh` menyalin `public/` tanpa halaman uji, ditambah three (modul inti dan `examples/jsm`), ke folder yang belum ada atau masih kosong. Hasilnya berkas statis yang jalan di sub-alamat mana pun.

Tiap push ke `main` menjalankan `.github/workflows/pages.yml`, yang menyusun situs dengan cara yang sama lalu menerbitkannya ke GitHub Pages. Sumber Pages di setelan repo harus "GitHub Actions". Test tidak dijalankan di sana, jadi jalankan dulu sebelum push.

## Sumber aset

Asal dan lisensi tiap aset ada di `public/aset/SUMBER.md`.
