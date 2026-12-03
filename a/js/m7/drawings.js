// Simple line drawings for both M7 planners: how a track is fitted (a slice through the ceiling) and
// the ready-made track shapes (a small room box with the track drawn in). Inline SVG strings, one
// style: ink lines, soft grey fills, the track in black. 96 x 64, crisp at 2x.
const INK = '#1b1b1b';
const SLAB = '#e4e1db';     // the ceiling in section
const PLASTER = '#cbc6bd';  // plaster set around a trimless track
const BACK = '#eeebe6', SIDE = '#e3dfd8', FLOOR = '#d7d2c9';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const r1 = (n) => Math.round(n * 10) / 10;

// An <svg> with a plain-words label (role img), or hidden from screen readers without one.
export function svgOf(body, label = '') {
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  return `<svg class="m7-drawing" viewBox="0 0 96 64" width="96" height="64" ${a11y} focusable="false" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
}

// ---- How it is fitted: a slice through the ceiling ----------------------------------------------
const slab = `<path d="M0 8h96v16H0z" fill="${SLAB}" stroke="none"/><path d="M0 24h96"/>`;
const head = (y) => `<path d="M48 ${y}v4"/><path d="M44 ${y + 4}h8l-1.5 9h-5z" fill="#fff"/>`; // a small spot under the track
const MOUNT_BODY = {
  // On the surface: the track is fixed under the ceiling.
  M7A: `${slab}<rect x="36" y="24" width="24" height="6" rx="1" fill="${INK}"/>${head(30)}`,
  // Recessed: up in an open channel cut into the ceiling (a white gap each side), its trim lip
  // showing just below the ceiling line, wider than the channel.
  M7E: `${slab}<path d="M31 24V11h34v13" fill="#fff"/><rect x="38" y="13" width="20" height="11" fill="${INK}" stroke="none"/><rect x="28" y="24" width="40" height="4" rx="0.5" fill="${INK}" stroke="none"/>${head(28)}`,
  // Plastered in: the ceiling line runs on unbroken, the track face flush in it; plaster (hatched)
  // skimmed over both edges, no lip.
  M7T: `${slab}<path d="M27 24l8-12h26l8 12z" fill="${PLASTER}" stroke="none"/><path d="M28.5 24l5-7.5M32 24l5.5-8.5M35 24l3-4.5M58 24l5.5-8.5M61.5 24l5-7.5M65 24l2.5-3.5" stroke-width="0.9"/><rect x="38" y="13" width="20" height="11" fill="${INK}" stroke="none"/><path d="M0 24h96" stroke-width="1.8"/>${head(24)}`,
  // Hanging: on two wires below a high ceiling.
  M7H: `${slab}<path d="M24 24v16M72 24v16" stroke-width="1"/><path d="M21 24h6M69 24h6" stroke-width="2.4"/><rect x="18" y="40" width="60" height="5" rx="1" fill="${INK}"/>${head(45)}`,
};

// The four ways to fit an M7 track (TRACKS in catalog.js), in the order they are offered.
export const MOUNT_CARDS = [
  { type: 'M7A', name: 'On the surface', line: 'Easy to fit on any ceiling', label: 'A track fixed on the ceiling surface' },
  { type: 'M7E', name: 'Recessed', line: 'Sits inside the ceiling', label: 'A track set up in a channel in the ceiling, its trim showing below the ceiling' },
  { type: 'M7T', name: 'Plastered in', line: 'Flush, plaster finish, built in', label: 'A track plastered in, flush with the ceiling, no trim showing' },
  { type: 'M7H', name: 'Hanging', line: 'Hangs below a high ceiling', label: 'A track hanging on two wires below the ceiling' },
];
export const mountDrawing = (type, label = MOUNT_CARDS.find((c) => c.type === type)?.label) => svgOf(`<g transform="translate(0 5)">${MOUNT_BODY[type] || MOUNT_BODY.M7A}</g>`, label);

// ---- Shapes: a room box seen from the front and above, ceiling see-through -------------------------
// Ceiling point: a along the room (0 left, 1 right), b into the room (0 front, 1 back).
const C = (a, b) => [8 + 56 * a + 24 * b, 26 - 18 * b];
// Back wall point: a along it, h down from the ceiling (0 top, 1 floor).
const W = (a, h) => [32 + 56 * a, 8 + 30 * h];
const pts = (list) => list.map(([x, y]) => `${r1(x)} ${r1(y)}`).join(' L');
const room = `<path d="M32 8h56v30H32z" fill="${BACK}"/><path d="M8 26 32 8v30L8 56z" fill="${SIDE}"/><path d="M8 56 32 38h56L64 56z" fill="${FLOOR}"/><path d="M8 26h56l24-18" stroke-dasharray="3 3" stroke-width="1"/><path d="M64 26v30" stroke-dasharray="3 3" stroke-width="1"/>`;
const track = (list, close = false) => `<path d="M${pts(list)}${close ? 'z' : ''}" stroke-width="3.2"/>`;
const SHAPE_BODY = {
  straight: track([C(0.22, 0.5), C(0.78, 0.5)]),
  l: track([C(0.22, 0.28), C(0.72, 0.28), C(0.72, 0.85)]),
  rectangle: track([C(0.24, 0.25), C(0.76, 0.25), C(0.76, 0.8), C(0.24, 0.8)], true),
  'ceiling-wall': track([C(0.5, 0.2), C(0.5, 1), W(0.5, 0.85)]),
};
export const SHAPE_CARDS = [
  { shape: 'straight', name: 'Straight', label: 'A straight track across the ceiling' },
  { shape: 'l', name: 'L shape', label: 'Two tracks joined in an L on the ceiling' },
  { shape: 'rectangle', name: 'Rectangle', label: 'Four tracks joined in a rectangle on the ceiling' },
  { shape: 'ceiling-wall', name: 'Ceiling to wall', label: 'A track along the ceiling that turns down the wall' },
];
export const shapeDrawing = (shape, label = SHAPE_CARDS.find((c) => c.shape === shape)?.label) => svgOf(room + (SHAPE_BODY[shape] || SHAPE_BODY.straight), label);
