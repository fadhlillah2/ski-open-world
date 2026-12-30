// Jejak di salju: tekstur bergulir toroidal di sekitar kamera, ditulis langsung lewat WebGL2.
// Kontrak dengan render medan, yang membacanya sendiri:
//   uv = xz_dunia / ukuran dengan pengulangan; sah selama |xz - pusat| < ukuran / 2.
//   R = kedalaman turun (m), G = tinggi tumpukan di tepi (m), B = kehancuran 0..1.
import { ExternalTexture, Vector2 } from 'three';

const BAGI = 15; // float per cap
const MAKS_CAP = 1024;
const TINGKAT = 7;
const GULIR = 4; // meter; kelipatan 2^TINGKAT texel supaya mip strip yang dibersihkan tetap pas

export const JENIS = { ski: 0, kawah: 1, tongkat: 2, bersih: 3 };

const V_CAP = `#version 300 es
layout(location=0) in vec4 a; // pusat (m, dalam petak), arah ski (x,z)
layout(location=1) in vec4 b; // ujung depan, ujung belakang, sapuan ke kanan (bertanda), setengah lebar
layout(location=2) in vec4 c; // dalam, tepi kiri, tepi kanan, hancur
layout(location=3) in vec3 d; // jenis + miring*0.4, sapuan ke depan, licin
uniform float ukuran;
flat out vec4 vB, vC; flat out float vJenis, vMiring, vMaju, vLicin; flat out vec2 vArah; out vec2 vL, vDunia;
void main() {
  vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float tepi = max(c.y, c.z) > 0.0 ? 0.10 + 7.0 * max(c.y, c.z) + b.w * 0.6 : 0.05;
  vJenis = floor(d.x + 0.5); vMiring = (d.x - vJenis) / 0.4; vMaju = d.y; vLicin = d.z;
  if (vJenis > 2.5) tepi = 0.0;
  vec2 f = a.zw, r = vec2(-f.y, f.x);
  vL.x = mix(min(b.z, 0.0) - b.w - tepi, max(b.z, 0.0) + b.w + tepi, k.x);
  vL.y = mix(b.y - max(d.y, 0.0) - tepi, b.x - min(d.y, 0.0) + tepi, k.y);
  vec2 p = a.xy + r * vL.x + f * vL.y;
  vDunia = p; vArah = f; vB = b; vC = c;
  gl_Position = vec4(p / ukuran * 2.0 - 1.0, 0.0, 1.0);
}`;

const F_CAP = `#version 300 es
precision highp float;
flat in vec4 vB, vC; flat in float vJenis, vMiring, vMaju, vLicin; flat in vec2 vArah; in vec2 vL, vDunia; out vec4 o;
float h(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
void main() {
  if (vJenis > 2.5) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float kasar = n(vDunia * 28.0), gumpal = n(vDunia * 11.0 + 7.0) * 0.6 + kasar * 0.4;
  float dalam, tepiKi, tepiKa, isi, akhir = 1.0;
  float halus = 0.012 + vB.w * 0.25;
  if (vJenis < 0.5) {
    // Jejak ski: alas ski (persegi) disapu dari posisi lalu ke posisi kini, jadi segi enam cembung.
    vec2 g = vec2(vB.z, -vMaju), H = vec2(vB.w, (vB.x - vB.y) * 0.5), q = vL - vec2(0.0, (vB.x + vB.y) * 0.5) - g * 0.5;
    // Dinding salju bubuk runtuh: tepinya landai sebanding kedalaman dan tidak rata.
    halus += 0.35 * vC.x;
    float runtuh = (gumpal - 0.5) * (min(vC.x, 0.2) * 1.3 + 0.10 * max(vC.y, vC.z)), runtuhan = smoothstep(0.03, 0.10, vC.x);
    float lg = length(g);
    vec2 arah = lg > 0.004 ? -g / lg : vec2(0.0, 1.0), tegak = vec2(arah.y, -arah.x);
    float kanan = dot(q, tegak), maju = dot(q, arah);
    float sSisi = abs(kanan) - dot(abs(tegak), H);
    float s = max(max(abs(q.x) - H.x - abs(g.x) * 0.5, abs(q.y) - H.y - abs(g.y) * 0.5), sSisi);
    // Bidang selip menipis ke tepinya dan tepinya tergigit, tidak terpotong lurus.
    s += runtuh + vLicin * 0.16 * (n(vDunia * 2.6 + 4.0) * 0.6 + n(vDunia * 7.0) * 0.4 - 0.4); halus += 0.03 * vLicin;
    isi = 1.0 - smoothstep(-halus, halus, s);
    // Kemiringan dasar alur diukur melintang arah gerak: tetap sepanjang sapuan, jadi cap yang bersambung tidak bergerigi.
    float t = clamp(kanan / dot(abs(tegak), H), -1.0, 1.0) * sign(arah.y + 1e-4);
    // Ski yang rebah di salju keras hanya menggores dengan kedua tepinya.
    float bentuk = mix(mix(0.3 + 0.7 * t * t, 1.0, max(runtuhan, vLicin)), 0.55 + 0.45 * t * sign(vMiring), abs(vMiring));
    // Bidang yang tersapu licin; goresannya panjang searah gerak, tebal-tipisnya acak, tidak lebih halus dari dua texel.
    // Arahnya dibulatkan ke 32 mata angin yang dilebur: sumbu yang ikut berputar menggeser polanya di tiap cap sehingga bertangga.
    vec2 gerak = vec2(-vArah.y, vArah.x) * arah.x + vArah * arah.y; // di dunia; arah sendiri di kerangka ski
    float gores = 0.0, mata = atan(gerak.y, gerak.x) * 5.0929582, lebur = smoothstep(0.25, 0.75, fract(mata));
    for (int i = 0; i < 2 && vLicin > 0.0; i++) {
      float a = (floor(mata) + float(i)) / 5.0929582; vec2 u = vec2(cos(a), sin(a)), garis = vec2(dot(vDunia, vec2(-u.y, u.x)), dot(vDunia, u));
      gores += (i == 0 ? 1.0 - lebur : lebur) * (n(garis * vec2(15.0, 0.5)) - 0.5) * smoothstep(0.35, 0.8, n(garis * vec2(3.1, 0.35) + 5.0)) * 1.6;
    }
    // Tepi menggigit tak rata: alurnya menebal dan menipis, tetapi tak pernah putus.
    float gigit = mix(mix(0.45, 1.15, smoothstep(0.30, 0.68, n(vDunia * 0.9 + 2.0) * 0.55 + n(vDunia * 3.7 + 9.0) * 0.45)), 1.0, runtuhan);
    dalam = vC.x * gigit * bentuk * (1.0 + 1.5 * vLicin * gores + (0.25 - 0.22 * vLicin) * (kasar - 0.5) + runtuhan * (0.9 * (n(vDunia * 4.3 + 3.0) - 0.5) + 0.8 * (gumpal - 0.5)));
    // Tumpukan hanya di kedua sisi arah gerak, tidak di ujung, supaya cap yang bersambung menjadi satu gundukan.
    float puncak = max(vC.y, vC.z), lt = 0.015 + 0.9 * puncak + vB.w * 0.25, jauhPuncak = (sSisi - lt) / lt;
    float ujung = 1.0 - smoothstep(0.0, 0.08, abs(maju) - lg * 0.5 - dot(abs(arah), H) * 0.5);
    // Salju yang terdorong menepi tidak merata: di satu tempat menumpuk, di tempat lain habis, dengan bongkah lepas yang jarang di luarnya.
    float rumpun = smoothstep(0.30, 0.78, n(vDunia * 1.9 + 3.0) * 0.55 + n(vDunia * 5.3 + 1.0) * 0.45);
    float bongkah = smoothstep(0.66, 0.86, n(vDunia * 13.0 + 11.0)) * exp(-max(sSisi, 0.0) / (0.03 + 3.2 * puncak));
    float gundukan = exp(-jauhPuncak * jauhPuncak) * mix(rumpun, 0.25 + 0.75 * rumpun, runtuhan) + bongkah * rumpun;
    akhir = ujung;
    tepiKi = kanan < 0.0 ? gundukan * vC.y : 0.0;
    tepiKa = kanan > 0.0 ? gundukan * vC.z : 0.0;
  } else {
    // Kawah: bekas badan, pendaratan, atau lubang tongkat.
    vec2 q = vec2(vL.x / vB.w, vL.y / vB.x);
    float r = length(q) * (vJenis > 1.5 ? 1.0 : 1.0 + 0.5 * (gumpal - 0.5));
    isi = 1.0 - smoothstep(vJenis > 1.5 ? 0.1 : 0.6, 1.0, r); // lubang tongkat melandai sampai bibirnya
    dalam = vC.x * (vJenis > 1.5 ? 1.0 : 0.6 + 0.8 * gumpal);
    float bibir = (r - 1.18) / 0.22;
    tepiKi = vC.y * exp(-bibir * bibir); tepiKa = 0.0;
  }
  float tepi = (tepiKi + tepiKa) * (0.35 + 1.3 * gumpal);
  float luar = clamp((tepiKi + tepiKa) / max(max(vC.y, vC.z), 1e-4) * 1.4, 0.0, 1.0) * akhir * (1.0 - isi);
  float alfa = max(isi, luar);
  o = vec4(isi * dalam, luar * tepi, mix(luar * (vJenis > 1.5 ? vC.w : 0.55), vC.w * (1.0 - 0.95 * vLicin), isi) * alfa, alfa);
}`;

function buatProgram(gl, v, f) {
  const p = gl.createProgram();
  for (const [jenis, sumber] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
    const s = gl.createShader(jenis);
    gl.shaderSource(s, sumber);
    gl.compileShader(s);
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  return p;
}
const lipat = (v, u) => v - Math.floor(v / u) * u;

export function buatJejak({ renderer, resolusi }) {
  const ukuran = 128; // m, sisi petak
  const gl = renderer.getContext();
  if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('Jejak salju butuh EXT_color_buffer_float.');
  const tekstur = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tekstur);
  gl.texStorage2D(gl.TEXTURE_2D, TINGKAT + 1, gl.R11F_G11F_B10F, resolusi, resolusi);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const pasang = [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR]];
  for (const [k, v] of pasang) gl.texParameteri(gl.TEXTURE_2D, k, v);
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  const fbo = Array.from({ length: TINGKAT + 1 }, (_, i) => {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tekstur, i);
    gl.viewport(0, 0, resolusi >> i, resolusi >> i);
    gl.clearColor(0, 0, 0, 0);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return f;
  });
  const pCap = buatProgram(gl, V_CAP, F_CAP);
  let uCap; // ditanyakan saat pemakaian pertama; bertanya tepat sesudah link memaksa menunggu kompilator
  const caps = new Float32Array(MAKS_CAP * BAGI);
  const vao = gl.createVertexArray(), buf = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, caps.byteLength, gl.DYNAMIC_DRAW);
  [4, 4, 4, 3].forEach((n, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, BAGI * 4, i * 16);
    gl.vertexAttribDivisor(i, 1);
  });
  gl.bindVertexArray(null);
  let kotak = []; // [x0, z0, x1, z1] dalam meter petak yang mip-nya perlu dihitung ulang
  const dalamSaja = new Uint8Array(MAKS_CAP);
  let nCap = 0, awal = true;
  renderer.resetState();

  const three = new ExternalTexture(tekstur);
  three.image = { width: resolusi, height: resolusi }; // dibaca render medan untuk ukuran texel
  const pusat = new Vector2();

  function kotakKotor(x0, z0, x1, z1) {
    // Digabung dengan kotak yang berdekatan: satu pemain cukup satu kotak per frame.
    const k = kotak.find((b) => x0 < b[2] + 1 && x1 > b[0] - 1 && z0 < b[3] + 1 && z1 > b[1] - 1);
    if (k) { k[0] = Math.min(k[0], x0); k[1] = Math.min(k[1], z0); k[2] = Math.max(k[2], x1); k[3] = Math.max(k[3], z1); } else kotak.push([x0, z0, x1, z1]);
  }
  // x,z dunia; ax,az arah ski; depan/belakang (m, belakang negatif); w setengah lebar.
  // sapu, maju: dari mana ski datang, ke kanan (bertanda) dan ke belakang, relatif posisi kini. licin: 0..1, bidang yang tersapu.
  // perdalam: hanya menambah dalamnya; ski yang setengah terangkat tidak menimbun alur yang sudah ditekannya.
  function cap(jenis, x, z, ax, az, depan, belakang, sapu, w, dalam, tepiKi, tepiKa, hancur, miring = 0, maju = 0, licin = 0, perdalam = false) {
    const jari = Math.max(Math.abs(depan), Math.abs(belakang)) + Math.abs(sapu) + Math.abs(maju) + w * 2 + 0.3;
    if (Math.abs(x - pusat.x) > ukuran / 2 - jari || Math.abs(z - pusat.y) > ukuran / 2 - jari) return;
    const px = lipat(x, ukuran), pz = lipat(z, ukuran);
    for (const gx of px < jari ? [0, ukuran] : px > ukuran - jari ? [0, -ukuran] : [0]) {
      for (const gz of pz < jari ? [0, ukuran] : pz > ukuran - jari ? [0, -ukuran] : [0]) {
        if (nCap >= MAKS_CAP) return;
        dalamSaja[nCap] = +perdalam;
        caps.set([px + gx, pz + gz, ax, az, depan, belakang, sapu, w, dalam, tepiKi, tepiKa, hancur, jenis + Math.max(-1, Math.min(1, miring)) * 0.4, maju, licin], nCap++ * BAGI);
      }
    }
    const kx = Math.abs(ax), kz = Math.abs(az), p = Math.max(depan, -belakang) + Math.abs(maju), l = Math.abs(sapu) + w * 2 + 0.25;
    kotakKotor(px - kx * p - kz * l, pz - kz * p - kx * l, px + kx * p + kz * l, pz + kz * p + kx * l);
  }
  function bersihkan(x0, z0, x1, z1) {
    for (let x = x0; x < x1 - 1e-6;) {
      const gx = lipat(x, ukuran), lx = Math.min(x1 - x, ukuran - gx);
      for (let z = z0; z < z1 - 1e-6;) {
        const gz = lipat(z, ukuran), lz = Math.min(z1 - z, ukuran - gz);
        if (nCap < MAKS_CAP) {
          dalamSaja[nCap] = 0;
          caps.set([gx + lx / 2, gz + lz / 2, 0, 1, lz / 2, -lz / 2, 0, lx / 2, 0, 0, 0, 0, JENIS.bersih, 0, 0], nCap++ * BAGI);
        }
        kotak.push([gx, gz, gx + lx, gz + lz]);
        z += lz;
      }
      x += lx;
    }
  }
  // Pusat mengikuti kamera per GULIR meter; strip yang baru masuk dibersihkan.
  function geserPusat(x, z) {
    const cx = Math.round(x / GULIR) * GULIR, cz = Math.round(z / GULIR) * GULIR, s = ukuran / 2;
    const dx = cx - pusat.x, dz = cz - pusat.y;
    if (awal || Math.abs(dx) >= ukuran || Math.abs(dz) >= ukuran) {
      bersihkan(cx - s, cz - s, cx + s, cz + s);
      awal = false;
    } else if (dx || dz) {
      if (dx) bersihkan(dx > 0 ? pusat.x + s : cx - s, cz - s, dx > 0 ? cx + s : pusat.x - s, cz + s);
      if (dz) bersihkan(cx - s, dz > 0 ? pusat.y + s : cz - s, cx + s, dz > 0 ? cz + s : pusat.y - s);
    }
    pusat.set(cx, cz);
  }
  function kirim() {
    if (!nCap) return;
    if (uCap === undefined) {
      if (!gl.getProgramParameter(pCap, gl.LINK_STATUS)) throw new Error(`Program jejak: ${gl.getProgramInfoLog(pCap)}`);
      uCap = gl.getUniformLocation(pCap, 'ukuran');
    }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST);
    gl.colorMask(true, true, true, true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[0]);
    gl.viewport(0, 0, resolusi, resolusi);
    gl.useProgram(pCap);
    gl.uniform1f(uCap, ukuran);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    // Urutan cap dipertahankan: yang sejenis dan berurutan digambar sekaligus.
    for (let i = 0, sampai; i < nCap; i = sampai) {
      for (sampai = i + 1; sampai < nCap && dalamSaja[sampai] === dalamSaja[i];) sampai++;
      gl.blendEquation(dalamSaja[i] ? gl.MAX : gl.FUNC_ADD);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, caps, i * BAGI, (sampai - i) * BAGI);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sampai - i);
    }

    // Mip lewat blit antar tingkat (2x2 -> 1 dengan saringan linear = rata-rata kotak), hanya di bagian yang berubah.
    for (const [x0, z0, x1, z1] of kotak) {
      for (let i = 1; i <= TINGKAT; i++) {
        const r = resolusi >> i, k = r / ukuran;
        // Kotak yang melewati tepi petak dibagi supaya sisi seberang ikut diperbarui.
        const ax = Math.floor(x0 * k) - 1, bx = Math.min(Math.ceil(x1 * k) + 1, ax + r), az = Math.floor(z0 * k) - 1, bz = Math.min(Math.ceil(z1 * k) + 1, az + r);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo[i - 1]);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo[i]);
        for (const ox of [-r, 0, r]) {
          const cx = Math.max(ax + ox, 0), dx = Math.min(bx + ox, r);
          if (dx <= cx) continue;
          for (const oz of [-r, 0, r]) {
            const cz = Math.max(az + oz, 0), dz = Math.min(bz + oz, r);
            if (dz > cz) gl.blitFramebuffer(cx * 2, cz * 2, dx * 2, dz * 2, cx, cz, dx, dz, gl.COLOR_BUFFER_BIT, gl.LINEAR);
          }
        }
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    nCap = 0; kotak = [];
    renderer.resetState();
  }
  function dispose() {
    fbo.forEach((f) => gl.deleteFramebuffer(f));
    gl.deleteVertexArray(vao); gl.deleteBuffer(buf); gl.deleteProgram(pCap); gl.deleteTexture(tekstur);
    three.dispose();
  }
  return { tekstur: three, pusat, ukuran, cap, geserPusat, kirim, dispose };
}
