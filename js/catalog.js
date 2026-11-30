// The lights a customer can search for and place in the 3D room. Only products whose 3D look
// matches the real product are listed; others join when their model is added. Pure — no DOM.
import { SNAPSHOT } from './data.js';
import { DECOR_PRODUCTS } from './decor-data.js';
import { GLB_HEADS } from './model-data.js';
import { usable, thumb } from './plan.js';

export const TYPES = {
  down: 'Downlight', head: 'Track light', strip: 'LED strip', pendant: 'Pendant', wall: 'Wall light', table: 'Table lamp', floor: 'Floor lamp',
};
export const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'down', label: 'Downlights', types: ['down'] },
  { key: 'head', label: 'Track lights', types: ['head'] },
  { key: 'pendant', label: 'Pendants', types: ['pendant'] },
  { key: 'wall', label: 'Wall lights', types: ['wall'] },
  { key: 'lamp', label: 'Lamps', types: ['table', 'floor'] },
  { key: 'strip', label: 'LED strip', types: ['strip'] },
];

// What a search can match besides the short name: the full product title, its web handle
// (e.g. "archilight-decorative-aksel-table-lamp"). Variant SKUs are indexed separately.
const keysOf = (...ps) => ps.flatMap((p) => [p.name, p.handle]).filter(Boolean);

const codesOf = (...ps) => ps.flatMap((p) => (p.variants || []).map((v) => v.sku)).filter(Boolean);

export const shortName = (name) => name
  .replace(/\s*(Recessed\s+)?(LED\s+)?Downlights?\b/i, '').replace(/\s*Tracklight Light\b/i, '').replace(/^Alabaster /, '')
  .replace(/\s+-\s+.*$/, '').trim();

// Recessed downlights with lumen data: drawn from their real size and shape.
const downs = SNAPSHOT.downlights.filter((p) => usable(p) && p.mounting === 'Recessed').map((p) => ({
  id: p.handle, type: 'down', name: shortName(p.name), image: thumb(p.image, p.handle), url: p.url,
  handle: p.handle, finishes: p.finishes, keys: keysOf(p), skus: codesOf(p),
}));

// Track heads with a real KC 3D model; finishes sold as separate products become one result.
const families = new Map();
for (const p of SNAPSHOT.trackHeads) {
  const glb = GLB_HEADS[p.handle];
  if (!glb || !usable(p)) continue;
  const fam = families.get(glb.model) || { id: `head:${glb.model}`, type: 'head', name: glb.model, byFinish: {} };
  // One product per finish: the plainest listing (some have long variant names).
  const prev = fam.byFinish[glb.finish];
  if (!prev || p.name.length < prev.name.length) fam.byFinish[glb.finish] = p;
  families.set(glb.model, fam);
}
const heads = [...families.values()].map((f) => {
  const finishes = Object.keys(f.byFinish);
  const rep = f.byFinish.White || f.byFinish[finishes[0]];
  return {
    id: f.id, type: 'head', name: f.name, image: thumb(rep.image, rep.handle), url: rep.url,
    handle: rep.handle, finishes, handleFor: Object.fromEntries(finishes.map((k) => [k, f.byFinish[k].handle])),
    keys: keysOf(...SNAPSHOT.trackHeads.filter((p) => GLB_HEADS[p.handle]?.model === f.name)),
    skus: codesOf(...SNAPSHOT.trackHeads.filter((p) => GLB_HEADS[p.handle]?.model === f.name)),
  };
});

const strips = SNAPSHOT.strips.filter((s) => s.lmPerM).map((s) => ({
  id: s.handle, type: 'strip', name: shortName(s.name), image: thumb(s.image, s.handle), url: s.url, handle: s.handle, finishes: [], keys: keysOf(s), skus: codesOf(s),
}));

const decor = DECOR_PRODUCTS.map((p) => ({
  id: `decor:${p.id}`, type: p.kind, name: shortName(p.name), image: p.image, url: p.url, pid: p.id, finishes: [p.finish], keys: ['Decorative', ...keysOf(p)], skus: codesOf(p),
}));

// Extra type words, so "lamp", "track", "spotlight" or "strip light" find their kind.
const TYPE_WORDS = {
  down: 'downlight downlights recessed', head: 'track tracklight spotlight spot head', strip: 'led strip tape cove',
  pendant: 'pendant hanging ceiling', wall: 'wall sconce', table: 'table lamp lamps', floor: 'floor lamp lamps',
};
// Lower case, punctuation as spaces ("ALD-332102404" -> "ald 332102404").
export const norm = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const squash = (t) => norm(t).replace(/ /g, '');

export const CATALOG = [...downs, ...heads, ...strips, ...decor].map(({ keys = [], skus = [], ...e }) => {
  const words = norm([e.name, TYPES[e.type], TYPE_WORDS[e.type], ...e.finishes, ...keys].join(' '));
  return { ...e, tokens: words.split(' '), text: ` ${words} `, name0: ` ${norm(e.name)} `, codes: skus.map(squash) };
});

const byId = new Map(CATALOG.map((e) => [e.id, e]));
export const entryById = (id) => byId.get(id);
export const headEntryFor = (handle) => heads.find((h) => Object.values(h.handleFor).includes(handle));
export const finishOfHead = (handle) => Object.entries(headEntryFor(handle)?.handleFor || {}).find(([, h]) => h === handle)?.[0];

// The search entries visible in the room (by placed product, any number of them), starter
// downlights included: picking that card makes it the customer's own downlight.
export function inRoomIds(s) {
  const ids = new Set();
  for (const f of s.fixtures) {
    if (f.layer === 'down' && byId.has(f.handle)) ids.add(f.handle);
    if (f.layer === 'track') { const h = headEntryFor(f.handle); if (h) ids.add(h.id); }
  }
  if (s.cove && byId.has(s.cove.handle)) ids.add(s.cove.handle);
  for (const d of s.decor) if (byId.has(`decor:${d.pid}`)) ids.add(`decor:${d.pid}`);
  return ids;
}

// One page of search results: `size` whole cards, the page number clamped to the list.
export function pageOf(list, page, size = 2) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(Math.max(0, Math.floor(Number(page) || 0)), pages - 1);
  const items = list.slice(p * size, p * size + size);
  return { items, page: p, pages, from: items.length ? p * size + 1 : 0, to: p * size + items.length, total: list.length };
}

const ORDER = ['down', 'head', 'pendant', 'wall', 'table', 'floor', 'strip'];

// Every word must match, in any order, case and punctuation ignored: name, full title, type,
// finish or SKU / model code (part of one is enough, with or without its dashes). A query that
// matches nothing as words is also tried as one code ("ald 3321" or "ALD-3321").
// Single letters and short numbers must be complete words, never fragments of SKUs.
// Longer text can be a partial word; plural expansion only matches a whole singular.
const wordHit = (e, w) => e.tokens.some((t) => t === w ||
  (w.length >= 2 && /[a-z]/.test(w) && t.startsWith(w)) ||
  (w.length > 3 && w.endsWith('s') && t === w.slice(0, -1))) ||
  (w.length >= 3 && /\d/.test(w) && e.codes.some((c) => c.includes(w)));
const codeHit = (e, code) => code.length >= 3 && /\d/.test(code) && e.codes.some((c) => c.includes(code));
export function search(query, filter = 'all') {
  const normalized = norm(query);
  const words = normalized.split(' ').filter(Boolean);
  const types = FILTERS.find((f) => f.key === filter)?.types;
  const pool = CATALOG.filter((e) => !types || types.includes(e.type));
  let hits = pool.filter((e) => words.every((w) => wordHit(e, w)));
  const code = squash(query);
  if (!hits.length && code.length >= 3) hits = pool.filter((e) => codeHit(e, code));
  // Name matches first ("aksel" before products that only mention it elsewhere).
  const rank = (e) => (e.name0.trim() === normalized ? -100 : 0) - words.filter((w) => e.name0.split(' ').includes(w)).length;
  return hits.sort((a, b) => rank(a) - rank(b) || ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || a.name.localeCompare(b.name, 'en', { numeric: true }));
}

// Archilight products the search knows about but the 3D room can't show yet (no true-to-life
// model or no light data), so an empty search can say so instead of "nothing found".
const LISTED = new Set(CATALOG.flatMap((e) => [e.handle, ...Object.values(e.handleFor || {})]).filter(Boolean));
const UNLISTED = [...SNAPSHOT.downlights, ...SNAPSHOT.trackHeads, ...SNAPSHOT.strips].filter((p) => !LISTED.has(p.handle))
  .map((p) => ({ name: shortName(p.name), url: p.url,
    tokens: norm(keysOf(p).join(' ')).split(' '), text: ` ${norm(keysOf(p).join(' '))} `, codes: codesOf(p).map(squash) }));
export function notInRoom(query) {
  const words = norm(query).split(' ').filter(Boolean), code = squash(query);
  if (!words.length) return [];
  return UNLISTED.filter((e) => words.every((w) => wordHit(e, w)) || (code.length >= 3 && codeHit(e, code)));
}

// Swatch colours for finish names ("Black and Gold" = black body, gold accent).
const COLOURS = {
  black: '#1b1d1c', white: '#f2f2ee', grey: '#8a8c88', gray: '#8a8c88', gold: '#c9a45c', copper: '#b87333', silver: '#c4c6c8',
  'rose gold': '#d4a39a', chrome: '#dfe2e4', 'gun black': '#3a3c3e', red: '#b3312c', green: '#5f7d5a', yellow: '#e2c14a',
  'stone white': '#efe9df', 'sage green': '#9aa58c', 'dark grey': '#4a4c4a',
};
export function swatch(finish) {
  const [a, b] = String(finish).toLowerCase().split(' and ');
  const c1 = COLOURS[a] || '#ccc', c2 = b ? COLOURS[b] || c1 : c1;
  return c1 === c2 ? c1 : `linear-gradient(135deg, ${c1} 50%, ${c2} 50%)`;
}
