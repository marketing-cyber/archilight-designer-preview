// The LED strip's wash on its wall: how bright the wall looks at each point, as a fraction of the
// brightest point (just under the strip). Pure: no three.js; view3d.js turns it into a mesh.
//
// Why not just the area light: a RectAreaLight 0.15 m from the wall, facing it, hits the wall at a
// grazing angle. Its strength blows the top of the wall out to white and it fades over most of the
// wall height, so the downlight scallops below show as dark diagonal wedges between bright lobes.
// The wash below is even along the run, fades smoothly down the wall and softly at the run ends.

const smooth = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

export const WASH_CAP = 0.3;   // brightest the wash adds, in display units (keeps the plaster visible)
export const END_FLOOR = 0.55;  // at a run end a line source lights about half as much (corner joins stay even)
export const END_FADE = 0.3;    // metres over which a run end fades

// How far down the wall the wash reaches below the strip, for a wall of height H (metres).
export const washDepth = (H) => Math.min(1.1, Math.max(0.6, 0.38 * H));

// Vertical profile: 1 at the strip, smooth fade to 0 at `depth` below it; above the strip (up to
// the ceiling) it stays bright, a little less towards the ceiling.
export function washProfile(below, depth) {
  if (below <= 0) return 1 - 0.25 * Math.min(1, -below / 0.12);
  const t = Math.min(1, below / depth);
  return (1 - smooth(t)) * (1 - 0.35 * t);
}

// Along the run: 1 in the middle, easing to END_FLOOR at each end (x from 0 to len).
export function washAlong(x, len) {
  const fade = Math.min(END_FADE, len / 4);
  const edge = Math.min(x, len - x);
  return END_FLOOR + (1 - END_FLOOR) * smooth(edge / fade);
}

// Peak brightness the wash adds (display units): the strip's wall illuminance near the top
// (about half its flux on a band `depth` tall, plaster reflectance 0.7), times the exposure, eased
// into WASH_CAP so a bright strip in a dim room glows but never turns the wall flat white.
export function washPeak(lmPerM, level, exposure, depth) {
  if (!(lmPerM > 0) || !(level > 0)) return 0;
  const lux = (0.5 * lmPerM * level) / depth;
  const v = ((0.7 * lux) / Math.PI) * exposure;
  return WASH_CAP * (1 - Math.exp(-v / WASH_CAP));
}
