// Soar floor lamp (printed pages 203-212): a pole on a base with an M7 track (type M7O) up its front,
// mains power supply built in. In a layout it is a track like any other ({ type: 'M7O', surface: 'stand' })
// so heads go on it, move along it and show in the list the same way; its place on the floor is
// (u = x, stand.y), its track runs up from v (height from the floor, mm).
// Sold by Archilight as the Torchere (PIM SKUs in pim.js). Catalogue gaps (to be confirmed by KC): the track's length on the pole; which heads fit
// (taken as every track head that is not a pendant); the third base's size.

import { pimSku } from './pim.js';

export const SOAR = [
  { model: 'SR0001', base: 'round', heightMm: 1810 },
  { model: 'SR0101', base: 'round', heightMm: 2310 },
  { model: 'SR1001', base: 'plate', heightMm: 1810 },
  { model: 'SR1101', base: 'plate', heightMm: 2310 },
  { model: 'SR2001', base: 'square', heightMm: 1810 },
  { model: 'SR2101', base: 'square', heightMm: 2310 },
].map(s => ({ ...s, sku: pimSku(s.model) })).filter(s => s.sku);
// Base footprints (mm, across x and along y as placed) and the column standing on it.
export const SOAR_BASES = {
  round: { name: 'Round base', line: 'Round 32 cm base with a short column.', w: 320, d: 320, column: { w: 80, d: 80, h: 300, round: true } },
  plate: { name: 'Slim base', line: 'Slim 24 × 34 cm plate with a box column.', w: 240, d: 340, column: { w: 60, d: 90, h: 330 } },
  square: { name: 'Square base', line: 'Square 32 cm plate with a box column (size estimated).', w: 320, d: 320, column: { w: 60, d: 90, h: 330 } },
};
export const SOAR_FINISHES = [{ code: 'F01', name: 'Matte White' }, { code: 'F02', name: 'Matte Black' }];
export const SOAR_HEIGHTS = [1810, 2310];
export const soarByModel = model => SOAR.find(s => s.model === model) ?? null;
export const soarOf = (base, heightMm) => SOAR.find(s => s.base === base && s.heightMm === heightMm) ?? null;
export const isStand = t => t?.type === 'M7O';

// The track up the pole: from just above the column to 10 mm under the top (assumed).
export const standTrackMm = heightMm => Math.floor((heightMm - 410) / 100) * 100;
export const standTrackFrom = heightMm => heightMm - 10 - standTrackMm(heightMm);

// Heads that go on its track: every track head that is not a pendant (assumed; KC to confirm).
export const fitsStand = family => family.type !== 'pendant' && family.compat.includes('M7A');

// Where the heads face: from the lamp toward the middle of the room (unit, room x / y).
export function standFacing(L, t) {
  const dx = L.room.length / 2 - t.u, dy = L.room.width / 2 - t.stand.y;
  const n = Math.hypot(dx, dy);
  return n < 1 ? { x: 0, y: 1 } : { x: dx / n, y: dy / n };
}

const clampTo = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
// A place on the floor that keeps the whole base in the room (5 cm from the walls).
export function standPlace(L, model, x, y) {
  const b = SOAR_BASES[soarByModel(model)?.base ?? 'round'];
  const m = Math.max(b.w, b.d) / 2 + 50;
  return { x: Math.round(clampTo(x, m, L.room.length - m)), y: Math.round(clampTo(y, m, L.room.width - m)) };
}

const nextTrackId = L => `t${1 + L.tracks.reduce((m, t) => Math.max(m, Number(String(t.id).slice(1)) || 0), 0)}`;

// A Soar lamp on the floor (default: the back left corner, clear of most furniture). Black unless asked.
export function addStand(L, model = 'SR0101', at = null, finish = 'F02') {
  const s = soarByModel(model);
  if (!s) return { layout: L, id: null };
  const p = standPlace(L, model, at?.x ?? 0, at?.y ?? 0);
  const id = nextTrackId(L);
  const track = { id, surface: 'stand', type: 'M7O', finish: SOAR_FINISHES.some(f => f.code === finish) ? finish : 'F02',
    u: p.x, v: standTrackFrom(s.heightMm), axis: 'v', lengthMm: standTrackMm(s.heightMm), dropMm: 0, links: [],
    stand: { model, y: p.y } };
  return { layout: { ...L, tracks: [...L.tracks, track] }, id };
}

export function moveStand(L, id, x, y) {
  return { ...L, tracks: L.tracks.map(t => {
    if (t.id !== id || !isStand(t)) return t;
    const p = standPlace(L, t.stand.model, x, y);
    return { ...t, u: p.x, stand: { ...t.stand, y: p.y } };
  }) };
}

// Another base or height. Heads keep their height from the floor where they still fit on the track.
export function setStandModel(L, id, model) {
  const s = soarByModel(model), t = L.tracks.find(x => x.id === id);
  if (!s || !isStand(t)) return L;
  const v = standTrackFrom(s.heightMm), len = standTrackMm(s.heightMm);
  const p = standPlace(L, model, t.u, t.stand.y);
  return {
    ...L,
    tracks: L.tracks.map(x => (x.id === id ? { ...x, u: p.x, v, lengthMm: len, stand: { model, y: p.y } } : x)),
    lights: L.lights.map(l => (l.track === id ? { ...l, offsetMm: clampTo(l.offsetMm + t.v - v, 60, len - 60) } : l)),
  };
}
