// Benda keras yang ditabrak pemain. Pohon dan batu di sini; menara, bangunan, dan tiang ditambahkan render/properti ke objek yang sama.
import { batangHutan } from '../dunia/tumbuhan.js';
import { buatTabrakan } from '../render/properti/tabrakan.js';

const JARI_BADAN = 0.28;
const BANGUNAN = (o) => o.jenis === 'stasiun' || o.jenis === 'bangunan';
const TEMBUS = new Set(['jaring', 'gawang']); // tak menutupi pandangan; perekam start dari dalam rumah start

export function buatRintangan(medan) {
  const t = buatTabrakan();
  if (medan.hutan) batangHutan(medan.hutan, (x, z, r, tinggi) => { if (r > 0) t.tambah({ x, z, r, jenis: 'pohon', tinggi: Math.min(tinggi, 9) }); });
  for (const o of medan.batuan?.padat ?? []) t.tambah(o);

  return {
    ...t,
    // Untuk kamera/ikut.js: benda bulat (batang, tiang, batu) terdekat sebagai {x, z, jari}.
    bulat(x, z, r) {
      const h = t.terdekat(x, z, r, (o) => o.hw + o.hd === 0);
      return h && { x: h.x, z: h.z, jari: Math.hypot(x - h.x, z - h.z) - h.jarak };
    },
    // Untuk kamera/ikut.js: bangunan dan benda kotak lain; hasilnya milik tabrakan.terdekat.
    dinding: (x, z, r) => t.terdekat(x, z, r, (o) => o.hw + o.hd > 0 && !TEMBUS.has(o.jenis)),
    // Benar bila titik menempel pada bangunan atau di dalamnya: balai yang terbuka kedua ujungnya masih berdinding 8 m ke arah menjauhi dinding terdekat.
    diBangunan(x, z) {
      const h = t.terdekat(x, z, 5.5, BANGUNAN);
      return !!h && (h.jarak < 2 || !!t.terdekat(x + h.nx * 8, z + h.nz * 8, 5.5, BANGUNAN));
    },
    // Pemain k yang menyentuh benda didorong keluar; memulangkan {jenis, keras} atau null. dt = langkah fisika yang membawanya ke sini.
    tahan(k, dt = 1 / 60) {
      const [vx, , vz] = k.kec, n = Math.floor((Math.hypot(vx, vz) * dt) / 0.2);
      const kena = (h) => h && k.pos[1] - medan.tinggi(h.x, h.z) <= h.tinggi;
      let h = null, mx = 0, mz = 0;
      // Lintasan langkah ini disapu mundur tiap 0,2 m: jaring dan papan tipis tak terlompati di antara dua langkah.
      for (let i = 0; i <= n && !h; i++) {
        mx = (-vx * dt * i) / (n + 1); mz = (-vz * dt * i) / (n + 1);
        h = t.terdekat(k.pos[0] + mx, k.pos[2] + mz, JARI_BADAN);
        if (!kena(h) || vx * h.nx + vz * h.nz >= 0) h = null;
      }
      if (!h) { mx = mz = 0; h = t.terdekat(k.pos[0], k.pos[2], JARI_BADAN); if (!kena(h)) return null; }
      const keras = -(k.kec[0] * h.nx + k.kec[2] * h.nz), masuk = Math.min(JARI_BADAN - h.jarak, 0.3); // yang turun ke dalam batu dari atasnya terdorong keluar sedikit demi sedikit
      k.com[0] += mx + h.nx * masuk; k.com[2] += mz + h.nz * masuk;
      if (keras > 0) { k.kec[0] += h.nx * keras * 1.25; k.kec[2] += h.nz * keras * 1.25; }
      return { jenis: h.jenis, id: h.id, keras };
    },
  };
}
