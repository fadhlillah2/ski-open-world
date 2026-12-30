// Penyusun geometri: kotak bertalang, pipa, bubutan, ekstrusi, permukaan bebas; keluar sebagai satu BufferGeometry per bahan.
import * as THREE from 'three';
import { LAPIS } from './bahan.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

export class Bentuk {
  constructor() {
    this.p = []; this.n = []; this.uv = []; this.w = []; this.b = []; this.i = [];
    this.m = new THREE.Matrix4(); this.tumpuk = [];
    this.pakai('cat', 0xffffff);
  }

  // kasar: pengali kekasaran lapisan; salju: 0..1 kepekaan tertutup salju; putar: serat diputar 90 derajat.
  pakai(lapis, warna, { metal = 0, kasar = 1, salju = 1, putar = false, bendera = 0, alfa = 1, ubin = 1 } = {}) {
    const l = LAPIS[lapis], c = new THREE.Color(warna);
    this.gaya = { i: l.i, bendera, ubin: l.ubin * ubin, metal, kasar, salju, putar, alfa };
    this.gaya.rgb = [1, 3, 5].map((k) => parseInt(`#${c.getHexString(THREE.SRGBColorSpace)}`.slice(k, k + 2), 16) / 255);
    return this;
  }

  dalam(kerja, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
    this.tumpuk.push(this.m.clone());
    const sk = Array.isArray(s) ? V(...s) : V(s, s, s);
    this.m.multiply(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), sk));
    kerja(this);
    this.m = this.tumpuk.pop();
    return this;
  }

  titik(x, y, z, nx, ny, nz, u, v, ao = 1) {
    const g = this.gaya, e = this.m.elements, k = this.p.length / 3;
    this.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    // Skala bisa tak seragam: normal dibagi kuadrat skala sumbu.
    const sx = e[0] ** 2 + e[1] ** 2 + e[2] ** 2, sy = e[4] ** 2 + e[5] ** 2 + e[6] ** 2, sz = e[8] ** 2 + e[9] ** 2 + e[10] ** 2;
    const a = nx / sx, b = ny / sy, c = nz / sz;
    let X = e[0] * a + e[4] * b + e[8] * c, Y = e[1] * a + e[5] * b + e[9] * c, Z = e[2] * a + e[6] * b + e[10] * c;
    const l = Math.hypot(X, Y, Z) || 1;
    this.n.push(X / l, Y / l, Z / l);
    if (g.putar) this.uv.push(v / g.ubin, u / g.ubin); else this.uv.push(u / g.ubin, v / g.ubin);
    this.w.push(g.rgb[0], g.rgb[1], g.rgb[2], ao * g.alfa);
    this.b.push((g.i + g.bendera) / 255, g.metal, g.kasar / 2, g.salju);
    return k;
  }
  segi(a, b, c) { this.i.push(a, b, c); }

  // Muka datar segi empat a,b,c,d berlawanan jarum jam dari luar; dibagi nu x nv.
  muka(a, b, c, d, nu = 1, nv = 1, geserU = 0, geserV = 0) {
    const A = V(...a), B = V(...b), C = V(...c), D = V(...d);
    const eu = V().subVectors(B, A), ev = V().subVectors(D, A), n = V().crossVectors(eu, ev).normalize();
    const lu = eu.length(), lv = ev.length(), k0 = this.p.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv;
      const q = V().addScaledVector(A, (1 - s) * (1 - t)).addScaledVector(B, s * (1 - t)).addScaledVector(C, s * t).addScaledVector(D, (1 - s) * t);
      this.titik(q.x, q.y, q.z, n.x, n.y, n.z, s * lu + geserU, t * lv + geserV);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = k0 + j * (nu + 1) + i;
      this.segi(k, k + 1, k + nu + 2); this.segi(k, k + nu + 2, k + nu + 1);
    }
    return this;
  }

  // Kotak berpusat di (x,y,z); t = talang tepi. Serat memanjang di sumbu terpanjang bila `serat`.
  kotak(w, h, d, x = 0, y = 0, z = 0, { t = 0, bagi = 0, acak = 0 } = {}) {
    const a = w / 2, b = h / 2, c = d / 2, ta = Math.min(t, a * 0.9, b * 0.9, c * 0.9);
    const u0 = acak * 7.13, v0 = acak * 3.71;
    const n = (l) => (bagi ? Math.max(1, Math.round(l / bagi)) : 1);
    this.dalam(() => {
      const A = a - ta, B = b - ta, C = c - ta;
      this.muka([-A, -B, c], [A, -B, c], [A, B, c], [-A, B, c], n(w), n(h), u0 - A, v0 - B);
      this.muka([A, -B, -c], [-A, -B, -c], [-A, B, -c], [A, B, -c], n(w), n(h), u0 - A, v0 - B);
      this.muka([a, -B, C], [a, -B, -C], [a, B, -C], [a, B, C], n(d), n(h), u0 - C, v0 - B);
      this.muka([-a, -B, -C], [-a, -B, C], [-a, B, C], [-a, B, -C], n(d), n(h), u0 - C, v0 - B);
      this.muka([-A, b, C], [A, b, C], [A, b, -C], [-A, b, -C], n(w), n(d), u0 - A, v0 - C);
      this.muka([-A, -b, -C], [A, -b, -C], [A, -b, C], [-A, -b, C], n(w), n(d), u0 - A, v0 - C);
      if (!ta) return;
      for (const sy of [-1, 1]) for (const sz of [-1, 1]) this.tepi([-A, sy * b, sz * C], [A, sy * b, sz * C], [-A, sy * B, sz * c], [A, sy * B, sz * c], [0, sy, sz]);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.tepi([sx * a, -B, sz * C], [sx * a, B, sz * C], [sx * A, -B, sz * c], [sx * A, B, sz * c], [sx, 0, sz]);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) this.tepi([sx * a, sy * B, -C], [sx * a, sy * B, C], [sx * A, sy * b, -C], [sx * A, sy * b, C], [sx, sy, 0]);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const k = [[sx * a, sy * B, sz * C], [sx * A, sy * b, sz * C], [sx * A, sy * B, sz * c]];
        const g = k.map((q) => this.titik(...q, sx, sy, sz, q[0] + u0, q[1] + v0));
        if (sx * sy * sz > 0) this.segi(g[0], g[1], g[2]); else this.segi(g[0], g[2], g[1]);
      }
    }, { x, y, z });
    return this;
  }
  tepi(a, b, c, d, n) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const g = [this.titik(...a, ...n, 0, 0), this.titik(...b, ...n, l, 0), this.titik(...c, ...n, 0, 0.02), this.titik(...d, ...n, l, 0.02)];
    const e = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(V(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
    if (e.dot(V(...n)) > 0) { this.segi(g[0], g[1], g[2]); this.segi(g[1], g[3], g[2]); } else { this.segi(g[0], g[2], g[1]); this.segi(g[1], g[2], g[3]); }
  }

  // Balok dari titik p ke q berpenampang l x t (t ke arah atas).
  balok(p, q, l, t, opsi = {}) {
    const P = V(...p), Q = V(...q), d = V().subVectors(Q, P), pj = d.length();
    const z = d.clone().normalize(), atas = Math.abs(z.y) > 0.98 ? V(0, 0, 1) : V(0, 1, 0);
    const x = V().crossVectors(atas, z).normalize(), y = V().crossVectors(z, x);
    this.tumpuk.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().makeBasis(x, y, z).setPosition(P.add(Q).multiplyScalar(0.5)));
    const g = this.gaya;
    this.gaya = { ...g, putar: g.i === LAPIS.balok.i ? true : g.putar };
    this.kotak(l, t, pj, 0, 0, 0, opsi);
    this.gaya = g;
    this.m = this.tumpuk.pop();
    return this;
  }

  // Tabung lurus/kerucut dari p ke q. tutup: 0 tanpa, 1 kedua ujung.
  tabung(p, q, r1, r2 = r1, sisi = 10, tutup = 1, bagi = 1) {
    const P = V(...p), Q = V(...q), d = V().subVectors(Q, P), pj = d.length();
    d.normalize();
    const a = Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), x = V().crossVectors(a, d).normalize(), y = V().crossVectors(d, x);
    const miring = (r1 - r2) / pj, k0 = this.p.length / 3, kel = TAU * Math.max(r1, r2);
    for (let j = 0; j <= bagi; j++) for (let i = 0; i <= sisi; i++) {
      const f = j / bagi, s = (i / sisi) * TAU, c = Math.cos(s), t = Math.sin(s), r = r1 + (r2 - r1) * f;
      const nx = x.x * c + y.x * t, ny = x.y * c + y.y * t, nz = x.z * c + y.z * t;
      this.titik(P.x + d.x * pj * f + nx * r, P.y + d.y * pj * f + ny * r, P.z + d.z * pj * f + nz * r, nx + d.x * miring, ny + d.y * miring, nz + d.z * miring, (i / sisi) * kel, f * pj);
    }
    for (let j = 0; j < bagi; j++) for (let i = 0; i < sisi; i++) {
      const k = k0 + j * (sisi + 1) + i;
      this.segi(k, k + 1, k + sisi + 2); this.segi(k, k + sisi + 2, k + sisi + 1);
    }
    if (tutup) for (const [T, r, s] of [[P, r1, -1], [Q, r2, 1]]) if (r > 0.004) {
      const t0 = this.titik(T.x, T.y, T.z, d.x * s, d.y * s, d.z * s, 0, 0);
      const c = [];
      for (let i = 0; i < sisi; i++) {
        const a_ = (i / sisi) * TAU, cx = Math.cos(a_) * r, cy = Math.sin(a_) * r;
        c.push(this.titik(T.x + x.x * cx + y.x * cy, T.y + x.y * cx + y.y * cy, T.z + x.z * cx + y.z * cy, d.x * s, d.y * s, d.z * s, cx, cy));
      }
      for (let i = 0; i < sisi; i++) if (s > 0) this.segi(t0, c[i], c[(i + 1) % sisi]); else this.segi(t0, c[(i + 1) % sisi], c[i]);
    }
    return this;
  }

  // Pipa mengikuti titik-titik; sudut dibulatkan dengan jari-jari `lengkung`.
  pipa(titik, r, { sisi = 8, lengkung = 0, ruas = 4, tutup = true } = {}) {
    let P = titik.map((t) => V(...t));
    if (lengkung) {
      const H = [P[0]];
      for (let i = 1; i < P.length - 1; i++) {
        const a = V().subVectors(P[i - 1], P[i]), b = V().subVectors(P[i + 1], P[i]);
        const l = Math.min(lengkung, a.length() * 0.49, b.length() * 0.49);
        const s = P[i].clone().addScaledVector(a.normalize(), l), e = P[i].clone().addScaledVector(b.normalize(), l);
        for (let k = 0; k <= ruas; k++) {
          const t = k / ruas;
          H.push(V().addScaledVector(s, (1 - t) ** 2).addScaledVector(P[i], 2 * t * (1 - t)).addScaledVector(e, t * t));
        }
      }
      H.push(P.at(-1));
      P = H;
    }
    const T = P.map((q, i) => V().subVectors(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]).normalize());
    let x = V().crossVectors(Math.abs(T[0].y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), T[0]).normalize();
    const k0 = this.p.length / 3;
    let pj = 0;
    for (let j = 0; j < P.length; j++) {
      if (j) pj += P[j].distanceTo(P[j - 1]);
      x = x.addScaledVector(T[j], -x.dot(T[j])).normalize();
      const y = V().crossVectors(T[j], x);
      for (let i = 0; i <= sisi; i++) {
        const s = (i / sisi) * TAU, c = Math.cos(s), t = Math.sin(s);
        const nx = x.x * c + y.x * t, ny = x.y * c + y.y * t, nz = x.z * c + y.z * t;
        this.titik(P[j].x + nx * r, P[j].y + ny * r, P[j].z + nz * r, nx, ny, nz, (i / sisi) * TAU * r, pj);
      }
    }
    for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < sisi; i++) {
      const k = k0 + j * (sisi + 1) + i;
      this.segi(k, k + 1, k + sisi + 2); this.segi(k, k + sisi + 2, k + sisi + 1);
    }
    if (tutup) for (const [j, s] of [[0, -1], [P.length - 1, 1]]) {
      const n = T[j], c = this.titik(P[j].x, P[j].y, P[j].z, n.x * s, n.y * s, n.z * s, 0, 0), g = [];
      for (let i = 0; i <= sisi; i++) { const q = (k0 + j * (sisi + 1) + i) * 3; g.push(this.salinTitik(q, n.x * s, n.y * s, n.z * s)); }
      for (let i = 0; i < sisi; i++) if (s > 0) this.segi(c, g[i], g[i + 1]); else this.segi(c, g[i + 1], g[i]);
    }
    return this;
  }
  // Titik yang sudah di koordinat akhir, diberi normal baru (dalam kerangka saat ini).
  salinTitik(q, nx, ny, nz) {
    const k = this.titik(0, 0, 0, nx, ny, nz, 0, 0);
    for (let c = 0; c < 3; c++) this.p[k * 3 + c] = this.p[q + c];
    return k;
  }

  // Bubutan mengelilingi +Y; profil = [[r, y], ...] dari bawah ke atas. tajam: normal per ruas.
  bubut(profil, sisi = 16, { x = 0, y = 0, z = 0, tajam = true, dari = 0, sampai = TAU } = {}) {
    let pj = 0;
    const ruas = [];
    for (let j = 0; j < profil.length - 1; j++) {
      const [r0, y0] = profil[j], [r1, y1] = profil[j + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1e-6;
      ruas.push([(y1 - y0) / l, -(r1 - r0) / l, l]);
    }
    const halusN = (j) => {
      const a = ruas[Math.max(j - 1, 0)], b = ruas[Math.min(j, ruas.length - 1)], l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
      return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
    };
    for (let j = 0; j < ruas.length; j++) {
      const k0 = this.p.length / 3, l = ruas[j][2];
      for (const e of [0, 1]) for (let i = 0; i <= sisi; i++) {
        const s = dari + (i / sisi) * (sampai - dari), c = Math.cos(s), t = Math.sin(s), [r, h] = profil[j + e], n = tajam ? ruas[j] : halusN(j + e);
        this.titik(x + r * c, y + h, z - r * t, n[0] * c, n[1], -n[0] * t, (i / sisi) * (sampai - dari) * Math.max(r, 0.05), pj + e * l);
      }
      for (let i = 0; i < sisi; i++) { const k = k0 + i; this.segi(k, k + 1, k + sisi + 2); this.segi(k, k + sisi + 2, k + sisi + 1); }
      pj += l;
    }
    return this;
  }

  // Ekstrusi poligon XY (berlawanan jarum jam) sepanjang z dari z0 ke z1.
  ekstrusi(poli, z0, z1, { samping = true, depan = true, belakang = true } = {}) {
    const P = poli.map(([x, y]) => new THREE.Vector2(x, y));
    if (THREE.ShapeUtils.isClockWise(P)) P.reverse();
    const segi = THREE.ShapeUtils.triangulateShape(P, []);
    for (const [ada, z, s] of [[depan, z1, 1], [belakang, z0, -1]]) if (ada) {
      const k = this.p.length / 3;
      for (const q of P) this.titik(q.x, q.y, z, 0, 0, s, q.x, q.y);
      for (const [a, b, c] of segi) if (s > 0) this.segi(k + a, k + b, k + c); else this.segi(k + a, k + c, k + b);
    }
    if (samping) {
      let u = 0;
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length], l = a.distanceTo(b);
        const nx = (b.y - a.y) / l, ny = -(b.x - a.x) / l;
        const g = [this.titik(a.x, a.y, z0, nx, ny, 0, 0, u), this.titik(b.x, b.y, z0, nx, ny, 0, 0, u + l), this.titik(b.x, b.y, z1, nx, ny, 0, z1 - z0, u + l), this.titik(a.x, a.y, z1, nx, ny, 0, z1 - z0, u)];
        this.segi(g[0], g[1], g[2]); this.segi(g[0], g[2], g[3]);
        u += l;
      }
    }
    return this;
  }

  // Permukaan bebas f(u,v) -> [x,y,z], u,v 0..1; normal dari selisih hingga, ke arah du x dv.
  permukaan(f, nu, nv, { balik = false } = {}) {
    const e = 1e-3, k0 = this.p.length / 3, s = balik ? -1 : 1;
    const a = V(), b = V(), sel = (u, v) => f(Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)));
    let pu = 0;
    const barisU = [];
    for (let i = 0; i <= nu; i++) { if (i) pu += V(...sel(i / nu, 0.5)).distanceTo(V(...sel((i - 1) / nu, 0.5))); barisU.push(pu); }
    let pv = 0;
    for (let j = 0; j <= nv; j++) {
      if (j) pv += V(...sel(0.5, j / nv)).distanceTo(V(...sel(0.5, (j - 1) / nv)));
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv, q = sel(u, v);
        const silang = (u, v) => { a.set(...sel(u + e, v)).sub(b.set(...sel(u - e, v))); return a.cross(V(...sel(u, v + e)).sub(b.set(...sel(u, v - e)))); };
        // Di kutub (satu baris menyusut jadi titik) hasil silangnya nol: pakai normal terdekat ke arah tengah, karena normal nol menjadi NaN di shader.
        silang(u, v);
        for (let g = 0.02; a.length() < 1e-10 && g < 1; g *= 1.8) silang(u + (0.5 - u) * g, v + (0.5 - v) * g);
        a.normalize();
        this.titik(...q, a.x * s, a.y * s, a.z * s, barisU[i], pv);
      }
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = k0 + j * (nu + 1) + i;
      if (s > 0) { this.segi(k, k + 1, k + nu + 2); this.segi(k, k + nu + 2, k + nu + 1); } else { this.segi(k, k + nu + 2, k + 1); this.segi(k, k + nu + 1, k + nu + 2); }
    }
    return this;
  }

  // Oklusi sekitar per vertex lewat kisi voksel: sudut, bawah atap, dan sela jadi gelap.
  oklusi({ voksel = 0.12, jauh = 1.6, kuat = 0.85, lantai = null } = {}) {
    const P = this.p, N = this.n, I = this.i, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < P.length; k++) { lo[k % 3] = Math.min(lo[k % 3], P[k]); hi[k % 3] = Math.max(hi[k % 3], P[k]); }
    let h = voksel;
    let d = lo.map((a, c) => Math.ceil((hi[c] - a) / h) + 3);
    while (d[0] * d[1] * d[2] > 6e6) { h *= 1.25; d = lo.map((a, c) => Math.ceil((hi[c] - a) / h) + 3); }
    const isi = new Uint8Array(d[0] * d[1] * d[2]);
    const tanda = (x, y, z) => { isi[(Math.floor((x - lo[0]) / h) + 1) + d[0] * ((Math.floor((y - lo[1]) / h) + 1) + d[1] * (Math.floor((z - lo[2]) / h) + 1))] = 1; };
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const lab = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]), lac = Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]);
      const lbc = Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2]);
      const n = Math.max(1, Math.ceil(Math.max(lab, lac, lbc) / (h * 0.7)));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const u = i / n, v = j / n, w = 1 - u - v;
        tanda(P[a] * w + P[b] * u + P[c] * v, P[a + 1] * w + P[b + 1] * u + P[c + 1] * v, P[a + 2] * w + P[b + 2] * u + P[c + 2] * v);
      }
    }
    // 14 arah tetap pada setengah bola, dipilih menurut kosinus.
    const arah = [];
    for (let i = 0; i < 28; i++) { const y = 1 - (2 * (i + 0.5)) / 28, r = Math.sqrt(1 - y * y), s = i * 2.399963; arah.push([Math.cos(s) * r, y, Math.sin(s) * r]); }
    const simpan = new Map(), langkah = Math.ceil(jauh / (h * 0.9));
    for (let k = 0; k < P.length; k += 3) {
      const kunci = `${Math.round(P[k] * 50)},${Math.round(P[k + 1] * 50)},${Math.round(P[k + 2] * 50)},${Math.round(N[k] * 3)},${Math.round(N[k + 1] * 3)},${Math.round(N[k + 2] * 3)}`;
      let ao = simpan.get(kunci);
      if (ao === undefined) {
        let tutup = 0, total = 0;
        for (const [dx, dy, dz] of arah) {
          const c = dx * N[k] + dy * N[k + 1] + dz * N[k + 2];
          if (c < 0.12) continue;
          total += c;
          for (let s = 1; s <= langkah; s++) {
            const j = h * (0.6 + s * 0.9);
            const x = P[k] + N[k] * h * 1.1 + dx * j, y = P[k + 1] + N[k + 1] * h * 1.1 + dy * j, z = P[k + 2] + N[k + 2] * h * 1.1 + dz * j;
            if (lantai !== null && y < lantai) { tutup += c * 0.25 * (1 - s / (langkah + 1)); break; }
            const ix = Math.floor((x - lo[0]) / h) + 1, iy = Math.floor((y - lo[1]) / h) + 1, iz = Math.floor((z - lo[2]) / h) + 1;
            if (ix < 0 || iy < 0 || iz < 0 || ix >= d[0] || iy >= d[1] || iz >= d[2]) break;
            if (isi[ix + d[0] * (iy + d[1] * iz)]) { tutup += c * (1 - (0.6 * s) / langkah); break; }
          }
        }
        ao = 1 - kuat * Math.min(1, tutup / total);
        simpan.set(kunci, ao);
      }
      // Salju meneruskan cahaya: lekuknya tidak pernah segelap benda padat.
      this.w[(k / 3) * 4 + 3] *= Math.round(this.b[(k / 3) * 4] * 255) % 32 === 10 ? 0.7 + 0.3 * ao : ao;
    }
    return this;
  }

  // Dicerminkan terhadap bidang x=0.
  cermin() {
    for (let k = 0; k < this.p.length; k += 3) { this.p[k] *= -1; this.n[k] *= -1; }
    for (let k = 0; k < this.i.length; k += 3) { const a = this.i[k + 1]; this.i[k + 1] = this.i[k + 2]; this.i[k + 2] = a; }
    return this;
  }

  get segitiga() { return this.i.length / 3; }

  geometri() {
    const g = new THREE.BufferGeometry(), u8 = (a) => new THREE.BufferAttribute(Uint8Array.from(a, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255)), 4, true);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.n.flatMap((v, i) => (i % 3 === 2 ? [v, 0] : [v])), (v) => Math.round(v * 127)), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('warna', u8(this.w));
    g.setAttribute('bahan', u8(this.b));
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    g.computeBoundingSphere();
    return g;
  }
}
