// Getar controller dari keadaan dan kejadian fisika/ski.js. Fungsi murni; pemutarnya ada di masukan.js.
const jepit = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// Kekuatan motor berat (kuat) dan ringan (lemah) yang terus-menerus: tepi menggerus salju.
export function getarTerus({ laju = 0, selip = 0, g = 1, tanah = {}, diUdara = false, menumpang = null }) {
  if (diUdara || laju < 1) return { kuat: 0, lemah: 0 };
  const rail = ['rail', 'box'].includes(menumpang?.jenis);
  if (menumpang && !rail) return { kuat: 0, lemah: 0 };
  const v = jepit(laju / 22);
  const gigit = rail ? 0.5 : jepit(Math.abs(selip) / 4) * jepit(g, 0, 2) * v;
  return {
    kuat: jepit(gigit * 0.35 + (tanah.gundukan ?? 0) * v * 0.3, 0, 0.6),
    lemah: jepit(gigit * (0.45 + 0.5 * (tanah.es ?? 0)) + v * v * 0.06, 0, 0.8),
  };
}

// Sentakan sesaat per kejadian: [kuat, lemah, lama dalam detik], atau null bila kejadian itu tak bergetar.
export function sentakan(k) {
  switch (k.jenis) {
    case 'mendarat': {
      const t = jepit((k.vn ?? 3) / 8);
      return [0.2 + 0.8 * t, 0.2 + 0.5 * t, 0.1 + 0.22 * t];
    }
    case 'jatuh': return [1, 0.8, 0.5];
    case 'benturan': return [jepit((k.laju ?? 5) / 9, 0.3), 0.5, 0.15];
    case 'tabrak': return [jepit((k.keras ?? 4) / 9, 0.25), 0.5, 0.15];
    case 'lepas_landas': return [0.1, 0.3, 0.06];
    case 'ganti_tepi': return [0, 0.08 + 0.2 * jepit((k.laju ?? 0) / 20), 0.04];
    case 'naik_rail': return [0.4, 0.7, 0.1];
    case 'turun_rail': return [0.25, 0.3, 0.08];
    case 'gerbang': return [0.3, 0.6, 0.09];
    default: return null;
  }
}
