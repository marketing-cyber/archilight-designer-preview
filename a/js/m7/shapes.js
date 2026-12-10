// Ready-made track shapes and two-point drawing, shared by both M7 planners (moved from B's
// m7/js/track-step.js, same behaviour). Each returns { layout, ids, notice, fitMm }: nothing is
// placed when it does not fit, and fitMm is the longest 0.1 m length that does (0: none).
import { addTrack, surfaceSize, roundLength, longestFit, metres, moveShape, runOf, LENGTH_STEP_MM } from './layout.js';
import { grow } from './grow.js';
import { CURVE_TYPES, curveAt } from './curves.js';

const snap = (n) => Math.round(n / 50) * 50;

function insert(L, specs, links = []) {
  let layout = L; const ids = [];
  for (const spec of specs) {
    const r = addTrack(layout, spec); ids.push(r.id); layout = r.layout;
    layout = { ...layout, tracks: layout.tracks.map((t) => (t.id === r.id ? { ...t, ...spec } : t)) };
  }
  layout = { ...layout, tracks: layout.tracks.map((t) => ({ ...t, links: [...t.links, ...links.filter((k) => ids[k.from] === t.id).map((k) => ({ to: ids[k.to], end: k.end, corner: k.corner }))] })) };
  return { layout, ids, notice: '', fitMm: null };
}

const noFit = (L, fitMm) => ({ layout: L, ids: [], fitMm, notice: fitMm
  ? `This track does not fit here. Try ${metres(fitMm)} m, the longest length that fits.`
  : 'This track does not fit here. A 0.3 m track needs at least 0.5 m of space. Choose a larger room or another surface.' });

export function drawTrack(L, surface, start, end, { type = 'M7A', finish = 'F09' } = {}) {
  const axis = Math.abs(end.u - start.u) >= Math.abs(end.v - start.v) ? 'u' : 'v';
  const cross = axis === 'u' ? 'v' : 'u', size = surfaceSize(L, surface);
  const lengthMm = roundLength(Math.abs(end[axis] - start[axis]));
  // A click between the wall and the 10 cm clearance snaps in to the clearance line.
  const edge = (n, max) => (n >= 0 && n < 100 ? 100 : n > max - 100 && n <= max ? max - 100 : n);
  const at = edge(snap(Math.min(start[axis], end[axis])), size[axis]), across = edge(snap(start[cross]), size[cross]);
  const fit = Math.min(longestFit(L, surface, axis), Math.floor((size[axis] - 100 - at) / LENGTH_STEP_MM) * LENGTH_STEP_MM);
  if (at < 100 || across < 100 || across > size[cross] - 100 || at + lengthMm > size[axis] - 100) return noFit(L, Math.max(0, fit));
  return insert(L, [{ surface, type, finish, axis, lengthMm, [axis]: at, [cross]: across }]);
}

// shape: 'straight' (centred on `surface`, along its longer side), 'l' and 'rectangle' (centred on the
// ceiling), 'ceiling-wall' (meets the wall given as `surface`, the back wall when it is the ceiling).
export function addShape(L, shape, { surface = 'ceiling', type = 'M7A', finish = 'F09', lengthMm = 2000 } = {}) {
  if (CURVED_SHAPES[shape]) return addCurved(L, shape, { type, finish });
  if (shape === 'straight') {
    const size = surfaceSize(L, surface), axis = size.u >= size.v ? 'u' : 'v';
    const fit = longestFit(L, surface, axis), len = roundLength(lengthMm);
    if (len > fit) return noFit(L, fit);
    const start = { u: snap(size.u / 2), v: snap(size.v / 2) };
    start[axis] = snap((size[axis] - len) / 2);
    return drawTrack(L, surface, start, { ...start, [axis]: start[axis] + len }, { type, finish });
  }
  const len = roundLength(lengthMm), { length, width, height } = L.room;
  const base = { surface: 'ceiling', type, finish, lengthMm: len };
  if (shape === 'ceiling-wall') {
    const wall = surface.startsWith('wall-') ? surface : 'wall-n', ns = wall === 'wall-n' || wall === 'wall-s';
    const span = ns ? length : width, depth = ns ? width : length;
    if (len > span - 200 || len > depth || len > height - 100) return noFit(L, Math.max(0, Math.floor(Math.min(span - 200, depth, height - 100) / LENGTH_STEP_MM) * LENGTH_STEP_MM));
    const w = snap((span - len) / 2);
    const ceil = ns ? { u: wall === 'wall-n' ? w : length - w, v: wall === 'wall-n' ? 0 : width - len, axis: 'v' }
      : { u: wall === 'wall-w' ? 0 : length - len, v: wall === 'wall-w' ? width - w : w, axis: 'u' };
    const near = wall === 'wall-n' || wall === 'wall-w' ? 'start' : 'end';
    return insert(L, [{ ...base, ...ceil }, { ...base, surface: wall, u: w, v: height - len, axis: 'v' }],
      [{ from: 0, to: 1, end: near, corner: 'cornerCeilingWall' }]);
  }
  if (!['l', 'rectangle'].includes(shape)) return { layout: L, ids: [], notice: 'Choose a track shape.', fitMm: null };
  if (len > Math.min(length, width) - 200) return noFit(L, Math.max(0, Math.floor((Math.min(length, width) - 200) / LENGTH_STEP_MM) * LENGTH_STEP_MM));
  const u = snap((length - len) / 2), v = snap((width - len) / 2);
  const specs = [{ ...base, u, v, axis: 'u' }, { ...base, u: u + len, v, axis: 'v' }];
  const links = [{ from: 0, to: 1, end: 'end', corner: 'cornerFlat' }];
  if (shape === 'rectangle') {
    specs.push({ ...base, u, v: v + len, axis: 'u' }, { ...base, u, v, axis: 'v' });
    links.push({ from: 1, to: 2, end: 'end', corner: 'cornerFlat' }, { from: 2, to: 3, end: 'start', corner: 'cornerFlat' }, { from: 3, to: 0, end: 'start', corner: 'cornerFlat' });
  }
  return insert(L, specs, links);
}

// The curved shapes (M7 Curved Track, surface or recessed only; another fitting gets the surface
// one): a straight, a catalogue bend and a straight on from it, each about 1.5 m when the room allows.
// Built from near a corner so the second leg has room, then the whole shape is centred on the ceiling.
export const CURVED_SHAPES = { 'soft-corner': 'C90R800', 'u-shape': 'C180R800' };
const CURVED_LEG_MM = 1500;
function addCurved(L, shape, { type, finish }) {
  const fit = CURVE_TYPES.includes(type) ? type : 'M7A';
  const size = surfaceSize(L, 'ceiling'), leg = Math.min(CURVED_LEG_MM, roundLength(size.u - 1500));
  if (leg < 300) return noFit(L, 0);
  // Heading +u from the front left; a left curve turns toward the back wall (v down).
  const start = { u: 200, v: snap(size.v - 200) };
  const first = drawTrack(L, 'ceiling', start, { ...start, u: start.u + leg }, { type: fit, finish });
  if (!first.ids.length) return noFit(L, 0);
  const id = first.ids[0];
  const bent = grow(first.layout, id, 'end', 'curve-left', { curve: CURVED_SHAPES[shape] });
  if (bent.layout === first.layout) return noFit(L, 0);
  let layout = bent.layout;
  for (let i = 0; i < 4; i++) {
    const t = layout.tracks.find((x) => x.id === bent.id);
    if (!t || t.lengthMm >= leg) break;
    const r = grow(layout, bent.id, bent.end, 'on');
    if (r.layout === layout) break;
    layout = r.layout;
  }
  // Centre the whole shape (its two straights) on the ceiling.
  const ts = layout.tracks.filter((x) => x.id === id || x.id === bent.id);
  const mid = (k) => (Math.min(...ts.map((x) => x[k])) + Math.max(...ts.map((x) => x[k] + (x.axis === k ? x.lengthMm : 0)))) / 2;
  layout = moveShape(layout, id, snap(size.u / 2 - mid('u')), snap(size.v / 2 - mid('v')));
  return { layout, ids: [id, bent.id], notice: fit !== type ? 'Curves come in the surface and recessed tracks, so this one is on the surface.' : '', fitMm: null };
}

// ---- Keeping a new shape clear of the tracks already there ----
// Where tracks lie: a box (surface, u0..u1, v0..v1, mm) round each straight and each curve.
const BAND_MM = 60;   // a track's width, about
export const CLEAR_MM = 400; // the gap a new shape keeps from other tracks on the same surface
function boxes(L, ids) {
  const out = [];
  for (const t of L.tracks.filter((x) => ids.has(x.id))) {
    const u0 = t.u, v0 = t.v, u1 = t.u + (t.axis === 'u' ? t.lengthMm : 0), v1 = t.v + (t.axis === 'v' ? t.lengthMm : 0);
    out.push({ s: t.surface, u0: u0 - BAND_MM / 2, u1: u1 + BAND_MM / 2, v0: v0 - BAND_MM / 2, v1: v1 + BAND_MM / 2 });
    for (const k of t.links) {
      if (k.corner !== 'curve') continue;
      const c = curveAt(t, k);
      if (!c) continue;
      const us = c.points.map((p) => p.u), vs = c.points.map((p) => p.v);
      out.push({ s: t.surface, u0: Math.min(...us) - BAND_MM / 2, u1: Math.max(...us) + BAND_MM / 2, v0: Math.min(...vs) - BAND_MM / 2, v1: Math.max(...vs) + BAND_MM / 2 });
    }
  }
  return out;
}
const meets = (a, b, gap) => a.s === b.s && a.u0 < b.u1 + gap && b.u0 < a.u1 + gap && a.v0 < b.v1 + gap && b.v0 < a.v1 + gap;
export function overlaps(L, newIds, gap = CLEAR_MM) {
  const mine = new Set(newIds), theirs = new Set(L.tracks.filter((t) => !mine.has(t.id)).map((t) => t.id));
  const a = boxes(L, mine), b = boxes(L, theirs);
  return a.some((x) => b.some((y) => meets(x, y, gap)));
}
const inside = (L, ids) => boxes(L, new Set(ids)).every((x) => {
  const size = surfaceSize(L, x.s);
  return x.u0 >= 50 && x.v0 >= 50 && x.u1 <= size.u - 50 && x.v1 <= size.v - 50;
});

// A shape just added (result.ids in result.layout) that runs into other tracks is moved, as a whole,
// to the nearest place on its surface where it keeps CLEAR_MM from them. With no such place it stays
// where it is, and the notice says so.
export function keepClear(result) {
  const { layout, ids } = result;
  if (!ids?.length || !overlaps(layout, ids)) return result;
  const run = runOf(layout, ids[0]).length ? runOf(layout, ids[0]) : ids;
  const t = layout.tracks.find((x) => x.id === ids[0]);
  const size = surfaceSize(layout, t.surface), step = 100;
  const tries = [];
  for (let du = -size.u; du <= size.u; du += step) for (let dv = -size.v; dv <= size.v; dv += step) tries.push([du, dv]);
  tries.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  for (const [du, dv] of tries) {
    const moved = moveShape(layout, ids[0], du, dv);
    const nt = moved.tracks.find((x) => x.id === ids[0]);
    if (nt.u - t.u !== du || nt.v - t.v !== dv) continue; // held back by a wall: tried elsewhere
    if (!overlaps(moved, run) && inside(moved, run)) return { ...result, layout: moved };
  }
  const note = 'It crosses another track: drag it to a clear spot.';
  return { ...result, notice: result.notice ? `${result.notice} ${note}` : note };
}
