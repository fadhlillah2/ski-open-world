// Medan analitik berantarmuka sama dengan dunia/medan.js, untuk test dan halaman uji tanpa berkas elevasi.
import { halus } from '../fisika/mat.js';

const tinggiMenara = { kursi: 10, gondola: 13, tarik: 8 };

export function buatMedanUji() {
  // Lereng naik ke utara (-Z) dengan punuk dan lekuk; tiap stasiun berdiri di pelataran datar.
  const alam = (x, z) => 0.24 * -z + 7 * Math.sin(z * 0.021 + x * 0.006) + 3.5 * Math.sin(x * 0.03 - z * 0.013) + 1.2 * Math.sin(z * 0.09);
  const garis = [
    { id: 'gondola', nama: 'Gondola Arunika', jenis: 'gondola', bawah: { x: -90, z: 0 }, atas: { x: -150, z: -640 }, bentang: 95 },
    { id: 'kursi', nama: 'Kursi Elang', jenis: 'kursi', bawah: { x: 0, z: 0 }, atas: { x: 30, z: -480 }, bentang: 65 },
    { id: 'tarik', nama: 'Tarik Taman', jenis: 'tarik', bawah: { x: 80, z: 0 }, atas: { x: 120, z: -360 }, bentang: 55 },
  ];
  const pelataran = garis.flatMap((l) => {
    const p = Math.hypot(l.atas.x - l.bawah.x, l.atas.z - l.bawah.z), u = [(l.atas.x - l.bawah.x) / p, (l.atas.z - l.bawah.z) / p];
    return [
      { x: l.bawah.x, z: l.bawah.z, u, dari: -26, sampai: 26 },
      { x: l.atas.x, z: l.atas.z, u, dari: -26, sampai: 16 },
    ].map((d) => ({ ...d, y: alam(d.x, d.z) }));
  });
  const tinggi = (x, z) => {
    let y = alam(x, z);
    for (const d of pelataran) {
      const s = (x - d.x) * d.u[0] + (z - d.z) * d.u[1], lat = (z - d.z) * d.u[0] - (x - d.x) * d.u[1];
      const luar = Math.max(d.dari - s, s - d.sampai, Math.abs(lat) - 13);
      if (luar < 22) y += (d.y - y) * halus(22, 0, luar);
    }
    return y;
  };
  const lift = garis.map(({ bentang, ...l }) => {
    const dx = l.atas.x - l.bawah.x, dz = l.atas.z - l.bawah.z, p = Math.hypot(dx, dz), arah = Math.atan2(-dx, -dz);
    const n = Math.round(p / bentang), menara = [];
    for (let i = 1; i < n; i++) menara.push({ x: l.bawah.x + (dx * i) / n, z: l.bawah.z + (dz * i) / n, tinggi: tinggiMenara[l.jenis] });
    return { ...l, bawah: { ...l.bawah, arah }, atas: { ...l.atas, arah: arah - (l.jenis === 'tarik' ? 1.2 : 0.7) }, menara };
  });
  return {
    tinggi,
    tepiGiling: () => -Infinity, // tanpa jalur
    normal(x, z, o = [0, 1, 0]) {
      const a = (tinggi(x - 0.25, z) - tinggi(x + 0.25, z)) / 0.5, b = (tinggi(x, z - 0.25) - tinggi(x, z + 0.25)) / 0.5, l = Math.hypot(a, 1, b);
      o[0] = a / l; o[1] = 1 / l; o[2] = b / l;
      return o;
    },
    lift,
  };
}
