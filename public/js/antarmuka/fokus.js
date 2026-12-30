// Navigasi fokus bersama untuk keyboard dan controller: elemen ber-data-fokus di dalam satu wadah.
export const teks = (el, isi) => { if (el.textContent !== isi) el.textContent = isi; };
export const tulis = (el, html) => { if (el.isiTerakhir !== html) { el.isiTerakhir = html; el.innerHTML = html; } };

export const bisaFokus = (wadah) => [...wadah.querySelectorAll('[data-fokus]')].filter((e) => e.checkVisibility());

// :focus tidak berlaku selama jendela browser tak aktif, jadi elemen yang berfokus diberi kelas .tersorot sampai jendela itu aktif lagi.
let tersorot = null;
function sorot(el) {
  tersorot?.classList.remove('tersorot');
  tersorot = el;
  el?.classList.add('tersorot');
}
addEventListener('focus', () => sorot(null));
addEventListener('blur', () => sorot(document.activeElement?.closest('[data-fokus]')));

export function lepasFokus() {
  document.activeElement?.blur();
  sorot(null);
}

export function fokus(el) {
  el?.focus({ preventScroll: true });
  sorot(document.hasFocus() ? null : el);
  // Selama jendela browser tak aktif, focus() memindahkan activeElement tanpa kejadian; controller tetap bekerja di sana.
  if (el && !document.hasFocus()) for (const jenis of ['focus', 'focusin']) el.dispatchEvent(new FocusEvent(jenis, { bubbles: jenis === 'focusin' }));
  el?.scrollIntoView({ block: 'nearest' });
}

// Berputar di ujung daftar, mulai dari elemen `dari`. Memulangkan elemen yang kini berfokus.
export function geserFokus(wadah, langkah, dari = document.activeElement) {
  const daftar = bisaFokus(wadah);
  if (!daftar.length) return null;
  const kini = daftar.indexOf(dari);
  const el = daftar[kini < 0 ? 0 : (kini + langkah + daftar.length) % daftar.length];
  fokus(el);
  return el;
}

export function elemen(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
