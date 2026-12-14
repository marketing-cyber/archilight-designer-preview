// Version A: the room and its M7 tracks, as pure helpers over the shared layout (js/m7/layout.js).
// Rooms come from rooms.js presets (metres); the layout is in millimetres. No DOM.
import { ROOMS, clampSize } from './rooms.js';
import { furnitureFor, wallFeatures } from './furniture.js';
import { frontWall, summaryOf, lightCard } from './plan.js';
import { illuminanceGrid, workBorder } from './calc.js';
import {
  emptyLayout, resizeRoom, addTrack, longestFit, surfaceSize, moveTrack, setTrackLength, setTrackType,
  roundLength, setLightDrop, addLight, moveLight, removeLight, defaultDrop, pointOf, lightHeightMm,
  moveTrackTo, turnTrack, dropLight, addLightAt, moveShape, runs, runOf, runLength, NOTICES, maxTrackLength, MIN_TRACK_MM, MAX_TRACK_MM, LENGTH_STEP_MM, DROP_TRACK_MM, metres, lightCct, lightBeam, beamChoices,
} from './m7/layout.js';
import { FAMILIES, variantByCode, TRACKS } from './m7/catalog.js';
import { isStand, soarByModel, SOAR_BASES, addStand, moveStand, standFacing } from './m7/soar.js';
import { CURVE_TYPES } from './m7/curves.js';
import { addShape, keepClear } from './m7/shapes.js';
import { check } from './m7/rules.js';
import { fixturesForCalc } from './m7/light.js';

const ALL_MOUNTS = [
  { type: 'M7A', label: 'Surface', word: 'Surface track' },
  { type: 'M7E', label: 'Recessed (E)', word: 'Recessed track' },
  { type: 'M7T', label: 'Recessed (T)', word: 'Recessed track' },
  { type: 'M7H', label: 'Hanging', word: 'Hanging track' },
];
// Only the track types the PIM sells (M7T, plastered in, is not in it).
export const MOUNTS = ALL_MOUNTS.filter((m) => !TRACKS.find((t) => t.type === m.type)?.hidden);
export const SURFACE_NAMES = {
  ceiling: 'Ceiling', 'wall-n': 'Back wall', 'wall-w': 'Left wall', 'wall-e': 'Right wall', 'wall-s': 'Front wall',
};
export const CEILINGS = [['plasterboard', 'Plasterboard'], ['concrete', 'Concrete'], ['timber', 'Timber']];
export const WALLS = [['plasterboard', 'Plasterboard'], ['masonry', 'Brick or concrete']];
export const DOES_NOT_FIT = 'This track does not fit here.';
export const SNAP_MM = 50;
export const CENTRE_SNAP_MM = 60;

const m = (mm) => Math.round(mm) / 1000;
const sizeM = (L) => ({ length: m(L.room.length), width: m(L.room.width), height: m(L.room.height) });

// Windows and doors from furniture.js, in wall coordinates (mm). Walls run as in layout.js pointOf:
// wall-n u = x, wall-e u = y, wall-s u = length - x, wall-w u = width - y.
export function openingsFor(roomKey, size) {
  const feats = wallFeatures(roomKey, size, furnitureFor(roomKey, size)).filter((f) => f.kind === 'window' || f.kind === 'door');
  const mm = (v) => Math.round(v * 1000);
  return feats.map((f) => {
    const flip = f.face === 's' ? size.length : f.face === 'w' ? size.width : null;
    const mid = flip == null ? f.along : flip - f.along;
    return { wall: f.face, u0: mm(mid - f.w / 2), u1: mm(mid + f.w / 2), v0: mm(f.h - f.hgt / 2), v1: mm(f.h + f.hgt / 2) };
  }).concat(unitsFor(roomKey, size, mm));
}
// Kitchen units on the back wall (bench, wall cupboards and rangehood, up to 1.3 m above the bench):
// a wall track must not run behind them.
function unitsFor(roomKey, size, mm) {
  return furnitureFor(roomKey, size).filter((p) => p.kind === 'counter' && p.y - p.d / 2 < 0.3)
    .flatMap((p) => [
      { wall: 'n', u0: mm(p.x - p.w / 2), u1: mm(p.x + p.w / 2), v0: 0, v1: mm(Math.min(size.height - 0.1, p.h + 1.3)), kind: 'units' },
      // The rangehood chimney, 0.3 m wide in the middle of the bench, up to the ceiling.
      { wall: 'n', u0: mm(p.x - 0.15), u1: mm(p.x + 0.15), v0: 0, v1: mm(size.height), kind: 'chimney' },
    ]);
}

const withOpenings = (L) => ({ ...L, room: { ...L.room, openings: openingsFor(L.room.key, sizeM(L)) } });

// A fresh room from its preset: no tracks, no lights (v6 has no starter downlights).
export function roomLayout(key) {
  const r = ROOMS[key] || ROOMS.living;
  return withOpenings(emptyLayout(ROOMS[key] ? key : 'living', r.size));
}

// Typed size (metres), clamped to the room limits. Tracks that no longer fit are shortened and slid
// in where they can (layout.js resizeRoom); one that cannot fit stays and rules.js flags it.
export function setRoomSize(L, size) {
  const s = clampSize({ ...sizeM(L), ...size });
  return withOpenings(resizeRoom(L, [s.length, s.width, s.height]));
}

// What to say after the room changed size: which tracks were shortened or moved to fit.
export function fittedNotice(before, after) {
  const was = new Map(before.tracks.map((t) => [t.id, t]));
  const changed = after.tracks.filter((t) => { const w = was.get(t.id); return w && (w.lengthMm !== t.lengthMm || w.u !== t.u || w.v !== t.v); });
  const shorter = changed.some((t) => t.lengthMm < was.get(t.id).lengthMm);
  // Tracks that only kept their place in a resized room need no word.
  if (!changed.length || (!shorter && before.room.length !== after.room.length) || (!shorter && before.room.width !== after.room.width)) return null;
  const what = changed.length === 1 ? 'A track was' : `${changed.length} tracks were`;
  return `${what} ${shorter ? 'shortened or moved' : 'moved'} to fit the room.`;
}

// Another room preset: its size and openings, the customer's tracks and lights kept.
export function pickRoom(L, key) {
  if (!ROOMS[key]) return L;
  const [length, width, height] = ROOMS[key].size;
  return setRoomSize({ ...L, room: { ...L.room, key } }, { length, width, height });
}

export function setRoomDetails(L, { ceiling, walls } = {}) {
  const room = { ...L.room };
  if (CEILINGS.some(([k]) => k === ceiling)) room.ceiling = ceiling;
  if (WALLS.some(([k]) => k === walls)) room.walls = walls;
  return { ...L, room };
}

export const mountOf = (type) => ALL_MOUNTS.find((x) => x.type === type) || MOUNTS[0];
const where = (surface) => (surface === 'ceiling' ? 'on the ceiling' : `on the ${SURFACE_NAMES[surface].toLowerCase()}`);
// "Surface track on the ceiling, 2 m"; "Surface track on the back wall, upright, 1 m"
export const trackName = (t) => (isStand(t) ? standName(t) : `${mountOf(t.type).word} ${where(t.surface)}${t.surface !== 'ceiling' && t.axis === 'v' ? ', upright' : ''}, ${metres(t.lengthMm)} m`);
// "Soar floor lamp, round base, 2.31 m"
export const standName = (t) => {
  const s = soarByModel(t.stand.model);
  return `Torchere floor lamp, ${SOAR_BASES[s.base].name.toLowerCase()}, ${(s.heightMm / 1000).toFixed(2)} m`;
};

// Joined pieces (a run) are one track to the user: one name, one number, one row in the list.
// runOf (layout.js): the ids of the run that `id` is in. isRun: joined to at least one other piece.
export { runOf, runLength };
export const isRun = (L, id) => runOf(L, id).length > 1;
// "Track 2": runs counted in layout order (by their first piece).
export const runNo = (L, id) => runs(L).findIndex((g) => g.includes(id)) + 1;
// A lone track: trackName. A run: "Surface track on the ceiling and right wall, 2.5 m" (every
// surface once, the total length).
export function runName(L, id) {
  const pieces = runOf(L, id).map((x) => L.tracks.find((t) => t.id === x));
  if (pieces.length < 2) return pieces[0] ? trackName(pieces[0]) : '';
  const types = new Set(pieces.map((t) => t.type));
  const words = new Set([...types].map((x) => mountOf(x).word));
  const word = words.size === 1 ? [...words][0] : 'Track';
  const names = [...new Set(pieces.map((t) => t.surface))].map((s) => (s === 'ceiling' ? 'ceiling' : SURFACE_NAMES[s].toLowerCase()));
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return `${word} on the ${list}, ${metres(runLength(L, id))} m`;
}
// Why this fitting cannot go on the run (null: it can): Hanging track goes on the ceiling only.
export const runMountWhyNot = (L, id, type) => {
  const run = runOf(L, id).map((x) => L.tracks.find((t) => t.id === x)).filter(Boolean);
  if (type === 'M7H' && run.some((t) => t.surface !== 'ceiling')) return NOTICES.hanging;
  if (!CURVE_TYPES.includes(type) && run.some((t) => t.links.some((k) => k.corner === 'curve'))) return CURVE_FITTING;
  return null;
};
// Curved track comes for M7A (on the surface) and M7E (recessed) only.
export const CURVE_FITTING = 'This track has a curve, and curves come for tracks on the surface or recessed only.';
// The fitting on every piece of the run (a lone track: just that one); refused (L) where it cannot go.
export const setRunMount = (L, id, type) => (MOUNTS.some((x) => x.type === type) && !runMountWhyNot(L, id, type)
  ? runOf(L, id).reduce((M, x) => setTrackType(M, x, type), L) : L);

// The axis a new track runs along (as layout.js addTrack picks it).
const axisFor = (L, surface) => {
  const size = surfaceSize(L, surface);
  return surface === 'ceiling' && size.v > size.u ? 'v' : 'u';
};

// Add a track, or say it does not fit and offer the longest 0.1 m length that does (0: none).
// New tracks are black (F09): it shows best on a white ceiling and is the catalogue's common pick.
export const DEFAULT_TRACK_FINISH = 'F09';
export function tryAddTrack(L, { surface = 'ceiling', type = 'M7A', lengthMm = 2000, finish = DEFAULT_TRACK_FINISH, designer = false } = {}) {
  const len = roundLength(lengthMm);
  const fit = longestFit(L, surface, axisFor(L, surface));
  if (len > fit) return { layout: L, id: null, fit, message: DOES_NOT_FIT };
  const r = addTrack(L, { surface, type, lengthMm: len, finish, designer });
  return { layout: r.layout, id: r.id, fit, message: null };
}

// A tap on a shape card: a ready-made shape (js/m7/shapes.js), 2 m, or shortened to the longest whole
// metre that fits. Straight goes on `surface`; L and rectangle on the ceiling; ceiling to wall meets
// `surface` when it is a wall, else the back wall. { layout, ids, notice, bad }.
export const NEW_TRACK_MM = 2000;
export function addReady(L, shape, { surface = 'ceiling', type = 'M7A', finish = DEFAULT_TRACK_FINISH } = {}) {
  const one = (mm) => {
    if (shape !== 'straight') return keepClear(addShape(L, shape, { surface, type, finish, lengthMm: mm }));
    const r = tryAddTrack(L, { surface, type, finish, lengthMm: mm, designer: true });
    return keepClear({ layout: r.layout, ids: r.id ? [r.id] : [], fitMm: r.fit });
  };
  const first = one(NEW_TRACK_MM);
  if (first.ids.length) return { layout: first.layout, ids: first.ids, notice: first.notice || null };
  // Shortened to fit: leave a comfortable gap at the ends (about 0.3 m from the walls), not the bare minimum.
  const roomy = Math.floor(((first.fitMm || 0) - 400) / LENGTH_STEP_MM) * LENGTH_STEP_MM;
  const fit = Math.min(roomy >= MIN_TRACK_MM ? roomy : first.fitMm || 0, NEW_TRACK_MM);
  if (fit >= MIN_TRACK_MM) {
    const r = one(fit);
    if (r.ids.length) return { layout: r.layout, ids: r.ids, notice: `Shortened to ${metres(fit)} m to fit.${r.notice ? ` ${r.notice}` : ''}` };
  }
  const where = shape === 'straight' ? 'Try another wall or a bigger room.' : 'Try a bigger room.';
  return { layout: L, ids: [], notice: `${DOES_NOT_FIT} ${where}`, bad: true };
}

// The typed position fields of a track: its start along the track, its centre line across, its length.
export function placeFields(L, id) {
  const t = L.tracks.find((x) => x.id === id);
  if (!t) return [];
  const ceiling = t.surface === 'ceiling';
  const label = {
    u: ceiling ? 'from the left wall' : 'from the left corner',
    v: ceiling ? 'from the back wall' : 'from the floor',
  };
  const across = t.axis === 'u' ? 'v' : 'u';
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  return [
    { key: 'along', label: `Start, ${label[t.axis]}`, mm: t[t.axis] },
    { key: 'across', label: !ceiling && across === 'v' ? 'Height from the floor' : cap(label[across]), mm: t[across] },
    { key: 'length', label: 'Length', mm: t.lengthMm },
  ];
}

export function setPlace(L, id, key, mm) {
  const t = L.tracks.find((x) => x.id === id);
  const n = Number(mm);
  if (!t || !Number.isFinite(n)) return L;
  if (key === 'length') return setTrackLength(L, id, n);
  const across = t.axis === 'u' ? 'v' : 'u';
  const axis = key === 'along' ? t.axis : key === 'across' ? across : null;
  if (!axis) return L;
  const u = axis === 'u' ? n : t.u, v = axis === 'v' ? n : t.v;
  if (isRun(L, id)) return moveShape(L, id, u - t.u, v - t.v);
  return moveTrack(L, id, u, v);
}

// Dragged to (u, v): snapped to 50 mm, and to the centre line of the surface when close to it.
export function snapMove(L, id, u, v) {
  const t = L.tracks.find((x) => x.id === id);
  if (!t) return L;
  if (isStand(t)) return moveStand(L, id, Math.round(u / 10) * 10, Math.round(v / 10) * 10);
  const size = surfaceSize(L, t.surface);
  const snap = (val, axis) => {
    const centre = axis === t.axis ? (size[axis] - t.lengthMm) / 2 : size[axis] / 2;
    if (Math.abs(val - centre) <= CENTRE_SNAP_MM) return Math.round(centre);
    return Math.round(val / SNAP_MM) * SNAP_MM;
  };
  const su = snap(u, 'u'), sv = snap(v, 'v');
  // A joined shape (L, rectangle, ceiling to wall) moves as a whole.
  if (isRun(L, id)) return moveShape(L, id, su - t.u, sv - t.v);
  return moveTrack(L, id, su, sv);
}

// Why a track cannot be longer: its surface ends there.
export const endStop = (surface, mm) => `${surface === 'ceiling' ? 'The ceiling' : 'This wall'} ends here. Longest that fits: ${metres(mm)} m.`;

// The length an end handle dragged to `along` asks for, and the longest that fits with the other end
// kept where it is (0: not even 0.3 m fits, as in an old link; then it is not held back).
function endLength(L, t, end, along) {
  const a0 = t[t.axis], a1 = a0 + t.lengthMm;
  const want = Math.min(MAX_TRACK_MM, Math.max(MIN_TRACK_MM, Math.round((end === 'end' ? along - a0 : a1 - along) / LENGTH_STEP_MM) * LENGTH_STEP_MM));
  const max = maxTrackLength(L, t.id, end === 'end' ? 'start' : 'end');
  return { want, max, len: max ? Math.min(want, max) : want };
}

// An end handle dragged to `along` (mm on the track's axis): 0.1 m steps, the other end stays. It
// stops where the wall or ceiling ends (wall clearance kept), like furniture against a wall.
export function dragEnd(L, id, end, along) {
  const t = L.tracks.find((x) => x.id === id);
  if (!t || !Number.isFinite(along)) return L;
  const { len } = endLength(L, t, end, along);
  const a1 = t[t.axis] + t.lengthMm;
  if (end === 'end') return setTrackLength(L, id, len);
  const start = a1 - len;
  // Whichever step always fits goes first. Growing: move the start, then lengthen (the longer piece
  // may not fit from the old start, e.g. a wall piece under the ceiling, and would be refused).
  // Shrinking: shorten, then move (the long piece moved first may not fit).
  const to = (M) => moveTrack(M, id, t.axis === 'u' ? start : t.u, t.axis === 'v' ? start : t.v);
  return len > t.lengthMm ? setTrackLength(to(L), id, len) : to(setTrackLength(L, id, len));
}

// What the hint line says while an end is dragged past where the surface ends (null: it is not).
export function dragEndStop(L, id, end, along) {
  const t = L.tracks.find((x) => x.id === id);
  if (!t || !Number.isFinite(along)) return null;
  const r = endLength(L, t, end, along);
  return r.max && r.want > r.max ? endStop(t.surface, r.max) : null;
}

// The length - / + buttons step by half a metre: `less` is null at the shortest (0.3 m), else at
// least 0.3 m; `more` is the next length up (the longest the track can be is checked by lengthLimit).
export function lengthSteps(t) {
  return { less: t.lengthMm <= MIN_TRACK_MM ? null : Math.max(MIN_TRACK_MM, t.lengthMm - 500), more: t.lengthMm + 500 };
}

// The length - / + buttons: the longest the track can be (it may slide to fit), and why + is off.
export function lengthLimit(L, id) {
  const t = L.tracks.find((x) => x.id === id);
  const max = t ? maxTrackLength(L, id) || t.lengthMm : 0;
  const full = Boolean(t) && t.lengthMm >= Math.min(max, MAX_TRACK_MM);
  return { max, full, why: !t ? '' : max >= MAX_TRACK_MM && full ? `${metres(MAX_TRACK_MM)} m is the longest track.` : full ? endStop(t.surface, max) : '' };
}

// Lights stay on the track; rules.js flags any that no longer fit it.
export const setMount = (L, id, type) => (MOUNTS.some((x) => x.type === type) ? setTrackType(L, id, type) : L);

export function setTrackFinish(L, id, finish) {
  const ok = (t) => TRACKS.find((s) => s.type === t.type)?.finishes.some((f) => f.code === finish);
  return { ...L, tracks: L.tracks.map((t) => (t.id === id && ok(t) ? { ...t, finish } : t)) };
}

export function setTrackDrop(L, id, mm) {
  const n = Math.round(Number(mm));
  if (!Number.isFinite(n)) return L;
  return { ...L, tracks: L.tracks.map((t) => (t.id === id && t.type === 'M7H' ? { ...t, dropMm: Math.max(0, Math.min(L.room.height, n)) } : t)) };
}

// "Hangs down" on a pendant row: the typed cm applies to every light on the row (clamped per light).
export function setRowDrop(L, ids, cm) {
  const n = Number(cm);
  if (cm === '' || !Number.isFinite(n)) return L;
  return ids.reduce((acc, id) => setLightDrop(acc, id, n * 10), L);
}

// The light card for an M7 layout: the v5 card's words, from the M7 lights (an estimate).
// Where each light's pool lands on the floor, and how much of its light reaches the floor: a light
// tilted towards a wall (or turned) puts its pool where it points and sends part of its light onto
// the wall, so less is counted for the room (an estimate).
function aimedFixtures(L, s) {
  return fixturesForCalc(L).map((f) => {
    const l = L.lights.find((x) => x.id === f.id);
    const d = l ? aimDir(L, l) : { x: 0, y: 0, z: -1 };
    const down = Math.max(0.05, -d.z), h = Math.max(0.3, f.z - (ROOMS[L.room.key]?.plane ?? 0));
    const x = Math.min(s.length, Math.max(0, f.x + (d.x / down) * h)), y = Math.min(s.width, Math.max(0, f.y + (d.y / down) * h));
    return { ...f, x, y, lm: f.lm * (0.35 + 0.65 * down) };
  });
}

// Share of the room's floor within reach of a pool of light (its pool plus 0.7 m around it). Lights
// bunched in one spot light a small part of the room however many there are.
function coverage(fixtures, s, plane = 0) {
  const step = 0.1, border = workBorder(s.length, s.width);
  let n = 0, hit = 0;
  const reach = fixtures.map((f) => {
    const r = Math.max(0.3, (f.z - plane) * Math.tan(((f.beam || 60) * Math.PI) / 360)) + 0.7;
    return { x: f.x, y: f.y, r2: r * r };
  });
  for (let x = border + step / 2; x < s.length - border; x += step) {
    for (let y = border + step / 2; y < s.width - border; y += step) {
      n++;
      if (reach.some((p) => (x - p.x) ** 2 + (y - p.y) ** 2 <= p.r2)) hit++;
    }
  }
  return n ? hit / n : 1;
}
// Under this share the light is called patchy, not bright, whatever the average says.
export const COVER_OK = 0.5;

export function lightSummary(L) {
  const room = ROOMS[L.room.key] || ROOMS.living;
  const s = sizeM(L);
  const fixtures = aimedFixtures(L, s);
  let l, cover = 1;
  if (!fixtures.length) l = { lux: 0, uniformity: 0, even: false, none: true };
  else {
    const g = illuminanceGrid({ ...s, plane: room.plane }, fixtures, 0, { border: workBorder(s.length, s.width) });
    const lux = Number.isFinite(g.avg) ? g.avg : 0, uniformity = Number.isFinite(g.uniformity) ? g.uniformity : 0;
    l = { lux, uniformity, even: uniformity >= 0.4, none: false };
    cover = coverage(fixtures, s, room.plane);
  }
  const sum = summaryOf(l, room);
  if (sum && !sum.none) {
    sum.cover = cover;
    // Enough light on average but most of the room far from any pool: patchy, never "too bright".
    if (!sum.dim && cover < COVER_OK) { sum.bright = false; sum.patchy = true; sum.ok = false; }
  }
  return sum;
}

export function lightCardFor(L) {
  const sum = lightSummary(L);
  const c = lightCard(sum, ROOMS[L.room.key] || ROOMS.living);
  if (c && sum?.patchy) {
    c.band = 'patchy';
    c.headline = 'Bright near the lights, dark elsewhere';
    c.advice = 'Spread the lights out along the track, or add a track where the room is dark.';
  }
  if (c && sum && !sum.none) c.cover = Math.round(sum.cover * 100);
  if (c) c.assumes = 'This estimate counts where each light is and where it points. How far a pendant hangs is not counted.';
  if (c && !L.lights.length) c.advice = L.tracks.length ? 'Pick lights for your track.' : 'Add a track, then pick lights for it.';
  return c;
}

// The colour temperature most lights in the room use (the 3D view's light colour); 3000 K with none.
function mostCct(L) {
  const n = new Map();
  for (const l of L.lights) if (Number.isFinite(l.cct)) n.set(l.cct, (n.get(l.cct) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 3000;
}

// What view3d.js draws: the room (metres), its furniture, and the M7 layout.
export function sceneInputs(L) {
  const key = ROOMS[L.room.key] ? L.room.key : 'living';
  const size = sizeM(L);
  return {
    room: size, roomType: key, cct: mostCct(L), finish: 'White', target: ROOMS[key].lux,
    down: [], heads: [], track: null, coveLmPerM: 0, coveRuns: [], front: frontWall(key),
    furniture: furnitureFor(key, size), decor: [], m7: L,
    m7Aim: Object.fromEntries(L.lights.map((l) => [l.id, aimDir(L, l)])),
    m7Markers: issueMarkers(L, check(L)),
  };
}

// ---- Lights on a track (Task 8) ---------------------------------------------------------------------

export const LIGHT_SNAP_MM = 50;
export const NO_TRACK_FITS = 'No track fits on this ceiling. Make the room bigger first.';
export const noCode = (name) => `${name} cannot be added yet: its order code is still to be confirmed by Archilight.`;

// Lights spread themselves: one more light on a track that already has lights re-spaces them all
// evenly (equal gaps, the ends included), unless a light on that track was moved by hand (then it
// takes the next free spot). "Space evenly" does the same on demand and forgets the hand moves.
export function spaceEvenly(L, trackId, newest = null) {
  const t = L.tracks.find((x) => x.id === trackId);
  // In order along the track; a light just added goes after the others.
  const on = L.lights.filter((l) => l.track === trackId)
    .sort((a, b) => (a.id === newest) - (b.id === newest) || a.offsetMm - b.offsetMm);
  if (!t || !on.length) return L;
  const widths = on.map((l) => variantByCode(l.code)?.variant.lengthMm ?? 0);
  const total = widths.reduce((a, b) => a + b, 0);
  if (total > t.lengthMm) return L;
  const gap = (t.lengthMm - total) / (on.length + 1);
  const at = new Map();
  let x = gap;
  on.forEach((l, i) => { at.set(l.id, Math.round((x + widths[i] / 2) * 10) / 10); x += widths[i] + gap; });
  return { ...L,
    tracks: L.tracks.map((x2) => (x2.id === trackId && x2.byHand ? { ...x2, byHand: false } : x2)),
    lights: L.lights.map((l) => (at.has(l.id) ? { ...l, offsetMm: at.get(l.id) } : l)) };
}
const spread = (L, trackId, newest) => (L.tracks.find((t) => t.id === trackId)?.byHand
  || !L.lights.some((l) => l.track === trackId) ? L : spaceEvenly(L, trackId, newest)); // one light: the middle
const byHand = (L, trackId) => ({ ...L, tracks: L.tracks.map((t) => (t.id === trackId && !t.byHand ? { ...t, byHand: true } : t)) });

// On a joined track (an L, a square, a U): the piece with the most room per light, so new lights go
// round the whole shape instead of piling onto its first side. Pieces placed by hand are skipped
// while another has room; a floor lamp keeps its own pole.
function roomiestPiece(L, id) {
  const pieces = runOf(L, id).map((x) => L.tracks.find((t) => t.id === x)).filter((t) => t && !isStand(t));
  if (pieces.length < 2) return id;
  const free = pieces.filter((t) => !t.byHand);
  const pool = free.length ? free : pieces;
  const per = (t) => (L.lights.filter((l) => l.track === t.id).length + 1) / t.lengthMm;
  return pool.reduce((best, t) => (per(t) < per(best) - 1e-9 ? t : best), pool[0]).id;
}

// A picked light: onto `trackId` if it is a track in the room, else onto a new 2 m surface track
// on the ceiling (or the longest that fits), said in the message. A model with no order code adds
// nothing, and no track is made for it.
export function placeLight(L, trackId, code, name = 'This light', finish = null) {
  const found = variantByCode(code);
  if (!found) return { layout: L, id: null, message: noCode(name) };
  let layout = L, id = L.tracks.some((t) => t.id === trackId) ? trackId : null, made = false;
  if (!id) {
    let r = tryAddTrack(L, { surface: 'ceiling', type: 'M7A', lengthMm: 2000 });
    if (!r.id && r.fit) r = tryAddTrack(L, { surface: 'ceiling', type: 'M7A', lengthMm: r.fit });
    if (!r.id) return { layout: L, id: null, message: NO_TRACK_FITS };
    ({ layout, id } = r);
    made = true;
  }
  if (!made) id = roomiestPiece(layout, id);
  const own = finish && found.variant.finishes.some((f) => f.code === finish) ? finish : finishLike(layout.tracks.find((x) => x.id === id), found.variant);
  const r = addLight(layout, id, code, own);
  const t = r.layout.tracks.find((x) => x.id === id);
  const fits = found.family.compat.includes(t.type);
  const message = made ? `${name} added on a new ${metres(t.lengthMm)} m track on the ceiling.`
    : fits ? `${name} added to the ${trackName(t).toLowerCase()}.`
      : `${name} added, but it does not fit this track. See the warning.`;
  return { layout: r.id ? spread(r.layout, id, r.id) : r.layout, id: r.id, track: id, made, message };
}

// The light's finish that matches its track (White or Black, plain or matte), if the light has one.
const TRACK_LOOK = { F04: ['White', 'Matte White'], F09: ['Black', 'Matte Black'], F01: ['White', 'Matte White'], F02: ['Black', 'Matte Black'] };
export function finishLike(track, variant) {
  const names = TRACK_LOOK[track?.finish] || [];
  return variant.finishes.find((f) => names.includes(f.name))?.code;
}

// − / + on a light row: the last one goes, or one more of the same kind (finish, aim, drop) goes on
// that track in the next free spot.
export function stepLights(L, row, delta) {
  if (!row?.ids.length) return { layout: L, id: null };
  const lastId = row.ids[row.ids.length - 1];
  if (delta < 0) return { layout: removeLight(L, lastId), id: null };
  const last = L.lights.find((l) => l.id === lastId);
  const r = addLight(L, row.track, row.orderCode, row.finishCode);
  if (!r.id) return r;
  const copy = { aim: last.aim, tiltDeg: last.tiltDeg, cct: last.cct, beamDeg: last.beamDeg, ...(Number.isFinite(last.panDeg) ? { panDeg: last.panDeg } : {}), ...(Number.isFinite(last.dropMm) ? { dropMm: last.dropMm } : {}) };
  return { layout: spread({ ...r.layout, lights: r.layout.lights.map((l) => (l.id === r.id ? { ...l, ...copy } : l)) }, row.track, r.id), id: r.id };
}

// A light dragged to `offsetMm` along its track: 50 mm steps, then the nearest free spot
// (layout.js moveLight: past an end it stays at the last free spot; with none it stays and the
// overlap shows).
export function dragLight(L, id, offsetMm) {
  if (!Number.isFinite(offsetMm)) return L;
  const before = lightOf(L, id);
  const out = moveLight(L, id, Math.round(offsetMm / LIGHT_SNAP_MM) * LIGHT_SNAP_MM);
  return before && lightOf(out, id)?.offsetMm !== before.offsetMm ? byHand(out, before.track) : out;
}

const lightOf = (L, id) => L.lights.find((l) => l.id === id);

// Aim (adjustable lights only): straight down; tilted towards the nearer wall by tiltDeg; or the
// customer's own angle ('free'): tilted by tiltDeg and turned to panDeg on the plan (0 = towards the
// back wall, clockwise seen from above, 15° steps).
export const AIMS = [['down', 'Straight down'], ['wall', 'Towards the wall'], ['free', 'Your angle']];
export const DEFAULT_TILT = 30;
export const isAdjustable = (light) => Boolean(light && variantByCode(light.code)?.family.adjustable);
const normPan = (p) => ((Math.round(p / 15) * 15) % 360 + 360) % 360;
export function setAim(L, id, aim, tiltDeg, panDeg) {
  const l = lightOf(L, id);
  if (!isAdjustable(l) || !AIMS.some(([k]) => k === aim)) return L;
  const t = Number(tiltDeg);
  const tilt = aim === 'down' ? 0
    : Math.min(90, Math.max(5, Math.round((Number.isFinite(t) && t > 0 ? t : (l.tiltDeg || DEFAULT_TILT)) / 5) * 5));
  // Your angle starts where the light points now (towards the wall), so nothing jumps.
  const now = aimDir(L, { ...l, aim: l.aim === 'down' ? 'wall' : l.aim, tiltDeg: tilt });
  const pan = aim !== 'free' ? l.panDeg : normPan(Number.isFinite(Number(panDeg)) && panDeg !== undefined ? Number(panDeg) : Number.isFinite(l.panDeg) && l.aim === 'free' ? l.panDeg : (Math.atan2(now.x, -now.y) * 180) / Math.PI);
  return { ...L, lights: L.lights.map((x) => (x.id === id ? { ...x, aim, tiltDeg: tilt, ...(Number.isFinite(pan) ? { panDeg: pan } : {}) } : x)) };
}

// Another model of the same family (only models with an order code): finish kept when it has it,
// a pendant's drop kept within the new cable. The light keeps its centre: if the new model is longer
// and now overlaps a neighbour or runs past an end, the warning says so (never moved silently).
// Swap with similar: another series on the same spot (first model with an order code), the colour kept
// when the new one has it (else its own first), aim kept for a head that tilts. Same track, same place.
export function swapLight(L, id, familyId) {
  const l = lightOf(L, id);
  const fam = FAMILIES.find((f) => f.id === familyId);
  const v = fam?.variants.find((x) => x.code);
  if (!l || !v || fam.id === l.family) return L;
  const light = { id: l.id, track: l.track, offsetMm: l.offsetMm, family: fam.id, code: v.code,
    finish: v.finishes.some((f) => f.code === l.finish) ? l.finish : finishLike(L.tracks.find((x) => x.id === l.track), v) ?? v.finishes[0].code,
    aim: fam.adjustable ? l.aim : 'down', tiltDeg: fam.adjustable ? l.tiltDeg : 0, ...(fam.adjustable && Number.isFinite(l.panDeg) ? { panDeg: l.panDeg } : {}), cct: lightCct(l, v), beamDeg: lightBeam(null, v) };
  if (fam.type === 'pendant' && Number.isFinite(v.dropMm)) light.dropMm = defaultDrop(L, L.tracks.find((x) => x.id === l.track), v);
  return { ...L, lights: L.lights.map((x) => (x.id === id ? light : x)) };
}

export function setLightModel(L, id, code) {
  const l = lightOf(L, id);
  const now = l && variantByCode(l.code), next = variantByCode(code);
  if (!now || !next || next.family.id !== now.family.id || code === l.code) return L;
  const v = next.variant;
  const light = { ...l, code: v.code, finish: v.finishes.some((f) => f.code === l.finish) ? l.finish : v.finishes[0].code,
    cct: lightCct(l, v), beamDeg: lightBeam(null, v) };
  delete light.dropMm;
  let out = { ...L, lights: L.lights.map((x) => (x.id === id ? light : x)) };
  if (next.family.type === 'pendant' && Number.isFinite(v.dropMm)) {
    const t = L.tracks.find((x) => x.id === l.track);
    out = { ...out, lights: out.lights.map((x) => (x.id === id ? { ...x, dropMm: defaultDrop(out, t, v) } : x)) };
    if (Number.isFinite(l.dropMm)) out = setLightDrop(out, id, l.dropMm);
  }
  return out;
}

// Colour temperature or beam of one light, or (`all`) of every light that offers it.
export function setLightCct(L, id, cct, all = false) {
  return { ...L, lights: L.lights.map((x) => {
    const v = variantByCode(x.code)?.variant;
    return (all || x.id === id) && v?.cct?.includes(cct) ? { ...x, cct } : x;
  }) };
}
export function setLightBeam(L, id, beamDeg) {
  return { ...L, lights: L.lights.map((x) => (x.id === id && beamChoices(variantByCode(x.code)?.variant).includes(beamDeg) ? { ...x, beamDeg } : x)) };
}

export function setLightFinish(L, id, finish) {
  const l = lightOf(L, id);
  const found = l && variantByCode(l.code);
  if (!found?.variant.finishes.some((f) => f.code === finish)) return L;
  return { ...L, lights: L.lights.map((x) => (x.id === id ? { ...x, finish } : x)) };
}

// Room point (mm) of a light where it meets its track.
export function lightPoint(L, light) {
  const t = L.tracks.find((x) => x.id === light.track);
  if (!t) return null;
  const a = pointOf(L, t, 'start'), b = pointOf(L, t, 'end'), f = light.offsetMm / t.lengthMm;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f };
}

// Into the room from each surface (room axes: x along the length, y across, z up).
const INWARD = {
  ceiling: { x: 0, y: 0, z: -1 }, 'wall-n': { x: 0, y: 1, z: 0 }, 'wall-s': { x: 0, y: -1, z: 0 },
  'wall-w': { x: 1, y: 0, z: 0 }, 'wall-e': { x: -1, y: 0, z: 0 },
};

// Which way a light shines (unit vector, room axes). Ceiling: down, or tilted towards the nearer
// wall across the track. Wall: down and out into the room.
export function aimDir(L, light) {
  const t = L.tracks.find((x) => x.id === light.track);
  if (!t) return { x: 0, y: 0, z: -1 };
  if (t.surface !== 'ceiling') {
    const n = isStand(t) ? { ...standFacing(L, t), z: 0 } : INWARD[t.surface], k = Math.SQRT1_2;
    return { x: n.x * k, y: n.y * k, z: -k };
  }
  if (!isAdjustable(light) || !['wall', 'free'].includes(light.aim) || !light.tiltDeg) return { x: 0, y: 0, z: -1 };
  const a = (light.tiltDeg * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
  if (light.aim === 'free') {
    const p = ((light.panDeg || 0) * Math.PI) / 180;
    return { x: Math.sin(p) * s, y: -Math.cos(p) * s, z: -c };
  }
  const p = lightPoint(L, light);
  // Across a track along the room length (axis u) is y; across one along the width is x.
  if (t.axis === 'u') return { x: 0, y: p.y < L.room.width / 2 ? -s : s, z: -c };
  return { x: p.x < L.room.length / 2 ? -s : s, y: 0, z: -c };
}

// ---- Drag, turn and copy (phase 5) ------------------------------------------------------------------

const surfaceWord = (s) => (s === 'ceiling' ? 'the ceiling' : `the ${SURFACE_NAMES[s].toLowerCase()}`);
const snap50 = (n) => Math.round(n / SNAP_MM) * SNAP_MM;

// A track dragged with its centre to (u, v) on another surface (layout.js moveTrackTo, 50 mm steps).
// `ok` false: it cannot go there (layout unchanged), `notice` says why.
export function dragTrackTo(L, id, surface, u, v) {
  const r = moveTrackTo(L, id, surface, snap50(u), snap50(v));
  return { layout: r.layout, ok: r.layout !== L, notice: r.notice };
}

export const turn = (L, id) => turnTrack(L, id);

// One more like it: a light of the same kind on the same track (next free spot); a track the same,
// beside it on its surface with copies of its lights.
export function copyItem(L, ref) {
  if (ref?.type === 'light') {
    const l = lightOf(L, ref.id);
    if (!l) return { layout: L, id: null };
    const r = addLight(L, l.track, l.code, l.finish);
    const copy = { aim: l.aim, tiltDeg: l.tiltDeg, cct: l.cct, beamDeg: l.beamDeg, ...(Number.isFinite(l.panDeg) ? { panDeg: l.panDeg } : {}), ...(Number.isFinite(l.dropMm) ? { dropMm: l.dropMm } : {}) };
    if (!r.id) return r;
    return { layout: spread({ ...r.layout, lights: r.layout.lights.map((x) => (x.id === r.id ? { ...x, ...copy } : x)) }, l.track, r.id), id: r.id };
  }
  const t = L.tracks.find((x) => x.id === ref?.id);
  if (!t) return { layout: L, id: null };
  if (isStand(t)) {   // a floor lamp: another beside it (60 cm along), its heads too
    const room = t.u + 600 <= L.room.length - 250;
    const made = addStand(L, t.stand.model, { x: t.u + (room ? 600 : -600), y: t.stand.y }, t.finish);
    let out = made.layout;
    for (const l of L.lights.filter((x) => x.track === t.id)) {
      const nid = `l${1 + out.lights.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0)}`;
      out = { ...out, lights: [...out.lights, { ...l, id: nid, track: made.id }] };
    }
    return { layout: out, id: made.id };
  }
  const size = surfaceSize(L, t.surface);
  const side = t.axis === 'u' ? 'v' : 'u';
  const step = t.surface !== 'ceiling' && side === 'v' ? -400 : 400; // on a wall, below it
  const room = (n) => n >= 100 && n <= size[side] - 100;
  const at = room(t[side] + step) ? t[side] + step : t[side] - step;
  const made = addTrack(L, { surface: t.surface, type: t.type, lengthMm: t.lengthMm, finish: t.finish });
  const id = made.id;
  let out = { ...made.layout, tracks: made.layout.tracks.map((x) => (x.id === id ? { ...t, id, links: [], [side]: Math.round(at) } : x)) };
  for (const l of L.lights.filter((x) => x.track === t.id)) {
    const nid = `l${1 + out.lights.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0)}`;
    out = { ...out, lights: [...out.lights, { ...l, id: nid, track: id }] };
  }
  return { layout: out, id };
}

// A light card dragged over the room. `target`: { kind: 'track', id, offset } or
// { kind: 'surface', surface, u, v } (mm). Returns what a drop would do: { ok, layout, trackId,
// lightId, notice, message }. Nothing changes when it is not ok. `finish`: the light's own (a row
// dragged in), else it matches the track.
export function dropCard(L, target, code, name = 'This light', finish = null) {
  const found = variantByCode(code);
  if (!found) return { ok: false, layout: L, notice: noCode(name) };
  if (target?.kind === 'track') {
    const t = L.tracks.find((x) => x.id === target.id);
    const own = found.variant.finishes.some((f) => f.code === finish) ? finish : finishLike(t, found.variant);
    const r = addLightAt(L, target.id, code, own, target.offset);
    if (!r.id) return { ok: false, layout: L, notice: r.notice };
    // Put down at a chosen spot: that is a hand placement, so later lights keep the spots.
    return { ok: true, layout: byHand(r.layout, t.id), trackId: t.id, lightId: r.id, notice: null, message: `${name} added to the ${trackName(t).toLowerCase()}.` };
  }
  if (target?.kind === 'surface') {
    const r = dropLight(L, target.surface, snap50(target.u), snap50(target.v), code, finish);
    if (!r.lightId) return { ok: false, layout: L, notice: r.notice };
    return { ok: true, layout: r.layout, trackId: r.trackId, lightId: r.lightId, notice: r.notice, message: `${name} added on ${surfaceWord(target.surface)}.` };
  }
  return { ok: false, layout: L, notice: null };
}

// A track card dropped in the room: a straight track goes on the ceiling or the wall under the
// pointer, centred there; a joined shape (L, rectangle, ceiling to wall) starts on the ceiling,
// centred under the pointer. Refused on a track or (for a shape) on a wall.
export function dropTrack(L, target, shape = 'straight', opts = {}) {
  if (target?.kind !== 'surface') return { ok: false, layout: L, notice: target ? 'Drop it on the ceiling or a wall, beside the track.' : null };
  const straight = shape === 'straight';
  if (!straight && target.surface !== 'ceiling') return { ok: false, layout: L, notice: 'This shape starts on the ceiling. Drop it there.' };
  const r = addReady(L, shape, { ...opts, surface: target.surface });
  if (!r.ids.length) return { ok: false, layout: L, notice: r.notice };
  const id = r.ids[0];
  const t = r.layout.tracks.find((x) => x.id === id);
  // A joined shape: the middle of the whole shape under the pointer.
  const group = straight ? [t] : r.layout.tracks.filter((x) => r.ids.includes(x.id) && x.surface === 'ceiling');
  const span = (k) => {
    const lo = Math.min(...group.map((x) => x[k])), hi = Math.max(...group.map((x) => x[k] + (x.axis === k ? x.lengthMm : 0)));
    return (lo + hi) / 2;
  };
  const c = { u: t.u + (t.axis === 'u' ? t.lengthMm / 2 : 0), v: t.v + (t.axis === 'v' ? t.lengthMm / 2 : 0) };
  const du = snap50(target.u) - (straight ? c.u : span('u')), dv = snap50(target.v) - (straight ? c.v : span('v'));
  const moved = moveTrackTo(r.layout, id, t.surface, c.u + du, c.v + dv);
  return { ok: true, layout: moved.layout, trackId: id, ids: r.ids, notice: r.notice };
}

// Where a ghost goes (room mm): a whole track (a to b), or one spot (a = b) for a light on a track.
// A refused drop still shows where it would have gone: a bar of `lengthMm` centred on the pointer.
export function ghostOf(L, { surface, u, v, lengthMm = DROP_TRACK_MM, axis = 'u', ok }) {
  const half = lengthMm / 2;
  const fake = { surface, axis, lengthMm, u: axis === 'u' ? u - half : u, v: axis === 'v' ? v - half : v, dropMm: 0 };
  return { surface, a: pointOf(L, fake, 'start'), b: pointOf(L, fake, 'end'), ok };
}

export function ghostOfTrack(L, id, ok = true) {
  const t = L.tracks.find((x) => x.id === id);
  return t && !isStand(t) ? { surface: t.surface, a: pointOf(L, t, 'start'), b: pointOf(L, t, 'end'), ok } : null;
}

export function ghostOfSpot(L, trackId, offset, ok) {
  const t = L.tracks.find((x) => x.id === trackId);
  if (!t) return null;
  const p = lightPoint(L, { track: trackId, offsetMm: Math.max(0, Math.min(t.lengthMm, offset)) });
  return { surface: t.surface, a: p, b: p, ok };
}

// ---- Warnings in 3D (Task 9) --------------------------------------------------------------------------

export const markerKey = (i) => [i.id, i.where.track || '', i.where.light || '', i.where.other || ''].join(':');
const MARKER_OUT_MM = 120;

// One marker per check() issue, by the light or the middle of the track, a little into the room.
export function issueMarkers(L, issues) {
  return issues.flatMap((i) => {
    const t = L.tracks.find((x) => x.id === i.where.track);
    if (!t) return [];
    const n = isStand(t) ? { ...standFacing(L, t), z: 0 } : INWARD[t.surface];
    const light = i.where.light && lightOf(L, i.where.light);
    let at, out = MARKER_OUT_MM;
    if (light) {
      at = lightPoint(L, light);
      out += lightHeightMm(light);
    } else {
      const a = pointOf(L, t, 'start'), b = pointOf(L, t, 'end');
      at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
    }
    return [{ key: markerKey(i), severity: i.severity, x: at.x + n.x * out, y: at.y + n.y * out, z: at.z + n.z * out }];
  });
}
