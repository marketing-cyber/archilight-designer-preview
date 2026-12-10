// One small icon set for both M7 planners (A: js/app.js, B: m7/js/). Inline SVG strings, drawn on a
// 24 x 24 grid with 1.5 px strokes in currentColor, shown at 20 px. No icon font, no CDN.
// icon(name) is hidden from screen readers; icon(name, 'Label') is an image with that label.
// Icon-only buttons still need their own aria-label and title (see iconButton).

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const ICONS = {
  // The four steps.
  room: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>',
  track: '<path d="M3 5.5h18"/><path d="M8 5.5v2.5M16 5.5v2.5"/><path d="M6.5 8h3l-.6 4.5H7.1zM14.5 8h3l-.6 4.5h-1.8z"/><path d="M8 15.5v1.5M16 15.5v1.5M6.5 19l-.5 1M17.5 19l.5 1"/>',
  lights: '<path d="M9 17v-1.6a6 6 0 1 1 6 0V17"/><path d="M9 17h6M10 20h4"/>',
  list: '<path d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20"/><path d="m4 6.5 1 1 2-2M4 12l1 1 2-2M4 17.5l1 1 2-2"/>',
  // Light types (the category chips).
  all: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  spot: '<path d="M4 4h16"/><path d="M12 4v3"/><path d="M9 7h6l-1 7h-4z"/><path d="M9.5 17.5 7 21M14.5 17.5 17 21M12 17.5V21"/>',
  linear: '<path d="M3 4h18"/><rect x="4" y="7" width="16" height="3.5" rx="1"/><path d="M7 14l-1 4M12 14v4M17 14l1 4"/>',
  pendant: '<path d="M4 3h16"/><path d="M12 3v8"/><path d="M6.5 16a5.5 5.5 0 0 1 11 0z"/><path d="M12 19v2"/>',
  wallwasher: '<path d="M4 3v18"/><path d="M4 7h3.5l2.5 3v3l-2.5 3H4"/><path d="M13 8.5l7-2.5M13 11.5h7.5M13 14.5l7 2.5"/>',
  floor: '<path d="M12 3v15"/><path d="M12 6.5h2.5v2.5H12M12 11h2.5v2.5H12"/><path d="M7 21h10"/><path d="M10 21v-3h4v3"/>',
  other: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21"/>',
  // Actions and small things.
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.6v.1" stroke-width="2.2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  remove: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  size: '<path d="M3.5 16.5 16.5 3.5l4 4-13 13z"/><path d="m7.5 12.5 2 2M10.5 9.5l2 2M13.5 6.5l2 2"/>',
  parts: '<path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5 12 11.5l8.5-4M12 11.5v9"/>',
  send: '<path d="M20.5 3.5 3.5 10l7 3 3 7z"/><path d="m10.5 13 10-9.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  swap: '<path d="M5 8h13"/><path d="m14 4 4 4-4 4"/><path d="M19 16H6"/><path d="m10 12-4 4 4 4"/>',
  prev: '<path d="m14.5 6-6 6 6 6"/>',
  next: '<path d="m9.5 6 6 6-6 6"/>',
  down: '<path d="m6 9.5 6 6 6-6"/>',
  even: '<path d="M4 5v14M20 5v14"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/>',
  colour: '<path d="M12 3.5s6 6.4 6 10.7a6 6 0 0 1-12 0c0-4.3 6-10.7 6-10.7z"/>',
  warning: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5"/><path d="M12 17.1v.1" stroke-width="2.2"/>',
  out: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  even_light: '<path d="M3 18h18"/><path d="M5 18c1.5-5 4.5-8 7-8s5.5 3 7 8"/>',
  patchy: '<path d="M3 18h18"/><path d="M4 18c1-4 2.5-6 4-6s3 2 4 6c1-4 2.5-6 4-6s3 2 4 6"/>',
};

export function icon(name, label = '', cls = '') {
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  return `<svg class="ico${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" focusable="false" ${a11y}>${ICONS[name] || ICONS.other}</svg>`;
}

// An icon-only button: aria-label for screen readers, title for a tooltip on hover (and
// data-tip for the long-press tip on touch screens, see popover.js).
export function iconButton(name, label, attrs = '', cls = '') {
  return `<button type="button" class="icon-only${cls ? ` ${cls}` : ''}" aria-label="${esc(label)}" title="${esc(label)}" data-tip ${attrs}>${icon(name)}</button>`;
}

// The light type icon for a catalogue type key (spot, linear, pendant, wallwasher, other).
export const typeIconName = (type) => (ICONS[type] ? type : 'other');

// The picture tile of a room preset (rendered from the planner's own 3D room,
// review/v6/shoot_p10_rooms.py). `base` is the path to the site root ('' for A, '../' for B).
export const ROOM_PICTURE_KEYS = ['living', 'kitchen', 'bedroom', 'dining', 'office', 'retail', 'hospitality', 'corridor'];
export const roomPicture = (key, base = '') => `${base}assets/m7/rooms/${ROOM_PICTURE_KEYS.includes(key) ? key : 'living'}.webp`;
// One word under each room tile; the full name stays in the tile's aria-label.
export const ROOM_WORDS = {
  living: 'Living', kitchen: 'Kitchen', bedroom: 'Bedroom', dining: 'Dining',
  office: 'Office', retail: 'Shop', hospitality: 'Café', corridor: 'Corridor',
};
