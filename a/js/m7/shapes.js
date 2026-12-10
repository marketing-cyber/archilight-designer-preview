// Ready-made track shapes and two-point drawing, shared by both M7 planners (moved from B's
// m7/js/track-step.js, same behaviour). Each returns { layout, ids, notice, fitMm }: nothing is
// placed when it does not fit, and fitMm is the longest 0.1 m length that does (0: none).
import { addTrack, surfaceSize, roundLength, longestFit, metres, moveShape, LENGTH_STEP_MM } from './layout.js';
import { grow } from './grow.js';
import { CURVE_TYPES } from './curves.js';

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
