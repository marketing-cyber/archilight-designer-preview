// A lighting designer's scheme from a short brief: the room, what happens in it, the mood.
// Builds the four layers designers use — ambient, task, accent, decorative — with the usual
// placement rules, and tags every light with its layer (`role`) and why it is there (`why`).
// Pure — no DOM.
import { ROOMS, MOODS } from './rooms.js';
import { autoPlan, productByHandle, generalBeam, beamsFor, isDownlight, usable, chooseDownlight, trackSpan, trackMaxRun, shiftRows, keepsEven } from './plan.js';
import { NARROW_ROOM } from './calc.js';
import { furnitureFor, wallFeatures } from './furniture.js';
import { decorById, normalize, WALL_FACES } from './decor.js';

export const ROLES = ['ambient', 'task', 'accent', 'decor'];
export const ROLE_INFO = {
  ambient: { label: 'Ambient', blurb: 'Even background light for the whole room.' },
  task: { label: 'Task', blurb: 'Brighter light where you cook, read or eat.' },
  accent: { label: 'Accent', blurb: 'Light on walls and art, so the room has depth.' },
  decor: { label: 'Decorative', blurb: 'Lights you see, at eye level: the character of the room.' },
};

// What happens in the room. `rooms` lists where each use is offered.
export const USES = {
  relax: { label: 'Relax & TV', rooms: ['living', 'bedroom'] },
  reading: { label: 'Reading', rooms: ['living', 'bedroom'] },
  cooking: { label: 'Cooking', rooms: ['kitchen'] },
  dining: { label: 'Dining', rooms: ['dining', 'kitchen', 'hospitality'] },
  working: { label: 'Working', rooms: ['office'] },
  art: { label: 'Art & display', rooms: ['living', 'dining', 'bedroom', 'office', 'retail', 'hospitality', 'corridor'] },
  entertaining: { label: 'Entertaining', rooms: ['living', 'dining', 'kitchen', 'hospitality'] },
};
export const DEFAULT_USES = {
  living: ['relax', 'reading', 'art'], kitchen: ['cooking', 'dining'], bedroom: ['relax', 'reading'],
  dining: ['dining', 'art'], office: ['working'], retail: ['art'], hospitality: ['dining', 'entertaining'], corridor: ['art'],
};
export const usesFor = (room) => Object.keys(USES).filter((k) => USES[k].rooms.includes(room));
export const validUses = (room, uses) => (Array.isArray(uses) ? uses.filter((u) => USES[u]?.rooms.includes(room)) : DEFAULT_USES[room]);

// Lighting scenes: how bright each layer is (0–1).
export const SCENES = {
  everyday: { label: 'Everyday', levels: { ambient: 1, task: 1, accent: 0.6, decor: 0.7 } },
  evening: { label: 'Evening', levels: { ambient: 0.3, task: 0.2, accent: 0.7, decor: 1 } },
  dinner: { label: 'Dinner', levels: { ambient: 0.2, task: 0.9, accent: 0.5, decor: 0.8 } },
  movie: { label: 'Movie', levels: { ambient: 0, task: 0, accent: 0.25, decor: 0.35 } },
  off: { label: 'Off', levels: { ambient: 0, task: 0, accent: 0, decor: 0 } },
};
export function scenesFor(uses) {
  return ['everyday', 'evening', ...(uses.some((u) => u === 'dining' || u === 'entertaining') ? ['dinner'] : []),
    ...(uses.includes('relax') ? ['movie'] : []), 'off'];
}

const r2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Keep general downlights off the space above seated or lying heads (glare), and off the bench
// run when task lights cover it. Rows stay straight: when a row has a light inside a zone, the
// grid's rows are re-spaced evenly from the zone's room-side edge to the last row. If that would
// squeeze the rows (or the zone reaches the far wall), or leave the light patchy (U0 < 0.4, see
// keepsEven; `light` = { handle, beam } of these downlights), the grid is left as it was.
function avoidZones(points, furniture, s, counterFront, keep = false, light = null) {
  const size = s.size;
  const zones = [];
  for (const f of furniture) {
    if (f.kind === 'sofa') zones.push({ x0: f.x - f.w / 2, x1: f.x + f.w / 2, y0: 0, y1: f.y + f.d / 2 + 0.15 });
    if (f.kind === 'bed') zones.push({ x0: f.x - f.w / 2, x1: f.x + f.w / 2, y0: 0, y1: f.y - f.d / 2 + 0.75 });
  }
  let minY = counterFront != null ? counterFront + 0.5 : 0;
  for (const z of zones) {
    if (points.some((p) => p.x > z.x0 && p.x < z.x1 && p.y > z.y0 && p.y < z.y1)) minY = Math.max(minY, z.y1 + 0.2);
  }
  let shifted = shiftRows(points, minY, size);
  if (light && shifted !== points) {
    const lights = (pts) => pts.map((p) => ({ ...light, x: p.x, y: p.y }));
    if (!keepsEven(s, lights(points), lights(shifted))) shifted = points;
  }
  const moved = shifted.map((p) => ({ x: r2(clamp(p.x, 0.2, size.length - 0.2)), y: r2(clamp(p.y, 0.2, size.width - 0.2)) }));
  // `keep`: the customer asked for this many, so a light pushed onto another is nudged aside, never dropped.
  return keep ? spreadApart(moved, size) : moved;
}

function spreadApart(points, size) {
  const out = [];
  for (const p of points) {
    let q = p;
    for (let k = 1; k <= 8 && out.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < 0.4); k++) {
      const dx = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.45;
      q = { x: r2(clamp(p.x + dx, 0.2, size.length - 0.2)), y: p.y };
    }
    out.push(q);
  }
  return out;
}

// Even grid of exactly n points: columns follow the room's shape, the last row holds the remainder.
// A room narrower than NARROW_ROOM gets one centred row.
export function evenGrid(n, L, W) {
  const narrow = Math.min(L, W) < NARROW_ROOM;
  if (narrow && W <= L) return Array.from({ length: n }, (_, i) => ({ x: ((i + 0.5) * L) / n, y: W / 2 }));
  if (narrow) return Array.from({ length: n }, (_, i) => ({ x: L / 2, y: ((i + 0.5) * W) / n }));
  const cols = Math.min(n, Math.max(1, Math.round(Math.sqrt((n * L) / W))));
  const rows = Math.ceil(n / cols);
  const pts = [];
  for (let j = 0; j < rows; j++) {
    const inRow = j === rows - 1 ? n - cols * (rows - 1) : cols;
    for (let i = 0; i < inRow; i++) pts.push({ x: ((i + 0.5) * L) / inRow, y: ((j + 0.5) * W) / rows });
  }
  return pts;
}

// New counts for groups [[key, n], …] that add up to `total`: more go to the biggest group,
// fewer come off every group in proportion (largest remainder; a group can reach 0).
export function shareCounts(groups, total) {
  const sorted = [...groups].sort((a, b) => b[1] - a[1]);
  const now = sorted.reduce((sum, [, n]) => sum + n, 0);
  if (!sorted.length) return [];
  if (total >= now) return sorted.map(([k, n], i) => [k, i === 0 ? n + total - now : n]);
  const exact = sorted.map(([k, n]) => [k, (n * total) / now]);
  const out = exact.map(([k, v]) => [k, Math.floor(v)]);
  let left = total - out.reduce((sum, [, n]) => sum + n, 0);
  const order = exact.map(([, v], i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) { if (left <= 0) break; out[i][1]++; left--; }
  return out;
}

export const COUNT_LIMITS = [1, 24];
export const fixtureKey = (f) => `${roleOf(f)}|${f.layer}|${f.handle}|${f.beam}`;

// Exactly n lights in the group `key` (role|layer|handle|beam), re-laid out the way the scheme
// places that group; every other light stays as it was.
// `limit: false` keeps a count above the − / + range (re-spacing a big room's grid on resize).
export function setGroupCount(s, key, n, furniture, { limit = true } = {}) {
  const items = s.fixtures.filter((f) => fixtureKey(f) === key);
  if (!items.length) return s;
  n = limit ? clamp(Math.round(n), ...COUNT_LIMITS) : Math.max(1, Math.round(n));
  const first = items[0], size = s.size;
  let pts;
  if (first.layer === 'track' && s.track) {
    // Even slots for every head on the track; the other groups keep their heads and take the slots
    // nearest them, this group gets the free ones (so two groups never stack on one spot).
    const others = s.fixtures.filter((f) => f.layer === 'track' && fixtureKey(f) !== key);
    const total = n + others.length;
    // More heads than metres of track: the track grows (about 1 m per head, the wall at most).
    const run = s.track.x1 - s.track.x0;
    if (total > run && run < trackMaxRun(size.length)) s = { ...s, track: { ...s.track, ...trackSpan(s, Math.ceil(total)) } };
    const { x0, x1, y } = s.track;
    const slots = Array.from({ length: total }, (_, i) => r2(x0 + ((i + 0.5) * (x1 - x0)) / total));
    for (const o of others) {
      const i = slots.reduce((best, x, j) => (Math.abs(x - o.x) < Math.abs(slots[best] - o.x) ? j : best), 0);
      slots.splice(i, 1);
    }
    pts = slots.map((x) => ({ x, y }));
  } else if (first.why === 'bench' && furniture.find((f) => f.kind === 'counter')) {
    const c = furniture.find((f) => f.kind === 'counter');
    pts = Array.from({ length: n }, (_, i) => ({ x: r2(c.x - c.w / 2 + (c.w * (i + 0.5)) / n), y: r2(c.y + c.d / 2) }));
  } else {
    const counter = furniture.find((f) => f.kind === 'counter');
    const counterFront = s.uses?.includes('cooking') && counter ? counter.y + counter.d / 2 : null;
    pts = avoidZones(evenGrid(n, size.length, size.width), furniture, s, counterFront, true, first.layer === 'down' ? { handle: first.handle, beam: first.beam } : null);
  }
  const prefix = first.layer === 'track' ? 't' : 'd';
  const others = s.fixtures.filter((f) => fixtureKey(f) !== key);
  let next = Math.max(0, ...s.fixtures.filter((f) => f.id.startsWith(prefix)).map((f) => parseInt(f.id.slice(1), 10) || 0));
  const fresh = pts.map((p) => ({ ...first, id: `${prefix}${++next}`, x: p.x, y: p.y }));
  return { ...s, edited: true, fixtures: [...others, ...fresh], counts: { ...s.counts, [key]: n } };
}

const decorItem = (id, pid, spot, role, why, size, furniture) => ({ ...normalize({ id, pid, h: 0, face: 'floor', ...spot }, size, furniture), role, why });

function pendantRow(pid, over, count, size, furniture, nextId, why) {
  const p = decorById(pid);
  const ph = p.heightCm / 100;
  const h = Math.min(over.h + 0.8, size.height - ph - 0.1);
  const along = over.w >= over.d;
  const len = along ? over.w : over.d;
  return Array.from({ length: count }, (_, i) => {
    const t = -len / 2 + (len * (i + 0.5)) / count;
    return decorItem(nextId(), pid, { face: 'ceiling', x: along ? over.x + t : over.x, y: along ? over.y : over.y + t, h }, 'task', why, size, furniture);
  });
}

function wallPair(pid, face, centre, gap, h, size, furniture, nextId, role, why) {
  const len = face === 'n' || face === 's' ? size.length : size.width;
  return [-1, 1].map((s) => {
    const along = clamp(centre + s * gap, 0.3, len - 0.3);
    const spot = face === 'n' ? { x: along, y: 0 } : face === 's' ? { x: along, y: size.width } : face === 'w' ? { x: 0, y: along } : { x: size.length, y: along };
    return decorItem(nextId(), pid, { face, h, ...spot }, role, why, size, furniture);
  });
}

// The full scheme. `s` carries room, size, mood, finish, uses and any chosen downlight / track models.
export function designScheme(s) {
  const uses = validUses(s.room, s.uses);
  const has = (u) => uses.includes(u);
  const size = s.size;
  const furniture = furnitureFor(s.room, size);
  const features = wallFeatures(s.room, size, furniture);
  const residential = ROOMS[s.room].sector === 'residential';
  const cove = residential && (has('relax') || has('entertaining')) && size.height >= 2.4;
  const base = autoPlan({ ...s, uses, layers: { track: has('art'), cove }, decor: [] });
  const notices = base.notices;
  let fixtures = base.state.fixtures;

  // Ambient: the auto-spaced grid, kept clear of heads and of the bench run.
  const counter = has('cooking') ? furniture.find((f) => f.kind === 'counter') : null;
  const counterFront = counter ? counter.y + counter.d / 2 : null;
  const down = fixtures.filter((f) => f.layer === 'down');
  const moved = avoidZones(down, furniture, { ...s, size }, counterFront, false, down[0] ? { handle: down[0].handle, beam: down[0].beam } : null);
  fixtures = [
    ...moved.map((p, i) => ({ ...down[0], id: `d${i + 1}`, x: p.x, y: p.y, role: 'ambient', why: 'grid' })),
    ...fixtures.filter((f) => f.layer === 'track').map((f) => ({ ...f, role: 'accent', why: 'art' })),
  ].filter((f) => f.handle);

  // Task: a row of downlights above the front edge of the bench, so the cook isn't in their own shadow.
  if (counter && down[0]) {
    const n = Math.max(2, Math.round(counter.w / 1.1));
    for (let i = 0; i < n; i++) {
      fixtures.push({ ...down[0], id: `d${fixtures.length + 1}`, x: r2(counter.x - counter.w / 2 + (counter.w * (i + 0.5)) / n), y: r2(counterFront), role: 'task', why: 'bench' });
    }
  }

  let k = 0;
  const nextId = () => `a${++k}`;
  const decor = [];
  const find = (kind) => furniture.find((f) => f.kind === kind);

  // Task: pendants over the dining table, island and bar; reading lights.
  if (has('dining')) {
    const table = find('dining-table');
    if (table) decor.push(...(table.w >= 1.8 ? pendantRow('horizontal-spindle-pendant', table, 1, size, furniture, nextId, 'dining')
      : pendantRow('orbi-sphere-pendant', table, 2, size, furniture, nextId, 'dining')));
    const island = find('island');
    if (island) decor.push(...pendantRow('orbi-disc-pendant', island, island.w >= 1.8 ? 3 : 2, size, furniture, nextId, 'island'));
    const bar = find('bar');
    if (bar) decor.push(...pendantRow('orbi-sphere-pendant', bar, Math.max(2, Math.min(4, Math.round(bar.w / 0.9))), size, furniture, nextId, 'bar'));
  }
  if (has('reading')) {
    if (s.room === 'bedroom') {
      for (const n of furniture.filter((f) => f.kind === 'nightstand')) {
        decor.push(decorItem(nextId(), 'orbi-sphere-wall', { face: 'n', x: n.x, y: 0, h: 1.15 }, 'task', 'bed-reading', size, furniture));
      }
    } else {
      const sofa = find('sofa');
      if (sofa) {
        const x = sofa.x - sofa.w / 2 - 0.35 > 0.4 ? sofa.x - sofa.w / 2 - 0.35 : sofa.x + sofa.w / 2 + 0.35;
        decor.push(decorItem(nextId(), 'tri-spear-floor', { x, y: sofa.y + sofa.d / 2 + 0.1 }, 'task', 'reading', size, furniture));
      }
    }
  }

  // Decorative: wall lights either side of the picture and a lamp for evenings; a glow for guests.
  if (has('relax')) {
    const art = features.find((f) => f.kind === 'art' && f.face === 'n');
    if (art && !(s.room === 'bedroom' && has('reading'))) {
      decor.push(...wallPair('halo-wall', 'n', art.along, art.w / 2 + 0.45, Math.min(1.75, art.h), size, furniture, nextId, 'decor', 'relax-wall'));
    }
    const top = furniture.find((f) => f.kind === 'side-table') || furniture.find((f) => f.kind === 'nightstand' && !has('reading')) || find('sideboard');
    if (top) decor.push(decorItem(nextId(), s.room === 'bedroom' ? 'orbi-sphere-table' : 'orbi-oval-table', { x: top.x, y: top.y }, 'decor', 'relax-lamp', size, furniture));
  }
  if (has('entertaining')) {
    const face = features.some((f) => f.face === 'e') ? 'w' : 'e';
    const len = size.width;
    decor.push(...wallPair('disk-wall', face, len / 2, Math.min(1.2, len / 4), 1.8, size, furniture, nextId, 'decor', 'guests'));
  }
  if (has('art') && s.room === 'corridor') {
    for (let x = 1.2; x < size.length - 0.6; x += 2.4) decor.push(decorItem(nextId(), 'cyra-wall', { face: 'n', x, y: 0, h: 1.8 }, 'decor', 'wayfinding', size, furniture));
  }

  const state = {
    ...base.state, uses, fixtures, decor, edited: true,
    cove: base.state.cove ? { ...base.state.cove } : null,
    layers: { track: fixtures.some((f) => f.layer === 'track'), cove: Boolean(base.state.cove) },
  };
  return { state, notices };
}

// Change every downlight to `handle`; the ambient grid is re-spaced for it, task lights keep their places.
export function restyleDownlights(s, handle) {
  const p = productByHandle(handle);
  if (!isDownlight(handle) || !usable(p)) return { state: s, notices: [] };
  const r = designScheme({ ...s, downModel: handle });
  const ambient = r.state.fixtures.filter((f) => f.role === 'ambient');
  const beam = generalBeam(p, beamsFor(p, MOODS[s.mood].cct, s.finish));
  // Old links' downlights carry no role: they count as ambient, so they are replaced, not kept twice.
  const others = s.fixtures.filter((f) => roleOf(f) !== 'ambient').map((f) => (f.layer === 'down' ? { ...f, handle, beam } : f));
  const fixtures = [...ambient, ...others].map((f, i) => (f.layer === 'down' ? { ...f, id: `d${i + 1}` } : f));
  return { state: { ...s, downModel: handle, fixtures }, notices: r.notices };
}

// Most lights of one product the − / + and typed count allow.
export const MAX_COUNT = 400;

// The downlight count the customer set in this room (setDownCount), or null.
export function starterCountFor(s, room = s.room) {
  const n = s.starterCounts?.[room];
  return Number.isInteger(n) && n >= 1 ? Math.min(MAX_COUNT, n) : null;
}

// Starter downlights: the auto-chosen plain recessed downlight on the room's grid, so no room
// opens empty or dim. Not the customer's pick (`pd: false`), so never quoted. When the customer
// set a count for this room (`starterCounts[room]`), the grid holds that many, laid out the way a
// picked downlight's − / + lays them out (setGroupCount: even grid, clear of heads, U0 rules).
export function starterDownlights(s) {
  const preset = ROOMS[s.room];
  const kept = { ...s, fixtures: s.fixtures.filter((f) => f.layer !== 'down') };
  // She removed every downlight in this room ("Remove downlights"): none come back.
  if (noDownIn(s)) return { ...kept, downModel: null, pd: false };
  const auto = chooseDownlight(preset, s.size, MOODS[s.mood].cct, s.finish).product;
  if (!auto) return { ...kept, downModel: null, pd: false };
  let r = restyleDownlights(kept, auto.handle).state;
  r = { ...r, fixtures: r.fixtures.map((f) => (f.layer === 'down' ? { ...f, why: 'starter' } : f)) };
  const n = starterCountFor(s);
  const first = r.fixtures.find((f) => f.layer === 'down');
  if (n && first && n !== r.fixtures.filter((f) => f.layer === 'down').length) {
    r = setGroupCount(r, fixtureKey(first), n, furnitureFor(s.room, s.size), { limit: false });
    let i = 0;
    r = { ...r, counts: s.counts, fixtures: r.fixtures.map((f) => (f.layer === 'down' ? { ...f, id: `d${++i}` } : f)) };
  }
  return { ...r, downModel: null, pd: false };
}

// Exactly `total` lights in a layer ('down' or 'track'), as the − / + on a picked row does:
// more lights go to the biggest group, fewer come off every group in proportion (a group can
// reach none; old links may hold a few task downlights too). No 1 to 24 clamp.
export function setLayerTotal(s, layer, total, furniture = furnitureFor(s.room, s.size)) {
  const groups = new Map();
  for (const f of s.fixtures.filter((x) => x.layer === layer)) groups.set(fixtureKey(f), (groups.get(fixtureKey(f)) || 0) + 1);
  let st = s;
  for (const [gkey, n] of shareCounts([...groups], total)) {
    if (n === groups.get(gkey)) continue;
    st = n ? setGroupCount(st, gkey, n, furniture, { limit: false })
      : { ...st, edited: true, fixtures: st.fixtures.filter((f) => fixtureKey(f) !== gkey) };
  }
  return st;
}

// Rooms where the customer removed every downlight ("Remove downlights"), e.g. ['living'].
// Kept per room like starterCounts: in the share link (`nd`), Undo, and room switches.
export const noDownIn = (s, room = s.room) => Array.isArray(s.noDown) && s.noDown.includes(room);
function withNoDown(s, room, on) {
  const rest = (Array.isArray(s.noDown) ? s.noDown : []).filter((r) => r !== room);
  const list = on ? [...rest, room].sort() : rest;
  const out = { ...s, noDown: list };
  if (!list.length) delete out.noDown;
  return out;
}
export const clearNoDown = (s, room = s.room) => withNoDown(s, room, false);

// Remove on the downlight row, or its count taken to 0 (starter or picked): no downlights in
// this room, starters included. Kept per room (noDown) until she picks a downlight again.
export function removeDownlights(s) {
  return starterDownlights(withNoDown(s, s.room, true));
}

// The downlight row's count (− / + or typed), starter or picked. 0 is the same as Remove.
// Any other count makes the downlights her pick (adoptStarters) and is remembered for this
// room, so a model picked later (S.pickDownlight), Undo, a room switch and the link keep it.
export function setDownCount(s, n, furniture = furnitureFor(s.room, s.size)) {
  if (!Number.isFinite(n)) return s;
  n = Math.min(MAX_COUNT, Math.round(n));
  if (n < 1) return removeDownlights(s);
  const st = adoptStarters({ ...s, starterCounts: { ...s.starterCounts, [s.room]: n } });
  return st.fixtures.filter((f) => f.layer === 'down').length === n ? st : setLayerTotal(st, 'down', n, furniture);
}

// She touched the starter row (− / + or a typed count): the starters become her pick, as they
// are (same model, same places), so they go on the quote. Untouched starters never do.
export function adoptStarters(s) {
  const down = s.fixtures.find((f) => f.layer === 'down');
  if (s.pd || !down) return s;
  const fixtures = s.fixtures.map((f) => {
    if (f.layer !== 'down' || f.why !== 'starter') return f;
    const { why, ...rest } = f;
    return rest;
  });
  return clearNoDown({ ...s, fixtures, downModel: down.handle, pd: true, edited: true });
}

// The customer picks a downlight model: it replaces the downlights in the room (pd: true). If
// she set the downlight count in this room (setDownCount), or is swapping one picked model for
// another, the count she sees is kept, laid out for the new model; `kept` is that count (else
// null: a first pick over starters uses the new model's own count).
export function pickDownlight(s, handle) {
  const r = restyleDownlights(s, handle);
  if (r.state === s) return { state: s, notices: r.notices, kept: null };
  const shown = s.pd ? s.fixtures.filter((f) => f.layer === 'down').length : 0;
  const n = shown ? Math.min(MAX_COUNT, shown) : starterCountFor(s);
  // Picking a model at zero downlights lights the room again.
  let state = clearNoDown({ ...r.state, pd: true });
  if (n && n !== state.fixtures.filter((f) => f.layer === 'down').length) state = setLayerTotal(state, 'down', n);
  return { state, notices: r.notices, kept: n };
}

// Swap every decorative light in a group (same product and layer) for another product of the same kind.
export function swapDecor(s, fromPid, role, toPid, furniture) {
  const to = decorById(toPid), from = decorById(fromPid);
  if (!to || !from || to.kind !== from.kind) return s;
  return { ...s, decor: s.decor.map((d) => (d.pid === fromPid && d.role === role ? { ...normalize({ ...d, pid: toPid }, s.size, furniture), role: d.role, why: d.why } : d)) };
}

export const roleOf = (item) => item.role || (item.layer === 'track' ? 'accent' : item.layer === 'down' ? 'ambient' : 'decor');

// A new room size redesigns the scheme, but the counts the customer set with − / + are kept.
export function resizeKeepingCounts(s, size) {
  const r = designScheme({ ...s, size });
  const counts = s.counts || {};
  let state = r.state;
  const kept = [];
  const furniture = furnitureFor(s.room, state.size);
  for (const [key, n] of Object.entries(counts)) {
    // Same group, or — when the new size picked another model — the group in the same layer and role.
    const [role, layer] = key.split('|');
    const match = state.fixtures.find((f) => fixtureKey(f) === key) || state.fixtures.find((f) => roleOf(f) === role && f.layer === layer);
    if (!match) continue; // that group no longer exists
    state = setGroupCount(state, fixtureKey(match), n, furniture);
    kept.push(n);
  }
  const notices = [...r.notices];
  if (kept.length) notices.push(`Kept the number of lights you chose (${kept.join(', ')}) and spaced them for the new size.`);
  return { state, notices };
}
