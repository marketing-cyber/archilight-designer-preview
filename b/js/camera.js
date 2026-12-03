// Camera for a corridor, seen from its open end (x = +L/2): a three-quarter view, 2.5 to 4 m up,
// back from the end and a little to one side (still between the two long walls), looking down
// its length. The near end fills the view; the far end is smaller in perspective.
// From between the walls the corridor is seen through its open end, so it can't be wider on screen
// than that end (about 1.8 × 2.7 m): on a wide canvas it would fill under half the width. There the
// camera moves further to the side, past the near long wall (which the cut-away then hides), just
// far enough that the corridor fills at least half the width.
// World axes as in view3d: x along the length (centred), y up, z across the width (centred).
// Pure: no three.js.

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Corners of the room box, and where they land on the screen (-1 … 1 each way).
const corners = (L, W, H) => [-L / 2, L / 2].flatMap((x) => [0, H].flatMap((y) => [-W / 2, W / 2].map((z) => [x, y, z])));
function project(eye, target, tanV, aspect, pts) {
  const f = unit(sub(target, eye)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f);
  return pts.map((p) => {
    const v = sub(p, eye), z = dot(v, f);
    return z > 0.05 ? [dot(v, r) / z / (tanV * aspect), dot(v, u) / z / tanV] : null; // null: behind the camera
  });
}
const box = (pts) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

// `fill`: how much of the view the room may take (0.95 = 5 % margin on the tightest side).
// `minWidth`: the least share of the view's width the corridor should take.
export function endView(L, W, H, aspect, fovDeg = 38, fill = 0.95, minWidth = 0.5) {
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const pts = corners(L, W, H);
  const height = Math.min(4, Math.max(2.5, H * 0.95));
  const width = (v) => (v.box.x1 - v.box.x0) / 2;
  let v = fit(W * 0.3);
  // Step out to the side (up to 2.5 × W) until the corridor is wide enough on screen.
  for (let k = 1; width(v) < minWidth && k <= 44; k++) v = fit(W * (0.45 + k * 0.05));
  return v;

  // Closest point, `side` metres off the centre line, where every corner is in view.
  function fit(side) {
    let lo = 0.2, hi = Math.max(40, L * 3);
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (aim(side, mid).ext > fill) lo = mid; else hi = mid;
    }
    return aim(side, hi);
  }
  // From `back` metres behind the end: aim so the room sits in the middle of the view.
  function aim(side, back) {
    const eye = [L / 2 + back, height, side];
    let target = [0, H * 0.3, 0];
    for (let k = 0; k < 24; k++) {
      const seen = project(eye, target, tanV, aspect, pts);
      if (seen.includes(null)) return { eye, target, ext: Infinity };
      const b = box(seen);
      const f = unit(sub(target, eye)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f);
      const d = Math.hypot(...sub(target, eye));
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      target = target.map((v, i) => v + r[i] * cx * tanV * aspect * d * 0.5 + u[i] * cy * tanV * d * 0.5);
    }
    const seen = project(eye, target, tanV, aspect, pts);
    if (seen.includes(null)) return { eye, target, ext: Infinity };
    const b = box(seen);
    return { eye, target, box: b, ext: Math.max(-b.x0, b.x1, -b.y0, b.y1) };
  }
}
