// M7 layout model: rooms, tracks and lights in millimetres, pure helpers, share link.
// Surface coordinates: ceiling u = along the room length, v = across the room;
// walls u = along the wall, v = height from the floor. A track's (u, v) is its start point on
// its centre line; it runs lengthMm in +axis. A light's offsetMm is its centre from the start.
import { TRACKS, variantByCode } from './catalog.js';
import { CLEAR_WALL_MM, HEAD_HEIGHT_MM, MIN_DROP_MM } from './constants.js';
import { curveByKey } from './curves.js';
import { isStand, fitsStand, standPlace, soarByModel } from './soar.js';
import { furnitureFor } from '../furniture.js';

export const SURFACES = ['ceiling', 'wall-n', 'wall-e', 'wall-s', 'wall-w'];
export const MIN_TRACK_MM = 300;         // M7 track is cut on site: 0.1 m steps, shortest 0.3 m
export const MAX_TRACK_MM = 12000;
export const LENGTH_STEP_MM = 100;
export const DROP_TRACK_MM = 1000;      // a light dropped on a bare wall gets a new 1 m track

// A length for people: one decimal at most, no trailing ".0" (2300 -> "2.3", 2000 -> "2").
export const metres = lengthMm => String(Math.round(lengthMm / LENGTH_STEP_MM) / 10);
export const DEFAULT_DROP_MM = 300;      // M7H: track hangs 300 mm below the ceiling by default
export const WALL_TRACK_BELOW_CEILING_MM = 300;
const TRACK_TYPES = TRACKS.map(t => t.type);

const mm = m => Math.round(Number(m) * 1000);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function emptyLayout(roomKey, sizeM) {
  const [length, width, height] = Array.isArray(sizeM) ? sizeM : [sizeM.length, sizeM.width, sizeM.height];
  return {
    v: 6,
    room: { key: roomKey, length: mm(length), width: mm(width), height: mm(height),
      ceiling: 'plasterboard', walls: 'plasterboard', openings: [] },
    tracks: [],
    lights: [],
  };
}

export function surfaceSize(L, surface) {
  const { length, width, height } = L.room;
  if (surface === 'ceiling') return { u: length, v: width };
  if (surface === 'wall-n' || surface === 'wall-s') return { u: length, v: height };
  return { u: width, v: height };
}

export function roundLength(lengthMm) {
  const n = Number.isFinite(lengthMm) ? lengthMm : MIN_TRACK_MM;
  return clamp(Math.round(n / LENGTH_STEP_MM) * LENGTH_STEP_MM, MIN_TRACK_MM, MAX_TRACK_MM);
}

export function trackPieces(lengthMm) {
  let left = Math.ceil(roundLength(lengthMm) / 1000) * 1000;   // quoted in whole metres, rounded up
  const out = [];
  for (const p of [2000, 1000]) while (left >= p) { out.push(p); left -= p; }   // the PIM has no 3 m piece
  return out;
}

// What to tell the buyer: the length needed and the whole metres to buy.
export const buyNote = lengthMm =>
  `Needed ${metres(roundLength(lengthMm))} m, buy ${metres(trackPieces(lengthMm).reduce((s, p) => s + p, 0))} m`;

// Longest 0.1 m track that fits along `axis` inside the wall clearances; 0 if none.
export function longestFit(L, surface, axis) {
  const room = surfaceSize(L, surface)[axis] - 2 * CLEAR_WALL_MM;
  const n = Math.min(MAX_TRACK_MM, Math.floor(room / LENGTH_STEP_MM) * LENGTH_STEP_MM);
  return n >= MIN_TRACK_MM ? n : 0;
}

const nextId = (items, prefix) =>
  prefix + (1 + items.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0));

const replaceTrack = (L, id, fn) => ({ ...L, tracks: L.tracks.map(t => (t.id === id ? fn(t) : t)) });

// Start position along an axis: centred, then kept inside the clearances when it fits.
function placeAlong(size, lengthMm) {
  const centred = Math.round((size - lengthMm) / 2);
  if (lengthMm + 2 * CLEAR_WALL_MM > size) return centred;
  return clamp(centred, CLEAR_WALL_MM, size - CLEAR_WALL_MM - lengthMm);
}

// Where a lighting designer would run a ceiling track in each sample room, in order: over what it
// lights (island, table, bar), past the foot of a bed (no glare lying down), or off the feature wall
// by the 30° rule (about 0.65 m on a 2.6 m ceiling) to light art, a bed head or shelves. Lines along the room's length: { x: centre, v: from the back wall } in mm.
export function trackLines(L) {
  const r = L.room, key = r.key;
  const f = furnitureFor(key, { length: r.length / 1000, width: r.width / 1000 });
  const one = (k) => f.find((p) => p.kind === k);
  const at = (p, y) => p && { x: Math.round(p.x * 1000), v: Math.round(y * 1000) };
  // A row of desks, plinths or tables: one line over each row, centred in the room.
  const rows = (k) => [...new Set(f.filter((p) => p.kind === k).map((p) => p.y))].map((y) => ({ x: Math.round(r.length / 2), v: Math.round(y * 1000) }));
  const mid = { x: Math.round(r.length / 2), v: Math.round(r.width / 2) };
  const sofa = one('sofa'), bed = one('bed'), island = one('island'), table = one('dining-table'), bar = one('bar');
  const lines = {
    // Just in front of the sofa: light on the seats and the coffee table, spots turn to the art.
    living: [at(sofa, sofa && sofa.y + sofa.d / 2 + 0.3), at(sofa, 0.65)],
    kitchen: [at(island, island?.y), at(one('counter'), 0.9)],
    dining: [at(table, table?.y), at(one('sideboard'), 0.65)],
    bedroom: [at(bed, bed && bed.y + bed.d / 2 + 0.2), at(bed, 0.65)],
    office: rows('desk'),
    retail: [at(one('shelving'), 1.2), ...rows('display')],
    hospitality: [at(bar, 0.9), ...rows('cafe-table')],
  }[key] ?? [];
  return [...lines.filter(Boolean), mid];
}

export function addTrack(L, { surface = 'ceiling', type = 'M7A', lengthMm = 2000, finish = 'F04', designer = false } = {}) {
  const size = surfaceSize(L, surface);
  const len = roundLength(lengthMm);
  // On the ceiling: the first designer's line (trackLines) not already taken by a track along it.
  if (designer && surface === 'ceiling' && len + 2 * CLEAR_WALL_MM <= size.u) {
    const free = trackLines(L).find((a) => a.v >= CLEAR_WALL_MM && a.v <= size.v - CLEAR_WALL_MM
      && !L.tracks.some((t) => t.surface === 'ceiling' && t.axis === 'u' && Math.abs(t.v - a.v) < 400));
    if (free) {
      const id = nextId(L.tracks, 't');
      const u = clamp(Math.round((free.x - len / 2) / 50) * 50, CLEAR_WALL_MM, size.u - CLEAR_WALL_MM - len);
      const track = { id, surface, type, finish, u, v: Math.round(free.v / 50) * 50, axis: 'u', lengthMm: len, dropMm: type === 'M7H' ? DEFAULT_DROP_MM : 0, links: [] };
      return { layout: { ...L, tracks: [...L.tracks, track] }, id };
    }
  }
  const axis = surface === 'ceiling' && size.v > size.u ? 'v' : 'u';
  const across = axis === 'u' ? 'v' : 'u';
  const pos = { [axis]: placeAlong(size[axis], len) };
  pos[across] = surface === 'ceiling'
    ? Math.round(size[across] / 2)
    : Math.max(Math.round(size.v / 2), size.v - WALL_TRACK_BELOW_CEILING_MM);
  const id = nextId(L.tracks, 't');
  const track = { id, surface, type, finish, u: pos.u, v: pos.v, axis, lengthMm: len,
    dropMm: type === 'M7H' ? DEFAULT_DROP_MM : 0, links: [] };
  return { layout: { ...L, tracks: [...L.tracks, track] }, id };
}

// New room size in metres. Tracks that no longer fit are shortened and slid back in where they can
// (fitTracks); one that cannot fit at all stays and rules.js flags it.
export function resizeRoom(L, sizeM) {
  const r = emptyLayout(L.room.key, sizeM).room;
  const next = { ...L, room: { ...L.room, length: r.length, width: r.width, height: r.height } };
  return fitTracks(placeRuns(next, L.room)).layout;
}

// After a size change: each ceiling track (a joined shape as one) keeps its place in the room, its
// middle at the same share of the length and width, so a centred track stays centred. A shape too big
// for the new ceiling is scaled down as a whole: its corners stay joined, its sides in 0.1 m steps (at
// least 0.3 m). A shape with a curve is only moved; tracks on walls are left to fitTracks.
function placeRuns(L, was) {
  const C = CLEAR_WALL_MM, N = L.room;
  if (N.length === was.length && N.width === was.width) return L;
  let out = L;
  for (const ids of runs(L)) {
    const pieces = ids.map(id => out.tracks.find(t => t.id === id));
    if (pieces.some(t => t.surface !== 'ceiling')) continue;
    const curved = pieces.some(t => t.links.some(k => k.corner === 'curve'));
    const seg = pieces.map(t => ({ t, a: { u: t.u, v: t.v }, b: { u: t.axis === 'u' ? t.u + t.lengthMm : t.u, v: t.axis === 'v' ? t.v + t.lengthMm : t.v } }));
    const us = seg.flatMap(x => [x.a.u, x.b.u]), vs = seg.flatMap(x => [x.a.v, x.b.v]);
    const u0 = Math.min(...us), v0 = Math.min(...vs), w = Math.max(...us) - u0, h = Math.max(...vs) - v0;
    // Scaled down: about 0.3 m (10% of a small room) from the walls, never under the clearance.
    const gap = (side) => Math.max(C, Math.min(300, Math.round(side * 0.1 / 50) * 50));
    const roomU = N.length - 2 * gap(N.length), roomV = N.width - 2 * gap(N.width);
    // A shape the room shrank earlier remembers its size (natMm, while still at fitMm): a bigger
    // room grows it back towards that size. A length changed by hand since then is kept.
    const grown = pieces.every(t => t.natMm > t.lengthMm && t.fitMm === t.lengthMm) ? Math.max(...pieces.map(t => t.natMm / t.lengthMm)) : 1;
    let k = curved ? 1 : Math.min(grown, w ? roomU / w : Infinity, h ? roomV / h : Infinity);
    // Not even 0.3 m sides would fit: left at its size (rules.js flags it).
    if (k < 1 && pieces.some(t => Math.round((t.lengthMm * k) / LENGTH_STEP_MM) * LENGTH_STEP_MM < MIN_TRACK_MM)) k = 1;
    const sc = x => (k === 1 ? x : Math.floor((x * k) / LENGTH_STEP_MM + 1e-9) * LENGTH_STEP_MM);
    const nat = t => (t.natMm > t.lengthMm && t.fitMm === t.lengthMm ? t.natMm : t.lengthMm);
    const w2 = sc(w), h2 = sc(h);
    // The middle at the same share of the room, then kept inside the clearances where it fits.
    const place = (c, oldSize, newSize, span) => {
      const want = Math.round((c / oldSize) * newSize - span / 2);
      return span + 2 * C <= newSize ? clamp(want, C, newSize - C - span) : Math.round((newSize - span) / 2);
    };
    const nu0 = place(u0 + w / 2, was.length, N.length, w2), nv0 = place(v0 + h / 2, was.width, N.width, h2);
    const moved = new Map(seg.map(({ t, a, b }) => {
      const A = { u: nu0 + sc(a.u - u0), v: nv0 + sc(a.v - v0) }, B = { u: nu0 + sc(b.u - u0), v: nv0 + sc(b.v - v0) };
      let len = Math.max(MIN_TRACK_MM, Math.abs(t.axis === 'u' ? B.u - A.u : B.v - A.v));
      if (k === grown && grown > 1) len = Math.min(len, nat(t));
      const { natMm, fitMm, ...rest } = t;
      const full = nat(t);
      return [t.id, { ...rest, u: A.u, v: A.v, lengthMm: len, ...(len < full ? { natMm: full, fitMm: len } : {}) }];
    }));
    out = {
      ...out,
      tracks: out.tracks.map(t => moved.get(t.id) || t),
      lights: pieces.reduce((ls, t) => {
        const len = moved.get(t.id).lengthMm;
        return len < t.lengthMm ? carryLights({ ...out, lights: ls }, t.id, t.lengthMm, len) : ls;
      }, out.lights),
    };
  }
  return out;
}

// Room point of a track end: x along the room length, y across, z height from the floor.
// Walls, seen from inside, run anticlockwise: wall-n y = 0 (u from x = 0), wall-e x = length,
// wall-s y = width (u from x = length), wall-w x = 0 (u from y = width).
export function pointOf(L, track, end) {
  // A Soar lamp's track stands up from the floor at (u, stand.y).
  if (track.surface === 'stand') return { x: track.u, y: track.stand.y, z: track.v + (end === 'end' ? track.lengthMm : 0) };
  const a = track.axis === 'u' ? track.u : track.v;
  const along = end === 'end' ? a + track.lengthMm : a;
  const u = track.axis === 'u' ? along : track.u;
  const v = track.axis === 'v' ? along : track.v;
  return surfacePoint(L, track.surface, u, v, track.dropMm || 0);
}

// Room point (mm) of a point (u, v) on a surface; dropMm: how far below the ceiling (hanging track).
export function surfacePoint(L, surface, u, v, dropMm = 0) {
  const { length, width, height } = L.room;
  switch (surface) {
    case 'ceiling': return { x: u, y: v, z: height - dropMm };
    case 'wall-n': return { x: u, y: 0, z: v };
    case 'wall-e': return { x: length, y: u, z: v };
    case 'wall-s': return { x: length - u, y: width, z: v };
    default: return { x: 0, y: width - u, z: v };
  }
}

// Which ends of a track are joined to another track (theirs or ours).
export function linkedEnds(L, track) {
  const ends = new Set(track.links.map(k => k.end));
  for (const other of L.tracks) {
    for (const k of other.links) {
      if (k.to !== track.id) continue;
      // A curve names the end it leads into (it may be far from the joint it leaves).
      if (k.toEnd) { ends.add(k.toEnd); continue; }
      const joint = pointOf(L, other, k.end);
      ends.add(dist(pointOf(L, track, 'start'), joint) <= dist(pointOf(L, track, 'end'), joint) ? 'start' : 'end');
    }
  }
  return ends;
}

// Runs: groups of track ids joined by corner links, in layout order.
export function runs(L) {
  const ids = L.tracks.map(t => t.id);
  const parent = new Map(ids.map(id => [id, id]));
  const find = id => (parent.get(id) === id ? id : find(parent.get(id)));
  for (const t of L.tracks) for (const k of t.links) if (parent.has(k.to)) parent.set(find(t.id), find(k.to));
  const groups = new Map();
  for (const id of ids) {
    const root = find(id);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(id);
  }
  return [...groups.values()];
}

// The ids of the run that track `id` is in, in layout order ([] if there is no such track).
export const runOf = (L, id) => runs(L).find(g => g.includes(id)) || [];
// A run's total length (all its pieces), mm; 0 if there is no such track.
export const runLength = (L, id) => runOf(L, id).reduce((n, x) => n + (L.tracks.find(t => t.id === x)?.lengthMm || 0), 0);

// ---- Tracks stay inside their surface (like furniture that stops at the wall) ----

// The stretch along a track's axis it may use: the wall clearance at a free end, none at a joined one
// (a corner piece meets the other track there).
function stretch(L, t) {
  const size = surfaceSize(L, t.surface)[t.axis];
  const ends = linkedEnds(L, t);
  return { lo: ends.has('start') ? 0 : CLEAR_WALL_MM, hi: ends.has('end') ? size : size - CLEAR_WALL_MM, ends };
}
export const wholeSteps = mm => Math.min(MAX_TRACK_MM, Math.floor(mm / LENGTH_STEP_MM) * LENGTH_STEP_MM);

// Longest length (0.1 m steps) a track can have. `keep`: the end that stays put ('start' or 'end', as
// when the other end is dragged); none: the track may also slide (the length - / + buttons).
// 0 when not even 0.3 m fits.
export function maxTrackLength(L, id, keep = null) {
  const t = L.tracks.find(x => x.id === id);
  if (!t) return 0;
  const { lo, hi, ends } = stretch(L, t);
  const fixed = keep ?? (ends.size ? 'start' : null);
  const a0 = t[t.axis], a1 = a0 + t.lengthMm;
  const n = wholeSteps(fixed === 'start' ? hi - a0 : fixed === 'end' ? a1 - lo : hi - lo);
  return n >= MIN_TRACK_MM ? n : 0;
}

// The track kept inside its surface with the clearances: shortened to the longest 0.1 m length that
// fits, then slid in. A joined track keeps its start where it is and only gets shorter. When
// not even 0.3 m fits, it is left as it is (rules.js flags it). Lights on a shortened track keep their
// order and are spaced along it. Returns L itself when nothing changes.
export function fitTrack(L, id) {
  const t = L.tracks.find(x => x.id === id);
  if (!t) return L;
  if (isStand(t)) {   // a floor lamp: its base kept in the room
    const p = standPlace(L, t.stand.model, t.u, t.stand.y);
    return p.x === t.u && p.y === t.stand.y ? L : replaceTrack(L, id, x => ({ ...x, u: p.x, stand: { ...x.stand, y: p.y } }));
  }
  const max = maxTrackLength(L, id);
  if (!max) return L;
  const len = Math.min(t.lengthMm, max);
  const { lo, hi, ends } = stretch(L, t);
  const ax = t.axis, other = across(ax);
  const next = { ...t, lengthMm: len };
  if (!ends.size) {
    next[ax] = clamp(t[ax], lo, hi - len);
    const size = surfaceSize(L, t.surface)[other];
    if (size >= 2 * CLEAR_WALL_MM) next[other] = clamp(t[other], CLEAR_WALL_MM, size - CLEAR_WALL_MM);
  }
  if (next.lengthMm === t.lengthMm && next.u === t.u && next.v === t.v) return L;
  return { ...replaceTrack(L, id, () => next), lights: carryLights(L, id, t.lengthMm, len) };
}

// Every track fitted (after the room gets smaller). `ids`: the tracks that were shortened or moved.
export function fitTracks(L) {
  let out = L;
  const ids = [];
  for (const t of L.tracks) {
    const next = fitTrack(out, t.id);
    if (next !== out) ids.push(t.id);
    out = next;
  }
  return { layout: out, ids };
}

// Whether a track runs past its surface (the wall clearance counted at free ends).
export function isOutside(L, t) {
  if (isStand(t)) return false;
  const { lo, hi } = stretch(L, t);
  const size = surfaceSize(L, t.surface)[across(t.axis)];
  return t[t.axis] < lo || t[t.axis] + t.lengthMm > hi || t[across(t.axis)] < 0 || t[across(t.axis)] > size;
}

export function moveTrack(L, id, u, v) {
  return fitTrack(replaceTrack(L, id, t => ({ ...t, u: Math.round(u), v: Math.round(v) })), id);
}

export function setTrackLength(L, id, lengthMm) {
  return fitTrack(replaceTrack(L, id, t => ({ ...t, lengthMm: roundLength(lengthMm) })), id);
}

// Lights stay on the track even if they no longer fit the new type; rules.js flags them.
export function setTrackType(L, id, type) {
  // A special finish the new type does not come in (e.g. gold on a recessed track) goes to black.
  const offered = TRACKS.find(s => s.type === type)?.finishes ?? [];
  return replaceTrack(L, id, t => ({ ...t, type,
    finish: offered.some(f => f.code === t.finish) ? t.finish : 'F09',
    dropMm: type === 'M7H' ? (t.dropMm > 0 ? t.dropMm : DEFAULT_DROP_MM) : 0 }));
}

export function removeTrack(L, id) {
  return {
    ...L,
    tracks: L.tracks.filter(t => t.id !== id)
      .map(t => (t.links.some(k => k.to === id) ? { ...t, links: t.links.filter(k => k.to !== id) } : t)),
    lights: L.lights.filter(l => l.track !== id),
  };
}

// Height from the floor of the underside of a ceiling track (track drop and profile counted).
export function trackUnderside(L, t) {
  if (t.type === 'M7E' || t.type === 'M7T') return L.room.height;
  const h = TRACKS.find(s => s.type === t.type)?.profile.h ?? 0;
  return L.room.height - (t.type === 'M7H' ? t.dropMm || 0 : 0) - h;
}

// Pendants: catalogue size.h is the longest cable (variant.dropMm) plus the body.
const isPendant = found => found?.family.type === 'pendant';
const pendantBody = v => v.size.h - v.dropMm;

// Overall height of a light below the track, using a pendant's chosen drop.
export function lightHeightMm(light, found = variantByCode(light.code)) {
  if (!found) return 0;
  const v = found.variant;
  return isPendant(found) && Number.isFinite(light.dropMm) ? pendantBody(v) + light.dropMm : (v.size.h ?? 0);
}

const clampDrop = (v, mm) => clamp(Math.round(mm), MIN_DROP_MM, v.dropMm);

// Longest drop that keeps the pendant's bottom at or above head height, within the cable range.
// Wall tracks use the lower track end as the hanging point.
export function defaultDrop(L, track, variant) {
  const top = track.surface === 'ceiling' ? trackUnderside(L, track)
    : Math.min(pointOf(L, track, 'start').z, pointOf(L, track, 'end').z);
  return clampDrop(variant, Math.floor(top - pendantBody(variant) - HEAD_HEIGHT_MM));
}

export function setLightDrop(L, id, mm) {
  const light = L.lights.find(l => l.id === id);
  const found = light && variantByCode(light.code);
  if (!isPendant(found) || !Number.isFinite(Number(mm))) return L;
  return { ...L, lights: L.lights.map(l => (l.id === id ? { ...l, dropMm: clampDrop(found.variant, Number(mm)) } : l)) };
}

const lightLength = light => variantByCode(light.code)?.variant.lengthMm ?? 0;

export function lightSpan(light) {
  const half = lightLength(light) / 2;
  return { start: light.offsetMm - half, end: light.offsetMm + half };
}

// Free stretches of a track, given the lights already on it.
function gaps(trackLen, others) {
  const spans = others.map(lightSpan).sort((a, b) => a.start - b.start);
  const out = [];
  let at = 0;
  for (const s of spans) {
    if (s.start > at) out.push({ start: at, end: Math.min(s.start, trackLen) });
    at = Math.max(at, s.end);
  }
  if (at < trackLen) out.push({ start: at, end: trackLen });
  return out.filter(g => g.end > g.start);
}

// A light's colour temperature (K) and beam (°): its own when the model offers it, else 3000 K (or the
// model's first) and the model's standard beam. The catalogue lists both per model (cct, beamOptionsDeg).
export const lightCct = (l, v) => (v?.cct?.includes(l?.cct) ? l.cct : v?.cct?.includes(3000) ? 3000 : v?.cct?.[0] ?? null);
export const lightBeam = (l, v) => (v?.beamOptionsDeg?.includes(l?.beamDeg) ? l.beamDeg : v?.beamDeg ?? v?.beamOptionsDeg?.[0] ?? null);
export const beamChoices = (v) => [...new Set([v?.beamDeg, ...(v?.beamOptionsDeg ?? [])].filter(Number.isFinite))].sort((a, b) => a - b);

export function addLight(L, trackId, code, finish) {
  const found = variantByCode(code);
  const track = L.tracks.find(t => t.id === trackId);
  if (!found || !track) return { layout: L, id: null };
  const len = found.variant.lengthMm;
  const onTrack = L.lights.filter(l => l.track === trackId);
  const free = gaps(track.lengthMm, onTrack).filter(g => g.end - g.start >= len);
  // On a floor lamp the first heads go at the top of its pole, then down.
  const gap = isStand(track) ? free.at(-1) : free[0];
  const start = !gap ? onTrack.reduce((m, l) => Math.max(m, lightSpan(l).end), 0) : isStand(track) ? gap.end - len : gap.start;
  const id = nextId(L.lights, 'l');
  const light = { id, track: trackId, offsetMm: start + len / 2, family: found.family.id, code: found.variant.code,
    finish: finish ?? found.variant.finishes[0].code, aim: 'down', tiltDeg: 0 };
  light.cct = lightCct(null, found.variant);
  light.beamDeg = lightBeam(null, found.variant);
  if (isPendant(found)) light.dropMm = defaultDrop(L, track, found.variant);
  return { layout: { ...L, lights: [...L.lights, light] }, id };
}

// Snaps to the nearest free spot when the target overlaps a light or passes an end;
// with no free spot the light stays where it was dropped (rules.js shows the overlap).
export function moveLight(L, id, offsetMm) {
  const light = L.lights.find(l => l.id === id);
  const track = light && L.tracks.find(t => t.id === light.track);
  if (!track) return L;
  const len = lightLength(light);
  const half = len / 2;
  const free = gaps(track.lengthMm, L.lights.filter(l => l.track === track.id && l.id !== id));
  let best = null;
  for (const g of free) {
    if (g.end - g.start < len) continue;
    const c = clamp(offsetMm, g.start + half, g.end - half);
    if (best === null || Math.abs(c - offsetMm) < Math.abs(best - offsetMm)) best = c;
  }
  const target = best ?? (len <= track.lengthMm ? clamp(offsetMm, half, track.lengthMm - half) : offsetMm);
  return { ...L, lights: L.lights.map(l => (l.id === id ? { ...l, offsetMm: Math.round(target * 10) / 10 } : l)) };
}

export function removeLight(L, id) {
  return { ...L, lights: L.lights.filter(l => l.id !== id) };
}

// ---- Turn, move to another surface, drop a light (IKEA-style drag) ----

export const NOTICES = {
  linked: 'Joined tracks move as a whole on their own surface. Remove the join first.',
  hanging: 'Hanging track goes on the ceiling only.',
  pendant: 'Pendants hang from the ceiling.',
  noRoom: 'There is no room for a track here.',
  noFit: 'This light does not fit this track.',
  unknown: 'This light cannot be added yet.',
  shortened: lengthMm => `Shortened to ${metres(lengthMm)} m to fit.`,
  newTrack: 'New 1 m track added. Drag its end to make it longer.',
};

export const across = axis => (axis === 'u' ? 'v' : 'u');
export const isLinked = (L, t) => t.links.length > 0 || L.tracks.some(o => o.links.some(k => k.to === t.id));
const centreOf = t => ({ [t.axis]: t[t.axis] + t.lengthMm / 2, [across(t.axis)]: t[across(t.axis)] });

// A track of `lengthMm` along `axis` centred on (u, v), kept inside the wall clearances.
function placeCentred(L, surface, axis, lengthMm, u, v) {
  const size = surfaceSize(L, surface);
  const c = { u, v };
  const other = across(axis);
  return {
    [axis]: Math.round(clamp(c[axis] - lengthMm / 2, CLEAR_WALL_MM, size[axis] - CLEAR_WALL_MM - lengthMm)),
    [other]: Math.round(clamp(c[other], CLEAR_WALL_MM, size[other] - CLEAR_WALL_MM)),
  };
}

// Lights keep their places; on a shorter track they keep their order and are spaced evenly.
export function carryLights(L, id, oldLen, newLen) {
  if (newLen >= oldLen) return L.lights;
  const mine = L.lights.filter(l => l.track === id).sort((a, b) => a.offsetMm - b.offsetMm);
  const at = new Map(mine.map((l, i) => [l.id, Math.round(((i + 0.5) * newLen) / mine.length * 10) / 10]));
  return L.lights.map(l => (at.has(l.id) ? { ...l, offsetMm: at.get(l.id) } : l));
}

// The track at a new place, direction and length (shortened to fit), lights carried.
function relocate(L, t, surface, axis, u, v) {
  const fit = longestFit(L, surface, axis);
  if (!fit) return { layout: L, notice: NOTICES.noRoom };
  const len = Math.min(t.lengthMm, fit);
  const pos = placeCentred(L, surface, axis, len, u, v);
  const layout = {
    ...replaceTrack(L, t.id, x => ({ ...x, surface, axis, u: pos.u, v: pos.v, lengthMm: len })),
    lights: carryLights(L, t.id, t.lengthMm, len),
  };
  return { layout, notice: len < t.lengthMm ? NOTICES.shortened(len) : null };
}

// Turn a straight track 90 degrees about its centre: flat to upright on a wall, along the room's
// length to across it on the ceiling. Too long: shortened to the longest 0.1 m length that fits.
export function turnTrack(L, id) {
  const t = L.tracks.find(x => x.id === id);
  if (!t) return { layout: L, notice: null };
  if (isLinked(L, t)) return { layout: L, notice: NOTICES.linked };
  const c = centreOf(t);
  return relocate(L, t, t.surface, across(t.axis), c.u, c.v);
}

// The direction a track takes on another surface: on a wall it lies flat unless it was upright
// on a wall; on the ceiling a flat wall track keeps its line, an upright one runs along the room.
function axisOn(t, surface) {
  if (surface === t.surface) return t.axis;
  if (surface !== 'ceiling') return t.surface !== 'ceiling' ? t.axis : 'u';
  if (t.surface === 'ceiling' || t.axis === 'v') return 'u';
  return t.surface === 'wall-e' || t.surface === 'wall-w' ? 'v' : 'u';
}

export const pendantOn = (L, id) => L.lights.some(l => l.track === id && variantByCode(l.code)?.family.type === 'pendant');

// Move a track so its centre is at (u, v) on `surface` (mm, that surface's coordinates).
// A joined track stays on its surface and takes its whole shape with it (moveShape).
export function moveTrackTo(L, id, surface, u, v) {
  const t = L.tracks.find(x => x.id === id);
  if (!t || !SURFACES.includes(surface) || !Number.isFinite(u) || !Number.isFinite(v)) return { layout: L, notice: null };
  if (surface !== t.surface) {
    if (isLinked(L, t)) return { layout: L, notice: NOTICES.linked };
    if (surface !== 'ceiling' && t.type === 'M7H') return { layout: L, notice: NOTICES.hanging };
    if (surface !== 'ceiling' && pendantOn(L, id)) return { layout: L, notice: NOTICES.pendant };
  } else if (isLinked(L, t)) {
    const c = centreOf(t);
    return { layout: moveShape(L, id, u - c.u, v - c.v), notice: null };
  }
  return relocate(L, t, surface, axisOn(t, surface), u, v);
}

// Each surface's u and v as room directions (x along the length, y across, z up), and the
// direction it faces. Matches pointOf.
const FRAME = {
  ceiling: { u: ['x', 1], v: ['y', 1], normal: 'z' },
  'wall-n': { u: ['x', 1], v: ['z', 1], normal: 'y' },
  'wall-e': { u: ['y', 1], v: ['z', 1], normal: 'x' },
  'wall-s': { u: ['x', -1], v: ['z', 1], normal: 'y' },
  'wall-w': { u: ['y', -1], v: ['z', 1], normal: 'x' },
};

// Move the whole joined shape a track belongs to by (du, dv) mm on that track's surface. Pieces on
// other surfaces (ceiling to wall) move with it, so the step keeps only the directions every piece
// can slide in. The step is cut short where any piece would pass a wall clearance it now keeps.
// `reach` ({ id, end }): that one track end may go right up to the wall (it is about to meet a corner).
export function moveShape(L, id, du, dv, reach = null) {
  const t = L.tracks.find(x => x.id === id);
  if (!t || !Number.isFinite(du) || !Number.isFinite(dv)) return L;
  const ids = new Set(runOf(L, id));
  const shape = L.tracks.filter(x => ids.has(x.id));
  const f = FRAME[t.surface];
  const d = { x: 0, y: 0, z: 0 };
  d[f.u[0]] += du * f.u[1];
  d[f.v[0]] += dv * f.v[1];
  for (const x of shape) d[FRAME[x.surface].normal] = 0;
  const lo = { x: -Infinity, y: -Infinity, z: -Infinity }, hi = { x: Infinity, y: Infinity, z: Infinity };
  for (const x of shape) {
    const size = surfaceSize(L, x.surface);
    for (const k of ['u', 'v']) {
      const [dim, sign] = FRAME[x.surface][k];
      const start = x[k], end = start + (x.axis === k ? x.lengthMm : 0);
      const free = e => (reach && reach.id === x.id && reach.end === e && x.axis === k ? 0 : CLEAR_WALL_MM);
      const a = Math.min(0, free('start') - start), b = Math.max(0, size[k] - free('end') - end);
      lo[dim] = Math.max(lo[dim], sign > 0 ? a : -b);
      hi[dim] = Math.min(hi[dim], sign > 0 ? b : -a);
    }
  }
  for (const k of ['x', 'y', 'z']) d[k] = clamp(d[k], lo[k], hi[k]);
  if (!d.x && !d.y && !d.z) return L;
  return {
    ...L,
    tracks: L.tracks.map(x => {
      if (!ids.has(x.id)) return x;
      const g = FRAME[x.surface];
      return { ...x, u: Math.round(x.u + d[g.u[0]] * g.u[1]), v: Math.round(x.v + d[g.v[0]] * g.v[1]) };
    }),
  };
}

// Why a light cannot go on a track (null: it can).
export function lightRefusal(L, trackId, code) {
  const found = variantByCode(code);
  const t = L.tracks.find(x => x.id === trackId);
  if (!found || !t) return NOTICES.unknown;
  if (found.family.type === 'pendant' && t.surface !== 'ceiling') return NOTICES.pendant;
  if (isStand(t)) return fitsStand(found.family) ? null : NOTICES.noFit;
  if (!found.family.compat.includes(t.type)) return NOTICES.noFit;
  return null;
}

// A light dropped on a track at `offsetMm` (the nearest free spot); refused with a notice.
export function addLightAt(L, trackId, code, finish, offsetMm) {
  const notice = lightRefusal(L, trackId, code);
  if (notice) return { layout: L, id: null, notice };
  const r = addLight(L, trackId, code, finish);
  return { layout: Number.isFinite(offsetMm) ? moveLight(r.layout, r.id, offsetMm) : r.layout, id: r.id, notice: null };
}

const isWhite = f => /white/i.test(f?.name ?? '');

// A light dropped on bare ceiling or wall: a new 1 m surface track centred there (along the room's
// length on the ceiling, flat on a wall) with the light in its middle. The track is black, or white
// when the light is chosen in white; with no finish chosen the light matches the black track.
export function dropLight(L, surface, u, v, code, finish) {
  const found = variantByCode(code);
  if (!found || !SURFACES.includes(surface)) return { layout: L, notice: NOTICES.unknown };
  if (found.family.type === 'pendant' && surface !== 'ceiling') return { layout: L, notice: NOTICES.pendant };
  if (longestFit(L, surface, 'u') < DROP_TRACK_MM) return { layout: L, notice: NOTICES.noRoom };
  const finishes = found.variant.finishes;
  const chosen = finishes.find(f => f.code === finish);
  const white = isWhite(chosen);
  const lightFinish = chosen?.code ?? finishes.find(f => /^(matte )?black$/i.test(f.name))?.code ?? finishes[0].code;
  const type = found.family.compat.includes('M7A') ? 'M7A' : found.family.compat[0];
  const made = addTrack(L, { surface, type, lengthMm: DROP_TRACK_MM, finish: white ? 'F04' : 'F09' });
  const pos = placeCentred(made.layout, surface, 'u', DROP_TRACK_MM, u, v);
  const layout = { ...made.layout, tracks: made.layout.tracks.map(t => (t.id === made.id ? { ...t, axis: 'u', ...pos } : t)) };
  const r = addLightAt(layout, made.id, code, lightFinish, DROP_TRACK_MM / 2);
  return { layout: r.layout, trackId: made.id, lightId: r.id, notice: NOTICES.newTrack };
}

// ---- Share link: base64url JSON with short keys, v: 6 ----

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}

export function encodeLayout(L) {
  const r = L.room;
  return toBase64Url(JSON.stringify({
    v: 6,
    r: [r.key, r.length, r.width, r.height, r.ceiling, r.walls, r.openings.map(o => [o.wall, o.u0, o.u1, o.v0, o.v1, ...(o.kind ? [o.kind] : [])])],
    t: L.tracks.map(t => [t.id, t.surface, t.type, t.finish, t.u, t.v, t.axis, t.lengthMm, t.dropMm,
      t.links.map(k => (k.corner === 'curve' ? [k.to, k.end, k.corner, k.curve, k.turn, k.toEnd] : [k.to, k.end, k.corner])),
      ...(t.stand || t.natMm ? [t.stand ? [t.stand.model, t.stand.y] : null] : []), ...(t.natMm ? [[t.natMm, t.fitMm]] : [])]),
    l: L.lights.map(l => [l.id, l.track, l.offsetMm, l.code, l.finish, l.aim, l.tiltDeg, l.dropMm ?? null, l.cct ?? null, l.beamDeg ?? null, l.panDeg ?? null]),
  }));
}

const BROKEN = 'This link could not be opened, so the room starts empty.';
const DROPPED = 'Some parts of this link are no longer available and were left out.';
const num = x => (Number.isFinite(x) ? x : NaN);
const ok = x => Number.isFinite(x);

export function decodeLayout(str, fallback = { key: 'living', sizeM: [5, 4, 2.6] }) {
  const empty = () => ({ layout: emptyLayout(fallback.key, fallback.sizeM), notice: BROKEN });
  let p;
  try { p = JSON.parse(fromBase64Url(String(str ?? ''))); } catch { return empty(); }
  if (!p || p.v !== 6 || !Array.isArray(p.r) || !Array.isArray(p.t) || !Array.isArray(p.l)) return empty();
  const [key, length, width, height, ceiling, walls, openings] = p.r;
  if (typeof key !== 'string' || ![length, width, height].every(x => ok(x) && x > 0)) return empty();
  let dropped = false;
  const room = { key, length, width, height,
    ceiling: ['plasterboard', 'concrete', 'timber'].includes(ceiling) ? ceiling : 'plasterboard',
    walls: ['plasterboard', 'masonry'].includes(walls) ? walls : 'plasterboard',
    openings: [] };
  for (const o of Array.isArray(openings) ? openings : []) {
    const [wall, u0, u1, v0, v1, kind] = Array.isArray(o) ? o : [];
    if (['n', 'e', 's', 'w'].includes(wall) && [u0, u1, v0, v1].every(ok) && u0 >= 0 && v0 >= 0
        && u0 < u1 && v0 < v1) room.openings.push({ wall, u0, u1, v0, v1, ...(['units', 'chimney'].includes(kind) ? { kind } : {}) });
    else dropped = true;
  }
  const tracks = [];
  for (const t of p.t) {
    let [id, surface, type, finish, u, v, axis, lengthMm, dropMm, links, stand, grown] = Array.isArray(t) ? t : [];
    const standOk = surface === 'stand' && type === 'M7O' && Array.isArray(stand) && soarByModel(stand[0]) && ok(stand[1]);
    if (typeof id !== 'string' || !(SURFACES.includes(surface) || standOk) || !TRACK_TYPES.includes(type) || (type === 'M7O' && !standOk)
        || !['u', 'v'].includes(axis) || ![u, v, lengthMm].every(ok) || tracks.some(x => x.id === id)) {
      dropped = true; continue;
    }
    if (TRACKS.find(s => s.type === type)?.hidden) { type = 'M7E'; dropped = true; }
    const finishes = TRACKS.find(s => s.type === type).finishes;
    const finishOk = finishes.some(f => f.code === finish);
    const dropOk = type !== 'M7H' || (ok(dropMm) && dropMm >= 0);
    if (!finishOk || !dropOk) dropped = true;
    tracks.push({ id, surface, type, finish: finishOk ? finish : finishes[0].code, u, v, axis,
      lengthMm: roundLength(lengthMm), dropMm: type !== 'M7H' ? 0 : dropOk ? dropMm : DEFAULT_DROP_MM,
      links: Array.isArray(links) ? links : [], ...(standOk ? { stand: { model: stand[0], y: stand[1] } } : {}),
      ...(Array.isArray(grown) && ok(grown[0]) && ok(grown[1]) ? { natMm: grown[0], fitMm: grown[1] } : {}) });
  }
  const ids = new Set(tracks.map(t => t.id));
  for (const t of tracks) {
    const links = t.links.filter(k => Array.isArray(k) && ids.has(k[0]) && k[0] !== t.id
        && ['start', 'end'].includes(k[1]) && (['cornerFlat', 'cornerCeilingWall', 'cornerOutside'].includes(k[2])
          || (k[2] === 'curve' && curveByKey(k[3]) && ['left', 'right'].includes(k[4]) && ['start', 'end'].includes(k[5]))));
    if (links.length !== t.links.length) dropped = true;
    t.links = links.map(([to, end, corner, curve, turn, toEnd]) => (corner === 'curve'
      ? { to, end, corner, curve, turn, toEnd } : { to, end, corner }));
  }
  const lights = [];
  for (const l of p.l) {
    const [id, track, offsetMm, code, finish, aim, tiltDeg, dropMm, cct, beamDeg, panDeg] = Array.isArray(l) ? l : [];
    const found = variantByCode(code);
    if (typeof id !== 'string' || !ids.has(track) || !found || !ok(offsetMm) || lights.some(x => x.id === id)) {
      dropped = true; continue;
    }
    const finishOk = found.variant.finishes.some(f => f.code === finish);
    if (!finishOk) dropped = true;
    const light = { id, track, offsetMm, family: found.family.id, code: found.variant.code,
      finish: finishOk ? finish : found.variant.finishes[0].code,
      aim: ['wall', 'free'].includes(aim) ? aim : 'down', tiltDeg: ok(tiltDeg) ? tiltDeg : 0 };
    if (ok(panDeg)) light.panDeg = ((panDeg % 360) + 360) % 360;
    light.cct = lightCct({ cct }, found.variant);
    light.beamDeg = lightBeam({ beamDeg }, found.variant);
    if (isPendant(found)) {
      // A link without drops (older core links) takes the default quietly; a bad one is fixed with a notice.
      const v = found.variant;
      if (dropMm === undefined || dropMm === null) light.dropMm = defaultDrop({ room }, tracks.find(t => t.id === track), v);
      else if (!ok(dropMm)) { dropped = true; light.dropMm = defaultDrop({ room }, tracks.find(t => t.id === track), v); }
      else { light.dropMm = clampDrop(v, dropMm); if (light.dropMm !== dropMm) dropped = true; }
    }
    lights.push(light);
  }
  return { layout: { v: 6, room, tracks, lights }, notice: dropped ? DROPPED : null };
}
