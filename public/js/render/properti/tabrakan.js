// Benda padat untuk tabrakan: kotak terputar berujung bulat di bidang datar, dicari lewat petak.
const PETAK = 24;

export function buatTabrakan() {
  const petak = new Map(), hasil = { ada: false, jenis: '', id: null, jarak: 0, nx: 0, nz: 0, x: 0, z: 0, tinggi: 0 };
  let nomor = 0;
  const kunci = (i, j) => i * 4096 + j;
  return {
    // hw, hd: setengah ukuran sebelum dibulatkan r; arah seperti konvensi dunia.
    tambah({ x, z, arah = 0, hw = 0, hd = 0, r = 0, jenis, id = nomor++, tinggi = 2 }) {
      const c = Math.cos(arah), s = Math.sin(arah), o = { x, z, c, s, hw, hd, r, jenis, id, tinggi, jari: Math.hypot(hw, hd) + r };
      const ex = Math.abs(c) * hw + Math.abs(s) * hd + r, ez = Math.abs(s) * hw + Math.abs(c) * hd + r;
      for (let i = Math.floor((x - ex) / PETAK); i <= Math.floor((x + ex) / PETAK); i++) for (let j = Math.floor((z - ez) / PETAK); j <= Math.floor((z + ez) / PETAK); j++) {
        const k = kunci(i, j);
        if (!petak.has(k)) petak.set(k, []);
        petak.get(k).push(o);
      }
      return o;
    },
    buang(daftar) {
      const s = new Set(daftar);
      for (const [k, a] of petak) petak.set(k, a.filter((o) => !s.has(o)));
    },
    // Benda padat terdekat yang permukaannya dalam `radius` dari (x,z), atau null. jarak < 0: titik di dalam benda.
    // (nx,nz) menunjuk dari benda ke titik. Objek hasil dipakai ulang.
    terdekat(x, z, radius = 2, saring = null) {
      let d0 = radius;
      hasil.ada = false;
      // Petak dicari melingkar dari titiknya dan berhenti begitu lingkar berikutnya lebih jauh daripada yang sudah ditemukan.
      const ci = Math.floor(x / PETAK), cj = Math.floor(z / PETAK), fx = x - ci * PETAK, fz = z - cj * PETAK, tepi = Math.min(fx, PETAK - fx, fz, PETAK - fz);
      for (let k = 0; k === 0 || (k - 1) * PETAK + tepi < d0; k++) for (let i = ci - k; i <= ci + k; i++) for (let j = cj - k; j <= cj + k; j += k === 0 || Math.abs(i - ci) === k ? 1 : 2 * k) {
        const a = petak.get(kunci(i, j));
        if (!a) continue;
        for (const o of a) {
          const dx = x - o.x, dz = z - o.z, batas = d0 + o.jari;
          if (batas <= 0 || dx * dx + dz * dz >= batas * batas || (saring && !saring(o))) continue;
          const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
          const qx = Math.abs(lx) - o.hw, qz = Math.abs(lz) - o.hd, ux = Math.max(qx, 0), uz = Math.max(qz, 0), luar = Math.hypot(ux, uz);
          const d = luar + Math.min(Math.max(qx, qz), 0) - o.r;
          if (d >= d0) continue;
          let gx, gz;
          if (luar > 1e-6) { gx = (Math.sign(lx) * ux) / luar; gz = (Math.sign(lz) * uz) / luar; } else if (qx > qz) { gx = Math.sign(lx) || 1; gz = 0; } else { gx = 0; gz = Math.sign(lz) || 1; }
          d0 = d;
          hasil.ada = true; hasil.jarak = d; hasil.jenis = o.jenis; hasil.id = o.id; hasil.x = o.x; hasil.z = o.z; hasil.tinggi = o.tinggi;
          hasil.nx = gx * o.c + gz * o.s; hasil.nz = -gx * o.s + gz * o.c;
        }
      }
      return hasil.ada ? hasil : null;
    },
  };
}
