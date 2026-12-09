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

// The point the view turns about stays under the ceiling (view3d keepInRoom would otherwise pull
// it, and the camera with it, down): slid back along the same line of sight.
function underCeiling(eye, target, H) {
  if (target[1] <= H - 0.01 || target[1] <= eye[1]) return { eye, target };
  const k = (H - 0.01 - eye[1]) / (target[1] - eye[1]);
  return { eye, target: target.map((t, i) => eye[i] + (t - eye[i]) * k) };
}

// Shared by the two looks below: the view's slopes, the track's box and middle, the standing eye
// height, the free part of the view and the 0.3 m line inside the walls.
function lookSetup(room, pts, { aspect = 1.5, fov = 38, free = null } = {}) {
  const { length: L, width: W, height: H } = room;
  const tanV = Math.tan((fov * Math.PI) / 360), tanH = tanV * Math.max(0.2, aspect);
  const lo = (i) => Math.min(...pts.map((p) => p[i])), hi = (i) => Math.max(...pts.map((p) => p[i]));
  const c = [0, 1, 2].map((i) => (lo(i) + hi(i)) / 2);
  const f = free || { x0: -1, x1: 1, y0: -1, y1: 1 };
  return {
    H, aspect, tanV, tanH, lo, hi, c, f,
    y: Math.min(1.6, H - 0.5), fx: (f.x0 + f.x1) / 2, fy: (f.y0 + f.y1) / 2,
    mx: L / 2 - 0.3, mz: W / 2 - 0.3,
  };
}

// The point to look at from `eye` so the track's middle lands at (tx, ty) on the screen: turned a
// little at a time (`iterations` steps), starting from the middle itself.
function aimAt(eye, k, tx, ty, iterations) {
  const { c, tanV, tanH, aspect } = k;
  let target = c.slice();
  for (let n = 0; n < iterations; n++) {
    const v = sub(target, eye), d = Math.hypot(...v);
    const f = unit(v), r = unit(cross(f, [0, 1, 0])), u = cross(r, f);
    const s = project(eye, target, tanV, aspect, [c])[0];
    if (!s) break;
    const ex = s[0] - tx, ey = s[1] - ty;
    target = target.map((t, i) => t + r[i] * ex * tanH * d + u[i] * ey * tanV * d);
  }
  return target;
}

// The view right after a track is added: the corner look (the user's reference picture). The eye is
// at standing height (min(1.6, H - 0.5) m), 0.3 m or more inside the walls, on the far side of the
// room from the room corner nearest the track's middle, looking diagonally toward that corner so
// two walls and the furniture below the track show. A grid search over standing spots (10 cm) keeps
// those where the look is 0-30° up and diagonal, the track's middle is 60-80 % up the view, and its
// middle half, its joints and at least one round end are in the free part of the view; of those it
// takes the lowest look (the most wall below the track).
// The near look (nearLookPose) instead for a run that goes from the ceiling down a wall
// (`downWall`: its middle is about eye height, so there is nothing to look up at), and when no
// spot passes (e.g. an L shape above a card).
// `pts`: the run's box corners (world, y up). `ends`: its round (free) ends (default: the two ends
// of the box's longer side). `joints`: where its pieces meet. `from`: the current camera (on a tie
// between corners, the eye stays on its side). `wall`: for the near look only. `free`: the part of
// the view not covered by a card or the view's bar ({x0, x1, y0, y1}, -1 … 1).
// Returns { eye, target, kind: 'corner' | 'near' }.
export function lookUpPose(room, pts, opts = {}) {
  if (opts.downWall) return { ...nearLookPose(room, pts, opts), kind: 'near' };
  const { from = [0, 3, 8] } = opts;
  const k = lookSetup(room, pts, opts);
  const { H, aspect, tanV, lo, hi, c, f, y, fx, mx, mz } = k;
  const ends = opts.ends?.length ? opts.ends
    : hi(0) - lo(0) >= hi(2) - lo(2) ? [[lo(0), c[1], c[2]], [hi(0), c[1], c[2]]] : [[c[0], c[1], lo(2)], [c[0], c[1], hi(2)]];
  const half = pts.map((p) => p.map((v, i) => c[i] + (v - c[i]) / 2));
  const joints = opts.joints || [];
  // The corner nearest the track's middle (on a tie, the one away from the camera).
  const side = (i, m) => (Math.abs(c[i]) > 1e-6 ? Math.sign(c[i]) : from[i] > c[i] ? -1 : 1) * m;
  const K = [side(0, room.length / 2), 0, side(2, room.width / 2)];
  const up = (eye, target) => Math.atan2(target[1] - eye[1], Math.hypot(target[0] - eye[0], target[2] - eye[2])) * 180 / Math.PI;
  const inFree = (s) => s && s[0] >= f.x0 && s[0] <= f.x1 && s[1] >= f.y0 && s[1] <= f.y1;
  const ok = (eye, target) => {
    const look = [target[0] - eye[0], target[2] - eye[2]];
    const yaw = Math.atan2(Math.abs(look[1]), Math.abs(look[0])) * 180 / Math.PI;
    if (yaw < 15 || yaw > 75) return false; // diagonal: both walls of the corner show
    const mid = project(eye, target, tanV, aspect, [c])[0];
    if (!mid || mid[1] < 0.2 - 1e-3 || mid[1] > 0.6 + 1e-3) return false;
    return project(eye, target, tanV, aspect, half.concat(joints)).every(inFree) && project(eye, target, tanV, aspect, ends).some(inFree);
  };
  // The middle 80 % up first (the flattest look), down to 60 %, inside the free part.
  const heights = [0.6, 0.5, 0.4, 0.3, 0.2].filter((ty) => ty > f.y0 && ty < f.y1);
  let best = null;
  const nx = Math.floor((2 * mx) / 0.1 + 1e-9), nz = Math.floor((2 * mz) / 0.1 + 1e-9);
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= nz; j++) {
      const ex = -mx + i * 0.1, ez = -mz + j * 0.1;
      // Far side: beyond the track's middle, away from the corner, both ways.
      if ((ex - c[0]) * K[0] >= -0.05 || (ez - c[2]) * K[2] >= -0.05) continue;
      const eye = [ex, y, ez];
      for (const ty of heights) {
        const target = aimAt(eye, k, fx, ty, 10), e = up(eye, target);
        if (e < 0 || e > 30 || !ok(eye, target)) continue;
        if (!best || e < best.e - 1e-9) best = { eye, target, e };
        break; // a lower middle would only make the look steeper from here
      }
    }
  }
  if (best) return { ...underCeiling(best.eye, best.target, H), kind: 'corner' };
  return { ...nearLookPose(room, pts, opts), kind: 'near' };
}

// The near look: up at the track from standing height, near it. Ceiling: from the camera's side
// (`from`), as near as it can with every point in view (10 % margin), looking up 20° to 45° (a room
// too small for 20°: the furthest eye inside it); turned up to 70° toward a corner when straight
// back does not fit. `wall` (the direction from the room toward a wall track's wall, [x, 0, z]):
// square on to that wall, in front of the track's middle, as near as fits. `free`: the track fits
// there, aimed at its middle; when it cannot, the whole view is used.
function nearLookPose(room, pts, opts = {}) {
  const { aspect = 1.5, fov = 38, from = [0, 3, 8], wall = null, free = null } = opts;
  const k = lookSetup(room, pts, opts);
  const { H, tanV, c, f, y, fx, fy, mx, mz } = k;
  const rise = Math.max(0.05, c[1] - y);
  const fw = (f.x1 - f.x0) / 2, fh = (f.y1 - f.y0) / 2;
  const clampIn = (v, m) => Math.min(m, Math.max(-m, v));
  // How far from the track's middle the eye can go along the floor direction d before the 0.3 m line.
  const reach = (d) => {
    let s = Infinity;
    if (d[0] > 1e-9) s = Math.min(s, (mx - c[0]) / d[0]); else if (d[0] < -1e-9) s = Math.min(s, (-mx - c[0]) / d[0]);
    if (d[2] > 1e-9) s = Math.min(s, (mz - c[2]) / d[2]); else if (d[2] < -1e-9) s = Math.min(s, (-mz - c[2]) / d[2]);
    return s;
  };
  // Aim so the track's middle lands in the middle of the free part of the view.
  const aim = (eye) => (free ? aimAt(eye, k, fx, fy, 8) : c.slice());
  const fits = (eye) => spread(eye) <= 0.9;
  // How far the points reach across the free part of the view (1 = its edges, Infinity: behind).
  const spread = (eye) => Math.max(...project(eye, aim(eye), tanV, aspect, pts)
    .map((s) => (s ? Math.max(Math.abs(s[0] - fx) / fw, Math.abs(s[1] - fy) / fh) : Infinity)));
  const at = (d, s) => [c[0] + d[0] * s, y, c[2] + d[2] * s];
  // Nearest s in [s0, s1] (steps of 2 cm) whose eye sees every point; s1 when none does.
  const nearest = (d, s0, s1) => {
    for (let s = s0; s < s1; s += 0.02) if (fits(at(d, s))) return s;
    return s1;
  };
  const pose = (eye) => underCeiling(eye, aim(eye), H);

  if (wall) {
    // Straight back from the wall, in front of the track's middle (held inside the 0.3 m line).
    const d = unit([-wall[0], 0, -wall[2]]);
    const max = Math.max(0, reach(d));
    const eye = at(d, nearest(d, Math.min(max, 0.3), max));
    eye[0] = clampIn(eye[0], mx); eye[2] = clampIn(eye[2], mz);
    if (free && spread(eye) > 1) return nearLookPose(room, pts, { aspect, fov, from, wall, free: null });
    return pose(eye);
  }

  // Ceiling: the floor direction toward the current camera (+z when it is straight above). When the
  // track does not fit from straight that way before the wall, turn the direction a little at a time
  // (up to 70° either way, so still the same side): a corner of the room has more room to step back.
  // None fits: the turn that shows the most of it, as far back as that allows.
  let d0 = [from[0] - c[0], 0, from[2] - c[2]];
  d0 = Math.hypot(d0[0], d0[2]) < 1e-6 ? [0, 0, 1] : unit(d0);
  // A run that reaches down a wall has its middle near eye height: no angle band there, just as
  // near as fits (at least 0.5 m).
  const low = rise < 0.4;
  const s45 = low ? 0.5 : rise, s20 = low ? Infinity : rise / Math.tan((20 * Math.PI) / 180);
  // No room on that side for even the steepest look: come from the other side when it has more room.
  if (reach(d0) < s45 && reach(d0.map((v) => -v)) > reach(d0)) d0 = d0.map((v) => -v);
  const turn = (a) => [d0[0] * Math.cos(a) - d0[2] * Math.sin(a), 0, d0[0] * Math.sin(a) + d0[2] * Math.cos(a)];
  let best = null;
  for (const deg of [0, 10, -10, 20, -20, 30, -30, 40, -40, 50, -50, 60, -60, 70, -70]) {
    const d = turn((deg * Math.PI) / 180), max = Math.max(0, reach(d));
    if (max < s45 && deg) continue;
    // (At least 0.1 m off: never straight below the middle, where "up" has no side.)
    const eye = at(d, max <= s45 ? Math.max(0.1, max) : nearest(d, s45, Math.min(s20, max)));
    if (fits(eye)) return pose(eye);
    const e = spread(eye);
    if (!best || e < best.e) best = { eye, e };
  }
  // It does not fit in the part beside the card, even without the margin: the whole view rather
  // than a track half seen.
  if (free && best.e > 1) return nearLookPose(room, pts, { aspect, fov, from, wall, free: null });
  return pose(best.eye);
}
