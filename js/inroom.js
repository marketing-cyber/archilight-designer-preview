// The "In this room" list: one row per product the customer can see in the 3D room, starter
// downlights included (shown, never quoted). Pure: no DOM.
import * as P from './plan.js';
import * as D from './decor.js';
import * as S from './scheme.js';
import * as C from './catalog.js';

// "4 heads on a 4 m track"
export function trackInfo(s) {
  const n = s.fixtures.filter((f) => f.layer === 'track').length;
  if (!s.track || !n) return '';
  const run = Math.round((s.track.x1 - s.track.x0) * 10) / 10;
  return `${n} head${n === 1 ? '' : 's'} on a ${run} m track`;
}

// Rows in list order. A downlight row is the customer's pick (`key: 'down'`) or, while they
// have not picked one, the starter row (`key: 'starter'`: − / + and a typed count, minimum 1;
// "Remove downlights", no finishes, not quoted). With no downlights at all (she removed them)
// it is the "No downlights" row (`key: 'none'`, qty 0).
export function pickRows(s) {
  const out = [];
  const downs = s.fixtures.filter((f) => f.layer === 'down');
  if (downs.length) {
    const p = P.productByHandle(downs[0].handle);
    const row = { type: 'down', name: C.shortName(p.name), image: P.thumb(p.image, p.handle), url: p.url, qty: downs.length };
    out.push(s.pd ? { ...row, key: 'down', finishes: p.finishes, finish: s.finish } : { ...row, key: 'starter', starter: true, finishes: [] });
  } else {
    // No downlights at all (she removed them): a small row to add starters back or choose one.
    out.push({ key: 'none', type: 'none', none: true, name: 'No downlights', qty: 0, finishes: [] });
  }
  const heads = s.fixtures.filter((f) => f.layer === 'track');
  if (heads.length) {
    const p = P.productByHandle(heads[0].handle);
    const fam = C.headEntryFor(p.handle);
    out.push({ key: 'head', type: 'head', name: fam?.name || C.shortName(p.name), image: P.thumb(p.image, p.handle), url: p.url, qty: heads.length, finishes: fam?.finishes || [], finish: C.finishOfHead(p.handle), note: trackInfo(s) });
  }
  if (s.cove) {
    const p = P.productByHandle(s.cove.handle);
    out.push({ key: 'strip', type: 'strip', name: C.shortName(p.name), image: P.thumb(p.image, p.handle), url: p.url, qty: null, metres: P.coveMetres(s.room, s.size), finishes: [] });
  }
  const seen = new Map();
  for (const d of s.decor) {
    if (!D.decorById(d.pid)) continue;
    if (!seen.has(d.pid)) seen.set(d.pid, []);
    seen.get(d.pid).push(d);
  }
  for (const [pid, items] of seen) {
    const p = D.decorById(pid);
    out.push({ key: `decor:${pid}`, type: p.kind, pid, name: C.shortName(p.name), image: p.image, url: p.url, qty: items.length, finishes: [], finish: p.finish, items });
  }
  return out;
}

// True when the list holds something the customer chose (so there is a quote and "Remove all").
export const hasPicks = (rows) => rows.some((r) => !r.starter && !r.none);

// What the list shows, per kind: { down, track, strip, 'decor:<pid>' }. A strip counts as 1.
export function listedCounts(s) {
  const out = { down: 0, track: 0, strip: 0 };
  for (const r of pickRows(s)) {
    if (r.type === 'down' || r.type === 'none') out.down += r.qty;
    else if (r.type === 'head') out.track += r.qty;
    else if (r.type === 'strip') out.strip += 1;
    else out[r.key] = (out[r.key] || 0) + r.qty;
  }
  return out;
}

// What the 3D room draws (view3d.js reads sceneInputs), in the same shape as listedCounts.
export function visibleCounts(s) {
  const inp = P.sceneInputs(s);
  const out = { down: inp.down.length, track: inp.heads.length, strip: inp.coveLmPerM > 0 && inp.coveRuns.length ? 1 : 0 };
  for (const d of inp.decor) if (D.decorById(d.pid)) out[`decor:${d.pid}`] = (out[`decor:${d.pid}`] || 0) + 1;
  return out;
}

// A state opened from a link: downlights the customer didn't choose (old links' automatic grid,
// or none at all) become starters, at the count she set for the room (`starterCounts`) if any.
export function fromLink(state) {
  const st = { ...state, uses: [] };
  return st.pd ? st : S.starterDownlights(st);
}
