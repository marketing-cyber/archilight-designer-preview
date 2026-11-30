// Product schedule (with accessories) and the enquiry email draft.
import { SNAPSHOT } from './data.js';
import { ROOMS, MOODS } from './rooms.js';
import { productByHandle, pickVariant, finishMatches, coveRuns, coveMetres } from './plan.js';
import { decorById } from './decor.js';
import { iesFor } from './ies.js';

export const DISTRIBUTOR_EMAIL = 'contact@archilight.co.nz';
// The demo can't post the enquiry form itself (archilight.nz only accepts its own origin): we copy the list and open the form.
export const ENQUIRY_URL = 'https://archilight.nz/enquiry/';
// Archilight's New Zealand distributor: every product links to its page there.
export const DISTRIBUTOR = { name: 'Wellforces', url: 'https://wellforces.co.nz/collections/archilight' };
const MAILTO_LIMIT = 2000; // common mail-client limit for a mailto: URL
const KITS = SNAPSHOT.kits;

export function trackSegments(run) {
  const twos = Math.floor(run / 2);
  return { twos, ones: Math.round(run - twos * 2) };
}

const line = (role, p, variant, qty, option, note = '') => ({
  role, handle: p.handle, name: p.name, image: p.image, url: p.url, sku: variant?.sku || '', option, qty, note,
});

// A driver: not a listed product, so the line names the load and the distributor sizes it.
const driverLine = (role, name) => ({
  role, handle: '', name, image: '', url: '', sku: '', option: '', qty: 1, note: 'size confirmed by the distributor',
});
const watts = (w) => `${Math.round(w * 10) / 10} W`;

function lightLines(s, layer, role) {
  const cct = MOODS[s.mood].cct;
  const groups = new Map();
  // Starter downlights (shown so the room isn't dark) are not the customer's choice: never quoted.
  if (layer === 'down' && s.pd === false) return [];
  for (const f of s.fixtures.filter((x) => x.layer === layer)) {
    const key = `${f.handle}|${f.beam}`;
    groups.set(key, { f, qty: (groups.get(key)?.qty || 0) + 1 });
  }
  return [...groups.values()].map(({ f, qty }) => {
    const p = productByHandle(f.handle);
    // Track heads are one product per finish; downlights take the finish the customer chose.
    const want = layer === 'track' && p.finishes.length === 1 ? p.finishes[0] : s.finish;
    const v = pickVariant(p, { cct, finish: want, beam: f.beam });
    const finish = v?.finish || (p.finishes.length === 1 ? p.finishes[0] : want);
    const beam = v?.beam ? v.beam.replace(/ Degree$/, '°') : `${f.beam}°`;
    const option = [v?.cct ? `${v.cct}K` : null, finish, beam].filter(Boolean).join(' · ');
    const exact = v && (v.cct == null || v.cct === cct) && (v.finish == null || finishMatches(v.finish, want))
      && (v.beam == null || v.beam.split(/[- ]/).includes(String(f.beam)));
    return line(role, p, v, qty, option, exact ? '' : 'Closest listed variant. The distributor will confirm the exact option.');
  });
}

function trackLines(s) {
  const heads = s.fixtures.filter((f) => f.layer === 'track');
  if (!s.track || !heads.length) return [];
  const run = Math.round(s.track.x1 - s.track.x0);
  const { twos, ones } = trackSegments(run);
  const track = productByHandle(KITS.track.track);
  // Every listed track part is black: say so when the heads are another colour.
  const headFinish = productByHandle(heads[0].handle)?.finishes?.[0] || '';
  const black = headFinish.startsWith('Black') ? '' : ' Track, joiners, feeder and end caps come in black only.';
  const note = `Motion S 48V. Head compatibility confirmed by the distributor.${black}`;
  const out = [];
  if (twos) out.push(line('track', track, pickVariant(track, { len: 200 }), twos, '2 m length', note));
  if (ones) out.push(line('track', track, pickVariant(track, { len: 100 }), ones, '1 m length', twos ? '' : note));
  const part = (h, qty, option) => { const p = productByHandle(h); out.push(line('track', p, p.variants[0], qty, option)); };
  if (twos + ones > 1) part(KITS.track.joiner, twos + ones - 1, 'Straight joiner');
  part(KITS.track.feeder, 1, 'Power feeder');
  part(KITS.track.endcaps, 1, 'End caps (pair)');
  const load = heads.reduce((sum, f) => sum + (productByHandle(f.handle)?.watts || 0), 0);
  out.push(driverLine('track', `48V track driver for ${watts(load)} of heads`));
  return out;
}

function coveLines(s) {
  if (!s.cove) return [];
  // Only the walls that get strip, the same runs the 3D view draws.
  const runs = coveRuns(s.room, s.size);
  const metres = coveMetres(s.room, s.size);
  const perWall = runs.map((r) => Math.ceil(r.len / 2));
  const strip = productByHandle(s.cove.handle);
  const cct = MOODS[s.mood].cct;
  const sv = pickVariant(strip, { cct, len: 100 });
  const profile = productByHandle(KITS.cove.profiles[s.finish] || KITS.cove.profiles[String(s.finish).split(' ')[0]] || KITS.cove.profiles.White);
  const joiner = productByHandle(KITS.cove.joiner);
  const endCap = productByHandle(KITS.cove.endCap);
  const joiners = perWall.reduce((n, k) => n + k - 1, 0);
  const out = [
    line('cove', strip, sv, metres, `${sv?.cct ? `${sv.cct}K · ` : ''}per metre`, `${runs.length === 2 ? 'Two long walls' : `${runs.length} walls`}, ${metres} m in total.`),
    line('cove', profile, profile.variants[0], perWall.reduce((a, b) => a + b, 0), 'VARIO 01 profile, 2 m'),
  ];
  if (joiners) out.push(line('cove', joiner, joiner.variants[0], joiners, 'Straight joiner'));
  out.push(line('cove', endCap, endCap.variants[0], runs.length * 2, 'End cap',
    String(s.finish).startsWith('Black') ? '' : 'Only black end caps are listed, so the distributor will confirm the colour.'));
  out.push(driverLine('cove', strip.wattsPerM ? `LED strip driver for ${watts(metres * strip.wattsPerM)}` : 'LED strip driver'));
  return out;
}

const KIND_LABEL = { pendant: 'Pendant', wall: 'Wall light', table: 'Table lamp', floor: 'Floor lamp' };

function decorLines(s) {
  const cct = MOODS[s.mood].cct;
  const counts = new Map();
  for (const d of s.decor || []) counts.set(d.pid, (counts.get(d.pid) || 0) + 1);
  return [...counts].map(([pid, qty]) => {
    const p = decorById(pid);
    const v = p.variants.find((x) => x.cct === cct) || p.variants[0];
    const got = p.ccts.includes(cct) ? cct : p.ccts.reduce((a, b) => (Math.abs(b - cct) < Math.abs(a - cct) ? b : a));
    const note = got === cct ? '' : `Made in ${p.ccts.map((k) => `${k}K`).join(' / ')} only. The distributor will confirm.`;
    return line('decor', p, v, qty, [KIND_LABEL[p.kind], p.finish, `${got}K`].join(' · '), note);
  });
}

export function buildSchedule(s) {
  return [...lightLines(s, 'down', 'down'), ...lightLines(s, 'track', 'track-head'), ...trackLines(s), ...coveLines(s), ...decorLines(s)];
}

const lineText = (l) => `${l.qty} × ${l.name}${l.sku ? ` [${l.sku}]` : ''}${l.option ? ` (${l.option})` : ''}${l.note ? ` (${l.note})` : ''}`;
export const roomTitle = (s) => `${ROOMS[s.room].label}, ${s.size.length} × ${s.size.width} × ${s.size.height} m`;

// The copied list. `url` (the page with its #p= link) lets the distributor open the same room.
export function scheduleText(s, lines, url = '') {
  return [roomTitle(s), ...lines.map(lineText), ...(url ? [`Open this room: ${url}`] : [])].join('\n');
}

// The list from both modes: one headed section each (sample room, my room photo), empty ones left out.
export function combinedText(sections) {
  return sections.filter((x) => x.lines.length).map((x) => [x.title, ...x.lines.map(lineText)].join('\n')).join('\n\n');
}

const opt = (label, v) => (v && String(v).trim() ? `${label}: ${String(v).trim()}` : null);

function contactLines(s, contact, stats) {
  const room = ROOMS[s.room];
  const { length: L, width: W, height: H } = s.size;
  return [
    opt('Name', contact.name), opt('Email', contact.email), opt('Phone', contact.phone),
    opt('Project', contact.project), opt('Region', contact.region), '',
    `Room: ${room.label} (${L} × ${W} × ${H} m), target ${room.lux} lx, plan estimate ${Math.round(stats.avg)} lx`,
    `Light colour: ${MOODS[s.mood].label} (${MOODS[s.mood].cct}K) · ${s.finish} fittings`, '',
  ];
}

export function enquiryText(s, lines, contact, planUrl, stats) {
  return [
    ...contactLines(s, contact, stats),
    'Product list:', scheduleText(s, lines), '',
    opt('Notes', contact.notes), `Open the plan: ${planUrl}`, '',
    'Estimate only, not a certified lighting calculation.',
  ].filter((x) => x !== null).join('\n');
}

// Full enquiry when it fits a mailto: URL; otherwise a short draft the customer pastes the list into.
export function mailtoUrl(s, lines, contact, planUrl, stats) {
  const room = ROOMS[s.room];
  const subject = `Lighting plan enquiry: ${room.label}, ${s.size.length} × ${s.size.width} m`;
  const head = `mailto:${DISTRIBUTOR_EMAIL}?subject=${encodeURIComponent(subject)}&body=`;
  const full = head + encodeURIComponent(enquiryText(s, lines, contact, planUrl, stats));
  if (full.length <= MAILTO_LIMIT) return full;
  const short = [
    ...contactLines(s, contact, stats), opt('Notes', contact.notes),
    `My product list (${lines.length} lines) from the Archilight planner is pasted below:`, '', '',
  ].filter((x) => x !== null).join('\n');
  return head + encodeURIComponent(short);
}

// For "About this effect": which lights are drawn from their IES file and which are estimated.
export function effectNotes(s) {
  const short = (name) => name.replace(/\s*Tracklight Light/i, '').replace(/\s*(Recessed\s+)?(LED\s+)?Downlights?\b/i, ' downlight').trim();
  const ies = new Set(), estimated = new Set();
  for (const f of s.fixtures) {
    const p = productByHandle(f.handle);
    if (!p) continue;
    const prof = f.layer === 'track' ? iesFor(f.handle, f.beam) : null;
    if (prof) ies.add(`${short(p.name)} ${f.beam}°: KC Lighting IES file ${prof.file}${prof.note ? ` (${prof.note})` : ''}`);
    else estimated.add(`${short(p.name)} ${f.beam}°`);
  }
  for (const d of s.decor || []) { const p = decorById(d.pid); if (p) estimated.add(p.name); }
  return { ies: [...ies], estimated: [...estimated] };
}
