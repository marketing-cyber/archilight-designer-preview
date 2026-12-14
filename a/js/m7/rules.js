// M7 placement checks. check(layout) -> [{ id, severity: 'problem'|'advice', where, message }].
// Warnings never block; the page lists them and repeats them on the quote step.
import { TRACKS, ACCESSORIES, variantByCode } from './catalog.js';
import { fitsStand } from './soar.js';
import { metres as plainMetres, surfaceSize, lightSpan, pointOf, runs, linkedEnds, trackUnderside, lightHeightMm } from './layout.js';
import { CLEAR_WALL_MM, CLEAR_OPENING_MM, HEAD_HEIGHT_MM, FEED_MAX_W } from './constants.js';
import { CURVE_TYPES, curveAt, endUV } from './curves.js';
import { furnitureFor } from '../furniture.js';

// Tables, islands, benches and bars of the sample room: a pendant over one may hang low.
const TOPS = ['dining-table', 'island', 'counter', 'bar', 'cafe-table', 'desk', 'display', 'coffee-table', 'side-table'];
function overTop(L, t, l) {
  const a = pointOf(L, t, 'start'), b = pointOf(L, t, 'end'), k = l.offsetMm / Math.max(1, t.lengthMm);
  const x = (a.x + (b.x - a.x) * k) / 1000, y = (a.y + (b.y - a.y) * k) / 1000;
  return furnitureFor(L.room.key, { length: L.room.length / 1000, width: L.room.width / 1000 })
    .some((p) => TOPS.includes(p.kind) && Math.abs(x - p.x) <= p.w / 2 + 0.1 && Math.abs(y - p.y) <= p.d / 2 + 0.1);
}

export {
  CLEAR_WALL_MM, CLEAR_OPENING_MM, HEAD_HEIGHT_MM, FEED_MAX_W, SUPPLY_HEADROOM, SUPPLY_SIZES_W, FITTING_FACTOR,
  MIN_DROP_MM,
} from './constants.js';

// End caps stick out 5 mm past a track end (M07L06 drawing).
export const END_CAP_MM = 5;
// Two linked track ends count as meeting within this distance. The corner pieces' legs are
// 26-50 mm on the drawings, so ends further apart than the longest leg plus 10 mm leave a gap.
export const CORNER_GAP_MM = 60;

const PLAIN_TYPE = { M7O: 'the Torchere floor lamp', M7A: 'surface', M7E: 'recessed', M7T: 'recessed', M7H: 'hanging' };
const profileOf = type => TRACKS.find(t => t.type === type)?.profile ?? { w: 0, h: 0 };
const metres = mm => `${plainMetres(mm)} m`;

export const MESSAGES = {
  outside: n => `Track ${n} runs past the wall. Make it shorter or move it.`,
  'wall-clear': s => (s === 'ceiling'
    ? 'Keep the track at least 10 cm from the wall.'
    : 'Keep the track at least 10 cm from the corners, ceiling and floor.'),
  opening: () => 'This track crosses or comes too close to a window or door. Keep it 30 cm away.',
  hood: () => 'This light shines onto the rangehood, so the bench under it gets little light. Move it 0.6 m or more from the back wall, or along to one side of the hood.',
  'units-chimney': () => 'This track or its lights run into the rangehood chimney, which goes up to the ceiling. Keep the track at least 0.4 m from the back wall here.',
  'units-ceiling': () => 'Lights on this track hang down into the kitchen cupboards or rangehood. Move the track at least 0.6 m from the back wall, or use shorter lights.',
  'units-above': () => 'This track is too close above the kitchen cupboards: its lights would sit in them. Keep it 0.3 m above them, or move it to another wall or the ceiling.',
  units: () => 'This track runs behind the kitchen units (bench, wall cupboards, rangehood). Move it to another wall, or onto the ceiling.',
  'recess-surface': s => `Recessed track needs a plasterboard ${s}. Choose surface track instead.`,
  'wall-suspended': () => 'Hanging track goes on the ceiling only.',
  'head-height': () => `The hanging track is lower than ${metres(HEAD_HEIGHT_MM)}. Shorten the drop.`,
  'pendant-height': pendant => (pendant
    ? `This pendant hangs lower than ${metres(HEAD_HEIGHT_MM)}: right over a table or bench, not where people walk.`
    : `This light hangs lower than ${metres(HEAD_HEIGHT_MM)}.`),
  compat: type => `This light does not fit ${PLAIN_TYPE[type] ?? type} track.`,
  overlap: () => 'These two lights overlap. Move one along the track or remove it.',
  'too-long': () => 'The lights are longer than the track. Use a longer track or fewer lights.',
  'past-end': () => 'This light hangs past the end of the track.',
  power: n => (n === 2
    ? 'This track needs a second power feed (over 100 W, to be confirmed by Archilight).'
    : `This track needs ${n} power feeds (over 100 W each, to be confirmed by Archilight).`),
  corner: () => 'These two tracks cannot be joined with a corner here.',
};

const issue = (id, severity, where, message) => ({ id, severity, where, message });
const surfaceWord = surface => (surface === 'ceiling' ? 'ceiling' : 'wall');
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// The kitchen units stand out from the back wall (bench 0.6 m deep; cupboards and rangehood less).
const UNITS_DEPTH_MM = 600;
const CHIMNEY_DEPTH_MM = 300; // its front face, from the back wall
// A ceiling track over the kitchen units whose lights (or the hanging track itself) reach down into
// them: the room's height of the units, taken from its wall-n 'units' opening.
function unitsBelow(L, t) {
  const units = L.room.openings.filter(o => ['units', 'chimney'].includes(o.kind) && o.wall === 'n');
  if (!units.length || t.surface !== 'ceiling') return false;
  const a = pointOf(L, t, 'start'), b = pointOf(L, t, 'end'), under = trackUnderside(L, t);
  const at = k => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  // Cupboards and rangehood up to their height; the chimney (near(), up to the ceiling) any height.
  const inside = (p, z) => units.some(o => o.kind === 'units' && p.y < UNITS_DEPTH_MM && p.x > o.u0 && p.x < o.u1 && z < o.v1);
  const near = (p) => units.some(o => o.kind === 'chimney' && p.y < CHIMNEY_DEPTH_MM + 50 && p.x > o.u0 - 50 && p.x < o.u1 + 50);
  const steps = Array.from({ length: 21 }, (_, i) => i / 20);
  const lights = L.lights.filter(l => l.track === t.id).map(l => [at(l.offsetMm / Math.max(1, t.lengthMm)), under - lightHeightMm(l)]);
  const chimney = steps.some(k => near(at(k))) || lights.some(([p]) => near(p));
  if (chimney) return 'chimney';
  return steps.some(k => inside(at(k), under)) || lights.some(([p, z]) => inside(p, z)) ? 'units' : false;
}

// A ceiling light pointing down onto the rangehood canopy (0.9 m wide, 0.55 m out from the back wall,
// either side of the chimney): its light lands on the hood, not the bench.
const HOOD_HALF_MM = 450, HOOD_DEPTH_MM = 550;
function shinesOnHood(L, t, l) {
  if (t.surface !== 'ceiling' || (l.aim && l.aim !== 'down' && l.tiltDeg > 15)) return false;
  const chim = L.room.openings.find(o => o.kind === 'chimney' && o.wall === 'n');
  if (!chim) return false;
  const a = pointOf(L, t, 'start'), b = pointOf(L, t, 'end'), k = l.offsetMm / Math.max(1, t.lengthMm);
  const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, mid = (chim.u0 + chim.u1) / 2;
  return Math.abs(x - mid) < HOOD_HALF_MM && y < HOOD_DEPTH_MM + 50;
}

function checkPlacement(L, t, out) {
  if (t.surface === 'stand') return;   // a floor lamp: kept in the room by layout.js
  const size = surfaceSize(L, t.surface);
  const along = t.axis;
  const across = along === 'u' ? 'v' : 'u';
  const a0 = t[along];
  const a1 = a0 + t.lengthMm;
  const c = t[across];
  const half = profileOf(t.type).w / 2;
  const linked = linkedEnds(L, t);
  const cap = end => (linked.has(end) ? 0 : END_CAP_MM);
  const where = { track: t.id };
  const word = surfaceWord(t.surface);
  const outside = a0 - cap('start') < 0 || a1 + cap('end') > size[along] || c - half < 0 || c + half > size[across];
  if (outside) {
    out.push(issue('outside', 'problem', where, MESSAGES.outside(runs(L).findIndex(g => g.includes(t.id)) + 1)));
  } else {
    const clear = CLEAR_WALL_MM;
    const near = (!linked.has('start') && a0 < clear) || (!linked.has('end') && a1 > size[along] - clear)
      || c < clear || c > size[across] - clear;
    if (near) out.push(issue('wall-clear', 'advice', where, MESSAGES['wall-clear'](word)));
  }
  if (t.surface !== 'ceiling') {
    const wall = t.surface.slice(5);
    const [u0, u1] = along === 'u' ? [a0, a1] : [c, c];
    const [v0, v1] = along === 'v' ? [a0, a1] : [c, c];
    // Kitchen units: a track behind them, or so close above them that its lights sit in them.
    const hits = L.room.openings.filter(o => o.wall === wall
      && u0 < o.u1 + (o.kind ? 0 : CLEAR_OPENING_MM) && u1 > o.u0 - (o.kind ? 0 : CLEAR_OPENING_MM)
      && v0 < o.v1 + CLEAR_OPENING_MM && v1 > o.v0 - CLEAR_OPENING_MM);
    if (hits.some(o => !o.kind)) out.push(issue('opening', 'problem', where, MESSAGES.opening()));
    const unit = hits.find(o => o.kind === 'units') || hits.find(o => o.kind === 'chimney');
    if (unit) out.push(issue('opening', 'problem', where, v0 >= unit.v1 ? MESSAGES['units-above']() : MESSAGES.units()));
  } else {
    const hit = unitsBelow(L, t);
    if (hit) out.push(issue('opening', 'problem', where, MESSAGES[hit === 'chimney' ? 'units-chimney' : 'units-ceiling']()));
  }
}

function checkMounting(L, t, out) {
  const where = { track: t.id };
  const recessed = t.type === 'M7E' || t.type === 'M7T';
  if (recessed) {
    const surface = t.surface === 'ceiling' ? L.room.ceiling : L.room.walls;
    if (surface !== 'plasterboard') {
      out.push(issue('recess-surface', 'problem', where, MESSAGES['recess-surface'](surfaceWord(t.surface))));
    }
  }
  if (t.type === 'M7H') {
    if (t.surface !== 'ceiling') out.push(issue('wall-suspended', 'problem', where, MESSAGES['wall-suspended']()));
    else if (trackUnderside(L, t) < HEAD_HEIGHT_MM) {
      out.push(issue('head-height', 'problem', where, MESSAGES['head-height']()));
    }
  }
}

function checkLights(L, t, out) {
  const onTrack = L.lights.filter(l => l.track === t.id)
    .map(l => ({ l, found: variantByCode(l.code), span: lightSpan(l) }))
    .filter(x => x.found);
  let total = 0;
  for (const { l, found, span } of onTrack) {
    const where = { track: t.id, light: l.id };
    if (shinesOnHood(L, t, l)) out.push(issue('hood', 'advice', where, MESSAGES.hood()));
    total += found.variant.lengthMm;
    if (t.type === 'M7O' ? !fitsStand(found.family) : !found.family.compat.includes(t.type)) out.push(issue('compat', 'problem', where, MESSAGES.compat(t.type)));
    if (span.start < 0 || span.end > t.lengthMm) out.push(issue('past-end', 'problem', where, MESSAGES['past-end']()));
    const pendant = found.family.type === 'pendant';
    if (t.surface === 'ceiling' && trackUnderside(L, t) - lightHeightMm(l, found) < HEAD_HEIGHT_MM && !(pendant && t.surface === 'ceiling' && overTop(L, t, l))) {
      // A pendant may hang low on purpose (over a table or bench): advice. Any other light: a problem.
      out.push(issue('pendant-height', found.family.type === 'pendant' ? 'advice' : 'problem', where, MESSAGES['pendant-height'](found.family.type === 'pendant')));
    }
  }
  for (let i = 0; i < onTrack.length; i++) {
    for (let j = i + 1; j < onTrack.length; j++) {
      const a = onTrack[i].span;
      const b = onTrack[j].span;
      if (a.start < b.end - 0.5 && b.start < a.end - 0.5) {
        out.push(issue('overlap', 'problem', { track: t.id, light: onTrack[j].l.id, other: onTrack[i].l.id },
          MESSAGES.overlap()));
      }
    }
  }
  if (total > t.lengthMm) out.push(issue('too-long', 'problem', { track: t.id }, MESSAGES['too-long']()));
}

const hasCorner = (type, role) => ACCESSORIES.some(a => a.role === role && a.tracks.includes(type));

function cornerOk(L, t, k) {
  const other = L.tracks.find(x => x.id === k.to);
  if (k.corner === 'curve') {
    // Same profile (surface or recessed), same surface, and the other track starts where the curve ends.
    if (!other || other === t || other.type !== t.type || !CURVE_TYPES.includes(t.type) || other.surface !== t.surface) return false;
    const c = curveAt(t, k), q = c && endUV(other, k.toEnd);
    return Boolean(c) && Math.hypot(c.end.u - q.u, c.end.v - q.v) <= CORNER_GAP_MM;
  }
  if (!other || other === t || other.type !== t.type || !hasCorner(t.type, k.corner)) return false;
  const joint = pointOf(L, t, k.end);
  const near = Math.min(dist(joint, pointOf(L, other, 'start')), dist(joint, pointOf(L, other, 'end')));
  if (near > CORNER_GAP_MM) return false;
  const ceilings = [t, other].filter(x => x.surface === 'ceiling');
  if (k.corner === 'cornerFlat') return t.surface === other.surface && t.axis !== other.axis;
  if (k.corner === 'cornerCeilingWall') {
    if (ceilings.length === 2) return false;
    if (ceilings.length === 0) return t.surface !== other.surface && t.axis === 'u' && other.axis === 'u';
    const [ceil] = ceilings;
    const wall = ceil === t ? other : t;
    const across = wall.surface === 'wall-n' || wall.surface === 'wall-s' ? 'v' : 'u';
    return wall.axis === 'v' && ceil.axis === across;
  }
  return t.surface !== other.surface; // cornerOutside, unconfirmed use
}

function checkCorners(L, t, out) {
  for (const k of t.links) {
    if (!cornerOk(L, t, k)) out.push(issue('corner', 'problem', { track: t.id, other: k.to }, MESSAGES.corner()));
  }
}

function checkPower(L, out) {
  for (const run of runs(L)) {
    const watts = L.lights.filter(l => run.includes(l.track))
      .reduce((s, l) => s + (variantByCode(l.code)?.variant.watts ?? 0), 0);
    const feeds = Math.max(1, Math.ceil(watts / FEED_MAX_W - 1e-9));
    if (feeds > 1) out.push(issue('power', 'advice', { track: run[0] }, MESSAGES.power(feeds)));
  }
}

export function check(L) {
  const out = [];
  for (const t of L.tracks) {
    checkPlacement(L, t, out);
    checkMounting(L, t, out);
    checkLights(L, t, out);
    checkCorners(L, t, out);
  }
  checkPower({ ...L, tracks: L.tracks.filter(t => t.surface !== 'stand') }, out);
  return out;
}
