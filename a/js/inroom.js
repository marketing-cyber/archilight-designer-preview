// The "In this room" list for M7 layouts: one row per track (a run of joined pieces is one track),
// its lights nested under it (one row per model, finish and pendant drop on that track). Pure: no DOM.
import { variantByCode } from './m7/catalog.js';
import { MIN_DROP_MM } from './m7/constants.js';
import { partsList } from './m7/bom.js';
import { check } from './m7/rules.js';
import { TYPES } from './catalog.js';
import { runName, runNo, CEILINGS, WALLS, lightCardFor } from './tracks.js';
import { runs, runLength } from './m7/layout.js';
import { ROOMS } from './rooms.js';

const finishName = (variant, code) => variant.finishes.find((f) => f.code === code)?.name || code;

// One row per run of joined pieces (its first piece's id, its name and total length); its lights
// come from all its pieces. A light row's `track` is the piece of its last light (where + adds one).
export function trackRows(L) {
  return runs(L).map((ids) => {
    const pieces = ids.map((id) => L.tracks.find((x) => x.id === id));
    const t = pieces[0];
    const groups = new Map();
    for (const l of ids.flatMap((id) => L.lights.filter((x) => x.track === id))) {
      const found = variantByCode(l.code);
      if (!found) continue;
      const key = `${t.id}|${l.code}|${l.finish}|${Number.isFinite(l.dropMm) ? l.dropMm : ''}|${l.cct ?? ''}|${l.beamDeg ?? ''}`;
      if (!groups.has(key)) {
        const { family, variant } = found;
        groups.set(key, {
          key, track: l.track, code: variant.model, orderCode: variant.code, name: family.name, type: TYPES[family.type],
          watts: variant.watts, cct: l.cct ?? null, beamDeg: l.beamDeg ?? null, finish: finishName(variant, l.finish), finishCode: l.finish, ids: [], qty: 0,
          drop: family.type === 'pendant' && Number.isFinite(variant.dropMm)
            ? { cm: Math.round(l.dropMm / 10), minCm: MIN_DROP_MM / 10, maxCm: variant.dropMm / 10 } : null,
        });
      }
      const g = groups.get(key);
      g.ids.push(l.id);
      g.track = l.track;
      g.qty++;
    }
    const types = [...new Set(pieces.map((x) => x.type))].join('/');
    return {
      id: t.id, name: runName(L, t.id), code: types, type: t.type, pieces: ids,
      lengthMm: runLength(L, t.id), lights: [...groups.values()],
    };
  });
}

export const lightCount = (L) => L.lights.length;

// The suggested parts list, as shown: partsList() lines unchanged (same order, codes, quantities).
export const partRows = (L) => partsList(L);

const m = (mm) => String(Math.round(mm / 10) / 100);
const label = (list, k) => list.find(([key]) => key === k)?.[1].toLowerCase() || k;

// Where an issue is, in plain words, named as the list names the track (a run is one track):
// "Track 1: Surface track on the ceiling, 2 m" or "Pan on Track 1 (surface track on the ceiling, 2 m)".
export function issueWhere(L, i) {
  const t = L.tracks.find((x) => x.id === i.where.track);
  if (!t) return '';
  const l = i.where.light && L.lights.find((x) => x.id === i.where.light);
  const name = l && variantByCode(l.code)?.family.name;
  const no = `Track ${runNo(L, t.id)}`, run = runName(L, t.id);
  return name ? `${name} on ${no} (${run.charAt(0).toLowerCase()}${run.slice(1)})` : `${no}: ${run}`;
}

// The text copied for the enquiry: the room, each track with its lights, the full parts list with
// codes (and the power supply line), every warning, and the link back to the plan.
export function quoteText(L, url = '') {
  const r = L.room;
  const room = ROOMS[r.key] || ROOMS.living;
  const issues = check(L);
  // The light level is a check too: too dim or much brighter than the room needs.
  const card = L.lights.length ? lightCardFor(L) : null;
  const level = card && Number.isFinite(card.lux) ? `${card.lux} lx${Number.isFinite(card.target) ? ` (target ${card.target} lx)` : ''}` : '';
  const levelIssue = card?.band === 'dim' ? `Light level: about ${level}, too dim. ${card.advice}`
    : card?.band === 'bright' ? `Light level: about ${level}, brighter than needed. ${card.advice}`
      : card?.band === 'patchy' ? `Light level: about ${level} on average, but only about ${card.cover}% of the room is near a light: bright near the lights, dark elsewhere. ${card.advice}` : '';
  const checks = [...(levelIssue ? [`- ${levelIssue}`] : []), ...issues.map((i) => `- ${issueWhere(L, i)}: ${i.message}`)];
  const lines = [
    `Room: ${room.label}, ${m(r.length)} × ${m(r.width)} × ${m(r.height)} m (${label(CEILINGS, r.ceiling)} ceiling, ${label(WALLS, r.walls)} walls)`,
    '',
    'Tracks and lights:',
    ...trackRows(L).flatMap((t) => [
      `- ${t.name} (${t.code})`,
      ...(t.lights.length ? t.lights.map((x) => `  - ${x.qty} × ${x.name}, ${x.watts} W, ${x.finish}${x.cct ? `, ${x.cct} K` : ''}${x.beamDeg ? `, ${x.beamDeg}° beam` : ''} [${x.code}${x.orderCode ? `, ${x.orderCode}` : ''}]${x.drop ? `, hangs down ${x.drop.cm} cm` : ''}`) : ['  - No lights yet']),
    ]),
    '',
    'Suggested parts list:',
    ...(L.lights.length ? ['(Codes are Archilight SKUs, one per model. Finish, colour temperature and beam are chosen per light and written on each line, so the same SKU can appear twice.)'] : []),
    ...partRows(L).map((x) => `- ${x.qty} × ${x.name}${x.code ? ` [${x.code}]` : ''}: ${x.why}`),
    '',
    ...(level && !levelIssue ? [`Light level: about ${level}, about right.`, ''] : []),
    checks.length ? 'Things to check (Archilight will check these):' : 'Things to check: none found.',
    ...checks,
    '',
    ...(url ? [`Open this plan: ${url}`] : []),
    'Suggested list and light levels are estimates. Archilight confirms the final parts.',
    'Planned with Archilight Light Studio.',
  ];
  return lines.join('\n');
}

// ---- Sending the quote from the page (archilight.nz /api/enquiry) ----------------------------------
// The site's enquiry API takes these fields only, with these limits (archilight-site contact-api).
export const ENQUIRY_LIMITS = { name: 100, email: 150, phone: 50, company: 150, projectType: 40, product: 160, sku: 160, message: 4000, website: 200 };
export const PROJECT_TYPES = ['Residential', 'Workplace', 'Hospitality', 'Retail', 'Other'];
const ROOM_PROJECT = { office: 'Workplace', hospitality: 'Hospitality', retail: 'Retail', corridor: 'Other' };
export const projectTypeFor = (L) => ROOM_PROJECT[L.room.key] || (ROOMS[L.room.key]?.sector === 'residential' ? 'Residential' : '');

// The JSON the enquiry API expects: the customer's details, their note, then the whole list with the
// link back to the plan. A list too long for the message keeps its start and the link.
export function enquiryPayload(L, url, f = {}) {
  const cut = (s, n) => String(s ?? '').trim().slice(0, n);
  const note = cut(f.note, 1000);
  const list = quoteText(L, url);
  let message = `${note ? `${note}\n\n` : ''}Plan from Archilight Light Studio:\n\n${list}`;
  if (message.length > ENQUIRY_LIMITS.message) {
    const tail = `\n\n(List shortened. The full plan: ${url})`;
    message = message.slice(0, ENQUIRY_LIMITS.message - tail.length) + tail;
  }
  const skus = [...new Set(partsList(L).map((p) => p.code).filter(Boolean))];
  let sku = '';
  for (const s of skus) { const next = sku ? `${sku}, ${s}` : s; if (next.length > ENQUIRY_LIMITS.sku) break; sku = next; }
  const room = ROOMS[L.room.key]?.label || 'Room';
  const type = PROJECT_TYPES.includes(f.projectType) ? f.projectType : '';
  return {
    name: cut(f.name, ENQUIRY_LIMITS.name), email: cut(f.email, ENQUIRY_LIMITS.email), phone: cut(f.phone, ENQUIRY_LIMITS.phone),
    company: cut(f.company, ENQUIRY_LIMITS.company), projectType: type,
    product: cut(`Light Studio plan: ${room}`, ENQUIRY_LIMITS.product), sku, message, website: cut(f.website, ENQUIRY_LIMITS.website),
  };
}
