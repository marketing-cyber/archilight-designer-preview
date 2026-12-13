// Grow a track from one end, half a metre at a time: straight on, a turn left or right, down the
// wall (from the ceiling), up to the ceiling (from a wall), or back (shorter). Pure helpers (no DOM);
// a refusal returns the layout itself (`layout === L`) with a notice saying why.
// Surface coordinates as in layout.js. "Travel" is the direction from the track's other end to this end.
// Left and right, as for a person walking along the travel:
// - ceiling: the plan seen from above, x (u) to the right and y (v) down the screen. Left is the travel
//   turned a quarter turn anticlockwise on the screen: travel +x has left at -y, travel +y has left at +x.
// - wall: seen from inside the room facing the wall, u runs to the right (pointOf) and v up. An upright
//   piece turns to the left (-u) or right (+u) of that person, whichever way it travels. A flat piece
//   turns as the walker: travel +u (to the right) has left up (+v), travel -u has left down.
import {
  addTrack, linkedEnds, runOf, pointOf, surfaceSize, maxTrackLength, removeTrack, moveShape, carryLights,
  lightSpan, across, metres, wholeSteps, pendantOn, NOTICES, MIN_TRACK_MM, MAX_TRACK_MM,
} from './layout.js';
import { CLEAR_WALL_MM } from './constants.js';
import { CURVE_TYPES, DEFAULT_CURVE, curveByKey, curvePath, endUV, travel, side } from './curves.js';

export const GROW_STEP_MM = 500;
export const DIRS = ['on', 'left', 'right', 'curve-left', 'curve-right', 'down', 'up', 'back'];

const surfaceName = surface => (surface === 'ceiling' ? 'The ceiling' : 'This wall');

export const GROW_NOTICES = {
  endStop: (surface, mm) => (mm >= MAX_TRACK_MM
    ? `${metres(MAX_TRACK_MM)} m is the longest track.`
    : `${surfaceName(surface)} ends here.${mm ? ` Longest that fits: ${metres(mm)} m.` : ''}`),
  noTurn: surface => `${surfaceName(surface)} ends here.`,
  shortest: 'This is the shortest a track can be.',
  joined: 'This end is already joined to another track.',
  blocked: 'Another part of this track would hit the wall. Move it first.',
  pendant: 'Take the pendant off this track first.',
  lights: 'Take the lights off this end first.',
  self: 'That would cross the track itself.',
  goesDown: 'This track already goes down a wall. It cannot slide to this one.',
  goesUp: 'This track already goes up to the ceiling. It cannot slide up here.',
  curveType: 'Curved track comes for tracks on the surface or recessed only.',
  curveRoom: surface => `${surfaceName(surface)} has no room for this curve here. Try a smaller one or the other way.`,
};

const other = end => (end === 'end' ? 'start' : 'end');
const at = (t, end) => t[t.axis] + (end === 'end' ? t.lengthMm : 0);   // this end along the axis
const refuse = (L, id, end, notice) => ({ layout: L, id, end, notice });
const withTrack = (L, next) => ({ ...L, tracks: L.tracks.map(t => (t.id === next.id ? next : t)) });


// A new piece next to the layout's tracks, same type and finish as `t`.
function addPiece(L, t, surface, pos) {
  const r = addTrack(L, { surface, type: t.type, lengthMm: pos.lengthMm, finish: t.finish });
  const layout = { ...r.layout, tracks: r.layout.tracks.map(x => (x.id === r.id
    ? { ...x, ...pos, dropMm: surface === 'ceiling' ? t.dropMm || 0 : 0 } : x)) };
  return { layout, id: r.id };
}

// `t` joined at `end` to piece `to`.
const join = (L, t, end, to, corner) =>
  withTrack(L, { ...L.tracks.find(x => x.id === t.id), links: [...t.links, { to, end, corner }] });

// The track at a new length, `end` moved and the other end kept. Lights keep their room places (their
// offsets count from the start); when some no longer fit, they are spaced along it (carryLights).
function resize(L, t, end, lengthMm) {
  const shift = end === 'start' ? lengthMm - t.lengthMm : 0;
  const next = { ...t, lengthMm, [t.axis]: t[t.axis] - shift };
  const lights = L.lights.map(l => (l.track === t.id ? { ...l, offsetMm: l.offsetMm + shift } : l));
  const off = lights.some(l => l.track === t.id && (lightSpan(l).start < 0 || lightSpan(l).end > lengthMm));
  return { ...withTrack(L, next), lights: off ? carryLights(L, t.id, t.lengthMm, lengthMm) : lights };
}

// Whether piece `id` crosses or lies along another piece of its run on the same surface. Its own ends
// may touch (the corner it is joined at, or its tip resting against another piece); nothing else may.
function crossesRun(L, id) {
  const a = L.tracks.find(x => x.id === id);
  const ax = a.axis, cx = across(ax);
  const [a0, a1] = [a[ax], a[ax] + a.lengthMm];
  return runOf(L, id).some(oid => {
    const b = L.tracks.find(x => x.id === oid);
    if (oid === id || b.surface !== a.surface) return false;
    const [b0, b1] = [b[b.axis], b[b.axis] + b.lengthMm];
    if (b.axis === ax) return Math.abs(b[cx] - a[cx]) < 0.5 && Math.min(a1, b1) - Math.max(a0, b0) > 0.5;
    const p = b[ax];   // where b's line meets a's
    return p > a0 + 0.5 && p < a1 - 0.5 && a[cx] >= b0 - 0.5 && a[cx] <= b1 + 0.5;
  });
}

function growOn(L, t, end) {
  const max = maxTrackLength(L, t.id, other(end));
  const len = Math.min(t.lengthMm + GROW_STEP_MM, max);
  if (len <= t.lengthMm) return refuse(L, t.id, end, GROW_NOTICES.endStop(t.surface, max));
  const notice = len < t.lengthMm + GROW_STEP_MM ? GROW_NOTICES.endStop(t.surface, len) : null;
  const layout = resize(L, t, end, len);
  if (crossesRun(layout, t.id)) return refuse(L, t.id, end, GROW_NOTICES.self);
  return { layout, id: t.id, end, notice };
}

// Shorter by half a metre (not under 0.3 m). The tip piece of a joined run that is 0.5 m or less
// goes altogether, with its corner; the tip then moves to the corner end of the piece it was joined to.
// Never with lights on it: those must come off first.
function growBack(L, t, end) {
  const ends = linkedEnds(L, t);
  if (ends.size === 1 && t.lengthMm <= GROW_STEP_MM) {
    if (L.lights.some(l => l.track === t.id)) return refuse(L, t.id, end, GROW_NOTICES.lights);
    const joint = pointOf(L, t, other(end));
    const nextTo = L.tracks.find(x => t.links.some(k => k.to === x.id) || x.links.some(k => k.to === t.id));
    const d = e => Math.hypot(...['x', 'y', 'z'].map(k => pointOf(L, nextTo, e)[k] - joint[k]));
    return { layout: removeTrack(L, t.id), id: nextTo.id, end: d('start') <= d('end') ? 'start' : 'end', notice: null };
  }
  if (t.lengthMm <= MIN_TRACK_MM) return refuse(L, t.id, end, GROW_NOTICES.shortest);
  return { layout: resize(L, t, end, Math.max(MIN_TRACK_MM, t.lengthMm - GROW_STEP_MM)), id: t.id, end, notice: null };
}

// A new piece at 90 degrees on the same surface, starting at this end, joined with a flat corner.
// Shortened to fit the wall clearance when at least 0.3 m fits.
function growTurn(L, t, end, dir) {
  const ax = across(t.axis);
  const s = side(t, end, dir)[ax];
  const p = t[ax];
  const size = surfaceSize(L, t.surface)[ax];
  const len = Math.min(GROW_STEP_MM, wholeSteps(s > 0 ? size - CLEAR_WALL_MM - p : p - CLEAR_WALL_MM));
  if (len < MIN_TRACK_MM) return refuse(L, t.id, end, GROW_NOTICES.noTurn(t.surface));
  const r = addPiece(L, t, t.surface, { axis: ax, lengthMm: len, [t.axis]: at(t, end), [ax]: s > 0 ? p : p - len });
  const layout = join(r.layout, t, end, r.id, 'cornerFlat');
  if (crossesRun(layout, r.id)) return refuse(L, t.id, end, GROW_NOTICES.self);
  return { layout, id: r.id, end: s > 0 ? 'end' : 'start',
    notice: len < GROW_STEP_MM ? NOTICES.shortened(len) : null };
}

// Whether any point of a curve lies on another piece of the run on the same surface (not the piece it
// leaves from, nor `next`, the piece it leads into).
function curveHitsRun(L, t, next, pts, p0) {
  const others = runOf(L, t.id).map(id => L.tracks.find(x => x.id === id)).filter(b => ![t.id, next].includes(b.id) && b.surface === t.surface);
  return pts.some(q => Math.hypot(q.u - p0.u, q.v - p0.v) > 60 && others.some(b => {
    const cx = across(b.axis), lo = b[b.axis], hi = lo + b.lengthMm;
    return q[b.axis] > lo - 30 && q[b.axis] < hi + 30 && Math.abs(q[cx] - b[cx]) < 30;
  }));
}

// A ready-made curve at this end (curves.js), then half a metre of straight track after it. The whole
// curve must stay inside the wall clearance; the straight piece is shortened to fit (at least 0.3 m).
function growCurve(L, t, end, turn, key) {
  if (!CURVE_TYPES.includes(t.type)) return refuse(L, t.id, end, GROW_NOTICES.curveType);
  const curve = curveByKey(key) ?? curveByKey(DEFAULT_CURVE);
  const p0 = endUV(t, end);
  const path = curvePath(curve, p0, travel(t, end), side(t, end, turn));
  const size = surfaceSize(L, t.surface);
  const inside = q => ['u', 'v'].every(k => q[k] >= CLEAR_WALL_MM - 0.5 && q[k] <= size[k] - CLEAR_WALL_MM + 0.5);
  if (!path.points.every(inside)) return refuse(L, t.id, end, GROW_NOTICES.curveRoom(t.surface));
  const h = path.heading, ax = h.u ? 'u' : 'v', s = h[ax];
  const len = Math.min(GROW_STEP_MM, wholeSteps(s > 0 ? size[ax] - CLEAR_WALL_MM - path.end[ax] : path.end[ax] - CLEAR_WALL_MM));
  if (len < MIN_TRACK_MM) return refuse(L, t.id, end, GROW_NOTICES.curveRoom(t.surface));
  const r = addPiece(L, t, t.surface, { axis: ax, lengthMm: len, u: path.end.u, v: path.end.v,
    [ax]: s > 0 ? path.end[ax] : path.end[ax] - len });
  const toEnd = s > 0 ? 'start' : 'end';
  const layout = withTrack(r.layout, { ...t, links: [...t.links, { to: r.id, end, corner: 'curve', curve: curve.key, turn, toEnd }] });
  if (crossesRun(layout, r.id) || curveHitsRun(layout, t, r.id, path.points, p0)) return refuse(L, t.id, end, GROW_NOTICES.self);
  return { layout, id: r.id, end: other(toEnd), notice: len < GROW_STEP_MM ? NOTICES.shortened(len) : null };
}

// Slide the whole run along this track's axis until `end` meets the edge of its surface (the wall,
// or the ceiling for a wall track). null when another piece would pass a clearance or another wall.
function slideToEdge(L, t, end) {
  const target = end === 'end' ? surfaceSize(L, t.surface)[t.axis] : 0;
  const d = target - at(t, end);
  const moved = d ? moveShape(L, t.id, t.axis === 'u' ? d : 0, t.axis === 'v' ? d : 0, { id: t.id, end }) : L;
  const next = moved.tracks.find(x => x.id === t.id);
  return Math.abs(at(next, end) - target) < 0.5 ? { layout: moved, t: next } : null;
}

// Why the run could not slide: a piece of it already on a wall (or the ceiling) across the slide
// holds it, or else another part would pass a clearance.
function slideRefusal(L, t) {
  const across = t.surface !== 'ceiling' ? ['ceiling'] : t.axis === 'u' ? ['wall-e', 'wall-w'] : ['wall-n', 'wall-s'];
  const held = runOf(L, t.id).some(id => across.includes(L.tracks.find(x => x.id === id).surface));
  if (!held) return GROW_NOTICES.blocked;
  return t.surface === 'ceiling' ? GROW_NOTICES.goesDown : GROW_NOTICES.goesUp;
}

// Why the run cannot turn the corner between ceiling and wall at this end (null: it can).
function edgeRefusal(L, t, end) {
  if (t.type === 'M7H') return NOTICES.hanging;
  if (linkedEnds(L, t).has(end)) return GROW_NOTICES.joined;
  if (runOf(L, t.id).some(id => pendantOn(L, id))) return GROW_NOTICES.pendant;
  return null;
}

// Ceiling end: slide the run to the wall it travels toward, then an upright wall piece, its top at the
// ceiling, at the same point along that wall.
function growDown(L, t, end) {
  const why = edgeRefusal(L, t, end);
  if (why) return refuse(L, t.id, end, why);
  const slid = slideToEdge(L, t, end);
  if (!slid) return refuse(L, t.id, end, slideRefusal(L, t));
  const { length, width, height } = L.room;
  const len = Math.min(GROW_STEP_MM, wholeSteps(height - CLEAR_WALL_MM));
  if (len < MIN_TRACK_MM) return refuse(L, t.id, end, NOTICES.noRoom);
  const p = pointOf(slid.layout, slid.t, end);
  const wall = t.axis === 'u' ? (end === 'end' ? 'wall-e' : 'wall-w') : (end === 'end' ? 'wall-s' : 'wall-n');
  const u = { 'wall-n': p.x, 'wall-e': p.y, 'wall-s': length - p.x, 'wall-w': width - p.y }[wall];
  const r = addPiece(slid.layout, t, wall, { axis: 'v', lengthMm: len, u, v: height - len });
  return { layout: join(r.layout, slid.t, end, r.id, 'cornerCeilingWall'), id: r.id, end: 'start', notice: null };
}

// Top end of an upright wall piece: slide it (and its run) up to the ceiling, then a ceiling piece going
// straight into the room.
function growUp(L, t, end) {
  const why = edgeRefusal(L, t, end);
  if (why) return refuse(L, t.id, end, why);
  const slid = slideToEdge(L, t, end);
  if (!slid) return refuse(L, t.id, end, slideRefusal(L, t));
  const { length, width } = L.room;
  const ns = t.surface === 'wall-n' || t.surface === 'wall-s';
  const len = Math.min(GROW_STEP_MM, wholeSteps((ns ? width : length) - CLEAR_WALL_MM));
  if (len < MIN_TRACK_MM) return refuse(L, t.id, end, NOTICES.noRoom);
  const p = pointOf(slid.layout, slid.t, end);
  const [pos, free] = {
    'wall-n': [{ axis: 'v', u: p.x, v: 0 }, 'end'],
    'wall-s': [{ axis: 'v', u: p.x, v: width - len }, 'start'],
    'wall-e': [{ axis: 'u', u: length - len, v: p.y }, 'start'],
    'wall-w': [{ axis: 'u', u: 0, v: p.y }, 'end'],
  }[t.surface];
  const r = addPiece(slid.layout, t, 'ceiling', { ...pos, lengthMm: len });
  return { layout: join(r.layout, slid.t, end, r.id, 'cornerCeilingWall'), id: r.id, end: free, notice: null };
}

// The directions that make sense at this end, in DIRS order.
function dirsAt(t, end) {
  const flat = ['on', 'left', 'right', 'curve-left', 'curve-right'];
  if (t.surface === 'ceiling') return [...flat, 'down', 'back'];
  return t.axis === 'v' && end === 'end' ? [...flat, 'up', 'back'] : [...flat, 'back'];
}

// One step from `end` of track `id`. Returns { layout, id, end, notice }: id / end is the tip to keep
// selected (the new piece's free end after a turn). opts.curve: which curve (curves.js) a curve key adds.
export function grow(L, id, end, dir, opts = {}) {
  const t = L.tracks.find(x => x.id === id);
  if (!t || !['start', 'end'].includes(end) || !dirsAt(t, end).includes(dir)) return refuse(L, id, end, null);
  if (dir === 'back') return linkedEnds(L, t).has(end) ? refuse(L, id, end, GROW_NOTICES.joined) : growBack(L, t, end);
  if (dir === 'down') return growDown(L, t, end);
  if (dir === 'up') return growUp(L, t, end);
  if (linkedEnds(L, t).has(end)) return refuse(L, id, end, GROW_NOTICES.joined);
  if (dir === 'curve-left' || dir === 'curve-right') return growCurve(L, t, end, dir.slice(6), opts.curve);
  return dir === 'on' ? growOn(L, t, end) : growTurn(L, t, end, dir);
}

export function growOptions(L, id, end, opts = {}) {
  const t = L.tracks.find(x => x.id === id);
  if (!t) return [];
  return dirsAt(t, end).map(dir => {
    const r = grow(L, id, end, dir, opts);
    return { dir, ok: r.layout !== L, why: r.layout !== L ? null : r.notice };
  });
}

// ---- A joined track as one object: its sides' lengths and a whole-shape turn ----------------------

// The sides of a run that can change length: pieces joined at one end only (a free tip). In run order.
export function runLegs(L, id) {
  return runOf(L, id).map(x => L.tracks.find(t => t.id === x))
    .filter(t => t && linkedEnds(L, t).size === 1)
    .map(t => ({ id: t.id, lengthMm: t.lengthMm, surface: t.surface, axis: t.axis, free: linkedEnds(L, t).has('start') ? 'end' : 'start' }));
}

// One side of a run at a new length (0.1 m steps, at least 0.3 m): its free tip moves, the joint stays.
// Kept inside the surface; refused when it would cross the track itself.
export function setLegLength(L, id, lengthMm) {
  const t = L.tracks.find(x => x.id === id);
  const leg = t && runLegs(L, id).find(x => x.id === id);
  if (!leg) return refuse(L, id, null, GROW_NOTICES.joined);
  const want = Math.min(MAX_TRACK_MM, Math.max(MIN_TRACK_MM, Math.round(lengthMm / 100) * 100));
  const max = maxTrackLength(L, id, other(leg.free));
  const len = Math.min(want, max);
  if (len === t.lengthMm) return refuse(L, id, leg.free, want > t.lengthMm ? GROW_NOTICES.endStop(t.surface, max) : want < t.lengthMm ? GROW_NOTICES.shortest : null);
  const layout = resize(L, t, leg.free, len);
  if (crossesRun(layout, id)) return refuse(L, id, leg.free, GROW_NOTICES.self);
  return { layout, id, end: leg.free, notice: len < want ? GROW_NOTICES.endStop(t.surface, len) : null };
}

export const TURN_NOTICES = {
  ceilingOnly: 'Only a track that is all on the ceiling turns as a whole.',
  noRoom: 'There is no room to turn it here. Move it or make it smaller first.',
};

// Turn a whole run on the ceiling a quarter turn (clockwise on the plan) about its middle, then slide
// it back inside the wall clearances if it now pokes out. Pieces that now run the other way swap their
// ends (links and light offsets follow), so every piece still runs from start to end in +axis.
export function turnRun(L, id) {
  const ids = new Set(runOf(L, id));
  const pieces = L.tracks.filter(t => ids.has(t.id));
  if (!pieces.length) return { layout: L, notice: null };
  if (pieces.some(t => t.surface !== 'ceiling')) return { layout: L, notice: TURN_NOTICES.ceilingOnly };
  // Every point of the shape: the piece ends and the curves between them.
  const pts = pieces.flatMap(t => [endUV(t, 'start'), endUV(t, 'end')]);
  for (const t of pieces) for (const k of t.links) {
    if (k.corner !== 'curve') continue;
    const c = curveByKey(k.curve);
    if (c) pts.push(...curvePath(c, endUV(t, k.end), travel(t, k.end), side(t, k.end, k.turn)).points);
  }
  const box = pts.reduce((b, p) => ({ u0: Math.min(b.u0, p.u), u1: Math.max(b.u1, p.u), v0: Math.min(b.v0, p.v), v1: Math.max(b.v1, p.v) }), { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity });
  const cu = (box.u0 + box.u1) / 2, cv = (box.v0 + box.v1) / 2;
  const rot = p => ({ u: cu - (p.v - cv), v: cv + (p.u - cu) });
  // The turned box, slid inside the clearances (refused when it is bigger than the ceiling allows).
  const size = surfaceSize(L, 'ceiling');
  const nb = { u0: cu - (box.v1 - cv), u1: cu - (box.v0 - cv), v0: cv + (box.u0 - cu), v1: cv + (box.u1 - cu) };
  const shift = (lo, hi, n) => (hi - lo > n - 2 * CLEAR_WALL_MM + 0.5 ? null : lo < CLEAR_WALL_MM ? CLEAR_WALL_MM - lo : hi > n - CLEAR_WALL_MM ? n - CLEAR_WALL_MM - hi : 0);
  const du = shift(nb.u0, nb.u1, size.u), dv = shift(nb.v0, nb.v1, size.v);
  if (du === null || dv === null) return { layout: L, notice: TURN_NOTICES.noRoom };
  const flipped = new Set();
  const turned = new Map(pieces.map(t => {
    const a = rot(endUV(t, 'start')), b = rot(endUV(t, 'end'));
    const axis = across(t.axis);
    const flip = a[axis] > b[axis];
    if (flip) flipped.add(t.id);
    const s = flip ? b : a;
    return [t.id, { ...t, axis, u: Math.round(s.u + du), v: Math.round(s.v + dv) }];
  }));
  const tracks = L.tracks.map(t => {
    const n = turned.get(t.id);
    if (!n) return t;
    return { ...n, links: n.links.map(k => ({ ...k, end: flipped.has(t.id) ? other(k.end) : k.end,
      ...(k.toEnd ? { toEnd: flipped.has(k.to) ? other(k.toEnd) : k.toEnd } : {}) })) };
  });
  const lights = L.lights.map(l => {
    if (!flipped.has(l.track)) return l;
    const t = L.tracks.find(x => x.id === l.track);
    return { ...l, offsetMm: t.lengthMm - l.offsetMm };
  });
  return { layout: { ...L, tracks, lights }, notice: null };
}
