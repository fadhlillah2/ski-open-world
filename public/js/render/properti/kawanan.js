// Kawanan: banyak benda sejenis digambar instanced, dipilah per tingkat rinci dan disaring bidang pandang di CPU.
import * as THREE from 'three';
import { halus } from '../../fisika/mat.js';
import { uniformBersama } from '../bersama.js';

const bidang = new Float32Array(24);

// Panggil sekali per frame sebelum semua kawanan diperbarui.
const frustum = new THREE.Frustum(), pv = new THREE.Matrix4();
export function siapkanPandangan(kamera) {
  frustum.setFromProjectionMatrix(pv.multiplyMatrices(kamera.projectionMatrix, kamera.matrixWorldInverse));
  frustum.planes.forEach((p, i) => { bidang[i * 4] = p.normal.x; bidang[i * 4 + 1] = p.normal.y; bidang[i * 4 + 2] = p.normal.z; bidang[i * 4 + 3] = p.constant; });
}

export function tampak(x, y, z, jari) {
  for (let k = 0; k < 24; k += 4) if (bidang[k] * x + bidang[k + 1] * y + bidang[k + 2] * z + bidang[k + 3] < -jari) return false;
  return true;
}

// Di udara berkabut wahana jauh menyusut sampai hilang: di klip asli deretnya tak terbaca, di sini jadi titik berjarak sama di punggung bukit.
// d: jarak dari kamera (m). 1 = seukuran asli, 0 = hilang; penumpangnya ikut hilang di inti/kawan.js.
export const besarWahana = (d) => 1 - halus(1e-4, 8e-4, uniformBersama.skiKabutP.value.x) * halus(350, 650, d);

// Bola yang disapu `panjang` m menjauhi matahari: tempat bayangan benda itu bisa jatuh.
function tampakBayang(x, y, z, jari, panjang) {
  const m = uniformBersama.skiArahMatahari.value;
  for (let k = 0; k < 24; k += 4) {
    const a = bidang[k], b = bidang[k + 1], c = bidang[k + 2];
    if (a * x + b * y + c * z + bidang[k + 3] + Math.max(0, -panjang * (a * m.x + b * m.y + c * m.z)) < -jari) return false;
  }
  return true;
}

// three mengingat program tiap bahan untuk satu jenis benda. Bahan yang dipakai Mesh sekaligus InstancedMesh (berwarna atau tidak) dicari ulang
// programnya tiap ganti benda, 17-22 kali per frame. Turunan berbagi isi dan id (urutan gambar tetap), tapi programnya diingat sendiri.
const turunan = new WeakMap();
const milik = (bahan, warna) => { const t = turunan.get(bahan) ?? turunan.set(bahan, []).get(bahan); return t[+warna] ??= Object.create(bahan); };
const bahanDalam = new THREE.MeshDepthMaterial();

export class Kawanan {
  // lod: [{ bagian: [{ geometri, bahan, bayang? }], sampai: meter }], dekat ke jauh. jari: jari-jari benda, naik: tinggi pusatnya.
  // Benda di luar layar tetap berbayang bila bayangannya, sampai `longgar` m menjauhi matahari, masuk pandangan dan ia sendiri di bawah `bayangSampai` m dari kamera.
  constructor(induk, { nama, lod, jari, naik = 0, berwarna = false, banyak = 64, longgar = 60, bayangSampai = 60 }) {
    Object.assign(this, { induk, nama, jari, naik, berwarna, longgar, bayangSampai, jumlah: 0, skalaJarak: 1, bebas: [], kotor: true });
    this.lod = lod.map((l) => ({ ...l, jala: [], n: 0, berbayang: l.bagian.some((b) => b.bayang ?? !b.bahan.transparent) }));
    this.batas = Float64Array.from(lod, (l) => l.sampai);
    this.muatan = 0;
    this.besarkan(banyak);
  }
  besarkan(n) {
    const lama = this.muatan;
    if (n <= lama) return;
    const m = new Float32Array(n * 16), w = this.berwarna ? new Float32Array(n * 3) : null;
    if (lama) { m.set(this.matriks); w?.set(this.warna); }
    this.matriks = m; this.warna = w; this.muatan = n;
    for (const l of this.lod) {
      for (const j of l.jala) { this.induk.remove(j); j.dispose(); }
      const im = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16).setUsage(THREE.DynamicDrawUsage);
      const iw = w && new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
      l.im = im; l.iw = iw; l.nomor = new Int32Array(n); l.n0 = -1;
      l.jala = l.bagian.map((b) => {
        const berwarna = !!iw && !b.polos, j = new THREE.InstancedMesh(b.geometri, milik(b.bahan, berwarna), 0);
        j.instanceMatrix = im;
        if (berwarna) j.instanceColor = iw;
        Object.assign(j, { name: `${this.nama}`, frustumCulled: false, castShadow: b.bayang ?? !b.bahan.transparent, receiveShadow: !b.bahan.transparent, matrixAutoUpdate: false, renderOrder: b.urut ?? 0 });
        j.customDepthMaterial = milik(bahanDalam, berwarna);
        this.induk.add(j);
        return j;
      });
    }
  }
  // e: 16 elemen matriks (kolom). Mengembalikan nomor benda.
  tambah(e, r, g, b) {
    if (!this.bebas.length && this.jumlah === this.muatan) this.besarkan(this.muatan * 2);
    const i = this.bebas.pop() ?? this.jumlah++;
    this.kotor = true;
    this.matriks.set(e, i * 16);
    if (this.berwarna) { this.warna[i * 3] = r; this.warna[i * 3 + 1] = g; this.warna[i * 3 + 2] = b; }
    return i;
  }
  ubah(i, e) { this.matriks.set(e, i * 16); this.kotor = true; }
  // Tempatnya dipakai lagi oleh tambah() berikutnya; nomor benda lain tidak berubah.
  buang(i) { this.sembunyikan(i); this.bebas.push(i); }
  sembunyikan(i) { this.matriks.fill(0, i * 16, i * 16 + 16); this.matriks[i * 16 + 13] = -1e6; this.kotor = true; }
  kosongkan() { this.jumlah = 0; this.bebas.length = 0; }
  // Matriks disalin dan diunggah hanya bila isinya (`kotor`) atau daftar yang tampak berubah.
  perbarui(kamera) {
    const { matriks: M, warna: W, naik, jari, batas, lod } = this, kx = kamera.position.x, ky = kamera.position.y, kz = kamera.position.z, sk = this.skalaJarak;
    for (const l of lod) { l.n = 0; l.beda = this.kotor; }
    this.kotor = false;
    for (let i = 0, o = 0; i < this.jumlah; i++, o += 16) {
      const x = M[o + 12] + M[o + 4] * naik, y = M[o + 13] + M[o + 5] * naik, z = M[o + 14] + M[o + 6] * naik;
      const d = Math.sqrt((x - kx) ** 2 + (y - ky) ** 2 + (z - kz) ** 2) * sk;
      let t = 0;
      while (t < lod.length && d > batas[t]) t++;
      if (t === lod.length) continue;
      // Di luar layar tetapi dekat: hanya bayangannya yang mungkin terlihat, jadi cukup tingkat rinci berikutnya yang berbayang.
      if (!tampak(x, y, z, jari)) {
        // 0,1 rad lebih lebar: peta bayangan terluas hanya digambar tiap beberapa bingkai, selagi kamera berputar.
        if (d >= this.bayangSampai || !lod[t].berbayang || !tampakBayang(x, y, z, jari + 0.1 * d, this.longgar)) continue;
        if (lod[t + 1]?.berbayang) t++;
      }
      const l = lod[t], n = l.n++;
      if (l.nomor[n] !== i) { l.nomor[n] = i; l.beda = true; }
    }
    for (const l of lod) {
      for (const j of l.jala) { j.count = l.n; j.visible = l.n > 0; }
      if (l.n !== l.n0) { l.n0 = l.n; l.beda = true; }
      if (!l.n || !l.beda) continue;
      const a = l.im.array, b = l.iw?.array;
      for (let n = 0; n < l.n; n++) {
        const o = l.nomor[n] * 16, p = n * 16, q = l.nomor[n] * 3;
        for (let c = 0; c < 16; c++) a[p + c] = M[o + c];
        if (b) { b[n * 3] = W[q]; b[n * 3 + 1] = W[q + 1]; b[n * 3 + 2] = W[q + 2]; }
      }
      l.im.clearUpdateRanges(); l.im.addUpdateRange(0, l.n * 16); l.im.needsUpdate = true;
      if (W) { l.iw.clearUpdateRanges(); l.iw.addUpdateRange(0, l.n * 3); l.iw.needsUpdate = true; }
    }
  }
  get segitigaTampak() {
    let s = 0;
    for (const l of this.lod) for (const j of l.jala) s += (j.geometry.index.count / 3) * l.n;
    return s;
  }
}
