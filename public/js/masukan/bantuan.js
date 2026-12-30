// Bantuan belok: menuntun pelan ke arah jalur saat pemain tidak membelok.
const bungkus = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Sudut belok (radian, + = ke kanan) yang mengarahkan pemain menyusuri garis jalur, atau null bila jauh dari jalur.
export function selisihKeJalur(garis, x, z, arah) {
  let dekat = Infinity;
  let di = 0;
  for (let i = 0; i < garis.length; i++) {
    const d = (garis[i][0] - x) ** 2 + (garis[i][1] - z) ** 2;
    if (d < dekat) [dekat, di] = [d, i];
  }
  if (dekat > 80 ** 2) return null;
  let sisa = 25; // m di depan pemain
  let j = di;
  while (j < garis.length - 1 && sisa > 0) {
    sisa -= Math.hypot(garis[j + 1][0] - garis[j][0], garis[j + 1][1] - garis[j][1]);
    j++;
  }
  if (j === di) return null;
  // Maju = (-sin arah, -cos arah), jadi belok kanan mengurangi arah.
  return bungkus(arah - Math.atan2(x - garis[j][0], z - garis[j][1]));
}

export function bantuBelok(belok, selisih, laju) {
  if (selisih == null || laju < 2) return belok;
  const tuntun = Math.max(-0.45, Math.min(0.45, selisih * 0.6));
  return Math.max(-1, Math.min(1, belok + tuntun * Math.max(0, 1 - Math.abs(belok) * 2)));
}
