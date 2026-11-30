// Browse Archilight lights in a 3D room: pick a room on the left, search for a light on the right,
// see it in the room in the middle, and send the list for a quote.
import { ROOMS } from './rooms.js';
import * as P from './plan.js';
import * as D from './decor.js';
import * as S from './scheme.js';
import * as C from './catalog.js';
import { pickRows, hasPicks, trackInfo, fromLink } from './inroom.js';
import { furnitureFor, wallFeatures } from './furniture.js';
import { buildSchedule, scheduleText, DISTRIBUTOR, ENQUIRY_URL } from './schedule.js';
import { encodeState, decodeState } from './state.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const HISTORY = 40;
const narrow = () => window.matchMedia('(max-width: 760px)').matches;

const app = {
  state: null, selected: null, notices: [], day: false, lightsOn: true, inCeiling: false,
  query: '', filter: 'all', page: 0,
  view3d: null, view3dFailed: false, history: [],
  copyMsg: '', copyOk: false, copyText: '', formBlocked: false,
  moveFrame: 0, toastTimer: 0, dragStart: null, sliderStart: null,
};

const furniture = (s = app.state) => furnitureFor(s.room, s.size);

function exists(ref) {
  if (!ref) return false;
  return ref.type === 'decor' ? app.state.decor.some((d) => d.id === ref.id) : app.state.fixtures.some((f) => f.id === ref.id);
}

// Every change goes through here; `prev` is what Undo returns to.
function commit(next, notices = [], { record = true, prev = app.state } = {}) {
  if (record && prev && prev !== next) {
    app.history.push(prev);
    if (app.history.length > HISTORY) app.history.shift();
  }
  next = P.keepClearOfTrack(next);
  next = D.clearLamps(next, furniture(next));
  app.state = next;
  app.notices = notices;
  if (!exists(app.selected)) app.selected = null;
  app.copyMsg = ''; app.copyText = ''; app.formBlocked = false;
  try { history.replaceState(null, '', `#p=${encodeState(next)}`); } catch { /* some frames block history */ }
  render();
}

function undo() {
  const prev = app.history.pop();
  if (!prev) return;
  commit(prev, [], { record: false });
  toast('Undone.');
}

// ---- Room states ---------------------------------------------------------------------------------

// A room before the customer picks anything: lit by starter downlights (never quoted), so it
// never opens empty or dim.
function emptyRoom(room, prefs = {}) {
  const r = ROOMS[room];
  return S.starterDownlights({
    ...P.defaultState(), room, size: { length: r.size[0], width: r.size[1], height: r.size[2] }, uses: [], ...prefs,
    edited: true, fixtures: [], track: null, cove: null, decor: [], layers: { track: false, cove: false }, downModel: null, headModel: null, pd: false,
  });
}

// Another room, keeping the customer's lights (each placed where it goes in the new room).
// Notices (e.g. the light is too small for the new room) come back with the state.
function moveToRoom(room, from) {
  const notices = [];
  // Starter counts and "no downlights" are kept per room: the new room opens at its own count,
  // or with no downlights if she removed them there.
  let st = emptyRoom(room, { mood: from.mood, finish: from.finish, starterCounts: from.starterCounts, noDown: from.noDown });
  const downs = from.fixtures.filter((f) => f.layer === 'down');
  if (from.pd && downs.length) {
    // A picked downlight travels, as before; it lights a room she had emptied too.
    const r = S.restyleDownlights(st, downs[0].handle);
    st = S.clearNoDown({ ...r.state, pd: true });
    notices.push(...r.notices);
  }
  const head = from.fixtures.find((f) => f.layer === 'track');
  if (head) {
    const r = P.setLayer({ ...st, headModel: head.handle }, 'track', true);
    st = r.state;
    notices.push(...r.notices);
  }
  if (from.cove) st = { ...st, cove: { ...from.cove }, layers: { ...st.layers, cove: true } };
  for (const d of from.decor) st = D.addDecor(st, d.pid, furniture(st)).state;
  return { state: st, notices };
}

// ---- Placing a light from the search ---------------------------------------------------------------

function place(entry) {
  const s = app.state;
  if (entry.type === 'down') {
    const p = P.productByHandle(entry.handle);
    // The room's finish, else the closest one that starts with it ("White and White", then any
    // "White and ..."), else White, else the first.
    const base = s.finish.split(' and ')[0];
    const finish = p.finishes.includes(s.finish) ? s.finish
      : p.finishes.find((f) => f === `${base} and ${base}`) || p.finishes.find((f) => f.startsWith(`${base} `))
        || (p.finishes.includes('White') ? 'White' : p.finishes[0]);
    // A starter count she set in this room is kept for the new model (S.pickDownlight).
    const r = S.pickDownlight({ ...s, finish }, entry.handle);
    // The product card would cover the room: it opens from the list-row picture or by clicking
    // the light in the room instead.
    app.selected = null;
    const n = r.state.fixtures.filter((f) => f.layer === 'down').length;
    commit(r.state, r.notices);
    if (r.kept) return toast(`${entry.name} added. Kept your ${n} downlight${n === 1 ? '' : 's'}.`);
    return toast(`${entry.name} added: ${n} downlight${n === 1 ? '' : 's'}.`);
  }
  if (entry.type === 'head') {
    const current = s.fixtures.find((f) => f.layer === 'track');
    const finish = current ? C.finishOfHead(current.handle) : null;
    const handle = entry.handleFor[finish] || entry.handleFor.White || entry.handle;
    const next = current ? P.setHeadModel(s, handle) : P.setLayer({ ...s, headModel: handle }, 'track', true).state;
    app.selected = null;
    commit(next);
    if (current) return toast(`The track now has ${entry.name} heads.`);
    const t = trackInfo(next);
    return toast(t ? `${entry.name} added: ${t}.` : `${entry.name} added on a track along the back wall.`);
  }
  if (entry.type === 'strip') {
    commit({ ...s, cove: { handle: entry.handle }, layers: { ...s.layers, cove: true }, edited: true });
    return toast('LED strip added, hidden along the top of the walls.');
  }
  const r = D.addDecor(s, entry.pid, furniture());
  if (!r.id) return undefined;
  app.selected = { type: 'decor', id: r.id };
  commit(r.state);
  return toast(`${C.TYPES[entry.type]} added. Drag it in the room to move it.`);
}

// ---- What the customer has chosen: one row per product ----------------------------------------------

// The light level is a point calculation: worked out once per state.
const summaries = new WeakMap();
function lightSummary(s = app.state) {
  if (!summaries.has(s)) summaries.set(s, P.lightSummary(s));
  return summaries.get(s);
}

// One row per product seen in the room (see inroom.js); downlight rows have − / + (minimum 1).
const picks = () => pickRows(app.state);

function removePick(key) {
  const s = app.state;
  if (key === 'none') return undefined;
  app.selected = null;
  // "Remove all downlights" (starter or picked row): every downlight goes, starters included.
  if (key === 'down' || key === 'starter') {
    commit(S.removeDownlights(s));
    return toast('Removed all downlights. Undo to bring them back.');
  }
  if (key === 'head') return commit(P.setLayer(s, 'track', false).state);
  if (key === 'strip') return commit({ ...s, cove: null, layers: { ...s.layers, cove: false } });
  const pid = key.slice('decor:'.length);
  return commit({ ...s, decor: s.decor.filter((d) => d.pid !== pid) });
}

const MAX_COUNT = S.MAX_COUNT;

// Set a product's quantity (− / + or typed); 0 removes it. Downlight rows (starter or picked)
// stay at 1 or more: only "Remove all downlights" takes them to zero.
const isDownRow = (row) => row.key === 'starter' || row.key === 'down';
function setCount(key, n) {
  const row = picks().find((x) => x.key === key);
  if (!row || row.none || !Number.isFinite(n)) return render();
  n = Math.min(MAX_COUNT, Math.round(n));
  if (isDownRow(row)) n = Math.max(1, n);
  if (n === row.qty) return render();
  return stepPick(key, n - row.qty);
}

function stepPick(key, delta) {
  const s = app.state;
  const row = picks().find((x) => x.key === key);
  if (!row || row.none) return undefined;
  // A slip of − never takes the room dark: 1 at least. Zero is "Remove all downlights".
  if (isDownRow(row) && row.qty + delta < 1) return toast('At least 1 downlight. To take them all out, use Remove all downlights.', { see: false });
  if (row.starter) {
    // The count is kept for this room.
    if (row.qty + delta > MAX_COUNT) return toast(`Up to ${MAX_COUNT} here.`);
    return commit(S.setStarterCount(s, row.qty + delta));
  }
  if (row.qty + delta < 1) return removePick(key);
  if (key === 'down' || key === 'head') {
    if (row.qty + delta > MAX_COUNT) return toast(`Up to ${MAX_COUNT} here.`);
    // Old links may hold a few task downlights too (see S.setLayerTotal). Any count the room
    // started with can go up or down (no 1 to 24 clamp).
    return commit(S.setLayerTotal(s, key === 'down' ? 'down' : 'track', row.qty + delta, furniture()));
  }
  let st = s;
  let id = null;
  for (let i = 0; i < Math.abs(delta); i++) {
    const items = st.decor.filter((d) => d.pid === row.pid);
    if (delta > 0) { const r = D.duplicateDecor(st, items[items.length - 1].id, furniture()); st = r.state; id = r.id || id; }
    else st = D.removeDecor(st, items[items.length - 1].id);
  }
  if (id) app.selected = { type: 'decor', id };
  return commit(st);
}

function setFinish(key, finish) {
  const s = app.state;
  if (key === 'down') return commit({ ...s, finish });
  if (key === 'head') {
    const head = s.fixtures.find((f) => f.layer === 'track');
    const handle = C.headEntryFor(head.handle)?.handleFor[finish];
    if (handle) return commit(P.setHeadModel(s, handle));
  }
  return undefined;
}

// ---- Rendering -------------------------------------------------------------------------------------

function render() { keepFocus(() => { renderSpace(); renderShop(); }); renderStage(); }

// Rendering replaces buttons: give focus back to the same control, found by its data-* identity.
const FOCUS_KEYS = ['room', 'filter', 'entry', 'page', 'remove', 'step', 'pick', 'finish', 'card', 'action'];
function keepFocus(fn) {
  const el = document.activeElement;
  const keys = el && el !== document.body && el.closest('#shop') && FOCUS_KEYS.filter((k) => el.dataset[k] !== undefined);
  const inList = Boolean(el?.closest?.('#shop-list'));
  fn();
  if (!keys?.length || document.activeElement === el && el.isConnected) return;
  const sel = `${el.tagName.toLowerCase()}${keys.map((k) => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join('')}`;
  // A removed row's button is gone: focus moves to the "In this room" heading.
  ($('#shop').querySelector(sel) || (inList ? $('#chosen-heading') : null))?.focus();
}

const step = (n, label, id) => `<h2 class="step-heading" id="${id}"><span class="step-number">${n}</span><span>${label}</span></h2>`;

function renderSpace() {
  const s = app.state;
  if (!$('#room-grid')) {
    $('#space').innerHTML = `
      <h1>See the light <em>in a sample room.</em></h1>
      <p class="lede">Pick a room, then find a light to try.</p>
      ${step(1, 'Room', 'room-heading')}
      <div class="room-grid" id="room-grid" role="group" aria-labelledby="room-heading">${Object.entries(ROOMS).map(([k, r]) => `<button type="button" class="room-button" data-room="${k}" aria-pressed="false">${esc(r.label)}</button>`).join('')}</div>`;
  }
  for (const b of $('#room-grid').querySelectorAll('[data-room]')) b.setAttribute('aria-pressed', String(b.dataset.room === s.room));
}

const swatches = (row) => (row.finishes.length > 1 ? `<span class="swatches" role="group" aria-label="Finish">${row.finishes.map((f) => `<button type="button" class="swatch" data-finish="${esc(f)}" data-pick="${esc(row.key)}" aria-pressed="${f === row.finish}" title="${esc(f)}" aria-label="${esc(f)}" style="background:${C.swatch(f)}"></button>`).join('')}</span>` : '');

const stepper = (row, min) => `<span class="stepper"><button type="button" data-step="-1" data-pick="${esc(row.key)}" aria-label="One fewer">−</button><input type="number" inputmode="numeric" min="${min}" max="${MAX_COUNT}" name="count" data-pick="${esc(row.key)}" value="${row.qty}" aria-label="How many"><button type="button" data-step="1" data-pick="${esc(row.key)}" aria-label="One more">+</button></span>`;

const removeDown = (key) => `<button type="button" class="link" data-remove="${key}" aria-label="Remove all downlights">Remove all downlights</button>`;

// Starter downlights light the room until the customer picks a downlight: shown, never quoted.
// − / + sets how many (1 at least); "Remove all downlights" takes them all out.
function starterRow(row) {
  return `<li class="row is-starter">
    <button type="button" class="row-pic" data-card="down" aria-label="See ${esc(row.name)} up close"><img src="${esc(row.image)}" alt="" width="56" height="56" loading="lazy"></button>
    <div class="row-text">
      <p class="row-name"><a href="${esc(row.url)}" target="_blank" rel="noopener">${esc(row.name)}</a> <span class="row-tag">Starter downlight</span></p>
      <p class="muted small row-note">Not on your quote. Pick a model to choose your own.</p>
      <p class="row-actions">${stepper(row, 1)}<button type="button" class="secondary" data-action="choose-down">Choose a downlight</button>${removeDown('starter')}</p>
    </div>
  </li>`;
}

// No downlights in the room (she removed them): add the starters back or choose one.
function noneRow() {
  return `<li class="row is-starter is-none">
    <div class="row-text">
      <p class="row-name">No downlights</p>
      <p class="row-actions"><button type="button" class="secondary" data-action="add-starters">Add starter downlights</button><button type="button" class="secondary" data-action="choose-down">Choose a downlight</button></p>
    </div>
  </li>`;
}

function pickRow(row) {
  if (row.none) return noneRow();
  if (row.starter) return starterRow(row);
  const qty = row.type === 'strip' ? `<span class="qty">${row.metres} m</span>`
    : stepper(row, row.key === 'down' ? 1 : 0);
  const pic = `<img src="${esc(row.image)}" alt="" width="56" height="56" loading="lazy">`;
  return `<li class="row">
    ${row.key === 'down' || row.key === 'head' ? `<button type="button" class="row-pic" data-card="${row.key}" aria-label="See ${esc(row.name)} up close">${pic}</button>` : pic}
    <div class="row-text">
      <p class="row-name"><a href="${esc(row.url)}" target="_blank" rel="noopener">${esc(row.name)}</a></p>
      <p class="why">${esc(C.TYPES[row.type])}${row.finish ? ` · ${esc(row.finish)}` : ''}</p>
      ${swatches(row)}
      ${row.note ? `<p class="muted small row-note">${esc(row.note)}</p>` : ''}
      <p class="row-actions">${qty}${row.key === 'down' ? removeDown('down') : `<button type="button" class="link" data-remove="${esc(row.key)}">Remove</button>`}</p>
    </div>
  </li>`;
}

const ICON = {
  prev: '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m14 6-6 6 6 6"/></svg>',
  next: '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m10 6 6 6-6 6"/></svg>',
  check: '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m5 12 4 4L19 6"/></svg>',
};

function resultCard(e, inRoom) {
  return `<button type="button" class="result${inRoom ? ' is-in-room' : ''}" data-entry="${esc(e.id)}">
      ${inRoom ? `<span class="result-marker">${ICON.check}<span class="sr">In room</span></span>` : ''}
      <span class="result-photo"><img src="${esc(e.image)}" alt="" loading="lazy" width="120" height="120"></span>
      <span class="result-text"><small>${esc(C.TYPES[e.type])}</small><span>${esc(e.name)}</span></span>
    </button>`;
}

// Product photos carry wide white (or clear) margins: a small downlight can fill a fifth of the
// frame. Each card photo is zoomed so the product fills most of the box without being cropped.
// Measured once per image on a small canvas; a photo that cannot be read keeps zoom 1.
const photoZoom = new Map();
function fitPhoto(img) {
  const apply = (z) => img.style.setProperty('--zoom', String(z));
  if (photoZoom.has(img.src)) return apply(photoZoom.get(img.src));
  const run = () => {
    let z = 1;
    try {
      const w0 = img.naturalWidth, h0 = img.naturalHeight, k = 64 / Math.max(w0, h0);
      const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.drawImage(img, 0, 0, w, h);
      const px = cx.getImageData(0, 0, w, h).data;
      const bg = px.slice(0, 4);
      let x0 = w, x1 = -1, y0 = h, y1 = -1;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const d = Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]) + Math.abs(px[i + 3] - bg[3]);
          if (d > 36) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        }
      }
      if (x1 >= 0) {
        // The product's reach from the centre, as a share of the (contained, square) box.
        const s = Math.max(w, h);
        const reach = Math.max(w / 2 - x0, x1 + 1 - w / 2, 0) / (s / 2);
        const reachY = Math.max(h / 2 - y0, y1 + 1 - h / 2, 0) / (s / 2);
        z = Math.min(1.8, Math.max(1, 0.9 / Math.max(reach, reachY, 0.01)));
        z = Math.round(z * 100) / 100;
      }
    } catch { z = 1; }
    photoZoom.set(img.src, z);
    apply(z);
  };
  if (img.complete && img.naturalWidth) return run();
  img.addEventListener('load', run, { once: true });
  return undefined;
}

// Search results: two whole cards per page, arrows either side. Paging only swaps the cards,
// so the arrow keeps focus.
function renderResults() {
  const list = C.search(app.query, app.filter);
  const box = $('#results');
  $('#search-status').textContent = list.length
    ? `${list.length} matching light${list.length === 1 ? '' : 's'} in the 3D room.`
    : 'No matching lights in the 3D room.';
  if (!list.length) {
    const other = C.notInRoom(app.query);
    const note = other.length
      ? ` ${other.length === 1 ? `<a href="${esc(other[0].url)}" target="_blank" rel="noopener">${esc(other[0].name)}</a> is` : `${other.length} matching lights are`} in the Archilight range but can't be shown in the 3D room yet${other.length === 1 ? '' : ` (${other.slice(0, 3).map((o) => `<a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.name)}</a>`).join(', ')}${other.length > 3 ? '…' : ''})`}.`
      : '';
    box.innerHTML = `<p class="muted empty-results">No lights in the 3D room match “${esc(app.query)}”.${note} Try another word, or <button type="button" class="link" data-action="clear-search">show all</button>.</p>`;
    return;
  }
  if (!$('#results-strip')) {
    // No separate count line: "Showing 1–2 of 127" below the cards gives the total.
    box.innerHTML = `<div class="results-carousel" role="region" aria-label="Light search results">
        <button type="button" class="icon-button" data-page="-1" aria-label="Previous lights" title="Previous lights">${ICON.prev}</button>
        <div class="results-page" id="results-strip"></div>
        <button type="button" class="icon-button" data-page="1" aria-label="Next lights" title="Next lights">${ICON.next}</button>
      </div>
      <p class="results-position"></p>`;
  }
  const pg = C.pageOf(list, app.page);
  app.page = pg.page;
  const inRoom = C.inRoomIds(app.state);
  $('#results-strip').innerHTML = pg.items.map((e) => resultCard(e, inRoom.has(e.id))).join('');
  for (const img of $('#results-strip').querySelectorAll('.result-photo img')) fitPhoto(img);
  const prev = box.querySelector('[data-page="-1"]'), next = box.querySelector('[data-page="1"]');
  // aria-disabled, not disabled: an arrow that reaches the end keeps focus; onClick ignores it.
  prev.setAttribute('aria-disabled', String(pg.page === 0));
  next.setAttribute('aria-disabled', String(pg.page >= pg.pages - 1));
  box.querySelector('.results-position').textContent = pg.from === pg.to ? `Showing ${pg.from} of ${pg.total}` : `Showing ${pg.from}–${pg.to} of ${pg.total}`;
}

// A downlight or track head seen from above shows only its back: this card shows the real product.
function fixtureCard(f) {
  const p = P.productByHandle(f.handle);
  const isDown = f.layer === 'down';
  const finish = isDown ? app.state.finish : C.finishOfHead(p.handle) || p.finishes[0];
  const facts = [
    [isDown ? 'Downlight' : 'Track light', p.mounting || null],
    p.watts ? `${p.watts} W` : null,
    p.lm ? `${p.lm} lm` : null,
    p.beams?.length ? `Beam ${p.beams.map((b) => `${b}°`).join(' / ')}` : null,
    finish,
  ].flat().filter(Boolean);
  return `<div class="editor product-card">
    <img src="${esc(P.thumb(p.image, p.handle))}" alt="" width="140" height="140">
    <div>
      <p class="editor-name">${esc(C.shortName(p.name))}</p>
      <p class="facts">${facts.map(esc).join(' · ')}</p>
      <p class="muted small">${isDown ? 'Seen from the room, a downlight shows only its trim. This is the product itself.' : 'The light in the room is this model.'}</p>
      <div class="actions"><a class="text-link" href="${esc(p.url)}" target="_blank" rel="noopener">Product page ↗</a><button type="button" data-action="deselect">Done</button></div>
    </div>
  </div>`;
}

function editorHtml() {
  const ref = app.selected;
  if (ref?.type === 'fixture') {
    const f = app.state.fixtures.find((x) => x.id === ref.id);
    return f ? fixtureCard(f) : '';
  }
  if (ref?.type !== 'decor') return '';
  const d = app.state.decor.find((x) => x.id === ref.id);
  const p = D.decorById(d.pid);
  const range = D.heightRange(p, d.face, app.state.size);
  if (!(range[1] > range[0])) return '';
  const label = d.face === 'ceiling' ? 'Hanging height' : 'Height on the wall';
  return `<div class="editor">
    <img src="${esc(p.image)}" alt="" width="64" height="64">
    <div>
      <p class="editor-name">${esc(C.shortName(p.name))}</p>
      <label>${label}<span class="range-row"><input type="range" name="decor-h" min="${range[0]}" max="${range[1]}" step="0.05" value="${d.h}"><output>${d.h.toFixed(2)} m</output></span></label>
      <div class="actions"><button type="button" data-action="deselect">Done</button></div>
    </div>
  </div>`;
}

function renderEditor() {
  const html = editorHtml();
  const el = $('#stage-editor');
  el.innerHTML = html;
  el.hidden = !html;
}

// The room's estimated light level, once, above the products: a big number, the target and the
// standard in the room's own words, and how the light reads.
function lightSummaryHtml() {
  const l = lightSummary();
  if (!l) return '<div class="light-summary"><p class="light-summary-none">Estimate unavailable</p></div>';
  return `<div class="light-summary">
      <p class="light-summary-label">Estimated average light level</p>
      <p class="light-summary-value"><span>${l.lux}</span> <span class="light-summary-unit">lx</span></p>
      ${l.reference ? `<p class="light-summary-reference">${esc(l.reference)}</p>` : ''}
      <p class="light-summary-status ${l.ok ? 'is-ok' : 'is-warning'}">${esc(l.status)}</p>
      ${l.patches ? `<p class="light-summary-status is-warning light-summary-patches">${esc(l.patches)}</p>` : ''}
    </div>`;
}

function renderShop() {
  const rows = picks();
  const chosen = hasPicks(rows);
  const count = rows.filter((r) => !r.none).length;
  const focused = document.activeElement?.id === 'search';
  if (!$('#search')) {
    $('#shop-search').innerHTML = `
      ${step(2, 'Find a light', 'find-heading')}
      <label class="search"><span class="sr">Search Archilight lights</span><input id="search" type="search" placeholder="Search by name or SKU" autocomplete="off"></label>
      <div class="filter-tags" role="group" aria-label="Light type">${C.FILTERS.map((f) => `<button type="button" class="filter-tag" data-filter="${f.key}" aria-pressed="false"><span>${f.label}</span></button>`).join('')}</div>
      <div id="search-status" class="sr" role="status" aria-live="polite" aria-atomic="true"></div><div id="results"></div>`;
  }
  for (const b of $('#shop-search').querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed', String(b.dataset.filter === app.filter));
  renderResults();
  if (focused) $('#search').focus();
  renderEditor();
  $('#shop-list').innerHTML = `${app.notices.map((n) => `<p class="notice">${esc(n)}</p>`).join('')}
    <div class="section-heading">
      <h2 class="step-heading" id="chosen-heading" tabindex="-1"><span class="step-number">3</span><span>In this room</span>${count ? `<span class="count-badge">${count}</span>` : ''}</h2>
      ${chosen ? '<button type="button" class="link" data-action="clear-all">Remove all</button>' : ''}
    </div>
    ${lightSummaryHtml()}
    ${rows.length ? `<ul class="picks">${rows.map(pickRow).join('')}</ul>` : ''}
    ${chosen ? '' : '<p class="muted">Pick a light to start your list.</p>'}
    ${chosen ? `<button type="button" class="primary wide" data-action="quote">Ask for a quote</button>
      <p class="muted small">We copy your list and open the Archilight enquiry form in a new tab. Paste the list in and send it. Nothing is sent until you do.</p>` : ''}
    ${app.copyMsg ? `<p class="${app.copyOk ? 'ok-msg' : 'field-msg'}" role="status">${esc(app.copyMsg)}</p>` : ''}
    ${app.formBlocked ? `<p><a class="text-link" href="${ENQUIRY_URL}" target="_blank" rel="noopener">Open the enquiry form ↗</a></p>` : ''}
    ${app.copyText ? `<label>Your list<textarea id="list-text" rows="8" readonly>${esc(app.copyText)}</textarea></label>` : ''}
    <div class="distributor">
      <p>Archilight is sold in New Zealand by <b>${DISTRIBUTOR.name}</b>.</p>
      <a class="text-link" href="${DISTRIBUTOR.url}" target="_blank" rel="noopener">See all Archilight at ${DISTRIBUTOR.name} ↗</a>
    </div>`;
}

// ---- 3D stage --------------------------------------------------------------------------------------

async function ensure3d() {
  if (app.view3d || app.view3dFailed) return;
  try {
    const { View3D } = await import('./view3d.js');
    app.view3d = new View3D($('#view3d'), {
      onSelect: (ref) => select(ref || null),
      onMove: (ref, target) => {
        if (ref.type !== 'decor') return;
        app.dragStart ||= app.state;
        app.state = D.moveDecor(app.state, ref.id, target, furniture());
        app.selected = ref;
        app.moveFrame ||= requestAnimationFrame(() => { app.moveFrame = 0; draw3d(); });
      },
      onDrop: () => {
        cancelAnimationFrame(app.moveFrame);
        app.moveFrame = 0;
        const prev = app.dragStart;
        app.dragStart = null;
        if (prev) commit(app.state, app.notices, { prev });
      },
    });
  } catch {
    app.view3dFailed = true;
    $('#reset-view').disabled = true;
    $('#view3d').innerHTML = '<p class="notice">This browser couldn’t start the 3D view (it needs WebGL). You can still search and ask for a quote.</p>';
  }
}

function draw3d() {
  if (!app.view3d) return;
  app.view3d.selected = app.selected;
  app.view3d.update(P.sceneInputs(app.state), { day: app.day, inCeiling: app.inCeiling, levels: S.SCENES[app.lightsOn ? 'everyday' : 'off'].levels });
}

async function renderStage() {
  $('#undo').disabled = !app.history.length;
  // Daylight comes in through a window: a room without one (the corridor) has no Daylight switch.
  const windowed = wallFeatures(app.state.room, app.state.size, furniture()).some((f) => f.kind === 'window');
  if (!windowed) app.day = false;
  $('#day').hidden = !windowed;
  for (const [id, on] of [['lights', app.lightsOn], ['day', app.day], ['in-ceiling', app.inCeiling]]) {
    $(`#${id}`).setAttribute('aria-pressed', String(on));
    $(`#${id} .toggle-state`).textContent = on ? 'On' : 'Off';
  }
  await ensure3d();
  draw3d();
}

function select(ref) {
  app.selected = ref;
  keepFocus(renderShop);
  draw3d();
}

// "See it" (phone) scrolls up to the room; a toast about the list below leaves it out.
function toast(text, { see = true } = {}) {
  const t = $('#toast');
  $('#toast-text').textContent = text;
  $('#toast-see').hidden = !see || !narrow();
  t.hidden = false;
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => { t.hidden = true; }, 3000);
}

// ---- Quote -----------------------------------------------------------------------------------------

// Open the enquiry form in the same click (pop-up rules), copy the list, then say what happened.
async function askQuote() {
  const copying = copyList();
  const w = window.open(ENQUIRY_URL, '_blank');
  if (w) w.opener = null;
  app.formBlocked = !w;
  await copying;
}

async function copyList() {
  const text = scheduleText(app.state, buildSchedule(app.state), location.href);
  try {
    await navigator.clipboard.writeText(text);
    app.copyOk = true;
    app.copyText = '';
    app.copyMsg = app.formBlocked ? 'List copied. Open the enquiry form below and paste it in.' : 'List copied. Paste it into the enquiry form in the new tab.';
  } catch {
    app.copyOk = false;
    app.copyText = text;
    app.copyMsg = `Your browser blocked copying. Copy the list below and paste it into the enquiry form${app.formBlocked ? '' : ' in the new tab'}.`;
  }
  renderShop();
  if (!app.copyOk) $('#list-text')?.select();
}

// ---- Events ----------------------------------------------------------------------------------------

function pickRoom(key) {
  if (key === app.state.room) return;
  app.selected = null;
  const r = moveToRoom(key, app.state);
  commit(r.state, r.notices);
  app.view3d?.resetView();
}

// From the starter row: show every downlight in step 2 and take the customer there.
function chooseDownlight() {
  app.query = ''; app.filter = 'down'; app.page = 0;
  $('#search').value = '';
  renderShop();
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  // Focus first: on a phone the sticky room shrinks while the search has focus.
  $('#search').focus({ preventScroll: true });
  const heading = $('#find-heading');
  if (narrow()) {
    // The page scrolls under the sticky room: land the heading just below it.
    const top = window.scrollY + heading.getBoundingClientRect().top - $('.stage').getBoundingClientRect().height - 8;
    window.scrollTo({ top: Math.max(0, top), behavior });
  } else heading.scrollIntoView({ block: 'start', behavior });
  toast(`Showing all ${C.search('', 'down').length} downlights. Pick one to use in the room.`, { see: false });
}

// From the "No downlights" row: the starters come back at the rule's count or the one she set.
function addStarters() {
  app.selected = null;
  commit(S.addStarterDownlights(app.state));
  const n = app.state.fixtures.filter((f) => f.layer === 'down').length;
  return toast(`${n} starter downlight${n === 1 ? '' : 's'} added.`);
}

const withoutRoom = (counts, room) => Object.fromEntries(Object.entries(counts || {}).filter(([k]) => k !== room));

function onClick(e) {
  const b = e.target.closest('button');
  if (!b) return undefined;
  const d = b.dataset;
  if (d.room) return pickRoom(d.room);
  if (d.filter) { app.filter = d.filter; app.page = 0; return renderShop(); }
  if (d.entry) return place(C.entryById(d.entry));
  if (d.page) {
    if (b.getAttribute('aria-disabled') === 'true') return undefined;
    app.page += Number(d.page);
    return renderResults();
  }
  if (d.step) return stepPick(d.pick, Number(d.step));
  if (d.finish) return setFinish(d.pick, d.finish);
  if (d.remove) return removePick(d.remove);
  if (d.card) {
    const f = app.state.fixtures.find((x) => x.layer === (d.card === 'down' ? 'down' : 'track'));
    return f ? select({ type: 'fixture', id: f.id }) : undefined;
  }
  switch (d.action) {
    case 'clear-search': app.query = ''; app.filter = 'all'; app.page = 0; $('#search').value = ''; renderShop(); return $('#search').focus();
    case 'choose-down': return chooseDownlight();
    case 'add-starters': return addStarters();
    case 'deselect': return select(null);
    case 'quote': return askQuote();
    case 'clear-all':
      app.selected = null;
      // A fresh room: this room goes back to its rule's starter count, with its downlights back
      // if she had removed them (other rooms keep their counts and choices).
      commit(emptyRoom(app.state.room, { mood: app.state.mood, finish: app.state.finish, starterCounts: withoutRoom(app.state.starterCounts, app.state.room), ...S.clearNoDown({ noDown: app.state.noDown }, app.state.room) }));
      return toast('All lights removed. Undo brings them back.');
    default: return undefined;
  }
}

function onChange(e) {
  const t = e.target, s = app.state;
  if (t.name === 'count') return setCount(t.dataset.pick, Number(t.value));
  if (t.name === 'decor-h') {
    const prev = app.sliderStart || s;
    app.sliderStart = null;
    return commit(D.setDecorHeight(s, app.selected.id, Number(t.value), furniture()), [], { prev });
  }
  return undefined;
}

function onInput(e) {
  const t = e.target;
  if (t.id === 'search') {
    app.query = t.value; app.page = 0;
    // Typing searches every type: a chip left on from before must not hide the match.
    if (t.value.trim() && app.filter !== 'all') {
      app.filter = 'all';
      for (const b of $('#shop-search').querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed', String(b.dataset.filter === 'all'));
    }
    renderResults(); return;
  }
  if (t.name === 'decor-h') {
    // Live while sliding; the link and the undo step are recorded on release (change).
    app.sliderStart ||= app.state;
    app.state = D.setDecorHeight(app.state, app.selected.id, Number(t.value), furniture());
    t.nextElementSibling.textContent = `${Number(t.value).toFixed(2)} m`;
    draw3d();
  }
}

function init() {
  document.addEventListener('error', (e) => { if (e.target instanceof HTMLImageElement) e.target.style.visibility = 'hidden'; }, true);
  for (const el of [$('#shop'), $('#stage-editor')]) {
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    el.addEventListener('input', onInput);
  }
  $('#reset-view').addEventListener('click', () => app.view3d?.resetView());
  $('#undo').addEventListener('click', undo);
  $('#day').addEventListener('click', () => { app.day = !app.day; renderStage(); });
  $('#lights').addEventListener('click', () => { app.lightsOn = !app.lightsOn; renderStage(); });
  $('#in-ceiling').addEventListener('click', () => { app.inCeiling = !app.inCeiling; renderStage(); });
  $('#toast-see').addEventListener('click', () => { $('#toast').hidden = true; window.scrollTo({ top: 0, behavior: 'smooth' }); });
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest('input, textarea, select');
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && app.selected?.type === 'decor' && !typing) {
      e.preventDefault();
      const ref = app.selected;
      app.selected = null;
      commit(D.removeDecor(app.state, ref.id));
    }
    if (e.key === 'Escape' && app.selected) select(null);
  });

  const hash = location.hash.slice(1);
  const restored = hash.startsWith('p=') ? decodeState(hash.slice(2)) : null;
  if (restored) {
    commit(fromLink(restored.state), restored.dropped ? [`${restored.dropped} light(s) from this link are no longer sold, so we left them out.`] : [], { record: false });
    return;
  }
  commit(emptyRoom('living'), hash.startsWith('p=') ? ['We couldn’t open that link, so here’s a fresh room.'] : [], { record: false });
}

window.__planner = {
  pickRoom, place: (id) => place(C.entryById(id)), undo, removePick, stepPick, setCount, setFinish,
  addStarters,
  picks, quoteText: () => scheduleText(app.state, buildSchedule(app.state), location.href),
  view3dIsBlank: () => (app.view3d ? app.view3d.isBlank() : true),
  measure: () => app.view3d?.measure() ?? null,
  samplerUse: () => app.view3d?.samplerUse() ?? null,
  look: (eye, target) => app.view3d?.look(eye, target),
  get view3d() { return app.view3d; },
  get selected() { return app.selected; },
  get state() { return app.state; },
};

init();
