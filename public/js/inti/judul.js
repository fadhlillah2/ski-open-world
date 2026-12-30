// Kamera layar awal: rendah di belakang pemain yang menunggu, bergeser pelan dengan pegunungan di depannya,
// lalu menyatu dengan kamera teman perekam.
import * as THREE from 'three';

const LAMA = 2.6;

export function buatJudul(medan) {
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), sasar = new THREE.Vector3(), M = new THREE.Matrix4(), atas = new THREE.Vector3(0, 1, 0);
  let waktu = 0, sisa = 1, pergi = false;
  return {
    pergi(langsung = false) { pergi = true; if (langsung) sisa = 0; },
    terapkan(kamera, dt, titik, arah) {
      if (sisa <= 0) return;
      waktu += dt;
      if (pergi) sisa = Math.max(0, sisa - dt / LAMA);
      const a = arah + 0.55 + Math.sin(waktu * 0.06) * 0.22, jari = 6.5, sa = Math.sin(a), ca = Math.cos(a);
      pos.set(titik[0] + sa * jari, 0, titik[2] + ca * jari);
      pos.y = Math.max(titik[1] + 0.5, medan.tinggi(pos.x, pos.z) + 1.1) + Math.sin(waktu * 0.21) * 0.08;
      // Bidikan digeser ke kiri pemain: papan judul ada di kiri bawah, pemain di sepertiga kanan.
      sasar.set(titik[0] - ca * 1.9, titik[1] + 0.75, titik[2] + sa * 1.9);
      quat.setFromRotationMatrix(M.lookAt(pos, sasar, atas));
      const t = sisa * sisa * (3 - 2 * sisa);
      kamera.position.lerp(pos, t);
      kamera.position.y = Math.max(kamera.position.y, medan.tinggi(kamera.position.x, kamera.position.z) + 0.8);
      kamera.quaternion.slerp(quat, t);
      kamera.updateMatrixWorld();
    },
  };
}
