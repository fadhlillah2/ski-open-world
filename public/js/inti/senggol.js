// Tiang, jaring, dan rambu lentur yang dilewati badan ikut bergoyang.
// senggol(siapa, keadaan, dt) -> tiang tepi jalur yang baru tersenggol {jenis, id, kuat, x, z}, atau null. Gerbang lomba dibunyikan balap/balap.js.
export function buatSenggol(properti) {
  const lalu = {};
  return (siapa, { pos, com, kec }, dt = 0) => {
    const l = lalu[siapa] ??= { lama: 0 }, [x, y, z] = pos, [cx, , cz] = com ?? pos;
    let kena = null;
    // Lintasan ski dan lintasan badan: bunyi dan catatan balapan memakai badan.
    if (Math.hypot(x - l.x, z - l.z) < 4) {
      kena = [properti.senggol(l.x, l.z, x, z, kec[0], kec[2], y), properti.senggol(l.cx, l.cz, cx, cz, kec[0], kec[2], y, true)].find((b) => b?.jenis === 'tiang') ?? null;
    }
    Object.assign(l, { x, z, cx, cz });
    l.lama += dt;
    if (!kena) return null;
    // Tiang yang ditempel pelan-pelan berayun balik dan tersentuh lagi: itu masih senggolan yang sama.
    const baru = kena.x !== l.tx || kena.z !== l.tz || l.lama > 1;
    l.tx = kena.x; l.tz = kena.z; l.lama = 0;
    return baru ? kena : null;
  };
}
