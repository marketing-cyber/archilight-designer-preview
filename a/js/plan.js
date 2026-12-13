// Plan model: product lookup, auto-layout and edits. Pure — no DOM.
import { SNAPSHOT } from './data.js';
import { IES } from './ies-data.js';
import { GLB_HEADS } from './model-data.js';
import { ROOMS, MOODS, clampSize } from './rooms.js';
import { lumenCount, lumenMethodLux, gridShape, maxSpacing, roomUF, planDownlights, illuminanceGrid, workBorder, NARROW_ROOM, MIN_UNIFORMITY } from './calc.js';
import { furnitureFor, wallFeatures } from './furniture.js';
import { fitDecor } from './decor.js';
import { THUMBS } from './thumbs.js';

export const SNAPSHOT_DATE = SNAPSHOT.retrieved;
export const DOWNLIGHTS = SNAPSHOT.downlights;
export const TRACK_HEADS = SNAPSHOT.trackHeads;

const index = new Map();
for (const p of [...DOWNLIGHTS, ...TRACK_HEADS, ...SNAPSHOT.strips, ...Object.values(SNAPSHOT.parts)]) index.set(p.handle, p);
const downSet = new Set(DOWNLIGHTS.map((p) => p.handle));
const headSet = new Set(TRACK_HEADS.map((p) => p.handle));

export const productByHandle = (handle) => index.get(handle);
export const isDownlight = (handle) => downSet.has(handle);
export const isTrackHead = (handle) => headSet.has(handle);
export const finishMatches = (finish, want) => finish === want || finish.startsWith(`${want} and`);
// Local thumbnail when we have one (remote images are blocked in some frames), else a small
// Shopify rendition; local cut-outs are used as they are.
export function thumb(url, handle) {
  if (handle && THUMBS.has(handle)) return `assets/thumbs/${handle}.jpg`;
  if (!url) return '';
  return /^https?:/.test(url) ? `${url}${url.includes('?') ? '&' : '?'}width=160` : url;
}

// The product line a customer recognises: Lattice, Ray, Curion…
export function seriesOf(p) {
  const word = p.name.trim().split(/\s+/).find((w) => /^[a-z]/i.test(w)) || p.name;
  const k = word.replace(/\d.*$/, '').toLowerCase();
  if (k.startsWith('smart')) return 'Smart';
  return k.charAt(0).toUpperCase() + k.slice(1);
}

// Downlight look, used for the shape filter and the 3D model.
export function downlightShape(name) {
  if (/cultro|linear|lattice l\d|slim [468]00/i.test(name)) return 'linear';
  if (/mocha 2|double|twin|quadro/i.test(name)) return 'twin';
  if (/lattice|quad|square|grid|taylor/i.test(name)) return 'square';
  return 'round';
}
export const isAdjustable = (name) => /\badj|tilt|flex|pictor|ds-at|halo|jet/i.test(name);

const round2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const usable = (p) => Boolean(p && p.lm && !p.washer && p.beams.length);

// A listed variant with this CCT and finish (null = don't care). Variants without the
// option fall back to the product-level lists (e.g. finish carried in the product name).
const variantFits = (p, v, cct, finish) =>
  (cct == null || (v.cct != null ? v.cct === cct : p.ccts.includes(cct)))
  && (finish == null || (v.finish != null ? finishMatches(v.finish, finish) : p.finishes.some((f) => finishMatches(f, finish))));

export const offers = (p, cct, finish) => p.variants.some((v) => variantFits(p, v, cct, finish));

// Beams actually sold in this CCT/finish; falls back to the product's beam list.
export function beamsFor(p, cct, finish) {
  const listed = p.variants.filter((v) => v.beam && variantFits(p, v, cct, finish))
    .flatMap((v) => (v.beam.match(/\d+/g) || []).map(Number));
  const beams = [...new Set(listed)].filter((b) => p.beams.includes(b)).sort((a, b) => a - b);
  return beams.length ? beams : p.beams;
}

export function pickVariant(p, { cct, finish, beam, len } = {}) {
  if (!p.variants.length) return null;
  const score = (v) => (cct && v.cct === cct ? 8 : 0)
    - (cct && v.cct ? Math.abs(v.cct - cct) / 10000 : 0)
    + (finish && v.finish && finishMatches(v.finish, finish) ? 4 : 0)
    + (beam != null && v.beam && v.beam.split(/[- ]/).includes(String(beam)) ? 2 : 0)
    + (len && v.len === len ? 1 : 0);
  return p.variants.reduce((best, v) => (score(v) > score(best) ? v : best), p.variants[0]);
}

export function generalBeam(p, beams = p.beams) {
  const wide = beams.filter((b) => b <= 60);
  return wide.length ? Math.max(...wide) : Math.max(...beams);
}

export function accentBeam(p, beams = p.beams) {
  return beams.reduce((best, b) => (Math.abs(b - 36) < Math.abs(best - 36) ? b : best), beams[0]);
}

export function chooseDownlight(preset, size, cct, finish, pool = DOWNLIGHTS) {
  const { length: L, width: W, height: H } = size;
  const area = L * W, mount = H - preset.plane;
  const [lo, hi] = preset.sector === 'residential' ? [area < 8 ? 1 : 4, 12] : [2, 40];
  const uf = roomUF(L, W, mount);
  const score = (p) => {
    const { nx, ny } = gridShape(lumenCount(preset.lux, area, p.lm, uf), L, W, maxSpacing(mount, generalBeam(p)));
    const count = nx * ny;
    const ratio = lumenMethodLux(count, p.lm, area, uf) / preset.lux;
    const outside = (count < lo ? (lo - count) / lo : 0) + (count > hi ? (count - hi) / hi : 0);
    return Math.abs(ratio - 1.1) + outside + (p.watts * count) / 10000;
  };
  const tiers = [
    [(p) => offers(p, cct, finish), null],
    [(p) => offers(p, cct, null), `No ${finish.toLowerCase()} downlight fits this plan, so we picked the closest finish.`],
    [() => true, `No downlight at ${cct}K fits this plan, so we picked the closest colour temperature.`],
  ];
  for (const [filter, fallback] of tiers) {
    const candidates = pool.filter((p) => usable(p) && Math.max(...p.beams) >= 30 && p.mounting !== 'Surface Mounted' && filter(p));
    if (candidates.length) {
      const product = candidates.reduce((best, p) => (score(p) < score(best) ? p : best));
      return { product, fallback };
    }
  }
  return { product: null, fallback: null };
}

export function chooseTrackHead(cct, finish, from = TRACK_HEADS) {
  const pool = from.filter((p) => usable(p) && offers(p, cct, null));
  const byFinish = pool.filter((p) => offers(p, cct, finish));
  const exact = byFinish.filter((p) => p.finishes.includes(finish));
  const tier = exact.length ? exact : byFinish.length ? byFinish : pool;
  // Prefer a real product: an IES file for the light and a 3D model to show.
  const real = tier.filter((p) => IES[p.handle] && GLB_HEADS[p.handle]);
  const list = real.length ? real : tier;
  return list.length ? list.reduce((best, p) => (Math.abs(p.lm - 500) < Math.abs(best.lm - 500) ? p : best)) : null;
}

export function chooseStrip(cct) {
  return SNAPSHOT.strips.find((s) => s.lmPerM && s.ccts.includes(cct)) || SNAPSHOT.strips.find((s) => s.lmPerM);
}

export function defaultState() {
  const r = ROOMS.living;
  return {
    v: 1, room: 'living', size: { length: r.size[0], width: r.size[1], height: r.size[2] },
    mood: 'soft', finish: 'White', layers: { track: false, cove: false }, edited: false,
    fixtures: [], track: null, cove: null, decor: [], downModel: null, headModel: null,
  };
}

// Track along the back wall (y = 0), aimed at it: 3 heads (4 when the wall takes a 3 m run or
// more), about 1 m of track per head (2 m at least, the wall at most), centred on the wall's
// feature (the art over the sofa, bed or console) when there is one.
export const trackMaxRun = (L) => Math.max(1, Math.floor(L - 0.6));
export const defaultHeads = (L) => (trackMaxRun(L) < 3 ? 3 : 4);
export function trackSpan(s, run) {
  const { length: L } = s.size;
  const max = trackMaxRun(L);
  run = Math.min(max, Math.max(1, run));
  const art = wallFeatures(s.room, s.size, furnitureFor(s.room, s.size)).find((f) => f.face === 'n' && f.kind === 'art');
  const lo = (L - max) / 2, hi = (L + max) / 2 - run;
  const x0 = round2(clamp((art ? art.along : L / 2) - run / 2, lo, hi));
  return { x0, x1: round2(x0 + run) };
}

function layoutTrack(s, cct, notices) {
  const { width: W } = s.size;
  const chosen = productByHandle(s.headModel);
  const head = usable(chosen) ? chosen : chooseTrackHead(cct, s.finish);
  const others = s.fixtures.filter((f) => f.layer !== 'track');
  if (!head) {
    notices.push('No track head with checked lumen data matches, so the track was left out.');
    return { track: null, fixtures: others };
  }
  const count = defaultHeads(s.size.length);
  const { x0, x1 } = trackSpan(s, Math.max(2, count));
  const run = x1 - x0;
  // Along the far wall (y = 0), aimed at it. A narrow room keeps its centred downlight row, so
  // the track sits TRACK_CLEAR in front of that row (0.3 m from the wall at least).
  const y = round2(narrowRoom(s.size) ? clamp(W / 2 - TRACK_CLEAR, Math.min(0.3, W * 0.25), 0.8) : W >= 2 ? 0.8 : W * 0.25);
  const beam = accentBeam(head, beamsFor(head, cct, s.finish));
  const heads = Array.from({ length: count }, (_, i) => ({
    id: `t${i + 1}`, layer: 'track', handle: head.handle, x: round2(x0 + ((i + 0.5) * run) / count), y, beam,
  }));
  return { track: { y, x0, x1 }, fixtures: [...others, ...heads] };
}

export const TOO_SMALL = 'This light is too small for this room, so the room will be darker than recommended. A stronger light suits it better.';
export const TOO_NARROW = 'This light has too narrow a beam for this room, so the light will be patchy. A wider beam suits it better.';
const narrowRoom = (size) => Math.min(size.length, size.width) < NARROW_ROOM;

export function autoPlan(prev) {
  const s = { ...prev, size: clampSize(prev.size), edited: false, fixtures: [], track: null, cove: null };
  s.decor = fitDecor(prev.decor || [], s.size, furnitureFor(s.room, s.size)); // the customer's own lights stay
  const notices = [];
  const preset = ROOMS[s.room];
  const cct = MOODS[s.mood].cct;
  const { length: L, width: W, height: H } = s.size;
  const chosen = productByHandle(s.downModel);
  const pick = usable(chosen) ? { product: chosen, fallback: null } : chooseDownlight(preset, s.size, cct, s.finish);
  if (pick.fallback) notices.push(pick.fallback);
  if (pick.product) {
    const p = pick.product, beam = generalBeam(p, beamsFor(p, cct, s.finish));
    const plan = planDownlights({ length: L, width: W, height: H, plane: preset.plane, lux: preset.lux }, p.lm, beam);
    plan.points.forEach((pt, i) => {
      s.fixtures.push({ id: `d${i + 1}`, layer: 'down', handle: p.handle, x: round2(pt.x), y: round2(pt.y), beam });
    });
    if (plan.capped) notices.push(TOO_SMALL);
    else if (plan.patchy) notices.push(TOO_NARROW);
  } else {
    notices.push('No downlight with checked lumen data matches. Add one manually.');
  }
  if (s.layers.track) Object.assign(s, layoutTrack(s, cct, notices));
  if (s.layers.cove) s.cove = { handle: chooseStrip(cct).handle };
  return { state: s, notices };
}

export function applyPreferences(s) {
  const cct = MOODS[s.mood].cct;
  const notices = [];
  // The customer's own model choice stays; the list notes the closest variant if needed.
  const fits = (p) => p && p.lm && (offers(p, cct, s.finish) || p.handle === s.downModel || p.handle === s.headModel);
  const down = chooseDownlight(ROOMS[s.room], s.size, cct, s.finish);
  const head = chooseTrackHead(cct, s.finish);
  if (down.fallback) notices.push(down.fallback);
  const fixtures = s.fixtures.map((f) => {
    if (fits(productByHandle(f.handle))) return f;
    const p = f.layer === 'down' ? down.product : head;
    if (!p) return f;
    const beams = beamsFor(p, cct, s.finish);
    return { ...f, handle: p.handle, beam: f.layer === 'down' ? generalBeam(p, beams) : accentBeam(p, beams) };
  });
  return { state: { ...s, fixtures, cove: s.cove ? { handle: chooseStrip(cct).handle } : null }, notices };
}

export function setLayer(s, layer, on) {
  const notices = [];
  let next = { ...s, layers: { ...s.layers, [layer]: on }, edited: true };
  if (layer === 'track') {
    next = { ...next, track: null, fixtures: next.fixtures.filter((f) => f.layer !== 'track') };
    if (on) next = { ...next, ...layoutTrack(next, MOODS[s.mood].cct, notices) };
  } else {
    next.cove = on ? { handle: chooseStrip(MOODS[s.mood].cct).handle } : null;
  }
  return { state: next, notices };
}

export function moveFixture(s, id, x, y) {
  const { length: L, width: W } = s.size;
  return {
    ...s, edited: true,
    fixtures: s.fixtures.map((f) => {
      if (f.id !== id) return f;
      if (f.layer === 'track' && s.track) return { ...f, x: round2(clamp(x, s.track.x0, s.track.x1)) };
      return { ...f, x: round2(clamp(x, 0.05, L - 0.05)), y: round2(clamp(y, 0.05, W - 0.05)) };
    }),
  };
}

export function removeFixture(s, id) {
  return { ...s, edited: true, fixtures: s.fixtures.filter((f) => f.id !== id) };
}

export function setFixture(s, id, patch) {
  return {
    ...s, edited: true,
    fixtures: s.fixtures.map((f) => {
      if (f.id !== id) return f;
      const next = { ...f, ...patch };
      const p = productByHandle(next.handle);
      if (p && !p.beams.includes(next.beam)) next.beam = f.layer === 'down' ? generalBeam(p) : accentBeam(p);
      return next;
    }),
  };
}

const nextId = (s, prefix) => prefix + (1 + Math.max(0, ...s.fixtures
  .filter((f) => f.id.startsWith(prefix)).map((f) => parseInt(f.id.slice(1), 10) || 0)));

export function addDownlight(s) {
  const last = [...s.fixtures].reverse().find((f) => f.layer === 'down');
  const p = last ? productByHandle(last.handle)
    : chooseDownlight(ROOMS[s.room], s.size, MOODS[s.mood].cct, s.finish).product;
  if (!p) return { state: s, id: null };
  const id = nextId(s, 'd');
  const f = { id, layer: 'down', handle: p.handle, x: round2(s.size.length / 2), y: round2(s.size.width / 2), beam: last ? last.beam : generalBeam(p), role: 'ambient', why: 'added' };
  return { state: { ...s, edited: true, fixtures: [...s.fixtures, f] }, id };
}

const lit = (f) => {
  const p = productByHandle(f.handle);
  return p && p.lm ? { x: f.x, y: f.y, lm: p.lm, beam: f.beam } : null;
};

// U0 of these downlights (each { x, y, handle, beam }) on the room's working plane.
export function downUniformity(s, points) {
  const { length: L, width: W, height: H } = s.size;
  const fx = points.map(lit).filter(Boolean);
  if (!fx.length) return 0;
  return illuminanceGrid({ length: L, width: W, height: H, plane: ROOMS[s.room].plane }, fx, 0, { border: workBorder(L, W) }).uniformity;
}

// A keep-clear move is kept only if the light stays even: U0 ≥ 0.4 after the move when it was
// ≥ 0.4 before; for a grid that was already patchy, U0 no lower than before (bar rounding).
export function keepsEven(s, before, after) {
  const u = downUniformity(s, after), was = downUniformity(s, before);
  return was >= MIN_UNIFORMITY ? u >= MIN_UNIFORMITY : u >= was - 1e-6;
}

export function calcInputs(s) {
  const { length: L, width: W, height: H } = s.size;
  const strip = s.cove && productByHandle(s.cove.handle);
  return {
    room: { length: L, width: W, height: H, plane: ROOMS[s.room].plane },
    fixtures: s.fixtures.filter((f) => f.layer === 'down').map(lit).filter(Boolean),
    coveLumens: strip && strip.lmPerM ? strip.lmPerM * coveMetres(s.room, s.size) : 0,
  };
}

export function statsFor(s, grid) {
  const { length: L, width: W } = s.size;
  let watts = 0, down = 0, track = 0;
  for (const f of s.fixtures) {
    const p = productByHandle(f.handle);
    if (!p) continue;
    watts += p.watts || 0;
    if (f.layer === 'down') down++; else track++;
  }
  const strip = s.cove && productByHandle(s.cove.handle);
  if (strip) watts += (strip.wattsPerM || 0) * coveMetres(s.room, s.size);
  return {
    avg: grid.avg, min: grid.min, uniformity: grid.uniformity, target: ROOMS[s.room].lux,
    watts, wPerM2: watts / (L * W), counts: { down, track },
  };
}

// The wall the camera looks through (left open): the front wall, or an end wall of a corridor,
// which is seen from one end, looking down its length.
export const frontWall = (room) => (room === 'corridor' ? 'e' : 's');

// Hidden LED strip runs, one per wall that gets strip: a corridor's two long walls; in other
// rooms every wall but the open front one. Shared by the 3D view and the quote.
export function coveRuns(room, size) {
  const { length: L, width: W } = size;
  const all = {
    n: { face: 'n', len: L }, s: { face: 's', len: L }, w: { face: 'w', len: W }, e: { face: 'e', len: W },
  };
  const faces = room === 'corridor' ? ['n', 's'] : ['n', 's', 'w', 'e'].filter((f) => f !== frontWall(room));
  return faces.map((f) => all[f]);
}
export const coveMetres = (room, size) => Math.ceil(coveRuns(room, size).reduce((sum, r) => sum + r.len, 0));

// The general light level the downlights (and strip) give, and how even it is on the working plane.
export function roomLight(s) {
  const inp = calcInputs(s);
  const { length: L, width: W } = s.size;
  // No downlights (she removed them): the real figure, from the strip alone or 0.
  const none = !inp.fixtures.length;
  if (none && !inp.coveLumens) return { lux: 0, uniformity: 0, even: false, none, target: ROOMS[s.room]?.lux };
  const g = illuminanceGrid(inp.room, inp.fixtures, inp.coveLumens, { border: workBorder(L, W) });
  const lux = num(g.avg) ? g.avg : 0, uniformity = num(g.uniformity) ? g.uniformity : 0;
  return { lux, uniformity, even: uniformity >= 0.4, none, target: ROOMS[s.room]?.lux };
}

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const roundLux = (lux) => (lux >= 100 ? Math.round(lux / 10) * 10 : Math.round(lux / 5) * 5);

// The room-level numbers for the "In this room" summary: rounded lux, the target and the
// standard's figure (with the room's word for it), and how the light reads. `room` defaults to
// the preset; a room object missing a name or standard never yields "undefined" in any text.
export const BRIGHT = 1.6;
export const DIM = 0.9; // as lightHint: under 90 % of the target reads as dim
export function lightSummary(s, room = ROOMS[s.room]) {
  return summaryOf(roomLight(s), room);
}

// The same summary from a room-light result { lux, uniformity, even, none } (M7 layouts use it).
export function summaryOf(l, room) {
  if (!l || !num(l.lux)) return null;
  const target = num(room?.lux) ? room.lux : null;
  const std = num(room?.std) ? room.std : null;
  // One figure when the target is the standard's own; both where we design above it.
  const reference = target == null ? ''
    : std == null ? `Target ${target} lx`
      : std === target ? `Recommended ${target} lx`
        : `Target ${target} lx · ${room.stdWord || 'recommended'} ${std} lx`;
  const bright = target != null && l.lux > target * BRIGHT;
  const dim = target != null && l.lux < target * DIM;
  const status = bright ? 'Brighter than needed. A wider beam or fewer lights would do.'
    : dim && l.none ? 'Below target. Add downlights to light the room.'
      : dim ? 'Below target. Try a higher-output light.'
      : l.even ? 'Even light' : 'Some darker patches';
  // Too dim or too bright still says when the light is uneven (U0 under 0.4).
  const patches = (bright || dim) && !l.even && !l.none ? 'Some darker patches' : '';
  return { ratio: target > 0 ? l.lux / target : null, lux: roundLux(l.lux), target, std, reference, even: l.even, none: l.none, bright, dim, status, patches, ok: l.even && !bright && !dim };
}

// The "In this room" light card in plain words, from lightSummary. Three bands on one scale,
// split where lightSummary's dim and bright flags split (DIM and BRIGHT): Too dim, Just right,
// Brighter than needed. `marker` is where the sun sits on the scale, 0 to 100 (each band a
// third; past 2 x BRIGHT it stays near the right end). Null `marker`: no target, no scale.
export function lightCard(sum, room) {
  if (!sum) return null;
  const band = sum.dim ? 'dim' : sum.bright ? 'bright' : sum.target == null ? null : 'ok';
  const headline = band === 'dim' ? 'Too dim' : band === 'bright' ? 'Brighter than needed'
    : band === 'ok' ? `Just right${room?.name ? ` for ${room.name}` : ''}` : 'Estimated light level';
  const r = sum.ratio;
  const third = 100 / 3;
  const marker = r == null || !Number.isFinite(r) ? null
    : r < DIM ? third * Math.max(0, r) / DIM
      : r <= BRIGHT ? third + third * (r - DIM) / (BRIGHT - DIM)
        : Math.min(97, 2 * third + third * (r - BRIGHT) / BRIGHT);
  const evenness = sum.none ? 'No light to assess' : sum.even ? 'Even light' : 'Patchy light';
  const advice = band === 'dim' ? (sum.none ? 'Pick lights from the search above.' : 'Try more lights or a brighter model.')
    : band === 'bright' ? 'Try fewer lights or a wider beam.' : '';
  // "90 lx · recommended 80 lx", "90 lx · target 80 lx · minimum 40 lx"
  const ref = sum.reference ? ` · ${sum.reference.charAt(0).toLowerCase()}${sum.reference.slice(1)}` : '';
  return { band, headline, marker, evenness, advice, numbers: `${sum.lux} lx${ref}`, lux: sum.lux, target: sum.target ?? null };
}

// One short line for the customer, e.g. "About 85 lx, even light (recommended 80 lx for a living room)".
// Where we design above the standard's figure (shop, corridor) the line says so. Much brighter
// than the target (a narrow beam forces close spacing) says that too. Without a room name or
// standard figure it falls back to "(target 80 lx)", or no bracket at all without a target.
export function lightLine(s, room = ROOMS[s.room]) {
  const l = lightSummary(s, room);
  if (!l) return '';
  const { lux, target, std } = l;
  const named = typeof room?.name === 'string' && room.name.length > 0;
  const full = named && std != null && target != null;
  const design = full && std !== target;
  if (l.bright) {
    const aim = design ? `we aim for ${target} lx in ${room.name}` : full ? `recommended ${target} lx` : `target ${target} lx`;
    return `About ${lux} lx, brighter than needed (${aim}). A wider beam or fewer lights would do.`;
  }
  const how = l.none ? 'no downlights' : l.even ? 'even light' : 'some darker patches';
  if (target == null) return `About ${lux} lx, ${how}`;
  if (!full) return `About ${lux} lx, ${how} (target ${target} lx)`;
  if (design) return `About ${lux} lx, ${how} (we aim for ${target} lx in ${room.name}; the ${room.stdWord || 'minimum'} is ${std} lx)`;
  return `About ${lux} lx, ${how} (recommended ${target} lx for ${room.name})`;
}

export function sceneInputs(s) {
  const strip = s.cove && productByHandle(s.cove.handle);
  const withId = (f) => { const l = lit(f); return l && { ...l, id: f.id, handle: f.handle, role: f.role || (f.layer === 'track' ? 'accent' : 'ambient') }; };
  return {
    room: { ...s.size }, roomType: s.room, cct: MOODS[s.mood].cct, finish: s.finish, target: ROOMS[s.room].lux,
    down: s.fixtures.filter((f) => f.layer === 'down').map(withId).filter(Boolean),
    heads: s.fixtures.filter((f) => f.layer === 'track').map(withId).filter(Boolean),
    track: s.track, coveLmPerM: strip ? strip.lmPerM || 0 : 0, coveRuns: strip ? coveRuns(s.room, s.size) : [], front: frontWall(s.room),
    furniture: furnitureFor(s.room, s.size), decor: s.decor || [],
  };
}

// One plain sentence on general light level; no lux figures for the customer.
export function lightHint(s, stats) {
  const count = s.fixtures.filter((f) => f.layer === 'down').length;
  if (!count) return { level: 'low', text: 'Add downlights to light the whole room.' };
  const { avg, target } = stats;
  if (avg < target * 0.9) {
    const more = Math.max(1, Math.ceil((count * target) / Math.max(avg, 1)) - count);
    return { level: 'low', text: `This room may look dim. Add about ${more} more downlight${more > 1 ? 's' : ''}.` };
  }
  // A cove is a dimmable glow, so "too bright" is judged on the downlights alone (stats.downAvg).
  const downAvg = stats.downAvg ?? avg;
  if (downAvg > target * 1.8 && count > 1) {
    const fewer = Math.max(1, Math.min(count - 1, Math.floor(count - (count * target * 1.2) / downAvg)));
    return { level: 'high', text: `Brighter than this room needs. You could remove about ${fewer} downlight${fewer > 1 ? 's' : ''}.` };
  }
  return { level: 'ok', text: 'Bright enough for this room.' };
}

// Series cards for the drawer: usable products grouped by series, best known first.
export function seriesList(pool) {
  const groups = new Map();
  for (const p of pool.filter(usable)) {
    const k = seriesOf(p);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  return [...groups].map(([name, products]) => ({ name, products, rep: products[0] }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// The model in `products` that best lights this room (falls back to the first usable one).
export function bestFor(s, products) {
  const cct = MOODS[s.mood].cct;
  const pick = chooseDownlight(ROOMS[s.room], s.size, cct, s.finish, products).product;
  return pick || products.find((p) => usable(p) && offers(p, cct, s.finish)) || products.find(usable) || null;
}

// Use this downlight model for the room: re-spaced for even light. Track, strip and decorative lights stay.
export function setDownModel(s, handle) {
  if (!isDownlight(handle) || !usable(productByHandle(handle))) return { state: s, notices: [] };
  const keep = s.fixtures.filter((f) => f.layer === 'track');
  const r = autoPlan({ ...s, downModel: handle, layers: { ...s.layers, track: false } });
  return {
    state: { ...r.state, layers: s.layers, track: s.track, cove: s.cove, fixtures: [...r.state.fixtures, ...keep], edited: s.edited || keep.length > 0 },
    notices: r.notices,
  };
}

// Use this track head on every head of the track, keeping their positions.
export function setHeadModel(s, handle) {
  const p = productByHandle(handle);
  if (!isTrackHead(handle) || !usable(p)) return s;
  const beam = accentBeam(p, beamsFor(p, MOODS[s.mood].cct, s.finish));
  return { ...s, headModel: handle, fixtures: s.fixtures.map((f) => (f.layer === 'track' ? { ...f, handle, beam } : f)) };
}

// Rows of downlights stay straight when they move: the rows are re-spaced evenly from `minY`
// to the last row. If that would squeeze them (or there is no room), the grid stays as it was.
export function shiftRows(points, minY, size) {
  const rows = [...new Set(points.map((p) => p.y))].sort((a, b) => a - b);
  if (!rows.length || rows[0] >= minY - 0.005) return points;
  const last = rows[rows.length - 1];
  const top = rows.length === 1 ? minY : Math.max(last, minY);
  if (top > size.width - 0.2) return points;
  const gap = rows.length > 1 ? (top - minY) / (rows.length - 1) : 0;
  if (rows.length > 1 && gap < 0.4) return points;
  const to = new Map(rows.map((y, j) => [y, round2(minY + j * gap)]));
  return points.map((p) => ({ ...p, y: to.get(p.y) }));
}

// Downlights never sit on or behind the track: the rows within 0.5 m of its line move to the
// room side, 0.5 m clear, keeping every row straight (see shiftRows). A narrow room's centred
// row stays put (the track is laid out in front of it), and a move that would leave the light
// patchy is skipped.
export const TRACK_CLEAR = 0.5;
export function keepClearOfTrack(s) {
  const t = s.track;
  if (!t || narrowRoom(s.size) || !s.fixtures.some((f) => f.layer === 'track')) return s;
  const downs = s.fixtures.filter((f) => f.layer === 'down');
  const near = (f) => f.x > t.x0 - 0.3 && f.x < t.x1 + 0.3 && f.y < t.y + TRACK_CLEAR - 0.01;
  if (!downs.some(near)) return s;
  const moved = shiftRows(downs, round2(t.y + TRACK_CLEAR), s.size);
  if (moved === downs || !keepsEven(s, downs, moved)) return s;
  const byId = new Map(moved.map((f) => [f.id, f]));
  return { ...s, fixtures: s.fixtures.map((f) => byId.get(f.id) || f) };
}

// Head layout of a downlight: rows × cols of heads (read from its name, checked against the
// product photos) and the real face size from the catalogue (`dims` = [length, width, height] cm;
// the height is the depth hidden in the ceiling). Without dims, sizes are estimated from the name.
export function headLayout(name, dims = null) {
  const n = String(name).toLowerCase();
  const num = (re) => { const m = n.match(re); return m ? Number(m[1]) : null; };
  let rows = 1, cols = 1, cell = 'round', trim = 'rect', guess = 0.075;
  if (/cultro/.test(n)) { cols = num(/(\d+)x\d/) || 1; cell = 'square'; guess = 0.045 * cols; }
  else if (/lattice l(\d)/.test(n)) { cols = num(/lattice l(\d)/); cell = 'square'; guess = 0.08 * cols; }
  else if (/lattice/.test(n) && num(/lattice (?:trimless )?(\d+)/)) { cols = num(/lattice (?:trimless )?(\d+)/); cell = 'square'; guess = 0.033 * cols; }
  else if (/taylor/.test(n)) { cols = num(/taylor recessed (\d+)/) || 6; guess = 0.016 * cols; }
  else if (/quadro|2x2/.test(n)) { rows = 2; cols = 2; guess = 0.114; }
  else if (num(/atom (\d)/) === 4) { rows = 2; cols = 2; guess = 0.068; }
  else if (num(/atom (\d)/) > 1) { cols = num(/atom (\d)/); guess = 0.034 * cols; }
  else if (/mocha 2/.test(n)) { cols = 2; cell = 'square'; guess = 0.18; }
  else if (/smarts 2|double|twin/.test(n)) { cols = 2; guess = 0.18; }
  else {
    const square = downlightShape(name) === 'square' || /square/.test(n);
    cell = square ? 'square' : 'round';
    trim = square ? 'rect' : 'round';
    const cut = num(/(?:^|[a-z ])(\d{2,3})(?:\s|$|[a-z])/);
    guess = cut && cut >= 30 && cut <= 160 ? (cut * 1.3) / 1000 : 0.09;
  }
  const sides = (dims || []).slice(0, 2).filter((v) => v > 0).map((v) => v / 100).sort((a, b) => b - a);
  const w = sides[0] || guess;
  const d = rows > 1 ? w : (sides[1] || (cols > 1 ? Math.min(w / cols, 0.06) * 1.1 : w));
  return { rows, cols, cell, trim, w, d, pitch: w / cols, real: Boolean(sides.length) };
}

