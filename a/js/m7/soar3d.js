// The Soar floor lamp's body in 3D (catalogue pages 203-212): base, column and pole. Its track and heads
// are drawn by view3d like any track's. Built in metres in the lamp's own frame: y up from the floor,
// z toward the room (the side its track faces), origin on the floor under the pole.
import { soarByModel, SOAR_BASES } from './soar.js';

export const POLE_MM = 22;   // the pole's square section; the track sits on its front face

export function soarBody(THREE, model, finish) {
  const s = soarByModel(model);
  const b = SOAR_BASES[s.base];
  const colour = finish === 'F01' ? '#f2f1ec' : '#1c1c1c';
  const mat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.55, metalness: 0.15 });
  const g = new THREE.Group();
  const add = (geo, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  const mm = (n) => n / 1000;
  const c = b.column;
  if (s.base === 'round') {
    add(new THREE.CylinderGeometry(mm(b.w / 2), mm(b.w / 2), mm(8), 48), 0, mm(4), 0);
    add(new THREE.CylinderGeometry(mm(c.w / 2), mm(c.w / 2), mm(c.h), 32), 0, mm(8 + c.h / 2), 0);
  } else {
    // A flat plate; the box column stands at its back, the pole on the column's front.
    add(new THREE.BoxGeometry(mm(b.w), mm(8), mm(b.d)), 0, mm(4), mm(b.d / 2 - 60));
    add(new THREE.BoxGeometry(mm(c.w), mm(c.h), mm(c.d)), 0, mm(8 + c.h / 2), mm(-c.d / 2 + POLE_MM / 2));
  }
  add(new THREE.BoxGeometry(mm(POLE_MM), mm(s.heightMm - 8), mm(POLE_MM)), 0, mm(8 + (s.heightMm - 8) / 2), 0);
  // The mains lead out of the base, a short way along the floor.
  const lead = new THREE.Mesh(new THREE.CylinderGeometry(mm(3), mm(3), 0.6, 8), new THREE.MeshStandardMaterial({ color: '#202020', roughness: 0.7 }));
  lead.rotation.x = Math.PI / 2;
  lead.position.set(0, mm(3), -0.3 - mm(b.d / 2));
  g.add(lead);
  return g;
}
