// Pengukur waktu per bagian: CPU lewat performance.now, GPU lewat kueri waktu yang dibaca beberapa frame kemudian.
export function buatUkur(renderer) {
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const antre = [], sampel = new Map();
  let terbuka = null;
  const catat = (nama, ms) => { let a = sampel.get(nama); if (!a) sampel.set(nama, (a = [])); a.push(ms); if (a.length > 600) a.shift(); };
  function tutup() {
    if (!terbuka) return;
    if (terbuka.q) { gl.endQuery(ext.TIME_ELAPSED_EXT); antre.push(terbuka); }
    catat(`cpu:${terbuka.nama}`, performance.now() - terbuka.t0);
    terbuka = null;
  }
  const ukur = {
    aktif: false,
    // Bagian baru mulai (bagian sebelumnya ditutup); null = selesai.
    bagian(nama) {
      if (!ukur.aktif) return;
      tutup();
      if (!nama) return;
      const q = ext && gl.createQuery();
      if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      terbuka = { nama, q, t0: performance.now() };
    },
    catat,
    panen() {
      while (antre.length && gl.getQueryParameter(antre[0].q, gl.QUERY_RESULT_AVAILABLE)) {
        const { nama, q } = antre.shift();
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) catat(`gpu:${nama}`, gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(q);
      }
    },
    bersihkan() { sampel.clear(); },
    // Persentil rendah = biaya saat mesin tidak diganggu proses lain.
    sampel(p) { ukur.panen(); return Object.fromEntries([...sampel].map(([n, a]) => [n, [...a].sort((x, y) => x - y)[Math.floor(a.length * p)]])); },
    hasil() {
      ukur.panen();
      return Object.fromEntries([...sampel].map(([n, a]) => { const s = [...a].sort((x, y) => x - y); return [n, { n: s.length, p50: +s[s.length >> 1].toFixed(2), p90: +s[Math.floor(s.length * 0.9)].toFixed(2) }]; }));
    },
  };
  return ukur;
}
