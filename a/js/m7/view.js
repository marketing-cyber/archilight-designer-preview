// Calm camera framing for both M7 planners (IKEA-like): picking never turns the view.
// gentleFrame returns a new { eye, target } only when the points are off screen (or, with `zoom`,
// too small to see), and then keeps the current viewing direction: it slides and moves nearer or
// further, never swings round to another side of the room. null = leave the camera where it is.
// `free`: the part of the view not covered by a card ({x0, x1, y0, y1}, -1 to 1, as the camera sees it).
export const SMALL = 0.15; // the item spans less than this share of the view: too small to see
export function gentleFrame(THREE, camera, target, points, { free = null, zoom = false } = {}) {
  if (!points.length) return null;
  const f = free || { x0: -1, x1: 1, y0: -1, y1: 1 };
  const fw = (f.x1 - f.x0) / 2, fh = (f.y1 - f.y0) / 2, fx = (f.x0 + f.x1) / 2, fy = (f.y0 + f.y1) / 2;
  camera.updateMatrixWorld();
  const ndc = points.map((p) => p.clone().project(camera));
  const inFront = ndc.every((p) => p.z > -1 && p.z < 1);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of ndc) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const m = 0.9; // keep a little margin from the edge
  const visible = inFront && x0 >= fx - fw * m && x1 <= fx + fw * m && y0 >= fy - fh * m && y1 <= fy + fh * m;
  const size = Math.max((x1 - x0) / (2 * fw), (y1 - y0) / (2 * fh));
  if (visible && (!zoom || size >= SMALL)) return null;

  const box = new THREE.Box3().setFromPoints(points), centre = box.getCenter(new THREE.Vector3());
  const radius = Math.max(0.15, ...points.map((p) => p.distanceTo(centre)));
  const eye = camera.position.clone(), dir = camera.getWorldDirection(new THREE.Vector3());
  const tanV = Math.tan((camera.fov * Math.PI) / 360), tanH = tanV * camera.aspect;
  const tanFit = Math.min(tanV * fh, tanH * fw);
  const now = centre.distanceTo(eye);
  // Off screen: slide over, keeping the distance unless it no longer fits. Too small: move in until
  // it fills about half the free view, never nearer than 0.6 m.
  let dist = Math.max(now, radius / (tanFit * 0.85));
  if (zoom && (!visible || size < SMALL)) dist = Math.max(0.6, radius / (tanFit * 0.5));
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  // Aim off-centre so the item sits in the middle of the free part of the view.
  const aim = centre.clone().addScaledVector(right, -fx * tanH * dist).addScaledVector(up, -fy * tanV * dist);
  return { eye: aim.clone().addScaledVector(dir, -dist), target: aim };
}
