// localStorage browser. Isi yang gagal ditulis (penyimpanan diblokir atau penuh) dipegang memori sampai tab ditutup;
// membaca propertinya saja sudah bisa melempar.
const memori = new Map();

export function simpananBrowser() {
  return {
    getItem(kunci) {
      if (memori.has(kunci)) return memori.get(kunci);
      try { return globalThis.localStorage?.getItem(kunci) ?? null; } catch { return null; }
    },
    setItem(kunci, isi) {
      try {
        globalThis.localStorage.setItem(kunci, isi);
        memori.delete(kunci);
      } catch {
        memori.set(kunci, isi);
      }
    },
  };
}
