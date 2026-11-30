// Where a light's beam lands: the outline of its cone on the first surface each edge ray meets
// (floor, ceiling, a wall or a piece of furniture). Plan coordinates in metres: x along the length,
// y along the width (0 = back wall 'n'), z up. Pure — no three.js.

const RAYS = 48;
const EPS = 1e-9;
const add = (a, b, t = 1) => ({ x: a.x + b.x * t, y: a.y + b.y * t, z: a.z + b.z * t });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a) => { const l = Math.hypot(a.x, a.y, a.z); return l < EPS ? null : { x: a.x / l, y: a.y / l, z: a.z / l }; };

// Nearest hit of a ray with the room's inside faces and the furniture boxes.
function hit(o, d, room, boxes) {
  const { length: L, width: W, height: H } = room;
  let best = null;
  const take = (t, surface, normal) => { if (t > EPS && (!best || t < best.t)) best = { t, surface, normal }; };
  const planes = [
    ['floor', 'z', 0, { x: 0, y: 0, z: 1 }], ['ceiling', 'z', H, { x: 0, y: 0, z: -1 }],
    ['w', 'x', 0, { x: 1, y: 0, z: 0 }], ['e', 'x', L, { x: -1, y: 0, z: 0 }],
    ['n', 'y', 0, { x: 0, y: 1, z: 0 }], ['s', 'y', W, { x: 0, y: -1, z: 0 }],
  ];
  for (const [surface, k, v, n] of planes) {
    if (Math.abs(d[k]) < EPS) continue;
    const t = (v - o[k]) / d[k];
    const p = add(o, d, t);
    if (p.x >= -1e-6 && p.x <= L + 1e-6 && p.y >= -1e-6 && p.y <= W + 1e-6 && p.z >= -1e-6 && p.z <= H + 1e-6) take(t, surface, n);
  }
  for (const b of boxes) {
    // Slab test on the box [x ± w/2] × [y ± d/2] × [0, h].
    const lo = { x: b.x - b.w / 2, y: b.y - b.d / 2, z: 0 }, hi = { x: b.x + b.w / 2, y: b.y + b.d / 2, z: b.h };
    let t0 = -Infinity, t1 = Infinity, n = null;
    for (const k of ['x', 'y', 'z']) {
      if (Math.abs(d[k]) < EPS) { if (o[k] < lo[k] || o[k] > hi[k]) { t0 = Infinity; break; } continue; }
      let a = (lo[k] - o[k]) / d[k], c = (hi[k] - o[k]) / d[k];
      const sign = a > c ? 1 : -1;
      if (a > c) [a, c] = [c, a];
      if (a > t0) { t0 = a; n = { x: 0, y: 0, z: 0, [k]: sign }; }
      t1 = Math.min(t1, c);
    }
    if (t0 <= t1 && n) take(t0, 'furniture', n);
  }
  return best && { ...best, point: add(o, d, best.t) };
}

export function footprint({ pos, dir, halfAngleDeg }, room, boxes = []) {
  const axis = norm(dir);
  const none = { points: [], surface: null, perpendicular: false, distance: 0, diameter: null };
  if (!axis) return none;
  const centre = hit(pos, axis, room, boxes);
  if (!centre) return none;
  // Two unit vectors at right angles to the axis span the cone's rim.
  const u = norm(cross(axis, Math.abs(axis.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 }));
  const v = cross(axis, u);
  const half = (halfAngleDeg * Math.PI) / 180, tan = Math.tan(half);
  const points = [];
  for (let i = 0; i < RAYS; i++) {
    const a = (2 * Math.PI * i) / RAYS;
    const d = norm(add(add(axis, u, tan * Math.cos(a)), v, tan * Math.sin(a)));
    const h = hit(pos, d, room, boxes);
    if (h) points.push(h.point);
  }
  const perpendicular = Math.abs(dot(axis, centre.normal)) >= Math.cos((5 * Math.PI) / 180);
  return {
    points, surface: centre.surface, perpendicular, distance: centre.t,
    diameter: perpendicular ? 2 * centre.t * tan : null,
  };
}

