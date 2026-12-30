// Rute untuk pemain otomatis: garis jalur dari ujung lift, dan lift yang menunggu di ujung bawahnya.
const jarak = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function buatRute(medan, lift) {
  const atas = medan.lift.map((l) => [l.atas.x, l.atas.z]);
  const jalur = (id) => {
    const j = medan.jalur.find((x) => x.id === id);
    if (!j) throw new Error(`Jalur tidak dikenal: ${id}`);
    return j;
  };
  return {
    jalur,
    // Garis dari atas sampai bawah; jalur yang bercabang dari jalur lain diawali jalur induknya.
    garis(id) {
      const j = jalur(id), awal = j.garis[0];
      if (atas.some((a) => jarak(a, awal) < 140)) return j.garis;
      let terbaik = null;
      for (const i of medan.jalur) {
        if (i === j) continue;
        i.garis.forEach((p, n) => { const d = jarak(p, awal); if (!terbaik || d < terbaik.d) terbaik = { d, i, n }; });
      }
      return [...terbaik.i.garis.slice(0, Math.max(1, terbaik.n - 2)), ...j.garis];
    },
    liftDiBawah(id) {
      const g = jalur(id).garis.at(-1);
      let hasil = null, d = Infinity;
      for (const l of medan.lift) { const m = lift.mulutAntre(l.id), e = Math.hypot(m.x - g[0], m.z - g[1]); if (e < d) [hasil, d] = [l.id, e]; }
      return hasil;
    },
    jalurDariLift(idLift) {
      const l = medan.lift.find((x) => x.id === idLift).atas;
      return medan.jalur.filter((j) => jarak(this.garis(j.id)[0], [l.x, l.z]) < 140).map((j) => j.id);
    },
  };
}

const PETAK = 1.2, TEPI = 30, SEKITAR = [[1, 0, 2], [-1, 0, 2], [0, 1, 2], [0, -1, 2], [1, 1, 3], [1, -1, 3], [-1, 1, 3], [-1, -1, 3]];

// Medan arah ke tujuan yang memutari benda keras. terhalang(x, z, r) = ada benda padat dalam r meter.
// Memulangkan arah(x, z) dan jauh(x, z) = sisa jalan memutar (m).
export function buatPenuntun(x0, z0, tujuan, terhalang) {
  const ax = Math.min(x0, tujuan.x) - TEPI, az = Math.min(z0, tujuan.z) - TEPI;
  const nx = Math.ceil((Math.abs(x0 - tujuan.x) + 2 * TEPI) / PETAK), nz = Math.ceil((Math.abs(z0 - tujuan.z) + 2 * TEPI) / PETAK);
  const petak = (x, z) => Math.min(nx - 1, Math.max(0, Math.floor((x - ax) / PETAK))) + nx * Math.min(nz - 1, Math.max(0, Math.floor((z - az) / PETAK)));
  const px = (n) => ax + (n % nx + 0.5) * PETAK, pz = (n) => az + (Math.floor(n / nx) + 0.5) * PETAK;
  // Dijkstra dari tujuan; langkah lurus 2, serong 3. Petak terhalang mahal, bukan mustahil: pemain bisa sedang menempel dinding.
  const biaya = new Int32Array(nx * nz).fill(1e9), denda = new Uint8Array(nx * nz), ember = [[petak(tujuan.x, tujuan.z)]];
  biaya[ember[0][0]] = 0;
  for (let b = 0; b < ember.length; b++) for (const n of ember[b] ?? []) {
    if (biaya[n] !== b) continue;
    for (const [i, j, w] of SEKITAR) {
      const u = n % nx + i, v = Math.floor(n / nx) + j;
      if (u < 0 || v < 0 || u >= nx || v >= nz) continue;
      const m = u + nx * v;
      denda[m] ||= terhalang(px(m), pz(m), 1.5) ? 40 : 1;
      const c = b + w * denda[m];
      if (c < biaya[m]) { biaya[m] = c; (ember[c] ??= []).push(m); }
    }
  }
  const lapang = (x, z, u, w) => {
    const l = Math.hypot(u - x, w - z);
    for (let q = 0.8; q < l; q += 0.8) if (terhalang(x + (u - x) * q / l, z + (w - z) * q / l, 1.4)) return false;
    return true;
  };
  return {
    jauh: (x, z) => biaya[petak(x, z)] * PETAK / 2,
    // Menuju titik terjauh di jalan itu yang masih terlihat lurus dari sini.
    arah(x, z) {
      let n = petak(x, z), tx = tujuan.x, tz = tujuan.z;
      for (let i = 0; i < 16 && biaya[n] > 0; i++) {
        let m = n;
        for (const [a, b] of SEKITAR) { const u = n % nx + a, v = Math.floor(n / nx) + b; if (u >= 0 && v >= 0 && u < nx && v < nz && biaya[u + nx * v] < biaya[m]) m = u + nx * v; }
        n = m;
        if (i > 1 && !lapang(x, z, px(n), pz(n))) break;
        if (biaya[n] > 0) { tx = px(n); tz = pz(n); } else { tx = tujuan.x; tz = tujuan.z; }
      }
      return Math.atan2(-(tx - x), -(tz - z));
    },
  };
}
