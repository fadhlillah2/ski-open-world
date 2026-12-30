// Preset kualitas.
const tingkat = (a, b, c, jari = 210, maju = 160) => [
  { jari: 11, maju: 7, selang: a },
  { jari: 48, maju: 34, selang: b },
  { jari, maju, selang: c },
];
const DASAR = {
  tingkatBayang: tingkat(1, 1, 6), petaBayangMedan: 1024, petaBayangDekat: 512, kubusLangit: 128,
  kisiPetak: 32, jarakPetak: 0.78, klipmap: 1024, texelKlipmap: [0.02, 0.05, 0.12, 0.32], anisotropi: 4, kilau: true,
};
export const PRESET_MUTU = {
  ringan: { ...DASAR, bayangan: 1024, tingkatBayang: tingkat(1, 3, 12, 120, 85), kubusLangit: 64, jarakPetak: 0.5, klipmap: 512, texelKlipmap: [0.04, 0.1, 0.28, 0.8], anisotropi: 2, kilau: false, skala: [0.5, 0.75] },
  sedang: { ...DASAR, bayangan: 1536, tingkatBayang: tingkat(1, 3, 8), jarakPetak: 0.65, klipmap: 1024, texelKlipmap: [0.02, 0.055, 0.14, 0.4], anisotropi: 4, skala: [0.6, 0.9] },
  tinggi: { ...DASAR, bayangan: 2048, skala: [0.7, 0.85] },
  ultra: { ...DASAR, bayangan: 4096, tingkatBayang: tingkat(1, 1, 2), petaBayangMedan: 2048, jarakPetak: 1.5, texelKlipmap: [0.0125, 0.035, 0.1, 0.35], klipmap: 2048, anisotropi: 16, skala: [1, 1] },
};

export function buatMutu(nama = 'tinggi') {
  if (!Object.hasOwn(PRESET_MUTU, nama)) throw new Error(`Preset mutu tidak dikenal: ${nama}`);
  return { id: nama, ...PRESET_MUTU[nama] };
}
