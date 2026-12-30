// Skenario rekam: jalur (nama), s = 0..1 sepanjang jalur, cuaca, gaya pilot, dan lama pemanasan (detik) sebelum rekaman.
// benih di gaya hanya mengganti irama belokan; dipasang supaya klip yang ditonton berdampingan tidak berbelok serentak. Tanpa itu, benihnya ikut urutan di daftar ini, jadi klip baru ditaruh paling bawah.
// pakaian: paket dari menu Pakaian, atau warna { jaket, celana, helm } dari menu yang sama. Jaket dan celana sama-sama gelap paling banyak di sepertiga klip: kain hitam menghapus lipatan.
export const SKENARIO = {
  'arunika-pagi': { jalur: 'arunika', s: 0.05, cuaca: 'pagi', gaya: { jenis: 'panjang' }, pakaian: 'merahArang' },
  'elang-senja': { jalur: 'elang', s: 0.72, cuaca: 'senja', gaya: { jenis: 'panjang', kecepatan: 15 }, pakaian: 'biruKrem' },
  'cemara-pagi': { jalur: 'cemara', s: 0.88, cuaca: 'pagi', gaya: { jenis: 'campur' }, pakaian: { jaket: '#e9ebea', celana: '#1e5aa8', helm: '#1c1f22' } },
  'cemara-salju': { jalur: 'cemara', s: 0.74, cuaca: 'salju', gaya: { jenis: 'campur', benih: 41 }, pakaian: 'abuMarun' },
  'embun-mendung': { jalur: 'embun', s: 0.4, cuaca: 'mendung', gaya: { jenis: 'pendek', benih: 40 }, pakaian: 'langitMerah' },
  'naga-pagi': { jalur: 'punggung-naga', s: 0.05, cuaca: 'pagi', gaya: { jenis: 'panjang', benih: 50 }, pakaian: 'kuningBiru' },
  'gelombang-pagi': { jalur: 'gelombang', s: 0.88, cuaca: 'pagi', gaya: { jenis: 'pendek', benih: 55 }, pakaian: 'hitamBata' },
  'celah-mendung': { jalur: 'celah-batu', s: 0.024, cuaca: 'mendung', panas: 2.5, gaya: { jenis: 'pendek' }, pakaian: 'oranyeBiru' },
  'kelana-senja': { jalur: 'kelana', s: 0.58, cuaca: 'senja', gaya: { jenis: 'campur', benih: 63 }, pakaian: 'zaitunPasir' },
  'embun-salju': { jalur: 'embun', s: 0.42, cuaca: 'salju', gaya: { jenis: 'panjang' }, pakaian: 'pasirZaitun' },
  'taman-pagi': { jalur: 'taman', s: 0.69, cuaca: 'pagi', gaya: { jenis: 'pendek' }, pakaian: { jaket: '#c4202b', celana: '#8d9499', helm: '#e9ebea' } },
  'elang-mendung': { jalur: 'elang', s: 0.8, cuaca: 'mendung', gaya: { jenis: 'pendek', benih: 70 }, pakaian: { jaket: '#e2711d', celana: '#1c1f22', helm: '#1c1f22' } },
  'kelana-salju': { jalur: 'kelana', s: 0.52, cuaca: 'salju', gaya: { jenis: 'pendek' }, pakaian: { jaket: '#1f8a9c', celana: '#1d2f4f', helm: '#1c1f22' } },
  'arunika-senja': { jalur: 'arunika', s: 0.6, cuaca: 'senja', gaya: { jenis: 'campur' }, pakaian: { jaket: '#1e5aa8', celana: '#8d9499', helm: '#e9ebea' } },
  'embun-senja': { jalur: 'embun', s: 0.92, cuaca: 'senja', gaya: { jenis: 'campur' }, pakaian: { jaket: '#7a2e4d', celana: '#e9ebea', helm: '#e9ebea' } },
  // naik lift: antre dari mulut antrean lalu rekam sesudah `panas` detik; tengok = pandangan awal perekam
  'kursi-pagi': { lift: 'kursi', cuaca: 'pagi', panas: 75, tengok: 'teman' },
  'gondola-senja': { lift: 'gondola', cuaca: 'senja', panas: 70 },
  'tarik-pagi': { lift: 'tarik', cuaca: 'pagi', panas: 45, tengok: 'teman' },
  'antre-pagi': { lift: 'kursi', cuaca: 'pagi', panas: 8 },
  // main sungguhan: tombol = [detik sejak rekaman mulai, tombol, lama tekan]
  'tombol-kelana': { detik: 8, jalur: 'kelana', s: 0.5, cuaca: 'pagi', panas: 0, laju: 9, tombol: [[0, 'KeyD', 1.3], [1.7, 'KeyA', 1.5], [3.6, 'KeyD', 0.5], [4.3, 'KeyA', 0.5], [5, 'KeyD', 0.9], [6.1, 'KeyS', 1.6]] },
  // fitur taman: pemain mulai `mundur` meter sebelum bibirnya
  'lompat-pagi': { detik: 6, fitur: 't5', mundur: 36, laju: 11, cuaca: 'pagi', panas: 0, tombol: [[0, 'KeyW', 2.8], [1.6, 'Space', 1.25], [2.85, 'KeyD', 0.45], [3.1, 'KeyJ', 0.7]] },
  'rel-pagi': { detik: 5, fitur: 't9', mundur: 14, laju: 6, cuaca: 'pagi', panas: 0, tombol: [[0, 'KeyW', 1.8], [1, 'Space', 0.8], [2.25, 'KeyD', 0.35]] },
  // satu putaran utuh tanpa potongan: turun, antre, naik (bagian tengah dipercepat seperti pemain menahan maju), lalu turun lewat jalur lain
  putaran: { detik: 130, jalur: 'elang', lanjut: 'kelana', s: 0.84, cuaca: 'pagi', gaya: { jenis: 'campur' }, percepatLift: 45 },
  'putaran-gondola': { detik: 195, jalur: 'embun', lanjut: 'arunika', s: 0.95, cuaca: 'senja', gaya: { jenis: 'campur' }, percepatLift: 45, pakaian: 'zaitunPasir' },
  'putaran-tarik': { detik: 135, jalur: 'taman', lanjut: 'taman', s: 0.8, cuaca: 'pagi', gaya: { jenis: 'campur' }, percepatLift: 45, pakaian: 'langitMerah' },
  'balap-naga': { detik: 7, balapan: 'naga', cuaca: 'pagi', panas: 4, tombol: [[0, 'ShiftLeft', 3], [2.2, 'KeyW', 6]] },
  'gondola-pagi': { lift: 'gondola', cuaca: 'pagi', panas: 70 },
  'gondola-antre': { lift: 'gondola', cuaca: 'pagi', panas: 14 },
  'arunika-mendung': { jalur: 'arunika', s: 0.16, cuaca: 'mendung', gaya: { jenis: 'campur', benih: 43 }, pakaian: { jaket: '#1e5aa8', celana: '#8d9499', helm: '#e9ebea' } },
  'lembah-salju': { jalur: 'lembah', s: 0.94, cuaca: 'salju', gaya: { jenis: 'campur', benih: 44 }, pakaian: 'pasirZaitun' },
  'naga-senja': { jalur: 'punggung-naga', s: 0.75, cuaca: 'senja', gaya: { jenis: 'campur', benih: 71 }, pakaian: 'hijauArang' },
};
