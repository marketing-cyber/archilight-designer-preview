// Plan a KC M7 track system in a 3D room: pick a room, add tracks on the ceiling or a wall, put
// lights on them, and see what is in the room. The layout is js/m7/layout.js (millimetres).
import { ROOMS, LIMITS } from './rooms.js';
import * as C from './catalog.js';
import * as T from './tracks.js';
import { trackRows, partRows, quoteText, issueWhere, enquiryPayload, projectTypeFor, PROJECT_TYPES } from './inroom.js';
import { wallFeatures, furnitureFor } from './furniture.js';
import { DISTRIBUTOR, ENQUIRY_URL } from './schedule.js';
import { encodeState, decodeState } from './state.js';
import { removeLight, removeTrack, surfaceSize, metres, runs, lightCct, lightBeam, beamChoices } from './m7/layout.js';
import { grow, growOptions, GROW_STEP_MM, runLegs, setLegLength, turnRun } from './m7/grow.js';
import { CURVES, CURVE_TYPES, DEFAULT_CURVE, curvePath } from './m7/curves.js';
import { check } from './m7/rules.js';
import { variantByCode, TRACKS as M7TRACKS } from './m7/catalog.js';
import { photoFor, cardPhotoFor, moodFor } from './m7/photos.js';
import { MOUNT_CARDS, SHAPE_CARDS, mountDrawing, shapeDrawing } from './m7/drawings.js';
import { CURVED_SHAPES } from './m7/shapes.js';
import { SOAR_BASES, SOAR_HEIGHTS, soarByModel, soarOf, isStand, addStand, setStandModel, fitsStand } from './m7/soar.js';
import { icon, iconButton, roomPicture, ROOM_WORDS } from './m7/icons.js';
import { infoButton, initPopovers } from './m7/popover.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const HISTORY = 40;
const MAX_LIGHTS = 60;
const narrow = () => window.matchMedia('(max-width: 760px)').matches;
const phoneDock = () => window.matchMedia('(max-width: 599px)').matches;

const app = {
  state: null, selected: null, notices: [], dayPref: true, day: false, windowed: true, dayHinted: false, lightsOn: true,
  query: '', filter: 'all', page: 0,
  view3d: null, view3dFailed: false, history: [],
  add: { surface: 'ceiling', type: 'M7A', finish: T.DEFAULT_TRACK_FINISH, msg: null },
  moveFrame: 0, toastTimer: 0, dragStart: null, focus: null,
  copyMsg: '', copyOk: false, copyText: '', formBlocked: false,
  hint: null, live: null, colours: false, card: null, suppressClick: false, closeHinted: false,
  // The panel: Add or List tab; the Add tab's category (null: Tracks while the room has none, else Spot).
  tab: 'add', cat: null, pickFinish: {}, roomOpen: false, viewMode: 'room', resultsKey: '',
  // Which curve the Curve keys add (js/m7/curves.js); chosen on the track card while an end is picked.
  curve: DEFAULT_CURVE,
  // The track a tapped light goes on while nothing is picked: the last track picked or added.
  target: null, quoteOpen: false, moreOpen: false,
};

function exists(ref) {
  if (!ref) return false;
  const L = app.state;
  return ref.type === 'light' ? L.lights.some((l) => l.id === ref.id) : L.tracks.some((t) => t.id === ref.id);
}

// Every change goes through here; `prev` is what Undo returns to.
function commit(next, notices = [], { record = true, prev = app.state, hint = null } = {}) {
  if (record && prev && prev !== next) {
    app.history.push(prev);
    if (app.history.length > HISTORY) app.history.shift();
  }
  const firstLight = prev && !prev.lights.length && next.lights.length;
  // The first track in the room: the Add tab moves on to the lights; no tracks left: back to Tracks.
  if (prev && !prev.tracks.length && next.tracks.length && (!app.cat || app.cat === 'tracks')) app.cat = 'spot';
  if (prev && prev.tracks.length && !next.tracks.length) app.cat = null;
  // A changed plan: the copied quote list is out of date; Ask for a quote copies it again.
  if (prev !== next) { app.quoteOpen = false; app.copyOk = false; app.copyText = ''; app.clearAsk = false; }
  app.state = next;
  app.notices = notices;
  // Something added (phone): the room opens again so it shows, and stays open until the customer
  // scrolls a good way further down the list.
  if (prev && (next.lights.length > prev.lights.length || next.tracks.length > prev.tracks.length) && narrow()) {
    setCompact(false);
    app.compactFrom = window.scrollY + 320;
  }
  app.hint = hint;
  // The first light: daylight would hide it, so the view turns to evening once (said in the hint).
  if (firstLight && app.dayPref && !app.dayHinted) {
    app.dayHinted = true;
    app.dayPref = false;
    app.hint = { text: `${hint?.text ? `${hint.text} ` : ''}${DAY_HINT}` };
  }
  if (!exists(app.selected)) app.selected = null;
  try { history.replaceState(null, '', `#p=${encodeState(next)}`); } catch { /* some frames block history */ }
  render();
}

function undo() {
  const prev = app.history.pop();
  if (!prev) return;
  // Undo took away the picked tip piece: the rest of its run stays picked (no end).
  const ref = app.selected;
  if (ref?.type === 'track' && !prev.tracks.some((t) => t.id === ref.id)) {
    const rest = T.runOf(app.state, ref.id).find((x) => prev.tracks.some((t) => t.id === x));
    app.selected = rest ? { type: 'track', id: rest } : null;
  }
  commit(prev, [], { record: false });
  toast('Undone.');
}

// The track a tapped light goes on: the selected one (or the selected light's), else the last track
// picked or added (letting go of a pick never means "a new track"), else the newest track. With no
// track in the room: null, and the light comes on a new track.
function targetTrack() {
  const L = app.state, ref = app.selected;
  if (ref?.type === 'track') return ref.id;
  if (ref?.type === 'light') return L.lights.find((l) => l.id === ref.id)?.track;
  if (L.tracks.some((t) => t.id === app.target)) return app.target;
  return L.tracks.filter((t) => !isStand(t)).at(-1)?.id ?? L.tracks.at(-1)?.id ?? null;
}

// What a toast says after a light is added: its name and watts, the track it went on and how many
// lights that track now has (no piece lengths: a joined run is one track).
function addedText(L, lightId, made = false) {
  const l = L.lights.find((x) => x.id === lightId);
  const found = l && variantByCode(l.code);
  if (!found) return '';
  const what = `${found.family.name} ${found.variant.watts} W`;
  if (made) return `${what} added on a new track, ${trackNo(L, l.track)}.`;
  const ids = T.runOf(L, l.track), n = L.lights.filter((x) => ids.includes(x.track)).length;
  return `${what} added to ${trackNo(L, l.track)} · ${n} light${n === 1 ? '' : 's'} on it.`;
}
const lightsOnRun = (L, id) => { const ids = T.runOf(L, id); return L.lights.filter((x) => ids.includes(x.track)).length; };

// ---- Placing a light from the search ---------------------------------------------------------------

function place(entry, code = entry?.code, finish = null) {
  if (!entry) return undefined;
  if (code && app.state.lights.length >= MAX_LIGHTS) return toast(`Up to ${MAX_LIGHTS} lights here.`);
  const r = T.placeLight(app.state, targetTrack(), code, entry.name, finish);
  if (!r.id) return toast(r.message);
  app.selected = { type: 'light', id: r.id };
  app.itemOpen = false; // keep the Add list in view while adding
  app.focus = r.track ?? null;
  app.target = r.track ?? app.target;
  // Brought into view only if it is off screen; the view never zooms by itself (the wheel zooms to
  // the pointer, a double click or Look closer goes close).
  app.focusZoom = false;
  commit(r.layout);
  const fits = !r.message.endsWith('See the warning.');
  return toast(fits ? addedText(r.layout, r.id, r.made) || r.message : r.message);
}

// ---- Tracks ------------------------------------------------------------------------------------------

const DAY_HINT = 'Evening view, so you see your lights. Daylight brings the day back.';

// A tap on a shape card adds it (2 m sides), with the chosen fitting and colour.
function addTrack(shape = 'straight') {
  const a = app.add;
  const r = T.addReady(app.state, shape, { surface: a.surface, type: a.type, finish: a.finish });
  if (!r.ids.length) { app.hint = { text: r.notice, bad: true }; renderHint(); return toast(r.notice, { see: false }); }
  const id = r.ids[0];
  app.selected = { type: 'track', id };
  app.focus = id;
  app.target = id;
  // The whole new track stays in view with the room round it (view3d focusTrack 'run': nothing moves
  // when it is already on screen). A curved shape: the whole room. Look up is the customer's choice.
  app.focusZoom = CURVED_SHAPES[shape] ? 'room' : 'run';
  const name = SHAPE_CARDS.find((c) => c.shape === shape)?.name || 'Track';
  const how = shape === 'straight' ? 'Drag a round end to change its length.' : 'Drag it to move it as a whole.';
  commit(r.layout, [], { hint: { text: `${shape === 'straight' ? 'Track' : name} added.${r.notice ? ` ${r.notice}` : ''} ${how}` } });
  return toast(`${shape === 'straight' ? 'Track' : name} added.`);
}

// A tap on the Soar card: a floor lamp (round base, 2.31 m, black) by the back wall, picked.
function addFloorLamp() {
  const r = addStand(app.state, 'SR0101');
  if (!r.id) return undefined;
  app.selected = { type: 'track', id: r.id };
  app.focus = r.id;
  app.focusZoom = null;
  commit(r.layout, [], { hint: { text: 'Floor lamp added. Drag it across the floor, then add heads to its track.' } });
  return toast('Floor lamp added.');
}

// A track is all its joined pieces: removing it removes them all, with their lights.
const removeRun = (L, id) => T.runOf(L, id).reduce((M, x) => removeTrack(M, x), L);

function removeSelected() {
  const ref = app.selected;
  if (!ref) return;
  app.selected = null;
  if (ref.type === 'track') { commit(removeRun(app.state, ref.id)); toast('Track and its lights removed. Undo brings them back.'); }
  else if (ref.type === 'light') commit(removeLight(app.state, ref.id));
}

// − / + on a light row: one fewer (the last one) or one more of the same kind on that track.
function stepRow(key, delta) {
  const row = trackRows(app.state).flatMap((t) => t.lights).find((x) => x.key === key);
  if (!row) return undefined;
  if (delta > 0 && app.state.lights.length >= MAX_LIGHTS) return toast(`Up to ${MAX_LIGHTS} lights here.`);
  if (delta > 0) { app.focus = row.track; app.focusZoom = false; }
  return commit(T.stepLights(app.state, row, delta).layout);
}

function removeRow(key) {
  const row = trackRows(app.state).flatMap((t) => t.lights).find((x) => x.key === key);
  if (!row) return undefined;
  const gone = new Set(row.ids);
  return commit({ ...app.state, lights: app.state.lights.filter((l) => !gone.has(l.id)) });
}

// ---- Rendering -------------------------------------------------------------------------------------

function render() { keepFocus(() => { renderSpace(); renderShop(); }); renderStage(); }

// Rendering replaces controls: give focus back to the same control, found by its data-* identity.
const FOCUS_KEYS = ['cat', 'tab', 'room', 'filter', 'entry', 'page', 'remove', 'step', 'row', 'finish', 'action', 'field', 'track', 'place', 'light', 'marker', 'tool', 'grow', 'lightFinish', 'addType', 'addFinish', 'addShape', 'mount', 'pop', 'roomStep', 'id', 'addStand', 'standBase', 'standHeight', 'lightModel', 'series', 'lightAim', 'swap', 'itemPic', 'roomGo', 'how', 'seriesColour', 'fcode', 'leg', 'legDir', 'legInput', 'lightCct', 'lightBeam', 'cctAll', 'panStep'];
function keepFocus(fn) {
  const el = document.activeElement;
  const scope = el && el !== document.body && el.closest('#shop, #stage-editor, #stage-tools');
  const keys = scope && FOCUS_KEYS.filter((k) => el.dataset[k] !== undefined);
  const inList = Boolean(el?.closest?.('#shop-list'));
  fn();
  if (!keys?.length || document.activeElement === el && el.isConnected) return;
  const sel = `${el.tagName.toLowerCase()}${el.name ? `[name="${CSS.escape(el.name)}"]` : ''}${keys.map((k) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${CSS.escape(el.dataset[k])}"]`).join('')}`;
  (document.getElementById(scope.id).querySelector(sel) || (inList ? $('#chosen-heading') : null))?.focus();
}

const popText = (...lines) => lines.filter(Boolean).map((x) => `<span class="pop-line">${x}</span>`).join('');
const options = (list, value) => list.map(([k, label]) => `<option value="${esc(k)}"${k === value ? ' selected' : ''}>${esc(label)}</option>`).join('');
const cm = (mm) => Math.round(mm / 10);
const code = (c) => (c ? ` <small class="code">${esc(c)}</small>` : '');

const ROOM_STEP = { length: 0.5, width: 0.5, height: 0.1 };
const dimStepper = (field, short, label, min, max, value) => `<div class="dim-step" role="group" aria-label="${label} in metres">
    <span class="dim-letter" aria-hidden="true" title="${label}">${short}</span>
    <button type="button" class="step-button" data-room-step="${field}" data-delta="-1" aria-label="${label} shorter" title="${label} shorter" data-tip>${icon('minus')}</button>
    <input type="number" inputmode="decimal" step="0.1" min="${min}" max="${max}" name="room-${field}" data-field="${field}" value="${value}" aria-label="${label} (m)">
    <button type="button" class="step-button" data-room-step="${field}" data-delta="1" aria-label="${label} longer" title="${label} longer" data-tip>${icon('plus')}</button>
  </div>`;

function renderSpace() {
  const L = app.state, r = L.room;
  if (!$('#room-grid')) {
    $('#space').innerHTML = `
      <div class="room-grid" id="room-grid" role="group" aria-label="Sample rooms">${Object.entries(ROOMS).map(([k, x]) => `<button type="button" class="room-tile" data-room="${k}" aria-pressed="false" aria-label="${esc(x.label)}" title="${esc(x.label)}"><img src="${roomPicture(k)}" alt="" width="240" height="160" decoding="async"><span aria-hidden="true">${esc(ROOM_WORDS[k] || x.label)}</span></button>`).join('')}</div>
      <div class="room-size-row"><details class="size-chip" id="room-details"><summary aria-label="Room size and surfaces">${icon('size')}<span id="room-size"></span>${icon('down', '', 'chev')}</summary><div id="room-fields"></div></details>${infoButton('room-info', 'About the room', popText('Pick the sample room closest to yours, then set its size.', 'Pictures show each room. Windows and doors are as drawn.', 'Recessed track needs a plasterboard ceiling.'))}</div>`;
  }
  for (const b of $('#room-grid').querySelectorAll('[data-room]')) b.setAttribute('aria-pressed', String(b.dataset.room === r.key));
  const m = (mm) => (mm / 1000).toFixed(2).replace(/\.?0+$/, '');
  $('#room-size').textContent = `${m(r.length)} × ${m(r.width)} × ${m(r.height)} m`;
  $('#room-fields').innerHTML = `
    <div class="dim-steps">
      ${dimStepper('length', 'L', 'Length', 1, 30, m(r.length))}
      ${dimStepper('width', 'W', 'Width', 1, 30, m(r.width))}
      ${dimStepper('height', 'H', 'Height', 2.2, 6, m(r.height))}
    </div>
    <div class="dims two">
      <label>Ceiling<select name="room-ceiling" data-field="ceiling">${options(T.CEILINGS, r.ceiling)}</select></label>
      <label>Walls<select name="room-walls" data-field="walls">${options(T.WALLS, r.walls)}</select></label>
    </div>`;
}

// Typed or stepped room size: tracks that no longer fit are shortened, and the hint says so.
function setSize(field, value) {
  const L = app.state;
  if (!Number.isFinite(value)) return render();
  const next = T.setRoomSize(L, { [field]: value });
  // A size outside the limits is set to the nearest one that works, and says so.
  const [lo, hi] = field === 'height' ? LIMITS.height : LIMITS.side;
  const word = { length: 'Length', width: 'Width', height: 'Height' }[field] || 'Size';
  const clamped = value < lo || value > hi ? `${word} goes from ${lo} to ${hi} m, so it is set to ${value < lo ? lo : hi} m.` : '';
  const fitted = T.fittedNotice(L, next);
  const text = [clamped, fitted].filter(Boolean).join(' ');
  if (next === L || JSON.stringify(next.room) === JSON.stringify(L.room)) { render(); if (text) { app.hint = { text }; renderHint(); } return undefined; }
  commit(next, [], { hint: text ? { text } : null });
  if (clamped) toast(clamped, { see: false });
  return undefined;
}

// Step 2: the tracks in the room, the selected one's settings, and "Add a track".
// Track numbers count runs (joined pieces are one track).
const trackNo = (L, id) => `${isStand(L.tracks.find((t) => t.id === id)) ? 'Floor lamp' : 'Track'} ${T.runNo(L, id)}`;
// A track type's colours: White and Black, and for M7A / M7H the special brushed and chrome finishes.
const trackFinishes = (type) => M7TRACKS.find((s) => s.type === type)?.finishes ?? [];
const FINISH_WORD = Object.fromEntries(M7TRACKS.flatMap((s) => s.finishes.map((f) => [f.code, f.name])));
const finishDot = (c, name = FINISH_WORD[c] || c) => `<span class="swatch dot" style="background:${C.swatch(c)}" role="img" aria-label="${esc(name)}" title="${esc(name)}"></span>`;
const MOUNT_INFO = () => popText(...MOUNT_CARDS.map((c) => `<b>${esc(c.name)}</b>: ${esc(c.line.toLowerCase())}.`));

// The picked track's card. A run of joined pieces is one track: its name and total length, its fitting
// on every piece; its length and place change with the keys at an end, so those fields are left out.
const RUN_KEYS_LINE = 'Use the keys at an end to make it longer, shorter or turn it.';
// A Soar floor lamp picked: its base and height, as pictures and two sizes.
// A floor lamp's base photos or its two heights, for the bar's Base and Height panels.
function standPicks(t, kind) {
  const s = soarByModel(t.stand.model);
  if (kind === 'height') return `<div class="chips" role="group" aria-label="Height">${SOAR_HEIGHTS.map((h) => {
    const m = soarOf(s.base, h), on = h === s.heightMm;
    return `<button type="button" class="chip" data-track="${t.id}" data-stand-height="${m.model}" aria-pressed="${on}">${(h / 1000).toFixed(2)} m</button>`;
  }).join('')}</div>`;
  return `<div class="pick-cards" role="group" aria-label="Base">${Object.entries(SOAR_BASES).map(([k, b]) => {
    const m = soarOf(k, s.heightMm), on = k === s.base;
    return `<button type="button" class="pick-card${on ? ' is-chosen' : ''}" data-track="${t.id}" data-stand-base="${m.model}" aria-pressed="${on}" title="${esc(b.line)}">${on ? `<span class="result-marker">${icon('check')}</span>` : ''}<img class="drawing" src="assets/m7/soar/soar-${k}.webp" alt=""><span class="pick-name">${esc(b.name)}</span></button>`;
  }).join('')}</div>`;
}

function standEditor(t) {
  const L = app.state, s = soarByModel(t.stand.model);
  const issues = check(L).filter((i) => i.where.track === t.id && !i.where.light);
  const bases = Object.entries(SOAR_BASES).map(([k, b]) => {
    const m = soarOf(k, s.heightMm), on = k === s.base;
    return `<button type="button" class="pick-card${on ? ' is-chosen' : ''}" data-track="${t.id}" data-stand-base="${m.model}" aria-pressed="${on}" title="${esc(b.line)}">${on ? `<span class="result-marker">${icon('check')}</span>` : ''}<img class="drawing" src="assets/m7/soar/soar-${k}.webp" alt=""><span class="pick-name">${esc(b.name)}</span></button>`;
  }).join('');
  const heights = SOAR_HEIGHTS.map((h) => {
    const m = soarOf(s.base, h), on = h === s.heightMm;
    return `<button type="button" class="chip" data-track="${t.id}" data-stand-height="${m.model}" aria-pressed="${on}">${(h / 1000).toFixed(2)} m</button>`;
  }).join('');
  return `<div class="editor track-editor stand-editor" role="group" aria-label="${esc(`Selected: ${T.trackName(t)}`)}">
    <p class="editor-name"><span class="track-no" aria-hidden="true">${T.runNo(L, t.id)}</span>${esc(trackNo(L, t.id))} ${finishDot(t.finish)}</p>
    <p class="muted small">Torchere ${esc(s.sku)} · track ${metres(t.lengthMm)} m up the pole · plugs into a wall socket</p>
    <div class="pick-label"><span id="stand-base">Base</span></div>
    <div class="pick-cards" role="group" aria-labelledby="stand-base">${bases}</div>
    <div class="pick-label"><span id="stand-height">Height</span></div>
    <div class="chips" role="group" aria-labelledby="stand-height">${heights}</div>
    ${issues.map((i) => `<p class="warning ${i.severity}">${esc(i.message)}</p>`).join('')}
    <div class="actions">${L.lights.filter((l) => l.track === t.id).length > 1 ? `<button type="button" class="with-icon" data-track="${t.id}" data-action="space-evenly" title="Space the heads evenly">${icon('even')}<span>Space evenly</span></button>` : ''}<button type="button" data-action="deselect">Done</button></div>
  </div>`;
}

function trackEditor(t) {
  const L = app.state;
  if (isStand(t)) return standEditor(t);
  const run = T.isRun(L, t.id), ids = T.runOf(L, t.id);
  const name = T.runName(L, t.id);
  const issues = check(L).filter((i) => ids.includes(i.where.track) && !i.where.light);
  return `<div class="editor track-editor" role="group" aria-label="${esc(`Selected: ${name}`)}">
    <p class="editor-name"><span class="track-no" aria-hidden="true">${T.runNo(L, t.id)}</span>${esc(trackNo(L, t.id))}${run ? `<span class="run-length">${metres(T.runLength(L, t.id))} m</span>` : ''} ${finishDot(t.finish)}</p>
    ${run ? `<p class="muted small run-name">${esc(name)}</p>` : ''}
    ${mountCards(t.type, `data-track="${t.id}" data-mount`, 'Fitting', 'edit-mount', (type) => T.runMountWhyNot(L, t.id, type))}
    ${run ? `<p class="run-keys">${esc(RUN_KEYS_LINE)}</p>${dropField(t)}` : pieceFields(L, t)}
    ${app.selected?.end && CURVE_TYPES.includes(t.type) ? curveCards() : ''}
    ${issues.map((i) => `<p class="warning ${i.severity}">${esc(i.message)}</p>`).join('')}
    <div class="actions">${L.lights.filter((l) => l.track === t.id).length > 1 ? `<button type="button" class="with-icon" data-track="${t.id}" data-action="space-evenly" title="Space the lights evenly">${icon('even')}<span>Space evenly</span></button>` : ''}<button type="button" data-action="deselect">Done</button></div>
  </div>`;
}

// The curve the Curve keys add, as small drawings of the catalogue shapes (seen turning left).
const curveDrawing = (c) => {
  const p = curvePath(c, { u: 0, v: 0 }, { u: 0, v: -1 }, { u: -1, v: 0 }).points;
  const us = p.map((q) => q.u), vs = p.map((q) => q.v);
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const k = 28 / Math.max(u1 - u0, v1 - v0);
  const pts = p.map((q) => `${(24 + (q.u - (u0 + u1) / 2) * k).toFixed(1)},${(18 + (q.v - (v0 + v1) / 2) * k).toFixed(1)}`).join(' ');
  return `<svg class="drawing" viewBox="0 0 48 36" aria-hidden="true" focusable="false"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;
};
function curveCards() {
  return `<div class="pick-label"><span id="curve-pick">Curve</span></div>
    <div class="pick-cards curve-cards" role="group" aria-labelledby="curve-pick">${CURVES.map((c) => {
      const on = c.key === app.curve;
      return `<button type="button" class="pick-card${on ? ' is-chosen' : ''}" data-curve="${c.key}" aria-pressed="${on}" title="${esc(c.line)}">${on ? `<span class="result-marker">${icon('check')}</span>` : ''}${curveDrawing(c)}<span class="pick-name">${esc(c.name)}</span></button>`;
    }).join('')}</div>`;
}

// A hanging track's drop (on a run: every piece, see onChange).
const dropField = (t) => (t.type === 'M7H' ? `<div class="dims two"><label title="How far it hangs down from the ceiling">Drop (cm)<input type="number" inputmode="numeric" step="1" min="0" name="track-drop" data-track="${t.id}" data-place="drop" value="${cm(t.dropMm)}"></label></div>` : '');

// A lone track's length -/+, drop and "Exact position".
function pieceFields(L, t) {
  const fields = T.placeFields(L, t.id).filter((f) => f.key !== 'length');
  const steps = T.lengthSteps(t), lim = T.lengthLimit(L, t.id);
  return `<div class="length-step" role="group" aria-label="Length">
      ${icon('size', 'Length')}
      <button type="button" class="step-button" data-track="${t.id}" data-length="${steps.less === null ? '' : metres(steps.less)}" aria-label="Half a metre shorter" title="Half a metre shorter" data-tip${steps.less === null ? ' disabled' : ''}>${icon('minus')}</button>
      <output aria-live="polite">${metres(t.lengthMm)} m</output>
      <button type="button" class="step-button" data-track="${t.id}" data-length="${metres(steps.more)}" aria-label="Half a metre longer" title="${esc(lim.full ? lim.why : 'Half a metre longer')}" data-tip${lim.full ? ' disabled' : ''}>${icon('plus')}</button>
    </div>
    ${dropField(t)}
    ${exact('exact-track', `<label>Where<select name="track-surface" data-track="${t.id}" data-field="track-surface">${options(Object.entries(T.SURFACE_NAMES), t.surface)}</select></label><div class="dims two">${fields.map((f) => `<label>${esc(f.label)} (cm)<input type="number" inputmode="numeric" step="1" name="track-${f.key}" data-track="${t.id}" data-place="${f.key}" value="${cm(f.mm)}"></label>`).join('')}</div>`)}`;
}

// "Exact position": typed numbers and the surface choice, closed until opened (the keyboard path).
const exact = (id, html) => `<details class="exact" id="${id}"${app.exact?.[id] ? ' open' : ''}><summary>Exact position</summary>${html}</details>`;

// Picture cards: how a track is fitted (one is chosen, with a tick); the lines behind (i).
// `whyNot(type)`: a reason that fitting cannot be chosen here; that card is dimmed (aria-disabled) and
// a tap says why in the hint line.
function mountCards(chosen, attrs, label, id, whyNot = () => null) {
  return `<div class="pick-label"><span id="${id}">${esc(label)}</span>${infoButton(`${id}-info`, 'About the fittings', MOUNT_INFO())}</div>
    <div class="pick-cards" role="group" aria-labelledby="${id}">${MOUNT_CARDS.map((c) => {
      const on = c.type === chosen, why = on ? null : whyNot(c.type);
      return `<button type="button" class="pick-card${on ? ' is-chosen' : ''}" ${attrs}="${c.type}" aria-pressed="${on}" title="${esc(why || c.line)}"${why ? ' aria-disabled="true"' : ''}>${on ? `<span class="result-marker">${icon('check')}</span>` : ''}${mountDrawing(c.type)}<span class="pick-name">${esc(c.name)}</span></button>`;
    }).join('')}</div>`;
}

// One track (a run of joined pieces: its row from trackRows) as a small picture: how it is fitted,
// its total length, its colour.
// A track's head in the List: its number, name, how it is fitted and how long (tap to pick it).
const MOUNT_WORD = Object.fromEntries(MOUNT_CARDS.map((c) => [c.type, c.name]));
const trackChip = (r, t, sel) => `<button type="button" class="track-chip" data-track="${r.id}" data-action="select-track" aria-pressed="${sel}" aria-label="${esc(`${trackNo(app.state, r.id)}: ${r.name}`)}" title="${esc(`${trackNo(app.state, r.id)}: ${r.name}`)}"><span class="track-no" aria-hidden="true">${T.runNo(app.state, r.id)}</span><span class="track-title"><b>${esc(trackNo(app.state, r.id))}</b><small>${esc(isStand(t) ? 'Floor lamp' : T.mountOf(t.type).word)}${t.surface && t.surface !== 'ceiling' && !isStand(t) ? ` on the ${T.SURFACE_NAMES[t.surface].toLowerCase()}` : ''} · ${metres(r.lengthMm)} m${app.state.tracks.some((x) => r.pieces.includes(x.id) && x.links.some((k) => k.corner === 'curve')) ? ' · curved' : ''}</small></span></button>`;

const ICON = { prev: icon('prev'), next: icon('next'), check: icon('check') };
// Simple drawings per light type: only if a catalogue photo is missing (js/m7/photos.js).
const TYPE_ICON = {
  spot: '<path d="M30 14h4v8h-4zM24 22h16l-3 22H27z"/><path d="M27 44h10" />',
  linear: '<path d="M8 28h48v8H8z"/><path d="M12 36h40"/>',
  pendant: '<path d="M32 6v30"/><path d="M24 36h16v14H24z"/>',
  wallwasher: '<path d="M30 14h4v8h-4zM22 22h20l-4 14H26z"/><path d="M14 46l10-10M50 46 40 36"/>',
  other: '<circle cx="32" cy="34" r="12"/><path d="M32 14v8"/>',
};
const typeIcon = (type) => `<svg class="type-icon" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${TYPE_ICON[type] || TYPE_ICON.other}</svg>`;
// The catalogue photo of a model (in that finish when the catalogue shows it), else the drawing.
// full: the card photo with the track adapter (Add cards); else the light alone, larger.
const pic = (model, finish, type, full = false) => {
  const url = (full ? cardPhotoFor : photoFor)(model, finish);
  return url ? `<img src="${esc(url)}" alt="" loading="lazy" decoding="async">` : typeIcon(type);
};

const wattRange = (w) => (w.length > 1 ? `${Math.min(...w)}–${Math.max(...w)} W` : `${w[0]} W`);

// A series (one catalogue family: Pan, Lotus, ...) as one row, as the brochure lists them: photo, name,
// how many products and their watts. The arrow opens it: one photo card per product, each tapped or
// dragged into the room like any light card. Open while searching, so the match shows.
const sizeWord = (type, x) => (type === 'linear' ? `${x.lengthMm / 10} cm · ${x.watts} W`
  : type === 'pendant' && x.bodySize ? `${x.bodySize.h / 10} cm · ${x.watts} W` : `${x.watts} W${x.beamDeg ? ` · ${x.beamDeg}°` : ''}`);
// A model's size in mm from the catalogue drawings, as a customer reads it: round heads as diameter ×
// height, linear lights and grille modules as length × width × height, a pendant's shade without its
// cable. Left out where the catalogue size is an estimate or its shape is not clear from the numbers.
const ROUND = new Set(['pan', 'pivot-160', 'it22', 'it28', 'it35', 'it30', 'pot', 'pablo-s', 'roller', 'cone', 'nod', 'luna']);
function dimsWord(e, x) {
  const s = x.size, b = x.bodySize;
  if (!s || x.sizeEstimated) return '';
  if (e.type === 'linear') return `${x.lengthMm} × ${s.d} × ${s.h} mm`;
  if (e.type === 'pendant') return b ? `Ø${b.d} × ${b.h} mm` : `Ø${s.d} mm`;
  if (b) return `${b.w} × ${b.d} × ${b.h} mm`;
  if (e.id === 'cubilux') return `${s.d} × ${s.d} × ${s.h} mm`;
  return ROUND.has(e.id) ? `Ø${s.d} × ${s.h} mm` : '';
}
// What (i) shows for a light: its photo, name and type, a few facts as tags, its colours as dots.
const span = (a, unit) => (a.length ? (Math.min(...a) === Math.max(...a) ? `${a[0]}${unit}` : `${Math.min(...a)}–${Math.max(...a)}${unit}`) : '');
function productPop(e, codeLine = '') {
  const vs = e.family.variants, v = e.variant || vs[0];
  // The standard beam of each model, and the other lenses on offer (chosen per light, under Beam).
  const std = [...new Set(vs.map((x) => x.beamDeg).filter(Number.isFinite))];
  const lenses = [...new Set(vs.flatMap((x) => x.beamOptionsDeg || []))];
  const more = lenses.some((b) => !std.includes(b));
  const cct = [...new Set(vs.flatMap((x) => x.cct || []))];
  const tags = [wattRange(e.watts), std.length ? `${span(std, '°')} beam` : lenses.length ? `${span(lenses, '°')} beam` : '', more ? `other lenses ${span(lenses, '°')}` : '', cct.length ? `${span(cct, ' K')}, you choose` : '', v.cri ? `CRI ${v.criComparison === '>' ? '>' : ''}${v.cri}` : ''].filter(Boolean);
  const fin = e.finishes || [];
  return `<span class="prod-pop">
    <span class="prod-pop-head"><span class="prod-pop-pic">${pic(e.model, null, e.type, true)}</span><span class="prod-pop-name"><b>${esc(e.name)}</b><small>${esc(C.TYPES[e.type])}${vs.length > 1 ? ` · ${vs.length} sizes` : ''}</small></span></span>
    <span class="prod-pop-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</span>
    ${fin.length ? `<span class="prod-pop-colours" role="img" aria-label="${esc(`Colours: ${fin.map((f) => f.name).join(', ')}`)}">${fin.map((f) => `<span class="swatch dot" style="background:${C.swatch(f.code)}" title="${esc(f.name)}"></span>`).join('')}</span>` : ''}
    ${codeLine ? `<small class="prod-pop-code">${codeLine}</small>` : ''}
  </span>`;
}

function seriesRow(e, inRoom, codesInRoom, open) {
  const vs = e.family.variants, n = vs.length;
  const facts = productPop(e);
  // The colour picked for this series (its photos and the lights it adds); none: as the track.
  const fins = e.finishes || [], chosen = fins.some((f) => f.code === app.pickFinish[e.id]) ? app.pickFinish[e.id] : null;
  const colours = fins.length > 1 ? `<div class="series-colours" role="group" aria-label="${esc(`${e.name} colours`)}"><small>Colour <b>${esc(chosen ? fins.find((f) => f.code === chosen).name : 'to match the track')}</b></small><span class="track-pop-chips">${fins.map((f) => `<button type="button" class="opt-swatch" data-series-colour="${esc(e.id)}" data-fcode="${esc(f.code)}" aria-pressed="${f.code === chosen}" aria-label="${esc(f.name)}" title="${esc(f.name)}"><span class="swatch dot" style="background:${C.swatch(f.code)}"></span></button>`).join('')}</span></div>` : '';
  const item = (x) => {
    const n = (x.code && codesInRoom.get(x.code)) || 0, here = n > 0, pinned = e.matched && x.code === e.code;
    return `<button type="button" class="result series-item${here ? ' is-in-room' : ''}${pinned ? ' is-match' : ''}${x.code ? '' : ' no-code'}" data-entry="${esc(e.id)}" data-code="${esc(x.code || '')}"${x.code ? ` data-drag-code="${esc(x.code)}" data-drag-name="${esc(e.name)}"${chosen ? ` data-drag-finish="${esc(chosen)}"` : ''}` : ''} aria-label="${esc(`${e.name}${x.code ? ` ${x.code}` : ''}, ${sizeWord(e.type, x)}${here ? `, ${n} added` : ''}${x.code ? '' : ', order code to be confirmed'}`)}" title="${esc(x.code ? `Order code ${x.code}` : `${e.name}: order code to be confirmed by Archilight`)}">
      ${here ? `<span class="added-badge" aria-hidden="true">Added · ${n}</span>` : ''}
      <span class="result-photo">${pic(x.model, chosen, e.type, true)}</span>
      <span class="result-text"><span class="result-name">${esc(x.code || e.name)}</span><small>${esc(sizeWord(e.type, x))}</small>${dimsWord(e, x) ? `<small class="dims-line" title="Size from the catalogue drawing">${esc(dimsWord(e, x))}</small>` : ''}${useLine(e.type, x) ? `<small class="use-line" title="Rough guide: the pool of light on the floor under it, from this ceiling height">${esc(useLine(e.type, x))}</small>` : ''}${x.code ? '' : '<small class="order-code">Code to be confirmed</small>'}</span>
    </button>`;
  };
  return `<section class="series${open ? ' is-open' : ''}">
    <div class="series-head-wrap"><button type="button" class="series-head" data-series="${esc(e.id)}" aria-expanded="${open}" aria-controls="series-${esc(e.id)}"${e.code ? ` data-drag-code="${esc(e.code)}" data-drag-name="${esc(e.name)}"` : ''}>
      <span class="series-pic">${pic(e.model, null, e.type, true)}</span>
      <span class="series-text"><span class="series-name">${esc(e.name)}${inRoom ? ` <span class="series-in" title="In the room">${vs.reduce((k, x) => k + ((x.code && codesInRoom.get(x.code)) || 0), 0)} added</span>` : ''}</span><small>${n > 1 ? `${n} products · ` : ''}${wattRange(e.watts)}</small></span>
      <span class="series-arrow">${icon('down')}</span>
    </button>${infoButton(`light-${e.id}`, `About ${e.name}`, facts, { cls: 'series-info' })}</div>
    <div class="series-body" id="series-${esc(e.id)}"${open ? '' : ' hidden'}>${colours}<div class="card-grid">${vs.map(item).join('')}</div></div>
  </section>`;
}

// What a model is for, in a few plain words, from its beam and the room's ceiling height: a rough
// guide (no photometric data), e.g. "Narrow: art, objects · Ø 1.1 m pool". Watts say how bright.
function useLine(type, x) {
  if (type === 'linear') return 'An even line of light';
  if (type === 'pendant') return 'Hangs over a table or bench';
  const b = x.beamDeg;
  if (!b) return '';
  const word = b <= 20 ? 'Narrow: art, objects' : b <= 36 ? 'Medium: a table, a spot' : b <= 60 ? 'Wide: general light' : 'Very wide: even light';
  const h = app.state.room.height / 1000;
  const d = 2 * h * Math.tan((b * Math.PI) / 360);
  return `${word} · Ø ${d.toFixed(1)} m pool`;
}

// A light card: photo, name and watts. Type, codes, beam and colour temperature are behind (i).
function resultCard(e, inRoom) {
  const facts = productPop(e, e.code ? `Order code ${esc(e.code)}` : 'Order code to be confirmed');
  return `<div class="result-wrap"><button type="button" class="result${inRoom ? ' is-in-room' : ''}${e.code ? '' : ' no-code'}" data-entry="${esc(e.id)}" data-code="${esc(e.code || '')}"${e.code ? ` data-drag-code="${esc(e.code)}" data-drag-name="${esc(e.name)}"` : ''} aria-label="${esc(`${e.name}, ${C.TYPES[e.type]}, ${wattRange(e.watts)}${inRoom ? ', in the room' : ''}${e.code ? '' : ', order code to be confirmed'}`)}">
      ${inRoom ? `<span class="result-marker">${ICON.check}</span>` : ''}
      <span class="result-photo">${pic(e.model, null, e.type, true)}</span>
      <span class="result-text"><span class="result-name">${esc(e.name)}</span><small>${wattRange(e.watts)}</small></span>
    </button>${infoButton(`light-${e.id}`, `About ${e.name}`, facts, { cls: 'result-info' })}</div>`;
}

// The Add tab's categories: tracks first (an empty room needs one), then the light types.
const CATS = [['tracks', 'Tracks', 'track'], ['spot', 'Spot', 'spot'], ['linear', 'Linear', 'linear'], ['pendant', 'Pendant', 'pendant'], ['wallwasher', 'Wall wash', 'wallwasher'], ['floor', 'Floor lamp', 'floor'], ['other', 'Other', 'other']];
// An empty room: a small picture of a track with lights on it, one line on what a track is, and the
// three steps as icons.
const START_ART = `<svg class="start-art" viewBox="0 0 220 120" aria-hidden="true" focusable="false">
  <defs><linearGradient id="start-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d9a4" stop-opacity=".85"/><stop offset="1" stop-color="#f3d9a4" stop-opacity="0"/></linearGradient></defs>
  <rect x="0" y="0" width="220" height="10" fill="#e8e6e1"/>
  <rect x="18" y="10" width="184" height="7" rx="1" fill="#1c1c1c"/>
  ${[52, 110, 168].map((x) => `<path d="M${x - 6} 34 L${x - 30} 112 H${x + 30} L${x + 6} 34Z" fill="url(#start-beam)"/><rect x="${x - 3}" y="17" width="6" height="7" fill="#1c1c1c"/><rect x="${x - 8}" y="22" width="16" height="13" rx="2" fill="#1c1c1c"/><rect x="${x - 6}" y="33" width="12" height="2" fill="#b8913f"/>`).join('')}
</svg>`;
const START_STEPS = [['track', 'Pick a track'], ['spot', 'Add lights'], ['send', 'Ask for a quote']];
const START_CARD = `<span class="start-card">
  <span class="start-top">${START_ART}<span class="start-text"><b>Start with a track</b><span>A slim rail on the ceiling. Lights clip on, slide along it and get their power from it.</span></span></span>
  <span class="start-steps">${START_STEPS.map(([ic, t], i) => `<span class="start-step"><span class="start-no">${i + 1}</span>${icon(ic)}<span>${t}</span></span>`).join('<span class="start-arrow" aria-hidden="true">›</span>')}</span>
</span>`;
const catNow = () => (app.query.trim() ? null : app.cat || (app.state.tracks.length ? 'spot' : 'tracks'));
const SHAPE_SIZE = { straight: '2 m', l: '2 + 2 m', rectangle: '2 × 2 m · 4 pieces', 'ceiling-wall': '2 + 2 m', 'soft-corner': 'Rounded corner, 90°', 'u-shape': 'Turns back, 180°' };
// What each shape is for, in plain words (the (i) on its card).
const SHAPE_USE = {
  straight: 'One line of lights, e.g. over a table, a bench or a corridor.',
  l: 'Two lines meeting at a square corner: light two sides of a room.',
  rectangle: 'A frame of track around the room: light every wall and the middle.',
  'ceiling-wall': 'Runs along the ceiling and down a wall: light the ceiling side and the wall.',
  'soft-corner': 'Like the L shape, but the corner is a smooth 90° curve (0.8 m radius).',
  'u-shape': 'Goes out, curves back 180° and returns: two parallel lines joined by a curve.',
};
const shapeHit = (c, q) => C.norm(q).split(' ').filter(Boolean).every((w) => C.norm(`${c.name} ${c.label} track tracks`).split(' ').some((t) => t.startsWith(w)));

// A track card: the shape drawing and its name. Drag it into the room, or tap to add it.
// What a shape is made of (the power feed and end caps go on the parts list too).
const SHAPE_PARTS = {
  straight: ['1 track, 2 m'],
  l: ['2 tracks, 2 m each', '1 flat corner'],
  rectangle: ['4 tracks, 2 m each', '4 flat corners'],
  'ceiling-wall': ['2 tracks, 2 m each', '1 inside corner, ceiling to wall'],
  'soft-corner': ['2 tracks, 1.5 m each', '1 curved piece, 90°, 0.8 m radius'],
  'u-shape': ['2 tracks, 1.5 m each', '1 curved piece, 180°, 0.8 m radius'],
};
const TRACK_PHOTO = (type, curved) => `assets/m7/tracks/${curved ? 'curve-' : ''}${(curved && type !== 'M7E' ? 'M7A' : type).toLowerCase()}.webp`;
// The (i) on a track shape card: a photo of the real track, its specs, what the shape is made of,
// and the fitting and colour new tracks get (tap to change them; the popover stays open).
function shapePop(c) {
  const curved = Boolean(CURVED_SHAPES[c.shape]);
  const name = c.shape === 'straight' ? 'Straight track' : `${c.name} track`;
  const types = MOUNT_CARDS.filter((m) => !curved || ['M7A', 'M7E'].includes(m.type));
  const type = types.some((m) => m.type === app.add.type) ? app.add.type : 'M7A';
  const spec = M7TRACKS.find((s) => s.type === type);
  const fins = trackFinishes(type);
  const finish = fins.some((f) => f.code === app.add.finish) ? app.add.finish : fins.find((f) => f.code === 'F09')?.code || fins[0]?.code;
  const finName = fins.find((f) => f.code === finish)?.name || '';
  return `<span class="prod-pop track-pop" data-shape-pop="${c.shape}">
    <span class="prod-pop-head"><span class="prod-pop-pic"><img src="${TRACK_PHOTO(type, curved)}" alt="" loading="lazy" decoding="async"></span><span class="prod-pop-name"><b>${esc(name)}</b><small>M7 48 V track · ${esc(MOUNT_WORD[type])}</small></span></span>
    <span class="pop-use">${esc(SHAPE_USE[c.shape] || c.label)}</span>
    <span class="prod-pop-tags"><span>48 V</span><span>${spec.profile.w} × ${spec.profile.h} mm</span><span>Cut to length on site</span></span>
    <span class="track-pop-parts">${SHAPE_PARTS[c.shape].map((p) => `<span>${esc(p)}</span>`).join('')}<small>Power feed and end caps go on your parts list.</small></span>
    <span class="track-pop-opt"><small>Fitting</small><span class="track-pop-chips">${types.map((m) => `<button type="button" class="opt-chip" data-add-type="${m.type}" aria-pressed="${m.type === type}">${esc(m.name)}</button>`).join('')}</span></span>
    <span class="track-pop-opt"><small>Colour <b>${esc(finName)}</b></small><span class="track-pop-chips">${fins.map((f) => `<button type="button" class="opt-swatch" data-add-finish="${f.code}" aria-pressed="${f.code === finish}" aria-label="${esc(f.name)}" title="${esc(f.name)}"><span class="swatch dot" style="background:${C.swatch(f.code)}"></span></button>`).join('')}</span></span>
    ${curved ? '<small class="pop-note">Curves come in the surface and recessed tracks only.</small>' : ''}
  </span>`;
}
// After a fitting or colour is picked in a shape popover: redraw the open popovers' insides only.
function refreshShapePops() {
  for (const el of document.querySelectorAll('[data-shape-pop]')) {
    const c = SHAPE_CARDS.find((x) => x.shape === el.dataset.shapePop);
    if (c) el.outerHTML = shapePop(c);
  }
}

function shapeCard(c) {
  const name = c.shape === 'straight' ? 'Straight track' : `${c.name} track`;
  const info = shapePop(c);
  return `<div class="result-wrap"><button type="button" class="result track-card" data-add-shape="${c.shape}" data-drag-shape="${c.shape}" data-drag-name="${esc(name)}" aria-label="${esc(`Add a ${name.toLowerCase()}`)}">
      <span class="result-photo">${shapeDrawing(c.shape)}</span>
      <span class="result-text"><span class="result-name">${esc(c.shape === 'straight' ? 'Straight' : c.name)}</span><small>${SHAPE_SIZE[c.shape] || ''}</small></span>
    </button>${infoButton(`shape-${c.shape}`, `About the ${name.toLowerCase()}`, info, { cls: 'result-info' })}</div>`;
}

// The Soar floor lamp in the Tracks category: a pole with its own track, standing on the floor.
const soarHit = (q) => C.norm(q).split(' ').filter(Boolean).every((w) => C.norm('soar floor lamp standing pole stand').split(' ').some((t) => t.startsWith(w)));
function soarCard() {
  const info = popText('<b>Torchere floor lamp</b>', 'A pole on a base with a track up its front for heads (spots and small lights). Its power supply is built in: it plugs into a wall socket.',
    'Round, slim or square base; 1.81 or 2.31 m tall; matte white or black.', 'Order codes KC-TC-… (one per base and height).');
  return `<div class="result-wrap"><button type="button" class="result track-card" data-add-stand="SR0101" aria-label="Add a Torchere floor lamp">
      <span class="result-photo"><img src="assets/m7/soar/soar-round.webp" alt="" loading="lazy" decoding="async"></span>
      <span class="result-text"><span class="result-name">Torchere</span><small>1.81 or 2.31 m</small></span>
    </button>${infoButton('soar', 'About the Torchere floor lamp', info, { cls: 'result-info' })}</div>`;
}

function renderResults() {
  const q = app.query.trim(), cat = catNow();
  const shapes = cat === 'floor' ? [] : cat === 'tracks' ? SHAPE_CARDS : q ? SHAPE_CARDS.filter((c) => shapeHit(c, q)) : [];
  const lights = cat === 'tracks' || cat === 'floor' ? [] : C.search(app.query, cat || 'all');
  const inRoom = C.inRoomIds(app.state);
  const codesInRoom = new Map();
  for (const l of app.state.lights) codesInRoom.set(l.code, (codesInRoom.get(l.code) || 0) + 1);
  app.openSeries ||= new Set();
  const key = `${q}|${cat}|${[...inRoom].join(',')}|${[...codesInRoom].map((x) => x.join(':')).join(',')}|${[...app.openSeries].join(',')}|${JSON.stringify(app.pickFinish)}|${app.add.type}|${app.add.finish}|${app.state.room.height}`;
  const soar = cat === 'floor' || (q && soarHit(q)) ? [soarCard()] : [];
  const n = shapes.length + lights.length + soar.length;
  $('#search-status').textContent = q ? (n ? `${n} match${n === 1 ? '' : 'es'}.` : 'No match.') : '';
  if (key === app.resultsKey && $('#results').childElementCount) return;
  app.resultsKey = key;
  const box = $('#results');
  if (!n) {
    box.innerHTML = `<p class="muted empty-results">No match for “${esc(app.query)}”. <button type="button" class="link" data-action="clear-search">Show all</button></p>`;
    return;
  }
  const note = [
    /\bdown ?lights?\b/i.test(q) ? 'M7 has no recessed downlights. These track spotlights shine straight down and do the same job.' : '',
    C.isDimQuery(q) ? 'Dimming (for example DALI) is set by the power supply and the version of each light, not by the model you pick here. All these lights are shown: say you want dimming, and which kind, in your enquiry, and Archilight confirms it.' : '',
  ].filter(Boolean).map((t) => `<p class="search-note">${esc(t)}</p>`).join('');
  box.innerHTML = `${note}<div class="card-grid">${shapes.map(shapeCard).join('')}${soar.join('')}</div>${lights.length ? `<div class="series-list">${lights.map((e) => seriesRow(e, inRoom.has(e.id), codesInRoom, Boolean(q) || app.openSeries.has(e.id))).join('')}</div>` : ''}`;
}

// The selected light, over the room: its name, codes, and its track.
function editorHtml() {
  const L = app.state, ref = app.selected;
  if (ref?.type === 'track' || ref?.type === 'light') return ''; // everything is on the bar (toolsHtml) // everything for a light is on the bar (toolsHtml)
  if (ref?.type === 'light-window') {
    const l = L.lights.find((x) => x.id === ref.id);
    const found = l && variantByCode(l.code);
    if (!found) return '';
    const t = L.tracks.find((x) => x.id === l.track);
    const v = found.variant;
    const facts = [C.TYPES[found.family.type], `${v.watts} W`, v.beamDeg ? `Beam ${v.beamDeg}°` : null, v.finishes.find((f) => f.code === l.finish)?.name].filter(Boolean);
    const models = found.family.variants;
    const modelLabel = (x) => [x.code, `${x.watts} W`, found.family.type === 'linear' ? `${x.lengthMm / 10} cm long` : null,
      found.family.type === 'pendant' && x.bodySize ? `${x.bodySize.h / 10} cm body` : null, x.beamDeg ? `${x.beamDeg}°` : null].filter(Boolean).join(' · ');
    const aimable = T.isAdjustable(l) && t.surface === 'ceiling';
    const mood = moodFor(found.family.id);
    return `<div class="editor product-card">${mood ? `<img class="mood" src="${esc(mood)}" alt="${esc(`${found.family.name} in a room, from the Archilight catalogue`)}" decoding="async">` : ''}<span class="result-photo">${pic(v.model, l.finish, found.family.type)}</span><div>
      <p class="editor-name">${esc(found.family.name)}${code(v.code)}</p>
      <p class="facts">${facts.map(esc).join(' · ')}</p>
      <div class="editor-fields">
        ${aimable ? `<label>Aim<select name="light-aim" data-light="${l.id}">${options(T.AIMS, l.aim)}</select></label>` : ''}
        ${aimable && l.aim === 'wall' ? `<label>Tilt <output>${l.tiltDeg}°</output><input type="range" name="light-tilt" data-light="${l.id}" min="5" max="90" step="5" value="${l.tiltDeg}"></label>` : ''}
      </div>
      <p class="muted small" title="${esc(`On the ${T.trackName(t).toLowerCase()}`)}">${esc(trackNo(L, t.id))} · order code ${esc(v.code || 'to be confirmed')}</p>
    </div>${variantPicks(l, found, modelLabel)}<div class="actions"><button type="button" data-action="deselect">Done</button></div></div>`;
  }
  return '';
}

// The picked light's other models and colours, as photo cards: a different size or colour is seen,
// not read from a list. A model with no order code yet shows dimmed and cannot be picked.
function variantPicks(l, found, modelLabel, only = null) {
  const fam = found.family, v = found.variant;
  const finishOf = (x) => (x.finishes.some((f) => f.code === l.finish) ? l.finish : x.finishes[0].code);
  const size = (x) => (fam.type === 'linear' ? `${x.lengthMm / 10} cm` : fam.type === 'pendant' && x.bodySize ? `${x.bodySize.h / 10} cm` : `${x.watts} W`);
  const card = (attrs, on, img, name, small, title, off = false) => `<button type="button" class="pick-card${on ? ' is-chosen' : ''}" ${attrs} aria-pressed="${on}" title="${esc(title)}"${off ? ' aria-disabled="true"' : ''}>${on ? `<span class="result-marker">${icon('check')}</span>` : ''}<span class="pick-photo">${img}</span><span class="pick-name">${esc(name)}</span>${small ? `<small>${esc(small)}</small>` : ''}</button>`;
  const models = fam.variants.length > 1 ? `<div class="pick-label"><span id="model-pick">Size</span></div>
    <div class="pick-cards photo-picks" role="group" aria-labelledby="model-pick">${fam.variants.map((x) => card(
      x.code ? `data-light="${l.id}" data-light-model="${esc(x.code)}"` : 'data-no-code', x.code === l.code, pic(x.model, finishOf(x), fam.type),
      size(x), x.code || '', x.code ? modelLabel(x) : `${modelLabel(x)} (order code to be confirmed by Archilight)`, !x.code)).join('')}</div>` : '';
  const colours = v.finishes.length > 1 ? `<div class="pick-label"><span id="colour-pick">Colour</span></div>
    <div class="pick-cards photo-picks" role="group" aria-labelledby="colour-pick">${v.finishes.map((f) => card(
      `data-light="${l.id}" data-light-finish="${f.code}"`, f.code === l.finish, pic(v.model, f.code, fam.type), f.name, '', f.name)).join('')}</div>` : '';
  const pick = only === 'size' ? models : only === 'colour' ? colours : models + colours;
  return pick ? `<div class="variant-picks">${pick}</div>` : '';
}

// The bar's Size or Colour panel: the light's models or colours as small photo cards.
function photoCards(l, found, kind) {
  const html = variantPicks(l, found, (x) => [x.code, `${x.watts} W`, x.beamDeg ? `${x.beamDeg}°` : null].filter(Boolean).join(' · '), kind);
  return html ? `<div class="tool-panel">${html}</div>` : '';
}
// Colour temperature and beam: chips with plain words; the beam chips say the pool of light it makes.
const CCT_WORD = { 2700: 'Extra warm', 3000: 'Warm', 3500: 'Neutral', 4000: 'Cool' };
function warmthPicks(l, v) {
  const now = lightCct(l, v), many = app.state.lights.filter((x) => variantByCode(x.code)?.variant.cct?.includes(now)).length > 1;
  return `<div class="chips cct-chips" role="group" aria-label="Colour temperature">${(v.cct || []).map((k) => `<button type="button" class="chip" data-light="${l.id}" data-light-cct="${k}" aria-pressed="${k === now}"><b>${k} K</b><small>${esc(CCT_WORD[k] || '')}</small></button>`).join('')}</div>
    ${many ? `<button type="button" class="link" data-light="${l.id}" data-cct-all="${now}">Use ${now} K for every light</button>` : ''}`;
}
function beamPicks(l, v) {
  const now = lightBeam(l, v), h = app.state.room.height / 1000;
  return `<div class="chips beam-chips" role="group" aria-label="Beam">${beamChoices(v).map((b) => `<button type="button" class="chip" data-light="${l.id}" data-light-beam="${b}" aria-pressed="${b === now}"><b>${b}°</b><small>Ø ${(2 * h * Math.tan((b * Math.PI) / 360)).toFixed(1)} m</small></button>`).join('')}</div>
    <p class="muted small">The lens fitted to the light. Ø is the pool of light on the floor, roughly.</p>`;
}

// The bar's Aim panel: straight down or towards the wall, and how far it tilts.
// Aim: three ways, then the tilt (towards the wall or your angle) and, for your angle, the turn:
// a small dial seen from above and turn left / right by 15°, or the slider.
function aimControls(l) {
  const pan = Number.isFinite(l.panDeg) ? l.panDeg : 0, r = (pan * Math.PI) / 180;
  const dial = `<svg class="pan-dial" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="24" cy="24" r="20"/><path d="M24 4v4"/><line x1="24" y1="24" x2="${(24 + Math.sin(r) * 17).toFixed(1)}" y2="${(24 - Math.cos(r) * 17).toFixed(1)}"/><circle class="hub" cx="24" cy="24" r="3"/></svg>`;
  // One grid for both sliders: name | (turn left) | slider | (turn right) | value, so they line up.
  const tilt = `<span class="aim-name">Tilt</span><span></span><input type="range" name="light-tilt" data-light="${l.id}" min="5" max="90" step="5" value="${l.tiltDeg}" aria-label="Tilt"><span></span><output class="aim-value">${l.tiltDeg}°</output>`;
  const turn = `<span class="aim-name">Turn</span><button type="button" class="step-button" data-light="${l.id}" data-pan-step="-15" aria-label="Turn left 15°" title="Turn left 15°" data-tip>${toolSvg('turn-left')}</button><input type="range" name="light-pan" data-light="${l.id}" min="0" max="345" step="15" value="${pan}" aria-label="Turn"><button type="button" class="step-button" data-light="${l.id}" data-pan-step="15" aria-label="Turn right 15°" title="Turn right 15°" data-tip>${toolSvg('turn')}</button><output class="aim-value">${pan}°</output>`;
  return `<div class="chips aim-chips">${T.AIMS.map(([k, n]) => `<button type="button" class="chip" data-light="${l.id}" data-light-aim="${k}" aria-pressed="${l.aim === k}">${esc(n)}</button>`).join('')}</div>
    ${l.aim !== 'down' ? `<div class="aim-grid">${tilt}${l.aim === 'free' ? turn : ''}</div>` : ''}
    ${l.aim === 'free' ? `<p class="aim-note">${dial}<span>Seen from above: 0° points to the back wall.</span></p>` : ''}`;
}
function aimPanel(l) {
  return `<div class="tool-panel aim-panel" role="group" aria-label="Aim">${aimControls(l)}</div>`;
}

function renderEditor() {
  // Keep "Exact position" open across redraws (each change to a field redraws the editor).
  const ex = $('#exact-track');
  if (ex) app.exact = { ...app.exact, 'exact-track': ex.open };
  const html = editorHtml();
  const el = $('#stage-editor');
  el.innerHTML = html;
  el.hidden = !html;
  renderTools();
  renderHint();
}

// ---- The toolbar by the picked track or light, and the hint line --------------------------------

const TOOL_ICON = {
  look: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  turn: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
  'turn-left': '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v5h5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V4H4v12h4"/>',
  colour: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z"/>',
  remove: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  // The direction keys at a picked track end (js/m7/grow.js DIRS).
  on: '<path d="M4 12h15"/><path d="M14 7l5 5-5 5"/>',
  left: '<path d="M17 20v-7a3 3 0 0 0-3-3H5"/><path d="M9 6 5 10l4 4"/>',
  right: '<path d="M7 20v-7a3 3 0 0 1 3-3h9"/><path d="M15 6l4 4-4 4"/>',
  down: '<path d="M3 5h13v14"/><path d="M11 14l5 5 5-5"/>',
  up: '<path d="M8 21V7h12"/><path d="M16 3l4 4-4 4"/>',
  back: '<path d="M4 5v14"/><path d="M20 12H8"/><path d="M12 8l-4 4 4 4"/>',
  size: '<rect x="3" y="10" width="6" height="9"/><rect x="12" y="5" width="9" height="14"/>',
  fitting: '<path d="M3 5h18"/><path d="M8 5v4h8V5"/><path d="M10 9v3h4V9"/><path d="M9 12h6l-1 5h-4z"/>',
  length: '<path d="M3 12h18"/><path d="M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
  curve: '<path d="M5 20v-6a8 8 0 0 1 8-8h6"/>',
  base: '<path d="M12 3v14"/><path d="M5 20h14"/><path d="M8 17h8l1 3H7z"/>',
  height: '<path d="M12 3v18"/><path d="M8 7l4-4 4 4M8 17l4 4 4-4"/>',
  even: '<path d="M4 5v14M20 5v14"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/>',
  aim: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  warmth: '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0Z"/><path d="M12 9v7"/>',
  beam: '<path d="M10 3h4v4h-4z"/><path d="M10 7 5 21M14 7l5 14"/><path d="M7 21h10"/>',
  'curve-left': '<path d="M17 21v-5a9 9 0 0 0-9-9H5"/><path d="M8 3 4 7l4 4"/>',
  'curve-right': '<path d="M7 21v-5a9 9 0 0 1 9-9h3"/><path d="M16 3l4 4-4 4"/>',
};
const GROW_LABEL = { on: 'Straight on', left: 'Turn left', right: 'Turn right', 'curve-left': 'Curve left', 'curve-right': 'Curve right', down: 'Down the wall', up: 'Up to the ceiling', back: 'Shorter' };
const toolSvg = (key) => `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${TOOL_ICON[key]}</svg>`;
const tool = (key, label, extra = '') => `<button type="button" class="tool" data-tool="${key}"${extra}>${toolSvg(key)}<span>${label}</span></button>`;
// A direction key: dimmed, with the reason as its title, where that way does not fit.
// aria-disabled, not disabled: a tap still answers (touch has no hover title) by saying why in the hint.
const growKey = (o) => `<button type="button" class="tool" data-grow="${o.dir}"${o.ok ? '' : ` aria-disabled="true" title="${esc(o.why || '')}"`}>${toolSvg(o.dir)}<span>${GROW_LABEL[o.dir]}</span></button>`;

// The Size panel of a joined track: a small plan with each side numbered, and each side's length
// (- / + half a metre, or typed). The joints stay; the free tips move.
const LEG_WORD = (g) => (g.surface !== 'ceiling' ? 'Down the wall' : g.axis === 'u' ? 'Along the room' : 'Across the room');
function legsPanel(L, t) {
  const legs = runLegs(L, t.id);
  const pieces = T.runOf(L, t.id).map((x) => L.tracks.find((y) => y.id === x)).filter((x) => x?.surface === 'ceiling');
  let svg = '';
  if (pieces.length) {
    const seg = pieces.map((x) => [x.u, x.v, x.axis === 'u' ? x.u + x.lengthMm : x.u, x.axis === 'v' ? x.v + x.lengthMm : x.v, x.id]);
    const us = seg.flatMap((q) => [q[0], q[2]]), vs = seg.flatMap((q) => [q[1], q[3]]);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const k = 64 / Math.max(u1 - u0, v1 - v0, 1), X = (u) => 12 + (u - u0) * k + (64 - (u1 - u0) * k) / 2, Y = (v) => 12 + (v - v0) * k + (64 - (v1 - v0) * k) / 2;
    svg = `<svg class="legs-plan" viewBox="0 0 88 88" aria-hidden="true" focusable="false">${seg.map((q) => `<line x1="${X(q[0]).toFixed(1)}" y1="${Y(q[1]).toFixed(1)}" x2="${X(q[2]).toFixed(1)}" y2="${Y(q[3]).toFixed(1)}"/>`).join('')}${legs.map((g, i) => {
      const q = seg.find((x) => x[4] === g.id);
      return q ? `<text x="${((X(q[0]) + X(q[2])) / 2 + (q[1] === q[3] ? 0 : 8)).toFixed(1)}" y="${((Y(q[1]) + Y(q[3])) / 2 + (q[1] === q[3] ? -6 : 3)).toFixed(1)}">${i + 1}</text>` : '';
    }).join('')}</svg>`;
  }
  const rows = legs.map((g, i) => `<div class="leg-row" role="group" aria-label="${esc(`Side ${i + 1}, ${LEG_WORD(g).toLowerCase()}`)}">
      <span class="leg-no">${i + 1}</span><span class="leg-word">${esc(LEG_WORD(g))}</span>
      <button type="button" class="step-button" data-leg="${g.id}" data-leg-dir="less" data-leg-to="${Math.max(300, g.lengthMm - 500)}" aria-label="Side ${i + 1} half a metre shorter" title="Half a metre shorter" data-tip${g.lengthMm <= 300 ? ' disabled' : ''}>${icon('minus')}</button>
      <label class="leg-len"><span class="sr">Side ${i + 1} length (m)</span><input type="number" inputmode="decimal" step="0.1" min="0.3" name="leg-${g.id}" data-leg-input="${g.id}" value="${metres(g.lengthMm)}"></label><span class="leg-unit">m</span>
      <button type="button" class="step-button" data-leg="${g.id}" data-leg-dir="more" data-leg-to="${g.lengthMm + 500}" aria-label="Side ${i + 1} half a metre longer" title="Half a metre longer" data-tip>${icon('plus')}</button>
    </div>`).join('');
  return `<div class="legs-panel">${svg}<div class="legs-rows">${rows || '<p class="muted small">This shape is closed: drag it to move it.</p>'}<p class="muted small">Each side is cut to length on site. The corners stay where they are.</p></div></div>${dropField(t)}`;
}

function toolsHtml() {
  const L = app.state, ref = app.selected;
  if (ref?.type === 'track') {
    const t = L.tracks.find((x) => x.id === ref.id);
    if (!t) return '';
    const sw = trackFinishes(t.type).map(({ code: c, name: n }) => `<button type="button" class="swatch" data-finish="${c}" data-track="${t.id}" aria-pressed="${t.finish === c}" title="${n}" aria-label="${n}" style="background:${C.swatch(c)}"></button>`).join('');
    const keys = ref.end ? growOptions(L, t.id, ref.end, { curve: app.curve }).map(growKey).join('') : '';
    // No window for a track either: fitting, length, curve (base and height for a floor lamp) open
    // from the bar; its warnings show under the name.
    const open = (k) => ` aria-expanded="${app.panel === k}"`;
    const run = T.isRun(L, t.id), stand = isStand(t);
    const ids = T.runOf(L, t.id);
    const warn = check(L).filter((i) => ids.includes(i.where.track) && !i.where.light);
    const many = L.lights.filter((l) => l.track === t.id).length > 1;
    const curve = ref.end && CURVE_TYPES.includes(t.type);
    // A joined track: Size sets each side's length (and a hanging one's drop); Turn turns the whole shape.
    const legs = run ? runLegs(L, t.id) : [];
    const sizeKey = stand ? '' : run ? (legs.length || t.type === 'M7H' ? tool('size', 'Size', open('legs')) : '') : tool('length', 'Length', open('length'));
    const flat = run && ids.every((x) => L.tracks.find((y) => y.id === x)?.surface === 'ceiling');
    const html = stand
      ? `${tool('base', 'Base', open('base'))}${tool('height', 'Height', open('height'))}${many ? tool('even', 'Space evenly') : ''}${tool('copy', 'Copy')}`
      : `${tool('fitting', 'Fitting', open('fitting'))}${sizeKey}${curve ? tool('curve', 'Curve', open('curve')) : ''}${many ? tool('even', 'Space evenly') : ''}${run ? (flat ? tool('turn', 'Turn') : '') : `${tool('turn', 'Turn')}${tool('copy', 'Copy')}`}`;
    const s = stand && soarByModel(t.stand.model);
    const title = stand ? `${trackNo(L, t.id)} · Torchere ${s.sku} · ${(s.heightMm / 1000).toFixed(2)} m`
      : `${trackNo(L, t.id)} · ${T.runName(L, t.id)}`;
    const p = app.panel;
    const panel = p === 'fitting' && !stand ? `<div class="tool-panel">${mountCards(t.type, `data-track="${t.id}" data-mount`, 'Fitting', 'edit-mount', (type) => T.runMountWhyNot(L, t.id, type))}</div>`
      : p === 'length' && !stand ? `<div class="tool-panel form-panel">${run ? dropField(t) : pieceFields(L, t)}</div>`
      : p === 'legs' && run ? `<div class="tool-panel form-panel">${legsPanel(L, t)}</div>`
      : p === 'curve' && curve ? `<div class="tool-panel">${curveCards()}</div>`
      : p === 'base' && stand ? `<div class="tool-panel">${standPicks(t, 'base')}</div>`
      : p === 'height' && stand ? `<div class="tool-panel aim-panel">${standPicks(t, 'height')}</div>`
      : p === 'colour' ? `<div class="tool-swatches" role="group" aria-label="Colour">${sw}</div>` : '';
    const notes = warn.length ? `<div class="tools-warnings">${warn.map((i) => `<p class="warning ${i.severity}">${esc(i.message)}</p>`).join('')}</div>` : '';
    return { label: T.runName(L, t.id), title, keys, html: `${html}${tool('colour', 'Colour', open('colour'))}${tool('look', 'Look')}${tool('remove', 'Remove')}`, sw, panel: notes + panel };
  }
  if (ref?.type === 'light') {
    const l = L.lights.find((x) => x.id === ref.id);
    const found = l && variantByCode(l.code);
    if (!found) return '';
    // No info window for a light: its name on the bar, and its size, colour and aim open from the bar.
    const v = found.variant, fam = found.family, fs = v.finishes;
    const t = L.tracks.find((x) => x.id === l.track);
    const aimable = T.isAdjustable(l) && t?.surface === 'ceiling';
    const open = (k) => ` aria-expanded="${app.panel === k}"`;
    const warm = (v.cct || []).length > 1, beams = beamChoices(v).length > 1;
    const keys = `${fam.variants.length > 1 ? tool('size', 'Size', open('size')) : ''}${fs.length > 1 ? tool('colour', 'Colour', open('colour')) : ''}${warm ? tool('warmth', 'Warmth', open('warmth')) : ''}${beams ? tool('beam', 'Beam', open('beam')) : ''}${aimable ? tool('aim', 'Aim', open('aim')) : ''}${tool('copy', 'Copy')}${tool('look', 'Look')}${tool('remove', 'Remove')}`;
    const cct = lightCct(l, v), beam = lightBeam(l, v);
    const title = `${fam.name}${v.code ? ` · ${v.code}` : ''} · ${v.watts} W${cct ? ` · ${cct} K` : ''}${beam ? ` · ${beam}°` : ''}`;
    const panel = app.panel === 'size' ? photoCards(l, found, 'size') : app.panel === 'colour' ? photoCards(l, found, 'colour')
      : app.panel === 'warmth' && warm ? `<div class="tool-panel aim-panel">${warmthPicks(l, v)}</div>`
      : app.panel === 'beam' && beams ? `<div class="tool-panel aim-panel">${beamPicks(l, v)}</div>`
      : app.panel === 'aim' && aimable ? aimPanel(l) : '';
    return { label: fam.name, title, html: keys, panel };
  }
  return '';
}

function renderTools() {
  const el = $('#stage-tools');
  const t = toolsHtml();
  el.hidden = !t;
  el.classList.toggle('is-static', app.view3dFailed);
  if (!t) { el.innerHTML = ''; return; }
  el.setAttribute('aria-label', t.label);
  const panel = t.panel ?? (app.panel === 'colour' && t.sw ? `<div class="tool-swatches" role="group" aria-label="Colour">${t.sw}</div>` : '');
  el.innerHTML = `${t.title ? `<p class="tools-title">${esc(t.title)}</p>` : ''}${t.keys ? `<div class="tools-row grow-keys" role="group" aria-label="Grow this end">${t.keys}</div>` : ''}<div class="tools-row">${t.html}</div>${panel}`;
  placeTools();
}

// Each frame: keep the toolbar just above the picked thing (below it near the top), inside the view,
// never over it. It steps aside while something is dragged or the view is turned, panned or zoomed,
// and comes back, re-placed, once the view stops.
function placeTools() {
  const el = $('#stage-tools');
  if (!el || el.hidden || app.view3dFailed || !app.view3d) return;
  // Phones: the bar is a panel under the room (styles.css), never over the picture.
  if (phoneDock()) { el.classList.remove('is-busy'); el.style.transform = ''; return; }
  const busy = Boolean(app.dragStart || app.card?.active || app.view3d.moving);
  el.classList.toggle('is-busy', busy);
  const ref = app.selected;
  const s = (ref?.end && app.view3d.screenBox({ type: 'track-end', id: ref.id, end: ref.end })) || app.view3d.screenBox(ref);
  const box = $('.stage-view').getBoundingClientRect();
  if (!s) return;
  const w = el.offsetWidth, h = el.offsetHeight, gap = 14;
  // Kept over the 3D picture itself (on a phone the stage box also holds the hint strip and the card).
  const pic = app.view3d.renderer?.domElement?.getBoundingClientRect?.() ?? box;
  // Above the view bar too, when it sits along the bottom of the picture.
  const bar = $('.view-bar')?.getBoundingClientRect();
  const floor = bar && bar.height && bar.top > pic.top + pic.height / 2 ? Math.min(pic.bottom, bar.top) : pic.bottom;
  const lo = Math.max(0, pic.top - box.top) + 8, hi = Math.min(box.height, floor - box.top) - 8;
  const x0 = s.x0 - box.left, x1 = s.x1 - box.left, y0 = s.y0 - box.top, y1 = s.y1 - box.top;
  let left = (x0 + x1) / 2 - w / 2, top;
  if (y0 - h - gap >= lo) top = y0 - h - gap;                       // above it
  else if (y1 + gap + h <= hi) top = y1 + gap;                      // below it
  else if (x1 + gap + w <= box.width - 8 || x0 - gap - w >= 8) {    // beside it
    top = (y0 + y1) / 2 - h / 2;
    left = x1 + gap + w <= box.width - 8 ? x1 + gap : x0 - gap - w;
  } else top = (y0 + y1) / 2 > (lo + hi) / 2 ? lo : hi - h;        // no room: the edge further from it
  // Aiming a light, or picking its beam: the bar goes to the side away from the light, below the
  // top row, so the pool of light being adjusted stays in view.
  if (ref?.type === 'light' && ['aim', 'beam'].includes(app.panel)) {
    left = (x0 + x1) / 2 > box.width / 2 ? 16 : box.width - w - 16;
    top = lo + 112;
  }
  left = Math.min(Math.max(8, left), box.width - w - 8);
  top = Math.min(Math.max(lo, top), Math.max(lo, hi - h));
  // Never over the zoom buttons: to their left when they would meet.
  const zb = $('.zoom-pill')?.getBoundingClientRect();
  if (zb && zb.height) {
    const zl = zb.left - box.left, zt = zb.top - box.top, zbm = zb.bottom - box.top;
    if (left + w > zl && top < zbm && top + h > zt) left = Math.max(8, zl - w - 8);
  }
  // Never over the light-level chip: below it when they would meet.
  const chip = $('#light-chip');
  if (chip && !chip.hidden) {
    const cb = chip.getBoundingClientRect(), cl = cb.left - box.left, cr = cb.right - box.left, ct = cb.top - box.top, cbm = cb.bottom - box.top;
    if (cb.height && left < cr && left + w > cl && top < cbm && top + h > ct) top = Math.min(cbm + 8, Math.max(lo, hi - h));
  }
  // Never over the hint pill: below it when they would meet (a pill inside the picture; on a phone the
  // hint is a strip under it).
  const hint = $('#hint');
  if (hint && hint.textContent) {
    const hb = hint.getBoundingClientRect(), hl = hb.left - box.left, hr = hb.right - box.left, ht = hb.top - box.top, hbm = hb.bottom - box.top;
    const inPic = hb.top >= pic.top - 1 && hb.bottom <= pic.bottom + 1;
    if (hb.height && inPic && left < hr && left + w > hl && top < hbm && top + h > ht) top = hbm + 8;
  }
  el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

function hintNow() {
  if (app.live) return app.live;
  if (app.hint) return app.hint;
  const ref = app.selected;
  if (ref?.type === 'track' && ref.end) return { text: `Each key adds ${metres(GROW_STEP_MM)} m at this end, or takes it off.` };
  if (ref?.type === 'track' && isStand(app.state.tracks.find((t) => t.id === ref.id))) return { text: 'Drag the lamp across the floor. Add heads to its track from the Add list.' };
  if (ref?.type === 'track') return { text: 'Drag to move it, or onto a wall. Drag a round end to resize, or tap it to grow the track.' };
  if (ref?.type === 'light') return { text: 'Drag the light along its track.' };
  return { text: '' }; // nothing picked: the Add tab says what to do
}

function renderHint() {
  const h = hintNow(), el = $('#hint');
  if (el.textContent !== h.text) el.textContent = h.text;
  el.classList.toggle('is-bad', Boolean(h.bad));
  el.classList.toggle('is-empty', !h.text);
}

function onTool(name) {
  const ref = app.selected;
  if (!ref) return undefined;
  // On a joined track, Size opens its sides (the 'legs' panel).
  if (name === 'size' && ref.type === 'track') { app.panel = app.panel === 'legs' ? null : 'legs'; return keepFocus(renderTools); }
  if (['colour', 'size', 'aim', 'fitting', 'length', 'curve', 'base', 'height', 'warmth', 'beam'].includes(name)) { app.panel = app.panel === name ? null : name; return keepFocus(renderTools); }
  if (name === 'even' && ref.type === 'track') return commit(T.spaceEvenly(app.state, ref.id));
  if (name === 'remove') return removeSelected();
  // Look: the view glides close to the picked light (or a track's first light), the same as a
  // double click; Centre (or the Room view) brings the whole room back.
  if (name === 'look') { if (app.view3d?.closeUp(ref)) app.closeHinted = true; return undefined; }
  if (name === 'copy') {
    if (ref.type === 'light' && app.state.lights.length >= MAX_LIGHTS) return toast(`Up to ${MAX_LIGHTS} lights here.`);
    const r = T.copyItem(app.state, ref);
    if (!r.id) return undefined;
    app.selected = { type: ref.type, id: r.id };
    return commit(r.layout, [], { hint: { text: ref.type === 'track' ? 'Copied. Drag the copy where you want it.' : 'Copied onto the same track.' } });
  }
  if (name === 'turn' && ref.type === 'track') {
    const r = T.isRun(app.state, ref.id) ? turnRun(app.state, ref.id) : T.turn(app.state, ref.id);
    if (r.layout === app.state) { app.hint = { text: r.notice, bad: true }; return renderHint(); }
    app.selected = { type: 'track', id: ref.id }; // a picked tip may now be the other end
    return commit(r.layout, [], { hint: r.notice ? { text: r.notice } : null });
  }
  return undefined;
}

// A direction key: one step from the picked end (one Undo step). The new tip stays picked, so the
// next press goes on from there; a refusal changes nothing and the hint line says why. No camera move.
function onGrow(dir) {
  const ref = app.selected;
  if (ref?.type !== 'track' || !ref.end) return undefined;
  const r = grow(app.state, ref.id, ref.end, dir, { curve: app.curve });
  if (r.layout === app.state) {
    app.hint = { text: r.notice || T.DOES_NOT_FIT, bad: true };
    return renderHint();
  }
  app.selected = { type: 'track', id: r.id, end: r.end };
  return commit(r.layout, [], { hint: r.notice ? { text: r.notice } : null });
}

const cards = new WeakMap();
function card(L = app.state) {
  if (!cards.has(L)) cards.set(L, T.lightCardFor(L));
  return cards.get(L);
}


// The light level as a tip on the room picture (top left): a plain sentence (a bit dark / about
// right / brighter than needed) and "Rough guide only". Tap it for the numbers and what to do.
const BAND_TIP = { dim: 'The room looks a bit dark', ok: 'Light looks about right', bright: 'Brighter than it needs', patchy: 'Some of the room is dark' };
function lightChipHtml() {
  const c = card();
  if (!c) return '';
  // No lights yet: no verdict, just what to do first.
  if (!app.state.lights.length) return `<span class="light-chip light-band-none is-waiting">${icon('sun')}<span class="chip-text"><span class="chip-word">Add lights to check the light level</span></span></span>`;
  const tip = BAND_TIP[c.band] || 'Light level';
  const more = c.band === 'ok' ? 'Details' : 'How to improve';
  const details = popText(
    `<b>${esc(tip)}</b>`,
    `About ${esc(c.numbers)}.${Number.isFinite(c.cover) ? ` About ${c.cover}% of the room is near a pool of light.` : ''}`,
    c.advice ? `<b>${c.band === 'ok' ? 'Tip' : 'How to improve'}:</b> ${esc(c.advice)}` : '',
    app.day ? 'The picture shows daylight now. This estimate counts your lights only: turn Daylight off to see them in the evening.' : '',
    '<small class="pop-note">Rough guide only: an estimate to guide you, not a lighting calculation. Real light depends on the room, its surfaces and where the lights point. Archilight can help with any plan.</small>');
  return `<span class="pop-wrap light-chip-wrap"><button type="button" class="light-chip light-band-${c.band || 'none'}" data-pop="light-level" aria-expanded="false" aria-controls="pop-light-level" aria-label="${esc(`${tip}. About ${c.numbers}. Rough guide only. ${more}`)}">${icon(c.band === 'ok' ? 'check' : 'sun')}<span class="chip-text"><span class="chip-word">${esc(tip)}</span><small><b class="chip-lux">${Number.isFinite(c.lux) ? `${c.lux}${Number.isFinite(c.target) ? ` / ${c.target}` : ''} lx` : 'Rough guide'}</b> · <span class="chip-more">${more} ›</span></small></span></button><span class="pop" id="pop-light-level" role="dialog" aria-label="About the light level" tabindex="-1" hidden>${details}</span></span>`;
}

// The first real problem (red), in words, under the light chip: the red dot in the room alone is
// easy to miss. A tap picks the track or light it is about.
function problemPill() {
  // Problems first (red); with none, advice (amber).
  const L = app.state, all = check(L), red = all.filter((i) => i.severity === 'problem');
  const bad = red.length ? red : all;
  if (!bad.length) return '';
  const i = bad[0], more = bad.length > 1 ? ` <small>+${bad.length - 1} more</small>` : '';
  const where = issueWhere(L, i).split(':')[0].split(' (')[0];
  return `<button type="button" class="problem-pill${red.length ? '' : ' is-advice'}" data-pick="${i.where.light ? 'light' : 'track'}" data-id="${esc(i.where.light || i.where.track)}" title="${esc(i.message)}">${icon('warning')}<span><b>${esc(where)}</b> ${esc(i.message.split('. ')[0])}.${more}</span></button>`;
}

function renderLightChip() {
  const box = $('#light-chip');
  const html = itemCount() ? lightChipHtml() + problemPill() : '';
  box.hidden = !html;
  const open = box.querySelector('[aria-expanded="true"]');
  if (box.dataset.html !== html && !open) { box.innerHTML = html; box.dataset.html = html; }
  $('.stage-view')?.style.setProperty('--chip-h', `${box.hidden ? 0 : box.offsetHeight}px`);
}

function announceLight() {
  const c = card();
  const msg = c ? `Light level: ${c.headline}. ${c.evenness}.` : '';
  const el = $('#light-status');
  if (el && el.textContent !== msg) el.textContent = msg;
}

const stepper = (row) => `<span class="stepper"><button type="button" data-step="-1" data-row="${esc(row.key)}" aria-label="One fewer ${esc(row.name)}" title="One fewer" data-tip>${icon('minus')}</button><output aria-label="How many">${row.qty}</output><button type="button" data-step="1" data-row="${esc(row.key)}" aria-label="One more ${esc(row.name)}" title="One more" data-tip>${icon('plus')}</button></span>`;

// A light row: photo, name (a tap opens its editor over the room), how many, its colour. With
// several of one kind, small numbered buttons pick each one.
function lightRow(row) {
  const sel = app.selected?.type === 'light' ? app.selected.id : null;
  const drop = row.drop
    ? `<label class="drop" title="${row.drop.minCm} to ${row.drop.maxCm} cm of cable">Drop (cm)<input type="number" inputmode="numeric" step="1" min="${row.drop.minCm}" max="${row.drop.maxCm}" name="drop" data-row="${esc(row.key)}" value="${row.drop.cm}"></label>` : '';
  const each = row.ids.length > 1 ? `<span class="edit-each">${row.ids.map((id, i) => `<button type="button" class="edit-light" data-pick="light" data-id="${esc(id)}" aria-label="${esc(`Edit ${row.name} ${i + 1} of ${row.ids.length}`)}" title="Edit this one" aria-pressed="${id === sel}">${i + 1}</button>`).join('')}</span>` : '';
  return `<li class="row light-row">
    <span class="row-pic" data-drag-code="${esc(row.orderCode)}" data-drag-finish="${esc(row.finishCode)}" data-drag-name="${esc(row.name)}" title="Drag into the room for one more">${pic(row.model, row.finishCode, row.type === 'Pendant' ? 'pendant' : row.type === 'Linear light' ? 'linear' : 'spot', true)}</span>
    <div class="row-text">
      <p class="row-name"><button type="button" class="name-button" data-pick="light" data-id="${esc(row.ids[0])}" aria-pressed="${row.ids.includes(sel)}" aria-label="${esc(`Edit ${row.name}, ${row.type}, ${row.watts} W, ${row.finish}`)}" title="${esc(`${row.type} · ${row.watts} W${row.orderCode ? ` · ${row.orderCode}` : ''}`)}">${esc(row.name)}</button></p>
      <p class="row-meta">${finishDot(row.finishCode, row.finish)}<span>${esc(row.finish)} · <span class="nowrap">${row.watts} W</span>${row.cct ? ` · <span class="nowrap">${row.cct} K</span>` : ''}${row.beamDeg ? ` · <span class="nowrap">${row.beamDeg}°</span>` : ''}</span></p>
      ${each ? `<p class="row-each">${each}</p>` : ''}
      ${drop}
    </div>
    <div class="row-side">${stepper(row)}${iconButton('remove', `Remove ${row.name}`, `data-remove="${esc(row.key)}"`)}</div>
  </li>`;
}

// The whole panel and the bars around the room.
function renderShop() {
  renderItem();
  renderAdd();
  renderList();
  renderLightChip();
  renderEditor();
  renderBars();
  announceLight();
}

// A picked light: the left panel becomes its Item options (as IKEA's planner): photos, name and facts,
// order code, size, colour and aim as pictures, and other series of the same kind to swap to. The X (or
// a tap on empty room) goes back to the Add and List tabs.
function renderItem() {
  const L = app.state, ref = app.selected, box = $('#shop-item');
  const l = app.itemOpen && ref?.type === 'light' && L.lights.find((x) => x.id === ref.id);
  const found = l && variantByCode(l.code);
  $('#shop').classList.toggle('is-item', Boolean(found));
  box.hidden = !found;
  if (!found) { box.innerHTML = ''; app.itemPic = 0; return; }
  const fam = found.family, v = found.variant, t = L.tracks.find((x) => x.id === l.track);
  const finish = v.finishes.find((f) => f.code === l.finish)?.name;
  const mood = moodFor(fam.id);
  const pics = [pic(v.model, l.finish, fam.type, true), pic(v.model, l.finish, fam.type), mood ? `<img src="${esc(mood)}" alt="" decoding="async">` : ''].filter(Boolean);
  const at = Math.min(app.itemPic || 0, pics.length - 1);
  const ccts = v.cct?.length ? `${Math.min(...v.cct)}–${Math.max(...v.cct)} K` : '';
  const beamNow = lightBeam(l, v), cctNow = lightCct(l, v);
  const facts = [C.TYPES[fam.type], `${v.watts} W`, beamNow ? `beam ${beamNow}°` : null, cctNow ? `${cctNow} K` : ccts || null, fam.type === 'linear' ? `${v.lengthMm / 10} cm long` : null].filter(Boolean);
  const aimable = T.isAdjustable(l) && t?.surface === 'ceiling';
  const similar = C.search('', fam.type === 'wallwasher' ? 'wallwasher' : fam.type).filter((e) => e.id !== fam.id && e.code
    && (isStand(t) ? fitsStand(e.family) : e.family.compat.includes(t.type)) && (e.type !== 'pendant' || t.surface === 'ceiling'));
  const modelLabel = (x) => [x.code, `${x.watts} W`, x.beamDeg ? `${x.beamDeg}°` : null].filter(Boolean).join(' · ');
  box.innerHTML = `<div class="item-top"><button type="button" class="item-close" data-action="deselect" aria-label="Close item options">${icon('close')}</button><h2 class="item-heading">Item options</h2></div>
    <div class="item-body">
      <div class="item-gallery"><div class="item-pic">${pics[at]}</div>
        ${pics.length > 1 ? `<div class="item-thumbs" role="group" aria-label="Pictures">${pics.map((p, i) => `<button type="button" class="item-thumb" data-item-pic="${i}" aria-pressed="${i === at}" aria-label="Picture ${i + 1}">${p}</button>`).join('')}</div>` : ''}</div>
      <div class="item-facts"><h3 class="item-name">${esc(fam.name)}</h3><p class="item-line">${facts.map((x) => `<span class="nowrap">${esc(x)}</span>`).join(' · ')}</p>
        <p class="item-line">${esc(finish || '')}</p>
        <p class="item-code">Order code <b>${esc(v.code || 'to be confirmed by Archilight')}</b></p>
        <p class="item-where">On ${esc(trackNo(L, t.id))}</p></div>
      <div class="item-picks">${variantPicks(l, found, modelLabel)}
        ${(v.cct || []).length > 1 ? `<div class="pick-label"><span>Colour temperature</span></div>${warmthPicks(l, v)}` : ''}
        ${beamChoices(v).length > 1 ? `<div class="pick-label"><span>Beam</span></div>${beamPicks(l, v)}` : ''}
        ${aimable ? `<div class="pick-label"><span>Aim</span></div><div class="aim-panel">${aimControls(l)}</div>` : ''}</div>
      ${similar.length ? `<div class="item-similar"><h3 class="item-sub">${icon('swap')}<span>Swap with similar</span></h3>
        <div class="card-grid">${similar.map((e) => `<button type="button" class="result" data-swap="${esc(e.id)}" data-light="${l.id}" aria-label="${esc(`Swap for ${e.name}`)}"><span class="result-photo">${pic(e.model, null, e.type, true)}</span><span class="result-text"><span class="result-name">${esc(e.name)}</span><small>${wattRange(e.watts)}</small></span></button>`).join('')}</div></div>` : ''}
    </div>`;
}

// Add tab: a search, the category chips, one hint line and a grid of picture cards.
function renderAdd() {
  const L = app.state;
  const focused = document.activeElement?.id === 'search';
  if (!$('#search')) {
    $('#shop-search').innerHTML = `
      <label class="search">${icon('search')}<span class="sr">Search tracks and lights</span><input id="search" type="search" placeholder="What are you looking for?" autocomplete="off"></label>
      <p class="room-line" id="room-line"></p>
      <div class="cat-chips" role="group" aria-label="Category">${CATS.map(([k, label, ic]) => `<button type="button" class="cat-chip" data-cat="${k}" aria-pressed="false">${icon(ic)}<span>${label}</span></button>`).join('')}</div>
      <p class="add-hint" id="add-hint"></p>
      <div id="search-status" class="sr" role="status" aria-live="polite" aria-atomic="true"></div><div id="results"></div>
      <div id="light-status" class="sr" role="status" aria-live="polite" aria-atomic="true"></div>`;
  }
  const cat = catNow();
  for (const b of $('#shop-search').querySelectorAll('[data-cat]')) b.setAttribute('aria-pressed', String(b.dataset.cat === cat));
  const hint = $('#add-hint');
  if (cat === 'floor') {
    hint.innerHTML = `${icon('floor')}<span>Tap to stand it in the room</span>`;
    hint.title = 'A floor lamp with a fixed pole: it plugs into a wall socket. Then pick it and add spot heads to its pole.';
  } else if (cat === 'tracks' && !L.tracks.length) {
    // An empty room: where to start, and what a track is.
    // One line, folded: "New here? How it works". Opens to the picture and the three steps.
    hint.innerHTML = `<details class="start-help"${app.startOpen ? ' open' : ''}><summary>${icon('info')}<span><b>New here?</b> How it works</span>${icon('down', '', 'chev')}</summary>${START_CARD}</details>`;
    hint.querySelector('details').addEventListener('toggle', (e) => { app.startOpen = e.target.open; });
    hint.title = '';
  } else if (cat === 'tracks') {
    hint.innerHTML = `${icon('track')}<span>Tap to add, or drag into position</span>`;
    hint.title = 'A tap puts a new track in the middle of the ceiling. Drag it to put it on a wall or another spot.';
  } else {
    // Where a tapped light goes: said all the time, and that track is the picked one or the last one used.
    const t = L.tracks.find((x) => x.id === targetTrack());
    hint.innerHTML = t
      ? `${icon('track')}<span>Adding lights to <b>${esc(trackNo(L, t.id))}</b> · tap a light, or drag it</span>`
      : `${icon('track')}<span>Tap a light: it comes on a new ceiling track. Or drag it into the room.</span>`;
    hint.title = t ? `A tap puts the light on ${trackNo(L, t.id)}. Pick another track in the room to add to that one, or drag a light onto the ceiling for a new track.` : 'Drag onto the ceiling or a wall to choose where.';
  }
  renderRoomLine();
  renderResults();
  if (focused) $('#search').focus();
}

// The room's size near the Add list: a sample room until its size is set, with a link to the Room tab.
const mText = (mm) => (mm / 1000).toFixed(2).replace(/\.?0+$/, '');
function renderRoomLine() {
  const el = $('#room-line'), r = app.state.room, x = ROOMS[r.key];
  if (!el || !x) return;
  // A plan opened from a link is someone's own room, even at the sample size.
  const sample = !app.fromLink && x.size.every((v, i) => Math.abs(v * 1000 - [r.length, r.width, r.height][i]) < 1);
  const html = `${icon('size')}<span>${sample ? `Sample ${esc(x.label.toLowerCase())}` : `Your ${esc(x.label.toLowerCase())}`} · ${mText(r.length)} × ${mText(r.width)} m</span><button type="button" class="link" data-action="room-size">${sample ? 'Set your size' : 'Change'}</button>`;
  if (el.innerHTML !== html) el.innerHTML = html;
}

// Joined pieces count as one track.
const itemCount = (L = app.state) => runs(L).length + L.lights.length;

// List tab: everything in the room (tracks with their lights), the checks, then the parts and the quote.
function renderList() {
  const L = app.state;
  const rows = trackRows(L);
  const issues = check(L);
  const count = itemCount(L);
  const nParts = L.tracks.length ? partRows(L).reduce((n, x) => n + x.qty, 0) : 0;
  $('#notices').innerHTML = app.notices.map((n) => `<p class="notice">${esc(n)}</p>`).join('');
  $('#shop-list').innerHTML = `
    <div class="list-head"><h2 class="list-title" id="chosen-heading" tabindex="-1">In the room${count ? ` <small class="list-count">${runs(L).length} track${runs(L).length === 1 ? '' : 's'} · ${L.lights.length} light${L.lights.length === 1 ? '' : 's'}</small>` : ''}</h2>${L.tracks.length ? iconButton('remove', 'Remove all tracks and lights', 'data-action="clear-ask"', 'remove-all') : ''}</div>
    ${app.clearAsk && L.tracks.length ? `<div class="clear-ask" role="alertdialog" aria-label="Remove everything?"><p><b>Remove all tracks and lights?</b> Undo brings them back.</p><div class="room-ask-keys"><button type="button" class="primary" data-action="clear-all">Remove all</button><button type="button" data-action="clear-cancel">Cancel</button></div></div>` : ''}
    ${count ? '' : `<p class="empty-list">Nothing here yet.</p><button type="button" class="with-icon soft-button" data-tab="add">${icon('plus')}<span>Add a track</span></button>`}
    ${issues.length ? `<div class="warnings" role="group" aria-label="Things to check"><div class="pick-label">${icon('warning')}<span>Check ${issues.length}</span>${infoButton('checks-info', 'About these checks', popText('Warnings never stop you.', 'Red and amber dots in the room show where.', 'Archilight checks them with your enquiry.'))}</div>${issues.map((i) => `<button type="button" class="warning ${i.severity}" data-marker="${esc(T.markerKey(i))}" data-pick="${i.where.light ? 'light' : 'track'}" data-id="${esc(i.where.light || i.where.track)}" title="${esc(issueWhere(L, i))}"><span class="sr">${esc(issueWhere(L, i))}: </span>${esc(i.message)}</button>`).join('')}</div>` : ''}
    ${rows.length ? `<ul class="picks">${rows.map((r) => {
      const tr = L.tracks.find((x) => x.id === r.id);
      const on = app.selected?.type === 'track' && r.pieces.includes(app.selected.id);
      return `<li class="track-row${on ? ' is-picked' : ''}">
        <div class="track-row-head">${trackChip(r, tr, on)}${finishDot(tr.finish)}${iconButton('remove', `Remove ${trackNo(L, r.id)} and its lights`, `data-track="${r.id}" data-action="remove-track-row"`)}</div>
        ${r.lights.length ? `<ul class="picks nested">${r.lights.map(lightRow).join('')}</ul>` : `<button type="button" class="add-light-link" data-track="${r.id}" data-action="add-to-track">${icon('plus')}<span>Add a light</span></button>`}
      </li>`;
    }).join('')}</ul>` : ''}
    ${L.tracks.length ? `<div class="quote-part" id="quote-part">
      <div class="list-foot">
        <button type="button" class="parts-toggle" data-action="toggle-parts" aria-expanded="${Boolean(app.partsOpen)}" aria-controls="parts">${icon('parts')}<span>${nParts} parts to order</span>${icon('down', '', 'chev')}</button>
        ${infoButton('quote-info', 'How the quote works', popText('Add your name and email, then Send. Archilight gets your tracks, lights, parts list and things to check, with a link back to this plan, and replies by email.', 'Nothing is sent until you press Send.'))}
      </div>
      ${partsHtml()}
      ${app.quoteOpen === 'form' ? quoteForm() : app.quoteOpen === 'sent' ? quoteSent() : app.quoteOpen ? quoteSteps() : `<p class="quote-note">Send your list to Archilight from here. We reply by email.</p>
      <button type="button" class="primary quote" data-action="quote">${icon('send')}<span>Ask for a quote</span></button>`}
    </div>` : ''}
    <p class="distributor muted small">Sold in New Zealand by ${esc(DISTRIBUTOR.name)}</p>`; // no link until the Filo 48 products are in its shop
}

// The tabs, the room bar (count) and the view bar (which view).
function renderBars() {
  const n = itemCount();
  $('#count-n').textContent = String(n);
  const words = `${runs(app.state).length} track${runs(app.state).length === 1 ? '' : 's'} and ${app.state.lights.length} light${app.state.lights.length === 1 ? '' : 's'}`;
  $('#count').setAttribute('aria-label', `Your list: ${words}`);
  $('#count').title = `Your list: ${words}`;
  $('#tab-count').textContent = n ? String(n) : '';
  for (const b of document.querySelectorAll('[role="tab"][data-tab]')) {
    const on = b.dataset.tab === app.tab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  $('#pane-add').hidden = app.tab !== 'add';
  $('#pane-list').hidden = app.tab !== 'list';
  $('#pane-room').hidden = app.tab !== 'room';
  $('#view-3d').setAttribute('aria-pressed', String(app.viewMode === 'room'));
  $('#view-top').setAttribute('aria-pressed', String(app.viewMode === 'top'));
  $('#view-up').setAttribute('aria-pressed', String(app.viewMode === 'up'));
  $('#view-move').setAttribute('aria-pressed', String(Boolean(app.moveMode)));
  $('.view-bar').classList.toggle('is-more', app.moreOpen);
  $('#view-more').setAttribute('aria-expanded', String(app.moreOpen));
}

function setTab(tab, { focus = false } = {}) {
  app.tab = ['list', 'room'].includes(tab) ? tab : 'add';
  if (tab !== 'room') app.roomAsk = null;
  if (app.tab !== 'add') setCompact(false);
  if (app.itemOpen) { app.itemOpen = false; renderItem(); } // a tab tapped from Item options: back to the tabs
  renderBars();
  if (focus) $(`#tab-${app.tab}`).focus();
}

// Quote → in the room bar: the List tab, with the quote form open.
function openQuote() {
  setTab('list');
  if (!$('#quote-part')) { $('#chosen-heading')?.focus(); return; }
  askQuote();
}

async function shareLink() {
  try {
    await navigator.clipboard.writeText(location.href);
    toast('Link copied. Anyone with it sees this plan.', { see: false });
  } catch {
    // Copying is blocked: show the link in a field, already selected, and keep it open until closed.
    toast('Copy this link to share the plan.', { see: false, link: location.href });
  }
}

function setViewMode(mode) {
  app.viewMode = mode;
  renderBars();
  app.view3d?.setMode(mode);
}


// The suggested parts list: every line from partsList(), plain name first, code small.
function partsHtml() {
  const parts = partRows(app.state);
  return `<div class="parts" id="parts"${app.partsOpen ? '' : ' hidden'}>
    <ul class="parts-list">${parts.map((x) => `<li><span class="qty">${x.qty} ×</span><span><span class="part-name">${esc(x.name)}</span>${code(x.code)}<small class="why">${esc(x.why)}</small></span></li>`).join('')}</ul>
    <p class="muted small">Tracks come in 1 and 2 m pieces (hanging track also 1.4 m) and are cut to length on site. Lines marked “to be confirmed” are our best guess until Archilight checks them.</p>
    ${app.state.lights.length ? '<p class="muted small">Codes are Archilight SKUs, one per model: a light’s finish, colour temperature and beam are on its line, so one SKU can show twice.</p>' : ''}
  </div>`;
}

// ---- Quote -----------------------------------------------------------------------------------------

// Asking for a quote, in two steps the customer sees before leaving: (1) the list is copied (or shown,
// selected, when the browser blocks copying), (2) they open the enquiry form themselves, paste it and
// send. The plan stays in this tab; the list carries a link back to it.
function quoteSteps() {
  const copied = app.copyOk;
  return `<div class="quote-steps" id="quote-steps" role="group" aria-label="Ask for a quote">
    <ol class="quote-list">
      <li class="${copied ? 'is-done' : ''}"><span class="quote-n">${copied ? icon('check') : '1'}</span><span>${copied ? '<b>Your list is copied.</b>' : '<b>Copy your list</b> from the box below.'}${copied ? ` <button type="button" class="link" data-action="quote">Copy again</button>` : ''}</span></li>
      <li><span class="quote-n">2</span><span><b>Open the enquiry form</b> and paste the list into its message box, then send it. Nothing is sent until you do.</span></li>
    </ol>
    ${copied ? '' : `<label class="quote-text">Your list<textarea id="list-text" rows="8" readonly>${esc(app.copyText)}</textarea></label>`}
    <a class="primary quote quote-open" href="${ENQUIRY_URL}" target="_blank" rel="noopener">${icon('send')}<span>Open the enquiry form</span>${icon('out')}</a>
    <p class="muted small">It opens in a new tab. Your plan stays here, and the list has a link back to it.</p>
  </div>`;
}

// Sending the quote from the page: only archilight.nz may post to its enquiry API, so elsewhere (the
// preview) Send falls back to copying the list for the enquiry form, and says why.
const CAN_SEND = typeof location !== 'undefined' && location.origin === 'https://archilight.nz';
const ENQUIRY_API = '/api/enquiry';
function quoteForm() {
  const f = (app.qf ||= { projectType: projectTypeFor(app.state) });
  const v = (k) => esc(f[k] || '');
  return `<form class="quote-form" id="quote-form" novalidate>
    <div class="dims two">
      <label>Name *<input name="name" autocomplete="name" maxlength="100" required value="${v('name')}"></label>
      <label>Email *<input name="email" type="email" autocomplete="email" maxlength="150" required value="${v('email')}"></label>
    </div>
    <div class="dims two">
      <label>Phone<input name="phone" type="tel" autocomplete="tel" maxlength="50" value="${v('phone')}"></label>
      <label>Project type<select name="projectType"><option value="">Select…</option>${PROJECT_TYPES.map((t) => `<option${f.projectType === t ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    </div>
    <label>Company<input name="company" autocomplete="organization" maxlength="150" value="${v('company')}"></label>
    <label>Note<textarea name="note" rows="3" maxlength="1000" placeholder="Where it is, timing, anything we should know">${v('note')}</textarea></label>
    <div class="hp" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label></div>
    ${app.quoteError ? `<p class="field-msg" role="alert">${esc(app.quoteError)}</p>` : ''}
    <button type="submit" class="primary quote"${app.sending ? ' disabled' : ''}>${icon('send')}<span>${app.sending ? 'Sending…' : 'Send to Archilight'}</span></button>
    <p class="muted small">Your list and a link back to this plan go to contact@archilight.co.nz. <a href="https://archilight.nz/privacy/" target="_blank" rel="noopener">Privacy</a> · <button type="button" class="link" data-action="quote-copy">Copy the list instead</button></p>
  </form>`;
}
function quoteSent() {
  return `<div class="quote-steps" role="status"><p><b>${icon('check')} Sent.</b> Archilight will reply to ${esc(app.qf?.email || 'your email')}. Your plan stays here.</p></div>`;
}
async function sendQuote(form) {
  const data = Object.fromEntries(new FormData(form));
  app.qf = { ...app.qf, ...data };
  if (!String(data.name || '').trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email || '').trim())) {
    app.quoteError = 'Please add your name and a valid email address.';
    renderShop();
    return $(`#quote-form [name="${String(data.name || '').trim() ? 'email' : 'name'}"]`)?.focus();
  }
  if (!CAN_SEND) {
    app.quoteError = '';
    app.quoteOpen = true;
    toast('Sending from this page starts when Light Studio is on archilight.nz. For now your list is copied for the enquiry form.', { see: false });
    return copyList();
  }
  app.sending = true; app.quoteError = ''; renderShop();
  try {
    const res = await fetch(ENQUIRY_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(enquiryPayload(app.state, location.href, app.qf)) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) throw new Error(out.error || 'Your enquiry could not be sent. Please try again, or copy the list instead.');
    app.quoteOpen = 'sent';
    toast('Sent to Archilight.', { see: false });
  } catch (e) {
    app.quoteError = e.message || 'Your enquiry could not be sent. Please try again, or copy the list instead.';
  } finally {
    app.sending = false;
    renderShop();
  }
  return undefined;
}

async function askQuote() {
  app.quoteOpen = 'form';
  app.quoteError = '';
  renderShop();
  const box = $('#quote-form');
  box?.scrollIntoView({ block: 'nearest' });
  box?.querySelector('[name="name"]')?.focus({ preventScroll: true });
}

async function copyQuote() {
  app.quoteOpen = true;
  await copyList();
  const box = $('#quote-steps');
  box?.scrollIntoView({ block: 'nearest' });
  (app.copyOk ? box?.querySelector('.quote-open') : $('#list-text'))?.focus({ preventScroll: true });
}

async function copyList() {
  const text = quoteText(app.state, location.href);
  try {
    await navigator.clipboard.writeText(text);
    app.copyOk = true;
    app.copyText = '';
    toast('Your list is copied. Now open the enquiry form.', { see: false });
  } catch {
    app.copyOk = false;
    app.copyText = text;
  }
  renderShop();
  if (!app.copyOk) $('#list-text')?.select();
}

// ---- 3D stage --------------------------------------------------------------------------------------

async function ensure3d() {
  if (app.view3d || app.view3dFailed) return;
  try {
    const { View3D } = await import('./view3d.js');
    app.view3d = new View3D($('#view3d'), {
      // A tap on a picked track's round end picks that end (the direction keys show).
      onSelect: (ref) => select(!ref ? null : ref.type === 'track-end' ? { type: 'track', id: ref.id, end: ref.end } : { type: ref.type, id: ref.id }),
      onFrame: placeTools,
      toolsShown: () => !$('#stage-tools').hidden,
      onCloseUp: () => { app.closeHinted = true; if (app.hint?.text === CLOSE_HINT()) { app.hint = null; renderHint(); } },
      onMove: (ref, target) => {
        app.dragStart ||= app.state;
        const base = app.dragStart;
        if (ref.type === 'track' && target.surface) trackOnto(base, ref.id, target);
        else if (ref.type === 'track') { app.state = T.snapMove(base, ref.id, target.u, target.v); app.ghost = T.ghostOfTrack(app.state, ref.id); app.live = null; renderHint(); }
        else if (ref.type === 'track-end') {
          app.state = T.dragEnd(base, ref.id, ref.end, target.along);
          // Past where the wall or ceiling ends: the end stops there and the hint line says why.
          const stop = T.dragEndStop(base, ref.id, ref.end, target.along);
          app.live = stop ? { text: stop, bad: true } : null;
          renderHint();
        }
        else if (ref.type === 'light' && target.offset !== undefined) app.state = T.dragLight(base, ref.id, target.offset);
        else return;
        app.selected = { type: ref.type === 'light' ? 'light' : 'track', id: ref.id };
        app.moveFrame ||= requestAnimationFrame(() => { app.moveFrame = 0; draw3d(); });
      },
      onDrop: (ref) => {
        cancelAnimationFrame(app.moveFrame);
        app.moveFrame = 0;
        const prev = app.dragStart;
        const done = app.live && !app.live.bad ? app.live.notice : null;
        app.dragStart = null;
        app.live = null;
        app.ghost = null;
        app.view3d.ghost = null;
        if (prev && prev !== app.state) commit(app.state, [], { prev, hint: done ? { text: done } : null });
        else if (ref) select({ type: ref.type === 'track-end' ? 'track' : ref.type, id: ref.id });
      },
    });
    // Say once, on the first open, how to turn and slide the room (gone with the next change or pick).
    if (!app.hint && !app.live) { app.hint = { text: app.state.tracks.length ? MOVE_HINT() : START_HINT() }; renderHint(); }
  } catch {
    app.view3dFailed = true;
    for (const id of ['reset-view', 'view-3d', 'view-top', 'view-up', 'view-move', 'zoom-in', 'zoom-out']) $(`#${id}`).disabled = true;
    $('#view3d').innerHTML = '<p class="notice">This browser couldn’t start the 3D view (it needs WebGL). You can still plan with the lists.</p>';
  }
}

// A track dragged onto another surface: it goes there (shortened to fit if need be), or a red
// ghost and the reason show and it stays where it was.
function trackOnto(base, id, target) {
  const r = T.dragTrackTo(base, id, target.surface, target.u, target.v);
  const t = base.tracks.find((x) => x.id === id);
  app.state = r.layout;
  if (r.ok) {
    app.ghost = T.ghostOfTrack(r.layout, id);
    app.live = { text: r.notice ? `${r.notice} Let go to put it here.` : 'Let go to put it here.', notice: r.notice };
  } else {
    app.ghost = T.ghostOf(base, { surface: target.surface, u: target.u, v: target.v, lengthMm: t.lengthMm, ok: false });
    app.live = { text: r.notice, bad: true };
  }
  renderHint();
}

function draw3d() {
  if (!app.view3d) return;
  app.view3d.ghost = app.ghost || null;
  app.view3d.selected = app.selected;
  app.view3d.update(T.sceneInputs(app.state), { day: app.day, noWindow: !app.windowed, levels: app.lightsOn ? { ambient: 1, task: 1, accent: 1, decor: 1 } : { ambient: 0, task: 0, accent: 0, decor: 0 } });
  // A track or light just picked or added: bring its track into view if it is not (after the room is
  // drawn). Picking never turns the view; adding may move nearer to lights too small to see.
  if (app.focus && app.focusZoom === 'room') {
    if (app.viewMode !== 'room') setViewMode('room');
    app.view3d.resetView({ ease: true });
    app.focus = null; app.focusZoom = false;
  }
  if (app.focus) {
    const done = app.view3d.focusTrack(app.focus, freeView({ above: app.focusZoom === 'look' }), app.focusZoom);
    if (app.focusZoom === 'look') app.lastLook = done; // 'corner' or 'near' (screenshot checks)
    app.focus = null; app.focusZoom = false;
  }
}

// The part of the 3D view the light or track card does not cover (above it or beside it), so the
// framed track is not hidden behind the card. -1 to 1 each way, as the camera sees it.
// `above` (looking up at a new track, which then sits high): the part above the card when it is
// big enough, and below the hint pill and above the view's bar (on a phone they cover a lot of it).
function freeView({ above: up = false } = {}) {
  const ed = $('#stage-editor'), view = $('#view3d');
  if (!view) return null;
  const a = view.getBoundingClientRect();
  if (!a.width || !a.height) return null;
  let f = null;
  const e = ed && !ed.hidden ? ed.getBoundingClientRect() : null;
  if (e && !(e.top >= a.bottom || e.bottom <= a.top || e.left >= a.right || e.right <= a.left)) {
    const above = (e.top - a.top) / a.height, beside = (a.right - e.right) / a.width;
    if (Math.max(above, beside) >= 0.3) {
      // The bigger part; looking up, the part above whenever it is big enough.
      const useAbove = above >= beside || (up && above >= 0.3);
      f = useAbove ? { x0: -1, x1: 1, y0: 1 - 2 * above, y1: 1 } : { x0: 1 - 2 * beside, x1: 1, y0: -1, y1: 1 };
    }
  }
  if (!up) return f;
  f = f || { x0: -1, x1: 1, y0: -1, y1: 1 };
  const hint = $('#hint'), bar = $('.stage-bar');
  const h = hint?.textContent && !hint.hidden ? hint.getBoundingClientRect() : null;
  const b = bar ? bar.getBoundingClientRect() : null;
  const y1 = h && h.bottom > a.top && h.top < a.bottom ? Math.min(f.y1, 1 - (2 * (h.bottom + 8 - a.top)) / a.height) : f.y1;
  const y0 = b && b.top < a.bottom && b.bottom > a.top ? Math.max(f.y0, -1 + (2 * (a.bottom - b.top + 8)) / a.height) : f.y0;
  return y1 - y0 >= 0.6 ? { ...f, y0, y1 } : f;
}

// The track of a picked track or light, to frame in the room.
const trackOf = (ref) => (ref?.type === 'track' ? ref.id : ref?.type === 'light' ? app.state.lights.find((l) => l.id === ref.id)?.track : null);

async function renderStage() {
  $('#undo').disabled = !app.history.length;
  const r = app.state.room, size = { length: r.length / 1000, width: r.width / 1000, height: r.height / 1000 };
  const windowed = wallFeatures(r.key, size, furnitureFor(r.key, size)).some((f) => f.kind === 'window');
  app.windowed = windowed;
  app.day = windowed && app.dayPref;
  $('#day').hidden = !windowed;
  // The two switches say their state in words too: "Daylight on", "Lights off".
  for (const [id, on, word] of [['lights', app.lightsOn, 'Lights'], ['day', app.day, 'Daylight']]) {
    $(`#${id}`).setAttribute('aria-pressed', String(on));
    const label = $(`#${id} > span`), text = `${word} ${on ? 'on' : 'off'}`;
    if (label && label.textContent !== text) label.textContent = text;
  }
  await ensure3d();
  draw3d();
}

const START_HINT = () => (narrow() ? 'Start here: pick a track shape below, then add lights to it.' : 'Start here: pick a track shape on the left, then add lights to it.');
const MOVE_HINT = () => (matchMedia('(pointer: coarse)').matches
  ? 'One finger turns the room. Two fingers slide it.'
  : 'Drag to turn the room. Right-drag, or Move below, slides it.');
const CLOSE_HINT = () => `${matchMedia('(pointer: coarse)').matches ? 'Double-tap' : 'Double-click'} a track to see its lights up close.`;

function select(ref) {
  if (ref?.type !== app.selected?.type || ref?.id !== app.selected?.id) app.panel = null;
  app.selected = ref;
  if (ref) setCompact(false);
  if (ref?.type === 'track' || ref?.type === 'light') app.target = trackOf(ref) ?? app.target;
  app.itemOpen = ref?.type === 'light'; // picked in the room or the list: Item options (not on adding)
  app.hint = null;
  // Said once, the first time a track or light is picked.
  // (Not on an end pick: the grow hint says what the keys do; this one waits for another pick.)
  if (ref && !ref.end && !app.closeHinted && app.view3d && !app.view3dFailed) { app.closeHinted = true; app.hint = { text: CLOSE_HINT() }; }
  app.focus = trackOf(ref) ?? null;
  app.focusZoom = false;
  keepFocus(renderShop);
  draw3d();
}

// Phones: while the customer scrolls the catalogue or the List, the room shrinks to a small strip so
// the choices get the screen; Show room, a touch on the room, picking an item or dragging a card
// brings it back. The page is scrolled by the change, so what is under the finger stays put.
function setCompact(on, { shift = true } = {}) {
  const stage = $('.stage');
  if (!stage || app.compact === on || (on && !narrow())) return;
  const h0 = stage.getBoundingClientRect().height;
  app.compact = on;
  stage.classList.toggle('is-compact', on);
  const h1 = stage.getBoundingClientRect().height;
  if (shift && window.scrollY > 0 && h1 !== h0) window.scrollBy(0, h1 - h0);
}

function toast(text, { see = true, link = '' } = {}) {
  const t = $('#toast'), field = $('#toast-link');
  $('#toast-text').textContent = text;
  $('#toast-see').hidden = !see || !narrow();
  field.hidden = !link;
  field.value = link;
  $('#toast-close').hidden = !link;
  t.classList.toggle('has-link', !!link);
  t.hidden = false;
  clearTimeout(app.toastTimer);
  if (link) { field.focus(); field.select(); return; }
  app.toastTimer = setTimeout(() => { t.hidden = true; }, 3000);
}

// ---- Events ----------------------------------------------------------------------------------------

// Another sample room: with nothing in the room it just changes; else it asks first, keep what is
// placed (fitted to the new size) or start the new room empty.
function pickRoom(key, how = null) {
  if (key === app.state.room.key) return;
  const L0 = app.state;
  if (!how && (L0.tracks.length || L0.lights.length)) { app.roomAsk = key; return renderRoomAsk(); }
  app.roomAsk = null; renderRoomAsk();
  app.fromLink = false;
  if (how === 'new') { app.selected = null; commit(T.roomLayout(key), [], { hint: { text: `New ${ROOMS[key].label.toLowerCase()}. Add a track to start.` } }); app.view3d?.resetView(); return; }
  const next = T.pickRoom(app.state, key);
  const fitted = T.fittedNotice(app.state, next);
  commit(next, [], { hint: fitted ? { text: fitted } : null });
  if (fitted) toast(fitted, { see: false });
  app.view3d?.resetView();
}

function renderRoomAsk() {
  const key = app.roomAsk, box = $('#room-ask');
  if (!box) return;
  box.innerHTML = key ? `<div class="room-ask" role="group" aria-label="Change the room"><p><b>${esc(`Change to ${ROOMS[key].label.toLowerCase()}?`)}</b><br>Keep your tracks and lights, or start this room new.</p>
    <div class="room-ask-keys"><button type="button" class="primary" data-room-go="${key}" data-how="keep">Keep them</button><button type="button" data-room-go="${key}" data-how="new">Start new</button><button type="button" class="text-link" data-room-go="">Cancel</button></div></div>` : '';
  if (key) { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); box.querySelector('button')?.focus({ preventScroll: true }); }
}

function onClick(e) {
  const b = e.target.closest('button');
  if (!b) return undefined;
  const d = b.dataset;
  if (d.tool) return onTool(d.tool);
  if (d.grow) return onGrow(d.grow);
  if (d.curve) { app.curve = d.curve; return render(); }
  if (d.lightFinish && d.light) { app.panel = null; return commit(T.setLightFinish(app.state, d.light, d.lightFinish)); }
  if (d.room) return pickRoom(d.room);
  if (d.roomGo !== undefined) { if (!d.roomGo) { app.roomAsk = null; return renderRoomAsk(); } return pickRoom(d.roomGo, d.how); }
  if (d.roomStep) {
    const k = d.roomStep, cur = app.state.room[k] / 1000;
    return setSize(k, Math.round((cur + Number(d.delta) * ROOM_STEP[k]) * 100) / 100);
  }
  if (d.cat) { app.cat = d.cat; app.query = ''; $('#search').value = ''; return keepFocus(renderAdd); }
  if (d.tab) { setTab(d.tab); return b.closest('[role="tablist"]') ? undefined : $(`#tab-${app.tab}`).focus(); }
  if (d.seriesColour) {
    app.pickFinish = { ...app.pickFinish, [d.seriesColour]: app.pickFinish[d.seriesColour] === d.fcode ? null : d.fcode };
    return keepFocus(renderAdd);
  }
  if (d.entry) {
    const e = C.entryById(d.entry);
    return place(e, d.code === undefined ? e?.code : d.code || null, app.pickFinish[d.entry] || null);
  }
  if (d.pick) return select({ type: d.pick, id: d.id });
  if (d.step) return stepRow(d.row, Number(d.step));
  if (d.finish && d.track) { app.panel = null; return commit(T.runOf(app.state, d.track).reduce((M, x) => T.setTrackFinish(M, x, d.finish), app.state)); }
  if (d.addType || d.addFinish) {
    const patch = d.addType ? { type: d.addType } : { finish: d.addFinish };
    app.add = { ...app.add, ...patch, msg: null };
    // A fitting without the chosen colour (specials are M7A / M7H only) falls back to black.
    if (!trackFinishes(app.add.type).some((f) => f.code === app.add.finish)) app.add.finish = 'F09';
    refreshShapePops();
    return document.querySelector(`[data-shape-pop] [data-add-${d.addType ? 'type' : 'finish'}="${CSS.escape(d.addType || d.addFinish)}"]`)?.focus();
  }
  if (d.addShape) return addTrack(d.addShape);
  if (d.addStand) return addFloorLamp();
  if (d.lightModel && d.light) return changeModel(d.light, d.lightModel);
  if (d.lightAim && d.light) return commit(T.setAim(app.state, d.light, d.lightAim));
  if (d.panStep && d.light) { const l = app.state.lights.find((x) => x.id === d.light); return commit(T.setAim(app.state, d.light, 'free', l?.tiltDeg, (l?.panDeg || 0) + Number(d.panStep))); }
  if (d.lightCct && d.light) return commit(T.setLightCct(app.state, d.light, Number(d.lightCct)));
  if (d.cctAll && d.light) { commit(T.setLightCct(app.state, d.light, Number(d.cctAll), true)); return toast(`Every light that comes in ${d.cctAll} K is now ${d.cctAll} K.`, { see: false }); }
  if (d.lightBeam && d.light) return commit(T.setLightBeam(app.state, d.light, Number(d.lightBeam)));
  if (d.itemPic !== undefined) { app.itemPic = Number(d.itemPic); return keepFocus(renderItem); }
  if (d.swap && d.light) { app.itemPic = 0; commit(T.swapLight(app.state, d.light, d.swap)); return toast(`Swapped for ${C.entryById(d.swap)?.name ?? 'another light'}.`, { see: false }); }
  if (d.series) {
    app.openSeries ||= new Set();
    if (app.openSeries.has(d.series)) app.openSeries.delete(d.series); else app.openSeries.add(d.series);
    return keepFocus(renderResults);
  }
  if ((d.standBase || d.standHeight) && d.track) return commit(setStandModel(app.state, d.track, d.standBase || d.standHeight));
  if (d.mount && d.track) {
    const why = T.runMountWhyNot(app.state, d.track, d.mount);
    if (why) { app.hint = { text: why, bad: true }; return renderHint(); }
    return commit(T.setRunMount(app.state, d.track, d.mount));
  }
  if (d.length && d.track) return commit(T.setPlace(app.state, d.track, 'length', Number(d.length) * 1000));
  if (d.leg) return setLeg(d.leg, Number(d.legTo));
  if (d.remove) return removeRow(d.remove);
  switch (d.action) {
    case 'clear-search': app.query = ''; $('#search').value = ''; renderAdd(); return $('#search').focus();
    case 'deselect': return select(null);
    case 'space-evenly': return commit(T.spaceEvenly(app.state, d.track));
    case 'select-track': return select({ type: 'track', id: d.track });
    case 'add-to-track': select({ type: 'track', id: d.track }); app.cat = app.cat && app.cat !== 'tracks' ? app.cat : 'spot'; setTab('add'); return render();
    case 'add-track': return addTrack();
    case 'quote': return askQuote();
    case 'quote-copy': return copyQuote();
    case 'room-size': {
      setTab('room');
      const det = $('#room-details');
      if (det) det.open = true;
      return $('#room-fields [data-field="length"]')?.focus();
    }
    case 'toggle-parts': app.partsOpen = !app.partsOpen; return keepFocus(renderShop);
    case 'remove-track': case 'remove-light': return removeSelected();
    case 'remove-track-row': app.selected = { type: 'track', id: d.track }; return removeSelected(); // the whole run
    case 'clear-ask': app.clearAsk = true; renderList(); return $('.clear-ask [data-action="clear-all"]')?.focus();
    case 'clear-cancel': app.clearAsk = false; renderList(); return $('#chosen-heading')?.focus();
    case 'clear-all':
      app.clearAsk = false;
      app.selected = null;
      commit({ ...app.state, tracks: [], lights: [] });
      return toast('All tracks and lights removed. Undo brings them back.');
    default: return undefined;
  }
}

// One side of a joined track at a new length; a refusal leaves it and says why in the hint line.
function setLeg(id, mm) {
  const r = setLegLength(app.state, id, mm);
  if (r.layout === app.state) { app.hint = r.notice ? { text: r.notice, bad: true } : null; return render(); }
  return commit(r.layout, [], { hint: r.notice ? { text: r.notice } : null });
}

// A new model keeps the light where it is; if it now overlaps or runs past an end, say so.
function changeModel(id, code) {
  const next = T.setLightModel(app.state, id, code);
  commit(next);
  const clash = check(next).some((i) => (i.id === 'overlap' || i.id === 'past-end') && (i.where.light === id || i.where.other === id));
  if (clash) toast('This model is longer and now overlaps another light or the track end. Drag it along the track. See Things to check.', { see: false });
}

function onChange(e) {
  const t = e.target, d = t.dataset, L = app.state;
  if (keepQuoteField(t)) return undefined;
  if (t.name === 'drop') {
    const row = trackRows(L).flatMap((x) => x.lights).find((x) => x.key === d.row);
    return row ? commit(T.setRowDrop(L, row.ids, t.value)) : render();
  }
  if (d.light) {
    if (t.name === 'light-model') return t.value ? changeModel(d.light, t.value) : render();
    if (t.name === 'light-finish') return commit(T.setLightFinish(L, d.light, t.value));
    if (t.name === 'light-aim') return commit(T.setAim(L, d.light, t.value));
    const lt = L.lights.find((x) => x.id === d.light);
    if (t.name === 'light-tilt') return commit(T.setAim(L, d.light, lt?.aim === 'free' ? 'free' : 'wall', Number(t.value)));
    if (t.name === 'light-pan') return commit(T.setAim(L, d.light, 'free', lt?.tiltDeg, Number(t.value)));
  }
  if (d.legInput) return t.value === '' ? render() : setLeg(d.legInput, Number(t.value) * 1000);
  if (d.track && d.place) {
    if (d.place === 'drop') return commit(T.runOf(L, d.track).reduce((M, x) => T.setTrackDrop(M, x, Number(t.value) * 10), L)); // the whole run
    if (t.value === '') return render();
    return commit(T.setPlace(L, d.track, d.place, Number(t.value) * 10));
  }
  switch (d.field) {
    case 'length': case 'width': case 'height':
      return setSize(d.field, t.value === '' ? NaN : Number(t.value));
    case 'ceiling': return commit(T.setRoomDetails(L, { ceiling: t.value }));
    case 'walls': return commit(T.setRoomDetails(L, { walls: t.value }));
    case 'track-surface': {
      // "Where" in Exact position: the track moves to the middle of that ceiling or wall.
      const size = surfaceSize(L, t.value);
      const r = T.dragTrackTo(L, d.track, t.value, size.u / 2, size.v / 2);
      if (!r.ok) { toast(r.notice || T.DOES_NOT_FIT, { see: false }); return render(); }
      return commit(r.layout, [], { hint: r.notice ? { text: r.notice } : null });
    }
    default: return undefined;
  }
}

// What the customer types into the quote form is kept, so a redraw of the list does not lose it.
const keepQuoteField = (t) => { if (!t.closest?.('#quote-form') || !t.name) return false; (app.qf ||= {})[t.name] = t.value; return true; };
function onInput(e) {
  const t = e.target;
  if (keepQuoteField(t)) return;
  if (t.id === 'search') {
    app.query = t.value;
    renderAdd();
  }
}

// ---- Dragging a light card into the room (pointer events: mouse, pen and touch) -----------------
// Mouse: press and move. Touch: press and hold a moment, then move (a quick swipe still scrolls).

const HOLD_MS = 280;

function cardDown(e) {
  const el = e.target.closest('[data-drag-code], [data-drag-shape]');
  if (!el || e.button !== 0 || !(el.dataset.dragCode || el.dataset.dragShape) || app.card) return;
  if (e.pointerType === 'mouse') e.preventDefault(); // no text selection while dragging
  app.card = { el, code: el.dataset.dragCode, shape: el.dataset.dragShape || null, finish: el.dataset.dragFinish || null, name: el.dataset.dragName || 'This light',
    x: e.clientX, y: e.clientY, pointerId: e.pointerId, touch: e.pointerType !== 'mouse', active: false, target: null, frame: 0 };
  if (app.card.touch) app.card.timer = setTimeout(() => app.card && startCard(app.card.x, app.card.y), HOLD_MS);
}

function startCard(x, y) {
  const c = app.card;
  c.active = true;
  clearTimeout(c.timer);
  setCompact(false);
  const chip = document.createElement('div');
  chip.className = 'drag-chip';
  const img = c.el.querySelector('img, svg');
  if (img) chip.appendChild(img.cloneNode(true));
  document.body.appendChild(chip);
  c.chip = chip;
  document.body.classList.add('is-card-dragging');
  navigator.vibrate?.(10);
  moveCard({ clientX: x, clientY: y });
}

function moveCard(e) {
  const c = app.card;
  c.chip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 14}px)`; // beside the pointer: the ghost shows
  c.last = { clientX: e.clientX, clientY: e.clientY };
  c.frame ||= requestAnimationFrame(() => { c.frame = 0; if (app.card === c) previewCard(c.last); });
}

// What a drop here would do: the ghost and the hint (nothing changes until the drop).
function previewCard(at) {
  const c = app.card;
  const view = $('#view3d').getBoundingClientRect();
  const over = app.view3d && at.clientX >= view.left && at.clientX <= view.right && at.clientY >= view.top && at.clientY <= view.bottom;
  c.target = over ? app.view3d.dropTargetAt(at, { surfaceOnly: Boolean(c.shape) }) : null;
  const L = app.state, tg = c.target;
  if (c.shape) return previewTrack(c, over);
  const r = tg ? T.dropCard(L, tg, c.code, c.name, c.finish) : null;
  c.result = r;
  if (!tg) {
    app.ghost = null;
    app.live = { text: over ? 'Drag onto the ceiling, a wall or a track.' : 'Drag the light into the room above.' };
  } else if (r.ok) {
    app.ghost = tg.kind === 'track' ? T.ghostOfSpot(r.layout, tg.id, r.layout.lights.find((l) => l.id === r.lightId).offsetMm, true) : T.ghostOfTrack(r.layout, r.trackId);
    app.live = { text: tg.kind === 'track' ? 'Let go to add it to this track.' : 'Let go to add it on a new 1 m track.' };
  } else {
    app.ghost = tg.kind === 'track' ? T.ghostOfSpot(L, tg.id, tg.offset, false) : T.ghostOf(L, { surface: tg.surface, u: tg.u, v: tg.v, ok: false });
    app.live = { text: r.notice || 'This light cannot go here.', bad: true };
  }
  renderHint();
  app.view3d?.setGhost(app.ghost);
}

// A track card over the room: where the new track would go (its ghost), or why it cannot.
function previewTrack(c, over) {
  const L = app.state, tg = c.target;
  const r = tg ? T.dropTrack(L, tg, c.shape, { type: app.add.type, finish: app.add.finish }) : null;
  c.result = r;
  if (!tg) {
    app.ghost = null;
    app.live = { text: over ? 'Drag onto the ceiling or a wall.' : 'Drag the track into the room.' };
  } else if (r.ok) {
    app.ghost = T.ghostOfTrack(r.layout, r.trackId);
    app.live = { text: r.notice ? `${r.notice} Let go to put it here.` : 'Let go to put it here.' };
  } else {
    app.ghost = tg.kind === 'surface' ? T.ghostOf(L, { surface: tg.surface, u: tg.u, v: tg.v, lengthMm: T.NEW_TRACK_MM, ok: false }) : null;
    app.live = { text: r.notice || T.DOES_NOT_FIT, bad: true };
  }
  renderHint();
  app.view3d?.setGhost(app.ghost);
}

function endCard(drop) {
  const c = app.card;
  if (!c) return;
  clearTimeout(c.timer);
  cancelAnimationFrame(c.frame);
  if (c.active && drop && c.last) previewCard(c.last); // where it was let go
  app.card = null;
  if (!c.active) return;
  app.suppressClick = true;
  setTimeout(() => { app.suppressClick = false; }, 0);
  c.chip?.remove();
  document.body.classList.remove('is-card-dragging');
  const r = drop ? c.result : null;
  app.ghost = null;
  app.live = null;
  if (app.view3d) app.view3d.ghost = null;
  if (r?.ok && c.shape) {
    app.selected = { type: 'track', id: r.trackId };
    app.focus = r.trackId;
    app.target = r.trackId;
    app.focusZoom = CURVED_SHAPES[c.shape] ? 'room' : 'run';
    commit(r.layout, [], { hint: { text: `${r.notice ? `${r.notice} ` : ''}${c.shape === 'straight' ? 'Drag a round end to change its length.' : 'Drag it to move it as a whole.'}` } });
    toast(`${c.name} added.`);
    return;
  }
  if (r?.ok) {
    if (app.state.lights.length >= MAX_LIGHTS) { toast(`Up to ${MAX_LIGHTS} lights here.`); render(); return; }
    app.selected = { type: 'light', id: r.lightId }; app.itemOpen = false;
    app.target = r.trackId;
    commit(r.layout, [], { hint: r.notice ? { text: r.notice } : null });
    toast(addedText(r.layout, r.lightId, c.target?.kind !== 'track') || r.message);
    return;
  }
  render();
}

function init() {
  initPopovers(document);
  // Phone: the 3D view sticks to the top of the page. Its height becomes the page's
  // scroll-padding-top (styles.css), so focus, scrollIntoView and popovers stop below it.
  const stage = $('.stage');
  if (stage && window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--stage-h', `${Math.round(stage.getBoundingClientRect().height)}px`)).observe(stage);
  document.addEventListener('pointerdown', cardDown);
  window.addEventListener('scroll', () => {
    if (window.scrollY < 160) app.compactFrom = 0;
    // Back at the top of the list: the whole room again.
    if (app.compact && window.scrollY < 24) { setCompact(false, { shift: false }); app.compactFrom = 320; return; }
    // Only while browsing the Add list: the List and Room tabs keep the whole room in view.
    if (!app.compact && !app.selected && !app.card && narrow() && app.tab === 'add' && window.scrollY > Math.max(160, app.compactFrom || 0)) setCompact(true);
  }, { passive: true });
  $('#show-room').addEventListener('click', () => setCompact(false));
  // The hint sits under the light chip (and its problem note) on a wide screen: keep its height known.
  const chipBox = $('#light-chip');
  new ResizeObserver(() => $('.stage-view')?.style.setProperty('--chip-h', `${chipBox.hidden ? 0 : chipBox.offsetHeight}px`)).observe(chipBox);
  $('#light-chip').addEventListener('click', (e) => { const b = e.target.closest('.problem-pill'); if (b) select({ type: b.dataset.pick, id: b.dataset.id }); });
  $('#view3d').addEventListener('pointerdown', () => setCompact(false));
  window.addEventListener('pointermove', (e) => {
    const c = app.card;
    if (!c || e.pointerId !== c.pointerId) return;
    if (c.active) { moveCard(e); return; }
    const far = Math.hypot(e.clientX - c.x, e.clientY - c.y);
    if (c.touch) { if (far > 8) endCard(false); } // moved before the hold: a scroll
    else if (far > 6) startCard(e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', (e) => { if (app.card && e.pointerId === app.card.pointerId) endCard(true); });
  window.addEventListener('pointercancel', (e) => { if (app.card && e.pointerId === app.card.pointerId) endCard(false); });
  // Once a hold has picked a card up, the finger drags it instead of scrolling the page.
  document.addEventListener('touchmove', (e) => { if (app.card?.active && e.cancelable) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', (e) => { if (app.card) e.preventDefault(); });
  document.addEventListener('click', (e) => { if (app.suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('dragstart', (e) => { if (e.target.closest?.('[data-drag-code], [data-drag-shape]')) e.preventDefault(); });
  // A tap that picks a light can show the toolbar right where the finger is; the click that follows
  // the tap must not press a toolbar button. Toolbar buttons answer only a press that began on them
  // (or the keyboard).
  document.addEventListener('pointerdown', (e) => { app.downInTools = Boolean(e.target.closest?.('#stage-tools')); }, true);
  $('#stage-tools').addEventListener('click', (e) => {
    if (e.detail !== 0 && !app.downInTools) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  for (const el of [$('#shop'), $('#stage-editor'), $('#stage-tools')]) {
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    el.addEventListener('input', onInput);
  }
  $('#shop').addEventListener('submit', (e) => { if (e.target.id === 'quote-form') { e.preventDefault(); sendQuote(e.target); } });
  $('#reset-view').addEventListener('click', () => app.view3d?.resetView({ ease: true }));
  // Phones: Move, Lights and Daylight sit behind More (a second row of the view bar).
  $('#view-more').addEventListener('click', () => { app.moreOpen = !app.moreOpen; renderBars(); });
  $('#view-3d').addEventListener('click', () => setViewMode('room'));
  $('#view-top').addEventListener('click', () => setViewMode('top'));
  $('#view-up').addEventListener('click', () => setViewMode('up'));
  $('#view-move').addEventListener('click', () => {
    app.moveMode = !app.moveMode;
    app.view3d?.setMoveMode(app.moveMode);
    if (app.hint?.text === MOVE_HINT() || app.hint?.text === START_HINT()) app.hint = null;
    renderBars(); renderHint();
  });
  $('#zoom-in').addEventListener('click', () => app.view3d?.zoomBy(0.8));
  $('#zoom-out').addEventListener('click', () => app.view3d?.zoomBy(1.25));
  $('#undo').addEventListener('click', undo);
  $('#share').addEventListener('click', shareLink);
  $('#toast-close').addEventListener('click', () => { $('#toast').hidden = true; $('#share').focus(); });
  $('#toast-link').addEventListener('focus', (e) => e.target.select());
  $('#count').addEventListener('click', () => setTab('list', { focus: true }));
  $('#quote-top').addEventListener('click', openQuote);
  // The two tabs: arrow keys move between them (a tab list).
  $('.tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setTab(app.tab === 'add' ? 'list' : 'add', { focus: true });
  });
  $('#day').addEventListener('click', () => {
    app.dayPref = !app.day;
    if (app.hint?.text?.includes(DAY_HINT)) app.hint = null;
    renderStage(); renderHint();
  });
  $('#lights').addEventListener('click', () => { app.lightsOn = !app.lightsOn; renderStage(); });
  $('#toast-see').addEventListener('click', () => { $('#toast').hidden = true; setCompact(false); });
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest('input, textarea, select');
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && app.selected && !typing) { e.preventDefault(); removeSelected(); }
    if (e.key === 'Escape' && app.selected) select(null);
  });

  const hash = location.hash.slice(1);
  if (hash.startsWith('p=')) {
    const r = decodeState(hash.slice(2));
    app.fromLink = true;
    // A shared plan with lights opens in the evening view, so the lights show.
    if (r.layout.lights.length) { app.dayPref = false; app.dayHinted = true; }
    commit(r.layout, r.notice ? [r.notice] : [], { record: false });
    return;
  }
  commit(T.roomLayout('living'), [], { record: false });
}

window.__planner = {
  pickRoom, place: (id) => place(C.entryById(id)), undo, stepRow, removeRow, addTrack,
  rows: () => trackRows(app.state), issues: () => check(app.state),
  parts: () => partRows(app.state), quoteText: () => quoteText(app.state, location.href),
  markers: () => app.view3d?.markers ?? [],
  setAdd: (patch) => { app.add = { ...app.add, ...patch, msg: null }; render(); },
  select: (ref) => select(ref),
  view3dIsBlank: () => (app.view3d ? app.view3d.isBlank() : true),
  screenOf: (ref) => app.view3d?.screenOf(ref) ?? null,
  screenAt: (p) => app.view3d?.screenAt(p) ?? null,
  hint: () => $('#hint').textContent,
  look: (eye, target) => app.view3d?.look(eye, target),
  focusTrack: (id) => app.view3d?.focusTrack(id),
  lastLook: () => app.lastLook ?? null,
  get view3d() { return app.view3d; },
  get selected() { return app.selected; },
  get state() { return app.state; },
  surfaceSize: (s) => surfaceSize(app.state, s),
};

init();
