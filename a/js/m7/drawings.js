import { TRACKS } from './catalog.js';
// Simple line drawings for both M7 planners: how a track is fitted (a slice through the ceiling) and
// the ready-made track shapes (a plan of the ceiling with the track drawn on it). Inline SVG strings, one
// style: ink lines, soft grey fills, the track in black. 96 x 64, crisp at 2x.
const INK = '#1b1b1b';
const SLAB = '#e4e1db';     // the ceiling in section
const PLASTER = '#cbc6bd';  // plaster set around a trimless track

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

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
const ALL_MOUNT_CARDS = [
  { type: 'M7A', name: 'On the surface', line: 'Easy to fit on any ceiling', label: 'A track fixed on the ceiling surface' },
  { type: 'M7E', name: 'Recessed', line: 'Sits inside the ceiling', label: 'A track set up in a channel in the ceiling, its trim showing below the ceiling' },
  { type: 'M7T', name: 'Plastered in', line: 'Flush, plaster finish, built in', label: 'A track plastered in, flush with the ceiling, no trim showing' },
  { type: 'M7H', name: 'Hanging', line: 'Hangs below a high ceiling', label: 'A track hanging on two wires below the ceiling' },
];
// Only the track types the PIM sells.
export const MOUNT_CARDS = ALL_MOUNT_CARDS.filter((c) => !TRACKS.find((t) => t.type === c.type)?.hidden);
export const mountDrawing = (type, label = ALL_MOUNT_CARDS.find((c) => c.type === type)?.label) => svgOf(`<g transform="translate(0 5)">${MOUNT_BODY[type] || MOUNT_BODY.M7A}</g>`, label);

// ---- Shapes: the ceiling seen from below, as a plan; the track a bold black line -------------------
// One clean style for every shape: a soft ceiling panel, the track drawn on it, ends rounded.
const PANEL = '<rect x="14" y="6" width="68" height="52" rx="3" fill="#fff" stroke="none"/>';
const WALLBAND = '<path d="M17 6h62a3 3 0 0 1 3 3v8H14V9a3 3 0 0 1 3-3z" fill="#e2ded7" stroke="none"/><path d="M14 17h68" stroke="#cfcac2" stroke-width="1"/>';
const line = (d) => `<path d="${d}" stroke-width="3.6"/>`;
const SHAPE_BODY = {
  straight: PANEL + line('M26 32H70'),
  l: PANEL + line('M26 20H66V46'),
  rectangle: PANEL + line('M26 19H70V45H26Z'),
  'ceiling-wall': PANEL + WALLBAND + line('M48 48V17') + '<path d="M48 17V10" stroke-width="3.6" stroke-dasharray="0.1 4.6"/>',
  'soft-corner': PANEL + line('M24 21H50A17 17 0 0 1 67 38V48'),
  'u-shape': PANEL + line('M26 18H54A14 14 0 0 1 54 46H26'),
};
export const SHAPE_CARDS = [
  { shape: 'straight', name: 'Straight', label: 'A straight track across the ceiling' },
  { shape: 'l', name: 'L shape', label: 'Two tracks joined in an L on the ceiling' },
  { shape: 'rectangle', name: 'Square', label: 'Four tracks joined in a closed square on the ceiling' },
  { shape: 'ceiling-wall', name: 'Ceiling to wall', label: 'A track along the ceiling that turns down the wall' },
  { shape: 'soft-corner', name: 'Soft corner', label: 'Two tracks joined by a wide curved piece that turns a corner on the ceiling' },
  { shape: 'u-shape', name: 'U shape', label: 'Two tracks joined by a curved piece that turns back on the ceiling' },
];
export const shapeDrawing = (shape, label = SHAPE_CARDS.find((c) => c.shape === shape)?.label) => svgOf(SHAPE_BODY[shape] || SHAPE_BODY.straight, label);
