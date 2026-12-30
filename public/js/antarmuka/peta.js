// Peta jalur: panorama di kanvas, jalur dan lift sebagai SVG di atasnya, daftar yang bisa dipilih di kiri.
import { t } from './bahasa.js';
import { elemen, fokus, geserFokus, tulis } from './fokus.js';
import { meter, waktu } from './format.js';
import { TINGKAT, aman, cakram, gambar, ikonMedali, ikonNav } from './ikon.js';
import { LEBAR, TINGGI, buatProyeksi, lukisPanorama, tataPeta } from './panorama.js';
import { bacaWaktu, medaliUntuk } from './setelan.js';
import { ACUAN } from '../balap/acuan.js';

const jenisLift = (jenis) => ({ gondola: t('Gondola'), kursi: t('Lift kursi'), tarik: t('Lift tarik') })[jenis];

function garisHalus(titik) {
  let d = `M${titik[0][0].toFixed(1)} ${titik[0][1].toFixed(1)}`;
  for (let i = 1; i < titik.length - 1; i++) {
    const [x, y] = titik[i];
    d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + titik[i + 1][0]) / 2).toFixed(1)} ${((y + titik[i + 1][1]) / 2).toFixed(1)}`;
  }
  const u = titik.at(-1);
  return `${d}L${u[0].toFixed(1)} ${u[1].toFixed(1)}`;
}

export function buatPeta({ masukan, simpan, saat }) {
  const akar = elemen(`<section class="layar peta" aria-label="${t('Peta jalur')}">
    <canvas></canvas><svg viewBox="0 0 ${LEBAR} ${TINGGI}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"></svg>
    <div class="daftar enamel"><div class="gulir"></div></div>
    <div class="rincian enamel" role="status"></div>
    <p class="sumber">${t('Elevasi: ©swisstopo. Tutupan lahan: © ESA WorldCover (CC BY 4.0).')} <a href="aset/SUMBER.md" target="_blank" rel="noopener">${t('Sumber dan lisensi')}</a></p>
    <div class="bantuan-tombol"></div></section>`);
  const svg = akar.querySelector('svg');
  const gulir = akar.querySelector('.gulir');
  const rincian = akar.querySelector('.rincian');
  let proyeksi = null;
  let medan = null;
  let butir = [];
  let terpilih = null;
  let tujuan = null;

  const tombolPilih = () => {
    if (!terpilih) return '';
    if (terpilih.jenis === 'balapan') return t('Mulai balapan');
    return tujuan === terpilih ? t('Hapus tujuan') : t('Jadikan tujuan');
  };

  function pilihButir(b) {
    terpilih = b;
    svg.classList.add('ada-pilihan');
    for (const g of svg.querySelectorAll('[data-tanda]')) {
      const ya = g.dataset.tanda === b.tanda;
      g.classList.toggle('terpilih', ya);
      if (ya) g.parentNode.append(g);
    }
    segar();
  }

  const barisTerpilih = () => gulir.querySelectorAll('.baris')[Math.max(0, butir.indexOf(terpilih))];

  function segar() {
    const p = masukan.perangkat;
    tulis(akar.querySelector('.bantuan-tombol'), `<span>${ikonNav(p, 'pilih')} ${tombolPilih()}</span><span>${ikonNav(p, 'tabKanan')} ${t('Kelompok berikutnya')}</span><span>${ikonNav(p, 'kembali')} ${t('Tutup peta')}</span>`);
    if (!terpilih) return;
    const { jenis, isi } = terpilih;
    let teks;
    if (jenis === 'jalur') teks = `<h2>${cakram(isi)} ${aman(isi.nama)}</h2><p>${t('{tingkat}, panjang {panjang}, turun {turun}', { tingkat: t(TINGKAT[isi.tingkat]), panjang: meter(isi.panjang), turun: meter(isi.turun) })}</p>`;
    else if (jenis === 'lift') {
      const p2 = Math.hypot(isi.atas.x - isi.bawah.x, isi.atas.z - isi.bawah.z);
      const naik = medan.tinggi(isi.atas.x, isi.atas.z) - medan.tinggi(isi.bawah.x, isi.bawah.z);
      const menit = Math.max(1, Math.round(Math.hypot(p2, naik) / isi.kecepatan / 60));
      teks = `<h2>${gambar(isi.jenis)} ${aman(t(isi.nama))}</h2><p>${t('{jenis}, naik {naik}, sekitar {menit} menit', { jenis: jenisLift(isi.jenis), naik: meter(naik), menit })}</p>`;
    } else {
      const rekor = bacaWaktu(simpan, isi.id)[0];
      const medali = rekor && medaliUntuk(ACUAN[isi.id], rekor.waktu);
      teks = `<h2>${gambar('bendera')} ${aman(t(isi.nama))}</h2><p>${aman(isi.keterangan)}</p><p>${rekor ? `${t('Rekormu {waktu}', { waktu: waktu(rekor.waktu) })}${medali ? ` ${ikonMedali(medali)}` : ''}` : t('Belum ada waktu tercatat')}</p>`;
    }
    tulis(rincian, teks);
  }

  function gambarTujuan() {
    svg.querySelector('.tujuan-peta')?.remove();
    if (!tujuan) return;
    const [x, z] = titikTujuan(tujuan);
    const [a, b] = proyeksi.titik(x, z);
    svg.append(elemen(`<svg><g class="tujuan-peta" transform="translate(${a} ${b})"><path class="tiang-tujuan" d="M0 0V-46M0-46h32l-9 10 9 10H0z"/></g></svg>`).firstChild);
  }
  const titikTujuan = ({ jenis, isi }) => (jenis === 'lift' ? [isi.bawah.x, isi.bawah.z] : isi.garis[0]);

  function jalankan() {
    if (!terpilih) return;
    if (terpilih.jenis === 'balapan') return saat.balapan(terpilih.isi.id);
    tujuan = tujuan === terpilih ? null : terpilih;
    gambarTujuan();
    segar();
  }

  function susun(balapan) {
    const jalur = [...medan.jalur].sort((a, b) => a.id - b.id);
    butir = [
      ...jalur.map((isi) => ({ jenis: 'jalur', isi, tanda: `j${isi.id}`, ikon: cakram(isi), kanan: meter(isi.panjang) })),
      ...medan.lift.map((isi) => ({ jenis: 'lift', isi, tanda: `l${isi.id}`, ikon: gambar(isi.jenis), kanan: '' })),
      ...balapan.map((isi) => ({ jenis: 'balapan', isi, tanda: `j${isi.jalur?.id}`, ikon: isi.jalur ? cakram(isi.jalur) : gambar('bendera'), kanan: '' })),
    ];
    gulir.replaceChildren();
    let lalu = '';
    for (const b of butir) {
      if (b.jenis !== lalu) gulir.append(elemen(`<h3>${{ jalur: t('Jalur'), lift: t('Lift'), balapan: t('Balapan') }[b.jenis]}</h3>`));
      lalu = b.jenis;
      const el = elemen(`<button class="baris" data-fokus data-kelompok="${b.jenis}">${b.ikon}<span>${aman(t(b.isi.nama))}</span><em class="angka">${b.kanan}</em></button>`);
      el.addEventListener('focus', () => pilihButir(b));
      el.addEventListener('click', () => { fokus(el); jalankan(); });
      gulir.append(el);
    }

    const potong = (garis) => {
      const banyak = Math.min(60, garis.length);
      return Array.from({ length: banyak }, (_, i) => garis[Math.round(i * (garis.length - 1) / (banyak - 1))]);
    };
    const jalurSvg = jalur.map((j) => {
      const d = garisHalus(potong(j.garis).map(([x, z]) => proyeksi.titik(x, z)));
      return `<g data-tanda="j${j.id}" class="${j.tingkat}"><path class="alas" d="${d}"/><path class="jalur" d="${d}"/></g>`;
    }).join('');
    const liftSvg = medan.lift.map((l) => {
      const [a, b] = proyeksi.titik(l.bawah.x, l.bawah.z);
      const [c, e] = proyeksi.titik(l.atas.x, l.atas.z);
      const d = `M${a} ${b}L${c} ${e}`;
      const kotak = (x, y) => `<rect class="gardu" x="${x - 7}" y="${y - 7}" width="14" height="14" rx="2"/>`;
      return `<g data-tanda="l${l.id}"><path class="kabel-alas" d="${d}"/><path class="kabel" d="${d}"/><path class="kabel" d="${d}" stroke-dasharray="1.5 16" style="stroke-width:10"/>${kotak(a, b)}${kotak(c, e)}</g>`;
    }).join('');
    // Cakram ditaruh di titik jalur yang paling jauh dari cakram lain supaya tidak bertumpuk.
    const terpasang = medan.lift.flatMap((l) => [proyeksi.titik(l.bawah.x, l.bawah.z), proyeksi.titik(l.atas.x, l.atas.z)]);
    const cakramSvg = jalur.map((j) => {
      let baik = null;
      for (let f = 0.25; f < 0.8; f += 0.05) {
        const [x, z] = j.garis[Math.round(f * (j.garis.length - 1))];
        const t = proyeksi.titik(x, z);
        const jarak = Math.min(90, ...terpasang.map((q) => Math.hypot(q[0] - t[0], q[1] - t[1]))) - Math.abs(f - 0.5) * 20;
        if (!baik || jarak > baik.jarak) baik = { t, jarak };
      }
      terpasang.push(baik.t);
      return `<g data-tanda="j${j.id}" transform="translate(${baik.t[0] - 16} ${baik.t[1] - 16})">${cakram(j).replace('<svg ', '<svg width="32" height="32" ')}</g>`;
    }).join('');
    svg.innerHTML = `<g>${jalurSvg}${liftSvg}${cakramSvg}</g><g class="pemain" hidden><circle r="20"/><path d="M0-17 11 13 0 7-11 13z"/></g>`;
    for (const g of svg.querySelectorAll('[data-tanda]')) {
      g.addEventListener('click', () => fokus([...gulir.querySelectorAll('.baris')][butir.findIndex((b) => b.tanda === g.dataset.tanda)]));
    }
  }

  function tata() {
    if (akar.hidden) return;
    const daftar = akar.querySelector('.daftar').getBoundingClientRect(), { skala, x, y } = tataPeta(akar.clientWidth, akar.clientHeight, daftar.right + 20, 20);
    for (const [nama, v] of Object.entries({ x, y, l: LEBAR * skala, t: TINGGI * skala })) akar.style.setProperty(`--${nama}`, `${v}px`);
  }
  addEventListener('resize', tata);

  return {
    akar,
    async siapkan(data, balapan, maju) {
      medan = data;
      proyeksi = buatProyeksi(medan);
      susun(balapan);
      await lukisPanorama(akar.querySelector('canvas'), medan, proyeksi, pohonDari(medan.pohon), maju);
    },
    get siap() { return proyeksi !== null; },
    // {jenis, id, nama, tingkat, x, z} atau null
    get tujuan() {
      if (!tujuan) return null;
      const [x, z] = titikTujuan(tujuan);
      const { id, nama, tingkat } = tujuan.isi;
      return { jenis: tujuan.jenis === 'lift' ? tujuan.isi.jenis : 'jalur', id, nama, tingkat, x, z, kunci: tujuan.tanda };
    },
    hapusTujuan() { tujuan = null; gambarTujuan(); },
    buka(pos, arah) {
      tata();
      const g = svg.querySelector('.pemain');
      if (pos) {
        const [x, y] = proyeksi.titik(pos[0], pos[2]);
        // Arah hadap diproyeksikan ke bidang peta yang miring.
        const [mx, my] = proyeksi.titik(pos[0] - Math.sin(arah) * 10, pos[2] - Math.cos(arah) * 10, medan.tinggi(pos[0], pos[2]));
        const [nx, ny] = proyeksi.titik(pos[0], pos[2], medan.tinggi(pos[0], pos[2]));
        g.setAttribute('transform', `translate(${x} ${y})`);
        g.lastElementChild.setAttribute('transform', `rotate(${Math.atan2(mx - nx, -(my - ny)) * 180 / Math.PI})`);
        g.removeAttribute('hidden');
        g.parentNode.append(g);
      }
      fokus(barisTerpilih());
    },
    segar,
    nav(arah) {
      if (arah === 'atas' || arah === 'bawah') geserFokus(gulir, arah === 'atas' ? -1 : 1, barisTerpilih()); // klik di lukisan melepas fokus, bukan pilihannya
      else if (arah === 'pilih') jalankan();
      else if (['kembali', 'peta', 'jeda'].includes(arah)) saat.lanjut();
      else if (arah === 'tabKiri' || arah === 'tabKanan' || arah === 'kiri' || arah === 'kanan') {
        const urut = ['jalur', 'lift', 'balapan'].filter((k) => butir.some((b) => b.jenis === k));
        const kini = urut.indexOf(terpilih?.jenis);
        const baru = urut[(kini + (arah === 'tabKiri' || arah === 'kiri' ? -1 : 1) + urut.length) % urut.length];
        fokus(gulir.querySelector(`[data-kelompok=${baru}]`));
      }
    },
  };
}

const MAKS_POHON = 9000;
// medan.pohon: larik {x, z} atau [x, z, ...], atau larik angka rata dengan 5 angka per pohon (x, z, skala, putar, jenis).
function pohonDari(pohon) {
  if (!pohon?.length) return [];
  const rata = typeof pohon[0] === 'number';
  const banyak = rata ? pohon.length / 5 : pohon.length;
  const lompat = Math.max(1, Math.ceil(banyak / MAKS_POHON));
  const hasil = [];
  for (let i = 0; i < banyak; i += lompat) {
    const p = rata ? pohon.subarray?.(i * 5, i * 5 + 2) ?? pohon.slice(i * 5, i * 5 + 2) : pohon[i];
    hasil.push({ x: p.x ?? p[0], z: p.z ?? p[1] });
  }
  return hasil;
}
