// M7 curved track (printed pages 19-20): ready-made bends with a 250 mm straight leg at each end,
// for the surface (M7A) and trimless (M7E) profiles only. In a layout a curve is a link between two
// straight tracks, like a corner: { to, end, corner: 'curve', curve, turn, toEnd }. It lies flat on the
// surface its tracks are on (assumed; to be confirmed by KC), and holds no lights.
// Surface coordinates (u, v) as in layout.js. Pure helpers, no DOM.

import { pimSku } from './pim.js';

export const CURVE_LEG_MM = 250;
export const CURVE_TYPES = ['M7A', 'M7E'];

// The four shapes a customer picks from. A side step is two 45-degree pieces turning opposite ways.
// piece: the catalogue item (M07AC<n> / M07EC<n>), count: how many of it.
export const CURVES = [
  { key: 'C90R300', name: '90°, tight', line: 'A tight quarter turn: 0.55 m each way.', piece: 0, count: 1, arcs: [[90, 300, 1]] },
  { key: 'C90R800', name: '90°, wide', line: 'A wide, soft quarter turn: 1.05 m each way.', piece: 2, count: 1, arcs: [[90, 800, 1]] },
  { key: 'C180R800', name: 'U-turn', line: 'Turns back the way it came, 1.6 m across.', piece: 3, count: 1, arcs: [[180, 800, 1]] },
  { key: 'S45R800', name: 'Side step', line: 'Two 45° pieces: the track steps sideways and runs on.', piece: 1, count: 2, arcs: [[45, 800, 1], [45, 800, -1]] },
];
export const DEFAULT_CURVE = 'C90R300';
export const curveByKey = key => CURVES.find(c => c.key === key) ?? null;

// ---- On a track (fields as layout.js: surface, axis, u, v, lengthMm) ----
const sgn = end => (end === 'end' ? 1 : -1);
// Where an end of a straight track is, in its surface's (u, v).
export function endUV(t, end) {
  const along = t[t.axis] + (end === 'end' ? t.lengthMm : 0);
  return { u: t.axis === 'u' ? along : t.u, v: t.axis === 'v' ? along : t.v };
}
// The way a track travels out of `end` (unit, in u, v).
export const travel = (t, end) => ({ u: t.axis === 'u' ? sgn(end) : 0, v: t.axis === 'v' ? sgn(end) : 0 });
// The unit direction (in u, v) to the left or right of the travel out of `end` (see grow.js).
export function side(t, end, dir) {
  const d = travel(t, end);
  const left = t.surface === 'ceiling' ? { u: d.v, v: -d.u } : t.axis === 'v' ? { u: -1, v: 0 } : { u: 0, v: d.u };
  return dir === 'left' ? left : { u: -left.u, v: -left.v };
}
// The curve of link k (on track t), as curvePath gives it.
export function curveAt(t, k) {
  const c = curveByKey(k.curve);
  return c ? curvePath(c, endUV(t, k.end), travel(t, k.end), side(t, k.end, k.turn)) : null;
}

// Catalogue items: model and code per profile.
const CODES = { 0: ['C0', 'C0690'], 1: ['C1', 'C1645'], 2: ['C2', 'C1690'], 3: ['C3', 'C1618'] };
const PIECE_NAME = { 0: 'Curved track 90°, R300', 1: 'Curved track 45°, R800', 2: 'Curved track 90°, R800', 3: 'Curved track 180°, R800' };
export function curvePart(type, piece) {
  if (!CURVE_TYPES.includes(type)) return null;
  const k = type.at(-1);
  const model = `M07${k}${CODES[piece][0]}`;
  return { model, code: pimSku(model), legacyCode: `17.M07${k}${CODES[piece][1]}`, name: PIECE_NAME[piece] };
}

const ARC_STEP_DEG = 7.5;

// The centre line of a curve from point p heading d (unit, in u, v), turning toward `side` (the unit
// vector to the left or right of the travel): sampled points, and where and which way it ends.
export function curvePath(curve, p, d, side) {
  let pt = { ...p }, h = { ...d }, s = { ...side };
  const pts = [{ ...pt }];
  const go = mm => { pt = { u: pt.u + h.u * mm, v: pt.v + h.v * mm }; pts.push({ ...pt }); };
  for (const [deg, r, sign] of curve.arcs) {
    go(CURVE_LEG_MM);
    const sv = { u: s.u * sign, v: s.v * sign };
    const c = { u: pt.u + sv.u * r, v: pt.v + sv.v * r };
    const n = Math.max(2, Math.round(deg / ARC_STEP_DEG));
    for (let i = 1; i <= n; i++) {
      const a = (deg * i / n) * Math.PI / 180;
      pts.push({ u: c.u - sv.u * r * Math.cos(a) + h.u * r * Math.sin(a), v: c.v - sv.v * r * Math.cos(a) + h.v * r * Math.sin(a) });
    }
    const a = deg * Math.PI / 180;
    const h2 = { u: h.u * Math.cos(a) + sv.u * Math.sin(a), v: h.v * Math.cos(a) + sv.v * Math.sin(a) };
    s = { u: s.u * Math.cos(a) - sign * h.u * Math.sin(a), v: s.v * Math.cos(a) - sign * h.v * Math.sin(a) };
    h = h2;
    pt = { ...pts.at(-1) };
    go(CURVE_LEG_MM);
  }
  const round = q => ({ u: Math.round(q.u), v: Math.round(q.v) });
  return { points: pts, end: round(pt), heading: { u: Math.round(h.u), v: Math.round(h.v) } };
}

// Length along the centre line (for the list), mm.
export const curveLength = curve => curve.arcs.reduce((n, [deg, r]) => n + 2 * CURVE_LEG_MM + Math.PI * r * deg / 180, 0);
