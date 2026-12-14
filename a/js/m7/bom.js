// M7 suggested parts list. partsList(layout) -> [{ code, name, qty, why, confirmed }].
// Every line is a real catalogue code except the power supply line (code null).
import { TRACKS, ACCESSORIES, variantByCode } from './catalog.js';
import { trackPieces, buyNote, runs, linkedEnds, pointOf, metres, roundLength, lightCct, lightBeam } from './layout.js';
import { FEED_MAX_W, SUPPLY_HEADROOM, SUPPLY_SIZES_W } from './constants.js';
import { curveByKey, curvePart } from './curves.js';
import { isStand, soarByModel, SOAR_BASES, SOAR_FINISHES } from './soar.js';

export { runs } from './layout.js';

const GROUPS = ['light', 'piece', 'joint', 'corner', 'endcap', 'feed', 'suspension', 'supply'];
const TBC = 'to be confirmed by Archilight';
const TRACK_WORD = { M7A: 'Surface track', M7E: 'Recessed track', M7T: 'Recessed track', M7H: 'Hanging track' };
const LIGHT_WORD = { spot: 'spotlight', linear: 'linear light', pendant: 'pendant', wallwasher: 'wall washer', other: 'light' };

const pick = (type, test) => ACCESSORIES.find(a => a.tracks.includes(type) && !a.optional && test(a)) ?? null;
const byRole = (type, role) => pick(type, a => a.role === role);
const byUse = (type, use) => pick(type, a => a.use === use);

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// A physical corner joint, the same whichever of its two tracks holds the link (or both do).
function jointKey(L, t, k) {
  const other = L.tracks.find(x => x.id === k.to);
  if (!other || other.id === t.id) return null;
  const at = pointOf(L, t, k.end);
  const otherEnd = k.toEnd ?? (dist(pointOf(L, other, 'start'), at) <= dist(pointOf(L, other, 'end'), at) ? 'start' : 'end');
  return [`${t.id}:${k.end}`, `${other.id}:${otherEnd}`].sort().join('|');
}

export function partsList(L) {
  const lines = new Map();
  const corners = new Set();
  const pieceUsers = new Map();
  const add = (group, code, name, why, confirmed, qty = 1) => {
    if (qty <= 0) return;
    const key = `${code}|${name}`;
    const line = lines.get(key);
    if (line) line.qty += qty;
    else lines.set(key, { group, code, name, qty, why: confirmed ? why : `${why} (${TBC})`, confirmed });
  };
  const addPart = (group, part, why, qty = 1) => {
    if (part) add(group, part.code, part.name, why, part.confirmed, qty);
  };

  for (const l of L.lights) {
    const found = variantByCode(l.code);
    if (!found) continue;
    const finish = found.variant.finishes.find(f => f.code === l.finish)?.name;
    // Names like "Luna pendant" already say what they are; do not repeat the word.
    const word = LIGHT_WORD[found.family.type];
    const plain = found.family.name.toLowerCase().endsWith(word) ? found.family.name : `${found.family.name} ${word}`;
    // Colour temperature and beam are ordered per light: each mix is its own line.
    const cct = lightCct(l, found.variant), beam = lightBeam(l, found.variant);
    const name = `${plain}${finish ? `, ${finish}` : ''}${cct ? `, ${cct} K` : ''}${beam ? `, ${beam}° beam` : ''}`;
    add('light', l.code, name, 'Light on the track', true);
  }

  // A Soar floor lamp is one product: pole, base, track and its own mains power supply.
  for (const t of L.tracks.filter(isStand)) {
    const s = soarByModel(t.stand.model);
    const finish = SOAR_FINISHES.find(f => f.code === t.finish)?.name.toLowerCase();
    add('light', null, `Soar floor lamp ${s.model}, ${SOAR_BASES[s.base].name.toLowerCase()}, ${(s.heightMm / 1000).toFixed(2)} m${finish ? `, ${finish}` : ''}`,
      `Floor lamp with a track for heads and its own power supply (order code ${TBC})`, true);
  }

  for (const run of runs(L)) {
    const tracks = run.map(id => L.tracks.find(t => t.id === id));
    if (tracks.some(isStand)) continue;
    const type = tracks[0].type;
    let watts = 0;
    for (const t of tracks) {
      const spec = TRACKS.find(x => x.type === t.type);
      const finish = spec.finishes.find(f => f.code === t.finish)?.name.toLowerCase();
      const pieces = trackPieces(t.lengthMm);
      for (const len of pieces) {
        const piece = spec.pieces.find(p => p.lengthMm === len);
        const name = `${TRACK_WORD[t.type]}, ${len / 1000} m${finish ? `, ${finish}` : ''}`;
        add('piece', piece.code, name, buyNote(t.lengthMm), true);
        const key = `${piece.code}|${name}`;
        if (!pieceUsers.has(key)) pieceUsers.set(key, { runs: new Set(), tracks: new Map(), lengthMm: len });
        const users = pieceUsers.get(key);
        users.runs.add(run[0]);
        users.tracks.set(t.id, t.lengthMm);
      }
      const joints = pieces.length - 1;
      addPart('joint', byRole(t.type, 'joint'), 'Holds two track pieces together', joints);
      addPart('joint', byUse(t.type, 'joint'), 'Carries power across each joint', joints);
      for (const k of t.links) {
        const key = jointKey(L, t, k);
        if (!key || corners.has(key)) continue;
        corners.add(key);
        if (k.corner === 'curve') {
          // A ready-made curve (a side step is two 45-degree pieces), joined at each end of each piece.
          const c = curveByKey(k.curve), part = c && curvePart(t.type, c.piece);
          if (!part) continue;
          add('corner', part.code, `${part.name}${finish ? `, ${finish}` : ''}`, 'Turns the track in a smooth curve', true, c.count);
          for (const role of ['joint']) addPart('joint', byRole(t.type, role), 'Holds a curved piece to the track', c.count + 1);
          addPart('joint', byUse(t.type, 'joint'), 'Carries power across each joint', c.count + 1);
          continue;
        }
        addPart('corner', byRole(t.type, k.corner), 'Joins two tracks at a corner');
        addPart('corner', byUse(t.type, 'corner'), 'Carries power around each corner');
      }
      addPart('endcap', byRole(t.type, 'endcap'),
        'Closes each open end of the track (the power feed end may not need one)', 2 - linkedEnds(L, t).size);
      if (t.type === 'M7H') {
        addPart('suspension', byRole('M7H', 'suspension'), 'Hangs the track from the ceiling, about one per metre',
          Math.ceil(t.lengthMm / 1000) + 1);
      }
      watts += L.lights.filter(l => l.track === t.id)
        .reduce((s, l) => s + (variantByCode(l.code)?.variant.watts ?? 0), 0);
    }
    const feeds = Math.max(1, Math.ceil(watts / FEED_MAX_W - 1e-9));
    addPart('feed', byRole(type, 'feed'), `Brings power into the track, one per ${FEED_MAX_W} W of lights`, feeds);
    const need = (watts / feeds) * SUPPLY_HEADROOM;
    const size = SUPPLY_SIZES_W.find(w => w >= need - 1e-9) ?? SUPPLY_SIZES_W.at(-1);
    add('supply', null, `48V power supply, about ${size} W (model to be confirmed by Archilight)`,
      `One per power feed: lights ${Math.round(watts / feeds * 10) / 10} W plus ${Math.round((SUPPLY_HEADROOM - 1) * 100)}% spare`, false, feeds);
  }

  // A piece line used by one track keeps that track's needed / buy note; by several tracks of one
  // run, it lists their needs; shared by several runs (the user's tracks), it says how many.
  for (const [key, { runs: used, tracks, lengthMm }] of pieceUsers) {
    const line = lines.get(key);
    if (used.size > 1) line.why = `For ${used.size} tracks, cut to length on site`;
    else if (tracks.size > 1) {
      line.why = `Needed ${[...tracks.values()].map(mm => `${metres(roundLength(mm))} m`).join(' + ')}, buy ${line.qty} × ${metres(lengthMm)} m`;
    }
  }

  return [...lines.values()]
    .map((line, i) => ({ line, i }))
    .sort((a, b) => GROUPS.indexOf(a.line.group) - GROUPS.indexOf(b.line.group) || a.i - b.i)
    .map(({ line: { group, ...rest } }) => rest);
}
