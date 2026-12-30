// Vektor [x,y,z] dan quaternion [x,y,z,w] biasa supaya jalan di Node tanpa three.
export const jepit = (v, a, b) => (v < a ? a : v > b ? b : v);
export const halus = (a, b, v) => {
  const t = jepit((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const campur = (a, b, t) => a + (b - a) * t;
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const panjang = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const setel = (o, x, y, z) => { o[0] = x; o[1] = y; o[2] = z; return o; };
export const salin = (o, a) => { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; return o; };
// o = a + b*k
export const tambah = (o, a, b, k = 1) => {
  o[0] = a[0] + b[0] * k; o[1] = a[1] + b[1] * k; o[2] = a[2] + b[2] * k;
  return o;
};
export const silang = (o, a, b) => {
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
  o[0] = x; o[1] = y; o[2] = z;
  return o;
};
export const satuan = (o, a = o) => {
  const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
  o[0] = a[0] / l; o[1] = a[1] / l; o[2] = a[2] / l;
  return o;
};
// Selisih sudut terdekat, hasil -pi..pi.
export const bungkus = (a) => {
  a = (a + Math.PI) % (2 * Math.PI);
  return a < 0 ? a + Math.PI : a - Math.PI;
};

export const qKali = (o, a, b) => {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  o[0] = aw * bx + ax * bw + ay * bz - az * by;
  o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw;
  o[3] = aw * bw - ax * bx - ay * by - az * bz;
  return o;
};
export const qSatuan = (o) => {
  const l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2] + o[3] * o[3]) || 1;
  o[0] /= l; o[1] /= l; o[2] /= l; o[3] /= l;
  return o;
};
export const qPutar = (o, q, v) => {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  const a = v[0] + w * tx + y * tz - z * ty;
  const b = v[1] + w * ty + z * tx - x * tz;
  const c = v[2] + w * tz + x * ty - y * tx;
  o[0] = a; o[1] = b; o[2] = c;
  return o;
};
export const qBalik = (o, q) => { o[0] = -q[0]; o[1] = -q[1]; o[2] = -q[2]; o[3] = q[3]; return o; };
export const qSumbu = (o, x, y, z, sudut) => {
  const s = Math.sin(sudut / 2);
  o[0] = x * s; o[1] = y * s; o[2] = z * s; o[3] = Math.cos(sudut / 2);
  return o;
};
// Putaran yang memetakan +X ke kanan, +Y ke atas, +Z ke belakang (kolom matriks ortonormal).
export const qBasis = (o, kanan, atas, belakang) => {
  const a = kanan[0], b = atas[0], c = belakang[0];
  const d = kanan[1], e = atas[1], f = belakang[1];
  const g = kanan[2], h = atas[2], i = belakang[2];
  const t = a + e + i;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    o[3] = s / 4; o[0] = (h - f) / s; o[1] = (c - g) / s; o[2] = (d - b) / s;
  } else if (a > e && a > i) {
    const s = Math.sqrt(1 + a - e - i) * 2;
    o[3] = (h - f) / s; o[0] = s / 4; o[1] = (b + d) / s; o[2] = (c + g) / s;
  } else if (e > i) {
    const s = Math.sqrt(1 + e - a - i) * 2;
    o[3] = (c - g) / s; o[0] = (b + d) / s; o[1] = s / 4; o[2] = (f + h) / s;
  } else {
    const s = Math.sqrt(1 + i - a - e) * 2;
    o[3] = (d - b) / s; o[0] = (c + g) / s; o[1] = (f + h) / s; o[2] = s / 4;
  }
  return o;
};
const K = [0, 0, 0], B = [0, 0, 0], A = [0, 0, 0];
// Basis dari arah atas (dipertahankan persis) dan arah depan (diluruskan).
export const qArah = (o, atas, depan) => {
  satuan(A, atas);
  silang(K, depan, A);
  satuan(K);
  silang(B, K, A);
  return qBasis(o, K, A, B);
};
export const qSlerp = (o, a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  let u = 1 - t, v = t;
  if (d < 0.9995) {
    const w = Math.acos(d), n = Math.sin(w);
    u = Math.sin((1 - t) * w) / n; v = Math.sin(t * w) / n;
  }
  v *= s;
  o[0] = a[0] * u + b[0] * v; o[1] = a[1] * u + b[1] * v; o[2] = a[2] * u + b[2] * v; o[3] = a[3] * u + b[3] * v;
  return qSatuan(o);
};
export const qSudut = (a, b) =>
  2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));

export function buatAcak(benih) {
  let s = (benih * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
// Derau nilai 1D halus, -1..1.
export function derau(x, benih = 0) {
  const i = Math.floor(x), f = x - i;
  const a = Math.sin((i + benih * 57.3) * 127.1) * 43758.5453, b = Math.sin((i + 1 + benih * 57.3) * 127.1) * 43758.5453;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return ((a - Math.floor(a)) * (1 - u) + (b - Math.floor(b)) * u) * 2 - 1;
}
