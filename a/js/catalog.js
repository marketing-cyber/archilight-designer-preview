// The lights a customer can search for: the KC M7 Micro 48V track range only (js/m7/catalog.js),
// one card per family. Pure: no DOM.
import { FAMILIES } from './m7/catalog.js';
import { FINISH_COLOURS } from './m7/models3d.js';

export const TYPES = {
  spot: 'Spotlight', linear: 'Linear light', pendant: 'Pendant', wallwasher: 'Wall washer', other: 'Other light',
};
export const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'spot', label: 'Spotlights', types: ['spot'] },
  { key: 'linear', label: 'Linear', types: ['linear'] },
  { key: 'pendant', label: 'Pendants', types: ['pendant'] },
  { key: 'wallwasher', label: 'Wall wash', types: ['wallwasher'] },
  { key: 'other', label: 'Other', types: ['other'] },
];

// Extra type words, so "spot", "hanging" or "wall washer" find their kind.
const TYPE_WORDS = {
  spot: 'spot spotlight spotlights adjustable downlight downlights down track light', linear: 'linear bar line strip', pendant: 'pendant pendants hanging drop',
  wallwasher: 'wall washer wallwasher wash', other: 'light downlight',
};
// Lower case, punctuation as spaces ("17.027A01000" -> "17 027a01000").
export const norm = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const squash = (t) => norm(t).replace(/ /g, '');

// The model a card adds: the first one with an order code (some catalogue models have none yet).
export const defaultVariant = (f) => f.variants.find((v) => v.code) || f.variants[0];
const facts = (f, v = defaultVariant(f)) => {
  const watts = [...new Set(f.variants.map((x) => x.watts))];
  return { watts, model: v.model, code: v.code, variant: v, matched: false };
};

export const CATALOG = FAMILIES.map((f) => {
  const finishes = [...new Map(f.variants.flatMap((v) => v.finishes).map((x) => [x.code, x])).values()];
  const words = norm([f.name, TYPES[f.type], TYPE_WORDS[f.type], ...finishes.map((x) => x.name)].join(' '));
  const codes = f.variants.flatMap((v) => [v.model, v.code]).filter(Boolean).map(squash);
  return {
    id: f.id, type: f.type, name: f.name, family: f, finishes, ...facts(f),
    // Every model's code squashed, so a code search can keep the model it matched.
    variantCodes: f.variants.map((v) => ({ v, codes: [v.model, v.code].filter(Boolean).map(squash) })),
    tokens: words.split(' '), name0: ` ${norm(f.name)} `, codes,
  };
});

const byId = new Map(CATALOG.map((e) => [e.id, e]));
export const entryById = (id) => byId.get(id);

// Families on a track in the room, so their cards show "In room".
export const inRoomIds = (L) => new Set(L.lights.map((l) => l.family));

// One page of search results: `size` whole cards, the page number clamped to the list.
export function pageOf(list, page, size = 2) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(Math.max(0, Math.floor(Number(page) || 0)), pages - 1);
  const items = list.slice(p * size, p * size + size);
  return { items, page: p, pages, from: items.length ? p * size + 1 : 0, to: p * size + items.length, total: list.length };
}

const ORDER = ['spot', 'linear', 'pendant', 'wallwasher', 'other'];

// Every word must match, in any order: name, type or finish (start of a word is enough), or part
// of a model or order code (3+ characters with a digit). A query that matches nothing as words is
// also tried as one code ("pa 0004" or "17.027A01000").
const wordHit = (e, w) => e.tokens.some((t) => t === w || (w.length >= 2 && /[a-z]/.test(w) && t.startsWith(w))
  || (w.length > 3 && w.endsWith('s') && t === w.slice(0, -1)))
  || (w.length >= 3 && /\d/.test(w) && e.codes.some((c) => c.includes(w)));
const codeHit = (e, code) => code.length >= 3 && /\d/.test(code) && e.codes.some((c) => c.includes(code));
const DIM_WORD = /^(dim|dims|dimmable|dimmer|dimmers|dimming|dali|dali2|casambi|triac|phase|0 ?10v|1 ?10v|dimmed)$/;
export const isDimQuery = (q) => norm(q).split(' ').some((w) => DIM_WORD.test(w));
// A colour temperature in the query ("3000K", "3000 k", "2700"): only families that come in it.
const CCT_WORD = /^(2[2-9]\d\d|[3-5]\d\d\d|6[0-5]\d\d)k?$/;
export function search(query, filter = 'all') {
  let normalized = norm(query);
  let words = normalized.split(' ').filter(Boolean);
  // Dimming words: every light can be asked for with dimming (the catalogue has no dimming data), so
  // they do not narrow the list; the planner shows a note instead (dimNote).
  if (words.some((w) => DIM_WORD.test(w))) { words = words.filter((w) => !DIM_WORD.test(w)); normalized = words.join(' '); }
  const ccts = words.filter((w) => CCT_WORD.test(w)).map((w) => Number(w.replace('k', '')));
  if (ccts.length) {
    words = words.filter((w, i) => !CCT_WORD.test(w) && !(w === 'k' && CCT_WORD.test(words[i - 1] || '')));
    normalized = words.join(' ');
  }
  const types = FILTERS.find((f) => f.key === filter)?.types;
  const pool = CATALOG.filter((e) => (!types || types.includes(e.type)) && ccts.every((k) => e.family.variants.some((v) => v.cct?.includes(k))));
  if (ccts.length && !words.length) return pool.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || a.family.page - b.family.page);
  let hits = pool.filter((e) => words.every((w) => wordHit(e, w)));
  const code = squash(query);
  if (!hits.length && code.length >= 3) hits = pool.filter((e) => codeHit(e, code));
  // A model or order code that names one model: the card shows and adds that model.
  const pins = [code, ...words].filter((w) => w.length >= 3 && /\d/.test(w));
  hits = hits.map((e) => {
    const m = e.variantCodes.find((x) => pins.some((w) => x.codes.some((c) => c.includes(w))));
    return m && e.family.variants.length > 1 ? { ...e, model: m.v.model, code: m.v.code, variant: m.v, matched: true } : e;
  });
  const rank = (e) => (e.name0.trim() === normalized ? -100 : 0) - words.filter((w) => e.name0.split(' ').includes(w)).length;
  return hits.sort((a, b) => rank(a) - rank(b) || ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || a.family.page - b.family.page);
}

// Swatch colour for a finish code (the 3D model's colour).
// F01 / F02: the Soar floor lamp's matte white and black.
const LAMP_COLOURS = { F01: '#f2f1ec', F02: '#1c1c1c' };
export const swatch = (code) => FINISH_COLOURS[code] || LAMP_COLOURS[code] || '#ccc';
