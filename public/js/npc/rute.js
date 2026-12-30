// Rute turun: dari ujung atas satu lift, lewat satu jalur atau lebih, sampai mulut antrean lift berikutnya.
// Titiknya berjarak tetap 4 m supaya mencari tempat menurut jarak tempuh cukup satu pembagian.
import { jepit, bungkus } from '../fisika/mat.js';

export const DS = 4;
const TINGKAT = { hijau: 0, biru: 1, merah: 2, hitam: 3 };
const LEBAR_SAMBUNG = 9;

function kumulatif(g) {
  const s = [0];
  for (let i = 1; i < g.length; i++) s.push(s[i - 1] + Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]));
  return s;
}
// Titik, arah, dan lebar jalur pada jarak s.
function diJalur(j, s) {
  s = jepit(s, 0, j.L);
  let a = 0, b = j.s.length - 1;
  while (b - a > 1) { const c = (a + b) >> 1; if (j.s[c] <= s) a = c; else b = c; }
  const f = (s - j.s[a]) / (j.s[b] - j.s[a] || 1), p = j.garis[a], q = j.garis[b];
  return { x: p[0] + (q[0] - p[0]) * f, z: p[1] + (q[1] - p[1]) * f, arah: Math.atan2(-(q[0] - p[0]), -(q[1] - p[1])), lebar: j.lebar[a] + (j.lebar[b] - j.lebar[a]) * f };
}
function dekat(j, x, z) {
  let d = Infinity, s = 0;
  for (let i = 0; i < j.garis.length - 1; i++) {
    const [ax, az] = j.garis[i], dx = j.garis[i + 1][0] - ax, dz = j.garis[i + 1][1] - az;
    const t = jepit(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), e = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (e < d) { d = e; s = j.s[i] + t * (j.s[i + 1] - j.s[i]); }
  }
  return { d, s };
}
// Lengkung Hermite dari satu titik berarah ke titik berarah lain.
function lengkung(a, b, kuat) {
  const L = Math.hypot(b.x - a.x, b.z - a.z), k = L * kuat, n = Math.max(4, Math.ceil(L / 2));
  const ax = -Math.sin(a.arah) * k, az = -Math.cos(a.arah) * k, bx = -Math.sin(b.arah) * k, bz = -Math.cos(b.arah) * k, o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = t * t, v = u * t, p = 2 * v - 3 * u + 1, q = v - 2 * u + t, r = 3 * u - 2 * v, w = v - u;
    o.push([a.x * p + ax * q + b.x * r + bx * w, a.z * p + az * q + b.z * r + bz * w]);
  }
  return o;
}

// Jalur bayangan yang melewati kicker dan rel satu deret, untuk pemain taman medan.
function deretTaman(medan, j) {
  const f = (medan.taman ?? []).map((o) => {
    const c = dekat(j, o.x, o.z), p = diJalur(j, c.s);
    return { o, s: c.s, d: c.d, u: (o.x - p.x) * Math.cos(p.arah) - (o.z - p.z) * Math.sin(p.arah) };
  }).filter((x) => x.d < 25).sort((a, b) => a.s - b.s);
  const nama = [...new Set(f.map((x) => x.o.garis).filter(Boolean))], tembok = f.find((x) => x.o.jenis === 'quarterpipe');
  return nama.map((garis) => {
    const u0 = f.find((x) => x.o.garis === garis).u;
    const isi = f.filter((x) => x.o.jenis !== 'quarterpipe' && Math.abs(x.u - u0) < 4);
    const kunci = [[isi[0].s - 75, 0]];
    for (const x of isi) kunci.push([x.s - 12, x.u], [x.s + (x.o.panjang ?? x.o.meja ?? 0) + 14, x.u]);
    const luar = tembok && Math.abs(tembok.u - u0) < tembok.o.lebar ? tembok.u - Math.sign(tembok.u) * (tembok.o.lebar / 2 + 6) : u0 * 0.6;
    kunci.push([Math.min(kunci.at(-1)[0] + 50, tembok ? tembok.s - 14 : Infinity), luar], [(tembok?.s ?? kunci.at(-1)[0]) + 30, luar], [(tembok?.s ?? kunci.at(-1)[0]) + 90, 0]);
    const g = [], lebar = [];
    for (let s = 0; s <= j.L; s += DS) {
      let i = 1;
      while (i < kunci.length - 1 && kunci[i][0] < s) i++;
      const [a, ua] = kunci[i - 1], [b, ub] = kunci[i], t = jepit((s - a) / Math.max(1, b - a), 0, 1), u = ua + (ub - ua) * t * t * (3 - 2 * t), p = diJalur(j, s);
      g.push([p.x + Math.cos(p.arah) * u, p.z - Math.sin(p.arah) * u]); lebar.push(6);
    }
    const s = kumulatif(g);
    return { ...j, garis: g, lebar, s, L: s.at(-1), deret: garis, fitur: isi.map((x) => x.o) };
  });
}

export function susunRute(medan, lift, rintangan) {
  const dasar = medan.jalur.map((j) => { const s = kumulatif(j.garis); return { ...j, s, L: s.at(-1), nilai: TINGKAT[j.tingkat] }; });
  const jalur = dasar.flatMap((j) => [j, ...deretTaman(medan, j)]);

  // Biaya sambungan: panjang, menanjak, tikungan tajam, dan benda di dekatnya.
  function biaya(g) {
    let b = 0, y = medan.tinggi(g[0][0], g[0][1]), lalu = null;
    for (let i = 1; i < g.length; i++) {
      const dx = g[i][0] - g[i - 1][0], dz = g[i][1] - g[i - 1][1], l = Math.hypot(dx, dz) || 1e-6, y1 = medan.tinggi(g[i][0], g[i][1]);
      const arah = Math.atan2(-dx, -dz);
      b += l + 14 * Math.max(0, y1 - y + 0.01 * l);
      if (lalu !== null) b += 30 * Math.max(0, Math.abs(bungkus(arah - lalu)) / l - 0.12);
      b += 60 * Math.max(0, 3 - rintangan.jarak(g[i][0], g[i][1], 3)) * l / 3;
      y = y1; lalu = arah;
    }
    return b;
  }
  function sambungTerbaik(pasangan) {
    let hasil = null;
    for (const p of pasangan) for (const kuat of [0.5, 0.9, 1.4]) {
      const g = lengkung(p.a, p.b, kuat), b = biaya(g) + (p.tambah ?? 0);
      if (!hasil || b < hasil.b) hasil = { ...p, g, b };
    }
    return hasil;
  }

  // Tempat orang dilepas di ujung atas tiap lift, dan titik datang ke mulut antreannya.
  const ujung = new Map(lift.lift.map((l) => {
    const s = l.jenis === 'gondola' ? l.L + l.J.g + 8.5 : l.jenis === 'kursi' ? l.L + l.J.g + 4 : l.L - 10;
    const m = lift.mulutAntre(l.id);
    return [l.id, { id: l.id, atas: { x: l.x(s, l.J.g + 0.6), z: l.z(s, l.J.g + 0.6), arah: l.arahTurun }, mulut: { x: m.x, z: m.z, arah: m.arah } }];
  }));

  function bentuk(potongan, liftAsal, liftTuju, ruas) {
    // potongan: [{g:[[x,z]], lebar, jalur, nilai}] berurutan; disatukan lalu dicuplik ulang tiap 4 m.
    const P = [], L = [], J = [];
    for (const p of potongan) p.g.forEach((q, i) => {
      const a = P.at(-1);
      if (a && Math.hypot(a[0] - q[0], a[1] - q[1]) < 0.4) return;
      P.push(q); L.push(Array.isArray(p.lebar) ? p.lebar[i] : p.lebar); J.push(p.jalur);
    });
    const s = kumulatif(P), total = s.at(-1), n = Math.floor(total / DS) + 1;
    const r = {
      lift: liftAsal, tuju: liftTuju, ruas, jalur: ruas.map((u) => u.id), nilai: Math.max(...ruas.map((u) => u.nilai)), n, L: (n - 1) * DS,
      x: new Float32Array(n), z: new Float32Array(n), arah: new Float32Array(n), lebar: new Float32Array(n), turun: new Float32Array(n), lengkung: new Float32Array(n), id: new Uint8Array(n),
    };
    for (let i = 0, k = 1; i < n; i++) {
      const w = i * DS;
      while (k < s.length - 1 && s[k] < w) k++;
      const f = jepit((w - s[k - 1]) / (s[k] - s[k - 1] || 1), 0, 1);
      r.x[i] = P[k - 1][0] + (P[k][0] - P[k - 1][0]) * f; r.z[i] = P[k - 1][1] + (P[k][1] - P[k - 1][1]) * f;
      r.lebar[i] = L[k - 1] + (L[k] - L[k - 1]) * f; r.id[i] = J[f < 0.5 ? k - 1 : k];
    }
    // Garis yang terlalu dekat menara atau pohon digeser halus ke samping.
    for (let ulang = 0; ulang < 4; ulang++) {
      let d = 5, di = -1;
      for (let i = 4; i < n - 4; i++) { const e = rintangan.jarak(r.x[i], r.z[i], 5); if (e < d) { d = e; di = i; } }
      if (di < 0) break;
      rintangan.jarak(r.x[di], r.z[di], 5);
      const t = Math.atan2(-(r.x[di + 1] - r.x[di - 1]), -(r.z[di + 1] - r.z[di - 1])), kx = Math.cos(t), kz = -Math.sin(t);
      const sisi = (rintangan.x - r.x[di]) * kx + (rintangan.z - r.z[di]) * kz > 0 ? -1 : 1;
      for (let i = Math.max(1, di - 12); i < Math.min(n - 1, di + 13); i++) { const w = sisi * (5.2 - d) * (0.5 + 0.5 * Math.cos((Math.PI * (i - di)) / 13)); r.x[i] += kx * w; r.z[i] += kz * w; }
    }
    // Sambungan antarruas dilicinkan; ujungnya tetap.
    for (let ulang = 0; ulang < 3; ulang++) for (const a of [r.x, r.z, r.lebar]) { let l = a[0]; for (let i = 1; i < n - 1; i++) { const v = a[i]; a[i] = 0.25 * l + 0.5 * v + 0.25 * a[i + 1]; l = v; } }
    // Yang masih menyinggung benda (deretan rak ski di mulut gondola) didorong menjauhinya, titik di sekitarnya ikut.
    for (let ulang = 0, ada = true; ulang < 30 && ada; ulang++) {
      ada = false;
      for (let i = 2; i < n - 2; i += 0.25) { // juga di antara titiknya: rak ski lebih pendek dari satu ruas
        const a = Math.floor(i), f = i - a, d = rintangan.jarak(r.x[a] + (r.x[a + 1] - r.x[a]) * f, r.z[a] + (r.z[a + 1] - r.z[a]) * f, 1.5);
        if (d >= 1.4) continue;
        ada = true;
        const { nx, nz } = rintangan;
        for (let k = Math.max(1, a - 3); k < Math.min(n - 1, a + 5); k++) { const w = (1.5 - d) * 0.6 * (1 - Math.abs(k - i) / 4); r.x[k] += nx * w; r.z[k] += nz * w; }
      }
    }
    const y = Float32Array.from(r.x, (x, i) => medan.tinggi(x, r.z[i]));
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      r.arah[i] = Math.atan2(-(r.x[b] - r.x[a]), -(r.z[b] - r.z[a]));
      r.turun[i] = (y[a] - y[b]) / ((b - a) * DS);
    }
    r.deret = ruas.find((u) => u.deret)?.deret ?? null;
    r.fitur = ruas.flatMap((u) => u.fitur ?? []).map((o) => {
      let d = Infinity, k = 0;
      for (let i = 0; i < n; i++) { const e = (r.x[i] - o.x) ** 2 + (r.z[i] - o.z) ** 2; if (e < d) { d = e; k = i; } }
      return { s: k * DS + (o.x - r.x[k]) * -Math.sin(r.arah[k]) + (o.z - r.z[k]) * -Math.cos(r.arah[k]), o };
    });
    for (let i = 1; i < n - 1; i++) r.lengkung[i] = -bungkus(r.arah[i + 1] - r.arah[i - 1]) / (2 * DS); // + = ke kanan
    return r;
  }
  const irisan = (j, s0, s1) => {
    const g = [], lebar = [];
    for (let s = s0; s < s1; s += DS) { const p = diJalur(j, s); g.push([p.x, p.z]); lebar.push(p.lebar); }
    const p = diJalur(j, s1); g.push([p.x, p.z]); lebar.push(p.lebar);
    return { g, lebar, jalur: j.id };
  };

  const semua = [];
  for (const u of ujung.values()) {
    const awal = [];
    for (const j of jalur) {
      const { d, s } = dekat(j, u.atas.x, u.atas.z);
      if (d > 130 || s > 0.3 * j.L) continue;
      const p = [];
      for (let t = s; t < s + 130; t += 12) p.push({ a: u.atas, b: diJalur(j, t), s: t });
      const c = sambungTerbaik(p);
      awal.push({ j, s: c.s, potongan: [{ g: c.g, lebar: LEBAR_SAMBUNG, jalur: 0 }], ruas: [j] });
    }
    const telusuri = (k) => {
      const { j, s: s0 } = k;
      // Keluar ke lift mana pun yang mulutnya dilewati.
      for (const t of ujung.values()) {
        const { d, s } = dekat(j, t.mulut.x, t.mulut.z);
        if (d > 110 || s < s0 + 150) continue;
        const p = [];
        for (let q = Math.max(s0 + 60, s - 130); q <= s - 12; q += 12) p.push({ a: diJalur(j, q), b: t.mulut, s: q, tambah: q - s });
        if (!p.length) continue;
        const c = sambungTerbaik(p);
        semua.push(bentuk([...k.potongan, irisan(j, s0, c.s), { g: c.g, lebar: LEBAR_SAMBUNG, jalur: 0 }], u.id, t.id, k.ruas));
      }
      if (k.ruas.length > 2) return;
      // Pindah ke jalur lain: di cabang tempat jalur itu berawal, atau di tempat jalur ini berakhir.
      for (const b of jalur) {
        if (k.ruas.some((r) => r.id === b.id)) continue;
        const c = dekat(j, b.garis[0][0], b.garis[0][1]), e = dekat(b, ...j.garis.at(-1));
        let dari, ke;
        if (c.d < 45 && c.s > s0 + 60) { dari = c.s; ke = 0; } else if (e.d < 45 && e.s < b.L - 250) { dari = j.L; ke = e.s; } else continue;
        const p = [];
        for (const m of [20, 40, 60]) for (const n of [25, 45, 70]) if (dari - m > s0) p.push({ a: diJalur(j, dari - m), b: diJalur(b, ke + n), s: dari - m, t: ke + n });
        if (!p.length) continue;
        const h = sambungTerbaik(p);
        telusuri({ j: b, s: h.t, potongan: [...k.potongan, irisan(j, s0, h.s), { g: h.g, lebar: 18, jalur: b.id }], ruas: [...k.ruas, b] });
      }
    };
    awal.forEach(telusuri);
  }
  const dari = new Map([...ujung.keys()].map((id) => [id, semua.filter((r) => r.lift === id)]));
  return { semua, dari, ujung, jalur };
}

// Titik rute pada jarak s, digeser lat meter ke kanan.
export function titik(r, s, lat, o) {
  const u = jepit(s / DS, 0, r.n - 1.0001), i = u | 0, f = u - i;
  const arah = r.arah[i] + bungkus(r.arah[i + 1] - r.arah[i]) * f;
  o.arah = arah;
  o.x = r.x[i] + (r.x[i + 1] - r.x[i]) * f + Math.cos(arah) * lat;
  o.z = r.z[i] + (r.z[i + 1] - r.z[i]) * f - Math.sin(arah) * lat;
  o.lebar = r.lebar[i] + (r.lebar[i + 1] - r.lebar[i]) * f;
  o.turun = r.turun[i] + (r.turun[i + 1] - r.turun[i]) * f;
  o.lengkung = r.lengkung[i] + (r.lengkung[i + 1] - r.lengkung[i]) * f;
  o.id = r.id[i];
  return o;
}

export function lengkungDi(r, s) {
  const u = jepit(s / DS, 0, r.n - 1.0001), i = u | 0;
  return r.lengkung[i] + (r.lengkung[i + 1] - r.lengkung[i]) * (u - i);
}

// Letak (x,z) terhadap rute di sekitar jarak s0: o.s dan o.lat (+ = kanan).
export function proyeksi(r, x, z, s0, o, jendela = 10) {
  const c = Math.round(s0 / DS);
  let d = Infinity;
  for (let i = Math.max(0, c - jendela), n = Math.min(r.n - 2, c + jendela); i <= n; i++) {
    const ax = r.x[i], az = r.z[i], dx = r.x[i + 1] - ax, dz = r.z[i + 1] - az, l2 = dx * dx + dz * dz || 1e-9;
    const t = jepit(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), ex = x - ax - dx * t, ez = z - az - dz * t, e = ex * ex + ez * ez;
    if (e < d) { d = e; o.s = (i + t) * DS; o.lat = (ez * dx - ex * dz) / Math.sqrt(l2); }
  }
  return o;
}
