// The "In this room" list for M7 layouts: one row per track, its lights nested under it (one row
// per model, finish and pendant drop on that track). Pure: no DOM.
import { variantByCode } from './m7/catalog.js';
import { MIN_DROP_MM } from './m7/constants.js';
import { partsList } from './m7/bom.js';
import { check } from './m7/rules.js';
import { TYPES } from './catalog.js';
import { trackName, CEILINGS, WALLS } from './tracks.js';
import { ROOMS } from './rooms.js';

const finishName = (variant, code) => variant.finishes.find((f) => f.code === code)?.name || code;

export function trackRows(L) {
  return L.tracks.map((t) => {
    const groups = new Map();
    for (const l of L.lights.filter((x) => x.track === t.id)) {
      const found = variantByCode(l.code);
      if (!found) continue;
      const key = `${t.id}|${l.code}|${l.finish}|${Number.isFinite(l.dropMm) ? l.dropMm : ''}`;
      if (!groups.has(key)) {
        const { family, variant } = found;
        groups.set(key, {
          key, track: t.id, code: variant.model, orderCode: variant.code, name: family.name, type: TYPES[family.type],
          watts: variant.watts, finish: finishName(variant, l.finish), finishCode: l.finish, ids: [], qty: 0,
          drop: family.type === 'pendant' && Number.isFinite(variant.dropMm)
            ? { cm: Math.round(l.dropMm / 10), minCm: MIN_DROP_MM / 10, maxCm: variant.dropMm / 10 } : null,
        });
      }
      const g = groups.get(key);
      g.ids.push(l.id);
      g.qty++;
    }
    return {
      id: t.id, name: trackName(t), code: t.type, type: t.type,
      lengthMm: t.lengthMm, lights: [...groups.values()],
    };
  });
}

export const lightCount = (L) => L.lights.length;

// The suggested parts list, as shown: partsList() lines unchanged (same order, codes, quantities).
export const partRows = (L) => partsList(L);

const m = (mm) => String(Math.round(mm / 10) / 100);
const label = (list, k) => list.find(([key]) => key === k)?.[1].toLowerCase() || k;

// Where an issue is, in plain words: "Surface track on the ceiling, 2 m" or "Pan on ...".
export function issueWhere(L, i) {
  const t = L.tracks.find((x) => x.id === i.where.track);
  if (!t) return '';
  const l = i.where.light && L.lights.find((x) => x.id === i.where.light);
  const name = l && variantByCode(l.code)?.family.name;
  return name ? `${name} on the ${trackName(t).toLowerCase()}` : trackName(t);
}

// The text copied for the enquiry: the room, each track with its lights, the full parts list with
// codes (and the power supply line), every warning, and the link back to the plan.
export function quoteText(L, url = '') {
  const r = L.room;
  const room = ROOMS[r.key] || ROOMS.living;
  const issues = check(L);
  const lines = [
    `Room: ${room.label}, ${m(r.length)} × ${m(r.width)} × ${m(r.height)} m (${label(CEILINGS, r.ceiling)} ceiling, ${label(WALLS, r.walls)} walls)`,
    '',
    'Tracks and lights:',
    ...trackRows(L).flatMap((t) => [
      `- ${t.name} (${t.code})`,
      ...(t.lights.length ? t.lights.map((x) => `  - ${x.qty} × ${x.name}, ${x.finish} [${x.code}${x.orderCode ? `, ${x.orderCode}` : ''}]${x.drop ? `, hangs down ${x.drop.cm} cm` : ''}`) : ['  - No lights yet']),
    ]),
    '',
    'Suggested parts list:',
    ...partRows(L).map((x) => `- ${x.qty} × ${x.name}${x.code ? ` [${x.code}]` : ''}: ${x.why}`),
    '',
    issues.length ? 'Things to check (Archilight will check these):' : 'Things to check: none found.',
    ...issues.map((i) => `- ${issueWhere(L, i)}: ${i.message}`),
    '',
    ...(url ? [`Open this plan: ${url}`] : []),
    'Suggested list and light levels are estimates. Archilight confirms the final parts.',
  ];
  return lines.join('\n');
}
