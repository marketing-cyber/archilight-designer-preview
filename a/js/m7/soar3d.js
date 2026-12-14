// Torchere, in metres. The track faces local +Z. The foot of the pole is the origin.
import { soarByModel, SOAR_BASES } from './soar.js';

export const POLE_MM = 22;

export function soarBody(THREE, model, finish, leadLength = 0.6) {
  const s = soarByModel(model);
  const b = SOAR_BASES[s.base], c = b.column;
  const mat = new THREE.MeshStandardMaterial({ color: finish === 'F01' ? '#f2f1ec' : '#202023', roughness: 0.45, metalness: 0.22 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#1e1e21', roughness: 0.76 });
  const g = new THREE.Group();
  const add = (geo, y, z = 0, material = mat) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(0, y / 1000, z / 1000);
    g.add(m);
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w / 1000, h / 1000, d / 1000);
  const disc = (d, h, taper = 0) => new THREE.CylinderGeometry((d - taper) / 2000, d / 2000, h / 1000, 40);
  const round = s.base === 'round';
  // A recessed pad, thin bevel and a shadow line at the top of the driver housing.
  if (round) {
    add(disc(b.w - 8, 2), 1, 0, rubber);
    add(disc(b.w, 6, 4), 5);
    add(disc(c.w, c.h - 3), 8 + (c.h - 3) / 2);
    add(disc(c.w - 2, 1), c.h + 5.5, 0, rubber);
    add(disc(c.w, 2, 2), c.h + 7);
  } else {
    const z = (POLE_MM - c.d) / 2;
    add(box(b.w - 6, 2, b.d - 6), 1, 0, rubber);
    add(box(b.w, 6, b.d), 5);
    add(box(c.w, c.h - 3, c.d), 8 + (c.h - 3) / 2, z);
    add(box(c.w - 2, 1, c.d - 2), c.h + 5.5, z, rubber);
    add(box(c.w, 2, c.d), c.h + 7, z);
  }
  const shaft = s.heightMm - c.h - 8;
  add(box(POLE_MM, shaft, POLE_MM), s.heightMm - shaft / 2);
  add(box(POLE_MM + 4, 5, POLE_MM + 4), c.h + 10.5);
  // The rear strain relief is joined to the cable even on a short run by a wall.
  const z = -b.d / 2000;
  const path = [0, 0.19, 0.5, 0.83, 1].map((t) =>
    new THREE.Vector3(Math.sin(t * 5) * leadLength * 0.08, 0.003, z - t * leadLength));
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 18, 0.0026, 8), 0, 0, rubber);
  return g;
}
